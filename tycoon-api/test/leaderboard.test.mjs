import test from "node:test";
import assert from "node:assert/strict";
import {
  getWeekStart, getLeaderboardLeague, leaderboardPointsForAction,
  recordLeaderboardAction, recordEligibleLeaderboardAction, getLeaderboard, getListingPointsSummary, LEADERBOARD_CATEGORY_CAPS
} from "../leaderboard.mjs";
import { GameError } from "../game.mjs";

test("weekly windows begin Monday at 00:00 UTC", () => {
  assert.equal(getWeekStart(Date.parse("2026-12-14T15:00:00Z")).toISOString(), "2026-12-14T00:00:00.000Z");
  assert.equal(getWeekStart(Date.parse("2026-12-13T23:59:59Z")).toISOString(), "2026-12-07T00:00:00.000Z");
});

test("leaderboard time inputs reject fractional, negative and out-of-Date-range timestamps", async () => {
  const invalid = [-1, 1.5, Number.MAX_SAFE_INTEGER, 8_640_000_000_000_001, Number.POSITIVE_INFINITY];
  for (const timestamp of invalid) {
    assert.throws(() => getWeekStart(timestamp), TypeError);
    await assert.rejects(recordLeaderboardAction({ query: async () => ({ rows: [] }) }, {
      playerId: "12345", createdAt: "2026-12-01", actionType: "tap", timestamp
    }), TypeError);
    await assert.rejects(getLeaderboard({ query: async () => ({ rowCount: 1, rows: [{ created_at: "2026-12-01", leaderboard_eligible: true }] }) }, {
      playerId: "12345", period: "weekly", timestamp
    }), TypeError);
  }
  assert.equal(getWeekStart(8_640_000_000_000_000).getTime() <= 8_640_000_000_000_000, true);
});

test("weekly leagues reject invalid, negative and out-of-Date-range account dates", () => {
  const validWeek = "2026-12-14T00:00:00Z";
  for (const invalid of ["not-a-date", "", "   ", null, undefined, false, 0, -1, 8_640_000_000_000_001, Number.POSITIVE_INFINITY]) {
    assert.throws(() => getLeaderboardLeague(invalid, validWeek), TypeError);
    assert.throws(() => getLeaderboardLeague("2026-12-01T00:00:00Z", invalid), TypeError);
  }
});

test("weekly leagues separate new, developing and established accounts", () => {
  const monday = "2026-12-14T00:00:00Z";
  assert.equal(getLeaderboardLeague("2026-12-10T00:00:00Z", monday), "rookie");
  assert.equal(getLeaderboardLeague("2026-11-20T00:00:00Z", monday), "rising");
  assert.equal(getLeaderboardLeague("2026-10-01T00:00:00Z", monday), "veteran");
  assert.equal(getLeaderboardLeague("2026-12-20T00:00:00Z", monday), "rookie");
});

test("TP scoring is separate, weighted by category and unknown actions earn nothing", () => {
  assert.deepEqual(leaderboardPointsForAction("tap"), { activity: 0.05 });
  assert.deepEqual(leaderboardPointsForAction("research"), { strategy: 5 });
  assert.deepEqual(leaderboardPointsForAction("claim_achievement"), { events: 5 });
  assert.equal(leaderboardPointsForAction("not_a_game_action"), null);
  assert.deepEqual(LEADERBOARD_CATEGORY_CAPS, { activity: 40, empire: 25, strategy: 20, events: 15 });
});

