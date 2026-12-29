import { chromium } from "playwright";

const browser = await chromium.launch({ args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
await page.goto("http://127.0.0.1:8080/", { waitUntil: "networkidle" });
await page.waitForTimeout(800);
await page.screenshot({ path: "/workspace/screenshots/01-title.png" });

await page.getByRole("button", { name: "Start race" }).click();
await page.waitForTimeout(400);
await page.screenshot({ path: "/workspace/screenshots/02-countdown.png" });

// wait for race mode
for (let i = 0; i < 40; i++) {
  const mode = await page.evaluate(() => window.__controlsTest?.getMode?.());
  if (mode === "race") break;
  await page.waitForTimeout(150);
}
const mode = await page.evaluate(() => window.__controlsTest?.getMode?.());
console.log("mode after countdown", mode);

// accelerate
await page.keyboard.down("KeyW");
await page.waitForTimeout(900);
const speed1 = await page.evaluate(() => window.__controlsTest?.getSpeed?.());
console.log("speed after W", speed1);

const yaw0 = await page.evaluate(() => window.__controlsTest?.getYaw?.());
const x0 = await page.evaluate(() => window.__controlsTest?.getX?.());
await page.keyboard.down("KeyA");
await page.waitForTimeout(500);
const yawA = await page.evaluate(() => window.__controlsTest?.getYaw?.());
const xA = await page.evaluate(() => window.__controlsTest?.getX?.());
await page.keyboard.up("KeyA");
await page.waitForTimeout(200);
await page.keyboard.down("KeyD");
await page.waitForTimeout(500);
const yawD = await page.evaluate(() => window.__controlsTest?.getYaw?.());
const xD = await page.evaluate(() => window.__controlsTest?.getX?.());
await page.keyboard.up("KeyD");
console.log({ yaw0, yawA, yawD, x0, xA, xD, dYawA: yawA - yaw0, dYawD: yawD - yawA });

await page.screenshot({ path: "/workspace/screenshots/03-race.png" });
await page.keyboard.up("KeyW");

// mobile
const page2 = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page2.goto("http://127.0.0.1:8080/", { waitUntil: "networkidle" });
await page2.waitForTimeout(600);
await page2.screenshot({ path: "/workspace/screenshots/04-mobile.png" });
const overflow = await page2.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2);
console.log("mobile overflow", overflow);
console.log("errors", errors);
await browser.close();
