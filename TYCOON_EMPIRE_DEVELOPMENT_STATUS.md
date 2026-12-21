# TYCOON EMPIRE — Development Status

Last updated: 2026-12-21 (UTC)
Latest verified code commit: `36ebc9a3b05e0d479b944593e8a8646eb36bf981`
Repository: `amirochkapanda-commits/neon-rush`
Working branch: `tycoon-empire`

## Current release baseline

- Previous verified baseline: `e1d5dcb420ecca7415a42401f8c8bf0f13e08459`.
- GitHub Actions run `50681866470` for that baseline completed successfully.
- Render frontend and API were both LIVE on that baseline before the current referral milestone change.
- Current code includes referral and daily-reward improvements. Referral milestone commits are:
  - `8b7ab76408f7534fc6fdc31632e86ccef4198407` — backend milestone.
  - `77e80d4a2c35060ddf8e3a72ca141c4c15cbcde0` — progression tests.
  - `447a000a0ffa64bdf1e05560fe0356fa25055cd4` — frontend milestone and fallback states.
- Final code CI run `50748413498` for commit `447a000a0ffa64bdf1e05560fe0356fa25055cd4` completed successfully; syntax, API tests, server-client tests, save recovery, shared rules, resource and frontend regression steps all passed. An earlier intermediate run failed before the test/UI commits had all landed; the final integrated run passed.
- Render auto-deploy is enabled on commit for both services. Both services were rechecked LIVE on documentation commit `cdf14dc7cdf94744613d373b026be92b3212913f`.
- API deploy: `dep-dckd0ave40os73f6ogp0`, status `live`.
- Frontend deploy: `dep-dckd0ass728c73cojrs0`, status `live`.
- API startup logs after deployment reported PostgreSQL ready, server listening, and Telegram bot commands/webhook configured. Direct browser verification of `/health/ready` and the rendered app was not available in this tool session.

## Infrastructure

- Web / Telegram Mini App: https://tycoon-empire-p0us.onrender.com
- API: https://tycoon-empire-api.onrender.com
- Existing GitHub → Render pipeline and PostgreSQL on Render are retained.
- No new services, paid plans, database resets, IP allowlist changes, or secret rotations were performed in this work cycle.
- Never store credentials, tokens, passwords, database URLs, or private player data in this document.

## Existing implementation confirmed in source

### Frontend
- Main application: `tycoon-empire/index.html`.
- Modules include achievements, daily rules, passive accrual, tap rules, save storage, server game client, Telegram referral links, business synergies/doctrines, production chains, resource economy, and resource market.
- Telegram mode uses an authenticated server session and revision-aware serialized actions.
- Local save remains a device-side mirror/guest fallback. Conflicting progressed local saves are not silently merged into a different server save.
- Technical backup/import controls are placed in collapsed secondary profile settings; local-save migration is hidden from the normal player interface.
- Legacy imported saves are marked leaderboard-ineligible because the client-originated balance cannot be independently verified.
- Source currently includes additional research, resource-market, doctrine, and production-chain mechanics; audit their player-facing complexity before removing or hiding anything.

### Backend
- API entry point: `tycoon-api/server.mjs`.
- Game rules: `tycoon-api/game.mjs`.
- Database schema: `tycoon-api/schema.sql`.
- Server-side authenticated session, read-only snapshot, game actions, referral config/token/statistics, and weekly/all-time leaderboard endpoints exist.
- Game actions use PostgreSQL transactions, per-player row locks, monotonic revisions, idempotency receipts, and database-backed rate limits.
- Telegram initData is verified server-side; referral start parameters are HMAC-signed and checked against the authenticated player.
- Referral attribution is one-time, rejects self-referrals, and ignores invalid or duplicate attribution.
- Offline income is capped at five hours; the snapshot projection test verifies the cap and read-only behavior.
- Imported legacy saves are excluded from competitive leaderboard scoring.
- Telegram bot webhook and command setup are implemented; startup logs alone do not prove a real Telegram user's end-to-end journey.

## Changes in the current work cycle

