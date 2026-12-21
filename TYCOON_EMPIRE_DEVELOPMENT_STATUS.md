# TYCOON EMPIRE — Development Status

Last updated: 2026-12-21 (UTC)

## Continuation cycle — profile navigation accessibility (2026-12-21)

- Audited the five primary tabs and the separate Profile shortcut. The five nav buttons already update `aria-current="page"`, but opening Profile left the header shortcut without a current-page state.
- Updated the Profile shortcut to receive `aria-current="page"` only while the Profile screen is active, and clear it when navigating elsewhere (including Telegram BackButton history navigation).
- Added a visible selected treatment for the current Profile shortcut in the Modern Light stylesheet and bumped its cache version to `0.1.3`.
- Added an automated regression test and wired it into the existing GitHub Actions workflow.
- No game mechanics, player saves, PostgreSQL schema/data, Listing Points, auth, secrets, environment variables, Render settings, or paid infrastructure were changed.
- CI and Render verification for this cycle are pending; do not treat the feature as released until both existing services deploy the tested commit.
- Physical iOS/Android Telegram WebView verification and direct public HTTP inspection remain outstanding.


## Final verification — Telegram BackButton release

- Latest application-code commit: `74d7fbc25b0f7417e259bb907bd17fec6bb665b7`.
- GitHub Actions run `50815672019`: success. API tests `196/196`; tab-history behavior tests `6/6`; frontend regression tests `89/89`; all other syntax, gameplay, save, resource, and Modern Light stages passed.
- Render frontend `dep-dckiuj7f3r2c739rd0c0` and API `dep-dckiuj7f3r2c739rd07g` are both `live` on the same application commit.
- Navigation feature: Telegram BackButton is hidden on Mine; it appears on secondary screens; tapping it traverses the actual previous-tab history and returns to Mine when no earlier view remains. Browsers and older Telegram clients safely retain the existing in-app navigation.
- Direct access to the public frontend and API health endpoints was attempted but remained unavailable through the current inspection environment. No live HTTP health response, visual screenshot, or physical-device behavior is claimed.
- No changes to player progress, PostgreSQL schema/data, in-game currency, Listing Points, auth, secrets, or Render service settings.


## Telegram tab-history regression expectation correction — 2026-12-21

- The first CI run for Telegram BackButton integration passed syntax, API tests, the existing frontend suite, and the navigation-history tests except one assertion in the new reset test.
- The failed assertion incorrectly expected `canGoBack=false` after resetting to a secondary screen. The helper correctly allows returning to the home tab even when its historical stack is empty; corrected the test to assert this fallback and then verify that resetting to Mine hides back navigation.
- No production code change was required by this test result. Both Render services already deployed the navigation source to `live`; the next commit only updates the test and project status.
- Corrected CI run `50815672019` completed successfully: API 196/196, the new tab-history suite 6/6, frontend regressions 89/89, and all other workflow stages passed.


## Telegram BackButton test assertion correction — 2026-12-21

- Reviewed the generated frontend integration regression assertion before CI completion and removed unnecessary regular-expression escaping by using direct source-string assertions. This prevents a false failure in the test itself.
- Production navigation code and the independent tab-history behavior tests are unchanged.
- The previous commit's CI and API deploy are still being checked; this correction triggers a fresh CI and Render auto-deploy.


## Continuation cycle — Telegram BackButton navigation (2026-12-21)

- Confirmed the previous localization coverage guard passes in GitHub Actions run `50812188574` and both existing Render services are `live` on commit `785f04aec7d52d52a9f18f101ba66b3748f49aef`.
- Audited Telegram Mini App navigation and found that the five internal screens had no Telegram `BackButton` integration.
- Added a small bounded tab-history module that records internal navigation, safely ignores unknown/duplicate transitions, restores the previous screen, and falls back to Mine. History is capped at 24 entries.
- Connected Telegram's optional `BackButton.show()`, `hide()`, and `onClick()` APIs to the navigation history. The button remains hidden on Mine and is shown on secondary screens; unsupported Telegram clients and ordinary browsers retain the existing in-app navigation without errors.
- Added isolated behavior tests for the history module and frontend integration regression assertions. Added syntax checks and the new test file to the existing GitHub Actions workflow.
- No gameplay calculations, player data, PostgreSQL schema, Listing Points, economy, auth, secrets, environment variables, Render configuration, or paid infrastructure were changed.
- GitHub Actions run `50815672019` completed successfully. The new tab-history tests passed 6/6; frontend regressions passed 89/89; API tests passed 196/196; all other CI stages also passed.
- Both Render services deployed application commit `74d7fbc25b0f7417e259bb907bd17fec6bb665b7` and reached `live`: frontend `dep-dckiuj7f3r2c739rd0c0`, API `dep-dckiuj7f3r2c739rd07g`.
- Public URL inspection remains unavailable in the current browser environment, so direct health HTTP responses and rendered visual QA are not claimed. Physical Telegram iOS/Android testing remains outstanding.

### Next priorities

1. Complete physical Telegram WebView checks on iOS and Android.
2. Verify the back-navigation behavior with several actual screens inside Telegram.
3. Continue the staged UI/accessibility audit without changing the existing game economy or player saves.


## Localization coverage guard correction — 2026-12-21

- The first CI run for the new HTML-to-dictionary coverage guard correctly failed because the test's key-extraction regular expression was over-escaped; 195 of 196 API tests passed and the new test was the sole failure.
- Corrected the regular expression to recognize dictionary keys at the start of lines. This is a test-only correction; no production localization text or gameplay behavior changed.
- The previous deployment for the guard commit had frontend `live`; the API deploy was still progressing when checked. Recheck both services and the replacement CI run before reporting completion.



## Continuation cycle — localization coverage guard (2026-12-21)

- Rechecked the actual branch head `22ac44fcb9a0e8a35663c692869c0d2a01f0de8b`, current Render service configuration, and latest deployment records before editing.
- Audited every `data-i18n`, `data-i18n-aria-label`, and `data-i18n-title` key in the shipped HTML against the RU and EN dictionaries: 148 distinct HTML references; 448 dictionary keys per locale; no missing referenced keys or RU/EN key mismatch.
- Added a permanent regression test to `tycoon-api/test/i18n.test.mjs` that extracts all localization keys referenced by the shipped HTML and asserts each exists in both language dictionaries. This prevents a future UI edit from silently falling back to Russian/key names in English.
- The existing localization baseline commit `fddf5ee8689fe53087dd0d937a0c024a2494fdb7` passed GitHub Actions run `50811350027` (TYCOON API CI). The new guard has not yet run; its result must be confirmed by the new workflow run before considering this cycle's test complete.
- Before this edit, both existing Render services had deployed branch HEAD `22ac44fcb9a0e8a35663c692869c0d2a01f0de8b` and reached `live`; no gameplay code, player saves, database schema, game balance, secrets, environment variables, Render settings, or paid infrastructure were changed.
- No browser screenshot or physical Telegram WebView QA is claimed. Public URL inspection remains unavailable in this environment.

