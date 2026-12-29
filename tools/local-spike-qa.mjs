#!/usr/bin/env node
// LOCAL ONLY — not for the bundle. Headless 3D Spike QA harness (Track Mesh lane).
//
// Usage (dev server must already be running, see vite.local.config.ts):
//   npx vite --config vite.local.config.ts --host 0.0.0.0        # port 8080
//   node tools/local-spike-qa.mjs [--url http://localhost:8080/?spikeDebug] [--out /workspace/artifacts/track-mesh]
//        [--prefix local-v131] [--loop-samples 8] [--chrome /usr/bin/google-chrome]
//        [--drive-seconds 25]       # steered drive after GO (W + centerline A/D, Space boost, Shift drift MT)
//        [--overlap-override 1.5]   # QA experiment only: re-stretch live tiles in-page to this lengthOverlap
// Themes: Highway = Grand Prix round 1; Olympus/Neon Belt = Time Trial + [data-track]; each capture waits until the
// Kenney road texture (04/05/06) AND the HUD theme label match, else gate FAIL. Mini-turbo tiers via ?spikeDebug
// setInput/stepFixed/mtLog (SKIP if absent). FPS is flagged invalid when load avg >= 4.
//
// Gate: overall FAIL (exit code 1) on ANY console error, pageerror, failed request or HTTP >= 400
// anywhere on the route (title, menu, 3D Spike, all themes). Warnings are listed but don't gate.
// Output: <out>/<prefix>-{highway,olympus,belt}-{chase,overhead,loopNN}.png, <out>/<prefix>-report.json
// Captures: console errors/warnings, pageerrors, failed + >=400 requests (grouped by owner lane),
// Kenney tile diagnostics, numeric seam/gap check, ribbon-vs-tile height check, FPS + renderer.info.
// Scene access: three.js __THREE_DEVTOOLS__ 'observe' hook (no app code changes needed).
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith("--") ? [...a, [v.slice(2), arr[i + 1]]] : a), []),
);
const URL_ = args.url ?? "http://localhost:8080/?spikeDebug";
const OUT = args.out ?? "/workspace/artifacts/track-mesh";
const PREFIX = args.prefix ?? "local-v12";
const FPS_SECONDS = Number(args["fps-seconds"] ?? 10);
// Mini-turbo script (Drive Feel owner): tiers blue 0.55 s / orange 1.15 s / pink 1.85 s of drift; MT fires only when
// no boost (incl. DASH panel) is active and the 1.8 s boost cooldown has cleared. Alternate L/R to stay on-road.
const MT_SCRIPT = {
  accelMs: 3000,
  settleMs: 2500, // clear any dash boost + cooldown, then clearMtLog()
  holds: [
    { tier: "blue", dir: "left", holdMs: 800 },
    { tier: "orange", dir: "right", holdMs: 1500 },
    { tier: "pink", dir: "left", holdMs: 2300 },
  ],
  recoverMs: 3500, // accel-only after each release
};
const DRIVE_SECONDS = Number(args["drive-seconds"] ?? 25);
const LOOP_SAMPLES = Number(args["loop-samples"] ?? 8);
const OVERLAP_OVERRIDE = args["overlap-override"] ? Number(args["overlap-override"]) : null;
const CHROME = args.chrome ?? (fs.existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : undefined);
fs.mkdirSync(OUT, { recursive: true });

const OWNERS = [
  ["Rocket Ships (Mode-7)", /\/sprites\/(ship|item)-/i],
  ["Track Mesh", /kenney|road|track|buildKenneyTrack|\.glb/i],
  ["Spike Art", /sky|decor|lamp|spire|pylon|billboard|racer|ship|sprite|spike\/\d\d_/i],
  ["Exhaust FX", /plume|exhaust|vfx|juice/i],
  ["Drive Feel", /input|key|drift|boost|audio|sfx/i],
  ["platform", /pwa|manifest|install|grok|favicon|service.?worker|sw\.js|auth|api\/|og-|vite|hmr|preview-host/i],
];
const ownerOf = (s) => (OWNERS.find(([, re]) => re.test(s)) ?? ["unknown"])[0];

