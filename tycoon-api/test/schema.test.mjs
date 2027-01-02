import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const schema = await readFile(new URL("../schema.sql", import.meta.url), "utf8");

test("player and action receipt tables are created safely on a new database", () => {
  assert.match(schema, /CREATE TABLE IF NOT EXISTS tycoon_players/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS tycoon_action_receipts/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS tycoon_weekly_scores/);
  assert.match(schema, /PRIMARY KEY \(telegram_user_id, week_start\)/);
  assert.match(schema, /weekly_tp BETWEEN 0 AND 100/);
  assert.match(schema, /CHECK \(weekly_tp = activity_tp \+ empire_tp \+ strategy_tp \+ event_tp\)/);
  assert.match(schema, /PRIMARY KEY \(telegram_user_id, idempotency_key\)/);
  assert.match(schema, /request_hash CHAR\(64\) NOT NULL/);
});

test("existing receipt tables are upgraded without dropping records", () => {
  assert.match(schema, /ADD COLUMN IF NOT EXISTS request_hash CHAR\(64\)/);
  assert.match(schema, /WHERE request_hash IS NULL/);
  assert.match(schema, /ALTER COLUMN request_hash SET NOT NULL/);
  assert.doesNotMatch(schema, /DROP TABLE\s+tycoon_action_receipts/i);
});

test("existing receipt rows receive a monotonic sequence without resetting the receipt table", () => {
  assert.match(schema, /ADD COLUMN IF NOT EXISTS receipt_id BIGSERIAL/i);
  assert.match(schema, /CREATE INDEX IF NOT EXISTS tycoon_action_receipts_sequence_idx\s+ON tycoon_action_receipts \(telegram_user_id, receipt_id DESC\)/i);
  assert.doesNotMatch(schema, /DROP TABLE\s+tycoon_action_receipts/i);
  assert.doesNotMatch(schema, /TRUNCATE\s+tycoon_action_receipts/i);
});


test("player rows have a monotonic non-negative revision for optimistic concurrency", () => {
  assert.match(schema, /revision BIGINT NOT NULL DEFAULT 0 CHECK \(revision >= 0\)/);
  assert.match(schema, /ADD COLUMN IF NOT EXISTS revision BIGINT NOT NULL DEFAULT 0/);
  assert.doesNotMatch(schema, /DROP TABLE\s+tycoon_players/i);
});

test("Listing Points history is stored in a separate indexed ledger", () => {
  assert.match(schema, /CREATE TABLE IF NOT EXISTS tycoon_listing_points_ledger/);
  assert.match(schema, /telegram_user_id BIGINT NOT NULL REFERENCES tycoon_players/);
  assert.match(schema, /category VARCHAR\(16\) NOT NULL CHECK \(category IN \('activity', 'empire', 'strategy', 'events'\)\)/);
  assert.match(schema, /points NUMERIC\(8,2\) NOT NULL CHECK \(points > 0\)/);
  assert.match(schema, /tycoon_listing_points_player_history_idx/);
  assert.match(schema, /tycoon_listing_points_player_week_idx/);
  assert.doesNotMatch(schema, /DROP TABLE\s+tycoon_listing_points_ledger/i);
  assert.doesNotMatch(schema, /TRUNCATE\s+tycoon_listing_points_ledger/i);
});

test("legacy Listing Points backfill reconciles weekly totals without duplicating live ledger entries", () => {
  assert.ok(schema.includes("tycoon_listing_points_legacy_backfill_idx"));
  assert.ok(schema.includes("WHERE action_type = 'legacy_backfill'"));
  assert.ok(schema.includes("UPDATE tycoon_listing_points_ledger l"));
  assert.ok(schema.includes("DELETE FROM tycoon_listing_points_ledger l"));
  assert.ok(schema.indexOf("DELETE FROM tycoon_listing_points_ledger l") < schema.indexOf("UPDATE tycoon_listing_points_ledger l"),
    "zero remainders must be deleted before updating the positive-points-only ledger");
  assert.ok(schema.includes("WHERE action_type = 'legacy_backfill' AND points <= 0"));
  assert.ok(schema.includes("x.action_type <> 'legacy_backfill'"));
  assert.ok(schema.includes("GREATEST(s.activity_tp - COALESCE(("));
  assert.ok(schema.includes("GREATEST(s.empire_tp - COALESCE(("));
  assert.ok(schema.includes("GREATEST(s.strategy_tp - COALESCE(("));
  assert.ok(schema.includes("GREATEST(s.event_tp - COALESCE(("));
  assert.ok(schema.includes("WHERE p.leaderboard_eligible = TRUE AND s.activity_tp > 0"));
  assert.ok(schema.includes("WHERE p.leaderboard_eligible = TRUE AND s.empire_tp > 0"));
  assert.ok(schema.includes("WHERE p.leaderboard_eligible = TRUE AND s.strategy_tp > 0"));
  assert.ok(schema.includes("WHERE p.leaderboard_eligible = TRUE AND s.event_tp > 0"));
  assert.ok(schema.includes("ON CONFLICT DO NOTHING"));
  assert.ok(schema.indexOf("ADD COLUMN IF NOT EXISTS leaderboard_eligible") < schema.indexOf("INSERT INTO tycoon_listing_points_ledger"));
});


test("referrals are attributed once per newly created Telegram player", () => {
  assert.match(schema, /CREATE TABLE IF NOT EXISTS tycoon_referrals/);
  assert.match(schema, /referred_user_id BIGINT PRIMARY KEY REFERENCES tycoon_players/);
  assert.match(schema, /referrer_user_id BIGINT NOT NULL REFERENCES tycoon_players/);
  assert.match(schema, /CHECK \(referred_user_id <> referrer_user_id\)/);
  assert.match(schema, /tycoon_referrals_referrer_idx/);
});


test("legacy save migration audit table is one-time and non-destructive", () => {
  assert.match(schema, /CREATE TABLE IF NOT EXISTS tycoon_save_migrations/);
  assert.match(schema, /telegram_user_id BIGINT PRIMARY KEY REFERENCES tycoon_players/);
  assert.match(schema, /source_hash CHAR\(64\) NOT NULL/);
  assert.match(schema, /imported_revision BIGINT NOT NULL CHECK \(imported_revision > 0\)/);
  assert.doesNotMatch(schema, /DROP TABLE\s+tycoon_save_migrations/i);
});


test("unverified legacy imports default to ranked for existing and new accounts, migration can opt out", () => {
  assert.match(schema, /leaderboard_eligible BOOLEAN NOT NULL DEFAULT TRUE/);
  assert.match(schema, /ADD COLUMN IF NOT EXISTS leaderboard_eligible BOOLEAN NOT NULL DEFAULT TRUE/);
});
