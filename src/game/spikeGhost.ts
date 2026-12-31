/**
 * Time trial extras that live on the player's own device: a ghost of their best lap,
 * and one challenge a day that is the same for everyone.
 */
import { feat } from "./garage";
import { type Daily, kv, mark, mergeDaily, okDaily } from "./save";
import * as THREE from "three";
import type { LapTracker } from "./spikeTrack";

/** Raise this when the roads change, so ghosts of old layouts are dropped. */
const LAYOUT = 4;
const EVERY = 0.1;
/** Numbers per sample: x, y, z in cm, heading in mrad, lap position in 1/10000. */
const N = 5;
type Saved = { lap: number; d: number[] };
const keyFor = (theme: string) => `drr-ghost3d-${LAYOUT}-${theme}`;

export function loadGhost(theme: string): Saved | null {
  try {
    const s = JSON.parse(kv.get(keyFor(theme)) ?? "null") as Saved | null;
    return s && s.lap > 5 && Array.isArray(s.d) && s.d.length > N * 20 && s.d.every(Number.isFinite) ? s : null;
  } catch {
    return null;
  }
}

/** Best lap a clean run sets on each track, in seconds. The daily goal is built from it. */
const PAR: Record<string, number> = {
  station: 50, io: 51, europa: 52.5, tranquility: 46, valles: 55, saturn: 59.5, hyperlane: 60,
  horizon: 58.5, starbridge: 58.5, ceres: 54.5, comet: 54, vesta: 47.5,
};

export function dailyChallenge(now = new Date()): { theme: string; goal: number; day: string } {
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const n = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
  const themes = Object.keys(PAR);
  // Steps through every track before repeating one. The goal moves a little each time round.
  const theme = themes[(n * 5) % themes.length]!;
  const ease = [1.08, 1.03, 1.0, 1.05][Math.floor(n / themes.length) % 4]!;
  return { theme, goal: Math.round(PAR[theme]! * ease * 10) / 10, day };
}
const DAILY = "drr-daily";
export type DailyState = { done: boolean; streak: number; best: number; total: number; log: string[] };
export function dailyState(): DailyState {
  const none = { done: false, streak: 0, best: 0, total: 0, log: [] };
  try {
    const s = okDaily(JSON.parse(kv.get(DAILY) ?? "null"));
    if (!s) return none;
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const today = dailyChallenge().day;
    return { best: s.best, total: s.total, log: s.log, done: s.day === today, streak: s.day === today || s.day === dailyChallenge(yesterday).day ? s.streak : 0 };
  } catch {
    return none;
  }
}
const winDaily = () => {
  const s = dailyState();
  if (s.done) return;
  const day = dailyChallenge().day, streak = s.streak + 1, now: Daily = { day, streak, best: Math.max(s.best, streak), total: s.total + 1, log: [...s.log, day].slice(-400) };
  kv.set(DAILY, JSON.stringify(mergeDaily(null, now)));
  mark(true);
  feat("daily");
};

