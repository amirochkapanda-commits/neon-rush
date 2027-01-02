import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { spawn } from "node:child_process";
import net from "node:net";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { Pool } from "pg";
import { accrueOffline, createInitialState, encodePersistedGameState } from "../game.mjs";
import { getListingPointsSummary, recordLeaderboardAction } from "../leaderboard.mjs";

const enabled = Boolean(process.env.DATABASE_URL);
const botToken = process.env.TELEGRAM_BOT_TOKEN || "";
const apiDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..");
let pool;
let child;
let baseUrl;
let childOutput = "";
let sequence = 0;
const playerIds = [];

function nextPlayerId() {
  // Telegram's auth verifier requires a safe JS integer; this range is unique per CI run.
  const id = String(Date.now() * 1000 + process.pid * 100 + ++sequence);
  playerIds.push(id);
  return id;
}

function signedInitData(id, startParam = null) {
  const values = new URLSearchParams({
    auth_date: String(Math.floor(Date.now() / 1000)),
    user: JSON.stringify({ id: Number(id), first_name: "Integration", username: "integration_test" })
  });
  if (startParam) values.set("start_param", startParam);
  const check = [...values.entries()]
    .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
    .map(([key, value]) => key + "=" + value)
    .join("\n");
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  values.set("hash", createHmac("sha256", secret).update(check).digest("hex"));
  return values.toString();
}

async function reservePort() {
  const server = net.createServer();
  await new Promise((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolveListen);
  });
  const port = server.address().port;
  await new Promise((resolveClose, reject) => server.close(error => error ? reject(error) : resolveClose()));
  return port;
}

async function apiRequest(path, { id, startParam, method = "GET", body, key, revision } = {}) {
  const headers = {};
  if (id) headers.Authorization = "tma " + signedInitData(id, startParam);
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (key) headers["Idempotency-Key"] = key;
  if (revision !== undefined) headers["X-Game-Revision"] = String(revision);
  const response = await fetch(baseUrl + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  return { status: response.status, body: await response.json() };
}

async function createSession(id, startParam) {
  const response = await apiRequest("/api/v1/session", { id, startParam, method: "POST" });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  return response.body;
}

before(async () => {
  if (!enabled) return;
  assert.ok(botToken.length >= 20, "integration test bot token must be configured");
  pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 4 });
  const port = await reservePort();
  baseUrl = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, ["server.mjs"], {
    cwd: apiDirectory,
    env: { ...process.env, PORT: String(port), PG_SSL: "false" },
    stdio: ["ignore", "pipe", "pipe"]
  });
  child.stdout.on("data", chunk => { childOutput = (childOutput + chunk.toString()).slice(-8000); });
  child.stderr.on("data", chunk => { childOutput = (childOutput + chunk.toString()).slice(-8000); });

  const deadline = Date.now() + 30_000;
  let ready = false;
  while (Date.now() < deadline && !ready) {
    if (child.exitCode !== null) throw new Error("API process exited during startup:\n" + childOutput);
    try {
      const response = await fetch(baseUrl + "/health/ready");
      ready = response.status === 200;
    } catch {}
    if (!ready) await new Promise(resolveWait => setTimeout(resolveWait, 200));
  }
  assert.equal(ready, true, "API did not become ready:\n" + childOutput);
});

after(async () => {
  if (pool && playerIds.length) {
    await pool.query("DELETE FROM tycoon_players WHERE telegram_user_id = ANY($1::bigint[])", [playerIds]).catch(() => {});
  }
  if (child && child.exitCode === null) {
    child.kill("SIGTERM");
    await Promise.race([
      new Promise(resolveExit => child.once("exit", resolveExit)),
      new Promise(resolveTimeout => setTimeout(resolveTimeout, 5000))
    ]);
    if (child.exitCode === null) child.kill("SIGKILL");
  }
  if (pool) await pool.end();
});

