export const API_SECURITY_HEADERS = Object.freeze({
  "Cache-Control": "no-store",
  "Pragma": "no-cache",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "Strict-Transport-Security": "max-age=31536000",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  "X-Permitted-Cross-Domain-Policies": "none",
  "X-DNS-Prefetch-Control": "off"
});

export function applyApiSecurityHeaders(response) {
  if (!response || typeof response.setHeader !== "function") {
    throw new TypeError("response must support setHeader()");
  }
  for (const [name, value] of Object.entries(API_SECURITY_HEADERS)) {
    response.setHeader(name, value);
  }
}

export function sendApiPreflightResponse(response) {
  if (!response || typeof response.setHeader !== "function" ||
      typeof response.writeHead !== "function" || typeof response.end !== "function") {
    throw new TypeError("response must support setHeader(), writeHead() and end()");
  }
  applyApiSecurityHeaders(response);
  response.writeHead(204);
  response.end();
}
