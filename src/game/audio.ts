/** Web Audio synth bus — unlocks on first gesture, no sample files. */

type Bus = {
  ctx: AudioContext;
  master: GainNode;
  sfx: GainNode;
  music: GainNode;
  tap?: MediaStreamAudioDestinationNode;
};

let bus: Bus | null = null;
let muted = false;
try {
  muted = localStorage.getItem("drr-muted") === "1";
} catch {
  /* private mode */
}
let engine: {
  osc: OscillatorNode;
  gain: GainNode;
  filt: BiquadFilterNode;
  // [arcade-hud r3] H2 off-road layer: looped brown noise → lowpass → gain (silent on asphalt).
  rumble?: { src: AudioBufferSourceNode; filt: BiquadFilterNode; gain: GainNode };
} | null = null;
let engineSurface = "asphalt"; // [arcade-hud r3] last surface seen by setEngine (debug readout)

function ensure(): Bus | null {
  if (bus) return bus;
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  const ctx = new AC({ latencyHint: "interactive" });
  const master = ctx.createGain();
  const sfx = ctx.createGain();
  const music = ctx.createGain();
  master.gain.value = muted ? 0 : 1;
  sfx.gain.value = 0.8;
  music.gain.value = 1;
  sfx.connect(master);
  music.connect(master);
  master.connect(ctx.destination);
  bus = { ctx, master, sfx, music };
  return bus;
}

export function unlockAudio() {
  const b = ensure();
  if (!b) return;
  if (b.ctx.state === "suspended") void b.ctx.resume();
  startEngine();
}

export function setMuted(next: boolean) {
  muted = next;
  try {
    localStorage.setItem("drr-muted", next ? "1" : "0");
  } catch {
    /* private mode */
  }
  const b = bus;
  if (!b) return;
  b.master.gain.setTargetAtTime(next ? 0 : 1, b.ctx.currentTime, 0.03);
}

export function isMuted() {
  return muted;
}

/** Tap the master bus for trailers / capture. Speakers stay connected. */
export function getMasterStream(): MediaStream | null {
  const b = ensure();
  if (!b) return null;
  if (!b.tap) {
    const tap = b.ctx.createMediaStreamDestination();
    const boost = b.ctx.createGain();
    boost.gain.value = 2.1;
    b.master.connect(boost);
    boost.connect(tap);
    b.tap = tap;
  }
  if (b.ctx.state === "suspended") void b.ctx.resume();
  return b.tap.stream;
}

function envGain(b: Bus, vol: number, attack: number, hold: number, release: number) {
  const g = b.ctx.createGain();
  const t = b.ctx.currentTime;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + attack);
  g.gain.setValueAtTime(Math.max(0.0002, vol), t + attack + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
  g.connect(b.sfx);
  return g;
}

function tone(freq: number, dur: number, type: OscillatorType, vol: number, slide = 0) {
  const b = ensure();
  if (!b || muted) return;
  const o = b.ctx.createOscillator();
  o.type = type;
  const f = freq * (1 + (Math.random() * 2 - 1) * 0.03);
  o.frequency.setValueAtTime(f, b.ctx.currentTime);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, f + slide), b.ctx.currentTime + dur);
  const g = envGain(b, vol, 0.008, dur * 0.35, dur * 0.6);
  o.connect(g);
  o.start();
  o.stop(b.ctx.currentTime + dur + 0.05);
}

let noiseCache: AudioBuffer | null = null;

function sharedNoise(b: Bus) {
  if (noiseCache && noiseCache.sampleRate === b.ctx.sampleRate) return noiseCache;
  const dur = 0.35;
  const n = b.ctx.createBuffer(1, Math.floor(b.ctx.sampleRate * dur), b.ctx.sampleRate);
  const d = n.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  noiseCache = n;
  return n;
}

function noiseBurst(dur: number, vol: number, hp = 400) {
  const b = ensure();
  if (!b || muted) return;
  const src = b.ctx.createBufferSource();
  src.buffer = sharedNoise(b);
  const f = b.ctx.createBiquadFilter();
  f.type = "highpass";
  f.frequency.value = hp;
  const g = envGain(b, vol, 0.004, dur * 0.2, dur * 0.7);
  src.connect(f);
  f.connect(g);
  const t = b.ctx.currentTime;
  src.start(t);
  src.stop(t + Math.min(dur, 0.34));
}

