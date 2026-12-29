import * as THREE from "three";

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

const DECOR_URLS = [
  "/spike/07_decor_highway_lamps.png",
  "/spike/08_decor_olympus_spires.png",
  "/spike/09_decor_belt_pylons.png",
  "/spike/10_decor_billboard_blank.png",
] as const;

const SHIP_URL = "/spike/11_ship_dogelon_racer.png";

/**
 * Preview-only Three.js chase-cam spike. Does not touch Mode-7 / createRally.
 * Art pack: equirect skydome 01–03, road ribbon 04–06, roadside décor 07–10,
 * ship billboard 11. H / O / B cycles theme (sky + road).
 */
export function startSpike3d(container: HTMLElement): Spike3dHandle {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(HIGHWAY.bg);

  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 500);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(container.clientWidth || 1, container.clientHeight || 1);
  renderer.domElement.style.display = "block";
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";
  container.appendChild(renderer.domElement);

  const loader = new THREE.TextureLoader();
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

  // Textured skydome (BackSide sphere UV map) — preferred when load succeeds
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
    if (skyTexMat.map && skyTexMat.map !== tex) {
      /* keep cached; don't dispose shared theme textures here */
    }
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

  // --- lights ---
  scene.add(new THREE.AmbientLight(0x8899bb, 0.55));
  const sun = new THREE.DirectionalLight(0xffe6c8, 1.15);
  sun.position.set(40, 60, 20);
  scene.add(sun);

  // --- ribbon / loop track ---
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
  const trackGeo = new THREE.TubeGeometry(trackCurve, 160, 1.35, 10, true);
  const trackMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.18,
  });
  const track = new THREE.Mesh(trackGeo, trackMat);
  scene.add(track);

  const stripeGeo = new THREE.TubeGeometry(trackCurve, 160, 0.18, 6, true);
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xe8c547,
    roughness: 0.55,
    metalness: 0.1,
    emissive: 0x3a2a00,
    emissiveIntensity: 0.35,
  });
  const stripe = new THREE.Mesh(stripeGeo, stripeMat);
  stripe.position.y = 0.08;
  scene.add(stripe);

  const roadCache: Partial<Record<ThemeId, THREE.Texture>> = {};

  const applyRoadTexture = (tex: THREE.Texture) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(8, 1);
    tex.needsUpdate = true;
    trackMat.map = tex;
    trackMat.color.set(0xffffff);
    trackMat.needsUpdate = true;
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
        trackMat.map = null;
        trackMat.color.set(0x3a3f4a);
        trackMat.needsUpdate = true;
      },
    );
  };

  // --- roadside décor billboards ---
  const decorGroup = new THREE.Group();
  scene.add(decorGroup);
  const decorMeshes: THREE.Mesh[] = [];

  const placeDecor = (tex: THREE.Texture, t: number, side: number, scaleY: number) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    const aspect = (tex.image?.width || 16) / (tex.image?.height || 9);
    const h = scaleY;
    const w = h * aspect;
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      alphaTest: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    const pos = trackCurve.getPointAt(t % 1);
    const tangent = trackCurve.getTangentAt(t % 1).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, new THREE.Vector3(0, 1, 0)).normalize();
    if (right.lengthSq() < 0.01) right.set(1, 0, 0);
    mesh.position.copy(pos).addScaledVector(right, side * 4.2);
    mesh.position.y += h * 0.45;
    mesh.lookAt(pos.x, mesh.position.y, pos.z);
    decorGroup.add(mesh);
    decorMeshes.push(mesh);
  };

  DECOR_URLS.forEach((url, i) => {
    loader.load(
      url,
      (tex) => {
        trackOwned(tex);
        // two placements per décor texture around the loop
        const t0 = (i * 0.22 + 0.05) % 1;
        const t1 = (i * 0.22 + 0.55) % 1;
        const scale = url.includes("billboard") ? 3.2 : 4.0;
        placeDecor(tex, t0, i % 2 === 0 ? 1 : -1, scale);
        placeDecor(tex, t1, i % 2 === 0 ? -1 : 1, scale * 0.9);
      },
      undefined,
      () => {
        /* skip décor on fail */
      },
    );
  });

  // --- ship (sprite billboard; box fallback) ---
  const shipGroup = new THREE.Group();
  scene.add(shipGroup);

  const boxFallback = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 0.55, 1.6),
    new THREE.MeshStandardMaterial({ color: 0xe24b3a, roughness: 0.45, metalness: 0.25 }),
  );
  boxFallback.position.y = 0.35;
  shipGroup.add(boxFallback);

  loader.load(
    SHIP_URL,
    (tex) => {
      trackOwned(tex);
      tex.colorSpace = THREE.SRGBColorSpace;
      // Full turnaround sheet as billboard for now (side crop optional later)
      const mat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        depthTest: true,
        alphaTest: 0.05,
      });
      const sprite = new THREE.Sprite(mat);
      const aspect = (tex.image?.width || 16) / (tex.image?.height || 9);
      sprite.scale.set(2.8 * aspect * 0.55, 2.8, 1);
      sprite.position.y = 1.05;
      shipGroup.remove(boxFallback);
      boxFallback.geometry.dispose();
      (boxFallback.material as THREE.Material).dispose();
      shipGroup.add(sprite);
    },
    undefined,
    () => {
      /* keep box fallback */
    },
  );

  // --- theme cycle ---
  let themeIdx = 0;
  let currentTheme: ThemeId = "highway";

  const setTheme = (id: ThemeId) => {
    currentTheme = id;
    themeIdx = THEME_ORDER.indexOf(id);
    loadSky(id);
    loadRoad(id);
    updateHud();
  };

  // HUD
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
    letterSpacing: "0.14em",
    textTransform: "uppercase",
    color: "rgba(255,255,255,0.85)",
    textShadow: "0 1px 4px rgba(0,0,0,0.7)",
  } as CSSStyleDeclaration);

  const updateHud = () => {
    const t = THEMES[currentTheme];
    hud.innerHTML = `3D SPIKE — ${t.label} · H/O/B sky · Esc exit`;
  };
  updateHud();

  const prevPos = container.style.position;
  if (!prevPos || prevPos === "static") container.style.position = "relative";
  container.appendChild(hud);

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

  let disposed = false;
  let raf = 0;
  let tParam = 0;
  const lookAhead = new THREE.Vector3();
  const camTarget = new THREE.Vector3();
  const camPos = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);

  const onResize = () => {
    if (disposed) return;
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  };
  window.addEventListener("resize", onResize);
  onResize();

  const exitEvent = () => {
    container.dispatchEvent(new CustomEvent("spike3d-exit"));
  };
  backBtn.addEventListener("click", exitEvent);

  const cycleTheme = () => {
    themeIdx = (themeIdx + 1) % THEME_ORDER.length;
    setTheme(THEME_ORDER[themeIdx]);
  };
  cycleBtn.addEventListener("click", cycleTheme);

  const onKey = (e: KeyboardEvent) => {
    if (disposed) return;
    const k = e.key.toLowerCase();
    if (k === "h") {
      e.preventDefault();
      setTheme("highway");
    } else if (k === "o") {
      e.preventDefault();
      setTheme("olympus");
    } else if (k === "b") {
      e.preventDefault();
      setTheme("belt");
    }
  };
  window.addEventListener("keydown", onKey);

  // default theme loads
  setTheme("highway");

  const tick = () => {
    if (disposed) return;
    raf = requestAnimationFrame(tick);
    tParam = (tParam + 0.00055) % 1;

    const pos = trackCurve.getPointAt(tParam);
    const tangent = trackCurve.getTangentAt(tParam).normalize();
    shipGroup.position.copy(pos);
    shipGroup.position.y += 0.55;
    lookAhead.copy(pos).add(tangent);
    shipGroup.lookAt(lookAhead);
    shipGroup.up.copy(up);

    camPos.copy(pos).addScaledVector(tangent, -7.5).add(new THREE.Vector3(0, 3.2, 0));
    camTarget.copy(pos).addScaledVector(tangent, 4).add(new THREE.Vector3(0, 1.2, 0));
    camera.position.lerp(camPos, 0.12);
    camera.lookAt(camTarget);

    // keep textured skydome centered on camera
    skydomeTex.position.copy(camera.position);
    skydomeProc.position.copy(camera.position);

    renderer.render(scene, camera);
  };
  tick();

  return {
    dispose: () => {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKey);
      backBtn.removeEventListener("click", exitEvent);
      cycleBtn.removeEventListener("click", cycleTheme);
      hud.remove();
      backBtn.remove();
      cycleBtn.remove();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
      trackGeo.dispose();
      trackMat.map = null;
      trackMat.dispose();
      stripeGeo.dispose();
      stripeMat.dispose();
      skyGeo.dispose();
      skyMat.dispose();
      skyTexGeo.dispose();
      skyTexMat.map = null;
      skyTexMat.dispose();
      for (const mesh of decorMeshes) {
        mesh.geometry.dispose();
        const m = mesh.material as THREE.MeshBasicMaterial;
        m.map = null;
        m.dispose();
      }
      decorGroup.clear();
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
