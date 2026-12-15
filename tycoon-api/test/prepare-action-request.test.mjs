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
  await assert.rejects(prepareActionRequest(request({ body: '{"type":"set_balance","balance":999999}' })), { code: "INVALID_ACTION" });
});
