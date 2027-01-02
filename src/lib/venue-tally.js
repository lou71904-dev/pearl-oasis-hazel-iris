/** Exchanges publish how much was traded, never how many buys and how many sells. So we count them: every trade their public lists show us, once each, for the last 24 hours. */
const DAY = 864e5, MOST = 20000;
export class VenueTally {
  constructor() { this.books = new Map(); }
  /** Count one trade. Returns false when it was counted before, or is too old. */
  add(venue, id, side, ms, now = Date.now()) {
    if (!venue || id == null || id === '' || !(ms > now - DAY) || ms > now + 12e4) return false;
    let b = this.books.get(venue);
    if (!b) this.books.set(venue, (b = new Map()));
    const k = String(id);
    if (b.has(k)) return false;
    b.set(k, [ms, side === 'sell' ? 1 : 0]);
    if (b.size > MOST) b.delete(b.keys().next().value);
    return true;
  }
  counts(venue, now = Date.now()) {
    const b = this.books.get(venue), out = { buys: 0, sells: 0 };
    if (!b) return out;
    for (const [k, [ms, sell]] of b) { if (ms <= now - DAY) b.delete(k); else if (sell) out.sells++; else out.buys++; }
    return out;
  }
  venues() { return [...this.books.keys()]; }
  toJSON() { return Object.fromEntries([...this.books].map(([v, b]) => [v, [...b].map(([k, [ms, s]]) => [k, ms, s])])); }
  load(raw, now = Date.now()) { try { for (const [v, rows] of Object.entries(raw || {})) for (const r of rows) this.add(v, r[0], r[2] ? 'sell' : 'buy', r[1], now); } catch { /* a damaged file only costs the old counts */ } return this; }
}
