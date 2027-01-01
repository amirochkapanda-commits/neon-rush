import test from "node:test";
import assert from "node:assert/strict";
import { configureHttpServer, DEFAULT_HTTP_SERVER_LIMITS } from "../http-server-config.mjs";

function fakeServer() {
  return {
    headersTimeout: 0,
    requestTimeout: 0,
    keepAliveTimeout: 0,
    maxRequestsPerSocket: 0,
    maxHeadersCount: 0
  };
}

test("applies safe HTTP request and keep-alive limits", () => {
  const server = fakeServer();
  assert.equal(configureHttpServer(server), server);
  assert.deepEqual({
    headersTimeout: server.headersTimeout,
    requestTimeout: server.requestTimeout,
    keepAliveTimeout: server.keepAliveTimeout,
    maxRequestsPerSocket: server.maxRequestsPerSocket,
    maxHeadersCount: server.maxHeadersCount
  }, DEFAULT_HTTP_SERVER_LIMITS);
});

test("supports validated per-server overrides", () => {
  const server = fakeServer();
  configureHttpServer(server, {
    headersTimeout: 2_000,
    requestTimeout: 8_000,
    keepAliveTimeout: 1_000,
    maxRequestsPerSocket: 20,
    maxHeadersCount: 40
  });
  assert.equal(server.headersTimeout, 2_000);
  assert.equal(server.requestTimeout, 8_000);
  assert.equal(server.maxRequestsPerSocket, 20);
  assert.equal(server.maxHeadersCount, 40);
});

test("rejects missing servers, malformed options and unsafe limits", () => {
  assert.throws(() => configureHttpServer(null), TypeError);
  assert.throws(() => configureHttpServer(fakeServer(), []), TypeError);
  for (const [name, value] of [
    ["headersTimeout", 0],
    ["requestTimeout", -1],
    ["keepAliveTimeout", 1.5],
    ["maxRequestsPerSocket", Number.MAX_SAFE_INTEGER + 1],
    ["maxHeadersCount", NaN]
  ]) {
    assert.throws(() => configureHttpServer(fakeServer(), { [name]: value }), TypeError);
  }
  assert.throws(
    () => configureHttpServer(fakeServer(), { headersTimeout: 10_000, requestTimeout: 10_000 }),
    RangeError
  );
});