/** Coins ring a step higher each time while they keep coming. */
let coinRun = 0, coinLast = 0;
export function sfxCoin() {
  const now = performance.now();
  coinRun = now - coinLast < 900 ? Math.min(7, coinRun + 1) : 0;
  coinLast = now;
  if (playClip("coin", 0.55, 2 ** ([0, 2, 4, 5, 7, 9, 11, 12][coinRun]! / 12), 0.02)) return;
  tone(1040, 0.07, "square", 0.09, 280);
  tone(1560, 0.11, "triangle", 0.08, 120);
}

export function sfxItemGet() {
  tone(480, 0.06, "triangle", 0.08, 180);
  setTimeout(() => tone(720, 0.07, "triangle", 0.09, 180), 55);
  setTimeout(() => tone(1080, 0.14, "sine", 0.1), 120);
}

/** Boost / mini-turbo one-shots silenced — engine rev via setEngine handles feedback. */
export function sfxBoost() {
  noiseBurst(0.3, 0.09, 500);
  tone(110, 0.3, "sawtooth", 0.08, 260);
}

export function sfxMiniTurbo() {
  noiseBurst(0.18, 0.06, 900);
  tone(220, 0.16, "triangle", 0.07, 330);
}

export function sfxDriftTier(tier: number) {
  tone(520 + tier * 220, 0.09, "square", 0.05, 160);
}

export function sfxDrift() {
  noiseBurst(0.08, 0.03, 1400);
}

/** power 0..1. Ship against ship clangs; a wall or a light tap thuds. */
export function sfxBump(power = 0.4, metal = false) {
  if (playClip(metal && power > 0.45 ? "clang" : "thud", 0.35 + 0.6 * Math.min(1, power), 0.92 + Math.random() * 0.16)) return;
  tone(70, 0.15, "triangle", 0.09, -22);
  noiseBurst(0.1, 0.04, 80);
}

export function sfxUse() {
  tone(700, 0.08, "square", 0.08, 140);
  tone(420, 0.1, "triangle", 0.05);
}

/** Item sounds, voices and horns: one file, and a table of [start, length]. Made by tools/sound/make.py. */
let clips: AudioBuffer | null = null;
let clipAt: Record<string, [number, number]> = {};
let clipsAsked = false;
export function loadClips(): Promise<void> {
  const b = ensure();
  if (!b || clipsAsked) return Promise.resolve();
  clipsAsked = true;
  return Promise.all([
    fetch("/sfx/fx.json?v=2").then((r) => r.json() as Promise<Record<string, [number, number]>>),
    fetch("/sfx/fx.m4a?v=2").then((r) => r.arrayBuffer()).then((a) => b.ctx.decodeAudioData(a)),
  ]).then(([t, buf]) => { clipAt = t; clips = buf; }).catch(() => { clipsAsked = false; });
}
const clipLast = new Map<string, number>();
/** Plays one clip. Returns false if it is not loaded, so a simple tone can stand in. */
export function playClip(name: string, vol = 1, rate = 1, gap = 0.05): boolean {
  const b = ensure();
  const at = clipAt[name];
  if (!b || !clips || !at) return false;
  if (muted || vol < 0.03) return true;
  const now = b.ctx.currentTime;
  if (now - (clipLast.get(name) ?? -9) < gap) return true;
  clipLast.set(name, now);
  const src = b.ctx.createBufferSource();
  src.buffer = clips;
  src.playbackRate.value = rate;
  const g = b.ctx.createGain();
  g.gain.value = vol;
  src.connect(g);
  g.connect(b.sfx);
  src.start(now, at[0], at[1]);
  return true;
}
let voiceAt = 0;
/** A racer yelps, cheers or wins. Only one speaks at a time, so a pile-up is not a wall of noise. */
export function sfxVoice(id: string, what: "yay" | "ouch" | "win", vol = 1) {
  const b = ensure();
  if (!b || b.ctx.currentTime < voiceAt) return;
  voiceAt = b.ctx.currentTime + 0.35;
  playClip(`${id}_${what}`, vol, 0.97 + Math.random() * 0.06);
}
export function sfxHorn(id: string, vol = 1) {
  if (!playClip(`${id}_horn`, vol, 1, 0.5)) tone(420, 0.3, "square", 0.08);
}

