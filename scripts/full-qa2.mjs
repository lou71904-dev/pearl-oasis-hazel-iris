import { chromium } from "playwright";
import { writeFileSync } from "node:fs";

const browser = await chromium.launch({ args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error") errors.push("c:" + m.text());
});

const shot = (n) => page.screenshot({ path: `/workspace/screenshots/${n}.png` });
const st = () => page.evaluate(() => window.__controlsTest.getState());
const pack = () => page.evaluate(() => window.__controlsTest.pack());

await page.goto("http://127.0.0.1:8080/", { waitUntil: "networkidle" });
await page.waitForTimeout(900);
await shot("ft-01-title");

await page.getByRole("button", { name: "Start race" }).click();
for (let i = 0; i < 60; i++) {
  if ((await page.evaluate(() => window.__controlsTest?.getMode?.())) === "race") break;
  await page.waitForTimeout(70);
}

await page.evaluate(() => window.__controlsTest.setKeys(["KeyW"]));
await page.waitForTimeout(500);
await shot("ft-02-grid");
const grid = await pack();

// Steer
await page.evaluate(() => window.__controlsTest.setKeys(["KeyW", "KeyA"]));
await page.waitForTimeout(320);
const left = await st();
await page.evaluate(() => window.__controlsTest.setKeys(["KeyW", "KeyD"]));
await page.waitForTimeout(500);
const right = await st();
await page.evaluate(() => window.__controlsTest.setKeys(["KeyW"]));
await page.evaluate(() => window.__controlsTest.setX(0));
await shot("ft-03-steer");

// Bump Elon
const pre = await pack();
await page.evaluate(() => {
  const elon = window.__controlsTest.pack().find((r) => r.id === "elon");
  window.__controlsTest.setX(elon.x);
});
await page.waitForTimeout(280);
const bumped = await st();
const post = await pack();
await shot("ft-04-bump");
await page.evaluate(() => window.__controlsTest.setX(0));

// Wait for a falling asteroid, capture sky / mid / land
await page.evaluate(() => window.__controlsTest.setKeys(["KeyW"]));
let sky = null;
let mid = null;
let land = null;
for (let i = 0; i < 80; i++) {
  const s = await st();
  const f = s.rocksFalling || [];
  if (!sky && f.length && f[0].alt > f[0].max * 0.7) {
    sky = s;
    await shot("ft-05-skyfall");
  } else if (sky && !mid && f.length && f[0].alt < f[0].max * 0.55 && f[0].alt > f[0].max * 0.2) {
    mid = s;
    await shot("ft-06-midfall");
  } else if (sky && !land && s.rocks > 0 && f.length === 0) {
    land = s;
    await shot("ft-07-landed");
    break;
  }
  await page.waitForTimeout(80);
}
if (!sky) await shot("ft-05-skyfall");
if (!mid) await shot("ft-06-midfall");
if (!land) await shot("ft-07-landed");

await page.waitForTimeout(400);
await shot("ft-08-pack-later");
const later = await pack();

await page.evaluate(() => {
  window.__controlsTest.warp("rainbow");
  window.__controlsTest.setKeys(["KeyW"]);
});
await page.waitForTimeout(700);
await shot("ft-09-rainbow");
const rain = await pack();

await page.evaluate(() => {
  window.__controlsTest.warp("ramp");
  window.__controlsTest.setKeys(["KeyW"]);
});
await page.waitForTimeout(1500);
const jump = await st();
await shot("ft-10-jump");

await page.evaluate(() => window.__controlsTest.warp("gap"));
await page.waitForTimeout(200);
const miss = await st();
await shot("ft-11-miss");
await page.waitForTimeout(1400);
const respawn = await st();
await shot("ft-12-respawn");

await page.evaluate(() => {
  window.__controlsTest.warp("normal");
  window.__controlsTest.setX(1.68);
});
await page.waitForTimeout(220);
const side = await st();
await shot("ft-13-sidefall");

await page.evaluate(() => {
  window.__controlsTest.warp("normal");
  window.__controlsTest.setX(0);
  window.__controlsTest.setKeys(["KeyW"]);
  window.__controlsTest.giveItem("boost");
});
await page.keyboard.press("Space");
await page.waitForTimeout(350);
await shot("ft-14-boost");

await page.evaluate(() => window.__controlsTest.finish());
await page.waitForTimeout(350);
await shot("ft-15-results");

const report = {
  errors,
  steer: {
    aLeft: left.heading > 0.15 && left.x < 0.1,
    dRight: right.heading < left.heading,
    leftX: +left.x.toFixed(2),
    leftYaw: +left.heading.toFixed(2),
    rightX: +right.x.toFixed(2),
    rightYaw: +right.heading.toFixed(2),
  },
  grid: grid.map((r) => ({ id: r.id, dx: Math.round(r.z - grid[0].z), x: +r.x.toFixed(2), fall: +r.falling.toFixed(2) })),
  bump: {
    bumpT: bumped.bumpT,
    playerX: +bumped.x.toFixed(2),
    elonX: post.find((r) => r.id === "elon")?.x,
    elonFall: post.find((r) => r.id === "elon")?.falling,
    preDx: Math.round(pre[1].z - pre[0].z),
  },
  sky: sky ? { rocks: sky.rocks, falling: sky.rocksFalling } : null,
  mid: mid ? { rocks: mid.rocks, falling: mid.rocksFalling } : null,
  land: land ? { rocks: land.rocks, falling: land.rocksFalling } : null,
  laterVisible: later.filter((r) => !r.isPlayer).length,
  laterFall: later.filter((r) => r.falling > 0).map((r) => r.id),
  rainAhead: rain.filter((r) => r.z !== rain[0].z).length,
  jump: { surf: jump.surface, hop: Math.round(jump.hop), falling: jump.falling },
  miss: { falling: miss.falling, respawnFall: respawn.falling, respawnSurf: respawn.surface },
  sideFall: side.falling,
};
writeFileSync("/tmp/full-qa2.json", JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
await browser.close();
