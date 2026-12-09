# ONE API

Server-side foundation for accounts, multi-device sync, cloud backups, recovery and account deletion. Kept separate from the static app in one/.

## Routes
GET /api/health
POST /api/auth/register
POST /api/auth/verify-email
POST /api/auth/login
POST /api/auth/logout
GET /api/me
POST /api/auth/recovery
POST /api/auth/reset-password
GET and PUT /api/sync
GET /api/backups
POST /api/backups/:id/restore
DELETE /api/account

## Protections
Passwords use bcrypt hashing. Session and one-time email tokens are random and stored only as SHA-256 hashes. Email verification and recovery links expire. Sessions use HttpOnly/Secure cookies. Mutating requests require the exact ONE_ORIGIN. Auth and sync endpoints are rate-limited; SQL is parameterized; backup JSON is size-limited and validated. Ten most recent cloud snapshots are retained. Account deletion cascades to sessions, tokens and backups.

## Required secrets
DATABASE_URL, ONE_ORIGIN, NODE_ENV=production, RESEND_API_KEY, EMAIL_FROM. The sender domain must be verified with the email provider. Never put secrets in frontend code or Git.

## Important
Do not connect real users to an expiring trial database. Render Free Postgres expires after 30 days and has no backups. Use a persistent database provider/plan before enabling registration and cloud backups. Free web services sleep while idle and are prototypes, not production account infrastructure.

## Run
npm install
npm run check
npm start

The SQL schema is applied at startup.
