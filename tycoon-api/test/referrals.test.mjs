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


test("referral attribution writes only for a newly created referred player", async () => {
  const calls = [];
  const client = { query: async (...args) => { calls.push(args); return { rowCount: 1 }; } };
  const { recordReferralForNewPlayer } = await import("../referrals.mjs");

  assert.equal(await recordReferralForNewPlayer(client, {
    playerCreated: true, playerId: "123456789", referrerId: "987654321"
  }), true);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0][1], ["987654321", "123456789"]);
  assert.match(calls[0][0], /ON CONFLICT \(referred_user_id\) DO NOTHING/);
});

test("existing players, self-referrals and malformed IDs never create referral rows", async () => {
  const calls = [];
  const client = { query: async (...args) => { calls.push(args); return { rowCount: 1 }; } };
  const { recordReferralForNewPlayer } = await import("../referrals.mjs");

  assert.equal(await recordReferralForNewPlayer(client, {
    playerCreated: false, playerId: "123456789", referrerId: "987654321"
  }), false);
  assert.equal(await recordReferralForNewPlayer(client, {
    playerCreated: true, playerId: "123456789", referrerId: "123456789"
  }), false);
  assert.equal(await recordReferralForNewPlayer(client, {
    playerCreated: true, playerId: "123456789", referrerId: "9223372036854775808"
  }), false);
  assert.equal(await recordReferralForNewPlayer(client, {
    playerCreated: true, playerId: "0", referrerId: "987654321"
  }), false);
  assert.equal(calls.length, 0);
});
