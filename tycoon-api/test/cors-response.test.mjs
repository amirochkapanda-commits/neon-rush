import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_ALLOWED_ORIGINS, parseAllowedOrigins } from "../origin-policy.mjs";
import { applyCors } from "../cors-response.mjs";
import { API_SECURITY_HEADERS, sendApiPreflightResponse } from "../response-security.mjs";

function createResponse() {
  const headers = new Map();
  let statusCode = null;
  let ended = false;
  return {
    headers,
    get statusCode() { return statusCode; },
    get ended() { return ended; },
    setHeader(name, value) { headers.set(name, value); },
    writeHead(status) { statusCode = status; },
    end() { ended = true; }
  };
}

test("allowed game origin receives the exact CORS policy and secure preflight response", () => {
  const allowedOrigins = parseAllowedOrigins(undefined);
  const response = createResponse();
  const request = {
    method: "OPTIONS",
    headers: {
      origin: DEFAULT_ALLOWED_ORIGINS[0],
      "access-control-request-method": "POST",
      "access-control-request-headers": "authorization,content-type"
    }
  };

  assert.equal(applyCors(request, response, allowedOrigins), true);
  sendApiPreflightResponse(response);

  assert.equal(response.headers.get("Access-Control-Allow-Origin"), DEFAULT_ALLOWED_ORIGINS[0]);
  assert.equal(response.headers.get("Vary"), "Origin");
  assert.equal(response.headers.get("Access-Control-Allow-Methods"), "GET, POST, OPTIONS");
  assert.equal(
    response.headers.get("Access-Control-Allow-Headers"),
    "Authorization, Content-Type, Idempotency-Key, X-Game-Revision, X-Telegram-Start-Param"
  );
  assert.equal(response.headers.get("Access-Control-Expose-Headers"), "Retry-After");
  assert.equal(response.headers.get("Access-Control-Max-Age"), "600");
  for (const [name, value] of Object.entries(API_SECURITY_HEADERS)) {
    assert.equal(response.headers.get(name), value, name);
  }
  assert.equal(response.statusCode, 204);
  assert.equal(response.ended, true);
});

test("disallowed origin is rejected without emitting permissive CORS headers", () => {
  const response = createResponse();
  const request = { method: "OPTIONS", headers: { origin: "https://untrusted.example" } };

  assert.equal(applyCors(request, response, parseAllowedOrigins(undefined)), false);
  assert.equal(response.headers.has("Access-Control-Allow-Origin"), false);
  assert.equal(response.headers.has("Access-Control-Allow-Methods"), false);
});

test("originless server-to-server requests retain the existing non-CORS behavior", () => {
  const response = createResponse();
  const request = { method: "GET", headers: {} };

  assert.equal(applyCors(request, response, parseAllowedOrigins(undefined)), true);
  assert.equal(response.headers.has("Access-Control-Allow-Origin"), false);
  assert.equal(response.headers.get("Access-Control-Allow-Methods"), "GET, POST, OPTIONS");
});
