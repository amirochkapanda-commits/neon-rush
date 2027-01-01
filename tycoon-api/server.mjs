import http from "node:http";
import { migrateLegacySave } from "./save-migration.mjs";
import { createTelegramBotService, verifyTelegramWebhookSecret } from "./telegram-bot.mjs";
import { configureHttpServer } from "./http-server-config.mjs";
import { parseAllowedOrigins } from "./origin-policy.mjs";
import { applyCors } from "./cors-response.mjs";
import { readFile } from "node:fs/promises";
import { Pool } from "pg";
import { createDatabasePoolConfig } from "./database-pool-config.mjs";
import { createInitialState, accrueOffline, applyGameAction, validateGameAction, decodePersistedGameState, encodePersistedGameState, GameError, requiresReferralCount } from "./game.mjs";
import { verifyTelegramInitData, TelegramAuthError } from "./telegram-auth.mjs";
import { consumeDatabaseRateLimit } from "./database-rate-limit.mjs";
import { getLeaderboard, getListingPointsSummary, recordEligibleLeaderboardAction } from "./leaderboard.mjs";
import { parseLeaderboardPeriod } from "./leaderboard-period.mjs";
import { IdempotencyKeyError } from "./idempotency.mjs";
import { createDatabaseReadiness } from "./database-ready.mjs";
import { startApiListener } from "./server-startup.mjs";
import { readJsonRequest, RequestBodyError } from "./request-body.mjs";
import { RevisionHeaderError, assertExpectedRevision, incrementRevision, RevisionConflictError, RevisionStateError } from "./revision.mjs";
import { prepareActionRequest } from "./prepare-action-request.mjs";
import { referralProgress, recordReferralForAuthenticatedPlayer } from "./referrals.mjs";
import { createSignedReferralStartParam, resolveReferralIdentity } from "./referral-token.mjs";
import { getGameSnapshot } from "./server-snapshot.mjs";
import { applyApiSecurityHeaders, sendApiPreflightResponse } from "./response-security.mjs";

const PORT = Number(process.env.PORT) || 10000;
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || "";
const DATABASE_URL = process.env.DATABASE_URL || "";
const ALLOWED_ORIGINS = parseAllowedOrigins(process.env.ALLOWED_ORIGINS);
const TELEGRAM_BOT_USERNAME = (process.env.TELEGRAM_BOT_USERNAME || "").replace(/^@/, "").trim();
const TELEGRAM_APP_SHORT_NAME = (process.env.TELEGRAM_APP_SHORT_NAME || "").trim();
const TELEGRAM_WEB_APP_URL = process.env.TELEGRAM_WEB_APP_URL || "https://tycoon-empire-p0us.onrender.com";
const telegramBot = BOT_TOKEN ? createTelegramBotService({ botToken: BOT_TOKEN, webAppUrl: TELEGRAM_WEB_APP_URL }) : null;
const referralConfig = Object.freeze({
  botUsername: /^[A-Za-z0-9_]{5,32}$/.test(TELEGRAM_BOT_USERNAME) ? TELEGRAM_BOT_USERNAME : null,
  appShortName: /^[A-Za-z0-9_-]{1,64}$/.test(TELEGRAM_APP_SHORT_NAME) ? TELEGRAM_APP_SHORT_NAME : null
});

const pool = DATABASE_URL ? new Pool(createDatabasePoolConfig({
  connectionString: DATABASE_URL,
  sslEnabled: process.env.PG_SSL === "true"
})) : null;

const database = createDatabaseReadiness({
  pool,
  readSchema: () => readFile(new URL("./schema.sql", import.meta.url), "utf8"),
  onReady: () => console.log("[tycoon-api] database ready"),
  onError: error => console.error("[tycoon-api] database initialization failed:", error?.name || "Error")
});

if (pool) {
  pool.on("error", error => {
    database.markUnavailable();
    console.error("[tycoon-api] database connection lost:", error?.name || "Error");
  });
}

