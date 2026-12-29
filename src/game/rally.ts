// @ts-nocheck
/** Original Dogelon Rocket Rally engine restored from dogelonrocketrally.grok.me, with requested polish. */
import * as Sfx from "./audio";
import { TRACKS as m, type ItemId, type Mode, type PlayMode, type TrackId, type UiSnap } from "./types";

export type Action =
  | "left"
  | "right"
  | "accel"
  | "brake"
  | "drift"
  | "item"
  | "throttle"
  | "hop";

export type NetGo = {
  t: "go";
  trackId: TrackId;
  playMode: PlayMode;
  laps: number;
  seed: number;
  startAt: number;
  cupRound?: number;
  aiRacers?: boolean;
};

export type NetPose = {
  t: "pose";
  name: string;
  sprite: string;
  color: string;
  x: number;
  z: number;
  speed: number;
  hop: number;
  heading: number;
  lean: number;
  coins: number;
  lap: number;
  finished: boolean;
  finishTime?: number;
  falling: number;
  spinout: number;
  item: ItemId | null;
  boostT?: number;
  hyperT?: number;
  shield?: number;
  star?: number;
};

export type NetPack = { t: "pack"; racers: { id: string; pose: NetPose }[] };

export type NetItem = {
  t: "item";
  act: "use" | "hit";
  item: string;
  to?: string | null;
  x?: number;
  z?: number;
  z1?: number;
  name?: string;
};

export type RallyHandle = {
  destroy: () => void;
  startRace: () => void;
  toTitle: () => void;
  showHowTo: () => void;
  togglePause: () => void;
  toggleMute: () => void;
  useItem: () => void;
  setAction: (a: Action, down: boolean) => void;
  setTouchSteer: (v: number | null) => void;
  hop: () => void;
  setAutoAccel: (on: boolean) => void;
  setTrack: (id: TrackId) => void;
  setPlayMode: (m: PlayMode) => void;
  setOptions: (o: Partial<{ items: boolean; rocks: boolean; laps: number; difficulty: string }>) => void;
  setOnline: (on: boolean) => void;
  ingestRemote: (id: string, pose: NetPose) => void;
  dropRemote: (id: string) => void;
  getPose: () => NetPose;
  getPack: () => NetPack | null;
  applyGo: (go: NetGo, isHost?: boolean) => void;
  primeNet: (go: NetGo) => void;
  setNetTick: (fn: (() => void) | null) => void;
  setNetEvent: (fn: ((ev: NetItem) => void) | null) => void;
  setSelfId: (id: string) => void;
  ingestItem: (from: string, ev: NetItem) => void;
  isNetHost: () => boolean;
  isNetGuest: () => boolean;
  setPlayerName: (n: string) => void;
  setSprite: (id: string, color?: string) => void;
};

var O = 1280,
  k = 720,
  be = 3,
  xe = 169,
  Se = 2.5,
  Ce = [`highway`, `olympus`, `belt`],
  we = [10, 8, 6, 5, 4, 3, 2, 1],
  A = 200,
  Te = 2e3,
  Ee = 1200,
  De = 280,
  Oe = 1 / Math.tan((50 * Math.PI) / 180),
  j = Ee * Oe,
  ke = 0.16,
  Ae = 3,
  M = 10080,
  je = 14515,
  Me = 13306,
  Ne = 15120,
  Pe = M / 3.1,
  Fe = -10080,
  Ie = -10080 / 5.5,
  Le = -10080 / 2.2;
