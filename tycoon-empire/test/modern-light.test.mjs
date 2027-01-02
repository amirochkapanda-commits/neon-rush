import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const css = readFileSync(new URL("../modern-light.css", import.meta.url), "utf8");
const baseCss = readFileSync(new URL("../game-base.css", import.meta.url), "utf8");
const styles = baseCss + "\n" + css;

test("share metadata avoids advertising an unverified image", () => {
  assert.match(html, /property="og:title"/);
  assert.match(html, /property="og:description"/);
  assert.match(html, /name="twitter:card" content="summary"/);
  assert.match(html, /rel="icon" type="image\/svg\+xml" href="\.\/assets\/empire-factory\.svg"/);
  assert.doesNotMatch(html, /og:image|twitter:image/);
});

test("Modern Light overrides are loaded after the legacy base stylesheet", () => {
  const baseLink = html.indexOf('<link rel="stylesheet" href="./game-base.css?v=0.1.0">');
  const themeLink = html.indexOf('<link rel="stylesheet" href="./modern-light.css?v=0.1.8">');
  assert.ok(baseLink >= 0, "base stylesheet must be present");
  assert.ok(themeLink > baseLink, "theme stylesheet must load after base styles so equal-specificity overrides win");
});

test("Modern Light stylesheet is loaded as a versioned layer without changing gameplay modules", () => {
  assert.ok(html.includes('<link rel="stylesheet" href="./game-base.css?v=0.1.0">'));
  assert.match(html, /name="theme-color" content="#f5f7f2"/);
  assert.match(html, /setHeaderColor\("#f5f7f2"\)/);
  assert.match(html, /setBackgroundColor\("#f4f7f2"\)/);
  assert.doesNotMatch(styles, /html\{[^}]*touch-action:\s*manipulation/i);
  assert.match(styles, /\.tap-button\{[^}]*touch-action:\s*manipulation/i);
  assert.match(html, /id="tapButton"/);
  assert.match(html, /id="businessScreen"/);
  assert.match(html, /id="tasksScreen"/);
  assert.match(html, /id="friendsScreen"/);
  assert.match(html, /id="ratingScreen"/);
});

