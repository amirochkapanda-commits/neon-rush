# TYCOON EMPIRE

Mobile-first Russian incremental business tycoon. Current frontend version: **0.9.29**.

## Implemented gameplay
- Responsive single-page interface with five sections: Home, Business, Tasks, Rating, Profile.
- Home screen uses a compact two-metric summary, level progress and one dynamic next-step recommendation; lifetime statistics remain in the profile.
- Tap-to-earn economy, eight business types, rising purchase prices and passive income.
- Up to five upgrade tiers per business; each tier adds 45% to that business's income.
- Corporate research tree:
  - Automation: +10% passive income per research level.
  - Marketing: +2 coins per tap per research level.
  - Logistics: +1 supplier capacity per research level. Offline income is hard-capped at 5 hours for every player; the limit is shared by browser and API.
- Offline earnings with a strict 5-hour maximum cap. The shared accrual and resource-simulation modules also clamp their own input, so passing a larger duration cannot bypass the limit. Browser and API use the same constant; research cannot increase the cap.
- Daily reward streak: rewards rise from 75 to 200 in-game coins. The browser and API use the same UTC day boundary and streak calculation.
- Only offline income earned since the current UTC midnight counts toward today’s earned-coins quest, while the full eligible offline amount is still credited to the balance.
- Five daily quests and eleven claimable achievements with one-time coin rewards, including first milestones and a seven-day daily reward streak. Client and server share the level curve and achievement criteria.
- Local browser save with state validation, safe numeric bounds and legacy-save migration. Saved clock watermarks never move backwards when the device or server clock is adjusted, preventing duplicate passive-income accrual. Timestamp values must be safe integer milliseconds; malformed fractional and unsafe values are rejected.
- Automatic two-slot save rotation: keeps the current and previous valid progress snapshots, restores the previous copy if the current record is corrupted, and clears both copies on an explicit reset.
- Manual save export to a JSON backup and validated restore from a TYCOON EMPIRE backup file. Restore is transactional: the active session changes only after the new snapshot is written successfully.
- Visible local-save status; storage write failures are surfaced instead of being silently ignored. Reset writes a fresh primary snapshot before clearing the previous recovery copy.
- Telegram WebApp SDK bootstrap for preview/demo mode.
- Completed daily quests disappear after their reward is claimed; completed-but-unclaimed quests remain visible until collected.
- All business, upgrade and research purchases are located in the Business tab. The Home next-step action navigates to and highlights the recommended business without purchasing from Home.
- Telegram referral flow: personal links use a server-issued HMAC-signed start parameter in the form `ref_<telegram_id>_<signature>`. With a configured Mini App short name, links use Telegram's `startapp` deep-link format; without one, the bot's `/start <signed-payload>` handler forwards the token to its inline Mini App launch button. The API verifies the server signature and records attribution only when a new Telegram account creates its first server-side player row and the inviter already exists. Real-account Telegram end-to-end verification and BotFather Main Mini App configuration remain launch checks.

## Visual direction — Founder's Ledger (0.8.0)
- Original art direction inspired by a private-capital ledger: mineral green surfaces, warm ivory typography, aged-brass accents, ruled dividers and restrained geometric detailing.
- IBM Plex Sans / Mono and Playfair Display establish distinct functional and editorial type roles.
- The home capital panel, action controls, business portfolio, task lists, leaderboard, profile and bottom navigation share the same visual language.
- Avoids generic neon-glass gradients and excessive card shadows while preserving the existing compact mobile-first information hierarchy.

## Visual refinement — Ledger folio system (0.8.1)
- Portfolio businesses, research, daily quests and achievements receive separate editorial numbering and aligned folio rails instead of repeated generic icon tiles.
- Daily reward uses a compact dispatch-ticket composition; leaderboard and profile surfaces share the ledger's ruled, restrained visual language.
- Navigation and task controls retain mobile touch targets and safe-area spacing.

## UX direction
- The home screen prioritizes balance, passive income and one clear tap action.
- Advanced resource, market, production-chain and doctrine panels are grouped into a collapsed-by-default section to avoid overwhelming new players.
- Business payback estimates are available inside each compact business card instead of taking up permanent space.
- The home screen's next-step action recommends an affordable business, a business purchase to save toward, or an available upgrade. It reuses existing purchase, upgrade and tap actions.

