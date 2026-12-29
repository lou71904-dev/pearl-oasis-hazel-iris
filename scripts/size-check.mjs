import { chromium } from "playwright";

const notes = [];
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on("pageerror", (e) => notes.push("err:" + e.message));

await page.goto("http://127.0.0.1:8080/", { waitUntil: "networkidle" });
await page.waitForTimeout(600);
if (await page.getByText("Press space to continue").isVisible().catch(() => false)) {
  await page.keyboard.press("Space");
  await page.waitForTimeout(400);
}
await page.getByRole("button", { name: /Start (race|trial|hunt)/i }).click();
const t0 = Date.now();
while (Date.now() - t0 < 8000) {
  const m = await page.evaluate(() => window.__controlsTest?.getMode?.());
  if (m === "race") break;
  await page.waitForTimeout(40);
}

await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyW"]));
await page.waitForTimeout(700);
await page.screenshot({ path: "/workspace/screenshots/sz-01-grid.png" });

await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyA", "KeyW"]));
await page.waitForTimeout(500);
const left = await page.evaluate(() => window.__controlsTest?.getState?.());
await page.screenshot({ path: "/workspace/screenshots/sz-02-A.png" });

await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyD", "KeyW"]));
await page.waitForTimeout(700);
const right = await page.evaluate(() => window.__controlsTest?.getState?.());
await page.screenshot({ path: "/workspace/screenshots/sz-03-D.png" });

await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyW"]));
await page.waitForTimeout(1600);
await page.screenshot({ path: "/workspace/screenshots/sz-04-pack.png" });

await page.evaluate(() => window.__controlsTest?.giveItem?.("missile"));
await page.evaluate(() => window.__controlsTest?.useItem?.());
await page.waitForTimeout(45);
await page.screenshot({ path: "/workspace/screenshots/sz-05-missile.png" });

console.log(JSON.stringify({
  aLeft: (left?.heading ?? 0) > 0 && (left?.x ?? 1) < 0.2,
  dRight: (right?.heading ?? 0) < 0,
  lx: left?.x, lh: left?.heading, rx: right?.x, rh: right?.heading,
  speed: Math.round(right?.speed ?? 0),
}, null, 2));
await browser.close();
