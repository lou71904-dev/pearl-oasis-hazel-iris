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
    await page.waitForTimeout(50);
  }
  return false;
}

await page.goto("http://127.0.0.1:8080/", { waitUntil: "networkidle" });
await page.waitForTimeout(900);
if (await page.getByText("Press space to continue").isVisible().catch(() => false)) {
  await page.keyboard.press("Space");
  await page.waitForTimeout(500);
}
const play = page.getByRole("button", { name: /Start (race|trial|hunt)/i });
await play.waitFor({ timeout: 8000 });
await play.click();
notes.push({ raced: await waitMode("race") });

await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyW"]));
await page.waitForTimeout(700);
await shot("fix-01-grid");

await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyA", "KeyW"]));
await page.waitForTimeout(350);
const left = await st();
await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyD", "KeyW"]));
await page.waitForTimeout(400);
const right = await st();
notes.push({
  aLeft: (left?.x ?? 1) < 0 && (left?.heading ?? 0) > 0,
  dRight: (right?.heading ?? 1) < 0,
});

await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyW"]));
await page.waitForTimeout(2200);
await shot("fix-02-pack");
const pack = await page.evaluate(() => window.__controlsTest?.pack?.());
const close = [];
for (let i = 0; i < pack.length; i++) {
  for (let j = i + 1; j < pack.length; j++) {
    let dz = Math.abs(pack[i].z - pack[j].z);
    let dx = Math.abs(pack[i].x - pack[j].x);
    if (dz < 200 && dx < 0.12) close.push({ a: pack[i].id, b: pack[j].id, dz, dx });
  }
}
notes.push({
  packN: pack.length,
  stacked: close,
  xs: pack.map((p) => ({ id: p.id, x: +p.x.toFixed(3), z: Math.round(p.z) })),
});

await page.waitForTimeout(1500);
await shot("fix-03-flames");

await page.evaluate(() => window.__controlsTest?.setCoins?.(40));
await page.evaluate(() => window.__controlsTest?.hit?.("item", "Elon · missile"));
await page.waitForTimeout(250);
const hit = await st();
notes.push({
  hitAnn: hit?.announcement,
  named: /Elon/i.test(hit?.announcement || ""),
  spin: (hit?.spinout ?? 0) > 0,
});
await shot("fix-04-hit");

await page.waitForTimeout(1600);
const after = await st();
notes.push({ spinCleared: (after?.spinout ?? 1) < 0.2, afterAnn: after?.announcement });

console.log(JSON.stringify({ notes, errors }, null, 2));
await browser.close();
