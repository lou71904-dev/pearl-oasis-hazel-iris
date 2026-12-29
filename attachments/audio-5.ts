/** Sample-based audio bus — soft OGG one-shots + looped engine hum.
 * Assets live under /public/sfx/ and are referenced as /sfx/*.ogg (same root pattern as /bg/, /sprites/).
 */

type Bus = {
  ctx: AudioContext;
  master: GainNode;
  sfx: GainNode;
  music: GainNode;
  tap?: MediaStreamAudioDestinationNode;
};

const SFX_FILES = [
  "engine-loop",
  "mini-turbo",
  "boost",
  "coin",
  "item-get",
  "item-use",
  "bump",
  "crash",
  "countdown",
  "go",
  "lap",
  "finish",
  "star",
  "emp",
] as const;

type SfxName = (typeof SFX_FILES)[number];

let bus: Bus | null = null;
let muted = false;
let buffers: Partial<Record<SfxName, AudioBuffer>> = {};
let loadPromise: Promise<void> | null = null;

type EngineNodes = {
  src: AudioBufferSourceNode;
  gain: GainNode;
  started: boolean;
};
let engine: EngineNodes | null = null;

function ensure(): Bus | null {
  if (bus) return bus;
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  const ctx = new AC({ latencyHint: "interactive" });
  const master = ctx.createGain();
  const sfx = ctx.createGain();
  const music = ctx.createGain();
  master.gain.value = muted ? 0 : 1;
  sfx.gain.value = 0.55;
  music.gain.value = 1;
  sfx.connect(master);
  music.connect(master);
  master.connect(ctx.destination);
  bus = { ctx, master, sfx, music };
  void preloadSamples();
  return bus;
}

function sfxUrl(name: SfxName): string {
  return `/sfx/${name}.ogg`;
}

async function preloadSamples(): Promise<void> {
  if (loadPromise) return loadPromise;
  loadPromise = (async () => {
    const b = ensure();
    if (!b) return;
    await Promise.all(
      SFX_FILES.map(async (name) => {
        if (buffers[name]) return;
        try {
          const res = await fetch(sfxUrl(name));
          if (!res.ok) return;
          const ab = await res.arrayBuffer();
          buffers[name] = await b.ctx.decodeAudioData(ab.slice(0));
        } catch {
          /* missing / decode fail — leave undefined */
        }
      }),
    );
  })();
  return loadPromise;
}

export function unlockAudio() {
  const b = ensure();
  if (!b) return;
  if (b.ctx.state === "suspended") void b.ctx.resume();
  void preloadSamples().then(() => startEngine());
}

