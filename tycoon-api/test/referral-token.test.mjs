import test from "node:test";
import assert from "node:assert/strict";
import { createSignedReferralStartParam, verifySignedReferralStartParam } from "../referral-token.mjs";

const botToken = "123456:example-test-token-value-for-unit-test";

test("server-issued referral start parameters validate for another Telegram user", () => {
  const value = createSignedReferralStartParam("987654321", botToken);
  assert.match(value, /^ref_987654321_[A-Za-z0-9_-]{32}$/);
  assert.equal(verifySignedReferralStartParam(value, botToken, "123456789"), "987654321");
  assert.equal(value.length <= 64, true);
});

test("referral start parameters reject tampering, invalid IDs and self-referrals", () => {
  const value = createSignedReferralStartParam("987654321", botToken);
  const tampered = value.slice(0, -1) + (value.endsWith("A") ? "B" : "A");
  assert.equal(verifySignedReferralStartParam(tampered, botToken, "123456789"), null);
  assert.equal(verifySignedReferralStartParam(value, "different-bot-token-value-long-enough", "123456789"), null);
  assert.equal(verifySignedReferralStartParam(value, botToken, "987654321"), null);
  assert.equal(verifySignedReferralStartParam("ref_0_" + "A".repeat(32), botToken), null);
  assert.equal(verifySignedReferralStartParam("ref_9223372036854775808_" + "A".repeat(32), botToken), null);
  assert.equal(verifySignedReferralStartParam("ref_123456789", botToken), null);
});
