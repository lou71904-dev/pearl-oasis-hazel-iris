/** The board after a race. Finishing order first, then the cup table with everyone sliding to their new place. */
import * as Sfx from "../audio";
import { formatRaceTime } from "../spikeTrack";
import { saveLine } from "./progress";
import { onStatus } from "../save";
import { flyOwn, movedMissions, partOf, progressOf, type Reward, rewardName, setBuild, setFlyOwn, seen, takeNews } from "../garage";
import { GARAGE_CSS, progressBar, rewardArt } from "./garage";
import { button, el, faceArt, KIT_CSS, nth, pic, shipArt, trackArt } from "./kit";
import { pickedRacer, RACERS, racerOf, TRACK_LIST } from "./roster";

const CSS = `
.rs{z-index:60}
.rs-photo{position:absolute;inset:0;background:50%/cover;filter:saturate(1.15)}
.rs::after{content:'';position:absolute;inset:0;background:linear-gradient(100deg,#160a30f0 0 34%,#160a3090 34.2% 100%)}
.rs-in{position:absolute;inset:0;z-index:2;padding:var(--pt) var(--px) var(--pb);display:grid;grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr);gap:clamp(14px,3cqw,54px)}
.rs-me{position:relative;display:flex;flex-direction:column;min-width:0;min-height:0}
.rs-kick{font-weight:700;font-size:clamp(13px,4cqh,22px);color:var(--gold);line-height:1.15}
.rs-place{font-size:min(38cqh,15cqw);color:var(--pc);animation:rs-slam .5s .1s cubic-bezier(.2,1.5,.4,1) both;white-space:nowrap}
.rs-place small{font-size:.44em;letter-spacing:0}
.rs-place.long{font-size:min(18cqh,5.9cqw)}
@keyframes rs-slam{from{transform:scale(2.6) rotate(-9deg);opacity:0}}
.rs-times{font-size:clamp(13px,4cqh,21px);line-height:1.3;font-variant-numeric:tabular-nums}
.rs-times b{color:var(--gold)}
.rs-art{position:relative;flex:1;min-height:0;margin:4px 0 8px}
.rs-art img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;object-position:0 50%;animation:rs-fly .7s .25s cubic-bezier(.2,1.2,.4,1) both;filter:drop-shadow(0 8px 0 #160a3060)}
@keyframes rs-fly{from{transform:translate(-70%,30%) rotate(-14deg);opacity:0}}
.rs-art.rs-miss{display:flex;flex-direction:column;justify-content:center;gap:clamp(3px,1.2cqh,10px);overflow:hidden}
.rs-miss div{display:grid;grid-template-columns:minmax(0,1fr) clamp(70px,9cqw,130px);align-items:center;gap:10px;font-weight:600;font-size:clamp(12px,3.4cqh,17px);line-height:1.1}
.rs-won{position:absolute;inset:0;z-index:5;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:clamp(10px,3.6cqh,30px);padding:var(--pt) var(--px) var(--pb);background:#160a30e8;animation:rs-in .25s both}
@keyframes rs-in{from{opacity:0}}
.rs-won h2{font-size:min(15cqh,9cqw);color:var(--gold);animation:rs-slam .45s cubic-bezier(.2,1.5,.4,1) both}
.rs-cards{display:flex;justify-content:safe center;gap:clamp(8px,1.4cqw,20px);max-width:100%;overflow-x:auto;scrollbar-width:none;padding:6px}
.rs-card{position:relative;isolation:isolate;flex:0 0 clamp(140px,18cqw,250px);display:flex;flex-direction:column;align-items:center;padding:8px 12px 12px;text-align:center;animation:rs-slam .45s calc(.15s + var(--i)*.09s) cubic-bezier(.2,1.5,.4,1) both}
.rs-card::before{content:'';position:absolute;inset:0;z-index:-1;border:4px solid var(--ink);border-radius:15px;background:linear-gradient(160deg,#7a55ea,#38208e);box-shadow:0 0 0 3px var(--gold)}
.rs-card img,.rs-card .ga-dab{height:clamp(66px,23cqh,150px);width:auto;margin:4px auto}
.rs-card b{font-weight:900;font-style:italic;font-size:clamp(16px,5cqh,26px);line-height:1.05}
.rs-card span{margin-top:3px;font-weight:600;font-size:clamp(12px,3.4cqh,16px);line-height:1.15}
.rs-acts{display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px}
.rs-kept{align-self:center;font-weight:600;font-size:clamp(12px,3.3cqh,16px);color:#d9ccff;text-shadow:0 1px 0 var(--ink)}
.rs-side{position:relative;min-width:0;min-height:0;display:flex;flex-direction:column;gap:clamp(4px,1.4cqh,10px)}
.rs-title{display:flex;align-items:baseline;justify-content:space-between;font-weight:900;font-style:italic;font-size:clamp(17px,5.4cqh,30px);line-height:1;text-shadow:0 2px 0 var(--ink)}
.rs-title small{font-weight:600;font-style:normal;font-size:.62em;color:#cdbcf2}
.rs-list{position:relative;flex:1;min-height:0;max-height:calc(var(--n)*58px)}
.rs-row{position:absolute;left:0;right:0;top:calc(var(--i)*100%/var(--n));height:calc(100%/var(--n) - 4px);display:grid;grid-template-columns:2.1em 2.5em minmax(0,1fr) auto minmax(4.6em,auto);align-items:center;column-gap:clamp(4px,1cqw,14px);padding:0 clamp(10px,1.8cqw,26px) 0 0;font-size:clamp(14px,min(4.6cqh,2.5cqw),24px);transition:top .75s cubic-bezier(.6,0,.2,1);animation:rs-row .42s calc(.12s + var(--i0)*.055s) cubic-bezier(.2,1.1,.4,1) both;isolation:isolate}
.rs-row::before{content:'';position:absolute;inset:0;z-index:-1;border:3px solid var(--ink);border-radius:9px;transform:skewX(-10deg);background:linear-gradient(180deg,#3b2589,#2a1a66)}
.rs-row.me::before{background:linear-gradient(180deg,#ffe25a,#ffb31c 60%,#ff8a12);box-shadow:0 0 0 2px #fff}
.rs-row.me{color:var(--ink);font-weight:700;z-index:2}
@keyframes rs-row{from{transform:translateX(70%);opacity:0}}
.rs-n{font-weight:900;font-style:italic;font-size:1.22em;text-align:center}
.rs-row[data-m="1"] .rs-n{color:#ffd63a}.rs-row[data-m="2"] .rs-n{color:#dfe8f6}.rs-row[data-m="3"] .rs-n{color:#ffab6a}.rs-row.me .rs-n{color:var(--ink)!important}
.rs-face{position:relative;align-self:stretch;margin:3px 0;overflow:hidden;transform:skewX(-10deg);background:var(--c)}
.rs-face img{position:absolute;left:50%;bottom:-4%;height:122%;transform:translateX(-50%) skewX(10deg)}
.rs-name{font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rs-plus{font-weight:900;font-style:italic;color:#7dffa0;opacity:1;transition:opacity .4s}
.rs-row.me .rs-plus{color:#0d5a2a}
.rs-val{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.rs-rec{display:inline-block;padding:1px 10px;border-radius:6px;background:var(--red);color:#fff;font-weight:700;transform:rotate(-3deg)}
@container gx (max-aspect-ratio:1/1){.rs::after{background:linear-gradient(180deg,#160a30f0 0 30%,#160a30a0 60%,#160a30f0)}.rs-in{grid-template-columns:1fr;grid-template-rows:auto minmax(0,1fr) auto;gap:12px}.rs-me{display:contents}.rs-head{grid-row:1}.rs-side{grid-row:2}.rs-acts{grid-row:3;justify-content:center}.rs-art{display:none}.rs-place{font-size:26cqw}.rs-place.long{font-size:15cqw}.rs-row{font-size:clamp(15px,4.4cqw,22px)}}
`;
export type ResultRow = { id: string; name: string; me: boolean; place: number; time: number; finished?: boolean; coins?: number; won?: number; total?: number };
export type ResultsOptions = {
  mode: "gp" | "race" | "trial" | "coins";
  theme: string;
  kicker: string;
  rows: ResultRow[];
  time: number;
  best: number | null;
  laps?: number[];
  coins?: number;
  record?: boolean;
  /** Shows the cup table straight away, for the last page of a cup. */
  final?: boolean;
  tableTitle?: string;
  acts: { label: string; onClick: () => void }[];
};
/** Race rows use ship ids, except the player, whose racer is the one they picked. */
export const resultId = (id: string, me: boolean) => (me ? pickedRacer().id : RACERS.some((r) => r.id === id) ? id : "dogelon");
const MEDAL = ["", "#ffd21e", "#dfe8f6", "#ff9a54"];

