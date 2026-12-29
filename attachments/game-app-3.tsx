import { useEffect, useRef, useState } from "react";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { createRally, type Action, type NetGo, type NetItem, type NetPack, type NetPose, type RallyHandle } from "@/game/rally";
import { startSpike3d } from "@/game/spike3d";
import * as Sfx from "@/game/audio";
import { ITEM_LABEL, TRACKS, type ItemId, type Mode, type PlayMode, type UiSnap } from "@/game/types";
import { useP2PRoom } from "@/lib/multiplayer/use-p2p-room";
import { listScores, submitScore, type ScoreRow } from "@/game/scores";
import { addLocalScore, guestName, listLocalScores, loadGuestName, loadGuestStats, recordGuestFinish, saveGuestName } from "@/game/guest";

const SHIPS = [
  { id: "dogelon", name: "Dogelon", src: "/sprites/ship-dogelon.png", color: "#e24b3a" },
  { id: "elon", name: "Elon", src: "/sprites/ship-elon.png", color: "#c9a227" },
  { id: "saylor", name: "Saylor", src: "/sprites/ship-saylor.png", color: "#e07a28" },
  { id: "vitalik", name: "Vitalik", src: "/sprites/ship-vitalik.png", color: "#7b6cff" },
  { id: "jelly", name: "Jelly", src: "/sprites/ship-jelly.png", color: "#6ec8e8" },
  { id: "crab", name: "Crab", src: "/sprites/ship-crab.png", color: "#ff6a2a" },
  { id: "moth", name: "Moth", src: "/sprites/ship-moth.png", color: "#ff4dd2" },
  { id: "cactus", name: "Cactus", src: "/sprites/ship-cactus.png", color: "#5cb88a" },
] as const;

const PACK = SHIPS;

function ItemIcon({ item }: { item: ItemId }) {
  const src: Partial<Record<ItemId, string>> = {
    magnet: "/sprites/item-magnet.png?v=1",
    laser: "/sprites/item-laser.png?v=1",
    bone: "/sprites/item-bone.png?v=1",
    bark: "/sprites/item-bark.png?v=1",
  };
  const url = src[item];
  if (!url) return null;
  return <img src={url} alt="" className="h-10 w-auto max-w-[4.5rem] object-contain" />;
}

function loadSprite() {
  try {
    const s = localStorage.getItem("drr-sprite");
    if (s && SHIPS.some((x) => x.id === s)) return s;
  } catch {
    /* ignore */
  }
  return "dogelon";
}

const EMPTY: UiSnap = {
  mode: "title",
  place: 8,
  lap: 1,
  laps: 3,
  time: 0,
  best: null,
  coins: 0,
  item: null,
  spinning: false,
  itemLeft: 0,
  speed: 0,
  maxSpeed: 1,
  surface: "normal",
  announcement: "",
  muted: false,
  drifting: false,
  results: [],
  playerName: "Dogelon",
  aim: "fwd",
  trackId: "highway",
  trackName: "Space Highway",
  playMode: "gp",
  coinsTotal: 0,
  itemsOn: true,
  rocksOn: true,
  difficulty: "normal",
  timeLeft: 0,
  online: false,
  hyper: false,
  hyperHave: 0,
  hyperNeed: 169,
  cupRound: 0,
  cupTotal: 3,
  cupPts: 0,
  cupDone: false,
  finished: false,
};

function fmt(t: number) {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, "0")}`;
}

function showName(n?: string | null, fallback = "Dogelon") {
  const s = (n ?? "").replace(/[^\w\s.\-]/g, "").trim();
  if (!s || /^guest$/i.test(s) || /^you$/i.test(s) || /^p-/.test(s) || /^rival$/i.test(s)) return fallback;
  return s;
}

function mergeBoard(trackId: string, playMode: PlayMode, remote: ScoreRow[]): ScoreRow[] {
  const local = listLocalScores(trackId, playMode).map((r) => ({
    id: r.id,
    name: showName(r.name),
    timeSec: r.timeSec,
    coins: r.coins,
  }));
  const seen = new Set<string>();
  const out: ScoreRow[] = [];
  for (const row of [...local, ...remote]) {
    const named = { ...row, name: showName(row.name) };
    const k = `${named.name}|${named.timeSec.toFixed(2)}|${named.coins}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(named);
  }
  if (playMode === "coins") out.sort((a, b) => b.coins - a.coins || a.timeSec - b.timeSec);
  else out.sort((a, b) => a.timeSec - b.timeSec);
  return out.slice(0, 12);
}

function ordinal(n: number) {
  if (n === 1) return "1st";
  if (n === 2) return "2nd";
  if (n === 3) return "3rd";
  return `${n}th`;
}


/** Display-layer remap for Mode-7 slam popups (does not touch rally timing). */
function mapAnnouncement(raw: string): { text: string; variant: string } {
  const s = raw.trim();
  if (!s) return { text: "", variant: "default" };
  const lower = s.toLowerCase();
  if (lower === "boost") return { text: "BOOST", variant: "boost" };
  if (lower === "turbo") return { text: "DRIFT TURBO", variant: "turbo" };
  if (lower === "mini-turbo") return { text: "MINI TURBO", variant: "mini" };
  if (lower === "hyper") return { text: "HYPERSPEED", variant: "hyper" };
  if (lower === "shield") return { text: "SHIELD", variant: "shield" };
  if (lower === "shield broke") return { text: "SHIELD BROKE", variant: "shield" };
  if (lower === "finish") return { text: "FINISH", variant: "finish" };
  if (lower === "go") return { text: "GO", variant: "go" };
  if (/^lap\s+\d+/i.test(s)) return { text: s.toUpperCase(), variant: "lap" };
  return { text: s.toUpperCase(), variant: "default" };
}

function ItemFace({ item, spinning, compact, left }: { item: ItemId | null; spinning: boolean; compact?: boolean; left?: number }) {
  if (spinning) return <p className="text-sm font-medium">...</p>;
  if (!item) return <p className="text-sm font-medium">{compact ? "Item" : "—"}</p>;
  const hasIcon = item === "magnet" || item === "laser" || item === "bone" || item === "bark";
  if (hasIcon) {
    return (
      <div className="flex flex-col items-center gap-0.5">
        <ItemIcon item={item} />
        <p className="text-[10px] font-medium tracking-wide uppercase">
          {ITEM_LABEL[item]}
          {item === "laser" && left != null && left > 0 ? ` ×${left}` : ""}
          {item === "bone" && left != null && left > 0 ? ` ×${left}` : ""}
        </p>
      </div>
    );
  }
  return <p className="text-sm font-medium">{ITEM_LABEL[item]}</p>;
}

