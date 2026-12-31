import { useEffect, useRef, useState } from "react";
import pup from "../desk-parts/dogelon.webp";
import "../boot.css";

/** One step of getting ready: how much of the bar it is worth, and what to call it. */
type Step = { say: string; worth: number; part: number };

/**
 * The first screen. It stays up until the desk, the solar system and all of Mars are here, so nothing pops in later
 * and Explore opens straight away. The page's own HTML draws the same screen before any code has arrived.
 */
export function Boot({ base, skip }: { base: string; skip: () => boolean }) {
  const [on, setOn] = useState(true), [out, setOut] = useState(false), [line, setLine] = useState("Switching on"), [late, setLate] = useState(false);
  const fill = useRef<HTMLElement>(null), bar = useRef<HTMLDivElement>(null), leave = useRef(() => {});

  useEffect(() => {
    // A link straight to a world has its own loading screen.
    if (skip()) { setOn(false); return; }
    let gone = false;
    const from = performance.now(), steps: Record<"desk" | "sky" | "mars" | "rover", Step> = { desk: { say: "Warming up the desk", worth: 1, part: 0 }, sky: { say: "Placing the planets", worth: 2, part: 0 }, mars: { say: "Bringing in Mars", worth: 4, part: 0 }, rover: { say: "Fuelling the rover", worth: 1, part: 0 } };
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
    const mars = async () => {
      if (saver) return;
      const { gather } = await import("@/lib/explore/files");
      await gather(["mars-s.webp", "mars-hs.webp", "mars.webp", "mars-h.webp"].map((f) => base + f), (p) => set("mars", p), true);
    };
    const rover = async () => {
      if (saver) return;
      const files = ["kit/rover.glb", "kit/rover-wheel.glb", "kit/rider.glb", "sky.webp", "stars.bin", "stars.json", "mars-names.json"]; let n = 0;
      await Promise.all([import("@/lib/explore/explorer").then(() => set("rover", 0.3)), ...files.map((f) => fetch(base + f).then((r) => r.arrayBuffer()).catch(() => {}).then(() => set("rover", ++n / (files.length + 1))))]);
    };
    void (document.fonts?.ready ?? Promise.resolve()).then(() => set("desk", 1));
    void Promise.all([sky(), mars().catch(() => {}).then(() => set("mars", 1)), rover().catch(() => {}).then(() => set("rover", 1)), wait(900)]).then(async () => { paint(); await wait(Math.max(250, 1200 - (performance.now() - from))); leave.current(); });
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
