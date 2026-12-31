/**
 * Keeps a player's progress safe. Three layers, each covering for the one before it:
 *  1. The browser's own storage, written the moment something happens.
 *  2. A second copy in the browser's database, put back if the first is lost or damaged.
 *  3. A save code. It locks a copy of the progress and leaves it on several public relays (the ones that already introduce online players),
 *     so the same code brings everything back on another device or after the browser has been wiped. The code never leaves the player's hands.
 * Merging never takes anything away: what is done on either side stays done.
 */
import { schnorr } from "@noble/secp256k1";

const flushes = new Set<() => void>();
/* ------------------------------------------------------------------ storage that works even when the browser refuses */
const memory = new Map<string, string>();
let blocked = false;
try { if (typeof window !== "undefined") { localStorage.setItem("drr-try", "1"); localStorage.removeItem("drr-try"); } } catch { blocked = true; }
export const kv = {
  get: (k: string): string | null => { if (memory.has(k)) return memory.get(k)!; try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); memory.delete(k); } catch { memory.set(k, v); blocked = true; } },
  del: (k: string) => { memory.delete(k); try { localStorage.removeItem(k); } catch { /* nothing there */ } },
};
const read = <T,>(k: string): T | null => { try { const v = JSON.parse(kv.get(k) ?? "null") as T | null; return v && typeof v === "object" ? v : null; } catch { return null; } };
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const strs = (x: unknown, max = 60): string[] => (Array.isArray(x) ? x.filter((v): v is string => typeof v === "string" && v.length < 40).slice(0, max) : []);
const num = (x: unknown, hi = 1e9) => (typeof x === "number" && Number.isFinite(x) ? Math.max(0, Math.min(hi, x)) : 0);

/* ------------------------------------------------------------------ what is saved */
const GARAGE = "drr-garage", DAILY = "drr-daily", CUPS = "drr-cups", RUN = "drr-cup-run", META = "drr-save", GHOST = "drr-ghost3d-";
/** Choices rather than achievements: the newest one wins. */
const PICKS = ["drr-sprite", "drr-class", "drr-nick"];
type Garage = { build: Record<string, string>; own: boolean; done: Record<string, 1>; at: Record<string, number | string[]>; fresh: string[] };
export type Daily = { day: string; streak: number; best: number; total: number; log: string[] };
/** A Grand Prix that is still going. */
export type CupRun = { racer: string; cup: string; round: number; points: Record<string, number>; ai: string; day: number };
type Ghost = { lap: number; d: number[] };
export type Doc = { v: 1; t: number; garage: Garage | null; daily: Daily | null; cups: Record<string, number>; run: CupRun | null; picks: Record<string, string>; ghosts: Record<string, Ghost> };

