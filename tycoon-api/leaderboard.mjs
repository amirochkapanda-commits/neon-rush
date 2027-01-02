import { GameError } from "./game.mjs";
import { MAX_DATE_TIMESTAMP } from "../tycoon-empire/daily-rules.mjs";

const CATEGORY_CAPS = Object.freeze({ activity: 40, empire: 25, strategy: 20, events: 15 });
const MAX_POSTGRES_BIGINT = 9223372036854775807n;

function assertValidPlayerId(playerId) {
  if (typeof playerId !== "string" || !/^[1-9][0-9]{0,18}$/.test(playerId)) {
    throw new TypeError("playerId is invalid");
  }
  try {
    if (BigInt(playerId) > MAX_POSTGRES_BIGINT) throw new TypeError("playerId is invalid");
  } catch {
    throw new TypeError("playerId is invalid");
  }
}

function assertValidTimestamp(timestamp) {
  if (!Number.isSafeInteger(timestamp) || timestamp < 0 || timestamp > MAX_DATE_TIMESTAMP) {
    throw new TypeError("timestamp must be a valid Unix millisecond timestamp");
  }
}

function safeDisplayName(value) {
  return Array.from(String(value ?? "")
    .replace(/[\\u0000-\\u001f\\u007f-\\u009f\\u2028\\u2029]/g, " ")
    // Strip bidirectional formatting controls so names cannot visually reorder
    // adjacent leaderboard content or imitate another player's display.
    .replace(/[\\u061c\\u200e\\u200f\\u202a-\\u202e\\u2066-\\u2069]/g, "")
    .replace(/\\s+/g, " ")
    .trim())
    .slice(0, 64)
    .join("") || "Предприниматель";
}

export function getWeekStart(timestamp = Date.now()) {
  assertValidTimestamp(timestamp);
  const date = new Date(timestamp);
  const daysSinceMonday = (date.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - daysSinceMonday));
}

function validatedDateTimestamp(value) {
  if (!(value instanceof Date) && (typeof value !== "string" || value.trim() === "")) {
    throw new TypeError("valid account and week dates are required");
  }
  const timestamp = value instanceof Date ? value.getTime() : new Date(value).getTime();
  if (!Number.isSafeInteger(timestamp) || timestamp < 0 || timestamp > MAX_DATE_TIMESTAMP) {
    throw new TypeError("valid account and week dates are required");
  }
  return timestamp;
}

export function getLeaderboardLeague(createdAt, weekStart) {
  const created = validatedDateTimestamp(createdAt);
  const start = validatedDateTimestamp(weekStart);
  const ageDays = Math.max(0, Math.floor((start - created) / 86_400_000));
  if (ageDays < 14) return "rookie";
  if (ageDays < 60) return "rising";
  return "veteran";
}

// TP is a separate, non-spendable ranking metric, not currency or a listing promise.
export function leaderboardPointsForAction(actionType) {
  const points = {
    tap: { activity: 0.05 },
    claim_daily: { activity: 3 },
    claim_quest: { activity: 2 },
    buy: { empire: 2 },
    upgrade: { empire: 3 },
    research: { strategy: 5 },
    choose_doctrine: { strategy: 10 },
    trade_resource: { strategy: 0.5 },
    claim_achievement: { events: 5 }
  }[actionType];
  return points ? Object.freeze({ ...points }) : null;
}

export async function recordEligibleLeaderboardAction(client, { eligible, ...input } = {}) {
  if (eligible !== true) return null;
  return recordLeaderboardAction(client, input);
}