test("recording a score writes capped aggregates and only the credited Listing Points delta", async () => {
  const calls = [];
  const client = { async query(sql, values) {
    calls.push({ sql, values });
    if (sql.includes("SELECT weekly_tp")) {
      return { rowCount: 1, rows: [{ activity_tp: "0", empire_tp: "0", strategy_tp: "19.5", event_tp: "0" }] };
    }
    if (sql.includes("INSERT INTO tycoon_weekly_scores")) {
      return { rowCount: 1, rows: [{ weekly_tp: "20", activity_tp: "0", empire_tp: "0", strategy_tp: "20", event_tp: "0" }] };
    }
    if (sql.includes("INSERT INTO tycoon_listing_points_ledger")) return { rowCount: 1, rows: [] };
    throw new Error("Unexpected leaderboard query");
  }};
  const result = await recordLeaderboardAction(client, {
    playerId: "12345", createdAt: "2026-12-01T00:00:00Z",
    actionType: "research", timestamp: Date.parse("2026-12-14T12:00:00Z")
  });
  assert.equal(result.weekly_tp, 20);
  assert.match(calls[0].sql, /FOR UPDATE/);
  assert.match(calls[1].sql, /ON CONFLICT \(telegram_user_id, week_start\)/);
  assert.match(calls[1].sql, /LEAST\(100/);
  assert.deepEqual(calls[1].values, ["12345", "2026-12-14", "rookie", 0, 0, 5, 0]);
  assert.match(calls[2].sql, /INSERT INTO tycoon_listing_points_ledger/);
  assert.deepEqual(calls[2].values, ["12345", "2026-12-14", "research", "strategy", 0.5]);
});

test("a category already at its weekly cap creates no additional Listing Points ledger entry", async () => {
  const calls = [];
  const client = { async query(sql, values) {
    calls.push({ sql, values });
    if (sql.includes("SELECT weekly_tp")) {
      return { rowCount: 1, rows: [{ activity_tp: "40", empire_tp: "0", strategy_tp: "0", event_tp: "0" }] };
    }
    if (sql.includes("INSERT INTO tycoon_weekly_scores")) {
      return { rowCount: 1, rows: [{ weekly_tp: "40", activity_tp: "40", empire_tp: "0", strategy_tp: "0", event_tp: "0" }] };
    }
    if (sql.includes("INSERT INTO tycoon_listing_points_ledger")) return { rowCount: 1, rows: [] };
    throw new Error("Unexpected leaderboard query");
  }};
  await recordLeaderboardAction(client, {
    playerId: "12345", createdAt: "2026-12-01T00:00:00Z",
    actionType: "tap", timestamp: Date.parse("2026-12-14T12:00:00Z")
  });
  assert.equal(calls.filter(call => call.sql.includes("INSERT INTO tycoon_listing_points_ledger")).length, 0);
});

test("Listing Points summary reads balance and newest-first history from one snapshot", async () => {
  const calls = [];
  const pool = { async query(sql, values) {
    calls.push({ sql, values });
    return { rows: [{
      balance: "12.75", action_type: "research", category: "strategy", points: "0.5",
      week_start: "2026-12-14", created_at: "2026-12-21T07:00:00.000Z"
    }] };
  }};
  const result = await getListingPointsSummary(pool, { playerId: "12345", limit: 20 });
  assert.equal(result.balance, 12.75);
  assert.deepEqual(result.entries, [{
    actionType: "research", category: "strategy", points: 0.5,
    weekStart: "2026-12-14", createdAt: "2026-12-21T07:00:00.000Z"
  }]);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].values, ["12345", 20]);
  assert.match(calls[0].sql, /WITH balance AS/);
  assert.ok(calls[0].sql.includes("SUM(s.weekly_tp)"));
  assert.ok(calls[0].sql.includes("FROM tycoon_weekly_scores s"));
  assert.ok(calls[0].sql.includes("JOIN tycoon_players p ON p.telegram_user_id = s.telegram_user_id"));
  assert.ok(calls[0].sql.includes("WHERE s.telegram_user_id = $1 AND p.leaderboard_eligible = TRUE"));
  assert.ok(calls[0].sql.includes("FROM tycoon_listing_points_ledger l"));
  assert.ok(calls[0].sql.includes("WHERE l.telegram_user_id = $1 AND p.leaderboard_eligible = TRUE"));
  assert.match(calls[0].sql, /LEFT JOIN history ON TRUE/);
  await assert.rejects(getListingPointsSummary(pool, { playerId: "invalid" }), TypeError);
  await assert.rejects(getListingPointsSummary(pool, { playerId: "12345", limit: 51 }), TypeError);
});

test("Listing Points summary returns a zero balance and empty history for a new player", async () => {
  const pool = { async query() {
    return { rows: [{ balance: "0", action_type: null, category: null, points: null, week_start: null, created_at: null }] };
  }};
  const result = await getListingPointsSummary(pool, { playerId: "12345" });
  assert.deepEqual(result, { balance: 0, entries: [] });
});

test("Listing Points summary excludes scores belonging to ineligible imported players", async () => {
  const pool = { async query(sql) {
    assert.ok(sql.includes("p.leaderboard_eligible = TRUE"));
    return { rows: [{ balance: "0", action_type: null, category: null, points: null, week_start: null, created_at: null }] };
  }};
  const result = await getListingPointsSummary(pool, { playerId: "12345" });
  assert.deepEqual(result, { balance: 0, entries: [] });
});

