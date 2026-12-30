/** One online room: who is here, who is the host, which racer everyone gets, and the race they are all in. */
import { RACERS, TRACK_LIST, racerOf } from "../front/roster";
import { SPEED_CLASSES } from "../spikeClass";
import { type Build, packBuild, raceBuild, readBuild } from "../garage";
import type { NetDrive } from "../spikeRivals";
import { type Card, type Link, type NetEvent, type Peer, type Pose, type RacePlan, type RoomSet, type TableRow } from "./link";

export const MAX_PLAYERS = 8;
export const POINTS = [15, 12, 10, 9, 8, 7, 6, 5, 1];
const LETTERS = "BCDFGHJKLMNPQRSTVWXZ";
export const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => LETTERS[b % LETTERS.length]).join("");
const SEND_MS = 66;
const LAPS = 3;
const now = () => performance.now();
const okTheme = (t: string) => (TRACK_LIST.some((x) => x.id === t) ? t : "valles");
const okRacer = (r: string) => RACERS.some((x) => x.id === r);

export type Player = { id: string; name: string; racer: string; host: boolean; me: boolean; racing: boolean };
export type Flags = { spin: boolean; shield: boolean; star: boolean };

/** What the 3D race asks of the network. Racers are always named by racer id, never by index. */
export type RaceNet = {
  me: string;
  theme: string;
  ai: string;
  cls: string;
  slots: Record<string, number>;
  nameOf: (racer: string) => string | undefined;
  buildOf: (racer: string) => Build | null;
  drive: (racer: string) => NetDrive | null;
  flags: (racer: string) => Flags | null;
  /** True about 15 times a second: time to tell the others. */
  due: () => boolean;
  send: (list: { id: string; d: Omit<NetDrive, "age">; f: Flags }[]) => void;
  use: (owner: string, item: string, victim: string) => void;
  horn: () => void;
  onEvent: (fn: (e: NetEvent) => void) => void;
  loaded: () => void;
  go: () => Promise<void>;
  waitingFor: () => string[];
  started: () => void;
  clock: () => number;
  crossed: (racer: string, time: number) => void;
  finish: (racer: string) => number | undefined;
};
export type Session = ReturnType<typeof createSession>;

