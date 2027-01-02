import assert from "node:assert/strict";
import { test } from "node:test";
import { mexcDeals } from "../src/lib/mexc-deals.js";

const vi = (n) => { const o = []; do { let b = n % 128; n = Math.floor(n / 128); if (n) b += 128; o.push(b); } while (n); return o; };
const bytes = (no, b) => [...vi(no * 8 + 2), ...vi(b.length), ...b], str = (no, s) => bytes(no, [...new TextEncoder().encode(s)]), int = (no, n) => [...vi(no * 8), ...vi(n)];
const deal = (p, q, side, t) => bytes(1, [...str(1, p), ...str(2, q), ...int(3, side), ...int(4, t)]);

test("reads the trades out of a MEXC message", () => {
  const msg = Uint8Array.from([...str(1, "spot@public.aggre.deals.v3.api.pb@100ms@ELONUSDT"), ...bytes(314, [...deal("0.0000000987", "5100000000", 1, 1754487330935), ...deal("0.0000000986", "940000000", 2, 1754487330936), ...str(2, "x")]), ...str(3, "ELONUSDT"), ...int(6, 1754487330985)]);
  assert.deepEqual(mexcDeals(msg), [{ price: "0.0000000987", quantity: "5100000000", side: "buy", time: 1754487330935 }, { price: "0.0000000986", quantity: "940000000", side: "sell", time: 1754487330936 }]);
});
test("broken bytes give nothing and never throw", () => {
  for (let k = 0; k < 3000; k++) assert.ok(Array.isArray(mexcDeals(Uint8Array.from({ length: k % 60 }, () => Math.random() * 256))));
});
