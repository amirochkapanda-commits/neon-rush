const MAX_POSTGRES_BIGINT = 9223372036854775807n;

function assertValidPlayerId(playerId) {
  if (typeof playerId !== "string" || !/^[1-9][0-9]{0,18}$/.test(playerId)) {
    throw new TypeError("playerId must be a positive PostgreSQL BIGINT");
  }
  try {
    if (BigInt(playerId) > MAX_POSTGRES_BIGINT) throw new TypeError("playerId must be a positive PostgreSQL BIGINT");
  } catch {
    throw new TypeError("playerId must be a positive PostgreSQL BIGINT");
  }
}

export async function consumeDatabaseRateLimit(pool, {
  playerId,
  scope,
  limit,
  windowMs
} = {}) {
  if (!pool || typeof pool.query !== "function") throw new TypeError("pool.query is required");
  assertValidPlayerId(playerId);
  if (typeof scope !== "string" || !/^[a-z][a-z0-9_-]{0,31}$/.test(scope)) throw new TypeError("scope is invalid");
  if (!Number.isSafeInteger(limit) || limit < 1) throw new TypeError("limit must be a positive safe integer");
  if (!Number.isSafeInteger(windowMs) || windowMs < 1) throw new TypeError("windowMs must be a positive safe integer");

  const result = await pool.query(
    `WITH clock AS MATERIALIZED (
       SELECT clock_timestamp() AS now
     ),
     prune AS (
       DELETE FROM tycoon_rate_limits
       WHERE ctid IN (
         SELECT stale.ctid
         FROM tycoon_rate_limits AS stale, clock
         WHERE stale.window_start < clock.now - ($4 * 2) * INTERVAL '1 millisecond'
         ORDER BY stale.window_start
         LIMIT 500
         FOR UPDATE OF stale SKIP LOCKED
       )
     ),
     bucket AS (
       SELECT now,
         to_timestamp(
           floor(extract(epoch FROM now) * 1000 / $4) * $4 / 1000.0
         ) AS window_start
       FROM clock
     ),
     hit AS (
       INSERT INTO tycoon_rate_limits (telegram_user_id, limiter_name, window_start, request_count)
       SELECT $1, $2, bucket.window_start, 1 FROM bucket
       ON CONFLICT (telegram_user_id, limiter_name, window_start)
       DO UPDATE SET request_count = tycoon_rate_limits.request_count + 1
       WHERE tycoon_rate_limits.request_count < $3
       RETURNING request_count
     )
     SELECT hit.request_count, bucket.window_start, bucket.now
     FROM bucket LEFT JOIN hit ON TRUE`,
    [playerId, scope, limit, windowMs]
  );

  const row = result.rows?.[0];
  if (!row) throw new Error("Database rate limit query returned no clock row");
  const count = row.request_count === null ? null : Number(row.request_count);
  const windowStart = new Date(row.window_start).getTime();
  const databaseNow = new Date(row.now).getTime();
  if (!Number.isFinite(windowStart) || !Number.isFinite(databaseNow)) {
    throw new Error("Database rate limit query returned an invalid timestamp");
  }

  if (count !== null) {
    return Object.freeze({ allowed: true, remaining: limit - count, retryAfterSeconds: 0 });
  }
  return Object.freeze({
    allowed: false,
    remaining: 0,
    retryAfterSeconds: Math.max(1, Math.ceil((windowStart + windowMs - databaseNow) / 1000))
  });
}
