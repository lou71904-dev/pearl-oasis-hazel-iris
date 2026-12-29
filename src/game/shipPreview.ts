// [rocket-ships menu-preview] begin — owned by Rocket Ships. Self-contained rotating 3D ship + seated rider preview
// for the main menu / hangar. Transparent canvas (no floor, no background), soft gold rim light, auto-rotate,
// ResizeObserver-driven sizing, pauses when the element is hidden/offscreen or the tab is hidden.
// Reads the same GLBs races use (public/glb/ship-<id>.glb + rider-<id>-meshy.glb, rider parented to the ship's riderSeat empty).
// Does not touch spikeShips / spike3d state; URL helpers are imported read-only so cache-busters stay in sync.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { glbShipUrl, riderGlbUrl } from "./spikeShips";

/** Ship ids with a Meshy cockpit GLB + seated rider (same set races load). */
export const PREVIEW_SHIP_IDS = ["dogelon", "elon", "saylor", "vitalik", "cz", "coinbase", "kraken", "robinhood", "cryptocom"] as const;
export type PreviewShipId = (typeof PREVIEW_SHIP_IDS)[number];
const MESHY = new Set<string>(PREVIEW_SHIP_IDS);

/** GLB file id for a ship id: Dogelon's hero is ship-dogelon-rocket.glb; others are ship-<id>.glb. */
const shipFile = (id: string) => (id === "dogelon" ? "dogelon-rocket" : id);
/** Dogelon's non-Meshy hangar picks (Drive Feel's Rocket v3 / Rocket (old) / Bike A): raw ship GLB, never a rider. URLs match spike3d PLAYER_SHIP_DEFAULT. */
export const DOGELON_ALT_URLS: Readonly<Record<string, string>> = {
  "dogelon-v3": "/glb/ship-dogelon-rocket-v3.glb?v=1",
  "dogelon-old": "/glb/ship-dogelon-rocket-old.glb?v=1",
  "dogelon-bikeA": "/glb/ship-dogelon.glb?v=r2",
};
export const previewShipUrl = (id: string) => DOGELON_ALT_URLS[id] ?? (MESHY.has(id) ? glbShipUrl(shipFile(id)) : `/glb/ship-${id}.glb?v=3`);
export const previewRiderUrl = (id: string) => (MESHY.has(id) ? riderGlbUrl(id) : null);

export type ShipPreviewOptions = {
  /** Show the seated rider (default true; also off with ?riders=0 like races). */
  rider?: boolean;
  /** Turntable speed in radians/sec (default 0.6). */
  spin?: number;
  /** Camera yaw offset so the first frame shows a 3/4 view (default 0.7 rad). */
  startYaw?: number;
  /** Called if the ship GLB fails to load (caller can show its sprite fallback). */
  onError?: (id: string) => void;
  /** Called once the ship (and rider, if any) are in the scene. */
  onReady?: (id: string) => void;
};

export type ShipPreviewHandle = {
  setShip: (id: string) => void;
  /** Current ship id. */
  readonly shipId: string;
  dispose: () => void;
};

const ridersQueryOff = (): boolean => {
  try {
    if (new URLSearchParams(window.location.search).get("riders") === "0") return true;
    return window.localStorage.getItem("drr-riders") === "0";
  } catch {
    return false;
  }
};

function disposeTree(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry?.dispose();
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mt of mats) {
      if (!mt) continue;
      for (const v of Object.values(mt)) if (v && (v as THREE.Texture).isTexture) (v as THREE.Texture).dispose();
      mt.dispose();
    }
  });
}

