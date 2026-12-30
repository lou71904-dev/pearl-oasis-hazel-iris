/** Online play, start to finish: find a race, the lobby, the race itself and the table after it. Used by the site and the test page. */
import * as Sfx from "../audio";
import { type Connector, cleanName, type OpenRoom } from "../online/link";
import { createSession, MAX_PLAYERS, newCode, type Session } from "../online/session";
import { startSpike3d, type Spike3dHandle } from "../spike3d";
import { SPEED_CLASSES, speedClass } from "../spikeClass";
import { button, el, faceArt, KIT_CSS, pic, trackArt, wipe } from "./kit";
import { mountLoading, type LoadingHandle } from "./loading";
import { mountResults } from "./results";
import { pickedRacer, pickRacer, RACERS, racerOf, TRACK_LIST } from "./roster";

const CSS = `
.ol{z-index:40}
.on-photo{position:absolute;inset:0;background:50%/cover;transition:background-image .4s}
.ol::after{content:'';position:absolute;inset:0;background:linear-gradient(90deg,#160a30ee,#160a30a8 60%,#160a3080),linear-gradient(0deg,#160a30d0,#160a3000 40%)}
.ol>section{position:absolute;inset:0;z-index:2;display:flex;flex-direction:column;gap:clamp(8px,2.8cqh,24px);padding:var(--pt) var(--px) var(--pb)}
.on-head{display:flex;align-items:center;gap:clamp(12px,2.2cqw,30px);min-height:44px}
.on-head h2{font-size:clamp(20px,7cqh,42px)}
.ol .on-back{padding-left:38px!important}
.on-back::after{content:'';position:absolute;left:20px;top:50%;width:9px;height:9px;border:solid var(--gold);border-width:0 0 4px 4px;transform:translateY(-50%) rotate(45deg)}
.on-say{font-weight:600;font-size:clamp(14px,4cqh,20px);color:#ffe08a;text-shadow:0 2px 0 var(--ink)}
.ol input{font:inherit;color:var(--ink);background:var(--cream);border:4px solid var(--ink);border-radius:11px;outline:none;user-select:text;-webkit-user-select:text;min-width:0}
.ol input:focus-visible{box-shadow:0 0 0 3px var(--gold)}
/* find a race */
.on-find{flex:1;min-height:0;display:grid;grid-template-columns:1.05fr 1fr;gap:clamp(12px,2.6cqw,44px)}
.on-left{display:flex;flex-direction:column;gap:clamp(8px,2.8cqh,22px);min-height:0}
.on-you{display:flex;align-items:center;gap:12px;font-weight:700;font-size:clamp(14px,4.2cqh,21px)}
.on-you img{height:clamp(46px,14cqh,84px);margin:-6px 0 -2px}
.on-you input{flex:1;max-width:11em;height:clamp(44px,11.5cqh,58px);padding:0 14px;font-weight:700;font-size:max(16px,1em)}
.ol .on-make{position:relative;isolation:isolate;flex:1.2;min-height:clamp(84px,25cqh,220px);text-align:left;padding:0 clamp(16px,2.4cqw,34px)!important;display:flex;flex-direction:column;justify-content:center;gap:4px;transition:transform .14s}
.on-make::before{content:'';position:absolute;inset:0;z-index:-1;border:4px solid var(--ink);border-radius:18px;transform:skewX(-7deg);background:linear-gradient(155deg,#ff5fa8,#b01c7a);box-shadow:0 6px 0 var(--ink),inset 0 3px 0 #ffffff70}
.on-make b{font-size:clamp(24px,min(9.5cqh,4.6cqw),62px)}
.on-make span{font-weight:600;font-size:clamp(13px,3.8cqh,20px);line-height:1.15}
.ol .on-make:hover{transform:translateY(-3px)}.ol .on-make:focus-visible{outline:none}.on-make:focus-visible::before{box-shadow:0 0 0 5px #fff}
.on-join{display:flex;align-items:center;gap:10px;font-weight:700;font-size:clamp(14px,4cqh,20px)}
.on-join input{width:6.2em;height:clamp(46px,12.5cqh,62px);padding:0 0 0 .3em;text-align:center;text-transform:uppercase;letter-spacing:.3em;font:italic 900 clamp(20px,6.6cqh,32px)/1 Kanit,system-ui,sans-serif}
.on-join .gx-go{min-height:clamp(46px,12.5cqh,66px);padding:0 26px!important}
.on-open{position:relative;display:flex;flex-direction:column;min-height:0;padding:clamp(10px,2.8cqh,22px) clamp(12px,1.8cqw,26px);background:var(--plate);border:3px solid var(--ink);border-radius:16px}
.on-open h3{font:italic 900 clamp(17px,5.2cqh,28px)/1 Kanit,system-ui,sans-serif;margin-bottom:10px}
.on-rooms{flex:1;min-height:0;overflow-y:auto;display:flex;flex-direction:column;gap:8px;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#7a5ad0 #0000}
.ol .on-room{position:relative;display:grid;grid-template-columns:clamp(74px,9cqw,130px) minmax(0,1fr) auto;align-items:center;gap:12px;min-height:clamp(52px,14cqh,72px);text-align:left;border:3px solid var(--ink);border-radius:11px;background:#3b2589;overflow:hidden;padding-right:14px}
.on-room img{width:100%;height:100%;object-fit:cover;position:absolute;left:0;top:0;width:clamp(74px,9cqw,130px)}
.on-room b{grid-column:2;display:block;font-weight:700;font-size:clamp(15px,4.2cqh,20px);line-height:1.15;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.on-room small{font-size:clamp(12px,3.4cqh,16px);color:#d9ccff}
.on-room i{font-style:italic;font-weight:900;color:var(--gold);font-size:clamp(15px,4.4cqh,22px)}
.ol .on-room:hover:not(:disabled){background:#4c31a8}.ol .on-room:focus-visible{outline:3px solid #fff}
.ol .on-room:disabled{opacity:.55;cursor:default}
.on-none{margin:auto;text-align:center;font-size:clamp(14px,4cqh,19px);color:#d9ccff;max-width:20em;line-height:1.35}
/* lobby */
.on-code{margin-left:auto;display:flex;align-items:center;gap:10px;font-weight:700;font-size:clamp(13px,3.8cqh,19px);white-space:nowrap}
.on-code b{font:italic 900 clamp(26px,9cqh,52px)/1 Kanit,system-ui,sans-serif;letter-spacing:.1em;color:var(--gold);-webkit-text-stroke:.15em var(--ink);paint-order:stroke fill;user-select:text;-webkit-user-select:text}
.on-lob{flex:1;min-height:0;display:grid;grid-template-columns:1.35fr 1fr;gap:clamp(12px,2.2cqw,38px)}
.on-crew{display:flex;flex-direction:column;gap:clamp(6px,2cqh,16px);min-height:0}
.on-seats{flex:1;min-height:0;display:grid;grid-template:repeat(2,minmax(0,1fr))/repeat(4,minmax(0,1fr));gap:clamp(6px,1.8cqh,14px) clamp(8px,1cqw,16px);padding:0 6px}
.on-seat{position:relative;isolation:isolate;min-height:0;overflow:hidden;border:3px solid var(--ink);border-radius:12px;transform:skewX(-6deg);background:linear-gradient(180deg,color-mix(in srgb,var(--c) 70%,#2a1a66),#2a1a66)}
.on-seat img{position:absolute;left:50%;bottom:0;height:108%;transform:translateX(-50%) skewX(6deg);animation:on-in .35s cubic-bezier(.2,1.5,.4,1) both}
@keyframes on-in{from{transform:translate(-50%,60%) skewX(6deg)}}
.on-seat span{position:absolute;inset:auto 0 0;padding:16px 6px 3px;text-align:center;font-weight:700;font-size:clamp(13px,3.8cqh,20px);line-height:1.15;background:linear-gradient(#160a3000,#160a30f0 60%);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.on-seat em{position:absolute;left:0;top:0;padding:1px 9px 2px;font-style:normal;font-weight:800;font-size:clamp(12px,3.2cqh,16px);background:var(--gold);color:var(--ink);border-bottom-right-radius:9px}
.on-seat.me{border-color:#fff;box-shadow:0 0 0 3px var(--gold)}
.on-seat.pc{background:#2a1a6690;border-style:dashed}.on-seat.pc span{color:#b9a8e8;background:none;inset:0;display:grid;place-items:center;padding:0 6px;white-space:normal;font-weight:600;font-size:clamp(12px,3.4cqh,17px)}
.on-pick{display:flex;gap:clamp(3px,.5cqw,8px);padding:0 6px}
.ol .on-pick button{position:relative;flex:1;height:clamp(46px,13cqh,78px);min-width:0;overflow:hidden;border:3px solid var(--ink);border-radius:9px;transform:skewX(-8deg);background:linear-gradient(180deg,color-mix(in srgb,var(--c) 62%,#2a1a66),#2a1a66)}
.on-pick img{position:absolute;left:50%;bottom:0;height:104%;transform:translateX(-50%) skewX(8deg)}
.ol .on-pick button.on{border-color:#fff}.ol .on-pick button:disabled{cursor:default}.ol .on-pick button:disabled:not(.on) img{filter:brightness(0) opacity(.4)}
.ol .on-pick button:focus-visible{outline:3px solid #fff}
.on-set{display:flex;flex-direction:column;gap:clamp(6px,2cqh,14px);min-height:0}
.on-trk{position:relative;flex:1;min-height:70px;border:4px solid var(--ink);border-radius:16px;overflow:hidden;background:50%/cover}
.on-trk h3{position:absolute;left:16px;bottom:8px;font-size:clamp(26px,min(12cqh,6cqw),66px);right:16px;text-align:center}
.ol .on-trk button{position:absolute;top:0;bottom:0;width:27%;min-width:56px}
.on-trk button:first-of-type{left:0}.on-trk button:last-of-type{right:0}
.on-trk button::after{content:'';position:absolute;top:50%;width:17px;height:17px;border:solid #fff;border-width:0 0 6px 6px;filter:drop-shadow(0 0 2px var(--ink)) drop-shadow(0 2px 0 var(--ink));transform:translateY(-50%) rotate(45deg);left:18px}
.on-trk button:last-of-type::after{left:auto;right:18px;transform:translateY(-50%) rotate(225deg)}
.ol .on-trk button:focus-visible{outline:3px solid #fff;outline-offset:-8px;border-radius:12px}
.on-opt{display:grid;grid-template-columns:4em 1fr;align-items:center;gap:8px;font-weight:700;font-size:clamp(13px,3.6cqh,18px)}
.on-seg{position:relative;isolation:isolate;display:flex;padding:3px}
.on-seg::before{content:'';position:absolute;inset:0;z-index:-1;border:3px solid var(--ink);border-radius:10px;transform:skewX(-10deg);background:#2a1a66}
.on-seg button{position:relative;isolation:isolate;flex:1;min-height:clamp(33px,9.6cqh,44px);padding:0 6px;font-weight:700}
.on-seg button.on{color:var(--ink)}
.on-seg button.on::before{content:'';position:absolute;inset:2px;z-index:-1;border-radius:7px;transform:skewX(-10deg);background:linear-gradient(180deg,#fff3a8,#ffc21e)}
.on-seg button:disabled{cursor:default}.on-seg button:disabled:not(.on){opacity:.5}
.on-seg button:focus-visible{outline:2px solid #fff}
.on-set .gx-go{width:100%}
.ol .gx-go:disabled{opacity:.6;cursor:default}
@container gx (max-aspect-ratio:1/1){
 .ol::after{background:#160a30c0}
 .on-find{grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr)}.ol .on-make{flex:none;min-height:17cqh}.on-make b{font-size:9cqw}
 .on-left{padding:0 6px}.on-join>span{line-height:1.1}.on-join input{flex:1;width:auto;font-size:21px;letter-spacing:.1em;padding:0}
 .on-lob{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto}
 .on-head{flex-wrap:wrap;gap:8px 12px}.on-code{gap:8px}.on-code b{font-size:9cqw}.on-code>span{display:none}
 .on-seats{grid-template:repeat(4,minmax(0,1fr))/repeat(2,minmax(0,1fr))}
 .on-seat{background:linear-gradient(90deg,color-mix(in srgb,var(--c) 70%,#2a1a66),#2a1a66)}
 .on-seat img{left:0;transform:skewX(6deg);height:124%;animation:none}.on-seat span{inset:0 6px 0 auto;width:62%;padding:0;display:grid;place-items:center start;background:none;font-size:4.2cqw}
 .on-seat.pc span{inset:0;width:auto;place-items:center}
 .on-seat em{left:auto;right:0;border-radius:0 0 0 9px}
 .ol .on-pick button{height:13cqw}
 .on-trk{flex:none;height:13cqh}.on-trk h3{font-size:10cqw}
 .on-set .gx-go{min-height:56px}
}
`;
const NAME = "drr-nick";
const readName = () => { try { return cleanName(localStorage.getItem(NAME)); } catch { return ""; } };

