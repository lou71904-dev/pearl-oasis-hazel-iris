import { feat } from "../garage";
/** The look every screen outside the race shares: colours, buttons, plates, outlined type. Sizes follow the screen's own box. */
export const KIT_CSS = `
.gx{position:absolute;inset:0;overflow:hidden;container:gx/size;color:#fff6e0;font:500 16px/1.3 Kanit,system-ui,sans-serif;--ink:#160a30;--gold:#ffc21e;--org:#ff7a14;--red:#e8321a;--sky:#2f8bff;--cream:#fff6e0;--plate:#1a0d3ae0;--px:max(clamp(14px,3cqw,54px),env(safe-area-inset-left),env(safe-area-inset-right));--pt:max(clamp(10px,3cqh,30px),env(safe-area-inset-top));--pb:max(clamp(10px,3.2cqh,30px),env(safe-area-inset-bottom));user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;background:#160a30}
.gx *{box-sizing:border-box}
.gx [hidden]{display:none!important}
.gx h1,.gx h2,.gx h3,.gx p,.gx ol,.gx dl,.gx dd{margin:0;padding:0;list-style:none}
.gx button{font:inherit;color:inherit;border:0;background:none;padding:0;margin:0;cursor:pointer;touch-action:manipulation}
.gx img{-webkit-user-drag:none}
.gx-big{font-family:Kanit,system-ui,sans-serif;font-weight:900;font-style:italic;line-height:.9;letter-spacing:-.02em;-webkit-text-stroke:.17em var(--ink);paint-order:stroke fill;text-shadow:0 .07em 0 var(--ink)}
.gx-go{position:relative;isolation:isolate;flex:none;display:inline-grid;place-items:center;min-height:clamp(50px,14cqh,78px);padding:0 clamp(24px,3.6cqw,54px)!important;font:italic 900 clamp(20px,6.2cqh,34px)/1 Kanit,system-ui,sans-serif!important;color:var(--ink)!important;white-space:nowrap;transition:transform .09s}
.gx-go::before{content:'';position:absolute;inset:0 0 6px;z-index:-1;border:4px solid var(--ink);border-radius:14px;transform:skewX(-10deg);background:linear-gradient(180deg,#fff3a8,#ffd63a 26%,#ffb31c 62%,#ff8a12);box-shadow:0 6px 0 var(--ink),inset 0 3px 0 #ffffffa0,inset 0 -5px 0 #d85a0650;transition:filter .12s}
.gx-go:hover::before{filter:brightness(1.08) saturate(1.1)}
.gx-go:active{transform:translateY(4px)}
.gx-go:focus-visible{outline:none}.gx-go:focus-visible::before{box-shadow:0 6px 0 var(--ink),0 0 0 4px #fff,inset 0 3px 0 #ffffffa0}
.gx-flat{position:relative;isolation:isolate;min-height:44px;padding:0 20px!important;font-weight:700!important;font-size:clamp(14px,4cqh,19px)!important;color:var(--cream)!important;white-space:nowrap}
.gx-flat::before{content:'';position:absolute;inset:0;z-index:-1;border:3px solid var(--ink);border-radius:11px;transform:skewX(-10deg);background:linear-gradient(180deg,#5a3ac0,#3a2290);box-shadow:inset 0 2px 0 #ffffff45}
.gx-flat:hover::before{filter:brightness(1.2)}
.gx-flat:active{transform:translateY(2px)}
.gx-flat:focus-visible{outline:none}.gx-flat:focus-visible::before{box-shadow:0 0 0 3px #fff}
/* Moving rows of dots behind the menus. */
.gx-dots{position:absolute;inset:-30%;pointer-events:none;background:radial-gradient(circle,#ffffff 0 22%,#0000 24%) 0 0/26px 26px;opacity:.07;transform:rotate(-14deg);animation:gx-dots 3.2s linear infinite}
@keyframes gx-dots{to{background-position:52px 26px}}
/* Bars that sweep the screen between pages. */
.gx-wipe{position:absolute;inset:0;z-index:40;pointer-events:none;overflow:hidden}
.gx-wipe i{position:absolute;top:-10%;bottom:-10%;left:0;width:135%;transform:translateX(-125%) skewX(-18deg);animation:gx-wipe .62s cubic-bezier(.6,0,.35,1) both}
.gx-wipe i:nth-child(1){background:var(--gold)}.gx-wipe i:nth-child(2){background:var(--red);animation-delay:.05s}.gx-wipe i:nth-child(3){background:var(--ink);animation-delay:.1s}
@keyframes gx-wipe{0%{transform:translateX(-125%) skewX(-18deg)}48%,54%{transform:translateX(-13%) skewX(-18deg)}100%{transform:translateX(112%) skewX(-18deg)}}
@media(prefers-reduced-motion:reduce){.gx *,.gx *::before{animation:none!important;transition:none!important}.gx-wipe{display:none}}
`;
export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
export const pic = (src: string, cls = "") => {
  const i = el("img", cls);
  i.src = src;
  i.alt = "";
  i.draggable = false;
  return i;
};
export const button = (cls: string, text: string, onClick: () => void) => {
  const b = el("button", cls, text);
  b.type = "button";
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    onClick();
  });
  return b;
};
export const nth = (n: number) => `${n}${["th", "st", "nd", "rd"][n % 10 < 4 && ~~(n / 10) !== 1 ? n % 10 : 0]}`;
export const trackArt = (id: string, small = false) => `/hud-l3c/track-${id}${small ? "-s" : ""}.jpg`;
export const faceArt = (id: string) => `/hud-l3c/face_${id}.png`;
export const shipArt = (id: string) => `/hud-l3c/ship-${id}.webp`;
/** Runs `swap` behind a sweep of colour. */
export const wipe = (root: HTMLElement, swap: () => void) => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return swap();
  const w = el("div", "gx-wipe");
  w.append(el("i"), el("i"), el("i"));
  root.append(w);
  window.setTimeout(swap, 340);
  window.setTimeout(() => w.remove(), 800);
};

/** Best finish in each cup, 1 to 3. */
const KEY = "drr-cups";
export const cupWins = (): Record<string, number> => {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, number>; } catch { return {}; }
};
export const saveCup = (id: string, place: number) => {
  if (place === 1) feat("cup", 1, id);
  const w = cupWins();
  if (place > 3 || (w[id] ?? 9) <= place) return;
  w[id] = place;
  try { localStorage.setItem(KEY, JSON.stringify(w)); } catch { /* private window */ }
};
