const DEFAULT_API_BASE = "https://tycoon-empire-api.onrender.com";

export class ServerGameClientError extends Error {
  constructor(code, message, status = 0) {
    super(message);
    this.name = "ServerGameClientError";
    this.code = code;
    this.status = status;
  }
}

function isZeroMap(value) {
  return value == null || (
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.values(value).every(item => Number(item) === 0)
  );
}

export function isPristineGameState(state) {
  if (!state || typeof state !== "object" || Array.isArray(state)) return false;
  if (Number(state.coins) !== 100 || Number(state.lifetime) !== 0 ||
      Number(state.taps) !== 0 || Number(state.buys) !== 0 ||
      Number(state.streak) !== 0 || state.doctrine != null ||
      state.lastDailyClaim != null) return false;

  if (!isZeroMap(state.businesses) || !isZeroMap(state.upgrades) ||
      !isZeroMap(state.research) || !isZeroMap(state.resources)) return false;

  if (state.achievementClaims && Object.values(state.achievementClaims).some(value => value === true)) {
    return false;
  }

  const daily = state.daily && typeof state.daily === "object" ? state.daily : {};
  if (daily.claimed === true || Number(daily.taps) > 0 || Number(daily.buys) > 0 ||
      Number(daily.upgrades) > 0 || Number(daily.researches) > 0 || Number(daily.earned) > 0) {
    return false;
  }
  if (daily.quests && Object.values(daily.quests).some(value => value === true)) return false;
  return true;
}

function deepFreeze(value) {
  if (!value || typeof value !== "object") return value;
  // A shallow-frozen parent can still contain mutable descendants. Always walk
  // the complete object graph before returning the frozen root.
  for (const nested of Object.values(value)) deepFreeze(nested);
  return Object.freeze(value);
}

function statesMatch(left, right) {
  try {
    return JSON.stringify(left) === JSON.stringify(right);
  } catch {
    return false;
  }
}

function validNonNegativeNumericValue(value) {
  if (typeof value !== "number" && !(typeof value === "string" && value.trim() !== "")) return false;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0;
}

function safeDisplayName(value) {
  return String(value ?? "")
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 64) || "Предприниматель";
}

function nonNegativeFiniteNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : 0;
}

export function shouldAdoptServerState({
  localSaveExists = false,
  localState = null,
  serverState = null,
  localServerRevision = null,
  serverRevision = null
} = {}) {
  if (!serverState || typeof serverState !== "object" || Array.isArray(serverState)) return false;

  // New players and untouched local saves can safely adopt the authoritative server row.
  if (!localSaveExists || isPristineGameState(localState)) return true;

  // Older releases stored a server mirror locally without its revision. Exact equality
  // is safe to recognize as a mirror; a different progressed save is ambiguous.
  if (statesMatch(localState, serverState)) return true;

  // A strictly newer server revision is authoritative. If revisions are equal but
  // states differ, preserve the local save: it may contain progress written after
  // the last acknowledged server sync. Exact mirrors were accepted above.
  return Number.isSafeInteger(localServerRevision) && localServerRevision >= 0 &&
    Number.isSafeInteger(serverRevision) && serverRevision > localServerRevision;
}

function validSessionPayload(payload) {
  const state = payload?.state;
  return payload && typeof payload === "object" && !Array.isArray(payload) &&
    state && typeof state === "object" && !Array.isArray(state) &&
    typeof state.coins === "number" && Number.isFinite(state.coins) && state.coins >= 0 &&
    Number.isSafeInteger(payload.revision) && payload.revision >= 0;
}

