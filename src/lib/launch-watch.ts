import { readFileSync, writeFileSync } from "node:fs";

export type LaunchCard = {
  id: string;
  provider: "SpaceX" | "NASA";
  rocket: string;
  mission: string;
  pad: string;
  net: string;
  status: string;
  live: boolean;
  watchUrl: string | null;
  embedUrl: string | null;
  pageUrl: string;
  image: string | null;
  phase?: string;
  streams?: { label: string; url: string | null; embedUrl: string | null }[];
};

export type LaunchFeed = {
  active: LaunchCard | null;
  next: LaunchCard | null;
};

const CACHE_IDLE_MS = 8 * 60 * 1000;
const CACHE_SOON_MS = 45 * 1000;
const FILE = "/tmp/dogelon-launches.json";
const OPEN_BEFORE_MS = 30 * 60 * 1000;
const LIFTOFF_GRACE_MS = 20 * 60 * 1000;

type Vid = {
  url?: string;
  title?: string;
  live?: boolean;
  priority?: number;
  type?: { name?: string };
};

type RawLaunch = {
  id?: string;
  name?: string;
  net?: string;
  webcast_live?: boolean;
  status?: { name?: string };
  launch_service_provider?: { name?: string; abbrev?: string };
  mission?: { name?: string };
  rocket?: { configuration?: { name?: string } };
  pad?: { name?: string; location?: { name?: string } };
  vid_urls?: Vid[];
  image?: { thumbnail_url?: string; image_url?: string };
  info_urls?: { url?: string }[];
};

let mem: { at: number; data: LaunchFeed } | null = null;

function providerOf(row: RawLaunch): "SpaceX" | "NASA" | null {
  const blob = `${row.launch_service_provider?.name || ""} ${row.launch_service_provider?.abbrev || ""}`.toLowerCase();
  if (blob.includes("spacex")) return "SpaceX";
  if (blob.includes("nasa") || blob.includes("national aeronautics")) return "NASA";
  return null;
}

const SPACEX_WATCH = "https://www.youtube.com/@SpaceX/live";

function youtubeId(url: string): string | null {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    let id = "";
    if (host === "youtu.be") id = u.pathname.split("/").filter(Boolean)[0] || "";
    else if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
      id = u.searchParams.get("v") || "";
      if (!id) {
        const parts = u.pathname.split("/").filter(Boolean);
        const i = parts.findIndex((p) => p === "embed" || p === "live" || p === "shorts" || p === "v");
        if (i >= 0 && parts[i] !== "live_stream") id = parts[i + 1] || "";
      }
    }
    if (!/^[\w-]{6,20}$/.test(id) || id === "live_stream") return null;
    return id;
  } catch {
    return null;
  }
}

function youtubeEmbed(url: string): string | null {
  const id = youtubeId(url);
  if (!id) return null;
  return `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&mute=1&rel=0&modestbranding=1&enablejsapi=1`;
}

function isOfficialVid(v: Vid): boolean {
  const type = String(v.type?.name || "").toLowerCase();
  if (type.includes("unofficial")) return false;
  if (type.includes("official")) return true;
  return /\bofficial\b/.test(String(v.title || "").toLowerCase());
}

function coverageRank(title: string): number {
  const t = title.toLowerCase();
  if (t.includes("nasaspaceflight") || t.includes("launch stream")) return 40;
  if (t.includes("spaceflight now")) return 32;
  if (t.includes("everyday astronaut")) return 24;
  if (t.includes("space affairs")) return 16;
  return 0;
}

