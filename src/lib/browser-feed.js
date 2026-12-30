/** Price and trades straight from public sources, for when the app is hosted without its own server. */
const PAIR = 'https://api.dexscreener.com/latest/dex/pairs/ethereum/0x7b73644935b8e68019ac6356c40661e1bc315860';
const TOKEN = '0x761d38e5ddf6ccf6cf7c55759d5210750b5d60f3';
const get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error('feed ' + r.status); return r.json(); };
let market = null, marketAt = 0, trades = [], tradesAt = 0;
async function spot() {
  if (Date.now() - marketAt < 15000) return market;
  marketAt = Date.now();
  const d = await get(PAIR), p = d.pair || (d.pairs || [])[0];
  if (p) market = { price: Number(p.priceUsd), change: Number(p.priceChange?.h24 || 0), vol: Number(p.volume?.h24 || 0), volDex: Number(p.volume?.h24 || 0) };
  return market;
}
async function tape() {
  if (Date.now() - tradesAt < 30000) return trades;
  tradesAt = Date.now();
  const d = await get(`https://api.geckoterminal.com/api/v2/networks/eth/tokens/${TOKEN}/trades`), out = [];
  for (const row of d.data || []) {
    const a = row.attributes || {}, sell = String(a.kind || '').toLowerCase().includes('sell'), amount = Number((sell ? a.from_token_amount : a.to_token_amount) || 0), hash = String(a.tx_hash || row.id || '');
    if (!(amount >= 1e6)) continue;
    out.push({ id: 'dex-eth-' + hash, amount: Math.round(amount), kind: sell ? 'sell' : 'buy', source: 'DEX-ETH', hash, time: a.block_timestamp, price: Number(sell ? a.price_from_in_usd : a.price_to_in_usd) || undefined, usd: Number(a.volume_in_usd) || undefined, link: 'https://etherscan.io/tx/' + hash });
    if (out.length >= 12) break;
  }
  return (trades = out);
}
let own = import.meta.env.VITE_NO_SERVER !== '1', misses = 0;
/** Ask our own server first. After three misses, go direct for good. */
async function ask(path, direct) {
  if (own) { try { const r = await fetch(path); if (!r.ok) throw new Error(path + ' ' + r.status); const j = await r.json(); misses = 0; return j; } catch (e) { if (++misses >= 3) own = false; } }
  return direct();
}
export const liveBundle = () => ask('/api/live', async () => { const [m, t] = await Promise.allSettled([spot(), tape()]); if (m.status === 'rejected' && t.status === 'rejected') throw m.reason; return { market: m.value || null, trades: t.value || [], holders: null }; });
export const spotTick = () => ask('/api/spot', spot);
