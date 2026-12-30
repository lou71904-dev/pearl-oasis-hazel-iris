import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { startCexSockets } from './cex-ws.js';
import { liveBundle, spotTick } from './browser-feed.js';
import { canExplore, dressSystem } from './explore/system';
import { keepShownBurns, liveMode } from './burn-rules.js';
import { formatElonPx } from './format-price';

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
  // The board is the part of the screen above the desk. It starts at the top left corner.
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
      if (muted || !audioCtx) return null;
      try {
        if (audioCtx.state === 'suspended') return null;
        return audioCtx;
      } catch (e) {
        return null;
      }
    }
    // Unlock audio on first user gesture (required by browsers)
    function unlockAudio() {
      if (muted) return;
      try {
        if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        if (audioCtx.state === 'suspended') audioCtx.resume();
      } catch (e) {
        return;
      }
      const ctx = audioCtx;
      if (!ctx) return;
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

    const camera = new THREE.PerspectiveCamera(50, viewW() / viewH(), 0.5, 980000);
    camera.position.set(0, 100, 290);

    function lowQualityView() {
      const narrow = viewW() < 900;
      let coarse = false;
      try { coarse = window.matchMedia('(pointer: coarse)').matches; } catch (e) {}
      const cores = navigator.hardwareConcurrency || 8;
      return narrow || coarse || cores <= 4;
    }
    const LOW_Q = lowQualityView();
    function viewPixelRatio() {
      const dpr = window.devicePixelRatio || 1;
      if (LOW_Q || dpr <= 1) return 1;
      return Math.min(dpr, 1.25);
    }

    const renderer = new THREE.WebGLRenderer({
      canvas: document.getElementById('canvas'),
      antialias: false,
      powerPreference: LOW_Q ? 'low-power' : 'default',
      stencil: false,
    });
    renderer.setPixelRatio(viewPixelRatio());
    renderer.setSize(viewW(), viewH(), false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.shadowMap.enabled = false;
    renderer.shadowMap.autoUpdate = false;

    renderer.domElement.addEventListener('pointerdown', () => {
      document.getElementById('navHint')?.classList.add('is-dismissed');
      document.getElementById('volLive')?.classList.add('is-quiet');
    }, { once: true });
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.minDistance = 1.5;
    controls.maxDistance = 1200;
    controls.target.set(0, 0, 0);
    try { controls.enableKeys = false; } catch (e) {}
    try { if (controls.keys) controls.keys = { LEFT: 0, UP: 0, RIGHT: 0, BOTTOM: 0 }; } catch (e) {}

    // Sun is the key light. A small ambient fill keeps night sides dim instead of black.
    scene.add(new THREE.AmbientLight(0x6f86ad, 0.5));
    const sunLight = new THREE.PointLight(0xfff2d2, 8.4, 0, 0);
    sunLight.position.set(0, 0, 0);
    scene.add(sunLight);
    const fillLight = new THREE.DirectionalLight(0xaabbdd, 0);
    fillLight.position.set(-120, 60, -90);
    scene.add(fillLight);
    const fill2 = new THREE.DirectionalLight(0x6688aa, 0);
    fill2.position.set(80, 40, 100);
    scene.add(fill2);

    function makeSoftDot() {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 64;
      const ctx = canvas.getContext('2d');
      const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.25, 'rgba(255,255,255,0.75)');
      g.addColorStop(0.55, 'rgba(255,255,255,0.18)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      return tex;
    }
    const softDot = makeSoftDot();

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
        map: softDot,
        color: Math.random() < 0.4 ? 0xffcc88 : 0xffffff,
        transparent: true,
        opacity: 0.9,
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
    function planetR(earths) { return 4.65 * Math.pow(Math.max(earths, 0.05), 0.7); }
    function kepler(au) { return 0.32 / Math.sqrt(Math.max(au, 0.05)); }
    function deg(d) { return (d * Math.PI) / 180; }
    function moonDist(parentR, parentRadii) {
      return parentR * 1.15 + parentRadii * 0.42;
    }

    // ========== PHASE 2: REAL CLOCK / KEPLER EPHEMERIS ==========
    // Approximate J2000 elements (NASA SSD-style). Not VSOP87 / SPICE.
    // Distances go through auOrbit (compressed→near-true via scale slider).
    // The clock is the real UTC instant. Positions move only as the real day does.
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
        const epoch = el.epoch_jd != null ? el.epoch_jd : JD_J2000;
        Mdeg = wrap360((el.M0_deg || 0) + n * (jd - epoch));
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

    const _moonOff = new THREE.Vector3();
    function moonSceneOffset(el, jd, visualA, out) {
      const epoch = el.epoch_jd != null ? el.epoch_jd : JD_J2000;
      const day = jd - epoch;
      const n = el.n_deg != null ? el.n_deg : 360 / Math.max(el.period || 1, 1e-6);
      const Mdeg = wrap360((el.M0_deg || 0) + n * day);
      const e = el.e || 0;
      const E = solveKepler(Mdeg * Math.PI / 180, e);
      const cosE = Math.cos(E);
      const sinE = Math.sin(E);
      const xv = cosE - e;
      const yv = Math.sqrt(Math.max(0, 1 - e * e)) * sinE;
      const rScale = Math.hypot(xv, yv) || 1;
      const v = Math.atan2(yv, xv);
      const w = ((el.peri_deg || 0) + (el.peridot || 0) * day) * Math.PI / 180;
      const Om = ((el.node_deg || 0) + (el.nodedot || 0) * day) * Math.PI / 180;
      const u = v + w;
      const scale = visualA * rScale;
      if (el.frame === 'laplace' && el.pole_ra != null) {
        const ra = el.pole_ra * Math.PI / 180;
        const dec = el.pole_dec * Math.PI / 180;
        const px = Math.cos(dec) * Math.cos(ra);
        const py = Math.cos(dec) * Math.sin(ra);
        const pz = Math.sin(dec);
        let nx = -py;
        let ny = px;
        const nl = Math.hypot(nx, ny) || 1;
        nx /= nl;
        ny /= nl;
        const qx = py * 0 - pz * ny;
        const qy = pz * nx - px * 0;
        const qz = px * ny - py * nx;
        const uu = u + Om;
        const cu = Math.cos(uu);
        const su = Math.sin(uu);
        const ix = scale * (nx * cu + qx * su);
        const iy = scale * (ny * cu + qy * su);
        const iz = scale * (0 * cu + qz * su);
        const ye = Math.cos(OBLIQUITY) * iy + Math.sin(OBLIQUITY) * iz;
        const ze = -Math.sin(OBLIQUITY) * iy + Math.cos(OBLIQUITY) * iz;
        out.set(ix, ze, ye);
        return out;
      }
      const i = (el.i_deg || 0) * Math.PI / 180;
      const cosu = Math.cos(u);
      const sinu = Math.sin(u);
      const cosO = Math.cos(Om);
      const sinO = Math.sin(Om);
      const cosi = Math.cos(i);
      const sini = Math.sin(i);
      const x_ecl = scale * (cosO * cosu - sinO * sinu * cosi);
      const y_ecl = scale * (sinO * cosu + cosO * sinu * cosi);
      const z_ecl = scale * (sinu * sini);
      out.set(x_ecl, z_ecl, y_ecl);
      return out;
    }

    function sceneFromAu(x, y, z) {
      const r = Math.hypot(x, y, z);
      if (!(r > 1e-9)) return new THREE.Vector3(0, 0, 0);
      const R = auOrbit(r);
      return new THREE.Vector3((x / r) * R, (y / r) * R, (z / r) * R);
    }

    function simJulianDay(nowMs) {
      return julianDay(new Date(nowMs));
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
    // JPL SBDB @ JD 2461200.5. Mean anomaly is at that epoch, not J2000.
    const EL_SBDB = 2461200.5;
    const EL_ORCUS    = { a: 39.37686537914865, e: 0.2205240628250881, i_deg: 20.55681019612, node_deg: 268.4053519455824, peri_deg: 73.56848606705262, M0_deg: 189.0972913554275, n_deg: 0.003988800931399829, epoch_jd: EL_SBDB };
    const EL_SALACIA  = { a: 42.05521225409177, e: 0.1046039838127425, i_deg: 23.92719899399624, node_deg: 280.254342318715, peri_deg: 308.9773054038262, M0_deg: 134.6779349662037, n_deg: 0.00361388501348273, epoch_jd: EL_SBDB };
    const EL_VARUNA   = { a: 43.2000227503935, e: 0.05161543734827757, i_deg: 17.14054429876356, node_deg: 97.21583412147274, peri_deg: 273.3589746671601, M0_deg: 115.6679071685554, n_deg: 0.00347118779898972, epoch_jd: EL_SBDB };
    const EL_IXION    = { a: 39.34646480522989, e: 0.2435609285514542, i_deg: 19.66251532313573, node_deg: 71.0808264000478, peri_deg: 300.6223377684572, M0_deg: 294.9676352498359, n_deg: 0.003993424672999863, epoch_jd: EL_SBDB };
    const EL_MS4      = { a: 41.58863664738092, e: 0.1482654554299753, i_deg: 17.69991360489779, node_deg: 216.1403186984926, peri_deg: 215.4842690316302, M0_deg: 230.3015162420507, n_deg: 0.003674870576376502, epoch_jd: EL_SBDB };
    const EL_CHARIKLO = { a: 15.73437332078415, e: 0.1708195854003942, i_deg: 23.43190431353433, node_deg: 300.4768909592962, peri_deg: 241.2066068296425, M0_deg: 130.0890828375457, n_deg: 0.01579173685605144, epoch_jd: EL_SBDB };
    const EL_CHIRON   = { a: 13.68426760850124, e: 0.3797656311453571, i_deg: 6.930574468846328, node_deg: 209.2961258613147, peri_deg: 339.2878326589729, M0_deg: 216.7198966018106, n_deg: 0.0194702593257484, epoch_jd: EL_SBDB };


    // Sun — built after procedural textures (photosphere + corona)
    const SUN_R = 22;
    const sunGroup = new THREE.Group();
    let sunCore = null;
    let sunInner = null;
    let sunCoronaMat = null;
    sunGroup.userData.info = {
      name: 'Sun',
      blurb: 'Our star — a G2V yellow dwarf holding 99.8% of the solar system’s mass.',
      more: 'Photosphere ~5500 °C. Granules, sunspots, a red chromosphere, and a million-degree corona.',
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
      const ctx = canvas.getContext('2d', { alpha: false });
      drawFn(ctx, size);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.generateMipmaps = false;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = 1;
      tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.needsUpdate = true;
      return tex;
    }

    function buildTheSun() {
      const photosphereTex = makeCanvasTexture((ctx, s) => {
        const rnd = mulberry32(5500);
        ctx.fillStyle = '#ff9a18';
        ctx.fillRect(0, 0, s, s);
        for (let i = 0; i < 2200; i++) {
          const x = rnd() * s;
          const y = rnd() * s;
          const rad = 1.4 + rnd() * 5.5;
          const hot = rnd();
          const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
          if (hot > 0.62) {
            g.addColorStop(0, 'rgba(255,248,210,0.9)');
            g.addColorStop(1, 'rgba(255,190,40,0)');
          } else if (hot > 0.28) {
            g.addColorStop(0, 'rgba(255,170,30,0.75)');
            g.addColorStop(1, 'rgba(255,110,10,0)');
          } else {
            g.addColorStop(0, 'rgba(190,60,0,0.55)');
            g.addColorStop(1, 'rgba(140,30,0,0)');
          }
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(x, y, rad, 0, Math.PI * 2);
          ctx.fill();
        }
      }, 512);
      photosphereTex.wrapS = THREE.RepeatWrapping;
      photosphereTex.wrapT = THREE.RepeatWrapping;

      const haloTex = makeCanvasTexture((ctx, s) => {
        const g = ctx.createRadialGradient(s * 0.5, s * 0.5, 0, s * 0.5, s * 0.5, s * 0.5);
        g.addColorStop(0, 'rgba(255,248,220,0.95)');
        g.addColorStop(0.18, 'rgba(255,190,60,0.55)');
        g.addColorStop(0.36, 'rgba(255,130,24,0.22)');
        g.addColorStop(0.58, 'rgba(200,70,0,0.07)');
        g.addColorStop(1, 'rgba(80,10,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, s, s);
      }, 256);
      haloTex.wrapS = haloTex.wrapT = THREE.ClampToEdgeWrapping;

      const photosphereMat = new THREE.ShaderMaterial({
        uniforms: {
          uTex: { value: photosphereTex },
          uTime: { value: 0 }
        },
        vertexShader: `
          varying vec3 vN;
          varying vec3 vV;
          varying vec2 vUv;
          void main() {
            vUv = uv;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vN = normalize(normalMatrix * normal);
            vV = normalize(-mv.xyz);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: `
          uniform sampler2D uTex;
          uniform float uTime;
          varying vec3 vN;
          varying vec3 vV;
          varying vec2 vUv;
          float hash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
          }
          float noise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
              mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
              f.y
            );
          }
          float fbm(vec2 p) {
            float v = 0.0;
            float a = 0.5;
            for (int i = 0; i < 5; i++) {
              v += a * noise(p);
              p = p * 2.03 + vec2(1.7, 9.2);
              a *= 0.5;
            }
            return v;
          }
          void main() {
            vec3 nrm = normalize(vN);
            float t = uTime;
            vec2 p = nrm.xy * 26.0 + nrm.yz * 14.0;
            float grains = fbm(p + vec2(t * 0.012, -t * 0.008));
            float soft = fbm(p * 0.33 + vec2(-t * 0.006, t * 0.005));
            float fire = clamp(grains * 0.28 + soft * 0.72, 0.0, 1.0);
            vec3 mid = vec3(1.0, 0.74, 0.30);
            vec3 hot = vec3(1.0, 0.95, 0.78);
            vec3 col = mix(mid, hot, smoothstep(0.32, 0.78, fire));
            float mu = clamp(dot(nrm, normalize(vV)), 0.0, 1.0);
            float limb = smoothstep(0.0, 0.78, mu);
            vec3 edge = vec3(1.0, 0.58, 0.16);
            col = mix(edge, col, 0.62 + 0.38 * limb);
            col *= 0.92 + 0.14 * limb;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
        toneMapped: false
      });

      sunCore = new THREE.Mesh(new THREE.SphereGeometry(SUN_R, 96, 96), photosphereMat);
      sunGroup.add(sunCore);

      sunInner = new THREE.Mesh(
        new THREE.SphereGeometry(SUN_R * 1.04, 48, 48),
        new THREE.MeshBasicMaterial({
          color: 0xffb03a,
          transparent: true,
          opacity: 0.1,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
          side: THREE.BackSide
        })
      );
      sunInner.raycast = () => {};
      sunGroup.add(sunInner);

      sunCoronaMat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uBoost: { value: 1 }
        },
        vertexShader: `
          varying vec3 vN;
          varying vec3 vV;
          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vN = normalize(normalMatrix * normal);
            vV = normalize(-mv.xyz);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform float uBoost;
          varying vec3 vN;
          varying vec3 vV;
          float hash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
          }
          float noise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
              mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
              f.y
            );
          }
          float fbm(vec2 p) {
            float v = 0.0;
            float a = 0.55;
            for (int i = 0; i < 4; i++) {
              v += a * noise(p);
              p *= 2.1;
              a *= 0.5;
            }
            return v;
          }
          void main() {
            vec3 n = normalize(vN);
            float ndv = abs(dot(n, normalize(vV)));
            float rim = pow(1.0 - ndv, 2.6);
            float ang = atan(n.y, n.x);
            float flames = fbm(vec2(ang * 1.4, uTime * 0.04));
            float a = rim * (0.16 + 0.08 * flames) * uBoost;
            a *= smoothstep(0.0, 0.55, ndv);
            if (a < 0.015) discard;
            vec3 col = mix(vec3(1.0, 0.55, 0.18), vec3(1.0, 0.86, 0.45), 0.65);
            gl_FragColor = vec4(col * a, a);
          }
        `,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.BackSide,
        toneMapped: false
      });
      const sunCorona = new THREE.Mesh(new THREE.SphereGeometry(SUN_R * 2.15, 64, 48), sunCoronaMat);
      sunCorona.raycast = () => {};
      sunGroup.add(sunCorona);

      const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: haloTex,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        opacity: 0.46
      }));
      halo.scale.set(SUN_R * 9.2, SUN_R * 9.2, 1);
      halo.raycast = () => {};
      sunGroup.add(halo);
      sunGroup.userData.halo = halo;
      sunGroup.userData.photoMat = photosphereMat;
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
    buildTheSun();

    const prominences = [];
    let nextQuietFlare = 0;
    function spawnProminence(strength) {
      strength = Math.max(0.2, Math.min(1, Number(strength) || 0.3));
      if (!sunGroup || prominences.length >= 1) return;
      const camDir = camera.position.clone().sub(sunGroup.position);
      if (camDir.lengthSq() < 1e-6) camDir.set(0, 0.2, 1);
      camDir.normalize();
      const up = Math.abs(camDir.y) > 0.85 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
      const spin = new THREE.Vector3().crossVectors(camDir, up).normalize();
      const foot = spin.clone().applyAxisAngle(camDir, Math.random() * Math.PI * 2).normalize();
      const side = new THREE.Vector3().crossVectors(foot, camDir).normalize();
      const height = SUN_R * (0.1 + strength * 0.16);
      const width = height * (0.9 + Math.random() * 0.25);
      const pts = [];
      for (let i = 0; i <= 28; i++) {
        const t = i / 28;
        const arch = Math.sin(t * Math.PI);
        pts.push(
          foot.clone().multiplyScalar(SUN_R * 1.012)
            .addScaledVector(side, (t - 0.5) * width)
            .addScaledVector(foot, Math.pow(arch, 0.9) * height)
        );
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const glowMat = new THREE.MeshBasicMaterial({
        color: 0xff3a14,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const coreMat = new THREE.MeshBasicMaterial({
        color: 0xffe2c4,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const glow = new THREE.Mesh(new THREE.TubeGeometry(curve, 36, 0.22, 8, false), glowMat);
      const core = new THREE.Mesh(new THREE.TubeGeometry(curve, 36, 0.07, 6, false), coreMat);
      glow.frustumCulled = false;
      core.frustumCulled = false;
      glow.raycast = () => {};
      core.raycast = () => {};
      const group = new THREE.Group();
      group.add(glow);
      group.add(core);
      group.raycast = () => {};
      sunGroup.add(group);
      prominences.push({
        mesh: group,
        glow: glowMat,
        core: coreMat,
        geos: [glow.geometry, core.geometry],
        life: 0,
        dur: 6 + strength * 2,
        peak: 0.22 + strength * 0.16,
      });
    }
    function tickProminences(dt) {
      const now = performance.now();
      if (!nextQuietFlare) nextQuietFlare = now + 40000;
      if (now > nextQuietFlare && prominences.length === 0) {
        spawnProminence(0.22);
        nextQuietFlare = now + 140000 + Math.random() * 100000;
      }
      for (let i = prominences.length - 1; i >= 0; i--) {
        const p = prominences[i];
        p.life += dt;
        const u = p.life / p.dur;
        if (u >= 1) {
          sunGroup.remove(p.mesh);
          p.geos.forEach((geo) => geo.dispose());
          p.glow.dispose();
          p.core.dispose();
          prominences.splice(i, 1);
          continue;
        }
        const fade = Math.sin(Math.min(1, u) * Math.PI);
        p.glow.opacity = p.peak * 0.45 * fade;
        p.core.opacity = p.peak * fade;
      }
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

    function wavyBands(ctx, s, palette, rnd, storm, opts) {
      const img = ctx.createImageData(s, s);
      const d = img.data;
      const n = palette.length;
      for (let y = 0; y < s; y++) {
        const yN = y / s;
        const warpAmp = opts && opts.warp != null ? opts.warp : 1;
        const warp = (Math.sin(yN * 22) * 0.02 + Math.sin(yN * 7) * 0.03) * warpAmp;
        for (let x = 0; x < s; x++) {
          const swirl = Math.sin((x / s) * Math.PI * 8 + yN * 10) * 0.012 * warpAmp;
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
        ctx.save();
        ctx.strokeStyle = '#062010';
        ctx.lineWidth = Math.max(2, s * 0.008);
        ctx.beginPath();
        ctx.ellipse(ox + s * 0.22, s * 0.32, s * 0.16, s * 0.12, -0.3, 0, Math.PI * 2);
        ctx.ellipse(ox + s * 0.26, s * 0.58, s * 0.07, s * 0.16, 0.35, 0, Math.PI * 2);
        ctx.ellipse(ox + s * 0.50, s * 0.48, s * 0.08, s * 0.16, 0.15, 0, Math.PI * 2);
        ctx.ellipse(ox + s * 0.68, s * 0.32, s * 0.18, s * 0.11, 0.2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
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
        [248, 220, 168], [110, 62, 28], [236, 188, 120],
        [78, 44, 22], [220, 160, 96], [140, 78, 40], [250, 230, 190],
      ], mulberry32(3), { x: s * 0.68, y: s * 0.58, rx: 48, ry: 26, color: '#c45c40', inner: '#e09070' }, { warp: 0.28 });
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
          const Rs = r * 2.27;
          const p = (y * size + x) * 4;
          let a = 0;
          let cr = 210, cg = 188, cb = 142;
          if (Rs >= 1.24 && Rs <= 2.27) {
            if (Rs < 1.50) { a = 100; cr = 196; cg = 160; cb = 112; }
            else if (Rs < 1.86) { a = 245; cr = 250; cg = 230; cb = 192; }
            else if (Rs < 2.12) { a = 0; }
            else if (Rs < 2.22) { a = 220; cr = 236; cg = 200; cb = 150; }
            else { a = 130; cr = 214; cg = 176; cb = 126; }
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

    function plainWorld(seed, base, speck, n) {
      return makeGlobeTexture((ctx, s) => {
        const rnd = mulberry32(seed);
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, s, s);
        speckles(ctx, s, rnd, n || 22, speck, 3, 10);
        for (let i = 0; i < 8; i++) crater(ctx, rnd() * s, rnd() * s, 2 + rnd() * 6, speck, base);
      }, 128);
    }
    const plutoTex = makeGlobeTexture((ctx, s) => {
      const rnd = mulberry32(201);
      ctx.fillStyle = '#d9cfc4';
      ctx.fillRect(0, 0, s, s);
      speckles(ctx, s, rnd, 18, '#b7aa9c', 3, 9);
      for (let i = 0; i < 10; i++) crater(ctx, rnd() * s, rnd() * s, 2 + rnd() * 5, '#eee6dc', '#a89888');
      blob(ctx, s * 0.42, s * 0.5, s * 0.11, s * 0.09, -0.5, '#f3d2b4');
      blob(ctx, s * 0.56, s * 0.48, s * 0.09, s * 0.08, 0.55, '#f7e0c8');
    }, 192);
    const haumeaTex = plainWorld(202, '#f4f1ea', '#d5d0c6', 14);
    const makemakeTex = plainWorld(203, '#c45a3a', '#8a3018', 16);
    const erisTex = plainWorld(204, '#e7e4de', '#b7b2a8', 12);
    const quaoarTex = plainWorld(205, '#c4a090', '#8a6858', 18);
    const gonggongTex = plainWorld(206, '#b04838', '#7a281c', 16);
    const sednaTex = plainWorld(207, '#9a2818', '#5c140c', 14);
    const orcusTex = plainWorld(208, '#b7c4d0', '#7e8e9c', 16);
    const salaciaTex = plainWorld(209, '#6e7680', '#4a525c', 18);
    const varunaTex = plainWorld(210, '#c4a888', '#8a7058', 16);
    const ixionTex = plainWorld(211, '#c06048', '#7a3424', 18);
    const ms4Tex = plainWorld(212, '#9aa4ac', '#6a747c', 20);
    const charikloTex = plainWorld(213, '#c8b898', '#8a7a62', 14);
    const chironTex = plainWorld(214, '#a8b4bc', '#6e7c86', 16);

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
      ctx.fillStyle = '#e6c24a';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 40; i++) {
        blob(ctx, rnd() * s, rnd() * s, 18 + rnd() * 50, 12 + rnd() * 28, rnd() * 3, rnd() > 0.5 ? '#f3e07a' : '#c46a22');
      }
      speckles(ctx, s, rnd, 80, '#fff4b0', 3, 10);
      blob(ctx, s * 0.62, s * 0.42, s * 0.07, s * 0.05, 0.4, '#ff5a18');
      blob(ctx, s * 0.62, s * 0.42, s * 0.025, s * 0.02, 0, '#3a1208');
      blob(ctx, s * 0.28, s * 0.62, s * 0.05, s * 0.04, -0.2, '#d23a10');
    }, 512);

    const europaTex = makeGlobeTexture((ctx, s) => {
      const rnd = mulberry32(71);
      ctx.fillStyle = '#f4f7fb';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = 'rgba(176, 132, 86, 0.55)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 46; i++) {
        ctx.beginPath();
        ctx.moveTo(rnd() * s, rnd() * s);
        ctx.bezierCurveTo(rnd() * s, rnd() * s, rnd() * s, rnd() * s, rnd() * s, rnd() * s);
        ctx.stroke();
      }
      blob(ctx, s * 0.55, s * 0.48, s * 0.08, s * 0.05, 0.6, 'rgba(196, 170, 130, 0.45)');
      speckles(ctx, s, rnd, 30, 'rgba(210, 220, 230, 0.8)', 4, 12);
    }, 512);

    const enceladusTex = makeGlobeTexture((ctx, s) => {
      const rnd = mulberry32(77);
      ctx.fillStyle = '#f7fbff';
      ctx.fillRect(0, 0, s, s);
      speckles(ctx, s, rnd, 24, '#d5e4f2', 4, 14);
      ctx.strokeStyle = 'rgba(70, 120, 160, 0.75)';
      ctx.lineWidth = 3;
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(s * (0.35 + i * 0.06), s * 0.72);
        ctx.quadraticCurveTo(s * (0.5 + i * 0.04), s * 0.86, s * (0.62 + i * 0.05), s * 0.98);
        ctx.stroke();
      }
    }, 384);

    const titanTex = makeGlobeTexture((ctx, s) => {
      const rnd = mulberry32(88);
      const g = ctx.createLinearGradient(0, 0, 0, s);
      g.addColorStop(0, '#c98a4a');
      g.addColorStop(0.5, '#e2a86a');
      g.addColorStop(1, '#b8743c');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 18; i++) blob(ctx, rnd() * s, rnd() * s, 20 + rnd() * 40, 10 + rnd() * 18, rnd(), 'rgba(120, 62, 24, 0.28)');
      speckles(ctx, s, rnd, 40, 'rgba(255, 220, 160, 0.25)', 6, 18);
    }, 384);

    const ganymedeTex = makeGlobeTexture((ctx, s) => {
      const rnd = mulberry32(81);
      ctx.fillStyle = '#c4beb2';
      ctx.fillRect(0, 0, s, s);
      blob(ctx, s * 0.35, s * 0.42, s * 0.22, s * 0.16, 0.4, '#6a6258');
      blob(ctx, s * 0.68, s * 0.55, s * 0.18, s * 0.12, -0.2, '#8a8074');
      blob(ctx, s * 0.5, s * 0.7, s * 0.14, s * 0.08, 0.6, '#ded8cc');
      for (let i = 0; i < 36; i++) crater(ctx, rnd() * s, rnd() * s, 3 + rnd() * 12, '#d8d2c6', '#5c564e');
    }, 192);

    const callistoTex = makeGlobeTexture((ctx, s) => {
      const rnd = mulberry32(91);
      ctx.fillStyle = '#5c564e';
      ctx.fillRect(0, 0, s, s);
      speckles(ctx, s, rnd, 40, '#3a342e', 6, 20);
      for (let i = 0; i < 70; i++) crater(ctx, rnd() * s, rnd() * s, 2 + rnd() * 11, '#7a7268', '#2a2622');
      crater(ctx, s * 0.42, s * 0.48, 28, '#6e665c', '#241e1a');
    }, 192);

    const OBLIQUITY = 23.4392911 * Math.PI / 180;
    function iauPoleScene(raDeg, decDeg) {
      const ra = raDeg * Math.PI / 180;
      const dec = decDeg * Math.PI / 180;
      const x = Math.cos(dec) * Math.cos(ra);
      const y = Math.cos(dec) * Math.sin(ra);
      const z = Math.sin(dec);
      const ye = Math.cos(OBLIQUITY) * y + Math.sin(OBLIQUITY) * z;
      const ze = -Math.sin(OBLIQUITY) * y + Math.cos(OBLIQUITY) * z;
      return new THREE.Vector3(x, ze, ye).normalize();
    }
    function spinForPrimeMeridian(raDeg, decDeg, wDeg) {
      const poleScene = iauPoleScene(raDeg, decDeg);
      const ra = raDeg * Math.PI / 180;
      const dec = decDeg * Math.PI / 180;
      const w = wDeg * Math.PI / 180;
      const px = Math.cos(dec) * Math.cos(ra);
      const py = Math.cos(dec) * Math.sin(ra);
      const pz = Math.sin(dec);
      const qx = -Math.sin(ra);
      const qy = Math.cos(ra);
      const cx = py * 0 - pz * qy;
      const cy = pz * qx - px * 0;
      const cz = px * qy - py * qx;
      const c = Math.cos(w);
      const s = Math.sin(w);
      const mx = qx * c + cx * s;
      const my = qy * c + cy * s;
      const mz = 0 * c + cz * s;
      const ye = my * Math.cos(OBLIQUITY) + mz * Math.sin(OBLIQUITY);
      const ze = -my * Math.sin(OBLIQUITY) + mz * Math.cos(OBLIQUITY);
      const pm = new THREE.Vector3(mx, ze, ye).normalize();
      const qPole = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), poleScene);
      const x0 = new THREE.Vector3(1, 0, 0).applyQuaternion(qPole);
      const cross = new THREE.Vector3().crossVectors(x0, pm);
      return Math.atan2(poleScene.dot(cross), x0.dot(pm));
    }

    function prepMap(label, url, fallbackTex) {
      const tex = new THREE.TextureLoader().load(url, (loaded) => {
        const w = loaded.image && loaded.image.width;
        const h = loaded.image && loaded.image.height;
        if (typeof tex.userData.onReady === 'function') tex.userData.onReady();
        console.info(`[textures] ${label}: loaded ${url}` + (w ? ` (${w}x${h})` : ''));
      }, undefined, () => {
        if (fallbackTex && fallbackTex.image) {
          tex.image = fallbackTex.image;
          tex.needsUpdate = true;
          console.info(`[textures] ${label}: procedural fallback`);
        } else {
          console.info(`[textures] ${label}: failed ${url}`);
        }
      });
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      tex.wrapS = THREE.RepeatWrapping;
      tex.repeat.x = -1;
      tex.offset.x = 1;
      return tex;
    }
    function reliefFrom(image, like) {
      const w = Math.min(image.width || 256, 512);
      const h = Math.min(image.height || 256, 256);
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(image, 0, 0, w, h);
      const img = ctx.getImageData(0, 0, w, h);
      const d = img.data;
      const lum = new Float32Array(w * h);
      for (let i = 0; i < w * h; i++) lum[i] = d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          let acc = 0;
          let n = 0;
          for (let oy = -2; oy <= 2; oy++) {
            const yy = Math.min(h - 1, Math.max(0, y + oy));
            for (let ox = -2; ox <= 2; ox++) {
              acc += lum[yy * w + ((x + ox + w) % w)];
              n++;
            }
          }
          const v = Math.max(0, Math.min(255, 128 + (lum[y * w + x] - acc / n) * 6.5));
          const i = (y * w + x) * 4;
          d[i] = d[i + 1] = d[i + 2] = v;
          d[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.NoColorSpace;
      if (like) {
        tex.wrapS = like.wrapS;
        tex.wrapT = like.wrapT;
        tex.repeat.copy(like.repeat);
        tex.offset.copy(like.offset);
      }
      tex.needsUpdate = true;
      return tex;
    }
    function normalFrom(image, like) {
      const w = Math.min(image.width || 256, 512);
      const h = Math.min(image.height || 256, 256);
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(image, 0, 0, w, h);
      const img = ctx.getImageData(0, 0, w, h);
      const d = img.data;
      const hgt = new Float32Array(w * h);
      for (let i = 0; i < w * h; i++) hgt[i] = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11) / 255;
      const out = ctx.createImageData(w, h);
      const o = out.data;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const xm = (x + w - 1) % w;
          const xp = (x + 1) % w;
          const ym = Math.max(0, y - 1);
          const yp = Math.min(h - 1, y + 1);
          const dx = (hgt[y * w + xp] - hgt[y * w + xm]) * 5.5;
          const dy = (hgt[yp * w + x] - hgt[ym * w + x]) * 5.5;
          let nx = -dx;
          let ny = -dy;
          let nz = 1;
          const len = Math.hypot(nx, ny, nz) || 1;
          const i = (y * w + x) * 4;
          o[i] = (nx / len * 0.5 + 0.5) * 255;
          o[i + 1] = (ny / len * 0.5 + 0.5) * 255;
          o[i + 2] = (nz / len * 0.5 + 0.5) * 255;
          o[i + 3] = 255;
        }
      }
      ctx.putImageData(out, 0, 0);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.NoColorSpace;
      if (like) {
        tex.wrapS = like.wrapS;
        tex.wrapT = like.wrapT;
        tex.repeat.copy(like.repeat);
        tex.offset.copy(like.offset);
      }
      tex.needsUpdate = true;
      return tex;
    }
    function bindRelief(material, scale) {
      const src = material && material.map;
      if (!src) return;
      const apply = () => {
        if (!src.image || !src.image.width) return;
        material.bumpMap = reliefFrom(src.image, src);
        material.bumpScale = scale > 0.6 ? scale * 0.35 : Math.min(scale, 0.08);
        if (scale >= 0.18) {
          material.normalMap = normalFrom(src.image, src);
          material.normalScale = new THREE.Vector2(scale > 0.6 ? 1.05 : 0.65, scale > 0.6 ? 1.05 : 0.65);
        }
        material.needsUpdate = true;
      };
      src.userData.onReady = apply;
      if (src.image && src.image.width) apply();
    }
    function mapsFromSpec(image) {
      const w = Math.min(image.width || 1024, 1024);
      const h = Math.min(image.height || 512, 512);
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(image, 0, 0, w, h);
      const img = ctx.getImageData(0, 0, w, h);
      const d = img.data;
      const metal = ctx.createImageData(w, h);
      const md = metal.data;
      for (let i = 0; i < d.length; i += 4) {
        const spec = d[i];
        const rough = 255 - spec;
        d[i] = d[i + 1] = d[i + 2] = rough;
        const shine = spec > 140 ? Math.min(255, (spec - 90) * 1.4) : 8;
        md[i] = md[i + 1] = md[i + 2] = shine;
        md[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      const roughTex = new THREE.CanvasTexture(canvas);
      roughTex.colorSpace = THREE.NoColorSpace;
      roughTex.wrapS = THREE.RepeatWrapping;
      roughTex.repeat.x = -1;
      roughTex.offset.x = 1;
      roughTex.needsUpdate = true;
      const mCanvas = document.createElement('canvas');
      mCanvas.width = w;
      mCanvas.height = h;
      mCanvas.getContext('2d').putImageData(metal, 0, 0);
      const metalTex = new THREE.CanvasTexture(mCanvas);
      metalTex.colorSpace = THREE.NoColorSpace;
      metalTex.wrapS = THREE.RepeatWrapping;
      metalTex.repeat.x = -1;
      metalTex.offset.x = 1;
      metalTex.needsUpdate = true;
      return { rough: roughTex, metal: metalTex };
    }

    const earthPhoto = prepMap('Earth', BASE + 'textures/earth.jpg', earthTex);
    const earthCloudPhoto = prepMap('Earth clouds', BASE + 'textures/earth-clouds.png', null);
    const moonPhoto = prepMap('Moon', BASE + 'textures/moon.jpg', moonTex);
    const marsPhoto = prepMap('Mars', BASE + 'textures/mars.jpg', marsTex);
    const mercuryPhoto = prepMap('Mercury', BASE + 'textures/mercury.jpg', mercuryTex);
    const venusPhoto = prepMap('Venus', BASE + 'textures/venus.jpg', venusTex);
    const jupiterPhoto = prepMap('Jupiter', BASE + 'textures/jupiter.jpg', jupiterTex);
    const saturnPhoto = prepMap('Saturn', BASE + 'textures/saturn.jpg', saturnTex);
    const uranusPhoto = prepMap('Uranus', BASE + 'textures/uranus.jpg', uranusTex);
    const neptunePhoto = prepMap('Neptune', BASE + 'textures/neptune.jpg', neptuneTex);
    let earthMatRef = null;
    let earthSpecImage = null;
    function applyEarthRough() {
      if (!earthMatRef || !earthSpecImage) return;
      const maps = mapsFromSpec(earthSpecImage);
      earthMatRef.roughnessMap = maps.rough;
      earthMatRef.roughness = 1;
      earthMatRef.metalnessMap = maps.metal;
      earthMatRef.metalness = 0.62;
      earthMatRef.needsUpdate = true;
    }
    new THREE.TextureLoader().load(BASE + 'textures/earth-spec.jpg', (loaded) => {
      earthSpecImage = loaded.image || null;
      applyEarthRough();
    });

    function makePlanetLimb(radius, color, intensity) {
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color(color) },
          uIntensity: { value: intensity },
          uSun: { value: new THREE.Vector3(0, 0, 0) },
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
          uniform vec3 uColor;
          uniform float uIntensity;
          uniform vec3 uSun;
          varying vec3 vWorldNormal;
          varying vec3 vWorldPos;
          void main() {
            vec3 n = normalize(vWorldNormal);
            vec3 viewDir = normalize(cameraPosition - vWorldPos);
            vec3 sunDir = normalize(uSun - vWorldPos);
            float ndv = max(dot(n, viewDir), 0.0);
            float ndl = max(dot(n, sunDir), 0.0);
            float fres = pow(1.0 - ndv, 1.25);
            float crescent = pow(1.0 - ndv, 1.8) * pow(ndl, 0.35);
            float day = smoothstep(-0.35, 0.45, dot(n, sunDir));
            float a = (fres * 0.42 + crescent * 1.15) * uIntensity * day;
            if (a < 0.02) discard;
            vec3 col = mix(uColor, vec3(1.0, 0.97, 0.9), crescent * 0.45);
            gl_FragColor = vec4(col, a);
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.FrontSide,
        toneMapped: false,
      });
      const shell = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.035, 48, 32), mat);
      shell.raycast = () => {};
      shell.renderOrder = 2;
      return shell;
    }

    // ========== PLANET FACTORY ==========
    function makePlanet(radius, texture, orbitRadius, speed, extras = {}) {
      const group = new THREE.Group();
      const poleG = new THREE.Group();
      if (extras.pole) {
        const axis = iauPoleScene(extras.pole[0], extras.pole[1]);
        poleG.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
      } else {
        poleG.rotation.z = extras.tilt || 0;
      }
      const spinG = new THREE.Group();
      poleG.add(spinG);
      const segs = extras.segs || 32;
      const night = extras.night ?? 0;
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(radius, segs, segs),
        new THREE.MeshStandardMaterial({
          map: texture,
          bumpMap: extras.bump || null,
          bumpScale: extras.bumpScale ?? 0,
          roughness: extras.roughness ?? 0.62,
          metalness: extras.metalness ?? 0.04,
          emissive: extras.emissive || 0x000000,
          emissiveMap: extras.emissiveMap || null,
          emissiveIntensity: extras.emissiveIntensity ?? night,
        })
      );
      if (extras.squash) mesh.scale.set(extras.squash[0], extras.squash[1], extras.squash[2]);
      mesh.userData.geoHi = mesh.geometry;
      mesh.userData.geoLo = new THREE.SphereGeometry(radius, 14, 10);
      spinG.add(mesh);

      let cloudsMesh = null;
      if (extras.clouds) {
        const cloudMap = extras.cloudMap || null;
        cloudsMesh = new THREE.Mesh(
          new THREE.SphereGeometry(radius * 1.012, 48, 32),
          cloudMap ? new THREE.ShaderMaterial({
            uniforms: { uMap: { value: cloudMap } },
            vertexShader: `
              varying vec2 vUv;
              varying vec3 vWorld;
              varying vec3 vN;
              void main() {
                vUv = uv;
                vec4 wp = modelMatrix * vec4(position, 1.0);
                vWorld = wp.xyz;
                vN = normalize(mat3(modelMatrix) * normal);
                gl_Position = projectionMatrix * viewMatrix * wp;
              }
            `,
            fragmentShader: `
              uniform sampler2D uMap;
              varying vec2 vUv;
              varying vec3 vWorld;
              varying vec3 vN;
              void main() {
                vec2 uv = vec2(1.0 - vUv.x, vUv.y);
                vec4 tex = texture2D(uMap, uv);
                float day = smoothstep(-0.12, 0.45, dot(normalize(vN), normalize(-vWorld)));
                float a = tex.a * day * 0.78;
                if (a < 0.04) discard;
                vec3 col = tex.rgb * (0.42 + 0.7 * day);
                gl_FragColor = vec4(col, a);
              }
            `,
            transparent: true,
            depthWrite: false,
          }) : new THREE.MeshStandardMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0.28,
            roughness: 1,
            depthWrite: false,
          })
        );
        cloudsMesh.userData.geoHi = cloudsMesh.geometry;
        cloudsMesh.userData.geoLo = new THREE.SphereGeometry(radius * 1.02, 12, 8);
        spinG.add(cloudsMesh);
      }
      if (extras.rings) {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(radius * (extras.ringInner || 1.4), radius * (extras.ringOuter || 2.55), 128),
          new THREE.MeshStandardMaterial({
            map: extras.ringMap || null,
            color: extras.ringMap ? 0xffffff : (extras.ringColor || 0xd4c090),
            emissive: extras.ringMap ? 0x8a7350 : (extras.ringColor || 0xd4c090),
            emissiveMap: extras.ringMap || null,
            emissiveIntensity: extras.ringMap ? 0.22 : 0.08,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: extras.ringOpacity ?? 0.9,
            alphaTest: extras.ringMap ? 0.04 : 0,
            depthWrite: false,
            roughness: 0.78,
            metalness: 0.04,
          })
        );
        ring.rotation.x = Math.PI / 2;
        if (extras.ringInfo) ring.userData.info = extras.ringInfo;
        poleG.add(ring);
      }
      const limb = makePlanetLimb(
        radius,
        extras.limb || extras.atmos || 0xd8e4f2,
        extras.limbI ?? (extras.atmos ? 0.55 : 0.36),
      );
      if (extras.squash) limb.scale.set(extras.squash[0], extras.squash[1], extras.squash[2]);
      poleG.add(limb);
      if (extras.cloudDeck) {
        const deck = new THREE.Mesh(
          new THREE.SphereGeometry(radius * 1.012, 32, 32),
          new THREE.MeshStandardMaterial({
            color: extras.cloudDeck,
            roughness: 0.48,
            metalness: 0,
            transparent: true,
            opacity: extras.cloudDeckOpacity ?? 0.9,
            depthWrite: false,
            emissive: extras.cloudDeck,
            emissiveIntensity: 0.04,
          })
        );
        poleG.add(deck);
      }
      group.add(poleG);
      group.userData = {
        orbitRadius,
        speed,
        angle: extras.angle ?? Math.random() * Math.PI * 2,
        mesh,
        clouds: cloudsMesh,
        tiltG: spinG,
        poleG,
        spinG,
        poleQuat: poleG.quaternion.clone(),
        poleRa: extras.pole || null,
        rot: extras.rot || null,
        radius,
        spin: extras.spin ?? 0.35,
        inc: extras.inc || 0,
        au: extras.au,
      };
      scene.add(group);
      return group;
    }

    const mercury = makePlanet(planetR(0.383), mercuryPhoto, auOrbit(0.387), kepler(0.387), {
      au: 0.387,
      roughness: 0.92, segs: 48, inc: deg(7.0),
      night: 0, limb: 0xc9b7a2, limbI: 0.28,
      pole: [281.0103, 61.4155],
      rot: { W0: 329.5988, Wdot: 6.1385025 },
    });
    const venus = makePlanet(planetR(0.949), venusPhoto, auOrbit(0.723), kepler(0.723), {
      au: 0.723,
      atmos: 0xf0d7a4, atmosOpacity: 0.35, atmosScale: 1.06,
      cloudDeck: 0xffe3b0, cloudDeckOpacity: 0.92,
      night: 0, limb: 0xf0d7a4, limbI: 0.42,
      roughness: 0.88, segs: 40, inc: deg(3.4),
      pole: [272.76, 67.16],
      rot: { W0: 160.20, Wdot: -1.4813688 },
    });
    const earth = makePlanet(planetR(1), earthPhoto, auOrbit(1), kepler(1), {
      au: 1,
      clouds: true, cloudMap: earthCloudPhoto, atmos: 0x6aa6ff, atmosOpacity: 0.14, atmosScale: 1.06,
      night: 0, limb: 0x8ec0ff, limbI: 0.55,
      roughness: 0.72, metalness: 0.02, segs: 48,
      pole: [0, 90],
      rot: { W0: 190.147, Wdot: 360.9856235 },
      inc: 0, angle: 0.4,
    });
    earthMatRef = earth.userData.mesh.material;
    applyEarthRough();
    const mars = makePlanet(planetR(0.532), marsPhoto, auOrbit(1.524), kepler(1.524), {
      au: 1.524,
      atmos: 0xc46a48, atmosOpacity: 0.1, atmosScale: 1.04,
      night: 0, limb: 0xe08a62, limbI: 0.32,
      roughness: 0.82, segs: 48, inc: deg(1.85), angle: 1.15,
      pole: [317.68143, 52.8865],
      rot: { W0: 176.049863, Wdot: 350.89198226 },
    });
    const jupiter = makePlanet(planetR(11.21), jupiterPhoto, auOrbit(5.203), kepler(5.203), {
      au: 5.203,
      roughness: 0.48, segs: 48, inc: deg(1.3),
      night: 0, limb: 0xf0d2a4, limbI: 0.22,
      squash: [1, 0.935, 1],
      pole: [268.056595, 64.495303],
      rot: { W0: 284.95, Wdot: 870.536 },
      rings: true, ringColor: 0xc8b898, ringOpacity: 0.045,
      ringInner: 1.72, ringOuter: 1.85,
      ringInfo: { name: "Jupiter rings", blurb: "Faint dusty rings · Discovered by Voyager 1 · Much thinner than Saturn’s" },
    });
    const saturn = makePlanet(planetR(9.45), saturnPhoto, auOrbit(9.537), kepler(9.537), {
      au: 9.537,
      rings: true, ringMap: saturnRingTex, roughness: 0.42, segs: 48,
      night: 0, limb: 0xf3d7a6, limbI: 0.22,
      squash: [1, 0.902, 1],
      pole: [40.589, 83.537],
      rot: { W0: 38.90, Wdot: 810.7939024 },
      inc: deg(2.5), ringInner: 1.14, ringOuter: 2.27,
    });
    const uranus = makePlanet(planetR(4.01), uranusPhoto, auOrbit(19.191), kepler(19.191), {
      au: 19.191,
      atmos: 0xc5efe8, atmosOpacity: 0.18, roughness: 0.36, segs: 48,
      night: 0, limb: 0xc8f3ee, limbI: 0.34,
      rings: true, ringColor: 0x9eb4c2, ringOpacity: 0.28,
      ringInner: 1.55, ringOuter: 2.02,
      pole: [257.311, -15.175],
      rot: { W0: 203.81, Wdot: -501.1600928 },
      inc: deg(0.77),
      ringInfo: { name: 'Uranus rings', blurb: 'Thin dark rings · Discovered 1977 · Sit on the tipped equator' },
    });
    const neptune = makePlanet(planetR(3.88), neptunePhoto, auOrbit(30.07), kepler(30.07), {
      au: 30.07,
      atmos: 0x3355bb, atmosOpacity: 0.16, roughness: 0.38, segs: 48,
      night: 0, limb: 0x6f8ee0, limbI: 0.32,
      rings: true, ringColor: 0x7f93c4, ringOpacity: 0.48,
      ringInner: 1.7, ringOuter: 2.15,
      pole: [299.36, 43.46],
      rot: { W0: 253.18, Wdot: 536.3128492 },
      inc: deg(1.77),
      ringInfo: { name: 'Neptune rings', blurb: 'Faint dusty rings · Clumpy arcs' },
    });

    function makeEarthNightMap() {
      const canvas = document.createElement('canvas');
      canvas.width = 1024;
      canvas.height = 512;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#010206';
      ctx.fillRect(0, 0, 1024, 512);
      const rnd = mulberry32(404);
      const cities = [
        [0.16, 0.40], [0.20, 0.44], [0.24, 0.38], [0.18, 0.52],
        [0.30, 0.62], [0.48, 0.36], [0.51, 0.40], [0.54, 0.34],
        [0.58, 0.42], [0.64, 0.40], [0.72, 0.42], [0.80, 0.46],
        [0.82, 0.52], [0.56, 0.58], [0.22, 0.70],
      ];
      cities.forEach(([cx, cy]) => {
        for (let i = 0; i < 70; i++) {
          const x = (cx + (rnd() - 0.5) * 0.055) * 1024;
          const y = (cy + (rnd() - 0.5) * 0.045) * 512;
          ctx.fillStyle = rnd() > 0.82 ? 'rgba(255,236,200,0.95)' : 'rgba(255,176,70,0.8)';
          ctx.beginPath();
          ctx.arc(x, y, 0.4 + rnd() * 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
      });
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.repeat.x = -1;
      tex.offset.x = 1;
      tex.needsUpdate = true;
      return tex;
    }
    function bindSunShade(material, ring) {
      material.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vShadeN; varying vec3 vShadeP; varying vec3 vShadeL; varying vec3 vSunLocal;')
          .replace('#include <project_vertex>', `#include <project_vertex>
            vec4 shadeWP = modelMatrix * vec4(transformed, 1.0);
            vShadeP = shadeWP.xyz;
            vShadeN = normalize(mat3(modelMatrix) * objectNormal);
            vShadeL = transformed;
            vec3 sunW = normalize(-modelMatrix[3].xyz);
            vSunLocal = normalize(inverse(mat3(modelMatrix)) * sunW);`);
        let frag = shader.fragmentShader.replace(
          '#include <common>',
          '#include <common>\nvarying vec3 vShadeN; varying vec3 vShadeP; varying vec3 vShadeL; varying vec3 vSunLocal;'
        );
        frag = frag.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float sunFace = dot(normalize(vShadeN), normalize(-vShadeP));
          totalEmissiveRadiance *= smoothstep(0.2, -0.15, sunFace);`);
        if (ring) {
          frag = frag.replace('#include <opaque_fragment>', `
            float ty = -vShadeL.y / (vSunLocal.y + 1e-5);
            vec3 hit = vShadeL + vSunLocal * ty;
            float rr = length(hit.xz);
            float inRing = smoothstep(${ring.inner.toFixed(3)}, ${(ring.inner + ring.soft).toFixed(3)}, rr)
              * (1.0 - smoothstep(${(ring.outer - ring.soft).toFixed(3)}, ${ring.outer.toFixed(3)}, rr));
            float gap = smoothstep(${(ring.gap * 0.35).toFixed(3)}, ${ring.gap.toFixed(3)}, abs(rr - ${ring.gapAt.toFixed(3)}));
            float blocked = inRing * gap * step(0.001, ty) * smoothstep(0.02, 0.14, abs(vSunLocal.y));
            outgoingLight *= 1.0 - ${ring.dark.toFixed(3)} * blocked;
            #include <opaque_fragment>`);
        }
        shader.fragmentShader = frag;
      };
      material.customProgramCacheKey = () => (ring ? `sunshade4-${ring.inner.toFixed(2)}-${ring.outer.toFixed(2)}` : 'sunshade4');
      material.needsUpdate = true;
    }
    if (earthMatRef) {
      earthMatRef.emissive = new THREE.Color(0xffd2a0);
      earthMatRef.emissiveMap = makeEarthNightMap();
      earthMatRef.emissiveIntensity = 1.15;
      bindSunShade(earthMatRef, null);
      new THREE.TextureLoader().load(BASE + 'textures/earth.jpg', (loaded) => {
        const image = loaded.image;
        if (!image || !earthMatRef) return;
        const w = 512;
        const h = 256;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(image, 0, 0, w, h);
        const src = ctx.getImageData(0, 0, w, h).data;
        const out = ctx.createImageData(w, h);
        const o = out.data;
        for (let y = 0; y < h; y++) {
          const lat = Math.abs(y / h - 0.5);
          for (let x = 0; x < w; x++) {
            const i = (y * w + x) * 4;
            const r = src[i];
            const g = src[i + 1];
            const b = src[i + 2];
            o[i] = o[i + 1] = o[i + 2] = 0;
            o[i + 3] = 255;
            const ocean = b > r + 12 && b > g + 8 && b > 70;
            const ice = r > 175 && g > 175 && b > 175;
            if (ocean || ice || lat > 0.42) continue;
            const hsh = Math.imul((x + 1) * 374761393 ^ (y + 3) * 668265263, 1274126177) >>> 0;
            if ((hsh % 900) > 16) continue;
            o[i] = 255;
            o[i + 1] = 150 + (hsh % 90);
            o[i + 2] = 70;
          }
        }
        ctx.putImageData(out, 0, 0);
        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.repeat.x = -1;
        tex.offset.x = 1;
        tex.needsUpdate = true;
        earthMatRef.emissiveMap = tex;
        earthMatRef.needsUpdate = true;
      });
    }
    {
      const sRad = saturn.userData.radius;
      bindSunShade(saturn.userData.mesh.material, {
        inner: sRad * 1.24,
        outer: sRad * 2.27,
        soft: sRad * 0.06,
        gapAt: sRad * 1.99,
        gap: sRad * 0.08,
        dark: 0.42,
      });
      saturn.userData.mesh.material.color.setHex(0xffffff);
      saturn.userData.mesh.material.emissive.setHex(0x000000);
      saturn.userData.mesh.material.emissiveMap = null;
      saturn.userData.mesh.material.emissiveIntensity = 0;
      jupiter.userData.mesh.material.color.setHex(0xffffff);
      uranus.userData.mesh.material.color.setHex(0xffffff);
      neptune.userData.mesh.material.color.setHex(0xffffff);
      bindRelief(mercury.userData.mesh.material, 0.95);
      bindRelief(venus.userData.mesh.material, 0.05);
      bindRelief(earth.userData.mesh.material, 0.42);
      bindRelief(mars.userData.mesh.material, 1.15);
      bindRelief(jupiter.userData.mesh.material, 0.05);
      bindRelief(saturn.userData.mesh.material, 0.05);
      bindRelief(uranus.userData.mesh.material, 0.04);
      bindRelief(neptune.userData.mesh.material, 0.04);
      function shadeRings(body, innerMul, outerMul, dark) {
        const rad = body.userData.radius;
        bindSunShade(body.userData.mesh.material, {
          inner: rad * innerMul,
          outer: rad * outerMul,
          soft: rad * 0.035,
          gapAt: rad * 40,
          gap: rad * 0.002,
          dark,
        });
      }
      shadeRings(jupiter, 1.72, 1.85, 0.22);
      shadeRings(uranus, 1.55, 2.02, 0.28);
      shadeRings(neptune, 1.7, 2.15, 0.26);
      bindSunShade(mercury.userData.mesh.material, null);
      bindSunShade(venus.userData.mesh.material, null);
      bindSunShade(mars.userData.mesh.material, null);
      saturn.traverse((obj) => {
        if (!obj.isMesh || !obj.geometry || obj.geometry.type !== 'RingGeometry' || !obj.material.map) return;
        const map = obj.material.map;
        obj.material = new THREE.ShaderMaterial({
          uniforms: { uMap: { value: map } },
          vertexShader: `
            varying vec2 vUv;
            varying vec3 vWorld;
            varying vec3 vNormalW;
            void main() {
              vUv = uv;
              vec4 wp = modelMatrix * vec4(position, 1.0);
              vWorld = wp.xyz;
              vNormalW = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0));
              gl_Position = projectionMatrix * viewMatrix * wp;
            }
          `,
          fragmentShader: `
            uniform sampler2D uMap;
            varying vec2 vUv;
            varying vec3 vWorld;
            varying vec3 vNormalW;
            void main() {
              vec4 tex = texture2D(uMap, vUv);
              if (tex.a < 0.03) discard;
              float ndl = abs(dot(normalize(vNormalW), normalize(-vWorld)));
              float rad = length(vUv - vec2(0.5));
              float bands = 0.78 + 0.22 * sin(rad * 160.0);
              float gap = smoothstep(0.018, 0.004, abs(rad - 0.43));
              float lit = 0.55 + 0.9 * smoothstep(0.0, 0.55, ndl);
              vec3 col = tex.rgb * lit * bands;
              gl_FragColor = vec4(col, tex.a * gap * 0.95);
            }
          `,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
        });
      });
      function paintFaintRing(body, color) {
        body.traverse((obj) => {
          if (!obj.isMesh || !obj.geometry || obj.geometry.type !== 'RingGeometry' || obj.material.map) return;
          const rad = body.userData.radius;
          obj.material = new THREE.ShaderMaterial({
            uniforms: {
              uColor: { value: new THREE.Color(color) },
              uRad: { value: rad },
            },
            vertexShader: `
              varying vec3 vLocal;
              varying vec3 vWorld;
              varying vec3 vCenter;
              void main() {
                vLocal = position;
                vec4 wp = modelMatrix * vec4(position, 1.0);
                vWorld = wp.xyz;
                vCenter = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
                gl_Position = projectionMatrix * viewMatrix * wp;
              }
            `,
            fragmentShader: `
              uniform vec3 uColor;
              uniform float uRad;
              varying vec3 vLocal;
              varying vec3 vWorld;
              varying vec3 vCenter;
              void main() {
                float r = length(vLocal.xy);
                float band = 0.45 + 0.55 * abs(sin(r * 18.0));
                vec3 toSun = -vWorld;
                float t = clamp(dot(vCenter - vWorld, toSun) / max(dot(toSun, toSun), 1e-4), 0.0, 1.0);
                float eclipse = smoothstep(uRad * 1.08, uRad * 0.72, length(vWorld + toSun * t - vCenter));
                float a = band * 0.42 * (1.0 - 0.75 * eclipse);
                if (a < 0.02) discard;
                gl_FragColor = vec4(uColor * (0.55 + 0.45 * (1.0 - eclipse)), a);
              }
            `,
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
          });
        });
      }
      paintFaintRing(jupiter, 0xc8b898);
      paintFaintRing(uranus, 0x9eb4c2);
      paintFaintRing(neptune, 0x7f93c4);
    }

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
      links: [{ url: 'https://www.spacex.com/humanspaceflight/mars', label: 'SpaceX: Mars' }],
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
      color: 0x8d8274, roughness: 0.86, metalness: 0.08,
      emissive: 0x1a1612, emissiveIntensity: 0.08,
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
      0x9a8d7c, 0x7d7268, 0x6a5e54, 0x8a7968, 0x5e554c, 0xb0a090,
      0x4e4740, 0x8d7b68, 0x6e6258, 0xa39484, 0x3f3a34, 0x7a6c5e,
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
      new THREE.PointsMaterial({
        map: softDot,
        color: 0x8a7d6c,
        size: 0.85,
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
        sizeAttenuation: true,
        blending: THREE.NormalBlending,
      })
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
    const pickSpheres = [];
    function addPickSphere(body, radius) {
      const pick = new THREE.Mesh(
        new THREE.SphereGeometry(radius, 8, 6),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, depthTest: false })
      );
      pick.frustumCulled = false;
      pick.userData.pickOnly = true;
      pick.userData.planetPick = true;
      body.add(pick);
      pickSpheres.push({ mesh: pick, body, radius });
    }
    addPickSphere(earth, Math.max(earth.userData.radius * 3.2, 8));
    addPickSphere(mars, Math.max(mars.userData.radius * 3.2, 7));
    namedBelt.forEach((rock) => addPickSphere(rock, 7));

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
          bumpMap: null,
          bumpScale: 0,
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
        orbit: spec.orbit || null,
        locked: !!spec.locked,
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
      links: [{ url: 'https://www.spacex.com/humanspaceflight/moon', label: 'SpaceX: Moon' }],
      size: eR * 0.272,
      radius: moonDist(eR, 60.3),
      speed: 0.85,
      tilt: 1.4,
      angle: 0.6,
      map: moonPhoto,
      segs: 32,
      locked: true,
      orbit: {
        frame: 'ecliptic', e: 0.0549, i_deg: 5.145,
        node_deg: 125.0445479, nodedot: -0.05295376,
        peri_deg: 318.3085, peridot: 0.16435732,
        M0_deg: 134.9633964, n_deg: 13.06499295,
      },
    });
    luna.userData.ephemerisMoon = true;
    addMoon(mars, {
      name: 'Phobos',
      blurb: 'Mars’ inner moon — a lumpy rock whipping around in ~7.6 hours.',
      more: 'So close it is slowly spiraling inward over millions of years.',
      link: { url: 'https://science.nasa.gov/mars/moons/', label: 'NASA: Mars moons' },
      size: 0.07,
      radius: moonDist(mR, 2.76),
      speed: 1.65,
      tilt: 0.6,
      angle: 1.2,
      lumpy: true,
      map: phobosTex,
      orbit: {
        frame: 'laplace', e: 0.0151, i_deg: 1.1,
        node_deg: 169.2, peri_deg: 216.3, M0_deg: 189.7, n_deg: 1128.844585,
        pole_ra: 317.7, pole_dec: 52.9,
      },
    });
    addMoon(mars, {
      name: 'Deimos',
      blurb: 'Mars’ outer moon — smaller, farther, and calmer than Phobos.',
      more: 'Takes about 30 hours per orbit and looks like a captured asteroid.',
      link: { url: 'https://science.nasa.gov/mars/moons/', label: 'NASA: Mars moons' },
      size: 0.042,
      radius: moonDist(mR, 6.92),
      speed: 0.72,
      tilt: 1.1,
      angle: 3.4,
      lumpy: true,
      map: deimosTex,
      orbit: {
        frame: 'laplace', e: 0.0002, i_deg: 1.8,
        node_deg: 54.3, peri_deg: 0, M0_deg: 205.0, n_deg: 285.161897,
        pole_ra: 316.6, pole_dec: 53.5,
      },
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
      segs: 36,
      locked: true,
      orbit: {
        frame: 'laplace', e: 0.0041, i_deg: 0.04,
        node_deg: 0, peri_deg: 49.1, M0_deg: 330.9, n_deg: 203.4889558,
        pole_ra: 268.1, pole_dec: 64.5,
      },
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
      segs: 36,
      locked: true,
      orbit: {
        frame: 'laplace', e: 0.0094, i_deg: 0.47,
        node_deg: 184.0, peri_deg: 45.0, M0_deg: 345.4, n_deg: 101.3747235,
        pole_ra: 268.1, pole_dec: 64.5,
      },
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
      map: ganymedeTex,
      segs: 32,
      locked: true,
      orbit: {
        frame: 'laplace', e: 0.0013, i_deg: 0.18,
        node_deg: 58.5, peri_deg: 198.3, M0_deg: 324.8, n_deg: 50.3176081,
        pole_ra: 268.2, pole_dec: 64.6,
      },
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
      map: callistoTex,
      segs: 32,
      locked: true,
      orbit: {
        frame: 'laplace', e: 0.0074, i_deg: 0.19,
        node_deg: 309.1, peri_deg: 43.8, M0_deg: 87.4, n_deg: 21.5710715,
        pole_ra: 268.7, pole_dec: 64.8,
      },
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
      map: enceladusTex,
      segs: 20,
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
    const titan = addMoon(saturn, {
      name: 'Titan',
      blurb: 'Only moon with a thick nitrogen atmosphere and methane lakes.',
      more: 'Cassini–Huygens revealed rivers, dunes, and Earth-like weather cycles.',
      link: { url: 'https://science.nasa.gov/saturn/moons/titan/', label: 'NASA: Titan' },
      size: planetR(0.404),
      radius: moonDist(sR, 20.3),
      speed: 0.42,
      angle: 1.4,
      tilt: 1.6,
      color: 0xffffff,
      map: titanTex,
      segs: 36,
      locked: true,
      orbit: { frame: 'equator', L0: 189.6, n: 22.5769756, i: 0.34, node: 10 },
    });
    titan.add(makePlanetLimb(planetR(0.404), 0xf0b56a, 0.72));
    bindRelief(luna.material, 0.22);
    moons.forEach((m) => {
      const name = m.userData.info && m.userData.info.name;
      if (name === 'Io') bindRelief(m.material, 0.2);
      if (name === 'Europa') bindRelief(m.material, 0.08);
      if (name === 'Enceladus') bindRelief(m.material, 0.06);
      if (name === 'Ganymede' || name === 'Callisto') bindRelief(m.material, 0.14);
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
      locked: true,
      orbit: { frame: 'equator', L0: 200, n: -61.2572637, i: 156.865, node: 180 },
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

    const pluto = makePlanet(planetR(0.186), plutoTex, auOrbit(39.48), kepler(39.48), {
      au: 39.48,
      roughness: 0.85, segs: 20, bump: plutoTex, bumpScale: 0.2,
      tilt: deg(122.5), spin: -0.12, inc: deg(17.16),
    });
    pluto.userData.info = {
      name: 'Pluto',
      blurb: 'Icy dwarf planet ~39.5 AU out with a heart-shaped Tombaugh Regio.',
      more: 'One year lasts ~248 Earth years; New Horizons flew by in 2015.',
      link: { url: 'https://science.nasa.gov/dwarf-planets/pluto/', label: 'NASA: Pluto' },
    };
    bindEphemeris(pluto, EL_PLUTO);
    pluto.scale.setScalar(0.55);
    addMoon(pluto, {
      name: 'Charon',
      blurb: 'Pluto’s companion — the two circle a shared point on a tilted path.',
      more: 'Almost a double dwarf-planet system rather than a classic moon.',
      link: { url: 'https://science.nasa.gov/dwarf-planets/pluto/', label: 'NASA: Pluto' },
      size: pluto.userData.radius * 0.26,
      radius: pluto.userData.radius * 2.2,
      speed: 0.9,
      angle: 0.3,
      color: 0xb0a498,
      segs: 12,
      orbit: { frame: 'ecliptic', L0: 28, n: 56.4, i: 96, node: 223 },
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

    const haumea = makePlanet(planetR(0.16), haumeaTex, auOrbit(43.13), kepler(43.13), {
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
    const makemake = makePlanet(planetR(0.12), makemakeTex, auOrbit(45.79), kepler(45.79), {
      au: 45.79,
      roughness: 0.7, segs: 16, tilt: deg(0), spin: 0.4, inc: deg(29.0),
    });
    makemake.userData.info = { name: 'Makemake', blurb: 'Dwarf planet · 45.8 AU · Reddish ice · Discovered 2005' };
    bindEphemeris(makemake, EL_MAKEMAKE);
    const eris = makePlanet(planetR(0.18), erisTex, auOrbit(67.86), kepler(67.86), {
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
    const quaoar = makePlanet(planetR(0.11), quaoarTex, auOrbit(43.7), kepler(43.7), {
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
    addMoon(quaoar, {
      name: 'Weywot',
      blurb: 'Quaoar’s moon · Named for the sky god’s son in Tongva myth',
      more: 'Tiny companion discovered 2007; helps weigh Quaoar.',
      link: { url: 'https://science.nasa.gov/solar-system/kuiper-belt/', label: 'NASA: Kuiper Belt' },
      size: 0.16, radius: moonDist(quaoar.userData.radius, 18), speed: 0.45, angle: 2.0, tilt: 0.9,
      color: 0xa89080, lumpy: true, segs: 8,
    });
    const gonggong = makePlanet(planetR(0.12), gonggongTex, auOrbit(67.5), kepler(67.5), {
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
    addMoon(gonggong, {
      name: 'Xiangliu',
      blurb: 'Gonggong’s moon · Named for the nine-headed serpent',
      more: 'Discovered 2010; helps pin down Gonggong’s mass.',
      link: { url: 'https://science.nasa.gov/solar-system/kuiper-belt/', label: 'NASA: Kuiper Belt' },
      size: 0.18, radius: moonDist(gonggong.userData.radius, 20), speed: 0.3, angle: 1.5, tilt: 1.2,
      color: 0x906050, lumpy: true, segs: 8,
    });
    // Sedna: true ~506 AU semi-major; compressed display ~85 AU so still findable
    const sedna = makePlanet(planetR(0.1), sednaTex, auOrbit(85), kepler(85), {
      au: 85,
      roughness: 0.82, segs: 14, tilt: deg(12), spin: 0.15, inc: deg(11.9),
    });
    sedna.userData.trueAu = 506;
    sedna.userData.info = {
      name: 'Sedna',
      blurb: 'Extreme TNO · trueAu ~506 (semi-major; perihelion ~76 AU) · Phase 2: real Kepler r via auOrbit · Deep red · Inner Oort candidate',
    };
    bindEphemeris(sedna, EL_SEDNA);
    clickablePlanets.push(pluto, haumea, makemake, eris, quaoar, gonggong, sedna);

    // ========== Phase SS-A: additional named TNOs / dwarf candidates ==========
    const orcus = makePlanet(planetR(0.105), orcusTex, auOrbit(39.4), kepler(39.4), {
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
    addMoon(orcus, {
      name: 'Vanth',
      blurb: 'Orcus’s large moon · Darker than Orcus · Named for Etruscan psychopomp',
      more: 'Unusually big companion — almost a binary dwarf system.',
      link: { url: 'https://science.nasa.gov/solar-system/kuiper-belt/', label: 'NASA: Kuiper Belt' },
      size: 0.2, radius: moonDist(orcus.userData.radius, 16), speed: 0.5, angle: 0.9, tilt: 0.8,
      color: 0x605850, lumpy: true, segs: 8,
    });

    const salacia = makePlanet(planetR(0.095), salaciaTex, auOrbit(42.2), kepler(42.2), {
      au: 42.2,
      roughness: 0.82, segs: 14, tilt: deg(6), spin: 0.22, inc: deg(23.9) * 0.3,
    });
    salacia.userData.info = {
      name: 'Salacia',
      blurb: 'Large TNO · ~42 AU · Darkish · Moon Actaea',
      more: 'Possible dwarf-planet candidate in the classical Kuiper belt.',
      link: { url: 'https://science.nasa.gov/solar-system/kuiper-belt/', label: 'NASA: Kuiper Belt' },
    };
    const varuna = makePlanet(planetR(0.09), varunaTex, auOrbit(43.0), kepler(43.0), {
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
    const ixion = makePlanet(planetR(0.085), ixionTex, auOrbit(39.6), kepler(39.6), {
      au: 39.6,
      roughness: 0.85, segs: 12, tilt: deg(8), spin: 0.2, inc: deg(19.6) * 0.35,
    });
    ixion.userData.info = {
      name: 'Ixion',
      blurb: 'Plutino · ~39.6 AU · Reddish · Named for the Greek king punished on a wheel',
      more: 'Resonant with Neptune; one of the brighter large TNOs.',
      link: { url: 'https://science.nasa.gov/solar-system/kuiper-belt/', label: 'NASA: Kuiper Belt' },
    };
    const ms4 = makePlanet(planetR(0.1), ms4Tex, auOrbit(42.2), kepler(42.2), {
      au: 42.2,
      roughness: 0.88, segs: 14, tilt: deg(5), spin: 0.18, inc: deg(17.5) * 0.3,
    });
    ms4.userData.info = {
      name: '2002 MS4',
      blurb: 'Large unnamed TNO · ~42 AU · One of the biggest without a formal name',
      more: 'Often called “MS4”; occultations refined its size (~700+ km).',
      link: { url: 'https://science.nasa.gov/solar-system/kuiper-belt/', label: 'NASA: Kuiper Belt' },
    };
    clickablePlanets.push(orcus, salacia, varuna, ixion, ms4);
    bindEphemeris(orcus, EL_ORCUS);
    bindEphemeris(salacia, EL_SALACIA);
    bindEphemeris(varuna, EL_VARUNA);
    bindEphemeris(ixion, EL_IXION);
    bindEphemeris(ms4, EL_MS4);

    // Chariklo — ringed centaur ~16 AU
    const chariklo = makePlanet(planetR(0.055), charikloTex, auOrbit(15.8), kepler(15.8), {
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
    const chiron = makePlanet(planetR(0.05), chironTex, auOrbit(13.7), kepler(13.7), {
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
    clickablePlanets.push(chariklo, chiron);
    bindEphemeris(chariklo, EL_CHARIKLO);
    bindEphemeris(chiron, EL_CHIRON);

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

    // Kuiper Belt — one sparse, faint point cloud beyond Neptune
    const KUIPER_N = 32;
    const kuiperPos = new Float32Array(KUIPER_N * 3);
    const kuiperGeo = new THREE.BufferGeometry();
    kuiperGeo.setAttribute('position', new THREE.BufferAttribute(kuiperPos, 3));
    const kuiperMesh = new THREE.Points(kuiperGeo, new THREE.PointsMaterial({
      map: softDot,
      color: 0x8ea6bc,
      size: 0.7,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      sizeAttenuation: true,
    }));
    kuiperMesh.frustumCulled = false;
    const kuiper = { mesh: kuiperMesh, data: [] };
    kuiperMesh.userData.info = {
      name: 'Kuiper Belt',
      blurb: 'A sparse, faint disk of icy grit beyond Neptune.',
      more: 'Pluto and Charon live in this band. Most of it is too small to see.',
      link: { url: 'https://science.nasa.gov/solar-system/kuiper-belt/', label: 'NASA: Kuiper Belt' },
    };
    scene.add(kuiperMesh);
    for (let i = 0; i < KUIPER_N; i++) {
      const au = 32 + Math.random() * 16;
      const angle = Math.random() * Math.PI * 2;
      const inc = (Math.random() - 0.5) * 0.16;
      const y = (Math.random() - 0.5) * 4;
      const radius = auOrbit(au);
      const i3 = i * 3;
      kuiperPos[i3] = Math.cos(angle) * radius;
      kuiperPos[i3 + 1] = Math.sin(angle) * radius * Math.sin(inc) + y;
      kuiperPos[i3 + 2] = Math.sin(angle) * radius;
      kuiper.data.push({ angle, au, radius, y, inc, spin: 0.008 + Math.random() * 0.02 });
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
        new THREE.PointsMaterial({ map: softDot, color, size, transparent: true, opacity: 0.28, depthWrite: false, sizeAttenuation: true })
      );
      pts.userData = { info, data };
      scene.add(pts);
      return pts;
    }
    const kuiperDust = null;
    const zodiDust = makeDustBand(160, 0.4, 1.2, 5.5, 0xb9a88e, 0.22, {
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
        map: softDot,
        color: 0xa8c4e8, size: 0.7, transparent: true, opacity: 0.16,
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
          map: softDot,
          color: spec.comaColor || 0xc8e8ff, size: 0.55, transparent: true,
          opacity: 0.55, depthWrite: false, sizeAttenuation: true,
        })
      );
      g.add(coma);
      let ionTail = null;
      let dustTail = null;
      if (spec.tails) {
        const makeTail = (color, n, spread, curve, opacity, size) => {
          const positions = new Float32Array(n * 3);
          for (let i = 0; i < n; i++) {
            const t = i / (n - 1);
            positions[i * 3] = (Math.sin(i * 2.7) - 0.5) * spread * t + curve * t * t;
            positions[i * 3 + 1] = (Math.cos(i * 1.9) - 0.5) * spread * t * 0.55;
            positions[i * 3 + 2] = 0.4 + t * 6.5;
          }
          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
          const pts = new THREE.Points(geo, new THREE.PointsMaterial({
            map: softDot,
            color,
            size,
            transparent: true,
            opacity,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            sizeAttenuation: true,
          }));
          pts.frustumCulled = false;
          pts.raycast = () => {};
          g.add(pts);
          return pts;
        };
        ionTail = makeTail(0x9ecfff, 12, 0.22, 0, 0.28, 0.42);
        dustTail = makeTail(0xf0d2a4, 14, 0.85, 1.4, 0.2, 0.5);
      }
      g.userData = {
        info: {
          name: spec.name,
          blurb: spec.blurb,
          more: spec.more,
          link: spec.link,
          links: spec.links,
        },
        coma,
        ionTail,
        dustTail,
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
      blurb: 'Famous periodic comet · ~75.3 yr · Icy nucleus, coma, ion tail and dust tail',
      a: 17.834, e: 0.96714, speed: 0.035, angle: 0.8, inc: deg(162.26) * 0.12,
      periArg: deg(111.33),
      color: 0xe7f6ff, comaColor: 0xc5e6ff, nucSize: 0.28, comaR: 2.2, comaN: 40, tails: true,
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
      blurb: 'Bright 2020 sungrazer · Icy nucleus, coma, ion tail and dust tail',
      a: 8.5, e: 0.999, speed: 0.055, angle: 2.4, inc: deg(128.9) * 0.1,
      periArg: deg(37.3),
      color: 0xfff4e0, comaColor: 0xffe0b0, nucSize: 0.24, comaR: 1.8, comaN: 36, tails: true,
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
          map: softDot,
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

    // Milky Way lives on the distant star shell (see the starfield above).

    function solarCellTex(cell, gap) {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 64;
      const ctx = c.getContext('2d');
      ctx.fillStyle = gap;
      ctx.fillRect(0, 0, 128, 64);
      ctx.fillStyle = cell;
      const cols = 10;
      const rows = 4;
      const pad = 2;
      const cw = (128 - pad * (cols + 1)) / cols;
      const ch = (64 - pad * (rows + 1)) / rows;
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          ctx.fillRect(pad + x * (cw + pad), pad + y * (ch + pad), cw, ch);
        }
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.needsUpdate = true;
      return tex;
    }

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
      solarGrid: new THREE.MeshStandardMaterial({
        map: solarCellTex('#2450c8', '#070d1c'),
        color: 0xffffff, metalness: 0.42, roughness: 0.3,
        emissive: 0x0c2048, emissiveIntensity: 0.28, side: THREE.DoubleSide,
      }),
      solarGold: new THREE.MeshStandardMaterial({
        map: solarCellTex('#c6a15a', '#2a2418'),
        color: 0xffffff, metalness: 0.5, roughness: 0.34,
        emissive: 0x3a2a10, emissiveIntensity: 0.12, side: THREE.DoubleSide,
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

    function liftCraftMat(mat, hex, intensity) {
      if (!mat || !mat.emissive) return;
      mat.emissive.setHex(hex);
      mat.emissiveIntensity = Math.min(intensity, 0.06);
    }
    liftCraftMat(craftMats.starBody, 0x9ec4ea, 0.62);
    liftCraftMat(craftMats.busGray, 0x8ea0b0, 0.4);
    liftCraftMat(craftMats.boomGray, 0x74808c, 0.34);
    liftCraftMat(craftMats.silver, 0xb7c2cc, 0.26);
    liftCraftMat(craftMats.silverDark, 0x7d8792, 0.32);
    liftCraftMat(craftMats.issWhite, 0xd0d8e0, 0.34);
    liftCraftMat(craftMats.issTruss, 0x9aa6b2, 0.36);
    liftCraftMat(craftMats.blackFoil, 0x2a3a4c, 0.4);

    const craftGlowTex = (() => {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      const g = c.getContext('2d');
      const rad = g.createRadialGradient(32, 32, 0, 32, 32, 31);
      rad.addColorStop(0, 'rgba(255,255,255,0.95)');
      rad.addColorStop(0.12, 'rgba(255,255,255,0.45)');
      rad.addColorStop(0.42, 'rgba(255,255,255,0.08)');
      rad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = rad;
      g.fillRect(0, 0, 64, 64);
      const tex = new THREE.CanvasTexture(c);
      tex.needsUpdate = true;
      return tex;
    })();
    function addCraftGlow(group, color, size) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: craftGlowTex,
        color,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        opacity: 0.55,
      }));
      sprite.scale.set(size, size, 1);
      sprite.raycast = () => {};
      sprite.renderOrder = 3;
      group.add(sprite);
      return sprite;
    }
    function addBrightEdge(group, color) {
      const mesh = group.children.find((ch) => ch.isMesh);
      if (!mesh) return;
      const edge = new THREE.LineSegments(
        new THREE.EdgesGeometry(mesh.geometry, 35),
        new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.42, toneMapped: false })
      );
      edge.position.copy(mesh.position);
      edge.quaternion.copy(mesh.quaternion);
      edge.scale.copy(mesh.scale);
      edge.raycast = () => {};
      group.add(edge);
    }

    function makeCraft(name, blurb, build, extra) {
      const g = new THREE.Group();
      build(g);
      addCraftGlow(g, 0xd7e6ff, 2.1);
      addBrightEdge(g, 0xe7f1ff);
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
      // Local frame after lookAt(sun): +Z = sunward. Cold optics sit on −Z.
      const gold = craftMats.goldMirror;
      const boom = craftMats.boomGray;
      const black = craftMats.baffleBlack;
      const busMat = craftMats.busGray;

      // —— 5-layer kite sunshield (tennis-court diamond, silver outer / kapton inner) ——
      const kite = new THREE.Shape();
      kite.moveTo(0, 1.55);
      kite.lineTo(2.55, 0);
      kite.lineTo(0, -1.55);
      kite.lineTo(-2.55, 0);
      kite.closePath();
      const kiteGeo = new THREE.ShapeGeometry(kite);
      for (let i = 0; i < 5; i++) {
        const t = i / 4;
        const layer = new THREE.Mesh(
          kiteGeo,
          i === 0 ? craftMats.kaptonSilver : craftMats.kapton
        );
        layer.scale.set(1 + t * 0.07, 1 + t * 0.05, 1);
        layer.position.set(0, -0.04 * i, 0.08 - i * 0.048);
        layer.rotation.x = Math.PI; // face sun (+Z)
        layer.rotation.z = 0.02 * (i - 2);
        g.add(layer);
      }
      // Momentum / trim flaps at the long tips
      for (const sx of [-1, 1]) {
        const flap = new THREE.Mesh(
          new THREE.PlaneGeometry(0.55, 0.28),
          craftMats.kaptonSilver
        );
        flap.position.set(sx * 2.7, 0, 0.06);
        flap.rotation.y = sx * 0.35;
        g.add(flap);
      }
      // Boom spines along the kite long axis
      const spine = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.045, 0.045), boom);
      spine.position.set(0, 0, 0.02);
      g.add(spine);
      const spine2 = new THREE.Mesh(new THREE.BoxGeometry(0.045, 3.05, 0.045), boom);
      spine2.position.set(0, 0, 0.02);
      g.add(spine2);

      // —— Spacecraft bus + solar array + HGA on the hot (+Z) side ——
      const bus = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.5, 0.62), busMat);
      bus.position.set(0, -0.15, 0.55);
      g.add(bus);
      const solar = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.04, 0.55), craftMats.solarBlue);
      solar.position.set(0, -0.55, 0.72);
      solar.rotation.x = 0.35;
      g.add(solar);
      const dish = new THREE.Mesh(
        new THREE.SphereGeometry(0.28, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
        craftMats.whiteDish
      );
      dish.rotation.x = Math.PI;
      dish.position.set(0.38, 0.12, 0.78);
      g.add(dish);

      // —— Deployable tower: shield → ISIM / primary (cold −Z) ——
      const tower = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 1.05), boom);
      tower.position.set(0, 0.08, -0.55);
      g.add(tower);

      // Aft optics / ISIM box behind the primary
      const isim = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.7, 0.42), black);
      isim.position.set(0, 0.06, -0.92);
      g.add(isim);

      // —— 18 gold hex segments (center empty). Faces look −Z (deep space). ——
      const segR = 0.195;
      const hexH = 0.05;
      const size = segR;
      const axial = [
        [1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1],
        [2, 0], [1, 1], [0, 2], [-1, 2], [-2, 2], [-2, 1],
        [-2, 0], [-1, -1], [0, -2], [1, -2], [2, -2], [2, -1]
      ];
      const hexGeo = new THREE.CylinderGeometry(segR * 0.93, segR * 0.93, hexH, 6);
      const mirrorG = new THREE.Group();
      axial.forEach(([q, r]) => {
        const x = size * (1.5 * q);
        const y = size * (Math.sqrt(3) / 2 * q + Math.sqrt(3) * r);
        const seg = new THREE.Mesh(hexGeo, gold);
        seg.rotation.x = Math.PI / 2; // caps face ±Z
        seg.rotation.z = Math.PI / 6;
        seg.position.set(x, y, 0);
        mirrorG.add(seg);
      });
      // Backplane / primary support
      const backplane = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.06, 12), black);
      backplane.rotation.x = Math.PI / 2;
      backplane.position.z = 0.04;
      mirrorG.add(backplane);
      mirrorG.position.set(0, 0.08, -1.18);
      g.add(mirrorG);

      // —— Secondary mirror on a tripod, further into the cold side ——
      const sec = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.05, 6), gold);
      sec.rotation.x = Math.PI / 2;
      sec.position.set(0, 0.08, -1.85);
      g.add(sec);
      const secRim = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.012, 6, 16), boom);
      secRim.position.copy(sec.position);
      g.add(secRim);
      // Three A-frame struts from primary rim → secondary
      [[0.85, 0.55], [-0.9, 0.4], [0.05, -0.95]].forEach(([sx, sy]) => {
        const from = new THREE.Vector3(sx, sy + 0.08, -1.18);
        const to = new THREE.Vector3(0, 0.08, -1.85);
        const mid = from.clone().add(to).multiplyScalar(0.5);
        const len = from.distanceTo(to);
        const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, len, 5), boom);
        strut.position.copy(mid);
        strut.lookAt(to);
        strut.rotateX(Math.PI / 2);
        g.add(strut);
      });

      g.scale.setScalar(1.55);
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
    const eRfleet = earth.userData.radius;

    function wingBox(w, d, mat) {
      return new THREE.Mesh(new THREE.BoxGeometry(w, 0.04, d), mat);
    }
    function makeStarlink() {
      const sat = new THREE.Group();
      const bus = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.08, 0.42), craftMats.starBody);
      sat.add(bus);
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.012, 0.36), craftMats.baffleBlack);
      visor.position.y = 0.05;
      sat.add(visor);
      const wing = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.035, 0.62), craftMats.solarGrid);
      wing.position.set(1.82, 0, 0);
      wing.rotation.z = -0.04;
      sat.add(wing);
      for (const x of [1.05, 1.9, 2.75]) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.05, 0.64), craftMats.silverDark);
        rib.position.set(x, 0.01, 0);
        sat.add(rib);
      }
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.06, 0.66), craftMats.silver);
      tip.position.set(3.24, 0, 0);
      sat.add(tip);
      const radiator = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.03, 0.5), craftMats.foilGold);
      radiator.position.set(-0.85, 0.02, 0);
      sat.add(radiator);
      const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, 0.16), craftMats.silverDark);
      hinge.position.x = 0.4;
      sat.add(hinge);
      const ion = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.12, 8), craftMats.silverDark);
      ion.rotation.z = Math.PI / 2;
      ion.position.set(-0.4, -0.02, 0);
      sat.add(ion);
      sat.userData.baseScale = 0.85;
      sat.scale.setScalar(0.85);
      return sat;
    }
    function makeGoes() {
      const sat = new THREE.Group();
      sat.add(new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.6, 0.68), craftMats.issWhite));
      const wing = wingBox(2.35, 0.7, craftMats.solarGrid);
      wing.position.set(1.65, 0.04, 0);
      sat.add(wing);
      const boom = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.08), craftMats.boomGray);
      boom.position.set(0.52, 0.04, 0);
      sat.add(boom);
      const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.08, 16), craftMats.silverDark);
      shade.rotation.x = Math.PI / 2;
      shade.position.set(0, 0, 0.4);
      sat.add(shade);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.19, 0.36, 12), craftMats.baffleBlack);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0, 0.6);
      sat.add(barrel);
      const mag = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.05, 6), craftMats.boomGray);
      mag.rotation.z = Math.PI / 2;
      mag.position.set(-0.82, 0.18, 0);
      sat.add(mag);
      sat.userData.baseScale = 0.5;
      sat.scale.setScalar(0.5);
      addCraftGlow(sat, 0xd6e8ff, 2.2);
      addBrightEdge(sat, 0xeaf3ff);
      return sat;
    }
    function makeComsat() {
      const sat = new THREE.Group();
      sat.add(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.46, 0.52), craftMats.silver));
      for (const side of [-1, 1]) {
        const wing = wingBox(1.65, 0.52, craftMats.solarGrid);
        wing.position.set(side * 1.2, 0, 0);
        sat.add(wing);
      }
      for (const x of [-0.16, 0.18]) {
        const dish = new THREE.Mesh(
          new THREE.SphereGeometry(0.15, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
          craftMats.whiteDish
        );
        dish.position.set(x, 0.16, 0.28);
        sat.add(dish);
      }
      const earthAnt = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.05, 12), craftMats.foilGold);
      earthAnt.rotation.x = Math.PI / 2;
      earthAnt.position.set(0, 0, 0.3);
      sat.add(earthAnt);
      sat.userData.baseScale = 0.48;
      sat.scale.setScalar(0.48);
      addCraftGlow(sat, 0xe7d7a8, 2.1);
      addBrightEdge(sat, 0xfff4d2);
      return sat;
    }
    function makeGps() {
      const sat = new THREE.Group();
      sat.add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.4, 0.6), craftMats.busGray));
      for (const side of [-1, 1]) {
        const wing = wingBox(1.5, 0.46, craftMats.solarGold);
        wing.position.set(side * 1.1, 0.04, 0);
        sat.add(wing);
      }
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 0.46), craftMats.foilGold);
      panel.position.set(0, -0.24, 0);
      sat.add(panel);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.32, 8), craftMats.silver);
      mast.position.set(0.14, 0.26, 0.16);
      sat.add(mast);
      sat.userData.baseScale = 0.42;
      sat.scale.setScalar(0.58);
      addCraftGlow(sat, 0xffe2a8, 2.0);
      addBrightEdge(sat, 0xfff1cc);
      return sat;
    }
    function makeTess() {
      const sat = new THREE.Group();
      sat.add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.44, 0.68), craftMats.busGray));
      const shade = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.05, 0.66), craftMats.foilGold);
      shade.position.set(0, 0.28, 0);
      sat.add(shade);
      for (let c = 0; c < 4; c++) {
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 0.4, 10), craftMats.baffleBlack);
        barrel.position.set(c % 2 ? 0.15 : -0.15, 0.55, c < 2 ? 0.13 : -0.13);
        sat.add(barrel);
      }
      for (const side of [-1, 1]) {
        const wing = wingBox(1.3, 0.4, craftMats.solarGrid);
        wing.position.set(side * 1.0, 0, -0.04);
        sat.add(wing);
      }
      sat.userData.baseScale = 0.5;
      sat.scale.setScalar(0.7);
      addCraftGlow(sat, 0xd5e4ff, 1.9);
      addBrightEdge(sat, 0xeaf2ff);
      return sat;
    }

    const goes = makeGoes();
    goes.userData.mode = 'geo';
    goes.userData.angle = 0.45;
    goes.userData.radius = eRfleet * 2.15;
    goes.userData.speed = 0.02;
    goes.userData.inc = 0;
    goes.userData.node = 0;
    goes.userData.info = {
      name: 'GOES-East',
      blurb: 'NOAA weather satellite, parked on the equator and facing Earth.',
      more: 'Real birds sit near 36,000 km. This one holds longitude so it reads as parked, not as another LEO craft.',
      link: { url: 'https://www.nesdis.noaa.gov/our-satellites/currently-flying/goes-r-series', label: 'NOAA: GOES' },
    };
    const comsat = makeComsat();
    comsat.userData.mode = 'geo';
    comsat.userData.angle = 2.55;
    comsat.userData.radius = eRfleet * 2.28;
    comsat.userData.speed = 0.02;
    comsat.userData.inc = 0.02;
    comsat.userData.node = 0;
    comsat.userData.info = {
      name: 'Intelsat',
      blurb: 'Geostationary TV and data relay. Dishes stay pointed at Earth.',
      more: 'Commercial bent-pipe coverage — not a SpaceX craft.',
    };
    const gps = makeGps();
    gps.userData.mode = 'shell';
    gps.userData.angle = 1.15;
    gps.userData.radius = eRfleet * 1.72;
    gps.userData.speed = 0.07;
    gps.userData.inc = 55 * Math.PI / 180;
    gps.userData.node = 2.1;
    gps.userData.info = {
      name: 'GPS',
      blurb: 'Navigation bird on a 55° medium orbit, between the station and the GEO ring.',
      more: 'Part of the global timing network. It is not geostationary.',
      link: { url: 'https://www.gps.gov/systems/gps/', label: 'GPS.gov' },
    };
    const tess = makeTess();
    tess.userData.mode = 'ellipse';
    tess.userData.angle = 0.7;
    tess.userData.radius = eRfleet * 2.5;
    tess.userData.speed = 0.045;
    tess.userData.inc = 37 * Math.PI / 180;
    tess.userData.node = 0.85;
    tess.userData.ecc = 0.55;
    tess.userData.semi = eRfleet * 2.55;
    tess.userData.info = {
      name: 'TESS',
      blurb: 'NASA exoplanet hunter on a long ellipse, four cameras aimed outward.',
      more: 'Surveys nearby stars for transits. It does not hover over one spot on Earth.',
      link: { url: 'https://science.nasa.gov/mission/tess/', label: 'NASA: TESS' },
    };
    for (const sat of [goes, comsat, gps, tess]) {
      sat.userData.nearIn = 36;
      sat.userData.nearOut = 240;
      scene.add(sat);
      geoSats.push(sat);
    }

    const crafts = [hubble, jwst, voyager, voyager2, newHorizons, psycheCraft];

    // ========== ISS — fast inclined LEO ==========
    function makeIss() {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.07, 0.07), craftMats.issTruss));
      const keel = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.045, 0.045), craftMats.silverDark);
      keel.position.y = -0.08;
      g.add(keel);
      const mods = [
        [0.2, 0.85, -1.7],
        [0.28, 1.2, -0.55],
        [0.32, 1.45, 0.75],
        [0.18, 0.65, 1.75],
      ];
      for (const [rad, len, z] of mods) {
        const mod = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, len, 20), craftMats.issWhite);
        mod.rotation.x = Math.PI / 2;
        mod.position.z = z;
        g.add(mod);
      }
      const node = new THREE.Mesh(new THREE.SphereGeometry(0.3, 18, 14), craftMats.silver);
      node.position.z = 0.1;
      g.add(node);
      const cupola = new THREE.Mesh(
        new THREE.SphereGeometry(0.13, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2),
        craftMats.silverDark
      );
      cupola.position.set(0, -0.34, 0.1);
      g.add(cupola);
      for (const side of [-1, 1]) {
        const boom = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.04, 0.04), craftMats.issTruss);
        boom.position.x = side * 3.15;
        g.add(boom);
        for (const slot of [-1.05, -0.35, 0.35, 1.05]) {
          const blanket = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.02, 0.58), craftMats.solarGold);
          blanket.position.set(side * 4.55, 0, slot);
          g.add(blanket);
        }
        const rad = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.016, 0.38), craftMats.issWhite);
        rad.position.set(side * 1.15, -0.16, 0);
        g.add(rad);
      }
      const cargo = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.72, 16), craftMats.issWhite);
      cargo.rotation.x = Math.PI / 2;
      cargo.position.z = 2.35;
      g.add(cargo);
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.3, 16), craftMats.silverDark);
      nose.rotation.x = -Math.PI / 2;
      nose.position.z = 2.82;
      g.add(nose);
      g.userData.baseScale = 0.7;
      g.scale.setScalar(0.7);
      return g;
    }
    const station = makeIss();
    station.userData.mode = 'shell';
    station.userData.angle = 0.85;
    station.userData.radius = eRfleet + 1.02;
    station.userData.speed = 0.34;
    station.userData.inc = 51.6 * Math.PI / 180;
    station.userData.node = 0.25;
    station.userData.along = 'z';
    station.userData.nearIn = 36;
    station.userData.nearOut = 240;
    station.userData.info = {
      name: 'ISS',
      blurb: 'The station on a fast 51.6° loop, just above Earth.',
      more: 'Solar wings, modules, and a docked cargo craft. Positions are representative, not a live tracking feed.',
      link: { url: 'https://www.nasa.gov/international-space-station/', label: 'NASA: ISS' },
      links: [{ url: 'https://www.spacex.com/', label: 'SpaceX' }],
    };
    scene.add(station);

    function makeTiangong() {
      const g = new THREE.Group();
      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 2.35, 10), craftMats.issWhite);
      core.rotation.x = Math.PI / 2;
      g.add(core);
      const node = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), craftMats.silver);
      g.add(node);
      const labA = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 1.05, 8), craftMats.silver);
      labA.rotation.z = Math.PI / 2;
      labA.position.set(0.85, 0, 0.05);
      g.add(labA);
      const labB = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.9, 8), craftMats.silverDark);
      labB.rotation.z = Math.PI / 2;
      labB.position.set(-0.72, 0, -0.04);
      g.add(labB);
      for (const side of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.028, 0.4), craftMats.solarBlue);
        wing.position.set(0.1, side * 0.78, 0.28);
        g.add(wing);
      }
      g.userData.baseScale = 0.36;
      g.scale.setScalar(0.36);
      addCraftGlow(g, 0xf2f6ff, 3.1);
      return g;
    }
    const tiangong = makeTiangong();
    tiangong.userData.mode = 'shell';
    tiangong.userData.angle = 2.4;
    tiangong.userData.radius = eRfleet + 0.86;
    tiangong.userData.speed = 0.38;
    tiangong.userData.inc = 42 * Math.PI / 180;
    tiangong.userData.node = 1.35;
    tiangong.userData.along = 'z';
    tiangong.userData.nearIn = 36;
    tiangong.userData.nearOut = 240;
    tiangong.userData.info = {
      name: 'Tiangong',
      blurb: 'China’s station in low Earth orbit — core module, two labs, and a pair of wings.',
      more: 'Shown only when you zoom in on Earth. Position is representative, not a live track.',
      link: { url: 'https://www.cnsa.gov.cn/', label: 'CNSA' },
    };
    scene.add(tiangong);

    const satellites = [];
    const starlinkLinks = [
      { url: 'https://www.starlink.com/', label: 'Starlink' },
      { url: 'https://www.spacex.com/', label: 'SpaceX' },
    ];
    const STARLINK_N = 24;
    const linkPos = new Float32Array(STARLINK_N * 3);
    const linkGeo = new THREE.BufferGeometry();
    linkGeo.setAttribute('position', new THREE.BufferAttribute(linkPos, 3));
    const starShell = new THREE.Points(linkGeo, new THREE.PointsMaterial({
      map: softDot,
      color: 0xcff8ee,
      size: 1.55,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      sizeAttenuation: true,
    }));
    starShell.frustumCulled = false;
    starShell.visible = false;
    starShell.userData.info = {
      name: 'Starlink',
      blurb: 'SpaceX satellites in low Earth orbit, just outside the station.',
      more: 'The bright craft are a few Starlinks. The teal dots are the rest of the shell. Not a live tracking feed.',
      links: starlinkLinks,
    };
    const linkData = [];
    for (let i = 0; i < STARLINK_N; i++) {
      linkData.push({
        angle: (i / STARLINK_N) * Math.PI * 2,
        radius: eRfleet + 1.85 + (i % 3) * 0.12,
        inc: (i % 2 ? 53 : 43) * Math.PI / 180,
        node: (i % 4) * 0.72,
        speed: 0.2 + (i % 3) * 0.02,
      });
    }
    scene.add(starShell);
    for (let i = 0; i < 8; i++) {
      const sat = makeStarlink();
      sat.userData.mode = 'shell';
      sat.userData.angle = (i / 8) * Math.PI * 2;
      sat.userData.radius = eRfleet + 1.42 + (i % 2) * 0.22;
      sat.userData.speed = 0.26 + (i % 4) * 0.02;
      sat.userData.inc = (i % 2 ? 53 : 43) * Math.PI / 180;
      sat.userData.node = (i % 4) * 0.8;
      sat.userData.nearIn = 36;
      sat.userData.nearOut = 240;
      sat.userData.baseScale = 0.85;
      sat.scale.setScalar(0.85);
      sat.userData.info = {
        name: 'Starlink',
        blurb: 'SpaceX satellite in low Earth orbit, just outside the station.',
        more: 'One of a small set placed around Earth. The teal dots are the rest of the shell. Not a live track.',
        links: starlinkLinks,
      };
      scene.add(sat);
      satellites.push(sat);
    }

    const holdersBeaconInfo = {
      name: 'Holders Beacon',
      blurb: 'Tracks community holders (see Mars colony in HUD)',
    };
    let perseveranceMarker = null;
    const marsColony = [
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
        g.scale.setScalar(0.2);
        g.visible = false;
        g.userData.info = {
          name: 'Perseverance',
          blurb: 'NASA Mars 2020 rover in Jezero Crater — collecting samples for return.',
          more: 'Carries Ingenuity’s airfield legacy and a suite of geology instruments.',
          link: { url: 'https://science.nasa.gov/mission/mars-2020-perseverance/', label: 'NASA: Perseverance' },
        };
        host.add(g);
        perseveranceMarker = g;
        return g;
      })(),
    ];

    let curiosityMarker = null;
    let mro = null;
    let maven = null;
    try {
      function makeRoverMarker(latDeg, lonDeg, color, info) {
        const host = mars.userData.tiltG || mars;
        const r = (mars.userData.radius || 4.6) + 0.12;
        const lat = latDeg * Math.PI / 180;
        const lon = lonDeg * Math.PI / 180;
        const nx = Math.cos(lat) * Math.cos(lon);
        const ny = Math.sin(lat);
        const nz = Math.cos(lat) * Math.sin(lon);
        const g = new THREE.Group();
        g.position.set(r * nx, r * ny, r * nz);
        g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(nx, ny, nz).normalize());
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.36), craftMats.roverBody);
        body.position.y = 0.08;
        g.add(body);
        const mast = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.05), craftMats.silverDark);
        mast.position.set(0.04, 0.18, -0.06);
        g.add(mast);
        g.scale.setScalar(0.2);
        g.visible = false;
        g.userData.info = info;
        host.add(g);
        return g;
      }
      curiosityMarker = makeRoverMarker(-5.4, 137.8, 0xffcc66, {
        name: 'Curiosity',
        blurb: 'NASA rover in Gale Crater, still studying the ancient lakebed.',
        more: 'A tiny surface marker. It only shows when you zoom in on Mars.',
        link: { url: 'https://science.nasa.gov/mission/msl-curiosity/', label: 'NASA: Curiosity' },
      });
      marsColony.push(curiosityMarker);

      function makeMarsOrbiter(kind) {
        const g = new THREE.Group();
        g.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.22, 0.36), craftMats.busGray));
        const wingMat = kind === 'mro' ? craftMats.solarBlue : craftMats.solarGold;
        const span = kind === 'mro' ? 1.35 : 0.95;
        for (const side of [-1, 1]) {
          const wing = new THREE.Mesh(new THREE.BoxGeometry(span, 0.025, 0.32), wingMat);
          wing.position.x = side * (span * 0.55 + 0.2);
          g.add(wing);
        }
        if (kind === 'mro') {
          const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.03, 8), craftMats.whiteDish);
          dish.rotation.x = Math.PI / 2;
          dish.position.y = 0.16;
          g.add(dish);
        } else {
          const boom = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 0.7), craftMats.boomGray);
          boom.position.set(0, 0.04, 0.48);
          g.add(boom);
        }
        g.userData.baseScale = 0.16;
        g.scale.setScalar(0.16);
        g.visible = false;
        return g;
      }
      mro = makeMarsOrbiter('mro');
      mro.userData.mode = 'shell';
      mro.userData.angle = 0.6;
      mro.userData.radius = mR + 1.05;
      mro.userData.speed = 0.62;
      mro.userData.inc = 93 * Math.PI / 180;
      mro.userData.node = 0.4;
      mro.userData.nearIn = 18;
      mro.userData.nearOut = 48;
      mro.userData.info = {
        name: 'MRO',
        blurb: 'Mars Reconnaissance Orbiter — low polar pass over the rovers.',
        more: 'Only visible when you zoom in on Mars.',
        link: { url: 'https://science.nasa.gov/mission/mars-reconnaissance-orbiter/', label: 'NASA: MRO' },
      };
      maven = makeMarsOrbiter('maven');
      maven.userData.mode = 'shell';
      maven.userData.angle = 2.2;
      maven.userData.radius = mR + 2.4;
      maven.userData.speed = 0.28;
      maven.userData.inc = 75 * Math.PI / 180;
      maven.userData.node = 1.7;
      maven.userData.nearIn = 18;
      maven.userData.nearOut = 48;
      maven.userData.info = {
        name: 'MAVEN',
        blurb: 'Mars atmosphere orbiter on a higher, tilted loop.',
        more: 'Only visible when you zoom in on Mars.',
        link: { url: 'https://science.nasa.gov/mission/maven/', label: 'NASA: MAVEN' },
      };
      scene.add(mro);
      scene.add(maven);
    } catch (err) {
      console.warn('mars craft skipped', err);
    }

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
      sprite.visible = false;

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
        entry.sprite.visible = false;
        if (entry.mesh.material) {
          entry.mesh.material.dashSize = Math.max(6, r * 0.018);
          entry.mesh.material.gapSize = Math.max(4, r * 0.012);
          entry.mesh.material.opacity = 0.42;
        }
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
      'Crypto.com': { color: 0x103F68, label: 'CRO', svg: `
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
      Birdeye: { color: 0x14F195, label: 'BIRD', svg: `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 32"><rect width="64" height="32" rx="4" fill="#14F195"/><text x="32" y="21" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="10" fill="#04140c">BIRD</text></svg>` },
      Uniswap:{ color: 0xFF007A, label: 'UNI', svg: `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 32"><rect width="64" height="32" rx="4" fill="#FF007A"/><text x="32" y="21" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="12" fill="#fff">UNI</text></svg>` },
      manual:{ color: 0x6B7280, label: 'MAN', svg: `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 32"><rect width="64" height="32" rx="4" fill="#6B7280"/><text x="32" y="21" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="11" fill="#fff">MAN</text></svg>` },
    };

    function brandFor(source) {
      if (!source) return EXCHANGE_BRANDS.manual;
      const s = String(source);
      if (EXCHANGE_BRANDS[s]) return EXCHANGE_BRANDS[s];
      if (EXCHANGE_BRANDS['DEX-' + s]) return EXCHANGE_BRANDS['DEX-' + s];
      if (s.startsWith('DEX')) return EXCHANGE_BRANDS.DEX;
      for (const k of Object.keys(EXCHANGE_BRANDS)) {
        if (k.startsWith('DEX')) continue;
        if (s.toLowerCase().includes(k.toLowerCase())) return EXCHANGE_BRANDS[k];
      }
      return EXCHANGE_BRANDS.DEX;
    }

    function isDexSource(source) {
      const s = String(source || '');
      return s === 'DEX' || s === 'Birdeye' || s.startsWith('DEX-') || s.startsWith('Uniswap') || s.startsWith('Uni');
    }

    function makeLogoTexture(brand) {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 64;
      const ctx = c.getContext('2d', { alpha: true });
      const hex = '#' + (brand.color >>> 0).toString(16).padStart(6, '0');
      ctx.clearRect(0, 0, 128, 64);
      ctx.fillStyle = hex;
      if (typeof ctx.roundRect === 'function') {
        ctx.beginPath();
        ctx.roundRect(4, 8, 120, 48, 8);
        ctx.fill();
      } else {
        ctx.fillRect(4, 8, 120, 48);
      }
      ctx.fillStyle = '#fff';
      ctx.font = '700 20px ui-sans-serif, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(brand.label || 'DEX').slice(0, 5), 64, 33);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.generateMipmaps = false;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.needsUpdate = true;
      return tex;
    }


    function makeHeatTiles() {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 128;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#14161a';
      ctx.fillRect(0, 0, 64, 128);
      ctx.strokeStyle = '#3c414a';
      ctx.lineWidth = 1;
      for (let row = 0; row < 16; row++) {
        const ox = (row % 2) * 6;
        for (let col = 0; col < 5; col++) {
          ctx.strokeRect(2 + col * 12 + ox, 3 + row * 8, 10, 6);
        }
      }
      const tex = new THREE.CanvasTexture(c);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      return tex;
    }

    function makeSteelPanels() {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 512;
      const g = c.getContext('2d');
      g.fillStyle = '#d5d8de';
      g.fillRect(0, 0, 128, 512);
      g.strokeStyle = 'rgba(28, 32, 40, 0.45)';
      g.lineWidth = 1;
      for (let y = 8; y < 512; y += 16) {
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(128, y);
        g.stroke();
      }
      for (let x = 8; x < 128; x += 16) {
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x, 512);
        g.stroke();
      }
      g.fillStyle = 'rgba(18, 20, 26, 0.16)';
      for (let i = 0; i < 48; i++) g.fillRect((i * 29) % 112, (i * 47) % 496, 13, 12);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = 4;
      return tex;
    }
    const steelPanels = makeSteelPanels();
    const shipSkin = new THREE.MeshStandardMaterial({
      map: steelPanels, color: 0xffffff, metalness: 0.7, roughness: 0.42,
    });
    const shipSteel = new THREE.MeshStandardMaterial({
      color: 0xc5c8ce, metalness: 0.86, roughness: 0.32,
    });
    const shipShade = new THREE.MeshStandardMaterial({
      color: 0x8d939b, metalness: 0.72, roughness: 0.4,
    });
    const shipTile = new THREE.MeshStandardMaterial({
      color: 0x1a1c20, metalness: 0.2, roughness: 0.7, map: makeHeatTiles(),
      side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    });
    const raptorMat = new THREE.MeshStandardMaterial({ color: 0x2c2e33, metalness: 0.78, roughness: 0.32 });
    const geoBooster = new THREE.CylinderGeometry(0.5, 0.54, 6.5, 32);
    const geoSkirt = new THREE.CylinderGeometry(0.56, 0.62, 0.5, 32);
    const geoRing = new THREE.CylinderGeometry(0.58, 0.54, 0.22, 24);
    const geoShip = new THREE.CylinderGeometry(0.44, 0.48, 3.35, 32);
    const geoNose = new THREE.SphereGeometry(0.44, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2);
    const geoShield = new THREE.CylinderGeometry(0.49, 0.49, 3.35, 20, 1, true, 0, Math.PI);
    const geoNoseShield = new THREE.SphereGeometry(0.46, 16, 10, 0, Math.PI, 0, Math.PI / 2);
    const geoAftFlap = new THREE.BoxGeometry(0.7, 1.22, 0.055);
    const geoFwdFlap = new THREE.BoxGeometry(0.5, 0.92, 0.048);
    const geoBell = new THREE.CylinderGeometry(0.02, 0.09, 0.28, 10);
    const geoFinPost = new THREE.BoxGeometry(0.04, 0.62, 0.03);
    const geoFinRail = new THREE.BoxGeometry(0.04, 0.03, 0.42);
    const geoSeamB = new THREE.TorusGeometry(0.53, 0.01, 4, 22);
    const geoSeamS = new THREE.TorusGeometry(0.47, 0.009, 4, 18);

    function createRocket(source, returning, burning) {
      const brand = brandFor(source);
      const side = burning ? 0xff6a12 : returning ? 0xf87171 : 0x4ade80;
      const group = new THREE.Group();
      const hullPts = [
        new THREE.Vector2(0.68, 0),
        new THREE.Vector2(0.56, 0.28),
        new THREE.Vector2(0.5, 0.75),
        new THREE.Vector2(0.5, 6.65),
        new THREE.Vector2(0.6, 7.02),
        new THREE.Vector2(0.43, 7.42),
        new THREE.Vector2(0.43, 10.3),
        new THREE.Vector2(0.28, 11.15),
        new THREE.Vector2(0.1, 11.78),
        new THREE.Vector2(0.0, 12.1),
      ];
      const hull = new THREE.Mesh(new THREE.LatheGeometry(hullPts, 40), shipSkin);
      group.add(hull);
      for (const y of [1.8, 3.55, 5.4]) {
        const seam = new THREE.Mesh(geoSeamB, shipShade);
        seam.rotation.x = Math.PI / 2;
        seam.position.y = y;
        group.add(seam);
      }
      const race = new THREE.Mesh(new THREE.BoxGeometry(0.04, 5.5, 0.05), shipShade);
      race.position.set(0.08, 3.6, -0.56);
      group.add(race);

      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        const fin = new THREE.Group();
        const postL = new THREE.Mesh(geoFinPost, shipSteel);
        postL.position.z = -0.19;
        fin.add(postL);
        const postR = new THREE.Mesh(geoFinPost, shipSteel);
        postR.position.z = 0.19;
        fin.add(postR);
        const railT = new THREE.Mesh(geoFinRail, shipSteel);
        railT.position.y = 0.29;
        fin.add(railT);
        const railB = new THREE.Mesh(geoFinRail, shipSteel);
        railB.position.y = -0.29;
        fin.add(railB);
        for (const dy of [-0.14, 0, 0.14]) {
          const bar = new THREE.Mesh(geoFinRail, raptorMat);
          bar.position.y = dy;
          bar.scale.set(0.7, 0.7, 0.86);
          fin.add(bar);
        }
        fin.position.set(Math.cos(a) * 1.15, 6.55, Math.sin(a) * 1.15);
        fin.rotation.y = a;
        group.add(fin);
      }

      const ring = new THREE.Mesh(geoRing, raptorMat);
      ring.position.y = 7.12;
      group.add(ring);

      const shield = new THREE.Mesh(geoShield, shipTile);
      shield.position.y = 9.0;
      group.add(shield);
      const seamS = new THREE.Mesh(geoSeamS, shipShade);
      seamS.rotation.x = Math.PI / 2;
      seamS.position.y = 8.55;
      group.add(seamS);

      const noseShield = new THREE.Mesh(geoNoseShield, shipTile);
      noseShield.scale.y = 2.55;
      noseShield.position.y = 10.67;
      group.add(noseShield);
      const win = new THREE.Mesh(
        new THREE.CircleGeometry(0.05, 12),
        new THREE.MeshBasicMaterial({ color: 0x101218 })
      );
      win.position.set(0, 11.2, -0.24);
      win.rotation.y = Math.PI;
      group.add(win);

      function addFlap(geo, y, angle) {
        const hinge = new THREE.Group();
        hinge.position.set(Math.cos(angle) * 0.5, y, Math.sin(angle) * 0.5);
        hinge.rotation.y = angle;
        const swing = new THREE.Group();
        swing.rotation.z = -0.36;
        const plate = new THREE.Mesh(geo, shipSteel);
        plate.position.x = geo.parameters.width * 0.5;
        swing.add(plate);
        const belly = new THREE.Mesh(geo, shipTile);
        belly.position.set(geo.parameters.width * 0.5, 0, 0.04);
        belly.scale.set(0.84, 0.88, 0.35);
        swing.add(belly);
        hinge.add(swing);
        group.add(hinge);
      }
      addFlap(geoAftFlap, 7.85, 0);
      addFlap(geoAftFlap, 7.85, Math.PI);
      addFlap(geoFwdFlap, 10.25, Math.PI / 2);
      addFlap(geoFwdFlap, 10.25, -Math.PI / 2);

      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.58, 0.16, 20), raptorMat);
      plate.position.y = 0.16;
      group.add(plate);
      const addBell = (x, z) => {
        const bell = new THREE.Mesh(geoBell, raptorMat);
        bell.position.set(x, -0.02, z);
        group.add(bell);
      };
      addBell(0, 0);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        addBell(Math.cos(a) * 0.16, Math.sin(a) * 0.16);
      }
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + 0.18;
        addBell(Math.cos(a) * 0.34, Math.sin(a) * 0.34);
      }

      const legs = [];
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        const leg = new THREE.Group();
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.15, 0.06), shipShade);
        strut.position.set(0.28, 0.55, 0);
        strut.rotation.z = 0.55;
        leg.add(strut);
        const foot = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.045, 0.12), raptorMat);
        foot.position.set(0.55, 0.04, 0);
        leg.add(foot);
        leg.position.set(Math.cos(a) * 0.5, 0.08, Math.sin(a) * 0.5);
        leg.rotation.y = a;
        leg.visible = false;
        group.add(leg);
        legs.push(leg);
      }

      const logoMat = new THREE.MeshBasicMaterial({ map: makeLogoTexture(brand), transparent: true });
      const logo = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.38), logoMat);
      logo.position.set(0, 3.6, 0.58);
      group.add(logo);
      const logo2 = logo.clone();
      logo2.position.z = -0.58;
      logo2.rotation.y = Math.PI;
      group.add(logo2);

      const accent = new THREE.Mesh(
        new THREE.TorusGeometry(0.52, 0.022, 6, 20),
        new THREE.MeshBasicMaterial({ color: side, toneMapped: false })
      );
      accent.rotation.x = Math.PI / 2;
      accent.position.y = 0.02;
      group.add(accent);

      const exhaust = new THREE.Mesh(
        new THREE.ConeGeometry(0.62, 7.2, 20),
        new THREE.MeshBasicMaterial({
          color: 0xff9a3c, transparent: true, opacity: 0.55,
          depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
        })
      );
      exhaust.position.y = -3.7;
      exhaust.rotation.x = Math.PI;
      exhaust.visible = false;
      group.add(exhaust);
      const exhaustOuter = new THREE.Mesh(
        new THREE.ConeGeometry(1.25, 10.5, 24, 1, true),
        new THREE.MeshBasicMaterial({
          color: burning ? 0xff3a00 : 0xff5a18,
          transparent: true,
          opacity: 0.22,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          toneMapped: false,
          side: THREE.DoubleSide,
        })
      );
      exhaustOuter.position.y = -6.4;
      exhaustOuter.rotation.x = Math.PI;
      exhaustOuter.visible = false;
      group.add(exhaustOuter);
      const exhaustCore = new THREE.Mesh(
        new THREE.ConeGeometry(0.16, 1.7, 12),
        new THREE.MeshBasicMaterial({
          color: 0xfff6e8,
          transparent: true, opacity: 0.95,
          depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
        })
      );
      exhaustCore.position.y = -0.95;
      exhaustCore.rotation.x = Math.PI;
      exhaustCore.visible = false;
      group.add(exhaustCore);
      const particles = new ExhaustParticles(LOW_Q ? 16 : 24, side);
      group.add(particles.points);
      let burnGlow = null;
      if (burning) {
        const c = document.createElement('canvas');
        c.width = 128;
        c.height = 128;
        const g = c.getContext('2d');
        const rad = g.createRadialGradient(64, 64, 4, 64, 64, 62);
        rad.addColorStop(0, 'rgba(255,248,220,0.95)');
        rad.addColorStop(0.28, 'rgba(255,150,30,0.8)');
        rad.addColorStop(0.62, 'rgba(255,50,0,0.35)');
        rad.addColorStop(1, 'rgba(80,0,0,0)');
        g.fillStyle = rad;
        g.fillRect(0, 0, 128, 128);
        const tex = new THREE.CanvasTexture(c);
        burnGlow = new THREE.Sprite(new THREE.SpriteMaterial({
          map: tex, transparent: true, depthWrite: false,
          blending: THREE.AdditiveBlending, opacity: 0,
        }));
        burnGlow.scale.set(2.8, 2.8, 1);
        burnGlow.position.y = 5.2;
        burnGlow.visible = false;
        burnGlow.raycast = () => {};
        group.add(burnGlow);
      }
      group.userData = { exhaust, exhaustOuter, exhaustCore, particles, legs, side, burnGlow };
      return group;
    }

    class ExhaustParticles {
      constructor(count = 42, color = 0xff6622) {
        this.count = count;
        this.positions = new Float32Array(count * 3);
        this.velocities = new Float32Array(count * 3);
        this.lives = new Float32Array(count);
        this.geo = new THREE.BufferGeometry();
        this.geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
        this.mat = new THREE.PointsMaterial({
          color, size: 0.5, transparent: true, opacity: 0.95,
          depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, toneMapped: false,
        });
        this.points = new THREE.Points(this.geo, this.mat);
        this.points.visible = false;
        this.active = false;
      }
      // Positions are LOCAL to the rocket (parent transform handles world position)
      resetParticle(i) {
        const i3 = i * 3;
        this.positions[i3]     = (Math.random() - 0.5) * 0.72;
        this.positions[i3 + 1] = -1.7 - Math.random() * 0.8;
        this.positions[i3 + 2] = (Math.random() - 0.5) * 0.72;
        this.velocities[i3]     = (Math.random() - 0.5) * 1.4;
        this.velocities[i3 + 1] = -5.2 - Math.random() * 5.5;
        this.velocities[i3 + 2] = (Math.random() - 0.5) * 1.8;
        this.lives[i] = 0.42 + Math.random() * 0.7;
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
    function hideInfoCard() {
      if (!infoEl) return;
      clearTimeout(infoEl._hide);
      infoEl._hide = null;
      infoEl._openName = '';
      infoEl.style.display = 'none';
    }
    function showInfoCard(html, name, ms) {
      if (!infoEl) return;
      infoEl.innerHTML = `<button type="button" class="info-x" aria-label="Close">×</button>${html}`;
      infoEl.style.display = 'block';
      infoEl._openName = name || '';
      clearTimeout(infoEl._hide);
      infoEl._hide = setTimeout(hideInfoCard, ms || 8000);
    }
    const launchesEl = document.getElementById('launches');
    const returnsEl = document.getElementById('returns');
    const liveCountEl = document.getElementById('livecount');
    const modeEl = document.getElementById('mode');
    const tradesEl = document.getElementById('trades');
    const bannerEl = document.getElementById('banner');
    const flashEl = document.getElementById('flash');
    const muteBtn = document.getElementById('muteBtn');
    if (bannerEl) bannerEl.style.display = 'none';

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

    const alertBtn = document.getElementById('alertBtn');
    let whaleAlertsOn = false;
    try {
      whaleAlertsOn = localStorage.getItem('dogelon_whale_alert') === '1'
        && (typeof Notification === 'undefined' || Notification.permission === 'granted');
    } catch (e) {}
    function readNotifyPrefs() {
      const off = { whale: false, launch: false, video: false };
      try {
        const saved = localStorage.getItem('dogelon_notify_prefs');
        if (saved) {
          const raw = JSON.parse(saved);
          return { whale: !!raw.whale, launch: !!raw.launch, video: !!raw.video };
        }
        const master = localStorage.getItem('dogelon_whale_alert') === '1';
        return { whale: master, launch: master, video: master };
      } catch (e) {
        return off;
      }
    }
    function syncAlertBtn() {
      if (!alertBtn) return;
      const blocked = typeof Notification !== 'undefined' && Notification.permission === 'denied';
      const prefs = readNotifyPrefs();
      const any = whaleAlertsOn && (prefs.whale || prefs.launch || prefs.video);
      alertBtn.classList.toggle('on', any);
      alertBtn.textContent = any ? 'Alerts on' : 'Alerts';
      alertBtn.title = any
        ? 'Choose whale, launch, and video alerts. Tap to change.'
        : (blocked
          ? 'Notifications are blocked in this browser. Allow them in site settings, then tap Alerts.'
          : 'Choose whale, launch, and video alerts');
    }
    function urlBase64ToUint8Array(base64String) {
      const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
      const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
      const raw = atob(base64);
      const out = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
      return out;
    }
    function alertNote(msg) {
      const el = document.getElementById('banner');
      if (!el) return;
      el.className = 'buy';
      el.textContent = msg;
      el.style.display = 'block';
      clearTimeout(el._hide);
      el._hide = setTimeout(() => { el.style.display = 'none'; }, 6500);
    }
    async function enableRemoteAlerts(prefs) {
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) return false;
      const reg = await navigator.serviceWorker.register('/sw.js');
      const res = await fetch('/api/push');
      if (!res.ok) return false;
      const data = await res.json();
      if (!data.key) return false;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(data.key),
      });
      const saved = await fetch('/api/push', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...sub.toJSON(), prefs: prefs || readNotifyPrefs() }),
      });
      return saved.ok;
    }
    async function disableRemoteAlerts() {
      if (!('serviceWorker' in navigator)) return;
      const reg = await navigator.serviceWorker.getRegistration('/sw.js');
      const sub = await reg?.pushManager?.getSubscription();
      if (!sub) return;
      try {
        await fetch('/api/push', {
          method: 'DELETE',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        });
      } catch (e) {}
      try { await sub.unsubscribe(); } catch (e) {}
    }
    let whalePushOk = false;
    syncAlertBtn();
    if (whaleAlertsOn) {
      enableRemoteAlerts().then((ok) => {
        whalePushOk = !!ok;
        syncAlertBtn();
      }).catch(() => {});
    }
    window.mcSyncAlerts = async (prefs) => {
      const any = !!(prefs && (prefs.whale || prefs.launch || prefs.video));
      try {
        localStorage.setItem('dogelon_notify_prefs', JSON.stringify(prefs));
        localStorage.setItem('dogelon_whale_alert', any ? '1' : '0');
      } catch (err) {}
      whaleAlertsOn = any && (typeof Notification === 'undefined' || Notification.permission === 'granted');
      if (!any) {
        whalePushOk = false;
        disableRemoteAlerts();
      } else {
        try { whalePushOk = await enableRemoteAlerts(prefs); } catch (err) { whalePushOk = false; }
      }
      syncAlertBtn();
    };
    alertBtn?.addEventListener('click', (e) => {
      e.preventDefault();
    });

    const tourBtn = document.getElementById('tourBtn');
    // Touch controls for flying the tour ship.
    let salvageStickPtr = null, salvageSteerTouch = 0, salvageThrottleTouch = 0, salvagePitchTouch = 0, salvageHoldBoost = false;
    let guidedTour = null;
    let tourControlsPrev = null;
    let tourShip = null;
    let tourEngine = null;
    let tourSprite = null;
    let tourMarker = null;
    let tourYaw = 0;
    let tourPitch = 0;
    let tourBank = 0;
    let tourSpeed = 12;
    let tourCamSave = null;
    let tourCockpitUntil = 0;
    let tourPhoto = false;
    let tourBoostToggle = false;
    let tourNavLock = null;
    let tourSlip = new THREE.Vector3();
    const _tGrav = new THREE.Vector3();
    const _tWorld = new THREE.Vector3();
    const _tFwd = new THREE.Vector3();
    const _tRight = new THREE.Vector3();
    const _tUp = new THREE.Vector3(0, 1, 0);
    const _tShipUp = new THREE.Vector3();
    const _tCamUp = new THREE.Vector3();
    const _tCam = new THREE.Vector3();
    const _tLook = new THREE.Vector3();
    const _tTo = new THREE.Vector3();

    function easeInOutCubic(t) {
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    }
    function smootherstep(t) {
      t = Math.max(0, Math.min(1, t));
      return t * t * t * (t * (t * 6 - 15) + 10);
    }
    function chromaMagentaTex(img) {
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, c.width, c.height);
      const px = data.data;
      for (let i = 0; i < px.length; i += 4) {
        const r = px[i], g = px[i + 1], b = px[i + 2];
        const mag = Math.min(r, b) - g;
        if (r > 185 && b > 185 && g < 75 && mag > 90) {
          px[i + 3] = 0;
        } else if (r > 160 && b > 160 && g < 110 && mag > 45) {
          const t = Math.max(0, Math.min(1, (mag - 45) / 90));
          px[i + 3] = Math.round(px[i + 3] * (1 - t));
        }
      }
      ctx.putImageData(data, 0, 0);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      return tex;
    }
    function attachTourEngineGlow(root) {
      const g = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({
        color: 0x7ee7ff, transparent: true, opacity: 0.88, toneMapped: false, depthWrite: false,
      });
      const pts = [[0, 0.18, -2.90], [-0.20, -0.12, -2.90], [0.20, -0.12, -2.90]];
      for (const p of pts) {
        const s = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), mat);
        s.position.set(p[0], p[1], p[2]);
        g.add(s);
      }
      root.add(g);
      return g;
    }
    function tryLoadTourGltf(ship) {
      const loader = new GLTFLoader();
      loader.load(
        BASE + 'tour-ship.glb?v=13',
        (gltf) => {
          try {
            if (!ship || ship !== tourShip) return;
            const model = gltf.scene;
            model.traverse((ch) => {
              if (ch.isMesh) {
                ch.castShadow = false;
                ch.receiveShadow = false;
                const mat = ch.material;
                if (mat) {
                  mat.envMapIntensity = 0.35;
                  if (mat.metalness != null) {
                    mat.metalness = Math.min(mat.metalness, 0.32);
                    mat.roughness = Math.max(mat.roughness || 0.4, 0.46);
                    mat.emissive = new THREE.Color(0x6a7382);
                    mat.emissiveIntensity = 0.55;
                  }
                  mat.needsUpdate = true;
                }
              }
            });
            const stale = ship.children.slice();
            stale.forEach((ch) => ship.remove(ch));
            ship.add(model);
            const fill = new THREE.PointLight(0xfff1dd, 3.4, 22, 1.6);
            fill.position.set(0.4, 1.35, -4.2);
            ship.add(fill);
            const rim = new THREE.PointLight(0xff8a3a, 1.4, 14, 2);
            rim.position.set(-0.2, 0.8, 1.6);
            ship.add(rim);
            tourEngine = attachTourEngineGlow(ship);
            ship.userData.engine = tourEngine;
            tourSprite = null;
            try { globalThis.__tourGltf = 'ok'; } catch (e) {}
          } catch (err) {
            try { globalThis.__tourGltf = String(err && err.message || err); } catch (e) {}
            tryLoadTourSprite(ship);
          }
        },
        undefined,
        (err) => {
          try { globalThis.__tourGltf = 'loadfail ' + String(err && err.message || err); } catch (e) {}
          tryLoadTourSprite(ship);
        },
      );
    }
    function tryLoadTourSprite(ship) {
      const urls = [BASE + 'tour-ship.png', BASE + 'sprites/tour-ship.png'];
      const next = (i) => {
        if (i >= urls.length) return;
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          try {
            if (!ship || ship !== tourShip) return;
            const tex = chromaMagentaTex(img);
            tex.anisotropy = 8;
            const mat = new THREE.MeshBasicMaterial({
              map: tex,
              transparent: true,
              depthTest: true,
              depthWrite: true,
              toneMapped: false,
              side: THREE.DoubleSide,
            });
            const spr = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
            spr.scale.set(5.6, 5.6, 1);
            spr.position.set(0, 0.08, 0);
            spr.renderOrder = 4;
            ship.add(spr);
            tourSprite = spr;
            try { globalThis.__tourGltf = 'sprite'; } catch (e) {}
          } catch (err) {
            next(i + 1);
          }
        };
        img.onerror = () => next(i + 1);
        img.src = urls[i] + '?v=8';
      };
      next(0);
    }
    function makeTourShipMesh() {
      const g = new THREE.Group();
      const basic = (color) => new THREE.MeshBasicMaterial({ color, toneMapped: false });

      const hullTex = (() => {
        const w = 2048, h = 1024;
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        const rg = ctx.createLinearGradient(0, 0, w, 0);
        rg.addColorStop(0, '#c8cfd6');
        rg.addColorStop(0.18, '#eef2f6');
        rg.addColorStop(0.5, '#b4bcc6');
        rg.addColorStop(0.82, '#e8eef3');
        rg.addColorStop(1, '#c8cfd6');
        ctx.fillStyle = rg;
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = 'rgba(70,80,90,0.22)';
        ctx.lineWidth = 1;
        for (let x = 0; x < w; x += 36) {
          ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
        }
        for (let y = 0; y < h; y += 32) {
          ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
        }
        ctx.fillStyle = '#ff6b24';
        ctx.fillRect(0, 10, w, 14);
        ctx.fillRect(0, h - 24, w, 14);
        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 8;
        tex.wrapS = THREE.RepeatWrapping;
        tex.needsUpdate = true;
        return tex;
      })();
      const hull = new THREE.MeshBasicMaterial({ map: hullTex, toneMapped: false });
      const soot = basic(0x16181d);
      const flapM = basic(0x242830);
      const tile = basic(0x12141a);
      const bellM = basic(0x5e5850);
      const steel = basic(0xd0d6de);
      const windowM = basic(0x0a0c10);

      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.62, 3.2, 32, 1, false), hull);
      body.rotation.x = Math.PI / 2;
      g.add(body);

      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.22, 24), steel);
      nose.rotation.x = Math.PI / 2;
      nose.position.z = -2.16;
      g.add(nose);
      const noseBlend = new THREE.Mesh(new THREE.SphereGeometry(0.5, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), steel);
      noseBlend.rotation.x = -Math.PI / 2;
      noseBlend.position.z = -1.58;
      g.add(noseBlend);

      for (let i = 0; i < 4; i++) {
        const w = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.045, 0.22), windowM);
        w.position.set((i - 1.5) * 0.2, 0.48, -1.15);
        g.add(w);
      }

      const belly = new THREE.Mesh(
        new THREE.CylinderGeometry(0.52, 0.635, 2.7, 32, 1, true, Math.PI * 0.58, Math.PI * 0.84),
        tile,
      );
      belly.rotation.x = Math.PI / 2;
      g.add(belly);

      const plug = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.48, 0.18, 24), soot);
      plug.rotation.x = Math.PI / 2;
      plug.position.z = 1.66;
      g.add(plug);

      const fwdFlap = (side) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.03, 0.28), flapM);
        m.position.set(side * 0.58, 0.1, -1.22);
        m.rotation.z = side * 0.22;
        g.add(m);
      };
      fwdFlap(-1);
      fwdFlap(1);
      const aftFlap = (side) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.035, 0.4), flapM);
        m.position.set(side * 0.7, -0.18, 1.05);
        m.rotation.z = side * 0.12;
        g.add(m);
      };
      aftFlap(-1);
      aftFlap(1);

      const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.7, 0.28, 28), tile);
      skirt.rotation.x = Math.PI / 2;
      skirt.position.z = 1.72;
      g.add(skirt);

      const bellPts = [[0, 0.2, 2.04], [-0.26, -0.15, 2.04], [0.26, -0.15, 2.04]];
      const glow = new THREE.Group();
      const throatM = new THREE.MeshBasicMaterial({
        color: 0xff9a4a, toneMapped: false, transparent: true, opacity: 0.85,
      });
      const jetM = new THREE.MeshBasicMaterial({
        color: 0x7ad7ff, toneMapped: false, transparent: true, opacity: 0.55,
        depthWrite: false, side: THREE.DoubleSide,
      });
      for (const p of bellPts) {
        const throat = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.18, 12), soot);
        throat.rotation.x = Math.PI / 2;
        throat.position.set(p[0], p[1], p[2] - 0.18);
        g.add(throat);
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.1, 0.4, 16, 1, true), bellM);
        b.rotation.x = Math.PI / 2;
        b.position.set(p[0], p[1], p[2]);
        g.add(b);
        const hot = new THREE.Mesh(new THREE.CircleGeometry(0.09, 12), throatM);
        hot.position.set(p[0], p[1], p[2] + 0.2);
        hot.userData.role = 'core';
        glow.add(hot);
        const jet = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, 1.1, 8, 1, true), jetM);
        jet.rotation.x = Math.PI / 2;
        jet.position.set(p[0], p[1], p[2] + 0.78);
        jet.userData.role = 'jet';
        jet.userData.mouthZ = p[2] + 0.22;
        jet.userData.baseH = 1.1;
        glow.add(jet);
      }
      g.add(glow);
      g.userData.engine = glow;

      const markCanvas = document.createElement('canvas');
      markCanvas.width = 1024;
      markCanvas.height = 256;
      {
        const ctx = markCanvas.getContext('2d');
        ctx.clearRect(0, 0, 1024, 256);
        ctx.font = '900 150px Arial Black, Impact, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#1a0800';
        ctx.lineWidth = 26;
        ctx.strokeText('DOGELON', 512, 128);
        ctx.fillStyle = '#ff6b24';
        ctx.fillText('DOGELON', 512, 128);
      }
      const markTex = new THREE.CanvasTexture(markCanvas);
      markTex.colorSpace = THREE.SRGBColorSpace;
      markTex.anisotropy = 8;
      const markMat = new THREE.MeshBasicMaterial({
        map: markTex, transparent: true, toneMapped: false, side: THREE.DoubleSide, depthWrite: false,
      });
      const mark = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.55), markMat);
      mark.position.set(0, 0.64, 0.05);
      mark.rotation.x = -Math.PI / 2;
      mark.rotation.z = -Math.PI / 2;
      mark.renderOrder = 6;
      g.add(mark);

      try { globalThis.__tourGltf = 'ok'; } catch (e) {}
      return g;
    }
    function makeTourMarker() {
      const g = new THREE.Group();
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(5.2, 0.14, 8, 36),
        new THREE.MeshBasicMaterial({ color: 0xff8a3a, transparent: true, opacity: 0.88, toneMapped: false })
      );
      ring.rotation.x = Math.PI / 2;
      const core = new THREE.Mesh(
        new THREE.SphereGeometry(0.7, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0xffc070, transparent: true, opacity: 0.5, toneMapped: false })
      );
      g.add(ring);
      g.add(core);
      g.userData.ring = ring;
      scene.add(g);
      return g;
    }
    function setTourPlayingClass(on) {
      try {
        const el = document.querySelector('.mission-shell');
        if (el) el.classList.toggle('tour-flying', !!on);
      } catch (e) {}
      try {
        const touch = document.getElementById('salvageTouch');
        if (touch) {
          const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
          const show = !!(on && coarse);
          touch.hidden = !show;
          if (show) touch.removeAttribute('hidden');
          else touch.setAttribute('hidden', '');
        }
      } catch (e) {}
    }
    function disposeTourShip() {
      if (tourShip) {
        try { scene.remove(tourShip); } catch (e) {}
        tourShip = null;
        tourEngine = null;
        tourSprite = null;
      }
      if (tourMarker) {
        try { scene.remove(tourMarker); } catch (e) {}
        tourMarker = null;
      }
      setTourPlayingClass(false);
    }
    function restoreTourCamera() {
      if (!tourCamSave) return;
      try {
        camera.position.copy(tourCamSave.pos);
        controls.target.copy(tourCamSave.target);
        if (tourCamSave.fov && camera.fov !== tourCamSave.fov) {
          camera.fov = tourCamSave.fov;
          camera.updateProjectionMatrix();
        }
        camera.up.set(0, 1, 0);
        controls.update();
      } catch (e) {}
      tourCamSave = null;
    }
    function setTourShipVisible(on) {
      if (tourShip) tourShip.visible = !!on;
      if (tourMarker) tourMarker.visible = !!(on && guidedTour);
    }
    function tourFrame() {
      const w = viewW() || 1;
      const h = Math.max(1, viewH() || 1);
      const aspect = camera.aspect > 0.2 ? camera.aspect : w / h;
      const wideWeb = w >= 900 && aspect >= 1.2;
      const pull = wideWeb ? Math.min(1.75, 1.25 + (aspect - 1.25) * 0.4) : 1;
      return {
        back: 30 * pull,
        up: 11 * pull,
        side: 3.4,
        look: 42 * pull,
        fov: wideWeb ? 68 : 60,
        boostFov: wideWeb ? 74 : 66,
      };
    }
    function applyTourChaseCam(dt, snap) {
      if (!tourShip) return;
      const fr = tourFrame();
      _tCam.copy(tourShip.position)
        .addScaledVector(_tFwd, -fr.back)
        .addScaledVector(_tUp, fr.up)
        .addScaledVector(_tRight, fr.side + tourBank * 1.4);
      _tLook.copy(tourShip.position).addScaledVector(_tFwd, fr.look).addScaledVector(_tUp, 1.2);
      if (snap || !(dt > 0)) {
        camera.position.copy(_tCam);
        controls.target.copy(_tLook);
      } else {
        const k = 1 - Math.exp(-dt * 4.2);
        camera.position.lerp(_tCam, k);
        controls.target.lerp(_tLook, k);
      }
      camera.up.set(0, 1, 0);
      camera.lookAt(_tLook);
    }
    function applyTourEngineCam(dt, snap) {
      if (!tourShip) return;
      tourShip.updateMatrixWorld(true);
      _tCam.set(1.05, 2.45, 8.2).applyMatrix4(tourShip.matrixWorld);
      _tLook.set(0, 0.2, 2.0).applyMatrix4(tourShip.matrixWorld);
      if (snap || !(dt > 0)) {
        camera.position.copy(_tCam);
        controls.target.copy(_tLook);
      } else {
        const k = 1 - Math.exp(-dt * 14);
        camera.position.lerp(_tCam, k);
        controls.target.lerp(_tLook, k);
      }
      camera.up.set(0, 1, 0);
      camera.lookAt(_tLook);
    }
    function spawnTourPilot() {
      disposeTourShip();
      tourCamSave = {
        pos: camera.position.clone(),
        target: controls.target.clone(),
        fov: camera.fov,
      };
      tourShip = makeTourShipMesh();
      tourShip.scale.setScalar(1.85);
      tourEngine = tourShip.userData.engine;
      const home = earth.position.clone();
      _tFwd.copy(home).sub(sunGroup.position);
      if (_tFwd.lengthSq() < 1e-6) _tFwd.set(0, 0.15, 1);
      _tFwd.normalize();
      const earthR = (earth.userData && earth.userData.radius) || 5;
      const startDist = Math.max(48, earthR * 10);
      tourShip.position.copy(home).addScaledVector(_tFwd, startDist);
      tourShip.position.y += 16;
      tourYaw = Math.atan2(_tFwd.x, _tFwd.z);
      tourPitch = 0;
      tourBank = 0;
      tourSpeed = 0;
      tourBoostToggle = false;
      tourSlip.set(0, 0, 0);
      clearTourNavLock();
      scene.add(tourShip);
      tourMarker = makeTourMarker();
      tourMarker.visible = false;
      const cp = Math.cos(tourPitch);
      _tFwd.set(-Math.sin(tourYaw) * cp, Math.sin(tourPitch), -Math.cos(tourYaw) * cp).normalize();
      _tRight.crossVectors(_tFwd, _tUp).normalize();
      tourShip.rotation.order = 'YXZ';
      tourShip.rotation.set(tourPitch, tourYaw, 0);
      applyTourChaseCam(0, true);
      const startFov = tourFrame().fov;
      if (camera.fov !== startFov) {
        camera.fov = startFov;
        camera.updateProjectionMatrix();
      }
      setTourPlayingClass(true);
      try {
        window.__controlsTest = {
          getYaw: () => tourYaw,
          getSpeed: () => tourSpeed,
          getBank: () => tourBank,
          getPitch: () => tourPitch,
          getY: () => (tourShip ? tourShip.position.y : 0),
          localCam: () => {
            if (!tourShip) return null;
            const v = camera.position.clone();
            tourShip.worldToLocal(v);
            return { x: +v.x.toFixed(2), y: +v.y.toFixed(2), z: +v.z.toFixed(2) };
          },
          photo: () => !!tourPhoto,
          cockpit: () => performance.now() < tourCockpitUntil,
          engineCam: () => !!(typeof gameKeys !== 'undefined' && gameKeys.KeyV),
          setKeys: (codes) => {
            gameKeys = Object.create(null);
            (codes || []).forEach((c) => { gameKeys[c] = true; });
          },
          toggleBoost: () => { tourBoostToggle = !tourBoostToggle; return tourBoostToggle; },
          boosting: () => !!(tourBoostToggle || gameKeys.Space || gameKeys.ShiftLeft || gameKeys.ShiftRight),
        };
      } catch (e) {}
    }
    function tourStopName(stop) {
      if (stop && stop.info && stop.info.name) return stop.info.name;
      return 'next stop';
    }
    function skipTourStop() {
      if (!guidedTour || guidedTour.phase === 'free') return;
      clearTourNavLock();
      guidedTour.idx += 1;
      if (guidedTour.idx >= guidedTour.stops.length) {
        guidedTour.phase = 'free';
        if (tourMarker) tourMarker.visible = false;
        return;
      }
      guidedTour.phase = 'fly';
    }
    function tourSpeedCaps() {
      let hop = 48;
      try {
        if (earth && mars) hop = earth.position.distanceTo(mars.position);
      } catch (e) {}
      hop = Math.max(36, hop);
      const cruise = Math.max(22, Math.min(88, hop / 7.5));
      return { cruise, boost: cruise * 1.85 };
    }
    function setTourNavLock(obj, name) {
      if (!obj) return;
      tourNavLock = { obj, name: name || 'Target' };
    }
    function clearTourNavLock() {
      tourNavLock = null;
    }
    function tourAimPoint() {
      if (tourNavLock && tourNavLock.obj) {
        try {
          tourNavLock.obj.getWorldPosition(_tWorld);
          return { target: _tWorld.clone(), name: tourNavLock.name };
        } catch (e) {}
      }
      return null;
    }
    function applyTourGravity(dt) {
      if (!tourShip) return;
      _tGrav.set(0, 0, 0);
      const bodies = [sunGroup, mercury, venus, earth, mars, jupiter, saturn, uranus, neptune];
      const p = tourShip.position;
      for (const b of bodies) {
        if (!b) continue;
        b.getWorldPosition(_tWorld);
        const dx = _tWorld.x - p.x;
        const dy = _tWorld.y - p.y;
        const dz = _tWorld.z - p.z;
        const r2 = dx * dx + dy * dy + dz * dz;
        if (r2 < 16) continue;
        const r = Math.sqrt(r2);
        const rad = b === sunGroup ? SUN_R : (b.userData && b.userData.radius) || 6;
        if (r < rad + 3) continue;
        const gm = b === sunGroup ? 160 : Math.max(6, rad * rad * 0.28);
        let a = gm / r2;
        if (a > 11) a = 11;
        _tGrav.x += dx * a / r;
        _tGrav.y += dy * a / r;
        _tGrav.z += dz * a / r;
      }
      tourSlip.addScaledVector(_tGrav, dt);
      tourSlip.multiplyScalar(Math.exp(-dt * 0.55));
      if (tourSlip.lengthSq() > 400) tourSlip.setLength(20);
      tourShip.position.addScaledVector(tourSlip, dt);
    }
    function tourArriveR(stop) {
      return Math.max(16, (stop && stop.dist) ? stop.dist * 0.62 : 22);
    }
    function cancelGuidedTour() {
      if (guidedTour && guidedTour._banner) {
        try {
          if (bannerEl) { bannerEl.style.display = 'none'; bannerEl.textContent = ''; }
        } catch (e) {}
      }
      if (tourControlsPrev != null) {
        try {
          controls.enabled = tourControlsPrev;
          controls.enableRotate = true;
          controls.enablePan = true;
          controls.enableZoom = true;
        } catch (e) {}
        tourControlsPrev = null;
      }
      guidedTour = null;
      tourPhoto = false;
      tourCockpitUntil = 0;
      tourBoostToggle = false;
      clearTourNavLock();
      try { const c = document.getElementById('tourCompass'); if (c) c.hidden = true; } catch (e) {}
      try { document.querySelector('.mission-shell')?.classList.remove('tour-photo'); } catch (e) {}
      disposeTourShip();
      restoreTourCamera();
    }
    function showTourCaption() {
      /* compass only — no overlay essays */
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
        const away = p.lengthSq() > 1 ? p.clone().normalize() : new THREE.Vector3(0, 0, 1);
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
        const away = p.lengthSq() > 1 ? p.clone().normalize() : new THREE.Vector3(0, 0, 1);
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
        return;
      }
      cancelMarsFly(true);
      tourControlsPrev = controls.enabled;
      try {
        controls.enabled = false;
        controls.enableRotate = false;
        controls.enablePan = false;
        controls.enableZoom = false;
      } catch (e) {}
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
          dwellMs: 3800,
        },
        {
          kind: 'body',
          body: station,
          dist: 12,
          y: 5,
          info: {
            name: 'ISS fly-by',
            blurb: 'Low Earth orbit station — solar wings and modules.',
            more: 'Hold R to climb past, F to dive under. Q faces the next ring.',
            link: { url: 'https://www.nasa.gov/international-space-station/', label: 'NASA: ISS' },
          },
          lerpMs: 1600,
          dwellMs: 3400,
        },
        {
          kind: 'body',
          body: starShell,
          dist: 9,
          y: 4,
          info: {
            name: 'Starlink train',
            blurb: 'SpaceX broadband birds in LEO — a train of flat-sats.',
            more: 'Fly along the shell; Q to the Moon.',
            link: { url: 'https://www.starlink.com/', label: 'Starlink' },
          },
          lerpMs: 1500,
          dwellMs: 3200,
        },
        {
          kind: 'moon',
          info: {
            name: 'Moon',
            blurb: 'Close pass by Luna — 384,400 km from Earth.',
            link: { url: 'https://science.nasa.gov/moon/', label: 'NASA: Moon' },
      links: [{ url: 'https://www.spacex.com/humanspaceflight/moon', label: 'SpaceX: Moon' }],
          },
          lerpMs: 1800,
          dwellMs: 3400,
        },
        {
          kind: 'body',
          body: jwst,
          dist: 14,
          y: 6,
          info: {
            name: 'JWST fly-by',
            blurb: 'James Webb — gold hex mirrors at Sun–Earth L2.',
            more: 'Infrared observatory. Next ring is Mars.',
            link: { url: 'https://science.nasa.gov/mission/webb/', label: 'NASA: Webb' },
          },
          lerpMs: 1800,
          dwellMs: 3600,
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
      links: [{ url: 'https://www.spacex.com/humanspaceflight/mars', label: 'SpaceX: Mars' }],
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
      guidedTour = { stops, idx: 0, _banner: false, phase: 'free', arrivedAt: 0 };
      spawnTourPilot();
    }

    function tickGuidedTour(dt) {
      if (!guidedTour) return;
      const now = performance.now();
      const stops = guidedTour.stops;
      const stop = stops[Math.min(guidedTour.idx, stops.length - 1)];
      let dest = null;
      try { dest = resolveTourStop(stop); } catch (e) { dest = null; }
      const lock = tourAimPoint();
      const target = (lock && lock.target) || (dest && dest.target) || new THREE.Vector3();
      const aimName = (lock && lock.name) || tourStopName(stop);

      if (tourMarker && guidedTour.phase !== 'free') {
        tourMarker.visible = true;
        tourMarker.position.copy(target);
        if (tourMarker.userData.ring) tourMarker.userData.ring.rotation.z += (dt || 0.016) * 1.4;
        const pulse = 1 + Math.sin(now * 0.004) * 0.08;
        tourMarker.scale.setScalar(pulse);
      }
      const compass = document.getElementById('tourCompass');
      if (compass) compass.hidden = true;

      if (!tourShip) return;
      dt = Math.min(dt || 0.016, 0.08);

      let steer = 0;
      try { steer += salvageSteerTouch || 0; } catch (e) {}
      if (typeof gameKeys !== 'undefined') {
        if (gameKeys.KeyA || gameKeys.ArrowLeft) steer += 1;
        if (gameKeys.KeyD || gameKeys.ArrowRight) steer -= 1;
      }
      steer = Math.max(-1, Math.min(1, steer));
      let pitchIn = 0;
      try { pitchIn += salvagePitchTouch || 0; } catch (e) {}
      if (typeof gameKeys !== 'undefined') {
        if (gameKeys.KeyR || gameKeys.KeyE || gameKeys.PageUp) pitchIn += 1;
        if (gameKeys.KeyF || gameKeys.KeyZ || gameKeys.PageDown) pitchIn -= 1;
      }
      pitchIn = Math.max(-1, Math.min(1, pitchIn));
      let throttle = 0;
      try { throttle += salvageThrottleTouch || 0; } catch (e) {}
      if (typeof gameKeys !== 'undefined') {
        if (gameKeys.KeyW || gameKeys.ArrowUp) throttle += 1;
        if (gameKeys.KeyS || gameKeys.ArrowDown) throttle -= 1;
      }
      throttle = Math.max(-1, Math.min(1, throttle));
      const boosting = !!(tourBoostToggle
        || (typeof gameKeys !== 'undefined' && (gameKeys.Space || gameKeys.ShiftLeft || gameKeys.ShiftRight))
        || salvageHoldBoost);

      _tTo.copy(target).sub(tourShip.position);
      const dist = _tTo.length();

      const caps = tourSpeedCaps();
      if (throttle > 0) tourSpeed += (boosting ? caps.boost : caps.cruise) * 0.85 * throttle * dt;
      else if (throttle < 0) tourSpeed += caps.cruise * 0.9 * throttle * dt;
      else {
        tourSpeed *= Math.exp(-dt * 6);
        if (Math.abs(tourSpeed) < 0.8) tourSpeed = 0;
      }
      if (boosting && throttle >= 0) tourSpeed += caps.cruise * 0.45 * dt;
      const cap = boosting ? caps.boost : caps.cruise;
      tourSpeed = Math.max(-caps.cruise * 0.2, Math.min(cap, tourSpeed));

      tourYaw += steer * (boosting ? 1.85 : 1.55) * dt;
      tourBank += (steer * 0.42 - tourBank) * (1 - Math.exp(-dt * 7));
      tourPitch += pitchIn * 1.7 * dt;
      tourPitch = Math.max(-0.85, Math.min(0.85, tourPitch));

      const cp = Math.cos(tourPitch);
      _tFwd.set(-Math.sin(tourYaw) * cp, Math.sin(tourPitch), -Math.cos(tourYaw) * cp);
      if (_tFwd.lengthSq() < 1e-8) _tFwd.set(0, 0, -1);
      _tFwd.normalize();
      _tRight.crossVectors(_tFwd, _tUp);
      if (_tRight.lengthSq() < 1e-8) _tRight.set(1, 0, 0);
      _tRight.normalize();
      _tShipUp.crossVectors(_tRight, _tFwd);
      if (_tShipUp.lengthSq() < 1e-8) _tShipUp.copy(_tUp);
      _tShipUp.normalize();

      tourShip.position.addScaledVector(_tFwd, tourSpeed * dt);
      applyTourGravity(dt);
      tourShip.rotation.order = 'YXZ';
      tourShip.rotation.set(tourPitch, tourYaw, -tourBank);

      if (tourEngine) {
        const flicker = 0.9 + Math.sin(performance.now() * 0.014) * 0.1;
        const len = boosting ? 1.85 * flicker : 0.35 + Math.min(1, tourSpeed / 90) * 0.35;
        const fat = boosting ? 1.08 : 0.72;
        for (const ch of tourEngine.children || []) {
          const role = ch.userData && ch.userData.role;
          if (role === 'core') {
            if (ch.material) ch.material.opacity = boosting ? 0.95 : 0.55;
            ch.scale.setScalar(boosting ? 1.15 * flicker : 0.85);
          } else if (role === 'jet') {
            ch.scale.set(fat, len, fat);
            ch.position.z = ch.userData.mouthZ + (ch.userData.baseH * len) * 0.5;
            if (ch.material) ch.material.opacity = boosting ? 0.7 * flicker : 0.28;
          }
        }
      }

      const nowCam = performance.now();
      const cockpit = nowCam < tourCockpitUntil;
      if (tourShip) tourShip.visible = !cockpit;
      if (cockpit) {
        _tCam.copy(tourShip.position).addScaledVector(_tFwd, 0.55).addScaledVector(_tShipUp, 0.22);
        _tLook.copy(tourShip.position).addScaledVector(_tFwd, 28);
        camera.position.lerp(_tCam, 1 - Math.exp(-dt * 10));
        controls.target.lerp(_tLook, 1 - Math.exp(-dt * 10));
        camera.up.set(0, 1, 0);
        camera.lookAt(controls.target);
        camera.fov += ((boosting ? 72 : 68) - camera.fov) * Math.min(1, dt * 4);
        camera.updateProjectionMatrix();
      } else if (typeof gameKeys !== 'undefined' && gameKeys.KeyV) {
        applyTourEngineCam(dt, false);
        const wantFov = boosting ? 62 : 52;
        if (Math.abs(camera.fov - wantFov) > 0.15) {
          camera.fov += (wantFov - camera.fov) * Math.min(1, dt * 3.2);
          camera.updateProjectionMatrix();
        }
      } else {
        applyTourChaseCam(dt, false);
        const fr = tourFrame();
        const wantFov = boosting ? fr.boostFov : fr.fov;
        if (Math.abs(camera.fov - wantFov) > 0.15) {
          camera.fov += (wantFov - camera.fov) * Math.min(1, dt * 3.2);
          camera.updateProjectionMatrix();
        }
      }

      if (guidedTour.phase === 'free' && tourMarker) tourMarker.visible = false;
    }
    try { if (tourBtn) tourBtn.title = 'Fly and look around. Click a planet to read it.'; } catch (e) {}
    tourBtn?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      cancelMarsFly(true);
      startGuidedTour();
    });
    document.getElementById('tourExitBtn')?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      cancelGuidedTour();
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
      if (n >= 0.01) return '$' + n.toFixed(2);
      return '';
    }
    function usdLabel(n, amount) {
      const direct = Number(n) || 0;
      if (direct >= 0.01) return formatUsd(direct);
      const px = Number(window.marketPrice) || 0;
      const est = (Number(amount) || 0) * (px > 0 ? px : 0);
      if (est >= 0.01) return formatUsd(est);
      if (direct > 0 || est > 0) return '&' + 'lt;$0.01';
      return '—';
    }
    function formatAmt(n) {
      n = Number(n);
      if (n >= 1e12) return (n/1e12).toFixed(1) + 'T';
      if (n >= 1e9) return (n/1e9).toFixed(1) + 'B';
      if (n >= 1e6) return (n/1e6).toFixed(1) + 'M';
      if (n >= 1e3) return (n/1e3).toFixed(n >= 1e5 ? 0 : 1) + 'K';
      return n.toLocaleString();
    }

    function shortHash(h) {
      const a = String(h || '');
      if (!a) return '';
      if (a.length > 16) return a.slice(0, 8) + '…' + a.slice(-4);
      return a;
    }

    function pushTrade(kind, amount, live, source, extra) {
      const row = { kind, amount, live, source: source || '', t: new Date().toLocaleTimeString(), ...(extra || {}) };
      recentTrades.unshift(row);
      while (recentTrades.length > 24) {
        const burnCount = recentTrades.reduce((n, row) => n + (row.kind === 'burn' ? 1 : 0), 0);
        const last = recentTrades[recentTrades.length - 1];
        if (burnCount <= 4 && last && last.kind === 'burn') {
          let drop = -1;
          for (let i = recentTrades.length - 1; i >= 1; i--) {
            if (recentTrades[i].kind !== 'burn') { drop = i; break; }
          }
          if (drop > 0) {
            recentTrades.splice(drop, 1);
            continue;
          }
        }
        recentTrades.pop();
      }
      const rows = recentTrades.map(tr => {
        const tag = tr.live ? (tr.source ? tr.source : 'DEX') : 'manual';
        const b = brandFor(tag);
        const side = tr.kind === 'burn' ? 'Burn' : tr.kind === 'sell' ? 'Sell' : 'Buy';
        const safeTag = String(tag).replace(/[&<>"']/g, (c) => ({ '&': '&', '<': '<', '>': '>', '"': '"', "'": '&#39;' }[c]));
        const venue = tr.link
          ? `<a class="tx-link" href="${String(tr.link).replace(/"/g, '')}" target="_blank" rel="noopener noreferrer">${safeTag}</a>`
          : safeTag;
        const usd = usdLabel(tr.usd, tr.amount);
        return `<tr>
          <td class="${tr.kind}">${side}</td>
          <td>${formatAmt(tr.amount)}</td>
          <td class="usd">${usd}</td>
          <td>${venue}</td>
          <td style="opacity:0.6">${tr.t}</td>
        </tr>`;
      }).join('');
      if (tradesEl) {
        tradesEl.innerHTML = `<table>
          <thead><tr>
            <th>Side</th><th>ELON</th><th>Value</th><th>Where</th><th>Time</th>
          </tr></thead>
          <tbody>${rows}</tbody>
        </table>`;
      }
      const strip = document.getElementById('tapeStrip');
      if (strip) strip.innerHTML = recentTrades.slice(0, 4).map((tr) => `<li class="${tr.kind}">${tr.kind === 'burn' ? 'Burn' : tr.kind === 'sell' ? 'Sell' : 'Buy'} ${formatAmt(tr.amount)}, ${escapeInfoHtml(String(tr.source || 'chain').replace(/^DEX-/, ''))}</li>`).join('');
      const tease = document.getElementById('tapeTease');
      if (tease && recentTrades[0]) {
        const tr = recentTrades[0];
        const word = tr.kind === 'burn' ? 'Burn' : tr.kind === 'sell' ? 'Sell' : 'Buy';
        tease.textContent = `${word} ${formatAmt(tr.amount)}`;
        tease.className = 'tape-tease ' + (tr.kind === 'burn' ? 'burn' : tr.kind === 'sell' ? 'sell' : 'buy');
      }
    }

    const WHALE_ELON = 50e9;
    function isWhale(amount, usd) {
      return Number(amount) >= WHALE_ELON && !(Number(usd) > 0 && Number(usd) < 1000);
    }
    const seenWhales = new Set();
    const whaleQuiet = new Map();
    function celebrate(kind, amount, source, id, usd) {
      if (!isWhale(amount, usd)) return;
      const key = String(id || '').toLowerCase();
      const stable = key.length >= 8 && !key.includes('#') && !key.includes('…');
      const now = Date.now();
      if (stable) {
        if (seenWhales.has(key)) return;
        seenWhales.add(key);
        if (seenWhales.size > 80) seenWhales.delete(seenWhales.values().next().value);
      } else {
        const quietKey = `${String(source || '').toLowerCase()}|${kind}|${Math.round(Number(amount))}`;
        const last = whaleQuiet.get(quietKey) || 0;
        if (now - last < 20000) return;
        whaleQuiet.set(quietKey, now);
      }
      const src = source ? `  ${source}` : '';
      bannerEl.className = kind === 'burn' ? 'burn' : kind === 'sell' ? 'sell' : 'buy';
      bannerEl.textContent = kind === 'burn'
        ? `Burned: ${formatAmt(amount)} ELON${src}, straight into the Sun`
        : kind === 'sell'
        ? `Whale sell: ${formatAmt(amount)} ELON${src}, heading for Earth`
        : `Whale buy: ${formatAmt(amount)} ELON${src}, heading for Mars`;
      bannerEl.style.display = 'block';
      try { spawnProminence(1); } catch (e) {}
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
      notifyWhale(kind, amount, source, id);
    }

    const recentWhaleNotes = new Map();
    function notifyWhale(kind, amount, source, id) {
      if (!whaleAlertsOn || !livePrimed || !readNotifyPrefs().whale) return;
      const stamp = String(id || source || '') + '|' + kind + '|' + Math.round(Number(amount));
      const now = Date.now();
      const prev = recentWhaleNotes.get(stamp) || 0;
      if (now - prev < 15000) return;
      recentWhaleNotes.set(stamp, now);
      if (recentWhaleNotes.size > 40) {
        for (const [k, t] of recentWhaleNotes) {
          if (now - t > 60000) recentWhaleNotes.delete(k);
        }
      }
      const sell = kind === 'sell';
      const burn = kind === 'burn';
      const title = burn ? 'Token burn' : sell ? 'Big sell' : 'Whale buy';
      const body = formatAmt(amount) + ' ELON · ' + (source || 'DEX') + (burn ? ' → Sun' : sell ? ' → Earth' : ' → Mars');
      try {
        if (navigator.vibrate) navigator.vibrate(sell ? [30, 40, 30, 40, 80] : [90, 40, 140]);
      } catch (e) {}
      if (document.hidden) {
        const prevTitle = document.title;
        document.title = title + ' · ' + formatAmt(amount);
        setTimeout(() => {
          if (document.title === title + ' · ' + formatAmt(amount)) document.title = prevTitle;
        }, 8000);
      }
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
      try {
        const n = new Notification(title, {
          body,
          tag: 'dogelon-' + stamp,
          renotify: false,
          icon: '/favicon.svg',
        });
        n.onclick = () => {
          try { window.focus(); } catch (e) {}
          n.close();
        };
        setTimeout(() => { try { n.close(); } catch (e) {} }, 12000);
      } catch (e) {}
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
      const col = up ? '#1f7a3a' : '#d8431a';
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
      const chEl = document.getElementById('change');
      if (chEl) {
        const pct = lastChangePct;
        chEl.className = pct >= 0 ? 'up' : 'down';
        chEl.textContent = Math.abs(pct) > 0.05 ? `${pct >= 0 ? 'up' : 'down'} ${Math.abs(pct).toFixed(1)}%` : '';
      }
      // Flip-number price: only the numbers that changed turn over.
      const text = formatElonPx(p);
      if (el.dataset.px === text) return;
      el.dataset.px = text;
      el.setAttribute('aria-label', '$' + p.toFixed(12).replace(/0+$/, ''));
      const chars = [...text];
      while (el.children.length > chars.length) el.lastElementChild.remove();
      chars.forEach((c, k) => {
        const sub = '₀₁₂₃₄₅₆₇₈₉'.indexOf(c);
        const show = sub >= 0 ? String(sub) : c;
        let f = el.children[k];
        if (f && f.dataset.c === c) return;
        if (!f) { f = document.createElement('i'); el.append(f); }
        const next = document.createElement('i');
        next.dataset.c = c; next.textContent = show;
        next.className = 'flip' + (sub >= 0 ? ' sub' : '');
        if (sub >= 0) next.title = `${sub} zeros here`;
        f.replaceWith(next);
      });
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
      const sr = (startBody.userData.radius || 4.6) + 1.35;
      const er = (endBody.userData.radius || 4.6) + 1.35;
      const out = pts[1].clone().sub(sp);
      if (out.lengthSq() < 1e-6) out.set(0, 1, 0);
      pts[0] = sp.clone().addScaledVector(out.normalize(), sr);
      const inbound = ep.clone().sub(pts[pts.length - 2]);
      if (inbound.lengthSq() < 1e-6) inbound.set(0, 1, 0);
      inbound.normalize();
      pts[pts.length - 1] = ep.clone().sub(inbound.multiplyScalar(er));
      if (typeof luna !== 'undefined' && luna) {
        const moon = luna.position;
        const moonR = (luna.geometry && luna.geometry.parameters && luna.geometry.parameters.radius) || 2.3;
        const keep = moonR + 5.5;
        for (let i = 1; i < pts.length - 1; i++) {
          const dist = pts[i].distanceTo(moon);
          if (dist < keep && dist > 0.05) {
            const away = pts[i].clone().sub(moon).normalize();
            pts[i].copy(moon).addScaledVector(away, keep);
          }
        }
      }
      return new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
    }

    function spawnRocket(data = null, returning = false) {
      const burning = !!(data && data.kind === 'burn');
      const src = (data && data.source) ? data.source : (data && data.live ? 'DEX' : 'manual');
      const rocket = createRocket(src, returning && !burning, burning);
      const amount = data ? Number(data.amount) : (Math.random() * 5e10 + 5e8);
      const isBig = isWhale(amount);
      rocket.scale.setScalar(isBig ? 0.95 : 0.7);

      let curve = null;
      let start;
      if (burning) {
        const sunPos = sunGroup.position;
        const away = earth.position.clone().sub(sunPos);
        if (away.lengthSq() < 1) away.set(40, 6, 12);
        away.normalize();
        const flank = new THREE.Vector3().crossVectors(away, new THREE.Vector3(0, 1, 0));
        if (flank.lengthSq() < 1e-4) flank.set(0, 0, 1);
        flank.normalize();
        const lift = (earth.userData.radius || 5) + 1.8;
        start = earth.position.clone()
          .addScaledVector(away, -lift)
          .addScaledVector(flank, (Math.random() - 0.5) * 8);
        rocket.position.copy(start);
        rocket.lookAt(sunPos);
        rocket.rotateX(Math.PI / 2);
      } else {
        curve = buildTransferCurve(returning, 5, isBig);
        start = curve.getPoint(0);
        rocket.position.copy(start);
      }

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
        returning: returning && !burning,
        burn: burning,
        isBig,
        moonPause: 0, // buys pause briefly near moon (t ~ 0.35-0.45)
        data: payload
      };

      const look = curve ? curve.getPoint(0.02).sub(start).normalize() : null;
      if (look && look.lengthSq() > 0.001) {
        rocket.lookAt(rocket.position.clone().add(look));
        rocket.rotateX(Math.PI/2);
      }

      if (isBig) {
        const tag = (burning ? 'BURN ' : returning ? 'SELL ' : 'BUY ') + formatAmt(amount);
        const badge = document.createElement('canvas');
        badge.width = 256;
        badge.height = 64;
        const btx = badge.getContext('2d');
        btx.clearRect(0, 0, 256, 64);
        btx.fillStyle = 'rgba(6,8,14,0.78)';
        btx.fillRect(6, 12, 244, 40);
        btx.strokeStyle = burning ? '#fb923c' : returning ? '#f87171' : '#4ade80';
        btx.lineWidth = 3;
        btx.strokeRect(7, 13, 242, 38);
        btx.fillStyle = burning ? '#ffedd5' : returning ? '#fecaca' : '#dcfce7';
        btx.font = '700 26px ui-sans-serif, system-ui, sans-serif';
        btx.textAlign = 'center';
        btx.textBaseline = 'middle';
        btx.fillText(tag, 128, 33);
        const btex = new THREE.CanvasTexture(badge);
        btex.colorSpace = THREE.SRGBColorSpace;
        const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: btex, transparent: true, depthWrite: false }));
        spr.scale.set(1.7, 0.42, 1);
        spr.position.set(1.35, 9.1, 0);
        rocket.add(spr);
        rocket.userData.badge = spr;
      }

      const trailN = isBig ? 36 : 22;
      const tgeo = new THREE.BufferGeometry();
      tgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(trailN * 3), 3));
      const trail = new THREE.Line(
        tgeo,
        new THREE.LineBasicMaterial({
          color: burning ? 0xff7a22 : returning ? 0xff8d8d : 0x7dffb0,
          transparent: true,
          opacity: isBig ? 0.78 : 0.58,
          blending: THREE.AdditiveBlending,
          toneMapped: false,
        })
      );
      scene.add(trail);
      rocket.userData.trail = trail;
      rocket.userData.trailPts = [];
      rocket.userData.trailN = trailN;
      const arr = trail.geometry.attributes.position.array;
      for (let k = 0; k < trailN; k++) {
        arr[k * 3] = start.x;
        arr[k * 3 + 1] = start.y;
        arr[k * 3 + 2] = start.z;
        rocket.userData.trailPts.push(start.clone());
      }
      trail.geometry.attributes.position.needsUpdate = true;

      const bodyGlow = addCraftGlow(rocket, burning ? 0xffb060 : returning ? 0xffb0b0 : 0xb8ffd0, isBig ? 3.2 : 2.4);
      bodyGlow.position.y = 8.4;

      scene.add(rocket);
      rockets.push(rocket);

      if (!payload.flight) {
        if (!payload.live) {
          pushTrade(payload.kind, payload.amount, !!payload.live, payload.source, {
            hash: payload.hash,
            link: payload.link,
          });
        }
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
        sunGroup, ...clickablePlanets, station, tiangong, starShell, ...satellites, ...geoSats, ...crafts,
        beltInst, ...namedBelt, ...marsColony, mro, maven, terminator, ...moons,
        ...moonLodGroups.map((g) => g.mesh),
        trojans.mesh, kuiper.mesh, hildas.mesh, centaurs.mesh, oortCloud, ...comets,
        ...auLabelRings.map((e) => e.group),
      ].filter(Boolean);
    }

    function iconFor(n) {
      n = n || '';
      if (/Sun/.test(n)) return '☀️';
      if (/Starlink|GEO|Intelsat|GOES|GPS|TESS/.test(n)) return '📡';
      if (/Hubble|JWST|Webb|Voyager|New Horizons|Station|Tiangong|Perseverance|Curiosity|MRO|MAVEN|Psyche spacecraft/.test(n)) return '🛰️';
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
            : `${d.kind === 'burn' ? 'Burn' : d.kind === 'sell' ? 'Sell' : 'Buy'} · ${d.source || 'tape'}`;
          return { rocket: true, data: d, name, blurb: '', obj, point: rocketHits[0].point.clone() };
        }
      }
      const nearCraft = craftNearCursor(clientX, clientY);
      if (nearCraft) return nearCraft;
      const hits = raycaster.intersectObjects(worldTargets(), true);
      if (!hits.length) return null;
      const chosen = choosePickHit(hits);
      let obj = chosen.object;
      if (obj.userData && obj.userData.moonLod && chosen.instanceId != null) {
        const entry = obj.userData.lodEntries && obj.userData.lodEntries[chosen.instanceId];
        if (entry && entry.info) {
          obj.getMatrixAt(chosen.instanceId, _lodPick);
          _lodPick.premultiply(obj.matrixWorld);
          _lodPickPos.setFromMatrixPosition(_lodPick);
          return { rocket: false, info: entry.info, name: entry.info.name, obj, point: _lodPickPos.clone(), radius: 1.1 };
        }
      }
      const point = chosen.point ? chosen.point.clone() : null;
      while (obj.parent && !(obj.userData && obj.userData.info)) obj = obj.parent;
      if (obj.userData && obj.userData.info) return { rocket: false, info: obj.userData.info, name: obj.userData.info.name, obj, point };
      return null;
    }
    const _lodPick = new THREE.Matrix4();
    const _lodPickPos = new THREE.Vector3();
    function choosePickHit(hits) {
      let planetPick = null;
      for (let i = 0; i < hits.length; i++) {
        const h = hits[i];
        const ud = h.object.userData || {};
        if (ud.planetPick) {
          if (!planetPick) planetPick = h;
          continue;
        }
        if (planetPick && h.distance > planetPick.distance + 36) break;
        return h;
      }
      return planetPick || hits[0];
    }
    const _craftWorld = new THREE.Vector3();
    const _craftNdc = new THREE.Vector3();
    const easyCraft = [
      station, tiangong, hubble, jwst, voyager, voyager2, newHorizons, psycheCraft,
      mro, maven, perseveranceMarker, curiosityMarker, ...geoSats, ...satellites,
    ].filter(Boolean);
    function addCraftPick(obj, radius) {
      if (!obj) return;
      const pick = new THREE.Mesh(
        new THREE.SphereGeometry(radius, 8, 6),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, depthTest: false })
      );
      pick.frustumCulled = false;
      pick.userData.pickOnly = true;
      obj.add(pick);
    }
    addCraftPick(station, 9);
    addCraftPick(tiangong, 8);
    crafts.forEach((c) => addCraftPick(c, 4.5));
    geoSats.forEach((s) => addCraftPick(s, 4.2));
    satellites.forEach((s) => addCraftPick(s, 3.2));
    addCraftPick(mro, 3.6);
    addCraftPick(maven, 3.6);
    addCraftPick(perseveranceMarker, 2.4);
    addCraftPick(curiosityMarker, 2.4);
    function craftNearCursor(clientX, clientY) {
      let best = null;
      let bestPx = 28;
      const w = viewW() || 1;
      const h = viewH() || 1;
      for (let i = 0; i < easyCraft.length; i++) {
        const obj = easyCraft[i];
        if (!obj.visible) continue;
        obj.getWorldPosition(_craftWorld);
        const dist = camera.position.distanceTo(_craftWorld);
        if (dist > 140 || dist < 0.4) continue;
        _craftNdc.copy(_craftWorld).project(camera);
        if (_craftNdc.z < -1 || _craftNdc.z > 1) continue;
        const sx = (_craftNdc.x * 0.5 + 0.5) * w;
        const sy = (-_craftNdc.y * 0.5 + 0.5) * h;
        const px = Math.hypot(sx - clientX, sy - clientY);
        if (px < bestPx) {
          bestPx = px;
          best = obj;
        }
      }
      if (!best || !best.userData || !best.userData.info) return null;
      return { rocket: false, info: best.userData.info, name: best.userData.info.name, obj: best };
    }

    window.addEventListener('pointerdown', e => {
      if (viewPaused) return;
      if (e.button !== 0 || e.shiftKey || e.ctrlKey || e.metaKey || e.detail >= 2) return;
      const t = e.target;
      if (t && t.closest) {
        if (t.closest('#ui') || t.closest('#skyDock') || t.closest('#mcBar') || t.closest('#launchDock')
          || t.closest('#salvageTouch') || t.closest('.orbs') || t.closest('.corner')
          || t.closest('#tourExit')
          || t.closest('.btn-tour') || t.closest('.btn-earth') || t.closest('.btn-mute') || t.closest('.btn-alert')
          || t.closest('#banner') || t.closest('iframe')) return;
        if (t.closest('#info')) {
          if (t.closest('a') || t.closest('[data-explore]')) return;
          const closing = !!(t.closest && t.closest('.info-x'));
          hideInfoCard();
          if (closing) endBodyFocus();
          e.preventDefault();
          e.stopPropagation();
          return;
        }
      }
      openWorldClick(e.clientX, e.clientY);
    });

    function openWorldClick(clientX, clientY) {
      const hit = pickWorld(clientX, clientY);
      if (!hit) {
        hideInfoCard();
        return;
      }
      if (hit.rocket) {
        const d = hit.data;
        const openName = d.flight ? (d.name || 'Launch') : `${d.kind}-${d.time || ''}`;
        if (infoEl && infoEl.style.display === 'block' && infoEl._openName === openName) {
          hideInfoCard();
          return;
        }
        if (d.flight) {
          const href = d.link ? `<br><a class="tx-link" href="${d.link}" target="_blank" rel="noopener noreferrer">Watch / details</a>` : '';
          showInfoCard(`<strong>${d.name || 'Launch'}</strong><br>${d.source || ''} · ${d.status || 'LIVE'}<br>${d.pad || ''} ${d.location || ''}${href}`, openName, 8000);
          return;
        }
        if (d.kind === 'burn') {
          const href = d.link
            ? `<br><a class="tx-link" href="${d.link}" target="_blank" rel="noopener noreferrer">View burn</a>`
            : '';
          showInfoCard(`<strong>Burn</strong><br>
            ${Number(d.amount).toLocaleString()} ELON<br>Straight into the Sun. Burned.${href}`, openName, 5500);
          return;
        }
        const badge = d.live
          ? (d.kind === 'sell' ? '<span style="color:#f87171"> ● SELL</span>' : '<span style="color:#4ade80"> ● BUY</span>')
          : '<span style="opacity:0.5"> (manual)</span>';
        const pathLine = d.kind === 'sell' ? 'Coming home the long way round' : 'Going the long way round';
        const href = d.link
          ? `<br><a class="tx-link" href="${d.link}" target="_blank" rel="noopener noreferrer">View transaction</a>`
          : '';
        showInfoCard(`<strong>${d.kind==='sell'?'Mars to Earth':'Earth to Mars'}${badge}</strong><br>
            ${Number(d.amount).toLocaleString()} ELON<br>${pathLine}<br>${d.source ? d.source + ' · ' : ''}${d.time}${href}`, openName, 5500);
        return;
      }
      const p = hit.info;
      const icon = '';
      if (infoEl && infoEl.style.display === 'block' && infoEl._openName === (p && p.name)) {
        hideInfoCard();
        return;
      }
      showInfoCard(infoHtml(p, { icon }), p && p.name, canExplore(p?.name || '') ? 30000 : 9000);
    }

    window.addEventListener('dblclick', (e) => {
      if (viewPaused || guidedTour) return;
      const t = e.target;
      if (t && t.closest && (t.closest('#ui') || t.closest('#skyDock') || t.closest('#mcBar') || t.closest('#launchDock') || t.closest('#info') || t.closest('button') || t.closest('a') || t.closest('iframe'))) return;
      const hit = pickWorld(e.clientX, e.clientY);
      if (!hit) return;
      let obj = hit.obj || null;
      if (obj) {
        const body = focusBodyOf(obj);
        if (body) obj = body;
      }
      const cloud = obj && (obj.isInstancedMesh || obj.isPoints);
      let target = null;
      let radius = hit.radius || 0;
      if (!cloud && obj && obj.getWorldPosition) {
        target = obj.getWorldPosition(new THREE.Vector3());
        radius = visualRadius(obj);
      } else if (hit.point) {
        target = hit.point.clone();
        radius = radius || 2;
      }
      if (!target) return;
      const shot = closerShot(target, radius);
      if (shot) startViewFly(shot);
    });

    let hoverAt = 0;
    window.addEventListener('pointermove', (e) => {
      if (!hoverEl || dragging || viewPaused) return;
      if (e.target.closest('#ui') || e.target.closest('#mcBar') || e.target.closest('#launchDock') || e.target.closest('#skyDock') || e.target.closest('.btn-mute') || e.target.closest('.btn-tour') || e.target.closest('.btn-alert') || e.target.closest('#gameHub')) {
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



    let gameKeys = Object.create(null);

    window.addEventListener('keydown', (e) => {
      gameKeys[e.code] = true;
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.code === 'Escape' && bodyFocus && !guidedTour) {
        endBodyFocus();
        e.preventDefault();
        return;
      }
      if (guidedTour && tourShip) {
        if (e.code === 'Escape') {
          cancelGuidedTour();
          e.preventDefault();
          return;
        }
        if (e.code === 'Space' || e.code === 'KeyQ' || e.code === 'KeyV'
          || e.code === 'ArrowUp' || e.code === 'ArrowDown'
          || e.code === 'ArrowLeft' || e.code === 'ArrowRight'
          || e.code === 'ShiftLeft' || e.code === 'ShiftRight'
          || e.code === 'PageUp' || e.code === 'PageDown'
          || e.code === 'KeyE' || e.code === 'KeyZ' || e.code === 'KeyR' || e.code === 'KeyF') e.preventDefault();
        if (!e.repeat && e.code === 'Space') {
          tourBoostToggle = !tourBoostToggle;
          e.preventDefault();
        }
        if (!e.repeat && e.code === 'KeyC') {
          tourCockpitUntil = performance.now() + 3000;
          e.preventDefault();
        }
        if (!e.repeat && e.code === 'KeyP') {
          tourPhoto = !tourPhoto;
          try {
            document.querySelector('.mission-shell')?.classList.toggle('tour-photo', tourPhoto);
            if (tourPhoto) {
              if (infoEl) infoEl.style.display = 'none';
              if (bannerEl) bannerEl.style.display = 'none';
            }
            if (tourMarker) tourMarker.visible = false;
          } catch (err) {}
          e.preventDefault();
        }
        return;
      }
    });
    window.addEventListener('keyup', (e) => { gameKeys[e.code] = false; });
    try {
      const canvasEl = renderer && renderer.domElement;
      if (canvasEl) canvasEl.style.touchAction = 'none';
    } catch (e) {}

    (function wireTourTouch() {
      const stick = document.getElementById('salvStick');
      const nub = document.getElementById('salvStickNub');
      const boostBtn = document.getElementById('salvBoostBtn');
      const climbBtn = document.getElementById('salvClimbBtn');
      const diveBtn = document.getElementById('salvDiveBtn');
      function setNub(x, y) {
        if (!nub) return;
        nub.style.transform = `translate(${x * 28}px, ${-y * 28}px)`;
      }
      if (stick) {
        stick.addEventListener('pointerdown', (e) => {
          salvageStickPtr = e.pointerId;
          try { stick.setPointerCapture(e.pointerId); } catch (err) {}
          e.preventDefault();
        });
        stick.addEventListener('pointermove', (e) => {
          if (salvageStickPtr == null) return;
          const r = stick.getBoundingClientRect();
          const nx = ((e.clientX - r.left) / r.width) * 2 - 1;
          const ny = -(((e.clientY - r.top) / r.height) * 2 - 1);
          const mag = Math.hypot(nx, ny);
          const dead = 0.18;
          if (mag < dead) {
            salvageSteerTouch = 0;
            salvageThrottleTouch = 0;
            setNub(0, 0);
          } else {
            const sx = Math.max(-1, Math.min(1, nx));
            const sy = Math.max(-1, Math.min(1, ny));
            salvageSteerTouch = -sx;
            salvageThrottleTouch = sy;
            setNub(sx, sy);
          }
        });
        const endStick = () => {
          salvageStickPtr = null;
          salvageSteerTouch = 0;
          salvageThrottleTouch = 0;
          setNub(0, 0);
        };
        stick.addEventListener('pointerup', endStick);
        stick.addEventListener('pointercancel', endStick);
      }
      const hold = (el, flag) => {
        if (!el) return;
        el.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (flag === 'boost') salvageHoldBoost = true;
          if (flag === 'climb') salvagePitchTouch = 1;
          if (flag === 'dive') salvagePitchTouch = -1;
        });
        el.addEventListener('pointerup', () => {
          if (flag === 'boost') salvageHoldBoost = false;
          if (flag === 'climb' || flag === 'dive') salvagePitchTouch = 0;
        });
        el.addEventListener('pointercancel', () => {
          salvageHoldBoost = false;
          salvagePitchTouch = 0;
        });
      };
      hold(boostBtn, 'boost');
      hold(climbBtn, 'climb');
      hold(diveBtn, 'dive');
    })();
    window.addEventListener('blur', () => { gameKeys = Object.create(null); });

    // ========== ANIMATION ==========
    const clock = new THREE.Clock();
    const planets = [mercury, venus, earth, mars, jupiter, saturn, uranus, neptune, pluto, haumea, makemake, eris, quaoar, gonggong, sedna, orcus, salacia, varuna, ixion, ms4, chariklo, chiron];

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

    function apparentRadius(dist, minPx) {
      const viewH = renderer.domElement.clientHeight || viewH() || 800;
      const projY = camera.projectionMatrix.elements[5] || (1 / Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)));
      return (minPx * Math.max(dist, 1)) / (projY * Math.max(viewH, 1));
    }

    function holdApparentSize(obj, baseRadius, minPx, maxScale, parent) {
      if (!obj || !(baseRadius > 0)) return;
      if (!obj.userData._baseScale) obj.userData._baseScale = obj.scale.clone();
      const dist = Math.max(camera.position.distanceTo(obj.position), 1);
      let s = Math.max(1, apparentRadius(dist, minPx) / baseRadius);
      if (parent) {
        const gap = obj.position.distanceTo(parent.position);
        if (gap > baseRadius) s = Math.min(s, Math.max(1, (gap * 0.4) / baseRadius));
      }
      s = Math.min(s, maxScale);
      const b = obj.userData._baseScale;
      obj.scale.set(b.x * s, b.y * s, b.z * s);
    }

    function holdBodySizes() {
      const majors = [mercury, venus, earth, mars, jupiter, saturn, uranus, neptune];
      for (let i = 0; i < majors.length; i++) {
        holdApparentSize(majors[i], majors[i].userData.radius || 4, 8, 400);
      }
      holdApparentSize(luna, 2.6, 4, 8, earth);
      for (let i = 0; i < moons.length; i++) {
        const m = moons[i];
        const name = m.userData.info && m.userData.info.name;
        if (name !== 'Io' && name !== 'Europa' && name !== 'Ganymede' && name !== 'Callisto') continue;
        holdApparentSize(m, 2.2, 4, 8, m.userData.parent);
      }
      for (let i = 0; i < namedBelt.length; i++) {
        const rock = namedBelt[i];
        const name = rock.userData.info && rock.userData.info.name;
        if (name !== 'Ceres' && name !== 'Vesta' && name !== 'Pallas' && name !== 'Psyche') continue;
        holdApparentSize(rock, 1.6, 5, 10);
      }
      const span = Math.max(neptune.userData.orbitRadius || 400, 200);
      const reach = Math.max(camera.position.length(), span);
      const far = Math.max(980000, reach * 4, span * 10);
      if (Math.abs(camera.far - far) > 80) {
        camera.far = far;
        camera.updateProjectionMatrix();
      }
      if (scene.fog) scene.fog.density = Math.min(0.0004, 0.42 / reach);
    }

    function viewDistanceFor(radius) {
      const half = THREE.MathUtils.degToRad(camera.fov * 0.5);
      const aspect = Math.max(camera.aspect || 1, 0.55);
      const limit = Math.min(half, Math.atan(Math.tan(half) * aspect));
      return radius / Math.tan(limit);
    }

    function framePoints(points, pad) {
      const mid = new THREE.Vector3();
      points.forEach((p) => mid.add(p));
      mid.multiplyScalar(1 / points.length);
      let radius = 0;
      points.forEach((p) => { radius = Math.max(radius, mid.distanceTo(p)); });
      radius = Math.max(radius * pad, 28);
      const dist = viewDistanceFor(radius);
      const pos = mid.clone().add(new THREE.Vector3(dist * 0.14, dist * 0.42, dist * 0.9));
      return { pos, target: mid };
    }

    let viewFly = null;
    let bodyFocus = null;
    const _focusDir = new THREE.Vector3();
    const _focusDest = new THREE.Vector3();
    const _focusOff = new THREE.Vector3();
    const _zoomHit = new THREE.Vector3();
    const _zoomDir = new THREE.Vector3();
    const _ecliptic = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    function releaseOrbit() {
      if (controls._sphericalDelta) controls._sphericalDelta.set(0, 0, 0);
      if (controls._panOffset) controls._panOffset.set(0, 0, 0);
      controls._scale = 1;
    }
    function liveControlLimits() {
      const liveFar = 3000 + auOrbit(80) * 1.2;
      controls.minDistance = 1.5;
      controls.maxDistance = Math.max(1200 + universeScaleT * 2200, liveFar * 0.85);
    }
    function frameMars() {
      const marsR = (mars.userData.radius || 3) * Math.max(mars.scale.x || 1, 1);
      const sunDist = Math.max(mars.position.length(), marsR * 8);
      let reach = marsR + 2.8;
      for (let i = 0; i < moons.length; i++) {
        const info = moons[i].userData && moons[i].userData.info;
        const name = info && info.name;
        if (name !== 'Phobos' && name !== 'Deimos') continue;
        reach = Math.max(reach, moons[i].position.distanceTo(mars.position));
      }
      const dist = Math.min(Math.max(marsR * 5, reach * 1.25), Math.min(36, sunDist * 0.45));
      const outward = mars.position.clone();
      if (outward.lengthSq() < 1e-6) outward.set(1, 0, 0);
      outward.normalize();
      const pos = mars.position.clone().addScaledVector(outward, -dist);
      pos.y += dist * 0.16;
      return { pos, target: mars.position.clone() };
    }
    const _visBox = new THREE.Box3();
    const _visSize = new THREE.Vector3();
    function visualRadius(obj) {
      if (!obj) return 1.6;
      if (obj === sunGroup) return SUN_R;
      if (clickablePlanets.indexOf(obj) !== -1 && obj.userData && obj.userData.radius) {
        return obj.userData.radius * Math.max((obj.scale && obj.scale.x) || 1, 1);
      }
      try {
        _visBox.setFromObject(obj);
        if (!_visBox.isEmpty()) {
          _visBox.getSize(_visSize);
          const r = 0.5 * Math.max(_visSize.x, _visSize.y, _visSize.z);
          if (r > 0.08 && r < 40) return r;
        }
      } catch (e) {}
      return 1.6;
    }
    function closerShot(target, radius) {
      if (!target) return null;
      const r = Math.max(radius || 1.5, 0.35);
      const framed = Math.max(r * 4.2, 3.5);
      const dir = camera.position.clone().sub(controls.target);
      if (dir.lengthSq() < 1e-6) dir.set(0, 0.35, 1);
      dir.normalize();
      const current = camera.position.distanceTo(target);
      const dist = current < framed * 1.15
        ? Math.max(current * 0.45, Math.max(r * 1.7, 1.6))
        : framed;
      return { pos: target.clone().addScaledVector(dir, dist), target: target.clone() };
    }
    function startViewFly(shot) {
      if (!shot || !shot.pos || !shot.target || guidedTour) return;
      if (bodyFocus) {
        controls.enabled = bodyFocus.saved.enabled !== false;
        bodyFocus = null;
      }
      controls.minDistance = 1.5;
      const prevEnabled = viewFly ? viewFly.prevEnabled : controls.enabled;
      const dist = Math.max(shot.pos.distanceTo(shot.target), 8);
      releaseOrbit();
      controls.enabled = false;
      viewFly = {
        from: camera.position.clone(),
        to: shot.pos.clone(),
        fromT: controls.target.clone(),
        toT: shot.target.clone(),
        dist,
        t: 0,
        prevEnabled,
      };
    }
    function tickViewFly(dt) {
      if (!viewFly) return;
      viewFly.t = Math.min(1, viewFly.t + dt * 1.35);
      const e = viewFly.t < 1 ? 1 - Math.pow(1 - viewFly.t, 3) : 1;
      camera.position.lerpVectors(viewFly.from, viewFly.to, e);
      controls.target.lerpVectors(viewFly.fromT, viewFly.toT, e);
      releaseOrbit();
      camera.lookAt(controls.target);
      if (viewFly.t >= 1) {
        camera.position.copy(viewFly.to);
        controls.target.copy(viewFly.toT);
        releaseOrbit();
        liveControlLimits();
        camera.lookAt(controls.target);
        controls.enabled = viewFly.prevEnabled !== false;
        controls.update();
        viewFly = null;
      }
    }
    const focusBodies = new Set(clickablePlanets.concat(moons, comets, namedBelt, [sunGroup]));
    function focusBodyOf(obj) {
      let o = obj;
      while (o) {
        if (focusBodies.has(o)) return o;
        o = o.parent;
      }
      return null;
    }
    function focusRadius(obj) {
      if (obj === sunGroup) return SUN_R;
      if (comets.indexOf(obj) !== -1) return 3.2;
      if (obj.geometry && (moons.indexOf(obj) !== -1 || namedBelt.indexOf(obj) !== -1)) {
        if (!obj.geometry.boundingSphere) obj.geometry.computeBoundingSphere();
        const br = obj.geometry.boundingSphere ? obj.geometry.boundingSphere.radius : 1;
        const s = Math.max(obj.scale.x || 1, obj.scale.y || 1, obj.scale.z || 1);
        return Math.max(0.25, br * s);
      }
      const s = obj.scale ? Math.max(obj.scale.x || 1, obj.scale.y || 1, obj.scale.z || 1) : 1;
      return Math.max(0.35, ((obj.userData && obj.userData.radius) || 4) * s);
    }
    function zoomAnchor(clientX, clientY, out) {
      mouse.x = (clientX / viewW()) * 2 - 1;
      mouse.y = -(clientY / viewH()) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);
      const hits = raycaster.intersectObjects(worldTargets(), true);
      if (hits.length && hits[0].distance < 9000) return out.copy(hits[0].point);
      const hit = raycaster.ray.intersectPlane(_ecliptic, out);
      if (hit && raycaster.ray.origin.distanceTo(hit) < 9000) return hit;
      const dist = Math.max(camera.position.distanceTo(controls.target), 12);
      return out.copy(raycaster.ray.origin).addScaledVector(raycaster.ray.direction, dist);
    }
    function beginBodyFocus(body) {
      if (!body || guidedTour) return;
      const saved = bodyFocus ? bodyFocus.saved : {
        pos: camera.position.clone(),
        target: controls.target.clone(),
        enabled: viewFly ? viewFly.prevEnabled !== false : controls.enabled !== false,
      };
      viewFly = null;
      const radius = focusRadius(body);
      const dist = Math.max(radius * 5, 2.4);
      releaseOrbit(Math.max(dist, 12));
      controls.minDistance = Math.max(radius * 1.32, 1.4);
      _focusDir.copy(camera.position).sub(body.position);
      if (_focusDir.lengthSq() < 1e-6) _focusDir.set(0.35, 0.28, 0.9);
      _focusDir.normalize();
      bodyFocus = {
        body,
        phase: 'fly',
        t: 0,
        dist,
        saved,
        from: camera.position.clone(),
        fromT: controls.target.clone(),
        dir: _focusDir.clone(),
        lastPos: body.position.clone(),
      };
    }
    function endBodyFocus() {
      if (!bodyFocus) return;
      const saved = bodyFocus.saved;
      const enabled = saved.enabled !== false;
      startViewFly({ pos: saved.pos, target: saved.target });
      if (viewFly) viewFly.prevEnabled = enabled;
      else {
        bodyFocus = null;
        controls.enabled = enabled;
        camera.position.copy(saved.pos);
        controls.target.copy(saved.target);
        controls.update();
      }
    }
    function tickBodyFocus(dt) {
      if (!bodyFocus || !bodyFocus.body) {
        bodyFocus = null;
        return;
      }
      const body = bodyFocus.body;
      _focusDest.copy(body.position);
      if (bodyFocus.phase === 'fly') {
        bodyFocus.t = Math.min(1, bodyFocus.t + dt);
        const e = bodyFocus.t < 1 ? 1 - Math.pow(1 - bodyFocus.t, 3) : 1;
        controls.target.lerpVectors(bodyFocus.fromT, _focusDest, e);
        _focusOff.copy(_focusDest).addScaledVector(bodyFocus.dir, bodyFocus.dist);
        camera.position.lerpVectors(bodyFocus.from, _focusOff, e);
        if (controls._sphericalDelta) controls._sphericalDelta.set(0, 0, 0);
        if (controls._panOffset) controls._panOffset.set(0, 0, 0);
        controls._scale = 1;
        if (bodyFocus.t >= 1) {
          bodyFocus.phase = 'track';
          controls.target.copy(_focusDest);
          camera.position.copy(_focusOff);
          bodyFocus.lastPos = _focusDest.clone();
          controls.update();
        }
        return;
      }
      if (controls.target.distanceTo(bodyFocus.lastPos) > Math.max(focusRadius(body) * 0.2, 0.8)) {
        bodyFocus = null;
        return;
      }
      _focusOff.copy(_focusDest).sub(bodyFocus.lastPos);
      camera.position.add(_focusOff);
      controls.target.copy(_focusDest);
      bodyFocus.lastPos.copy(_focusDest);
    }
    function onViewPresetClick(e) {
      const node = e.target && e.target.closest && e.target.closest('[data-reset]');
      if (!node) return;
      e.preventDefault();
      if (node.hasAttribute('data-reset')) {
        startViewFly({
          pos: new THREE.Vector3(0, 100, 290),
          target: new THREE.Vector3(),
        });
      }
    }
    document.addEventListener('click', onViewPresetClick, true);
    function frameDefault() {
      const radius = Math.max(neptune.userData.orbitRadius || 80, 80) * 1.14;
      const dist = viewDistanceFor(radius);
      camera.position.set(dist * 0.46, dist * 0.78, dist * 0.42);
      controls.target.set(0, 0, 0);
      controls.update();
    }
    function fitFullSystem() {
      const radius = Math.max(
        neptune.userData.orbitRadius || 0,
        uranus.userData.orbitRadius || 0,
        80,
      ) * 1.42;
      const dist = viewDistanceFor(radius);
      controls.maxDistance = Math.max(controls.maxDistance || 0, dist * 1.45, 2200);
      camera.far = Math.max(camera.far, dist * 4, 12000);
      camera.updateProjectionMatrix();
      if (viewFly) controls.enabled = viewFly.prevEnabled !== false;
      viewFly = null;
      camera.position.set(dist * 0.46, dist * 0.78, dist * 0.42);
      controls.target.set(0, 0, 0);
      controls.update();
      if (scene.fog) scene.fog.density = Math.min(0.0004, 0.42 / Math.max(dist, 1));
    }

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
        const neptuneSpan = orbitOf(30.07);
        const camReach = Math.max(camera.position.length(), neptuneSpan);
        camera.far = Math.max(980000, camReach * 4, neptuneSpan * 10);
        camera.updateProjectionMatrix();
        controls.maxDistance = Math.max(1200 + t * 2200, (3000 + orbitOf(80) * 1.2) * 0.85);
        controls.minDistance = 1.5;
        if (scene.fog) scene.fog.density = Math.min(0.00042, 0.48 / Math.max(camReach, neptuneSpan, 1));
      } catch (e) {}
      if (t >= 0.72 && !guidedTour) fitFullSystem();
    }
    globalThis.__dogelonSetUniverseScale = applyUniverseScale;
    applyUniverseScale(universeScaleT);

    let running = true;
    let viewPaused = false;
    globalThis.__dogelonMissionStop = () => {
      running = false;
      document.removeEventListener('click', onViewPresetClick, true);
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
        else controls.enabled = guidedTour ? false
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
          renderer.setPixelRatio(viewPixelRatio());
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

    function fleetRadius(ud, angle) {
      if (ud.mode === 'ellipse') {
        const e = ud.ecc || 0.5;
        const a = ud.semi || ud.radius || 8;
        return a * (1 - e * e) / (1 + e * Math.cos(angle));
      }
      return ud.radius || 8;
    }
    function fleetOffset(ud, angle, out) {
      const radius = fleetRadius(ud, angle);
      const inc = ud.inc || 0;
      const node = ud.node || 0;
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      const ci = Math.cos(inc);
      const si = Math.sin(inc);
      const cn = Math.cos(node);
      const sn = Math.sin(node);
      out.set(
        radius * (cn * c - sn * s * ci),
        radius * (s * si),
        radius * (sn * c + cn * s * ci)
      );
      return out;
    }
    const _fleetPos = new THREE.Vector3();
    const _fleetAhead = new THREE.Vector3();
    const _fleetFwd = new THREE.Vector3();
    const _fleetAway = new THREE.Vector3();
    const _fleetX = new THREE.Vector3();
    const _fleetY = new THREE.Vector3();
    const _fleetZ = new THREE.Vector3();
    const _fleetM = new THREE.Matrix4();
    const _moonLocal = new THREE.Vector3();
    const _moonToward = new THREE.Vector3();
    const _moonAxis = new THREE.Vector3(1, 0, 0);
    const _earthAway = new THREE.Vector3();
    function tickFleetCraft(obj, earthPos, dt) {
      const ud = obj.userData;
      if (!ud) return;
      ud.angle = (ud.angle || 0) + (ud.speed || 0) * dt;
      fleetOffset(ud, ud.angle, _fleetPos);
      _fleetPos.add(earthPos);
      obj.position.copy(_fleetPos);
      if (ud.mode === 'geo') {
        _fleetZ.copy(earthPos).sub(_fleetPos);
        if (_fleetZ.lengthSq() > 1e-8) {
          _fleetZ.normalize();
          _fleetX.crossVectors(_fleetY.set(0, 1, 0), _fleetZ);
          if (_fleetX.lengthSq() < 1e-6) _fleetX.set(1, 0, 0);
          _fleetX.normalize();
          _fleetY.crossVectors(_fleetZ, _fleetX).normalize();
          obj.quaternion.setFromRotationMatrix(_fleetM.makeBasis(_fleetX, _fleetY, _fleetZ));
        }
      } else {
        fleetOffset(ud, ud.angle + 0.05, _fleetAhead);
        _fleetFwd.copy(_fleetAhead).sub(fleetOffset(ud, ud.angle, _fleetAway));
        _fleetAway.copy(_fleetPos).sub(earthPos);
        if (_fleetFwd.lengthSq() > 1e-8 && _fleetAway.lengthSq() > 1e-8) {
          _fleetFwd.normalize();
          _fleetAway.normalize();
          if (ud.along === 'z') {
            _fleetZ.copy(_fleetFwd);
            _fleetY.copy(_fleetAway);
            _fleetX.crossVectors(_fleetY, _fleetZ);
            if (_fleetX.lengthSq() < 1e-6) _fleetX.set(1, 0, 0);
            _fleetX.normalize();
            _fleetY.crossVectors(_fleetZ, _fleetX).normalize();
          } else {
            _fleetX.copy(_fleetFwd);
            _fleetZ.crossVectors(_fleetX, _fleetAway);
            if (_fleetZ.lengthSq() < 1e-6) _fleetZ.set(0, 0, 1);
            _fleetZ.normalize();
            _fleetY.crossVectors(_fleetZ, _fleetX).normalize();
          }
          obj.quaternion.setFromRotationMatrix(_fleetM.makeBasis(_fleetX, _fleetY, _fleetZ));
        }
      }
      const near = 1 - THREE.MathUtils.smoothstep(
        camera.position.distanceTo(earthPos),
        ud.nearIn || 46,
        ud.nearOut || 118
      );
      obj.visible = near > 0.05;
      if (obj.visible) obj.scale.setScalar((ud.baseScale || 0.5) * (0.5 + 0.5 * near));
    }

    function animate() {
      if (!running || viewPaused || document.hidden) return;
      requestAnimationFrame(animate);
      let dt;
      try {
      dt = Math.min(clock.getDelta(), 0.05);

      // Orbit planets from the real UTC Julian day. No simulated fast-forward.
      const nowMs = Date.now();
      const jdNow = simJulianDay(nowMs);
      if (!animate._skyClockAt || nowMs - animate._skyClockAt > 1000) {
        animate._skyClockAt = nowMs;
        const skyEl = document.getElementById('skyClock');
        if (skyEl) {
          skyEl.textContent = new Date(nowMs).toLocaleString('en-GB', {
            month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC',
          }) + ' UTC';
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
        if (p.userData.spinG && p.userData.rot && p.userData.poleRa) {
          const d = jdNow - JD_J2000;
          const w = p.userData.rot.W0 + p.userData.rot.Wdot * d;
          p.userData.spinG.rotation.y = spinForPrimeMeridian(p.userData.poleRa[0], p.userData.poleRa[1], w);
        } else if (p.userData.tiltG) {
          p.userData.tiltG.rotation.y += (p.userData.spin || 0.35) * dt;
        }
        if (p.userData.clouds) {
          p.userData.clouds.rotation.y += dt * 0.0006;
          const cloudFar = camera.position.distanceTo(p.position) > Math.max(140, (p.userData.radius || 1) * 26);
          const cGeo = cloudFar ? p.userData.clouds.userData.geoLo : p.userData.clouds.userData.geoHi;
          if (cGeo && p.userData.clouds.geometry !== cGeo) p.userData.clouds.geometry = cGeo;
        }
        const body = p.userData.mesh;
        if (body && body.userData.geoLo) {
          const far = camera.position.distanceTo(p.position) > Math.max(110, (p.userData.radius || 1) * 20);
          const next = far ? body.userData.geoLo : body.userData.geoHi;
          if (body.geometry !== next) body.geometry = next;
        }
      });

      // Sun — slow photosphere spin, living corona (not a balloon pulse)
      const tSun = performance.now() * 0.001;
      if (sunCore) sunCore.rotation.y += dt * 0.045;
      try { dressed.tick(performance.now() / 1000, camera, !!guidedTour); } catch (e) {}
      if (sunGroup.userData.photoMat && sunGroup.userData.photoMat.uniforms) {
        sunGroup.userData.photoMat.uniforms.uTime.value = tSun;
      }
      if (sunCoronaMat && sunCoronaMat.uniforms) {
        sunCoronaMat.uniforms.uTime.value = tSun;
      }
      if (sunGroup.userData.halo) {
        const hs = SUN_R * (9.0 + 0.18 * Math.sin(tSun * 0.7));
        sunGroup.userData.halo.scale.set(hs, hs, 1);
      }
      tickProminences(dt);


      {
      // Asteroid belt (instanced + named)
      beltData.forEach((d, i) => {
        d.angle += d.spin * dt * 0.04;
        d.rx += dt * 0.3;
        d.ry += dt * 0.2;
        beltDummy.position.set(Math.cos(d.angle) * d.radius, d.y, Math.sin(d.angle) * d.radius);
        const rockDist = Math.max(camera.position.distanceTo(beltDummy.position), 1);
        beltDummy.scale.setScalar(Math.max(d.size, Math.min(apparentRadius(rockDist, 2.4), d.size * 7)));
        beltDummy.rotation.set(d.rx, d.ry, 0);
        beltDummy.updateMatrix();
        beltInst.setMatrixAt(i, beltDummy.matrix);
      });
      beltInst.instanceMatrix.needsUpdate = true;
      if (beltDust && beltDust.material) {
        beltDust.material.size = Math.max(0.45, Math.min(camera.position.length() * 0.00028, 1.6));
      }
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

      const kuiperArr = kuiper.mesh.geometry.attributes.position.array;
      for (let i = 0; i < kuiper.data.length; i++) {
        const d = kuiper.data[i];
        d.angle += d.spin * dt;
        const i3 = i * 3;
        const c = Math.cos(d.angle);
        const s = Math.sin(d.angle);
        kuiperArr[i3] = c * d.radius;
        kuiperArr[i3 + 1] = s * d.radius * Math.sin(d.inc) + d.y;
        kuiperArr[i3 + 2] = s * d.radius;
      }
      kuiper.mesh.geometry.attributes.position.needsUpdate = true;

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
      if (kuiperDust) spinDust(kuiperDust);
      spinDust(zodiDust);
      }

      _earthAway.copy(earth.position);
      if (_earthAway.lengthSq() > 1e-8) _earthAway.normalize();
      jwst.position.copy(earth.position).addScaledVector(_earthAway, 34);
      jwst.position.y += 4;
      jwst.lookAt(0, 0, 0);
      const jNear = 1 - THREE.MathUtils.smoothstep(camera.position.distanceTo(earth.position), 58, 190);
      jwst.visible = jNear > 0.05;
      if (jwst.visible) jwst.scale.setScalar(0.85 * (0.5 + 0.5 * jNear));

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
      const hang = hubble.userData.angle;
      const hr = hubble.userData.radius;
      const hinc = 0.48;
      hubble.position.set(
        earth.position.x + Math.cos(hang) * hr,
        earth.position.y + Math.sin(hang) * Math.sin(hinc) * hr,
        earth.position.z + Math.sin(hang) * Math.cos(hinc) * hr
      );
      hubble.lookAt(earth.position);
      const hNear = 1 - THREE.MathUtils.smoothstep(camera.position.distanceTo(earth.position), 58, 190);
      hubble.visible = hNear > 0.05;
      if (hubble.visible) hubble.scale.setScalar(0.62 * (0.55 + 0.45 * hNear));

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

      {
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
        if (ud.ionTail && ud.dustTail) {
          const heat = 0.22 + 0.78 * THREE.MathUtils.smoothstep(18, 1.2, ud.au || 12);
          ud.ionTail.scale.set(1, 1, 0.4 + heat * 1.7);
          ud.dustTail.scale.set(1, 1, 0.32 + heat * 1.15);
          ud.ionTail.material.opacity = 0.1 + heat * 0.38;
          ud.dustTail.material.opacity = 0.08 + heat * 0.26;
          if (ud.coma) ud.coma.scale.setScalar(0.65 + heat * 0.7);
        }
      });
      }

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

      const earthPos = earth.position;
      geoSats.forEach((s) => tickFleetCraft(s, earthPos, dt));

      // Earth night hemisphere faces away from the Sun (origin)
      terminator.position.copy(earth.position);
      terminator.lookAt(0, 0, 0);
      terminator.rotateY(Math.PI);

      // Moons (no drawn orbit rings — space doesn't have those)
      moons.forEach((m) => {
        const ud = m.userData;
        const parent = ud.parent;
        if (!parent) return;
        const p = parent.position;
        if (ud.orbit && ud.orbit.M0_deg != null) {
          moonSceneOffset(ud.orbit, jdNow, ud.radius, _moonOff);
          m.position.copy(p).add(_moonOff);
          if (ud.locked) {
            _moonToward.copy(p).sub(m.position);
            if (_moonToward.lengthSq() > 1e-8) {
              m.quaternion.setFromUnitVectors(_moonAxis, _moonToward.normalize());
            }
          }
        } else if (ud.orbit) {
          const d = jdNow - JD_J2000;
          const o = ud.orbit;
          const ang = (o.L0 + o.n * d) * Math.PI / 180;
          const inc = (o.i || 0) * Math.PI / 180;
          const node = ((o.node || 0) + (o.nodedot || 0) * d) * Math.PI / 180;
          const radius = ud.radius;
          if (o.frame === 'ecliptic') {
            const u = ang - node;
            const cosi = Math.cos(inc);
            const sini = Math.sin(inc);
            const cosO = Math.cos(node);
            const sinO = Math.sin(node);
            const cosu = Math.cos(u);
            const sinu = Math.sin(u);
            const xe = radius * (cosO * cosu - sinO * sinu * cosi);
            const ye = radius * (sinO * cosu + cosO * sinu * cosi);
            const ze = radius * sinu * sini;
            m.position.set(p.x + xe, p.y + ze, p.z + ye);
          } else {
            const lx = Math.cos(ang) * radius;
            const ly = Math.sin(ang) * Math.sin(inc) * radius;
            const lz = Math.sin(ang) * Math.cos(inc) * radius;
            const cn = Math.cos(node);
            const sn = Math.sin(node);
            const local = _moonLocal.set(lx * cn - lz * sn, ly, lx * sn + lz * cn);
            const q = parent.userData.poleQuat;
            if (q) local.applyQuaternion(q);
            m.position.copy(p).add(local);
          }
          if (ud.locked) {
            _moonToward.copy(p).sub(m.position);
            if (_moonToward.lengthSq() > 1e-8) {
              m.quaternion.setFromUnitVectors(_moonAxis, _moonToward.normalize());
            }
          }
        } else if (ud.ephemerisMoon) {
          const moonL = wrap360(218.3164477 + 13.17639648 * (jdNow - JD_J2000));
          ud.angle = moonL * Math.PI / 180;
          m.position.set(
            p.x + Math.cos(ud.angle) * ud.radius,
            p.y + Math.sin(ud.angle) * (ud.tilt || 0),
            p.z + Math.sin(ud.angle) * ud.radius
          );
        } else {
          ud.angle += ud.speed * dt * 0.15;
          m.position.set(
            p.x + Math.cos(ud.angle) * ud.radius,
            p.y + Math.sin(ud.angle) * (ud.tilt || 0),
            p.z + Math.sin(ud.angle) * ud.radius
          );
          m.rotation.y += dt * 0.4;
        }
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

      tickFleetCraft(station, earthPos, dt);
      tickFleetCraft(tiangong, earthPos, dt);
      try {
        if (mro) tickFleetCraft(mro, mars.position, dt);
        if (maven) tickFleetCraft(maven, mars.position, dt);
        const marsClose = camera.position.distanceTo(mars.position) < 48;
        if (perseveranceMarker) perseveranceMarker.visible = marsClose;
        if (curiosityMarker) curiosityMarker.visible = marsClose;
      } catch (err) {
        console.warn('mars craft skip', err);
      }
      satellites.forEach((s) => tickFleetCraft(s, earthPos, dt));
      const earthNear = 1 - THREE.MathUtils.smoothstep(camera.position.distanceTo(earthPos), 70, 280);
      starShell.visible = earthNear > 0.05;
      if (starShell.visible) {
        for (let i = 0; i < linkData.length; i++) {
          const d = linkData[i];
          d.angle += d.speed * dt;
          const cosI = Math.cos(d.inc);
          const sinI = Math.sin(d.inc);
          const cosN = Math.cos(d.node);
          const sinN = Math.sin(d.node);
          const ca = Math.cos(d.angle);
          const sa = Math.sin(d.angle);
          const x = d.radius * (ca * cosN - sa * sinN * cosI);
          const y = d.radius * sa * sinI;
          const z = d.radius * (ca * sinN + sa * cosN * cosI);
          const i3 = i * 3;
          linkPos[i3] = earthPos.x + x;
          linkPos[i3 + 1] = earthPos.y + y;
          linkPos[i3 + 2] = earthPos.z + z;
        }
        linkGeo.attributes.position.needsUpdate = true;
      }

      {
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
        if (sunCoronaMat && sunCoronaMat.uniforms) sunCoronaMat.uniforms.uBoost.value = 1;
        if (sunInner && sunInner.material) sunInner.material.opacity = 0.1;
        if (sunLight) sunLight.intensity = 8.4 + 0.08 * Math.sin(auroraPulse * 0.35);
      } catch (e) {}
      }

      // Rockets — buys, sells and burns in flight
      function fitRocketScale(rocket, ud) {
        if (ud.state === 'landing' || ud.state === 'immolating') return;
        const dist = camera.position.distanceTo(rocket.position);
        const base = ud.isBig ? 0.95 : 0.7;
        const boost = Math.min(1.45, Math.max(1, dist / 280));
        rocket.scale.setScalar(base * boost);
      }
      for (let i = rockets.length-1; i >= 0; i--) {
        const rocket = rockets[i];
        const ud = rocket.userData;
        if (ud.exhaustOuter && ud.exhaust) ud.exhaustOuter.visible = !!ud.exhaust.visible;

        if (ud.burn) {
          fitRocketScale(rocket, ud);
          const sunPos = sunGroup.position;
          if (ud.state === 'fueling') {
            ud.fuel += dt * 0.7;
            if (ud.fuel >= 1) {
              ud.state = 'flying';
              ud.exhaust.visible = true;
              if (ud.exhaustCore) ud.exhaustCore.visible = true;
              ud.particles.start();
              playLaunchSound(false, ud.isBig);
            }
          } else if (ud.state === 'flying') {
            const to = sunPos.clone().sub(rocket.position);
            const dist = to.length();
            const speed = ud.isBig ? 16 : 24;
            if (dist < SUN_R * 1.12) {
              ud.state = 'immolating';
              ud.burnT = 0;
            } else {
              rocket.position.addScaledVector(to.normalize(), Math.min(speed * dt, dist));
              rocket.lookAt(sunPos);
              rocket.rotateX(Math.PI / 2);
              if (ud.trail && ud.trailPts) {
                const n = ud.trailN || 8;
                ud.trailPts.push(rocket.position.clone());
                if (ud.trailPts.length > n) ud.trailPts.shift();
                const arr = ud.trail.geometry.attributes.position.array;
                const last = ud.trailPts[ud.trailPts.length - 1];
                for (let k = 0; k < n; k++) {
                  const p = ud.trailPts[Math.min(k, ud.trailPts.length - 1)] || last;
                  arr[k * 3] = p.x; arr[k * 3 + 1] = p.y; arr[k * 3 + 2] = p.z;
                }
                ud.trail.geometry.attributes.position.needsUpdate = true;
              }
            }
            const near = 1 - Math.min(1, dist / 70);
            if (ud.burnGlow) {
              ud.burnGlow.visible = near > 0.08;
              ud.burnGlow.material.opacity = near * 0.9;
              const s = 1.6 + near * 5;
              ud.burnGlow.scale.set(s, s, 1);
            }
            if (ud.exhaust) {
              const flick = 0.9 + Math.random() * 0.35;
              ud.exhaust.scale.set(1, flick, 1);
              ud.exhaust.material.opacity = 0.7;
            }
            ud.particles.update(dt);
          } else if (ud.state === 'immolating') {
            ud.burnT = (ud.burnT || 0) + dt;
            const u = Math.min(1, ud.burnT / 1.3);
            const base = ud.isBig ? 0.86 : 0.58;
            rocket.scale.setScalar(Math.max(0.02, base * (1 - u * 0.97)));
            rocket.position.lerp(sunPos, 1 - Math.exp(-dt * 2.6));
            if (ud.exhaust) {
              ud.exhaust.visible = true;
              ud.exhaust.scale.set(1 + u * 5, 1.6 + u * 6, 1 + u * 5);
              ud.exhaust.material.color.setHex(u > 0.5 ? 0xffe7a3 : 0xff4a00);
              ud.exhaust.material.opacity = 0.95;
            }
            if (ud.exhaustCore) {
              ud.exhaustCore.visible = true;
              ud.exhaustCore.scale.y = 1.2 + u * 2;
            }
            if (ud.burnGlow) {
              ud.burnGlow.visible = true;
              ud.burnGlow.material.opacity = Math.sin(Math.min(1, u) * Math.PI);
              const s = 3 + u * 10;
              ud.burnGlow.scale.set(s, s, 1);
            }
            ud.particles.update(dt);
            if (ud.burnT > 1.3) {
              ud.particles.stop();
              if (ud.trail) {
                scene.remove(ud.trail);
                ud.trail.geometry.dispose();
                ud.trail.material.dispose();
              }
              scene.remove(rocket);
              rockets.splice(i, 1);
            }
          }
          continue;
        }

        fitRocketScale(rocket, ud);
        if (ud.state === 'fueling') {
          ud.fuel += dt * 0.7;
          if (ud.fuel >= 1) {
            ud.state = 'flying';
            ud.exhaust.visible = true;
            if (ud.exhaustCore) ud.exhaustCore.visible = true;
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
          const center = getPlanetWorldPos(destPlanet);
          const lift = (destPlanet.userData.radius || 4.6) + 1.7;

          if (ud.curve) {
            let pos = ud.curve.getPoint(t);
            const fromPath = pos.clone().sub(center);
            if (fromPath.lengthSq() < 1e-4) fromPath.set(0, 1, 0);
            const dest = center.clone().addScaledVector(fromPath.normalize(), lift);
            if (t > 0.72) {
              const w = (t - 0.72) / 0.28;
              const ease = w * w * (3 - 2 * w);
              pos = pos.clone().lerp(dest, ease);
            }
            rocket.position.copy(pos);

            if (ud.trail && ud.trailPts) {
              const n = ud.trailN || 8;
              ud.trailPts.push(pos.clone());
              if (ud.trailPts.length > n) ud.trailPts.shift();
              const arr = ud.trail.geometry.attributes.position.array;
              const last = ud.trailPts[ud.trailPts.length - 1];
              for (let k = 0; k < n; k++) {
                const p = ud.trailPts[Math.min(k, ud.trailPts.length - 1)] || last;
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
            const flick = 0.85 + Math.random() * 0.3;
            ud.exhaust.scale.set(1, flick, 1);
            ud.exhaust.material.opacity = 0.62 + Math.random() * 0.2;
          }
          if (ud.exhaustCore) {
            ud.exhaustCore.visible = true;
            ud.exhaustCore.scale.y = 0.75 + Math.random() * 0.4;
          }
          ud.particles.update(dt);

          if (ud.progress >= 1) {
            ud.state = 'landing';
            ud.landT = 0;
            if (ud.legs) for (const leg of ud.legs) leg.visible = true;
          }
        } else if (ud.state === 'landing') {
          ud.landT = (ud.landT || 0) + dt;
          const planet = ud.returning ? earth : mars;
          const center = planet.position;
          const away = rocket.position.clone().sub(center);
          if (away.lengthSq() < 1e-6) away.set(0, 1, 0);
          away.normalize();
          const pad = center.clone().addScaledVector(away, (planet.userData.radius || 4.6) + 1.2);
          rocket.position.lerp(pad, 1 - Math.exp(-dt * 2.6));
          rocket.lookAt(rocket.position.clone().add(away));
          rocket.rotateX(Math.PI / 2);
          if (ud.legs) for (const leg of ud.legs) leg.visible = true;
          if (ud.exhaust) {
            ud.exhaust.visible = true;
            const flick = 1.05 + Math.random() * 0.35;
            ud.exhaust.scale.set(1.15, flick, 1.15);
            ud.exhaust.material.opacity = 0.88;
          }
          if (ud.exhaustCore) {
            ud.exhaustCore.visible = true;
            ud.exhaustCore.scale.y = 1.05 + Math.random() * 0.35;
          }
          ud.particles.update(dt);
          if (ud.landT > (ud.isBig ? 1.45 : 0.9)) {
            ud.particles.stop();
            if (ud.trail) {
              scene.remove(ud.trail);
              ud.trail.geometry.dispose();
              ud.trail.material.dispose();
            }
            scene.remove(rocket);
            rockets.splice(i, 1);
          }
        }
      }

      holdBodySizes();
      tickGuidedTour(dt);
      tickMarsFly();
      if (bodyFocus) tickBodyFocus(dt);
      if (viewFly) tickViewFly(dt);
      else if (!(bodyFocus && bodyFocus.phase === 'fly') && !guidedTour) controls.update();
      if (pickSpheres) {
        for (let i = 0; i < pickSpheres.length; i++) {
          const p = pickSpheres[i];
          p.mesh.visible = camera.position.distanceTo(p.body.position) > p.radius * 3.2;
        }
      }
      renderer.render(scene, camera);
      } catch (err) {
        console.warn('frame skip', err);
      }
    }
    const dressed = dressSystem(scene, BASE + 'worlds/', { sun: sunGroup, sunMesh: sunCore, sunR: SUN_R, bodies: [...moons, ...namedBelt], named: [earth, mars, sunGroup, venus, mercury, jupiter, saturn, uranus, neptune], board });
    globalThis.__dogelonBusy = dressed.hold;
    animate();

    const fitBoard = () => {
      if (viewPaused) return;
      camera.aspect = viewW() / viewH();
      // The screens cover the bottom of the board, so lift the middle of the view above them.
      const bank = document.querySelector('.bank');
      camera.setViewOffset(viewW(), viewH(), 0, Math.min((bank?.offsetHeight || 0) * 0.5, viewH() * 0.24), viewW(), viewH());
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(viewPixelRatio());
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
        if (el) {
          if (n > 0) {
            el.innerHTML = `${n.toLocaleString()}`;
          } else {
            el.textContent = 'Waiting';
          }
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
    let feedSeen = false;
    const openedAt = Date.now();
    let tapeWatermark = 0;
    const primedSources = new Set();
    const burnLaunchQ = [];
    function queueBurnLaunch(data) {
      const id = tradeKey(data);
      if (id && burnLaunchQ.some((row) => tradeKey(row) === id)) return;
      burnLaunchQ.push(data);
      burnLaunchQ.sort((a, b) => Number(b.amount) - Number(a.amount));
      if (burnLaunchQ.length > 20) burnLaunchQ.length = 20;
    }
    function pumpBurnLaunches() {
      if (!burnLaunchQ.length) return;
      let flying = 0;
      for (const rocket of rockets) {
        if (rocket.userData && rocket.userData.burn) flying++;
      }
      if (flying >= 3) return;
      spawnRocket(burnLaunchQ.shift(), false);
    }

    function tradeKey(t) {
      const blob = `${t.tx || ''} ${t.link || ''} ${t.id || ''} ${t.hash || ''}`;
      const m = blob.match(/0x[a-fA-F0-9]{64}/);
      if (m) return m[0].toLowerCase();
      const id = String(t.id || '').toLowerCase().replace(/\s/g, '');
      if (id.length >= 6) return id;
      const h = String(t.hash || '').toLowerCase().replace(/…/g, '').replace(/\s/g, '');
      if (h.length >= 8) return h;
      const ms = Date.parse(t.time);
      const bucket = Number.isFinite(ms) ? Math.round(ms / 1000) : String(t.time || '');
      return `${t.source || ''}|${t.kind}|${Math.round(Number(t.amount) || 0)}|${bucket}`.toLowerCase();
    }
    function strongTradeId(t) {
      const id = String(t.id || '').toLowerCase();
      const tail = id.replace(/^[a-z0-9]+-/, '');
      const ms = Date.parse(t.time);
      if (!tail || tail.length < 4) return '';
      if (Number.isFinite(ms) && Math.abs(Number(tail) - ms) < 5) return '';
      return id;
    }
    const recentPrints = [];
    function markSeen(t) {
      const keys = [];
      const push = (v) => {
        const s = String(v || '').toLowerCase().trim();
        if (s.length >= 6) keys.push(s);
      };
      push(tradeKey(t));
      push(t.id);
      push(t.tx);
      const ms = Date.parse(t.time) || 0;
      const src = String(t.source || '').toLowerCase();
      const kind = t.kind === 'sell' ? 'sell' : t.kind === 'burn' ? 'burn' : 'buy';
      const amt = Math.round(Number(t.amount) || 0);
      const sid = strongTradeId(t);
      let fresh = keys.length ? !keys.some((k) => seenLiveIds.has(k)) : true;
      if (fresh) {
        for (const prev of recentPrints) {
          if (prev.src !== src || prev.kind !== kind || prev.amt !== amt) continue;
          if (!ms || !prev.ms || Math.abs(prev.ms - ms) > 1500) continue;
          if (sid && prev.sid && sid !== prev.sid) continue;
          fresh = false;
          break;
        }
      }
      for (const k of keys) seenLiveIds.add(k);
      if (seenLiveIds.size > 5000) seenLiveIds.delete(seenLiveIds.values().next().value);
      recentPrints.push({ src, kind, amt, ms, sid });
      if (recentPrints.length > 240) recentPrints.splice(0, recentPrints.length - 240);
      return fresh;
    }
    function tradeMs(t) {
      const ms = Date.parse(t.time);
      return Number.isFinite(ms) ? ms : 0;
    }
    function isStaleTape(t) {
      const ms = tradeMs(t);
      // Old burns stay on the Burns board. They must not replay as a fresh tape print.
      if (t.kind === 'burn') return !ms || ms < Date.now() - 2 * 60 * 1000;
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
      { id: 'MEXC', name: 'MEXC', title: 'MEXC spot book', color: '#147BFC' },
      { id: 'Gate', name: 'Gate', title: 'Gate.io spot book', color: '#17E6A1' },
      { id: 'KuCoin', name: 'KuCoin', title: 'KuCoin spot book', color: '#23CD78' },
      { id: 'LBank', name: 'LBank', title: 'LBank spot book', color: '#1BB0FF' },
      { id: 'HTX', name: 'HTX', title: 'HTX (Huobi) spot book', color: '#4C8DFF' },
      { id: 'BingX', name: 'BingX', title: 'BingX spot book', color: '#7AA2FF' },
      { id: 'CRO', name: 'Crypto.com', title: 'Crypto.com ELON/USD book. Cronos chain swaps are counted inside DEX.', color: '#7EC8FF' },
      { id: 'DEX', name: 'DEX', title: 'Ethereum, Base, Cronos, and the other non-Solana pools', color: '#FF6B35' },
      { id: 'Birdeye', name: 'Birdeye', title: 'Birdeye: every Solana pool', color: '#14F195' },
    ];
    let venueBooks = {};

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
      const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&', '<': '<', '>': '>', '"': '"', "'": '&#39;' }[c]));
      const known = new Set(HEALTH_VENUES.map((v) => v.id));
      const extras = Object.keys(venueBooks)
        .filter((id) => !known.has(id) && (Number(venueBooks[id]?.vol) > 0 || Number(venueBooks[id]?.buys) > 0 || Number(venueBooks[id]?.sells) > 0))
        .map((id) => ({ id, name: id, title: id + ' 24h book', color: '#9aa3b5' }));
      const lamps = [];
      box.innerHTML = [...HEALTH_VENUES, ...extras].map((v) => {
        let on = false;
        if (v.id === 'DEX') on = now - lastDexOk < 18000;
        else if (v.id === 'Birdeye') on = onTape.has('Birdeye') || Number(venueBooks.Birdeye?.vol) > 0;
        else {
          const last = ticks?.get(v.id) || 0;
          const wsLive = conn.has(v.id) && last > 0 && now - last < 50000;
          on = wsLive || onTape.has(v.id);
        }
        const book = venueBooks[v.id] || {};
        const vol = Number(book.vol) || 0;
        const buys = Number(book.buys) || 0;
        const sells = Number(book.sells) || 0;
        const sideKnown = buys > 0 || sells > 0;
        const hasBook = vol > 0 || sideKnown;
        const quiet = !on && !hasBook;
        lamps.push(`<span class="lamp${on ? ' on' : ''}" title="${esc(v.title)}">${esc(v.name)}</span>`);
        return `<tr class="${on ? 'on' : 'off'}${quiet ? ' quiet' : ''}" title="${esc(v.title)}">
          <td class="name"><i class="dot"></i>${esc(v.name)}</td>
          <td class="num">${vol >= 0.01 ? formatUsd(vol) : '—'}</td>
          <td class="num buy">${sideKnown ? buys.toLocaleString() : '—'}</td>
          <td class="num sell">${sideKnown ? sells.toLocaleString() : '—'}</td>
        </tr>`;
      }).join('');
      const row = document.getElementById('lamps');
      if (row) row.innerHTML = lamps.slice(0, 9).join('');
    }

    function paintLiveMode() {
      paintHealth();
      const ws = cexSockets?.connected?.size
        ? [...cexSockets.connected].join(', ')
        : '';
      const mode = liveMode({
        feedSeen,
        liveTx: liveTxCount > 0,
        lastPrint: !!lastPrintAt,
        waiting: !!ws,
        primed: historyPrimed,
      });
      if (!modeEl) return;
      const dot = mode === 'Connecting' ? '' : ' on';
      modeEl.innerHTML = `<span class="mc-dot${dot}"></span>${mode}`;
    }

    function flushSpawnQ() {
      if (viewPaused) return;
      if (!spawnQ.length) return;
      if (rockets.length >= 9) {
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
    spawnFlushTimer = setInterval(() => {
      flushSpawnQ();
      pumpBurnLaunches();
    }, 180);

    const topPrintsMap = new Map();
    let weeklyBurns = [];
    let olderBurns = [];
    let lastBurn = null;
    function paintLastBurn() {
      const el = document.getElementById('lastBurnLine');
      if (el) el.textContent = '';
    }
    function burnsInWindow(rows, weekOnly) {
      const seen = new Set();
      const out = [];
      for (const r of rows || []) {
        if (!r || r.kind === 'buy' || r.kind === 'sell') continue;
        const id = String(r.tx || r.id || r.hash || '');
        if (id && seen.has(id)) continue;
        const ms = Date.parse(r.time);
        if (!Number.isFinite(ms) || ms > Date.now() + 12e4) continue;
        if (weekOnly && Date.now() - ms > 7 * 24 * 60 * 60 * 1000) continue;
        if (!(Number(r.amount) >= 1)) continue;
        if (id) seen.add(id);
        out.push(r);
      }
      out.sort((a, b) => weekOnly
        ? (b.amount - a.amount || Date.parse(b.time) - Date.parse(a.time))
        : (Date.parse(b.time) - Date.parse(a.time)));
      return out;
    }
    function paintWeeklyBurns() {
      const weekRows = burnsInWindow(weeklyBurns, true);
      const weekIds = new Set(weekRows.map((r) => String(r.tx || r.id || r.hash || '')));
      const earlierRows = burnsInWindow(olderBurns, false).filter((r) => {
        const id = String(r.tx || r.id || r.hash || '');
        return id && !weekIds.has(id);
      });
      const scope = document.getElementById('burnsScope');
      const earlierLabel = document.getElementById('burnsEarlier');
      const earlierList = document.getElementById('olderBurnsList');
      if (weekRows.length) {
        if (scope) scope.textContent = 'This week';
        paintPrintRows(document.getElementById('topBurnsList'), weekRows.slice(0, 5), 'No burns this week');
        const showEarlier = earlierRows.length > 0;
        if (earlierLabel) earlierLabel.hidden = !showEarlier;
        if (earlierList) {
          earlierList.hidden = !showEarlier;
          if (showEarlier) paintPrintRows(earlierList, earlierRows.slice(0, 3), '');
        }
        return;
      }
      const rows = burnsInWindow(olderBurns, false);
      if (scope) scope.textContent = rows.length ? 'None this week · latest' : 'This week';
      paintPrintRows(document.getElementById('topBurnsList'), rows.slice(0, 5), 'No burns this week');
      if (earlierLabel) earlierLabel.hidden = true;
      if (earlierList) earlierList.hidden = true;
    }
    function chainName(src) {
      const id = String(src || '').replace(/^DEX-/, '');
      if (id === 'SOL') return 'Solana';
      if (id === 'BASE') return 'Base';
      if (id === 'ETH') return 'Ethereum';
      if (id === 'POL') return 'Polygon';
      if (id === 'BSC') return 'BNB';
      if (id === 'CRO') return 'Cronos';
      return shortVenue(id);
    }
    function topPrintKey(t) {
      const k = tradeKey(t);
      const kind = t.kind === 'sell' ? 'sell' : 'buy';
      return k ? `${kind}|${k}` : `${kind}|${t.source || ''}|${t.amount}|${t.time || ''}`;
    }
    function shortVenue(src) {
      return String(src || 'DEX')
        .replace(/^DEX-/, '')
        .replace(/Uniswap v3/i, 'UNI3')
        .replace(/Uniswap v2/i, 'UNI')
        .replace(/Uniswap/i, 'UNI')
        .replace(/PancakeSwap/i, 'CAKE')
        .replace(/Gate\.io/i, 'GATE')
        .replace(/KuCoin/i, 'KCS')
        .replace(/Crypto\.com/i, 'CRO')
        .replace(/HTX/i, 'HTX')
        .replace(/MEXC/i, 'MEXC')
        .replace(/Bitget/i, 'BGET')
        .replace(/Bybit/i, 'BYBIT');
    }
    function printHref(r) {
      if (r.link && /^https?:\/\//i.test(r.link)) return r.link;
      const h = String(r.hash || r.id || '');
      if (/^0x[0-9a-fA-F]{64}$/.test(h)) return 'https://etherscan.io/tx/' + h;
      return '';
    }
    function upsertTopPrint(t) {
      if (!t) return;
      const kind = t.kind === 'sell' ? 'sell' : 'buy';
      const amt = Number(t.amount) || 0;
      if (!(amt > 0)) return;
      const ms = Date.parse(t.time);
      if (!Number.isFinite(ms)) return;
      if (Date.now() - ms > 24 * 60 * 60 * 1000) return;
      if (ms > Date.now() + 2 * 60 * 1000) return;
      const id = `${kind}|${tradeKey(t)}`;
      const px = Number(t.price) || Number(window.marketPrice) || 0;
      const usd = Number(t.usd) > 0 ? Number(t.usd) : (px > 0 ? amt * px : 0);
      const next = {
        id,
        kind,
        amount: amt,
        usd,
        source: t.source || 'DEX',
        time: t.time || new Date(ms).toISOString(),
        hash: t.hash,
        link: t.link || printHref(t),
      };
      let slot = id;
      for (const [k, prev] of topPrintsMap) {
        if (sameTopRow(prev, next)) { slot = k; break; }
      }
      const prev = topPrintsMap.get(slot);
      if (prev && prev.amount > next.amount && (prev.usd || 0) >= (next.usd || 0)) {
        if (!prev.link && next.link) prev.link = next.link;
        return;
      }
      if (prev) {
        next.usd = Math.max(next.usd || 0, prev.usd || 0) || next.usd;
        next.link = next.link || prev.link;
        if (slot !== id) topPrintsMap.delete(slot);
      }
      topPrintsMap.set(id, next);
    }
    function sameTopRow(a, b) {
      if (!a || !b || a.kind !== b.kind) return false;
      const ka = tradeKey(a);
      const kb = tradeKey(b);
      if (ka && kb && ka === kb) return true;
      const full = /^0x[a-f0-9]{64}$/.test(ka) ? ka : (/^0x[a-f0-9]{64}$/.test(kb) ? kb : '');
      const other = full === ka ? kb : full === kb ? ka : '';
      if (full && other && other.length >= 10 && full.startsWith(other.slice(0, 8)) && full.endsWith(other.slice(-4))) return true;
      if (full || other) return false;
      if (String(a.source || '').toLowerCase() !== String(b.source || '').toLowerCase()) return false;
      if (Math.round(a.amount) !== Math.round(b.amount)) return false;
      const dt = Math.abs(Date.parse(a.time) - Date.parse(b.time));
      return Number.isFinite(dt) && dt <= 8000;
    }
    function pruneTopPrints() {
      const cutoff = Date.now() - 24 * 60 * 60 * 1000;
      for (const [k, v] of topPrintsMap) {
        const ms = Date.parse(v.time);
        if (!Number.isFinite(ms) || ms < cutoff || ms > Date.now() + 2 * 60 * 1000) topPrintsMap.delete(k);
      }
      for (const kind of ['buy', 'sell']) {
        const rows = [...topPrintsMap.entries()].filter(([, v]) => v.kind === kind);
        const keep = new Set();
        const byUsd = [...rows].sort((a, b) => (b[1].usd || 0) - (a[1].usd || 0) || b[1].amount - a[1].amount);
        const byAmt = [...rows].sort((a, b) => b[1].amount - a[1].amount);
        for (const [k] of byUsd.slice(0, 24)) keep.add(k);
        for (const [k] of byAmt.slice(0, 12)) keep.add(k);
        for (const [k] of rows) if (!keep.has(k)) topPrintsMap.delete(k);
      }
    }
    function paintPrintRows(listEl, rows, empty) {
      if (!listEl) return;
      if (!rows.length) {
        listEl.innerHTML = `<li class="tb-empty">${empty}</li>`;
        return;
      }
      listEl.innerHTML = rows.map((r, i) => {
        const when = r.time ? new Date(r.time).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';
        const href = printHref(r);
        const venueName = chainName(r.source);
        const venue = href
          ? `<a class="tx-link" href="${href}" target="_blank" rel="noopener noreferrer" title="Open transaction">${venueName}${when ? ' · ' + when : ''} ↗</a>`
          : `${venueName}${when ? ' · ' + when : ''}`;
        const usdHtml = `<span class="tb-usd">${usdLabel(r.usd, r.amount)}</span>`;
        const amtHtml = href
          ? `<a class="tx-link tb-amt" href="${href}" target="_blank" rel="noopener noreferrer">${formatAmt(r.amount)}</a>`
          : `<span class="tb-amt">${formatAmt(r.amount)}</span>`;
        return `<li>
          <span class="tb-rank">${i + 1}</span>
          ${amtHtml}
          ${usdHtml}
          <span class="tb-meta">${venue}</span>
        </li>`;
      }).join('');
    }
    function paintTopPrints() {
      pruneTopPrints();
      const all = [];
      for (const row of topPrintsMap.values()) {
        if (!all.some((r) => sameTopRow(r, row))) all.push(row);
      }
      const buys = all.filter((r) => r.kind === 'buy')
        .sort((a, b) => (b.usd || 0) - (a.usd || 0) || b.amount - a.amount)
        .slice(0, 5);
      const sells = all.filter((r) => r.kind === 'sell')
        .sort((a, b) => (b.usd || 0) - (a.usd || 0) || b.amount - a.amount)
        .slice(0, 5);
      try {
        const kept = [];
        for (const kind of ['buy', 'sell']) {
          const rows = [...topPrintsMap.values()].filter((r) => r.kind === kind);
          rows.sort((a, b) => (b.usd || 0) - (a.usd || 0) || b.amount - a.amount);
          kept.push(...rows.slice(0, 24));
        }
        localStorage.setItem('dogelon_top_prints', JSON.stringify(kept));
      } catch (e) {}
      paintPrintRows(document.getElementById('topBuysList'), buys, 'No large buys yet');
      paintPrintRows(document.getElementById('topSellsList'), sells, 'No large sells yet');
      paintWeeklyBurns();
    }

    function ingestTrade(t, spawn) {
      if (isStaleTape(t)) {
        markSeen(t);
        return false;
      }
      if (!markSeen(t)) return false;

      const isDex = isDexSource(t.source);
      const kind = t.kind === 'sell' ? 'sell' : t.kind === 'burn' ? 'burn' : 'buy';
      const amt = Number(t.amount) || 0;
      const usdDirect = Number(t.usd);
      const px = Number(t.price) || Number(window.marketPrice) || 0;
      const usd = usdDirect > 0 ? usdDirect : (px > 0 ? amt * px : 0);
      notePrintTime(t.time);

      if (livePrimed && kind !== 'burn') {
        sessionVolUsd += usd;
      }
      if (kind === 'sell') sessionSells++;
      else if (kind !== 'burn') sessionBuys++;
      const liveEl = document.getElementById('volLive');
      if (livePrimed && liveEl) {
        liveEl.textContent = formatUsd(sessionVolUsd) || '$0';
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

      if (isWhale(amt, usd)) celebrate(kind, amt, t.source || 'DEX', tradeKey(t), usd);

      pushTrade(kind, t.amount, true, t.source || 'DEX', { hash: t.hash, link: t.link, usd });
      if (kind !== 'burn' && (amt >= 5e7 || usd >= 20)) upsertTopPrint({ ...t, amount: amt, usd, kind, time: t.time });
      paintTopPrints();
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

        if (Array.isArray(data.topBuys) && data.topBuys.length) {
          for (const row of data.topBuys) upsertTopPrint({ ...row, kind: row.kind || 'buy' });
        }
        if (Array.isArray(data.topSells) && data.topSells.length) {
          for (const row of data.topSells) upsertTopPrint({ ...row, kind: 'sell' });
        }
        if (Array.isArray(data.topBurns)) {
          const incoming = data.topBurns.filter((row) => row && row.kind !== 'buy' && row.kind !== 'sell');
          weeklyBurns = keepShownBurns([], incoming);
        }
        if (Array.isArray(data.latestBurns)) {
          olderBurns = data.latestBurns.filter((row) => row && row.kind !== 'buy' && row.kind !== 'sell');
        }
        if (data.lastBurn && data.lastBurn.amount) lastBurn = data.lastBurn;

        // Market + combined volume from all venues
        if (data.market) {
          const price = Number(data.market.price || 0);
          const ok = price > 1e-12 && price < 1e-4;
          if (ok) {
            uniswapPx = price;
            paintSpot(price, data.market.change);
          }
          const mvol = Number(data.market.vol || 0);
          const volEl = document.getElementById('vol');
          if (volEl && mvol > 0) volEl.innerHTML = formatUsd(mvol);
          const flowEl = document.getElementById('flow24');
          if (flowEl) {
            const buys = Number(data.market.buys24h || 0);
            const sells = Number(data.market.sells24h || 0);
            flowEl.innerHTML = (buys || sells)
              ? `<span class="buy">${buys.toLocaleString()} buys</span> · <span class="sell">${sells.toLocaleString()} sells</span>`
              : '';
          }
          venueBooks = data.market.byVenue || {};
          paintHealth();
        }
        paintTopPrints();
        if (data.holders) {
          const el = document.getElementById('holders');
          if (el) {
            el.innerHTML = `${Number(data.holders).toLocaleString()}`;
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
        lastDexOk = Date.now();
        for (const t of ordered) {
          const src = t.source || 'DEX';
          const isDex = isDexSource(src);
          const isBurn = t.kind === 'burn';
          const wsFresh = !isDex && !isBurn && wsLive.has(src) && ticks && (Date.now() - (ticks.get(src) || 0) < 25000);
          if (wsFresh) continue;
          const ms = tradeMs(t);
          if (isBurn) {
            const fresh = ms && Date.now() - ms < 20 * 60 * 1000;
            const launch = primedSources.has(src) || fresh;
            if (!ingestTrade(t, false)) continue;
            if (launch) {
              queueBurnLaunch({
                amount: String(t.amount),
                hash: t.hash || t.tx || t.id,
                time: t.time,
                kind: 'burn',
                live: true,
                source: src,
                link: t.link,
              });
            }
            if (ms > tapeWatermark) tapeWatermark = ms;
            newCount++;
            continue;
          }
          if (!primedSources.has(src)) {
            const freshDex = isDex && ms && Date.now() - ms < 180000;
            const freshCex = !isDex && ms && Date.now() - ms < 45000;
            if (!freshDex && !freshCex) {
              markSeen(t);
              if (ms > tapeWatermark) tapeWatermark = ms;
              continue;
            }
          }
          if (isDex && dexSpawned >= 10) continue;
          if (!isDex && cexSpawned >= 8) continue;
          if (!ingestTrade(t, true)) continue;
          if (ms > tapeWatermark) tapeWatermark = ms;
          newCount++;
          if (isDex) dexSpawned++;
          else cexSpawned++;
        }
        for (const t of ordered) primedSources.add(t.source || 'DEX');
        if (!tapeWatermark) tapeWatermark = Date.now();
        historyPrimed = true;
        feedSeen = true;
        livePrimed = true;
        paintHealth();
        paintLiveMode();
      } catch (e) {
        console.warn(e);
        if (!feedSeen) paintLiveMode();
      }
    }

    // Market + holders + trades all from secure /api/live
    try {
      const saved = JSON.parse(localStorage.getItem('dogelon_top_prints') || '[]');
      if (Array.isArray(saved)) {
        for (const row of saved) upsertTopPrint(row);
        paintTopPrints();
      }
    } catch (e) {}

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
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) return;
      if (!running || viewPaused) return;
      try { clock.getDelta(); } catch (e) {}
      animate();
    });

    if (globalThis.__dogelonMissionWantPause) setViewPaused(true);
}
