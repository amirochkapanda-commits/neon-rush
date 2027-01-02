import test from "node:test";
import assert from "node:assert/strict";
import { clearStoredState, loadStoredState, resetStoredState, saveStoredState } from "../save-storage.mjs";

class MemoryStorage {
  values = new Map();
  failBackupWrites = false;
  failPrimaryWrites = false;
  failBackupRemovals = false;

  getItem(key) {
    return this.values.has(key) ? this.values.get(key) : null;
  }

  setItem(key, value) {
    if (this.failPrimaryWrites && key === "player") throw new Error("quota exceeded");
    if (this.failBackupWrites && key.endsWith("::previous")) {
      throw new Error("quota exceeded");
    }
    this.values.set(key, String(value));
  }

  removeItem(key) {
    if (this.failBackupRemovals && key.endsWith("::previous")) throw new Error("blocked");
    this.values.delete(key);
  }
}

function state(coins, kiosk = 0) {
  return {
    coins,
    lifetime: coins,
    taps: 0,
    buys: kiosk,
    businesses: { kiosk },
    daily: { date: "2026-12-14", taps: 0, buys: 0, earned: 0, claimed: false, quests: {} },
    lastAt: 1_800_000_000_000
  };
}

test("stores the latest save and rotates the previous valid save", () => {
  const storage = new MemoryStorage();
  saveStoredState(storage, "player", state(100));
  assert.equal(loadStoredState(storage, "player").state.coins, 100);
  assert.equal(storage.getItem("player::previous"), null);

  saveStoredState(storage, "player", state(250, 1));
  assert.equal(loadStoredState(storage, "player").state.coins, 250);
  assert.equal(JSON.parse(storage.getItem("player::previous")).coins, 100);
});

test("recovers a corrupted current save from the previous copy", () => {
  const storage = new MemoryStorage();
  saveStoredState(storage, "player", state(100));
  saveStoredState(storage, "player", state(250, 1));
  storage.setItem("player", "{broken json");

  const loaded = loadStoredState(storage, "player");
  assert.equal(loaded.recovered, true);
  assert.equal(loaded.corrupt, false);
  assert.equal(loaded.state.coins, 100);

  saveStoredState(storage, "player", loaded.state);
  assert.equal(loadStoredState(storage, "player").state.coins, 100);
});

test("reports corruption when neither copy is valid", () => {
  const storage = new MemoryStorage();
  storage.setItem("player", "{broken");
  storage.setItem("player::previous", "[]");

  const loaded = loadStoredState(storage, "player");
  assert.equal(loaded.state, null);
  assert.equal(loaded.recovered, false);
  assert.equal(loaded.corrupt, true);
});

test("treats a new browser profile as an empty save, not corruption", () => {
  const loaded = loadStoredState(new MemoryStorage(), "new-player");
  assert.deepEqual(loaded, { state: null, recovered: false, corrupt: false });
});

test("a full backup slot does not prevent writing the newest primary save", () => {
  const storage = new MemoryStorage();
  saveStoredState(storage, "player", state(100));
  storage.failBackupWrites = true;

  saveStoredState(storage, "player", state(500, 2));
  assert.equal(loadStoredState(storage, "player").state.coins, 500);
});

test("explicit reset clears both current and previous copies", () => {
  const storage = new MemoryStorage();
  saveStoredState(storage, "player", state(100));
  saveStoredState(storage, "player", state(250, 1));
  clearStoredState(storage, "player");

  assert.equal(storage.getItem("player"), null);
  assert.equal(storage.getItem("player::previous"), null);
  assert.equal(loadStoredState(storage, "player").corrupt, false);
});

test("rejects malformed state instead of persisting an unusable save", () => {
  const storage = new MemoryStorage();
  assert.throws(() => saveStoredState(storage, "player", { coins: "NaN" }), /invalid TYCOON EMPIRE save/i);
  assert.equal(storage.getItem("player"), null);
});


test("reset writes a fresh primary snapshot and removes the old recovery copy", () => {
  const storage = new MemoryStorage();
  saveStoredState(storage, "player", state(100));
  saveStoredState(storage, "player", state(250, 1));

  assert.equal(resetStoredState(storage, "player", state(0)), true);
  assert.equal(loadStoredState(storage, "player").state.coins, 0);
  assert.equal(storage.getItem("player::previous"), null);
});

test("reset does not overwrite the old save when the primary write fails", () => {
  const storage = new MemoryStorage();
  saveStoredState(storage, "player", state(250, 1));
  storage.failPrimaryWrites = true;

  assert.throws(() => resetStoredState(storage, "player", state(0)), /quota exceeded/);
  assert.equal(loadStoredState(storage, "player").state.coins, 250);
});

test("reset reports leftover recovery copy without losing the fresh primary", () => {
  const storage = new MemoryStorage();
  saveStoredState(storage, "player", state(250, 1));
  storage.failBackupRemovals = true;

  assert.equal(resetStoredState(storage, "player", state(0)), false);
  assert.equal(loadStoredState(storage, "player").state.coins, 0);
});


test("rejects coercible but non-numeric coin balances in stored saves", () => {
  const storage = new MemoryStorage();
  const valid = state(100);
  for (const coins of [null, "", " ", "100", true, false, [], {}]) {
    storage.setItem("player", JSON.stringify({ ...valid, coins }));
    const loaded = loadStoredState(storage, "player");
    assert.equal(loaded.state, null, String(coins));
    assert.equal(loaded.corrupt, true, String(coins));
    assert.throws(
      () => saveStoredState(storage, "player", { ...valid, coins }),
      /invalid TYCOON EMPIRE save/i,
      String(coins)
    );
  }
});
