import test from "node:test";
import assert from "node:assert/strict";
import { createServerGameClient, ServerGameClientError } from "../server-game-client.mjs";

function response(payload, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => payload };
}

test("server game client opens an authenticated session and stores its revision", async () => {
  const calls = [];
  const client = createServerGameClient({
    getInitData: () => "signed-init-data",
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return response({ state: { coins: 100 }, revision: 3, offlineEarned: 4 });
    }
  });
  const session = await client.openSession();
  assert.equal(session.revision, 3);
  assert.equal(session.offlineEarned, 4);
  assert.equal(client.getSnapshot().state.coins, 100);
  assert.equal(calls[0].options.method, "POST");
  assert.equal(calls[0].options.headers.Authorization, "tma signed-init-data");
  assert.equal(calls[0].options.cache, "no-store");
});

test("actions send the current revision and a stable idempotency key", async () => {
  const calls = [];
  let count = 0;
  const client = createServerGameClient({
    getInitData: () => "signed-init-data",
    createIdempotencyKey: () => "0123456789abcdef",
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      count++;
      return count === 1
        ? response({ state: { coins: 100 }, revision: 7 })
        : response({ state: { coins: 101 }, revision: 8, result: { type: "tap", reward: 1 }, replayed: false });
    }
  });
  await client.openSession();
  const result = await client.performAction({ type: "tap" });
  assert.equal(calls[1].options.headers["X-Game-Revision"], "7");
  assert.equal(calls[1].options.headers["Idempotency-Key"], "0123456789abcdef");
  assert.equal(JSON.parse(calls[1].options.body).type, "tap");
  assert.equal(result.revision, 8);
  assert.equal(result.state.coins, 101);
});

test("actions cannot be sent before a session is opened", async () => {
  const client = createServerGameClient({ getInitData: () => "signed", fetchImpl: async () => response({}) });
  await assert.rejects(client.performAction({ type: "tap" }), error =>
    error instanceof ServerGameClientError && error.code === "SESSION_REQUIRED");
});

test("a stale revision error is surfaced without silently retrying an action", async () => {
  let calls = 0;
  const client = createServerGameClient({
    getInitData: () => "signed",
    createIdempotencyKey: () => "0123456789abcdef",
    fetchImpl: async () => {
      calls++;
      return calls === 1
        ? response({ state: {}, revision: 2 })
        : response({ error: "REVISION_CONFLICT", message: "Refresh session." }, 409);
    }
  });
  await client.openSession();
  await assert.rejects(client.performAction({ type: "tap" }), error =>
    error instanceof ServerGameClientError && error.status === 409 && error.code === "REVISION_CONFLICT");
  assert.equal(calls, 2, "one session request and exactly one action request");
  assert.equal(client.getSnapshot().revision, 2, "failed action must not mutate the cached snapshot");
});

test("missing Telegram auth data fails before making a network request", async () => {
  let calls = 0;
  const client = createServerGameClient({ getInitData: () => "", fetchImpl: async () => { calls++; return response({}); } });
  await assert.rejects(client.openSession(), error =>
    error instanceof ServerGameClientError && error.code === "AUTH_REQUIRED");
  assert.equal(calls, 0);
});

test("network and malformed response errors are explicit", async () => {
  const networkClient = createServerGameClient({ getInitData: () => "signed", fetchImpl: async () => { throw new Error("offline"); } });
  await assert.rejects(networkClient.openSession(), error =>
    error instanceof ServerGameClientError && error.code === "NETWORK_ERROR");
  const invalidClient = createServerGameClient({ getInitData: () => "signed", fetchImpl: async () => ({ ok: true, status: 200, json: async () => { throw new Error("bad json"); } }) });
  await assert.rejects(invalidClient.openSession(), error =>
    error instanceof ServerGameClientError && error.code === "INVALID_SERVER_RESPONSE");
});