const okGarage = (x: unknown): Garage | null => {
  if (!isObj(x)) return null;
  const done: Garage["done"] = {}, at: Garage["at"] = {}, build: Record<string, string> = {};
  if (isObj(x.done)) for (const k of Object.keys(x.done).slice(0, 200)) if (x.done[k]) done[k.slice(0, 40)] = 1;
  if (isObj(x.at)) for (const [k, v] of Object.entries(x.at).slice(0, 200)) at[k.slice(0, 40)] = Array.isArray(v) ? strs(v) : num(v, 1e6);
  if (isObj(x.build)) for (const [k, v] of Object.entries(x.build).slice(0, 20)) if (typeof v === "string") build[k] = v.slice(0, 40);
  return { build, own: x.own === true, done, at, fresh: strs(x.fresh, 80) };
};
const DAY = /^\d{4}-\d\d-\d\d$/;
export const okDaily = (x: unknown): Daily | null => {
  if (!isObj(x) || typeof x.day !== "string" || !DAY.test(x.day)) return null;
  const streak = Math.max(1, num(x.streak, 9999)), log = strs(x.log, 400).filter((d) => DAY.test(d));
  // Saves from before the log existed still know how long the streak was.
  if (!log.length) { const d = new Date(`${x.day}T12:00:00Z`); for (let i = 0; i < Math.min(streak, 60); i++) { log.unshift(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() - 1); } }
  return { day: x.day, streak, best: Math.max(streak, num(x.best, 9999)), total: Math.max(streak, num(x.total, 99999)), log };
};
const okCups = (x: unknown) => { const o: Record<string, number> = {}; if (isObj(x)) for (const [k, v] of Object.entries(x).slice(0, 20)) if (v === 1 || v === 2 || v === 3) o[k.slice(0, 20)] = v; return o; };
const okRun = (x: unknown): CupRun | null => (isObj(x) && typeof x.cup === "string" && typeof x.ai === "string" && (x.round === 1 || x.round === 2) && isObj(x.points) ? { racer: typeof x.racer === "string" ? x.racer.slice(0, 20) : "dogelon", cup: x.cup.slice(0, 20), ai: x.ai.slice(0, 10), round: x.round, day: num(x.day, 1e15), points: Object.fromEntries(Object.entries(x.points).slice(0, 12).map(([k, v]) => [k.slice(0, 20), num(v, 99)])) } : null);
const okGhost = (x: unknown): Ghost | null => (isObj(x) && typeof x.lap === "number" && x.lap > 5 && x.lap < 3600 && Array.isArray(x.d) && x.d.length < 40000 && x.d.every(Number.isFinite) ? { lap: x.lap, d: x.d as number[] } : null);
export const okDoc = (x: unknown): Doc | null => {
  if (!isObj(x) || x.v !== 1) return null;
  const picks: Doc["picks"] = {}, ghosts: Doc["ghosts"] = {};
  if (isObj(x.picks)) for (const k of PICKS) if (typeof x.picks[k] === "string") picks[k] = (x.picks[k] as string).slice(0, 24);
  if (isObj(x.ghosts)) for (const [k, v] of Object.entries(x.ghosts).slice(0, 40)) { const g = okGhost(v); if (g && /^[\w-]{1,30}$/.test(k)) ghosts[k] = g; }
  // Nothing may claim to be newer than now, or it would win every argument.
  return { v: 1, t: Math.min(num(x.t, 1e15), Date.now()), garage: okGarage(x.garage), daily: okDaily(x.daily), cups: okCups(x.cups), run: okRun(x.run), picks, ghosts };
};

type Meta = { t: number; code?: string; sent?: number; hash?: Record<string, string>; last?: number };
const meta = (): Meta => read<Meta>(META) ?? { t: 0 };
const setMeta = (m: Partial<Meta>) => kv.set(META, JSON.stringify({ ...meta(), ...m }));

export function snapshot(): Doc {
  flushes.forEach((f) => f());
  const ghosts: Doc["ghosts"] = {}, picks: Doc["picks"] = {};
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i)!; if (k.startsWith(GHOST)) { const g = okGhost(read(k)); if (g) ghosts[k.slice(GHOST.length)] = g; } } } catch { /* private window */ }
  for (const k of memory.keys()) if (k.startsWith(GHOST)) { const g = okGhost(read(k)); if (g) ghosts[k.slice(GHOST.length)] = g; }
  for (const k of PICKS) { const v = kv.get(k); if (v) picks[k] = v; }
  return { v: 1, t: meta().t, garage: okGarage(read(GARAGE)), daily: okDaily(read(DAILY)), cups: okCups(read(CUPS)), run: okRun(read(RUN)), picks, ghosts };
}

