CREATE TABLE IF NOT EXISTS tycoon_players (
  telegram_user_id BIGINT PRIMARY KEY,
  first_name VARCHAR(64) NOT NULL,
  username VARCHAR(64),
  game_state JSONB NOT NULL,
  revision BIGINT NOT NULL DEFAULT 0 CHECK (revision >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS tycoon_players_last_seen_idx
  ON tycoon_players (last_seen_at DESC);

-- Legacy local saves cannot be independently verified. Keep those accounts
-- outside competitive scoring so imported balances cannot be converted into TP.
ALTER TABLE tycoon_players
  ADD COLUMN IF NOT EXISTS leaderboard_eligible BOOLEAN NOT NULL DEFAULT TRUE;

-- Stores action responses so transient client retries cannot award/spend twice.
CREATE TABLE IF NOT EXISTS tycoon_action_receipts (
  telegram_user_id BIGINT NOT NULL REFERENCES tycoon_players(telegram_user_id) ON DELETE CASCADE,
  idempotency_key VARCHAR(128) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  response JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (telegram_user_id, idempotency_key)
);

-- A monotonic insertion sequence is required for retention ordering:
-- created_at uses transaction-start time and is not reliable for lock-serialized requests.
ALTER TABLE tycoon_action_receipts
  ADD COLUMN IF NOT EXISTS receipt_id BIGSERIAL;

CREATE INDEX IF NOT EXISTS tycoon_action_receipts_sequence_idx
  ON tycoon_action_receipts (telegram_user_id, receipt_id DESC);

-- Upgrade databases created by earlier API revisions where the receipts table
-- existed before request fingerprints were introduced. Legacy receipts receive
-- a sentinel fingerprint, so an old key cannot silently replay a different action.
ALTER TABLE tycoon_action_receipts
  ADD COLUMN IF NOT EXISTS request_hash CHAR(64);

UPDATE tycoon_action_receipts
SET request_hash = repeat('0', 64)
WHERE request_hash IS NULL;

ALTER TABLE tycoon_action_receipts
  ALTER COLUMN request_hash SET NOT NULL;

-- Add a monotonic revision to existing player tables without resetting saves.
ALTER TABLE tycoon_players
  ADD COLUMN IF NOT EXISTS revision BIGINT NOT NULL DEFAULT 0;

-- Shared fixed-window abuse limits across every API instance.
CREATE TABLE IF NOT EXISTS tycoon_rate_limits (
  telegram_user_id BIGINT NOT NULL,
  limiter_name VARCHAR(32) NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  request_count INTEGER NOT NULL CHECK (request_count > 0),
  PRIMARY KEY (telegram_user_id, limiter_name, window_start)
);

CREATE INDEX IF NOT EXISTS tycoon_rate_limits_window_idx
  ON tycoon_rate_limits (window_start);


-- Server-authoritative weekly TP. The metric is separate from spendable game coins.
CREATE TABLE IF NOT EXISTS tycoon_weekly_scores (
  telegram_user_id BIGINT NOT NULL REFERENCES tycoon_players(telegram_user_id) ON DELETE CASCADE,
  week_start DATE NOT NULL,
  league VARCHAR(16) NOT NULL CHECK (league IN ('rookie', 'rising', 'veteran')),
  activity_tp NUMERIC(8,2) NOT NULL DEFAULT 0 CHECK (activity_tp BETWEEN 0 AND 40),
  empire_tp NUMERIC(8,2) NOT NULL DEFAULT 0 CHECK (empire_tp BETWEEN 0 AND 25),
  strategy_tp NUMERIC(8,2) NOT NULL DEFAULT 0 CHECK (strategy_tp BETWEEN 0 AND 20),
  event_tp NUMERIC(8,2) NOT NULL DEFAULT 0 CHECK (event_tp BETWEEN 0 AND 15),
  weekly_tp NUMERIC(8,2) NOT NULL DEFAULT 0 CHECK (weekly_tp BETWEEN 0 AND 100),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (telegram_user_id, week_start),
  CHECK (weekly_tp = activity_tp + empire_tp + strategy_tp + event_tp)
);
CREATE INDEX IF NOT EXISTS tycoon_weekly_scores_rank_idx
  ON tycoon_weekly_scores (week_start, league, weekly_tp DESC, updated_at ASC);
CREATE INDEX IF NOT EXISTS tycoon_weekly_scores_player_idx
  ON tycoon_weekly_scores (telegram_user_id, week_start DESC);

-- Append-only history of the exact Listing Points credited to each player.
-- Weekly score aggregates remain the ranking source; this ledger provides an auditable balance/history.
CREATE TABLE IF NOT EXISTS tycoon_listing_points_ledger (
  ledger_id BIGSERIAL PRIMARY KEY,
  telegram_user_id BIGINT NOT NULL REFERENCES tycoon_players(telegram_user_id) ON DELETE CASCADE,
  week_start DATE NOT NULL,
  action_type VARCHAR(32) NOT NULL,
  category VARCHAR(16) NOT NULL CHECK (category IN ('activity', 'empire', 'strategy', 'events')),
  points NUMERIC(8,2) NOT NULL CHECK (points > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS tycoon_listing_points_player_history_idx
  ON tycoon_listing_points_ledger (telegram_user_id, ledger_id DESC);
CREATE INDEX IF NOT EXISTS tycoon_listing_points_player_week_idx
  ON tycoon_listing_points_ledger (telegram_user_id, week_start DESC);

-- Backfill only the portion of each weekly category not already represented
-- by live ledger entries. Reconcile existing legacy rows on every boot so a
-- database created by an older API cannot retain duplicated history.
CREATE UNIQUE INDEX IF NOT EXISTS tycoon_listing_points_legacy_backfill_idx
  ON tycoon_listing_points_ledger (telegram_user_id, week_start, category)
  WHERE action_type = 'legacy_backfill';

-- Remove legacy rows fully covered by live ledger entries before updating them:
-- points has a CHECK (points > 0), so zero remainders must be deleted, not updated.
DELETE FROM tycoon_listing_points_ledger l
USING tycoon_weekly_scores s
WHERE l.action_type = 'legacy_backfill'
  AND s.telegram_user_id = l.telegram_user_id
  AND s.week_start = l.week_start
  AND CASE l.category
    WHEN 'activity' THEN s.activity_tp
    WHEN 'empire' THEN s.empire_tp
    WHEN 'strategy' THEN s.strategy_tp
    WHEN 'events' THEN s.event_tp
  END <= COALESCE((
    SELECT SUM(x.points)
    FROM tycoon_listing_points_ledger x
    WHERE x.telegram_user_id = l.telegram_user_id
      AND x.week_start = l.week_start
      AND x.category = l.category
      AND x.action_type <> 'legacy_backfill'
  ), 0);

UPDATE tycoon_listing_points_ledger l
SET points = GREATEST(
  CASE l.category
    WHEN 'activity' THEN s.activity_tp
    WHEN 'empire' THEN s.empire_tp
    WHEN 'strategy' THEN s.strategy_tp
    WHEN 'events' THEN s.event_tp
  END - COALESCE((
    SELECT SUM(x.points)
    FROM tycoon_listing_points_ledger x
    WHERE x.telegram_user_id = l.telegram_user_id
      AND x.week_start = l.week_start
      AND x.category = l.category
      AND x.action_type <> 'legacy_backfill'
  ), 0),
  0
)
FROM tycoon_weekly_scores s
WHERE l.action_type = 'legacy_backfill'
  AND s.telegram_user_id = l.telegram_user_id
  AND s.week_start = l.week_start;

DELETE FROM tycoon_listing_points_ledger
WHERE action_type = 'legacy_backfill' AND points <= 0;

INSERT INTO tycoon_listing_points_ledger
  (telegram_user_id, week_start, action_type, category, points, created_at)
SELECT s.telegram_user_id, s.week_start, 'legacy_backfill', 'activity',
       GREATEST(s.activity_tp - COALESCE((
         SELECT SUM(x.points) FROM tycoon_listing_points_ledger x
         WHERE x.telegram_user_id=s.telegram_user_id AND x.week_start=s.week_start
           AND x.category='activity' AND x.action_type <> 'legacy_backfill'
       ),0),0), s.updated_at
FROM tycoon_weekly_scores s JOIN tycoon_players p ON p.telegram_user_id = s.telegram_user_id
WHERE p.leaderboard_eligible = TRUE AND s.activity_tp > 0
  AND s.activity_tp > COALESCE((
    SELECT SUM(x.points) FROM tycoon_listing_points_ledger x
    WHERE x.telegram_user_id=s.telegram_user_id AND x.week_start=s.week_start
      AND x.category='activity' AND x.action_type <> 'legacy_backfill'
  ),0)
UNION ALL
SELECT s.telegram_user_id, s.week_start, 'legacy_backfill', 'empire',
       GREATEST(s.empire_tp - COALESCE((
         SELECT SUM(x.points) FROM tycoon_listing_points_ledger x
         WHERE x.telegram_user_id=s.telegram_user_id AND x.week_start=s.week_start
           AND x.category='empire' AND x.action_type <> 'legacy_backfill'
       ),0),0), s.updated_at
FROM tycoon_weekly_scores s JOIN tycoon_players p ON p.telegram_user_id = s.telegram_user_id
WHERE p.leaderboard_eligible = TRUE AND s.empire_tp > 0
  AND s.empire_tp > COALESCE((
    SELECT SUM(x.points) FROM tycoon_listing_points_ledger x
    WHERE x.telegram_user_id=s.telegram_user_id AND x.week_start=s.week_start
      AND x.category='empire' AND x.action_type <> 'legacy_backfill'
  ),0)
UNION ALL
SELECT s.telegram_user_id, s.week_start, 'legacy_backfill', 'strategy',
       GREATEST(s.strategy_tp - COALESCE((
         SELECT SUM(x.points) FROM tycoon_listing_points_ledger x
         WHERE x.telegram_user_id=s.telegram_user_id AND x.week_start=s.week_start
           AND x.category='strategy' AND x.action_type <> 'legacy_backfill'
       ),0),0), s.updated_at
FROM tycoon_weekly_scores s JOIN tycoon_players p ON p.telegram_user_id = s.telegram_user_id
WHERE p.leaderboard_eligible = TRUE AND s.strategy_tp > 0
  AND s.strategy_tp > COALESCE((
    SELECT SUM(x.points) FROM tycoon_listing_points_ledger x
    WHERE x.telegram_user_id=s.telegram_user_id AND x.week_start=s.week_start
      AND x.category='strategy' AND x.action_type <> 'legacy_backfill'
  ),0)
UNION ALL
SELECT s.telegram_user_id, s.week_start, 'legacy_backfill', 'events',
       GREATEST(s.event_tp - COALESCE((
         SELECT SUM(x.points) FROM tycoon_listing_points_ledger x
         WHERE x.telegram_user_id=s.telegram_user_id AND x.week_start=s.week_start
           AND x.category='events' AND x.action_type <> 'legacy_backfill'
       ),0),0), s.updated_at
FROM tycoon_weekly_scores s JOIN tycoon_players p ON p.telegram_user_id = s.telegram_user_id
WHERE p.leaderboard_eligible = TRUE AND s.event_tp > 0
  AND s.event_tp > COALESCE((
    SELECT SUM(x.points) FROM tycoon_listing_points_ledger x
    WHERE x.telegram_user_id=s.telegram_user_id AND x.week_start=s.week_start
      AND x.category='events' AND x.action_type <> 'legacy_backfill'
  ),0)
ON CONFLICT DO NOTHING;


-- A Telegram account can be attributed to one inviter only, on its first authenticated referral launch.
-- Only a newly created player row may receive a referral attribution; signed Telegram start parameters are required.
CREATE TABLE IF NOT EXISTS tycoon_referrals (
  referred_user_id BIGINT PRIMARY KEY REFERENCES tycoon_players(telegram_user_id) ON DELETE CASCADE,
  referrer_user_id BIGINT NOT NULL REFERENCES tycoon_players(telegram_user_id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (referred_user_id <> referrer_user_id)
);

CREATE INDEX IF NOT EXISTS tycoon_referrals_referrer_idx
  ON tycoon_referrals (referrer_user_id, created_at DESC);


-- One-time, auditable import of an existing local save into a pristine Telegram account.
CREATE TABLE IF NOT EXISTS tycoon_save_migrations (
  telegram_user_id BIGINT PRIMARY KEY REFERENCES tycoon_players(telegram_user_id) ON DELETE CASCADE,
  source_hash CHAR(64) NOT NULL,
  imported_revision BIGINT NOT NULL CHECK (imported_revision > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

