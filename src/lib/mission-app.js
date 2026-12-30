import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { startCexSockets } from './cex-ws.js';
import { liveBundle, spotTick } from './browser-feed.js';
import { canExplore, dressSystem, rim } from './explore/system';

const BASE = import.meta.env.BASE_URL || '/';

export function setMissionPaused(paused) {
  globalThis.__dogelonMissionWantPause = !!paused;
  if (typeof globalThis.__dogelonMissionPause === 'function') {
    globalThis.__dogelonMissionPause(!!paused);
  }
}

export function setUniverseScale(t) {
  const v = Math.max(0, Math.min(1, Number(t) || 0));
  globalThis.__dogelonUniverseScaleT = v;
  if (typeof globalThis.__dogelonSetUniverseScale === 'function') {
    globalThis.__dogelonSetUniverseScale(v);
  }
}

export function getUniverseScale() {
  const v = globalThis.__dogelonUniverseScaleT;
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

export function startMission() {
  const canvas = document.getElementById('canvas');
  if (!canvas) return;
  // The board is the part of the screen above the desk, and starts at its top left corner.
  const board = canvas.parentElement;
  const viewW = () => board.clientWidth || window.innerWidth;
  const viewH = () => board.clientHeight || window.innerHeight;
  if (globalThis.__dogelonMissionCanvas === canvas) return;
  if (typeof globalThis.__dogelonMissionStop === 'function') {
    try { globalThis.__dogelonMissionStop(); } catch (e) {}
  }
  globalThis.__dogelonMissionCanvas = canvas;
  let cexSockets = null;
  let spawnFlushTimer = null;
  let healthTimer = null;
  let liveTimer = null;
  let spotTimer = null;
  let meteorTimer = null;



    // ========== AUDIO ==========
    let audioCtx = null;
    let muted = false;
    try { muted = localStorage.getItem('dogelon_muted') === '1'; } catch(e) {}
    function ensureAudio() {
      if (muted) return null;
      try {
        if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        if (audioCtx.state === 'suspended') audioCtx.resume();
        return audioCtx;
      } catch (e) {
        console.warn('Audio init failed', e);
        return null;
      }
    }
    // Unlock audio on first user gesture (required by browsers)
    function unlockAudio() {
      const ctx = ensureAudio();
      if (!ctx) return;
      // silent blip to unlock
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      g.gain.value = 0.0001;
      o.connect(g); g.connect(ctx.destination);
      o.start(); o.stop(ctx.currentTime + 0.01);
    }
    function playLaunchSound(returning = false, big = false) {
      try {
        const ctx = ensureAudio();
        if (!ctx) return;
        const now = ctx.currentTime;
        const dur = big ? 2.4 : 1.7;
        const master = ctx.createGain();
        master.gain.value = big ? 0.85 : 0.65;
        master.connect(ctx.destination);

        // Deep engine rumble (sine)
        const rumble = ctx.createOscillator();
        const rg = ctx.createGain();
        rumble.type = 'sine';
        rumble.frequency.setValueAtTime(returning ? 42 : 55, now);
        rumble.frequency.exponentialRampToValueAtTime(28, now + dur);
        rg.gain.setValueAtTime(0.0001, now);
        rg.gain.exponentialRampToValueAtTime(0.55, now + 0.08);
        rg.gain.exponentialRampToValueAtTime(0.25, now + dur * 0.5);
        rg.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        rumble.connect(rg); rg.connect(master);
        rumble.start(now); rumble.stop(now + dur + 0.05);

        // Low saw layer (body)
        const body = ctx.createOscillator();
        const bg = ctx.createGain();
        body.type = 'sawtooth';
        body.frequency.setValueAtTime(returning ? 70 : 90, now);
        body.frequency.exponentialRampToValueAtTime(35, now + dur);
        bg.gain.setValueAtTime(0.0001, now);
        bg.gain.exponentialRampToValueAtTime(0.12, now + 0.05);
        bg.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        const bodyFilter = ctx.createBiquadFilter();
        bodyFilter.type = 'lowpass';
        bodyFilter.frequency.setValueAtTime(400, now);
        bodyFilter.frequency.exponentialRampToValueAtTime(120, now + dur);
        body.connect(bodyFilter); bodyFilter.connect(bg); bg.connect(master);
        body.start(now); body.stop(now + dur + 0.05);

        // Filtered noise whoosh (exhaust)
        const nLen = Math.floor(ctx.sampleRate * dur);
        const nBuf = ctx.createBuffer(1, nLen, ctx.sampleRate);
        const nd = nBuf.getChannelData(0);
        for (let i = 0; i < nLen; i++) {
          const t = i / nLen;
          nd[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 1.2);
        }
        const noise = ctx.createBufferSource();
        noise.buffer = nBuf;
        const nf = ctx.createBiquadFilter();
        nf.type = 'bandpass';
        nf.frequency.setValueAtTime(900, now);
        nf.frequency.exponentialRampToValueAtTime(180, now + dur * 0.7);
        nf.Q.value = 0.8;
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(0.0001, now);
        ng.gain.exponentialRampToValueAtTime(0.45, now + 0.04);
        ng.gain.exponentialRampToValueAtTime(0.15, now + dur * 0.4);
        ng.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        noise.connect(nf); nf.connect(ng); ng.connect(master);
        noise.start(now);

        // Soft ignition tick
        const tick = ctx.createOscillator();
        const tg = ctx.createGain();
        tick.type = 'triangle';
        tick.frequency.setValueAtTime(180, now);
        tick.frequency.exponentialRampToValueAtTime(40, now + 0.12);
        tg.gain.setValueAtTime(0.0001, now);
        tg.gain.exponentialRampToValueAtTime(0.2, now + 0.01);
        tg.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
        tick.connect(tg); tg.connect(master);
        tick.start(now); tick.stop(now + 0.16);
      } catch(e) {}
    }

    // ========== SCENE ==========
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x000003);
    scene.fog = new THREE.FogExp2(0x000003, 0.00045);

    const camera = new THREE.PerspectiveCamera(50, viewW() / viewH(), 0.5, 3000);
    camera.position.set(0, 80, 220);

    const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('canvas'), antialias: true, powerPreference: 'high-performance' });
    const sharp = Math.min(window.devicePixelRatio || 1, 1.75);
    renderer.setPixelRatio(sharp);
    renderer.setSize(viewW(), viewH(), false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.minDistance = 22;
    controls.maxDistance = 1200;
    controls.target.set(0, 0, 0);

    // Lights – brighter so planet colors show
    scene.add(new THREE.AmbientLight(0x8d9bb4, 1.5));
    const sunLight = new THREE.PointLight(0xfff1dc, 3.4, 0, 0);
    sunLight.position.set(0, 0, 0);
    scene.add(sunLight);
    const fillLight = new THREE.DirectionalLight(0xaabbdd, 0.18);
    fillLight.position.set(-120, 60, -90);
    scene.add(fillLight);
    const fill2 = new THREE.DirectionalLight(0x6688aa, 0.1);
    fill2.position.set(80, 40, 100);
    scene.add(fill2);

    // ========== STARS + SHOOTING STARS ==========
    const starsGeo = new THREE.BufferGeometry();
    const starPos = [];
    for (let i = 0; i < 2200; i++) {
      starPos.push((Math.random() - 0.5) * 2200, (Math.random() - 0.5) * 1400, (Math.random() - 0.5) * 2200);
    }
    starsGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
    const oldStars = [new THREE.Points(starsGeo, new THREE.PointsMaterial({ color: 0xe8eefc, size: 0.42, transparent: true, opacity: 0.85, depthWrite: false }))];
    const nearStarsGeo = new THREE.BufferGeometry();
    const nearPos = [];
    for (let i = 0; i < 280; i++) {
      nearPos.push((Math.random() - 0.5) * 1800, (Math.random() - 0.5) * 1100, (Math.random() - 0.5) * 1800);
    }
    nearStarsGeo.setAttribute('position', new THREE.Float32BufferAttribute(nearPos, 3));
    oldStars.push(new THREE.Points(nearStarsGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 1.05, transparent: true, opacity: 0.95, depthWrite: false })));
    oldStars.forEach((p) => scene.add(p));

    // Shooting stars + rare space phenomena
    const meteors = [];
    const METEOR_CAP = 8;
    let nextShowerAt = performance.now() + (45000 + Math.random() * 45000);
    let showerUntil = 0;
    const farFlares = [];
    let nextFlareAt = performance.now() + (80000 + Math.random() * 120000);
    let auroraPulse = 0;
    let auroraLight = null;
    try {
      auroraLight = new THREE.PointLight(0x66ffaa, 0, 90, 2);
      auroraLight.position.set(0, 0, 0);
      scene.add(auroraLight);
    } catch (e) { auroraLight = null; }

    function spawnMeteor(opts) {
      opts = opts || {};
      if (meteors.length >= METEOR_CAP && !opts.force) return;
      const geo = new THREE.BufferGeometry();
      const positions = new Float32Array(6);
      const start = new THREE.Vector3(
        (Math.random() - 0.5) * 480,
        60 + Math.random() * 160,
        (Math.random() - 0.5) * 480
      );
      const dir = new THREE.Vector3((Math.random() - 0.5) * 2.2, -0.85 - Math.random() * 1.1, (Math.random() - 0.5) * 2.2).normalize();
      const len = (opts.shower ? 10 : 14) + Math.random() * (opts.shower ? 22 : 28);
      positions[0] = start.x; positions[1] = start.y; positions[2] = start.z;
      positions[3] = start.x - dir.x * len; positions[4] = start.y - dir.y * len; positions[5] = start.z - dir.z * len;
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const bright = 0.55 + Math.random() * 0.45;
      const col = opts.shower
        ? (Math.random() < 0.35 ? 0xffe0a8 : 0xc8e4ff)
        : (Math.random() < 0.2 ? 0xfff0d0 : 0xaaccff);
      const mat = new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: bright });
      const line = new THREE.Line(geo, mat);
      line.userData = {
        life: 0,
        maxLife: (opts.shower ? 0.45 : 0.55) + Math.random() * 0.55,
        dir,
        speed: (opts.shower ? 110 : 70) + Math.random() * (opts.shower ? 100 : 90),
        bright0: bright,
      };
      scene.add(line);
      meteors.push(line);
    }
    function spawnMeteorShower() {
      showerUntil = performance.now() + 2000;
      const n = 8 + Math.floor(Math.random() * 5);
      for (let i = 0; i < n; i++) {
        setTimeout(() => spawnMeteor({ shower: true, force: true }), i * (180 + Math.random() * 120));
      }
      nextShowerAt = performance.now() + (45000 + Math.random() * 45000);
    }
    function spawnFarFlare() {
      const pos = new THREE.Vector3(
        (Math.random() - 0.5) * 900,
        (Math.random() - 0.5) * 200,
        (Math.random() - 0.5) * 900
      );
      if (pos.length() < 280) pos.setLength(280 + Math.random() * 200);
      const mat = new THREE.SpriteMaterial({
        color: Math.random() < 0.4 ? 0xffcc88 : 0xffffff,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const spr = new THREE.Sprite(mat);
      spr.position.copy(pos);
      const s = 8 + Math.random() * 18;
      spr.scale.set(s, s, 1);
      spr.userData = { life: 0, maxLife: 0.35 + Math.random() * 0.45, s0: s };
      scene.add(spr);
      farFlares.push(spr);
      nextFlareAt = performance.now() + (90000 + Math.random() * 150000);
    }
    meteorTimer = setInterval(() => {
      const now = performance.now();
      if (now > nextShowerAt) spawnMeteorShower();
      if (now > nextFlareAt && farFlares.length < 2) spawnFarFlare();
      const intervalBusy = meteors.length >= METEOR_CAP;
      if (!intervalBusy && Math.random() < 0.55) spawnMeteor();
    }, 1800);

    // ========== SOLAR SYSTEM ==========
    // Orbital spacing: AU^exp with exp 0.52→1.0 via Universe scale slider.
    // At max (exp≈1 / t≥0.98) spacing is near-true AU (AU0 units). Planet radii
    // stay compressed (planetR) so bodies remain visible — sizes still exaggerated.
    const AU0 = 84; // scene units per AU at true/linear scale
    const AU_EXP_MIN = 0.52;
    const AU_EXP_MAX = 1.0; // Phase 3: slider can reach true power = linear
    let scaleExponent = AU_EXP_MIN;
    let universeScaleT = typeof globalThis.__dogelonUniverseScaleT === 'number'
      ? globalThis.__dogelonUniverseScaleT : 0;
    function auOrbit(au) {
      const a = Math.max(au, 0.05);
      // Near slider max: pure linear so 1 AU ≈ AU0 (same as exp 1.0)
      if (universeScaleT >= 0.98) return AU0 * a;
      return AU0 * Math.pow(a, scaleExponent);
    }
    function planetR(earths) { return 4.65 * Math.pow(Math.max(earths, 0.05), 0.44); }
    function kepler(au) { return 0.32 / Math.sqrt(Math.max(au, 0.05)); }
    function deg(d) { return (d * Math.PI) / 180; }
    function moonDist(parentR, parentRadii) {
      return parentR * 1.15 + parentRadii * 0.42;
    }

    // ========== PHASE 2: REAL CLOCK / KEPLER EPHEMERIS ==========
    // Approximate J2000 elements (NASA SSD-style). Not VSOP87 / SPICE.
    // Distances go through auOrbit (compressed→near-true via scale slider).
    const SIM_DAYS_PER_REAL_SECOND = 1.0; // soft: sky drifts ~1 day/sec for readability
    const JD_J2000 = 2451545.0;

    function julianDay(date) {
      return date.getTime() / 86400000 + 2440587.5;
    }

    function solveKepler(M, e) {
      // M, E in radians; Newton–Raphson
      let E = e < 0.8 ? M : Math.PI;
      for (let i = 0; i < 14; i++) {
        const dE = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
        E -= dE;
        if (Math.abs(dE) < 1e-10) break;
      }
      return E;
    }

    function wrap360(x) {
      x = x % 360;
      if (x < 0) x += 360;
      return x;
    }

    /**
     * el: { a, e, i_deg, node_deg (Ω), peri_deg (ω),
     *       L0_deg + Ldot_deg_cy  OR  M0_deg + n_deg (deg/day) }
     * Returns {x,y,z} in AU with Y = ecliptic Z (Three.js up / out-of-plane).
     */
    function heliocentricEcliptic(el, jd) {
      const T = (jd - JD_J2000) / 36525;
      const d = jd - JD_J2000;
      const a = el.a;
      const e = el.e;
      const i = (el.i_deg || 0) * Math.PI / 180;
      let Om = el.node_deg || 0;
      let w = el.peri_deg || 0;
      let Mdeg;
      if (el.L0_deg != null) {
        const L = wrap360(el.L0_deg + (el.Ldot_deg_cy || 0) * T);
        const wbar = (el.wbar_deg != null)
          ? el.wbar_deg + (el.wbardot_deg_cy || 0) * T
          : (Om + w);
        Om = Om + (el.nodedot_deg_cy || 0) * T;
        w = wbar - Om;
        Mdeg = wrap360(L - wbar);
      } else {
        const n = el.n_deg != null ? el.n_deg : (0.9856076686 / Math.pow(Math.max(a, 0.05), 1.5));
        Mdeg = wrap360((el.M0_deg || 0) + n * d);
        Om = Om + (el.nodedot_deg_cy || 0) * T;
        w = w + (el.peridot_deg_cy || 0) * T;
      }
      const M = Mdeg * Math.PI / 180;
      const E = solveKepler(M, e);
      const cosE = Math.cos(E);
      const sinE = Math.sin(E);
      const xv = a * (cosE - e);
      const yv = a * Math.sqrt(Math.max(0, 1 - e * e)) * sinE;
      const r = Math.hypot(xv, yv);
      const v = Math.atan2(yv, xv);
      const OmR = Om * Math.PI / 180;
      const wR = w * Math.PI / 180;
      const u = v + wR;
      const cosOm = Math.cos(OmR);
      const sinOm = Math.sin(OmR);
      const cosu = Math.cos(u);
      const sinu = Math.sin(u);
      const cosi = Math.cos(i);
      const sini = Math.sin(i);
      // Classic ecliptic: x_ecl, y_ecl, z_ecl — remap z→scene Y
      const x_ecl = r * (cosOm * cosu - sinOm * sinu * cosi);
      const y_ecl = r * (sinOm * cosu + cosOm * sinu * cosi);
      const z_ecl = r * (sinu * sini);
      return { x: x_ecl, y: z_ecl, z: y_ecl, r, v, M: Mdeg };
    }

    function sceneFromAu(x, y, z) {
      const r = Math.hypot(x, y, z);
      if (!(r > 1e-9)) return new THREE.Vector3(0, 0, 0);
      const R = auOrbit(r);
      return new THREE.Vector3((x / r) * R, (y / r) * R, (z / r) * R);
    }

    function simJulianDay(nowMs) {
      // Live browser clock + soft sim drift from page load
      if (simJulianDay._t0 == null) {
        simJulianDay._t0 = nowMs;
        simJulianDay._jd0 = julianDay(new Date(nowMs));
      }
      const elapsedSec = (nowMs - simJulianDay._t0) / 1000;
      return simJulianDay._jd0 + (elapsedSec * SIM_DAYS_PER_REAL_SECOND) / 1;
    }

    // Major planets — NASA approximate elements @ J2000 (L / ϖ form)
    const EL_MERCURY = { a: 0.38709927, e: 0.20563593, i_deg: 7.00497902, node_deg: 48.33076593, peri_deg: 29.12703035, L0_deg: 252.25032350, Ldot_deg_cy: 149472.67411175, wbar_deg: 77.45779628 };
    const EL_VENUS   = { a: 0.72333566, e: 0.00677672, i_deg: 3.39467605, node_deg: 76.67984255, peri_deg: 54.92262463, L0_deg: 181.97909950, Ldot_deg_cy: 58517.81538729, wbar_deg: 131.60246718 };
    const EL_EARTH   = { a: 1.00000261, e: 0.01671123, i_deg: -0.00001531, node_deg: 0.0, peri_deg: 102.93768193, L0_deg: 100.46457166, Ldot_deg_cy: 35999.37244981, wbar_deg: 102.93768193 };
    const EL_MARS    = { a: 1.52371034, e: 0.09339410, i_deg: 1.84969142, node_deg: 49.55953891, peri_deg: -73.50316850, L0_deg: -4.55343205, Ldot_deg_cy: 19140.30268499, wbar_deg: -23.94362959 };
    const EL_JUPITER = { a: 5.20288700, e: 0.04838624, i_deg: 1.30439695, node_deg: 100.47390909, peri_deg: -85.74542926, L0_deg: 34.39644051, Ldot_deg_cy: 3034.74612775, wbar_deg: 14.72847983 };
    const EL_SATURN  = { a: 9.53667594, e: 0.05386179, i_deg: 2.48599187, node_deg: 113.66242448, peri_deg: -21.06354617, L0_deg: 49.95424423, Ldot_deg_cy: 1222.49362201, wbar_deg: 92.59887831 };
    const EL_URANUS  = { a: 19.18916464, e: 0.04725744, i_deg: 0.77263783, node_deg: 74.01692503, peri_deg: 96.93735127, L0_deg: 313.23810451, Ldot_deg_cy: 428.48202785, wbar_deg: 170.95427630 };
    const EL_NEPTUNE = { a: 30.06992276, e: 0.00859048, i_deg: 1.77004347, node_deg: 131.78422574, peri_deg: -86.81946347, L0_deg: -55.12002969, Ldot_deg_cy: 218.45945325, wbar_deg: 44.96476227 };
    // Dwarf / TNO — coarser fixed elements (M0 @ J2000 + n)
    const EL_PLUTO   = { a: 39.48211675, e: 0.24882730, i_deg: 17.14001206, node_deg: 110.30393684, peri_deg: 113.76349, M0_deg: 14.86205, n_deg: 0.003964 };
    const EL_HAUMEA  = { a: 43.13, e: 0.19126, i_deg: 28.213, node_deg: 121.90, peri_deg: 239.51, M0_deg: 205.7, n_deg: 0.00348 };
    const EL_MAKEMAKE= { a: 45.791, e: 0.15874, i_deg: 28.983, node_deg: 79.41, peri_deg: 296.53, M0_deg: 165.0, n_deg: 0.00318 };
    const EL_ERIS    = { a: 67.864, e: 0.43607, i_deg: 44.040, node_deg: 35.95, peri_deg: 151.64, M0_deg: 204.16, n_deg: 0.00177 };
    const EL_QUAOAR  = { a: 43.690, e: 0.03875, i_deg: 7.989, node_deg: 188.83, peri_deg: 147.48, M0_deg: 280.0, n_deg: 0.00342 };
    const EL_GONGGONG= { a: 67.485, e: 0.49945, i_deg: 30.737, node_deg: 336.86, peri_deg: 207.04, M0_deg: 100.0, n_deg: 0.00178 };
    const EL_SEDNA   = { a: 506.0, e: 0.8496, i_deg: 11.9307, node_deg: 144.26, peri_deg: 311.29, M0_deg: 358.0, n_deg: 0.000086 };


    // Fireball Sun (true 109× Earth — compressed so inner planets remain visible)
    const SUN_R = 22;
    const sunGroup = new THREE.Group();
    // Bright core
    const sunCore = new THREE.Mesh(
      new THREE.SphereGeometry(SUN_R, 48, 48),
      new THREE.MeshBasicMaterial({ color: 0xfff8e0 })
    );
    sunGroup.add(sunCore);
    // Inner fire
    const sunInner = new THREE.Mesh(
      new THREE.SphereGeometry(SUN_R * 1.12, 32, 32),
      new THREE.MeshBasicMaterial({ color: 0xffcc33, transparent: true, opacity: 0.85 })
    );
    sunGroup.add(sunInner);
    // Mid orange
    const sunMid = new THREE.Mesh(
      new THREE.SphereGeometry(SUN_R * 1.24, 32, 32),
      new THREE.MeshBasicMaterial({ color: 0xff7700, transparent: true, opacity: 0.6 })
    );
    sunGroup.add(sunMid);
    // Outer red
    const sunOuter = new THREE.Mesh(
      new THREE.SphereGeometry(SUN_R * 1.4, 28, 28),
      new THREE.MeshBasicMaterial({ color: 0xff3300, transparent: true, opacity: 0.35 })
    );
    sunGroup.add(sunOuter);
    // Soft corona glow
    const sunGlow = new THREE.Mesh(
      new THREE.SphereGeometry(SUN_R * 1.85, 24, 24),
      new THREE.MeshBasicMaterial({ color: 0xff5500, transparent: true, opacity: 0.18 })
    );
    sunGroup.add(sunGlow);
    // Outer haze
    const sunHaze = new THREE.Mesh(
      new THREE.SphereGeometry(SUN_R * 2.35, 20, 20),
      new THREE.MeshBasicMaterial({ color: 0xff4400, transparent: true, opacity: 0.07 })
    );
    sunGroup.add(sunHaze);
    sunGroup.userData.info = {
      name: 'Sun',
      blurb: 'Our star — a G2V yellow dwarf holding 99.8% of the solar system’s mass.',
      more: 'About 1.4 million km across; core temperatures near 15 million °C power the light we see.',
      link: { url: 'https://science.nasa.gov/sun/', label: 'NASA: Sun' },
    };
    scene.add(sunGroup);


    // ========== PROCEDURAL TEXTURES ==========
    function mulberry32(a) {
      return function () {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }

    function makeCanvasTexture(drawFn, size = 512) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext('2d');
      drawFn(ctx, size);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.needsUpdate = true;
      return tex;
    }

    function blob(ctx, x, y, rx, ry, rot, color) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    function speckles(ctx, s, rnd, n, color, rmin, rmax) {
      ctx.fillStyle = color;
      for (let i = 0; i < n; i++) {
        ctx.globalAlpha = 0.12 + rnd() * 0.45;
        ctx.beginPath();
        ctx.ellipse(rnd() * s, rnd() * s, rmin + rnd() * rmax, rmin * 0.4 + rnd() * rmax, rnd() * 6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    function crater(ctx, x, y, r, rim, floor) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = rim;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x - r * 0.12, y - r * 0.1, r * 0.72, 0, Math.PI * 2);
      ctx.fillStyle = floor;
      ctx.fill();
    }

    function wavyBands(ctx, s, palette, rnd, storm) {
      const img = ctx.createImageData(s, s);
      const d = img.data;
      const n = palette.length;
      for (let y = 0; y < s; y++) {
        const yN = y / s;
        const warp = Math.sin(yN * 22) * 0.02 + Math.sin(yN * 7) * 0.03;
        for (let x = 0; x < s; x++) {
          const swirl = Math.sin((x / s) * Math.PI * 8 + yN * 10) * 0.012;
          let t = yN + warp + swirl;
          t = t - Math.floor(t);
          const idx = t * (n - 1);
          const i0 = Math.min(n - 2, Math.max(0, Math.floor(idx)));
          const f = idx - i0;
          const c0 = palette[i0];
          const c1 = palette[i0 + 1];
          const p = (y * s + x) * 4;
          const nse = ((x * 17 + y * 31) % 9) - 4;
          d[p] = Math.max(0, Math.min(255, c0[0] * (1 - f) + c1[0] * f + nse));
          d[p + 1] = Math.max(0, Math.min(255, c0[1] * (1 - f) + c1[1] * f + nse));
          d[p + 2] = Math.max(0, Math.min(255, c0[2] * (1 - f) + c1[2] * f + nse * 0.7));
          d[p + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      if (storm) {
        blob(ctx, storm.x, storm.y, storm.rx, storm.ry, 0.25, storm.color);
        blob(ctx, storm.x + 6, storm.y - 4, storm.rx * 0.55, storm.ry * 0.55, 0.2, storm.inner);
      }
    }

    const earthTex = makeCanvasTexture((ctx, s) => {
      const rnd = mulberry32(42);
      const g = ctx.createLinearGradient(0, 0, 0, s);
      g.addColorStop(0, '#9ec5ea');
      g.addColorStop(0.12, '#1a4a8c');
      g.addColorStop(0.5, '#0d3a7a');
      g.addColorStop(0.88, '#1a4a8c');
      g.addColorStop(1, '#cfe4f4');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
      speckles(ctx, s, rnd, 80, 'rgba(20,80,160,0.35)', 8, 40);

      const land = '#3d8a45';
      const landD = '#2a6230';
      const desert = '#c2a46a';
      function wrapLand(fn) {
        fn(0); fn(-s); fn(s);
      }
      wrapLand((ox) => {
        blob(ctx, ox + s * 0.22, s * 0.32, s * 0.16, s * 0.12, -0.3, land);
        blob(ctx, ox + s * 0.18, s * 0.28, s * 0.08, s * 0.07, 0.4, landD);
        blob(ctx, ox + s * 0.26, s * 0.58, s * 0.07, s * 0.16, 0.35, land);
        blob(ctx, ox + s * 0.28, s * 0.66, s * 0.05, s * 0.09, 0.2, landD);
        blob(ctx, ox + s * 0.50, s * 0.48, s * 0.08, s * 0.16, 0.15, land);
        blob(ctx, ox + s * 0.53, s * 0.38, s * 0.06, s * 0.08, 0, desert);
        blob(ctx, ox + s * 0.52, s * 0.28, s * 0.07, s * 0.05, 0.1, land);
        blob(ctx, ox + s * 0.68, s * 0.32, s * 0.18, s * 0.11, 0.2, land);
        blob(ctx, ox + s * 0.74, s * 0.28, s * 0.12, s * 0.08, -0.2, landD);
        blob(ctx, ox + s * 0.62, s * 0.42, s * 0.09, s * 0.06, 0, desert);
        blob(ctx, ox + s * 0.82, s * 0.62, s * 0.06, s * 0.04, 0.3, land);
        blob(ctx, ox + s * 0.36, s * 0.14, s * 0.05, s * 0.035, 0, '#e8eef4');
      });
      ctx.fillStyle = '#eef4fa';
      ctx.fillRect(0, 0, s, s * 0.07);
      ctx.fillRect(0, s * 0.93, s, s * 0.07);
      speckles(ctx, s, rnd, 40, 'rgba(255,255,255,0.18)', 6, 22);
    }, 512);

    const earthCloudTex = makeCanvasTexture((ctx, s) => {
      const rnd = mulberry32(99);
      ctx.clearRect(0, 0, s, s);
      for (let i = 0; i < 90; i++) {
        ctx.fillStyle = `rgba(255,255,255,${0.08 + rnd() * 0.28})`;
        blob(ctx, rnd() * s, rnd() * s, 18 + rnd() * 55, 6 + rnd() * 16, rnd() * 1.2, ctx.fillStyle);
      }
    }, 512);

    const earthBump = makeCanvasTexture((ctx, s) => {
      const rnd = mulberry32(7);
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, s, s);
      speckles(ctx, s, rnd, 120, '#bbbbbb', 4, 18);
      speckles(ctx, s, rnd, 80, '#555555', 3, 14);
    }, 256);

    const marsTex = makeCanvasTexture((ctx, s) => {
      const rnd = mulberry32(21);
      const g = ctx.createLinearGradient(0, 0, 0, s);
      g.addColorStop(0, '#f0e6dc');
      g.addColorStop(0.08, '#c45a32');
      g.addColorStop(0.45, '#b14324');
      g.addColorStop(0.7, '#9a3820');
      g.addColorStop(0.92, '#c45a32');
      g.addColorStop(1, '#efe4d8');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
      speckles(ctx, s, rnd, 70, '#7a2a14', 10, 50);
      speckles(ctx, s, rnd, 50, '#d47848', 8, 36);
      ctx.strokeStyle = 'rgba(70,20,10,0.55)';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(s * 0.15, s * 0.48);
      ctx.bezierCurveTo(s * 0.4, s * 0.52, s * 0.6, s * 0.44, s * 0.88, s * 0.5);
      ctx.stroke();
      blob(ctx, s * 0.28, s * 0.38, 18, 16, 0, '#d8895c');
      ctx.fillStyle = '#f4ece4';
      ctx.fillRect(0, 0, s, s * 0.055);
      ctx.fillRect(0, s * 0.945, s, s * 0.055);
    }, 512);

    const jupiterTex = makeCanvasTexture((ctx, s) => {
      wavyBands(ctx, s, [
        [232, 196, 148], [210, 164, 108], [240, 214, 170],
        [188, 132, 82], [226, 184, 132], [168, 118, 72], [244, 220, 180],
      ], mulberry32(3), { x: s * 0.68, y: s * 0.58, rx: 48, ry: 26, color: '#c45c40', inner: '#e09070' });
    }, 512);

    const saturnTex = makeCanvasTexture((ctx, s) => {
      wavyBands(ctx, s, [
        [240, 216, 160], [228, 196, 128], [248, 228, 176],
        [214, 180, 110], [236, 208, 150],
      ], mulberry32(5), null);
    }, 384);

    const saturnRingTex = (() => {
      const size = 512;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext('2d');
      const cx = size / 2;
      const img = ctx.createImageData(size, size);
      const d = img.data;
      const inner = 0.54;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const dx = (x + 0.5) / size - 0.5;
          const dy = (y + 0.5) / size - 0.5;
          const r = Math.sqrt(dx * dx + dy * dy) * 2;
          const p = (y * size + x) * 4;
          let a = 0;
          let cr = 216, cg = 196, cb = 150;
          if (r >= inner && r <= 1.0) {
            const t = (r - inner) / (1 - inner);
            if (t < 0.12) { a = 90; cr = 196; cg = 168; cb = 120; }
            else if (t < 0.18) { a = 12; }
            else if (t < 0.48) { a = 210; cr = 232; cg = 212; cb = 168; }
            else if (t < 0.56) { a = 8; }
            else if (t < 0.82) { a = 180; cr = 208; cg = 184; cb = 136; }
            else if (t < 0.9) { a = 70; cr = 188; cg = 164; cb = 118; }
            else { a = 40; cr = 200; cg = 178; cb = 130; }
            const grain = ((x * 13 + y * 29) % 7) - 3;
            cr = Math.max(0, Math.min(255, cr + grain));
            cg = Math.max(0, Math.min(255, cg + grain));
            cb = Math.max(0, Math.min(255, cb + grain));
          }
          d[p] = cr; d[p + 1] = cg; d[p + 2] = cb; d[p + 3] = a;
        }
      }
      ctx.putImageData(img, 0, 0);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      return tex;
    })();

    const mercuryTex = makeCanvasTexture((ctx, s) => {
      const rnd = mulberry32(11);
      ctx.fillStyle = '#9a9488';
      ctx.fillRect(0, 0, s, s);
      speckles(ctx, s, rnd, 60, '#6e6a62', 6, 28);
      for (let i = 0; i < 40; i++) {
        crater(ctx, rnd() * s, rnd() * s, 4 + rnd() * 16, '#b0aaa0', '#6a6660');
      }
    }, 384);

    const venusTex = makeCanvasTexture((ctx, s) => {
      const rnd = mulberry32(13);
      const g = ctx.createLinearGradient(0, 0, s, s);
      g.addColorStop(0, '#f3d9a4');
      g.addColorStop(0.4, '#e8c070');
      g.addColorStop(1, '#d4a24c');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 50; i++) {
        ctx.strokeStyle = `rgba(255,240,200,${0.08 + rnd() * 0.18})`;
        ctx.lineWidth = 8 + rnd() * 18;
        ctx.beginPath();
        const y = rnd() * s;
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(s * 0.3, y + (rnd() - 0.5) * 40, s * 0.7, y + (rnd() - 0.5) * 40, s, y + (rnd() - 0.5) * 20);
        ctx.stroke();
      }
    }, 384);

    const uranusTex = makeCanvasTexture((ctx, s) => {
      wavyBands(ctx, s, [
        [168, 220, 214], [150, 206, 200], [186, 230, 222], [130, 190, 186],
      ], mulberry32(17), null);
    }, 256);

    const neptuneTex = makeCanvasTexture((ctx, s) => {
      wavyBands(ctx, s, [
        [48, 90, 190], [36, 70, 168], [70, 120, 210], [28, 58, 150], [58, 104, 200],
      ], mulberry32(19), { x: s * 0.38, y: s * 0.55, rx: 28, ry: 16, color: '#1a2a70', inner: '#2a48a0' });
    }, 384);

    function makeGlobeTexture(drawFn, size = 256) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext('2d');
      drawFn(ctx, size);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.needsUpdate = true;
      return tex;
    }

    const moonTex = makeGlobeTexture((ctx, s) => {
      const rnd = mulberry32(31);
      const g = ctx.createLinearGradient(0, 0, 0, s);
      g.addColorStop(0, '#b8b6b0');
      g.addColorStop(0.5, '#cfcbc4');
      g.addColorStop(1, '#b4b0a8');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
      function maria(x, y, rx, ry, col) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, 0.2, 0, Math.PI * 2);
        ctx.fill();
      }
      maria(s * 0.32, s * 0.42, 38, 22, '#8f8b84');
      maria(s * 0.58, s * 0.38, 28, 18, '#9a958c');
      maria(s * 0.45, s * 0.62, 22, 14, '#8a8680');
      maria(s * 0.78, s * 0.5, 18, 12, '#96928a');
      for (let i = 0; i < 70; i++) {
        const x = rnd() * s;
        const y = rnd() * s;
        const r = 2 + rnd() * 14;
        crater(ctx, x, y, r, '#ddd9d2', '#7a7670');
        if (x < r) crater(ctx, x + s, y, r, '#ddd9d2', '#7a7670');
        if (x > s - r) crater(ctx, x - s, y, r, '#ddd9d2', '#7a7670');
      }
    }, 384);

    const phobosTex = makeGlobeTexture((ctx, s) => {
      const rnd = mulberry32(44);
      ctx.fillStyle = '#8a6a52';
      ctx.fillRect(0, 0, s, s);
      speckles(ctx, s, rnd, 40, '#6e5240', 6, 22);
      for (let i = 0; i < 40; i++) crater(ctx, rnd() * s, rnd() * s, 4 + rnd() * 16, '#a88870', '#5a4030');
      ctx.fillStyle = 'rgba(40,28,20,0.35)';
      ctx.fillRect(0, s * 0.4, s, 10);
    }, 192);

    const deimosTex = makeGlobeTexture((ctx, s) => {
      const rnd = mulberry32(51);
      ctx.fillStyle = '#9a8874';
      ctx.fillRect(0, 0, s, s);
      speckles(ctx, s, rnd, 30, '#7a6a58', 5, 16);
      for (let i = 0; i < 22; i++) crater(ctx, rnd() * s, rnd() * s, 3 + rnd() * 10, '#c4b49c', '#6a5a48');
    }, 160);

    const ioTex = makeGlobeTexture((ctx, s) => {
      const rnd = mulberry32(61);
      ctx.fillStyle = '#e0c040';
      ctx.fillRect(0, 0, s, s);
      speckles(ctx, s, rnd, 55, '#c87820', 8, 28);
      speckles(ctx, s, rnd, 40, '#fff2a0', 4, 14);
      blob(ctx, s * 0.4, s * 0.45, 40, 28, 0.35, '#d44c18');
      blob(ctx, s * 0.7, s * 0.6, 24, 18, 0.3, '#f0e070');
    }, 192);

    const europaTex = makeGlobeTexture((ctx, s) => {
      const rnd = mulberry32(71);
      ctx.fillStyle = '#e8eef4';
      ctx.fillRect(0, 0, s, s);
      speckles(ctx, s, rnd, 25, '#d0c8b8', 6, 18);
      ctx.strokeStyle = 'rgba(120,90,60,0.45)';
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 28; i++) {
        ctx.beginPath();
        ctx.moveTo(rnd() * s, rnd() * s);
        ctx.quadraticCurveTo(rnd() * s, rnd() * s, rnd() * s, rnd() * s);
        ctx.stroke();
      }
    }, 192);

    // ========== PLANET FACTORY ==========
    function makePlanet(radius, texture, orbitRadius, speed, extras = {}) {
      const group = new THREE.Group();
      const tiltG = new THREE.Group();
      tiltG.rotation.z = extras.tilt || 0;
      const segs = extras.segs || 32;
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(radius, segs, segs),
        new THREE.MeshStandardMaterial({
          map: texture,
          bumpMap: extras.bump || null,
          bumpScale: extras.bumpScale ?? 0,
          roughness: extras.roughness ?? 0.62,
          metalness: extras.metalness ?? 0.04,
          emissive: extras.emissive || 0x111111,
          emissiveIntensity: extras.emissiveIntensity ?? 0.07,
        })
      );
      if (extras.squash) mesh.scale.set(extras.squash[0], extras.squash[1], extras.squash[2]);
      tiltG.add(mesh);

      let cloudsMesh = null;
      if (extras.clouds) {
        cloudsMesh = new THREE.Mesh(
          new THREE.SphereGeometry(radius * 1.025, 32, 32),
          new THREE.MeshStandardMaterial({
            map: extras.cloudMap || null,
            color: 0xffffff,
            transparent: true,
            opacity: extras.cloudMap ? 0.85 : 0.28,
            roughness: 1,
            depthWrite: false,
          })
        );
        tiltG.add(cloudsMesh);
      }
      if (extras.rings) {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(radius * (extras.ringInner || 1.4), radius * (extras.ringOuter || 2.55), 80),
          new THREE.MeshBasicMaterial({
            map: extras.ringMap || null,
            color: extras.ringMap ? 0xffffff : (extras.ringColor || 0xd4c090),
            side: THREE.DoubleSide,
            transparent: true,
            opacity: extras.ringOpacity ?? 0.9,
            alphaTest: extras.ringMap ? 0.04 : 0,
          })
        );
        ring.rotation.x = Math.PI / 2.22;
        if (extras.ringInfo) ring.userData.info = extras.ringInfo;
        tiltG.add(ring);
      }
      if (extras.atmos) {
        const atmos = new THREE.Mesh(
          new THREE.SphereGeometry(radius * 1.06, 64, 48),
          rim(extras.atmos)
        );
        tiltG.add(atmos);
      }
      group.add(tiltG);
      group.userData = {
        orbitRadius,
        speed,
        angle: extras.angle ?? Math.random() * Math.PI * 2,
        mesh,
        clouds: cloudsMesh,
        tiltG,
        radius,
        spin: extras.spin ?? 0.35,
        inc: extras.inc || 0,
        au: extras.au,
      };
      scene.add(group);
      return group;
    }

    const mercury = makePlanet(planetR(0.383), mercuryTex, auOrbit(0.387), kepler(0.387), {
      au: 0.387,
      roughness: 0.9, bump: mercuryTex, bumpScale: 0.35, segs: 24, tilt: deg(0.03), spin: 0.04, inc: deg(7.0),
    });
    const venus = makePlanet(planetR(0.949), venusTex, auOrbit(0.723), kepler(0.723), {
      au: 0.723,
      atmos: 0xffcc88, roughness: 0.45, segs: 32, tilt: deg(177.4), spin: -0.015, inc: deg(3.4),
    });
    const earth = makePlanet(planetR(1), earthTex, auOrbit(1), kepler(1), {
      au: 1,
      clouds: true, cloudMap: earthCloudTex, atmos: 0x4488ff,
      bump: earthBump, bumpScale: 0.18, roughness: 0.55, segs: 40,
      tilt: deg(23.4), spin: 0.55, inc: 0, angle: 0.4,
    });
    const mars = makePlanet(planetR(0.532), marsTex, auOrbit(1.524), kepler(1.524), {
      au: 1.524,
      atmos: 0xaa4422, bump: marsTex, bumpScale: 0.22, roughness: 0.75, segs: 32,
      tilt: deg(25.2), spin: 0.52, inc: deg(1.85), angle: 1.15,
    });
    const jupiter = makePlanet(planetR(11.21), jupiterTex, auOrbit(5.203), kepler(5.203), {
      au: 5.203,
      roughness: 0.55, segs: 40, tilt: deg(3.1), spin: 1.35, inc: deg(1.3),
      rings: true, ringColor: 0xc8b898, ringOpacity: 0.14,
      ringInner: 1.35, ringOuter: 1.75,
      ringInfo: { name: "Jupiter rings", blurb: "Faint dusty rings · Discovered by Voyager 1 · Much thinner than Saturn’s" },
    });
    const saturn = makePlanet(planetR(9.45), saturnTex, auOrbit(9.537), kepler(9.537), {
      au: 9.537,
      rings: true, ringMap: saturnRingTex, roughness: 0.55, segs: 36,
      tilt: deg(26.7), spin: 1.25, inc: deg(2.5), ringInner: 1.2, ringOuter: 2.35,
    });
    const uranus = makePlanet(planetR(4.01), uranusTex, auOrbit(19.191), kepler(19.191), {
      au: 19.191,
      atmos: 0xa8e6de, roughness: 0.5, rings: true, ringColor: 0xc5e4e0, ringOpacity: 0.28,
      ringInner: 1.25, ringOuter: 1.85, tilt: deg(97.8), spin: -0.4, inc: deg(0.77),
      ringInfo: { name: 'Uranus rings', blurb: 'Thin dark rings · Discovered 1977 · Sit on the tipped equator' },
    });
    const neptune = makePlanet(planetR(3.88), neptuneTex, auOrbit(30.07), kepler(30.07), {
      au: 30.07,
      atmos: 0x3366cc, roughness: 0.5, rings: true, ringColor: 0x6a88cc, ringOpacity: 0.16,
      ringInner: 1.2, ringOuter: 1.65, tilt: deg(28.3), spin: 0.7, inc: deg(1.77),
      ringInfo: { name: 'Neptune rings', blurb: 'Faint dusty rings · Clumpy arcs' },
    });

    mercury.userData.info = {
      name: 'Mercury',
      blurb: 'Closest planet to the Sun — a cratered world with an 88-day year.',
      more: 'Barely any atmosphere; dayside can hit ~430°C while nights plunge far below freezing.',
      link: { url: 'https://science.nasa.gov/mercury/', label: 'NASA: Mercury' },
    };
    venus.userData.info = {
      name: 'Venus',
      blurb: 'Earth’s size-twin wrapped in a crushing CO₂ greenhouse.',
      more: 'Hottest planet; it spins backwards and a day lasts longer than its year.',
      link: { url: 'https://science.nasa.gov/venus/', label: 'NASA: Venus' },
    };
    earth.userData.info = {
      name: 'Earth',
      blurb: 'Home base — buys launch from here → Mars on the live tape.',
      more: '1 AU out, 23.4° tilt, liquid oceans, and the only world we know with life.',
      link: { url: 'https://science.nasa.gov/earth/', label: 'NASA: Earth' },
    };
    mars.userData.info = {
      name: 'Mars',
      blurb: 'Dogelon destination — sells return from here when the tape prints sell.',
      more: '1.52 AU · 24.6-hour day · Olympus Mons and thin CO₂ air await colonists.',
      link: { url: 'https://science.nasa.gov/mars/', label: 'NASA: Mars' },
    };
    jupiter.userData.info = {
      name: 'Jupiter',
      blurb: 'King of the planets — a gas giant ~11× Earth’s width with a 10-hour day.',
      more: 'Home to the Great Red Spot and 95+ moons, including the Galilean four.',
      link: { url: 'https://science.nasa.gov/jupiter/', label: 'NASA: Jupiter' },
    };
    saturn.userData.info = {
      name: 'Saturn',
      blurb: 'The ringed giant — icy debris bands and low enough density to float in water.',
      more: '146 moons known; Titan and Enceladus steal much of the science spotlight.',
      link: { url: 'https://science.nasa.gov/saturn/', label: 'NASA: Saturn' },
    };
    uranus.userData.info = {
      name: 'Uranus',
      blurb: 'Ice giant tipped on its side — a ~98° axial tilt makes seasons extreme.',
      more: 'Pale cyan methane haze and a faint set of dark rings circle the equator.',
      link: { url: 'https://science.nasa.gov/uranus/', label: 'NASA: Uranus' },
    };
    neptune.userData.info = {
      name: 'Neptune',
      blurb: 'Farthest major planet — deep blue methane and the strongest winds known.',
      more: 'Gusts can top ~2,000 km/h; Triton is its large retrograde moon.',
      link: { url: 'https://science.nasa.gov/neptune/', label: 'NASA: Neptune' },
    };

    // Phase 2: bind Kepler elements (positions driven from Date.now in animate)
    function bindEphemeris(body, el) {
      body.userData.ephemeris = true;
      body.userData.elements = el;
    }
    bindEphemeris(mercury, EL_MERCURY);
    bindEphemeris(venus, EL_VENUS);
    bindEphemeris(earth, EL_EARTH);
    bindEphemeris(mars, EL_MARS);
    bindEphemeris(jupiter, EL_JUPITER);
    bindEphemeris(saturn, EL_SATURN);
    bindEphemeris(uranus, EL_URANUS);
    bindEphemeris(neptune, EL_NEPTUNE);

    const clickablePlanets = [mercury, venus, earth, mars, jupiter, saturn, uranus, neptune];

    // ========== ASTEROID BELT (2.2–3.3 AU, between Mars and Jupiter) ==========
    const asteroidMat = new THREE.MeshStandardMaterial({
      color: 0xd4c4b0, roughness: 0.62, metalness: 0.22,
      emissive: 0x3a3228, emissiveIntensity: 0.35,
      vertexColors: true
    });
    // Phase SS-C: denser belt (~3×) + wider size/color spread; still one InstancedMesh
    const BELT_N = 270;
    const beltInst = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), asteroidMat, BELT_N);
    beltInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    beltInst.userData.info = {
      name: 'Main Asteroid Belt',
      blurb: 'Rocky leftovers between Mars and Jupiter, mostly ~2–3 AU from the Sun.',
      more: 'Ceres, Vesta, Pallas and Psyche are the celebrities of this crowded lane.',
      link: { url: 'https://science.nasa.gov/solar-system/asteroids/', label: 'NASA: Asteroids' },
    };
    if (THREE.Color) beltInst.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(BELT_N * 3), 3);
    const beltDummy = new THREE.Object3D();
    const beltData = [];
    const beltPalette = [
      0xe8dcc8, 0xc9b8a0, 0xb0a090, 0x9a8870, 0xd2b48c, 0x8a7a68,
      0xf0e0c8, 0xa89880, 0x7a6a58, 0xcdb89a, 0x968678, 0xe0d0b8,
      0xb8a890, 0x6e5e50, 0xdcc8b0,
    ];
    for (let i = 0; i < BELT_N; i++) {
      const au = 2.2 + Math.random() * (3.3 - 2.2);
      // Bias a few larger rocks; most stay small grit
      const sizeRoll = Math.random();
      const size = sizeRoll < 0.08
        ? 1.1 + Math.random() * 0.9
        : (sizeRoll < 0.35 ? 0.55 + Math.random() * 0.55 : 0.28 + Math.random() * 0.45);
      beltData.push({
        angle: Math.random() * Math.PI * 2,
        au,
        radius: auOrbit(au),
        y: (Math.random() - 0.5) * 7.5,
        size,
        rx: Math.random() * 6,
        ry: Math.random() * 6,
        spin: 0.2 + Math.random() * 0.55,
        color: beltPalette[(i + Math.floor(Math.random() * beltPalette.length)) % beltPalette.length],
      });
    }
    scene.add(beltInst);
    const _beltCol = new THREE.Color();
    beltData.forEach((d, i) => {
      _beltCol.setHex(d.color);
      beltInst.setColorAt(i, _beltCol);
    });
    if (beltInst.instanceColor) beltInst.instanceColor.needsUpdate = true;

    const dustCount = 560; // Phase SS-C: denser belt grit (~2×)
    const dustPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = auOrbit(2.2) + Math.random() * (auOrbit(3.3) - auOrbit(2.2));
      dustPos[i * 3] = Math.cos(a) * r;
      dustPos[i * 3 + 1] = (Math.random() - 0.5) * 8;
      dustPos[i * 3 + 2] = Math.sin(a) * r;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    const beltDust = new THREE.Points(
      dustGeo,
      new THREE.PointsMaterial({ color: 0xefe6d6, size: 0.55, transparent: true, opacity: 0.7, sizeAttenuation: true })
    );
    scene.add(beltDust);

    const namedBelt = [];
    const namedBeltSpec = [
      {
        name: 'Ceres',
        blurb: 'Largest object in the asteroid belt — a dwarf planet at ~2.77 AU.',
        more: 'NASA’s Dawn orbited here 2015–18 and mapped bright salt deposits.',
        link: { url: 'https://science.nasa.gov/dwarf-planets/ceres/', label: 'NASA: Ceres' },
        size: 2.05, au: 2.767, color: 0xe8e0d4,
      },
      {
        name: 'Vesta',
        blurb: 'Brightest asteroid — differentiated rock with a basaltic crust.',
        more: 'Orbits near 2.36 AU; Dawn also visited before heading to Ceres.',
        link: { url: 'https://science.nasa.gov/solar-system/asteroids/', label: 'NASA: Asteroids' },
        size: 1.45, au: 2.362, color: 0xf0e6d2,
      },
      {
        name: 'Pallas',
        blurb: 'Third-largest asteroid with a steep ~34° orbital tilt.',
        more: 'Shares a similar distance to Ceres but takes a much more inclined path.',
        link: { url: 'https://science.nasa.gov/solar-system/asteroids/', label: 'NASA: Asteroids' },
        size: 1.25, au: 2.772, color: 0xc8b8a4,
      },
      {
        name: 'Psyche',
        blurb: 'Metal-rich asteroid — possible exposed core material.',
        more: 'NASA’s Psyche spacecraft is en route to study it up close.',
        link: { url: 'https://science.nasa.gov/mission/psyche/', label: 'NASA: Psyche' },
        size: 1.15, au: 2.921, color: 0xb8a878,
        metalWorld: true,
      },
    ];
    namedBeltSpec.forEach((spec, i) => {
      const isMetalWorld = !!spec.metalWorld || spec.name === 'Psyche';
      const rock = new THREE.Mesh(
        new THREE.DodecahedronGeometry(spec.size, 0),
        new THREE.MeshStandardMaterial({
          color: spec.color,
          roughness: isMetalWorld ? 0.28 : 0.5,
          metalness: isMetalWorld ? 0.88 : 0.2,
          emissive: spec.color,
          emissiveIntensity: isMetalWorld ? 0.12 : 0.18,
        })
      );
      if (isMetalWorld) {
        // Irregular squash — reads as a metal world, not a generic rock
        rock.scale.set(1.18, 0.82, 1.05);
        rock.rotation.set(0.35, 0.8, 0.15);
      }
      rock.userData = {
        angle: (i / namedBeltSpec.length) * Math.PI * 2 + 0.4,
        au: spec.au,
        radius: auOrbit(spec.au),
        orbitRadius: auOrbit(spec.au),
        y: (i % 2 ? 1.6 : -1.2),
        speed: 0.035 + i * 0.008,
        info: {
          name: spec.name,
          blurb: spec.blurb,
          more: spec.more,
          link: spec.link,
          links: spec.links,
        }
      };
      scene.add(rock);
      namedBelt.push(rock);
    });

    // ========== DISTINCTIVE NON-PLANETARY BODIES (shapes / NEOs / TNOs) ==========
    function makeBilobe(sizeA, sizeB, gap, color, roughness) {
      const g = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({
        color, roughness: roughness != null ? roughness : 0.85, metalness: 0.05,
        emissive: color, emissiveIntensity: 0.16,
      });
      const a = new THREE.Mesh(new THREE.SphereGeometry(sizeA, 10, 8), mat);
      const b = new THREE.Mesh(new THREE.SphereGeometry(sizeB, 10, 8), mat.clone());
      a.position.x = -gap * 0.55;
      b.position.x = gap * 0.55;
      a.scale.set(1.15, 0.62, 0.95);
      b.scale.set(0.9, 0.85, 0.85);
      g.add(a, b);
      return g;
    }
    function pushWeirdOrbit(obj, spec) {
      obj.userData = Object.assign(obj.userData || {}, {
        angle: spec.angle != null ? spec.angle : Math.random() * Math.PI * 2,
        au: spec.au,
        radius: auOrbit(spec.au),
        orbitRadius: auOrbit(spec.au),
        y: spec.y != null ? spec.y : ((Math.random() - 0.5) * 2.4),
        speed: spec.speed != null ? spec.speed : 0.022,
        info: {
          name: spec.name,
          blurb: spec.blurb,
          more: spec.more,
          link: spec.link,
          links: spec.links,
        },
      });
      scene.add(obj);
      namedBelt.push(obj);
      return obj;
    }

    // Hygiea — 4th-largest C-type (roundish dark)
    {
      const hygiea = new THREE.Mesh(
        new THREE.SphereGeometry(1.35, 14, 12),
        new THREE.MeshStandardMaterial({
          color: 0x4a4844, roughness: 0.92, metalness: 0.04,
          emissive: 0x2a2824, emissiveIntensity: 0.2,
        })
      );
      pushWeirdOrbit(hygiea, {
        name: 'Hygiea',
        blurb: '4th-largest asteroid · Dark C-type · ~3.14 AU · Nearly spherical for its size',
        more: 'One of the belt’s carbonaceous giants; shape hints at a past reaccumulation.',
        link: { url: 'https://science.nasa.gov/solar-system/asteroids/', label: 'NASA: Asteroids' },
        au: 3.14, speed: 0.028, angle: 0.9, y: 1.1,
      });
    }

    // Ida — elongated + tiny moon Dactyl
    const ida = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 12, 10),
      new THREE.MeshStandardMaterial({
        color: 0xc4b090, roughness: 0.8, metalness: 0.08,
        emissive: 0x3a3020, emissiveIntensity: 0.18,
      })
    );
    ida.scale.set(2.1, 0.65, 0.8);
    pushWeirdOrbit(ida, {
      name: 'Ida',
      blurb: 'Elongated S-type asteroid · ~2.86 AU · Galileo flyby 1993',
      more: 'First asteroid proven to have a moon (Dactyl).',
      link: { url: 'https://science.nasa.gov/solar-system/asteroids/243-ida/', label: 'NASA: Ida' },
      au: 2.862, speed: 0.032, angle: 2.2, y: -0.8,
    });

    // Eros — elongated NEA
    {
      const eros = new THREE.Mesh(
        new THREE.SphereGeometry(0.85, 12, 10),
        new THREE.MeshStandardMaterial({
          color: 0xb89870, roughness: 0.78, metalness: 0.1,
          emissive: 0x3a2818, emissiveIntensity: 0.18,
        })
      );
      eros.scale.set(2.4, 0.55, 0.75);
      pushWeirdOrbit(eros, {
        name: 'Eros',
        blurb: 'Elongated near-Earth asteroid · NEAR Shoemaker orbited & landed (2000–01)',
        more: 'Potato-shaped S-type; classic NEA science target.',
        link: { url: 'https://science.nasa.gov/solar-system/asteroids/433-eros/', label: 'NASA: Eros' },
        au: 1.458, speed: 0.048, angle: 4.1, y: 0.6,
      });
    }

    // Bennu — dark rubble pile (OSIRIS-REx)
    {
      const bennu = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.72, 1),
        new THREE.MeshStandardMaterial({
          color: 0x2a2a28, roughness: 0.95, metalness: 0.03,
          emissive: 0x151514, emissiveIntensity: 0.22,
        })
      );
      bennu.scale.set(1.15, 0.85, 1.1);
      pushWeirdOrbit(bennu, {
        name: 'Bennu',
        blurb: 'Dark rubble-pile NEO · OSIRIS-REx sample return · Diamond-ish silhouette',
        more: 'Carbonaceous boulder field; spinning top shape from reaccumulated debris.',
        link: { url: 'https://science.nasa.gov/solar-system/asteroids/101955-bennu/', label: 'NASA: Bennu' },
        links: [{ url: 'https://science.nasa.gov/mission/osiris-rex/', label: 'NASA: OSIRIS-REx' }],
        au: 1.126, speed: 0.055, angle: 5.5, y: -1.4,
      });
    }

    // 3200 Phaethon — Geminids parent; highly eccentric NEO (display ~1.3 AU mean-ish)
    {
      const phaethon = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.7, 0),
        new THREE.MeshStandardMaterial({
          color: 0x6a6058, roughness: 0.88, metalness: 0.06,
          emissive: 0x332820, emissiveIntensity: 0.2,
        })
      );
      pushWeirdOrbit(phaethon, {
        name: '3200 Phaethon',
        blurb: 'Geminids parent · Rock-comet NEO · Extreme eccentricity (0.07–2.4 AU)',
        more: 'Blueish B-type; perihelion scorches it — shown near ~1.3 AU mean path.',
        link: { url: 'https://science.nasa.gov/solar-system/meteors-meteorites/geminids/', label: 'NASA: Geminids' },
        au: 1.27, speed: 0.05, angle: 1.7, y: 1.8,
      });
    }

    // Apophis — famous NEO close-approacher (not doom porn)
    {
      const apophis = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.65, 0),
        new THREE.MeshStandardMaterial({
          color: 0x8a7a68, roughness: 0.86, metalness: 0.08,
          emissive: 0x2a2218, emissiveIntensity: 0.18,
        })
      );
      apophis.scale.set(1.35, 0.75, 0.95);
      pushWeirdOrbit(apophis, {
        name: 'Apophis',
        blurb: 'NEO · Famous close-approach asteroid · Well-tracked; not an imminent impact threat',
        more: 'Aten-class; 2029 Earth flyby will be a spectacular science opportunity.',
        link: { url: 'https://science.nasa.gov/solar-system/asteroids/apophis/', label: 'NASA: Apophis' },
        au: 0.92, speed: 0.06, angle: 3.3, y: -0.5,
      });
    }

    // Arrokoth (Ultima Thule) — bilobed KBO ~44 AU
    {
      const arrokoth = makeBilobe(0.7, 0.52, 1.35, 0xb05038, 0.9);
      pushWeirdOrbit(arrokoth, {
        name: 'Arrokoth',
        blurb: 'Contact binary KBO · ~44 AU · “Ultima Thule” · New Horizons 2019',
        more: 'Two lobes gently fused — most distant world explored by a spacecraft.',
        link: { url: 'https://science.nasa.gov/solar-system/kuiper-belt/arrokoth-2014-mu69/', label: 'NASA: Arrokoth' },
        links: [{ url: 'https://science.nasa.gov/mission/new-horizons/', label: 'NASA: New Horizons' }],
        au: 44.2, speed: 0.008, angle: 0.35, y: 2.2,
      });
    }

    // ========== Phase SS-A: more named main-belt / NEOs ==========
    {
      const juno = new THREE.Mesh(
        new THREE.DodecahedronGeometry(1.05, 0),
        new THREE.MeshStandardMaterial({
          color: 0xc8b090, roughness: 0.78, metalness: 0.12,
          emissive: 0x3a3020, emissiveIntensity: 0.18,
        })
      );
      pushWeirdOrbit(juno, {
        name: 'Juno',
        blurb: '3rd asteroid discovered (1804) · Large S-type · ~2.67 AU',
        more: 'One of the original big four; stony composition.',
        link: { url: 'https://science.nasa.gov/solar-system/asteroids/', label: 'NASA: Asteroids' },
        au: 2.67, speed: 0.034, angle: 0.55, y: -1.5,
      });
    }
    {
      const interamnia = new THREE.Mesh(
        new THREE.SphereGeometry(1.15, 12, 10),
        new THREE.MeshStandardMaterial({
          color: 0x5a5854, roughness: 0.92, metalness: 0.04,
          emissive: 0x2a2824, emissiveIntensity: 0.2,
        })
      );
      pushWeirdOrbit(interamnia, {
        name: 'Interamnia',
        blurb: '5th-largest main-belt by volume · Dark F-type · ~3.06 AU',
        more: 'Massive carbonaceous body; rarely a household name despite its size.',
        link: { url: 'https://science.nasa.gov/solar-system/asteroids/', label: 'NASA: Asteroids' },
        au: 3.06, speed: 0.027, angle: 1.8, y: 1.6,
      });
    }
    {
      const eunomia = new THREE.Mesh(
        new THREE.IcosahedronGeometry(1.0, 0),
        new THREE.MeshStandardMaterial({
          color: 0xd0b898, roughness: 0.8, metalness: 0.1,
          emissive: 0x3a2818, emissiveIntensity: 0.18,
        })
      );
      eunomia.scale.set(1.3, 0.9, 1.05);
      pushWeirdOrbit(eunomia, {
        name: 'Eunomia',
        blurb: 'Largest S-type in the mid belt · Family namesake · ~2.64 AU',
        more: 'Parent of the Eunomia family of stony fragments.',
        link: { url: 'https://science.nasa.gov/solar-system/asteroids/', label: 'NASA: Asteroids' },
        au: 2.64, speed: 0.035, angle: 3.0, y: 0.4,
      });
    }
    {
      const davida = new THREE.Mesh(
        new THREE.DodecahedronGeometry(1.1, 0),
        new THREE.MeshStandardMaterial({
          color: 0x6a6860, roughness: 0.9, metalness: 0.05,
          emissive: 0x2a2820, emissiveIntensity: 0.18,
        })
      );
      pushWeirdOrbit(davida, {
        name: 'Davida',
        blurb: 'Large C-type · ~3.17 AU · One of the belt’s heavyweights',
        more: 'Dark carbonaceous; among the top ten by mass.',
        link: { url: 'https://science.nasa.gov/solar-system/asteroids/', label: 'NASA: Asteroids' },
        au: 3.17, speed: 0.026, angle: 4.6, y: -0.9,
      });
    }
    {
      const euphrosyne = new THREE.Mesh(
        new THREE.SphereGeometry(1.05, 12, 10),
        new THREE.MeshStandardMaterial({
          color: 0x4a4848, roughness: 0.93, metalness: 0.04,
          emissive: 0x222020, emissiveIntensity: 0.2,
        })
      );
      pushWeirdOrbit(euphrosyne, {
        name: 'Euphrosyne',
        blurb: 'Large dark C-type · Steep inclination · ~3.15 AU',
        more: 'Namesake of a high-inclination asteroid family.',
        link: { url: 'https://science.nasa.gov/solar-system/asteroids/', label: 'NASA: Asteroids' },
        au: 3.15, speed: 0.0265, angle: 5.8, y: 2.0,
      });
    }
    {
      const itokawa = new THREE.Mesh(
        new THREE.SphereGeometry(0.55, 10, 8),
        new THREE.MeshStandardMaterial({
          color: 0xb8a888, roughness: 0.85, metalness: 0.08,
          emissive: 0x302818, emissiveIntensity: 0.18,
        })
      );
      itokawa.scale.set(2.2, 0.55, 0.7);
      pushWeirdOrbit(itokawa, {
        name: 'Itokawa',
        blurb: 'Peanut NEO · Hayabusa sample return (2010) · Rubble pile',
        more: 'First asteroid with returned samples; two lobes of rubble.',
        link: { url: 'https://science.nasa.gov/solar-system/asteroids/25143-itokawa/', label: 'NASA: Itokawa' },
        links: [{ url: 'https://www.isas.jaxa.jp/en/missions/spacecraft/past/hayabusa.html', label: 'JAXA: Hayabusa' }],
        au: 1.32, speed: 0.052, angle: 2.5, y: 1.2,
      });
    }
    {
      const ryugu = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.7, 1),
        new THREE.MeshStandardMaterial({
          color: 0x2c2a28, roughness: 0.95, metalness: 0.03,
          emissive: 0x141412, emissiveIntensity: 0.22,
        })
      );
      ryugu.scale.set(1.2, 0.8, 1.15);
      pushWeirdOrbit(ryugu, {
        name: 'Ryugu',
        blurb: 'Diamond-shaped C-type NEO · Hayabusa2 sample return',
        more: 'Spinning-top rubble pile; samples revealed hydrated organics.',
        link: { url: 'https://science.nasa.gov/solar-system/asteroids/162173-ryugu/', label: 'NASA: Ryugu' },
        links: [{ url: 'https://www.hayabusa2.jaxa.jp/en/', label: 'JAXA: Hayabusa2' }],
        au: 1.19, speed: 0.054, angle: 0.2, y: -1.7,
      });
    }
    const didymos = new THREE.Mesh(
      new THREE.SphereGeometry(0.68, 12, 10),
      new THREE.MeshStandardMaterial({
        color: 0x8a8070, roughness: 0.86, metalness: 0.08,
        emissive: 0x2a2418, emissiveIntensity: 0.18,
      })
    );
    didymos.scale.set(1.25, 0.85, 1.0);
    pushWeirdOrbit(didymos, {
      name: 'Didymos',
      blurb: 'Binary NEA · Primary of the DART impact target system',
      more: 'Moon Dimorphos was redirected by NASA’s DART kinetic impact (2022).',
      link: { url: 'https://science.nasa.gov/solar-system/asteroids/didymos/', label: 'NASA: Didymos' },
      links: [{ url: 'https://science.nasa.gov/mission/dart/', label: 'NASA: DART' }],
      au: 1.64, speed: 0.044, angle: 4.0, y: 0.8,
    });

    const moons = [];
    function addMoon(parent, spec) {
      const geo = spec.lumpy
        ? new THREE.IcosahedronGeometry(spec.size, 1)
        : new THREE.SphereGeometry(spec.size, spec.segs || 20, spec.segs || 20);
      const m = new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({
          map: spec.map || null,
          bumpMap: spec.map || null,
          bumpScale: spec.map ? 0.18 : 0,
          color: spec.map ? 0xffffff : (spec.color || 0xcccccc),
          roughness: 0.92,
          metalness: 0.02,
        })
      );
      m.userData = {
        angle: spec.angle || 0,
        radius: spec.radius,
        speed: spec.speed,
        tilt: spec.tilt || 0,
        parent,
        info: {
          name: spec.name,
          blurb: spec.blurb,
          more: spec.more,
          link: spec.link,
          links: spec.links,
        },
      };
      scene.add(m);
      moons.push(m);
      return m;
    }

    const eR = earth.userData.radius;
    const mR = mars.userData.radius;
    const jR0 = jupiter.userData.radius;
    const sR = saturn.userData.radius;
    const uR = uranus.userData.radius;
    const nR = neptune.userData.radius;

    const luna = addMoon(earth, {
      name: 'Moon',
      blurb: 'Earth’s companion — about 384,400 km out and tidally locked.',
      more: 'The only world beyond Earth that humans have walked on.',
      link: { url: 'https://science.nasa.gov/moon/', label: 'NASA: Moon' },
      size: planetR(0.273),
      radius: moonDist(eR, 60.3),
      speed: 0.85,
      tilt: 1.4,
      angle: 0.6,
      map: moonTex,
      segs: 28,
    });
    luna.userData.ephemerisMoon = true; // mean longitude vs Earth (approx)
    addMoon(mars, {
      name: 'Phobos',
      blurb: 'Mars’ inner moon — a lumpy rock whipping around in ~7.6 hours.',
      more: 'So close it is slowly spiraling inward over millions of years.',
      link: { url: 'https://science.nasa.gov/mars/moons/', label: 'NASA: Mars moons' },
      size: 0.62,
      radius: moonDist(mR, 2.76),
      speed: 1.65,
      tilt: 0.6,
      angle: 1.2,
      lumpy: true,
      map: phobosTex,
    });
    addMoon(mars, {
      name: 'Deimos',
      blurb: 'Mars’ outer moon — smaller, farther, and calmer than Phobos.',
      more: 'Takes about 30 hours per orbit and looks like a captured asteroid.',
      link: { url: 'https://science.nasa.gov/mars/moons/', label: 'NASA: Mars moons' },
      size: 0.42,
      radius: moonDist(mR, 6.92),
      speed: 0.72,
      tilt: 1.1,
      angle: 3.4,
      lumpy: true,
      map: deimosTex,
    });
    addMoon(jupiter, {
      name: 'Io',
      blurb: 'Innermost Galilean moon — the most volcanic world we know.',
      more: 'Jupiter’s tides flex its crust; sulfur paints it yellow and orange.',
      link: { url: 'https://science.nasa.gov/jupiter/moons/io/', label: 'NASA: Io' },
      size: planetR(0.286),
      radius: moonDist(jR0, 5.9),
      speed: 1.05,
      color: 0xe8c060,
      angle: 0.2,
      tilt: 0.8,
      map: ioTex,
      segs: 20,
    });
    addMoon(jupiter, {
      name: 'Europa',
      blurb: 'Icy shell over a salty subsurface ocean — a top life-search target.',
      more: 'Cracks and chaos terrain hint at a young, active ice crust.',
      link: { url: 'https://science.nasa.gov/jupiter/moons/europa/', label: 'NASA: Europa' },
      size: planetR(0.245),
      radius: moonDist(jR0, 9.4),
      speed: 0.78,
      angle: 2.1,
      tilt: 0.8,
      map: europaTex,
      segs: 20,
    });
    addMoon(jupiter, {
      name: 'Ganymede',
      blurb: 'Largest moon in the solar system — bigger than Mercury.',
      more: 'The only moon known to generate its own magnetic field.',
      link: { url: 'https://science.nasa.gov/jupiter/moons/ganymede/', label: 'NASA: Ganymede' },
      size: planetR(0.413),
      radius: moonDist(jR0, 15.0),
      speed: 0.52,
      angle: 3.8,
      tilt: 1.0,
      color: 0xb8b0a4,
      segs: 18,
    });
    addMoon(jupiter, {
      name: 'Callisto',
      blurb: 'Outermost Galilean — ancient, densely cratered ice and rock.',
      more: 'Orbits ~26 Jupiter-radii out; quieter than Io and Europa.',
      link: { url: 'https://science.nasa.gov/jupiter/moons/callisto/', label: 'NASA: Callisto' },
      size: planetR(0.378),
      radius: moonDist(jR0, 26.3),
      speed: 0.36,
      angle: 5.1,
      tilt: 1.2,
      color: 0x8a8074,
      segs: 18,
    });
    // Amalthea — red potato inner moon
    {
      const amalthea = addMoon(jupiter, {
        name: 'Amalthea',
        blurb: 'Red potato moon · Inner irregular · Reflects Jupiter’s warm IR glow',
        more: 'One of the reddest objects in the solar system; elongated and cratered.',
        link: { url: 'https://science.nasa.gov/jupiter/moons/', label: 'NASA: Jupiter moons' },
        size: 0.34,
        radius: moonDist(jR0, 2.5),
        speed: 1.55,
        angle: 2.6,
        tilt: 0.4,
        color: 0xa03020,
        lumpy: true,
        segs: 10,
      });
      amalthea.scale.set(1.6, 0.7, 0.95);
    }
    // Phase SS-A: Jupiter inner + irregular moons
    addMoon(jupiter, {
      name: 'Metis',
      blurb: 'Innermost known Jupiter moon · Tiny · Sits inside the main ring',
      more: 'Irregular potato; helps shape Jupiter’s faint ring system.',
      link: { url: 'https://science.nasa.gov/jupiter/moons/', label: 'NASA: Jupiter moons' },
      size: 0.18, radius: moonDist(jR0, 1.79), speed: 1.85, angle: 0.4, tilt: 0.2,
      color: 0xb0a090, lumpy: true, segs: 8,
    });
    addMoon(jupiter, {
      name: 'Adrastea',
      blurb: 'Tiny inner moon · Almost co-orbits with Metis near the ring',
      more: 'One of the smallest known moons; discovered by Voyager 2.',
      link: { url: 'https://science.nasa.gov/jupiter/moons/', label: 'NASA: Jupiter moons' },
      size: 0.16, radius: moonDist(jR0, 1.81), speed: 1.82, angle: 3.2, tilt: 0.25,
      color: 0xc0b0a0, lumpy: true, segs: 8,
    });
    {
      const thebe = addMoon(jupiter, {
        name: 'Thebe',
        blurb: 'Inner irregular moon · Outside Amalthea · Feeds the Gossamer ring',
        more: 'Elongated and cratered; Voyager and Galileo imaged it up close.',
        link: { url: 'https://science.nasa.gov/jupiter/moons/', label: 'NASA: Jupiter moons' },
        size: 0.28, radius: moonDist(jR0, 3.11), speed: 1.35, angle: 5.0, tilt: 0.5,
        color: 0x9a8070, lumpy: true, segs: 10,
      });
      thebe.scale.set(1.45, 0.75, 0.9);
    }
    addMoon(jupiter, {
      name: 'Himalia',
      blurb: 'Largest irregular Jupiter moon · Retrograde-ish distant group leader',
      more: '~170 km class; orbits far out on a steep, inclined path.',
      link: { url: 'https://science.nasa.gov/jupiter/moons/', label: 'NASA: Jupiter moons' },
      size: 0.36, radius: moonDist(jR0, 114) * 0.28, speed: 0.18, angle: 1.7, tilt: 2.8,
      color: 0x8a7868, lumpy: true, segs: 10,
    });
    addMoon(jupiter, {
      name: 'Elara',
      blurb: 'Irregular outer moon · Himalia group companion',
      more: 'Discovered 1905; dark rocky body on a distant inclined orbit.',
      link: { url: 'https://science.nasa.gov/jupiter/moons/', label: 'NASA: Jupiter moons' },
      size: 0.26, radius: moonDist(jR0, 117) * 0.3, speed: 0.16, angle: 4.4, tilt: 3.0,
      color: 0x7a6a5a, lumpy: true, segs: 8,
    });
    // Pan & Janus — Saturn shepherd / co-orbital
    addMoon(saturn, {
      name: 'Pan',
      blurb: 'Walnut shepherd moon · Maintains the Encke Gap in Saturn’s A ring',
      more: 'Tiny equatorial ridge from ring particles — looks like a flying saucer.',
      link: { url: 'https://science.nasa.gov/saturn/moons/pan/', label: 'NASA: Pan' },
      size: 0.22,
      radius: moonDist(sR, 2.22),
      speed: 1.45,
      angle: 1.1,
      tilt: 0.25,
      color: 0xe8e0d4,
      lumpy: true,
      segs: 8,
    });
    addMoon(saturn, {
      name: 'Janus',
      blurb: 'Co-orbital with Epimetheus · They swap orbits every ~4 years',
      more: 'Potato-shaped shepherd near the F ring; Cassini imaged it in detail.',
      link: { url: 'https://science.nasa.gov/saturn/moons/janus/', label: 'NASA: Janus' },
      size: 0.3,
      radius: moonDist(sR, 2.51),
      speed: 1.28,
      angle: 4.0,
      tilt: 0.5,
      color: 0xd8d0c4,
      lumpy: true,
      segs: 10,
    });
    // Phase SS-A: Saturn shepherds / co-orbitals
    addMoon(saturn, {
      name: 'Atlas',
      blurb: 'Saucer shepherd · Guards the A-ring outer edge',
      more: 'Tiny equatorial ridge from ring particles — Cassini close-ups look like a UFO.',
      link: { url: 'https://science.nasa.gov/saturn/moons/atlas/', label: 'NASA: Atlas' },
      size: 0.2, radius: moonDist(sR, 2.28), speed: 1.42, angle: 2.3, tilt: 0.2,
      color: 0xe8e4dc, lumpy: true, segs: 8,
    });
    addMoon(saturn, {
      name: 'Prometheus',
      blurb: 'F-ring shepherd · Inner · Creates streamers and kinks',
      more: 'Elongated potato that tugs F-ring strands into braids.',
      link: { url: 'https://science.nasa.gov/saturn/moons/prometheus/', label: 'NASA: Prometheus' },
      size: 0.24, radius: moonDist(sR, 2.31), speed: 1.38, angle: 5.2, tilt: 0.35,
      color: 0xe0d8cc, lumpy: true, segs: 8,
    });
    addMoon(saturn, {
      name: 'Pandora',
      blurb: 'F-ring outer shepherd · Paired with Prometheus',
      more: 'Irregular icy moon discovered by Voyager 1.',
      link: { url: 'https://science.nasa.gov/saturn/moons/pandora/', label: 'NASA: Pandora' },
      size: 0.22, radius: moonDist(sR, 2.35), speed: 1.36, angle: 0.8, tilt: 0.3,
      color: 0xdcd4c8, lumpy: true, segs: 8,
    });
    addMoon(saturn, {
      name: 'Epimetheus',
      blurb: 'Co-orbital with Janus · They swap paths every ~4 years',
      more: 'Almost twins — Cassini watched their orbital dance in detail.',
      link: { url: 'https://science.nasa.gov/saturn/moons/epimetheus/', label: 'NASA: Epimetheus' },
      size: 0.28, radius: moonDist(sR, 2.51), speed: 1.27, angle: 0.9, tilt: 0.45,
      color: 0xd0c8bc, lumpy: true, segs: 10,
    });
    addMoon(saturn, {
      name: 'Helene',
      blurb: 'Trojan moon of Dione · Leads in the L4 Lagrange point',
      more: 'Smooth icy co-orbital; one of Saturn’s Lagrangian companions.',
      link: { url: 'https://science.nasa.gov/saturn/moons/helene/', label: 'NASA: Helene' },
      size: 0.2, radius: moonDist(sR, 6.3), speed: 0.7, angle: 3.3 + 1.05, tilt: 0.6,
      color: 0xe8ece8, lumpy: true, segs: 8,
    });
    addMoon(saturn, {
      name: 'Mimas',
      blurb: 'Death Star crater (Herschel) · Innermost major Saturn moon',
      size: 0.38,
      radius: moonDist(sR, 3.1),
      speed: 1.15,
      angle: 0.5,
      color: 0xddd8d0,
      segs: 12,
    });
    addMoon(saturn, {
      name: 'Enceladus',
      blurb: 'Bright ice moon with south-pole geysers feeding Saturn’s E ring.',
      more: 'A subsurface ocean makes it another prime ocean-world target.',
      link: { url: 'https://science.nasa.gov/saturn/moons/enceladus/', label: 'NASA: Enceladus' },
      size: 0.44,
      radius: moonDist(sR, 3.95),
      speed: 0.95,
      angle: 4.2,
      tilt: 0.7,
      color: 0xf2f6fa,
      segs: 14,
    });
    addMoon(saturn, {
      name: 'Tethys',
      blurb: 'Icy · Huge Ithaca Chasma canyon',
      size: 0.55,
      radius: moonDist(sR, 4.9),
      speed: 0.82,
      angle: 1.9,
      color: 0xe8ece8,
      segs: 12,
    });
    addMoon(saturn, {
      name: 'Dione',
      blurb: 'Icy cliffs on the trailing hemisphere',
      size: 0.58,
      radius: moonDist(sR, 6.3),
      speed: 0.7,
      angle: 3.3,
      color: 0xd8dce0,
      segs: 12,
    });
    addMoon(saturn, {
      name: 'Rhea',
      blurb: 'Saturn’s 2nd-largest moon · Possible faint debris ring',
      size: 0.72,
      radius: moonDist(sR, 8.7),
      speed: 0.55,
      angle: 5.4,
      color: 0xc8c4bc,
      segs: 14,
    });
    addMoon(saturn, {
      name: 'Titan',
      blurb: 'Only moon with a thick nitrogen atmosphere and methane lakes.',
      more: 'Cassini–Huygens revealed rivers, dunes, and Earth-like weather cycles.',
      link: { url: 'https://science.nasa.gov/saturn/moons/titan/', label: 'NASA: Titan' },
      size: planetR(0.404),
      radius: moonDist(sR, 20.3),
      speed: 0.42,
      angle: 1.4,
      tilt: 1.6,
      color: 0xd4a060,
      segs: 18,
    });
    addMoon(saturn, {
      name: 'Iapetus',
      blurb: 'Two-faced: one hemisphere coal-black, the other icy white',
      size: 0.7,
      radius: moonDist(sR, 59),
      speed: 0.22,
      angle: 2.8,
      tilt: 2.2,
      color: 0x6a6058,
      segs: 14,
    });
    addMoon(saturn, {
      name: 'Hyperion',
      blurb: 'Chaotic rotator · Spongy cratered ice · Between Titan and Iapetus',
      size: 0.32,
      radius: moonDist(sR, 24.5),
      speed: 0.35,
      angle: 0.9,
      tilt: 1.4,
      color: 0xd4c4a8,
      lumpy: true,
      segs: 10,
    });
    addMoon(saturn, {
      name: 'Phoebe',
      blurb: 'Retrograde irregular · Dark captured centaur · Outermost classic Saturn moon',
      size: 0.28,
      radius: moonDist(sR, 72),
      speed: -0.12,
      angle: 4.6,
      tilt: 3.8,
      color: 0x5a5048,
      lumpy: true,
      segs: 10,
    });
    addMoon(uranus, {
      name: 'Miranda',
      blurb: 'Frankenstein moon · Giant cliffs (Verona Rupes)',
      size: 0.36,
      radius: moonDist(uR, 5.1),
      speed: 0.95,
      angle: 0.8,
      color: 0xc8d0d0,
      segs: 12,
    });
    addMoon(uranus, {
      name: 'Ariel',
      blurb: 'Youngest-looking Uranian surface · Canyons',
      size: 0.5,
      radius: moonDist(uR, 7.5),
      speed: 0.72,
      angle: 2.0,
      color: 0xb8c4c8,
      segs: 12,
    });
    addMoon(uranus, {
      name: 'Umbriel',
      blurb: 'Darkest major Uranus moon',
      size: 0.5,
      radius: moonDist(uR, 10.4),
      speed: 0.58,
      angle: 3.4,
      color: 0x6a7074,
      segs: 12,
    });
    addMoon(uranus, {
      name: 'Titania',
      blurb: 'Largest Uranus moon · Fault canyons',
      size: 0.68,
      radius: moonDist(uR, 17.0),
      speed: 0.4,
      angle: 4.6,
      color: 0xa8b0b4,
      segs: 14,
    });
    addMoon(uranus, {
      name: 'Oberon',
      blurb: 'Outermost major Uranus moon · Cratered ice',
      size: 0.65,
      radius: moonDist(uR, 22.8),
      speed: 0.32,
      angle: 5.8,
      color: 0x909898,
      segs: 14,
    });
    // Phase SS-A: Uranus mid / irregular
    addMoon(uranus, {
      name: 'Puck',
      blurb: 'Largest inner Uranian moon · Dark · Discovered by Voyager 2',
      more: 'Sits between the rings and Miranda; heavily cratered.',
      link: { url: 'https://science.nasa.gov/uranus/moons/', label: 'NASA: Uranus moons' },
      size: 0.26, radius: moonDist(uR, 3.4), speed: 1.15, angle: 1.5, tilt: 0.4,
      color: 0x6a7074, lumpy: true, segs: 10,
    });
    addMoon(uranus, {
      name: 'Sycorax',
      blurb: 'Largest irregular Uranus moon · Retrograde distant capture',
      more: 'Reddish; likely a captured Kuiper-belt object.',
      link: { url: 'https://science.nasa.gov/uranus/moons/', label: 'NASA: Uranus moons' },
      size: 0.3, radius: moonDist(uR, 122) * 0.22, speed: -0.1, angle: 2.8, tilt: 3.2,
      color: 0xa06050, lumpy: true, segs: 10,
    });
    // Phase SS-A: Neptune inner moons
    addMoon(neptune, {
      name: 'Naiad',
      blurb: 'Innermost Neptune moon · Tiny · Unusual inclined orbit',
      more: 'Squirts past Thalassa in a dance that keeps them from colliding.',
      link: { url: 'https://science.nasa.gov/neptune/moons/', label: 'NASA: Neptune moons' },
      size: 0.14, radius: moonDist(nR, 1.95), speed: 1.55, angle: 0.3, tilt: 0.5,
      color: 0x90a0a8, lumpy: true, segs: 8,
    });
    addMoon(neptune, {
      name: 'Thalassa',
      blurb: 'Inner moon · Just outside Naiad · Discovered by Voyager 2',
      more: 'Nearly circular equatorial orbit among Neptune’s ring arcs.',
      link: { url: 'https://science.nasa.gov/neptune/moons/', label: 'NASA: Neptune moons' },
      size: 0.16, radius: moonDist(nR, 2.02), speed: 1.5, angle: 2.0, tilt: 0.3,
      color: 0x8898a0, lumpy: true, segs: 8,
    });
    addMoon(neptune, {
      name: 'Despina',
      blurb: 'Inner moon · Shepherds Neptune’s Le Verrier ring',
      more: 'Irregular icy rock; Voyager 2 discovery (1989).',
      link: { url: 'https://science.nasa.gov/neptune/moons/', label: 'NASA: Neptune moons' },
      size: 0.2, radius: moonDist(nR, 2.12), speed: 1.42, angle: 3.8, tilt: 0.35,
      color: 0x849098, lumpy: true, segs: 8,
    });
    addMoon(neptune, {
      name: 'Galatea',
      blurb: 'Inner moon · Confines the Adams ring arcs',
      more: 'Largest of Neptune’s tiny inners before Larissa.',
      link: { url: 'https://science.nasa.gov/neptune/moons/', label: 'NASA: Neptune moons' },
      size: 0.22, radius: moonDist(nR, 2.5), speed: 1.28, angle: 5.1, tilt: 0.4,
      color: 0x809098, lumpy: true, segs: 8,
    });
    addMoon(neptune, {
      name: 'Larissa',
      blurb: 'Inner moon · Between Galatea and Proteus · Cratered',
      more: 'First spotted from Earth in 1981, confirmed by Voyager 2.',
      link: { url: 'https://science.nasa.gov/neptune/moons/', label: 'NASA: Neptune moons' },
      size: 0.26, radius: moonDist(nR, 2.97), speed: 1.15, angle: 1.6, tilt: 0.45,
      color: 0x788890, lumpy: true, segs: 10,
    });
    addMoon(neptune, {
      name: 'Proteus',
      blurb: 'Irregular inner moon · Almost large enough to be round',
      size: 0.4,
      radius: moonDist(nR, 4.75),
      speed: 1.05,
      angle: 1.1,
      lumpy: true,
      color: 0x889098,
      segs: 10,
    });
    addMoon(neptune, {
      name: 'Triton',
      blurb: 'Neptune’s giant retrograde moon — likely a captured Kuiper object.',
      more: 'Nitrogen geysers and a young surface surprised Voyager 2.',
      link: { url: 'https://science.nasa.gov/neptune/moons/triton/', label: 'NASA: Triton' },
      size: planetR(0.212),
      radius: moonDist(nR, 14.3),
      speed: -0.55,
      angle: 2.6,
      tilt: 2.4,
      color: 0xc8d4dc,
      segs: 16,
    });
    addMoon(neptune, {
      name: 'Nereid',
      blurb: 'Wild eccentric orbit · Likely a captured body',
      size: 0.32,
      radius: moonDist(nR, 222) * 0.22,
      speed: 0.12,
      angle: 4.1,
      tilt: 3.5,
      color: 0xb0b8c0,
      segs: 10,
    });

    const pluto = makePlanet(planetR(0.186), moonTex, auOrbit(39.48), kepler(39.48), {
      au: 39.48,
      roughness: 0.85, segs: 20, bump: moonTex, bumpScale: 0.2,
      tilt: deg(122.5), spin: -0.12, inc: deg(17.16),
    });
    pluto.userData.info = {
      name: 'Pluto',
      blurb: 'Icy dwarf planet ~39.5 AU out with a heart-shaped Tombaugh Regio.',
      more: 'One year lasts ~248 Earth years; New Horizons flew by in 2015.',
      link: { url: 'https://science.nasa.gov/dwarf-planets/pluto/', label: 'NASA: Pluto' },
    };
    bindEphemeris(pluto, EL_PLUTO);
    addMoon(pluto, {
      name: 'Charon',
      blurb: 'Pluto’s huge companion — they orbit a shared barycenter.',
      more: 'Almost a double dwarf-planet system rather than a classic moon.',
      link: { url: 'https://science.nasa.gov/dwarf-planets/pluto/', label: 'NASA: Pluto' },
      size: planetR(0.095),
      radius: moonDist(pluto.userData.radius, 16.4),
      speed: 0.9,
      angle: 0.3,
      tilt: 0.8,
      color: 0xb0a498,
      segs: 16,
    });
    addMoon(pluto, {
      name: 'Nix',
      blurb: 'Tiny outer Pluto moon · Chaotic rotator · New Horizons flyby family',
      more: 'Irregular potato; orbits beyond Charon with Hydra and others.',
      link: { url: 'https://science.nasa.gov/dwarf-planets/pluto/moons/', label: 'NASA: Pluto moons' },
      size: 0.18,
      radius: moonDist(pluto.userData.radius, 48),
      speed: 0.42,
      angle: 2.1,
      tilt: 1.6,
      color: 0xc8c0b4,
      lumpy: true,
      segs: 8,
    });
    // Phase SS-A: remaining Pluto small moons
    addMoon(pluto, {
      name: 'Hydra',
      blurb: 'Outermost small Pluto moon · Irregular · New Horizons family',
      more: 'Bright icy surface; co-discovered with Nix in 2005.',
      link: { url: 'https://science.nasa.gov/dwarf-planets/pluto/moons/', label: 'NASA: Pluto moons' },
      size: 0.17, radius: moonDist(pluto.userData.radius, 65), speed: 0.32, angle: 4.5, tilt: 1.8,
      color: 0xd0c8bc, lumpy: true, segs: 8,
    });
    addMoon(pluto, {
      name: 'Kerberos',
      blurb: 'Tiny darkish Pluto moon · Between Nix and Hydra',
      more: 'Double-lobed silhouette hinted at by New Horizons.',
      link: { url: 'https://science.nasa.gov/dwarf-planets/pluto/moons/', label: 'NASA: Pluto moons' },
      size: 0.12, radius: moonDist(pluto.userData.radius, 58), speed: 0.36, angle: 0.7, tilt: 1.4,
      color: 0x908880, lumpy: true, segs: 6,
    });
    addMoon(pluto, {
      name: 'Styx',
      blurb: 'Smallest known Pluto moon · Between Charon and Nix',
      more: 'Named for the river of the underworld; discovered 2012.',
      link: { url: 'https://science.nasa.gov/dwarf-planets/pluto/moons/', label: 'NASA: Pluto moons' },
      size: 0.1, radius: moonDist(pluto.userData.radius, 42), speed: 0.48, angle: 5.6, tilt: 1.2,
      color: 0xb0a898, lumpy: true, segs: 6,
    });

    // ========== Phase SS-B: moon LOD (InstancedMesh dots for remaining named moons) ==========
    // Caps: Jupiter 70 named LOD, Saturn 80, Uranus 30, Neptune 20, Pluto 0 (all present).
    // Major/already-meshed moons skipped via existingMoonNames. Shared MeshBasicMaterial; 1 InstancedMesh/parent.
    const NASA_MOON_HUB = {
      jupiter: { url: 'https://science.nasa.gov/jupiter/moons/', label: 'NASA: Jupiter moons' },
      saturn: { url: 'https://science.nasa.gov/saturn/moons/', label: 'NASA: Saturn moons' },
      uranus: { url: 'https://science.nasa.gov/uranus/moons/', label: 'NASA: Uranus moons' },
      neptune: { url: 'https://science.nasa.gov/neptune/moons/', label: 'NASA: Neptune moons' },
      pluto: { url: 'https://science.nasa.gov/dwarf-planets/pluto/moons/', label: 'NASA: Pluto moons' },
    };
    function moonNameHashPhase(name) {
      let h = 2166136261;
      for (let i = 0; i < name.length; i++) {
        h ^= name.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return ((h >>> 0) % 10007) / 10007 * Math.PI * 2;
    }
    const existingMoonNames = new Set();
    moons.forEach((m) => {
      const n = m.userData && m.userData.info && m.userData.info.name;
      if (n) existingMoonNames.add(n);
    });
    // Compact rows: [name, radiusParentRadii, periodDays (+pro/-retro), outer?]
    // Distances approx; outer irregulars compressed for display (same spirit as Himalia * 0.28).
    const MOON_LOD_CATALOG = {
      jupiter: [
        ['Themisto', 105, 130, 1], ['Leda', 156, 241, 1], ['Lysithea', 164, 259, 1],
        ['Dia', 173, 287, 1], ['Carpo', 237, 456, 1], ['Valetudo', 292, 533, 1],
        ['Euporie', 270, 550, 1], ['Orthosie', 297, 623, 1], ['Euanthe', 291, 620, 1],
        ['Thyone', 292, 627, 1], ['Mneme', 293, 620, 1], ['Harpalyke', 294, 623, 1],
        ['Hermippe', 297, 634, 1], ['Praxidike', 297, 625, 1], ['Thelxinoe', 300, 628, 1],
        ['Helike', 316, 635, 1], ['Iocaste', 302, 632, 1], ['Ananke', 298, -630, 1],
        ['Herse', 320, 715, 1], ['Aitne', 320, 730, 1], ['Kale', 325, 730, 1],
        ['Taygete', 326, 732, 1], ['Chaldene', 327, 724, 1], ['Erinome', 328, 728, 1],
        ['Aoede', 330, 761, 1], ['Kallichore', 331, 765, 1], ['Kalyke', 329, 743, 1],
        ['Carme', 327, -734, 1], ['Callirrhoe', 340, -759, 1], ['Eurydome', 335, 717, 1],
        ['Pasithee', 330, 719, 1], ['Kore', 342, 779, 1], ['Cyllene', 343, 738, 1],
        ['Eukelade', 333, 735, 1], ['Arche', 334, 762, 1], ['Isonoe', 332, 726, 1],
        ['Pasiphae', 330, -744, 1], ['Sinope', 334, -759, 1], ['Autonoe', 338, 761, 1],
        ['Megaclite', 339, 753, 1], ['Sponde', 336, 749, 1], ['Hegemone', 340, 740, 1],
        ['Eirene', 345, 792, 1], ['Philophrosyne', 328, 690, 1], ['Eupheme', 310, 598, 1],
        ['Pandia', 160, 252, 1], ['Ersa', 160, 252, 1], ['S/2003 J 12', 280, 490, 1],
        ['S/2003 J 18', 290, 600, 1], ['S/2010 J 1', 330, 720, 1], ['S/2010 J 2', 300, 590, 1],
        ['S/2011 J 1', 320, 700, 1], ['S/2011 J 2', 280, 580, 1], ['S/2016 J 1', 310, 650, 1],
        ['S/2017 J 1', 340, 760, 1], ['S/2017 J 2', 320, 700, 1], ['S/2017 J 3', 300, 630, 1],
        ['S/2017 J 5', 330, 720, 1], ['S/2017 J 6', 310, 650, 1], ['S/2017 J 7', 320, 690, 1],
        ['S/2017 J 8', 310, 640, 1], ['S/2017 J 9', 300, 620, 1], ['S/2018 J 1', 290, 600, 1],
        ['S/2003 J 2', 400, 980, 1], ['S/2003 J 4', 340, 770, 1], ['S/2003 J 9', 330, 740, 1],
        ['S/2003 J 10', 330, 730, 1], ['S/2003 J 16', 300, 610, 1], ['S/2003 J 19', 330, 740, 1],
        ['S/2003 J 23', 340, 760, 1], ['S/2016 J 2', 320, 680, 1],
      ],
      saturn: [
        ['Telesto', 4.9, 1.89, 0], ['Calypso', 4.9, 1.89, 0], ['Polydeuces', 6.3, 2.74, 0],
        ['Methone', 3.2, 1.01, 0], ['Pallene', 3.5, 1.14, 0], ['Anthe', 3.3, 1.04, 0],
        ['Aegaeon', 2.8, 0.81, 0], ['Daphnis', 2.26, 0.59, 0],
        ['Kiviuq', 158, 449, 1], ['Ijiraq', 159, 451, 1], ['Paaliaq', 211, 687, 1],
        ['Skathi', 219, -728, 1], ['Albiorix', 227, 783, 1], ['Siarnaq', 250, 896, 1],
        ['Tarvos', 254, 926, 1], ['Erriapus', 246, 871, 1], ['Ymir', 324, -1315, 1],
        ['Mundilfari', 260, -953, 1], ['Suttungr', 272, -1017, 1], ['Thrymr', 285, -1094, 1],
        ['Narvi', 269, -1004, 1], ['Bestla', 282, -1088, 1], ['Bergelmir', 269, -1006, 1],
        ['Farbauti', 285, -1086, 1], ['Hati', 276, -1039, 1], ['Bebhionn', 238, 835, 1],
        ['Skoll', 246, -878, 1], ['Greip', 258, -921, 1], ['Jarnsaxa', 270, -965, 1],
        ['Tarqeq', 250, 888, 1], ['Surtur', 318, -1297, 1], ['Kari', 309, -1234, 1],
        ['Fenrir', 314, -1260, 1], ['Loge', 323, -1312, 1], ['Fornjot', 352, -1494, 1],
        ['Aegir', 290, -1117, 1], ['Hyrrokkin', 258, -932, 1], ['Kari', 309, -1234, 1],
        ['S/2004 S 7', 280, -1100, 1], ['S/2004 S 12', 275, -1048, 1], ['S/2004 S 13', 270, -1010, 1],
        ['S/2004 S 17', 270, -985, 1], ['S/2006 S 1', 260, -950, 1], ['S/2006 S 3', 300, -1200, 1],
        ['S/2007 S 2', 235, 800, 1], ['S/2007 S 3', 270, -1000, 1], ['S/2004 S 37', 220, -720, 1],
        ['S/2004 S 29', 240, 850, 1], ['S/2004 S 31', 245, 880, 1], ['S/2004 S 26', 370, -1600, 1],
        ['S/2004 S 34', 340, -1400, 1], ['S/2004 S 36', 320, -1300, 1], ['S/2004 S 39', 330, -1350, 1],
        ['S/2004 S 21', 310, -1250, 1], ['S/2004 S 24', 320, -1300, 1], ['S/2004 S 28', 300, -1200, 1],
        ['S/2004 S 41', 280, -1100, 1], ['S/2004 S 42', 290, -1150, 1], ['S/2004 S 44', 300, -1200, 1],
        ['S/2004 S 45', 310, -1250, 1], ['S/2004 S 46', 280, -1100, 1], ['S/2004 S 47', 290, -1150, 1],
        ['S/2004 S 48', 300, -1200, 1], ['S/2004 S 49', 310, -1250, 1], ['S/2004 S 50', 280, -1100, 1],
        ['S/2004 S 51', 290, -1150, 1], ['S/2004 S 52', 300, -1200, 1], ['S/2004 S 53', 310, -1250, 1],
        ['S/2005 S 4', 250, 900, 1], ['S/2005 S 5', 260, 950, 1], ['S/2006 S 9', 270, -1000, 1],
        ['S/2006 S 10', 280, -1100, 1], ['S/2006 S 11', 290, -1150, 1], ['S/2006 S 12', 300, -1200, 1],
        ['S/2006 S 13', 310, -1250, 1], ['S/2006 S 14', 280, -1100, 1], ['S/2006 S 15', 290, -1150, 1],
        ['S/2006 S 16', 300, -1200, 1], ['S/2006 S 17', 310, -1250, 1], ['S/2006 S 18', 280, -1100, 1],
        ['S/2006 S 19', 290, -1150, 1], ['S/2006 S 20', 300, -1200, 1],
      ],
      uranus: [
        ['Cordelia', 2.0, 0.34, 0], ['Ophelia', 2.1, 0.38, 0], ['Bianca', 2.3, 0.43, 0],
        ['Cressida', 2.4, 0.46, 0], ['Desdemona', 2.5, 0.47, 0], ['Juliet', 2.5, 0.49, 0],
        ['Portia', 2.6, 0.51, 0], ['Rosalind', 2.7, 0.56, 0], ['Cupid', 2.9, 0.61, 0],
        ['Belinda', 3.0, 0.62, 0], ['Perdita', 3.0, 0.64, 0], ['Mab', 3.4, 0.92, 0],
        ['Francisco', 60, -267, 1], ['Caliban', 100, -580, 1], ['Stephano', 110, -677, 1],
        ['Trinculo', 115, -749, 1], ['Margaret', 200, 1691, 1], ['Prospero', 230, -1978, 1],
        ['Setebos', 245, -2225, 1], ['Ferdinand', 290, -2887, 1], ['Francisco', 60, -267, 1],
        ['Cupid', 2.9, 0.61, 0], ['Mab', 3.4, 0.92, 0],
      ],
      neptune: [
        ['Hippocamp', 4.2, 0.95, 0],
        ['Halimede', 220, -1879, 1], ['Sao', 310, 2914, 1], ['Laomedeia', 330, 3168, 1],
        ['Psamathe', 650, -9116, 1], ['Neso', 690, -9374, 1],
      ],
      pluto: [],
    };
    const MOON_LOD_CAPS = { jupiter: 70, saturn: 80, uranus: 30, neptune: 20, pluto: 10 };
    const moonLodMat = new THREE.MeshBasicMaterial({
      color: 0xd0c8bc, transparent: true, opacity: 0.92, depthWrite: false,
    });
    const moonLodGeo = new THREE.SphereGeometry(0.11, 5, 5);
    const moonLodDummy = new THREE.Object3D();
    const moonLodGroups = [];
    const moonLodSkipLog = [];
    const moonLodAddCounts = { jupiter: 0, saturn: 0, uranus: 0, neptune: 0, pluto: 0 };

    function blurbForLodMoon(parentKey, name, rpr, periodDays) {
      const host = parentKey.charAt(0).toUpperCase() + parentKey.slice(1);
      const retro = periodDays < 0 ? ' · Retrograde' : '';
      const outer = Math.abs(rpr) > 40 ? ' · Outer irregular' : ' · Small moon';
      return host + ' moon · ' + name + outer + retro;
    }

    function addMoonLodParent(parentKey, parentObj, parentR) {
      const rows = MOON_LOD_CATALOG[parentKey] || [];
      const cap = MOON_LOD_CAPS[parentKey] || 50;
      const hub = NASA_MOON_HUB[parentKey];
      const entries = [];
      const seenLocal = new Set();
      for (let i = 0; i < rows.length && entries.length < cap; i++) {
        const row = rows[i];
        const name = row[0];
        if (seenLocal.has(name)) continue;
        seenLocal.add(name);
        if (existingMoonNames.has(name)) {
          moonLodSkipLog.push(parentKey + ':' + name);
          continue;
        }
        const rpr = row[1];
        const periodDays = row[2] || 100;
        const outer = !!row[3];
        let displayRadii = rpr;
        if (rpr > 100) displayRadii = rpr * 0.28;
        else if (rpr > 40) displayRadii = rpr * 0.4;
        const radius = moonDist(parentR, displayRadii);
        const absP = Math.max(Math.abs(periodDays), 0.3);
        const speed = (periodDays < 0 ? -1 : 1) * (0.55 / Math.sqrt(absP));
        const angle = moonNameHashPhase(name);
        const tilt = outer ? (0.8 + (angle % 2.5)) : (0.15 + (angle % 0.6));
        const info = {
          name,
          blurb: blurbForLodMoon(parentKey, name, rpr, periodDays),
          more: 'Lightweight LOD dot · Named satellite of ' + parentKey + '. Approx orbit; not to scale.',
          link: hub,
          kind: 'lodMoon',
        };
        entries.push({ name, radius, speed, angle, tilt, outer, info, rpr });
        existingMoonNames.add(name);
      }
      if (!entries.length) return 0;
      const mesh = new THREE.InstancedMesh(moonLodGeo, moonLodMat, entries.length);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.userData.moonLod = true;
      mesh.userData.lodParentKey = parentKey;
      mesh.userData.lodEntries = entries;
      // Fallback info if instanceId missing
      mesh.userData.info = {
        name: parentKey.charAt(0).toUpperCase() + parentKey.slice(1) + ' small moons',
        blurb: entries.length + ' named LOD moons',
        link: hub,
      };
      scene.add(mesh);
      moonLodGroups.push({ mesh, parent: parentObj, entries, parentKey });
      moonLodAddCounts[parentKey] = entries.length;
      return entries.length;
    }

    addMoonLodParent('jupiter', jupiter, jR0);
    addMoonLodParent('saturn', saturn, sR);
    addMoonLodParent('uranus', uranus, uR);
    addMoonLodParent('neptune', neptune, nR);
    addMoonLodParent('pluto', pluto, pluto.userData.radius);
    try {
      console.info('[SS-B moon LOD]', moonLodAddCounts, 'skipped', moonLodSkipLog.length);
    } catch (e) {}

    const haumea = makePlanet(planetR(0.16), mercuryTex, auOrbit(43.13), kepler(43.13), {
      au: 43.13,
      roughness: 0.5, segs: 16, tilt: deg(126), spin: 2.4, inc: deg(28.2),
      squash: [1.75, 0.72, 1.05],
      rings: true, ringColor: 0xd8c8a8, ringOpacity: 0.35,
      ringInner: 1.55, ringOuter: 2.15,
      ringInfo: { name: 'Haumea ring', blurb: 'Narrow ring · Discovered 2017 · Aligned with the fast-spin equator' },
    });
    haumea.userData.info = {
      name: 'Haumea',
      blurb: 'Dwarf planet · ~43 AU · Fast spin stretched it into an ellipsoid · Has a ring',
      more: 'One of the oddest dwarf planets — two moons and a thin equatorial ring.',
      link: { url: 'https://science.nasa.gov/dwarf-planets/haumea/', label: 'NASA: Haumea' },
    };
    bindEphemeris(haumea, EL_HAUMEA);
    // Phase SS-A: Haumea moons
    addMoon(haumea, {
      name: 'Hiʻiaka',
      blurb: 'Larger Haumea moon · Bright ice · Named for Hawaiian goddess',
      more: 'Orbits far out; helps constrain Haumea’s mass and spin family.',
      link: { url: 'https://science.nasa.gov/dwarf-planets/haumea/', label: 'NASA: Haumea' },
      size: 0.22, radius: moonDist(haumea.userData.radius, 35), speed: 0.38, angle: 1.2, tilt: 1.0,
      color: 0xe8e0d8, lumpy: true, segs: 10,
    });
    addMoon(haumea, {
      name: 'Namaka',
      blurb: 'Smaller inner Haumea moon · Inclined relative to Hiʻiaka',
      more: 'Named for a sea goddess; mutual events helped map the system.',
      link: { url: 'https://science.nasa.gov/dwarf-planets/haumea/', label: 'NASA: Haumea' },
      size: 0.14, radius: moonDist(haumea.userData.radius, 22), speed: 0.55, angle: 3.8, tilt: 1.4,
      color: 0xd0c8c0, lumpy: true, segs: 8,
    });
    const makemake = makePlanet(planetR(0.12), marsTex, auOrbit(45.79), kepler(45.79), {
      au: 45.79,
      roughness: 0.7, segs: 16, tilt: deg(0), spin: 0.4, inc: deg(29.0),
    });
    makemake.userData.info = { name: 'Makemake', blurb: 'Dwarf planet · 45.8 AU · Reddish ice · Discovered 2005' };
    bindEphemeris(makemake, EL_MAKEMAKE);
    const eris = makePlanet(planetR(0.18), moonTex, auOrbit(67.86), kepler(67.86), {
      au: 67.86,
      roughness: 0.75, segs: 16, tilt: deg(78), spin: 0.2, inc: deg(44.0),
    });
    eris.userData.info = {
      name: 'Eris',
      blurb: 'Most massive dwarf planet · ~68 AU · Its discovery triggered Pluto’s reclassification',
      link: { url: 'https://science.nasa.gov/dwarf-planets/eris/', label: 'NASA: Eris' },
    };
    bindEphemeris(eris, EL_ERIS);
    addMoon(eris, {
      name: 'Dysnomia',
      blurb: 'Eris’s only known moon · Named for the spirit of lawlessness',
      more: 'Helped weigh Eris; dark and distant companion in the scattered disk.',
      link: { url: 'https://science.nasa.gov/dwarf-planets/eris/', label: 'NASA: Eris' },
      size: 0.28,
      radius: moonDist(eris.userData.radius, 22),
      speed: 0.35,
      angle: 1.4,
      tilt: 1.1,
      color: 0x908880,
      lumpy: true,
      segs: 10,
    });
    const quaoar = makePlanet(planetR(0.11), moonTex, auOrbit(43.7), kepler(43.7), {
      au: 43.7,
      roughness: 0.78, segs: 14, tilt: deg(8), spin: 0.28, inc: deg(8.0),
      emissive: 0x334455, emissiveIntensity: 0.12,
    });
    quaoar.userData.info = {
      name: 'Quaoar',
      blurb: 'TNO · ~43.7 AU · Rocky-icy dwarf · Has a thin ring · Discovered 2002',
      more: 'Moon Weywot; ring discovered via stellar occultation.',
      link: { url: 'https://science.nasa.gov/solar-system/kuiper-belt/', label: 'NASA: Kuiper Belt' },
    };
    bindEphemeris(quaoar, EL_QUAOAR);
    if (quaoar.userData.mesh) quaoar.userData.mesh.material.color.setHex(0xc8a090);
    addMoon(quaoar, {
      name: 'Weywot',
      blurb: 'Quaoar’s moon · Named for the sky god’s son in Tongva myth',
      more: 'Tiny companion discovered 2007; helps weigh Quaoar.',
      link: { url: 'https://science.nasa.gov/solar-system/kuiper-belt/', label: 'NASA: Kuiper Belt' },
      size: 0.16, radius: moonDist(quaoar.userData.radius, 18), speed: 0.45, angle: 2.0, tilt: 0.9,
      color: 0xa89080, lumpy: true, segs: 8,
    });
    const gonggong = makePlanet(planetR(0.12), mercuryTex, auOrbit(67.5), kepler(67.5), {
      au: 67.5,
      roughness: 0.8, segs: 14, tilt: deg(30), spin: 0.18, inc: deg(30.7),
    });
    gonggong.userData.info = {
      name: 'Gonggong',
      blurb: 'TNO · ~67 AU · Reddish ice · Named for Chinese water god · Moon Xiangliu',
      more: 'Scattered-disk object; slow rotator with a distant moon.',
      link: { url: 'https://science.nasa.gov/solar-system/kuiper-belt/', label: 'NASA: Kuiper Belt' },
    };
    bindEphemeris(gonggong, EL_GONGGONG);
    if (gonggong.userData.mesh) gonggong.userData.mesh.material.color.setHex(0xb05040);
    addMoon(gonggong, {
      name: 'Xiangliu',
      blurb: 'Gonggong’s moon · Named for the nine-headed serpent',
      more: 'Discovered 2010; helps pin down Gonggong’s mass.',
      link: { url: 'https://science.nasa.gov/solar-system/kuiper-belt/', label: 'NASA: Kuiper Belt' },
      size: 0.18, radius: moonDist(gonggong.userData.radius, 20), speed: 0.3, angle: 1.5, tilt: 1.2,
      color: 0x906050, lumpy: true, segs: 8,
    });
    // Sedna: true ~506 AU semi-major; compressed display ~85 AU so still findable
    const sedna = makePlanet(planetR(0.1), marsTex, auOrbit(85), kepler(85), {
      au: 85,
      roughness: 0.82, segs: 14, tilt: deg(12), spin: 0.15, inc: deg(11.9),
    });
    sedna.userData.trueAu = 506;
    sedna.userData.info = {
      name: 'Sedna',
      blurb: 'Extreme TNO · trueAu ~506 (semi-major; perihelion ~76 AU) · Phase 2: real Kepler r via auOrbit · Deep red · Inner Oort candidate',
    };
    bindEphemeris(sedna, EL_SEDNA);
    if (sedna.userData.mesh) sedna.userData.mesh.material.color.setHex(0xc04028);
    clickablePlanets.push(pluto, haumea, makemake, eris, quaoar, gonggong, sedna);

    // ========== Phase SS-A: additional named TNOs / dwarf candidates ==========
    const orcus = makePlanet(planetR(0.105), moonTex, auOrbit(39.4), kepler(39.4), {
      au: 39.4,
      roughness: 0.8, segs: 14, tilt: deg(10), spin: 0.25, inc: deg(20.6) * 0.35,
      emissive: 0x223344, emissiveIntensity: 0.1,
    });
    orcus.userData.info = {
      name: 'Orcus',
      blurb: 'Plutino TNO · ~39.4 AU · “Anti-Pluto” · Large icy dwarf candidate',
      more: 'Shares a 2:3 resonance with Neptune like Pluto; moon Vanth.',
      link: { url: 'https://science.nasa.gov/solar-system/kuiper-belt/', label: 'NASA: Kuiper Belt' },
    };
    if (orcus.userData.mesh) orcus.userData.mesh.material.color.setHex(0xa8b8c8);
    addMoon(orcus, {
      name: 'Vanth',
      blurb: 'Orcus’s large moon · Darker than Orcus · Named for Etruscan psychopomp',
      more: 'Unusually big companion — almost a binary dwarf system.',
      link: { url: 'https://science.nasa.gov/solar-system/kuiper-belt/', label: 'NASA: Kuiper Belt' },
      size: 0.2, radius: moonDist(orcus.userData.radius, 16), speed: 0.5, angle: 0.9, tilt: 0.8,
      color: 0x605850, lumpy: true, segs: 8,
    });

    const salacia = makePlanet(planetR(0.095), mercuryTex, auOrbit(42.2), kepler(42.2), {
      au: 42.2,
      roughness: 0.82, segs: 14, tilt: deg(6), spin: 0.22, inc: deg(23.9) * 0.3,
    });
    salacia.userData.info = {
      name: 'Salacia',
      blurb: 'Large TNO · ~42 AU · Darkish · Moon Actaea',
      more: 'Possible dwarf-planet candidate in the classical Kuiper belt.',
      link: { url: 'https://science.nasa.gov/solar-system/kuiper-belt/', label: 'NASA: Kuiper Belt' },
    };
    if (salacia.userData.mesh) salacia.userData.mesh.material.color.setHex(0x7a8090);

    const varuna = makePlanet(planetR(0.09), marsTex, auOrbit(43.0), kepler(43.0), {
      au: 43.0,
      roughness: 0.75, segs: 14, tilt: deg(20), spin: 1.6, inc: deg(17.2) * 0.35,
      squash: [1.35, 0.82, 1.05],
    });
    varuna.userData.info = {
      name: 'Varuna',
      blurb: 'Elongated TNO · ~43 AU · Fast spin · Named for Hindu sky/water deity',
      more: 'Rapid rotation may stretch it into an ellipsoid like Haumea-lite.',
      link: { url: 'https://science.nasa.gov/solar-system/kuiper-belt/', label: 'NASA: Kuiper Belt' },
    };
    if (varuna.userData.mesh) varuna.userData.mesh.material.color.setHex(0xb89878);

    const ixion = makePlanet(planetR(0.085), moonTex, auOrbit(39.6), kepler(39.6), {
      au: 39.6,
      roughness: 0.85, segs: 12, tilt: deg(8), spin: 0.2, inc: deg(19.6) * 0.35,
    });
    ixion.userData.info = {
      name: 'Ixion',
      blurb: 'Plutino · ~39.6 AU · Reddish · Named for the Greek king punished on a wheel',
      more: 'Resonant with Neptune; one of the brighter large TNOs.',
      link: { url: 'https://science.nasa.gov/solar-system/kuiper-belt/', label: 'NASA: Kuiper Belt' },
    };
    if (ixion.userData.mesh) ixion.userData.mesh.material.color.setHex(0xb06048);

    const ms4 = makePlanet(planetR(0.1), mercuryTex, auOrbit(42.2), kepler(42.2), {
      au: 42.2,
      roughness: 0.88, segs: 14, tilt: deg(5), spin: 0.18, inc: deg(17.5) * 0.3,
    });
    ms4.userData.info = {
      name: '2002 MS4',
      blurb: 'Large unnamed TNO · ~42 AU · One of the biggest without a formal name',
      more: 'Often called “MS4”; occultations refined its size (~700+ km).',
      link: { url: 'https://science.nasa.gov/solar-system/kuiper-belt/', label: 'NASA: Kuiper Belt' },
    };
    if (ms4.userData.mesh) ms4.userData.mesh.material.color.setHex(0x889098);

    clickablePlanets.push(orcus, salacia, varuna, ixion, ms4);

    // Chariklo — ringed centaur ~16 AU
    const chariklo = makePlanet(planetR(0.055), moonTex, auOrbit(15.8), kepler(15.8), {
      au: 15.8,
      roughness: 0.88, segs: 12, tilt: deg(8), spin: 0.45, inc: deg(23.4) * 0.15,
      rings: true, ringColor: 0xc8b898, ringOpacity: 0.4,
      ringInner: 1.6, ringOuter: 2.35,
      ringInfo: { name: 'Chariklo rings', blurb: 'Two narrow rings · First ring system found around a small body (2013)' },
    });
    chariklo.userData.info = {
      name: 'Chariklo',
      blurb: 'Largest centaur · ~16 AU · Famous for its narrow rings',
      more: 'Icy body between Jupiter and Neptune; rings discovered via stellar occultation.',
      link: { url: 'https://science.nasa.gov/solar-system/asteroids/10199-chariklo/', label: 'NASA: Chariklo' },
    };
    if (chariklo.userData.mesh) chariklo.userData.mesh.material.color.setHex(0xb8a888);

    // Chiron — active centaur ~14 AU; possible rings/coma
    const chiron = makePlanet(planetR(0.05), mercuryTex, auOrbit(13.7), kepler(13.7), {
      au: 13.7,
      roughness: 0.9, segs: 12, tilt: deg(6), spin: 0.4, inc: deg(6.9) * 0.2,
      rings: true, ringColor: 0xa8b8c8, ringOpacity: 0.28,
      ringInner: 1.5, ringOuter: 2.1,
      ringInfo: { name: 'Chiron rings?', blurb: 'Possible ring/debris material · Also shows comet-like activity' },
      atmos: 0x88aacc,
    });
    chiron.userData.info = {
      name: 'Chiron',
      blurb: 'Centaur · ~14 AU · Sometimes active with a faint coma · Possible rings',
      more: 'Prototype centaur (1977); bridges asteroid and comet behavior.',
      link: { url: 'https://science.nasa.gov/solar-system/comets/', label: 'NASA: Comets' },
    };
    if (chiron.userData.mesh) chiron.userData.mesh.material.color.setHex(0x9aa8b0);
    clickablePlanets.push(chariklo, chiron);

    function makeRockCloud(n, color) {
      const mat = new THREE.MeshStandardMaterial({
        color, roughness: 0.72, metalness: 0.08,
        emissive: color, emissiveIntensity: 0.14,
      });
      const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), mat, n);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const dummy = new THREE.Object3D();
      const data = [];
      scene.add(mesh);
      return { mesh, dummy, data };
    }

    // Jupiter Trojans (L4 / L5 — 60° ahead & behind) — Phase SS-C denser (~2.5×)
    const TROJAN_N = 90;
    const trojans = makeRockCloud(TROJAN_N, 0xc4b8a4);
    trojans.mesh.userData.info = {
      name: 'Jupiter Trojans',
      blurb: 'Asteroids sharing Jupiter’s orbit · clustered at L4 & L5 (60° ahead and behind)',
      more: 'Two great swarms lead and trail the giant — leftovers from the early solar system.',
      link: { url: 'https://science.nasa.gov/solar-system/asteroids/', label: 'NASA: Asteroids' },
    };
    for (let i = 0; i < TROJAN_N; i++) {
      trojans.data.push({
        lag: i < TROJAN_N / 2 ? Math.PI / 3 : -Math.PI / 3,
        spread: (Math.random() - 0.5) * 0.55,
        dr: 6 + Math.random() * 22,
        y: (Math.random() - 0.5) * 9,
        size: 0.22 + Math.random() * 0.65,
        rx: Math.random() * 6,
        ry: Math.random() * 6,
      });
    }

    // Kuiper Belt beyond Neptune — Phase SS-C denser icy field (~2.3×)
    const KUIPER_N = 160;
    const kuiper = makeRockCloud(KUIPER_N, 0xd8e4ee);
    kuiper.mesh.userData.info = {
      name: 'Kuiper Belt',
      blurb: 'Icy leftovers beyond Neptune — home turf for Pluto and Arrokoth.',
      more: 'A vast disk of small worlds that never became a full planet.',
      link: { url: 'https://science.nasa.gov/solar-system/kuiper-belt/', label: 'NASA: Kuiper Belt' },
    };
    for (let i = 0; i < KUIPER_N; i++) {
      const au = 35 + Math.random() * (50 - 35);
      const sizeRoll = Math.random();
      kuiper.data.push({
        angle: Math.random() * Math.PI * 2,
        au,
        radius: auOrbit(au),
        y: (Math.random() - 0.5) * 22,
        size: sizeRoll < 0.12 ? 0.55 + Math.random() * 0.55 : 0.18 + Math.random() * 0.42,
        spin: 0.1 + Math.random() * 0.28,
        rx: Math.random() * 6,
        ry: Math.random() * 6,
      });
    }

    function makeDustBand(n, au0, au1, ySpread, color, size, info) {
      const pos = new Float32Array(n * 3);
      const data = [];
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const au = au0 + Math.random() * (au1 - au0);
        const r = auOrbit(au);
        const y = (Math.random() - 0.5) * ySpread;
        pos[i * 3] = Math.cos(a) * r;
        pos[i * 3 + 1] = y;
        pos[i * 3 + 2] = Math.sin(a) * r;
        data.push({ a, au, r, y, spin: 0.008 + Math.random() * 0.02 });
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const pts = new THREE.Points(
        geo,
        new THREE.PointsMaterial({ color, size, transparent: true, opacity: 0.5, depthWrite: false, sizeAttenuation: true })
      );
      pts.userData = { info, data };
      scene.add(pts);
      return pts;
    }
    const kuiperDust = makeDustBand(320, 34, 52, 24, 0xc8d8ea, 0.46, {
      name: 'Kuiper Belt dust',
      blurb: 'Icy grit beyond Neptune · 30–50 AU',
    });
    const zodiDust = makeDustBand(160, 0.4, 1.2, 5.5, 0xffe6c0, 0.36, {
      name: 'Zodiacal dust',
      blurb: 'Inner-system dust · sunlight scatter (zodiacal light)',
    });

    // Oort Cloud hint — thicker sparse shell, still low opacity (compressed 100–120 AU band)
    // Phase SS-C: ~2× points
    const OORT_N = 450;
    const oortPos = new Float32Array(OORT_N * 3);
    const oortData = [];
    for (let i = 0; i < OORT_N; i++) {
      const a = Math.random() * Math.PI * 2;
      const polar = (Math.random() - 0.5) * Math.PI;
      const au = 100 + Math.random() * 20;
      const r = auOrbit(au);
      const y = Math.sin(polar) * r * 0.55;
      const rr = Math.cos(polar) * r;
      oortPos[i * 3] = Math.cos(a) * rr;
      oortPos[i * 3 + 1] = y;
      oortPos[i * 3 + 2] = Math.sin(a) * rr;
      oortData.push({ a, polar, au, r, y, rr, spin: 0.0015 + Math.random() * 0.003 });
    }
    const oortGeo = new THREE.BufferGeometry();
    oortGeo.setAttribute('position', new THREE.BufferAttribute(oortPos, 3));
    const oortCloud = new THREE.Points(
      oortGeo,
      new THREE.PointsMaterial({
        color: 0xa8c4e8, size: 0.7, transparent: true, opacity: 0.22,
        depthWrite: false, sizeAttenuation: true,
      })
    );
    oortCloud.userData = {
      info: {
        name: 'Oort Cloud',
        blurb: 'Distant icy shell thought to feed long-period comets.',
        more: 'True distances span thousands of AU; shown here as a sparse outer band.',
        link: { url: 'https://science.nasa.gov/solar-system/oort-cloud/', label: 'NASA: Oort Cloud' },
      },
      data: oortData,
    };
    scene.add(oortCloud);

    // ========== Phase SS-C: Hilda asteroids (3:2 Jupiter resonance) ==========
    // Triangular swarms near ~3.9 AU, librating relative to Jupiter (L3 / ±120°)
    const HILDA_N = 54;
    const hildas = makeRockCloud(HILDA_N, 0xb8a890);
    hildas.mesh.userData.info = {
      name: 'Hilda asteroids',
      blurb: '3:2 resonance with Jupiter · triangular swarms near ~3.9 AU',
      more: 'Between the main belt and Jupiter — stable niches that never quite join the Trojans.',
      link: { url: 'https://science.nasa.gov/solar-system/asteroids/', label: 'NASA: Asteroids' },
      links: [
        { url: 'https://science.nasa.gov/solar-system/asteroids/', label: 'NASA: Asteroids' },
      ],
    };
    for (let i = 0; i < HILDA_N; i++) {
      const leg = i % 3; // three corners of the Hilda triangle
      const lag = leg === 0 ? Math.PI : (leg === 1 ? Math.PI / 3 : -Math.PI / 3);
      const au = 3.7 + Math.random() * 0.45;
      hildas.data.push({
        lag,
        spread: (Math.random() - 0.5) * 0.38,
        au,
        radius: auOrbit(au),
        y: (Math.random() - 0.5) * 6,
        size: 0.2 + Math.random() * 0.45,
        rx: Math.random() * 6,
        ry: Math.random() * 6,
      });
    }

    // ========== Phase SS-C: Centaur zone (sparse 5–30 AU) ==========
    const CENTAUR_N = 48;
    const centaurs = makeRockCloud(CENTAUR_N, 0xa8b4c0);
    centaurs.mesh.userData.info = {
      name: 'Centaur zone',
      blurb: 'Sparse icy–rocky wanderers between Jupiter and Neptune · ~5–30 AU',
      more: 'Unstable bridges between the asteroid belt and the Kuiper Belt — Chariklo and Chiron live here.',
      link: { url: 'https://science.nasa.gov/solar-system/asteroids/', label: 'NASA: Asteroids' },
      links: [
        { url: 'https://science.nasa.gov/solar-system/asteroids/', label: 'NASA: Asteroids' },
        { url: 'https://science.nasa.gov/solar-system/comets/', label: 'NASA: Comets / icy bodies' },
      ],
    };
    for (let i = 0; i < CENTAUR_N; i++) {
      const au = 5 + Math.random() * 25;
      centaurs.data.push({
        angle: Math.random() * Math.PI * 2,
        au,
        radius: auOrbit(au),
        y: (Math.random() - 0.5) * (8 + au * 0.35),
        size: 0.22 + Math.random() * 0.48,
        spin: 0.08 + Math.random() * 0.2,
        rx: Math.random() * 6,
        ry: Math.random() * 6,
      });
    }

    // ========== COMETS (few elliptical visitors) ==========
    const comets = [];
    function makeComet(spec) {
      const g = new THREE.Group();
      const nucleus = new THREE.Mesh(
        new THREE.IcosahedronGeometry(spec.nucSize || 0.55, 0),
        new THREE.MeshStandardMaterial({
          color: spec.color || 0xdde8f0, roughness: 0.85, metalness: 0.05,
          emissive: spec.color || 0xaaccff, emissiveIntensity: 0.25,
        })
      );
      g.add(nucleus);
      const comaN = spec.comaN || 48;
      const cpos = new Float32Array(comaN * 3);
      for (let i = 0; i < comaN; i++) {
        const ra = Math.random() * Math.PI * 2;
        const rr2 = (Math.random() ** 0.6) * (spec.comaR || 2.4);
        cpos[i * 3] = Math.cos(ra) * rr2;
        cpos[i * 3 + 1] = (Math.random() - 0.5) * rr2 * 0.6;
        cpos[i * 3 + 2] = Math.sin(ra) * rr2;
      }
      const comaGeo = new THREE.BufferGeometry();
      comaGeo.setAttribute('position', new THREE.BufferAttribute(cpos, 3));
      const coma = new THREE.Points(
        comaGeo,
        new THREE.PointsMaterial({
          color: spec.comaColor || 0xc8e8ff, size: 0.55, transparent: true,
          opacity: 0.55, depthWrite: false, sizeAttenuation: true,
        })
      );
      g.add(coma);
      g.userData = {
        info: {
          name: spec.name,
          blurb: spec.blurb,
          more: spec.more,
          link: spec.link,
          links: spec.links,
        },
        a: spec.a,
        e: spec.e,
        angle: spec.angle || Math.random() * Math.PI * 2,
        speed: spec.speed || 0.08,
        inc: spec.inc || 0,
        yOff: spec.yOff || 0,
        periArg: spec.periArg || 0,
      };
      const r0 = spec.a * (1 - spec.e * spec.e) / (1 + spec.e * Math.cos(g.userData.angle));
      g.userData.au = r0;
      g.userData.orbitRadius = auOrbit(r0);
      scene.add(g);
      comets.push(g);
      return g;
    }
    const halley = makeComet({
      name: '1P/Halley',
      blurb: 'Famous periodic comet · ~75.3 yr · Phase 2: epoch M from 1986 perihelion · Nucleus + icy coma',
      a: 17.834, e: 0.96714, speed: 0.035, angle: 0.8, inc: deg(162.26) * 0.12,
      periArg: deg(111.33),
      color: 0xd0e8f8, comaColor: 0xb0d8ff, nucSize: 0.5, comaR: 3.2, comaN: 56,
    });
    // Last perihelion ~1986-02-09 (JD 2446470.5); n ≈ 360/27530 deg/day
    halley.userData.ephemeris = true;
    halley.userData.elements = {
      a: 17.834, e: 0.96714, i_deg: 162.26 * 0.12, // display i softened
      node_deg: 58.42, peri_deg: 111.33,
      M0_deg: 0, n_deg: 360 / 27530,
      epoch_jd: 2446470.5, // perihelion → M=0
    };

    const neowise = makeComet({
      name: 'C/2020 F3 (NEOWISE)',
      blurb: 'Bright 2020 sungrazer · Phase 2: epoch M from 2020 perihelion · Display a compressed',
      a: 8.5, e: 0.999, speed: 0.055, angle: 2.4, inc: deg(128.9) * 0.1,
      periArg: deg(37.3),
      color: 0xffe8c0, comaColor: 0xffd090, nucSize: 0.42, comaR: 2.6, comaN: 44,
    });
    // Perihelion 2020-07-03 (JD 2459033.9); display a kept compressed for visibility
    neowise.userData.ephemeris = true;
    neowise.userData.elements = {
      a: 8.5, e: 0.9992, i_deg: 128.9 * 0.1,
      node_deg: 61.0, peri_deg: 37.3,
      M0_deg: 0, n_deg: 360 / (365.25 * Math.pow(8.5, 1.5)),
      epoch_jd: 2459033.9,
    };
    // ʻOumuamua — thin rod interstellar visitor (real object; hyperbolic path stylized)
    const oumuamua = new THREE.Group();
    const rod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.18, 2.6, 6),
      new THREE.MeshStandardMaterial({
        color: 0xc8b090, roughness: 0.7, metalness: 0.15,
        emissive: 0x443322, emissiveIntensity: 0.2,
      })
    );
    rod.rotation.z = Math.PI / 2;
    oumuamua.add(rod);
    oumuamua.userData = {
      info: {
        name: 'ʻOumuamua',
        blurb: '1I/ʻOumuamua · First known interstellar visitor (2017) · Elongated · Hyperbolic path stylized',
      },
      a: 12, e: 1.2,
      angle: 5.1, speed: 0.07, inc: 0.35, yOff: 6, periArg: 1.2,
      hyperbolic: true,
      au: 14,
      orbitRadius: auOrbit(14),
    };
    scene.add(oumuamua);
    comets.push(oumuamua);

    // 67P/Churyumov–Gerasimenko — rubber-duck contact binary (Rosetta)
    {
      const g67 = new THREE.Group();
      const duckMat = new THREE.MeshStandardMaterial({
        color: 0x6a6054, roughness: 0.9, metalness: 0.04,
        emissive: 0x2a2418, emissiveIntensity: 0.22,
      });
      const big = new THREE.Mesh(new THREE.SphereGeometry(0.48, 10, 8), duckMat);
      const small = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), duckMat.clone());
      big.position.set(-0.28, 0.05, 0);
      big.scale.set(1.2, 0.75, 0.95);
      small.position.set(0.42, 0.12, 0.05);
      small.scale.set(1.0, 0.7, 0.85);
      g67.add(big, small);
      const comaN = 40;
      const cpos = new Float32Array(comaN * 3);
      for (let i = 0; i < comaN; i++) {
        const ra = Math.random() * Math.PI * 2;
        const rr2 = (Math.random() ** 0.6) * 2.2;
        cpos[i * 3] = Math.cos(ra) * rr2;
        cpos[i * 3 + 1] = (Math.random() - 0.5) * rr2 * 0.55;
        cpos[i * 3 + 2] = Math.sin(ra) * rr2;
      }
      const comaGeo = new THREE.BufferGeometry();
      comaGeo.setAttribute('position', new THREE.BufferAttribute(cpos, 3));
      g67.add(new THREE.Points(
        comaGeo,
        new THREE.PointsMaterial({
          color: 0xc8d8e8, size: 0.45, transparent: true,
          opacity: 0.5, depthWrite: false, sizeAttenuation: true,
        })
      ));
      g67.userData = {
        info: {
          name: '67P/Churyumov–Gerasimenko',
          blurb: 'Rubber-duck contact-binary comet · Short-period · Rosetta orbited 2014–16',
          more: 'Two lobes joined at a neck; Philae landed on the nucleus.',
          link: { url: 'https://science.nasa.gov/solar-system/comets/67p-churyumov-gerasimenko/', label: 'NASA: 67P' },
          links: [{ url: 'https://www.esa.int/Science_Exploration/Space_Science/Rosetta', label: 'ESA: Rosetta' }],
        },
        a: 3.46, e: 0.641, angle: 1.9, speed: 0.045,
        inc: deg(7.04) * 0.15, yOff: 1.5, periArg: deg(12.8),
      };
      const r0 = g67.userData.a * (1 - g67.userData.e * g67.userData.e) / (1 + g67.userData.e * Math.cos(g67.userData.angle));
      g67.userData.au = r0;
      g67.userData.orbitRadius = auOrbit(r0);
      scene.add(g67);
      comets.push(g67);
    }

    // 2I/Borisov — interstellar comet (hyperbolic)
    {
      const borisov = makeComet({
        name: '2I/Borisov',
        blurb: 'Interstellar comet · Hyperbolic visitor (2019) · Second known interstellar object',
        more: 'Actively outgassing — unlike ʻOumuamua — on a one-way path through the solar system.',
        link: { url: 'https://science.nasa.gov/solar-system/comets/2i-borisov/', label: 'NASA: 2I/Borisov' },
        a: 10, e: 0.92, speed: 0.065, angle: 3.7, inc: 0.4,
        periArg: 0.8, yOff: -4,
        color: 0xd0e0f0, comaColor: 0xb8d0ff, nucSize: 0.38, comaR: 2.4, comaN: 40,
      });
      // Switch to hyperbolic after makeComet init (elliptical bootstrap avoids NaN r0)
      borisov.userData.hyperbolic = true;
      borisov.userData.e = 1.15;
      borisov.userData.a = 10;
      {
        const ud = borisov.userData;
        let rAu = Math.max(2.5, ud.a * (ud.e * ud.e - 1) / (1 + ud.e * Math.cos(ud.angle)));
        ud.au = rAu;
        ud.orbitRadius = auOrbit(rAu);
      }
    }

    // Phase SS-A: more famous named comets
    makeComet({
      name: '2P/Encke',
      blurb: 'Short-period comet · ~3.3 yr · Parent of the Taurids',
      more: 'Shortest classical period among numbered comets; often near the Sun.',
      link: { url: 'https://science.nasa.gov/solar-system/comets/', label: 'NASA: Comets' },
      a: 2.21, e: 0.85, speed: 0.07, angle: 1.1, inc: deg(11.8) * 0.15,
      periArg: deg(186.5),
      color: 0xd8e8f0, comaColor: 0xc0d8ff, nucSize: 0.36, comaR: 2.0, comaN: 36,
    });
    makeComet({
      name: '9P/Tempel 1',
      blurb: 'Jupiter-family comet · Deep Impact smash (2005) · Stardust-NExT revisit',
      more: 'NASA slammed an impactor into its nucleus to probe subsurface ice.',
      link: { url: 'https://science.nasa.gov/mission/deep-impact/', label: 'NASA: Deep Impact' },
      a: 3.12, e: 0.51, speed: 0.048, angle: 2.8, inc: deg(10.5) * 0.15,
      periArg: deg(179.3),
      color: 0xd0d8e0, comaColor: 0xb8cce0, nucSize: 0.4, comaR: 2.2, comaN: 40,
    });
    makeComet({
      name: '81P/Wild 2',
      blurb: 'Jupiter-family comet · Stardust sample return (2006)',
      more: 'First comet with returned coma grains — wild mineral mix.',
      link: { url: 'https://science.nasa.gov/mission/stardust/', label: 'NASA: Stardust' },
      a: 3.45, e: 0.54, speed: 0.042, angle: 4.2, inc: deg(3.2) * 0.2,
      periArg: deg(41.7),
      color: 0xe0e8f0, comaColor: 0xc8dcf0, nucSize: 0.38, comaR: 2.1, comaN: 38,
    });
    makeComet({
      name: 'Hale–Bopp',
      blurb: 'Great Comet of 1997 · Long-period · Spectacular naked-eye show',
      more: 'Display orbit compressed; true period ~2,500+ years.',
      link: { url: 'https://science.nasa.gov/solar-system/comets/', label: 'NASA: Comets' },
      a: 22, e: 0.995, speed: 0.028, angle: 0.5, inc: deg(89.4) * 0.08,
      periArg: deg(130.6), yOff: 3.5,
      color: 0xfff0d0, comaColor: 0xffe0a0, nucSize: 0.55, comaR: 3.8, comaN: 64,
    });

    // Ida’s moon Dactyl (tiny)
    addMoon(ida, {
      name: 'Dactyl',
      blurb: 'Tiny moon of Ida · Discovered in Galileo images (1993)',
      more: 'Only ~1.4 km across — proof asteroids can have satellites.',
      link: { url: 'https://science.nasa.gov/solar-system/asteroids/243-ida/', label: 'NASA: Ida' },
      size: 0.16,
      radius: 2.4,
      speed: 1.1,
      angle: 0.5,
      tilt: 0.4,
      color: 0xc8b898,
      lumpy: true,
      segs: 6,
    });

    // Phase SS-A: Didymos moon Dimorphos (DART target)
    addMoon(didymos, {
      name: 'Dimorphos',
      blurb: 'Moon of Didymos · DART kinetic-impact target (2022)',
      more: 'First object whose orbit humans deliberately changed.',
      link: { url: 'https://science.nasa.gov/mission/dart/', label: 'NASA: DART' },
      size: 0.22,
      radius: 2.1,
      speed: 1.2,
      angle: 1.4,
      tilt: 0.5,
      color: 0x9a9080,
      lumpy: true,
      segs: 8,
    });

    // Milky Way band — distant, tilted, not a diagram ring
    const mwPos = [];
    for (let i = 0; i < 280; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 700 + Math.random() * 420;
      const y = (Math.random() - 0.5) * 70 * (0.25 + Math.abs(Math.sin(a * 2)));
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const tilt = 0.55;
      mwPos.push(x, y * Math.cos(tilt) - z * Math.sin(tilt), y * Math.sin(tilt) + z * Math.cos(tilt));
    }
    const mwGeo = new THREE.BufferGeometry();
    mwGeo.setAttribute('position', new THREE.Float32BufferAttribute(mwPos, 3));
    const milkyWay = new THREE.Points(
      mwGeo,
      new THREE.PointsMaterial({ color: 0xc4d0f0, size: 0.9, transparent: true, opacity: 0.28, depthWrite: false })
    );
    milkyWay.userData.info = { name: 'Milky Way', blurb: 'Our galaxy · edge-on band of distant stars' };
    scene.add(milkyWay);

    // Shared craft materials (reuse to keep draw-call / GPU cost sane)
    const craftMats = {
      silver: new THREE.MeshStandardMaterial({ color: 0xd8dce0, metalness: 0.65, roughness: 0.32 }),
      silverDark: new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.55, roughness: 0.4 }),
      blackFoil: new THREE.MeshStandardMaterial({ color: 0x1a1a1e, metalness: 0.7, roughness: 0.35 }),
      goldMirror: new THREE.MeshStandardMaterial({
        color: 0xd4a017, metalness: 0.92, roughness: 0.18,
        emissive: 0x664400, emissiveIntensity: 0.32, side: THREE.DoubleSide,
      }),
      kapton: new THREE.MeshStandardMaterial({
        color: 0xc4a070, metalness: 0.35, roughness: 0.55, side: THREE.DoubleSide,
      }),
      kaptonSilver: new THREE.MeshStandardMaterial({
        color: 0xc8c4bc, metalness: 0.45, roughness: 0.48, side: THREE.DoubleSide,
      }),
      whiteDish: new THREE.MeshStandardMaterial({
        color: 0xf2f2f5, metalness: 0.35, roughness: 0.45, side: THREE.DoubleSide,
      }),
      solarBlue: new THREE.MeshStandardMaterial({
        color: 0x1a3a8a, metalness: 0.35, roughness: 0.25,
        emissive: 0x0a1a44, emissiveIntensity: 0.35, side: THREE.DoubleSide,
      }),
      solarDark: new THREE.MeshStandardMaterial({
        color: 0x0e2244, metalness: 0.4, roughness: 0.28,
        emissive: 0x081428, emissiveIntensity: 0.25, side: THREE.DoubleSide,
      }),
      boomGray: new THREE.MeshStandardMaterial({ color: 0x888890, metalness: 0.5, roughness: 0.45 }),
      goldPlate: new THREE.MeshStandardMaterial({
        color: 0xd4af37, metalness: 0.85, roughness: 0.25,
        emissive: 0x553300, emissiveIntensity: 0.2,
      }),
      baffleBlack: new THREE.MeshStandardMaterial({ color: 0x111114, metalness: 0.2, roughness: 0.85 }),
      busGray: new THREE.MeshStandardMaterial({ color: 0xc8ccd0, metalness: 0.55, roughness: 0.38 }),
      pianoBlack: new THREE.MeshStandardMaterial({ color: 0x121214, metalness: 0.75, roughness: 0.28 }),
      foilGold: new THREE.MeshStandardMaterial({
        color: 0xc0a060, metalness: 0.7, roughness: 0.3,
        emissive: 0x443300, emissiveIntensity: 0.15,
      }),
      starBody: new THREE.MeshStandardMaterial({ color: 0x2a2a30, metalness: 0.55, roughness: 0.4 }),
      issWhite: new THREE.MeshStandardMaterial({ color: 0xe8e8ec, metalness: 0.55, roughness: 0.35 }),
      issTruss: new THREE.MeshStandardMaterial({ color: 0xa8aeb8, metalness: 0.6, roughness: 0.4 }),
      roverBody: new THREE.MeshStandardMaterial({ color: 0xc4b89a, metalness: 0.35, roughness: 0.55 }),
      roverWheel: new THREE.MeshStandardMaterial({ color: 0x333338, metalness: 0.4, roughness: 0.6 }),
      roverWhite: new THREE.MeshStandardMaterial({ color: 0xe8e4dc, metalness: 0.3, roughness: 0.5 }),
    };

    function makeCraft(name, blurb, build, extra) {
      const g = new THREE.Group();
      build(g);
      g.userData.info = Object.assign({ name, blurb }, extra || {});
      scene.add(g);
      return g;
    }

    function buildVoyagerLike(g, tint) {
      const busMat = craftMats.busGray;
      const bus = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.5, 0.55), busMat);
      g.add(bus);
      // Large HGA — parabolic-ish dish (half-sphere + rim)
      const dish = new THREE.Mesh(
        new THREE.SphereGeometry(0.78, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.48),
        craftMats.whiteDish
      );
      dish.rotation.x = Math.PI;
      dish.position.set(0, 0.55, 0.05);
      g.add(dish);
      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(0.78, 0.035, 8, 28),
        craftMats.silverDark
      );
      rim.rotation.x = Math.PI / 2;
      rim.position.copy(dish.position);
      g.add(rim);
      // Feed horn
      const feed = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.07, 0.35, 8), craftMats.silverDark);
      feed.position.set(0, 0.25, 0.05);
      g.add(feed);
      // RTG on boom (−X)
      const rtgBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.6, 6), craftMats.boomGray);
      rtgBoom.rotation.z = Math.PI / 2;
      rtgBoom.position.set(-1.0, -0.05, 0);
      g.add(rtgBoom);
      for (let i = 0; i < 3; i++) {
        const fin = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.1, 10), craftMats.silverDark);
        fin.rotation.z = Math.PI / 2;
        fin.position.set(-1.55 - i * 0.18, -0.05, 0);
        g.add(fin);
      }
      // Long magnetometer boom (+X)
      const magBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 3.4, 6), craftMats.boomGray);
      magBoom.rotation.z = Math.PI / 2;
      magBoom.position.set(1.9, 0.05, 0);
      g.add(magBoom);
      const magTip = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), craftMats.silver);
      magTip.position.set(3.55, 0.05, 0);
      g.add(magTip);
      // Science instrument cluster
      const sci = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.35), craftMats.silverDark);
      sci.position.set(0.15, -0.15, 0.45);
      g.add(sci);
      const scan = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.3, 8), craftMats.baffleBlack);
      scan.rotation.x = Math.PI / 2;
      scan.position.set(0.15, -0.05, 0.65);
      g.add(scan);
      // Golden Record plaque
      const record = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.02), craftMats.goldPlate);
      record.position.set(0.32, 0.05, -0.28);
      g.add(record);
      if (tint) {
        bus.material = busMat.clone();
        bus.material.color.setHex(tint);
      }
      g.scale.setScalar(1.25);
    }

    const hubble = makeCraft('Hubble Space Telescope', 'LEO observatory since 1990 — UV, visible, and near-IR views of the cosmos.', (g) => {
      // Long silver tube
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 2.15, 14), craftMats.silver);
      g.add(tube);
      // Black baffles / aperture rings
      for (const y of [-0.95, -0.55, 0.55, 0.95]) {
        const baffle = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.035, 6, 20), craftMats.baffleBlack);
        baffle.rotation.x = Math.PI / 2;
        baffle.position.y = y;
        g.add(baffle);
      }
      // Aperture door hint (slightly open)
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.06, 0.35), craftMats.baffleBlack);
      door.position.set(0.15, 1.15, 0.28);
      door.rotation.x = -0.55;
      g.add(door);
      // Aft equipment section
      const aft = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.45, 12), craftMats.silverDark);
      aft.position.y = -1.2;
      g.add(aft);
      // TWO blue solar wings (port / starboard)
      for (const side of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.045, 0.75), craftMats.solarBlue);
        wing.position.set(side * 1.55, 0.1, 0);
        g.add(wing);
        const boom = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.06, 0.12), craftMats.boomGray);
        boom.position.set(side * 0.45, 0.1, 0);
        g.add(boom);
      }
      g.scale.setScalar(1.15);
    });
    hubble.userData.angle = 0.4;
    hubble.userData.radius = earth.userData.radius + 2.8;
    hubble.userData.speed = 0.7;
    hubble.userData.yOff = 2.2;
    hubble.userData.info.more = 'NASA/ESA/CSA flagship that reshaped deep-field astronomy.';
    hubble.userData.info.link = { url: 'https://science.nasa.gov/mission/hubble/', label: 'NASA: Hubble' };

    const jwst = makeCraft('James Webb Space Telescope', 'Sun–Earth L2 observatory with a gold hexagonal mirror — infrared since 2021.', (g) => {
      // 18 hexagonal gold mirror segments (center + 2 rings; center slot empty → 18)
      const segR = 0.2;
      const hexH = 0.045;
      const size = segR; // flat-top hex lattice size = circumradius
      const axial = [];
      // ring 1
      [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]].forEach((p) => axial.push(p));
      // ring 2
      [[2, 0], [1, 1], [0, 2], [-1, 2], [-2, 2], [-2, 1],
       [-2, 0], [-1, -1], [0, -2], [1, -2], [2, -2], [2, -1]].forEach((p) => axial.push(p));
      const mirrorG = new THREE.Group();
      axial.forEach(([q, r]) => {
        const x = size * (3 / 2 * q);
        const y = size * (Math.sqrt(3) / 2 * q + Math.sqrt(3) * r);
        const seg = new THREE.Mesh(
          new THREE.CylinderGeometry(segR * 0.96, segR * 0.96, hexH, 6),
          craftMats.goldMirror
        );
        seg.rotation.y = Math.PI / 6; // flat-top alignment
        seg.position.set(x, y, 0);
        mirrorG.add(seg);
      });
      mirrorG.position.z = 0.55;
      g.add(mirrorG);
      // ISIM / backplane hint behind mirrors
      const backplane = new THREE.Mesh(
        new THREE.BoxGeometry(1.55, 1.45, 0.08),
        craftMats.baffleBlack
      );
      backplane.position.z = 0.48;
      g.add(backplane);
      // Multi-layer kite/diamond sunshield (5 thin planes, larger than mirror)
      const shieldLayers = 5;
      for (let i = 0; i < shieldLayers; i++) {
        const t = i / (shieldLayers - 1);
        const w = 3.6 + t * 0.35;
        const d = 2.0 + t * 0.2;
        const layer = new THREE.Mesh(
          new THREE.PlaneGeometry(w, d),
          i % 2 === 0 ? craftMats.kapton : craftMats.kaptonSilver
        );
        // Diamond / kite orientation
        layer.rotation.z = Math.PI / 4;
        layer.rotation.x = -0.08;
        layer.position.set(0, -0.15, -0.15 - i * 0.055);
        g.add(layer);
      }
      // Spacecraft bus below shield
      const bus = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.45, 0.55), craftMats.busGray);
      bus.position.set(0, -1.35, -0.35);
      g.add(bus);
      // Thin struts from bus to shield / mirror
      for (const sx of [-0.55, 0.55]) {
        const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.5, 5), craftMats.boomGray);
        strut.position.set(sx * 0.5, -0.55, 0.05);
        strut.rotation.z = sx > 0 ? -0.35 : 0.35;
        strut.rotation.x = 0.45;
        g.add(strut);
      }
      // Tower to mirror
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.9, 6), craftMats.boomGray);
      tower.position.set(0, 0.15, 0.25);
      tower.rotation.x = 0.9;
      g.add(tower);
      g.scale.setScalar(1.35);
    });

    jwst.userData.info.more = 'Peers through dust to early galaxies, exoplanet atmospheres, and star nurseries.';
    jwst.userData.info.link = { url: 'https://science.nasa.gov/mission/webb/', label: 'NASA: Webb' };

    const voyager = makeCraft('Voyager 1', 'Farthest human-made object — now in interstellar space (1977–).', (g) => {
      buildVoyagerLike(g, null);
    });
    // Approx ecliptic lon/lat + AU as of ~2025–2026 (slow outward crawl)
    voyager.userData.ephemerisProbe = true;
    voyager.userData.eclLonDeg = 256; // toward Ophiuchus / N ecliptic
    voyager.userData.eclLatDeg = 35;
    voyager.userData.au0 = 166;
    voyager.userData.auRatePerYear = 3.5; // ~AU/yr outward
    voyager.userData.auEpochMs = Date.UTC(2025, 0, 1);
    voyager.userData.au = 166;
    voyager.userData.radius = auOrbit(166);
    voyager.userData.orbitRadius = auOrbit(166);
    voyager.userData.speed = 0;
    voyager.userData.yOff = 0;
    voyager.userData.info.blurb = 'Farthest human-made object · Interstellar · ~166 AU (approx 2025–26 sky dir) · 1977–';
    voyager.userData.info.more = 'Golden Record carrier still phoning home from beyond the heliopause.';
    voyager.userData.info.link = { url: 'https://science.nasa.gov/mission/voyager/', label: 'NASA: Voyager' };

    const voyager2 = makeCraft('Voyager 2', 'Twin of Voyager 1 — only craft to visit Uranus and Neptune.', (g) => {
      buildVoyagerLike(g, 0xc8c8d0);
    });
    voyager2.userData.ephemerisProbe = true;
    voyager2.userData.eclLonDeg = 300; // southern / Pavo-ish
    voyager2.userData.eclLatDeg = -58;
    voyager2.userData.au0 = 139;
    voyager2.userData.auRatePerYear = 3.1;
    voyager2.userData.auEpochMs = Date.UTC(2025, 0, 1);
    voyager2.userData.au = 139;
    voyager2.userData.radius = auOrbit(139);
    voyager2.userData.orbitRadius = auOrbit(139);
    voyager2.userData.speed = 0;
    voyager2.userData.yOff = 0;
    voyager2.userData.info.blurb = 'Twin of Voyager 1 · Only craft to visit Uranus & Neptune · ~139 AU (approx 2025–26) · 1977–';
    voyager2.userData.info.more = 'Still returning data from the southern interstellar sky.';
    voyager2.userData.info.link = { url: 'https://science.nasa.gov/mission/voyager/', label: 'NASA: Voyager' };

    const newHorizons = makeCraft('New Horizons', 'Pluto flyby 2015 · Kuiper Belt · Arrokoth 2019.', (g) => {
      // Piano-black / triangular foil bus
      const bus = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.38, 1.05), craftMats.pianoBlack);
      g.add(bus);
      const foilA = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.06, 0.55), craftMats.foilGold);
      foilA.position.set(0, 0.22, -0.15);
      foilA.rotation.z = 0.15;
      g.add(foilA);
      // Triangular foil panel
      const triGeo = new THREE.BufferGeometry();
      const triVerts = new Float32Array([
        -0.55, 0.05, -0.55,
        0.55, 0.05, -0.55,
        0.0, 0.35, 0.15,
      ]);
      triGeo.setAttribute('position', new THREE.BufferAttribute(triVerts, 3));
      triGeo.setIndex([0, 1, 2]);
      triGeo.computeVertexNormals();
      const tri = new THREE.Mesh(triGeo, craftMats.foilGold);
      g.add(tri);
      // Large HGA dish
      const anten = new THREE.Mesh(
        new THREE.SphereGeometry(0.62, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
        craftMats.whiteDish
      );
      anten.rotation.x = Math.PI;
      anten.position.set(0, 0.42, 0.15);
      g.add(anten);
      // RTG
      const rtgBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.1, 6), craftMats.boomGray);
      rtgBoom.rotation.z = Math.PI / 2;
      rtgBoom.position.set(-0.85, 0, 0);
      g.add(rtgBoom);
      const rtg = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.35, 10), craftMats.silverDark);
      rtg.rotation.z = Math.PI / 2;
      rtg.position.set(-1.35, 0, 0);
      g.add(rtg);
      g.scale.setScalar(1.2);
    });
    newHorizons.userData.ephemerisProbe = true;
    newHorizons.userData.eclLonDeg = 285; // Sagittarius / Pluto flyby direction
    newHorizons.userData.eclLatDeg = 2;
    newHorizons.userData.au0 = 60;
    newHorizons.userData.auRatePerYear = 2.9;
    newHorizons.userData.auEpochMs = Date.UTC(2025, 0, 1);
    newHorizons.userData.au = 60;
    newHorizons.userData.radius = auOrbit(60);
    newHorizons.userData.orbitRadius = auOrbit(60);
    newHorizons.userData.speed = 0;
    newHorizons.userData.yOff = 0;
    newHorizons.userData.info.blurb = 'Pluto flyby 2015 · Kuiper Belt · Arrokoth 2019 · ~60 AU (approx 2025–26 sky dir)';
    newHorizons.userData.info.more = 'Still exploring the Kuiper Belt after the historic Pluto encounter.';
    newHorizons.userData.info.link = { url: 'https://science.nasa.gov/mission/new-horizons/', label: 'NASA: New Horizons' };

    // Psyche SPACECRAFT (distinct from asteroid Psyche) — en route / near asteroid
    const psycheCraft = makeCraft(
      'Psyche spacecraft',
      'NASA orbiter en route to metal-rich asteroid Psyche — huge circular solar arrays.',
      (g) => {
        const bus = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.55, 1.1), craftMats.busGray);
        g.add(bus);
        // Hall thrusters (rear)
        for (const side of [-1, 1]) {
          const thr = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.22, 10), craftMats.baffleBlack);
          thr.rotation.x = Math.PI / 2;
          thr.position.set(side * 0.18, -0.05, -0.7);
          g.add(thr);
        }
        // Two huge circular solar arrays (hallmark)
        for (const side of [-1, 1]) {
          const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.4, 6), craftMats.boomGray);
          boom.rotation.z = Math.PI / 2;
          boom.position.set(side * 1.0, 0, 0);
          g.add(boom);
          const disk = new THREE.Mesh(new THREE.CircleGeometry(1.15, 28), craftMats.solarBlue);
          disk.position.set(side * 2.05, 0, 0);
          disk.rotation.y = Math.PI / 2;
          g.add(disk);
          const rim = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.03, 6, 28), craftMats.silverDark);
          rim.position.copy(disk.position);
          rim.rotation.y = Math.PI / 2;
          g.add(rim);
        }
        // High-gain dish
        const dish = new THREE.Mesh(
          new THREE.SphereGeometry(0.35, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
          craftMats.whiteDish
        );
        dish.rotation.x = Math.PI * 0.85;
        dish.position.set(0, 0.45, 0.15);
        g.add(dish);
        g.scale.setScalar(1.3);
      },
      {
        more: 'Solar-electric Hall thrusters cruise toward the asteroid belt metal world.',
        link: { url: 'https://science.nasa.gov/mission/psyche/', label: 'NASA: Psyche' },
      }
    );
    const psycheAsteroid = namedBelt.find((a) => a.userData?.info?.name === 'Psyche') || null;
    psycheCraft.userData.followPsycheAsteroid = true;
    psycheCraft.userData.speed = 0;
    psycheCraft.userData.yOff = 2.4;

    const geoSats = [];
    const geoNames = [
      {
        name: 'GOES-East',
        blurb: 'NOAA geostationary weather sat ~36,000 km above the Americas.',
        more: 'Watches storms, wildfires, and space weather in near-real time.',
        link: { url: 'https://www.nesdis.noaa.gov/our-satellites/currently-flying/goes-r-series', label: 'NOAA: GOES' },
      },
      {
        name: 'Intelsat-40',
        blurb: 'GEO communications satellite for TV and data relay.',
        more: 'Commercial bent-pipe coverage — not a SpaceX craft.',
      },
      {
        name: 'GPS IIF-12',
        blurb: 'Navigation constellation bird (MEO; shown high for visibility).',
        more: 'Part of the global timing and positioning network.',
        link: { url: 'https://www.gps.gov/systems/gps/', label: 'GPS.gov' },
      },
      {
        name: 'TESS',
        blurb: 'NASA exoplanet hunter on a highly elliptical Earth orbit.',
        more: 'Surveys nearby stars for transiting planets across the whole sky.',
        link: { url: 'https://science.nasa.gov/mission/tess/', label: 'NASA: TESS' },
      },
    ];
    for (let i = 0; i < geoNames.length; i++) {
      const sat = new THREE.Group();
      const nm = geoNames[i].name;
      if (nm === 'TESS') {
        // Wide-field camera array — four barrel cameras on a bus
        const bus = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.4, 0.7), craftMats.busGray);
        sat.add(bus);
        for (let c = 0; c < 4; c++) {
          const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.45, 10), craftMats.baffleBlack);
          barrel.rotation.x = Math.PI / 2;
          const ox = (c % 2 ? 0.14 : -0.14);
          const oy = (c < 2 ? 0.12 : -0.12);
          barrel.position.set(ox, oy, 0.45);
          sat.add(barrel);
        }
        for (const side of [-1, 1]) {
          const wing = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.04, 0.55), craftMats.solarBlue);
          wing.position.set(side * 1.15, 0, 0);
          sat.add(wing);
        }
        sat.scale.setScalar(1.15);
      } else if (nm === 'GOES-East') {
        // Weather sat: solar wing + Earth-facing instrument suite
        const bus = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.55, 0.65), craftMats.silver);
        sat.add(bus);
        const wing = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.05, 0.85), craftMats.solarBlue);
        wing.position.set(1.7, 0, 0);
        sat.add(wing);
        const boom = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.08, 0.12), craftMats.boomGray);
        boom.position.set(0.5, 0, 0);
        sat.add(boom);
        // Earth-facing instrument (ABI-ish)
        const inst = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.35, 12), craftMats.baffleBlack);
        inst.rotation.x = Math.PI / 2;
        inst.position.set(0, 0, 0.45);
        sat.add(inst);
        const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.08, 12), craftMats.silverDark);
        shade.rotation.x = Math.PI / 2;
        shade.position.set(0, 0, 0.28);
        sat.add(shade);
        sat.scale.setScalar(1.1);
      } else {
        sat.add(new THREE.Mesh(
          new THREE.BoxGeometry(0.7, 0.35, 0.5),
          craftMats.silver
        ));
        const w = new THREE.Mesh(
          new THREE.BoxGeometry(2.2, 0.04, 0.7),
          craftMats.solarBlue
        );
        sat.add(w);
      }
      sat.userData = {
        angle: (i / geoNames.length) * Math.PI * 2,
        radius: earth.userData.radius * 2.55 + (i % 2) * 1.1,
        speed: 0.22 + i * 0.02,
        yOff: (i % 2 ? 1.2 : -1.0),
        info: geoNames[i],
      };
      scene.add(sat);
      geoSats.push(sat);
    }

    const crafts = [hubble, jwst, voyager, voyager2, newHorizons, psycheCraft];

    // ========== SPACE STATION (near Earth) — ISS-like ==========
    const station = new THREE.Group();
    // Central truss
    const truss = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.18, 0.22), craftMats.issTruss);
    station.add(truss);
    // Pressurized modules along truss / hub
    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(0.38, 0.38, 1.6, 10),
      craftMats.issWhite
    );
    core.rotation.z = Math.PI / 2;
    station.add(core);
    for (const z of [-0.55, 0.55]) {
      const mod = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.28, 1.0, 8),
        craftMats.issWhite
      );
      mod.position.set(0, 0, z);
      station.add(mod);
    }
    // Node / docking
    const node = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8), craftMats.silverDark);
    node.position.set(-0.9, 0, 0);
    station.add(node);
    // Solar arrays on truss ends (four panels)
    for (const side of [-1, 1]) {
      for (const yy of [-0.55, 0.55]) {
        const panel = new THREE.Mesh(
          new THREE.BoxGeometry(2.4, 0.06, 0.95),
          craftMats.solarBlue
        );
        panel.position.set(side * 2.55, yy, 0);
        station.add(panel);
      }
      const stub = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.1), craftMats.issTruss);
      stub.position.set(side * 1.4, 0, 0);
      station.add(stub);
    }
    // Radiators
    for (const side of [-1, 1]) {
      const rad = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.04, 0.55), craftMats.silver);
      rad.position.set(side * 0.8, -0.45, 0.35);
      station.add(rad);
    }
    station.scale.setScalar(1.35);
    station.userData = {
      angle: 1.2, radius: earth.userData.radius + 3.4, speed: 0.55,
      info: {
        name: 'Orbital Station',
        blurb: 'Crew habitat and docking hub in low Earth orbit (~400 km class).',
        more: 'Solar arrays, research modules, and visiting cargo craft keep the lights on.',
        links: [
          { url: 'https://www.spacex.com/', label: 'SpaceX' },
          { url: 'https://www.spacex.com/updates/', label: 'SpaceX Updates' },
        ],
      }
    };
    scene.add(station);

    // ========== SPACEX-STYLE SATELLITES (Starlink-inspired) ==========
    const satellites = [];
    const satCatalog = [
      {
        name: 'Starlink-1042',
        blurb: 'Ku/Ka broadband bird in ~550 km LEO — SpaceX mega-constellation.',
        more: 'Flat-sat design with a single solar wing and phased-array antennas.',
        links: [
          { url: 'https://www.starlink.com/', label: 'Starlink' },
          { url: 'https://www.spacex.com/', label: 'SpaceX' },
        ],
      },
      {
        name: 'Starlink-2188',
        blurb: 'Laser inter-satellite links on a polar plane — mesh backbone.',
        more: '~550 km LEO; relays traffic without always needing a ground hop.',
        links: [
          { url: 'https://www.starlink.com/', label: 'Starlink' },
          { url: 'https://www.spacex.com/updates/', label: 'SpaceX Updates' },
        ],
      },
      {
        name: 'Starlink-3310',
        blurb: 'Higher-band capable stack with direct-to-cell experiments.',
        more: 'Part of denser shells filling global coverage gaps.',
        links: [
          { url: 'https://www.starlink.com/', label: 'Starlink' },
          { url: 'https://www.spacex.com/', label: 'SpaceX' },
        ],
      },
      {
        name: 'Starlink-4501',
        blurb: 'Gen2 mini — higher throughput flat-sat in LEO.',
        more: 'Ion thrusters handle station-keeping and end-of-life deorbit.',
        links: [
          { url: 'https://www.starlink.com/', label: 'Starlink' },
          { url: 'https://www.spacex.com/', label: 'SpaceX' },
        ],
      },
      {
        name: 'Starlink-5022',
        blurb: 'Optical mesh node knitting the constellation together.',
        more: 'Laser crosslinks keep latency low over oceans and poles.',
        links: [
          { url: 'https://www.starlink.com/', label: 'Starlink' },
          { url: 'https://www.spacex.com/updates/', label: 'SpaceX Updates' },
        ],
      },
      {
        name: 'Starlink-6115',
        blurb: 'Shell-1 spare with ion thrusters for station-keeping.',
        more: '~550 km LEO broadband relay in the primary shell.',
        links: [
          { url: 'https://www.starlink.com/', label: 'Starlink' },
          { url: 'https://www.spacex.com/', label: 'SpaceX' },
        ],
      },
      {
        name: 'Starlink-7203',
        blurb: 'Inclined-plane bird filling mid-latitude coverage gaps.',
        more: 'Same flat-sat architecture; different orbital plane.',
        links: [
          { url: 'https://www.starlink.com/', label: 'Starlink' },
          { url: 'https://www.spacex.com/', label: 'SpaceX' },
        ],
      },
      {
        name: 'Starlink-8044',
        blurb: 'Later-batch Starlink with phased-array user beams.',
        more: 'Designed for rapid reuse launches and controlled deorbit.',
        links: [
          { url: 'https://www.starlink.com/', label: 'Starlink' },
          { url: 'https://www.spacex.com/updates/', label: 'SpaceX Updates' },
        ],
      },
    ];
    for (let i = 0; i < satCatalog.length; i++) {
      const sat = new THREE.Group();
      // Flat dark phased-array body (refined proportions)
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(1.85, 0.12, 0.95),
        craftMats.starBody
      );
      sat.add(body);
      // Phased-array face hint
      const arrayFace = new THREE.Mesh(
        new THREE.BoxGeometry(1.6, 0.03, 0.75),
        craftMats.baffleBlack
      );
      arrayFace.position.y = -0.08;
      sat.add(arrayFace);
      // Single long solar wing
      const wing = new THREE.Mesh(
        new THREE.BoxGeometry(5.2, 0.05, 1.15),
        craftMats.solarDark
      );
      wing.position.x = 3.2;
      sat.add(wing);
      const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.08, 0.2), craftMats.silverDark);
      hinge.position.x = 1.05;
      sat.add(hinge);
      // Laser ISL terminals as small bumps
      for (const [lx, lz] of [[0.55, 0.35], [-0.55, 0.35], [0.55, -0.35], [-0.55, -0.35]]) {
        const isl = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), craftMats.silver);
        isl.position.set(lx, 0.12, lz);
        sat.add(isl);
      }
      sat.scale.setScalar(1.05);
      sat.userData = {
        angle: (i / satCatalog.length) * Math.PI * 2 + Math.random() * 0.2,
        radius: earth.userData.radius + 1.7 + (i % 4) * 0.55 + Math.random() * 0.4,
        speed: 0.55 + (i % 5) * 0.12,
        yOff: ((i % 3) - 1) * 1.8,
        info: satCatalog[i]
      };
      scene.add(sat);
      satellites.push(sat);
    }

    function attachMarker(planet, latDeg, lonDeg, color, info) {
      const host = planet.userData.tiltG || planet;
      const r = (planet.userData.radius || 4.6) + 0.22;
      const lat = latDeg * Math.PI / 180;
      const lon = lonDeg * Math.PI / 180;
      const g = new THREE.Group();
      const nx = Math.cos(lat) * Math.cos(lon);
      const ny = Math.sin(lat);
      const nz = Math.cos(lat) * Math.sin(lon);
      g.position.set(r * nx, r * ny, r * nz);
      // Cone tip points outward from surface (colony pin)
      const pin = new THREE.Mesh(
        new THREE.ConeGeometry(0.16, 0.42, 8),
        new THREE.MeshBasicMaterial({ color })
      );
      pin.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(nx, ny, nz).normalize());
      g.add(pin);
      const lamp = new THREE.Mesh(
        new THREE.SphereGeometry(0.14, 8, 8),
        new THREE.MeshBasicMaterial({ color })
      );
      lamp.position.copy(new THREE.Vector3(nx, ny, nz).multiplyScalar(0.28));
      g.add(lamp);
      const glow = new THREE.Mesh(
        new THREE.SphereGeometry(0.48, 8, 8),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.3 })
      );
      g.add(glow);
      g.userData.info = info;
      host.add(g);
      return g;
    }

    const holdersBeaconInfo = {
      name: 'Holders Beacon',
      blurb: 'Tracks community holders (see Mars colony in HUD)',
    };
    const marsColony = [
      attachMarker(mars, 18, 77, 0xff66aa, {
        name: 'Dogelon Landing',
        blurb: 'Community colony pad — sells return to Earth from Mars',
      }),
      attachMarker(mars, 18, -133, 0xff8844, {
        name: 'Olympus Mons overlook',
        blurb: 'Tallest volcano in the solar system',
      }),
      attachMarker(mars, -14, -70, 0xff55cc, {
        name: 'Valles Marineris camp',
        blurb: 'Huge canyon system',
      }),
      attachMarker(mars, 42, 20, 0xffaa33, holdersBeaconInfo),
      attachMarker(mars, 8, 160, 0xff7799, {
        name: 'Phobos Dock',
        blurb: 'Transfer pad toward Phobos · short hop from the colony',
      }),
      (() => {
        const host = mars.userData.tiltG || mars;
        const latDeg = 18.4, lonDeg = 77.5;
        const r = (mars.userData.radius || 4.6) + 0.16;
        const lat = latDeg * Math.PI / 180;
        const lon = lonDeg * Math.PI / 180;
        const nx = Math.cos(lat) * Math.cos(lon);
        const ny = Math.sin(lat);
        const nz = Math.cos(lat) * Math.sin(lon);
        const g = new THREE.Group();
        g.position.set(r * nx, r * ny, r * nz);
        const nrm = new THREE.Vector3(nx, ny, nz).normalize();
        g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), nrm);
        // Small rover: chassis, 6 wheels, mast cam, robotic arm
        const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.55), craftMats.roverBody);
        chassis.position.y = 0.16;
        g.add(chassis);
        const deck = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.06, 0.4), craftMats.roverWhite);
        deck.position.y = 0.26;
        g.add(deck);
        const wheelPositions = [
          [-0.2, 0.08, 0.22], [0.2, 0.08, 0.22],
          [-0.22, 0.08, 0], [0.22, 0.08, 0],
          [-0.2, 0.08, -0.22], [0.2, 0.08, -0.22],
        ];
        wheelPositions.forEach(([x, y, z]) => {
          const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.07, 10), craftMats.roverWheel);
          wh.rotation.z = Math.PI / 2;
          wh.position.set(x, y, z);
          g.add(wh);
        });
        // Mast cam
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.35, 6), craftMats.silverDark);
        mast.position.set(0.05, 0.42, -0.05);
        g.add(mast);
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.1), craftMats.baffleBlack);
        head.position.set(0.05, 0.58, -0.02);
        g.add(head);
        // Robotic arm
        const arm1 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.28), craftMats.roverBody);
        arm1.position.set(-0.22, 0.22, 0.1);
        arm1.rotation.y = 0.4;
        arm1.rotation.x = -0.35;
        g.add(arm1);
        const arm2 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.22), craftMats.silverDark);
        arm2.position.set(-0.32, 0.18, 0.28);
        arm2.rotation.y = 0.55;
        arm2.rotation.x = 0.5;
        g.add(arm2);
        // Soft click glow (keep discoverable)
        const glow = new THREE.Mesh(
          new THREE.SphereGeometry(0.55, 8, 8),
          new THREE.MeshBasicMaterial({ color: 0x66ffaa, transparent: true, opacity: 0.18 })
        );
        glow.position.y = 0.2;
        g.add(glow);
        g.scale.setScalar(1.35);
        g.userData.info = {
          name: 'Perseverance',
          blurb: 'NASA Mars 2020 rover in Jezero Crater — collecting samples for return.',
          more: 'Carries Ingenuity’s airfield legacy and a suite of geology instruments.',
          link: { url: 'https://science.nasa.gov/mission/mars-2020-perseverance/', label: 'NASA: Perseverance' },
        };
        host.add(g);
        return g;
      })(),
    ];

    // ========== AU ORBIT LABEL RINGS ==========
    const auLabelRings = [];
    function makeAuLabelSprite(text) {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 64;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, 256, 64);
      ctx.font = '600 26px system-ui,Segoe UI,sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillText(text, 129, 33);
      ctx.fillStyle = 'rgba(190,215,255,0.9)';
      ctx.fillText(text, 128, 32);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      const mat = new THREE.SpriteMaterial({
        map: tex, transparent: true, opacity: 0.72, depthWrite: false, sizeAttenuation: true,
      });
      const spr = new THREE.Sprite(mat);
      spr.scale.set(16, 4, 1);
      return spr;
    }
    function rebuildAuRingGeometry(mesh, radius) {
      const segs = 160;
      const arr = mesh.geometry.attributes.position.array;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        arr[i * 3] = Math.cos(a) * radius;
        arr[i * 3 + 1] = 0;
        arr[i * 3 + 2] = Math.sin(a) * radius;
      }
      mesh.geometry.attributes.position.needsUpdate = true;
      try { mesh.computeLineDistances(); } catch (e) {}
    }
    function makeAuLabelRing(au, spriteLabel, infoName, blurb) {
      const segs = 160;
      const radius = auOrbit(au);
      const positions = new Float32Array((segs + 1) * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.LineDashedMaterial({
        color: 0x7aa0c8,
        transparent: true,
        opacity: 0.32,
        dashSize: 4.5,
        gapSize: 3.2,
        depthWrite: false,
      });
      const loop = new THREE.LineLoop(geo, mat);
      rebuildAuRingGeometry(loop, radius);
      const info = { name: infoName, blurb };
      loop.userData.info = info;
      loop.userData.isAuRing = true;

      const sprite = makeAuLabelSprite(spriteLabel);
      sprite.position.set(radius, 3.2, 0);
      sprite.userData.info = info;

      const group = new THREE.Group();
      group.add(loop);
      group.add(sprite);
      group.userData.info = info;
      group.userData.isAuRing = true;
      scene.add(group);
      const entry = { mesh: loop, sprite, group, au, label: spriteLabel };
      auLabelRings.push(entry);
      return entry;
    }
    function rescaleAuLabelRings(orbitOf) {
      auLabelRings.forEach((entry) => {
        const r = orbitOf(entry.au);
        rebuildAuRingGeometry(entry.mesh, r);
        entry.sprite.position.set(r, 3.2, 0);
      });
    }
    makeAuLabelRing(1, '1 AU', '1 AU', 'Earth’s orbit distance from the Sun');
    makeAuLabelRing(1.52, 'Mars', 'Mars orbit', 'Mars orbit · ~1.52 AU from the Sun');
    makeAuLabelRing(2.7, 'Belt', 'Belt mid', 'Main asteroid belt mid · ~2.7 AU');
    makeAuLabelRing(5.2, 'Jupiter', 'Jupiter orbit', 'Jupiter orbit · ~5.2 AU from the Sun');
    makeAuLabelRing(30, 'Neptune', 'Neptune orbit', 'Neptune orbit · ~30 AU from the Sun');

    const terminator = new THREE.Mesh(
      new THREE.SphereGeometry(earth.userData.radius * 1.03, 24, 16, 0, Math.PI),
      new THREE.MeshBasicMaterial({ color: 0x02040a, transparent: true, opacity: 0.38, side: THREE.DoubleSide })
    );
    terminator.userData.info = { name: 'Earth night side', blurb: 'Terminator · dark half faces away from the Sun' };
    scene.add(terminator);

    // ========== SPACEX ROCKET ==========
    // Official brand colors + embedded SVG marks (no external CORS for logos)
    const EXCHANGE_BRANDS = {
      MEXC:   { color: 0x147BFC, label: 'MEXC', svg: `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 32"><rect width="64" height="32" rx="4" fill="#147BFC"/><text x="32" y="21" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="12" fill="#fff">MEXC</text></svg>` },
      KuCoin: { color: 0x23CD78, label: 'KuCoin', svg: `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 32"><rect width="64" height="32" rx="4" fill="#23CD78"/><circle cx="14" cy="16" r="6" fill="#fff"/><circle cx="14" cy="16" r="2.5" fill="#23CD78"/><text x="40" y="21" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="9" fill="#042">KuCoin</text></svg>` },
      Gate:   { color: 0x17E6A1, label: 'Gate', svg: `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 32"><rect width="64" height="32" rx="4" fill="#0D111C"/><text x="32" y="21" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="12" fill="#17E6A1">Gate</text></svg>` },
      BingX:  { color: 0x0047FF, label: 'BingX', svg: `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 32"><rect width="64" height="32" rx="4" fill="#0047FF"/><text x="32" y="21" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="12" fill="#fff">BingX</text></svg>` },
      DigiFinex: { color: 0x1A8CFF, label: 'Digi', svg: `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 32"><rect width="64" height="32" rx="4" fill="#1A8CFF"/><text x="32" y="21" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="9" fill="#fff">Digi</text></svg>` },
      CoinEx: { color: 0x0ECB81, label: 'CoinEx', svg: `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 32"><rect width="64" height="32" rx="4" fill="#0ECB81"/><text x="32" y="21" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="11" fill="#012">CoinEx</text></svg>` },
      LBank: { color: 0x1BB0FF, label: 'LBank', svg: `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 32"><rect width="64" height="32" rx="4" fill="#1BB0FF"/><text x="32" y="21" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="11" fill="#fff">LBank</text></svg>` },
      HTX:   { color: 0x1D91FF, label: 'HTX', svg: `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 32"><rect width="64" height="32" rx="4" fill="#1D91FF"/><text x="32" y="21" text-anchor="middle" font-family="Arial,sans-serif" font-weight="800" font-size="14" fill="#fff">HTX</text></svg>` },
      CRO:   { color: 0x103F68, label: 'CRO', svg: `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 32"><rect width="64" height="32" rx="4" fill="#103F68"/><text x="32" y="21" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="11" fill="#7EC8FF">CRO</text></svg>` },
      'CRO': { color: 0x103F68, label: 'CRO', svg: `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 32"><rect width="64" height="32" rx="4" fill="#103F68"/><text x="32" y="21" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="11" fill="#7EC8FF">CRO</text></svg>` },
      SpaceX: { color: 0xFFFFFF, label: 'SPX', svg: `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 32"><rect width="64" height="32" rx="4" fill="#111"/><text x="32" y="21" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="11" fill="#fff">SPACEX</text></svg>` },
      NASA: { color: 0x0B3D91, label: 'NASA', svg: `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 32"><rect width="64" height="32" rx="4" fill="#0B3D91"/><text x="32" y="21" text-anchor="middle" font-family="Arial,sans-serif" font-weight="800" font-size="11" fill="#fff">NASA</text></svg>` },
      DEX:   { color: 0xFF6B35, label: 'DEX', svg: `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 32"><rect width="64" height="32" rx="4" fill="#FF6B35"/><text x="32" y="21" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="12" fill="#fff">DEX</text></svg>` },
      'DEX-ETH': { color: 0xFF6B35, label: 'ETH', svg: `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 32"><rect width="64" height="32" rx="4" fill="#627EEA"/><text x="32" y="21" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="11" fill="#fff">ETH</text></svg>` },
      'DEX-POL': { color: 0x8247E5, label: 'POL', svg: `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 32"><rect width="64" height="32" rx="4" fill="#8247E5"/><text x="32" y="21" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="11" fill="#fff">POL</text></svg>` },
      'DEX-BSC': { color: 0xF0B90B, label: 'BSC', svg: `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 32"><rect width="64" height="32" rx="4" fill="#F0B90B"/><text x="32" y="21" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="11" fill="#111">BSC</text></svg>` },
      'DEX-BASE': { color: 0x0052FF, label: 'BASE', svg: `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 32"><rect width="64" height="32" rx="4" fill="#0052FF"/><text x="32" y="21" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="10" fill="#fff">BASE</text></svg>` },
      'DEX-CRO': { color: 0x002D74, label: 'CRONOS', svg: `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 32"><rect width="64" height="32" rx="4" fill="#002D74"/><text x="32" y="21" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="8" fill="#7EC8FF">CRONOS</text></svg>` },
      'DEX-SOL': { color: 0x14F195, label: 'SOL', svg: `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 32"><rect width="64" height="32" rx="4" fill="#9945FF"/><text x="32" y="21" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="11" fill="#fff">SOL</text></svg>` },
      Uniswap:{ color: 0xFF007A, label: 'UNI', svg: `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 32"><rect width="64" height="32" rx="4" fill="#FF007A"/><text x="32" y="21" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="12" fill="#fff">UNI</text></svg>` },
      manual:{ color: 0x6B7280, label: 'MAN', svg: `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 32"><rect width="64" height="32" rx="4" fill="#6B7280"/><text x="32" y="21" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="11" fill="#fff">MAN</text></svg>` },
    };

    function brandFor(source) {
      if (!source) return EXCHANGE_BRANDS.manual;
      const s = String(source);
      if (EXCHANGE_BRANDS[s]) return EXCHANGE_BRANDS[s];
      if (s.startsWith('DEX')) return EXCHANGE_BRANDS.DEX;
      for (const k of Object.keys(EXCHANGE_BRANDS)) {
        if (k.startsWith('DEX')) continue;
        if (s.toLowerCase().includes(k.toLowerCase())) return EXCHANGE_BRANDS[k];
      }
      return EXCHANGE_BRANDS.DEX;
    }

    function isDexSource(source) {
      const s = String(source || '');
      return s === 'DEX' || s.startsWith('DEX-') || s.startsWith('Uniswap') || s.startsWith('Uni');
    }

    function makeLogoTexture(brand) {
      // Drawn once per exchange. The badges have no size of their own, so they go through a canvas.
      if (brand.tex) return brand.tex;
      const c = document.createElement('canvas');
      c.width = 256; c.height = 128;
      const tex = (brand.tex = new THREE.CanvasTexture(c)), img = new Image();
      tex.colorSpace = THREE.SRGBColorSpace;
      img.onload = () => { c.getContext('2d').drawImage(img, 0, 0, 256, 128); tex.needsUpdate = true; };
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent((brand.svg || '').trim());
      return tex;
    }


    function createRocket(source) {
      const brand = brandFor(source);
      const group = new THREE.Group();
      // Body – slight tint from exchange
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.95, 1.05, 10.5, 16),
        new THREE.MeshStandardMaterial({ color: 0xf4f4f4, metalness: 0.4, roughness: 0.3 })
      );
      body.position.y = 5.6;
      group.add(body);
      // Exchange-colored band (replaces plain black interstage)
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(0.98, 0.98, 0.85, 16),
        new THREE.MeshStandardMaterial({
          color: brand.color, metalness: 0.45, roughness: 0.35,
          emissive: brand.color, emissiveIntensity: 0.25
        })
      );
      band.position.y = 10.7;
      group.add(band);
      // Logo badge on body
      const logoMat = new THREE.MeshBasicMaterial({
        map: makeLogoTexture(brand),
        transparent: true
      });
      const logo = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.9), logoMat);
      logo.position.set(0, 5.5, 1.02);
      group.add(logo);
      const logo2 = logo.clone();
      logo2.position.z = -1.02;
      logo2.rotation.y = Math.PI;
      group.add(logo2);
      // Nose – also tinted slightly
      const nose = new THREE.Mesh(
        new THREE.ConeGeometry(0.95, 2.6, 16),
        new THREE.MeshStandardMaterial({
          color: brand.color, metalness: 0.5, roughness: 0.3,
          emissive: brand.color, emissiveIntensity: 0.15
        })
      );
      nose.position.y = 12.6;
      group.add(nose);
      // Grid fins
      for (let i = 0; i < 4; i++) {
        const fin = new THREE.Mesh(
          new THREE.BoxGeometry(0.1, 1.5, 1.25),
          new THREE.MeshStandardMaterial({ color: 0x222222 })
        );
        const a = (i/4)*Math.PI*2 + Math.PI/4;
        fin.position.set(Math.cos(a)*1.25, 9.1, Math.sin(a)*1.25);
        fin.rotation.y = a;
        group.add(fin);
      }
      // Legs
      for (let i = 0; i < 4; i++) {
        const leg = new THREE.Mesh(
          new THREE.BoxGeometry(0.12, 2.3, 0.18),
          new THREE.MeshStandardMaterial({ color: 0x333333 })
        );
        const a = (i/4)*Math.PI*2;
        leg.position.set(Math.cos(a)*1.0, 1.15, Math.sin(a)*1.0);
        leg.rotation.z = Math.cos(a)*0.3;
        leg.rotation.x = Math.sin(a)*0.3;
        group.add(leg);
      }
      // Engines
      for (let i = 0; i < 3; i++) {
        const eng = new THREE.Mesh(
          new THREE.CylinderGeometry(0.28, 0.4, 0.9, 10),
          new THREE.MeshStandardMaterial({ color: 0x444444, metalness: 0.7 })
        );
        const a = (i/3)*Math.PI*2;
        eng.position.set(Math.cos(a)*0.45, 0.15, Math.sin(a)*0.45);
        group.add(eng);
      }
      // Exhaust
      const exhaust = new THREE.Mesh(
        new THREE.ConeGeometry(0.75, 3.4, 10),
        new THREE.MeshBasicMaterial({ color: 0xff6622, transparent: true, opacity: 0.7 })
      );
      exhaust.position.y = -1.5;
      exhaust.rotation.x = Math.PI;
      exhaust.visible = false;
      group.add(exhaust);

      // Particles
      const particles = new ExhaustParticles(36);
      group.add(particles.points);

      group.userData = { exhaust, particles };
      return group;
    }

    class ExhaustParticles {
      constructor(count = 36) {
        this.count = count;
        this.positions = new Float32Array(count * 3);
        this.velocities = new Float32Array(count * 3);
        this.lives = new Float32Array(count);
        this.geo = new THREE.BufferGeometry();
        this.geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
        this.mat = new THREE.PointsMaterial({
          color: 0xff6622, size: 0.7, transparent: true, opacity: 0.85,
          depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true
        });
        this.points = new THREE.Points(this.geo, this.mat);
        this.points.visible = false;
        this.active = false;
      }
      // Positions are LOCAL to the rocket (parent transform handles world position)
      resetParticle(i) {
        const i3 = i * 3;
        this.positions[i3]     = (Math.random() - 0.5) * 0.55;
        this.positions[i3 + 1] = -2.0 - Math.random() * 0.5;
        this.positions[i3 + 2] = (Math.random() - 0.5) * 0.55;
        this.velocities[i3]     = (Math.random() - 0.5) * 1.8;
        this.velocities[i3 + 1] = -3.8 - Math.random() * 4.5;
        this.velocities[i3 + 2] = (Math.random() - 0.5) * 1.8;
        this.lives[i] = 0.28 + Math.random() * 0.55;
      }
      start() {
        this.active = true;
        this.points.visible = true;
        for (let i = 0; i < this.count; i++) this.resetParticle(i);
      }
      update(dt) {
        if (!this.active) return;
        for (let i = 0; i < this.count; i++) {
          this.lives[i] -= dt;
          if (this.lives[i] <= 0) { this.resetParticle(i); continue; }
          const i3 = i * 3;
          this.positions[i3]     += this.velocities[i3] * dt;
          this.positions[i3 + 1] += this.velocities[i3 + 1] * dt;
          this.positions[i3 + 2] += this.velocities[i3 + 2] * dt;
          this.velocities[i3 + 1] -= 8 * dt;
        }
        this.geo.attributes.position.needsUpdate = true;
      }
      stop() { this.active = false; this.points.visible = false; }
    }

    // ========== ROCKET LOGIC ==========
    const rockets = [];
    let launchCount = 0, returnCount = 0, liveTxCount = 0;
    let sessionVolUsd = 0, sessionBuys = 0, sessionSells = 0;
    let sessionDexUsd = 0, sessionCexUsd = 0;
    let livePrimed = false;
    const seenHashes = new Set();
    const recentTrades = [];

    function escapeInfoHtml(s) {
      return String(s == null ? '' : s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }
    function normalizeInfoLinks(info) {
      const out = [];
      if (!info) return out;
      if (info.link) {
        if (typeof info.link === 'string') out.push({ url: info.link, label: info.linkLabel || 'Learn more' });
        else if (info.link.url) out.push({ url: info.link.url, label: info.link.label || 'Learn more' });
      }
      if (Array.isArray(info.links)) {
        info.links.forEach((L) => {
          if (!L) return;
          if (typeof L === 'string') out.push({ url: L, label: 'Learn more' });
          else if (L.url) out.push({ url: L.url, label: L.label || 'Learn more' });
        });
      }
      return out;
    }
    // infoHtml hooks: any userData.info may set link | links[] | more — works for
    // planets, moons, craft, and future exotic catalog (centaurs, contact binaries, NEOs, etc.).
    /** Render body/craft info panel HTML (title, blurb, optional more, links). */
    function infoHtml(info, opts) {
      opts = opts || {};
      if (!info) return '';
      const name = info.name || opts.title || 'Object';
      const icon = opts.icon != null ? opts.icon : '';
      const prefix = opts.prefix ? escapeInfoHtml(opts.prefix) + ' ' : '';
      const title = `${prefix}${icon ? escapeInfoHtml(icon) + ' ' : ''}<strong>${escapeInfoHtml(name)}</strong>`;
      const lines = [];
      lines.push(title);
      if (info.blurb) lines.push(escapeInfoHtml(info.blurb));
      if (info.more) lines.push(`<span class="info-more">${escapeInfoHtml(info.more)}</span>`);
      if (opts.extraLine) lines.push(escapeInfoHtml(opts.extraLine));
      const links = normalizeInfoLinks(info);
      if (links.length) {
        const a = links.map((L) =>
          `<a class="tx-link" href="${escapeInfoHtml(L.url)}" target="_blank" rel="noopener noreferrer">${escapeInfoHtml(L.label)}</a>`
        ).join(' ');
        lines.push(a);
      }
      const go = canExplore(name);
      if (go) lines.push(`<button type="button" class="key red go" data-explore="${go.id}"><span>Explore ${escapeInfoHtml(go.name.replace(/^The /, 'the '))}</span></button>`);
      return lines.map((l) => `<div>${l}</div>`).join('');
    }

    const infoEl = document.getElementById('info');
    const launchesEl = document.getElementById('launches');
    const returnsEl = document.getElementById('returns');
    const liveCountEl = document.getElementById('livecount');
    const modeEl = document.getElementById('mode');
    const tradesEl = document.getElementById('trades');
    const bannerEl = document.getElementById('banner');
    const flashEl = document.getElementById('flash');
    const muteBtn = document.getElementById('muteBtn');
    // Soft UI — craft likeness pass (preview only)
    if (bannerEl) {
      bannerEl.className = '';
      bannerEl.textContent = 'All stations go';
      bannerEl.style.display = 'block';
      clearTimeout(bannerEl._hide);
      bannerEl._hide = setTimeout(() => { if (bannerEl) bannerEl.style.display = 'none'; }, 5200);
    }

    // Mute button
    function syncMuteBtn() {
      if (!muteBtn) return;
      muteBtn.firstElementChild.textContent = muted ? 'Sound off' : 'Sound';
      muteBtn.classList.toggle('lit', !muted);
      muteBtn.setAttribute('aria-pressed', String(!muted));
    }
    syncMuteBtn();
    muteBtn?.addEventListener('click', () => {
      muted = !muted;
      try { localStorage.setItem('dogelon_muted', muted ? '1' : '0'); } catch(e) {}
      syncMuteBtn();
      if (!muted) ensureAudio();
    });

    /** Stand to one side of a world and a little sunward, so you see its daylight. */
    const litSide = (p) => { if (p.lengthSq() < 1) return new THREE.Vector3(0, 0, 1); const a = p.clone().normalize(); return new THREE.Vector3(-a.z, 0, a.x).multiplyScalar(0.93).addScaledVector(a, -0.36).normalize(); };
    const earthBtn = document.getElementById('earthBtn');
    function lookAtEarth() {
      const p = earth.position.clone();
      const away = litSide(p);
      const cam = p.clone().addScaledVector(away, 32);
      cam.y += 14;
      camera.position.copy(cam);
      controls.target.copy(p);
      controls.update();
    }
    earthBtn?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      cancelGuidedTour();
      cancelMarsFly(true);
      lookAtEarth();
    });

    const tourBtn = document.getElementById('tourBtn');
    let guidedTour = null;
    let tourControlsPrev = null;
    function easeInOutCubic(t) {
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    }
    function smootherstep(t) {
      t = Math.max(0, Math.min(1, t));
      return t * t * t * (t * (t * 6 - 15) + 10);
    }
    function cancelGuidedTour() {
      if (guidedTour && guidedTour._banner) {
        try {
          if (bannerEl) { bannerEl.style.display = 'none'; bannerEl.textContent = ''; }
        } catch (e) {}
      }
      if (tourControlsPrev != null) {
        try { controls.enabled = tourControlsPrev; } catch (e) {}
        tourControlsPrev = null;
      }
      guidedTour = null;
    }
    function showTourCaption(infoLike, stopIdx, stopTotal) {
      if (!infoEl) return;
      const extra = `Stop ${stopIdx + 1} of ${stopTotal}`;
      infoEl.style.display = 'block';
      infoEl.innerHTML = infoHtml(infoLike, { icon: '', extraLine: extra });
      clearTimeout(infoEl._hide);
      infoEl._hide = setTimeout(() => { infoEl.style.display = 'none'; }, 4200);
      if (bannerEl) {
        bannerEl.style.display = 'block';
        bannerEl.className = '';
        bannerEl.textContent = `Tour, stop ${stopIdx + 1} of ${stopTotal}`;
      }
    }
    /** Merge tour stop copy with live body.userData.info (NASA link, etc.). */
    function tourCaptionInfo(stop, body) {
      const live = body && body.userData && body.userData.info ? body.userData.info : null;
      const tip = stop && stop.info ? stop.info : null;
      if (!tip && !live) return null;
      if (!tip) return live;
      if (!live) return tip;
      return {
        name: tip.name || live.name,
        blurb: tip.blurb || live.blurb,
        more: tip.more || live.more,
        link: tip.link || live.link,
        links: tip.links || live.links,
      };
    }
    function resolveTourStop(stop) {
      if (stop.kind === 'sun') {
        const p = sunGroup.position.clone();
        // Pull back past corona haze (~SUN_R*2.35) to frame inner system
        const cam = new THREE.Vector3(stop.side || 18, stop.y || 36, stop.dist || 110);
        return { cam, target: p, info: tourCaptionInfo(stop, sunGroup) };
      }
      if (stop.kind === 'earth') {
        const p = earth.position.clone();
        const away = litSide(p);
        const cam = p.clone().addScaledVector(away, 32);
        cam.y += 14;
        return { cam, target: p, info: tourCaptionInfo(stop, earth) };
      }
      if (stop.kind === 'moon') {
        const moon = moons.find((m) => m.userData.info && m.userData.info.name === 'Moon');
        const p = moon ? moon.position.clone() : earth.position.clone().add(new THREE.Vector3(14, 2, 8));
        return {
          cam: p.clone().add(new THREE.Vector3(10, 5, 12)),
          target: p,
          info: tourCaptionInfo(stop, moon),
        };
      }
      if (stop.kind === 'body') {
        const body = stop.body;
        if (!body) {
          return {
            cam: camera.position.clone(),
            target: controls.target.clone(),
            info: stop.info,
          };
        }
        const p = body.position.clone();
        const away = litSide(p);
        const cam = p.clone().addScaledVector(away, stop.dist || 40);
        cam.y += stop.y || 16;
        // Lateral offset helps ringed worlds (Saturn) read clearly
        if (stop.side) {
          const side = new THREE.Vector3(-away.z, 0, away.x);
          if (side.lengthSq() > 1e-8) {
            side.normalize();
            cam.addScaledVector(side, stop.side);
          }
        }
        return { cam, target: p, info: tourCaptionInfo(stop, body) };
      }
      if (stop.kind === 'au') {
        const r = auOrbit(stop.au);
        // Prefer live belt midpoint if present
        let target = new THREE.Vector3(r, 0, 0);
        try {
          if (earth && mars) {
            const mid = earth.position.clone().add(mars.position).multiplyScalar(0.5);
            if (stop.au > 2 && stop.au < 4) {
              const dir = mid.lengthSq() > 1 ? mid.clone().normalize() : new THREE.Vector3(1, 0, 0);
              target = dir.multiplyScalar(r);
            }
          }
        } catch (e) {}
        const cam = target.clone().add(new THREE.Vector3(r * 0.05, 55 + r * 0.08, r * 0.35));
        return { cam, target, info: stop.info };
      }
      // overview / Oort-edge pull-back (scales with auOrbit when farAu set)
      const farAu = stop.farAu != null ? stop.farAu : null;
      const cz = farAu != null ? auOrbit(farAu) * 0.92 : (stop.camZ || 220);
      const cy = stop.camY != null ? stop.camY : (farAu != null ? auOrbit(farAu) * 0.28 : 80);
      const oortInfo = (typeof oortCloud !== 'undefined' && oortCloud && oortCloud.userData)
        ? oortCloud.userData.info : null;
      return {
        cam: new THREE.Vector3(0, cy, cz),
        target: new THREE.Vector3(0, 0, 0),
        info: stop.info || oortInfo,
      };
    }
    function beginTourLerp(stop) {
      const dest = resolveTourStop(stop);
      guidedTour.stop = stop;
      guidedTour.phase = 'lerp';
      guidedTour.fromCam = camera.position.clone();
      guidedTour.fromTarget = controls.target.clone();
      guidedTour.toCam = dest.cam;
      guidedTour.toTarget = dest.target;
      guidedTour.t0 = performance.now();
      guidedTour.duration = stop.lerpMs || 2200;
      guidedTour.dwellMs = stop.dwellMs || 3300;
      showTourCaption(dest.info || stop.info, guidedTour.idx, guidedTour.stops.length);
    }
    function startGuidedTour() {
      if (guidedTour) {
        cancelGuidedTour();
        if (infoEl) {
          infoEl.style.display = 'block';
          infoEl.innerHTML = infoHtml({ name: 'Tour cancelled', blurb: 'Drag to explore freely.' }, { icon: '' });
          clearTimeout(infoEl._hide);
          infoEl._hide = setTimeout(() => { infoEl.style.display = 'none'; }, 2800);
        }
        return;
      }
      cancelMarsFly(true);
      tourControlsPrev = controls.enabled;
      try { controls.enabled = false; } catch (e) {}
      // Full-system itinerary (~13 stops). Optional belt/centaur celebrities skipped
      // so the tour stays ≤ ~14. Live ephemeris re-resolved each lerp/dwell frame.
      const stops = [
        {
          kind: 'sun',
          dist: 110,
          y: 36,
          side: 18,
          info: {
            name: 'Sun',
            blurb: 'Pull back on the corona — our G2V star holds the inner system.',
            more: 'About 1.4 million km across; 99.8% of the solar system’s mass.',
            link: { url: 'https://science.nasa.gov/sun/', label: 'NASA: Sun' },
          },
          lerpMs: 2400,
          dwellMs: 3000,
        },
        {
          kind: 'body',
          body: mercury,
          dist: 18,
          y: 8,
          info: {
            name: 'Mercury',
            blurb: 'Innermost planet — scorched, cratered, and speedy at 0.39 AU.',
            link: { url: 'https://science.nasa.gov/mercury/', label: 'NASA: Mercury' },
          },
          lerpMs: 2000,
          dwellMs: 2600,
        },
        {
          kind: 'body',
          body: venus,
          dist: 22,
          y: 10,
          info: {
            name: 'Venus',
            blurb: 'Earth’s twin in size — hellish greenhouse under thick clouds.',
            link: { url: 'https://science.nasa.gov/venus/', label: 'NASA: Venus' },
          },
          lerpMs: 2000,
          dwellMs: 2600,
        },
        {
          kind: 'earth',
          info: {
            name: 'Earth — home',
            blurb: 'Buys launch from here → Mars on the live tape.',
            more: 'Blue marble at 1 AU — your mission-control home pad.',
            link: { url: 'https://science.nasa.gov/earth/', label: 'NASA: Earth' },
          },
          lerpMs: 2200,
          dwellMs: 3400,
        },
        {
          kind: 'moon',
          info: {
            name: 'Moon',
            blurb: 'Close pass by Luna — 384,400 km from Earth.',
            link: { url: 'https://science.nasa.gov/moon/', label: 'NASA: Moon' },
          },
          lerpMs: 1800,
          dwellMs: 3000,
        },
        {
          kind: 'body',
          body: mars,
          dist: 28,
          y: 12,
          info: {
            name: 'Mars + colony',
            blurb: 'Dogelon destination — landing pads and beacons on the surface.',
            more: 'Sells print a return path back to Earth.',
            link: { url: 'https://science.nasa.gov/mars/', label: 'NASA: Mars' },
          },
          lerpMs: 2200,
          dwellMs: 3500,
        },
        {
          kind: 'au',
          au: 2.7,
          info: {
            name: 'Asteroid belt',
            blurb: 'Mid belt ~2.7 AU — rocky leftovers between Mars and Jupiter.',
            more: 'Ceres and Vesta are the belt celebrities (tap them anytime).',
            link: { url: 'https://science.nasa.gov/solar-system/asteroids/', label: 'NASA: Asteroids' },
          },
          lerpMs: 2200,
          dwellMs: 2600,
        },
        {
          kind: 'body',
          body: jupiter,
          dist: 58,
          y: 24,
          info: {
            name: 'Jupiter',
            blurb: '5.2 AU gas giant with 95+ moons and a 10-hour day.',
            link: { url: 'https://science.nasa.gov/jupiter/', label: 'NASA: Jupiter' },
          },
          lerpMs: 2400,
          dwellMs: 2800,
        },
        {
          kind: 'body',
          body: saturn,
          dist: 62,
          y: 28,
          side: 36,
          info: {
            name: 'Saturn — rings',
            blurb: 'Showpiece rings at 9.5 AU — ice and dust in razor-thin sheets.',
            link: { url: 'https://science.nasa.gov/saturn/', label: 'NASA: Saturn' },
          },
          lerpMs: 2600,
          dwellMs: 3400,
        },
        {
          kind: 'body',
          body: uranus,
          dist: 48,
          y: 20,
          info: {
            name: 'Uranus',
            blurb: 'Ice giant tipped on its side — thin dark rings on the equator.',
            link: { url: 'https://science.nasa.gov/uranus/', label: 'NASA: Uranus' },
          },
          lerpMs: 2400,
          dwellMs: 2600,
        },
        {
          kind: 'body',
          body: neptune,
          dist: 46,
          y: 18,
          info: {
            name: 'Neptune',
            blurb: 'Deep blue ice giant at ~30 AU — winds among the fastest known.',
            link: { url: 'https://science.nasa.gov/neptune/', label: 'NASA: Neptune' },
          },
          lerpMs: 2400,
          dwellMs: 2600,
        },
        {
          kind: 'body',
          body: typeof pluto !== 'undefined' ? pluto : null,
          dist: 22,
          y: 10,
          info: {
            name: 'Pluto / Kuiper',
            blurb: 'Dwarf planet at the Kuiper Belt — heart-shaped Tombaugh Regio awaits.',
            more: 'Gateway to the icy leftovers beyond Neptune.',
            link: { url: 'https://science.nasa.gov/dwarf-planets/pluto/', label: 'NASA: Pluto' },
          },
          lerpMs: 2600,
          dwellMs: 2800,
        },
        {
          kind: 'overview',
          farAu: 105,
          info: {
            name: 'Wide overview — Oort edge',
            blurb: 'Far camera — sparse outer shell hint of the Oort Cloud.',
            more: 'True Oort distances span thousands of AU; this is the outer-system feel.',
            link: { url: 'https://science.nasa.gov/solar-system/oort-cloud/', label: 'NASA: Oort Cloud' },
          },
          lerpMs: 3000,
          dwellMs: 3200,
        },
      ].filter((s) => s.kind !== 'body' || s.body);
      guidedTour = { stops, idx: 0, _banner: true };
      beginTourLerp(stops[0]);
    }
    function tickGuidedTour() {
      if (!guidedTour) return;
      const now = performance.now();
      if (guidedTour.phase === 'dwell') {
        // Keep framing live ephemeris targets during dwell
        try {
          const live = resolveTourStop(guidedTour.stop);
          camera.position.lerp(live.cam, 0.04);
          controls.target.lerp(live.target, 0.04);
        } catch (e) {}
        if (now - guidedTour.t0 < guidedTour.dwellMs) return;
        guidedTour.idx += 1;
        if (guidedTour.idx >= guidedTour.stops.length) {
          if (bannerEl) {
            bannerEl.style.display = 'block';
            bannerEl.textContent = 'Tour done — you’ve seen the system. Drag to explore.';
            setTimeout(() => { if (bannerEl) bannerEl.style.display = 'none'; }, 3600);
          }
          if (infoEl) {
            infoEl.style.display = 'block';
            infoEl.innerHTML = infoHtml({
              name: 'Tour done',
              blurb: 'You’ve seen the system. Drag to explore.',
            }, { icon: '' });
            clearTimeout(infoEl._hide);
            infoEl._hide = setTimeout(() => { infoEl.style.display = 'none'; }, 4200);
          }
          // Gentle settle: leave camera where it is, restore controls
          if (tourControlsPrev != null) {
            try { controls.enabled = tourControlsPrev; } catch (e) {}
            tourControlsPrev = null;
          }
          guidedTour = null;
          return;
        }
        beginTourLerp(guidedTour.stops[guidedTour.idx]);
        return;
      }
      // lerp phase — re-resolve destination each frame so planets keep moving
      let destCam = guidedTour.toCam;
      let destTarget = guidedTour.toTarget;
      try {
        const live = resolveTourStop(guidedTour.stop);
        destCam = live.cam;
        destTarget = live.target;
        guidedTour.toCam = destCam;
        guidedTour.toTarget = destTarget;
      } catch (e) {}
      const u = Math.min(1, (now - guidedTour.t0) / guidedTour.duration);
      const e = smootherstep(u);
      camera.position.lerpVectors(guidedTour.fromCam, destCam, e);
      controls.target.lerpVectors(guidedTour.fromTarget, destTarget, e);
      if (u < 1) return;
      guidedTour.phase = 'dwell';
      guidedTour.t0 = now;
    }
    try { if (tourBtn) tourBtn.title = 'Tour whole solar system'; } catch (e) {}
    tourBtn?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      cancelMarsFly(true);
      startGuidedTour();
    });


    // ========== Earth→Mars fly-through REMOVED (preview polish) ==========
    // Keep no-op stubs so Tour / Earth / drag / games call sites stay safe.
    let marsFly = null;
    function cancelMarsFly(_restoreScale) { marsFly = null; }
    function tickMarsFly() { /* removed */ }
    function startMarsFly() { /* removed */ }

    function formatUsd(n) {
      n = Number(n) || 0;
      if (n >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
      if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
      if (n >= 1) return '$' + n.toFixed(2);
      if (n > 0) return '$' + n.toFixed(4);
      return '$0';
    }
    function formatAmt(n) {
      n = Number(n);
      if (n >= 1e12) return (n/1e12).toFixed(1) + 'T';
      if (n >= 1e9) return (n/1e9).toFixed(1) + 'B';
      if (n >= 1e6) return (n/1e6).toFixed(1) + 'M';
      return n.toLocaleString();
    }

    function shortHash(h) {
      const a = String(h || '');
      if (!a) return '';
      if (a.length > 16) return a.slice(0, 8) + '…' + a.slice(-4);
      return a;
    }

    function pushTrade(kind, amount, live, source, extra) {
      recentTrades.unshift({ kind, amount, live, source: source || '', t: new Date().toLocaleTimeString(), ...(extra || {}) });
      if (recentTrades.length > 24) recentTrades.pop();
      const rows = recentTrades.map(tr => {
        const tag = tr.live ? (tr.source ? tr.source : 'DEX') : 'manual';
        const b = brandFor(tag);
        const hex = '#' + b.color.toString(16).padStart(6, '0');
        const side = tr.kind === 'sell' ? 'Sell' : 'Buy';
        const sideCol = tr.kind === 'sell' ? '#f87171' : '#4ade80';
        const venue = tr.link
          ? `<a class="tx-link" href="${tr.link}" target="_blank" rel="noopener noreferrer">${tag}</a>`
          : tag;
        return `<tr>
          <td style="color:${sideCol}">${side}</td>
          <td>${formatAmt(tr.amount)}</td>
          <td style="color:${hex}">${venue}</td>
          <td style="opacity:0.6">${tr.t}</td>
        </tr>`;
      }).join('');
      const strip = document.getElementById('tapeStrip');
      if (strip) strip.innerHTML = recentTrades.slice(0, 4).map((tr) => `<li class="${tr.kind === 'sell' ? 'sell' : 'buy'}"><b>${tr.kind === 'sell' ? 'Sell' : 'Buy'}</b><span>${formatAmt(tr.amount)}</span><i>${escapeInfoHtml(tr.source || 'DEX')}</i></li>`).join('');
      tradesEl.innerHTML = `<table>
        <thead><tr>
          <th>Side</th><th>Amount</th><th>Where</th><th>Time</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>`;
    }

    const WHALE_ELON = 50e9;
    function isWhale(amount) {
      return Number(amount) >= WHALE_ELON;
    }
    const seenWhales = new Set();
    function celebrate(kind, amount, source, id) {
      if (!isWhale(amount)) return;
      const key = String(id || source || '') + ':' + kind + ':' + Math.round(Number(amount));
      if (seenWhales.has(key)) return;
      seenWhales.add(key);
      if (seenWhales.size > 80) seenWhales.delete(seenWhales.values().next().value);
      const src = source ? `  ${source}` : '';
      bannerEl.className = kind === 'sell' ? 'sell' : 'buy';
      bannerEl.textContent = kind === 'sell'
        ? `Whale sell: ${formatAmt(amount)} ELON${src}, heading for Earth`
        : `Whale buy: ${formatAmt(amount)} ELON${src}, heading for Mars`;
      bannerEl.style.display = 'block';
      flashEl.style.opacity = '1';
      setTimeout(() => { flashEl.style.opacity = '0'; }, 180);
      const orig = camera.position.clone();
      let shakes = 0;
      const shakeId = setInterval(() => {
        camera.position.x = orig.x + (Math.random()-0.5)*2.5;
        camera.position.y = orig.y + (Math.random()-0.5)*2.5;
        shakes++;
        if (shakes > 10) {
          clearInterval(shakeId);
          camera.position.copy(orig);
        }
      }, 30);
      clearTimeout(bannerEl._hide);
      bannerEl._hide = setTimeout(() => { bannerEl.style.display = 'none'; }, 5200);
    }

    function getPlanetWorldPos(planet) {
      return planet.position.clone();
    }

    // Rolling mid price for fairer sell P&L (vs recent trades, not only DexScreener)
    window.marketPrice = window.marketPrice || 0;
    const recentPrices = [];
    let lastChangePct = 0;
    let uniswapPx = 0;
    const sparkTicks = [];
    function drawSpark() {
      const el = document.getElementById('spark');
      if (!el) return;
      const pts = sparkTicks.length === 1 ? [sparkTicks[0], sparkTicks[0]] : sparkTicks;
      if (pts.length < 2) {
        el.innerHTML = '';
        return;
      }
      const w = 170;
      const h = 32;
      const min = Math.min(...pts);
      const max = Math.max(...pts);
      const span = (max - min) || Math.max(min * 0.002, 1e-14);
      const pad = span * 0.12;
      const lo = min - pad;
      const hi = max + pad;
      const rng = hi - lo || 1;
      const up = pts[pts.length - 1] >= pts[0];
      const col = up ? '#7be28b' : '#ff7a5c';
      const d = pts.map((v, i) => {
        const x = (i / (pts.length - 1)) * (w - 4) + 2;
        const y = h - 3 - ((v - lo) / rng) * (h - 6);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      }).join(' ');
      el.innerHTML = `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
        <polyline points="${d}" fill="none" stroke="${col}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>
      </svg>`;
    }
    function notePrice(p) {
      p = Number(p);
      if (!p || p <= 0) return;
      recentPrices.push(p);
      if (recentPrices.length > 40) recentPrices.shift();
      window.marketPrice = p;
      sparkTicks.push(p);
      if (sparkTicks.length > 72) sparkTicks.shift();
      drawSpark();
    }
    function paintSpot(price, change) {
      const p = Number(price);
      if (!(p > 1e-12 && p < 1e-4)) return;
      notePrice(p);
      if (change != null && Number.isFinite(Number(change))) lastChangePct = Number(change);
      const el = document.getElementById('price');
      if (!el) return;
      const priceStr = '$' + p.toFixed(11).replace(/0+$/, '').replace(/\.$/, '');
      let ch = '';
      if (Math.abs(lastChangePct) > 0.05) {
        const pct = lastChangePct;
        const cls = pct >= 0 ? 'up' : 'down';
        ch = ` <span class="${cls}">${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%</span>`;
      }
      el.innerHTML = `${priceStr}${ch}`;
    }
    function applyTapePrice(px) {
      const p = Number(px);
      if (!(p > 1e-12 && p < 1e-4)) return;
      const ref = uniswapPx || window.marketPrice;
      if (ref && Math.abs(p - ref) / ref > 0.04) return;
      paintSpot(p, lastChangePct);
    }
    function midPrice() {
      if (recentPrices.length >= 3) {
        const s = recentPrices.reduce((a, b) => a + b, 0);
        return s / recentPrices.length;
      }
      return window.marketPrice || 0;
    }

    function buildTransferCurve(returning, jitter, isBig) {
      // Full solar-system cruise: swing outward and travel AROUND the sun
      // radius peaks near the outer system (asteroid belt / Jupiter / Saturn)
      const startBody = returning ? mars : earth;
      const endBody = returning ? earth : mars;
      const r0 = startBody.userData.orbitRadius;
      const r1 = endBody.userData.orbitRadius;
      // Outer swing: normal → Jupiter belt; big trades → Saturn region
      const rOuter = isBig ? 220 : 165;
      const sp = startBody.position;
      const ep = endBody.position;
      let a0 = Math.atan2(sp.z, sp.x);
      let a1 = Math.atan2(ep.z, ep.x);
      let delta = a1 - a0;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      // Buys one way, sells the opposite way — scenic but still ends at destination angle
      const buySign = delta >= 0 ? 1 : -1;
      let sign = returning ? buySign : -buySign;
      // Sweep around the system (about 3/4 to 1 lap) ending on dest angle
      let longWay = sign * (Math.PI * 2 - Math.abs(delta));
      if (Math.abs(longWay) < Math.PI * 1.0) longWay = sign * Math.PI * 1.35;
      // Cap extreme multi-lapping
      if (Math.abs(longWay) > Math.PI * 1.85) longWay = sign * Math.PI * 1.75;
      delta = longWay;

      const pts = [];
      const N = 24;
      const elev = (isBig ? 14 : 9) + Math.random() * 6;
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const smooth = t * t * (3 - 2 * t);
        const a = a0 + delta * smooth;
        // Quadratic-ish radius: start → outer mid → end (tours the system)
        const r = r0 * (1 - smooth) * (1 - smooth)
                + rOuter * 2 * smooth * (1 - smooth)
                + r1 * smooth * smooth;
        const y = Math.sin(t * Math.PI) * elev;
        const jx = (Math.random() - 0.5) * jitter * 0.12;
        const jz = (Math.random() - 0.5) * jitter * 0.12;
        pts.push(new THREE.Vector3(Math.cos(a) * r + jx, y, Math.sin(a) * r + jz));
      }
      const sr = (startBody.userData.radius || 4.6) + 2.8;
      const er = (endBody.userData.radius || 4.6) + 2.8;
      pts[0] = sp.clone(); pts[0].y += sr;
      pts[pts.length - 1] = ep.clone(); pts[pts.length - 1].y += er;
      return new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
    }

    function spawnRocket(data = null, returning = false) {
      const src = (data && data.source) ? data.source : (data && data.live ? 'DEX' : 'manual');
      const rocket = createRocket(src);
      rocket.scale.setScalar(0.82);

      const amount = data ? Number(data.amount) : (Math.random()*5e10 + 5e8);
      const isBig = isWhale(amount);
      if (isBig) rocket.scale.setScalar(1.15);

      const curve = buildTransferCurve(returning, 5, isBig);
      const start = curve.getPoint(0);
      rocket.position.copy(start);

      const payload = data || {
        amount: Math.round(amount).toString(),
        hash: '0x' + Math.random().toString(16).slice(2,12) + '…',
        time: new Date().toLocaleTimeString(),
        kind: returning ? 'sell' : 'buy',
        live: false
      };

      if (returning && payload.price != null) {
        notePrice(Number(payload.price));
      }

      rocket.userData = {
        ...rocket.userData,
        state: 'fueling',
        fuel: 0,
        progress: 0,
        curve,
        returning,
        isBig,
        moonPause: 0, // buys pause briefly near moon (t ~ 0.35-0.45)
        data: payload
      };

      const look = curve.getPoint(0.02).sub(start).normalize();
      if (look.lengthSq() > 0.001) {
        rocket.lookAt(rocket.position.clone().add(look));
        rocket.rotateX(Math.PI/2);
      }

      // Cap rockets: prefer removing ones already near destination, never mid-path if avoidable
      while (rockets.length >= 18) {
        let idx = rockets.findIndex(r => (r.userData.progress || 0) >= 0.85);
        if (idx < 0) idx = 0; // only if all are early
        const old = rockets.splice(idx, 1)[0];
        if (old.userData.particles) old.userData.particles.stop();
        if (old.userData.trail) scene.remove(old.userData.trail);
        scene.remove(old);
      }
      if (isBig) {
        const tgeo = new THREE.BufferGeometry();
        tgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(36), 3));
        const trail = new THREE.Line(
          tgeo,
          new THREE.LineBasicMaterial({
            color: returning ? 0xf87171 : 0x4ade80,
            transparent: true,
            opacity: 0.42
          })
        );
        scene.add(trail);
        rocket.userData.trail = trail;
        rocket.userData.trailPts = [];
      }
      scene.add(rocket);
      rockets.push(rocket);

      if (!payload.flight) {
        if (!payload.live) {
          pushTrade(payload.kind, payload.amount, !!payload.live, payload.source, {
            hash: payload.hash,
            link: payload.link,
          });
        }
        if (payload.live) celebrate(payload.kind, payload.amount, payload.source, payload.hash);
      } else {
        bannerEl.className = 'buy';
        bannerEl.textContent = 'LAUNCH  ' + (payload.name || payload.source);
        bannerEl.style.display = 'block';
        setTimeout(() => { bannerEl.style.display = 'none'; }, 5000);
      }

      return rocket;
    }

    // Click / hover rockets or planets
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();
    const hoverEl = document.getElementById('hoverName');
    let dragging = false;
    controls.addEventListener('start', () => {
      dragging = true;
      if (hoverEl) hoverEl.style.display = 'none';
      if (guidedTour) cancelGuidedTour();
    });
    controls.addEventListener('end', () => { dragging = false; });

    function worldTargets() {
      return [
        sunGroup, ...clickablePlanets, station, ...satellites, ...geoSats, ...crafts,
        beltInst, ...namedBelt, ...marsColony, terminator, ...moons,
        ...moonLodGroups.map((g) => g.mesh),
        trojans.mesh, kuiper.mesh, hildas.mesh, centaurs.mesh, oortCloud, ...comets,
        ...auLabelRings.map((e) => e.group),
      ];
    }

    function iconFor(n) {
      n = n || '';
      if (/Sun/.test(n)) return '☀️';
      if (/Starlink|GEO|Intelsat|GOES|GPS|TESS/.test(n)) return '📡';
      if (/Hubble|JWST|Webb|Voyager|New Horizons|Station|Perseverance|Psyche spacecraft/.test(n)) return '🛰️';
      if (/Halley|NEOWISE|Encke|Tempel|Wild 2|Hale|Oumuamua|ʻOumuamua|Borisov|67P|Churyumov|comet/i.test(n)) return '☄️';
      if (/Oort/.test(n)) return '☁️';
      if (/Moon|Phobos|Deimos|Io|Europa|Ganymede|Callisto|Titan|Enceladus|Triton|Charon|Mimas|Rhea|Dione|Tethys|Iapetus|Hyperion|Phoebe|Miranda|Ariel|Umbriel|Titania|Oberon|Proteus|Nereid|Amalthea|Pan|Janus|Dysnomia|Nix|Hydra|Kerberos|Styx|Dactyl|Metis|Adrastea|Thebe|Himalia|Elara|Atlas|Prometheus|Pandora|Epimetheus|Helene|Puck|Sycorax|Naiad|Thalassa|Despina|Galatea|Larissa|Hiʻiaka|Hiiaka|Namaka|Weywot|Xiangliu|Vanth|Dimorphos/.test(n)) return '🌙';
      if (/^1 AU$| orbit$|^Belt mid$/.test(n)) return '⭕';
      if (/Belt|Ceres|Vesta|Pallas|Psyche|Trojan|Hilda|Centaur|Kuiper|Pluto|Haumea|Makemake|Eris|Quaoar|Gonggong|Sedna|Orcus|Salacia|Varuna|Ixion|MS4|Hygiea|Ida|Eros|Bennu|Phaethon|Apophis|Arrokoth|Chariklo|Chiron|Juno|Interamnia|Eunomia|Davida|Euphrosyne|Itokawa|Ryugu|Didymos/.test(n)) return '🪨';
      if (/Colony|Beacon|Habitat|Landing|Olympus|Valles|Phobos Dock/.test(n)) return '📍';
      return '🪐';
    }

    function pickWorld(clientX, clientY) {
      mouse.x = (clientX / viewW()) * 2 - 1;
      mouse.y = -(clientY / viewH()) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);
      const rocketHits = raycaster.intersectObjects(rockets, true);
      if (rocketHits.length) {
        let obj = rocketHits[0].object;
        while (obj.parent && !obj.userData.state) obj = obj.parent;
        const d = obj.userData.data;
        if (d) {
          const name = d.flight
            ? (d.name || 'Launch')
            : `${d.kind === 'sell' ? 'Sell' : 'Buy'} · ${d.source || 'tape'}`;
          return { rocket: true, data: d, name, blurb: '' };
        }
      }
      const hits = raycaster.intersectObjects(worldTargets(), true);
      if (!hits.length) return null;
      let obj = hits[0].object;
      if (obj.userData && obj.userData.moonLod && hits[0].instanceId != null) {
        const entry = obj.userData.lodEntries && obj.userData.lodEntries[hits[0].instanceId];
        if (entry && entry.info) {
          return { rocket: false, info: entry.info, name: entry.info.name };
        }
      }
      while (obj.parent && !obj.userData.info) obj = obj.parent;
      if (obj.userData.info) return { rocket: false, info: obj.userData.info, name: obj.userData.info.name };
      return null;
    }

    window.addEventListener('pointerdown', e => {
      if (viewPaused) return;
      if (e.target.closest('.btn') || e.target.closest('.btn-mute') || e.target.closest('.btn-earth') || e.target.closest('.btn-tour') || e.target.closest('.btn-game') || e.target.closest('.btn-story') || e.target.closest('#gameHub') || e.target.closest('#storyDrops') || e.target.closest('#storyViewer') || e.target.closest('#gameHud') || e.target.closest('#storyDrops') || e.target.closest('#storyViewer') || e.target.closest('#ui') || e.target.closest('#info') || e.target.closest('.btn-story')) return;
      const hit = pickWorld(e.clientX, e.clientY);
      if (!hit) return;
      if (hit.rocket) {
        const d = hit.data;
        if (d.flight) {
          infoEl.style.display = 'block';
          const href = d.link ? `<br><a class="tx-link" href="${d.link}" target="_blank" rel="noopener noreferrer">Watch / details</a>` : '';
          infoEl.innerHTML = `<strong>${d.name || 'Launch'}</strong><br>${d.source || ''} · ${d.status || 'LIVE'}<br>${d.pad || ''} ${d.location || ''}${href}`;
          clearTimeout(infoEl._hide);
          infoEl._hide = setTimeout(() => infoEl.style.display = 'none', 8000);
          return;
        }
        const badge = d.live
          ? (d.kind === 'sell' ? '<span style="color:#f87171"> ● SELL</span>' : '<span style="color:#4ade80"> ● BUY</span>')
          : '<span style="opacity:0.5"> (manual)</span>';
        infoEl.style.display = 'block';
        const pathLine = d.kind === 'sell' ? 'Coming home the long way round' : 'Going the long way round';
        const href = d.link
          ? `<br><a class="tx-link" href="${d.link}" target="_blank" rel="noopener noreferrer">View transaction</a>`
          : '';
        infoEl.innerHTML = `<strong>${d.kind==='sell'?'Mars to Earth':'Earth to Mars'}${badge}</strong><br>
            ${Number(d.amount).toLocaleString()} ELON<br>${pathLine}<br>${d.source ? d.source + ', ' : ''}${d.time}${href}`;
        clearTimeout(infoEl._hide);
        infoEl._hide = setTimeout(() => infoEl.style.display = 'none', 5500);
        return;
      }
      const p = hit.info;
      const icon = '';
      infoEl.style.display = 'block';
      infoEl.innerHTML = infoHtml(p, { icon });
      clearTimeout(infoEl._hide);
      infoEl._hide = setTimeout(() => infoEl.style.display = 'none', canExplore(p.name) ? 30000 : 9000);
    });

    let hoverAt = 0;
    window.addEventListener('pointermove', (e) => {
      if (!hoverEl || dragging || viewPaused) return;
      if (e.target.closest('#ui') || e.target.closest('.btn-mute') || e.target.closest('.btn-earth') || e.target.closest('.btn-tour') || e.target.closest('.btn-game') || e.target.closest('.btn-story') || e.target.closest('#gameHub') || e.target.closest('#storyDrops') || e.target.closest('#storyViewer')) {
        hoverEl.style.display = 'none';
        return;
      }
      const now = performance.now();
      if (now - hoverAt < 40) return;
      hoverAt = now;
      const hit = pickWorld(e.clientX, e.clientY);
      if (!hit || !hit.name) {
        hoverEl.style.display = 'none';
        return;
      }
      hoverEl.textContent = hit.name;
      hoverEl.style.display = 'block';
      hoverEl.style.left = e.clientX + 'px';
      hoverEl.style.top = e.clientY + 'px';
    });



    // ========== MISSION GAMES HUB (preview) ==========
    // Defense-only — score only, no rewards. No Pilot.
    const gameBtn = document.getElementById('gameBtn');
    const gameHubEl = document.getElementById('gameHub');
    const gameHudEl = document.getElementById('gameHud');
    const gameHudLine = document.getElementById('gameHudLine');
    const gameHudHint = document.getElementById('gameHudHint');
    const gameResultEl = document.getElementById('gameResult');
    const defenseModeBtn = document.getElementById('defenseModeBtn');
    const gameQuitBtn = document.getElementById('gameQuitBtn');

    let gameState = 'idle'; // idle | defense
    let gameControlsPrev = null;
    let gameCamSave = null;
    let gameTargetSave = null;
    let gameFovSave = null;
    let gameCtrlLimits = null;
    let defenseEmptyDown = null;
    let gameKeys = Object.create(null);
    let gameRay = new THREE.Raycaster();
    let gameMouseNdc = new THREE.Vector2();

    const _gV0 = new THREE.Vector3();
    const _gV1 = new THREE.Vector3();
    const _gV2 = new THREE.Vector3();
    const _gV3 = new THREE.Vector3();

    // Defense runtime
    let defenseDebris = [];
    let defenseBeams = [];
    let defenseHardpoints = []; // synthetic Mars turrets (earth uses live Starlinks)
    let defenseScore = 0;
    let defenseEarthHp = 100;
    let defenseMarsHp = 100;
    let defenseWave = 1;
    let defenseWaveTimer = 0;
    let defenseSpawnLeft = 0;
    let defenseSpawnGap = 0;
    let defenseFocus = 'overview'; // overview | earth | mars — free-look only; BOTH planets stay protected
    let defenseDone = false;
    let defensePressureT = 0; // MC pressure callout cooldown
    let defenseHpFlashEarth = 0;
    let defenseHpFlashMars = 0;
    let defenseRoundTime = 0;
    let defenseOrbitAng = 0;
    let defenseWavePause = 0;
    let defenseWaveBannerT = 0;
    let defenseWaveBanner = '';
    let defenseHpFlashT = 0;
    let defenseFireCd = 0;
    let defenseAim = null; // { rock, downX, downY, pointerId } — click-to-shoot lock
    let defenseTapHintT = 4.0;
    let defenseWeaponTier = 1; // 1..3
    let defenseIntercepts = 0;
    let defenseDifficulty = 'medium'; // easy | medium | hard
    let defenseAiming = false;
    // Combo / powerups / boss / sat damage (polish pass)
    let defenseCombo = 0;
    let defenseComboMul = 1;
    let defenseComboTimer = 0;
    let defensePowerups = [];
    let defenseOverchargeT = 0;
    let defenseSlowMoT = 0;
    let defenseBossSpawned = false;
    let defenseBossAlive = false;
    let defenseThreatEls = [];
    let defenseSfxWavePlayed = false;
    const DEFENSE_WAVES = 5;
    const DEFENSE_MAX_DEBRIS = 22; // concurrent on-screen cap (waves spawn more over time)
    // Initial look only — player then orbits / pans / zooms freely (not locked)
    const DEFENSE_CAM_DIST = 168;
    const DEFENSE_CAM_Y = 62;
    const DEFENSE_FOV = 55;
    const DEFENSE_SPAWN_MIN = 58;
    const DEFENSE_SPAWN_SPAN = 28; // 58–86: on-screen with cam ~205 / FOV 55
    const ROCK_PALETTE = [0x6b5a4a, 0x8a7a68, 0x5c5348, 0x7a6e5e, 0x4a453c, 0x9a8b78, 0x736658, 0x554c42];

    const DEFENSE_DIFF = {
      easy:   { hp: 140, speedMul: 0.72, aimTolDeg: 16, spawnMul: 0.85, denser: 0.9, label: 'Easy' },
      medium: { hp: 100, speedMul: 1.0,  aimTolDeg: 11, spawnMul: 1.0,  denser: 1.0, label: 'Medium' },
      hard:   { hp: 70,  speedMul: 1.35, aimTolDeg: 7,  spawnMul: 1.2,  denser: 1.25, label: 'Hard' },
    };

    const MC_WAVE_LINES = {
      1: [
        'Earth and Mars both need you. Watch them both.',
        'Small rocks coming in. Tap them and the batteries fire.',
      ],
      2: [
        'MC: Wave 2 — sustained inbound cluster. Keep those intercepts clean.',
        'MC: Wave 2 — denser traffic. Earn that Wide Net upgrade.',
      ],
      3: [
        'MC: Wave 3 — Hold the line. Heavy rocks inbound — double-tap the big ones.',
        'MC: Wave 3 — Dogelon Defense net hot. Twin Pulse unlocks on score.',
      ],
      4: [
        'MC: Wave 4 — heavy rocks. Mission Control is watching.',
        'MC: Wave 4 — sustained assault. Intercept clean.',
      ],
      5: [
        'MC: Wave 5 — final inbound barrage. Clear the sky.',
        'MC: Wave 5 — last call. Make every beam count.',
      ],
    };

    let defenseShakeT = 0;
    let defenseShakeAmp = 0;
    let defenseKillFlashT = 0;

    function diffCfg() {
      return DEFENSE_DIFF[defenseDifficulty] || DEFENSE_DIFF.medium;
    }
    function weaponCfg() {
      // T1 solid lance → T2 faster/brighter/wider pad → T3 Twin Pulse (dual/chain)
      if (defenseWeaponTier >= 3) {
        return {
          name: 'T3 Twin Pulse', label: 'Twin Pulse', short: 'T3',
          range: 100, tolBonus: 4.0, cd: 0.34, beams: 2, pulseSpread: 0.09,
          beamW: 1.2, color: 0xa8ffff, core: 0xffffff, brightness: 1.55
        };
      }
      if (defenseWeaponTier >= 2) {
        return {
          name: 'T2 Wide Net', label: 'Wide Net', short: 'T2',
          range: 92, tolBonus: 3.2, cd: 0.42, beams: 1, pulseSpread: 0,
          beamW: 1.4, color: 0x55ffff, core: 0xddffff, brightness: 1.35
        };
      }
      return {
        name: 'T1 Starlink Lance', label: 'Starlink Lance', short: 'T1',
        range: 82, tolBonus: 0, cd: 0.72, beams: 1, pulseSpread: 0,
        beamW: 1.0, color: 0x22ffee, core: 0xccffff, brightness: 1.0
      };
    }
    function maybeUpgradeWeapon() {
      if (defenseWeaponTier < 2 && (defenseIntercepts >= 6 || defenseWave >= 3)) {
        defenseWeaponTier = 2;
        defenseWaveBanner = 'MC: Weapon upgrade — T2 Wide Net online';
        defenseWaveBannerT = 2.0;
        playDefenseSfx('upgrade');
      }
      if (defenseWeaponTier < 3 && (defenseIntercepts >= 14 || defenseWave >= 5)) {
        defenseWeaponTier = 3;
        defenseWaveBanner = 'MC: Weapon upgrade — T3 Twin Pulse online';
        defenseWaveBannerT = 2.0;
        playDefenseSfx('upgrade');
      }
    }

    function effectiveWeaponCfg() {
      const w = Object.assign({}, weaponCfg());
      if (defenseOverchargeT > 0) {
        w.cd = Math.max(0.18, w.cd * 0.55);
        w.brightness = (w.brightness || 1) * 1.45;
        w.beamW = (w.beamW || 1) * 1.25;
        w.tolBonus = (w.tolBonus || 0) + 2.5;
        w.range = (w.range || 82) + 10;
        w.label = w.label + ' +OC';
        w.name = w.name + ' +OC';
      }
      return w;
    }

    // ---- Defense SFX (respects global muted / ensureAudio) ----
    function playDefenseSfx(kind) {
      try {
        const ctx = ensureAudio();
        if (!ctx || muted) return;
        const now = ctx.currentTime;
        const master = ctx.createGain();
        master.gain.value = 0.45;
        master.connect(ctx.destination);
        function beep(freq, dur, type, vol, delay) {
          const o = ctx.createOscillator();
          const g = ctx.createGain();
          o.type = type || 'sine';
          o.frequency.setValueAtTime(freq, now + (delay || 0));
          g.gain.setValueAtTime(0.0001, now + (delay || 0));
          g.gain.exponentialRampToValueAtTime(vol || 0.2, now + (delay || 0) + 0.01);
          g.gain.exponentialRampToValueAtTime(0.0001, now + (delay || 0) + dur);
          o.connect(g); g.connect(master);
          o.start(now + (delay || 0));
          o.stop(now + (delay || 0) + dur + 0.02);
        }
        function noiseWhoosh(dur, vol) {
          const nLen = Math.floor(ctx.sampleRate * dur);
          const buf = ctx.createBuffer(1, nLen, ctx.sampleRate);
          const d = buf.getChannelData(0);
          for (let i = 0; i < nLen; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / nLen, 1.4);
          const src = ctx.createBufferSource();
          src.buffer = buf;
          const f = ctx.createBiquadFilter();
          f.type = 'bandpass';
          f.frequency.value = 700;
          f.Q.value = 0.7;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, now);
          g.gain.exponentialRampToValueAtTime(vol || 0.18, now + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
          src.connect(f); f.connect(g); g.connect(master);
          src.start(now); src.stop(now + dur + 0.02);
        }
        if (kind === 'shoot') { beep(880, 0.08, 'square', 0.12); beep(1320, 0.06, 'sine', 0.08, 0.02); }
        else if (kind === 'kill') { beep(520, 0.07, 'triangle', 0.16); beep(780, 0.1, 'sine', 0.12, 0.04); noiseWhoosh(0.12, 0.1); }
        else if (kind === 'bossKill') { beep(180, 0.2, 'sawtooth', 0.22); beep(360, 0.25, 'triangle', 0.18, 0.05); beep(720, 0.3, 'sine', 0.14, 0.12); noiseWhoosh(0.35, 0.22); }
        else if (kind === 'impact') { beep(90, 0.22, 'sawtooth', 0.28); noiseWhoosh(0.28, 0.25); }
        else if (kind === 'powerup') { beep(660, 0.08, 'sine', 0.14); beep(990, 0.1, 'sine', 0.14, 0.06); beep(1320, 0.14, 'triangle', 0.12, 0.12); }
        else if (kind === 'wave') { beep(220, 0.15, 'triangle', 0.14); beep(330, 0.18, 'sine', 0.12, 0.1); beep(440, 0.2, 'sine', 0.1, 0.2); }
        else if (kind === 'boss') { beep(110, 0.25, 'sawtooth', 0.2); beep(165, 0.3, 'triangle', 0.16, 0.08); noiseWhoosh(0.4, 0.2); }
        else if (kind === 'upgrade') { beep(440, 0.1, 'sine', 0.12); beep(660, 0.12, 'sine', 0.12, 0.08); beep(880, 0.16, 'triangle', 0.14, 0.16); }
        else if (kind === 'satHit') { beep(200, 0.12, 'square', 0.14); beep(140, 0.18, 'sawtooth', 0.1, 0.05); }
        else if (kind === 'mc') { beep(480, 0.05, 'sine', 0.08); beep(480, 0.05, 'sine', 0.06, 0.08); }
        else if (kind === 'combo') { beep(1000 + defenseCombo * 40, 0.06, 'sine', 0.1); }
      } catch (e) {}
    }

    function showGameHub(show) {
      if (!gameHubEl) return;
      if (show) gameHubEl.removeAttribute('hidden');
      else gameHubEl.setAttribute('hidden', '');
    }
    function showGameHud(show) {
      if (!gameHudEl) return;
      if (show) gameHudEl.removeAttribute('hidden');
      else gameHudEl.setAttribute('hidden', '');
    }
    function setGameResult(msg, lose) {
      if (!gameResultEl) return;
      if (!msg) {
        gameResultEl.setAttribute('hidden', '');
        gameResultEl.textContent = '';
        gameResultEl.classList.remove('lose');
        return;
      }
      gameResultEl.removeAttribute('hidden');
      gameResultEl.textContent = msg;
      gameResultEl.classList.toggle('lose', !!lose);
    }
    function setHud(line, hint, opts) {
      opts = opts || {};
      if (gameHudLine) gameHudLine.textContent = line || '';
      if (gameHudHint) {
        let extra = '';
        if (opts.earthHp != null || opts.marsHp != null) {
          const ePct = Math.max(0, Math.min(100, opts.earthHp != null ? opts.earthHp : 0));
          const mPct = Math.max(0, Math.min(100, opts.marsHp != null ? opts.marsHp : 0));
          const eHurt = opts.earthHpFlash ? ' hurt' : '';
          const mHurt = opts.marsHpFlash ? ' hurt' : '';
          extra += '<div class="hp-dual">' +
            `<div class="hp-row earth"><span class="hp-lbl">Earth</span><div class="hp-bar${eHurt}"><i style="transform:scaleX(${ePct / 100})"></i></div></div>` +
            `<div class="hp-row mars"><span class="hp-lbl">Mars</span><div class="hp-bar${mHurt}"><i style="transform:scaleX(${mPct / 100})"></i></div></div>` +
            '</div>';
        } else if (opts.hp != null) {
          const pct = Math.max(0, Math.min(100, opts.hp));
          const hurt = opts.hpFlash ? ' hurt' : '';
          extra += `<div class="hp-bar${hurt}"><i style="transform:scaleX(${pct / 100})"></i></div>`;
        }
        if (opts.weaponTag) {
          extra += `<div class="weapon-tag">${opts.weaponTag}</div>`;
        }
        if (opts.comboTag) {
          extra += `<div class="combo-tag">${opts.comboTag}</div>`;
        }
        if (opts.buffTag) {
          extra += `<div class="buff-tag">${opts.buffTag}</div>`;
        }
        if (opts.waveBanner) {
          extra += `<div class="wave-banner">${String(opts.waveBanner).replace(/^MC: /, '')}</div>`;
        }
        if (opts.ctrlHint) {
          extra += `<div class="ctrl-hint">${opts.ctrlHint}</div>`;
        }
        const hintText = hint || '';
        if (extra) {
          gameHudHint.innerHTML = (hintText ? `<div>${hintText}</div>` : '') + extra;
        } else {
          gameHudHint.textContent = hintText;
        }
      }
      if (gameHudEl) {
        gameHudEl.classList.toggle('defense-hud', gameState === 'defense');
      }
    }

    function ensureDiffRow() {
      if (!gameHubEl || document.getElementById('defenseDiffRow')) return;
      const modes = gameHubEl.querySelector('.game-modes');
      if (!modes || !modes.parentNode) return;
      const row = document.createElement('div');
      row.id = 'defenseDiffRow';
      row.className = 'defense-diff-row';
      row.innerHTML =
        '<span class="diff-label">How hard?</span>' +
        '<div class="diff-btns">' +
        '<button type="button" data-diff="easy" class="diff-btn">Easy</button>' +
        '<button type="button" data-diff="medium" class="diff-btn active">Medium</button>' +
        '<button type="button" data-diff="hard" class="diff-btn">Hard</button>' +
        '</div>';
      modes.parentNode.insertBefore(row, modes.nextSibling);
      row.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-diff]');
        if (!btn) return;
        e.preventDefault();
        e.stopPropagation();
        defenseDifficulty = btn.getAttribute('data-diff') || 'medium';
        row.querySelectorAll('.diff-btn').forEach((b) => {
          b.classList.toggle('active', b.getAttribute('data-diff') === defenseDifficulty);
        });
      });
    }
    ensureDiffRow();

    function setDefenseControlsEnabled(on) {
      try {
        controls.enabled = !!on;
        if (on) {
          controls.enableRotate = true;
          controls.enablePan = true;
          controls.enableZoom = true;
          controls.enableDamping = true;
        }
      } catch (e) {}
    }

    function applyDefenseOrbitRig() {
      try {
        controls.minDistance = 10;
        controls.maxDistance = Math.max(controls.maxDistance || 1200, 2200);
        controls.enablePan = true;
        controls.enableZoom = true;
        controls.enableRotate = true;
        controls.enableDamping = true;
        controls.dampingFactor = 0.08;
        controls.screenSpacePanning = true;
        controls.enabled = true;
      } catch (e) {}
    }

    function snapDefenseCameraTo(planet, opts) {
      if (!planet || !planet.position) return;
      opts = opts || {};
      const tPos = planet.position.clone();
      const r = planet.userData.radius || 5;
      const dist = opts.dist != null ? opts.dist : Math.max(r * 14, 110);
      const elev = opts.elev != null ? opts.elev : dist * 0.32;
      let offset = camera.position.clone().sub(controls.target);
      offset.y = 0;
      if (offset.lengthSq() < 1e-4) {
        const ang = defenseOrbitAng || 0;
        offset.set(Math.cos(ang), 0, Math.sin(ang));
      }
      offset.normalize();
      camera.position.set(
        tPos.x + offset.x * dist,
        tPos.y + elev,
        tPos.z + offset.z * dist
      );
      controls.target.copy(tPos);
      try { controls.update(); } catch (e) {}
    }

    // Wide mid-point shot framing BOTH Earth and Mars (protect corridor overview)
    function snapDefenseOverview(opts) {
      opts = opts || {};
      if (!earth || !mars) return;
      const ePos = earth.position.clone();
      const mPos = mars.position.clone();
      const mid = ePos.clone().add(mPos).multiplyScalar(0.5);
      const sep = Math.max(1, ePos.distanceTo(mPos));
      const dist = opts.dist != null ? opts.dist : Math.max(sep * 1.05, DEFENSE_CAM_DIST * 1.35, 240);
      const elev = opts.elev != null ? opts.elev : Math.max(dist * 0.36, DEFENSE_CAM_Y * 1.15);
      const axis = mPos.clone().sub(ePos);
      if (axis.lengthSq() < 1e-6) axis.set(1, 0, 0);
      axis.normalize();
      let side = new THREE.Vector3().crossVectors(axis, new THREE.Vector3(0, 1, 0));
      if (side.lengthSq() < 1e-4) side = new THREE.Vector3().crossVectors(axis, new THREE.Vector3(1, 0, 0));
      side.normalize();
      // Prefer existing camera side so overview doesn't flip every press
      const fromCam = camera.position.clone().sub(mid);
      fromCam.y = 0;
      if (fromCam.lengthSq() > 1e-4 && fromCam.dot(side) < 0) side.multiplyScalar(-1);
      camera.position.set(
        mid.x + side.x * dist,
        mid.y + elev,
        mid.z + side.z * dist
      );
      controls.target.copy(mid);
      defenseFocus = 'overview';
      try { controls.update(); } catch (e) {}
    }

    function ensureDefenseCamBar() {
      if (!gameHudEl || document.getElementById('defenseCamBar')) return;
      const bar = document.createElement('div');
      bar.id = 'defenseCamBar';
      bar.className = 'defense-cam-bar';
      bar.innerHTML =
        '<button type="button" data-cam="overview" title="Earth–Mars overview (0 / O)">Both</button>' +
        '<button type="button" data-cam="earth" title="Focus Earth (1)">Earth</button>' +
        '<button type="button" data-cam="mars" title="Focus Mars (2)">Mars</button>';
      gameHudEl.appendChild(bar);
      bar.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-cam]');
        if (!btn) return;
        e.preventDefault();
        e.stopPropagation();
        if (gameState !== 'defense') return;
        const cam = btn.getAttribute('data-cam');
        if (cam === 'overview') snapDefenseOverview();
        else if (cam === 'mars') { defenseFocus = 'mars'; snapDefenseCameraTo(mars); }
        else { defenseFocus = 'earth'; snapDefenseCameraTo(earth); }
      });
    }

    function saveCameraForGame() {
      gameCamSave = camera.position.clone();
      gameTargetSave = controls.target.clone();
      gameControlsPrev = controls.enabled;
      gameFovSave = camera.fov;
      try {
        gameCtrlLimits = {
          minDistance: controls.minDistance,
          maxDistance: controls.maxDistance,
          enablePan: controls.enablePan,
          enableZoom: controls.enableZoom,
          enableRotate: controls.enableRotate,
          screenSpacePanning: controls.screenSpacePanning,
          dampingFactor: controls.dampingFactor
        };
      } catch (e) {
        gameCtrlLimits = null;
      }
    }
    function restoreCameraFromGame() {
      if (gameCamSave) camera.position.copy(gameCamSave);
      if (gameTargetSave) controls.target.copy(gameTargetSave);
      if (gameFovSave != null) {
        camera.fov = gameFovSave;
        camera.updateProjectionMatrix();
      }
      if (gameCtrlLimits) {
        try {
          controls.minDistance = gameCtrlLimits.minDistance;
          controls.maxDistance = gameCtrlLimits.maxDistance;
          controls.enablePan = gameCtrlLimits.enablePan;
          controls.enableZoom = gameCtrlLimits.enableZoom;
          controls.enableRotate = gameCtrlLimits.enableRotate;
          controls.screenSpacePanning = gameCtrlLimits.screenSpacePanning;
          if (gameCtrlLimits.dampingFactor != null) controls.dampingFactor = gameCtrlLimits.dampingFactor;
        } catch (e) {}
      }
      try { controls.enabled = gameControlsPrev != null ? gameControlsPrev : true; } catch (e) {}
      try { controls.update(); } catch (e) {}
      gameCamSave = null;
      gameTargetSave = null;
      gameControlsPrev = null;
      gameFovSave = null;
      gameCtrlLimits = null;
    }

    function clearDefenseHardpoints() {
      for (const h of defenseHardpoints) {
        if (h && h.userData && h.userData.defenseSynthetic) {
          scene.remove(h);
          try {
            h.traverse((c) => {
              if (c.geometry) c.geometry.dispose();
              if (c.material) {
                if (Array.isArray(c.material)) c.material.forEach((m) => m.dispose());
                else c.material.dispose();
              }
            });
          } catch (e) {}
        }
      }
      defenseHardpoints.length = 0;
    }

    function clearDefenseEntities() {
      defenseAim = null;
      defenseAiming = false;
      defenseEmptyDown = null;
      for (const d of defenseDebris) {
        disposeDebrisTrail(d);
        scene.remove(d);
        disposeRockTree(d);
      }
      defenseDebris.length = 0;
      for (const b of defenseBeams) {
        scene.remove(b);
        try {
          if (b.geometry) b.geometry.dispose();
          if (b.material) b.material.dispose();
        } catch (e) {}
      }
      defenseBeams.length = 0;
      for (const p of defensePowerups) {
        scene.remove(p);
        disposeRockTree(p);
      }
      defensePowerups.length = 0;
      clearDefenseThreatArrows();
      resetDefenseSatStatus();
      clearDefenseHardpoints();
      defenseBossSpawned = false;
      defenseBossAlive = false;
      defenseOverchargeT = 0;
      defenseSlowMoT = 0;
      defenseCombo = 0;
      defenseComboMul = 1;
      defenseComboTimer = 0;
    }

    function clearDefenseThreatArrows() {
      const layer = document.getElementById('defenseThreatLayer');
      if (layer) layer.innerHTML = '';
      defenseThreatEls = [];
    }

    function ensureThreatLayer() {
      let layer = document.getElementById('defenseThreatLayer');
      if (!layer) {
        layer = document.createElement('div');
        layer.id = 'defenseThreatLayer';
        layer.setAttribute('aria-hidden', 'true');
        document.body.appendChild(layer);
      }
      return layer;
    }

    function resetDefenseSatStatus() {
      const lists = [];
      if (typeof satellites !== 'undefined') lists.push(satellites);
      for (const h of defenseHardpoints) lists.push([h]);
      for (const list of lists) {
        for (const sat of list) {
          if (!sat || !sat.userData) continue;
          sat.userData.defenseOffline = false;
          sat.userData.defenseRepairT = 0;
          if (sat.userData._defensePrevOpacity == null) continue;
          try {
            sat.traverse((c) => {
              if (c.material && c.material.opacity != null && c.userData && c.userData._defOp != null) {
                c.material.opacity = c.userData._defOp;
                c.material.transparent = c.userData._defTrans || false;
              }
            });
          } catch (e) {}
        }
      }
    }

    function markSatOffline(sat) {
      if (!sat || !sat.userData || sat.userData.defenseOffline) return;
      sat.userData.defenseOffline = true;
      sat.userData.defenseRepairT = 8.5; // auto-repair
      try {
        sat.traverse((c) => {
          if (c.material && c.material.opacity != null) {
            c.userData = c.userData || {};
            if (c.userData._defOp == null) {
              c.userData._defOp = c.material.opacity;
              c.userData._defTrans = c.material.transparent;
            }
            c.material.transparent = true;
            c.material.opacity = Math.min(0.28, (c.userData._defOp || 1) * 0.3);
          }
        });
      } catch (e) {}
      playDefenseSfx('satHit');
      const marsNode = !!(sat.userData && sat.userData.defenseSynthetic);
      defenseWaveBanner = marsNode
        ? 'MC: Mars battery offline '
        : 'MC: Starlink node offline ';
      defenseWaveBannerT = 1.5;
      playDefenseSfx('mc');
    }

    function tickSatRepairs(dt) {
      const lists = [];
      if (typeof satellites !== 'undefined') lists.push(satellites);
      if (defenseHardpoints.length) lists.push(defenseHardpoints);
      for (const list of lists) {
        for (const sat of list) {
          if (!sat || !sat.userData || !sat.userData.defenseOffline) continue;
          sat.userData.defenseRepairT = (sat.userData.defenseRepairT || 0) - dt;
          if (sat.userData.defenseRepairT <= 0) {
            sat.userData.defenseOffline = false;
            sat.userData.defenseRepairT = 0;
            try {
              sat.traverse((c) => {
                if (c.material && c.userData && c.userData._defOp != null) {
                  c.material.opacity = c.userData._defOp;
                  c.material.transparent = c.userData._defTrans || false;
                }
              });
            } catch (e) {}
            defenseWaveBanner = 'MC: Node back online';
            defenseWaveBannerT = 1.0;
          }
        }
      }
    }

    function planetById(id) {
      return id === 'mars' ? mars : earth;
    }

    function pickDebrisTargetId() {
      // Split waves: both colonies under fire. Slight Earth bias early, even later.
      const r = Math.random();
      if (defenseWave <= 1) return r < 0.58 ? 'earth' : 'mars';
      if (defenseWave === 2) return r < 0.52 ? 'earth' : 'mars';
      // Waves 3+: near 50/50, with rare "split pressure" already covered by per-rock rolls
      return r < 0.5 ? 'earth' : 'mars';
    }

    function syncDefenseHardpoints() {
      clearDefenseHardpoints();
      // Dual protect: Earth keeps live Starlinks; Mars always gets synthetic battery shell
      const planet = mars;
      const tPos = planet.position;
      const shell = (planet.userData.radius || 5) + 3.8;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.2;
        const elev = ((i % 3) - 1) * 1.6;
        const g = new THREE.Group();
        const bead = new THREE.Mesh(
          new THREE.SphereGeometry(0.55, 8, 6),
          new THREE.MeshBasicMaterial({
            color: 0xffb060, transparent: true, opacity: 0.85
          })
        );
        g.add(bead);
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.7, 1.05, 16),
          new THREE.MeshBasicMaterial({
            color: 0xff8844, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false
          })
        );
        ring.rotation.x = Math.PI / 2;
        g.add(ring);
        g.position.set(
          tPos.x + Math.cos(a) * shell,
          tPos.y + elev,
          tPos.z + Math.sin(a) * shell
        );
        g.userData.defenseSynthetic = true;
        g.userData.shellAng = a;
        g.userData.shellElev = elev;
        g.userData.shellR = shell;
        g.userData.homePlanet = 'mars';
        scene.add(g);
        defenseHardpoints.push(g);
      }
    }

    function updateHardpointFollow() {
      if (!defenseHardpoints.length) return;
      const planet = mars;
      const tPos = planet.position;
      for (const h of defenseHardpoints) {
        if (!h.userData.defenseSynthetic) continue;
        const a = h.userData.shellAng;
        const shell = (planet.userData.radius || 5) + 3.8;
        h.userData.shellR = shell;
        h.position.set(
          tPos.x + Math.cos(a) * shell,
          tPos.y + h.userData.shellElev,
          tPos.z + Math.sin(a) * shell
        );
      }
    }

    function defenseFireSources() {
      const list = [];
      if (typeof satellites !== 'undefined' && satellites.length) {
        for (const s of satellites) list.push(s);
      }
      for (const h of defenseHardpoints) list.push(h);
      return list.filter((s) => s && s.userData && !s.userData.defenseOffline);
    }

    function allDefenseNodes() {
      const list = [];
      if (typeof satellites !== 'undefined' && satellites.length) {
        for (const s of satellites) list.push(s);
      }
      for (const h of defenseHardpoints) list.push(h);
      return list;
    }

    function makeRockyGeo(size) {
      // Irregular low-poly rock: subdivided icosa/dodeca with vertex noise + crater dents
      const useIco = Math.random() > 0.4;
      const geo = useIco
        ? new THREE.IcosahedronGeometry(size, 1)
        : new THREE.DodecahedronGeometry(size * 0.95, 0);
      const pos = geo.attributes.position;
      const v = new THREE.Vector3();
      const seed = Math.random() * 1000;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        const nx = Math.sin(v.x * 3.1 + seed) * Math.cos(v.y * 2.7 + seed * 0.7);
        const ny = Math.sin(v.y * 2.9 + seed * 1.3) * Math.cos(v.z * 3.3);
        const nz = Math.sin(v.z * 2.4 + seed * 0.5) * Math.cos(v.x * 2.1);
        let n = 0.78 + Math.random() * 0.42 + (nx + ny + nz) * 0.06;
        // Occasional crater indent
        if (Math.random() < 0.11) n *= 0.62 + Math.random() * 0.12;
        v.multiplyScalar(Math.max(0.45, n));
        pos.setXYZ(i, v.x, v.y, v.z);
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
      return geo;
    }

    // ---- Asteroid visibility trio: sun rim, dust trail, hot proximity pulse ----
    const _rimSun = new THREE.Vector3(0, 0, 0);
    const _rimCam = new THREE.Vector3();
    const DEFENSE_HOT_PROX = 22; // world units beyond hit shell → danger cue

    function makeSunRimShell(size, boss) {
      const geo = new THREE.IcosahedronGeometry(size * 1.08, 1);
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uSunPos: { value: _rimSun },
          uCamPos: { value: _rimCam },
          uColor: { value: new THREE.Color(boss ? 0xffaa66 : 0xe8c090) },
          uIntensity: { value: boss ? 0.72 : 0.52 }
        },
        vertexShader: `
          varying vec3 vWorldNormal;
          varying vec3 vWorldPos;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            vWorldNormal = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform vec3 uSunPos;
          uniform vec3 uCamPos;
          uniform vec3 uColor;
          uniform float uIntensity;
          varying vec3 vWorldNormal;
          varying vec3 vWorldPos;
          void main() {
            vec3 n = normalize(vWorldNormal);
            vec3 viewDir = normalize(uCamPos - vWorldPos);
            vec3 sunDir = normalize(uSunPos - vWorldPos);
            float fres = pow(1.0 - max(dot(n, viewDir), 0.0), 2.75);
            float lit = max(dot(n, sunDir), 0.0);
            // Thin bright edge on the sunlit side — warm rock, not neon
            float rim = fres * smoothstep(0.02, 0.55, lit);
            float a = clamp(rim * uIntensity, 0.0, 0.85);
            if (a < 0.012) discard;
            gl_FragColor = vec4(uColor * (0.55 + a), a);
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.FrontSide
      });
      const shell = new THREE.Mesh(geo, mat);
      shell.userData.defenseRim = true;
      shell.renderOrder = 2;
      return shell;
    }

    function makeDustTrail(size, heavy, boss) {
      const N = boss ? 14 : (heavy ? 11 : 9);
      const positions = new Float32Array(N * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const col = boss ? 0xc87850 : (heavy ? 0xb89870 : 0xa89078);
      const mat = new THREE.PointsMaterial({
        color: col,
        size: Math.max(0.35, size * (boss ? 0.42 : 0.32)),
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
        sizeAttenuation: true,
        blending: THREE.AdditiveBlending
      });
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      pts.renderOrder = 1;
      pts.userData.defenseTrail = true;
      scene.add(pts);
      return {
        mesh: pts,
        history: [],
        max: N,
        accum: 0,
        baseSize: mat.size
      };
    }

    function attachDebrisVisuals(rock, size, opts) {
      const heavy = !!(opts && opts.heavy);
      const boss = !!(opts && opts.boss);
      const rim = makeSunRimShell(size, boss);
      rock.add(rim);
      const trail = makeDustTrail(size, heavy, boss);
      rock.userData.rim = rim;
      rock.userData.trail = trail;
      rock.userData.baseEmissiveHex = rock.material.emissive
        ? rock.material.emissive.getHex()
        : (boss ? 0x4a1208 : (heavy ? 0x3a1808 : 0x1a1208));
      rock.userData.baseEmissiveIntensity = rock.material.emissiveIntensity != null
        ? rock.material.emissiveIntensity
        : (boss ? 0.45 : (heavy ? 0.28 : 0.12));
      rock.userData.hotPulse = 0;
      rock.userData.glowBaseOpacity = rock.userData.glow
        ? (rock.userData.glow.material.opacity || (boss ? 0.22 : 0.1))
        : 0.1;
      rock.userData.glowBaseColor = rock.userData.glow
        ? rock.userData.glow.material.color.getHex()
        : (boss ? 0xff4422 : (heavy ? 0xaa6644 : 0x887766));
    }

    function disposeDebrisTrail(rock) {
      const t = rock && rock.userData && rock.userData.trail;
      if (!t) return;
      if (t.mesh) {
        scene.remove(t.mesh);
        try {
          if (t.mesh.geometry) t.mesh.geometry.dispose();
          if (t.mesh.material) t.mesh.material.dispose();
        } catch (e) {}
      }
      rock.userData.trail = null;
    }

    function updateDustTrail(rock, dt) {
      const t = rock.userData.trail;
      if (!t || !t.mesh) return;
      const spd = rock.userData.vel ? rock.userData.vel.length() : 0;
      t.accum += dt;
      // Sample often enough for a short motion streak
      const sampleEvery = 0.028;
      if (t.accum >= sampleEvery || t.history.length === 0) {
        t.accum = 0;
        t.history.unshift(rock.position.x, rock.position.y, rock.position.z);
        while (t.history.length > t.max * 3) t.history.pop();
      }
      const arr = t.mesh.geometry.attributes.position.array;
      const n = t.max;
      for (let i = 0; i < n; i++) {
        const hi = i * 3;
        if (hi + 2 < t.history.length) {
          arr[i * 3] = t.history[hi];
          arr[i * 3 + 1] = t.history[hi + 1];
          arr[i * 3 + 2] = t.history[hi + 2];
        } else {
          arr[i * 3] = rock.position.x;
          arr[i * 3 + 1] = rock.position.y;
          arr[i * 3 + 2] = rock.position.z;
        }
      }
      t.mesh.geometry.attributes.position.needsUpdate = true;
      // Subtle fade — brighter when moving; boost when far / off Earth–Mars corridor
      const motion = Math.min(1, spd / 9);
      const sil = rock.userData.silBoost || 0;
      t.mesh.material.opacity = (0.18 + motion * 0.38 + sil * 0.28) * (rock.userData.boss ? 1.15 : 1);
      t.mesh.material.size = t.baseSize * (0.85 + motion * 0.35 + sil * 0.4);
    }

    function corridorSilhouetteBoost(rock) {
      // Stronger rim/trail when rock is far from camera or off the Earth–Mars protect axis
      if (!earth || !mars || !rock) return 0;
      const e = earth.position;
      const m = mars.position;
      const axis = _gV2.copy(m).sub(e);
      const axisLen = axis.length();
      if (axisLen < 1e-3) return 0;
      axis.multiplyScalar(1 / axisLen);
      const fromE = _gV3.copy(rock.position).sub(e);
      const along = fromE.dot(axis);
      const closest = _gV0.copy(e).addScaledVector(axis, Math.max(0, Math.min(axisLen, along)));
      const offAxis = rock.position.distanceTo(closest);
      const offNorm = Math.min(1, offAxis / Math.max(40, axisLen * 0.22));
      const camDist = camera.position.distanceTo(rock.position);
      const farNorm = Math.min(1, Math.max(0, (camDist - 90) / 140));
      return Math.max(0, Math.min(1, offNorm * 0.65 + farNorm * 0.55));
    }

    function updateSunRim(rock) {
      const rim = rock.userData.rim;
      if (!rim || !rim.material || !rim.material.uniforms) return;
      // Sun at origin; camera from live view
      rim.material.uniforms.uCamPos.value.copy(camera.position);
      // Hot pulse + inbound silhouette boost (off-corridor / far)
      const hot = rock.userData.hotPulse || 0;
      const sil = rock.userData.silBoost || 0;
      const base = rock.userData.boss ? 0.72 : 0.52;
      rim.material.uniforms.uIntensity.value = base + hot * 0.35 + sil * 0.42;
    }

    function updateHotPulse(rock, dist, rockHit, approaching) {
      const proxR = rockHit + DEFENSE_HOT_PROX;
      let hot = 0;
      if (approaching && dist < proxR) {
        hot = 1 - Math.max(0, (dist - rockHit) / Math.max(1e-3, DEFENSE_HOT_PROX));
        hot = Math.max(0, Math.min(1, hot));
        hot = hot * hot; // ease-in near planet
      }
      rock.userData.hotPulse = hot;

      // Don't fight hurt-flash while it's active
      if (rock.userData.hurtFlash > 0) return;

      const baseHex = rock.userData.baseEmissiveHex != null
        ? rock.userData.baseEmissiveHex
        : 0x1a1208;
      const baseInt = rock.userData.baseEmissiveIntensity != null
        ? rock.userData.baseEmissiveIntensity
        : 0.12;

      if (rock.material && rock.material.emissive) {
        if (hot > 0.02) {
          const pulse = 0.55 + 0.45 * Math.sin(defenseRoundTime * 7.5 + rock.id * 0.7);
          // Amber → red as danger rises
          const r = 0x3a + Math.floor(hot * pulse * 0xc0);
          const g = 0x18 + Math.floor(hot * pulse * 0x40);
          const b = 0x08 + Math.floor(hot * (1 - pulse) * 0x10);
          const hex = (Math.min(255, r) << 16) | (Math.min(255, g) << 8) | Math.min(255, b);
          rock.material.emissive.setHex(hex);
          rock.material.emissiveIntensity = baseInt + hot * pulse * (rock.userData.boss ? 0.7 : 0.55);
        } else {
          rock.material.emissive.setHex(baseHex);
          rock.material.emissiveIntensity = baseInt;
        }
      }

      if (rock.userData.glow && rock.userData.glow.material) {
        const gBase = rock.userData.glowBaseOpacity != null
          ? rock.userData.glowBaseOpacity
          : 0.1;
        const gCol = rock.userData.glowBaseColor != null
          ? rock.userData.glowBaseColor
          : 0x887766;
        if (hot > 0.02) {
          const pulse = 0.55 + 0.45 * Math.sin(defenseRoundTime * 7.5 + rock.id * 0.7);
          rock.userData.glow.material.opacity = gBase + hot * pulse * 0.28;
          rock.userData.glow.material.color.setHex(hot > 0.55 ? 0xff5533 : 0xee8844);
        } else {
          rock.userData.glow.material.opacity = gBase + Math.sin(defenseRoundTime * 3.5) * 0.06;
          rock.userData.glow.material.color.setHex(gCol);
        }
      }
    }

    function makeDebris(targetPos, planetId) {
      const cfg = diffCfg();
      // Later waves: rare larger "heavy" rocks that need 2 hits
      const heavyChance = defenseWave >= 3 ? (0.07 + (defenseWave - 2) * 0.045) : 0;
      const heavy = Math.random() < heavyChance;
      const size = heavy
        ? (2.35 + Math.random() * 1.15)
        : (0.95 + Math.random() * 1.45);
      const geo = makeRockyGeo(size);
      const baseColor = ROCK_PALETTE[Math.floor(Math.random() * ROCK_PALETTE.length)];
      const rough = 0.78 + Math.random() * 0.2;
      const mat = new THREE.MeshStandardMaterial({
        color: baseColor,
        roughness: rough,
        metalness: 0.04 + Math.random() * 0.1,
        emissive: heavy ? 0x3a1808 : 0x1a1208,
        emissiveIntensity: heavy ? 0.28 : 0.12
      });
      const rock = new THREE.Mesh(geo, mat);

      // Multi-sphere blob lumps for extra irregularity
      const lumpN = 1 + Math.floor(Math.random() * 3);
      for (let L = 0; L < lumpN; L++) {
        const ls = size * (0.28 + Math.random() * 0.38);
        const lump = new THREE.Mesh(
          new THREE.IcosahedronGeometry(ls, 0),
          new THREE.MeshStandardMaterial({
            color: ROCK_PALETTE[Math.floor(Math.random() * ROCK_PALETTE.length)],
            roughness: 0.88, metalness: 0.05,
            emissive: 0x151008, emissiveIntensity: 0.08
          })
        );
        const a = Math.random() * Math.PI * 2;
        const b = (Math.random() - 0.5) * Math.PI;
        const r = size * (0.55 + Math.random() * 0.35);
        lump.position.set(
          Math.cos(a) * Math.cos(b) * r,
          Math.sin(b) * r,
          Math.sin(a) * Math.cos(b) * r
        );
        rock.add(lump);
      }

      // Subtle crater dark spots
      const craterN = 2 + Math.floor(Math.random() * 3);
      for (let c = 0; c < craterN; c++) {
        const cs = size * (0.1 + Math.random() * 0.16);
        const crater = new THREE.Mesh(
          new THREE.SphereGeometry(cs, 6, 5),
          new THREE.MeshStandardMaterial({
            color: 0x2a2420, roughness: 1, metalness: 0,
            emissive: 0x000000, emissiveIntensity: 0
          })
        );
        const a = Math.random() * Math.PI * 2;
        const b = (Math.random() - 0.5) * Math.PI;
        const r = size * (0.82 + Math.random() * 0.12);
        crater.position.set(
          Math.cos(a) * Math.cos(b) * r,
          Math.sin(b) * r,
          Math.sin(a) * Math.cos(b) * r
        );
        rock.add(crater);
      }

      // Soft dust halo (subtle — not lava glow)
      const glow = new THREE.Mesh(
        new THREE.SphereGeometry(size * 1.45, 10, 8),
        new THREE.MeshBasicMaterial({
          color: heavy ? 0xaa6644 : 0x887766,
          transparent: true, opacity: heavy ? 0.18 : 0.1, depthWrite: false
        })
      );
      rock.add(glow);

      // Generous invisible click pad (T2/T3 widen further via pickRadiusPx)
      const padMul = 3.5 + (heavy ? 0.4 : 0);
      const hitPad = new THREE.Mesh(
        new THREE.SphereGeometry(size * padMul, 8, 6),
        new THREE.MeshBasicMaterial({
          transparent: true, opacity: 0, depthWrite: false
        })
      );
      hitPad.userData.defenseHitPad = true;
      rock.add(hitPad);

      const ang = Math.random() * Math.PI * 2;
      // Free-cam: inbound from a fuller sphere, not a flat elevated ring
      const elev = (Math.random() - 0.5) * 0.85;
      const dir = new THREE.Vector3(Math.cos(ang), elev, Math.sin(ang)).normalize();
      const dist = DEFENSE_SPAWN_MIN + Math.random() * DEFENSE_SPAWN_SPAN;
      rock.position.copy(targetPos).addScaledVector(dir, dist);
      // CRITICAL: aim at planet center with tiny jitter well inside hit radius
      const jitter = 0.9;
      const aim = targetPos.clone().add(new THREE.Vector3(
        (Math.random() - 0.5) * jitter,
        (Math.random() - 0.5) * jitter * 0.5,
        (Math.random() - 0.5) * jitter
      ));
      const inbound = aim.sub(rock.position).normalize();
      const speed = (5.0 + Math.random() * 3.0 + defenseWave * 0.45) * cfg.speedMul * (heavy ? 0.82 : 1);
      rock.userData = {
        vel: inbound.multiplyScalar(speed),
        // Slow tumble
        spin: new THREE.Vector3(
          (Math.random() - 0.5) * 2,
          (Math.random() - 0.5) * 2,
          (Math.random() - 0.5) * 2
        ).multiplyScalar(0.28 + Math.random() * 0.4),
        alive: true,
        glow,
        size,
        hp: heavy ? 2 : 1,
        maxHp: heavy ? 2 : 1,
        heavy: !!heavy,
        boss: false,
        hurtFlash: 0,
        homePlanet: planetId === 'mars' ? 'mars' : 'earth',
        homeTarget: targetPos.clone(),
        silBoost: 0
      };
      scene.add(rock);
      attachDebrisVisuals(rock, size, { heavy: !!heavy, boss: false });
      return rock;
    }

    function makeBossDebris(targetPos, planetId) {
      const cfg = diffCfg();
      const size = 4.2 + Math.random() * 1.1;
      const geo = makeRockyGeo(size);
      const mat = new THREE.MeshStandardMaterial({
        color: 0x5a4030,
        roughness: 0.92,
        metalness: 0.08,
        emissive: 0x4a1208,
        emissiveIntensity: 0.45
      });
      const rock = new THREE.Mesh(geo, mat);
      // Extra lumps
      for (let L = 0; L < 5; L++) {
        const ls = size * (0.22 + Math.random() * 0.35);
        const lump = new THREE.Mesh(
          new THREE.IcosahedronGeometry(ls, 0),
          new THREE.MeshStandardMaterial({
            color: ROCK_PALETTE[Math.floor(Math.random() * ROCK_PALETTE.length)],
            roughness: 0.9, metalness: 0.06,
            emissive: 0x2a0a04, emissiveIntensity: 0.2
          })
        );
        const a = Math.random() * Math.PI * 2;
        const b = (Math.random() - 0.5) * Math.PI;
        const r = size * (0.5 + Math.random() * 0.4);
        lump.position.set(Math.cos(a) * Math.cos(b) * r, Math.sin(b) * r, Math.sin(a) * Math.cos(b) * r);
        rock.add(lump);
      }
      for (let c = 0; c < 6; c++) {
        const cs = size * (0.08 + Math.random() * 0.14);
        const crater = new THREE.Mesh(
          new THREE.SphereGeometry(cs, 6, 5),
          new THREE.MeshStandardMaterial({ color: 0x1a1410, roughness: 1, metalness: 0 })
        );
        const a = Math.random() * Math.PI * 2;
        const b = (Math.random() - 0.5) * Math.PI;
        const r = size * 0.88;
        crater.position.set(Math.cos(a) * Math.cos(b) * r, Math.sin(b) * r, Math.sin(a) * Math.cos(b) * r);
        rock.add(crater);
      }
      const glow = new THREE.Mesh(
        new THREE.SphereGeometry(size * 1.55, 12, 10),
        new THREE.MeshBasicMaterial({
          color: 0xff4422, transparent: true, opacity: 0.22, depthWrite: false
        })
      );
      rock.add(glow);
      const hitPad = new THREE.Mesh(
        new THREE.SphereGeometry(size * 3.2, 8, 6),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
      );
      hitPad.userData.defenseHitPad = true;
      rock.add(hitPad);
      const ang = Math.random() * Math.PI * 2;
      const elev = (Math.random() - 0.5) * 0.55;
      const dir = new THREE.Vector3(Math.cos(ang), elev, Math.sin(ang)).normalize();
      const dist = DEFENSE_SPAWN_MIN + 8 + Math.random() * DEFENSE_SPAWN_SPAN;
      rock.position.copy(targetPos).addScaledVector(dir, dist);
      const aim = targetPos.clone();
      const inbound = aim.sub(rock.position).normalize();
      const hp = 3 + Math.min(2, Math.floor(defenseWave / 2)); // 3–5
      const speed = (3.6 + Math.random() * 1.4 + defenseWave * 0.25) * cfg.speedMul;
      rock.userData = {
        vel: inbound.multiplyScalar(speed),
        spin: new THREE.Vector3(0.2, 0.35, 0.15).multiplyScalar(0.55),
        alive: true,
        glow,
        size,
        hp,
        maxHp: hp,
        heavy: true,
        boss: true,
        hurtFlash: 0,
        homePlanet: planetId === 'mars' ? 'mars' : 'earth',
        homeTarget: targetPos.clone(),
        silBoost: 0
      };
      scene.add(rock);
      attachDebrisVisuals(rock, size, { heavy: true, boss: true });
      defenseBossSpawned = true;
      defenseBossAlive = true;
      const bossLabel = (planetId === 'mars') ? 'Mars' : 'Earth';
      defenseWaveBanner = `MC: BOSS ROCK inbound on ${bossLabel} — multi-hit! All batteries free!`;
      defenseWaveBannerT = 2.4;
      playDefenseSfx('boss');
      playDefenseSfx('mc');
      return rock;
    }

    function makePowerup(kind, atPos) {
      const colors = { shield: 0x44ff99, overcharge: 0x66ccff, slowmo: 0xffcc44 };
      const labels = { shield: 'SHIELD', overcharge: 'OVERCHARGE', slowmo: 'SLOW-MO' };
      const col = colors[kind] || 0xffffff;
      const g = new THREE.Group();
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(1.1, 0),
        new THREE.MeshBasicMaterial({
          color: col, transparent: true, opacity: 0.92,
          depthWrite: false, blending: THREE.AdditiveBlending
        })
      );
      g.add(core);
      const shell = new THREE.Mesh(
        new THREE.SphereGeometry(1.7, 12, 10),
        new THREE.MeshBasicMaterial({
          color: col, transparent: true, opacity: 0.22,
          depthWrite: false, blending: THREE.AdditiveBlending
        })
      );
      g.add(shell);
      const pad = new THREE.Mesh(
        new THREE.SphereGeometry(4.5, 8, 6),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
      );
      pad.userData.defensePickupPad = true;
      g.add(pad);
      g.position.copy(atPos);
      g.userData = {
        kind,
        label: labels[kind] || kind,
        life: 14,
        spin: 1.8,
        alive: true,
        bob: Math.random() * Math.PI * 2
      };
      scene.add(g);
      defensePowerups.push(g);
      return g;
    }

    function maybeDropPowerup(atPos) {
      // ~18% drop on kill; slightly higher on boss chips handled separately
      if (Math.random() > 0.18) return;
      const kinds = ['shield', 'overcharge', 'slowmo'];
      const kind = kinds[Math.floor(Math.random() * kinds.length)];
      makePowerup(kind, atPos.clone().add(new THREE.Vector3(
        (Math.random() - 0.5) * 2,
        (Math.random() - 0.5) * 2,
        (Math.random() - 0.5) * 2
      )));
    }

    function applyPowerup(kind) {
      const cfg = diffCfg();
      playDefenseSfx('powerup');
      if (kind === 'shield') {
        const heal = Math.round(cfg.hp * 0.18);
        const side = Math.round(heal * 0.35);
        // Prefer topping up the more damaged colony; splash heal the other
        if (defenseEarthHp <= defenseMarsHp) {
          defenseEarthHp = Math.min(cfg.hp, defenseEarthHp + heal);
          defenseMarsHp = Math.min(cfg.hp, defenseMarsHp + side);
          defenseWaveBanner = `MC: Shield charge — Earth +${heal} · Mars +${side}`;
        } else {
          defenseMarsHp = Math.min(cfg.hp, defenseMarsHp + heal);
          defenseEarthHp = Math.min(cfg.hp, defenseEarthHp + side);
          defenseWaveBanner = `MC: Shield charge — Mars +${heal} · Earth +${side}`;
        }
        defenseWaveBannerT = 1.4;
      } else if (kind === 'overcharge') {
        defenseOverchargeT = Math.max(defenseOverchargeT, 7.5);
        defenseWaveBanner = 'MC: Overcharge online — fire rate boosted';
        defenseWaveBannerT = 1.5;
      } else if (kind === 'slowmo') {
        defenseSlowMoT = Math.max(defenseSlowMoT, 6.5);
        defenseWaveBanner = 'MC: Slow-mo field — swarm decelerated';
        defenseWaveBannerT = 1.5;
      }
      playDefenseSfx('mc');
    }

    function collectPowerup(p) {
      if (!p || !p.userData || !p.userData.alive) return;
      p.userData.alive = false;
      applyPowerup(p.userData.kind);
      scene.remove(p);
      disposeRockTree(p);
      const idx = defensePowerups.indexOf(p);
      if (idx >= 0) defensePowerups.splice(idx, 1);
    }

    function registerComboKill(isBoss) {
      defenseCombo += 1;
      defenseComboTimer = 2.4;
      defenseComboMul = Math.min(5, 1 + Math.floor((defenseCombo - 1) / 2) * 0.5);
      // 1, 1, 1.5, 1.5, 2, 2, ...
      defenseComboMul = Math.min(5, 1 + Math.floor(defenseCombo / 2) * 0.5);
      if (defenseCombo >= 2) playDefenseSfx('combo');
      if (isBoss) playDefenseSfx('bossKill');
      else playDefenseSfx('kill');
    }

    function breakCombo() {
      if (defenseCombo > 0) {
        defenseCombo = 0;
        defenseComboMul = 1;
        defenseComboTimer = 0;
      }
    }

    function pulseBeam(from, to, hit, opts) {
      opts = opts || {};
      const wpn = opts.wpn || effectiveWeaponCfg();
      const bw = (opts.beamW != null ? opts.beamW : (wpn.beamW || 1)) * (hit ? 1 : 0.72);
      const col = opts.color != null ? opts.color : (hit ? (wpn.color || 0x22ffee) : 0xff44cc);
      const coreCol = opts.core != null ? opts.core : (hit ? (wpn.core || 0xccffff) : 0xffccee);
      const bright = hit ? (wpn.brightness || 1) : 0.8;
      const dir = _gV0.copy(to).sub(from);
      const len = dir.length();
      if (len < 0.2) return;
      dir.normalize();
      // Outer glow sheath
      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.55 * bw, 0.28 * bw, len, 10, 1, true),
        new THREE.MeshBasicMaterial({
          color: col,
          transparent: true,
          opacity: Math.min(0.98, 0.72 * bright),
          depthWrite: false,
          blending: THREE.AdditiveBlending
        })
      );
      mesh.position.copy(from).addScaledVector(dir, len * 0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      mesh.userData.life = hit ? 0.42 : 0.26;
      mesh.userData.life0 = mesh.userData.life;
      mesh.userData.baseOpacity = Math.min(0.98, 0.72 * bright);
      scene.add(mesh);
      defenseBeams.push(mesh);
      // Mid glow
      const mid = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28 * bw, 0.14 * bw, len, 8, 1, true),
        new THREE.MeshBasicMaterial({
          color: col,
          transparent: true,
          opacity: Math.min(1, 0.9 * bright),
          depthWrite: false,
          blending: THREE.AdditiveBlending
        })
      );
      mid.position.copy(mesh.position);
      mid.quaternion.copy(mesh.quaternion);
      mid.userData.life = mesh.userData.life;
      mid.userData.life0 = mesh.userData.life0;
      mid.userData.baseOpacity = Math.min(1, 0.9 * bright);
      scene.add(mid);
      defenseBeams.push(mid);
      // Hot core streak
      const core = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11 * bw, 0.06 * bw, len, 6, 1, true),
        new THREE.MeshBasicMaterial({
          color: coreCol,
          transparent: true,
          opacity: hit ? 0.95 : 0.5,
          depthWrite: false,
          blending: THREE.AdditiveBlending
        })
      );
      core.position.copy(mesh.position);
      core.quaternion.copy(mesh.quaternion);
      core.userData.life = mesh.userData.life;
      core.userData.life0 = mesh.userData.life0;
      core.userData.baseOpacity = hit ? 0.95 : 0.5;
      scene.add(core);
      defenseBeams.push(core);
      if (hit) spawnImpactBurst(to.clone(), wpn);
    }

    function spawnImpactBurst(at, wpn) {
      if (!at) return;
      const col = (wpn && wpn.color) || 0x22ffee;
      const coreCol = (wpn && wpn.core) || 0xccffff;
      // Expanding flash disc
      const flash = new THREE.Mesh(
        new THREE.SphereGeometry(0.55, 10, 8),
        new THREE.MeshBasicMaterial({
          color: coreCol, transparent: true, opacity: 0.95,
          depthWrite: false, blending: THREE.AdditiveBlending
        })
      );
      flash.position.copy(at);
      flash.userData.life = 0.28;
      flash.userData.life0 = 0.28;
      flash.userData.baseOpacity = 0.95;
      flash.userData.burstGrow = 3.8;
      scene.add(flash);
      defenseBeams.push(flash);
      // Outer ring burst
      const ring = new THREE.Mesh(
        new THREE.SphereGeometry(0.9, 12, 10),
        new THREE.MeshBasicMaterial({
          color: col, transparent: true, opacity: 0.55,
          depthWrite: false, blending: THREE.AdditiveBlending,
          wireframe: false
        })
      );
      ring.position.copy(at);
      ring.userData.life = 0.34;
      ring.userData.life0 = 0.34;
      ring.userData.baseOpacity = 0.55;
      ring.userData.burstGrow = 5.2;
      scene.add(ring);
      defenseBeams.push(ring);
    }

    function triggerKillFeedback(at) {
      defenseShakeT = 0.14;
      defenseShakeAmp = 0.55;
      defenseKillFlashT = 0.1;
      if (flashEl) {
        flashEl.classList.add('kill-flash');
        flashEl.style.opacity = '0.32';
        setTimeout(() => {
          flashEl.style.opacity = '0';
          flashEl.classList.remove('kill-flash');
        }, 90);
      }
      if (at) spawnImpactBurst(at, effectiveWeaponCfg());
    }

    function disposeRockTree(obj) {
      try {
        obj.traverse((c) => {
          if (c.geometry) c.geometry.dispose();
          if (c.material) {
            if (Array.isArray(c.material)) c.material.forEach((m) => m.dispose());
            else c.material.dispose();
          }
        });
      } catch (e) {}
    }

    function destroyDebris(rock, points) {
      if (!rock || !rock.userData.alive) return;
      const wasBoss = !!(rock.userData && rock.userData.boss);
      const scored = (points || 0) > 0;
      rock.userData.alive = false;
      if (scored) {
        const mul = defenseComboMul || 1;
        let pts = Math.floor((points || 50) * mul);
        if (wasBoss) pts = Math.floor(pts * 2.2) + 200;
        defenseScore += pts;
        registerComboKill(wasBoss);
        maybeDropPowerup(rock.position);
        if (wasBoss) {
          defenseBossAlive = false;
          defenseWaveBanner = `MC: Boss rock destroyed! +${pts} · combo x${mul}`;
          defenseWaveBannerT = 1.8;
          // Guaranteed powerup from boss
          makePowerup(['shield', 'overcharge', 'slowmo'][Math.floor(Math.random() * 3)], rock.position.clone());
        }
        triggerKillFeedback(rock.position.clone());
      }
      const pos = rock.position.clone();
      disposeDebrisTrail(rock);
      scene.remove(rock);
      disposeRockTree(rock);
      const idx = defenseDebris.indexOf(rock);
      if (idx >= 0) defenseDebris.splice(idx, 1);
      if (wasBoss) defenseBossAlive = false;
    }

    function damageDebris(rock, points) {
      if (!rock || !rock.userData || !rock.userData.alive) return false;
      const hp = rock.userData.hp != null ? rock.userData.hp : 1;
      if (hp > 1) {
        rock.userData.hp = hp - 1;
        rock.userData.hurtFlash = 0.35;
        defenseScore += Math.floor((points || 50) * 0.35 * (defenseComboMul || 1));
        spawnImpactBurst(rock.position.clone(), effectiveWeaponCfg());
        playDefenseSfx('shoot');
        if (rock.material && rock.material.emissive) {
          rock.material.emissive.setHex(rock.userData.boss ? 0xff2200 : 0xff6622);
          rock.material.emissiveIntensity = rock.userData.boss ? 0.75 : 0.55;
        }
        const left = rock.userData.hp;
        if (rock.userData.boss) {
          defenseWaveBanner = `MC: Boss armor cracked — ${left} hits left!`;
          defenseWaveBannerT = 1.1;
        } else {
          defenseWaveBanner = 'MC: Heavy rock cracked — one more hit';
          defenseWaveBannerT = 1.0;
        }
        return false;
      }
      destroyDebris(rock, points);
      return true;
    }

    function mcLineForWave(w) {
      const arr = MC_WAVE_LINES[w] || MC_WAVE_LINES[1];
      return arr[Math.floor(Math.random() * arr.length)];
    }

    function beginDefenseWave() {
      const cfg = diffCfg();
      // ~1.7–1.9× prior spawn counts; longer gaps → sustained assault (5 waves kept)
      const base = Math.round((5.5 + defenseWave * 3.6) * cfg.spawnMul * cfg.denser);
      defenseSpawnLeft = Math.min(36, base); // total per wave (cap concurrent separately)
      defenseSpawnGap = 0.55;
      defenseWaveTimer = 34 + defenseWave * 4;
      defenseWaveBanner = mcLineForWave(defenseWave);
      defenseWaveBannerT = 2.4;
      if (defenseWave > 1) defenseWavePause = 2.55; // longer MC breath between waves
      defenseBossSpawned = false; // one boss per eligible wave
      defenseSfxWavePlayed = false;
      maybeUpgradeWeapon();
      playDefenseSfx('wave');
      playDefenseSfx('mc');
    }

    function startDefenseMode() {
      cancelGuidedTour();
      cancelMarsFly(false);
      clearDefenseEntities();
      gameState = 'defense';
      const cfg = diffCfg();
      defenseScore = 0;
      defenseEarthHp = cfg.hp;
      defenseMarsHp = cfg.hp;
      defenseWave = 1;
      defenseDone = false;
      defenseFocus = 'overview';
      defenseRoundTime = 0;
      defenseOrbitAng = Math.random() * Math.PI * 2;
      defenseWavePause = 0;
      defenseHpFlashT = 0;
      defenseHpFlashEarth = 0;
      defenseHpFlashMars = 0;
      defensePressureT = 0;
      defenseFireCd = 0;
      defenseWeaponTier = 1;
      defenseIntercepts = 0;
      defenseTapHintT = 4.5;
      defenseAiming = false;
      defenseEmptyDown = null;
      defenseCombo = 0;
      defenseComboMul = 1;
      defenseComboTimer = 0;
      defenseOverchargeT = 0;
      defenseSlowMoT = 0;
      defenseBossSpawned = false;
      defenseBossAlive = false;
      showGameHub(false);
      showGameHud(true);
      saveCameraForGame();
      applyDefenseOrbitRig();
      setDefenseControlsEnabled(true);
      ensureDefenseCamBar();
      ensureThreatLayer();

      syncDefenseHardpoints();
      if (camera.fov !== DEFENSE_FOV) {
        camera.fov = DEFENSE_FOV;
        camera.updateProjectionMatrix();
      }
      // Start on Earth–Mars corridor overview so BOTH protect targets are framed
      snapDefenseOverview({ dist: Math.max(DEFENSE_CAM_DIST * 1.45, 260), elev: DEFENSE_CAM_Y * 1.25 });

      beginDefenseWave();
      const wpn = weaponCfg();
      defenseShakeT = 0;
      defenseShakeAmp = 0;
      defenseKillFlashT = 0;
      defenseWaveBanner = 'Earth and Mars both need you. Watch them both.';
      defenseWaveBannerT = 2.6;
      setHud(
        `Wave 1 of ${DEFENSE_WAVES}`,
        '',
        {
          earthHp: (defenseEarthHp / cfg.hp) * 100,
          marsHp: (defenseMarsHp / cfg.hp) * 100,
          weaponTag: wpn.label,
          waveBanner: defenseWaveBanner,
          ctrlHint: 'Tap a rock to fire. Drag to look around.'
        }
      );
      try { unlockAudio(); } catch (e) {}
      playDefenseSfx('wave');
      playDefenseSfx('mc');
      if (gameBtn) gameBtn.classList.add('active');
    }

    function endDefense(win, detail) {
      if (defenseDone) return;
      defenseDone = true;
      const cfg = diffCfg();
      clearDefenseThreatArrows();
      const msg = win
        ? `Defense clear! ${cfg.label} · ${DEFENSE_WAVES} waves · Score ${defenseScore} · ${weaponCfg().name}`
        : `Defense failed — ${detail || 'colony hit'} · ${cfg.label} · Score ${defenseScore}`;
      quitToHub(msg, !win);
    }

    function nearestHardpoint(worldPt) {
      let best = null;
      let bestD = Infinity;
      const list = defenseFireSources();
      for (const sat of list) {
        if (!sat || !sat.position) continue;
        const d = sat.position.distanceTo(worldPt);
        if (d < bestD) { bestD = d; best = sat; }
      }
      return best;
    }

    function screenDist(ax, ay, bx, by) {
      const dx = ax - bx, dy = ay - by;
      return Math.hypot(dx, dy);
    }

    function projectToScreen(v3) {
      const v = v3.clone().project(camera);
      return {
        x: (v.x * 0.5 + 0.5) * viewW(),
        y: (-v.y * 0.5 + 0.5) * viewH(),
        ok: v.z > -1 && v.z < 1
      };
    }

    function nearestHardpointInRange(worldPt, range) {
      let best = null;
      let bestD = range != null ? range : Infinity;
      const list = defenseFireSources();
      for (const sat of list) {
        if (!sat || !sat.position) continue;
        const d = sat.position.distanceTo(worldPt);
        if (d <= bestD) { bestD = d; best = sat; }
      }
      return best;
    }

    function pickRadiusPx() {
      const cfg = diffCfg();
      const wpn = effectiveWeaponCfg();
      // Generous click pad; Easy + T2/T3 / Overcharge slightly wider
      return 72 + (cfg.aimTolDeg || 11) * 1.15 + (wpn.tolBonus || 0) * 8;
    }

    function debrisRootFromHit(obj) {
      let cur = obj;
      while (cur) {
        if (defenseDebris.indexOf(cur) >= 0) return cur;
        cur = cur.parent;
      }
      return null;
    }

    function pickDebrisNearPointer(clientX, clientY) {
      if (!defenseDebris.length) return null;
      gameMouseNdc.x = (clientX / viewW()) * 2 - 1;
      gameMouseNdc.y = -(clientY / viewH()) * 2 + 1;
      gameRay.setFromCamera(gameMouseNdc, camera);
      const hits = gameRay.intersectObjects(defenseDebris, true);
      for (const h of hits) {
        const rock = debrisRootFromHit(h.object);
        if (rock && rock.userData && rock.userData.alive) return rock;
      }
      // Screen-space proximity so small/far rocks stay easy to tap
      const pad = pickRadiusPx();
      let best = null;
      let bestD = Infinity;
      for (const rock of defenseDebris) {
        if (!rock.userData || !rock.userData.alive) continue;
        const sp = projectToScreen(rock.position);
        if (!sp.ok) continue;
        const extra = (rock.userData.size || 1.2) * 16 + (rock.userData.boss ? 28 : 0);
        const d = screenDist(sp.x, sp.y, clientX, clientY);
        if (d < pad + extra && d < bestD) {
          bestD = d;
          best = rock;
        }
      }
      return best;
    }

    function powerupRootFromHit(obj) {
      let cur = obj;
      while (cur) {
        if (defensePowerups.indexOf(cur) >= 0) return cur;
        cur = cur.parent;
      }
      return null;
    }

    function pickPowerupNearPointer(clientX, clientY) {
      if (!defensePowerups.length) return null;
      gameMouseNdc.x = (clientX / viewW()) * 2 - 1;
      gameMouseNdc.y = -(clientY / viewH()) * 2 + 1;
      gameRay.setFromCamera(gameMouseNdc, camera);
      const hits = gameRay.intersectObjects(defensePowerups, true);
      for (const h of hits) {
        const p = powerupRootFromHit(h.object);
        if (p && p.userData && p.userData.alive) return p;
      }
      let best = null;
      let bestD = Infinity;
      for (const p of defensePowerups) {
        if (!p.userData || !p.userData.alive) continue;
        const sp = projectToScreen(p.position);
        if (!sp.ok) continue;
        const d = screenDist(sp.x, sp.y, clientX, clientY);
        if (d < 56 && d < bestD) { bestD = d; best = p; }
      }
      return best;
    }

    function tryFireAtRock(rock) {
      if (!rock || !rock.userData || !rock.userData.alive || defenseFireCd > 0) return false;
      const wpn = effectiveWeaponCfg();
      playDefenseSfx('shoot');
      const targetPos = rock.position.clone();
      let sat = nearestHardpointInRange(targetPos, wpn.range);
      if (!sat) {
        sat = nearestHardpoint(targetPos);
        if (sat && sat.position) {
          const origin = sat.position.clone();
          const dir = targetPos.clone().sub(origin);
          if (dir.lengthSq() > 1e-6) {
            dir.normalize();
            pulseBeam(origin, origin.clone().addScaledVector(dir, wpn.range * 0.85), false, { wpn });
          }
          defenseFireCd = Math.min(wpn.cd, 0.35);
          defenseWaveBanner = 'MC: Out of range — close on that rock';
          defenseWaveBannerT = 0.9;
        }
        return false;
      }
      defenseFireCd = wpn.cd;
      const origin = sat.position.clone();
      pulseBeam(origin, targetPos, true, { wpn });
      const pts = 80 + defenseWeaponTier * 15 + (rock.userData.heavy ? 25 : 0);
      if (damageDebris(rock, pts)) defenseIntercepts += 1;

      // T3 Twin Pulse: chain second target nearby, else dual offset visual burst
      if (wpn.beams >= 2) {
        let second = null;
        let secondD = 26;
        for (const other of defenseDebris) {
          if (!other.userData || !other.userData.alive) continue;
          if (other === rock) continue;
          const d = other.position.distanceTo(targetPos);
          if (d < secondD && sat.position.distanceTo(other.position) <= wpn.range) {
            secondD = d;
            second = other;
          }
        }
        if (second) {
          const sat2 = nearestHardpointInRange(second.position, wpn.range) || sat;
          pulseBeam(sat2.position.clone(), second.position.clone(), true, { wpn, beamW: (wpn.beamW || 1) * 0.92 });
          const pts2 = 80 + defenseWeaponTier * 15 + (second.userData.heavy ? 25 : 0);
          if (damageDebris(second, pts2)) defenseIntercepts += 1;
        } else {
          const dir = targetPos.clone().sub(origin);
          if (dir.lengthSq() > 1e-6) {
            dir.normalize();
            const up = Math.abs(dir.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
            const side = new THREE.Vector3().crossVectors(dir, up).normalize();
            // Dual-beam visual when no chain target
            pulseBeam(
              origin.clone().addScaledVector(side, 0.55),
              targetPos.clone().addScaledVector(side, 1.2),
              true,
              { wpn, beamW: (wpn.beamW || 1) * 0.85 }
            );
          }
        }
      }
      maybeUpgradeWeapon();
      return true;
    }

    function applyPlanetImpact(rock) {
      const bossHit = !!(rock && rock.userData && rock.userData.boss);
      const targetId = (rock && rock.userData && rock.userData.homePlanet === 'mars') ? 'mars' : 'earth';
      destroyDebris(rock, 0);
      breakCombo();
      let dmg = Math.round(12 * (defenseDifficulty === 'hard' ? 1.15 : 1));
      if (bossHit) dmg = Math.round(dmg * 2.2);
      if (targetId === 'mars') {
        defenseMarsHp -= dmg;
        defenseHpFlashMars = 0.55;
      } else {
        defenseEarthHp -= dmg;
        defenseHpFlashEarth = 0.55;
      }
      defenseHpFlashT = 0.5;
      const label = targetId === 'mars' ? 'Mars' : 'Earth';
      defenseWaveBanner = `MC: Impact on ${label}! −${dmg} HP — combo broken`;
      defenseWaveBannerT = 1.4;
      playDefenseSfx('impact');
      playDefenseSfx('mc');
      if (flashEl) {
        flashEl.classList.add('dmg-flash');
        flashEl.style.opacity = '1';
        setTimeout(() => { flashEl.style.opacity = '0'; flashEl.classList.remove('dmg-flash'); }, 120);
      }
      // Either colony at 0 = fail (tension)
      return defenseEarthHp <= 0 || defenseMarsHp <= 0;
    }

    function tickDefense(dt) {
      if (defenseDone) return;
      defenseRoundTime += dt;
      if (defenseTapHintT > 0) defenseTapHintT -= dt;
      if (defenseFireCd > 0) defenseFireCd -= dt;
      if (defenseHpFlashT > 0) defenseHpFlashT -= dt;
      if (defenseHpFlashEarth > 0) defenseHpFlashEarth -= dt;
      if (defenseHpFlashMars > 0) defenseHpFlashMars -= dt;
      if (defensePressureT > 0) defensePressureT -= dt;
      if (defenseWaveBannerT > 0) defenseWaveBannerT -= dt;
      if (defenseWavePause > 0) defenseWavePause -= dt;
      if (defenseOverchargeT > 0) defenseOverchargeT -= dt;
      if (defenseSlowMoT > 0) defenseSlowMoT -= dt;
      if (defenseKillFlashT > 0) defenseKillFlashT -= dt;
      if (defenseComboTimer > 0) {
        defenseComboTimer -= dt;
        if (defenseComboTimer <= 0) breakCombo();
      }

      const cfg = diffCfg();
      const wpn = effectiveWeaponCfg();
      const earthPos = earth.position.clone();
      const marsPos = mars.position.clone();
      const earthR = earth.userData.radius || 5;
      const marsR = mars.userData.radius || 5;
      const earthHitR = earthR + 3.2;
      const marsHitR = marsR + 3.2;
      const maxHp = cfg.hp;
      const slowMul = defenseSlowMoT > 0 ? 0.42 : 1;

      updateHardpointFollow();
      tickSatRepairs(dt);
      if (!defenseAiming) setDefenseControlsEnabled(true);

      // Subtle kill screen-shake
      if (defenseShakeT > 0) {
        defenseShakeT -= dt;
        const a = defenseShakeAmp * (defenseShakeT / 0.14);
        camera.position.x += (Math.random() - 0.5) * a;
        camera.position.y += (Math.random() - 0.5) * a * 0.6;
      }

      // Spawn cadence — debris toward Earth OR Mars (split pressure)
      if (defenseWavePause <= 0) {
        defenseSpawnGap -= dt;
        if (defenseSpawnLeft > 0 && defenseSpawnGap <= 0 && defenseDebris.length < DEFENSE_MAX_DEBRIS) {
          const totalForWave = Math.round((5.5 + defenseWave * 3.6) * cfg.spawnMul * cfg.denser);
          const spawned = Math.max(0, Math.min(36, totalForWave) - defenseSpawnLeft);
          const bossEligible = defenseWave >= 3 && !defenseBossSpawned;
          const midBoss = bossEligible && defenseWave < 5 && spawned >= Math.floor(totalForWave * 0.45);
          const endBoss = bossEligible && defenseWave >= 5 && defenseSpawnLeft <= 2;
          const tid = pickDebrisTargetId();
          const tPosSpawn = tid === 'mars' ? marsPos : earthPos;
          if (midBoss || endBoss) {
            defenseDebris.push(makeBossDebris(tPosSpawn, tid));
            defenseSpawnLeft -= 1;
            defenseSpawnGap = 1.1;
          } else {
            // Occasional same-tick pair toward opposite planet on later waves
            defenseDebris.push(makeDebris(tPosSpawn, tid));
            defenseSpawnLeft -= 1;
            if (
              defenseWave >= 3 &&
              defenseSpawnLeft > 0 &&
              defenseDebris.length < DEFENSE_MAX_DEBRIS &&
              Math.random() < 0.22
            ) {
              const other = tid === 'mars' ? 'earth' : 'mars';
              defenseDebris.push(makeDebris(other === 'mars' ? marsPos : earthPos, other));
              defenseSpawnLeft -= 1;
            }
            defenseSpawnGap = Math.max(0.48, (0.95 - defenseWave * 0.04) / cfg.spawnMul);
          }
        }
      }

      let inboundEarth = 0;
      let inboundMars = 0;

      // Debris motion + dual-planet impact + sat collisions
      for (let i = defenseDebris.length - 1; i >= 0; i--) {
        const rock = defenseDebris[i];
        if (!rock.userData.alive) continue;
        const homeId = rock.userData.homePlanet === 'mars' ? 'mars' : 'earth';
        const tPos = homeId === 'mars' ? marsPos : earthPos;
        const planetR = homeId === 'mars' ? marsR : earthR;
        const hitR = homeId === 'mars' ? marsHitR : earthHitR;
        if (homeId === 'mars') inboundMars += 1;
        else inboundEarth += 1;

        // Keep homeTarget live as planets drift on ephemeris
        if (rock.userData.homeTarget) rock.userData.homeTarget.copy(tPos);

        const moveDt = dt * slowMul;
        rock.position.addScaledVector(rock.userData.vel, moveDt);
        _gV1.copy(tPos).sub(rock.position);
        const distNow = _gV1.length();
        if (distNow > 1e-3) {
          _gV1.multiplyScalar(1 / distNow);
          rock.userData.vel.lerp(
            _gV1.multiplyScalar(rock.userData.vel.length()),
            Math.min(1, moveDt * 0.55)
          );
        }
        rock.rotation.x += rock.userData.spin.x * dt;
        rock.rotation.y += rock.userData.spin.y * dt;
        rock.rotation.z += (rock.userData.spin.z || 0) * dt;

        if (rock.userData.hurtFlash > 0) {
          rock.userData.hurtFlash -= dt;
          if (rock.userData.hurtFlash <= 0 && rock.material && rock.material.emissive) {
            const bx = rock.userData.baseEmissiveHex != null
              ? rock.userData.baseEmissiveHex
              : (rock.userData.boss ? 0x4a1208 : (rock.userData.heavy ? 0x3a1808 : 0x1a1208));
            const bi = rock.userData.baseEmissiveIntensity != null
              ? rock.userData.baseEmissiveIntensity
              : (rock.userData.boss ? 0.45 : (rock.userData.heavy ? 0.28 : 0.12));
            rock.material.emissive.setHex(bx);
            rock.material.emissiveIntensity = bi;
          }
        }

        // Motion trail + sun rim + proximity hot pulse + corridor silhouette
        rock.userData.silBoost = corridorSilhouetteBoost(rock);
        updateDustTrail(rock, moveDt);
        updateSunRim(rock);
        _gV1.copy(tPos).sub(rock.position);
        const approachingHot = rock.userData.vel.dot(_gV1) > 0;
        const rockHitVis = hitR + (rock.userData.size || 1.2) * 0.5;
        updateHotPulse(rock, distNow, rockHitVis, approachingHot);

        // Sat / hardpoint collision (near-miss splash) — both colonies' batteries
        const nodes = allDefenseNodes();
        const splashR = (rock.userData.size || 1.2) * 1.35 + 1.6;
        for (const sat of nodes) {
          if (!sat || !sat.position || !sat.userData || sat.userData.defenseOffline) continue;
          if (rock.position.distanceTo(sat.position) < splashR) {
            markSatOffline(sat);
            break;
          }
        }

        const dist = rock.position.distanceTo(tPos);
        const rockHit = hitR + (rock.userData.size || 1.2) * 0.5;
        if (dist < rockHit) {
          if (applyPlanetImpact(rock)) {
            const dead = defenseEarthHp <= 0 ? 'Earth' : 'Mars';
            endDefense(false, `${dead} HP depleted`);
            return;
          }
          continue;
        }
        _gV2.copy(rock.position).sub(tPos);
        const receding = rock.userData.vel.dot(_gV2) > 0;
        if (receding && dist < rockHit * 1.8) {
          if (applyPlanetImpact(rock)) {
            const dead = defenseEarthHp <= 0 ? 'Earth' : 'Mars';
            endDefense(false, `${dead} HP depleted`);
            return;
          }
          continue;
        }
        if (receding && dist > 160) {
          destroyDebris(rock, 0);
        }
      }

      // MC pressure callouts when one colony is under heavier fire / low HP
      if (defensePressureT <= 0 && defenseWaveBannerT <= 0.15) {
        const eLow = defenseEarthHp / maxHp < 0.4;
        const mLow = defenseMarsHp / maxHp < 0.4;
        if (mLow && defenseMarsHp < defenseEarthHp) {
          defenseWaveBanner = 'MC: Mars under pressure!';
          defenseWaveBannerT = 1.6;
          defensePressureT = 5.5;
          playDefenseSfx('mc');
        } else if (eLow && defenseEarthHp <= defenseMarsHp) {
          defenseWaveBanner = 'MC: Earth under pressure!';
          defenseWaveBannerT = 1.6;
          defensePressureT = 5.5;
          playDefenseSfx('mc');
        } else if (inboundMars >= inboundEarth + 3 && inboundMars >= 4) {
          defenseWaveBanner = 'MC: Heavy inbound on Mars — switch to Mars';
          defenseWaveBannerT = 1.5;
          defensePressureT = 6.0;
          playDefenseSfx('mc');
        } else if (inboundEarth >= inboundMars + 3 && inboundEarth >= 4) {
          defenseWaveBanner = 'MC: Heavy inbound on Earth, switch to Earth';
          defenseWaveBannerT = 1.5;
          defensePressureT = 6.0;
          playDefenseSfx('mc');
        }
      }

      // Powerups: bob, magnet toward nearer colony, expire
      for (let i = defensePowerups.length - 1; i >= 0; i--) {
        const p = defensePowerups[i];
        if (!p.userData.alive) continue;
        p.userData.life -= dt;
        p.rotation.y += p.userData.spin * dt;
        p.userData.bob += dt * 2.2;
        p.position.y += Math.sin(p.userData.bob) * 0.012;
        const dE = p.position.distanceTo(earthPos);
        const dM = p.position.distanceTo(marsPos);
        const useMars = dM < dE;
        const tPos = useMars ? marsPos : earthPos;
        const planetR = useMars ? marsR : earthR;
        const magnetR = planetR + 14;
        const pd = useMars ? dM : dE;
        if (pd < magnetR) {
          _gV1.copy(tPos).sub(p.position).normalize();
          p.position.addScaledVector(_gV1, dt * 6);
          if (pd < planetR + 5.5) {
            collectPowerup(p);
            continue;
          }
        }
        if (p.userData.life <= 0) {
          p.userData.alive = false;
          scene.remove(p);
          disposeRockTree(p);
          defensePowerups.splice(i, 1);
        }
      }

      // NO auto-fire. Beams only when the player clicks a rock.
      // Beam / burst fade + grow
      for (let i = defenseBeams.length - 1; i >= 0; i--) {
        const b = defenseBeams[i];
        b.userData.life -= dt;
        const life0 = b.userData.life0 || 0.3;
        const baseOp = b.userData.baseOpacity != null ? b.userData.baseOpacity : 0.9;
        const tLife = Math.max(0, b.userData.life / life0);
        if (b.material) b.material.opacity = tLife * baseOp;
        if (b.userData.burstGrow) {
          const s = 1 + (1 - tLife) * b.userData.burstGrow;
          b.scale.setScalar(s);
        }
        if (b.userData.life <= 0) {
          scene.remove(b);
          try { b.geometry.dispose(); b.material.dispose(); } catch (e) {}
          defenseBeams.splice(i, 1);
        }
      }

      // Threat arrows — dual color: cyan Earth / amber Mars
      updateThreatArrows();

      if (defenseSpawnLeft <= 0 && defenseDebris.length === 0 && defenseWavePause <= 0) {
        if (defenseWave >= DEFENSE_WAVES) {
          endDefense(true);
          return;
        }
        defenseWave += 1;
        beginDefenseWave();
      } else if (defenseWaveTimer > 0 && defenseWavePause <= 0) {
        defenseWaveTimer -= dt;
      }

      const banner = defenseWaveBannerT > 0 ? defenseWaveBanner : '';
      let hint = defenseFireCd > 0
        ? `Recharging, ${(defenseFireCd).toFixed(1)} s`
        : '';
      if (defensePowerups.length) hint += ' · click pickups';
      const offlineN = allDefenseNodes().filter((s) => s && s.userData && s.userData.defenseOffline).length;
      if (offlineN) hint += ` · ${offlineN} sat offline`;

      const buffs = [];
      if (defenseOverchargeT > 0) buffs.push(`Rapid fire ${defenseOverchargeT.toFixed(1)}s`);
      if (defenseSlowMoT > 0) buffs.push(`Slow motion ${defenseSlowMoT.toFixed(1)}s`);
      if (defenseBossAlive) buffs.push('Boss rock');

      setHud(
        `Wave ${defenseWave} of ${DEFENSE_WAVES}, score ${defenseScore.toLocaleString('en')}`,
        hint,
        {
          earthHp: (Math.max(0, defenseEarthHp) / maxHp) * 100,
          marsHp: (Math.max(0, defenseMarsHp) / maxHp) * 100,
          earthHpFlash: defenseHpFlashEarth > 0,
          marsHpFlash: defenseHpFlashMars > 0,
          weaponTag: wpn.label,
          comboTag: defenseCombo >= 2 ? `${defenseCombo} in a row, x${defenseComboMul.toFixed(1)}` : '',
          buffTag: buffs.length ? buffs.join(', ') : '',
          waveBanner: banner,
          ctrlHint: defenseTapHintT > 0
            ? 'Tap a rock to fire. Grab the pickups too.'
            : ''
        }
      );
    }

    function updateThreatArrows() {
      const layer = ensureThreatLayer();
      if (gameState !== 'defense') {
        layer.innerHTML = '';
        return;
      }
      const margin = 28;
      const w = viewW();
      const h = viewH();
      const earthPos = earth.position;
      const marsPos = mars.position;
      const needed = [];
      for (const rock of defenseDebris) {
        if (!rock.userData || !rock.userData.alive) continue;
        const homeId = rock.userData.homePlanet === 'mars' ? 'mars' : 'earth';
        const tPos = homeId === 'mars' ? marsPos : earthPos;
        const sp = projectToScreen(rock.position);
        // Offscreen or near edge
        const off = !sp.ok || sp.x < margin || sp.x > w - margin || sp.y < margin || sp.y > h - margin;
        if (!off) continue;
        // Prefer rocks headed toward their home colony
        _gV1.copy(tPos).sub(rock.position);
        const approaching = rock.userData.vel.dot(_gV1) > 0;
        if (!approaching && !rock.userData.boss) continue;
        let x = sp.x, y = sp.y;
        if (!sp.ok) {
          const ndc = rock.position.clone().project(camera);
          x = (Math.max(-0.95, Math.min(0.95, ndc.x)) * 0.5 + 0.5) * w;
          y = (-Math.max(-0.95, Math.min(0.95, ndc.y)) * 0.5 + 0.5) * h;
        }
        x = Math.max(margin, Math.min(w - margin, x));
        y = Math.max(margin, Math.min(h - margin, y));
        const cx = w * 0.5, cy = h * 0.5;
        const dx = x - cx, dy = y - cy;
        const ang = Math.atan2(dy, dx);
        const edgeDist = Math.min(
          Math.abs((dx > 0 ? w - margin - cx : margin - cx) / Math.cos(ang) || 1e9),
          Math.abs((dy > 0 ? h - margin - cy : margin - cy) / Math.sin(ang) || 1e9)
        );
        const ex = cx + Math.cos(ang) * edgeDist;
        const ey = cy + Math.sin(ang) * edgeDist;
        needed.push({
          x: ex, y: ey, ang,
          boss: !!rock.userData.boss,
          heavy: !!rock.userData.heavy,
          home: homeId
        });
      }
      needed.sort((a, b) => (b.boss - a.boss) || (b.heavy - a.heavy));
      const maxA = 10;
      while (layer.children.length > Math.min(needed.length, maxA)) {
        layer.removeChild(layer.lastChild);
      }
      while (layer.children.length < Math.min(needed.length, maxA)) {
        const el = document.createElement('div');
        el.className = 'threat-arrow';
        el.textContent = '▶';
        layer.appendChild(el);
      }
      for (let i = 0; i < layer.children.length; i++) {
        const el = layer.children[i];
        const t = needed[i];
        el.style.left = t.x + 'px';
        el.style.top = t.y + 'px';
        el.style.transform = `translate(-50%, -50%) rotate(${t.ang}rad)`;
        el.classList.toggle('boss', !!t.boss);
        el.classList.toggle('heavy', !t.boss && !!t.heavy);
        el.classList.toggle('earth', t.home === 'earth');
        el.classList.toggle('mars', t.home === 'mars');
      }
    }

    function quitToHub(resultMsg, lose) {
      clearDefenseEntities();
      gameState = 'idle';
      defenseAiming = false;
      showGameHud(false);
      restoreCameraFromGame();
      showGameHub(true);
      if (resultMsg) setGameResult(resultMsg, lose);
      if (gameBtn) gameBtn.classList.remove('active');
    }

    function quitGamesFully(opts) {
      opts = opts || {};
      clearDefenseEntities();
      const wasPlaying = gameState !== 'idle' || (gameCamSave != null);
      gameState = 'idle';
      defenseAiming = false;
      showGameHud(false);
      showGameHub(false);
      if (opts.keepCamera) {
        gameCamSave = null;
        gameTargetSave = null;
        gameFovSave = null;
        gameCtrlLimits = null;
        defenseEmptyDown = null;
        try { controls.enabled = true; } catch (e) {}
        gameControlsPrev = null;
      } else if (wasPlaying) {
        restoreCameraFromGame();
      } else {
        try { controls.enabled = true; } catch (e) {}
      }
      setGameResult('');
      if (gameBtn) gameBtn.classList.remove('active');
    }

    function tickMissionGames(dt) {
      if (gameState === 'defense') tickDefense(dt);
    }

    function isGameUiEvent(e) {
      const t = e.target;
      if (!t || !t.closest) return false;
      return !!(
        t.closest('#ui') || t.closest('#gameHub') || t.closest('#gameHud') || t.closest('#storyDrops') || t.closest('#storyViewer') || t.closest('.btn-story') ||
        t.closest('.btn-game') || t.closest('.btn-mute') || t.closest('.btn-earth') ||
        t.closest('.btn-tour') || t.closest('#info') || t.closest('#defenseDiffRow') ||
        t.closest('#defenseCamBar') || t.closest('#banner')
      );
    }

    function onGamePointerDown(e) {
      if (gameState !== 'defense' || defenseDone) return;
      if (isGameUiEvent(e)) return;

      // Pickups first (do not steal orbit)
      const pickup = pickPowerupNearPointer(e.clientX, e.clientY);
      if (pickup) {
        collectPowerup(pickup);
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      // Steal the pointer only when the tap hits inbound debris — empty space is free orbit
      const rock = pickDebrisNearPointer(e.clientX, e.clientY);
      if (!rock) {
        defenseAim = null;
        defenseAiming = false;
        defenseEmptyDown = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
        setDefenseControlsEnabled(true);
        return;
      }
      defenseEmptyDown = null;
      defenseAiming = true;
      setDefenseControlsEnabled(false);
      defenseAim = {
        rock,
        downX: e.clientX,
        downY: e.clientY,
        pointerId: e.pointerId
      };
      tryFireAtRock(rock);
      try {
        const canvas = renderer && renderer.domElement;
        if (canvas && canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId);
        else if (e.target && e.target.setPointerCapture) e.target.setPointerCapture(e.pointerId);
      } catch (err) {}
      e.preventDefault();
      e.stopPropagation();
    }

    function onGamePointerMove(e) {
      // No path-aim drag. Orbit stays stolen only while a rock click is held.
      if (gameState !== 'defense' || !defenseAim) return;
    }

    function onGamePointerUp(e) {
      if (gameState !== 'defense') {
        defenseAim = null;
        defenseAiming = false;
        defenseEmptyDown = null;
        return;
      }
      if (!defenseAim) {
        // Empty tap no longer toggles protect — both colonies stay protected.
        // Use 0/1/2 (or Overview/Earth/Mars buttons) for free-look focus only.
        defenseEmptyDown = null;
        defenseAiming = false;
        setDefenseControlsEnabled(true);
        return;
      }
      defenseAim = null;
      defenseAiming = false;
      setDefenseControlsEnabled(true);
      e.preventDefault();
      e.stopPropagation();
    }

    window.addEventListener('keydown', (e) => {
      gameKeys[e.code] = true;
      if (gameState !== 'defense' || defenseDone) return;
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || e.repeat) return;
      if (e.key === '0' || e.code === 'Digit0' || e.code === 'Numpad0' || e.key === 'o' || e.key === 'O') {
        snapDefenseOverview();
        e.preventDefault();
      } else if (e.key === '1' || e.code === 'Digit1' || e.code === 'Numpad1') {
        defenseFocus = 'earth';
        snapDefenseCameraTo(earth);
        e.preventDefault();
      } else if (e.key === '2' || e.code === 'Digit2' || e.code === 'Numpad2') {
        defenseFocus = 'mars';
        snapDefenseCameraTo(mars);
        e.preventDefault();
      }
    });
    window.addEventListener('keyup', (e) => { gameKeys[e.code] = false; });
    // Capture on window so OrbitControls cannot swallow a rock click (single listener — no double-fire)
    window.addEventListener('pointerdown', onGamePointerDown, true);
    window.addEventListener('pointermove', onGamePointerMove, true);
    window.addEventListener('pointerup', onGamePointerUp, true);
    window.addEventListener('pointercancel', onGamePointerUp, true);
    try {
      const canvasEl = renderer && renderer.domElement;
      if (canvasEl) canvasEl.style.touchAction = 'none';
    } catch (e) {}

    gameBtn?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (gameState === 'defense') {
        quitToHub('', false);
        return;
      }
      const open = gameHubEl && !gameHubEl.hasAttribute('hidden');
      if (open) showGameHub(false);
      else {
        setGameResult('');
        ensureDiffRow();
        showGameHub(true);
      }
    });
    gameQuitBtn?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      quitGamesFully();
    });
    defenseModeBtn?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      startDefenseMode();
    });

    // Games: cancel if user uses Earth / Tour while playing
    earthBtn?.addEventListener('click', () => {
      if (gameState !== 'idle') quitGamesFully({ keepCamera: true });
    });
    tourBtn?.addEventListener('click', () => {
      if (gameState !== 'idle') quitGamesFully({ keepCamera: true });
    });



    // ========== STORY DROPS (preview lore hub) ==========
    const storyBtn = document.getElementById('storyBtn');
    const storyDropsEl = document.getElementById('storyDrops');
    const storyViewerEl = document.getElementById('storyViewer');
    const storyQuitBtn = document.getElementById('storyQuitBtn');
    const storyBackBtn = document.getElementById('storyBackBtn');
    const storyViewerTitle = document.getElementById('storyViewerTitle');
    const storyViewerNote = document.getElementById('storyViewerNote');
    const storyRadioEl = document.getElementById('storyRadio');
    const storyPanelsEl = document.getElementById('storyPanels');

    const STORY_EPS = {
      ep01: {
        title: 'Ep. 01 — Signal from Sol',
        radio: 'Signal locked: Mars.',
        panels: [
          { n: 1, cap: 'Most dogs chase balls. This one chases planets.', img: BASE + 'story-drops/ep01/01-rooftop.png' },
          { n: 2, cap: 'MC: Unidentified optimism detected.', img: BASE + 'story-drops/ep01/02-ping.png' },
          { n: 3, cap: 'Mission accepted.', img: BASE + 'story-drops/ep01/03-suitup.png' },
          { n: 4, cap: 'All stations — Dogelon is online.', img: BASE + 'story-drops/ep01/04-missioncontrol.png' },
          { n: 5, cap: 'TO MARS — Ep. 01 Signal from Sol · Next: Ignition', img: BASE + 'story-drops/ep01/05-title.png' },
        ],
      },
      ep02: {
        title: 'Ep. 02 — Ignition',
        radio: 'MC: Corridor clear. Defense drills later.',
        stub: true,
        panels: [
          { n: 1, cap: 'T-minus hope. · MC: All stations — ignition sequence.' },
          { n: 2, cap: 'First hop. No looking back.' },
          { n: 3, cap: 'Past the Moon — and still accelerating.' },
          { n: 4, cap: 'MC: Corridor clear. Defense drills later — enjoy the view.' },
          { n: 5, cap: 'TO MARS — Ep. 02 Ignition · Next: Belt Run' },
        ],
      },
    };

    function showStoryHub(show) {
      if (!storyDropsEl) return;
      if (show) {
        storyDropsEl.removeAttribute('hidden');
        if (storyBtn) storyBtn.classList.add('active');
      } else {
        storyDropsEl.setAttribute('hidden', '');
        if (storyBtn) storyBtn.classList.remove('active');
      }
    }
    function showStoryViewer(show) {
      if (!storyViewerEl) return;
      if (show) storyViewerEl.removeAttribute('hidden');
      else storyViewerEl.setAttribute('hidden', '');
    }
    function closeStoryAll() {
      showStoryViewer(false);
      showStoryHub(false);
      if (storyPanelsEl) storyPanelsEl.innerHTML = '';
      if (storyRadioEl) {
        storyRadioEl.setAttribute('hidden', '');
        storyRadioEl.textContent = '';
      }
      if (storyViewerNote) {
        storyViewerNote.setAttribute('hidden', '');
        storyViewerNote.textContent = '';
      }
    }
    function flashStoryBanner(msg) {
      if (!bannerEl || !msg) return;
      bannerEl.className = '';
      bannerEl.textContent = msg;
      bannerEl.style.display = 'block';
      clearTimeout(bannerEl._hide);
      bannerEl._hide = setTimeout(() => { if (bannerEl) bannerEl.style.display = 'none'; }, 4200);
    }
    function openStoryEpisode(epId) {
      const ep = STORY_EPS[epId];
      if (!ep || !storyPanelsEl) return;
      showStoryHub(false);
      if (storyViewerTitle) storyViewerTitle.textContent = ep.title;
      if (storyRadioEl) {
        if (ep.radio) {
          storyRadioEl.textContent = 'Radio: ' + ep.radio;
          storyRadioEl.removeAttribute('hidden');
        } else {
          storyRadioEl.setAttribute('hidden', '');
          storyRadioEl.textContent = '';
        }
      }
      storyPanelsEl.innerHTML = '';
      let anyImg = false;
      const pending = [];
      ep.panels.forEach((p) => {
        const wrap = document.createElement('div');
        wrap.className = 'story-panel';
        if (p.img) {
          const img = document.createElement('img');
          img.alt = 'Panel ' + p.n;
          img.loading = 'lazy';
          img.src = p.img;
          img.onerror = () => { img.remove(); };
          img.onload = () => { anyImg = true; };
          wrap.appendChild(img);
          pending.push(img);
        }
        const cap = document.createElement('div');
        cap.className = 'story-panel-cap';
        cap.innerHTML = '<span class="story-panel-num">' + p.n + '</span>' + (p.cap || '');
        wrap.appendChild(cap);
        storyPanelsEl.appendChild(wrap);
      });
      if (storyViewerNote) {
        if (ep.stub || !ep.panels.some((x) => x.img)) {
          storyViewerNote.textContent = ep.stub
            ? 'The pictures for this one are still being drawn.'
            : 'The pictures did not load.';
          storyViewerNote.removeAttribute('hidden');
        } else {
          storyViewerNote.textContent = '';
          storyViewerNote.removeAttribute('hidden');
          // After a short beat, hide note if at least one image loaded
          setTimeout(() => {
            const ok = storyPanelsEl.querySelector('img');
            if (ok && ok.naturalWidth > 0 && storyViewerNote) {
              storyViewerNote.setAttribute('hidden', '');
            }
          }, 600);
        }
      }
      showStoryViewer(true);
      if (epId === 'ep01' && ep.radio) flashStoryBanner(ep.radio);
      else if (ep.radio) flashStoryBanner(ep.radio);
    }

    storyBtn?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const hubOpen = storyDropsEl && !storyDropsEl.hasAttribute('hidden');
      const viewOpen = storyViewerEl && !storyViewerEl.hasAttribute('hidden');
      if (hubOpen || viewOpen) closeStoryAll();
      else {
        showGameHub(false);
        showStoryHub(true);
      }
    });
    storyQuitBtn?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      closeStoryAll();
    });
    storyBackBtn?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      showStoryViewer(false);
      if (storyPanelsEl) storyPanelsEl.innerHTML = '';
      showStoryHub(true);
    });
    storyDropsEl?.querySelectorAll('.story-open-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openStoryEpisode(btn.getAttribute('data-ep'));
      });
    });
    // Close story if user hits Play / Earth / Tour
    gameBtn?.addEventListener('click', () => { closeStoryAll(); });
    earthBtn?.addEventListener('click', () => { closeStoryAll(); });
    tourBtn?.addEventListener('click', () => { closeStoryAll(); });

    // ========== ANIMATION ==========
    const clock = new THREE.Clock();
    const planets = [mercury, venus, earth, mars, jupiter, saturn, uranus, neptune, pluto, haumea, makemake, eris, quaoar, gonggong, sedna, chariklo, chiron];

    // Seed real positions once so Earth button / rockets see valid coords before first frame
    (function seedEphemerisPositions() {
      const jd = simJulianDay(Date.now());
      planets.forEach((p) => {
        if (!p.userData.ephemeris || !p.userData.elements) return;
        const helio = heliocentricEcliptic(p.userData.elements, jd);
        const pos = sceneFromAu(helio.x, helio.y, helio.z);
        p.position.copy(pos);
        p.userData.au = helio.r;
        p.userData.orbitRadius = auOrbit(helio.r);
        p.userData.angle = Math.atan2(pos.z, pos.x);
      });
      [voyager, voyager2, newHorizons].forEach((craft) => {
        const ud = craft.userData;
        if (!ud.ephemerisProbe) return;
        const years = (Date.now() - (ud.auEpochMs || Date.now())) / (365.25 * 86400000);
        const rAu = (ud.au0 || ud.au || 50) + (ud.auRatePerYear || 0) * Math.max(0, years);
        ud.au = rAu;
        const lon = (ud.eclLonDeg || 0) * Math.PI / 180;
        const lat = (ud.eclLatDeg || 0) * Math.PI / 180;
        const x = rAu * Math.cos(lat) * Math.cos(lon);
        const z = rAu * Math.cos(lat) * Math.sin(lon);
        const y = rAu * Math.sin(lat);
        const pos = sceneFromAu(x, y, z);
        craft.position.copy(pos);
        ud.radius = auOrbit(rAu);
        ud.orbitRadius = ud.radius;
      });
    })();

    function applyUniverseScale(t) {
      t = Math.max(0, Math.min(1, Number(t) || 0));
      universeScaleT = t;
      globalThis.__dogelonUniverseScaleT = t;
      scaleExponent = AU_EXP_MIN + t * (AU_EXP_MAX - AU_EXP_MIN);
      const orbitOf = (au) => {
        const a = Math.max(au, 0.05);
        if (t >= 0.98) return AU0 * a; // pure linear near max
        return AU0 * Math.pow(a, scaleExponent);
      };

      scene.traverse((obj) => {
        const ud = obj && obj.userData;
        if (!ud || typeof ud.au !== 'number') return;
        if (typeof ud.orbitRadius === 'number') {
          ud.orbitRadius = orbitOf(ud.au);
        }
      });

      // Named belt / voyager also animate via userData.radius (orbital distance)
      namedBelt.forEach((a) => {
        if (typeof a.userData.au === 'number') {
          const r = orbitOf(a.userData.au);
          a.userData.radius = r;
          a.userData.orbitRadius = r;
        }
      });
      [voyager, voyager2, newHorizons].forEach((craft) => {
        if (craft && typeof craft.userData.au === 'number') {
          const r = orbitOf(craft.userData.au);
          craft.userData.radius = r;
          craft.userData.orbitRadius = r;
        }
      });

      beltData.forEach((d) => {
        if (typeof d.au === 'number') d.radius = orbitOf(d.au);
      });
      kuiper.data.forEach((d) => {
        if (typeof d.au === 'number') d.radius = orbitOf(d.au);
      });
      hildas.data.forEach((d) => {
        if (typeof d.au === 'number') d.radius = orbitOf(d.au);
      });
      centaurs.data.forEach((d) => {
        if (typeof d.au === 'number') d.radius = orbitOf(d.au);
      });

      function rescaleDust(pts) {
        if (!pts || !pts.userData || !pts.userData.data) return;
        const arr = pts.geometry.attributes.position.array;
        pts.userData.data.forEach((d, i) => {
          if (typeof d.au !== 'number') return;
          d.r = orbitOf(d.au);
          arr[i * 3] = Math.cos(d.a) * d.r;
          arr[i * 3 + 1] = d.y;
          arr[i * 3 + 2] = Math.sin(d.a) * d.r;
        });
        pts.geometry.attributes.position.needsUpdate = true;
      }
      rescaleDust(kuiperDust);
      rescaleDust(zodiDust);

      // Oort cloud shell rescale
      if (oortCloud && oortCloud.userData && oortCloud.userData.data) {
        const arr = oortCloud.geometry.attributes.position.array;
        oortCloud.userData.data.forEach((d, i) => {
          d.r = orbitOf(d.au);
          const rr = Math.cos(d.polar) * d.r;
          d.rr = rr;
          d.y = Math.sin(d.polar) * d.r * 0.55;
          arr[i * 3] = Math.cos(d.a) * rr;
          arr[i * 3 + 1] = d.y;
          arr[i * 3 + 2] = Math.sin(d.a) * rr;
        });
        oortCloud.geometry.attributes.position.needsUpdate = true;
      }

      comets.forEach((c) => {
        if (!c || !c.userData) return;
        const ud = c.userData;
        let rAu;
        if (ud.hyperbolic) {
          rAu = Math.max(2.5, ud.a * (ud.e * ud.e - 1) / (1 + ud.e * Math.cos(ud.angle)));
        } else {
          rAu = ud.a * (1 - ud.e * ud.e) / (1 + ud.e * Math.cos(ud.angle));
        }
        if (!Number.isFinite(rAu) || rAu <= 0) rAu = ud.a || 10;
        ud.au = rAu;
        ud.orbitRadius = orbitOf(rAu);
      });

      rescaleAuLabelRings(orbitOf);

      try {
        const farPad = 3000 + orbitOf(80) * 1.2;
        camera.far = farPad;
        camera.updateProjectionMatrix();
        controls.maxDistance = Math.max(1200 + t * 2200, farPad * 0.85);
      } catch (e) {}
    }
    globalThis.__dogelonSetUniverseScale = applyUniverseScale;
    if (universeScaleT > 0) applyUniverseScale(universeScaleT);

    let running = true;
    let viewPaused = false;
    globalThis.__dogelonMissionStop = () => {
      running = false;
      globalThis.__dogelonMissionCanvas = null;
      globalThis.__dogelonMissionPause = null;
      globalThis.__dogelonSetUniverseScale = null;
      try { cexSockets?.stop(); } catch (e) {}
      try { if (spawnFlushTimer) clearInterval(spawnFlushTimer); } catch (e) {}
      try { if (healthTimer) clearInterval(healthTimer); } catch (e) {}
      try { if (liveTimer) clearInterval(liveTimer); } catch (e) {}
      try { if (spotTimer) clearInterval(spotTimer); } catch (e) {}
      try { if (meteorTimer) clearInterval(meteorTimer); } catch (e) {}
      try { renderer.dispose(); } catch (e) {}
    };

    function setViewPaused(p) {
      p = !!p;
      if (viewPaused === p) return;
      viewPaused = p;
      try {
        if (p) controls.enabled = false;
        else controls.enabled = (typeof gameState !== 'undefined' && gameState === 'defense')
          ? !defenseAiming
          : true;
      } catch (e) {}
      if (hoverEl) hoverEl.style.display = 'none';
      if (p) {
        try { renderer.setSize(1, 1, false); } catch (e) {}
        if (canvas) {
          canvas.style.display = 'none';
          canvas.style.visibility = 'hidden';
        }
        try { if (meteorTimer) { clearInterval(meteorTimer); meteorTimer = null; } } catch (e) {}
        try { cexSockets?.stop(); cexSockets = null; } catch (e) {}
      } else {
        if (canvas) {
          canvas.style.display = 'block';
          canvas.style.visibility = '';
        }
        try {
          renderer.setPixelRatio(sharp);
          renderer.setSize(viewW(), viewH(), false);
        } catch (e) {}
        if (!meteorTimer) {
          meteorTimer = setInterval(() => {
            const now = performance.now();
            if (now > nextShowerAt) spawnMeteorShower();
            if (now > nextFlareAt && farFlares.length < 2) spawnFarFlare();
            if (meteors.length < METEOR_CAP && Math.random() < 0.55) spawnMeteor();
          }, 1800);
        }
        if (!cexSockets) attachLiveSockets();
        try { clock.getDelta(); } catch (e) {}
        if (running) animate();
      }
    }
    globalThis.__dogelonMissionPause = setViewPaused;
    if (globalThis.__dogelonMissionWantPause) setViewPaused(true);

    function animate() {
      if (!running || viewPaused) return;
      requestAnimationFrame(animate);
      let dt;
      try {
      dt = Math.min(clock.getDelta(), 0.05);

      // Orbit planets — Phase 2: ephemeris bodies use live JD (+ soft sim drift)
      const nowMs = Date.now();
      const jdNow = simJulianDay(nowMs);
      if (!animate._skyClockAt || nowMs - animate._skyClockAt > 1000) {
        animate._skyClockAt = nowMs;
        const skyEl = document.getElementById('skyClock');
        if (skyEl) {
          const d = new Date(nowMs);
          const utc = d.toISOString().slice(0, 19).replace('T', ' ');
          skyEl.textContent = `${utc} UTC`;
        }
      }
      planets.forEach(p => {
        if (p.userData.ephemeris && p.userData.elements) {
          const helio = heliocentricEcliptic(p.userData.elements, jdNow);
          const pos = sceneFromAu(helio.x, helio.y, helio.z);
          p.position.copy(pos);
          p.userData.au = helio.r;
          p.userData.orbitRadius = auOrbit(helio.r);
          p.userData.angle = Math.atan2(pos.z, pos.x);
        } else {
          p.userData.angle += p.userData.speed * dt * 0.15;
          const r = p.userData.orbitRadius;
          const a = p.userData.angle;
          const inc = p.userData.inc || 0;
          p.position.x = Math.cos(a) * r;
          p.position.z = Math.sin(a) * r;
          p.position.y = Math.sin(a) * r * Math.sin(inc);
        }
        if (p.userData.tiltG) p.userData.tiltG.rotation.y += (p.userData.spin || 0.35) * dt;
        else p.rotation.y += dt * 0.3;
        if (p.userData.clouds) p.userData.clouds.rotation.y += dt * 0.08;
      });

      // Sun fireball pulse
      const pulse = 1 + Math.sin(performance.now() * 0.0015) * 0.008;
      if (animate.dressed) animate.dressed.tick(performance.now() / 1000, camera);
      sunGroup.scale.setScalar(pulse);

      // Asteroid belt (instanced + named)
      beltData.forEach((d, i) => {
        d.angle += d.spin * dt * 0.04;
        d.rx += dt * 0.3;
        d.ry += dt * 0.2;
        beltDummy.position.set(Math.cos(d.angle) * d.radius, d.y, Math.sin(d.angle) * d.radius);
        beltDummy.scale.setScalar(d.size);
        beltDummy.rotation.set(d.rx, d.ry, 0);
        beltDummy.updateMatrix();
        beltInst.setMatrixAt(i, beltDummy.matrix);
      });
      beltInst.instanceMatrix.needsUpdate = true;
      namedBelt.forEach(a => {
        a.userData.angle += a.userData.speed * dt * 0.12;
        a.position.set(
          Math.cos(a.userData.angle) * a.userData.radius,
          a.userData.y,
          Math.sin(a.userData.angle) * a.userData.radius
        );
        a.rotation.x += dt * 0.25;
        a.rotation.y += dt * 0.18;
      });

      const jAng = jupiter.userData.angle;
      const jR = jupiter.userData.orbitRadius;
      trojans.data.forEach((d, i) => {
        const a = jAng + d.lag + d.spread;
        d.rx += dt * 0.2;
        d.ry += dt * 0.15;
        trojans.dummy.position.set(Math.cos(a) * (jR + d.dr), d.y, Math.sin(a) * (jR + d.dr));
        trojans.dummy.scale.setScalar(d.size);
        trojans.dummy.rotation.set(d.rx, d.ry, 0);
        trojans.dummy.updateMatrix();
        trojans.mesh.setMatrixAt(i, trojans.dummy.matrix);
      });
      trojans.mesh.instanceMatrix.needsUpdate = true;

      // Hildas — triangular 3:2 swarms locked relative to Jupiter
      hildas.data.forEach((d, i) => {
        const a = jAng + d.lag + d.spread;
        d.rx += dt * 0.18;
        d.ry += dt * 0.12;
        hildas.dummy.position.set(Math.cos(a) * d.radius, d.y, Math.sin(a) * d.radius);
        hildas.dummy.scale.setScalar(d.size);
        hildas.dummy.rotation.set(d.rx, d.ry, 0);
        hildas.dummy.updateMatrix();
        hildas.mesh.setMatrixAt(i, hildas.dummy.matrix);
      });
      hildas.mesh.instanceMatrix.needsUpdate = true;

      kuiper.data.forEach((d, i) => {
        d.angle += d.spin * dt * 0.03;
        d.rx += dt * 0.15;
        kuiper.dummy.position.set(Math.cos(d.angle) * d.radius, d.y, Math.sin(d.angle) * d.radius);
        kuiper.dummy.scale.setScalar(d.size);
        kuiper.dummy.rotation.set(d.rx, d.ry, 0);
        kuiper.dummy.updateMatrix();
        kuiper.mesh.setMatrixAt(i, kuiper.dummy.matrix);
      });
      kuiper.mesh.instanceMatrix.needsUpdate = true;

      // Centaur zone — sparse slow wanderers 5–30 AU
      centaurs.data.forEach((d, i) => {
        d.angle += d.spin * dt * 0.025;
        d.rx += dt * 0.12;
        centaurs.dummy.position.set(Math.cos(d.angle) * d.radius, d.y, Math.sin(d.angle) * d.radius);
        centaurs.dummy.scale.setScalar(d.size);
        centaurs.dummy.rotation.set(d.rx, d.ry, 0);
        centaurs.dummy.updateMatrix();
        centaurs.mesh.setMatrixAt(i, centaurs.dummy.matrix);
      });
      centaurs.mesh.instanceMatrix.needsUpdate = true;

      function spinDust(pts) {
        const arr = pts.geometry.attributes.position.array;
        pts.userData.data.forEach((d, i) => {
          d.a += d.spin * dt;
          arr[i * 3] = Math.cos(d.a) * d.r;
          arr[i * 3 + 1] = d.y;
          arr[i * 3 + 2] = Math.sin(d.a) * d.r;
        });
        pts.geometry.attributes.position.needsUpdate = true;
      }
      spinDust(kuiperDust);
      spinDust(zodiDust);

      const earthAway = earth.position.clone().normalize();
      jwst.position.copy(earth.position).addScaledVector(earthAway, 34);
      jwst.position.y += 4;
      jwst.lookAt(0, 0, 0);

      // Psyche spacecraft — en route between Earth and asteroid Psyche (sunward of target)
      if (psycheCraft) {
        const ast = psycheAsteroid;
        if (ast && ast.position) {
          const dest = ast.position;
          // ~82% of the way out (still en-route / near approach corridor)
          psycheCraft.position.set(dest.x * 0.82, (ast.userData.y || 0) + (psycheCraft.userData.yOff || 2.4), dest.z * 0.82);
          psycheCraft.lookAt(dest);
        } else {
          const r = auOrbit(2.4);
          const ang = (nowMs * 0.000002) % (Math.PI * 2);
          psycheCraft.position.set(Math.cos(ang) * r, psycheCraft.userData.yOff || 2.4, Math.sin(ang) * r);
          psycheCraft.lookAt(0, 0, 0);
        }
      }

      hubble.userData.angle += hubble.userData.speed * dt * 0.15;
      hubble.position.set(
        earth.position.x + Math.cos(hubble.userData.angle) * hubble.userData.radius,
        earth.position.y + hubble.userData.yOff,
        earth.position.z + Math.sin(hubble.userData.angle) * hubble.userData.radius
      );
      hubble.lookAt(earth.position);

      [voyager, voyager2, newHorizons].forEach((craft) => {
        const ud = craft.userData;
        if (ud.ephemerisProbe) {
          const years = (nowMs - (ud.auEpochMs || nowMs)) / (365.25 * 86400000);
          const rAu = (ud.au0 || ud.au || 50) + (ud.auRatePerYear || 0) * Math.max(0, years);
          ud.au = rAu;
          const lon = (ud.eclLonDeg || 0) * Math.PI / 180;
          const lat = (ud.eclLatDeg || 0) * Math.PI / 180;
          // ecliptic → scene (Y = ecliptic Z)
          const x = rAu * Math.cos(lat) * Math.cos(lon);
          const z = rAu * Math.cos(lat) * Math.sin(lon);
          const y = rAu * Math.sin(lat);
          const pos = sceneFromAu(x, y, z);
          craft.position.copy(pos);
          ud.radius = auOrbit(rAu);
          ud.orbitRadius = ud.radius;
          ud.angle = Math.atan2(pos.z, pos.x);
        } else {
          ud.angle += ud.speed * dt * 0.15;
          craft.position.set(
            Math.cos(ud.angle) * ud.radius,
            ud.yOff,
            Math.sin(ud.angle) * ud.radius
          );
        }
        craft.lookAt(0, 0, 0);
      });

      // Comets — ephemeris true anomaly from JD when elements present
      comets.forEach((c) => {
        const ud = c.userData;
        if (ud.ephemeris && ud.elements && !ud.hyperbolic) {
          const el = ud.elements;
          const jd = jdNow;
          const d = jd - (el.epoch_jd != null ? el.epoch_jd : JD_J2000);
          const n = el.n_deg != null ? el.n_deg : (0.9856076686 / Math.pow(Math.max(el.a, 0.05), 1.5));
          const Mdeg = wrap360((el.M0_deg || 0) + n * d);
          const M = Mdeg * Math.PI / 180;
          const E = solveKepler(M, el.e);
          const cosE = Math.cos(E);
          const sinE = Math.sin(E);
          const xv = el.a * (cosE - el.e);
          const yv = el.a * Math.sqrt(Math.max(0, 1 - el.e * el.e)) * sinE;
          let rAu = Math.hypot(xv, yv);
          if (!Number.isFinite(rAu) || rAu <= 0) rAu = el.a || 10;
          const v = Math.atan2(yv, xv);
          ud.angle = v;
          ud.au = rAu;
          const r = auOrbit(rAu);
          ud.orbitRadius = r;
          const w = (el.peri_deg || 0) * Math.PI / 180;
          const Om = (el.node_deg || 0) * Math.PI / 180;
          const i = (el.i_deg || 0) * Math.PI / 180;
          const u = v + w;
          const x_ecl = rAu * (Math.cos(Om) * Math.cos(u) - Math.sin(Om) * Math.sin(u) * Math.cos(i));
          const y_ecl = rAu * (Math.sin(Om) * Math.cos(u) + Math.cos(Om) * Math.sin(u) * Math.cos(i));
          const z_ecl = rAu * (Math.sin(u) * Math.sin(i));
          const pos = sceneFromAu(x_ecl, z_ecl, y_ecl);
          c.position.copy(pos);
        } else {
          ud.angle += ud.speed * dt * 0.12;
          let rAu;
          if (ud.hyperbolic) {
            rAu = Math.max(2.5, ud.a * (ud.e * ud.e - 1) / (1 + ud.e * Math.cos(ud.angle)));
          } else {
            rAu = ud.a * (1 - ud.e * ud.e) / (1 + ud.e * Math.cos(ud.angle));
          }
          if (!Number.isFinite(rAu) || rAu <= 0) rAu = ud.a || 10;
          ud.au = rAu;
          const r = auOrbit(rAu);
          ud.orbitRadius = r;
          const a = ud.angle + (ud.periArg || 0);
          const inc = ud.inc || 0;
          c.position.set(
            Math.cos(a) * r,
            (ud.yOff || 0) + Math.sin(a) * r * Math.sin(inc),
            Math.sin(a) * r
          );
        }
        c.lookAt(0, 0, 0);
      });

      // Oort cloud — very slow drift
      if (oortCloud && oortCloud.userData && oortCloud.userData.data) {
        const arr = oortCloud.geometry.attributes.position.array;
        oortCloud.userData.data.forEach((d, i) => {
          d.a += d.spin * dt;
          const rr = d.rr != null ? d.rr : Math.cos(d.polar) * d.r;
          arr[i * 3] = Math.cos(d.a) * rr;
          arr[i * 3 + 1] = d.y;
          arr[i * 3 + 2] = Math.sin(d.a) * rr;
        });
        oortCloud.geometry.attributes.position.needsUpdate = true;
      }

      geoSats.forEach((s) => {
        s.userData.angle += s.userData.speed * dt * 0.15;
        s.position.set(
          earth.position.x + Math.cos(s.userData.angle) * s.userData.radius,
          earth.position.y + s.userData.yOff,
          earth.position.z + Math.sin(s.userData.angle) * s.userData.radius
        );
        s.lookAt(earth.position);
      });

      // Earth night hemisphere faces away from the Sun (origin)
      terminator.position.copy(earth.position);
      terminator.lookAt(0, 0, 0);
      terminator.rotateY(Math.PI);

      // Moons (no drawn orbit rings — space doesn't have those)
      moons.forEach((m) => {
        const ud = m.userData;
        const parent = ud.parent;
        if (!parent) return;
        if (ud.ephemerisMoon) {
          // Rough mean longitude of the Moon (deg) from J2000
          const moonL = wrap360(218.3164477 + 13.17639648 * (jdNow - JD_J2000));
          ud.angle = moonL * Math.PI / 180;
        } else {
          ud.angle += ud.speed * dt * 0.15;
        }
        const p = parent.position;
        m.position.set(
          p.x + Math.cos(ud.angle) * ud.radius,
          p.y + Math.sin(ud.angle) * (ud.tilt || 0),
          p.z + Math.sin(ud.angle) * ud.radius
        );
        m.rotation.y += dt * 0.4;
      });

      // Phase SS-B: instanced small-moon LOD orbits (+ hide ultra-outer when camera far from parent)
      if (typeof moonLodGroups !== 'undefined') {
        for (let gi = 0; gi < moonLodGroups.length; gi++) {
          const g = moonLodGroups[gi];
          const parent = g.parent;
          if (!parent) continue;
          const p = parent.position;
          const camDist = camera.position.distanceTo(p);
          const hideOuter = camDist > 220;
          for (let i = 0; i < g.entries.length; i++) {
            const e = g.entries[i];
            e.angle += e.speed * dt * 0.15;
            if (e.outer && hideOuter) {
              moonLodDummy.position.set(p.x, p.y - 9999, p.z);
              moonLodDummy.scale.set(0.001, 0.001, 0.001);
            } else {
              moonLodDummy.position.set(
                p.x + Math.cos(e.angle) * e.radius,
                p.y + Math.sin(e.angle) * (e.tilt || 0),
                p.z + Math.sin(e.angle) * e.radius
              );
              const nearBoost = camDist < 60 ? 1.35 : 1;
              moonLodDummy.scale.set(nearBoost, nearBoost, nearBoost);
            }
            moonLodDummy.updateMatrix();
            g.mesh.setMatrixAt(i, moonLodDummy.matrix);
          }
          g.mesh.instanceMatrix.needsUpdate = true;
          g.mesh.visible = camDist < 900;
        }
      }

      // Space Station
      const earthPos = earth.position;
      station.userData.angle += station.userData.speed * dt * 0.15;
      station.position.x = earthPos.x + Math.cos(station.userData.angle) * station.userData.radius;
      station.position.z = earthPos.z + Math.sin(station.userData.angle) * station.userData.radius;
      station.position.y = earthPos.y + 2;
      station.lookAt(earthPos);

      // Satellites
      satellites.forEach(s => {
        s.userData.angle += s.userData.speed * dt * 0.15;
        s.position.x = earthPos.x + Math.cos(s.userData.angle) * s.userData.radius;
        s.position.z = earthPos.z + Math.sin(s.userData.angle) * s.userData.radius;
        s.position.y = earthPos.y + s.userData.yOff;
        s.rotation.y += dt * 0.8;
      });

      // Meteors
      for (let i = meteors.length - 1; i >= 0; i--) {
        const m = meteors[i];
        m.userData.life += dt;
        const t = m.userData.life / m.userData.maxLife;
        m.position.addScaledVector(m.userData.dir, m.userData.speed * dt);
        const b0 = m.userData.bright0 != null ? m.userData.bright0 : 0.9;
        m.material.opacity = b0 * (1 - t);
        if (t >= 1) {
          scene.remove(m);
          try { m.geometry.dispose(); m.material.dispose(); } catch (e) {}
          meteors.splice(i, 1);
        }
      }
      // Rare distant supernova / flare sprites
      for (let i = farFlares.length - 1; i >= 0; i--) {
        const f = farFlares[i];
        f.userData.life += dt;
        const t = f.userData.life / f.userData.maxLife;
        const pulse = Math.sin(Math.min(1, t) * Math.PI);
        f.material.opacity = 0.15 + 0.85 * pulse * (1 - t * 0.5);
        const s = f.userData.s0 * (0.6 + pulse * 1.4);
        f.scale.set(s, s, 1);
        if (t >= 1) {
          scene.remove(f);
          try { f.material.dispose(); } catch (e) {}
          farFlares.splice(i, 1);
        }
      }
      // Subtle aurora near Earth (emissive pulse) + optional solar flare when tape is hot
      try {
        auroraPulse += dt;
        const earthPosA = earth.position;
        if (auroraLight) {
          auroraLight.position.set(earthPosA.x, earthPosA.y + (earth.userData.radius || 5) * 1.1, earthPosA.z);
          const a = 0.15 + 0.55 * (0.5 + 0.5 * Math.sin(auroraPulse * 1.7));
          // rarer stronger flickers
          const flick = (Math.sin(auroraPulse * 0.23) > 0.92) ? 1.8 : 1;
          auroraLight.intensity = a * flick * 1.4;
          auroraLight.color.setHex(Math.sin(auroraPulse * 0.4) > 0 ? 0x66ffaa : 0x88aaff);
        }
        const hot = (typeof sessionVolUsd === 'number' && sessionVolUsd > 25000)
          || (typeof sessionBuys === 'number' && sessionBuys + sessionSells > 12);
        if (hot && sunInner && sunInner.material) {
          const flare = 0.75 + 0.2 * Math.sin(auroraPulse * 6.0);
          sunInner.material.opacity = Math.min(0.95, flare);
          if (sunLight) sunLight.intensity = 7.0 + 1.6 * Math.max(0, Math.sin(auroraPulse * 5.0));
        } else if (sunLight) {
          sunLight.intensity = 7.0 + 0.15 * Math.sin(auroraPulse * 0.8);
        }
      } catch (e) {}

      // Rockets
      for (let i = rockets.length-1; i >= 0; i--) {
        const rocket = rockets[i];
        const ud = rocket.userData;

        if (ud.state === 'fueling') {
          ud.fuel += dt * 0.7;
          if (ud.fuel >= 1) {
            ud.state = 'flying';
            ud.exhaust.visible = true;
            ud.particles.start();
            playLaunchSound(ud.returning, ud.isBig);
            if (ud.returning) {
              returnCount++;
              returnsEl.textContent = returnCount.toLocaleString('en');
            } else {
              launchCount++;
              launchesEl.textContent = launchCount.toLocaleString('en');
            }
          }
        } else if (ud.state === 'flying') {
          // Cruise along curve, then home in on the LIVE destination planet
          const speed = ud.isBig ? 0.034 : 0.042;
          ud.progress += dt * speed;
          const t = Math.min(ud.progress, 1);

          const destPlanet = ud.returning ? earth : mars;
          const dest = getPlanetWorldPos(destPlanet);
          dest.y += (destPlanet.userData.radius || 4.6) + 2.8;

          if (ud.curve) {
            let pos = ud.curve.getPoint(t);
            // Final approach: blend to real destination so we never overshoot past it
            if (t > 0.72) {
              const w = (t - 0.72) / 0.28; // 0→1
              const ease = w * w * (3 - 2 * w);
              pos = pos.clone().lerp(dest, ease);
            }
            rocket.position.copy(pos);

            if (ud.trail && ud.trailPts) {
              ud.trailPts.push(pos.clone());
              if (ud.trailPts.length > 12) ud.trailPts.shift();
              const arr = ud.trail.geometry.attributes.position.array;
              const last = ud.trailPts[ud.trailPts.length - 1];
              for (let k = 0; k < 12; k++) {
                const p = ud.trailPts[k] || last;
                arr[k * 3] = p.x; arr[k * 3 + 1] = p.y; arr[k * 3 + 2] = p.z;
              }
              ud.trail.geometry.attributes.position.needsUpdate = true;
            }

            let ahead;
            if (t > 0.72) ahead = dest.clone();
            else {
              const t2 = Math.min(t + 0.02, 0.72);
              ahead = ud.curve.getPoint(t2);
            }
            const look = ahead.clone().sub(rocket.position);
            if (look.lengthSq() > 1e-6) {
              rocket.lookAt(rocket.position.clone().add(look.normalize()));
              rocket.rotateX(Math.PI / 2);
            }
          }

          if (ud.exhaust) {
            ud.exhaust.scale.y = 0.65 + Math.random() * 0.45;
            ud.exhaust.material.opacity = 0.45 + Math.random() * 0.35;
          }
          ud.particles.update(dt);

          if (ud.progress >= 1) {
            rocket.position.copy(dest); // snap to destination
            ud.particles.stop();
            if (ud.trail) scene.remove(ud.trail);
            scene.remove(rocket);
            rockets.splice(i, 1);
          }
        }
      }

      tickMissionGames(dt);
      tickGuidedTour();
      tickMarsFly();
      controls.update();
      renderer.render(scene, camera);
      } catch (err) {
        console.warn('frame skip', err);
      }
    }
    const dressed = dressSystem(scene, BASE + 'worlds/', { sun: sunGroup, sunR: SUN_R, bodies: [...clickablePlanets, ...planets, ...moons, ...namedBelt], named: [earth, mars, sunGroup, venus, mercury, jupiter, saturn, uranus, neptune], board, oldStars });
    animate.dressed = dressed;
    animate();

    const fitBoard = () => {
      if (viewPaused) return;
      camera.aspect = viewW() / viewH();
      camera.updateProjectionMatrix();
      renderer.setSize(viewW(), viewH(), false);
    };
    window.addEventListener('resize', fitBoard);
    new ResizeObserver(fitBoard).observe(board);

    // ========== LIVE DATA ==========
    function mirrorHoldersBeacon(n) {
      try {
        if (!holdersBeaconInfo) return;
        const num = Number(n) || 0;
        if (num > 0) {
          holdersBeaconInfo.blurb = `Holders: ${num.toLocaleString()} colonists · see Mars colony in HUD`;
        } else {
          holdersBeaconInfo.blurb = 'Tracks community holders (see Mars colony in HUD)';
        }
      } catch (e) {}
    }
    (function paintCachedHolders() {
      try {
        const n = Number(localStorage.getItem('dogelon_holders') || 0);
        const el = document.getElementById('holders');
        if (n > 0 && el) {
          el.innerHTML = `${n.toLocaleString()} holders`;
        }
        mirrorHoldersBeacon(n);
      } catch (e) {}
    })();

    async function fetchLiveBundle() {
      return liveBundle();
    }

    const seenLiveIds = new Set();
    const spawnQ = [];
    let lastSpawnAt = 0;
    let lastPrintAt = 0;
    let lastDexOk = 0;
    let historyPrimed = false;
    const openedAt = Date.now();
    let tapeWatermark = 0;
    const primedSources = new Set();

    function tradeKey(t) {
      const blob = `${t.tx || ''} ${t.link || ''} ${t.id || ''} ${t.hash || ''}`;
      const m = blob.match(/0x[a-fA-F0-9]{64}/);
      if (m) return m[0].toLowerCase();
      const h = String(t.hash || '').toLowerCase().replace(/…/g, '').replace(/\s/g, '');
      const i = String(t.id || '').toLowerCase().replace(/…/g, '').replace(/\s/g, '');
      if (h.length >= 10) return h;
      if (i.length >= 10) return i;
      return `${t.source || ''}|${t.kind}|${t.amount}|${t.time || ''}`;
    }
    function markSeen(t) {
      const k = tradeKey(t);
      let fresh = true;
      if (k && seenLiveIds.has(k)) fresh = false;
      if (k) seenLiveIds.add(k);
      if (t.id) seenLiveIds.add(String(t.id).toLowerCase());
      if (t.hash) seenLiveIds.add(String(t.hash).toLowerCase());
      if (seenLiveIds.size > 800) seenLiveIds.delete(seenLiveIds.values().next().value);
      return fresh;
    }
    function tradeMs(t) {
      const ms = Date.parse(t.time);
      return Number.isFinite(ms) ? ms : 0;
    }
    function isStaleTape(t) {
      const ms = tradeMs(t);
      if (!ms) return false;
      const src = t.source || '';
      const isDex = isDexSource(src);
      if (isDex) return ms < openedAt - 3 * 60 * 1000;
      // First time we see a CEX: only keep the last 45s so history doesn’t flood the tape
      if (!primedSources.has(src)) return ms < Date.now() - 45000;
      if (tapeWatermark && ms < tapeWatermark - 2000) return true;
      return false;
    }

    const HEALTH_VENUES = [
      { id: 'MEXC', color: '#147BFC' },
      { id: 'Gate', color: '#17E6A1' },
      { id: 'KuCoin', color: '#23CD78' },
      { id: 'LBank', color: '#1BB0FF' },
      { id: 'CoinEx', color: '#0ECB81' },
      { id: 'CRO', color: '#7EC8FF' },
      { id: 'DEX', color: '#FF6B35' },
    ];

    function notePrintTime(iso) {
      const ms = iso ? Date.parse(iso) : NaN;
      const t = Number.isFinite(ms) ? ms : Date.now();
      if (t > lastPrintAt) lastPrintAt = t;
    }

    function ageLabel(ms) {
      if (!ms) return 'None yet';
      const s = Math.max(0, Math.floor((Date.now() - ms) / 1000));
      if (s < 8) return 'Just now';
      if (s < 60) return `${s}s ago`;
      if (s < 3600) return `${Math.floor(s / 60)}m ago`;
      return `${Math.floor(s / 3600)}h ago`;
    }

    function paintHealth() {
      const box = document.getElementById('venues');
      const ageEl = document.getElementById('lastPrint');
      if (ageEl) ageEl.textContent = ageLabel(lastPrintAt);
      if (!box) return;
      const conn = cexSockets?.connected || new Set();
      const ticks = cexSockets?.lastTick;
      const now = Date.now();
      const onTape = new Set(recentTrades.map((tr) => tr.source).filter(Boolean));
      box.innerHTML = HEALTH_VENUES.map((v) => {
        let on = false;
        if (v.id === 'DEX') on = now - lastDexOk < 18000;
        else {
          const last = ticks?.get(v.id) || 0;
          const wsLive = conn.has(v.id) && last > 0 && now - last < 50000;
          on = wsLive || onTape.has(v.id);
        }
        return `<span class="lamp${on ? ' on' : ''}" title="${v.id === 'DEX' ? 'On-chain trades' : v.id}: ${on ? 'connected' : 'waiting'}">${v.id === 'DEX' ? 'Chain' : v.id === 'CRO' ? 'CRO' : v.id}</span>`;
      }).join('');
    }

    function paintLiveMode() {
      paintHealth();
      const ws = cexSockets?.connected?.size
        ? [...cexSockets.connected].join(', ')
        : '';
      const shell = document.querySelector('.mission-shell');
      const live = liveTxCount > 0 || !!ws;
      shell?.classList.toggle('live', live);
      if (liveTxCount > 0) modeEl.textContent = 'Live';
      else if (ws) modeEl.textContent = 'Connected, no trades yet';
      else if (lastPrintAt && Date.now() - lastPrintAt > 120000) modeEl.textContent = 'Quiet, no trades for 2 minutes';
      else modeEl.textContent = 'Connecting';
    }

    function flushSpawnQ() {
      if (viewPaused) return;
      if (!spawnQ.length) return;
      if (rockets.length >= 16) {
        spawnQ.sort((a, b) => (b.usd || 0) - (a.usd || 0));
        spawnQ.length = Math.min(spawnQ.length, 4);
        return;
      }
      const now = performance.now();
      if (now - lastSpawnAt < 420) return;
      lastSpawnAt = now;
      const job = spawnQ.shift();
      spawnRocket(job.data, job.kind === 'sell');
      liveTxCount++;
      if (liveCountEl) liveCountEl.textContent = `Live: ${liveTxCount}`;
      paintLiveMode();
    }
    spawnFlushTimer = setInterval(flushSpawnQ, 180);

    function ingestTrade(t, spawn) {
      if (isStaleTape(t)) {
        markSeen(t);
        return false;
      }
      if (!markSeen(t)) return false;

      const isDex = isDexSource(t.source);
      const kind = t.kind === 'sell' ? 'sell' : 'buy';
      const amt = Number(t.amount) || 0;
      const usdDirect = Number(t.usd);
      const px = Number(t.price) || Number(window.marketPrice) || 0;
      const usd = usdDirect > 0 ? usdDirect : (px > 0 ? amt * px : 0);
      notePrintTime(t.time);

      if (livePrimed) {
        sessionVolUsd += usd;
        if (isDex) sessionDexUsd += usd;
        else sessionCexUsd += usd;
        if (kind === 'sell') sessionSells++;
        else sessionBuys++;
        const liveEl = document.getElementById('volLive');
        const flowEl = document.getElementById('flow');
        if (liveEl) {
          liveEl.textContent = formatUsd(sessionVolUsd);
        }
        if (flowEl) flowEl.textContent = `Buys: ${sessionBuys} · Sells: ${sessionSells}`;
      }

      const dataObj = {
        amount: String(t.amount),
        hash: t.hash || t.id,
        time: t.time ? new Date(t.time).toLocaleTimeString() : new Date().toLocaleTimeString(),
        kind,
        live: true,
        source: t.source || 'DEX',
        price: t.price,
        usd,
        link: t.link,
      };

      if (isWhale(amt)) celebrate(kind, amt, t.source || 'DEX', tradeKey(t));

      pushTrade(kind, t.amount, true, t.source || 'DEX', { hash: t.hash, link: t.link });
      paintHealth();

      if (!spawn) return true;

      spawnQ.push({ data: dataObj, kind, usd, dex: isDex, whale: isWhale(amt) });
      if (spawnQ.length > 24) spawnQ.splice(0, spawnQ.length - 24);
      spawnQ.sort((a, b) => (b.whale - a.whale) || (b.dex - a.dex) || ((b.usd || 0) - (a.usd || 0)));
      if (spawnQ.length > 10) spawnQ.length = 10;
      flushSpawnQ();
      return true;
    }

    async function fetchLiveTrades() {
      try {
        const data = await fetchLiveBundle();
        const trades = data.trades || [];

        // Market + combined volume from all venues
        if (data.market) {
          const price = Number(data.market.price || 0);
          const ok = price > 1e-12 && price < 1e-4;
          if (ok) {
            uniswapPx = price;
            paintSpot(price, data.market.change);
          }
          const mvol = Number(data.market.vol || 0);
          const dexVol = Number(data.market.volDex || 0);
          const cexVol = Math.max(0, mvol - dexVol);
          const volEl = document.getElementById('vol');
          const splitEl = document.getElementById('volSplit');
          if (volEl && mvol > 0) volEl.textContent = formatUsd(mvol);
          if (splitEl && mvol > 0) {
            splitEl.textContent = formatUsd(dexVol) + ' on chain, ' + formatUsd(cexVol) + ' on exchanges';
          }
        }
        if (data.holders) {
          const el = document.getElementById('holders');
          if (el) {
            el.innerHTML = `${Number(data.holders).toLocaleString()} holders`;
            try { localStorage.setItem('dogelon_holders', String(data.holders)); } catch (e) {}
          }
          mirrorHoldersBeacon(data.holders);
        }

        let newCount = 0;
        const ordered = [
          ...trades.filter((t) => isDexSource(t.source)),
          ...trades.filter((t) => !isDexSource(t.source)),
        ];
        let dexSpawned = 0;
        let cexSpawned = 0;
        const wsLive = cexSockets?.connected || new Set();
        const ticks = cexSockets?.lastTick;
        if (Number(data.market?.price) > 0 || trades.length) lastDexOk = Date.now();
        for (const t of ordered) {
          const src = t.source || 'DEX';
          const isDex = isDexSource(src);
          const wsFresh = !isDex && wsLive.has(src) && ticks && (Date.now() - (ticks.get(src) || 0) < 25000);
          if (wsFresh) continue;
          if (!primedSources.has(src)) {
            const ms = tradeMs(t);
            const freshUni = String(src).startsWith('Uniswap') && ms && Date.now() - ms < 120000;
            const freshCex = !isDex && ms && Date.now() - ms < 45000;
            if (!freshUni && !freshCex) {
              markSeen(t);
              if (ms > tapeWatermark) tapeWatermark = ms;
              continue;
            }
          }
          if (isDex && dexSpawned >= 10) continue;
          if (!isDex && cexSpawned >= 8) continue;
          if (!ingestTrade(t, true)) continue;
          const ms = tradeMs(t);
          if (ms > tapeWatermark) tapeWatermark = ms;
          newCount++;
          if (isDex) dexSpawned++;
          else cexSpawned++;
        }
        for (const t of ordered) primedSources.add(t.source || 'DEX');
        if (!tapeWatermark) tapeWatermark = Date.now();
        historyPrimed = true;
        livePrimed = true;
        paintHealth();

        if (newCount === 0 && liveTxCount === 0) {
          paintLiveMode();
          if (!cexSockets?.connected?.size) modeEl.textContent = 'Waiting for the first trade';
        }
      } catch (e) {
        console.warn(e);
        modeEl.textContent = 'Lost the feed, trying again';
      }
    }

    // Market + holders + trades all from secure /api/live
    fetchLiveTrades();
    liveTimer = setInterval(fetchLiveTrades, 6000);

    async function fetchSpotTick() {
      try {
        const d = await spotTick();
        if (!d) return;
        const p = Number(d.price);
        if (p > 1e-12 && p < 1e-4) {
          uniswapPx = p;
          paintSpot(p, d.change);
        }
      } catch (e) {}
    }
    fetchSpotTick();
    spotTimer = setInterval(fetchSpotTick, 2000);

    function attachLiveSockets() {
      if (cexSockets || viewPaused) return;
      cexSockets = startCexSockets((t) => {
        livePrimed = true;
        if (isStaleTape(t)) {
          markSeen(t);
          return;
        }
        if (t.price) applyTapePrice(t.price);
        ingestTrade(t, true);
      });
    }
    attachLiveSockets();
    healthTimer = setInterval(paintLiveMode, 1000);
    paintHealth();

    window.addEventListener('pointerdown', () => unlockAudio(), { once: true });
    window.addEventListener('keydown', () => unlockAudio(), { once: true });

    if (globalThis.__dogelonMissionWantPause) setViewPaused(true);
}