test("non-scoring action does not write to the leaderboard", async () => {
  let called = false;
  const client = { query: async () => { called = true; } };
  const result = await recordLeaderboardAction(client, {
    playerId: "123", createdAt: "2026-12-01", actionType: "unknown"
  });
  assert.equal(result, null);
  assert.equal(called, false);
});

test("weekly leaderboard is league-filtered and returns only safe display fields", async () => {
  const calls = [];
  const pool = { async query(sql, values) {
    calls.push({ sql, values });
    if (calls.length === 1) return { rowCount: 1, rows: [{ created_at: "2026-12-10T00:00:00Z" }] };
    return { rows: [{ telegram_user_id: "7", first_name: "Player", score: "24.5", rank: "3" }] };
  }};
  const result = await getLeaderboard(pool, {
    playerId: "7", period: "weekly", timestamp: Date.parse("2026-12-14T12:00:00Z")
  });
  assert.equal(result.league, "rookie");
  assert.equal(result.playerRank, 3);
  assert.equal(result.playerTp, 24.5);
  assert.deepEqual(result.entries, [{ rank: 3, name: "Player", tp: 24.5 }]);
  assert.match(calls[1].sql, /s\.league = \$2/);
  assert.ok(calls[1].sql.includes("p.leaderboard_eligible = TRUE"));
  assert.match(calls[1].sql, /rank <= 50 OR telegram_user_id = \$3/);
  assert.match(calls[1].sql, /ORDER BY s\.weekly_tp DESC, s\.updated_at ASC, p\.created_at ASC, p\.telegram_user_id ASC/);
});

test("leaderboard sanitizes display names and rejects invalid stored scores", async () => {
  const safePool = { async query(sql) {
    if (sql.includes("SELECT created_at")) return { rowCount: 1, rows: [{ created_at: "2026-12-01T00:00:00Z" }] };
    return { rows: [{ telegram_user_id: "7", first_name: "  A" + String.fromCharCode(10) + "B" + String.fromCharCode(0) + "  ", score: "4", rank: "1" }] };
  }};
  const safe = await getLeaderboard(safePool, { playerId: "7", period: "weekly", timestamp: Date.parse("2026-12-14T12:00:00Z") });
  assert.equal(safe.entries[0].name, "A B");

  const unicodePool = { async query(sql) {
    if (sql.includes("SELECT created_at")) return { rowCount: 1, rows: [{ created_at: "2026-12-01T00:00:00Z" }] };
    return { rows: [{
      telegram_user_id: "7",
      first_name: "A\\u202eB\\u2066C\\u2069 " + "😀".repeat(70),
      score: "4",
      rank: "1"
    }] };
  }};
  const unicode = await getLeaderboard(unicodePool, {
    playerId: "7", period: "weekly", timestamp: Date.parse("2026-12-14T12:00:00Z")
  });
  assert.equal(unicode.entries[0].name, "ABC" + "😀".repeat(61));
  assert.equal(Array.from(unicode.entries[0].name).length, 64,
    "display-name truncation must preserve complete Unicode code points");

  const invalidPool = { async query(sql) {
    if (sql.includes("SELECT created_at")) return { rowCount: 1, rows: [{ created_at: "2026-12-01T00:00:00Z" }] };
    return { rows: [{ telegram_user_id: "7", first_name: "Player", score: "-1", rank: "1" }] };
  }};
  await assert.rejects(getLeaderboard(invalidPool, { playerId: "7", period: "weekly", timestamp: Date.parse("2026-12-14T12:00:00Z") }), /invalid ranking data/);
});

test("all-time leaderboard sums weekly TP", async () => {
  const pool = { lastSql: "", async query(sql) {
    if (sql.includes("SELECT created_at")) return { rowCount: 1, rows: [{ created_at: "2026-12-01T00:00:00Z" }] };
    this.lastSql = sql;
    return { rows: [{ telegram_user_id: "7", first_name: "Player", score: "90", rank: "1" }] };
  }};
  const result = await getLeaderboard(pool, { playerId: "7", period: "all-time" });
  assert.equal(result.period, "all-time");
  assert.equal(result.playerTp, 90);
  assert.equal(result.playerRank, 1);
  assert.equal(result.league, null);
  assert.match(
    pool.lastSql ?? "",
    /ORDER BY score DESC, created_at ASC, telegram_user_id ASC/
  );
  assert.ok(pool.lastSql?.includes("p.leaderboard_eligible = TRUE"));
});

