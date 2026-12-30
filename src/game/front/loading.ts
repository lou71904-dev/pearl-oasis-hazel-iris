/** The screen between the menu and the grid: the track, its map, who is racing, and a tip. */
import { MAPS } from "./maps";
import { button, el, faceArt, KIT_CSS, pic, shipArt, trackArt } from "./kit";
import { pickedRacer, RACERS, TRACK_LIST } from "./roster";

const CSS = `
.ld{z-index:55}
.ld-photo{position:absolute;inset:-4%;background:50%/cover;animation:ld-push 14s ease-out both}
@keyframes ld-push{from{transform:scale(1.14) translateX(2%)}to{transform:scale(1)}}
.ld::after{content:'';position:absolute;inset:0;background:linear-gradient(180deg,#160a30c0,#160a3000 32%),linear-gradient(0deg,#160a30f5 6%,#160a3090 30%,#160a3000 56%),linear-gradient(90deg,#160a30a0,#160a3000 60%)}
.ld-in{position:absolute;inset:0;z-index:2;padding:var(--pt) var(--px) var(--pb);display:flex;flex-direction:column}
.ld-kick{font-weight:700;font-size:clamp(14px,4.4cqh,24px);color:var(--gold);text-shadow:0 2px 0 var(--ink)}
.ld h1{font-size:min(30cqh,13cqw);animation:ld-in .5s cubic-bezier(.2,1.3,.4,1) both}
@keyframes ld-in{from{transform:translateX(-60%) skewX(-20deg);opacity:0}}
.ld-line{font-size:clamp(15px,4.6cqh,24px);text-shadow:0 2px 6px var(--ink);animation:ld-in .5s .08s cubic-bezier(.2,1.2,.4,1) both}
.ld-map{position:absolute;right:var(--px);top:var(--pt);height:min(46cqh,34cqw);aspect-ratio:1;overflow:visible;fill:none;stroke-linejoin:round}
.ld-map .u{stroke:var(--ink);stroke-width:11}.ld-map .l{stroke:#fff;stroke-width:4.6;stroke-dasharray:1;animation:ld-draw 1.6s ease-out both}
.ld-map circle{fill:var(--gold);stroke:var(--ink);stroke-width:2}
@keyframes ld-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
.ld-low{margin-top:auto;display:grid;gap:clamp(6px,2.4cqh,18px)}
.ld-row{display:flex;align-items:flex-end;justify-content:space-between;gap:20px}
.ld-tip{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:0 12px;min-height:clamp(46px,14cqh,84px);max-width:min(620px,58cqw)}
.ld-tip img{height:clamp(46px,15cqh,88px);width:clamp(46px,15cqh,88px);object-fit:contain;filter:drop-shadow(0 4px 0 #160a30a0)}
.ld-tip b{display:block;font-weight:900;font-style:italic;font-size:clamp(16px,5cqh,27px);line-height:1.05;color:var(--gold);text-shadow:0 2px 0 var(--ink)}
.ld-tip span{font-size:clamp(13px,3.8cqh,19px);line-height:1.2;text-shadow:0 1px 4px var(--ink)}
.ld-tip.new>*{animation:ld-tip .35s ease-out both}
@keyframes ld-tip{from{opacity:0;transform:translateY(10px)}}
.ld-faces{display:flex}
.ld-faces span{position:relative;width:clamp(26px,8.4cqh,54px);height:clamp(30px,9.6cqh,62px);margin-left:-3px;overflow:hidden;border:2px solid var(--ink);transform:skewX(-10deg);background:var(--c)}
.ld-faces img{position:absolute;left:50%;bottom:-2%;height:112%;transform:translateX(-50%) skewX(10deg)}
.ld-faces .me{outline:3px solid #fff;z-index:1}
.ld-road{position:relative;height:clamp(16px,5cqh,28px);border:4px solid var(--ink);border-radius:9px;transform:skewX(-10deg);background:repeating-linear-gradient(90deg,#fff6e038 0 22px,#0000 22px 44px) 0 50%/100% 3px no-repeat,#2a1a52;box-shadow:0 4px 0 #160a30}
.ld-road i{position:absolute;inset:0 auto 0 0;width:var(--p);border-radius:4px;background:linear-gradient(180deg,#fff0a0,#ffc21e 35%,#ff7a14);transition:width .3s}
.ld-road::after{content:'';position:absolute;right:0;top:0;bottom:0;width:22px;background:repeating-conic-gradient(#fff 0 25%,#160a30 0 50%) 0 0/11px 11px}
.ld-road img{position:absolute;left:var(--p);bottom:-30%;height:clamp(46px,16cqh,96px);transform:translateX(-62%) skewX(10deg);transition:left .3s;animation:ld-bob .32s ease-in-out infinite alternate}
@keyframes ld-bob{from{margin-bottom:0}to{margin-bottom:4px}}
.ld-what{display:flex;justify-content:space-between;font-weight:600;font-size:clamp(13px,3.6cqh,18px);font-variant-numeric:tabular-nums}
.ld-acts{display:flex;gap:12px;flex-wrap:wrap}
@container gx (max-aspect-ratio:1/1){.ld h1{font-size:18cqw}.ld-map{top:auto;bottom:46cqh;right:50%;transform:translateX(50%);height:62cqw}.ld-row{flex-direction:column;align-items:flex-start}.ld-tip{max-width:none}}
`;
const I = (id: string) => `/sprites/items-spike/${id}.png?v=2`;
const TIPS: [string, string, string][] = [
  [I("magnet"), "Red Magnet", "Locks on to the racer ahead. You speed up and they slow down."],
  [I("hunter"), "Blue Hound", "Always runs down whoever is in first."],
  [I("laser"), "Paw Rockets", "Three shots, and each one chases the racer in front."],
  [I("mine"), "Grumpy Bomb", "Drop it behind you on a narrow bit of road."],
  [I("flare"), "Meteor Shower", "Hits everyone ahead of you. It only turns up at the back of the pack."],
  [I("warp"), "Warp Gate", "Three seconds of top speed, and nothing can hit you."],
  [I("shield"), "Dome Shield", "Blocks every hit until it runs out."],
  [I("bone"), "Bone Toss", "Hold a turn to throw it sideways, or brake to throw it back."],
  [I("bark"), "Big Bark", "One loud woof shakes the racer in front off their line."],
  [I("emp"), "Blackout", "Lightning for everyone near you. Save it for a crowd."],
  ["/hud-l3c/art-coin.webp?v=2", "Coins", "Five coins charge your boost."],
  ["", "Drift turbo", "Hold a drift until the sparks turn pink, then let go."],
  ["", "Tricks", "Tap Drift as you leave a ramp and you land with a turbo."],
  ["", "Fast start", "Press go on the last count, not before it."],
];

