import { chromium } from "playwright";
import { writeFileSync } from "node:fs";

const browser = await chromium.launch({ args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
const notes = [];
page.on("pageerror", (e) => errors.push("page:" + e.message));
page.on("console", (m) => {
  if (m.type() === "error") errors.push("console:" + m.text());
});

async function shot(name) {
  await page.screenshot({ path: `/workspace/screenshots/${name}.png` });
}
async function st() {
  return page.evaluate(() => window.__controlsTest?.getState?.() ?? null);
}
async function waitMode(want, ms = 6000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const m = await page.evaluate(() => window.__controlsTest?.getMode?.());
    if (m === want) return true;
    await page.waitForTimeout(60);
  }
  return false;
}

await page.goto("http://127.0.0.1:8080/", { waitUntil: "networkidle" });
await page.waitForTimeout(1000);
await shot("qa-01-title");

await page.getByRole("button", { name: "How to play" }).click();
await page.waitForTimeout(400);
await shot("qa-02-howto");
await page.getByRole("button", { name: "Back" }).click();
await page.waitForTimeout(250);

await page.getByRole("button", { name: "Start race" }).click();
const raced = await waitMode("race");
notes.push({ step: "countdown->race", raced });
await shot("qa-03-go");

const track = await page.evaluate(() => window.__controlsTest?.getTrack?.());
notes.push({ step: "track", track });

// Controls: A left, D right
await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyA"]));
await page.waitForTimeout(350);
const left = await st();
await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyD"]));
await page.waitForTimeout(500);
const right = await st();
await page.evaluate(() => window.__controlsTest?.setKeys?.([]));
notes.push({
  step: "steer",
  aLeft: (left?.heading ?? 0) > 0 && (left?.x ?? 0) < 0.1,
  dRight: (right?.heading ?? 0) < 0,
  left,
  rightYaw: right?.heading,
  rightX: right?.x,
});
await shot("qa-04-steer");

// Drive pack
await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyW"]));
await page.waitForTimeout(2200);
await shot("qa-05-pack");
const pack1 = await page.evaluate(() => window.__controlsTest?.pack?.());
const mid = await st();
notes.push({ step: "mid-drive", mid, pack: pack1 });

// Rainbow
await page.evaluate(() => {
  window.__controlsTest?.warp?.("rainbow");
  window.__controlsTest?.setKeys?.(["KeyW"]);
});
await page.waitForTimeout(800);
await shot("qa-06-rainbow");
notes.push({ step: "rainbow", s: await st() });

// Boost pad
await page.evaluate(() => window.__controlsTest?.warp?.("boost"));
await page.waitForTimeout(500);
await shot("qa-07-boost");
notes.push({ step: "boost", s: await st() });

// Successful ramp: warp ramp with speed, hold W, wait through gap
await page.evaluate(() => {
  window.__controlsTest?.warp?.("ramp");
  window.__controlsTest?.setKeys?.(["KeyW"]);
});
await page.waitForTimeout(250);
const onRamp = await st();
await shot("qa-08-ramp");
await page.waitForTimeout(1400);
const afterJump = await st();
await shot("qa-09-after-jump");
notes.push({ step: "jump-attempt", onRamp, afterJump });

// Missed jump: hop 0 onto gap
await page.evaluate(() => {
  const c = window.__controlsTest;
  c?.warp?.("gap");
  c?.setX?.(0);
});
await page.waitForTimeout(200);
const miss = await st();
await shot("qa-10-miss-gap");
await page.waitForTimeout(1400);
const respawn = await st();
await shot("qa-11-respawn");
notes.push({ step: "miss-gap", miss, respawn });

// Side fall
await page.evaluate(() => {
  window.__controlsTest?.warp?.("normal");
  window.__controlsTest?.setX?.(1.7);
});
await page.waitForTimeout(250);
const side = await st();
await shot("qa-12-sidefall");
notes.push({ step: "side-fall", side });
await page.waitForTimeout(1400);

// Items
for (const [item, wait] of [
  ["boost", 400],
  ["shield", 350],
  ["star", 400],
  ["emp", 400],
  ["slick", 400],
  ["comet", 500],
]) {
  await page.evaluate((id) => {
    window.__controlsTest?.warp?.("normal");
    window.__controlsTest?.setX?.(0);
    window.__controlsTest?.giveItem?.(id);
    window.__controlsTest?.setKeys?.(["KeyW"]);
  }, item);
  await page.keyboard.press("Space");
  await page.waitForTimeout(wait);
  await shot(`qa-item-${item}`);
  notes.push({ step: "item-" + item, s: await st() });
}

// Asteroids: drive 8s on normal
await page.evaluate(() => {
  window.__controlsTest?.warp?.("normal");
  window.__controlsTest?.setKeys?.(["KeyW"]);
});
await page.waitForTimeout(8000);
await shot("qa-13-asteroids");
notes.push({ step: "asteroids", s: await st(), pack: await page.evaluate(() => window.__controlsTest?.pack?.()) });

// Finish
await page.evaluate(() => window.__controlsTest?.finish?.());
await page.waitForTimeout(400);
await shot("qa-14-results");
notes.push({ step: "results", mode: await page.evaluate(() => window.__controlsTest?.getMode?.()) });

// Mobile
await page.setViewportSize({ width: 390, height: 844 });
await page.getByRole("button", { name: "Race again" }).click();
await waitMode("race");
await page.waitForTimeout(400);
await shot("qa-15-mobile");

writeFileSync("/tmp/full-qa.json", JSON.stringify({ errors, notes }, null, 2));
console.log(JSON.stringify({ errors, summary: notes.map((n) => n.step) }));
await browser.close();
