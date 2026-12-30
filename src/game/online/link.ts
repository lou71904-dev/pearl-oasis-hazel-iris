/** How players reach each other. One interface, two carriers: direct browser links (the site) and a Claude room (the test page). */
import { P2PRoom } from "@/lib/multiplayer/p2p";

/** Slow facts about one player. Always sent whole, so a lost message never matters. */
export type Card = {
  /** Nickname, wanted racer, when they came in, host term (0 = not host). */
  n: string;
  r: string;
  j: number;
  h: number;
  /** Which race they are in (0 = lobby), whether it has loaded, and the finishes they vouch for. */
  no: number;
  ld: number;
  fin: Record<string, number>;
  /** The rocket they built, when they fly their own. */
  b?: string;
  /** Host only. */
  set?: RoomSet;
  plan?: RacePlan | null;
};
export type RoomSet = { theme: string; ai: string; cls: string; open: boolean };
export type TableRow = { r: string; id: string; n: string; t: number; done: boolean; won: number; total: number };
export type RacePlan = {
  no: number;
  phase: "load" | "go" | "done";
  theme: string;
  ai: string;
  cls: string;
  /** racer -> player id. Racers not listed are driven by the computer. */
  seats: Record<string, string>;
  names: Record<string, string>;
  builds?: Record<string, string>;
  slots: Record<string, number>;
  table?: TableRow[];
  /** Points so far, by player id or "ai:racer". */
  totals: Record<string, number>;
};
/** racer, laps, side, speed, side speed, drift, flags, height */
export type Pose = [string, number, number, number, number, number, number, number];
export type PosePack = { s: number; a: Pose[] };
export type NetEvent = { k: "use"; o: string; i: string; v: string } | { k: "horn"; o: string };
export type Peer = { id: string; card: Card | null; pose: PosePack | null; /** when it came, and the best clock offset seen */ at: number; off: number; lag: number };
export type OpenRoom = { code: string; host: string; theme: string; players: number; racing: boolean };
export type Link = {
  id: string;
  peers: () => Peer[];
  card: (c: Card) => void;
  pose: (p: PosePack) => void;
  event: (e: NetEvent) => void;
  onEvent: (fn: (from: string, e: NetEvent) => void) => void;
  /** Tells strangers about this room, or hides it. */
  announce: (room: OpenRoom | null) => void;
  /** Players the network knows about but that we cannot reach yet. */
  waiting: () => number;
  close: () => void;
};
export type Connector = {
  open: (code: string) => Promise<Link>;
  /** Rooms anyone may join. Calls back with the full list each time it changes. */
  watch: (fn: (rooms: OpenRoom[]) => void) => () => void;
  /** Address a friend can open to land in this room, when there is one. */
  invite: (code: string) => string | null;
};

const now = () => performance.now();
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object";
export const cleanName = (s: unknown) => String(s ?? "").replace(/[\p{C}<>]/gu, "").trim().slice(0, 12);
export const okCard = (c: unknown): Card | null => (isObj(c) && typeof c.n === "string" && typeof c.r === "string" && Number.isFinite(c.j) && Number.isFinite(c.h) && Number.isFinite(c.no) && isObj(c.fin) ? { ...(c as unknown as Card), n: cleanName(c.n) || "Racer" } : null);
const okPose = (p: unknown): PosePack | null => (isObj(p) && Number.isFinite(p.s) && Array.isArray(p.a) && p.a.length <= 9 && p.a.every((x) => Array.isArray(x) && typeof x[0] === "string" && x.slice(1, 8).length === 7 && x.slice(1, 8).every(Number.isFinite)) ? (p as unknown as PosePack) : null);
export const okEvent = (e: unknown): NetEvent | null => (isObj(e) && (e.k === "use" || e.k === "horn") && typeof e.o === "string" ? (e as unknown as NetEvent) : null);
export const newPeer = (id: string): Peer => ({ id, card: null, pose: null, at: 0, off: Infinity, lag: 0.03 });
export const takePose = (p: Peer, raw: unknown) => {
  const pose = okPose(raw);
  if (!pose || (p.pose && pose.s <= p.pose.s)) return;
  p.pose = pose;
  p.at = now();
  // The quickest message so far sets the clock. It creeps back up so a clock that drifts is forgiven.
  p.off = Math.min(p.off + 0.05, p.at - pose.s);
};
export const okRoom = (r: unknown): OpenRoom | null => (isObj(r) && /^[A-Z]{4}$/.test(String(r.code)) ? { code: String(r.code), host: cleanName(r.host) || "Racer", theme: String(r.theme).slice(0, 20), players: Math.max(1, Math.min(8, Number(r.players) || 1)), racing: !!r.racing } : null);

