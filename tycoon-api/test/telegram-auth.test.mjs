import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { verifyTelegramInitData, TelegramAuthError } from "../telegram-auth.mjs";
import { createSignedReferralStartParam } from "../referral-token.mjs";

const token = "123456:example-test-token-value-for-unit-test";
const now = Date.parse("2026-12-14T12:00:00.000Z");

function ordinalCompare(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}

function signedInitData(overrides = {}) {
  const params = new URLSearchParams({
    auth_date: String(Math.floor(now / 1000)),
    query_id: "AAEAAExampleQuery",
    user: JSON.stringify({ id: 123456789, first_name: "Test", username: "test_user" }),
    ...overrides
  });
  const check = [...params.entries()]
    .sort(([a], [b]) => ordinalCompare(a, b))
    .map(([key, value]) => key + "=" + value)
    .join("\n");
  const secret = createHmac("sha256", "WebAppData").update(token).digest();
  const hash = createHmac("sha256", secret).update(check).digest("hex");
  params.set("hash", hash);
  return params.toString();
}

test("valid Telegram initData is verified and normalized", () => {
  const user = verifyTelegramInitData(signedInitData(), token, now);
  assert.equal(user.id, "123456789");
  assert.equal(user.firstName, "Test");
  assert.equal(user.username, "test_user");
});

test("signature uses ordinal key ordering independent of server locale", () => {
  const data = signedInitData({ z: "last", A: "upper-a", a: "lower-a", Z: "upper-z", "_": "underscore" });
  const user = verifyTelegramInitData(data, token, now);
  assert.equal(user.id, "123456789");
});

test("tampered initData is rejected", () => {
  const data = signedInitData().replace("Test", "Other");
  assert.throws(
    () => verifyTelegramInitData(data, token, now),
    error => error instanceof TelegramAuthError && error.code === "SIGNATURE_MISMATCH"
  );
});

test("expired initData is rejected", () => {
  const data = signedInitData({ auth_date: String(Math.floor(now / 1000) - 90000) });
  assert.throws(
    () => verifyTelegramInitData(data, token, now),
    error => error instanceof TelegramAuthError && error.code === "AUTH_EXPIRED"
  );
});

test("duplicate initData fields are rejected", () => {
  const data = signedInitData() + "&auth_date=" + Math.floor(now / 1000);
  assert.throws(
    () => verifyTelegramInitData(data, token, now),
    error => error instanceof TelegramAuthError && error.code === "DUPLICATE_FIELD"
  );
});

test("unsigned numeric referral start_param is never trusted as an inviter identity", () => {
  const user = verifyTelegramInitData(signedInitData({ start_param: "ref_987654321" }), token, now);
  assert.equal(user.referrerId, null);
  assert.equal(user.referralStartParam, "ref_987654321");
  assert.equal(user.referralParamProvided, true);
});

test("self-referral and malformed start parameters are ignored", () => {
  const self = verifyTelegramInitData(signedInitData({ start_param: "ref_123456789" }), token, now);
  const malformed = verifyTelegramInitData(signedInitData({ start_param: "ref_not-a-number" }), token, now);
  assert.equal(self.referrerId, null);
  assert.equal(malformed.referrerId, null);
  assert.equal(self.referralParamProvided, true);
  assert.equal(malformed.referralParamProvided, true);
  assert.equal(verifyTelegramInitData(signedInitData(), token, now).referralParamProvided, false);
});


test("future-dated initData beyond the small clock-skew allowance is rejected", () => {
  const data = signedInitData({ auth_date: String(Math.floor(now / 1000) + 61) });
  assert.throws(
    () => verifyTelegramInitData(data, token, now),
    error => error instanceof TelegramAuthError && error.code === "AUTH_EXPIRED"
  );
});

test("malformed signed user JSON and unsafe Telegram IDs are rejected", () => {
  const malformed = signedInitData({ user: "{not-json" });
  assert.throws(
    () => verifyTelegramInitData(malformed, token, now),
    error => error instanceof TelegramAuthError && error.code === "INVALID_USER"
  );

  const unsafeId = signedInitData({ user: JSON.stringify({ id: Number.MAX_SAFE_INTEGER + 1 }) });
  assert.throws(
    () => verifyTelegramInitData(unsafeId, token, now),
    error => error instanceof TelegramAuthError && error.code === "INVALID_USER"
  );
});

test("Telegram display names are normalized and usernames must match Telegram syntax", () => {
  const data = signedInitData({
    user: JSON.stringify({
      id: 123456789,
      first_name: "  Alex\n\u0000  Smith  ",
      username: "not a valid username"
    })
  });
  const user = verifyTelegramInitData(data, token, now);
  assert.equal(user.firstName, "Alex Smith");
  assert.equal(user.username, null);
});


test("server-signed referral token is preserved intact from Telegram initData", () => {
  const startParam = createSignedReferralStartParam("987654321", token);
  const user = verifyTelegramInitData(signedInitData({ start_param: startParam }), token, now);
  assert.equal(user.referralStartParam, startParam);
  assert.equal(user.referralParamProvided, true);
  assert.equal(user.referrerId, null, "signed tokens are verified by the referral resolver, not the legacy parser");
});


test("authentication clock and freshness-window inputs reject invalid values", () => {
  const validData = signedInitData();
  for (const invalidNow of [Number.NaN, Number.POSITIVE_INFINITY, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => verifyTelegramInitData(validData, token, invalidNow), TypeError);
  }
  for (const invalidMaxAge of [Number.NaN, Number.POSITIVE_INFINITY, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => verifyTelegramInitData(validData, token, now, invalidMaxAge), TypeError);
  }
});


test("auth_date must use Telegram's canonical positive integer timestamp format", () => {
  for (const authDate of ["", "0", "00", "+1797249600", " 1797249600", "1797249600 ", "1.7972496e9", "1797249600.0"]) {
    const data = signedInitData({ auth_date: authDate });
    assert.throws(
      () => verifyTelegramInitData(data, token, now),
      error => error instanceof TelegramAuthError && error.code === "AUTH_EXPIRED",
      `non-canonical auth_date ${JSON.stringify(authDate)} must be rejected`
    );
  }
});

test("Telegram initData freshness accepts the exact age and clock-skew boundaries", () => {
  const nowSeconds = Math.floor(now / 1000);
  const exactlyMaxAge = signedInitData({ auth_date: String(nowSeconds - 86400) });
  assert.equal(verifyTelegramInitData(exactlyMaxAge, token, now).id, "123456789");
  const oneSecondTooOld = signedInitData({ auth_date: String(nowSeconds - 86401) });
  assert.throws(() => verifyTelegramInitData(oneSecondTooOld, token, now), error => error.code === "AUTH_EXPIRED");
  const maximumFutureSkew = signedInitData({ auth_date: String(nowSeconds + 60) });
  assert.equal(verifyTelegramInitData(maximumFutureSkew, token, now).id, "123456789");
});
