import test from "node:test";
import assert from "node:assert/strict";
import { API_SECURITY_HEADERS, applyApiSecurityHeaders } from "../response-security.mjs";

test("API responses receive cache, MIME, framing, content and transport protections", () => {
  const headers = new Map();
  applyApiSecurityHeaders({ setHeader: (name, value) => headers.set(name, value) });
  assert.deepEqual(Object.fromEntries(headers), API_SECURITY_HEADERS);
  assert.equal(headers.get("Cache-Control"), "no-store");
  assert.equal(headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(headers.get("X-Frame-Options"), "DENY");
  assert.match(headers.get("Content-Security-Policy"), /frame-ancestors 'none'/);
  assert.match(headers.get("Strict-Transport-Security"), /max-age=31536000/);
});

test("API security header helper rejects invalid response objects", () => {
  assert.throws(() => applyApiSecurityHeaders(null), TypeError);
  assert.throws(() => applyApiSecurityHeaders({}), TypeError);
});