### Next priorities

1. Confirm the new localization coverage regression test passes in GitHub Actions.
2. Continue the Modern Light component-state audit with contrast and responsive checks.
3. Complete physical Telegram WebView QA and real two-account referral attribution verification when device/account access is available.


## Continuation cycle — staged Modern Light foundation

- Rechecked the actual working branch `tycoon-empire` and continued from the current branch head; no parallel project or infrastructure was created.
- Added `tycoon-empire/modern-light.css` as a separately versioned stylesheet (`?v=0.1.0`) and linked it from the existing Mini App. The new layer uses a light neutral base, green primary action color, dark readable text, light surfaces, clearer focus rings, and reduced-motion handling.
- Applied scoped visual overrides to the existing Mine, Business, Tasks, Friends, Leaders, and Profile surfaces. Preserved the existing gameplay DOM, factory tap target, economy calculations, save format, API contracts, player data, and backend.
- Updated the browser theme-color and Telegram header color to the light shell.
- Added `tycoon-empire/test/modern-light.test.mjs` to cover stylesheet loading, palette tokens, five-tab coverage, focus states, narrow-screen rules, and reduced-motion handling. Wired it into the existing CI workflow.
- Updated the existing shell theme regression assertions to expect the new light system color. CI initially caught stale dark-theme expectations and a selector coverage mismatch; both were corrected before the successful run.
- GitHub application commit: `6f36c8666ebaf222982665ae9d45499aaaeda01a`. Follow-up status documentation is recorded in the next commit.
- GitHub Actions run 729 (`50792878394`) completed successfully. JavaScript syntax, all API tests, shared gameplay rules, frontend regressions, and the new Modern Light checks passed.
- Both existing Render services deployed application commit `6f36c8666ebaf222982665ae9d45499aaaeda01a` and reached `live`: frontend `dep-dckh12e7bikc7385vf2g`, API `dep-dckh12e7bikc7385veug`.
- Direct public URL inspection remained unavailable from the current browser/network environment. Therefore no visual screenshot review, real HTTP CSS response check, or physical iOS/Android Telegram WebView QA is claimed.
- No database schema, player save, game balance, secrets, environment variables, Render service configuration, paid plan, or infrastructure setting was changed.

### Next priorities

1. Obtain real browser/device visual review of the Modern Light pass and refine contrast, spacing, and secondary-screen details based on rendered results.
2. Continue the light-theme audit for remaining nested components and interactive states, with regression checks before each change.
3. Keep the existing server-authoritative gameplay and player data unchanged while completing real Telegram WebView QA and referral E2E verification.

---


Last updated: 2026-12-21 (UTC)

## Continuation cycle — CORS preflight response path hardening

- Continued from the live API response-security hardening. Kept the existing GitHub branch, Render services, PostgreSQL, plans, environment variables, secrets, and player data unchanged.
- Added `sendApiPreflightResponse` to `tycoon-api/response-security.mjs`. It validates the response interface, applies the full shared API security-header policy, then sends HTTP 204 and ends the response.
- Updated `tycoon-api/server.mjs` so successful CORS `OPTIONS` requests use this shared helper rather than maintaining a separate inline response path.
- Expanded `tycoon-api/test/response-security.test.mjs` with assertions for the full header set, 204 status, response termination, and invalid response objects.
- Code commits: `28dc7d57d429ee0770fe2bc30a8f3b44e52679ad` (helper), `612bc68422596ffa1c816b57b42dbc37309bf392` (API route), and `1621696d8b562c37a8b2a102932dddb9b94353fb` (tests).
- Automated tests have not yet been observed for this latest change; do not treat the new assertions as passing until a workflow or executable test run confirms them.
- Both existing services auto-deployed the latest branch HEAD `32788da044e19b9dc3b0d379906d502748b278cb` and reached `live`: frontend `dep-dckgoa5hr0bc7381t20g`, API `dep-dckgo6n8etvc739sd7og`. API startup logs confirm PostgreSQL ready, listener active on port 10000, and Telegram bot commands/webhook configured.
- GitHub workflow lookup returned no runs for the latest commit, so the new Node tests have not been executed in this cycle. Render's successful build/deploy is not a substitute for running the test suite.
- Direct HTTP verification of `/health/live` and an actual CORS `OPTIONS` request could not be completed: the public API URL was inaccessible from the available browser inspection tool. Physical Telegram WebView QA remains outstanding.
- Next: establish a repeatable executable test/CI path for this branch and verify the live preflight response with an HTTP client; then continue the staged Modern Light implementation with meaningful visual regression coverage.

---

Last updated: 2026-12-21 (UTC)

## Continuation cycle — API response security hardening

- Rechecked the existing Render services and confirmed both are still attached to branch `tycoon-empire` with automatic deploy on commit. No service, database, plan, environment variable, secret, or player data was changed.
- Extended API response security headers with a restrictive `Permissions-Policy` (camera, microphone, geolocation, payment, USB disabled), `X-Permitted-Cross-Domain-Policies: none`, and `X-DNS-Prefetch-Control: off`.
- Corrected the CORS preflight path so successful `OPTIONS` responses receive the same API security headers as JSON responses. Previously the preflight branch returned 204 before the shared header helper ran.
- Extended `tycoon-api/test/response-security.test.mjs` to assert the new headers.
- Application changes are committed on `tycoon-empire`; latest application commit: `f2eefdea5db03ed1cdd8f0a400894a28f0a87031`.
- Render frontend deploy for the application commit: `dep-dckge9mo40vs738dkqgg` — LIVE.
- Render API deploy for the application commit: `dep-dckge9lt4t2c73949g7g` — LIVE. Startup logs confirm PostgreSQL ready, API listening on port 10000, and Telegram bot commands/webhook configured.
- The connected GitHub workflow/status lookup returned no workflow runs or commit statuses for this commit; the API unit test suite was therefore not executed in this cycle. The test assertion was added, but do not describe it as run/passing. The public URL could not be reached from the browser/container inspection environment, so direct HTTP header verification and visual QA remain outstanding.
- Next: obtain an executable CI/test path for this branch and validate the API headers/preflight in a real HTTP request; continue the staged Modern Light work only with meaningful visual regression coverage.

---

Last updated: 2026-12-21 (UTC)
Latest application/test commit after static localization audit: `f339acb145f55dc6bc889c67078aedef11a24160`. Latest status-document follow-up commit before this update: `3a482f04f6fe205afa7ee8a246c72b29b1bb6b6e`.

## Continuation audit — 2026-12-21 (current branch/deploy verification)

