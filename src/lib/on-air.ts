import { readFileSync, writeFileSync } from "node:fs";

export type AirPick = {
  id: string;
  label: string;
  title: string;
  embedUrl: string;
  url: string;
  slot: "nasa" | "spacex" | "sfn" | "morning" | "afternoon" | "night" | "meow" | "elon" | "short";
  live: boolean;
};

export type OnAir = {
  featured: string;
  picks: AirPick[];
};

const NASA_CHANNEL = "UCLA_DiR1FfKNvjuUpBHmylQ";
const ISS_FILE = "/tmp/dogelon-iss.json";
const SFN_CHANNEL = "UCXaTKkfXpF7xzT-03TafhEQ";
const MEOW_CHANNEL = "UC2bqzbXd1xJBG9XbQI4vX2Q";
const WINDOW_BEFORE = 70 * 60 * 1000;
const WINDOW_AFTER = 90 * 60 * 1000;
const FRESH_MS = 24 * 60 * 60 * 1000;
const SHOWS = [
  { id: "morning", label: "Altcoin", slot: "morning" as const, channel: "UCbLhGKVY-bJPcawebgtNfbw" },
  { id: "afternoon", label: "Simply", slot: "afternoon" as const, channel: "UCB6Q0S1gUHXMe5-Jjx0_laQ" },
  { id: "night", label: "Wolf", slot: "night" as const, channel: "UCxIU1RFIdDpvA8VOITswQ1A" },
];

let cache: { at: number; data: OnAir } | null = null;
let sfnCache: { at: number; key: string; pick: AirPick | null } | null = null;

function embed(id: string) {
  return `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&mute=1&rel=0&modestbranding=1&enablejsapi=1`;
}

function eastern(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "numeric",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) => parts.find((part) => part.type === type)?.value || "";
  const hour = Number(get("hour"));
  let slot: "morning" | "afternoon" | "night" = "night";
  if (hour >= 5 && hour < 12) slot = "morning";
  else if (hour >= 12 && hour < 18) slot = "afternoon";
  return {
    day: `${get("year")}-${get("month")}-${get("day")}`,
    slot,
  };
}

function decode(text: string) {
  const amp = "&" + "amp;";
  const quot = "&" + "quot;";
  const apos = "&" + "apos;";
  const lt = "&" + "lt;";
  const gt = "&" + "gt;";
  return text
    .split(amp).join("&")
    .split(quot).join('"')
    .split("&#39;").join("'")
    .split(apos).join("'")
    .split(lt).join("<")
    .split(gt).join(">");
}

async function readFeed(url: string) {
  const res = await fetch(url, {
    headers: { Accept: "application/atom+xml", "User-Agent": "DogelonMissionControl/1.0" },
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`feed ${res.status}`);
  const xml = await res.text();
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map((entry) => {
    const block = entry[1];
    return {
      id: (block.match(/<yt:videoId>([\w-]{6,20})<\/yt:videoId>/) || [])[1] || "",
      title: decode((block.match(/<title>([^<]*)<\/title>/) || [])[1] || ""),
      published: (block.match(/<published>([^<]*)<\/published>/) || [])[1] || "",
    };
  }).filter((row) => row.id && row.title)
    .sort((a, b) => Date.parse(b.published) - Date.parse(a.published));
}

async function feedEntries(channel: string) {
  try {
    const rows = await readFeed(`https://www.youtube.com/feeds/videos.xml?channel_id=${channel}`);
    if (rows.length) return rows;
  } catch {
    /* the atom feed is often down; the channel page still has the latest */
  }
  return pageVideos(`https://www.youtube.com/channel/${channel}/videos`);
}

function isoFromAgo(ago: string) {
  const ms = agoMs(ago);
  if (!Number.isFinite(ms)) return "";
  return new Date(Date.now() - ms).toISOString();
}

function collectPage(node: unknown, hits: { id: string; title: string; ago: string; live: boolean }[]) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) collectPage(item, hits);
    return;
  }
  const row = node as Record<string, any>;
  const lock = row.lockupViewModel;
  if (lock?.contentId && /^[\w-]{6,20}$/.test(lock.contentId)) {
    const meta = lock.metadata?.lockupMetadataViewModel || {};
    const title = meta.title?.content || meta.title?.simpleText || "";
    const bits: string[] = [];
    const grab = (value: unknown, depth = 0) => {
      if (depth > 7 || !value || typeof value !== "object") return;
      if (Array.isArray(value)) {
        for (const item of value) grab(item, depth + 1);
        return;
      }
      const content = (value as { content?: unknown }).content;
      if (typeof content === "string" && content && content !== title) bits.push(content);
      for (const child of Object.values(value as Record<string, unknown>)) grab(child, depth + 1);
    };
    grab(meta.metadata);
    const ago = bits.find((bit) => /\d+\s*(mo|months?|hours?|days?|weeks?|years?|h|d|w|y)\b|streamed/i.test(bit)) || "";
    const live = bits.some((bit) => /watching/i.test(bit));
    if (title) hits.push({ id: lock.contentId, title, ago, live });
    return;
  }
  for (const value of Object.values(row)) collectPage(value, hits);
}