export function createSession(link: Link, o: { code: string; name: string; racer: string; create: boolean; set: RoomSet }) {
  const card: Card = { n: o.name, r: o.racer, j: Date.now(), h: o.create ? 1 : 0, no: 0, ld: 0, fin: {}, ...(raceBuild() ? { b: packBuild(raceBuild()!) } : {}), ...(o.create ? { set: o.set, plan: null } : {}) };
  let set = o.set, plan: RacePlan | null = null;
  let seenHost = o.create, noHostAt = 0, topTerm = card.h, closed = false;
  let loadAt = 0, firstFin = 0, goAt = 0, sentAt = 0, sig = "";
  const born = now();
  const changed = new Set<() => void>();
  const events = new Set<(e: NetEvent) => void>();
  const push = () => { if (card.h) Object.assign(card, { set, plan }); else { delete card.set; delete card.plan; } link.card({ ...card }); };

  const all = (): { id: string; card: Card; peer: Peer | null }[] => [{ id: link.id, card, peer: null }, ...link.peers().filter((p) => p.card).map((p) => ({ id: p.id, card: p.card!, peer: p }))].sort((a, b) => a.card.j - b.card.j || (a.id < b.id ? -1 : 1));
  const host = () => all().filter((p) => p.card.h > 0).sort((a, b) => b.card.h - a.card.h || (a.id < b.id ? -1 : 1))[0] ?? null;
  const isHost = () => host()?.id === link.id;
  /** First come, first served. Whoever comes second gets the next free racer. */
  const players = (): Player[] => {
    const taken = new Set<string>(), h = host()?.id;
    return all().slice(0, MAX_PLAYERS).map((p) => {
      const racer = okRacer(p.card.r) && !taken.has(p.card.r) ? p.card.r : RACERS.find((r) => !taken.has(r.id))!.id;
      taken.add(racer);
      return { id: p.id, name: p.card.n, racer, host: p.id === h, me: p.id === link.id, racing: p.card.no > 0 };
    });
  };

  /* ---- who drives what ---- */
  const inRace = (id: string) => (id === link.id ? card.no === plan?.no : link.peers().find((p) => p.id === id)?.card?.no === plan?.no);
  const quiet = (id: string) => { const p = link.peers().find((x) => x.id === id); return !p || !p.pose ? (goAt ? (now() - goAt) / 1000 : 0) : (now() - p.at) / 1000; };
  /** The machine that runs the computer racers: the host, or the next one if the host goes silent. */
  const driver = () => {
    const h = host()?.id;
    const ids = Object.values(plan?.seats ?? {}).filter((id) => inRace(id) && (id === link.id || quiet(id) < 4)).sort();
    return h && ids.includes(h) ? h : (ids[0] ?? link.id);
  };
  const ownerOf = (racer: string) => { const id = plan?.seats[racer]; return id && inRace(id) && (id === link.id || quiet(id) < 9) ? id : driver(); };
  let owners: Record<string, string> = {}, ownersAt = -1e9;
  const owner = (racer: string) => {
    if (now() - ownersAt > 250) { ownersAt = now(); owners = Object.fromEntries(RACERS.map((r) => [r.id, ownerOf(r.id)])); }
    return owners[racer]!;
  };
  const poseOf = (racer: string): { p: Pose; age: number } | null => {
    const peer = link.peers().find((x) => x.id === owner(racer));
    const p = peer?.pose?.a.find((x) => x[0] === racer);
    return peer && p ? { p, age: Math.max(0, (now() - peer.pose!.s - peer.off) / 1000) + peer.lag } : null;
  };

  /* ---- finishing ---- */
  const finish = (racer: string): number | undefined => {
    const seat = plan?.seats[racer];
    const from = [seat, driver(), ...Object.values(plan?.seats ?? {})];
    for (const id of from) {
      const c = id === link.id ? card : link.peers().find((p) => p.id === id)?.card;
      if (c && c.no === plan?.no && Number.isFinite(c.fin[racer])) return c.fin[racer];
    }
    return undefined;
  };
  const makeTable = (p: RacePlan): RacePlan => {
    const t = clock();
    const rows = RACERS.map((r) => {
      const f = finish(r.id), at = r.id === seatOf(p) ? myLaps : (poseOf(r.id)?.p[1] ?? aiLaps[r.id] ?? 0.1);
      return { r: r.id, id: p.seats[r.id] ?? `ai:${r.id}`, n: p.names[r.id] ?? racerOf(r.id).name, t: +(f ?? Math.max(t, (t * LAPS) / Math.max(0.3, Math.min(LAPS - 0.01, at)))).toFixed(3), done: f != null };
    }).sort((a, b) => Number(b.done) - Number(a.done) || a.t - b.t);
    const totals = { ...p.totals };
    const table: TableRow[] = rows.map((r, i) => { const won = POINTS[i] ?? 0; totals[r.id] = (totals[r.id] ?? 0) + won; return { ...r, won, total: totals[r.id]! }; });
    return { ...p, phase: "done", table, totals };
  };
  const seatOf = (p: RacePlan) => Object.keys(p.seats).find((r) => p.seats[r] === link.id);
  let myLaps = 0;
  const aiLaps: Record<string, number> = {};
  const clock = () => (goAt ? (now() - goAt) / 1000 : 0);

  const tick = () => {
    if (closed) return;
    const h = host();
    if (h) {
      seenHost = true;
      noHostAt = 0;
      topTerm = Math.max(topTerm, h.card.h);
      if (h.id !== link.id) {
        if (card.h) { card.h = 0; push(); }
        if (h.card.set) set = { ...h.card.set, theme: okTheme(h.card.set.theme) };
        // A new host may not have heard of the race yet, so never step back to an older one.
        const n = h.card.plan ?? null;
        if (n && n.seats && n.slots && (!plan || n.no > plan.no || (n.no === plan.no && (n.phase !== plan.phase)))) plan = { ...n, theme: okTheme(n.theme) };
      }
    } else if (seenHost) {
      noHostAt ||= now();
      // The host left. The player who has been here longest takes over, race and all.
      if (now() - noHostAt > 1800 && all()[0]!.id === link.id) { card.h = topTerm + 1; noHostAt = 0; push(); }
    }
    if (h?.id === link.id && plan) {
      const seated = Object.values(plan.seats).filter((id) => (id === link.id || link.peers().some((p) => p.id === id)));
      if (plan.phase === "load") {
        loadAt ||= now();
        const ready = seated.every((id) => (id === link.id ? card.ld : link.peers().find((p) => p.id === id)?.card?.ld ?? 0) >= plan!.no || (now() - loadAt > 12_000 && !inRace(id)));
        if (ready || now() - loadAt > 75_000) { plan = { ...plan, phase: "go" }; push(); }
      } else if (plan.phase === "go") {
        const racing = Object.entries(plan.seats).filter(([, id]) => inRace(id) && (id === link.id || quiet(id) < 9));
        const over = racing.filter(([r]) => finish(r) != null).length;
        if (over) firstFin ||= now();
        if (!racing.length || over === racing.length || (firstFin && now() - firstFin > 60_000)) { plan = makeTable(plan); push(); }
      }
    }
    if (h?.id === link.id) link.announce(set.open ? { code: o.code, host: card.n, theme: set.theme, players: Math.min(MAX_PLAYERS, all().length), racing: !!plan && plan.phase !== "done" } : null);
    const s = JSON.stringify([players(), set, plan?.no, plan?.phase, h?.id]);
    if (s !== sig) { sig = s; changed.forEach((fn) => fn()); }
  };
  const timer = window.setInterval(tick, 200);
  link.onEvent((from, e) => {
    if (!plan || !inRace(link.id) || (e.o !== "" && plan.seats[e.o] !== from && owner(e.o) !== from)) return;
    events.forEach((fn) => fn(e));
  });
  push();
  tick();

  return {
    code: o.code,
    me: link.id,
    players,
    isHost,
    settings: () => set,
    plan: () => plan,
    waiting: () => link.waiting(),
    /** Alone, and never met a host: the code was wrong. */
    lost: () => !seenHost && now() - born > 22_000,
    full: () => all().findIndex((p) => p.id === link.id) >= MAX_PLAYERS,
    onChange: (fn: () => void) => { changed.add(fn); return () => void changed.delete(fn); },
    pickRacer: (id: string) => { if (okRacer(id)) { card.r = id; push(); tick(); } },
    change: (s: Partial<RoomSet>) => { if (!isHost()) return; set = { ...set, ...s }; push(); tick(); },
    start: () => {
      if (!isHost() || (plan && plan.phase !== "done")) return;
      const seats: Record<string, string> = {}, names: Record<string, string> = {};
      const builds: Record<string, string> = {};
      for (const p of players()) {
        seats[p.racer] = p.id;
        names[p.racer] = p.name;
        const b = readBuild(all().find((x) => x.id === p.id)?.card.b);
        if (b) builds[p.racer] = packBuild(b);
      }
      const order = RACERS.map((r) => r.id);
      for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j]!, order[i]!]; }
      loadAt = firstFin = 0;
      plan = { no: (plan?.no ?? 0) + 1, phase: "load", theme: set.theme, ai: set.ai, cls: SPEED_CLASSES.some((c) => c.id === set.cls) ? set.cls : "cruise", seats, names, builds, slots: Object.fromEntries(order.map((r, i) => [r, i])), totals: plan?.totals ?? {} };
      push();
      tick();
    },
    /** The racer this player has in the current race, if they are in it. */
    seat: () => (plan ? seatOf(plan) : undefined),
    leaveRace: () => { card.no = 0; card.fin = {}; push(); tick(); },
    enterRace: (): RaceNet => {
      const p = plan!, me = seatOf(p)!;
      card.no = p.no;
      card.fin = {};
      goAt = 0;
      firstFin = 0;
      myLaps = 0;
      events.clear();
      ownersAt = -1e9;
      push();
      const mine = () => plan?.no === p.no && card.no === p.no;
      return {
        me, theme: p.theme, ai: p.ai, cls: p.cls, slots: p.slots,
        nameOf: (r) => p.names[r],
        buildOf: (r) => readBuild(p.builds?.[r]),
        drive: (r) => {
          if (!mine() || owner(r) === link.id) return null;
          const x = poseOf(r);
          if (!x) return { p: NaN, lat: 0, v: 0, lv: 0, drift: 0, boost: false, air: 0, age: 0 };
          const [, laps, lat, v, lv, drift, f, air] = x.p;
          return { p: laps, lat: Math.max(-40, Math.min(40, lat)), v: Math.max(-10, Math.min(110, v)), lv: Math.max(-30, Math.min(30, lv)), drift: Math.sign(drift), boost: (f & 1) > 0, air: Math.max(0, Math.min(25, air)), age: x.age };
        },
        flags: (r) => { if (!mine() || owner(r) === link.id) return null; const f = poseOf(r)?.p[6] ?? 0; return { spin: (f & 2) > 0, shield: (f & 4) > 0, star: (f & 8) > 0 }; },
        due: () => mine() && now() - sentAt >= SEND_MS,
        send: (list) => {
          sentAt = now();
          const a: Pose[] = [];
          for (const { id, d, f } of list) {
            if (id === me) myLaps = d.p;
            else { aiLaps[id] = d.p; if (owner(id) !== link.id) continue; }
            a.push([id, +d.p.toFixed(5), +d.lat.toFixed(2), +d.v.toFixed(1), +d.lv.toFixed(1), d.drift, (d.boost ? 1 : 0) | (f.spin ? 2 : 0) | (f.shield ? 4 : 0) | (f.star ? 8 : 0), +d.air.toFixed(2)]);
          }
          link.pose({ s: Math.round(now()), a });
        },
        use: (r, i, v) => link.event({ k: "use", o: r, i, v }),
        horn: () => link.event({ k: "horn", o: me }),
        onEvent: (fn) => void events.add(fn),
        loaded: () => { card.ld = p.no; push(); tick(); },
        go: () => new Promise((res) => {
          const look = () => { if (closed || !mine() || plan!.phase !== "load") { window.clearInterval(t); res(); } };
          const t = window.setInterval(look, 40);
          look();
        }),
        waitingFor: () => Object.entries(p.seats).filter(([, id]) => id !== link.id && (link.peers().find((x) => x.id === id)?.card?.ld ?? p.no) < p.no).map(([r]) => p.names[r] ?? "Racer"),
        started: () => { goAt = now(); },
        clock,
        crossed: (r, t) => {
          if (!mine() || card.fin[r] != null) return;
          card.fin[r] = +t.toFixed(3);
          push();
        },
        finish: (r) => (mine() ? finish(r) : undefined),
      };
    },
    close: () => { closed = true; window.clearInterval(timer); changed.clear(); link.announce(null); link.close(); },
  };
}
