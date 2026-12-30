/** Title, racer and track screens. One module for the site and the test page. */
import * as Sfx from "../audio";
import { dailyChallenge, dailyState, loadGhost } from "../spikeGhost";
import { formatRaceTime } from "../spikeTrack";
import { setSpeedClass, speedClass, SPEED_CLASSES } from "../spikeClass";
import { MAPS } from "./maps";
import { CUPS, pickedRacer, pickRacer, RACERS, racerOf, TRACK_LIST, type Racer } from "./roster";
import { mountFrontScene } from "./scene";
import { FRONT_CSS } from "./style";

export type FrontMode = "race" | "gp" | "trial" | "coins";
export type FrontPick = { mode: FrontMode; theme: string; cup: string; ai: string; racer: string };
export type FrontOptions = {
  screen?: "title" | "racer" | "track";
  modes: FrontMode[];
  pick?: Partial<FrontPick>;
  ai: string;
  onAi?: (ai: string) => void;
  onRacer?: (id: string) => void;
  onRace: (p: FrontPick) => void;
  /** Small links on the title screen. */
  links: { label: string; onClick: () => void }[];
};
const MODE: Record<FrontMode, [string, string]> = {
  gp: ["Grand Prix", "Three tracks, eight rivals, points for every finish."],
  race: ["Race", "Three laps against eight rivals."],
  trial: ["Time trial", "Three laps alone. Your best lap comes back as a ghost to chase."],
  coins: ["Coin hunt", "45 seconds to grab every coin you can."],
};
const AI: [string, string][] = [["easy", "Easy"], ["normal", "Medium"], ["hard", "Hard"]];
const track = (id: string) => TRACK_LIST.find((t) => t.id === id) ?? TRACK_LIST[0]!;
const art = (id: string, small = false) => `/hud-l3c/track-${id}${small ? "-s" : ""}.jpg`;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
const button = (cls: string, text: string, onClick: () => void) => {
  const b = el("button", cls, text);
  b.type = "button";
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    onClick();
  });
  return b;
};
export const mapPath = (id: string) => {
  const p = MAPS[id];
  return p ? `M${p.map(([x, y]) => `${x} ${y}`).join("L")}Z` : "";
};

