import { memo, useCallback, useEffect, useRef, useState } from "react";
import { AlertPrefs, LaunchDock } from "./launch-tv";
import mic from "../desk-parts/mic.webp";
import pup from "../desk-parts/dogelon.webp";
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
const CHANNELS = [["trades", "Trades"], ["biggest", "Biggest"], ["venues", "Venues"], ["burns", "Burns"], ["about", "About"], ["tv", "TV"]] as const;
type Channel = (typeof CHANNELS)[number][0];

/** Everything the feeds write into. It never re-renders, so React does not wipe what they wrote. */
const PriceScreen = memo(function PriceScreen() {
  return (
    <div className="screen s-price"><div className="glass">
      <p id="price">Waiting</p>
      <div id="spark" title="Live price" />
      <dl className="tally">
        <div className="mars"><dt>To Mars</dt><dd id="launches">0</dd></div>
        <div className="earth"><dt>To Earth</dt><dd id="returns">0</dd></div>
        <div><dt>24 h</dt><dd id="vol">Waiting</dd></div>
        <div className="last"><dt>Last trade</dt><dd id="lastPrint">None yet</dd></div>
      </dl>
      <p id="mode" />
    </div></div>
  );
});
const DataScreen = memo(function DataScreen() {
  return (
    <div className="screen s-data"><div className="glass" tabIndex={0} aria-label="Data screen">
      <div className="ch trades"><div id="trades"><p>The tape is running. Nothing printed yet.</p></div></div>
      <div className="ch biggest"><section><h2>Biggest buys, 24 hours</h2><ol id="topBuysList"><li className="tb-empty">Watching buys</li></ol></section><section><h2>Biggest sells, 24 hours</h2><ol id="topSellsList"><li className="tb-empty">Watching sells</li></ol></section></div>
      <div className="ch venues"><table id="venueTable"><thead><tr><th>Where</th><th className="num">24 hours</th><th className="num">Buys</th><th className="num">Sells</th></tr></thead><tbody id="venues" /></table><p id="flow24" title="Exchanges publish volume, not a split of buys and sells." /></div>
      <div className="ch burns"><h2 id="burnsScope">This week</h2><ol id="topBurnsList"><li className="tb-empty">No burns this week</li></ol><h2 id="burnsEarlier" hidden>Earlier</h2><ol id="olderBurnsList" hidden /></div>
      <div className="ch about">
        <p>Mars colony: <b id="holders">Waiting</b> holders. Traded since you opened this: <b id="volLive">$0</b>.</p>
        <p className="links"><a href="https://dogelonmars.com" target="_blank" rel="noopener noreferrer">Website</a><a href="https://x.com/DogelonMars" target="_blank" rel="noopener noreferrer">X @DogelonMars</a><a href="https://github.com/lou71904-dev/pearl-oasis-hazel-iris/blob/mission-control/CREDITS.md" target="_blank" rel="noopener noreferrer">Picture and data credits</a></p>
        <p id="disclaimer">Not financial advice. The price is the last ELON/WETH trade on Uniswap. The 24 hour total is what exchanges report. The biggest lists hold the largest single trades this feed caught in 24 hours, not every one. The trade tape covers this visit only. Planets are where they really are right now, but drawn larger. $ELON is a memecoin: high risk, and you can lose everything. Check on chain before you act.</p>
      </div>
    </div></div>
  );
});
const Lamps = memo(function Lamps() { return <div id="lamps" aria-label="Exchange connections" />; });

function Key({ label, lens = "white", className = "", ...p }: { label: string; lens?: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...p} className={`key ${lens} ${className}`}><span>{label}</span></button>;
}

