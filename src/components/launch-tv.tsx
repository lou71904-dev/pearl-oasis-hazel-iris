import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type HlsType from "hls.js";
import { launchFeed } from "@/lib/browser-feed.js";
import { Remote, type Spot, clockOf } from "../lib/tv-remote";
import { type Moment, MOMENTS, playerOf, REEL } from "@/lib/history";

type LaunchCard = {
  id: string;
  provider: string;
  rocket: string;
  mission: string;
  pad: string;
  net: string;
  status: string;
  live: boolean;
  watchUrl: string | null;
  embedUrl: string | null;
  pageUrl: string;
  phase?: string;
  streams?: { label: string; url: string | null; embedUrl: string | null }[];
};

function isHls(url: string) {
  return /\.m3u8|pscp\.tv/.test(url);
}

function canEmbed(url: string) {
  return /youtube\.com|youtube-nocookie\.com|youtu\.be/.test(url) || isHls(url);
}

function shortMission(name: string) {
  const flight = name.match(/starship flight\s+\d+/i);
  if (flight) return flight[0].replace(/\s+/g, " ");
  const inner = name.match(/\(([^)]+)\)/);
  if (inner && /flight|starship/i.test(inner[1])) return inner[1].trim();
  return name.replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+/g, " ").trim();
}

function launchName(card: LaunchCard) {
  const mission = shortMission(card.mission);
  const rocket = card.rocket.replace(/\s+block\s+\d+/i, "").trim();
  if (mission.toLowerCase().startsWith(rocket.toLowerCase())) return mission;
  return `${rocket}, ${mission}`;
}

function launchWhen(card: LaunchCard, short = false) {
  if (card.phase === "docking") return "Docking";
  if (/in flight/i.test(card.status)) return "In flight";
  const ms = Date.parse(card.net) - Date.now();
  if (!Number.isFinite(ms)) return card.status;
  const abs = Math.abs(ms);
  const sign = ms >= 0 ? "-" : "+";
  const total = Math.floor(abs / 1000);
  const dd = Math.floor(total / 86400);
  const hh = Math.floor((total % 86400) / 3600);
  const mm = Math.floor((total % 3600) / 60);
  const ss = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (short) {
    if (dd > 0) return `${dd}d`;
    if (hh > 0) return `${hh}h`;
    return `${pad(mm)}:${pad(ss)}`;
  }
  const clock = `${pad(hh)}:${pad(mm)}:${pad(ss)}`;
  return dd > 0 ? `T${sign}${dd}d ${clock}` : `T${sign}${clock}`;
}

const LAUNCH_MARKS = [
  { id: "24h", ms: 24 * 60 * 60 * 1000, label: "T-24h" },
  { id: "1h", ms: 60 * 60 * 1000, label: "T-1h" },
  { id: "10m", ms: 10 * 60 * 1000, label: "T-10m" },
  { id: "1m", ms: 60 * 1000, label: "T-1m" },
  { id: "0", ms: 0, label: "T-0" },
];
const VIDEO_SLOTS = new Set(["morning", "afternoon", "night", "sfn", "meow", "elon", "short"]);

type NotifyPrefs = { whale: boolean; launch: boolean; video: boolean };

function readNotifyPrefs(): NotifyPrefs {
  const off = { whale: false, launch: false, video: false };
  try {
    const saved = localStorage.getItem("dogelon_notify_prefs");
    if (saved) {
      const raw = JSON.parse(saved) as Partial<NotifyPrefs>;
      return { whale: !!raw.whale, launch: !!raw.launch, video: !!raw.video };
    }
    const master = localStorage.getItem("dogelon_whale_alert") === "1";
    return { whale: master, launch: master, video: master };
  } catch {
    return off;
  }
}

function alertsOn(kind: keyof NotifyPrefs) {
  try {
    if (localStorage.getItem("dogelon_whale_alert") !== "1") return false;
  } catch {
    return false;
  }
  return readNotifyPrefs()[kind];
}

function readSeen(key: string) {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || "[]") as unknown;
    return new Set(Array.isArray(raw) ? raw.filter((row) => typeof row === "string") : []);
  } catch {
    return new Set<string>();
  }
}