const INIT = () => {
  // three.js dispatches 'observe' for Scene + WebGLRenderer when this global exists.
  const hub = new EventTarget();
  window.__THREE_DEVTOOLS__ = hub;
  window.__qa = { scenes: [], renderers: [], frames: [], info: null, camOverride: null };
  hub.addEventListener("observe", (e) => {
    const o = e.detail;
    if (o && o.isScene) window.__qa.scenes.push(o);
    if (o && o.isWebGLRenderer) {
      window.__qa.renderers.push(o);
      const orig = o.render.bind(o);
      o.render = (scene, camera) => {
        const q = window.__qa;
        q.scene = scene;
        q.camera = camera;
        let saved = null;
        if (q.camOverride) {
          saved = { p: camera.position.clone(), q: camera.quaternion.clone(), fov: camera.fov };
          const c = q.camOverride;
          camera.position.set(c.pos[0], c.pos[1], c.pos[2]);
          camera.up.set(...(c.up ?? [0, 1, 0]));
          camera.lookAt(c.look[0], c.look[1], c.look[2]);
          if (c.fov) { camera.fov = c.fov; camera.updateProjectionMatrix(); }
        }
        orig(scene, camera);
        if (saved) {
          camera.position.copy(saved.p); camera.quaternion.copy(saved.q); camera.up.set(0, 1, 0);
          if (camera.fov !== saved.fov) { camera.fov = saved.fov; camera.updateProjectionMatrix(); }
        }
        q.frames.push(performance.now());
        try { q.tick?.(scene, camera); } catch (e) { q.tickError = String(e); }
        if (q.frames.length > 5000) q.frames.splice(0, 1000);
        q.info = { calls: o.info.render.calls, triangles: o.info.render.triangles, geometries: o.info.memory.geometries, textures: o.info.memory.textures, programs: o.info.programs?.length };
      };
    }
  });
};

const DIAG = () => {
  const q = window.__qa;
  const scene = q?.scene;
  if (!scene) return { error: "no scene captured" };
  const group = scene.getObjectByName("kenneyTrack");
  if (!group) return { error: "kenneyTrack group not in scene" };
  const tiles = group.children.filter((c) => c.name.startsWith("kenneyStraight_"));
  let tileMeshes = 0;
  tiles.forEach((t) => t.traverse((o) => { if (o.isMesh) tileMeshes++; }));
  const groupMeshes = [];
  group.traverse((o) => { if (o.isMesh) groupMeshes.push({ name: o.name, verts: o.geometry.getAttribute("position").count }); });
  const ribbon = group.getObjectByName("kenneyFallbackRibbon");
  const start = group.getObjectByName("kenneyStart");
  const ks = group.userData.kenneySize;
  const V = scene.position.constructor; // THREE.Vector3
  const center = new V().fromArray(ks.center);
  const half = new V().fromArray(ks.size).multiplyScalar(0.5);
  // tile centers (world) and lateral axis
  const info = tiles.map((t) => {
    t.updateMatrixWorld(true);
    const c = t.localToWorld(center.clone());
    const e = t.matrixWorld.elements;
    const x = new V(e[0], e[1], e[2]).normalize();
    const z = new V(e[8], e[9], e[10]).normalize();
    return { t, c, x, z };
  });
  const inside = (t, p) => {
    const l = t.worldToLocal(p.clone());
    return Math.abs(l.x - center.x) <= half.x + 1e-4 && Math.abs(l.z - center.z) <= half.z + 1e-4;
  };
  // Seam check: at each boundary between tile i and i+1, probe across the width.
  const roadWidth = ks.width * tiles[0].scale.z;
  let probes = 0, gaps = 0; const gapAt = [];
  for (let i = 0; i < info.length; i++) {
    const a = info[i], b = info[(i + 1) % info.length];
    const mid = a.c.clone().add(b.c).multiplyScalar(0.5);
    const lat = a.z.clone().add(b.z).normalize();
    for (let f = -0.48; f <= 0.4801; f += 0.06) {
      const p = mid.clone().addScaledVector(lat, f * roadWidth);
      p.y = (a.c.y + b.c.y) / 2;
      probes++;
      if (!inside(a.t, p) && !inside(b.t, p)) { gaps++; gapAt.push({ seam: i, f: +f.toFixed(2) }); }
    }
  }
  // Min overlap along centerline + max yaw delta.
  let minOverlap = Infinity, maxYawDeg = 0, maxDy = 0;
  for (let i = 0; i < info.length; i++) {
    const a = info[i], b = info[(i + 1) % info.length];
    const d = a.c.distanceTo(b.c);
    const L = ks.length * a.t.scale.x;
    minOverlap = Math.min(minOverlap, L - d);
    maxYawDeg = Math.max(maxYawDeg, (Math.acos(Math.min(1, a.x.dot(b.x))) * 180) / Math.PI);
    maxDy = Math.max(maxDy, Math.abs(a.c.y - b.c.y));
  }
  // Ribbon top vs tile top (relative to curve center).
  let ribbonTopRel = null;
  if (ribbon) {
    ribbon.geometry.computeBoundingSphere();
    const r = ribbon.geometry.parameters?.radius;
    ribbonTopRel = { radius: r, y: ribbon.position.y, topAboveCurve: ribbon.position.y + r };
  }
  const tileTopAboveCurve = half.y; // tiles are centered on the curve
  const mats = [];
  group.traverse((o) => { if (o.isMesh && mats.length < 6) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => mats.push({ type: m.type, map: m.map?.image?.src ?? m.map?.image?.currentSrc ?? (m.map ? "(tex)" : null), color: m.color?.getHexString(), renderOrder: o.renderOrder })); });
  const ship = scene.children.map((c) => c).find((c) => /ship|player|hero/i.test(c.name));
  let shipWidth = null;
  if (ship) { const B = new (scene.children[0].geometry?.boundingBox?.constructor ?? Object)(); }
  return {
    kenneyPlace: group.userData.kenneyPlace, kenneyPlaceIsTiles: group.userData.kenneyPlace === "tiles",
    kenneySize: ks, kenneyStartSize: group.userData.kenneyStartSize ?? null,
    lengthScale: group.userData.lengthScale, lengthScaleAvg: group.userData.lengthScaleAvg, lengthScaleMax: group.userData.lengthScaleMax,
    uvBaked: group.userData.uvBaked ?? false, uvWorldLength: group.userData.uvWorldLength, uvRepeatsPerLap: group.userData.uvRepeatsPerLap,
    kenneyMerged: group.userData.kenneyMerged ?? false, groupMeshCount: groupMeshes.length, groupMeshes: groupMeshes.slice(0, 12),
    widthScale: tiles[0]?.scale.z, tileCount: tiles.length, tileMeshes,
    hasStart: !!start, ribbon: ribbonTopRel, ribbonRenderOrder: ribbon?.renderOrder, tileTopAboveCurve,
    ribbonPokesAboveTiles: ribbonTopRel ? ribbonTopRel.topAboveCurve > tileTopAboveCurve : null,
    roadWidth, seamProbes: probes, seamGaps: gaps, gapAt: gapAt.slice(0, 30), minCenterlineOverlap: minOverlap, maxYawDegBetweenTiles: maxYawDeg, maxDyBetweenTiles: maxDy,
    tileMaterial0: mats, shipName: ship?.name ?? null,
    tileCenters: info.map((i) => [i.c.x, i.c.y, i.c.z, i.x.x, i.x.y, i.x.z]),
  };
};

