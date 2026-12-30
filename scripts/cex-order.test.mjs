import assert from "node:assert/strict";
import { test } from "node:test";
import { bookTradedRecently, keepNewest, tradeMs } from "../src/lib/cex-order.js";

test("an oldest-first book still keeps the newest prints", () => {
  const rows = [
    { id: "old", time: 1_700_000_000_000 },
    { id: "mid", time: 1_700_000_060_000 },
    { id: "new", time: 1_700_000_120_000 },
  ];
  const kept = keepNewest(rows, (row) => row.time, 2);
  assert.deepEqual(kept.map((item) => item.row.id), ["new", "mid"]);
});

test("nanosecond clocks become milliseconds before sorting", () => {
  const rows = [
    { id: "older", time: 1_791_637_564_158_000_000 },
    { id: "newer", time: 1_791_637_684_158_000_000 },
  ];
  const kept = keepNewest(rows, (row) => row.time, 1);
  assert.equal(kept[0].row.id, "newer");
  assert.ok(Math.abs(tradeMs(rows[1].time) - 1_791_637_684_158) < 1);
});

test("a book with no print in the last day does not count", () => {
  const now = Date.parse("2026-10-10T15:00:00.000Z");
  const oct4 = Date.parse("2026-10-04T12:55:53.000Z");
  assert.equal(bookTradedRecently(oct4, now), false);
  assert.equal(bookTradedRecently(now - 60_000, now), true);
  assert.equal(bookTradedRecently(0, now), false);
});
