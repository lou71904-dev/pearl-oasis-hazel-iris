import { chromium } from "playwright";
import { createRequire } from "module";
const require = createRequire(import.meta.url);

const browser = await chromium.launch({ args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on("pageerror", (e) => console.log("ERR", e.message));

await page.goto("http://127.0.0.1:8080/", { waitUntil: "networkidle" });
await page.waitForTimeout(500);
if (await page.getByText("Press space to continue").isVisible().catch(() => false)) {
  await page.keyboard.press("Space");
  await page.waitForTimeout(350);
}
await page.getByRole("button", { name: /Start (race|trial|hunt)/i }).click();
const t0 = Date.now();
while (Date.now() - t0 < 8000) {
  const m = await page.evaluate(() => window.__controlsTest?.getMode?.());
  if (m === "race") break;
  await page.waitForTimeout(40);
}
await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyW"]));
await page.waitForTimeout(800);
await page.screenshot({ path: "/workspace/screenshots/fl-01-grid.png" });
const st = await page.evaluate(() => window.__controlsTest?.getState?.());
console.log("speed", Math.round(st?.speed ?? 0), "x", st?.x);

await page.waitForTimeout(1400);
await page.screenshot({ path: "/workspace/screenshots/fl-02-pack.png" });
await browser.close();
