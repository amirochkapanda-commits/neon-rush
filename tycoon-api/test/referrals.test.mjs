import test from "node:test";
import assert from "node:assert/strict";
import { parseReferralStartParam, referralProgress, REFERRAL_REWARDS, recordReferralForAuthenticatedPlayer } from "../referrals.mjs";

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

test("exclusive referral businesses unlock at exactly 1, 2, 3, 5 and 10 referrals", () => {
  assert.deepEqual(REFERRAL_REWARDS.map(item => item.required), [1, 2, 3, 5, 10]);
  for (const [count, unlocked] of [[0, 0], [1, 1], [2, 2], [3, 3], [4, 3], [5, 4], [9, 4], [10, 5]]) {
    assert.equal(referralProgress(count).rewards.filter(item => item.unlocked).length, unlocked);
  }
  assert.equal(referralProgress(-1).count, 0);
  assert.equal(referralProgress(Number.NaN).count, 0);
  assert.equal(referralProgress("3").count, 3);
  assert.equal(referralProgress(3n).count, 3);
  assert.equal(referralProgress("9007199254740993").count, Number.MAX_SAFE_INTEGER);
  assert.equal(referralProgress("9007199254740993").rewards.at(-1).unlocked, true);
  assert.equal(referralProgress("not-a-count").count, 0);
});

test("signed referral attribution also works for an existing player with no prior inviter", async () => {
  const calls = [];
  const client = { query: async (...args) => { calls.push(args); return { rowCount: 1 }; } };

  assert.equal(await recordReferralForAuthenticatedPlayer(client, {
    playerId: "123456789", referrerId: "987654321"
  }), true);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0][1], ["987654321", "123456789"]);
  assert.match(calls[0][0], /ON CONFLICT \(referred_user_id\) DO NOTHING/);
});

test("repeat attribution is ignored and invalid or self referrals never write", async () => {
  let insertCount = 0;
  const client = {
    query: async () => {
      insertCount += 1;
      return { rowCount: insertCount === 1 ? 1 : 0 };
    }
  };

  assert.equal(await recordReferralForAuthenticatedPlayer(client, {
    playerId: "123456789", referrerId: "987654321"
  }), true);
  assert.equal(await recordReferralForAuthenticatedPlayer(client, {
    playerId: "123456789", referrerId: "111111111"
  }), false);
  assert.equal(await recordReferralForAuthenticatedPlayer(client, {
    playerId: "123456789", referrerId: "123456789"
  }), false);
  assert.equal(await recordReferralForAuthenticatedPlayer(client, {
    playerId: "0", referrerId: "987654321"
  }), false);
  assert.equal(await recordReferralForAuthenticatedPlayer(client, {
    playerId: "9223372036854775808", referrerId: "987654321"
  }), false);
  assert.equal(insertCount, 2);
});
