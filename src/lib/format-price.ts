const SUB = "₀₁₂₃₄₅₆₇₈₉";

/** ELON-style USD. Tiny prices use a zero-count, like $0.0₇3284, so the HUD can be read. */
export function formatElonPx(n: number): string {
  if (!(Number(n) > 0)) return "—";
  if (n >= 1) return "$" + n.toFixed(2);
  const raw = n.toFixed(12).replace(/0+$/, "").replace(/\.$/, "");
  const m = raw.match(/^0\.(0{4,})([1-9]\d{0,3})/);
  if (!m) return "$" + raw;
  const zeros = m[1].length;
  const mark = String(zeros)
    .split("")
    .map((d) => SUB[Number(d)])
    .join("");
  return `$0.0${mark}${m[2]}`;
}

export function formatUsdVol(n: number): string {
  if (!(Number(n) > 0)) return "—";
  if (n >= 1e6) return "$" + (n / 1e6).toFixed(2) + "M";
  if (n >= 1e3) return "$" + (n / 1e3).toFixed(1) + "K";
  if (n >= 10) return "$" + n.toFixed(0);
  return "$" + n.toFixed(2);
}
