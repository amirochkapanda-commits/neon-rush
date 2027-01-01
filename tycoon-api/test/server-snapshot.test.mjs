import test from "node:test";
import assert from "node:assert/strict";
import { getGameSnapshot } from "../server-snapshot.mjs";
import { createInitialState, applyGameAction, encodePersistedGameState, GameError } from "../game.mjs";

test("game snapshot projects offline income with a read-only database query", async () => {
  const savedAt = Date.parse("2026-12-14T12:00:00.000Z");
  const state = createInitialState(savedAt);
  state.businesses.kiosk = 2;
  const persisted = encodePersistedGameState(state);
  const calls = [];
  const pool = {
    async query(sql, values) {
      calls.push({ sql, values });
      return {
        rowCount: 1,
        rows: [{ game_state: persisted, revision: "17" }]
      };
    }
  };

  const timestamp = savedAt + 60 * 60 * 1000;
  const snapshot = await getGameSnapshot(pool, "123456789", timestamp);

  assert.equal(snapshot.revision, 17);
  assert.ok(snapshot.offlineEarned > 0);
  assert.equal(snapshot.state.lastAt, timestamp);
  assert.equal(snapshot.serverTime, new Date(timestamp).toISOString());
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].values, ["123456789"]);
  assert.match(calls[0].sql, /^SELECT game_state, revision FROM tycoon_players/);
  assert.doesNotMatch(calls[0].sql, /\b(?:UPDATE|INSERT|DELETE)\b/i);
  assert.equal(persisted.state.lastAt, savedAt, "the persisted snapshot must not be mutated");
});

test("game snapshot never projects more than five hours of offline income", async () => {
  const savedAt = Date.parse("2026-12-14T12:00:00.000Z");
  const state = createInitialState(savedAt);
  state.businesses.kiosk = 10;
  const persisted = encodePersistedGameState(state);
  const pool = {
    async query() {
      return { rowCount: 1, rows: [{ game_state: persisted, revision: "4" }] };
    }
  };

  const timestamp = savedAt + 24 * 60 * 60 * 1000;
  const snapshot = await getGameSnapshot(pool, "123456789", timestamp);
  const expected = 6 / 3600 * 10 * 5 * 60 * 60;
  assert.ok(Math.abs(snapshot.offlineEarned - expected) < 1e-8);
  assert.equal(snapshot.state.lastAt, timestamp);
  assert.equal(snapshot.revision, 4);
  assert.equal(persisted.state.lastAt, savedAt);
});


test("game snapshot rejects player IDs outside the positive PostgreSQL BIGINT range before querying", async () => {
  let queries = 0;
  const pool = { query: async () => { queries += 1; return { rows: [] }; } };
  for (const id of ["0", "00", "-1", "9223372036854775808", "12345678901234567890", " 123"]) {
    await assert.rejects(getGameSnapshot(pool, id), TypeError, id);
  }
  assert.equal(queries, 0);
});

test("game snapshot rejects timestamps outside the JavaScript Date range", async () => {
  let queries = 0;
  const pool = { query: async () => { queries += 1; return { rows: [] }; } };
  await assert.rejects(getGameSnapshot(pool, "123", 8_640_000_000_000_001), TypeError);
  assert.equal(queries, 0);
});

test("game snapshot rejects null, non-canonical and unsafe database revisions", async () => {
  const timestamp = Date.parse("2026-12-14T12:00:00.000Z");
  const persisted = encodePersistedGameState(createInitialState(timestamp));
  for (const revision of [null, undefined, "", "00", "-1", "1.0", "9007199254740992", Number.NaN]) {
    const pool = { query: async () => ({ rows: [{ game_state: persisted, revision }] }) };
    await assert.rejects(
      getGameSnapshot(pool, "123", timestamp),
      error => error instanceof GameError && error.code === "INVALID_REVISION",
      String(revision)
    );
  }
});

test("game snapshot requires an existing player row", async () => {
  const pool = { query: async () => ({ rowCount: 0, rows: [] }) };
  await assert.rejects(
    getGameSnapshot(pool, "123456789", Date.parse("2026-12-14T12:00:00.000Z")),
    error => error instanceof GameError && error.code === "PLAYER_NOT_FOUND" && error.status === 404
  );
});