function writeSeen(key: string, rows: Set<string>) {
  try {
    localStorage.setItem(key, JSON.stringify([...rows].slice(-60)));
  } catch {
    /* private mode */
  }
}

function showAlert(kind: keyof NotifyPrefs, title: string, body: string, tag: string) {
  if (!alertsOn(kind)) return;
  const banner = document.getElementById("banner");
  if (banner) {
    banner.className = "buy";
    banner.textContent = `${title}  ${body}`;
    banner.style.display = "block";
    const el = banner as HTMLElement & { _hide?: number };
    window.clearTimeout(el._hide);
    el._hide = window.setTimeout(() => {
      banner.style.display = "none";
    }, 6500);
  }
  if (document.visibilityState === "visible") return;
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  try {
    const note = new Notification(title, { body, tag, icon: `${import.meta.env.BASE_URL}favicon.svg` });
    note.onclick = () => {
      window.focus();
      note.close();
    };
    window.setTimeout(() => note.close(), 12000);
  } catch {
    /* the banner already showed */
  }
}

type AirPick = {
  id: string;
  label: string;
  title: string;
  embedUrl: string;
  url: string;
  slot?: string;
  live?: boolean;
};

type LaunchFeed = {
  active: LaunchCard | null;
  next: LaunchCard | null;
  air?: { featured: string; picks: AirPick[]; spacexUrl?: string | null };
};

export function AlertPrefs() {
  const [open, setOpen] = useState(false);
  const [prefs, setPrefs] = useState<NotifyPrefs>(readNotifyPrefs);
  const [blocked, setBlocked] = useState(false);
  const armed = prefs.whale || prefs.launch || prefs.video;

  useEffect(() => {
    const close = (e: PointerEvent) => {
      const t = e.target;
      if (!(t instanceof Element)) return;
      if (t.closest("#alertPrefs") || t.closest("#alertBtn")) return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);

  async function toggle(kind: keyof NotifyPrefs) {
    if (typeof Notification !== "undefined" && Notification.permission === "denied") {
      setBlocked(true);
      return;
    }
    const next = { ...prefs, [kind]: !prefs[kind] };
    if (next[kind] && typeof Notification !== "undefined" && Notification.permission !== "granted") {
      let perm = "denied";
      try {
        perm = await Notification.requestPermission();
      } catch {
        perm = "denied";
      }
      if (perm !== "granted") {
        setBlocked(true);
        return;
      }
    }
    setBlocked(false);
    setPrefs(next);
    try {
      localStorage.setItem("dogelon_notify_prefs", JSON.stringify(next));
      localStorage.setItem("dogelon_whale_alert", next.whale || next.launch || next.video ? "1" : "0");
    } catch {
      /* private mode */
    }
    const sync = (window as Window & { mcSyncAlerts?: (p: NotifyPrefs) => Promise<void> }).mcSyncAlerts;
    if (sync) await sync(next);
  }

  return (
    <>
      <button
        type="button"
        className={`key white btn-alert${armed ? " lit" : ""}`}
        id="alertBtn"
        aria-expanded={open}
        title="Choose whale, launch, and video alerts"
        onClick={() => setOpen((v) => !v)}
      >
        <span>{armed ? "Alerts on" : "Alerts"}</span>
      </button>
      {open ? createPortal(
        <div id="alertPrefs" role="dialog" aria-label="Notification preferences">
          {(
            [
              ["whale", "Whales", "Big buys and sells"],
              ["launch", "Launches", "T-minus countdown"],
              ["video", "Videos", "New shows and lives"],
            ] as const
          ).map(([key, label, hint]) => (
            <button key={key} type="button" aria-pressed={prefs[key]} onClick={() => void toggle(key)}>
              <span>
                {label}
                <small>{hint}</small>
              </span>
              <i className={prefs[key] ? "sw on" : "sw"}>{prefs[key] ? "On" : "Off"}</i>
            </button>
          ))}
          {blocked ? <small className="ap-block">Notifications are blocked in this browser.</small> : null}
        </div>
      , document.querySelector(".mission-shell") ?? document.body) : null}
    </>
  );
}

function HlsVideo({ src, sound, onScreen }: { src: string; sound: boolean; onScreen: (v: HTMLVideoElement) => void }) {
  const ref = useRef<HTMLVideoElement | null>(null);
  const play = `/api/webcast?src=${encodeURIComponent(src)}`;
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    let player: HlsType | null = null, gone = false; onScreen(video);
    const start = () => { video.muted = true; void video.play().catch(() => {}); };
    if (video.canPlayType("application/vnd.apple.mpegurl")) { video.src = play; start(); }
    else void import("hls.js").then(({ default: Hls }) => {
      if (gone || !Hls.isSupported()) return;
      const p = (player = new Hls({ enableWorker: false, startPosition: -1, capLevelToPlayerSize: true, liveSyncDurationCount: 3 }));
      p.loadSource(play); p.attachMedia(video);
      p.on(Hls.Events.MANIFEST_PARSED, start);
      p.on(Hls.Events.ERROR, (_evt, data) => { if (!data.fatal) return; if (data.type === Hls.ErrorTypes.NETWORK_ERROR) p.startLoad(); else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) p.recoverMediaError(); });
    });
    return () => { gone = true; player?.destroy(); };
  }, [play]);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    video.muted = !sound;
    if (sound) void video.play().catch(() => {});
  }, [sound]);
  return <video ref={ref} autoPlay muted playsInline />;
}

