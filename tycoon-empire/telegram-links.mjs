const MAX_POSTGRES_BIGINT = 9223372036854775807n;

export function buildTelegramReferralLink({ botUsername, appShortName = null, playerId } = {}) {
  const username = String(botUsername ?? "").trim().replace(/^@/, "");
  const id = String(playerId ?? "").trim();
  if (!/^[A-Za-z0-9_]{5,32}$/.test(username)) return null;
  if (!/^[1-9][0-9]{0,18}$/.test(id)) return null;

  try {
    if (BigInt(id) > MAX_POSTGRES_BIGINT) return null;
  } catch {
    return null;
  }

  let shortName = null;
  if (appShortName != null && String(appShortName).trim() !== "") {
    shortName = String(appShortName).trim();
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(shortName)) return null;
  }

  const base = shortName
    ? `https://t.me/${username}/${shortName}`
    : `https://t.me/${username}`;
  return `${base}?startapp=ref_${id}`;
}
