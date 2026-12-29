import { chromium } from "playwright";

const browser = await chromium.launch({ args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on("pageerror", (e) => errors.push("page:" + String(e)));
page.on("console", (m) => {
  if (m.type() === "error") errors.push("console:" + m.text());
});

await page.goto("http://127.0.0.1:8080/", { waitUntil: "networkidle" });
await page.waitForTimeout(400);
await page.screenshot({ path: "/workspace/screenshots/w2-01-title.png" });

await page.getByRole("button", { name: "Start race" }).click();
for (let i = 0; i < 50; i++) {
  const mode = await page.evaluate(() => window.__controlsTest?.getMode?.());
  if (mode === "race") break;
  await page.waitForTimeout(80);
}

await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyW"]));
await page.waitForTimeout(1400);
await page.screenshot({ path: "/workspace/screenshots/w2-02-boxes.png" });

// force off the left edge
await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyW", "KeyA"]));
let fell = false;
let minX = 0;
for (let i = 0; i < 40; i++) {
  const info = await page.evaluate(() => ({
    x: window.__controlsTest?.getX?.() ?? 0,
    falling: window.__controlsTest?.getFalling?.() ?? 0,
    mode: window.__controlsTest?.getMode?.(),
  }));
  minX = Math.min(minX, info.x);
  if (info.falling > 0) {
    fell = true;
    await page.screenshot({ path: "/workspace/screenshots/w2-03-falling.png" });
    break;
  }
  await page.waitForTimeout(80);
}
if (!fell) await page.screenshot({ path: "/workspace/screenshots/w2-03-falling.png" });

await page.waitForTimeout(1400);
const afterFall = await page.evaluate(() => ({
  x: window.__controlsTest?.getX?.(),
  falling: window.__controlsTest?.getFalling?.(),
  mode: window.__controlsTest?.getMode?.(),
}));
await page.screenshot({ path: "/workspace/screenshots/w2-04-respawn.png" });

await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyW"]));
await page.waitForTimeout(2500);
await page.screenshot({ path: "/workspace/screenshots/w2-05-race.png" });

await page.evaluate(() => window.__controlsTest?.warp?.("rainbow"));
await page.waitForTimeout(500);
await page.screenshot({ path: "/workspace/screenshots/w2-06-rainbow.png" });

console.log(JSON.stringify({ errors, fell, minX, afterFall }, null, 2));
await browser.close();
