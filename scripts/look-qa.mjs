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
async function waitMode(want, ms = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const m = await page.evaluate(() => window.__controlsTest?.getMode?.());
    if (m === want) return true;
    await page.waitForTimeout(40);
  }
  return false;
}

await page.goto("http://127.0.0.1:8080/", { waitUntil: "networkidle" });
await page.waitForTimeout(800);
await shot("look-01-title");

if (await page.getByText("Press space to continue").isVisible().catch(() => false)) {
  await page.keyboard.press("Space");
  await page.waitForTimeout(400);
}
const play = page.getByRole("button", { name: /Start (race|trial|hunt)/i });
await play.waitFor({ timeout: 8000 });
await play.click();
notes.push({ raced: await waitMode("race") });

await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyW"]));
await page.waitForTimeout(500);
await shot("look-02-grid");

await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyA", "KeyW"]));
await page.waitForTimeout(400);
const left = await st();
await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyD", "KeyW"]));
await page.waitForTimeout(400);
const right = await st();
notes.push({
  aLeft: (left?.heading ?? 0) > 0,
  dRight: (right?.heading ?? 0) < 0,
  speed: Math.round(right?.speed ?? 0),
});

await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyW"]));
await page.waitForTimeout(1600);
await shot("look-03-pack");
await shot("look-04-sky");

await page.evaluate(() => window.__controlsTest?.giveItem?.("missile"));
await page.evaluate(() => window.__controlsTest?.useItem?.());
await page.waitForTimeout(40);
await shot("look-05-missile");
await page.waitForTimeout(80);
await shot("look-05b-missile");

await page.waitForTimeout(300);
await page.evaluate(() => window.__controlsTest?.giveItem?.("comet"));
await page.evaluate(() => window.__controlsTest?.useItem?.());
await page.waitForTimeout(40);
await shot("look-06-comet");
await page.waitForTimeout(80);
await shot("look-06b-comet");

const pack = await page.evaluate(() => window.__controlsTest?.pack?.());
notes.push({
  packN: pack?.length,
  xs: pack?.map((p) => ({ id: p.id, x: +p.x.toFixed(2) })),
});

console.log(JSON.stringify({ notes, errors }, null, 2));
await browser.close();
