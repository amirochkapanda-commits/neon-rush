import test from "node:test";
import assert from "node:assert/strict";
import { shouldRetryReferralDesk } from "../referral-retry.mjs";

test("referral desk retries when the friends tab is opened after a failed optional load", () => {
  assert.equal(shouldRetryReferralDesk({
    activeTab: "friends", sessionReady: true, inFlight: false,
    lastAttemptAt: 10_000, now: 40_000
  }), true);
});

test("referral desk retry waits for the session and avoids duplicate or premature requests", () => {
  const base = { activeTab: "friends", sessionReady: true, inFlight: false, lastAttemptAt: 10_000, now: 20_000 };
  assert.equal(shouldRetryReferralDesk(base), false);
  assert.equal(shouldRetryReferralDesk({ ...base, inFlight: true, now: 50_000 }), false);
  assert.equal(shouldRetryReferralDesk({ ...base, sessionReady: false, now: 50_000 }), false);
  assert.equal(shouldRetryReferralDesk({ ...base, activeTab: "home", now: 50_000 }), false);
});

test("first referral desk attempt is immediately eligible and invalid clocks fail closed", () => {
  assert.equal(shouldRetryReferralDesk({ activeTab: "friends", sessionReady: true, now: 100 }), true);
  assert.equal(shouldRetryReferralDesk({ activeTab: "friends", sessionReady: true, now: Number.NaN }), false);
});
