import type { RaceEvent, RaceMode, RaceSnap } from "./spikeRace";
import { SPIKE_ITEMS } from "./spikeItems";
import type { MiniTurboTier } from "./spikeFeelExtras";

/**
 * HUD final pass — Spike race chrome (gold #d08a32 / #f4d48a on dark plates,
 * same language as pass-1 plates + BOOST slam in spike3d.ts).
 *
 * Layout mirrors the Mode-7 race HUD: POS + LAP (top-left), TIME + splits +
 * coins (top-right), SPEED/BOOST (bottom-left, owned by spike3d.ts), ITEM slot
 * (bottom-right, 56×56 frame / 8px pad / ~40px icon — Item Juice sizes).
 * Centre: countdown 3·2·1·GO, LAP n, FINAL LAP, FINISH / TIME UP slams.
 * Visual only: never writes race or drive state.
 */

const GOLD = "#d08a32";
const GOLD_SOFT = "#f4d48a";
const FG = "#fff6e4";
const MUTED = "#9a9388";
const ORANGE = "#ff9a3a";
const PLATE_BG = "linear-gradient(165deg, #1a1c26 0%, #0c0d14 55%, #090a10 100%)";
const PLATE_SHADOW =
  "0 0 0 1px rgba(0,0,0,0.85), 0 6px 18px rgba(0,0,0,0.55), inset 0 1px 0 rgba(244,212,138,0.12)";
const OUTLINE =
  "0 0 3px #000, 3px 3px 0 #000, -3px 3px 0 #000, 3px -3px 0 #000, -3px -3px 0 #000, 0 4px 0 #000, 0 8px 22px rgba(0,0,0,0.65)";
const SMALL_OUTLINE = "0 0 2px #000, 2px 2px 0 #000, -2px 2px 0 #000, 0 3px 10px rgba(0,0,0,0.75)";
const FONT = '"Segoe UI", "Trebuchet MS", system-ui, sans-serif';
const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

type Style = Partial<Record<keyof CSSStyleDeclaration, string>>;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, style: Style = {}, text?: string) => {
  const e = document.createElement(tag);
  Object.assign(e.style, style);
  if (text != null) e.textContent = text;
  return e;
};

const plate = (extra: Style = {}) =>
  el("div", {
    background: PLATE_BG,
    border: `3px solid ${GOLD}`,
    borderRadius: "6px",
    boxShadow: PLATE_SHADOW,
    color: FG,
    fontFamily: FONT,
    pointerEvents: "none",
    boxSizing: "border-box",
    ...extra,
  });

const label = (text: string, extra: Style = {}) =>
  el(
    "p",
    {
      margin: "0",
      fontSize: "0.6rem",
      fontWeight: "800",
      letterSpacing: "0.18em",
      textTransform: "uppercase",
      color: MUTED,
      ...extra,
    },
    text,
  );

