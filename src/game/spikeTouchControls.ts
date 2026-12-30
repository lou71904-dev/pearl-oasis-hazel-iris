/**
 * Phone controls for the 3D race.
 *
 * Hold a finger to drive. Slide to turn. Tap for the item, double-tap to hop.
 * A hard slide charges the mini-turbo. There is no Brake or Drift button.
 * Keyboard Shift still drifts and S still brakes. Boost stays its own button.
 */
export type SpikeTouchKeys = { accel: boolean; brake: boolean; left: boolean; right: boolean; drift: boolean };

const LS_SENS = "drr-touch-sensitivity";
const LS_TILT = "drr-touch-tilt";
type Sens = "low" | "medium" | "high";
const RELEASE_MS = 80;
/** How far a slide must travel for full lock. Dead zone is 10 px inside this. */
const SLIDE_PX: Record<Sens, number> = { low: 160, medium: 110, high: 76 };
const SLIDE_DEAD = 10;
const TAP_PX = 16;
const TAP_MS = 200;

export function createSpikeTouchControls(opts: {
  container: HTMLElement;
  keys: SpikeTouchKeys;
  onItem: () => void;
  onFirstInput?: () => void;
  isCountdownFinal?: () => boolean;
  setSteerAxis?: (v: number | null) => void;
  /** Slide left/right, or pull back, so a bone can be thrown that way. */
  setThrowAim?: (aim: { side: number; back: boolean }) => void;
  /** Touch turns the old hop-drift off. A hard slide charges its own boost. */
  autoDrift?: { get: () => boolean; set: (on: boolean) => void };
  phoneDrift?: { get: () => boolean; set: (on: boolean) => void };
  smartSteer?: { get: () => boolean; set: (on: boolean) => void };
  setFingerDown?: (down: boolean) => void;
  /** Unused. Phone drift is the hard slide, not a button. */
  setDriftPad?: (down: boolean) => void;
  /** Unused by Tour. Kept so a keyboard hop can still be pulsed. */
  onHop?: () => void;
  onHorn?: () => void;
  countdownLeft?: () => number | null;
  /** Course name on the rotate-your-phone card. */
  courseName?: () => string;
  /** Coin / cooldown / speed gate. The orb is shown only while this is true and the race is running. */
  boostReady?: () => boolean;
  onBoost?: () => void;
  /** 0 gold, 1 blue, 2 orange, 3 pink. Read each frame for the edge wash. */
  driftLook?: () => 0 | 1 | 2 | 3;
}) {
  const { container, keys } = opts;
  const isPhone = () => {
    if (typeof window.matchMedia !== "function") return false;
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    const fine = window.matchMedia("(pointer: fine)").matches;
    if (fine && !coarse) return false;
    return coarse || navigator.maxTouchPoints > 0;
  };
  const lsGet = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
  const lsSet = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };

  const style = document.createElement("style");
  style.textContent = `
.stc-root{position:absolute;inset:0;z-index:4;color:#f4d48a;pointer-events:none;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
.stc-fade{transition:opacity .5s ease}
.stc-steer{position:absolute;inset:0;pointer-events:none}
.stc-wash{position:absolute;top:0;bottom:0;width:28%;pointer-events:none;opacity:0}
.stc-wash-l{left:0;background:linear-gradient(90deg, rgba(var(--wash, 232,177,90), var(--wash-a, .0)), transparent)}
.stc-wash-r{right:0;background:linear-gradient(270deg, rgba(var(--wash, 232,177,90), var(--wash-a, .0)), transparent)}
.stc-gear{position:absolute;z-index:5;right:max(.35rem,env(safe-area-inset-right));top:calc(max(.4rem,env(safe-area-inset-top)) + 3.15rem);pointer-events:auto;min-width:44px;min-height:32px;border-radius:16px;border:1.5px solid #fff6e900;background:#1b0d12b3;color:#fff6e9;font:700 12px/1 Kanit,system-ui,sans-serif;letter-spacing:.08em;backdrop-filter:blur(12px)}
.stc-panel{position:absolute;right:max(.35rem,env(safe-area-inset-right));top:calc(max(.4rem,env(safe-area-inset-top)) + 5.4rem);display:none;flex-direction:column;gap:.45rem;width:min(16rem,70vw);padding:.8rem .9rem;border-radius:18px;border:1.5px solid #fff6e900;background:linear-gradient(165deg,rgba(16,26,48,.86),rgba(8,8,22,.9));color:#cfe8ff;font:600 12px/1.3 Kanit,system-ui,sans-serif;pointer-events:auto;z-index:6;box-shadow:0 14px 44px rgba(0,0,0,.6), inset 0 1px 0 rgba(120,210,255,.28);backdrop-filter:blur(16px)}
.stc-panel.is-on{display:flex}
.stc-panel h3{margin:0;font:900 1rem/1 L3cRU,system-ui,sans-serif;letter-spacing:0;color:#fff6e9}
.stc-panel button{min-height:32px;padding:0 .7rem;border-radius:12px;border:1px solid #fff6e900;background:#fff6e91f;color:#fff6e9;font:700 12px/1 Kanit,system-ui,sans-serif}
.stc-panel button[aria-pressed=true]{background:#ffb52e;color:#1b0d12;border-color:#ffcf6a}
.stc-panel .stc-done{min-height:36px;border-radius:14px;border:1.5px solid #ffcf6a;background:#ffb52e;color:#1b0d12;box-shadow:none}
.stc-row{display:flex;gap:.4rem;align-items:center;padding:.35rem 0;border-bottom:1px solid #fff6e922}
.stc-hint{position:absolute;left:50%;bottom:max(.75rem,env(safe-area-inset-bottom));transform:translateX(-50%);font:700 12px/1 Kanit,system-ui,sans-serif;letter-spacing:0;text-transform:uppercase;color:rgba(243,210,144,.7);-webkit-text-stroke:2px #1b0d12;paint-order:stroke fill;text-shadow:0 1px 0 #12031c, 0 0 10px rgba(0,0,0,.65);pointer-events:none;white-space:nowrap}
@media (pointer: coarse){.stc-hint{display:none}}
.stc-boost{position:absolute;z-index:6;right:calc(max(.9rem,env(safe-area-inset-right)) + 112px);bottom:max(.9rem,env(safe-area-inset-bottom));width:64px;height:64px;border-radius:50%;pointer-events:auto;display:none;place-items:center;padding:0;border:0;background:#1b0d12b3;color:#fff6e9a0}
.stc-boost svg{width:34px;height:34px;display:block;margin:6px auto 0}
.stc-boost span{display:block;margin-top:-2px;font:700 12px/1 Kanit,system-ui,sans-serif}
.stc-boost.is-ready{color:#1b0d12;background:#ffb52e;box-shadow:0 0 0 3px #1b0d12b3,0 0 18px #ffb52e99}
.stc-boost.is-on{display:grid}
.stc-drift{position:absolute;z-index:6;right:max(.9rem,env(safe-area-inset-right));bottom:max(.9rem,env(safe-area-inset-bottom));width:104px;height:104px;border-radius:50%;pointer-events:auto;display:none;place-items:center;padding:0;border:4px solid var(--tier,#ffffffcc);background:radial-gradient(circle at 50% 30%,#ff7a4a,#e8492b 60%,#c4351b);color:#fff6e9;font:400 25px/1 L3cLG,system-ui,sans-serif;text-shadow:0 2px 0 #7d1c12;box-shadow:0 0 0 3px #1b0d12b3, 0 0 var(--glow,0px) var(--tier,#fff0), 0 6px 16px #1b0d1280;touch-action:none;-webkit-tap-highlight-color:transparent}
.stc-horn{position:absolute;z-index:6;right:calc(max(.9rem,env(safe-area-inset-right)) + 26px);bottom:calc(max(.9rem,env(safe-area-inset-bottom)) + 118px);width:52px;height:52px;border-radius:50%;pointer-events:auto;display:none;place-items:center;padding:0;border:0;background:#1b0d12b3;color:#ffe9b8;touch-action:none;-webkit-tap-highlight-color:transparent}
.stc-horn svg{width:28px;height:28px}
.stc-horn:active{transform:scale(.9);background:#ffb52e;color:#1b0d12}
.stc-horn.is-on{display:grid}
.stc-drift.is-on{display:grid}
.stc-drift.is-down{transform:scale(.92);filter:brightness(1.2)}
.stc-rotate{position:fixed;inset:0;z-index:2147483000;display:none;flex-direction:column;align-items:center;justify-content:center;gap:.35rem;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);background:radial-gradient(ellipse at 50% 40%, rgba(80,30,120,.55), transparent 55%), linear-gradient(180deg,#140820 0%,#070812 70%);color:#f6ecd4;text-align:center;pointer-events:auto;touch-action:none}
.stc-rotate.is-on{display:flex}
.stc-rot-kicker{margin:0;font:700 12px/1 Kanit,system-ui,sans-serif;letter-spacing:.28em;text-transform:uppercase;color:#e0a030}
.stc-rot-title{margin:.2rem 0 .35rem;font:400 clamp(1.8rem,6vw,2.8rem)/1 L3cLG,system-ui,sans-serif;letter-spacing:.04em;color:#ffd23a;-webkit-text-stroke:2px #1b0d12;paint-order:stroke fill}
.stc-rot-body{margin:0;font:700 1.05rem/1.3 Kanit,system-ui,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#f3d290}
.stc-rotate small{font-weight:500;font-size:13px;letter-spacing:.04em;color:rgba(244,212,138,.75)}
`;
  container.appendChild(style);

  const root = document.createElement("div");
  root.className = "stc-root";
  root.dataset.touchControls = "1";
  const steer = document.createElement("div");
  steer.className = "stc-steer stc-fade";
  steer.dataset.ctl = "steer";
  const washL = document.createElement("div");
  washL.className = "stc-wash stc-wash-l";
  const washR = document.createElement("div");
  washR.className = "stc-wash stc-wash-r";
  const hint = document.createElement("div");
  hint.className = "stc-hint stc-fade";
  hint.textContent = "Hold to drive · slide to steer";
  if (!isPhone()) hint.style.display = "none";
  const gear = document.createElement("button");
  gear.type = "button";
  gear.className = "stc-gear stc-fade";
  gear.textContent = "⚙";
  gear.dataset.ctl = "settings";
  gear.setAttribute("aria-label", "Touch settings");
  const panel = document.createElement("div");
  panel.className = "stc-panel";
  panel.dataset.ctl = "settings";
  panel.innerHTML = `<h3>Settings</h3><div class="stc-row">Steering sensitivity</div><div class="stc-row" data-sens></div><div class="stc-row"><span style="flex:1">Tilt to steer</span><button type="button" data-tilt aria-pressed="false">Off</button></div><div class="stc-row"><span style="flex:1">Drift on a held turn</span><button type="button" data-autodrift aria-pressed="false">Off</button></div><small data-tilt-msg style="color:#fff6e9"></small><button type="button" class="stc-done" data-done>Done</button>`;
  root.append(steer, washL, washR, hint, gear, panel);
  const orb = document.createElement("button");
  orb.type = "button";
  orb.className = "stc-boost";
  orb.dataset.ctl = "boost";
  orb.setAttribute("aria-label", "Boost");
  orb.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true"><g fill="currentColor"><ellipse cx="50" cy="66" rx="22" ry="18"/><ellipse cx="24" cy="40" rx="9" ry="12"/><ellipse cx="41" cy="26" rx="9" ry="12"/><ellipse cx="59" cy="26" rx="9" ry="12"/><ellipse cx="76" cy="40" rx="9" ry="12"/></g></svg><span>Boost</span>`;
  orb.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (opts.boostReady && !opts.boostReady()) return;
    opts.onBoost?.();
  });
  root.append(orb);
  const horn = document.createElement("button");
  horn.type = "button";
  horn.className = "stc-horn";
  horn.setAttribute("aria-label", "Horn");
  horn.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 9.5v5a1 1 0 0 0 1 1h3.2L14 20a1 1 0 0 0 1.5-.9V4.9A1 1 0 0 0 14 4L7.200 8.500H4a1 1 0 0 0-1 1z"/><path d="M18 8.500a5 5 0 0 1 0 7M20.300 6a8.500 8.500 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round"/></svg>`;
  horn.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); opts.onHorn?.(); });
  root.append(horn);
  // Hop and drift in one button, for the thumb that is not steering. Hold it through the corner, let go for the turbo.
  const drift = document.createElement("button");
  drift.type = "button";
  drift.className = "stc-drift";
  drift.dataset.ctl = "drift";
  drift.setAttribute("aria-label", "Hop and drift");
  drift.textContent = "Drift";
  let driftId = -1;
  const setDrift = (down: boolean) => {
    keys.drift = down;
    drift.classList.toggle("is-down", down);
    if (down) buzz(12);
  };
  drift.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    e.stopPropagation();
    driftId = e.pointerId;
    try { drift.setPointerCapture(e.pointerId); } catch { /* already gone */ }
    opts.onFirstInput?.();
    setDrift(true);
  });
  for (const name of ["pointerup", "pointercancel", "lostpointercapture"] as const) drift.addEventListener(name, (e) => {
    if (e.pointerId !== driftId) return;
    driftId = -1;
    setDrift(false);
  });
  root.append(drift);
  container.appendChild(root);
  const rotate = document.createElement("div");
  rotate.className = "stc-rotate";
  rotate.dataset.rotatePrompt = "1";
  rotate.innerHTML = `<p class="stc-rot-kicker">Dogelon Rocket Rally</p><h2 class="stc-rot-title">Track</h2><p class="stc-rot-body">Turn your phone sideways</p><small>This race plays in landscape</small>`;
  container.appendChild(rotate);

  let sens: Sens = (["low", "medium", "high"] as const).find((s) => s === lsGet(LS_SENS)) ?? "medium";
  let tiltOn = lsGet(LS_TILT) === "1";
  let autoDriftOn = opts.autoDrift?.get() ?? false;
  opts.phoneDrift?.set(false);
  opts.smartSteer?.set(false);
  const sensRow = panel.querySelector("[data-sens]") as HTMLElement;
  const tiltBtn = panel.querySelector("[data-tilt]") as HTMLButtonElement;
  const autoDriftBtn = panel.querySelector("[data-autodrift]") as HTMLButtonElement;
  const tiltMsg = panel.querySelector("[data-tilt-msg]") as HTMLElement;
  const renderSettings = () => {
    for (const b of Array.from(sensRow.children) as HTMLElement[]) b.setAttribute("aria-pressed", String(b.dataset.sensOpt === sens));
    tiltBtn.setAttribute("aria-pressed", String(tiltOn));
    tiltBtn.textContent = tiltOn ? "On" : "Off";
    autoDriftBtn.setAttribute("aria-pressed", String(autoDriftOn));
    autoDriftBtn.textContent = autoDriftOn ? "On" : "Off";
  };
  for (const s of ["low", "medium", "high"] as const) {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.sensOpt = s;
    b.textContent = s[0]!.toUpperCase() + s.slice(1);
    b.addEventListener("click", () => { sens = s; lsSet(LS_SENS, s); renderSettings(); });
    sensRow.appendChild(b);
  }
  renderSettings();
  autoDriftBtn.addEventListener("click", () => {
    autoDriftOn = !autoDriftOn;
    opts.autoDrift?.set(autoDriftOn);
    renderSettings();
  });
  gear.addEventListener("click", () => panel.classList.toggle("is-on"));
  panel.querySelector("[data-done]")?.addEventListener("click", () => panel.classList.remove("is-on"));

  let tiltDeg = 0;
  let haveTilt = false;
  let tiltNeedsGesture = false;
  const onOrient = (e: DeviceOrientationEvent) => {
    if (e.beta == null) return;
    haveTilt = true;
    const ang = (screen.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 90) as number;
    tiltDeg = ang === 270 || ang === -90 ? -e.beta : e.beta;
  };
  const startTilt = () => window.addEventListener("deviceorientation", onOrient);
  const stopTilt = () => { window.removeEventListener("deviceorientation", onOrient); tiltDeg = 0; haveTilt = false; };
  tiltBtn.addEventListener("click", async () => {
    if (tiltOn) { tiltOn = false; lsSet(LS_TILT, "0"); stopTilt(); tiltMsg.textContent = ""; renderSettings(); return; }
    const DOE = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent;
    if (!DOE) { tiltMsg.textContent = "Tilt isn't supported on this device"; return; }
    if (typeof DOE.requestPermission === "function") {
      try {
        if ((await DOE.requestPermission()) !== "granted") { tiltMsg.textContent = "Motion access was denied"; return; }
      } catch { tiltMsg.textContent = "Motion access was denied"; return; }
    }
    tiltOn = true; lsSet(LS_TILT, "1"); startTilt(); tiltMsg.textContent = ""; renderSettings();
  });
  if (tiltOn) {
    const DOE = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent;
    if (DOE && typeof DOE.requestPermission === "function") tiltNeedsGesture = true;
    else startTilt();
  }
  const TILT_DEAD = 4;
  const tiltFull = () => ({ low: 26, medium: 20, high: 14 })[sens];

  const canBuzz = typeof navigator !== "undefined" && typeof navigator.vibrate === "function";
  const buzz = (ms: number | number[]) => { if (!canBuzz || !visible) return; try { navigator.vibrate(ms); } catch { /* silent */ } };

  const steerPts = new Map<number, { origin: number; x: number; across0: number; across: number }>();
  const tapDown = new Map<number, { x: number; y: number; t: number }>();
  let axis = 0;
  let visible = false;
  let hintGone = false;
  let lastTouch = performance.now();
  let lastTick = performance.now();
  let pendingTap = 0;
  let tapTimer = 0;

  const land = () => document.documentElement.dataset.land ?? "";
  const along = (x: number, y: number) => {
    const m = land();
    if (m === "-90") return window.innerHeight - y;
    if (m === "90") return y;
    return x;
  };
  /** Screen axis across the steer slide. Positive is a pull back toward the player. */
  const across = (x: number, y: number) => {
    const m = land();
    if (m === "-90") return x;
    if (m === "90") return -x;
    return y;
  };
  /** Slide from the thumb's origin. Negative is left, the same sign as the A key. */
  const slideOf = (p: { origin: number; x: number }) => {
    const d = p.x - p.origin;
    const mag = Math.abs(d);
    if (mag <= SLIDE_DEAD) return 0;
    const full = SLIDE_PX[sens];
    return Math.sign(d) * Math.min(1, (mag - SLIDE_DEAD) / (full - SLIDE_DEAD));
  };
  const WASH = ["232,177,90", "80,168,255", "255,140,48", "255,92,176"];
  let lastLook = 0;
  const paintWash = () => {
    const mag = Math.abs(axis);
    const look = opts.driftLook?.() ?? 0;
    if (look > lastLook) buzz(look >= 3 ? 28 : look === 2 ? 18 : 12);
    lastLook = look;
    const rgb = WASH[look] ?? WASH[0];
    const a = Math.min(0.92, (look > 0 ? 0.62 : mag * 0.4) + (mag >= 0.4 ? 0.16 : 0));
    washL.style.setProperty("--wash", rgb!);
    washR.style.setProperty("--wash", rgb!);
    washL.style.setProperty("--wash-a", axis < -0.02 ? a.toFixed(3) : "0");
    washR.style.setProperty("--wash-a", axis > 0.02 ? a.toFixed(3) : "0");
  };
  const steerTarget = () => {
    if (steerPts.size > 0) {
      let best = 0;
      for (const p of steerPts.values()) {
        const v = slideOf(p);
        if (Math.abs(v) > Math.abs(best)) best = v;
      }
      return best;
    }
    if (tiltOn && haveTilt) {
      const m = Math.abs(tiltDeg);
      const full = tiltFull();
      if (m <= TILT_DEAD) return 0;
      return Math.sign(tiltDeg) * Math.min(1, (m - TILT_DEAD) / (full - TILT_DEAD));
    }
    return 0;
  };
  let pointerOwnsAccel = false;
  const stepAxis = (dt: number) => {
    if (!visible) {
      axis = 0;
      keys.left = false;
      keys.right = false;
      keys.accel = false;
      keys.brake = false;
      keys.drift = false;
      opts.setSteerAxis?.(null);
      paintWash();
      return;
    }
    const phone = isPhone();
    const held = steerPts.size > 0;
    const analog = phone || held || (tiltOn && haveTilt);
    const target = analog ? steerTarget() : 0;
    if (held) axis = target;
    else if (!analog) axis = 0;
    else {
      const ms = target === 0 || Math.sign(target) !== Math.sign(axis) ? RELEASE_MS : 110;
      const step = dt / Math.max(40, ms);
      if (Math.abs(target - axis) <= step) axis = target;
      else axis += Math.sign(target - axis) * step;
    }
    if (Math.abs(axis) < 0.004) axis = 0;
    if (!hintGone && held && Math.abs(axis) > 0.18) {
      hintGone = true;
      hint.style.opacity = "0";
    }
    opts.setFingerDown?.(held);
    opts.setDriftPad?.(false);
    if (!analog) {
      if (pointerOwnsAccel) {
        keys.accel = false;
        pointerOwnsAccel = false;
      }
      opts.setSteerAxis?.(null);
      paintWash();
      return;
    }
    opts.setSteerAxis?.(axis);
    keys.left = false;
    keys.right = false;
    opts.setDriftPad?.(false);
    if (held) {
      let slide = 0;
      let pulled = false;
      for (const p of steerPts.values()) {
        const v = slideOf(p);
        if (Math.abs(v) > Math.abs(slide)) slide = v;
        if (p.across - p.across0 > 42) pulled = true;
      }
      opts.setThrowAim?.({ side: Math.abs(slide) > 0.35 ? Math.sign(slide) : 0, back: pulled });
    } else opts.setThrowAim?.({ side: 0, back: false });
    if (held) {
      keys.accel = true;
      pointerOwnsAccel = true;
    } else if (pointerOwnsAccel) {
      keys.accel = false;
      pointerOwnsAccel = false;
    }
    paintWash();
  };

  // One tap, one item, straight away. Hopping has its own button.
  const noteTap = () => {
    if (isPhone()) opts.onItem();
  };
  const kindAt = (x: number, y: number): "skip" | "item" | "steer" => {
    for (const el of document.elementsFromPoint(x, y)) {
      if (!(el instanceof Element)) continue;
      if (el.closest(".spike-boot,.pz-screen,.stc-gear,.stc-panel,.stc-boost,.stc-drift,.stc-horn,.l3c-sph,.l3c-pause,[data-hud='l3c-item'],[data-hud='l3c-item2'],[data-hud='item']")) return "skip";
      if (el.closest("button,a,input,[role='button']")) return "skip";
    }
    return "steer";
  };
  const onDocDown = (e: PointerEvent) => {
    if (!e.isPrimary && e.pointerType === "mouse") return;
    lastTouch = performance.now();
    if (tiltNeedsGesture) {
      tiltNeedsGesture = false;
      const DOE = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent;
      DOE?.requestPermission?.().then((r) => { if (r === "granted") startTilt(); else { tiltOn = false; lsSet(LS_TILT, "0"); renderSettings(); } }).catch(() => {});
    }
    if (!visible) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const k = kindAt(e.clientX, e.clientY);
    if (k === "item") { opts.onItem(); e.preventDefault(); return; }
    if (k !== "steer") return;
    tapDown.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now() });
    const p = along(e.clientX, e.clientY);
    const ay = across(e.clientX, e.clientY);
    steerPts.set(e.pointerId, { origin: p, x: p, across0: ay, across: ay });
    try { document.body.setPointerCapture(e.pointerId); } catch { /* already gone */ }
    e.preventDefault();
    opts.onFirstInput?.();
    stepAxis(0);
  };
  const onDocMove = (e: PointerEvent) => {
    const pt = steerPts.get(e.pointerId);
    if (!pt) return;
    const nx = along(e.clientX, e.clientY);
    pt.across = across(e.clientX, e.clientY);
    const step = nx - pt.x;
    pt.x = nx;
    // The centre trails a thumb that goes past full lock, so easing off always answers at once.
    // Coming back, the centre meets the thumb part way: straight takes a shorter move than the turn did.
    // It never changes side until the thumb itself crosses the centre.
    const full = SLIDE_PX[sens];
    const d = pt.x - pt.origin;
    if (Math.abs(d) > full) pt.origin = pt.x - Math.sign(d) * full;
    else if (step !== 0 && Math.sign(step) === -Math.sign(d) && Math.abs(d) > SLIDE_DEAD) {
      pt.origin += Math.sign(d) * Math.min(Math.abs(step) * 0.5, Math.abs(d) - SLIDE_DEAD);
    }
    e.preventDefault();
    stepAxis(0);
  };
  const onDocUp = (e: PointerEvent) => {
    lastTouch = performance.now();
    const down = tapDown.get(e.pointerId);
    tapDown.delete(e.pointerId);
    steerPts.delete(e.pointerId);
    stepAxis(0);
    if (!down) return;
    const held = performance.now() - down.t;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    if (held <= TAP_MS && moved <= TAP_PX) noteTap();
  };
  const onDocCancel = (e: PointerEvent) => {
    lastTouch = performance.now();
    tapDown.delete(e.pointerId);
    steerPts.delete(e.pointerId);
    stepAxis(0);
  };
  const onLostCapture = (e: PointerEvent) => {
    if (!steerPts.has(e.pointerId)) return;
    tapDown.delete(e.pointerId);
    steerPts.delete(e.pointerId);
    stepAxis(0);
  };
  document.addEventListener("pointerdown", onDocDown, { capture: true, passive: false });
  document.addEventListener("pointermove", onDocMove, { capture: true, passive: false });
  document.addEventListener("pointerup", onDocUp, { capture: true });
  document.addEventListener("pointercancel", onDocCancel, { capture: true });
  document.body.addEventListener("lostpointercapture", onLostCapture);

  const onVis = () => { if (document.visibilityState !== "visible") releaseAll(); };
  document.addEventListener("visibilitychange", onVis);
  const blockRotate = (e: Event) => e.preventDefault();
  rotate.addEventListener("touchstart", blockRotate, { passive: false });

  const IDLE_MS = 3000;
  const FADED = 0.28;
  let raf = 0;
  let lastFade = "";
  let lastTier = 0;
  const tick = () => {
    raf = requestAnimationFrame(tick);
    const now = performance.now();
    const dt = Math.min(120, now - lastTick);
    lastTick = now;
    if (!visible) return;
    const counting = opts.countdownLeft?.() != null;
    root.dataset.countdown = counting ? (opts.countdownLeft?.() ?? 0).toFixed(2) : "";
    const ready = !!opts.boostReady?.();
    orb.classList.toggle("is-on", isPhone() && !counting);
    orb.classList.toggle("is-ready", isPhone() && !counting && ready);
    drift.classList.toggle("is-on", isPhone());
    horn.classList.toggle("is-on", isPhone());
    const tier = opts.driftLook?.() ?? 0;
    if (tier !== lastTier) {
      if (tier > 1 && tier > lastTier) buzz(tier * 9);
      lastTier = tier;
      drift.style.setProperty("--tier", ["#ffffffcc", "#4db8ff", "#ff9d2e", "#ff5fd2"][tier]!);
      drift.style.setProperty("--glow", ["0px", "12px", "22px", "34px"][tier]!);
    }
    stepAxis(dt);
    const idle = steerPts.size === 0 && now - lastTouch > IDLE_MS && !panel.classList.contains("is-on");
    const keep = !!opts.isCountdownFinal?.();
    const f = `${idle ? 1 : 0}${keep ? 1 : 0}`;
    if (f !== lastFade) {
      lastFade = f;
      const low = idle && !keep ? String(FADED) : "1";
      gear.style.opacity = low;
      if (!hintGone) hint.style.opacity = low;
      root.dataset.faded = idle && !keep ? "1" : "0";
    }
  };
  raf = requestAnimationFrame(tick);

  const releaseAll = () => {
    steerPts.clear();
    tapDown.clear();
    window.clearTimeout(tapTimer);
    pendingTap = 0;
    axis = 0;
    keys.left = false;
    keys.right = false;
    keys.brake = false;
    setDrift(false);
    keys.accel = false;
    opts.setDriftPad?.(false);
    opts.setFingerDown?.(false);
    stepAxis(0);
  };
  const wantRotate = () => isPhone() && window.innerHeight > window.innerWidth + 40;
  const sync = () => {
    const block = wantRotate();
    const title = rotate.querySelector(".stc-rot-title");
    if (title) title.textContent = opts.courseName?.() || "Track";
    rotate.classList.toggle("is-on", block);
    if (block) {
      visible = false;
      root.style.display = "none";
      releaseAll();
      return;
    }
    visible = true;
    root.style.display = "block";
  };
  const onBlur = () => { releaseAll(); };
  window.addEventListener("resize", sync);
  window.addEventListener("orientationchange", sync);
  window.addEventListener("blur", onBlur);
  sync();

  return {
    sync,
    releaseAll,
    buzz,
    steerAmount: () => axis,
    isPortraitBlocked: () => rotate.classList.contains("is-on"),
    dispose() {
      cancelAnimationFrame(raf);
      opts.setSteerAxis?.(null);
      document.removeEventListener("visibilitychange", onVis);
      stopTilt();
      document.removeEventListener("pointerdown", onDocDown, true);
      document.removeEventListener("pointermove", onDocMove, true);
      document.removeEventListener("pointerup", onDocUp, true);
      document.removeEventListener("pointercancel", onDocCancel, true);
      document.body.removeEventListener("lostpointercapture", onLostCapture);
      window.removeEventListener("resize", sync);
      window.removeEventListener("orientationchange", sync);
      window.removeEventListener("blur", onBlur);
      root.remove(); rotate.remove(); style.remove();
    },
  };
}
