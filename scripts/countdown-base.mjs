import { chromium } from "playwright";

const browser = await chromium.launch({ args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.setDefaultTimeout(45000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)));
await page.goto("http://127.0.0.1:8080/?spikeDebug", { waitUntil: "domcontentloaded" });
await page.getByText(/press space to continue/i).waitFor({ timeout: 30000 });
await page.waitForTimeout(500);
for (let i = 0; i < 8; i++) {
  await page.keyboard.press("Space");
  await page.waitForTimeout(300);
  if ((await page.locator("[data-mode]").count()) > 0) break;
}
await page.locator('[data-view="spike"]').click();
await page.locator('[data-mode="gp"]').click();
await page.getByRole("button", { name: "Comet" }).click();
await page.locator("[data-start]").click();
await page.waitForFunction(() => window.__spikeDebug && window.__spikeDebug.driveState, null, { timeout: 90000 });
const frames = await page.evaluate(async () => {
  const dbg = window.__spikeDebug;
  const samples = [];
  let last = performance.now();
  let sawCount = false;
  let goAt = null;
  await new Promise((resolve) => {
    const step = (now) => {
      const dt = now - last;
      last = now;
      const s = dbg.driveState();
      if (s.raceState === "countdown") {
        sawCount = true;
        samples.push({ dt, left: s.countdownLeft, t: s.tParam, locked: s.inputLocked });
      }
      if (sawCount && s.raceState === "racing") {
        goAt = now;
        resolve();
        return;
      }
      if (samples.length > 2000) {
        resolve();
        return;
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  const dts = samples.map((s) => s.dt).sort((a, b) => a - b);
  const over = (ms) => dts.filter((d) => d >= ms).length;
  const p = (q) => dts[Math.min(dts.length - 1, Math.floor(q * (dts.length - 1)))] ?? 0;
  const grid = dbg.driveState();
  return {
    n: dts.length,
    max: dts[dts.length - 1] ?? 0,
    p95: p(0.95),
    over33: over(33),
    over50: over(50),
    over100: over(100),
    left0: samples[0]?.left,
    leftN: samples[samples.length - 1]?.left,
    t: grid.tParam,
    locked: samples.every((s) => s.locked),
    goAt,
  };
});
console.log(JSON.stringify({ frames, errors }, null, 2));
await browser.close();
