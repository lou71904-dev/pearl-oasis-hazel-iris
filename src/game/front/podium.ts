/** The prize-giving after a cup: the top three on their steps, a trophy, confetti and fireworks. */
import { startLevel } from "../quality";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import * as Sfx from "../audio";
import { addRider, clearRiders, stepRiders } from "../spikeRiders";
import { glbShipUrl, riderGlbUrl } from "../spikeShips";
import { RACERS } from "./roster";

export type PodiumRow = { id: string; name: string; points: number; me: boolean };
const CSS = `
.pod{position:absolute;inset:0;z-index:60;background:#150a1e;color:#fff6e9;overflow:hidden;font-family:L3cRU,Kanit,system-ui,sans-serif;user-select:none;-webkit-user-select:none}
.pod canvas{position:absolute;inset:0;width:100%;height:100%;opacity:0;transition:opacity .7s}
.pod.is-lit canvas{opacity:1}
.pod h2{position:absolute;left:0;right:0;top:max(3vmin,env(safe-area-inset-top));margin:0;text-align:center;font:400 clamp(1.7rem,8vmin,4.4rem)/1 L3cLG,system-ui,sans-serif;color:#ffd23a;-webkit-text-stroke:.16em #1a0c22;paint-order:stroke fill}
.pod h2 small{display:block;font:700 clamp(.95rem,3.2vmin,1.6rem)/1.3 L3cRU,system-ui,sans-serif;color:#fff6e9}
.pod-tag{position:absolute;transform:translate(-50%,0);text-align:center;font:400 clamp(1rem,3.8vmin,1.9rem)/1.1 L3cLG,system-ui,sans-serif;-webkit-text-stroke:.2em #1a0c22;paint-order:stroke fill;white-space:nowrap;opacity:0;transition:opacity .4s}
.pod-tag small{display:block;font:700 .62em/1.3 L3cRU,system-ui,sans-serif;color:#ffd68a}
.pod-tag.me{color:#ffd23a}
.pod-tag.on{opacity:1}
.pod button{position:absolute;right:max(1.2rem,env(safe-area-inset-right));bottom:max(1.1rem,env(safe-area-inset-bottom));min-height:54px;padding:0 1.8rem;border:0;border-radius:27px;background:#ffb52e;color:#1b0d12;font:400 clamp(1.15rem,3.6vmin,1.6rem)/1 L3cLG,system-ui,sans-serif;box-shadow:0 0 0 4px #1a0c22,0 8px 20px #0008;cursor:pointer}
.pod button:active{transform:scale(.95)}`;
const nth = ["1st", "2nd", "3rd"];
const STEP = [{ x: 0, z: 0, h: 1.75, c: 0xffc93c }, { x: -3.5, z: 0.5, h: 1.15, c: 0xd4dce8 }, { x: 3.5, z: 0.7, h: 0.75, c: 0xd88a4a }];

