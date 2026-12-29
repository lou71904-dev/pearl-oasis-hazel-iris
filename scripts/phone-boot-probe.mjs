import { chromium, devices } from "playwright";
import { mkdirSync } from "node:fs";

const url = process.argv[2] || "http://127.0.0.1:8080/?spikeDebug&spikeTrack=comet&spikeMode=gp";
mkdirSync("/workspace/screenshots", { recursive: true });

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--use-angle=swiftshader"],
});
const context = await browser.newContext({
  ...devices["Pixel 7"],
  viewport: { width: 412, height: 915 },
  hasTouch: true,
  isMobile: true,
});
const page = await context.newPage();
const logs = [];
page.on("console", (msg) => {
  const t = msg.type();
  const text = msg.text();
  if (t === "error" || t === "warning" || /fail|boot|music|city|error|abort/i.test(text)) {
    logs.push(`${t}: ${text.slice(0, 300)}`);
  }
});
page.on("pageerror", (err) => logs.push(`PAGE: ${err.message}`));
page.on("requestfailed", (req) => {
  const u = req.url();
  if (/\.(glb|m4a|ogg|png|json)(\?|$)/.test(u)) logs.push(`NET: ${req.failure()?.errorText} ${u.slice(0, 180)}`);
});

await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
const t0 = Date.now();
let last = "";
let sawRace = false;
for (let i = 0; i < 90; i++) {
  await page.waitForTimeout(2000);
  const snap = await page.evaluate(() => {
    const label = document.querySelector(".spike-boot-label")?.textContent ?? "";
    const pct = document.querySelector(".spike-boot-pct")?.textContent ?? "";
    const boot = !!document.querySelector(".spike-boot");
    const errBtn = !!document.querySelector(".spike-boot-retry");
    const canvas = document.querySelector("canvas");
    return {
      label,
      pct,
      boot,
      errBtn,
      title: document.title,
      body: (document.body?.innerText || "").replace(/\s+/g, " ").slice(0, 240),
      canvas: canvas ? `${canvas.width}x${canvas.height}` : "none",
    };
  }).catch((err) => ({ label: "eval-failed", pct: String(err), boot: false, errBtn: false, title: "", body: "", canvas: "" }));
  const line = `${Math.round((Date.now() - t0) / 1000)}s boot=${snap.boot} err=${snap.errBtn} ${snap.label} ${snap.pct} canvas=${snap.canvas}`;
  if (line !== last) {
    console.log(line);
    console.log("  text:", snap.body);
    last = line;
  }
  if (!snap.boot && i > 2 && /LAP|TIME|KM\/H|3 2 1|GO/.test(snap.body) && !/LOADING/i.test(snap.body)) {
    sawRace = true;
    console.log("IN RACE");
    console.log(snap.body.slice(0, 300));
    break;
  }
}
await page.screenshot({ path: "/workspace/screenshots/phone-boot.png" });
console.log("--- LOGS ---");
console.log(logs.slice(-80).join("\n"));
console.log(sawRace ? "REACHED RACE" : "DID NOT REACH RACE");
await browser.close();
