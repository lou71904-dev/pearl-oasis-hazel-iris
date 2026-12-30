/**
 * Test page only: each city arrives as one file instead of about 100.
 * Layout: u32 index length, JSON index of path -> [offset, length], then the gzipped files.
 */
type Pack = { index: Record<string, [number, number]>; body: Uint8Array };
let pack: Pack | null = null;
const real = window.fetch.bind(window);

window.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const at = url.indexOf("boards/");
  const hit = at >= 0 && pack ? pack.index[url.slice(at).split("?")[0]!] : undefined;
  if (!hit || !pack) return real(input, init);
  const part = pack.body.slice(hit[0], hit[0] + hit[1]);
  return new Response(new Blob([part]).stream().pipeThrough(new DecompressionStream("gzip")), { status: 200 });
};

export async function loadPack(track: string, onBytes: (mb: number) => void) {
  pack = null;
  const res = await real("./packs/" + track + ".bin");
  if (!res.ok || !res.body) throw new Error("The track did not download. Check your connection and try again.");
  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    size += value.length;
    onBytes(size / 1e6);
  }
  const all = new Uint8Array(size);
  let o = 0;
  for (const p of parts) {
    all.set(p, o);
    o += p.length;
  }
  const n = new DataView(all.buffer).getUint32(0, true);
  pack = { index: JSON.parse(new TextDecoder().decode(all.subarray(4, 4 + n))), body: all.subarray(4 + n) };
}

/** The race holds its own copies once it has started. */
export const freePack = () => {
  pack = null;
};
