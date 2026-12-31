/** Title, main menu, racer and track screens. One module for the site and the test page. */
import { type Gfx, gfxPick, setGfxPick } from "../quality";
import * as Sfx from "../audio";
import { dailyChallenge, dailyState, loadGhost } from "../spikeGhost";
import { formatRaceTime } from "../spikeTrack";
import { setSpeedClass, type SpeedClass, speedClass, SPEED_CLASSES } from "../spikeClass";
import { MAPS } from "./maps";
import { CUPS, pickedRacer, pickRacer, RACERS, racerOf, TRACK_LIST, type Racer } from "./roster";
import { flyOwn, freshCount, MISSIONS, isDone, progressOf, rankOpen, raceBuild, type Reward } from "../garage";
import { GARAGE_CSS, mountGarage, mountMissions } from "./garage";
import { mountProgress, PROGRESS_CSS, saveLine } from "./progress";
import { type CupRun, cupRun, onLoaded, onStatus, startSaves } from "../save";
import { mountFrontScene } from "./scene";
import { FRONT_CSS } from "./style";
import { button, cupWins, el, faceArt, KIT_CSS, pic, trackArt, wipe } from "./kit";

export type FrontMode = "race" | "gp" | "trial" | "coins";
export type FrontPick = { mode: FrontMode; theme: string; cup: string; ai: string; racer: string; /** Carry on with this Grand Prix instead of starting one. */ resume?: CupRun };
export type FrontOptions = {
  screen?: "title" | "hub" | "racer" | "track" | "garage" | "missions" | "progress";
  /** A save code from a link: opens the progress page and loads it. */
  code?: string | null;
  modes: FrontMode[];
  pick?: Partial<FrontPick>;
  ai: string;
  onAi?: (ai: string) => void;
  onRacer?: (id: string) => void;
  onRace: (p: FrontPick) => void;
  /** Adds the online tile. */
  onOnline?: () => void;
  /** Small links on the title screen. */
  links: { label: string; onClick: () => void }[];
};
const MODE: Record<FrontMode, { name: string; line: string; art: string; a: string; b: string }> = {
  gp: { name: "Grand Prix", line: "Three tracks, nine racers, one trophy", art: "trophy", a: "#ff9a1f", b: "#d61f1f" },
  race: { name: "Quick race", line: "One track, three laps", art: "race", a: "#2fb4ff", b: "#1a4fe0" },
  trial: { name: "Time trial", line: "Chase your own ghost", art: "watch", a: "#b06aff", b: "#5a22d0" },
  coins: { name: "Coin hunt", line: "45 seconds to grab them all", art: "coin", a: "#37d67a", b: "#0c8a6a" },
};
const AI: [string, string][] = [["easy", "Easy"], ["normal", "Medium"], ["hard", "Hard"]];
const track = (id: string) => TRACK_LIST.find((t) => t.id === id) ?? TRACK_LIST[0]!;
export const mapPath = (id: string) => {
  const p = MAPS[id];
  return p ? `M${p.map(([x, y]) => `${x} ${y}`).join("L")}Z` : "";
};

