import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [schema, server] = await Promise.all([
  readFile(new URL("../schema.sql", import.meta.url), "utf8"),
  readFile(new URL("../server.mjs", import.meta.url), "utf8")
]);

test("idempotency receipt retention uses monotonic insertion order", () => {
  assert.match(schema, /ADD COLUMN IF NOT EXISTS receipt_id BIGSERIAL/i);
  assert.match(schema, /tycoon_action_receipts_sequence_idx[\\s\\S]*?ON tycoon_action_receipts \\(telegram_user_id, receipt_id DESC\\)/i);
  assert.match(server, /ORDER BY receipt_id DESC LIMIT 1000/i);
  assert.match(server, /RETURNING \\(receipt_id % 100 = 0\\) AS should_prune/i);
  assert.match(server, /if \\(receiptInsert\.rows\[0\]\?\.should_prune === true\)/i);
  assert.doesNotMatch(server, /ORDER BY created_at DESC, idempotency_key DESC LIMIT 1000/i);
});

test("idempotency receipt pruning is batched, not run on every action", () => {
  const withPlayerStart = server.indexOf("async function withPlayer(");
  const routeStart = server.indexOf("async function route(");
  const withPlayer = server.slice(withPlayerStart, routeStart);
  assert.doesNotMatch(withPlayer, /DELETE FROM tycoon_action_receipts WHERE telegram_user_id = \$1 AND created_at < NOW\(\) - INTERVAL '24 hours'/i);
  assert.match(withPlayer, /if \\(receiptInsert\.rows\[0\]\?\.should_prune === true\)[\\s\\S]*?DELETE FROM tycoon_action_receipts/i);
});

test("receipt replay protection remains scoped to the 24-hour pruning window", () => {
  assert.match(server, /created_at < NOW\(\) - INTERVAL '24 hours'/i);
  assert.match(server, /SELECT request_hash, response FROM tycoon_action_receipts/);
});
