import test from "node:test";
import assert from "node:assert/strict";
import { createServerGameClient, ServerGameClientError, isPristineGameState, shouldAdoptServerState } from "../server-game-client.mjs";

function response(payload, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => payload };
}

test("idempotency keys use Web Crypto random values when randomUUID is unavailable", async () => {
  const calls = [];
  let randomCalls = 0;
  const cryptoImpl = {
    getRandomValues(bytes) {
      randomCalls += 1;
      for (let index = 0; index < bytes.length; index += 1) bytes[index] = index + randomCalls;
      return bytes;
    }
  };
  const client = createServerGameClient({
    getInitData: () => "signed",
    cryptoImpl,
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return url.endsWith("/api/v1/session")
        ? response({ state: { coins: 100 }, revision: 0 })
        : response({ state: { coins: 101 }, revision: 1, result: { type: "tap" } });
    }
  });

  await client.openSession();
  await client.performAction({ type: "tap" });
  const key = calls.find(call => call.url.endsWith("/api/v1/action")).options.headers["Idempotency-Key"];
  assert.match(key, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(randomCalls, 1);
});

test("idempotency keys remain unique in a WebView without Web Crypto", async () => {
  const keys = [];
  let revision = 0;
  const client = createServerGameClient({
    getInitData: () => "signed",
    cryptoImpl: null,
    fetchImpl: async (url, options) => {
      if (url.endsWith("/api/v1/session")) return response({ state: { coins: 100 }, revision });
      const key = options.headers["Idempotency-Key"];
      keys.push(key);
      revision += 1;
      return response({ state: { coins: 100 + revision }, revision, result: { type: "tap" } });
    }
  });

  await client.openSession();
  await client.performAction({ type: "tap" });
  await client.performAction({ type: "tap" });
  assert.equal(keys.length, 2);
  assert.notEqual(keys[0], keys[1]);
  assert.match(keys[0], /^te-[a-z0-9]+-[a-z0-9]+-[a-z0-9]+$/);
  assert.match(keys[1], /^te-[a-z0-9]+-[a-z0-9]+-[a-z0-9]+$/);
});

test("session and action payloads with missing or invalid authoritative balances are rejected", async () => {
  for (const invalidState of [{}, { coins: -1 }, { coins: NaN }, { coins: "100" }]) {
    const client = createServerGameClient({
      getInitData: () => "signed",
      fetchImpl: async () => response({ state: invalidState, revision: 1 })
    });
    await assert.rejects(client.openSession(), error =>
      error instanceof ServerGameClientError && error.code === "INVALID_SESSION");
  }

  const client = createServerGameClient({
    getInitData: () => "signed",
    fetchImpl: async (url) => url.endsWith("/api/v1/session")
      ? response({ state: { coins: 100 }, revision: 1 })
      : response({ state: {}, revision: 2, result: { type: "tap" } })
  });
  await client.openSession();
  await assert.rejects(client.performAction({ type: "tap" }), error =>
    error instanceof ServerGameClientError && error.code === "INVALID_ACTION_RESPONSE");
});

test("a malformed successful action response reconciles the authoritative snapshot", async () => {
  const calls = [];
  let actionCommitted = false;
  const client = createServerGameClient({
    getInitData: () => "signed",
    createIdempotencyKey: () => "malformed-response-key-001",
    fetchImpl: async (url, options) => {
      calls.push(url);
      if (url.endsWith("/api/v1/session")) {
        return response({ state: { coins: 100 }, revision: 1 });
      }
      if (url.endsWith("/api/v1/action")) {
        actionCommitted = true;
        // Simulate a committed action whose HTTP-200 response is truncated.
        return response({ state: {}, revision: 2, result: { type: "tap" } });
      }
      if (url.endsWith("/api/v1/snapshot")) {
        assert.equal(actionCommitted, true);
        return response({ state: { coins: 101 }, revision: 2 });
      }
      throw new Error("Unexpected request");
    }
  });

  await client.openSession();
  await assert.rejects(client.performAction({ type: "tap" }), error =>
    error instanceof ServerGameClientError && error.code === "INVALID_ACTION_RESPONSE");
  assert.deepEqual(calls, [
    "https://tycoon-empire-api.onrender.com/api/v1/session",
    "https://tycoon-empire-api.onrender.com/api/v1/action",
    "https://tycoon-empire-api.onrender.com/api/v1/snapshot"
  ]);
  assert.equal(client.getSnapshot().revision, 2);
  assert.equal(client.getSnapshot().state.coins, 101);
});

test("a stale successful action response cannot rewind a newer authoritative snapshot", async () => {
  const calls = [];
  let actionCount = 0;
  const client = createServerGameClient({
    getInitData: () => "signed",
    createIdempotencyKey: () => "stale-action-response-key",
    fetchImpl: async (url) => {
      calls.push(url);
      if (url.endsWith("/api/v1/session")) {
        return response({ state: { coins: 100 }, revision: 5 });
      }
      if (url.endsWith("/api/v1/action")) {
        actionCount += 1;
        return response({ state: { coins: 101 }, revision: 4, result: { type: "tap" } });
      }
      if (url.endsWith("/api/v1/snapshot")) {
        return response({ state: { coins: 125 }, revision: 8 });
      }
      throw new Error("Unexpected request");
    }
  });

  await client.openSession();
  await assert.rejects(client.performAction({ type: "tap" }), error =>
    error instanceof ServerGameClientError && error.code === "INVALID_ACTION_RESPONSE");
  assert.equal(actionCount, 1, "a stale response must not trigger a duplicate write");
  assert.deepEqual(calls, [
    "https://tycoon-empire-api.onrender.com/api/v1/session",
    "https://tycoon-empire-api.onrender.com/api/v1/action",
    "https://tycoon-empire-api.onrender.com/api/v1/snapshot"
  ]);
  assert.equal(client.getSnapshot().revision, 8);
  assert.equal(client.getSnapshot().state.coins, 125);
});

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

