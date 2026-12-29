import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

export type HangarHandle = {
  setShip: (id: string) => void;
  dispose: () => void;
};

const URL = (id: string) => `/glb/ship-${id}.glb?v=cockpit7`;

export function startHangar(container: HTMLElement, shipId: string, onError?: (id: string) => void): HangarHandle {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x07080e);
  scene.fog = new THREE.Fog(0x07080e, 6, 16);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 40);
  camera.position.set(1.8, 1.15, 2.4);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.domElement.style.display = "block";
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";
  renderer.domElement.style.touchAction = "none";
  container.appendChild(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = 1.4;
  controls.maxDistance = 5.5;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.target.set(0, 0.05, 0);
  controls.autoRotate = true;
  controls.autoRotateSpeed = 1.35;

  scene.add(new THREE.HemisphereLight(0xb8c8ff, 0x1a120c, 0.85));
  const key = new THREE.DirectionalLight(0xfff2dc, 1.35);
  key.position.set(2.4, 3.2, 1.6);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x6ec8ff, 0.45);
  fill.position.set(-2.2, 1.2, -1.4);
  scene.add(fill);
  const rim = new THREE.PointLight(0xff6a3a, 1.1, 8);
  rim.position.set(-0.4, 0.3, -1.6);
  scene.add(rim);

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(4.2, 48),
    new THREE.MeshStandardMaterial({
      color: 0x141820,
      metalness: 0.55,
      roughness: 0.38,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.86;
  scene.add(floor);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(1.15, 1.22, 48),
    new THREE.MeshBasicMaterial({ color: 0xe24b3a, transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = -0.85;
  scene.add(ring);

  const grid = new THREE.GridHelper(8, 24, 0x2a3344, 0x161b24);
  grid.position.y = -0.859;
  scene.add(grid);

  const loader = new GLTFLoader();
  let ship: THREE.Object3D | null = null;
  let loadToken = 0;
  const cache = new Map<string, THREE.Object3D>();

  const mount = (root: THREE.Object3D) => {
    if (ship) scene.remove(ship);
    ship = root;
    scene.add(ship);
  };

  const setShip = (id: string) => {
    const token = ++loadToken;
    const hit = cache.get(id);
    if (hit) {
      mount(hit);
      return;
    }
    loader.load(
      URL(id),
      (gltf) => {
        if (token !== loadToken) return;
        const root = gltf.scene;
        root.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          const mat = m.material as THREE.MeshStandardMaterial;
          if (mat) {
            mat.side = THREE.FrontSide;
            mat.metalness = 0.22;
            mat.roughness = 0.4;
            if (mat.map) mat.map.colorSpace = THREE.SRGBColorSpace;
          }
          m.castShadow = false;
          m.frustumCulled = false;
        });
        const box = new THREE.Box3().setFromObject(root);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        root.position.sub(center);
        const h = Math.max(size.y, size.z * 0.5, 0.2); // Drive Feel glb: low rockets/bikes (no rider) fit by length too
        root.scale.setScalar(1.55 / h);
        root.position.y += 0.12;
        cache.set(id, root);
        mount(root);
      },
      undefined,
      (err) => {
        console.warn("[hangar] glb failed", id, err);
        onError?.(id); // Drive Feel glb: caller shows the PNG
      },
    );
  };

  setShip(shipId);

  const fit = () => {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  };
  fit();
  const ro = new ResizeObserver(fit);
  ro.observe(container);

  let raf = 0;
  const tick = () => {
    raf = requestAnimationFrame(tick);
    controls.update();
    if (ship) ship.rotation.y += 0.0004;
    renderer.render(scene, camera);
  };
  tick();

  return {
    setShip,
    dispose: () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      cache.clear();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
