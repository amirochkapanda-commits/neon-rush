export const REFERRAL_REWARDS = Object.freeze([
  { required: 1, id: "partner_pavilion", name: "Партнёрский павильон" },
  { required: 3, id: "commerce_tower", name: "Башня партнёров" },
  { required: 5, id: "global_hub", name: "Международный хаб" },
  { required: 10, id: "empire_headquarters", name: "Штаб-квартира империи" }
]);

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
  const safeCount = Number.isSafeInteger(count) ? Math.max(0, count) : 0;
  return {
    count: safeCount,
    rewards: REFERRAL_REWARDS.map(reward => ({
      ...reward,
      unlocked: safeCount >= reward.required
    }))
  };
}
