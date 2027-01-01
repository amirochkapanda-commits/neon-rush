## Continuation cycle — strict snapshot input validation (2026-12-22)

- Hardened the authenticated snapshot read boundary: player IDs must be positive values within PostgreSQL BIGINT range, preventing invalid numeric identifiers from reaching a BIGINT query.
- Database revisions now accept only canonical non-negative safe integers; null, malformed, non-canonical, and unsafe values fail closed instead of being silently coerced to revision zero.
- Snapshot timestamps are checked against the JavaScript Date range before database access, preventing a successful read followed by an invalid ISO timestamp conversion.
- Added regression coverage for identifier boundaries, date overflow, and malformed database revisions.
- No player rows, game economy, referral records, Listing Points, schema, credentials, or service configuration changed. CI and Render verification pending.

## Continuation cycle — reject stale successful gameplay responses (2026-12-22)

- Client/server synchronization audit found that action responses were checked for valid shape and balance but not for monotonic revision order. A malformed or unexpectedly stale HTTP-200 response could therefore replace a newer client snapshot with older state.
- The client now rejects any action response whose revision is lower than the revision already held locally, performs one authoritative snapshot reconciliation, and surfaces the existing localized invalid-action-response path. It does not issue another gameplay write.
- Added an executable regression that simulates a stale successful action response, verifies exactly one action write, confirms a final authoritative snapshot is fetched, and proves the client ends on the newer revision/balance.
- No game economy, player data, PostgreSQL schema, referral eligibility, Listing Points, authentication, secrets, or Render configuration changed. CI and both existing Render deployments pending verification.

## Continuation cycle — 10,000 energy reserve and unrestricted tap speed (2026-12-22)

- CI run #793 caught one stale regeneration expectation; corrected the expected 10 energy/second result and made the legacy-save fixture explicitly represent a full old 1,000-energy reserve. Follow-up CI #794 (`50994560352`) passed successfully. Both existing Render services reached LIVE on final commit `7c56f00f2c1033371c416690b5522eeae2508ce0`: frontend `dep-dcl1sjgn74is73cl1lt0`, API `dep-dcl1sjgn74is73cl1lp0`.

- Removed the 160 ms server-side tap cooldown. Consecutive taps, including taps with identical server timestamps, are accepted while player energy is available.
- Removed the shared 360-actions/minute API limiter from tap actions only. Purchases, upgrades, claims and other non-tap actions retain the database-backed action limit; authentication, request validation, idempotency and transactional player-state updates remain active.
- Increased server-owned energy capacity from 1,000 to exactly 10,000. Base regeneration is now 10 energy/second; existing Power research adds 2 energy/second per level instead of raising the cap.
- Bumped persisted game-state schema to v3. Existing v1/v2 saves are migrated by preserving their energy percentage against the old 1,000–1,600 capacity and mapping it to the new 10,000 reserve; balances, businesses and other progress remain unchanged.
- Updated browser fallback energy display, capacity and regeneration. Removed the client tap cooldown check so the UI does not silently discard rapid clicks.
- Added/updated executable regressions for rapid repeated taps, legacy future tap timestamps, schema migration, the 10,000 cap, regeneration and Power research.
- No player records were directly edited and no database migration or infrastructure change was required; existing saves migrate transactionally through the established game-state envelope on their next server write. Physical iPhone/Android Telegram WebView testing and direct public HTTP verification were not available in this cycle.

## Continuation cycle — restricted WebView storage fallback verified (2026-12-22)

- Completed the guarded storage adapter and explicit persistence status. The adapter catches access errors both when obtaining `window.localStorage` and when its methods fail later; it falls back to in-memory storage for the active page and marks it as non-persistent.
- The frontend now uses the same adapter for game save/recovery, server revision hints, language preference, and sound preferences. The Profile autosave status distinguishes persistent storage, volatile in-memory fallback, and a failed save.
- Added three executable adapter tests: blocked storage getter, runtime write failure, and normal persistent storage. Updated frontend regressions to assert the shared adapter is actually wired into the main app and that volatile status copy is localized.
- CI run #791 caught four stale source-shape/locale-key assertions after the implementation changed. Those assertions were updated to verify the new explicit status-key mapping and adapter import; no runtime behavior was weakened. Final CI run #792 (`50993878940`) passed all workflow stages, including all 93 frontend regression tests and the three new storage tests.
- Application/test commit: `87751042b3ea9d5c9b9200855ba174fa4e58a39f`. Frontend Render deployment `dep-dcl1qk3tqb8s738ncp20` and API deployment `dep-dcl1qk3tqb8s738ncou0` both reached LIVE on this commit.
- No PostgreSQL schema/data, player records, balances, Listing Points, referral eligibility, authentication rules, secrets, or Render configuration changed. The in-memory fallback is not a replacement for server persistence: if a guest has neither browser storage nor authenticated server access, that guest's progress cannot survive closing the page; the UI now reports this honestly.
- Direct public HTTP probing and physical Telegram WebView/device QA remain unavailable from this environment; no such tests are claimed. Next: continue auditing server-session bootstrap and fallback behavior under storage denial, then arrange real iOS/Android Telegram testing.

## Continuation cycle — guard all browser storage access in restricted Telegram WebViews (2026-12-22)

- Follow-up audit found that the previous locale-only guard was incomplete: game save/recovery and server-revision code still accessed the global `localStorage` directly. A WebView that throws on the storage getter could therefore pass locale initialization and still fail when the game loaded.
- Added a shared safe-storage adapter that catches both getter-level SecurityError and runtime storage failures. It falls back to an in-memory store for the current page lifetime, while exposing whether persistent storage is actually available.
- Routed every existing game-save, revision-marker, locale and audio preference access through the same adapter. The save status now explicitly distinguishes persistent local storage from volatile in-memory fallback; it does not claim that volatile data survives closing the game.
- Added executable tests for blocked storage getters, storage failures during writes, and normal persistent storage. CI includes syntax and runtime tests for the adapter.
- This does not replace server-authoritative PostgreSQL progress. It only prevents optional browser storage from crashing the Mini App. If both browser persistence and authenticated server access are unavailable, guest/offline progress cannot survive closing the page; this limitation is surfaced in save status.
- No database schema, player records, balances, Listing Points, referral eligibility, authentication rules, secrets, or Render configuration changed. CI and Render verification pending.
- Previous verified branch head: `bcc5c9173328273a73905af655bae3489e51258e`; CI #790 passed and both existing Render services were LIVE on that commit.

## Continuation cycle — executable authoritative snapshot refresh coordinator (2026-12-22)

