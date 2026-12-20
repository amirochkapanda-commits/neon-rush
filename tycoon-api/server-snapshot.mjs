import { accrueOffline, decodePersistedGameState, GameError } from "./game.mjs";

export async function getGameSnapshot(pool, playerId, timestamp = Date.now()) {
  if (!pool || typeof pool.query !== "function") {
    throw new TypeError("database pool is required");
  }
  if (typeof playerId !== "string" || !/^\\d{1,20}$/.test(playerId)) {
    throw new TypeError("playerId is invalid");
  }
  if (!Number.isSafeInteger(timestamp) || timestamp < 0) {
    throw new TypeError("timestamp must be a non-negative safe integer");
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

  const revision = Number(row.revision);
  if (!Number.isSafeInteger(revision) || revision < 0) {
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