export function mountPodium(host: HTMLElement, o: { rows: PodiumRow[]; cup: string; onDone: () => void }): { dispose: () => void } {
  const lite = matchMedia("(pointer: coarse)").matches;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const top = o.rows.slice(0, 3), mine = o.rows.findIndex((r) => r.me);
  const root = document.createElement("div");
  root.className = "pod";
  const style = document.createElement("style");
  style.textContent = CSS;
  const head = document.createElement("h2");
  const cupLine = document.createElement("small");
  cupLine.textContent = `${o.cup}${mine > 2 ? `. You came ${mine + 1}th` : ""}`;
  head.append(mine === 0 ? "You are the champion!" : `${top[0]?.name ?? ""} wins!`, cupLine);
  const go = document.createElement("button");
  go.type = "button";
  go.textContent = "Continue";
  const tags = top.map((r, i) => {
    const t = document.createElement("div");
    t.className = `pod-tag${r.me ? " me" : ""}`;
    const s = document.createElement("small");
    s.textContent = `${nth[i]}, ${r.points} points`;
    t.append(r.me ? `${r.name} (you)` : r.name, s);
    return t;
  });
  root.append(style, head, ...tags, go);
  host.append(root);

  const trash: { dispose: () => void }[] = [];
  const keep = <T extends { dispose: () => void }>(x: T) => (trash.push(x), x);
  let gone = false, raf = 0;
  const dispose = () => {
    if (gone) return;
    gone = true;
    cancelAnimationFrame(raf);
    clearRiders();
    scene.traverse((x) => { const m = x as THREE.Mesh; m.geometry?.dispose(); for (const mt of m.material ? [m.material].flat() : []) { (mt as THREE.MeshStandardMaterial).map?.dispose(); mt.dispose(); } });
    for (const x of trash) x.dispose();
    renderer?.dispose();
    renderer?.forceContextLoss();
    root.remove();
  };
  go.addEventListener("click", () => { Sfx.sfxUse(); dispose(); o.onDone(); });

  const scene = new THREE.Scene();
  let renderer: THREE.WebGLRenderer | null = null;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" }); } catch { /* the names still show */ }
  if (!renderer) { tags.forEach((t, i) => { t.style.left = `${50 + (STEP[i]!.x / 3.5) * 28}%`; t.style.top = "50%"; t.classList.add("on"); }); return { dispose }; }
  const gl = renderer;
  gl.setPixelRatio(Math.min(devicePixelRatio || 1, lite ? 1.6 : [0.6, 1, 1, 1.5, 2][startLevel().lvl]!));
  gl.toneMapping = THREE.ACESFilmicToneMapping;
  gl.toneMappingExposure = 1.05;
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = THREE.PCFSoftShadowMap;
  root.prepend(gl.domElement);
  const pm = new THREE.PMREMGenerator(gl);
  scene.environment = keep(pm.fromScene(new RoomEnvironment(), 0.04)).texture;
  scene.environmentIntensity = 0.6;
  pm.dispose();
  const camera = new THREE.PerspectiveCamera(34, 2, 0.1, 400);

  // Sky, with a slow band of colour low down.
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(200, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: "varying vec3 d; void main(){d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `varying vec3 d; float h(vec3 p){return fract(sin(dot(p,vec3(12.9,78.2,37.7)))*43758.5);}
      void main(){vec3 n=normalize(d); float y=max(n.y,0.); vec3 c=mix(vec3(.95,.36,.16),vec3(.36,.10,.34),smoothstep(0.,.22,y)); c=mix(c,vec3(.035,.02,.10),smoothstep(.16,.55,y));
      vec3 g=floor(n*190.); c+=step(.996,h(g))*smoothstep(.15,.5,y)*h(g+3.); gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  })));
  const std = (color: number, rough = 0.6, metal = 0, more = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...more });
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, cast = true) => { const o3 = new THREE.Mesh(g, m); o3.position.set(x, y, z); o3.castShadow = cast; o3.receiveShadow = true; scene.add(o3); return o3; };
  const ground = add(new THREE.CircleGeometry(120, 48), std(0x9a4226, 0.95), 0, -0.42, 0, false);
  ground.rotation.x = -Math.PI / 2;
  add(new THREE.CylinderGeometry(9, 9.4, 0.4, 64), std(0x2a1838, 0.72, 0.05), 0, -0.2, 0);
  add(new THREE.TorusGeometry(9.1, 0.09, 8, 90).rotateX(Math.PI / 2), std(0xffc93c, 0.3, 0.9), 0, 0, 0);
  const col0 = new THREE.Color(), HAZE = new THREE.Color(0xd87a58);
  // Banded sandstone buttes behind the stage.
  const rock = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  const wob = (x: number, y: number, z: number) => Math.sin(x * 1.7 + z * 0.9) * Math.cos(z * 1.9 - x * 0.6) + 0.45 * Math.sin(x * 4.1 + y * 0.7) * Math.cos(z * 3.7 + y * 0.5) + 0.2 * Math.sin(x * 9.3 - z * 8.1);
  const BAND = [0xb4552e, 0xd07a45, 0x99401f, 0xe09a62, 0xa84c28, 0xc66a3a].map((x) => new THREE.Color(x));
  for (let i = 0; i < 20; i++) {
    const a = -Math.PI * 0.02 - (i / 19) * Math.PI * 0.96, r = 44 + ((i * 37) % 27), tall = 7 + ((i * 53) % 11), wide = 5 + ((i * 29) % 6);
    const g = new THREE.CylinderGeometry(wide * 0.72, wide * 1.15, tall, lite ? 40 : 64, lite ? 22 : 36, false), p = g.getAttribute("position"), cs = new Float32Array(p.count * 3), v = new THREE.Vector3();
    for (let k = 0; k < p.count; k++) {
      v.fromBufferAttribute(p, k);
      const y = v.y / tall + 0.5, an = Math.atan2(v.z, v.x), n = wob(Math.cos(an) * 2.2 + i * 3, y * 2, Math.sin(an) * 2.2), ledge = Math.floor(y * 9 + n * 0.25);
      const edge = Math.hypot(v.x, v.z) > wide * 0.4 ? 1 + n * 0.17 + (ledge % 2 ? 0.05 : 0) - (y > 0.94 ? 0.08 : 0) : 1;
      p.setXYZ(k, v.x * edge, v.y + (y > 0.97 ? n * 0.35 : 0), v.z * edge);
      col0.copy(BAND[(((ledge + i) % 6) + 6) % 6]!).multiplyScalar(0.62 + y * 0.3).lerp(HAZE, (r - 40) / 75).toArray(cs, k * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(cs, 3)); g.computeVertexNormals();
    const m = add(g, rock, Math.cos(a) * r, tall / 2 - 0.8, Math.sin(a) * r, false); m.scale.x = 1.5; m.rotation.y = -a + Math.PI / 2; m.receiveShadow = false;
  }
  // Bulbs on an arch.
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 10, 8), new THREE.MeshBasicMaterial({ toneMapped: false }), 58);
  const arch = std(0x3a2250, 0.4, 0.5);
  for (const r of [6.9, 7.5]) add(new THREE.TorusGeometry(r, 0.12, 8, 60, Math.PI), arch, 0, 0, -3.4);
  const m4 = new THREE.Matrix4(), col = new THREE.Color();
  for (let i = 0; i < 58; i++) { const a = (i / 57) * Math.PI; bulbs.setMatrixAt(i, m4.makeTranslation(Math.cos(a) * 7.2, Math.sin(a) * 7.2, -3.2)); }
  scene.add(bulbs);

  const label = (text: string, ink: string) => {
    const c = document.createElement("canvas"); c.width = c.height = 256;
    const g = c.getContext("2d")!; g.font = "900 italic 210px L3cLG, Kanit, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round"; g.lineWidth = 26; g.strokeStyle = "#1a0c22"; g.strokeText(text, 120, 138); g.fillStyle = ink; g.fillText(text, 120, 138);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  STEP.forEach((s, i) => {
    add(new THREE.CylinderGeometry(1.62, 1.7, s.h, 48), std(i ? 0x4a2c6a : 0xc8301e, 0.4, 0.1), s.x, s.h / 2, s.z);
    add(new THREE.CylinderGeometry(1.72, 1.72, 0.16, 48), std(s.c, 0.25, 0.95), s.x, s.h, s.z);
    add(new THREE.CylinderGeometry(1.78, 1.78, 0.12, 48), std(s.c, 0.25, 0.95), s.x, 0.06, s.z);
    const n = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1).scale(Math.min(1, s.h / 1.1), Math.min(1, s.h / 1.1), 1), new THREE.MeshBasicMaterial({ map: label(String(i + 1), `#${s.c.toString(16).padStart(6, "0")}`), transparent: true, toneMapped: false }));
    n.position.set(s.x, s.h * 0.48, s.z + 1.74); scene.add(n);
  });
  const sun = new THREE.DirectionalLight(0xffe2c0, 2.6);
  sun.position.set(6, 12, 11); sun.castShadow = true; sun.shadow.mapSize.setScalar(lite ? 1024 : 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -4, far: 40 });
  const back = new THREE.DirectionalLight(0xff6ab0, 0.8); back.position.set(-6, 5, -9);
  scene.add(sun, back, new THREE.HemisphereLight(0x8a7aff, 0x8a3a20, 0.6));
  // Two search lights.
  const beamG = new THREE.CylinderGeometry(0.12, 2.6, 30, 24, 1, true).rotateX(Math.PI).translate(0, 15, 0);
  const beams = [-1, 1].map((s) => {
    const m = new THREE.Mesh(beamG, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: "varying vec2 u; void main(){u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}", fragmentShader: "varying vec2 u; void main(){float a=(1.-u.y); a=min(u.y,1.-u.y)*2.; gl_FragColor=vec4(vec3(1.,.86,.6)*.16*a,a);}" }));
    m.position.set(s * 7.5, 0, -4.5); scene.add(m); return m;
  });

  // Confetti and fireworks.
  const N = lite ? 170 : 320;
  const conf = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.11, 0.17), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.4 }), N);
  conf.frustumCulled = false;
  const cf = Array.from({ length: N }, (_, i) => { conf.setColorAt(i, col.setHex([0xff3a2a, 0xffc93c, 0x3fa8ff, 0x5ad86a, 0xff6ad0, 0xffffff][i % 6]!)); return { x: (Math.random() - 0.5) * 15, y: Math.random() * 13, z: (Math.random() - 0.5) * 9, s: 0.9 + Math.random(), a: Math.random() * 6 }; });
  scene.add(conf);
  const FN = 260, fp = new Float32Array(FN * 3).fill(-999), fc = new Float32Array(FN * 3), fv = new Float32Array(FN * 3), fl = new Float32Array(FN);
  const fg = new THREE.BufferGeometry();
  fg.setAttribute("position", new THREE.BufferAttribute(fp, 3)); fg.setAttribute("color", new THREE.BufferAttribute(fc, 3));
  const dot = document.createElement("canvas"); dot.width = dot.height = 32;
  { const g = dot.getContext("2d")!, r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, "#fff"); r.addColorStop(0.3, "#fffc"); r.addColorStop(1, "#fff0"); g.fillStyle = r; g.fillRect(0, 0, 32, 32); }
  const fire = new THREE.Points(fg, new THREE.PointsMaterial({ size: 0.42, map: new THREE.CanvasTexture(dot), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  fire.frustumCulled = false; scene.add(fire);
  let fNext = 0, fAt = 1.4;
  const burst = () => {
    const x = (Math.random() - 0.5) * 17, y = 7.5 + Math.random() * 3.5, z = -9 - Math.random() * 5;
    col.setHSL(Math.random(), 1, 0.62);
    for (let k = 0; k < 64; k++) {
      const i = fNext; fNext = (fNext + 1) % FN;
      const a = Math.random() * 6.283, u = Math.random() * 2 - 1, q = Math.sqrt(1 - u * u), s = 3.6 + Math.random() * 0.8;
      fp.set([x, y, z], i * 3); fv.set([Math.cos(a) * q * s, u * s, Math.sin(a) * q * s], i * 3); fc.set([col.r, col.g, col.b], i * 3); fl[i] = 1.5;
    }
    Sfx.playClip("boom", 0.22, 1.3 + Math.random() * 0.4, 0.2);
  };

  clearRiders();
  const loader = new GLTFLoader();
  const ships: THREE.Object3D[] = [];
  let trophy: THREE.Object3D | null = null;
  void Promise.all([...top.map(async (r, i) => {
    const [s, p] = await Promise.all([loader.loadAsync(glbShipUrl(r.id === "dogelon" ? "dogelon-rocket" : r.id, lite)), loader.loadAsync(riderGlbUrl(r.id, lite))]);
    s.scene.getObjectByName("riderSeat")?.add(p.scene);
    s.scene.traverse((x) => { const m = x as THREE.Mesh; if (m.isMesh) { m.castShadow = !(m.material as THREE.Material).transparent; m.receiveShadow = true; } });
    const box = new THREE.Box3().setFromObject(s.scene), g = new THREE.Group();
    s.scene.position.y = -box.min.y;
    g.add(s.scene);
    g.position.set(STEP[i]!.x, STEP[i]!.h + 0.1, STEP[i]!.z);
    g.rotation.y = Math.PI - 0.5 + (i === 1 ? -0.25 : i === 2 ? 0.75 : 0.1);
    g.scale.setScalar(i ? 1.05 : 1.2);
    if (gone) return;
    scene.add(g); ships[i] = g; addRider(p.scene, r.id);
  }), loader.loadAsync("/glb/item-trophy.glb?v=1").then((t) => { t.scene.scale.setScalar(1.15); t.scene.traverse((x) => { x.castShadow = true; }); if (!gone) scene.add((trophy = t.scene)); })]).catch(() => undefined).then(() => {
    if (gone) return;
    root.classList.add("is-lit");
    t = 0;
    Sfx.playClip("fanfare", 0.9);
    window.setTimeout(() => { if (!gone && top[0]) Sfx.sfxVoice(RACERS.some((r) => r.id === top[0]!.id) ? top[0].id : "dogelon", "win"); }, 1900);
    tags.forEach((x, i) => window.setTimeout(() => x.classList.add("on"), 1500 - i * 500));
  });

  let t = -1, last = 0, w = 0, h = 0;
  const v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016;
    last = now;
    if (t < 0) return;
    t += dt;
    const nw = Math.max(1, root.clientWidth), nh = Math.max(1, root.clientHeight);
    if (nw !== w || nh !== h) { w = nw; h = nh; gl.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
    const tall = h > w ? 2.5 : 1, k = calm ? 1 : 1 - Math.exp(-t * 0.9), a = calm ? 0 : Math.sin(t * 0.25) * 0.16;
    const d = (9.2 + k * 4.2) * tall;
    camera.position.set(Math.sin(a) * d, 2.2 + k * 1.5, Math.cos(a) * d);
    camera.lookAt(0, 2.25 + k * 0.25, 0);
    ships.forEach((s, i) => { const y = STEP[i]!.h + 0.1; s.position.y = y + (calm ? 0 : Math.abs(Math.sin(t * 3.4 + i)) * (i ? 0.08 : 0.16)); });
    if (trophy) { trophy.position.set(-1.35, 3.6 + Math.sin(t * 2) * 0.1, 0.4); trophy.rotation.y = t * 1.6; }
    for (let i = 0; i < 58; i++) bulbs.setColorAt(i, col.setHex((i + Math.floor(t * 6)) % 3 ? 0xffb040 : 0xfff6da).multiplyScalar((i + Math.floor(t * 6)) % 3 ? 0.8 : 1.6));
    bulbs.instanceColor!.needsUpdate = true;
    beams.forEach((b, i) => { b.rotation.z = (i ? 1 : -1) * (0.25 + Math.sin(t * 0.8 + i * 2) * 0.35) * -1; b.rotation.x = Math.sin(t * 0.6 + i) * 0.2; });
    for (let i = 0; i < N; i++) {
      const c = cf[i]!;
      if (!calm) { c.y -= dt * c.s * 1.5; c.x += Math.sin(t * 1.5 + c.a) * dt * 0.5; if (c.y < 0) c.y = 12.5; }
      conf.setMatrixAt(i, m4.compose(v.set(c.x, c.y, c.z), q.setFromEuler(e.set(t * 3 * c.s + c.a, t * 2 + c.a, 0)), one));
    }
    conf.instanceMatrix.needsUpdate = true;
    fAt -= dt;
    if (fAt <= 0 && !calm) { burst(); fAt = 0.55 + Math.random() * 0.8; }
    for (let i = 0; i < FN; i++) {
      if (fl[i]! <= 0) continue;
      fl[i]! -= dt;
      const f = Math.exp(-1.6 * dt);
      for (let j = 0; j < 3; j++) { fv[i * 3 + j]! *= f; if (j === 1) fv[i * 3 + 1]! -= 1.6 * dt; fp[i * 3 + j]! += fv[i * 3 + j]! * dt; fc[i * 3 + j]! *= Math.exp(-(fl[i]! < 0.7 ? 5 : 0.4) * dt); }
      if (fl[i]! <= 0) fp[i * 3 + 1] = -999;
    }
    fg.getAttribute("position").needsUpdate = fg.getAttribute("color").needsUpdate = true;
    scene.updateMatrixWorld();
    stepRiders(dt, { racing: false, cheering: () => true });
    gl.render(scene, camera);
    tags.forEach((x, i) => { v.set(STEP[i]!.x, STEP[i]!.h + (i ? 2.75 : 3.3), STEP[i]!.z).project(camera); x.style.left = `${(v.x * 0.5 + 0.5) * 100}%`; x.style.top = `${(-v.y * 0.5 + 0.5) * 100}%`; });
  };
  raf = requestAnimationFrame(frame);
  return { dispose };
}
