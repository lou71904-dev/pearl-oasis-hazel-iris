import assert from "node:assert/strict";
import { test } from "node:test";
import { keepShownBurns, latestBurns, liveMode, nextSolCursor, rankWeekBurns, evmMoveIsBridge, evmRecipientIsBridgeBurn, solTxIsBridge } from "../src/lib/burn-rules.js";

const NOW = Date.parse("2026-09-29T21:00:00.000Z");
const day = 864e5;

test("an old Base burn cannot take this week's board", () => {
  const rows = rankWeekBurns(
    [
      { tx: "base-sep10", source: "BASE", amount: 40e9, time: new Date(NOW - 19 * day).toISOString() },
      { tx: "sol-today", source: "SOL", amount: 14.3e9, time: new Date(NOW - 4 * 3600e3).toISOString() },
    ],
    NOW,
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].source, "SOL");
});

test("each burn this week is listed, newest first", () => {
  const rows = rankWeekBurns(
    [
      { tx: "sol-small", source: "SOL", amount: 2e9, time: new Date(NOW - day).toISOString() },
      { tx: "sol-big", source: "SOL", amount: 16e9, time: new Date(NOW - 2 * day).toISOString() },
      { tx: "base-week", source: "BASE", amount: 9e9, time: new Date(NOW - 3 * day).toISOString() },
    ],
    NOW,
  );
  assert.deepEqual(rows.map((row) => row.tx), ["sol-small", "sol-big", "base-week"]);
});

test("an empty poll does not erase a burn already on the board", () => {
  const shown = [{ tx: "sol-today", source: "SOL", amount: 14.3e9, time: new Date(NOW - 3600e3).toISOString() }];
  const kept = keepShownBurns(shown, [], NOW);
  assert.equal(kept[0].tx, "sol-today");
});

test("a failed Solana page does not skip ahead", () => {
  const cur = { before: "page-start", hops: 4, fail: 0 };
  const next = nextSolCursor(cur, {
    failed: true,
    oldestSig: "page-end",
    oldestTime: NOW / 1000,
    weekFloorSec: NOW / 1000 - 7 * 86400,
    hopsDone: 5,
    known: true,
  });
  assert.equal(next.before, "page-start");
  assert.equal(next.hops, 4);
  assert.equal(next.fail, 1);
  assert.equal(next.done, false);
});

test("a Wormhole move is not a burn", () => {
  assert.equal(
    solTxIsBridge([
      "wormDTUJ6AWPNvk59vGQbDvGJmqbDTdgWgAqcLBCgUb",
      "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
    ]),
    true,
  );
  assert.equal(solTxIsBridge(["TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"]), false);
  assert.equal(evmMoveIsBridge("0xabc", "0x4200000000000000000000000000000000000010"), true);
  assert.equal(evmMoveIsBridge("0x1111111111111111111111111111111111111111", "0x2222222222222222222222222222222222222222"), false);
});

test("polygon and base transfers to zero are bridge exits", () => {
  const zero = "0x0000000000000000000000000000000000000000";
  const dead = "0x000000000000000000000000000000000000dead";
  assert.equal(evmRecipientIsBridgeBurn("POL", zero), true);
  assert.equal(evmRecipientIsBridgeBurn("BASE", zero), true);
  assert.equal(evmRecipientIsBridgeBurn("POL", dead), false);
  assert.equal(evmRecipientIsBridgeBurn("BSC", zero), false);
  assert.equal(evmRecipientIsBridgeBurn("ETH", dead), false);
  assert.equal(evmRecipientIsBridgeBurn("SOL", zero), false);
});

test("a 369 ELON burn counts, sub-token dust does not", () => {
  const rows = rankWeekBurns(
    [
      { tx: "eth-369", source: "ETH", amount: 369, time: new Date(NOW - 5 * 60e3).toISOString() },
      { tx: "dust", source: "ETH", amount: 0.4, time: new Date(NOW - 60e3).toISOString() },
    ],
    NOW,
  );
  assert.deepEqual(rows.map((row) => row.tx), ["eth-369"]);
});

test("an older real burn shows when this week is empty, without repeating the same day", () => {
  const week = rankWeekBurns(
    [{ tx: "aug16", source: "BASE", amount: 2e6, time: new Date(NOW - 44 * day).toISOString() }],
    NOW,
  );
  assert.equal(week.length, 0);
  const rows = latestBurns(
    [
      { tx: "aug16a", source: "BASE", amount: 2e6, time: new Date(NOW - 44 * day).toISOString() },
      { tx: "aug16b", source: "BASE", amount: 2e6, time: new Date(NOW - 44 * day + 60e3).toISOString() },
      { tx: "jul18", source: "BASE", amount: 1e6, time: new Date(NOW - 73 * day).toISOString() },
      { tx: "dust", source: "BASE", amount: 0.2, time: new Date(NOW - 10 * day).toISOString() },
    ],
    NOW,
  );
  assert.deepEqual(rows.map((row) => row.tx), ["aug16b", "jul18"]);
});

test("the feed does not drop back to Connecting once it has been live", () => {
  assert.equal(liveMode({ feedSeen: true }), "Live");
  assert.equal(liveMode({}), "Connecting");
});
