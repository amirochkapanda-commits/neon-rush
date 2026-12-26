import test from "node:test";
import assert from "node:assert/strict";
import { fetchReferralJson } from "../referral-fetch.mjs";

test("referral requests time out even when AbortController is unavailable", async () => {
  await assert.rejects(
    fetchReferralJson("https://example.test/referrals", {}, {
      fetchImpl: () => new Promise(() => {}),
      AbortControllerImpl: null,
      timeoutMs: 10
    }),
    error => error.code === "REQUEST_TIMEOUT"
  );
});

test("referral requests enforce the deadline even if fetch ignores abort", async () => {
  let controller;
  class TestAbortController {
    constructor() {
      controller = this;
      this.signal = { aborted: false };
    }
    abort() {
      this.signal.aborted = true;
    }
  }

  await assert.rejects(
    fetchReferralJson("https://example.test/referrals", {}, {
      fetchImpl: () => new Promise(() => {}),
      AbortControllerImpl: TestAbortController,
      timeoutMs: 10
    }),
    error => error.code === "REQUEST_TIMEOUT"
  );
  assert.equal(controller.signal.aborted, true);
});

test("referral requests return parsed successful responses", async () => {
  const response = { ok: true, status: 200, json: async () => ({ count: 3 }) };
  const result = await fetchReferralJson("https://example.test/referrals", {}, {
    fetchImpl: async () => response,
    AbortControllerImpl: null
  });
  assert.equal(result.response, response);
  assert.deepEqual(result.payload, { count: 3 });
});

test("non-success responses with an empty body remain inspectable", async () => {
  const response = { ok: false, status: 503, json: async () => { throw new Error("empty body"); } };
  const result = await fetchReferralJson("https://example.test/referrals", {}, {
    fetchImpl: async () => response,
    AbortControllerImpl: null
  });
  assert.equal(result.response.status, 503);
  assert.equal(result.payload, null);
});

test("invalid successful JSON remains a visible response failure", async () => {
  await assert.rejects(
    fetchReferralJson("https://example.test/referrals", {}, {
      fetchImpl: async () => ({ ok: true, json: async () => { throw new Error("invalid json"); } }),
      AbortControllerImpl: null
    }),
    /invalid json/
  );
});