export function createGhost(o: { scene: THREE.Scene; ship: THREE.Object3D; container: HTMLElement; theme: string; lap: LapTracker }) {
  let best = loadGhost(o.theme);
  let rec: number[] = [];
  let shape: THREE.Object3D | null = null;
  const goal = dailyChallenge();
  const daily = goal.theme === o.theme && !dailyState().done;
  const quiet = () => performance.now() < news;
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: "varying float vE; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vE = 1.0 - abs(dot(normalize(normalMatrix * normal), normalize(mv.xyz))); gl_Position = projectionMatrix * mv; }",
    fragmentShader: "varying float vE; void main() { gl_FragColor = vec4(vec3(0.25, 0.75, 1.0) * (0.10 + 0.9 * vE * vE), 1.0); }",
  });
  const build = () => {
    // Copy the plain meshes only. Exhaust, lights, labels and boned pilots stay behind.
    const root = new THREE.Group();
    o.ship.updateWorldMatrix(true, true);
    const back = o.ship.matrixWorld.clone().invert();
    o.ship.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      const m = mesh.material as THREE.Material | undefined;
      if (!mesh.isMesh || (mesh as THREE.SkinnedMesh).isSkinnedMesh || (mesh as THREE.InstancedMesh).isInstancedMesh || !mesh.visible || !mesh.geometry.getAttribute("normal")) return;
      if (!m || Array.isArray(m) || m.transparent || m.blending === THREE.AdditiveBlending) return;
      const c = new THREE.Mesh(mesh.geometry, mat);
      c.matrixAutoUpdate = false;
      c.matrix.multiplyMatrices(back, mesh.matrixWorld);
      root.add(c);
    });
    root.rotation.order = "YXZ";
    root.visible = false;
    o.scene.add(root);
    return root;
  };
  const chip = document.createElement("div");
  chip.setAttribute("data-ghost", "");
  Object.assign(chip.style, {
    position: "absolute", top: "22vh", left: "50%", transform: "translateX(-50%)", zIndex: "6", pointerEvents: "none", display: "none",
    font: "700 18px Kanit, system-ui, sans-serif", fontVariantNumeric: "tabular-nums", padding: "4px 12px", borderRadius: "0", background: "#000a", color: "#fff", textAlign: "center",
  } as Partial<CSSStyleDeclaration>);
  o.container.append(chip);

  let shownAt = 0;
  let news = 0;
  const say = (text: string) => {
    chip.textContent = text;
    chip.style.color = "#ffcf73";
    chip.style.display = "block";
    news = performance.now() + 2600;
  };
  const off = o.lap.on("lap", (e) => {
    if (e.type !== "lap") return;
    if (rec.length > N * 20 && (!best || e.lapTime < best.lap)) {
      const first = !best;
      best = { lap: e.lapTime, d: rec };
      kv.set(keyFor(o.theme), JSON.stringify(best));
      mark(true);
      say(first ? "Lap saved. Your ghost races you now" : `New best lap, ${e.lapTime.toFixed(2)} s`);
    }
    if (daily && e.lapTime <= goal.goal && !dailyState().done) {
      winDaily();
      say(`Daily challenge done. Streak ${dailyState().streak}`);
    }
    rec = [];
  });
  return {
    update: (t: number, startT: number) => {
      if (o.lap.raceState !== "racing") {
        if (shape) shape.visible = false;
        if (o.lap.raceState === "countdown" && daily) {
          chip.style.display = "block";
          chip.textContent = `Daily challenge: a lap under ${goal.goal.toFixed(1)} s`;
        } else if (!quiet()) chip.style.display = "none";
        return;
      }
      const now = o.lap.currentLapTime;
      if (rec.length / N <= now / EVERY) {
        const p = o.ship.position;
        let along = (((t - startT) % 1) + 1) % 1;
        if (along > 0.9 && now < 5) along = 0; // the grid is just behind the line
        rec.push(Math.round(p.x * 100), Math.round(p.y * 100), Math.round(p.z * 100), Math.round(Math.atan2(2 * (o.ship.quaternion.w * o.ship.quaternion.y + o.ship.quaternion.x * o.ship.quaternion.z), 1 - 2 * (o.ship.quaternion.y ** 2 + o.ship.quaternion.x ** 2)) * 1000), Math.round(along * 10000));
      }
      if (!best) {
        if (quiet()) return;
        chip.style.display = daily ? "block" : "none";
        if (daily) chip.textContent = `Goal ${goal.goal.toFixed(1)} s`;
        return;
      }
      shape ??= build();
      const d = best.d;
      const last = d.length / N - 1;
      const f = Math.min(last - 0.001, now / EVERY);
      const i = Math.floor(f);
      const u = f - i;
      const at = (k: number) => (d[i * N + k]! + (d[(i + 1) * N + k]! - d[i * N + k]!) * u) / 100;
      shape.position.set(at(0), at(1), at(2));
      const a = d[i * N + 3]! / 1000;
      const b = d[(i + 1) * N + 3]! / 1000;
      shape.rotation.y = a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * u;
      // Not while it sits inside the ship.
      shape.visible = now > 0.4 && shape.position.distanceTo(o.ship.position) > 2.2;
      if (!quiet() && (now - shownAt > 0.25 || now < shownAt)) {
        shownAt = now;
        const along = ((((t - startT) % 1) + 1) % 1) * 10000;
        let k = 0;
        while (k < last && d[k * N + 4]! < along) k++;
        const gap = now - k * EVERY;
        chip.style.display = now > 2 && along < 9900 ? "block" : "none";
        chip.textContent = `${gap > 0 ? "+" : "−"}${Math.abs(gap).toFixed(1)} s to best${daily ? `, goal ${goal.goal.toFixed(1)}` : ""}`;
        chip.style.color = gap > 0.05 ? "#ff9d8a" : "#8dffb0";
      }
    },
    dispose: () => {
      off?.();
      chip.remove();
      if (shape) o.scene.remove(shape);
      mat.dispose();
    },
  };
}
