# TYCOON EMPIRE API

Node.js 22 API for authenticated Telegram Mini App sessions and server-authoritative gameplay.

## Current deployment and status

The API runs as the tycoon-empire-api Render web service. It connects the Telegram bot webhook to the Mini App and PostgreSQL. The bot supports /start, /game, /help and /about; /start and /game return an inline button that opens the Mini App.

Health endpoints:
- GET /health/live returns HTTP 200 while the API process is serving requests. This is the appropriate Render service health-check path.
- GET /health/ready returns HTTP 200 only when PostgreSQL is reachable and Telegram authentication is configured; otherwise it returns HTTP 503.

A local browser preview is not a production Telegram session. Server-authoritative gameplay requires valid Telegram Web App initData, the server bot token and PostgreSQL. Automated tests cover the application logic, but a real-account Telegram end-to-end check remains a launch requirement.

## Security and state integrity

- Every game session and action verifies Telegram Web App initData on the server. Duplicate fields, invalid signatures, malformed users, future timestamps outside the clock-skew allowance and authentication data older than 24 hours are rejected.
- The API accepts only named game actions with a strict per-action field allowlist. It never accepts a client-submitted balance, income, business count or arbitrary game-state write.
- Player changes run in PostgreSQL transactions and lock the player's row. A monotonic save revision prevents stale clients from overwriting newer state.
- Every action requires an Idempotency-Key and the current X-Game-Revision. A retry with the same key and payload replays the original result without applying the action twice; reusing the key with a different payload returns HTTP 409. Receipt cleanup is batched: expired receipts (older than 24 hours) and receipts outside the latest 1,000 per player are removed during periodic pruning. Once a receipt has been removed, its key is no longer protected.
- Save states use a versioned envelope. Older supported saves are migrated transactionally; a save from a newer unsupported schema is rejected without overwriting progress. Local-save import is a one-time migration and is not imported as a ranked leaderboard history.
- Database connections have a bounded pool (maximum five) and connection, query, statement, lock-wait and idle-transaction timeouts. Database-backed limits fail closed if the database cannot enforce them.
- API responses set no-store and baseline security headers. CORS is restricted to the configured origins in ALLOWED_ORIGINS.

## Gameplay rules enforced by the API

- Offline earnings are capped at 5 hours per offline accrual interval. This is not a five-hour calendar-day cap: a player who returns and starts additional sessions can accrue again after leaving.
- Taps are intentionally exempt from the API's per-action request throttle. The server-side energy reserve is the gameplay limiter; the current tap rules do not impose a 160 ms cooldown.
- Other game actions are limited to 360 requests per player per minute. Session creation is limited to 30 requests per minute. Snapshot, referral, leaderboard and Listing Points endpoints have their own route-specific limits.
- Energy is server-owned: capacity is 500, base regeneration is 0.5 per second, Power research adds 0.1 per second per level, and regeneration pauses around tapping.
- Daily boundaries and streaks use UTC. Offline earnings credited to the daily earned-coins objective count only for the current UTC day, while the full eligible offline amount is credited to the balance.

## Referrals

Referral links carry a server-issued HMAC-signed start parameter in the form ref_<telegram_user_id>_<signature>. A plain numeric ID is not a valid referral token. The frontend can create a token through GET /api/v1/referral-token; the public referral configuration is available through GET /api/v1/referral-config.

A referral is recorded only when all of the following are true:
- the token's HMAC is valid and it does not refer to the invited player;
- the inviter already has a player row;
- the invited Telegram account creates its first server-side player row;
- that account has not already been attributed to another inviter.

The bot's /start <signed-payload> flow forwards the token into the Mini App launch button when a named Mini App short name is not configured. The user must open the game through the referral launch flow; the permanent bot menu button does not carry an individual referral token.

The five referral-business unlock thresholds are 1, 2, 3, 5 and 10 valid referrals. Attribution is one-time per invited account.

## Listing Points and leaderboards

Listing Points (TP) are a separate, non-spendable ranking metric. They are not ordinary game currency, cannot be purchased or earned from ads, and do not imply a token, exchange listing, cash-out or guaranteed reward.

TP is credited by the server in the same transaction as the successful game action. Weekly category caps are 40 activity, 25 empire, 20 strategy and 15 events points (100 total). Weekly boards use Rookie, Rising and Veteran leagues based on account age at Monday 00:00 UTC. Weekly periods also use UTC Monday boundaries. The leaderboard returns up to 50 entries and the authenticated player's own rank; public entries expose first names, not Telegram IDs or usernames.

The frontend is already wired to the authenticated leaderboard and Listing Points endpoints. These endpoints require a real Telegram session and a configured database; a local browser preview cannot exercise them as a production player.

## Endpoints

All endpoints below are served by this API. Unless stated otherwise, game endpoints require an Authorization header containing tma followed by Telegram.WebApp.initData.

| Method and path | Purpose |
|---|---|
| GET /health/live | Process liveness |
| GET /health/ready | Database and Telegram-auth readiness |
| GET /api/v1/referral-config | Public bot username and Mini App short name |
| GET /api/v1/referral-token | Create the current player's signed invite token |
| GET /api/v1/referrals | Verified referral count and unlock progress |
| GET /api/v1/leaderboard?period=weekly or all-time | Weekly or all-time ranking |
| GET /api/v1/listing-points | Player's TP balance and recent ledger entries |
| GET /api/v1/snapshot | Canonical game snapshot |
| POST /api/v1/session | Create/load player and accrue offline earnings |
| POST /api/v1/action | Apply one validated, idempotent game action |
| POST /api/v1/migrate-local-save | One-time validated migration of a local save |
| POST /telegram/webhook | Telegram bot webhook (Telegram secret header required) |

Example action bodies:

    {"type":"tap"}
    {"type":"buy","id":"kiosk"}
    {"type":"upgrade","id":"kiosk"}
    {"type":"research","id":"marketing"}
    {"type":"claim_daily"}
    {"type":"claim_quest","id":"tap10"}
    {"type":"claim_achievement","id":"first"}

Action requests also include Idempotency-Key and X-Game-Revision headers. The API validates the action and its fields before any player-state mutation.

## Configuration

Set these variables in the Render Dashboard (never in frontend code):

- TELEGRAM_BOT_TOKEN: secret token from BotFather.
- TELEGRAM_BOT_USERNAME: public bot username, without @.
- TELEGRAM_APP_SHORT_NAME: optional Mini App short name configured in BotFather. Leave unset when using the bot's main Mini App launch flow.
- TELEGRAM_WEB_APP_URL: public HTTPS URL of the Mini App.
- DATABASE_URL: persistent PostgreSQL connection string.
- PG_SSL=true: enable certificate-validated TLS only when required by the database provider.
- ALLOWED_ORIGINS: comma-separated exact frontend origins.

The current Render API service uses Node 22, npm install --omit=dev, npm start and the Free plan. Free-plan cold starts and usage limits are not a production availability guarantee. Configure the Render service health-check path as /health/live.

## Run locally

    npm install
    npm test
    npm start

The service binds to 0.0.0.0:$PORT.

## Tests and operational checks

npm test runs the API's Node test suite, including game rules, save-version compatibility, Telegram authentication, referral-link attribution, idempotency, revisions, rate limits, database readiness, HTTP hardening, leaderboard logic and documentation-contract checks.

Automated tests do not replace:
- a real Telegram test using two previously unused accounts for referral attribution;
- production database migration and backup/restore verification;
- mobile WebView testing on real iOS and Android devices;
- performance and load testing under representative traffic.

Never commit bot tokens, database URLs, webhook secrets or other credentials to GitHub.