- Re-read the live branch head and deployment state before continuing: branch `tycoon-empire`, HEAD `81c8525893b160a80824a2b6e68d1435a5c1df07` (documentation-only commit after the latest application/test change).
- Reconfirmed the most recent application/test commit is `f339acb145f55dc6bc889c67078aedef11a24160`; GitHub Actions run 714 (`50784334428`) completed successfully for that commit. Run 713 (`50784171998`) also completed successfully for the preceding frontend test assertion update.
- Reconfirmed both existing Render services are configured for automatic deploys from `tycoon-empire`. Frontend deploy `dep-dckga7vf3r2c739nb5c0` and API deploy `dep-dckga7vf3r2c739nb570` for HEAD `81c8525893b160a80824a2b6e68d1435a5c1df07` both reached `live`; Render events report successful builds/deploys. API startup logs confirm PostgreSQL ready, listener active on port 10000, and Telegram bot commands/webhook configured.
- Re-audited the frontend CSS before starting the requested Modern Light conversion. The single HTML file currently contains 10 separate `:root` blocks, about 145 custom-property declarations, and 324 hard-coded background/background-color declarations. The root palette is overridden across multiple CSS layers and many surfaces use direct dark color literals. A token-only swap would leave mixed dark/light surfaces and likely break contrast; no unvalidated global replacement was shipped.
- Public URL inspection remains unavailable in the browser inspection environment, so no visual/browser QA is claimed. Real-device Telegram WebView QA is still outstanding.
- No application source, game balance, player data, database schema, environment variables, secrets, Render configuration, or paid infrastructure was changed in this audit cycle.

### Next implementation focus

1. Modern Light conversion as a staged component-level stylesheet refactor, including contrast/focus-state checks and narrow/wide mobile viewport regression coverage before deployment.
2. Add a repeatable visual regression path (or equivalent real browser check) before changing the app-wide color system.
3. Keep the existing backend, economy, player saves, and current live deploy unchanged until the UI refactor has meaningful validation.

---

## Latest continuation cycle — remaining static localization

- Audited the shipped `tycoon-empire/index.html` for Russian static text and accessibility labels that were not connected to the locale controller.
- Added matching RU/EN dictionary entries for the remaining static fallback labels, profile/save controls, referral loading state, business summary and navigation/accessibility labels. RU and EN dictionaries now contain 448 keys each with no key mismatch.
- Wired the remaining visible and accessibility copy to `data-i18n` / `data-i18n-aria-label`, including profile identity/save copy, advanced business disclosure, district map labels and navigation.
- A source audit after the changes found zero Russian static text matches in the audited HTML patterns without localization markers.
- Added locale dictionary/interpolation tests and an API CI regression test that reads the shipped HTML and checks the localization markers are present.
- The first CI run after the markup changes passed API tests but failed two frontend assertions that still expected the old unmarked HTML. Updated those assertions in commit `8469d962f9cc9428410f7a7670e3ca007c8e409b`, then added a CI guard for the shipped markup in `f339acb145f55dc6bc889c67078aedef11a24160`. GitHub Actions run `50784334428` completed successfully: API tests, frontend save recovery, shared game-rule suites, locale tests, JavaScript checks, and frontend regression suite all passed; frontend suite: 88/88.
- Render frontend deployment for `8469d962f9cc9428410f7a7670e3ca007c8e409b` reached `live`.
- Render API deployment for the status-document commit `669e4be1cc6f68316751a5402dcc6f7213ce6ae1` reached `live` (`dep-dckg9gfgffes739tqki0`). The preceding application commit `f339acb145f55dc6bc889c67078aedef11a24160` also reached `live`; startup logs confirmed PostgreSQL ready, API listening on port 10000, and Telegram bot commands/webhook configured.
- No game economy, player data, schema, environment variables, secrets, Render plan or service configuration was changed.
- The requested Modern Light palette is still not implemented: current `index.html` root tokens remain dark. Treat the theme conversion as a dedicated, visually validated task rather than a global color replacement.
- Real-device iOS/Android Telegram WebView checks, browser visual QA, and real two-account referral E2E remain outstanding.

## Next priorities
1. Observe and resolve the complete CI result after the frontend test assertion updates.
2. Finish Modern Light design through a controlled CSS token/component audit and verify contrast, focus states, and mobile layouts.
3. Continue the gameplay complexity audit: preserve the simple Mine → tap → buy loop while keeping advanced systems out of the default player path.
4. Complete physical Telegram WebView QA and two-account referral attribution E2E.

---

Last updated: 2026-12-21 (UTC)
Latest application-code commits: `5f73b7e83869be3aa7d22af63501a8c7b99c3f72` (frontend runtime localization) and `030844bf8065b3c9b18b4535df462090989cf197` (RU/EN dictionary completion).
Latest verified application/test baseline: `49982d962b9138e31e5f86ccc551145f9da992f1` (the subsequent commit `ebbbd82e91a03f1fe5735ea8106637631d4c55f9` only records verification results).
- Completed a further RU/EN localization pass for player-facing runtime messages, save status and transfer confirmation, business/upgrade labels, city-atlas states and accessibility labels, strategy confirmation, warehouse capacity, Mine income/level/tap captions, profile rank/save summary, import/reset tooltips, and pending leaderboard status.
- City-atlas business names and research progress accessibility labels now use the selected locale. Existing gameplay IDs, economy, progression and saved-state formats are unchanged.
- Expanded the shared RU/EN dictionary with matching entries and interpolation tests; dictionary key counts were checked for parity.
- GitHub Actions run 708 (`50782424940`) completed successfully. API tests: 187/187; frontend module and regression tests: 88/88; all other CI test stages also passed.
- Render frontend deployment `dep-dckg3v0473hc73e2e540` and API deployment `dep-dckg3v0473hc73e2e500` for branch HEAD `49982d962b9138e31e5f86ccc551145f9da992f1` both reached `live`.
- Public URL inspection through the browser tool was unavailable, so no visual/browser QA is claimed. Physical iOS/Android Telegram WebView checks and real two-account referral E2E remain outstanding.
- A small final audit of static HTML copy is still needed: several initial-render labels and secondary settings strings remain hard-coded in Russian even though dynamic runtime text is now localized.
- No database schema, player save, game economy, secret, environment variable, Render plan, or service configuration was changed.

## Current release baseline

- Latest verified code commit: `849f945d449ef07858ac9ae04be3e33b4a272b59`.
- GitHub Actions run `50766488621` (run 663) completed successfully; API tests, shared-rule suites, locale tests, frontend module parsing, and frontend regression tests passed.
- Render frontend deployment `dep-dckeogne40os73f7sci0` for the latest code commit: `live`.
- API source was unchanged in the business/research localization passes. Render logs from the API deploy of commit `2f556792116a025b29dd7d5926d5d43eb5e0dc40` show successful build, PostgreSQL ready, listener on port 10000, and Telegram bot setup. Render's deployment metadata continues to report `update_in_progress`; no API code change is pending.
- API startup logs after deployment confirmed PostgreSQL ready, server listening, and Telegram bot commands/webhook configured. No warning/error-level application logs were returned for the deployment window.
- The API readiness URL could not be opened through the browser inspection tool in this cycle; Render deployment state and startup logs were verified.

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

## Primary-screen localization expansion (2026-12-21)

