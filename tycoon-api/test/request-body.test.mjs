import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { readJsonRequest, RequestBodyError } from "../request-body.mjs";

function request(body, headers = { "content-type": "application/json" }) {
  const req = Readable.from(body === null ? [] : [body]);
  req.headers = headers;
  return req;
}

function code(expected) {
  return error => error instanceof RequestBodyError && error.code === expected;
}

test("reads valid JSON with an explicit UTF-8 charset", async () => {
  const req = request(Buffer.from('{"type":"tap","label":"Привет"}'), {
    "content-type": "Application/JSON; charset=utf-8"
  });
  assert.deepEqual(await readJsonRequest(req), { type: "tap", label: "Привет" });
});

test("rejects missing and non-JSON content types", async () => {
  await assert.rejects(readJsonRequest(request(Buffer.from("{}"), {})), code("INVALID_CONTENT_TYPE"));
  await assert.rejects(readJsonRequest(request(Buffer.from("{}"), { "content-type": "text/plain" })), code("INVALID_CONTENT_TYPE"));
});

test("rejects empty bodies and malformed JSON", async () => {
  await assert.rejects(readJsonRequest(request(null)), code("EMPTY_BODY"));
  await assert.rejects(readJsonRequest(request(Buffer.from("{"))), code("INVALID_JSON"));
});

test("rejects invalid UTF-8 rather than silently replacing bytes", async () => {
  await assert.rejects(readJsonRequest(request(Buffer.from([0x7b, 0x22, 0x78, 0x22, 0x3a, 0xff, 0x7d]))), code("INVALID_UTF8"));
});

test("rejects oversized declared and streamed bodies", async () => {
  await assert.rejects(
    readJsonRequest(request(Buffer.from("{}"), { "content-type": "application/json", "content-length": "5000" })),
    error => code("BODY_TOO_LARGE")(error) && error.status === 413
  );
  await assert.rejects(readJsonRequest(request(Buffer.alloc(12), { "content-type": "application/json" }), 8), code("BODY_TOO_LARGE"));
});

test("rejects malformed Content-Length and invalid size limits", async () => {
  await assert.rejects(
    readJsonRequest(request(Buffer.from("{}"), { "content-type": "application/json", "content-length": "2x" })),
    code("INVALID_CONTENT_LENGTH")
  );
  await assert.rejects(readJsonRequest(request(Buffer.from("{}")), 0), TypeError);
});