test("PostgreSQL serializes concurrent duplicate writes and replays one receipt", { skip: !enabled }, async () => {
  const id = nextPlayerId();
  const session = await createSession(id);
  const key = "integration-same-key-" + id;
  const requests = await Promise.all([
    apiRequest("/api/v1/action", { id, method: "POST", key, revision: session.revision, body: { type: "buy", id: "kiosk" } }),
    apiRequest("/api/v1/action", { id, method: "POST", key, revision: session.revision, body: { type: "buy", id: "kiosk" } })
  ]);

  assert.deepEqual(requests.map(item => item.status).sort(), [200, 200]);
  assert.equal(requests.filter(item => item.body.replayed === false).length, 1);
  assert.equal(requests.filter(item => item.body.replayed === true).length, 1);
  const stored = await pool.query("SELECT revision, game_state FROM tycoon_players WHERE telegram_user_id = $1", [id]);
  const receipts = await pool.query("SELECT COUNT(*)::int AS count FROM tycoon_action_receipts WHERE telegram_user_id = $1", [id]);
  assert.equal(Number(stored.rows[0].revision), session.revision + 1);
  assert.equal(stored.rows[0].game_state.state.businesses.kiosk, 1);
  assert.equal(stored.rows[0].game_state.state.coins, 80);
  assert.equal(receipts.rows[0].count, 1);
  const leaderboardScore = await pool.query(
    "SELECT weekly_tp, empire_tp FROM tycoon_weekly_scores WHERE telegram_user_id = $1",
    [id]
  );
  assert.equal(leaderboardScore.rowCount, 1, "an idempotent replay must not create a second leaderboard award");
  assert.equal(Number(leaderboardScore.rows[0].weekly_tp), 2);
  assert.equal(Number(leaderboardScore.rows[0].empire_tp), 2);
  const leaderboardLedger = await pool.query(
    "SELECT COUNT(*)::int AS count, COALESCE(SUM(points), 0)::numeric AS points FROM tycoon_listing_points_ledger WHERE telegram_user_id = $1 AND action_type = 'buy' AND category = 'empire'",
    [id]
  );
  assert.equal(leaderboardLedger.rows[0].count, 1, "an idempotent replay must create only one Listing Points ledger entry");
  assert.equal(Number(leaderboardLedger.rows[0].points), 2);
  const actionQuota = await pool.query(
    "SELECT COALESCE(SUM(request_count), 0)::int AS count FROM tycoon_rate_limits WHERE telegram_user_id = $1 AND limiter_name = $2",
    [id, "action"]
  );
  assert.equal(actionQuota.rows[0].count, 1, "an idempotent replay must not consume a second action quota");
});

test("PostgreSQL handles concurrent actions across more players than the API connection pool without starving rate-limit checks", { skip: !enabled }, async () => {
  // The API pool is deliberately capped at five connections. Every action must
  // consume its quota on the same connection already holding the player lock.
  const players = await Promise.all(Array.from({ length: 12 }, async () => {
    const id = nextPlayerId();
    const session = await createSession(id);
    return { id, revision: session.revision };
  }));

  const actions = await Promise.all(players.map(({ id, revision }, index) =>
    apiRequest("/api/v1/action", {
      id,
      method: "POST",
      key: "integration-pool-stress-" + id + "-" + index,
      revision,
      body: { type: "buy", id: "kiosk" }
    })
  ));

  assert.deepEqual(actions.map(item => item.status), Array(12).fill(200),
    "all independent players should complete a purchase despite the five-connection pool");
  assert.ok(actions.every(item => item.body.replayed === false));

  const stored = await pool.query(
    "SELECT telegram_user_id, revision, game_state FROM tycoon_players WHERE telegram_user_id = ANY($1::bigint[])",
    [players.map(player => player.id)]
  );
  assert.equal(stored.rowCount, players.length);
  for (const row of stored.rows) {
    assert.equal(Number(row.revision), 2);
    assert.equal(row.game_state.state.businesses.kiosk, 1);
    assert.equal(row.game_state.state.coins, 80);
  }

  const quotas = await pool.query(
    "SELECT telegram_user_id, SUM(request_count)::int AS count FROM tycoon_rate_limits WHERE telegram_user_id = ANY($1::bigint[]) AND limiter_name = 'action' GROUP BY telegram_user_id",
    [players.map(player => player.id)]
  );
  assert.equal(quotas.rowCount, players.length);
  assert.ok(quotas.rows.every(row => row.count === 1),
    "each committed action must consume exactly one action quota");
});