export function mountFrontMenu(host: HTMLElement, o: FrontOptions): { dispose: () => void } {
  const lite = matchMedia("(pointer: coarse)").matches;
  const root = el("div", "fm");
  const style = el("style");
  style.textContent = FRONT_CSS;
  const stage = el("div", "fm-stage");
  const photo = el("div", "fm-photo");
  root.append(style, stage, photo);
  host.append(root);

  let racer: Racer = pickedRacer();
  const pick: FrontPick = { mode: o.modes[0]!, theme: "valles", cup: "comet", ai: o.ai, racer: racer.id, ...o.pick };
  if (!o.modes.includes(pick.mode)) pick.mode = o.modes[0]!;
  let screen: "title" | "racer" | "track" = o.screen ?? "title";

  const scene = (() => {
    try {
      return mountFrontScene(stage, { lite, first: racer.id, onReady: () => root.classList.add("is-lit") });
    } catch {
      root.classList.add("is-lit", "no-3d");
      return null;
    }
  })();

  /* ---- title ---- */
  const title = el("section", "fm-title");
  const logo = el("h1", "fm-logo");
  logo.append(el("span", "fm-logo-a", "Dogelon"), el("span", "fm-logo-b", "Rocket Rally"));
  const go = button("fm-go fm-start", lite ? "Tap to start" : "Start", () => show("racer"));
  const links = el("nav", "fm-links");
  for (const l of o.links) links.append(button("fm-link", l.label, l.onClick));
  const sound = button("fm-link", "", () => {
    Sfx.setMuted(!Sfx.isMuted());
    paintSound();
  });
  const paintSound = () => { sound.textContent = Sfx.isMuted() ? "Sound off" : "Sound on"; };
  paintSound();
  links.append(sound);
  title.append(logo, go, links);
  title.addEventListener("click", () => show("racer"));

  /* ---- racer ---- */
  const racerS = el("section", "fm-racer");
  const rHead = el("header", "fm-head");
  rHead.append(button("fm-back", "Back", () => show("title")), el("h2", "", "Choose your racer"));
  const card = el("div", "fm-card");
  const rName = el("h3", "fm-name");
  const rLine = el("p", "fm-line");
  const stats = el("dl", "fm-stats");
  const bars = (["speed", "accel", "handling", "drift"] as const).map((k) => {
    const dd = el("dd");
    for (let i = 0; i < 5; i++) dd.append(el("i"));
    stats.append(el("dt", "", { speed: "Speed", accel: "Pull-away", handling: "Steering", drift: "Drift" }[k]), dd);
    return [k, dd] as const;
  });
  card.append(rName, rLine, stats);
  const grid = el("div", "fm-faces");
  grid.setAttribute("role", "radiogroup");
  grid.setAttribute("aria-label", "Racer");
  const faces = RACERS.map((r) => {
    const b = button("fm-face", "", () => {
      if (racer.id === r.id && screen === "racer") return choose();
      setRacer(r);
      Sfx.sfxCoin();
    });
    b.style.setProperty("--c", r.color);
    b.setAttribute("role", "radio");
    b.setAttribute("aria-label", r.name);
    const im = el("img");
    im.src = `/hud-l3c/face_${r.id}.png`;
    im.alt = "";
    im.draggable = false;
    b.append(im, el("span", "", r.name));
    grid.append(b);
    return b;
  });
  const choose = () => {
    if (screen !== "racer" || leaving) return;
    leaving = window.setTimeout(() => {
      leaving = 0;
      show("track");
    }, scene ? 750 : 0);
    scene?.cheer(racer.id);
    Sfx.sfxItemGet();
  };
  let leaving = 0;
  const pickB = button("fm-go", "", choose);
  const rFoot = el("footer", "fm-foot");
  rFoot.append(grid, pickB);
  racerS.append(rHead, card, rFoot);
  const setRacer = (r: Racer) => {
    racer = r;
    pick.racer = r.id;
    pickRacer(r.id);
    o.onRacer?.(r.id);
    root.style.setProperty("--racer", r.color);
    rName.textContent = r.name;
    rLine.textContent = r.line;
    pickB.textContent = `Race as ${r.name}`;
    for (const [k, dd] of bars) {
      dd.setAttribute("aria-label", `${r[k]} out of 5`);
      [...dd.children].forEach((i, n) => i.classList.toggle("on", n < r[k]));
    }
    faces.forEach((b, i) => {
      const on = RACERS[i] === r;
      b.classList.toggle("on", on);
      b.setAttribute("aria-checked", String(on));
      b.tabIndex = on ? 0 : -1;
    });
    if (screen === "racer") scene?.view("racer", r.id);
  };

  /* ---- track ---- */
  const trackS = el("section", "fm-track");
  const tHead = el("header", "fm-head");
  const tabs = el("div", "fm-tabs");
  tabs.setAttribute("role", "tablist");
  const tabB = o.modes.map((m) => {
    const b = button("fm-tab", MODE[m][0], () => {
      pick.mode = m;
      Sfx.sfxCoin();
      paintTrack(true);
    });
    b.setAttribute("role", "tab");
    tabs.append(b);
    return [m, b] as const;
  });
  const daily = button("fm-daily", "", () => {
    pick.mode = "trial";
    pick.theme = dailyChallenge().theme;
    o.onRace({ ...pick });
  });
  tHead.append(button("fm-back", "Back", () => show("racer")), tabs, daily);
  const info = el("div", "fm-info");
  const tName = el("h3", "fm-name");
  const tLine = el("p", "fm-line");
  const tBest = el("p", "fm-best");
  info.append(tName, tLine, tBest);
  const map = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  map.setAttribute("class", "fm-map");
  map.setAttribute("viewBox", "-8 -8 116 116");
  map.setAttribute("aria-hidden", "true");
  const tFoot = el("footer", "fm-foot");
  const strip = el("div", "fm-strip");
  const side = el("div", "fm-side");
  const aiRow = el("div", "fm-ai");
  aiRow.setAttribute("role", "radiogroup");
  aiRow.setAttribute("aria-label", "Rivals");
  const paceRow = el("div", "fm-ai");
  paceRow.setAttribute("role", "radiogroup");
  paceRow.setAttribute("aria-label", "Speed");
  const paceB = SPEED_CLASSES.map((c) => {
    const b = button("", c.name, () => {
      setSpeedClass(c.id);
      Sfx.sfxCoin();
      paintTrack();
    });
    b.setAttribute("role", "radio");
    paceRow.append(b);
    return [c.id, b] as const;
  });
  const paceBox = el("div", "fm-opt"), aiBox = el("div", "fm-opt");
  paceBox.append(el("span", "", "Speed"), paceRow);
  aiBox.append(el("span", "", "Rivals"), aiRow);
  const aiB = AI.map(([id, label]) => {
    const b = button("", label, () => {
      pick.ai = id;
      o.onAi?.(id);
      paintTrack();
    });
    b.setAttribute("role", "radio");
    aiRow.append(b);
    return [id, b] as const;
  });
  const raceB = button("fm-go", "", () => o.onRace({ ...pick }));
  side.append(paceBox, aiBox, raceB);
  tFoot.append(strip, side);
  trackS.append(tHead, info, map, tFoot);

  let shown = "";
  let cycle = 0;
  const setPhoto = (id: string) => {
    if (shown === id) return;
    shown = id;
    const im = el("img");
    im.alt = "";
    im.src = art(id);
    im.decode().catch(() => undefined).then(() => {
      if (shown !== id) return;
      photo.append(im);
      requestAnimationFrame(() => im.classList.add("on"));
      window.setTimeout(() => {
        while (photo.children.length > 1) photo.firstElementChild!.remove();
      }, 700);
    });
  };
  const paintMap = (ids: string[], at: string) => {
    map.innerHTML = `<path class="u" d="${mapPath(at)}"/><path class="l" pathLength="1" d="${mapPath(at)}"/>`;
    const [x, y] = MAPS[at]?.[0] ?? [0, 0];
    map.insertAdjacentHTML("beforeend", `<circle cx="${x}" cy="${y}" r="3.4"/>`);
    void ids;
  };
  const focusTrack = (id: string, ids = [id]) => {
    const t = track(id);
    tName.textContent = t.name;
    tLine.textContent = t.line;
    setPhoto(id);
    paintMap(ids, id);
  };
  const paintTrack = (rebuild = false) => {
    const gp = pick.mode === "gp";
    for (const [m, b] of tabB) {
      b.classList.toggle("on", m === pick.mode);
      b.setAttribute("aria-selected", String(m === pick.mode));
    }
    for (const [id, b] of aiB) {
      b.classList.toggle("on", id === pick.ai);
      b.setAttribute("aria-checked", String(id === pick.ai));
    }
    for (const [id, b] of paceB) {
      b.classList.toggle("on", id === speedClass());
      b.setAttribute("aria-checked", String(id === speedClass()));
    }
    paceBox.hidden = pick.mode === "trial";
    aiBox.hidden = pick.mode === "trial" || !o.onAi;
    raceB.textContent = gp ? "Start cup" : pick.mode === "trial" ? "Start trial" : pick.mode === "coins" ? "Start hunt" : "Start race";
    window.clearInterval(cycle);
    if (rebuild || !strip.childElementCount) {
      strip.replaceChildren(...(gp
        ? CUPS.map((c) => {
          const b = button("fm-cup", "", () => { pick.cup = c.id; Sfx.sfxCoin(); paintTrack(); });
          b.dataset.id = c.id;
          const row = el("span", "fm-cup-pics");
          for (const id of c.tracks) { const im = el("img"); im.src = art(id, true); im.alt = ""; row.append(im); }
          b.append(row, el("span", "fm-cap", c.name));
          return b;
        })
        : TRACK_LIST.map((t) => {
          const b = button("fm-pic", "", () => { pick.theme = t.id; Sfx.sfxCoin(); paintTrack(); });
          b.dataset.id = t.id;
          const im = el("img");
          im.src = art(t.id, true);
          im.alt = "";
          b.append(im, el("span", "fm-cap", t.name));
          return b;
        })));
    }
    for (const b of strip.children as unknown as HTMLElement[]) {
      const on = b.dataset.id === (gp ? pick.cup : pick.theme);
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", String(on));
      if (on && screen === "track") strip.scrollTo({ left: b.offsetLeft - strip.clientWidth / 2 + b.offsetWidth / 2, behavior: rebuild ? "auto" : "smooth" });
    }
    if (gp) {
      const c = CUPS.find((x) => x.id === pick.cup) ?? CUPS[0]!;
      let i = 0;
      const step = () => {
        focusTrack(c.tracks[i]!, c.tracks);
        tBest.textContent = `Race ${i + 1} of 3 in the ${c.name}`;
        i = (i + 1) % 3;
      };
      step();
      cycle = window.setInterval(step, 3600);
    } else {
      focusTrack(pick.theme);
      const g = pick.mode === "trial" ? loadGhost(pick.theme) : null;
      tBest.textContent = g ? `Your best lap: ${formatRaceTime(g.lap)}` : MODE[pick.mode][1];
    }
    const d = dailyChallenge();
    const st = dailyState();
    daily.textContent = st.done ? `Daily challenge done, streak ${st.streak}` : `Daily: ${track(d.theme).name}, lap under ${d.goal.toFixed(1)} s`;
    daily.hidden = !o.modes.includes("trial");
  };

  root.append(title, racerS, trackS);
  const aim = () => {
    const tall = root.clientHeight > root.clientWidth;
    if (screen === "title") scene?.aim(tall ? 0 : 0.235, tall ? 0.14 : 0.1);
    else scene?.aim(tall ? 0 : 0.14, tall ? 0.09 : -0.05);
  };
  const show = (s: typeof screen) => {
    if (s !== screen) Sfx.sfxUse();
    Sfx.unlockAudio();
    window.clearTimeout(leaving);
    leaving = 0;
    screen = s;
    root.dataset.screen = s;
    title.inert = s !== "title";
    racerS.inert = s !== "racer";
    trackS.inert = s !== "track";
    window.clearInterval(cycle);
    if (s === "track") {
      paintTrack(true);
    }
    scene?.view(s === "track" ? "rest" : s, racer.id);
    aim();
  };
  const ro = new ResizeObserver(aim);
  ro.observe(root);
  setRacer(racer);
  show(screen);

  const step = (d: number) => {
    if (screen === "racer") setRacer(RACERS[(RACERS.indexOf(racer) + d + RACERS.length) % RACERS.length]!);
    else if (screen === "track" && pick.mode === "gp") {
      pick.cup = CUPS[(CUPS.findIndex((c) => c.id === pick.cup) + d + CUPS.length) % CUPS.length]!.id;
      paintTrack();
    } else if (screen === "track") {
      pick.theme = TRACK_LIST[(TRACK_LIST.findIndex((t) => t.id === pick.theme) + d + TRACK_LIST.length) % TRACK_LIST.length]!.id;
      paintTrack();
    } else return;
    Sfx.sfxCoin();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || !root.isConnected || root.closest("[inert]")) return;
    if ((e.target as HTMLElement | null)?.matches?.("input,textarea,select")) return;
    const left = e.code === "ArrowLeft" || e.code === "KeyA";
    if (left || e.code === "ArrowRight" || e.code === "KeyD") {
      e.preventDefault();
      step(left ? -1 : 1);
    } else if (e.code === "Escape" && screen !== "title") show(screen === "track" ? "racer" : "title");
    else if (e.code === "Enter" || e.code === "Space") {
      // A focused button keeps its own meaning.
      if ((document.activeElement as HTMLElement | null)?.closest?.("button") && root.contains(document.activeElement)) return;
      e.preventDefault();
      if (screen === "title") show("racer");
      else if (screen === "racer") choose();
      else o.onRace({ ...pick });
    } else return;
    e.stopPropagation();
  };
  window.addEventListener("keydown", onKey, true);

  return {
    dispose: () => {
      window.removeEventListener("keydown", onKey, true);
      window.clearInterval(cycle);
      window.clearTimeout(leaving);
      ro.disconnect();
      scene?.dispose();
      root.remove();
    },
  };
}
export { racerOf };
