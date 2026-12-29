/**
 * Mobile thumb controls for the 3D Spike (Mario Kart Tour style). Landscape-only: in portrait a full-screen
 * rotate prompt covers the game and all inputs are released.
 *
 * [mobile-analog] Steering is analog via opts.setSteerAxis (see /workspace/mobile-analog-steer-api.md); the left half of
 * the screen is the steer zone (Slide, default) or a floating Stick (Settings → Control style). A small BRAKE hold
 * zone sits above DRIFT. Auto-drift defaults off on touch (Settings toggle).
 * - Steer (left zone): slide-to-steer. Floating origin where the thumb lands (faint ring), 9 px deadzone,
 *   proportional amount with full lock at FULL_PX (sensitivity setting), re-centres on lift. spike3d steering is
 *   digital (keys.left/right → ±1), so past the deadzone maps to that side; the amount drives the indicator.
 *   A fast sideways flick while DRIFT is held latches that side ~140 ms so it sets the hop/drift direction.
 * - Gas: held while ANY finger is on the screen; all fingers up = coast. No GAS / BRAKE buttons.
 * - DRIFT (bottom-right): tap = hop, hold = drift — the same keys.drift path as Shift.
 * - ITEM: a quick tap (< 200 ms, < 14 px movement) anywhere on the right half that isn't DRIFT, a HUD button
 *   or the steering thumb. The HUD item frame stays tappable too.
 * - Tilt-to-steer (optional, off by default; iOS permission asked from the toggle tap) and steering
 *   sensitivity, both saved in localStorage. Haptics via navigator.vibrate when available (silent otherwise).
 * - Controls fade after ~3 s without touches; DRIFT + steer hint stay visible while drifting and in the last
 *   seconds of the countdown.
 * Writes only the shared `keys` flags; drive-feel tuning, drift tiers and boost cooldown are untouched.
 */
export type SpikeTouchKeys = { accel: boolean; brake: boolean; left: boolean; right: boolean; drift: boolean };

const LS_SENS = "drr-touch-sensitivity";
const LS_TILT = "drr-touch-tilt";
const LS_STYLE = "drr-touch-style";
const LS_AUTODRIFT = "drr-touch-autodrift";
const LS_AUTODRIFT_EXPLICIT = "drr-touch-autodrift-explicit"; // "1" once the player has used the toggle
/** Response curve exponent: slide fraction s → axis sign(s)·|s|^STEER_CURVE (finer near centre, full lock at the end). */
const STEER_CURVE = 1.3;
const SENS_PX = { low: 90, medium: 70, high: 52 } as const;
type Sens = keyof typeof SENS_PX;

