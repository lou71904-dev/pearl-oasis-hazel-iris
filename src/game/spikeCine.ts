/**
 * Race camera moments: the fly-in before the countdown, the push-in on 3-2-1, and the finish orbit.
 * It only ever writes the camera. The race underneath is untouched.
 */
import { clearRail } from "./spikeScenery";
import * as THREE from "three";
import { ROCKET_START_KNOBS } from "./spikeFeelExtras";

type Frame = { x: number; y: number; z: number; tx: number; tz: number; nx: number; nz: number; hw: number };

export type Cine = {
  /** Resolves when the fly-in is over or skipped. */
  intro: () => Promise<void>;
  skip: () => void;
  /** Call after the chase camera is placed. */
  apply: (camera: THREE.PerspectiveCamera, dt: number, s: { ship: THREE.Vector3; heading: number; state: string; countdownLeft: number }) => void;
  /** 1 normally, less just after the finish. */
  timeScale: () => number;
  dispose: () => void;
};

/** Share of the 3 second count that earns a rocket start. Matches ROCKET_START_KNOBS.WINDOW_S. */
const GREEN = (ROCKET_START_KNOBS.WINDOW_S / 3) * 100;

const ease = (u: number) => u * u * (3 - 2 * u);

/** Tracks whose full fly-in has been shown this visit. Restarts get the short one. */
const seen = new Set<string>();

