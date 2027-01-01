const DAY_MS = 86_400_000;
export const MAX_DATE_TIMESTAMP = 8_640_000_000_000_000;

// One shared definition keeps client progress and server-authoritative claims aligned.
export const DAILY_QUESTS = Object.freeze([
  Object.freeze({ id: "tap10", target: 10, reward: 5 }),
  Object.freeze({ id: "buy3", target: 3, reward: 15 }),
  Object.freeze({ id: "upgrade1", target: 1, reward: 15 }),
  Object.freeze({ id: "earn500", target: 250, reward: 10 })
]);