/** Per-item blip. Boost and warp stay silent — the engine rev is the boost sound. */
export function sfxItem(id: string) {
  const clip: Record<string, string> = { boost: "boost", warp: "warp", shield: "shield", mine: "drop", mine3: "drop", slick: "splat", laser: "rocket", bone: "throw", bark: "bark", magnet: "magnet", hunter: "hound", flare: "fall" };
  if (clip[id] && playClip(clip[id]!)) return;
  if (id === "boost" || id === "warp") return;
  if (id === "emp") {
    sfxEmp();
    return;
  }
  if (id === "star") {
    sfxStar();
    return;
  }
  const toneOf: Record<string, [number, number]> = {
    shield: [880, 1240],
    mine: [180, 90],
    mine3: [150, 70],
    slick: [260, 140],
    laser: [920, 1380],
    bone: [340, 180],
    bark: [150, 90],
    magnet: [520, 780],
    hunter: [640, 1180],
    flare: [480, 960],
  };
  const pair = toneOf[id];
  if (!pair) {
    sfxUse();
    return;
  }
  tone(pair[0], 0.08, "square", 0.07, pair[1] - pair[0]);
  tone(pair[1], 0.11, "triangle", 0.05);
}

export function sfxEmp() {
  if (playClip("zap")) return;
  tone(200, 0.32, "sawtooth", 0.1, -120);
  noiseBurst(0.28, 0.13, 180);
}

export function sfxStar() {
  if (playClip("star")) return;
  tone(660, 0.09, "triangle", 0.08, 240);
  setTimeout(() => tone(880, 0.1, "sine", 0.08, 240), 70);
  setTimeout(() => tone(1320, 0.16, "sine", 0.09), 150);
}

export function sfxFall() {
  tone(360, 0.42, "sine", 0.1, -240);
  noiseBurst(0.36, 0.08, 220);
}

export function sfxCountdown() {
  const b = ensure();
  if (!b || muted) return;
  if (b.ctx.currentTime - countAt < 2.7) return;
  countAt = b.ctx.currentTime;
  void playStinger("/music/countdown.m4a", 0.9, 3.1);
}

export function sfxGo() {
  void playStinger("/music/race-start.m4a", 0.95, 2.6);
}

export function sfxLap() {
  tone(740, 0.09, "triangle", 0.1, 200);
  setTimeout(() => tone(988, 0.14, "sine", 0.1), 80);
}

/** place 1 = win, 2–3 = podium, anything else including 0 = loss. Omitted plays the podium sting. */
export function sfxFinish(place?: number) {
  const file = place === 1 ? "/music/results-win.m4a" : place != null && place > 0 && place <= 3 ? "/music/results-podium.m4a" : place != null ? "/music/results-loss.m4a" : "/music/results-podium.m4a";
  void playStinger(file, 0.9, place === 1 ? 6.6 : 8);
}

export function sfxMeteor() {
  noiseBurst(0.2, 0.1, 160);
  tone(120, 0.18, "sawtooth", 0.07, -50);
}

/** Two seconds of flat noise, for sounds that need a tail. */
let longNoise: AudioBuffer | null = null;
function steadyNoise(b: Bus) {
  if (longNoise && longNoise.sampleRate === b.ctx.sampleRate) return longNoise;
  const n = b.ctx.createBuffer(1, b.ctx.sampleRate * 2, b.ctx.sampleRate);
  const d = n.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  longNoise = n;
  return n;
}

function sweep(from: number, to: number, secs: number, vol: number, attack: number, type: BiquadFilterType, q = 0.7) {
  const b = ensure();
  if (!b || muted || vol < 0.003) return;
  const t = b.ctx.currentTime;
  const s = b.ctx.createBufferSource();
  s.buffer = steadyNoise(b);
  s.loop = true;
  const f = b.ctx.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(to, t + secs);
  const g = b.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + secs);
  s.connect(f);
  f.connect(g);
  g.connect(b.sfx);
  s.start(t, Math.random());
  s.stop(t + secs + 0.05);
}