export function createServerGameClient({
  apiBase = DEFAULT_API_BASE,
  getInitData,
  getStartParam = () => "",
  fetchImpl = globalThis.fetch?.bind(globalThis),
  createIdempotencyKey,
  cryptoImpl = globalThis.crypto,
  AbortControllerImpl = globalThis.AbortController,
  requestTimeoutMs = 15000
} = {}) {
  if (typeof getInitData !== "function") throw new TypeError("getInitData must be a function");
  if (typeof fetchImpl !== "function") throw new TypeError("fetchImpl must be a function");
  if (createIdempotencyKey !== undefined && typeof createIdempotencyKey !== "function") {
    throw new TypeError("createIdempotencyKey must be a function");
  }
  if (!Number.isSafeInteger(requestTimeoutMs) || requestTimeoutMs < 1 || requestTimeoutMs > 60000) {
    throw new TypeError("requestTimeoutMs must be an integer between 1 and 60000");
  }

  const base = String(apiBase).replace(/\/+$/, "");
  let revision = null;
  let state = null;
  let fallbackKeySequence = 0;

  function generateIdempotencyKey() {
    if (typeof cryptoImpl?.randomUUID === "function") return cryptoImpl.randomUUID();

    if (typeof cryptoImpl?.getRandomValues === "function") {
      const bytes = new Uint8Array(16);
      cryptoImpl.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }

    // Idempotency keys identify requests; Telegram initData remains the auth
    // boundary. This last-resort unique key keeps older WebViews functional.
    fallbackKeySequence += 1;
    return `te-${Date.now().toString(36)}-${fallbackKeySequence.toString(36)}-${Math.random().toString(36).slice(2, 14)}`;
  }

  async function request(path, { method = "GET", body, headers = {} } = {}) {
    const initData = getInitData();
    const startParam = getStartParam();
    if (typeof initData !== "string" || !initData.trim()) {
      throw new ServerGameClientError("AUTH_REQUIRED", "Telegram session data is unavailable.");
    }

    const controller = typeof AbortControllerImpl === "function" ? new AbortControllerImpl() : null;
    let timeoutId = null;
    try {
      // Enforce the deadline even in older WebViews without AbortController.
      // Abort is still used when available to stop the underlying fetch/body stream.
      const timeout = new Promise((_, reject) => {
        timeoutId = setTimeout(() => {
          reject(new ServerGameClientError("REQUEST_TIMEOUT", "The game server did not respond in time."));
          controller?.abort();
        }, requestTimeoutMs);
      });
      const operation = (async () => {
        let response;
        try {
          response = await fetchImpl(base + path, {
            method,
            headers: {
              Authorization: "tma " + initData,
              ...(typeof startParam === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(startParam)
                ? { "X-Telegram-Start-Param": startParam }
                : {}),
              ...(body === undefined ? {} : { "Content-Type": "application/json" }),
              ...headers
            },
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
            ...(controller ? { signal: controller.signal } : {}),
            cache: "no-store"
          });
        } catch (error) {
          if (controller?.signal.aborted || error?.name === "AbortError") {
            throw new ServerGameClientError("REQUEST_TIMEOUT", "The game server did not respond in time.");
          }
          throw new ServerGameClientError("NETWORK_ERROR", "Could not reach the game server.");
        }

        let payload;
        try {
          payload = await response.json();
        } catch (error) {
          if (controller?.signal.aborted || error?.name === "AbortError") {
            throw new ServerGameClientError("REQUEST_TIMEOUT", "The game server did not respond in time.");
          }
          throw new ServerGameClientError("INVALID_SERVER_RESPONSE", "The game server returned an invalid response.", response.status);
        }
        if (!response.ok) {
          throw new ServerGameClientError(
            typeof payload?.error === "string" ? payload.error : "SERVER_ERROR",
            typeof payload?.message === "string" ? payload.message : "The game server rejected the request.",
            response.status
          );
        }
        return payload;
      })();
      return await Promise.race([operation, timeout]);
    } finally {
      if (timeoutId !== null) clearTimeout(timeoutId);
    }
  }

  let actionQueue = Promise.resolve();

  async function performActionNow(action, { idempotencyKey } = {}) {
    if (!Number.isSafeInteger(revision) || revision < 0) {
      throw new ServerGameClientError("SESSION_REQUIRED", "Open a server session before sending game actions.");
    }
    if (!action || typeof action !== "object" || Array.isArray(action) || typeof action.type !== "string") {
      throw new ServerGameClientError("INVALID_ACTION", "A valid game action is required.");
    }
    const key = idempotencyKey ?? (createIdempotencyKey ? createIdempotencyKey() : generateIdempotencyKey());
    if (typeof key !== "string" || key.length < 16 || key.length > 128) {
      throw new ServerGameClientError("INVALID_IDEMPOTENCY_KEY", "A valid idempotency key is required.");
    }
    const sendAction = () => request("/api/v1/action", {
      method: "POST",
      body: action,
      headers: {
        "Idempotency-Key": key,
        "X-Game-Revision": String(revision)
      }
    });

    let payload;
    try {
      payload = await sendAction();
    } catch (error) {
      // A timeout or dropped connection can happen after PostgreSQL committed.
      // Refresh the authoritative revision, then retry once with the SAME key:
      // the server receipt replays a committed action or safely applies an
      // action that never reached the transaction.
      const recoverable = ["NETWORK_ERROR", "REQUEST_TIMEOUT", "INVALID_SERVER_RESPONSE", "REVISION_CONFLICT"].includes(error?.code);
      if (!recoverable) throw error;
      try {
        await refreshSnapshotNow();
      } catch {
        // The snapshot may fail while the original write is still committed.
        // Retrying the identical payload with the identical key is safe:
        // the receipt replays a commit, while revision checks reject stale new writes.
      }
      try {
        payload = await sendAction();
      } catch (retryError) {
        // The retry can also commit and then lose its response. Reconcile once
        // more, but never issue a third write or replace the original error.
        if (["NETWORK_ERROR", "REQUEST_TIMEOUT", "INVALID_SERVER_RESPONSE", "REVISION_CONFLICT"].includes(retryError?.code)) {
          try {
            await refreshSnapshotNow();
          } catch {
            // Keep the retry error; the next normal session recovery can retry.
          }
        }
        throw retryError;
      }
    }
    if (!validSessionPayload(payload) || payload.revision < revision ||
        (payload.revision === revision && payload.replayed !== true && !statesMatch(payload.state, state))) {
      // A revision identifies one immutable state. A same-revision response
      // with different contents is inconsistent just like a stale response.
      // Reconcile from PostgreSQL before surfacing the invalid response.
      const invalidResponse = new ServerGameClientError(
        "INVALID_ACTION_RESPONSE",
        "The game server action response is incomplete or stale."
      );
      try {
        await refreshSnapshotNow();
      } catch {
        // Preserve the original response error; the caller can retry/reopen
        // the session through the existing recovery path.
      }
      throw invalidResponse;
    }
    state = deepFreeze(payload.state);
    revision = payload.revision;
    return Object.freeze({
      state,
      revision,
      result: payload.result ?? null,
      replayed: payload.replayed === true,
      idempotencyKey: key
    });
  }

  async function openSessionNow() {
    const payload = await request("/api/v1/session", { method: "POST", body: {} });
    if (!validSessionPayload(payload)) {
      throw new ServerGameClientError("INVALID_SESSION", "The game server session is incomplete.");
    }
    // Reopening a session must never roll the client back behind a revision
    // already observed from an action or snapshot in this page lifetime.
    if (Number.isSafeInteger(revision) && revision >= 0 && payload.revision < revision) {
      throw new ServerGameClientError("STALE_SESSION", "The game server returned an older session snapshot.");
    }
    // Read-only session snapshots can include newer passive/offline accrual
    // without advancing the persisted game revision. The server is authoritative,
    // so accept a valid same-revision projection while still rejecting rollbacks.
    state = deepFreeze(payload.state);
    revision = payload.revision;
    return Object.freeze({ state, revision, offlineEarned: nonNegativeFiniteNumber(payload.offlineEarned), player: payload.player ?? null });
  }

  async function refreshSnapshotNow() {
    if (!Number.isSafeInteger(revision) || revision < 0) {
      throw new ServerGameClientError("SESSION_REQUIRED", "Open a server session before refreshing the game snapshot.");
    }
    const payload = await request("/api/v1/snapshot");
    if (!validSessionPayload(payload)) {
      throw new ServerGameClientError("INVALID_SNAPSHOT", "The game server snapshot is incomplete.");
    }
    if (payload.revision < revision) {
      throw new ServerGameClientError("STALE_SNAPSHOT", "The game server returned an older snapshot.");
    }
    state = deepFreeze(payload.state);
    revision = payload.revision;
    return Object.freeze({
      state,
      revision,
      offlineEarned: nonNegativeFiniteNumber(payload.offlineEarned),
      serverTime: typeof payload.serverTime === "string" ? payload.serverTime : null
    });
  }

  return Object.freeze({
    openSession() {
      // Session refreshes share the same queue as actions, so they cannot reset
      // the revision while a previously queued action is still in flight.
      const pending = actionQueue.then(openSessionNow);
      actionQueue = pending.catch(() => {});
      return pending;
    },

    migrateLocalSave(backup) {
      const pending = actionQueue.then(async () => {
        if (!Number.isSafeInteger(revision) || revision < 0) {
          throw new ServerGameClientError("SESSION_REQUIRED", "Open a server session before migrating a local save.");
        }
        const payload = await request("/api/v1/migrate-local-save", { method: "POST", body: backup });
        if (!validSessionPayload(payload) || payload.revision < revision ||
            (payload.revision === revision && !statesMatch(payload.state, state)) ||
            typeof payload.alreadyImported !== "boolean" || payload.leaderboardTpImported !== false || payload.leaderboardEligible !== false) {
          throw new ServerGameClientError("INVALID_MIGRATION_RESPONSE", "The save migration response is incomplete.");
        }
        state = deepFreeze(payload.state);
        revision = payload.revision;
        return Object.freeze({
          state,
          revision,
          alreadyImported: payload.alreadyImported,
          leaderboardTpImported: false,
          leaderboardEligible: false
        });
      });
      actionQueue = pending.catch(() => {});
      return pending;
    },

    performAction(action, options = {}) {
      // Capture the JSON payload at call time. Actions can wait behind another
      // request in the queue; retaining the caller's mutable object would let
      // later UI changes silently rewrite an already-enqueued purchase or tap.
      let queuedAction;
      try {
        const serialized = JSON.stringify(action);
        if (serialized === undefined) throw new TypeError("Action is not JSON serializable.");
        queuedAction = JSON.parse(serialized);
      } catch {
        return Promise.reject(new ServerGameClientError(
          "INVALID_ACTION",
          "A valid JSON game action is required."
        ));
      }
      const queuedOptions = { idempotencyKey: options?.idempotencyKey };
      // Serialize writes so rapid taps never race with the same server revision.
      const pending = actionQueue.then(() => performActionNow(queuedAction, queuedOptions));
      actionQueue = pending.catch(() => {});
      return pending;
    },

    refreshSnapshot() {
      // Read-only snapshots share the queue, so their responses cannot overwrite
      // the local state from an action that completed after the snapshot was sent.
      const pending = actionQueue.then(refreshSnapshotNow);
      actionQueue = pending.catch(() => {});
      return pending;
    },

    async getLeaderboard(period = "weekly") {
      if (!["weekly", "all-time"].includes(period)) {
        throw new ServerGameClientError("INVALID_LEADERBOARD_PERIOD", "A valid leaderboard period is required.");
      }
      const payload = await request("/api/v1/leaderboard?period=" + encodeURIComponent(period));
      if (!payload || payload.period !== period || typeof payload.eligible !== "boolean" || !Array.isArray(payload.entries) ||
          !(payload.playerRank === null || (Number.isSafeInteger(payload.playerRank) && payload.playerRank > 0)) ||
          !validNonNegativeNumericValue(payload.playerTp)) {
        throw new ServerGameClientError("INVALID_LEADERBOARD_RESPONSE", "The leaderboard response is incomplete.");
      }
      const playerTp = Number(payload.playerTp);
      if (!payload.eligible && (payload.entries.length !== 0 || payload.playerRank !== null || playerTp !== 0)) {
        throw new ServerGameClientError("INVALID_LEADERBOARD_RESPONSE", "An ineligible leaderboard response contains ranking data.");
      }
      if (payload.playerRank === null && playerTp !== 0) {
        throw new ServerGameClientError("INVALID_LEADERBOARD_RESPONSE", "The player score has no corresponding rank.");
      }
      let previousRank = 0;
      let previousTp = Number.POSITIVE_INFINITY;
      const entries = payload.entries.map(entry => {
        if (!entry || !Number.isSafeInteger(entry.rank) || entry.rank <= previousRank ||
            typeof entry.name !== "string" || !validNonNegativeNumericValue(entry.tp) ||
            Number(entry.tp) > previousTp) {
          throw new ServerGameClientError("INVALID_LEADERBOARD_RESPONSE", "The leaderboard contains an invalid or unsorted entry.");
        }
        previousRank = entry.rank;
        previousTp = Number(entry.tp);
        return Object.freeze({
          rank: entry.rank,
          name: safeDisplayName(entry.name),
          tp: previousTp
        });
      });
      if (payload.playerRank !== null) {
        const ownEntry = entries.find(entry => entry.rank === payload.playerRank);
        if (!ownEntry || ownEntry.tp !== playerTp) {
          throw new ServerGameClientError("INVALID_LEADERBOARD_RESPONSE", "The player ranking does not match the leaderboard entries.");
        }
      }
      return Object.freeze({
        period,
        eligible: payload.eligible,
        weekStart: typeof payload.weekStart === "string" ? payload.weekStart : null,
        league: typeof payload.league === "string" ? payload.league : null,
        entries: Object.freeze(entries),
        playerRank: payload.playerRank,
        playerTp
      });
    },

    getSnapshot() {
      return revision === null ? null : Object.freeze({ state, revision });
    }
  });
}
