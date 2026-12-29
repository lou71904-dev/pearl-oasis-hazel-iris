/** Web Audio synth bus — unlocks on first gesture, no sample files.
 * Soft SFX envelope targets: one-shot peaks ≤0.3, no harsh oscillators, duck engine on every sfx.
 */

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
  sfx.gain.value = 0.4;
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
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + Math.max(0.001, attack));
  g.gain.setValueAtTime(Math.max(0.0002, vol), t + attack + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
  g.connect(b.sfx);
  return g;
}

/** Soft oscillator helper — defaults to sine; prefer sine/triangle. */
function tone(freq: number, dur: number, type: OscillatorType = "sine", vol = 0.12, slide = 0) {
  const b = ensure();
  if (!b || muted) return;
  const o = b.ctx.createOscillator();
  o.type = type;
  const f = freq * (1 + (Math.random() * 2 - 1) * 0.02);
  o.frequency.setValueAtTime(f, b.ctx.currentTime);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, f + slide), b.ctx.currentTime + dur);
  const g = envGain(b, vol, 0.008, dur * 0.35, dur * 0.6);
  o.connect(g);
  o.start();
  o.stop(b.ctx.currentTime + dur + 0.05);
}

let noiseCache: AudioBuffer | null = null;

/** Shared noise buffer — long enough for cues up to ~0.5s. */
function sharedNoise(b: Bus) {
  if (noiseCache && noiseCache.sampleRate === b.ctx.sampleRate) return noiseCache;
  const dur = 0.5;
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
  src.stop(t + Math.min(dur, 0.49));
}

// ─── Pickups ───────────────────────────────────────────────────────────────

export function sfxCoin() {
  const b = ensure();
  if (!b || muted) return;
  duckEngine(0.14);
  const t = b.ctx.currentTime;
  const o = b.ctx.createOscillator();
  o.type = "sine";
  o.frequency.setValueAtTime(880, t);
  o.frequency.exponentialRampToValueAtTime(1320, t + 0.12);
  const g = envGain(b, 0.18, 0.001, 0.02, 0.1);
  o.connect(g);
  o.start(t);
  o.stop(t + 0.14);
}

export function sfxItemGet() {
  const b = ensure();
  if (!b || muted) return;
  duckEngine(0.22);
  // Two-note sine arpeggio
  tone(523, 0.1, "sine", 0.2, 0);
  setTimeout(() => tone(784, 0.12, "sine", 0.18, 0), 90);
}

export function sfxUse() {
  duckEngine(0.12);
  // Short soft blip — sine/triangle only
  tone(660, 0.1, "sine", 0.15, 80);
}

// ─── Whooshes ──────────────────────────────────────────────────────────────

export function sfxMiniTurbo() {
  const b = ensure();
  if (!b || muted) return;
  duckEngine(0.2);
  const t = b.ctx.currentTime;
  const src = b.ctx.createBufferSource();
  src.buffer = sharedNoise(b);
  const lp = b.ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.setValueAtTime(600, t);
  lp.frequency.exponentialRampToValueAtTime(2400, t + 0.08);
  lp.Q.value = 0.5;
  const g = b.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.22, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
  src.connect(lp);
  lp.connect(g);
  g.connect(b.sfx);
  src.start(t);
  src.stop(t + 0.2);
}

export function sfxBoost() {
  const b = ensure();
  if (!b || muted) return;
  duckEngine(0.34);
  const t = b.ctx.currentTime;
  const src = b.ctx.createBufferSource();
  src.buffer = sharedNoise(b);
  const lp = b.ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.setValueAtTime(500, t);
  lp.frequency.exponentialRampToValueAtTime(2200, t + 0.14);
  lp.Q.value = 0.5;
  const g = b.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.28, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
  src.connect(lp);
  lp.connect(g);
  g.connect(b.sfx);
  src.start(t);
  src.stop(t + 0.34);
  // Slight low sine thump
  tone(90, 0.18, "sine", 0.08, 40);
}

export function sfxDrift() {
  const b = ensure();
  if (!b || muted) return;
  duckEngine(0.28);
  const t = b.ctx.currentTime;
  const src = b.ctx.createBufferSource();
  src.buffer = sharedNoise(b);
  const bp = b.ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.setValueAtTime(900, t);
  bp.Q.value = 1.2;
  const g = b.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.12, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
  src.connect(bp);
  bp.connect(g);
  g.connect(b.sfx);
  src.start(t);
  src.stop(t + 0.28);
}

// ─── Hits / fail ───────────────────────────────────────────────────────────

export function sfxBump() {
  duckEngine(0.18);
  // Low triangle thump
  tone(70, 0.15, "triangle", 0.2, -20);
}

export function sfxEmp() {
  const b = ensure();
  if (!b || muted) return;
  duckEngine(0.38);
  const t = b.ctx.currentTime;
  // Downsweep square through lowpass (not raw saw)
  const o = b.ctx.createOscillator();
  o.type = "square";
  o.frequency.setValueAtTime(280, t);
  o.frequency.exponentialRampToValueAtTime(60, t + 0.35);
  const lp = b.ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.setValueAtTime(900, t);
  lp.frequency.exponentialRampToValueAtTime(200, t + 0.35);
  lp.Q.value = 0.6;
  const g = envGain(b, 0.18, 0.008, 0.08, 0.26);
  o.connect(lp);
  lp.connect(g);
  o.start(t);
  o.stop(t + 0.4);
  noiseBurst(0.28, 0.06, 180);
}

