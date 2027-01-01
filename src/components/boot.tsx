import { useEffect, useRef, useState } from "react";
import pup from "../desk-parts/dogelon.webp";
import "../boot.css";

/** One step of getting ready: how much of the bar it is worth, and what to call it. */
type Step = { say: string; worth: number; part: number };

/**
 * The first screen. It stays up until the desk and the solar system are here. The worlds follow in the background
 * while you look around, so Explore opens quickly. The page's own HTML draws the same screen before any code has arrived.
 */
export function Boot({ base, skip }: { base: string; skip: () => boolean }) {
  const [on, setOn] = useState(true), [out, setOut] = useState(false), [line, setLine] = useState("Switching on"), [late, setLate] = useState(false);
  const fill = useRef<HTMLElement>(null), bar = useRef<HTMLDivElement>(null), leave = useRef(() => {});

  useEffect(() => {
    // A link straight to a world has its own loading screen.
    if (skip()) { setOn(false); return; }
    let gone = false;
    const from = performance.now(), steps: Record<"desk" | "sky", Step> = { desk: { say: "Warming up the desk", worth: 1, part: 0 }, sky: { say: "Placing the planets", worth: 2, part: 0 } };
    const paint = () => {
      if (gone) return;
      const l = Object.values(steps), v = l.reduce((a, s) => a + s.worth * s.part, 0) / l.reduce((a, s) => a + s.worth, 0);
      if (fill.current) fill.current.style.transform = `scaleX(${v})`;
      bar.current?.setAttribute("aria-valuenow", String(Math.round(v * 100)));
      setLine(l.find((s) => s.part < 1)?.say ?? "Ready");
    };
    const set = (k: keyof typeof steps, v: number) => { steps[k].part = Math.max(steps[k].part, Math.min(1, v)); paint(); };
    const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
    leave.current = () => { if (gone) return; gone = true; setOut(true); setTimeout(() => setOn(false), 600); };
    const slow = setTimeout(() => setLate(true), 7000), stop = setTimeout(() => leave.current(), 40000);

    const sky = async () => {
      const { DefaultLoadingManager: m } = await import("three"), was = m.onProgress;
      let last = performance.now();
      m.onProgress = (u, a, b) => { was?.(u, a, b); last = performance.now(); set("sky", Math.min(0.95, a / Math.max(8, b))); };
      // The solar system is ready when it is drawing and its pictures have stopped arriving.
      for (;;) { await wait(120); if (gone) break; const c = (globalThis as unknown as { __dogelonMissionCanvas?: object }).__dogelonMissionCanvas; if (c && performance.now() - last > 700) break; }
      m.onProgress = was; set("sky", 1);
    };
    const saver = !!(navigator as unknown as { connection?: { saveData?: boolean } }).connection?.saveData;
    // The worlds come down quietly afterwards, nearest first, so the first screen never waits for them.
    const rest = async () => {
      if (saver) return;
      const get = (l: string[]) => Promise.all(l.map((f) => fetch(base + f, { priority: "low" } as RequestInit).then((r) => r.arrayBuffer()).catch(() => {}))), phone = matchMedia("(pointer: coarse)").matches || innerWidth < 760;
      await import("@/lib/explore/explorer").catch(() => {});
      await get(["mars-s.webp", "mars-hs.webp", "sky.webp", "kit/rover.glb", "kit/rover-wheel.glb", "kit/rider.glb", "stars.bin", "stars.json"]); await get(["mars.webp", `mars-${phone ? "hm" : "h"}.webp`, "mars-names.json"]);
      await get(["earth-s.webp", "earth-hs.webp", "earth.webp"]); await get([`earth-${phone ? "hm" : "h"}.webp`, "earth-night.webp", "earth-clouds.webp", "earth-names.json"]); await get([phone ? "people/dogelon-s.glb" : "people/dogelon.glb", "people/face.webp", "people/fur.webp", "people/cloth.webp"]);
    };
    void (document.fonts?.ready ?? Promise.resolve()).then(() => set("desk", 1));
    void Promise.all([sky(), wait(700)]).then(async () => { paint(); await wait(Math.max(150, 900 - (performance.now() - from))); leave.current(); await wait(1200); await rest(); });
    return () => { gone = true; clearTimeout(slow); clearTimeout(stop); };
    // Runs once, when the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!on) return null;
  return (
    <div className={out ? "boot out" : "boot"}>
      <img src={pup} alt="" width={120} height={120} />
      <b>Dogelon Mission Control</b>
      <div className="boot-bar" ref={bar} role="progressbar" aria-label="Loading" aria-valuemin={0} aria-valuemax={100}><i ref={fill} /></div>
      <p role="status">{line}</p>
      <button type="button" onClick={() => leave.current()} style={{ visibility: late ? "visible" : "hidden" }}>Go in now</button>
    </div>
  );
}
