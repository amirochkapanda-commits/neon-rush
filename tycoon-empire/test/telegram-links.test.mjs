import test from "node:test";
import assert from "node:assert/strict";
import { buildTelegramReferralLink } from "../telegram-links.mjs";

test("main Mini App referral links carry the startapp payload", () => {
  const link = buildTelegramReferralLink({
    botUsername: "@Tycoon_empire_bot",
    playerId: 123456789
  });
  assert.equal(link, "https://t.me/Tycoon_empire_bot?startapp=ref_123456789");
  assert.equal(new URL(link).searchParams.get("startapp"), "ref_123456789");
});

test("named Mini Apps use the app short name in the Telegram deep link", () => {
  assert.equal(
    buildTelegramReferralLink({
      botUsername: "Tycoon_empire_bot",
      appShortName: "empire",
      playerId: "123456789"
    }),
    "https://t.me/Tycoon_empire_bot/empire?startapp=ref_123456789"
  );
});

test("invalid usernames, app names and Telegram IDs never produce invite links", () => {
  for (const input of [
    { botUsername: "bad username", playerId: "123" },
    { botUsername: "Tycoon_empire_bot", appShortName: "../evil", playerId: "123" },
    { botUsername: "Tycoon_empire_bot", playerId: "0" },
    { botUsername: "Tycoon_empire_bot", playerId: "-123" },
    { botUsername: "Tycoon_empire_bot", playerId: "9223372036854775808" },
    { botUsername: "", playerId: "123" }
  ]) {
    assert.equal(buildTelegramReferralLink(input), null);
  }
});
