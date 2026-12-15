import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_ALLOWED_ORIGINS, parseAllowedOrigins, isOriginAllowed } from "../origin-policy.mjs";

test("production defaults allow only the deployed game origin", () => {
  const allowed = parseAllowedOrigins(undefined);
  assert.deepEqual([...allowed], [...DEFAULT_ALLOWED_ORIGINS]);
  assert.equal(isOriginAllowed("https://tycoon-empire-p0us.onrender.com", allowed), true);
  assert.equal(isOriginAllowed("http://localhost:5173", allowed), false);
  assert.equal(isOriginAllowed("https://example.com", allowed), false);
});

test("local development origins can be enabled explicitly", () => {
  const allowed = parseAllowedOrigins("https://tycoon-empire-p0us.onrender.com, http://localhost:5173");
  assert.equal(isOriginAllowed("http://localhost:5173", allowed), true);
});

test("originless non-browser requests remain supported", () => {
  const allowed = parseAllowedOrigins(undefined);
  assert.equal(isOriginAllowed(undefined, allowed), true);
  assert.equal(isOriginAllowed("", allowed), true);
});

test("rejects wildcard, malformed, credentialed and path-based origins", () => {
  for (const value of ["*", "not-an-origin", "ftp://example.com", "https://user:pass@example.com", "https://example.com/path", "https://example.com,"]) {
    assert.throws(() => parseAllowedOrigins(value), TypeError);
  }
});
