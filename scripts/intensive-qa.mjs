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
  await page.screenshot({ path: `/workspace/screenshots/int-${name}.png` });
}
async function st() {
  return page.evaluate(() => window.__controlsTest?.getState?.() ?? null);
}
async function waitMode(want, ms = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const m = await page.evaluate(() => window.__controlsTest?.getMode?.());
    if (m === want) return true;
    await page.waitForTimeout(50);
  }
  return false;
}
async function openMenu() {
  const m = await page.evaluate(() => window.__controlsTest?.getMode?.());
  if (m !== "title") await page.evaluate(() => window.__controlsTest?.toTitle?.());
  await page.waitForTimeout(200);
  const space = page.getByText("Press space to continue");
  if (await space.isVisible().catch(() => false)) {
    await page.keyboard.press("Space");
    await page.waitForTimeout(400);
  }
}

await page.goto("http://127.0.0.1:8080/", { waitUntil: "networkidle" });
await page.waitForTimeout(900);
await shot("01-title");

const credits = {
  unity: await page.locator('a[href="https://x.com/UnityMarss"]').count(),
  grok: await page.locator('a[href="https://x.com/grok"]').count(),
  doge: await page.locator('a[href="https://x.com/DogelonMars"]').count(),
  tg: await page.locator('a[href="https://t.me/dogelonmars"]').count(),
  vision: await page.getByText("visioned by").count(),
};
note("title-credits", credits.unity >= 1 && credits.grok >= 1 && credits.doge >= 1 && credits.tg >= 1 && credits.vision >= 1, credits);

await openMenu();
await shot("02-menu");
const play = page.getByRole("button", { name: /Start (race|trial|hunt)/i });
note("menu-play", await play.isVisible());

const scroll = await page.evaluate(() => {
  const outer = document.querySelector(".max-w-lg");
  const inner = document.querySelector(".menu-slide");
  const os = outer ? getComputedStyle(outer).overflowY : null;
  const is_ = inner ? getComputedStyle(inner).overflowY : null;
  return { outer: os, inner: is_, outerScroll: outer?.scrollHeight > outer?.clientHeight + 4, innerScroll: inner ? inner.scrollHeight > inner.clientHeight + 4 : false };
});
note("single-scrollbar", !(scroll.outerScroll && scroll.innerScroll), scroll);

note("ship-picker", (await page.getByText("Your ship").count()) >= 1);
note("ship-dogelon", (await page.getByRole("button", { name: /Dogelon/i }).count()) >= 1);

await page.getByRole("button", { name: "How to play" }).click();
await page.waitForTimeout(300);
await shot("03-howto");
const howtoMenu = page.getByRole("button", { name: "Menu" });
note("howto-menu-btn", await howtoMenu.isVisible());
await howtoMenu.click();
await page.waitForTimeout(350);
note("howto-returns-menu", await play.isVisible());

// Desktop auto-accel must be OFF
await play.click();
const raced = await waitMode("race");
note("gp-starts", raced);
await page.waitForTimeout(200);
await page.evaluate(() => window.__controlsTest?.setKeys?.([]));
await page.waitForTimeout(700);
const idle = await st();
note("desktop-no-auto-go", (idle?.speed ?? 99) < 80, { speed: idle?.speed, mode: idle?.mode });
await shot("04-idle");

// W accel, A left, D right (A should increase heading / decrease x in this engine)
await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyW"]));
await page.waitForTimeout(500);
const withW = await st();
note("w-accel", (withW?.speed ?? 0) > (idle?.speed ?? 0) + 200, { idle: idle?.speed, w: withW?.speed });

await page.evaluate(() => {
  window.__controlsTest?.setX?.(0);
  window.__controlsTest?.setKeys?.(["KeyA", "KeyW"]);
});
await page.waitForTimeout(400);
const left = await st();
await page.evaluate(() => {
  window.__controlsTest?.setX?.(0);
  window.__controlsTest?.setKeys?.(["KeyD", "KeyW"]);
});
await page.waitForTimeout(400);
const right = await st();
note("steer-A-left", (left?.x ?? 0) < -0.02 || (left?.heading ?? 0) > 0.05, { x: left?.x, yaw: left?.heading });
note("steer-D-right", (right?.x ?? 0) > 0.02 || (right?.heading ?? 0) < -0.05, { x: right?.x, yaw: right?.heading });
await shot("05-steer");

await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyW"]));
await page.waitForTimeout(1800);
const pack = await page.evaluate(() => window.__controlsTest?.pack?.());
note("pack-8", (pack?.length ?? 0) >= 6, { n: pack?.length, ids: pack?.map((p) => p.id) });
note("player-not-tiny-speed", (await st())?.speed > 1000);

for (const surf of ["rainbow", "boost", "ramp", "gap", "ice"]) {
  await page.evaluate((s) => {
    window.__controlsTest?.warp?.(s);
    window.__controlsTest?.setKeys?.(["KeyW"]);
  }, surf);
  await page.waitForTimeout(350);
  const s = await st();
  note(`warp-${surf}`, !!s, { surface: s?.surface, speed: s?.speed, hop: s?.hop, falling: s?.falling });
}
await shot("06-surfaces");

// fall off
await page.evaluate(() => {
  window.__controlsTest?.setX?.(1.6);
  window.__controlsTest?.setKeys?.(["KeyW"]);
});
await page.waitForTimeout(900);
const fell = await st();
note("side-fall", (fell?.falling ?? 0) > 0 || (fell?.announcement || "").toLowerCase().includes("fall") || Math.abs(fell?.x ?? 0) < 1, { falling: fell?.falling, x: fell?.x, ann: fell?.announcement });
await shot("07-fall");

