# TYCOON EMPIRE — Development Status

Last audited: 2026-12-21 (UTC)
Repository: `amirochkapanda-commits/neon-rush`
Working branch: `tycoon-empire`
Last audited commit: `e1d5dcb420ecca7415a42401f8c8bf0f13e08459`

## Infrastructure verified

- Render frontend static site: `tycoon-empire`
  - URL: https://tycoon-empire-p0us.onrender.com
  - Branch: `tycoon-empire`
  - Publish directory: `tycoon-empire`
  - Auto-deploy on commit: enabled
- Render API web service: `tycoon-empire-api`
  - URL: https://tycoon-empire-api.onrender.com
  - Branch: `tycoon-empire`
  - Start command: `cd tycoon-api && npm start`
  - Auto-deploy on commit: enabled
- Both services are in Frankfurt and were confirmed `live` on commit `e1d5dcb`.
- API startup logs on 2026-12-20 reported `database ready`, server listening on port 10000, and Telegram bot commands/webhook configured.
- Do not infer end-to-end Telegram user flow from startup logs alone.

## CI and deploy verification

- GitHub Actions workflow: `.github/workflows/tycoon-api-tests.yml`.
- Run #588 for commit `e1d5dcb`: completed successfully (2026-12-20).
- Latest Render API deploy: `dep-dck4euu7bikc73fo0tdg`, status `live`.
- Latest Render frontend deploy: `dep-dck4euu7bikc73fo0thg`, status `live`.
- API startup log confirmed database initialization and bot webhook setup.
- A direct live browser verification of gameplay was not completed in this audit.

## Existing implementation confirmed

### Frontend
- Main application: `tycoon-empire/index.html`.
- Frontend modules include save storage/recovery, daily rules, achievements, passive accrual, tap rules, business synergies/doctrines, production chains, resource economy/market, Telegram links, and a revision-aware server game client.
- Local save remains a device-side mirror/guest fallback. In Telegram mode the client opens a server session and adopts the server state when the save can be reconciled safely.
- If a progressed local save conflicts with a pristine server account, the client preserves the local save and exposes an explicit one-time import flow; it does not silently overwrite either copy.
- Imported legacy saves are marked leaderboard-ineligible because the old client-side balance cannot be independently verified.
- Frontend currently contains additional systems (research, resources, doctrines, production chains and market) that may be more complex than the agreed simple Clicker + Tycoon direction. Audit before removing or hiding anything.

### API
- API entry point: `tycoon-api/server.mjs`.
- PostgreSQL schema and migrations: `tycoon-api/schema.sql`.
- Server-side authenticated session, snapshots, game actions, referral token/config/statistics, and weekly/all-time leaderboard endpoints exist.
- Game actions are server-authoritative for Telegram sessions and use per-player transactions, row locks, revisions, idempotency receipts, and database-backed rate limits.
- Server game action types currently include tap, buy, upgrade, choose doctrine, research, resource trade, daily claim, quest claim, and achievement claim.
- Offline accrual is capped at five hours by server game logic.
- Telegram initData verification and signed referral start parameters are implemented.
- Referral attribution is one-time and ignores invalid/self referrals; latest commit added tests for these cases.
- Save migration is one-time and transactional; legacy client balances are not converted into leaderboard TP.

## Product requirements that remain authoritative

- Preserve the existing GitHub + Render project and its public URLs.
- Keep the player experience simple, quick, and uncluttered (roughly 2–5 minute sessions).
- Two separate balances only: spendable gameplay currency and non-spendable Listing Points.
- Main clickable visual: a high-quality factory, not the former person image.
- Five main tabs: Mine, Business, Tasks, Friends, Leaders.
- Modern Light design with restrained green accents and a distinct TYCOON EMPIRE factory identity.
- English and Russian at launch; architecture should allow more locales.
- Offline income maximum: five hours.
- Energy plus server-side anti-abuse protections; avoid false positives and automatic bans based only on fast normal taps.
- No paid boosts, Telegram Stars, forced ads, or Listing Points for watching ads.
- Optional rewarded ads may grant only small gameplay bonuses if a real provider is integrated.
- No game notifications from the bot; announcements are handled by the owner's Telegram channel.
- Do not promise guaranteed financial value, income, token price, or listing rewards for Listing Points.

## Next priorities

1. Continue auditing actual gameplay integration, especially every frontend action path against the server action contract.
2. Test first-time Telegram session creation, returning sessions, referral attribution, and the one-time local-save migration without risking existing local data.
3. Verify that every gameplay mutation in Telegram mode goes through the server and that no client-only fallback can silently award competitive progress.
4. Review save-conflict UX: preserve local data, explain the one-time import and leaderboard eligibility clearly, and never overwrite a non-pristine server save.
5. Simplify the player-facing experience toward the agreed five-tab Clicker + Tycoon product; treat existing research/resource/doctrine systems as candidates for reduction only after mapping dependencies.
6. Plan the factory-first art direction and redesign in small, testable stages without degrading working gameplay.
7. Add or improve tests for every identified gap; run the existing GitHub Actions workflow and verify both Render deploys after code changes.

## Safety and change-control rules

- Never write secrets, tokens, passwords, database URLs, or private user data into this file, logs, commits, or responses.
- Do not rotate credentials or change paid Render/database plans without the owner's explicit approval.
- Before schema changes, preserve compatibility and define a rollback/recovery path.
- Do not claim a test, deployment, or live behavior was verified unless the relevant check actually ran and passed.
- Update this document after each substantial implementation cycle with the latest commit, test run, deployment state, and remaining work.
