import test from "node:test";
import assert from "node:assert/strict";
import { FixedWindowRateLimiter } from "../rate-limit.mjs";

test("fixed window allows the configured limit and rejects the next request", () => {
  let now = 1_000;
  const limiter = new FixedWindowRateLimiter({ limit: 2, windowMs: 60_000, clock: () => now });

  assert.equal(limiter.consume("player-1").allowed, true);
  assert.equal(limiter.consume("player-1").remaining, 0);
  const blocked = limiter.consume("player-1");
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.reason, "rate");
  assert.equal(blocked.retryAfterSeconds, 60);

  now += 60_000;
  assert.equal(limiter.consume("player-1").allowed, true);
});

test("rate limits are isolated per player", () => {
  const limiter = new FixedWindowRateLimiter({ limit: 1, windowMs: 1_000, clock: () => 10 });

  assert.equal(limiter.consume("player-1").allowed, true);
  assert.equal(limiter.consume("player-2").allowed, true);
  assert.equal(limiter.consume("player-1").allowed, false);
});

test("the limiter bounds memory and frees expired keys", () => {
  let now = 100;
  const limiter = new FixedWindowRateLimiter({
    limit: 5, windowMs: 500, maxKeys: 1, clock: () => now
  });

  assert.equal(limiter.consume("player-1").allowed, true);
  const atCapacity = limiter.consume("player-2");
  assert.equal(atCapacity.allowed, false);
  assert.equal(atCapacity.reason, "capacity");
  assert.equal(limiter.keyCount, 1);

  now += 500;
  assert.equal(limiter.consume("player-2").allowed, true);
  assert.equal(limiter.keyCount, 1);
});

test("invalid limiter configuration and keys are rejected", () => {
  assert.throws(() => new FixedWindowRateLimiter({ limit: 0, windowMs: 1 }), TypeError);
  const limiter = new FixedWindowRateLimiter({ limit: 1, windowMs: 1 });
  assert.throws(() => limiter.consume(""), TypeError);
});
