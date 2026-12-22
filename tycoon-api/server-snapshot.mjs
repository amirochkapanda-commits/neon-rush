import { accrueOffline, decodePersistedGameState, GameError } from "./game.mjs";

const MAX_POSTGRES_BIGINT = 9_223_372_036_854_775_807n;
const MAX_DATE_TIMESTAMP = 8_640_000_000_000_000;

function isValidPlayerId(playerId) {
  if (typeof playerId !== "string" || !/^[1-9]\\d{0,18}$/.test(playerId)) return false;
  try {
    return BigInt(playerId) <= MAX_POSTGRES_BIGINT;
  } catch {
    return false;
  }
}

function parseRevision(value) {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value >= 0 ? value : null;
  }
  if (typeof value !== "string" || !/^(0|[1-9]\\d*)$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

export async function getGameSnapshot(pool, playerId, timestamp = Date.now()) {
  if (!pool || typeof pool.query !== "function") {
    throw new TypeError("database pool is required");
  }
  if (!isValidPlayerId(playerId)) {
    throw new TypeError("playerId is invalid");
  }
  if (!Number.isSafeInteger(timestamp) || timestamp < 0 || timestamp > MAX_DATE_TIMESTAMP) {
    throw new TypeError("timestamp must be a valid non-negative date timestamp");
  }

  // This is intentionally a read-only query. The returned state includes projected
  // offline earnings, while the persisted watermark and player revision stay unchanged.
  const result = await pool.query(
    "SELECT game_state, revision FROM tycoon_players WHERE telegram_user_id = $1",
    [playerId]
  );
  const row = result.rows?.[0];
  if (!row) {
    throw new GameError(
      "PLAYER_NOT_FOUND",
      "Player session is required before reading a game snapshot.",
      404
    );
  }

  const revision = parseRevision(row.revision);
  if (revision === null) {
    throw new GameError("INVALID_REVISION", "Player revision is invalid.", 500);
  }

  const decoded = decodePersistedGameState(row.game_state, timestamp);
  const accrued = accrueOffline(decoded.state, timestamp);
  return Object.freeze({
    state: accrued.state,
    revision,
    offlineEarned: accrued.earned,
    serverTime: new Date(timestamp).toISOString()
  });
}
