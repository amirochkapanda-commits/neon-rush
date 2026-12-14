# TYCOON EMPIRE

Mobile-first Russian incremental business tycoon, built as a static web app for later Telegram Mini App integration.

## Current MVP
- Responsive mobile interface
- Earn coins by tapping
- Buy businesses and grow passive income
- Offline earnings (capped at 8 hours)
- Daily bonus, daily quests, achievements
- Local browser save (per Telegram user ID when opened inside Telegram)
- Telegram WebApp SDK bootstrap (demo integration only)

## Important limitations
This is a playable frontend prototype. Progress is currently stored in the browser's local storage. It is not yet a secure multi-device account system and does not have a server-authoritative economy, global leaderboard, anti-cheat validation, or Telegram bot setup. Those require a backend and server-side validation of Telegram initData before a public competitive launch.

In-game currency has no cash value. No token, wallet, exchange listing, or real-money reward is implemented or promised.

## Deploy
Render Static Site:
- Branch: tycoon-empire
- Build command: echo "No build step required"
- Publish directory: tycoon-empire
