/** The garage and the missions page. Both live inside the menu, with the rocket turning on the pad behind them. */
import * as Sfx from "../audio";
import {
  type Build, doneIn, FLAMES, isDone, isFresh, isOpen, type Mission, MISSIONS, missionFor, myBuild, PAINTS, PARTS, partOf, progressOf, RANK_NEED, RANKS,
  rankOpen, type Reward, rewardName, seen, setBuild, setFlyOwn, flyOwn, type Slot, SLOTS, tuningOf,
} from "../garage";
import { button, el, pic } from "./kit";
import type { Racer } from "./roster";

export const partArt = (slot: string, id: string) => (slot === "power" && id === "pocket" ? "/hud-l3c/art-coin.webp" : `/hud-l3c/parts/${slot}-${id}.webp`);
/** Picture of a prize: the part, or a dab of the paint or flame. */
export const rewardArt = (r: Reward): HTMLElement => {
  if (r.slot !== "body" && r.slot !== "flame") return pic(partArt(r.slot, r.id));
  const d = el("i", `ga-dab ${r.slot}`), p = (r.slot === "body" ? PAINTS : FLAMES).find((x) => x.id === r.id)!;
  d.style.setProperty("--c", p.hex);
  d.style.setProperty("--k", "core" in p ? (p as (typeof FLAMES)[number]).core : p.hex);
  return d;
};
export const progressBar = (m: Mission) => {
  const n = progressOf(m), box = el("span", "ga-prog"), bar = el("i");
  bar.style.setProperty("--p", String(n / m.goal));
  box.append(bar, el("b", "", `${n}/${m.goal}`));
  return box;
};