const dayBefore = (d: string) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() - 1); return x.toISOString().slice(0, 10); };
export function mergeDaily(a: Daily | null, b: Daily | null): Daily | null {
  if (!a || !b) return a ?? b;
  const log = [...new Set([...a.log, ...b.log])].sort().slice(-400);
  const day = a.day > b.day ? a.day : b.day;
  // Days won on two devices join up into one run.
  let run = 0; for (let d = day; log.includes(d); d = dayBefore(d)) run++;
  const late = Math.max(a.day === day ? a.streak : 0, b.day === day ? b.streak : 0), streak = Math.max(late, run);
  return { day, streak, best: Math.max(a.best, b.best, streak), total: Math.max(a.total, b.total, log.length), log };
}
export function merge(a: Doc, b: Doc): Doc {
  const [newer, older] = a.t >= b.t ? [a, b] : [b, a];
  let garage = newer.garage ?? older.garage;
  if (newer.garage && older.garage) {
    const n = newer.garage, o = older.garage, done = { ...o.done, ...n.done }, at: Garage["at"] = {};
    for (const k of new Set([...Object.keys(o.at), ...Object.keys(n.at)])) {
      if (done[k]) continue;
      const x = n.at[k], y = o.at[k];
      at[k] = Array.isArray(x) || Array.isArray(y) ? [...new Set([...(Array.isArray(x) ? x : []), ...(Array.isArray(y) ? y : [])])] : Math.max(x ?? 0, y ?? 0);
    }
    const more = Object.keys(o.done).some((k) => !n.done[k]);
    garage = { build: { ...o.build, ...n.build }, own: n.own, done, at, fresh: more ? [...new Set([...n.fresh, ...o.fresh])] : n.fresh };
  }
  const cups = { ...a.cups }; for (const [k, v] of Object.entries(b.cups)) cups[k] = Math.min(cups[k] ?? 9, v);
  const ghosts = { ...a.ghosts }; for (const [k, g] of Object.entries(b.ghosts)) if (!ghosts[k] || g.lap < ghosts[k]!.lap) ghosts[k] = g;
  return { v: 1, t: newer.t, garage, daily: mergeDaily(a.daily, b.daily), cups, run: newer.run, picks: { ...older.picks, ...newer.picks }, ghosts };
}
/** Put a save in place. The game is told, so open pages show it straight away. */
function put(d: Doc, wipe = false) {
  if (wipe) { for (const k of [GARAGE, DAILY, CUPS, RUN]) kv.del(k); for (const g of Object.keys(snapshot().ghosts)) kv.del(GHOST + g); }
  if (d.garage) kv.set(GARAGE, JSON.stringify(d.garage));
  if (d.daily) kv.set(DAILY, JSON.stringify(d.daily));
  kv.set(CUPS, JSON.stringify(d.cups));
  if (d.run) kv.set(RUN, JSON.stringify(d.run)); else kv.del(RUN);
  for (const [k, v] of Object.entries(d.picks)) kv.set(k, v);
  for (const [k, g] of Object.entries(d.ghosts)) kv.set(GHOST + k, JSON.stringify(g));
  setMeta({ t: d.t });
  loaded.forEach((f) => f());
  void spare.put({ doc: snapshot(), code: meta().code });
  tell();
}

/* ------------------------------------------------------------------ telling the rest of the game */
/** Anything the game has not written down yet gets written before a copy is taken. */
export const beforeCopy = (f: () => void) => void flushes.add(f);
const loaded = new Set<() => void>(), heard = new Set<() => void>();
/** Runs when progress has been replaced from outside, so anything held in memory must be read again. */
export const onLoaded = (f: () => void) => { loaded.add(f); return () => void loaded.delete(f); };
/** Runs when the save state changes. */
export const onStatus = (f: () => void) => { heard.add(f); return () => void heard.delete(f); };
const tell = () => heard.forEach((f) => f());
export type Status = { at: number; blocked: boolean; code: string | null; backup: "off" | "busy" | "ok" | "wait"; backupAt: number };
let state: "ok" | "busy" | "wait" = "wait";
export const status = (): Status => { const m = meta(); return { at: m.t, blocked, code: m.code ?? null, backup: m.code ? state : "off", backupAt: m.sent ?? 0 }; };
export const hasProgress = (d = snapshot()) => !!(d.garage && (Object.keys(d.garage.done).length || Object.keys(d.garage.at).length)) || !!d.daily || Object.keys(d.cups).length > 0 || Object.keys(d.ghosts).length > 0;

/* ------------------------------------------------------------------ second copy on this device */
const base = () => new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open("drr-save", 1); r.onupgradeneeded = () => r.result.createObjectStore("s"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error ?? new Error("no database")); });
const spare = {
  put: async (v: unknown) => { try { const d = await base(); await new Promise<void>((ok, no) => { const t = d.transaction("s", "readwrite"); t.objectStore("s").put(v, "now"); t.oncomplete = () => ok(); t.onerror = () => no(t.error); }); d.close(); } catch { /* one copy is still something */ } },
  get: async () => { try { const d = await base(), v = await new Promise<unknown>((ok) => { const r = d.transaction("s").objectStore("s").get("now"); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); }); d.close(); return v; } catch { return null; } },
};

let copyTimer = 0, sendTimer = 0;
/** Something worth keeping has just been written. `big` moments are backed up at once, small ones within a minute. */
export function mark(big = false) {
  if (typeof window === "undefined") return;
  setMeta({ t: Date.now() });
  copyTimer ||= window.setTimeout(() => { copyTimer = 0; void spare.put({ doc: snapshot(), code: meta().code }); }, 1500);
  if (meta().code) {
    state = state === "busy" ? "busy" : "wait";
    if (big) { window.clearTimeout(sendTimer); sendTimer = window.setTimeout(send, 2500); } else sendTimer ||= window.setTimeout(send, 60_000);
  }
  if (big) { tell(); void navigator.storage?.persist?.().catch(() => false); }
}

