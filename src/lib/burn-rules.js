export const WEEK_MS = 7 * 864e5;
// Any whole ELON sent to a burn address counts. Sub-token dust does not.
export const MIN_BURN = 1;
// Newest real burns still show when this week is empty.
export const LATEST_MS = 130 * 864e5;

export function burnTimeOk(time, now = Date.now()) {
  const ms = Date.parse(time);
  return Number.isFinite(ms) && ms >= now - WEEK_MS && ms <= now + 12e4;
}

function burnAmountOk(amount) {
  return amount >= MIN_BURN && amount <= 2e15;
}

export function rankWeekBurns(rows, now = Date.now()) {
  const seen = new Set();
  const kept = [];
  const sorted = [...(rows || [])].sort((a, b) => Date.parse(b.time) - Date.parse(a.time));
  for (const row of sorted) {
    const id = String(row?.tx || row?.id || "");
    if (!id || seen.has(id)) continue;
    if (!burnTimeOk(row.time, now)) continue;
    const amount = Number(row.amount);
    if (!burnAmountOk(amount)) continue;
    seen.add(id);
    kept.push({ ...row, amount, kind: "burn" });
    if (kept.length >= 6) break;
  }
  return kept;
}

// When the week is empty, show the newest real burns. Same-day repeats of the
// same size on one chain collapse so one build session does not fill the board.
export function latestBurns(rows, now = Date.now()) {
  const seen = new Set();
  const kept = [];
  const sorted = [...(rows || [])].sort((a, b) => Date.parse(b.time) - Date.parse(a.time));
  for (const row of sorted) {
    const id = String(row?.tx || row?.id || "");
    if (!id || seen.has(id)) continue;
    const ms = Date.parse(row.time);
    if (!Number.isFinite(ms) || ms < now - LATEST_MS || ms > now + 12e4) continue;
    const amount = Number(row.amount);
    if (!burnAmountOk(amount)) continue;
    seen.add(id);
    const day = new Date(ms).toISOString().slice(0, 10);
    const burst = `${row.source}|${day}|${Math.round(amount)}`;
    if (kept.some((item) => item.burst === burst)) continue;
    kept.push({ row: { ...row, amount, kind: "burn" }, burst });
    if (kept.length >= 5) break;
  }
  return kept.map((item) => item.row);
}

export function keepShownBurns(prev, incoming, now = Date.now()) {
  return rankWeekBurns([...(prev || []), ...(incoming || [])], now);
}

export function nextSolCursor(cur, page) {
  const fail = cur?.fail || 0;
  const giveUp = fail >= 2;
  const advanced = !page.failed || giveUp;
  const hopsDone = page.hopsDone || 0;
  let done = false;
  if (advanced && page.oldestTime && page.oldestTime < page.weekFloorSec) done = true;
  else if (advanced && hopsDone > 120) done = true;
  return {
    before: advanced ? page.oldestSig || cur?.before : cur?.before,
    done,
    hops: advanced ? hopsDone : cur?.hops || 0,
    fail: page.failed && !giveUp ? fail + 1 : 0,
    seeking: !done && !!page.known,
  };
}

export const SOL_BRIDGE_PROGRAMS = new Set([
  "wormDTUJ6AWPNvk59vGQbDvGJmqbDTdgWgAqcLBCgUb",
  "worm2ZoG2kUd4vFXhvjh93UUH596ayRfgQ2MgjNMTth",
]);

export const EVM_BRIDGE_CONTRACTS = new Set([
  "0x4200000000000000000000000000000000000010",
  "0x4200000000000000000000000000000000000007",
  "0x3ee18b2214aff97000d974cf647e7c347e8fa585",
  "0xb6f6d86a8f9879a9c87f643768d9efc38c1da6e7",
  "0x5a58505a96d1dbf8df91cb21b54419fc36e93fde",
  "0x8d2de8d2f73f1f4cab472ac9a881c9b123c79627",
  "0x98f3c9e6e3face36baad05fe09d375ef1464288b",
  "0xbebdb6c8ddc678ffa9f8748f85c815c556dd8ac6",
]);

export function solTxIsBridge(programIds) {
  return (programIds || []).some((id) => SOL_BRIDGE_PROGRAMS.has(id));
}

export function evmMoveIsBridge(tokenFrom, txTo) {
  const from = String(tokenFrom || "").toLowerCase();
  const to = String(txTo || "").toLowerCase();
  return EVM_BRIDGE_CONTRACTS.has(from) || EVM_BRIDGE_CONTRACTS.has(to);
}

// These ELON tokens only mint/burn through a bridge. A transfer to 0x0 is the
// bridge taking tokens off this chain (Polygon PoS withdraw, Base StandardBridge),
// not a supply burn. Sends to the dead address are still real burns.
const BRIDGE_BURN_CHAINS = new Set(["POL", "BASE"]);
const ZERO_ADDR = "0x0000000000000000000000000000000000000000";

export function evmRecipientIsBridgeBurn(chainId, tokenTo) {
  return BRIDGE_BURN_CHAINS.has(chainId) && String(tokenTo || "").toLowerCase() === ZERO_ADDR;
}

export function liveMode(state) {
  if (state.feedSeen || state.liveTx || state.lastPrint) return "Live";
  if (state.waiting || state.primed) return "Waiting";
  return "Connecting";
}

