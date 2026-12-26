import test from "node:test";
import assert from "node:assert/strict";
import {
  createTelegramWebhookSecret,
  verifyTelegramWebhookSecret,
  createTelegramStartMessage,
  createTelegramBotService
} from "../telegram-bot.mjs";

const token = "123456:example-test-token-value-for-unit-test";
const appUrl = "https://tycoon-empire-p0us.onrender.com";

test("webhook secret is deterministic and validated in constant time", () => {
  const secret = createTelegramWebhookSecret(token);
  assert.match(secret, /^[a-f0-9]{64}$/);
  assert.equal(verifyTelegramWebhookSecret(secret, secret), true);
  assert.equal(verifyTelegramWebhookSecret("not-a-secret", secret), false);
  assert.equal(verifyTelegramWebhookSecret(secret.toUpperCase(), secret), false);
});

test("start message contains a Telegram Mini App launch button", () => {
  const message = createTelegramStartMessage(appUrl);
  assert.match(message.text, /TYCOON EMPIRE/);
  assert.deepEqual(message.reply_markup.inline_keyboard[0][0].web_app, { url: appUrl + "/" });
  assert.throws(() => createTelegramStartMessage("http://insecure.example"), /HTTPS/);
});

test("bot configures webhook, commands, description and chat menu", async () => {
  const calls = [];
  const service = createTelegramBotService({
    botToken: token,
    webAppUrl: appUrl,
    fetchImpl: async (url, options) => {
      calls.push({ url, payload: JSON.parse(options.body) });
      return { ok: true, json: async () => ({ ok: true, result: true }) };
    }
  });
  await service.configure({ webhookUrl: "https://tycoon-empire-api.onrender.com" });
  assert.equal(calls.length, 5);
  assert.equal(calls[0].url.endsWith("/setWebhook"), true);
  assert.equal(calls[0].payload.url, "https://tycoon-empire-api.onrender.com/telegram/webhook");
  assert.equal(calls[0].payload.secret_token, service.webhookSecret);
  assert.deepEqual(calls[0].payload.allowed_updates, ["message"]);
  assert.equal(calls.some(call => call.url.endsWith("/setMyCommands") && call.payload.commands.some(item => item.command === "start")), true);
  assert.equal(calls.some(call => call.url.endsWith("/setChatMenuButton") && call.payload.menu_button.web_app.url === appUrl), true);
});

test("start and game commands send a Mini App button", async () => {
  const calls = [];
  const service = createTelegramBotService({
    botToken: token,
    webAppUrl: appUrl,
    fetchImpl: async (url, options) => {
      calls.push({ method: url.split("/").pop(), payload: JSON.parse(options.body) });
      return { ok: true, json: async () => ({ ok: true, result: { message_id: 1 } }) };
    }
  });
  assert.deepEqual(await service.handleUpdate({ message: { text: "/start", chat: { id: 42 } } }), { handled: true, command: "start" });
  assert.deepEqual(await service.handleUpdate({ message: { text: "/game@Tycoon_empire_bot", chat: { id: 42 } } }), { handled: true, command: "game" });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].payload.reply_markup.inline_keyboard[0][0].web_app.url, appUrl + "/");
  const referral = "ref_123456789_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdef";
  const result = await service.handleUpdate({ message: { text: "/start " + referral, chat: { id: 42 } } });
  assert.deepEqual(result, { handled: true, command: "start", referral: true });
  const launchUrl = new URL(calls[2].payload.reply_markup.inline_keyboard[0][0].web_app.url);
  assert.equal(launchUrl.searchParams.get("tgWebAppStartParam"), referral);
  assert.match(calls[2].payload.text, /именно кнопкой ниже/);
  assert.match(calls[2].payload.text, /не передаёт код приглашения/);
});

test("help and about commands respond; unrelated messages are ignored", async () => {
  const calls = [];
  const service = createTelegramBotService({
    botToken: token,
    webAppUrl: appUrl,
    fetchImpl: async (_url, options) => {
      calls.push(JSON.parse(options.body));
      return { ok: true, json: async () => ({ ok: true, result: true }) };
    }
  });
  assert.equal((await service.handleUpdate({ message: { text: "/help", chat: { id: 42 } } })).handled, true);
  assert.equal((await service.handleUpdate({ message: { text: "/about", chat: { id: 42 } } })).handled, true);
  assert.deepEqual(await service.handleUpdate({ message: { text: "hello", chat: { id: 42 } } }), { handled: false });
  assert.equal(calls.length, 2);
});

