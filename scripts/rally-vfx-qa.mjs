import { chromium } from "playwright";
import fs from "node:fs";

fs.mkdirSync("/workspace/screenshots", { recursive: true });

const browser = await chromium.launch({ args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on("pageerror", (e) => errors.push("page:" + String(e)));
page.on("console", (m) => {
  if (m.type() === "error") errors.push("console:" + m.text());
});

await page.goto("http://127.0.0.1:8080/", { waitUntil: "networkidle" });
await page.waitForTimeout(600);
await page.screenshot({ path: "/workspace/screenshots/vfx-01-title.png" });

await page.getByRole("button", { name: "Start race" }).click();
for (let i = 0; i < 60; i++) {
  const mode = await page.evaluate(() => window.__controlsTest?.getMode?.());
  if (mode === "race") break;
  await page.waitForTimeout(80);
}

await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyW"]));
await page.waitForTimeout(900);
await page.screenshot({ path: "/workspace/screenshots/vfx-02-flames.png" });

// Controls: A = left (heading increases)
await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyW"]));
await page.waitForTimeout(200);
const yaw0 = await page.evaluate(() => window.__controlsTest?.getYaw?.() ?? 0);
await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyW", "KeyA"]));
await page.waitForTimeout(450);
const yawA = await page.evaluate(() => window.__controlsTest?.getYaw?.() ?? 0);
await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyW"]));
await page.waitForTimeout(200);
const yaw1 = await page.evaluate(() => window.__controlsTest?.getYaw?.() ?? 0);
await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyW", "KeyD"]));
await page.waitForTimeout(450);
const yawD = await page.evaluate(() => window.__controlsTest?.getYaw?.() ?? 0);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const aLeft = wrap(yawA - yaw0) > 0.04;
const dRight = wrap(yawD - yaw1) < -0.04;

// Rumble should NOT fall
await page.evaluate(() => {
  window.__controlsTest?.setKeys?.(["KeyW"]);
  window.__controlsTest?.setX?.(1.15);
});
await page.waitForTimeout(280);
const rumble = await page.evaluate(() => ({
  x: window.__controlsTest?.getX?.() ?? 0,
  falling: window.__controlsTest?.getFalling?.() ?? 0,
}));
await page.screenshot({ path: "/workspace/screenshots/vfx-03-rumble.png" });

await page.evaluate(() => window.__controlsTest?.setX?.(1.32));
await page.waitForTimeout(220);
const lip = await page.evaluate(() => ({
  x: window.__controlsTest?.getX?.() ?? 0,
  falling: window.__controlsTest?.getFalling?.() ?? 0,
}));
await page.screenshot({ path: "/workspace/screenshots/vfx-03b-lip.png" });

// Void SHOULD fall, then respawn
await page.evaluate(() => {
  window.__controlsTest?.setKeys?.(["KeyW"]);
  window.__controlsTest?.setX?.(1.62);
});
let fell = false;
let fallShot = false;
for (let i = 0; i < 30; i++) {
  const info = await page.evaluate(() => ({
    x: window.__controlsTest?.getX?.() ?? 0,
    falling: window.__controlsTest?.getFalling?.() ?? 0,
  }));
  if (info.falling > 0) {
    fell = true;
    if (!fallShot) {
      await page.screenshot({ path: "/workspace/screenshots/vfx-04-falling.png" });
      fallShot = true;
    }
  }
  if (fell && info.falling === 0) break;
  await page.waitForTimeout(80);
}
if (!fallShot) await page.screenshot({ path: "/workspace/screenshots/vfx-04-falling.png" });
await page.waitForTimeout(200);
const after = await page.evaluate(() => ({
  x: window.__controlsTest?.getX?.() ?? 0,
  falling: window.__controlsTest?.getFalling?.() ?? 0,
}));
await page.screenshot({ path: "/workspace/screenshots/vfx-05-respawn.png" });

async function useItem(id, file) {
  await page.evaluate((item) => {
    window.__controlsTest?.setKeys?.(["KeyW"]);
    window.__controlsTest?.setX?.(0);
    window.__controlsTest?.giveItem?.(item);
  }, id);
  await page.keyboard.press("Space");
  await page.waitForTimeout(180);
  await page.screenshot({ path: `/workspace/screenshots/${file}` });
}

await useItem("boost", "vfx-06-boost.png");
await useItem("shield", "vfx-07-shield.png");
await useItem("star", "vfx-08-star.png");
await useItem("emp", "vfx-09-emp.png");
await useItem("comet", "vfx-10-comet.png");
await useItem("slick", "vfx-11-slick.png");

await page.evaluate(() => window.__controlsTest?.warp?.("rainbow"));
await page.waitForTimeout(400);
await page.screenshot({ path: "/workspace/screenshots/vfx-12-rainbow.png" });

console.log(
  JSON.stringify(
    {
      errors,
      aLeft,
      dRight,
      yaw0,
      yawA,
      yawD,
      rumble,
      lip,
      rumbleSafe: rumble.falling === 0,
      lipSafe: lip.falling === 0,
      fell,
      after,
      respawned: fell && Math.abs(after.falling) < 0.01 && Math.abs(after.x) < 0.35,
    },
    null,
    2,
  ),
);
await browser.close();
