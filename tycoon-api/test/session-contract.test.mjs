import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const serverSource = await readFile(new URL("../server.mjs", import.meta.url), "utf8");

test("game session does not depend on optional referral statistics", () => {
  const start = serverSource.indexOf('if (req.method === "POST" && url.pathname === "/api/v1/session")');
  const end = serverSource.indexOf('if (req.method === "POST" && url.pathname === "/api/v1/action")', start);
  assert.ok(start >= 0 && end > start, "session route must exist");
  const route = serverSource.slice(start, end);
  assert.doesNotMatch(route, /getReferralSummary/);
  assert.doesNotMatch(route, /referrals\s*,/);
  assert.match(route, /state: output\.state/);
  assert.match(route, /revision: output\.revision/);
});

test("referral statistics remain available through their own authenticated endpoint", () => {
  const start = serverSource.indexOf('if (req.method === "GET" && url.pathname === "/api/v1/referrals")');
  const end = serverSource.indexOf('if (req.method === "POST" && url.pathname === "/api/v1/session")', start);
  assert.ok(start >= 0 && end > start, "referrals route must exist");
  const route = serverSource.slice(start, end);
  assert.match(route, /authenticatedUser\(req\)/);
  assert.match(route, /getReferralSummary\(identity\.id\)/);
});


test("periodic snapshot endpoint is authenticated, rate limited and read-only", () => {
  const start = serverSource.indexOf('if (req.method === "GET" && url.pathname === "/api/v1/snapshot")');
  const end = serverSource.indexOf('if (req.method === "POST" && url.pathname === "/api/v1/session")', start);
  assert.ok(start >= 0 && end > start, "snapshot route must exist");
  const route = serverSource.slice(start, end);
  assert.match(route, /authenticatedUser\(req\)/);
  assert.match(route, /enforceRateLimit\(identity\.id, "snapshot", 120, 60_000\)/);
  assert.match(route, /getGameSnapshot\(pool, identity\.id, Date\.now\(\)\)/);
  assert.doesNotMatch(route, /withPlayer|UPDATE|INSERT|DELETE/);
});

test("referral count SQL is skipped for sessions and ordinary actions", () => {
  const withPlayerStart = serverSource.indexOf("async function withPlayer(");
  const routeStart = serverSource.indexOf("async function route(");
  const withPlayer = serverSource.slice(withPlayerStart, routeStart);
  assert.match(withPlayer, /if \(needsReferralCount\) \{[\s\S]*?SELECT COUNT\(\*\)::bigint AS count FROM tycoon_referrals/);
  assert.match(serverSource, /requiresReferralCount\(prepared\.action\)/);
  assert.match(serverSource, /function withPlayer\([^)]*needsReferralCount = false\)/);
});
