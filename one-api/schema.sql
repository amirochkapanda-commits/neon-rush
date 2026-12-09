CREATE TABLE IF NOT EXISTS one_users (
 id UUID PRIMARY KEY, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
 email_verified_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS one_sessions (
 id UUID PRIMARY KEY, user_id UUID NOT NULL REFERENCES one_users(id) ON DELETE CASCADE,
 token_hash CHAR(64) NOT NULL UNIQUE, expires_at TIMESTAMPTZ NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS one_sessions_user_idx ON one_sessions(user_id);
CREATE INDEX IF NOT EXISTS one_sessions_expiry_idx ON one_sessions(expires_at);
CREATE TABLE IF NOT EXISTS one_email_tokens (
 id UUID PRIMARY KEY, user_id UUID NOT NULL REFERENCES one_users(id) ON DELETE CASCADE,
 token_hash CHAR(64) NOT NULL UNIQUE, purpose TEXT NOT NULL CHECK (purpose IN ('verify','recover')),
 expires_at TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS one_email_tokens_user_idx ON one_email_tokens(user_id);
CREATE TABLE IF NOT EXISTS one_cloud_backups (
 id UUID PRIMARY KEY, user_id UUID NOT NULL REFERENCES one_users(id) ON DELETE CASCADE,
 schema_version INTEGER NOT NULL, data JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS one_cloud_backups_user_date_idx ON one_cloud_backups(user_id,created_at DESC);