test("a stale revision refreshes the snapshot and retries once with the same idempotency key", async () => {
  const calls = [];
  let actionAttempts = 0;
  const client = createServerGameClient({
    getInitData: () => "signed",
    createIdempotencyKey: () => "0123456789abcdef",
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      if (url.endsWith("/api/v1/session")) return response({ state: { coins: 100 }, revision: 2 });
      if (url.endsWith("/api/v1/snapshot")) return response({ state: { coins: 105 }, revision: 3 });
      actionAttempts++;
      return actionAttempts === 1
        ? response({ error: "REVISION_CONFLICT", message: "Refresh session." }, 409)
        : response({ state: { coins: 106 }, revision: 4, result: { type: "tap", reward: 1 }, replayed: true });
    }
  });
  await client.openSession();
  const result = await client.performAction({ type: "tap" });
  assert.equal(calls.length, 4);
  assert.equal(calls[1].url.endsWith("/api/v1/action"), true);
  assert.equal(calls[2].url.endsWith("/api/v1/snapshot"), true);
  assert.equal(calls[3].url.endsWith("/api/v1/action"), true);
  assert.equal(calls[1].options.headers["Idempotency-Key"], calls[3].options.headers["Idempotency-Key"]);
  assert.equal(calls[1].options.headers["X-Game-Revision"], "2");
  assert.equal(calls[3].options.headers["X-Game-Revision"], "3");
  assert.equal(result.revision, 4);
  assert.equal(result.replayed, true);
});



test("a timed-out action refreshes and retries with the same key to recover a committed result", async () => {
  const calls = [];
  let actionAttempts = 0;
  const client = createServerGameClient({
    getInitData: () => "signed",
    createIdempotencyKey: () => "timeout-recovery-key-001",
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      if (url.endsWith("/api/v1/session")) return response({ state: { coins: 100 }, revision: 5 });
      if (url.endsWith("/api/v1/snapshot")) return response({ state: { coins: 101 }, revision: 6 });
      actionAttempts++;
      if (actionAttempts === 1) throw new Error("connection dropped after server commit");
      return response({ state: { coins: 101 }, revision: 6, result: { type: "tap", reward: 1 }, replayed: true });
    }
  });
  await client.openSession();
  const result = await client.performAction({ type: "tap" });
  assert.equal(calls.length, 4);
  assert.equal(calls[1].options.headers["Idempotency-Key"], calls[3].options.headers["Idempotency-Key"]);
  assert.equal(result.replayed, true);
  assert.equal(result.state.coins, 101);
  assert.equal(client.getSnapshot().revision, 6);
});

test("a second ambiguous action response reconciles state without a third write", async () => {
  const calls = [];
  let actionAttempts = 0;
  const client = createServerGameClient({
    getInitData: () => "signed",
    createIdempotencyKey: () => "double-timeout-recovery-001",
    fetchImpl: async (url, options) => {
      if (url.endsWith("/api/v1/session")) {
        calls.push("session");
        return response({ state: { coins: 100 }, revision: 1 });
      }
      if (url.endsWith("/api/v1/snapshot")) {
        calls.push("snapshot");
        return actionAttempts === 1
          ? response({ state: { coins: 101 }, revision: 2 })
          : response({ state: { coins: 102 }, revision: 3 });
      }
      calls.push("action");
      actionAttempts += 1;
      if (actionAttempts === 1) throw new Error("connection lost after first attempt");
      throw new Error("connection lost after retry may have committed");
    }
  });

  await client.openSession();
  await assert.rejects(client.performAction({ type: "tap" }), error =>
    error instanceof ServerGameClientError && error.code === "NETWORK_ERROR");
  assert.deepEqual(calls, ["session", "action", "snapshot", "action", "snapshot"]);
  assert.equal(actionAttempts, 2, "the client must not send a third write");
  assert.equal(client.getSnapshot().revision, 3);
  assert.equal(client.getSnapshot().state.coins, 102);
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


test("a lost action response is reconciled and replayed with the same key without applying twice", async () => {
  const calls = [];
  let actionCalls = 0;
  const key = "retry-replay-key-0001";
  const client = createServerGameClient({
    getInitData: () => "signed-init-data",
    createIdempotencyKey: () => key,
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      if (url.endsWith("/api/v1/session")) {
        return response({ state: { coins: 100 }, revision: 7 });
      }
      if (url.endsWith("/api/v1/snapshot")) {
        return response({ state: { coins: 101 }, revision: 8, offlineEarned: 1 });
      }
      actionCalls += 1;
      if (actionCalls === 1) throw new Error("response lost after commit");
      return response({
        state: { coins: 104 },
        revision: 8,
        replayed: true,
        result: { type: "tap", reward: 1 }
      });
    }
  });

  await client.openSession();
  const result = await client.performAction({ type: "tap" });

  const actions = calls.filter(call => call.url.endsWith("/api/v1/action"));
  assert.equal(actions.length, 2);
  assert.deepEqual(actions.map(call => call.options.headers["Idempotency-Key"]), [key, key]);
  assert.deepEqual(actions.map(call => call.options.headers["X-Game-Revision"]), ["7", "8"]);
  assert.equal(result.replayed, true);
  assert.equal(result.revision, 8);
  assert.equal(result.state.coins, 104);
  assert.equal(client.getSnapshot().state.coins, 104);
});

test("concurrent actions are serialized and use the latest server revision", async () => {
  const calls = [];
  let actionNumber = 0;
  const client = createServerGameClient({
    getInitData: () => "signed-init-data",
    createIdempotencyKey: (() => { let n = 0; return () => "concurrent-key-" + String(++n).padStart(4, "0"); })(),
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      if (options.method === "POST" && url.endsWith("/api/v1/session")) {
        return response({ state: { coins: 100 }, revision: 10 });
      }
      actionNumber += 1;
      const revision = 10 + actionNumber;
      return response({ state: { coins: 100 + actionNumber }, revision, result: { type: "tap" } });
    }
  });

  await client.openSession();
  const [first, second] = await Promise.all([
    client.performAction({ type: "tap" }),
    client.performAction({ type: "tap" })
  ]);

  const actions = calls.filter(call => call.url.endsWith("/api/v1/action"));
  assert.equal(actions.length, 2);
  assert.deepEqual(actions.map(call => call.options.headers["X-Game-Revision"]), ["10", "11"]);
  assert.equal(first.revision, 11);
  assert.equal(second.revision, 12);
  assert.equal(client.getSnapshot().revision, 12);
});


