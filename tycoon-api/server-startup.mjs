export function startApiListener({
  server,
  port,
  initialize = null,
  onListening = () => {},
  onInitializationError = () => {}
}) {
  if (!server || typeof server.listen !== "function") {
    throw new TypeError("server must expose listen()");
  }
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new TypeError("port must be a valid TCP port");
  }
  if (typeof onListening !== "function" || typeof onInitializationError !== "function") {
    throw new TypeError("startup callbacks must be functions");
  }

  server.listen(port, "0.0.0.0", () => {
    onListening();
    if (typeof initialize === "function") {
      Promise.resolve()
        .then(initialize)
        .catch(onInitializationError);
    }
  });
  return server;
}