export const fmtRaceTime = (t: number) => {
  const s = Math.max(0, t);
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${m}:${r.toFixed(2).padStart(5, "0")}`;
};

export const ordinalSuffix = (n: number) => {
  const v = n % 100;
  if (v >= 11 && v <= 13) return "th";
  return n % 10 === 1 ? "st" : n % 10 === 2 ? "nd" : n % 10 === 3 ? "rd" : "th";
};

const placeColor = (n: number) =>
  n === 1 ? "#ffd54a" : n === 2 ? "#e4ebf5" : n === 3 ? "#f0a060" : FG;

export type SpikeRaceHud = ReturnType<typeof createSpikeRaceHud>;

export function createSpikeRaceHud(
  container: HTMLElement,
  opts: {
    mode: RaceMode;
    themeLabel: string;
    cupLabel?: string;
    coarse: boolean;
    onPauseToggle: () => void;
    onRestart: () => void;
    onQuit: () => void;
    onItem: () => void;
  },
) {
  const mode = opts.mode;
  const inset = (side: "top" | "right" | "bottom" | "left") =>
    side === "top" || side === "bottom"
      ? `max(4.5vh, max(1.15rem, env(safe-area-inset-${side})))`
      : `max(4.5vw, max(1.15rem, env(safe-area-inset-${side})))`;

  const root = el("div", {
    position: "absolute",
    inset: "0",
    zIndex: "3",
    pointerEvents: "none",
    transition: "opacity 0.45s ease",
  });
  root.setAttribute("data-spike-race-hud", mode);

  // ---------------------------------------------------------------- top-left POS / LAP
  const posPlate = plate({
    position: "absolute",
    top: inset("top"),
    left: inset("left"),
    minWidth: "9.5rem",
    padding: "0.45rem 0.9rem 0.55rem",
  });
  posPlate.dataset.hud = "pos";
  const posRow = el("div", { display: "flex", alignItems: "flex-start", gap: "0.1rem", lineHeight: "0.9" });
  const posNum = el("span", {
    fontSize: "3.3rem",
    fontWeight: "900",
    fontStyle: "italic",
    letterSpacing: "-0.02em",
    textShadow: OUTLINE,
    fontVariantNumeric: "tabular-nums",
  });
  posNum.dataset.hud = "posnum";
  posNum.style.setProperty("-webkit-text-stroke", "1.5px #0a0b10");
  const posSuf = el("span", {
    marginTop: "0.25rem",
    fontSize: "1.35rem",
    fontWeight: "900",
    fontStyle: "italic",
    textShadow: SMALL_OUTLINE,
  });
  const posOf = el("span", {
    marginLeft: "0.35rem",
    alignSelf: "flex-end",
    marginBottom: "0.3rem",
    fontSize: "1.05rem",
    fontWeight: "800",
    color: MUTED,
    textShadow: "0 1px 0 #000",
  });
  const ttTitle = el(
    "p",
    {
      margin: "0.1rem 0 0",
      fontSize: "1.45rem",
      fontWeight: "900",
      fontStyle: "italic",
      letterSpacing: "0.04em",
      textTransform: "uppercase",
      lineHeight: "1",
      textShadow: SMALL_OUTLINE,
    },
    mode === "coins" ? "Coin Hunt" : "Time Trial",
  );
  ttTitle.dataset.hud = "tt";
  const divider = el("div", {
    height: "2px",
    margin: "0.45rem 0 0.4rem",
    background: `linear-gradient(90deg, ${GOLD}, rgba(208,138,50,0.15))`,
  });
  const lapRow = el("div", { display: "flex", alignItems: "baseline", gap: "0.45rem" });
  const lapLabel = label("Lap", { color: GOLD_SOFT, fontSize: "0.68rem" });
  const lapNum = el("span", {
    fontFamily: MONO,
    fontSize: "1.3rem",
    fontWeight: "900",
    color: FG,
    textShadow: "0 1px 0 #000, 1px 1px 0 #000",
  });
  lapRow.append(lapLabel, lapNum);
  const targetWrap = el("div", {});
  const targetHead = el("div", { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: "0.6rem" });
  const targetLabel = label("Target", { color: GOLD_SOFT, fontSize: "0.68rem" });
  const targetNum = el("span", {
    fontFamily: MONO,
    fontSize: "1.1rem",
    fontWeight: "900",
    textShadow: "0 1px 0 #000",
  });
  targetHead.append(targetLabel, targetNum);
  const targetBar = el("div", {
    marginTop: "0.3rem",
    height: "0.55rem",
    overflow: "hidden",
    borderRadius: "3px",
    background: "#07080d",
    border: "2px solid rgba(242,238,230,0.22)",
  });
  const targetFill = el("div", {
    height: "100%",
    width: "0%",
    background: `linear-gradient(90deg, #a86820, ${GOLD_SOFT} 60%, #fff6d0)`,
    transition: "width 0.2s ease",
  });
  targetBar.append(targetFill);
  targetWrap.append(targetHead, targetBar);
  const trackLine = label(
    `${opts.themeLabel}${opts.cupLabel ? ` · ${opts.cupLabel}` : ""}`,
    { marginTop: "0.4rem", fontSize: "0.56rem", color: MUTED, letterSpacing: "0.16em" },
  );
  if (mode === "gp" || mode === "coins") {
    posRow.append(posNum, posSuf, posOf);
  }
  if (mode === "gp") {
    posPlate.append(posRow, divider, lapRow, trackLine);
  } else if (mode === "coins") {
    posPlate.append(posRow, divider, targetWrap, trackLine);
  } else {
    posPlate.append(label("Mode", { color: MUTED }), ttTitle, divider, lapRow, trackLine);
  }

  // ---------------------------------------------------------------- top-right TIME / splits / coins
  const topRight = el("div", {
    position: "absolute",
    top: inset("top"),
    right: inset("right"),
    display: "flex",
    alignItems: "flex-start",
    gap: "0.5rem",
  });
  topRight.dataset.hud = "tr";
  const timePlate = plate({ minWidth: "10.5rem", padding: "0.5rem 0.8rem 0.55rem", textAlign: "right" });
  timePlate.dataset.hud = "time";
  const timeLabel = label(mode === "coins" ? "Time left" : "Time");
  const timeNum = el("p", {
    margin: "0.15rem 0 0",
    fontFamily: MONO,
    fontSize: "1.75rem",
    fontWeight: "900",
    fontVariantNumeric: "tabular-nums",
    lineHeight: "1",
    color: FG,
    textShadow: "0 1px 0 #000, 2px 2px 0 #000",
  });
  timeNum.dataset.hud = "timenum";
  const splitsBox = el("div", { marginTop: "0.35rem", display: "flex", flexDirection: "column", gap: "0.12rem" });
  splitsBox.dataset.hud = "splits";
  const coinRow = el("div", {
    marginTop: "0.4rem",
    paddingTop: "0.35rem",
    borderTop: "1px solid rgba(244,212,138,0.2)",
    display: "flex",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: "0.4rem",
  });
  const coinImg = el("img", { width: "18px", height: "18px", objectFit: "contain", filter: "drop-shadow(0 1px 0 #000)" });
  coinImg.src = "/sprites/coin.png";
  coinImg.alt = "";
  const coinNum = el("span", {
    fontFamily: MONO,
    fontSize: "1.15rem",
    fontWeight: "900",
    color: GOLD_SOFT,
    textShadow: "0 1px 0 #000, 1px 1px 0 #000",
    fontVariantNumeric: "tabular-nums",
  });
  coinRow.append(coinImg, coinNum);
  timePlate.append(timeLabel, timeNum);
  if (mode !== "coins") timePlate.append(splitsBox);
  if (mode !== "trial") timePlate.append(coinRow);

  const pauseBtn = el(
    "button",
    {
      pointerEvents: "auto",
      padding: "0.5rem 0.7rem",
      borderRadius: "6px",
      border: `3px solid ${GOLD}`,
      background: PLATE_BG,
      color: FG,
      fontFamily: FONT,
      fontSize: "11px",
      fontWeight: "800",
      letterSpacing: "0.12em",
      textTransform: "uppercase",
      boxShadow: PLATE_SHADOW,
      cursor: "pointer",
    },
    "❚❚",
  );
  pauseBtn.type = "button";
  pauseBtn.title = "Pause (Esc)";
  pauseBtn.setAttribute("aria-label", "Pause");
  pauseBtn.addEventListener("click", opts.onPauseToggle);
  topRight.append(timePlate, pauseBtn);

  // ---------------------------------------------------------------- bottom-right ITEM slot
  const itemWrap = el("div", {
    position: "absolute",
    // [mobile-thumb r3c] touch: item display moves top-left, right of POS·LAP, so it clears the DRIFT button;
    // the frame stays tappable (and right-half taps also fire items, spikeTouchControls.ts).
    ...(opts.coarse
      ? { left: `calc(${inset("left")} + 10.6rem)`, top: inset("top") }
      : { right: inset("right"), bottom: inset("bottom") }),
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "0.3rem",
    pointerEvents: opts.coarse ? "auto" : "none", // touch: HUD item frame stays tappable
  });
  itemWrap.dataset.hud = "item";
  const itemLabel = label("Item", { color: GOLD_SOFT, fontSize: "0.62rem", textShadow: "0 1px 0 #000" });
  const itemFrame = el("button", {
    position: "relative",
    width: "56px",
    height: "56px",
    padding: "8px",
    boxSizing: "border-box",
    borderRadius: "8px",
    border: `3px solid ${GOLD}`,
    background: "radial-gradient(circle at 50% 38%, #262a3a 0%, #0c0d14 70%)",
    boxShadow: `${PLATE_SHADOW}, inset 0 0 0 2px rgba(0,0,0,0.6)`,
    display: "grid",
    placeItems: "center",
    cursor: opts.coarse ? "pointer" : "default",
    pointerEvents: opts.coarse ? "auto" : "none",
  });
  itemFrame.type = "button";
  itemFrame.setAttribute("aria-label", "Use item");
  const itemFace = el("div", {
    width: "40px",
    height: "40px",
    display: "grid",
    placeItems: "center",
    color: MUTED,
    fontFamily: FONT,
    fontSize: "1.1rem",
    fontWeight: "800",
  });
  const itemCount = el("span", {
    position: "absolute",
    right: "-9px",
    bottom: "-9px",
    minWidth: "1.35rem",
    padding: "0.05rem 0.3rem",
    borderRadius: "999px",
    border: `2px solid ${GOLD}`,
    background: "#0c0d14",
    color: FG,
    fontFamily: MONO,
    fontSize: "0.72rem",
    fontWeight: "900",
    textAlign: "center",
    textShadow: "0 1px 0 #000",
    display: "none",
  });
  const itemKey = el(
    "span",
    {
      position: "absolute",
      left: "-8px",
      top: "-8px",
      padding: "0 0.3rem",
      borderRadius: "4px",
      background: GOLD,
      color: "#140e08",
      fontFamily: FONT,
      fontSize: "0.6rem",
      fontWeight: "900",
      lineHeight: "1.2rem",
      display: opts.coarse ? "none" : "block",
    },
    "E",
  );
  itemFrame.append(itemFace, itemCount, itemKey);
  itemWrap.append(itemLabel, itemFrame);
  const onItemPress = (e: Event) => {
    e.preventDefault();
    opts.onItem();
  };
  itemFrame.addEventListener("pointerdown", onItemPress);
  // Item Juice r3 I2: sprite icon (public/sprites/items-spike/<id>.png), never emoji text.
  const iconFace = (id: keyof typeof SPIKE_ITEMS) =>
    `<img src="${SPIKE_ITEMS[id].icon}" alt="" draggable="false" data-item-icon="${id}" width="40" height="40" style="display:block;width:2.5rem;height:2.5rem;object-fit:contain;pointer-events:none;filter:drop-shadow(0 2px 0 #000)">`;
  const emptyFace = `<span style="font-size:1.25rem;color:${MUTED};text-shadow:0 1px 0 #000">—</span>`;

  // ---------------------------------------------------------------- controls whisper
  const whisper = el(
    "p",
    {
      position: "absolute",
      left: "50%",
      bottom: inset("bottom"),
      transform: "translateX(-50%)",
      margin: "0",
      whiteSpace: "nowrap",
      fontFamily: FONT,
      fontSize: "0.58rem",
      fontWeight: "700",
      letterSpacing: "0.14em",
      textTransform: "uppercase",
      color: "rgba(244,236,220,0.78)",
      textShadow: "0 1px 0 #000, 0 1px 8px rgba(0,0,0,0.85)",
      transition: "opacity 0.6s ease",
      display: opts.coarse ? "none" : "block",
    },
    "W accel · A/D steer · Shift drift · Space boost · E item · Esc pause",
  );
  whisper.dataset.hud = "whisper";

  // ---------------------------------------------------------------- centre slam popup
  const popup = el("div", {
    position: "absolute",
    left: "50%",
    top: "26%",
    transform: "translate(-50%, -50%)",
    zIndex: "5",
    pointerEvents: "none",
    textAlign: "center",
    whiteSpace: "nowrap",
    fontFamily: FONT,
    opacity: "0",
  });
  const popMain = el("div", {
    fontSize: "clamp(2.4rem, min(10vw, 11vh), 6.4rem)",
    fontWeight: "900",
    fontStyle: "italic",
    letterSpacing: "0.06em",
    textTransform: "uppercase",
    lineHeight: "1",
    textShadow: OUTLINE,
  });
  popMain.style.setProperty("-webkit-text-stroke", "3px #0a0b10");
  (popMain.style as CSSStyleDeclaration & { paintOrder?: string }).paintOrder = "stroke fill";
  const popSub = el("div", {
    marginTop: "0.55rem",
    fontFamily: MONO,
    fontSize: "clamp(1rem, 2.4vw, 1.45rem)",
    fontWeight: "900",
    color: FG,
    textShadow: SMALL_OUTLINE,
  });
  popup.dataset.spikePopup = "";
  popup.append(popMain, popSub);
  let popAnim: Animation | null = null;

  const slam = (text: string, color: string, o: { sub?: string; hold?: number; scale?: number; glow?: string } = {}) => {
    popMain.textContent = text;
    popMain.style.color = color;
    popMain.style.fontSize = `calc(clamp(2.4rem, min(10vw, 11vh), 6.4rem) * ${o.scale ?? 1})`;
    // [arcade-hud r2] fit long slams ("FINAL LAP", "FINISH!") between the POS and TIME plates:
    // centred text may use at most 2 × the distance from screen centre to the nearer plate edge.
    {
      const cx = window.innerWidth / 2;
      const pr = posPlate.getBoundingClientRect();
      const tr = topRight.getBoundingClientRect();
      const room = 2 * Math.min(pr.width ? cx - pr.right : cx, tr.width ? tr.left - cx : cx) - 24;
      const w = popMain.offsetWidth;
      if (room > 0 && w > room) popMain.style.fontSize = `calc(clamp(2.4rem, min(10vw, 11vh), 6.4rem) * ${((o.scale ?? 1) * room) / w})`;
    }
    popMain.style.textShadow = o.glow ? `${OUTLINE}, 0 0 38px ${o.glow}` : OUTLINE;
    popSub.textContent = o.sub ?? "";
    popSub.style.display = o.sub ? "block" : "none";
    popAnim?.cancel();
    const hold = o.hold ?? 900;
    const total = hold + 420;
    const base = "translate(-50%, -50%)";
    popAnim = popup.animate(
      [
        { opacity: 0, transform: `${base} scale(2.3)` },
        { opacity: 1, transform: `${base} scale(0.9)`, offset: 150 / total },
        { opacity: 1, transform: `${base} scale(1.06)`, offset: 230 / total },
        { opacity: 1, transform: `${base} scale(1)`, offset: 300 / total },
        { opacity: 1, transform: `${base} scale(1)`, offset: (300 + hold - 120) / total },
        { opacity: 0, transform: `${base} scale(1.18)` },
      ],
      { duration: total, easing: "ease-out", fill: "forwards" },
    );
    // While a race slam is up, Item Juice's centre toast (27%) steps down below the MT line
    // so "FINISH!" and an item name never print on top of each other.
    container.setAttribute("data-spike-slam", "");
    const mine = popAnim;
    mine.onfinish = () => {
      if (popAnim === mine) container.removeAttribute("data-spike-slam");
    };
  };

  // ---------------------------------------------------------------- mini-turbo popup
  // Display-only (Drive Feel onMiniTurbo). Sits where the pass-1 BOOST badge slams (42%),
  // below the main popup (30%), so a LAP slam and an MT burst never stack on each other.
  const MT_STYLE: Record<MiniTurboTier, { text: string; color: string; glow: string }> = {
    blue: { text: "MINI TURBO", color: "#6fe9ff", glow: "rgba(77,200,255,0.85)" },
    orange: { text: "SUPER MINI TURBO", color: "#ffa23e", glow: "rgba(255,140,40,0.9)" },
    pink: { text: "ULTRA MINI TURBO", color: "#ff78e6", glow: "rgba(179,107,255,0.95)" },
  };
  const mt = el("div", {
    position: "absolute",
    left: "50%",
    top: "44%",
    transform: "translate(-50%, -50%)",
    zIndex: "4",
    pointerEvents: "none",
    whiteSpace: "nowrap",
    fontFamily: FONT,
    fontSize: "clamp(1.3rem, min(5.2vw, 6vh), 2.9rem)",
    fontWeight: "900",
    fontStyle: "italic",
    letterSpacing: "0.07em",
    textTransform: "uppercase",
    opacity: "0",
  });
  mt.style.setProperty("-webkit-text-stroke", "2px #0a0b10");
  (mt.style as CSSStyleDeclaration & { paintOrder?: string }).paintOrder = "stroke fill";
  mt.dataset.spikeMt = "";
  let mtAnim: Animation | null = null;
  const miniTurbo = (tier: MiniTurboTier) => {
    const st = MT_STYLE[tier] ?? MT_STYLE.blue;
    mt.textContent = st.text;
    mt.style.color = st.color;
    mt.style.textShadow = `${SMALL_OUTLINE}, 0 0 26px ${st.glow}`;
    mtAnim?.cancel();
    const base = "translate(-50%, -50%)";
    mtAnim = mt.animate(
      [
        { opacity: 0, transform: `${base} scale(1.9)` },
        { opacity: 1, transform: `${base} scale(0.92)`, offset: 0.14 },
        { opacity: 1, transform: `${base} scale(1)`, offset: 0.24 },
        { opacity: 1, transform: `${base} scale(1)`, offset: 0.78 },
        { opacity: 0, transform: `${base} scale(1.12) translateY(-10%)` },
      ],
      { duration: 900, easing: "ease-out", fill: "forwards" },
    );
  };

  // ---------------------------------------------------------------- [arcade-hud r3] H3 WRONG WAY banner
  // Display-only: D6 (Drive Feel) owns the wrong-way detection + its 1 s delay and calls
  // setWrongWay(on). Top-centre between the POS and TIME plates, clear of the 26% slam and 44% MT line.
  const wrong = plate({
    position: "absolute",
    left: "50%",
    top: inset("top"),
    transform: "translateX(-50%)",
    zIndex: "6",
    display: "flex",
    alignItems: "center",
    gap: "0.7rem",
    padding: "0.4rem 1.05rem 0.45rem 0.8rem",
    border: `3px solid ${GOLD_SOFT}`,
    background: "linear-gradient(165deg, #2a1410 0%, #120a0c 55%, #0a0709 100%)",
    boxShadow: `${PLATE_SHADOW}, 0 0 26px rgba(255,90,40,0.55)`,
    whiteSpace: "nowrap",
    opacity: "0",
    visibility: "hidden",
  });
  wrong.dataset.spikeWrongWay = "";
  wrong.setAttribute("role", "status");
  const wrongIcon = el("span", {
    display: "grid",
    placeItems: "center",
    width: "clamp(1.7rem, 3.4vw, 2.5rem)",
    height: "clamp(1.7rem, 3.4vw, 2.5rem)",
    borderRadius: "50%",
    background: `linear-gradient(180deg, ${GOLD_SOFT}, ${GOLD})`,
    color: "#140e08",
    fontSize: "clamp(1.1rem, 2.3vw, 1.6rem)",
    fontWeight: "900",
    lineHeight: "1",
    boxShadow: "0 0 0 2px #0a0b10, 0 2px 0 #000",
  }, "↺");
  const wrongText = el("span", {
    fontSize: "clamp(1.25rem, 3.4vw, 2.3rem)",
    fontWeight: "900",
    fontStyle: "italic",
    letterSpacing: "0.08em",
    textTransform: "uppercase",
    lineHeight: "1",
    color: "#ff6a3a",
    textShadow: `${SMALL_OUTLINE}, 0 0 18px rgba(255,100,50,0.75)`,
  }, "Wrong way");
  wrongText.style.setProperty("-webkit-text-stroke", "1.5px #0a0b10");
  (wrongText.style as CSSStyleDeclaration & { paintOrder?: string }).paintOrder = "stroke fill";
  wrong.append(wrongIcon, wrongText);
  let wrongOn = false;
  let wrongPulse: Animation | null = null;
  // Top-centre when it fits between the POS and TIME plates; otherwise (phones, ~800 px windows)
  // it drops just below the lower of the two so it never sits on a plate.
  const placeWrong = () => {
    wrong.style.top = inset("top");
    const r = wrong.getBoundingClientRect();
    const pr = posPlate.getBoundingClientRect();
    const tr = topRight.getBoundingClientRect();
    const hits = (b: DOMRect) => b.width > 0 && !(r.right <= b.left || b.right <= r.left || r.bottom <= b.top || b.bottom <= r.top);
    // [arcade-hud r4] begin — also clear the top-left ITEM slot and the mobile speed line
    const ir = itemWrap.getBoundingClientRect();
    const ms = mSpeed.getBoundingClientRect();
    const gear = document.querySelector<HTMLElement>('[data-touch-controls] [data-ctl="settings"]')?.getBoundingClientRect(); // Mobile Controls gear (read only)
    if (hits(pr) || hits(tr) || hits(ir) || hits(ms) || (gear && hits(gear))) wrong.style.top = `${Math.round(Math.max(pr.bottom, tr.bottom, ir.bottom, ms.bottom) + (ms.width > 0 ? 6 : 10))}px`;
    // [arcade-hud r4] end
  };
  const onWrongResize = () => {
    if (wrongOn) placeWrong();
  };
  window.addEventListener("resize", onWrongResize);
  const setWrongWay = (on: boolean) => {
    on = !!on;
    if (on === wrongOn) return;
    wrongOn = on;
    wrongPulse?.cancel();
    wrongPulse = null;
    if (on) {
      placeWrong();
      wrong.style.visibility = "visible";
      wrong.style.opacity = "1";
      const base = "translateX(-50%)";
      wrong.animate(
        // scale pop only (no opacity keyframe): the banner is readable from the first frame even if a frame drops
        [{ transform: `${base} scale(1.35)` }, { transform: `${base} scale(0.96)`, offset: 0.65 }, { transform: `${base} scale(1)` }],
        { duration: 220, easing: "ease-out" },
      );
      // MK-style blink, text only (plate stays put so it never jitters against the corner plates).
      wrongPulse = wrongText.animate([{ opacity: 1 }, { opacity: 1, offset: 0.55 }, { opacity: 0.25 }], {
        duration: 620,
        iterations: Infinity,
        direction: "alternate",
        delay: 220,
      });
    } else {
      wrong.style.opacity = "0";
      wrong.style.visibility = "hidden";
    }
  };

  // ---------------------------------------------------------------- [arcade-hud r3] Addendum G off-road depth
  // Display-only: surfaceAt zone (road / shoulder / medium / deep). A dusty edge vignette that
  // deepens with depth (under every plate) + a small chip low-centre, clear of the corner plates,
  // the WRONG WAY banner (top), slams (26%) and the MT / boost line (44%). Hidden on road.
  type SurfaceZone = "road" | "shoulder" | "medium" | "deep";
  const SURF: Record<Exclude<SurfaceZone, "road">, { text: string; color: string; vig: number; dots: number }> = {
    // [arcade-hud r3] 3x: shoulder 0.38→0.42, medium 0.62→0.68 (proportional nudge); deep uses its own
    // warmer, more saturated gradient at full opacity + a slow pulse (centre stays clear: 0 until 50%).
    shoulder: { text: "Shoulder", color: GOLD_SOFT, vig: 0.42, dots: 1 },
    medium: { text: "Off-road", color: ORANGE, vig: 0.68, dots: 2 },
    deep: { text: "Deep", color: "#ff6a3a", vig: 1, dots: 3 },
  };
  const vignette = el("div", {
    position: "absolute",
    inset: "0",
    pointerEvents: "none",
    background:
      "radial-gradient(ellipse 78% 70% at 50% 50%, rgba(0,0,0,0) 55%, rgba(120,72,24,0.55) 82%, rgba(46,26,8,0.92) 100%)",
    opacity: "0",
    transition: "opacity 0.25s ease",
    zIndex: "1", // [arcade-hud r3] 3x: own layer under spike3d's plates (z 2) and this HUD (z 3)
  });
  vignette.dataset.spikeOffroadVignette = "";
  const VIG_BASE = vignette.style.background;
  const VIG_DEEP =
    "radial-gradient(ellipse 60% 56% at 50% 50%, rgba(0,0,0,0) 52%, rgba(196,92,18,0.42) 74%, rgba(150,52,6,0.78) 90%, rgba(70,22,0,0.95) 100%)"; // tighter ellipse so the band reaches the edge midpoints, not just the corners
  let vigPulse: Animation | null = null;
  const surfChip = plate({
    position: "absolute",
    left: "50%",
    bottom: opts.coarse ? "calc(max(4.2rem, calc(env(safe-area-inset-bottom) + 3.4rem)) + 4.6rem)" : `calc(${inset("bottom")} + 2rem)`,
    transform: "translateX(-50%)",
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
    padding: "0.22rem 0.75rem 0.26rem 0.6rem",
    borderWidth: "2px",
    whiteSpace: "nowrap",
    opacity: "0",
    visibility: "hidden",
    transition: "opacity 0.2s ease, border-color 0.2s ease",
  });
  surfChip.dataset.spikeOffroad = "road";
  const surfDots = el("span", { display: "flex", gap: "3px" });
  const dotEls = [0, 1, 2].map(() => {
    const d = el("span", { width: "0.42rem", height: "0.42rem", borderRadius: "1px", transform: "rotate(45deg)", background: "rgba(244,212,138,0.18)", boxShadow: "0 0 0 1px #0a0b10" });
    surfDots.append(d);
    return d;
  });
  const surfText = el("span", {
    fontSize: "0.72rem",
    fontWeight: "900",
    fontStyle: "italic",
    letterSpacing: "0.16em",
    textTransform: "uppercase",
    textShadow: "0 1px 0 #000",
  });
  surfChip.append(surfDots, surfText);
  let surfNow: SurfaceZone = "road";
  const setSurface = (zone: string) => {
    const z: SurfaceZone = zone === "shoulder" || zone === "medium" || zone === "deep" ? zone : "road";
    if (z === surfNow) return;
    surfNow = z;
    surfChip.dataset.spikeOffroad = z;
    vigPulse?.cancel();
    vigPulse = null;
    vignette.style.background = z === "deep" ? VIG_DEEP : VIG_BASE;
    if (z === "road") {
      vignette.style.opacity = "0";
      surfChip.style.opacity = "0";
      surfChip.style.visibility = "hidden";
      return;
    }
    const st = SURF[z];
    vignette.style.opacity = String(st.vig);
    if (z === "deep") vigPulse = vignette.animate([{ opacity: 1 }, { opacity: 0.78 }], { duration: 1400, iterations: Infinity, direction: "alternate", easing: "ease-in-out", delay: 250 });
    surfText.textContent = st.text;
    surfText.style.color = st.color;
    surfChip.style.borderColor = st.color;
    dotEls.forEach((d, i) => (d.style.background = i < st.dots ? st.color : "rgba(244,212,138,0.18)"));
    surfChip.style.visibility = "visible";
    surfChip.style.opacity = "1";
  };

  // ---------------------------------------------------------------- pause overlay
  const pause = el("div", {
    position: "absolute",
    inset: "0",
    zIndex: "8",
    display: "none",
    placeItems: "center",
    background: "radial-gradient(ellipse at center, rgba(8,9,16,0.55), rgba(4,5,10,0.82))",
    pointerEvents: "auto",
  });
  const pausePlate = plate({
    width: "min(20rem, 86vw)",
    padding: "1.3rem 1.3rem 1.1rem",
    textAlign: "center",
    pointerEvents: "auto",
  });
  const pauseTitle = el(
    "p",
    {
      margin: "0 0 0.2rem",
      fontSize: "2.4rem",
      fontWeight: "900",
      fontStyle: "italic",
      letterSpacing: "0.08em",
      color: GOLD_SOFT,
      textShadow: OUTLINE,
    },
    "PAUSED",
  );
  pauseTitle.style.setProperty("-webkit-text-stroke", "1.5px #0a0b10");
  const pauseSub = label(`${opts.themeLabel}${opts.cupLabel ? ` · ${opts.cupLabel}` : ""}`, {
    marginBottom: "1rem",
    color: MUTED,
  });
  const mkBtn = (text: string, primary: boolean, fn: () => void) => {
    const b = el(
      "button",
      {
        display: "block",
        width: "100%",
        marginTop: "0.5rem",
        padding: "0.7rem 1rem",
        borderRadius: "6px",
        border: `3px solid ${primary ? GOLD_SOFT : GOLD}`,
        background: primary ? `linear-gradient(180deg, #f4d48a, #d08a32)` : PLATE_BG,
        color: primary ? "#140e08" : FG,
        fontFamily: FONT,
        fontSize: "0.9rem",
        fontWeight: "900",
        letterSpacing: "0.12em",
        textTransform: "uppercase",
        cursor: "pointer",
        boxShadow: "0 4px 12px rgba(0,0,0,0.45)",
      },
      text,
    );
    b.type = "button";
    b.addEventListener("click", fn);
    return b;
  };
  pausePlate.append(
    pauseTitle,
    pauseSub,
    mkBtn("Resume", true, opts.onPauseToggle),
    mkBtn("Restart", false, opts.onRestart),
    mkBtn("Quit to menu", false, opts.onQuit),
    label("Esc to resume", { marginTop: "0.85rem", color: MUTED }),
  );
  pause.append(pausePlate);

  root.append(posPlate, topRight, itemWrap, whisper, popup, mt, wrong, surfChip); // [arcade-hud r3] + wrong, + off-road chip (vignette is its own z-1 layer)
  // Final chrome supersedes the other lanes' TEMP HUD bits (their state is still read):
  // Item Juice temp slot, Track Mesh lap plate / callout / results strip.
  container.setAttribute("data-spike-hud-final", mode);
  const hideTemp = document.createElement("style");
  hideTemp.textContent =
    '[data-spike-hud-final] [data-item-juice="temp-item-slot"],' +
    "[data-spike-hud-final] [data-spike-lap]," +
    "[data-spike-hud-final] [data-spike-callout]," +
    "[data-spike-hud-final] [data-spike-results]{display:none!important}" +
    // Compact layout: POS/LAP (TL), TIME·coins (TR), ITEM (BR) keep clear of each other on
    // phones / small windows. Corners are fixed, so only plate widths + type sizes shrink.
    "@media (max-width: 640px){" +
    "[data-spike-race-hud] [data-hud=pos]{min-width:6.6rem!important;padding:0.35rem 0.6rem 0.45rem!important}" +
    "[data-spike-race-hud] [data-hud=posnum]{font-size:2.3rem!important}" +
    "[data-spike-race-hud] [data-hud=tt]{font-size:1.05rem!important}" +
    "[data-spike-race-hud] [data-hud=time]{min-width:6.8rem!important;padding:0.4rem 0.6rem 0.45rem!important}" +
    "[data-spike-race-hud] [data-hud=timenum]{font-size:1.25rem!important}" +
    "[data-spike-race-hud] [data-hud=splits]{display:none!important}" +
    "[data-spike-race-hud] [data-hud=tr]{gap:0.35rem!important}" +
    "}" +
    "@media (max-width: 980px){[data-spike-race-hud] [data-hud=whisper]{display:none!important}}" +
    // [arcade-hud r2] Item Juice toast via its data hook (they own transform/opacity every frame,
    // so only top/left/margin are touched here).
    '[data-spike-slam] [data-item-juice="toast"]{top:56%!important}' +
    "@media (max-height: 460px){[data-spike-race-hud] [data-hud=splits]{display:none!important}}";
  container.append(vignette, hideTemp, root, pause); // [arcade-hud r3] 3x: vignette outside root so it sits under every plate

  // [arcade-hud r4] begin — mobile landscape (coarse pointer + landscape + ≤500 px tall): SPEED·BOOST
  // leaves the bottom centre and becomes ONE compact line + slim bar top-right, directly under TIME.
  // Display only: it mirrors spike3d.ts's own SPEED/BOOST plate (same values, same labels) and hides that
  // plate only while this layout is active. Desktop / portrait are untouched.
  const mqMobLand = typeof matchMedia === "function" ? matchMedia("(orientation: landscape) and (max-height: 500px)") : null;
  const isMobLand = () => opts.coarse && !!mqMobLand?.matches;
  const mSpeed = plate({
    position: "absolute",
    top: "0",
    right: "0",
    display: "none",
    padding: "0.26rem 0.6rem 0.34rem",
    borderWidth: "2px",
    textAlign: "right",
  });
  mSpeed.dataset.hud = "mspeed";
  const mLine = el("p", { margin: "0", whiteSpace: "nowrap", lineHeight: "1.1", textShadow: "0 1px 0 #000" });
  const mNum = el("span", { fontFamily: MONO, fontSize: "0.95rem", fontWeight: "900", fontVariantNumeric: "tabular-nums", color: GOLD_SOFT });
  const mUnit = el("span", { fontFamily: FONT, fontSize: "0.58rem", fontWeight: "800", letterSpacing: "0.12em", color: MUTED }, " KM/H");
  const mSep = el("span", { fontSize: "0.7rem", fontWeight: "900", color: GOLD }, " · ");
  const mState = el("span", { fontFamily: FONT, fontSize: "0.62rem", fontWeight: "900", letterSpacing: "0.14em", textTransform: "uppercase", color: GOLD_SOFT });
  mLine.append(mNum, mUnit, mSep, mState);
  const mBar = el("div", { marginTop: "0.22rem", height: "0.3rem", borderRadius: "2px", overflow: "hidden", background: "#07080d", border: "1px solid rgba(208,138,50,0.55)" });
  const mFill = el("div", { height: "100%", width: "100%", background: "linear-gradient(90deg, #c87820, #ffb040)" });
  mBar.append(mFill);
  mSpeed.append(mLine, mBar);
  root.append(mSpeed);
  type SpeedSrc = { plate: HTMLElement; num: HTMLElement; label: HTMLElement; fill: HTMLElement };
  let speedSrc: SpeedSrc | null = null;
  const findSpeedSrc = (): SpeedSrc | null => {
    for (const lab of Array.from(container.querySelectorAll("p"))) {
      if (root.contains(lab) || lab.textContent !== "Speed") continue;
      const num = lab.nextElementSibling as HTMLElement | null;
      const state = num?.nextElementSibling as HTMLElement | null;
      const fill = state?.nextElementSibling?.firstElementChild as HTMLElement | null;
      if (lab.parentElement && num && state && fill) return { plate: lab.parentElement, num, label: state, fill };
    }
    return null;
  };
  let mobLand = false;
  let mobTick = 0;
  const layoutMobLand = () => {
    mobLand = isMobLand();
    speedSrc ??= findSpeedSrc();
    if (speedSrc) speedSrc.plate.style.visibility = mobLand ? "hidden" : "";
    root.toggleAttribute("data-mobile-land", mobLand);
    mSpeed.style.display = mobLand ? "block" : "none";
    if (!mobLand) {
      Object.assign(surfChip.style, { left: "50%", right: "", top: "", transform: "translateX(-50%)", bottom: opts.coarse ? "calc(max(4.2rem, calc(env(safe-area-inset-bottom) + 3.4rem)) + 4.6rem)" : `calc(${inset("bottom")} + 2rem)` });
      return;
    }
    const cr = root.getBoundingClientRect();
    const tp = timePlate.getBoundingClientRect();
    mSpeed.style.right = `${Math.round(cr.right - tp.right)}px`;
    mSpeed.style.top = `${Math.round(tp.bottom - cr.top + 6)}px`;
    mSpeed.style.minWidth = `${Math.round(tp.width)}px`;
    const ms = mSpeed.getBoundingClientRect();
    // off-road chip: top-left, just under the ITEM slot (clear of the bottom centre, of the Mobile Controls
    // BRAKE/DRIFT buttons on the right, and of WRONG WAY, which drops below POS·LAP on phones)
    const ir = itemWrap.getBoundingClientRect();
    Object.assign(surfChip.style, { left: `${Math.round(ir.left - cr.left)}px`, right: "auto", top: `${Math.round(ir.bottom - cr.top + 6)}px`, bottom: "auto", transform: "none" });
  };
  const mirrorSpeed = () => {
    if (!mobLand || !speedSrc) return;
    const n = speedSrc.num.textContent ?? "";
    if (mNum.textContent !== n) mNum.textContent = n;
    const l = speedSrc.label.textContent ?? "";
    if (mState.textContent !== l) mState.textContent = l;
    mState.style.color = speedSrc.label.style.color || GOLD_SOFT;
    const f = speedSrc.fill.style;
    mFill.style.width = f.width;
    mFill.style.opacity = f.opacity;
    mFill.style.background = f.background;
  };
  const onMobLandChange = () => layoutMobLand();
  window.addEventListener("resize", onMobLandChange);
  mqMobLand?.addEventListener?.("change", onMobLandChange);
  hideTemp.textContent +=
    // Item Juice toast: up out of the bottom-centre band on phones in landscape (top only, they own transform)
    '@media (orientation: landscape) and (max-height: 500px) and (pointer: coarse){[data-spike-slam] [data-item-juice="toast"]{top:34%!important}}' +
    // compact WRONG WAY on phones so it fits between the top plates and the bottom-centre band
    "[data-mobile-land] [data-spike-wrong-way]{padding:0.22rem 0.75rem 0.26rem 0.55rem!important;gap:0.45rem!important}" +
    "[data-mobile-land] [data-spike-wrong-way]>span:first-child{width:1.45rem!important;height:1.45rem!important;font-size:1rem!important}" +
    "[data-mobile-land] [data-spike-wrong-way]>span:last-child{font-size:1.1rem!important}";
  // [arcade-hud r4] end

  // ---------------------------------------------------------------- update
  let last = "";
  let lastSplitsKey = "";
  let lastFace = "";
  let whisperHidden = false;
  const setFace = (key: string, html: string) => {
    if (key === lastFace) return;
    const landed = lastFace.startsWith("roll-") && key.startsWith("item-");
    lastFace = key;
    itemFace.innerHTML = html;
    if (landed) itemFrame.animate([{ transform: "scale(1.2)" }, { transform: "scale(1)" }], { duration: 240, easing: "ease-out" });
  };

  const update = (s: RaceSnap) => {
    // [arcade-hud r4] begin — mobile-landscape speed line (relayout every 15 frames; mirror every frame)
    if (mobTick++ % 15 === 0) layoutMobLand();
    mirrorSpeed();
    // [arcade-hud r4] end
    // Item slot every frame (roulette), everything else diffed.
    if (s.rolling) {
      const face = s.rollingFace ?? "boost";
      setFace(`roll-${face}`, iconFace(face));
      itemFrame.style.borderColor = GOLD_SOFT;
      itemCount.style.display = "none";
    } else if (s.item) {
      setFace(`item-${s.item}`, iconFace(s.item));
      itemFrame.style.borderColor = GOLD_SOFT;
      itemCount.textContent = `×${s.usesLeft}`;
      itemCount.style.display = s.usesLeft > 1 ? "block" : "none";
    } else {
      setFace("empty", emptyFace);
      itemFrame.style.borderColor = GOLD;
      itemCount.style.display = "none";
    }

    if (!whisperHidden && s.phase === "race" && s.time > 6) {
      whisperHidden = true;
      whisper.style.opacity = "0";
    }

    const key = [s.place, s.field, s.lap, s.laps, s.coins, Math.floor((mode === "coins" ? s.timeLeft : s.time) * 100), s.phase].join("|");
    if (key === last) return;
    last = key;

    if (mode === "gp" || mode === "coins") {
      posNum.textContent = String(s.place);
      posSuf.textContent = ordinalSuffix(s.place);
      posOf.textContent = `/${s.field}`;
      const c = placeColor(s.place);
      posNum.style.color = c;
      posSuf.style.color = c;
    }
    lapNum.textContent = `${s.lap}/${s.laps}`;
    if (mode === "coins") {
      targetNum.textContent = `${Math.min(s.coins, s.coinTarget)}/${s.coinTarget}`;
      targetNum.style.color = s.coins >= s.coinTarget ? GOLD_SOFT : FG;
      targetFill.style.width = `${Math.min(1, s.coins / Math.max(1, s.coinTarget)) * 100}%`;
      timeNum.textContent = fmtRaceTime(s.timeLeft);
      timeNum.style.color = s.timeLeft <= 10 && s.phase === "race" ? ORANGE : FG;
      coinNum.textContent = `×${s.coins}`;
    } else {
      timeNum.textContent = fmtRaceTime(s.time);
      coinNum.textContent = `×${s.coins}`;
      const sk = s.lapSplits.map((x) => x.toFixed(2)).join(",");
      if (sk !== lastSplitsKey) {
        lastSplitsKey = sk;
        splitsBox.replaceChildren();
        s.lapSplits.forEach((sp, i) => {
          const best = s.lapSplits.length > 1 && sp === s.bestLap;
          const row = el("div", {
            display: "flex",
            justifyContent: "space-between",
            gap: "0.8rem",
            fontFamily: MONO,
            fontSize: "0.78rem",
            fontWeight: "800",
            color: best ? GOLD_SOFT : "rgba(255,246,228,0.82)",
            textShadow: "0 1px 0 #000",
          });
          row.append(
            el("span", { fontFamily: FONT, letterSpacing: "0.14em", fontSize: "0.6rem", color: best ? GOLD_SOFT : MUTED }, `L${i + 1}${best ? " ★" : ""}`),
            el("span", {}, fmtRaceTime(sp)),
          );
          splitsBox.append(row);
        });
      }
    }
  };

  const event = (e: RaceEvent, s: RaceSnap) => {
    switch (e.kind) {
      case "count":
        slam(String(e.n), GOLD_SOFT, { hold: 520, scale: 1.25 });
        break;
      case "go":
        slam("GO!", FG, { hold: 650, scale: 1.35, glow: "rgba(255,154,58,0.9)" });
        break;
      case "lap":
        if (e.final) slam("FINAL LAP", ORANGE, { sub: `LAP ${e.lap - 1}  ${fmtRaceTime(e.split)}`, hold: 1300, scale: 0.95 });
        else slam(`LAP ${e.lap}`, GOLD_SOFT, { sub: `LAP ${e.lap - 1}  ${fmtRaceTime(e.split)}`, hold: 1100, scale: 0.95 });
        break;
      case "finish":
        slam("FINISH!", FG, {
          sub: mode === "trial" ? fmtRaceTime(s.time) : `${e.place}${ordinalSuffix(e.place)} · ${fmtRaceTime(s.time)}`,
          hold: 2300,
          glow: "rgba(244,212,138,0.95)",
        });
        break;
      case "timeup":
        slam("TIME UP!", ORANGE, { sub: `${s.coins} coins`, hold: 2300 });
        break;
      case "target":
        slam("TARGET!", GOLD_SOFT, { sub: `${s.coinTarget} coins`, hold: 900, scale: 0.8 });
        break;
      case "coin":
        coinNum.animate(
          [{ transform: "scale(1.45)", color: "#fff6d0" }, { transform: "scale(1)" }],
          { duration: 260, easing: "ease-out" },
        );
        break;
      default:
        break;
    }
  };

  // [arcade-hud r3] DEV-only QA hook (?spikeDebug): force the banner without D6.
  if (import.meta.env.DEV && typeof location !== "undefined" && new URLSearchParams(location.search).has("spikeDebug")) {
    (window as unknown as { __spikeHud?: object }).__spikeHud = { setWrongWay, wrongWay: () => wrongOn, surface: () => surfNow };
  }

  return {
    update,
    event,
    miniTurbo,
    /** [arcade-hud r3] H3: D6's wrong-way state (it owns the 1 s delay). Idempotent; call every step. */
    setWrongWay,
    /** [arcade-hud r3] Addendum G: surfaceAt zone → off-road vignette + chip. Idempotent; call every step. */
    setSurface,
    /** Pre-countdown hold (Track Mesh READY window). */
    ready: () => slam("READY", GOLD_SOFT, { hold: 450, scale: 0.8 }),
    setPaused: (on: boolean) => {
      pause.style.display = on ? "grid" : "none";
    },
    /** Fade race chrome once results take over. */
    fadeOut: () => {
      root.style.opacity = "0";
      vignette.style.opacity = "0"; // [arcade-hud r3]
      vigPulse?.cancel();
    },
    dispose: () => {
      popAnim?.cancel();
      mtAnim?.cancel();
      wrongPulse?.cancel(); // [arcade-hud r3]
      vigPulse?.cancel();
      window.removeEventListener("resize", onWrongResize);
      // [arcade-hud r4] begin
      window.removeEventListener("resize", onMobLandChange);
      mqMobLand?.removeEventListener?.("change", onMobLandChange);
      if (speedSrc) speedSrc.plate.style.visibility = "";
      // [arcade-hud r4] end
      const w = window as unknown as { __spikeHud?: { setWrongWay?: unknown } };
      if (w.__spikeHud?.setWrongWay === setWrongWay) delete w.__spikeHud;
      pauseBtn.removeEventListener("click", opts.onPauseToggle);
      itemFrame.removeEventListener("pointerdown", onItemPress);
      root.remove();
      vignette.remove(); // [arcade-hud r3]
      pause.remove();
      hideTemp.remove();
      container.removeAttribute("data-spike-hud-final");
      container.removeAttribute("data-spike-slam");
    },
  };
}