export function mountFrontMenu(host: HTMLElement, o: FrontOptions): { dispose: () => void } {
  const lite = matchMedia("(pointer: coarse)").matches;
  const root = el("div", "gx fm");
  const style = el("style");
  style.textContent = KIT_CSS + FRONT_CSS + GARAGE_CSS + PROGRESS_CSS;
  const stage = el("div", "fm-stage");
  const photo = el("div", "fm-photo");
  // Real race footage plays behind the title.
  const reel = el("div", "fm-reel");
  const film = el("video");
  film.src = "/hud-l3c/title.mp4";
  film.poster = "/hud-l3c/title.jpg";
  film.muted = film.loop = film.playsInline = film.autoplay = true;
  film.setAttribute("muted", "");
  film.setAttribute("playsinline", "");
  film.setAttribute("aria-hidden", "true");
  reel.append(film);
  root.append(style, stage, photo, reel);
  host.append(root);

  let racer: Racer = pickedRacer();
  const pick: FrontPick = { mode: o.modes[0]!, theme: "valles", cup: "comet", ai: o.ai, racer: racer.id, ...o.pick };
  if (!o.modes.includes(pick.mode)) pick.mode = o.modes[0]!;
  type Screen = NonNullable<FrontOptions["screen"]>;
  let screen: Screen = o.screen ?? "title";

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
  const logoWrap = el("h1", "fm-logo");
  const logo = pic("/hud-l3c/logo.webp");
  logo.alt = "Dogelon Rocket Rally";
  logoWrap.append(logo);
  const press = button("fm-press gx-big", lite ? "Tap to start" : "Press start", () => show("hub"));
  title.append(logoWrap, press);
  title.addEventListener("click", () => show("hub"));

  /* ---- main menu ---- */
  const hub = el("section", "fm-hub");
  const hubTop = el("header", "fm-top");
  const small = pic("/hud-l3c/logo.webp", "fm-mark");
  const id = button("fm-id", "", () => show("racer"));
  const idFace = el("span", "fm-id-face"), idName = el("b"), idSub = el("small");
  const idWords = el("span", "fm-id-words");
  idWords.append(idName, idSub);
  id.append(idFace, idWords);
  id.setAttribute("aria-label", "Change racer");
  const prog = button("fm-prog", "", () => { Sfx.sfxItemGet(); show("progress"); });
  hubTop.append(small, prog, id);
  const tiles = el("div", "fm-tiles");
  tiles.dataset.n = String(o.modes.length + (o.onOnline ? 1 : 0));
  const tileB = o.modes.map((m, i) => {
    const d = MODE[m];
    const b = button(`fm-tile${i ? "" : " main"}`, "", () => {
      pick.mode = m;
      Sfx.sfxItemGet();
      show("racer");
    });
    b.style.setProperty("--a", d.a);
    b.style.setProperty("--b", d.b);
    b.style.setProperty("--d", `${0.05 + i * 0.07}s`);
    const words = el("span", "fm-tile-words");
    words.append(el("b", "gx-big", d.name), el("span", "", d.line));
    b.append(el("i", "fm-tile-bg"), pic(`/hud-l3c/art-${d.art}.webp`), words);
    tiles.append(b);
    return b;
  });
  if (o.onOnline) {
    const b = button("fm-tile net", "", () => { Sfx.sfxItemGet(); wipe(root, () => o.onOnline!()); });
    b.style.setProperty("--a", "#ff5fa8");
    b.style.setProperty("--b", "#a3186e");
    b.style.setProperty("--d", "0.12s");
    const words = el("span", "fm-tile-words"), trio = el("span", "fm-crew");
    words.append(el("b", "gx-big", "Race online"), el("span", "", "Up to eight players"));
    for (const id of ["cz", "dogelon", "kraken"]) trio.append(pic(faceArt(id)));
    b.append(el("i", "fm-tile-bg"), trio, words);
    tileB[0]!.after(b);
    tileB.splice(1, 0, b);
  }
  const links = el("nav", "fm-links");
  for (const l of o.links) links.append(button("gx-flat", l.label, l.onClick));
  const sound = button("gx-flat", "", () => {
    Sfx.setMuted(!Sfx.isMuted());
    paintSound();
  });
  const paintSound = () => { sound.textContent = Sfx.isMuted() ? "Sound: off" : "Sound: on"; };
  paintSound();
  links.append(sound);
  if (!lite) {
    const names: Record<Gfx, string> = { auto: "Graphics: automatic", smooth: "Graphics: smoothest", best: "Graphics: best looking" }, turn: Gfx[] = ["auto", "smooth", "best"];
    const gfx = button("gx-flat", names[gfxPick()], () => { const g = turn[(turn.indexOf(gfxPick()) + 1) % 3]!; setGfxPick(g); gfx.textContent = names[g]; });
    links.append(gfx);
  }
  const daily = button("fm-daily", "", () => {
    pick.mode = "trial";
    pick.theme = dailyChallenge().theme;
    o.onRace({ ...pick });
  });
  const carry = button("fm-daily go-on", "", () => {
    const r = cupRun();
    if (!r) return paintHub();
    pickRacer(r.racer);
    o.onRacer?.(r.racer);
    Object.assign(pick, { mode: "gp", cup: r.cup, ai: r.ai, racer: r.racer });
    o.onRace({ ...pick, resume: r });
  });
  const hubLow = el("footer", "fm-low"), chips = el("div", "fm-chips");
  chips.append(carry, daily);
  hubLow.append(chips, links);
  const shop = el("div", "fm-shop");
  const shopTile = (name: string, a: string, b: string, to: Screen) => {
    const t = button("", "", () => { Sfx.sfxItemGet(); show(to); }), sub = el("span");
    t.style.setProperty("--a", a);
    t.style.setProperty("--b", b);
    t.append(el("b", "gx-big", name), sub);
    shop.append(t);
    return { t, sub };
  };
  const garageT = shopTile("Garage", "#19c2b4", "#0a6f86", "garage"), missionT = shopTile("Missions", "#ff7a3a", "#c0220e", "missions");
  hub.append(hubTop, tiles, shop, hubLow);
  const paintHub = () => {
    idFace.replaceChildren(pic(faceArt(racer.id)));
    idName.textContent = racer.name;
    const w = Object.values(cupWins());
    const gold = w.filter((x) => x === 1).length;
    idSub.textContent = gold ? `${gold} of ${CUPS.length} gold cups` : w.length ? `${w.length} of ${CUPS.length} cups placed` : "Tap to change racer";
    const fresh = freshCount();
    garageT.sub.textContent = fresh ? "New parts to fit" : flyOwn() ? "Flying your rocket" : "Build your own rocket";
    garageT.t.querySelector("em")?.remove();
    if (fresh) garageT.t.append(el("em", "", String(fresh)));
    // The one that is closest to done.
    const next = MISSIONS.filter((m) => !isDone(m.id) && rankOpen(m.rank)).sort((a, b) => progressOf(b) / b.goal - progressOf(a) / a.goal || a.rank - b.rank)[0];
    missionT.sub.textContent = next ? next.text : "All done. Legend!";
    const run = cupRun(), rc = run && CUPS.find((c) => c.id === run.cup);
    carry.hidden = !rc || !o.modes.includes("gp");
    if (run && rc) carry.replaceChildren(el("b", "", `Carry on the ${rc.name}`), el("span", "", `Race ${run.round + 1} of 3, ${run.points.me ?? 0} points so far`));
    const sv = saveLine();
    prog.replaceChildren(el("b", "", "My progress"), el("small", sv.nudge ? "nudge" : "", sv.text));
    const d = dailyChallenge(), st = dailyState();
    daily.replaceChildren(el("b", "", st.done ? `Daily done, streak ${st.streak}` : "Daily challenge"), el("span", "", st.done ? "Back tomorrow with a new track" : `${track(d.theme).name}, lap under ${d.goal.toFixed(1)} s`));
    daily.hidden = !o.modes.includes("trial");
  };

  /* ---- racer ---- */
  const racerS = el("section", "fm-racer");
  const rHead = el("header", "fm-head");
  rHead.append(button("fm-back gx-flat", "Back", () => show("hub")), el("h2", "gx-big", "Choose your racer"));
  const card = el("div", "fm-card");
  const rName = el("h3", "fm-name gx-big");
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
      Sfx.sfxVoice(r.id, "yay", 0.8);
      Sfx.sfxCoin();
    });
    b.style.setProperty("--c", r.color);
    b.setAttribute("role", "radio");
    b.setAttribute("aria-label", r.name);
    b.append(pic(faceArt(r.id)), el("span", "", r.name));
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
    Sfx.sfxHorn(racer.id, 0.8);
  };
  let leaving = 0;
  const pickB = button("gx-go", "", choose);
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
    rName.style.animation = "none";
    void rName.offsetWidth;
    rName.style.animation = "";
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
    if (screen === "racer" || screen === "hub") { scene?.view("racer", r.id); scene?.build(raceBuild(), r.id); }
    paintHub();
  };

  /* ---- track ---- */
  const trackS = el("section", "fm-track");
  const tHead = el("header", "fm-head");
  const tTitle = el("h2", "gx-big");
  tHead.append(button("fm-back gx-flat", "Back", () => show("racer")), tTitle);
  const info = el("div", "fm-info");
  const tName = el("h3", "fm-name gx-big");
  const tLine = el("p", "fm-line");
  const tBest = el("p", "fm-best");
  const trio = el("div", "fm-trio");
  info.append(tName, tLine, tBest, trio);
  const map = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  map.setAttribute("class", "fm-map");
  map.setAttribute("viewBox", "-8 -8 116 116");
  map.setAttribute("aria-hidden", "true");
  const tFoot = el("footer", "fm-foot");
  const strip = el("div", "fm-strip");
  const side = el("div", "fm-side");
  const choice = (label: string, list: [string, string][], pickIt: (id: string) => void) => {
    const row = el("div", "fm-seg"), box = el("div", "fm-opt");
    row.setAttribute("role", "radiogroup");
    row.setAttribute("aria-label", label);
    const all = list.map(([v, name]) => {
      const b = button("", name, () => { pickIt(v); Sfx.sfxCoin(); paintTrack(); });
      b.setAttribute("role", "radio");
      row.append(b);
      return [v, b] as const;
    });
    box.append(el("span", "", label), row);
    return { box, set: (v: string) => all.forEach(([x, b]) => { b.classList.toggle("on", x === v); b.setAttribute("aria-checked", String(x === v)); }) };
  };
  const pace = choice("Speed", SPEED_CLASSES.map((c) => [c.id, c.name]), (v) => setSpeedClass(v as SpeedClass));
  const rivals = choice("Rivals", AI, (v) => { pick.ai = v; o.onAi?.(v); });
  const raceB = button("gx-go", "", () => o.onRace({ ...pick }));
  side.append(pace.box, rivals.box, raceB);
  tFoot.append(strip, side);
  trackS.append(tHead, info, map, tFoot);

  let shown = "";
  let cycle = 0;
  const setPhoto = (id: string) => {
    if (shown === id) return;
    shown = id;
    const im = pic(trackArt(id));
    im.decode().catch(() => undefined).then(() => {
      if (shown !== id) return;
      photo.append(im);
      requestAnimationFrame(() => im.classList.add("on"));
      window.setTimeout(() => {
        while (photo.children.length > 1) photo.firstElementChild!.remove();
      }, 700);
    });
  };
  const focusTrack = (id: string) => {
    const t = track(id);
    tLine.textContent = t.line;
    setPhoto(id);
    const [x, y] = MAPS[id]?.[0] ?? [0, 0];
    map.innerHTML = `<path class="u" d="${mapPath(id)}"/><path class="l" pathLength="1" d="${mapPath(id)}"/><circle cx="${x}" cy="${y}" r="4.4"/>`;
    return t;
  };
  const paintTrack = (rebuild = false) => {
    const gp = pick.mode === "gp";
    tTitle.textContent = gp ? "Choose a cup" : "Choose a track";
    trackS.classList.toggle("gp", gp);
    pace.set(speedClass());
    rivals.set(pick.ai);
    pace.box.hidden = pick.mode === "trial";
    rivals.box.hidden = pick.mode === "trial" || !o.onAi;
    raceB.textContent = gp ? "Start cup" : pick.mode === "trial" ? "Start trial" : pick.mode === "coins" ? "Start hunt" : "Start race";
    window.clearInterval(cycle);
    if (rebuild || !strip.childElementCount) {
      const wins = cupWins();
      strip.replaceChildren(...(gp
        ? CUPS.map((c) => {
          const b = button("fm-cup", "", () => { pick.cup = c.id; Sfx.sfxCoin(); paintTrack(); });
          b.dataset.id = c.id;
          const cup = pic("/hud-l3c/art-trophy.webp");
          cup.dataset.won = String(wins[c.id] ?? 0);
          b.append(cup, el("span", "fm-cap", c.name));
          return b;
        })
        : TRACK_LIST.map((t) => {
          const b = button("fm-pic", "", () => { pick.theme = t.id; Sfx.sfxCoin(); paintTrack(); });
          b.dataset.id = t.id;
          b.append(pic(trackArt(t.id, true)), el("span", "fm-cap", t.name));
          return b;
        })));
    }
    for (const b of strip.children as unknown as HTMLElement[]) {
      const on = b.dataset.id === (gp ? pick.cup : pick.theme);
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", String(on));
      if (on && screen === "track") strip.scrollTo({ left: b.offsetLeft - strip.clientWidth / 2 + b.offsetWidth / 2, behavior: rebuild ? "auto" : "smooth" });
    }
    trio.hidden = !gp;
    tBest.hidden = gp;
    if (gp) {
      const c = CUPS.find((x) => x.id === pick.cup) ?? CUPS[0]!;
      tName.textContent = c.name;
      trio.replaceChildren(...c.tracks.map((id, i) => { const f = el("figure"); f.append(pic(trackArt(id, true)), el("b", "", String(i + 1)), el("figcaption", "", track(id).name)); return f; }));
      let i = 0;
      const step = () => {
        const t = focusTrack(c.tracks[i]!);
        tLine.textContent = `${t.name}: ${t.line}`;
        [...trio.children].forEach((f, n) => f.classList.toggle("on", n === i));
        i = (i + 1) % 3;
      };
      step();
      cycle = window.setInterval(step, 3200);
    } else {
      tName.textContent = focusTrack(pick.theme).name;
      const g = pick.mode === "trial" ? loadGhost(pick.theme) : null;
      tBest.textContent = g ? `Your best lap: ${formatRaceTime(g.lap)}` : MODE[pick.mode].line;
    }
  };

  let shopBack: Screen = "hub";
  const garage = mountGarage({ racer: () => racer, scene, back: () => show(shopBack) });
  const missions = mountMissions({ back: () => show("hub"), toGarage: (r) => { want = r; shopBack = "missions"; show("garage"); } });
  let want: Reward | undefined;
  const progress = mountProgress({ back: () => show("hub"), changed: () => paintHub() });
  root.append(title, hub, racerS, trackS, garage.root, missions.root, progress.root);
  // Progress may arrive from another device while the menu is up.
  const offs = [onStatus(() => { if (screen === "hub") paintHub(); }), onLoaded(() => window.setTimeout(() => {
    if (!root.isConnected) return;
    racer = pickedRacer(); pick.racer = racer.id;
    if (screen === "hub") setRacer(racer);
    else if (screen === "missions") missions.open();
    progress.refresh();
  }))];
  const aim = () => {
    const tall = root.clientHeight > root.clientWidth;
    if (screen === "hub") scene?.aim(tall ? 0 : 0.27, tall ? -0.27 : -0.05);
    else if (screen === "garage") scene?.aim(tall ? 0 : 0.17, tall ? 0.09 : -0.1);
    else scene?.aim(tall ? 0 : 0.14, tall ? 0.09 : -0.05);
  };
  const put = (s: Screen) => {
    screen = s;
    root.dataset.screen = s;
    title.inert = s !== "title";
    hub.inert = s !== "hub";
    racerS.inert = s !== "racer";
    trackS.inert = s !== "track";
    garage.root.inert = s !== "garage";
    missions.root.inert = s !== "missions";
    progress.root.inert = s !== "progress";
    window.clearInterval(cycle);
    if (s === "track") paintTrack(true);
    if (s === "hub") paintHub();
    if (s === "title") void film.play().catch(() => undefined);
    else film.pause();
    scene?.view(s === "track" || s === "title" ? "rest" : s === "garage" ? "garage" : "racer", racer.id);
    if (s === "garage") { garage.open(want); want = undefined; } else scene?.build(raceBuild(), racer.id);
    if (s === "missions") missions.open();
    if (s === "progress") { progress.open(code ?? undefined); code = null; } else progress.close();
    if (s === "hub") shopBack = "hub";
    aim();
  };
  let moving = 0;
  const show = (s: Screen) => {
    if (s === screen || moving) return;
    Sfx.sfxUse();
    Sfx.unlockAudio();
    void Sfx.loadClips();
    window.clearTimeout(leaving);
    leaving = 0;
    moving = window.setTimeout(() => { moving = 0; }, 420);
    wipe(root, () => put(s));
  };
  const ro = new ResizeObserver(aim);
  ro.observe(root);
  let code = o.code;
  setRacer(racer);
  put(screen);
  void startSaves();

  const step = (d: number) => {
    if (screen === "hub") {
      const at = tileB.indexOf(document.activeElement as HTMLButtonElement);
      tileB[(Math.max(0, at) + (at < 0 ? 0 : d) + tileB.length) % tileB.length]!.focus();
    } else if (screen === "racer") setRacer(RACERS[(RACERS.indexOf(racer) + d + RACERS.length) % RACERS.length]!);
    else if (screen === "track" && pick.mode === "gp") {
      pick.cup = CUPS[(CUPS.findIndex((c) => c.id === pick.cup) + d + CUPS.length) % CUPS.length]!.id;
      paintTrack();
    } else if (screen === "track") {
      pick.theme = TRACK_LIST[(TRACK_LIST.findIndex((t) => t.id === pick.theme) + d + TRACK_LIST.length) % TRACK_LIST.length]!.id;
      paintTrack();
    } else if (screen === "garage") return garage.step(d);
    else if (screen === "missions") missions.step(d);
    else return;
    Sfx.sfxCoin();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || !root.isConnected || root.closest("[inert]")) return;
    if ((e.target as HTMLElement | null)?.matches?.("input,textarea,select")) return;
    const back = e.code === "ArrowLeft" || e.code === "KeyA" || e.code === "ArrowUp" || e.code === "KeyW";
    if (back || e.code === "ArrowRight" || e.code === "KeyD" || e.code === "ArrowDown" || e.code === "KeyS") {
      e.preventDefault();
      step(back ? -1 : 1);
    } else if (e.code === "Escape" && screen !== "title") show(screen === "track" ? "racer" : screen === "racer" ? "hub" : "title");
    else if (e.code === "Enter" || e.code === "Space") {
      // A focused button keeps its own meaning.
      if ((document.activeElement as HTMLElement | null)?.closest?.("button") && root.contains(document.activeElement)) return;
      e.preventDefault();
      if (screen === "title") show("hub");
      else if (screen === "hub") tileB[0]?.click();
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
      offs.forEach((f) => f());
      progress.dispose();
      window.clearTimeout(leaving);
      ro.disconnect();
      film.pause();
      film.removeAttribute("src");
      film.load();
      scene?.dispose();
      root.remove();
    },
  };
}
export { racerOf };
