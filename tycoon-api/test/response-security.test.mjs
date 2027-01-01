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
  assert.equal(headers.get("Permissions-Policy"), "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
  assert.equal(headers.get("X-Permitted-Cross-Domain-Policies"), "none");
  assert.equal(headers.get("X-DNS-Prefetch-Control"), "off");
});

test("API security header helper rejects invalid response objects", () => {
  assert.throws(() => applyApiSecurityHeaders(null), TypeError);
  assert.throws(() => applyApiSecurityHeaders({}), TypeError);
});

test("CORS preflight response receives the full API security policy and ends with 204", async () => {
  const headers = new Map();
  let statusCode = null;
  let ended = false;
  const response = {
    setHeader: (name, value) => headers.set(name, value),
    writeHead: status => { statusCode = status; },
    end: () => { ended = true; }
  };

  const { sendApiPreflightResponse } = await import("../response-security.mjs");
  sendApiPreflightResponse(response);

  assert.deepEqual(Object.fromEntries(headers), API_SECURITY_HEADERS);
  assert.equal(statusCode, 204);
  assert.equal(ended, true);
});

test("preflight response helper rejects incomplete response objects", async () => {
  const { sendApiPreflightResponse } = await import("../response-security.mjs");
  assert.throws(() => sendApiPreflightResponse({ setHeader() {} }), TypeError);
});