export async function recordLeaderboardAction(client, {
  playerId, createdAt, actionType, timestamp = Date.now()
} = {}) {
  if (!client || typeof client.query !== "function") throw new TypeError("transaction client is required");
  assertValidPlayerId(playerId);
  assertValidTimestamp(timestamp);
  const points = leaderboardPointsForAction(actionType);
  if (!points) return null;

  const weekStart = getWeekStart(timestamp);
  const weekKey = weekStart.toISOString().slice(0, 10);
  const league = getLeaderboardLeague(createdAt, weekStart);
  // Read the prior category totals under a row lock so the ledger records only
  // the points actually credited before each weekly category cap is reached.
  const priorResult = await client.query(
    "SELECT weekly_tp, activity_tp, empire_tp, strategy_tp, event_tp FROM tycoon_weekly_scores " +
    "WHERE telegram_user_id = $1 AND week_start = $2 FOR UPDATE",
    [playerId, weekKey]
  );
  const prior = priorResult.rows?.[0] ?? {};
  const categoryDeltas = [
    { category: "activity", current: Number(prior.activity_tp ?? 0), award: points.activity ?? 0, cap: CATEGORY_CAPS.activity },
    { category: "empire", current: Number(prior.empire_tp ?? 0), award: points.empire ?? 0, cap: CATEGORY_CAPS.empire },
    { category: "strategy", current: Number(prior.strategy_tp ?? 0), award: points.strategy ?? 0, cap: CATEGORY_CAPS.strategy },
    { category: "events", current: Number(prior.event_tp ?? 0), award: points.events ?? 0, cap: CATEGORY_CAPS.events }
  ].map(item => {
    const current = Number.isFinite(item.current) && item.current >= 0 ? Math.min(item.cap, item.current) : 0;
    const award = Number.isFinite(item.award) && item.award > 0 ? item.award : 0;
    return { category: item.category, credited: Math.max(0, Math.min(item.cap, current + award) - current) };
  });
  // Taps are frequent. Once every category has reached its weekly cap,
  // keep the score read-only instead of issuing a no-op aggregate upsert.
  if (categoryDeltas.every(delta => delta.credited <= 0)) {
    const activity = Math.min(CATEGORY_CAPS.activity, Math.max(0, Number(prior.activity_tp ?? 0) || 0));
    const empire = Math.min(CATEGORY_CAPS.empire, Math.max(0, Number(prior.empire_tp ?? 0) || 0));
    const strategy = Math.min(CATEGORY_CAPS.strategy, Math.max(0, Number(prior.strategy_tp ?? 0) || 0));
    const events = Math.min(CATEGORY_CAPS.events, Math.max(0, Number(prior.event_tp ?? 0) || 0));
    return Object.freeze({
      weekly_tp: activity + empire + strategy + events,
      activity_tp: activity,
      empire_tp: empire,
      strategy_tp: strategy,
      event_tp: events
    });
  }
  const values = [
    playerId, weekKey, league,
    points.activity ?? 0, points.empire ?? 0, points.strategy ?? 0, points.events ?? 0
  ];
  const result = await client.query(
    `INSERT INTO tycoon_weekly_scores
       (telegram_user_id, week_start, league, activity_tp, empire_tp, strategy_tp, event_tp, weekly_tp)
     VALUES ($1, $2, $3, LEAST(40::numeric, $4::numeric), LEAST(25::numeric, $5::numeric), LEAST(20::numeric, $6::numeric), LEAST(15::numeric, $7::numeric),
       LEAST(100::numeric, LEAST(40::numeric, $4::numeric) + LEAST(25::numeric, $5::numeric) + LEAST(20::numeric, $6::numeric) + LEAST(15::numeric, $7::numeric)))
     ON CONFLICT (telegram_user_id, week_start)
     DO UPDATE SET
       activity_tp = LEAST(40::numeric, tycoon_weekly_scores.activity_tp + EXCLUDED.activity_tp),
       empire_tp = LEAST(25::numeric, tycoon_weekly_scores.empire_tp + EXCLUDED.empire_tp),
       strategy_tp = LEAST(20::numeric, tycoon_weekly_scores.strategy_tp + EXCLUDED.strategy_tp),
       event_tp = LEAST(15::numeric, tycoon_weekly_scores.event_tp + EXCLUDED.event_tp),
       weekly_tp = LEAST(100::numeric,
         tycoon_weekly_scores.weekly_tp
         + GREATEST(0, LEAST(40::numeric, tycoon_weekly_scores.activity_tp + EXCLUDED.activity_tp) - tycoon_weekly_scores.activity_tp)
         + GREATEST(0, LEAST(25::numeric, tycoon_weekly_scores.empire_tp + EXCLUDED.empire_tp) - tycoon_weekly_scores.empire_tp)
         + GREATEST(0, LEAST(20::numeric, tycoon_weekly_scores.strategy_tp + EXCLUDED.strategy_tp) - tycoon_weekly_scores.strategy_tp)
         + GREATEST(0, LEAST(15::numeric, tycoon_weekly_scores.event_tp + EXCLUDED.event_tp) - tycoon_weekly_scores.event_tp)),
       updated_at = NOW()
     RETURNING weekly_tp, activity_tp, empire_tp, strategy_tp, event_tp`,
    values
  );
  if (result.rowCount !== 1) throw new Error("Leaderboard score was not recorded");
  for (const delta of categoryDeltas) {
    if (delta.credited <= 0) continue;
    await client.query(
      "INSERT INTO tycoon_listing_points_ledger (telegram_user_id, week_start, action_type, category, points) " +
      "VALUES ($1, $2, $3, $4, $5)",
      [playerId, weekKey, actionType, delta.category, delta.credited]
    );
  }
  return Object.freeze(Object.fromEntries(
    ["weekly_tp", "activity_tp", "empire_tp", "strategy_tp", "event_tp"]
      .map(key => [key, Number(result.rows[0][key])])
  ));
}

