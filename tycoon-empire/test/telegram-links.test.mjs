import test from "node:test";
import assert from "node:assert/strict";
import { buildTelegramReferralLink } from "../telegram-links.mjs";

const signedStartParam = "ref_123456789_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdef";

test("main Mini App referral links carry the server-signed startapp payload", () => {
  const link = buildTelegramReferralLink({
    botUsername: "@Tycoon_empire_bot",
    startParam: signedStartParam
  });
  assert.equal(link, "https://t.me/Tycoon_empire_bot?startapp=" + signedStartParam);
  assert.equal(new URL(link).searchParams.get("startapp"), signedStartParam);
});

test("named Mini Apps use the app short name in the Telegram deep link", () => {
  assert.equal(
    buildTelegramReferralLink({
      botUsername: "Tycoon_empire_bot",
      appShortName: "empire",
      startParam: signedStartParam
    }),
    "https://t.me/Tycoon_empire_bot/empire?startapp=" + signedStartParam
  );
});

test("unsigned, malformed or oversized referral values never produce invite links", () => {
  for (const input of [
    { botUsername: "bad username", startParam: signedStartParam },
    { botUsername: "Tycoon_empire_bot", appShortName: "../evil", startParam: signedStartParam },
    { botUsername: "Tycoon_empire_bot", startParam: "ref_123456789" },
    { botUsername: "Tycoon_empire_bot", startParam: "ref_123456789_" + "x".repeat(33) },
    { botUsername: "", startParam: signedStartParam }
  ]) {
    assert.equal(buildTelegramReferralLink(input), null);
  }
});
