CREATE TABLE IF NOT EXISTS tycoon_players (
  telegram_user_id BIGINT PRIMARY KEY,
  first_name VARCHAR(64) NOT NULL,
  username VARCHAR(64),
  game_state JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS tycoon_players_last_seen_idx
  ON tycoon_players (last_seen_at DESC);
