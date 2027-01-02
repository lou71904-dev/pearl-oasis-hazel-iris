import { getSql } from "@/lib/db";
import { getLiveFeed, type LiveTrade } from "@/lib/live-feed";

type WebPush = {
  generateVAPIDKeys: () => { publicKey: string; privateKey: string };
  setVapidDetails: (subject: string, publicKey: string, privateKey: string) => void;
  sendNotification: (
    sub: { endpoint: string; keys: { p256dh: string; auth: string } },
    payload: string,
  ) => Promise<unknown>;
};

let webpushPromise: Promise<WebPush> | null = null;
function getWebPush(): Promise<WebPush> {
  webpushPromise ??= import("web-push").then((mod) => (mod as { default?: WebPush }).default ?? (mod as unknown as WebPush));
  return webpushPromise;
}

const WHALE_ELON = 50e9;
const WHALE_USD = 1000;
const FRESH_MS = 20 * 60 * 1000;
const VAPID_SUBJECT = "https://dogelonmissioncontrol.grok.me";

type Keys = { public_key: string; private_key: string };
type SubRow = { endpoint: string; p256dh: string; auth: string; prefs: string | null };

function wants(prefs: string | null, kind: "whale" | "launch" | "video"): boolean {
  if (!prefs) return true;
  try {
    const parsed = JSON.parse(prefs) as { whale?: boolean; launch?: boolean; video?: boolean };
    return parsed[kind] !== false;
  } catch {
    return true;
  }
}

function formatAmt(n: number): string {
  if (n >= 1e12) return (n / 1e12).toFixed(2).replace(/\.00$/, "") + "T";
  if (n >= 1e9) return (n / 1e9).toFixed(2).replace(/\.00$/, "") + "B";
  if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M";
  return Math.round(n).toLocaleString("en-US");
}

async function vapidKeys(): Promise<Keys> {
  const sql = await getSql();
  const existing = await sql<Keys>`select public_key, private_key from push_vapid where id = 1`;
  if (existing[0]?.public_key && existing[0]?.private_key) return existing[0];
  const webpush = await getWebPush();
  const made = webpush.generateVAPIDKeys();
  await sql`
    insert into push_vapid (id, public_key, private_key)
    values (1, ${made.publicKey}, ${made.privateKey})
    on conflict (id) do nothing
  `;
  const again = await sql<Keys>`select public_key, private_key from push_vapid where id = 1`;
  if (!again[0]) throw new Error("vapid keys missing");
  return again[0];
}

export async function pushPublicKey(): Promise<string> {
  const keys = await vapidKeys();
  return keys.public_key;
}

/** Only real browser push services. Anything else would let a stranger point this server at any address. */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^(.+\.)?push\.services\.mozilla\.com$/, /^(.+\.)?notify\.windows\.com$/, /^(.+\.)?push\.apple\.com$/];
export function pushEndpointOk(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== "string" || endpoint.length > 1024) return false;
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" && !u.port && !u.username && !u.password && PUSH_HOSTS.some((h) => h.test(u.hostname));
  } catch {
    return false;
  }
}

export async function savePushSub(endpoint: string, p256dh: string, auth: string, prefs?: string): Promise<void> {
  if (!pushEndpointOk(endpoint) || !/^[\w-]{40,120}=*$/.test(p256dh) || !/^[\w-]{16,40}=*$/.test(auth) || (prefs && prefs.length > 300)) throw new Error("bad subscription");
  const sql = await getSql();
  const saved = prefs || null;
  await sql`
    insert into push_subs (endpoint, p256dh, auth, prefs)
    values (${endpoint}, ${p256dh}, ${auth}, ${saved})
    on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, prefs = excluded.prefs
  `;
}

export async function dropPushSub(endpoint: string): Promise<void> {
  if (!endpoint) return;
  const sql = await getSql();
  await sql`delete from push_subs where endpoint = ${endpoint}`;
}

