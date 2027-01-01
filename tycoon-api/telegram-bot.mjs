import { createHash, timingSafeEqual } from "node:crypto";

const TELEGRAM_API_BASE = "https://api.telegram.org";
const REQUEST_TIMEOUT_MS = 8_000;
const BOT_COMMANDS = Object.freeze([
  { command: "start", description: "Открыть TYCOON EMPIRE" },
  { command: "game", description: "Запустить игру" },
  { command: "help", description: "Помощь по игре" },
  { command: "about", description: "О проекте TYCOON EMPIRE" }
]);

function validHttpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.username === "" && url.password === "" ? url.toString().replace(/\/$/, "") : null;
  } catch {
    return null;
  }
}

const MAX_POSTGRES_BIGINT = 9223372036854775807n;

function validReferralStartParam(value) {
  if (typeof value !== "string" || value.length > 64) return null;
  const match = /^ref_([1-9][0-9]{0,18})_([A-Za-z0-9_-]{32})$/.exec(value);
  if (!match) return null;
  try {
    // Keep bot-side payload forwarding consistent with the API's Telegram ID
    // and PostgreSQL BIGINT validation; malformed IDs never reach a player.
    if (BigInt(match[1]) > MAX_POSTGRES_BIGINT) return null;
  } catch {
    return null;
  }
  return value;
}

function startPayloadFromText(text) {
  if (typeof text !== "string") return null;
  const match = text.trim().match(/^\/start(?:@[A-Za-z0-9_]+)?(?:\s+([A-Za-z0-9_-]{1,64}))?\s*$/i);
  return match ? validReferralStartParam(match[1]) : null;
}

export function createTelegramWebhookSecret(botToken) {
  if (typeof botToken !== "string" || botToken.length < 20) {
    throw new TypeError("A valid Telegram bot token is required");
  }
  return createHash("sha256").update("tycoon-empire:telegram-webhook:").update(botToken).digest("hex");
}

export function verifyTelegramWebhookSecret(received, expected) {
  if (typeof received !== "string" || typeof expected !== "string" ||
      !/^[a-f0-9]{64}$/.test(received) || !/^[a-f0-9]{64}$/.test(expected)) return false;
  const actualBytes = Buffer.from(received, "hex");
  const expectedBytes = Buffer.from(expected, "hex");
  return actualBytes.length === expectedBytes.length && timingSafeEqual(actualBytes, expectedBytes);
}

export function createTelegramStartMessage(webAppUrl, startParam = null) {
  const url = validHttpsUrl(webAppUrl);
  if (!url) throw new TypeError("A valid HTTPS Mini App URL is required");
  const launchUrl = new URL(url);
  const referralParam = validReferralStartParam(startParam);
  if (referralParam) launchUrl.searchParams.set("tgWebAppStartParam", referralParam);
  return {
    text: [
      "Добро пожаловать в TYCOON EMPIRE!",
      "",
      "Построй свою бизнес-империю: развивай компании, открывай новые возможности и соревнуйся с другими предпринимателями.",
      "",
      referralParam
        ? "Важно: чтобы приглашение засчиталось, открой игру именно кнопкой ниже. Постоянная кнопка «Играть» в меню не передаёт код приглашения."
        : "Нажми кнопку ниже, чтобы начать игру."
    ].join("\n"),
    reply_markup: {
      inline_keyboard: [[{
        text: "Открыть TYCOON EMPIRE",
        web_app: { url: launchUrl.toString() }
      }]]
    }
  };
}

function validTelegramChatId(value) {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value !== 0;
  }
  if (typeof value !== "string" || !/^-?[1-9][0-9]*$/.test(value)) return false;
  try {
    const id = BigInt(value);
    return id !== 0n && id >= -BigInt(Number.MAX_SAFE_INTEGER) && id <= BigInt(Number.MAX_SAFE_INTEGER);
  } catch {
    return false;
  }
}

function commandFromText(text) {
  if (typeof text !== "string") return null;
  const match = text.trim().match(/^\/(start|game|help|about)(?:@[A-Za-z0-9_]+)?(?:\s|$)/i);
  return match ? match[1].toLowerCase() : null;
}

