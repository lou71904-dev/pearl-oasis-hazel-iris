/** Builds Mission Control as plain files that any web host can serve. `npm run build:site` puts them in dist-site. */
import { cpSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const at = (p: string) => resolve(import.meta.dirname, p);
export default defineConfig({
  root: at("site"),
  base: "./",
  publicDir: false,
  envDir: at("site"), // never reads the private keys in the project's .env
  define: { "import.meta.env.VITE_NO_SERVER": JSON.stringify("1") },
  resolve: { alias: { "@": at("src") }, dedupe: ["three", "react", "react-dom"] },
  worker: { format: "es" },
  build: { outDir: at("dist-site"), emptyOutDir: true, chunkSizeWarningLimit: 2000 },
  plugins: [viteReact(), { name: "copy-files", closeBundle() { for (const p of ["worlds", "textures", "sprites", "tour-ship-tex", "tour-ship.glb", "tour-ship.png", "favicon.svg", "og.jpg"]) cpSync(at("public/" + p), at("dist-site/" + p), { recursive: true }); rmSync(at("dist-site/xp-test.html"), { force: true }); } }],
});
