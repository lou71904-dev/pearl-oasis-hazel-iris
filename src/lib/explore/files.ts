/** Downloads that report how far along they are. Anything fetched ahead of time is kept, so opening it later is instant. */
type Hold = { blob: Promise<Blob>; got: number; size: number; done: boolean; ears: Set<() => void> };
const held = new Map<string, Hold>();
const full = (u: string) => new URL(u, location.href).href;
const start = (url: string): Hold => {
  const h: Hold = { blob: null as unknown as Promise<Blob>, got: 0, size: 0, done: false, ears: new Set() }, tell = () => h.ears.forEach((f) => f());
  const once = async () => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${r.status} ${url}`);
    h.size = +(r.headers.get("content-length") ?? 0); h.got = 0;
    if (!r.body) return r.blob();
    const rd = r.body.getReader(), parts: BlobPart[] = [];
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value as unknown as BlobPart); h.got += value.length; tell(); }
    return new Blob(parts, { type: r.headers.get("content-type") ?? "" });
  };
  // A dropped connection gets two more tries before anyone hears about it.
  const go = (n: number): Promise<Blob> => once().catch((e) => { if (n <= 0) throw e; return new Promise<void>((r) => setTimeout(r, 700)).then(() => go(n - 1)); });
  h.blob = go(2).then((b) => { h.done = true; tell(); return b; }, (e) => { held.delete(url); h.done = true; tell(); throw e; });
  h.blob.catch(() => {});
  return h;
};
/** Fetch a file, or pick up the copy already here or on its way. */
export const grab = (u: string, onPart?: () => void): Promise<Blob> => { const url = full(u); let h = held.get(url); if (!h) held.set(url, (h = start(url))); if (onPart) { h.ears.add(onPart); void h.blob.catch(() => {}).then(() => h.ears.delete(onPart)); } return h.blob; };
/** Let go of a file that has been unpacked, unless it is one worth keeping. */
export const drop = (u: string) => { const url = full(u); if (!keep.has(url)) held.delete(url); };
const keep = new Set<string>();
/** Fetch several files and report 0 to 1 as they arrive. Never fails: a missing file just counts as finished. */
export const gather = (list: string[], on: (part: number) => void, hold = false) => {
  const say = () => { let a = 0; for (const u of list) { const h = held.get(full(u)); a += !h || h.done ? 1 : h.size ? Math.min(0.98, h.got / h.size) : 0; } on(a / list.length); };
  if (hold) for (const u of list) keep.add(full(u));
  return Promise.all(list.map((u) => grab(u, say).then(say, say))).then(() => on(1));
};