export function GameApp() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<RallyHandle | null>(null);
  const [ui, setUi] = useState<UiSnap>(EMPTY);
  const [lobby, setLobby] = useState(false);
  const [mpOn, setMpOn] = useState(false);
  const [mpCode, setMpCode] = useState("rally");
  const netFire = useRef<(() => void) | null>(null);
  const rotateWhy = useRef<"solo" | "host" | "guest">("solo");
  const [board, setBoard] = useState(false);
  const [rows, setRows] = useState<ScoreRow[]>([]);
  const posted = useRef(false);
  const [racerName, setRacerName] = useState(loadGuestName);
  const [shipId, setShipId] = useState(loadSprite);
  const [peerPicks, setPeerPicks] = useState<Record<string, { name: string; sprite: string }>>({});
  const [guestStats, setGuestStats] = useState(loadGuestStats);
  const [menuOpen, setMenuOpen] = useState(false);
  const [spike3d, setSpike3d] = useState(false);
  const spikeHostRef = useRef<HTMLDivElement>(null);
  const [touch, setTouch] = useState(false);
  const [waitRotate, setWaitRotate] = useState(false);
  const [portrait, setPortrait] = useState(false);
  const [mpHost, setMpHost] = useState(true);
  const [mpAi, setMpAi] = useState(true);
  const steerLayer = useRef<HTMLDivElement>(null);
  const { user } = useCurrentUserState();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const g = createRally(canvas, setUi);
    gameRef.current = g;
    const ship = SHIPS.find((s) => s.id === shipId);
    g.setSprite(shipId, ship?.color);
    return () => {
      g.destroy();
      gameRef.current = null;
    };
  }, []);

  useEffect(() => {
    const ship = SHIPS.find((s) => s.id === shipId)?.name ?? "Dogelon";
    const n = guestName(racerName.trim() || user?.displayName) || ship;
    gameRef.current?.setPlayerName(n);
  }, [racerName, user?.displayName, shipId]);

  useEffect(() => {
    const ship = SHIPS.find((s) => s.id === shipId);
    gameRef.current?.setSprite(shipId, ship?.color);
    try {
      localStorage.setItem("drr-sprite", shipId);
    } catch {
      /* ignore */
    }
  }, [shipId]);

  useEffect(() => {
    const onFirst = () => {
      Sfx.unlockAudio();
      Sfx.startBed("title");
      window.removeEventListener("pointerdown", onFirst);
      window.removeEventListener("keydown", onFirst);
    };
    window.addEventListener("pointerdown", onFirst);
    window.addEventListener("keydown", onFirst);
    return () => {
      window.removeEventListener("pointerdown", onFirst);
      window.removeEventListener("keydown", onFirst);
    };
  }, []);

  useEffect(() => {
    if (ui.mode === "race" || ui.mode === "countdown" || ui.mode === "results") setMenuOpen(false);
  }, [ui.mode]);

  const openMenu = () => {
    Sfx.unlockAudio();
    Sfx.startBed("title");
    setMenuOpen(true);
  };
  const quitMenu = () => {
    gameRef.current?.toTitle();
    setMenuOpen(true);
  };

  useEffect(() => {
    if (ui.mode !== "title" || menuOpen || spike3d) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space" || e.code === "Enter") {
        e.preventDefault();
        openMenu();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ui.mode, menuOpen, spike3d]);

  useEffect(() => {
    if (spike3d) {
      const onKey = (e: KeyboardEvent) => {
        if (e.code === "Escape") {
          e.preventDefault();
          setSpike3d(false);
        }
      };
      window.addEventListener("keydown", onKey);
      return () => window.removeEventListener("keydown", onKey);
    }
    if (ui.mode !== "title" || !menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ui.mode, menuOpen, spike3d]);

  useEffect(() => {
    if (!spike3d) return;
    const host = spikeHostRef.current;
    if (!host) return;
    const handle = startSpike3d(host);
    const onExit = () => setSpike3d(false);
    host.addEventListener("spike3d-exit", onExit);
    return () => {
      host.removeEventListener("spike3d-exit", onExit);
      handle.dispose();
    };
  }, [spike3d]);

  useEffect(() => {
    const mq = window.matchMedia("(pointer: coarse), (max-width: 900px)");
    const sync = () =>
      setTouch(window.matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    const sync = () => setPortrait(window.innerHeight > window.innerWidth + 48);
    sync();
    window.addEventListener("resize", sync);
    window.addEventListener("orientationchange", sync);
    return () => {
      window.removeEventListener("resize", sync);
      window.removeEventListener("orientationchange", sync);
    };
  }, []);

  const racing = ui.mode === "race" || ui.mode === "countdown";
  const keepAwake = racing || ui.mode === "pause";
  useEffect(() => {
    gameRef.current?.setAutoAccel(false);
  }, [racing]);

  useEffect(() => {
    if (!keepAwake || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let dead = false;
    const grab = () => {
      if (dead || document.visibilityState !== "visible") return;
      navigator.wakeLock
        .request("screen")
        .then((s) => {
          if (dead) {
            void s.release();
            return;
          }
          lock = s;
        })
        .catch(() => {});
    };
    grab();
    document.addEventListener("visibilitychange", grab);
    return () => {
      dead = true;
      document.removeEventListener("visibilitychange", grab);
      void lock?.release();
    };
  }, [keepAwake]);

  useEffect(() => {
    if (waitRotate && !portrait) {
      setWaitRotate(false);
      if (rotateWhy.current === "host") netFire.current?.();
      else if (rotateWhy.current === "solo") gameRef.current?.startRace();
    }
  }, [waitRotate, portrait]);

  const start = () => {
    const typed = saveGuestName(racerName);
    const n = typed || SHIPS.find((s) => s.id === shipId)?.name || "Dogelon";
    setRacerName(typed);
    gameRef.current?.setPlayerName(n);
    if (mpOn) {
      if (!mpHost || gameRef.current?.isNetGuest()) {
        if (touch && window.innerHeight > window.innerWidth + 48) {
          rotateWhy.current = "guest";
          setWaitRotate(true);
        }
        return;
      }
      if (touch && window.innerHeight > window.innerWidth + 48) {
        rotateWhy.current = "host";
        setWaitRotate(true);
        return;
      }
      netFire.current?.();
      return;
    }
    if (touch && window.innerHeight > window.innerWidth + 48) {
      rotateWhy.current = "solo";
      setWaitRotate(true);
      return;
    }
    gameRef.current?.startRace();
  };

  useEffect(() => {
    const el = steerLayer.current;
    if (!el || !touch || !racing) return;
    const pts = new Map<number, number>();
    const apply = () => {
      if (pts.size === 0) {
        gameRef.current?.setTouchSteer(null);
        gameRef.current?.setAction("accel", false);
        return;
      }
      const box = el.getBoundingClientRect();
      const mid = box.left + box.width * 0.5;
      const span = Math.max(90, box.width * 0.42);
      let best = 0;
      for (const x of pts.values()) {
        const v = (mid - x) / span;
        if (Math.abs(v) > Math.abs(best)) best = v;
      }
      const dead = 0.14;
      const mag = Math.abs(best);
      const steer = mag < dead ? 0 : Math.sign(best) * Math.min(1, (mag - dead) / 0.86);
      gameRef.current?.setTouchSteer(steer);
      gameRef.current?.setAction("accel", true);
    };
    const down = (e: PointerEvent) => {
      if ((e.target as HTMLElement | null)?.closest("button")) return;
      e.preventDefault();
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      pts.set(e.pointerId, e.clientX);
      apply();
    };
    const move = (e: PointerEvent) => {
      if (!pts.has(e.pointerId)) return;
      e.preventDefault();
      pts.set(e.pointerId, e.clientX);
      apply();
    };
    const up = (e: PointerEvent) => {
      pts.delete(e.pointerId);
      apply();
    };
    const block = (e: Event) => e.preventDefault();
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("lostpointercapture", up);
    el.addEventListener("touchstart", block, { passive: false });
    el.addEventListener("touchmove", block, { passive: false });
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("lostpointercapture", up);
      el.removeEventListener("touchstart", block);
      el.removeEventListener("touchmove", block);
      pts.clear();
      gameRef.current?.setTouchSteer(null);
      gameRef.current?.setAction("accel", false);
    };
  }, [touch, racing]);

  useEffect(() => {
    if (!board && ui.mode !== "results") return;
    const local = mergeBoard(ui.trackId, ui.playMode, []);
    setRows(local);
    listScores({ data: { trackId: ui.trackId, playMode: ui.playMode } })
      .then((remote) => setRows(mergeBoard(ui.trackId, ui.playMode, remote)))
      .catch(() => setRows(local));
  }, [board, ui.trackId, ui.playMode, ui.mode]);

  useEffect(() => {
    if (ui.mode !== "results") {
      posted.current = false;
      return;
    }
    if (posted.current) return;
    if (ui.playMode === "gp" && !ui.cupDone) {
      posted.current = true;
      return;
    }
    posted.current = true;
    setGuestStats(recordGuestFinish(ui.place, ui.coins));
    addLocalScore({
      name: showName(ui.playerName),
      trackId: ui.trackId,
      playMode: ui.playMode,
      timeSec: ui.time,
      coins: ui.coins,
    });
    setRows(mergeBoard(ui.trackId, ui.playMode, []));
    submitScore({
      data: {
        trackId: ui.trackId,
        playMode: ui.playMode,
        name: showName(ui.playerName),
        time: ui.time,
        coins: ui.coins,
      },
    })
      .then((res) => {
        if (res && "ok" in res && !res.ok) return;
        return listScores({ data: { trackId: ui.trackId, playMode: ui.playMode } }).then((remote) =>
          setRows(mergeBoard(ui.trackId, ui.playMode, remote)),
        );
      })
      .catch(() => setRows(mergeBoard(ui.trackId, ui.playMode, [])));
  }, [ui.mode, ui.trackId, ui.playMode, ui.playerName, ui.time, ui.coins, ui.cupDone, ui.place]);

  const press = (a: Action) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      gameRef.current?.setAction(a, true);
    },
    onPointerUp: () => gameRef.current?.setAction(a, false),
    onPointerCancel: () => gameRef.current?.setAction(a, false),
  });
  const speedPct = Math.min(1, ui.speed / ui.maxSpeed);

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-bg text-fg">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" style={{ touchAction: "none" }} />
      {spike3d && (
        <div
          ref={spikeHostRef}
          className="absolute inset-0 z-50 bg-[#070812]"
          style={{ touchAction: "none" }}
        />
      )}
      {mpOn && gameRef.current && (
        <NetLink
          key={`${mpCode}-${ui.playerName}`}
          room={`drr-${mpCode || "rally"}`.slice(0, 64)}
          name={ui.playerName}
          sprite={shipId}
          color={SHIPS.find((s) => s.id === shipId)?.color ?? "#e24b3a"}
          trackId={ui.trackId}
          playMode={ui.playMode}
          laps={ui.laps}
          cupRound={ui.cupRound}
          cupDone={ui.cupDone}
          mode={ui.mode}
          game={gameRef.current}
          fireRef={netFire}
          onPicks={setPeerPicks}
          onHost={setMpHost}
          aiRacers={mpAi}
          onAiRacers={setMpAi}
          onNeedRotate={() => {
            rotateWhy.current = "guest";
            setWaitRotate(true);
          }}
        />
      )}

      {(ui.mode === "title" || ui.mode === "howto") && (
        <div className="absolute inset-0 flex flex-col justify-between overflow-hidden p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-7">
          <div className="pointer-events-none absolute inset-0">
            <img
              src="/title-art.jpg?v=11"
              alt=""
              className={`intro-ken h-full w-full object-cover ${menuOpen || ui.mode === "howto" ? "opacity-45" : "opacity-95"}`}
            />
            <div
              className={`absolute inset-0 ${
                menuOpen || ui.mode === "howto"
                  ? "bg-gradient-to-t from-bg via-bg/70 to-bg/40"
                  : "bg-gradient-to-t from-bg/80 via-transparent to-bg/25"
              }`}
            />
          </div>
          {ui.mode === "title" && !menuOpen && (
            <header className="relative z-30 pointer-events-none">
              <p className="title-vibecon">Vibecon 2026</p>
            </header>
          )}
          {ui.mode === "title" && !menuOpen && (
            <button
              type="button"
              className="absolute inset-0 z-10 flex flex-col items-center justify-between px-6 py-10 sm:py-20"
              onClick={openMenu}
            >
              <div className="title-chrome-wrap mt-[8vh] text-center">
                <h1 className="title-chrome text-4xl sm:text-7xl">Dogelon</h1>
                <p className="title-sub text-sm sm:text-base">Rocket Rally</p>
              </div>
              <p className="title-press pb-2">{touch ? "Tap to continue" : "Press space to continue"}</p>
              <p className="text-[10px] tracking-[0.18em] text-subtle uppercase">hold W · space item</p>
            </button>
          )}
          <div className="relative z-10 mx-auto mt-auto w-full max-w-lg min-h-0 overflow-hidden">
            {ui.mode === "title" && menuOpen ? (
              <div className="menu-slide menu-card max-h-[min(88dvh,38rem)] overflow-y-auto overflow-x-hidden rounded-xl border border-line-strong bg-surface/95 p-3.5 shadow-[0_12px_40px_rgba(0,0,0,0.55)] backdrop-blur-md sm:p-5">
                <div className="menu-pack mb-2 hidden items-end justify-center gap-1 sm:mb-3 sm:flex sm:gap-2">
                  {PACK.map((p) => (
                    <img key={p.name} src={p.src} alt={p.name} title={p.name} className="h-14 w-auto object-contain drop-shadow-[0_6px_10px_rgba(0,0,0,0.45)]" />
                  ))}
                </div>
                <h1 className="menu-hero title-chrome-wrap text-center">
                  <span className="title-chrome block text-2xl sm:text-5xl">Dogelon</span>
                  <span className="title-sub block text-[10px] sm:text-sm">Rocket Rally</span>
                </h1>
                <div className="mt-4 grid grid-cols-3 gap-1.5">
                  {(["gp", "trial", "coins"] as const).map((id) => {
                    const label = id === "gp" ? "Grand Prix" : id === "trial" ? "Time Trial" : "Coin Hunt";
                    const on = ui.playMode === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => gameRef.current?.setPlayMode(id)}
                        className={`menu-mode-btn min-h-11 rounded-md border px-2 py-2 text-xs font-semibold ${
                          on
                            ? "menu-mode-on border-accent bg-elevated text-fg shadow-[0_0_0_1px_rgba(208,138,50,0.45),0_0_18px_rgba(208,138,50,0.28)]"
                            : "border-line bg-surface/55 text-muted hover:border-line-strong hover:text-fg"
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-2 grid grid-cols-3 gap-1.5">
                  {ui.playMode === "gp"
                    ? TRACKS.map((tr, i) => (
                        <div key={tr.id} className="min-h-11 rounded-md border border-line bg-surface/50 px-2 py-2 text-center">
                          <span className="block text-[10px] text-muted">{i + 1}</span>
                          <span className="block text-[11px] font-medium leading-tight sm:text-xs">{tr.name}</span>
                        </div>
                      ))
                    : TRACKS.map((tr) => {
                        const on = ui.trackId === tr.id;
                        return (
                          <button
                            key={tr.id}
                            type="button"
                            onClick={() => gameRef.current?.setTrack(tr.id)}
                            className={`menu-mode-btn min-h-11 rounded-md border px-2 py-2 text-center ${
                              on
                                ? "menu-mode-on border-accent bg-elevated text-fg shadow-[0_0_0_1px_rgba(208,138,50,0.45),0_0_18px_rgba(208,138,50,0.28)]"
                                : "border-line bg-surface/55 text-muted hover:border-line-strong hover:text-fg"
                            }`}
                          >
                            <span className="block text-[11px] font-medium leading-tight sm:text-xs">{tr.name}</span>
                          </button>
                        );
                      })}
                </div>
                <p className="menu-blurb mt-2 text-center text-xs leading-relaxed text-muted">
                  {ui.playMode === "gp"
                    ? "Cup of all 3 boards. 169 coins = 2.5s hyperboost. Asteroid or item hit dumps your coins."
                    : TRACKS.find((t) => t.id === ui.trackId)?.blurb}
                  {ui.best === null ? "" : ui.playMode === "coins" ? ` · Best ${ui.best} coins` : ` · Best ${fmt(ui.best)}`}
                </p>
                <label className="mt-3 flex flex-col items-center gap-1 text-xs text-muted">
                  <span className="flex items-center gap-2">
                    <span className="uppercase tracking-wide">Playing as</span>
                    <input
                      value={racerName}
                      placeholder={SHIPS.find((s) => s.id === shipId)?.name ?? "Dogelon"}
                      maxLength={24}
                      onChange={(e) => {
                        const v = e.target.value.slice(0, 24);
                        setRacerName(v);
                        saveGuestName(v);
                      }}
                      onBlur={() => setRacerName(saveGuestName(racerName))}
                      className="w-40 rounded-md border border-line bg-surface/80 px-2 py-1.5 text-sm text-fg"
                    />
                  </span>
                  <span className="menu-stats text-[10px] text-subtle">
                    {guestName(racerName) || SHIPS.find((s) => s.id === shipId)?.name || "Dogelon"} · {guestStats.races} race{guestStats.races === 1 ? "" : "s"}
                    {guestStats.wins ? ` · ${guestStats.wins} win${guestStats.wins === 1 ? "" : "s"}` : ""}
                    {guestStats.coins ? ` · ${guestStats.coins} coins` : ""}
                  </span>
                </label>
                {!(lobby && mpOn) && <ShipPicker shipId={shipId} onPick={setShipId} picks={peerPicks} />}
                <div className="mt-3 flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={start}
                    disabled={mpOn && !mpHost}
                    className="menu-start min-h-12 rounded-lg bg-fg px-6 py-3.5 text-base font-bold tracking-wide text-accent-fg shadow-[0_8px_24px_rgba(242,238,230,0.22)] hover:opacity-95 disabled:opacity-50"
                  >
                    {mpOn && !mpHost
                      ? "Wait for host"
                      : ui.playMode === "trial"
                        ? "Start trial"
                        : ui.playMode === "coins"
                          ? "Start hunt"
                          : "Start race"}
                  </button>
                  <div className="menu-secondary grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    <button
                      type="button"
                      onClick={() => gameRef.current?.showHowTo()}
                      className="menu-sec-btn min-h-11 rounded-md border border-line-strong bg-elevated/80 px-3 text-sm font-medium text-fg hover:border-accent/50 hover:bg-elevated"
                    >
                      How to play
                    </button>
                    <button
                      type="button"
                      onClick={() => setBoard((v) => !v)}
                      className="menu-sec-btn min-h-11 rounded-md border border-line-strong bg-elevated/80 px-3 text-sm font-medium text-fg hover:border-accent/50 hover:bg-elevated"
                    >
                      Leaderboard
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        setSpike3d(true);
                      }}
                      className="menu-sec-btn min-h-11 rounded-md border border-line-strong bg-elevated/80 px-3 text-sm font-medium text-fg hover:border-accent/50 hover:bg-elevated"
                    >
                      3D Spike
                      <span className="mt-0.5 block text-[9px] font-normal tracking-wide text-muted uppercase">preview</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setLobby((v) => !v)}
                      className="menu-sec-btn min-h-11 rounded-md border border-line-strong bg-elevated/80 px-3 text-sm font-medium text-fg hover:border-accent/50 hover:bg-elevated"
                    >
                      Multiplayer
                    </button>
                    <button
                      type="button"
                      onClick={() => gameRef.current?.toggleMute()}
                      className="menu-sec-btn min-h-11 rounded-md border border-line bg-surface/70 px-3 text-sm font-medium text-muted hover:border-line-strong hover:text-fg sm:col-span-1"
                    >
                      {ui.muted ? "Sound off" : "Sound on"}
                    </button>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap justify-center gap-1.5 text-[10px] text-muted">
                  <button
                    type="button"
                    className="rounded border border-line bg-surface/50 px-2 py-1 hover:text-fg"
                    onClick={() => gameRef.current?.setOptions({ items: !ui.itemsOn })}
                  >
                    Items {ui.itemsOn ? "on" : "off"}
                  </button>
                  <button
                    type="button"
                    className="rounded border border-line bg-surface/50 px-2 py-1 hover:text-fg"
                    onClick={() => gameRef.current?.setOptions({ rocks: !ui.rocksOn })}
                  >
                    Asteroids {ui.rocksOn ? "on" : "off"}
                  </button>
                  <button
                    type="button"
                    className="rounded border border-line bg-surface/50 px-2 py-1 hover:text-fg"
                    onClick={() => gameRef.current?.setOptions({ laps: ui.laps === 5 ? 3 : 5 })}
                  >
                    {ui.laps} laps
                  </button>
                  <button
                    type="button"
                    className="rounded border border-line bg-surface/50 px-2 py-1 hover:text-fg"
                    onClick={() =>
                      gameRef.current?.setOptions({
                        difficulty: ui.difficulty === "easy" ? "normal" : ui.difficulty === "normal" ? "hard" : "easy",
                      })
                    }
                  >
                    AI {ui.difficulty}
                  </button>
                </div>
                {board && (
                  <BoardPanel
                    rows={rows}
                    playMode={ui.playMode}
                    trackName={ui.trackName}
                    you={showName(racerName || ui.playerName)}
                    onClose={() => setBoard(false)}
                  />
                )}
                {lobby && gameRef.current && (
                  <LobbyPanel
                    code={mpCode}
                    live={mpOn}
                    onCode={setMpCode}
                    onLive={(on) => {
                      setMpOn(on);
                      if (!on) {
                        setPeerPicks({});
                        setMpHost(true);
                        setMpAi(true);
                      }
                    }}
                    onClose={() => setLobby(false)}
                    shipId={shipId}
                    onShip={setShipId}
                    picks={peerPicks}
                    canStart={mpHost}
                    cpuRacers={mpAi}
                    onCpuRacers={setMpAi}
                    onStart={() => {
                      if (!mpHost) return;
                      if (touch && window.innerHeight > window.innerWidth + 48) {
                        rotateWhy.current = "host";
                        setWaitRotate(true);
                        return;
                      }
                      netFire.current?.();
                    }}
                  />
                )}
              </div>
            ) : ui.mode === "howto" ? (
              <div className="rounded-xl border border-line bg-surface/85 px-5 py-5 backdrop-blur-sm">
                <h2 className="font-display text-2xl font-semibold tracking-tight">How to play</h2>
                <ul className="mt-4 space-y-2 text-sm leading-relaxed text-muted">
                  <li>
                    <span className="text-fg">W / Up</span> — throttle. Hold during 3-2-1 to launch on GO
                  </li>
                  <li>
                    <span className="text-fg">Space</span> — use item. Hold S to throw a bone backward
                  </li>
                  <li>
                    <span className="text-fg">S / Down</span> — brake
                  </li>
                  <li>
                    <span className="text-fg">A / D or arrows</span> — steer. Hold a turn to drift; let go for mini-turbo
                  </li>
                  <li>
                    <span className="text-fg">Phone</span> — hold the screen to drive. Slide left/right to steer. Lift to coast. Tap Item.
                  </li>
                </ul>
                <p className="mt-4 text-sm leading-relaxed text-muted">
                  Green pads and boost items speed you up. Star is invincible hyperspeed. Shield blocks items the whole time it's up — an asteroid still cracks it. Magnet (not 1st) yanks the racer ahead behind you and boosts you. Laser is three shots. Three bones orbit you like shells — bump someone and they hit. Bark scrambles one racer's steering for 2.5 seconds. 169 coins = hyperboost. Hop to dodge falling asteroids.
                </p>
                <div className="mt-6 flex gap-2">
                  <button type="button" onClick={start} className="rounded-md bg-fg px-5 py-2.5 text-sm font-semibold text-accent-fg">
                    Start race
                  </button>
                  <button type="button" onClick={quitMenu} className="rounded-md border border-line px-5 py-2.5 text-sm">
                    Menu
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}

      {waitRotate && (
        <div className="absolute inset-0 z-30 grid place-items-center bg-bg/80 p-6 text-center">
          <div>
            <p className="title-chrome text-3xl">Turn your phone</p>
            <p className="title-sub mt-3 text-xs">Landscape to race</p>
            <button type="button" className="mt-6 min-h-11 rounded-md border border-line px-4 text-sm text-muted" onClick={() => setWaitRotate(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {touch && racing && (
        <div
          ref={steerLayer}
          data-steer="1"
          className="absolute inset-0 z-[1]"
          style={{ touchAction: "none", userSelect: "none", WebkitUserSelect: "none" }}
        />
      )}

      {racing && (
        <div className="hud-safe pointer-events-none absolute inset-0 z-[2] flex flex-col justify-between">
          <div className="flex items-start justify-between gap-3">
            <div className="hud-plate hud-plate--pos">
              <p className="hud-pos-num">
                {ui.playMode === "gp" || ui.playMode === "coins" ? ordinal(ui.place) : "TT"}
              </p>
              <p className="hud-pos-lap">
                {ui.playMode === "gp" ? `Cup ${ui.cupRound}/${ui.cupTotal} · ` : ""}
                Lap {ui.lap}/{ui.laps}
              </p>
              <p className="hud-pos-track">{ui.trackName}</p>
            </div>
            <div className="flex items-start gap-2">
              <div className="hud-plate hud-plate--status">
                <p className="hud-timer">{fmt(ui.time)}</p>
                <p className="hud-coin-row">
                  <img src="/sprites/coin.png" alt="" width={18} height={18} />
                  {ui.coins}
                </p>
                {ui.mode !== "countdown" && (
                  <>
                    <p className={`hud-hyper-label${ui.hyper ? " is-on" : ""}`}>
                      {ui.hyper ? "Hyperboost" : `Hyper ${ui.hyperHave}/${ui.hyperNeed}`}
                    </p>
                    <div className="hud-hyper-bar">
                      <div
                        className="hud-hyper-fill"
                        style={{ width: `${ui.hyper ? 100 : (ui.hyperHave / Math.max(1, ui.hyperNeed)) * 100}%` }}
                      />
                    </div>
                  </>
                )}
              </div>
              {(ui.mode === "race" || ui.mode === "pause") && (
              <button
                type="button"
                className="hud-pause"
                onClick={() => gameRef.current?.togglePause()}
              >
                {ui.mode === "pause" ? "Resume" : "Pause"}
              </button>
              )}
            </div>
          </div>
          <div className="flex flex-col items-center gap-1.5">
            {ui.announcement ? (
              <p className={`hud-popup hud-popup--${mapAnnouncement(ui.announcement).variant}`}>
                {mapAnnouncement(ui.announcement).text}
              </p>
            ) : null}
            {ui.hyper && ui.mode === "race" && mapAnnouncement(ui.announcement).variant !== "hyper" && (
              <p className="hud-whisper hud-whisper--accent">Hyperboost</p>
            )}
            {ui.finished && ui.mode === "race" && ui.online && (
              <p className="hud-whisper">Waiting</p>
            )}
            {ui.surface === "rainbow" && ui.mode === "race" && !ui.hyper && (
              <p className="hud-whisper hud-whisper--accent">Hyperspeed</p>
            )}
            {ui.surface === "ice" && ui.mode === "race" && (
              <p className="hud-whisper">Ice</p>
            )}
            {ui.surface === "ramp" && ui.mode === "race" && (
              <p className="hud-whisper">Ramp</p>
            )}
            {ui.surface === "gap" && ui.mode === "race" && (
              <p className="hud-whisper">Jump</p>
            )}
          </div>
          <div className="flex items-end justify-between gap-3">
            {!touch && (
              <div className="hud-plate hud-plate--speed">
                <div className="hud-speed-head">
                  <span>Speed</span>
                  <span className="hud-speed-num">{Math.round(ui.speed / 18)}</span>
                </div>
                <div className="hud-speed-bar">
                  <div
                    className={`hud-speed-fill${ui.hyper ? " is-hyper" : ""}`}
                    style={{ width: `${speedPct * 100}%` }}
                  />
                </div>
              </div>
            )}
            {touch && <span className="hud-touch-hint">Hold to drive · slide to steer</span>}
            <div className="ml-auto flex items-end gap-2">
              {!touch && (
                <div className="hud-item-wrap" aria-label="Item">
                  <p className="hud-item-label">Item</p>
                  <div className="hud-item-plate">
                    <div className="hud-item-face">
                      <ItemFace item={ui.item} spinning={ui.spinning} left={ui.itemLeft} />
                    </div>
                  </div>
                </div>
              )}
              {touch && (
                <div className="hud-item-wrap">
                  <p className="hud-item-label">Item</p>
                  <button
                    type="button"
                    className="hud-item-btn"
                    aria-label="Use item"
                    {...press("item")}
                  >
                    <div className="hud-item-face">
                      <ItemFace item={ui.item} spinning={ui.spinning} compact left={ui.itemLeft} />
                    </div>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {ui.mode === "pause" && (
        <div className="absolute inset-0 grid place-items-center bg-bg/55 p-4">
          <div className="w-full max-w-sm rounded-xl border border-line bg-surface p-6">
            <h2 className="font-display text-2xl font-semibold">Paused</h2>
            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => gameRef.current?.togglePause()}
                className="rounded-md bg-fg px-4 py-2.5 text-sm font-semibold text-accent-fg"
              >
                Resume
              </button>
              <button type="button" onClick={quitMenu} className="rounded-md border border-line px-4 py-2.5 text-sm">
                Quit to menu
              </button>
              <button
                type="button"
                onClick={() => gameRef.current?.toggleMute()}
                className="rounded-md border border-line px-4 py-2.5 text-sm text-muted"
              >
                {ui.muted ? "Sound off" : "Sound on"}
              </button>
            </div>
          </div>
        </div>
      )}

      {ui.mode === "results" && (
        <div className="absolute inset-0 z-20 grid place-items-center bg-bg/75 p-3 sm:p-4">
          <div className="results-panel flex max-h-[min(90dvh,760px)] w-full max-w-md flex-col overflow-hidden rounded-xl border border-line-strong bg-surface p-4 shadow-[0_16px_48px_rgba(0,0,0,0.55)] sm:p-6">
            <p className="shrink-0 text-xs font-medium tracking-[0.2em] text-accent uppercase">
              {ui.playMode === "gp" ? (ui.cupDone ? "Cup complete" : `Race ${ui.cupRound} of ${ui.cupTotal}`) : "Race complete"}
            </p>
            <h2 className="mt-1 shrink-0 font-display text-3xl font-semibold tracking-tight">
              {ui.playMode === "coins"
                ? ui.results[0]?.isPlayer
                  ? "Most coins"
                  : `${ordinal(ui.place)} — ${ui.coins} coins`
                : ui.playMode === "gp" && ui.cupDone
                  ? ui.results[0]?.isPlayer
                    ? "Cup champion"
                    : `${ordinal(ui.results.find((r) => r.isPlayer)?.place ?? ui.place)} overall`
                  : ui.results[0]?.isPlayer
                    ? `${guestName(ui.playerName) || ui.playerName} wins`
                    : `${ordinal(ui.place)} place`}
            </h2>
            <ol className="results-finish mt-4 min-h-0 flex-1 space-y-1.5 overflow-y-auto">
              {ui.results.map((r) => (
                <li
                  key={r.id}
                  className={`results-finish-row flex items-center justify-between rounded-lg px-3 py-2.5 ${
                    r.isPlayer ? "results-finish-you bg-elevated ring-1 ring-accent/55" : "bg-bg/40"
                  }`}
                >
                  <span className="min-w-0 text-[15px] font-medium text-fg">
                    <span className={`results-finish-place mr-2.5 inline-block tabular-nums ${r.place <= 3 ? "text-accent" : "text-muted"}`}>
                      {ordinal(r.place)}
                    </span>
                    {showName(r.name)}
                    {r.isPlayer && (
                      <span className="ml-2 text-[11px] font-semibold tracking-[0.16em] text-accent uppercase">you</span>
                    )}
                  </span>
                  <span className="ml-3 shrink-0 font-mono text-[15px] tabular-nums text-fg/90">
                    {ui.playMode === "coins" ? `${r.coins}` : ui.playMode === "gp" ? `${r.cupPts ?? 0} pts` : fmt(r.time)}
                  </span>
                </li>
              ))}
            </ol>
            <p className="mt-3 flex shrink-0 items-center gap-2 text-sm text-muted">
              <img src="/sprites/coin.png" alt="" className="h-5 w-5 object-contain" />
              {ui.coins} coins
              {ui.best === null ? "" : ui.playMode === "coins" ? ` · best ${ui.best}` : ` · best ${fmt(ui.best)}`}
            </p>
            {rows.length > 0 && (
              <div className="results-board mt-3 min-h-0 flex-[0.85] overflow-hidden rounded-lg border border-line-strong bg-[#0a0b10] p-3 shadow-inner sm:p-3.5">
                <p className="results-board-title shrink-0 text-xs font-semibold tracking-[0.22em] text-[#f4d48a] uppercase sm:text-sm">
                  Leaderboard
                </p>
                <div className="mt-2 min-h-0 max-h-[9.5rem] overflow-y-auto sm:max-h-[11rem]">
                  <BoardList rows={rows.slice(0, 8)} playMode={ui.playMode} you={showName(ui.playerName)} variant="results" />
                </div>
              </div>
            )}
            <div className="mt-4 flex shrink-0 gap-2">
              <button type="button" onClick={start} className="min-h-11 flex-1 rounded-md bg-fg px-4 text-sm font-semibold text-accent-fg shadow-[0_6px_18px_rgba(242,238,230,0.18)]">
                {ui.playMode === "gp" && !ui.cupDone
                  ? `Next: ${TRACKS[ui.cupRound]?.name ?? "next board"}`
                  : ui.playMode === "gp"
                    ? "New cup"
                    : "Race again"}
              </button>
              <button type="button" onClick={quitMenu} className="min-h-11 rounded-md border border-line-strong px-4 text-sm font-medium hover:bg-elevated">
                Menu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function LobbyPanel({
  code,
  live,
  onCode,
  onLive,
  onClose,
  onStart,
  shipId,
  onShip,
  picks,
  canStart,
  cpuRacers,
  onCpuRacers,
}: {
  code: string;
  live: boolean;
  onCode: (v: string) => void;
  onLive: (on: boolean) => void;
  onClose: () => void;
  onStart: () => void;
  shipId: string;
  onShip: (id: string) => void;
  picks: Record<string, { name: string; sprite: string }>;
  canStart: boolean;
  cpuRacers: boolean;
  onCpuRacers: (on: boolean) => void;
}) {
  return (
    <div className="mt-3 rounded-lg border border-line bg-surface/85 p-3 text-left">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium tracking-wide text-muted uppercase">Casual lobby</p>
        <button type="button" className="text-xs text-muted hover:text-fg" onClick={onClose}>
          Close
        </button>
      </div>
      {live ? (
        <div className="mt-2 space-y-2">
          <p className="text-xs text-muted">
            Room <span className="text-fg">drr-{code || "rally"}</span> · same code on both phones.
          </p>
          <ShipPicker shipId={shipId} onPick={onShip} picks={picks} />
          <p className="text-[11px] text-subtle">
            {canStart ? "Host — start when linked." : "Wait for the host to start."}
          </p>
          {canStart ? (
            <button
              type="button"
              className={`rounded-md border px-3 py-1.5 text-xs ${cpuRacers ? "border-line text-muted" : "border-fg text-fg"}`}
              onClick={() => onCpuRacers(!cpuRacers)}
            >
              CPU racers {cpuRacers ? "on" : "off"}
            </button>
          ) : (
            <p className="text-[11px] text-subtle">{cpuRacers ? "CPU on" : "Humans only"}</p>
          )}
          <div className="flex gap-2">
            {canStart ? (
              <button type="button" className="rounded-md bg-fg px-3 py-1.5 text-sm font-semibold text-accent-fg" onClick={onStart}>
                Start together
              </button>
            ) : (
              <span className="rounded-md border border-line px-3 py-1.5 text-sm text-muted">Wait for host</span>
            )}
            <button type="button" className="rounded-md border border-line px-3 py-1.5 text-xs text-muted" onClick={() => onLive(false)}>
              Leave
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-2 flex gap-2">
          <input
            value={code}
            onChange={(e) => onCode(e.target.value.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 16))}
            className="min-w-0 flex-1 rounded-md border border-line bg-elevated px-2 py-1.5 text-sm"
            placeholder="room code"
          />
          <button type="button" className="rounded-md bg-fg px-3 py-1.5 text-sm font-semibold text-accent-fg" onClick={() => onLive(true)}>
            Join
          </button>
        </div>
      )}
    </div>
  );
}

function ShipPicker({
  shipId,
  onPick,
  picks,
}: {
  shipId: string;
  onPick: (id: string) => void;
  picks: Record<string, { name: string; sprite: string }>;
}) {
  return (
    <div className="mt-2">
      <p className="mb-1 text-center text-[10px] tracking-wide text-muted uppercase">Your ship</p>
      <div className="grid grid-cols-4 gap-1.5">
        {SHIPS.map((s) => {
          const taken = Object.values(picks).filter((p) => p.sprite === s.id);
          const on = shipId === s.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => onPick(s.id)}
              className={`flex flex-col items-center rounded-md border px-1 py-1.5 ${
                on ? "border-fg bg-surface/90" : "border-line bg-surface/40 hover:border-line-strong"
              }`}
            >
              <img src={s.src} alt={s.name} className="h-10 w-auto object-contain sm:h-12" />
              <span className="mt-0.5 text-[9px] text-fg">{s.name}</span>
              {taken.length > 0 && <span className="max-w-full truncate text-[8px] text-subtle">{taken.map((p) => p.name).join(", ")}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function NetLink({
  room,
  name,
  sprite,
  color,
  trackId,
  playMode,
  laps,
  cupRound,
  cupDone,
  mode,
  game,
  fireRef,
  onPicks,
  onHost,
  onNeedRotate,
  aiRacers,
  onAiRacers,
}: {
  room: string;
  name: string;
  sprite: string;
  color: string;
  trackId: string;
  playMode: PlayMode;
  laps: number;
  cupRound: number;
  cupDone: boolean;
  mode: Mode;
  game: RallyHandle;
  fireRef: React.MutableRefObject<(() => void) | null>;
  onPicks: (p: Record<string, { name: string; sprite: string }>) => void;
  onHost: (isHost: boolean) => void;
  onNeedRotate: () => void;
  aiRacers: boolean;
  onAiRacers: (on: boolean) => void;
}) {
  const p2p = useP2PRoom({ room, name });
  const seen = useRef(new Set<string>());
  const picks = useRef<Record<string, { name: string; sprite: string }>>({});
  const armed = useRef(new Set<string>());
  const arming = useRef(false);
  const armTimer = useRef(0);
  const finishArm = useRef<(() => void) | null>(null);
  const p2pRef = useRef(p2p);
  p2pRef.current = p2p;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const isRoomHost = (() => {
    const ids = [p2p.selfId, ...p2p.peers.filter((p) => p.connectionState === "connected").map((p) => p.id)];
    return ids.slice().sort()[0] === p2p.selfId;
  })();
  const hostRef = useRef(isRoomHost);
  hostRef.current = isRoomHost;

  useEffect(() => {
    onHost(isRoomHost);
  }, [isRoomHost, onHost]);

  const buildGo = (): NetGo => ({
    t: "go",
    trackId: trackId as NetGo["trackId"],
    playMode,
    laps,
    seed: (Math.random() * 1e9) | 0,
    startAt: 0,
    cupRound: playMode === "gp" ? (mode === "results" && cupRound > 0 && cupRound < 3 && !cupDone ? cupRound + 1 : 1) : undefined,
    aiRacers,
  });

  const launchHost = (go: NetGo) => {
    const rtts = p2pRef.current.peers.map((p) => p.rttMs).filter((n): n is number => typeof n === "number" && n > 0);
    const delay = rtts.length ? Math.min(80, Math.max(16, Math.max(...rtts) / 2)) : 40;
    window.setTimeout(() => {
      game.applyGo(go, true);
      p2pRef.current.broadcast(game.getPose());
      const pack = game.getPack();
      if (pack) p2pRef.current.broadcast(pack);
    }, delay);
  };

  const fire = () => {
    if (modeRef.current === "race" || modeRef.current === "countdown" || game.isNetGuest() || !hostRef.current) return;
    const go = buildGo();
    const live = p2p.peers.filter((p) => p.connectionState === "connected");
    if (live.length === 0) {
      p2p.send(go);
      launchHost(go);
      return;
    }
    if (arming.current) return;
    arming.current = true;
    armed.current = new Set();
    const finish = () => {
      if (!arming.current) return;
      arming.current = false;
      if (armTimer.current) window.clearTimeout(armTimer.current);
      armTimer.current = 0;
      finishArm.current = null;
      p2p.send(go);
      launchHost(go);
    };
    finishArm.current = finish;
    p2p.send({ ...go, t: "arm" });
    armTimer.current = window.setTimeout(finish, 800);
  };

  useEffect(() => {
    fireRef.current = fire;
    return () => {
      fireRef.current = null;
    };
  });

  useEffect(() => {
    game.setSelfId(p2p.selfId);
  }, [game, p2p.selfId]);

  useEffect(() => {
    game.setNetEvent((ev) => p2p.send(ev));
    return () => game.setNetEvent(null);
  }, [p2p, game]);

  useEffect(() => {
    game.setOnline(true);
    return () => game.setOnline(false);
  }, [game]);

  const dummyPose = (n: string, s: string, c: string): NetPose => ({
    t: "pose",
    name: n,
    sprite: s,
    color: c,
    x: 0.2,
    z: 0,
    speed: 0,
    hop: 0,
    heading: 0,
    lean: 0,
    coins: 0,
    lap: 0,
    finished: false,
    falling: 0,
    spinout: 0,
    item: null,
  });

  useEffect(
    () =>
      p2p.onMessage((from, data) => {
        const msg = data as { t?: string; sprite?: string; name?: string; color?: string; racers?: { id: string; pose: NetPose }[]; seed?: number };
        if (msg?.t === "pose") game.ingestRemote(from, data as NetPose);
        if (msg?.t === "item") game.ingestItem(from, data as NetItem);
        if (msg?.t === "pack") for (const r of msg.racers ?? []) if (r?.id) game.ingestRemote(r.id, r.pose);
        if (msg?.t === "opt" && typeof (msg as { aiRacers?: boolean }).aiRacers === "boolean") {
          onAiRacers((msg as { aiRacers: boolean }).aiRacers);
        }
        if (msg?.t === "pick" && msg.sprite) {
          picks.current = { ...picks.current, [from]: { name: msg.name || from, sprite: msg.sprite } };
          onPicks({ ...picks.current });
          if (modeRef.current === "title" || modeRef.current === "howto")
            game.ingestRemote(from, dummyPose(msg.name || from, msg.sprite, msg.color || "#c9a227"));
        }
        if (msg?.t === "arm") {
          if (arming.current || game.isNetHost()) return;
          if (modeRef.current === "race" || modeRef.current === "countdown") return;
          game.primeNet(data as NetGo);
          p2p.send({ t: "armed" });
        }
        if (msg?.t === "armed") {
          armed.current.add(from);
          const need = p2pRef.current.peers.filter((p) => p.connectionState === "connected").map((p) => p.id);
          if (need.length && need.every((id) => armed.current.has(id))) finishArm.current?.();
        }
        if (msg?.t === "go") {
          if (arming.current || game.isNetHost()) return;
          if (modeRef.current === "race" || modeRef.current === "countdown") return;
          if (window.innerHeight > window.innerWidth + 48) onNeedRotate();
          game.applyGo(data as NetGo, false);
        }
      }),
    [p2p, game, onNeedRotate, onPicks, onAiRacers],
  );

  useEffect(() => {
    if (!isRoomHost) return;
    p2p.send({ t: "opt", aiRacers });
  }, [p2p, isRoomHost, aiRacers]);

  useEffect(() => {
    p2p.send({ t: "pick", name, sprite, color });
  }, [p2p, name, sprite, color, p2p.peers.length]);

  useEffect(() => {
    game.setNetTick(() => {
      if (modeRef.current !== "race" && modeRef.current !== "countdown" && modeRef.current !== "results") return;
      p2p.broadcast(game.getPose());
      const pack = game.getPack() as NetPack | null;
      if (pack) p2p.broadcast(pack);
    });
    return () => game.setNetTick(null);
  }, [p2p, game]);

  useEffect(() => {
    const live = new Set(p2p.peers.map((p) => p.id));
    for (const id of seen.current) {
      if (!live.has(id)) {
        game.dropRemote(id);
        delete picks.current[id];
        onPicks({ ...picks.current });
      }
    }
    seen.current = live;
  }, [p2p.peers, game, onPicks]);

  if (mode === "title" || mode === "howto") {
    return (
      <p className="pointer-events-none absolute right-3 top-[max(0.6rem,env(safe-area-inset-top))] z-20 text-[10px] text-muted">
        {p2p.joined
          ? `linked · ${p2p.peers.filter((p) => p.connectionState === "connected").length} ready`
          : "linking…"}
      </p>
    );
  }
  return (
    <div className="pointer-events-none absolute left-3 top-[max(0.6rem,env(safe-area-inset-top))] z-20 rounded-md border border-line bg-surface/80 px-2 py-1 text-[10px] text-muted">
      LIVE {p2p.joined ? "·" : "…"} {p2p.peers.filter((p) => p.connectionState === "connected").length + 1}
    </div>
  );
}

function BoardList({
  rows,
  playMode,
  you,
  variant = "default",
}: {
  rows: ScoreRow[];
  playMode: PlayMode;
  you: string;
  variant?: "default" | "results";
}) {
  const results = variant === "results";
  return (
    <ol className={results ? "results-board-list space-y-1" : "mt-2 space-y-1"}>
      {rows.map((r, i) => {
        const name = showName(r.name);
        const mine = name === you;
        return (
          <li
            key={r.id}
            className={
              results
                ? `results-board-row flex items-center justify-between rounded-md px-2.5 py-2 text-[13px] sm:text-sm ${
                    mine ? "results-board-you bg-elevated text-fg ring-1 ring-accent/50" : "bg-surface/60 text-fg/90"
                  }`
                : `flex items-center justify-between rounded-md px-2.5 py-2 text-sm ${
                    mine ? "bg-elevated text-fg ring-1 ring-accent/40" : "text-muted"
                  }`
            }
          >
            <span className="min-w-0 truncate font-medium">
              <span
                className={`mr-2.5 inline-block min-w-[1.25rem] font-mono tabular-nums ${
                  i < 3 ? "text-accent" : results ? "text-fg/70" : "text-muted"
                }`}
              >
                {i + 1}
              </span>
              {name}
              {mine && (
                <span className="ml-1.5 text-[10px] font-semibold tracking-[0.16em] text-accent uppercase sm:text-[11px]">
                  you
                </span>
              )}
            </span>
            <span className={`ml-3 shrink-0 font-mono tabular-nums ${results ? "text-fg" : ""}`}>
              {playMode === "coins" ? `${r.coins}` : fmt(r.timeSec)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function BoardPanel({
  rows,
  playMode,
  trackName,
  you,
  onClose,
}: {
  rows: ScoreRow[];
  playMode: PlayMode;
  trackName: string;
  you: string;
  onClose: () => void;
}) {
  return (
    <div className="board-panel mt-3 rounded-lg border border-line-strong bg-[#0a0b10]/95 p-3.5 text-left shadow-[inset_0_1px_0_rgba(244,212,138,0.08)]">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold tracking-[0.2em] text-[#f4d48a] uppercase sm:text-sm">
          Leaderboard · {trackName}
        </p>
        <button type="button" className="text-xs font-medium text-muted hover:text-fg" onClick={onClose}>
          Close
        </button>
      </div>
      <p className="mt-1 text-[11px] tracking-wide text-muted uppercase">
        {playMode === "gp" ? "Grand Prix" : playMode === "trial" ? "Time Trial" : "Coin Hunt"}
      </p>
      {rows.length === 0 ? (
        <p className="mt-3 text-sm text-muted">Finish a race to post a time.</p>
      ) : (
        <div className="mt-1 max-h-52 overflow-y-auto">
          <BoardList rows={rows} playMode={playMode} you={you} />
        </div>
      )}
    </div>
  );
}
