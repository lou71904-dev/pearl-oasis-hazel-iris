// @ts-nocheck
import { VenueTally } from "./venue-tally.js";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { serverBirdeyeKey, serverEtherscanKey } from "@/lib/server-env";
import { getSql } from "@/lib/db";
import { evmMoveIsBridge, evmRecipientIsBridgeBurn, latestBurns, LATEST_MS, MIN_BURN, nextSolCursor, rankWeekBurns, solTxIsBridge } from "./burn-rules.js";
import { bookTradedRecently, keepNewest } from "./cex-order.js";

export type TopPrint = {
  id: string;
  kind: "buy" | "sell" | "burn";
  amount: number;
  usd?: number;
  source: string;
  time: string;
  hash?: string;
  link?: string;
};
/** @deprecated use TopPrint */
export type TopBuy = TopPrint;
export type LiveTrade = {
  id: string;
  amount: number;
  kind: "buy" | "sell" | "burn";
  source: string;
  hash?: string;
  time: string;
  price?: number;
  usd?: number;
  from?: string;
  to?: string;
  tx?: string;
  link?: string;
};

var CHAINS = [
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
			"0x381fe4eb128db1621647ca00965da3f9e09f4fac"
		],
		geckoNet: "eth",
		etherscan: true,
		decimals: 18,
		explorerTx: "https://etherscan.io/tx/"
	},
	{
		id: "POL",
		label: "DEX-POL",
		chainid: 137,
		token: "0xe0339c80ffde91f3e20494df88d4206d86024cdf",
		pools: ["0x7ce77c761f1486ca926382c92fc438500f29344d"],
		geckoNet: "polygon_pos",
		etherscan: true,
		decimals: 18,
		txRpc: "https://polygon-bor-rpc.publicnode.com",
		explorerTx: "https://polygonscan.com/tx/"
	},
	{
		id: "BSC",
		label: "DEX-BSC",
		chainid: 56,
		token: "0x7bd6fabd64813c48545c9c0e312a0099d9be2540",
		pools: ["0xa7c1e8b098a2fab23d268b8766ec78b43ed3e496"],
		geckoNet: "bsc",
		etherscan: true,
		decimals: 18,
		rpc: "https://bsc.publicnode.com",
		rpcs: ["https://bsc.publicnode.com", "https://bsc-dataseed.binance.org", "https://bsc-dataseed1.defibit.io"],
		logSpan: 5000,
		logHops: 8,
		explorerTx: "https://bscscan.com/tx/"
	},
	{
		id: "BASE",
		label: "DEX-BASE",
		chainid: 8453,
		token: "0x4a9f3ed92892c0168dc194ec3867f8316288b32a",
		pools: ["0x64ad3aaab71a311992607f400fe35cf2b4deafb8"],
		geckoNet: "base",
		etherscan: true,
		decimals: 18,
		blockscout: "https://base.blockscout.com/api",
		rpc: "https://mainnet.base.org",
		explorerTx: "https://basescan.org/tx/"
	},
	{
		id: "CRO",
		label: "DEX-CRO",
		chainid: 25,
		token: "0x02dccaf514c98451320a9365c5b46c61d3246ff3",
		pools: ["0x7aaf2e3afde06a7f9e686c1dde4fab14979384ce"],
		geckoNet: "cronos",
		etherscan: true,
		decimals: 18,
		rpc: "https://cronos-evm-rpc.publicnode.com",
		rpcs: ["https://cronos-evm-rpc.publicnode.com", "https://evm.cronos.org"],
		logSpan: 8000,
		logHops: 10,
		explorerTx: "https://cronoscan.com/tx/"
	},
	{
		id: "SOL",
		label: "DEX-SOL",
		chainid: null,
		token: "7ZCm8WBN9aLa3o47SoYctU6iLdj7wkGG5SV2hE5CgtD5",
		pools: [],
		geckoNet: "solana",
		etherscan: false,
		decimals: 4,
		explorerTx: "https://solscan.io/tx/"
	}
];
var ELON = CHAINS[0].token;
var MAIN_POOL = CHAINS[0].pools[0];
var POOL_SET = new Set(CHAINS.flatMap((c) => c.pools.map((p) => p.toLowerCase())));
var BURN_TO = new Set([
	"0x0000000000000000000000000000000000000000",
	"0x000000000000000000000000000000000000dead",
	"0xdead000000000000000042069420694206942069"
]);
var ROUTERS = new Set([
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
	...Array.from(POOL_SET)
].map((a) => a.toLowerCase()));
var LIVE_WINDOW_MS = 54e5;
var HOLDERS_FILE = "/tmp/dogelon-holders.json";
function etherscanKey() {
	return serverEtherscanKey();
}
async function getJson(url, timeoutMs = 8e3) {
	const res = await fetch(url, {
		headers: {
			"User-Agent": "DogelonMissionControl/1.0",
			Accept: "application/json"
		},
		signal: AbortSignal.timeout(timeoutMs)
	});
	if (!res.ok) throw new Error(`HTTP ${res.status}`);
	return res.json();
}
function saneElonUsd(n) {
	return Number.isFinite(n) && n > 1e-12 && n < 1e-4;
}
function geckoElonTrade(chain, a) {
	const token = String(chain.token || "").toLowerCase();
	const fromAddr = String(a.from_token_address || "").toLowerCase();
	const toAddr = String(a.to_token_address || "").toLowerCase();
	const fromAmt = Number(a.from_token_amount || 0);
	const toAmt = Number(a.to_token_amount || 0);
	const label = String(a.kind || a.tx_type || a.trade_type || "").toLowerCase();
	if (/liquid|mint|burn|deposit|withdraw/.test(label)) return null;
	if (toAddr === token && toAmt > 0) return { kind: "buy", amount: toAmt };
	if (fromAddr === token && fromAmt > 0) return { kind: "sell", amount: fromAmt };
	if (label.includes("sell") && (fromAmt > 0 || toAmt > 0)) return { kind: "sell", amount: fromAmt || toAmt };
	if (label.includes("buy") && (toAmt > 0 || fromAmt > 0)) return { kind: "buy", amount: toAmt || fromAmt };
	return null;
}
function sanePrintUsd(amount, usd, spot) {
	if (!(amount > 0) || amount >= 1e15) return 0;
	if (usd > 0 && saneElonUsd(usd / amount)) return usd;
	return tradeUsd(amount, saneElonUsd(spot) ? spot : void 0) || 0;
}
function toIso(ms) {
	const n = Number(ms);
	if (!Number.isFinite(n) || n <= 0) return (/* @__PURE__ */ new Date()).toISOString();
	const t = n < 0xe8d4a51000 ? n * 1e3 : n > 0x38d7ea4c68000 ? n / 1e6 : n;
	return new Date(t).toISOString();
}
function tradeUsd(amount, price) {
	if (!price || !saneElonUsd(price)) return void 0;
	const u = amount * price;
	return Number.isFinite(u) && u > 0 ? u : void 0;
}
function shortHash(hash) {
	if (!hash) return "";
	if (hash.startsWith("0x") && hash.length >= 16) return hash.slice(0, 8) + "…" + hash.slice(-4);
	if (hash.length > 16) return hash.slice(0, 8) + "…" + hash.slice(-4);
	return hash;
}
function txUrl(chainid, hash) {
	if (!/^0x[0-9a-fA-F]{64}$/.test(hash)) return void 0;
	const hosts = {
		1: "https://etherscan.io/tx/",
		137: "https://polygonscan.com/tx/",
		56: "https://bscscan.com/tx/",
		8453: "https://basescan.org/tx/",
		25: "https://cronoscan.com/tx/"
	};
	return (hosts[chainid] || hosts[1]) + hash;
}
var blockMemo = /* @__PURE__ */ new Map();
async function latestBlock(chainid, key) {
	const hit = blockMemo.get(chainid);
	if (hit) return hit;
	const p = (async () => {
		const d = await getJson(`https://api.etherscan.io/v2/api?chainid=${chainid}&module=proxy&action=eth_blockNumber&apikey=${key}`, 6e3);
		const n = parseInt(String(d.result || ""), 16);
		return Number.isFinite(n) && n > 0 ? n : null;
	})();
	blockMemo.set(chainid, p);
	return p;
}
async function latestEthBlock(key) {
	return latestBlock(1, key);
}
function wordU256(data, i) {
	const slice = (data.startsWith("0x") ? data.slice(2) : data).slice(i * 64, i * 64 + 64);
	if (slice.length < 64) return 0n;
	try {
		return BigInt("0x" + slice);
	} catch {
		return 0n;
	}
}
function wordI256(data, i) {
	const u = wordU256(data, i);
	return (u & 1n << 255n) !== 0n ? u - (1n << 256n) : u;
}
async function fetchDexGeckoChain(chain) {
	if (!chain.geckoNet) return [];
	const data = await getJson(`https://api.geckoterminal.com/api/v2/networks/${chain.geckoNet}/tokens/${chain.token}/trades`, 7e3);
	const out = [];
	for (const row of data.data || []) {
		const a = row.attributes || {};
		const side = geckoElonTrade(chain, a);
		const min = chain.id === "SOL" ? 1e4 : 1e6;
		if (!side || side.amount < min) continue;
		let kind = side.kind;
		let amount = side.amount;
		const hash = String(a.tx_hash || row.id || "");
		if (chain.chainid != null && /^0x[0-9a-fA-F]{64}$/.test(hash)) {
			const info = await readSwap(chain, hash);
			if (info && !info.swap) continue;
			if (info?.liquidity) {
				if (!info.parsed || !(info.amount >= 1e6)) continue;
				kind = info.kind;
				amount = info.amount;
			}
		}
		const px = Number(a.price_to_in_usd || 0);
		out.push({
			id: `${chain.label.toLowerCase()}-${hash || a.block_timestamp}`,
			amount: Math.round(amount),
			kind,
			source: chain.id === "SOL" ? "Birdeye" : chain.label,
			hash: shortHash(hash) || chain.label,
			time: toIso(Date.parse(String(a.block_timestamp || Date.now()))),
			price: saneElonUsd(px) ? px : void 0,
			usd: Number(a.volume_in_usd || 0) || tradeUsd(amount, px),
			tx: hash || void 0,
			link: chain.chainid != null ? txUrl(chain.chainid, hash) : hash ? chain.explorerTx + hash : void 0
		});
		if (out.length >= 8) break;
	}
	return out;
}
async function fetchGeckoBuysWide() {
	const chain = CHAINS[0];
	if (!chain.geckoNet) return [];
	const data = await getJson(`https://api.geckoterminal.com/api/v2/networks/${chain.geckoNet}/tokens/${chain.token}/trades`, 8e3);
	const cutoff = Date.now() - 864e5;
	const out = [];
	for (const row of data.data || []) {
		const a = row.attributes || {};
		const side = geckoElonTrade(chain, a);
		if (!side || side.amount < 1e8) continue;
		let kind = side.kind;
		let amount = side.amount;
		const ms = Date.parse(String(a.block_timestamp || ""));
		if (Number.isFinite(ms) && ms < cutoff) continue;
		const hash = String(a.tx_hash || row.id || "");
		if (/^0x[0-9a-fA-F]{64}$/.test(hash)) {
			const info = await readSwap(chain, hash);
			if (info && !info.swap) continue;
			if (info?.liquidity) {
				if (!info.parsed || !(info.amount >= 1e6)) continue;
				kind = info.kind;
				amount = info.amount;
			}
		}
		const px = Number(a.price_to_in_usd || 0);
		out.push({
			id: `top-${hash || a.block_timestamp}`,
			amount: Math.round(amount),
			kind,
			source: "Uniswap",
			hash: shortHash(hash) || "DEX",
			time: toIso(Number.isFinite(ms) ? ms : Date.now()),
			price: saneElonUsd(px) ? px : void 0,
			usd: Number(a.volume_in_usd || 0) || tradeUsd(amount, px),
			tx: hash || void 0,
			link: hash ? txUrl(1, hash) : void 0
		});
	}
	return out;
}
async function fetchEtherscanBuys24h() {
	const chain = CHAINS[0];
	const key = etherscanKey();
	if (!key || chain.chainid == null) return [];
	const cutoff = Date.now() / 1e3 - 86400;
	const pending = [];
	for (let page = 1; page <= 4; page++) {
		const data = await getJson(`https://api.etherscan.io/v2/api?chainid=${chain.chainid}&module=account&action=tokentx&contractaddress=${chain.token}&page=${page}&offset=100&sort=desc&apikey=${key}`, 9e3);
		if (data.status !== "1" || !Array.isArray(data.result) || !data.result.length) break;
		let older = 0;
		for (const tx of data.result) {
			const ts = Number(tx.timeStamp) || 0;
			if (ts && ts < cutoff) {
				older++;
				continue;
			}
			const hash = tx.hash || "";
			const amount = Number(BigInt(tx.value || "0")) / 0xde0b6b3a7640000;
			if (amount < 1e8 || amount >= 1e15 || !hash) continue;
			const from = (tx.from || "").toLowerCase();
			const to = (tx.to || "").toLowerCase();
			const guess = POOL_SET.has(from) || ROUTERS.has(from) ? "buy" : POOL_SET.has(to) || ROUTERS.has(to) ? "sell" : null;
			if (!guess) continue;
			pending.push({ hash, amount, from, to, ts, guess });
		}
		if (older > data.result.length / 2) break;
	}
	pending.sort((a, b) => b.amount - a.amount);
	const best = /* @__PURE__ */ new Map();
	const seen = /* @__PURE__ */ new Set();
	let checked = 0;
	for (const row of pending) {
		const mark = row.hash + row.guess;
		if (seen.has(mark)) continue;
		seen.add(mark);
		if (checked >= 16) break;
		checked++;
		const trade = await poolTrade(chain, row.from, row.to, row.hash, row.amount);
		if (!trade) continue;
		best.set(mark, {
			id: `top-scan-${trade.kind}-${row.hash}`,
			amount: Math.round(trade.amount),
			kind: trade.kind,
			source: POOL_SET.has(row.from) || POOL_SET.has(row.to) ? "Uniswap v2" : "DEX-ETH",
			hash: shortHash(row.hash),
			time: toIso(row.ts * 1e3),
			tx: row.hash,
			link: txUrl(1, row.hash)
		});
	}
	return [...best.values()];
}
const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
function burnTopic(addr) {
	return "0x" + addr.toLowerCase().replace(/^0x/, "").padStart(64, "0");
}
function humanAmount(raw, decimals) {
	try {
		const dec = Number(decimals);
		const d = Number.isFinite(dec) && dec >= 0 && dec <= 18 ? dec : 18;
		const n = Number(BigInt(raw || "0")) / 10 ** d;
		return Number.isFinite(n) ? n : 0;
	} catch {
		return 0;
	}
}
function burnRow(chain, hash, amount, ts, link) {
	const sec = Number(ts) || 0;
	if (!sec) return null;
	return {
		id: `burn-${chain.id}-${hash}`,
		amount: Math.round(amount),
		kind: "burn",
		source: chain.id,
		hash: shortHash(hash),
		time: toIso(sec * 1e3),
		tx: hash,
		link
	};
}
async function rpcCall(url, method, params) {
	const res = await fetch(url, {
		method: "POST",
		headers: {
			"content-type": "application/json",
			"user-agent": "DogelonMissionControl/1.0"
		},
		body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
		signal: AbortSignal.timeout(8e3)
	});
	if (!res.ok) throw new Error(`rpc ${res.status}`);
	const data = await res.json();
	if (data.error) throw new Error(data.error.message || "rpc");
	return data.result;
}
function saneBurnAmount(amount) {
	return amount >= MIN_BURN && amount <= 2e15;
}
const evmTxToCache = new Map();
async function evmTxTo(chain, hash) {
	const key = `${chain.id}:${hash}`;
	if (evmTxToCache.has(key)) return evmTxToCache.get(key);
	let to = "";
	try {
		const apiKey = etherscanKey();
		const rpcUrl = chain.txRpc || chain.rpc;
		if (rpcUrl) {
			const tx = await rpcCall(rpcUrl, "eth_getTransactionByHash", [hash]);
			to = String(tx?.to || "").toLowerCase();
		} else if (chain.chainid != null && apiKey) {
			const data = await getJson(`https://api.etherscan.io/v2/api?chainid=${chain.chainid}&module=proxy&action=eth_getTransactionByHash&txhash=${hash}&apikey=${apiKey}`, 8e3);
			to = String(data?.result?.to || "").toLowerCase();
		} else if (chain.blockscout) {
			const base = String(chain.blockscout).replace(/\/api$/, "");
			const data = await getJson(`${base}/api/v2/transactions/${hash}`, 8e3);
			to = String(data?.to?.hash || "").toLowerCase();
		}
	} catch {}
	evmTxToCache.set(key, to);
	return to;
}
async function evmBurnOk(chain, hash, from, to) {
	if (evmMoveIsBridge(from, "")) return false;
	if (evmRecipientIsBridgeBurn(chain.id, to)) return false;
	const zero = "0x0000000000000000000000000000000000000000";
	if (to !== zero) return true;
	const dest = await evmTxTo(chain, hash);
	if (evmMoveIsBridge(from, dest)) return false;
	if (!dest) return false;
	return true;
}
function solProgramIds(tx) {
	const groups = [tx?.transaction?.message?.instructions || []];
	for (const inner of tx?.meta?.innerInstructions || []) groups.push(inner.instructions || []);
	return groups.flat().map((ix) => ix?.programId).filter(Boolean);
}
async function fetchExplorerBurns(chain, baseUrl, key, windowSec = 86400, pageCap = 0) {
	const cutoff = Date.now() / 1e3 - windowSec;
	const pageSize = windowSec > 86400 ? 50 : 25;
	const maxPages = pageCap > 0 ? pageCap : windowSec > 86400 ? 4 : 2;
	const addrs = [
		"0x000000000000000000000000000000000000dead",
		"0x0000000000000000000000000000000000000000",
		"0xdead000000000000000042069420694206942069"
	];
	const out = [];
	const seen = /* @__PURE__ */ new Set();
	let failed = false;
	for (const addr of addrs) {
		for (let page = 1; page <= maxPages; page++) {
			if (!baseUrl) await new Promise((resolve) => setTimeout(resolve, 400));
			const url = baseUrl
				? `${baseUrl}?module=account&action=tokentx&address=${addr}&contractaddress=${chain.token}&page=${page}&offset=${pageSize}&sort=desc`
				: `https://api.etherscan.io/v2/api?chainid=${chain.chainid}&module=account&action=tokentx&address=${addr}&contractaddress=${chain.token}&page=${page}&offset=${pageSize}&sort=desc&apikey=${key}`;
			let data = null;
			for (let attempt = 0; attempt < 3; attempt++) {
				try {
					data = await getJson(url, 9e3);
				} catch {
					data = null;
				}
				const note = String(data?.result || data?.message || "");
				if (data && !Array.isArray(data.result) && /rate limit/i.test(note)) {
					await new Promise((resolve) => setTimeout(resolve, 700 * (attempt + 1)));
					continue;
				}
				break;
			}
			if (!data || !Array.isArray(data.result)) {
				failed = true;
				break;
			}
			if (!data.result.length) break;
			let oldest = Infinity;
			for (const tx of data.result) {
				const ts = Number(tx.timeStamp) || 0;
				if (ts && ts < oldest) oldest = ts;
				if (ts && ts < cutoff) continue;
				const from = String(tx.from || "").toLowerCase();
				const to = String(tx.to || "").toLowerCase();
				if (to !== addr || !from || BURN_TO.has(from)) continue;
				const hash = String(tx.hash || "");
				if (!hash || seen.has(hash)) continue;
				const amount = humanAmount(tx.value || "0", tx.tokenDecimal || chain.decimals);
				if (!saneBurnAmount(amount)) continue;
				seen.add(hash);
				if (!(await evmBurnOk(chain, hash, from, to))) continue;
				const row = burnRow(chain, hash, amount, ts, txUrl(chain.chainid, hash));
				if (row) out.push(row);
			}
			if (oldest < cutoff || data.result.length < pageSize) break;
		}
	}
	return { rows: out, failed };
}
async function fetchBlockscoutBurns(chain, windowSec, maxPages = 4, timeoutMs = 2e4) {
	const cutoff = Date.now() / 1e3 - windowSec;
	const base = String(chain.blockscout).replace(/\/api$/, "");
	const addrs = [
		"0x000000000000000000000000000000000000dead",
		"0xdead000000000000000042069420694206942069"
	];
	const out = [];
	const seen = /* @__PURE__ */ new Set();
	let failed = false;
	for (const addr of addrs) {
		let page = `${base}/api/v2/addresses/${addr}/token-transfers?type=ERC-20&filter=to&token=${chain.token}`;
		for (let n = 0; n < maxPages && page; n++) {
			let data = null;
			try {
				data = await getJson(page, timeoutMs);
			} catch {
				data = null;
			}
			const items = data?.items;
			if (!Array.isArray(items)) {
				failed = true;
				break;
			}
			if (!items.length) break;
			let oldest = Infinity;
			for (const tx of items) {
				const ms = Date.parse(tx.timestamp || "");
				const ts = Number.isFinite(ms) ? ms / 1e3 : 0;
				if (ts && ts < oldest) oldest = ts;
				if (ts && ts < cutoff) continue;
				const from = String(tx.from?.hash || "").toLowerCase();
				const to = String(tx.to?.hash || "").toLowerCase();
				if (to !== addr || !from || BURN_TO.has(from)) continue;
				const hash = String(tx.transaction_hash || tx.tx_hash || "");
				if (!hash || seen.has(hash)) continue;
				const amount = humanAmount(tx.total?.value || "0", tx.token?.decimals || chain.decimals);
				if (!saneBurnAmount(amount)) continue;
				seen.add(hash);
				if (!(await evmBurnOk(chain, hash, from, to))) continue;
				const row = burnRow(chain, hash, amount, ts, txUrl(chain.chainid, hash));
				if (row) out.push(row);
			}
			if (oldest < cutoff) break;
			const nxt = data.next_page_params;
			if (!nxt || typeof nxt !== "object") break;
			const q = new URLSearchParams(Object.entries(nxt).map(([k, v]) => [k, String(v)])).toString();
			page = `${base}/api/v2/addresses/${addr}/token-transfers?type=ERC-20&filter=to&token=${chain.token}&${q}`;
		}
	}
	return { rows: out, failed };
}
const BURN_LOG_ADDRS = [
	"0x0000000000000000000000000000000000000000",
	"0x000000000000000000000000000000000000dead",
	"0xdead000000000000000042069420694206942069"
];
async function burnLogs(url, token, fromBlock, toBlock) {
	const logs = [];
	let ok = false;
	for (const addr of BURN_LOG_ADDRS) {
		try {
			const batch = await rpcCall(url, "eth_getLogs", [{
				address: token,
				fromBlock,
				toBlock,
				topics: [TRANSFER_TOPIC, null, burnTopic(addr)]
			}]);
			if (!Array.isArray(batch)) continue;
			ok = true;
			logs.push(...batch);
		} catch {}
	}
	return ok ? logs : null;
}
async function logsToBurns(chain, logs, cutoff) {
	const seen = /* @__PURE__ */ new Set();
	const times = /* @__PURE__ */ new Map();
	const out = [];
	const rpc = chain.rpc;
	for (const log of logs) {
		const hash = String(log.transactionHash || "");
		const to = "0x" + String(log.topics?.[2] || "").slice(-40).toLowerCase();
		const from = "0x" + String(log.topics?.[1] || "").slice(-40).toLowerCase();
		if (!hash || seen.has(hash) || !BURN_TO.has(to) || BURN_TO.has(from)) continue;
		const amount = humanAmount(log.data || "0x0", chain.decimals);
		if (!saneBurnAmount(amount)) continue;
		seen.add(hash);
		if (!(await evmBurnOk(chain, hash, from, to))) continue;
		let ts = times.get(log.blockNumber) || 0;
		if (!ts && log.blockNumber && rpc) {
			try {
				const blk = await rpcCall(rpc, "eth_getBlockByNumber", [log.blockNumber, false]);
				ts = parseInt(String(blk?.timestamp || ""), 16) || 0;
			} catch {}
			if (ts) times.set(log.blockNumber, ts);
		}
		if (cutoff && ts && ts < cutoff) continue;
		const row = burnRow(chain, hash, amount, ts, txUrl(chain.chainid, hash));
		if (row) out.push(row);
	}
	return out;
}
async function fetchLogBurns(chain) {
	const cutoff = Date.now() / 1e3 - 86400;
	const headHex = await rpcCall(chain.rpc, "eth_blockNumber", []);
	const head = parseInt(String(headHex || ""), 16);
	if (!Number.isFinite(head) || head <= 0) return [];
	const span = chain.logSpan || 4000;
	const hops = chain.logHops || 6;
	const logs = [];
	await Promise.all(Array.from({ length: hops }, (_, hop) => (async () => {
		const to = head - hop * span;
		const from = Math.max(0, to - span + 1);
		if (to <= 0) return;
		const batch = await burnLogs(chain.rpc, chain.token, "0x" + from.toString(16), "0x" + to.toString(16));
		if (batch) logs.push(...batch);
	})()));
	return logsToBurns(chain, logs, cutoff);
}
async function fetchSolBurns(chain) {
	const cutoff = Date.now() / 1e3 - 86400;
	const sigs = await solRpc("getSignaturesForAddress", [chain.token, { limit: 40 }]);
	if (!Array.isArray(sigs)) return [];
	const recent = sigs.filter((row) => row && !row.err && row.signature && (!row.blockTime || row.blockTime >= cutoff));
	const out = [];
	const seen = /* @__PURE__ */ new Set();
	const chunk = 8;
	for (let i = 0; i < recent.length; i += chunk) {
		const part = recent.slice(i, i + chunk);
		await Promise.all(part.map(async (row) => {
			let tx;
			try {
				tx = await solRpc("getTransaction", [row.signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0 }]);
			} catch {
				return;
			}
			const groups = [tx?.transaction?.message?.instructions || []];
			for (const g of tx?.meta?.innerInstructions || []) groups.push(g.instructions || []);
			if (solTxIsBridge(solProgramIds(tx))) return;
			for (const ix of groups.flat()) {
				const parsed = ix?.parsed;
				if (!parsed || (parsed.type !== "burn" && parsed.type !== "burnChecked")) continue;
				const info = parsed.info || {};
				if (info.mint && info.mint !== chain.token) continue;
				const raw = info.amount || info.tokenAmount?.amount || "0";
				const amount = humanAmount(raw, chain.decimals);
				if (!saneBurnAmount(amount) || seen.has(row.signature)) continue;
				seen.add(row.signature);
				const burned = burnRow(chain, row.signature, amount, row.blockTime || 0, chain.explorerTx + row.signature);
				if (burned) {
					burned.realBurn = true;
					out.push(burned);
				}
			}
		}));
	}
	return out;
}
async function fetchQuickDeadBurns(chain, rpc) {
	const head = parseInt(String(await rpcCall(rpc, "eth_blockNumber", []) || ""), 16);
	if (!Number.isFinite(head) || head <= 0) return [];
	const from = Math.max(0, head - 8000);
	let batch = null;
	try {
		batch = await rpcCall(rpc, "eth_getLogs", [{
			address: chain.token,
			fromBlock: "0x" + from.toString(16),
			toBlock: "0x" + head.toString(16),
			topics: [TRANSFER_TOPIC, null, burnTopic("0x000000000000000000000000000000000000dead")]
		}]);
	} catch {
		return [];
	}
	if (!Array.isArray(batch)) return [];
	return logsToBurns({ ...chain, rpc }, batch, Date.now() / 1e3 - 2 * 86400);
}
let burnCache = null;
async function fetchBurns() {
	if (burnCache && Date.now() - burnCache.at < 2e4) return burnCache.rows;
	const key = etherscanKey();
	const jobs = CHAINS.map((chain) => {
		if (chain.id === "ETH") return fetchQuickDeadBurns(chain, "https://ethereum.publicnode.com");
		if (chain.id === "POL") return fetchQuickDeadBurns(chain, "https://polygon-bor-rpc.publicnode.com");
		if (chain.id === "BSC") return fetchQuickDeadBurns(chain, "https://bsc.publicnode.com");
		if (chain.id === "CRO") return fetchQuickDeadBurns(chain, "https://cronos-evm-rpc.publicnode.com");
		if (chain.id === "SOL") return fetchSolBurns(chain);
		if (chain.blockscout) return fetchBlockscoutBurns(chain, 130 * 86400, 1, 8e3).then((pack) => pack.rows || []);
		if (chain.rpc) return fetchLogBurns(chain);
		if (chain.chainid != null && key) return fetchExplorerBurns(chain, null, key).then((pack) => pack.rows || []);
		return Promise.resolve([]);
	});
	const parts = await Promise.all(jobs.map((job) => job.catch(() => [])));
	const rows = parts.flat().sort((a, b) => Date.parse(b.time) - Date.parse(a.time)).slice(0, 16);
	burnCache = { at: Date.now(), rows };
	return rows;
}
let weekBurnCache = null;
const BURN_WEEK_HOT = "/tmp/dogelon-burn-week.json";
const BURN_WEEK_MIRROR = "/workspace/data/dogelon-burn-week.json";
const BURN_WEEK_SEC = 7 * 86400;
const SOL_RPCS = ["https://solana-rpc.publicnode.com", "https://api.mainnet-beta.solana.com"];
async function solRpc(method, params) {
	let last;
	for (const url of SOL_RPCS) {
		try {
			return await rpcCall(url, method, params);
		} catch (err) {
			last = err;
		}
	}
	throw last;
}
let burnLedger = null;
let burnMirrorAt = 0;
function readBurnFile(file) {
	try {
		const raw = JSON.parse(readFileSync(file, "utf8"));
		return {
			rows: Array.isArray(raw.rows) ? raw.rows : [],
			cursors: raw.cursors && typeof raw.cursors === "object" ? { ...raw.cursors } : {},
			at: Number(raw.at) || 0
		};
	} catch {
		return null;
	}
}
function loadBurnWeek() {
	if (burnLedger) return {
		rows: burnLedger.rows.slice(),
		cursors: { ...burnLedger.cursors },
		at: burnLedger.at
	};
	const hot = readBurnFile(BURN_WEEK_HOT);
	const mirror = readBurnFile(BURN_WEEK_MIRROR);
	burnLedger = hot && mirror ? hot.at >= mirror.at ? hot : mirror : hot || mirror || { rows: [], cursors: {}, at: 0 };
	const rows = burnLedger.rows.filter((row) => row.source !== "SOL" || row.realBurn === true);
	const scrubBridge = burnLedger.cursors.bridgeV !== 3;
	if (scrubBridge) {
		burnLedger.rows = rows.filter((row) => row.source !== "BASE" && row.source !== "POL");
		burnLedger.cursors.bridgeV = 3;
		saveBurnWeek(burnLedger);
	} else if (rows.length !== burnLedger.rows.length) {
		burnLedger.rows = rows;
		saveBurnWeek(burnLedger);
	}
	return loadBurnWeek();
}
function saveBurnWeek(state) {
	burnLedger = {
		rows: state.rows.slice(),
		cursors: { ...state.cursors },
		at: Date.now()
	};
	const body = JSON.stringify(burnLedger);
	try {
		writeFileSync(BURN_WEEK_HOT, body);
	} catch {}
	if (Date.now() - burnMirrorAt < 10 * 60 * 1000) return;
	burnMirrorAt = Date.now();
	try {
		mkdirSync("/workspace/data", { recursive: true });
		writeFileSync(BURN_WEEK_MIRROR, body);
	} catch {}
}
function mergeBurnRows(prev, next) {
	const seen = new Set(prev.map((r) => r.tx || r.id));
	const out = [...prev];
	for (const row of next) {
		const id = row.tx || row.id;
		if (!id || seen.has(id)) continue;
		seen.add(id);
		out.push(row);
	}
	out.sort((a, b) => Date.parse(b.time) - Date.parse(a.time));
	return out.slice(0, 120);
}
function cursorFresh(cur) {
	return !!(cur && cur.done && cur.v === 2 && Date.now() - (cur.doneAt || 0) < 15 * 60 * 1000);
}
async function rpcFrom(chain, state) {
	const urls = chain.rpcs || [chain.rpc];
	const cur = state.cursors[chain.id] || {};
	const start = Number(cur.rpc) || 0;
	let lastErr = null;
	for (let i = 0; i < urls.length; i++) {
		const idx = (start + i) % urls.length;
		const url = urls[idx];
		try {
			const headHex = await rpcCall(url, "eth_blockNumber", []);
			const head = parseInt(String(headHex || ""), 16);
			if (!Number.isFinite(head) || head <= 0) throw new Error("head");
			chain.rpc = url;
			return { url, head, idx };
		} catch (err) {
			lastErr = err;
		}
	}
	throw lastErr || new Error("rpc");
}
async function stepRpcChain(chain) {
	const state = loadBurnWeek();
	if (cursorFresh(state.cursors[chain.id])) return;
	let picked;
	try {
		picked = await rpcFrom(chain, state);
	} catch {
		return;
	}
	const span = Math.min(chain.logSpan || 5000, chain.id === "CRO" ? 8000 : 5000);
	const hops = 8;
	const cur = state.cursors[chain.id] || {};
	let to = Number.isFinite(cur.next) ? cur.next : picked.head;
	if (to > picked.head) to = picked.head;
	const logs = [];
	let oldest = to;
	let ok = 0;
	await Promise.all(Array.from({ length: hops }, (_, hop) => (async () => {
		const end = to - hop * span;
		const from = Math.max(0, end - span + 1);
		if (end <= 0) return;
		const batch = await burnLogs(picked.url, chain.token, "0x" + from.toString(16), "0x" + end.toString(16));
		if (!batch) return;
		ok++;
		oldest = Math.min(oldest, from);
		logs.push(...batch);
	})()));
	if (!ok) {
		const urls = chain.rpcs || [chain.rpc];
		const nextState = loadBurnWeek();
		nextState.cursors[chain.id] = {
			...cur,
			next: Number.isFinite(cur.next) ? cur.next : picked.head,
			rpc: (picked.idx + 1) % urls.length,
			hops: cur.hops || 0
		};
		nextState.at = Date.now();
		saveBurnWeek(nextState);
		return;
	}
	const burns = await logsToBurns(chain, logs, 0);
	let ts = 0;
	try {
		const blk = await rpcCall(picked.url, "eth_getBlockByNumber", ["0x" + Math.max(0, oldest).toString(16), false]);
		ts = parseInt(String(blk?.timestamp || ""), 16) || 0;
	} catch {}
	const weekFloor = Date.now() / 1e3 - BURN_WEEK_SEC;
	const known = burns.length || state.rows.some((r) => r.source === chain.id);
	const hopsDone = (cur.hops || 0) + hops;
	let done = false;
	if (ts && ts < weekFloor) done = true;
	else if (hopsDone > 80) done = true;
	const nextState = loadBurnWeek();
	nextState.rows = mergeBurnRows(nextState.rows, burns);
	nextState.cursors[chain.id] = {
		next: Math.max(0, oldest - 1),
		done,
		doneAt: done ? Date.now() : 0,
		seeking: !done && known,
		hops: hopsDone,
		rpc: picked.idx,
		v: done ? 2 : 0
	};
	nextState.at = Date.now();
	saveBurnWeek(nextState);
}
async function stepSolChain(chain) {
	const state = loadBurnWeek();
	if (cursorFresh(state.cursors.SOL)) return;
	const cur0 = state.cursors.SOL || {};
	const weekSol = state.rows.filter((row) => row.source === "SOL" && Date.now() - Date.parse(row.time) < BURN_WEEK_SEC * 1e3);
	let cur = cur0;
	if ((cur0.hops || 0) > 12 && weekSol.length < 2 && cur0.before && !cur0.rewound) {
		cur = { hops: 0, done: false, doneAt: 0, seeking: false, rewound: true, v: 0 };
		state.cursors.SOL = cur;
		state.at = Date.now();
		saveBurnWeek(state);
	}
	const opts = { limit: 40 };
	if (cur.before) opts.before = cur.before;
	let sigs = [];
	try {
		sigs = await solRpc("getSignaturesForAddress", [chain.token, opts]);
	} catch {
		return;
	}
	if (!Array.isArray(sigs) || !sigs.length) {
		state.cursors.SOL = { done: true, doneAt: Date.now(), hops: (cur.hops || 0) + 1 };
		state.at = Date.now();
		saveBurnWeek(state);
		return;
	}
	const weekFloor = Date.now() / 1e3 - BURN_WEEK_SEC;
	const burns = [];
	const seen = new Set();
	const gate = { failed: "" };
	for (let i = 0; i < sigs.length; i += 4) {
		await Promise.all(sigs.slice(i, i + 4).map(async (row) => {
			if (!row || row.err || !row.signature) return;
			if (row.blockTime && row.blockTime < weekFloor - 86400) return;
			let tx;
			try {
				tx = await solRpc("getTransaction", [row.signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0 }]);
			} catch {
				if (!gate.failed) gate.failed = row.signature;
				return;
			}
			const groups = [tx?.transaction?.message?.instructions || []];
			for (const g of tx?.meta?.innerInstructions || []) groups.push(g.instructions || []);
			if (solTxIsBridge(solProgramIds(tx))) return;
			for (const ix of groups.flat()) {
				const parsed = ix?.parsed;
				if (!parsed || (parsed.type !== "burn" && parsed.type !== "burnChecked")) continue;
				const info = parsed.info || {};
				if (info.mint && info.mint !== chain.token) continue;
				const amount = humanAmount(info.amount || info.tokenAmount?.amount || "0", chain.decimals);
				if (!saneBurnAmount(amount) || seen.has(row.signature)) continue;
				seen.add(row.signature);
				const burned = burnRow(chain, row.signature, amount, row.blockTime || 0, chain.explorerTx + row.signature);
				if (burned) {
					burned.realBurn = true;
					burns.push(burned);
				}
			}
		}));
		if (gate.failed) break;
	}
	const oldest = sigs[sigs.length - 1];
	const ts = oldest?.blockTime || 0;
	const known = burns.length || state.rows.some((r) => r.source === "SOL");
	const hopsDone = (cur.hops || 0) + 1;
	const cursor = nextSolCursor(cur, {
		failed: !!gate.failed,
		oldestSig: oldest?.signature,
		oldestTime: ts,
		weekFloorSec: weekFloor,
		hopsDone,
		known
	});
	const nextState = loadBurnWeek();
	nextState.rows = mergeBurnRows(nextState.rows, burns);
	nextState.cursors.SOL = {
		...cursor,
		doneAt: cursor.done ? Date.now() : 0,
		rewound: true,
		v: cursor.done ? 2 : 0
	};
	nextState.at = Date.now();
	saveBurnWeek(nextState);
}
let weekScanP = null;
let weekRefreshP = null;
function kickChainWeekScan() {
	if (weekScanP) return;
	const state = loadBurnWeek();
	const pending = CHAINS.some((chain) => (chain.rpc || chain.id === "SOL") && !cursorFresh(state.cursors[chain.id]));
	if (!pending) return;
	weekScanP = (async () => {
		for (const chain of CHAINS) {
			if (chain.id === "SOL") await stepSolChain(chain).catch(() => {});
			else if (chain.rpc) await stepRpcChain(chain).catch(() => {});
		}
	})().finally(() => {
		weekScanP = null;
	});
}
function refreshWeekExplorer() {
	if (weekRefreshP) return;
	const wait = weekBurnCache?.empty ? 2e4 : 6e5;
	if (weekBurnCache && Date.now() - weekBurnCache.at < wait) return;
	const key = etherscanKey();
	const lookback = Math.round(LATEST_MS / 1000);
	weekRefreshP = (async () => {
		const parts = [];
		let failed = false;
		for (const chain of CHAINS) {
			try {
				if (chain.id === "ETH") {
					parts.push(await fetchQuickDeadBurns(chain, "https://ethereum.publicnode.com"));
				} else if (chain.id === "POL") {
					parts.push(await fetchQuickDeadBurns(chain, "https://polygon-bor-rpc.publicnode.com"));
				} else if (chain.id === "BSC") {
					parts.push(await fetchQuickDeadBurns(chain, "https://bsc.publicnode.com"));
				} else if (chain.id === "CRO") {
					parts.push(await fetchQuickDeadBurns(chain, "https://cronos-evm-rpc.publicnode.com"));
				} else if (chain.blockscout) {
					const pack = await fetchBlockscoutBurns(chain, lookback);
					parts.push(pack.rows || []);
					if (pack.failed) failed = true;
				} else if (chain.rpc || chain.id === "SOL") parts.push([]);
				else if (chain.chainid != null && key) {
					const pack = await fetchExplorerBurns(chain, null, key, lookback);
					parts.push(pack.rows || []);
					if (pack.failed) failed = true;
				} else parts.push([]);
			} catch {
				failed = true;
				parts.push([]);
			}
		}
		const got = parts.flat();
		const state = loadBurnWeek();
		state.rows = mergeBurnRows(state.rows, got);
		state.at = Date.now();
		saveBurnWeek(state);
		weekBurnCache = { at: Date.now(), rows: state.rows, empty: failed || got.length === 0 };
	})().catch(() => {}).finally(() => {
		weekRefreshP = null;
	});
}
function fetchWeeklyBurns() {
	kickChainWeekScan();
	refreshWeekExplorer();
	const state = loadBurnWeek();
	const key = etherscanKey();
	const eth = CHAINS.find((chain) => chain.id === "ETH");
	const pending = eth && key
		? fetchExplorerBurns(eth, null, key, 12 * 86400, 1).catch(() => ({ rows: [] }))
		: Promise.resolve({ rows: [] });
	return pending.then((pack) => {
		const extra = pack?.rows || [];
		if (extra.length) {
			const next = loadBurnWeek();
			next.rows = mergeBurnRows(next.rows, extra);
			next.at = Date.now();
			saveBurnWeek(next);
		}
		return mergeBurnRows(mergeBurnRows(weekBurnCache?.rows || [], loadBurnWeek().rows), extra);
	});
}
function newestBurn(rows, price) {
	let best = null;
	for (const row of rows) {
		if (!saneBurnAmount(row.amount)) continue;
		const ms = Date.parse(row.time);
		if (!Number.isFinite(ms)) continue;
		if (!best || ms > Date.parse(best.time)) best = row;
	}
	if (!best) return null;
	if (Date.now() - Date.parse(best.time) > 7 * 864e5) return null;
	const px = saneElonUsd(price) ? price : void 0;
	return {
		...best,
		kind: "burn",
		usd: best.usd || tradeUsd(best.amount, px) || 0
	};
}
function rankWeeklyBurns(rows, price) {
	const px = saneElonUsd(price) ? price : void 0;
	return rankWeekBurns(rows).map((row) => ({
		...row,
		kind: "burn",
		usd: row.usd || tradeUsd(row.amount, px) || 0
	}));
}
function listLatestBurns(rows, price) {
	const px = saneElonUsd(price) ? price : void 0;
	return latestBurns(rows).map((row) => ({
		...row,
		kind: "burn",
		usd: row.usd || tradeUsd(row.amount, px) || 0
	}));
}
async function fetchCexLargeBuys() {
	const cutoff = Date.now() - 864e5;
	const out = [];
	const push = (id, amount, isBuy, source, time, price) => {
		const n = Number(amount);
		if (!n || n < 1e8) return;
		const msRaw = Number(time);
		const ms = msRaw > 0x38d7ea4c68000 ? msRaw / 1e6 : msRaw < 0xe8d4a51000 ? msRaw * 1e3 : msRaw;
		if (Number.isFinite(ms) && ms < cutoff) return;
		const px = Number(price);
		const priceOk = saneElonUsd(px) ? px : void 0;
		out.push({
			id,
			amount: Math.round(n),
			kind: isBuy ? "buy" : "sell",
			source,
			hash: source + " #" + String(id).replace(/.*-/, "").slice(-8),
			time: toIso(Number.isFinite(ms) ? ms : Date.now()),
			price: priceOk,
			usd: tradeUsd(n, priceOk)
		});
	};
	await Promise.allSettled([(async () => {
		const list = await getJson("https://api.mexc.com/api/v3/trades?symbol=ELONUSDT&limit=100");
		if (!Array.isArray(list)) return;
		for (const t of list) push("mexc-" + (t.id ?? t.time ?? t.qty), t.qty, !t.isBuyerMaker, "MEXC", t.time, t.price);
	})(), (async () => {
		const data = await getJson("https://api.kucoin.com/api/v1/market/histories?symbol=ELON-USDT");
		for (const t of data.data || []) {
			const ms = Number(t.time) > 0x38d7ea4c68000 ? Number(t.time) / 1e6 : Number(t.time);
			push("kucoin-" + t.tradeId, t.size, (t.side || "").toLowerCase() !== "sell", "KuCoin", ms, t.price);
		}
	})(), (async () => {
		const data = await getJson("https://api.huobi.pro/market/history/trade?symbol=elonusdt&size=100");
		for (const batch of data.data || []) for (const t of batch.data || []) {
			const hid = t["trade-id"] ?? t.id;
			if (hid == null) continue;
			push("htx-" + hid, t.amount, t.direction !== "sell", "HTX", t.ts, t.price);
		}
	})()]);
	return out;
}
var TOP_PRINTS_FILE = "/tmp/dogelon-top-prints.json";
var TOP_BUYS_FILE = "/tmp/dogelon-top-buys.json";
var TOP_BUYS_DAY_MS = 864e5;
function loadTopPrintFile() {
	const parse = (file) => {
		try {
			const raw = JSON.parse(readFileSync(file, "utf8"));
			return Array.isArray(raw) ? raw : [];
		} catch {
			return [];
		}
	};
	const mixed = parse(TOP_PRINTS_FILE);
	if (mixed.length) return mixed;
	return parse(TOP_BUYS_FILE).map((r) => ({
		...r,
		kind: r.kind === "sell" ? "sell" : "buy"
	}));
}
function saveTopPrintFile(rows) {
	try {
		mkdirSync(dirname(TOP_PRINTS_FILE), { recursive: true });
		writeFileSync(TOP_PRINTS_FILE, JSON.stringify(rows));
	} catch (err) {
		console.warn("[top-prints] file write failed", err);
	}
}
async function loadTopPrintLedger() {
	const fileRows = loadTopPrintFile();
	try {
		return [...(await (await getSql())`
      select id, kind, amount, usd, source, trade_time, hash, link
      from top_prints
      where trade_time > now() - interval '24 hours'
    `).map((r) => ({
			id: r.id,
			kind: r.kind === "sell" ? "sell" : "buy",
			amount: Number(r.amount) || 0,
			usd: Number(r.usd) || 0,
			source: r.source || "DEX",
			time: new Date(r.trade_time).toISOString(),
			hash: r.hash || void 0,
			link: r.link || void 0
		})), ...fileRows];
	} catch (err) {
		console.warn("[top-prints] read failed", err);
		return fileRows;
	}
}
var lastTopSave = "";
async function saveTopPrintLedger(rows, dropIds = []) {
	saveTopPrintFile(rows);
	const sig = rows.map((r) => `${r.id}:${Math.round(r.amount)}:${Math.round(r.usd || 0)}`).join("|");
	if (sig === lastTopSave) return;
	lastTopSave = sig;
	try {
		const sql = await getSql();
		for (const r of rows) {
			const ms = Date.parse(r.time);
			if (!r.id || !Number.isFinite(ms)) continue;
			const iso = new Date(ms).toISOString();
			await sql`
        insert into top_prints (id, kind, amount, usd, source, trade_time, hash, link)
        values (
          ${r.id},
          ${r.kind === "sell" ? "sell" : "buy"},
          ${r.amount},
          ${r.usd || 0},
          ${r.source || ""},
          ${iso},
          ${r.hash || null},
          ${r.link || null}
        )
        on conflict (id) do update set
          amount = greatest(top_prints.amount, excluded.amount),
          usd = greatest(coalesce(top_prints.usd, 0), coalesce(excluded.usd, 0)),
          source = coalesce(nullif(excluded.source, ''), top_prints.source),
          hash = coalesce(excluded.hash, top_prints.hash),
          link = coalesce(excluded.link, top_prints.link)
      `;
		}
		await sql`delete from top_prints where trade_time < now() - interval '24 hours'`;
		for (const id of dropIds) {
			if (id) await sql`delete from top_prints where id = ${id}`;
		}
	} catch (err) {
		lastTopSave = "";
		console.warn("[top-prints] write failed", err);
	}
}
function chainHashOf(row) {
	return canonTx(row);
}
function shortTail(row) {
	const m = `${row.hash || ""} ${row.id || ""}`.match(/0x([a-fA-F0-9]{6,10})[.…\u2026]+([a-fA-F0-9]{4})/i);
	if (!m) return null;
	return {
		head: m[1].toLowerCase(),
		tail: m[2].toLowerCase()
	};
}
function sameTopPrint(a, b) {
	if ((a.kind === "sell" ? "sell" : "buy") !== (b.kind === "sell" ? "sell" : "buy")) return false;
	const ha = chainHashOf(a);
	const hb = chainHashOf(b);
	if (ha && hb) return ha === hb;
	const full = ha || hb;
	if (full) {
		const other = ha ? b : a;
		if (String(other.id || other.link || "").toLowerCase().includes(full)) return true;
		const s = shortTail(other);
		if (s && full.startsWith("0x" + s.head.slice(0, 8)) && full.endsWith(s.tail)) return true;
		return false;
	}
	if ((a.source || "").toLowerCase() !== (b.source || "").toLowerCase()) return false;
	if (Math.round(a.amount) !== Math.round(b.amount)) return false;
	const dt = Math.abs(Date.parse(a.time) - Date.parse(b.time));
	return Number.isFinite(dt) && dt <= 8e3;
}
function chainOfPrint(row) {
	const link = String(row.link || "");
	if (link.includes("polygonscan.com")) return CHAINS.find((c) => c.id === "POL") || null;
	if (link.includes("bscscan.com")) return CHAINS.find((c) => c.id === "BSC") || null;
	if (link.includes("basescan.org")) return CHAINS.find((c) => c.id === "BASE") || null;
	if (link.includes("cronoscan.com")) return CHAINS.find((c) => c.id === "CRO") || null;
	if (link.includes("etherscan.io")) return CHAINS[0];
	return null;
}
async function settlePrint(row) {
	if (/mexc|kucoin|htx|huobi|gate|digifinex|coinex|bitmart|lbank|poloniex/i.test(String(row.source || ""))) return row;
	const hash = canonTx(row);
	const chain = chainOfPrint(row);
	if (!hash || !chain) return row;
	const info = await readSwap(chain, hash);
	if (!info) return row;
	if (!info.swap) return null;
	if (!info.liquidity) return row;
	if (!info.parsed || !(info.amount >= 1e6)) return null;
	if (info.amount >= row.amount * 0.98) return row;
	const amount = Math.round(info.amount);
	const px = row.amount > 0 && row.usd > 0 ? row.usd / row.amount : void 0;
	return {
		...row,
		amount,
		kind: info.kind,
		usd: tradeUsd(amount, px) || 0
	};
}
async function mergeTopPrints(incoming, spotPrice) {
	const cutoff = Date.now() - TOP_BUYS_DAY_MS;
	const rows = [];
	const dropped = /* @__PURE__ */ new Set();
	const put = (row) => {
		const ms = Date.parse(row.time);
		if (Number.isFinite(ms) && ms < cutoff) return;
		if (!(row.amount > 0) || row.amount >= 1e15) return;
		const kind = row.kind === "sell" ? "sell" : "buy";
		const hash = chainHashOf(row);
		const usd = sanePrintUsd(row.amount, row.usd, spotPrice);
		const next = {
			...row,
			kind,
			usd,
			id: hash || row.id
		};
		const hit = rows.findIndex((r) => sameTopPrint(r, next));
		if (hit < 0) {
			rows.push(next);
			return;
		}
		const prev = rows[hit];
		const winner = next.amount > prev.amount ? next : prev;
		const other = winner === next ? prev : next;
		const keptId = chainHashOf(winner) || chainHashOf(other) || winner.id;
		if (prev.id && prev.id !== keptId) dropped.add(prev.id);
		if (next.id && next.id !== keptId) dropped.add(next.id);
		rows[hit] = {
			...winner,
			usd: sanePrintUsd(winner.amount, Math.max(winner.usd || 0, other.usd || 0), spotPrice),
			link: winner.link || other.link,
			hash: winner.hash && winner.hash.length >= (other.hash || "").length ? winner.hash : other.hash || winner.hash,
			id: keptId,
			time: winner.time || other.time
		};
	};
	const saved = await loadTopPrintLedger();
	const onchain = [];
	for (const row of saved) {
		if (canonTx(row) && chainOfPrint(row)) onchain.push(row);
		else put(row);
	}
	onchain.sort((a, b) => (b.usd || 0) - (a.usd || 0) || b.amount - a.amount);
	for (const row of onchain.slice(24)) put(row);
	for (const row of onchain.slice(0, 24)) {
		const fixed = await settlePrint(row);
		if (!fixed) {
			if (row.id) dropped.add(row.id);
			continue;
		}
		put(fixed);
	}
	for (const t of incoming) {
		const kind = t.kind === "sell" ? "sell" : t.kind === "buy" ? "buy" : null;
		if (!kind) continue;
		const px = t.price && saneElonUsd(t.price) ? t.price : spotPrice;
		const usd = t.usd || tradeUsd(t.amount, px);
		const canon = canonTx(t);
		put({
			id: canon || String(t.id),
			kind,
			amount: Math.round(t.amount),
			usd,
			source: t.source,
			time: t.time,
			hash: t.hash,
			link: t.link || (canon ? txUrl(1, canon) : void 0)
		});
	}
	const byUsd = (kind) => rows.filter((r) => r.kind === kind).sort((a, b) => (b.usd || 0) - (a.usd || 0) || b.amount - a.amount);
	const buys = byUsd("buy").slice(0, 5);
	const sells = byUsd("sell").slice(0, 5);
	const keep = (kind) => {
		const byAmt = [...rows.filter((r) => r.kind === kind)].sort((a, b) => b.amount - a.amount);
		const picked = [...byUsd(kind).slice(0, 40), ...byAmt.slice(0, 20)];
		const seen = /* @__PURE__ */ new Set();
		return picked.filter((r) => {
			const k = r.id || `${r.kind}|${r.amount}|${r.time}`;
			if (seen.has(k)) return false;
			seen.add(k);
			return true;
		});
	};
	await saveTopPrintLedger([...keep("buy"), ...keep("sell")], [...dropped]);
	return {
		buys,
		sells
	};
}
async function fetchDexEtherscanChain(chain) {
	const key = etherscanKey();
	if (!key || !chain.etherscan || chain.chainid == null) return [];
	if (![1, 137, 56, 8453].includes(chain.chainid)) return [];
	const data = await getJson(`https://api.etherscan.io/v2/api?chainid=${chain.chainid}&module=account&action=tokentx&contractaddress=${chain.token}&page=1&offset=40&sort=desc&apikey=${key}`, 9e3);
	if (data.status !== "1" || !Array.isArray(data.result)) return [];
	const seen = /* @__PURE__ */ new Map();
	for (const tx of data.result) {
		const hash = tx.hash || "";
		const amount = Number(BigInt(tx.value || "0")) / 0xde0b6b3a7640000;
		if (amount < 1e6 || amount >= 1e15 || !hash) continue;
		const from = (tx.from || "").toLowerCase();
		const to = (tx.to || "").toLowerCase();
		const trade = await poolTrade(chain, from, to, hash, amount);
		if (!trade) continue;
		const id = `${chain.label.toLowerCase()}-${hash}`;
		const prev = seen.get(id + trade.kind);
		if (prev && prev.amount >= trade.amount) continue;
		const uni = POOL_SET.has(from) || POOL_SET.has(to);
		seen.set(id + trade.kind, {
			id,
			amount: Math.round(trade.amount),
			kind: trade.kind,
			source: chain.id === "ETH" && uni ? "Uniswap v2" : chain.label,
			hash: shortHash(hash),
			time: toIso(Number(tx.timeStamp) * 1e3),
			from,
			to,
			tx: hash,
			link: txUrl(chain.chainid, hash)
		});
	}
	return [...seen.values()].sort((a, b) => Date.parse(b.time) - Date.parse(a.time)).slice(0, 8);
}
var geckoByChain = {};
var GECKO_FILE = "/tmp/dogelon-gecko-dex.json";
function loadGeckoSticky() {
	if (Object.keys(geckoByChain).length) return;
	try {
		const raw = JSON.parse(readFileSync(GECKO_FILE, "utf8"));
		for (const [k, v] of Object.entries(raw || {})) if (v?.rows?.length) geckoByChain[k] = v;
	} catch {}
}
function saveGeckoSticky() {
	try {
		writeFileSync(GECKO_FILE, JSON.stringify(geckoByChain));
	} catch {}
}
async function fetchDexGecko() {
	loadGeckoSticky();
	const due = CHAINS.filter((c) => c.geckoNet && (!geckoByChain[c.id] || Date.now() - geckoByChain[c.id].at >= 45e3));
	if (due.length) {
		await Promise.all(due.map(async (chain) => {
			const prev = geckoByChain[chain.id];
			try {
				const rows = await fetchDexGeckoChain(chain);
				geckoByChain[chain.id] = {
					at: Date.now(),
					rows: rows.length ? rows : prev?.rows || []
				};
			} catch {
				geckoByChain[chain.id] = {
					at: Date.now(),
					rows: prev?.rows || []
				};
			}
		}));
		saveGeckoSticky();
	}
	return CHAINS.flatMap((c) => geckoByChain[c.id]?.rows || []);
}
let birdCache = null;
function birdeyeTrade(item, token) {
	const want = String(token || "").toLowerCase();
	const from = item?.from;
	const to = item?.to;
	const fromElon = String(from?.address || "").toLowerCase() === want;
	const toElon = String(to?.address || "").toLowerCase() === want;
	const leg = fromElon ? from : toElon ? to : null;
	if (!leg) return null;
	const amount = Number(leg.ui_amount || 0);
	if (!(amount > 0)) return null;
	const change = Number(leg.ui_change_amount);
	const kind = fromElon && !toElon ? "sell" : toElon && !fromElon ? "buy" : change < 0 ? "sell" : "buy";
	return { kind, amount, price: Number(leg.price || 0) };
}
async function fetchBirdeye() {
	if (birdCache && Date.now() - birdCache.at < 45e3) return birdCache.rows;
	const key = serverBirdeyeKey();
	const chain = CHAINS.find((c) => c.id === "SOL");
	if (!key || !chain) {
		birdCache = {
			at: Date.now(),
			rows: birdCache?.rows || []
		};
		return birdCache.rows;
	}
	try {
		const url = `https://public-api.birdeye.so/defi/v3/token/txs?address=${chain.token}&tx_type=swap&sort_by=block_unix_time&sort_type=desc&offset=0&limit=20`;
		const res = await fetch(url, {
			headers: {
				Accept: "application/json",
				"X-API-KEY": key,
				"x-chain": "solana",
				"User-Agent": "DogelonMissionControl/1.0"
			},
			signal: AbortSignal.timeout(7e3)
		});
		if (!res.ok) throw new Error(String(res.status));
		const data = await res.json();
		const bySig = new Map();
		for (const item of data?.data?.items || []) {
			const trade = birdeyeTrade(item, chain.token);
			if (!trade) continue;
			const hash = String(item.tx_hash || "");
			if (!hash) continue;
			const slot = bySig.get(hash) || { buy: 0, sell: 0, price: 0, time: item.block_unix_time };
			if (trade.kind === "buy") slot.buy += trade.amount;
			else slot.sell += trade.amount;
			if (saneElonUsd(trade.price)) slot.price = trade.price;
			slot.time = item.block_unix_time;
			bySig.set(hash, slot);
		}
		const out = [];
		for (const [hash, slot] of bySig) {
			const net = slot.buy - slot.sell;
			const amount = Math.abs(net);
			if (amount < 1e4) continue;
			const kind = net > 0 ? "buy" : "sell";
			const px = slot.price;
			const usd = tradeUsd(amount, px);
			out.push({
				id: `birdeye-${hash}`,
				amount: Math.round(amount),
				kind,
				source: "Birdeye",
				hash: shortHash(hash),
				time: toIso(slot.time),
				price: saneElonUsd(px) ? px : void 0,
				usd,
				tx: hash,
				link: chain.explorerTx + hash
			});
			if (out.length >= 12) break;
		}
		birdCache = {
			at: Date.now(),
			rows: out.length ? out : birdCache?.rows || []
		};
	} catch {
		birdCache = {
			at: Date.now(),
			rows: birdCache?.rows || []
		};
	}
	return birdCache.rows;
}
let birdOverview = null;
async function fetchBirdeyeOverview() {
	if (birdOverview && Date.now() - birdOverview.at < 6e4) return birdOverview.row;
	const key = serverBirdeyeKey();
	const chain = CHAINS.find((c) => c.id === "SOL");
	if (!key || !chain) return null;
	try {
		const res = await fetch(`https://public-api.birdeye.so/defi/token_overview?address=${chain.token}`, {
			headers: {
				Accept: "application/json",
				"X-API-KEY": key,
				"x-chain": "solana",
				"User-Agent": "DogelonMissionControl/1.0"
			},
			signal: AbortSignal.timeout(7e3)
		});
		if (!res.ok) throw new Error(String(res.status));
		const data = await res.json();
		const d = data?.data || {};
		const vol = Number(d.v24hUSD || 0);
		const buys = Number(d.buy24h || 0);
		const sells = Number(d.sell24h || 0);
		const row = vol > 0 || buys > 0 || sells > 0 ? { vol, buys, sells } : null;
		birdOverview = { at: Date.now(), row };
		return row;
	} catch {
		birdOverview = { at: Date.now(), row: birdOverview?.row || null };
		return birdOverview.row;
	}
}
async function fetchDexEtherscan() {
	return (await Promise.all(CHAINS.filter((c) => c.etherscan).map((c) => fetchDexEtherscanChain(c).catch(() => [])))).flat();
}
async function fetchDexEthplorer() {
	const data = await getJson(`https://api.ethplorer.io/getTokenHistory/${ELON}?apiKey=freekey&type=transfer&limit=40`, 7e3);
	const out = [];
	for (const op of data.operations || []) {
		const hash = String(op.transactionHash || "");
		const amount = Number(op.value || 0) / 0xde0b6b3a7640000;
		if (amount < 1e6) continue;
		const from = String(op.from || "").toLowerCase();
		const to = String(op.to || "").toLowerCase();
		const trade = await poolTrade(CHAINS[0], from, to, hash, amount);
		if (!trade) continue;
		out.push({
			id: `dex-eth-${hash}`,
			amount: Math.round(trade.amount),
			kind: trade.kind,
			source: "DEX-ETH",
			hash: shortHash(hash),
			time: toIso(Number(op.timestamp) * 1e3),
			from,
			to,
			tx: hash,
			link: txUrl(1, hash)
		});
		if (out.length >= 8) break;
	}
	return out;
}
var UNI_V2_SWAP = "0xd78ad95fa46c994b6551d0da85fc275fe613ce37657fb8d5e3d130840159d822";
var UNI_V3_SWAP = "0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67";
var SWAP_TOPICS = new Set([
	UNI_V2_SWAP,
	UNI_V3_SWAP,
	"0x40e9cecb9f5f1f1c5b9c97dec2917b7ee92e57ba5563708daca94dd84ad7112f",
	"0x19b47279256b2a23a1665c810c8d55a1758940ee09377d4f8d26497a3577dc83"
]);
var LIQUIDITY_TOPICS = new Set([
	"0x4c209b5fc8ad50758f13e2e1088ba56a560dff690a1c6fef26394f4c03821c4f",
	"0xdccd412f0b1252819cb1fd330b93224ca42612892bb3f4f789976e6d81936496",
	"0x7a53080ba414158be7ec69b987b5fb7d07dee101fe85488f0853ae16239d0bde",
	"0x0c396cd989a39f4459b5fa1aed6a9a8dcdbc45908acfd67e028cd568da98982c"
]);
async function txLogs(chain, hash) {
	const apiKey = etherscanKey();
	if (chain?.chainid != null && apiKey) {
		const data = await getJson(`https://api.etherscan.io/v2/api?chainid=${chain.chainid}&module=proxy&action=eth_getTransactionReceipt&txhash=${hash}&apikey=${apiKey}`, 8e3);
		if (Array.isArray(data?.result?.logs)) return data.result.logs;
	}
	const rpcUrl = chain?.txRpc || chain?.rpc;
	if (rpcUrl) {
		const rec = await rpcCall(rpcUrl, "eth_getTransactionReceipt", [hash]);
		if (Array.isArray(rec?.logs)) return rec.logs;
	}
	return null;
}
/** Pool transfers are buys and sells only when the tx actually swaps. A zap keeps the swap size, not the deposit. */
const swapRead = new Map();
const POOL_ELON0 = new Map([
	["0x7b73644935b8e68019ac6356c40661e1bc315860", true],
	["0x540c57a187e8405df4522b3786b774cecbf2fb5f", true],
	["0xa7b3bcc6c88da2856867d29f11c67c3a85634882", true],
	["0x543842cbfef3b3f5614b2153c28936967218a0e6", true],
	["0x381fe4eb128db1621647ca00965da3f9e09f4fac", true],
	["0xa7c1e8b098a2fab23d268b8766ec78b43ed3e496", true],
	["0x64ad3aaab71a311992607f400fe35cf2b4deafb8", false],
	["0x7ce77c761f1486ca926382c92fc438500f29344d", false]
]);
function elonFromSwap(topic, data, addr) {
	const elon0 = POOL_ELON0.get(String(addr || "").toLowerCase());
	if (elon0 == null) return null;
	if (topic === UNI_V2_SWAP) {
		return {
			in: Number(wordU256(data, elon0 ? 0 : 1)) / 0xde0b6b3a7640000,
			out: Number(wordU256(data, elon0 ? 2 : 3)) / 0xde0b6b3a7640000
		};
	}
	if (topic === UNI_V3_SWAP || topic === "0x19b47279256b2a23a1665c810c8d55a1758940ee09377d4f8d26497a3577dc83") {
		const amt0 = Number(wordI256(data, 0)) / 0xde0b6b3a7640000;
		const amt1 = Number(wordI256(data, 1)) / 0xde0b6b3a7640000;
		const delta = elon0 ? amt0 : amt1;
		return delta < 0 ? { in: 0, out: -delta } : { in: delta, out: 0 };
	}
	return null;
}
function summarizeSwap(logs) {
	let liquidity = false;
	let swap = false;
	let parsed = false;
	let elonIn = 0;
	let elonOut = 0;
	for (const log of logs || []) {
		const topic = String(log.topics?.[0] || "").toLowerCase();
		if (LIQUIDITY_TOPICS.has(topic)) liquidity = true;
		if (!SWAP_TOPICS.has(topic)) continue;
		swap = true;
		const leg = elonFromSwap(topic, log.data || "0x", log.address);
		if (!leg) continue;
		parsed = true;
		elonIn += leg.in;
		elonOut += leg.out;
	}
	const amount = Math.max(elonIn, elonOut);
	return {
		swap,
		liquidity,
		parsed,
		amount,
		kind: elonOut >= elonIn ? "buy" : "sell"
	};
}
async function readSwap(chain, hash) {
	const key = `${chain?.id || ""}:${String(hash || "").toLowerCase()}`;
	if (!/^0x[0-9a-f]{64}$/.test(String(hash || ""))) return null;
	if (swapRead.has(key)) return swapRead.get(key);
	let logs = null;
	try {
		logs = await txLogs(chain, hash);
	} catch {
		logs = null;
	}
	if (!logs) return null;
	const summary = summarizeSwap(logs);
	swapRead.set(key, summary);
	if (swapRead.size > 400) swapRead.delete(swapRead.keys().next().value);
	return summary;
}
async function poolTrade(chain, from, to, hash, transferAmount) {
	const fromDex = POOL_SET.has(from) || ROUTERS.has(from);
	const toDex = POOL_SET.has(to) || ROUTERS.has(to);
	const guess = fromDex ? "buy" : toDex ? "sell" : null;
	if (!guess) return null;
	const info = await readSwap(chain, hash);
	if (!info?.swap) return null;
	if (info.liquidity) {
		if (!info.parsed || !(info.amount >= 1e6)) return null;
		return { kind: info.kind, amount: info.amount };
	}
	return { kind: guess, amount: transferAmount };
}
var UNI_V3_POOLS = [
	{
		addr: "0xA7B3BCC6c88Da2856867d29F11c67C3A85634882",
		elonIs0: true
	},
	{
		addr: "0x543842CBfef3B3F5614B2153c28936967218A0E6",
		elonIs0: true
	},
	{
		addr: "0x381fE4Eb128db1621647cA00965da3F9e09F4fAc",
		elonIs0: true
	}
];
const ETH_RPC = "https://ethereum-rpc.publicnode.com";
const logBlockMs = /* @__PURE__ */ new Map();
async function logTime(log) {
	if (log?.timeStamp) {
		const n = parseInt(String(log.timeStamp), 16);
		if (n > 1e9) return n * 1e3;
	}
	const block = log?.blockNumber;
	if (!block) return Date.now();
	if (logBlockMs.has(block)) return logBlockMs.get(block);
	try {
		const b = await rpcCall(ETH_RPC, "eth_getBlockByNumber", [block, false]);
		const ms = parseInt(String(b?.timestamp || "0"), 16) * 1e3;
		if (ms > 0) {
			logBlockMs.set(block, ms);
			return ms;
		}
	} catch {}
	return Date.now();
}
async function ethTopicLogs(address, topic) {
	const key = etherscanKey();
	if (key) try {
		const latest = await latestEthBlock(key);
		const fromBlock = latest ? Math.max(0, latest - 1500) : 0;
		const data = await getJson(`https://api.etherscan.io/v2/api?chainid=1&module=logs&action=getLogs&fromBlock=${fromBlock}&toBlock=latest&address=${address}&topic0=${topic}&apikey=${key}`, 9e3);
		if (Array.isArray(data.result) && data.result.length) return data.result;
	} catch {}
	try {
		const hex = await rpcCall(ETH_RPC, "eth_blockNumber", []);
		const latest = parseInt(String(hex), 16);
		if (!latest) return [];
		const logs = await rpcCall(ETH_RPC, "eth_getLogs", [{
			address,
			fromBlock: "0x" + Math.max(0, latest - 1500).toString(16),
			toBlock: "latest",
			topics: [topic]
		}]);
		return Array.isArray(logs) ? logs : [];
	} catch {
		return [];
	}
}
async function fetchUniswapV3Swaps() {
	const out = [];
	const seen = /* @__PURE__ */ new Set();
	for (const pool of UNI_V3_POOLS) try {
		const logs = await ethTopicLogs(pool.addr, UNI_V3_SWAP);
		for (const log of logs.slice(-16).reverse()) {
			const hash = log.transactionHash || "";
			if (!hash || seen.has(hash)) continue;
			const amt0 = wordI256(log.data || "", 0);
			const amt1 = wordI256(log.data || "", 1);
			const elonDelta = pool.elonIs0 ? amt0 : amt1;
			const raw = elonDelta < 0n ? -elonDelta : elonDelta;
			const amount = Number(raw) / 0xde0b6b3a7640000;
			if (!(amount >= 1e6)) continue;
			seen.add(hash);
			out.push({
				id: `uniswap-v3-${hash}`,
				amount: Math.round(amount),
				kind: elonDelta < 0n ? "buy" : "sell",
				source: "Uniswap v3",
				hash: shortHash(hash),
				time: toIso(await logTime(log)),
				tx: hash,
				link: txUrl(1, hash)
			});
		}
	} catch {}
	return out;
}
async function fetchUniswapV4Swaps() {
	return [];
}
async function fetchUniswapV2Swaps() {
	const out = [];
	const seen = /* @__PURE__ */ new Set();
	for (const pool of CHAINS[0].pools.slice(0, 2)) {
		try {
			const logs = await ethTopicLogs(pool, UNI_V2_SWAP);
			for (const log of logs.slice(-20).reverse()) {
				const hash = log.transactionHash || log.hash || "";
				if (!hash || seen.has(hash)) continue;
				const a0in = wordU256(log.data || "", 0);
				const a0out = wordU256(log.data || "", 2);
				const elonIn = Number(a0in) / 0xde0b6b3a7640000;
				const elonOut = Number(a0out) / 0xde0b6b3a7640000;
				const amount = elonOut >= elonIn ? elonOut : elonIn;
				if (!(amount >= 1e6)) continue;
				seen.add(hash);
				out.push({
					id: `uniswap-${hash}`,
					amount: Math.round(amount),
					kind: elonOut >= elonIn ? "buy" : "sell",
					source: "Uniswap v2",
					hash: shortHash(hash),
					time: toIso(await logTime(log)),
					tx: hash,
					link: txUrl(1, hash)
				});
				if (out.length >= 16) break;
			}
		} catch {}
		if (out.length >= 16) break;
	}
	return out;
}
var SIDE_V2_POOLS = [
	{
		chainid: 56,
		addr: "0xa7c1e8b098a2fab23d268b8766ec78b43ed3e496",
		source: "DEX-BSC",
		elonIs0: true,
		rpc: "https://bsc-dataseed.binance.org"
	},
	{
		chainid: 8453,
		addr: "0x64ad3aaab71a311992607f400fe35cf2b4deafb8",
		source: "DEX-BASE",
		elonIs0: false,
		rpc: "https://mainnet.base.org"
	},
	{
		chainid: 137,
		addr: "0x7ce77c761f1486ca926382c92fc438500f29344d",
		source: "DEX-POL",
		elonIs0: false,
		rpc: "https://polygon-bor-rpc.publicnode.com"
	}
];
async function poolSwapLogs(pool) {
	const key = etherscanKey();
	if (key) try {
		const latest = await latestBlock(pool.chainid, key);
		const fromBlock = latest ? Math.max(0, latest - 400) : 0;
		const data = await getJson(`https://api.etherscan.io/v2/api?chainid=${pool.chainid}&module=logs&action=getLogs&fromBlock=${fromBlock}&toBlock=latest&address=${pool.addr}&topic0=${UNI_V2_SWAP}&apikey=${key}`, 9e3);
		if (Array.isArray(data.result)) return data.result;
	} catch {}
	if (!pool.rpc) return [];
	try {
		const hex = await rpcCall(pool.rpc, "eth_blockNumber", []);
		const latest = parseInt(String(hex), 16);
		if (!latest) return [];
		const logs = await rpcCall(pool.rpc, "eth_getLogs", [{
			address: pool.addr,
			fromBlock: "0x" + Math.max(0, latest - 400).toString(16),
			toBlock: "latest",
			topics: [UNI_V2_SWAP]
		}]);
		return Array.isArray(logs) ? logs : [];
	} catch {
		return [];
	}
}
async function fetchSideV2Swaps() {
	const out = [];
	const seen = /* @__PURE__ */ new Set();
	for (const pool of SIDE_V2_POOLS) {
		try {
			const logs = await poolSwapLogs(pool);
			for (const log of logs.slice(-16).reverse()) {
				const hash = log.transactionHash || log.hash || "";
				if (!hash || seen.has(hash)) continue;
				const elonIn = Number(wordU256(log.data || "", pool.elonIs0 ? 0 : 1)) / 0xde0b6b3a7640000;
				const elonOut = Number(wordU256(log.data || "", pool.elonIs0 ? 2 : 3)) / 0xde0b6b3a7640000;
				const amount = elonOut >= elonIn ? elonOut : elonIn;
				if (!(amount >= 1e6)) continue;
				const ts = log.timeStamp ? parseInt(String(log.timeStamp), 16) * 1e3 : Date.now();
				seen.add(hash);
				out.push({
					id: `${pool.source.toLowerCase()}-${hash}`,
					amount: Math.round(amount),
					kind: elonOut >= elonIn ? "buy" : "sell",
					source: pool.source,
					hash: shortHash(hash),
					time: toIso(ts),
					tx: hash,
					link: txUrl(pool.chainid, hash)
				});
			}
		} catch {}
	}
	return out;
}
function canonTx(t) {
	const m = `${t.tx || ""} ${t.link || ""} ${t.id || ""} ${t.hash || ""}`.match(/0x[a-fA-F0-9]{64}/);
	return m ? m[0].toLowerCase() : "";
}
async function fetchDex() {
	blockMemo.clear();
	const [uniV2, uniV3, uniV4, side, a, b, c, bird] = await Promise.all([
		fetchUniswapV2Swaps().catch(() => []),
		fetchUniswapV3Swaps().catch(() => []),
		fetchUniswapV4Swaps().catch(() => []),
		fetchSideV2Swaps().catch(() => []),
		fetchDexEtherscan().catch(() => []),
		fetchDexGecko().catch(() => []),
		fetchDexEthplorer().catch(() => []),
		fetchBirdeye().catch(() => [])
	]);
	const seen = /* @__PURE__ */ new Set();
	const out = [];
	for (const t of [
		...uniV2,
		...uniV3,
		...uniV4,
		...side,
		...a,
		...b,
		...c,
		...bird
	]) {
		const k = canonTx(t) || String(t.tx || t.id || "").toLowerCase();
		if (!k || seen.has(k)) {
			if (t.source === "Birdeye" && t.tx) {
				const prev = out.find((row) => String(row.tx || "").toLowerCase() === String(t.tx).toLowerCase());
				if (prev) prev.source = "Birdeye";
			}
			continue;
		}
		seen.add(k);
		if (t.tx) seen.add(String(t.tx).toLowerCase());
		if (t.id) seen.add(String(t.id).toLowerCase());
		out.push(t);
	}
	return out;
}
let cexBook = null;
let cexBookP = null;
async function cexBooks() {
	if (cexBook && Date.now() - cexBook.at < 8e3) return cexBook;
	if (!cexBookP) {
		cexBookP = collectCexBooks().then((book) => {
			cexBook = book;
			return book;
		}).finally(() => {
			cexBookP = null;
		});
	}
	return cexBookP;
}
const TALLY_FILE = "/tmp/dogelon-venue-tally.json";
let tally = null, tallySaved = 0;
function venueTally() {
	if (tally) return tally;
	tally = new VenueTally();
	try { tally.load(JSON.parse(readFileSync(TALLY_FILE, "utf8"))); } catch {}
	return tally;
}
function saveTally() {
	if (Date.now() - tallySaved < 6e4) return;
	tallySaved = Date.now();
	try { writeFileSync(TALLY_FILE, JSON.stringify(venueTally())); } catch {}
}
async function collectCexBooks() {
	const seen = venueTally();
	let countOnly = false;
	const trades = [];
	const last = { ...cexBook?.last || {} };
	const push = (id, amount, kind, source, time, price) => {
		const n = Number(amount);
		if (n > 0) seen.add(source, id, kind, Date.parse(toIso(Number(time) || Date.now())));
		if (countOnly || !n || n < 1e6) return;
		const px = Number(price);
		const priceOk = saneElonUsd(px) ? px : void 0;
		trades.push({
			id,
			amount: Math.round(n),
			kind,
			source,
			hash: source + " #" + String(id).replace(/.*-/, "").slice(-8),
			time: toIso(Number(time) || Date.now()),
			price: priceOk,
			usd: tradeUsd(n, priceOk)
		});
	};
	const take = (source, rows, timeOf, limit, onRow) => {
		const ranked = keepNewest(rows, timeOf, 500);
		if (!ranked.length) return;
		last[source] = ranked[0].ms;
		ranked.forEach((item, i) => { countOnly = i >= limit; onRow(item.row, item.ms); });
		countOnly = false;
	};
	await Promise.allSettled([
		(async () => {
			const list = await getJson("https://api.mexc.com/api/v3/trades?symbol=ELONUSDT&limit=200");
			if (!Array.isArray(list)) return;
			take("MEXC", list, (t) => t.time, 8, (t) => push("mexc-" + (t.id ?? `${t.time}-${t.price}-${t.qty}`), t.qty, t.isBuyerMaker ? "sell" : "buy", "MEXC", t.time, t.price));
		})(),
		(async () => {
			const data = await getJson("https://api.kucoin.com/api/v1/market/histories?symbol=ELON-USDT");
			take("KuCoin", data?.data || [], (t) => t.time, 8, (t, ms) => push("kucoin-" + t.tradeId, t.size, (t.side || "").toLowerCase() === "sell" ? "sell" : "buy", "KuCoin", ms, t.price));
		})(),
		(async () => {
			const list = await getJson("https://api.gateio.ws/api/v4/spot/trades?currency_pair=DOGELONMARS_USDT&limit=200");
			if (!Array.isArray(list)) return;
			take("Gate", list, (t) => t.create_time_ms, 8, (t) => push("gate-" + t.id, t.amount, t.side === "sell" ? "sell" : "buy", "Gate", Number(t.create_time_ms), t.price));
		})(),
		(async () => {
			const data = await getJson("https://api.lbkex.com/v2/supplement/trades.do?symbol=elon_usdt&size=100");
			take("LBank", data?.data || [], (t) => t.date_ms || t.time, 8, (t) => {
				const amt = t.amount ?? t.qty;
				const typ = String(t.type || "").toLowerCase();
				const side = typ === "buy" || typ === "sell" ? typ : t.isBuyerMaker ? "sell" : "buy";
				push("lbank-" + (t.tid || t.id), amt, side, "LBank", t.date_ms || t.time, t.price);
			});
		})(),
		(async () => {
			const data = await getJson("https://api.coinex.com/v2/spot/deals?market=ELONUSDT&limit=100");
			take("CoinEx", data?.data || [], (t) => t.created_at, 8, (t) => push("coinex-" + t.deal_id, t.amount, (t.side || "").toLowerCase() === "sell" ? "sell" : "buy", "CoinEx", t.created_at, t.price));
		})(),
		(async () => {
			const data = await getJson("https://api.crypto.com/exchange/v1/public/get-trades?instrument_name=ELON_USD");
			take("CRO", data?.result?.data || [], (t) => t.t, 8, (t) => push("cro-" + t.d, t.q, (t.s || "").toLowerCase() === "sell" ? "sell" : "buy", "CRO", t.t, t.p));
		})(),
		(async () => {
			const data = await getJson("https://api.huobi.pro/market/history/trade?symbol=elonusdt&size=200");
			const flat = [];
			for (const batch of data?.data || []) for (const t of batch.data || []) flat.push(t);
			take("HTX", flat, (t) => t.ts, 8, (t) => {
				const hid = t["trade-id"] ?? t.id;
				if (hid == null) return;
				push("htx-" + hid, t.amount, t.direction === "sell" ? "sell" : "buy", "HTX", t.ts, t.price);
			});
		})(),
		(async () => {
			const data = await getJson("https://open-api.bingx.com/openApi/spot/v1/market/trades?symbol=ELON-USDT&limit=100");
			take("BingX", data?.data || [], (t) => t.time, 8, (t) => push("bingx-" + t.id, t.qty, t.buyerMaker ? "sell" : "buy", "BingX", t.time, t.price));
		})(),
		(async () => {
			const data = await getJson("https://openapi.digifinex.com/v3/trades?symbol=elon_usdt");
			take("DigiFinex", data?.data || [], (t) => t.date, 8, (t) => {
				const id = t.trade_id || t.id;
				if (id == null || id === "") return;
				push("digi-" + id, t.amount, t.type === "sell" ? "sell" : "buy", "DigiFinex", Number(t.date) * 1e3, t.price);
			});
		})()
	]);
	saveTally();
	return { at: Date.now(), trades, last };
}
async function fetchCex() {
	return (await cexBooks()).trades;
}
function toPct(raw) {
	if (!Number.isFinite(raw) || raw === 0) return 0;
	return Math.abs(raw) <= 1.5 ? raw * 100 : raw;
}
function tightMedian(nums) {
	const a = nums.filter(saneElonUsd).sort((x, y) => x - y);
	if (!a.length) return 0;
	const mid = a[Math.floor(a.length / 2)];
	const kept = a.filter((p) => Math.abs(p - mid) / mid < .12);
	const b = kept.length >= 2 ? kept : a;
	const m = Math.floor(b.length / 2);
	return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
}
var lastSpotTick = null;
export async function getSpotTick() {
	try {
		const data = await getJson("https://api.dexscreener.com/latest/dex/pairs/ethereum/0x7b73644935b8e68019ac6356c40661e1bc315860", 8e3);
		const p = data.pair || (data.pairs || [])[0];
		const price = Number(p?.priceUsd);
		if (saneElonUsd(price)) {
			const ch = Number(p?.priceChange?.h24);
			const tick = {
				price,
				change: Number.isFinite(ch) && Math.abs(ch) < 80 ? ch : 0,
				dexVol: Number(p?.volume?.h24) || 0
			};
			lastSpotTick = tick;
			return tick;
		}
	} catch {}
	if (lastSpotTick) return lastSpotTick;
	const live = peekLiveFeed();
	if (live?.market?.price && saneElonUsd(live.market.price)) return {
		price: live.market.price,
		change: live.market.change || 0,
		dexVol: live.market.volDex || 0
	};
	return null;
}
async function fetchSpot() {
	const sources = [];
	let dexPrice = 0;
	let dexChange = null;
	const cexPx = [];
	const cexCh = [];
	const pushCex = (src, last, ch) => {
		const p = Number(last);
		if (!saneElonUsd(p)) return;
		cexPx.push(p);
		sources.push(src);
		const c = Number(ch);
		if (Number.isFinite(c)) cexCh.push(toPct(c));
	};
	await Promise.allSettled([
		(async () => {
			const data = await getJson("https://api.dexscreener.com/latest/dex/pairs/ethereum/0x7b73644935b8e68019ac6356c40661e1bc315860", 8e3);
			const p = Number(data.pair?.priceUsd);
			if (saneElonUsd(p)) {
				dexPrice = p;
				sources.unshift("Uniswap");
				const ch = Number(data.pair?.priceChange?.h24);
				if (Number.isFinite(ch) && Math.abs(ch) < 80) dexChange = ch;
			}
		})(),
		(async () => {
			const t = await getJson("https://api.mexc.com/api/v3/ticker/24hr?symbol=ELONUSDT");
			pushCex("MEXC", t.lastPrice, t.priceChangePercent);
		})(),
		(async () => {
			const t = await getJson("https://api.kucoin.com/api/v1/market/stats?symbol=ELON-USDT");
			pushCex("KuCoin", t.data?.last, t.data?.changeRate);
		})(),
		(async () => {
			const list = await getJson("https://api.gateio.ws/api/v4/spot/tickers?currency_pair=DOGELONMARS_USDT");
			const t = Array.isArray(list) ? list[0] : list;
			if (t) pushCex("Gate", t.last, t.change_percentage);
		})(),
		(async () => {
			const t = await getJson("https://api.huobi.pro/market/detail/merged?symbol=elonusdt");
			pushCex("HTX", t.tick?.close, void 0);
		})(),
		(async () => {
			const t = (await getJson("https://openapi.digifinex.com/v3/ticker?symbol=elon_usdt")).ticker?.[0];
			if (t) pushCex("DigiFinex", t.last || t.last_price, void 0);
		})()
	]);
	const price = saneElonUsd(dexPrice) ? dexPrice : tightMedian(cexPx);
	const chs = cexCh.filter((c) => Number.isFinite(c)).sort((a, b) => a - b);
	const cexMedCh = chs.length ? chs[Math.floor(chs.length / 2)] : 0;
	return {
		price,
		change: dexChange != null ? dexChange : cexMedCh,
		sources: [...new Set(sources)]
	};
}
async function fetchVolumeAll(spotPrice) {
	const books = await cexBooks();
	const live = (name) => bookTradedRecently(books.last?.[name]);
	const byVenue = {};
	const add = (name, volUsd, b, s) => {
		const v = Number(volUsd) || 0;
		if (!(v > 0) && !b && !s) return;
		if (v > 2e7) return;
		const prev = byVenue[name] || {
			vol: 0,
			buys: 0,
			sells: 0
		};
		byVenue[name] = {
			vol: prev.vol + Math.max(0, v),
			buys: prev.buys + (Number(b) || 0),
			sells: prev.sells + (Number(s) || 0)
		};
	};
	const dexPairs = /* @__PURE__ */ new Set();
	const ingestDex = (pairs, expectedToken, venue) => {
		const exp = expectedToken.toLowerCase();
		let vol = 0, buys = 0, sells = 0;
		for (const p of pairs || []) {
			const id = `${p.chainId || ""}:${(p.pairAddress || "").toLowerCase()}`;
			if (!p.pairAddress || dexPairs.has(id)) continue;
			const base = String(p.baseToken?.address || "").toLowerCase();
			const quote = String(p.quoteToken?.address || "").toLowerCase();
			if (base !== exp && quote !== exp) continue;
			const sym = String(p.baseToken?.symbol || "").toUpperCase();
			if (base === exp && sym !== "ELON" && sym !== "DOGELON") continue;
			const otherSym = (base === exp ? String(p.quoteToken?.symbol || "") : String(p.baseToken?.symbol || "")).toUpperCase();
			if (otherSym && !/^(WETH|ETH|USDC|USDT|DAI|SOL|WSOL|WMATIC|POL|WPOL|MATIC|WBNB|BNB|CRO|WCRO|USD1|USDBC|USDC\.E)$/.test(otherSym)) continue;
			if (Number(p.liquidity?.usd || 0) < 5e3) continue;
			const px = Number(p.priceUsd);
			if (spotPrice > 0 && saneElonUsd(px) && Math.abs(px - spotPrice) / spotPrice > .2) continue;
			dexPairs.add(id);
			vol += Number(p.volume?.h24 || 0);
			const b = Number(p.txns?.h24?.buys || 0);
			const s = Number(p.txns?.h24?.sells || 0);
			// DexScreener counts from the base token. Flip when ELON is the quote.
			if (base === exp) {
				buys += b;
				sells += s;
			} else {
				buys += s;
				sells += b;
			}
		}
		add(venue, vol, buys, sells);
	};
	await Promise.allSettled([
		...CHAINS.filter((c) => c.id !== "SOL").map((c) => (async () => {
			const data = await getJson("https://api.dexscreener.com/latest/dex/tokens/" + c.token);
			ingestDex(data.pairs || [], c.token, "DEX");
		})()),
		(async () => {
			const row = await fetchBirdeyeOverview();
			if (row) {
				add("Birdeye", row.vol, row.buys, row.sells);
				return;
			}
			const chain = CHAINS.find((c) => c.id === "SOL");
			if (!chain) return;
			const data = await getJson("https://api.dexscreener.com/latest/dex/tokens/" + chain.token);
			ingestDex(data.pairs || [], chain.token, "Birdeye");
		})(),
		(async () => {
			const t = await getJson("https://api.mexc.com/api/v3/ticker/24hr?symbol=ELONUSDT");
			if (live("MEXC")) add("MEXC", t.quoteVolume);
		})(),
		(async () => {
			const data = await getJson("https://api.kucoin.com/api/v1/market/stats?symbol=ELON-USDT");
			if (live("KuCoin")) add("KuCoin", data.data?.volValue);
		})(),
		(async () => {
			const list = await getJson("https://api.gateio.ws/api/v4/spot/tickers?currency_pair=DOGELONMARS_USDT");
			const t = Array.isArray(list) ? list[0] : list;
			if (t && live("Gate")) add("Gate", t.quote_volume);
		})(),
		(async () => {
			const data = await getJson("https://api.huobi.pro/market/detail/merged?symbol=elonusdt");
			const quote = Number(data.tick?.vol);
			if (quote > 0 && live("HTX")) add("HTX", quote);
		})(),
		(async () => {
			const t = (await getJson("https://openapi.digifinex.com/v3/ticker?symbol=elon_usdt")).ticker?.[0];
			const quote = Number(t?.base_vol);
			if (quote > 0 && live("DigiFinex")) add("DigiFinex", quote);
		})(),
		(async () => {
			const data = await getJson("https://api.lbkex.com/v2/ticker/24hr.do?symbol=elon_usdt");
			const t = data.data?.[0]?.ticker;
			if (t && live("LBank")) add("LBank", t.turnover);
		})(),
		(async () => {
			const data = await getJson("https://open-api.bingx.com/openApi/spot/v1/ticker/24hr?symbol=ELON-USDT");
			const t = Array.isArray(data.data) ? data.data[0] : data.data;
			if (t && live("BingX")) add("BingX", t.quoteVolume);
		})(),
		(async () => {
			const data = await getJson("https://api.crypto.com/exchange/v1/public/get-tickers?instrument_name=ELON_USD");
			const t = data.result?.data?.[0];
			if (t && live("CRO")) add("CRO", t.vv);
		})()
	]);
	// Exchanges only publish volume. The split comes from our own count of their trades.
	for (const name of venueTally().venues()) {
		const c = venueTally().counts(name);
		add(name, 0, c.buys, c.sells);
	}
	return {
		byVenue,
		dexVol: byVenue.DEX?.vol || 0,
		buys24h: Object.values(byVenue).reduce((s, r) => s + (r.buys || 0), 0),
		sells24h: Object.values(byVenue).reduce((s, r) => s + (r.sells || 0), 0)
	};
}
var holdersCache = null;
async function fetchHolders() {
	if (holdersCache && Date.now() - holdersCache.at < 18e5) return holdersCache.n;
	try {
		const raw = JSON.parse(readFileSync(HOLDERS_FILE, "utf8"));
		if (raw?.n && Date.now() - Number(raw.at || 0) < 216e5) holdersCache = {
			n: raw.n,
			at: raw.at || Date.now()
		};
	} catch {}
	const save = (n) => {
		holdersCache = {
			n,
			at: Date.now()
		};
		try {
			mkdirSync(dirname(HOLDERS_FILE), { recursive: true });
			writeFileSync(HOLDERS_FILE, JSON.stringify(holdersCache));
		} catch {}
		return n;
	};
	try {
		const data = await getJson(`https://eth.blockscout.com/api/v2/tokens/${ELON}`);
		const n = Number(data.holders_count);
		if (n > 0) return save(n);
	} catch {}
	try {
		const data = await getJson(`https://api.ethplorer.io/getTokenInfo/${ELON}?apiKey=freekey`);
		const n = Number(data.holdersCount);
		if (n > 0) return save(n);
	} catch {}
	return holdersCache?.n ?? null;
}
function recentCex(trades) {
	const cutoff = Date.now() - LIVE_WINDOW_MS;
	return trades.filter((t) => {
		const ms = Date.parse(t.time);
		return Number.isFinite(ms) && ms >= cutoff;
	}).sort((a, b) => Date.parse(b.time) - Date.parse(a.time));
}
function capBySource(trades, per = 6, maxTotal = 48) {
	const used = /* @__PURE__ */ new Map();
	const out = [];
	for (const t of trades) {
		const n = used.get(t.source) || 0;
		if (n >= per) continue;
		used.set(t.source, n + 1);
		out.push(t);
		if (out.length >= maxTotal) break;
	}
	return out;
}
function recentDex(trades) {
	const sorted = [...trades].sort((a, b) => Date.parse(b.time) - Date.parse(a.time));
	const cutoff = Date.now() - 108e5;
	const fresh = sorted.filter((t) => Date.parse(t.time) >= cutoff);
	return capBySource(fresh.length ? fresh : sorted, 4, 28);
}
var liveCache = null;
async function loadStoredBurns() {
	try {
		const rows = await (await getSql())`
      select tx, amount, source, burned_at, hash, link
      from burns
      where burned_at > now() - interval '130 days'
      order by burned_at desc
      limit 120
    `;
		return rows.map((r) => ({
			id: `burn-${r.source}-${r.tx}`,
			amount: Number(r.amount) || 0,
			kind: "burn",
			source: r.source,
			hash: r.hash || shortHash(String(r.tx || "")),
			time: new Date(r.burned_at).toISOString(),
			tx: r.tx,
			link: r.link || void 0
		})).filter((row) => saneBurnAmount(row.amount));
	} catch (err) {
		console.warn("[burns] read failed", err);
		return [];
	}
}
let lastBurnSave = "";
async function saveStoredBurns(rows) {
	const keep = (rows || []).filter((r) => r?.tx && saneBurnAmount(r.amount) && Date.parse(r.time));
	const sig = keep.map((r) => `${r.tx}:${Math.round(r.amount)}`).join("|");
	if (!keep.length || sig === lastBurnSave) return;
	lastBurnSave = sig;
	try {
		const sql = await getSql();
		await sql.query(
			`insert into burns (tx, amount, source, burned_at, hash, link)
       select * from unnest($1::text[], $2::float8[], $3::text[], $4::timestamptz[], $5::text[], $6::text[])
       on conflict (tx) do update set
         amount = excluded.amount,
         source = coalesce(nullif(excluded.source, ''), burns.source),
         hash = coalesce(excluded.hash, burns.hash),
         link = coalesce(excluded.link, burns.link)`,
			[
				keep.map((r) => r.tx),
				keep.map((r) => r.amount),
				keep.map((r) => r.source || ""),
				keep.map((r) => new Date(r.time).toISOString()),
				keep.map((r) => r.hash || null),
				keep.map((r) => r.link || null)
			]
		);
		await sql`delete from burns where burned_at < now() - interval '130 days'`;
	} catch (err) {
		lastBurnSave = "";
		console.warn("[burns] write failed", err);
	}
}
export async function getLiveFeed() {
	if (liveCache && Date.now() - liveCache.at < 8e3) return liveCache.data;
	const [dex, cex, holders, spot, geckoWide, scan24, cexLarge, burns, weeklyBurns, storedBurns] = await Promise.all([
		fetchDex().catch(() => []),
		fetchCex().catch(() => []),
		fetchHolders(),
		fetchSpot().catch(() => ({
			price: 0,
			change: 0,
			sources: []
		})),
		fetchGeckoBuysWide().catch(() => []),
		fetchEtherscanBuys24h().catch(() => []),
		fetchCexLargeBuys().catch(() => []),
		fetchBurns().catch(() => []),
		fetchWeeklyBurns(),
		loadStoredBurns()
	]);
	const volume = await fetchVolumeAll(spot.price).catch(() => null);
	const holderCount = holders ?? holdersCache?.n ?? null;
	const price = spot.price;
	const priced = (rows) => rows.map((t) => {
		const px = t.price && saneElonUsd(t.price) ? t.price : price;
		return {
			...t,
			price: saneElonUsd(px) ? px : t.price,
			usd: t.usd ?? tradeUsd(t.amount, saneElonUsd(px) ? px : void 0)
		};
	});
	const dexRows = priced(recentDex(dex));
	const cexRows = priced(recentCex(cex));
	const burnRows = priced(burns);
	let batchBuys = 0;
	let batchSells = 0;
	const all = [...dexRows, ...cexRows];
	for (const t of all) if (t.kind === "buy") batchBuys++;
	else batchSells++;
	const byVenue = { ...volume?.byVenue || {} };
	let volDex = volume?.dexVol || byVenue.DEX?.vol || 0;
	if (!(volDex > 0) && lastSpotTick?.dexVol) volDex = lastSpotTick.dexVol;
	if (volDex > 0 && !(byVenue.DEX?.vol > 0)) byVenue.DEX = {
		...byVenue.DEX || {
			buys: 0,
			sells: 0
		},
		vol: volDex
	};
	let totalVol = 0;
	for (const row of Object.values(byVenue)) totalVol += row.vol || 0;
	const market = {
		price,
		change: spot.change,
		vol: totalVol,
		volDex,
		byVenue,
		buys24h: volume?.buys24h || 0,
		sells24h: volume?.sells24h || 0,
		batchBuys,
		batchSells,
		sources: spot.sources
	};
	const tops = await mergeTopPrints([
		...dex,
		...cex,
		...geckoWide,
		...scan24,
		...cexLarge
	], price);
	const burnHistory = mergeBurnRows(mergeBurnRows(storedBurns, weeklyBurns), burnRows);
	await saveStoredBurns(burnHistory);
	const dayAgo = Date.now() - 864e5;
	const burnTape = burnHistory.filter((row) => {
		const ms = Date.parse(row.time);
		return Number.isFinite(ms) && ms >= dayAgo;
	});
	const payload = {
		trades: [...dexRows, ...capBySource(cexRows, 5, 30), ...burnTape],
		market,
		holders: holderCount,
		topBuys: tops.buys,
		topSells: tops.sells,
		topBurns: rankWeeklyBurns(burnHistory, price),
		latestBurns: listLatestBurns(burnHistory, price),
		lastBurn: newestBurn(burnHistory, price)
	};
	liveCache = {
		at: Date.now(),
		data: payload
	};
	if (saneElonUsd(price)) lastSpotTick = {
		price,
		change: spot.change,
		dexVol: volDex > 0 ? volDex : lastSpotTick?.dexVol || 0
	};
	return payload;
}
export function peekLiveFeed() {
	if (!liveCache || Date.now() - liveCache.at > 3e5) return null;
	return liveCache.data;
}

