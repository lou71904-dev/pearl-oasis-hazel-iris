import { chromium } from "playwright";
import { writeFileSync, mkdirSync } from "fs";

mkdirSync("/workspace/screenshots", { recursive: true });
const notes = [];
const errors = [];

async function boot(page) {
  page.on("pageerror", (e) => errors.push(String(e.message).slice(0, 180)));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 180));
  });
  await page.goto("http://127.0.0.1:8080/", { waitUntil: "domcontentloaded", timeout: 25000 });
  await page.waitForFunction(() => window.__controlsTest, { timeout: 18000 });
}

async function openMenu(page) {
  await page.keyboard.press("Space");
  await page.waitForSelector(".menu-card", { timeout: 8000 });
}

async function startMode(page, modeBtn) {
  await page.getByRole("button", { name: modeBtn }).click();
  const start = page.getByRole("button", { name: /Start (cup|trial|hunt)/i });
  await start.click();
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press("Space");
    await page.waitForTimeout(35);
  }
  await page.waitForFunction(() => window.__controlsTest?.getMode?.() === "race", { timeout: 9000 });
}

const report = { desktop: {}, mobile: {}, errors: [] };

const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });

// —— DESKTOP ——
{
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  await boot(page);
  await page.screenshot({ path: "/workspace/screenshots/audit-title.png" });
  await openMenu(page);
  await page.screenshot({ path: "/workspace/screenshots/audit-menu.png" });

  const opts = await page.locator(".menu-card button").evaluateAll((bs) =>
    bs.map((b) => b.textContent.trim()).filter(Boolean),
  );
  report.desktop.menuButtons = opts;

  await page.getByRole("button", { name: /Items/i }).click();
  await page.getByRole("button", { name: /Asteroids/i }).click();
  await page.getByRole("button", { name: /laps/i }).click();
  await page.getByRole("button", { name: /AI/i }).click();
  const after = await page.locator(".menu-card").innerText();
  report.desktop.optionsAfter = after.match(/Items \w+|Asteroids \w+|\d+ laps|AI \w+/g);

  // restore defaults
  await page.getByRole("button", { name: /Items/i }).click();
  await page.getByRole("button", { name: /Asteroids/i }).click();
  await page.getByRole("button", { name: /laps/i }).click();
  await page.getByRole("button", { name: /AI/i }).click();

  await startMode(page, /Grand Prix/i);
  await page.keyboard.down("w");
  await page.waitForTimeout(400);
  const x0 = await page.evaluate(() => window.__controlsTest.getX());
  await page.keyboard.down("a");
  await page.waitForTimeout(500);
  const xA = await page.evaluate(() => window.__controlsTest.getX());
  await page.keyboard.up("a");
  await page.keyboard.down("d");
  await page.waitForTimeout(700);
  const xD = await page.evaluate(() => window.__controlsTest.getX());
  await page.keyboard.up("d");
  report.desktop.steer = { x0, xA, xD, aLeft: xA < x0 - 0.02, dRight: xD > xA + 0.02 };
  await page.waitForTimeout(1800);
  const field = await page.evaluate(() => window.__controlsTest.getField());
  report.desktop.gp = {
    mode: await page.evaluate(() => window.__controlsTest.getMode()),
    speed: await page.evaluate(() => window.__controlsTest.getSpeed()),
    place: field.find((r) => r.isPlayer),
    pack: field.map((r) => ({ id: r.id, coins: r.coins, item: r.item, speed: Math.round(r.speed) })),
  };
  await page.screenshot({ path: "/workspace/screenshots/audit-gp.png" });
  await page.keyboard.up("w");
  await page.close();
}

// Time Trial + Coin Hunt
{
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  await boot(page);
  await openMenu(page);
  await startMode(page, /Time Trial/i);
  await page.keyboard.down("w");
  await page.waitForTimeout(2200);
  await page.screenshot({ path: "/workspace/screenshots/audit-trial.png" });
  report.desktop.trial = {
    mode: await page.evaluate(() => window.__controlsTest.getMode()),
    speed: Math.round(await page.evaluate(() => window.__controlsTest.getSpeed())),
  };
  await page.keyboard.up("w");
  await page.close();
}
{
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  await boot(page);
  await openMenu(page);
  await startMode(page, /Coin Hunt/i);
  await page.keyboard.down("w");
  await page.waitForTimeout(2500);
  const field = await page.evaluate(() => window.__controlsTest.getField());
  report.desktop.coins = {
    you: field.find((r) => r.isPlayer)?.coins,
    aiMax: Math.max(...field.filter((r) => !r.isPlayer).map((r) => r.coins || 0)),
    speed: Math.round(await page.evaluate(() => window.__controlsTest.getSpeed())),
  };
  await page.screenshot({ path: "/workspace/screenshots/audit-coins.png" });
  await page.keyboard.up("w");
  await page.close();
}

// —— MOBILE landscape ——
{
  const page = await (
    await browser.newContext({
      viewport: { width: 812, height: 375 },
      isMobile: true,
      hasTouch: true,
    })
  ).newPage();
  await boot(page);
  await page.screenshot({ path: "/workspace/screenshots/audit-mobile-title.png" });
  const titleBtn = page.locator("button").filter({ hasText: /Tap to continue|Press space/i }).first();
  await titleBtn.dispatchEvent("pointerup");
  try {
    await page.waitForSelector(".menu-card", { timeout: 5000 });
    report.mobile.titleTap = "ok";
  } catch {
    report.mobile.titleTap = "FAIL";
  }
  await page.screenshot({ path: "/workspace/screenshots/audit-mobile-menu.png" });
  if (report.mobile.titleTap === "ok") {
    await page.getByRole("button", { name: /Start cup/i }).click();
    await page.waitForTimeout(800);
    const item = page.locator("button").filter({ has: page.locator("img, p") }).last();
    report.mobile.itemBox = await page.locator("button.h-20").count();
    report.mobile.steerLayer = await page.locator("[data-steer]").count();
    await page.screenshot({ path: "/workspace/screenshots/audit-mobile-race.png" });
  }
  await page.close();
}

report.errors = [...new Set(errors)].slice(0, 20);
writeFileSync("/workspace/screenshots/audit-report.json", JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
await browser.close();
