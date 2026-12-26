import test from "node:test";
import assert from "node:assert/strict";
import { consumeDatabaseRateLimit } from "../database-rate-limit.mjs";

const clock = {
  windowStart: new Date("2026-12-14T12:34:00.000Z"),
  now: new Date("2026-12-14T12:34:45.000Z")
};

function fakePool({ requestCount = 1, windowStart = clock.windowStart, now = clock.now } = {}) {
  const calls = [];
  return {
    calls,
    async query(sql, values) {
      calls.push({ sql, values });
      return {
        rowCount: 1,
        rows: [{ request_count: requestCount, window_start: windowStart, now }]
      };
    }
  };
}

test("database rate limit uses an atomic upsert and database-aligned window", async () => {
  const pool = fakePool({ requestCount: 7 });
  const result = await consumeDatabaseRateLimit(pool, {
    playerId: "123456", scope: "action", limit: 360, windowMs: 60_000
  });
  assert.deepEqual(result, { allowed: true, remaining: 353, retryAfterSeconds: 0 });
  assert.match(pool.calls[0].sql, /ON CONFLICT/);
  assert.match(pool.calls[0].sql, /request_count < \$3/);
  assert.match(pool.calls[0].sql, /clock_timestamp\(\)/);
  assert.match(pool.calls[0].sql, /extract\(epoch FROM now\)/);
  assert.deepEqual(pool.calls[0].values, ["123456", "action", 360, 60_000]);
});

test("rate limit rejection calculates retry from database clock, not API host clock", async () => {
  const pool = fakePool({ requestCount: null });
  const result = await consumeDatabaseRateLimit(pool, {
    playerId: "42", scope: "session", limit: 30, windowMs: 60_000
  });
  assert.deepEqual(result, { allowed: false, remaining: 0, retryAfterSeconds: 15 });
});

test("each request prunes a bounded batch of expired rows across all players", async () => {
  const pool = fakePool();
  await consumeDatabaseRateLimit(pool, {
    playerId: "42", scope: "action", limit: 10, windowMs: 60_000
  });
  const sql = pool.calls[0].sql;
  assert.match(sql, /DELETE FROM tycoon_rate_limits/);
  assert.match(sql, /LIMIT 500/);
  assert.match(sql, /SKIP LOCKED/);
  assert.match(sql, /ORDER BY stale\.window_start/);
  assert.doesNotMatch(sql, /stale\.telegram_user_id\s*=\s*\$1/);
});

test("database rate limit validates identity, scope, limits and window", async () => {
  const pool = fakePool();
  const valid = { playerId: "42", scope: "action", limit: 10, windowMs: 1000 };
  for (const patch of [
    { playerId: "42x" }, { playerId: "0" }, { playerId: "01" },
    { playerId: "9223372036854775808" }, { playerId: "99999999999999999999" },
    { scope: "bad scope" }, { limit: 0 },
    { windowMs: 0 }, { windowMs: 1.5 }
  ]) {
    await assert.rejects(consumeDatabaseRateLimit(pool, { ...valid, ...patch }), TypeError);
  }
  await assert.rejects(consumeDatabaseRateLimit({}, valid), TypeError);
  assert.equal(pool.calls.length, 0);
});

test("database failures propagate so callers fail closed", async () => {
  const pool = { query: async () => { throw new Error("database unavailable"); } };
  await assert.rejects(consumeDatabaseRateLimit(pool, {
    playerId: "42", scope: "action", limit: 10, windowMs: 1000
  }), /database unavailable/);
});

test("missing or invalid database clock data is rejected", async () => {
  const pool = { query: async () => ({ rows: [] }) };
  await assert.rejects(consumeDatabaseRateLimit(pool, {
    playerId: "42", scope: "action", limit: 10, windowMs: 1000
  }), /no clock row/);
  const invalid = { query: async () => ({ rows: [{ request_count: 1, window_start: "bad", now: "bad" }] }) };
  await assert.rejects(consumeDatabaseRateLimit(invalid, {
    playerId: "42", scope: "action", limit: 10, windowMs: 1000
  }), /invalid timestamp/);
});