test("session refresh waits for an in-flight action before replacing the revision", async () => {
  const calls = [];
  let releaseAction;
  const actionGate = new Promise(resolve => { releaseAction = resolve; });
  let sessions = 0;
  const client = createServerGameClient({
    getInitData: () => "signed-init-data",
    createIdempotencyKey: () => "refresh-session-key-001",
    fetchImpl: async (url, options) => {
      calls.push(url.endsWith("/api/v1/session") ? "session" : "action");
      if (url.endsWith("/api/v1/session")) {
        sessions += 1;
        return response({ state: { coins: 100 }, revision: sessions === 1 ? 10 : 30 });
      }
      await actionGate;
      return response({ state: { coins: 101 }, revision: 11, result: { type: "tap" } });
    }
  });

  await client.openSession();
  const action = client.performAction({ type: "tap" });
  const refresh = client.openSession();
  await Promise.resolve();
  assert.deepEqual(calls, ["session", "action"]);
  releaseAction();
  await action;
  const session = await refresh;

  assert.deepEqual(calls, ["session", "action", "session"]);
  assert.equal(session.revision, 30);
  assert.equal(client.getSnapshot().revision, 30);
  assert.equal(client.getSnapshot().state.coins, 100);
});


function pristineState() {
  return {
    coins: 100, lifetime: 0, taps: 0, buys: 0, businesses: {}, upgrades: {},
    research: {}, resources: {}, doctrine: null, streak: 0, lastDailyClaim: null,
    achievementClaims: {}, daily: { taps: 0, buys: 0, upgrades: 0, researches: 0, earned: 0, claimed: false, quests: {} }
  };
}

test("fresh and empty saves are identified without relying on timestamps", () => {
  const state = pristineState();
  state.lastAt = Date.now();
  assert.equal(isPristineGameState(state), true);
  state.taps = 1;
  assert.equal(isPristineGameState(state), false);
});

test("a fresh server row never overwrites a progressed legacy local save", () => {
  const localState = pristineState();
  localState.coins = 2500;
  localState.businesses.kiosk = 3;
  assert.equal(shouldAdoptServerState({
    localSaveExists: true,
    localState,
    serverState: pristineState()
  }), false);
});

test("server progress is adopted when present, including when a local mirror is stale", () => {
  const serverState = pristineState();
  serverState.taps = 12;
  serverState.coins = 112;
  assert.equal(shouldAdoptServerState({
    localSaveExists: true,
    localState: pristineState(),
    serverState
  }), true);
  assert.equal(shouldAdoptServerState({
    localSaveExists: false,
    localState: null,
    serverState
  }), true);
});

test("invalid server state is never adopted", () => {
  assert.equal(shouldAdoptServerState({ localSaveExists: false, serverState: null }), false);
});


test("leaderboard requests are authenticated and validate the safe response shape", async () => {
  const calls = [];
  const client = createServerGameClient({
    getInitData: () => "signed-init-data",
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return response({
        period: "weekly",
        weekStart: "2026-12-14",
        league: "rookie",
        eligible: true,
        entries: [{ rank: 1, name: "Player", tp: "12.5" }],
        playerRank: 1,
        playerTp: "12.5"
      });
    }
  });
  const result = await client.getLeaderboard("weekly");
  assert.equal(calls[0].url, "https://tycoon-empire-api.onrender.com/api/v1/leaderboard?period=weekly");
  assert.equal(calls[0].options.method, "GET");
  assert.equal(calls[0].options.headers.Authorization, "tma signed-init-data");
  assert.deepEqual(result.entries, [{ rank: 1, name: "Player", tp: 12.5 }]);
  assert.equal(result.playerRank, 1);
  assert.equal(result.eligible, true);
});

test("leaderboard rejects invalid periods and malformed entries", async () => {
  let calls = 0;
  const client = createServerGameClient({
    getInitData: () => "signed-init-data",
    fetchImpl: async () => {
      calls++;
      return response({
        period: "weekly",
        eligible: true,
        entries: [{ rank: 0, name: "Bad", tp: "not-a-number" }],
        playerRank: null,
        playerTp: 0
      });
    }
  });
  await assert.rejects(client.getLeaderboard("daily"), error => error.code === "INVALID_LEADERBOARD_PERIOD");
  await assert.rejects(client.getLeaderboard("weekly"), error => error.code === "INVALID_LEADERBOARD_RESPONSE");
  assert.equal(calls, 1);
});



test("leaderboard rejects null, blank and structurally inconsistent numeric data", async () => {
  const invalidPayloads = [
    { period: "weekly", eligible: true, entries: [], playerRank: null, playerTp: null },
    { period: "weekly", eligible: true, entries: [], playerRank: null, playerTp: " " },
    { period: "weekly", eligible: true, entries: [{ rank: 1, name: "Player", tp: null }], playerRank: 1, playerTp: 0 },
    { period: "weekly", eligible: true, entries: [{ rank: 1, name: "A", tp: 2 }, { rank: 1, name: "B", tp: 1 }], playerRank: 1, playerTp: 2 },
    { period: "weekly", eligible: true, entries: [{ rank: 2, name: "A", tp: 2 }, { rank: 1, name: "B", tp: 1 }], playerRank: 1, playerTp: 2 }
  ];
  for (const payload of invalidPayloads) {
    const client = createServerGameClient({ getInitData: () => "signed-init-data", fetchImpl: async () => response(payload) });
    await assert.rejects(client.getLeaderboard("weekly"), error =>
      error instanceof ServerGameClientError && error.code === "INVALID_LEADERBOARD_RESPONSE");
  }
});

