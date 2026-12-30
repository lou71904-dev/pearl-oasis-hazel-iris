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
    "F",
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
    "W accel · A/D steer · Shift drift · Space hop · E boost · F item · Esc pause",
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
    fontSize: "clamp(1.15rem, min(5vw, 5.5vh), 3.1rem)",
    fontWeight: "900",
    fontStyle: "italic",
    letterSpacing: "0.06em",
    textTransform: "uppercase",
    lineHeight: "1",
    textShadow: OUTLINE,
  });
  popMain.style.setProperty("-webkit-text-stroke", "1.5px #0a0b10");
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
    popMain.style.fontSize = `calc(clamp(1.15rem, min(5vw, 5.5vh), 3.1rem) * ${o.scale ?? 1})`;
    // [arcade-hud r2] fit long slams ("FINAL LAP", "FINISH!") between the POS and TIME plates:
    // centred text may use at most 2 × the distance from screen centre to the nearer plate edge.
    {
      const cx = window.innerWidth / 2;
      const pr = posPlate.getBoundingClientRect();
      const tr = topRight.getBoundingClientRect();
      const room = 2 * Math.min(pr.width ? cx - pr.right : cx, tr.width ? tr.left - cx : cx) - 24;
      const w = popMain.offsetWidth;
      if (room > 0 && w > room) popMain.style.fontSize = `calc(clamp(1.15rem, min(5vw, 5.5vh), 3.1rem) * ${((o.scale ?? 1) * room) / w})`;
    }
    popMain.style.textShadow = o.glow ? `0 0 12px ${o.glow}` : "0 1px 0 #000";
    popSub.textContent = o.sub ?? "";
    popSub.style.display = o.sub ? "block" : "none";
    popAnim?.cancel();
    const hold = o.hold ?? 900;
    const total = hold + 280;
    const base = "translate(-50%, -50%)";
    popAnim = popup.animate(
      [
        { opacity: 0, transform: base },
        { opacity: 1, transform: base, offset: 0.14 },
        { opacity: 1, transform: base, offset: 0.78 },
        { opacity: 0, transform: base },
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
    // [arcade-hud r7] begin — L3c: WRONG WAY centred just under the item spheres (all layouts)
    if (container.hasAttribute("data-l3c")) {
      const sr = sphMain.getBoundingClientRect();
      const cr0 = root.getBoundingClientRect();
      wrong.style.left = "50%";
      wrong.style.top = `${Math.round(Math.max(sr.bottom, sphNext.getBoundingClientRect().bottom) - cr0.top + 10)}px`;
      return;
    }
    // [arcade-hud r7] end
    // [arcade-hud r6] begin — phones (mobile spec): small WRONG WAY left-aligned just under the POS plate
    if (mobLand) {
      const pr0 = posPlate.getBoundingClientRect();
      const cr0 = root.getBoundingClientRect();
      const w0 = wrong.getBoundingClientRect().width;
      wrong.style.top = `${Math.round(pr0.bottom - cr0.top + 6)}px`;
      wrong.style.left = `${Math.round(pr0.left - cr0.left + w0 / 2)}px`; // keeps the translateX(-50%) pop
      return;
    }
    wrong.style.left = "50%";
    // [arcade-hud r6] end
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
    '[data-spike-slam] [data-item-juice="toast"]{top:calc(max(1.15rem, 4.5vh) + 1.65rem)!important}' +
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
    '@media (orientation: landscape) and (max-height: 500px) and (pointer: coarse){[data-spike-slam] [data-item-juice="toast"]{top:calc(max(1.15rem, 4.5vh) + 1.65rem)!important}}' +
    // compact WRONG WAY on phones so it fits between the top plates and the bottom-centre band
    "[data-mobile-land] [data-spike-wrong-way]{padding:0.22rem 0.75rem 0.26rem 0.55rem!important;gap:0.45rem!important}" +
    "[data-mobile-land] [data-spike-wrong-way]>span:first-child{width:1.45rem!important;height:1.45rem!important;font-size:1rem!important}" +
    "[data-mobile-land] [data-spike-wrong-way]>span:last-child{font-size:1.1rem!important}";
  // [arcade-hud r4] end

  // [arcade-hud r5] begin — coin-gated BOOST (Drive Feel window.__spikeBoostGate). Display only.
  // Locked (boostCoinsNeeded > 0 and spike3d's label would read BOOST READY): "BOOST x/gate" in dim amber with
  // an x/gate progress bar. Boosting / cooldown / MT states are left exactly as spike3d draws them.
  // Desktop: spike3d owns the SPEED plate, so we lay our own opaque "gate cover" exactly over its label + bar
  // rows (its SPEED number stays visible); hidden whenever not locked, so their READY/CD/BOOST show through.
  // Mobile landscape: the same text/bar goes into our compact speed line instead.
  type BoostGate = { gate: number; coins: number; boostCoinsNeeded: number; boostReady: boolean };
  const readGate = (): BoostGate | null => (window as unknown as { __spikeBoostGate?: BoostGate }).__spikeBoostGate ?? null;
  const GATE_AMBER = "#c9944a";
  const gateCover = el("div", {
    position: "absolute",
    zIndex: "3",
    display: "none",
    boxSizing: "border-box",
    background: "#0c0d14",
    pointerEvents: "none",
  });
  gateCover.dataset.hud = "boostgate";
  const gateText = el("p", { margin: "0", fontFamily: FONT, fontSize: "0.58rem", fontWeight: "800", letterSpacing: "0.16em", textTransform: "uppercase", color: GATE_AMBER, whiteSpace: "nowrap" });
  const gateBar = el("div", { marginTop: "0.25rem", height: "0.55rem", overflow: "hidden", borderRadius: "3px", background: "#07080d", border: "2px solid rgba(208,138,50,0.4)", boxSizing: "border-box" });
  const gateFill = el("div", { height: "100%", width: "0%", background: "linear-gradient(90deg, #7a4a18, #c9944a)" });
  gateBar.append(gateFill);
  gateCover.append(gateText, gateBar);
  container.append(gateCover); // sibling of spike3d's hud (z 2), above it
  let gateTick = 0;
  const applyGate = () => {
    const g = readGate();
    const src = speedSrc;
    const locked = !!g && g.gate > 0 && g.boostCoinsNeeded > 0 && !!src && src.label.textContent === "BOOST READY";
    const have = g ? Math.max(0, g.gate - g.boostCoinsNeeded) : 0;
    const txt = g ? `BOOST ${have}/${g.gate}` : "";
    const pct = g && g.gate > 0 ? `${(have / g.gate) * 100}%` : "0%";
    if (root.style.opacity === "0") { gateCover.style.display = "none"; return; }
    root.toggleAttribute("data-boost-locked", locked);
    if (mobLand) {
      gateCover.style.display = "none";
      if (locked) {
        mState.textContent = txt;
        mState.style.color = GATE_AMBER;
        mFill.style.width = pct;
        mFill.style.opacity = "1";
        mFill.style.background = "linear-gradient(90deg, #7a4a18, #c9944a)";
      }
      return;
    }
    if (!locked || !src) {
      gateCover.style.display = "none";
      return;
    }
    if (gateText.textContent !== txt) gateText.textContent = txt;
    gateFill.style.width = pct;
    if (gateCover.style.display === "none" || gateTick++ % 15 === 0) {
      const cr = container.getBoundingClientRect();
      const lr = src.label.getBoundingClientRect();
      const br = (src.fill.parentElement ?? src.fill).getBoundingClientRect();
      if (!lr.width || !br.width) return;
      const top = Math.min(lr.top, br.top) - 2;
      Object.assign(gateCover.style, {
        display: "block",
        left: `${Math.round(Math.min(lr.left, br.left) - cr.left)}px`,
        top: `${Math.round(top - cr.top)}px`,
        width: `${Math.round(Math.max(lr.right, br.right) - Math.min(lr.left, br.left))}px`,
        height: `${Math.round(Math.max(lr.bottom, br.bottom) - top + 1)}px`,
        paddingTop: `${Math.round(lr.top - top)}px`,
      });
      gateBar.style.marginTop = `${Math.max(0, Math.round(br.top - lr.bottom))}px`;
      gateBar.style.height = `${Math.round(br.height)}px`;
    }
  };
  // [arcade-hud r5] end

  // [arcade-hud r6] begin — mobile spec (grok-mobile-spec-final.md, HUD): on phones the TIME plate's coin count
  // becomes the "5 for a boost" readout (x/gate, same x as Drive Feel's gate: gate − boostCoinsNeeded). The x/5
  // number then lives ONLY there, so the speed line shows "BOOST LOCKED" + the x/gate bar (no duplicate number).
  // WRONG WAY is smaller and sits under POS. Desktop and Time Trial (gate 0) are unchanged.
  hideTemp.textContent +=
    "[data-mobile-land] [data-spike-wrong-way]{padding:0.16rem 0.6rem 0.2rem 0.42rem!important;gap:0.35rem!important}" +
    "[data-mobile-land] [data-spike-wrong-way]>span:first-child{width:1.15rem!important;height:1.15rem!important;font-size:0.8rem!important}" +
    "[data-mobile-land] [data-spike-wrong-way]>span:last-child{font-size:0.9rem!important}";
  let coinGateOn = false;
  const afterUpdate = () => {
    const g = readGate();
    const on = mobLand && !!g && g.gate > 0 && root.style.opacity !== "0";
    if (!on) {
      if (coinGateOn) {
        coinGateOn = false;
        last = ""; // let the normal diff rewrite "×N" next frame
        coinNum.style.color = GOLD_SOFT;
      }
      return;
    }
    coinGateOn = true;
    const have = Math.max(0, g.gate - g.boostCoinsNeeded);
    const t = `${have}/${g.gate}`;
    if (coinNum.textContent !== t) coinNum.textContent = t;
    coinNum.style.color = g.boostCoinsNeeded > 0 ? GATE_AMBER : GOLD_SOFT;
    if (root.hasAttribute("data-boost-locked")) {
      mState.textContent = "BOOST LOCKED";
      mState.style.color = GATE_AMBER;
    }
  };
  // [arcade-hud r6] end

  // [arcade-hud r7] begin — L3c "Left-edge Arc" HUD (UI Designer mockups/v4 L3c_*.html + gen4.py CSS, Unity's pick).
  // Race chrome on desktop AND touch: position ladder on a left-edge arc (round medallions, gold bevel + red rim,
  // hex rank badges, player glow, ▲/+1 flash + streak + ghosts on a position change), glass item spheres top-centre
  // (highlight sits under the art), big TIME with lap · coins under it, speed arc with a larger KM/H label,
  // cut-corner pause (calls the existing pause), desktop BOOST chip with glow. The pass-1/r4 plates stay in the DOM
  // (their logic still runs) but are hidden while L3c is on. Mobile Controls' BOOST button / labels are NOT touched
  // (see artifacts/arcade-hud-r3/L3c_mobile_controls_spec.md). Display only.
  const L3C_ASSET = "/hud-l3c/";
  const L3C_CSS = `
@font-face{font-family:L3cLG;src:url('${L3C_ASSET}LuckiestGuy-Regular.ttf');font-display:block}
@font-face{font-family:L3cRU;src:url('${L3C_ASSET}RussoOne-Regular.ttf');font-display:block}
[data-l3c] [data-hud=pos],[data-l3c] [data-hud=tr],[data-l3c] [data-hud=mspeed],[data-l3c] [data-hud=item]{visibility:hidden!important;pointer-events:none!important}
.l3c{position:absolute;inset:0;pointer-events:none;font-family:L3cRU,${FONT}}
.l3c *{box-sizing:border-box}
.l3c-fr{position:absolute}
.l3c-fr .l{position:absolute;inset:0;border-radius:50%;overflow:hidden}
.l3c-fr .g1{background:linear-gradient(150deg,#ffe98a,#c88400 40%,#ffd23a 55%,#7a3c00)}
.l3c-fr .r1{inset:9%;background:linear-gradient(160deg,#ff5a6a,#c8102e 50%,#5a0010)}
.l3c-fr .k1{inset:15%;background:radial-gradient(circle at 50% 30%,#7a2ab0,#2a0a4e 75%)}
.l3c-fr .im{inset:15%;display:flex;align-items:center;justify-content:center}
.l3c-fr .im img{width:100%;height:100%;object-fit:cover}
.l3c-fr .im svg{width:52%;color:rgba(255,194,26,.38)}
.l3c-fr .gl{inset:15%;background:linear-gradient(rgba(255,220,140,.35),transparent 40%)}
.l3c-fr.me{filter:drop-shadow(0 0 6px #ff8a00) drop-shadow(0 0 14px rgba(255,80,0,.8))}
.l3c-fr.dim{opacity:.92;filter:saturate(.85) drop-shadow(0 3px 0 #12031c)}
.l3c-badge{position:absolute;width:42%;height:42%;right:-10%;bottom:-10%;clip-path:polygon(50% 0,100% 25%,100% 75%,50% 100%,0 75%,0 25%);background:linear-gradient(#ffe07a,#c88400);display:flex;align-items:center;justify-content:center}
.l3c-badge::before{content:'';position:absolute;inset:12%;clip-path:polygon(50% 0,100% 25%,100% 75%,50% 100%,0 75%,0 25%);background:linear-gradient(#e0263c,#7a0616)}
.l3c-badge span{position:relative;font-family:L3cLG;color:#ffd23a;-webkit-text-stroke:.14em #2a0a3a;paint-order:stroke fill;line-height:1}
.l3c-ghost{position:absolute;pointer-events:none;opacity:0}
.l3c-streak{position:absolute;background:repeating-linear-gradient(180deg,transparent 0 5px,rgba(255,170,30,.95) 5px 8px,transparent 8px 12px);-webkit-mask:linear-gradient(180deg,transparent,#000);mask:linear-gradient(180deg,transparent,#000);border-radius:4px;opacity:.55}
.l3c-chev{position:absolute;font-family:L3cLG;color:#3dff8a;-webkit-text-stroke:.14em #0a3a1a;paint-order:stroke fill;text-shadow:0 0 10px #3dff8a;line-height:.7;opacity:0}
.l3c-plus{position:absolute;font-family:L3cLG;color:#ffd23a;-webkit-text-stroke:.14em #5a0010;paint-order:stroke fill;text-shadow:0 0 12px #ff8a00,0 0 24px #ff5a00;transform:rotate(-8deg);opacity:0;white-space:nowrap}
.l3c-chev.dn{color:#ff5a6a;-webkit-text-stroke-color:#3a0a12;text-shadow:0 0 10px #ff3a4a}
.l3c-pb{position:absolute;border-radius:50%;background:radial-gradient(rgba(30,6,50,.7),transparent 70%)}
.l3c-pos{position:absolute;font-family:L3cLG;line-height:.8;display:flex;align-items:flex-end;white-space:nowrap}
.l3c-pos .n,.l3c-pos .s{position:relative;display:inline-block;background:linear-gradient(180deg,#ffe98a 0%,#ffc21a 38%,#ff8a00 62%,#d4380d 100%);-webkit-background-clip:text;background-clip:text;color:transparent}
.l3c-pos .n::before,.l3c-pos .s::before,.l3c-pos .n::after,.l3c-pos .s::after{content:attr(data-t);position:absolute;left:0;top:0;z-index:-1}
.l3c-pos .n::before,.l3c-pos .s::before{-webkit-text-stroke:.16em #2a0a3a;color:#2a0a3a;filter:drop-shadow(0 .06em 0 #12031c) drop-shadow(0 0 .12em rgba(255,140,0,.55))}
.l3c-pos .n::after,.l3c-pos .s::after{-webkit-text-stroke:.07em #c8102e;color:transparent}
.l3c-pos .s{font-size:.38em;margin-left:.04em;margin-bottom:.06em}
.l3c-strip{position:absolute;font-family:L3cLG;white-space:nowrap;-webkit-text-stroke:.14em #2a0a3a;paint-order:stroke fill}
.l3c-strip i{font-style:normal;font-family:L3cRU;color:#e0a030;font-size:.72em;margin:0 .45em;-webkit-text-stroke:0}
/* [arcade-hud r7b] place history as chips: 9TH → 6TH → 4TH (oldest → now) */
.l3c-strip{display:flex;align-items:center}
.l3c-strip em{font-style:normal;display:inline-block;padding:.12em .42em .08em;clip-path:polygon(.35em 0,100% 0,calc(100% - .35em) 100%,0 100%);background:linear-gradient(180deg,#3a0f4e,#1c0630);font-size:.72em;letter-spacing:.04em;color:#c88a40}
.l3c-strip em sup{font-size:.6em;vertical-align:.35em}
.l3c-strip em.now{background:linear-gradient(180deg,#ffd23a,#c88400);color:#2a0a3a;-webkit-text-stroke:0}
.l3c-strip i{margin:0 .3em!important;font-size:.62em!important}
.l3c-sph{position:absolute;border-radius:50%;background:radial-gradient(circle at 50% 55%,rgba(120,40,190,.35),rgba(40,8,80,.75) 70%,rgba(20,4,40,.95));box-shadow:0 0 0 2px #2a0a3a,0 0 0 4px #c88400,0 0 0 6px #2a0a3a,inset 0 -8px 14px rgba(255,120,40,.45),inset 0 6px 10px rgba(0,0,0,.6),0 8px 10px rgba(0,0,0,.5)}
.l3c-sph::after{content:'';position:absolute;z-index:0;left:24%;top:4%;width:42%;height:11%;border-radius:50%;background:linear-gradient(rgba(255,226,150,.6),rgba(255,200,100,0));transform:rotate(-14deg)}
.l3c-sph::before{content:'';position:absolute;z-index:0;right:12%;bottom:9%;width:12%;height:12%;border-radius:50%;background:rgba(255,190,90,.5);filter:blur(2px)}
.l3c-sph img{position:absolute;z-index:1;left:19%;top:20%;width:62%;height:62%;object-fit:contain;filter:drop-shadow(0 4px 3px rgba(0,0,0,.6))}
.l3c-sph.empty{opacity:.6}
/* [arcade-hud r7c] begin — no empty sphere: shown only while an item is held/rolling (visibility keeps layout for WRONG WAY placement) */
.l3c-sph.empty{visibility:hidden}
/* [arcade-hud r7c] end */
.l3c-sph b{position:absolute;z-index:2;right:-6%;bottom:-6%;font-family:L3cLG;font-weight:400;color:#ffd23a;-webkit-text-stroke:.14em #2a0a3a;paint-order:stroke fill}
.l3c-tmr{position:absolute;font-family:L3cLG;color:#ffd23a;-webkit-text-stroke:.14em #2a0a3a;paint-order:stroke fill;text-shadow:0 .08em 0 #12031c,0 0 .4em rgba(255,140,0,.45);letter-spacing:.03em;white-space:nowrap;line-height:1}
.l3c-tmr small{font-size:.5em;color:#e0a030;margin-right:.3em;vertical-align:.25em}
.l3c-ft{position:absolute;display:flex;align-items:baseline;gap:.15em;color:#ffc21a;white-space:nowrap;-webkit-text-stroke:.14em #2a0a3a;paint-order:stroke fill;text-shadow:0 .1em 0 #12031c,0 0 .5em rgba(255,120,0,.4);font-style:italic;line-height:1}
.l3c-ft b{font-family:L3cLG;font-style:normal;font-weight:400;font-size:1.45em;color:#ffd23a}
.l3c-ft .dim{color:#e0a030;font-size:.8em}
.l3c-ft>span{display:inline-flex;align-items:baseline;gap:.12em;white-space:nowrap}
.l3c-ft .ic{width:1.3em;height:1.3em;vertical-align:-.25em;filter:drop-shadow(0 2px 0 #12031c);object-fit:contain}
.l3c-ft .lk{color:#c9944a}
.l3c-arc{position:absolute;overflow:visible}
.l3c-blab{position:absolute;font-family:L3cRU;letter-spacing:.14em;white-space:nowrap;text-align:center;-webkit-text-stroke:.12em #2a0a3a;paint-order:stroke fill;text-shadow:0 .1em 0 #12031c}
.l3c-bbar{position:absolute;height:5px;transform:skewX(-24deg);background:#2a0a3a;box-shadow:0 0 0 2px #2a0a3a,0 2px 0 #12031c;overflow:hidden}
.l3c-bbar i{position:absolute;left:0;top:0;bottom:0;background:linear-gradient(90deg,#c8102e,#ff8a00,#ffd23a)}
.l3c-pause{position:absolute;pointer-events:auto;cursor:pointer;border:0;padding:0;clip-path:polygon(25% 0,100% 0,100% 75%,75% 100%,0 100%,0 25%);background:linear-gradient(160deg,#ffe07a,#c88400 50%,#7a3c00)}
.l3c-pause::after{content:'❚❚';position:absolute;inset:8%;clip-path:polygon(25% 0,100% 0,100% 75%,75% 100%,0 100%,0 25%);background:radial-gradient(#5a1a8a,#2a0a4e);color:#ffc21a;display:flex;align-items:center;justify-content:center;font-size:.42em}
.l3c-chip{position:absolute;display:flex;align-items:center;gap:.55em;padding:.42em .9em .42em .75em;clip-path:polygon(.7em 0,100% 0,calc(100% - .7em) 100%,0 100%);background:linear-gradient(180deg,#3a0f4e,#1c0630 70%,#12031c);white-space:nowrap;font-family:L3cRU;letter-spacing:.12em}
.l3c-chip::before{content:'';position:absolute;inset:0;clip-path:inherit;padding:2px;background:linear-gradient(90deg,#ffe07a,#c88400,#ffe07a);-webkit-mask:linear-gradient(#000,#000) content-box,linear-gradient(#000,#000);-webkit-mask-composite:xor;mask-composite:exclude}
.l3c-chip kbd{font-family:L3cLG;font-size:1.25em;color:#ffb000;-webkit-text-stroke:.12em #2a0a3a;paint-order:stroke fill;letter-spacing:.04em}
.l3c-chip span{color:#e0a030;font-style:italic}
.l3c-chipwrap{position:absolute;width:max-content}
.l3c-chipwrap .l3c-chip{width:max-content}
.l3c-chipwrap.ready{filter:drop-shadow(0 0 8px #ff8a00) drop-shadow(0 0 18px rgba(255,90,0,.7))}
.l3c-chipwrap.ready .l3c-chip span{color:#ffd23a}
.l3c-chipwrap.locked .l3c-chip kbd{color:#8a6a3a}
.l3c-chipwrap.locked .l3c-chip span{color:#c9944a}
`;
  hideTemp.textContent += L3C_CSS;
  const l3c = el("div");
  l3c.className = "l3c";
  l3c.dataset.l3c = "";
  root.append(l3c);
  container.setAttribute("data-l3c", "");
  const PAW_SVG = '<svg viewBox="0 0 100 100"><g fill="currentColor"><ellipse cx="50" cy="66" rx="22" ry="18"/><ellipse cx="24" cy="40" rx="9" ry="12"/><ellipse cx="41" cy="26" rx="9" ry="12"/><ellipse cx="59" cy="26" rx="9" ry="12"/><ellipse cx="76" cy="40" rx="9" ry="12"/></g></svg>';
  const mkFrame = (me: boolean) => {
    const f = el("div");
    f.className = `l3c-fr ${me ? "me" : "dim"}`;
    f.innerHTML = `<div class="l g1"></div><div class="l r1"></div><div class="l k1"></div><div class="l im">${me ? `<img src="${L3C_ASSET}face_dogelon.png" alt="" draggable="false">` : PAW_SVG}</div><div class="l gl"></div><div class="l3c-badge"><span></span></div>`;
    return { f, rank: f.querySelector(".l3c-badge span") as HTMLElement, badge: f.querySelector(".l3c-badge") as HTMLElement };
  };
  // ladder
  const ladArc = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  ladArc.setAttribute("class", "l3c-arc");
  const frAhead = mkFrame(false), frMe = mkFrame(true), frBehind = mkFrame(false);
  frMe.f.dataset.hud = "l3c-me";
  const ghosts = [mkFrame(true), mkFrame(true)];
  ghosts.forEach((g) => g.f.classList.add("l3c-ghost"));
  const streak = el("div");
  streak.className = "l3c-streak";
  const pb = el("div");
  pb.className = "l3c-pb";
  const posBig = el("div");
  posBig.className = "l3c-pos";
  posBig.dataset.hud = "l3c-pos";
  posBig.innerHTML = '<span class="n" data-t="1">1</span><span class="s" data-t="ST">ST</span>';
  const posN = posBig.querySelector(".n") as HTMLElement, posS = posBig.querySelector(".s") as HTMLElement;
  const chev = el("div", {}, "▲");
  chev.className = "l3c-chev";
  const plus = el("div", {}, "+1");
  plus.className = "l3c-plus";
  const strip = el("div");
  strip.className = "l3c-strip";
  const ladder = el("div", { position: "absolute", inset: "0" });
  ladder.dataset.hud = "l3c-ladder";
  ladder.append(ladArc, ...ghosts.map((g) => g.f), frAhead.f, frBehind.f, streak, frMe.f, pb, posBig, chev, plus, strip);
  // item spheres
  const sphMain = el("div");
  sphMain.className = "l3c-sph empty";
  sphMain.dataset.hud = "l3c-item";
  const sphImg = el("img");
  sphImg.alt = "";
  sphImg.draggable = false;
  const sphCount = el("b");
  sphMain.append(sphImg, sphCount);
  const sphNext = el("div");
  sphNext.className = "l3c-sph";
  sphNext.dataset.hud = "l3c-item2";
  const sphNextImg = el("img");
  sphNextImg.alt = "";
  sphNext.append(sphNextImg);
  if (opts.coarse) {
    sphMain.style.pointerEvents = "auto";
    sphMain.style.cursor = "pointer";
    sphMain.addEventListener("click", () => opts.onItem());
  }
  // right column
  const tmr = el("div");
  tmr.className = "l3c-tmr";
  tmr.dataset.hud = "l3c-time";
  tmr.innerHTML = `<small>${mode === "coins" ? "LEFT" : "TIME"}</small><span>0:00.00</span>`;
  const tmrNum = tmr.querySelector("span") as HTMLElement;
  const ft = el("div");
  ft.className = "l3c-ft";
  ft.dataset.hud = "l3c-lapcoins";
  const FLAG_SVG = '<svg viewBox="0 0 24 24" class="ic"><defs><pattern id="l3cchk" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#ffc21a"/><rect width="3" height="3" fill="#2a0a3a"/><rect x="3" y="3" width="3" height="3" fill="#2a0a3a"/></pattern></defs><path d="M4 2v20" stroke="#2a0a3a" stroke-width="3"/><path d="M5 3h14l-3 5 3 5H5z" fill="url(#l3cchk)" stroke="#2a0a3a" stroke-width="1.5"/></svg>';
  ft.innerHTML = `<span data-lap>${FLAG_SVG}<b>1</b><span class="dim">/3</span></span><span data-coin style="margin-left:.6em"><img class="ic" src="/sprites/coin.png" alt=""><b>0</b><span class="dim">/5</span></span>`;
  const ftLap = ft.querySelector("[data-lap] b") as HTMLElement, ftLaps = ft.querySelector("[data-lap] .dim") as HTMLElement;
  const ftCoinWrap = ft.querySelector("[data-coin]") as HTMLElement;
  const ftCoin = ft.querySelector("[data-coin] b") as HTMLElement, ftCoinOf = ft.querySelector("[data-coin] .dim") as HTMLElement;
  if (mode === "trial") ftCoinWrap.style.display = "none";
  const NS = "http://www.w3.org/2000/svg";
  const spd = document.createElementNS(NS, "svg");
  spd.setAttribute("class", "l3c-arc");
  spd.setAttribute("viewBox", "0 0 120 80");
  spd.dataset.hud = "l3c-speed";
  const tickAngles = Array.from({ length: 15 }, (_, k) => Math.PI - (Math.PI * k) / 14);
  spd.innerHTML =
    '<defs><linearGradient id="l3cag" x1="0" x2="1"><stop offset="0" stop-color="#c8102e"/><stop offset=".55" stop-color="#ff8a00"/><stop offset="1" stop-color="#ffe066"/></linearGradient><filter id="l3cgw"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter><radialGradient id="l3cig" cx=".5" cy="1" r=".8"><stop offset="0" stop-color="rgba(255,120,0,.45)"/><stop offset="1" stop-color="rgba(255,120,0,0)"/></radialGradient></defs>' +
    '<path d="M6 62 A54 54 0 0 1 114 62 Z" fill="url(#l3cig)"/>' +
    '<path d="M14 62 A46 46 0 0 1 106 62" fill="none" stroke="#2a0a3a" stroke-width="13" stroke-linecap="round"/>' +
    '<path d="M14 62 A46 46 0 0 1 106 62" fill="none" stroke="#4a1050" stroke-width="8" stroke-linecap="round"/>' +
    '<path data-fill d="M14 62 A46 46 0 0 1 106 62" fill="none" stroke="url(#l3cag)" stroke-width="8" stroke-linecap="round" filter="url(#l3cgw)" pathLength="100" stroke-dasharray="0 100"/>' +
    tickAngles.map((a, i) => `<line data-tick x1="${60 + 50 * Math.cos(a)}" y1="${62 - 50 * Math.sin(a)}" x2="${60 + (i % 3 === 0 ? 43 : 46) * Math.cos(a)}" y2="${62 - (i % 3 === 0 ? 43 : 46) * Math.sin(a)}" stroke="#7a3c60" stroke-width="${i % 3 === 0 ? 2 : 1.2}"/>`).join("") +
    '<text data-num x="60" y="59" text-anchor="middle" font-family="L3cLG" font-size="30" fill="#ffd23a" stroke="#2a0a3a" stroke-width="6" paint-order="stroke">0</text>' +
    '<text x="60" y="76" text-anchor="middle" font-family="L3cRU" font-size="12.5" fill="#ffc21a" stroke="#2a0a3a" stroke-width="3.2" paint-order="stroke" letter-spacing="2.4">KM/H</text>'; // r7 fix: KM/H 8 → 12.5 with an outline
  const spdFill = spd.querySelector("[data-fill]") as SVGPathElement;
  const spdNum = spd.querySelector("[data-num]") as SVGTextElement;
  const spdTicks = Array.from(spd.querySelectorAll("[data-tick]")) as SVGLineElement[];
  const blab = el("div");
  blab.className = "l3c-blab";
  blab.dataset.hud = "l3c-boost";
  const bbar = el("div");
  bbar.className = "l3c-bbar";
  const bbarFill = el("i");
  bbar.append(bbarFill);
  const pauseL3c = el("button");
  pauseL3c.className = "l3c-pause";
  pauseL3c.type = "button";
  pauseL3c.dataset.hud = "l3c-pause";
  pauseL3c.setAttribute("aria-label", "Pause");
  pauseL3c.title = "Pause (Esc)";
  pauseL3c.addEventListener("click", opts.onPauseToggle);
  // desktop BOOST chip (+ glow when ready)
  const chipWrap = el("div");
  chipWrap.className = "l3c-chipwrap";
  chipWrap.dataset.hud = "l3c-boostchip";
  chipWrap.innerHTML = '<div class="l3c-chip"><kbd>E</kbd><span>BOOST READY</span></div>';
  const chipText = chipWrap.querySelector("span") as HTMLElement;
  l3c.append(ladder, sphMain, sphNext, tmr, ft, spd, blab, bbar, pauseL3c, chipWrap);

  let l3cS = 1, l3cSR = 1, l3cTick = 0;
  let lastPlace = 0, flashUntil = 0;
  const placeHist: number[] = [];
  const px = (n: number) => `${Math.round(n)}px`;
  const layoutL3c = () => {
    const W = root.clientWidth || innerWidth, H = root.clientHeight || innerHeight;
    const s = mobLand ? Math.max(0.88, Math.min(1.12, Math.min(W / 844, H / 390))) : Math.max(1, Math.min(1.9, (1.55 * H) / 720));
    const sR = mobLand ? s : Math.max(1, Math.min(1.8, (1.45 * H) / 720));
    l3cS = s;
    l3cSR = sR;
    // ladder (gen4 ladC): arc centre (-40,96)·s, R 96·s, frames at -48° / 0° / +44°
    // [arcade-hud r7b] begin — phones: arc pulled in 8 px (top medallion was clipped by the top-left edge)
    const lo = mobLand ? 8 : 0;
    ladder.style.transform = lo ? `translate(${lo}px, ${lo}px)` : "";
    // [arcade-hud r7b] end
    const cx = -40 * s, cy = 96 * s, R = 96 * s;
    const P = (deg: number) => [cx + R * Math.cos((deg * Math.PI) / 180), cy + R * Math.sin((deg * Math.PI) / 180)];
    const [a0x, a0y] = P(-70), [a1x, a1y] = P(66);
    Object.assign(ladArc.style, { left: "0", top: "0", width: px(200 * s), height: px(200 * s) });
    ladArc.innerHTML = `<defs><linearGradient id="l3cag2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd23a"/><stop offset="1" stop-color="#c8102e"/></linearGradient></defs><path d="M${a0x} ${a0y} A${R} ${R} 0 0 1 ${a1x} ${a1y}" fill="none" stroke="#2a0a3a" stroke-width="${8 * s}"/><path d="M${a0x} ${a0y} A${R} ${R} 0 0 1 ${a1x} ${a1y}" fill="none" stroke="url(#l3cag2)" stroke-width="${3.5 * s}"/>`;
    const put = (fr: { f: HTMLElement; badge: HTMLElement }, deg: number, d: number) => {
      const [x, y] = P(deg);
      Object.assign(fr.f.style, { left: px(x - d / 2), top: px(y - d / 2), width: px(d), height: px(d) });
      fr.badge.style.fontSize = px(d * 0.26);
    };
    put(frAhead, -48, 38 * s);
    put(frMe, 0, 60 * s);
    put(frBehind, 44, 38 * s);
    ghosts.forEach((g) => put(g, 0, 60 * s));
    Object.assign(streak.style, { left: px(cx + R - 7 * s), top: px(cy + 30 * s), width: px(14 * s), height: px(40 * s) });
    Object.assign(pb.style, { left: px(100 * s), top: px(40 * s), width: px(120 * s), height: px(110 * s) });
    Object.assign(posBig.style, { left: px(124 * s), top: px(72 * s), fontSize: px(60 * s) });
    Object.assign(chev.style, { left: px(124 * s), top: px(50 * s), fontSize: px(16 * s) });
    Object.assign(plus.style, { left: px(144 * s), top: px(42 * s), fontSize: px(17 * s) });
    Object.assign(strip.style, { left: px(124 * s), top: px(126 * s), fontSize: px(15 * s) });
    // spheres top-centre (gen4 right()); on phones keep clear of Mobile Controls' settings gear (read-only rect)
    const big = 66 * sR, small = 48 * sR;
    let mx = W / 2 - 64 * sR, nx = W / 2 + 10 * sR;
    const cr = root.getBoundingClientRect();
    const gear = document.querySelector<HTMLElement>('[data-touch-controls] [data-ctl="settings"]')?.getBoundingClientRect();
    if (gear && gear.width) {
      const gl = gear.left - cr.left - 8, gr = gear.right - cr.left + 8;
      const hit = (x: number, w: number) => x < gr && x + w > gl;
      if (hit(mx, big) || hit(nx, small)) {
        mx = gl - big;
        nx = gr;
      }
    }
    Object.assign(sphMain.style, { left: px(mx), top: px(8 * sR), width: px(big), height: px(big) });
    sphCount.style.fontSize = px(15 * sR);
    Object.assign(sphNext.style, { left: px(nx), top: px(16 * sR), width: px(small), height: px(small) });
    // right column
    let r = (mobLand ? 62 : 70) * sR;
    // [arcade-hud r7b] begin — Mobile Controls' gear now sits right:12/top:64 (under pause); keep the speed arc
    // (which spans that height) 6 px left of it
    if (gear && gear.width && gear.top - cr.top < 70 * sR + (104 * sR * 80) / 120 && gear.bottom - cr.top > 70 * sR) r = Math.max(r, cr.right - gear.left + 6 + 6 * sR);
    // [arcade-hud r7b] end
    Object.assign(tmr.style, { right: px(r), top: px(8 * sR), fontSize: px(24 * sR) });
    Object.assign(ft.style, { right: px(r), top: px(42 * sR), fontSize: px(14 * sR) });
    const aw = 104 * sR;
    Object.assign(spd.style, { right: px(r - 6 * sR), top: px(70 * sR), width: px(aw), height: px((aw * 80) / 120) });
    const arcBottom = 70 * sR + (aw * 80) / 120;
    Object.assign(blab.style, { right: px(r - 6 * sR), width: px(aw), top: px(arcBottom + 1 * sR), fontSize: px(8.5 * sR) });
    Object.assign(bbar.style, { right: px(r - 6 * sR + aw * 0.18), width: px(aw * 0.64), top: px(arcBottom + 14 * sR) });
    Object.assign(pauseL3c.style, { right: px(12 * sR), top: px(12 * sR), width: px(42 * sR), height: px(42 * sR), fontSize: px(42 * sR) });
    // desktop BOOST chip bottom-right (mobile: Mobile Controls own the BOOST orb there)
    chipWrap.style.display = mobLand ? "none" : "block";
    Object.assign(chipWrap.style, { right: px(40 * (sR / 1.45)), bottom: px(30 * (sR / 1.45)), fontSize: px(11 * (sR / 1.45)) });
    if (!mobLand) {
      // anchor by left from the measured content width (abs-pos shrink-to-fit collapsed to 0 here)
      const cw = (chipWrap.firstElementChild as HTMLElement | null)?.scrollWidth ?? 0;
      if (cw > 0) Object.assign(chipWrap.style, { right: "auto", left: px(W - 40 * (sR / 1.45) - cw) });
    }
    // off-road chip: right-aligned under the boost line
    Object.assign(surfChip.style, { left: "auto", right: px(r - 6 * sR), top: px(arcBottom + 24 * sR), bottom: "auto", transform: "none" });
  };
  const flashPos = (gain: boolean, n: number) => {
    const now = performance.now();
    flashUntil = now + 1100;
    chev.textContent = gain ? "▲" : "▼";
    chev.classList.toggle("dn", !gain);
    plus.textContent = gain ? `+${n}` : `−${n}`;
    plus.style.color = gain ? "#ffd23a" : "#ff8a7a";
    const pop = [{ opacity: 0, transform: "translateY(6px) scale(.6) rotate(-8deg)" }, { opacity: 1, transform: "translateY(0) scale(1.25) rotate(-8deg)", offset: 0.18 }, { opacity: 1, transform: "translateY(-2px) scale(1) rotate(-8deg)", offset: 0.75 }, { opacity: 0, transform: "translateY(-8px) scale(1) rotate(-8deg)" }];
    plus.animate(pop, { duration: 1100, easing: "ease-out" });
    chev.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "translateY(0)", offset: 0.2 }, { opacity: 1, offset: 0.75 }, { opacity: 0, transform: "translateY(-6px)" }], { duration: 1100, easing: "ease-out" });
    // r7 fix: stronger streak + two ghosts trailing from where the player came from
    const dir = gain ? 1 : -1;
    streak.animate([{ opacity: 1, transform: `scaleY(1.9) translateY(${dir * -6}px)`, filter: "drop-shadow(0 0 6px #ff8a00)" }, { opacity: 0.55, transform: "scaleY(1)", filter: "none" }], { duration: 900, easing: "ease-out" });
    ghosts.forEach((g, i) => g.f.animate([{ opacity: i ? 0.3 : 0.5, transform: `translateY(${dir * (26 + i * 20) * l3cS}px)` }, { opacity: 0, transform: `translateY(${dir * (8 + i * 6) * l3cS}px)` }], { duration: 700 + i * 150, easing: "ease-out" }));
    frMe.f.animate([{ transform: "scale(1.18)" }, { transform: "scale(1)" }], { duration: 320, easing: "ease-out" });
  };
  const SUFFIX = (n: number) => ordinalSuffix(n).toUpperCase();
  // [arcade-hud r7b] begin — rival portraits in the neighbour medallions (paw when the id has no portrait)
  const FACES = new Set(["coinbase", "cz", "dogelon", "elon", "saylor"]);
  const faceKey = new WeakMap<HTMLElement, string>();
  const setFaceImg = (fr: { f: HTMLElement }, id: string | null | undefined) => {
    const key = id && FACES.has(id.toLowerCase()) ? id.toLowerCase() : "";
    if (faceKey.get(fr.f) === key) return;
    faceKey.set(fr.f, key);
    const im = fr.f.querySelector(".im") as HTMLElement;
    im.innerHTML = key ? `<img src="${L3C_ASSET}face_${key}.png" alt="" draggable="false">` : PAW_SVG;
    fr.f.dataset.face = key || "paw";
  };
  // [arcade-hud r7b] end
  const l3cUpdate = (s: RaceSnap) => {
    if (l3cTick++ % 15 === 0) layoutL3c();
    // hide the other lanes' plates we replace (re-asserted every frame; r4/r5 also write these)
    speedSrc ??= findSpeedSrc();
    if (speedSrc) speedSrc.plate.style.visibility = "hidden";
    gateCover.style.display = "none";
    // ladder
    ladder.style.display = s.showPos ? "" : "none";
    if (s.showPos) {
      const p = s.place;
      if (lastPlace && p !== lastPlace && s.phase === "race") flashPos(p < lastPlace, Math.abs(p - lastPlace));
      if (p !== lastPlace) {
        lastPlace = p;
        if (placeHist[placeHist.length - 1] !== p) placeHist.push(p);
        while (placeHist.length > 3) placeHist.shift();
        posN.textContent = String(p);
        posN.dataset.t = String(p);
        posS.textContent = SUFFIX(p);
        posS.dataset.t = SUFFIX(p);
        frMe.rank.textContent = String(p);
        frAhead.rank.textContent = String(p - 1);
        frBehind.rank.textContent = String(p + 1);
        frAhead.f.style.display = p > 1 ? "" : "none";
        frBehind.f.style.display = p < s.field ? "" : "none";
        // [arcade-hud r7b] begin — history chips, oldest → now; hidden until there is a change to show
        const h = placeHist.slice(-3);
        strip.innerHTML = h.length < 2 ? "" : h.map((n, i) => `<em class="${i === h.length - 1 ? "now" : ""}">${n}<sup>${SUFFIX(n)}</sup></em>`).join("<i>→</i>");
        // [arcade-hud r7b] end
      }
    }
    // [arcade-hud r7b]
    if (s.showPos) {
      setFaceImg(frAhead, s.aheadId);
      setFaceImg(frBehind, s.behindId);
    }
    // items
    const face = s.rolling ? (s.rollingFace ?? "boost") : s.item;
    const icon = face ? SPIKE_ITEMS[face]?.icon : "";
    if (icon) {
      if (sphImg.getAttribute("src") !== icon) sphImg.src = icon;
      sphImg.style.display = "";
      sphMain.classList.remove("empty");
    } else {
      sphImg.style.display = "none";
      sphMain.classList.add("empty");
    }
    const extra = !s.rolling && s.item && s.usesLeft > 1 ? s.usesLeft - 1 : 0;
    sphNext.style.display = extra > 0 && icon ? "" : "none";
    if (extra > 0 && icon && sphNextImg.getAttribute("src") !== icon) sphNextImg.src = icon;
    sphCount.textContent = s.usesLeft > 1 && !s.rolling ? `×${s.usesLeft}` : "";
    // time / lap / coins
    const t = fmtRaceTime(mode === "coins" ? s.timeLeft : s.time);
    if (tmrNum.textContent !== t) tmrNum.textContent = t;
    ftLap.textContent = String(s.lap);
    ftLaps.textContent = `/${s.laps}`;
    const g = readGate();
    if (mode === "coins") {
      ftCoin.textContent = String(Math.min(s.coins, s.coinTarget));
      ftCoinOf.textContent = `/${s.coinTarget}`;
      ftCoin.className = "";
    } else if (g && g.gate > 0) {
      const have = Math.max(0, g.gate - g.boostCoinsNeeded);
      ftCoin.textContent = String(have);
      ftCoinOf.textContent = `/${g.gate}`;
      ftCoin.className = g.boostCoinsNeeded > 0 ? "lk" : "";
    } else {
      ftCoin.textContent = String(s.coins);
      ftCoinOf.textContent = "";
    }
    // speed arc (spike3d's own km/h value)
    const kmh = Number(speedSrc?.num.textContent ?? 0) || 0;
    const frac = Math.max(0, Math.min(1, kmh / 164));
    spdFill.setAttribute("stroke-dasharray", `${(frac * 100).toFixed(1)} 100`);
    spdNum.textContent = String(kmh);
    const lit = Math.round(frac * 14);
    spdTicks.forEach((ln, i) => ln.setAttribute("stroke", i <= lit ? "#ffd23a" : "#7a3c60"));
    // boost line: LOCKED (x/gate lives in the coin readout above, so no duplicate number) / READY / CD / boosting / MT
    const lab = speedSrc?.label.textContent ?? "";
    const locked = root.hasAttribute("data-boost-locked");
    const have = g && g.gate > 0 ? Math.max(0, g.gate - g.boostCoinsNeeded) : 0;
    const txt = locked ? (mode === "coins" && g ? `BOOST ${have}/${g.gate}` : "BOOST LOCKED") : lab;
    if (blab.textContent !== txt) blab.textContent = txt;
    blab.style.color = locked ? "#c9944a" : lab === "BOOST CD" ? "#b08a5a" : (speedSrc?.label.style.color || "#ffd23a");
    const f = speedSrc?.fill.style;
    bbarFill.style.width = locked && g ? `${(have / g.gate) * 100}%` : (f?.width ?? "100%");
    bbarFill.style.opacity = locked ? "0.7" : (f?.opacity || "1");
    // desktop chip
    const ready = !locked && lab === "BOOST READY";
    chipWrap.classList.toggle("ready", ready);
    chipWrap.classList.toggle("locked", locked);
    chipText.textContent = locked ? (g ? `BOOST ${have}/${g.gate} · COLLECT COINS` : "BOOST LOCKED") : ready ? "BOOST READY" : lab === "BOOST CD" ? "BOOST COOLDOWN" : lab || "BOOST";
  };
  wrong.style.color = GOLD_SOFT; // no cream/white inherited text on the WRONG WAY plate
  // Pause: UI Designer's style B ([ui-designer v2] .pz-* rules in styles.css, reused as-is, not edited).
  pause.className = "pz-screen";
  pause.style.background = "";
  pause.style.zIndex = "8"; // stays inside the race container's stack (pz-screen's 60 is for the app shell)
  pausePlate.className = "pz-panel";
  for (const k of ["background", "border", "borderRadius", "boxShadow", "padding", "color"] as const) pausePlate.style[k] = "";
  pausePlate.style.width = "min(20rem, 86vw)";
  pauseTitle.className = "pz-title";
  pauseTitle.removeAttribute("style");
  pauseTitle.textContent = "Paused";
  pauseSub.style.color = "#c88a40";
  pauseSub.style.margin = "0.35rem 0 0.9rem";
  pauseSub.style.textAlign = "center";
  const pzBtns = Array.from(pausePlate.querySelectorAll("button"));
  pzBtns.forEach((b, i) => {
    b.removeAttribute("style");
    b.className = i === 0 ? "pz-btn pz-btn-gold" : i === pzBtns.length - 1 ? "pz-btn pz-btn-dim" : "pz-btn";
    Object.assign(b.style, { display: "block", width: "100%", marginTop: i ? "0.55rem" : "0", cursor: "pointer", border: "0" });
  });
  const escHint = pausePlate.lastElementChild as HTMLElement | null;
  if (escHint && /esc/i.test(escHint.textContent ?? "")) {
    escHint.style.color = "#c88a40";
    escHint.style.textAlign = "center";
    if (opts.coarse) escHint.style.display = "none"; // no keyboard hint on touch
  }
  window.addEventListener("resize", layoutL3c);
  // [arcade-hud r7] end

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
    // [arcade-hud r5] begin
    applyGate();
    // [arcade-hud r5] end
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
    // [arcade-hud r6] begin
    update: (s: RaceSnap) => {
      update(s);
      afterUpdate();
      // [arcade-hud r7]
      l3cUpdate(s);
    },
    // [arcade-hud r6] end
    event,
    miniTurbo,
    /** [arcade-hud r3] H3: D6's wrong-way state (it owns the 1 s delay). Idempotent; call every step. */
    setWrongWay,
    /** [arcade-hud r3] Addendum G: surfaceAt zone → off-road vignette + chip. Idempotent; call every step. */
    setSurface,
    /** Pre-countdown hold (Track Mesh READY window). */
    ready: () => slam("READY", GOLD_SOFT, { hold: 450, scale: 0.8 }),
    callout: (text: string) => slam(text.toUpperCase().includes("MISS") ? "Miss" : (text.split(" ")[0] || text), GOLD_SOFT, { hold: 500, scale: 0.55 }),
    setPaused: (on: boolean) => {
      pause.style.display = on ? "grid" : "none";
    },
    /** Fade race chrome once results take over. */
    fadeOut: () => {
      gateCover.style.display = "none"; // [arcade-hud r5]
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
      // [arcade-hud r5] begin
      gateCover.remove();
      // [arcade-hud r5] end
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