test("PostgreSQL accrues offline income exactly once across concurrent session refreshes", { skip: !enabled }, async () => {
  const id = nextPlayerId();
  const session = await createSession(id);
  const savedAt = Date.now() - 2 * 60 * 60 * 1000;
  const seed = createInitialState(savedAt);
  seed.businesses.kiosk = 3;
  await pool.query(
    "UPDATE tycoon_players SET game_state = $2::jsonb WHERE telegram_user_id = $1",
    [id, JSON.stringify(encodePersistedGameState(seed))]
  );

  const refreshes = await Promise.all(Array.from({ length: 8 }, () =>
    apiRequest("/api/v1/session", { id, method: "POST" })
  ));
  assert.ok(refreshes.every(item => item.status === 200),
    "all concurrent session refreshes should succeed");

  const stored = await pool.query(
    "SELECT revision, game_state FROM tycoon_players WHERE telegram_user_id = $1",
    [id]
  );
  assert.equal(stored.rowCount, 1);
  const persisted = stored.rows[0].game_state.state;
  const expected = accrueOffline(seed, persisted.lastAt);

  assert.equal(Number(stored.rows[0].revision), session.revision + 8,
    "each serialized session refresh should advance exactly one revision");
  assert.ok(persisted.lastAt >= savedAt);
  assert.ok(persisted.lastAt <= Date.now());
  assert.ok(expected.earned > 0);
  assert.ok(Math.abs(persisted.coins - expected.state.coins) < 0.01,
    "concurrent sessions must persist the same offline earnings as one accrual through the final watermark");
  assert.ok(Math.abs(persisted.lifetime - expected.state.lifetime) < 0.01,
    "offline lifetime earnings must not be duplicated across concurrent sessions");
});

test("PostgreSQL rejects reuse of a committed idempotency key for a different action", { skip: !enabled }, async () => {
  const id = nextPlayerId();
  const session = await createSession(id);
  const key = "integration-fingerprint-" + id;
  const first = await apiRequest("/api/v1/action", {
    id, method: "POST", key, revision: session.revision, body: { type: "tap" }
  });
  assert.equal(first.status, 200);
  const replayWithDifferentPayload = await apiRequest("/api/v1/action", {
    id, method: "POST", key, revision: session.revision + 1, body: { type: "buy", id: "kiosk" }
  });
  assert.equal(replayWithDifferentPayload.status, 409);
  assert.equal(replayWithDifferentPayload.body.error, "IDEMPOTENCY_KEY_REUSED");
  const stored = await pool.query("SELECT revision, game_state FROM tycoon_players WHERE telegram_user_id = $1", [id]);
  assert.equal(Number(stored.rows[0].revision), session.revision + 1);
  assert.equal(stored.rows[0].game_state.state.taps, 1);
  assert.equal(stored.rows[0].game_state.state.businesses.kiosk || 0, 0);
});

