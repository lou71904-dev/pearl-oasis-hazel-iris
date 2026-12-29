/**
 * Confirms the final-lap bed swaps. The 3-lap harness drives in one synchronous
 * page.evaluate, so the ogg fetch cannot finish until the page yields. This
 * check yields after the lap-2 line.
 *
 * ONLY=vesta,europa node scripts/bed-check.mjs
 */
import { chromium } from "playwright";

const TRACKS = (process.env.ONLY || "station,europa,starbridge,valles,tranquility,ceres,hyperlane,vesta,horizon,comet,saturn,io")
  .split(",").map((s) => s.trim()).filter(Boolean);

const browser = await chromium.launch({ args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.setDefaultTimeout(45000);
const errors = [];
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text().slice(0, 220));
});

async function bootMenu() {
  await page.goto("http://127.0.0.1:8080/?spikeDebug", { waitUntil: "domcontentloaded" });
  await page.getByText(/press space to continue/i).waitFor({ timeout: 30000 });
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Space");
    await page.waitForTimeout(300);
    if ((await page.locator("[data-mode]").count()) > 0) break;
  }
  await page.locator('[data-view="spike"]').click();
  await page.locator('[data-mode="trial"]').click();
}

const out = [];
await bootMenu();
for (const id of TRACKS) {
  errors.length = 0;
  if ((await page.locator("[data-start]").count()) === 0) await bootMenu();
  await page.locator(`[data-track="${id}"]`).click();
  await page.locator("[data-start]").click();
  await page.waitForFunction(() => window.__spikeDebug && window.__spikeDebug.driveState, null, { timeout: 90000 });
  await page.waitForFunction(() => !document.querySelector(".spike-boot-label"), null, { timeout: 90000 }).catch(() => {});
  await page.locator("[data-spike-mode] canvas").first().click({ timeout: 2000, position: { x: 200, y: 160 } }).catch(() => {});
  const row = await page.evaluate(async () => {
    const dbg = window.__spikeDebug;
    const dt = 16.667;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    dbg.setInput({ accel: true, brake: false, left: false, right: false, drift: false, boost: false });
    dbg.setSteerAxis(0);
    // Roll onto the track, then skip to just before the end of lap 2.
    dbg.stepFixed(2500, dt);
    dbg.warpToNextLine(30);
    dbg.stepFixed(800, dt);
    dbg.warpToNextLine(40);
    dbg.stepFixed(1200, dt);
    const before = window.__drrAudio?.state?.().bed ?? null;
    dbg.stepFixed(2500, dt);
    await sleep(700);
    const after = window.__drrAudio?.state?.().bed ?? null;
    const lap = dbg.trackLap();
    return { before, after, laps: lap.lapsCompleted, state: lap.raceState };
  });
  out.push({ id, ...row, landmark404: errors.some((e) => e.includes("start_landmark")) });
  console.log("BED", id, JSON.stringify(row));
  await page.locator("[data-spk-menu]").click({ timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(500);
}
console.log(JSON.stringify(out, null, 2));
await browser.close();