export type OnlineOptions = {
  connect: Connector;
  /** The box the 3D race is drawn in. */
  raceHost: HTMLElement;
  /** Shown first in the name box when nothing is saved. */
  name?: string;
  /** Join this room straight away (an invite link). */
  code?: string | null;
  /** The test page downloads a track before it can start. */
  prepare?: (theme: string, tell: (ratio: number) => void) => Promise<void>;
  ready?: () => void;
  onRacing?: (on: boolean) => void;
  onExit: () => void;
};

export function mountOnline(host: HTMLElement, o: OnlineOptions): { dispose: () => void } {
  const root = el("div", "gx ol");
  const style = el("style");
  style.textContent = KIT_CSS + CSS;
  const photo = el("div", "on-photo");
  root.append(style, photo);
  host.append(root);
  let page: HTMLElement | null = null, session: Session | null = null, dead = false;
  let stopWatch: (() => void) | null = null, stopChange: (() => void) | null = null;
  let game: Spike3dHandle | null = null, load: LoadingHandle | null = null, board: ReturnType<typeof mountResults> | null = null;
  let raceNo = 0, poll = 0, lostTimer = 0;
  const show = (next: HTMLElement, sweep = true) => {
    const put = () => { page?.remove(); page = next; root.append(next); };
    if (sweep && page) wipe(root, put); else put();
  };
  const setPhoto = (id: string) => { photo.style.backgroundImage = `url(${trackArt(id)})`; };

  /* ---- find a race ---- */
  const find = (message = "") => {
    leave();
    setPhoto("starbridge");
    const s = el("section"), head = el("header", "on-head"), body = el("div", "on-find"), left = el("div", "on-left"), open = el("div", "on-open");
    const say = el("p", "on-say", message);
    say.setAttribute("role", "status");
    head.append(button("on-back gx-flat", "Back", () => o.onExit()), el("h2", "gx-big", "Race online"), say);
    const you = el("label", "on-you"), name = el("input");
    name.maxLength = 12;
    name.autocomplete = "off";
    name.spellcheck = false;
    name.value = readName() || cleanName(o.name) || "";
    name.placeholder = "Your name";
    name.setAttribute("aria-label", "Your name");
    you.append(pic(faceArt(pickedRacer().id)), "Racing as", name);
    const nick = () => { const n = cleanName(name.value) || pickedRacer().name; try { localStorage.setItem(NAME, n); } catch { /* private window */ } return n; };
    const make = button("on-make", "", () => void enter(newCode(), nick(), true, say));
    make.append(el("b", "gx-big", "Start a race"), el("span", "", "You get a code. Friends type it in and join you."));
    const join = el("form", "on-join"), code = el("input");
    code.maxLength = 4;
    code.autocomplete = "off";
    code.setAttribute("autocapitalize", "characters");
    code.spellcheck = false;
    code.placeholder = "CODE";
    code.setAttribute("aria-label", "Race code, four letters");
    code.addEventListener("input", () => { code.value = code.value.toUpperCase().replace(/[^A-Z]/g, ""); });
    const goB = button("gx-go", "Join", () => join.requestSubmit());
    join.append(el("span", "", "Got a code?"), code, goB);
    join.addEventListener("submit", (e) => {
      e.preventDefault();
      if (code.value.length !== 4) { say.textContent = "The code has four letters."; code.focus(); return; }
      void enter(code.value, nick(), false, say);
    });
    left.append(you, make, join);
    const rooms = el("div", "on-rooms");
    const none = () => el("p", "on-none", "No open races right now. Start one and turn on Open to anyone, and other players will see it here.");
    rooms.append(el("p", "on-none", "Looking for races"));
    open.append(el("h3", "", "Open races"), rooms);
    stopWatch = o.connect.watch((list: OpenRoom[]) => {
      if (dead) return;
      rooms.replaceChildren(...(list.length ? list.map((r) => {
        const b = button("on-room", "", () => void enter(r.code, nick(), false, say));
        const words = el("div");
        words.style.gridColumn = "2";
        const t = TRACK_LIST.find((x) => x.id === r.theme) ?? TRACK_LIST[0]!;
        words.append(el("b", "", `${r.host}'s race`), el("small", "", r.racing ? `${t.name}, racing now` : t.name));
        b.append(pic(trackArt(t.id, true)), words, el("i", "", `${r.players}/${MAX_PLAYERS}`));
        b.disabled = r.players >= MAX_PLAYERS;
        return b;
      }) : [none()]));
    });
    body.append(left, open);
    s.append(head, body);
    show(s);
  };

  let entering = false;
  const enter = async (code: string, name: string, create: boolean, say: HTMLElement) => {
    if (entering) return;
    entering = true;
    say.textContent = create ? "Opening your race" : "Joining";
    Sfx.unlockAudio();
    try {
      const link = await o.connect.open(code);
      if (dead) return link.close();
      session = createSession(link, { code, name, racer: pickedRacer().id, create, set: { theme: "valles", ai: "normal", cls: speedClass(), open: false } });
    } catch {
      say.textContent = "Could not connect. Check your internet and try again.";
      return;
    } finally {
      entering = false;
    }
    stopWatch?.();
    stopWatch = null;
    Sfx.sfxItemGet();
    raceNo = 0;
    lobby();
    stopChange = session.onChange(changed);
    lostTimer = window.setInterval(() => {
      if (session?.lost()) find(`No race found with the code ${code}.`);
      else if (session?.full()) find("That race is full.");
      else if (!raceNo || !game) paint?.();
    }, 1000);
    changed();
  };
  const leave = () => {
    window.clearInterval(lostTimer);
    stopWatch?.();
    stopChange?.();
    stopWatch = stopChange = null;
    endRace();
    session?.close();
    session = null;
  };

  /* ---- lobby ---- */
  let paint: (() => void) | null = null, waitAt = 0;
  const lobby = (sweep = true) => {
    const ses = session!;
    const s = el("section"), head = el("header", "on-head"), title = el("h2", "gx-big", "Lobby");
    const say = el("p", "on-say");
    say.setAttribute("role", "status");
    const code = el("div", "on-code"), codeB = el("b", "", ses.code);
    const url = o.connect.invite(ses.code);
    const share = button("gx-flat", url ? "Invite" : "Copy code", () => {
      const text = url ?? ses.code;
      const done = () => { share.textContent = "Copied"; window.setTimeout(() => { share.textContent = url ? "Invite" : "Copy code"; }, 1600); };
      if (url && navigator.share) navigator.share({ title: "Dogelon Rocket Rally", text: `Race me! Code ${ses.code}`, url }).catch(() => undefined);
      else navigator.clipboard?.writeText(text).then(done, () => undefined);
    });
    code.append(el("span", "", "Race code"), codeB, share);
    head.append(button("on-back gx-flat", "Leave", () => find()), title, code);
    const body = el("div", "on-lob"), crew = el("div", "on-crew"), seats = el("div", "on-seats"), pick = el("div", "on-pick"), setup = el("div", "on-set");
    const cells = Array.from({ length: MAX_PLAYERS }, () => { const d = el("div", "on-seat pc"); seats.append(d); return { d, sig: "" }; });
    const picks = RACERS.map((r) => {
      const b = button("", "", () => { ses.pickRacer(r.id); pickRacer(r.id); Sfx.sfxVoice(r.id, "yay", 0.7); });
      b.style.setProperty("--c", r.color);
      b.setAttribute("aria-label", r.name);
      b.append(pic(faceArt(r.id)));
      pick.append(b);
      return b;
    });
    crew.append(say, seats, pick);
    const trk = el("div", "on-trk"), tName = el("h3", "gx-big");
    const turn = (d: number) => { const i = TRACK_LIST.findIndex((t) => t.id === ses.settings().theme); ses.change({ theme: TRACK_LIST[(i + d + TRACK_LIST.length) % TRACK_LIST.length]!.id }); Sfx.sfxCoin(); };
    const prev = button("", "", () => turn(-1)), next = button("", "", () => turn(1));
    prev.setAttribute("aria-label", "Previous track");
    next.setAttribute("aria-label", "Next track");
    trk.append(tName, prev, next);
    const seg = (label: string, list: [string, string][], get: () => string, put: (v: string) => void) => {
      const box = el("div", "on-opt"), row = el("div", "on-seg");
      const bs = list.map(([v, n]) => { const b = button("", n, () => { put(v); Sfx.sfxCoin(); }); row.append(b); return [v, b] as const; });
      box.append(el("span", "", label), row);
      setup.append(box);
      return () => bs.forEach(([v, b]) => { b.classList.toggle("on", v === get()); b.setAttribute("aria-pressed", String(v === get())); b.disabled = !ses.isHost(); });
    };
    setup.append(trk);
    const segs = [
      seg("Speed", SPEED_CLASSES.map((c) => [c.id, c.name]), () => ses.settings().cls, (cls) => ses.change({ cls })),
      seg("Rivals", [["easy", "Easy"], ["normal", "Medium"], ["hard", "Hard"]], () => ses.settings().ai, (ai) => ses.change({ ai })),
      seg("Who", [["0", "Code only"], ["1", "Open to anyone"]], () => (ses.settings().open ? "1" : "0"), (v) => ses.change({ open: v === "1" })),
    ];
    const start = button("gx-go", "Start race", () => { Sfx.sfxItemGet(); ses.start(); });
    setup.append(start);
    body.append(crew, setup);
    s.append(head, body);
    paint = () => {
      const all = ses.players(), me = all.find((p) => p.me), mine = ses.isHost(), set = ses.settings(), racing = !!ses.plan() && ses.plan()!.phase !== "done";
      cells.forEach((c, i) => {
        const p = all[i], sig = p ? `${p.id}${p.racer}${p.name}${p.host}` : "-";
        if (sig === c.sig) return;
        c.sig = sig;
        c.d.className = `on-seat${p ? (p.me ? " me" : "") : " pc"}`;
        if (!p) { c.d.replaceChildren(el("span", "", "Computer")); return; }
        c.d.style.setProperty("--c", racerOf(p.racer).color);
        c.d.replaceChildren(pic(faceArt(p.racer)), el("span", "", p.name), ...(p.host ? [el("em", "", "Host")] : []));
      });
      picks.forEach((b, i) => {
        const by = all.find((p) => p.racer === RACERS[i]!.id);
        b.classList.toggle("on", by === me && !!me);
        b.disabled = !!by && !by.me;
      });
      const t = TRACK_LIST.find((x) => x.id === set.theme) ?? TRACK_LIST[0]!;
      if (tName.textContent !== t.name) { tName.textContent = t.name; trk.style.backgroundImage = `url(${trackArt(t.id)})`; setPhoto(t.id); }
      prev.hidden = next.hidden = !mine;
      segs.forEach((fn) => fn());
      start.disabled = !mine || racing;
      start.textContent = mine ? "Start race" : "Waiting for the host";
      const w = ses.waiting(), others = all.length - 1;
      if (!w) waitAt = 0; else waitAt ||= Date.now();
      const stuck = !!waitAt && Date.now() - waitAt > 15_000;
      say.textContent = racing ? "A race is on. You are in the next one." : w ? (stuck ? `Can't reach ${w === 1 ? "one player" : `${w} players`}. Their network may block it: try Wi-Fi.` : `Connecting to ${w} more`) : others ? `${all.length} racers here, computers fill the rest` : me && !mine ? "Connecting" : "Share the code to bring friends in";
    };
    paint();
    show(s, sweep);
  };

  /* ---- the race ---- */
  const changed = () => {
    if (!session) return;
    const p = session.plan();
    if (p && p.phase !== "done" && p.no !== raceNo && session.seat()) { raceNo = p.no; void race(); }
    else paint?.();
  };
  const endRace = () => {
    window.clearInterval(poll);
    load?.dispose();
    board?.dispose();
    game?.dispose();
    load = board = game = null;
    o.raceHost.replaceChildren();
    o.raceHost.removeEventListener("spike3d-exit", quit);
    o.onRacing?.(false);
    root.hidden = false;
  };
  const toLobby = () => {
    endRace();
    session?.leaveRace();
    Sfx.stopEngine();
    lobby(false);
  };
  const quit = () => toLobby();
  const race = async () => {
    const ses = session!;
    endRace();
    o.onRacing?.(true);
    const net = ses.enterRace(), no = raceNo;
    // The host may have moved us to another racer when two people wanted the same one.
    pickRacer(net.me);
    const fine = () => !dead && session === ses && raceNo === no;
    const people = Object.keys(ses.plan()!.seats).length;
    load = mountLoading(host, { theme: net.theme, kicker: `Online race, ${people === 1 ? "1 player" : `${people} players`}` });
    root.hidden = true;
    o.raceHost.addEventListener("spike3d-exit", quit);
    Sfx.unlockAudio();
    Sfx.startBed(net.theme);
    const fail = (m: string) => load?.fail(m, [{ label: "Back to the lobby", onClick: toLobby }]);
    try {
      await o.prepare?.(net.theme, (r) => { if (fine()) load?.set(r * 0.5, "Downloading the track"); });
    } catch (err) {
      if (fine()) fail(err instanceof Error ? err.message : "The track did not download.");
      return;
    }
    await new Promise((r) => window.setTimeout(r, 60));
    if (!fine() || !load) return;
    const from = o.prepare ? 0.5 : 0;
    game = startSpike3d(o.raceHost, {
      mode: "gp", theme: net.theme as never, laps: 3, playerName: net.nameOf(net.me) ?? racerOf(net.me).name, aiDifficulty: net.ai as "normal", net,
      onProgress: (p) => {
        if (!fine()) return;
        load?.set(from + p.ratio * (1 - from), `Loading ${p.label.toLowerCase()}`);
        if (p.error) fail(p.error);
      },
      onReady: () => { o.ready?.(); load?.dispose(); load = null; o.raceHost.focus?.(); },
      onFinish: (r) => window.setTimeout(() => {
        if (!fine()) return;
        const named = () => r.racers.map((x) => { const id = x.isPlayer ? net.me : x.id; return { id, name: net.nameOf(id) ?? racerOf(id).name, me: x.isPlayer, place: x.place, time: x.time, finished: x.finished }; });
        const back = { label: "Back to the lobby", onClick: toLobby };
        const table = () => { const p = ses.plan(); return p?.no === no && p.phase === "done" ? p.table ?? null : null; };
        const final = () => {
          const t = table()!;
          window.clearInterval(poll);
          board?.dispose();
          board = mountResults(host, {
            mode: "gp", theme: net.theme, time: r.time, best: r.bestLap, laps: r.lapSplits, kicker: "Online race, final result", tableTitle: "Points in this lobby",
            rows: t.map((x, i) => ({ id: x.r, name: x.n, me: x.r === net.me, place: i + 1, time: x.t, finished: x.done, won: x.won, total: x.total })), acts: [back],
          });
        };
        if (table()) return final();
        board = mountResults(host, { mode: "race", theme: net.theme, rows: named(), time: r.time, best: r.bestLap, laps: r.lapSplits, kicker: "Others are still racing", acts: [back] });
        poll = window.setInterval(() => { if (!fine()) return; if (table()) final(); else board?.update(named()); }, 400);
      }, 900),
    });
  };

  find();
  if (o.code && /^[A-Za-z]{4}$/.test(o.code)) { const say = page!.querySelector<HTMLElement>(".on-say")!; void enter(o.code.toUpperCase(), readName() || cleanName(o.name) || pickedRacer().name, false, say); }
  return { dispose: () => { dead = true; leave(); root.remove(); } };
}