## Current production boundaries — real Telegram launch checks remain
- Telegram Web App sessions are verified server-side against the bot token; game sessions and actions use PostgreSQL-backed server state when launched with valid Telegram `initData`.
- Browser preview mode remains local-only. Existing divergent legacy browser saves are not silently imported into the server economy.
- Weekly and all-time leaderboards are backed by server records; real-account gameplay, referral attribution and leaderboard behavior still require end-to-end testing inside Telegram.
- Personal invite links use Telegram Mini App `startapp` deep links. BotFather must have the Main Mini App configured to the published frontend URL; that account-level BotFather setting cannot be verified or changed from the repository.
- No separate long-polling bot worker is required for the Mini App launch flow. The bot is the Telegram entry point; the Mini App authenticates and communicates with the API.
- No token, wallet, exchange listing, cash-out, or real-money reward. In-game coins have no cash value.

Do not describe the game as publicly launch-ready until the BotFather Main Mini App setting and real Telegram account flows have been verified.

## Automated checks completed in an isolated DOM test harness
- JavaScript syntax parsing.
- Core interaction smoke tests for taps, business purchases, upgrades, quests and daily rewards.
- Two-day daily reward streak continuity test after app restart.
- Research unlock, cost deduction and effect checks.
- Backup export, restore into a separate clean session, and rejection of an invalid backup without changing the current save.
- Automated storage tests for snapshot rotation, corruption recovery, missing/corrupt saves, quota errors and explicit reset.
- Shared achievement criteria, UTC daily-cycle and clock-rollback rules, level-boundary and streak milestone tests, plus API tests for one-time server-calculated reward claims and offline quest progress.

These tests do not replace testing on real iOS/Android devices, inside Telegram, or under load.

## Manual smoke-test checklist
1. Open the home page and navigate through all five tabs.
2. Tap to earn; verify balance, lifetime earnings and daily tap progress increase.
3. Buy a kiosk; verify passive income begins increasing the balance.
4. Buy a business upgrade; verify its tier rises and displayed income increases by 45%.
5. Attempt an upgrade without owning the business or without enough coins; it must not spend coins.
6. Reach level 2 and research Marketing; verify the tap reward increases by 2.
7. Reach level 3 and research Automation; verify passive income increases by 10%.
8. Research Logistics; verify supplier capacity increases while the offline-income cap remains exactly 5 hours.
9. Claim a daily quest only after its target is reached; verify it cannot be claimed twice.
10. Claim the daily reward on two consecutive days; verify the streak and reward increase and persist after reload.
11. Export a backup; verify a JSON file is created.
12. Import the backup; verify the progress is restored after confirmation.
13. Try an invalid JSON file; verify that the existing save remains unchanged.
14. Reload the page; verify local progress and research are restored.
15. Reset progress only after confirming the browser prompt.
16. Open the app in Telegram test context; verify safe-area layout and navigation.

## Deploy
Render Static Site:
- Branch: `tycoon-empire`
- Build command: `echo "No build step required"`
- Publish directory: `tycoon-empire`
- Auto-deploy: enabled on commits to this branch.

This remains a frontend prototype. A successful static-site deployment does not prove that every interaction works on every device, and it does not replace backend or security testing.


## 0.7.7 reliability update
- Enforced the five-hour offline ceiling inside the shared passive-accrual helper, including its default and explicit cap argument.
- Enforced the same ceiling inside resource simulation so inventory and production cannot advance beyond the amount of time eligible for offline accrual.
- Added regression coverage for omitted/oversized cap values and resource simulation beyond five hours.


## 0.7.9 navigation and screen motion
- Added a restrained, reduced-motion-aware entrance transition when switching between the five main screens.
- Preserved each tab's scroll position when navigating away and returning, instead of always resetting the user to the top.
- Connected each navigation button to its controlled screen with `aria-controls`.


### 0.7.9
- Prevents mobile double-tap zoom during rapid gameplay interactions with `touch-action: manipulation` on the document root; pinch-to-zoom remains available for accessibility.


## Visual refinement — Identity lock (0.8.2)
- Consolidates the final surface, text, divider and accent tokens around the mineral-green / ivory / aged-brass palette; the body font now consistently uses the loaded IBM Plex Sans family.
- Reworks the wordmark into a framed typographic monogram and adds a restrained folio identifier to the capital statement.
- Replaces generic emoji in the primary metric row, daily reward and leaderboard empty state with a compact typographic symbol system.
- Aligns the browser theme color and Telegram header/background colors with the actual Founder's Ledger surface.