let boomAt = 0;
/** Track events: explosions, long rumbles, and things rushing overhead. power 0..1. */
export function sfxBoom(power: number, kind: "boom" | "rumble" | "whoosh") {
  const b = ensure();
  if (!b || muted || power < 0.04) return;
  if (kind === "boom") {
    if (b.ctx.currentTime - boomAt < 0.12) return;
    boomAt = b.ctx.currentTime;
    if (playClip(power > 0.85 ? "bigboom" : "boom", Math.min(1, power * 1.15), 0.92 + Math.random() * 0.16)) return;
    sweep(1400, 50, 0.7 + power * 1.5, 0.5 * power, 0.01, "lowpass");
    if (power > 0.3) tone(74, 0.7, "sine", 0.4 * power, -34);
  } else if (kind === "rumble") sweep(90, 260, 4.2, 0.45 * power, 0.7, "lowpass", 1.5);
  else sweep(260, 1900, 1.7, 0.3 * power, 1.2, "bandpass", 1.2);
}

export function sfxCrate() {
  playClip("crate", 0.8, 0.96 + Math.random() * 0.08);
}
export function sfxSling() {
  if (!playClip("sling", 0.95)) sfxBoost();
}
/** The air opening up behind another racer: a rushing tone that climbs as the slingshot fills. */
let draft: { g: GainNode; f: BiquadFilterNode } | null = null;
export function setDraft(pull: number, full: number) {
  const b = bus;
  if (!b) return;
  if (!draft) {
    if (pull <= 0.02) return;
    const s = b.ctx.createBufferSource(), f = b.ctx.createBiquadFilter(), g = b.ctx.createGain();
    s.buffer = steadyNoise(b);
    s.loop = true;
    f.type = "bandpass";
    f.Q.value = 2.6;
    g.gain.value = 0.0001;
    s.connect(f);
    f.connect(g);
    g.connect(b.sfx);
    s.start();
    draft = { g, f };
  }
  const t = b.ctx.currentTime;
  draft.g.gain.setTargetAtTime(Math.max(0.0001, pull * (0.05 + full * 0.13)), t, 0.08);
  draft.f.frequency.setTargetAtTime(420 + full * full * 2300, t, 0.08);
}

/** A rival going past. */
export function sfxPass(power: number) {
  sweep(1500, 330, 0.42, 0.22 * power, 0.09, "bandpass", 1.6);
}

let place: { crowd: GainNode; wind: GainNode; windTone: BiquadFilterNode } | null = null;
/** crowd: how near the grandstands are. pace: how fast the air is going past. Both 0..1. */
export function setPlace(crowd: number, pace: number) {
  const b = bus;
  if (!b) return;
  if (!place) {
    if (crowd <= 0 && pace <= 0) return;
    const loop = (type: BiquadFilterType, hz: number, q: number) => {
      const s = b.ctx.createBufferSource();
      s.buffer = steadyNoise(b);
      s.loop = true;
      const f = b.ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = hz;
      f.Q.value = q;
      const g = b.ctx.createGain();
      g.gain.value = 0.0001;
      s.connect(f);
      f.connect(g);
      g.connect(b.sfx);
      s.start();
      return { f, g };
    };
    const c = loop("bandpass", 950, 0.8);
    // The crowd swells and falls instead of hissing at one level.
    const lfo = b.ctx.createOscillator();
    const depth = b.ctx.createGain();
    lfo.frequency.value = 0.55;
    depth.gain.value = 260;
    lfo.connect(depth);
    depth.connect(c.f.frequency);
    lfo.start();
    const w = loop("lowpass", 300, 0.4);
    place = { crowd: c.g, wind: w.g, windTone: w.f };
  }
  const t = b.ctx.currentTime;
  place.crowd.gain.setTargetAtTime(Math.max(0.0001, crowd * 0.075), t, 0.25);
  place.wind.gain.setTargetAtTime(Math.max(0.0001, pace * pace * 0.045), t, 0.2);
  place.windTone.frequency.setTargetAtTime(240 + pace * 900, t, 0.2);
}

export function sfxSpinout() {
  noiseBurst(0.24, 0.13, 120);
  tone(150, 0.24, "sawtooth", 0.09, -80);
}