/* ------------------------------------------------------------------ the save code */
const ABC = "ABCDEFGHJKMNPQRSTVWXYZ23456789", LEN = 12;
const check = (s: string) => ABC[[...s].reduce((n, c, i) => (n * 31 + ABC.indexOf(c) * (i + 3)) % 9973, 7) % ABC.length]!;
export const makeCode = () => { let s = ""; while (s.length < LEN - 1) for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < 240 && s.length < LEN - 1) s += ABC[b % 30]; return s + check(s); };
export const showCode = (c: string) => c.replace(/(.{4})(?=.)/g, "$1-");
/** What the player typed, tidied up. Null when it cannot be a real code. */
export const readCode = (s: string): string | null => { const c = s.toUpperCase().replace(/[^A-Z0-9]/g, ""); return c.length === LEN && [...c].every((x) => ABC.includes(x)) && check(c.slice(0, -1)) === c.at(-1) ? c : null; };

type Keys = { sign: Uint8Array; pub: string; lock: CryptoKey };
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const utf = (s: string) => new TextEncoder().encode(s);
const keyring = new Map<string, Promise<Keys>>();
/** The code is stretched a few hundred thousand times, so guessing codes is hopeless. */
const keysOf = (code: string) => {
  let k = keyring.get(code);
  if (!k) keyring.set(code, (k = (async () => {
    const raw = await crypto.subtle.importKey("raw", utf(code), "PBKDF2", false, ["deriveBits"]);
    const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: utf("dogelon-rocket-rally-save-1"), iterations: 300_000 }, raw, 512)), sign = bits.slice(0, 32);
    return { sign, pub: hex(schnorr.getPublicKey(sign)), lock: await crypto.subtle.importKey("raw", bits.slice(32), "AES-GCM", false, ["encrypt", "decrypt"]) };
  })()));
  return k;
};
const pump = async (b: Uint8Array, s: { readable: ReadableStream; writable: WritableStream }) => new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(s as ReadableWritablePair)).arrayBuffer());
const b64 = (b: Uint8Array) => { let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
const seal = async (k: Keys, v: unknown) => {
  let body = utf(JSON.stringify(v)), kind = 0;
  if (typeof CompressionStream !== "undefined") { body = await pump(body, new CompressionStream("gzip")) as typeof body; kind = 1; }
  const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k.lock, body)), out = new Uint8Array(13 + c.length);
  out[0] = kind; out.set(iv, 1); out.set(c, 13); return b64(out);
};
const unseal = async (k: Keys, s: string): Promise<unknown> => {
  const b = Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); let body = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(1, 13) }, k.lock, b.slice(13)));
  if (b[0] === 1) body = await pump(body, new DecompressionStream("gzip")) as typeof body;
  return JSON.parse(new TextDecoder().decode(body));
};