async function getReferralSummary(playerId) {
  await requireDatabase();
  const result = await pool.query(
    "SELECT COUNT(*)::bigint AS count FROM tycoon_referrals WHERE referrer_user_id = $1",
    [playerId]
  );
  return referralProgress(result.rows[0]?.count ?? "0");
}

async function enforceRateLimit(playerId, scope, limit, windowMs, queryable = pool) {
  if (queryable === pool) await requireDatabase();
  const result = await consumeDatabaseRateLimit(queryable, {
    playerId,
    scope,
    limit,
    windowMs,
    timestamp: Date.now()
  });
  if (!result.allowed) {
    const error = new GameError(
      "RATE_LIMITED",
      "Слишком много запросов. Попробуй немного позже.",
      429
    );
    error.retryAfterSeconds = result.retryAfterSeconds;
    throw error;
  }
}

function json(res, status, payload) {
  const body = JSON.stringify(payload);
  applyApiSecurityHeaders(res);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body)
  });
  res.end(body);
}

function authenticatedUser(req) {
  if (!BOT_TOKEN) throw new GameError("AUTH_NOT_CONFIGURED", "Telegram bot token is not configured.", 503);
  const header = req.headers.authorization || "";
  if (!header.startsWith("tma ")) throw new TelegramAuthError("AUTH_REQUIRED", "Telegram authentication is required.");
  const identity = verifyTelegramInitData(header.slice(4), BOT_TOKEN);
  // Direct-link startapp data is also exposed as tgWebAppStartParam by Telegram.
  // It is not accepted as a raw user claim: only server-issued HMAC tokens pass.
  const referral = resolveReferralIdentity(identity, req.headers["x-telegram-start-param"], BOT_TOKEN);
  return {
    ...identity,
    ...referral
  };
}

async function requireDatabase() {
  if (!pool || !(await database.ensureReady())) {
    throw new GameError("DATABASE_NOT_READY", "Game storage is not configured yet.", 503);
  }
}