- Expanded the shared RU/EN dictionary with translations for the Mine, Business, Tasks, Friends, Leaders, and Profile screens.
- Marked the main static screen headings, explanatory copy, key labels, and offline-income caption with translation keys. Language switching updates the document language and these strings without changing gameplay state.
- Extended the locale controller to translate accessible `aria-label` and `title` attributes in addition to visible text.
- Added tests for required RU/EN keys and dynamic accessibility-label updates.
- Updated existing frontend regression checks for the translated offline-income markup.
- Final GitHub Actions run `50756680839` passed. The previous runs surfaced stale selector/assertion expectations and a quoting error in the test itself; these were corrected before the successful run.
- Render frontend and API are both `live` on commit `7a126d4eea26c98b7083225ea86831fbf46e2918`.
- Scope note: this is a substantial static-interface localization pass, not yet complete end-to-end localization. Dynamic task/achievement copy, generated business descriptions, referral statuses, profile/save states, and leaderboard responses still contain Russian-only text and remain to be converted.

## Changes in the current work cycle

- Added the dedicated factory asset `tycoon-empire/assets/empire-factory.svg` and replaced the former founder character in the main tap target.
- Preserved the existing tap feedback, reward popups, and tap animation while switching the visual target to the factory.
- Added level-based factory visual milestones: an additional production wing appears from player level 3, and a second chimney appears from level 7. These are presentation-only overlays; they do not change economy or save data.
- Added a frontend regression test for the factory milestone markup, level thresholds, and reduced-motion behavior.

- Added the missing referral milestone at exactly two valid referrals: `logistics_center` / “Логистический центр”.
- Implemented a repeating seven-day coin reward cycle (75, 100, 125, 150, 175, 200, 200), plus a 250-coin bonus on day 14 and a 700-coin bonus on day 30. The same shared rule is used by the API and frontend.
- Updated the daily reward screen copy to explain the seven-day cycle and 14-/30-day bonuses.
- Backend referral reward catalog now exposes the five requested thresholds: 1, 2, 3, 5, and 10.
- Updated the referral screen and both fallback displays to show the same five milestones.
- Updated referral progression tests to check exact unlock counts at 0, 1, 2, 3, 5, and 10 referrals.
- Integrated all five referral enterprises into the actual server business catalog and passive-income calculation; these are real purchasable businesses, not badges or display-only milestones.
- Added one shared referral-business catalog used by backend rules, referral milestone metadata, and the frontend. Unlock thresholds are exactly 1, 2, 3, 5, and 10 verified referrals.
- Server-side purchase validation obtains the authenticated player's referral count directly from PostgreSQL inside the same locked transaction; the client cannot supply or override the count. Locked purchases are rejected with `REFERRAL_REQUIRED`.
- Referral businesses use the normal purchase, upgrade, save, income, and business-list flows. Their base cost/income ratios provide a modestly faster payback than most ordinary mid/late businesses, without creating another currency.
- Frontend business cards and district register display referral unlock requirements and refresh after the authenticated referral count loads.
- Added an append-only `tycoon_listing_points_ledger` with category, action type, weekly period, credited amount, timestamp, and player-history indexes.
- Existing weekly score aggregates are backfilled idempotently into the ledger as `legacy_backfill` entries. The backfill includes only leaderboard-eligible players, and the eligibility column migration runs before the backfill for fresh databases.
- Each scoring action now reads the prior weekly category totals under a row lock, computes the exact credited delta after category caps, and inserts only positive deltas into the ledger within the same game transaction. This keeps ledger totals aligned with the weekly aggregates and prevents entries for points rejected by caps.
- Added authenticated `GET /api/v1/listing-points` for the total balance and the latest 20 history entries.
- Added a Listing Points balance/history panel inside the Leaders tab; it is separate from spendable game coins and does not create another game currency.
- Added server-authoritative energy to persisted game state: new accounts start with 1,000 energy, taps consume one energy, and energy regenerates at 3 per second up to the current capacity.
- Added a small `Энергосистема` research line (three levels, +200 capacity per level) to increase the reserve up to 1,600. Energy regeneration uses server timestamps; client projection is display-only in Telegram mode.
- Added backward-compatible persisted state schema v2. Older unversioned/v0/v1 saves are normalized through the existing sanitizer and retain their coins, businesses, upgrades, research, and other progress; missing energy fields receive a full initial reserve. No SQL table alteration or player reset was required.
- Added the main-screen energy meter and automatic display refresh; the local/guest fallback also projects regeneration and consumes energy locally.
- Added tests for starting reserve, tap consumption, deterministic regeneration, depleted taps, clock rollback, schema migration, and capacity research.
- The first CI attempt exposed two incorrect test expectations around future energy timestamps; those assertions were corrected. The final run `50750084081` passed.


## Localization foundation update (2026-12-21)

- Added `tycoon-empire/i18n.mjs` with RU/EN locale normalization, Telegram `language_code` detection, browser-language fallback, explicit saved preference, and safe operation when WebView storage is unavailable.
- Added a language selector to the existing secondary Profile settings. The selected language updates the document locale and translated navigation/profile/save labels; number formatting follows the selected locale.
- Added `tycoon-api/test/i18n.test.mjs` covering language normalization, preference precedence, Telegram/browser fallback, DOM translation, persistence, and storage failures.
- Updated the frontend regression expectation for the now-localizable settings summary and added syntax checks for the locale module and its tests.
- Scope note: this is the tested RU/EN foundation and first translated interface slice, not yet full localization of every dynamic business, task, referral, and leaderboard string. Those remain to be converted systematically.

## Navigation and Friends tab update (2026-12-21)

- Promoted Friends to a dedicated primary tab, yielding the required five-tab order: Mine, Business, Tasks, Friends, Leaders.
- Moved the existing authenticated referral desk out of Profile into the Friends screen without changing referral token issuance, attribution, reward thresholds, or server validation.
- Kept Profile accessible from the top-right identity chip; the chip is now a semantic button that opens the existing profile screen.
- Added RU/EN translations for the Friends navigation label and Friends screen heading/subtitle.
- Updated frontend regression tests to assert the exact five-tab order, profile shortcut, and referral desk placement. Removed a leftover literal escaped-newline sequence from the Profile markup.
- The first CI attempt on the initial navigation commit exposed two stale assertions that expected the former Profile navigation and referral-desk location. Updated the tests to match the intended new navigation; final run `50755563443` passed.
- Render frontend and API are both live on code commit `3729e9bb9d95516f6edd92f899880a35e510a718`.

## Gaps confirmed by source inspection

1. **Factory art:** a central factory asset is now live, with two lightweight level-based visual expansion overlays. The asset is a custom SVG illustration rather than a photorealistic 4K render; richer staged artwork remains a later visual-quality task.
2. **Localization:** substantial Russian copy remains hard-coded in the main interface; full English/Russian switching is not implemented end-to-end.
3. **Real-device QA:** automated tests do not establish end-to-end behavior in Telegram WebView on physical iOS and Android devices.
4. **Referral E2E:** automated signed-link tests cover the bot → Mini App → authenticated attribution chain; real two-account Telegram attribution has not been independently verified.
5. **Ledger reconciliation:** the append-only Listing Points ledger, eligible-player backfill, API, and Leaders UI are implemented and covered by tests. A direct database-level comparison of every existing player's ledger balance against their historical weekly-score totals was not independently queried in this cycle.
6. **Simplicity:** current source includes resources, resource trading, research, doctrines, and production chains. Map dependencies and simplify player-facing flow carefully without deleting player data or breaking existing saves.
7. **Energy:** server-authoritative energy and capacity research are implemented; verify the interaction and regeneration experience on physical Telegram WebView devices.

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

