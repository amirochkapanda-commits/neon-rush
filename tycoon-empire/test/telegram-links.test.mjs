import test from "node:test";
import assert from "node:assert/strict";
import { buildTelegramReferralLink } from "../telegram-links.mjs";

const signedStartParam = "ref_123456789_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdef";

test("main bot referral links use /start payload so referrals survive the bot Start screen", () => {
  const link = buildTelegramReferralLink({
    botUsername: "@Tycoon_empire_bot",
    startParam: signedStartParam
  });
  assert.equal(link, "https://t.me/Tycoon_empire_bot?start=" + signedStartParam);
  assert.equal(new URL(link).searchParams.get("start"), signedStartParam);
});

test("named Mini Apps use the app short name in the Telegram startapp deep link", () => {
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


test("launch parameter reader supports bot-relayed and native Telegram payloads", async () => {
  const { readTelegramStartParam } = await import("../telegram-links.mjs");
  assert.equal(readTelegramStartParam({ search: "?tgWebAppStartParam=" + signedStartParam }), signedStartParam);
  assert.equal(readTelegramStartParam({ search: "?startapp=" + signedStartParam }), signedStartParam);
  assert.equal(readTelegramStartParam({ search: "?start=" + signedStartParam }), signedStartParam);
  assert.equal(readTelegramStartParam({ initDataStartParam: signedStartParam }), signedStartParam);
  assert.equal(readTelegramStartParam({ search: "?tgWebAppStartParam=bad", initDataStartParam: signedStartParam }), signedStartParam);
  assert.equal(readTelegramStartParam({ search: "?start=bad" }), "");
  assert.equal(readTelegramStartParam({
    search: "?tgWebAppStartParam=bad&start=" + signedStartParam
  }), signedStartParam);
  assert.equal(readTelegramStartParam({
    search: "?tgWebAppStartParam=" + signedStartParam,
    initDataStartParam: "ref_987654321_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdef"
  }), "ref_987654321_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdef");
  assert.equal(readTelegramStartParam({ search: "?start=" + "x".repeat(65) }), "");
});