function N(e, t, n) {
  return e < t ? t : e > n ? n : e;
}
function P(e, t) {
  return t <= 0 ? 0 : ((e %= t), e < 0 && (e += t), e);
}
function Re(e, t, n) {
  if (n <= 0) return 0;
  let r = t - e,
    i = n / 2;
  return (r > i && (r -= n), r < -i && (r += n), r);
}
function ze(e) {
  let t = e >>> 0;
  return () => {
    ((t |= 0), (t = (t + 1831565813) | 0));
    let e = Math.imul(t ^ (t >>> 15), 1 | t);
    return (
      (e = (e + Math.imul(e ^ (e >>> 7), 61 | e)) ^ e),
      ((e ^ (e >>> 14)) >>> 0) / 4294967296
    );
  };
}
function Be(e) {
  return e / 4;
}
function Ve(e) {
  return e / 28;
}
function F(e, t, n, r, i, a, o, s, c, l) {
  ((e.fillStyle = l),
    e.beginPath(),
    e.moveTo(t, n),
    e.lineTo(r, i),
    e.lineTo(a, o),
    e.lineTo(s, c),
    e.closePath(),
    e.fill());
}
var HeLut = null;
function He(e, t, n) {
  if (!HeLut) {
    HeLut = {};
    for (let sl of [
      [78, 52],
      [78, 44],
      [85, 62],
      [70, 38],
    ]) {
      let a = new Array(360);
      for (let i = 0; i < 360; i++) a[i] = `hsl(${i} ${sl[0]}% ${sl[1]}%)`;
      HeLut[sl[0] + "," + sl[1]] = a;
    }
  }
  let h = ((e % 360) + 360) % 360 | 0,
    row = HeLut[t + "," + n];
  return row ? row[h] : `hsl(${h} ${t}% ${n}%)`;
}
function Ue(e) {
  return new Promise((t, n) => {
    let r = new Image();
    ((r.crossOrigin = `anonymous`),
      (r.onload = () => t(r)),
      (r.onerror = () => n(Error(e))),
      (r.src = e));
  });
}
function We(e, t, n, r) {
  if (
    ((e.camera.x = e.world.x - t),
    (e.camera.y = e.world.y - n),
    (e.camera.z = e.world.z - r),
    e.camera.z <= 1)
  ) {
    ((e.screen.scale = 0),
      (e.screen.x = O / 2),
      (e.screen.y = k),
      (e.screen.w = 0));
    return;
  }
  ((e.screen.scale = Oe / e.camera.z),
    (e.screen.x = O / 2 + e.screen.scale * e.camera.x * (O / 2)),
    (e.screen.y = k / 2 - e.screen.scale * e.camera.y * (k / 2)),
    (e.screen.w = e.screen.scale * Te * (O / 2)));
}
function Ge() {
  return {
    world: { x: 0, y: 0, z: 0 },
    camera: { x: 0, y: 0, z: 0 },
    screen: { x: 0, y: 0, w: 0, scale: 0 },
  };
}
var Ke = {
  dogelon: `/sprites/ship-dogelon.png?v=11`,
  elon: `/sprites/ship-elon.png?v=11`,
  saylor: `/sprites/ship-saylor.png?v=11`,
  vitalik: `/sprites/ship-vitalik.png?v=11`,
  cz: `/sprites/ship-cz.jpg?v=11`,
  armstrong: `/sprites/ship-armstrong.jpg?v=11`,
  kraken: `/sprites/ship-kraken.jpg?v=11`,
  robinhood: `/sprites/ship-robinhood.jpg?v=11`,
  crypto: `/sprites/ship-crypto.jpg?v=11`,
  coin: `/sprites/coin.png?v=11`,
  box: `/sprites/itembox.png?v=11`,
  magnet: `/sprites/item-magnet.png?v=11`,
  laser: `/sprites/item-laser.png?v=11`,
  bone: `/sprites/item-bone.png?v=11`,
  bark: `/sprites/item-bark.png?v=11`,
  skyHighway: `/bg/bg-sky-highway.png?v=17`,
  hillsHighway: `/bg/bg-far-highway.png?v=17`,
  nearHighway: `/bg/bg-near-highway.png?v=17`,
  skyOlympus: `/bg/bg-sky-olympus.png?v=17`,
  farOlympus: `/bg/bg-far-olympus.png?v=17`,
  nearOlympus: `/bg/bg-near-olympus.png?v=17`,
  skyBelt: `/bg/bg-sky-belt.png?v=17`,
  farBelt: `/bg/bg-far-belt.png?v=17`,
  nearBelt: `/bg/bg-near-belt.png?v=17`,
  roadHighwayM7: `/spike/04_road_highway_m7.png?v=1`,
  roadOlympusM7: `/spike/05_road_olympus_m7.png?v=1`,
  roadBeltM7: `/spike/06_road_neon_belt_m7.png?v=1`,
};
export function createRally(e, t): RallyHandle {
  let n =
      e.getContext(`2d`, { alpha: !1, desynchronized: !0 }) || e.getContext(`2d`),
    lo =
      (navigator.maxTouchPoints || 0) > 0 ||
      window.matchMedia(`(pointer: coarse)`).matches,
    drawN = lo ? 144 : 280,
    rzT = 0,
    lastCssW = 0,
    lastCssH = 0,
    r = () => {
      let t = e.getBoundingClientRect();
      if (t.width < 8 || t.height < 8) return;
      if (Math.abs(t.width - lastCssW) < 12 && Math.abs(t.height - lastCssH) < 12)
        return;
      lastCssW = t.width;
      lastCssH = t.height;
      let n = lo ? Math.min(2, window.devicePixelRatio || 1) : Math.max(2, Math.min(window.devicePixelRatio || 1, 2)),
        r = Math.max(480, Math.round(t.width * n)),
        i = Math.max(270, Math.round(t.height * n));
      (e.width !== r || e.height !== i) &&
        ((O = r), (k = i), (e.width = O), (e.height = k));
    },
    rDebounced = () => {
      if (rzT) clearTimeout(rzT);
      rzT = window.setTimeout(r, lo ? 160 : 40);
    };
  r();
  let i = new ResizeObserver(rDebounced);
  i.observe(e);
  let a = { left: !1, right: !1, accel: !1, brake: !1, drift: !1, item: !1 },
    o = 0,
    touchSmooth = 0,
    s = !1,
    c = !1,
    l = { steer: 0, hasSteer: !1 },
    u = `title`,
    d = !1,
    f = `Dogelon`,
    p = `dogelon`,
    h = `#e24b3a`,
    g = ``,
    _ = 0,
    v = 3,
    y = 0.85,
    x = 0,
    S = -1,
    C = 0,
    T = `highway`,
    E = `gp`,
    D = !1,
    _e = `off`,
    mpAi = !0,
    qe = 0,
    I = Math.random,
    Je = 0,
    Ye = null,
    Xe = new Map(),
    Ze = [],
    Qe = [],
    $e = 0,
    et = !0,
    tt = !0,
    nt = be,
    rt = `normal`,
    it = 0,
    spriteScan = 0,
    engT = 0,
    netTick = null,
    netAcc = 0,
    netEvent = null,
    selfId = ``,
    L = 0,
    R = !1,
    z = 0,
    at = {},
    ot = {},
    st = {},
    B = {};
  try {
    let e = localStorage.getItem(`drr-bests`);
    if (e) {
      let t = JSON.parse(e);
      for (let [e, n] of Object.entries(t))
        Number.isFinite(n) && n >= 12 && n <= 900 && (B[e] = n);
    }
  } catch {}
  function ct() {
    return `${E}:${T}`;
  }
  let V = 0,
    lt = 0,
    ut = `rgba(255,255,255,0.5)`,
    dt = [],
    ft = 0,
    pt = 0,
    mt = !0,
    ht = 0,
    gt = 0,
    _t = 1,
    vt = {},
    H = 0,
    U = Ee,
    yt = 1.2,
    bt = {
      dogelon: { l: 0.375, c: 0.498, r: 0.621, y: 0.592, s: 1 },
      elon: { l: 0.338, r: 0.662, y: 0.908, s: 0.9 },
      saylor: { l: 0.335, r: 0.663, y: 0.91, s: 0.95 },
      vitalik: { l: 0.389, r: 0.613, y: 0.905, s: 0.85 },
      cz: { l: 0.35, r: 0.65, y: 0.9, s: 0.9 },
      armstrong: { l: 0.35, r: 0.65, y: 0.9, s: 0.9 },
      kraken: { l: 0.35, r: 0.65, y: 0.9, s: 0.9 },
      robinhood: { l: 0.35, r: 0.65, y: 0.9, s: 0.9 },
      crypto: { l: 0.35, r: 0.65, y: 0.9, s: 0.9 },
    },
    xt = Array.from({ length: 260 }, () => ({
      x: Math.random() * O,
      y: Math.random() * k * 0.55,
      s: 0.4 + Math.random() * 2.2,
      c:
        Math.random() < 0.12
          ? Math.random() < 0.5
            ? `#c8e8ff`
            : `#ffd8c0`
          : `#ffffff`,
    })),
    W = [],
    G = 0,
    St = [],
    Ct = [],
    laserBeams = [],
    wt = [],
    K = [],
    q = [],
    Tt = 0,
    Et = 0,
    skyYaw = 0,
    hillYaw = 0,
    nearYaw = 0;
  function J(e, t = 1.4) {
    ((g = e), (_ = t));
  }
  function Dt(e, t, n) {
    let r = W.length,
      i = {
        index: r,
        p1: Ge(),
        p2: Ge(),
        curve: e,
        y: t,
        surface: n,
        sprites: [],
        props: [],
        clip: k,
        looped: !1,
      };
    ((i.p1.world.z = r * A),
      (i.p1.world.y = W.length ? W[r - 1].y : 0),
      (i.p2.world.z = (r + 1) * A),
      (i.p2.world.y = t),
      W.push(i));
  }
  function Ot(e, t, n) {
    return e + (t - e) * n * n;
  }
  function kt(e, t, n) {
    return e + (t - e) * (-Math.cos(n * Math.PI) / 2 + 0.5);
  }
  function Y(e, t, n, r, i, a) {
    t = Math.max(1, Math.round(t * 1.44));
    e = Math.max(1, Math.round(e * 1.08));
    n = Math.max(1, Math.round(n * 1.08));
    let o = W.length ? W[W.length - 1].y : 0,
      s = o + i * A,
      c = Math.max(1, e + t + n);
    for (let t = 0; t < e; t++)
      Dt(Ot(0, r, t / Math.max(1, e)), kt(o, s, t / c), a);
    for (let n = 0; n < t; n++) Dt(r, kt(o, s, (e + n) / c), a);
    for (let i = 0; i < n; i++)
      Dt(kt(r, 0, i / Math.max(1, n)), kt(o, s, (e + t + i) / c), a);
  }
  function At() {
    let e = W.length;
    if (e < 3) return;
    let t = W[e - 1].y;
    if (!(Math.abs(t) < 2)) {
      for (let n = 0; n < e; n++) W[n].y -= t * (n / (e - 1));
      for (let t = 0; t < e; t++) {
        let n = W[t],
          r = W[t === 0 ? e - 1 : t - 1];
        ((n.p1.world.y = t === 0 ? n.y : r.y), (n.p2.world.y = n.y));
      }
    }
  }
  function jt(e, t, n) {
    let r = W[P(e, W.length)];
    r &&
      r.surface !== `gap` &&
      r.surface !== `ramp` &&
      r.sprites.push({ kind: t, offset: n, taken: !1, respawn: 0, id: _t++ });
  }
  function Mt(e, t) {
    Nt();
  }
  function Nt() {
    let e = W.length,
      t = new Set(),
      n = !0,
      r = (r) => {
        if (!et || (E !== `gp` && E !== `trial` && E !== `coins`)) return;
        let i = Math.round(r);
        if (i < 16 || i > e - 16) return;
        for (let e = -4; e <= 4; e++) if (t.has(i + e)) return;
        let a = W[i];
        !a ||
          a.surface === `gap` ||
          a.surface === `ramp` ||
          (t.add(i),
          (n = !n),
          n && (jt(i, `box`, -0.5), jt(i, `box`, 0), jt(i, `box`, 0.5)));
      };
    for (let t = 18; t < e - 28; t++) {
      let n = Math.abs(W[t].curve),
        i = Math.abs(W[Math.min(e - 1, t + 12)].curve);
      n > 0.32 && i < 0.14 && (r(t + 16), (t += T === `belt` ? 88 : 56));
    }
    if (T !== `belt`)
      for (let t = 0; t < e; t++) W[t].surface === `ramp` && r(t - 14);
    for (let n = 10; n < e - 10 && !(T === `belt` && t.size >= 4); n++)
      W[n].surface === `ice` && W[n - 1].surface !== `ice` && r(n - 8);
    if (E === `coins`) {
      for (let t = 12; t < e - 10; t++) {
        let e = W[t];
        if (e.surface === `gap` || e.surface === `ramp`) continue;
        let n = N(
          -Math.sign(e.curve || 1) *
            Math.min(0.36, 0.08 + Math.abs(e.curve) * 0.14),
          -0.4,
          0.4,
        );
        (t % 3 == 0 &&
          jt(t, `coin`, e.curve === 0 ? ((t / 3) % 3) * 0.18 - 0.18 : n),
          t % 5 == 0 && (jt(t, `coin`, -0.28), jt(t, `coin`, 0.28)));
      }
      return;
    }
    if (E === `trial`)
      for (let t = 70; t < e - 70; t += 88)
        jt(t, `slick`, (t % 2 == 0 ? -1 : 1) * 0.2);
    let i = T === `belt` ? 5 : 3;
    for (let n = 22; n < e - 16; n++) {
      let e = W[n];
      if (
        e.surface === `gap` ||
        e.surface === `ramp` ||
        t.has(n) ||
        n % i !== 0
      )
        continue;
      let r = N(
        -Math.sign(e.curve || 1) *
          Math.min(0.42, 0.12 + Math.abs(e.curve) * 0.18),
        -0.46,
        0.46,
      );
      jt(n, `coin`, e.curve === 0 ? ((n / 3) % 3) * 0.28 - 0.28 : r);
    }
  }
  function Pt() {
    (Y(22, 56, 22, 0, 0, `normal`),
      Y(18, 40, 18, 1.25, 2, `normal`),
      Y(4, 7, 4, 0, 0, `boost`),
      Y(18, 44, 18, -1.35, -2, `normal`),
      Y(24, 108, 24, 1.08, 3, `rainbow`),
      Y(16, 32, 16, 1.4, 0, `normal`),
      Y(4, 9, 4, 0, 0, `boost`),
      Y(6, 12, 4, 0, 5.5, `ramp`),
      Y(0, 18, 0, 0, -1.2, `gap`),
      Y(12, 34, 14, -0.85, -2, `normal`),
      Y(18, 40, 18, 1.2, 2, `normal`),
      Y(4, 7, 4, 0, 0, `boost`),
      Y(18, 46, 18, -1.15, 2, `normal`),
      Y(24, 100, 24, -1.08, 2, `rainbow`),
      Y(16, 28, 16, 0.95, -2, `normal`),
      Y(4, 9, 4, 0, 0, `boost`),
      Y(6, 12, 4, 0, 6, `ramp`),
      Y(0, 20, 0, 0, -1.6, `gap`),
      Y(14, 36, 14, 1.1, 0, `normal`),
      Y(18, 42, 18, -1.05, 2, `normal`),
      Y(20, 58, 20, 0, 1, `normal`),
      Y(4, 7, 4, 0, 0, `boost`),
      Y(18, 44, 18, -1.2, 0, `normal`),
      Y(22, 92, 22, 1.02, 2, `rainbow`),
      Y(16, 36, 16, 0.7, -1, `normal`),
      Y(18, 40, 18, -0.9, 1, `normal`),
      Mt([48, 160, 340, 560, 820, 1120], 8));
  }
  function Ft(e, t, n) {
    for (let r = 0; r < e; r++) Y(4, 8, 4, (r % 2 == 0 ? 1 : -1) * t, 0, n);
  }
  function It() {
    (Y(16, 42, 16, 0, 0.4, `rainbow`),
      Y(14, 54, 14, 0.82, 0.8, `rainbow`),
      Y(4, 8, 4, 0, 0, `boost`),
      Y(18, 72, 18, -0.88, 0.4, `rainbow`),
      Y(14, 50, 14, 1.02, 0.6, `rainbow`),
      Y(4, 8, 4, 0, 0, `boost`),
      Y(20, 84, 20, -0.7, 0.3, `rainbow`),
      Y(12, 38, 12, 0.92, 0, `rainbow`),
      Y(4, 8, 4, 0, 0, `boost`),
      Y(22, 92, 22, 0.68, 1.1, `rainbow`),
      Y(16, 54, 16, -0.96, 0, `rainbow`),
      Y(4, 8, 4, 0, 0, `boost`),
      Y(18, 66, 18, 0.84, 0.2, `rainbow`),
      Y(14, 46, 14, -0.78, -0.4, `rainbow`),
      Y(20, 78, 20, 0.58, 0, `rainbow`),
      Y(16, 58, 16, -0.72, 0.3, `rainbow`),
      Y(18, 70, 18, 0.8, 0, `rainbow`),
      Y(14, 44, 14, 0, 0.2, `rainbow`),
      Mt([40, 180, 360, 560, 820, 1100, 1320], 7));
  }
  function Lt() {
    (Y(18, 40, 18, 0, 0, `normal`),
      Ft(4, 1.5, `normal`),
      Y(4, 8, 4, 0, 0, `boost`),
      Ft(6, 2.2, `ice`),
      Y(14, 38, 14, 0.4, 0.2, `rainbow`),
      Ft(5, 2.25, `ice`),
      Y(4, 8, 4, 0, 0, `boost`),
      Ft(6, 2.3, `ice`),
      Y(16, 52, 16, 0, 0.15, `normal`),
      Ft(5, 2.2, `ice`),
      Y(6, 18, 6, -0.4, 0.2, `rainbow`),
      Y(4, 8, 4, 0, 0, `boost`),
      Ft(6, 2.28, `ice`),
      Y(14, 36, 14, 0.35, 0.2, `rainbow`),
      Ft(5, 2.18, `ice`),
      Y(16, 44, 16, 0, 0.2, `normal`),
      Ft(6, 2.3, `ice`),
      Y(8, 22, 8, 0.45, 0.2, `rainbow`),
      Mt([24, 80, 160, 260, 380, 520, 680, 840, 1e3, 1180], 6));
  }
  function Rt() {
    ((W.length = 0),
      T === `olympus` ? It() : T === `belt` ? Lt() : Pt(),
      At(),
      (G = W.length * A));
    let e = W.length;
    ((St = [
      0,
      Math.floor(e / 6),
      Math.floor((2 * e) / 6),
      Math.floor((3 * e) / 6),
      Math.floor((4 * e) / 6),
      Math.floor((5 * e) / 6),
    ]),
      Ht(),
      zt(),
      (it = 0));
    for (let e of W) it += e.sprites.filter((e) => e.kind === `coin`).length;
    Vt();
  }
  function zt() {
    let e = W.length,
      t = -1,
      n = 0,
      r = -1,
      i = 0,
      a = 0,
      o = () => {
        i > n && ((n = i), (t = r));
      };
    for (let t = 20; t < e - 20; t++) {
      let e = W[t].curve;
      if (Math.abs(e) > 0.55) {
        let n = Math.sign(e);
        r < 0 || n !== a ? (o(), (r = t), (a = n), (i = 1)) : i++;
      } else (o(), (r = -1), (i = 0));
    }
    if ((o(), t < 0 || n < 10)) return;
    let s = -Math.sign(W[t].curve || 1) * 0.72,
      c = t + Math.max(2, Math.floor(n * 0.35));
    for (let e = 0; e < 9; e++) jt(c + e * 2, `coin`, s);
    for (let e = 0; e < 6; e++) {
      let t = W[c + 6 + e];
      t && t.surface !== `gap` && t.surface !== `ramp` && (t.surface = `boost`);
    }
  }
  let Bt = [];
  function Vt() {
    Bt = [];
    let e = 0,
      t = 0,
      n = 0,
      r = Math.max(4, Math.floor(W.length / 90));
    for (let i = 0; i < W.length; i += r)
      ((n += W[i].curve * 0.09),
        (e += Math.sin(n)),
        (t -= Math.cos(n)),
        Bt.push({ x: e, y: t }));
  }
  function Ht() {
    // MK course density: recurring bilateral landmarks; offsets ≥1.72 clear Exhaust boost cone
    let e = W.length,
      t = T === `olympus` ? 2 : T === `highway` ? 1 : 2;
    for (let n = 5; n < e - 3; n += t) {
      let e = W[n];
      if (e.surface === `gap`) continue;
      let t = (n * 1103515245 + 12345) >>> 0,
        r = t & 1 ? 1 : -1,
        i = 2.25 + (t % 8) * 0.14;
      (e.props.push({ kind: t % 3, offset: r * i }),
        e.props.push({
          kind: (t >> 3) % 3,
          offset: -r * (2.28 + (t % 6) * 0.12),
        }),
        t % 3 == 0 &&
          e.props.push({
            kind: (t >> 5) % 3,
            offset: r * (2.45 + (t % 5) * 0.08),
          }),
        T === `olympus` &&
          (n % 2 == 0 &&
            (e.props.push({ kind: 0, offset: r * 2.45 }),
            e.props.push({ kind: 1, offset: -r * 2.55 })),
          n % 3 == 0 &&
            e.props.push({ kind: 2, offset: r * (2.65 + (t % 3) * 0.08) }),
          n % 4 == 0 &&
            e.props.push({
              kind: 3 + (t % 3),
              offset: -r * (2.7 + (t % 4) * 0.1),
            })),
        T === `highway` &&
          (e.props.push({ kind: 0, offset: -2.28 }),
          e.props.push({ kind: 0, offset: 2.28 }),
          e.props.push({ kind: 1, offset: -r * (2.4 + (t % 4) * 0.05) }),
          e.props.push({ kind: 1, offset: r * (2.4 + (t % 4) * 0.05) }),
          n % 2 == 0 &&
            (e.props.push({ kind: 2, offset: -2.55 }),
            e.props.push({ kind: 2, offset: 2.55 })),
          n % 3 == 0 &&
            e.props.push({
              kind: 3 + (t % 3),
              offset: r * (2.75 + (t % 5) * 0.1),
            }),
          n % 3 == 1 &&
            e.props.push({
              kind: 3 + ((t >> 2) % 3),
              offset: -r * (2.85 + (t % 4) * 0.1),
            }),
          n % 5 == 0 &&
            (e.props.push({ kind: 0, offset: -3.05 }),
            e.props.push({ kind: 0, offset: 3.05 }))),
        T === `belt` &&
          (e.props.push({ kind: 0, offset: -r * (2.35 + (t % 4) * 0.06) }),
          e.props.push({ kind: 1, offset: r * (2.45 + (t % 5) * 0.07) }),
          n % 2 == 0 &&
            e.props.push({ kind: 2, offset: -r * (2.65 + (t % 3) * 0.08) }),
          n % 3 == 0 &&
            e.props.push({
              kind: 3 + (t % 3),
              offset: r * (2.8 + (t % 4) * 0.1),
            })));
    }
  }
  function X(e) {
    return {
      z: 0,
      x: 0,
      speed: 0,
      hop: 0,
      hopV: 0,
      heading: 0,
      lean: 0,
      item: null,
      itemCharges: 0,
      boneSlots: [],
      boneArmT: 0,
      magnetT: 0,
      magnetId: null,
      barkT: 0,
      barkFx: 0,
      spinning: !1,
      spinT: 0,
      shield: 0,
      star: 0,
      boostT: 0,
      empT: 0,
      stun: 0,
      slickT: 0,
      padCool: 0,
      coins: 0,
      lap: 0,
      nextCp: 1,
      lastSafeZ: j,
      falling: 0,
      finished: !1,
      finishTime: 0,
      place: 1,
      aiSkill: 1,
      aiLine: 0,
      aiItemT: 1.4,
      aiWander: 0,
      aiWanderT: 0.4,
      invuln: 0,
      spinout: 0,
      bumpT: 0,
      bumpVX: 0,
      driftCharge: 0,
      remote: !1,
      peerId: ``,
      ghost: !1,
      coinMark: 0,
      hyperT: 0,
      cupPts: 0,
      startBoostIn: 0,
      ...e,
    };
  }
  function racerKey(e) {
    if (e.isPlayer) return selfId || `you`;
    return e.peerId || e.id;
  }
  function seededShuffle(list) {
    let a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      let k = Math.floor(I() * (i + 1)),
        x = a[i];
      a[i] = a[k];
      a[k] = x;
    }
    return a;
  }
  function placeGrid() {
    if (E === `trial` && q.length < 2) return;
    let keys = q.filter((e) => !e.ghost).map(racerKey);
    if (D && mpAi) {
      let used = new Set(q.map((e) => e.sprite));
      for (let id of [`dogelon`, `elon`, `saylor`, `vitalik`, `cz`, `armstrong`, `kraken`, `robinhood`, `crypto`]) {
        if (!keys.includes(id) && !used.has(id)) {
          keys.push(id);
          used.add(id);
        }
      }
      keys = keys.slice(0, 8);
    }
    keys.sort();
    keys = seededShuffle(keys);
    let slotOf = new Map(keys.map((k, i) => [k, i]));
    for (let e of q) {
      if (e.ghost) continue;
      let i = slotOf.has(racerKey(e)) ? slotOf.get(racerKey(e)) : keys.length,
        row = Math.floor(i / 2),
        col = i % 2;
      e.x = (col ? 1 : -1) * (0.38 + (row % 2) * 0.16);
      e.z = Math.max(80, j - 165 * row);
    }
  }
  function Ut() {
    let e = X({
        id: `you`,
        name: f,
        sprite: p,
        isPlayer: !0,
        color: h,
        x: 0.48,
        z: j,
      }),
      t = [...Xe.entries()]
        .filter(([id]) => id.startsWith(`p-`))
        .map(([e, t], n) =>
        X({
          id: e,
          peerId: e,
          remote: !0,
          name: t.name,
          sprite: t.sprite || `elon`,
          isPlayer: !1,
          color: t.color || `#c9a227`,
          x: (n % 2 ? 1 : -1) * (0.46 + (n >> 1) * 0.14),
          z: Math.max(80, j - 150 * (n + 1)),
        }),
      ),
      n = [
        X({
          id: `dogelon`,
          name: `Dogelon`,
          sprite: `dogelon`,
          isPlayer: !1,
          color: `#e24b3a`,
          x: 0.2,
          z: Math.max(80, j - 120),
          aiSkill: 1.18,
          aiLine: 0.12,
          aiWander: 0.18,
          aiWanderT: 1,
        }),
        X({
          id: `elon`,
          name: `Elon`,
          sprite: `elon`,
          isPlayer: !1,
          color: `#c9a227`,
          x: -0.48,
          z: Math.max(80, j - 150),
          aiSkill: 1.2,
          aiLine: -0.42,
          aiWander: -0.28,
          aiWanderT: 0.9,
        }),
        X({
          id: `saylor`,
          name: `Saylor`,
          sprite: `saylor`,
          isPlayer: !1,
          color: `#e07a28`,
          x: 0.64,
          z: Math.max(80, j - 300),
          aiSkill: 1.16,
          aiLine: 0.38,
          aiWander: 0.3,
          aiWanderT: 1.1,
        }),
        X({
          id: `vitalik`,
          name: `Vitalik`,
          sprite: `vitalik`,
          isPlayer: !1,
          color: `#7b6cff`,
          x: -0.64,
          z: Math.max(80, j - 450),
          aiSkill: 1.14,
          aiLine: -0.36,
          aiWander: -0.34,
          aiWanderT: 0.7,
        }),
        X({
          id: `cz`,
          name: `CZ`,
          sprite: `cz`,
          isPlayer: !1,
          color: `#f5c518`,
          x: 0.36,
          z: Math.max(80, j - 600),
          aiSkill: 1.12,
          aiLine: 0.28,
          aiWander: 0.12,
          aiWanderT: 1.3,
        }),
        X({
          id: `armstrong`,
          name: `Armstrong`,
          sprite: `armstrong`,
          isPlayer: !1,
          color: `#2f6bff`,
          x: -0.36,
          z: Math.max(80, j - 750),
          aiSkill: 1.1,
          aiLine: -0.3,
          aiWander: -0.1,
          aiWanderT: 1,
        }),
        X({
          id: `kraken`,
          name: `Kraken`,
          sprite: `kraken`,
          isPlayer: !1,
          color: `#6b3fa0`,
          x: 0.7,
          z: Math.max(80, j - 900),
          aiSkill: 1.08,
          aiLine: 0.22,
          aiWander: 0.36,
          aiWanderT: 0.85,
        }),
        X({
          id: `robinhood`,
          name: `Robinhood`,
          sprite: `robinhood`,
          isPlayer: !1,
          color: `#1faa4a`,
          x: -0.7,
          z: Math.max(80, j - 1050),
          aiSkill: 1.06,
          aiLine: -0.22,
          aiWander: -0.4,
          aiWanderT: 1.2,
        }),
        X({
          id: `crypto`,
          name: `Crypto.com`,
          sprite: `crypto`,
          isPlayer: !1,
          color: `#1a6dff`,
          x: 0.5,
          z: Math.max(80, j - 1200),
          aiSkill: 1.09,
          aiLine: 0.16,
          aiWander: 0.22,
          aiWanderT: 1.05,
        }),
      ];
    if (E === `trial` && t.length === 0) q = [e];
    else if (E === `trial`) q = [e, ...t];
    else if (D && (_e === `guest` || !mpAi)) q = [e, ...t];
    else {
      let r = new Set([p, ...t.map((e) => e.sprite)]),
        i = seededShuffle(n.filter((e) => !r.has(e.sprite))).slice(0, Math.max(0, 7 - t.length));
      q = [e, ...t, ...i];
    }
    ((I = qe ? ze(qe) : Math.random),
      placeGrid(),
      (Ct.length = 0),
      (wt.length = 0),
      (K.length = 0),
      (laserBeams.length = 0),
      (C = 0),
      (lt = 0),
      (g = ``),
      (_ = 0),
      (V = 0),
      (yt = 0.15));
    for (let e of W)
      for (let t of e.sprites)
        t.kind === `slick` && t.owner
          ? (t.taken = !0)
          : ((t.taken = !1), (t.respawn = 0));
  }
  function Z(e) {
    if (!W.length || G <= 0)
      return {
        index: 0,
        p1: Ge(),
        p2: Ge(),
        curve: 0,
        y: 0,
        surface: `normal`,
        sprites: [],
        props: [],
        clip: k,
        looped: !1,
      };
    let t = Math.floor(P(e, G) / A) % W.length;
    return W[t];
  }
  function Wt(e) {
    return (P(e, G) % A) / A;
  }
  function Gt(e) {
    let t = Z(e),
      n = Wt(e);
    return t.p1.world.y + (t.p2.world.y - t.p1.world.y) * n;
  }
  function Kt(e) {
    return e.lap * G + e.z;
  }
  function qt(e, t) {
    let n = t === `rainbow` ? je : t === `ice` ? M * 0.9 : M;
    return (
      (e.boostT > 0 || e.star > 0) && (n = Math.max(n, Me)),
      e.hyperT > 0 && (n = Math.max(n, 17800)),
      e.empT > 0 && (n *= 0.55),
      (e.slickT > 0 || e.spinout > 0) && (n *= 0.62),
      e.star > 0 && (n = Math.max(n, 17200)),
      t === `gap` && (n = Math.max(n, M)),
      T === `olympus` && t !== `boost` && (n *= 1.08),
      n
    );
  }
  function Jt(e) {
    if (E === `trial`) {
      let e = [`boost`, `boost`, `star`, `shield`, `boost`, `shield`];
      return e[Math.floor(Math.random() * e.length)];
    }
    if (E === `coins`) {
      let n =
        e <= 1
          ? [`boost`, `boost`, `star`, `shield`, `emp`, `bone`, `bark`]
          : [`boost`, `boost`, `star`, `shield`, `emp`, `bone`, `magnet`];
      return n[Math.floor(Math.random() * n.length)];
    }
    let t = 0;
    t = e <= 1 ? 0 : e <= 3 ? 1 : e <= 5 ? 2 : 3;
    let n = [
      [`shield`, `slick`, `mine`, `boost`, `shield`],
      [`boost`, `shield`, `bone`, `magnet`, `boost`],
      [`laser`, `bone`, `emp`, `bark`, `mine`],
      [`star`, `magnet`, `laser`, `bark`, `boost`],
    ][N(t, 0, 3)];
    let i = n[Math.floor(Math.random() * n.length)];
    if (i === `magnet` && e <= 1) i = `boost`;
    return i;
  }
  function Yt(e) {
    if (!e.item || e.spinning || e.spinout > 0) return;
    let t = e.item,
      n = Z(e.z + 900),
      r = Kt(q[0]) - Kt(e),
      i = Ct.some((t) => {
        if (t.owner === e.id) return !1;
        let n = nn(e.z, t.z);
        return Math.abs(n) < 1600 && Math.abs(t.x - e.x) < 0.55;
      });
    if (t === `shield`) {
      let t = K.some((t) => {
        let n = t.z - e.z;
        return (
          n < -G / 2 && (n += G),
          n > 80 && n < 2200 && Math.abs(t.x - e.x) < 0.5
        );
      });
      (i || t || e.place <= 3) && on(e);
      return;
    }
    if (t === `boost`) {
      (rt === `hard` ||
        rt === `normal` ||
        r > 80 ||
        Math.abs(n.curve) < 0.55 ||
        n.surface === `rainbow` ||
        n.surface === `boost`) &&
        on(e);
      return;
    }
    if (t === `star`) {
      (e.place >= 2 || i || r > 80) && on(e);
      return;
    }
    if (t === `emp`) {
      e.place >= (rt === `easy` ? 3 : 2) && closestDir(e, !1) && on(e);
      return;
    }
    if (t === `slick` || t === `mine`) {
      q.some((t) => {
        if (t.id === e.id || t.finished) return !1;
        let n = nn(e.z, t.z);
        return n < -120 && n > -1100 && Math.abs(t.x - e.x) < 0.55;
      }) && on(e);
      return;
    }
    if (t === `magnet`) {
      e.place > 1 && rn(e) && on(e);
      return;
    }
    if (t === `laser` || t === `bone`) {
      let n = closestDir(e, !1) || closestDir(e, !0),
        d = n ? Math.abs(nn(e.z, n.z)) : 0;
      n && d > (rt === `hard` ? 90 : rt === `easy` ? 220 : 140) && d < 3200 && Math.abs(n.x - e.x) < 0.85 && on(e);
      return;
    }
    if (t === `bark`) {
      e.place >= 2 && on(e);
    }
  }
  function Q(e, t, n, r = 8, i = 80, a = `spark`) {
    let cap = lo ? 64 : 180;
    wt.length > cap && wt.splice(0, 40);
    r = lo ? Math.max(2, Math.ceil(r * 0.4)) : r;
    for (let o = 0; o < r; o++)
      wt.push({
        x: e,
        y: t,
        vx: (Math.random() - 0.5) * i,
        vy: -20 - Math.random() * 90,
        life: 0.22 + Math.random() * 0.4,
        max: 0.55,
        color: n,
        size: a === `glow` ? 6 + Math.random() * 8 : 2 + Math.random() * 3,
        kind: a,
        additive: a !== `spark` || Math.random() < 0.6,
      });
  }
  function Xt(e, t, n, r = 24) {
    wt.push({
      x: e,
      y: t,
      vx: 0,
      vy: 0,
      life: 0.45,
      max: 0.45,
      color: n,
      size: r,
      kind: `ring`,
      additive: !0,
    });
  }
  function Zt(e, t = 0.45) {
    ((lt = Math.max(lt, t)), (ut = e));
  }
  function Qt(e, t) {
    e.isPlayer &&
      (Q(O / 2 + e.x * 40, k - 110, t, 18, 160, `glow`),
      Q(O / 2 + e.x * 40, k - 100, `#fff6d2`, 10, 120, `spark`));
  }
  function who(e) {
    if (!e) return `Rival`;
    let n = String(e.name || ``).trim();
    if (
      n &&
      !/^guest$/i.test(n) &&
      !/^you$/i.test(n) &&
      !/^p-/.test(n)
    )
      return n;
    return (
      {
        dogelon: `Dogelon`,
        elon: `Elon`,
        saylor: `Saylor`,
        vitalik: `Vitalik`,
        cz: `CZ`,
        armstrong: `Armstrong`,
        kraken: `Kraken`,
        robinhood: `Robinhood`,
        crypto: `Crypto.com`,
      }[e.sprite] || `Rival`
    );
  }
  function sayHit(name, kind) {
    let n = String(name || ``).trim();
    if (!n || /^guest$/i.test(n) || /^you$/i.test(n) || /^p-/.test(n))
      n = `Rival`;
    if (kind === `meteor`) return `ASTEROID`;
    if (kind === `laser`) return `${n} LASER`;
    if (kind === `bone`) return `${n} BONE`;
    if (kind === `emp`) return `${n} EMP`;
    if (kind === `star`) return `${n} STAR`;
    if (kind === `magnet`) return `${n} MAGNET`;
    if (kind === `bark`) return `${n} BARK`;
    if (kind === `mine`) return `MINE`;
    if (kind === `slick`) return `SLICK`;
    return n === `Rival` ? `HIT` : `${n} HIT`;
  }
  function $t(e, t, n, r, i, net) {
    if (e.falling > 0 || e.finished || e.star > 0) return !1;
    let hit = r === `meteor` ? `meteor` : r === `bump` ? `bump` : `item`;
    if (!net && e.remote && D && e.peerId && hit === `item`) {
      emitNet({
        t: `item`,
        act: `hit`,
        item: r === `item` ? `item` : r,
        to: e.peerId,
        name: who(q[0]),
      });
      return !0;
    }
    if (e.shield > 0) {
      if (hit === `item`) {
        e.isPlayer && J(`SHIELD`, 0.85);
        return !1;
      }
      if (hit === `meteor`) {
        ((e.shield = 0),
          (e.invuln = 0.4),
          e.isPlayer &&
            (J(`SHIELD BROKE`, 0.9),
            Zt(`rgba(140,210,255,0.35)`, 0.25),
            Xt(O / 2, k - 90, `rgba(140,210,255,0.9)`, 36)));
        return !1;
      }
    }
    if (e.item === `bone` && e.itemCharges > 0) {
      e.itemCharges -= 1;
      e.boneSlots && e.boneSlots.length && e.boneSlots.shift();
      if (e.itemCharges <= 0)
        ((e.item = null), (e.itemCharges = 0), (e.boneSlots = []));
      e.invuln = 0.4;
      e.isPlayer &&
        (J(e.itemCharges > 0 ? `BLOCKED ×${e.itemCharges}` : `BLOCKED`, 0.8),
        Xt(O / 2, k - 90, `rgba(240,210,150,0.9)`, 34));
      return !1;
    }
    if (e.invuln > 0 && hit !== `meteor`) return !1;
    ((e.speed *= n),
      (e.invuln = 0.85),
      hit !== `bump` && (e.spinout = Math.max(e.spinout, t)),
      (e.stun = Math.max(e.stun, t * 0.45)),
      hit !== `bump` && (e.heading += (Math.random() - 0.5) * 1.1));
    if ((hit === `meteor` || hit === `item`) && e.coins > 0) {
      if (hit === `meteor`) {
        ((e.coins = 0),
          (e.coinMark = 0),
          e.isPlayer && J(`COINS GONE`, 1.15));
      } else {
        let t = Math.max(1, Math.round(e.coins * 0.45));
        ((e.coins = Math.max(0, e.coins - t)),
          (e.coinMark = Math.floor(e.coins / xe) * xe),
          e.isPlayer && J(`-${t} coins`, 0.95));
      }
    }
    e.isPlayer &&
      ((V = hit === `bump` ? 7 : 14),
      hit === `meteor` ? Sfx.sfxMeteor() : hit === `item` ? Sfx.sfxSpinout() : Sfx.sfxBump(),
      hit !== `bump` &&
        (J(
          i || sayHit(who(q[0]), r),
          1.2,
        ),
        Zt(
          hit === `meteor` ? `rgba(255,140,60,0.45)` : `rgba(255,200,80,0.4)`,
          0.36,
        ),
        Qt(e, hit === `meteor` ? `#ff8a3a` : `#ffe27a`)));
    return !0;
  }
  function en(e, t, n) {
    n === `bump`
      ? $t(e, 0, t, `bump`)
      : n === `meteor`
        ? $t(e, 1.15, t, `meteor`)
        : $t(e, 1.25, t, `item`);
  }
  function tn(e) {
    if (e.isPlayer)
      return a.brake
        ? `back`
        : a.left && !a.right
          ? `left`
          : a.right && !a.left
            ? `right`
            : `fwd`;
    let t = q[0],
      n = t.z - e.z;
    return (
      n > G / 2 && (n -= G),
      n < -G / 2 && (n += G),
      n < -120 && n > -900 && Math.abs(t.x - e.x) < 0.45
        ? `back`
        : Math.abs(n) < 700 && t.x < e.x - 0.22
          ? `left`
          : Math.abs(n) < 700 && t.x > e.x + 0.22
            ? `right`
            : `fwd`
    );
  }
  function nn(e, t) {
    let n = t - e;
    return (n > G / 2 && (n -= G), n < -G / 2 && (n += G), n);
  }
  function rn(e) {
    let ahead = null,
      aheadD = 0xe8d4a51000,
      any = null,
      anyD = 0xe8d4a51000;
    for (let r of q) {
      if (r.id === e.id || r.finished || r.falling > 0 || r.star > 0) continue;
      let i = nn(e.z, r.z),
        a = Math.abs(i) + Math.abs(r.x - e.x) * 640;
      if (a < anyD) {
        anyD = a;
        any = r;
      }
      if (i > 90 && a < aheadD) {
        aheadD = a;
        ahead = r;
      }
    }
    return ahead || any;
  }
  function closestDir(e, back) {
    let best = null,
      bestS = 1e15;
    for (let r of q) {
      if (r.id === e.id || r.finished || r.falling > 0 || r.star > 0) continue;
      let d = nn(e.z, r.z);
      if (back ? d > -90 : d < 90) continue;
      let s = Math.abs(d) + Math.abs(r.x - e.x) * 220;
      if (s < bestS) {
        bestS = s;
        best = r;
      }
    }
    return best;
  }
  function gnMagnet(e, t, surf) {
    let n = q.find((r) => r.id === e.magnetId);
    if (!n || n.finished || n.falling > 0) return;
    if (n.shield > 0) {
      e.magnetId = null;
      e.magnetT = 0;
      n.isPlayer && J(`SHIELD`, 0.85);
      return;
    }
    if (n.remote) return;
    if (nn(e.z, n.z) < -90) {
      e.magnetT = 0;
      e.magnetId = null;
      return;
    }
    let behind = P(e.z - 420, G),
      pull = nn(n.z, behind);
    n.z = P(n.z + pull * Math.min(1, 3.1 * t), G);
    n.x += (e.x - n.x) * 1.8 * t;
    n.speed *= Math.max(0.2, 1 - 1.15 * t);
    e.speed = Math.min(qt(e, surf) * 1.2, Math.max(e.speed, Me * 0.96) + 2600 * t);
    e.boostT = Math.max(e.boostT, 0.55);
    if (e.isPlayer && Math.random() < 0.45)
      Q(O / 2, k - 100, `#ff4d5a`, 3, 50, `spark`);
  }
  function emitNet(payload) {
    if (!D || !netEvent) return;
    netEvent({ t: `item`, name: who(q[0]), ...payload });
  }
  function wireId(r) {
    if (!r) return null;
    if (r.isPlayer) return selfId || `you`;
    return r.peerId || r.id;
  }
  function racerByWire(id) {
    if (!id) return null;
    if (id === selfId || id === `you`) return q[0];
    return q.find((r) => r.peerId === id || r.id === id) || null;
  }
  function emitUse(item, target, e) {
    if (!e.isPlayer && _e !== `host`) return;
    emitNet({
      act: `use`,
      item,
      to: wireId(target),
      x: e.x,
      z: e.z,
      z1: target?.z,
    });
  }
  function applyMagnetHit(e, name) {
    if (e.shield > 0) {
      e.isPlayer && J(`SHIELD`, 0.85);
      return;
    }
    e.speed *= 0.4;
    e.z = P(e.z - 480, G);
    e.boostT = 0;
    e.hyperT = 0;
    e.isPlayer &&
      (J(sayHit(name, `magnet`), 1),
        Zt(`rgba(220,60,80,0.4)`, 0.32),
        V = Math.max(V, 10));
  }
  function applyNetItem(from, ev) {
    if (!ev || ev.t !== `item`) return;
    if (ev.act === `hit`) {
      if (ev.to !== selfId) return;
      $t(
        q[0],
        1.25,
        0.48,
        ev.item === `meteor` ? `meteor` : ev.item || `item`,
        sayHit(ev.name, ev.item),
        !0,
      );
      return;
    }
    if (ev.act !== `use`) return;
    let toMe = ev.to && ev.to === selfId,
      owner = racerByWire(from);
    if (ev.item === `laser`) {
      laserBeams.push({
        owner: from,
        target: toMe ? `you` : ev.to,
        x: ev.x ?? owner?.x ?? 0,
        z0: ev.z ?? owner?.z ?? 0,
        z1: ev.z1 ?? (ev.z || 0) + 2200,
        life: 0.2,
        max: 0.2,
        struck: !0,
      });
    } else if (ev.item === `bone`) {
      Ct.push({
        z: (ev.z ?? owner?.z ?? 0) + 140,
        x: ev.x ?? owner?.x ?? 0,
        owner: from,
        target: toMe ? `you` : ev.to,
        life: 0.55,
        kind: `bone`,
        vx: 0,
        vz: 8600,
        homing: !!ev.to,
        born: ev.z ?? 0,
        age: 0,
        netFx: !0,
      });
    } else if (ev.item === `bark`) {
      if (toMe) {
        q[0].barkT = Math.max(q[0].barkT, 2.5);
        V = Math.max(V, 16);
        J(sayHit(ev.name, `bark`), 0.9);
        Zt(`rgba(255,170,40,0.32)`, 0.28);
        Xt(O / 2, k - 88, `rgba(255,170,40,0.95)`, 28);
      }
    } else if (ev.item === `magnet`) {
      toMe && applyMagnetHit(q[0], ev.name);
    } else if (ev.item === `emp`) {
      $t(q[0], 1.25, 0.58, `emp`, sayHit(ev.name, `emp`), !0);
      q[0].empT = 1.6;
    }
  }
  function fireLaser(e) {
    let back = tn(e) === `back`,
      n = closestDir(e, back) || closestDir(e, !back);
    laserBeams.push({
      owner: e.id,
      target: n?.id ?? null,
      x: e.x,
      z0: e.z,
      z1: n ? n.z : e.z + (back ? -2200 : 2200),
      life: 0.2,
      max: 0.2,
      struck: !1,
    });
    if (e.isPlayer) {
      Q(O / 2, k - 88, `#ff4d8a`, 10, 90, `spark`);
      J(n ? `LASER · ${who(n)}` : `LASER`, 0.55);
    }
    return n;
  }
  function throwBone(e) {
    let back = tn(e) === `back`,
      n = closestDir(e, back) || closestDir(e, !back),
      d = n ? nn(e.z, n.z) : back ? -400 : 400;
    Ct.push({
      z: e.z + Math.sign(d || 1) * 140,
      x: e.x,
      owner: e.id,
      target: n?.id ?? null,
      life: 2.8,
      kind: `bone`,
      vx: n ? N((n.x - e.x) * 4.2, -2.8, 2.8) : 0,
      vz: Math.sign(d || 1) * 8600,
      homing: !!n,
      born: e.z,
      age: 0,
    });
    if (e.isPlayer)
      (J(n ? `BONE · ${who(n)}` : `BONE`, 0.75),
        Q(O / 2, k - 96, `#e8d2a0`, 8, 70, `spark`));
    return n;
  }
  function an(e, t) {
    let n = t === `mine` || t === `bone` ? null : rn(e),
      r = 0,
      i = t === `bone` ? 7000 : 7800,
      a = t === `bone` ? !1 : !!n,
      o = t === `bone` ? 2.4 : 3.4,
      s = e.x,
      c = e.z + 48;
    if (n) {
      let a = nn(e.z, n.z),
        o = n.x - e.x;
      ((i = (a >= 0 ? 1 : -1) * 7800),
        (c = e.z + Math.sign(a || 1) * 48),
        (r = N(o * 3.2, -2.6, 2.6)));
    }
    if (
      (t === `mine` && ((a = !1), (r = 0), (o = 8), (i = -40), (c = e.z - 90)),
      Ct.push({
        z: c,
        x: s,
        owner: e.id,
        target: n?.id ?? null,
        life: o,
        kind: t,
        vx: r,
        vz: i,
        homing: a,
      }),
      e.isPlayer)
    ) {
      (J(t === `mine` ? `MINE` : `SHOT`, 0.7),
        Q(
          O / 2,
          k - 96,
          t === `bone` ? `#e8d2a0` : `#ffb24a`,
          8,
          70,
          `spark`,
        ));
    }
  }
  function on(e) {
    if (
      !e.item ||
      e.spinning ||
      e.finished ||
      e.falling > 0 ||
      e.spinout > 0.35
    )
      return;
    let t = e.item;
    if (t === `laser`) {
      if (!e.itemCharges) e.itemCharges = 3;
      let n = fireLaser(e);
      e.itemCharges -= 1;
      e.isPlayer && Sfx.sfxUse();
      emitUse(`laser`, n, e);
      if (e.itemCharges <= 0) ((e.item = null), (e.itemCharges = 0));
      return;
    }
    if (t === `bone`) {
      if (!e.itemCharges) {
        e.itemCharges = 3;
        e.boneSlots = [0, 1, 2];
      }
      let n = throwBone(e);
      e.itemCharges -= 1;
      e.boneSlots && e.boneSlots.length && e.boneSlots.shift();
      e.isPlayer && Sfx.sfxUse();
      emitUse(`bone`, n, e);
      if (e.itemCharges <= 0)
        ((e.item = null), (e.itemCharges = 0), (e.boneSlots = []));
      return;
    }
    if (((e.item = null), (e.itemCharges = 0), e.isPlayer && Sfx.sfxUse(), t === `boost`))
      ((e.boostT = 5.4),
        (e.hopV = 180),
        e.isPlayer &&
          (Sfx.sfxBoost(),
          J(`BOOST`, 1.15),
          (V = Math.max(V, 9)),
          Zt(`rgba(120,210,255,0.45)`, 0.38),
          Xt(O / 2, k - 70, `rgba(120,210,255,0.9)`, 30),
          Q(O / 2, k - 80, `#9be7ff`, 18, 160, `glow`),
          Q(O / 2, k - 80, `#ff9a3a`, 10, 120, `spark`)));
    else if (t === `shield`)
      ((e.shield = 3),
        e.isPlayer &&
          (J(`SHIELD`, 1.1),
          Zt(`rgba(140,210,255,0.35)`, 0.28),
          Xt(O / 2, k - 90, `rgba(140,210,255,0.95)`, 40)));
    else if (t === `star`)
      ((e.star = 5),
        (e.boostT = Math.max(e.boostT, 5)),
        (e.speed = Math.max(e.speed, 16200)),
        e.isPlayer &&
          (Sfx.sfxStar(),
          J(`STAR`, 0.8),
          Zt(`rgba(255,210,80,0.5)`, 0.42),
          Xt(O / 2, k - 90, `rgba(255,220,90,0.95)`, 48),
          Q(O / 2, k - 90, `#ffe27a`, 22, 180, `glow`)));
    else if (t === `emp`) {
      e.isPlayer && Sfx.sfxEmp();
      let hit = [];
      for (let t of q) {
        if (t.id === e.id || t.finished) continue;
        $t(
          t,
          1.25,
          0.58,
          `emp`,
          t.isPlayer ? sayHit(who(e), `emp`) : undefined,
        ) && ((t.empT = 1.6), hit.push(who(t)));
      }
      if (e.isPlayer) {
        (J(hit.length ? `EMP · ${hit.slice(0, 2).join(` `)}` : `EMP`, 1.15),
          Xt(O / 2, k / 2, `rgba(200,240,255,1)`, 80),
          Xt(O / 2, k / 2, `rgba(120,190,255,0.8)`, 40),
          Q(O / 2, k / 2, `#d7f3ff`, 28, 260, `glow`));
      }
    } else if (t === `magnet`) {
      let n = e.place <= 1 ? null : rn(e);
      if (n && (nn(e.z, n.z) < 90 || n.shield > 0)) n = null;
      ((e.magnetT = n ? 1.7 : 0),
        (e.magnetId = n?.id ?? null),
        (e.boostT = Math.max(e.boostT, 3.2)),
        (e.speed = Math.max(e.speed, Me * 0.9)),
        (e.hopV = 180));
      emitUse(`magnet`, n, e);
      if (e.isPlayer) {
        J(n ? `MAGNET · ${who(n)}` : `MAGNET`, 0.9);
        Zt(`rgba(220,60,80,0.4)`, 0.35);
        Q(O / 2, k - 90, `#ff4d5a`, 16, 140, `glow`);
      }
    } else if (t === `bark`) {
      ((e.barkFx = 0.55), (e.hopV = Math.max(e.hopV, 280)));
      let pool = q.filter(
          (n) =>
            n.id !== e.id &&
            !n.finished &&
            n.falling <= 0 &&
            n.star <= 0 &&
            n.shield <= 0,
        ),
        n = pool.length
          ? pool[Math.floor(Math.random() * pool.length)]
          : null;
      n && (n.barkT = Math.max(n.barkT, 2.5));
      emitUse(`bark`, n, e);
      if (e.isPlayer) {
        V = Math.max(V, 16);
        J(n ? `BARK · ${who(n)}` : `BARK`, 0.85);
        Zt(`rgba(255,170,40,0.32)`, 0.28);
        Xt(O / 2, k - 88, `rgba(255,170,40,0.95)`, 28);
        Xt(O / 2, k - 88, `rgba(255,210,80,0.7)`, 48);
        Q(O / 2, k - 88, `#ffb24a`, 18, 160, `glow`);
      }
    } else if (t === `mine`) an(e, `mine`);
    else if (t === `slick`) {
      let t = Z(e.z - 980);
      (t.surface !== `gap` &&
        t.sprites.push({
          kind: `slick`,
          offset: e.x,
          taken: !1,
          respawn: 10,
          id: _t++,
          owner: e.id,
          dropT: 1.8,
        }),
        e.isPlayer &&
          (J(`SLICK`, 0.8),
          Xt(O / 2, k - 50, `rgba(60,140,50,0.85)`, 28),
          Q(O / 2, k - 56, `#3d7a32`, 10, 70, `spark`)));
    }
  }
  function sn(e, t, n) {
    return t >= e ? e <= n && t >= n : e <= n || t >= n;
  }
  function cn(e, t, n) {
    if (e.hop >= 50) return;
    let r = Math.floor(P(t, G) / A),
      i = Math.floor(P(n, G) / A),
      a = [];
    if (n >= t) for (let e = r; e <= i; e++) a.push(e);
    else {
      for (let e = r; e < W.length; e++) a.push(e);
      for (let e = 0; e <= i; e++) a.push(e);
    }
    for (let t of a) {
      let n = W[t % W.length];
      if (n) {
        for (let t of n.sprites)
          if (
            !t.taken &&
            !(
              Math.abs(e.x - t.offset) >
              (t.kind === `box` || t.kind === `coin` ? 0.34 : 0.24)
            )
          ) {
            if (t.kind === `coin`)
              ((t.taken = !0),
                (t.respawn = E === `coins` ? 3.8 : 0),
                (e.coins += 1),
                e.coins >= e.coinMark + xe &&
                  ((e.coinMark += xe),
                  (e.boostT = Math.max(e.boostT, 5)),
                  (e.hyperT = 5),
                  (e.speed = Math.max(e.speed, 17000)),
                  e.isPlayer &&
                    (Sfx.sfxBoost(),
                    Sfx.sfxStar(),
                    J(`HYPER`, 1.25),
                    (V = Math.max(V, 13)),
                    Zt(`rgba(255,170,50,0.42)`, 0.4),
                    Xt(O / 2, k - 86, `rgba(255,190,60,0.95)`, 48),
                    Q(O / 2, k - 90, `#ffb44a`, 22, 180, `glow`),
                    Q(O / 2, k - 88, `#fff4c8`, 14, 160, `spark`))),
                e.isPlayer &&
                  (Sfx.sfxCoin(), Q(O / 2 + e.x * 36, k - 150, `#e8c14a`, 7, 70)));
            else if (t.kind === `box`) {
              if (!et || (E !== `gp` && E !== `trial` && E !== `coins`))
                continue;
              !e.item &&
                !e.spinning &&
                ((t.taken = !0),
                (t.respawn = 7),
                (e.spinning = !0),
                (e.spinT = 0.42),
                e.isPlayer &&
                  (Xt(O / 2 + e.x * 36, k - 140, `rgba(90,170,255,0.9)`, 28),
                  Q(O / 2 + e.x * 36, k - 140, `#7ec8ff`, 10, 90, `glow`)));
            } else
              t.kind === `slick` &&
                t.owner !== e.id &&
                ((t.taken = !0),
                (e.slickT = 1.3),
                $t(
                  e,
                  1.2,
                  0.55,
                  `slick`,
                  e.isPlayer
                    ? sayHit(who(q.find((n) => n.id === t.owner)), `slick`)
                    : undefined,
                ),
                e.isPlayer && Q(O / 2, k - 80, `#3d7a32`, 14, 90, `spark`));
          }
      }
    }
  }
  function ln(e) {
    let t = a.accel || c;
    if (c) {
      e.speed = M * 0.4;
      return;
    }
    !t ||
      S < 0 ||
      (x - S < 0.28
        ? ((e.speed = Me * 0.58),
          (e.boostT = Math.max(e.boostT, 0.95)),
          (e.hopV = Math.max(e.hopV, 180)),
          J(`PERFECT`, 0.75),
          Sfx.sfxBoost(),
          Zt(`rgba(255,200,80,0.4)`, 0.28))
        : (e.speed = M * 0.42));
  }
  function un() {
    let ais = q.filter((e) => !e.isPlayer && !e.ghost && !e.remote),
      n = Math.min(ais.length, rt === `easy` ? 3 : 4),
      pick = seededShuffle(ais).slice(0, n),
      set = new Set(pick);
    for (let e of ais) {
      e.startBoostIn = 0;
      if (set.has(e)) {
        e.speed = Me * 0.58;
        e.boostT = Math.max(e.boostT, 0.95);
        e.hopV = Math.max(e.hopV, 180);
      } else e.speed = M * 0.42;
    }
  }
  function dn(e, t) {
    e.falling > 0 ||
      ((e.falling = 1.25),
      (e.speed = 0),
      (e.hopV = 40),
      e.isPlayer &&
        (Sfx.sfxFall(),
        J(t, 1.15),
        (V = 16),
        Q(O / 2, k - 80, `#9aa3b8`, 16, 120, `spark`)));
  }
  function fn(e, t) {
    if (e.finished) {
      e.speed = Math.max(M * 0.38, e.speed * Math.pow(0.42, t));
      e.z = P(e.z + e.speed * t, G);
      e.hopV -= 1650 * t;
      e.hop += e.hopV * t;
      e.hop < 0 && ((e.hop = 0), (e.hopV = 0));
      e.isPlayer &&
        Math.random() < 0.45 &&
        Q(O / 2 + (Math.random() - 0.5) * 50, k - 80, `#ffe27a`, 2, 40, `spark`);
      return;
    }
    if (e.ghost) {
      let t = Math.min(Ze.length - 1, Math.floor(C / 0.08)),
        n = Ze[t];
      n && ((e.x = n.x), (e.z = n.z), (e.hop = n.hop), (e.heading = n.heading));
      return;
    }
    if (e.remote) {
      let n = Xe.get(e.peerId) || Xe.get(e.id);
      if (n) {
        let age = N((performance.now() - (n.recvAt || performance.now())) / 1e3 + 0.02, 0, 0.16),
          predZ = P(n.z + (n.speed || 0) * age, G),
          dx = n.x - e.x;
        if (n.finished) {
          e.z = n.z;
          e.speed = n.speed || 0;
        } else {
          e.z = predZ;
        }
        if (Math.abs(dx) > 0.22) e.x = n.x;
        else e.x += dx * N(22 * t, 0, 1);
        e.hop += ((n.hop || 0) - e.hop) * N(14 * t, 0, 1);
        e.lean += ((n.lean || 0) - e.lean) * N(14 * t, 0, 1);
        ((e.speed = n.speed),
          (e.heading = n.heading),
          (e.coins = n.coins),
          (e.lap = n.lap),
          (e.finished = n.finished),
          (e.finishTime = n.finishTime ?? e.finishTime),
          (e.falling = n.falling),
          (e.spinout = n.spinout),
          (e.item = n.item),
          (e.boostT = n.boostT ?? e.boostT),
          (e.hyperT = n.hyperT ?? e.hyperT),
          (e.shield = n.shield ?? e.shield),
          (e.star = n.star ?? e.star),
          (e.name = n.name || e.name),
          n.sprite && (e.sprite = n.sprite));
      }
      return;
    }
    let n = Z(e.z),
      r = n.surface;
    if (
      ((e.padCool = Math.max(0, e.padCool - t)),
      (e.boostT = Math.max(0, e.boostT - t)),
      (e.hyperT = Math.max(0, e.hyperT - t)),
      (e.star = Math.max(0, e.star - t)),
      (e.empT = Math.max(0, e.empT - t)),
      (e.stun = Math.max(0, e.stun - t)),
      (e.slickT = Math.max(0, e.slickT - t)),
      (e.invuln = Math.max(0, e.invuln - t)),
      (e.shield = Math.max(0, e.shield - t)),
      (e.spinout = Math.max(0, e.spinout - t)),
      (e.magnetT = Math.max(0, e.magnetT - t)),
      (e.barkT = Math.max(0, e.barkT - t)),
      (e.barkFx = Math.max(0, e.barkFx - t)),
      (e.bumpT = Math.max(0, e.bumpT - t)),
      (e.boneArmT = Math.max(0, e.boneArmT - t)),
      (e.x += e.bumpVX * t),
      (e.bumpVX *= Math.max(0, 1 - 10 * t)),
      Math.abs(e.bumpVX) < 0.02 && (e.bumpVX = 0),
      e.magnetT > 0 && e.magnetId && gnMagnet(e, t, r),
      e.startBoostIn > 0 &&
        ((e.startBoostIn -= t),
        e.startBoostIn <= 0 &&
          ((e.startBoostIn = 0),
          (e.speed = Math.max(e.speed, Me * 0.55)),
          (e.boostT = Math.max(e.boostT, 0.9)),
          (e.hopV = Math.max(e.hopV, 170)))),
      e.spinning &&
        ((e.spinT -= t),
        e.spinT <= 0 &&
          ((e.spinning = !1),
            (e.item = Jt(e.place)),
            (e.itemCharges = e.item === `laser` || e.item === `bone` ? 3 : 0),
            (e.boneSlots = e.item === `bone` ? [0, 1, 2] : []),
            (e.boneArmT = e.item === `bone` ? 0.85 : 0),
            e.isPlayer && Sfx.sfxItemGet())),
      e.falling > 0)
    ) {
      ((e.falling -= t),
        (e.hop -= 1400 * t),
        (e.x += Math.sign(e.x || 1) * 0.55 * t),
        (e.heading += Math.sign(e.x || 1) * 3 * t),
        e.isPlayer &&
          Math.random() < 0.4 &&
          Q(O / 2 + e.x * 40, k - 40, `#c8d0dc`, 2, 40, `spark`),
        e.falling <= 0 &&
          ((e.falling = 0),
          (e.z = e.lastSafeZ),
          (e.x = e.isPlayer ? 0 : N(e.aiLine, -0.4, 0.4)),
          (e.speed = M * 0.38),
          (e.hop = 0),
          (e.hopV = 0),
          (e.heading = 0),
          (e.lean = 0),
          (e.spinout = 0),
          (e.invuln = 1.4),
          e.isPlayer && J(`RESPAWN`, 0.9)));
      return;
    }
    let i = qt(e, r),
      u = N(e.speed / M, 0, 1.6),
      d = 0,
      f = 0,
      p = !1;
    if (e.isPlayer)
      (l.hasSteer
        ? (d = l.steer)
        : s
          ? (d = o)
          : (a.left && (d += 1), a.right && --d),
        (a.accel || (c && !a.brake)) && (f = 1),
        a.brake && (f = -1),
        (p =
          Math.abs(d) > (s || l.hasSteer ? (e.hyperT > 0 ? 0.78 : 0.68) : 0.15) &&
          e.speed > M * 0.28 &&
          f >= 0),
        a.item && ((a.item = !1), on(e)),
        e.barkT > 0 && (d = -d));
    else {
      let n = q[0],
        r = Kt(n) - Kt(e);
      if (((e.aiWanderT -= t), e.aiWanderT <= 0)) {
        e.aiWanderT =
          (rt === `hard` ? 2.1 : rt === `easy` ? 1.4 : 1.7) +
          Math.random() * (rt === `hard` ? 1.1 : rt === `easy` ? 1.8 : 1.4);
        let t = Math.random(),
          w = rt === `hard` ? 0.32 : rt === `easy` ? 1.1 : 0.55;
        e.aiWander =
          t < (rt === `hard` ? 0.55 : rt === `easy` ? 0.22 : 0.4)
            ? 0
            : t < 0.64
              ? (-0.16 - Math.random() * 0.22) * w
              : (0.16 + Math.random() * 0.22) * w;
      }
      let a = e.aiWander + Math.sin(C * 0.42 + e.z * 4e-4) * (rt === `hard` ? 0.015 : rt === `easy` ? 0.04 : 0.025),
        look = rt === `hard` ? 2800 : rt === `easy` ? 1600 : 2200,
        o = Z(e.z + look),
        s = Z(e.z + 800);
      if (
        (o.curve > 0.45 && (a += 0.26),
        o.curve < -0.45 && (a -= 0.26),
        s.surface === `boost` && (a *= 0.15),
        (o.surface === `ramp` || o.surface === `gap` || s.surface === `ramp`) &&
          ((a *= 0.06), (f = 1)),
        !e.item && !e.spinning)
      ) {
        let t = Math.floor(P(e.z + 900, G) / A) % W.length,
          n = W[t]?.sprites.find((e) => e.kind === `box` && !e.taken);
        n && (a = a * 0.3 + n.offset * 0.7);
      }
      for (let t of K) {
        let n = t.z - e.z;
        (n < -G / 2 && (n += G),
          n > 40 &&
            n < 2200 &&
            Math.abs(t.x - a) < 0.46 &&
            (a += t.x >= 0 ? -0.62 : 0.62),
          n > 180 &&
            n < 980 &&
            Math.abs(t.x - e.x) < 0.42 &&
            e.hop < 24 &&
            (e.hopV = Math.max(e.hopV, rt === `easy` ? 160 : 300)));
      }
      for (let t of Ct) {
        if (t.owner === e.id) continue;
        let n = nn(e.z, t.z);
        n > 20 &&
          n < 1600 &&
          Math.abs(t.x - a) < 0.4 &&
          (a += t.x >= 0 ? -0.5 : 0.5);
      }
      let c = n.z - e.z;
      (c > G / 2 && (c -= G), c < -G / 2 && (c += G));
      c > 60 && c < 780
        ? (a = N(n.x + e.aiWander * 1.2, -0.72, 0.72))
        : c < -70 &&
          c > -640 &&
          Math.abs(e.x - n.x) < 0.28 &&
          (a = N(n.x + e.aiWander, -0.72, 0.72));
      for (let t of q) {
        if (t.id === e.id || t.finished || t.falling > 0) continue;
        let n = nn(e.z, t.z);
        if (Math.abs(n) < 360 && Math.abs(t.x - a) < 0.32)
          a += t.x >= e.x ? -0.42 : 0.42;
      }
      (a = N(a, -0.72, 0.72)),
        (e.aiLine = a),
        (d = N((a - e.x) * 1.55, -1, 1)),
        o.curve > 0.55 && (d -= 0.42),
        o.curve < -0.55 && (d += 0.42),
        Math.abs(e.x) > 0.7 && (d += e.x > 0 ? 1.5 : -1.5),
        (f = e.stun > 0 ? 0 : 1),
        (p = Math.abs(d) > 0.28 && e.speed > M * 0.28);
      (e.aiItemT -= t),
        e.aiItemT < 0 &&
          ((e.aiItemT =
            rt === `hard` ? 0.22 + Math.random() * 0.32 : rt === `easy` ? 0.7 + Math.random() * 0.8 : 0.28 + Math.random() * 0.27),
            Yt(e));
    }
    (e.stun > 0 && ((d *= 0.25), (f = Math.min(f, 0))),
      e.spinout > 0 &&
        ((d *= 0.08),
        (f = Math.min(f, 0.2)),
        (e.heading += 10 * t * Math.sign(e.x || 1)),
        e.isPlayer &&
          Math.random() < 0.55 &&
          Q(O / 2 + e.x * 30, k - 80, `#c8b48a`, 1, 40, `spark`)));
    let m = N(0.4 + u * 0.7, 0.4, 1.2),
      h = r === `ice` ? (p ? 0.88 : 0.7) : 1,
      g = (p ? (r === `ice` ? 0.92 : 0.5) : e.spinout > 0 ? 0.25 : 1) * h,
      v = t * 1.65 * m * g,
      y = (T === `olympus` ? 0.17 : T === `belt` ? 0.16 : ke) * (e.hyperT > 0 ? 0.62 : 1);
    if (
      ((e.x -= v * d * (e.isPlayer ? 1 : rt === `hard` ? 0.78 : rt === `easy` ? 0.28 : 0.55)),
      (e.x -=
        v *
        u *
        n.curve *
        y *
        (e.isPlayer ? 1 : rt === `hard` ? 0.88 : rt === `easy` ? 0.4 : 0.62) *
        (r === `ice` ? (p ? 0.7 : 1.12) : 1)),
      e.isPlayer ||
        e.barkT > 0 ||
        ((e.x += (e.aiLine - e.x) * N((rt === `hard` ? 7.2 : rt === `easy` ? 3.4 : 5.4) * t, 0, 1)),
        (e.x = N(e.x, -0.86, 0.86))),
      (e.heading += d * 2.4 * m * t),
      e.barkT > 0 &&
        (e.heading += Math.sin(performance.now() / 55 + e.z * 0.012) * 7.2 * t),
      (e.heading *= Math.max(0, 1 - 7 * t)),
      (e.lean += (d - e.lean) * N((e.isPlayer ? 10 : 3.2) * t, 0, 1)),
      e.barkT > 0 &&
        ((e.x = N(
          e.x +
            Math.sin(performance.now() / 75 + e.place * 1.7) * (e.isPlayer ? 0.55 : 1.55) * t,
          -1.05,
          1.05,
        )),
        !e.isPlayer && (e.aiLine = e.x)),
      p)
    )
      ((e.driftCharge = Math.min(1.4, e.driftCharge + t)),
        e.isPlayer && Math.random() < 0.008 && Sfx.sfxDrift(),
        e.isPlayer &&
          e.driftCharge > 0.32 &&
          Math.random() < 0.5 &&
          Q(
            O / 2 + (Math.random() - 0.5) * 40,
            k - 62,
            e.driftCharge > 0.85 ? `#ff9a3a` : `#7ec8ff`,
            1,
            28,
            `spark`,
          ));
    else if (e.driftCharge > 0.4) {
      let t = e.driftCharge > 0.85;
      ((e.boostT = Math.max(e.boostT, t ? 1.45 : 0.82)),
        (e.speed = Math.max(e.speed, (t ? Me : M) * (t ? 0.97 : 0.88))),
        e.isPlayer &&
          (J(t ? `TURBO` : `mini-turbo`, t ? 0.95 : 0.7),
          t ? Sfx.sfxBoost() : Sfx.sfxMiniTurbo(),
          (V = Math.max(V, t ? 11 : 7)),
          Q(O / 2, k - 80, t ? `#ff9a3a` : `#7ec8ff`, 16, 140, `glow`),
          Xt(
            O / 2,
            k - 74,
            t ? `rgba(255,150,50,0.85)` : `rgba(120,200,255,0.85)`,
            28,
          )),
        (e.driftCharge = 0));
    } else e.driftCharge = Math.max(0, e.driftCharge - t * 2.4);
    f > 0
      ? (e.speed += Pe * (r === `rainbow` ? 1.45 : 1) * t)
      : f < 0
        ? (e.speed += Fe * t)
        : (e.speed += Ie * t);
    let b = Math.abs(e.x);
    b < 1.05 &&
      e.hop < 24 &&
      r !== `gap` &&
      r !== `ramp` &&
      (e.lastSafeZ = e.z);
    {
      let n = e.boostT > 0 || e.star > 0;
      (b > 1.08 &&
        r !== `gap` &&
        (e.speed += Le * (n && b < 1.48 ? 0.12 : 0.5) * t),
        b > 1.32 &&
          b <= 1.62 &&
          e.isPlayer &&
          r !== `gap` &&
          !n &&
          ((V = Math.max(V, 2)), _ <= 0 && J(`EDGE`, 0.35)),
        b > (n ? 1.78 : 1.62) &&
          e.hop < 50 &&
          r !== `gap` &&
          dn(e, `Fell off`));
    }
    (e.falling <= 0 &&
      (e.isPlayer
        ? (e.x = N(e.x, -2.05, 2.05))
        : r !== `gap` && (e.x = N(e.x, -0.98, 0.98))),
      (e.speed = N(e.speed, 0, i)),
      r === `boost` &&
        e.padCool <= 0 &&
        Math.abs(e.x) < 1.05 &&
        e.falling <= 0 &&
        ((e.boostT = Math.max(e.boostT, 1.25)),
        (e.hopV = 220),
        (e.padCool = 1.05),
        (e.speed = Math.max(e.speed, Me * 0.9)),
        e.isPlayer &&
          (Sfx.sfxBoost(),
          J(`BOOST`, 0.95),
          (V = 5),
          Q(O / 2, k - 90, `#9dff7a`, 12, 110, `glow`))),
      r === `ramp` &&
        Math.abs(e.x) < 1.08 &&
        e.falling <= 0 &&
        ((e.speed = Math.max(e.speed, M * 0.78)),
        (e.hopV = Math.max(e.hopV, 580)),
        e.isPlayer &&
          e.padCool <= 0 &&
          ((e.padCool = 1.1),
          J(`JUMP`, 0.55),
          Sfx.sfxBoost(),
          (V = Math.max(V, 6)),
          Q(O / 2, k - 70, `#ffc14a`, 10, 90, `glow`))),
      r === `gap` && e.hop < 70 && dn(e, `Missed the jump`),
      (e.hopV -= 1650 * t),
      (e.hop += e.hopV * t),
      e.hop < 0 && ((e.hop = 0), (e.hopV = 0)));
    let ee = e.z;
    if (((e.z = P(e.z + e.speed * t, G)), ee > e.z + G * 0.5)) {
      let t = St.length;
      if (e.nextCp >= t || e.nextCp === 0) {
        if (((e.lap += 1), (e.nextCp = 1), e.isPlayer))
          for (let e of W)
            for (let t of e.sprites)
              t.kind === `coin` && ((t.taken = !1), (t.respawn = 0));
        e.lap >= nt
          ? ((e.finished = !0),
            (e.finishTime = C),
            (e.hopV = Math.max(e.hopV, 320)),
            (e.boostT = Math.max(e.boostT, 1.6)),
            e.isPlayer && (Sfx.sfxFinish(), J(`FINISH`, 2)))
          : e.isPlayer && (Sfx.sfxLap(), J(`LAP ${e.lap + 1}`, 1));
      }
    }
    for (let t = 1; t < St.length; t++) {
      if (e.nextCp !== t) continue;
      let n = St[t] * A;
      sn(ee, e.z, n) && ((e.nextCp += 1), r !== `gap` && (e.lastSafeZ = e.z));
    }
    (cn(e, ee, e.z),
      e.isPlayer && e.hyperT > 0
        ? Math.random() < (lo ? 0.1 : 0.28) &&
          Q(
            O / 2 + (Math.random() - 0.5) * 50,
            k - 70 - Math.random() * 36,
            `#ffc14a`,
            lo ? 1 : 2,
            36,
            `glow`,
          )
        : (e.boostT > 0 || e.star > 0) &&
          e.isPlayer &&
          Math.random() < (lo ? 0.08 : 0.28) &&
          Q(
            O / 2 + (Math.random() - 0.5) * 40,
            k - 70 - Math.random() * 30,
            e.star > 0 ? `#ffe27a` : `#8ae0ff`,
            1,
            24,
            `glow`,
          ));
  }
  function boneRam(owner, victim) {
    if (
      owner.item !== `bone` ||
      owner.itemCharges <= 0 ||
      owner.boneArmT > 0 ||
      owner.falling > 0 ||
      owner.finished ||
      victim.star > 0 ||
      victim.falling > 0 ||
      victim.finished
    )
      return !1;
    owner.itemCharges -= 1;
    owner.boneSlots && owner.boneSlots.length && owner.boneSlots.shift();
    if (owner.itemCharges <= 0)
      ((owner.item = null), (owner.itemCharges = 0), (owner.boneSlots = []));
    owner.boneArmT = Math.max(owner.boneArmT, 0.45);
    $t(
      victim,
      1.15,
      0.55,
      `bone`,
      victim.isPlayer ? sayHit(who(owner), `bone`) : undefined,
    );
    owner.isPlayer && J(`HIT ${who(victim)}`, 0.8);
    return !0;
  }
  function pn() {
    for (let e = 0; e < q.length; e++)
      for (let t = e + 1; t < q.length; t++) {
        let n = q[e],
          r = q[t];
        if (
          n.falling > 0 ||
          r.falling > 0 ||
          n.finished ||
          r.finished ||
          n.ghost ||
          r.ghost ||
          (n.remote && r.remote)
        )
          continue;
        let i = 0.34,
          a = n.z - r.z;
        (a > G / 2 && (a -= G), a < -G / 2 && (a += G));
        let o = n.x - r.x;
        if (Math.abs(a) > 420 || Math.abs(o) > i) continue;
        if (n.star > 0 && r.star <= 0) {
          ($t(
            r,
            1.05,
            0.55,
            `star`,
            r.isPlayer ? sayHit(who(n), `star`) : undefined,
          ),
            (r.bumpVX += Math.sign(o || 1) * 2.6),
            n.isPlayer && !r.isPlayer && J(`HIT ${who(r)}`, 1));
          continue;
        }
        if (r.star > 0 && n.star <= 0) {
          ($t(
            n,
            1.05,
            0.55,
            `star`,
            n.isPlayer ? sayHit(who(r), `star`) : undefined,
          ),
            (n.bumpVX += Math.sign(-o || 1) * 2.6),
            r.isPlayer && !n.isPlayer && J(`HIT ${who(n)}`, 1));
          continue;
        }
        if (boneRam(n, r) || boneRam(r, n)) {
          ((n.bumpT = Math.max(n.bumpT, 0.4)),
            (r.bumpT = Math.max(r.bumpT, 0.4)));
          continue;
        }
        let s = Math.sign(o) || (n.id < r.id ? 1 : -1),
          c = i - Math.abs(o);
        ((n.x = N(n.x + s * Math.max(c, 0.08) * 0.9, -1.08, 1.08)),
          (r.x = N(r.x - s * Math.max(c, 0.08) * 0.9, -1.08, 1.08)));
        if (Math.abs(n.x - r.x) < 0.16 && Math.abs(a) < 240) {
          let e = a >= 0 ? r : n,
            t = 260 - Math.abs(a);
          e.z = P(e.z - Math.max(40, t * 0.7), G);
        }
        let l = Math.abs(n.x - r.x) < i * 0.88,
          u = n.bumpT <= 0 && r.bumpT <= 0,
          d = n.isPlayer || r.isPlayer;
        if (l && u) {
          let e = a >= 0 ? r : n,
            t = a >= 0 ? n : r;
          e.speed = Math.min(e.speed, t.speed * 0.86);
          let i = Math.abs(a);
          if (i < 360) {
            let t = Math.min(42, (360 - i) * 0.32);
            e === n ? (n.z = P(n.z - t, G)) : (r.z = P(r.z - t, G));
          }
        }
        if (u) {
          ((n.bumpVX += s * 0.85),
            (r.bumpVX -= s * 0.85),
            (n.lean += s * 0.4),
            (r.lean -= s * 0.4));
          let e = n.speed >= r.speed ? n : r,
            t = e === n ? r : n;
          ((e.speed *= 0.97), (t.speed *= 0.92));
          if (d) {
            (Sfx.sfxBump(),
              (V = Math.max(V, 5)),
              Q(O / 2, k - 96, `#ffe8b0`, 8, 90, `spark`));
          }
        }
        ((n.bumpT = Math.max(n.bumpT, d ? 0.55 : 0.7)),
          (r.bumpT = Math.max(r.bumpT, d ? 0.55 : 0.7)));
      }
  }
  function mn(e) {
    if (u === `race` && tt && ((yt -= e), yt <= 0)) {
      let e = E === `trial`,
        t = Math.max(1, q[0]?.lap ?? 1),
        n = e ? 1 + (t - 1) * 0.28 : 1,
        r = e ? Math.min(3, 1 + t) : 2;
      yt =
        (e
          ? T === `belt`
            ? 5.4 + I() * 1.6
            : T === `olympus`
              ? 4.4 + I() * 1.4
              : 3.6 + I() * 1.4
          : T === `belt`
            ? 6.4 + I() * 2.2
            : T === `olympus`
              ? 5.4 + I() * 1.8
              : 3.2 + I() * 1.4) / n;
      let i = q[0];
      (() => {
        if (K.length >= r) return;
        let n = Math.max(2800, i.speed * 1.22),
          a = P(i.z + n, G),
          o = Z(a).surface;
        if (o === `gap` || o === `ramp`) return;
        let s = [-0.55, -0.22, 0.22, 0.55],
          x = I() < 0.5 ? N(i.x + (I() - 0.5) * 0.1, -0.7, 0.7) : s[Math.floor(I() * s.length)];
        K.push({
          z: a,
          x,
          alt: 1,
          maxAlt: 1,
          v: 0.22 + (e ? (t - 1) * 0.08 : 0),
          life: 6.2,
          landed: !1,
          wobble: I() * 8,
        });
      })();
    }
    for (let t = K.length - 1; t >= 0; t--) {
      let n = K[t];
      if (
        ((n.life -= e),
        !n.landed &&
          ((n.v +=
            (E === `trial`
              ? 0.95 + Math.max(0, (q[0]?.lap ?? 1) - 1) * 0.22
              : 0.95) * e),
          (n.alt -= n.v * e),
          n.alt <= 0))
      ) {
        ((n.alt = 0), (n.landed = !0), (n.life = Math.max(n.life, 1.05)));
        let e = q[0],
          t = Math.abs(n.z - e.z);
        (t > G / 2 && (t = G - t),
          t < 1800 &&
            e.isPlayer &&
            ((V = Math.max(V, 7)),
            Q(O / 2, k * 0.52, `#ff7a2a`, 18, 160, `glow`),
            Q(O / 2, k * 0.52, `#ffe8a0`, 10, 120, `spark`),
            Sfx.sfxMeteor()));
      }
      let r = !1;
      for (let e of q) {
        if (
          e.falling > 0 ||
          e.finished ||
          e.star > 0 ||
          (!n.landed && n.alt > 0.28)
        )
          continue;
        let t = Math.abs(e.z - n.z);
        (t > G / 2 && (t = G - t),
          t < 480 &&
            Math.abs(e.x - n.x) < 0.4 &&
            e.hop < 110 &&
            ($t(e, 1.35, 0.46, `meteor`),
            (e.hopV = Math.max(e.hopV, 70)),
            (e.bumpT = Math.max(e.bumpT, 0.28)),
            (r = !0)));
      }
      (r &&
        ((n.life = 0),
        q[0] &&
          Math.abs(n.x - q[0].x) < 0.7 &&
          Q(O / 2, k - 110, `#ff6a22`, 16, 150, `glow`)),
        n.life <= 0 && K.splice(t, 1));
    }
  }
  function hn(e) {
    for (let t = laserBeams.length - 1; t >= 0; t--) {
      let b = laserBeams[t];
      b.life -= e;
      let p = 1 - b.life / Math.max(0.01, b.max);
      if (!b.struck && p >= 0.9 && b.target) {
        let n = q.find((r) => r.id === b.target);
        b.struck = !0;
        if (n && !n.finished && n.falling <= 0) {
          let owner = q.find((r) => r.id === b.owner),
            landed = $t(
              n,
              1.25,
              0.48,
              `laser`,
              n.isPlayer ? sayHit(who(owner), `laser`) : undefined,
            );
          if (owner?.isPlayer) {
            V = Math.max(V, landed ? 8 : 4);
            J(landed ? `HIT ${who(n)}` : `BLOCKED`, 0.9);
            Q(O / 2, k * 0.42, `#ff4d8a`, 12, 90, `spark`);
          }
        }
      }
      b.life <= 0 && laserBeams.splice(t, 1);
    }
    tickOrbitBones();
    for (let t = Ct.length - 1; t >= 0; t--) {
      let n = Ct[t];
      ((n.life -= e),
        (n.age = (n.age || 0) + e),
        n.kind === `mine` && n.vz <= 400 && (n.vz *= 0.85));
      let r = n.homing && n.target ? q.find((e) => e.id === n.target) : null;
      if (r && !r.finished && r.falling <= 0) {
        let t = nn(n.z, r.z);
        n.x += (r.x - n.x) * (n.kind === `bone` ? 9.2 : 5.2) * e;
        let i = Math.max(
          n.kind === `bone` ? 6800 : 5200,
          r.speed + (n.kind === `bone` ? 2400 : 900),
        );
        n.z = P(n.z + Math.sign(t || 1) * i * e, G);
      } else
        ((n.x = N(n.x + n.vx * e, -1.25, 1.25)), (n.z = P(n.z + n.vz * e, G)));
      let i = !1;
      if (!n.netFx) {
        if ((n.age || 0) < 0.18 && n.kind === `bone`) {
          /* leave owner pack */
        } else
          for (let e of q) {
            if (e.id === n.owner || e.falling > 0 || e.finished || e.invuln > 0)
              continue;
            let t = Math.abs(e.z - n.z);
            t > G / 2 && (t = G - t);
            let r = n.kind === `mine` ? 0.28 : n.kind === `bone` ? 0.3 : 0.36,
              a = n.kind === `mine` ? 160 : n.kind === `bone` ? 150 : 280;
            if (t < a && Math.abs(e.x - n.x) < r) {
              let t = n.owner === q[0]?.id,
                r = e.shield > 0;
              ($t(
                e,
                n.kind === `mine` ? 1.5 : 1.35,
                0.42,
                n.kind === `mine` ? `mine` : n.kind === `bone` ? `bone` : `item`,
                e.isPlayer
                  ? sayHit(who(q.find((t) => t.id === n.owner)), n.kind)
                  : undefined,
              ),
                e.isPlayer
                  ? (Zt(`rgba(255,120,40,0.55)`, 0.5),
                    Xt(O / 2, k - 90, `rgba(255,140,40,1)`, 70))
                  : t &&
                    (J(r ? `BLOCKED` : `HIT ${who(e)}`, 1.05),
                    r ||
                      ((V = Math.max(V, 6)),
                      Q(
                        O / 2,
                        k * 0.42,
                        n.kind === `missile` ? `#9be7ff` : `#ffb24a`,
                        10,
                        90,
                        `spark`,
                      ))),
                (i = !0));
            }
          }
      }
      (i || n.life <= 0) && Ct.splice(t, 1);
    }
  }
  function tickOrbitBones() {
    for (let e of q) {
      if (e.item !== `bone` || e.itemCharges <= 0 || e.finished || e.falling > 0)
        continue;
      for (let t = Ct.length - 1; t >= 0; t--) {
        let n = Ct[t];
        if (n.owner === e.id || n.kind === `mine`) continue;
        let d = Math.abs(nn(e.z, n.z));
        if (d < 140 && Math.abs(e.x - n.x) < 0.34) {
          e.itemCharges -= 1;
          e.boneSlots && e.boneSlots.length && e.boneSlots.shift();
          if (e.itemCharges <= 0)
            ((e.item = null), (e.itemCharges = 0), (e.boneSlots = []));
          Ct.splice(t, 1);
          e.isPlayer && J(`BLOCKED`, 0.7);
          if (e.itemCharges <= 0) break;
        }
      }
      if (e.item !== `bone` || e.itemCharges <= 0 || e.boneArmT > 0) continue;
      for (let o of q) {
        if (
          o.id === e.id ||
          o.falling > 0 ||
          o.finished ||
          o.star > 0 ||
          o.invuln > 0
        )
          continue;
        let d = Math.abs(nn(e.z, o.z));
        if (d < 160 && Math.abs(e.x - o.x) < 0.32) {
          e.itemCharges -= 1;
          e.boneSlots && e.boneSlots.length && e.boneSlots.shift();
          if (e.itemCharges <= 0)
            ((e.item = null), (e.itemCharges = 0), (e.boneSlots = []));
          $t(
            o,
            1.15,
            0.55,
            `bone`,
            o.isPlayer ? sayHit(who(e), `bone`) : undefined,
          );
          e.boneArmT = Math.max(e.boneArmT, 0.55);
          e.isPlayer && J(`HIT ${who(o)}`, 0.8);
          break;
        }
      }
    }
  }
  function isHuman(e) {
    return !!(e.isPlayer || (e.remote && String(e.peerId || e.id).startsWith(`p-`)));
  }
  function gn() {
    let field = q.filter((e) => !e.ghost);
    field
      .sort((e, t) =>
        E === `coins`
          ? e.finished && t.finished
            ? t.coins - e.coins || e.finishTime - t.finishTime
            : t.coins - e.coins || Kt(t) - Kt(e)
          : e.finished && t.finished
            ? e.finishTime - t.finishTime
            : e.finished
              ? -1
              : t.finished
                ? 1
                : Kt(t) - Kt(e),
      )
      .forEach((e, t) => {
        e.place = t + 1;
      });
    if (u !== `race` || !q[0].finished) return;
    let humans = field.filter(isHuman),
      humansDone = humans.length === 0 || humans.every((e) => e.finished),
      lastH = Math.max(q[0].finishTime, ...humans.map((e) => e.finishTime || 0)),
      allDone = field.every((e) => e.finished),
      timedOut = C > q[0].finishTime + 30;
    if (!humansDone && !timedOut) return;
    if (_e === `guest`) {
      if (allDone || timedOut || (humansDone && C > lastH + 8)) _n();
      return;
    }
    if (allDone || timedOut || C > lastH + 3.4) {
      let n = 0;
      for (let e of field) {
        if (e.finished || isHuman(e)) continue;
        e.finished = !0;
        e.finishTime = C + n * 0.3;
        n += 1;
      }
      netTick && netTick();
      _n();
    }
  }
  function _n() {
    if (((u = `results`), Sfx.stopBed(), E === `gp`)) {
      for (let e of q) {
        if (e.ghost) continue;
        let t = we[Math.max(0, e.place - 1)] ?? 1;
        ((at[e.id] = (at[e.id] ?? 0) + t),
          (e.cupPts = at[e.id]),
          (ot[e.id] = e.coins),
          (st[e.id] = e.coinMark));
      }
      let e = q[0];
      ((z += e.finishTime || C), (R = L >= 3));
    }
    dt = [...q]
      .filter((e) => !e.ghost)
      .sort((e, t) =>
        E === `coins`
          ? t.coins - e.coins || e.finishTime - t.finishTime
          : E === `gp` && R
            ? (t.cupPts || 0) - (e.cupPts || 0) || e.finishTime - t.finishTime
            : e.finished && t.finished
              ? e.finishTime - t.finishTime
              : e.finished
                ? -1
                : t.finished
                  ? 1
                  : e.place - t.place,
      )
      .map((e, t) => ({
        id: e.id,
        name: who(e),
        place: t + 1,
        time: E === `gp` && R ? z : e.finishTime,
        coins: e.coins,
        isPlayer: e.isPlayer,
        finished: e.finished,
        cupPts: e.cupPts,
      }));
    let e = q[0],
      t = E === `gp` ? `gp:cup` : ct();
    if (E === `coins`) {
      if (e.coins > (B[t] ?? 0)) {
        B[t] = e.coins;
        try {
          localStorage.setItem(`drr-bests`, JSON.stringify(B));
        } catch {}
      }
    } else if (E === `gp`) {
      if (R && z >= 12 && (B[t] == null || z < B[t])) {
        B[t] = z;
        try {
          localStorage.setItem(`drr-bests`, JSON.stringify(B));
        } catch {}
      }
    } else if (
      e.finished &&
      e.finishTime >= 12 &&
      (B[t] == null || e.finishTime < B[t])
    ) {
      B[t] = e.finishTime;
      try {
        (localStorage.setItem(`drr-bests`, JSON.stringify(B)),
          Qe.length > 4 &&
            localStorage.setItem(`drr-ghost-${E}-${T}`, JSON.stringify(Qe)));
      } catch {}
    }
    (Sfx.stopEngine(), $(!0));
  }
  function vn(e) {
    if (
      ((_ = Math.max(0, _ - e)),
      _ <= 0 && (g = ``),
      (V *= Math.max(0, 1 - 8 * e)),
      (lt = Math.max(0, lt - e * 2.4)),
      u === `title` || u === `howto`)
    ) {
      Sfx.setEngine(0, !1, `normal`);
      return;
    }
    if (u === `pause` || u === `results`) {
      Sfx.setEngine(0, !1, `normal`);
      return;
    }
    if (u === `countdown`) {
      if (
        ((y -= e), (x += e), a.accel || c ? S < 0 && (S = x) : (S = -1), y <= 0)
      ) {
        if ((--v, v <= 0)) {
          let e = q[0];
          ((u = `race`), Sfx.sfxGo(), J(`GO`, 0.7), e && e.isPlayer && ln(e), un());
        } else (Sfx.sfxCountdown(), J(String(v), 0.8), (y = 0.85));
      }
      return;
    }
    ((C += e), (Et += (q[0]?.speed ?? 2200) * e));
    for (let t of q) fn(t, e);
    if (u === `race` && E === `trial` && (($e += e), $e >= 0.08)) {
      $e = 0;
      let e = q[0];
      (Qe.push({ x: e.x, z: e.z, hop: e.hop, heading: e.heading }),
        Qe.length > 900 && (Qe.splice(0, 200)));
    }
    (pn(), hn(e), mn(e), gn());
    spriteScan += e;
    if (spriteScan > (lo ? 0.12 : 0.05)) {
      spriteScan = 0;
      for (let t of W)
        for (let n of t.sprites)
          n.kind === `slick`
            ? ((n.dropT = Math.max(0, (n.dropT || 0) - 0.12)),
              (n.respawn -= 0.12),
              n.respawn <= 0 && (n.taken = !0))
            : n.taken &&
              n.respawn > 0 &&
              ((n.respawn -= 0.12),
              n.respawn <= 0 && ((n.taken = !1), (n.respawn = 0)));
    }
    let t = q[0];
    ((engT += e),
      engT > 0.05 &&
        ((engT = 0),
        Sfx.setEngine(
          N(t.speed / je, 0, 1),
          t.boostT > 0 || t.star > 0,
          Z(t.z).surface,
        )));
    for (let t = wt.length - 1; t >= 0; t--) {
      let n = wt[t];
      ((n.life -= e),
        n.kind === `ring`
          ? (n.size += 220 * e)
          : ((n.x += n.vx * e),
            (n.y += n.vy * e),
            (n.vy += (n.kind === `glow` ? 90 : 220) * e)),
        n.life <= 0 && wt.splice(t, 1));
    }
  }
  function yn(e, t, n, r) {
    let i = Z(e),
      a = Wt(e),
      o = k,
      s = 0,
      c = -i.curve * a;
    for (let a = 0; a < drawN; a++) {
      let l = W[(i.index + a) % W.length];
      l.looped = l.index < i.index;
      let u = l.looped ? G : 0;
      (We(l.p1, t * Te - s, n, e - u),
        We(l.p2, t * Te - s - c, n, e - u),
        (l.p1.screen.w *= 1),
        (l.p2.screen.w *= 1),
        (s += c),
        (c += l.curve),
        (l.clip = o),
        !(
          l.p1.camera.z <= Oe ||
          l.p2.screen.y >= l.p1.screen.y ||
          l.p2.screen.y >= o
        ) && (xn(l, a, r), (o = Math.min(o, l.p1.screen.y))));
    }
  }
  function bn() {
    return T === `olympus`
      ? {
          sky0: `#120418`,
          sky1: `#2a1050`,
          sky2: `#4a2080`,
          fill: `#1a1030`,
          grass: `#241848`,
          grassAlt: `#1c143c`,
          road0: `#3a2860`,
          road1: `#322050`,
          rumbleA: `#ff80d0`,
          rumbleB: `#80e0ff`,
          rumbleOutA: `#c060ff`,
          rumbleOutB: `#4080e0`,
          planet0: `#ffe0ff`,
          planet1: `#c050ff`,
          planetR: 78,
        }
      : T === `belt`
        ? {
            sky0: `#04060f`,
            sky1: `#101428`,
            sky2: `#241040`,
            fill: `#0c0a18`,
            grass: `#14102a`,
            grassAlt: `#100c22`,
            road0: `#222044`,
            road1: `#1a1836`,
            rumbleA: `#d080ff`,
            rumbleB: `#5a38a0`,
            rumbleOutA: `#6a5090`,
            rumbleOutB: `#3a2060`,
            planet0: `#7ad0ff`,
            planet1: `#3a60c8`,
            planetR: 48,
          }
        : {
            sky0: `#070812`,
            sky1: `#14182a`,
            sky2: `#2a1830`,
            fill: `#10141c`,
            grass: `#4a2c1c`,
            grassAlt: `#3a2214`,
            road0: `#2a3144`,
            road1: `#232a3b`,
            rumbleA: `#c45a3a`,
            rumbleB: `#c45a3a`,
            rumbleOutA: `#8a909c`,
            rumbleOutB: `#7a3020`,
            planet0: `#e07a48`,
            planet1: `#9a3a28`,
            planetR: 70,
          };
  }
  function drawM7RoadStrip(img, xNear, yNear, wNear, xFar, yFar, wFar, segIndex) {
    if (!img || !img.complete || !img.naturalWidth) return !1;
    let y0 = Math.floor(yFar),
      y1 = Math.ceil(yNear);
    if (y1 <= y0) return !1;
    let th = 512,
      tw = img.naturalWidth || th,
      // Warp: tileWorldLength ~100wu; A=200 → ~2 tile wraps per seg
      tileWorldLength = 100,
      vPer = th * (A / tileWorldLength),
      dy = y1 - y0,
      step = lo
        ? wNear < 28 || dy < 6
          ? 3
          : 2
        : wNear < 20
          ? 2
          : 1;
    for (let y = y0; y < y1; y += step) {
      let t = (y - y0) / dy,
        cx = xFar + (xNear - xFar) * t,
        hw = wFar + (wNear - wFar) * t,
        left = cx - hw,
        width = hw * 2;
      if (width < 0.5) continue;
      // U: full 0→1 across asphalt trap; V: crawl along track
      let v = P((segIndex + t) * vPer, th),
        sy = Math.floor(v),
        sh = Math.max(1, Math.min(step, th - sy));
      n.drawImage(img, 0, sy, tw, sh, left, y, width, step);
    }
    return !0;
  }
  function xn(e, t, r) {
    let i = e.p1.screen.x,
      a = e.p1.screen.y,
      o = e.p1.screen.w,
      s = e.p2.screen.x,
      c = e.p2.screen.y,
      l = e.p2.screen.w,
      u = Math.floor(e.index / 3) % 2 == 0,
      d = bn(),
      f,
      p,
      m,
      h = `transparent`,
      texRoad = !1;
    if (e.surface === `rainbow`) {
      let t = e.index * 11 + r * 80,
        n = T === `olympus` ? 28 : T === `belt` ? -18 : 0;
      ((f = He(t + n, 78, u ? 52 : 44)),
        (p = He(t + n + 40, 85, 62)),
        (m = He(t + n + 40, 70, 38)),
        (h = `rgba(255,255,255,0.32)`));
    } else if (e.surface === `gap`) {
      let t = Math.max(0.8, a - c + 1.2),
        r = n.createLinearGradient(0, c, 0, a);
      (r.addColorStop(0, `#000000`),
        r.addColorStop(0.45, `#02010a`),
        r.addColorStop(1, `#000000`),
        (n.fillStyle = r),
        n.fillRect(0, c, O, t),
        (n.fillStyle = `rgba(210,220,255,0.7)`));
      let i = (e.index * 47 + 13) >>> 0;
      for (let e = 0; e < 8; e++) {
        let r = (((i * (e + 3) * 19) % 997) / 997) * O,
          a = c + (((i >> (e + 2)) % 17) / 17) * t,
          o = 0.8 + (e % 3) * 0.6;
        n.fillRect(r, a, o, o);
      }
      ((n.fillStyle = `rgba(40,10,70,0.18)`), n.fillRect(0, c, O, t));
      return;
    } else
      e.surface === `ramp`
        ? ((f = u ? `#c45a20` : `#e07828`),
          (p = `#ffe08a`),
          (m = `#8a4010`),
          (h = `#fff3c0`))
        : e.surface === `boost`
          ? ((f = u ? `#1f6b3a` : `#17824a`),
            (p = `#c6ff6a`),
            (m = `#5a8a2a`),
            (h = `#d4ff7a`))
          : e.surface === `ice`
            ? ((f = u ? `#9ec8e8` : `#7ab0d8`),
              (p = `#e8f6ff`),
              (m = `#4a88c8`),
              (h = `rgba(255,255,255,0.55)`))
            : ((f = u ? d.road0 : d.road1),
              (p = u ? d.rumbleA : d.rumbleB),
              (m = u ? d.rumbleOutA : d.rumbleOutB),
              (h = `rgba(230,230,240,0.28)`),
              (texRoad = T === `highway`));
    ((n.fillStyle =
        T === `highway` ? (u ? `#3a2418` : `#2e1c12`) : d.fill),
      n.fillRect(0, c, O, Math.max(0.6, a - c + 1.1)));
    let g = Be(o),
      _ = Be(l),
      v = o > 24;
    if (v) {
      let t = Math.max(6, g * (T === `highway` ? 9 : 1.6)),
        r = Math.max(5, _ * (T === `highway` ? 9 : 1.6)),
        d =
          T === `olympus`
            ? u
              ? `#2a1844`
              : `#221438`
            : T === `belt`
              ? u
                ? `#1a1436`
                : `#14102c`
              : u
                ? `#4a2c1c`
                : `#3a2214`;
      // Mario Kart: dress full screen sides + purple neon rail
      T === `highway`
        ? (F(n, 0, a + 1, i - o - g, a + 1, s - l - _, c, 0, c, d),
          F(n, i + o + g, a + 1, O, a + 1, O, c, s + l + _, c, d),
          F(
            n,
            i - o - g - Math.max(3, g * 0.35),
            a + 1,
            i - o - g,
            a + 1,
            s - l - _,
            c,
            s - l - _ - Math.max(2, _ * 0.35),
            c,
            u ? `#a050ff` : `#7030c8`,
          ),
          F(
            n,
            i + o + g,
            a + 1,
            i + o + g + Math.max(3, g * 0.35),
            a + 1,
            s + l + _ + Math.max(2, _ * 0.35),
            c,
            s + l + _,
            c,
            u ? `#a050ff` : `#7030c8`,
          ))
        : (F(
            n,
            i - o - g - t,
            a + 1,
            i - o - g,
            a + 1,
            s - l - _,
            c,
            s - l - _ - r,
            c,
            d,
          ),
          F(
            n,
            i + o + g,
            a + 1,
            i + o + g + t,
            a + 1,
            s + l + _ + r,
            c,
            s + l + _,
            c,
            d,
          ));
      let f = (e.index * 2654435761) >>> 0;
      n.fillStyle =
        T === `olympus`
          ? `rgba(220,140,255,0.22)`
          : T === `belt`
            ? `rgba(180,110,255,0.22)`
            : T === `highway`
              ? `rgba(220,140,80,0.35)`
              : `rgba(180,200,230,0.2)`;
      for (let e = 0; e < (T === `highway` ? 14 : 8); e++) {
        let t = ((f >>> (e * 3)) & 15) / 15,
          r = c + (a - c) * t,
          u = s + (i - s) * t,
          d = l + (o - l) * t,
          p = (f >>> e) & 1,
          m =
            (T === `highway` ? 1.35 : 1.15) +
            ((f >>> (e + 6)) & 7) * (T === `highway` ? 0.18 : 0.1),
          h = p ? u - d * m : u + d * m;
        n.fillRect(h, r, 2 + (e % 3), T === `highway` ? 2.2 : 1.4);
      }
      if (T === `belt`) {
        let e = Math.max(2, g * 0.22),
          t = Math.max(2, _ * 0.22);
        (F(
          n,
          i - o - e,
          a + 1,
          i - o,
          a + 1,
          s - l,
          c,
          s - l - t,
          c,
          `#d070ff`,
        ),
          F(
            n,
            i + o,
            a + 1,
            i + o + e,
            a + 1,
            s + l + t,
            c,
            s + l,
            c,
            `#70e0ff`,
          ));
      }
    }
    let y = g * 0.55,
      b = _ * 0.55;
    // Procedural rumble/rails always; Mode-7 asphalt only on highway normal
    v &&
      (F(
        n,
        i - o - g,
        a + 1,
        i - o - y,
        a + 1,
        s - l - b,
        c,
        s - l - _,
        c,
        m,
      ),
        F(n, i + o + y, a + 1, i + o + g, a + 1, s + l + _, c, s + l + b, c, m),
        F(n, i - o - y, a + 1, i - o, a + 1, s - l, c, s - l - b, c, p),
        F(n, i + o, a + 1, i + o + y, a + 1, s + l + b, c, s + l, c, p));
    !(
      texRoad &&
      drawM7RoadStrip(vt.roadHighwayM7, i, a + 1, o, s, c, l, e.index)
    ) && F(n, i - o, a + 1, i + o, a + 1, s + l, c, s - l, c, f);
    if (v && o > 22) {
      let t = Math.max(5, o * 0.2),
        r = Math.max(4, l * 0.2),
        d =
          T === `olympus`
            ? u
              ? `#d080ff`
              : `#70e0ff`
            : T === `belt`
              ? u
                ? `#c060f0`
                : `#50d0f0`
              : u
                ? `#d0d4dc`
                : `#8e949e`,
        f = T === `olympus` || T === `belt` ? `#f0c8ff` : `#eef1f6`;
      for (let u of [-1, 1]) {
        let p = i + u * (o + g * 0.12),
          m = s + u * (l + _ * 0.12);
        (F(
          n,
          p - 1.5,
          a - t,
          p + 1.5,
          a - t,
          m + 1.2,
          c - r,
          m - 1.2,
          c - r,
          f,
        ),
          e.index % 2 == 0 &&
            o > 9 &&
            ((n.fillStyle = d),
            n.fillRect(
              p - Math.max(1.1, o * 0.016),
              a - t,
              Math.max(2.2, o * 0.03),
              t + 1,
            )));
      }
    }
    if (e.index <= 1) {
      for (let t = 0; t < 14; t++) {
        let r = t / 14,
          u = (t + 1) / 14,
          d = i - o + r * 2 * o,
          f = i - o + u * 2 * o,
          p = s - l + r * 2 * l,
          m = s - l + u * 2 * l,
          h = (t + e.index) % 2 == 0;
        F(n, d, a + 1, f, a + 1, m, c, p, c, h ? `#f3f4f8` : `#14161e`);
      }
      if (e.index === 0 && o > 28) {
        let e = Math.max(18, o * 0.62);
        ((n.fillStyle = `#e07a48`),
          n.fillRect(i - o - 5, a - e, Math.max(4, o * 0.05), e),
          n.fillRect(
            i + o - Math.max(3, o * 0.04),
            a - e,
            Math.max(4, o * 0.05),
            e,
          ),
          (n.fillStyle = `#70e0ff`),
          n.fillRect(i - o, a - e, o * 2, Math.max(6, o * 0.08)));
        for (let t = 0; t < 10; t++) {
          n.fillStyle = t % 2 == 0 ? `#111318` : `#f6f7fb`;
          let r = i - o + (t / 10) * o * 2;
          n.fillRect(r, a - e, (o * 2) / 10 + 0.5, Math.max(6, o * 0.08));
        }
        o > 70 &&
          (n.save(),
          (n.font = `bold ${Math.max(11, Math.min(22, o * 0.12))}px ui-sans-serif, system-ui`),
          (n.textAlign = `center`),
          (n.fillStyle = `#ff4b4b`),
          n.fillText(`START / FINISH`, i, a - e - 8),
          n.restore());
      }
    }
    if (e.surface === `boost` || e.surface === `ramp`) {
      let t = o * 0.22,
        r = l * 0.22;
      F(
        n,
        i - t,
        a + 1,
        i + t,
        a + 1,
        s + r,
        c,
        s - r,
        c,
        e.surface === `ramp`
          ? `rgba(255,220,120,0.35)`
          : `rgba(190,255,120,0.35)`,
      );
    }
    if (u && v) {
      let e = Math.max(1.2, Ve(o) * 0.7),
        t = Math.max(1, Ve(l) * 0.7),
        r = (o * 2) / Ae,
        u = (l * 2) / Ae,
        d = i - o + r,
        f = s - l + u;
      for (let i = 1; i < Ae; d += r, f += u, i++)
        F(n, d - e / 2, a + 1, d + e / 2, a + 1, f + t / 2, c, f - t / 2, c, h);
    }
  }
  function Sn(e, t, n) {
    if (n === `ship`) {
      let e = Math.max(12, 265 * t);
      return { destW: Math.max(14, e * 1.08), destH: e };
    }
    let r = Math.max(10, 280 * t),
      i = Math.max(12, r * (e && e.naturalWidth ? e.height / e.width : 1));
    return ((i *= n === `coin` ? 0.9 : 0.92), { destW: r, destH: i });
  }
  function Cn(e, t, r, i, a, o) {
    if (o > 0.15) return;
    let s = N(a / 220, 0, 1);
    (n.save(),
      (n.globalAlpha = 0.5 * (1 - s * 0.65)),
      (n.fillStyle = `#000`),
      n.beginPath(),
      n.ellipse(
        e + i * 10,
        t + 6 + s * 10,
        r * (0.52 + s * 0.1),
        r * (0.1 + s * 0.035),
        0,
        0,
        Math.PI * 2,
      ),
      n.fill(),
      n.restore());
  }
  function wn(e, t, r, i, a, o = {}) {
    let s = o.kind ?? `ship`,
      c = o.lean ?? 0,
      { destW: l, destH: u } = Sn(e, i, s);
    (o.skipShadow || Cn(t, r, l, c, o.hop ?? 0, o.falling ?? 0),
      n.save(),
      n.translate(t, r),
      s === `ship` &&
        n.rotate(
          -c * 0.12 +
            (o.falling ? o.falling * 0.35 * Math.sign(c || 1) : 0) +
            (o.spin ?? 0),
        ));
    let d = !!(e && e.complete && e.naturalWidth);
    if (s === `coin`) {
      let t = Math.sin(performance.now() / 180 + (o.id ?? 0)),
        r = Math.max(0.1, Math.abs(t));
      (n.scale(r, 1),
        d
          ? n.drawImage(e, -l / 2, -u, l, u)
          : ((n.fillStyle = a),
            n.beginPath(),
            n.ellipse(0, -u / 2, l / 2, u / 2, 0, 0, Math.PI * 2),
            n.fill()));
    } else if (s === `box`) {
      let t = Math.sin(performance.now() / 220 + (o.id ?? 0) * 0.7),
        r = Math.max(0.28, Math.abs(t));
      (n.scale(r, 1),
        d
          ? n.drawImage(e, -l / 2, -u, l, u)
          : ((n.fillStyle = a), n.fillRect(-l / 2, -u, l, u)));
    } else
      d
        ? n.drawImage(e, -l / 2, -u, l, u)
        : ((n.fillStyle = a),
          n.beginPath(),
          n.moveTo(0, -u),
          n.lineTo(l * 0.32, -u * 0.2),
          n.lineTo(l * 0.18, 0),
          n.lineTo(-l * 0.18, 0),
          n.closePath(),
          n.fill());
    return (n.restore(), { destW: l, destH: u });
  }
  function Tn(e, t, n) {
    let r = Wt(n),
      i = e.p1.screen.scale + (e.p2.screen.scale - e.p1.screen.scale) * r,
      a = e.p1.screen.x + (e.p2.screen.x - e.p1.screen.x) * r,
      o = e.p1.screen.y + (e.p2.screen.y - e.p1.screen.y) * r;
    return { x: a + i * t * Te * (O / 2), y: o, scale: i };
  }
  function En(e, t, r, i, a) {
    if (i.falling > 0 || i.speed < 8 || i.spinout > 0.55) return;
    let o = i.boostT > 0 || i.star > 0,
      s = i.hyperT > 0,
      // MK-weight plume lengths (ship-w): idle 0.60 · BOOST 2.25× · HYPER 2.75× (VFX_ATTACH)
      idle = 0.6,
      pulse = 0.96 + Math.sin(performance.now() / 42 + a) * 0.04,
      tier = s ? idle * 2.75 : o ? idle * 2.25 : idle,
      l = Math.max(18, r * tier * pulse),
      u = Math.max(8, r * (s ? 0.28 : o ? 0.22 : 0.14));
    (n.save(),
      (n.imageSmoothingEnabled = !0),
      (n.globalCompositeOperation = `lighter`),
      (n.fillStyle = s
        ? `rgba(255,170,40,0.4)`
        : o
          ? `rgba(80,170,255,0.28)`
          : `rgba(255,90,20,0.28)`),
      n.beginPath(),
      n.ellipse(e, t + 3, u * 1.15, u * 0.7, 0, 0, Math.PI * 2),
      n.fill());
    let d = n.createLinearGradient(e, t, e, t + l);
    (d.addColorStop(0, `rgba(255,245,200,0.95)`),
      d.addColorStop(
        0.18,
        s
          ? `rgba(255,230,140,0.95)`
          : o
            ? `rgba(170,220,255,0.9)`
            : `rgba(255,190,70,0.95)`,
      ),
      d.addColorStop(
        0.5,
        s
          ? `rgba(255,140,30,0.75)`
          : o
            ? `rgba(70,150,255,0.55)`
            : `rgba(255,90,20,0.7)`,
      ),
      d.addColorStop(1, `rgba(255,30,0,0)`),
      (n.fillStyle = d),
      n.beginPath(),
      n.moveTo(e - u, t),
      n.bezierCurveTo(
        e - u * 0.75,
        t + l * 0.3,
        e - u * 0.2,
        t + l * 0.7,
        e,
        t + l,
      ),
      n.bezierCurveTo(
        e + u * 0.2,
        t + l * 0.7,
        e + u * 0.75,
        t + l * 0.3,
        e + u,
        t,
      ),
      n.closePath(),
      n.fill(),
      (n.fillStyle = `rgba(255,255,230,0.85)`),
      n.beginPath(),
      n.ellipse(e, t + l * 0.06, u * 0.38, l * 0.12, 0, 0, Math.PI * 2),
      n.fill(),
      n.restore());
  }
  function Dn(e, t, racer) {
    let r = bt[racer.sprite] ?? { l: 0.33, r: 0.67, y: 0.9, s: 1 },
      i = e * (0.88 + 0.12 * r.y),
      a = t * (r.y - 1) * 0.92,
      o = e * (r.s ?? 1) * 0.92;
    En((r.l - 0.5) * i, a, o, racer, 0);
    r.c != null && En((r.c - 0.5) * i, a, o * 1.05, racer, 0.85);
    En((r.r - 0.5) * i, a, o, racer, 1.7);
  }
  function On(e, t, r, i) {
    let a = vt[e.sprite],
      o = Sn(a, i, `ship`),
      s = o.destW * 1.12,
      c = o.destH * 0.5;
    Cn(t, r, s * 1.05, e.lean, e.hop, e.falling);
    let l = e.invuln > 0.7 && Math.floor(performance.now() / 80) % 2 == 0;
    n.save();
    n.translate(t, r);
    e.ghost && (n.globalAlpha = 0.4);
    e.hyperT > 0 &&
      !lo &&
      ((n.shadowColor = `rgba(255,180,50,0.85)`), (n.shadowBlur = 16));
    n.rotate(
      -e.lean * (e.isPlayer ? 0.09 : 0.04) +
        (e.falling > 0 ? e.falling * 0.35 * Math.sign(e.lean || 1) : 0) +
        e.spinout * (e.isPlayer ? 5.2 : 4.2),
    );
    l && (n.globalAlpha = 0.42);
    if (a && a.complete && a.naturalWidth) {
      let tw = a.naturalWidth,
        th = a.naturalHeight,
        srcTop = th * 0.05,
        srcH = th - srcTop,
        hi = !lo && (e.isPlayer || i > 0.2),
        slices = lo ? 8 : hi ? 12 : 8,
        ghost = lo ? 1 : hi ? 2 : 1;
      for (let g = ghost; g >= 0; g--) {
        let gy = g * 1.85;
        n.save();
        g > 0
          ? (n.globalAlpha = (l ? 0.1 : 0.2) * (1 - g / (ghost + 1.5)))
          : l && (n.globalAlpha = 0.42);
        for (let k = 0; k < slices; k++) {
          let u0 = k / slices,
            u1 = (k + 1) / slices,
            sy = srcTop + u0 * srcH,
            sh = Math.max(1, (u1 - u0) * srcH + 1.1),
            w = s * (0.5 + 0.5 * (u0 * 0.25 + u0 * u0 * 0.75)),
            y0 = -c * (1 - u0 ** 1.28),
            y1 = -c * (1 - u1 ** 1.28),
            dh = Math.max(1, y1 - y0 + 0.9);
          n.drawImage(a, 0, sy, tw, sh, -w / 2, y0 + gy, w, dh);
        }
        n.restore();
      }
    } else
      ((n.fillStyle = e.color),
        n.beginPath(),
        n.moveTo(0, -c),
        n.lineTo(s * 0.38, -c * 0.12),
        n.lineTo(s * 0.22, 0),
        n.lineTo(-s * 0.22, 0),
        n.closePath(),
        n.fill());
    return (
      (n.globalAlpha = 1),
      Dn(s, c, e),
      n.restore(),
      kn(e, t, r, s, c),
      { destW: s, destH: c }
    );
  }
  function kn(e, t, r, i, a) {
    let o = performance.now(),
      s = t,
      c = r - a * 0.42;
    if (e.shield > 0) {
      n.save();
      let e = n.createRadialGradient(s, c, 12, s, c, i * 0.92);
      (e.addColorStop(0, `rgba(160,220,255,0.08)`),
        e.addColorStop(0.7, `rgba(120,200,255,0.18)`),
        e.addColorStop(1, `rgba(180,230,255,0.5)`),
        (n.fillStyle = e),
        n.beginPath(),
        n.ellipse(s, c, i * 0.8, a * 0.72, 0, 0, Math.PI * 2),
        n.fill(),
        (n.strokeStyle = `rgba(200,240,255,0.85)`),
        (n.lineWidth = 2.5),
        n.stroke(),
        n.restore());
    }
    if (e.star > 0) {
      (n.save(), (n.globalCompositeOperation = `lighter`));
      let e = n.createRadialGradient(s, c, 10, s, c, i * 0.8);
      (e.addColorStop(0, `rgba(255,230,140,0.25)`),
        e.addColorStop(1, `rgba(255,200,60,0)`),
        (n.fillStyle = e),
        n.beginPath(),
        n.ellipse(s, c, i * 0.62, a * 0.55, 0, 0, Math.PI * 2),
        n.fill());
      for (let e = 0; e < (lo ? 4 : 8); e++) {
        let t = o * 0.004 + (Math.PI / 4) * e;
        ((n.fillStyle = e % 2 ? `#fff6c8` : `#ffd24a`),
          n.beginPath(),
          n.arc(
            s + Math.cos(t) * i * 0.55,
            c + Math.sin(t) * a * 0.5,
            3.2,
            0,
            Math.PI * 2,
          ),
          n.fill());
      }
      n.restore();
    }
  }
  function An(e, t) {
    let mine = e.kind === `mine`,
      bone = e.kind === `bone`,
      laser = e.kind === `laser`,
      r = Math.max(8, t.scale * (mine ? 95 : bone ? 170 : laser ? 200 : 280));
    r = mine ? N(r, 10, 42) : bone ? N(r, 16, 34) : laser ? N(r, 18, 40) : N(r, 26, 74);
    n.save();
    n.translate(t.x, t.y);
    n.fillStyle = `rgba(8,10,16,0.32)`;
    n.beginPath();
    n.ellipse(0, 4, r * (mine ? 0.5 : 0.38), r * 0.12, 0, 0, Math.PI * 2);
    n.fill();
    n.translate(0, -r * (mine ? 0.2 : 0.42));
    if (mine) {
      n.fillStyle = `#2a1a12`;
      n.beginPath();
      n.arc(0, 0, r * 0.55, 0, Math.PI * 2);
      n.fill();
      n.fillStyle = `#c45a20`;
      n.beginPath();
      n.arc(0, 0, r * 0.38, 0, Math.PI * 2);
      n.fill();
      n.fillStyle = `#ffd2a0`;
      n.beginPath();
      n.arc(-r * 0.1, -r * 0.1, r * 0.12, 0, Math.PI * 2);
      n.fill();
      n.strokeStyle = `#e8c090`;
      n.lineWidth = Math.max(1.5, r * 0.08);
      for (let i = 0; i < 6; i++) {
        let a = (i / 6) * Math.PI * 2;
        n.beginPath();
        n.moveTo(Math.cos(a) * r * 0.38, Math.sin(a) * r * 0.38);
        n.lineTo(Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72);
        n.stroke();
      }
      n.restore();
      return;
    }
    let ang =
      Math.atan2(e.vx * 0.55, Math.max(0.2, Math.abs(e.vz) / 4e3)) +
      (e.vz < 0 ? Math.PI : 0);
    if (e.kind === `comet`)
      ang += Math.sin(performance.now() / 90 + e.z * 0.01) * 0.12;
    n.rotate(ang - Math.PI / 2);
    n.lineJoin = `round`;
    n.lineCap = `round`;
    if (bone) {
      drawBoneAsset(r);
      n.restore();
      return;
    }
    if (e.kind === `laser`) {
      n.save();
      n.globalCompositeOperation = `lighter`;
      n.fillStyle = `rgba(255,40,110,0.35)`;
      n.beginPath();
      n.ellipse(r * 0.1, 0, r * 1.35, r * 0.42, 0, 0, Math.PI * 2);
      n.fill();
      n.fillStyle = `#ff4d8a`;
      n.beginPath();
      n.roundRect(-r * 1.05, -r * 0.22, r * 2.1, r * 0.44, r * 0.22);
      n.fill();
      n.fillStyle = `#ffe6f2`;
      n.beginPath();
      n.roundRect(-r * 0.7, -r * 0.1, r * 1.5, r * 0.2, r * 0.1);
      n.fill();
      n.restore();
      n.restore();
      return;
    }
    let spr = vt[e.kind];
    if (spr && spr.complete && spr.naturalWidth) {
      let w = r * (e.kind === `bone` ? 2.4 : 2.55),
        h = w * (spr.naturalHeight / spr.naturalWidth);
      n.drawImage(spr, -w / 2, -h / 2, w, h);
      n.restore();
      return;
    }
    let flick = 0.82 + 0.18 * Math.sin(performance.now() / 38 + e.z * 0.01);
    if (e.kind === `missile`) {
      n.save();
      n.globalCompositeOperation = `lighter`;
      n.fillStyle = `rgba(255,60,10,${0.4 * flick})`;
      n.beginPath();
      n.moveTo(-r * 0.18, r * 0.46);
      n.lineTo(0, r * (1.18 * flick));
      n.lineTo(r * 0.18, r * 0.46);
      n.closePath();
      n.fill();
      n.fillStyle = `rgba(255,200,70,${0.9 * flick})`;
      n.beginPath();
      n.moveTo(-r * 0.09, r * 0.46);
      n.lineTo(0, r * (0.86 * flick));
      n.lineTo(r * 0.09, r * 0.46);
      n.closePath();
      n.fill();
      n.fillStyle = `rgba(255,255,230,${0.95 * flick})`;
      n.beginPath();
      n.moveTo(-r * 0.04, r * 0.46);
      n.lineTo(0, r * 0.62);
      n.lineTo(r * 0.04, r * 0.46);
      n.closePath();
      n.fill();
      n.restore();
      n.fillStyle = `#2a1c16`;
      n.beginPath();
      n.ellipse(-r * 0.08, r * 0.48, r * 0.08, r * 0.055, 0, 0, Math.PI * 2);
      n.fill();
      n.beginPath();
      n.ellipse(r * 0.08, r * 0.48, r * 0.08, r * 0.055, 0, 0, Math.PI * 2);
      n.fill();
      n.strokeStyle = `#1a1210`;
      n.lineWidth = Math.max(1.8, r * 0.07);
      n.fillStyle = `#f0c84a`;
      n.beginPath();
      n.moveTo(-r * 0.12, r * 0.06);
      n.lineTo(-r * 0.48, r * 0.5);
      n.lineTo(-r * 0.12, r * 0.4);
      n.closePath();
      n.fill();
      n.stroke();
      n.beginPath();
      n.moveTo(r * 0.12, r * 0.06);
      n.lineTo(r * 0.48, r * 0.5);
      n.lineTo(r * 0.12, r * 0.4);
      n.closePath();
      n.fill();
      n.stroke();
      n.fillStyle = `#e24b3a`;
      n.beginPath();
      n.moveTo(0, -r * 0.88);
      n.bezierCurveTo(r * 0.2, -r * 0.5, r * 0.24, r * 0.02, r * 0.17, r * 0.42);
      n.lineTo(-r * 0.17, r * 0.42);
      n.bezierCurveTo(-r * 0.24, r * 0.02, -r * 0.2, -r * 0.5, 0, -r * 0.88);
      n.closePath();
      n.fill();
      n.stroke();
      n.fillStyle = `#fff4d6`;
      n.beginPath();
      n.moveTo(0, -r * 0.88);
      n.lineTo(r * 0.1, -r * 0.5);
      n.lineTo(-r * 0.1, -r * 0.5);
      n.closePath();
      n.fill();
      n.stroke();
      n.fillStyle = `rgba(255,255,255,0.28)`;
      n.beginPath();
      n.ellipse(-r * 0.06, -r * 0.12, r * 0.05, r * 0.16, -0.25, 0, Math.PI * 2);
      n.fill();
      n.fillStyle = `#4aa0e8`;
      n.beginPath();
      n.ellipse(0, -r * 0.08, r * 0.08, r * 0.11, 0, 0, Math.PI * 2);
      n.fill();
      n.stroke();
    } else {
      n.save();
      n.globalCompositeOperation = `lighter`;
      n.fillStyle = `rgba(255,70,10,${0.45 * flick})`;
      n.beginPath();
      n.moveTo(-r * 0.22, r * 0.12);
      n.quadraticCurveTo(-r * 0.12, r * 0.62, 0, r * (1.22 * flick));
      n.quadraticCurveTo(r * 0.12, r * 0.62, r * 0.22, r * 0.12);
      n.closePath();
      n.fill();
      n.fillStyle = `rgba(255,190,60,${0.8 * flick})`;
      n.beginPath();
      n.moveTo(-r * 0.12, r * 0.12);
      n.quadraticCurveTo(-r * 0.06, r * 0.48, 0, r * 0.88);
      n.quadraticCurveTo(r * 0.06, r * 0.48, r * 0.12, r * 0.12);
      n.closePath();
      n.fill();
      n.fillStyle = `rgba(255,255,220,${0.9 * flick})`;
      n.beginPath();
      n.moveTo(-r * 0.05, r * 0.12);
      n.lineTo(0, r * 0.5);
      n.lineTo(r * 0.05, r * 0.12);
      n.closePath();
      n.fill();
      n.restore();
      let ice = n.createRadialGradient(-r * 0.1, -r * 0.22, 1, 0, -r * 0.08, r * 0.5);
      ice.addColorStop(0, `#fffce8`);
      ice.addColorStop(0.4, `#c8f4ff`);
      ice.addColorStop(1, `#4a88c0`);
      n.fillStyle = ice;
      n.beginPath();
      n.moveTo(0, -r * 0.58);
      n.lineTo(r * 0.32, -r * 0.32);
      n.lineTo(r * 0.42, 0.04 * r);
      n.lineTo(r * 0.16, r * 0.28);
      n.lineTo(-r * 0.2, r * 0.24);
      n.lineTo(-r * 0.42, -r * 0.04);
      n.lineTo(-r * 0.24, -r * 0.42);
      n.closePath();
      n.fill();
      n.strokeStyle = `#234868`;
      n.lineWidth = Math.max(1.7, r * 0.065);
      n.stroke();
      n.fillStyle = `#fffce8`;
      n.beginPath();
      n.ellipse(-r * 0.1, -r * 0.22, r * 0.13, r * 0.1, -0.4, 0, Math.PI * 2);
      n.fill();
      n.strokeStyle = `rgba(40,70,110,0.55)`;
      n.lineWidth = Math.max(1, r * 0.03);
      n.beginPath();
      n.moveTo(-r * 0.04, -r * 0.28);
      n.lineTo(r * 0.14, -r * 0.02);
      n.moveTo(-r * 0.18, -r * 0.06);
      n.lineTo(r * 0.06, -r * 0.18);
      n.stroke();
    }
    n.restore();
  }
  function drawBoneAsset(r) {
    let L = r * 1.05,
      th = Math.max(2.4, r * 0.32),
      knob = Math.max(3.2, th * 0.95);
    n.lineJoin = `round`;
    n.lineCap = `round`;
    n.strokeStyle = `#1a1008`;
    n.lineWidth = Math.max(2, r * 0.14);
    n.fillStyle = `#c49252`;
    n.beginPath();
    n.roundRect(-L - 1, -th * 0.5 + 1.5, L * 2 + 2, th, th * 0.5);
    n.fill();
    n.fillStyle = `#f0d2a0`;
    n.beginPath();
    n.roundRect(-L, -th * 0.5, L * 2, th, th * 0.5);
    n.fill();
    n.stroke();
    let knobs = [
      [-L, -th * 0.72],
      [-L, th * 0.72],
      [L, -th * 0.72],
      [L, th * 0.72],
    ];
    for (let [x, y] of knobs) {
      n.fillStyle = `#b07a42`;
      n.beginPath();
      n.arc(x + 0.8, y + 1.2, knob, 0, Math.PI * 2);
      n.fill();
      n.fillStyle = `#f6ddb0`;
      n.beginPath();
      n.arc(x, y, knob, 0, Math.PI * 2);
      n.fill();
      n.stroke();
      n.fillStyle = `rgba(255,255,255,0.5)`;
      n.beginPath();
      n.arc(x - knob * 0.28, y - knob * 0.32, knob * 0.28, 0, Math.PI * 2);
      n.fill();
    }
  }
  function jn(e, t) {
    let r = e.landed ? 0 : N(e.alt / Math.max(0.001, e.maxAlt), 0, 1),
      i = r * Math.max(40, Math.min(t.y - k * 0.16, 250)),
      a = t.y - i,
      o = N(t.scale * 900, 13, 56),
      s = 0.55 + Math.sin(performance.now() / 90) * 0.45;
    if (
      (n.save(),
      (n.strokeStyle = `rgba(255,90,40,${0.25 + s * 0.45})`),
      (n.lineWidth = 2),
      n.beginPath(),
      n.ellipse(
        t.x,
        t.y + 3,
        Math.max(10, o * (0.7 + (1 - r) * 0.4)),
        Math.max(3, o * 0.22),
        0,
        0,
        Math.PI * 2,
      ),
      n.stroke(),
      (n.fillStyle = `rgba(0,0,0,${0.15 + (1 - r) * 0.35})`),
      n.beginPath(),
      n.ellipse(
        t.x,
        t.y + 3,
        o * (0.3 + (1 - r) * 0.4),
        o * 0.14,
        0,
        0,
        Math.PI * 2,
      ),
      n.fill(),
      e.landed)
    ) {
      n.globalCompositeOperation = `lighter`;
      let e = n.createRadialGradient(t.x, t.y, 2, t.x, t.y, o * 2.4);
      (e.addColorStop(0, `rgba(255,230,160,0.8)`),
        e.addColorStop(0.4, `rgba(255,110,30,0.45)`),
        e.addColorStop(1, `rgba(255,40,0,0)`),
        (n.fillStyle = e),
        n.beginPath(),
        n.arc(t.x, t.y - 6, o * 2.2, 0, Math.PI * 2),
        n.fill(),
        n.restore());
      return;
    }
    let c = 55 + r * 150;
    n.globalCompositeOperation = `lighter`;
    let l = n.createLinearGradient(t.x, a, t.x, a - c);
    (l.addColorStop(0, `rgba(255,245,200,0.95)`),
      l.addColorStop(0.18, `rgba(255,150,40,0.75)`),
      l.addColorStop(1, `rgba(255,40,0,0)`),
      (n.fillStyle = l),
      n.beginPath(),
      n.moveTo(t.x - o * 0.42, a),
      n.lineTo(t.x + o * 0.42, a),
      n.lineTo(t.x + o * 0.06, a - c),
      n.lineTo(t.x - o * 0.06, a - c),
      n.closePath(),
      n.fill());
    let u = n.createRadialGradient(t.x, a, 1, t.x, a, o * 1.3);
    (u.addColorStop(0, `rgba(255,200,80,0.55)`),
      u.addColorStop(1, `rgba(255,80,0,0)`),
      (n.fillStyle = u),
      n.beginPath(),
      n.arc(t.x, a, o * 1.2, 0, Math.PI * 2),
      n.fill(),
      (n.globalCompositeOperation = `source-over`),
      n.translate(t.x, a),
      n.rotate(e.wobble + performance.now() / 180),
      (n.fillStyle = `#3c2a22`),
      n.beginPath(),
      n.moveTo(-o * 0.55, o * 0.12),
      n.lineTo(-o * 0.2, -o * 0.48),
      n.lineTo(o * 0.18, -o * 0.42),
      n.lineTo(o * 0.58, o * 0.08),
      n.lineTo(o * 0.22, o * 0.5),
      n.lineTo(-o * 0.32, o * 0.46),
      n.closePath(),
      n.fill(),
      (n.fillStyle = `#6a4e3a`),
      n.beginPath(),
      n.moveTo(-o * 0.12, -o * 0.4),
      n.lineTo(o * 0.12, -o * 0.18),
      n.lineTo(o * 0.18, -o * 0.42),
      n.closePath(),
      n.fill(),
      (n.strokeStyle = `rgba(255,150,70,0.7)`),
      (n.lineWidth = Math.max(1, o * 0.05)),
      n.beginPath(),
      n.moveTo(-o * 0.08, -o * 0.22),
      n.lineTo(o * 0.02, o * 0.18),
      n.lineTo(-o * 0.16, o * 0.3),
      n.stroke(),
      n.restore());
  }
  function Mn(e) {
    for (let t of K) {
      let n = P(t.z - e, G);
      if (n < 40 || n > drawN * A * 0.9) continue;
      let r = Z(t.z);
      if (r.p1.screen.scale <= 0 && r.p2.screen.scale <= 0) continue;
      let i = Tn(r, t.x, t.z);
      i.scale <= 0 || i.y < 16 || jn(t, i);
    }
  }
  function Nn(e, t, r, i, a) {
    if (e >= 3) {
      let a = Math.max(18, i * 640);
      (n.save(),
        n.translate(t, r),
        n.beginPath(),
        n.rect(-a, -a * 1.35, a * 2, a * 1.4),
        n.clip(),
        (n.fillStyle = `#14161c`),
        n.fillRect(-a * 0.08, -a * 1.15, a * 0.16, a * 1.15),
        (n.fillStyle = T === `highway` ? `#c060ff` : `#d08a32`),
        n.fillRect(-a * 0.46, -a * 1.18, a * 0.92, a * 0.62),
        (n.fillStyle = `#0a0c12`),
        n.fillRect(-a * 0.4, -a * 1.12, a * 0.8, a * 0.5),
        T === `highway` &&
          ((n.fillStyle = `rgba(255,140,70,0.85)`),
          n.beginPath(),
          n.arc(-a * 0.12, -a * 0.88, a * 0.16, 0, Math.PI * 2),
          n.fill(),
          (n.fillStyle = `#ffe0c0`),
          n.fillRect(a * 0.08, -a * 0.98, a * 0.22, a * 0.08),
          n.fillRect(a * 0.08, -a * 0.86, a * 0.18, a * 0.06)));
      let o = [vt.coin, vt.dogelon, vt.box][e % 3];
      if (o && o.complete && o.naturalWidth) {
        let e = a * 0.62;
        n.drawImage(o, -e / 2, -a * 1.08, e, a * 0.42);
      }
      n.restore();
      return;
    }
    let o = Math.max(10, i * (e === 0 ? (T === `highway` ? 520 : 640) : e === 1 ? (T === `highway` ? 480 : 500) : (T === `highway` ? 460 : 400)));
    r - o > a ||
      r < 6 ||
      (n.save(),
      n.beginPath(),
      n.rect(0, 0, O, Math.min(k, a)),
      n.clip(),
      n.translate(t, r),
      T === `olympus`
        ? e === 0
          ? ((n.fillStyle = `#6a28a8`),
            n.beginPath(),
            n.moveTo(0, 0),
            n.lineTo(o * 0.22, 0),
            n.lineTo(o * 0.06, -o * 1.05),
            n.lineTo(-o * 0.1, -o * 0.55),
            n.closePath(),
            n.fill(),
            (n.fillStyle = `#ff80d0`),
            n.beginPath(),
            n.moveTo(0, 0),
            n.lineTo(o * 0.1, 0),
            n.lineTo(o * 0.03, -o * 0.92),
            n.closePath(),
            n.fill(),
            (n.fillStyle = `rgba(128,224,255,0.75)`),
            n.beginPath(),
            n.arc(o * 0.02, -o * 0.95, o * 0.08, 0, Math.PI * 2),
            n.fill())
          : e === 1
            ? ((n.fillStyle = `#402060`),
              n.beginPath(),
              n.moveTo(-o * 0.2, 0),
              n.lineTo(o * 0.2, 0),
              n.lineTo(o * 0.08, -o * 0.55),
              n.lineTo(-o * 0.08, -o * 0.55),
              n.closePath(),
              n.fill(),
              (n.fillStyle = `#80e0ff`),
              n.fillRect(-o * 0.06, -o * 0.72, o * 0.12, o * 0.2),
              (n.fillStyle = `#ff80d0`),
              n.beginPath(),
              n.arc(0, -o * 0.78, o * 0.1, 0, Math.PI * 2),
              n.fill())
            : ((n.strokeStyle = `rgba(255,128,208,0.85)`),
              (n.lineWidth = Math.max(2, o * 0.045)),
              n.beginPath(),
              n.moveTo(-o * 0.35, -o * 0.15),
              n.quadraticCurveTo(0, -o * 0.95, o * 0.35, -o * 0.15),
              n.stroke(),
              (n.strokeStyle = `rgba(128,224,255,0.7)`),
              n.beginPath(),
              n.moveTo(-o * 0.22, -o * 0.2),
              n.quadraticCurveTo(0, -o * 0.7, o * 0.22, -o * 0.2),
              n.stroke())
        : T === `belt`
          ? e === 0
            ? ((n.fillStyle = `#14102a`),
              n.fillRect(-o * 0.07, -o * 0.95, o * 0.14, o * 0.95),
              (n.fillStyle = `#70e0ff`),
              n.fillRect(-o * 0.11, -o * 1.0, o * 0.22, o * 0.1),
              n.fillRect(-o * 0.1, -o * 0.55, o * 0.2, o * 0.06),
              (n.fillStyle = `rgba(208,112,255,0.7)`),
              n.beginPath(),
              n.arc(0, -o * 1.05, o * 0.14, 0, Math.PI * 2),
              n.fill())
            : e === 1
              ? ((n.fillStyle = `#a0e8ff`),
                (n.globalAlpha = 0.9),
                n.beginPath(),
                n.moveTo(0, -o * 1.05),
                n.lineTo(o * 0.2, -o * 0.4),
                n.lineTo(0, 0),
                n.lineTo(-o * 0.2, -o * 0.4),
                n.closePath(),
                n.fill(),
                (n.globalAlpha = 1),
                (n.fillStyle = `#d070ff`),
                n.fillRect(-o * 0.04, -o * 0.55, o * 0.08, o * 0.55))
              : ((n.strokeStyle = `rgba(112,224,255,0.85)`),
                (n.lineWidth = Math.max(1.4, o * 0.045)),
                n.beginPath(),
                n.ellipse(0, -o * 0.45, o * 0.32, o * 0.14, 0.15, 0, Math.PI * 2),
                n.stroke(),
                (n.strokeStyle = `rgba(208,112,255,0.75)`),
                n.beginPath(),
                n.ellipse(0, -o * 0.45, o * 0.2, o * 0.08, 0.15, 0, Math.PI * 2),
                n.stroke())
          : e === 0
            ? ((n.strokeStyle = `rgba(255,140,70,0.95)`),
              (n.lineWidth = Math.max(2.2, o * 0.055)),
              n.beginPath(),
              n.moveTo(-o * 0.48, -o * 0.12),
              n.quadraticCurveTo(0, -o * 0.95, o * 0.48, -o * 0.12),
              n.stroke(),
              (n.strokeStyle = `rgba(112,224,255,0.9)`),
              (n.lineWidth = Math.max(1.6, o * 0.04)),
              n.beginPath(),
              n.ellipse(0, -o * 0.42, o * 0.38, o * 0.14, 0, 0, Math.PI * 2),
              n.stroke(),
              (n.fillStyle = `rgba(192,96,255,0.4)`),
              n.beginPath(),
              n.arc(0, -o * 0.42, o * 0.07, 0, Math.PI * 2),
              n.fill())
            : e === 1
              ? ((n.fillStyle = `#1a2030`),
                n.fillRect(-o * 0.08, -o * 0.35, o * 0.16, o * 0.35),
                (n.fillStyle = `#c060ff`),
                n.beginPath(),
                n.moveTo(-o * 0.32, -o * 0.2),
                n.lineTo(-o * 0.08, -o * 0.38),
                n.lineTo(-o * 0.08, -o * 0.12),
                n.closePath(),
                n.fill(),
                n.beginPath(),
                n.moveTo(o * 0.32, -o * 0.2),
                n.lineTo(o * 0.08, -o * 0.38),
                n.lineTo(o * 0.08, -o * 0.12),
                n.closePath(),
                n.fill(),
                (n.fillStyle = `#70e0ff`),
                n.fillRect(-o * 0.1, -o * 0.42, o * 0.2, o * 0.06))
              : ((n.fillStyle = `#12161e`),
                n.fillRect(-o * 0.28, -o * 0.48, o * 0.56, o * 0.48),
                (n.fillStyle = `#2a3144`),
                n.fillRect(-o * 0.24, -o * 0.42, o * 0.48, o * 0.18),
                (n.fillStyle = `#e07a48`),
                n.fillRect(-o * 0.2, -o * 0.38, o * 0.16, o * 0.1),
                (n.fillStyle = `#70e0ff`),
                n.fillRect(o * 0.04, -o * 0.38, o * 0.16, o * 0.1),
                (n.fillStyle = `#c060ff`),
                n.fillRect(-o * 0.06, -o * 0.55, o * 0.12, o * 0.08)),
      n.restore());
  }
  function Pn(e) {
    let t = Z(e);
    for (let r = drawN - 1; r > 0; r--) {
      let i = W[(t.index + r) % W.length];
      if (!(i.p1.screen.scale <= 0)) {
        for (let e of i.props) {
          if (lo && r > 110) continue;
          let t = Tn(i, e.offset, i.p1.world.z);
          t.scale <= 0.006 ||
            t.y < 8 ||
            t.y > i.clip + 20 ||
            Nn(e.kind, t.x, t.y, t.scale, i.clip);
        }
        for (let e of i.sprites) {
          if (e.taken) continue;
          let t = Tn(i, e.offset, i.p1.world.z);
          if (t.y > k - 88 || t.y < 10 || t.y > i.clip) continue;
          let r =
            Math.sin(performance.now() / 260 + e.id) *
            5 *
            Math.min(1, t.scale * 90);
          if (e.kind === `coin`) {
            let i = N(t.scale * 260, 0.05, 0.24);
            ((n.fillStyle = `rgba(208,138,50,0.32)`),
              n.beginPath(),
              n.ellipse(
                t.x,
                t.y + 4,
                Math.max(7, i * 130),
                Math.max(2, i * 36),
                0,
                0,
                Math.PI * 2,
              ),
              n.fill(),
              wn(vt.coin, t.x, t.y + r, i, `#e0b23a`, {
                kind: `coin`,
                id: e.id,
              }));
          } else if (e.kind === `box`) {
            let i = N(t.scale * 420, 0.08, 0.42);
            ((n.fillStyle = `rgba(58,122,223,0.34)`),
              n.beginPath(),
              n.ellipse(
                t.x,
                t.y + 6,
                Math.max(10, i * 150),
                Math.max(3, i * 45),
                0,
                0,
                Math.PI * 2,
              ),
              n.fill(),
              wn(vt.box, t.x, t.y + r, i, `#3a7adf`, {
                kind: `box`,
                id: e.id,
              }));
          } else if (e.kind === `slick`) {
            n.fillStyle = `rgba(30, 90, 40, 0.72)`;
            let e = Math.max(14, t.scale * 260);
            (n.beginPath(),
              n.ellipse(t.x, t.y, e, e * 0.28, 0, 0, Math.PI * 2),
              n.fill());
          }
        }
        for (let t of q) {
          if (t.isPlayer && u !== `title` && u !== `howto`) continue;
          let r = P(t.z - e, G);
          if (
            r < 50 ||
            r > drawN * A * 0.88 ||
            Math.floor(P(t.z, G) / A) % W.length !== i.index
          )
            continue;
          let a = Tn(i, t.x, t.z);
          if (a.scale <= 0 || a.y < 12 || a.y > k + 30 || a.y > i.clip + 80)
            continue;
          let o = N(a.scale * 760, 0.14, 0.62),
            s = Math.round(a.y - t.hop * a.scale * 0.35);
          (On(t, a.x, s, o),
            o > 0.16 &&
              u !== `title` &&
              u !== `howto` &&
              ((n.font = `bold 11px ui-sans-serif, system-ui, sans-serif`),
              (n.textAlign = `center`),
              (n.lineWidth = 3),
              (n.strokeStyle = `rgba(8,10,16,0.7)`),
              n.strokeText(t.name, a.x, s + 14),
              (n.fillStyle = t.color),
              n.fillText(t.name, a.x, s + 14)));
        }
        for (let e of Ct) {
          if (e.kind === `bone` || (e.kind !== `mine` && q[0])) {
            if (e.kind === `bone`) continue;
            let d = nn(q[0].z, e.z);
            if (d > 8 && d < 2600) continue;
          }
          if (Math.floor(P(e.z, G) / A) % W.length !== i.index) continue;
          let t = Tn(i, e.x, e.z);
          if (t.scale <= 0 || t.y > i.clip) continue;
          An(e, t);
        }
      }
    }
  }
  function drawNearShots() {
    let cam = q[0];
    if (!cam || u === `title` || u === `howto`) return;
    let ship = playerShipScreen(cam),
      shipX = ship.x,
      shipY = ship.y;
    for (let e of Ct) {
      if (e.kind === `mine` || e.kind === `bone`) continue;
      let d = nn(cam.z, e.z);
      if (d <= 8 || d >= 2600) continue;
      let p = N(d / 2200, 0, 1),
        seg = Z(e.z),
        tn = Tn(seg, e.x, e.z);
      if (!tn || tn.scale <= 0) continue;
      An(e, {
        x: shipX * (1 - p) + tn.x * p,
        y: shipY * (1 - p) + tn.y * p,
        scale: 0.36 * (1 - p) + Math.max(tn.scale, 0.07) * p,
      });
    }
  }
  function racerScreen(e) {
    if (!e) return null;
    if (e.isPlayer) return playerShipScreen(e);
    let p = Tn(Z(e.z), e.x, e.z);
    return p && p.scale > 0 ? { x: p.x, y: p.y - 18 } : null;
  }
  function drawLasers() {
    if (!laserBeams.length) return;
    n.save();
    n.globalCompositeOperation = `lighter`;
    n.lineCap = `round`;
    for (let e of laserBeams) {
      let travel = N(1 - e.life / Math.max(0.01, e.max), 0, 1),
        tgt = e.target ? q.find((r) => r.id === e.target) : null,
        wx = tgt ? e.x + (tgt.x - e.x) * travel : e.x,
        wz = P(e.z0 + nn(e.z0, e.z1) * travel, G),
        p = Tn(Z(wz), wx, wz);
      if (!p || p.scale <= 0 || p.y > k + 20) continue;
      let prev = Tn(
          Z(P(e.z0 + nn(e.z0, e.z1) * Math.max(0, travel - 0.1), G)),
          tgt ? e.x + (tgt.x - e.x) * Math.max(0, travel - 0.1) : e.x,
          P(e.z0 + nn(e.z0, e.z1) * Math.max(0, travel - 0.1), G),
        ),
        w = N(p.scale * 48, 2, 6.5),
        owner = q.find((r) => r.id === e.owner);
      n.strokeStyle = `rgba(255,30,90,0.55)`;
      n.lineWidth = w * 1.8;
      n.beginPath();
      n.moveTo(prev && prev.scale > 0 ? prev.x : p.x, prev && prev.scale > 0 ? prev.y : p.y);
      n.lineTo(p.x, p.y);
      n.stroke();
      n.strokeStyle = `rgba(255,90,160,0.9)`;
      n.lineWidth = w;
      n.stroke();
      n.strokeStyle = `#fff8fc`;
      n.lineWidth = Math.max(1.2, w * 0.35);
      n.stroke();
      n.fillStyle = `#fff`;
      n.beginPath();
      n.arc(p.x, p.y, w * 0.7, 0, Math.PI * 2);
      n.fill();
      if (owner?.isPlayer && travel < 0.22) {
        let s = playerShipScreen(owner);
        n.globalAlpha = 1 - travel / 0.22;
        n.beginPath();
        n.arc(s.x, s.y - 20, 7, 0, Math.PI * 2);
        n.fill();
        n.globalAlpha = 1;
      }
    }
    n.restore();
  }
  function drawThrownBones() {
    let cam = q[0];
    if (!cam) return;
    for (let e of Ct) {
      if (e.kind !== `bone`) continue;
      let tn = Tn(Z(e.z), e.x, e.z);
      if (!tn || tn.scale <= 0) continue;
      let owner = q.find((r) => r.id === e.owner),
        x = tn.x,
        y = tn.y - 8,
        sz = N(tn.scale * 115, 8, 16);
      if (owner?.isPlayer && (e.age || 0) < 0.1) {
        let u = (e.age || 0) / 0.1,
          s = playerShipScreen(owner);
        x = s.x * (1 - u) + tn.x * u;
        y = (s.y - 30) * (1 - u) + (tn.y - 8) * u;
        sz = 14 - u * 2;
      }
      n.save();
      n.translate(x, y);
      n.rotate(Math.atan2(e.vx, Math.max(80, Math.abs(e.vz) / 40)) - Math.PI / 2);
      drawBoneAsset(sz);
      n.restore();
    }
  }
  function drawMagnet() {
    let cam = q[0];
    if (!cam) return;
    n.save();
    n.globalCompositeOperation = `lighter`;
    n.lineCap = `round`;
    for (let e of q) {
      if (e.magnetT <= 0 || !e.magnetId) continue;
      let tgt = q.find((r) => r.id === e.magnetId);
      if (!tgt || nn(e.z, tgt.z) < -90) continue;
      let a = e.isPlayer
          ? { x: O / 2 + e.lean * 12, y: k - 88 }
          : Tn(Z(e.z), e.x, e.z),
        b = tgt.isPlayer
          ? { x: O / 2 + tgt.lean * 12, y: k - 88 }
          : Tn(Z(tgt.z), tgt.x, tgt.z);
      n.strokeStyle = `rgba(255,70,90,${0.35 + 0.4 * Math.min(1, e.magnetT)})`;
      n.lineWidth = 4;
      n.beginPath();
      n.moveTo(a.x, a.y);
      n.lineTo(b.x, b.y);
      n.stroke();
    }
    n.restore();
  }
  function drawBark() {
    n.save();
    n.globalCompositeOperation = `lighter`;
    n.lineCap = `round`;
    for (let e of q) {
      if (e.barkFx <= 0) continue;
      let p = N(e.barkFx / 0.7, 0, 1),
        pos = e.isPlayer
          ? {
              x: O / 2 + e.lean * 12,
              y: k - 88 - Math.min(56, e.hop * 0.08),
            }
          : Tn(Z(e.z), e.x, e.z);
      for (let i = 0; i < 4; i++) {
        let t = 1 - p + i * 0.16,
          rad = 18 + t * 170;
        n.strokeStyle = `rgba(255,170,40,${Math.max(0, (1 - t) * 0.75)})`;
        n.lineWidth = 5 * (1 - t) + 1.2;
        n.beginPath();
        n.ellipse(pos.x, pos.y, rad * 1.15, rad * 0.42, 0, 0, Math.PI * 2);
        n.stroke();
      }
      n.fillStyle = `rgba(255,230,140,${0.35 * p})`;
      n.beginPath();
      n.arc(pos.x, pos.y, 18 * p, 0, Math.PI * 2);
      n.fill();
    }
    n.restore();
  }
  function drawOrbitBones(layer) {
    for (let e of q) {
      if (e.item !== `bone` || e.itemCharges <= 0 || e.finished) continue;
      let slots =
          e.boneSlots && e.boneSlots.length
            ? e.boneSlots
            : Array.from({ length: e.itemCharges }, (_, i) => i),
        nBones = slots.length,
        ship = e.isPlayer ? playerShipScreen(e) : Tn(Z(e.z), e.x, e.z);
      if (!ship || !nBones) continue;
      for (let slot of slots) {
        let a = performance.now() / 280 + (slot * Math.PI * 2) / 3,
          depth = Math.sin(a);
        if (layer === `back` && depth < 0.08) continue;
        if (layer === `front` && depth >= 0.08) continue;
        n.save();
        if (e.isPlayer) {
          let rx = 56,
            ry = 24,
            x = ship.x + Math.cos(a) * rx,
            y = ship.y - 30 + depth * ry;
          n.translate(x, y);
          n.rotate(a + Math.PI / 2);
          drawBoneAsset(13 - depth * 2.5);
        } else {
          let ox = Math.cos(a) * 0.34,
            oz = Math.sin(a) * 70,
            p = Tn(Z(P(e.z + oz, G)), N(e.x + ox, -1.2, 1.2), P(e.z + oz, G));
          if (!p || p.scale <= 0) {
            n.restore();
            continue;
          }
          n.translate(p.x, p.y - 10);
          n.rotate(a + Math.PI / 2);
          drawBoneAsset(N(p.scale * 140, 7, 16));
        }
        n.restore();
      }
    }
  }
  function playerShipScreen(e) {
    let t = (Oe / j) * Te * 1 * (O / 2),
      lift = e.hyperT > 0 ? 18 : e.boostT > 0 || e.star > 0 ? 10 : 0;
    return {
      x: O / 2 + (e.x - H) * t + e.lean * 12,
      y:
        k -
        88 -
        lift -
        Math.min(64, e.hop * 0.1) +
        (e.falling > 0 ? 80 + (1.25 - e.falling) * 130 : 0),
    };
  }
  function drawBgPlate(img, scrollX, y, h, alpha = 1, srcTop = 0, srcFrac = 1) {
    if (!img || !img.complete || !img.naturalWidth || h <= 1) return !1;
    let sh = Math.max(1, Math.floor(img.naturalHeight * srcFrac)),
      sy = Math.max(0, Math.floor(img.naturalHeight * srcTop)),
      w = Math.max(O, Math.round((img.naturalWidth / sh) * h)),
      x = -P(scrollX, w);
    sy + sh > img.naturalHeight && (sh = img.naturalHeight - sy);
    n.save();
    n.globalAlpha = alpha;
    n.drawImage(img, 0, sy, img.naturalWidth, sh, x, y, w, h);
    n.drawImage(img, 0, sy, img.naturalWidth, sh, x + w, y, w, h);
    x + 2 * w < O &&
      n.drawImage(img, 0, sy, img.naturalWidth, sh, x + 2 * w, y, w, h);
    n.restore();
    return !0;
  }
  function Fn(e, t) {
    let r = bn(),
      // Mode-7 vanishing sits near mid-screen; steer parallax from camera H
      horizonY = Math.round(k * 0.5);
    {
      // Game Builder stack for all boards: sky → far → near → soft fill
      let skyImg =
          T === `olympus`
            ? vt.skyOlympus
            : T === `belt`
              ? vt.skyBelt
              : vt.skyHighway,
        farImg =
          T === `olympus`
            ? vt.farOlympus
            : T === `belt`
              ? vt.farBelt
              : vt.hillsHighway,
        nearImg =
          T === `olympus`
            ? vt.nearOlympus
            : T === `belt`
              ? vt.nearBelt
              : vt.nearHighway,
        fillHex =
          T === `olympus` ? `#1a1030` : T === `belt` ? `#0c0a18` : `#10141c`,
        baseY = Math.round(k * 0.36);
      n.fillStyle = fillHex;
      n.fillRect(0, 0, O, k);
      let skyH = Math.round(k * 0.42);
      if (
        !drawBgPlate(
          skyImg,
          (skyYaw + H * 0.02) * O,
          0,
          skyH,
          1,
          0,
          0.7,
        )
      ) {
        let i = n.createLinearGradient(0, 0, 0, skyH);
        i.addColorStop(0, r.sky0);
        i.addColorStop(0.6, r.sky1);
        i.addColorStop(1, r.sky2);
        n.fillStyle = i;
        n.fillRect(0, 0, O, skyH);
      }
      let farH = Math.round(k * 0.16),
        farY = Math.round(k * 0.28);
      drawBgPlate(farImg, (hillYaw + H * 0.04) * O, farY, farH, 1, 0, 1);
      let nearH = Math.round(k * 0.12),
        nearY = Math.round(k * 0.34);
      drawBgPlate(nearImg || farImg, (nearYaw + H * 0.06) * O, nearY, nearH, 0.92, 0, 1);
      let haze = n.createLinearGradient(0, baseY - 8, 0, baseY + 18);
      haze.addColorStop(0, fillHex + `00`);
      // canvas needs rgba — use track fills
      haze = n.createLinearGradient(0, baseY - 8, 0, baseY + 18);
      if (T === `olympus`) {
        haze.addColorStop(0, `rgba(26,16,48,0)`);
        haze.addColorStop(0.5, `rgba(26,16,48,0.45)`);
        haze.addColorStop(1, `rgba(26,16,48,0.75)`);
      } else if (T === `belt`) {
        haze.addColorStop(0, `rgba(12,10,24,0)`);
        haze.addColorStop(0.5, `rgba(12,10,24,0.45)`);
        haze.addColorStop(1, `rgba(12,10,24,0.75)`);
      } else {
        haze.addColorStop(0, `rgba(16,20,28,0)`);
        haze.addColorStop(0.5, `rgba(16,20,28,0.45)`);
        haze.addColorStop(1, `rgba(16,20,28,0.75)`);
      }
      n.fillStyle = haze;
      n.fillRect(0, baseY - 8, O, 28);
      return;
    }
    if (!1) {
    let i = n.createLinearGradient(0, 0, 0, k * 0.52);
    i.addColorStop(0, r.sky0);
    i.addColorStop(0.55, r.sky1);
    i.addColorStop(1, r.sky2);
    n.fillStyle = i;
    n.fillRect(0, 0, O, k);
    let a = n.createRadialGradient(O * 0.28 - t * 12, k * 0.14, 8, O * 0.3, k * 0.16, 340);
    a.addColorStop(
      0,
      T === `olympus`
        ? `rgba(180,60,255,0.32)`
        : `rgba(140,50,220,0.3)`,
    );
    a.addColorStop(1, `rgba(0,0,0,0)`);
    n.fillStyle = a;
    n.fillRect(0, 0, O, k * 0.48);
    let o = P(Et * 0.02, O);
    for (let e of xt) {
      let r = P(e.x - o * 0.14 - t * 7, O);
      n.fillStyle = e.c;
      n.globalAlpha = 0.5 + e.s * 0.35;
      n.fillRect(r, e.y * 0.88, e.s, e.s);
    }
    n.globalAlpha = 1;
    let s = O * 0.76 - t * 22,
      c = k * 0.15,
      l = n.createRadialGradient(s, c, 4, s, c, r.planetR * 1.15);
    l.addColorStop(0, r.planet0);
    l.addColorStop(0.45, r.planet1);
    l.addColorStop(1, `rgba(0,0,0,0)`);
    n.fillStyle = l;
    n.beginPath();
    n.arc(s, c, r.planetR, 0, Math.PI * 2);
    n.fill();
    if (T === `belt`) {
      n.save();
      n.strokeStyle = `rgba(130,210,255,0.4)`;
      n.lineWidth = 3;
      n.beginPath();
      n.ellipse(s, c, r.planetR * 1.85, r.planetR * 0.4, -0.28, 0, Math.PI * 2);
      n.stroke();
      n.strokeStyle = `rgba(210,90,255,0.28)`;
      n.lineWidth = 2;
      n.beginPath();
      n.ellipse(s, c, r.planetR * 2.25, r.planetR * 0.5, -0.28, 0, Math.PI * 2);
      n.stroke();
      n.restore();
    }
    let u = k * 0.36,
      hx = t * 18;
    n.beginPath();
    n.moveTo(0, u + 12);
    for (let p = 0; p <= 12; p++) {
      let x = (O / 12) * p,
        seed = ((Math.floor(x + hx) * 1103515245) >>> 0) % 1000,
        peak =
          T === `olympus`
            ? 22 + (seed % 28)
            : 10 + (seed % 16);
      n.lineTo(x, u - peak * 0.55);
    }
    n.lineTo(O, u + 14);
    n.lineTo(0, u + 14);
    n.closePath();
    n.fillStyle = T === `olympus` ? `#1a0c28` : `#0c0818`;
    n.fill();
    n.fillStyle =
      T === `olympus` ? `rgba(180,80,255,0.16)` : `rgba(120,60,200,0.14)`;
    n.fillRect(0, u - 2, O, 16);
  }
  }
  function In() {
    if (u === `title` || u === `howto`) return;
    let e = q[0],
      t = playerShipScreen(e),
      bob =
        e.hyperT > 0 ? 1.15 : e.boostT > 0 || e.star > 0 ? 0.7 : e.speed > 400 ? 0.4 : 0,
      i =
        e.falling > 0
          ? 0
          : Math.sin(performance.now() / (e.hyperT > 0 ? 55 : 90)) * bob,
      a = e.falling > 0 ? 0.58 * (0.5 + e.falling * 0.42) : 0.6;
    On(e, t.x, t.y + i, a);
  }
  function Ln(e, t) {
    let r = N((e - M * 0.55) / (je - M * 0.4), 0, 1),
      i = t ? Math.max(r, 0.85) : r;
    if (i < 0.08) return;
    let a = performance.now();
    (n.save(),
      (n.globalCompositeOperation = `lighter`),
      (n.strokeStyle = t
        ? `rgba(255,190,70,${0.34 + i * 0.5})`
        : T === `olympus`
          ? `rgba(255,180,255,${0.18 + i * 0.35})`
          : `rgba(220,235,255,${0.14 + i * 0.32})`),
      (n.lineWidth = 1.4 + i * (t ? 3.2 : 1.8)));
    let o = O / 2,
      s = k * 0.34,
      c = t ? (lo ? 10 : 18) : lo ? 8 : 16;
    for (let e = 0; e < c; e++) {
      let r = -Math.PI * 0.72 + (e / (c - 1)) * Math.PI * 1.44,
        l = 50 + (((a * (t ? 0.38 : 0.18) + e * 47) % 90) / 90) * 55,
        u = l + 50 + i * (t ? 210 : 120);
      ((n.globalAlpha = (0.25 + i * 0.55) * (0.45 + (e % 3) * 0.2)),
        n.beginPath(),
        n.moveTo(o + Math.cos(r) * l, s + Math.sin(r) * l * 0.62),
        n.lineTo(o + Math.cos(r) * u, s + Math.sin(r) * u * 0.72),
        n.stroke());
    }
    n.restore();
  }
  function Rn() {
    for (let e of wt) {
      let t = N(e.life / e.max, 0, 1);
      if (
        (n.save(),
        e.additive && (n.globalCompositeOperation = `lighter`),
        (n.globalAlpha = t),
        e.kind === `ring`)
      )
        ((n.strokeStyle = e.color),
          (n.lineWidth = Math.max(1.2, 4 * t)),
          n.beginPath(),
          n.arc(e.x, e.y, e.size, 0, Math.PI * 2),
          n.stroke());
      else if (e.kind === `glow`) {
        let t = n.createRadialGradient(e.x, e.y, 0, e.x, e.y, e.size);
        (t.addColorStop(0, e.color),
          t.addColorStop(1, `rgba(0,0,0,0)`),
          (n.fillStyle = t),
          n.beginPath(),
          n.arc(e.x, e.y, e.size, 0, Math.PI * 2),
          n.fill());
      } else
        ((n.fillStyle = e.color),
          n.beginPath(),
          n.arc(e.x, e.y, e.size, 0, Math.PI * 2),
          n.fill());
      n.restore();
    }
  }
  function zn() {
    if (u === `title` || u === `howto` || u === `results`) return;
    let e = O - 118;
    (n.save(),
      (n.globalAlpha = 0.88),
      (n.fillStyle = `rgba(8,10,16,0.62)`),
      n.beginPath(),
      n.roundRect(e - 62, 106, 124, 124, 16),
      n.fill(),
      (n.strokeStyle = `rgba(255,255,255,0.12)`),
      n.stroke(),
      n.translate(e, 168));
    let t = 0,
      r = 0,
      i = 0,
      a = 0;
    for (let e of Bt)
      ((t = Math.min(t, e.x)),
        (r = Math.max(r, e.x)),
        (i = Math.min(i, e.y)),
        (a = Math.max(a, e.y)));
    let o = 84 / Math.max(2, r - t, a - i),
      s = (t + r) / 2,
      c = (i + a) / 2;
    ((n.strokeStyle = `rgba(220,220,230,0.55)`),
      (n.lineWidth = 3.2),
      (n.lineJoin = `round`),
      n.beginPath(),
      Bt.forEach((e, t) => {
        let r = (e.x - s) * o,
          i = (e.y - c) * o;
        t === 0 ? n.moveTo(r, i) : n.lineTo(r, i);
      }),
      Bt.length > 2 && n.closePath(),
      n.stroke());
    for (let e of q) {
      let t = N(e.z / Math.max(G, 1), 0, 0.999),
        r = Math.min(Bt.length - 1, Math.floor(t * Bt.length)),
        i = Bt[r];
      i &&
        ((n.fillStyle = e.isPlayer ? `#f2eee6` : e.color),
        n.beginPath(),
        n.arc(
          (i.x - s) * o,
          (i.y - c) * o,
          e.isPlayer ? 5 : 3.1,
          0,
          Math.PI * 2,
        ),
        n.fill());
    }
    n.restore();
  }
  function Bn(e) {
    if (u === `title` || u === `howto`) {
      n.fillStyle = `#07080c`;
      n.fillRect(0, 0, O, k);
      return;
    }
    let t = q[0],
      r = u === `title` || u === `howto` ? Tt + j : t.z,
      i = P(r - j - (u === `title` || u === `howto` ? 0 : t.hop * 0.12), G),
      a = u === `title` || u === `howto` ? 0 : N(t.x, -1.18, 1.18);
    H += (a - H) * 0.22;
    let o = H,
      s =
        Ee + Gt(P(r, G)) + (u === `title` || u === `howto` ? 0 : t.hop * 0.16);
    (Math.abs(s - U) > 280 && (U = s), (U += (s - U) * 0.28));
    let c = U,
      l = Z(i).curve;
    if (
      (n.save(),
      (n.imageSmoothingEnabled = !0),
      (n.imageSmoothingQuality = lo ? `medium` : `high`),
      (() => {
        let pl = q[0],
          sustain =
            pl && u === `race`
              ? pl.hyperT > 0
                ? 4.2
                : pl.boostT > 0 || pl.star > 0
                  ? 2.4
                  : 0
              : 0;
        sustain > 0 && (V = Math.max(V, sustain));
      })(),
      V > 0.4 &&
        n.translate(Math.sin(e / 37) * V * 0.4, Math.cos(e / 53) * V * 0.32),
      (() => {
        let sp = N((q[0]?.speed || 0) / M, 0, 1.4),
          yaw = l * sp;
        // Game Builder rates vs curve*speedPct
        skyYaw += 0.001 * yaw;
        hillYaw += 0.002 * yaw;
        nearYaw += 0.0035 * yaw;
      })(),
      Fn(i, l),
      yn(i, o, c, e / 1e3),
      Pn(i),
      Mn(i),
      drawOrbitBones(`back`),
      In(),
      drawOrbitBones(`front`),
      drawNearShots(),
      drawThrownBones(),
      drawLasers(),
      drawMagnet(),
      drawBark(),
      Ln(t.speed, t.hyperT > 0),
      t.hyperT > 0 && u === `race` && !lo)
    ) {
      let t = 0.12 + Math.sin(e / 70) * 0.05,
        r = n.createRadialGradient(
          O / 2,
          k * 0.62,
          40,
          O / 2,
          k * 0.55,
          k * 0.85,
        );
      (r.addColorStop(0, `rgba(255,190,60,0)`),
        r.addColorStop(1, `rgba(255,140,30,${t})`),
        (n.fillStyle = r),
        n.fillRect(0, 0, O, k));
    }
    (zn(),
      Rn(),
      lt > 0.01 &&
        ((n.globalAlpha = lt),
        (n.fillStyle = ut),
        n.fillRect(0, 0, O, k),
        (n.globalAlpha = 1)),
      n.restore());
  }
  function Vn() {
    let e = q[0];
    return {
      mode: u,
      place: e.place,
      lap: Math.min(nt, e.lap + 1),
      laps: nt,
      time: e.finished ? (E === `gp` && R ? z : e.finishTime) : C,
      best: E === `gp` ? (B[`gp:cup`] ?? null) : (B[ct()] ?? B[T] ?? null),
      coins: e.coins,
      item: e.item,
      spinning: e.spinning,
      itemLeft: e.item === `laser` || e.item === `bone` ? e.itemCharges : 0,
      speed: e.speed,
      maxSpeed: je,
      surface: Z(e.z).surface,
      announcement: g,
      muted: d,
      drifting: e.driftCharge > 0.2,
      results: dt,
      playerName: e.name,
      aim: tn(e),
      trackId: T,
      trackName: m.find((e) => e.id === T)?.name ?? `Space Highway`,
      playMode: E,
      coinsTotal: it,
      itemsOn: et,
      rocksOn: tt,
      difficulty: rt,
      timeLeft: 0,
      online: D,
      hyper: e.hyperT > 0,
      hyperHave: Math.min(xe, Math.max(0, e.coins - e.coinMark)),
      hyperNeed: xe,
      cupRound: E === `gp` ? Math.max(1, L) : 0,
      cupTotal: 3,
      cupPts: e.cupPts,
      cupDone: R,
      finished: !!e.finished,
    };
  }
  function $(e = !1) {
    let n = performance.now();
    (!e && n - ft < (lo ? 130 : 80)) || ((ft = n), t(Vn()));
  }
  function Hn(e) {
    if (!mt) return;
    ht ||= e;
    let t = (e - ht) / 1e3;
    ((ht = e), (t = Math.min(t, 0.08)), (gt += t));
    let n = 1 / 60,
      r = 0,
      i = lo ? 2 : 3;
    for (; gt >= n && r < i;) (vn(n), (gt -= n), r++);
    if (gt > n * 3) gt = 0;
    if (netTick && (u === `race` || u === `countdown` || u === `results`)) {
      netAcc += t;
      if (netAcc >= (lo ? 0.033 : 0.022)) {
        ((netAcc = 0), netTick());
      }
    }
    if (!document.hidden) (Bn(e), $());
    pt = requestAnimationFrame(Hn);
  }
  function Un(e, t) {
    if (e.repeat && t) return;
    let n = e.code;
    if (n === `ArrowLeft` || n === `KeyA`) a.left = t;
    else if (n === `ArrowRight` || n === `KeyD`) a.right = t;
    else if (n === `ArrowUp` || n === `KeyW`) a.accel = t;
    else if (n === `ArrowDown` || n === `KeyS`) a.brake = t;
    else if (n === `ShiftLeft` || n === `ShiftRight`) a.drift = t;
    else if (n === `Space`) {
      t &&
        (e.preventDefault(), u === `race` ? on(q[0]) : u === `results` && qn());
      return;
    } else if (n === `Escape` && t) {
      Zn();
      return;
    } else if (n === `KeyM` && t) {
      Qn();
      return;
    } else if (n === `Enter` && t && u === `howto`) {
      qn();
      return;
    } else return;
    [`ArrowLeft`, `ArrowRight`, `ArrowUp`, `ArrowDown`, `Space`].includes(n) &&
      e.preventDefault();
  }
  let Wn = (e) => Un(e, !0),
    Gn = (e) => Un(e, !1),
    Kn = () => {
      ((a.left = a.right = a.accel = a.brake = a.drift = !1),
        (s = !1),
        (o = 0));
    };
  function qn() {
    if ((Sfx.unlockAudio(), E === `gp`)) {
      if (Ye != null) {
        if (((L = N(Ye, 1, 3)), L <= 1)) {
          ((R = !1), (z = 0));
          for (let e of Object.keys(at)) delete at[e];
          for (let e of Object.keys(ot)) delete ot[e];
          for (let e of Object.keys(st)) delete st[e];
        }
        let e = Ce[L - 1];
        (e !== T && ((T = e), Rt()), (Ye = null));
      } else if (u === `results` && L > 0 && L < 3 && !R) {
        L += 1;
        let e = Ce[L - 1];
        e !== T && ((T = e), Rt());
      } else {
        ((L = 1), (R = !1), (z = 0));
        for (let e of Object.keys(at)) delete at[e];
        for (let e of Object.keys(ot)) delete ot[e];
        for (let e of Object.keys(st)) delete st[e];
        T !== `highway` && ((T = `highway`), Rt());
      }
    } else ((L = 0), (R = !1));
    if ((Sfx.stopBed(), Ut(), E === `gp` && L > 1))
      for (let e of q)
        ((e.coins = ot[e.id] ?? 0),
          (e.coinMark = st[e.id] ?? 0),
          (e.cupPts = at[e.id] ?? 0));
    ((q[0].name = f), (Qe = []), ($e = 0), (Ze = []));
    try {
      let e = localStorage.getItem(`drr-ghost-${E}-${T}`);
      e && (Ze = JSON.parse(e));
    } catch {
      Ze = [];
    }
    (E === `trial` &&
      !D &&
      Array.isArray(Ze) &&
      Ze.length > 4 &&
      q.push(
        X({
          id: `ghost`,
          name: `Ghost`,
          sprite: `dogelon`,
          isPlayer: !1,
          ghost: !0,
          color: `#9aa3b8`,
          x: Ze[0]?.x ?? 0,
          z: Ze[0]?.z ?? j,
        }),
      ),
      (u = `countdown`),
      (v = 3),
      (y = 0.85),
      (x = 0),
      (S = -1),
      J(`3`, 0.8),
      Sfx.sfxCountdown(),
      $(!0));
  }
  function Jn(e) {
    u !== `race` &&
      u !== `countdown` &&
      E !== `gp` &&
      e !== T &&
      ((T = e), Rt(), Ut(), $(!0));
  }
  function Yn() {
    ((u = `title`), (L = 0), (R = !1), Sfx.startBed(`title`), Ut(), $(!0));
  }
  function Xn() {
    ((u = u === `howto` ? `title` : `howto`), $(!0));
  }
  function Zn() {
    (u === `race` ? (u = `pause`) : u === `pause` && (u = `race`), $(!0));
  }
  function Qn() {
    ((d = !d), Sfx.setMuted(d), $(!0));
  }
  function $n(e, t) {
    (e === `left` && (a.left = t),
      e === `right` && (a.right = t),
      e === `accel` && (a.accel = t),
      e === `brake` && (a.brake = t),
      e === `drift` && (a.drift = t),
      e === `item` &&
        t &&
        (u === `title` || u === `howto`
          ? qn()
          : u === `race`
            ? on(q[0])
            : u === `results` && qn()));
  }
  function er(e) {
    if (e == null) {
      ((s = !1), (o = 0), (touchSmooth = 0));
      return;
    }
    s = !0;
    let t = N(e, -1, 1),
      n = Math.abs(t) < 0.04 ? 0 : t;
    // Follow the thumb. The old 0.5 filter made the same slide feel late.
    ((touchSmooth += (n - touchSmooth) * 0.85), (o = touchSmooth));
  }
  function hopPlayer() {
    let e = q[0];
    !e ||
      e.finished ||
      e.falling > 0 ||
      e.spinout > 0.45 ||
      ((u === `race` || u === `countdown`) && e.hop <= 24 && (e.hopV = Math.max(e.hopV, 480)));
  }
  function poseOf(e) {
    return {
      t: `pose`,
      name: e.name,
      sprite: e.sprite,
      color: e.color,
      x: e.x,
      z: e.z,
      speed: e.speed,
      hop: e.hop,
      heading: e.heading,
      lean: e.lean,
      coins: e.coins,
      lap: e.lap,
      finished: e.finished,
      finishTime: e.finishTime,
      falling: e.falling,
      spinout: e.spinout,
      item: e.item,
      boostT: e.boostT,
      hyperT: e.hyperT,
      shield: e.shield,
      star: e.star,
    };
  }
  return (
    window.addEventListener(`keydown`, Wn),
    window.addEventListener(`keyup`, Gn),
    window.addEventListener(`blur`, Kn),
    document.addEventListener(`visibilitychange`, () => {
      document.visibilityState === `visible` && Sfx.unlockAudio();
    }),
    (window.__controlsTest = {
      getYaw: () => q[0]?.heading ?? 0,
      getSpeed: () => q[0]?.speed ?? 0,
      setSteer: (e) => {
        ((l.hasSteer = !0), (l.steer = e));
      },
      setKeys: (e) => {
        ((l.hasSteer = !1),
          (a.left = e.includes(`KeyA`) || e.includes(`ArrowLeft`)),
          (a.right = e.includes(`KeyD`) || e.includes(`ArrowRight`)),
          (a.accel = e.includes(`KeyW`) || e.includes(`ArrowUp`)),
          (a.brake = e.includes(`KeyS`) || e.includes(`ArrowDown`)),
          (a.drift = e.includes(`ShiftLeft`) || e.includes(`ShiftRight`)));
      },
      getX: () => q[0]?.x ?? 0,
      setX: (e) => {
        q[0] && (q[0].x = e);
      },
      setZ: (e) => {
        q[0] && (q[0].z = P(e, G));
      },
      giveItem: (e) => {
        q[0] &&
          ((q[0].item = e),
            (q[0].spinning = !1),
            (q[0].itemCharges = e === `laser` || e === `bone` ? 3 : 0),
            (q[0].boneSlots = e === `bone` ? [0, 1, 2] : []),
            (q[0].boneArmT = e === `bone` ? 0.85 : 0));
      },
      useItem: () => on(q[0]),
      getMode: () => u,
      setTrack: (e) => Jn(e),
      setPlayMode: (e) => {
        ((E = e), e === `gp` && (T = `highway`), Rt(), Ut(), $(!0));
      },
      setCoins: (e) => {
        q[0] && (q[0].coins = Math.max(0, e));
      },
      hit: (e = `meteor`, n) => {
        q[0] && $t(q[0], 1.2, 0.5, e, n);
      },
      setLap: (e) => {
        q[0] && (q[0].lap = Math.max(1, e));
      },
      toTitle: Yn,
      finish: () => {
        ([...q]
          .sort((e, t) => Kt(t) - Kt(e))
          .forEach((e, t) => {
            ((e.place = t + 1),
              (e.finished = !0),
              (e.finishTime ||= Math.max(12, C + t * 1.6)));
          }),
          _n());
      },
      warp: (e) => {
        let t = W.find((t) => t.surface === e);
        !t ||
          !q[0] ||
          ((q[0].z = P(t.p1.world.z + j + 80, G)),
          (q[0].speed = Math.max(q[0].speed, M * 0.85)),
          (q[0].falling = 0),
          (q[0].hop = 0),
          (q[0].hopV = 0),
          (q[0].spinout = 0),
          (q[0].x = 0));
      },
      getFalling: () => q[0]?.falling ?? 0,
      getTrack: () => {
        let e = {};
        for (let t of W) e[t.surface] = (e[t.surface] ?? 0) + 1;
        return { segs: W.length, len: G, mix: e, id: T };
      },
      getState: () => {
        let e = q[0];
        return e
          ? {
              x: e.x,
              z: e.z,
              speed: e.speed,
              hop: e.hop,
              hopV: e.hopV,
              falling: e.falling,
              spinout: e.spinout,
              bumpT: e.bumpT,
              surface: Z(e.z).surface,
              place: e.place,
              item: e.item,
              lap: e.lap,
              coins: e.coins,
              shield: e.shield,
              star: e.star,
              boostT: e.boostT,
              heading: e.heading,
              mode: u,
              yaw: e.heading,
              rocks: K.length,
              rocksFalling: K.filter((e) => !e.landed).map((e) => ({
                alt: e.alt,
                max: e.maxAlt,
              })),
              announcement: g,
              playMode: E,
              coinsTotal: it,
              laps: nt,
              finished: e.finished,
              timeLeft: 0,
              hyper: e.hyperT > 0,
              hyperHave: Math.min(xe, Math.max(0, e.coins - e.coinMark)),
              hyperNeed: xe,
              cupRound: L,
              cupDone: R,
            }
          : null;
      },
      pack: () =>
        q.map((e) => ({
          id: e.id,
          x: e.x,
          z: e.z,
          speed: e.speed,
          place: e.place,
          falling: e.falling,
          spinout: e.spinout,
        })),
    }),
    Rt(),
    Ut(),
    Promise.all(
      Object.entries(Ke).map(async ([e, t]) => {
        try {
          vt[e] = await Ue(t);
        } catch {}
      }),
    ).then(() => $(!0)),
    (pt = requestAnimationFrame(Hn)),
    {
      destroy() {
        ((mt = !1),
          cancelAnimationFrame(pt),
          Je && window.clearTimeout(Je),
          rzT && window.clearTimeout(rzT),
          i.disconnect(),
          window.removeEventListener(`keydown`, Wn),
          window.removeEventListener(`keyup`, Gn),
          window.removeEventListener(`blur`, Kn),
          Sfx.stopBed(),
          Sfx.stopEngine(),
          window.__controlsTest && delete window.__controlsTest);
      },
      startRace: qn,
      toTitle: Yn,
      showHowTo: Xn,
      togglePause: Zn,
      toggleMute: Qn,
      useItem: () => on(q[0]),
      setAction: $n,
      setTouchSteer: er,
      hop: hopPlayer,
      setAutoAccel(e) {
        c = e;
      },
      setTrack: Jn,
      setPlayMode(e) {
        u !== `race` &&
          u !== `countdown` &&
          e !== E &&
          ((E = e),
          (L = 0),
          (R = !1),
          e === `gp` && (T = `highway`),
          Rt(),
          Ut(),
          $(!0));
      },
      setOptions(e) {
        if (u === `race` || u === `countdown`) return;
        let t = e.items !== void 0 && e.items !== et;
        (e.items !== void 0 && (et = e.items),
          e.rocks !== void 0 && (tt = e.rocks),
          (e.laps === 1 || e.laps === 3 || e.laps === 5) && (nt = e.laps),
          e.difficulty && (rt = e.difficulty),
          t && (Rt(), Ut()),
          $(!0));
      },
      setOnline(e) {
        ((D = e),
          e ||
            ((_e = `off`), (mpAi = !0), Xe.clear(), (Je &&= (window.clearTimeout(Je), 0))),
          $(!0));
      },
      ingestRemote(e, t) {
        if (e === `you`) return;
        let lobby = t.speed === 0 && !t.lap && Math.abs(t.z) < 2;
        if (lobby && (u === `race` || u === `countdown`)) {
          let cur = Xe.get(e);
          if (cur)
            Xe.set(e, { ...cur, name: t.name || cur.name, sprite: t.sprite || cur.sprite, color: t.color || cur.color });
          return;
        }
        Xe.set(e, { ...t, recvAt: performance.now() });
        if (u !== `race` && u !== `countdown`) return;
        if (!mpAi && [`dogelon`, `elon`, `saylor`, `vitalik`, `cz`, `armstrong`, `kraken`, `robinhood`, `crypto`].includes(e))
          return;
        let r = q.find((n) => n.peerId === e || n.id === e);
        if (r) {
          ((r.remote = !0),
            (r.peerId = r.peerId || e),
            t.name && (r.name = t.name),
            t.sprite && (r.sprite = t.sprite),
            t.color && (r.color = t.color));
          return;
        }
        if (q.length >= 9) return;
        q.push(
          X({
            id: e,
            peerId: e,
            remote: !0,
            name: t.name,
            sprite: t.sprite || `elon`,
            isPlayer: !1,
            color: t.color || `#c9a227`,
            x: t.x,
            z: t.z,
            speed: t.speed || 0,
          }),
        );
      },
      dropRemote(e) {
        (Xe.delete(e), (q = q.filter((t) => t.peerId !== e)));
      },
      getPose() {
        return poseOf(q[0]);
      },
      getPack() {
        return !D || _e !== `host`
          ? null
          : {
              t: `pack`,
              racers: q
                .filter((e) => !e.isPlayer && !e.remote && !e.ghost)
                .map((e) => ({
                  id: e.id,
                  pose: poseOf(e),
                })),
            };
      },
      applyGo(e, t = !1) {
        ((Je &&= (window.clearTimeout(Je), 0)),
          (_e = t ? `host` : `guest`),
          (D = !0),
          (qe = e.seed || (Math.random() * 1e9) | 0),
          e.trackId && e.trackId !== T && ((T = e.trackId), Rt()),
          e.playMode && e.playMode !== E && ((E = e.playMode), Rt()),
          (e.laps === 1 || e.laps === 3 || e.laps === 5) && (nt = e.laps),
          e.cupRound && e.cupRound >= 1 && (Ye = e.cupRound),
          (mpAi = e.aiRacers !== !1));
        u !== `race` && u !== `countdown` && qn();
      },
      primeNet(e) {
        ((_e = `guest`),
          (D = !0),
          (qe = e.seed || qe),
          e.trackId && e.trackId !== T && ((T = e.trackId), Rt()),
          e.playMode && e.playMode !== E && ((E = e.playMode), Rt()),
          (e.laps === 1 || e.laps === 3 || e.laps === 5) && (nt = e.laps),
          e.cupRound && e.cupRound >= 1 && (Ye = e.cupRound),
          (mpAi = e.aiRacers !== !1),
          J(`GET READY`, 1.2),
          $(!0));
      },
      setNetTick(e) {
        netTick = e;
        netAcc = 0;
      },
      setNetEvent(e) {
        netEvent = e;
      },
      setSelfId(e) {
        selfId = e || ``;
      },
      ingestItem(e, t) {
        applyNetItem(e, t);
      },
      isNetHost() {
        return _e === `host`;
      },
      isNetGuest() {
        return _e === `guest`;
      },
      setPlayerName(e) {
        ((f = e || `Dogelon`), q[0] && (q[0].name = f), $(!0));
      },
      setSprite(e, t) {
        ((p = e || `dogelon`),
          t && (h = t),
          q[0] && q[0].isPlayer && ((q[0].sprite = p), (q[0].color = h)),
          $(!0));
      },
    }
  );
}

declare global {
  interface Window {
    __controlsTest?: Record<string, unknown>;
  }
}
