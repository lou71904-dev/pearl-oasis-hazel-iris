/** The player's own page: everything they have done, and how it is kept safe. */
import * as Sfx from "../audio";
import { doneIn, isDone, MISSIONS, PARTS, isOpen, RANKS } from "../garage";
import { findCode, type Found, forgetCode, hasProgress, onStatus, openFile, readCode, saveFile, showCode, status, takeSave, turnOnCode, type Doc } from "../save";
import { dailyChallenge, dailyState, loadGhost } from "../spikeGhost";
import { formatRaceTime } from "../spikeTrack";
import { button, cupWins, el, pic } from "./kit";
import { CUPS, TRACK_LIST } from "./roster";

export const PROGRESS_CSS = `
.fm-progress{background:linear-gradient(180deg,#160a30f0,#160a30d0 40%,#160a30f0)}
.fm[data-screen=progress] .fm-progress{visibility:visible}
.pg{flex:1;min-height:0;display:grid;grid-template-columns:1.35fr 1fr;gap:clamp(12px,2.2cqw,36px);margin-top:clamp(6px,2.2cqh,18px)}
.pg h3{font:italic 900 clamp(16px,5cqh,27px)/1 Kanit,system-ui,sans-serif;margin-bottom:clamp(5px,1.8cqh,12px)}
.pg-did{display:grid;grid-template:auto auto minmax(0,1fr)/1fr 1fr;gap:clamp(8px,2.2cqh,18px) clamp(10px,1.6cqw,24px);min-height:0;overflow-y:auto;scrollbar-width:none}
.pg-did>div{min-width:0}.pg-did .w{grid-column:span 2}
.pg-did p{font-weight:600;font-size:clamp(13px,3.6cqh,18px);line-height:1.2;color:#d9ccff}
.pg-did p b{color:#fff;font-weight:800}
.pg-rank{display:grid;grid-template-columns:4.4em 1fr 2.2em;gap:4px 10px;align-items:center;font-weight:700;font-size:clamp(13px,3.6cqh,18px);line-height:1.2}
.pg-bar{height:clamp(8px,2.4cqh,14px);border:2px solid var(--ink);border-radius:5px;background:#ffffff2e;transform:skewX(-14deg);overflow:hidden}
.pg-bar i{display:block;height:100%;background:linear-gradient(180deg,#ffe27a,#ff9a1f)}
.pg-days{display:flex;gap:clamp(4px,.7cqw,10px)}
.pg-days span{flex:1;max-width:64px;text-align:center;font-weight:700;font-size:clamp(12px,3.2cqh,16px);line-height:1.1;color:#d9ccff}
.pg-days i{display:grid;place-items:center;height:clamp(26px,8.6cqh,46px);margin-bottom:3px;border:3px solid var(--ink);border-radius:9px;background:#3a2290;transform:skewX(-7deg)}
.pg-days .on i{background:linear-gradient(160deg,#ffcf3a,#f08a12)}
.pg-days .on i::after{content:'';width:34%;height:60%;margin-top:-10%;border:solid var(--ink);border-width:0 4px 4px 0;transform:rotate(42deg) skewX(7deg)}
.pg-days .now i{box-shadow:0 0 0 3px #fff}
.pg-cups{display:flex;gap:clamp(6px,1cqw,14px)}
.pg-cups img{height:clamp(34px,11.5cqh,64px);filter:brightness(0) opacity(.38)}
.pg-cups img[data-won="1"]{filter:none}.pg-cups img[data-won="2"]{filter:grayscale(1) brightness(1.35)}.pg-cups img[data-won="3"]{filter:sepia(.5) hue-rotate(-22deg) saturate(1.3) brightness(.86)}
.pg-laps{columns:2;column-gap:clamp(14px,2cqw,34px)}
.pg-laps li{display:flex;justify-content:space-between;gap:8px;break-inside:avoid;padding:1px 0;font-weight:600;font-size:clamp(13px,3.5cqh,17px);line-height:1.3;color:#d9ccff}
.pg-laps b{color:#fff;font-variant-numeric:tabular-nums}
.pg-safe{position:relative;isolation:isolate;display:flex;flex-direction:column;gap:clamp(6px,2cqh,14px);min-height:0;overflow-y:auto;scrollbar-width:none;padding:clamp(12px,3.4cqh,26px) clamp(16px,2cqw,32px)}
.pg-plate{position:relative;isolation:isolate;min-height:0;display:flex;flex-direction:column}
.pg-plate::before{content:'';position:absolute;inset:0 5px;z-index:-1;border:4px solid var(--ink);border-radius:18px;transform:skewX(-2.5deg);background:linear-gradient(165deg,#5531bd,#2a1a66);box-shadow:0 6px 0 var(--ink),inset 0 3px 0 #ffffff40}
.pg-safe p{font-weight:500;font-size:clamp(13px,3.7cqh,18px);line-height:1.28}
.pg-safe p.now{font-weight:800;color:var(--gold)}.pg-safe p.now.warn{color:#ffb0a0}
.pg-code{font:italic 900 clamp(23px,min(8.6cqh,3.5cqw),48px)/1.1 Kanit,system-ui,sans-serif;letter-spacing:.03em;color:var(--cream);white-space:nowrap;user-select:all;-webkit-user-select:all;-webkit-text-stroke:.14em var(--ink);paint-order:stroke fill}
.pg-row{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center}
.pg-row .gx-go{min-height:clamp(46px,12.5cqh,66px);font-size:clamp(17px,5.2cqh,27px)!important;padding:0 26px!important}
.pg-in{display:flex;gap:10px;align-items:center}
.pg-in input{flex:1;min-width:0;height:clamp(44px,11.5cqh,56px);padding:0 12px;border:4px solid var(--ink);border-radius:11px;background:var(--cream);color:var(--ink);font:800 clamp(16px,4.6cqh,22px)/1 Kanit,system-ui,sans-serif;text-transform:uppercase;user-select:text;-webkit-user-select:text}
.pg-in input::placeholder{color:#7d6f9c;opacity:1}
.pg-in input:focus-visible{outline:3px solid var(--gold)}
.pg-safe hr{width:100%;margin:0;border:0;border-top:3px solid #160a3070}
.pg-text{font-weight:700!important;text-decoration:underline;text-underline-offset:3px;min-height:36px;font-size:clamp(13px,3.6cqh,17px)!important;color:#d9ccff!important}
.pg-text:focus-visible,.pg-code:focus-visible{outline:3px solid #fff;outline-offset:2px}
.pg-ask{display:flex;flex-direction:column;gap:clamp(6px,2cqh,14px)}
.fm .fm-prog{position:relative;isolation:isolate;margin-left:auto;text-align:left;min-height:46px;padding:4px 22px;line-height:1.12}
.fm-prog::before{content:'';position:absolute;inset:0;z-index:-1;border:3px solid var(--ink);border-radius:11px;transform:skewX(-10deg);background:linear-gradient(180deg,#5a3ac0,#3a2290);box-shadow:inset 0 2px 0 #ffffff45}
.fm-prog:hover::before{filter:brightness(1.15)}.fm .fm-prog:focus-visible{outline:3px solid #fff;outline-offset:3px}
.fm-prog b{display:block;font-weight:800;font-style:italic;font-size:clamp(14px,4cqh,20px)}.fm-prog small{font-weight:600;font-size:clamp(12px,3.2cqh,16px);color:#d9ccff}
.fm-prog small.nudge{color:var(--gold)}
@container gx (max-aspect-ratio:1/1){
 .fm-progress{overflow-y:auto!important;justify-content:flex-start}
 .pg{flex:none;grid-template-columns:minmax(0,1fr);gap:18px;padding-bottom:20px}.pg-plate{order:-1}.pg-safe,.pg-did{overflow:visible}
 .pg-did{grid-template:none/minmax(0,1fr)}.pg-did .w{grid-column:auto}.pg-cups img{height:15cqw}.fm-progress .mi-sum{display:none}.pg h3{font-size:6cqw}.pg-code{font-size:8cqw}
 .fm-top{flex-wrap:wrap;gap:8px 10px}.fm-top .fm-mark{height:14cqw}.fm .fm-id{flex:1;min-width:0;height:13cqw;padding-right:12px}.fm-id b{font-size:5cqw}.fm-id small{font-size:3.2cqw}.fm .fm-prog{order:3;margin:0;width:100%;min-height:44px}
}
`;
const ago = (t: number) => { const s = (Date.now() - t) / 1000; if (s < 60) return "just now"; const m = Math.round(s / 60); if (m < 60) return `${m} minute${m === 1 ? "" : "s"} ago`; const h = Math.round(m / 60); if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`; const d = Math.round(h / 24); return `${d} day${d === 1 ? "" : "s"} ago`; };
/** One line for the main menu. */
export const saveLine = (): { text: string; nudge: boolean } => {
  const s = status();
  if (s.backup === "ok" || (s.code && s.backupAt)) return { text: "Saved and backed up", nudge: false };
  if (s.code) return { text: s.backup === "busy" ? "Backing up" : "Saved, backup waiting", nudge: false };
  if (s.blocked) return { text: "Not saving. Get a code", nudge: true };
  return hasProgress() ? { text: "Saved on this device only", nudge: true } : { text: "Nothing to save yet", nudge: false };
};
const tally = (d: Doc) => {
  const m = Object.keys(d.garage?.done ?? {}).filter((id) => MISSIONS.some((x) => x.id === id)).length, c = Object.keys(d.cups).length, g = Object.keys(d.ghosts).length, bits = [`${m} mission${m === 1 ? "" : "s"}`];
  if (c) bits.push(`${c} cup${c === 1 ? "" : "s"}`);
  if (d.daily) bits.push(`${d.daily.total} daily challenge${d.daily.total === 1 ? "" : "s"}`);
  if (g) bits.push(`${g} best lap${g === 1 ? "" : "s"}`);
  return bits.length > 1 ? `${bits.slice(0, -1).join(", ")} and ${bits.at(-1)}` : bits[0]!;
};

export function mountProgress(o: { back: () => void; changed: () => void }) {
  const root = el("section", "fm-progress"), head = el("header", "fm-head"), sum = el("span", "mi-sum"), page = el("div", "pg"), did = el("div", "pg-did"), plate = el("div", "pg-plate"), safe = el("div", "pg-safe");
  head.append(button("fm-back gx-flat", "Back", o.back), el("h2", "gx-big", "My progress"), sum);
  plate.append(safe); page.append(did, plate); root.append(head, page);
  let ask: Found | null = null, say = "", bad = false, busy = false, open = false;
  const file = el("input"); file.type = "file"; file.accept = "application/json,.json"; file.hidden = true; root.append(file);

  const paintDid = () => {
    const done = MISSIONS.filter((m) => isDone(m.id)).length, d = dailyState(), wins = cupWins();
    const parts = PARTS.filter((p) => isOpen(p.slot, p.id)).length;
    sum.textContent = `${done} of ${MISSIONS.length} missions`;
    const box = (title: string, cls = "") => { const b = el("div", cls); b.append(el("h3", "", title)); return b; };
    const line = (n: string, rest: string) => { const p = el("p"); p.append(el("b", "", n), ` ${rest}`); return p; };
    const m = box("Missions"), grid = el("div", "pg-rank");
    RANKS.forEach((r, i) => { const all = MISSIONS.filter((x) => x.rank === i).length, bar = el("div", "pg-bar"), fill = el("i"); fill.style.width = `${(doneIn(i) / all) * 100}%`; bar.append(fill); grid.append(el("span", "", r), bar, el("span", "", `${doneIn(i)}/${all}`)); });
    m.append(grid);
    const c = box("Cups"), row = el("div", "pg-cups");
    for (const x of CUPS) { const i = pic("/hud-l3c/art-trophy.webp"); i.dataset.won = String(wins[x.id] ?? 0); i.alt = `${x.name}: ${["not placed yet", "gold", "silver", "bronze"][wins[x.id] ?? 0]}`; i.title = i.alt; row.append(i); }
    c.append(row, line(String(parts), `of ${PARTS.length} rocket parts open`));
    const w = box("Daily challenge", "w"), days = el("div", "pg-days"), now = new Date();
    for (let i = 6; i >= 0; i--) { const t = new Date(now); t.setDate(t.getDate() - i); const key = dailyChallenge(t).day, cell = el("span", `${d.log.includes(key) ? "on" : ""}${i ? "" : " now"}`); cell.append(el("i"), i ? t.toLocaleDateString(undefined, { weekday: "short" }) : "Today"); cell.setAttribute("aria-label", `${key}: ${d.log.includes(key) ? "done" : "not done"}`); days.append(cell); }
    const p = el("p"); p.style.marginTop = "6px"; p.append(el("b", "", String(d.streak)), " in a row now, ", el("b", "", String(d.best)), " at best, ", el("b", "", String(d.total)), " in all"); w.append(days, p);
    const l = box("Best laps", "w"), list = el("ol", "pg-laps"), laps = TRACK_LIST.map((t) => [t.name, loadGhost(t.id)?.lap] as const).filter((x) => x[1]);
    for (const [n, v] of laps) { const li = el("li"); li.append(n, el("b", "", formatRaceTime(v!))); list.append(li); }
    l.append(laps.length ? list : el("p", "", "Finish a time trial and your best lap is kept here."));
    did.replaceChildren(m, c, w, l);
  };
  const link = (c: string) => `${location.origin}${location.pathname}#save=${c}`;
  const copy = async (text: string, what: string) => { try { await navigator.clipboard.writeText(text); tell(`${what} copied.`); } catch { tell("Copying is blocked here. Select the code and copy it by hand.", true); } };
  const tell = (t: string, warn = false) => { say = t; bad = warn; paintSafe(); };
  const look = async (text: string) => {
    const code = readCode(text); if (busy) return;
    if (!code) return tell("That code isn't right. It has 12 letters and numbers. Check it and try again.", true);
    if (code === status().code) return tell("That's the code this device already uses.");
    busy = true; tell("Looking for your progress");
    const f = await findCode(code).catch(() => "offline" as const); busy = false;
    if (f === "none") return tell("No progress found for that code. Check it on your other device, and that it says “Backed up” there.", true);
    if (f === "offline") return tell("Couldn't reach the backup. Check your connection and try again.", true);
    if (!hasProgress()) return take(f, "replace");
    ask = f; say = ""; paintSafe();
  };
  const take = (f: Found, how: "join" | "replace") => { ask = null; takeSave(f.doc, how, f.code || undefined); Sfx.sfxItemGet(); const inp = safe.querySelector("input"); if (inp) inp.value = ""; say = `Loaded: ${tally(f.doc)}.`; bad = false; o.changed(); paint(); };
  file.onchange = async () => { const f = file.files?.[0]; file.value = ""; if (!f) return; const d = await openFile(f); if (!d) return tell("That isn't a Rocket Rally save file.", true); if (hasProgress()) { ask = { code: "", doc: d }; say = ""; paintSafe(); } else take({ code: "", doc: d }, "replace"); };

  const paintSafe = () => {
    const s = status(), kids: Node[] = [], note = () => { if (say) { const p = el("p", `now${bad ? " warn" : ""}`, say); p.setAttribute("role", "status"); kids.push(p); } };
    const typed = safe.querySelector("input")?.value ?? "", focus = document.activeElement === safe.querySelector("input");
    if (ask) {
      const f = ask, box = el("div", "pg-ask"), row = el("div", "pg-row");
      box.append(el("h3", "", "Found your progress"), el("p", "", `It has ${tally(f.doc)}. This device already has some progress of its own.`));
      row.append(button("gx-go", "Join them", () => take(f, "join")), button("gx-flat", "Use only the saved one", () => take(f, "replace")), button("gx-flat", "Cancel", () => { ask = null; paintSafe(); }));
      box.append(row, el("p", "", "Joining keeps everything done on either side. Using only the saved one deletes what is on this device, so pick that if someone else played here."));
      safe.replaceChildren(box); return;
    }
    if (s.code) {
      const code = showCode(s.code), b = el("div", "pg-code", code), row = el("div", "pg-row"); b.tabIndex = 0; b.setAttribute("aria-label", `Save code ${[...s.code].join(" ")}`);
      kids.push(el("h3", "", "Your save code"), b);
      const st = el("p", `now${s.backup === "wait" && !s.backupAt ? " warn" : ""}`, s.backup === "busy" ? "Backing up" : s.backup === "ok" ? `Backed up ${ago(s.backupAt)}` : s.backupAt ? `Backed up ${ago(s.backupAt)}. Newer progress goes up when you're online.` : "Not backed up yet. It goes up as soon as you're online."); kids.push(st);
      row.append(button("gx-go", "Copy code", () => void copy(code, "Code")), button("gx-flat", "Copy link", () => void copy(link(s.code!), "Link"))); kids.push(row); note();
      kids.push(el("p", "", "Write it down or send it to yourself. Type it into the game on any phone or computer and carry on from here. Anyone with the code can load your progress, so keep it to yourself."));
    } else {
      kids.push(el("h3", "", "Don't lose it"));
      kids.push(el("p", `now${s.blocked ? " warn" : ""}`, s.blocked ? "This browser won't let the game save, so progress is lost when you close it." : s.at ? `Saved on this device ${ago(s.at)}` : "Your progress saves on this device by itself."));
      kids.push(el("p", "", "Get a save code to back it up and play on your other devices too. No account needed."));
      const row = el("div", "pg-row"); row.append(button("gx-go", "Get my save code", () => { turnOnCode(); Sfx.sfxItemGet(); say = ""; o.changed(); paintSafe(); })); kids.push(row); note();
    }
    const inn = el("form", "pg-in"), field = el("input"); field.placeholder = "Enter a code"; field.setAttribute("aria-label", "Save code from another device"); field.autocomplete = "off"; field.spellcheck = false; field.maxLength = 20; field.value = typed; field.disabled = busy;
    const load = button("gx-flat", busy ? "Loading" : "Load", () => void look(field.value)); load.disabled = busy;
    inn.append(field, load); inn.onsubmit = (e) => { e.preventDefault(); void look(field.value); };
    const files = el("div", "pg-row"); files.append(button("pg-text", "Download a save file", () => { const a = el("a"), u = URL.createObjectURL(saveFile()); a.href = u; a.download = "rocket-rally-save.json"; a.click(); window.setTimeout(() => URL.revokeObjectURL(u), 5000); }), button("pg-text", "Open a save file", () => file.click()));
    if (s.code) files.append(button("pg-text", "Stop using this code here", () => { forgetCode(); o.changed(); tell("This device no longer uses the code. Your progress here stays, and the code still works elsewhere."); }));
    kids.push(el("hr"), inn, files); safe.replaceChildren(...kids); if (focus) field.focus();
  };
  const paint = () => { paintDid(); paintSafe(); };
  const off = onStatus(() => { if (open && !ask) paintSafe(); });
  return {
    root,
    open: (code?: string) => { open = true; say = ""; ask = null; paint(); if (code) void look(code); },
    close: () => { open = false; },
    refresh: () => { if (open) paint(); },
    dispose: off,
  };
}