async function pageVideos(url: string) {
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36", "Accept-Language": "en" },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`page ${res.status}`);
  const html = await res.text();
  const mark = html.indexOf("ytInitialData");
  const brace = html.indexOf("{", mark);
  if (mark < 0 || brace < 0) throw new Error("page parse");
  let depth = 0;
  let end = -1;
  for (let i = brace; i < html.length; i++) {
    const ch = html[i];
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        end = i + 1;
        break;
      }
    }
  }
  if (end < 0) throw new Error("page parse");
  const hits: { id: string; title: string; ago: string; live: boolean }[] = [];
  collectPage(JSON.parse(html.slice(brace, end)), hits);
  const seen = new Set<string>();
  return hits.filter((hit) => {
    if (seen.has(hit.id)) return false;
    seen.add(hit.id);
    return true;
  }).map((hit) => ({ id: hit.id, title: hit.title, published: isoFromAgo(hit.ago), live: hit.live }));
}

type StreamRow = { id: string; title: string; published: string; live?: boolean };
async function meowStreams(): Promise<StreamRow[]> {
  const page = await pageVideos("https://www.youtube.com/@cryptomeownalysis/streams").catch(() => []);
  const live = page.find((row) => row.live);
  if (live) return [live, ...page.filter((row) => row.id !== live.id)];
  if (page.length) return page;
  try {
    const rows = await readFeed(`https://www.youtube.com/feeds/videos.xml?playlist_id=UULV${MEOW_CHANNEL.slice(2)}`);
    if (rows.length) return rows.map((row) => ({ ...row, live: false }));
  } catch {
    /* playlist feed is down too */
  }
  return page;
}

function agoMs(text: string) {
  const match = text.toLowerCase().match(/(\d+)\s*(months?|mo|minutes?|seconds?|hours?|days?|weeks?|years?|m|s|h|d|w|y)\b/);
  if (!match) return Number.POSITIVE_INFINITY;
  const n = Number(match[1]);
  const unit = match[2];
  const ms = unit.startsWith("mo") ? 30 * 864e5
    : unit.startsWith("y") ? 365 * 864e5
    : unit.startsWith("w") ? 7 * 864e5
    : unit.startsWith("d") ? 864e5
    : unit.startsWith("h") ? 3600e3
    : unit.startsWith("s") ? 1000
    : 60e3;
  return n * ms;
}

type SearchHit = { id: string; title: string; ago: string; length: string };

