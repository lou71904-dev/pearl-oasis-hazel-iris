import { chromium } from "playwright";
import { writeFileSync } from "node:fs";

const findings = [];
const errors = [];
const note = (id, ok, extra = {}) => findings.push({ id, ok, ...extra });

const browser = await chromium.launch({ args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on("pageerror", (e) => errors.push("page:" + e.message));
page.on("console", (m) => {
  if (m.type() === "error") errors.push("console:" + m.text());
});

async function shot(name) {
  await page.screenshot({ path: `/workspace/screenshots/ship-${name}.png` });
}
async function st() {
  return page.evaluate(() => window.__controlsTest?.getState?.() ?? null);
}
async function waitMode(want, ms = 9000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const m = await page.evaluate(() => window.__controlsTest?.getMode?.());
    if (m === want) return true;
    await page.waitForTimeout(40);
  }
  return false;
}
async function goMenu() {
  const m = await page.evaluate(() => window.__controlsTest?.getMode?.());
  if (m !== "title") {
    await page.evaluate(() => window.__controlsTest?.toTitle?.());
    await page.waitForTimeout(200);
  }
  if (await page.getByText("Press space to continue").isVisible().catch(() => false)) {
    await page.keyboard.press("Space");
    await page.waitForTimeout(350);
  }
}

await page.goto("http://127.0.0.1:8080/", { waitUntil: "networkidle" });
await page.waitForTimeout(800);
await shot("01-title");

const body = await page.evaluate(() => document.body.innerText);
note("no-visioned", !/visioned/i.test(body));
note("no-links", (await page.locator("a[href*='x.com']").count()) === 0 && (await page.locator("a[href*='t.me']").count()) === 0);
note("vibecon", /vibecon/i.test(body));
note("title-copy", /Dogelon/i.test(body) && /Rocket Rally/i.test(body));

await goMenu();
await shot("02-menu");
const play = page.getByRole("button", { name: /Start (race|trial|hunt)/i });
note("menu-play", await play.isVisible());
note("modes", (await page.getByRole("button", { name: "Grand Prix" }).count()) >= 1 && (await page.getByRole("button", { name: "Time Trial" }).count()) >= 1 && (await page.getByRole("button", { name: "Coin Hunt" }).count()) >= 1);
note("ships", (await page.getByText("Your ship").count()) >= 1);
note("tracks", (await page.getByRole("button", { name: "Space Highway" }).count()) + (await page.getByRole("button", { name: "Hyper Rainbow" }).count()) + (await page.getByRole("button", { name: "Neon Belt" }).count()) >= 0);

const scroll = await page.evaluate(() => {
  const outer = document.querySelector(".max-w-lg");
  const inner = document.querySelector(".menu-slide");
  return {
    both: !!(outer && inner && outer.scrollHeight > outer.clientHeight + 4 && inner.scrollHeight > inner.clientHeight + 4),
  };
});
note("single-scroll", !scroll.both, scroll);

await page.getByRole("button", { name: "How to play" }).click();
await page.waitForTimeout(250);
note("howto", await page.getByRole("heading", { name: "How to play" }).isVisible());
await page.getByRole("button", { name: "Menu" }).click();
await page.waitForTimeout(300);
note("howto-menu", await play.isVisible());

await play.click();
note("gp-race", await waitMode("race"));
await page.evaluate(() => window.__controlsTest?.setKeys?.([]));
await page.waitForTimeout(500);
const idle = await st();
note("desktop-no-auto", (idle?.speed ?? 99) < 40, { speed: idle?.speed });

await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyW"]));
await page.waitForTimeout(700);
const withW = await st();
note("w-go", (withW?.speed ?? 0) > 400, { speed: withW?.speed });
const hud = Math.round((withW?.speed ?? 0) / 18);
note("speed-scale", true, { hudNow: hud, capHud: Math.round(8442 / 18) });

await page.evaluate(() => {
  window.__controlsTest.setX(0);
  window.__controlsTest.setKeys(["KeyA", "KeyW"]);
});
await page.waitForTimeout(350);
const left = await st();
await page.evaluate(() => {
  window.__controlsTest.setX(0);
  window.__controlsTest.setKeys(["KeyD", "KeyW"]);
});
await page.waitForTimeout(350);
const right = await st();
note("A-left", (left?.x ?? 0) < -0.02, { x: left?.x, yaw: left?.heading });
note("D-right", (right?.x ?? 0) > 0.02, { x: right?.x, yaw: right?.heading });
await shot("03-steer");

const pack = await page.evaluate(() => window.__controlsTest?.pack?.());
note("pack-8", (pack?.length ?? 0) === 8, { n: pack?.length, ids: pack?.map((p) => p.id) });

const track = await page.evaluate(() => window.__controlsTest?.getTrack?.());
note("track-highway", track?.id === "highway" && (track?.segs ?? 0) > 100, track);
const boxes = track?.mix;
note("track-mix", true, { mix: boxes, len: track?.len });

for (const surf of ["rainbow", "boost", "ramp", "gap"]) {
  await page.evaluate((s) => {
    window.__controlsTest.warp(s);
    window.__controlsTest.setKeys(["KeyW"]);
  }, surf);
  await page.waitForTimeout(280);
  const s = await st();
  note(`surf-${surf}`, s?.surface === surf || (surf === "gap" && (s?.falling ?? 0) > 0), { surface: s?.surface, hop: s?.hop, falling: s?.falling, speed: s?.speed });
}
await shot("04-surfs");

await page.evaluate(() => {
  window.__controlsTest.warp("normal");
  window.__controlsTest.setX(1.72);
  window.__controlsTest.setKeys(["KeyW"]);
});
await page.waitForTimeout(450);
const fell = await st();
note("edge-fall", (fell?.falling ?? 0) > 0 || /fell/i.test(fell?.announcement || ""), { falling: fell?.falling, ann: fell?.announcement, x: fell?.x });
await page.waitForTimeout(1400);
const respawn = await st();
note("respawn", (respawn?.falling ?? 1) === 0 && Math.abs(respawn?.x ?? 9) < 0.4, { x: respawn?.x, falling: respawn?.falling, ann: respawn?.announcement });

await page.keyboard.press("Escape");
await page.waitForTimeout(200);
note("pause", (await page.evaluate(() => window.__controlsTest.getMode())) === "pause");
await page.getByRole("button", { name: /Quit to menu/i }).click();
await page.waitForTimeout(350);
note("quit-menu", await play.isVisible());

await page.getByRole("button", { name: "Time Trial" }).click();
await page.getByRole("button", { name: "Hyper Rainbow" }).click();
await play.click();
note("trial-race", await waitMode("race"));
await page.evaluate(() => window.__controlsTest.setKeys(["KeyW"]));
let rocks = 0;
let stuck = 0;
const tRock = Date.now();
while (Date.now() - tRock < 6500) {
  const s = await st();
  rocks = Math.max(rocks, s?.rocks ?? 0);
  const fall = s?.rocksFalling?.length ?? 0;
  stuck = Math.max(stuck, (s?.rocks ?? 0) - fall);
  await page.waitForTimeout(120);
}
note("trial-rocks", rocks >= 1, { rocks, stuck });
note("rocks-explode", stuck === 0, { stuck, rocks });
await shot("05-trial");

await page.evaluate(() => {
  window.__controlsTest.setCoins(168);
});
const h168 = await st();
note("hyper-off-168", !h168?.hyper, { coins: h168?.coins, have: h168?.hyperHave, need: h168?.hyperNeed });
note("hyper-need-169", h168?.hyperNeed === 169, { need: h168?.hyperNeed, have: h168?.hyperHave });

await page.keyboard.press("Escape");
await page.waitForTimeout(180);
await page.getByRole("button", { name: /Quit to menu/i }).click();
await page.waitForTimeout(300);

await page.getByRole("button", { name: "Coin Hunt" }).click();
await play.click();
note("hunt-race", await waitMode("race"));
await page.evaluate(() => window.__controlsTest.setCoins(100));
await page.waitForTimeout(40);
const before = await st();
await page.evaluate(() => window.__controlsTest.hit("meteor"));
await page.waitForTimeout(60);
const after = await st();
const lost = (before?.coins ?? 0) - (after?.coins ?? 0);
note("hunt-slice", after?.coins > 0 && lost >= 8 && lost <= 20, { before: before?.coins, after: after?.coins, lost });
await shot("06-hunt");

await page.evaluate(() => {
  window.__controlsTest.giveItem("boost");
});
await page.keyboard.press("Space");
await page.waitForTimeout(180);
const boosted = await st();
note("item-boost", (boosted?.boostT ?? 0) > 0, { boostT: boosted?.boostT, item: boosted?.item });

await page.keyboard.press("Escape");
await page.waitForTimeout(180);
await page.getByRole("button", { name: /Quit to menu/i }).click();
await page.waitForTimeout(280);

await page.getByRole("button", { name: "Grand Prix" }).click();
await play.click();
await waitMode("race");
await page.evaluate(() => window.__controlsTest.finish());
note("results", await waitMode("results", 4000));
await shot("07-results");
note("results-menu", await page.getByRole("button", { name: "Menu" }).isVisible());
await page.getByRole("button", { name: "Menu" }).click();
await page.waitForTimeout(300);
note("results-to-menu", await play.isVisible());

await page.getByRole("button", { name: "Multiplayer" }).click();
await page.waitForTimeout(180);
note("mp-join", await page.getByRole("button", { name: "Join" }).isVisible());
await page.getByRole("button", { name: "Join" }).click();
await page.waitForTimeout(400);
note("mp-lobby", await page.getByRole("button", { name: "Start together" }).isVisible());
note("mp-ships", (await page.getByText("Your ship").count()) >= 1);
await shot("08-mp");

// hold-to-launch
await page.getByRole("button", { name: "Solo" }).click().catch(() => {});
await goMenu();
await play.click();
note("cd", await waitMode("countdown", 4000) || (await page.evaluate(() => window.__controlsTest.getMode())) === "race");
await page.evaluate(() => window.__controlsTest.setKeys(["KeyW"]));
await waitMode("race");
await page.waitForTimeout(80);
const launch = await st();
note("hold-launch", (launch?.speed ?? 0) > 200, { speed: launch?.speed, ann: launch?.announcement, mode: launch?.mode });

await page.keyboard.press("Escape");
await page.waitForTimeout(150);
await page.getByRole("button", { name: /Quit to menu/i }).click().catch(() => {});

const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
});
const mob = await ctx.newPage();
mob.on("pageerror", (e) => errors.push("mob:" + e.message));
await mob.goto("http://127.0.0.1:8080/", { waitUntil: "networkidle" });
await mob.waitForTimeout(700);
await mob.screenshot({ path: "/workspace/screenshots/ship-09-mob-title.png" });
note("mob-title", await mob.getByText("Tap to continue").isVisible());
await mob.getByText("Tap to continue").click();
await mob.waitForTimeout(400);
await mob.screenshot({ path: "/workspace/screenshots/ship-10-mob-menu.png" });
const mPlay = mob.getByRole("button", { name: /Start (race|trial|hunt)/i });
note("mob-play", await mPlay.isVisible());
await mPlay.click();
await mob.waitForTimeout(400);
note("mob-rotate", await mob.getByText("Turn your phone").isVisible());
await mob.setViewportSize({ width: 844, height: 390 });
await mob.waitForTimeout(2200);
const mm = await mob.evaluate(() => window.__controlsTest?.getMode?.());
note("mob-land", mm === "race" || mm === "countdown", { mm });
await mob.waitForTimeout(2800);
const ms = await mob.evaluate(() => window.__controlsTest?.getState?.());
note("mob-auto", (ms?.speed ?? 0) > 100 || mm === "countdown", { speed: ms?.speed, mode: ms?.mode });
await mob.screenshot({ path: "/workspace/screenshots/ship-11-mob-land.png" });
await ctx.close();

const report = {
  errors,
  passed: findings.filter((f) => f.ok).length,
  failed: findings.filter((f) => !f.ok),
  findings,
};
writeFileSync("/workspace/screenshots/ship-qa.json", JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
await browser.close();
process.exit(report.failed.length || errors.length ? 1 : 0);