/** Mounts a rotating transparent 3D preview of `shipId` (ship + seated rider) into `el`. */
export function mountShipPreview(el: HTMLElement, shipId: string, opts: ShipPreviewOptions = {}): ShipPreviewHandle {
  const wantRider = opts.rider !== false && !ridersQueryOff();
  const spin = opts.spin ?? 0.6;

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  const cv = renderer.domElement;
  cv.style.display = "block";
  cv.style.width = "100%";
  cv.style.height = "100%";
  cv.style.background = "transparent";
  cv.style.pointerEvents = "none";
  cv.dataset.shipPreview = "1";
  cv.addEventListener("webglcontextlost", (ev) => ev.preventDefault());
  el.appendChild(cv);

  const scene = new THREE.Scene(); // no background → transparent
  const camera = new THREE.PerspectiveCamera(30, 2, 0.05, 50);

  // Lights: warm-cool hemisphere, warm key, cool fill, soft gold rim from behind (no white surfaces anywhere).
  scene.add(new THREE.HemisphereLight(0xc8d4ff, 0x2a1a10, 0.9));
  const key = new THREE.DirectionalLight(0xffe6c0, 1.6);
  key.position.set(2.5, 3.5, 2.5);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x6ec8ff, 0.5);
  fill.position.set(-3, 1.2, 1.5);
  scene.add(fill);
  const rimL = new THREE.DirectionalLight(0xffc457, 1.5);
  rimL.position.set(-2.5, 1.6, -3);
  scene.add(rimL);
  const rimR = new THREE.DirectionalLight(0xf4a640, 1.0);
  rimR.position.set(2.5, 0.8, -3);
  scene.add(rimR);

  const turntable = new THREE.Group();
  turntable.rotation.y = opts.startYaw ?? 0.7;
  scene.add(turntable);

  const loader = new GLTFLoader();
  let current = shipId;
  let token = 0;
  let model: THREE.Object3D | null = null;
  let radius = 1.2;
  let disposed = false;

  const FIT = 0.82;
  const PITCH = THREE.MathUtils.degToRad(18);
  const PREVIEW_SCALE: Readonly<Record<string, number>> = { kraken: 1.15 };

  const frame = () => {
    const vHalf = THREE.MathUtils.degToRad(camera.fov) / 2;
    const hHalf = Math.atan(Math.tan(vHalf) * camera.aspect);
    const half = Math.min(vHalf, hHalf);
    const ang = Math.atan(FIT * Math.tan(half));
    const dist = radius / Math.sin(Math.max(0.05, ang));
    camera.position.set(0, Math.sin(PITCH) * dist, Math.cos(PITCH) * dist);
    camera.lookAt(0, 0, 0);
    camera.near = Math.max(0.01, dist - radius * 2);
    camera.far = dist + radius * 2;
    camera.updateProjectionMatrix();
  };

  const prepMats = (root: THREE.Object3D) =>
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mt of mats) {
        const sm = mt as THREE.MeshStandardMaterial;
        if (!sm) continue;
        if (sm.map) sm.map.colorSpace = THREE.SRGBColorSpace;
        // Hangar has no environment map, and these hulls are single-sided.
        // Full metalness goes black, and the spin shows through the shell.
        sm.side = THREE.DoubleSide;
        if (sm.metalness > 0.55) sm.metalness = 0.35;
        if (sm.roughness < 0.4) sm.roughness = 0.45;
      }
    });

  const fitModel = (obj: THREE.Object3D) => {
    obj.position.set(0, 0, 0);
    obj.updateWorldMatrix(true, true);
    const box = new THREE.Box3();
    obj.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.visible) box.expandByObject(m);
    });
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3());
    obj.position.sub(c);
    radius = Math.max(0.3, box.getBoundingSphere(new THREE.Sphere()).radius) / (PREVIEW_SCALE[current] ?? 1);
    frame();
  };

  const load = (id: string) => {
    const my = ++token;
    loader.load(
      previewShipUrl(id),
      (gltf) => {
        if (disposed || my !== token) { disposeTree(gltf.scene); return; }
        const root = gltf.scene;
        prepMats(root);
        const holder = new THREE.Group();
        holder.add(root);
        fitModel(holder);
        if (model) { turntable.remove(model); disposeTree(model); }
        model = holder;
        turntable.add(holder);
        frame();
        const riderUrl = wantRider ? previewRiderUrl(id) : null;
        const seat = riderUrl ? root.getObjectByName("riderSeat") : null;
        if (!riderUrl || !seat) { opts.onReady?.(id); kick(); return; }
        loader.load(
          riderUrl,
          (rg) => {
            if (disposed || my !== token) { disposeTree(rg.scene); return; }
            prepMats(rg.scene);
            rg.scene.name = `rider_${id}`;
            seat.add(rg.scene);
            fitModel(holder);
            opts.onReady?.(id);
            kick();
          },
          undefined,
          () => { opts.onReady?.(id); kick(); },
        );
        kick();
      },
      undefined,
      () => { if (!disposed && my === token) opts.onError?.(id); },
    );
  };

  // Sizing.
  let w = 0;
  let h = 0;
  const resize = () => {
    const r = el.getBoundingClientRect();
    const nw = Math.max(1, Math.round(r.width));
    const nh = Math.max(1, Math.round(r.height));
    if (nw === w && nh === h) return;
    w = nw; h = nh;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    frame();
    kick();
  };
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
  ro?.observe(el);

  // Visibility: pause when offscreen, display:none (0×0), or tab hidden.
  let onScreen = true;
  const io = typeof IntersectionObserver !== "undefined"
    ? new IntersectionObserver((es) => { onScreen = es.some((e) => e.isIntersecting); kick(); })
    : null;
  io?.observe(el);
  const visible = () => onScreen && !document.hidden && w > 1 && h > 1 && el.isConnected;
  const onVis = () => kick();
  document.addEventListener("visibilitychange", onVis);

  let raf = 0;
  let last = 0;
  const tick = (t: number) => {
    raf = 0;
    if (disposed || !visible()) { last = 0; return; }
    const dt = last ? Math.min(0.1, (t - last) / 1000) : 0;
    last = t;
    turntable.rotation.y += spin * dt;
    renderer.render(scene, camera);
    raf = requestAnimationFrame(tick);
  };
  function kick() {
    if (!disposed && !raf && visible()) raf = requestAnimationFrame(tick);
  }

  resize();
  load(current);

  return {
    setShip(id: string) {
      if (disposed || id === current) return;
      current = id;
      load(id);
    },
    get shipId() { return current; },
    dispose() {
      if (disposed) return;
      disposed = true;
      token++;
      if (raf) cancelAnimationFrame(raf);
      ro?.disconnect();
      io?.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      if (model) disposeTree(model);
      renderer.dispose();
      cv.remove();
    },
  };
}
// [rocket-ships menu-preview] end