1. Improve factory art quality and add further visual states only after checking the new asset on real iPhone/Android Telegram WebViews.
2. Implement full English/Russian localization and continue Telegram WebView QA; physical iOS/Android and two-account referral tests remain outstanding.
3. Reconcile live Listing Points ledger balances against weekly/all-time aggregates using a safe read-only database check when available.
4. Revisit the broader game simplicity audit (resources, market, research, doctrines, and production chains) without deleting player data or breaking existing saves.

## Change-control and data safety

- Never commit secrets, Telegram tokens, database URLs, environment-variable values, or player-identifying data.
- Never reset, overwrite, or migrate player saves without an explicit safe migration path and verified rollback/recovery.
- Do not change Render plans, add paid services, or alter database access rules without approval.
- Keep schema changes backward-compatible and test existing-row migration behavior.
- Do not claim tests, deployments, or live behavior were verified unless the corresponding checks actually passed.
- Update this document after substantial work with the latest commit, CI run, deploy status, and remaining gaps.

## Dynamic task and achievement localization update (2026-12-21)

- Added English and Russian dictionary entries for all five daily quest titles and descriptions.
- Added English and Russian dictionary entries for all eleven achievement titles and descriptions.
- Extended the locale controller translation function to safely interpolate named placeholders such as streak count and next daily reward.
- Updated the Tasks screen renderer so daily quests, achievement copy, progress labels, reward labels, claim/status labels, empty state, daily streak, and daily reward explanation are rendered from the selected locale.
- Preserved quest IDs, targets, rewards, claim rules, achievement IDs, thresholds, and all saved state formats; no economy or database changes were made.
- Added locale-controller tests for dynamic quest/achievement copy and placeholder interpolation in RU and EN.
- Updated the frontend regression test to assert the localized empty-state key rather than requiring Russian literal text in the renderer.
- GitHub Actions run `50762654710` (run 651) passed after the regression assertion was aligned with the new translation key.
- Remaining localization gaps include dynamic business descriptions/statuses, research/doctrine/synergy copy, referral states, profile/save notices, leaderboard responses, and some gameplay toast messages.

## Business screen localization expansion (2026-12-21)

- Added English and Russian dictionary entries for all eight standard businesses and all five referral businesses: names and descriptions.
- Localized dynamic business-card states, referral requirement text, purchase/upgrade actions, business-level labels, income captions, and payback details.
- Updated the business UI renderer to read translated strings from the shared locale controller. Business IDs, prices, income rates, unlock conditions, referral thresholds, upgrade levels, and persisted state are unchanged.
- Added tests that check every base/referral business name and description in both locales, including interpolation of referral and level requirements.
- Updated frontend regression checks to assert localization keys rather than obsolete hard-coded Russian copy.
- GitHub Actions run 50765922014 (run 657) passed. Two intermediate CI runs failed on stale frontend assertions; these assertions were updated to test the new locale-driven renderer. The successful run includes the updated tests.
- Frontend Render deployment dep-dckemsgn74is73a1h4vg is live on commit 8f607027837992b016501e4034e6624ec6a540a3.
- API code was not changed. Render's auto-deploy queue for the API service has not yet completed for the frontend-only commit; the prior API deployment remains the last confirmed live API version.



## Referral desk localization update (2026-12-21)

- Completed English/Russian localization for the Friends referral desk: all five referral business names now reuse the shared business dictionary, and milestone requirement/status text switches with the active locale.
- Localized the referral flow's Telegram-required, link-ready, link-pending, statistics-unavailable, and service-unavailable messages.
- Localized referral share text and clipboard feedback.
- Preserved referral thresholds (1, 2, 3, 5, 10), signed token issuance, server-side attribution, and all player progress/economy data.
- Added locale interpolation tests for milestone labels and referral statuses, plus frontend regression assertions that the renderer uses locale keys and not hard-coded reward names.
- GitHub Actions run 672 (`50770378033`) passed all jobs, including JavaScript syntax, API tests, shared-rule suites, and frontend regression tests.
- Frontend Render deployment `dep-dckf32dhr0bc7380r7g0` for commit `adb0c029d35b51397ef95c2fbc0af1de5799b768` is `live`.
- API source was unchanged. Render logs from the queued auto-deploy show successful build, PostgreSQL ready, listener active on port 10000, Telegram bot commands/webhook configured, and the service reporting live. Deployment metadata had not yet reconciled from queued at the last status check.
- No database schema, game economy, save format, secrets, or infrastructure settings were changed.



## Locale cache invalidation follow-up (2026-12-21)

- Bumped the imported locale module URL from `i18n.mjs?v=0.1.0` to `i18n.mjs?v=0.1.1` so clients do not keep a cached copy of the older RU/EN dictionary after translation updates.
- Updated the frontend regression assertion to protect the cache-busting version.
- Latest CI run 674 (`50770643890`) passed all workflow steps.
- Frontend Render deployment `dep-dckf3ohj1cos73fko2u0` is live on commit `004f71ac9c0866e17e9ea6ad1c30172549a034a8`.
- API source was unchanged; its same-commit Render deployment was still updating when this note was written.

## Remaining localization gaps after this pass

- Referral desk statuses and milestone cards.
- Referral desk statuses and milestone cards.
- Doctrine, synergy, production-chain and resource-market text.
- Leaderboard and Listing Points history/error/empty states.
- Dynamic toast messages, purchase confirmations, and profile/save feedback.
## Research screen localization expansion (2026-12-21)

- Added RU/EN dictionary entries for all four research lines: Automation, Marketing, Logistics, and Power system, including titles, descriptions, effects, and dynamic progression states.
- Localized the research card renderer, completion/locked/insufficient-funds states, action labels, and level-step indicator. Research IDs, unlock levels, prices, bonuses, caps, and persisted progress remain unchanged.
- Added dictionary tests for all research titles/descriptions/effects in both locales and interpolation tests for unlock levels, required funds, and step counters.
- Added frontend regression checks confirming research cards use the shared locale controller.
- The first research-rendering pass exposed a malformed string concatenation and several stale assertions. Both were corrected; GitHub Actions run 50766488621 (run 663) passed.
- Frontend Render deployment dep-dckeogne40os73f7sci0 is live on commit 849f945d449ef07858ac9ae04be3e33b4a272b59.
- No database, economy, save-schema, or backend source changes were made.

## Leaderboard and Listing Points localization update (2026-12-21)