export function createSpikeTouchControls(opts: {
  container: HTMLElement;
  keys: SpikeTouchKeys;
  onItem: () => void;
  onFirstInput?: () => void;
  /** true during the last seconds of the countdown (controls must stay visible) */
  isCountdownFinal?: () => boolean;
  /** [mobile-analog] analog steer axis sink (−1…1, null = digital keys). */
  setSteerAxis?: (v: number | null) => void;
  /** auto-drift on/off (spike3d's [drive-feel autodrift]); the toggle persists drr-touch-autodrift. */
  autoDrift?: { get: () => boolean; set: (on: boolean) => void };
  /** seconds to GO while counting down, else null (mirrored to data-countdown for QA) */
  countdownLeft?: () => number | null;
}) {
  const { container, keys } = opts;
  const isCoarse = () =>
    typeof window.matchMedia === "function" &&
    (window.matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0);
  const lsGet = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
  const lsSet = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };

  const style = document.createElement("style");
  style.textContent = `
.stc-root{position:absolute;inset:0;z-index:4;color:#f4d48a;pointer-events:none;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
.stc-fade{transition:opacity .5s ease}
.stc-steer{position:absolute;left:0;top:0;width:50%;height:100%;pointer-events:auto;touch-action:none}
.stc-hint{position:absolute;left:max(1.2rem,calc(env(safe-area-inset-left) + .8rem));bottom:max(1rem,calc(env(safe-area-inset-bottom) + .6rem));font:700 11px/1 system-ui,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:rgba(244,212,138,.55);text-shadow:0 1px 4px rgba(0,0,0,.8);pointer-events:none}
.stc-dot{position:absolute;width:56px;height:56px;margin:-28px 0 0 -28px;border-radius:50%;background:rgba(244,212,138,.08);border:2px solid rgba(244,212,138,.2);pointer-events:none;display:none}
.stc-thumb{position:absolute;width:28px;height:28px;margin:-14px 0 0 -14px;border-radius:50%;background:rgba(244,212,138,.2);pointer-events:none;display:none}
.stc-dot.is-on,.stc-thumb.is-on{display:block}
.stc-root[data-style=stick] .stc-dot{width:var(--stick-d,140px);height:var(--stick-d,140px);margin:calc(var(--stick-d,140px)/-2) 0 0 calc(var(--stick-d,140px)/-2);background:rgba(244,212,138,.07);border:2px solid rgba(244,212,138,.25)}
.stc-root[data-style=stick] .stc-thumb{width:54px;height:54px;margin:-27px 0 0 -27px;background:rgba(244,212,138,.3);border:2px solid rgba(244,212,138,.45)}
.stc-brake{right:max(1.6rem,calc(env(safe-area-inset-right) + 1.2rem));bottom:calc(max(1rem,calc(env(safe-area-inset-bottom) + .6rem)) + clamp(116px,16.5vw,146px));width:clamp(86px,12vw,104px);height:38px;border-radius:19px;font-size:12px;background:rgba(170,50,50,.3);border:2px solid rgba(240,140,140,.6)}
.stc-brake.is-on{background:rgba(200,60,60,.6)}
.stc-btn{display:grid;place-items:center;border-radius:50%;color:rgba(244,212,138,.95);font:800 clamp(15px,2.4vw,20px)/1 system-ui,sans-serif;letter-spacing:.06em;text-transform:uppercase;background:rgba(208,138,50,.38);border:3px solid rgba(208,138,50,.7);box-shadow:0 4px 14px rgba(0,0,0,.35);transition:transform .06s,background .06s,opacity .5s ease;position:absolute;pointer-events:auto;touch-action:none}
.stc-btn.is-on{transform:scale(.93);background:rgba(208,138,50,.6)}
.stc-drift{right:max(1rem,calc(env(safe-area-inset-right) + .6rem));bottom:max(1rem,calc(env(safe-area-inset-bottom) + .6rem));width:clamp(108px,15.5vw,136px);height:clamp(108px,15.5vw,136px)}
.stc-gear{position:absolute;left:50%;top:max(.5rem,env(safe-area-inset-top));transform:translateX(-50%);pointer-events:auto;min-width:44px;min-height:32px;border-radius:16px;border:2px solid rgba(208,138,50,.6);background:rgba(12,13,20,.55);color:#f4d48a;font:700 12px/1 system-ui,sans-serif;letter-spacing:.08em}
.stc-panel{position:absolute;left:50%;top:calc(max(.5rem,env(safe-area-inset-top)) + 40px);transform:translateX(-50%);display:none;flex-direction:column;gap:.55rem;padding:.75rem .9rem;border-radius:10px;border:2px solid rgba(208,138,50,.7);background:rgba(12,13,20,.9);color:#f4d48a;font:600 13px/1.2 system-ui,sans-serif;pointer-events:auto;z-index:5}
.stc-panel.is-on{display:flex}
.stc-panel button{min-height:36px;padding:0 .7rem;border-radius:8px;border:2px solid rgba(208,138,50,.6);background:rgba(30,32,48,.9);color:#f4d48a;font:700 12px/1 system-ui,sans-serif}
.stc-panel button[aria-pressed=true]{background:#d08a32;color:#140e08}
.stc-row{display:flex;gap:.4rem;align-items:center}
.stc-rotate{position:fixed;inset:0;z-index:2147483000;display:none;flex-direction:column;align-items:center;justify-content:center;gap:1rem;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);background:#070812;color:#f4d48a;font:700 18px/1.3 system-ui,sans-serif;text-align:center;pointer-events:auto;touch-action:none}
.stc-rotate.is-on{display:flex}
.stc-rotate-icon{width:64px;height:104px;border:4px solid #d08a32;border-radius:12px;animation:stc-rot 1.8s ease-in-out infinite}
.stc-rotate small{font-weight:500;font-size:13px;opacity:.7}
@keyframes stc-rot{0%,25%{transform:rotate(0)}55%,100%{transform:rotate(-90deg)}}
`;
  container.appendChild(style);

  const root = document.createElement("div");
  root.className = "stc-root";
  root.dataset.touchControls = "1";
  const steer = document.createElement("div");
  steer.className = "stc-steer stc-fade";
  steer.dataset.ctl = "steer";
  const hint = document.createElement("div");
  hint.className = "stc-hint stc-fade";
  hint.textContent = "◀ slide to steer ▶";
  const dot = document.createElement("div");
  dot.className = "stc-dot";
  const thumb = document.createElement("div");
  thumb.className = "stc-thumb";
  steer.append(hint, dot, thumb);
  const drift = document.createElement("div");
  drift.className = "stc-btn stc-drift";
  drift.textContent = "DRIFT";
  drift.dataset.ctl = "drift";
  drift.setAttribute("role", "button");
  drift.setAttribute("aria-label", "Hop / drift");
  const brakeEl = document.createElement("div");
  brakeEl.className = "stc-btn stc-brake";
  brakeEl.textContent = "BRAKE";
  brakeEl.dataset.ctl = "brake";
  brakeEl.setAttribute("role", "button");
  brakeEl.setAttribute("aria-label", "Brake (hold)");
  const gear = document.createElement("button");
  gear.type = "button";
  gear.className = "stc-gear stc-fade";
  gear.textContent = "⚙";
  gear.dataset.ctl = "settings";
  gear.setAttribute("aria-label", "Touch settings");
  const panel = document.createElement("div");
  panel.className = "stc-panel";
  panel.dataset.ctl = "settings";
  panel.innerHTML = `<div>Control style</div><div class="stc-row" data-style-row></div><div>Steering sensitivity</div><div class="stc-row" data-sens></div><div class="stc-row"><span style="flex:1">Auto-drift</span><button type="button" data-autodrift aria-pressed="false">Off</button></div><div class="stc-row"><span style="flex:1">Tilt to steer</span><button type="button" data-tilt aria-pressed="false">Off</button></div><small data-tilt-msg style="opacity:.7"></small>`;
  root.append(steer, drift, brakeEl, gear, panel);
  container.appendChild(root);

  const rotate = document.createElement("div");
  rotate.className = "stc-rotate";
  rotate.dataset.rotatePrompt = "1";
  rotate.innerHTML = `<div class="stc-rotate-icon"></div><div>Rotate your device</div><small>Dogelon Rocket Rally plays in landscape</small>`;
  container.appendChild(rotate);

  // ---------------------------------------------------------------- settings
  let sens: Sens = (["low", "medium", "high"] as const).find((s) => s === lsGet(LS_SENS)) ?? "medium";
  let tiltOn = lsGet(LS_TILT) === "1";
  let ctlStyle: "slide" | "stick" = lsGet(LS_STYLE) === "stick" ? "stick" : "slide";
  root.dataset.style = ctlStyle;
  if (ctlStyle === "stick") hint.textContent = "◀ stick ▶";
  const styleRow = panel.querySelector("[data-style-row]") as HTMLElement;
  const autoBtn = panel.querySelector("[data-autodrift]") as HTMLButtonElement;
  for (const st of ["slide", "stick"] as const) {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.styleOpt = st;
    b.textContent = st === "slide" ? "Slide" : "Stick";
    b.addEventListener("click", () => { ctlStyle = st; root.dataset.style = st; lsSet(LS_STYLE, st); hint.textContent = st === "stick" ? "◀ stick ▶" : "◀ slide to steer ▶"; renderSettings(); });
    styleRow.appendChild(b);
  }
  // Auto-drift on touch defaults ON (Drive Feel review). A saved "off" is kept only if the player set it with the
  // toggle (explicit flag); older saved values had no flag, so they reset to on. ?autoDrift=0|1 still wins.
  {
    let urlForced = false;
    try { urlForced = new URLSearchParams(window.location.search).has("autoDrift"); } catch { /* ignore */ }
    if (!urlForced && isCoarse() && opts.autoDrift) {
      const explicit = lsGet(LS_AUTODRIFT_EXPLICIT) === "1";
      const on = explicit ? lsGet(LS_AUTODRIFT) !== "0" : true;
      if (!explicit) lsSet(LS_AUTODRIFT, "1");
      opts.autoDrift.set(on);
    }
  }
  autoBtn.addEventListener("click", () => {
    const on = !(opts.autoDrift?.get() ?? false);
    opts.autoDrift?.set(on);
    lsSet(LS_AUTODRIFT, on ? "1" : "0");
    lsSet(LS_AUTODRIFT_EXPLICIT, "1");
    renderSettings();
  });
  const sensRow = panel.querySelector("[data-sens]") as HTMLElement;
  const tiltBtn = panel.querySelector("[data-tilt]") as HTMLButtonElement;
  const tiltMsg = panel.querySelector("[data-tilt-msg]") as HTMLElement;
  for (const s of ["low", "medium", "high"] as const) {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.sensOpt = s;
    b.textContent = s[0]!.toUpperCase() + s.slice(1);
    b.addEventListener("click", () => { sens = s; lsSet(LS_SENS, s); renderSettings(); });
    sensRow.appendChild(b);
  }
  const renderSettings = () => {
    for (const b of Array.from(sensRow.children) as HTMLElement[]) b.setAttribute("aria-pressed", String(b.dataset.sensOpt === sens));
    tiltBtn.setAttribute("aria-pressed", String(tiltOn));
    for (const b of Array.from(styleRow.children) as HTMLElement[]) b.setAttribute("aria-pressed", String(b.dataset.styleOpt === ctlStyle));
    const ad = opts.autoDrift?.get() ?? false;
    autoBtn.setAttribute("aria-pressed", String(ad));
    autoBtn.textContent = ad ? "On" : "Off";
    root.style.setProperty("--stick-d", `${SENS_PX[sens] * 2}px`);
    tiltBtn.textContent = tiltOn ? "On" : "Off";
  };
  renderSettings();
  gear.addEventListener("click", () => panel.classList.toggle("is-on"));

  // Tilt: deviceorientation. iOS 13+ needs DeviceOrientationEvent.requestPermission() from a user gesture —
  // it is only called from the toggle's click handler.
  let tiltDeg = 0;
  let haveTilt = false;
  const onOrient = (e: DeviceOrientationEvent) => {
    if (e.beta == null) return;
    haveTilt = true;
    const ang = (screen.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 90) as number;
    // landscape: rolling the phone like a wheel changes beta; sign flips between the two landscape sides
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
  // Saved "on": non-iOS starts listening now; iOS needs a fresh gesture, so the first touch retries the request.
  let tiltNeedsGesture = false;
  if (tiltOn) {
    const DOE = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent;
    if (DOE && typeof DOE.requestPermission === "function") tiltNeedsGesture = true;
    else startTilt();
  }
  const TILT_DEAD = 4;
  const tiltFull = () => ({ low: 26, medium: 20, high: 14 })[sens];

  // ---------------------------------------------------------------- haptics
  const canBuzz = typeof navigator !== "undefined" && typeof navigator.vibrate === "function";
  const buzz = (ms: number | number[]) => { if (!canBuzz || !visible) return; try { navigator.vibrate(ms); } catch { /* silent (iOS has none) */ } };

  // ---------------------------------------------------------------- input state
  const DEAD_PX = 9;
  const FLICK_PX_PER_MS = 0.6;
  const FLICK_LATCH_MS = 140;
  const TAP_MS = 200;
  const TAP_MOVE_PX = 14;
  type SteerTouch = { ox: number; oy: number; x: number; y: number; lastX: number; lastT: number };
  const steerTouches = new Map<number, SteerTouch>();
  let steerOrder: number[] = [];
  const driftTouches = new Set<number>();
  const brakeTouches = new Set<number>();
  let heldAmount: number | null = null; // steer kept after the steer thumb lifts while other fingers stay down
  const taps = new Map<number, { x: number; y: number; t: number; moved: boolean }>();
  let steerAmount = 0;
  let flick = { dir: 0, until: 0 };
  let visible = false;
  let fingers = 0;
  let lastTouch = performance.now();

  const amountOf = (st: SteerTouch) => {
    const full = SENS_PX[sens];
    const dx = st.x - st.ox;
    const m = Math.abs(dx);
    const f = m <= DEAD_PX ? 0 : Math.min(1, (m - DEAD_PX) / (full - DEAD_PX));
    return Math.sign(dx) * Math.pow(f, STEER_CURVE);
  };
  const apply = () => {
    const sid = steerOrder[steerOrder.length - 1];
    const st = sid !== undefined ? steerTouches.get(sid) : undefined;
    const full = SENS_PX[sens];
    if (st) { steerAmount = amountOf(st); heldAmount = null; }
    else if (heldAmount !== null && fingers > 0) steerAmount = heldAmount;
    else if (tiltOn && haveTilt) {
      heldAmount = null;
      const m = Math.abs(tiltDeg);
      steerAmount = m <= TILT_DEAD ? 0 : Math.sign(tiltDeg) * Math.pow(Math.min(1, (m - TILT_DEAD) / (tiltFull() - TILT_DEAD)), STEER_CURVE);
    } else { heldAmount = null; steerAmount = 0; }
    let axis = steerAmount;
    if (flick.dir !== 0 && performance.now() < flick.until) axis = flick.dir;
    // analog axis drives steering; the digital keys only report a full turn (auto-drift's "hold a full turn")
    opts.setSteerAxis?.(visible ? axis : null);
    keys.left = axis <= -0.95;
    keys.right = axis >= 0.95;
    keys.brake = brakeTouches.size > 0;
    keys.accel = visible && fingers > 0 && !keys.brake; // touch-gas; brake overrides
    keys.drift = driftTouches.size > 0;
    drift.classList.toggle("is-on", keys.drift);
    brakeEl.classList.toggle("is-on", keys.brake);
    const z = steer.getBoundingClientRect();
    dot.classList.toggle("is-on", !!st);
    thumb.classList.toggle("is-on", !!st);
    if (st) {
      dot.style.left = `${st.ox - z.left}px`; dot.style.top = `${st.oy - z.top}px`;
      let kx = st.x - st.ox, ky = 0;
      if (ctlStyle === "stick") {
        ky = st.y - st.oy;
        const r = Math.hypot(kx, ky), lim = full;
        if (r > lim) { kx *= lim / r; ky *= lim / r; }
      } else kx = steerAmount * (full - DEAD_PX) * 0.5;
      thumb.style.left = `${st.ox - z.left + kx}px`; thumb.style.top = `${st.oy - z.top + ky}px`;
      thumb.style.opacity = String(0.5 + 0.5 * Math.abs(steerAmount));
    }
  };

  // Document-level (capture) listener: counts fingers for touch-gas and detects right-half item taps.
  const isExcludedTapTarget = (el: Element | null) =>
    !!el?.closest?.('.stc-drift,.stc-steer,.stc-gear,.stc-panel,button,a,input,[role="button"]:not([data-hud])');
  const onDocStart = (e: TouchEvent) => {
    fingers = e.touches.length;
    lastTouch = performance.now();
    if (tiltNeedsGesture) {
      tiltNeedsGesture = false;
      const DOE = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent;
      DOE?.requestPermission?.().then((r) => { if (r === "granted") startTilt(); else { tiltOn = false; lsSet(LS_TILT, "0"); renderSettings(); } }).catch(() => {});
    }
    if (!visible) return;
    for (const t of Array.from(e.changedTouches)) {
      if (t.clientX < window.innerWidth / 2) continue;
      if (isExcludedTapTarget(t.target as Element)) continue;
      taps.set(t.identifier, { x: t.clientX, y: t.clientY, t: e.timeStamp, moved: false }); // event time, not handler time
    }
    apply();
  };
  const onDocMove = (e: TouchEvent) => {
    for (const t of Array.from(e.changedTouches)) {
      const tp = taps.get(t.identifier);
      if (tp && Math.hypot(t.clientX - tp.x, t.clientY - tp.y) > TAP_MOVE_PX) tp.moved = true;
    }
  };
  const onDocEnd = (e: TouchEvent) => {
    fingers = e.touches.length;
    lastTouch = performance.now();
    for (const t of Array.from(e.changedTouches)) {
      const tp = taps.get(t.identifier);
      taps.delete(t.identifier);
      if (!tp || !visible || e.type === "touchcancel") continue;
      if (!tp.moved && e.timeStamp - tp.t < TAP_MS && Math.hypot(t.clientX - tp.x, t.clientY - tp.y) <= TAP_MOVE_PX) opts.onItem();
    }
    apply();
  };
  const docOpts = { capture: true, passive: true } as const;
  document.addEventListener("touchstart", onDocStart, docOpts);
  document.addEventListener("touchmove", onDocMove, docOpts);
  document.addEventListener("touchend", onDocEnd, docOpts);
  document.addEventListener("touchcancel", onDocEnd, docOpts);

  const ctlOf = (t: Touch): string | null => {
    const c = (t.target as HTMLElement | null)?.closest?.("[data-ctl]") as HTMLElement | null;
    return c ? c.dataset.ctl! : null;
  };
  const onStart = (e: TouchEvent) => {
    if (ctlOf(e.changedTouches[0]!) === "settings") return; // let the settings buttons click
    e.preventDefault();
    opts.onFirstInput?.();
    const now = performance.now();
    for (const t of Array.from(e.changedTouches)) {
      const id = ctlOf(t);
      if (id === "steer") {
        // the HUD item frame sits under the (full-height) steer zone: a touch on it uses the item instead
        if (document.elementsFromPoint(t.clientX, t.clientY).some((el) => el.closest?.('[data-hud="item"]'))) { opts.onItem(); continue; }
        steerTouches.set(t.identifier, { ox: t.clientX, oy: t.clientY, x: t.clientX, y: t.clientY, lastX: t.clientX, lastT: now });
        steerOrder.push(t.identifier);
      } else if (id === "drift") driftTouches.add(t.identifier);
      else if (id === "brake") brakeTouches.add(t.identifier);
    }
    apply();
  };
  const onMove = (e: TouchEvent) => {
    const now = performance.now();
    let dirty = false;
    for (const t of Array.from(e.changedTouches)) {
      const st = steerTouches.get(t.identifier);
      if (!st) continue;
      const v = (t.clientX - st.lastX) / Math.max(1, now - st.lastT);
      if (keys.drift && Math.abs(v) >= FLICK_PX_PER_MS && Math.abs(t.clientX - st.ox) > DEAD_PX) flick = { dir: Math.sign(v), until: now + FLICK_LATCH_MS };
      st.x = t.clientX; st.y = t.clientY; st.lastX = t.clientX; st.lastT = now;
      dirty = true;
    }
    if (dirty) { e.preventDefault(); apply(); }
  };
  const onEnd = (e: TouchEvent) => {
    for (const t of Array.from(e.changedTouches)) {
      driftTouches.delete(t.identifier);
      brakeTouches.delete(t.identifier);
      const st = steerTouches.get(t.identifier);
      if (st) {
        steerTouches.delete(t.identifier);
        steerOrder = steerOrder.filter((i) => i !== t.identifier);
        // other fingers still down → keep the last angle; otherwise re-centre (fingers is updated by the doc listener)
        heldAmount = steerOrder.length === 0 && e.touches.length > 0 ? amountOf(st) : null;
      }
    }
    apply();
  };
  // DRIFT release must always end the drift (→ mini-turbo): besides touchend/touchcancel on the root, clear on the
  // button's pointerup/pointercancel/pointerleave and on lost touches (page hidden / blur).
  const releaseDrift = () => { if (driftTouches.size) { driftTouches.clear(); apply(); } };
  drift.addEventListener("pointerup", releaseDrift);
  drift.addEventListener("pointercancel", releaseDrift);
  drift.addEventListener("pointerleave", (e) => { if ((e as PointerEvent).pointerType !== "touch" || (e as PointerEvent).buttons === 0) releaseDrift(); });
  const onVis = () => { if (document.visibilityState !== "visible") { fingers = 0; releaseAll(); } };
  document.addEventListener("visibilitychange", onVis);
  root.addEventListener("touchstart", onStart, { passive: false });
  root.addEventListener("touchmove", onMove, { passive: false });
  root.addEventListener("touchend", onEnd);
  root.addEventListener("touchcancel", onEnd);
  const blockRotate = (e: Event) => e.preventDefault();
  rotate.addEventListener("touchstart", blockRotate, { passive: false });

  // Per frame: re-assert gas (spike3d's countdown/race lock zeroes keys each sim frame), expire the flick latch,
  // apply tilt, and run the idle fade.
  const IDLE_MS = 3000;
  const FADED = 0.22;
  let raf = 0;
  let lastFade = "";
  const tick = () => {
    raf = requestAnimationFrame(tick);
    if (!visible) return;
    const cd = opts.countdownLeft?.();
    root.dataset.countdown = cd == null ? "" : cd.toFixed(2);
    // spike3d's countdown / race lock zeroes keys each sim frame; re-apply everything held (gas, brake, drift, steer)
    // so it is live on the GO frame.
    if (fingers > 0 || steerTouches.size || driftTouches.size || brakeTouches.size) apply();
    if (flick.dir !== 0 && performance.now() >= flick.until) { flick = { dir: 0, until: 0 }; apply(); }
    else if (tiltOn && haveTilt) apply();
    const idle = fingers === 0 && performance.now() - lastTouch > IDLE_MS && !panel.classList.contains("is-on");
    const keep = keys.drift || !!opts.isCountdownFinal?.();
    const f = `${idle ? 1 : 0}${keep ? 1 : 0}`;
    if (f !== lastFade) {
      lastFade = f;
      const low = idle ? String(FADED) : "1";
      gear.style.opacity = low;
      drift.style.opacity = keep ? "1" : low;
      brakeEl.style.opacity = keep ? "1" : low;
      hint.style.opacity = keep ? "1" : low;
      root.dataset.faded = idle ? (keep ? "partial" : "1") : "0";
    }
  };
  raf = requestAnimationFrame(tick);

  const releaseAll = () => { steerTouches.clear(); steerOrder = []; driftTouches.clear(); brakeTouches.clear(); heldAmount = null; taps.clear(); flick = { dir: 0, until: 0 }; apply(); };
  const sync = () => {
    const coarse = isCoarse();
    const portrait = window.innerHeight > window.innerWidth;
    visible = coarse && !portrait;
    if (!visible) fingers = 0;
    root.style.display = visible ? "block" : "none";
    rotate.classList.toggle("is-on", coarse && portrait);
    releaseAll();
  };
  const onBlur = () => { fingers = 0; releaseAll(); };
  window.addEventListener("resize", sync);
  window.addEventListener("orientationchange", sync);
  window.addEventListener("blur", onBlur);
  sync();
  try { (screen.orientation as unknown as { lock?: (o: string) => Promise<void> })?.lock?.("landscape")?.catch?.(() => {}); } catch { /* ignore */ }

  return {
    sync,
    releaseAll,
    buzz,
    steerAmount: () => steerAmount,
    isPortraitBlocked: () => rotate.classList.contains("is-on"),
    dispose() {
      cancelAnimationFrame(raf);
      opts.setSteerAxis?.(null);
      document.removeEventListener("visibilitychange", onVis);
      stopTilt();
      document.removeEventListener("touchstart", onDocStart, docOpts);
      document.removeEventListener("touchmove", onDocMove, docOpts);
      document.removeEventListener("touchend", onDocEnd, docOpts);
      document.removeEventListener("touchcancel", onDocEnd, docOpts);
      window.removeEventListener("resize", sync);
      window.removeEventListener("orientationchange", sync);
      window.removeEventListener("blur", onBlur);
      root.remove(); rotate.remove(); style.remove();
    },
  };
}
