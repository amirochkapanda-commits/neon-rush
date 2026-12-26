import test from "node:test";
import assert from "node:assert/strict";
import { isValidTelegramReferralLink, shareReferralLink } from "../telegram-share.mjs";

const referralLink = "https://t.me/Tycoon_empire_bot?start=ref_123_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdef";

test("only well-formed signed bot and Mini App referral links are accepted", () => {
  const validBotLink = referralLink;
  const validMiniAppLink = "https://t.me/Tycoon_empire_bot/empire?startapp=ref_123_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdef";
  assert.equal(isValidTelegramReferralLink(validBotLink), true);
  assert.equal(isValidTelegramReferralLink(validMiniAppLink), true);

  const invalidLinks = [
    "https://t.me/some_channel",
    "https://t.me/Tycoon_empire_bot?start=hello",
    "https://t.me/Tycoon_empire_bot?start=ref_9223372036854775808_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdef",
    referralLink + "&extra=1",
    referralLink + "&start=ref_124_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdef",
    referralLink + "#fragment",
    "https://user@t.me/Tycoon_empire_bot?start=ref_123_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdef",
    "https://t.me:443/Tycoon_empire_bot?start=ref_123_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdef",
    "http://t.me/Tycoon_empire_bot?start=ref_123_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdef",
    "https://t.me/Tycoon_empire_bot/?start=ref_123_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdef"
  ];
  for (const value of invalidLinks) assert.equal(isValidTelegramReferralLink(value), false, value);
});

test("referral sharing prefers Telegram deep-link sharing", async () => {
  const calls = [];
  const notices = [];
  const result = await shareReferralLink({
    referralLink,
    shareText: "Join my empire",
    telegram: { openTelegramLink: async url => calls.push(url) },
    clipboard: { writeText: async () => assert.fail("clipboard should not be used") },
    notify: key => notices.push(key)
  });
  assert.deepEqual(result, { method: "telegram" });
  const url = new URL(calls[0]);
  assert.equal(url.origin + url.pathname, "https://t.me/share/url");
  assert.equal(url.searchParams.get("url"), referralLink);
  assert.equal(url.searchParams.get("text"), "Join my empire");
  assert.deepEqual(notices, ["linkShared"]);
});

test("referral sharing falls back to clipboard when Telegram bridge throws", async () => {
  const copied = [];
  const notices = [];
  const result = await shareReferralLink({
    referralLink,
    telegram: { openTelegramLink: () => { throw new Error("bridge unavailable"); } },
    clipboard: { writeText: async value => copied.push(value) },
    notify: key => notices.push(key)
  });
  assert.deepEqual(result, { method: "clipboard" });
  assert.deepEqual(copied, [referralLink]);
  assert.deepEqual(notices, ["linkCopied"]);
});

test("clipboard failures produce a visible failure status", async () => {
  const notices = [];
  const result = await shareReferralLink({
    referralLink,
    clipboard: { writeText: async () => { throw new Error("permission denied"); } },
    notify: key => notices.push(key)
  });
  assert.deepEqual(result, { method: "failed" });
  assert.deepEqual(notices, ["copyFailed"]);
});

test("sharing reports unavailable when neither Telegram nor clipboard is usable", async () => {
  const notices = [];
  const result = await shareReferralLink({ referralLink, notify: key => notices.push(key) });
  assert.deepEqual(result, { method: "unavailable" });
  assert.deepEqual(notices, ["shareTelegramRequired"]);
});

test("non-Telegram and malformed URLs are rejected without attempting to share", async () => {
  let calls = 0;
  for (const value of ["javascript:alert(1)", "https://example.com/invite", "not a URL"]) {
    const result = await shareReferralLink({
      referralLink: value,
      telegram: { openTelegramLink: () => { calls += 1; } },
      clipboard: { writeText: () => { calls += 1; } }
    });
    assert.deepEqual(result, { method: "invalid" });
  }
  assert.equal(calls, 0);
});
