import { chromium } from "playwright";
import fs from "node:fs";

const url = "http://127.0.0.1:8080/";
const outDir = "/workspace/screenshots";
const failed = [];
const consoleErrors = [];
const pageErrors = [];
const reqs = [];

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on("console", (msg) => {
  if (msg.type() === "error") consoleErrors.push(msg.text());
});
page.on("pageerror", (err) => pageErrors.push(String(err?.message || err)));
page.on("requestfailed", (req) => failed.push({ url: req.url(), err: req.failure()?.errorText }));
page.on("response", (res) => {
  const u = res.url();
  if (u.includes("/spike/") || u.includes("spike3d") || u.includes("three")) {
    reqs.push({ url: u.replace(url, ""), status: res.status(), type: res.headers()["content-type"] });
  }
});

await page.goto(url, { waitUntil: "networkidle", timeout: 45000 });
await page.waitForTimeout(800);
await page.screenshot({ path: `${outDir}/spike-00-title.png` });

// Open menu
const press = page.getByText(/Press space|Tap to continue/i);
if (await press.count()) {
  await press.click({ force: true });
} else {
  await page.keyboard.press("Space");
}
await page.waitForTimeout(600);
await page.screenshot({ path: `${outDir}/spike-01-menu.png` });

const spikeBtn = page.getByRole("button", { name: /3D Spike/i });
const btnCount = await spikeBtn.count();
if (!btnCount) {
  console.log(JSON.stringify({ ok: false, error: "3D Spike button not found" }, null, 2));
  await browser.close();
  process.exit(1);
}
await spikeBtn.click();
await page.waitForTimeout(2500);
await page.screenshot({ path: `${outDir}/spike-02-highway.png` });

const hud = await page.locator("text=/3D SPIKE/i").first().textContent().catch(() => null);
const canvases = await page.locator("canvas").count();
const back = await page.getByRole("button", { name: /^Back$/ }).count();
const skyBtn = page.getByRole("button", { name: /Sky: H\/O\/B/i });
const skyCount = await skyBtn.count();

if (skyCount) {
  await skyBtn.click();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${outDir}/spike-03-olympus.png` });
  await skyBtn.click();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${outDir}/spike-04-belt.png` });
}

const glInfo = await page.evaluate(() => {
  const canvases = [...document.querySelectorAll("canvas")];
  return canvases.map((c) => ({
    w: c.width,
    h: c.height,
    cssW: c.clientWidth,
    cssH: c.clientHeight,
    webgl: !!(c.getContext && (c.getContext("webgl2") || c.getContext("webgl"))),
  }));
});

console.log(
  JSON.stringify(
    {
      ok: true,
      hud,
      canvases,
      back,
      skyCount,
      glInfo,
      spikeReqs: reqs,
      failed: failed.filter((f) => /spike|three|spike3d/i.test(f.url)),
      failedAll: failed.slice(0, 12),
      consoleErrors,
      pageErrors,
    },
    null,
    2,
  ),
);
await browser.close();
process.exit(pageErrors.length || consoleErrors.filter((e) => /spike|three/i.test(e)).length ? 2 : 0);