function pickWatch(vids: Vid[]): { watchUrl: string | null; embedUrl: string | null } {
  const rows = vids.filter((v) => v.url);
  const official = rows.find((v) => isOfficialVid(v) && v.url);
  const yts = rows
    .map((v) => ({ v, embed: youtubeEmbed(v.url || "") }))
    .filter((row): row is { v: Vid; embed: string } => Boolean(row.embed));
  yts.sort((a, b) => {
    const score = (row: { v: Vid }) =>
      (row.v.live ? 200 : 0) +
      (isOfficialVid(row.v) ? 120 : 0) +
      coverageRank(row.v.title || "") -
      (row.v.priority || 40);
    return score(b) - score(a);
  });
  // Only embed a real video that is live or an official YouTube upload.
  // The old /embed/live_stream?channel= URL now returns "video unavailable".
  const playable = yts.find((row) => row.v.live || isOfficialVid(row.v));
  return {
    watchUrl: official?.url || playable?.v.url || rows[0]?.url || null,
    embedUrl: playable?.embed || null,
  };
}

function doneStatus(name: string): boolean {
  return /success|fail/.test(name.toLowerCase());
}

function namedFlight(mission: string, pageUrl: string): string {
  const slug = pageUrl.split("/launches/")[1]?.split(/[?#]/)[0] || "";
  const flight = slug.match(/starship-flight-(\d+)/i) || mission.match(/starship flight\s+(\d+)/i);
  if (flight) return `Starship Flight ${flight[1]}`;
  return mission;
}

function toCard(row: RawLaunch, provider: "SpaceX" | "NASA"): LaunchCard | null {
  const net = row.net || "";
  const netMs = Date.parse(net);
  if (!row.id || !Number.isFinite(netMs)) return null;
  const status = row.status?.name || "Scheduled";
  const vids = Array.isArray(row.vid_urls) ? row.vid_urls : [];
  let { watchUrl, embedUrl } = pickWatch(vids);
  const anyVidLive = vids.some((v) => v.live);
  const webcastOn = Boolean(row.webcast_live) || anyVidLive;
  // Library already checked the videos and none are live. "Launch in Flight"
  // can stay up for hours after the webcast has ended — don't keep the player for that.
  const explicitOff = row.webcast_live === false && vids.length > 0 && !anyVidLive;
  const now = Date.now();
  const countdown = now >= netMs - OPEN_BEFORE_MS && now < netMs;
  const justLifted = now >= netMs && now <= netMs + LIFTOFF_GRACE_MS && !explicitOff;
  const live = !doneStatus(status) && (webcastOn || countdown || justLifted);
  if (provider === "SpaceX" && live && !watchUrl) watchUrl = SPACEX_WATCH;
  const info = (row.info_urls || []).map((u) => u.url).find((u) => typeof u === "string" && /^https?:\/\//.test(u));
  const pageUrl =
    info ||
    (provider === "NASA" ? "https://www.nasa.gov/live/" : "https://www.spacex.com/launches");
  const rocket =
    row.rocket?.configuration?.name ||
    String(row.name || provider).split("|")[0].trim() ||
    provider;
  const mission = namedFlight(
    row.mission?.name || String(row.name || "").split("|").slice(1).join("|").trim() || rocket,
    pageUrl,
  );
  const padBits = [row.pad?.name, row.pad?.location?.name].filter(Boolean);
  return {
    id: row.id,
    provider,
    rocket,
    mission,
    pad: padBits.join(" · "),
    net,
    status,
    live,
    watchUrl,
    embedUrl: live ? embedUrl : null,
    pageUrl,
    image: row.image?.thumbnail_url || row.image?.image_url || null,
  };
}

function readFileCache(): LaunchFeed | null {
  try {
    const raw = JSON.parse(readFileSync(FILE, "utf8")) as { at?: number; data?: LaunchFeed };
    if (!raw?.data || !raw.at) return null;
    if (Date.now() - raw.at > 6 * 60 * 60 * 1000) return null;
    return raw.data;
  } catch {
    return null;
  }
}

const SX_TILES = "https://content.spacex.com/api/spacex-website/launches-page-tiles/upcoming";
const SX_TIMES = "https://content.spacex.com/cms-assets/future_missions.json";
const SX_MISSION = "https://content.spacex.com/api/spacex-website/missions/";
const NASA_FEED = "https://www.youtube.com/feeds/videos.xml?channel_id=UCLA_DiR1FfKNvjuUpBHmylQ";
const SPACEX_YT = "https://www.youtube.com/feeds/videos.xml?channel_id=UCtI0Hodo5o5dUb67FeUjDeA";
const STREAM_BEFORE_MS = 70 * 60 * 1000;
const STREAM_AFTER_MS = 90 * 60 * 1000;
const COVERAGE_MS = 20 * 60 * 60 * 1000;

type SxTile = {
  title?: string;
  link?: string;
  correlationId?: string;
  vehicle?: string;
  launchSite?: string;
  launchDate?: string;
  launchTime?: string;
  missionStatus?: string;
  isLive?: boolean;
};

type SxTiming = {
  PrimaryLaunchDate?: { Seconds?: number };
  TZeroLaunchDate?: { Seconds?: number } | null;
  TZeroPaused?: boolean | null;
};

function missionKey(value: string): string {
  return value.toLowerCase().replace(/mission/g, "").replace(/[^a-z0-9]+/g, "");
}

function isoFromSeconds(sec?: number | null): string | null {
  if (!sec || sec < 1_000_000_000) return null;
  return new Date(sec * 1000).toISOString();
}

/** SpaceX's own countdown target. The launch library NET can be a few seconds off. */
async function spacexOfficialNets(): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const headers = { Accept: "application/json", "User-Agent": "DogelonMissionControl/1.0" };
  const [tilesRes, timesRes] = await Promise.all([
    fetch(SX_TILES, { headers, signal: AbortSignal.timeout(6000) }),
    fetch(SX_TIMES, { headers, signal: AbortSignal.timeout(6000) }),
  ]);
  if (!tilesRes.ok || !timesRes.ok) return out;
  const tiles = (await tilesRes.json()) as SxTile[];
  const times = (await timesRes.json()) as Record<string, SxTiming>;
  for (const tile of tiles) {
    const timing = tile.correlationId ? times[tile.correlationId] : undefined;
    const live = !timing?.TZeroPaused ? isoFromSeconds(timing?.TZeroLaunchDate?.Seconds) : null;
    const iso = live || isoFromSeconds(timing?.PrimaryLaunchDate?.Seconds);
    if (!iso || !tile.link) continue;
    out.set(missionKey(tile.link), iso);
    const titleKey = tile.title ? missionKey(tile.title) : "";
    if (titleKey && /\d/.test(titleKey)) out.set(titleKey, iso);
  }
  return out;
}

function flightHoldMs(mission: string): number {
  return /starship/i.test(mission) ? 26 * 60 * 60 * 1000 : STREAM_AFTER_MS;
}

function inStreamWindow(net: string, mission = ""): boolean {
  const ms = Date.parse(net) - Date.now();
  return Number.isFinite(ms) && ms <= STREAM_BEFORE_MS && ms >= -flightHoldMs(mission);
}

function recentMission(net: string): boolean {
  const ms = Date.parse(net) - Date.now();
  return Number.isFinite(ms) && ms <= STREAM_BEFORE_MS && ms >= -COVERAGE_MS;
}

type Webcast = {
  videoId?: string;
  streamingVideoType?: string;
  title?: string | null;
  isFeatured?: boolean | null;
};

type MissionState = {
  phase: string;
  hot: boolean;
  watchUrl: string | null;
};

function phaseOf(title: string, tense?: string | null): string {
  const t = title.toLowerCase();
  if (/dock|arriv|approach|rendezvous/.test(t)) return "docking";
  if (/launch|liftoff/.test(t)) return "launch";
  if (tense === "present") return "docking";
  return "live";
}

function videoScore(title: string, phase: string): number {
  const t = title.toLowerCase();
  if (/trailer/.test(t)) return -1;
  if (phase === "docking") {
    if (/dock|arriv|approach|rendezvous|welcome/.test(t)) return 100;
    if (/conference|briefing|update/.test(t)) return -1;
    if (/launch|liftoff/.test(t)) return 8;
    return 0;
  }
  if (/conference|briefing|update|trailer/.test(t)) return -1;
  if (/launch|liftoff/.test(t)) return 80;
  if (/coast|catch|orbit|ascent|entry|reentr/.test(t)) return 70;
  if (/starlink|crew|starship/.test(t)) return 20;
  return 0;
}

async function youtubeStreams(
  mission: string,
  phase: string,
): Promise<{ label: string; url: string; embedUrl: string }[]> {
  const key = missionKey(mission);
  if (key.length < 4) return [];
  const cached = streamCache.get(key + phase);
  if (cached && Date.now() - cached.at < 60_000) return cached.rows;
  const headers = { Accept: "application/atom+xml", "User-Agent": "DogelonMissionControl/1.0" };
  const out: { label: string; url: string; embedUrl: string }[] = [];
  for (const [label, url] of [
    ["NASA", NASA_FEED],
    ["SpaceX", SPACEX_YT],
  ] as const) {
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(5000) });
      if (!res.ok) continue;
      const xml = await res.text();
      const ranked: { score: number; title: string; id: string; published: string }[] = [];
      for (const entry of [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].slice(0, 8)) {
        const block = entry[1];
        const title = (block.match(/<title>([^<]*)<\/title>/) || [])[1] || "";
        const id = (block.match(/<yt:videoId>([\w-]{6,20})<\/yt:videoId>/) || [])[1] || "";
        const published = (block.match(/<published>([^<]*)<\/published>/) || [])[1] || "";
        if (!id) continue;
        const titleKey = missionKey(title);
        const group = mission.match(/(\d+)\s*-\s*(\d+)/);
        const sameFlight = group
          ? title.includes(`${group[1]}-${group[2]}`) || titleKey.includes(`${group[1]}${group[2]}`)
          : false;
        const named = titleKey.includes(key) || (key.length > 8 && key.includes(titleKey));
        if (!sameFlight && !named) continue;
        const score = videoScore(title, phase);
        if (score < 0) continue;
        if (score < 20 && !sameFlight) continue;
        ranked.push({ score, title, id, published });
      }
      ranked.sort((a, b) => b.score - a.score);
      let best: { score: number; title: string; id: string; published: string } | null = null;
      for (const row of ranked) {
        if (await broadcastOver(row.id, row.published)) continue;
        best = row;
        break;
      }
      if (!best) {
        for (const entry of [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].slice(0, 6)) {
          const block = entry[1];
          const title = (block.match(/<title>([^<]*)<\/title>/) || [])[1] || "";
          const id = (block.match(/<yt:videoId>([\w-]{6,20})<\/yt:videoId>/) || [])[1] || "";
          const published = (block.match(/<published>([^<]*)<\/published>/) || [])[1] || "";
          const age = Date.now() - Date.parse(published);
          if (!id || !(age >= 0 && age < 6 * 60 * 60 * 1000)) continue;
          if (!/launch|liftoff|starlink|crew|artemis|dock|falcon|dragon|starship|coast|catch/i.test(title)) continue;
          if (!(await isBroadcasting(id))) continue;
          best = { score: 30, title, id, published };
          break;
        }
      }
      if (!best) continue;
      const watch = `https://www.youtube.com/watch?v=${best.id}`;
      const embed = youtubeEmbed(watch);
      if (embed) out.push({ label, url: watch, embedUrl: embed });
    } catch {
      /* try the other channel */
    }
  }
  streamCache.set(key + phase, { at: Date.now(), rows: out });
  return out;
}

