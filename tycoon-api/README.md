# TYCOON EMPIRE API — prototype

A separate Node.js API foundation for moving game state and economic decisions off the browser.

## Status

The API is deployed as a separate Render web service. It also registers the Telegram webhook, bot commands and the «Играть» chat-menu button at startup when the bot token and Render public URL are available. The bot answers /start, /game, /help and /about; /start and /game include a direct Mini App launch button. The frontend contains the authenticated Telegram Web App client. The API remains intentionally safe to run without credentials:
- GET /health/live reports that the process is running.
- GET /health/ready reports whether PostgreSQL and Telegram authentication are configured.
- Game endpoints return a controlled service-unavailable response until both are configured.
- If a configured database is temporarily unreachable, readiness checks retry schema initialization after a short cooldown; a transient startup outage no longer requires a manual service restart.

The browser preview can still run locally, but server-authoritative sessions require a real Telegram launch with valid signed initData. A complete real-account Telegram end-to-end test is still required before public launch.

## Security model

- Every session/action request is authenticated against Telegram Web App initData using the bot token on the server.
- Duplicate query fields, expired authentication data and invalid signatures are rejected.
- The API accepts only named game actions with a strict per-action field allowlist and validated identifier shape. Unknown fields, malformed IDs and unknown action types are rejected before offline accrual or any state mutation. It never accepts a client-submitted balance, income, business count or arbitrary game-state update.
- Achievement criteria, reward values and the player-level formula live in shared modules used by both the browser and API. UTC date boundaries, daily streak calculations, daily reward amounts and the current-day portion of offline accrual are also shared with the browser. Achievement payouts are recalculated on the server and each reward can be claimed only once per player. The catalog includes first-business, first-upgrade, first-research and seven-day streak milestones.
- Action requests are authenticated and then fully validated (idempotency key, expected revision, bounded JSON body and strict action allowlist) before the database-backed rate limiter is touched. Malformed authenticated requests therefore do not consume database limiter slots. - Each player update is performed inside a PostgreSQL transaction with a row lock. Database connections have bounded connection, statement, query, lock-wait and idle-transaction timeouts, preventing slow queries or abandoned transactions from occupying the small connection pool indefinitely.
- Game actions require an `Idempotency-Key` header; the response and state update are committed atomically, so retries with the same key and payload return the original result instead of awarding/spending twice. Reusing a key for a different payload returns HTTP 409. A replay returns the latest player state, not an outdated snapshot. Receipts are retained for up to 24 hours and capped at the 1,000 most recent keys per player; after a receipt expires or is pruned, the same key can execute again. Existing databases from an earlier receipt format are upgraded in place; old receipts get a sentinel fingerprint and reject replay rather than risk applying an action twice.
- The 160ms tap cooldown is defined once in a shared module and enforced identically by the local client and API; the server additionally enforces fixed-window request limits per Telegram player (30 session requests/minute and 360 action requests/minute).
- Session and action rate limits use an atomic PostgreSQL upsert keyed by Telegram player, limiter scope and a database-clock-aligned window. The limits are shared across API instances and survive process restarts. Each request prunes up to 500 expired buckets globally using SKIP LOCKED, so inactive players do not leave unbounded stale rows and concurrent API instances do not block on the same cleanup batch. If the database cannot enforce a limit, the request fails closed.
- TP leaderboard points are server-awarded inside the same transaction as a successful, idempotent game action. Weekly caps: 40 activity TP, 25 empire TP, 20 strategy TP and 15 milestone/event TP (100 total). Taps contribute 0.05 TP each; daily claims 3; quests 2; business purchases 2; upgrades 3; research 5; doctrine choice 10; resource trades 0.5; achievement claims 5. Caps prevent unlimited tapping or repeated low-value actions from dominating. No ordinary ◈ currency is awarded by either leaderboard.
- Weekly tables are split into Rookie (account younger than 14 days at week start), Rising (14–59 days) and Veteran (60+ days). Account age is evaluated at Monday 00:00 UTC and remains fixed for that weekly board. All-time ranking sums earned weekly TP across all seasons. Weekly periods use UTC Monday boundaries; the endpoint returns up to 50 entries plus the authenticated player's own rank. Only first names are exposed; Telegram IDs and usernames are not returned.
- GET /api/v1/leaderboard?period=weekly|all-time requires Telegram auth and an existing player session. This endpoint and score ledger are implemented but cannot be used by the public game until a PostgreSQL database and Telegram bot token are configured and the frontend is connected to the API. TP is a non-spendable ranking metric, not a token, price, exchange listing promise or guaranteed prize.
- The bot token and database URL must be stored as server-side environment variables, never in the frontend.

## Endpoints

### Telegram bot\n\nThe API automatically calls Telegram Bot API methods `setWebhook`, `setMyCommands`, `setChatMenuButton`, `setMyDescription` and `setMyShortDescription` at startup. The webhook URL is derived from Render's `RENDER_EXTERNAL_URL`; the webhook secret is derived with SHA-256 from the server-only bot token and checked with a constant-time comparison. No webhook secret or bot token is exposed to the browser. The Mini App URL is configured with `TELEGRAM_WEB_APP_URL` (defaults to the current production frontend URL). The webhook accepts only Telegram message updates and responds to `/start`, `/game`, `/help` and `/about`.\n\n### GET /health/live
Process liveness.

