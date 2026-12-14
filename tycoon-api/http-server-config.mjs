export const DEFAULT_HTTP_SERVER_LIMITS = Object.freeze({
  headersTimeout: 10_000,
  requestTimeout: 20_000,
  keepAliveTimeout: 5_000,
  maxRequestsPerSocket: 100,
  maxHeadersCount: 100
});

function positiveInteger(value, name) {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new TypeError(name + " must be a positive safe integer");
  }
}

export function configureHttpServer(server, overrides = {}) {
  if (!server || typeof server !== "object") {
    throw new TypeError("server must be an HTTP server instance");
  }
  if (!overrides || typeof overrides !== "object" || Array.isArray(overrides)) {
    throw new TypeError("overrides must be an object");
  }

  const limits = { ...DEFAULT_HTTP_SERVER_LIMITS, ...overrides };
  for (const [name, value] of Object.entries(limits)) positiveInteger(value, name);

  // Node requires headers to arrive before the full request timeout expires.
  if (limits.headersTimeout >= limits.requestTimeout) {
    throw new RangeError("headersTimeout must be shorter than requestTimeout");
  }

  server.headersTimeout = limits.headersTimeout;
  server.requestTimeout = limits.requestTimeout;
  server.keepAliveTimeout = limits.keepAliveTimeout;
  server.maxRequestsPerSocket = limits.maxRequestsPerSocket;
  server.maxHeadersCount = limits.maxHeadersCount;
  return server;
}
