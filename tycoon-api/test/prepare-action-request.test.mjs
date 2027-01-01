import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { prepareActionRequest } from "../prepare-action-request.mjs";

function request({ key = "request-123", revision = "0", body = '{"type":"tap"}', contentType = "application/json" } = {}) {
  const req = Readable.from([Buffer.from(body)]);
  req.headers = {
    "idempotency-key": key,
    "x-game-revision": revision,
    "content-type": contentType,
    "content-length": String(Buffer.byteLength(body))
  };
  return req;
}

test("prepares a validated action and stable fingerprint", async () => {
  const prepared = await prepareActionRequest(request());
  assert.equal(prepared.idempotencyKey, "request-123");
  assert.equal(prepared.expectedRevision, 0);
  assert.deepEqual(prepared.action, { type: "tap" });
  assert.match(prepared.actionHash, /^[a-f0-9]{64}$/);
  assert.equal(Object.isFrozen(prepared), true);
});

test("rejects an invalid idempotency key before reading the body", async () => {
  const req = request({ key: "bad" });
  req.destroy = () => { throw new Error("body should not be read"); };
  await assert.rejects(prepareActionRequest(req), { code: "INVALID_IDEMPOTENCY_KEY" });
});

test("rejects an invalid revision before reading the body", async () => {
  await assert.rejects(prepareActionRequest(request({ revision: "-1" })), { code: "INVALID_GAME_REVISION" });
});

test("rejects invalid content type before database work", async () => {
  await assert.rejects(prepareActionRequest(request({ contentType: "text/plain" })), { code: "INVALID_CONTENT_TYPE" });
});

test("rejects unknown game actions before database work", async () => {
  await assert.rejects(prepareActionRequest(request({ body: '{"type":"set_balance","balance":999999}' })), { code: "UNKNOWN_ACTION" });
});

test("rejects invalid resource trade parameters before database work", async () => {
  await assert.rejects(
    prepareActionRequest(request({ body: '{"type":"trade_resource","id":"food","side":"transfer","quantity":1}' })),
    { code: "INVALID_TRADE_SIDE" }
  );
  for (const quantity of [0, -1, 10001, 1.5, "2"]) {
    await assert.rejects(
      prepareActionRequest(request({ body: JSON.stringify({ type: "trade_resource", id: "food", side: "buy", quantity }) })),
      { code: "INVALID_TRADE_QUANTITY" }
    );
  }
});

test("accepts bounded buy and sell resource trade parameters", async () => {
  for (const side of ["buy", "sell"]) {
    const prepared = await prepareActionRequest(request({
      body: JSON.stringify({ type: "trade_resource", id: "food", side, quantity: 10000 })
    }));
    assert.equal(prepared.action.side, side);
    assert.equal(prepared.action.quantity, 10000);
  }
});

test("rejects unknown catalog IDs before database work", async () => {
  const invalid = [
    { type: "buy", id: "unknown-business", code: "UNKNOWN_BUSINESS" },
    { type: "upgrade", id: "unknown-business", code: "UNKNOWN_BUSINESS" },
    { type: "research", id: "unknown-research", code: "UNKNOWN_RESEARCH" },
    { type: "choose_doctrine", id: "unknown-doctrine", code: "UNKNOWN_DOCTRINE" },
    { type: "claim_quest", id: "unknown-quest", code: "UNKNOWN_QUEST" },
    { type: "claim_achievement", id: "unknown-achievement", code: "UNKNOWN_ACHIEVEMENT" },
    { type: "trade_resource", id: "unknown-resource", side: "buy", quantity: 1, code: "UNKNOWN_RESOURCE" }
  ];
  for (const { code, ...action } of invalid) {
    await assert.rejects(
      prepareActionRequest(request({ body: JSON.stringify(action) })),
      { code }
    );
  }
});