async function withPlayer(identity, operation, idempotencyKey = null, actionHash = null, expectedRevision = null, needsReferralCount = false, beforeOperation = null) {
  await requireDatabase();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const createdPlayer = await client.query(
      "INSERT INTO tycoon_players (telegram_user_id, first_name, username, game_state) " +
      "VALUES ($1, $2, $3, $4::jsonb) ON CONFLICT (telegram_user_id) DO NOTHING RETURNING telegram_user_id",
      [identity.id, identity.firstName, identity.username, JSON.stringify(encodePersistedGameState(createInitialState()))]
    );
    const referralRecorded = await recordReferralForAuthenticatedPlayer(client, {
      playerId: identity.id,
      referrerId: identity.referrerId,
      isNewPlayer: createdPlayer.rowCount === 1
    });
    const selected = await client.query(
      "SELECT game_state, revision, created_at, leaderboard_eligible FROM tycoon_players WHERE telegram_user_id = $1 FOR UPDATE",
      [identity.id]
    );
    if (selected.rowCount !== 1) throw new Error("Player row unavailable after upsert");

    const decodedSave = decodePersistedGameState(selected.rows[0].game_state);
    const currentRevision = Number(selected.rows[0].revision);
    if (!Number.isSafeInteger(currentRevision) || currentRevision < 0) {
      throw new RevisionStateError();
    }
    if (idempotencyKey) {
      // Receipt pruning is batched after each 100 newly inserted receipts.
      // Replays still remain protected by the unique key and request fingerprint.
      const prior = await client.query(
        "SELECT request_hash, response FROM tycoon_action_receipts WHERE telegram_user_id = $1 AND idempotency_key = $2",
        [identity.id, idempotencyKey]
      );
      if (prior.rowCount === 1) {
        if (prior.rows[0].request_hash !== actionHash) {
          throw new GameError(
            "IDEMPOTENCY_KEY_REUSED",
            "Этот ключ уже использован для другого действия.",
            409
          );
        }
        if (decodedSave.needsMigration) {
          await client.query(
            "UPDATE tycoon_players SET game_state = $2::jsonb, updated_at = NOW(), last_seen_at = NOW() WHERE telegram_user_id = $1",
            [identity.id, JSON.stringify(encodePersistedGameState(decodedSave.state))]
          );
        }
        await client.query("COMMIT");
        // Return the latest locked player state, not the historical snapshot from the original response.
        return { state: accrueOffline(decodedSave.state, Date.now()).state, result: prior.rows[0].response.result, replayed: true, revision: currentRevision, referralRecorded };
      }
    }

    if (expectedRevision !== null) assertExpectedRevision(expectedRevision, currentRevision);
    // Committed idempotent retries exit above and must not consume a fresh action quota.
    if (typeof beforeOperation === "function") await beforeOperation(client);

    let referralCount = 0;
    if (needsReferralCount) {
      const referralCountResult = await client.query(
        "SELECT COUNT(*)::bigint AS count FROM tycoon_referrals WHERE referrer_user_id = $1",
        [identity.id]
      );
      const referralCountRaw = Number(referralCountResult.rows[0]?.count ?? 0);
      referralCount = Number.isSafeInteger(referralCountRaw) && referralCountRaw >= 0
        ? referralCountRaw
        : Number.MAX_SAFE_INTEGER;
    }
    const output = await operation(decodedSave.state, { referralCount });
    const updated = await client.query(
      "UPDATE tycoon_players SET first_name = $2, username = $3, game_state = $4::jsonb, " +
      "revision = revision + 1, updated_at = NOW(), last_seen_at = NOW() WHERE telegram_user_id = $1 RETURNING revision",
      [identity.id, identity.firstName, identity.username, JSON.stringify(encodePersistedGameState(output.state))]
    );
    const nextRevision = Number(updated.rows[0]?.revision);
    if (nextRevision !== incrementRevision(currentRevision)) throw new RevisionStateError();

    if (output.result?.type) {
      await recordEligibleLeaderboardAction(client, { eligible: selected.rows[0].leaderboard_eligible === true, playerId: identity.id, createdAt: selected.rows[0].created_at, actionType: output.result.type, timestamp: Date.now() });
    }

    if (idempotencyKey) {
      const receiptInsert = await client.query(
        "INSERT INTO tycoon_action_receipts (telegram_user_id, idempotency_key, request_hash, response) " +
        "VALUES ($1, $2, $3, $4::jsonb) RETURNING (receipt_id % 100 = 0) AS should_prune",
        [identity.id, idempotencyKey, actionHash, JSON.stringify({ result: output.result })]
      );
      // Prune expired and excess receipts in one bounded maintenance query per 100 actions.
      if (receiptInsert.rows[0]?.should_prune === true) {
        await client.query(
          "DELETE FROM tycoon_action_receipts WHERE telegram_user_id = $1 AND (" +
          "created_at < NOW() - INTERVAL '24 hours' OR idempotency_key NOT IN (" +
          "SELECT idempotency_key FROM tycoon_action_receipts WHERE telegram_user_id = $1 " +
          "ORDER BY receipt_id DESC LIMIT 1000))",
          [identity.id]
        );
      }
    }
    await client.query("COMMIT");
    return { ...output, revision: nextRevision, replayed: false, referralRecorded };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function route(req, res) {
  if (!applyCors(req, res, ALLOWED_ORIGINS)) return json(res, 403, { error: "ORIGIN_NOT_ALLOWED" });
  if (req.method === "OPTIONS") {
    return sendApiPreflightResponse(res);
  }

  const url = new URL(req.url, "http://localhost");

  if (req.method === "POST" && url.pathname === "/telegram/webhook") {
    if (!telegramBot || !verifyTelegramWebhookSecret(
      req.headers["x-telegram-bot-api-secret-token"],
      telegramBot.webhookSecret
    )) {
      return json(res, 403, { error: "WEBHOOK_FORBIDDEN" });
    }
    const update = await readJsonRequest(req, 64 * 1024);
    const handled = await telegramBot.handleUpdate(update);
    if (handled.handled && handled.command === "start") {
      console.info("[tycoon-api] Telegram /start handled; referral_payload=" + String(handled.referral === true));
    }
    return json(res, 200, { ok: true });
  }

  if (req.method === "GET" && url.pathname === "/health/live") {
    return json(res, 200, { status: "alive", service: "tycoon-empire-api" });
  }

  if (req.method === "GET" && url.pathname === "/health/ready") {
    const databaseReady = await database.ensureReady();
    const ready = Boolean(databaseReady && BOT_TOKEN);
    return json(res, ready ? 200 : 503, {
      status: ready ? "ready" : "not_configured",
      database: databaseReady ? "connected" : "not_connected",
      telegramAuth: BOT_TOKEN ? "configured" : "not_configured"
    });
  }

  if (req.method === "GET" && url.pathname === "/api/v1/leaderboard") {
    // Reject malformed query strings before authentication and database-backed rate limiting.
    const period = parseLeaderboardPeriod(url.searchParams);
    if (!period) throw new GameError("INVALID_LEADERBOARD_PERIOD", "Параметр period должен быть weekly или all-time.");
    const identity = authenticatedUser(req);
    await enforceRateLimit(identity.id, "leaderboard", 60, 60_000);
    const result = await getLeaderboard(pool, { playerId: identity.id, period, timestamp: Date.now() });
    return json(res, 200, result);
  }

  if (req.method === "GET" && url.pathname === "/api/v1/listing-points") {
    const identity = authenticatedUser(req);
    await enforceRateLimit(identity.id, "listing-points", 60, 60_000);
    const result = await getListingPointsSummary(pool, { playerId: identity.id, limit: 20 });
    return json(res, 200, result);
  }

  if (req.method === "GET" && url.pathname === "/api/v1/referral-config") {
    return json(res, 200, referralConfig);
  }

  if (req.method === "GET" && url.pathname === "/api/v1/referral-token") {
    const identity = authenticatedUser(req);
    await enforceRateLimit(identity.id, "referral-token", 30, 60_000);
    return json(res, 200, {
      startParam: createSignedReferralStartParam(identity.id, BOT_TOKEN)
    });
  }

  if (req.method === "GET" && url.pathname === "/api/v1/referrals") {
    const identity = authenticatedUser(req);
    await enforceRateLimit(identity.id, "referrals", 60, 60_000);
    return json(res, 200, await getReferralSummary(identity.id));
  }

  if (req.method === "GET" && url.pathname === "/api/v1/snapshot") {
    const identity = authenticatedUser(req);
    await enforceRateLimit(identity.id, "snapshot", 120, 60_000);
    const snapshot = await getGameSnapshot(pool, identity.id, Date.now());
    return json(res, 200, snapshot);
  }

  if (req.method === "POST" && url.pathname === "/api/v1/session") {
    const identity = authenticatedUser(req);
    await enforceRateLimit(identity.id, "session", 30, 60_000);
    const output = await withPlayer(identity, rawState => {
      const accrued = accrueOffline(rawState, Date.now());
      return { state: accrued.state, result: { offlineEarned: accrued.earned } };
    });
    if (identity.referralParamProvided) {
      const outcome = !identity.referrerId
        ? "invalid_or_unverified"
        : output.referralRecorded ? "recorded" : "not_recorded";
      console.info("[tycoon-api] referral attribution: " + outcome);
    }
    // Referral statistics are optional and have their own endpoint. Keep
    // the core game session independent from referral-query availability.
    return json(res, 200, {
      player: { id: identity.id, firstName: identity.firstName, username: identity.username },
      state: output.state,
      offlineEarned: output.result.offlineEarned,
      revision: output.revision,
      serverTime: new Date().toISOString()
    });
  }

  if (req.method === "POST" && url.pathname === "/api/v1/migrate-local-save") {
    const identity = authenticatedUser(req);
    await requireDatabase();
    await enforceRateLimit(identity.id, "save-migration", 3, 60_000);
    const payload = await readJsonRequest(req, 64 * 1024);
    if (!payload || payload.format !== "TYCOON_EMPIRE_SAVE" || payload.schemaVersion !== 1 ||
        !payload.state || typeof payload.state !== "object" || Array.isArray(payload.state)) {
      throw new GameError("INVALID_LEGACY_SAVE", "Файл старого сохранения имеет неверный формат.");
    }
    const migrated = await migrateLegacySave(pool, identity, payload.state, Date.now());
    return json(res, 200, {
      state: migrated.state,
      revision: migrated.revision,
      alreadyImported: migrated.alreadyImported,
      leaderboardTpImported: false,
      leaderboardEligible: false,
      serverTime: new Date().toISOString()
    });
  }

  if (req.method === "POST" && url.pathname === "/api/v1/action") {
    const identity = authenticatedUser(req);
    const prepared = await prepareActionRequest(req);
    // Taps are intentionally uncapped; energy remains their only gameplay limiter.
    // Check quota after idempotency replay lookup so a committed retry is free.
    const output = await withPlayer(
      identity,
      (rawState, context) => applyGameAction(rawState, prepared.action, Date.now(), context),
      prepared.idempotencyKey,
      prepared.actionHash,
      prepared.expectedRevision,
      requiresReferralCount(prepared.action),
      prepared.action.type === "tap" ? null : client => enforceRateLimit(identity.id, "action", 360, 60_000, client)
    );
    return json(res, 200, {
      state: output.state,
      result: output.result,
      replayed: output.replayed === true,
      revision: output.revision,
      serverTime: new Date().toISOString()
    });
  }

  return json(res, 404, { error: "NOT_FOUND" });
}

const server = configureHttpServer(http.createServer((req, res) => {
  route(req, res).catch(error => {
    if (error instanceof GameError || error instanceof TelegramAuthError || error instanceof IdempotencyKeyError || error instanceof RequestBodyError || error instanceof RevisionHeaderError || error instanceof RevisionConflictError || error instanceof RevisionStateError) {
      if (error.retryAfterSeconds) res.setHeader("Retry-After", String(error.retryAfterSeconds));
      return json(res, error.status || 400, { error: error.code, message: error.message });
    }
    const status = Number(error?.statusCode) || 500;
    if (status >= 500) console.error("[tycoon-api] request failed:", error?.name || "Error");
    return json(res, status, {
      error: status === 413 ? "BODY_TOO_LARGE" : "INTERNAL_ERROR",
      message: status >= 500 ? "Internal server error." : "Request failed."
    });
  });
}));

function start() {
  startApiListener({
    server,
    port: PORT,
    initialize: pool ? () => database.ensureReady() : null,
    onListening: () => {
      console.log("[tycoon-api] listening on port " + PORT);
      if (telegramBot && process.env.RENDER_EXTERNAL_URL) {
        telegramBot.configure({ webhookUrl: process.env.RENDER_EXTERNAL_URL })
          .then(() => console.log("[tycoon-api] Telegram bot commands and webhook configured"))
          .catch(error => {
            console.error("[tycoon-api] Telegram bot setup failed:", error?.name || "Error");
          });
      } else if (telegramBot) {
        console.warn("[tycoon-api] RENDER_EXTERNAL_URL is missing; Telegram webhook setup skipped");
      }
      if (!pool) {
        console.log("[tycoon-api] DATABASE_URL is not configured; game routes are disabled");
      }
    },
    onInitializationError: error => {
      console.error("[tycoon-api] database initialization failed:", error?.name || "Error");
    }
  });
}

process.on("SIGTERM", () => {
  server.close(async () => {
    if (pool) await pool.end().catch(() => {});
    process.exit(0);
  });
});

start();
