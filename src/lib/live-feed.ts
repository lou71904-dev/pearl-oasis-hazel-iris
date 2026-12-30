import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { serverEtherscanKey } from "@/lib/server-env";

type ChainDex = {
  id: string;
  label: string;
  chainid: number | null;
  token: string;
  pools: string[];
  geckoNet: string | null;
  etherscan: boolean;
  explorerTx: string;
};

const CHAINS: ChainDex[] = [
  {
    id: "ETH",
    label: "DEX-ETH",
    chainid: 1,
    token: "0x761d38e5ddf6ccf6cf7c55759d5210750b5d60f3",
    pools: [
      "0x7b73644935b8e68019ac6356c40661e1bc315860",
      "0x540c57a187e8405df4522b3786b774cecbf2fb5f",
      "0xa7b3bcc6c88da2856867d29f11c67c3a85634882",
      "0x543842cbfef3b3f5614b2153c28936967218a0e6",
      "0x381fe4eb128db1621647ca00965da3f9e09f4fac",
    ],
    geckoNet: "eth",
    etherscan: true,
    explorerTx: "https://etherscan.io/tx/",
  },
  {
    id: "POL",
    label: "DEX-POL",
    chainid: 137,
    token: "0xe0339c80ffde91f3e20494df88d4206d86024cdf",
    pools: ["0x7ce77c761f1486ca926382c92fc438500f29344d"],
    geckoNet: "polygon_pos",
    etherscan: true,
    explorerTx: "https://polygonscan.com/tx/",
  },
  {
    id: "BSC",
    label: "DEX-BSC",
    chainid: 56,
    token: "0x7bd6fabd64813c48545c9c0e312a0099d9be2540",
    pools: ["0xa7c1e8b098a2fab23d268b8766ec78b43ed3e496"],
    geckoNet: "bsc",
    etherscan: true,
    explorerTx: "https://bscscan.com/tx/",
  },
  {
    id: "BASE",
    label: "DEX-BASE",
    chainid: 8453,
    token: "0x4a9f3ed92892c0168dc194ec3867f8316288b32a",
    pools: ["0x64ad3aaab71a311992607f400fe35cf2b4deafb8"],
    geckoNet: "base",
    etherscan: true,
    explorerTx: "https://basescan.org/tx/",
  },
  {
    id: "CRO",
    label: "DEX-CRO",
    chainid: 25,
    token: "0x02dccaf514c98451320a9365c5b46c61d3246ff3",
    pools: ["0x7aaf2e3afde06a7f9e686c1dde4fab14979384ce"],
    geckoNet: "cronos",
    etherscan: true,
    explorerTx: "https://cronoscan.com/tx/",
  },
  {
    id: "SOL",
    label: "DEX-SOL",
    chainid: null,
    token: "7ZCm8WBN9aLa3o47SoYctU6iLdj7wkGG5SV2hE5CgtD5",
    pools: [],
    geckoNet: "solana",
    etherscan: false,
    explorerTx: "https://solscan.io/tx/",
  },
];

const ELON = CHAINS[0].token;
const MAIN_POOL = CHAINS[0].pools[0];
const POOL_SET = new Set(CHAINS.flatMap((c) => c.pools.map((p) => p.toLowerCase())));

const ROUTERS = new Set(
  [
    MAIN_POOL,
    "0x7a250d5630b4cf539739df2c5dacb4c659f2488d",
    "0xe592427a0aece92de3edee1f18e0157c05861564",
    "0x68b3465833fb72a70ecdf485e0e4c7bd8665fc45",
    "0x3fc91a3afd70395cd496c647d5a6cc9d4b2b7fad",
    "0x1111111254eeb25477b68fb85ed929f73a960582",
    "0x111111125421ca6bd6781672ed9908d959b5b3ef",
    "0xdef1c0ded9bec7f1a1670819833240f027b25eff",
    "0x6131b5fae19ea4f9d964eac0408e4408b66337b5",
    "0x10ed43c718714eb63d5aa57b78b54704e256024e",
    "0x13f4ea83d0bd40e75c8222255bc855a974568dd4",
    "0xa5e0829caced8ffdd4de3c43696c57f7d7a678ff",
    "0x1b02da8cb0d097eb8d57a175b88e7d8d5586caaa",
    "0xcf77a3ba6a7042a0c23ed51ada73569eee350b20",
    "0x145863eb42cf62847a6ca784e6416c1682b1b2ae",
    "0x4752ba5dbc23f44d87826276bf6fd6b1c372ad24",
    "0x2626664c2603336e57b271c5c0b26f421741e481",
    "0x327df1e6de05895d2ab08513aadd9313fe505d86",
    ...Array.from(POOL_SET),
  ].map((a) => a.toLowerCase()),
);

export type LiveTrade = {
  id: string;
  amount: number;
  kind: "buy" | "sell";
  source: string;
  hash: string;
  time: string;
  from?: string;
  to?: string;
  price?: number;
  usd?: number;
  tx?: string;
  link?: string;
};

export type LiveMarket = {
  price: number;
  change: number;
  vol: number;
  volDex: number;
  byVenue: Record<string, { vol: number; buys: number; sells: number }>;
  buys24h: number;
  sells24h: number;
  batchBuys: number;
  batchSells: number;
  sources: string[];
};

export type LiveFeed = {
  trades: LiveTrade[];
  market: LiveMarket | null;
  holders: number | null;
  warning?: string;
};

const LIVE_WINDOW_MS = 90 * 60 * 1000;
const HOLDERS_FILE = "/tmp/dogelon-holders.json";

function etherscanKey(): string {
  return serverEtherscanKey();
}

