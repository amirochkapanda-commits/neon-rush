const MAX_POSTGRES_BIGINT = 9223372036854775807n;

export function buildTelegramReferralLink({ botUsername, appShortName = null, startParam } = {}) {
  const username = String(botUsername ?? "").trim().replace(/^@/, "");
  if (!/^[A-Za-z0-9_]{5,32}$/.test(username)) return null;
  if (typeof startParam !== "string" || startParam.length > 64) return null;
  const match = /^ref_([1-9][0-9]{0,18})_([A-Za-z0-9_-]{32})$/.exec(startParam);
  if (!match) return null;
  try {
    if (BigInt(match[1]) > MAX_POSTGRES_BIGINT) return null;
  } catch {
    return null;
  }

  let shortName = null;
  if (appShortName != null && String(appShortName).trim() !== "") {
    shortName = String(appShortName).trim();
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(shortName)) return null;
  }

  // Named Mini Apps can receive startapp directly. Without a configured
  // short name, use the bot's /start payload so the bot can relay it into
  // the Web App button after a new user presses Telegram's Start button.
  return shortName
    ? `https://t.me/${username}/${shortName}?startapp=${startParam}`
    : `https://t.me/${username}?start=${startParam}`;
}


function validLaunchParam(value) {
  return typeof value === "string" &&
    value.length <= 64 &&
    /^[A-Za-z0-9_-]{1,64}$/.test(value);
}

/**
 * Read Telegram's referral/start payload from either a bot-relayed Web App URL
 * or Telegram's native start_param. The API still verifies the HMAC signature.
 */
export function readTelegramStartParam({ search = "", initDataStartParam = "" } = {}) {
  let params;
  try {
    params = new URLSearchParams(typeof search === "string" ? search : "");
  } catch {
    params = new URLSearchParams();
  }
  const candidates = [
    params.get("tgWebAppStartParam"),
    params.get("startapp"),
    params.get("start"),
    initDataStartParam
  ];
  return candidates.find(validLaunchParam) || "";
}