- Added complete RU/EN dictionary entries for dynamic weekly/all-time leaderboard states, league names, imported-save eligibility messaging, empty/error/loading states, and Listing Points history action/category labels.
- Updated leaderboard and Listing Points renderers to use the active locale, including localized date and number formatting.
- Added locale dictionary coverage and frontend regressions for dynamic leaderboard/history copy.
- Initial CI run 667 caught one stale regression assertion that expected a now-localized hard-coded Russian label; updated the test to assert the locale key instead. CI run 668 (50769425168) passed all workflow steps, including API, shared-rule, locale and frontend regression tests.
- Frontend and API Render deployments for code commit 8ecbb187a4648f7a2f356b6a139ae94d787ea087 both reached live. API logs confirm PostgreSQL readiness and bot webhook/command setup.
- No database schema, player save, economy rule, environment variable, secret, or infrastructure setting was changed.
- Remaining dynamic localization gaps include toast/purchase confirmations, profile/save feedback, and advanced business systems (doctrines, synergies, production chains, and resource market).


## Save recovery, strategy and gameplay feedback localization (2026-12-21)

- Added Russian and English translations for save corruption/unavailability, backup creation/download/import/restore, migration outcomes, server synchronization feedback, file validation, reset confirmations, and reset outcomes.
- Replaced player-facing hard-coded Russian save/recovery toasts and confirmation text with the shared locale controller. The local-backup restore warning remains explicit that PostgreSQL is not changed when a local/server conflict exists.
- Localized resource-market purchase/sale confirmations and the generic trade-failure fallback.
- Localized all three business-doctrine cards: doctrine names/descriptions, business names, selected status, industry ownership summary, income effect, and action states. The strategy confirmation now names the selected doctrine rather than accidentally displaying a business name.
- Added RU/EN dictionary regression coverage and frontend assertions for save recovery, doctrine feedback, market messages, and goal/Next Step locale-driven copy.
- Bumped the imported locale module cache version to `i18n.mjs?v=0.1.2` so clients fetch the expanded dictionary.
- GitHub Actions run 693 (`50780836060`) completed successfully. JavaScript syntax, API tests, shared-rule tests, save-recovery tests, and frontend regression tests all passed.
- Frontend Render deployment `dep-dckfvhe7bikc7384fg40` for commit `0340f70a750079fb4550c37f77b2b5fb1b09b7a3` is live. API Render deployment `dep-dckfvhdhr0bc7381csfg` for the same commit is live; its startup logs confirm PostgreSQL ready, API listening on port 10000, and Telegram bot commands/webhook configured.
- No database schema, player save, game economy, secret, environment variable, infrastructure plan, or service configuration was changed.
- Browser-based access to both public URLs was unavailable in the inspection environment; visual verification inside Telegram on physical iOS/Android devices and two-account referral E2E remain outstanding.

## Remaining gaps after this pass

- The resource inventory, resource market, production-chain, and synergy detail renderers now use RU/EN dictionary entries. A further audit is still needed for any remaining static Russian-only copy elsewhere in secondary screens.
- The current visual theme remains dark, which does not yet satisfy the requested Modern Light art direction. A broad theme conversion needs a careful component audit and real-device visual QA rather than a blind global color replacement.
- Factory artwork remains a lightweight staged SVG, not high-detail 4K artwork.
- Full real-device Telegram WebView QA, including energy/tap behavior and safe areas, remains outstanding.
- Real two-account referral attribution and database-level Listing Points ledger reconciliation remain outstanding.

## Next priorities

1. Audit remaining static UI copy and accessibility labels for complete Russian/English parity.
2. Audit and plan a safe Modern Light conversion, preserving component hierarchy and contrast; verify on narrow and wide mobile viewports before release.
3. Continue the simplicity audit of secondary resource/research systems without deleting existing player progress.
4. Complete physical Telegram WebView QA and the two-account referral flow check when device/account access is available.


## Resource, production-chain and synergy localization (2026-12-21)

- Completed Russian/English localization for the resource inventory and resource-market screens: resource names, stock/warehouse summaries, production and consumption rates, coverage, market prices, buy/sell actions, and insufficient-space/funds/stock messages.
- Completed localization for all four production chains: names, descriptions, source/target business names, active/waiting states, supplied quantities, and capacity.
- Completed localization for all three business synergies: names, descriptions, unlocked-industry progress, active bonus, and total bonus summary.
- Preserved resource calculations, daily market pricing, inventory values, production-chain multipliers, synergy bonuses, player saves, and all database data. No gameplay balance or economy rule changed.
- Added RU/EN translation-key coverage and interpolation tests plus frontend regression assertions for the dynamic renderers.
- Bumped the imported locale module cache version to `i18n.mjs?v=0.1.3`.
- GitHub Actions run 700 (`50781213074`) completed successfully. Syntax checks, API tests, save recovery, shared mechanics, resource-market tests, and frontend regression tests all passed.
- Frontend Render deployment `dep-dckg0ik9v7es73bk9gcg` and API Render deployment `dep-dckg0iii4fis7386f3hg` for commit `68da1fbc57336b8324d29f26b35856d0760de6aa` both reached `live`.
- No database schema, player save, game economy, secret, environment variable, infrastructure plan, or service configuration was changed.
- Browser-based inspection of the public URLs remains unavailable in this environment; Telegram WebView visual QA on physical iOS/Android devices remains outstanding.


## Remaining runtime localization and accessibility pass (2026-12-21)

- Replaced remaining player-facing Russian-only runtime strings in save status and import confirmation, business/upgrade labels, city-atlas state and accessibility labels, strategy confirmation, warehouse capacity, Mine income/level/tap captions, profile rank/save summary, import/reset tooltips, and pending leaderboard connection status.
- The city atlas now uses the selected locale for business names and district accessibility descriptions; research progress labels use the translated research title.
- Added matching RU/EN dictionary entries and interpolation coverage for these runtime messages.
- Added frontend regression assertions to guard against reintroducing literal Cyrillic in runtime textContent and aria-label assignments.
- Final CI run 708 passed all stages, including 187 API tests and 88 frontend regression tests.
- Both existing Render services reached `live` on the latest branch HEAD. Public URL browser inspection remains unavailable; physical Telegram WebView QA is still required.
- No game rules, balances, saved-state formats, database schema, API contracts, secrets, or Render configuration were changed.

## Continuation cycle — isolated CORS policy tests and deploy verification (2026-12-21)