export type Page = "off" | "guide" | "show" | "trades" | "biggest" | "venues" | "burns" | "about";
/** Every channel on the set, in dial order. `part` is when that show usually goes out, Eastern time. */
const CHANNELS = [
  { n: 2, id: "nasa", name: "NASA", all: "Live views from space" },
  { n: 3, id: "morning", name: "Altcoin", part: 0 },
  { n: 4, id: "afternoon", name: "Simply", part: 1 },
  { n: 5, id: "night", name: "Wolf", part: 2 },
  { n: 6, id: "meow", name: "Meow", all: "Live streams" },
  { n: 7, id: "elon", name: "Dogelon", all: "Dogelon news" },
  { n: 8, id: "short", name: "Shorts", all: "Dogelon shorts" },
  { n: 9, id: "sfn", name: "SF Now", all: "Spaceflight Now" },
  { n: 10, id: "launch", name: "Launch", all: "" },
  { n: 11, id: "history", name: "History", all: "Moments in space history" },
] as const;
const PARTS = ["Morning", "Afternoon", "Tonight"];
const eastern = (d: Date) => {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "numeric", hourCycle: "h23" }).formatToParts(d), g = (t: string) => p.find((x) => x.type === t)?.value ?? "", h = Number(g("hour"));
  return { day: g("year") + g("month") + g("day"), part: h >= 5 && h < 12 ? 0 : h >= 12 && h < 18 ? 1 : 2 };
};
const thumb = (url: string) => { const id = url.match(/embed\/([\w-]{11})(?:\?|$)/)?.[1]; return id && id !== "live_stream" && id !== "videoseries" ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : ""; };

