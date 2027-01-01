/** A small television that plays one official video from start to finish, with its own remote. */
import { type Moment, playerOf } from "../history";
import { Remote, clockOf } from "../tv-remote";
const el = <K extends keyof HTMLElementTagNameMap>(t: K, c = "", s = "") => { const e = document.createElement(t); if (c) e.className = c; if (s) e.textContent = s; return e; };
export function telly(m: Moment, onClose: () => void, more?: HTMLElement) {
  const t = el("section", "xp-tv"), f = el("iframe"), foot = el("div", "xp-tvfoot"), a = el("a", "", "Open on YouTube"), tube = el("div", "xp-tube"), bar = el("div", "xp-remote"), line = el("input"), time = el("span", "", "0:00");
  const key = (text: string, label: string, go: () => void, c = "") => { const b = el("button", c, text); b.type = "button"; b.setAttribute("aria-label", label); b.addEventListener("click", go); bar.append(b); return b; };
  t.setAttribute("aria-label", "Television"); f.src = playerOf(m, false, true); f.title = m.title; f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen"; f.allowFullscreen = true;
  const r = new Remote((s) => { if (!t.isConnected && s.ready) { r.drop(); return; } play.textContent = s.paused ? "Play" : "Pause"; line.disabled = !s.len || s.live; line.max = String(Math.max(1, s.len)); if (document.activeElement !== line || !held) line.value = String(s.at); time.textContent = s.live ? "Live" : s.len ? `${clockOf(s.at)} / ${clockOf(s.len)}` : "0:00"; });
  let held = false; f.addEventListener("load", () => r.aim(f));
  key("Rewind", "Rewind 10 seconds", () => r.skip(-10)); const play = key("Pause", "Pause or play", () => r.toggle(), "go"); key("Forward", "Fast forward 10 seconds", () => r.skip(10)); key("Turn off", "Turn the TV off", () => { r.drop(); onClose(); }, "off");
  line.type = "range"; line.min = "0"; line.step = "1"; line.value = "0"; line.setAttribute("aria-label", "Place in the video"); line.addEventListener("input", () => { held = true; }); line.addEventListener("change", () => { held = false; r.seek(+line.value); });
  const where = el("div", "xp-where"); where.append(line, time);
  a.href = `https://www.youtube.com/watch?v=${m.yt}`; a.target = "_blank"; a.rel = "noopener"; tube.append(f); foot.append(el("b", "", `${m.year}: ${m.title}`), el("span", "", `Video: ${m.who}`), a); if (more) foot.append(more); t.append(tube, where, bar, foot); return t;
}
