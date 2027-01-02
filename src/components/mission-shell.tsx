import { memo, useCallback, useEffect, useRef, useState } from "react";
import { WORLDS as WORLD_PLACES } from "@/lib/explore/worlds";
import { AlertPrefs, type Page, Television } from "./launch-tv";
import pup from "../desk-parts/dogelon.webp";
import { Boot } from "./boot";
import { fit } from "@/lib/fit";
import "../desk.css";
import "../lib/explore/explore.css";
import "../mission.css";

const TIP = "mc_tip_v2";
const BASE = import.meta.env.BASE_URL || "/";
const WORLDS = BASE + "worlds/";
type Open = { close: () => void } | null;
type Mission = { startMission: () => void; setMissionPaused: (p: boolean) => void; setUniverseScale: (t: number) => void };
const mission = () => import("@/lib/mission-app.js") as Promise<Mission>;
const started = () => !!(globalThis as unknown as { __dogelonMissionCanvas?: object }).__dogelonMissionCanvas;
const busy = (on: boolean) => (globalThis as unknown as { __dogelonBusy?: (b: boolean) => void }).__dogelonBusy?.(on);
/** Everything the feeds write into. It never re-renders, so React does not wipe what they wrote. */
const PriceBox = memo(function PriceBox() {
  return (
    <section className="box price" aria-label="ELON price">
      <h2>ELON price <b id="change" /></h2>
      <div id="price" role="img" aria-label="Waiting for a price">{[..."$–.–"].map((c, i) => <i key={i}>{c}</i>)}</div>
      <div id="spark" title="Live price" />
      <dl><div className="mars"><dt>To Mars</dt><dd id="launches">0</dd></div><div className="earth"><dt>To Earth</dt><dd id="returns">0</dd></div><div><dt>Traded today</dt><dd id="vol">Waiting</dd></div></dl>
    </section>
  );
});
const TapeBox = memo(function TapeBox() {
  return (
    <section className="box tape" aria-label="Latest trades">
      <h2>Trades <b id="mode" /></h2>
      <ul id="tapeStrip"><li>Waiting for the first trade</li></ul>
      <div id="lamps" aria-label="Exchange connections" />
      <p>Last trade: <b id="lastPrint">none yet</b></p>
    </section>
  );
});
const DataPages = memo(function DataPages() {
  return (
    <div className="pages" tabIndex={0} aria-label="Data">
      <div className="pg trades"><h2>Latest trades</h2><div id="trades"><p>Waiting for the first trade. They show up the moment an exchange prints one.</p></div></div>
      <div className="pg biggest"><section><h2>Biggest buys, 24 hours</h2><ol id="topBuysList"><li className="tb-empty">Watching buys</li></ol></section><section><h2>Biggest sells, 24 hours</h2><ol id="topSellsList"><li className="tb-empty">Watching sells</li></ol></section></div>
      <div className="pg venues"><h2>Exchanges, 24 hours</h2><table id="venueTable"><thead><tr><th>Where</th><th className="num">Traded</th><th className="num">Buys</th><th className="num">Sells</th></tr></thead><tbody id="venues" /></table><p id="flow24" /><p className="note">Exchanges do not publish how many buys and sells they had, so this counts the trades the app has seen from each one. A busy exchange can have more.</p></div>
      <div className="pg burns"><h2 id="burnsScope">This week</h2><ol id="topBurnsList"><li className="tb-empty">No burns this week</li></ol><h2 id="burnsEarlier" hidden>Earlier</h2><ol id="olderBurnsList" hidden /></div>
      <div className="pg about">
        <h2>About</h2>
        <p>Mars colony: <b id="holders">Waiting</b> holders. Traded since you opened this: <b id="volLive">$0</b>.</p>
        <p className="links"><a href="https://dogelonmars.com" target="_blank" rel="noopener noreferrer">Website</a><a href="https://x.com/DogelonMars" target="_blank" rel="noopener noreferrer">X @DogelonMars</a><a href="https://github.com/lou71904-dev/pearl-oasis-hazel-iris/blob/mission-control/CREDITS.md" target="_blank" rel="noopener noreferrer">Picture and data credits</a></p>
        <p id="disclaimer">Not financial advice. The price is the last ELON/WETH trade on Uniswap. The 24 hour total is what exchanges report. The biggest lists hold the largest single trades this feed caught in 24 hours, not every one. The trade tape covers this visit only. Planets are where they really are right now, but drawn larger. $ELON is a memecoin: high risk, and you can lose everything. Check on chain before you act.</p>
      </div>
    </div>
  );
});

function Key({ label, lens = "white", className = "", ...p }: { label: string; lens?: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...p} className={`key ${lens} ${className}`}><span>{label}</span></button>;
}

/** Mission Control: the solar system on the big board, the flight controller's desk under it. */
/** The place a link points at, or null when it is not one we know. */
/** The place name in a link. A mangled link just opens the world. */
const unhash = (s: string) => { try { return decodeURIComponent(s); } catch { return undefined; } };
const deepLink = () => { const [w, s] = location.hash.slice(1).split("/"); return w && (w === "stars" || w === "worlds" || w === "craft" || WORLD_PLACES.some((x) => x.id === w)) ? [w, s] : null; };