function startEngine() {
  const b = ensure();
  if (!b || engine) return;
  const osc = b.ctx.createOscillator();
  const filt = b.ctx.createBiquadFilter();
  const gain = b.ctx.createGain();
  osc.type = "sawtooth";
  osc.frequency.value = 70;
  filt.type = "lowpass";
  filt.frequency.value = 380;
  gain.gain.value = 0.0001;
  osc.connect(filt);
  filt.connect(gain);
  gain.connect(b.music);
  // The engine comes back off the buildings: two short, dull repeats.
  const back = b.ctx.createDelay(0.3);
  back.delayTime.value = 0.115;
  const dull = b.ctx.createBiquadFilter();
  dull.type = "lowpass";
  dull.frequency.value = 900;
  const again = b.ctx.createGain();
  again.gain.value = 0.3;
  const echo = b.ctx.createGain();
  echo.gain.value = 0.4;
  gain.connect(back);
  back.connect(dull);
  dull.connect(again);
  again.connect(back);
  dull.connect(echo);
  echo.connect(b.music);
  osc.start();
  // [arcade-hud r3] H2: off-road rumble layer (gravel grit under the sawtooth), gain 0 until 'offroad'.
  let rumble: { src: AudioBufferSourceNode; filt: BiquadFilterNode; gain: GainNode } | undefined;
  try {
    const len = Math.floor(b.ctx.sampleRate * 1.5);
    const buf = b.ctx.createBuffer(1, len, b.ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; // brown noise
      d[i] = last * 3.5;
    }
    const src = b.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const rf = b.ctx.createBiquadFilter();
    rf.type = "lowpass";
    rf.frequency.value = 220;
    rf.Q.value = 2.2;
    const rg = b.ctx.createGain();
    rg.gain.value = 0.0001;
    src.connect(rf);
    rf.connect(rg);
    rg.connect(b.music);
    src.start();
    rumble = { src, filt: rf, gain: rg };
  } catch {
    rumble = undefined;
  }
  engine = { osc, gain, filt, rumble };
}

/**
 * [arcade-hud r3] Addendum G: off-road depth for the engine. Accepts surfaceAt zones
 * ("road" | "shoulder" | "medium" | "deep") plus the legacy names: "asphalt"/"road"/"rainbow" → road,
 * "offroad"/"off-road"/"dirt" → medium. 0 = road … 3 = deep.
 */
export function engineDepth(surface: string | undefined): 0 | 1 | 2 | 3 {
  switch (surface) {
    case "shoulder":
      return 1;
    case "medium":
    case "offroad":
    case "off-road":
    case "dirt":
      return 2;
    case "deep":
      return 3;
    default:
      return 0;
  }
}
// Per depth (road, shoulder, medium, deep): rougher with depth — pitch drops, filter closes and gets
// more resonant, gravel rumble rises. Medium = the r3 H2 "offroad" values.
const ENGINE_DEPTH = {
  pitch: [1, 0.9, 0.78, 0.66],
  filtBase: [280, 230, 170, 120],
  filtSpan: [900, 640, 380, 220],
  q: [1, 2.6, 5, 7.5],
  rumbleBase: [0, 0.025, 0.05, 0.085],
  rumbleSpan: [0, 0.06, 0.11, 0.17],
  rumbleHzBase: [120, 170, 120, 85],
  rumbleHzSpan: [260, 320, 260, 190],
} as const;
let engineDepthNow: 0 | 1 | 2 | 3 = 0;

// [arcade-hud r3] H2 + Addendum G: `surface` optional (defaults to road) so old 2-arg callers keep working.
// Boost stays an engine rev only (no one-shots) — boosting still lifts pitch/volume on any surface.
export function setEngine(speed01: number, boosting: boolean, surface: string = "asphalt") {
  if (!engine || !bus) return;
  engineSurface = surface;
  const t = bus.ctx.currentTime;
  const d = engineDepth(surface);
  engineDepthNow = d;
  const K = ENGINE_DEPTH;
  const base = (68 + speed01 * 140 + (boosting ? 80 : 0) + (surface === "rainbow" ? 28 : 0)) * K.pitch[d];
  engine.osc.frequency.setTargetAtTime(base, t, 0.05);
  engine.filt.frequency.setTargetAtTime(K.filtBase[d] + speed01 * K.filtSpan[d], t, 0.08);
  engine.filt.Q.setTargetAtTime(K.q[d], t, 0.08);
  let vol = speed01 < 0.05 ? 0.0001 : 0.012 + speed01 * 0.028;
  if (boosting && vol > 0.0001) vol *= 1.8;
  engine.gain.gain.setTargetAtTime(muted ? 0.0001 : vol, t, 0.08);
  if (engine.rumble) {
    const rv = d > 0 && speed01 >= 0.05 ? K.rumbleBase[d] + speed01 * K.rumbleSpan[d] : 0.0001;
    engine.rumble.gain.gain.setTargetAtTime(muted ? 0.0001 : rv, t, d > 0 ? 0.06 : 0.12);
    engine.rumble.filt.frequency.setTargetAtTime(K.rumbleHzBase[d] + speed01 * K.rumbleHzSpan[d], t, 0.08);
  }
}