export function mountResults(host: HTMLElement, o: ResultsOptions): { update: (rows: ResultRow[]) => void; dispose: () => void } {
  const t = TRACK_LIST.find((x) => x.id === o.theme) ?? TRACK_LIST[0]!, my = pickedRacer();
  const root = el("div", "gx rs");
  const style = el("style");
  style.textContent = KIT_CSS + GARAGE_CSS + CSS;
  const photo = el("div", "rs-photo");
  photo.style.backgroundImage = `url(${trackArt(t.id)})`;
  const box = el("div", "rs-in"), left = el("div", "rs-me"), head = el("div", "rs-head"), side = el("div", "rs-side");
  const place = el("h1", "gx-big rs-place");
  const showPlace = (n: number, champion = false) => {
    place.style.setProperty("--pc", MEDAL[n] ?? "#fff6e0");
    place.classList.toggle("long", champion);
    if (champion) place.textContent = "Champion!";
    else { const s = nth(n); place.replaceChildren(String(n), el("small", "", s.slice(String(n).length))); }
    place.style.animation = "none";
    void place.offsetWidth;
    place.style.animation = "";
  };
  const times = el("p", "rs-times");
  const line = (label: string, value: string) => { const d = el("div", "", `${label} `); d.append(el("b", "", value)); return d; };
  if (o.mode === "coins") times.append(line("Coins", String(o.coins ?? 0)));
  else { times.append(line(o.mode === "trial" ? "Total" : "Time", formatRaceTime(o.time))); if (o.best) times.append(line("Best lap", formatRaceTime(o.best))); }
  if (o.record) times.append(el("span", "rs-rec", "New record"));
  head.append(el("p", "rs-kick", o.kicker), place, times);
  const art = el("div", "rs-art");
  const near = movedMissions().sort((a, b) => progressOf(b) / b.goal - progressOf(a) / a.goal).slice(0, 3);
  if (near.length) {
    art.classList.add("rs-miss");
    for (const m of near) { const r = el("div"); r.append(el("span", "", m.text), progressBar(m)); art.append(r); }
  } else art.append(pic(flyOwn() ? faceArt(my.id) : shipArt(my.id)));
  const acts = el("div", "rs-acts");
  o.acts.forEach((a, i) => acts.append(button(i ? "gx-flat" : "gx-go", a.label, a.onClick)));
  // Said quietly, so nobody wonders whether that race counted.
  const kept = el("p", "rs-kept"), sayKept = () => { const l = saveLine(); kept.textContent = l.text === "Nothing to save yet" ? "" : l.text; };
  sayKept();
  const offKept = onStatus(sayKept);
  acts.append(kept);
  left.append(head, art, acts);
  const title = el("div", "rs-title"), list = el("ol", "rs-list");
  side.append(title, list);
  box.append(left, side);
  root.append(style, photo, box);
  host.append(root);

  let rows = o.rows, cupView = false;
  const cells = new Map<string, { li: HTMLElement; n: HTMLElement; plus: HTMLElement; val: HTMLElement }>();
  const make = (key: string, i: number, n: number, face: string | null, name: string, me: boolean) => {
    const li = el("li", `rs-row${me ? " me" : ""}`);
    li.style.setProperty("--i0", String(i));
    const num = el("span", "rs-n"), f = el("span", "rs-face"), plus = el("span", "rs-plus"), val = el("span", "rs-val");
    if (face) { f.style.setProperty("--c", racerOf(face).color); f.append(pic(faceArt(face))); } else f.style.background = "none";
    li.append(num, f, el("span", "rs-name", name), plus, val);
    list.append(li);
    void n;
    const c = { li, n: num, plus, val };
    cells.set(key, c);
    return c;
  };
  const paint = () => {
    const cup = cupView && o.mode === "gp";
    const sorted = [...rows].sort((a, b) => (cup ? (b.total ?? 0) - (a.total ?? 0) || Number(b.me) - Number(a.me) || a.place - b.place : a.place - b.place));
    list.style.setProperty("--n", String(Math.max(sorted.length, 6)));
    const lead = [...rows].sort((a, b) => a.place - b.place)[0];
    sorted.forEach((r, i) => {
      const key = r.me ? "me" : r.id, c = cells.get(key) ?? make(key, i, sorted.length, r.id, r.name, r.me);
      c.li.style.setProperty("--i", String(i));
      c.li.dataset.m = String(i + 1);
      c.n.textContent = String(i + 1);
      c.plus.textContent = o.mode === "gp" && !cup && r.won ? `+${r.won}` : "";
      c.val.textContent = cup ? `${r.total ?? 0} pts` : o.mode === "coins" ? `${r.coins ?? 0}` : i === 0 || !lead ? formatRaceTime(r.time) : `+${Math.max(0, r.time - lead.time).toFixed(2)}`;
    });
    title.replaceChildren(cup ? (o.tableTitle ?? "Cup standings") : o.mode === "coins" ? "Coins" : "Race result", el("small", "", cup ? "" : t.name));
    return sorted.findIndex((r) => r.me) + 1;
  };
  const timers: number[] = [];
  if (o.mode === "trial") {
    place.classList.add("long");
    place.style.setProperty("--pc", "#ffd21e");
    place.textContent = formatRaceTime(o.best ?? o.time);
    title.append("Your laps", el("small", "", t.name));
    const laps = o.laps ?? [];
    list.style.setProperty("--n", String(Math.max(laps.length, 5)));
    laps.forEach((v, i) => { const best = o.best != null && Math.abs(v - o.best) < 1e-6, c = make(`l${i}`, i, laps.length, null, best ? "Best lap" : `Lap ${i + 1}`, best); c.li.style.setProperty("--i", String(i)); c.n.textContent = String(i + 1); c.val.textContent = formatRaceTime(v); });
  } else {
    cupView = !!o.final;
    const at = paint();
    showPlace(at, !!o.final && at === 1);
    if (o.mode === "gp" && !o.final) timers.push(window.setTimeout(() => { cupView = true; paint(); Sfx.sfxItemGet(); }, 3600));
  }
  /* ---- what this race unlocked ---- */
  const news = takeNews();
  if (news.length) timers.push(window.setTimeout(() => {
    const won = news.flatMap((m) => m.gives), sheet = el("div", "rs-won"), cards = el("div", "rs-cards"), row = el("div", "rs-acts");
    const fitIt = (r: Reward) => { setBuild(r.slot === "body" ? { body: r.id } : { [r.slot]: r.id }); setFlyOwn(true); seen(r.slot, r.id); };
    won.slice(0, 8).forEach((r, i) => {
      const c = el("div", "rs-card");
      c.style.setProperty("--i", String(i));
      c.append(rewardArt(r), el("b", "", rewardName(r)), el("span", "", r.slot === "body" ? "New colour in the paint shop" : r.slot === "flame" ? "New colour for your engines" : partOf(r.slot, r.id)!.line));
      cards.append(c);
    });
    const close = () => { sheet.remove(); go?.focus({ preventScroll: true }); };
    row.append(button("gx-go", won.length > 1 ? "Fit them all" : "Fit it", () => { won.forEach(fitIt); Sfx.sfxItemGet(); close(); }), button("gx-flat", "Later", close));
    sheet.append(el("h2", "gx-big", news.length > 1 ? `${news.length} missions done!` : "Mission done!"), cards, row);
    root.append(sheet);
    Sfx.sfxItemGet();
    row.querySelector("button")!.focus({ preventScroll: true });
  }, 1500));
  const go = acts.querySelector("button");
  const onKey = (e: KeyboardEvent) => { if ((e.code === "Enter" || e.code === "Space") && document.activeElement === document.body) { e.preventDefault(); go?.click(); } };
  window.addEventListener("keydown", onKey);
  return {
    update: (r) => { rows = r; if (o.mode !== "trial" && !o.final) paint(); },
    dispose: () => { timers.forEach((x) => window.clearTimeout(x)); window.removeEventListener("keydown", onKey); offKept(); root.remove(); },
  };
}