export function sfxFall() {
  duckEngine(0.42);
  // Pitch-down sine
  tone(420, 0.4, "sine", 0.16, -300);
}

export function sfxSpinout() {
  const b = ensure();
  if (!b || muted) return;
  duckEngine(0.48);
  const t = b.ctx.currentTime;
  // Warble: two detuned sines, no saw
  const make = (freq: number, detune: number) => {
    const o = b.ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(40, freq - 80), t + 0.45);
    o.detune.setValueAtTime(detune, t);
    // gentle LFO-ish wobble via detune ramp
    o.detune.linearRampToValueAtTime(detune + 35, t + 0.15);
    o.detune.linearRampToValueAtTime(detune - 25, t + 0.3);
    o.detune.linearRampToValueAtTime(detune, t + 0.45);
    const g = envGain(b, 0.1, 0.01, 0.12, 0.32);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.5);
  };
  make(160, -12);
  make(168, 14);
  noiseBurst(0.3, 0.05, 200);
}

export function sfxMeteor() {
  duckEngine(0.34);
  // Rumble + noise hit
  tone(55, 0.3, "triangle", 0.14, -15);
  noiseBurst(0.3, 0.18, 120);
}

// ─── Power / UI ────────────────────────────────────────────────────────────

export function sfxStar() {
  duckEngine(0.28);
  // Bright triad pulses, gentle
  tone(660, 0.1, "sine", 0.14, 0);
  setTimeout(() => tone(830, 0.1, "sine", 0.14, 0), 70);
  setTimeout(() => tone(990, 0.14, "triangle", 0.16, 0), 140);
}

export function sfxCountdown() {
  duckEngine(0.16);
  // Mid sine ticks
  tone(520, 0.1, "sine", 0.15, 0);
}

export function sfxGo() {
  duckEngine(0.28);
  // Rising fifth
  tone(392, 0.25, "sine", 0.18, 196);
  tone(587, 0.2, "triangle", 0.12, 0);
}

export function sfxLap() {
  duckEngine(0.22);
  // Soft chime
  tone(740, 0.12, "sine", 0.14, 0);
  setTimeout(() => tone(988, 0.14, "triangle", 0.16, 0), 70);
}

export function sfxFinish() {
  duckEngine(0.7);
  // Short major fanfare ≤0.8s
  const notes = [523, 659, 784, 1046];
  notes.forEach((f, i) => setTimeout(() => tone(f, 0.18, "sine", 0.2 - i * 0.01, 0), i * 90));
  setTimeout(() => tone(1318, 0.22, "triangle", 0.18, 0), 360);
}

// ─── Engine ────────────────────────────────────────────────────────────────

function startEngine() {
  const b = ensure();
  if (!b || engine) return;
  const osc = b.ctx.createOscillator();
  const filt = b.ctx.createBiquadFilter();
  const gain = b.ctx.createGain();
  // Soft engine: triangle + LP ~800Hz
  osc.type = "triangle";
  osc.frequency.value = 90;
  filt.type = "lowpass";
  filt.frequency.value = 800;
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
  // idle 90Hz → top ~220Hz + small boost/surface bump
  const bump = (boosting ? 18 : 0) + (surface === "rainbow" ? 10 : 0);
  const freq = 90 + speed01 * (220 - 90) + bump;
  engine.osc.frequency.setTargetAtTime(freq, t, 0.08);
  // filt toward 800
  engine.filt.frequency.setTargetAtTime(800, t, 0.12);
  // vol: silence under 0.05, else ~0.01 + speed01*0.05 → top ~0.06
  const vol = speed01 < 0.05 ? 0.0001 : 0.01 + speed01 * 0.05;
  engine.gain.gain.setTargetAtTime(muted ? 0.0001 : Math.min(0.06, vol), t, 0.1);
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
  const ducked = cur * 0.63; // ~-4dB
  g.cancelScheduledValues(t);
  g.setValueAtTime(cur, t);
  g.linearRampToValueAtTime(ducked, t + 0.02);
  g.linearRampToValueAtTime(cur, t + Math.max(0.08, seconds));
}

// ─── Title bed (very low LP pad, gain ≤0.05) ───────────────────────────────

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
  // Emergency mute: never play title bed (keep export for callers)
  stopBed();
  return;
  // Title bed only — mute/stop for busy (non-title) tracks
  if (track !== "title") {
    stopBed();
    return;
  }
  const begin = () => {
    if (!bus) return;
    if (seq && seq.track === "title") {
      seq.gain.gain.setTargetAtTime(muted ? 0.0001 : 0.05, bus.ctx.currentTime, 0.04);
      return;
    }
    stopBed();
    const gain = bus.ctx.createGain();
    // Bed master ≤0.05
    gain.gain.value = muted ? 0.0001 : 0.05;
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
        // Scaled vols (~0.06–0.08 of prior) · sine/triangle only · effective ≤0.05 with seq.gain
        if (bass > 0) {
          schedTone(bus, seq.gain, t, bass, 0.42, "triangle", 0.045);
          schedTone(bus, seq.gain, t, bass * 2, 0.28, "sine", 0.02);
        }
        if (lead > 0) schedTone(bus, seq.gain, t, lead, 0.34, "sine", 0.028);
        if (pad > 0) schedTone(bus, seq.gain, t, pad, 0.9, "sine", 0.016);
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
