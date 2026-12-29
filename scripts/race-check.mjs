/**
 * Grid, countdown, and one 3-lap GP per track.
 * ?spikeDebug&spikeTrack=&spikeMode=gp
 */
import { writeFileSync } from "node:fs";
import { chromium } from "playwright";

const TRACKS = (process.env.ONLY || "comet,station,saturn").split(",").map((s) => s.trim()).filter(Boolean);
const MODE = process.env.MODE || "gp";
const OUT = process.env.OUT || "/tmp/race-check.json";

const browser = await chromium.launch({ args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu-sandbox"] });
const results = [];

for (const id of TRACKS) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(180000);
  const errors = [];
  const logs = [];
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 300)));
  page.on("console", (m) => {
    if (m.type() === "error") logs.push(m.text().slice(0, 240));
  });
  const t0 = Date.now();
  await page.goto(`http://127.0.0.1:8080/?spikeDebug&spikeTrack=${id}&spikeMode=${MODE}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  try {
    await page.waitForFunction(() => window.__spikeDebug && window.__spikeDebug.driveState, null, { timeout: 150000 });
  } catch (err) {
    const snap = await page.evaluate(() => ({
      href: location.href,
      has: !!window.__spikeDebug,
      keys: window.__spikeDebug ? Object.keys(window.__spikeDebug).slice(0, 24) : [],
      text: (document.body && document.body.innerText || "").slice(0, 400),
    })).catch((e) => ({ evalError: String(e).slice(0, 200) }));
    console.log(id, "BOOT FAIL", String(err).slice(0, 180), JSON.stringify({ errors, logs: logs.slice(0, 8), snap }));
    results.push({ id, mode: MODE, bootMs: Date.now() - t0, error: "boot-timeout", errors, logs: logs.slice(0, 8), snap });
    writeFileSync(OUT, JSON.stringify(results, null, 2));
    await page.close();
    continue;
  }
  const boot = await page.evaluate(async () => {
    const dbg = window.__spikeDebug;
    let grid = null;
    const frames = [];
    let last = performance.now();
    const started = performance.now();
    await new Promise((resolve) => {
      const step = (now) => {
        const dt = now - last;
        last = now;
        const s = dbg.driveState();
        if (s.raceState === "countdown" && s.countdownLeft <= 3.15 && s.countdownLeft > 0.2) {
          frames.push(dt);
          if (!grid) grid = dbg.gridReport();
        }
        if (s.raceState === "racing") {
          resolve();
          return;
        }
        if (performance.now() - started > 40000) {
          resolve();
          return;
        }
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    const dts = frames.slice().sort((a, b) => a - b);
    const over = (ms) => dts.filter((d) => d >= ms).length;
    const p = (q) => (dts.length ? dts[Math.min(dts.length - 1, Math.floor(q * (dts.length - 1)))] : 0);
    return {
      bootMs: Date.now() - performance.timing.navigationStart,
      grid,
      locked: dbg.driveState().inputLocked,
      state: dbg.driveState().raceState,
      pageFrames: { n: dts.length, max: dts[dts.length - 1] || 0, p95: p(0.95), over33: over(33), over50: over(50), over100: over(100) },
      gameFrames: dbg.countdownStats(),
    };
  });
  const race = await page.evaluate(async () => {
    const dbg = window.__spikeDebug;
    const L = dbg.course().trackLength;
    dbg.grantCoins(30);
    dbg.setAutoDrift(false);
    let sim = 0;
    let lap1 = null;
    const lapAt = [];
    let prevLaps = 0;
    const maxSim = Math.min(420, (L / 22) * 3 + 40);
    const ang = (a) => {
      while (a > Math.PI) a -= Math.PI * 2;
      while (a < -Math.PI) a += Math.PI * 2;
      return a;
    };
    while (sim < maxSim) {
      const st = dbg.driveState();
      if (st.raceState === "finished" || st.lapsCompleted >= 3) break;
      const t = ((st.tParam % 1) + 1) % 1;
      const look = (t + 26 / L) % 1;
      const f = dbg.frameAt(look);
      const dx = f.pos[0] - st.pos[0];
      const dz = f.pos[2] - st.pos[1];
      const h = st.heading;
      const rx = -Math.cos(h);
      const rz = Math.sin(h);
      const side = dx * rx + dz * rz;
      const left = side < -1.4 || st.lateral > 6;
      const right = side > 1.4 || st.lateral < -6;
      const turning = Math.abs(side) > 5;
      const drift = turning && st.speed > 16 && st.driftCharge < 1.2;
      const boost = !drift && !st.boosting && st.boostCooldown <= 0 && st.speed > 26 && Math.abs(side) < 6;
      dbg.setInput({ accel: true, left, right, drift, boost });
      dbg.stepFixed(100, 16.667);
      sim += 0.1;
      const now = dbg.driveState();
      if (now.lapsCompleted > prevLaps) {
        lapAt.push(+sim.toFixed(2));
        if (now.lapsCompleted === 1) lap1 = sim;
        prevLaps = now.lapsCompleted;
      }
    }
    const st = dbg.driveState();
    const g = dbg.gridReport();
    const riv = dbg.rivals();
    const rows = [{ id: "player", p: g.progress, persona: "player" }, ...riv.map((r) => ({ id: r.id, p: r.progress, persona: r.persona }))].sort((a, b) => b.p - a.p);
    const lead = rows[0]?.p ?? 0;
    return {
      sim: +sim.toFixed(1),
      lap1,
      lapAt,
      state: st.raceState,
      laps: st.lapsCompleted,
      walls: st.wallHits,
      overtakes: dbg.overtakes(),
      order: rows.map((r, i) => ({
        place: i + 1,
        id: r.id,
        persona: r.persona,
        behindM: +((lead - r.p) * L).toFixed(1),
      })),
      moves: dbg.startMoves(),
    };
  });
  results.push({ id, mode: MODE, bootMs: Date.now() - t0, ...boot, race, errors });
  writeFileSync(OUT, JSON.stringify(results, null, 2));
  console.log(id, "boot", Date.now() - t0, "laps", race.laps, "sim", race.sim, "overtakes", race.overtakes, "P1", race.order[0]?.id, "player", race.order.find((r) => r.id === "player"), "frames", boot.pageFrames, "noses", boot.grid && [boot.grid.player, ...boot.grid.rivals].map((r) => (r.noseM ?? r.player?.noseM)));
  await page.close();
}

writeFileSync(OUT, JSON.stringify(results, null, 2));
console.log("WROTE", OUT);

if (process.env.TRIAL !== "0") {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(60000);
  await page.goto("http://127.0.0.1:8080/?spikeDebug&spikeTrack=comet&spikeMode=trial", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__spikeDebug && window.__spikeDebug.gridReport);
  const trial = await page.evaluate(async () => {
    const dbg = window.__spikeDebug;
    let grid = null;
    await new Promise((resolve) => {
      const t0 = performance.now();
      const step = () => {
        const s = dbg.driveState();
        if (s.raceState === "countdown" && s.countdownLeft <= 3.2 && s.countdownLeft > 0.15 && !grid) grid = dbg.gridReport();
        if (s.raceState === "racing" || performance.now() - t0 > 25000) resolve();
        else requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    return grid;
  });
  console.log("TRIAL", JSON.stringify(trial));
  await page.close();
}

await browser.close();