function collectHits(node: unknown, hits: SearchHit[]) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) collectHits(item, hits);
    return;
  }
  const row = node as Record<string, any>;
  const id = typeof row.videoId === "string" ? row.videoId : "";
  const title = row.title?.runs?.[0]?.text || row.title?.simpleText || "";
  const ago = row.publishedTimeText?.simpleText || "";
  const length = row.lengthText?.simpleText || "";
  if (id && title && /^[\w-]{6,20}$/.test(id)) hits.push({ id, title, ago, length });
  for (const value of Object.values(row)) collectHits(value, hits);
}

async function channelSearch(query: string): Promise<SearchHit[]> {
  const url = `https://www.youtube.com/@cryptomeownalysis/search?query=${encodeURIComponent(query)}`;
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0", "Accept-Language": "en" },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`search ${res.status}`);
  const html = await res.text();
  const match = html.match(/ytInitialData\s*=\s*(\{[\s\S]*?\});<\/script>/);
  if (!match) throw new Error("search parse");
  const hits: SearchHit[] = [];
  collectHits(JSON.parse(match[1]), hits);
  const seen = new Set<string>();
  return hits.filter((hit) => {
    if (seen.has(hit.id)) return false;
    seen.add(hit.id);
    return /dogelon|\$elon|\belon\b/i.test(hit.title);
  });
}