export function createCine(o: {
  container: HTMLElement;
  theme: string;
  title: string;
  subtitle: string;
  frame: (t: number) => Frame;
  length: number;
  enabled: boolean;
}): Cine {
  let mode: "idle" | "intro" = "idle";
  let age = 0;
  let done: (() => void) | null = null;
  let finishAge = -1;
  const at = new THREE.Vector3();
  const to = new THREE.Vector3();
  const chasePos = new THREE.Vector3();
  const chaseLook = new THREE.Vector3();
  const short = seen.has(o.theme);
  const total = short ? 1.5 : 6.4;

  const card = document.createElement("div");
  card.setAttribute("data-cine", "");
  Object.assign(card.style, {
    position: "absolute", inset: "0", zIndex: "7", pointerEvents: "none", opacity: "0", transition: "opacity .35s",
    display: "flex", flexDirection: "column", justifyContent: "flex-end", padding: "0 6vw 13vh", color: "#fff",
    background: "linear-gradient(#000 0 9%, transparent 9% 91%, #000 91%)",
  } as Partial<CSSStyleDeclaration>);
  const h = document.createElement("div");
  h.textContent = o.title;
  Object.assign(h.style, { font: "400 clamp(38px, 9vw, 92px)/1 L3cLG, Kanit, sans-serif", textShadow: "0 4px 24px #000a" } as Partial<CSSStyleDeclaration>);
  const p = document.createElement("div");
  p.textContent = o.subtitle;
  Object.assign(p.style, { font: "600 clamp(14px, 2.2vw, 20px)/1.4 Kanit, system-ui, sans-serif", marginTop: "8px", textShadow: "0 2px 10px #000c" } as Partial<CSSStyleDeclaration>);
  const tip = document.createElement("div");
  tip.textContent = matchMedia("(pointer: coarse)").matches ? "Tap to skip" : "Press Space to skip";
  Object.assign(tip.style, { position: "absolute", right: "4vw", bottom: "calc(9vh + 14px)", font: "600 14px Kanit, system-ui, sans-serif", opacity: "0.8" } as Partial<CSSStyleDeclaration>);
  card.append(h, p, tip);
  o.container.append(card);

  // Launch meter: press the gas while the bar is in the green and the ship rockets off the line.
  const meter = document.createElement("div");
  meter.setAttribute("data-launch", "");
  Object.assign(meter.style, {
    position: "absolute", left: "50%", bottom: "5vh", width: "min(300px, 52vw)", transform: "translateX(-50%)", zIndex: "6",
    pointerEvents: "none", opacity: "0", transition: "opacity .25s", textAlign: "center", color: "#fff",
    font: "700 15px Kanit, system-ui, sans-serif", textShadow: "0 1px 6px #000c",
  } as Partial<CSSStyleDeclaration>);
  const word = document.createElement("div");
  const bar = document.createElement("div");
  Object.assign(bar.style, { position: "relative", height: "12px", marginTop: "6px", borderRadius: "6px", overflow: "hidden", background: `linear-gradient(90deg, #0009 ${100 - GREEN}%, #37d67a ${100 - GREEN}%)`, boxShadow: "0 0 0 2px #fffc" } as Partial<CSSStyleDeclaration>);
  const needle = document.createElement("div");
  Object.assign(needle.style, { position: "absolute", top: "0", bottom: "0", left: "0", width: "5px", background: "#fff" } as Partial<CSSStyleDeclaration>);
  bar.append(needle);
  meter.append(word, bar);
  o.container.append(meter);
  const setMeter = (left: number) => {
    const on = left > 0 && left <= 3;
    meter.style.opacity = on ? "1" : "0";
    if (!on) return;
    const u = 1 - left / 3;
    needle.style.left = `calc(${(u * 100).toFixed(1)}% - ${(u * 5).toFixed(1)}px)`;
    const text = u * 100 >= 100 - GREEN ? "Gas now!" : "Hold off, then gas in the green";
    if (word.textContent !== text) word.textContent = text;
  };

  // Everything but the picture steps aside during the fly-in.
  const hideHud = (on: boolean) => o.container.toggleAttribute("data-cine-on", on);
  const style = document.createElement("style");
  style.textContent = "[data-cine-on] > *:not(canvas):not([data-cine]) { opacity: 0 !important; pointer-events: none !important; }";
  o.container.append(style);

  const end = () => {
    if (mode !== "intro") return;
    mode = "idle";
    seen.add(o.theme);
    card.style.opacity = "0";
    hideHud(false);
    done?.();
    done = null;
  };
  const onKey = (e: KeyboardEvent) => {
    if (mode === "intro" && (e.code === "Space" || e.code === "Enter")) {
      e.preventDefault();
      e.stopPropagation();
      end();
    }
  };
  const onTap = () => {
    if (mode === "intro" && age > 0.4) end();
  };
  window.addEventListener("keydown", onKey, true);
  o.container.addEventListener("pointerdown", onTap, true);

  const shot = (camera: THREE.PerspectiveCamera, u: number, ship: THREE.Vector3, heading: number) => {
    // Three moves: down over the city, low along the grid, then round to the chase view.
    const cut1 = short ? 0 : 0.44;
    const cut2 = short ? 0 : 0.74;
    if (u < cut1) {
      const k = u / cut1;
      const f = o.frame((((150 - 95 * ease(k)) / o.length) % 1 + 1) % 1);
      const side = 26 - 16 * k;
      at.set(f.x + f.nx * side, f.y + 58 - 40 * ease(k), f.z + f.nz * side);
      clearRail(at);
      const g = o.frame(((-14 / o.length) % 1 + 1) % 1);
      to.set(g.x, g.y + 5, g.z);
    } else if (u < cut2) {
      const k = (u - cut1) / (cut2 - cut1);
      const f = o.frame((((8 - 34 * k) / o.length) % 1 + 1) % 1);
      at.set(f.x - f.nx * (f.hw * 0.62), f.y + 1.5 + 0.5 * k, f.z - f.nz * (f.hw * 0.62));
      const g = o.frame((((-9 - 16 * k) / o.length) % 1 + 1) % 1);
      to.set(g.x + g.nx * 2, g.y + 1.1, g.z + g.nz * 2);
    } else {
      const k = ease((u - cut2) / (1 - cut2));
      const a = heading + Math.PI * (1 - k) * 0.92;
      const d = 5.2 + 1.2 * k;
      at.set(ship.x - Math.sin(a) * d, ship.y + 1.1 + 1.65 * k, ship.z - Math.cos(a) * d);
      to.set(ship.x, ship.y + 0.6, ship.z).lerp(chaseLook, k);
      at.lerp(chasePos, k * k);
    }
    camera.position.copy(at);
    camera.up.set(0, 1, 0);
    camera.lookAt(to);
  };

  return {
    intro: () => {
      if (!o.enabled) return Promise.resolve();
      mode = "intro";
      age = 0;
      hideHud(true);
      card.style.opacity = short ? "0" : "1";
      return new Promise<void>((resolve) => (done = resolve));
    },
    skip: end,
    apply: (camera, dt, s) => {
      chasePos.copy(camera.position);
      if (mode === "intro") chasePos.add(to.set(Math.sin(s.heading) * 2.3, -0.35, Math.cos(s.heading) * 2.3));
      chaseLook.set(s.ship.x + Math.sin(s.heading) * 5.5, s.ship.y + 1.25, s.ship.z + Math.cos(s.heading) * 5.5);
      setMeter(s.state === "countdown" && mode !== "intro" && s.countdownLeft < 3 ? s.countdownLeft : 0);
      if (mode === "intro") {
        age += dt;
        shot(camera, Math.min(1, age / total), s.ship, s.heading);
        if (age >= total) end();
        return;
      }
      if (s.state === "countdown" && o.enabled) {
        // Sit between the ship and the racer queued behind it, then drop back as the count ends.
        const k = ease(Math.min(1, s.countdownLeft / 0.7));
        camera.position.x += Math.sin(s.heading) * 2.3 * k;
        camera.position.z += Math.cos(s.heading) * 2.3 * k;
        camera.position.y -= 0.35 * k;
        return;
      }
      if (s.state === "finished") {
        finishAge = finishAge < 0 ? 0 : finishAge + dt;
        const k = ease(Math.min(1, finishAge / 1.4));
        const a = s.heading + Math.PI * 0.93 * k + finishAge * 0.16;
        const d = 7 - 1.7 * k;
        at.set(s.ship.x - Math.sin(a) * d, s.ship.y + 2.7 - 1.35 * k, s.ship.z - Math.cos(a) * d);
        camera.position.lerp(at, k);
        to.set(s.ship.x, s.ship.y + 0.75, s.ship.z);
        chaseLook.lerp(to, k);
        camera.up.set(0, 1, 0);
        camera.lookAt(chaseLook);
      } else finishAge = -1;
    },
    timeScale: () => (finishAge < 0 || finishAge > 1.5 ? 1 : 0.32 + 0.68 * ease(Math.max(0, (finishAge - 0.55) / 0.95))),
    dispose: () => {
      done?.();
      done = null;
      window.removeEventListener("keydown", onKey, true);
      o.container.removeEventListener("pointerdown", onTap, true);
      o.container.removeAttribute("data-cine-on");
      card.remove();
      meter.remove();
      style.remove();
    },
  };
}
