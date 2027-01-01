/** Talking to somebody: what they say, and what you can say back. */
import type { Folk } from "./cast";
const el = <K extends keyof HTMLElementTagNameMap>(t: K, c = "", s = "") => { const e = document.createElement(t); if (c) e.className = c; if (s) e.textContent = s; return e; };
export type Extra = { label: string; on: () => string };
export class Chat {
  readonly root = el("section", "xp-talk"); private words = el("p"); private row = el("div", "xp-says"); private t = 0; private end = 0; private asked = new Set<string>();
  constructor(readonly folk: Folk, private extras: Extra[], private speak: (on: boolean, big?: boolean) => void, private bye: () => void) {
    const head = el("header"), x = el("button", "xp-x", "Leave"); x.type = "button"; x.addEventListener("click", () => this.leave()); head.append(el("b", "", folk.name), el("span", "", folk.job), x); this.words.setAttribute("aria-live", "polite"); this.root.setAttribute("aria-label", `Talking to ${folk.name}`); this.root.append(head, this.words, this.row); this.say(folk.hello); this.paint();
  }
  /** Words arrive as they are spoken. Tap to have them all at once. */
  say(s: string) { clearInterval(this.t); clearTimeout(this.end); const quick = matchMedia("(prefers-reduced-motion:reduce)").matches; let i = quick ? s.length : 0; this.speak(true, /!/.test(s)); this.words.textContent = s.slice(0, i); this.words.onclick = () => { i = s.length; }; this.t = window.setInterval(() => { i = Math.min(s.length, i + 2); this.words.textContent = s.slice(0, i); if (i >= s.length) { clearInterval(this.t); this.end = window.setTimeout(() => this.speak(false), 500); } }, 34); }
  private paint() {
    const b = (t: string, on: () => void, c = "") => { const q = el("button", c, t); q.type = "button"; q.addEventListener("click", on); return q; };
    this.row.replaceChildren(...this.folk.asks.map(([q, a]) => b(q, () => { this.asked.add(q); this.say(a); this.paint(); }, this.asked.has(q) ? "old" : "")), ...this.extras.map((x) => b(x.label, () => { const s = x.on(); if (s) this.say(s); }, "do")), b("Bye!", () => this.leave(), "old"));
  }
  leave() { if (!this.root.isConnected) return; this.say(this.folk.bye); this.row.replaceChildren(); window.setTimeout(() => this.bye(), 1500); }
  dispose() { clearInterval(this.t); clearTimeout(this.end); this.root.remove(); }
}
/** A picture of you and a friend, in a Dogelon frame, ready to keep. */
export function snapshot(src: HTMLCanvasElement, face: string, text: string, host: HTMLElement) {
  const W = 1200, H = 900, c = el("canvas"); c.width = W; c.height = H + 190; const g = c.getContext("2d")!; g.fillStyle = "#fff8ea"; g.fillRect(0, 0, c.width, c.height); const k = Math.max((W - 80) / src.width, (H - 60) / src.height), w = (W - 80) / k, h = (H - 60) / k; g.drawImage(src, (src.width - w) / 2, (src.height - h) / 2, w, h, 40, 40, W - 80, H - 60);
  const box = el("figure", "xp-snap"), im = el("img"), row = el("div"), keep = el("a", "", "Save picture"), x = el("button", "", "Close"); im.alt = text; x.type = "button"; x.addEventListener("click", () => box.remove()); row.append(keep, x);
  const done = () => { g.fillStyle = "#3a1a0c"; g.textBaseline = "middle"; g.font = '400 54px "Righteous", "Trebuchet MS", sans-serif'; g.fillText("Dogelon", 190, H + 60); g.font = '600 32px "Trebuchet MS", sans-serif'; g.fillText(text, 190, H + 118, W - 230); im.src = keep.href = c.toDataURL("image/jpeg", 0.92); keep.download = "dogelon-picture.jpg"; box.append(im, row); host.append(box); };
  const f = new Image(); f.onload = () => { const q = 128 / Math.max(f.width, f.height); g.drawImage(f, 44, H + 22, f.width * q, f.height * q); done(); }; f.onerror = done; f.src = face;
}