test("Telegram API errors are not silently treated as success", async () => {
  const service = createTelegramBotService({
    botToken: token,
    webAppUrl: appUrl,
    fetchImpl: async () => ({ ok: true, json: async () => ({ ok: false, description: "bad request" }) })
  });
  await assert.rejects(() => service.handleUpdate({ message: { text: "/start", chat: { id: 42 } } }), /Telegram Bot API request failed/);
});


test("bot configuration retries transient Telegram network failures", async () => {
  let attempts = 0;
  const service = createTelegramBotService({
    botToken: token,
    webAppUrl: appUrl,
    fetchImpl: async (url, options) => {
      attempts += 1;
      if (attempts === 1) throw new TypeError("temporary network failure");
      return { ok: true, json: async () => ({ ok: true, result: true }) };
    }
  });
  const result = await service.configure({ webhookUrl: "https://tycoon-empire-api.onrender.com" });
  assert.equal(result.configured, true);
  assert.equal(attempts, 6);
});


test("sendMessage is not blindly retried after an ambiguous network failure", async () => {
  let attempts = 0;
  const service = createTelegramBotService({
    botToken: token,
    webAppUrl: appUrl,
    fetchImpl: async () => {
      attempts += 1;
      throw new TypeError("connection dropped after request dispatch");
    }
  });
  await assert.rejects(
    service.handleUpdate({ message: { text: "/start", chat: { id: 42 } } }),
    /Telegram Bot API network request failed: sendMessage/
  );
  assert.equal(attempts, 1, "a non-idempotent message must not be sent repeatedly by the same request");
});


test("invalid Telegram chat identifiers are ignored before calling the Bot API", async () => {
  let calls = 0;
  const service = createTelegramBotService({
    botToken: token,
    webAppUrl: appUrl,
    fetchImpl: async () => {
      calls += 1;
      return { ok: true, json: async () => ({ ok: true, result: true }) };
    }
  });
  const invalidIds = [0, -0, 1.5, Number.NaN, Number.POSITIVE_INFINITY,
    "", "0", "-0", "1.5", "1e3", "9007199254740992",
    "-9007199254740992", null, {}, []];
  for (const chatId of invalidIds) {
    assert.deepEqual(
      await service.handleUpdate({ message: { text: "/start", chat: { id: chatId } } }),
      { handled: false }
    );
  }
  assert.equal(calls, 0);
});

test("valid private and group chat identifiers remain supported", async () => {
  const calls = [];
  const service = createTelegramBotService({
    botToken: token,
    webAppUrl: appUrl,
    fetchImpl: async (_url, options) => {
      calls.push(JSON.parse(options.body).chat_id);
      return { ok: true, json: async () => ({ ok: true, result: true }) };
    }
  });
  assert.equal((await service.handleUpdate({ message: { text: "/start", chat: { id: 123456789 } } })).handled, true);
  assert.equal((await service.handleUpdate({ message: { text: "/help", chat: { id: "-1001234567890" } } })).handled, true);
  assert.deepEqual(calls, [123456789, "-1001234567890"]);
});


test("bot refuses referral payloads whose inviter ID exceeds PostgreSQL BIGINT", async () => {
  const calls = [];
  const service = createTelegramBotService({
    botToken: token,
    webAppUrl: appUrl,
    fetchImpl: async (url, options) => {
      calls.push({ method: url.split("/").pop(), payload: JSON.parse(options.body) });
      return { ok: true, json: async () => ({ ok: true, result: { message_id: 1 } }) };
    }
  });
  const oversized = "ref_9223372036854775808_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdef";
  const result = await service.handleUpdate({
    message: { text: "/start " + oversized, chat: { id: 42 } }
  });
  assert.deepEqual(result, { handled: true, command: "start" });
  const launchUrl = new URL(calls[0].payload.reply_markup.inline_keyboard[0][0].web_app.url);
  assert.equal(launchUrl.searchParams.has("tgWebAppStartParam"), false);
  assert.match(calls[0].payload.text, /Нажми кнопку ниже/);
});