test("a stalled server request is classified as a timeout and does not leave the action queue hanging", async () => {
  let aborted = false;
  const client = createServerGameClient({
    getInitData: () => "signed-init-data",
    requestTimeoutMs: 15,
    fetchImpl: (_url, options) => new Promise((_resolve, reject) => {
      options.signal.addEventListener("abort", () => {
        aborted = true;
        reject(new Error("aborted"));
      }, { once: true });
    })
  });
  await assert.rejects(client.openSession(), error =>
    error instanceof ServerGameClientError && error.code === "REQUEST_TIMEOUT");
  assert.equal(aborted, true);
});

test("request timeout is enforced when AbortController is unavailable", async () => {
  const client = createServerGameClient({
    getInitData: () => "signed-init-data",
    AbortControllerImpl: null,
    requestTimeoutMs: 15,
    fetchImpl: () => new Promise(() => {})
  });
  await assert.rejects(client.openSession(), error =>
    error instanceof ServerGameClientError && error.code === "REQUEST_TIMEOUT");
});
test("request timeout accepts only a positive bounded integer", () => {
  assert.throws(() => createServerGameClient({ getInitData: () => "signed", fetchImpl: async () => response({}), requestTimeoutMs: 0 }), /requestTimeoutMs/);
  assert.throws(() => createServerGameClient({ getInitData: () => "signed", fetchImpl: async () => response({}), requestTimeoutMs: 60001 }), /requestTimeoutMs/);
});


test("two different progressed saves are not overwritten without revision metadata", () => {
  const localState = pristineState();
  localState.coins = 2500;
  localState.taps = 12;
  const serverState = pristineState();
  serverState.coins = 400;
  serverState.taps = 4;
  assert.equal(shouldAdoptServerState({
    localSaveExists: true,
    localState,
    serverState
  }), false);
});

test("matching local and server states from the previous release are safely recognized as a mirror", () => {
  const mirror = pristineState();
  mirror.coins = 2500;
  mirror.taps = 12;
  assert.equal(shouldAdoptServerState({
    localSaveExists: true,
    localState: mirror,
    serverState: structuredClone(mirror)
  }), true);
});

test("revision metadata adopts only a strictly newer server mirror when states differ", () => {
  const localState = pristineState();
  localState.coins = 1000;
  localState.taps = 5;
  const serverState = pristineState();
  serverState.coins = 1100;
  serverState.taps = 6;
  const args = { localSaveExists: true, localState, serverState, localServerRevision: 20 };
  assert.equal(shouldAdoptServerState({ ...args, serverRevision: 21 }), true);
  assert.equal(shouldAdoptServerState({ ...args, serverRevision: 20 }), false);
  assert.equal(shouldAdoptServerState({ ...args, serverRevision: 19 }), false);
  assert.equal(shouldAdoptServerState({ ...args, serverRevision: null }), false);
});


test("periodic snapshots use an authenticated read-only GET and retain the server revision", async () => {
  const calls = [];
  const client = createServerGameClient({
    getInitData: () => "signed-init-data",
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      if (url.endsWith("/api/v1/session")) {
        return response({ state: { coins: 100 }, revision: 5 });
      }
      return response({
        state: { coins: 150 },
        revision: 5,
        offlineEarned: 50,
        serverTime: "2026-12-20T15:00:00.000Z"
      });
    }
  });

  await client.openSession();
  const snapshot = await client.refreshSnapshot();

  assert.equal(calls[1].url, "https://tycoon-empire-api.onrender.com/api/v1/snapshot");
  assert.equal(calls[1].options.method, "GET", "snapshot must use GET");
  assert.equal(calls[1].options.body, undefined);
  assert.equal(calls[1].options.headers.Authorization, "tma signed-init-data");
  assert.equal(snapshot.revision, 5);
  assert.equal(snapshot.offlineEarned, 50);
  assert.equal(snapshot.state.coins, 150);
  assert.equal(client.getSnapshot().revision, 5);
});

test("periodic snapshots cannot run before a server session is opened", async () => {
  let calls = 0;
  const client = createServerGameClient({
    getInitData: () => "signed-init-data",
    fetchImpl: async () => { calls++; return response({}); }
  });
  await assert.rejects(client.refreshSnapshot(), error =>
    error instanceof ServerGameClientError && error.code === "SESSION_REQUIRED");
  assert.equal(calls, 0);
});

test("stale snapshots never roll back a newer client revision", async () => {
  let calls = 0;
  const client = createServerGameClient({
    getInitData: () => "signed-init-data",
    fetchImpl: async url => {
      calls++;
      if (url.endsWith("/api/v1/session")) return response({ state: { coins: 100 }, revision: 8 });
      return response({ state: { coins: 90 }, revision: 7 });
    }
  });
  await client.openSession();
  await assert.rejects(client.refreshSnapshot(), error =>
    error instanceof ServerGameClientError && error.code === "STALE_SNAPSHOT");
  assert.equal(client.getSnapshot().revision, 8);
  assert.equal(client.getSnapshot().state.coins, 100);
});