export const GARAGE_CSS = `
.ga-dab{display:block;width:70%;aspect-ratio:1;margin:auto;border:3px solid var(--ink);border-radius:50%;background:radial-gradient(circle at 34% 28%,#ffffffb0,#fff0 34%),var(--c)}
.ga-dab.flame{border-radius:52% 52% 50% 50%/72% 72% 34% 34%;background:radial-gradient(60% 52% at 50% 76%,var(--k) 0 34%,#0000 72%),var(--c)}
.ga-prog{position:relative;display:block;height:1.35em;border:2px solid var(--ink);border-radius:6px;overflow:hidden;background:#00000055;font-size:clamp(12px,3.2cqh,15px);line-height:1.15}
.ga-prog i{position:absolute;inset:0;transform-origin:0 50%;transform:scaleX(var(--p));background:linear-gradient(180deg,#8dffb4,#27c06a)}
.ga-prog b{position:relative;display:block;text-align:center;font-weight:700;font-variant-numeric:tabular-nums;text-shadow:0 1px 0 var(--ink),0 0 4px var(--ink)}

/* the two buttons on the main menu */
.fm-shop{position:absolute;right:var(--px);bottom:calc(var(--pb) + clamp(54px,15cqh,84px));width:min(29cqw,470px);display:grid;grid-template-columns:1fr 1fr;gap:clamp(8px,1.2cqw,18px)}
.fm .fm-shop button{position:relative;isolation:isolate;min-height:clamp(62px,19cqh,112px);text-align:left;padding:6px 8px 8px clamp(12px,1.4cqw,22px);transition:transform .12s}
.fm-shop button::before{content:'';position:absolute;inset:0;z-index:-1;border:4px solid var(--ink);border-radius:15px;transform:skewX(-7deg);background:linear-gradient(155deg,var(--a),var(--b));box-shadow:0 5px 0 var(--ink),inset 0 3px 0 #ffffff60}
.fm-shop button:hover{transform:translateY(-3px)}.fm-shop button:active{transform:translateY(2px)}
.fm .fm-shop button:focus-visible{outline:none}.fm-shop button:focus-visible::before{box-shadow:0 0 0 4px #fff}
.fm-shop b{display:block;font-size:clamp(18px,min(6.4cqh,2.7cqw),36px)}
.fm-shop span{display:block;margin-top:4px;font-weight:600;font-size:clamp(12px,3.2cqh,16px);line-height:1.1;text-shadow:0 1px 0 var(--ink)}
.fm-shop em,.ga-new{position:absolute;right:-4px;top:-8px;padding:1px 9px 2px;border:3px solid var(--ink);border-radius:9px;background:var(--red);color:#fff;font:italic 900 clamp(12px,3.4cqh,16px)/1.2 Kanit,system-ui,sans-serif;transform:rotate(4deg)}

/* garage */
.fm-garage{background:linear-gradient(90deg,#160a30e0,#160a3000 50%),linear-gradient(0deg,#160a30f5 0 22%,#160a3000 52%)}
.fm-garage>.fm-head{position:relative;z-index:1}
.ga-fly{margin-left:auto;display:flex;align-items:center;gap:10px;font-weight:700;font-size:clamp(13px,3.6cqh,18px);text-shadow:0 1px 0 var(--ink),0 0 6px var(--ink)}
.ga-drag{flex:1;min-height:0;display:flex;align-items:center;touch-action:none;cursor:grab}
.ga-info{max-width:min(40cqw,560px);pointer-events:none}
.ga-info h3{font-size:min(11.5cqh,5.4cqw);color:var(--gold);line-height:.95}
.ga-info p{margin-top:.35em!important;font-weight:600;font-size:clamp(14px,4.1cqh,21px);line-height:1.2;text-shadow:0 2px 0 var(--ink),0 0 8px var(--ink)}
.ga-lock{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:2px 12px;margin-top:clamp(4px,1.6cqh,12px);padding:4px 12px 5px;width:max-content;max-width:min(44cqw,460px);border:3px solid var(--ink);border-radius:10px;background:#2a1a66ee;font-weight:600;font-size:clamp(13px,3.5cqh,17px);line-height:1.2}
.ga-lock>span:first-child>b{color:var(--gold)}.ga-lock .ga-prog{width:clamp(64px,8cqw,110px)}
.ga-info.locked p{font-size:clamp(13px,3.6cqh,21px)}.ga-info.locked h3{font-size:min(9.4cqh,4.6cqw)}.ga-info.locked .ga-bars{row-gap:clamp(1px,.6cqh,8px);margin-top:clamp(3px,1.4cqh,14px)!important}
.ga-bars{display:grid;grid-template-columns:auto minmax(0,1fr);gap:clamp(2px,1cqh,8px) 12px;align-items:center;margin-top:clamp(5px,2cqh,16px)!important;max-width:min(32cqw,400px);font-weight:600;font-size:clamp(12px,3.4cqh,17px);line-height:1.1;text-shadow:0 1px 0 var(--ink)}
.ga-bars dd{position:relative;height:clamp(9px,2.7cqh,16px);border:2px solid var(--ink);border-radius:5px;background:#ffffff2c;overflow:hidden;transform:skewX(-14deg)}
.ga-bars i{position:absolute;inset:0;transform-origin:0 50%;transition:transform .3s cubic-bezier(.3,1.3,.5,1)}
.ga-bars .hi{background:#48e07c}.ga-bars .lo{background:#ff5a45}.ga-bars .on{background:linear-gradient(180deg,#fff3a8,#ffc21e 60%)}
.ga-tabs{display:flex;gap:clamp(4px,.6cqw,10px);margin-bottom:clamp(5px,1.6cqh,12px)}
.ga-tabs button{position:relative;isolation:isolate;flex:1 1 0;min-width:0;min-height:44px;font-weight:700;font-size:clamp(13px,3.6cqh,19px);white-space:nowrap}
.ga-tabs button::before{content:'';position:absolute;inset:2px 0;z-index:-1;border:3px solid var(--ink);border-radius:10px;transform:skewX(-10deg);background:linear-gradient(180deg,#5a3ac0,#3a2290)}
.ga-tabs .on{color:var(--ink)}.ga-tabs .on::before{background:linear-gradient(180deg,#fff3a8,#ffc21e 60%,#ff9a14)}
.ga-tabs button:focus-visible{outline:none}.ga-tabs button:focus-visible::before{box-shadow:0 0 0 3px #fff}
.ga-tabs u{position:absolute;right:2px;top:-1px;width:14px;height:14px;border:3px solid var(--ink);border-radius:50%;background:var(--red)}
.ga-strip{display:flex;gap:clamp(6px,.9cqw,14px);height:clamp(84px,25cqh,150px);overflow-x:auto;scrollbar-width:none;padding:6px 8px 4px;margin:0 -8px;overscroll-behavior:contain}
.ga-strip::-webkit-scrollbar{display:none}
.fm .ga-card{position:relative;isolation:isolate;flex:1 0 clamp(96px,12.6cqw,190px);min-width:0;transition:transform .12s}
.ga-card::before{content:'';position:absolute;inset:0;z-index:-1;border:4px solid var(--ink);border-radius:13px;transform:skewX(-6deg);background:linear-gradient(160deg,#6a48d8,#331d86)}
.ga-card>img{position:absolute;left:50%;top:3%;height:76%;transform:translateX(-50%);filter:drop-shadow(0 4px 0 #160a3060)}
.ga-card span{position:absolute;inset:auto 4px 4px;text-align:center;font-weight:700;font-size:clamp(12px,3.3cqh,16px);line-height:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-shadow:0 1px 0 var(--ink),0 0 5px var(--ink)}
.ga-card.no>img{filter:brightness(0) opacity(.42)}
.ga-card.no::after{content:'';position:absolute;right:9px;top:9px;width:20px;height:20px;background:var(--gold);-webkit-mask:var(--lock) 50%/contain no-repeat;mask:var(--lock) 50%/contain no-repeat;--lock:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20'%3E%3Cpath fill-rule='evenodd' d='M5 9V6.5a5 5 0 0 1 10 0V9h1.5v9h-13V9Zm2.4 0h5.2V6.5a2.6 2.6 0 0 0-5.2 0Z'/%3E%3C/svg%3E")}
.ga-card.on::before{background:linear-gradient(160deg,#ffb52e,#e0400e);box-shadow:0 0 0 3px var(--gold)}
.ga-card.try::before{box-shadow:0 0 0 3px #fff}
.fm .ga-card:focus-visible{outline:none}.ga-card:focus-visible::before{box-shadow:0 0 0 4px #fff}
.ga-new{right:2px;top:-4px}
.ga-paint{display:grid;grid-template:1fr 1fr/minmax(0,1fr) auto;gap:4px clamp(14px,2.4cqw,40px);width:100%}
.ga-row{display:flex;align-items:center;gap:clamp(2px,.35cqw,8px)}
.ga-row>span{width:3em;flex:none;font-weight:700;font-size:clamp(13px,3.5cqh,17px);text-shadow:0 1px 0 var(--ink)}
.ga-row.fl{grid-area:1/2/3/3;display:grid;grid-template-columns:repeat(3,auto);place-items:center;align-content:center}
.fm .ga-dot{position:relative;flex:0 1 auto;width:clamp(36px,11.6cqh,60px);aspect-ratio:1;display:grid;place-items:center}
.ga-dot .ga-dab{width:78%}
.ga-dot.on .ga-dab{box-shadow:0 0 0 3px #fff}
.ga-dot.no .ga-dab{opacity:.32}
.ga-dot.no::after{content:'';position:absolute;width:42%;height:42%;background:#fff;-webkit-mask:var(--lock) 50%/contain no-repeat;mask:var(--lock) 50%/contain no-repeat;--lock:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20'%3E%3Cpath fill-rule='evenodd' d='M5 9V6.5a5 5 0 0 1 10 0V9h1.5v9h-13V9Zm2.4 0h5.2V6.5a2.6 2.6 0 0 0-5.2 0Z'/%3E%3C/svg%3E")}
.fm .ga-dot:focus-visible{outline:3px solid #fff;border-radius:50%}

/* missions */
.fm-missions{background:linear-gradient(180deg,#160a30e6,#160a30c0 40%,#160a30e6)}
.mi-sum{margin-left:auto;font-weight:700;font-size:clamp(14px,4cqh,20px);color:var(--gold);text-shadow:0 2px 0 var(--ink)}
.mi-tabs{margin:clamp(6px,2cqh,16px) 0 0!important}
.mi-tabs small{display:inline-block;margin-left:.5em;font-weight:600;opacity:.85}
.mi-note{margin:clamp(5px,1.6cqh,12px) 0!important;font-weight:600;font-size:clamp(13px,3.7cqh,18px);text-shadow:0 1px 0 var(--ink)}
.mi-grid{flex:1;min-height:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));grid-auto-rows:minmax(clamp(80px,23cqh,124px),1fr);gap:clamp(6px,1.6cqh,14px) clamp(10px,1.2cqw,18px);overflow-y:auto;scrollbar-width:none;padding:2px 8px 4px;margin:0 -4px;overscroll-behavior:contain}
.mi-grid::-webkit-scrollbar{display:none}
.fm .mi{position:relative;isolation:isolate;display:grid;grid-template-columns:clamp(54px,7cqw,96px) minmax(0,1fr);align-items:center;gap:clamp(8px,1cqw,16px);padding:6px clamp(12px,1.3cqw,20px) 6px 10px;text-align:left}
.mi::before{content:'';position:absolute;inset:0;z-index:-1;border:3px solid var(--ink);border-radius:13px;transform:skewX(-4deg);background:linear-gradient(160deg,#4a2fae,#2a1a66)}
.mi.done::before{background:linear-gradient(160deg,#ffcf3a,#f08a12)}
.mi.done{color:var(--ink)}
.mi.shut{opacity:.5}
.mi-art{position:relative;height:clamp(48px,15cqh,92px)}
.mi-art img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;filter:drop-shadow(0 3px 0 #160a3060)}
.mi-art .ga-dab{position:absolute;left:0;bottom:4px;width:62%}
.mi-art .ga-dab+.ga-dab{left:auto;right:0;bottom:auto;top:2px}
.mi-art img+.ga-dab{left:auto;right:-4px;width:46%}
.mi b.t{display:block;font-weight:700;font-size:clamp(13px,min(3.9cqh,1.75cqw),20px);line-height:1.12}
.mi small{display:block;margin:2px 0 4px;font-weight:600;font-size:clamp(12px,min(3.3cqh,1.5cqw),16px);line-height:1.1;color:var(--gold);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mi>span{min-width:0}
.mi.done small{color:#4a1a08}
.mi.done .ga-prog{display:none}
.fm .mi:focus-visible{outline:none}.mi:focus-visible::before{box-shadow:0 0 0 3px #fff}
@container gx (max-aspect-ratio:1/1){
 .fm-shop{position:static;order:1;width:100%}
 .fm-tiles{order:0}.fm-low{order:2}
 .fm-shop b{font-size:6cqw}.fm .fm-shop button{min-height:17cqw}
 .fm-garage{background:linear-gradient(180deg,#160a30e0,#160a3000 44%),linear-gradient(0deg,#160a30f5 0 30%,#160a3000 56%)}
 .fm-garage>.fm-head{flex-wrap:wrap}.ga-fly{margin-left:0}
 .ga-drag{align-items:flex-start;padding-top:14px}.ga-info{max-width:none;width:100%}.ga-info h3{font-size:10cqw}.ga-bars{max-width:none}
 .ga-tabs{flex-wrap:wrap}.ga-tabs button{flex:1 0 22%}
 .fm .ga-card{flex-basis:27cqw}.ga-strip{height:27cqw}
 .ga-strip:has(.ga-paint){height:auto}.ga-paint{grid-template:auto/1fr}.ga-row{flex-wrap:wrap}.ga-row>span{width:100%}.ga-row.fl{grid-area:auto;width:auto}.fm .ga-dot{width:13cqw}
 .mi-grid{grid-template-columns:1fr;grid-auto-rows:auto}.fm .mi{grid-template-columns:17cqw 1fr;min-height:21cqw}.mi-art{height:16cqw}.mi b.t{font-size:4.4cqw}.mi small{font-size:3.6cqw}
 .mi-tabs button{flex:1 0 45%!important}
}
`;

