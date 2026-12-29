import { chromium } from "playwright";

const browser = await chromium.launch({ args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on("pageerror", (e) => console.log("pageerror", e.message));

await page.goto("http://127.0.0.1:8080/", { waitUntil: "networkidle" });
await page.waitForTimeout(900);
await page.screenshot({ path: "/workspace/screenshots/size-01-title.png" });

if (await page.getByText("Press space to continue").isVisible().catch(() => false)) {
  await page.keyboard.press("Space");
  await page.waitForTimeout(400);
}
await page.screenshot({ path: "/workspace/screenshots/size-02-menu.png" });

const play = page.getByRole("button", { name: /Start (race|trial|hunt)/i });
await play.click();
const t0 = Date.now();
while (Date.now() - t0 < 8000) {
  const m = await page.evaluate(() => window.__controlsTest?.getMode?.());
  if (m === "race") break;
  await page.waitForTimeout(50);
}
await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyW"]));
await page.waitForTimeout(700);
await page.screenshot({ path: "/workspace/screenshots/size-03-grid.png" });
await page.waitForTimeout(2200);
await page.screenshot({ path: "/workspace/screenshots/size-04-pack.png" });
await page.waitForTimeout(2500);
await page.screenshot({ path: "/workspace/screenshots/size-05-later.png" });
const st = await page.evaluate(() => window.__controlsTest?.getState?.());
console.log("state", JSON.stringify(st));
await browser.close();