### GET /health/ready
Readiness indicator. Returns HTTP 503 until DATABASE_URL, a reachable database, and TELEGRAM_BOT_TOKEN are configured.

### GET /api/v1/referrals
Header: `Authorization: tma <Telegram.WebApp.initData>`

Returns the authenticated player's verified referral count and the four exclusive object milestones (1, 3, 5 and 10 referrals). Referral attribution is read only from Telegram-signed `start_param=ref_<telegram_user_id>` data and is recorded once, when a new player row is first created. Self-referrals, malformed IDs, unknown inviters and repeat attributions are ignored.

### GET /api/v1/leaderboard?period=weekly|all-time
Header: Authorization: tma <Telegram.WebApp.initData>

Returns the top 50 entries and the authenticated player's own rank. Weekly rankings are league-separated; all-time ranking sums all weekly TP totals. No currency payout is attached.

### POST /api/v1/session
Header: Authorization: tma <Telegram.WebApp.initData>

Verifies Telegram identity, creates a player record if needed, accrues capped offline income, and returns the canonical server state.

### POST /api/v1/action
Headers:
- `Authorization: tma <Telegram.WebApp.initData>`
- `Idempotency-Key: <unique-client-generated-id>`; reuse exactly the same key only when retrying the same action.

JSON body examples:
- {"type":"tap"}
- {"type":"buy","id":"kiosk"}
- {"type":"upgrade","id":"kiosk"}
- {"type":"research","id":"marketing"}
- {"type":"claim_daily"}
- {"type":"claim_quest","id":"tap10"}
- {"type":"claim_achievement","id":"first"}

The API does not expose a generic state-write endpoint. Player rows store a versioned save envelope (`schemaVersion` + validated state) and a monotonic `revision`. Existing unversioned rows are migrated transactionally on their next successful session/action write. Unknown future versions are rejected without overwriting player progress. Session responses return the current revision; action requests must send it in `X-Game-Revision`. A stale revision is rejected with HTTP 409 before applying the action. Idempotent retries are resolved before revision comparison, so a retry after a successful-but-unacknowledged commit does not execute twice.

## Configuration

Copy .env.example and set:
- TELEGRAM_BOT_TOKEN: token created by the project owner in BotFather. Keep it secret.\n- TELEGRAM_BOT_USERNAME: public bot username (without @), used to build personal invite links.\n- TELEGRAM_APP_SHORT_NAME: optional public Mini App short name configured in BotFather; omit only when the bot opens its main Mini App directly.\n- TELEGRAM_WEB_APP_URL: public HTTPS URL of the deployed Mini App; defaults to the current production frontend URL.
- DATABASE_URL: connection string for a persistent PostgreSQL database.
- PG_SSL=true only when required by the database provider and its TLS certificate setup.
- ALLOWED_ORIGINS: exact frontend origins, comma-separated. The production default contains only the deployed game origin; add `http://localhost:5173` explicitly only in a local development environment.

Referral endpoints require the same configured `DATABASE_URL` and `TELEGRAM_BOT_TOKEN` as the game API. The frontend referral share flow reads the public bot username and Mini App short name from `/api/v1/referral-config`; never place the bot token in frontend code.

Never commit real secrets to GitHub. Do not use a temporary/expiring database for real player progress.

## Run

    npm install
    npm test
    npm start

The service binds to 0.0.0.0:$PORT.

## Deploy on Render

- Runtime: Node
- Build command: cd tycoon-api && npm install --omit=dev
- Start command: cd tycoon-api && npm start
- Branch: tycoon-empire
- Plan: Free is suitable only for preview/testing (cold starts and monthly limits). It is not a production availability promise.

After deployment, set the required environment variables in the Render Dashboard. No bot token or database credentials are included in this repository.

## Tests

npm test covers:
- business purchases/upgrades and insufficient-funds behavior;
- versioned save envelopes, legacy-row migration, state sanitization and fail-closed handling of unknown future versions;
- server-calculated research bonuses and offline cap;
- shared client/server tap cooldown boundaries, daily bonus streak, business-upgrade and corporate-research daily quests with one-time claims;
- Telegram initData signature, expiry, duplicate fields and tampering.
- Idempotency key validation, stable action fingerprints and rejection of malformed keys;
- revision header parsing, monotonic player revisions, stale-write rejection and retry ordering;
- leaderboard query validation: default weekly period, supported values, and rejection of duplicate or unknown period parameters as client errors;
- Strict JSON request parsing: content type, declared and streamed body size, UTF-8 validity, empty bodies and malformed JSON.
- HTTP connection hardening: 10-second header timeout, 20-second full-request timeout, 5-second keep-alive timeout, 100 requests per socket and a 100-header cap.
- Regression checks for fresh database setup and safe upgrade of existing receipt tables.
- Database initialization retry behavior, concurrent startup checks and recovery after a connection error.
- Server-side achievement eligibility, one-time reward claims, unknown IDs, level-curve parity, UTC midnight streak boundaries, current-day-only offline quest progress across midnight and legacy-save migration.

These tests do not replace production security review, real Telegram testing, DB migration/recovery testing, load testing or mobile QA.
