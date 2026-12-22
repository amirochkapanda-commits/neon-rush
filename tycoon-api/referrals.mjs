import { REFERRAL_BUSINESSES } from "../tycoon-empire/referral-businesses.mjs";

export const REFERRAL_REWARDS = Object.freeze(REFERRAL_BUSINESSES.map(({ referralRequired, id, name }) =>
  Object.freeze({ required: referralRequired, id, name })
));

const MAX_POSTGRES_BIGINT = 9223372036854775807n;

export function parseReferralStartParam(value, playerId = null) {
  if (typeof value !== "string" || value.length > 24) return null;
  const match = /^ref_([1-9][0-9]{0,18})$/.exec(value);
  if (!match) return null;
  let referrerId;
  try {
    const numericId = BigInt(match[1]);
    if (numericId > MAX_POSTGRES_BIGINT) return null;
    referrerId = numericId.toString();
  } catch {
    return null;
  }
  return playerId !== null && referrerId === String(playerId) ? null : referrerId;
}

export function referralProgress(count) {
  let exactCount = 0n;
  try {
    if (typeof count === "bigint") exactCount = count;
    else if (typeof count === "number" && Number.isSafeInteger(count)) exactCount = BigInt(count);
    else if (typeof count === "string" && /^[0-9]+$/.test(count)) exactCount = BigInt(count);
  } catch {
    exactCount = 0n;
  }
  if (exactCount < 0n) exactCount = 0n;
  const safeCount = Number(exactCount > BigInt(Number.MAX_SAFE_INTEGER)
    ? BigInt(Number.MAX_SAFE_INTEGER)
    : exactCount);
  return {
    count: safeCount,
    rewards: REFERRAL_REWARDS.map(reward => ({
      ...reward,
      unlocked: exactCount >= BigInt(reward.required)
    }))
  };
}


/**
 * Attribute a referral from Telegram's signed start_param the first time it
 * is observed for this player. The player row may already exist (for example,
 * when an account was created before referral links were tested); the unique
 * referred_user_id constraint still guarantees one inviter per account.
 */
export async function recordReferralForAuthenticatedPlayer(client, { playerId, referrerId, isNewPlayer = false } = {}) {
  // Referrals are acquisition credits, not retroactive rewards for existing accounts.
  // The caller derives this flag from INSERT ... ON CONFLICT DO NOTHING RETURNING.
  if (isNewPlayer !== true) return false;
  if (typeof playerId !== "string" || !/^[1-9][0-9]{0,18}$/.test(playerId)) {
    return false;
  }
  try {
    if (BigInt(playerId) > MAX_POSTGRES_BIGINT) return false;
  } catch {
    return false;
  }
  const verifiedReferrerId = parseReferralStartParam(
    typeof referrerId === "string" ? `ref_${referrerId}` : null,
    playerId
  );
  if (!verifiedReferrerId) return false;

  const result = await client.query(
    "INSERT INTO tycoon_referrals (referrer_user_id, referred_user_id) " +
    "SELECT $1, $2 WHERE EXISTS (SELECT 1 FROM tycoon_players WHERE telegram_user_id = $1) " +
    "ON CONFLICT (referred_user_id) DO NOTHING",
    [verifiedReferrerId, playerId]
  );
  return result.rowCount === 1;
}