export function setMuted(next: boolean) {
  muted = next;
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

type PlayOpts = {
  gain?: number;
  rate?: number;
  duckSec?: number;
};

/** Play a named sample through the sfx bus. Always ducks the engine. */
function playSample(name: SfxName, opts: PlayOpts = {}) {
  const b = ensure();
  if (!b || muted) return;
  const buf = buffers[name];
  if (!buf) {
    void preloadSamples().then(() => {
      if (buffers[name] && !muted) playSample(name, opts);
    });
    return;
  }
  const gain = opts.gain ?? 0.48;
  const rate = opts.rate ?? 1;
  const duckSec = opts.duckSec ?? Math.min(0.55, Math.max(0.12, buf.duration * 0.9));
  duckEngine(duckSec);

  const src = b.ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = rate;
  const g = b.ctx.createGain();
  g.gain.value = gain;
  src.connect(g);
  g.connect(b.sfx);
  const t = b.ctx.currentTime;
  src.start(t);
  try {
    src.stop(t + buf.duration / Math.max(0.5, rate) + 0.05);
  } catch {
    /* ignore */
  }
}

// ─── Pickups ───────────────────────────────────────────────────────────────

export function sfxCoin() {
  playSample("coin", { gain: 0.5, duckSec: 0.14 });
}

export function sfxItemGet() {
  playSample("item-get", { gain: 0.5, duckSec: 0.22 });
}

export function sfxUse() {
  playSample("item-use", { gain: 0.48, duckSec: 0.14 });
}

// ─── Whooshes ──────────────────────────────────────────────────────────────

export function sfxMiniTurbo() {
  playSample("mini-turbo", { gain: 0.5, duckSec: 0.22 });
}

export function sfxBoost() {
  playSample("boost", { gain: 0.52, duckSec: 0.36 });
}

export function sfxDrift() {
  playSample("mini-turbo", { gain: 0.5 * 0.5, rate: 1.1, duckSec: 0.22 });
}

// ─── Hits / fail ───────────────────────────────────────────────────────────

export function sfxBump() {
  playSample("bump", { gain: 0.5, duckSec: 0.18 });
}

export function sfxEmp() {
  playSample("emp", { gain: 0.5, duckSec: 0.34 });
}

export function sfxFall() {
  playSample("crash", { gain: 0.48, rate: 0.85, duckSec: 0.42 });
}

export function sfxSpinout() {
  playSample("crash", { gain: 0.5, rate: 1.0, duckSec: 0.42 });
}

export function sfxMeteor() {
  playSample("crash", { gain: 0.52, rate: 1.15, duckSec: 0.36 });
}

// ─── Power / UI ────────────────────────────────────────────────────────────

export function sfxStar() {
  playSample("star", { gain: 0.48, duckSec: 0.32 });
}

export function sfxCountdown() {
  playSample("countdown", { gain: 0.48, duckSec: 0.12 });
}

export function sfxGo() {
  playSample("go", { gain: 0.52, duckSec: 0.28 });
}

export function sfxLap() {
  playSample("lap", { gain: 0.48, duckSec: 0.2 });
}

export function sfxFinish() {
  playSample("finish", { gain: 0.55, duckSec: 0.7 });
}

// ─── Engine (looped soft sci-fi hum sample) ────────────────────────────────

function startEngine() {
  const b = ensure();
  if (!b || engine) return;
  const buf = buffers["engine-loop"];
  if (!buf) {
    void preloadSamples().then(() => {
      if (!engine) startEngine();
    });
    return;
  }
  const gain = b.ctx.createGain();
  gain.gain.value = 0.0001;
  gain.connect(b.music);

  const src = b.ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  src.connect(gain);
  try {
    src.start(0);
  } catch {
    /* already started */
  }
  engine = { src, gain, started: true };
}

export function setEngine(speed01: number, _boosting: boolean, _surface: string) {
  if (!engine || !bus) return;
  if (!engine.started) startEngine();
  const t = bus.ctx.currentTime;
  // Soft rate lift with speed (idle ~0.92 → top ~1.18)
  const rate = 0.92 + speed01 * 0.26;
  try {
    engine.src.playbackRate.setTargetAtTime(rate, t, 0.1);
  } catch {
    /* ignore */
  }
  // Quiet hum: silence under 0.05, else gentle ramp
  const vol = speed01 < 0.05 ? 0.0001 : 0.018 + speed01 * 0.07;
  engine.gain.gain.setTargetAtTime(muted ? 0.0001 : Math.min(0.09, vol), t, 0.1);
}

export function stopEngine() {
  if (!engine || !bus) return;
  engine.gain.gain.setTargetAtTime(0.0001, bus.ctx.currentTime, 0.05);
}

/** Briefly duck engine ~4dB (−4dB ≈ ×0.63) while a one-shot plays */
function duckEngine(seconds = 0.2) {
  if (!engine || !bus || muted) return;
  const t = bus.ctx.currentTime;
  const g = engine.gain.gain;
  const cur = Math.max(0.0001, g.value);
  const ducked = cur * 0.63;
  g.cancelScheduledValues(t);
  g.setValueAtTime(cur, t);
  g.linearRampToValueAtTime(ducked, t + 0.02);
  g.linearRampToValueAtTime(cur, t + Math.max(0.08, seconds));
}

// ─── Title bed (disabled / no-op mute) ─────────────────────────────────────

export function startBed(_track: string) {
  // Bed stays off — keep export for callers
  stopBed();
}

export function stopBed() {
  /* no-op: bed never starts */
}