/* ------------------------------------------------------------------ the relays */
const RELAYS = ["wss://relay.damus.io", "wss://nos.lol", "wss://relay.primal.net", "wss://relay.ditto.pub", "wss://relay.nostr.net", "wss://nostr-pub.wellorder.net", "wss://nostr.data.haus", "wss://relay.snort.social", "wss://relay.nostrhub.fr", "wss://nostr.sathoarder.com", "wss://nostr.azzamo.net"];
const relays = () => { const t = kv.get("drr-relay"); return t && /^ws:\/\/127\.0\.0\.1:\d+(,ws:\/\/127\.0\.0\.1:\d+)*$/.test(t) ? t.split(",") : RELAYS; };
/** Stored for apps, one per name, the newest replacing the last. */
const KIND = 30078, NAME = "drr1";
type Ev = { id: string; pubkey: string; created_at: number; kind: number; tags: string[][]; content: string; sig: string };
const event = async (k: Keys, name: string, content: string, at: number): Promise<Ev> => {
  const e = { pubkey: k.pub, created_at: at, kind: KIND, tags: [["d", name]], content };
  const id = new Uint8Array(await crypto.subtle.digest("SHA-256", utf(JSON.stringify([0, e.pubkey, e.created_at, e.kind, e.tags, e.content]))));
  return { ...e, id: hex(id), sig: hex(await schnorr.signAsync(id, k.sign)) };
};
/** Talks to one relay until `run` says it is finished or time is up. */
const visit = (url: string, ms: number, open: (say: (m: unknown[]) => void) => void, hear: (m: unknown[], done: (ok: boolean) => void) => void) => new Promise<boolean>((ok) => {
  let ws: WebSocket; const end = (v: boolean) => { window.clearTimeout(t); try { ws.close(); } catch { /* never opened */ } ok(v); }, t = window.setTimeout(() => end(false), ms);
  try { ws = new WebSocket(url); } catch { return end(false); }
  ws.onopen = () => open((m) => ws.send(JSON.stringify(m)));
  ws.onerror = () => end(false);
  ws.onclose = () => end(false);
  ws.onmessage = (e) => { try { const m = JSON.parse(String(e.data)) as unknown; if (Array.isArray(m)) hear(m, end); } catch { /* not for us */ } };
});
/** How many relays took every one of these. */
const publish = async (evs: Ev[]) => {
  const got = await Promise.all(relays().map((u) => { const need = new Set(evs.map((e) => e.id)); return visit(u, 12_000, (say) => evs.forEach((e) => say(["EVENT", e])), (m, done) => { if (m[0] !== "OK") return; if (m[2] !== true && !/duplicate|have newer/i.test(String(m[3]))) return done(false); need.delete(String(m[1])); if (!need.size) done(true); }); }));
  return got.filter(Boolean).length;
};
/** Everything saved under a code, from every relay that answers, joined together. */
async function fetchSave(code: string): Promise<{ doc: Doc | null; answered: number }> {
  const k = await keysOf(code), evs = new Map<string, Ev>(); let answered = 0, first = 0;
  await new Promise<void>((ok) => {
    const all = relays(); let left = all.length; const seen = new Set<string>();
    const poll = window.setInterval(() => { if (first && performance.now() - first > 1800) fin(); }, 200), fin = () => { window.clearInterval(poll); ok(); };
    for (const u of all) void visit(u, 8000, (say) => say(["REQ", "s", { kinds: [KIND], authors: [k.pub], limit: 60 }]), (m, done) => {
      if (m[0] === "EVENT" && isObj(m[2])) { const e = m[2] as unknown as Ev; if (e.pubkey === k.pub && typeof e.content === "string" && e.content.length < 200_000 && !seen.has(e.id)) { seen.add(e.id); evs.set(e.id, e); } }
      else if (m[0] === "EOSE") { answered++; if (evs.size) first ||= performance.now(); done(true); }
      else if (m[0] === "CLOSED") done(false);
    }).then(() => { if (!--left) fin(); });
  });
  let doc: Doc | null = null; const ghosts: Doc["ghosts"][] = [];
  for (const e of evs.values()) {
    try {
      const x = await unseal(k, e.content), name = e.tags.find((t) => t[0] === "d")?.[1] ?? "";
      if (name === NAME) { const d = okDoc(x); if (d) doc = doc ? merge(doc, d) : d; }
      else if (isObj(x)) ghosts.push(okDoc({ v: 1, ghosts: x })?.ghosts ?? {});
    } catch { /* someone else's, or damaged on the way */ }
  }
  if (doc) for (const g of ghosts) doc = merge(doc, { ...doc, t: 0, ghosts: g });
  return { doc, answered };
}
const digest = async (s: string) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", utf(s)))).slice(0, 16);