/** Mission Control: the solar system on the big board, the flight controller's desk under it. */
export function MissionShell() {
  const [tip, setTip] = useState(false), [scale, setScale] = useState(0), [away, setAway] = useState(false), [ch, setCh] = useState<Channel | null>(null);
  const host = useRef<HTMLDivElement>(null), open = useRef<Open>(null), turn = useRef(0);

  useEffect(() => {
    // Wide desks have room for the tape all the time. On a phone the screen opens when you press a channel.
    if (matchMedia("(min-width: 1181px)").matches) setCh("trades");
    try { if (!localStorage.getItem(TIP)) setTip(true); } catch { /* private mode */ }
    let gone = false;
    if (!location.hash) mission().then((m) => { if (gone) return; m.startMission(); if (!open.current) m.setMissionPaused(false); m.setUniverseScale(0); }).catch((e) => console.error("Mission Control failed to load", e));
    // Get Mars ready quietly, so pressing Explore feels instant.
    const early = setTimeout(() => { void import("@/lib/explore/explorer"); for (const f of ["mars-s.webp", "mars-hs.webp"]) void fetch(WORLDS + f).catch(() => {}); }, 3500);
    return () => { gone = true; clearTimeout(early); };
  }, []);

  const home = useCallback(() => { turn.current++; open.current?.close(); open.current = null; busy(false); setAway(false); if (location.hash) history.replaceState(null, "", location.pathname + location.search); void mission().then((m) => { m.startMission(); m.setMissionPaused(false); }); }, []);
  const go = useCallback(async (to: string, spot?: string) => {
    const t = ++turn.current;
    setAway(true); busy(true);
    if (started()) void mission().then((m) => { if (t === turn.current) m.setMissionPaused(true); });
    open.current?.close(); open.current = null;
    history.replaceState(null, "", "#" + to + (spot ? "/" + encodeURIComponent(spot) : ""));
    if (to === "stars") { const s = await import("@/lib/explore/stars"); if (t === turn.current) open.current = s.openStars({ host: host.current!, base: WORLDS, onClose: home, onWorld: (id) => void go(id) }); }
    else { const x = await import("@/lib/explore/explorer"); if (t === turn.current) open.current = x.openExplorer({ host: host.current!, base: WORLDS, world: to === "worlds" ? "mars" : to, pick: to === "worlds", spot, onClose: home, onStars: () => void go("stars") }); }
  }, [home]);

  useEffect(() => {
    const [w, s] = location.hash.slice(1).split("/");
    if (w && /^[a-z]+$/.test(w)) void go(w, s ? decodeURIComponent(s) : undefined);
    const click = (e: MouseEvent) => { const b = (e.target as HTMLElement).closest?.<HTMLElement>("[data-explore]"); if (b) { const i = document.getElementById("info"); if (i) i.style.display = "none"; void go(b.dataset.explore!); } };
    addEventListener("click", click);
    return () => { removeEventListener("click", click); open.current?.close(); open.current = null; };
  }, [go]);

  const closeTip = () => { setTip(false); try { localStorage.setItem(TIP, "1"); } catch { /* private mode */ } };
  const wide = () => matchMedia("(min-width: 1181px)").matches;

  return (
    <>
      <div className="mission-shell desk-app" inert={away || undefined}>
        <div id="board">
          <canvas id="canvas" />
          <header className="plate"><h1>Dogelon Mission Control</h1><p id="skyClock">Setting the clock</p></header>
          {tip ? <div id="mcTip"><p>Every buy launches a rocket to Mars. Every sell flies one home. Tap any world to explore it.</p><Key label="Got it" lens="amber" className="lit" onClick={closeTip} /></div> : null}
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

        <div id="ui" className="console" data-ch={ch ?? "off"}>
          <div className="bank">
            <PriceScreen />
            <img className="prop mic" src={mic} alt="" />
            <DataScreen />
            <img className="prop pup" src={pup} alt="" />
            <LaunchDock onLive={() => setCh((c) => (wide() ? c : "tv"))} />
          </div>
          <div className="deck">
            <div className="plate9 p-ch">{CHANNELS.map(([id, label]) => <Key key={id} label={label} lens="green" className={`small c-${id} ${ch === id ? "lit" : ""}`} aria-pressed={ch === id} onClick={() => setCh(ch === id && !wide() ? null : id)} />)}</div>
            <div className="plate9 p-main">
              <Key label="Explore Mars" lens="red" className="lit big" onClick={() => void go("mars")} />
              <Key label="Worlds" lens="amber" onClick={() => void go("worlds")} />
              <Key label="Stars" lens="blue" onClick={() => void go("stars")} />
              <Key label="Tour" lens="green" id="tourBtn" className="btn-tour" title="Fly the ship yourself and look around" />
              <Key label="Reset view" id="viewReset" />
              <AlertPrefs />
              <Key label="Sound" id="muteBtn" className="btn-mute" />
            </div>
            <div className="plate9 p-lamps"><Lamps /></div>
            <div className="plate9 p-lever"><label htmlFor="scaleSlider">Distances</label><input id="scaleSlider" className="lever" type="range" min={0} max={100} value={scale} onChange={(e) => { const v = +e.target.value; setScale(v); void mission().then((m) => m.setUniverseScale(v / 100)); }} /><p><span>Squeezed</span><span>Real</span></p></div>
          </div>
        </div>
      </div>
      <div ref={host} />
    </>
  );
}