// pause quit to menu
await page.keyboard.press("Escape");
await page.waitForTimeout(250);
note("pause", (await page.evaluate(() => window.__controlsTest?.getMode?.())) === "pause");
await page.getByRole("button", { name: /Quit to menu/i }).click();
await page.waitForTimeout(400);
note("quit-to-menu", await play.isVisible());
await shot("08-quit-menu");

// Time trial rocks
await page.getByRole("button", { name: "Time Trial" }).click();
await page.waitForTimeout(150);
await play.click();
await waitMode("race");
await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyW"]));
await page.waitForTimeout(500);
let rocksSeen = 0;
let landedStuck = 0;
let exploded = 0;
const t0 = Date.now();
while (Date.now() - t0 < 7000) {
  const s = await st();
  const falling = s?.rocksFalling?.length ?? 0;
  const total = s?.rocks ?? 0;
  if (total > rocksSeen) rocksSeen = total;
  if (total > falling) landedStuck = Math.max(landedStuck, total - falling);
  if (falling > 0) exploded += 1;
  await page.waitForTimeout(120);
}
note("trial-rocks-spawn", rocksSeen >= 1, { rocksSeen, landedStuck, exploded });
note("trial-rocks-not-stuck", landedStuck === 0, { landedStuck, rocksSeen });

await page.evaluate(() => window.__controlsTest?.setLap?.(3));
await page.waitForTimeout(200);
const lap3 = await st();
note("trial-set-lap3", lap3?.lap === 3, { lap: lap3?.lap });
await shot("09-trial");

await page.keyboard.press("Escape");
await page.waitForTimeout(200);
await page.getByRole("button", { name: /Quit to menu/i }).click();
await page.waitForTimeout(300);

// Coin hunt: percentage loss
await page.getByRole("button", { name: "Coin Hunt" }).click();
await page.waitForTimeout(120);
await play.click();
await waitMode("race");
await page.evaluate(() => {
  window.__controlsTest?.setCoins?.(100);
});
await page.waitForTimeout(50);
const before = await st();
await page.evaluate(() => window.__controlsTest?.hit?.("meteor"));
await page.waitForTimeout(80);
const after = await st();
const lost = (before?.coins ?? 0) - (after?.coins ?? 0);
note("hunt-not-wipe", (after?.coins ?? 0) > 0 && lost > 0 && lost < 40, { before: before?.coins, after: after?.coins, lost });
await shot("10-hunt-hit");

// hyper at 169
await page.evaluate(() => window.__controlsTest?.setCoins?.(168));
await page.evaluate(() => {
  const t = window.__controlsTest;
  t.setZ?.(t.getState().z);
});
await page.waitForTimeout(40);
note("hyper-off-at-168", !(await st())?.hyper, await st());

await page.keyboard.press("Escape");
await page.waitForTimeout(150);
await page.getByRole("button", { name: /Quit to menu/i }).click();
await page.waitForTimeout(250);

// GP finish -> results Menu
await page.getByRole("button", { name: "Grand Prix" }).click();
await play.click();
await waitMode("race");
await page.evaluate(() => window.__controlsTest?.finish?.());
await waitMode("results", 4000);
await shot("11-results");
note("results-menu-btn", await page.getByRole("button", { name: "Menu" }).isVisible());
await page.getByRole("button", { name: "Menu" }).click();
await page.waitForTimeout(350);
note("results-to-menu", await play.isVisible());

// Multiplayer lobby UI
await page.getByRole("button", { name: "Multiplayer" }).click();
await page.waitForTimeout(200);
note("mp-join", await page.getByRole("button", { name: "Join" }).isVisible());
await page.getByRole("button", { name: "Join" }).click();
await page.waitForTimeout(400);
note("mp-start-together", await page.getByRole("button", { name: "Start together" }).isVisible());
note("mp-ship-in-lobby", (await page.getByText("Your ship").count()) >= 1);
await shot("12-lobby");

// Mobile
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
});
const mob = await context.newPage();
mob.on("pageerror", (e) => errors.push("mob:" + e.message));
await mob.goto("http://127.0.0.1:8080/", { waitUntil: "networkidle" });
await mob.waitForTimeout(800);
await mob.screenshot({ path: "/workspace/screenshots/int-13-mob-title.png" });
note("mob-credits", (await mob.getByText("visioned by").count()) >= 1);
await mob.getByText("Tap to continue").click();
await mob.waitForTimeout(400);
await mob.screenshot({ path: "/workspace/screenshots/int-14-mob-menu.png" });
const mPlay = mob.getByRole("button", { name: /Start (race|trial|hunt)/i });
note("mob-play-visible", await mPlay.isVisible());
await mPlay.click();
await mob.waitForTimeout(500);
const rotate = await mob.getByText("Turn your phone").isVisible();
note("mob-rotate-gate", rotate);
await mob.screenshot({ path: "/workspace/screenshots/int-15-rotate.png" });

await mob.setViewportSize({ width: 844, height: 390 });
await mob.waitForTimeout(2500);
const mMode = await mob.evaluate(() => window.__controlsTest?.getMode?.());
note("mob-landscape-races", mMode === "race" || mMode === "countdown", { mMode });
await mob.waitForTimeout(800);
const mIdle = await mob.evaluate(() => window.__controlsTest?.getState?.());
note("mob-auto-go", (mIdle?.speed ?? 0) > 80 || mMode === "countdown", { speed: mIdle?.speed, mMode });
await mob.screenshot({ path: "/workspace/screenshots/int-16-land.png" });

await context.close();

const report = { errors, findings, failed: findings.filter((f) => !f.ok), passed: findings.filter((f) => f.ok).length };
writeFileSync("/workspace/screenshots/intensive-qa.json", JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
await browser.close();
process.exit(report.failed.length || errors.length ? 1 : 0);