export async function getListingPointsSummary(pool, { playerId, limit = 20 } = {}) {
  if (!pool || typeof pool.query !== "function") throw new TypeError("database pool is required");
  assertValidPlayerId(playerId);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) throw new TypeError("limit must be between 1 and 50");

  // Read balance and history from one PostgreSQL statement snapshot so a concurrent
  // award cannot make the displayed balance disagree with the returned history.
  const result = await pool.query(
    "WITH balance AS (" +
      // Weekly aggregates are the leaderboard source of truth and have one row per player/week.
      // Summing them avoids scanning an ever-growing append-only history ledger on every profile read.
      "SELECT COALESCE(SUM(s.weekly_tp), 0)::text AS balance " +
      "FROM tycoon_weekly_scores s " +
      "JOIN tycoon_players p ON p.telegram_user_id = s.telegram_user_id " +
      "WHERE s.telegram_user_id = $1 AND p.leaderboard_eligible = TRUE" +
    "), history AS (" +
      "SELECT l.ledger_id, l.action_type, l.category, l.points, l.week_start, l.created_at " +
      "FROM tycoon_listing_points_ledger l " +
      "JOIN tycoon_players p ON p.telegram_user_id = l.telegram_user_id " +
      "WHERE l.telegram_user_id = $1 AND p.leaderboard_eligible = TRUE " +
      "ORDER BY l.ledger_id DESC LIMIT $2" +
    ") " +
    "SELECT balance.balance, history.action_type, history.category, history.points, " +
      "history.week_start, history.created_at " +
    "FROM balance LEFT JOIN history ON TRUE ORDER BY history.ledger_id DESC",
    [playerId, limit]
  );
  const rows = result.rows ?? [];
  const balance = Number(rows[0]?.balance ?? 0);
  if (!Number.isFinite(balance) || balance < 0) throw new Error("Listing Points balance is invalid");

  const entries = rows.filter(row => row.action_type !== null && row.action_type !== undefined).map(row => {
    const points = Number(row.points);
    const createdAt = new Date(row.created_at);
    if (!Number.isFinite(points) || points <= 0 || !Number.isFinite(createdAt.getTime()) ||
        typeof row.action_type !== "string" || typeof row.category !== "string") {
      throw new Error("Listing Points history contains invalid data");
    }
    return Object.freeze({
      actionType: row.action_type,
      category: row.category,
      points,
      weekStart: String(row.week_start).slice(0, 10),
      createdAt: createdAt.toISOString()
    });
  });
  return Object.freeze({ balance, entries: Object.freeze(entries) });
}

