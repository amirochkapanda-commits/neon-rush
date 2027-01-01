import test from "node:test";
import assert from "node:assert/strict";
import { createSignedReferralStartParam, verifySignedReferralStartParam, resolveReferralIdentity } from "../referral-token.mjs";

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

test("referral identity accepts signed initData and forwarded start parameters", () => {
  const fromInitData = createSignedReferralStartParam("987654321", botToken);
  const fromHeader = createSignedReferralStartParam("876543219", botToken);

  assert.deepEqual(
    resolveReferralIdentity({ id: "123456789", referralParamProvided: true, referralStartParam: fromInitData }, null, botToken),
    { referralParamProvided: true, referrerId: "987654321" }
  );
  assert.deepEqual(
    resolveReferralIdentity({ id: "123456789" }, fromHeader, botToken),
    { referralParamProvided: true, referrerId: "876543219" }
  );
});

test("referral identity rejects unsigned, tampered and self-referential launch values", () => {
  const valid = createSignedReferralStartParam("987654321", botToken);
  const tampered = valid.slice(0, -1) + (valid.endsWith("A") ? "B" : "A");

  for (const value of ["ref_987654321", "987654321", tampered, "ref_0_" + "A".repeat(32)]) {
    assert.deepEqual(
      resolveReferralIdentity({ id: "123456789" }, value, botToken),
      { referralParamProvided: true, referrerId: null }
    );
  }

  assert.deepEqual(
    resolveReferralIdentity({ id: "987654321", referralParamProvided: true, referralStartParam: valid }, null, botToken),
    { referralParamProvided: true, referrerId: null }
  );
});

test("a valid signed initData referral takes precedence over a different forwarded value", () => {
  const initDataValue = createSignedReferralStartParam("987654321", botToken);
  const headerValue = createSignedReferralStartParam("876543219", botToken);

  assert.deepEqual(
    resolveReferralIdentity(
      { id: "123456789", referralStartParam: initDataValue },
      headerValue,
      botToken
    ),
    { referralParamProvided: true, referrerId: "987654321" }
  );
});
