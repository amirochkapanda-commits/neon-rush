export async function consumeDatabaseRateLimit(pool, {
  playerId,
  scope,
  limit,
  windowMs,
  timestamp = Date.now()
} = {}) {
  if (!pool || typeof pool.query !== "function") throw new TypeError("pool.query is required");
  if (typeof playerId !== "string" || !/^\d{1,20}$/.test(playerId)) throw new TypeError("playerId must be a numeric Telegram ID");
  if (typeof scope !== "string" || !/^[a-z][a-z0-9_-]{0,31}$/.test(scope)) throw new TypeError("scope is invalid");
  if (!Number.isSafeInteger(limit) || limit < 1) throw new TypeError("limit must be a positive safe integer");
  if (!Number.isSafeInteger(windowMs) || windowMs < 1) throw new TypeError("windowMs must be a positive safe integer");
  if (!Number.isFinite(timestamp) || timestamp < 0) throw new TypeError("timestamp must be a non-negative finite number");

  const windowStart = new Date(Math.floor(timestamp / windowMs) * windowMs);
  const result = await pool.query(
    `WITH cleanup AS (
       DELETE FROM tycoon_rate_limits
       WHERE telegram_user_id = $1 AND limiter_name = $2
         AND window_start < $5::timestamptz - ($4 * 2) * INTERVAL '1 millisecond'
     ),
     hit AS (
       INSERT INTO tycoon_rate_limits (telegram_user_id, limiter_name, window_start, request_count)
       VALUES ($1, $2, $6::timestamptz, 1)
       ON CONFLICT (telegram_user_id, limiter_name, window_start)
       DO UPDATE SET request_count = tycoon_rate_limits.request_count + 1
       WHERE tycoon_rate_limits.request_count < $3
       RETURNING request_count
     )
     SELECT request_count FROM hit`,
    [playerId, scope, limit, windowMs, new Date(timestamp), windowStart]
  );

  if (result.rowCount === 1) {
    return Object.freeze({ allowed: true, remaining: limit - Number(result.rows[0].request_count), retryAfterSeconds: 0 });
  }
  return Object.freeze({
    allowed: false,
    remaining: 0,
    retryAfterSeconds: Math.max(1, Math.ceil((windowStart.getTime() + windowMs - timestamp) / 1000))
  });
}
