import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as Sfx from "./audio";
import { buildKenneyTrack, applyKenneyRoadTexture } from "./buildKenneyTrack";

export type Spike3dHandle = { dispose: () => void };

/** Art-direction palettes (color fallbacks if textures fail). */
const HIGHWAY = {
  bg: 0x070812,
  skyTop: 0x0c1428,
  skyMid: 0x070812,
  skyBot: 0x03040a,
  ion: 0x4de8ff,
};
const OLYMPUS = {
  bg: 0x120418,
  skyTop: 0x3a0a3a,
  skyMid: 0x120418,
  skyBot: 0x08020c,
  ridge: 0x1a0a14,
};
const BELT = {
  bg: 0x04060e,
  skyTop: 0x1a1040,
  skyMid: 0x0a0c1c,
  skyBot: 0x020308,
};

type ThemeId = "highway" | "olympus" | "belt";

const THEMES: Record<
  ThemeId,
  { label: string; sky: string; road: string; bg: number; key: string }
> = {
  highway: {
    label: "Highway",
    sky: "/spike/01_sky_highway.png",
    road: "/spike/04_road_highway.png",
    bg: HIGHWAY.bg,
    key: "H",
  },
  olympus: {
    label: "Olympus",
    sky: "/spike/02_sky_olympus.png",
    road: "/spike/05_road_olympus.png",
    bg: OLYMPUS.bg,
    key: "O",
  },
  belt: {
    label: "Neon Belt",
    sky: "/spike/03_sky_neon_belt.png",
    road: "/spike/06_road_neon_belt.png",
    bg: BELT.bg,
    key: "B",
  },
};

const THEME_ORDER: ThemeId[] = ["highway", "olympus", "belt"];

/** Theme-aware cropped roadside props (densify ~8–12/side along CatmullRom). */
const DECOR_BY_THEME: Record<
  ThemeId,
  { urls: string[]; countPerSide: number; scale: number; billboardFrom?: number }
> = {
  highway: {
    urls: [
      "/spike/07_lamp_a.png",
      "/spike/07_lamp_b.png",
      "/spike/07_lamp_c.png",
      "/spike/07_lamp_d.png",
    ],
    countPerSide: 10,
    scale: 3.6,
  },
  olympus: {
    urls: [
      "/spike/08_spire_a.png",
      "/spike/08_spire_b.png",
      "/spike/08_spire_c.png",
    ],
    countPerSide: 9,
    scale: 4.2,
  },
  belt: {
    // pylons a–g (skip h) + billboards; billboardFrom marks first billboard index
    urls: [
      "/spike/09_pylon_a.png",
      "/spike/09_pylon_b.png",
      "/spike/09_pylon_c.png",
      "/spike/09_pylon_d.png",
      "/spike/09_pylon_e.png",
      "/spike/09_pylon_f.png",
      "/spike/09_pylon_g.png",
      "/spike/10_billboard_wide.png",
      "/spike/10_billboard_sq_a.png",
      "/spike/10_billboard_sq_b.png",
    ],
    countPerSide: 11,
    scale: 3.8,
    billboardFrom: 7,
  },
};

/** AI rival billboard pack (7 rivals). AI dogelon lives as ship-dogelon-alt.png only — never player. */
const RACER_IDS = [
  "elon",
  "saylor",
  "vitalik",
  "jelly",
  "crab",
  "moth",
  "cactus",
] as const;
type RacerId = (typeof RACER_IDS)[number];
const racerUrl = (id: RacerId) => `/spike/racers/ship-${id}.png`;
/** Player = live /sprites/ship-dogelon.png ONLY (Unity likeness lock). */
const SHIP_URL = "/sprites/ship-dogelon.png";
const SHIP_FALLBACK_URL = "/spike/11_ship_34.png"; // never AI racers/ship-dogelon

/** Drive Feel v1 on Pass A tick (world units along curve). */
const MAX_SPEED = 26;
const ACCEL = 20;
const BRAKE = 28;
const REVERSE_MAX = 8;
const COAST_DRAG = 5;
const STEER_RATE = 3.4;
const LATERAL_MAX = 1.08;
const LATERAL_SPRING = 1.25;
const BOOST_MULT = 1.75;
const BOOST_DURATION = 0.95;
const BOOST_COOLDOWN = 1.8;
const BUMP_PUNCH = 0.62;
const BUMP_DECAY = 9.5;
const BUMP_COOLDOWN = 0.32;
const BUMP_SPEED_MUL = 0.86;
const BUMP_LAT_MUL = 0.78;
const CAM_BACK = 7.0;
const CAM_HEIGHT = 3.05;
const CAM_LOOK = 4.6;
const CAM_LOOK_Y = 1.1;
const CAM_FOLLOW = 7.2;
const CAM_BOOST_FOLLOW = 9.0;
const CAM_FOV = 55;
const CAM_BOOST_FOV = 58.5;
const BANK_LAT = 0.18;
const BANK_STEER = 0.06;
const TRACK_RADIUS = 1.35;
const DECOR_SIDE_OFFSET = 4.2;

