/** Pictures of every part for the garage cards, plus a sheet of whole rockets. Needs the dev server on 8081. node shoot-parts.cjs <out dir> [only ids] */
const { chromium } = require("playwright"), fs = require("fs");
const [, , out, only] = process.argv;
(async () => {
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] }), p = await b.newPage({ viewport: { width: 512, height: 512 } });
  p.on("pageerror", (e) => console.log(e.message.slice(0, 200)));
  await p.goto("http://127.0.0.1:8081/hud-l3c/title.jpg");
  await p.goto("http://127.0.0.1:8081/?blank=1", { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(3000);
  await p.evaluate(async () => {
    const T = await import("/node_modules/.vite/deps/three.js").catch(() => import("/@id/three"));
    const { assembleRocket } = await import("/src/game/build3d.ts"), G = await import("/src/game/garage.ts");
    const { RoomEnvironment } = await import("/@id/three/examples/jsm/environments/RoomEnvironment.js");
    const { GLTFLoader } = await import("/@id/three/examples/jsm/loaders/GLTFLoader.js");
    const r = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.setSize(512, 512); r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.25;
    document.body.replaceChildren(r.domElement); r.domElement.style.cssText = "position:fixed;inset:0;z-index:99";
    const s = new T.Scene(), c = new T.PerspectiveCamera(24, 1, 0.1, 50), pm = new T.PMREMGenerator(r);
    s.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture; s.environmentIntensity = 0.8;
    const k = new T.DirectionalLight(0xffe8cc, 2.6); k.position.set(3, 5, 4); const f = new T.DirectionalLight(0x9fc4ff, 1.5); f.position.set(-4, 2, -3); s.add(k, f);
    const show = (o, yaw, pitch, pad = 1.08) => {
      const h = new T.Group(); h.add(o); s.add(h); const bx = new T.Box3().setFromObject(o), sp = bx.getBoundingSphere(new T.Sphere());
      const d = (sp.radius * pad) / Math.sin((12 * Math.PI) / 180); c.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(d).add(sp.center); c.lookAt(sp.center); c.updateMatrixWorld(); r.render(s, c); h.removeFromParent(); return r.domElement.toDataURL("image/png");
    };
    window.__part = async (slot, id) => {
      const full = await assembleRocket({ ...G.STARTER, topper: "none" });
      const raw = await new GLTFLoader().loadAsync(slot === "item" ? `/glb/item-${id}.glb` : `/glb/parts/${slot}-${id}.glb`), extra = id === "beanie" ? await new GLTFLoader().loadAsync("/glb/parts/topper-prop.glb") : null, mats = {};
      full.traverse((o) => { if (o.isMesh) mats[o.material.name] = o.material; });
      mats.glass ??= new T.MeshStandardMaterial(); if (extra) raw.scene.add(extra.scene);
      if (slot !== "item") raw.scene.traverse((o) => { if (o.isMesh) o.material = mats[o.material.name] ?? mats.paint; });
      if (slot === "wings") {
        // Wings only make sense on something, so they sit on a plain dark body.
        const body = new GLTFLoader(); for (const n of ["hull-pup", "engine-old", "nose-cone"]) { const g = (await body.loadAsync(`/glb/parts/${n}.glb`)).scene; g.traverse((o) => { if (o.isMesh) { o.material = new T.MeshStandardMaterial({ color: 0x3a2f66, roughness: 0.6 }); if (o.name === "glass") o.visible = false; } }); raw.scene.add(g); }
      }
      const v = { engine: [0.62, 0.3], nose: [Math.PI - 0.7, 0.3], hull: [Math.PI - 0.85, 0.42], wings: [0.5, 0.55], topper: [Math.PI - 0.6, 0.2], item: [Math.PI - 0.6, 0.35], icon: [Math.PI / 2 + 0.35, 0.1] }[slot];
      return show(raw.scene, v[0], v[1], slot === "wings" ? 0.86 : 0.94);
    };
    window.__whole = async (b, yaw, pitch) => {
      const g = await assembleRocket({ ...G.STARTER, ...b }), rd = await new GLTFLoader().loadAsync("/glb/rider-hero-lite.glb"); g.getObjectByName("riderSeat").add(rd.scene);
      return show(g, yaw, pitch, 0.9);
    };
    window.__list = G.PARTS.filter((x) => x.slot !== "power" && x.id !== "none").map((x) => [x.slot, x.id]).concat(["boost", "rocket", "shield", "star", "warp", "bone"].map((x) => ["item", x]), [["icon", "paw"]]);
  });
  const save = (n, u) => fs.writeFileSync(`${out}/${n}.png`, Buffer.from(u.split(",")[1], "base64"));
  for (const [slot, id] of await p.evaluate(() => __list)) if (!only || only === "all" || only.split(",").includes(`${slot}-${id}`)) save(`part-${slot}-${id}`, await p.evaluate(([s, i]) => __part(s, i), [slot, id]));
  const W = [{}, { hull: "needle", engine: "twin", wings: "delta", nose: "drill", topper: "flag", body: "blue", trim: "cream" }, { hull: "hauler", engine: "quad", wings: "drift", nose: "ram", topper: "beanie", body: "ember", trim: "night" }, { hull: "bubble", engine: "turbine", wings: "ears", nose: "snoot", topper: "party", body: "gum", trim: "cream" }, { hull: "rover", engine: "ion", wings: "solar", nose: "radar", topper: "disco", body: "teal", trim: "sun" }, { hull: "bone", engine: "fusion", wings: "swept", nose: "scoop", topper: "crown", body: "gold", trim: "violet" }];
  if (!only || only === "whole") for (let i = 0; i < W.length; i++) { save(`w${i}a`, await p.evaluate((w) => __whole(w, 0.6, 0.35), W[i])); save(`w${i}b`, await p.evaluate((w) => __whole(w, Math.PI - 0.7, 0.3), W[i])); }
  await b.close();
})();
