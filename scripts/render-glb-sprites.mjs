import { chromium } from "playwright";
import { writeFileSync, mkdirSync } from "fs";

const SHIPS = ["dogelon", "elon", "saylor", "vitalik", "jelly", "crab", "moth", "cactus"];
const OUT = "/workspace/public/sprites";

const html = `<!doctype html>
<canvas id="c" width="640" height="800"></canvas>
<script type="importmap">
{
  "imports": {
    "three": "/node_modules/three/build/three.module.js",
    "three/addons/": "/node_modules/three/examples/jsm/"
  }
}
</script>
<script type="module">
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const canvas = document.getElementById("c");
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: true,
  preserveDrawingBuffer: true,
});
renderer.setClearColor(0x000000, 0);
renderer.setSize(640, 800, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.22;

const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xc8d6ff, 0x2a1810, 1.05));
const key = new THREE.DirectionalLight(0xfff1dc, 1.7);
key.position.set(2.2, 3.4, 3.2);
scene.add(key);
const rim = new THREE.DirectionalLight(0x7ad0ff, 0.85);
rim.position.set(-2.4, 1.4, -2.2);
scene.add(rim);
const kick = new THREE.PointLight(0xff6a32, 1.4, 8);
kick.position.set(0.2, -0.6, 1.4);
scene.add(kick);

const camera = new THREE.PerspectiveCamera(32, 640 / 800, 0.05, 20);
const loader = new GLTFLoader();

window.renderShip = async (id) => {
  const gltf = await loader.loadAsync("/glb/ship-" + id + ".glb?v=3");
  const root = gltf.scene;
  root.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material;
    if (m) {
      m.side = THREE.DoubleSide;
      m.metalness = 0.2;
      m.roughness = 0.4;
      if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
    }
  });
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  root.position.sub(center);
  const s = 1.55 / Math.max(size.y, 0.2);
  root.scale.setScalar(s);
  scene.add(root);
  // chase-cam 3/4: see the original paint AND the hull volume
  camera.position.set(0.95, 0.42, 2.35);
  camera.lookAt(0, 0.02, 0);
  renderer.render(scene, camera);
  const url = canvas.toDataURL("image/png");
  scene.remove(root);
  return url;
};
window.__ready = true;
</script>`;

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage({ viewport: { width: 640, height: 800 } });
await page.route("http://render.local/**", async (route) => {
  const u = new URL(route.request().url());
  if (u.pathname === "/" || u.pathname === "/index.html") {
    await route.fulfill({ contentType: "text/html", body: html });
    return;
  }
  await route.continue();
});
// Use the live vite origin so /glb and /node_modules resolve
await page.goto("http://127.0.0.1:8080/", { waitUntil: "domcontentloaded" });
await page.setContent(html, { waitUntil: "domcontentloaded" });
// importmap paths are relative to 8080 if we goto 8080 first then setContent might lose origin
await page.goto("http://127.0.0.1:8080/", { waitUntil: "domcontentloaded" });
await page.evaluate((h) => {
  document.open();
  document.write(h);
  document.close();
}, html);
await page.waitForFunction(() => window.__ready && window.renderShip, { timeout: 20000 });

mkdirSync(OUT, { recursive: true });
for (const id of SHIPS) {
  const dataUrl = await page.evaluate(async (id) => window.renderShip(id), id);
  const b64 = dataUrl.split(",")[1];
  const buf = Buffer.from(b64, "base64");
  const dest = `${OUT}/ship-${id}-3d.png`;
  writeFileSync(dest, buf);
  console.log(id, (buf.length / 1024).toFixed(0) + "KB");
}
await browser.close();