/**
 * Preview-only Three.js driveable chase-cam spike. Does not touch Mode-7 / createRally.
 * Art: skydome 01–03, Kenney road + asphalt 04–06, cropped props 07–10,
 * player live /sprites/ship-dogelon.png; AI rivals /spike/racers. H/O/B theme.
 * Pass A tick + Drive Feel v1 + Track Mesh. Touch pads thickened.
 */
export function startSpike3d(container: HTMLElement): Spike3dHandle {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(HIGHWAY.bg);

  const camera = new THREE.PerspectiveCamera(CAM_FOV, 1, 0.1, 500);
  let lastFov = CAM_FOV;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(container.clientWidth || 1, container.clientHeight || 1);
  renderer.domElement.style.display = "block";
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";
  renderer.domElement.style.touchAction = "none";
  container.appendChild(renderer.domElement);

  const loader = new THREE.TextureLoader();
  const gltfLoader = new GLTFLoader();
  const ownedTextures: THREE.Texture[] = [];
  const trackOwned = (tex: THREE.Texture) => {
    ownedTextures.push(tex);
    return tex;
  };

  // --- procedural skydome fallback (kept; texture dome prefers on top) ---
  const skyGeo = new THREE.SphereGeometry(200, 32, 24);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      highwayNavy: { value: new THREE.Color(HIGHWAY.bg) },
      olympusTop: { value: new THREE.Color(OLYMPUS.skyTop) },
      olympusMid: { value: new THREE.Color(OLYMPUS.skyMid) },
      ionCyan: { value: new THREE.Color(HIGHWAY.ion) },
      ridgeColor: { value: new THREE.Color(OLYMPUS.ridge) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 highwayNavy;
      uniform vec3 olympusTop;
      uniform vec3 olympusMid;
      uniform vec3 ionCyan;
      uniform vec3 ridgeColor;
      varying vec3 vDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      void main() {
        float y = vDir.y;
        float elev = y * 0.5 + 0.5;
        vec3 col = mix(highwayNavy, olympusMid, smoothstep(0.15, 0.55, elev));
        col = mix(col, olympusTop, smoothstep(0.55, 1.0, elev) * 0.55);
        vec2 laneUv = vec2(atan(vDir.z, vDir.x) * 0.3183 + 0.5, elev);
        float stars = step(0.992, hash(floor(laneUv * vec2(48.0, 24.0))));
        stars *= smoothstep(0.25, 0.45, elev) * smoothstep(0.85, 0.55, elev);
        col += vec3(0.75, 0.8, 1.0) * stars * 0.35;
        float az = atan(vDir.z, vDir.x);
        float ion = 0.0;
        ion += exp(-pow((elev - 0.52) * 14.0, 2.0)) * exp(-pow(sin(az * 1.5 + 0.4) * 2.2, 2.0));
        ion += exp(-pow((elev - 0.62) * 18.0, 2.0)) * exp(-pow(sin(az * 2.1 - 1.1) * 2.8, 2.0)) * 0.6;
        col += ionCyan * ion * 0.07;
        float ridgeLine = 0.22
          + 0.04 * sin(az * 3.0)
          + 0.025 * sin(az * 7.0 + 1.3)
          + 0.015 * sin(az * 13.0 - 0.7);
        float ridge = 1.0 - smoothstep(ridgeLine - 0.012, ridgeLine + 0.008, elev);
        ridge *= step(elev, 0.38);
        col = mix(col, ridgeColor, ridge * 0.92);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skydomeProc = new THREE.Mesh(skyGeo, skyMat);
  scene.add(skydomeProc);

  const skyTexGeo = new THREE.SphereGeometry(198, 48, 32);
  const skyTexMat = new THREE.MeshBasicMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    color: 0xffffff,
    transparent: false,
  });
  const skydomeTex = new THREE.Mesh(skyTexGeo, skyTexMat);
  skydomeTex.visible = false;
  scene.add(skydomeTex);

  const skyCache: Partial<Record<ThemeId, THREE.Texture>> = {};

  const applySkyTexture = (theme: ThemeId, tex: THREE.Texture) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.needsUpdate = true;
    skyTexMat.map = tex;
    skyTexMat.needsUpdate = true;
    skydomeTex.visible = true;
    skydomeProc.visible = false;
    scene.background = new THREE.Color(THEMES[theme].bg);
  };

  const loadSky = (theme: ThemeId, onOk?: () => void) => {
    const cached = skyCache[theme];
    if (cached) {
      applySkyTexture(theme, cached);
      onOk?.();
      return;
    }
    loader.load(
      THEMES[theme].sky,
      (tex) => {
        trackOwned(tex);
        skyCache[theme] = tex;
        applySkyTexture(theme, tex);
        onOk?.();
      },
      undefined,
      () => {
        skydomeTex.visible = false;
        skydomeProc.visible = true;
        skyTexMat.map = null;
        skyTexMat.needsUpdate = true;
        scene.background = new THREE.Color(THEMES[theme].bg);
      },
    );
  };

  scene.add(new THREE.AmbientLight(0x8899bb, 0.55));
  const sun = new THREE.DirectionalLight(0xffe6c8, 1.15);
  sun.position.set(40, 60, 20);
  scene.add(sun);

  // --- CatmullRom motion spine (visual ribbon = Kenney tiles) ---
  const trackCurve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(18, 0, 0),
      new THREE.Vector3(12, 0.4, 12),
      new THREE.Vector3(0, 0, 16),
      new THREE.Vector3(-12, -0.3, 10),
      new THREE.Vector3(-18, 0, 0),
      new THREE.Vector3(-10, 0.5, -12),
      new THREE.Vector3(0, 0, -16),
      new THREE.Vector3(14, -0.2, -10),
    ],
    true,
    "catmullrom",
    0.45,
  );
  const trackLength = trackCurve.getLength();

  let kenneyTrack: THREE.Group | null = null;
  buildKenneyTrack(trackCurve, gltfLoader, {
    segments: 48,
    roadWidth: TRACK_RADIUS * 2,
  })
    .then((group) => {
      if (disposed) {
        group.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.geometry?.dispose();
          const m = mesh.material;
          if (Array.isArray(m)) m.forEach((x) => x.dispose());
          else m?.dispose();
        });
        return;
      }
      kenneyTrack = group;
      scene.add(group);
      const cached = roadCache[currentTheme];
      if (cached) applyKenneyRoadTexture(group, cached);
    })
    .catch(() => {
      /* motion still uses trackCurve */
    });

  const roadCache: Partial<Record<ThemeId, THREE.Texture>> = {};

  const applyRoadTexture = (tex: THREE.Texture) => {
    if (!kenneyTrack) return;
    applyKenneyRoadTexture(kenneyTrack, tex);
  };

  const loadRoad = (theme: ThemeId) => {
    const cached = roadCache[theme];
    if (cached) {
      applyRoadTexture(cached);
      return;
    }
    loader.load(
      THEMES[theme].road,
      (tex) => {
        trackOwned(tex);
        roadCache[theme] = tex;
        applyRoadTexture(tex);
      },
      undefined,
      () => {
        if (kenneyTrack) applyKenneyRoadTexture(kenneyTrack, null);
      },
    );
  };

  // --- roadside décor (theme-aware cropped props, densified ~8–12/side) ---
  const decorGroup = new THREE.Group();
  scene.add(decorGroup);
  const decorMeshes: THREE.Mesh[] = [];
  const decorTexCache: Record<string, THREE.Texture> = {};
  let decorGen = 0;

  const clearDecor = () => {
    for (const mesh of decorMeshes) {
      decorGroup.remove(mesh);
      mesh.geometry.dispose();
      const m = mesh.material as THREE.MeshBasicMaterial;
      m.map = null;
      m.dispose();
    }
    decorMeshes.length = 0;
  };

  const placeDecorMesh = (
    tex: THREE.Texture,
    t: number,
    side: number,
    scaleY: number,
    jitter: number,
  ) => {
    const aspect = (tex.image?.width || 16) / (tex.image?.height || 9);
    const h = scaleY * (0.88 + jitter * 0.24);
    const w = h * Math.min(aspect, 1.35);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      alphaTest: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    const tt = ((t % 1) + 1) % 1;
    const pos = trackCurve.getPointAt(tt);
    const tangent = trackCurve.getTangentAt(tt).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, new THREE.Vector3(0, 1, 0));
    if (right.lengthSq() < 0.01) right.set(1, 0, 0);
    else right.normalize();
    const sideDist = DECOR_SIDE_OFFSET + jitter * 0.55;
    mesh.position.copy(pos).addScaledVector(right, side * sideDist);
    mesh.position.y += h * 0.45;
    mesh.lookAt(pos.x, mesh.position.y, pos.z);
    decorGroup.add(mesh);
    decorMeshes.push(mesh);
  };

  const rebuildDecor = (theme: ThemeId, gen: number) => {
    const cfg = DECOR_BY_THEME[theme];
    const urls = cfg.urls;
    let pending = urls.length;
    const loaded: THREE.Texture[] = [];

    const finish = () => {
      if (gen !== decorGen) return;
      clearDecor();
      if (loaded.length === 0) return;
      const n = cfg.countPerSide;
      const bbFrom = cfg.billboardFrom ?? -1;
      const propCount = bbFrom > 0 ? Math.min(bbFrom, loaded.length) : loaded.length;
      const billboardCount = bbFrom > 0 ? Math.max(0, loaded.length - bbFrom) : 0;
      for (const side of [-1, 1] as const) {
        for (let i = 0; i < n; i++) {
          const t = (i + 0.5) / n + (side < 0 ? 0.017 : 0.0);
          const jitter = ((i * 17 + (side < 0 ? 3 : 7)) % 10) / 10;
          let pick: THREE.Texture;
          let scale = cfg.scale;
          if (billboardCount > 0 && i % 3 === 2) {
            pick = loaded[bbFrom + ((i + (side < 0 ? 0 : 1)) % billboardCount)]!;
            scale = cfg.scale * 0.9;
          } else {
            pick = loaded[(i + (side < 0 ? 0 : 2)) % propCount]!;
          }
          placeDecorMesh(pick, t + jitter * 0.012, side, scale, jitter);
        }
      }
    };

    urls.forEach((url) => {
      const cached = decorTexCache[url];
      if (cached) {
        loaded.push(cached);
        pending -= 1;
        if (pending <= 0) finish();
        return;
      }
      loader.load(
        url,
        (tex) => {
          if (gen !== decorGen) return;
          tex.colorSpace = THREE.SRGBColorSpace;
          trackOwned(tex);
          decorTexCache[url] = tex;
          loaded.push(tex);
          pending -= 1;
          if (pending <= 0) finish();
        },
        undefined,
        () => {
          pending -= 1;
          if (pending <= 0) finish();
        },
      );
    });
  };

  // --- ship (sprite billboard; box fallback) ---
  const shipGroup = new THREE.Group();
  scene.add(shipGroup);

  const boxFallback = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 0.55, 1.6),
    new THREE.MeshStandardMaterial({ color: 0xe24b3a, roughness: 0.45, metalness: 0.25 }),
  );
  boxFallback.position.y = 0.35;
  shipGroup.add(boxFallback);

  const applyShipTexture = (tex: THREE.Texture) => {
    trackOwned(tex);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthTest: true,
      alphaTest: 0.08,
    });
    const sprite = new THREE.Sprite(mat);
    const aspect = (tex.image?.width || 16) / (tex.image?.height || 9);
    sprite.scale.set(2.8 * aspect * 0.55, 2.8, 1);
    sprite.position.y = 1.05;
    shipGroup.remove(boxFallback);
    boxFallback.geometry.dispose();
    (boxFallback.material as THREE.Material).dispose();
    shipGroup.add(sprite);
  };

  loader.load(
    SHIP_URL,
    applyShipTexture,
    undefined,
    () => {
      loader.load(SHIP_FALLBACK_URL, applyShipTexture, undefined, () => {
        /* keep box fallback */
      });
    },
  );

  // AI rival billboards (7) — never AI dogelon as player
  const aiRacerGroups: { group: THREE.Group; tOff: number; side: number }[] = [];
  const makeAiSprite = (tex: THREE.Texture, scale = 2.2) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthTest: true,
      alphaTest: 0.08,
    });
    const sprite = new THREE.Sprite(mat);
    const aspect = (tex.image?.width || 16) / (tex.image?.height || 9);
    sprite.scale.set(scale * aspect * 0.55, scale, 1);
    sprite.position.y = 1.05;
    return sprite;
  };
  RACER_IDS.forEach((id, i) => {
    const g = new THREE.Group();
    scene.add(g);
    aiRacerGroups.push({ group: g, tOff: (0.11 + i * 0.12) % 1, side: i % 2 === 0 ? 1 : -1 });
    loader.load(
      racerUrl(id),
      (tex) => {
        trackOwned(tex);
        g.add(makeAiSprite(tex));
      },
      undefined,
      () => {
        /* skip missing AI */
      },
    );
  });

  // --- Pass A drive state + Drive Feel v1 ---
  const keys = {
    accel: false,
    brake: false,
    left: false,
    right: false,
    boost: false,
  };
  let tParam = 0;
  let speed = 0;
  let lateral = 0;
  let boostTimer = 0;
  let boostCooldown = 0;
  let boosting = false;
  let bumpAmt = 0;
  let lastBumpAt = -99;
  let audioReady = false;
  let lastTs = performance.now();
  const up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3();
  const lookAhead = new THREE.Vector3();
  const camTarget = new THREE.Vector3();
  const camPos = new THREE.Vector3();
  const camPosSmooth = new THREE.Vector3(0, 4, -8);
  const camLookSmooth = new THREE.Vector3(0, 1, 0);
  const tmp = new THREE.Vector3();
  const _aiRight = new THREE.Vector3();
  const _aiLook = new THREE.Vector3();

  const ensureSfx = () => {
    if (audioReady) return;
    audioReady = true;
    Sfx.unlockAudio();
  };

  let themeIdx = 0;
  let currentTheme: ThemeId = "highway";

  const setTheme = (id: ThemeId) => {
    currentTheme = id;
    themeIdx = THEME_ORDER.indexOf(id);
    loadSky(id);
    loadRoad(id);
    decorGen += 1;
    rebuildDecor(id, decorGen);
    updateHud();
  };

  const hud = document.createElement("div");
  hud.setAttribute("aria-hidden", "true");
  Object.assign(hud.style, {
    position: "absolute",
    left: "0",
    right: "0",
    top: "max(0.75rem, env(safe-area-inset-top))",
    zIndex: "2",
    pointerEvents: "none",
    textAlign: "center",
    fontFamily: "ui-sans-serif, system-ui, sans-serif",
    fontSize: "11px",
    letterSpacing: "0.12em",
    textTransform: "uppercase",
    color: "rgba(255,255,255,0.88)",
    textShadow: "0 1px 4px rgba(0,0,0,0.75)",
    lineHeight: "1.55",
    padding: "0 0.75rem",
  } as CSSStyleDeclaration);

  const boostBadge = document.createElement("div");
  Object.assign(boostBadge.style, {
    position: "absolute",
    left: "50%",
    top: "42%",
    transform: "translate(-50%, -50%)",
    zIndex: "4",
    pointerEvents: "none",
    fontFamily: "ui-sans-serif, system-ui, sans-serif",
    fontSize: "28px",
    fontWeight: "800",
    letterSpacing: "0.28em",
    color: "#7ef9ff",
    textShadow: "0 0 18px rgba(77,232,255,0.85), 0 2px 8px rgba(0,0,0,0.8)",
    opacity: "0",
    transition: "opacity 0.12s ease-out",
  } as CSSStyleDeclaration);
  boostBadge.textContent = "BOOST";

  const updateHud = () => {
    const t = THEMES[currentTheme];
    const spd = Math.round(Math.abs(speed) * 3.6);
    const boostHint = boostCooldown > 0 && !boosting ? " · boost cd" : "";
    hud.innerHTML =
      `3D SPIKE — ${t.label} · ${spd} u/h${boostHint}<br/>` +
      `<span style="opacity:0.72;letter-spacing:0.08em;font-size:10px">` +
      `W/↑ accel · S/↓ brake · A/D steer · Space/Shift boost · H/O/B theme · Esc/Back exit` +
      `</span>`;
  };
  updateHud();

  const prevPos = container.style.position;
  if (!prevPos || prevPos === "static") container.style.position = "relative";
  container.appendChild(hud);
  container.appendChild(boostBadge);

  const cycleBtn = document.createElement("button");
  cycleBtn.type = "button";
  cycleBtn.textContent = "Sky: H/O/B";
  Object.assign(cycleBtn.style, {
    position: "absolute",
    right: "max(0.75rem, env(safe-area-inset-right))",
    bottom: "max(0.75rem, env(safe-area-inset-bottom))",
    zIndex: "3",
    pointerEvents: "auto",
    padding: "0.55rem 0.85rem",
    borderRadius: "0.4rem",
    border: "1px solid rgba(255,255,255,0.25)",
    background: "rgba(10,8,24,0.7)",
    color: "#fff",
    fontSize: "12px",
    fontWeight: "600",
    cursor: "pointer",
  } as CSSStyleDeclaration);
  container.appendChild(cycleBtn);

  const backBtn = document.createElement("button");
  backBtn.type = "button";
  backBtn.textContent = "Back";
  Object.assign(backBtn.style, {
    position: "absolute",
    left: "max(0.75rem, env(safe-area-inset-left))",
    bottom: "max(0.75rem, env(safe-area-inset-bottom))",
    zIndex: "3",
    pointerEvents: "auto",
    padding: "0.55rem 1rem",
    borderRadius: "0.4rem",
    border: "1px solid rgba(255,255,255,0.25)",
    background: "rgba(10,8,24,0.7)",
    color: "#fff",
    fontSize: "13px",
    fontWeight: "600",
    cursor: "pointer",
  } as CSSStyleDeclaration);
  container.appendChild(backBtn);

  const touchBar = document.createElement("div");
  Object.assign(touchBar.style, {
    position: "absolute",
    left: "50%",
    bottom: "max(3.8rem, calc(env(safe-area-inset-bottom) + 3rem))",
    transform: "translateX(-50%)",
    zIndex: "3",
    display: "none",
    gap: "0.65rem",
    pointerEvents: "auto",
    flexDirection: "row",
  } as CSSStyleDeclaration);
  container.appendChild(touchBar);

  const makePad = (label: string, onDown: () => void, onUp: () => void) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = label;
    Object.assign(btn.style, {
      minWidth: "4.6rem",
      minHeight: "3.7rem",
      padding: "0.45rem 0.7rem",
      borderRadius: "0.45rem",
      border: "1px solid rgba(255,255,255,0.28)",
      background: "rgba(10,8,24,0.72)",
      color: "#fff",
      fontSize: "16px",
      fontWeight: "700",
      cursor: "pointer",
      touchAction: "none",
      userSelect: "none",
    } as CSSStyleDeclaration);
    const down = (e: Event) => {
      e.preventDefault();
      ensureSfx();
      onDown();
    };
    const up = (e: Event) => {
      e.preventDefault();
      onUp();
    };
    btn.addEventListener("pointerdown", down);
    btn.addEventListener("pointerup", up);
    btn.addEventListener("pointerleave", up);
    btn.addEventListener("pointercancel", up);
    touchBar.appendChild(btn);
    return { btn, down, up };
  };

  const pads = [
    makePad("◀", () => { keys.left = true; }, () => { keys.left = false; }),
    makePad("▼", () => { keys.brake = true; }, () => { keys.brake = false; }),
    makePad("▲", () => { keys.accel = true; }, () => { keys.accel = false; }),
    makePad("▶", () => { keys.right = true; }, () => { keys.right = false; }),
    makePad("⚡", () => { keys.boost = true; }, () => { keys.boost = false; }),
  ];

  const syncTouchBar = () => {
    const coarse =
      typeof window.matchMedia === "function" &&
      (window.matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0);
    touchBar.style.display = coarse ? "flex" : "none";
  };
  syncTouchBar();

  let disposed = false;
  let raf = 0;

  const onResize = () => {
    if (disposed) return;
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    syncTouchBar();
  };
  window.addEventListener("resize", onResize);
  onResize();

  const exitEvent = () => {
    container.dispatchEvent(new CustomEvent("spike3d-exit"));
  };
  backBtn.addEventListener("click", exitEvent);

  const cycleTheme = () => {
    themeIdx = (themeIdx + 1) % THEME_ORDER.length;
    setTheme(THEME_ORDER[themeIdx]!);
  };
  cycleBtn.addEventListener("click", cycleTheme);

  const setKeyFromCode = (code: string, down: boolean) => {
    switch (code) {
      case "KeyW":
      case "ArrowUp":
        keys.accel = down;
        if (down) ensureSfx();
        return true;
      case "KeyS":
      case "ArrowDown":
        keys.brake = down;
        return true;
      case "KeyA":
      case "ArrowLeft":
        keys.left = down;
        return true;
      case "KeyD":
      case "ArrowRight":
        keys.right = down;
        return true;
      case "Space":
      case "ShiftLeft":
      case "ShiftRight":
        keys.boost = down;
        if (down) ensureSfx();
        return true;
      default:
        return false;
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (disposed) return;
    if (e.code === "Escape") {
      e.preventDefault();
      exitEvent();
      return;
    }
    const k = e.key.toLowerCase();
    if (k === "h") { e.preventDefault(); setTheme("highway"); return; }
    if (k === "o") { e.preventDefault(); setTheme("olympus"); return; }
    if (k === "b") { e.preventDefault(); setTheme("belt"); return; }
    if (setKeyFromCode(e.code, true)) e.preventDefault();
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (disposed) return;
    if (setKeyFromCode(e.code, false)) e.preventDefault();
  };
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);

  setTheme("highway");

  {
    const p0 = trackCurve.getPointAt(0);
    const t0 = trackCurve.getTangentAt(0).normalize();
    camPosSmooth.copy(p0).addScaledVector(t0, -CAM_BACK).add(tmp.set(0, CAM_HEIGHT, 0));
    camLookSmooth.copy(p0).addScaledVector(t0, CAM_LOOK).add(tmp.set(0, CAM_LOOK_Y, 0));
    camera.position.copy(camPosSmooth);
    camera.lookAt(camLookSmooth);
  }

  let hudAcc = 0;

  const tryStartBoost = () => {
    if (boosting || boostCooldown > 0) return;
    if (!keys.boost) return;
    if (speed < 2) return;
    boosting = true;
    boostTimer = BOOST_DURATION;
    boostBadge.style.opacity = "1";
  };

  const tick = (now: number) => {
    if (disposed) return;
    raf = requestAnimationFrame(tick);
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
    lastTs = now;

    tryStartBoost();
    if (boosting) {
      boostTimer -= dt;
      if (boostTimer <= 0) {
        boosting = false;
        boostTimer = 0;
        boostCooldown = BOOST_COOLDOWN;
        boostBadge.style.opacity = "0";
      }
    } else if (boostCooldown > 0) {
      boostCooldown = Math.max(0, boostCooldown - dt);
    }

    const boostFactor = boosting ? BOOST_MULT : 1;
    const maxFwd = MAX_SPEED * boostFactor;

    if (keys.accel) speed += ACCEL * boostFactor * dt;
    else if (keys.brake) {
      if (speed > 0.15) speed -= BRAKE * dt;
      else speed -= ACCEL * 0.55 * dt;
    } else {
      if (speed > 0) speed = Math.max(0, speed - COAST_DRAG * dt);
      else if (speed < 0) speed = Math.min(0, speed + COAST_DRAG * dt);
    }
    if (speed > maxFwd) speed = maxFwd;
    if (speed < -REVERSE_MAX) speed = -REVERSE_MAX;

    let steerInput = 0;
    if (keys.left) steerInput -= 1;
    if (keys.right) steerInput += 1;
    const steerScale = THREE.MathUtils.clamp(Math.abs(speed) / 10, 0.42, 1);
    lateral += steerInput * STEER_RATE * steerScale * dt;
    if (steerInput === 0) lateral -= lateral * LATERAL_SPRING * dt;
    if (lateral > LATERAL_MAX) lateral = THREE.MathUtils.lerp(lateral, LATERAL_MAX, 0.35);
    if (lateral < -LATERAL_MAX) lateral = THREE.MathUtils.lerp(lateral, -LATERAL_MAX, 0.35);

    const hitWall =
      Math.abs(lateral) >= LATERAL_MAX &&
      Math.sign(steerInput) === Math.sign(lateral) &&
      Math.abs(steerInput) > 0 &&
      Math.abs(speed) > 3;
    if (hitWall && now / 1000 - lastBumpAt > BUMP_COOLDOWN) {
      lastBumpAt = now / 1000;
      bumpAmt = BUMP_PUNCH;
      lateral *= BUMP_LAT_MUL;
      speed *= BUMP_SPEED_MUL;
      Sfx.sfxBump();
    }
    lateral = THREE.MathUtils.clamp(lateral, -LATERAL_MAX * 1.12, LATERAL_MAX * 1.12);
    bumpAmt = Math.max(0, bumpAmt - BUMP_DECAY * dt);

    if (trackLength > 0.001) {
      tParam = (tParam + (speed * dt) / trackLength) % 1;
      if (tParam < 0) tParam += 1;
    }

    const tSafe = ((tParam % 1) + 1) % 1;
    const pos = trackCurve.getPointAt(tSafe);
    const tangent = trackCurve.getTangentAt(tSafe).normalize();
    right.crossVectors(tangent, up);
    if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
    else right.normalize();

    shipGroup.position.copy(pos).addScaledVector(right, lateral);
    shipGroup.position.y += 0.55;
    lookAhead
      .copy(pos)
      .addScaledVector(tangent, speed >= 0 ? 1 : -1)
      .addScaledVector(right, lateral);
    shipGroup.lookAt(lookAhead);
    shipGroup.up.copy(up);
    shipGroup.rotation.z = -lateral * BANK_LAT - steerInput * BANK_STEER;

    for (const ai of aiRacerGroups) {
      const tAi = (tSafe + ai.tOff) % 1;
      const pAi = trackCurve.getPointAt(tAi);
      const tanAi = trackCurve.getTangentAt(tAi).normalize();
      _aiRight.crossVectors(tanAi, up);
      if (_aiRight.lengthSq() < 1e-6) _aiRight.set(1, 0, 0);
      else _aiRight.normalize();
      ai.group.position.copy(pAi).addScaledVector(_aiRight, ai.side * 2.35);
      ai.group.position.y += 0.55;
      _aiLook.copy(pAi).add(tanAi);
      ai.group.lookAt(_aiLook);
      ai.group.up.copy(up);
    }

    const behind = speed >= -0.5 ? -CAM_BACK : 6.2;
    const lookDist = speed >= -0.5 ? CAM_LOOK : -4;
    camPos.copy(shipGroup.position).addScaledVector(tangent, behind).add(tmp.set(0, CAM_HEIGHT, 0));
    camPos.addScaledVector(right, -Math.sign(lateral || 1) * bumpAmt * 0.85);
    camTarget
      .copy(shipGroup.position)
      .addScaledVector(tangent, lookDist)
      .add(tmp.set(0, CAM_LOOK_Y, 0));
    const followRate = boosting ? CAM_BOOST_FOLLOW : CAM_FOLLOW;
    const camLerp = 1 - Math.exp(-followRate * dt);
    camPosSmooth.lerp(camPos, camLerp);
    camLookSmooth.lerp(camTarget, camLerp);
    camera.position.copy(camPosSmooth);
    camera.lookAt(camLookSmooth);

    const nextFov = boosting ? CAM_BOOST_FOV : CAM_FOV;
    if (nextFov !== lastFov) {
      lastFov = nextFov;
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }

    skydomeTex.position.copy(camera.position);
    skydomeProc.position.copy(camera.position);

    const speed01 = THREE.MathUtils.clamp(Math.abs(speed) / (MAX_SPEED * BOOST_MULT), 0, 1);
    Sfx.setEngine(speed01, boosting, "asphalt");

    hudAcc += dt;
    if (hudAcc >= 0.12) {
      hudAcc = 0;
      updateHud();
    }

    renderer.render(scene, camera);
  };
  raf = requestAnimationFrame(tick);

  return {
    dispose: () => {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      backBtn.removeEventListener("click", exitEvent);
      cycleBtn.removeEventListener("click", cycleTheme);
      for (const p of pads) {
        p.btn.removeEventListener("pointerdown", p.down);
        p.btn.removeEventListener("pointerup", p.up);
        p.btn.removeEventListener("pointerleave", p.up);
        p.btn.removeEventListener("pointercancel", p.up);
      }
      Sfx.stopEngine();
      hud.remove();
      boostBadge.remove();
      backBtn.remove();
      cycleBtn.remove();
      touchBar.remove();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
      if (kenneyTrack) {
        kenneyTrack.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.geometry?.dispose();
          const m = mesh.material;
          if (Array.isArray(m)) m.forEach((x) => x.dispose());
          else m?.dispose();
        });
        scene.remove(kenneyTrack);
        kenneyTrack = null;
      }
      skyGeo.dispose();
      skyMat.dispose();
      skyTexGeo.dispose();
      skyTexMat.map = null;
      skyTexMat.dispose();
      clearDecor();
      decorGroup.clear();
      for (const ai of aiRacerGroups) {
        ai.group.traverse((obj) => {
          const spr = obj as THREE.Sprite;
          if (spr.isSprite) {
            const m = spr.material;
            m.map = null;
            m.dispose();
          }
        });
        scene.remove(ai.group);
      }
      aiRacerGroups.length = 0;
      shipGroup.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.geometry?.dispose();
          const m = mesh.material;
          if (Array.isArray(m)) m.forEach((x) => x.dispose());
          else if (m) m.dispose();
        }
        const spr = obj as THREE.Sprite;
        if (spr.isSprite) {
          const m = spr.material;
          m.map = null;
          m.dispose();
        }
      });
      for (const tex of ownedTextures) tex.dispose();
      ownedTextures.length = 0;
      renderer.dispose();
      if (!prevPos) container.style.position = "";
    },
  };
}
