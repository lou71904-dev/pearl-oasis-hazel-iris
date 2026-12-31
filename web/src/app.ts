import "@/styles.css";
import { loadPack, freePack } from "./packs";
import { TRACKS } from "./tracks";
import { startSpike3d, type Spike3dHandle } from "@/game/spike3d";
import { mountFrontMenu, type FrontPick } from "@/game/front/menu";
import { CUPS, pickedRacer, racerOf } from "@/game/front/roster";
import { mountLoading, type LoadingHandle } from "@/game/front/loading";
import { mountResults, resultId } from "@/game/front/results";
import { saveCup } from "@/game/front/kit";
import { keepCupRun } from "@/game/save";
import { mountOnline } from "@/game/front/online";
import { claudeConnector, type Connector } from "@/game/online/link";
import { webConnector } from "./connect";
import * as Sfx from "@/game/audio";
import { mountPodium } from "@/game/front/podium";
import { noGpu } from "@/game/quality";

const $ = (id: string) => document.getElementById(id)!;
const touch = matchMedia("(pointer: coarse)").matches;
const keys: [string, string][] = touch
  ? [["Drive", "Hold a finger anywhere"], ["Steer", "Slide it left or right"], ["Drift", "Hold the Drift button while you steer. Steer in to tighten, out to widen. Let go for a turbo: blue, then orange, then pink"], ["Trick", "Tap Drift as you leave a ramp, for a turbo when you land"], ["Item", "Tap the screen"], ["Boost", "Boost button, after 5 coins"]]
  : [["Drive", "W or up arrow"], ["Steer", "A and D, or the arrow keys"], ["Drift", "Hold Shift or Space while you steer. Steer in to tighten, out to widen. Let go for a turbo: blue, then orange, then pink"], ["Trick", "Tap Shift as you leave a ramp, for a turbo when you land"], ["Item", "F"], ["Boost", "E, after 5 coins"], ["Pause", "Esc"]];
for (const [name, how] of keys) {
  const dt = document.createElement("dt");
  const dd = document.createElement("dd");
  dt.textContent = name;
  dt.style.cssText = "font-weight:700;color:#ffd68a";
  dd.textContent = how;
  dd.style.margin = "0";
  $("keys").append(dt, dd);
}
const POINTS = [15, 12, 10, 9, 8, 7, 6, 5, 1];
const show = (id: string | null) => {
  if (id === null) document.getElementById("gpu-tip")?.remove();
  for (const p of ["menu", "how"]) $(p).hidden = p !== id;
};

let pick: FrontPick = { mode: "gp", theme: "valles", cup: "comet", ai: "normal", racer: pickedRacer().id };
let round = 0;
let points: Record<string, number> = {};
let run = 0;
let handle: Spike3dHandle | null = null;
let menu: { dispose: () => void } | null = null;
const cup = () => CUPS.find((c) => c.id === pick.cup)!;
const track = () => TRACKS.find((t) => t[0] === (pick.mode === "gp" ? cup().tracks[round] : pick.theme))!;

