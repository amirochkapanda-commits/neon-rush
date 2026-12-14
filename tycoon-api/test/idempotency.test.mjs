import test from "node:test";
import assert from "node:assert/strict";
import { requireIdempotencyKey, IdempotencyKeyError } from "../idempotency.mjs";

test("accepts a UUID idempotency key", () => {
  const key = "a39b37c4-5c0b-4b99-987d-8a5e3b743170";
  assert.equal(requireIdempotencyKey(key), key);
});

test("accepts safe client-generated opaque keys", () => {
  assert.equal(requireIdempotencyKey("client-action:000001"), "client-action:000001");
});

test("rejects missing, short, malformed and oversized keys", () => {
  for (const key of [undefined, "", "tiny", "bad key value", "x".repeat(129), ["duplicate","header"]]) {
    assert.throws(
      () => requireIdempotencyKey(key),
      error => error instanceof IdempotencyKeyError && error.status === 400
    );
  }
});
