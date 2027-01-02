/** Price and trades straight from public sources, for when the app is hosted without its own server. */
const PAIR = 'https://api.dexscreener.com/latest/dex/pairs/ethereum/0x7b73644935b8e68019ac6356c40661e1bc315860';
const TOKEN = '0x761d38e5ddf6ccf6cf7c55759d5210750b5d60f3';
const get = async (u) => { const r = await fetch(u, { cache: 'no-store' }); if (!r.ok) throw new Error('feed ' + r.status); return r.json(); };
let market = null, marketAt = 0, trades = [], tradesAt = 0;
/** DexScreener counts from the first token's side. Flip it when ELON is the second. */
const sides = (p) => { const b = Number(p.txns?.h24?.buys || 0), s = Number(p.txns?.h24?.sells || 0), first = String(p.baseToken?.address || TOKEN).toLowerCase() === TOKEN; return first ? { buys: b, sells: s } : { buys: s, sells: b }; };
async function spot() {
  if (Date.now() - marketAt < 15000) return market;
  marketAt = Date.now();
  const d = await get(PAIR), p = d.pair || (d.pairs || [])[0];
  if (p) market = { price: Number(p.priceUsd), change: Number(p.priceChange?.h24 || 0), vol: Number(p.volume?.h24 || 0), volDex: Number(p.volume?.h24 || 0), byVenue: { DEX: { vol: Number(p.volume?.h24 || 0), ...sides(p) } } };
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
const direct1 = import.meta.env.VITE_NO_SERVER === '1', misses = {};
/** Ask our own server first. After three misses, go direct for two minutes, then try it again. */
async function ask(path, direct) {
  if (!direct1 && !(misses[path]?.n >= 3 && Date.now() - misses[path].at < 120000)) { try { const r = await fetch(path, { cache: 'no-store' }); if (!r.ok) throw new Error(path + ' ' + r.status); const j = await r.json(); delete misses[path]; return j; } catch (e) { misses[path] = { n: (misses[path]?.n || 0) + 1, at: Date.now() }; } }
  return direct();
}
export const liveBundle = () => ask('/api/live', async () => { const [m, t] = await Promise.allSettled([spot(), tape()]); if (m.status === 'rejected' && t.status === 'rejected') throw m.reason; return { market: m.value || null, trades: t.value || [], holders: null }; });
export const spotTick = () => ask('/api/spot', spot);

/** The TV's channels with no server: YouTube plays each channel's newest videos from its own playlist. */
const tv = (id, label, title, path, live = false) => ({ id, label, title, live, slot: id, embedUrl: `https://www.youtube-nocookie.com/embed/${path}${path.includes('?') ? '&' : '?'}autoplay=1&mute=1&rel=0&modestbranding=1&enablejsapi=1&playsinline=1`, url: 'https://www.youtube.com/' });
const SHOWS = [
  tv('nasa', 'NASA', 'NASA, newest videos', 'videoseries?list=UULA_DiR1FfKNvjuUpBHmylQ'),
  tv('morning', 'Altcoin', 'Altcoin, newest show', 'videoseries?list=UUbLhGKVY-bJPcawebgtNfbw'),
  tv('afternoon', 'Simply', 'Simply, newest show', 'videoseries?list=UUB6Q0S1gUHXMe5-Jjx0_laQ'),
  tv('night', 'Wolf', 'Wolf, newest show', 'videoseries?list=UUxIU1RFIdDpvA8VOITswQ1A'),
  tv('meow', 'Meow', 'Meow, newest videos', 'videoseries?list=UU2bqzbXd1xJBG9XbQI4vX2Q'),
];
/** The next rocket launch, for the television on the desk. */
let next = null, nextAt = 0;
export const launchFeed = () => ask('/api/launch', async () => {
  if (Date.now() - nextAt > 1800000) {
    nextAt = Date.now();
    const d = await get('https://ll.thespacedevs.com/2.3.0/launches/upcoming/?limit=1&hide_recent_previous=true').catch(() => null);
    const l = d?.results?.[0];
    if (l) next = { id: String(l.id), provider: l.launch_service_provider?.name || '', rocket: l.rocket?.configuration?.name || '', mission: l.mission?.name || l.name || '', pad: l.pad?.name || '', net: l.net, status: l.status?.abbrev || '', live: false, watchUrl: null, embedUrl: null, pageUrl: '' };
  }
  return { active: null, next, air: { featured: 'nasa', picks: SHOWS } };
});
