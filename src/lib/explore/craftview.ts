/** Fly right up to a spacecraft, circle it, and look at its parts. */
import * as THREE from "three";
import { momentOf } from "../history";
import { CRAFTS, type Spacecraft } from "./crafts";
import { deskKey } from "./explorer";
import { model } from "./hangar";
import { eqDir, loadStars, starColour } from "./sky";
import { telly } from "./telly";
const el = <K extends keyof HTMLElementTagNameMap>(t: K, c = "", s = "") => { const e = document.createElement(t); if (c) e.className = c; if (s) e.textContent = s; return e; };
const NOISE = `float h(vec3 q){ return fract(sin(dot(q, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float ns(vec3 q){ vec3 i = floor(q), f = fract(q); f = f*f*(3.-2.*f); return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
  float fb(vec3 q){ float a = 0., k = .5; for (int i = 0; i < 6; i++) { a += k * ns(q); q = q * 2.07 + 3.1; k *= .5; } return a; }`;
const LOOK: Record<string, { air: number; glow: number; cloud: boolean; tint: number }> = { earth: { air: 0x6fa8ff, glow: 1, cloud: true, tint: 0x77899c }, mars: { air: 0xd9a27a, glow: 0.45, cloud: false, tint: 0xa8623a }, moon: { air: 0, glow: 0, cloud: false, tint: 0x6a6864 }, jupiter: { air: 0xd8c0a0, glow: 0.5, cloud: false, tint: 0xa8906e } };