## Visual refinement — Sector seals (0.8.3)
- Replaces hidden generic business emoji and repeated number-only markers with eight bespoke line-art sector emblems: kiosk, market, workshop, restaurant, factory, technology, real estate and space.
- Each emblem shares an engraved brass stroke language, with a compact folio index attached to its frame.
- Business actions use the tactile brass/graphite control treatment; section headings use the editorial serif face.


## Visual architecture — Layered Ledger (0.8.4)
- Organizes the existing visual system into explicit CSS cascade layers: foundation, Founder's Ledger, folio collections, identity lock, sector seals and progression details. This preserves the established appearance while making future changes intentional and reducing accidental style collisions.
- Business upgrade progress now reads as a five-step instrument: subtle engraved dividers clarify the five upgrade tiers without adding labels, panels or visual clutter.
- Keeps the established mineral-green / ivory / brass art direction and all existing gameplay behavior.


## Visual refinement — Empire Register (0.8.5)
- Gives the Leaders screen its own editorial identity: a restrained register masthead, TP seal, numbered weekly and all-time record sections, and a clearly separated inactive-system notice.
- Replaces the generic stack of identical information panels with ruled ledger sheets and compact index labels while preserving the existing league rules and TP explanations.
- Keeps the inactive leaderboard state explicit; no placeholder players, invented ranks or fabricated totals are shown.
- Adds a dedicated CSS cascade layer scoped to the Leaders screen, preserving the shared Founder's Ledger design language and existing game behavior.


## Visual refinement — Owner's Dossier (0.8.6)
- Recasts the Profile tab as a personal ownership record with a folio masthead, restrained owner seal and an identity plate, distinct from the Empire Register used for competitive records.
- Turns lifetime earnings, taps, business acquisitions, research levels and current income into a numbered ledger with clear typographic priority instead of a generic settings-card stack.
- Separates local archive status, manual backup controls and the destructive reset action into distinct, clearly labeled zones. Existing save, export, import and reset behavior is preserved.
- Keeps the profile honest about device-local storage; it does not imply a verified Telegram account, cloud save or cross-device synchronization.
- Adds a dedicated responsive `dossier` cascade layer scoped to the Profile tab.


## Visual refinement — Research Register (0.8.7)
- Gives corporate research a dedicated R&D register masthead and a restrained research seal, separating long-term technology investment from the business acquisition list without creating another navigation tab.
- Keeps the existing R.01/R.02 folio numbering and replaces the generic card appearance with quiet ruled ledger entries.
- Adds a three-step tier instrument to each research entry, driven by its existing research level and maximum; this makes progress legible before and after purchase without changing costs, unlocks, effects, or purchase behavior.
- Preserves the existing research IDs, buttons, event delegation, and advanced resource disclosures. Adds a dedicated responsive `research` CSS layer scoped to the Business screen.


## Visual refinement — Empire Holdings (0.8.8)
- Replaces the generic Business-tab heading and three rounded metric cards with a bespoke Empire Holdings register: editorial masthead, numbered seal and a compact ruled summary strip.
- Reframes the business catalogue as one continuous asset register rather than a stack of interchangeable cards. Sector emblems, acquisition controls, upgrade controls and the five-step instrument remain intact.
- Adds concise state labels derived from existing game state: locked by level, available to acquire, or already held. This improves scanning without inventing new game data or adding another mechanic.
- Keeps the home-screen business preview compact and confines the new register treatment to the full Business tab. Existing purchase, upgrade, financial disclosure and event-delegation behavior is preserved.
- Adds a dedicated responsive `portfolio` cascade layer and regression coverage for the register structure and state labels.


## Visual direction — Empire Arcade (0.8.9)
- Replaces the overly formal Founder's Ledger presentation with a warmer, game-first identity: deep olive-charcoal, vivid lime, restrained tangerine and bold Outfit typography.
- Rewrites screen labels into short, player-facing Russian. Removes register/department/owner-record language from primary navigation and key screen headings.
- Gives the capital hero, progression goal, business actions, daily reward and navigation a more tactile, playful silhouette while retaining the existing game mechanics and mobile touch behavior.