test("PostgreSQL rejects one of two concurrent stale-revision purchases without double-spending", { skip: !enabled }, async () => {
  const id = nextPlayerId();
  const session = await createSession(id);
  const requests = await Promise.all([
    apiRequest("/api/v1/action", { id, method: "POST", key: "integration-buy-a-" + id, revision: session.revision, body: { type: "buy", id: "kiosk" } }),
    apiRequest("/api/v1/action", { id, method: "POST", key: "integration-buy-b-" + id, revision: session.revision, body: { type: "buy", id: "kiosk" } })
  ]);

  assert.equal(requests.filter(item => item.status === 200).length, 1);
  assert.equal(requests.filter(item => item.status === 409).length, 1);
  const conflict = requests.find(item => item.status === 409);
  assert.equal(conflict.body.error, "REVISION_CONFLICT");
  const stored = await pool.query("SELECT revision, game_state FROM tycoon_players WHERE telegram_user_id = $1", [id]);
  assert.equal(Number(stored.rows[0].revision), session.revision + 1);
  assert.equal(stored.rows[0].game_state.state.businesses.kiosk, 1);
  assert.equal(stored.rows[0].game_state.state.buys, 1);
});

test("PostgreSQL serializes competing purchases, upgrades and research with distinct idempotency keys", { skip: !enabled }, async () => {
  const scenarios = [
    { name: "purchase", action: { type: "buy", id: "kiosk" }, expected: state => state.businesses.kiosk === 2 && state.upgrades.kiosk === 0 },
    { name: "upgrade", action: { type: "upgrade", id: "kiosk" }, expected: state => state.businesses.kiosk === 1 && state.upgrades.kiosk === 1 },
    { name: "research", action: { type: "research", id: "automation" }, expected: state => state.research.automation === 1 }
  ];

  for (const scenario of scenarios) {
    const id = nextPlayerId();
    const session = await createSession(id);
    const seeded = createInitialState(Date.now());
    seeded.coins = 1_000_000;
    seeded.lifetime = 1_000_000;
    seeded.businesses.kiosk = 1;
    await pool.query(
      "UPDATE tycoon_players SET game_state = $2::jsonb WHERE telegram_user_id = $1",
      [id, JSON.stringify(encodePersistedGameState(seeded))]
    );

    const requests = await Promise.all([
      apiRequest("/api/v1/action", {
        id, method: "POST", key: "integration-" + scenario.name + "-race-a-" + id,
        revision: session.revision, body: scenario.action
      }),
      apiRequest("/api/v1/action", {
        id, method: "POST", key: "integration-" + scenario.name + "-race-b-" + id,
        revision: session.revision, body: scenario.action
      })
    ]);

    assert.equal(requests.filter(item => item.status === 200).length, 1,
      scenario.name + ": exactly one competing action must commit");
    assert.equal(requests.filter(item => item.status === 409).length, 1,
      scenario.name + ": the stale competing action must receive a revision conflict");
    assert.equal(requests.find(item => item.status === 409).body.error, "REVISION_CONFLICT");

    const stored = await pool.query(
      "SELECT revision, game_state FROM tycoon_players WHERE telegram_user_id = $1",
      [id]
    );
    assert.equal(Number(stored.rows[0].revision), session.revision + 1);
    const state = stored.rows[0].game_state.state;
    assert.equal(scenario.expected(state), true, scenario.name + ": only one state transition may be persisted");
    assert.ok(state.coins < 1_000_000, scenario.name + ": exactly one operation must charge the player");
  }
});

test("PostgreSQL preserves one coherent state when a purchase races an upgrade", { skip: !enabled }, async () => {
  const id = nextPlayerId();
  const session = await createSession(id);
  const seeded = createInitialState(Date.now());
  seeded.coins = 1_000_000;
  seeded.lifetime = 1_000_000;
  seeded.businesses.kiosk = 1;
  await pool.query(
    "UPDATE tycoon_players SET game_state = $2::jsonb WHERE telegram_user_id = $1",
    [id, JSON.stringify(encodePersistedGameState(seeded))]
  );

  const requests = await Promise.all([
    apiRequest("/api/v1/action", {
      id, method: "POST", key: "integration-mixed-race-buy-" + id,
      revision: session.revision, body: { type: "buy", id: "kiosk" }
    }),
    apiRequest("/api/v1/action", {
      id, method: "POST", key: "integration-mixed-race-upgrade-" + id,
      revision: session.revision, body: { type: "upgrade", id: "kiosk" }
    })
  ]);

  assert.equal(requests.filter(item => item.status === 200).length, 1);
  assert.equal(requests.filter(item => item.status === 409).length, 1);
  const stored = await pool.query(
    "SELECT revision, game_state FROM tycoon_players WHERE telegram_user_id = $1",
    [id]
  );
  assert.equal(Number(stored.rows[0].revision), session.revision + 1);
  const state = stored.rows[0].game_state.state;
  const purchaseWon = state.businesses.kiosk === 2 && state.upgrades.kiosk === 0 && state.buys === 1;
  const upgradeWon = state.businesses.kiosk === 1 && state.upgrades.kiosk === 1 && state.buys === 0;
  assert.ok(purchaseWon || upgradeWon,
    "the persisted business state must match exactly one complete winning operation");
});

