export async function shareReferralLink({
  referralLink,
  shareText = "",
  telegram,
  clipboard,
  notify = () => {}
} = {}) {
  let link;
  try {
    link = new URL(referralLink);
  } catch {
    return { method: "invalid" };
  }
  if (link.protocol !== "https:" || link.hostname !== "t.me") {
    return { method: "invalid" };
  }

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