function isShort(hit: SearchHit) {
  if (/#shorts/i.test(hit.title)) return true;
  const parts = hit.length.split(":").map((n) => Number(n));
  if (parts.length === 2 && parts.every((n) => Number.isFinite(n))) return parts[0] === 0 && parts[1] <= 60;
  return false;
}

function newestHit(hits: SearchHit[], wantShort: boolean) {
  return hits
    .filter((hit) => isShort(hit) === wantShort)
    .sort((a, b) => agoMs(a.ago) - agoMs(b.ago))[0] || null;
}

async function broadcasting(id: string, published: string): Promise<boolean> {
  const age = Date.now() - Date.parse(published);
  if (!Number.isFinite(age) || age < 0 || age > 10 * 60 * 60 * 1000) return false;
  try {
    const res = await fetch(`https://www.youtube.com/watch?v=${id}&hl=en`, {
      headers: YT_PAGE,
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return false;
    const html = await res.text();
    if (/"isLive"\s*:\s*true/.test(html) && /watching now/i.test(html)) return true;
  } catch {
    return false;
  }
  return false;
}

const YT_PAGE = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
  "Accept-Language": "en",
  Cookie: "SOCS=CAISNQgDEitib3FfaWRlbnRpdHlmcm9udGVuZHVpc2VydmVyXzIwMjQwODI4LjA3X3AxGgJlbiACGgYIgLy_vgY",
};

let issCache: { at: number; id: string } | null = null;

function rememberIss(id: string) {
  issCache = { at: Date.now(), id };
  try {
    writeFileSync(ISS_FILE, JSON.stringify(issCache));
  } catch {
    /* tmp is optional */
  }
}

function savedIss(): string | null {
  if (issCache && Date.now() - issCache.at < 12 * 60 * 60 * 1000) return issCache.id;
  try {
    const raw = JSON.parse(readFileSync(ISS_FILE, "utf8")) as { at?: number; id?: string };
    if (raw?.id && raw.at && Date.now() - raw.at < 12 * 60 * 60 * 1000) {
      issCache = { at: raw.at, id: raw.id };
      return raw.id;
    }
  } catch {
    /* no saved cam yet */
  }
  return null;
}

async function issLive(id: string): Promise<boolean | null> {
  try {
    const res = await fetch(`https://www.youtube.com/watch?v=${id}&hl=en`, {
      headers: YT_PAGE,
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const html = await res.text();
    if (/"isLive"\s*:\s*true/.test(html) && /watching/i.test(html)) return true;
    if (/ytInitialPlayerResponse|ytInitialData/.test(html)) return false;
    return null;
  } catch {
    return null;
  }
}

async function nasaLivePageId(): Promise<string | null> {
  const res = await fetch("https://www.youtube.com/@NASA/live", {
    headers: YT_PAGE,
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return null;
  const html = await res.text();
  if (!/"isLive"\s*:\s*true/.test(html)) return null;
  const counts = new Map<string, number>();
  for (const match of html.matchAll(/"videoId":"([\w-]{11})"/g)) {
    counts.set(match[1], (counts.get(match[1]) || 0) + 1);
  }
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  return top?.[0] || null;
}

/** NASA rotates the station cam. Never pin an id: confirm it is still broadcasting. */
async function issVideo(): Promise<string | null> {
  if (issCache && Date.now() - issCache.at < 3 * 60 * 1000) {
    const still = await issLive(issCache.id);
    if (still === true) return issCache.id;
    if (still === false) issCache = null;
    else return issCache.id;
  }
  const candidates: string[] = [];
  try {
    const liveId = await nasaLivePageId();
    if (liveId) candidates.push(liveId);
  } catch {
    /* the channel live page is down; the feed is the other door */
  }
  try {
    const rows = await readFeed(`https://www.youtube.com/feeds/videos.xml?channel_id=${NASA_CHANNEL}`);
    for (const row of rows.filter((row) => /international space station|views from the iss/i.test(row.title)).slice(0, 3)) {
      candidates.push(row.id);
    }
  } catch {
    /* feed down */
  }
  const seen = new Set<string>();
  const dead = new Set<string>();
  for (const id of candidates) {
    if (seen.has(id)) continue;
    seen.add(id);
    const state = await issLive(id);
    if (state === true) {
      rememberIss(id);
      return id;
    }
    if (state === false) dead.add(id);
  }
  const saved = savedIss();
  if (saved && !dead.has(saved)) return saved;
  return null;
}

function pickFeatured(
  shows: (AirPick & { published: string })[],
  clock: ReturnType<typeof eastern>,
) {
  const liveNow = shows.filter((show) => show.live);
  const slotLive = liveNow.find((show) => show.id === clock.slot);
  if (slotLive) return slotLive.id;
  if (liveNow[0]) return liveNow[0].id;
  const posted = shows
    .filter((show) => show.published && eastern(new Date(show.published)).day === clock.day)
    .sort((a, b) => Date.parse(b.published) - Date.parse(a.published));
  if (posted[0]) return posted[0].id;
  const newest = shows
    .filter((show) => show.published)
    .sort((a, b) => Date.parse(b.published) - Date.parse(a.published));
  if (newest[0]) return newest[0].id;
  return "nasa";
}

export async function getOnAir(): Promise<OnAir> {
  if (cache && Date.now() - cache.at < 60 * 1000) return cache.data;
  const previous = cache?.data.picks || [];
  const keep = (id: string) => previous.find((pick) => pick.id === id) || null;
  const clock = eastern();
  const [rows, liveRows, dogelonHits, shortHits] = await Promise.all([
    Promise.all(
      SHOWS.map(async (show) => {
        try {
          const videos = (await feedEntries(show.channel)).slice(0, 4);
          const video = videos[0];
          if (!video) return keep(show.id);
          let chosen = video;
          let live = false;
          for (const row of videos) {
            if (await broadcasting(row.id, row.published)) {
              chosen = row;
              live = true;
              break;
            }
          }
          return {
            id: show.id,
            label: show.label,
            title: chosen.title,
            embedUrl: embed(chosen.id),
            url: `https://www.youtube.com/watch?v=${chosen.id}`,
            slot: show.slot,
            live,
            published: chosen.published,
          };
        } catch {
          return keep(show.id);
        }
      }),
    ),
    meowStreams().catch(() => null),
    channelSearch("Dogelon Mars").catch(() => null),
    channelSearch("Dogelon Mars #shorts").catch(() => null),
  ]);
  const shows = rows.flatMap((row) => (row ? [row] : []));
  const posted: (AirPick & { published: string })[] = [];
  const stream = liveRows?.[0];
  if (liveRows == null) {
    const held = keep("meow");
    if (held) posted.push({ ...held, published: "" });
  } else if (stream) {
    const live = stream.live || await broadcasting(stream.id, stream.published);
    posted.push({
      id: "meow",
      label: "Meow",
      title: stream.title,
      embedUrl: embed(stream.id),
      url: `https://www.youtube.com/watch?v=${stream.id}`,
      slot: "meow",
      live,
      published: stream.published,
    });
  }
  if (dogelonHits == null) {
    const held = keep("elon");
    if (held) posted.push({ ...held, published: "" });
  } else {
    const update = newestHit(dogelonHits, false);
    if (update && agoMs(update.ago) <= FRESH_MS) {
      posted.push({
        id: "elon",
        label: "Dogelon",
        title: update.title,
        embedUrl: embed(update.id),
        url: `https://www.youtube.com/watch?v=${update.id}`,
        slot: "elon",
        live: false,
        published: new Date(Date.now() - agoMs(update.ago)).toISOString(),
      });
    }
  }
  if (shortHits == null && dogelonHits == null) {
    const held = keep("short");
    if (held) posted.push({ ...held, published: "" });
  } else {
    const short = newestHit([...(shortHits || []), ...(dogelonHits || [])], true);
    if (short && agoMs(short.ago) <= FRESH_MS) {
      posted.push({
        id: "short",
        label: "Short",
        title: short.title,
        embedUrl: embed(short.id),
        url: `https://www.youtube.com/watch?v=${short.id}`,
        slot: "short",
        live: false,
        published: new Date(Date.now() - agoMs(short.ago)).toISOString(),
      });
    }
  }
  const iss = await issVideo();
  const picks: AirPick[] = [
    ...(iss
      ? [{
          id: "nasa",
          label: "NASA",
          title: "Live views from the Space Station",
          embedUrl: embed(iss),
          url: `https://www.youtube.com/watch?v=${iss}`,
          slot: "nasa" as const,
          live: true,
        }]
      : []),
    ...posted.map(({ published: _published, ...pick }) => pick),
    ...shows.map((row) => {
      const { published: _published, ...pick } = row as AirPick & { published?: string };
      return pick;
    }),
  ];
  const data = { featured: pickFeatured([...(shows as (AirPick & { published: string })[]), ...posted], clock), picks };
  if (SHOWS.every((show) => picks.some((pick) => pick.id === show.id))) cache = { at: Date.now(), data };
  return data;
}

export async function spaceflightPick(cards: { net?: string; mission?: string; live?: boolean }[]): Promise<AirPick | null> {
  const mission = cards.find((card) => card.live)?.mission || cards[0]?.mission || "";
  const open = cards.some((card) => {
    if (card.live) return true;
    const ms = Date.parse(card.net || "") - Date.now();
    return Number.isFinite(ms) && ms <= WINDOW_BEFORE && ms >= -WINDOW_AFTER;
  });
  if (!open) return null;
  const key = mission;
  if (sfnCache && sfnCache.key === key && Date.now() - sfnCache.at < 3 * 60 * 1000) return sfnCache.pick;
  let pick: AirPick | null = null;
  try {
    const entries = await feedEntries(SFN_CHANNEL);
    const fresh = entries.filter((row) => {
      const age = Date.now() - Date.parse(row.published);
      return Number.isFinite(age) && age >= 0 && age < 12 * 60 * 60 * 1000;
    });
    const want = mission.toLowerCase().replace(/[^a-z0-9]+/g, "");
    const matched = fresh.find((row) => want && row.title.toLowerCase().replace(/[^a-z0-9]+/g, "").includes(want.slice(0, 8)));
    const video = matched || fresh[0];
    if (video) {
      pick = {
        id: "sfn",
        label: "SF Now",
        title: video.title,
        embedUrl: embed(video.id),
        url: `https://www.youtube.com/watch?v=${video.id}`,
        slot: "sfn",
        live: await broadcasting(video.id, video.published),
      };
    }
  } catch {
    pick = null;
  }
  sfnCache = { at: Date.now(), key, pick };
  return pick;
}