## Visual refinement — Empire World (0.9.1)
- Rebuilds the Home screen capital hero around an original inline vector skyline, giving the game a recognizable world-building motif instead of a generic abstract glow.
- Rebalances the hero so capital, passive income and level stay readable while the city illustration occupies the visual background. A restrained beacon animation signals a living world and respects reduced-motion settings.
- Replaces two repeated metric cards with a compact split strip, giving the main screen a calmer rhythm and more room for the next action.
- Recasts the tap control as a minted geometric token with tactile feedback, while preserving the existing tap action and accessibility label.
- Tightens dynamic next-step copy so it explains what to do in plain language. No economy values, progression rules, purchase behavior, or five-hour offline cap changed.


## Visual refinement — Living Holdings (0.9.2)
- Rebuilds the eight business entries as distinct illustrated holdings, replacing the repeated small line-icon treatment with original sector vignettes for the coffee kiosk, market, workshop, restaurant, factory, technology company, business center and space corporation.
- Gives each sector a restrained accent drawn from the shared olive/lime world palette. The card frame, status, income and action hierarchy remain consistent, while the illustrated subject carries the identity.
- Simplifies acquisition actions: unowned businesses show one primary opening action; owned businesses show another acquisition plus an upgrade action; fully upgraded businesses show a compact max-level state. This removes inactive upgrade buttons from unowned entries without changing the existing action handlers.
- Makes the five-level upgrade track visible only when the player owns that business, reducing noise in the early game.
- Keeps affordability, unlock level, purchase cost, upgrade cost, ownership count and payback disclosure bound to the existing game state. No balance, cost, income, progression or offline-earnings rules changed.
- Refines small-screen card columns and visible focus states. Home preview continues to use the same render path and retains its compact layout.


## Visual refinement — Living Districts (0.9.3)
- Refines all eight original business illustrations into richer miniature storefronts, workspaces, industrial buildings, towers and a launch vehicle. Each retains its own sector silhouette and palette accent.
- Adds a restrained inner frame, atmospheric highlight and grounded baseline so the illustrations feel like tiny places in the same game world rather than generic app icons.
- Tightens business status language to short, readable states: locked, available and operating. The acquisition action is shorter for businesses the player already owns.
- Keeps every existing purchase and upgrade data attribute, unlock/affordability rule, income display, upgrade tier and payback disclosure intact.
- No economy, balance, unlock, progression or five-hour offline cap values changed.


## Visual refinement — City Districts (0.9.4)
- Reworks the business catalogue from repeated rounded cards into a continuous district list. Each business illustration reads as a small place along one shared city street, separated by quiet rules rather than interchangeable containers.
- Gives the portfolio header a warmer city-building identity and a simpler progress strip. Replaces formal portfolio language with direct player-facing copy: “Город растёт”, “Куда вложить монеты?” and “Можно открыть”.
- Makes acquisition states explicit: locked businesses show the level needed, affordable businesses invite the player to open them, and unaffordable businesses clearly say “Копить” instead of presenting a disabled “Открыть” action.
- Reframes business upgrade progress in plain language and makes the income/payback disclosure easier to understand. Keeps all purchase/upgrade data attributes, calculations, progression rules and the five-hour offline cap unchanged.
- Refines narrow-phone proportions and retains visible focus states and reduced-motion behavior.


## Visual refinement — Daily Play (0.9.5)
- Reworks the daily goals screen as a clear short play loop: collect the return reward, make progress on today's tasks, then review long-term achievements.
- Restores each task's own icon and removes artificial numbered rows. Adds a compact, accessible progress bar to every task, with progress calculated from the existing objective values and capped at 100%.
- Gives the daily reward its own compact green reward tile, with a clear streak indicator and distinct ready/claimed button states.
- Aligns the leaderboard's typography, seals, empty state and explanatory copy with the City Districts visual language. Keeps the weekly and all-time ranking scopes distinct and clearly states that real results are not connected yet.
- Preserves reward values, streak rules, quest targets, TP rules, and all existing claim handlers. Adds narrow-screen and reduced-motion styling.


## 0.9.6 — Player Path & Navigation
- Reframes the Profile tab around the player's journey and progress instead of serial numbers, account terminology and administrative labels.
- Reworks the identity plate, result rows, save information, backup transfer and reset area into the same warm city-game visual language used by the business and daily-play screens.
- Replaces the five unrelated navigation glyphs with a consistent custom line-art icon family and a clearer active destination marker.
- Preserves every profile save/import/reset control, local-storage disclosure, tab target, keyboard focus state and reduced-motion behavior.
- No gameplay or economy rules changed.


