/**
 * How much to draw. Five levels, matched to the machine by itself:
 * 4 everything, 3 sharp, 2 laptop, 1 light, 0 lightest. The player can also pick from the menu, and ?gfx=high|low still forces it.
 */
export type Level = 0 | 1 | 2 | 3 | 4;
export type Gfx = "auto" | "smooth" | "best";
type Saved = { lvl: Level; top: Level; at: number; clean: number };
export type Look = { /** longest side drawn, in pixels */ cap: number; dpr: number; msaa: number; post: boolean; bloom: number; shadow: number; /** redraw shadows every n frames */ every: number; /** how soon far things get lighter; higher is sooner */ far: number };
export const LOOKS: Record<Level, Look> = {
  4: { cap: 2560, dpr: 1.5, msaa: 4, post: true, bloom: 2, shadow: 2048, every: 1, far: 1 },
  3: { cap: 1920, dpr: 1.25, msaa: 4, post: true, bloom: 3, shadow: 1536, every: 1, far: 1.2 },
  2: { cap: 1536, dpr: 1, msaa: 2, post: true, bloom: 4, shadow: 1024, every: 2, far: 1.6 },
  1: { cap: 1366, dpr: 1, msaa: 0, post: false, bloom: 4, shadow: 0, every: 1, far: 2.2 },
  0: { cap: 960, dpr: 1, msaa: 0, post: false, bloom: 4, shadow: 0, every: 1, far: 3 },
};
const PICK = "drr-gfx", KEEP = "drr-gfx-auto";
const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private window */ } } };
export const gfxPick = (): Gfx => { const v = store.get(PICK); return v === "smooth" || v === "best" ? v : "auto"; };
export const setGfxPick = (g: Gfx) => store.set(PICK, g);
const force = (() => { try { return new URLSearchParams(location.search).get("gfx") ?? ""; } catch { return ""; } })();

/** The graphics chip's name, asked for once. */
let chip: string | null = null;
export const gpuName = () => {
  if (chip !== null) return chip;
  try {
    const gl = document.createElement("canvas").getContext("webgl2", { powerPreference: "high-performance" });
    const x = gl?.getExtension("WEBGL_debug_renderer_info");
    chip = gl ? String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || "") : "";
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch { chip = ""; }
  return chip;
};
/** True when the browser draws with the processor because graphics acceleration is off. */
export const noGpu = () => /swiftshader|llvmpipe|softpipe|software|basic render/i.test(gpuName());
const guess = (): Level => {
  const n = gpuName();
  if (noGpu()) return 0;
  if (/nvidia|geforce|rtx|gtx|quadro|radeon (rx|pro)|\barc\b/i.test(n)) return 4;
  if (/apple/i.test(n)) return 3;
  if (/intel|uhd|iris|hd graphics|radeon|vega|mali|adreno|powervr/i.test(n)) return 2;
  return 3;
};
const read = (): Saved | null => { try { const s = JSON.parse(store.get(KEEP) ?? "") as Saved; return s && s.lvl >= 0 && s.lvl <= 4 && Date.now() - s.at < 14 * 864e5 ? s : null; } catch { return null; } };
/** The level to load a race with. */
export function startLevel(): { lvl: Level; fixed: boolean } {
  if (force === "high") return { lvl: 4, fixed: true };
  if (force === "low") return { lvl: 1, fixed: true };
  const p = gfxPick();
  if (noGpu()) return { lvl: 0, fixed: false };
  if (p === "best") return { lvl: 4, fixed: true };
  if (p === "smooth") return { lvl: 1, fixed: false };
  const s = read();
  // Two smooth races in a row earn a step up, unless that step was already too much.
  if (s) return { lvl: s.clean >= 2 && s.lvl < s.top ? ((s.lvl + 1) as Level) : s.lvl, fixed: false };
  return { lvl: guess(), fixed: false };
}

/**
 * Watches frame times and steps the level down when they stay long. Quick, because a race is short:
 * about a second of slow frames is enough, and very slow machines drop two at a time.
 */
export function governor(first: Level, fixed: boolean, set: (l: Level) => void) {
  let lvl = first, last = 0, skip = 8, win: number[] = [], span = 0, stuck = 0, before = 0, frames = 0, done = fixed, dropped = false;
  return {
    level: () => lvl,
    /** Call once for every drawn frame. */
    frame: (now: number) => {
      const ms = now - last; last = now;
      if (done || ms <= 0 || ms > 4000) return;
      if (skip > 0) { skip--; return; }
      frames++; win.push(ms); span += ms;
      if (win.length < 90 && !(win.length >= 14 && span > 1100) && !(win.length >= 5 && span > 2500)) return;
      const mid = win.sort((a, b) => a - b)[win.length >> 1]!; win = []; span = 0;
      if (before) {
        // Did the last step help? If two in a row did not, the picture is not what is slow, so give it back.
        stuck = mid > before * 0.92 ? stuck + 1 : 0; before = 0;
        if (stuck >= 2) { done = true; lvl = Math.min(first, lvl + 2) as Level; set(lvl); return; }
      }
      if (mid < 21 || lvl === 0) return;
      before = mid; dropped = true; lvl = Math.max(0, lvl - (mid > 42 ? 2 : 1)) as Level; skip = 5; set(lvl);
    },
    /** Remember how it went for the next race. */
    save: () => {
      if (fixed || frames < 900 || gfxPick() !== "auto" || noGpu()) return;
      const s = read(), top = dropped ? (Math.max(lvl, 0) as Level) : (s?.top ?? 4);
      store.set(KEEP, JSON.stringify({ lvl, top: Math.max(top, lvl) as Level, at: Date.now(), clean: dropped ? 0 : (s?.lvl === lvl ? s.clean : 0) + 1 } satisfies Saved));
    },
  };
}