function whaleId(row: { tx?: string; link?: string; id?: string; hash?: string }): string {
  const blob = `${row.tx || ""} ${row.link || ""} ${row.id || ""}`;
  const evm = blob.match(/0x[a-fA-F0-9]{64}/);
  if (evm) return evm[0].toLowerCase();
  const sig = String(row.tx || "");
  if (sig.length >= 32 && !sig.includes("…") && !sig.includes("#")) return sig;
  const id = String(row.id || "");
  if (id.length >= 8 && !id.includes("…") && !id.includes("#")) return id.toLowerCase();
  return "";
}

function whaleRows(feed: { trades?: LiveTrade[] }) {
  const now = Date.now();
  const out: { id: string; kind: "buy" | "sell"; amount: number; source: string }[] = [];
  const seen = new Set<string>();
  for (const row of feed.trades || []) {
    if (row.kind === "burn") continue;
    const amount = Number(row.amount) || 0;
    if (amount < WHALE_ELON) continue;
    const usd = Number(row.usd) || 0;
    if (usd > 0 && usd < WHALE_USD) continue;
    const kind = row.kind === "sell" ? "sell" : "buy";
    const ms = Date.parse(row.time);
    if (!Number.isFinite(ms) || now - ms > FRESH_MS || ms > now + 60_000) continue;
    const id = whaleId(row);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, kind, amount, source: row.source || "DEX" });
  }
  return out;
}

let lastWatch = 0;
export async function watchWhales(): Promise<number> {
  // The address that starts this is public, so it cannot be used to hammer the feeds.
  if (Date.now() - lastWatch < 15_000) return 0;
  lastWatch = Date.now();
  const sql = await getSql();
  const keys = await vapidKeys();
  const webpush = await getWebPush();
  webpush.setVapidDetails(VAPID_SUBJECT, keys.public_key, keys.private_key);
  const feed = await getLiveFeed();
  const candidates = whaleRows(feed);
  const primedRows = await sql<{ id: string }>`select id from push_seen where id = '__primed__'`;
  const primed = primedRows.length > 0;
  if (!primed) {
    for (const hit of candidates) {
      await sql`
        insert into push_seen (id) values (${hit.id})
        on conflict (id) do nothing
      `;
    }
    await sql`insert into push_seen (id) values ('__primed__') on conflict (id) do nothing`;
    return 0;
  }
  const subs = (await sql<SubRow>`select endpoint, p256dh, auth, prefs from push_subs`).filter((s) => pushEndpointOk(s.endpoint));
  let sent = 0;
  for (const hit of candidates) {
    const claimed = await sql<{ id: string }>`
      insert into push_seen (id) values (${hit.id})
      on conflict (id) do nothing
      returning id
    `;
    if (!claimed.length || !subs.length) continue;
    const sell = hit.kind === "sell";
    const payload = JSON.stringify({
      title: sell ? "Big sell" : "Whale buy",
      body: `${formatAmt(hit.amount)} ELON · ${hit.source}${sell ? " → Earth" : " → Mars"}`,
      tag: hit.id.slice(0, 120),
    });
    await Promise.all(
      subs.filter((sub) => wants(sub.prefs, "whale")).map(async (sub) => {
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            payload,
          );
          sent += 1;
        } catch (err) {
          const status = (err as { statusCode?: number })?.statusCode;
          if (status === 404 || status === 410) await dropPushSub(sub.endpoint);
        }
      }),
    );
  }
  await sql`delete from push_seen where at < now() - interval '2 days'`;
  return sent;
}

const LAUNCH_MARKS = [
  { id: "24h", ms: 24 * 60 * 60 * 1000, label: "T-24h" },
  { id: "1h", ms: 60 * 60 * 1000, label: "T-1h" },
  { id: "10m", ms: 10 * 60 * 1000, label: "T-10m" },
  { id: "1m", ms: 60 * 1000, label: "T-1m" },
  { id: "0", ms: 0, label: "T-0" },
];
const VIDEO_SLOTS = new Set(["morning", "afternoon", "night", "sfn", "meow", "elon", "short"]);

