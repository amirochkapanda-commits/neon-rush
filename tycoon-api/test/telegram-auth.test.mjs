import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { verifyTelegramInitData, TelegramAuthError } from "../telegram-auth.mjs";

const token = "123456:example-test-token-value-for-unit-test";
const now = Date.parse("2026-12-14T12:00:00.000Z");

function signedInitData(overrides = {}) {
  const params = new URLSearchParams({
    auth_date: String(Math.floor(now / 1000)),
    query_id: "AAEAAExampleQuery",
    user: JSON.stringify({ id: 123456789, first_name: "Test", username: "test_user" }),
    ...overrides
  });
  const check = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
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
