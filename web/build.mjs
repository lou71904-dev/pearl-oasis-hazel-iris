// node web/build.mjs <out folder>
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
const root = resolve(import.meta.dirname, ".."), out = resolve(process.argv[2] ?? "web/dist");
const run = (c, a) => execFileSync(c, a, { cwd: root, stdio: "inherit" });
run("npx", ["vite", "build", "-c", "web/vite.config.mjs", "--outDir", out]);
for (const f of readdirSync(out)) if (f.endsWith(".css")) writeFileSync(`${out}/${f}`, readFileSync(`${out}/${f}`, "utf8").replaceAll("url(/hud-l3c/", "url(./hud-l3c/"));
for (const p of readFileSync(`${root}/web/files.txt`, "utf8").split("\n").filter(Boolean)) { mkdirSync(dirname(`${out}/${p}`), { recursive: true }); cpSync(`${root}/public/${p}`, `${out}/${p}`); }
cpSync(`${root}/web/static`, out, { recursive: true });
writeFileSync(`${out}/.nojekyll`, "");
run("python3", ["web/pack.py", out]);
