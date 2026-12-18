import test from "node:test";
import assert from "node:assert/strict";
import { parseReferralStartParam, referralProgress, REFERRAL_REWARDS } from "../referrals.mjs";

test("referral start parameters accept only bounded numeric Telegram IDs", () => {
  assert.equal(parseReferralStartParam("ref_123456789"), "123456789");
  assert.equal(parseReferralStartParam("ref_0"), null);
  assert.equal(parseReferralStartParam("ref_-123"), null);
  assert.equal(parseReferralStartParam("ref_123abc"), null);
  assert.equal(parseReferralStartParam("https://example.com"), null);
  assert.equal(parseReferralStartParam("ref_9223372036854775808"), null);
});

test("players cannot refer themselves", () => {
  assert.equal(parseReferralStartParam("ref_123456789", "123456789"), null);
  assert.equal(parseReferralStartParam("ref_123456788", "123456789"), "123456788");
});

test("exclusive referral objects unlock at exactly 1, 3, 5 and 10 referrals", () => {
  assert.deepEqual(REFERRAL_REWARDS.map(item => item.required), [1, 3, 5, 10]);
  for (const [count, unlocked] of [[0, 0], [1, 1], [2, 1], [3, 2], [4, 2], [5, 3], [9, 3], [10, 4]]) {
    assert.equal(referralProgress(count).rewards.filter(item => item.unlocked).length, unlocked);
  }
  assert.equal(referralProgress(-1).count, 0);
  assert.equal(referralProgress(Number.NaN).count, 0);
});
