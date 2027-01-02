/** Which rockets really leave, from where, and when. From the free Launch Library, kept for an hour so we never ask too often. */
export type Flight = { id: string; rocket: string; mission: string; by: string; /** when, milliseconds */ at: number; /** the exact minute is known */ sure: boolean; status: string; lon: number; lat: number; pad: string };
const KEY = "dogelon_launches_v1", HOUR = 3_600_000;
const read = (): { at: number; list: Flight[] } | null => { try { const s = localStorage.getItem(KEY); const v = s ? JSON.parse(s) : null; return v && typeof v.at === "number" && Array.isArray(v.list) ? v : null; } catch { return null; } };
let soon: Promise<Flight[]> | null = null, got = 0;
type Row = { id?: string; name?: string; net?: string; net_precision?: { id?: number }; status?: { abbrev?: string }; launch_service_provider?: { name?: string }; rocket?: { configuration?: { name?: string } }; mission?: { name?: string } | null; pad?: { name?: string; latitude?: number | string; longitude?: number | string } };
export const flights = (): Promise<Flight[]> => {
  if (soon && Date.now() - got < HOUR) return soon; got = Date.now(); const kept = read(); if (kept && Date.now() - kept.at < HOUR) return (soon = Promise.resolve(kept.list));
  return (soon = fetch("https://ll.thespacedevs.com/2.3.0/launches/upcoming/?limit=40&hide_recent_previous=false").then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).then((d: { results?: Row[] }) => {
    const list = (d.results ?? []).map((l): Flight => ({ id: String(l.id), rocket: l.rocket?.configuration?.name ?? l.name?.split("|")[0]?.trim() ?? "Rocket", mission: l.mission?.name ?? l.name?.split("|")[1]?.trim() ?? "", by: l.launch_service_provider?.name ?? "", at: Date.parse(l.net ?? ""), sure: (l.net_precision?.id ?? 9) <= 2, status: l.status?.abbrev ?? "", lon: Number(l.pad?.longitude), lat: Number(l.pad?.latitude), pad: l.pad?.name ?? "" })).filter((f) => Number.isFinite(f.at) && Number.isFinite(f.lon));
    try { localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), list })); } catch { /* private window */ } return list;
  }).catch(() => { /* ask again in ten minutes, not on every call: the library only allows a few requests an hour */ got = Date.now() - HOUR + 600_000; return kept?.list ?? []; }));
};
const km = (a: number, b: number, c: number, d: number) => { const k = Math.PI / 180, x = (c - a) * k * Math.cos(((b + d) / 2) * k), y = (d - b) * k; return Math.hypot(x, y) * 6371; };
/** The next flight from this pad or its close neighbours. */
export const nextFrom = (list: Flight[], lon: number, lat: number, reach: number, now = Date.now()) => list.filter((f) => f.at > now - 20 * 60_000 && km(lon, lat, f.lon, f.lat) < reach).sort((a, b) => a.at - b.at)[0] ?? null;
export const isToday = (t: number, now = new Date()) => { const d = new Date(t); return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate(); };
export const when = (f: Flight) => { const d = new Date(f.at), t = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }); return isToday(f.at) ? `today at ${t}` : f.sure ? `${d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })} at ${t}` : `around ${d.toLocaleDateString("en-US", { month: "long", day: "numeric" })}`; };
export const countdown = (ms: number) => { const s = Math.max(0, Math.floor(Math.abs(ms) / 1000)), d = Math.floor(s / 86400), p = (n: number) => String(n).padStart(2, "0"); return `${ms >= 0 ? "T-" : "T+"}${d ? d + "d " : ""}${p(Math.floor(s / 3600) % 24)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`; };