test("game snapshot validates player identity, timestamp and revision", async () => {
  const timestamp = Date.parse("2026-12-14T12:00:00.000Z");
  const state = encodePersistedGameState(createInitialState(timestamp));
  const pool = { query: async () => ({ rowCount: 1, rows: [{ game_state: state, revision: "not-a-number" }] }) };

  await assert.rejects(getGameSnapshot({}, "123", timestamp), TypeError);
  await assert.rejects(getGameSnapshot(pool, "12x", timestamp), TypeError);
  await assert.rejects(getGameSnapshot(pool, "123", timestamp + 0.5), TypeError);
  await assert.rejects(
    getGameSnapshot(pool, "123", timestamp),
    error => error instanceof GameError && error.code === "INVALID_REVISION"
  );
});


test("read-only game snapshot resets daily progress at UTC midnight without clearing permanent progress", async () => {
  const savedAt = Date.parse("2026-12-14T23:59:00.000Z");
  const state = createInitialState(savedAt);
  state.daily.taps = 10;
  state.daily.buys = 3;
  state.daily.upgrades = 1;
  state.daily.researches = 1;
  state.daily.earned = 750;
  state.daily.claimed = true;
  state.daily.quests = {
    tap10: true,
    buy3: true,
    upgrade1: true,
    earn500: true,
    research1: true
  };
  state.streak = 7;
  state.lastDailyClaim = "2026-12-14";
  state.achievementClaims.first = true;
  state.lifetime = 500;
  const persisted = encodePersistedGameState(state);
  const pool = {
    async query() {
      return { rowCount: 1, rows: [{ game_state: persisted, revision: "21" }] };
    }
  };

  const snapshot = await getGameSnapshot(pool, "123456789", Date.parse("2026-12-15T00:00:01.000Z"));

  assert.equal(snapshot.state.daily.date, "2026-12-15");
  assert.equal(snapshot.state.daily.taps, 0);
  assert.equal(snapshot.state.daily.buys, 0);
  assert.equal(snapshot.state.daily.upgrades, 0);
  assert.equal(snapshot.state.daily.researches, 0);
  assert.equal(snapshot.state.daily.earned, 0);
  assert.equal(snapshot.state.daily.claimed, false);
  assert.deepEqual(snapshot.state.daily.quests, {
    tap10: false,
    buy3: false,
    earn500: false,
    upgrade1: false
  });
  assert.equal(snapshot.state.streak, 7);
  assert.equal(snapshot.state.lastDailyClaim, "2026-12-14");
  assert.equal(snapshot.state.achievementClaims.first, true);
  assert.equal(snapshot.state.lifetime, 500);
  assert.equal(snapshot.revision, 21);
  assert.equal(persisted.state.daily.date, "2026-12-14", "snapshot projection must not write the daily reset to storage");
  assert.equal(persisted.state.daily.claimed, true);
});

test("same-day game snapshots preserve daily quest progress and claimed rewards", async () => {
  const savedAt = Date.parse("2026-12-14T08:00:00.000Z");
  const state = createInitialState(savedAt);
  state.daily.taps = 8;
  state.daily.quests.tap10 = false;
  state.daily.claimed = true;
  const persisted = encodePersistedGameState(state);
  const pool = {
    async query() {
      return { rowCount: 1, rows: [{ game_state: persisted, revision: "8" }] };
    }
  };

  const snapshot = await getGameSnapshot(pool, "123456789", savedAt + 60 * 60 * 1000);

  assert.equal(snapshot.state.daily.date, "2026-12-14");
  assert.equal(snapshot.state.daily.taps, 8);
  assert.equal(snapshot.state.daily.claimed, true);
  assert.equal(snapshot.state.daily.quests.tap10, false);
  assert.equal(snapshot.revision, 8);
});


test("a projected offline snapshot followed by an action awards offline income exactly once", async () => {
  const savedAt = Date.parse("2026-12-14T12:00:00.000Z");
  const actionAt = savedAt + 2 * 60 * 60 * 1000;
  const state = createInitialState(savedAt);
  state.businesses.kiosk = 3;
  const persisted = encodePersistedGameState(state);
  const pool = {
    async query() {
      return { rowCount: 1, rows: [{ game_state: persisted, revision: "12" }] };
    }
  };

  const snapshot = await getGameSnapshot(pool, "123456789", actionAt);
  const action = applyGameAction(persisted.state, { type: "tap" }, actionAt);

  assert.ok(snapshot.offlineEarned > 0);
  assert.equal(action.result.offlineEarned, snapshot.offlineEarned);
  assert.equal(action.state.lastAt, snapshot.state.lastAt);
  assert.equal(action.state.coins, snapshot.state.coins + action.result.reward);
  assert.equal(persisted.state.lastAt, savedAt, "the read-only snapshot must not mutate persisted state");
});
