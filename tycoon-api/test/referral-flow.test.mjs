import test from "node:test";
import assert from "node:assert/strict";
import { createTelegramBotService } from "../telegram-bot.mjs";
import { createSignedReferralStartParam, resolveReferralIdentity, verifySignedReferralStartParam } from "../referral-token.mjs";
import { recordReferralForAuthenticatedPlayer } from "../referrals.mjs";
import { readTelegramStartParam } from "../../tycoon-empire/telegram-links.mjs";

const botToken = "123456:example-test-token-value-for-unit-test";
const appUrl = "https://tycoon-empire-p0us.onrender.com";

test("referral survives the complete bot Start -> Mini App -> authenticated attribution chain", async () => {
  const referrerId = "987654321";
  const referredId = "123456789";
  const signedParam = createSignedReferralStartParam(referrerId, botToken);
  const telegramCalls = [];
  const bot = createTelegramBotService({
    botToken,
    webAppUrl: appUrl,
    fetchImpl: async (url, options) => {
      telegramCalls.push({ url, payload: JSON.parse(options.body) });
      return { ok: true, json: async () => ({ ok: true, result: { message_id: 1 } }) };
    }
  });

  const handled = await bot.handleUpdate({
    update_id: 1,
    message: { text: "/start " + signedParam, chat: { id: Number(referredId) } }
  });
  assert.deepEqual(handled, { handled: true, command: "start", referral: true });

  const launchUrl = new URL(telegramCalls[0].payload.reply_markup.inline_keyboard[0][0].web_app.url);
  assert.equal(launchUrl.origin, appUrl);
  const launchParam = readTelegramStartParam({ search: launchUrl.search });
  assert.equal(launchParam, signedParam);

  const verifiedReferrer = verifySignedReferralStartParam(launchParam, botToken, referredId);
  assert.equal(verifiedReferrer, referrerId);

  const inserted = [];
  const transactionClient = {
    async query(sql, values) {
      inserted.push({ sql, values });
      return { rowCount: 1 };
    }
  };
  assert.equal(await recordReferralForAuthenticatedPlayer(transactionClient, {
    playerId: referredId,
    referrerId: verifiedReferrer
  }), true);
  assert.deepEqual(inserted[0].values, [referrerId, referredId]);
});

test("referral attribution is one-time and safely ignores an already-attributed account", async () => {
  const calls = [];
  const client = {
    async query(sql, values) {
      calls.push({ sql, values });
      return { rowCount: 0 };
    }
  };
  const signedParam = createSignedReferralStartParam("987654321", botToken);
  const referrerId = verifySignedReferralStartParam(signedParam, botToken, "123456789");
  assert.equal(await recordReferralForAuthenticatedPlayer(client, {
    playerId: "123456789",
    referrerId
  }), false);
  assert.equal(calls.length, 1);
  assert.match(calls[0].sql, /ON CONFLICT \(referred_user_id\) DO NOTHING/);
  assert.match(calls[0].sql, /WHERE EXISTS \(SELECT 1 FROM tycoon_players/);
  assert.deepEqual(calls[0].values, ["987654321", "123456789"]);
});

test("invalid or self-referral identities never reach the database", async () => {
  let calls = 0;
  const client = { async query() { calls++; return { rowCount: 1 }; } };
  assert.equal(await recordReferralForAuthenticatedPlayer(client, {
    playerId: "123456789",
    referrerId: "123456789"
  }), false);
  assert.equal(await recordReferralForAuthenticatedPlayer(client, {
    playerId: "not-a-telegram-id",
    referrerId: "987654321"
  }), false);
  assert.equal(calls, 0);
});

test("referral chain rejects self-invites and tampered launch parameters", () => {
  const signedParam = createSignedReferralStartParam("123456789", botToken);
  assert.equal(verifySignedReferralStartParam(signedParam, botToken, "123456789"), null);
  const tampered = signedParam.replace(/.$/, signedParam.endsWith("a") ? "b" : "a");
  assert.equal(verifySignedReferralStartParam(tampered, botToken, "123456788"), null);
});


test("signed initData referral takes precedence over the forwarded header", () => {
  const primary = createSignedReferralStartParam("987654321", botToken);
  const conflictingHeader = createSignedReferralStartParam("111111111", botToken);
  const identity = {
    id: "123456789",
    referrerId: "987654321",
    referralParamProvided: true
  };
  assert.deepEqual(
    resolveReferralIdentity(identity, conflictingHeader, botToken),
    { referralParamProvided: true, referrerId: "987654321" }
  );
  assert.equal(verifySignedReferralStartParam(primary, botToken, identity.id), identity.referrerId);
});

test("forwarded signed referral remains a fallback when initData has no start_param", () => {
  const forwarded = createSignedReferralStartParam("987654321", botToken);
  assert.deepEqual(
    resolveReferralIdentity({ id: "123456789", referrerId: null, referralParamProvided: false }, forwarded, botToken),
    { referralParamProvided: true, referrerId: "987654321" }
  );
  assert.deepEqual(
    resolveReferralIdentity({ id: "123456789", referrerId: null, referralParamProvided: false }, "", botToken),
    { referralParamProvided: false, referrerId: null }
  );
});