test("read-only snapshot refresh is queued behind in-flight game actions", async () => {
  const calls = [];
  let releaseAction;
  const actionGate = new Promise(resolve => { releaseAction = resolve; });
  const client = createServerGameClient({
    getInitData: () => "signed-init-data",
    createIdempotencyKey: () => "snapshot-queue-key-001",
    fetchImpl: async (url, options) => {
      calls.push(url.endsWith("/api/v1/session") ? "session" : url.endsWith("/api/v1/action") ? "action" : "snapshot");
      if (url.endsWith("/api/v1/session")) return response({ state: { coins: 100 }, revision: 10 });
      if (url.endsWith("/api/v1/action")) {
        await actionGate;
        return response({ state: { coins: 101 }, revision: 11, result: { type: "tap" } });
      }
      return response({ state: { coins: 101 }, revision: 11, offlineEarned: 0 });
    }
  });

  await client.openSession();
  const action = client.performAction({ type: "tap" });
  const snapshot = client.refreshSnapshot();
  await Promise.resolve();
  assert.deepEqual(calls, ["session", "action"]);
  releaseAction();
  await action;
  const refreshed = await snapshot;
  assert.deepEqual(calls, ["session", "action", "snapshot"]);
  assert.equal(refreshed.revision, 11);
  assert.equal(client.getSnapshot().revision, 11);
});


test("session responses reject arrays instead of accepting them as game state", async () => {
  const client = createServerGameClient({
    getInitData: () => "signed",
    fetchImpl: async () => response({ state: [], revision: 1 })
  });
  await assert.rejects(client.openSession(), error =>
    error instanceof ServerGameClientError && error.code === "INVALID_SESSION");
});

test("invalid offline earnings are safely normalized to zero", async () => {
  const client = createServerGameClient({
    getInitData: () => "signed",
    fetchImpl: async () => response({ state: { coins: 100 }, revision: 1, offlineEarned: -5 })
  });
  const session = await client.openSession();
  assert.equal(session.offlineEarned, 0);
});

test("leaderboard display names are normalized and negative TP is rejected", async () => {
  const client = createServerGameClient({
    getInitData: () => "signed",
    fetchImpl: async () => response({
      period: "weekly", eligible: true, entries: [{ rank: 1, name: "  A" + String.fromCharCode(10) + "B" + String.fromCharCode(0) + "  ", tp: 4 }],
      playerRank: 1, playerTp: 4
    })
  });
  const result = await client.getLeaderboard("weekly");
  assert.equal(result.entries[0].name, "A B");

  const invalidClient = createServerGameClient({
    getInitData: () => "signed",
    fetchImpl: async () => response({
      period: "weekly", eligible: true, entries: [{ rank: 1, name: "Player", tp: -1 }],
      playerRank: 1, playerTp: 0
    })
  });
  await assert.rejects(invalidClient.getLeaderboard("weekly"), error =>
    error instanceof ServerGameClientError && error.code === "INVALID_LEADERBOARD_RESPONSE");
});


test("server game client forwards Telegram direct-link startapp data to the API", async () => {
  let captured = null;
  const startParam = "ref_987654321_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdef";
  const client = createServerGameClient({
    getInitData: () => "signed-init-data",
    getStartParam: () => startParam,
    fetchImpl: async (url, options) => {
      captured = { url, options };
      return response({ state: { coins: 100 }, revision: 1, offlineEarned: 0 });
    }
  });
  await client.openSession();
  assert.equal(captured.options.headers["X-Telegram-Start-Param"], startParam);
});


test("an equal server revision never overwrites a different progressed local save", () => {
  const localState = pristineState();
  localState.coins = 900;
  localState.taps = 9;
  const serverState = pristineState();
  serverState.coins = 800;
  serverState.taps = 8;
  assert.equal(shouldAdoptServerState({
    localSaveExists: true,
    localState,
    serverState,
    localServerRevision: 12,
    serverRevision: 12
  }), false);
});


test("legacy save migration is authenticated, serialized, and updates the client revision", async () => {
  const calls = [];
  const client = createServerGameClient({
    getInitData: () => "signed-init-data",
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      if (url.endsWith("/api/v1/session")) {
        return response({ state: { coins: 100 }, revision: 0 });
      }
      return response({
        state: { coins: 500, businesses: { kiosk: 2 } },
        revision: 1,
        alreadyImported: false,
        leaderboardTpImported: false,
        leaderboardEligible: false
      });
    }
  });
  await client.openSession();
  const result = await client.migrateLocalSave({
    format: "TYCOON_EMPIRE_SAVE",
    schemaVersion: 1,
    state: { coins: 500, businesses: { kiosk: 2 } }
  });
  assert.equal(result.revision, 1);
  assert.equal(result.alreadyImported, false);
  assert.equal(result.leaderboardEligible, false);
  assert.equal(client.getSnapshot().state.coins, 500);
  assert.equal(calls[1].url, "https://tycoon-empire-api.onrender.com/api/v1/migrate-local-save");
  assert.equal(calls[1].options.method, "POST");
  assert.deepEqual(JSON.parse(calls[1].options.body), {
    format: "TYCOON_EMPIRE_SAVE",
    schemaVersion: 1,
    state: { coins: 500, businesses: { kiosk: 2 } }
  });
});

test("legacy save migration rejects a different state at the current revision", async () => {
  const client = createServerGameClient({
    getInitData: () => "signed-init-data",
    fetchImpl: async url => url.endsWith("/api/v1/session")
      ? response({ state: { coins: 100 }, revision: 4 })
      : response({
          state: { coins: 900 },
          revision: 4,
          alreadyImported: true,
          leaderboardTpImported: false,
          leaderboardEligible: false
        })
  });
  await client.openSession();
  await assert.rejects(client.migrateLocalSave({
    format: "TYCOON_EMPIRE_SAVE",
    schemaVersion: 1,
    state: { coins: 900 }
  }), error => error instanceof ServerGameClientError && error.code === "INVALID_MIGRATION_RESPONSE");
  assert.equal(client.getSnapshot().revision, 4);
  assert.equal(client.getSnapshot().state.coins, 100);
});

