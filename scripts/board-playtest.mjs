/**
 * Preview playtest. Drives each long board with look-ahead steering on the
 * live sim (?spikeDebug stepFixed). Does not change game code.
 *
 * ONLY=station SMOKE_S=20 node scripts/board-playtest.mjs
 */
import { writeFileSync } from "node:fs";
import { chromium } from "playwright";

const TRACKS = (process.env.ONLY || "station,europa,starbridge,valles,tranquility,ceres,hyperlane,vesta,horizon,comet,saturn,io")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const SMOKE_S = Number(process.env.SMOKE_S || 0);
const OUT = process.env.OUT || "/tmp/playtest-boards.json";

const browser0 = await chromium.launch({ args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu-sandbox"] });
let browser = browser0;
let page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const consoleLog = [];
function attach(p) {
  p.setDefaultTimeout(45000);
  p.on("pageerror", (e) => consoleLog.push({ t: Date.now(), k: "page", m: e.message.slice(0, 300) }));
  p.on("console", (m) => {
    const text = m.text();
    if (text.startsWith("PT ")) console.log(text);
    if (m.type() === "error" || m.type() === "warning") consoleLog.push({ t: Date.now(), k: m.type(), m: text.slice(0, 300) });
  });
}
attach(page);
async function recover(why) {
  console.log("RECOVER", why);
  try { await page.close(); } catch { /* dead */ }
  try {
    page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  } catch {
    try { await browser.close(); } catch { /* dead */ }
    browser = await chromium.launch({ args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu-sandbox"] });
    page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  }
  attach(page);
}

async function bootMenu() {
  consoleLog.length = 0;
  await page.goto("http://127.0.0.1:8080/?spikeDebug", { waitUntil: "domcontentloaded" });
  await page.getByText(/press space to continue/i).waitFor({ timeout: 30000 });
  await page.waitForTimeout(800);
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Space");
    await page.waitForTimeout(350);
    if ((await page.locator("[data-mode]").count()) > 0) break;
  }
  await page.locator('[data-mode="trial"]').waitFor({ timeout: 15000 });
  const spike = page.locator('[data-view="spike"]');
  if (await spike.count()) await spike.click();
  await page.locator('[data-mode="trial"]').click();
  await page.locator('[data-track="station"]').waitFor({ timeout: 15000 });
}

async function startRace(id) {
  const mark = consoleLog.length;
  const t0 = Date.now();
  await page.locator(`[data-track="${id}"]`).click();
  await page.locator("[data-start]").click();
  await page.waitForFunction(() => window.__spikeDebug && window.__spikeDebug.driveState, null, { timeout: 90000 });
  await page.waitForFunction(() => !!document.querySelector(".spike-boot-label"), null, { timeout: 20000 }).catch(() => {});
  await page.waitForFunction(() => !document.querySelector(".spike-boot-label"), null, { timeout: 180000 }).catch(() => {});
  const labelMs = Date.now() - t0;
  // The page has two canvases. The first sits under the race, so a click there
  // waits out its timeout. Click the race view instead.
  await page.locator("[data-spike-mode] canvas").first().click({ timeout: 2000, position: { x: 240, y: 180 } }).catch(() => {});
  await page.keyboard.down("KeyW");
  await page.keyboard.up("KeyW");
  const bootMs = Date.now() - t0;
  console.log("BOOT-SPLIT", id, "label", labelMs, "total", bootMs);
  const bootErr = consoleLog.slice(mark);
  return { bootMs, labelMs, bootErr };
}

async function drive(id, smokeS) {
  return page.evaluate(async ({ smokeS, oneLap }) => {
    const dbg = window.__spikeDebug;
    const L = dbg.course().trackLength;
    const events = [];
    const lapMarks = [];
    let sim = 0;
    let prevWall = 0;
    let prevAir = false;
    let airStart = null;
    let prevOff = false;
    let offStart = null;
    let prevRespawn = null;
    let prevLap = 0;
    let prevHits = 0;
    let prevCamClamps = 0;
    let prevGroundClamps = 0;
    let slowT = 0;
    let stuckLogged = 0;
    let minGap = 99;
    let maxGap = -99;
    let samples = 0;
    let maxLatRatio = 0;
    let finalBed = null;
    let bedAtFinal = null;
    window.__ptFinalYield = 0;
    const hud = [];
    const camNotes = [];
    const dt = 16.667;
    const frames = 15;
    const maxSim = smokeS > 0 ? smokeS : Math.min(420, (L / 18) * 4);
    document.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyW", key: "w", bubbles: true, cancelable: true }));
    document.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyW", key: "w", bubbles: true, cancelable: true }));

    const ang = (a) => {
      while (a > Math.PI) a -= Math.PI * 2;
      while (a < -Math.PI) a += Math.PI * 2;
      return a;
    };
    const readHud = () => {
      const lap = document.querySelector('[data-hud="l3c-lapcoins"]')?.textContent?.replace(/\s+/g, " ").trim() ?? "";
      const pos = document.querySelector('[data-hud="l3c-pos"]')?.textContent?.replace(/\s+/g, " ").trim() ?? document.querySelector('[data-hud="posnum"]')?.textContent ?? "";
      const bed = window.__drrAudio?.state?.().bed ?? null;
      return { lap, pos, bed };
    };

    while (sim < maxSim) {
      const pre = dbg.driveState();
      if (pre.raceState === "finished") break;
      const t = pre.tParam;
      const hw = Math.max(2, pre.halfWidth || 2);
      const look = Math.min(36, Math.max(16, pre.speed * 0.9)) / L;
      const here = dbg.frameAt(t);
      const ahead = dbg.frameAt(t + look);
      const back = dbg.frameAt(t - 12 / L);
      const cross = back.tangent[0] * ahead.tangent[1] - back.tangent[1] * ahead.tangent[0];
      const latOff = Math.max(-hw * 0.22, Math.min(hw * 0.22, -Math.sign(cross || 0) * Math.min(hw * 0.22, Math.abs(cross) * hw * 2.2)));
      const tx = ahead.pos[0] + (ahead.right?.[0] || 0) * latOff;
      const tz = ahead.pos[2] + (ahead.right?.[1] || 0) * latOff;
      const desired = Math.atan2(tx - pre.pos[0], tz - pre.pos[1]);
      const err = ang(desired - pre.heading);
      const latErr = pre.lateral - latOff;
      const recover = Math.abs(pre.lateral) > hw * 0.55 ? 1.4 : 0.55;
      let steer = Math.max(-1, Math.min(1, -err / 0.85 - (latErr / Math.max(3, hw)) * recover));
      const air = !!pre.slope?.airborne;
      if (air) steer *= 0.35;
      const counting = pre.raceState === "countdown";
      const accel = !counting || pre.countdownLeft <= 0.5;
      const drift = !counting && !air && sim > 2 && pre.speed > 20 && Math.abs(cross) > 0.18 && Math.abs(pre.lateral) < hw * 0.4 && Math.abs(err) > 0.12 && Math.abs(err) < 0.7;
      dbg.setSteerAxis(steer);
      dbg.setInput({ accel, drift, brake: false, left: false, right: false, boost: false });
      dbg.stepFixed(frames * dt, dt);
      sim += (frames * dt) / 1000;

      const d = dbg.driveState();
      samples++;
      const m = Math.round(((d.tParam % 1 + 1) % 1) * L);
      const gap = d.slope?.surfaceGap;
      if (typeof gap === "number" && !d.slope?.airborne) {
        minGap = Math.min(minGap, gap);
        maxGap = Math.max(maxGap, gap);
      }
      maxLatRatio = Math.max(maxLatRatio, Math.abs(d.lateral) / Math.max(1, d.halfWidth));
      if (d.wallHits > prevWall) {
        events.push({ kind: "wall", m, lap: d.lap, n: d.wallHits - prevWall, last: d.lastWall, lat: Math.round(d.lateral * 10) / 10, speed: Math.round(d.speed) });
        prevWall = d.wallHits;
      }
      const nowAir = !!d.slope?.airborne;
      if (nowAir && !prevAir) airStart = { m, lap: d.lap, speed: Math.round(d.speed), kicker: !!d.slope?.inKicker };
      if (!nowAir && prevAir && airStart) {
        events.push({ kind: "landing", fromM: airStart.m, m, lap: d.lap, airS: Math.round((d.slope?.lastAir || 0) * 100) / 100, outside: !!d.slope?.airOutsideKicker, gap: Math.round((d.slope?.surfaceGap || 0) * 100) / 100, speed: Math.round(d.speed), kicker: airStart.kicker });
        airStart = null;
      }
      prevAir = nowAir;
      const off = d.surface === "offroad" || Math.abs(d.lateral) > d.halfWidth + 0.35;
      if (off && !prevOff) offStart = { m, lap: d.lap, lat: Math.round(d.lateral * 10) / 10, hw: Math.round(d.halfWidth * 10) / 10 };
      if (!off && prevOff && offStart) {
        events.push({ kind: "offroad", ...offStart, toM: m });
        offStart = null;
      }
      prevOff = off;
      const tl = dbg.trackLap();
      const rs = tl.lastRespawn ? `${tl.lastRespawn.reason}@${tl.lastRespawn.t}` : null;
      if (rs && rs !== prevRespawn) {
        events.push({ kind: "respawn", m, lap: d.lap, reason: tl.lastRespawn.reason, atT: Math.round(tl.lastRespawn.t * 1000) / 1000 });
        prevRespawn = rs;
      }
      if (d.lapsCompleted !== prevLap) {
        const h = readHud();
        lapMarks.push({ laps: d.lapsCompleted, m, sim: Math.round(sim * 10) / 10, hud: h, bed: h.bed });
        if (d.lapsCompleted === 2) bedAtFinal = h.bed;
        prevLap = d.lapsCompleted;
      }
      if (d.lapsCompleted >= 2 && !finalBed) {
        // One yield so a final-lap fetch that is still in flight can decode.
        if (!window.__ptFinalYield) {
          window.__ptFinalYield = 1;
          await new Promise((r) => setTimeout(r, 80));
        }
        const b = window.__drrAudio?.state?.().bed ?? null;
        if (b && String(b).includes("final")) finalBed = b;
      }
      if ((d.rs?.freshHits || 0) > prevHits) {
        events.push({ kind: "contact", m, lap: d.lap, hits: d.rs.freshHits, lock: Math.round(d.steerLockT * 100) / 100, speed: Math.round(d.speed) });
        prevHits = d.rs.freshHits;
      }
      if ((d.camClamps || 0) > prevCamClamps || (d.slope?.camGroundClamps || 0) > prevGroundClamps) {
        camNotes.push({ m, lap: d.lap, cam: d.camClamps, ground: d.slope?.camGroundClamps, gap: d.slope?.camGroundGap });
        prevCamClamps = d.camClamps || 0;
        prevGroundClamps = d.slope?.camGroundClamps || 0;
      }
      const racing = d.raceState === "racing" && !d.respawning && !nowAir;
      if (racing && d.speed < 4) slowT += (frames * dt) / 1000;
      else slowT = 0;
      if (slowT > 2.2 && stuckLogged < 6) {
        events.push({ kind: "stuck", m, lap: d.lap, speed: Math.round(d.speed * 10) / 10, lat: Math.round(d.lateral * 10) / 10, lock: Math.round(d.steerLockT * 100) / 100 });
        stuckLogged++;
        slowT = 0;
        dbg.requestRespawn("playtest-stuck");
      }
      if (samples % 20 === 0) {
        hud.push({ sim: Math.round(sim), ...readHud(), speed: Math.round(d.speed), m });
        if (samples % 40 === 0) console.log("PT", Math.round(sim), "lap", d.lap, "done", d.lapsCompleted, "m", m, "v", Math.round(d.speed), "lat", Math.round(d.lateral), "st", d.raceState, "lock", d.inputLocked, "cd", d.countdownLeft);
      }
      if (d.lapsCompleted >= 1 && oneLap) break;
      if (d.lapsCompleted < 1 && sim > Math.max(40, (L / 16) * 1.6)) {
        events.push({ kind: "no-lap", m, lap: d.lap, sim: Math.round(sim), lat: Math.round(d.lateral * 10) / 10, speed: Math.round(d.speed) });
        break;
      }
      if (d.raceState === "finished") break;
    }
    // Finish hold so results can build (~2.8 s).
    for (let i = 0; i < 8; i++) dbg.stepFixed(500, dt);
    const end = dbg.driveState();
    const tl = dbg.trackLap();
    let snap = null;
    try { snap = dbg.snap(); } catch { /* trial still has snap */ }
    const h = readHud();
    const tally = {};
    for (const e of events) tally[e.kind] = (tally[e.kind] || 0) + 1;
    return {
      sim: Math.round(sim * 10) / 10,
      raceState: end.raceState,
      laps: tl.lapsCompleted,
      lapTimes: tl.lapTimes,
      time: snap?.time ?? (tl.lapTimes || []).reduce((a, b) => a + b, 0),
      place: snap?.place ?? null,
      field: snap?.field ?? null,
      phase: snap?.phase ?? null,
      coins: snap?.coins ?? null,
      hudEnd: h,
      bed: h.bed,
      finalBed,
      bedAtFinal,
      lapMarks,
      events: events.slice(0, 60),
      eventCount: events.length,
      tally,
      camNotes: camNotes.slice(0, 20),
      camCount: camNotes.length,
      gap: { min: Math.round(minGap * 100) / 100, max: Math.round(maxGap * 100) / 100 },
      maxLatRatio: Math.round(maxLatRatio * 100) / 100,
      audio: window.__drrAudio?.state?.() ?? null,
      hud,
    };
  }, { smokeS, oneLap: process.env.ONE_LAP === "1" });
}

const menuFlow = {};
const results = [];
try {
  const prev = JSON.parse(await (await import("node:fs")).promises.readFile(OUT, "utf8"));
  if (process.env.RESUME === "1" && Array.isArray(prev.results)) {
    for (const r of prev.results) if (r?.id && r.laps >= 1) results.push(r);
    Object.assign(menuFlow, prev.menuFlow || {});
  }
} catch { /* fresh */ }
const doneIds = new Set(results.map((r) => r.id));
try {
  await bootMenu();
  menuFlow.opened = true;
  menuFlow.tracks = await page.locator("[data-track]").evaluateAll((els) => els.map((e) => e.getAttribute("data-track")));
  menuFlow.hasCeresLite = false;
  for (const id of TRACKS) {
    if (doneIds.has(id)) { console.log("SKIP", id); continue; }
    if (process.env.FRESH === "1") await recover("pre-" + id);
    const tWall = Date.now();
    console.log("START", id);
    const mark = consoleLog.length;
    let boot;
    try {
      if (id !== TRACKS[0] || results.length) {
        // already in menu from previous, or first
      }
      const onMenu = await page.locator("[data-start]").count();
      if (!onMenu) {
        await bootMenu();
      } else if (id !== TRACKS[0]) {
        await page.locator('[data-view="spike"]').click().catch(() => {});
        await page.locator('[data-mode="trial"]').click().catch(() => {});
      }
      boot = await startRace(id);
      boot.start = await page.evaluate(async () => {
        const dbg = window.__spikeDebug;
        const grid = dbg.gridReport?.() ?? null;
        const moves = dbg.startMoves?.() ?? null;
        const early = dbg.driveState?.() ?? null;
        const frames = await new Promise((resolve) => {
          const samples = [];
          let last = performance.now();
          let n = 0;
          const tick = (t) => {
            samples.push(t - last);
            last = t;
            n += 1;
            if (n < 30) requestAnimationFrame(tick);
            else resolve(samples);
          };
          requestAnimationFrame(tick);
        });
        frames.sort((a, b) => a - b);
        const avg = frames.reduce((a, b) => a + b, 0) / frames.length;
        return {
          grid,
          moves,
          early: early && { raceState: early.raceState, countdownLeft: early.countdownLeft, inputLocked: early.inputLocked },
          countdown: dbg.countdownStats?.() ?? null,
          state: dbg.driveState?.() && { raceState: dbg.driveState().raceState, countdownLeft: dbg.driveState().countdownLeft },
          audio: window.__drrAudio?.state?.() ?? null,
          bootLabel: document.querySelector(".spike-boot-label")?.textContent ?? null,
          fps: {
            n: frames.length,
            avgMs: Math.round(avg * 10) / 10,
            avgFps: Math.round(1000 / avg),
            minFps: Math.round(1000 / frames[frames.length - 1]),
            maxMs: Math.round(frames[frames.length - 1] * 10) / 10,
            over50: frames.filter((d) => d >= 50).length,
            over100: frames.filter((d) => d >= 100).length,
          },
        };
      });
      // The countdown ignores gaps over 0.45 s so a pause cannot skip GO.
      // Headless frames are slower than that, which freezes the clock. Advance
      // it in 80 ms steps so the lap can start. The frame sample above is the real clock.
      await page.evaluate(async () => {
        const orig = performance.now.bind(performance);
        let stamp = orig();
        performance.now = () => stamp;
        const deadline = orig() + 12000;
        await new Promise((resolve) => {
          const tick = () => {
            const s = window.__spikeDebug?.driveState?.();
            if (!s || s.raceState !== "countdown" || orig() > deadline) {
              performance.now = orig;
              resolve(undefined);
              return;
            }
            stamp += 100;
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        });
      });
    } catch (e) {
      results.push({ id, fail: "boot", error: String(e).slice(0, 240) });
      writeFileSync(OUT, JSON.stringify({ menuFlow, results }, null, 2));
      console.log("BOOT FAIL", id, e.message);
      await recover(id);
      try { await bootMenu(); } catch (e2) { console.log("RECOVER BOOT FAIL", e2.message); }
      continue;
    }
    let driveRes;
    try {
      driveRes = await drive(id, SMOKE_S);
      driveRes.city = await page.evaluate(() => window.__spikeDebug?.cityAudit?.() ?? null);
    } catch (e) {
      results.push({ id, fail: "drive", error: String(e).slice(0, 300), bootMs: boot.bootMs, start: boot.start });
      writeFileSync(OUT, JSON.stringify({ menuFlow, results }, null, 2));
      console.log("DRIVE FAIL", id, e.message);
      await recover(id);
      try { await bootMenu(); } catch (e2) { console.log("RECOVER BOOT FAIL", e2.message); }
      continue;
    }
    const errs = consoleLog.slice(mark).filter((e) => !/favicon|Download the React DevTools/.test(e.m));
    let resultsUi = null;
    if (!SMOKE_S) {
      resultsUi = await page.evaluate(() => {
        const el = document.querySelector("[data-spike-screen='results']");
        if (!el) return null;
        return {
          text: el.innerText.replace(/\s+/g, " ").trim().slice(0, 500),
          next: document.querySelector("[data-spk-next]")?.textContent?.trim() ?? null,
          menu: !!document.querySelector("[data-spk-menu]"),
        };
      });
    }
    const row = { id, mode: "trial", bootMs: boot.bootMs, labelMs: boot.labelMs, wallS: Math.round((Date.now() - tWall) / 100) / 10, start: boot.start, ...driveRes, resultsUi, errors: errs.slice(0, 15) };
    results.push(row);
    writeFileSync(OUT, JSON.stringify({ menuFlow, results }, null, 2));
    console.log("DONE", id, "time", Math.round(row.time * 100) / 100, "laps", row.laps, "tally", JSON.stringify(row.tally), "bed", row.bed, "final", row.finalBed, "boot", row.bootMs, "lat", row.maxLatRatio, "ui", row.resultsUi?.text?.slice(0, 180));

    if (!menuFlow.menuToPicker && !SMOKE_S && resultsUi) {
      await page.locator("[data-spike-screen='results'] [data-spk-menu]").click({ timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(900);
      menuFlow.menuToPicker = (await page.locator("[data-start]").count()) > 0;
      menuFlow.menuSpike = (await page.locator('[data-view="spike"][aria-checked="true"]').count()) > 0;
      menuFlow.menuHasCeresLite = false;
      menuFlow.backToMenu = menuFlow.menuToPicker;
    }
    if ((await page.locator("[data-start]").count()) === 0) {
      try { await bootMenu(); } catch (e) { console.log("MENU FAIL", e.message); }
    }
  }
  if (!SMOKE_S && process.env.SKIP_GP !== "1") {
    console.log("START gp-comet");
    await bootMenu();
    await page.locator('[data-mode="gp"]').click();
    await page.getByRole("button", { name: "Comet", exact: true }).click();
    const t0 = Date.now();
    const mark = consoleLog.length;
    await page.locator("[data-start]").click();
    await page.waitForFunction(() => window.__spikeDebug && window.__spikeDebug.driveState, null, { timeout: 90000 });
    await page.waitForFunction(() => !document.querySelector(".spike-boot-label"), null, { timeout: 90000 }).catch(() => {});
    await page.locator("canvas").first().click({ timeout: 5000, position: { x: 240, y: 180 } }).catch(() => {});
    await page.keyboard.down("KeyW");
    await page.keyboard.up("KeyW");
    const bootMs = Date.now() - t0;
    let driveRes;
    try {
      driveRes = await drive("comet", 0);
    } catch (e) {
      results.push({ id: "comet-gp", fail: "drive", error: String(e).slice(0, 300), bootMs });
      writeFileSync(OUT, JSON.stringify({ menuFlow, results }, null, 2));
      console.log("DRIVE FAIL gp-comet", e.message);
      driveRes = null;
    }
    if (driveRes) {
    const errs = consoleLog.slice(mark).filter((e) => !/favicon|Download the React DevTools/.test(e.m));
    const resultsUi = await page.evaluate(() => {
      const el = document.querySelector("[data-spike-screen='results']");
      if (!el) return null;
      return { text: el.innerText.replace(/\s+/g, " ").trim().slice(0, 600), next: document.querySelector("[data-spk-next]")?.textContent?.trim() ?? null };
    });
    results.push({ id: "comet-gp", mode: "gp", bootMs, ...driveRes, resultsUi, errors: errs.slice(0, 12) });
    writeFileSync(OUT, JSON.stringify({ menuFlow, results }, null, 2));
    console.log("DONE gp-comet", driveRes.time, driveRes.laps);
    }
  }
} catch (e) {
  results.push({ fail: "harness", error: String(e).slice(0, 400) });
}
writeFileSync(OUT, JSON.stringify({ menuFlow, results }, null, 2));
console.log(JSON.stringify({ menuFlow, n: results.length, ids: results.map((r) => r.id) }, null, 2));
await browser.close();
