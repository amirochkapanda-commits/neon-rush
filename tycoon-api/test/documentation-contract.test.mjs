import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [apiReadme, frontendReadme, server, tapRules, referralBusinesses] = await Promise.all([
  readFile(new URL("../README.md", import.meta.url), "utf8"),
  readFile(new URL("../../tycoon-empire/README.md", import.meta.url), "utf8"),
  readFile(new URL("../server.mjs", import.meta.url), "utf8"),
  readFile(new URL("../../tycoon-empire/tap-rules.mjs", import.meta.url), "utf8"),
  readFile(new URL("../../tycoon-empire/referral-businesses.mjs", import.meta.url), "utf8")
]);

test("API documentation reflects the current tap and action-throttle contract", () => {
  assert.match(server, /prepared\.action\.type === "tap" \? null : client => enforceRateLimit\(identity\.id, "action", 360, 60_000, client\)/);
  assert.match(tapRules, /export function isTapAllowed\(_lastTapAt, timestamp\)/);
  assert.match(apiReadme, /Taps are intentionally exempt from the API's per-action request throttle/);
  assert.match(apiReadme, /server-side energy reserve is the gameplay limiter/);
  assert.doesNotMatch(apiReadme, /160\s*ms tap cooldown/i);
});

test("API documentation describes server-signed referral tokens and all configured milestones", () => {
  const thresholds = [...referralBusinesses.matchAll(/referralRequired:\s*(\d+)/g)].map(match => Number(match[1]));
  assert.deepEqual(thresholds, [1, 2, 3, 5, 10]);
  assert.match(apiReadme, /HMAC-signed start parameter/);
  assert.match(apiReadme, /1, 2, 3, 5 and 10 valid referrals/);
  assert.match(frontendReadme, /HMAC-signed start parameter/);
  assert.doesNotMatch(apiReadme, /four exclusive object milestones/i);
  assert.doesNotMatch(frontendReadme, /ref_<telegram_id>_?\s*\(/);
});

test("API documentation lists live frontend endpoints and valid health-check paths", () => {
  for (const path of [
    "/health/live", "/health/ready", "/api/v1/referral-config", "/api/v1/referral-token",
    "/api/v1/referrals", "/api/v1/leaderboard", "/api/v1/listing-points", "/api/v1/snapshot",
    "/api/v1/session", "/api/v1/action", "/api/v1/migrate-local-save"
  ]) {
    assert.ok(server.includes(path), "server route missing: " + path);
    assert.ok(apiReadme.includes(path), "API documentation missing route: " + path);
  }
  assert.match(apiReadme, /The frontend is already wired to the authenticated leaderboard and Listing Points endpoints/);
  assert.match(apiReadme, /Configure the Render service health-check path as \/health\/live/);
});
