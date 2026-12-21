import { isOriginAllowed } from "./origin-policy.mjs";

export function applyCors(req, res, allowedOrigins) {
  const origin = req?.headers?.origin;
  if (!isOriginAllowed(origin, allowedOrigins)) return false;

  if (origin) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Authorization, Content-Type, Idempotency-Key, X-Game-Revision, X-Telegram-Start-Param"
  );
  res.setHeader("Access-Control-Expose-Headers", "Retry-After");
  res.setHeader("Access-Control-Max-Age", "600");
  return true;
}
