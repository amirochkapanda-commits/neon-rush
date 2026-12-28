import test from "node:test";
import assert from "node:assert/strict";
import { startApiListener } from "../server-startup.mjs";

test("opens the web-service port before waiting for database initialization", async () => {
  const events = [];
  let onBound;
  const server = {
    listen(port, host, callback) {
      events.push(["listen", port, host]);
      onBound = callback;
      return this;
    }
  };
  let releaseInitialization;
  const initialization = new Promise(resolve => { releaseInitialization = resolve; });

  const returned = startApiListener({
    server,
    port: 10000,
    onListening: () => events.push(["listening"]),
    initialize: () => {
      events.push(["database-started"]);
      return initialization;
    }
  });

  assert.strictEqual(returned, server);
  assert.deepEqual(events, [["listen", 10000, "0.0.0.0"]]);
  onBound();
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(events, [
    ["listen", 10000, "0.0.0.0"],
    ["listening"],
    ["database-started"]
  ]);
  releaseInitialization();
});

test("database initialization failure does not close or block the listening server", async () => {
  const events = [];
  let onBound;
  const server = {
    listen(port, host, callback) {
      events.push("bound");
      onBound = callback;
    }
  };
  const expected = new Error("database unavailable");
  let reported;
  startApiListener({
    server,
    port: 10000,
    initialize: async () => { throw expected; },
    onInitializationError: error => { reported = error; }
  });
  onBound();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(events, ["bound"]);
  assert.strictEqual(reported, expected);
});

test("validates the listening server and port before starting", () => {
  assert.throws(() => startApiListener({ server: null, port: 10000 }), /server/);
  const server = { listen() {} };
  assert.throws(() => startApiListener({ server, port: 0 }), /port/);
  assert.throws(() => startApiListener({ server, port: 10000, onListening: null }), /callbacks/);
});