test("Modern Light defines a readable light palette and accessible focus states", () => {
  assert.match(css, /color-scheme:\s*light/);
  assert.match(css, /--bg:\s*#f4f7f2/);
  assert.match(css, /--text:\s*#1b2b20/);
  assert.match(css, /--muted:\s*#586a5b/);
  assert.match(css, /button:focus-visible/);
  assert.match(css, /outline:\s*2px solid #267848/);
});


test("Modern Light muted and inactive text meets AA contrast on its light surfaces", () => {
  const muted = "#586a5b";
  const luminance = (hex) => {
    const values = hex.slice(1).match(/.{2}/g).map((part) => parseInt(part, 16) / 255);
    const [r, g, b] = values.map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (foreground, background) => {
    const a = luminance(foreground), b = luminance(background);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  };
  for (const surface of ["#ffffff", "#f4f7f2", "#edf5e9", "#e8f3e5", "#edf1eb"]) {
    assert.ok(ratio(muted, surface) >= 4.5, `muted text contrast is too low on ${surface}`);
  }
  assert.doesNotMatch(css, /#647568|#718174|#879287/i);
  assert.match(css, /--muted:\s*#586a5b/i);
});


test("Modern Light reward, tertiary and footer text keeps AA contrast on light panels", () => {
  const luminance = (hex) => {
    const values = hex.slice(1).match(/.{2}/g).map((part) => parseInt(part, 16) / 255);
    const [r, g, b] = values.map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (foreground, background) => {
    const a = luminance(foreground), b = luminance(background);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  };
  for (const surface of ["#ffffff", "#e0efdf", "#edf5e9", "#edf1eb", "#f4f7f2"]) {
    assert.ok(contrast("#845315", surface) >= 4.5, `reward/accent contrast is too low on ${surface}`);
  }
  for (const surface of ["#ffffff", "#edf5e9", "#f4f7f2"]) {
    assert.ok(contrast("#805149", surface) >= 4.5, `status contrast is too low on ${surface}`);
  }
  assert.doesNotMatch(css, /#657568|#607365|#667568|#758477|#98601b|#94645c/i);
  assert.match(css, /--gold:\s*#845315/i);
  assert.match(css, /\.footer-note\s*\{\s*color:\s*#586a5b/i);
});

test("Modern Light restyles all five game tabs and their core interactive surfaces", () => {
  for (const selector of [
    "#homeScreen .tap-panel",
    "#homeScreen .hero",
    "#businessScreen .business",
    "#businessScreen .research",
    "#tasksScreen .quest",
    "#friendsScreen .referral-desk",
    "#ratingScreen .ranking-sheet",
    "#profileScreen .dossier-ledger",
    ".nav"
  ]) {
    assert.ok(css.includes(selector), `missing light-theme coverage for ${selector}`);
  }
  assert.match(css, /#businessScreen \.business \.biz-actions \.buy-btn/);
  assert.match(css, /#tasksScreen \.claim-btn\.ready/);
});

test("Modern Light preserves compact layouts and reduced-motion preferences", () => {
  assert.match(css, /@media \(max-width: 390px\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.doesNotMatch(css, /user-scalable\s*=\s*no|maximum-scale\s*=\s*1/i);
});

test("factory tap area blocks pinch zoom locally while the rest of the page remains zoomable", () => {
  const factoryRule = css.match(/#homeScreen \.tap-button\.mascot-button\s*\{([^}]*)\}/);
  assert.ok(factoryRule, "the factory control must have a scoped touch-action rule");
  assert.match(factoryRule[1], /touch-action:\s*pan-x\s+pan-y\s*!important/);
  assert.doesNotMatch(css, /(?:^|[},\s])(?:html|body|\.app)\s*\{[^}]*touch-action:\s*(?:none|pan-x\s+pan-y)/s);
  assert.doesNotMatch(html, /user-scalable\s*=\s*no|maximum-scale\s*=\s*1/i);
});


test("home factory control keeps its artwork transparent instead of inheriting the lime action-button fill", () => {
  const factoryRuleStart = css.lastIndexOf("#homeScreen .tap-button.mascot-button {");
  assert.ok(factoryRuleStart >= 0, "the factory needs its own visual treatment");
  const factoryRuleEnd = css.indexOf("}", factoryRuleStart);
  const factoryRule = css.slice(factoryRuleStart, factoryRuleEnd);
  assert.match(factoryRule, /background:\s*transparent/);
  assert.match(factoryRule, /box-shadow:\s*none/);
  assert.match(factoryRule, /border:\s*0/);
});

test("home brand header uses a light surface with readable brand and profile text", () => {
  assert.match(css, /\.top\s*\{[^}]*background:\s*#fff/s);
  assert.match(css, /\.top \.brand-name\s*\{\s*color:\s*#1b2b20/);
  assert.match(css, /\.top \.brand-sub\s*\{\s*color:\s*#586a5b/);
  assert.match(css, /\.top \.profile-chip\s*\{[^}]*background:\s*#f4f7f2/s);
});


test("factory SVG keeps the building visible in iOS WebViews without an SVG group filter", () => {
  const svg = readFileSync(new URL("../assets/empire-factory.svg", import.meta.url), "utf8");
  assert.doesNotMatch(svg, /<g\s+filter=/, "the main building group must not depend on an SVG filter");
  assert.match(styles, /#homeScreen \.tap-mascot\s*\{[^}]*filter:\s*drop-shadow/s,
    "the factory keeps its depth through the CSS image shadow");
});


test("base game styles are loaded from a cacheable stylesheet instead of a large inline style block", () => {
  const baseCss = readFileSync(new URL("../game-base.css", import.meta.url), "utf8");
  assert.ok(baseCss.length > 200000, "the extracted legacy base layer must remain complete");
  assert.ok(html.includes('<link rel="stylesheet" href="./game-base.css?v=0.1.0">'));
  assert.doesNotMatch(html, /<style>/i);
  assert.match(baseCss, /@layer foundation, ledger, folio/);
  assert.match(baseCss, /@layer referral0929/);
});


test("Modern Light city atlas uses readable light map, parcel and legend surfaces", () => {
  for (const selector of [
    "#homeScreen .atlas-map",
    "#homeScreen .atlas-lot",
    "#homeScreen .atlas-lot.is-built",
    "#homeScreen .atlas-lot.is-open",
    "#homeScreen .atlas-lot.is-locked",
    "#homeScreen .atlas-legend"
  ]) {
    assert.ok(css.includes(selector), `missing light city-atlas treatment for ${selector}`);
  }
  assert.match(css, /#homeScreen \.atlas-map\s*\{[^}]*background-color:\s*#edf4e9/s);
  assert.match(css, /#homeScreen \.atlas-lot-name\s*\{\s*color:\s*#26382a/);
  assert.match(css, /#homeScreen \.atlas-lot\s*\{\s*transform:\s*none/);
});


test("Modern Light ranking metadata keeps note and status rows readable on white sheets", () => {
  assert.match(css, /#ratingScreen \.ranking-sheet \.setting-note\s*\{\s*color:\s*#586a5b/);
  assert.match(css, /#ratingScreen \.ranking-sheet \.setting-row\s*\{\s*color:\s*#586a5b/);
  assert.match(css, /#ratingScreen \.ranking-sheet \.setting-row strong\s*\{\s*color:\s*#26382a/);
});


test("Modern Light business cards override the legacy grid and keep the record readable on narrow phones", () => {
  assert.match(css, /#businessScreen \.business\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s+88px/s);
  assert.match(css, /#businessScreen \.business \.biz-scene\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/s);
  assert.match(css, /#businessScreen \.business \.biz-record\s*\{[^}]*grid-column:\s*1;[^}]*grid-row:\s*2/s);
  assert.match(css, /#businessScreen \.business \.biz-actions\s*\{[^}]*grid-column:\s*2;[^}]*grid-row:\s*2/s);
  assert.match(css, /#businessScreen \.business \.biz-icon\s*\{\s*display:\s*none/);
  assert.match(css, /@media \(max-width: 390px\)[\s\S]*#businessScreen \.business\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s+82px/s);
});


test("business cards keep readable full-width details and balanced purchase controls on mobile", () => {
  const layout = css.slice(css.lastIndexOf("/* Business cards: use the full content width"));
  assert.match(layout, /#businessScreen \.business\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/s);
  assert.match(layout, /#businessScreen \.business \.biz-record\s*\{[^}]*grid-column:\s*1;[^}]*grid-row:\s*2/s);
  assert.match(layout, /#businessScreen \.business \.biz-actions\s*\{[^}]*grid-column:\s*1;[^}]*grid-row:\s*3/s);
  assert.match(layout, /grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(layout, /@media \(max-width: 340px\)[\s\S]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  assert.match(layout, /min-height:\s*46px/);
});


test("tasks, friends and leaderboard use consistent light mobile surfaces and readable controls", () => {
  const coreTabs = css.slice(css.lastIndexOf("/* Core tabs: consistent light surfaces"));
  for (const selector of ["#tasksScreen .quest-list", "#tasksScreen .quest {", "#tasksScreen #achievementList", "#friendsScreen .referral-desk", "#friendsScreen .referral-reward", "#ratingScreen .ranking-register", "#ratingScreen .ranking-sheet", "#ratingScreen .leaderboard-list"]) {
    assert.ok(coreTabs.includes(selector), "missing core tab layout rule: " + selector);
  }
  assert.match(coreTabs, /@media \(max-width: 390px\)[\s\S]*#tasksScreen \.quest \{[\s\S]*grid-template-columns:\s*34px minmax\(0,1fr\)/);
  assert.match(coreTabs, /min-height:\s*44px/);
});


test("app shell and home tab have consistent compact mobile header and safe-area navigation", () => {
  const shell = css.slice(css.lastIndexOf("/* App shell and home:"));
  for (const selector of [".app > .top", ".app > .top .brand-mark", ".app > .top .profile-chip", ".app > .nav", ".app > .nav .nav-btn.active", "#homeScreen > .tap-panel", "#homeScreen .energy-meter"]) {
    assert.ok(shell.includes(selector), "missing shell/home styling: " + selector);
  }
  assert.match(shell, /env\(safe-area-inset-bottom\)/);
  assert.match(shell, /@media \(max-width: 390px\)[\s\S]*\.app > \.nav \.nav-btn/);
  assert.match(shell, /min-height:\s*54px/);
});


test("factory tap animation is explicitly defined and energy and city labels remain high-contrast", () => {
  assert.match(css, /@keyframes te-factory-press-017/);
  assert.match(css, /\.tap-button\.mascot-button\.is-hit \.tap-mascot\s*\{[^}]*animation:\s*te-factory-press-017/s);
  assert.match(css, /#homeScreen \.energy-meter-caption span,\s*#homeScreen \.energy-note \{ color: #e5eddc; opacity: 1; \}/);
  assert.match(css, /#homeScreen \.atlas-lot-count\s*\{[^}]*left: 50%; right: auto/s);
  assert.match(css, /\.top \.profile-chip \.profile-name \{ display: none; \}/);
  assert.match(css, /\.top \.profile-chip \.avatar\s*\{[^}]*font-size: 20px/s);
});


test("investment recommendation has a compact responsive layout and visible action state", () => {
  assert.match(css, /#businessScreen \.investment-pick\s*\{[^}]*grid-template-columns:\s*minmax\(0,1fr\) minmax\(112px,auto\)/s);
  assert.match(css, /#businessScreen \.investment-pick-action:disabled\s*\{[^}]*opacity:\s*1/s);
  assert.match(css, /@media \(max-width: 390px\)\s*\{\s*#businessScreen \.investment-pick\s*\{[^}]*grid-template-columns:\s*minmax\(0,1fr\)/s);
});