- Continued from the existing CORS preflight security-header work; no player data, schema, secrets, environment variables, Render settings, plans, or services were changed.
- Extracted the existing CORS response-header policy into `tycoon-api/cors-response.mjs`, keeping the exact allowed-origin policy and existing response headers.
- Added focused tests for the deployed game origin, complete CORS headers plus API security headers on 204 preflight responses, rejection of untrusted origins without permissive CORS headers, and originless server-to-server requests.
- Kept the API preflight route wired to the shared security-header helper. A follow-up commit restored the original full operation-result spread in `withPlayer`; no gameplay response semantics were intentionally changed.
- GitHub Actions run 723 (`50790444671`) completed successfully on commit `17c4105084d2c90e9314a37d15f27b29edefa667`; all workflow steps passed, including JavaScript syntax, API tests, revision-aware client tests, save recovery, shared mechanics, resource economy/market, and frontend regressions.
- Follow-up commit `72f4208a1ae40edbaafb772a55d4d9357508ac03` preserves the prior `withPlayer` result shape. Both existing Render services deployed this final code commit and reached `live`: API `dep-dckgqdv8etvc739sejdg`; frontend `dep-dckgqds9v7es73blfhn0`.
- API startup logs from the preceding deployment confirmed PostgreSQL ready, listener active on port 10000, and Telegram bot commands/webhook configured. The final API deployment reached `live`; a fresh startup-log sample for that final deployment was not separately captured.
- Direct HTTP checks of `/health/live`, `/health/ready`, and an actual OPTIONS preflight could not be completed because the inspection environment could not resolve/reach the public Render hostname. Do not treat deployment status as proof of response headers. Physical Telegram WebView QA remains outstanding.
- Latest application-code commit: `72f4208a1ae40edbaafb772a55d4d9357508ac03`.
- Next: use an environment with network access to verify live health and OPTIONS headers; then continue the staged Modern Light refactor only with meaningful visual checks. Do not repeat the already completed CORS extraction/tests.

## Continuation cycle — CI reliability and response-security coverage (2026-12-21)

- Rechecked the actual Git branch: `tycoon-empire`, HEAD before this cycle `6f737dac6b07372a153d2e1311c421f8fa5f088c`.
- Confirmed the existing API and frontend Render services still deploy automatically from `tycoon-empire`; no service, database, plan, environment variable, secret, or player data was changed.
- Found that the existing GitHub Actions workflow had no manual trigger and its path filter intentionally skipped documentation-only commits. This explained why the latest status-document-only commit had no associated CI run; it was not evidence that the workflow itself was broken.
- Updated `.github/workflows/tycoon-api-tests.yml` to add `workflow_dispatch` and explicit syntax checks for `tycoon-api/response-security.mjs` and `tycoon-api/test/response-security.test.mjs`. Existing API test execution already includes the response-security test file.
- GitHub commit: `8152bbb298ea01ea622792fd37c454a631390307` — “Make TYCOON CI manually runnable and check response security”.
- GitHub Actions run 725 (`50791828360`) completed successfully for this commit. The job and all 17 steps passed, including syntax checks, complete API tests, revision-aware client tests, save recovery, shared mechanics, resource economy/market, and frontend regression tests.
- Both existing Render services automatically deployed commit `8152bbb298ea01ea622792fd37c454a631390307` and reached `live`: API `dep-dckgu15bedkc73c9tsag`; frontend `dep-dckgu15bedkc73c9tsf0`.
- No application gameplay code, economy, player saves, database schema, API behavior, secrets, or Render configuration was changed in this cycle.
- Live HTTP health/OPTIONS response verification and real iOS/Android Telegram WebView QA remain outstanding; Render `live` status is not a substitute for those checks.

### Next priorities

1. Continue the staged Modern Light visual refactor with component-level contrast/focus/mobile regression coverage; do not globally replace CSS colors.
2. Obtain a network-capable real HTTP check for API health and CORS preflight responses.
3. Complete physical Telegram WebView QA and the real two-account referral attribution test.


## Continuation cycle — scoped mobile tap handling and Telegram light shell (2026-12-21)

- Removed the document-wide `touch-action: manipulation` rule. This rule could suppress normal double-tap zoom outside the game interaction, contrary to the mobile accessibility requirement.
- Kept `touch-action: manipulation` on the factory tap target only; existing navigation and action buttons retain their own scoped touch handling.
- Corrected the Telegram Mini App background color from the former dark value to the Modern Light surface color, matching the page and header shell.
- Extended Modern Light regression tests to assert the Telegram background color, reject a global HTML touch-action rule, and require scoped touch handling on the factory button.
- Gameplay event handlers, tap rewards, energy, server requests, player saves, economy, API, and database were not changed.
- This change is source-level verified and awaits the existing CI workflow and automatic Render deployments; no visual/device QA is claimed.

- CI run 730 initially caught one stale frontend regression assertion that required document-wide `touch-action: manipulation`. Updated the assertion to require the factory-only rule and reject a global rule. The API and all other frontend test groups passed in that first run; the Modern Light test stage was skipped because the preceding frontend test command failed. A follow-up CI run is required before this change is considered verified.

- Follow-up CI run 731 caught a second stale shell regression assertion expecting the previous dark Telegram background. Updated it to the Modern Light color; all API tests and other frontend checks passed in that run, while the stale assertion prevented the final Modern Light stage from running. A further CI run is now required.

- Final verification: GitHub Actions run 732 (`50803706976`) completed successfully on commit `080c50cf1d52da2269e4fcfcfa86d061d36a0403`. All 18 workflow stages passed, including 194 API tests, shared gameplay/economy tests, 88 frontend regression tests, and the Modern Light tests.
- Both existing Render services deployed commit `080c50cf1d52da2269e4fcfcfa86d061d36a0403` and reached `live`: frontend `dep-dckhv28473hc73e570b0`; API `dep-dckhv20473hc73e57070`.
- The earlier CI failures were stale test expectations for the deliberately scoped tap handling and the new light Telegram background. Both were updated; the final run is green.
- Public HTTP response and rendered visual checks remain unavailable from this inspection environment. Render deploy state is verified, but no live health/OPTIONS response, screenshot, or physical Telegram WebView test is claimed.
- Latest verified code/documentation commit at this point: `080c50cf1d52da2269e4fcfcfa86d061d36a0403`.


## Continuation cycle — Modern Light contrast refinement (2026-12-21)

- Audited the Modern Light secondary-text palette against the actual light surfaces. The previous muted/tertiary shades did not consistently reach the 4.5:1 AA contrast target for normal-sized text.
- Darkened muted, tertiary, inactive-navigation, footer, and disabled-control copy to `#586a5b`. This remains visually secondary while improving readability on white, neutral, and pale-green surfaces.
- Added a contrast regression test that calculates relative luminance and verifies at least 4.5:1 contrast on all five core light surfaces. The test also prevents the three lower-contrast legacy shades from returning to the Modern Light stylesheet.
- Bumped the Modern Light stylesheet URL from `v=0.1.0` to `v=0.1.1` to invalidate cached CSS on mobile clients.
- Only presentation styles, their versioned URL, tests, and this status document were changed. No game mechanics, player saves, backend, database, API contract, secret, or Render configuration was touched.
- Awaiting CI and automatic deployment verification for this cycle. No rendered-device QA is claimed.

- CI run 733 caught one stale palette test expectation that still required the old `#647568` token after the deliberate contrast improvement. Updated the assertion to `#586a5b`. All API, gameplay/economy, save and frontend regression stages passed in run 733; only the Modern Light test stage failed on this outdated expected value. Follow-up CI is required.