export function stopEngine() {
  if (!engine || !bus) return;
  engine.gain.gain.setTargetAtTime(0.0001, bus.ctx.currentTime, 0.05);
  engine.rumble?.gain.gain.setTargetAtTime(0.0001, bus.ctx.currentTime, 0.05); // [arcade-hud r3]
}

let seq: { track: string; gain: GainNode; src: AudioBufferSourceNode; startedAt: number; offset: number } | null = null;
let bedToken = 0;
let countAt = -10;
let pausedFrom: string | null = null;
let pausedOffset = 0;
const musicBufs = new Map<string, Promise<AudioBuffer | null>>();
const musicReady = new Map<string, AudioBuffer>();

/** Logical bed id → file stem. Ids are matched case-insensitively. */
const SONG_OF: Record<string, string> = {
  title: "title",
  hangar: "menu-hangar",
  select: "character-select",
  pause: "pause",
  highway: "space-highway",
  olympus: "olympus",
  belt: "neon-belt",
  comet: "comet-crevasse",
  saturn: "saturn-ring-run",
  io: "io-lava-rift",
  station: "station",
  europa: "europa",
  starbridge: "starbridge",
  valles: "valles",
  tranquility: "tranquility",
  ceres: "ceres",
  hyperlane: "hyperlane",
  vesta: "vesta",
  horizon: "horizon",
};
const FINAL_SONGS = new Set([
  "space-highway", "olympus", "neon-belt", "comet-crevasse", "saturn-ring-run", "io-lava-rift",
  "station", "europa", "starbridge", "valles", "tranquility", "ceres", "hyperlane", "vesta", "horizon",
]);

function whenAudioRunning(ctx: AudioContext): Promise<void> {
  if (ctx.state === "running") return Promise.resolve();
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (err?: Error) => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      ctx.removeEventListener("statechange", on);
      if (err) reject(err);
      else resolve();
    };
    const on = () => {
      if (ctx.state === "running") finish();
    };
    const timer = window.setTimeout(() => finish(new Error("Race audio did not start")), 20000);
    ctx.addEventListener("statechange", on);
    void ctx.resume().then(
      () => { if (ctx.state === "running") finish(); },
      (err: unknown) => finish(err instanceof Error ? err : new Error(String(err))),
    );
  });
}

let decodeChain: Promise<void> = Promise.resolve();

function decodeOne(ctx: AudioContext, url: string): Promise<AudioBuffer> {
  return fetch(url).then(async (r) => {
    if (!r.ok) throw new Error(String(r.status));
    const ab = await r.arrayBuffer();
    return await new Promise<AudioBuffer>((resolve, reject) => {
      let settled = false;
      const finish = (err: Error | null, buf?: AudioBuffer) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        if (err || !buf) reject(err ?? new Error(`Music failed: ${url}`));
        else resolve(buf);
      };
      // A phone can take a while because the city is parsing on the same thread.
      // Failing at 12s aborted a decode that was still going to succeed.
      const timer = window.setTimeout(() => finish(new Error(`Music failed: ${url}`)), 40000);
      const copy = ab.slice(0);
      let usedPromise = false;
      try {
        const decoded = ctx.decodeAudioData(copy);
        if (decoded && typeof decoded.then === "function") {
          usedPromise = true;
          void decoded.then(
            (buf) => finish(null, buf),
            () => finish(new Error(`Music failed: ${url}`)),
          );
        }
      } catch {
        usedPromise = false;
      }
      if (!usedPromise) {
        ctx.decodeAudioData(
          ab.slice(0),
          (buf) => finish(null, buf),
          () => finish(new Error(`Music failed: ${url}`)),
        );
      }
    });
  });
}