test("PostgreSQL enforces weekly Listing Points caps and resets categories at the next UTC week", { skip: !enabled }, async () => {
  const id = nextPlayerId();
  await createSession(id);
  const player = await pool.query(
    "SELECT created_at FROM tycoon_players WHERE telegram_user_id = $1",
    [id]
  );
  assert.equal(player.rowCount, 1);

  // Seed the first week just below the strategy cap, with a matching audit entry.
  await pool.query(
    "INSERT INTO tycoon_weekly_scores (telegram_user_id, week_start, league, strategy_tp, weekly_tp) VALUES ($1, $2, 'rookie', 19.5, 19.5)",
    [id, "2027-01-04"]
  );
  await pool.query(
    "INSERT INTO tycoon_listing_points_ledger (telegram_user_id, week_start, action_type, category, points) VALUES ($1, $2, 'research', 'strategy', 19.5)",
    [id, "2027-01-04"]
  );

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const capped = await recordLeaderboardAction(client, {
      playerId: id,
      createdAt: player.rows[0].created_at,
      actionType: "research",
      timestamp: Date.parse("2027-01-04T12:00:00.000Z")
    });
    const nextWeek = await recordLeaderboardAction(client, {
      playerId: id,
      createdAt: player.rows[0].created_at,
      actionType: "research",
      timestamp: Date.parse("2027-01-11T12:00:00.000Z")
    });
    await client.query("COMMIT");
    assert.equal(capped.strategy_tp, 20, "the first week must stop exactly at the strategy cap");
    assert.equal(nextWeek.strategy_tp, 5, "the next UTC week must start with a fresh category allowance");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }

  const aggregates = await pool.query(
    "SELECT week_start, strategy_tp, weekly_tp FROM tycoon_weekly_scores WHERE telegram_user_id = $1 ORDER BY week_start",
    [id]
  );
  assert.equal(aggregates.rowCount, 2);
  assert.deepEqual(aggregates.rows.map(row => ({
    week: new Date(row.week_start).toISOString().slice(0, 10),
    strategy: Number(row.strategy_tp),
    total: Number(row.weekly_tp)
  })), [
    { week: "2027-01-04", strategy: 20, total: 20 },
    { week: "2027-01-11", strategy: 5, total: 5 }
  ]);

  const ledger = await pool.query(
    "SELECT COALESCE(SUM(points), 0)::numeric AS total, COUNT(*)::int AS count FROM tycoon_listing_points_ledger WHERE telegram_user_id = $1",
    [id]
  );
  assert.equal(Number(ledger.rows[0].total), 25);
  assert.equal(ledger.rows[0].count, 3);

  const summary = await getListingPointsSummary(pool, { playerId: id, limit: 50 });
  assert.equal(summary.balance, 25, "all-time balance must match the complete ledger total");
  assert.equal(summary.entries.length, 3);
  assert.equal(summary.entries.reduce((sum, entry) => sum + entry.points, 0), 25);
});

