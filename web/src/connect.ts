/** Online play for the public page, which has no server: public Nostr relays introduce the players, then browsers talk directly. */
import { joinRoom } from "trystero";
import { type Card, type Connector, type NetEvent, newPeer, okCard, okEvent, okRoom, type OpenRoom, type Peer, takePose } from "@/game/online/link";

const relay = (() => { try { const u = localStorage.getItem("drr-relay"); return u && /^ws:\/\/127\.0\.0\.1:\d+$/.test(u) ? [u] : undefined; } catch { return undefined; } })();
const config = { appId: "dogelon-rocket-rally-v3", relayConfig: relay ? { urls: relay, redundancy: 1 } : { redundancy: 6 } };
const quiet = () => undefined;

/** One shared room where open races are listed. Joined only while somebody looks at the list or hosts an open race. */
const board = (() => {
  let room: ReturnType<typeof joinRoom> | null = null, mine: OpenRoom | null = null, timer = 0, users = 0, shut = 0;
  let tell: ((r: OpenRoom | null, to?: string) => void) | null = null;
  const seen = new Map<string, { r: OpenRoom; at: number }>();
  const fans = new Set<(l: OpenRoom[]) => void>();
  const show = () => { const l = [...seen.values()].filter((x) => Date.now() - x.at < 15_000).map((x) => x.r); fans.forEach((f) => f(l)); };
  const hold = () => {
    users++;
    window.clearTimeout(shut);
    if (room) return;
    room = joinRoom(config, "open-races");
    const act = room.makeAction<string>("open");
    tell = (r, to) => void act.send(JSON.stringify(r), to ? { target: to } : undefined).catch(quiet);
    act.onMessage((d, { peerId }) => {
      let r: OpenRoom | null = null;
      try { r = okRoom(JSON.parse(String(d))); } catch { /* not ours */ }
      if (r) seen.set(peerId, { r, at: Date.now() }); else seen.delete(peerId);
      show();
    });
    room.onPeerJoin(({ peerId }) => { if (mine) tell?.(mine, peerId); });
    room.onPeerLeave(({ peerId }) => { seen.delete(peerId); show(); });
    timer = window.setInterval(() => { if (mine) tell?.(mine); show(); }, 5000);
  };
  const drop = () => {
    if (--users > 0) return;
    users = 0;
    // Wait a little: going from the list to a lobby would otherwise leave and rejoin at once.
    shut = window.setTimeout(() => { window.clearInterval(timer); void room?.leave().catch(quiet); room = null; tell = null; seen.clear(); }, 4000);
  };
  return {
    watch: (fn: (l: OpenRoom[]) => void) => { hold(); fans.add(fn); fn([...seen.values()].map((x) => x.r)); return () => { fans.delete(fn); drop(); }; },
    announce: (r: OpenRoom | null) => {
      const same = JSON.stringify(r) === JSON.stringify(mine);
      if (same) return;
      const was = mine;
      mine = r;
      if (r && !was) hold();
      tell?.(r);
      if (!r && was) drop();
    },
  };
})();

export const webConnector = (): Connector => ({
  open: async (code) => {
    const room = joinRoom(config, `race-${code}`);
    const { peerId: id } = await room.getSelf() as { peerId: string };
    const map = new Map<string, Peer>();
    const hear = new Set<(from: string, e: NetEvent) => void>();
    let mine: Card | null = null;
    const act = room.makeAction<string>("m");
    const send = (d: unknown, to?: string) => { if (map.size || to) void act.send(JSON.stringify(d), to ? { target: to } : undefined).catch(quiet); };
    const get = (p: string) => { let x = map.get(p); if (!x) map.set(p, (x = newPeer(p))); return x; };
    room.onPeerJoin(({ peerId }) => { get(peerId); if (mine) send({ c: mine }, peerId); });
    room.onPeerLeave(({ peerId }) => void map.delete(peerId));
    act.onMessage((raw, { peerId }) => {
      let d: Record<string, unknown>;
      try { d = JSON.parse(String(raw)) as Record<string, unknown>; } catch { return; }
      if (!d || typeof d !== "object") return;
      const peer = get(peerId);
      if (d.c) peer.card = okCard(d.c) ?? peer.card;
      if (d.p) takePose(peer, d.p);
      const e = d.e ? okEvent(d.e) : null;
      if (e) hear.forEach((fn) => fn(peerId, e));
    });
    let n = 0;
    const beat = window.setInterval(() => {
      if (mine) send({ c: mine });
      if (n++ % 3 === 0) for (const p of map.values()) void room.ping(p.id).then((ms) => { p.lag = Math.min(0.2, ms / 2000); }).catch(quiet);
    }, 1000);
    return {
      id,
      peers: () => [...map.values()],
      card: (c) => { mine = c; send({ c }); },
      pose: (p) => send({ p }),
      event: (e) => send({ e }),
      onEvent: (fn) => void hear.add(fn),
      announce: board.announce,
      waiting: () => 0,
      close: () => { window.clearInterval(beat); board.announce(null); void room.leave().catch(quiet); },
    };
  },
  watch: board.watch,
  invite: (code) => `${location.origin}${location.pathname}?race=${code}`,
});

