import test from "node:test";
import assert from "node:assert/strict";
import { consumeDatabaseRateLimit } from "../database-rate-limit.mjs";

function fakePool({ rowCount = 1, requestCount = 1 } = {}) {
  const calls = [];
  return {
    calls,
    async query(sql, values) {
      calls.push({ sql, values });
      return { rowCount, rows: rowCount ? [{ request_count: requestCount }] : [] };
    }
  };
}

test("database rate limit uses an atomic shared upsert and UTC-aligned window", async () => {
  const pool = fakePool({ requestCount: 7 });
  const result = await consumeDatabaseRateLimit(pool, {
    playerId: "123456", scope: "action", limit: 360, windowMs: 60_000,
    timestamp: Date.UTC(2026, 11, 14, 12, 34, 45)
  });
  assert.deepEqual(result, { allowed: true, remaining: 353, retryAfterSeconds: 0 });
  assert.match(pool.calls[0].sql, /ON CONFLICT/);
  assert.match(pool.calls[0].sql, /request_count < \$3/);
  assert.match(pool.calls[0].sql, /DELETE FROM tycoon_rate_limits/);
  assert.equal(pool.calls[0].values[5].toISOString(), "2026-12-14T12:34:00.000Z");
});

test("database rate limit rejects at cap and reports remaining window time", async () => {
  const pool = fakePool({ rowCount: 0 });
  const result = await consumeDatabaseRateLimit(pool, {
    playerId: "42", scope: "session", limit: 30, windowMs: 60_000, timestamp: 61_250
  });
  assert.deepEqual(result, { allowed: false, remaining: 0, retryAfterSeconds: 59 });
});

test("database rate limit validates identity, scope, limits and timestamp", async () => {
  const pool = fakePool();
  const valid = { playerId: "42", scope: "action", limit: 10, windowMs: 1000, timestamp: 0 };
  for (const patch of [
    { playerId: "42x" }, { scope: "bad scope" }, { limit: 0 },
    { windowMs: 0 }, { timestamp: Infinity }
  ]) {
    await assert.rejects(consumeDatabaseRateLimit(pool, { ...valid, ...patch }), TypeError);
  }
  await assert.rejects(consumeDatabaseRateLimit({}, valid), TypeError);
  assert.equal(pool.calls.length, 0);
});

test("database failures propagate so callers can fail closed", async () => {
  const pool = { query: async () => { throw new Error("database unavailable"); } };
  await assert.rejects(consumeDatabaseRateLimit(pool, {
    playerId: "42", scope: "action", limit: 10, windowMs: 1000, timestamp: 0
  }), /database unavailable/);
});

test("rate limit schema permits the first authenticated session before a player row exists", async () => {
  const schema = await (await import("node:fs/promises")).readFile(new URL("../schema.sql", import.meta.url), "utf8");
  const section = schema.slice(schema.indexOf("CREATE TABLE IF NOT EXISTS tycoon_rate_limits"));
  assert.match(section, /telegram_user_id BIGINT NOT NULL,/);
  assert.doesNotMatch(section.split(");")[0], /REFERENCES tycoon_players/);
});
