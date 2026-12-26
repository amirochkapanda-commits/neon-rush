import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { verifyTelegramInitData } from "../telegram-auth.mjs";
import { createTelegramBotService } from "../telegram-bot.mjs";
import { createSignedReferralStartParam, resolveReferralIdentity, verifySignedReferralStartParam } from "../referral-token.mjs";
import { recordReferralForAuthenticatedPlayer } from "../referrals.mjs";
import { readTelegramStartParam } from "../../tycoon-empire/telegram-links.mjs";

const botToken = "123456:example-test-token-value-for-unit-test";
const appUrl = "https://tycoon-empire-p0us.onrender.com";

function signedTelegramInitData({ userId, startParam }) {
  const params = new URLSearchParams({
    auth_date: String(Math.floor(Date.now() / 1000)),
    query_id: "AAEAAExampleQuery",
    user: JSON.stringify({ id: Number(userId), first_name: "Test" }),
    start_param: startParam
  });
  const check = [...params.entries()]
    .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([key, value]) => key + "=" + value)
    .join("\n");
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  params.set("hash", createHmac("sha256", secret).update(check).digest("hex"));
  return params.toString();
}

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
    referrerId: verifiedReferrer,
    isNewPlayer: true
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
    referrerId,
    isNewPlayer: true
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
    referrerId: "123456789",
    isNewPlayer: true
  }), false);
  assert.equal(await recordReferralForAuthenticatedPlayer(client, {
    playerId: "not-a-telegram-id",
    referrerId: "987654321",
    isNewPlayer: true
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
    referralStartParam: primary,
    referrerId: null,
    referralParamProvided: true
  };
  assert.deepEqual(
    resolveReferralIdentity(identity, conflictingHeader, botToken),
    { referralParamProvided: true, referrerId: "987654321" }
  );
  assert.equal(verifySignedReferralStartParam(primary, botToken, identity.id), "987654321");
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


test("real signed Telegram initData carries the server-issued referral token through attribution", async () => {
  const referrerId = "987654321";
  const referredId = "123456789";
  const startParam = createSignedReferralStartParam(referrerId, botToken);
  const identity = verifyTelegramInitData(
    signedTelegramInitData({ userId: referredId, startParam }),
    botToken
  );
  assert.equal(identity.referralStartParam, startParam);
  assert.equal(identity.referrerId, null);

  const conflictingHeader = createSignedReferralStartParam("111111111", botToken);
  const resolved = resolveReferralIdentity(identity, conflictingHeader, botToken);
  assert.deepEqual(resolved, { referralParamProvided: true, referrerId });

  const writes = [];
  const client = {
    async query(sql, values) {
      writes.push({ sql, values });
      return { rowCount: 1 };
    }
  };
  assert.equal(await recordReferralForAuthenticatedPlayer(client, {
    playerId: identity.id,
    referrerId: resolved.referrerId,
    isNewPlayer: true
  }), true);
  assert.deepEqual(writes[0].values, [referrerId, referredId]);
});

test("legacy numeric start_param cannot bypass server-issued referral signatures", async () => {
  const identity = {
    id: "123456789",
    referralStartParam: "ref_987654321",
    referrerId: "987654321",
    referralParamProvided: true
  };
  const resolved = resolveReferralIdentity(identity, "", botToken);
  assert.deepEqual(resolved, { referralParamProvided: true, referrerId: null });
  let databaseWrites = 0;
  const client = { async query() { databaseWrites += 1; return { rowCount: 1 }; } };
  assert.equal(await recordReferralForAuthenticatedPlayer(client, {
    playerId: identity.id,
    referrerId: resolved.referrerId,
    isNewPlayer: true
  }), false);
  assert.equal(databaseWrites, 0, "unsigned legacy IDs must never reach referral insertion");
});