test("PostgreSQL allows a legacy save import after an untouched server session advances its time anchors", { skip: !enabled }, async () => {
  const id = nextPlayerId();
  const session = await createSession(id);
  const imported = await apiRequest("/api/v1/migrate-local-save", {
    id,
    method: "POST",
    body: {
      format: "TYCOON_EMPIRE_SAVE",
      schemaVersion: 1,
      state: { coins: 900, lifetime: 1000, businesses: { kiosk: 2 }, lastAt: 0, lastTapAt: 0, energyAt: 0 }
    }
  });

  assert.equal(imported.status, 200, JSON.stringify(imported.body));
  assert.equal(imported.body.alreadyImported, false);
  assert.equal(imported.body.revision, session.revision + 1);
  assert.equal(imported.body.state.coins, 300);
  assert.equal(imported.body.state.businesses.kiosk, 2);
  assert.equal(imported.body.state.energyAt, imported.body.state.lastAt);

  const stored = await pool.query(
    "SELECT revision, game_state, leaderboard_eligible FROM tycoon_players WHERE telegram_user_id = $1",
    [id]
  );
  assert.equal(Number(stored.rows[0].revision), session.revision + 1);
  assert.equal(stored.rows[0].game_state.state.energyAt, stored.rows[0].game_state.state.lastAt);
  assert.equal(stored.rows[0].leaderboard_eligible, false);
});
test("PostgreSQL attributes a concurrent first-launch referral exactly once", { skip: !enabled }, async () => {
  const inviterId = nextPlayerId();
  const invitedId = nextPlayerId();
  await createSession(inviterId);
  const token = createHmac("sha256", "TYCOON_EMPIRE_REFERRAL_V1")
    .update(botToken)
    .digest();
  const signature = createHmac("sha256", token)
    .update("ref:" + inviterId)
    .digest()
    .subarray(0, 24)
    .toString("base64url");
  const startParam = "ref_" + inviterId + "_" + signature;

  const sessions = await Promise.all([
    createSession(invitedId, startParam),
    createSession(invitedId, startParam)
  ]);
  assert.equal(sessions.length, 2);
  const referrals = await pool.query(
    "SELECT COUNT(*)::int AS count FROM tycoon_referrals WHERE referrer_user_id = $1 AND referred_user_id = $2",
    [inviterId, invitedId]
  );
  assert.equal(referrals.rows[0].count, 1);
  const summary = await apiRequest("/api/v1/referrals", { id: inviterId });
  assert.equal(summary.status, 200);
  assert.equal(summary.body.count, 1);
  assert.equal(summary.body.rewards.filter(item => item.unlocked).length, 1);
});

test("PostgreSQL attributes a concurrent first launch to only one of two competing inviters", { skip: !enabled }, async () => {
  const inviterA = nextPlayerId();
  const inviterB = nextPlayerId();
  const invitedId = nextPlayerId();
  await Promise.all([createSession(inviterA), createSession(inviterB)]);

  const makeStartParam = referrerId => {
    const token = createHmac("sha256", "TYCOON_EMPIRE_REFERRAL_V1")
      .update(botToken)
      .digest();
    const signature = createHmac("sha256", token)
      .update("ref:" + referrerId)
      .digest()
      .subarray(0, 24)
      .toString("base64url");
    return "ref_" + referrerId + "_" + signature;
  };

  const sessions = await Promise.all([
    createSession(invitedId, makeStartParam(inviterA)),
    createSession(invitedId, makeStartParam(inviterB))
  ]);
  assert.equal(sessions.length, 2);

  const attribution = await pool.query(
    "SELECT referrer_user_id FROM tycoon_referrals WHERE referred_user_id = $1",
    [invitedId]
  );
  assert.equal(attribution.rowCount, 1);
  assert.ok([inviterA, inviterB].includes(String(attribution.rows[0].referrer_user_id)));

  const summaries = await Promise.all([
    apiRequest("/api/v1/referrals", { id: inviterA }),
    apiRequest("/api/v1/referrals", { id: inviterB })
  ]);
  assert.deepEqual(summaries.map(item => item.body.count).sort(), [0, 1]);
});
