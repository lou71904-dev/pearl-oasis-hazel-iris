import { useCallback, useEffect, useRef, useState } from "react";
import "../desk.css";
import "../lib/explore/explore.css";
import "../mission.css";

const TIP = "mc_tip_v2";
const BASE = import.meta.env.BASE_URL || "/";
const WORLDS = BASE + "worlds/";
type Open = { close: () => void } | null;
type Mission = { startMission: () => void; setMissionPaused: (p: boolean) => void; setUniverseScale: (t: number) => void };
const mission = () => import("@/lib/mission-app.js") as Promise<Mission>;

/** Mission Control: the solar system on the big board, the flight controller's desk under it. */
export function MissionShell() {
  const [tip, setTip] = useState(false), [scale, setScale] = useState(0), [market, setMarket] = useState(false), [credits, setCredits] = useState(false), [away, setAway] = useState(false);
  const host = useRef<HTMLDivElement>(null), open = useRef<Open>(null), turn = useRef(0);

  useEffect(() => {
    try { if (!localStorage.getItem(TIP)) setTip(true); } catch { /* private mode */ }
    let gone = false;
    mission().then((m) => { if (!gone) { m.startMission(); if (!open.current) m.setMissionPaused(false); m.setUniverseScale(0); } }).catch((e) => console.error("Mission Control failed to load", e));
    return () => { gone = true; };
  }, []);

  const home = useCallback(() => { turn.current++; open.current?.close(); open.current = null; setAway(false); if (location.hash) history.replaceState(null, "", location.pathname + location.search); void mission().then((m) => m.setMissionPaused(false)); }, []);
  const go = useCallback(async (to: string, spot?: string) => {
    const t = ++turn.current;
    setAway(true); setMarket(false);
    const m = await mission();
    m.setMissionPaused(true);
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
  const key = (label: string, lens: string, p: React.ButtonHTMLAttributes<HTMLButtonElement>) => <button type="button" {...p} className={`key ${lens} ${p.className ?? ""}`}><span>{label}</span></button>;

  return (
    <>
      <div className="mission-shell desk-app" inert={away || undefined}>
        <div id="board">
          <canvas id="canvas" />
          <header className="plate"><h1>Dogelon Mission Control</h1><p id="skyClock">Setting the clock</p></header>
          {tip ? <div id="mcTip"><p>Every buy launches a rocket to Mars. Every sell flies one home. Tap any world to explore it.</p>{key("Got it", "amber lit", { onClick: closeTip })}</div> : null}
          <div id="banner" role="status" />
          <div id="gameHud" hidden><div id="gameHudLine" /><div id="gameHudHint" className="game-hud-hint" /></div>
          <div id="info" />
          <section id="market" className="sheet" hidden={!market} aria-label="Market">
            <button type="button" className="shut" onClick={() => setMarket(false)}>Close</button>
            <h2>Market</h2>
            <dl><div><dt>Traded in 24 hours</dt><dd id="vol">Waiting</dd></div><div><dt>Where</dt><dd id="volSplit">Waiting</dd></div><div><dt>Since you opened this</dt><dd id="volLive">$0</dd></div><div><dt>Mars colony</dt><dd id="holders">Waiting</dd></div></dl>
            <h3>Trades</h3>
            <div id="trades"><p>None yet. They appear the moment an exchange prints one.</p></div>
            <p className="links"><a href="https://dogelonmars.com" target="_blank" rel="noopener noreferrer">Website</a><a href="https://x.com/DogelonMars" target="_blank" rel="noopener noreferrer">X @DogelonMars</a><button type="button" onClick={() => setCredits(true)}>Picture and data credits</button></p>
            <p id="disclaimer">Not financial advice. The price is the last ELON/WETH trade on Uniswap. The 24 hour total is what exchanges report. Trades shown are from this visit only. $ELON is a memecoin: high risk, and you can lose everything. Check on chain before you act.</p>
          </section>
          <section id="credits" className="sheet" hidden={!credits} aria-label="Credits">
            <button type="button" className="shut" onClick={() => setCredits(false)}>Close</button>
            <h2>Real data, and who made it</h2>
            <ul>
              <li>Mars heights: NASA MOLA. Moon heights: NASA LOLA. Earth heights: SRTM30+.</li>
              <li>Live close-up photos: NASA Solar System Treks (Viking, Lunar Reconnaissance Orbiter).</li>
              <li>Planet pictures: <a href="https://www.solarsystemscope.com/textures/" target="_blank" rel="noopener noreferrer">Solar System Scope</a>, CC BY 4.0.</li>
              <li>Moon, Pluto, Charon and Uranus pictures: <a href="https://stellarium.org" target="_blank" rel="noopener noreferrer">Stellarium</a> contributors, CC BY and CC BY-SA 4.0. Others from <a href="https://celestia.space" target="_blank" rel="noopener noreferrer">Celestia</a> contributors, CC BY and CC BY-SA, and NASA.</li>
              <li>Place names: International Astronomical Union and USGS.</li>
              <li>Stars: <a href="https://github.com/astronexus/HYG-Database" target="_blank" rel="noopener noreferrer">HYG database</a>, CC BY-SA 4.0. Constellation shapes: d3-celestial, BSD.</li>
            </ul>
            <p>Pictures were resized and colour balanced. Ground finer than the measurements is modelled.</p>
          </section>
          <div id="gameHub" className="sheet" hidden>
            <div className="game-hub-inner">
              <h2>Orbital Defense</h2>
              <p className="game-howto">Rocks are heading for Earth and Mars. Tap one to fire. Keep both worlds alive for five waves.</p>
              <p id="gameResult" className="game-result" hidden />
              <div className="game-modes"><button type="button" id="defenseModeBtn" className="key red game-mode-btn"><span>Start</span></button></div>
              <button type="button" id="gameQuitBtn" className="key white game-quit"><span>Close</span></button>
            </div>
          </div>
          <div id="storyDrops" className="sheet" hidden>
            <div className="story-hub-inner">
              <h2>Dogelon's story</h2>
              <div className="story-list">
                {[["ep01", "Signal from Sol", "Dogelon hears Mars calling, and Mission Control lights up."], ["ep02", "Ignition", "The first hop past the Moon. Pictures on the way."]].map(([id, t, b], i) => (
                  <div className="story-card" data-ep={id} key={id}><div className="story-card-meta"><div className="story-card-title">{i + 1}. {t}</div><div className="story-card-blurb">{b}</div></div><button type="button" className="key amber story-open-btn" data-ep={id}><span>Read</span></button></div>
                ))}
              </div>
              <button type="button" id="storyQuitBtn" className="key white game-quit"><span>Close</span></button>
            </div>
          </div>
          <div id="storyViewer" className="sheet" hidden>
            <div className="story-viewer-inner"><h2 id="storyViewerTitle">Episode</h2><p id="storyRadio" className="story-radio" hidden /><p id="storyViewerNote" className="story-howto" hidden /><div id="storyPanels" /><button type="button" id="storyBackBtn" className="key white game-quit"><span>Back</span></button></div>
          </div>
          <div id="hoverName" />
          <div id="flash" />
        </div>

        <div id="ui" className="desk main-desk">
          <div className="mod m-price">
            <div className="crt"><p id="price">Waiting</p><div id="spark" /><p className="crt-foot"><i className="beacon" /><span id="mode">Connecting</span></p></div>
          </div>
          <div className="mod m-tape"><ul id="tapeStrip" className="crt" aria-label="Latest trades"><li className="none">Trade tape is running. Nothing printed yet.</li></ul></div>
          <div className="mod m-count">
            <div className="read to-mars"><span>To Mars</span><output id="launches">0</output></div>
            <div className="read to-earth"><span>To Earth</span><output id="returns">0</output></div>
            <div className="read last"><span>Last trade</span><output id="lastPrint">None yet</output></div>
          </div>
          <div className="mod m-keys">
            {key("Explore Mars", "red big", { onClick: () => void go("mars") })}
            {key("Worlds", "green", { onClick: () => void go("worlds") })}
            {key("Stars", "blue", { onClick: () => void go("stars") })}
            {key("Tour", "green", { id: "tourBtn", className: "btn-tour" })}
            {key("Earth", "blue", { id: "earthBtn", className: "btn-earth" })}
            {key("Defend", "amber", { id: "gameBtn", className: "btn-game" })}
            {key("Story", "amber", { id: "storyBtn", className: "btn-story" })}
            {key("Market", `white ${market ? "lit" : ""}`, { onClick: () => { setMarket(!market); setCredits(false); }, "aria-expanded": market })}
            {key("Sound", "white", { id: "muteBtn", className: "btn-mute" })}
          </div>
          <div className="mod m-side">
            <div className="lever-box"><label htmlFor="scaleSlider">Distances</label><input id="scaleSlider" className="lever" type="range" min={0} max={100} value={scale} onChange={(e) => { const v = +e.target.value; setScale(v); void mission().then((m) => m.setUniverseScale(v / 100)); }} /><p id="scaleNote"><span>Squeezed</span><span>Real</span></p></div>
            <div id="venues" aria-label="Exchange connections" />
          </div>
          <p id="phaseNote" hidden />
        </div>
      </div>
      <div ref={host} />
    </>
  );
}
