/** A small television that plays one official video, with a button for the next. */
import { type Moment, playerOf } from "../history";
const el = <K extends keyof HTMLElementTagNameMap>(t: K, c = "", s = "") => { const e = document.createElement(t); if (c) e.className = c; if (s) e.textContent = s; return e; };
export function telly(m: Moment, onClose: () => void, more?: HTMLElement) {
  const t = el("section", "xp-tv"), f = el("iframe"), x = el("button", "xp-x", "Close"), foot = el("div", "xp-tvfoot"), a = el("a", "", "Open on YouTube"), tube = el("div", "xp-tube");
  t.setAttribute("aria-label", "Television"); f.src = playerOf(m, false, true); f.title = m.title; f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen"; x.type = "button"; x.addEventListener("click", onClose);
  a.href = `https://www.youtube.com/watch?v=${m.yt}`; a.target = "_blank"; a.rel = "noopener"; tube.append(f); foot.append(el("b", "", `${m.year}: ${m.title}`), el("span", "", `Video: ${m.who}`), a); if (more) foot.append(more); t.append(x, tube, foot); return t;
}