const shipDiag = () => {
  // Largest non-track, non-sky object near the camera look target ≈ player ship.
  const q = window.__qa; const scene = q?.scene;
  if (!scene) return null;
  const out = [];
  scene.children.forEach((c) => {
    if (c.name === "kenneyTrack" || c.type === "Mesh" && c.geometry?.parameters?.radius > 100) return;
    out.push({ name: c.name, type: c.type, children: c.children.length });
  });
  return out.slice(0, 40);
};

const errors = [], netFail = [];
const browser = await chromium.launch({
  headless: true, executablePath: CHROME,
  args: ["--use-angle=swiftshader", "--use-gl=angle", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-webgl"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errors.push({ type: m.type(), text: m.text().slice(0, 500), loc: m.location()?.url, phase: global.__phase }); });
page.on("pageerror", (e) => errors.push({ type: "pageerror", text: String(e).slice(0, 500), phase: global.__phase }));
page.on("requestfailed", (r) => netFail.push({ url: r.url(), status: "FAILED " + (r.failure()?.errorText ?? ""), phase: global.__phase }));
page.on("response", (r) => { if (r.status() >= 400) netFail.push({ url: r.url(), status: r.status(), phase: global.__phase }); });
await page.addInitScript(INIT);

const reloads = [];
page.on("framenavigated", (f) => { if (f === page.mainFrame() && global.__phase && global.__phase !== "title") reloads.push({ phase: global.__phase, url: f.url(), when: new Date().toISOString() }); });
const themeChecks = [];
let miniTurbo = { status: "SKIP", reason: "not run" };
let gl = null, diag = {}, sceneTop = null, fps = null, trackCost = null, runError = null;
const shots = [];
let drive = null;
const runAll = async () => {
  global.__phase = "title";
  await page.goto(URL_, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(OUT, `${PREFIX}-title.png`) });
  // Title -> menu -> 3D Spike, retried (HMR reloads from teammates' edits can reset the menu).
  // Theme routing (new menu): race mode ignores H/O/B. Grand Prix round 1 = Highway;
  // Olympus / Neon Belt = Time Trial + [data-track=<id>].
  const enterSpike = async (theme = "highway") => {
    global.__phase = `menu-${theme}`;
    // Supports both menus: legacy "3D Spike" button, and the newer View radio
    // ([data-view="spike"]) + "Start race/trial/hunt" button.
    const legacy = page.locator("button.menu-sec-btn", { hasText: /3D Spike/i });
    const viewRadio = page.locator('[data-view="spike"]');
    const startBtn = page.getByRole("button", { name: /^Start (race|trial|hunt)/i });
    let opened = false, lastMenuErr = "3D Spike toggle/button never appeared";
    for (let attempt = 0; attempt < 4 && !opened; attempt++) {
      if (!(await viewRadio.isVisible().catch(() => false)) && !(await legacy.isVisible().catch(() => false))) {
        await page.keyboard.press(attempt % 2 ? "Space" : "Enter");
      }
      try {
        await page.locator('[data-view="spike"], button.menu-sec-btn:has-text("3D Spike")').first().waitFor({ state: "visible", timeout: 8000 });
        if (await viewRadio.isVisible().catch(() => false)) {
          await viewRadio.click();
          if (theme === "highway") {
            await page.locator('[data-mode="gp"]').click({ timeout: 5000 });
          } else {
            await page.locator('[data-mode="trial"]').click({ timeout: 5000 });
            await page.locator(`[data-track="${theme}"]`).click({ timeout: 5000 });
          }
          await startBtn.first().click({ timeout: 8000 });
        } else {
          await legacy.first().click();
        }
        opened = true;
      } catch (e) {
        lastMenuErr = String(e).slice(0, 300);
        await page.waitForTimeout(1000);
      }
      // Spike may already be running even if a click raced a re-render.
      if (!opened) opened = await page.evaluate(() => !!window.__qa?.scene?.getObjectByName?.("kenneyTrack") || !!document.querySelector("canvas") && !document.querySelector('[data-view="spike"]')).catch(() => false);
    }
    if (!opened) throw new Error("menu: could not start 3D Spike — " + lastMenuErr);
    global.__phase = `spike-load-${theme}`;
    await page.waitForFunction(() => window.__qa?.scene?.getObjectByName?.("kenneyTrack"), null, { timeout: 60000 });
    await page.waitForTimeout(3000);
  };
  const spikeLive = () => page.evaluate(() => !!window.__qa?.scene?.getObjectByName?.("kenneyTrack") && (window.__qa.frames.length > 0 && performance.now() - window.__qa.frames.at(-1) < 2000)).catch(() => false);
  await enterSpike("highway");

  if (OVERLAP_OVERRIDE) {
    // In-page experiment (no source change): rescale each tile's length, keep its measured centre fixed.
    await page.evaluate(({ o, base }) => {
      const g = window.__qa.scene.getObjectByName("kenneyTrack");
      const V = g.position.constructor; const c0 = new V().fromArray(g.userData.kenneySize.center);
      g.children.filter((t) => t.name.startsWith("kenneyStraight_")).forEach((t) => {
        t.updateMatrixWorld(true); const before = t.localToWorld(c0.clone());
        t.scale.x *= o / base; t.updateMatrixWorld(true); const after = t.localToWorld(c0.clone());
        t.position.add(before.sub(after)); t.updateMatrixWorld(true);
      });
      g.userData.lengthScale *= o / base; g.userData.qaOverlapOverride = o;
    }, { o: OVERLAP_OVERRIDE, base: 1.15 });
  }
  gl = await page.evaluate(() => { try { const r = window.__qa?.renderers?.at(-1); const g = r?.getContext?.(); if (!g) return null; const d = g.getExtension("WEBGL_debug_renderer_info"); return { version: g.getParameter(g.VERSION), renderer: d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER) }; } catch (e) { return { error: String(e) }; } });
  diag = await page.evaluate(DIAG).catch((e) => ({ error: String(e) }));
  sceneTop = await page.evaluate(shipDiag).catch((e) => ({ error: String(e) }));
  const centers = diag.tileCenters ?? [];

  const setCam = (c) => page.evaluate((c) => { window.__qa.camOverride = c; }, c);
  const snap = async (name) => { await page.waitForTimeout(700); await page.screenshot({ path: path.join(OUT, `${PREFIX}-${name}.png`) }); return path.join(OUT, `${PREFIX}-${name}.png`); };
  const EXPECT = { highway: { road: "04_road_highway", hud: /HIGHWAY/i }, olympus: { road: "05_road_olympus", hud: /OLYMPUS/i }, belt: { road: "06_road_neon_belt", hud: /NEON BELT/i } };
  // Poll real signals (Kenney road texture actually on the merged tiles + HUD text) until they match.
  const verifyTheme = async (theme, timeoutMs = 25000) => {
    const t0 = Date.now(); let seen = null;
    while (Date.now() - t0 < timeoutMs) {
      seen = await page.evaluate(() => {
        const g = window.__qa?.scene?.getObjectByName?.("kenneyTrack");
        let road = null;
        g?.traverse((o) => { if (!road && o.isMesh && o.name !== "kenneyFallbackRibbon") { const m = Array.isArray(o.material) ? o.material[0] : o.material; road = m?.map?.image?.currentSrc || m?.map?.image?.src || null; } });
        const hud = (document.body.innerText.match(/(HIGHWAY|OLYMPUS|NEON BELT|HYPER RAINBOW|SPACE HIGHWAY)[^\n]*/i) || [null])[0];
        return { road: road ? road.split("/").pop() : null, hud };
      }).catch(() => null);
      const e = EXPECT[theme];
      if (seen?.road?.includes(e.road) && seen?.hud && e.hud.test(seen.hud)) break;
      await page.waitForTimeout(500);
    }
    const e = EXPECT[theme];
    const ok = !!(seen?.road?.includes(e.road) && seen?.hud && e.hud.test(seen.hud));
    themeChecks.push({ requested: theme, roadTexture: seen?.road ?? null, hud: seen?.hud ?? null, match: ok, waitedMs: Date.now() - t0 });
    return ok;
  };
  const themeShots = async (theme) => {
    global.__phase = `theme-${theme}`;
    await setCam(null);
    await verifyTheme(theme);
    await page.waitForTimeout(1500);
    shots.push(await snap(`${theme}-chase`));
    await setCam({ pos: [0, 70, 0.01], look: [0, 0, 0], up: [0, 0, -1] });
    shots.push(await snap(`${theme}-overhead`));
    await setCam({ pos: [0, 16, 30], look: [0, 0, 2] });
    shots.push(await snap(`${theme}-oblique`));
    // Loop samples: low chase-style cam at N points around the loop (tile centers).
    const n = theme === "highway" ? LOOP_SAMPLES : 3;
    for (let k = 0; k < n && centers.length; k++) {
      const c = centers[Math.floor((k * centers.length) / n)];
      const pos = [c[0] - c[3] * 7, c[1] + 3.05, c[2] - c[5] * 7];
      const look = [c[0] + c[3] * 4.6, c[1] + 1.1, c[2] + c[5] * 4.6];
      await setCam({ pos, look });
      shots.push(await snap(`${theme}-loop${String(k).padStart(2, "0")}`));
    }
    // Seam close-ups (z-fight/flicker probe): top-down over the tightest seams + a start seam,
    // two frames 400 ms apart (diff them offline; AI racers/décor animate too).
    if (theme === "highway" && centers.length) {
      const seams = [0, 18, 35, 53].filter((i) => i < centers.length);
      for (const i of seams) {
        const a = centers[i], b = centers[(i + 1) % centers.length];
        const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
        await setCam({ pos: [m[0] - a[3] * 2.5, m[1] + 3.2, m[2] - a[5] * 2.5], look: m, fov: 60 });
        shots.push(await snap(`${theme}-seam${String(i).padStart(2, "0")}-a`));
        await page.waitForTimeout(400);
        shots.push(await snap(`${theme}-seam${String(i).padStart(2, "0")}-b`));
      }
    }
    await setCam(null);
  };
  await themeShots("highway");

  // FPS: drive (hold W) in Highway for FPS_SECONDS, chase cam.
  global.__phase = "fps-drive";
  if (!(await spikeLive())) { reloads.push({ at: "before-fps", when: new Date().toISOString() }); await enterSpike("highway"); global.__phase = "fps-drive"; }
  await page.waitForTimeout(500);
  await page.evaluate(() => { window.__qa.frames = []; });
  // --- Steered drive: telemetry + pickup detection run inside the render hook (no app hooks). ---
  await page.evaluate((centers) => {
    const q = window.__qa;
    q.centers = centers; q.tele = []; q.pick = { coins: 0, boxes: 0 }; q.prevVis = new Map(); q.drive = null;
    q.tick = (scene, camera) => {
      const V = camera.position.constructor;
      const hull = scene.getObjectByName("hullRoot");
      if (!hull) return;
      const p = hull.getWorldPosition(new V());
      const now = performance.now();
      const last = q.tele.at(-1);
      const dt = last ? (now - last.t) / 1000 : 0;
      const spd = last && dt > 0 ? Math.hypot(p.x - last.x, p.z - last.z) / dt : 0;
      // heading ≈ camera→ship on XZ (chase cam trails the ship)
      const hx = p.x - camera.position.x, hz = p.z - camera.position.z; const hl = Math.hypot(hx, hz) || 1;
      let best = 0, bd = Infinity;
      q.centers.forEach((c, i) => { const d = (c[0] - p.x) ** 2 + (c[2] - p.z) ** 2; if (d < bd) { bd = d; best = i; } });
      const tgt = q.centers[(best + 3) % q.centers.length];
      const tx = tgt[0] - p.x, tz = tgt[2] - p.z; const tl = Math.hypot(tx, tz) || 1;
      const cross = (hz / hl) * (tx / tl) - (hx / hl) * (tz / tl); // >0 target left, <0 right
      const hud = document.body.innerText;
      q.drive = { x: p.x, z: p.z, spd, cross, nearest: best, offCenter: Math.sqrt(bd), badge: /MINI-TURBO/i.test(hud) ? "MINI-TURBO" : null, hudSpeed: +(hud.match(/SPEED\s*(\d+)/i)?.[1] ?? NaN), frame: q.frames.length };
      q.tele.push({ t: now, x: p.x, z: p.z, spd });
      if (q.tele.length > 4000) q.tele.splice(0, 1000);
      // pickups: InstancedMesh instances in spikePickups; visible→hidden transition = one pickup
      const pk = scene.getObjectByName("spikePickups");
      pk?.traverse((o) => {
        if (!o.isInstancedMesh) return;
        const kind = o.geometry.type.includes("Box") ? "boxes" : "coins";
        const m = new o.matrixWorld.constructor(); const e = m.elements;
        for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, m);
          const sc = Math.hypot(e[0], e[1], e[2]);
          const key = o.uuid + ":" + i; const was = q.prevVis.get(key);
          const vis = sc > 0.05;
          if (was === true && !vis) q.pick[kind]++;
          q.prevVis.set(key, vis);
        }
      });
    };
  }, centers);
  const st = () => page.evaluate(() => ({ d: window.__qa?.drive ?? null, pick: window.__qa?.pick ?? null,
    spikeDebugPickups: (() => { try { return window.__spikeDebug?.pickups?.() ?? null; } catch (e) { return { error: String(e) }; } })(), info: window.__qa?.info ?? null, tickError: window.__qa?.tickError ?? null }));
  const infoSamples = [];
  const driveLog = { maxSpeed: 0, speedSamples: 0, movingSamples: 0, goAtS: null, shots: {}, maxOffCenter: 0, boostPressed: 0, mtAttempts: 0, mtSeen: false, maxHudSpeed: 0 };
  let steer = null;
  const setSteer = async (dir) => {
    if (dir === steer) return;
    if (steer) await page.keyboard.up(steer);
    if (dir) await page.keyboard.down(dir);
    steer = dir;
  };
  await page.keyboard.down("KeyW");
  const tStart = Date.now();
  let cruiseAt = null, lastBoost = 0, drifting = false, driftStart = 0, driftFrame = 0;
  while ((Date.now() - tStart) / 1000 < DRIVE_SECONDS + (driveLog.goAtS ?? 15)) {
    await page.waitForTimeout(120);
    const { d, info } = await st();
    const el = (Date.now() - tStart) / 1000;
    if (info) infoSamples.push(info);
    if (!d) continue;
    driveLog.speedSamples++;
    if (d.spd > 0.3) { driveLog.movingSamples++; if (driveLog.goAtS === null) driveLog.goAtS = +el.toFixed(1); }
    driveLog.maxSpeed = Math.max(driveLog.maxSpeed, d.spd);
    driveLog.maxOffCenter = Math.max(driveLog.maxOffCenter, d.offCenter);
    if (d.badge === "MINI-TURBO") driveLog.mtSeen = true;
    if (Number.isFinite(d.hudSpeed)) driveLog.maxHudSpeed = Math.max(driveLog.maxHudSpeed, d.hudSpeed);
    // centerline steering (deadband)
    if (!drifting) await setSteer(d.cross > 0.06 ? "KeyA" : d.cross < -0.06 ? "KeyD" : null);
    if (driveLog.goAtS === null) continue;
    const sinceGo = el - driveLog.goAtS;
    if (!driveLog.shots.low && d.spd > 0.3) driveLog.shots.low = await snap("drive-low-speed");
    if (!driveLog.shots.cruise && sinceGo > 7) { driveLog.shots.cruise = await snap("drive-cruise"); cruiseAt = el; }
    if (cruiseAt && !driveLog.shots.boost && el - cruiseAt > 1.5) {
      // hold Space across ≥3 rendered frames (a same-frame press/release is lost at ~2 fps)
      const f0 = d.frame; await page.keyboard.down("Space"); driveLog.boostPressed++; lastBoost = el;
      for (let w = 0; w < 30; w++) { await page.waitForTimeout(150); const x = await st(); if ((x.d?.frame ?? f0) - f0 >= 3) break; }
      await page.keyboard.up("Space");
      const hudAfter = await page.evaluate(() => document.body.innerText);
      driveLog.boostFired = !/BOOST READY/i.test(hudAfter);
      driveLog.shots.boost = await snap("drive-boost");
    }
    // Shift-drift into a bend for mini-turbo (hold ≥1.2 s while steering, release)
    if (driveLog.shots.boost && !driveLog.shots.miniTurbo && !drifting && el - lastBoost > 3 && Math.abs(d.cross) > 0.1) {
      drifting = true; driftStart = el; driftFrame = d.frame; driveLog.mtAttempts++;
      await setSteer(d.cross > 0 ? "KeyA" : "KeyD"); await page.keyboard.down("ShiftLeft");
    }
    // hold ≥1.4 s real AND ≥20 rendered frames (sim dt is clamped on slow SwiftShader frames), max 8 s
    if (drifting && ((el - driftStart > 1.4 && d.frame - driftFrame >= 20) || el - driftStart > 8)) {
      await page.keyboard.up("ShiftLeft"); drifting = false;
      await page.waitForTimeout(150); driveLog.shots.miniTurbo = await snap("drive-mini-turbo");
      const after = await st(); if (after.d?.badge === "MINI-TURBO") driveLog.mtSeen = true;
      if (driveLog.mtAttempts < 3 && !driveLog.mtSeen) driveLog.shots.miniTurbo = null;
    }
  }
  await setSteer(null); await page.keyboard.up("ShiftLeft"); await page.keyboard.up("KeyW");
  shots.push(await snap("highway-after-drive"));
  for (const v of Object.values(driveLog.shots)) if (v) shots.push(v);
  const fin = await st();
  drive = { seconds: DRIVE_SECONDS, ...driveLog, maxSpeed: +driveLog.maxSpeed.toFixed(2), speedUnits: "maxSpeed = world units/s (hull XZ delta/frame); maxHudSpeed = HUD SPEED readout", pickups: fin.spikeDebugPickups && !fin.spikeDebugPickups.error ? fin.spikeDebugPickups : fin.pick, pickupsSource: fin.spikeDebugPickups && !fin.spikeDebugPickups.error ? "window.__spikeDebug.pickups()" : "harness instance-scale detector", pickupsHarnessDetector: fin.pick, tickError: fin.tickError };
  const frames = (await page.evaluate(() => window.__qa?.frames ?? [])) || [];
  const t0 = frames[0], t1 = frames.at(-1);
  const avgFps = (frames.length - 1) / ((t1 - t0) / 1000);
  let minWin = Infinity; for (let s = t0; s + 1000 <= t1; s += 250) { const c = frames.filter((f) => f >= s && f < s + 1000).length; minWin = Math.min(minWin, c); }
  let worstFrame = 0; for (let i = 1; i < frames.length; i++) worstFrame = Math.max(worstFrame, frames[i] - frames[i - 1]);
  const maxOf = (k) => { const v = infoSamples.filter(Boolean).map((i) => i[k]); return v.length ? Math.max(...v) : null; };
  const infoWith = await page.evaluate(() => window.__qa?.info ?? null);
  // Track-only draw calls: overhead cam (whole lap in view), hide every other scene child for a frame.
  await setCam({ pos: [0, 90, 0.01], look: [0, 0, 0], up: [0, 0, -1] });
  await page.evaluate(() => { const sc = window.__qa.scene; window.__qa.hidden = sc.children.filter((c) => c.name !== "kenneyTrack" && c.visible); window.__qa.hidden.forEach((c) => (c.visible = false)); window.__qa.bgSave = sc.background; });
  await page.waitForTimeout(1500);
  const trackOnly = await page.evaluate(() => { const g = window.__qa.scene.getObjectByName("kenneyTrack"); let meshes = 0, tileMeshes = 0; g?.traverse((o) => { if (o.isMesh) { meshes++; if (/^kenneyStraight_|kenneyTilesMerged|kenneyTileMesh_/.test(o.name) || /^kenneyStraight_/.test(o.parent?.name ?? "")) tileMeshes++; } }); return { ...window.__qa.info, trackMeshes: meshes, tileMeshes }; });
  await page.evaluate(() => { window.__qa.hidden.forEach((c) => (c.visible = true)); window.__qa.hidden = []; });
  await setCam(null);
  await page.waitForTimeout(1200);
  // Track-mesh share of renderer.info: hide kenneyTrack briefly, compare.
  await page.evaluate(() => { const g = window.__qa?.scene?.getObjectByName?.("kenneyTrack"); if (g) g.visible = false; });
  await page.waitForTimeout(1200);
  const infoWithout = await page.evaluate(() => window.__qa?.info ?? null);
  await page.evaluate(() => { const g = window.__qa?.scene?.getObjectByName?.("kenneyTrack"); if (g) g.visible = true; });
  trackCost = infoWith && infoWithout ? { calls: infoWith.calls - infoWithout.calls, triangles: infoWith.triangles - infoWithout.triangles, sceneCalls: infoWith.calls, sceneTriangles: infoWith.triangles, trackOnlyOverhead: trackOnly } : { trackOnlyOverhead: trackOnly };
  fps = frames.length < 2 ? { error: "no frames rendered", frames: frames.length } : { seconds: "drive", frames: frames.length, avgFps: +avgFps.toFixed(1), min1sWindowFps: minWin, worstFrameMs: +worstFrame.toFixed(1), drawCallsMax: maxOf("calls"), trianglesMax: maxOf("triangles"), lastInfo: infoSamples.at(-1), note: "headless SwiftShader (CPU) — real GPU will be much faster" };
  { const l1 = Number((fs.readFileSync("/proc/loadavg", "utf8").split(" ")[0])); if (fps && !fps.error) { fps.loadAvg1 = l1; fps.valid = l1 < 4; if (!fps.valid) fps.note += ` — INVALID: load avg ${l1} ≥ 4 (shared box)`; } }

  // --- Mini-turbo tier check via Drive Feel's ?spikeDebug fixed-step controls (SKIP if absent) ---
  global.__phase = "mini-turbo";
  const hasDbg = await page.evaluate(() => { const d = window.__spikeDebug; return !!(d && typeof d.setInput === "function" && typeof d.stepFixed === "function" && typeof d.mtLog === "function"); }).catch(() => false);
  if (!hasDbg) {
    miniTurbo = { status: "SKIP", reason: "window.__spikeDebug.setInput/stepFixed/mtLog not present yet" };
  } else {
    const r = await page.evaluate(async (S) => {
      const d = window.__spikeDebug; const out = { script: S, steps: [] };
      try {
        d.setNoFinish?.(true);
        d.setIsolation?.({ dash: false, contact: false });
        d.setInput({ accel: true }); out.steps.push({ phase: "accel", ms: S.accelMs, r: await d.stepFixed(S.accelMs) });
        out.steps.push({ phase: "settle", ms: S.settleMs, r: await d.stepFixed(S.settleMs) });
        d.clearMtLog?.();
        for (const h of S.holds) {
          d.setInput({ accel: true, drift: true, [h.dir]: true }); const atRelease = await d.stepFixed(h.holdMs);
          d.setInput({ accel: true }); const after = await d.stepFixed(S.recoverMs);
          out.steps.push({ tier: h.tier, dir: h.dir, holdMs: h.holdMs, atRelease, after });
        }
        out.log = d.mtLog();
      } catch (e) { out.error = String(e); }
      finally { try { d.setInput(null); d.resumeRealtime?.(); } catch {} }
      return JSON.parse(JSON.stringify(out));
    }, MT_SCRIPT).catch((e) => ({ error: String(e) }));
    const txt = JSON.stringify(r.log ?? []);
    // tiers in log order (entries may be strings or objects containing the tier name)
    const order = (Array.isArray(r.log) ? r.log : []).map((e) => (JSON.stringify(e).match(/blue|orange|pink/i) || [null])[0]?.toLowerCase()).filter(Boolean);
    const inOrder = JSON.stringify(order) === JSON.stringify(["blue", "orange", "pink"]);
    const tiers = ["blue", "orange", "pink"].filter((t) => new RegExp(t, "i").test(txt));
    miniTurbo = { status: !r.error && inOrder ? "PASS" : "FAIL", tiersInOrder: order, expected: ["blue", "orange", "pink"], tiersSeen: tiers, ...r };
  }
  shots.push(await snap("highway-after-mini-turbo"));

  // --- Olympus + Neon Belt: fresh load, routed through the menu (Time Trial + track) ---
  for (const theme of ["olympus", "belt"]) {
    global.__phase = "title";
    await page.goto(URL_, { waitUntil: "networkidle" });
    await page.waitForTimeout(1000);
    await enterSpike(theme);
    await themeShots(theme);
  }

};
const attempts = [];
try {
  for (let a = 1; a <= 3; a++) {
    try { shots.length = 0; themeChecks.length = 0; await runAll(); attempts.push({ attempt: a, ok: true }); break; }
    catch (e) {
      const msg = String(e?.message ?? e);
      attempts.push({ attempt: a, ok: false, error: msg.slice(0, 200) });
      // Teammates' HMR full reloads destroy the page context mid-run → start the route over.
      if (a < 3 && /context was destroyed|navigation|Target closed|detached/i.test(msg)) { await page.waitForTimeout(3000); continue; }
      throw e;
    }
  }
} catch (e) {
  runError = String(e?.stack ?? e);
  try { await page.screenshot({ path: path.join(OUT, `${PREFIX}-error.png`) }); } catch {}
} finally {
  await browser.close().catch(() => {});
}
const group = (list) => list.reduce((acc, e) => { const k = ownerOf(`${e.url ?? ""} ${e.text ?? ""} ${e.loc ?? ""}`); (acc[k] ??= []).push(e); return acc; }, {});
const uniq = (list) => [...new Map(list.map((e) => [JSON.stringify([e.url, e.status, e.text, e.type]), e])).values()];
if (diag) delete diag.tileCenters;
const gating = uniq(errors).filter((e) => e.type !== "warning").length + uniq(netFail).length;
const gate = { overall: gating === 0 && !runError ? "PASS" : "FAIL", runError, consoleErrors: uniq(errors).filter((e) => e.type !== "warning").length, networkFailures: uniq(netFail).length, warnings: uniq(errors).filter((e) => e.type === "warning").length, seamGaps: diag?.seamGaps ?? null, fpsValid: !!(fps && !fps.error), pageReloadsDuringRun: reloads.length,
  themesMatched: themeChecks.length === 3 && themeChecks.every((t) => t.match), miniTurbo: miniTurbo.status,
  driveMoved: !!(drive && drive.maxSpeed > 0.3), pickupsCollected: drive?.pickups ? drive.pickups.coins + drive.pickups.boxes : 0 };
if (!gate.driveMoved || gate.pickupsCollected < 1 || !gate.themesMatched || miniTurbo.status === "FAIL") gate.overall = "FAIL";
const report = { gate, when: new Date().toString(), url: URL_, gl, diag, sceneTop, attempts, themeChecks, miniTurbo, fps, drive, trackCost, reloads, loadAvg: fs.existsSync("/proc/loadavg") ? fs.readFileSync("/proc/loadavg", "utf8").trim() : null, consoleByOwner: group(uniq(errors)), networkByOwner: group(uniq(netFail)), shots };
fs.writeFileSync(path.join(OUT, `${PREFIX}-report.json`), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
console.error(`\nGATE ${gate.overall}: ${gate.consoleErrors} console errors, ${gate.networkFailures} failed/4xx/5xx requests (whole route), seam gaps ${gate.seamGaps}`);
process.exitCode = gate.overall === "PASS" ? 0 : 1;