- Added the missing referral milestone at exactly two valid referrals: `logistics_center` / “Логистический центр”.
- Implemented a repeating seven-day coin reward cycle (75, 100, 125, 150, 175, 200, 200), plus a 250-coin bonus on day 14 and a 700-coin bonus on day 30. The same shared rule is used by the API and frontend.
- Updated the daily reward screen copy to explain the seven-day cycle and 14-/30-day bonuses.
- Backend referral reward catalog now exposes the five requested thresholds: 1, 2, 3, 5, and 10.
- Updated the referral screen and both fallback displays to show the same five milestones.
- Updated referral progression tests to check exact unlock counts at 0, 1, 2, 3, 5, and 10 referrals.
- This change currently adds a milestone to the referral catalog/display. The actual special enterprises are **not yet integrated into the income-producing business catalog and economy**; do not claim that their income bonus is already active.

## Gaps confirmed by source inspection

1. **Energy:** persisted game state and server action rules do not yet include a server-authoritative energy meter or regeneration. Implement as a backward-compatible versioned state change, then wire UI and local/guest fallback. Do not rely on client timestamps.
2. **Referral business economics:** milestone metadata/UI exists, but special referral businesses and their faster payback are not yet integrated into actual income and purchase calculations.
3. **Listing Points ledger:** weekly scoring tables exist, but a complete append-only player-visible Listing Points transaction history/balance ledger was not confirmed in the inspected schema. Audit existing scoring before adding one.
4. **Daily rewards:** seven-day cycle and day-14/day-30 coin milestones are implemented and covered by tests. Review the reward amounts against the wider economy before increasing them.
5. **Factory art:** repository assets include the founder and beaver images; a dedicated central factory asset and progressive visual states were not confirmed.
6. **Localization:** substantial Russian copy is hard-coded in the main interface; full English/Russian language switching is not implemented end-to-end.
7. **Real-device QA:** automated tests do not establish end-to-end behavior in Telegram WebView on physical iOS and Android devices.
8. **Referral E2E:** automated signed-link tests cover the bot → Mini App → authenticated attribution chain; real two-account Telegram attribution has not been independently verified.
9. **Simplicity:** current source includes resources, resource trading, research, doctrines, and production chains. Map dependencies and simplify player-facing flow carefully without deleting useful working data or logic.

## Product rules to preserve

- Keep the existing project, public URLs, PostgreSQL, and GitHub → Render deployment path.
- Keep the player experience simple and quick, around 2–5 minutes per session.
- Exactly two balance concepts: spendable gameplay currency and non-spendable Listing Points.
- Main visual identity should be factory-first; five main tabs: Mine, Business, Tasks, Friends, Leaders.
- Modern Light design, restrained green accent, polished original TYCOON EMPIRE visual identity.
- English and Russian at launch; allow additional locales later.
- Offline income maximum remains five hours.
- Add server-side energy and anti-abuse protections without false-positive bans for ordinary fast tapping or unstable networks.
- No paid boosts, Telegram Stars, forced ads, or Listing Points for ad views.
- Rewarded ads, if later integrated, may grant only small gameplay currency bonuses and must use a real provider.
- No game notifications from the bot; owner publishes announcements in the official Telegram channel.
- Never promise guaranteed financial value, income, token price, or listing rewards for Listing Points.

## Next priorities

1. Verify the Render deployments triggered by this documentation-only commit.
2. Implement server-authoritative energy with a backward-compatible persisted-state version, deterministic regeneration, anti-replay behavior, and mobile UI feedback.
3. Integrate the five referral businesses into actual purchase/income rules, with modest bounded bonuses and economy tests.
4. Audit Listing Points scoring and implement an append-only ledger/history only after reconciling weekly/all-time behavior.
5. Continue factory-first art direction, localization, and Telegram WebView QA after core mechanics are stable.

## Change-control and data safety

- Never commit secrets, Telegram tokens, database URLs, environment-variable values, or player-identifying data.
- Never reset, overwrite, or migrate player saves without an explicit safe migration path and verified rollback/recovery.
- Do not change Render plans, add paid services, or alter database access rules without approval.
- Keep schema changes backward-compatible and test existing-row migration behavior.
- Do not claim tests, deployments, or live behavior were verified unless the corresponding checks actually passed.
- Update this document after substantial work with the latest commit, CI run, deploy status, and remaining gaps.