let saveCode: string | null = new URLSearchParams(location.hash.slice(1)).get("save");
if (saveCode) history.replaceState(null, "", location.pathname + location.search);
const openMenu = (screen: "title" | "hub" | "track" | "progress") => {
  stop();
  Sfx.stopEngine();
  menu?.dispose();
  show("menu");
  menu = mountFrontMenu($("menu"), {
    screen, code: saveCode, pick, ai: pick.ai, modes: ["gp", "race", "trial"],
    onAi: (ai) => { pick.ai = ai; },
    onOnline: net ? () => openOnline() : undefined,
    links: [{ label: "How to play", onClick: () => show("how") }],
    onRace: (p) => {
      const { resume, ...rest } = p;
      pick = rest;
      round = resume?.round ?? 0;
      points = resume ? Object.fromEntries(Object.entries(resume.points).map(([k, v]) => [k === "me" ? resume.racer : k, v])) : {};
      void start();
    },
  });
};
let online: { dispose: () => void } | null = null;
/** The private Claude page has its own live room; anywhere else players meet through public relays. */
const claude = (window as unknown as { claude?: { use: (n: string) => Promise<unknown> } }).claude;
let net: Connector | null = claude ? null : webConnector();
const openOnline = (code?: string | null) => {
  menu?.dispose();
  menu = null;
  show(null);
  online = mountOnline(document.body, {
    connect: net!, code, raceHost: $("race"),
    prepare: (theme, tell) => { const t = TRACKS.find((x) => x[0] === theme)!; return loadPack(t[0], (mb) => tell(Math.min(1, mb / t[2]))); },
    ready: freePack,
    onExit: () => openMenu("hub"),
  });
};
const stop = () => {
  online?.dispose();
  online = null;
  run += 1;
  load?.dispose();
  board?.dispose();
  load = board = null;
  handle?.dispose();
  handle = null;
  $("race").replaceChildren();
};
let load: LoadingHandle | null = null;
let board: { dispose: () => void } | null = null;
const fail = (message: string) => load?.fail(message, [{ label: "Try again", onClick: () => void start() }, { label: "Main menu", onClick: () => openMenu("track") }]);
const start = async () => {
  stop();
  menu?.dispose();
  menu = null;
  const mine = run;
  const t = track();
  show(null);
  load = mountLoading(document.body, { theme: t[0], solo: pick.mode === "trial", kicker: pick.mode === "gp" ? `${cup().name}, race ${round + 1} of 3` : pick.mode === "trial" ? "Time trial" : "Quick race" });
  Sfx.unlockAudio();
  Sfx.startBed(t[0]);
  try {
    await loadPack(t[0], (mb) => {
      load?.set(Math.min(0.5, (mb / t[2]) * 0.5), "Downloading the track");
    });
  } catch (err) {
    if (mine === run) fail(err instanceof Error ? err.message : "The track did not download.");
    return;
  }
  // Let the loading screen draw first: building the terrain holds the page for a moment.
  requestAnimationFrame(() => window.setTimeout(() => {
    if (mine === run) launch(mine, t);
  }, 30));
};
const launch = (mine: number, t: (typeof TRACKS)[number]) => {
  const me = pickedRacer();
  handle = startSpike3d($("race"), {
    mode: pick.mode === "trial" ? "trial" : "gp",
    theme: t[0],
    laps: 3,
    playerName: me.name,
    cupLabel: pick.mode === "gp" ? `${cup().name.replace(" Cup", "")} ${round + 1}/3` : undefined,
    aiDifficulty: pick.mode === "trial" ? undefined : (pick.ai as "normal"),
    onProgress: (p) => {
      if (mine !== run) return;
      load?.set(0.5 + p.ratio * 0.5, `Loading ${p.label.toLowerCase()}`);
      if (p.error) fail(p.error);
    },
    onReady: () => {
      freePack();
      load?.dispose();
      load = null;
      $("race").focus();
    },
    onRestart: () => void start(),
    onFinish: (r) => window.setTimeout(() => {
      if (mine !== run) return;
      const gp = pick.mode === "gp", last = gp && round === 2;
      const rows = [...r.racers].map((x) => {
        const id = resultId(x.id, x.isPlayer), won = gp ? POINTS[x.place - 1] ?? 0 : 0;
        points[id] = (points[id] ?? 0) + won;
        return { id, name: racerOf(id).name, me: x.isPlayer, place: x.place, time: x.time, finished: x.finished, won, total: points[id]! };
      });
      if (gp) { const me = pickedRacer().id; keepCupRun(last ? null : { racer: me, cup: cup().id, round: round + 1, ai: pick.ai, points: Object.fromEntries(Object.entries(points).map(([k, v]) => [k === me ? "me" : k, v])) }); }
      const showBoard = () => {
        board = mountResults(document.body, {
          mode: pick.mode, theme: t[0], rows, time: r.time, best: r.bestLap, laps: r.lapSplits, final: last,
          kicker: gp ? (last ? `${cup().name}, final standings` : `${cup().name}, race ${round + 1} of 3`) : pick.mode === "trial" ? "Time trial" : "Quick race",
          acts: [{ label: gp ? (last ? "New cup" : "Next race") : "Race again", onClick: next }, { label: "Main menu", onClick: () => openMenu("hub") }],
        });
      };
      if (!last) return showBoard();
      const table = [...rows].sort((a, b) => b.total - a.total || Number(b.me) - Number(a.me));
      saveCup(cup().id, table.findIndex((x) => x.me) + 1);
      stop();
      mountPodium(document.body, { cup: cup().name, rows: table.map((x) => ({ id: x.id, name: x.name, points: x.total, me: x.me })), onDone: showBoard });
    }, 1500),
  });
};
$("race").addEventListener("spike3d-exit", () => { if (!online) openMenu("track"); });
const next = () => {
  if (pick.mode !== "gp") return void start();
  if (round === 2) return openMenu("track");
  round += 1;
  void start();
};
$("howback").addEventListener("click", () => show("menu"));
const invited = new URLSearchParams(location.search).get("race");
if (invited && net && /^[a-z]{4}$/i.test(invited)) {
  history.replaceState(null, "", location.pathname);
  openOnline(invited);
} else openMenu(saveCode ? "progress" : "title");
saveCode = null;
// Online needs the page's live room. Without it the menu simply has no online tile.
void claude?.use("room").then((r) => {
  if (!r) return;
  net = claudeConnector(r as Parameters<typeof claudeConnector>[0]);
  if (menu && !handle && !online && !document.querySelector(".fm[data-screen=racer],.fm[data-screen=track]")) openMenu(document.querySelector(".fm[data-screen=hub]") ? "hub" : "title");
}).catch(() => undefined);

// Some browsers have graphics acceleration switched off. Then the processor draws every pixel and no setting makes it smooth, so say so.
if (noGpu()) {
  const tip = document.createElement("div"), ok = document.createElement("button");
  tip.id = "gpu-tip";
  tip.setAttribute("role", "status");
  tip.style.cssText = "position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:60;display:flex;gap:14px;align-items:center;max-width:min(640px,calc(100% - 28px));padding:12px 16px;border:3px solid #160a30;border-radius:12px;background:#3a2290;color:#fff6e0;font:600 16px/1.35 Kanit,system-ui,sans-serif";
  tip.append("Your browser is not using your graphics chip, so races will be slow. In its settings, search for graphics acceleration, turn it on and restart the browser.", ok);
  ok.textContent = "OK";
  ok.style.cssText = "flex:none;min-width:56px;min-height:44px;border:0;border-radius:9px;background:#ffb52e;color:#160a30;font:inherit;font-weight:800;cursor:pointer";
  ok.addEventListener("click", () => tip.remove());
  document.body.append(tip);
}