test("an idempotent legacy migration may replay the exact same state and revision", async () => {
  const migratedState = { coins: 900, businesses: { kiosk: 2 } };
  const client = createServerGameClient({
    getInitData: () => "signed-init-data",
    fetchImpl: async url => url.endsWith("/api/v1/session")
      ? response({ state: migratedState, revision: 5 })
      : response({
          state: migratedState,
          revision: 5,
          alreadyImported: true,
          leaderboardTpImported: false,
          leaderboardEligible: false
        })
  });
  await client.openSession();
  const result = await client.migrateLocalSave({
    format: "TYCOON_EMPIRE_SAVE",
    schemaVersion: 1,
    state: migratedState
  });
  assert.equal(result.alreadyImported, true);
  assert.equal(result.revision, 5);
  assert.equal(client.getSnapshot().state.coins, 900);
});

test("legacy save migration rejects malformed responses without changing the client state", async () => {
  const client = createServerGameClient({
    getInitData: () => "signed-init-data",
    fetchImpl: async url => url.endsWith("/api/v1/session")
      ? response({ state: { coins: 100 }, revision: 0 })
      : response({ state: { coins: 900 }, revision: 1, alreadyImported: false, leaderboardTpImported: true, leaderboardEligible: false })
  });
  await client.openSession();
  await assert.rejects(client.migrateLocalSave({
    format: "TYCOON_EMPIRE_SAVE", schemaVersion: 1, state: { coins: 900, businesses: {} }
  }), { code: "INVALID_MIGRATION_RESPONSE" });
  assert.equal(client.getSnapshot().revision, 0);
  assert.equal(client.getSnapshot().state.coins, 100);
});


test("client accepts an explicitly unranked migrated account without ranking entries", async () => {
  const client = createServerGameClient({
    getInitData: () => "signed-init-data",
    fetchImpl: async () => response({
      period: "all-time",
      eligible: false,
      entries: [],
      playerRank: null,
      playerTp: 0
    })
  });
  const result = await client.getLeaderboard("all-time");
  assert.equal(result.eligible, false);
  assert.deepEqual(result.entries, []);
  assert.equal(result.playerRank, null);
  assert.equal(result.playerTp, 0);
});


test("leaderboard rejects scores that contradict rank order or the player's own row", async () => {
  const invalidPayloads = [
    { period: "weekly", eligible: true, entries: [{ rank: 1, name: "A", tp: 4 }, { rank: 2, name: "B", tp: 5 }], playerRank: 1, playerTp: 4 },
    { period: "weekly", eligible: true, entries: [{ rank: 1, name: "Player", tp: 4 }], playerRank: 1, playerTp: 3 },
    { period: "weekly", eligible: true, entries: [{ rank: 1, name: "Other", tp: 4 }], playerRank: 2, playerTp: 3 },
    { period: "weekly", eligible: false, entries: [{ rank: 1, name: "Player", tp: 4 }], playerRank: null, playerTp: 0 },
    { period: "weekly", eligible: true, entries: [], playerRank: null, playerTp: 2 }
  ];
  for (const payload of invalidPayloads) {
    const client = createServerGameClient({ getInitData: () => "signed-init-data", fetchImpl: async () => response(payload) });
    await assert.rejects(client.getLeaderboard("weekly"), error =>
      error instanceof ServerGameClientError && error.code === "INVALID_LEADERBOARD_RESPONSE");
  }
});

test("leaderboard permits tied scores and an explicitly unranked player with zero points", async () => {
  const client = createServerGameClient({
    getInitData: () => "signed-init-data",
    fetchImpl: async () => response({
      period: "weekly", eligible: true,
      entries: [{ rank: 1, name: "A", tp: 4 }, { rank: 2, name: "Player", tp: 4 }],
      playerRank: 2, playerTp: 4
    })
  });
  const result = await client.getLeaderboard("weekly");
  assert.equal(result.entries.length, 2);

  const unrankedClient = createServerGameClient({
    getInitData: () => "signed-init-data",
    fetchImpl: async () => response({
      period: "weekly", eligible: true, entries: [], playerRank: null, playerTp: 0
    })
  });
  const unranked = await unrankedClient.getLeaderboard("weekly");
  assert.equal(unranked.playerRank, null);
  assert.equal(unranked.playerTp, 0);
});


test("malformed JSON action responses reconcile and retry once with the same idempotency key", async () => {
  const calls = [];
  let actionAttempts = 0;
  let revision = 0;
  let coins = 100;
  const client = createServerGameClient({
    getInitData: () => "signed-init-data",
    createIdempotencyKey: () => "malformed-json-recovery-key",
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      if (url.endsWith("/api/v1/session")) {
        return response({ state: { coins }, revision });
      }
      if (url.endsWith("/api/v1/snapshot")) {
        return response({ state: { coins }, revision, offlineEarned: 0 });
      }
      actionAttempts += 1;
      if (actionAttempts === 1) {
        revision = 1;
        coins = 101;
        return { ok: true, status: 200, json: async () => { throw new SyntaxError("Unexpected end of JSON input"); } };
      }
      assert.equal(options.headers["Idempotency-Key"], "malformed-json-recovery-key");
      assert.equal(options.headers["X-Game-Revision"], "1");
      return response({ state: { coins: 101 }, revision: 1, result: { type: "tap" }, replayed: true });
    }
  });

  await client.openSession();
  const result = await client.performAction({ type: "tap" });

  assert.equal(actionAttempts, 2);
  assert.equal(result.state.coins, 101);
  assert.equal(result.revision, 1);
  assert.equal(result.replayed, true);
  assert.deepEqual(calls.map(call => call.url.split("/api/v1/")[1]), [
    "session", "action", "snapshot", "action"
  ]);
});


