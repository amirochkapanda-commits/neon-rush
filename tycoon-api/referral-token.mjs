import { createHmac, timingSafeEqual } from "node:crypto";

const MAX_POSTGRES_BIGINT = 9223372036854775807n;
const SIGNATURE_BYTES = 24;
const SIGNATURE_LENGTH = 32;

function validTelegramId(value) {
  if (typeof value !== "string" || !/^[1-9][0-9]{0,18}$/.test(value)) return false;
  try { return BigInt(value) <= MAX_POSTGRES_BIGINT; } catch { return false; }
}

function signingKey(botToken) {
  if (typeof botToken !== "string" || botToken.length < 20) {
    throw new TypeError("A valid Telegram bot token is required");
  }
  return createHmac("sha256", "TYCOON_EMPIRE_REFERRAL_V1")
    .update(botToken)
    .digest();
}

function signatureFor(id, botToken) {
  return createHmac("sha256", signingKey(botToken))
    .update("ref:" + id)
    .digest()
    .subarray(0, SIGNATURE_BYTES)
    .toString("base64url");
}

export function createSignedReferralStartParam(referrerId, botToken) {
  const id = String(referrerId ?? "");
  if (!validTelegramId(id)) throw new TypeError("A valid Telegram user ID is required");
  return "ref_" + id + "_" + signatureFor(id, botToken);
}

export function resolveReferralIdentity(identity, headerParam, botToken) {
  const headerProvided = typeof headerParam === "string" && headerParam.length > 0;
  const headerReferrer = verifySignedReferralStartParam(headerParam, botToken, identity?.id ?? null);
  const initDataReferrer = verifySignedReferralStartParam(
    identity?.referralStartParam,
    botToken,
    identity?.id ?? null
  );
  // Keep the older numeric start_param format working for already-issued
  // Telegram links. New links must pass the server-issued HMAC token check.
  const legacyInitDataReferrer = typeof identity?.referrerId === "string"
    ? identity.referrerId
    : null;

  // Telegram initData is the primary source. The forwarded header is only a
  // compatibility fallback and cannot override a valid signed initData token.
  return {
    referralParamProvided: identity?.referralParamProvided === true || headerProvided,
    referrerId: initDataReferrer || legacyInitDataReferrer || headerReferrer || null
  };
}

export function verifySignedReferralStartParam(value, botToken, playerId = null) {
  if (typeof value !== "string" || value.length > 64) return null;
  const match = /^ref_([1-9][0-9]{0,18})_([A-Za-z0-9_-]{32})$/.exec(value);
  if (!match || !validTelegramId(match[1])) return null;
  const id = match[1];
  if (playerId !== null && id === String(playerId)) return null;
  try {
    const received = Buffer.from(match[2], "base64url");
    const expected = Buffer.from(signatureFor(id, botToken), "base64url");
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) return null;
    return id;
  } catch {
    return null;
  }
}