## 0.9.7 — Empire Leaders
- Rebuilds the Leaders tab around two distinct competition formats: the weekly table and the all-time table.
- Replaces formal register language with a more game-native competition identity, custom trophy artwork and clearer time-period labels.
- Keeps the unavailable shared leaderboard state explicit; no sample players, fabricated positions or rewards are displayed.
- Repairs malformed Profile statistics row markup so labels and dynamic values are separate, valid elements.
- No gameplay, TP scoring, coin economy or offline-income rules changed.


## 0.9.8 — Research Workshop
- Reframes the three city-wide upgrades as a compact research workshop with distinct automation, marketing and logistics identities.
- Adds three original inline SVG emblems, each with a restrained discipline-specific accent.
- Clarifies current step, next cost, locked level and completed states; progression meters now expose accessible numeric values.
- Reworks the research header and responsive row proportions for narrow mobile screens.
- Preserves research IDs, prices, unlock levels, effects, maximum levels, purchase handlers and all game economy rules.


## 0.9.16 — Mobile Readability Pass
- Prevents district names in the Home city plan from being cut off to a single line; names now wrap into a controlled two-line label with a consistent readable size.
- Raises undersized interface metadata in research progress, research costs, leaderboard badges, profile status and compact task controls, especially on narrow phones.
- Preserves the existing four-column city map, color system, original illustrations, gameplay calculations, save format, action handlers and reduced-motion behavior.
- Adds frontend regression coverage for the readability rules. No gameplay or economy values changed.


## 0.9.17 — Capital Clicker & Distinct Screen Art Direction
- Replaces the small secondary tap control with a large, original headquarters/capital emblem as the primary game action. The existing tap handler, reward calculation, cooldown, save flow and progression remain unchanged.
- Rebuilds the interface palette around warm mineral charcoal, parchment ivory and aged copper; assigns separate, purposeful accents to business management, research, daily play, rankings and profile.
- Refines shared surfaces, typography and the mobile clicker composition while preserving reduced-motion support and keyboard focus.
- Adds frontend regression coverage for the clicker identity, size, screen-specific palette and reduced-motion behavior.
- No gameplay balance, economy, save schema, business prices, rewards or offline-income rules changed.


## 0.9.18 — Clicker-First Home & Single Tap Entry Point
- Moves the headquarters capital clicker to the first position inside the Home screen, immediately below the app header and before the balance, city map and progress panels.
- Removes the interactive button from the “Следующий шаг” recommendation. The card now reports the next business/upgrade goal and its progress without triggering any action.
- Removes the recommendation-card click handler, including its former alternate tap-to-earn path. Manual tap rewards are now triggered only by the main headquarters clicker.
- Keeps business navigation, purchase and upgrade interactions in their existing tabs; reward calculation, cooldown, local saves, passive income and offline rules are unchanged.
- Adds frontend regression coverage for clicker-first ordering and the absence of an alternative tap entry point.

## 0.9.19 — Beaver Mascot Clicker & Tap Feel
- Replaces the abstract headquarters icon with the existing TYCOON EMPIRE beaver-merchant mascot, holding the crown coin, as the full-body primary click target on Home.
- Stores the mascot as a separate optimized WebP asset and scales it for narrow mobile screens; the entire character hit area remains the single manual tap entry point.
- Adds a short accepted-tap bounce and floating coin reward label. Feedback only fires after the existing tap cooldown accepts the action; tap reward values, cooldown, save behavior and economy remain unchanged.
- Honors reduced-motion preferences for the mascot and reward animation.
- Adds frontend regression coverage for mascot asset integration, the single click handler and reduced-motion behavior.

## 0.9.20 — Original Founder Mascot
- Replaces the beaver clicker with an original chibi-style founder character: oversized expressive head, compact proportions, charcoal tailored suit and restrained gold details.
- Stores the character as a separate transparent WebP asset and scales the full-body silhouette for narrow mobile screens.
- Updates the clicker title and accessible label while keeping the main tap button as the only manual reward entry point.
- Preserves accepted-tap feedback, reduced-motion behavior, reward calculation, cooldown, local saves and economy rules.
- Adds frontend regression assertions for the new asset, dimensions, identity copy and absence of the retired beaver asset from Home.


