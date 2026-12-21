import test from "node:test";
import assert from "node:assert/strict";
import { createTabHistory } from "../tab-history.mjs";

const tabs = ["home", "business", "tasks", "friends", "rating", "profile"];

test("starts on Mine with no Telegram back navigation", () => {
  const history = createTabHistory({ initialTab: "home", homeTab: "home", tabs });
  assert.equal(history.current, "home");
  assert.equal(history.canGoBack, false);
  assert.equal(history.length, 0);
});

test("navigates through tabs and returns in reverse order", () => {
  const history = createTabHistory({ tabs });
  assert.equal(history.navigate("business"), "business");
  assert.equal(history.navigate("friends"), "friends");
  assert.equal(history.navigate("profile"), "profile");
  assert.equal(history.canGoBack, true);

  assert.equal(history.back(), "friends");
  assert.equal(history.back(), "business");
  assert.equal(history.back(), "home");
  assert.equal(history.canGoBack, false);
});

test("does not add duplicate entries for the active tab or unknown tabs", () => {
  const history = createTabHistory({ tabs });
  assert.equal(history.navigate("home"), "home");
  assert.equal(history.navigate("not-a-screen"), "home");
  assert.equal(history.length, 0);
  history.navigate("tasks");
  history.navigate("tasks");
  assert.equal(history.length, 1);
});

test("falls back to Mine if initialized on a secondary screen without history", () => {
  const history = createTabHistory({ initialTab: "friends", homeTab: "home", tabs });
  assert.equal(history.canGoBack, true);
  assert.equal(history.back(), "home");
  assert.equal(history.canGoBack, false);
});

test("bounds history and keeps the most recent navigation entries", () => {
  const history = createTabHistory({ tabs, maxEntries: 2 });
  history.navigate("business");
  history.navigate("tasks");
  history.navigate("friends");
  assert.equal(history.length, 2);
  assert.equal(history.back(), "tasks");
  assert.equal(history.back(), "business");
  assert.equal(history.back(), "home");
});

test("reset clears history and rejects unsupported reset targets", () => {
  const history = createTabHistory({ tabs });
  history.navigate("business");
  history.navigate("rating");
  assert.equal(history.reset("tasks"), "tasks");
  assert.equal(history.length, 0);
  assert.equal(history.canGoBack, true, "secondary screens can still return to Mine after history reset");
  assert.equal(history.reset("unknown"), "home");
  assert.equal(history.canGoBack, false);
});
