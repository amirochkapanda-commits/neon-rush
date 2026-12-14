# TYCOON EMPIRE

Mobile-first Russian incremental business tycoon. Current version: **0.2.0**.

## Implemented
- Responsive single-page interface with five navigation sections.
- Tap-to-earn, eight business types, progressive purchase prices and passive income.
- Up to five upgrades per business; each tier increases that business's income by 45%.
- Offline earnings, capped at eight hours.
- Daily bonus with a consecutive-day streak: reward grows from 75 to 200 in-game coins.
- Three daily quests and six achievements.
- Local browser save with state validation and safe numeric bounds.
- Telegram WebApp SDK bootstrap for preview/demo mode.

## Known limitations — not ready for public competitive launch
- Progress is stored only in this browser. It is not a secure multi-device account system.
- Telegram user data is read from the WebApp client but is **not server-verified**.
- The economy runs on the client and can be modified by a user; there is no authoritative backend or anti-cheat validation.
- The global leaderboard is a placeholder.
- There is no Telegram bot setup, server-side save, analytics pipeline, or load-tested infrastructure.
- There is no token, wallet, exchange listing, cash-out, or real-money reward. In-game coins have no cash value.

These limitations must be resolved and tested before any public competitive launch.

## Manual smoke-test checklist
1. Open the home page and navigate through all five tabs.
2. Tap to earn; verify balance, lifetime earnings, and daily tap progress increase.
3. Buy a kiosk; verify passive income begins increasing the balance.
4. Buy an upgrade; verify the upgrade tier increases and the displayed passive income rises by 45%.
5. Attempt an upgrade without owning the business or without enough coins; it must not spend coins.
6. Claim a daily quest only after its target is reached; verify it cannot be claimed twice.
7. Claim the daily reward; verify the button becomes disabled and the streak is shown.
8. Reload the page; verify local progress is restored.
9. Reset progress only after confirming the browser prompt.
10. Open the app in Telegram test context; verify safe-area layout and navigation.

## Deploy
Render Static Site:
- Branch: `tycoon-empire`
- Build command: `echo "No build step required"`
- Publish directory: `tycoon-empire`
- Auto-deploy: enabled on commits to this branch.

This is still a frontend prototype. A successful static-site deployment does not prove that every browser interaction works, and it does not replace backend or security testing.