export function openCraft(o: { host: HTMLElement; base: string; id: string; onClose: () => void; onWorld: (id: string, spot?: string) => void; onPick: (id: string) => void }) {
  const root = el("div", "xp desk-app crafts"), board = el("div", "xp-board"), canvas = el("canvas"), marks = el("div", "xp-marks"), desk = el("div", "desk xp-desk"), wait = el("div", "xp-wait on"), bar = el("div", "xp-bar");
  bar.append(el("i")); wait.append(el("b", "", "Flying out"), bar); root.dataset.mode = "look"; root.append(board, desk); board.append(canvas, marks); o.host.append(root);
  const phone = matchMedia("(pointer: coarse)").matches || innerWidth < 760, R = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" }), px = Math.min(devicePixelRatio || 1, phone ? 1.6 : 2);
  R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.05; R.autoClear = false;
  const scene = new THREE.Scene(), far = new THREE.Scene(), cam = new THREE.PerspectiveCamera(38, 1, 0.05, 4000), eye = new THREE.PerspectiveCamera(38, 1, 0.002, 400), key = new THREE.DirectionalLight(0xfff3e2, 4.8), fill = new THREE.HemisphereLight(0xb4bccb, 0x3a4a6a, 0.35);
  scene.add(key, key.target, fill);
  const V = new THREE.Vector3(), aim = { yaw: 0.6, pitch: 0.3, d: 30 }, to = { yaw: 0.6, pitch: 0.3, d: 30 }, at = new THREE.Vector3(), atTo = new THREE.Vector3(), sun = new THREE.Vector3(0, 0, 1);
  let c: Spacecraft = CRAFTS.find((q) => q.id === o.id) ?? CRAFTS[0]!, body: THREE.Group | null = null, reach = 20, dead = false, names = true, round = true, idle = 0, turn = 0, tv: HTMLElement | null = null, env: THREE.Texture | null = null;

  /* the sky */
  const turnEq = (v: [number, number, number]) => { const ob = 0.40909, y = v[1] * Math.cos(ob) + v[2] * Math.sin(ob), z = -v[1] * Math.sin(ob) + v[2] * Math.cos(ob); return new THREE.Vector3(v[0], z, -y); };
  new THREE.TextureLoader().load(o.base + "sky.webp", (t) => { t.colorSpace = THREE.SRGBColorSpace; const y = turnEq(eqDir(192.8595, 27.1284)), x = turnEq(eqDir(266.405, -28.9362)), m = new THREE.Mesh(new THREE.SphereGeometry(300, 48, 32), new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, depthWrite: false, depthTest: false, toneMapped: false })); (m.material.color as THREE.Color).setScalar(1.1); m.matrixAutoUpdate = false; m.matrix.makeBasis(x, y, new THREE.Vector3().crossVectors(x, y)); m.renderOrder = -10; far.add(m); });
  void loadStars(o.base).then((d) => {
    const p = new Float32Array(d.n * 3), q = new Float32Array(d.n * 4); for (let i = 0; i < d.n; i++) { const v = turnEq(eqDir(d.f[i * 6]!, d.f[i * 6 + 1]!)).multiplyScalar(290); p.set([v.x, v.y, v.z], i * 3); q.set([...starColour(d.f[i * 6 + 4]!), d.f[i * 6 + 3]!], i * 4); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("c", new THREE.BufferAttribute(q, 4));
    const s = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: { px: { value: px } }, vertexShader: "attribute vec4 c; uniform float px; varying vec4 v; void main(){ float b = pow(10., -.4 * (c.w - 2.4)); v = vec4(c.rgb, min(1.3, .22 + b)); gl_PointSize = px * clamp(1.5 + pow(b, .55) * 2.2, 1.5, 12.); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }", fragmentShader: "varying vec4 v; void main(){ float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(v.rgb * v.a * exp(-d * d * 4.) * smoothstep(1., .8, d), 1.); }" })); s.frustumCulled = false; s.renderOrder = -9; far.add(s);
  }).catch(() => {});

  /* the world below and the Sun */
  const place = new THREE.Group(); far.add(place);
  const sunUp = (big: number) => { const s = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { k: { value: big } }, vertexShader: "varying vec2 p; void main(){ p = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }", fragmentShader: "uniform float k; varying vec2 p; void main(){ float d = length(p), e = smoothstep(1., .5, d); vec3 c = vec3(1., .96, .88) * smoothstep(k * 1.05, k * .95, d) * 6. + vec3(1., .82, .6) * (exp(-(d - k) * 9.) * .5 + exp(-(d - k) * 30.)) * step(k, d) * e; gl_FragColor = vec4(c, 1.); }" })); s.scale.setScalar(big > 0.1 ? 150 : 110); s.position.copy(sun).multiplyScalar(200); s.lookAt(0, 0, 0); s.renderOrder = -5; place.add(s); };
  let ground: { m: THREE.ShaderMaterial; rate: number } | null = null;
  /** Low down, the world is straight below. From further off it hangs behind the spacecraft, where you can see it. */
  const behind = (D: number) => {
    if (D < 1.15) return new THREE.Vector3(0, -D, 0);
    const [y, p] = c.view ?? [0.6, 0.3], r = Math.asin(1 / D), f = new THREE.Vector3(-Math.sin(y) * Math.cos(p), -Math.sin(p), -Math.cos(y) * Math.cos(p)), side = new THREE.Vector3(Math.cos(y), 0, -Math.sin(y));
    return (r > 0.35 ? f.applyAxisAngle(side, -(r + 0.06)) : f.applyAxisAngle(new THREE.Vector3(0, 1, 0), -(r * 0.7 + 0.11)).applyAxisAngle(side, 0.07)).multiplyScalar(D);
  };
  const scenery = () => {
    place.traverse((q) => { const m = q as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); const k = m.material as THREE.ShaderMaterial; for (const u of Object.values(k.uniforms ?? {})) (u.value as THREE.Texture | undefined)?.isTexture && (u.value as THREE.Texture).dispose(); k.dispose(); } }); place.clear(); ground = null;
    sun.set(...c.sun).normalize(); key.position.copy(sun).multiplyScalar(200); sunUp(c.id === "parker" ? 0.27 : 0.035);
    const L = c.over ? LOOK[c.over.world]! : null;
    if (c.over && L) {
      const T = (n: string, srgb = true) => { const t = new THREE.TextureLoader().load(`${o.base}${n}.webp`); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8; return t; };
      const D = 1 + c.over.high, pos = behind(D), high = c.over.high, E = c.over.world === "earth";
      const m = new THREE.ShaderMaterial({ uniforms: { map: { value: T(c.over.world) }, night: { value: E ? T("earth-night") : null }, cloud: { value: E ? T("earth-clouds", false) : null }, sun: { value: sun }, air: { value: new THREE.Color(L.air) }, glow: { value: L.glow }, earth: { value: E ? 1 : 0 }, spin: { value: 0 }, near: { value: high < 1 ? 1 : 0 } }, vertexShader: "uniform float spin; varying vec3 q, n, w; void main(){ float a = cos(spin), b = sin(spin); q = vec3(position.x, position.y * a + position.z * b, position.z * a - position.y * b); n = normalize(mat3(modelMatrix) * normal); vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }", fragmentShader: NOISE + `
        uniform sampler2D map, night, cloud; uniform vec3 sun, air; uniform float glow, earth, near; varying vec3 q, n, w;
        vec2 ll(vec3 d){ return vec2(atan(d.x, d.z) / 6.2831853 + .5, asin(clamp(d.y, -1., 1.)) / 3.14159265 + .5); }
        vec3 tex(sampler2D t, vec3 d){ vec2 u = ll(d); vec2 v = vec2(fract(u.x + .5) - .5, u.y); vec2 a = dFdx(u), b = dFdy(u), c2 = dFdx(v), e = dFdy(v); if (abs(a.x) + abs(b.x) > abs(c2.x) + abs(e.x)) { a = c2; b = e; } return textureGrad(t, u, a, b).rgb; }
        void main(){ vec3 N = normalize(n), E = normalize(cameraPosition - w), p = normalize(q); float mu = dot(N, sun), day = smoothstep(-.06, .22, mu), rim = 1. - max(dot(N, E), 0.);
          // The pictures are a few kilometres to a dot, so finer wrinkles are made up to keep the ground from looking smeared.
          vec3 j = near > .5 ? (vec3(ns(p * 420.), ns(p * 420. + 7.), ns(p * 420. + 13.)) - .5) * .0026 : vec3(0.); vec3 c = tex(map, normalize(p + j)); float g = near > .5 ? fb(p * 260.) : .5; c *= .82 + .36 * g;
          float water = earth * smoothstep(.02, .10, c.b - c.r);
          if (earth > .5) { c = mix(c, vec3(dot(c, vec3(.33))), .08); vec3 H = normalize(sun + E); c += vec3(1., .86, .66) * pow(max(dot(N, H), 0.), 120.) * .55 * water * day; }
          vec3 o = c * (max(mu, 0.) * 1.5 + .015) ;
          if (earth > .5) { float k = tex(cloud, normalize(p + j * 1.6)).r, f = near > .5 ? fb(p * 150. + fb(p * 60.) * 2.) : .5, a = smoothstep(.16, .78, k * (.55 + .9 * f) + (near > .5 ? (f - .5) * .55 * smoothstep(.06, .3, k) : 0.)); o = mix(o, vec3(1.) * (max(mu + .05, 0.) * 1.32 + .012), a * .95); o += tex(night, p) * vec3(1., .78, .5) * (1. - smoothstep(-.14, .04, mu)) * (1. - a * .8) * 1.6; }
          float v = pow(rim, 3.2); o = mix(o, air * (max(mu + .12, 0.) * 1.25), clamp(glow * (v * .92 + .07), 0., 1.) * day); gl_FragColor = vec4(o, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` });
      const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 256, 160), m); ball.position.copy(pos); ball.rotation.set(0.5, 0, E ? 0.35 : 0.1); ball.renderOrder = 0; place.add(ball);
      ground = { m, rate: high < 1 ? Math.PI * 2 / 5560 : Math.PI * 2 / 40000 };
      if (L.glow) { const a = new THREE.Mesh(new THREE.SphereGeometry(1.022, 160, 100), new THREE.ShaderMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { sun: { value: sun }, air: { value: new THREE.Color(L.air) }, mid: { value: pos }, glow: { value: L.glow } }, vertexShader: "varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }", fragmentShader: "uniform vec3 sun, air, mid; uniform float glow; varying vec3 w; void main(){ vec3 d = normalize(w - cameraPosition), o = cameraPosition - mid; float b = length(o - d * dot(o, d)), h = (b - 1.) / .022; vec3 n = normalize(o - d * dot(o, d)); float day = smoothstep(-.22, .2, dot(n, sun)); vec3 c = mix(air * 1.3 + .1, air * vec3(.35, .5, 1.), smoothstep(0., .6, h)); gl_FragColor = vec4(c * exp(-max(h, 0.) * 5.) * smoothstep(1., .7, h) * day * glow * 1.3, 1.); }" })); a.position.copy(pos); a.renderOrder = 1; place.add(a); }
    }
    // What the metal and foil reflect: black sky, a hot white Sun, and the lit world underneath.
    const P = new THREE.PMREMGenerator(R), room = new THREE.Scene(), tint = new THREE.Color(L?.tint ?? 0x141a28), big = c.over ? (c.over.high < 1 ? 1 : 0.16) : 0;
    room.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { sun: { value: sun }, tint: { value: tint }, big: { value: big } }, vertexShader: "varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }", fragmentShader: "uniform vec3 sun, tint; uniform float big; varying vec3 d; void main(){ vec3 v = normalize(d); vec3 c = vec3(.05, .06, .085) + vec3(.05, .06, .08) * max(v.y, 0.); c = mix(c, tint * .85 + .03, smoothstep(.05, -.35, v.y) * big); c += vec3(1., .95, .86) * (pow(max(dot(v, sun), 0.), 900.) * 60. + pow(max(dot(v, sun), 0.), 14.) * .5); gl_FragColor = vec4(c, 1.); }" })));
    env?.dispose(); env = P.fromScene(room, 0.01).texture; scene.environment = env; scene.environmentIntensity = 1.5; P.dispose(); fill.groundColor.copy(tint); fill.intensity = c.over && big === 1 ? 0.45 : c.id === "webb" ? 0.9 : 0.4;
  };

  /* the desk */
  const back = el("button", "xp-back", "Mission Control"), card = el("section", "xp-card"), panel = el("section", "xp-sheet"), note = el("p", "xp-note"); back.type = "button"; back.addEventListener("click", o.onClose); panel.hidden = true; note.setAttribute("role", "status"); board.append(back, card, panel, note, wait);
  const say = (t: string, ms = 5000) => { note.textContent = t; note.classList.add("on"); setTimeout(() => note.classList.remove("on"), ms); };
  const read = (n: string) => { const b = el("div", "read"), v = el("output"); b.append(el("span", "", n), v); return { b, v }; };
  const rd = { size: read("Size"), where: read("Where"), speed: read("Speed") }, mk = el("div", "mod mod-keys"), mr = el("div", "mod mod-read");
  const all = deskKey("Spacecraft", "red", () => sheet()), nameK = deskKey("Names", "white", () => { names = !names; paint(); }), roundK = deskKey("Circle", "blue", () => { round = !round; idle = 9; paint(); }), next = deskKey("Next", "amber", () => o.onPick(CRAFTS[(CRAFTS.indexOf(c) + 1) % CRAFTS.length]!.id));
  mk.append(all, next, nameK, roundK); mr.append(rd.size.b, rd.where.b, rd.speed.b); desk.append(mk, mr);
  const paint = () => { for (const [k, v] of [[nameK, names], [roundK, round]] as const) { k.classList.toggle("lit", v); k.setAttribute("aria-pressed", String(v)); } };
  const sheet = () => {
    if (!panel.hidden) { panel.hidden = true; card.hidden = false; return; }
    panel.hidden = false; card.hidden = true; panel.className = "xp-sheet worlds"; panel.replaceChildren(); const x = el("button", "xp-x", "Close"); x.type = "button"; x.addEventListener("click", sheet); panel.append(x, el("h2", "", "Which spacecraft?")); const wrap = el("div", "xp-worlds");
    for (const g of [...new Set(CRAFTS.map((q) => q.group))]) { const s = el("section"), r = el("div"); s.append(el("h3", "", g), r); for (const q of CRAFTS.filter((v) => v.group === g)) { const b = el("button"), i = el("i"); b.type = "button"; i.style.backgroundImage = `url(${o.base}craft/thumb/${q.file ?? q.id}.webp)`; b.append(i, el("span", "", (q.also?.[0] ?? q.name).replace(" Space Telescope", "").replace(" spacecraft", ""))); if (q.id === c.id) b.setAttribute("aria-current", "true"); b.addEventListener("click", () => { panel.hidden = true; card.hidden = false; o.onPick(q.id); }); r.append(b); } wrap.append(s); }
    panel.append(wrap);
  };
  const shut = () => { tv?.remove(); tv = null; };
  const show = (part = -1) => {
    const x = el("button", "xp-x", part < 0 ? "Close" : "Back"), acts = el("div", "xp-acts"), p = c.parts[part]; x.type = "button"; card.replaceChildren(x); card.hidden = false;
    if (p) { x.addEventListener("click", () => { show(); home(); }); card.append(el("h2", "", p[0]), el("p", "", p[2])); if (c.parts.length > 1) acts.append(deskKey("Next part", "blue", () => look((part + 1) % c.parts.length))); }
    else {
      x.addEventListener("click", () => { card.hidden = true; }); card.append(el("h2", "", c.name), el("p", "facts", `${c.who}. Launched: ${c.launched}.`), el("p", "", c.line));
      const m = c.moment && momentOf(c.moment); if (m) acts.append(deskKey("Watch", "red", () => { shut(); tv = telly(m, shut); board.append(tv); })); if (c.parts.length) acts.append(deskKey("Show parts", "blue", () => look(0))); if (c.from) acts.append(deskKey("Launch site", "amber", () => o.onWorld(...c.from!)));
    }
    if (acts.childElementCount) card.append(acts);
    if (!p) { const f = el("p", "facts src"), a = el("a", "", c.link[0]); a.href = c.link[1]; a.target = "_blank"; a.rel = "noopener noreferrer"; f.append(a, document.createTextNode(c.nasa ? " 3D model by NASA." : " Model built from published sizes.")); card.append(f); }
  };
  const fit = () => Math.max(1, 0.95 / Math.max(0.3, cam.aspect));
  const home = () => { const v = c.view ?? [0.6, 0.3, 1]; to.yaw = v[0]; to.pitch = v[1]; to.d = reach * 2 * v[2] * 1.55 * fit(); atTo.copy(mid); idle = 0; };
  const mid = new THREE.Vector3();
  const look = (i: number) => { const p = c.parts[i]; if (!p) return; atTo.set(...p[1]); const d = V.copy(atTo).sub(mid), flat = Math.hypot(d.x, d.z); if (flat > reach * 0.06) { const y = Math.atan2(d.x, d.z); to.yaw = aim.yaw + THREE.MathUtils.euclideanModulo(y + 0.35 - aim.yaw + Math.PI, Math.PI * 2) - Math.PI; } const lean = THREE.MathUtils.clamp(d.y / reach * 1.3, -0.6, 0.7); to.pitch = Math.abs(lean) < 0.14 ? 0.16 : lean; to.d = Math.max(reach * 0.5, 2.4) * fit(); idle = -4; show(i); };

  /* hands */
  const ptr = new Map<number, { x: number; y: number }>(); let pin = 0;
  canvas.addEventListener("pointerdown", (e) => { canvas.setPointerCapture(e.pointerId); ptr.set(e.pointerId, { x: e.clientX, y: e.clientY }); pin = 0; idle = -3; });
  canvas.addEventListener("pointermove", (e) => { const p = ptr.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; idle = -3; if (ptr.size > 1) { const [a, b] = [...ptr.values()], d = Math.hypot(a!.x - b!.x, a!.y - b!.y); if (pin) zoom(pin / d); pin = d; return; } const k = 4.2 / canvas.clientHeight; to.yaw -= dx * k; to.pitch = THREE.MathUtils.clamp(to.pitch + dy * k, -1.45, 1.45); });
  for (const t of ["pointerup", "pointercancel"] as const) canvas.addEventListener(t, (e) => { ptr.delete(e.pointerId); pin = 0; });
  const zoom = (k: number) => { to.d = THREE.MathUtils.clamp(to.d * k, reach * 0.16, reach * 9); idle = -3; };
  canvas.addEventListener("wheel", (e) => { e.preventDefault(); zoom(Math.exp(THREE.MathUtils.clamp(e.deltaY, -120, 120) * 0.0016)); }, { passive: false });
  const held = new Set<string>(), onKey = (e: KeyboardEvent) => { if (e.type === "keydown") { if (e.key === "Escape") { if (tv) shut(); else if (!panel.hidden) sheet(); else o.onClose(); return; } held.add(e.code); } else held.delete(e.code); if (/Arrow|Key[WASD]/.test(e.code)) { e.stopPropagation(); } };
  addEventListener("keydown", onKey, true); addEventListener("keyup", onKey, true);

  /* names on the parts */
  const tags: HTMLElement[] = [];
  const label = () => { const taken: [number, number, number][] = []; const W = canvas.clientWidth, H = canvas.clientHeight; c.parts.forEach((p, i) => { let e = tags[i]; if (!e) { const b = el("button", "mk part"); b.type = "button"; b.append(el("i"), el("span", "", p[0])); b.addEventListener("click", () => look(i)); marks.append(b); e = tags[i] = b; } V.set(...p[1]); const behind = V.clone().sub(mid).dot(cam.position.clone().sub(mid)) < -reach * reach * 0.12; V.project(cam); const on = names && panel.hidden && V.z < 1 && Math.abs(V.x) < 0.97 && Math.abs(V.y) < 0.94 && ((x, y, w) => { if (taken.some((q) => Math.abs(q[1] - y) < 20 && x < q[0] + q[2] && q[0] < x + w)) return false; taken.push([x, y, w]); return true; })(((V.x + 1) / 2) * W, ((1 - V.y) / 2) * H, p[0].length * 8 + 22); e.style.display = on ? "" : "none"; if (on) { e.style.transform = `translate(${((V.x + 1) / 2) * W}px,${((1 - V.y) / 2) * H}px)`; e.style.opacity = behind ? "0.45" : "1"; } }); };

  const settle = (g: THREE.Group) => { if (body) { scene.remove(body); body.traverse((q) => { const m = q as THREE.Mesh; if (m.isMesh && m.userData.own) m.geometry.dispose(); }); } body = g; scene.add(g); };
  const size = () => { const w = board.clientWidth, h = board.clientHeight; R.setPixelRatio(px); R.setSize(w, h, false); for (const q of [cam, eye]) { q.aspect = w / Math.max(1, h); q.fov = w < h ? 46 : 36; /* the card sits on the left, so the spacecraft sits a little to the right */ if (w > 900) q.setViewOffset(w, h, -w * 0.11, 0, w, h); else q.setViewOffset(w, h, 0, h * (w < h ? 0.12 : 0), w, h); } }, ro = new ResizeObserver(size); ro.observe(board); size();
  const load = async () => {
    const f = c.file ?? c.id; rd.size.v.textContent = c.size; rd.where.v.textContent = c.where; rd.speed.v.textContent = c.speed; paint(); show(); if (phone) card.hidden = innerHeight < 560; scenery();
    try {
      const a = await model(o.base, f, false); if (dead) return; settle(a); const b = new THREE.Box3().setFromObject(a); b.getCenter(mid); reach = b.getSize(V).length() / 2; home(); Object.assign(aim, to, { d: to.d * 2.4, yaw: to.yaw - 0.9 }); at.copy(mid); cam.near = reach / 600; cam.far = reach * 60; cam.updateProjectionMatrix(); wait.classList.remove("on"); say(phone ? "Drag to look round it. Pinch to get closer." : "Drag to look round it. Scroll to get closer.");
      const g = await model(o.base, f, true); if (dead) return; settle(g);
    } catch { if (!dead && !body) { wait.querySelector("b")!.textContent = "This spacecraft did not load. Check your connection and try again."; bar.remove(); } }
  };
  let raf = 0, last = performance.now();
  const frame = (dt: number) => {
    const k = (a: string, b: string) => (held.has(a) || held.has(b) ? 1 : 0), kx = k("ArrowRight", "KeyD") - k("ArrowLeft", "KeyA"), ky = k("ArrowUp", "KeyW") - k("ArrowDown", "KeyS"); if (kx || ky) { to.yaw += kx * dt * 1.2; zoom(1 - ky * dt * 0.9); }
    idle += dt; if (round && idle > 0) to.yaw += dt * 0.055 * Math.min(1, idle / 2);
    const s = 1 - Math.exp(-dt * 3.4); aim.yaw += (to.yaw - aim.yaw) * s; aim.pitch += (to.pitch - aim.pitch) * s; aim.d += (to.d - aim.d) * s; at.lerp(atTo, s);
    const q = Math.cos(aim.pitch); cam.position.set(at.x + aim.d * Math.sin(aim.yaw) * q, at.y + aim.d * Math.sin(aim.pitch), at.z + aim.d * Math.cos(aim.yaw) * q); cam.lookAt(at); cam.updateMatrixWorld();
    eye.position.copy(cam.position).sub(mid).multiplyScalar(1e-6); eye.quaternion.copy(cam.quaternion); if (ground) ground.m.uniforms.spin!.value = turn += dt * ground.rate;
    R.clear(); R.render(far, eye); R.clearDepth(); R.render(scene, cam); label();
  };
  const loop = (n: number) => { raf = requestAnimationFrame(loop); const dt = Math.min(0.06, (n - last) / 1000); last = n; if (!document.hidden) frame(dt); }; raf = requestAnimationFrame(loop); void load();
  if (import.meta.env.DEV || import.meta.env.VITE_DBG) (window as unknown as { __cv?: object }).__cv = { aim, to, at, atTo, look, get reach() { return reach; }, get ready() { return !!body && !wait.classList.contains("on"); }, settle: () => { Object.assign(aim, to); at.copy(atTo); } };
  return { close: () => { dead = true; cancelAnimationFrame(raf); ro.disconnect(); removeEventListener("keydown", onKey, true); removeEventListener("keyup", onKey, true); env?.dispose(); R.dispose(); R.forceContextLoss(); root.remove(); } };
}
