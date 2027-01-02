/** One size for the whole desk. Everything was drawn for a 1500 by 800 window; on a laptop it tucks in a little, on a big monitor it grows to match. Phones and tablets have their own layout and are left alone. */
export const fitNow = () => { const w = innerWidth, h = innerHeight; return w > 1180 ? Math.round(Math.max(0.8, Math.min(w / 1500, h / 800, 3)) * 1000) / 1000 : 1; };
let on = false;
export function fit() { if (on || typeof window === "undefined") return; on = true; const set = () => document.documentElement.style.setProperty("--z", String(fitNow())); set(); addEventListener("resize", set); }
