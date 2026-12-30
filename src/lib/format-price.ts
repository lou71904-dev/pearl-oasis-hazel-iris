/** ELON-style USD, same as Mission Control: $0.00000003467 not 3.4670e-8 */
export function formatElonPx(n: number): string {
  if (!(Number(n) > 0)) return "—";
  if (n >= 1) return "$" + n.toFixed(4);
  const s = n.toFixed(11).replace(/0+$/, "").replace(/\.$/, "");
  return "$" + s;
}

export function formatUsdVol(n: number): string {
  if (!(Number(n) > 0)) return "—";
  if (n >= 1e6) return "$" + (n / 1e6).toFixed(2) + "M";
  if (n >= 1e3) return "$" + (n / 1e3).toFixed(1) + "K";
  if (n >= 10) return "$" + n.toFixed(0);
  return "$" + n.toFixed(2);
}
