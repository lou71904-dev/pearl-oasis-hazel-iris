/** Gives the solar-system view real faces: photographed planets, a living Sun, real stars. */
import * as THREE from "three";
import { picture } from "./globe";
import { eqDir, loadStars, starColour } from "./sky";
import { worldNamed } from "./worlds";
const T = new THREE.TextureLoader(), cache = new Map<string, Promise<THREE.Texture>>();
const pic = (u: string) => { let p = cache.get(u); if (!p) cache.set(u, (p = T.loadAsync(u).then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; return t; }))); return p; };
type Info = { name?: string };
export function dressSystem(scene: THREE.Scene, base: string, o: { sun: THREE.Group; sunMesh: THREE.Mesh; sunR: number; bodies: THREE.Object3D[]; named: THREE.Object3D[]; board: HTMLElement }) {
  const boil = new THREE.ShaderMaterial({ uniforms: { t: { value: 0 } }, vertexShader: "varying vec3 p, n, v; void main(){ p = position; n = normalize(normalMatrix * normal); vec4 m = modelViewMatrix * vec4(position, 1.); v = -m.xyz; gl_Position = projectionMatrix * m; }", fragmentShader: `uniform float t; varying vec3 p, n, v;
    float h(vec3 q){ return fract(sin(dot(q, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
    float ns(vec3 q){ vec3 i = floor(q), f = fract(q); f = f*f*(3.-2.*f); return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
    void main(){ vec3 q = normalize(p); float w = ns(q * 4. + t * .05), a = 0., k = .5; vec3 r = q * 7. + w * 1.6; for (int i = 0; i < 5; i++) { a += k * ns(r + t * .06 * float(i + 1)); r *= 2.1; k *= .55; }
      float spot = smoothstep(.74, .86, ns(q * 5. + 9.)) * smoothstep(.55, .2, abs(q.y)), mu = max(dot(normalize(n), normalize(v)), 0.);
      vec3 c = mix(vec3(.78, .16, .01), vec3(1., .56, .10), smoothstep(.25, .6, a)); c = mix(c, vec3(1., .93, .62), smoothstep(.5, .85, a)); c = mix(c, c * vec3(.62, .42, .3), spot * .4);
      gl_FragColor = vec4(c * (.42 + .75 * pow(mu, .45)), 1.); }` });
  o.sunMesh.material = boil;

  // Real pictures for the moons, one small file at a time, and only once you are close enough to tell.
  let held = false, busy = false, next = 0;
  const todo = o.bodies.map((b) => ({ b, w: worldNamed((b.userData.info as Info | undefined)?.name ?? "") })).filter((x) => x.w && x.w.id !== "sun"), v = new THREE.Vector3();
  const wear = async (b: THREE.Object3D, id: string, gain: number) => {
    const m = (b.userData.mesh as THREE.Mesh | undefined) ?? ((b as THREE.Mesh).isMesh ? (b as THREE.Mesh) : (b.children.find((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh | undefined)), k = m?.material as THREE.MeshStandardMaterial | undefined;
    if (!m || !k?.isMeshStandardMaterial) return;
    const t = await picture(`${base}${id}-s.webp`); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4;
    const n = k.clone(); n.map = t; n.color.setScalar(gain); n.vertexColors = false; n.emissive.set(0); n.metalness = 0; n.roughness = 0.95; n.bumpMap = t; n.bumpScale = 0.5; n.needsUpdate = true; m.material = n;
    if (m.geometry.type !== "SphereGeometry") { m.geometry.computeBoundingSphere(); m.geometry = new THREE.SphereGeometry(m.geometry.boundingSphere!.radius, 32, 24); }
  };
  const look = (cam: THREE.Camera, t: number) => {
    if (held || busy || t < next) return; next = t + 0.4;
    const i = todo.findIndex(({ b }) => b.getWorldPosition(v).distanceTo(cam.position) < 160); if (i < 0) return;
    const { b, w } = todo.splice(i, 1)[0]!; busy = true; void wear(b, w!.id, w!.gain ?? 1).catch(() => {}).finally(() => { busy = false; });
  };

  // The real night sky, seen in the plane the planets move in.
  const ob = 23.4393 * Math.PI / 180, dome = new THREE.Group(); scene.add(dome); scene.background = new THREE.Color(0);
  const turn = (v: [number, number, number]) => { const y = v[1] * Math.cos(ob) + v[2] * Math.sin(ob), z = -v[1] * Math.sin(ob) + v[2] * Math.cos(ob); return new THREE.Vector3(v[0], z, -y); };
  void pic(base + "sky.webp").then((t) => { const y = turn(eqDir(192.8595, 27.1284)), x = turn(eqDir(266.405, -28.9362)), m = new THREE.Mesh(new THREE.SphereGeometry(800000, 48, 32), new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false })); (m.material.color as THREE.Color).setScalar(1.5); m.matrixAutoUpdate = false; m.matrix.makeBasis(x, y, new THREE.Vector3().crossVectors(x, y)); m.renderOrder = -10; m.raycast = () => {}; dome.add(m); });
  void loadStars(base).then((d) => {
    const p = new Float32Array(d.n * 3), c = new Float32Array(d.n * 4);
    for (let i = 0; i < d.n; i++) { const v = turn(eqDir(d.f[i * 6]!, d.f[i * 6 + 1]!)).multiplyScalar(700000); p.set([v.x, v.y, v.z], i * 3); c.set([...starColour(d.f[i * 6 + 4]!), d.f[i * 6 + 3]!], i * 4); }
    const q = new THREE.BufferGeometry(); q.setAttribute("position", new THREE.BufferAttribute(p, 3)); q.setAttribute("c", new THREE.BufferAttribute(c, 4));
    const pts = new THREE.Points(q, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { px: { value: Math.min(devicePixelRatio, 2) } }, vertexShader: "attribute vec4 c; uniform float px; varying vec4 v; void main(){ float b = pow(10., -.4 * (c.w - 2.2)); v = vec4(c.rgb, min(1., .28 + b * .8)); gl_PointSize = px * clamp(1.7 + b * 1.5, 1.7, 6.); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }", fragmentShader: "varying vec4 v; void main(){ float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(v.rgb * v.a * exp(-d * d * 3.2), 1.); }" }));
    pts.frustumCulled = false; pts.renderOrder = -9; pts.raycast = () => {}; dome.add(pts);
  }).catch(() => {});
  // Names you can tap, on the worlds that matter most.
  const layer = document.createElement("div"); layer.className = "orbs"; o.board.append(layer);
  const tags = o.named.map((b) => { const n = (b.userData.info as Info).name!, w = worldNamed(n)!, e = document.createElement("button"); e.type = "button"; e.textContent = w.name; e.dataset.explore = w.id; e.title = `Explore ${w.name}`; layer.append(e); return { b, e, r: w.id === "sun" ? o.sunR : (b.userData.radius as number) || 1 }; }), up = new THREE.Vector3();
  return { /** Stop fetching while you are away on another world. */ hold(on: boolean) { held = on; }, tick(t: number, cam: THREE.PerspectiveCamera, flying: boolean) {
    look(cam, t); layer.hidden = flying;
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
