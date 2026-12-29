import { chromium } from "playwright";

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
async function waitMode(want, ms = 10000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const m = await page.evaluate(() => window.__controlsTest?.getMode?.());
    if (m === want) return true;
    await page.waitForTimeout(40);
  }
  return false;
}

await page.goto("http://127.0.0.1:8080/", { waitUntil: "networkidle" });
await page.waitForTimeout(700);
await shot("fp-01-title");
notes.push({ step: "title", state: await st() });

if (await page.getByText("Press space to continue").isVisible().catch(() => false)) {
  await page.keyboard.press("Space");
  await page.waitForTimeout(450);
}
await shot("fp-02-menu");

const play = page.getByRole("button", { name: /Start (race|trial|hunt)/i });
await play.waitFor({ timeout: 8000 });
await play.click();
notes.push({ raced: await waitMode("race") });

await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyW"]));
await page.waitForTimeout(600);
await shot("fp-03-grid");
const grid = await st();
notes.push({ grid: { speed: Math.round(grid?.speed ?? 0), x: grid?.x } });

await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyA", "KeyW"]));
await page.waitForTimeout(450);
const left = await st();
await shot("fp-04-steerA");
await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyD", "KeyW"]));
await page.waitForTimeout(500);
const right = await st();
await shot("fp-05-steerD");
notes.push({
  aLeft: (left?.heading ?? 0) > 0,
  dRight: (right?.heading ?? 0) < 0,
  speed: Math.round(right?.speed ?? 0),
});

await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyW"]));
await page.waitForTimeout(1800);
await shot("fp-06-pack");
const pack = await page.evaluate(() => window.__controlsTest?.pack?.());
const stacked = [];
for (let i = 0; i < (pack?.length || 0); i++) {
  for (let j = i + 1; j < pack.length; j++) {
    const dz = Math.abs(pack[i].z - pack[j].z);
    const dx = Math.abs(pack[i].x - pack[j].x);
    if (dz < 180 && dx < 0.12) stacked.push([pack[i].id, pack[j].id]);
  }
}
notes.push({ packN: pack?.length, stacked });

await page.evaluate(() => window.__controlsTest?.giveItem?.("missile"));
await page.evaluate(() => window.__controlsTest?.useItem?.());
await page.waitForTimeout(50);
await shot("fp-07-missile");
notes.push({ missile: (await st())?.announcement });

await page.waitForTimeout(400);
await page.evaluate(() => window.__controlsTest?.giveItem?.("comet"));
await page.evaluate(() => window.__controlsTest?.useItem?.());
await page.waitForTimeout(50);
await shot("fp-08-comet");
notes.push({ comet: (await st())?.announcement });

await page.waitForTimeout(300);
await page.evaluate(() => window.__controlsTest?.giveItem?.("star"));
await page.evaluate(() => window.__controlsTest?.useItem?.());
await page.waitForTimeout(200);
await shot("fp-09-star");
notes.push({ star: (await st())?.star, hyper: (await st())?.hyper });

await page.waitForTimeout(400);
await page.evaluate(() => window.__controlsTest?.giveItem?.("boost"));
await page.evaluate(() => window.__controlsTest?.useItem?.());
await page.waitForTimeout(200);
await shot("fp-10-boost");

await page.evaluate(() => window.__controlsTest?.setCoins?.(180));
await page.waitForTimeout(200);
await shot("fp-11-hyper");
notes.push({ coins: (await st())?.coins, hyper: (await st())?.hyper });

await page.waitForTimeout(2500);
await shot("fp-12-later");
const later = await st();
notes.push({
  later: {
    speed: Math.round(later?.speed ?? 0),
    lap: later?.lap,
    place: later?.place,
    falling: later?.falling,
    spinout: later?.spinout,
  },
});

await page.evaluate(() => window.__controlsTest?.hit?.("item", "Elon · missile"));
await page.waitForTimeout(200);
await shot("fp-13-hit");
notes.push({ hitAnn: (await st())?.announcement, spin: (await st())?.spinout > 0 });

await page.waitForTimeout(1400);
await page.evaluate(() => {
  const c = window.__controlsTest;
  c?.setLap?.(3);
});
await page.waitForTimeout(800);
await shot("fp-14-finishish");
notes.push({ afterLap: await st() });

const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
await mobile.goto("http://127.0.0.1:8080/", { waitUntil: "networkidle" });
await mobile.waitForTimeout(600);
await mobile.screenshot({ path: "/workspace/screenshots/fp-15-mobile-title.png" });
if (await mobile.getByText("Press space to continue").isVisible().catch(() => false)) {
  await mobile.keyboard.press("Space");
  await mobile.waitForTimeout(400);
}
await mobile.screenshot({ path: "/workspace/screenshots/fp-16-mobile-menu.png" });
await mobile.close();

console.log(JSON.stringify({ notes, errors }, null, 2));
await browser.close();
