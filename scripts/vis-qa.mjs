import { chromium } from "playwright";
import { writeFileSync } from "node:fs";

const notes = [];
const errors = [];
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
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
async function waitMode(want, ms = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const m = await page.evaluate(() => window.__controlsTest?.getMode?.());
    if (m === want) return true;
    await page.waitForTimeout(50);
  }
  return false;
}

await page.goto("http://127.0.0.1:8080/", { waitUntil: "networkidle" });
await page.waitForTimeout(1000);
await shot("vis-01-title");

if (await page.getByText("Press space to continue").isVisible().catch(() => false)) {
  await page.keyboard.press("Space");
  await page.waitForTimeout(400);
}
await shot("vis-02-menu");

const play = page.getByRole("button", { name: /Start (race|trial|hunt)/i });
notes.push({ menuPlay: await play.isVisible() });
await play.click();
notes.push({ raced: await waitMode("race") });

await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyW"]));
await page.waitForTimeout(600);
await shot("vis-03-grid");

await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyA", "KeyW"]));
await page.waitForTimeout(400);
const left = await st();
await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyD", "KeyW"]));
await page.waitForTimeout(500);
const right = await st();
notes.push({
  steer: {
    aLeft: (left?.x ?? 1) < 0 || (left?.heading ?? 0) > 0,
    dRight: (right?.heading ?? 0) < (left?.heading ?? 0),
    leftX: left?.x,
    leftYaw: left?.heading,
    rightX: right?.x,
    rightYaw: right?.heading,
  },
});
await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyW"]));
await page.waitForTimeout(1800);
await shot("vis-04-pack");
notes.push({ pack: await st() });

await page.waitForTimeout(2200);
await shot("vis-05-sky");

await page.evaluate(() => {
  window.__controlsTest?.warp?.("rainbow");
  window.__controlsTest?.setKeys?.(["KeyW"]);
});
await page.waitForTimeout(700);
await shot("vis-06-rainbow");

await page.evaluate(() => {
  window.__controlsTest?.giveItem?.("star");
  window.__controlsTest?.setKeys?.(["KeyW", "Space"]);
});
await page.waitForTimeout(200);
await page.keyboard.press("Space");
await page.waitForTimeout(800);
await shot("vis-07-star");
notes.push({ star: await st() });

await page.evaluate(() => window.__controlsTest?.finish?.());
await page.waitForTimeout(800);
await shot("vis-08-finish");
notes.push({ finish: await st() });

await page.evaluate(() => window.__controlsTest?.toTitle?.());
await page.waitForTimeout(400);
await shot("vis-09-title-back");

const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
await mobile.goto("http://127.0.0.1:8080/", { waitUntil: "networkidle" });
await mobile.waitForTimeout(800);
await mobile.screenshot({ path: "/workspace/screenshots/vis-10-mobile-title.png" });
await mobile.close();

writeFileSync("/workspace/screenshots/vis-qa.json", JSON.stringify({ notes, errors }, null, 2));
console.log(JSON.stringify({ notes, errors }, null, 2));
await browser.close();