function loadMusic(url: string): Promise<AudioBuffer | null> {
  const ready = musicReady.get(url);
  if (ready) return Promise.resolve(ready);
  const existing = musicBufs.get(url);
  if (existing) return existing;
  const b = ensure();
  if (!b) return Promise.resolve(null);
  const ctx = b.ctx;
  const pending = decodeChain.then(async () => {
    const cached = musicReady.get(url);
    if (cached) return cached;
    // Chrome on Android can decode while the context is still suspended.
    // Waiting for "running" first is what kept the loading screen on Music.
    void ctx.resume();
    try {
      return await decodeOne(ctx, url);
    } catch {
      const alt = url.endsWith(".m4a") ? url.replace(/\.m4a$/, ".ogg") : null;
      if (alt) {
        try { return await decodeOne(ctx, alt); } catch { /* try again once audio is running */ }
      }
      await whenAudioRunning(ctx);
      return await decodeOne(ctx, url);
    }
  }).then(
    (buf) => {
      musicReady.set(url, buf);
      return buf;
    },
    () => null as AudioBuffer | null,
  );
  decodeChain = pending.then(() => undefined, () => undefined);
  const tracked = pending.then((buf) => {
    if (!buf) musicBufs.delete(url);
    return buf;
  });
  musicBufs.set(url, tracked);
  return tracked;
}

/** Decode the 3-2-1 and GO stingers before the countdown, so playback does not hitch. */
export function preloadCountdownCues(): Promise<void> {
  unlockAudio();
  return Promise.all([loadMusic("/music/countdown.m4a"), loadMusic("/music/race-start.m4a")]).then(() => undefined);
}

/**
 * Decode this race's music and the stingers before the countdown.
 * Also builds the engine and noise buffers so the first bump is not a compile hitch.
 */
export function preloadRaceAudio(track: string, onProgress?: (done: number, total: number) => void): Promise<void> {
  unlockAudio();
  void loadClips();
  const b = ensure();
  if (b) {
    sharedNoise(b);
    startEngine();
  }
  const urls = [...new Set(
    [
      musicUrl(track, false),
      musicUrl(track, true),
      musicUrl("pause", false),
      "/music/countdown.m4a",
      "/music/race-start.m4a",
      "/music/results-win.m4a",
      "/music/results-podium.m4a",
      "/music/results-loss.m4a",
    ].filter((u): u is string => !!u),
  )];
  const total = Math.max(1, urls.length);
  let done = 0;
  onProgress?.(0, total);
  if (!b || urls.length === 0) {
    return Promise.reject(new Error("Race audio did not start"));
  }
  return Promise.all(urls.map((url) => loadMusic(url).then((buf) => {
    if (!buf) throw new Error(`Music failed: ${url}`);
    done += 1;
    onProgress?.(done, total);
  }))).then(() => undefined);
}

function playStinger(url: string, vol: number, duckS: number) {
  const b = ensure();
  if (!b || muted) return Promise.resolve();
  return loadMusic(url).then((buf) => {
    if (!buf || !bus) return;
    const src = bus.ctx.createBufferSource();
    src.buffer = buf;
    const g = bus.ctx.createGain();
    g.gain.value = vol;
    src.connect(g);
    g.connect(bus.sfx);
    src.start();
    if (seq) {
      const back = muted ? 0.0001 : seq.gain.gain.value;
      seq.gain.gain.setTargetAtTime(back * 0.4, bus.ctx.currentTime, 0.05);
      window.setTimeout(() => {
        if (seq && bus) seq.gain.gain.setTargetAtTime(muted ? 0.0001 : back, bus.ctx.currentTime, 0.2);
      }, duckS * 1000);
    }
  });
}

function musicUrl(track: string, final: boolean): string | null {
  const song = SONG_OF[track.trim().toLowerCase()];
  if (!song) return null;
  if (final && FINAL_SONGS.has(song)) return `/music/${song}-final-lap.m4a`;
  return `/music/${song}.m4a`;
}

function bedLevel(track: string): number {
  if (track === "title" || track === "hangar" || track === "select") return 0.72;
  if (track === "pause") return 0.5;
  return 0.36;
}

/** [arcade-hud r3] H2: beds that can play. Race ids map onto the R5 soundtrack. */
export const BED_TRACKS = ["title", "hangar", "select", "pause", "highway", "olympus", "belt", "comet", "saturn", "io"] as const;

