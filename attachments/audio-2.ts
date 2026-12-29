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
let engine: { osc: OscillatorNode; gain: GainNode; filt: BiquadFilterNode } | null = null;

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

export function sfxCoin() {
  tone(1040, 0.07, "square", 0.09, 280);
  tone(1560, 0.11, "triangle", 0.08, 120);
}

export function sfxItemGet() {
  tone(480, 0.06, "triangle", 0.08, 180);
  setTimeout(() => tone(720, 0.07, "triangle", 0.09, 180), 55);
  setTimeout(() => tone(1080, 0.14, "sine", 0.1), 120);
}

export function sfxBoost() {
  // Punchy whoosh — band-limited noise + soft rising tone (no screech)
  const b = ensure();
  if (!b || muted) return;
  duckEngine(0.24);
  const t = b.ctx.currentTime;
  const src = b.ctx.createBufferSource();
  src.buffer = sharedNoise(b);
  const bp = b.ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.setValueAtTime(420, t);
  bp.frequency.exponentialRampToValueAtTime(1400, t + 0.16);
  bp.Q.value = 0.7;
  const g = b.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.11, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
  src.connect(bp);
  bp.connect(g);
  g.connect(b.sfx);
  src.start(t);
  src.stop(t + 0.24);
  tone(180, 0.2, "sine", 0.045, 220);
  tone(90, 0.16, "triangle", 0.035, 120);
}

export function sfxMiniTurbo() {
  // Shorter lighter whoosh — faster decay than full boost, ducks engine
  const b = ensure();
  if (!b || muted) return;
  duckEngine(0.14);
  const t = b.ctx.currentTime;
  const src = b.ctx.createBufferSource();
  src.buffer = sharedNoise(b);
  const bp = b.ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.setValueAtTime(520, t);
  bp.frequency.exponentialRampToValueAtTime(1100, t + 0.08);
  bp.Q.value = 0.6;
  const g = b.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.07, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
  src.connect(bp);
  bp.connect(g);
  g.connect(b.sfx);
  src.start(t);
  src.stop(t + 0.12);
  tone(240, 0.1, "sine", 0.03, 140);
}

export function sfxDrift() {
  noiseBurst(0.08, 0.03, 1400);
}

export function sfxBump() {
  tone(82, 0.12, "square", 0.13, -28);
  noiseBurst(0.14, 0.11, 90);
}

export function sfxUse() {
  tone(700, 0.08, "square", 0.08, 140);
  tone(420, 0.1, "triangle", 0.05);
}

export function sfxEmp() {
  tone(200, 0.32, "sawtooth", 0.1, -120);
  noiseBurst(0.28, 0.13, 180);
}

export function sfxStar() {
  tone(660, 0.09, "triangle", 0.08, 240);
  setTimeout(() => tone(880, 0.1, "sine", 0.08, 240), 70);
  setTimeout(() => tone(1320, 0.16, "sine", 0.09), 150);
}

export function sfxFall() {
  tone(360, 0.42, "sine", 0.1, -240);
  noiseBurst(0.36, 0.08, 220);
}

export function sfxCountdown() {
  tone(494, 0.11, "square", 0.1);
  tone(247, 0.14, "sine", 0.06);
}

export function sfxGo() {
  tone(784, 0.2, "square", 0.12, 160);
  tone(392, 0.24, "triangle", 0.07);
}

export function sfxLap() {
  tone(740, 0.09, "triangle", 0.1, 200);
  setTimeout(() => tone(988, 0.14, "sine", 0.1), 80);
}

export function sfxFinish() {
  [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.2, "triangle", 0.1), i * 100));
}

export function sfxMeteor() {
  noiseBurst(0.2, 0.1, 160);
  tone(120, 0.18, "sawtooth", 0.07, -50);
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
  // Softer engine: triangle + gentle lowpass (less harsh saw buzz)
  osc.type = "triangle";
  osc.frequency.value = 58;
  filt.type = "lowpass";
  filt.frequency.value = 220;
  filt.Q.value = 0.5;
  gain.gain.value = 0.0001;
  osc.connect(filt);
  filt.connect(gain);
  gain.connect(b.music);
  osc.start();
  engine = { osc, gain, filt };
}

export function setEngine(speed01: number, boosting: boolean, surface: string) {
  if (!engine || !bus) return;
  const t = bus.ctx.currentTime;
  const base = 52 + speed01 * 95 + (boosting ? 22 : 0) + (surface === "rainbow" ? 14 : 0);
  engine.osc.frequency.setTargetAtTime(base, t, 0.08);
  engine.filt.frequency.setTargetAtTime(180 + speed01 * 420, t, 0.1);
  const vol = speed01 < 0.05 ? 0.0001 : 0.006 + speed01 * 0.016;
  engine.gain.gain.setTargetAtTime(muted ? 0.0001 : vol, t, 0.1);
}

export function stopEngine() {
  if (!engine || !bus) return;
  engine.gain.gain.setTargetAtTime(0.0001, bus.ctx.currentTime, 0.05);
}

/** Briefly duck engine ~4dB while a boost whoosh plays */
function duckEngine(seconds = 0.2) {
  if (!engine || !bus || muted) return;
  const t = bus.ctx.currentTime;
  const g = engine.gain.gain;
  const cur = Math.max(0.0001, g.value);
  const ducked = cur * 0.63; // ~-4dB
  g.cancelScheduledValues(t);
  g.setValueAtTime(cur, t);
  g.linearRampToValueAtTime(ducked, t + 0.02);
  g.linearRampToValueAtTime(cur, t + Math.max(0.08, seconds));
}