/* ------------------------------------------------ the site: browser to browser */
const PRE = "drr3-";
export const siteConnector = (): Connector => ({
  open: async (code) => {
    const id = Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]).join("");
    const map = new Map<string, Peer>();
    const hear = new Set<(from: string, e: NetEvent) => void>();
    let mine: Card | null = null, linked = 0, known = 0;
    // The room keeps this object, so changing the name here changes what the next poll announces.
    const opts = {
      room: PRE + code, selfId: id, name: "",
      onPeersChanged: (list: { id: string; connectionState: string; rttMs: number | null }[]) => {
        known = list.length;
        const live = new Set<string>();
        for (const p of list) {
          if (p.connectionState !== "connected") { if (map.has(p.id) && p.connectionState === "disconnected") live.add(p.id); continue; }
          live.add(p.id);
          const peer = map.get(p.id) ?? newPeer(p.id);
          if (p.rttMs != null) peer.lag = Math.min(0.2, p.rttMs / 2000);
          map.set(p.id, peer);
        }
        for (const k of map.keys()) if (!live.has(k)) map.delete(k);
        linked = map.size;
        if (mine) room.send({ c: mine });
      },
      onMessage: (from: string, d: unknown) => {
        if (!isObj(d)) return;
        let peer = map.get(from);
        if (!peer) map.set(from, (peer = newPeer(from)));
        if (d.c) peer.card = okCard(d.c) ?? peer.card;
        if (d.p) takePose(peer, d.p);
        const e = d.e ? okEvent(d.e) : null;
        if (e) hear.forEach((fn) => fn(from, e));
      },
    };
    const room = new P2PRoom(opts);
    await room.join();
    const beat = window.setInterval(() => { if (mine) room.send({ c: mine }); }, 1000);
    return {
      id,
      peers: () => [...map.values()],
      card: (c) => { mine = c; room.send({ c }); },
      pose: (p) => room.broadcast({ p }),
      event: (e) => room.send({ e }),
      onEvent: (fn) => void hear.add(fn),
      announce: (r) => { opts.name = r ? `*${r.players}|${r.racing ? 1 : 0}|${r.theme}|${r.host}`.slice(0, 64) : ""; },
      waiting: () => Math.max(0, known - linked),
      close: () => { window.clearInterval(beat); room.close(); },
    };
  },
  watch: (fn) => {
    let dead = false, timer = 0;
    const look = async () => {
      try {
        const res = await fetch(`/api/rtc?list=${PRE}`);
        const body = (await res.json()) as { rooms?: { room: string; name: string }[] };
        if (!dead) fn((body.rooms ?? []).map((r) => { const [n, racing, theme, host] = r.name.slice(1).split("|"); return okRoom({ code: r.room.slice(PRE.length), players: n, racing: racing === "1", theme, host }); }).filter((r): r is OpenRoom => !!r));
      } catch { /* the next look may work */ }
      if (!dead) timer = window.setTimeout(look, 3500);
    };
    void look();
    return () => { dead = true; window.clearTimeout(timer); };
  },
  invite: (code) => `${location.origin}${location.pathname}?race=${code}`,
});

/* ------------------------------------------------ the test page: a Claude room */
type RoomPeer = { peer: string; sameTab: boolean; kind: string; presence: Record<string, unknown> };
type RoomApi = {
  emit: (t: string, d: unknown) => Promise<void>;
  on: (t: string, fn: (m: RoomPeer & { data?: unknown }) => void) => () => void;
  presence: (p: Record<string, unknown>) => Promise<void>;
  peers: () => readonly RoomPeer[];
  onPeers: (fn: (c: { peers: readonly RoomPeer[] }) => void) => () => void;
};
type RoomRoot = RoomApi & { join: (name: string) => Promise<RoomApi & { leave: () => Promise<void> }> };
export const claudeConnector = (root: RoomRoot): Connector => ({
  open: async (code) => {
    const room = await root.join(`race-${code.toLowerCase()}`);
    const map = new Map<string, Peer>();
    const hear = new Set<(from: string, e: NetEvent) => void>();
    let id = root.peers().find((p) => p.sameTab)?.peer ?? "";
    const quiet = () => undefined;
    const off = room.onPeers(({ peers }) => {
      const live = new Set<string>();
      for (const p of peers) {
        if (p.sameTab) { id = p.peer; continue; }
        if (p.kind !== "viewer") continue;
        live.add(p.peer);
        const peer = map.get(p.peer) ?? newPeer(p.peer);
        peer.lag = 0.06;
        map.set(p.peer, peer);
        peer.card = okCard(p.presence.c) ?? peer.card;
        takePose(peer, p.presence.p);
      }
      for (const k of map.keys()) if (!live.has(k)) map.delete(k);
    });
    const offE = room.on("ev", (m) => { const e = m.sameTab ? null : okEvent(m.data); if (e) hear.forEach((fn) => fn(m.peer, e)); });
    for (let i = 0; !id && i < 40; i++) { await new Promise((r) => setTimeout(r, 100)); id = room.peers().find((p) => p.sameTab)?.peer ?? ""; }
    if (!id) throw new Error("no room");
    return {
      id,
      peers: () => [...map.values()],
      card: (c) => void room.presence({ c }).catch(quiet),
      pose: (p) => void room.presence({ p }).catch(quiet),
      event: (e) => void room.emit("ev", e).catch(quiet),
      onEvent: (fn) => void hear.add(fn),
      announce: (r) => void root.presence({ open: r }).catch(quiet),
      waiting: () => 0,
      close: () => { off(); offE(); void root.presence({ open: null }).catch(quiet); void room.leave().catch(quiet); },
    };
  },
  watch: (fn) => root.onPeers(({ peers }) => fn(peers.filter((p) => !p.sameTab).map((p) => okRoom(p.presence.open)).filter((r): r is OpenRoom => !!r))),
  invite: () => null,
});
