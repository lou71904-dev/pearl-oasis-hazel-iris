import assert from "node:assert/strict";
import { test } from "node:test";
import { VenueTally } from "../src/lib/venue-tally.js";

test("counts each trade once, by side, for 24 hours", () => {
  const t = new VenueTally(), now = 1e12;
  assert.equal(t.add("MEXC", 1, "buy", now - 1000, now), true);
  assert.equal(t.add("MEXC", 1, "buy", now - 1000, now), false);
  t.add("MEXC", 2, "sell", now - 2000, now); t.add("MEXC", 3, "buy", now - 90e6, now); t.add("Gate", 1, "sell", now, now);
  assert.deepEqual(t.counts("MEXC", now), { buys: 1, sells: 1 });
  assert.deepEqual(t.counts("Gate", now), { buys: 0, sells: 1 });
  assert.deepEqual(t.counts("MEXC", now + 864e5), { buys: 0, sells: 0 });
  assert.deepEqual(new VenueTally().load(JSON.parse(JSON.stringify(t)), now).counts("Gate", now), { buys: 0, sells: 1 });
  assert.deepEqual(new VenueTally().load({ x: 5 }, now).counts("x", now), { buys: 0, sells: 0 });
});
