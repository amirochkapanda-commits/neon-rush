import { createHash } from "node:crypto";
import { createInitialState, sanitizeGameState, encodePersistedGameState, decodePersistedGameState, GameError } from "./game.mjs";
import { MAX_DATE_TIMESTAMP } from "../tycoon-empire/daily-rules.mjs";

function stableJson(value) {
  if (Array.isArray(value)) return "[" + value.map(stableJson).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.keys(value).sort().map(key => JSON.stringify(key) + ":" + stableJson(value[key])).join(",") + "}";
  }
  return JSON.stringify(value);
}

export function prepareLegacySaveImport(rawState, timestamp = Date.now()) {
  if (!Number.isSafeInteger(timestamp) || timestamp < 0 || timestamp > MAX_DATE_TIMESTAMP ||
      !rawState || typeof rawState !== "object" || Array.isArray(rawState) ||
      !rawState.businesses || typeof rawState.businesses !== "object" || Array.isArray(rawState.businesses)) {
    throw new GameError("INVALID_LEGACY_SAVE", "Файл старого сохранения имеет неверный формат.");
  }
  const state = decodePersistedGameState(rawState, timestamp).state;
  // Imported client timestamps must never create retroactive offline income.
  state.lastAt = timestamp;
  state.lastTapAt = 0;
  // Imported client timestamps must not grant retroactive energy regeneration.
  state.energyAt = timestamp;
  if (state.daily.date !== createInitialState(timestamp).daily.date) {
    state.daily = createInitialState(timestamp).daily;
  }
  const sourceHash = createHash("sha256").update(stableJson(rawState)).digest("hex");
  return Object.freeze({ state, sourceHash });
}

export function isPristineServerSave(state, timestamp = Date.now()) {
  const baseline = sanitizeGameState(createInitialState(timestamp), timestamp);
  const normalize = value => JSON.stringify({
    ...value,
    lastAt: 0,
    lastTapAt: 0,
    energyAt: 0,
    daily: { ...value.daily, date: "normalized" }
  });
  return normalize(sanitizeGameState(state, timestamp)) === normalize(baseline);
}

export async function migrateLegacySave(pool, identity, rawState, timestamp = Date.now()) {
  const { state, sourceHash } = prepareLegacySaveImport(rawState, timestamp);
  if (!pool || typeof pool.connect !== "function") {
    throw new GameError("DATABASE_NOT_READY", "Game storage is not configured yet.", 503);
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      "INSERT INTO tycoon_players (telegram_user_id, first_name, username, game_state) " +
      "VALUES ($1, $2, $3, $4::jsonb) ON CONFLICT (telegram_user_id) DO NOTHING",
      [identity.id, identity.firstName, identity.username, JSON.stringify(encodePersistedGameState(createInitialState(timestamp)))]
    );
    const selected = await client.query(
      "SELECT game_state, revision FROM tycoon_players WHERE telegram_user_id = $1 FOR UPDATE",
      [identity.id]
    );
    if (selected.rowCount !== 1) throw new GameError("PLAYER_NOT_FOUND", "Не удалось открыть серверное сохранение.", 409);
    const decoded = decodePersistedGameState(selected.rows[0].game_state, timestamp);
    const revision = Number(selected.rows[0].revision);
    const prior = await client.query(
      "SELECT source_hash FROM tycoon_save_migrations WHERE telegram_user_id = $1",
      [identity.id]
    );
    if (prior.rowCount === 1) {
      if (prior.rows[0].source_hash !== sourceHash) {
        throw new GameError("SAVE_ALREADY_MIGRATED", "Для этого аккаунта уже переносилось другое сохранение.", 409);
      }
      await client.query("COMMIT");
      return { state: decoded.state, revision, alreadyImported: true };
    }
    if (!Number.isSafeInteger(revision) || revision < 0 ||
        revision >= Number.MAX_SAFE_INTEGER || !isPristineServerSave(decoded.state, timestamp)) {
      throw new GameError("SAVE_MIGRATION_NOT_AVAILABLE", "На сервере уже есть прогресс. Старое сохранение не было загружено.", 409);
    }
    // Session refreshes increment revision too. Eligibility is based on the
    // actual server game state, and the locked revision protects the write race.
    const updated = await client.query(
      "UPDATE tycoon_players SET game_state = $2::jsonb, leaderboard_eligible = FALSE, revision = revision + 1, updated_at = NOW(), last_seen_at = NOW() " +
      "WHERE telegram_user_id = $1 AND revision = $3 RETURNING revision",
      [identity.id, JSON.stringify(encodePersistedGameState(state)), revision]
    );
    if (updated.rowCount !== 1) {
      throw new GameError("SAVE_MIGRATION_CONFLICT", "Серверное сохранение изменилось. Обнови игру и повтори проверку.", 409);
    }
    const nextRevision = Number(updated.rows[0].revision);
    await client.query(
      "INSERT INTO tycoon_save_migrations (telegram_user_id, source_hash, imported_revision) VALUES ($1, $2, $3)",
      [identity.id, sourceHash, nextRevision]
    );
    await client.query("COMMIT");
    return { state, revision: nextRevision, alreadyImported: false };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
