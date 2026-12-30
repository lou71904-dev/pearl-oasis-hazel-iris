// The whole game as plain files, for any static host. Build it with: node web/build.mjs <out folder>
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
const dir = (p) => fileURLToPath(new URL(p, import.meta.url));
const roots = "spike|tracks|boards|glb|sprites|music|sfx|hud-l3c|vfx|bg";
export default {
  root: dir("."), base: "./", publicDir: false,
  resolve: { alias: { "@": dir("../src") } },
  worker: { format: "es" },
  plugins: [tailwindcss(), {
    // The game asks for "/hud/…". Here it may live in a sub folder, so make those paths relative.
    name: "relative-files", enforce: "pre",
    transform: (c, id) => (id.includes("/src/") && !id.includes("node_modules") && !id.endsWith(".css") ? c.replace(new RegExp("([\"'`])/(" + roots + ")/", "g"), "$1./$2/") : null),
  }],
  build: { emptyOutDir: true, chunkSizeWarningLimit: 9999, assetsInlineLimit: 0, assetsDir: "." },
};