async function getJson(url: string, timeoutMs = 8000): Promise<unknown> {
  const res = await fetch(url, {
    headers: {
      "User-Agent": "DogelonMissionControl/1.0",
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

function saneElonUsd(n: number): boolean {
  return Number.isFinite(n) && n > 1e-12 && n < 1e-4;
}

function toIso(ms: number): string {
  const n = Number(ms);
  if (!Number.isFinite(n) || n <= 0) return new Date().toISOString();
  const t = n < 1e12 ? n * 1000 : n > 1e15 ? n / 1e6 : n;
  return new Date(t).toISOString();
}

function tradeUsd(amount: number, price?: number): number | undefined {
  if (!price || !saneElonUsd(price)) return undefined;
  const u = amount * price;
  return Number.isFinite(u) && u > 0 ? u : undefined;
}

function shortHash(hash: string): string {
  if (!hash) return "";
  if (hash.startsWith("0x") && hash.length >= 16) return hash.slice(0, 8) + "…" + hash.slice(-4);
  if (hash.length > 16) return hash.slice(0, 8) + "…" + hash.slice(-4);
  return hash;
}

function txUrl(chainid: number, hash: string): string | undefined {
  if (!/^0x[0-9a-fA-F]{64}$/.test(hash)) return undefined;
  const hosts: Record<number, string> = {
    1: "https://etherscan.io/tx/",
    137: "https://polygonscan.com/tx/",
    56: "https://bscscan.com/tx/",
    8453: "https://basescan.org/tx/",
    25: "https://cronoscan.com/tx/",
  };
  return (hosts[chainid] || hosts[1]) + hash;
}

const blockMemo = new Map<number, Promise<number | null>>();

async function latestBlock(chainid: number, key: string): Promise<number | null> {
  const hit = blockMemo.get(chainid);
  if (hit) return hit;
  const p = (async () => {
    const d = (await getJson(
      `https://api.etherscan.io/v2/api?chainid=${chainid}&module=proxy&action=eth_blockNumber&apikey=${key}`,
      6000,
    )) as { result?: string };
    const n = parseInt(String(d.result || ""), 16);
    return Number.isFinite(n) && n > 0 ? n : null;
  })();
  blockMemo.set(chainid, p);
  return p;
}

async function latestEthBlock(key: string): Promise<number | null> {
  return latestBlock(1, key);
}

function wordU256(data: string, i: number): bigint {
  const h = data.startsWith("0x") ? data.slice(2) : data;
  const slice = h.slice(i * 64, i * 64 + 64);
  if (slice.length < 64) return 0n;
  try {
    return BigInt("0x" + slice);
  } catch {
    return 0n;
  }
}

function wordI256(data: string, i: number): bigint {
  const u = wordU256(data, i);
  const sign = 1n << 255n;
  return (u & sign) !== 0n ? u - (1n << 256n) : u;
}

async function fetchDexGeckoChain(chain: ChainDex): Promise<LiveTrade[]> {
  if (!chain.geckoNet) return [];
  const url = `https://api.geckoterminal.com/api/v2/networks/${chain.geckoNet}/tokens/${chain.token}/trades`;
  const data = (await getJson(url, 7000)) as {
    data?: { id?: string; attributes?: Record<string, string> }[];
  };
  const out: LiveTrade[] = [];
  for (const row of data.data || []) {
    const a = row.attributes || {};
    const kind = String(a.kind || a.tx_type || a.trade_type || "").toLowerCase().includes("sell")
      ? "sell"
      : "buy";
    const amount = Number(
      a.to_token_amount || a.from_token_amount || a.in_token_amount || a.out_token_amount || a.quantity || 0,
    );
    if (!amount || amount < 1e6) continue;
    const hash = String(a.tx_hash || row.id || "");
    const px = Number(a.price_to_in_usd || 0);
    out.push({
      id: `${chain.label.toLowerCase()}-${hash || a.block_timestamp}`,
      amount: Math.round(amount),
      kind,
      source: chain.label,
      hash: shortHash(hash) || chain.label,
      time: toIso(Date.parse(String(a.block_timestamp || Date.now()))),
      price: saneElonUsd(px) ? px : undefined,
      usd: Number(a.volume_in_usd || 0) || tradeUsd(amount, px),
      tx: hash || undefined,
      link: chain.chainid != null ? txUrl(chain.chainid, hash) : hash ? chain.explorerTx + hash : undefined,
    });
    if (out.length >= 8) break;
  }
  return out;
}

async function fetchDexEtherscanChain(chain: ChainDex): Promise<LiveTrade[]> {
  const key = etherscanKey();
  if (!key || !chain.etherscan || chain.chainid == null) return [];
  if (chain.chainid !== 1 && chain.chainid !== 137) return [];
  const url =
    `https://api.etherscan.io/v2/api?chainid=${chain.chainid}&module=account&action=tokentx` +
    `&contractaddress=${chain.token}&page=1&offset=40&sort=desc&apikey=${key}`;
  const data = (await getJson(url, 9000)) as { status?: string; result?: Record<string, string>[] };
  if (data.status !== "1" || !Array.isArray(data.result)) return [];
  const out: LiveTrade[] = [];
  const seen = new Set<string>();
  for (const tx of data.result) {
    const hash = tx.hash || "";
    const amount = Number(BigInt(tx.value || "0")) / 1e18;
    if (amount < 1e6) continue;
    const from = (tx.from || "").toLowerCase();
    const to = (tx.to || "").toLowerCase();
    let kind: "buy" | "sell" | null = null;
    if (POOL_SET.has(from) || ROUTERS.has(from)) kind = "buy";
    else if (POOL_SET.has(to) || ROUTERS.has(to)) kind = "sell";
    else continue;
    const id = `${chain.label.toLowerCase()}-${hash}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const uni = POOL_SET.has(from) || POOL_SET.has(to);
    out.push({
      id,
      amount: Math.round(amount),
      kind,
      source: chain.id === "ETH" && uni ? "Uniswap v2" : chain.label,
      hash: shortHash(hash),
      time: toIso(Number(tx.timeStamp) * 1000),
      from,
      to,
      tx: hash,
      link: txUrl(chain.chainid, hash),
    });
    if (out.length >= 8) break;
  }
  return out;
}

const geckoByChain: Record<string, { at: number; rows: LiveTrade[] }> = {};
let geckoTurn = 0;
const GECKO_FILE = "/tmp/dogelon-gecko-dex.json";

function loadGeckoSticky() {
  if (Object.keys(geckoByChain).length) return;
  try {
    const raw = JSON.parse(readFileSync(GECKO_FILE, "utf8")) as Record<
      string,
      { at: number; rows: LiveTrade[] }
    >;
    for (const [k, v] of Object.entries(raw || {})) {
      if (v?.rows?.length) geckoByChain[k] = v;
    }
  } catch {
    /* first run */
  }
}

function saveGeckoSticky() {
  try {
    writeFileSync(GECKO_FILE, JSON.stringify(geckoByChain));
  } catch {
    /* ignore */
  }
}

async function fetchDexGecko(): Promise<LiveTrade[]> {
  loadGeckoSticky();
  const priority = CHAINS.filter((c) => c.id === "BASE" || c.id === "BSC" || c.id === "SOL");
  const chain = priority[geckoTurn % Math.max(1, priority.length)] || CHAINS[0];
  geckoTurn += 1;
  const prev = geckoByChain[chain.id];
  if (prev && Date.now() - prev.at < 180000 && prev.rows.length) {
    return CHAINS.flatMap((c) => geckoByChain[c.id]?.rows || []);
  }
  try {
    const rows = await fetchDexGeckoChain(chain);
    geckoByChain[chain.id] = { at: Date.now(), rows: rows.length ? rows : prev?.rows || [] };
    saveGeckoSticky();
  } catch {
    geckoByChain[chain.id] = { at: prev?.at || Date.now(), rows: prev?.rows || [] };
  }
  return CHAINS.flatMap((c) => geckoByChain[c.id]?.rows || []);
}

async function fetchDexEtherscan(): Promise<LiveTrade[]> {
  const lists = await Promise.all(
    CHAINS.filter((c) => c.etherscan).map((c) =>
      fetchDexEtherscanChain(c).catch(() => [] as LiveTrade[]),
    ),
  );
  return lists.flat();
}

async function fetchDexEthplorer(): Promise<LiveTrade[]> {
  const data = (await getJson(
    `https://api.ethplorer.io/getTokenHistory/${ELON}?apiKey=freekey&type=transfer&limit=40`,
    7000,
  )) as { operations?: Record<string, unknown>[] };
  const out: LiveTrade[] = [];
  for (const op of data.operations || []) {
    const hash = String(op.transactionHash || "");
    const amount = Number(op.value || 0) / 1e18;
    if (amount < 1e6) continue;
    const from = String(op.from || "").toLowerCase();
    const to = String(op.to || "").toLowerCase();
    let kind: "buy" | "sell" | null = null;
    if (ROUTERS.has(from) || POOL_SET.has(from)) kind = "buy";
    else if (ROUTERS.has(to) || POOL_SET.has(to)) kind = "sell";
    else continue;
    out.push({
      id: `dex-eth-${hash}`,
      amount: Math.round(amount),
      kind,
      source: "DEX-ETH",
      hash: shortHash(hash),
      time: toIso(Number(op.timestamp) * 1000),
      from,
      to,
      tx: hash,
      link: txUrl(1, hash),
    });
    if (out.length >= 8) break;
  }
  return out;
}

const UNI_V2_SWAP =
  "0xd78ad95fa46c994b6551d0da85fc275fe613ce37657fb8d5e3d130840159d822";
const UNI_V3_SWAP =
  "0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67";
const UNI_V3_POOLS: { addr: string; elonIs0: boolean }[] = [
  { addr: "0xA7B3BCC6c88Da2856867d29F11c67C3A85634882", elonIs0: true },
  { addr: "0x543842CBfef3B3F5614B2153c28936967218A0E6", elonIs0: true },
  { addr: "0x381fE4Eb128db1621647cA00965da3F9e09F4fAc", elonIs0: true },
];

async function fetchUniswapV3Swaps(): Promise<LiveTrade[]> {
  const key = etherscanKey();
  if (!key) return [];
  let fromBlock: number | string = "0";
  try {
    const latest = await latestEthBlock(key);
    if (latest) fromBlock = Math.max(0, latest - 200);
  } catch {
    /* ignore */
  }
  const out: LiveTrade[] = [];
  const seen = new Set<string>();
  for (const pool of UNI_V3_POOLS) {
    try {
      const url =
        `https://api.etherscan.io/v2/api?chainid=1&module=logs&action=getLogs` +
        `&fromBlock=${fromBlock}&toBlock=latest&address=${pool.addr}` +
        `&topic0=${UNI_V3_SWAP}&apikey=${key}`;
      const data = (await getJson(url, 9000)) as { result?: Record<string, string>[] };
      const logs = Array.isArray(data.result) ? data.result : [];
      for (const log of logs.slice(-16).reverse()) {
        const hash = log.transactionHash || "";
        if (!hash || seen.has(hash)) continue;
        const amt0 = wordI256(log.data || "", 0);
        const amt1 = wordI256(log.data || "", 1);
        const elonDelta = pool.elonIs0 ? amt0 : amt1;
        const raw = elonDelta < 0n ? -elonDelta : elonDelta;
        const amount = Number(raw) / 1e18;
        if (!(amount >= 1e6)) continue;
        const ts = log.timeStamp ? parseInt(String(log.timeStamp), 16) * 1000 : Date.now();
        seen.add(hash);
        out.push({
          id: `uniswap-v3-${hash}`,
          amount: Math.round(amount),
          kind: elonDelta < 0n ? "buy" : "sell",
          source: "Uniswap v3",
          hash: shortHash(hash),
          time: toIso(ts),
          tx: hash,
          link: txUrl(1, hash),
        });
      }
    } catch {
      /* next */
    }
  }
  return out;
}

async function fetchUniswapV4Swaps(): Promise<LiveTrade[]> {
  return [];
}

async function fetchUniswapV2Swaps(): Promise<LiveTrade[]> {
  const key = etherscanKey();
  if (!key) return [];
  let fromBlock: number | string = "0";
  try {
    const latest = await latestEthBlock(key);
    if (latest) fromBlock = Math.max(0, latest - 200);
  } catch {
    /* scan recent anyway */
  }
  const out: LiveTrade[] = [];
  const seen = new Set<string>();
  for (const pool of CHAINS[0].pools.slice(0, 2)) {
    try {
      const url =
        `https://api.etherscan.io/v2/api?chainid=1&module=logs&action=getLogs` +
        `&fromBlock=${fromBlock}&toBlock=latest&address=${pool}` +
        `&topic0=${UNI_V2_SWAP}&apikey=${key}`;
      const data = (await getJson(url, 9000)) as { result?: Record<string, string>[] };
      const logs = Array.isArray(data.result) ? data.result : [];
      for (const log of logs.slice(-20).reverse()) {
        const hash = log.transactionHash || log.hash || "";
        if (!hash || seen.has(hash)) continue;
        const a0in = wordU256(log.data || "", 0);
        const a0out = wordU256(log.data || "", 2);
        const elonIn = Number(a0in) / 1e18;
        const elonOut = Number(a0out) / 1e18;
        const amount = elonOut >= elonIn ? elonOut : elonIn;
        if (!(amount >= 1e6)) continue;
        const ts = log.timeStamp ? parseInt(String(log.timeStamp), 16) * 1000 : Date.now();
        seen.add(hash);
        out.push({
          id: `uniswap-${hash}`,
          amount: Math.round(amount),
          kind: elonOut >= elonIn ? "buy" : "sell",
          source: "Uniswap v2",
          hash: shortHash(hash),
          time: toIso(ts),
          tx: hash,
          link: txUrl(1, hash),
        });
        if (out.length >= 16) break;
      }
    } catch {
      /* next pool */
    }
    if (out.length >= 16) break;
  }
  return out;
}

const SIDE_V2_POOLS: { chainid: number; addr: string; source: string }[] = [
  { chainid: 56, addr: "0xa7c1e8b098a2fab23d268b8766ec78b43ed3e496", source: "DEX-BSC" },
  { chainid: 8453, addr: "0x64ad3aaab71a311992607f400fe35cf2b4deafb8", source: "DEX-BASE" },
  { chainid: 137, addr: "0x7ce77c761f1486ca926382c92fc438500f29344d", source: "DEX-POL" },
];

async function fetchSideV2Swaps(): Promise<LiveTrade[]> {
  const key = etherscanKey();
  if (!key) return [];
  const out: LiveTrade[] = [];
  const seen = new Set<string>();
  for (const pool of SIDE_V2_POOLS) {
    if (pool.chainid !== 137) continue;
    try {
      let fromBlock: number | string = "0";
      const latest = await latestBlock(pool.chainid, key);
      if (latest) fromBlock = Math.max(0, latest - 400);
      const url =
        `https://api.etherscan.io/v2/api?chainid=${pool.chainid}&module=logs&action=getLogs` +
        `&fromBlock=${fromBlock}&toBlock=latest&address=${pool.addr}` +
        `&topic0=${UNI_V2_SWAP}&apikey=${key}`;
      const data = (await getJson(url, 9000)) as { result?: Record<string, string>[] };
      const logs = Array.isArray(data.result) ? data.result : [];
      for (const log of logs.slice(-16).reverse()) {
        const hash = log.transactionHash || log.hash || "";
        if (!hash || seen.has(hash)) continue;
        const a0in = wordU256(log.data || "", 0);
        const a0out = wordU256(log.data || "", 2);
        const elonIn = Number(a0in) / 1e18;
        const elonOut = Number(a0out) / 1e18;
        const amount = elonOut >= elonIn ? elonOut : elonIn;
        if (!(amount >= 1e6)) continue;
        const ts = log.timeStamp ? parseInt(String(log.timeStamp), 16) * 1000 : Date.now();
        seen.add(hash);
        out.push({
          id: `${pool.source.toLowerCase()}-${hash}`,
          amount: Math.round(amount),
          kind: elonOut >= elonIn ? "buy" : "sell",
          source: pool.source,
          hash: shortHash(hash),
          time: toIso(ts),
          tx: hash,
          link: txUrl(pool.chainid, hash),
        });
      }
    } catch {
      /* next chain */
    }
  }
  return out;
}

function canonTx(t: { tx?: string; link?: string; id?: string; hash?: string }): string {
  const blob = `${t.tx || ""} ${t.link || ""} ${t.id || ""} ${t.hash || ""}`;
  const m = blob.match(/0x[a-fA-F0-9]{64}/);
  return m ? m[0].toLowerCase() : "";
}

async function fetchDex(): Promise<LiveTrade[]> {
  blockMemo.clear();
  const [uniV2, uniV3, uniV4, side, a, b, c] = await Promise.all([
    fetchUniswapV2Swaps().catch(() => [] as LiveTrade[]),
    fetchUniswapV3Swaps().catch(() => [] as LiveTrade[]),
    fetchUniswapV4Swaps().catch(() => [] as LiveTrade[]),
    fetchSideV2Swaps().catch(() => [] as LiveTrade[]),
    fetchDexEtherscan().catch(() => [] as LiveTrade[]),
    fetchDexGecko().catch(() => [] as LiveTrade[]),
    fetchDexEthplorer().catch(() => [] as LiveTrade[]),
  ]);
  const seen = new Set<string>();
  const out: LiveTrade[] = [];
  for (const t of [...uniV2, ...uniV3, ...uniV4, ...side, ...a, ...b, ...c]) {
    const tx = canonTx(t);
    const k = tx || String(t.id || t.hash || "").toLowerCase();
    if (!k || seen.has(k)) continue;
    seen.add(k);
    if (t.id) seen.add(t.id.toLowerCase());
    out.push(t);
  }
  return out;
}

async function fetchCex(): Promise<LiveTrade[]> {
  const trades: LiveTrade[] = [];
  const push = (
    id: string,
    amount: unknown,
    kind: "buy" | "sell",
    source: string,
    time: unknown,
    price?: unknown,
  ) => {
    const n = Number(amount);
    if (!n || n < 1e6) return;
    const px = Number(price);
    const priceOk = saneElonUsd(px) ? px : undefined;
    trades.push({
      id,
      amount: Math.round(n),
      kind,
      source,
      hash: source + " #" + String(id).replace(/.*-/, "").slice(-8),
      time: toIso(Number(time) || Date.now()),
      price: priceOk,
      usd: tradeUsd(n, priceOk),
    });
  };

  const jobs = [
    (async () => {
      const list = (await getJson("https://api.mexc.com/api/v3/trades?symbol=ELONUSDT&limit=30")) as {
        id?: string;
        qty?: string;
        isBuyerMaker?: boolean;
        time?: number;
        price?: string;
      }[];
      if (!Array.isArray(list)) return;
      for (const t of list.slice(0, 8)) {
        push("mexc-" + (t.id ?? t.time ?? t.qty), t.qty, t.isBuyerMaker ? "sell" : "buy", "MEXC", t.time, t.price);
      }
    })(),
    (async () => {
      const data = (await getJson("https://api.kucoin.com/api/v1/market/histories?symbol=ELON-USDT")) as {
        data?: { tradeId?: string; size?: string; side?: string; time?: string; price?: string }[];
      };
      for (const t of (data.data || []).slice(0, 8)) {
        const ms = Number(t.time) > 1e15 ? Number(t.time) / 1e6 : Number(t.time);
        push("kucoin-" + t.tradeId, t.size, (t.side || "").toLowerCase() === "sell" ? "sell" : "buy", "KuCoin", ms, t.price);
      }
    })(),
    (async () => {
      const list = (await getJson(
        "https://api.gateio.ws/api/v4/spot/trades?currency_pair=DOGELONMARS_USDT&limit=20",
      )) as { id?: string; amount?: string; side?: string; create_time_ms?: string; price?: string }[];
      if (!Array.isArray(list)) return;
      for (const t of list.slice(0, 8)) {
        push("gate-" + t.id, t.amount, t.side === "sell" ? "sell" : "buy", "Gate", Number(t.create_time_ms), t.price);
      }
    })(),
    (async () => {
      const data = (await getJson("https://api.lbkex.com/v2/supplement/trades.do?symbol=elon_usdt&size=20")) as {
        data?: {
          tid?: string;
          id?: string;
          amount?: string | number;
          qty?: string | number;
          type?: string;
          isBuyerMaker?: boolean;
          date_ms?: number;
          time?: number;
          price?: string | number;
        }[];
      };
      for (const t of (data.data || []).slice(0, 8)) {
        const amt = t.amount ?? t.qty;
        const side = String(t.type || "").toLowerCase() === "sell" || t.isBuyerMaker ? "sell" : "buy";
        push("lbank-" + (t.tid || t.id), amt, side, "LBank", t.date_ms || t.time, t.price);
      }
    })(),
    (async () => {
      const data = (await getJson("https://api.coinex.com/v2/spot/deals?market=ELONUSDT&limit=20")) as {
        data?: { deal_id?: string; amount?: string; side?: string; created_at?: number; price?: string }[];
      };
      for (const t of (data.data || []).slice(0, 8)) {
        push("coinex-" + t.deal_id, t.amount, (t.side || "").toLowerCase() === "sell" ? "sell" : "buy", "CoinEx", t.created_at, t.price);
      }
    })(),
    (async () => {
      const data = (await getJson(
        "https://api.crypto.com/exchange/v1/public/get-trades?instrument_name=ELON_USD",
      )) as { result?: { data?: { d?: string; q?: string; s?: string; t?: number; p?: string }[] } };
      for (const t of (data.result?.data || []).slice(0, 8)) {
        push("cro-" + t.d, t.q, (t.s || "").toLowerCase() === "sell" ? "sell" : "buy", "CRO", t.t, t.p);
      }
    })(),
    (async () => {
      const data = (await getJson("https://api.huobi.pro/market/history/trade?symbol=elonusdt&size=15")) as {
        data?: { data?: { id?: string; amount?: number; direction?: string; ts?: number; price?: number }[] }[];
      };
      let n = 0;
      for (const batch of data.data || []) {
        for (const t of batch.data || []) {
          if (n >= 6) break;
          push("htx-" + t.id, t.amount, t.direction === "sell" ? "sell" : "buy", "HTX", t.ts, t.price);
          n++;
        }
      }
    })(),
    (async () => {
      const data = (await getJson(
        "https://open-api.bingx.com/openApi/spot/v1/market/trades?symbol=ELON-USDT&limit=20",
      )) as { data?: { id?: string; qty?: string; buyerMaker?: boolean; time?: number; price?: string }[] };
      for (const t of (data.data || []).slice(0, 6)) {
        push("bingx-" + t.id, t.qty, t.buyerMaker ? "sell" : "buy", "BingX", t.time, t.price);
      }
    })(),
    (async () => {
      const data = (await getJson("https://openapi.digifinex.com/v3/trades?symbol=elon_usdt")) as {
        data?: { trade_id?: string; amount?: string; type?: string; date?: number; price?: string }[];
      };
      for (const t of (data.data || []).slice(0, 6)) {
        if (t.trade_id == null || t.trade_id === "") continue;
        push("digi-" + t.trade_id, t.amount, t.type === "sell" ? "sell" : "buy", "DigiFinex", Number(t.date) * 1000, t.price);
      }
    })(),
  ];
  await Promise.allSettled(jobs);
  return trades;
}

function toPct(raw: number): number {
  if (!Number.isFinite(raw) || raw === 0) return 0;
  return Math.abs(raw) <= 1.5 ? raw * 100 : raw;
}

function tightMedian(nums: number[]): number {
  const a = nums.filter(saneElonUsd).sort((x, y) => x - y);
  if (!a.length) return 0;
  const mid = a[Math.floor(a.length / 2)];
  const kept = a.filter((p) => Math.abs(p - mid) / mid < 0.12);
  const b = kept.length >= 2 ? kept : a;
  const m = Math.floor(b.length / 2);
  return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
}

let lastSpotTick: { price: number; change: number; dexVol: number } | null = null;

export async function getSpotTick(): Promise<{
  price: number;
  change: number;
  dexVol: number;
} | null> {
  try {
    const data = (await getJson(
      "https://api.dexscreener.com/latest/dex/pairs/ethereum/0x7b73644935b8e68019ac6356c40661e1bc315860",
      8000,
    )) as {
      pair?: { priceUsd?: string; priceChange?: { h24?: number }; volume?: { h24?: number } };
      pairs?: { priceUsd?: string; priceChange?: { h24?: number }; volume?: { h24?: number } }[];
    };
    const p = data.pair || (data.pairs || [])[0];
    const price = Number(p?.priceUsd);
    if (saneElonUsd(price)) {
      const ch = Number(p?.priceChange?.h24);
      const tick = {
        price,
        change: Number.isFinite(ch) && Math.abs(ch) < 80 ? ch : 0,
        dexVol: Number(p?.volume?.h24) || 0,
      };
      lastSpotTick = tick;
      return tick;
    }
  } catch {
    /* fall through */
  }
  if (lastSpotTick) return lastSpotTick;
  const live = peekLiveFeed();
  if (live?.market?.price && saneElonUsd(live.market.price)) {
    return {
      price: live.market.price,
      change: live.market.change || 0,
      dexVol: live.market.volDex || 0,
    };
  }
  return null;
}

async function fetchSpot(): Promise<{ price: number; change: number; sources: string[] }> {
  const sources: string[] = [];
  let dexPrice = 0;
  let dexChange: number | null = null;
  const cexPx: number[] = [];
  const cexCh: number[] = [];
  const pushCex = (src: string, last: unknown, ch: unknown) => {
    const p = Number(last);
    if (!saneElonUsd(p)) return;
    cexPx.push(p);
    sources.push(src);
    const c = Number(ch);
    if (Number.isFinite(c)) cexCh.push(toPct(c));
  };

  await Promise.allSettled([
    (async () => {
      const data = (await getJson(
        "https://api.dexscreener.com/latest/dex/pairs/ethereum/0x7b73644935b8e68019ac6356c40661e1bc315860",
        8000,
      )) as { pair?: { priceUsd?: string; priceChange?: { h24?: number } } };
      const p = Number(data.pair?.priceUsd);
      if (saneElonUsd(p)) {
        dexPrice = p;
        sources.unshift("Uniswap");
        const ch = Number(data.pair?.priceChange?.h24);
        if (Number.isFinite(ch) && Math.abs(ch) < 80) dexChange = ch;
      }
    })(),
    (async () => {
      const t = (await getJson("https://api.mexc.com/api/v3/ticker/24hr?symbol=ELONUSDT")) as {
        lastPrice?: string;
        priceChangePercent?: string;
      };
      pushCex("MEXC", t.lastPrice, t.priceChangePercent);
    })(),
    (async () => {
      const t = (await getJson("https://api.kucoin.com/api/v1/market/stats?symbol=ELON-USDT")) as {
        data?: { last?: string; changeRate?: string };
      };
      pushCex("KuCoin", t.data?.last, t.data?.changeRate);
    })(),
    (async () => {
      const list = (await getJson("https://api.gateio.ws/api/v4/spot/tickers?currency_pair=DOGELONMARS_USDT")) as {
        last?: string;
        change_percentage?: string;
      }[];
      const t = Array.isArray(list) ? list[0] : list;
      if (t) pushCex("Gate", t.last, t.change_percentage);
    })(),
    (async () => {
      const t = (await getJson("https://api.huobi.pro/market/detail/merged?symbol=elonusdt")) as {
        tick?: { close?: number };
      };
      pushCex("HTX", t.tick?.close, undefined);
    })(),
    (async () => {
      const data = (await getJson("https://openapi.digifinex.com/v3/ticker?symbol=elon_usdt")) as {
        ticker?: { last?: string; last_price?: string }[];
      };
      const t = data.ticker?.[0];
      if (t) pushCex("DigiFinex", t.last || t.last_price, undefined);
    })(),
  ]);

  const price = saneElonUsd(dexPrice) ? dexPrice : tightMedian(cexPx);
  const chs = cexCh.filter((c) => Number.isFinite(c)).sort((a, b) => a - b);
  const cexMedCh = chs.length ? chs[Math.floor(chs.length / 2)] : 0;
  const change = dexChange != null ? dexChange : cexMedCh;
  return { price, change, sources: [...new Set(sources)] };
}

async function fetchVolumeAll(spotPrice: number): Promise<{
  byVenue: Record<string, { vol: number; buys: number; sells: number }>;
  dexVol: number;
  buys24h: number;
  sells24h: number;
}> {
  const byVenue: Record<string, { vol: number; buys: number; sells: number }> = {};
  const add = (name: string, volUsd: unknown, b?: unknown, s?: unknown) => {
    const v = Number(volUsd) || 0;
    if (!(v > 0) && !b && !s) return;
    if (v > 2e7) return;
    const prev = byVenue[name] || { vol: 0, buys: 0, sells: 0 };
    byVenue[name] = {
      vol: prev.vol + Math.max(0, v),
      buys: prev.buys + (Number(b) || 0),
      sells: prev.sells + (Number(s) || 0),
    };
  };

  const dexPairs = new Set<string>();
  const ingestDex = (
    pairs: {
      chainId?: string;
      pairAddress?: string;
      priceUsd?: string;
      baseToken?: { symbol?: string; address?: string };
      quoteToken?: { address?: string };
      liquidity?: { usd?: number };
      volume?: { h24?: number };
      txns?: { h24?: { buys?: number; sells?: number } };
    }[],
    expectedToken: string,
  ) => {
    const exp = expectedToken.toLowerCase();
    let vol = 0,
      buys = 0,
      sells = 0;
    for (const p of pairs || []) {
      const id = `${p.chainId || ""}:${(p.pairAddress || "").toLowerCase()}`;
      if (!p.pairAddress || dexPairs.has(id)) continue;
      const base = String(p.baseToken?.address || "").toLowerCase();
      const quote = String(p.quoteToken?.address || "").toLowerCase();
      if (base !== exp && quote !== exp) continue;
      const sym = String(p.baseToken?.symbol || "").toUpperCase();
      if (base === exp && sym !== "ELON" && sym !== "DOGELON") continue;
      if (Number(p.liquidity?.usd || 0) < 5000) continue;
      const px = Number(p.priceUsd);
      if (spotPrice > 0 && saneElonUsd(px) && Math.abs(px - spotPrice) / spotPrice > 0.2) continue;
      dexPairs.add(id);
      vol += Number(p.volume?.h24 || 0);
      buys += Number(p.txns?.h24?.buys || 0);
      sells += Number(p.txns?.h24?.sells || 0);
    }
    add("DEX", vol, buys, sells);
  };

  await Promise.allSettled([
    ...CHAINS.map((c) =>
      (async () => {
        const data = (await getJson("https://api.dexscreener.com/latest/dex/tokens/" + c.token)) as {
          pairs?: {
            chainId?: string;
            pairAddress?: string;
            priceUsd?: string;
            baseToken?: { symbol?: string; address?: string };
            quoteToken?: { address?: string };
            liquidity?: { usd?: number };
            volume?: { h24?: number };
            txns?: { h24?: { buys?: number; sells?: number } };
          }[];
        };
        ingestDex(data.pairs || [], c.token);
      })(),
    ),
    (async () => {
      const t = (await getJson("https://api.mexc.com/api/v3/ticker/24hr?symbol=ELONUSDT")) as { quoteVolume?: string };
      add("MEXC", t.quoteVolume);
    })(),
    (async () => {
      const data = (await getJson("https://api.kucoin.com/api/v1/market/stats?symbol=ELON-USDT")) as {
        data?: { volValue?: string };
      };
      add("KuCoin", data.data?.volValue);
    })(),
    (async () => {
      const list = (await getJson("https://api.gateio.ws/api/v4/spot/tickers?currency_pair=DOGELONMARS_USDT")) as {
        quote_volume?: string;
      }[];
      const t = Array.isArray(list) ? list[0] : list;
      if (t) add("Gate", t.quote_volume);
    })(),
    (async () => {
      const data = (await getJson("https://api.huobi.pro/market/detail/merged?symbol=elonusdt")) as {
        tick?: { vol?: number; amount?: number; close?: number };
      };
      const close = Number(data.tick?.close);
      const amt = Number(data.tick?.amount);
      if (saneElonUsd(close) && amt > 0) add("HTX", amt * close);
    })(),
    (async () => {
      const data = (await getJson("https://openapi.digifinex.com/v3/ticker?symbol=elon_usdt")) as {
        ticker?: { vol?: string; last?: string }[];
      };
      const t = data.ticker?.[0];
      if (t) add("DigiFinex", Number(t.vol) * Number(t.last));
    })(),
  ]);

  const dexVol = byVenue.DEX?.vol || 0;
  const buys24h = Object.values(byVenue).reduce((s, r) => s + (r.buys || 0), 0);
  const sells24h = Object.values(byVenue).reduce((s, r) => s + (r.sells || 0), 0);
  return { byVenue, dexVol, buys24h, sells24h };
}

let holdersCache: { n: number; at: number } | null = null;

async function fetchHolders(): Promise<number | null> {
  if (holdersCache && Date.now() - holdersCache.at < 30 * 60 * 1000) return holdersCache.n;
  try {
    const raw = JSON.parse(readFileSync(HOLDERS_FILE, "utf8")) as { n?: number; at?: number };
    if (raw?.n && Date.now() - Number(raw.at || 0) < 6 * 60 * 60 * 1000) {
      holdersCache = { n: raw.n, at: raw.at || Date.now() };
    }
  } catch {
    /* no cache */
  }
  try {
    const data = (await getJson(`https://api.ethplorer.io/getTokenInfo/${ELON}?apiKey=freekey`)) as {
      holdersCount?: number;
    };
    const n = Number(data.holdersCount);
    if (n > 0) {
      holdersCache = { n, at: Date.now() };
      try {
        mkdirSync(dirname(HOLDERS_FILE), { recursive: true });
        writeFileSync(HOLDERS_FILE, JSON.stringify(holdersCache));
      } catch {
        /* ignore */
      }
      return n;
    }
  } catch {
    /* keep last */
  }
  return holdersCache?.n ?? null;
}

function recentCex(trades: LiveTrade[]): LiveTrade[] {
  const cutoff = Date.now() - LIVE_WINDOW_MS;
  return trades
    .filter((t) => {
      const ms = Date.parse(t.time);
      return Number.isFinite(ms) && ms >= cutoff;
    })
    .sort((a, b) => Date.parse(b.time) - Date.parse(a.time));
}

function capBySource(trades: LiveTrade[], per = 6, maxTotal = 48): LiveTrade[] {
  const used = new Map<string, number>();
  const out: LiveTrade[] = [];
  for (const t of trades) {
    const n = used.get(t.source) || 0;
    if (n >= per) continue;
    used.set(t.source, n + 1);
    out.push(t);
    if (out.length >= maxTotal) break;
  }
  return out;
}

function recentDex(trades: LiveTrade[]): LiveTrade[] {
  const sorted = [...trades].sort((a, b) => Date.parse(b.time) - Date.parse(a.time));
  const cutoff = Date.now() - 3 * 60 * 60 * 1000;
  const fresh = sorted.filter((t) => Date.parse(t.time) >= cutoff);
  return capBySource(fresh.length ? fresh : sorted, 4, 28);
}

let liveCache: { at: number; data: LiveFeed } | null = null;

export async function getLiveFeed(): Promise<LiveFeed> {
  if (liveCache && Date.now() - liveCache.at < 8000) return liveCache.data;
  const [dex, cex, holders, spot] = await Promise.all([
    fetchDex().catch(() => [] as LiveTrade[]),
    fetchCex().catch(() => [] as LiveTrade[]),
    fetchHolders(),
    fetchSpot().catch(() => ({ price: 0, change: 0, sources: [] as string[] })),
  ]);
  const volume = await fetchVolumeAll(spot.price).catch(() => null);

  const holderCount = holders ?? holdersCache?.n ?? null;
  const price = spot.price;
  const priced = (rows: LiveTrade[]) =>
    rows.map((t) => {
      const px = t.price && saneElonUsd(t.price) ? t.price : price;
      return {
        ...t,
        price: saneElonUsd(px) ? px : t.price,
        usd: t.usd ?? tradeUsd(t.amount, saneElonUsd(px) ? px : undefined),
      };
    });

  const dexRows = priced(recentDex(dex));
  const cexRows = priced(recentCex(cex));

  let batchBuys = 0;
  let batchSells = 0;
  const all = [...dexRows, ...cexRows];
  for (const t of all) {
    if (t.kind === "buy") batchBuys++;
    else batchSells++;
  }

  const byVenue = { ...(volume?.byVenue || {}) };
  let volDex = volume?.dexVol || byVenue.DEX?.vol || 0;
  if (!(volDex > 0) && lastSpotTick?.dexVol) volDex = lastSpotTick.dexVol;
  if (volDex > 0 && !(byVenue.DEX?.vol > 0)) byVenue.DEX = { ...(byVenue.DEX || { buys: 0, sells: 0 }), vol: volDex };
  let totalVol = 0;
  for (const row of Object.values(byVenue) as { vol?: number }[]) totalVol += row.vol || 0;

  const market: LiveMarket = {
    price,
    change: spot.change,
    vol: totalVol,
    volDex,
    byVenue,
    buys24h: volume?.buys24h || 0,
    sells24h: volume?.sells24h || 0,
    batchBuys,
    batchSells,
    sources: spot.sources,
  };

  const payload: LiveFeed = {
    trades: [...dexRows, ...capBySource(cexRows, 5, 30)],
    market,
    holders: holderCount,
  };
  liveCache = { at: Date.now(), data: payload };
  if (saneElonUsd(price)) {
    lastSpotTick = {
      price,
      change: spot.change,
      dexVol: volDex > 0 ? volDex : lastSpotTick?.dexVol || 0,
    };
  }
  return payload;
}

export function peekLiveFeed(): LiveFeed | null {
  if (!liveCache || Date.now() - liveCache.at > 5 * 60 * 1000) return null;
  return liveCache.data;
}

export async function getDexTapeLite(): Promise<LiveTrade[]> {
  const rows = await fetchUniswapV2Swaps().catch(() => [] as LiveTrade[]);
  return rows.slice(0, 12);
}