test("leaderboard rejects invalid input and requires an existing player", async () => {
  const invalidIds = ["0", "00", "01", "9223372036854775808", "99999999999999999999", "", 1, null];
  for (const playerId of invalidIds) {
    await assert.rejects(getLeaderboard({ query: async () => ({ rowCount: 0, rows: [] }) }, { playerId }), TypeError);
    await assert.rejects(getListingPointsSummary({ query: async () => ({ rows: [] }) }, { playerId }), TypeError);
    await assert.rejects(recordLeaderboardAction({ query: async () => ({ rows: [] }) }, {
      playerId, createdAt: "2026-12-01", actionType: "tap"
    }), TypeError);
  }
  await assert.rejects(getLeaderboard({}, { playerId: "1" }), TypeError);
  const pool = { query: async () => ({ rowCount: 0, rows: [] }) };
  await assert.rejects(getLeaderboard(pool, { playerId: "1" }), error =>
    error instanceof GameError && error.code === "PLAYER_NOT_FOUND" && error.status === 404);
  await assert.rejects(getLeaderboard(pool, { playerId: "1", period: "daily" }), TypeError);
});


test("unverified imported saves never earn leaderboard TP or ledger entries", async () => {
  const calls = [];
  const client = { async query(sql) {
    calls.push(sql);
    if (sql.includes("SELECT weekly_tp")) return { rowCount: 0, rows: [] };
    if (sql.includes("INSERT INTO tycoon_weekly_scores")) {
      return { rowCount: 1, rows: [{ weekly_tp: "2", activity_tp: "0", empire_tp: "2", strategy_tp: "0", event_tp: "0" }] };
    }
    return { rowCount: 1, rows: [] };
  }};
  const skipped = await recordEligibleLeaderboardAction(client, {
    eligible: false, playerId: "7", createdAt: "2026-12-01", actionType: "buy"
  });
  assert.equal(skipped, null);
  assert.equal(calls.length, 0);
  const recorded = await recordEligibleLeaderboardAction(client, {
    eligible: true, playerId: "7", createdAt: "2026-12-01", actionType: "buy"
  });
  assert.ok(recorded);
  assert.equal(calls.filter(sql => sql.includes("INSERT INTO tycoon_listing_points_ledger")).length, 1);
});

test("ineligible migrated players are excluded from both leaderboard periods", async () => {
  const pool = { calls: [], async query(sql) {
    this.calls.push(sql);
    return { rowCount: 1, rows: [{ created_at: "2026-12-01T00:00:00Z", leaderboard_eligible: false }] };
  }};
  const weekly = await getLeaderboard(pool, {
    playerId: "7", period: "weekly", timestamp: Date.parse("2026-12-14T12:00:00Z")
  });
  const allTime = await getLeaderboard(pool, { playerId: "7", period: "all-time" });
  for (const result of [weekly, allTime]) {
    assert.equal(result.eligible, false);
    assert.deepEqual(result.entries, []);
    assert.equal(result.playerRank, null);
    assert.equal(result.playerTp, 0);
  }
  assert.equal(pool.calls.length, 2, "ineligible players must not trigger ranking queries");
});

test("taps stop writing leaderboard aggregates once the activity cap is reached", async () => {
  const calls = [];
  const client = { async query(sql) {
    calls.push(sql);
    if (sql.includes("SELECT weekly_tp")) {
      return {
        rowCount: 1,
        rows: [{ weekly_tp: "40", activity_tp: "40", empire_tp: "0", strategy_tp: "0", event_tp: "0" }]
      };
    }
    throw new Error("No write should be necessary after all caps are reached");
  }};
  const result = await recordLeaderboardAction(client, {
    playerId: "12345",
    createdAt: "2026-12-01T00:00:00Z",
    actionType: "tap",
    timestamp: Date.parse("2026-12-14T12:00:00Z")
  });
  assert.deepEqual(result, {
    weekly_tp: 40,
    activity_tp: 40,
    empire_tp: 0,
    strategy_tp: 0,
    event_tp: 0
  });
  assert.equal(calls.length, 1);
  assert.match(calls[0], /FOR UPDATE/);
});