export function createTelegramBotService({ botToken, webAppUrl, fetchImpl = globalThis.fetch } = {}) {
  const appUrl = validHttpsUrl(webAppUrl);
  if (typeof botToken !== "string" || botToken.length < 20) throw new TypeError("A valid Telegram bot token is required");
  if (!appUrl) throw new TypeError("A valid HTTPS Mini App URL is required");
  if (typeof fetchImpl !== "function") throw new TypeError("fetchImpl must be a function");

  const webhookSecret = createTelegramWebhookSecret(botToken);

  async function call(method, payload) {
    const url = TELEGRAM_API_BASE + "/bot" + botToken + "/" + method;
    const options = {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    };
    let response;
    let lastNetworkError;
    // Render can restart overlapping instances during deploys. Retry transient
    // fetch failures so a brief Telegram/network interruption does not leave
    // bot commands or the webhook partially configured.
    // Configuration calls are idempotent; sendMessage is not. Retrying a message
    // after a lost response can create duplicate Telegram messages.
    const maxAttempts = method === "sendMessage" ? 1 : 3;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      try {
        response = await fetchImpl(url, {
          ...options,
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
        });
        lastNetworkError = null;
        break;
      } catch (error) {
        lastNetworkError = error;
        if (attempt + 1 < maxAttempts) {
          await new Promise(resolve => setTimeout(resolve, 200 * (attempt + 1)));
        }
      }
    }
    if (!response) {
      throw new Error("Telegram Bot API network request failed: " + method, { cause: lastNetworkError });
    }
    let result;
    try {
      result = await response.json();
    } catch {
      throw new Error("Telegram Bot API returned an invalid response");
    }
    if (!response.ok || result?.ok !== true) {
      throw new Error("Telegram Bot API request failed: " + method);
    }
    return result.result;
  }

  async function configure({ webhookUrl }) {
    const validWebhookUrl = validHttpsUrl(webhookUrl);
    if (!validWebhookUrl) throw new TypeError("A valid HTTPS webhook URL is required");
    await call("setWebhook", {
      url: validWebhookUrl + "/telegram/webhook",
      secret_token: webhookSecret,
      allowed_updates: ["message"],
      drop_pending_updates: false
    });
    await Promise.all([
      call("setMyCommands", { commands: BOT_COMMANDS }),
      call("setChatMenuButton", {
        menu_button: {
          type: "web_app",
          text: "Играть",
          web_app: { url: appUrl }
        }
      }),
      call("setMyDescription", {
        description: "TYCOON EMPIRE — построй свою бизнес-империю. Развивай компании, выполняй задания и соревнуйся в рейтингах."
      }),
      call("setMyShortDescription", {
        short_description: "Построй свою бизнес-империю."
      })
    ]);
    return { configured: true };
  }

  async function handleUpdate(update) {
    if (!update || typeof update !== "object" || Array.isArray(update)) return { handled: false };
    const message = update.message;
    const chatId = message?.chat?.id;
    const command = commandFromText(message?.text);
    if (!validTelegramChatId(chatId) || !command) {
      return { handled: false };
    }

    let text;
    if (command === "about") {
      text = "TYCOON EMPIRE — Telegram-игра в жанре idle tycoon. Создавай и развивай бизнес, открывай улучшения и поднимайся в рейтингах.";
    } else if (command === "help") {
      text = "Как начать:\n1. Нажми «Открыть TYCOON EMPIRE».\n2. Развивай свой бизнес и покупай улучшения.\n3. Следи за заданиями и рейтингом внутри игры.\n\nКоманды: /start — запуск, /game — открыть игру, /about — о проекте.";
    } else {
      // When a user has not started the bot yet, Telegram first delivers
      // /start <payload>. Preserve that signed payload through the bot's
      // Web App button; otherwise the referral is lost at the Start screen.
      const startParam = command === "start" ? startPayloadFromText(message?.text) : null;
      const startMessage = createTelegramStartMessage(appUrl, startParam);
      text = startMessage.text;
      await call("sendMessage", {
        chat_id: chatId,
        text,
        reply_markup: startMessage.reply_markup,
        disable_web_page_preview: true
      });
      return startParam ? { handled: true, command, referral: true } : { handled: true, command };
    }

    await call("sendMessage", { chat_id: chatId, text, disable_web_page_preview: true });
    return { handled: true, command };
  }

  return Object.freeze({ configure, handleUpdate, webhookSecret });
}