type Tab = Slot | "paint";
export type GarageScene = { build: (b: Build | null, racer: string) => void; face: (slot: Tab | null) => void; turn: (dx: number) => void };

export function mountGarage(o: { racer: () => Racer; scene: GarageScene | null; back: () => void }) {
  const root = el("section", "fm-garage"), head = el("header", "fm-head");
  const fly = el("div", "ga-fly"), seg = el("div", "fm-seg");
  const flyB = ([["Racer's", false], ["Mine", true]] as const).map(([name, on]) => {
    const b = button("", name, () => { setFlyOwn(on); Sfx.sfxCoin(); paint(); });
    b.setAttribute("role", "radio");
    seg.append(b);
    return [on, b] as const;
  });
  seg.setAttribute("role", "radiogroup");
  seg.setAttribute("aria-label", "Rocket to race in");
  fly.append(el("span", "", "Race in"), seg);
  head.append(button("fm-back gx-flat", "Back", o.back), el("h2", "gx-big", "Garage"), fly);
  const drag = el("div", "ga-drag"), info = el("div", "ga-info"), name = el("h3", "gx-big"), line = el("p"), lock = el("div", "ga-lock"), bars = el("dl", "ga-bars");
  const barB = ["Speed", "Pull-away", "Steering", "Drift"].map((n) => {
    const dd = el("dd"), parts = ["hi", "lo", "on"].map((c) => { const i = el("i", c); dd.append(i); return i; });
    bars.append(el("dt", "", n), dd);
    return [dd, parts] as const;
  });
  info.append(name, line, lock, bars);
  drag.append(info);
  let px = 0, held = false;
  drag.addEventListener("pointerdown", (e) => { held = true; px = e.clientX; drag.setPointerCapture(e.pointerId); });
  drag.addEventListener("pointermove", (e) => { if (!held) return; o.scene?.turn((e.clientX - px) / 130); px = e.clientX; });
  for (const n of ["pointerup", "pointercancel"]) drag.addEventListener(n, () => { held = false; });
  const foot = el("footer"), tabs = el("div", "ga-tabs"), strip = el("div", "ga-strip");
  tabs.setAttribute("role", "tablist");
  foot.append(tabs, strip);
  root.append(head, drag, foot);
  let tab: Tab = "hull";
  /** A locked part being tried on. It shows on the pad but is never fitted. */
  let trying: { slot: keyof Build; id: string } | null = null;
  const tabB = [...SLOTS, { id: "paint" as const, name: "Paint" }].map((s) => {
    const b = button("", s.name, () => { tab = s.id; trying = null; Sfx.sfxCoin(); paint(); });
    b.setAttribute("role", "tab");
    tabs.append(b);
    return [s.id, b] as const;
  });
  const choose = (slot: keyof Build, id: string) => {
    seen(slot, id);
    if (isOpen(slot as Slot, id)) { trying = null; setBuild({ [slot]: id }); if (!flyOwn()) setFlyOwn(true); Sfx.sfxItemGet(); } else { trying = { slot, id }; Sfx.sfxBump(0.2); }
    paint(false);
  };
  const paint = (scroll = true) => {
    const b = myBuild(), show: Build = trying ? { ...b, [trying.slot]: trying.id } : b;
    const own = flyOwn();
    // Changing parts means you want to see them, even while the racer's own rocket is the one you race in.
    o.scene?.build(show, o.racer().id);
    o.scene?.face(tab);
    for (const [on, x] of flyB) { x.classList.toggle("on", on === own); x.setAttribute("aria-checked", String(on === own)); }
    for (const [id, x] of tabB) {
      x.classList.toggle("on", id === tab);
      x.setAttribute("aria-selected", String(id === tab));
      x.querySelector("u")?.remove();
      const has = id === "paint" ? PAINTS.some((p) => isFresh("body", p.id)) || FLAMES.some((p) => isFresh("flame", p.id)) : PARTS.some((p) => p.slot === id && isFresh(id, p.id));
      if (has) x.append(el("u"));
    }
    const m = trying ? missionFor(trying.slot as Slot, trying.id) : undefined;
    lock.hidden = !m;
    info.classList.toggle("locked", !!m);
    if (m) {
      const t = el("span"), open = rankOpen(m.rank);
      t.append(el("b", "", "Locked. "), open ? m.text : `${RANKS[m.rank]} mission: ${m.text}`);
      lock.replaceChildren(t, ...(open ? [progressBar(m)] : []));
    }
    const was = tuningOf(o.racer(), b), now = tuningOf(o.racer(), show);
    if (tab === "paint") {
      const key = trying?.slot === "flame" || trying?.slot === "trim" ? trying.slot : "body";
      name.textContent = trying ? (key === "flame" ? FLAMES : PAINTS).find((p) => p.id === trying!.id)!.name : "Paint shop";
      line.textContent = trying ? "Just trying it on." : "Two colours for the body, one for the fire.";
    } else {
      const p = partOf(tab, show[tab])!;
      name.textContent = p.name;
      line.textContent = p.line;
    }
    // The bars show the whole rocket. Green and red are what this part adds and takes away.
    const without = tab === "paint" ? now.bars : now.bars.map((v, i) => Math.max(0, Math.min(7, v - (partOf(tab as Slot, show[tab as Slot])?.bars?.[i] ?? 0))));
    void was;
    barB.forEach(([dd, [hi, lo, on]], i) => {
      const v = now.bars[i]!, w = without[i]!, s = (x: number) => `scaleX(${(x / 7).toFixed(3)})`;
      hi!.style.transform = s(v > w ? v : 0);
      lo!.style.transform = s(v < w ? w : 0);
      on!.style.transform = s(Math.min(v, w));
      dd.setAttribute("aria-label", `${v} out of 7`);
    });
    if (tab === "paint") {
      const dots = (key: "body" | "trim" | "flame", label: string) => {
        const row = el("div", `ga-row${key === "flame" ? " fl" : ""}`);
        row.append(el("span", "", label));
        for (const p of key === "flame" ? FLAMES : PAINTS) {
          const open = isOpen(key, p.id), x = button(`ga-dot${show[key] === p.id ? " on" : ""}${open ? "" : " no"}`, "", () => choose(key, p.id));
          x.setAttribute("aria-label", `${label}: ${p.name}${open ? "" : ", locked"}`);
          x.append(rewardArt({ slot: key === "flame" ? "flame" : "body", id: p.id }));
          row.append(x);
        }
        return row;
      };
      const box = el("div", "ga-paint");
      box.append(dots("body", "Main"), dots("flame", "Flame"), dots("trim", "Trim"));
      strip.replaceChildren(box);
      return;
    }
    const slot = tab, at = strip.scrollLeft;
    let hot: HTMLElement | null = null;
    strip.replaceChildren(...PARTS.filter((p) => p.slot === slot).map((p) => {
      const open = isOpen(slot, p.id), x = button(`ga-card${b[slot] === p.id ? " on" : ""}${trying?.id === p.id ? " try" : ""}${open ? "" : " no"}`, "", () => choose(slot, p.id));
      x.setAttribute("aria-label", `${p.name}${open ? "" : ", locked"}`);
      if (p.id !== "none") x.append(pic(partArt(slot, p.id)));
      x.append(el("span", "", p.name));
      if (isFresh(slot, p.id)) x.append(el("em", "ga-new", "New"));
      if (b[slot] === p.id) hot = x;
      return x;
    }));
    strip.scrollLeft = scroll && hot ? (hot as HTMLElement).offsetLeft - strip.clientWidth / 2 + (hot as HTMLElement).offsetWidth / 2 : at;
  };
  return {
    root,
    open: (at?: Reward) => { trying = null; if (at) { tab = at.slot === "body" || at.slot === "flame" ? "paint" : at.slot; } paint(); },
    step: (d: number) => {
      if (tab === "paint") return;
      const list = PARTS.filter((p) => p.slot === tab), cur = trying?.slot === tab ? trying.id : myBuild()[tab];
      choose(tab, list[(list.findIndex((p) => p.id === cur) + d + list.length) % list.length]!.id);
    },
  };
}