export async function getLeaderboard(pool, {
  playerId, period = "weekly", timestamp = Date.now()
} = {}) {
  if (!pool || typeof pool.query !== "function") throw new TypeError("database pool is required");
  assertValidPlayerId(playerId);
  if (!["weekly", "all-time"].includes(period)) throw new TypeError("period must be weekly or all-time");
  assertValidTimestamp(timestamp);

  const player = await pool.query(
    "SELECT created_at, leaderboard_eligible FROM tycoon_players WHERE telegram_user_id = $1",
    [playerId]
  );
  if (player.rowCount !== 1) {
    throw new GameError(
      "PLAYER_NOT_FOUND",
      "Player session is required before viewing the leaderboard.",
      404
    );
  }

  if (player.rows[0].leaderboard_eligible === false) {
    return Object.freeze({
      period,
      weekStart: period === "weekly" ? getWeekStart(timestamp).toISOString().slice(0, 10) : null,
      league: period === "weekly" ? getLeaderboardLeague(player.rows[0].created_at, getWeekStart(timestamp)) : null,
      eligible: false,
      entries: Object.freeze([]),
      playerRank: null,
      playerTp: 0
    });
  }

  let result, weekStart = null, league = null;
  if (period === "weekly") {
    weekStart = getWeekStart(timestamp);
    league = getLeaderboardLeague(player.rows[0].created_at, weekStart);
    result = await pool.query(
      `WITH ranked AS (
         SELECT p.telegram_user_id, p.first_name, s.weekly_tp,
           ROW_NUMBER() OVER (ORDER BY s.weekly_tp DESC, s.updated_at ASC, p.created_at ASC, p.telegram_user_id ASC) AS rank
         FROM tycoon_weekly_scores s
         JOIN tycoon_players p ON p.telegram_user_id = s.telegram_user_id
         WHERE s.week_start = $1 AND s.league = $2 AND p.leaderboard_eligible = TRUE
       )
       SELECT telegram_user_id, first_name, weekly_tp AS score, rank
       FROM ranked
       WHERE rank <= 50 OR telegram_user_id = $3
       ORDER BY rank`,
      [weekStart.toISOString().slice(0, 10), league, playerId]
    );
  } else {
    result = await pool.query(
      `WITH totals AS (
         SELECT p.telegram_user_id, p.first_name, p.created_at, SUM(s.weekly_tp) AS score
         FROM tycoon_players p
         JOIN tycoon_weekly_scores s ON s.telegram_user_id = p.telegram_user_id
         WHERE p.leaderboard_eligible = TRUE
         GROUP BY p.telegram_user_id, p.first_name, p.created_at
       ), ranked AS (
         SELECT telegram_user_id, first_name, score,
           ROW_NUMBER() OVER (ORDER BY score DESC, created_at ASC, telegram_user_id ASC) AS rank
         FROM totals
       )
       SELECT telegram_user_id, first_name, score, rank
       FROM ranked
       WHERE rank <= 50 OR telegram_user_id = $1
       ORDER BY rank`,
      [playerId]
    );
  }

  const entries = result.rows.map(row => {
    const rank = Number(row.rank);
    const tp = Number(row.score);
    if (!Number.isSafeInteger(rank) || rank < 1 || !Number.isFinite(tp) || tp < 0) {
      throw new Error("Leaderboard query returned invalid ranking data");
    }
    return Object.freeze({
      rank,
      name: safeDisplayName(row.first_name),
      tp
    });
  });
  const own = result.rows.find(row => row.telegram_user_id === playerId);
  return Object.freeze({
    period,
    weekStart: weekStart?.toISOString().slice(0, 10) ?? null,
    league,
    eligible: true,
    entries,
    playerRank: own ? Number(own.rank) : null,
    playerTp: own ? Number(own.score) : 0
  });
}

export const LEADERBOARD_CATEGORY_CAPS = CATEGORY_CAPS;