- Replaced the inline resume/poll refresh state machine with a standalone coordinator used by the real frontend. It preserves the authenticated-session readiness gate, coalesces forced resume events behind an in-flight read, bypasses retry backoff only for forced resume refreshes, and keeps bounded exponential backoff for ordinary polling.
- Added executable Node tests for the actual coordinator: repeated resume events produce exactly one follow-up snapshot, a failed read blocks ordinary polling while a forced resume bypasses backoff, and requests wait until the authoritative server session is ready.
- Replaced the previous static-only assertions for pending-force variables with behavior-level tests. No gameplay writes, economy, player data, Listing Points, referral eligibility, database schema, auth rules, secrets, or Render configuration changed.
- The first CI run (#786) correctly exposed three stale source-shape assertions that still expected the old inline refresh variables. Updated the regressions to verify coordinator wiring and executable behavior tests without weakening runtime checks. Follow-up CI #787 (`50991441379`) passed all workflow stages. Application commit `ee28a5310ca3499ece3b146950e22e6cf5993897` and regression correction commit `bc8db27c7accc88e3b13bce3acaf8159dcaeb9c9` are LIVE on both existing Render services (latest code commit frontend `dep-dcl1jjijnfac73boar50`, API `dep-dcl1jjijnfac73boar10`). Direct public HTTP probing and physical Telegram WebView/device QA remain unavailable; no such tests are claimed.

## Continuation cycle — queue forced resume refreshes behind in-flight snapshots (2026-12-22)

- Concurrency review found a narrow stale-state case: if a periodic snapshot was already in flight when Telegram became visible again, the resume handler returned early because of the in-flight guard. The forced refresh was therefore discarded instead of running immediately after the older request completed.
- Added a one-bit pending-force latch. A resume/BFCache refresh arriving during an in-flight snapshot is coalesced and runs once the current request settles; repeated visibility events do not create a burst of overlapping reads. The forced follow-up still bypasses retry backoff, while ordinary polling retains exponential backoff.
- Extended the frontend regression test to assert the pending-force latch, in-flight coalescing, and post-settlement forced refresh. No gameplay writes, economy, player data, Listing Points, referral eligibility, database schema, auth, secrets, or infrastructure settings changed.
- Verification: GitHub Actions run #785 (`50990029695`) passed the full workflow. Frontend deployment `dep-dcl1ffrtqb8s738mueog` and API deployment `dep-dcl1ffrtqb8s738muejg` both reached LIVE on application commit `f3255986e566a4d0178229c2c16fd186e90f4bd2`.
- Physical iOS/Android Telegram WebView testing and direct public HTTP checks remain unavailable from this environment.

## Continuation cycle — bypass stale retry backoff on app resume (2026-12-22)

- Follow-up review found that the resume handler shared the periodic snapshot backoff gate. If a background/periodic refresh had just failed, returning to the visible app could skip the promised immediate PostgreSQL refresh until the backoff expired.
- Added an explicit force option to the shared refresh helper. `visibilitychange` when returning to visible state and BFCache `pageshow` now bypass the retry delay, while retaining the in-flight guard. The normal 30-second poll still respects bounded exponential backoff; failed resumes therefore do not create overlapping refreshes or a rapid retry loop.
- Expanded frontend regressions to verify that both resume paths force the refresh and that the ordinary backoff gate remains in place.
- The first CI attempt (#782) caught stale test source selectors after the helper signature changed; the next attempt (#783) caught two remaining expectations for the old non-forced resume call. Corrected the source selectors and expectations without weakening the behavior checks.
- Final GitHub Actions run #784 (`50989681764`) passed all workflow stages: syntax, API, revision-aware client, audio, save recovery, shared mechanics/economy, frontend regression, navigation history, accessibility and Modern Light suites.
- Application commit: `ad988e7f53d22f6262f18f150757c733d82cb1ac`. Regression correction commit: `d1a71977e13ecc643254c6fee666f3e8d5b748a9`.
- Both existing Render services are LIVE on the final code/test commit `d1a71977e13ecc643254c6fee666f3e8d5b748a9`: frontend `dep-dcl1efbbc2fs73alb860`, API `dep-dcl1efajc0ss73eng3k0`.
- No game economy, player data, balances, Listing Points, referral eligibility, PostgreSQL schema/data, auth, secrets, or infrastructure settings changed. Direct public HTTP probing and physical Telegram WebView/device QA remain unavailable; no such tests are claimed.

## Continuation cycle — immediate authoritative refresh after Telegram WebView resume (2026-12-22)

- Reliability review found that Telegram may suspend JavaScript timers while the Mini App is backgrounded. The existing 30-second PostgreSQL snapshot poll could therefore leave the visible balance and energy state stale until the timer resumed and fired.
- Added a shared authoritative snapshot refresh routine with the existing in-flight guard and exponential retry backoff. The normal 30-second poll now uses the same routine.
- Returning to a visible document triggers an immediate read-only PostgreSQL snapshot refresh; BFCache restoration is also covered through `pageshow` when `event.persisted` is true. No gameplay write is retried and no client-side balance is promoted to server truth.
- Added a frontend regression test for the resume hooks, shared refresh, and backoff behavior.
- Initial CI run #779 and follow-up #780 caught only stale source-shape assertions after the refresh logic was extracted into a shared helper. Updated the regression suite to assert the helper's behavior and state adoption, and to accept formatted `pageshow` handlers. Final GitHub Actions run #781 (`50988710252`) completed successfully; the full workflow passed.
- Both existing Render services reached LIVE on the final application/test commit `a74a9703c5f637a666112c7c6aa0346b3864b124`: frontend `dep-dcl1bkp42hec7396qesg`, API `dep-dcl1bkp42hec7396qeog`.
- No physical iOS/Android Telegram WebView test was available, so device-specific resume behavior remains unverified. This is a read-only reliability change: no game economy, player data, balances, Listing Points, referral eligibility, PostgreSQL schema, auth, secrets, or infrastructure settings changed. CI run #781 passed on the prior application commit and both services were LIVE; the follow-up forced-resume implementation and final regression corrections are recorded below.

## Continuation cycle — repair profile settings CSS selectors (2026-12-22)

- Inspected the latest `tycoon-empire` branch, current development status, CI run #777, and both Render services. Latest pre-change branch head: `588c09a714469d49f07524797a9c0b56bdc58c85`; CI #777 passed; frontend and API were LIVE on the preceding documentation commit.
- Found two malformed selectors in the profile's inline stylesheet: `..sound-setting .sound-toggle` and `backup-panel` lacked valid class selectors. The checkbox styling rule was invalid, and the intended backup-panel top margin was being applied to an element selector rather than the class.
- Corrected the selectors to `.sound-setting .sound-toggle` and `.backup-panel`. Added a frontend regression test to prevent either malformed selector from returning.
- No gameplay logic, player state, economy, Listing Points, referrals, PostgreSQL schema, auth, secrets, or infrastructure settings changed.
- CI and Render verification for this cycle are pending. The GitHub push should trigger the existing workflow and automatic Render deployments.
- Next: verify CI and both Render deployments, then continue reliability/accessibility review from the current branch head.

## Continuation cycle — optional synthesized game audio (2026-12-22)

- Added `tycoon-empire/audio-feedback.mjs`: short synthesized Web Audio tones for taps, purchases, upgrades, resource trades, doctrine unlocks, daily rewards, quests and achievements. No third-party sound files or external audio requests are used.
- Added user controls to the Profile settings: sound on/off and a 0–100% volume slider. Preferences are stored locally as non-critical UI settings; English and Russian labels are included. Audio initialization is lazy and safe when Web Audio is unavailable or restricted, so game actions are never blocked by audio.
- Added six focused audio tests covering defaults, persisted preferences, sound patterns, muted/zero-volume behavior, unsupported Web Audio and resuming a suspended context. CI now runs the audio module syntax check and test file.
- GitHub application commit: `e8afed56e2d6e2d446a53562b3bd3895b3837692`. GitHub Actions run #777 (`50983460656`) completed successfully; all workflow steps passed, including API, frontend, accessibility, economy and audio tests.
- Render deployments for this commit both reached LIVE: frontend `dep-dcl0roe7bikc73al9rog`, API `dep-dcl0roe7bikc73al9rkg`.
- No backend action semantics, game economy, player data, PostgreSQL schema, Listing Points, referral eligibility, authentication, secrets or infrastructure settings changed. Public URL probing from the available browser environment was not successful, and real-device audio playback has not yet been verified in iOS/Android Telegram WebView.
- Next checks: verify audio and settings on physical iOS/Android Telegram clients; continue the reliability and accessibility audit without changing live player data.

## Continuation cycle — enforce request deadlines in older Telegram WebViews (2026-12-21)

- Reliability audit found that the client only enforced its request timeout when the WebView provided `AbortController`. Without that API, a stalled fetch could wait indefinitely and block the serialized gameplay action/session queue.
- Added a deadline enforced with `Promise.race` regardless of AbortController availability. When supported, the controller is still aborted to stop the underlying fetch/body stream; the existing timeout error classification is preserved.
- Added a regression test with AbortController explicitly unavailable and a never-resolving fetch, verifying that the request still rejects with `REQUEST_TIMEOUT`.
- GitHub Actions run #776 (`50854301210`) completed successfully; all 20 workflow steps passed, including syntax, API, revision-aware client, frontend recovery, accessibility and visual foundation tests. Frontend deployment `dep-dcklq6e0tbcc73e0vfeg` reached LIVE. API deployment `dep-dcklq6e0tbcc73e0vfag` was still `update_in_progress` at the last check; the previous API deployment remains LIVE until the new one finishes.
- No game economy, player data, Listing Points, referral eligibility, PostgreSQL schema, authentication, secrets, or infrastructure settings changed.
## Continuation cycle — recover malformed JSON action responses (2026-12-21)

- Extended ambiguous action-response recovery to include `INVALID_SERVER_RESPONSE`, raised when a successful HTTP response body cannot be parsed as JSON.
- The client now refreshes the authenticated authoritative snapshot and retries at most once using the same idempotency key. A committed first attempt is replayed safely; a request that never committed can be applied once. The existing second-failure reconciliation still prevents stale UI state without issuing a third write.
- Added a regression test that simulates a committed action followed by a truncated/malformed JSON response, verifies snapshot reconciliation, confirms the retry uses the same idempotency key and updated revision, and asserts exactly two write attempts.
- No game economy, player data, Listing Points, referral eligibility, PostgreSQL schema, authentication, secrets, or infrastructure settings changed. CI and Render verification for this cycle are pending.

## Continuation cycle — reconcile repeated ambiguous gameplay responses (2026-12-21)

- Extended the action recovery path for the second attempt: if the first request had an ambiguous network/timeout/revision outcome, the client refreshes the authoritative snapshot and retries once with the same idempotency key; if that retry is also ambiguous, it now refreshes the snapshot one final time before returning the original error.
- The client never sends a third write. This covers the case where the retry commits in PostgreSQL but its response is also lost, preventing the browser from remaining on an older balance/revision until a later refresh.
- Added a regression test that simulates both action responses being lost, verifies the final authoritative revision/balance is adopted, and asserts exactly two write attempts.
- GitHub application/test commit: `4d13fc86673ccce46c623df30b265a4e3ffde8c9`. GitHub Actions run #774 (`50852922028`) completed successfully; all workflow steps passed.
- Frontend deployment `dep-dckln17f3r2c73fht2fg` and API deployment `dep-dckln17f3r2c73fht2b0` both reached `live` on code commit `4d13fc86673ccce46c623df30b265a4e3ffde8c9`.
- No game economy, player data, Listing Points, referral eligibility, PostgreSQL schema, authentication, secrets, or infrastructure settings changed. Direct public HTTP probing and physical Telegram WebView/device QA remain unavailable from this environment.

## Continuation cycle — reconcile malformed successful action responses (2026-12-21)

- Reliability audit found that an HTTP-successful but incomplete action payload was rejected without refreshing the authoritative snapshot. If the server had committed the action before returning a malformed response, the browser could keep displaying an older balance until its next periodic refresh.
- The client now refreshes the authenticated PostgreSQL snapshot before surfacing `INVALID_ACTION_RESPONSE`. It does not retry the action or report a false success; if refresh fails, the original invalid-response error is preserved.
- Added a regression test simulating a committed action with a malformed HTTP-200 response and verifying that the authoritative revision and balance are reconciled.
- No server action semantics, idempotency rules, economy calculations, player data, Listing Points, referral eligibility, PostgreSQL schema, authentication, secrets, or infrastructure settings changed. CI and Render verification for this cycle are pending.

## Continuation cycle — enforce leaderboard rank/score consistency (2026-12-21)

- Extended client-side validation beyond rank numbering: returned scores must be non-increasing in rank order, and a ranked player's own row must be present with a score matching `playerTp`.
- Ineligible responses must contain no ranking rows and report a zero score; an eligible player without a rank must also report zero points. Tied scores remain valid because the API uses deterministic tie-breakers for sequential ranks.
- Added regression tests for ascending score anomalies, missing/mismatched player rows, inconsistent ineligible payloads, and valid ties/unranked states.
- This is defensive validation only: no server ranking formula, Listing Points award, eligibility, player data, PostgreSQL schema, economy, auth, secrets, or infrastructure settings changed. GitHub Actions run #772 (`50851648901`) passed successfully; all test steps completed. Frontend deployment `dep-dcklk0c9v7es73c5i8g0` and API deployment `dep-dcklk049v7es73c5i8c0` both reached LIVE on code commit `56c78783b7cb09e09da5494da34be4bb0d122739`. Direct public HTTP checks remain inaccessible from this environment; Telegram WebView/device QA remains outstanding.

## Continuation cycle — strict leaderboard payload consistency (2026-12-21)

- Reliability audit found that leaderboard response validation used JavaScript numeric coercion that treated `null` and blank strings as zero. It also accepted duplicate or descending rank rows, which could produce inconsistent leaderboard displays if a malformed response reached the client.
- Added explicit non-negative numeric validation that preserves the API's existing numeric-string compatibility while rejecting null/blank/non-finite values. Leaderboard ranks must now be strictly increasing and unique.
- Added regression cases for null and blank player totals, null entry totals, duplicate ranks, and descending ranks. Existing valid numeric-string API payloads remain supported.
- No leaderboard calculation, ranking eligibility, Listing Points, economy, player data, PostgreSQL schema, authentication, secrets, or infrastructure settings changed. CI and Render verification for this cycle are pending.

## Continuation cycle — reject incomplete authoritative balance payloads (2026-12-21)

- Reliability audit found that the browser client accepted any object as a game state. A malformed but HTTP-successful response such as an empty state object could therefore pass the transport layer and then be normalized by the UI into default values, visually replacing the player's real balance with zero.
- Tightened the shared server-game client contract: session, snapshot and action payloads must contain a finite, non-negative numeric coin balance as well as a valid non-negative revision. Invalid session/action responses are rejected and flow into the existing safe recovery path rather than being adopted.
- Added regression coverage for missing, negative, non-finite, and string-valued balances in session payloads, plus malformed action responses.
- No API contract, database schema, game economy, player data, balances, Listing Points, referral logic, authentication, secrets, or infrastructure settings changed.
- GitHub application/test commit: `b4b8b75b94611b3c95bb944ede15155ff4581d60`. GitHub Actions run #770 (`50845504299`) passed; all 23 workflow steps succeeded, including syntax, API, revision-aware client and frontend regression suites. Frontend deployment `dep-dckl5eu7bikc738dcjng` and API deployment `dep-dckl5em7bikc738dcjhg` both reached LIVE. Direct public HTTP checks and physical Telegram WebView/device QA were not available from this environment.

## Continuation cycle — reconcile uncertain action responses (2026-12-21)

- Extended the frontend's authoritative-state recovery path to cover request timeouts and malformed/incomplete action responses, in addition to network failures and revision conflicts.
- If an action may have reached PostgreSQL but its response is lost or unusable, the client now opens a fresh authenticated session and adopts the server state before reporting the outcome. A failed refresh does not replace the original error with a false success message.
- Added a regression assertion that all ambiguous action outcomes must use this reconciliation path. No action retry semantics, idempotency receipts, economy calculations, player data, PostgreSQL schema, Listing Points, referrals, authentication, secrets, or infrastructure settings changed.
- GitHub application/test commit: `d94376b91b174df16e78a6c7856f19f8df97fa36`. GitHub Actions run #769 (`50839031126`) passed; all 23 workflow steps succeeded, including the frontend regression and server-game-client/API suites.
- Both existing Render services deployed the application commit and reached LIVE: frontend `dep-dckkmd60tbcc739u60qg`, API `dep-dckkmd60tbcc739u60mg`.
- Direct public HTTP checks remain inaccessible from this inspection environment, and physical Telegram WebView/device testing remains outstanding. No direct HTTP or device-level verification is claimed.

## Continuation cycle — WebView-compatible idempotency key generation (2026-12-21)

- Reliability audit found that the browser client depended exclusively on `crypto.randomUUID()` for action idempotency keys. Older Telegram WebViews may expose Web Crypto without implementing `randomUUID`, causing every server-authoritative game action to fail before the request was sent.
- Added a compatibility generator: prefer `crypto.randomUUID()`; otherwise generate a UUID-shaped key with `crypto.getRandomValues()`; use a process-local monotonic/time/random fallback only when Web Crypto is unavailable. Idempotency keys are request identifiers, not authentication credentials; Telegram `initData` remains the authentication boundary.
- Preserved explicit custom key injection for tests/integrations and left server-side key validation and receipt handling unchanged.
- Added two executable regression tests: Web Crypto `getRandomValues` fallback and uniqueness of fallback identifiers in a WebView without Web Crypto.
- GitHub application/test commit: `48fbb32e652b6beff8d893d1b3f5c528bd3bbb94`. GitHub Actions run #768 (`50838617504`) passed; all 23 workflow steps succeeded, including API, revision-aware client, save recovery, frontend, accessibility and visual regression suites.
- Existing Render frontend deployment `dep-dckkle5bedkc73cg89m0` and API deployment `dep-dckkle5bedkc73cg89i0` both reached LIVE on the application commit. No database schema/data, player saves, balances, Listing Points, referrals, authentication rules, secrets, or infrastructure settings changed.
- Direct public HTTP checks and physical Telegram WebView testing remain unavailable from this inspection environment; no direct HTTP or device-level verification is claimed.

## Continuation cycle — scoped factory pinch-zoom protection (2026-12-21)

- Mobile interaction audit found that `touch-action: manipulation` suppresses double-tap zoom but still permits pinch gestures that begin on the factory control. This left the requested protection incomplete.
- Added a narrowly scoped `touch-action: pan-x pan-y` rule to the factory tap target only. Pinch zoom remains available elsewhere on the page; no global `touch-action`, `user-scalable=no`, or viewport scale restriction was introduced.
- Bumped the Modern Light stylesheet cache version to `0.1.4`.
- Added a regression test that checks the factory-only rule and verifies that the page remains zoomable outside that control. Existing tap, reduced-motion, contrast, and layout tests remain intact.
- GitHub application/test commit: `01f8eb8b8c12af78b6723a883b2f174adf297a4f`. GitHub Actions run #767 (`50837154012`) passed; all 23 workflow steps succeeded, including the Modern Light regression suite.
- Existing Render frontend deployment `dep-dckki0ou01pc73fgqtv0` and API deployment `dep-dckki0ou01pc73fgqtmg` both reached LIVE on the application commit. API startup logs confirm PostgreSQL ready, listener active on port 10000, and Telegram bot commands/webhook configured.
- No game mechanics, player saves, balances, Listing Points, referrals, PostgreSQL schema/data, authentication, secrets, or infrastructure settings changed. Physical iPhone/Android Telegram WebView gesture testing is still required to confirm device-specific behavior.

## Continuation cycle — reliable repeated toast announcements (2026-12-21)

- Fixed an accessibility edge case in the shared gameplay toast: consecutive identical messages could be ignored by some assistive technologies because the live-region text never changed. The toast now clears its text and inserts the latest message on the next animation frame; a pending stale frame is cancelled when a newer toast replaces it.
- Kept the existing concise `role="status"`, polite live-region and `aria-atomic="true"` semantics. Visual toast timing and game behavior are unchanged.
- Added an executable regression test with mocked animation-frame scheduling. It verifies repeated identical messages clear/reinsert, stale announcements are cancelled, the newest message wins, and the visual timeout is reset.
- No gameplay calculations, balances, player saves, PostgreSQL, Listing Points, referrals, authentication, secrets, or Render settings changed.
- The first CI run (#763) caught two stale test expectations (the old toast implementation matcher and an over-escaped extraction boundary in the new runtime test). Updated both assertions without weakening the behavior checks. Follow-up GitHub Actions run #764 (`50830963237`) passed: all 20 workflow steps completed, including the executable repeated-toast regression test and the full navigation/accessibility suite.
- Both existing Render services reached LIVE on the final code/test commit `5378403f30dbddef3c967e332bb5a933170c722b`: frontend `dep-dckk3iff3r2c739tgfvg`, API `dep-dckk3iff3r2c739tgfrg`. API startup logs confirm PostgreSQL ready, listener active on port 10000, and Telegram bot commands/webhook configured. Direct public HTTP probing and physical Telegram/VoiceOver/TalkBack QA remain unavailable; no such tests are claimed.

## Continuation cycle — atomic gameplay toast announcements (2026-12-21)

- Improved the existing gameplay toast live region with `aria-atomic="true"`, so assistive technology announces the complete concise status message rather than potentially announcing only a changed fragment.
- Added a regression assertion that checks the toast remains a polite status region and explicitly announces atomically.
- No game logic, economy, player saves, PostgreSQL, Listing Points, referrals, authentication, secrets, or Render settings changed.
- The first CI run (#759) caught one stale regression expectation that still matched the old exact toast markup; updated that assertion in follow-up commit `480e549b4d363ab8c54cb31a5527dbcf32700ca4`. A subsequent documentation-only tree update accidentally reintroduced the stale assertion; this was detected by CI #761 and corrected using the current branch tree. Final CI run #762 passed successfully on code/test commit `30a7287172e0f16f4136712f977ac2c79a803aff`; both services reached LIVE on that commit (frontend `dep-dckjutgm7kps73auen30`, API `dep-dckjutgm7kps73auemv0`). A final documentation-only commit records this verified state; automatic redeployment of that documentation update is tracked separately. Both existing Render services reached LIVE on the final branch commit `480e549b4d363ab8c54cb31a5527dbcf32700ca4` (frontend `dep-dckjtlou01pc73fflee0`, API `dep-dckjtlou01pc73fflea0`). Direct public URL/health probing was attempted but inaccessible from this inspection environment; no direct HTTP or Telegram WebView test is claimed.

## Continuation cycle — complete localized gameplay error coverage (2026-12-21)

- Audited every player-action error code emitted by `tycoon-api/game.mjs` against the frontend's centralized server-action feedback mapper.
- Added explicit player-safe handling for tap cooldowns and API rate limiting; mapped resource trade failures to the existing localized warehouse/stock/trade messages; mapped already-selected strategy and locked achievement cases to their relevant existing messages. Unknown catalogue/action identifiers now use a safe generic message, and server configuration/storage/origin failures use the server-unavailable message.
- Added Russian and English copy for the two new cooldown/rate-limit states.
- Expanded the navigation/accessibility regression suite to assert coverage of every gameplay action error code and key infrastructure/session failures, and to verify all required RU/EN message keys.
- GitHub application commit: `3051d5edd5c7928bfbdbb016e4ae5b2f1af4cd00`. GitHub Actions run #758 (`50827184406`) passed: all 20 workflow steps completed successfully, including syntax, API, save recovery, game mechanics, navigation/accessibility and Modern Light suites.
- Frontend Render deployment `dep-dckjqn8n74is73a9aj6g` and API deployment `dep-dckjqn0n74is73a9aj2g` both reached LIVE on the application commit. API logs confirm PostgreSQL ready, listener active on port 10000, and Telegram bot commands/webhook configured.
- Direct public HTTP checks of the frontend URL and API readiness URL were attempted but the inspection environment could not access either URL; no direct HTTP response or visual Telegram WebView test is claimed.
- No game balances, Listing Points, player saves, referral records, PostgreSQL schema/data, authentication rules, secrets, or infrastructure settings changed.

## Continuation cycle — localized server-action error feedback (2026-12-21)

- Fixed a user-facing reliability/UX defect: when a server action failed, the game displayed raw English technical messages from the API/client, even in the Russian interface.
- Added a centralized error-code-to-message mapper for authentication/session issues, timeouts, connectivity/invalid responses, insufficient funds, missing business ownership, depleted energy, incomplete/already-claimed rewards, and unmet unlock requirements. Unknown errors now use a safe localized fallback instead of exposing raw server text.
- Added six Russian/English translations and a regression test that checks the mapper, important error paths, both locales, and prevents raw `error.message` output from returning.
- GitHub application commit: `dbf0e4fc6b8ccc7fdff4d00b61575ce486695263`. GitHub Actions run #757 (`50825942678`) passed; all 20 workflow steps completed successfully, including syntax, API, save recovery, game mechanics, navigation/accessibility, and Modern Light suites.
- Frontend Render deployment `dep-dckjnmc9v7es73bqevs0` and API deployment `dep-dckjnmc9v7es73bqevo0` both reached LIVE on that commit. API logs confirm PostgreSQL ready, listener active on port 10000, and Telegram bot commands/webhook configured.
- No gameplay balances, Listing Points, player saves, referral records, PostgreSQL schema/data, auth rules, secrets, or infrastructure settings changed. Direct public HTTP/visual Telegram WebView testing was not performed in this cycle.

## Continuation cycle — contextual accessible action names (2026-12-21)

- Improved screen-reader names for the four resource-market controls so each announces the action, quantity, and specific resource rather than only “Buy 10” or “Sell all”.
- Strategy-selection controls now announce the strategy name and its current action state. Research controls identify the specific research being upgraded. Decorative resource/doctrine icons are hidden from assistive technology.
- Added matching Russian and English localization keys and regression coverage for all action types and both locales.
- No gameplay calculations, purchase rules, economy, player data, PostgreSQL, Listing Points, referrals, authentication, secrets, or Render configuration changed.
- Application-code commit: `005a7e4d456e59b4aad1d636c5ebf08da47c76cc`; test-fixture correction: `40cd99abbfcc2bf960748937b3bc014dd96028e7`. CI run #756 passed. Both existing Render services are LIVE on `40cd99abbfcc2bf960748937b3bc014dd96028e7`; API startup logs confirm PostgreSQL ready, listener active, and Telegram bot commands/webhook configured. Direct public HTTP probing from this inspection environment remains unavailable; no HTTP response or visual screenshot is claimed.

## Continuation cycle — concise leaderboard and referral announcements (2026-12-21)

- Removed polite live-region behavior from the full weekly/all-time leaderboard rows, Listing Points history, and referral milestone collection. These can contain multiple entries and should remain navigable content rather than being read in full whenever refreshed.
- Kept the concise weekly, all-time, and Listing Points status paragraphs as polite live regions; they already report loading, result summaries, and errors. The referral-link status remains available separately.
- Added regression coverage for all four collections and the three concise status announcements.
- No game logic, ranking calculations, Listing Points, referral eligibility, player data, PostgreSQL, authentication, secrets, or Render configuration changed.
- The first CI run exposed an incorrectly escaped test regex (the status assertion did not match the existing `aria-live` attribute). Corrected the assertion and tightened the earlier passive-dashboard regression check so it genuinely detects `aria-live` attributes. The initial run failed only because of the test assertion's escaping; the assertion was corrected and the previous passive-dashboard test was tightened. GitHub Actions run 754 (`50823019851`) then passed on commit `fe2832b2aad9cea82ec1f195651bb3fc1a1d1ad1`; all workflow stages succeeded, including the expanded navigation/accessibility suite (9/9). Both existing Render services deployed that commit and reached `live`: frontend `dep-dckjgivrm9kc73a10770`, API `dep-dckjgivgffes739vud8g`. API startup logs confirm PostgreSQL ready, listener active on port 10000, and Telegram bot commands/webhook configured. Direct public HTTP probing and physical Telegram/VoiceOver/TalkBack QA remain unavailable here.

# TYCOON EMPIRE — Development Status

## Continuation cycle — reduce repetitive screen-reader announcements (2026-12-21)

- Removed live-region behavior from five passive Business dashboards (resource inventory, resource market, production chains, doctrines, and synergies). These lists are rebuilt during normal game renders, including taps and purchases; announcing each entire list on every refresh could overwhelm screen-reader users.
- Kept the existing concise toast and save-status announcements intact. The lists remain available through normal screen-reader navigation; only unsolicited full-list announcements were removed.
- Added a regression test that checks all five containers and confirms the action toast remains a polite status region.
- No game calculations, economy, rewards, player saves, PostgreSQL, Listing Points, auth, secrets, or Render settings changed.
- Verification and deployment for this cycle are pending CI and both Render deployments.
 
Last verified application commit: `34ff3bbbe9907bd45ccca4f2e351dd8f7314b4e8` (2026-12-21 UTC)

Last updated: 2026-12-21 (UTC)

## Continuation cycle — business and quest accessibility (2026-12-21)

- Corrected a malformed business-upgrade button template: the localized action label had been concatenated into the opening tag instead of being placed in the button body. The control now renders a valid button with a contextual accessible name.
- Added contextual accessible names to business purchase/upgrade actions and quest/achievement claim controls in Russian and English.
- Exposed each business upgrade level as a semantic progressbar with min/max/current values; quest progress bars now identify the specific quest rather than all announcing the same generic label. Decorative quest icons are hidden from assistive technology.
- Added regression checks to the existing accessibility suite. Gameplay formulas, rewards, balances, server contracts, saves, PostgreSQL, Listing Points, auth, secrets and Render configuration remain unchanged.
- GitHub Actions run 751 (`50821266891`) completed successfully on commit `4d7dba6676c72abf368ef8a839e258c802402d8c`; every workflow step passed, including syntax, API, frontend/save/gameplay, Telegram navigation, the expanded accessibility suite, and Modern Light checks.
- Both existing Render services deployed `4d7dba6676c72abf368ef8a839e258c802402d8c` and reached `live`: frontend `dep-dckjcb8473hc73e7ms90`, API `dep-dckjcb8473hc73e7ms50`. API startup logs confirm PostgreSQL ready, listener active on port 10000, bot commands/webhook configured, and service live.
- Public HTTP probing of the frontend URL and API readiness URL remains inaccessible from this inspection environment; Render deployment status and API startup logs were verified, but no direct HTTP response or visual screenshot is claimed.


## Continuation cycle — accessible progress indicators (2026-12-21)

- Extended the screen-reader audit to the three key progress meters on Mine: energy, player level progress, and the recommended next business/upgrade.
- Added semantic progressbar roles with explicit labels, 0–100 bounds, and live `aria-valuenow` values. Energy and level progress now update their accessible values alongside the visible bars; the recommended-goal meter updates on both purchase/upgrade paths and reports 100% when all current goals are complete.
- Kept the visible UI and game calculations unchanged. No gameplay rules, economy, player saves, PostgreSQL schema/data, Listing Points, auth, secrets, environment variables, Render settings, or paid infrastructure were changed.
- Added regression assertions to the existing navigation accessibility suite. The existing CI workflow already syntax-checks and runs that suite.
- The first CI attempt exposed a tree-construction mistake that dropped the frontend markup from the follow-up commit. Restored the intended frontend change on top of the actual current branch tree; the failing test prevented release of the incomplete tree.
- GitHub Actions run 749 (`50820087032`) completed successfully on commit `a070a7f52b263c28178e068049cec64af565df21`; all workflow stages passed, including syntax checks, API tests, frontend/save/gameplay suites, Telegram navigation, the expanded accessibility suite (5/5), and Modern Light checks.
- Both existing Render services deployed `a070a7f52b263c28178e068049cec64af565df21` and reached `live`: frontend `dep-dckj9g0u01pc73feh7h0`, API `dep-dckj9g0u01pc73feh7d0`. API startup logs confirm PostgreSQL ready, listener active on port 10000, bot commands/webhook configured, and service live.
- Physical VoiceOver/TalkBack and Telegram WebView verification remain outstanding.

## Previous verified application baseline

- Application-code commit: `5a6494eeb71308ec2480f6fbf60fcbfb291af202`.
- GitHub Actions run `50818210382` completed successfully: 20/20 workflow steps; API, frontend, save recovery, shared mechanics/economy, Telegram history, navigation accessibility, and Modern Light checks passed.
- Public HTTP/health probing remains unavailable from this inspection environment; no direct HTTP response or visual screenshot is claimed.

### Next priorities

1. Confirm CI for accessible progress indicators and verify both Render deploys.
2. Continue semantic accessibility checks for non-text status and business/quest controls.
3. Complete physical Telegram WebView and VoiceOver/TalkBack QA.


## Continuation cycle — tolerate restricted WebView storage during locale startup (2026-12-22)

- The startup audit found that audio preferences already obtained `window.localStorage` inside a guarded `try/catch`, but locale initialization accessed the same browser property directly. In privacy-restricted or sandboxed WebViews, that property getter can throw a `SecurityError` and abort the entire frontend module before the game can start.
- Locale initialization now reuses the already guarded storage handle. If storage is unavailable, the locale controller's existing safe fallback still selects Telegram/browser language and continues to support an in-memory language switch for the current session.
- Added a frontend regression test ensuring locale startup cannot reintroduce the unguarded storage getter.
- This change does not alter server-authoritative game state, player saves, balances, Listing Points, referrals, PostgreSQL, authentication, secrets, or Render infrastructure.
- Regression-test correction: the first two CI attempts exposed over-escaped test regexes (not an application-code failure); corrected the assertions and reran the complete workflow.
- GitHub Actions run #790 (`50992955893`) passed: syntax checks and all 22 test stages, including API, client recovery, snapshot coordinator, frontend regressions, navigation/accessibility, and visual foundation.
- Final application/test commit: `54b8bd2f63daf416d77d14eca08ff1760559f754`. Both existing Render services reached LIVE on that commit: frontend `dep-dcl1nvbtqb8s738n9j10`, API `dep-dcl1nvbfqqfc738fqlf0`.
- Public HTTP endpoint probing and physical iPhone/Android Telegram WebView verification remain unavailable from this environment; no direct endpoint or device-level success is claimed.
- Next: continue auditing browser storage and session recovery paths, then add integration-level tests where the current CI harness permits.



## Continuation cycle — pause energy regeneration while tapping (2026-12-22)

- Changed authoritative server energy accrual so every tap starts a fresh two-second regeneration delay. Energy does not increase during active tapping or during the two seconds after the most recent tap; after that, it restores at 10 units/second (plus the existing Power research bonus), capped at 10,000.
- Applied the same rule to the browser fallback and energy display, so the visible meter follows the server rule rather than showing premature regeneration.
- Added server regression coverage for the exact two-second boundary, one second of subsequent regeneration, and repeated taps restarting the delay. Existing tap-speed behavior and non-tap rate limits are unchanged.
- No player rows, balances, Listing Points, referral data, PostgreSQL schema, secrets, or Render infrastructure were modified.
- GitHub Actions run #795 (50995155304) passed. Frontend deployment dep-dcl1ucm7bikc73amnmsg and API deployment dep-dcl1ucm7kps73amnmog both reached LIVE on ef205601c98a2bba5eda489d19ed02552685444.

## Continuation cycle — screenshot-driven Mine screen polish (2026-12-22)

- Reviewed the supplied iPhone Telegram Mini App screenshot against the actual deployed frontend source and CSS cascade.
- Found that the general Modern Light button fill was also being applied to the factory image button. Added a more specific factory-only override so the SVG artwork remains transparent, without changing its tap target, hit animation, progression layers, or local gesture handling.
- Restyled the top brand/profile row as a light, bordered surface with explicit readable text and profile-chip colors. Added a visible keyboard-focus treatment to the factory control.
- Bumped the Modern Light stylesheet cache version to 0.1.5.
- Added visual regression assertions for the final factory override and the top header contrast. The first CI attempt (#796) correctly caught that the test matched an earlier touch-action-only rule instead of the final override; tightened the test to inspect the last matching selector. GitHub Actions run #797 (50996541918) then passed all workflow stages.
- Updated the RU/EN energy helper text to explain that regeneration begins two seconds after the last tap; added a localization regression test. GitHub Actions run #798 (50996727612) passed all workflow stages (26 successful job steps).
- Final application/test commit: 6eacdbc4713416653657900e4b1d314513cfbd44. Both existing Render services reached LIVE on this commit: frontend dep-dcl22qbtqb8s738npf60, API dep-dcl22qbtqb8s738npf20.
- No game balance, player saves, Listing Points, referrals, PostgreSQL schema/data, authentication, secrets, or Render infrastructure settings changed.
- Public HTTP probing and physical iPhone/Android Telegram WebView verification remain unavailable from this environment; the screenshot-driven CSS fix is covered by source-level regression tests, but a fresh device screenshot is still needed to confirm its exact rendered appearance.


## Continuation cycle — iOS factory SVG compatibility (2026-12-22)

- Reviewed the second user-provided iPhone Telegram screenshot. The brand/header fix is visible, but the main factory building was missing while SVG elements outside the filtered group and separate HTML progression overlays remained visible.
- Identified the SVG group-level `filter="url(#shadow)"` as the likely iOS WebView rendering incompatibility. Removed the SVG filter from the main factory group; the existing CSS drop-shadow on the image continues to provide depth without requiring SVG filter primitives.
- Added a regression test that rejects a filter on the factory's main SVG group and verifies that the frontend still applies the CSS image shadow.
- The initial CI run #799 failed because the first version of the new assertion checked the wrong stylesheet variable. Corrected the test to inspect the inline frontend CSS. CI run #800 (50997904654) passed.
- Functional commit: e2b5806829f1d29edecc4c8b86dd93b0687e67e4. Both existing Render services reached LIVE: frontend dep-dcl262gu01pc73en5r20 and API dep-dcl2628u01pc73en5qtg.
- No player data, balances, energy, Listing Points, referrals, PostgreSQL schema, secrets, or infrastructure settings changed.
- A new Telegram WebView screenshot is still needed to confirm the actual iPhone rendering; CI validates source behavior but does not replace physical-device visual QA.


## Continuation cycle — bounded factory tap feedback (2026-12-22)

- Reviewed the latest iPhone screenshot: the full factory body, roof, windows, progression overlays, and shadow are now visible in Telegram's iOS WebView. The SVG compatibility fix is visually confirmed on the user's device.
- Audited the high-frequency tap feedback path because tap cooldowns and tap-specific rate limits have intentionally been removed. Previously, every accepted tap created one reward element, six spark elements, and seven removal timers. Under an aggressive clicker this caused avoidable DOM allocation and timer churn.
- Reworked the feedback renderer to lazily create one reward element and a fixed six-spark pool, then restart their CSS animations on subsequent taps. The factory hit class now clears on the image animationend event instead of scheduling a timeout for every tap.
- Respects the reduced-motion preference by skipping the hit animation. Changed the final factory button containment from `layout paint` to `layout`, preserving layout isolation without clipping the floating reward and spark effects outside the button bounds.
- Added frontend regression coverage for bounded node reuse, no per-tap timers, animation-end cleanup, reduced-motion handling, and the final factory containment rule.
- The first three CI attempts exposed test-maintenance issues (an obsolete dataset assertion, escaped newlines in the test edit, and a selector that matched an earlier CSS rule). Those assertions were corrected. GitHub Actions run #806 (50999101232) passed with all 26 steps successful.
- Functional frontend commit: fd08c3966a857baa108a9662426914a6adfd373d. Final test-alignment commit: 152ea413848347a24875df1f6812e92cad0d59c0. Both Render services reached LIVE on the final commit: frontend dep-dcl29cqjnfac73bp7el0 and API dep-dcl29cijnfac73bp7e10.
- No server tap policy, rewards, player saves, balances, energy rules, Listing Points, referrals, PostgreSQL schema/data, authentication, secrets, or Render infrastructure settings changed.
- Actual high-speed clicker behavior still needs a device-side stress test; CI confirms the DOM feedback pool is bounded but cannot measure Telegram WebView performance on the user's iPhone.


## Flagship factory art replacement (2026-12-22)

- Replaced `tycoon-empire/assets/empire-factory.svg` in the existing game with a self-contained, detailed isometric industrial campus illustration. The new scene uses connected production halls, layered steel/concrete facades, illuminated panoramic and side windows, integrated exhaust stacks, silver connected pipework, rooftop HVAC/skylight equipment, safety rails, loading bay, tanks, landscaped platform and restrained warm industrial lighting.
- Preserved the existing image path, 300×320 viewBox, tap target, hit animation, factory-stage overlays, server gameplay logic, and energy/tap rules. No HTML layout or gameplay/economy code changed.
- Kept the asset vector-only and dependency-free (no external image URLs, fonts, scripts, or embedded raster image), suitable for responsive rendering and small transfer size.
- Added a dedicated frontend regression test for the SVG viewBox, accessible title/description, key industrial scene components, filters, and self-contained asset constraint.
- The first CI run #808 found a false-positive in the new test: it treated the required SVG XML namespace URL as an external asset. Narrowed the assertion to external image/href/src references. CI run #809 passed with all 26 steps successful.
- Functional asset commit: 919c50af214e622a910f2060dfe658d9dcf290f5. Test commit: ec22588bbcc6406384fda94144f1d05bf3f4339d. Corrected test commit: 209218487d818b04a766b8a4727663b451a87019.
- Render frontend deployment for the corrected test commit reached LIVE. API deployment was still updating when this entry was written; confirm final service state before claiming both are live.
- This is a new production-oriented vector illustration, not a photorealistic 3D render. Actual appearance/performance verification in Telegram iOS/Android WebView remains necessary; automated tests do not replace device QA.
- No database/player/economy/Listing Points/referral data, authentication, environment secrets, or Render infrastructure settings changed.


## Factory composition correction — remove legacy duplicate overlays (2026-12-22)

- Audited the live factory composition after the user reported that the deployed result did not match the intended visual. The current flagship SVG already contains its own complete production campus, including the elevated service wing, exhaust stacks, tanks, pipework and landscaped base.
- Found that older HTML/CSS progression overlays were still layered over the new illustration: a separately drawn factory extension and chimney were added at player levels 3 and 7. These detached shapes duplicated architecture already present in the authored SVG and could make the final scene look unlike the approved source artwork.
- Removed those obsolete overlay elements and their CSS. Kept the existing level-stage state and its subtle image treatment, so progression remains connected to player level without drawing extra geometry over the factory.
- Updated the frontend regression test to assert that the full illustration remains the sole source of factory geometry and that level stages only enhance the image.
- Current live branch head before this correction: 8e4b449001999d3fecb97418e306647a0e68b23c. The current CI run #811 passed; both Render services were LIVE on that commit before this change.
- The SVG itself remains a stylized isometric vector illustration, not photorealistic 3D. This correction removes an identified composition mismatch; it does not claim that the art direction is now approved or final.
- No server gameplay logic, player saves, balances, energy, Listing Points, referrals, PostgreSQL data, authentication, secrets or Render infrastructure settings were changed.


## Tap feedback rendering optimization (2026-12-22)

- Audited the rapid-tap visual feedback path after removing the tap cooldown and tap-specific request limiter.
- Found that the bounded seven-node pool still forced a separate synchronous layout read for the reward label and each of six sparks on every tap. At high tap rates, repeated forced reflows could unnecessarily block the Telegram WebView main thread.
- Changed the effect restart to toggle the shared hit/feedback classes and perform at most one layout read for the whole effect group. The reward label and six sparks are restarted together; the existing bounded node pool remains in place.
- Added a dedicated feedback-active lifecycle: the class is cleared when the reward animation ends. Reduced-motion preferences remain respected.
- Updated the frontend regression test to assert one-or-zero layout reads per tap feedback, bounded DOM creation, no per-tap timers, and both effect animation hooks.
- No tap acceptance, reward, energy, server validation, idempotency, purchase/reward protection, player save, balance, Listing Points, referral, database, authentication or infrastructure behavior was changed.
- This is a rendering efficiency improvement, not a benchmark claim. Real-device high-rate tap performance still requires physical iPhone/Android WebView profiling.

- Follow-up CI #813 exposed two older source-shape assertions that still expected the previous per-node animation restart implementation. The actual new one-layout-pass implementation passed its dedicated regression test; updated the two legacy assertions to verify the shared class restart instead. No production-code change in this follow-up.

- CI #814 revealed that the production HTML blob had not incorporated the first batched-animation edit because the tree was built on an outdated base tree. Re-applied the production edit against the current branch head and aligned the older assertions. The initial CI #813/#814 failures were caught before completion; the corrected run is the release gate.


## Snapshot refresh callback isolation (2026-12-22)

- Continued the authoritative save/recovery audit and found a subtle state-classification bug: if the snapshot request succeeded but the UI's `onSuccess` callback threw, the coordinator's shared promise chain treated the callback exception as a network refresh failure.
- That could incorrectly increment exponential backoff and delay the next ordinary synchronization even though the server snapshot had already been fetched successfully.
- Isolated the UI callback from the refresh result: a successful server read now resets backoff and records its success timestamp regardless of a presentation callback exception. Actual refresh failures still use the existing bounded backoff and failure callback.
- Added a regression test that deliberately throws from `onSuccess` and verifies that the successful read is not reclassified, failure feedback is not emitted, and the next refresh remains available.
- No game state, player records, balances, energy, Listing Points, referrals, PostgreSQL schema/data, authentication, secrets, or Render infrastructure changed. CI and both Render deployments are the release gate.


## Telegram referral launch-source hardening (2026-12-22)

- Continued the referral attribution audit and found that the launch-parameter reader accepted arbitrary short URL values and checked them before Telegram's signed `initData.start_param`.
- A malformed or conflicting URL query parameter could therefore shadow a valid signed Telegram payload and cause a legitimate invitation to be missed.
- The reader now prioritizes Telegram's signed initData value, accepts only the referral-token shape currently supported by the API, rejects malformed query values, and continues to fall through to a valid referral value in another supported query key.
- Added regression coverage for a malformed query preceding a valid referral, a valid but conflicting URL value versus signed initData, and arbitrary non-referral launch strings.
- Referral attribution remains server-verified with the existing HMAC; no client-supplied inviter is trusted. No referral rows, player records, balances, Listing Points, PostgreSQL schema, bot token, or Render settings were modified.


## Continuation cycle — avoid duplicate Telegram start messages after ambiguous network failures (2026-12-22)

- Reliability review found that the shared Telegram Bot API retry loop retried every method after a network error, including `sendMessage`. If Telegram accepted a message but the response was lost, retrying the non-idempotent call could send duplicate Start messages.
- Limited retries to idempotent bot configuration calls; `sendMessage` now makes one attempt and returns an explicit failure if its outcome is ambiguous. This avoids the API process multiplying a potentially delivered message. A Telegram webhook retry after an ambiguous upstream result remains a separate distributed-delivery edge case and is not claimed to be fully eliminated.
- Added a regression test that simulates a dropped `sendMessage` response and verifies the API does not issue repeated sends.
- No player data, balances, Listing Points, referral attribution, database schema, authentication, secrets, or Render configuration changed.
- The first implementation commit exposed a missing retry-count declaration in CI run #822; corrected it immediately in commit `3061be7f71d33af31544880bbd66cf7c5ec40706`. Final CI run #823 (`51006460555`) passed every workflow step. Frontend deployment `dep-dcl2ts0n74is73cmddhg` and API deployment `dep-dcl2tron74is73cmdddg` both reached LIVE on the final code commit.


## Telegram webhook input validation — reject malformed chat identifiers (2026-12-22)

- Hardened the bot command boundary so malformed Telegram-like update payloads cannot trigger outbound Bot API calls with empty, fractional, non-finite, zero, exponent-form, or unsafe-integer chat identifiers.
- Preserved valid positive private-chat IDs and negative group/supergroup IDs within JavaScript's safe integer range, including integer-string representations.
- Added regression coverage for malformed identifiers and valid private/group cases.
- CI run #824 (`51007841455`) passed all workflow steps. Frontend deployment `dep-dcl31fbbc2fs73anf55g` and API deployment `dep-dcl31f3bc2fs73anf510` both reached LIVE on the code commit. No player data, balances, Listing Points, referral records, schema, credentials, or Render settings changed.
