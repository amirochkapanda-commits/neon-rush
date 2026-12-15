export const DEFAULT_ALLOWED_ORIGINS = Object.freeze([
  "https://tycoon-empire-p0us.onrender.com"
]);

export function parseAllowedOrigins(configured, defaults = DEFAULT_ALLOWED_ORIGINS) {
  const source = typeof configured === "string" && configured.trim()
    ? configured
    : defaults.join(",");
  const entries = source.split(",").map(value => value.trim());
  if (entries.length === 0 || entries.some(value => value.length === 0)) {
    throw new TypeError("ALLOWED_ORIGINS must contain non-empty exact origins");
  }

  const origins = new Set();
  for (const entry of entries) {
    let parsed;
    try {
      parsed = new URL(entry);
    } catch {
      throw new TypeError("ALLOWED_ORIGINS contains an invalid origin");
    }
    if (!["http:", "https:"].includes(parsed.protocol) ||
        parsed.origin !== entry || parsed.username || parsed.password ||
        parsed.pathname !== "/" || parsed.search || parsed.hash) {
      throw new TypeError("ALLOWED_ORIGINS entries must be exact HTTP(S) origins without paths or credentials");
    }
    origins.add(parsed.origin);
  }
  return origins;
}

export function isOriginAllowed(origin, allowedOrigins) {
  if (origin === undefined || origin === null || origin === "") return true;
  return typeof origin === "string" && allowedOrigins instanceof Set && allowedOrigins.has(origin);
}
