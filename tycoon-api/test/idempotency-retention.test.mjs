import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [schema, server] = await Promise.all([
  readFile(new URL("../schema.sql", import.meta.url), "utf8"),
  readFile(new URL("../server.mjs", import.meta.url), "utf8")
]);

test("idempotency receipt retention uses monotonic insertion order", () => {
  assert.ok(schema.includes("ADD COLUMN IF NOT EXISTS receipt_id BIGSERIAL"));
  assert.ok(schema.includes("ON tycoon_action_receipts (telegram_user_id, receipt_id DESC)"));
  assert.ok(server.includes("ORDER BY receipt_id DESC LIMIT 1000"));
  assert.ok(server.includes("RETURNING (receipt_id % 100 = 0) AS should_prune"));
  assert.ok(server.includes("if (receiptInsert.rows[0]?.should_prune === true)"));
  assert.ok(!server.includes("ORDER BY created_at DESC, idempotency_key DESC LIMIT 1000"));
});

test("idempotency receipt pruning is batched, not run on every action", () => {
  const withPlayerStart = server.indexOf("async function withPlayer(");
  const routeStart = server.indexOf("async function route(");
  const withPlayer = server.slice(withPlayerStart, routeStart);
  assert.ok(!withPlayer.includes("DELETE FROM tycoon_action_receipts WHERE telegram_user_id = $1 AND created_at < NOW() - INTERVAL '24 hours'"));
  assert.ok(withPlayer.includes("if (receiptInsert.rows[0]?.should_prune === true)"));
  assert.ok(withPlayer.includes("DELETE FROM tycoon_action_receipts WHERE telegram_user_id = $1 AND ("));
});

test("receipt replay protection still uses the 24-hour pruning window", () => {
  assert.ok(server.includes("created_at < NOW() - INTERVAL '24 hours'"));
  assert.ok(server.includes("SELECT request_hash, response FROM tycoon_action_receipts"));
});