let sending = false, again = false, looked = 0;
const same = (a: Doc, b: Doc) => JSON.stringify([a.garage, a.daily, a.cups, a.run, a.ghosts]) === JSON.stringify([b.garage, b.daily, b.cups, b.run, b.ghosts]);
/** Bring in what other devices have left. False when no relay could be asked. */
async function pull(code: string) {
  const { doc, answered } = await fetchSave(code).catch(() => ({ doc: null, answered: 0 }));
  if (!answered || meta().code !== code) return false;
  looked = Date.now();
  if (doc) { const mine = snapshot(), next = merge(mine, doc); if (!same(mine, next)) put(next); }
  return true;
}
/** Leave the newest copy on the relays. Only what changed is sent. */
async function send() {
  window.clearTimeout(sendTimer); sendTimer = 0;
  const m = meta(); if (!m.code) return;
  if (sending) { again = true; return; }
  sending = true; state = "busy"; tell();
  try {
    // A new copy replaces the old one out there, so never send without first joining in what another device may have added.
    if (Date.now() - looked > 60_000 && !(await pull(m.code))) throw new Error("offline");
    const { ghosts, ...rest } = snapshot(), k = await keysOf(m.code), hash = { ...(m.hash ?? {}) }, evs: Ev[] = [], at = Math.max(Math.floor(Date.now() / 1000), (m.last ?? 0) + 1);
    for (const [name, v] of [[NAME, { ...rest, ghosts: {} }], ...Object.entries(ghosts).map(([g, x]) => [`${NAME}-${g}`, { [g]: x }] as const)] as [string, unknown][]) {
      const h = await digest(JSON.stringify(v)); if (hash[name] === h) continue;
      hash[name] = h; evs.push(await event(k, name, await seal(k, v), at));
    }
    const ok = evs.length ? await publish(evs) : 1;
    if (ok && meta().code === m.code) { setMeta({ hash, last: at, sent: Date.now() }); state = "ok"; tries = 0; } else state = "wait";
  } catch { state = "wait"; }
  sending = false; tell();
  if (again) { again = false; sendTimer = window.setTimeout(send, 3000); } else if (state === "wait") sendTimer ||= window.setTimeout(send, Math.min(600_000, 20_000 * 2 ** tries++));
}
let tries = 0;

/** Turn on the save code. Gives back the code at once; the first copy goes out behind it. */
export function turnOnCode(): string {
  const had = meta().code; if (had) return had;
  const code = makeCode(); setMeta({ code, hash: {}, sent: 0 }); looked = Date.now(); state = "busy"; mark(true); void send(); return code;
}
/** Stop using the code here. What is on this device stays. */
export const forgetCode = () => { const { t } = meta(); kv.set(META, JSON.stringify({ t })); window.clearTimeout(sendTimer); sendTimer = 0; void spare.put({ doc: snapshot() }); tell(); };
export type Found = { code: string; doc: Doc };
/** Look a code up without changing anything here. */
export async function findCode(code: string): Promise<Found | "none" | "offline"> { const { doc, answered } = await fetchSave(code); return doc ? { code, doc } : answered ? "none" : "offline"; }
/** Use a save that was found: joined with what is here, or instead of it. */
export function takeSave(d: Doc, how: "join" | "replace", code?: string) {
  const mine = snapshot(), next = how === "join" ? merge(mine, d) : d;
  if (code) { setMeta({ code, hash: {} }); looked = Date.now(); }
  put({ ...next, t: Date.now() }, how === "replace"); mark(true);
}

/* ------------------------------------------------------------------ a file, for people who like to hold on to things */
export const saveFile = () => new Blob([JSON.stringify({ game: "dogelon-rocket-rally", ...snapshot() })], { type: "application/json" });
export const openFile = async (f: Blob): Promise<Doc | null> => { try { if (f.size > 5e6) return null; const x = JSON.parse(await f.text()) as Record<string, unknown>; return x.game === "dogelon-rocket-rally" ? okDoc(x) : null; } catch { return null; } };

/* ------------------------------------------------------------------ the Grand Prix that is still going */
export const cupRun = (): CupRun | null => { const r = okRun(read(RUN)); return r && Date.now() - r.day < 30 * 864e5 ? r : null; };
export const keepCupRun = (r: Omit<CupRun, "day"> | null) => { if (!r && !kv.get(RUN)) return; if (r) kv.set(RUN, JSON.stringify({ ...r, day: Date.now() })); else kv.del(RUN); mark(true); };

/* ------------------------------------------------------------------ starting up */
let begun = false;
/** Puts the second copy back if the first is gone, then picks up anything done on another device. */
export async function startSaves() {
  if (begun || typeof window === "undefined") return; begun = true;
  const x = await spare.get(), had = isObj(x) ? okDoc(x.doc) : null, old = isObj(x) && typeof x.code === "string" ? readCode(x.code) : null;
  if (had && !meta().t && hasProgress(had)) { if (old) setMeta({ code: old }); put(merge(snapshot(), had)); }
  else if (hasProgress() && !meta().t) mark();
  if (meta().code) void send();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") { if (sendTimer) void send(); if (copyTimer) { window.clearTimeout(copyTimer); copyTimer = 0; void spare.put({ doc: snapshot(), code: meta().code }); } }
    else if (meta().code && Date.now() - looked > 300_000) void send();
  });
  window.addEventListener("online", () => { if (meta().code && state === "wait") void send(); });
}
