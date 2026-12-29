import { chromium } from "playwright";

const notes = [];
const errors = [];
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on("pageerror", (e) => errors.push(e.message));

await page.goto("http://127.0.0.1:8080/", { waitUntil: "networkidle" });
await page.waitForTimeout(800);
await page.screenshot({ path: "/workspace/screenshots/it-01-title.png" });
notes.push({ mode: await page.evaluate(() => window.__controlsTest?.getMode?.()) });

if (await page.getByText("Press space to continue").isVisible().catch(() => false)) {
  await page.keyboard.press("Space");
  await page.waitForTimeout(400);
}
await page.screenshot({ path: "/workspace/screenshots/it-02-menu.png" });
await page.getByRole("button", { name: /Start (race|trial|hunt)/i }).click();
const t0 = Date.now();
while (Date.now() - t0 < 8000) {
  const m = await page.evaluate(() => window.__controlsTest?.getMode?.());
  if (m === "race") break;
  await page.waitForTimeout(40);
}
await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyW"]));
await page.waitForTimeout(700);

await page.evaluate(() => window.__controlsTest?.giveItem?.("missile"));
await page.waitForTimeout(80);
await page.screenshot({ path: "/workspace/screenshots/it-03-hud-missile.png" });
await page.evaluate(() => window.__controlsTest?.useItem?.());
await page.waitForTimeout(45);
await page.screenshot({ path: "/workspace/screenshots/it-04-missile.png" });
notes.push({ missile: (await page.evaluate(() => window.__controlsTest?.getState?.()))?.announcement });

await page.waitForTimeout(500);
await page.evaluate(() => window.__controlsTest?.giveItem?.("comet"));
await page.waitForTimeout(80);
await page.screenshot({ path: "/workspace/screenshots/it-05-hud-comet.png" });
await page.evaluate(() => window.__controlsTest?.useItem?.());
await page.waitForTimeout(45);
await page.screenshot({ path: "/workspace/screenshots/it-06-comet.png" });
notes.push({ comet: (await page.evaluate(() => window.__controlsTest?.getState?.()))?.announcement });

console.log(JSON.stringify({ notes, errors }, null, 2));
await browser.close();
