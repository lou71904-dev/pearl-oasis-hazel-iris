import { chromium } from "playwright";
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await page.goto("http://127.0.0.1:8080/", { waitUntil: "networkidle" });
await page.getByRole("button", { name: "Start race" }).click();
for (let i = 0; i < 40; i++) {
  const mode = await page.evaluate(() => window.__controlsTest?.getMode?.());
  if (mode === "race") break;
  await page.waitForTimeout(120);
}
await page.keyboard.down("KeyW");
await page.waitForTimeout(3500);
await page.screenshot({ path: "/workspace/screenshots/05-midrace.png" });
await page.waitForTimeout(4000);
await page.screenshot({ path: "/workspace/screenshots/06-later.png" });
// force results via starting over isn't possible; just pause
await page.keyboard.press("Escape");
await page.waitForTimeout(300);
await page.screenshot({ path: "/workspace/screenshots/07-pause.png" });
console.log("errors", errors);
console.log("speed", await page.evaluate(() => window.__controlsTest?.getSpeed?.()));
console.log("mode", await page.evaluate(() => window.__controlsTest?.getMode?.()));
await browser.close();
