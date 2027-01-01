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

test("idempotent action replays return the latest state with current offline accrual projected", () => {
  const withPlayerStart = serverSource.indexOf("async function withPlayer(");
  const routeStart = serverSource.indexOf("async function route(");
  assert.ok(withPlayerStart >= 0 && routeStart > withPlayerStart, "player transaction helper must exist");
  const withPlayer = serverSource.slice(withPlayerStart, routeStart);
  const replayStart = withPlayer.indexOf("if (prior.rowCount === 1)");
  const replayEnd = withPlayer.indexOf("if (expectedRevision !== null)", replayStart);
  assert.ok(replayStart >= 0 && replayEnd > replayStart, "idempotency replay branch must exist");
  const replay = withPlayer.slice(replayStart, replayEnd);
  assert.match(replay, /accrueOffline\(decodedSave\.state, Date\.now\(\)\)\.state/);
  assert.match(replay, /revision: currentRevision/);
  assert.match(replay, /result: prior\.rows\[0\]\.response\.result/);
});

test("idempotency replay bypasses revision matching and never reapplies the action", () => {
  const withPlayerStart = serverSource.indexOf("async function withPlayer(");
  const routeStart = serverSource.indexOf("async function route(");
  const withPlayer = serverSource.slice(withPlayerStart, routeStart);
  const replayStart = withPlayer.indexOf("if (prior.rowCount === 1)");
  const replayEnd = withPlayer.indexOf("if (expectedRevision !== null)", replayStart);
  assert.ok(replayStart >= 0 && replayEnd > replayStart, "replay branch must precede revision validation");
  const replay = withPlayer.slice(replayStart, replayEnd);
  assert.doesNotMatch(replay, /await operation\(/, "a committed action must not execute a second time");
  assert.match(replay, /request_hash !== actionHash/, "replays must verify the original request fingerprint");
  assert.match(replay, /COMMIT/);
});

test("tap actions stay exempt from request throttling while other actions remain bounded", () => {
  const start = serverSource.indexOf('if (req.method === "POST" && url.pathname === "/api/v1/action")');
  const end = serverSource.indexOf('return json(res, 404, { error: "NOT_FOUND" });', start);
  assert.ok(start >= 0 && end > start, "game action route must exist");
  const route = serverSource.slice(start, end);
  const validation = route.indexOf("const prepared = await prepareActionRequest(req);");
  const transaction = route.indexOf("const output = await withPlayer(");
  const throttle = route.indexOf("prepared.action.type === \"tap\" ? null : client => enforceRateLimit");
  assert.ok(validation >= 0 && transaction > validation && throttle > transaction,
    "validate first and defer quota consumption to the transaction after idempotency replay lookup");
  const replay = serverSource.slice(serverSource.indexOf("if (prior.rowCount === 1)"), serverSource.indexOf("if (expectedRevision !== null)"));
  const quota = serverSource.slice(serverSource.indexOf("if (expectedRevision !== null)"), serverSource.indexOf("let referralCount = 0;"));
  assert.doesNotMatch(replay, /beforeOperation/);
  assert.match(quota, /await beforeOperation\(client\)/);
  assert.match(route, /requiresReferralCount\(prepared\.action\)/);
  assert.match(route, /client => enforceRateLimit\(identity\.id, "action", 360, 60_000, client\)/);
});

test("transactional action throttling reuses the locked player connection instead of checking out a second pool connection", () => {
  assert.match(serverSource, /async function enforceRateLimit\(playerId, scope, limit, windowMs, queryable = pool\)/);
  assert.match(serverSource, /if \(queryable === pool\) await requireDatabase\(\);[\s\S]*?consumeDatabaseRateLimit\(queryable,/);
  assert.match(serverSource, /await beforeOperation\(client\)/);
});

test("referral count SQL is skipped for sessions and ordinary actions", () => {
  const withPlayerStart = serverSource.indexOf("async function withPlayer(");
  const routeStart = serverSource.indexOf("async function route(");
  const withPlayer = serverSource.slice(withPlayerStart, routeStart);
  assert.match(withPlayer, /if \(needsReferralCount\) \{[\s\S]*?SELECT COUNT\(\*\)::bigint AS count FROM tycoon_referrals/);
  assert.match(serverSource, /requiresReferralCount\(prepared\.action\)/);
  assert.match(serverSource, /function withPlayer\([^)]*needsReferralCount = false, beforeOperation = null\)/);
});
