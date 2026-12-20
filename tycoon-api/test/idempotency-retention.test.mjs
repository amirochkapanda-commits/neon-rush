import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [schema, server] = await Promise.all([
  readFile(new URL("../schema.sql", import.meta.url), "utf8"),
  readFile(new URL("../server.mjs", import.meta.url), "utf8")
]);

test("idempotency receipt retention uses monotonic insertion order", () => {
  assert.match(schema, /ADD COLUMN IF NOT EXISTS receipt_id BIGSERIAL/i);
  assert.match(schema, /tycoon_action_receipts_sequence_idx[\s\S]*?ON tycoon_action_receipts \(telegram_user_id, receipt_id DESC\)/i);
  assert.match(server, /ORDER BY receipt_id DESC LIMIT 1000/i);
  assert.doesNotMatch(server, /ORDER BY created_at DESC, idempotency_key DESC LIMIT 1000/i);
});

test("idempotency receipts still expire only after the replay safety window", () => {
  assert.match(server, /created_at < NOW\(\) - INTERVAL '24 hours'/i);
});
