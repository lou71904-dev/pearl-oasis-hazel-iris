import { useEffect, useRef, useState } from "react";
import type HlsType from "hls.js";
import { launchFeed } from "@/lib/browser-feed.js";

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
      {open ? (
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
      ) : null}
    </>
  );
}

function HlsVideo({ src, sound }: { src: string; sound: boolean }) {
  const ref = useRef<HTMLVideoElement | null>(null);
  const play = `/api/webcast?src=${encodeURIComponent(src)}`;
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    let player: HlsType | null = null, gone = false;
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

/** The television on the desk: a countdown to the next launch, or whatever is on air. */
export function LaunchDock({ onLive }: { onLive: () => void }) {
  const [feed, setFeed] = useState<LaunchFeed | null>(null);
  const [hidden, setHidden] = useState(true);
  const [big, setBig] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const [sound, setSound] = useState(false);
  const [endedId, setEndedId] = useState<string | null>(null);
  const [, setTick] = useState(0);
  const activeIdRef = useRef<string | null>(null);
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const soundRef = useRef(false);
  const watchRef = useRef<string | null>(null);
  const ignoreEndedUntil = useRef(0);
  const seenEmbed = useRef<Map<string, string> | null>(null);
  const heldEmbed = useRef<{ id: string; url: string } | null>(null);
  const openedLive = useRef(false);
  const launchCard = useRef<LaunchCard | null>(null);
  const [freshIds, setFreshIds] = useState<string[]>([]);
  activeIdRef.current = feed?.active?.id ?? null;
  launchCard.current = feed?.next || feed?.active || null;

  useEffect(() => {
    if (openedLive.current) return;
    if (feed?.active?.live && isHls(feed.active.embedUrl || "")) {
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

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      const host = String(e.origin || "");
      if (!/youtube\.com|youtube-nocookie\.com/.test(host)) return;
      let data = e.data;
      if (typeof data === "string") {
        try {
          data = JSON.parse(data);
        } catch {
          return;
        }
      }
      if (data?.event !== "onStateChange" || Number(data.info) !== 0) return;
      if (Date.now() < ignoreEndedUntil.current) return;
      if (watchRef.current !== "launch") return;
      // A launch webcast is often split into parts. One part ending is not the flight ending.
      void launchFeed()
        .then((data) => {
          if (data) setFeed(data as LaunchFeed);
        })
        .catch(() => {});
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  function tellPlayer(func: string, args: unknown[] = []) {
    const frame = frameRef.current;
    if (!frame?.contentWindow) return;
    frame.contentWindow.postMessage(JSON.stringify({ event: "command", func, args }), "*");
  }

  function armStream(frame: HTMLIFrameElement | null) {
    frameRef.current = frame;
    if (!frame?.contentWindow) return;
    ignoreEndedUntil.current = Date.now() + 12_000;
    frame.contentWindow.postMessage(
      JSON.stringify({ event: "listening", id: "mc-launch", channel: "widget" }),
      "*",
    );
    tellPlayer(soundRef.current ? "unMute" : "mute");
  }

  function toggleSound() {
    const next = !soundRef.current;
    soundRef.current = next;
    setSound(next);
    tellPlayer(next ? "unMute" : "mute");
    if (next) tellPlayer("setVolume", [100]);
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
  const picks = [launchPick, ...(feed?.air?.picks || [])].filter((row): row is AirPick => Boolean(row && canEmbed(row.embedUrl)));
  const auto = launchPick ? "launch" : feed?.air?.featured;
  const current = picks.find((row) => row.id === chosen) || picks.find((row) => row.id === auto) || picks[0];
  watchRef.current = current?.id ?? null;

  useEffect(() => {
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

  const playing = !hidden && !!current;
  const latest = !!current && !current.live && VIDEO_SLOTS.has(current.slot || "");
  return (
    <div className={`tv${playing ? " on" : ""}${playing && big ? " big" : ""}`} aria-label="Television">
      <div className="screen">
        <div className="glass">
          {playing ? (
            isHls(current.embedUrl) ? <HlsVideo src={current.embedUrl} sound={sound} /> : (
              <iframe key={current.embedUrl} ref={armStream} src={current.embedUrl} title={current.title} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen />
            )
          ) : next ? (
            <div className="count"><span>{next.provider} from {next.pad}</span><b>{launchWhen(next)}</b><strong>{launchName(next)}</strong></div>
          ) : current ? (
            <div className="count"><span>{current.live ? "Live now" : latest ? "Latest show" : "On air"}</span><strong>{current.title}</strong></div>
          ) : (
            <div className="count idle"><span>No launch on the board yet</span></div>
          )}
          {playing && current.live ? <em>Live</em> : null}
        </div>
      </div>
      <div className="tvkeys">
        {picks.map((pick) => (
          <button key={pick.id} type="button" className={`key small ${pick.live ? "red" : "white"}${playing && pick.id === current?.id ? " lit" : ""}${freshIds.includes(pick.id) ? " fresh" : ""}`}
            onClick={() => { if (playing && pick.id === current?.id) { setHidden(true); setBig(false); return; } setChosen(pick.id); setHidden(false); setFreshIds((ids) => ids.filter((id) => id !== pick.id)); }}>
            <span>{pick.label}</span>
          </button>
        ))}
        {playing ? <button type="button" className={`key small blue${sound ? " lit" : ""}`} onClick={toggleSound} aria-pressed={sound}><span>{sound ? "Mute" : "Unmute"}</span></button> : null}
        {playing ? <button type="button" className={`key small amber${big ? " lit" : ""}`} onClick={() => setBig(!big)} aria-pressed={big}><span>{big ? "Small" : "Big"}</span></button> : null}
        {feed?.air?.spacexUrl ? <a className="tvlink" href={feed.air.spacexUrl} target="_blank" rel="noopener noreferrer">SpaceX</a> : null}
      </div>
    </div>
  );
}
