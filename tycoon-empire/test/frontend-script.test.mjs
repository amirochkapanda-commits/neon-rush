import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const match = html.match(/<script type="module">([\s\S]*?)<\/script>/);
assert.ok(match, "the main module script must exist");
const source = match[1].replace(/^\s*import\s+.*?;\s*$/gm, "");

test("the complete inline frontend module parses as JavaScript", () => {
  assert.doesNotThrow(() => new vm.Script(source, { filename: "tycoon-empire/index.html#module" }));
});

test("frontend daily state uses shared UTC rules and counts offline income", () => {
  assert.match(match[1], /daily-rules\.mjs\?v=0\.4\.4/);
  assert.match(match[1], /getTodayElapsedMs/);
  assert.match(source, /const today = \(\) => utcDate\(Date\.now\(\)\)/);
  assert.match(source, /addMoney\(offline,false\)/);
  assert.match(source, /getTodayElapsedMs\(now,elapsed\)/);
  assert.match(source, /getDailyStreak\(state\.lastDailyClaim,state\.streak,Date\.now\(\)\)/);
});