- Final verification: GitHub Actions run 734 (`50809694996`) completed successfully on commit `133a97b52e004550feb5755a0450113802c46f03`. All 18 workflow stages passed, including 194 API tests, shared gameplay/economy rules, 88 frontend regression tests, and all Modern Light tests including the new contrast calculation.
- Both existing Render services deployed the tested application commit and reached `live`: frontend `dep-dckiem5bedkc73cc9hhg`; API `dep-dckiem5bedkc73cc9hbg` (final service-state check recorded separately below).
- Latest tested application commit: `9f4c59edb32a6a20185395e0d7c1f3f5789bba06`; test-fix/status commit: `133a97b52e004550feb5755a0450113802c46f03`.


## Continuation cycle — complete secondary-text contrast audit (2026-12-21)

- Extended the text-color audit beyond the main muted token. Corrected the remaining low-contrast statistics labels, goal/status hints, disabled claim label, referral and profile accent text, and footer note.
- Standardized tertiary and muted text on `#586a5b`; darkened gold text accents to `#845315` and the reset-status accent to `#805149`. These combinations maintain at least 4.5:1 contrast across the tested white, neutral, and pale-green surfaces.
- Added another automated contrast test for reward/gold accents, reset status, and footer text, and added regression guards against the previously identified low-contrast values.
- Bumped the Modern Light stylesheet URL from `v=0.1.1` to `v=0.1.2` for client cache invalidation.
- No game mechanics, player progress, API, database, save format, secrets, or Render settings changed. Awaiting CI and deployment checks for this refinement.

- Final verification: GitHub Actions run 735 (`50810305450`) completed successfully on commit `672b3a674292e718b752a0ef581169a2b380bb8b`. All 18 workflow stages passed, including 194 API tests, shared gameplay/economy rules, 88 frontend regression tests, and both Modern Light contrast suites.
- Both existing Render services deployed this application commit and reached `live`: frontend `dep-dckigiu0tbcc739q5qig`; API `dep-dckigiu0tbcc739q5qeg`.
- API startup logs confirm PostgreSQL reported ready, the API listener started on port 10000, Telegram bot commands/webhook setup completed, and Render emitted `Your service is live`.
- Latest tested application commit: `672b3a674292e718b752a0ef581169a2b380bb8b`. Public HTTP probing of the hosted domains remained unavailable in the inspection environment; no direct health endpoint response or rendered screenshot is claimed. Physical Telegram WebView QA remains outstanding.


## Continuation cycle — offline cap and language-selector localization (2026-12-21)

- Fixed a mixed-language label on the Mine screen: the offline-income cap now uses the locale dictionary (`5 часов` / `5 hours`) instead of hardcoded Russian markup.
- Localized the language selector's accessible name by wiring its `aria-label` to the existing `profile.language` key, so screen readers receive the correct language after switching.
- Expanded the localization tests to verify both translations and assert that the shipped markup uses the locale hooks.
- No gameplay values changed: the offline accrual cap remains exactly five hours on the server. No player data, save data, API behavior, DB schema, secrets, or Render settings changed.
- Awaiting CI and automatic Render deployment verification. No physical iOS/Android WebView QA is claimed.

- CI run 736 caught two stale frontend-script assertions that still expected a hardcoded `5 часов` node. The interface change correctly added `data-i18n="mine.offlineCap"`; updated both source-contract assertions to the new localized markup. All API tests, shared gameplay/economy rules, and other frontend regression tests passed in run 736. Follow-up CI is required to verify the corrected expectations.

- Final verification: GitHub Actions run 737 (`50811350027`) completed successfully on commit `fddf5ee8689fe53087dd0d937a0c024a2494fdb7`. All 18 workflow stages passed, including API, server-game-client, save recovery, shared mechanics/economy, frontend regressions, and Modern Light tests.
- Run 736 had caught two old UI contract assertions expecting the former hardcoded Russian five-hour label; both assertions were updated to require the localized `mine.offlineCap` markup. Run 737 passed after that correction.
- The application changes were deployed to both existing Render services with the prior code commit `5d50441355d555abebc61e409646b08db6b6530d`; the follow-up commit only changed tests and this status record. Render auto-deployment is also triggered for the documentation commit that records this outcome.
- This cycle did not change offline accrual logic: the cap remains five hours. No database or player data was modified.


## Continuation cycle — screen-reader navigation and focus management (2026-12-21)

- Continued from verified branch HEAD `ac0243e931a4709c6f38a6323f83cde23e1b7cee`; rechecked the branch, latest CI run 743, and both existing Render services before editing.
- Found that changing tabs updated the visual screen and active navigation state, but keyboard/screen-reader focus remained on the old navigation control. This could leave assistive-technology users without a clear announcement of the newly opened screen.
- Added a programmatic heading target to each of the six existing screens (the five main tabs plus Profile), and named each screen section with `aria-labelledby`. The Mine screen's existing factory heading is exposed as the screen's level-one heading without changing its visual styling.
- Navigation now restores the destination's prior scroll position and then focuses that screen's heading with `preventScroll`, so focus changes do not unexpectedly reset the user's scroll position. This also applies when navigating with Telegram BackButton.
- Added regression coverage for all six named screen regions, matching focusable headings, and the ordering of scroll restoration before focus movement. Added the checks to the existing GitHub Actions workflow.
- No game mechanics, player balances, saves, Listing Points, referral records, API contracts, database schema, secrets, Render configuration, or paid infrastructure were changed.
- CI and deployment verification are pending for this commit. Real VoiceOver/TalkBack testing on physical devices remains necessary; automated source tests do not replace it.


- CI run 744 caught an escaping error in the newly added dynamic screen-selector test; corrected the test expression in commit `04bfb1d7629073a8eaf48e30436b5f2a84e053e6`.
- CI run 745 then reached the frontend regression suite and caught one existing assertion that expected the old unnamed Friends section markup. Updated that source-contract assertion to require the new `aria-labelledby` region name. The API tests and JavaScript syntax checks passed in both runs; a further CI run is required.


- Final verification: GitHub Actions run 746 (`50818210382`) completed successfully on application commit `5a6494eeb71308ec2480f6fbf60fcbfb291af202`. All 20 workflow steps passed, including API, server client, save recovery, shared mechanics/economy, 89 frontend regression tests, 6 Telegram history tests, 4 navigation accessibility tests, and Modern Light checks.
- The two intermediate CI failures were test-contract issues, not application runtime failures: run 744 exposed the initial test-regex escaping mistake; run 745 exposed a stale Friends markup assertion. Both were corrected, and run 746 passed all checks.
- Both existing Render services deployed application commit `5a6494eeb71308ec2480f6fbf60fcbfb291af202` and reached `live`: frontend `dep-dckj515bedkc73cdeo10`; API `dep-dckj50tbedkc73cden6g`.
- Public HTTP/health probing remains unavailable from this inspection environment, so no direct response-body or browser-render check is claimed. Physical VoiceOver/TalkBack and Telegram WebView verification remain outstanding.
- Latest verified application-code commit: `5a6494eeb71308ec2480f6fbf60fcbfb291af202`.