## 0.9.21 — Navigation Feedback Polish
- Adds a restrained active-tab folio marker and a clearer selected-state surface to the five-item bottom navigation.
- Refines touch feedback with a brief pressed response and consistent icon emphasis, without changing destinations or navigation behavior.
- Preserves compact sizing on narrow phones and disables the new motion under reduced-motion preferences.
- No gameplay, progression, economy, reward, save or API behavior changed.


## 0.9.22 — Founder Clicker Feel
- Increases the existing founder mascot's display size while preserving the original image, composition, and single tap target.
- Adds a repeatable press-and-rebound animation, floating reward feedback, and a restrained particle burst for each accepted tap.
- Prevents overlapping animation cleanup timers from cancelling newer tap feedback.
- Preserves the existing tap reward, cooldown, save flow, reduced-motion support, and five-hour offline-income cap.
- Adds frontend regression assertions for the larger clicker and the new tap-feedback sequence.


## 0.9.23 — Founder’s City Art Direction
- Establishes a clearer visual grammar across the five existing destinations: founder's seal, city atlas, ownership register, research workshop, daily dispatch, ranking record and owner dossier.
- Refines the home screen around the founder and the growing city, using the existing game assets and live economy data.
- Gives business purchase and upgrade controls stronger tactile states without changing prices, rewards or progression.
- Makes daily quests read as a dispatch ledger and preserves the existing lightweight game structure.
- No new gameplay systems or economy changes.


## 0.9.24 — Milestone Art
- Daily achievements now read as a connected milestone record with distinct locked, ready-to-claim and claimed states.
- The founder clicker instruction now describes the actual tap target accurately.
- All achievement claim actions and reward values remain unchanged.


## 0.9.25 — Founder’s Stage
- Reframes the founder clicker as a dedicated scene within the game world, using a restrained architectural arch, grounded light and a stage baseline rather than a generic button surface.
- Gives the full-body character more responsive screen presence across narrow phones while preserving the single tap target and accepted-tap reward flow.
- Uses the portrait's native 832×1248 intrinsic dimensions in markup and versions the asset URL to avoid stale browser-cache copies.
- Refines the accepted-tap motion into a compact compression-and-rebound response; reduced-motion remains supported.
- No economy, progression, save, business or reward rules changed.


## 1.0.0 — Sovereign Empire Art Direction
- Replaces the low-resolution founder portrait click target with an original, scalable vector capital seal depicting the growing city. The same existing tap button, accepted-tap feedback, reward calculation, cooldown, save flow and progression remain intact.
- Establishes a unified Sovereign Empire visual system: mineral-green architectural surfaces, parchment typography, aged-brass detailing, engraved geometry and a restrained city-atlas motif.
- Re-composes the Home screen around the capital seal, live treasury, skyline, progression and district atlas. The clicker is now a compact, responsive interactive game object rather than a large static portrait.
- Rebuilds the Business catalogue as an illustrated investment register with sector-specific emblems, clearer financial hierarchy and tactile acquisition/upgrade controls.
- Gives daily play, rankings and profile a shared visual language with distinct screen compositions and information hierarchy.
- Adds reduced-motion support for screen transitions and seal motion. Removes the old founder portrait from the rendered Home screen.
- No economy, balance, business prices, rewards, progression, research effects, storage format, offline cap, or gameplay handlers changed.


## 0.9.27 — Imperial Atlas art-direction pass
- Consolidated the visual direction around the Imperial Atlas interpretation of Founder's Ledger: architectural silhouettes, mineral-green materials, aged-brass accents and restrained editorial typography.
- Reworked the founder clicker as the central interactive character stage with a larger responsive art area, clearer portrait hierarchy and the existing hit animation preserved.
- Gave the business portfolio, daily dispatch, leaderboard and owner dossier distinct composition rules instead of repeating the same panel treatment.
- Refined mobile navigation, touch surfaces, contrast and spacing. Reduced-motion behavior remains respected.
- No economy, progression, reward, business, research or interaction rules changed.


## Imperial Atelier refinement — 0.9.28
- Corrected the founder character's click-target aspect ratio to match the shipped portrait asset, removing the oversized empty vertical canvas that visually shrank the mascot on mobile.
- Rebalanced the home clicker as a contained portrait stage with a grounded light plane, restrained impact animation and the original transparent character asset retained as the live tap target.
- Refined the city atlas, business portfolio, research, daily tasks, leaderboard and profile surfaces within the existing Founder’s Ledger / Imperial Atlas art direction.
- No gameplay rules, economy calculations, save format, progression, rewards, or action handlers were changed.
