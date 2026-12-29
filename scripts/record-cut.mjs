import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "fs";
import { join } from "path";
import { spawnSync } from "child_process";

const RAW = "/tmp/cut-raw";
mkdirSync(RAW, { recursive: true });

async function capture(name, seconds, setup) {
  const dir = join(RAW, name);
  spawnSync("rm", ["-rf", dir]);
  mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  await page.goto("http://127.0.0.1:8080/?cut=1", { waitUntil: "domcontentloaded", timeout: 25000 });
  await page.waitForFunction(() => window.__controlsTest, { timeout: 18000 });
  await setup(page);
  await page.keyboard.down("w");
  await page.waitForFunction(() => window.__controlsTest?.getMode?.() === "race", { timeout: 10000 });
  await page.waitForTimeout(250);
  const cdp = await page.context().newCDPSession(page);
  let n = 0;
  cdp.on("Page.screencastFrame", async (f) => {
    const i = String(++n).padStart(5, "0");
    writeFileSync(join(dir, i + ".jpg"), Buffer.from(f.data, "base64"));
    try {
      await cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId });
    } catch {}
  });
  await cdp.send("Page.startScreencast", {
    format: "jpeg",
    quality: 74,
    maxWidth: 1280,
    maxHeight: 720,
    everyNthFrame: 1,
  });
  const t0 = Date.now();
  while (Date.now() - t0 < seconds * 1000) await page.waitForTimeout(80);
  try {
    await cdp.send("Page.stopScreencast");
  } catch {}
  await page.waitForTimeout(200);
  await browser.close();
  const dest = join("/tmp", "cut-" + name + ".mp4");
  const r = spawnSync(
    "ffmpeg",
    ["-y", "-framerate", "20", "-i", join(dir, "%05d.jpg"), "-vf", "scale=1280:720", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", dest],
    { encoding: "utf8" },
  );
  if (r.status !== 0) console.log(name, r.stderr.slice(-400));
  else console.log(name, "frames", n, dest);
}

await capture("gp", 18, async (page) => {
  await page.evaluate(() => {
    window.__controlsTest.setPlayMode("gp");
    window.__controlsTest.startRace();
  });
});
await capture("trial", 14, async (page) => {
  await page.evaluate(() => {
    window.__controlsTest.setPlayMode("trial");
    window.__controlsTest.startRace();
  });
});
await capture("coins", 14, async (page) => {
  await page.evaluate(() => {
    window.__controlsTest.setPlayMode("coins");
    window.__controlsTest.startRace();
  });
});
console.log("cut takes done");
