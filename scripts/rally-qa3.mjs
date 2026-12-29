import { chromium } from "playwright";

const errors = [];
const browser = await chromium.launch({ args: ["--no-sandbox"] });

async function shot(page, name) {
  await page.screenshot({ path: `/workspace/screenshots/${name}.png` });
}

const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on("pageerror", (e) => errors.push("page:" + String(e)));
page.on("console", (m) => {
  if (m.type() === "error") errors.push("console:" + m.text());
});

await page.goto("http://127.0.0.1:8080/", { waitUntil: "networkidle" });
await page.waitForTimeout(400);
await shot(page, "08-title-sprites");

await page.getByRole("button", { name: "How to play" }).click();
await page.waitForTimeout(250);
await shot(page, "09-howto");

await page.getByRole("button", { name: "Start race" }).click();
for (let i = 0; i < 50; i++) {
  const mode = await page.evaluate(() => window.__controlsTest?.getMode?.());
  if (mode === "race") break;
  await page.waitForTimeout(80);
}
await page.keyboard.down("KeyW");
await page.waitForTimeout(900);
await shot(page, "10-boxes");

await page.evaluate(() => window.__controlsTest?.warp?.("rainbow"));
await page.waitForTimeout(500);
await shot(page, "11-rainbow");

await page.evaluate(() => window.__controlsTest?.warp?.("glass"));
await page.waitForTimeout(500);
await shot(page, "12-glass");

await page.evaluate(() => window.__controlsTest?.warp?.("boost"));
await page.waitForTimeout(450);
await shot(page, "13-boost");

await page.evaluate(() => window.__controlsTest?.finish?.());
await page.waitForTimeout(250);
await shot(page, "14-results");

const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
mobile.on("pageerror", (e) => errors.push("mobile:" + String(e)));
await mobile.goto("http://127.0.0.1:8080/", { waitUntil: "networkidle" });
await mobile.waitForTimeout(300);
await mobile.screenshot({ path: "/workspace/screenshots/15-mobile-title.png" });
await mobile.getByRole("button", { name: "Start race" }).click();
for (let i = 0; i < 50; i++) {
  const mode = await mobile.evaluate(() => window.__controlsTest?.getMode?.());
  if (mode === "race") break;
  await mobile.waitForTimeout(80);
}
await mobile.waitForTimeout(200);
await mobile.screenshot({ path: "/workspace/screenshots/16-mobile-race.png" });

console.log("errors", errors);
console.log("desktop mode", await page.evaluate(() => window.__controlsTest?.getMode?.()));
await browser.close();
if (errors.length) process.exitCode = 1;