test("a stale reopened session cannot rewind a newer authoritative client snapshot", async () => {
  let sessionCount = 0;
  const client = createServerGameClient({
    getInitData: () => "signed",
    fetchImpl: async (url) => {
      if (!url.endsWith("/api/v1/session")) throw new Error("Unexpected request");
      sessionCount += 1;
      return sessionCount === 1
        ? response({ state: { coins: 140 }, revision: 14 })
        : response({ state: { coins: 100 }, revision: 10 });
    }
  });

  await client.openSession();
  await assert.rejects(client.openSession(), error =>
    error instanceof ServerGameClientError && error.code === "STALE_SESSION");
  assert.equal(client.getSnapshot().revision, 14);
  assert.equal(client.getSnapshot().state.coins, 140);
});


test("a same-revision reopened session adopts a newer authoritative passive-income projection", async () => {
  let sessionCount = 0;
  const client = createServerGameClient({
    getInitData: () => "signed",
    fetchImpl: async () => {
      sessionCount += 1;
      return sessionCount === 1
        ? response({ state: { coins: 100 }, revision: 6 })
        : response({ state: { coins: 150 }, revision: 6, offlineEarned: 50 });
    }
  });

  await client.openSession();
  const reopened = await client.openSession();
  assert.equal(reopened.revision, 6);
  assert.equal(reopened.offlineEarned, 50);
  assert.equal(client.getSnapshot().revision, 6);
  assert.equal(client.getSnapshot().state.coins, 150);
});

test("a same-revision action response with changed state is rejected and reconciled safely", async () => {
  const calls = [];
  const client = createServerGameClient({
    getInitData: () => "signed",
    createIdempotencyKey: () => "same-revision-action-key",
    fetchImpl: async (url) => {
      calls.push(url);
      if (url.endsWith("/api/v1/session")) return response({ state: { coins: 100 }, revision: 9 });
      if (url.endsWith("/api/v1/action")) return response({ state: { coins: 199 }, revision: 9, result: { type: "tap" } });
      if (url.endsWith("/api/v1/snapshot")) return response({ state: { coins: 100 }, revision: 9 });
      throw new Error("Unexpected request");
    }
  });

  await client.openSession();
  await assert.rejects(client.performAction({ type: "tap" }), error =>
    error instanceof ServerGameClientError && error.code === "INVALID_ACTION_RESPONSE");
  assert.deepEqual(calls.map(url => url.split("/api/v1/")[1]), ["session", "action", "snapshot"]);
  assert.equal(client.getSnapshot().revision, 9);
  assert.equal(client.getSnapshot().state.coins, 100);
});


test("a same-revision action replay may return persisted state after an offline projection", async () => {
  const calls = [];
  const client = createServerGameClient({
    getInitData: () => "signed",
    createIdempotencyKey: () => "projected-replay-action-key",
    fetchImpl: async url => {
      calls.push(url);
      if (url.endsWith("/api/v1/session")) return response({ state: { coins: 100 }, revision: 10 });
      if (url.endsWith("/api/v1/snapshot")) return response({ state: { coins: 125 }, revision: 10, offlineEarned: 25 });
      if (url.endsWith("/api/v1/action")) return response({ state: { coins: 100 }, revision: 10, replayed: true, result: { type: "tap" } });
      throw new Error("Unexpected request");
    }
  });

  await client.openSession();
  const projected = await client.refreshSnapshot();
  assert.equal(projected.state.coins, 125);
  const replay = await client.performAction({ type: "tap" });
  assert.equal(replay.replayed, true);
  assert.equal(replay.revision, 10);
  assert.equal(replay.state.coins, 100);
  assert.deepEqual(calls.map(url => url.split("/api/v1/")[1]), ["session", "snapshot", "action"]);
});

test("a rejected action does not poison the serialized queue or block the next valid action", async () => {
  const calls = [];
  let actionAttempts = 0;
  const client = createServerGameClient({
    getInitData: () => "signed-init-data",
    createIdempotencyKey: (() => { let n = 0; return () => "queue-recovery-key-" + String(++n).padStart(4, "0"); })(),
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      if (url.endsWith("/api/v1/session")) {
        return response({ state: { coins: 100 }, revision: 4 });
      }
      if (url.endsWith("/api/v1/action")) {
        actionAttempts += 1;
        if (actionAttempts === 1) {
          return response({ error: "INSUFFICIENT_FUNDS", message: "Not enough coins." }, 400);
        }
        return response({
          state: { coins: 101 },
          revision: 5,
          result: { type: "tap", reward: 1 },
          replayed: false
        });
      }
      throw new Error("Unexpected request");
    }
  });

  await client.openSession();
  const rejected = client.performAction({ type: "buy", id: "expensive-business" });
  const following = client.performAction({ type: "tap" });

  await assert.rejects(rejected, error =>
    error instanceof ServerGameClientError && error.code === "INSUFFICIENT_FUNDS");
  const result = await following;

  const actions = calls.filter(call => call.url.endsWith("/api/v1/action"));
  assert.equal(actions.length, 2);
  assert.deepEqual(actions.map(call => call.options.headers["X-Game-Revision"]), ["4", "4"]);
  assert.notEqual(actions[0].options.headers["Idempotency-Key"], actions[1].options.headers["Idempotency-Key"]);
  assert.equal(result.revision, 5);
  assert.equal(result.state.coins, 101);
  assert.equal(client.getSnapshot().revision, 5);
});