let seq: {
  timer: number;
  next: number;
  step: number;
  track: string;
  gain: GainNode;
} | null = null;

function schedTone(b: Bus, dest: AudioNode, t: number, freq: number, dur: number, type: OscillatorType, vol: number) {
  const o = b.ctx.createOscillator();
  const g = b.ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  g.connect(dest);
  o.start(t);
  o.stop(t + dur + 0.03);
}

function schedHat(b: Bus, dest: AudioNode, t: number, vol: number) {
  const src = b.ctx.createBufferSource();
  src.buffer = sharedNoise(b);
  const f = b.ctx.createBiquadFilter();
  f.type = "highpass";
  f.frequency.value = 2400;
  const g = b.ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
  src.connect(f);
  f.connect(g);
  g.connect(dest);
  src.start(t);
  src.stop(t + 0.06);
}

function schedKick(b: Bus, dest: AudioNode, t: number, vol: number) {
  const o = b.ctx.createOscillator();
  const g = b.ctx.createGain();
  o.type = "sine";
  o.frequency.setValueAtTime(140, t);
  o.frequency.exponentialRampToValueAtTime(48, t + 0.12);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
  o.connect(g);
  g.connect(dest);
  o.start(t);
  o.stop(t + 0.2);
}

const SONGS: Record<string, { bpm: number; bass: number[]; lead: number[]; pad: number[] }> = {
  title: {
    bpm: 96,
    bass: [65, 0, 65, 0, 98, 0, 87, 65, 73, 0, 65, 0, 98, 87, 0, 65],
    lead: [196, 0, 220, 196, 0, 247, 220, 0, 196, 174, 196, 0, 233, 220, 196, 174],
    pad: [196, 0, 0, 0, 174, 0, 0, 0, 220, 0, 0, 0, 196, 0, 0, 0],
  },
  highway: {
    bpm: 128,
    bass: [73, 73, 0, 110, 73, 0, 98, 110, 73, 73, 110, 0, 82, 0, 98, 110],
    lead: [220, 247, 294, 247, 220, 196, 247, 0, 294, 330, 294, 247, 220, 196, 247, 220],
    pad: [147, 0, 0, 0, 165, 0, 0, 0, 147, 0, 0, 0, 110, 0, 0, 0],
  },
  olympus: {
    bpm: 138,
    bass: [98, 0, 147, 98, 196, 0, 147, 0, 98, 147, 0, 196, 147, 0, 98, 73],
    lead: [392, 330, 294, 330, 392, 494, 440, 392, 330, 294, 330, 392, 494, 392, 330, 294],
    pad: [196, 0, 0, 0, 247, 0, 0, 0, 220, 0, 0, 0, 196, 0, 0, 0],
  },
  belt: {
    bpm: 114,
    bass: [78, 0, 78, 117, 0, 104, 78, 0, 78, 117, 104, 0, 58, 0, 78, 104],
    lead: [233, 208, 185, 208, 277, 233, 185, 156, 233, 277, 311, 277, 233, 208, 185, 208],
    pad: [156, 0, 0, 0, 185, 0, 0, 0, 208, 0, 0, 0, 156, 0, 0, 0],
  },
};

export function startBed(track: string) {
  const b = ensure();
  if (!b) return;
  if (track !== "title") {
    stopBed();
    return;
  }
  const begin = () => {
    if (!bus) return;
    if (seq && seq.track === "title") {
      seq.gain.gain.setTargetAtTime(muted ? 0.0001 : 1, bus.ctx.currentTime, 0.04);
      return;
    }
    stopBed();
    const gain = bus.ctx.createGain();
    gain.gain.value = muted ? 0.0001 : 1;
    gain.connect(bus.music);
    const song = SONGS.title!;
    seq = { timer: 0, next: bus.ctx.currentTime + 0.06, step: 0, track: "title", gain };
    const tick = () => {
      if (!seq || !bus) return;
      const now = bus.ctx.currentTime;
      const stepDur = 60 / song.bpm / 2;
      while (seq.next < now + 0.32) {
        const i = seq.step % 16;
        const t = seq.next;
        const bass = song.bass[i]!;
        const lead = song.lead[i]!;
        const pad = song.pad[i]!;
        if (bass > 0) {
          schedTone(bus, seq.gain, t, bass, 0.42, "triangle", 0.62);
          schedTone(bus, seq.gain, t, bass * 2, 0.28, "sine", 0.28);
        }
        if (lead > 0) schedTone(bus, seq.gain, t, lead, 0.34, "sine", 0.38);
        if (pad > 0) schedTone(bus, seq.gain, t, pad, 0.9, "sine", 0.22);
        seq.step += 1;
        seq.next += stepDur;
      }
    };
    tick();
    seq.timer = window.setInterval(tick, 40);
  };
  if (b.ctx.state === "suspended") {
    void b.ctx.resume().then(begin);
    return;
  }
  begin();
}

export function stopBed() {
  if (!seq) return;
  window.clearInterval(seq.timer);
  const nodes = seq;
  seq = null;
  if (!bus) return;
  try {
    nodes.gain.gain.setValueAtTime(0.0001, bus.ctx.currentTime);
    nodes.gain.disconnect();
  } catch {
    /* already */
  }
}