function flightName(card: { rocket?: string; mission?: string }) {
  const mission = String(card.mission || "");
  const flight = mission.match(/starship flight\s+\d+/i);
  const name = flight ? flight[0].replace(/\s+/g, " ") : mission.replace(/\s*\([^)]*\)\s*/g, " ").trim();
  const rocket = String(card.rocket || "").replace(/\s+block\s+\d+/i, "").trim();
  if (!rocket || name.toLowerCase().startsWith(rocket.toLowerCase())) return name || "Launch";
  return `${rocket} · ${name}`;
}

async function claimAndPush(id: string, title: string, body: string, kind: "launch" | "video"): Promise<number> {
  const sql = await getSql();
  const claimed = await sql<{ id: string }>`
    insert into push_seen (id) values (${id})
    on conflict (id) do nothing
    returning id
  `;
  if (!claimed.length) return 0;
  const subs = (await sql<SubRow>`select endpoint, p256dh, auth, prefs from push_subs`).filter((s) => pushEndpointOk(s.endpoint));
  if (!subs.length) return 0;
  const keys = await vapidKeys();
  const webpush = await getWebPush();
  webpush.setVapidDetails(VAPID_SUBJECT, keys.public_key, keys.private_key);
  const payload = JSON.stringify({ title, body, tag: id.slice(0, 120) });
  let sent = 0;
  await Promise.all(
    subs.filter((sub) => wants(sub.prefs, kind)).map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payload,
        );
        sent += 1;
      } catch (err) {
        const status = (err as { statusCode?: number })?.statusCode;
        if (status === 404 || status === 410) await dropPushSub(sub.endpoint);
      }
    }),
  );
  return sent;
}

/** T-minus launch marks and new videos from the shows. Same subscriber list as whale alerts. */
export async function watchAir(): Promise<number> {
  let sent = 0;
  try {
    const { getLaunchFeed } = await import("@/lib/launch-watch");
    const feed = await getLaunchFeed();
    const card = feed.active?.live ? feed.active : feed.next;
    if (card?.net) {
      const remain = Date.parse(card.net) - Date.now();
      const name = flightName(card);
      if (Number.isFinite(remain)) {
        for (const mark of LAUNCH_MARKS) {
          const late = mark.ms - remain;
          if (late < 0 || late > 3 * 60 * 1000) continue;
          const title = mark.id === "0" ? "Liftoff window" : mark.label;
          sent += await claimAndPush(`launch:${card.id}:${card.net}:${mark.id}`, title, name, "launch");
        }
      }
      if (feed.active?.live && feed.active.embedUrl) {
        sent += await claimAndPush(`launch-live:${feed.active.id}`, "Launch is live", flightName(feed.active), "launch");
      }
    }
  } catch (err) {
    console.warn("[air] launch alerts failed", err);
  }
  try {
    const { getOnAir } = await import("@/lib/on-air");
    const air = await getOnAir();
    const sql = await getSql();
    const primedRows = await sql<{ id: string }>`select id from push_seen where id = '__air_primed__'`;
    const picks = air.picks.filter((pick) => VIDEO_SLOTS.has(pick.slot) && pick.embedUrl);
    const videoKey = (id: string, embedUrl: string) => {
      const vid = embedUrl.split("/embed/")[1]?.split("?")[0] || embedUrl;
      return `video:${id}:${vid}`;
    };
    if (!primedRows.length) {
      for (const pick of picks) {
        await sql`insert into push_seen (id) values (${videoKey(pick.id, pick.embedUrl)}) on conflict (id) do nothing`;
      }
      await sql`insert into push_seen (id) values ('__air_primed__') on conflict (id) do nothing`;
    } else {
      for (const pick of picks) {
        const title = pick.live ? `${pick.label} is live` : `New ${pick.label} video`;
        sent += await claimAndPush(videoKey(pick.id, pick.embedUrl), title, pick.title, "video");
      }
    }
  } catch (err) {
    console.warn("[air] video alerts failed", err);
  }
  return sent;
}
