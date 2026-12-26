const MAX_POSTGRES_BIGINT = 9223372036854775807n;

export function isValidTelegramReferralLink(value) {
  let link;
  try {
    link = new URL(value);
  } catch {
    return false;
  }
  if (link.protocol !== "https:" || link.hostname !== "t.me" ||
      link.username || link.password || link.port || link.hash) return false;

  const path = /^\/([A-Za-z0-9_]{5,32})(?:\/([A-Za-z0-9_-]{1,64}))?$/.exec(link.pathname);
  if (!path) return false;

  const entries = [...link.searchParams.entries()];
  const expectedKey = path[2] ? "startapp" : "start";
  if (entries.length !== 1 || entries[0][0] !== expectedKey) return false;

  const token = entries[0][1];
  const match = /^ref_([1-9][0-9]{0,18})_([A-Za-z0-9_-]{32})$/.exec(token);
  if (!match) return false;
  try { return BigInt(match[1]) <= MAX_POSTGRES_BIGINT; } catch { return false; }
}

export async function shareReferralLink({
  referralLink,
  shareText = "",
  telegram,
  clipboard,
  notify = () => {}
} = {}) {
  if (!isValidTelegramReferralLink(referralLink)) return { method: "invalid" };
  const link = new URL(referralLink);

  const shareUrl = "https://t.me/share/url?url=" +
    encodeURIComponent(link.toString()) + "&text=" + encodeURIComponent(String(shareText));

  if (typeof telegram?.openTelegramLink === "function") {
    try {
      await telegram.openTelegramLink(shareUrl);
      notify("linkShared");
      return { method: "telegram" };
    } catch {
      // Telegram's bridge can be unavailable in embedded or restricted contexts.
      // Fall through to clipboard rather than leaving the invite button inert.
    }
  }

  if (typeof clipboard?.writeText === "function") {
    try {
      await clipboard.writeText(link.toString());
      notify("linkCopied");
      return { method: "clipboard" };
    } catch {
      notify("copyFailed");
      return { method: "failed" };
    }
  }

  notify("shareTelegramRequired");
  return { method: "unavailable" };
}
