// Exchange feeds do not agree on order or clock units. Newest-first is the only
// order the tape is allowed to trust. A 24h total only counts after a real print.

export function tradeMs(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  if (n > 1e15) return n / 1e6;
  if (n < 1e12) return n * 1e3;
  return n;
}

export function keepNewest(rows, timeOf, limit = 8) {
  return [...(rows || [])]
    .map((row) => ({ row, ms: tradeMs(timeOf(row)) }))
    .filter((item) => item.ms > 0)
    .sort((a, b) => b.ms - a.ms)
    .slice(0, limit);
}

export function bookTradedRecently(ms, now = Date.now(), windowMs = 864e5) {
  const t = Number(ms);
  return t > 0 && now - t < windowMs && t - now < 12e4;
}