/** Play a looping bed. Pass final=true on the last lap to crossfade to the final-lap mix. `offset` resumes inside the loop. */
export function startBed(track: string, final = false, offset = 0) {
  const b = ensure();
  if (!b) return;
  const url = musicUrl(track, final);
  if (!url) {
    stopBed();
    return;
  }
  const id = final ? `${track}:final` : track;
  const level = bedLevel(track);
  const token = ++bedToken;
  const begin = (buf: AudioBuffer | null) => {
    if (token !== bedToken || !bus || !buf) return;
    if (seq && seq.track === id && offset === 0) {
      seq.gain.gain.setTargetAtTime(muted ? 0.0001 : level, bus.ctx.currentTime, 0.05);
      return;
    }
    const prev = seq;
    const gain = bus.ctx.createGain();
    gain.gain.value = 0.0001;
    gain.connect(bus.music);
    const src = bus.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.connect(gain);
    const off = buf.duration > 0.05 ? Math.min(Math.max(0, offset), buf.duration - 0.05) : 0;
    src.start(0, off);
    const now = bus.ctx.currentTime;
    const fade = 0.75;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(muted ? 0.0001 : level, now + fade);
    seq = { track: id, gain, src, startedAt: now, offset: off };
    if (prev) {
      prev.gain.gain.cancelScheduledValues(now);
      prev.gain.gain.setValueAtTime(prev.gain.gain.value, now);
      prev.gain.gain.linearRampToValueAtTime(0.0001, now + fade);
      const old = prev;
      window.setTimeout(() => {
        try { old.src.stop(); } catch { /* already */ }
        try { old.gain.disconnect(); } catch { /* already */ }
      }, fade * 1000 + 40);
    }
  };
  if (b.ctx.state === "suspended") void b.ctx.resume();
  const cached = musicReady.get(url);
  if (cached) begin(cached);
  else void loadMusic(url).then(begin);
}

/** Decode a bed ahead of the lap it is needed. Final-lap swaps apply in the same frame once this resolves. */
export function preloadBed(track: string, final = false) {
  const url = musicUrl(track, final);
  if (url) void loadMusic(url);
}

/** Pause menu bed. Restores the race loop on resume, from the same offset. */
export function setBedPaused(on: boolean) {
  if (on) {
    if (seq && !seq.track.startsWith("pause") && bus) {
      pausedFrom = seq.track;
      const dur = seq.src.buffer?.duration ?? 0;
      const played = bus.ctx.currentTime - seq.startedAt + seq.offset;
      pausedOffset = dur > 0 ? ((played % dur) + dur) % dur : 0;
    }
    startBed("pause");
    return;
  }
  const back = pausedFrom;
  const off = pausedOffset;
  pausedFrom = null;
  pausedOffset = 0;
  if (!back) return;
  const final = back.endsWith(":final");
  startBed(final ? back.slice(0, -6) : back, final, off);
}

/** [arcade-hud r3] Which bed is playing (null = none). */
export function currentBed(): string | null {
  return seq?.track ?? null;
}

/** [arcade-hud r3] Read-only audio graph snapshot for QA (no side effects). */
export function audioDebugState() {
  const b = bus;
  return {
    ctxState: b?.ctx.state ?? "none",
    ctxTime: b ? Number(b.ctx.currentTime.toFixed(2)) : 0,
    muted,
    bed: seq?.track ?? null,
    bedGain: seq ? Number(seq.gain.gain.value.toFixed(4)) : null,
    engine: engine
      ? {
          surface: engineSurface,
          depth: engineDepthNow, // [arcade-hud r3] 0 road … 3 deep
          oscHz: Number(engine.osc.frequency.value.toFixed(1)),
          filtHz: Number(engine.filt.frequency.value.toFixed(1)),
          filtQ: Number(engine.filt.Q.value.toFixed(2)),
          gain: Number(engine.gain.gain.value.toFixed(4)),
          rumbleGain: engine.rumble ? Number(engine.rumble.gain.gain.value.toFixed(4)) : null,
          rumbleHz: engine.rumble ? Number(engine.rumble.filt.frequency.value.toFixed(1)) : null,
        }
      : null,
  };
}
if (import.meta.env.DEV && typeof window !== "undefined") {
  // [arcade-hud r3] DEV-only QA readout (Preview runs vite dev; read-only, no controls exposed).
  (window as unknown as { __drrAudio?: unknown }).__drrAudio = { state: audioDebugState };
}

export function stopBed() {
  bedToken++;
  if (!seq) return;
  const nodes = seq;
  seq = null;
  pausedFrom = null;
  pausedOffset = 0;
  if (!bus) return;
  try { nodes.src.stop(); } catch { /* already */ }
  try {
    nodes.gain.gain.setValueAtTime(0.0001, bus.ctx.currentTime);
    nodes.gain.disconnect();
  } catch {
    /* already */
  }
}