export function MissionShell() {
  const [tip, setTip] = useState(false), [scale, setScale] = useState(0), [away, setAway] = useState(false), [page, setPage] = useState<Page>("off");
  const host = useRef<HTMLDivElement>(null), open = useRef<Open>(null), turn = useRef(0);

  useEffect(() => {
    fit();
    // Wide desks have room for the TV all the time. On a phone it rises when you press a TV button.
    if (matchMedia("(min-width: 1181px)").matches) setPage("guide");
    try { if (!localStorage.getItem(TIP)) setTip(true); } catch { /* private mode */ }
    let gone = false;
    if (!deepLink()) mission().then((m) => { if (gone) return; m.startMission(); if (!open.current) m.setMissionPaused(false); m.setUniverseScale(0); }).catch((e) => console.error("Mission Control failed to load", e));
    return () => { gone = true; };
  }, []);

  const home = useCallback(() => { turn.current++; open.current?.close(); open.current = null; busy(false); setAway(false); if (location.hash) history.replaceState(null, "", location.pathname + location.search); void mission().then((m) => { m.startMission(); m.setMissionPaused(false); }); }, []);
  const go = useCallback(async (to: string, spot?: string) => {
    const t = ++turn.current;
    setAway(true); busy(true);
    if (started()) void mission().then((m) => { if (t === turn.current) m.setMissionPaused(true); });
    open.current?.close(); open.current = null;
    history.replaceState(null, "", "#" + to + (spot ? "/" + encodeURIComponent(spot) : ""));
    if (to === "stars") { const s = await import("@/lib/explore/stars"); if (t === turn.current) open.current = s.openStars({ host: host.current!, base: WORLDS, onClose: home, onWorld: (id) => void go(id) }); }
    else if (to === "craft") { const c = await import("@/lib/explore/craftview"); if (t === turn.current) open.current = c.openCraft({ host: host.current!, base: WORLDS, id: spot ?? "iss", onClose: home, onWorld: (id, s) => void go(id, s), onPick: (id) => void go("craft", id) }); }
    else { const x = await import("@/lib/explore/explorer"); if (t === turn.current) open.current = x.openExplorer({ host: host.current!, base: WORLDS, world: to === "worlds" ? "mars" : to, pick: to === "worlds", spot, onClose: home, onStars: () => void go("stars"), onCraft: () => void go("craft", "iss") }); }
  }, [home]);

  useEffect(() => {
    const [w, s] = deepLink() ?? [];
    if (w) void go(w, s ? unhash(s) : undefined);
    const click = (e: MouseEvent) => { const b = (e.target as HTMLElement).closest?.<HTMLElement>("[data-explore]"); if (b) { const i = document.getElementById("info"); if (i) i.style.display = "none"; const [w, s] = b.dataset.explore!.split("/"); void go(w!, s); } };
    addEventListener("click", click);
    return () => { removeEventListener("click", click); open.current?.close(); open.current = null; };
  }, [go]);

  const closeTip = () => { setTip(false); try { localStorage.setItem(TIP, "1"); } catch { /* private mode */ } };
  const wide = () => matchMedia("(min-width: 1181px)").matches;
  const tab = (p: Page) => ({ className: page === p || (p === "guide" && page === "show") ? "lit" : "", "aria-pressed": page === p, onClick: () => setPage(page === p ? (wide() ? "guide" : "off") : p) });

  return (
    <>
      <div className="mission-shell desk-app" inert={away || undefined}>
        <div id="board">
          <canvas id="canvas" />
          <header className="plate"><h1>Dogelon Mission Control</h1><p id="skyClock">Setting the clock</p></header>
          {tip ? <div id="mcTip"><p>Every buy launches a rocket to Mars. Every sell flies one home. Tap any world to read about it or explore it.</p><Key label="Got it" lens="amber" className="lit" onClick={closeTip} /></div> : null}
          <div className="corner">
            <label className="dist"><span>Planet distances</span><input id="scaleSlider" className="lever" type="range" min={0} max={100} value={scale} aria-valuetext={scale < 10 ? "Squeezed together" : scale > 90 ? "Real" : `${scale}% of the way to real`} onChange={(e) => { const v = +e.target.value; setScale(v); void mission().then((m) => m.setUniverseScale(v / 100)); }} /></label>
            <button type="button" data-reset>Reset view</button>
            <button type="button" aria-pressed={page === "about"} onClick={() => setPage(page === "about" ? (wide() ? "guide" : "off") : "about")}>About</button>
          </div>
          <div id="banner" role="status" />
          <div id="info" />
          <div id="hoverName" />
          <div id="flash" />
          <div id="tourExit"><Key id="tourExitBtn" label="Exit tour" lens="red" /></div>
          <div id="salvageTouch" hidden>
            <div className="salv-stick" id="salvStick"><i id="salvStickNub" /></div>
            <div className="salv-actions"><button type="button" id="salvClimbBtn">Up</button><button type="button" id="salvDiveBtn">Down</button><button type="button" id="salvBoostBtn">Boost</button></div>
          </div>
          <div id="tourCompass" hidden><i id="tourCompassNeedle" /><span id="tourCompassLabel" /></div>
        </div>

        <div id="ui" className="console" data-page={page}>
          <div className="bank">
            <PriceBox />
            <Television page={page} setPage={setPage}><DataPages /></Television>
            <img className="pup" src={pup} alt="" />
            <TapeBox />
          </div>
          <div className="deck">
            <Key label="Explore Mars" lens="red" className="lit big" onClick={() => void go("mars")} />
            <Key label="Worlds" onClick={() => void go("worlds")} />
            <Key label="Stars" onClick={() => void go("stars")} />
            <Key label="Tour" id="tourBtn" className="btn-tour" title="Fly the ship yourself and look around" />
            <Key label="TV guide" {...tab("guide")} />
            <Key label="Trades" {...tab("trades")} />
            <Key label="Biggest" {...tab("biggest")} />
            <Key label="Burns" {...tab("burns")} />
            <Key label="Exchanges" {...tab("venues")} />
            <AlertPrefs />
            <Key label="Sound" id="muteBtn" className="btn-mute" />
          </div>
        </div>
      </div>
      <div ref={host} />
      <Boot base={WORLDS} skip={() => !!deepLink()} />
    </>
  );
}
