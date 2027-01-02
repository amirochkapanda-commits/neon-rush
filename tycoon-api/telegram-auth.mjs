import { createHmac, timingSafeEqual } from "node:crypto";

export class TelegramAuthError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "TelegramAuthError";
    this.code = code;
    this.status = 401;
  }
}

// Telegram's data-check string uses ordinal key ordering. Do not use
// localeCompare here: locale collation can differ from the byte/code-unit
// ordering used by Telegram and make valid signatures locale-dependent.
function compareTelegramKeys(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}

function safeTelegramName(value, fallback = "") {
  if (typeof value !== "string") return fallback;
  return value
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 64) || fallback;
}

function safeTelegramUsername(value) {
  return typeof value === "string" && /^[A-Za-z0-9_]{5,32}$/.test(value)
    ? value
    : null;
}

export function verifyTelegramInitData(initData, botToken, now = Date.now(), maxAgeSeconds = 86400) {
  // Reject invalid internal clock/config inputs instead of allowing NaN comparisons
  // to bypass the freshness window.
  if (!Number.isSafeInteger(now) || now < 0) {
    throw new TypeError("now must be a non-negative safe integer timestamp in milliseconds");
  }
  if (!Number.isSafeInteger(maxAgeSeconds) || maxAgeSeconds < 0) {
    throw new TypeError("maxAgeSeconds must be a non-negative safe integer");
  }
  if (typeof initData !== "string" || initData.length < 20 || initData.length > 8192) {
    throw new TelegramAuthError("INVALID_INIT_DATA", "Telegram authentication data is missing or invalid.");
  }
  if (typeof botToken !== "string" || botToken.length < 20) {
    throw new TelegramAuthError("AUTH_NOT_CONFIGURED", "Telegram authentication is not configured.");
  }

  const values = new Map();
  for (const [key, value] of new URLSearchParams(initData).entries()) {
    if (values.has(key)) throw new TelegramAuthError("DUPLICATE_FIELD", "Telegram authentication data contains duplicate fields.");
    values.set(key, value);
  }

  const receivedHash = values.get("hash");
  if (typeof receivedHash !== "string" || !/^[a-f0-9]{64}$/i.test(receivedHash)) {
    throw new TelegramAuthError("INVALID_HASH", "Telegram authentication hash is invalid.");
  }

  const authDateText = values.get("auth_date");
  const authDate = typeof authDateText === "string" && /^[1-9][0-9]*$/.test(authDateText)
    ? Number(authDateText)
    : Number.NaN;
  const nowSeconds = Math.floor(now / 1000);
  if (!Number.isSafeInteger(authDate) || authDate <= 0 || authDate > nowSeconds + 60 || nowSeconds - authDate > maxAgeSeconds) {
    throw new TelegramAuthError("AUTH_EXPIRED", "Telegram authentication data has expired. Reopen the game from Telegram.");
  }

  const dataCheckString = [...values.entries()]
    .filter(([key]) => key !== "hash")
    .sort(([a], [b]) => compareTelegramKeys(a, b))
    .map(([key, value]) => key + "=" + value)
    .join("\n");

  const secretKey = createHmac("sha256", "WebAppData").update(botToken).digest();
  const expectedHash = createHmac("sha256", secretKey).update(dataCheckString).digest();
  const actualHash = Buffer.from(receivedHash, "hex");

  if (actualHash.length !== expectedHash.length || !timingSafeEqual(actualHash, expectedHash)) {
    throw new TelegramAuthError("SIGNATURE_MISMATCH", "Telegram authentication signature could not be verified.");
  }

  let user;
  try {
    user = JSON.parse(values.get("user") || "null");
  } catch {
    throw new TelegramAuthError("INVALID_USER", "Telegram user information is invalid.");
  }
  if (!user || typeof user !== "object" || Array.isArray(user) ||
      !Number.isSafeInteger(user.id) || user.id <= 0) {
    throw new TelegramAuthError("INVALID_USER", "Telegram user ID is invalid.");
  }

  return {
    id: String(user.id),
    firstName: safeTelegramName(user.first_name, "Предприниматель"),
    username: safeTelegramUsername(user.username),
    referralParamProvided: typeof values.get("start_param") === "string" && values.get("start_param").length > 0,
    referralStartParam: values.get("start_param") || null,
    // start_param is authenticated as Telegram launch data, but its contents are user-controlled.
    // Only the resolver may attribute a referrer after validating the server-issued HMAC.
    referrerId: null
  };
}