test("a failed recovery snapshot does not prevent one safe same-key retry of an ambiguous committed action", async () => {
  const calls = [];
  let actionAttempts = 0;
  const key = "snapshot-failure-retry-key";
  const client = createServerGameClient({
    getInitData: () => "signed-init-data",
    createIdempotencyKey: () => key,
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      if (url.endsWith("/api/v1/session")) return response({ state: { coins: 100 }, revision: 5 });
      if (url.endsWith("/api/v1/snapshot")) throw new Error("snapshot endpoint temporarily unavailable");
      actionAttempts += 1;
      assert.equal(options.headers["Idempotency-Key"], key);
      if (actionAttempts === 1) throw new Error("action committed but response was lost");
      assert.equal(options.headers["X-Game-Revision"], "5");
      return response({ state: { coins: 101 }, revision: 6, result: { type: "tap", reward: 1 }, replayed: true });
    }
  });

  await client.openSession();
  const result = await client.performAction({ type: "tap" });

  assert.equal(actionAttempts, 2);
  assert.equal(result.replayed, true);
  assert.equal(result.state.coins, 101);
  assert.equal(result.revision, 6);
  assert.deepEqual(calls.map(call => call.url.split("/api/v1/")[1]), ["session", "action", "snapshot", "action"]);
  assert.equal(calls[1].options.headers["Idempotency-Key"], calls[3].options.headers["Idempotency-Key"]);
});


test("queued actions capture their payload before the caller can mutate it", async () => {
  const calls = [];
  let releaseFirst;
  const gate = new Promise(resolve => { releaseFirst = resolve; });
  let actionNumber = 0;
  const client = createServerGameClient({
    getInitData: () => "signed-init-data",
    createIdempotencyKey: (() => { let n = 0; return () => "queued-snapshot-key-" + String(++n).padStart(4, "0"); })(),
    fetchImpl: async (url, options) => {
      if (url.endsWith("/api/v1/session")) {
        return response({ state: { coins: 100 }, revision: 1 });
      }
      calls.push(JSON.parse(options.body));
      actionNumber += 1;
      if (actionNumber === 1) {
        await gate;
        return response({ state: { coins: 101 }, revision: 2, result: { type: "tap" } });
      }
      return response({ state: { coins: 96 }, revision: 3, result: { type: "buy", business: "kiosk" } });
    }
  });

  await client.openSession();
  const first = client.performAction({ type: "tap" });
  const queued = { type: "buy", business: "kiosk", quantity: 1 };
  const second = client.performAction(queued);
  queued.business = "factory";
  queued.quantity = 99;

  releaseFirst();
  await Promise.all([first, second]);

  assert.deepEqual(calls, [
    { type: "tap" },
    { type: "buy", business: "kiosk", quantity: 1 }
  ], "queued request must preserve the exact payload supplied at invocation time");
  assert.equal(client.getSnapshot().revision, 3);
});

test("non-JSON actions are rejected without poisoning the serialized action queue", async () => {
  let actionCalls = 0;
  const client = createServerGameClient({
    getInitData: () => "signed-init-data",
    createIdempotencyKey: () => "valid-after-invalid-key-001",
    fetchImpl: async url => {
      if (url.endsWith("/api/v1/session")) return response({ state: { coins: 100 }, revision: 1 });
      actionCalls += 1;
      return response({ state: { coins: 101 }, revision: 2, result: { type: "tap" } });
    }
  });

  await client.openSession();
  const circular = { type: "tap" };
  circular.self = circular;
  await assert.rejects(client.performAction(circular), error =>
    error instanceof ServerGameClientError && error.code === "INVALID_ACTION");
  const result = await client.performAction({ type: "tap" });
  assert.equal(actionCalls, 1);
  assert.equal(result.revision, 2);
});


test("public session, action and snapshot state cannot mutate the client's authoritative state", async () => {
  let actionDone = false;
  const client = createServerGameClient({
    getInitData: () => "signed-init-data",
    createIdempotencyKey: () => "immutable-public-state-key",
    fetchImpl: async url => {
      if (url.endsWith("/api/v1/session")) {
        return response({ state: { coins: 100, businesses: { kiosk: 1 } }, revision: 1 });
      }
      if (url.endsWith("/api/v1/action")) {
        actionDone = true;
        return response({ state: { coins: 110, businesses: { kiosk: 2 } }, revision: 2, result: { type: "buy" } });
      }
      if (url.endsWith("/api/v1/snapshot")) {
        return response({ state: { coins: 115, businesses: { kiosk: 2 } }, revision: 2, offlineEarned: 5 });
      }
      throw new Error("Unexpected request");
    }
  });

  const opened = await client.openSession();
  assert.ok(Object.isFrozen(opened.state));
  assert.ok(Object.isFrozen(opened.state.businesses));
  assert.throws(() => { opened.state.coins = 0; }, TypeError);
  assert.throws(() => { opened.state.businesses.kiosk = 999; }, TypeError);
  assert.equal(client.getSnapshot().state.coins, 100);

  const action = await client.performAction({ type: "buy", id: "kiosk" });
  assert.equal(actionDone, true);
  assert.ok(Object.isFrozen(action.state));
  assert.throws(() => { action.state.coins = 0; }, TypeError);
  assert.throws(() => { action.state.businesses.kiosk = 999; }, TypeError);
  assert.equal(client.getSnapshot().state.coins, 110);

  const snapshot = await client.refreshSnapshot();
  assert.ok(Object.isFrozen(snapshot.state));
  assert.throws(() => { snapshot.state.coins = 0; }, TypeError);
  assert.equal(client.getSnapshot().state.coins, 115);
});


test("deep-freezes nested descendants even when the server state root is already shallow-frozen", async () => {
  const businesses = { kiosk: 3 };
  const serverState = Object.freeze({ coins: 250, businesses });
  const client = createServerGameClient({
    getInitData: () => "signed-init-data",
    fetchImpl: async () => response({ state: serverState, revision: 3 })
  });

  const opened = await client.openSession();
  assert.ok(Object.isFrozen(opened.state));
  assert.ok(Object.isFrozen(opened.state.businesses));
  assert.throws(() => { opened.state.businesses.kiosk = 999; }, TypeError);
  assert.equal(client.getSnapshot().state.businesses.kiosk, 3);
});
