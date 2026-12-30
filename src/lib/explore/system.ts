/** Gives the solar-system view real faces: photographed planets, a living Sun, real stars. */
import * as THREE from "three";
import { eqDir, loadStars, ringGeo, starColour } from "./sky";
import { worldNamed, worldOf } from "./worlds";
const T = new THREE.TextureLoader(), cache = new Map<string, Promise<THREE.Texture>>();
const pic = (u: string) => { let p = cache.get(u); if (!p) cache.set(u, (p = T.loadAsync(u).then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; return t; }))); return p; };
/** A thin glowing edge of air, bright on the side facing the Sun. */
export const rim = (colour: number) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(colour).convertLinearToSRGB() } }, vertexShader: "varying vec3 n, p; void main(){ n = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.); p = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }", fragmentShader: "uniform vec3 c; varying vec3 n, p; void main(){ vec3 N = normalize(n), V = normalize(cameraPosition - p), L = normalize(-p); float e = 1. - max(dot(N, V), 0.), r = pow(e, 3.2) * (1. - smoothstep(.86, 1., e)); gl_FragColor = vec4(c * r * 2.6 * smoothstep(-.35, .7, dot(N, L)), 1.); }" });
type Info = { name?: string };
export function dressSystem(scene: THREE.Scene, base: string, o: { sun: THREE.Group; sunR: number; bodies: THREE.Object3D[]; named: THREE.Object3D[]; board: HTMLElement; oldStars: THREE.Object3D[] }) {
  // The Sun: boiling surface, dark edge, long soft corona.
  for (const c of [...o.sun.children]) c.removeFromParent();
  const boil = new THREE.ShaderMaterial({ uniforms: { t: { value: 0 } }, vertexShader: "varying vec3 p, n, v; void main(){ p = position; n = normalize(normalMatrix * normal); vec4 m = modelViewMatrix * vec4(position, 1.); v = -m.xyz; gl_Position = projectionMatrix * m; }", fragmentShader: `uniform float t; varying vec3 p, n, v;
    float h(vec3 q){ return fract(sin(dot(q, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
    float ns(vec3 q){ vec3 i = floor(q), f = fract(q); f = f*f*(3.-2.*f); return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
    void main(){ vec3 q = normalize(p); float w = ns(q * 4. + t * .05), a = 0., k = .5; vec3 r = q * 7. + w * 1.6; for (int i = 0; i < 5; i++) { a += k * ns(r + t * .06 * float(i + 1)); r *= 2.1; k *= .55; }
      float spot = smoothstep(.74, .86, ns(q * 5. + 9.)) * smoothstep(.55, .2, abs(q.y)), mu = max(dot(normalize(n), normalize(v)), 0.);
      vec3 c = mix(vec3(.78, .16, .01), vec3(1., .56, .10), smoothstep(.25, .6, a)); c = mix(c, vec3(1., .93, .62), smoothstep(.5, .85, a)); c = mix(c, c * vec3(.62, .42, .3), spot * .4);
      gl_FragColor = vec4(c * (.42 + .75 * pow(mu, .45)), 1.); }` });
  o.sun.add(new THREE.Mesh(new THREE.SphereGeometry(o.sunR, 64, 48), boil));
  const cv = document.createElement("canvas"); cv.width = cv.height = 512; const g = cv.getContext("2d")!, gr = g.createRadialGradient(256, 256, 0, 256, 256, 256);
  for (const [a, c] of [[0, "rgba(255,190,90,.9)"], [0.2, "rgba(255,170,70,.62)"], [0.3, "rgba(255,130,40,.26)"], [0.5, "rgba(255,110,30,.09)"], [1, "rgba(255,90,20,0)"]] as [number, string][]) gr.addColorStop(a, c);
  g.fillStyle = gr; g.fillRect(0, 0, 512, 512);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true })); halo.scale.setScalar(o.sunR * 9); halo.raycast = () => {}; o.sun.add(halo);

  // Every body we have a real map for wears it.
  const seen = new Set<THREE.Object3D>();
  const wear = (b: THREE.Object3D) => {
    if (seen.has(b)) return; seen.add(b);
    const w = worldNamed(((b.userData.info as Info | undefined)?.name) ?? ""); if (!w || w.id === "sun") return;
    const m = (b.userData.mesh as THREE.Mesh | undefined) ?? ((b as THREE.Mesh).isMesh ? (b as THREE.Mesh) : (b.children.find((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh | undefined)), k = m?.material as THREE.MeshStandardMaterial | undefined;
    if (!m || !k?.isMeshStandardMaterial) return;
    void pic(`${base}${w.id}.webp`).then((t) => {
      const n = k.clone(); n.map = t; n.color.setScalar((w.gain ?? 1) * (w.kind === "gas" ? 1.5 : 1)); n.vertexColors = false; n.emissive.set(0); n.metalness = 0; n.roughness = 0.95; if (w.kind === "rock") { n.bumpMap = t; n.bumpScale = w.id === "earth" ? 0 : 0.6; } else n.bumpMap = null; n.needsUpdate = true; m.material = n;
      if (m.geometry.type !== "SphereGeometry" && w.kind === "rock") { m.geometry.computeBoundingSphere(); m.geometry = new THREE.SphereGeometry(m.geometry.boundingSphere!.radius, 32, 24); }
      else { const p = (m.geometry as THREE.SphereGeometry).parameters; if (p && p.radius > 2 && p.widthSegments < 64) m.geometry = new THREE.SphereGeometry(p.radius, 72, 48); }
    }).catch(() => {});
    if (w.clouds && b.userData.clouds) void pic(base + w.clouds.file).then((t) => { const c = (b.userData.clouds as THREE.Mesh).material as THREE.MeshStandardMaterial; c.map = null; c.alphaMap = t; c.opacity = 0.95; c.needsUpdate = true; });
  };
  for (const b of o.bodies) wear(b);
  scene.traverse((b) => { if ((b.userData.info as Info | undefined)?.name && !(b as THREE.InstancedMesh).isInstancedMesh) wear(b); });
  const sat = o.bodies.find((b) => (b.userData.info as Info | undefined)?.name === "Saturn"), sw = worldOf("saturn")!;
  sat?.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh && m.geometry.type === "RingGeometry") { const r = sat.userData.radius as number; m.geometry = ringGeo((sw.ring!.r0 / sw.R) * r, (sw.ring!.r1 / sw.R) * r); m.rotation.x = Math.PI / 2; void pic(base + sw.ring!.file).then((t) => { const k = m.material as THREE.MeshBasicMaterial; k.map = t; k.color.set(0xffffff); k.opacity = 1; k.alphaTest = 0; k.depthWrite = false; k.needsUpdate = true; }); } });

  // The real night sky, seen in the plane the planets move in.
  const ob = 23.4393 * Math.PI / 180, dome = new THREE.Group(); scene.add(dome); scene.fog = null; scene.background = new THREE.Color(0);
  const turn = (v: [number, number, number]) => { const y = v[1] * Math.cos(ob) + v[2] * Math.sin(ob), z = -v[1] * Math.sin(ob) + v[2] * Math.cos(ob); return new THREE.Vector3(v[0], z, -y); };
  void pic(base + "sky.webp").then((t) => { const y = turn(eqDir(192.8595, 27.1284)), x = turn(eqDir(266.405, -28.9362)), m = new THREE.Mesh(new THREE.SphereGeometry(2700, 48, 32), new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false })); (m.material.color as THREE.Color).setScalar(1.5); m.matrixAutoUpdate = false; m.matrix.makeBasis(x, y, new THREE.Vector3().crossVectors(x, y)); m.renderOrder = -10; m.raycast = () => {}; dome.add(m); });
  void loadStars(base).then((d) => {
    const p = new Float32Array(d.n * 3), c = new Float32Array(d.n * 4);
    for (let i = 0; i < d.n; i++) { const v = turn(eqDir(d.f[i * 6]!, d.f[i * 6 + 1]!)).multiplyScalar(2600); p.set([v.x, v.y, v.z], i * 3); c.set([...starColour(d.f[i * 6 + 4]!), d.f[i * 6 + 3]!], i * 4); }
    const q = new THREE.BufferGeometry(); q.setAttribute("position", new THREE.BufferAttribute(p, 3)); q.setAttribute("c", new THREE.BufferAttribute(c, 4));
    const pts = new THREE.Points(q, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { px: { value: Math.min(devicePixelRatio, 2) } }, vertexShader: "attribute vec4 c; uniform float px; varying vec4 v; void main(){ float b = pow(10., -.4 * (c.w - 2.2)); v = vec4(c.rgb, min(1., .28 + b * .8)); gl_PointSize = px * clamp(1.7 + b * 1.5, 1.7, 6.); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }", fragmentShader: "varying vec4 v; void main(){ float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(v.rgb * v.a * exp(-d * d * 3.2), 1.); }" }));
    pts.frustumCulled = false; pts.renderOrder = -9; pts.raycast = () => {}; dome.add(pts); for (const s of o.oldStars) s.removeFromParent();
  }).catch(() => {});
  // Names you can tap, on the worlds that matter most.
  const layer = document.createElement("div"); layer.className = "orbs"; o.board.append(layer);
  const tags = o.named.map((b) => { const n = (b.userData.info as Info).name!, w = worldNamed(n)!, e = document.createElement("button"); e.type = "button"; e.textContent = w.name; e.dataset.explore = w.id; e.title = `Explore ${w.name}`; layer.append(e); return { b, e, r: w.id === "sun" ? o.sunR : (b.userData.radius as number) || 1 }; }), v = new THREE.Vector3(), up = new THREE.Vector3();
  return { tick(t: number, cam: THREE.PerspectiveCamera) {
    boil.uniforms.t!.value = t; dome.position.copy(cam.position); up.setFromMatrixColumn(cam.matrixWorld, 1);
    const W = o.board.clientWidth, H = o.board.clientHeight, put: number[][] = [];
    for (const { b, e, r } of tags) {
      v.copy(b.position); const d = v.distanceTo(cam.position); v.addScaledVector(up, -r * 1.1).project(cam);
      const x = (v.x + 1) / 2 * W, y = (1 - v.y) / 2 * H, hide = v.z > 1 || Math.abs(v.x) > 1.05 || y > H - 20 || y < 0 || d > 1500 || put.some((q) => Math.abs(q[0]! - x) < 58 && Math.abs(q[1]! - y) < 24);
      e.hidden = hide; if (hide) continue; put.push([x, y]); e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translateX(-50%)`;
    }
  } };
}
/** The world with this name, if you can go there. */
export const canExplore = (name: string) => { const w = worldNamed(name); return w ? { id: w.id, name: w.name } : null; };
