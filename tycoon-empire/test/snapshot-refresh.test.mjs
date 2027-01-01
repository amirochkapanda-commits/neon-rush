import test from "node:test";
import assert from "node:assert/strict";
import { createSnapshotRefreshCoordinator } from "../snapshot-refresh.mjs";

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
};

test("a forced resume refresh is coalesced behind an in-flight snapshot", async () => {
  const first = deferred();
  const calls = [];
  const applied = [];
  const coordinator = createSnapshotRefreshCoordinator({
    isReady: () => true,
    refresh: () => {
      calls.push(calls.length + 1);
      return calls.length === 1 ? first.promise : Promise.resolve({ revision: 12 });
    },
    onSuccess: snapshot => applied.push(snapshot.revision)
  });

  assert.equal(coordinator.request(), true);
  await flush();
  assert.equal(coordinator.getState().inFlight, true);
  assert.equal(coordinator.request({ force: true }), false);
  assert.equal(coordinator.request({ force: true }), false);
  assert.equal(coordinator.getState().forcePending, true);
  assert.deepEqual(calls, [1]);

  first.resolve({ revision: 11 });
  await new Promise(resolve => setImmediate(resolve));
  await flush();

  assert.deepEqual(calls, [1, 2], "multiple resume events must schedule exactly one follow-up read");
  assert.deepEqual(applied, [11, 12]);
  assert.equal(coordinator.getState().inFlight, false);
  assert.equal(coordinator.getState().forcePending, false);
});

test("forced resume bypasses exponential backoff while ordinary polling respects it", async () => {
  let clock = 1000;
  let calls = 0;
  const coordinator = createSnapshotRefreshCoordinator({
    isReady: () => true,
    now: () => clock,
    refresh: async () => {
      calls += 1;
      if (calls === 1) throw new Error("temporary network failure");
      return { revision: 2 };
    }
  });

  assert.equal(coordinator.request(), true);
  await flush();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(coordinator.getState().failureCount, 1);
  assert.equal(coordinator.getState().nextAllowedAt, 2000);
  assert.equal(coordinator.request(), false);
  assert.equal(calls, 1);

  assert.equal(coordinator.request({ force: true }), true);
  await flush();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 2);
  assert.equal(coordinator.getState().failureCount, 0);
  assert.equal(coordinator.getState().nextAllowedAt, 0);
  assert.equal(coordinator.getState().lastSuccessAt, clock);
});

test("refresh requests wait until the authoritative session is ready", async () => {
  let ready = false;
  let calls = 0;
  const coordinator = createSnapshotRefreshCoordinator({
    isReady: () => ready,
    refresh: async () => { calls += 1; }
  });

  assert.equal(coordinator.request({ force: true }), false);
  assert.equal(calls, 0);
  ready = true;
  assert.equal(coordinator.request({ force: true }), true);
  await flush();
  assert.equal(calls, 1);
});

test("a successful session or action can reset the polling backoff", async () => {
  let calls = 0;
  const coordinator = createSnapshotRefreshCoordinator({
    isReady: () => true,
    refresh: async () => {
      calls += 1;
      if (calls === 1) throw new Error("temporary failure");
      return { revision: 3 };
    }
  });

  coordinator.request();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(coordinator.getState().failureCount, 1);
  coordinator.reset();
  assert.equal(coordinator.getState().failureCount, 0);
  assert.equal(coordinator.getState().nextAllowedAt, 0);
  assert.equal(coordinator.request(), true);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 2);
});


test("a UI success-callback error does not turn a completed server refresh into a failed read", async () => {
  let calls = 0;
  let failures = 0;
  const coordinator = createSnapshotRefreshCoordinator({
    isReady: () => true,
    refresh: async () => ({ revision: ++calls }),
    onSuccess: () => { throw new Error("render callback failed"); },
    onFailure: () => { failures += 1; }
  });

  assert.equal(coordinator.request(), true);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 1);
  assert.equal(failures, 0);
  assert.equal(coordinator.getState().failureCount, 0);
  assert.equal(coordinator.getState().nextAllowedAt, 0);
  assert.equal(coordinator.getState().lastSuccessAt > 0, true);

  assert.equal(coordinator.request(), true, "a successful read must not be blocked by a UI callback error");
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 2);
  assert.equal(failures, 0);
  assert.equal(coordinator.getState().failureCount, 0);
});