export function mountMissions(o: { back: () => void; toGarage: (r: Reward) => void }) {
  const root = el("section", "fm-missions"), head = el("header", "fm-head"), sum = el("span", "mi-sum");
  head.append(button("fm-back gx-flat", "Back", o.back), el("h2", "gx-big", "Missions"), sum);
  const tabs = el("div", "ga-tabs mi-tabs"), note = el("p", "mi-note"), grid = el("div", "mi-grid");
  tabs.setAttribute("role", "tablist");
  root.append(head, tabs, note, grid);
  let rank = 0;
  const tabB = RANKS.map((n, i) => { const b = button("", "", () => { rank = i; Sfx.sfxCoin(); paint(); }); b.setAttribute("role", "tab"); tabs.append(b); void n; return b; });
  const paint = () => {
    sum.textContent = `${MISSIONS.filter((m) => isDone(m.id)).length} of ${MISSIONS.length} done`;
    tabB.forEach((b, i) => {
      b.replaceChildren(RANKS[i]!, el("small", "", rankOpen(i) ? `${doneIn(i)}/9` : "locked"));
      b.classList.toggle("on", i === rank);
      b.setAttribute("aria-selected", String(i === rank));
    });
    const open = rankOpen(rank), next = rank + 1 < RANKS.length && open && !rankOpen(rank + 1) ? RANK_NEED - doneIn(rank) : 0;
    note.textContent = !open ? `Finish ${RANK_NEED} ${RANKS[rank - 1]} missions to open these.` : next > 0 ? `${next} more to open ${RANKS[rank + 1]}. Every mission you finish unlocks something for your rocket.` : "Every mission you finish unlocks something for your rocket.";
    const list = MISSIONS.filter((m) => m.rank === rank);
    grid.replaceChildren(...list.map((m) => {
      const done = isDone(m.id), b = button(`mi${done ? " done" : ""}${open ? "" : " shut"}`, "", () => { Sfx.sfxCoin(); o.toGarage(m.gives[0]!); });
      const art = el("span", "mi-art"), words = el("span");
      art.append(...m.gives.map(rewardArt));
      words.append(el("b", "t", m.text), el("small", "", done ? `Unlocked: ${m.gives.map(rewardName).join(" and ")}` : m.gives.map(rewardName).join(", ")), progressBar(m));
      b.append(art, words);
      return b;
    }));
    grid.scrollTop = 0;
  };
  return { root, open: () => { rank = RANKS.filter((_, i) => rankOpen(i)).length - 1; paint(); }, step: (d: number) => { rank = (rank + d + RANKS.length) % RANKS.length; paint(); } };
}