const streamCache = new Map<string, { at: number; rows: { label: string; url: string; embedUrl: string }[] }>();
const replayCache = new Map<string, { at: number; over: boolean }>();

const YT_PAGE = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
  "Accept-Language": "en",
  Cookie: "SOCS=CAISNQgDEitib3FfaWRlbnRpdHlmcm9udGVuZHVpc2VydmVyXzIwMjQwODI4LjA3X3AxGgJlbiACGgYIgLy_vgY",
};

async function isBroadcasting(id: string): Promise<boolean> {
  try {
    const res = await fetch(`https://www.youtube.com/watch?v=${id}&hl=en`, {
      headers: YT_PAGE,
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return false;
    const html = await res.text();
    return /"isLive"\s*:\s*true/.test(html) && /watching now/i.test(html);
  } catch {
    return false;
  }
}

/** A finished webcast stays on the channel. Only keep it while it is actually broadcasting. */
async function broadcastOver(id: string, published: string): Promise<boolean> {
  const hit = replayCache.get(id);
  if (hit && Date.now() - hit.at < 3 * 60 * 1000) return hit.over;
  const age = Date.now() - Date.parse(published);
  if (Number.isFinite(age) && age > 30 * 60 * 60 * 1000) {
    replayCache.set(id, { at: Date.now(), over: true });
    return true;
  }
  let over = false;
  try {
    const res = await fetch(`https://www.youtube.com/watch?v=${id}&hl=en`, {
      headers: YT_PAGE,
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const html = await res.text();
      const live = /"isLive"\s*:\s*true/.test(html) && /watching now/i.test(html);
      if (live) over = false;
      else if (/"isLive"\s*:\s*false/.test(html) && Number.isFinite(age) && age > 3 * 60 * 60 * 1000) over = true;
    }
  } catch {
    /* age rule stands */
  }
  replayCache.set(id, { at: Date.now(), over });
  return over;
}

async function missionState(link: string): Promise<MissionState | null> {
  try {
    const res = await fetch(`${SX_MISSION}${encodeURIComponent(link)}`, {
      headers: { Accept: "application/json", "User-Agent": "DogelonMissionControl/1.0" },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as {
      toTheIssTense?: string | null;
      webcasts?: Webcast[];
    };
    const casts = (body.webcasts || []).filter((row) => row.videoId);
    const featured = casts.find((row) => row.isFeatured) || casts[casts.length - 1];
    if (!featured?.videoId) return null;
    const phase = phaseOf(featured.title || "", body.toTheIssTense);
    const hot = Boolean(featured.isFeatured) || body.toTheIssTense === "present";
    const watchUrl =
      featured.streamingVideoType === "x-live-studio"
        ? `https://x.com/i/broadcasts/${featured.videoId}`
        : `https://www.spacex.com/launches/${link}`;
    return { phase, hot, watchUrl };
  } catch {
    return null;
  }
}

let hlsCache: { at: number; id: string; url: string | null } | null = null;

/** Official SpaceX webcasts play from X. Pull the public live playlist off the broadcast page. */
async function officialHls(card: LaunchCard): Promise<string | null> {
  if (card.provider !== "SpaceX") return null;
  const slug = String(card.pageUrl || "").split("/launches/")[1]?.split(/[?#]/)[0] || "";
  if (!slug) return null;
  const state = await missionState(slug);
  const id = state?.watchUrl?.match(/\/broadcasts\/([A-Za-z0-9]+)/)?.[1];
  if (!id) return null;
  if (hlsCache && hlsCache.id === id && Date.now() - hlsCache.at < 45_000) return hlsCache.url;
  let url: string | null = null;
  try {
    const res = await fetch(`https://x.com/i/broadcasts/${id}`, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
        "Accept-Language": "en",
      },
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const html = await res.text();
      url = html.match(/https:\/\/prod-fastly[^"'\\\s]+master_dynamic_delta\.m3u8\?type=live/)?.[0] || null;
    }
  } catch {
    url = hlsCache?.id === id ? hlsCache.url : null;
  }
  hlsCache = { at: Date.now(), id, url };
  if (url && state?.watchUrl) card.watchUrl = state.watchUrl;
  return url;
}

let broadcastCache: { at: number; key: string; watch: { url: string; embedUrl: string | null } | null } | null = null;

/** SpaceX webcasts are on X now. The old YouTube /embed/live_stream channel URL is dead. */
export async function spacexWebcast(pageUrl: string | null | undefined): Promise<{ url: string; embedUrl: string | null } | null> {
  const link = String(pageUrl || "").split("/launches/")[1]?.split(/[?#]/)[0];
  if (!link) return null;
  if (broadcastCache && broadcastCache.key === link && Date.now() - broadcastCache.at < 120_000) return broadcastCache.watch;
  const state = await missionState(link);
  const watchUrl = state?.watchUrl || "";
  const broadcast = watchUrl.match(/\/broadcasts\/([A-Za-z0-9]+)/);
  let watch: { url: string; embedUrl: string | null } | null = null;
  if (broadcast) watch = { url: `https://x.com/i/broadcasts/${broadcast[1]}`, embedUrl: null };
  else {
    const embed = youtubeEmbed(watchUrl);
    if (embed) watch = { url: watchUrl, embedUrl: embed };
  }
  broadcastCache = { at: Date.now(), key: link, watch };
  return watch;
}

/** Recent flights come from a small list, not SpaceX's full catalog. */
let tileCache: { at: number; tiles: SxTile[] } | null = null;

function slugGuess(name: string): string | null {
  const mission = name.split("|").slice(1).join(" ").replace(/\([^)]*\)/g, "").trim();
  if (!mission) return null;
  const starlink = mission.match(/starlink\s+group\s+(\d+)\s*-\s*(\d+)/i);
  if (starlink) return `sl-${starlink[1]}-${starlink[2]}`;
  if (/starship/i.test(name)) {
    const flight = mission.match(/flight\s+(\d+)/i);
    if (flight) return `starship-flight-${flight[1]}`;
  }
  const slug = mission.toLowerCase().replace(/[^a-z0-9]+/g, "");
  return slug || null;
}

async function recentFlights(headers: Record<string, string>): Promise<SxTile[]> {
  const res = await fetch(
    "https://ll.thespacedevs.com/2.3.0/launches/previous/?limit=6&mode=list&search=SpaceX",
    { headers, signal: AbortSignal.timeout(5000) },
  );
  if (!res.ok) return [];
  const body = (await res.json()) as { results?: { name?: string; net?: string }[] };
  const cutoff = Date.now() - 36 * 60 * 60 * 1000;
  const tiles: SxTile[] = [];
  for (const row of body.results || []) {
    const net = row.net || "";
    const link = row.name ? slugGuess(row.name) : null;
    if (!link || Date.parse(net) < cutoff) continue;
    const mission = row.name!.split("|").slice(1).join(" ").replace(/\([^)]*\)/g, "").trim();
    tiles.push({
      title: mission || link,
      link,
      launchDate: net.slice(0, 10),
      missionStatus: "in-progress",
      vehicle: (row.name || "").split("|")[0].replace(/block\s+\d+/i, "").trim() || "Falcon 9",
    });
  }
  return tiles;
}

async function coverageTiles(): Promise<SxTile[]> {
  if (tileCache && Date.now() - tileCache.at < 60_000) return tileCache.tiles;
  const headers = { Accept: "application/json", "User-Agent": "DogelonMissionControl/1.0" };
  const [upRes, recent] = await Promise.all([
    fetch(SX_TILES, { headers, signal: AbortSignal.timeout(6000) }),
    recentFlights(headers).catch(() => [] as SxTile[]),
  ]);
  const upcoming = upRes.ok ? ((await upRes.json()) as SxTile[]) : [];
  const map = new Map<string, SxTile>();
  for (const tile of recent) {
    if (tile.link) map.set(tile.link, tile);
  }
  for (const tile of upcoming) {
    if (tile.link) map.set(tile.link, { ...map.get(tile.link), ...tile });
  }
  const tiles = [...map.values()];
  tileCache = { at: Date.now(), tiles };
  return tiles;
}

async function spacexOnlyFeed(): Promise<LaunchFeed> {
  const headers = { Accept: "application/json", "User-Agent": "DogelonMissionControl/1.0" };
  const [tiles, timesRes] = await Promise.all([
    coverageTiles(),
    fetch(SX_TIMES, { headers, signal: AbortSignal.timeout(6000) }),
  ]);
  const times = timesRes.ok ? ((await timesRes.json()) as Record<string, SxTiming>) : {};
  const cards: LaunchCard[] = [];
  for (const tile of tiles) {
    const timing = tile.correlationId ? times[tile.correlationId] : undefined;
    const net =
      (!timing?.TZeroPaused ? isoFromSeconds(timing?.TZeroLaunchDate?.Seconds) : null) ||
      isoFromSeconds(timing?.PrimaryLaunchDate?.Seconds) ||
      (tile.launchDate ? `${tile.launchDate}T12:00:00Z` : null);
    if (!net || !tile.link) continue;
    const when = Date.parse(net);
    const flying = tile.missionStatus === "in-progress";
    const upcoming = Number.isFinite(when) && when > Date.now();
    if (!flying && !upcoming && !recentMission(net)) continue;
    const mission = String(tile.title || tile.link).replace(/\s+mission$/i, "");
    const state = flying || inStreamWindow(net, mission) ? await missionState(tile.link) : null;
    const windowOpen = Boolean(tile.isLive) || inStreamWindow(net, mission);
    const stillOn =
      windowOpen ||
      (Boolean(state?.hot) &&
        (await youtubeStreams(mission, state?.phase || "live")).length > 0);
    if (!stillOn && !upcoming) continue;
    const phase = stillOn ? state?.phase : undefined;
    cards.push({
      id: tile.correlationId || tile.link,
      provider: "SpaceX",
      rocket: phase === "docking" ? "Dragon" : tile.vehicle || "Falcon 9",
      mission: phase === "docking" ? `${mission} docking` : mission,
      pad: phase === "docking" ? "Space Station" : tile.launchSite || "",
      net,
      status: stillOn ? (phase === "docking" ? "Docking" : "Go for Launch") : "Scheduled",
      live: stillOn,
      watchUrl: state?.watchUrl || `https://www.spacex.com/launches/${tile.link}`,
      embedUrl: null,
      pageUrl: `https://www.spacex.com/launches/${tile.link}`,
      image: null,
      phase,
    });
  }
  cards.sort((a, b) => Date.parse(a.net) - Date.parse(b.net));
  const active = cards.find((c) => c.live) || null;
  const next = cards.find((c) => !active || c.id !== active.id) || null;
  return { active, next };
}

async function ensureEmbed(data: LaunchFeed): Promise<LaunchFeed> {
  for (const card of [data.active, data.next]) {
    if (!card?.live) continue;
    const found = await youtubeStreams(card.mission.replace(/ docking$/i, ""), card.phase || "launch");
    if (!found.length) continue;
    const nasa = found.find((row) => row.label === "NASA");
    const primary = card.phase === "docking" ? nasa || found[0] : found[0];
    card.embedUrl = primary.embedUrl;
    card.streams = [
      ...found.map((row) => ({ label: row.label, url: row.url, embedUrl: row.embedUrl })),
      ...(card.watchUrl && !/youtube\.com|youtu\.be/.test(card.watchUrl)
        ? [{ label: "SpaceX", url: card.watchUrl, embedUrl: null }]
        : []),
    ];
  }
  return data;
}

function officialNet(card: LaunchCard, nets: Map<string, string>): string | null {
  const want = new Set<string>();
  const group = card.mission.match(/starlink\s+group\s+(\d+)\s*-\s*(\d+)/i);
  if (group) want.add(`sl${group[1]}${group[2]}`);
  const ussf = card.mission.match(/ussf[-\s]?(\d+)/i);
  if (ussf) want.add(`ussf${ussf[1]}`);
  for (const key of [missionKey(card.mission), missionKey(card.pageUrl || "")]) {
    if (key.length >= 4) want.add(key);
  }
  for (const key of want) {
    const exact = nets.get(key);
    if (exact) return exact;
  }
  return null;
}

async function fetchUpcoming(): Promise<LaunchFeed> {
  const res = await fetch(
    "https://ll.thespacedevs.com/2.3.0/launches/upcoming/?limit=30&mode=detailed",
    {
      headers: {
        Accept: "application/json",
        "User-Agent": "DogelonMissionControl/1.0",
      },
      signal: AbortSignal.timeout(9000),
    },
  );
  if (!res.ok) throw new Error(`launch library ${res.status}`);
  const body = (await res.json()) as { results?: RawLaunch[] };
  const cards = (body.results || [])
    .map((row) => {
      const provider = providerOf(row);
      return provider ? toCard(row, provider) : null;
    })
    .filter((row): row is LaunchCard => Boolean(row))
    .sort((a, b) => Date.parse(a.net) - Date.parse(b.net));
  const active = cards.find((c) => c.live) || null;
  const next =
    cards.find((c) => {
      if (active && c.id === active.id) return false;
      if (doneStatus(c.status)) return false;
      const net = Date.parse(c.net);
      if (active) return net > Date.parse(active.net);
      return net > Date.now() - LIFTOFF_GRACE_MS;
    }) || null;
  return { active, next };
}

function cacheMs(data: LaunchFeed): number {
  if (data.active) return CACHE_SOON_MS;
  const net = data.next ? Date.parse(data.next.net) : NaN;
  if (Number.isFinite(net) && net - Date.now() < 6 * 60 * 60 * 1000) return CACHE_SOON_MS;
  return CACHE_IDLE_MS;
}

let sxNets: { at: number; nets: Map<string, string> } | null = null;

async function alignFeed(data: LaunchFeed): Promise<LaunchFeed> {
  const cards = [data.active, data.next].filter((c): c is LaunchCard => Boolean(c));
  if (!cards.some((c) => c.provider === "SpaceX")) return data;
  try {
    if (!sxNets || Date.now() - sxNets.at > 20_000) {
      const nets = await spacexOfficialNets();
      if (nets.size) sxNets = { at: Date.now(), nets };
    }
    const nets = sxNets?.nets;
    if (!nets?.size) return data;
    for (const card of cards) {
      if (card.provider !== "SpaceX") continue;
      const iso = officialNet(card, nets);
      if (iso) {
        const shift = Math.abs(Date.parse(iso) - Date.parse(card.net));
        if (Number.isFinite(shift) && shift < 72 * 60 * 60 * 1000) card.net = iso;
      }
    }
  } catch {
    /* keep the library NET */
  }
  return data;
}

export async function getLaunchFeed(): Promise<LaunchFeed> {
  let data: LaunchFeed | null = null;
  if (mem && mem.data.active?.live && Date.now() - mem.at < cacheMs(mem.data)) data = mem.data;
  else {
    try {
      data = await fetchUpcoming();
      mem = { at: Date.now(), data };
      try {
        writeFileSync(FILE, JSON.stringify(mem));
      } catch {
        /* tmp is optional */
      }
    } catch (err) {
      console.warn("[launch] fetch failed", err);
      data = null;
    }
  }
  if (!data?.active?.live) {
    try {
      const sx = await spacexOnlyFeed();
      const sooner = (a: LaunchCard | null | undefined, b: LaunchCard | null | undefined) => {
        if (!a) return b || null;
        if (!b) return a;
        return Date.parse(a.net) <= Date.parse(b.net) ? a : b;
      };
      if (sx.active?.live) data = { active: sx.active, next: sooner(data?.next, sx.next) };
      else if (sx.next) data = { active: data?.active || null, next: sooner(data?.next, sx.next) };
      else if (!data?.active && !data?.next) data = sx;
    } catch (err) {
      console.warn("[launch] spacex fallback failed", err);
      data = data || mem?.data || readFileCache() || { active: null, next: null };
    }
  }
  if (data?.active || data?.next) {
    mem = { at: Date.now(), data };
    try {
      writeFileSync(FILE, JSON.stringify(mem));
    } catch {
      /* tmp is optional */
    }
  }
  data = await alignFeed(data || { active: null, next: null });
  if (data.active?.live) {
    const hls = await officialHls(data.active).catch(() => null);
    if (hls) {
      data.active.embedUrl = hls;
      data.active.streams = [
        { label: "SpaceX", url: data.active.watchUrl, embedUrl: hls },
      ];
      return data;
    }
  }
  if (data.active?.live && !data.active.embedUrl) return ensureEmbed(data);
  return data;
}