export type LoadingHandle = { set: (ratio: number, label: string) => void; fail: (message: string, acts: { label: string; onClick: () => void }[]) => void; dispose: () => void };
export function mountLoading(host: HTMLElement, o: { theme: string; kicker: string; solo?: boolean }): LoadingHandle {
  const t = TRACK_LIST.find((x) => x.id === o.theme) ?? TRACK_LIST[0]!, me = pickedRacer();
  const root = el("div", "gx ld");
  const style = el("style");
  style.textContent = KIT_CSS + CSS;
  const photo = el("div", "ld-photo");
  photo.style.backgroundImage = `url(${trackArt(t.id)})`;
  const box = el("div", "ld-in");
  const map = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  map.setAttribute("class", "ld-map");
  map.setAttribute("viewBox", "-8 -8 116 116");
  map.setAttribute("aria-hidden", "true");
  const p = MAPS[t.id];
  if (p) { const d = `M${p.map(([x, y]) => `${x} ${y}`).join("L")}Z`; map.innerHTML = `<path class="u" d="${d}"/><path class="l" pathLength="1" d="${d}"/><circle cx="${p[0]![0]}" cy="${p[0]![1]}" r="5"/>`; }
  const tip = el("div", "ld-tip"), icon = pic(""), words = el("div");
  tip.append(icon, words);
  let at = Math.floor(Math.random() * TIPS.length);
  const nextTip = () => {
    const [src, name, text] = TIPS[(at = (at + 1) % TIPS.length)]!;
    icon.src = src || shipArt(me.id);
    words.replaceChildren(el("b", "", name), el("span", "", text));
    tip.classList.remove("new");
    void tip.offsetWidth;
    tip.classList.add("new");
  };
  nextTip();
  const timer = window.setInterval(nextTip, 4200);
  const faces = el("div", "ld-faces");
  if (!o.solo) for (const r of RACERS) { const s = el("span", r.id === me.id ? "me" : ""); s.style.setProperty("--c", r.color); s.append(pic(faceArt(r.id))); faces.append(s); }
  const row = el("div", "ld-row");
  row.append(tip, faces);
  const road = el("div", "ld-road");
  road.append(el("i"), pic(shipArt(me.id)));
  const what = el("div", "ld-what"), say = el("span", "", "Getting ready"), pct = el("span", "", "0%");
  say.setAttribute("role", "status");
  what.append(say, pct);
  const low = el("div", "ld-low");
  low.append(row, road, what);
  box.append(el("p", "ld-kick", o.kicker), el("h1", "gx-big", t.name), el("p", "ld-line", t.line), low);
  root.append(style, photo, map, box);
  map.style.zIndex = "2";
  host.append(root);
  let shown = 0;
  return {
    set: (ratio, label) => {
      shown = Math.max(shown, Math.min(1, ratio));
      root.style.setProperty("--p", `${(6 + shown * 90).toFixed(1)}%`);
      say.textContent = label;
      pct.textContent = `${Math.round(shown * 100)}%`;
    },
    fail: (message, acts) => {
      say.textContent = message;
      pct.textContent = "";
      const a = el("div", "ld-acts");
      acts.forEach((x, i) => a.append(button(i ? "gx-flat" : "gx-go", x.label, x.onClick)));
      low.querySelector(".ld-acts")?.remove();
      low.append(a);
    },
    dispose: () => { window.clearInterval(timer); root.remove(); },
  };
}