/** The television. The guide, the shows and the data pages all live on this one screen. */
export function Television({ page, setPage, children }: { page: Page; setPage: (p: Page) => void; children: React.ReactNode }) {
  const list = useRef<HTMLDivElement>(null);
  const onLive = () => setPage("show");
  const [feed, setFeed] = useState<LaunchFeed | null>(null);
  const [hidden, setHidden] = useState(true);
  const [big, setBig] = useState(false), [told, setTold] = useState(""), [banner, setBanner] = useState(0);
  const [chosen, setChosen] = useState<string | null>(null);
  const [past, setPast] = useState<{ i: number; one: Moment | null }>({ i: 0, one: null });
  const [sound, setSound] = useState(false), [level, setLevel] = useState(0);
  const [endedId, setEndedId] = useState<string | null>(null);
  const [, setTick] = useState(0);
  const activeIdRef = useRef<string | null>(null);
  const soundRef = useRef(false), levelRef = useRef(0);
  const watchRef = useRef<string | null>(null);
  const ignoreEndedUntil = useRef(0);
  const held = useRef<AirPick | null>(null), [off, setOff] = useState(false);
  const seenEmbed = useRef<Map<string, string> | null>(null);
  const heldEmbed = useRef<{ id: string; url: string } | null>(null);
  const openedLive = useRef(false);
  const launchCard = useRef<LaunchCard | null>(null);
  const [freshIds, setFreshIds] = useState<string[]>([]);
  activeIdRef.current = feed?.active?.id ?? null;
  launchCard.current = feed?.next || feed?.active || null;

  useEffect(() => {
    if (openedLive.current) return;
    if (!off && feed?.active?.live && isHls(feed.active.embedUrl || "")) {
      openedLive.current = true;
      setHidden(false);
      setChosen("launch");
      onLive();
    }
  }, [feed]);

  useEffect(() => {
    const sent = readSeen("dogelon_launch_marks");
    const timer = window.setInterval(() => {
      const card = launchCard.current;
      if (!card?.net || !alertsOn("launch")) return;
      const remain = Date.parse(card.net) - Date.now();
      if (!Number.isFinite(remain)) return;
      const name = launchName(card);
      let changed = false;
      for (const mark of LAUNCH_MARKS) {
        const key = `${card.id}:${card.net}:${mark.id}`;
        if (sent.has(key)) continue;
        const late = mark.ms - remain;
        if (late < 0) continue;
        sent.add(key);
        changed = true;
        if (late < 90_000) {
          const title = mark.id === "0" ? "Liftoff window" : mark.label;
          showAlert("launch", title, name, `launch-${key}`);
        }
      }
      if (changed) writeSeen("dogelon_launch_marks", sent);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let stop = false;
    const pull = async () => {
      try {
        const data = (await launchFeed()) as LaunchFeed | null;
        if (!data || stop) return;
        if (!stop) setFeed(data);
      } catch {
        /* keep the last card */
      }
    };
    void pull();
    const poll = setInterval(pull, 25_000);
    let tick = 0;
    const arm = () => {
      tick = window.setTimeout(() => {
        setTick((n) => n + 1);
        arm();
      }, 1000 - (Date.now() % 1000));
    };
    arm();
    return () => {
      stop = true;
      clearInterval(poll);
      clearTimeout(tick);
    };
  }, []);

  const remote = useRef<Remote | null>(null), [spot, setSpot] = useState<Spot>({ at: 0, len: 0, paused: false, live: false, ready: false }), [drag, setDrag] = useState<number | null>(null);
  useEffect(() => {
    const r = new Remote(setSpot, (what, text) => {
      if (what === "title") return setTold(text || "");
      // A video that has finished, or will not play here, hands over to the next one.
      if (watchRef.current === "history") return setPast((p) => p.one ? { i: 0, one: MOMENTS[(MOMENTS.findIndex((m) => m.id === p.one!.id) + 1) % MOMENTS.length]! } : { i: p.i + 1, one: null });
      held.current = null;
      // A launch webcast is often split into parts. One part ending is not the flight ending.
      if (watchRef.current === "launch" && Date.now() > ignoreEndedUntil.current) void launchFeed().then((d) => { if (d) setFeed(d as LaunchFeed); }).catch(() => {});
    });
    remote.current = r; return () => r.drop();
  }, []);

  /** Say hello to a player that has just loaded, and set it to the volume on the knob. */
  function armStream(frame: HTMLIFrameElement) {
    ignoreEndedUntil.current = Date.now() + 12_000; const r = remote.current; if (!r) return; r.aim(frame);
    const loud = () => { if (!frame.isConnected) return; r.tell(soundRef.current ? "unMute" : "mute"); if (soundRef.current) r.tell("setVolume", [levelRef.current === 1 ? 35 : 100]); };
    loud(); window.setTimeout(loud, 1500);
  }
  /** The volume knob has three stops: off, low and full. */
  function turnVolume() {
    const n = (level + 1) % 3;
    setLevel(n); levelRef.current = n; soundRef.current = n > 0; setSound(n > 0);
    remote.current?.tell(n ? "unMute" : "mute");
    if (n) remote.current?.tell("setVolume", [n === 1 ? 35 : 100]);
  }

  const live = feed?.active && feed.active.id !== endedId ? feed.active : null;
  if (live?.embedUrl) heldEmbed.current = { id: live.id, url: live.embedUrl };
  const liveEmbed = live?.embedUrl || (live && heldEmbed.current?.id === live.id ? heldEmbed.current.url : null);
  const next = feed?.next && feed.next.id !== endedId ? feed.next : null;
  const launchPick: AirPick | null =
    liveEmbed
      ? {
          id: "launch",
          label: "Launch",
          title: `${live?.rocket || "Launch"} · ${live?.mission || ""}`,
          embedUrl: liveEmbed,
          url: live?.watchUrl || live?.pageUrl || liveEmbed,
          slot: "launch",
          live: true,
        }
      : null;
  const moment = past.one ?? REEL[past.i % REEL.length]!;
  const pastPick: AirPick = { id: "history", label: "History", title: `${moment.year}: ${moment.title}`, embedUrl: playerOf(moment, !past.one), url: `https://www.youtube.com/watch?v=${moment.yt}`, slot: "history", live: false };
  const picks = [launchPick, ...(feed?.air?.picks || []), pastPick].filter((row): row is AirPick => Boolean(row && canEmbed(row.embedUrl)));
  const auto = launchPick ? "launch" : feed?.air?.featured;
  const listed = picks.find((row) => row.id === chosen) || picks.find((row) => row.id === auto) || picks[0];
  // Whatever is playing stays on until it ends or you change the channel. Fresh listings arrive every few seconds and must not cut in.
  if (hidden) held.current = null; else if (listed && (!held.current || listed.id === "history" || held.current.id !== (chosen ?? held.current.id))) held.current = listed;
  const current = hidden ? listed : held.current ?? listed;
  watchRef.current = current?.id ?? null;

  useEffect(() => {
    // Nothing has arrived yet, so nothing can be new yet.
    if (!feed) return;
    const next = new Map<string, string>();
    for (const pick of picks) next.set(pick.id, pick.embedUrl);
    const seen = seenEmbed.current;
    const arrivals: string[] = [];
    if (seen) {
      for (const [id, url] of next) {
        const prev = seen.get(id);
        if (id !== current?.id && (!prev || prev !== url)) arrivals.push(id);
      }
    }
    seenEmbed.current = next;
    if (arrivals.length) {
      setFreshIds((ids) => [...new Set([...ids, ...arrivals])]);
      for (const id of arrivals) {
        const pick = picks.find((row) => row.id === id);
        if (!pick || !VIDEO_SLOTS.has(pick.slot || "")) continue;
        const title = pick.live ? `${pick.label} is live` : `New ${pick.label} video`;
        showAlert("video", title, pick.title, `video-${id}-${pick.embedUrl}`);
      }
    }
  }, [feed, current?.id]);

  const playing = !hidden && !!current, now = new Date(), here = eastern(now);
  const clock = now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const showTitle = playing && told && !current?.live && /videoseries|live_stream/.test(current?.embedUrl ?? "") ? told : current?.title ?? "";
  const channel = CHANNELS.find((c) => c.id === current?.id);
  const osd = () => { setBanner((n) => n + 1); };
  const watch = (id: string) => { setChosen(id); setTold(""); setHidden(false); setOff(false); if (id !== held.current?.id) held.current = null; setFreshIds((ids) => ids.filter((x) => x !== id)); setPage("show"); osd(); };
  /** One click of the channel knob: the next channel with something on it. */
  const turn = (step: number) => {
    const on = CHANNELS.filter((c) => picks.some((p) => p.id === c.id)); if (!on.length) return;
    const i = on.findIndex((c) => c.id === current?.id), n = on[(i + step + on.length) % on.length]!;
    if (page === "show" || playing) watch(n.id); else { setChosen(n.id); setPage("guide"); }
  };
  const poster = current ? thumb(current.embedUrl) : "";
  const replay = (m: Moment | null) => { setPast(m ? { i: 0, one: m } : { i: 0, one: null }); watch("history"); };

  // The listings creep upward by themselves, the way the guide channel did, and stop when you touch them.
  useEffect(() => {
    const el = list.current; if (page !== "guide" || !el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let rest = Date.now() + 5000, dir = 1; const hold = () => { rest = Date.now() + 9000; };
    const t = window.setInterval(() => { if (Date.now() < rest || document.hidden) return; const top = el.scrollHeight - el.clientHeight; if (top <= 1) return; if ((dir > 0 && el.scrollTop >= top - 1) || (dir < 0 && el.scrollTop <= 0)) { dir = -dir; rest = Date.now() + 4000; return; } el.scrollTop += dir; }, 45);
    const ev = ["pointerdown", "pointermove", "wheel", "touchstart", "focusin"] as const; ev.forEach((e) => el.addEventListener(e, hold, { passive: true }));
    return () => { clearInterval(t); ev.forEach((e) => el.removeEventListener(e, hold)); };
  }, [page]);

  const cells = (c: (typeof CHANNELS)[number]) => {
    const pick = picks.find((p) => p.id === c.id), on = pick && playing && current?.id === c.id;
    const cls = (extra = "") => `cell${pick?.live ? " live" : ""}${on ? " on" : ""}${pick && freshIds.includes(pick.id) ? " fresh" : ""}${extra}`;
    const btn = (from: number, span: number, text: string, key = "a") => <button key={key} type="button" className={cls()} style={{ gridColumn: `${from + 2} / span ${span}` }} onClick={() => watch(c.id)}><span>{pick?.live ? <em>Live</em> : pick && freshIds.includes(pick.id) ? <em className="new">New</em> : null}{text}</span></button>;
    const dead = (from: number, span: number, text: string, key = "d") => <div key={key} className="cell dim" style={{ gridColumn: `${from + 2} / span ${span}` }}><span>{text}</span></div>;
    if (c.id === "launch" && !pick) {
      if (!next) return dead(0, 3, "No launch listed yet");
      const at = new Date(next.net), e = eastern(at), time = at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
      if (e.day === here.day && Number.isFinite(at.getTime())) return [...(e.part ? [dead(0, e.part, "", "x")] : []), dead(e.part, 3 - e.part, `${time} ${launchName(next)}`)];
      return dead(0, 3, `${at.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}, ${time}: ${launchName(next)}`);
    }
    if (c.id === "history") return <button type="button" className={cls()} style={{ gridColumn: "2 / span 3" }} onClick={() => replay(null)}><span>Highlights, a minute of each</span></button>;
    if (!pick) return dead(0, 3, "Off the air");
    if (pick.live || !("part" in c) || c.part === 0) return btn(0, 3, pick.title);
    return [dead(0, c.part, here.part < c.part ? "Last show below" : "", "x"), btn(c.part, 3 - c.part, pick.title)].map((x, i) => (i === 0 && here.part < c.part ? btn(0, c.part, "Latest show", "l") : x));
  };

  const lastPage = useRef(page); useEffect(() => { if (lastPage.current !== page) { lastPage.current = page; if (page !== "off") setOff(false); } }, [page]);
  const power = () => { if (off) { setOff(false); setPage("guide"); } else { setOff(true); setHidden(true); setBig(false); } };
  const at = drag ?? spot.at, r = remote.current;
  return (
    <section className={`tvset${big ? " big" : ""}${off ? " dark" : ""}${playing ? " rolling" : ""}`} data-page={page} aria-label="Television">
      <div className="tube">
        <div className="crt">
          <div className="vid">
            {playing ? (isHls(current.embedUrl) ? <HlsVideo src={current.embedUrl} sound={sound} onScreen={(v) => remote.current?.aim(v)} /> : (
              <iframe key={current.embedUrl} src={current.embedUrl} onLoad={(e) => armStream(e.currentTarget)} title={current.title} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen />
            )) : (
              <button type="button" className="poster" disabled={!current} onClick={() => current && watch(current.id)} aria-label={current ? `Watch ${current.title}` : "Nothing on yet"} style={poster ? { backgroundImage: `url(${poster})` } : undefined}>
                {current ? <span>Watch</span> : null}
              </button>
            )}
          </div>
          <div className="guide">
            <div className="now">
              <b>{current ? `${current.live ? "Live" : playing ? "Now" : "Next up"} on ${channel?.name ?? current.label}` : "TV guide"}</b>
              <strong>{showTitle || "Tuning in"}</strong>
              {next ? <span>Launch {/^T/.test(launchWhen(next)) ? "in " + launchWhen(next).replace(/^T-/, "").replace("d ", " days ") : launchWhen(next).toLowerCase()}<br />{launchName(next)}</span> : null}
            </div>
            <div className="list" ref={list} tabIndex={0} aria-label="TV listings">
              <div className="row head"><div className="cell time" suppressHydrationWarning>{clock}</div>{PARTS.map((p, i) => <div key={p} className={`cell${i === here.part ? " nowpart" : ""}`}>{p}</div>)}</div>
              {CHANNELS.filter((c) => c.id !== "sfn" || picks.some((p) => p.id === "sfn")).map((c) => <div className="row" key={c.id}><div className="cell ch">{c.n} {c.name}</div>{cells(c)}</div>)}
              {MOMENTS.map((m) => <div className="row past" key={m.id}><div className="cell ch">{m.year}</div><button type="button" className={`cell${playing && current?.id === "history" && moment.id === m.id ? " on" : ""}`} style={{ gridColumn: "2 / span 3" }} onClick={() => replay(m)}><span>{m.title}</span></button></div>)}
            </div>
          </div>
          {children}
          {playing ? <div className="remote" role="group" aria-label="TV remote">
            <button type="button" onClick={() => r?.skip(-10)} aria-label="Rewind 10 seconds">Rewind</button>
            <button type="button" className="go" onClick={() => r?.toggle()}>{spot.paused ? "Play" : "Pause"}</button>
            <button type="button" onClick={() => r?.skip(10)} aria-label="Fast forward 10 seconds">Forward</button>
            <input type="range" min={0} max={Math.max(1, Math.floor(spot.len))} step={1} value={Math.floor(at)} disabled={!spot.len || spot.live} aria-label="Place in the video" onChange={(e) => setDrag(+e.target.value)} onPointerUp={(e) => { r?.seek(+e.currentTarget.value); setDrag(null); }} onKeyUp={(e) => { r?.seek(+e.currentTarget.value); setDrag(null); }} />
            <span>{spot.live || (current.live && !spot.len) ? "Live" : spot.len ? `${clockOf(at)} / ${clockOf(spot.len)}` : ""}</span>
          </div> : null}
          {off ? <button type="button" className="asleep" onClick={power} aria-label="Turn the TV on"><i key="dot" /></button> : null}
          {banner ? <div className="osd" key={banner}>{channel?.n} {channel?.name}</div> : null}
          <i className="sheen" />
        </div>
      </div>
      <div className="panel">
        <button type="button" className="knob ch" onClick={() => turn(1)} onContextMenu={(e) => { e.preventDefault(); turn(-1); }} aria-label="Next channel"><i style={{ transform: `rotate(${((channel?.n ?? 2) - 2) * 30}deg)` }} /></button>
        <span>Channel</span>
        <button type="button" className="knob vol" onClick={turnVolume} aria-label={`TV volume: ${["off", "low", "full"][level]}`}><i style={{ transform: `rotate(${[-125, 0, 125][level]}deg)` }} /></button>
        <span>{["Volume off", "Volume low", "Volume full"][level]}</span>
        <div className="grille" aria-hidden="true" />
        <button type="button" className={`size power${off ? "" : " lit"}`} onClick={power} aria-pressed={!off}>{off ? "Turn on" : "Turn off"}</button>
        <button type="button" className="size" onClick={() => setBig(!big)} aria-pressed={big}>{big ? "Smaller" : "Bigger"}</button>
      </div>
      <i className="feet" aria-hidden="true" />
    </section>
  );
}
