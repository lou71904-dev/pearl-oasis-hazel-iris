import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "fs";
import { join } from "path";
import { spawnSync } from "child_process";

const RAW = "/tmp/promo-raw";
const OUT = "/workspace/artifacts";
mkdirSync(RAW, { recursive: true });
mkdirSync(OUT, { recursive: true });

async function capture(name, seconds, fn) {
  const dir = join(RAW, name);
  spawnSync("rm", ["-rf", dir]);
  mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--autoplay-policy=no-user-gesture-required"],
  });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  const cdp = await page.context().newCDPSession(page);
  let n = 0;
  cdp.on("Page.screencastFrame", async (f) => {
    const i = String(++n).padStart(5, "0");
    writeFileSync(join(dir, i + ".jpg"), Buffer.from(f.data, "base64"));
    try {
      await cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId });
    } catch {}
  });
  await page.goto("http://127.0.0.1:8080/", { waitUntil: "domcontentloaded", timeout: 25000 });
  await page.waitForFunction(() => window.__controlsTest, { timeout: 18000 });
  await cdp.send("Page.startScreencast", {
    format: "jpeg",
    quality: 72,
    maxWidth: 1280,
    maxHeight: 720,
    everyNthFrame: 1,
  });
  await fn(page);
  const t0 = Date.now();
  while (Date.now() - t0 < seconds * 1000) await page.waitForTimeout(80);
  try {
    await cdp.send("Page.stopScreencast");
  } catch {}
  await page.waitForTimeout(250);
  await browser.close();
  const dest = join(OUT, "take-" + name + ".mp4");
  const r = spawnSync(
    "ffmpeg",
    ["-y", "-framerate", "20", "-i", join(dir, "%05d.jpg"), "-vf", "scale=1280:720", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "19", dest],
    { encoding: "utf8" },
  );
  if (r.status !== 0) console.log(name, "ffmpeg err", r.stderr.slice(-500));
  else console.log(name, "frames", n, dest);
}

await capture("title", 4, async () => {});
await capture("menu", 3.2, async (page) => {
  await page.keyboard.press("Space");
  await page.waitForSelector(".menu-card", { timeout: 8000 });
});
await capture("gp", 16, async (page) => {
  await page.keyboard.press("Space");
  await page.waitForSelector(".menu-card", { timeout: 8000 });
  await page.getByRole("button", { name: /Grand Prix/i }).click();
  await page.getByRole("button", { name: /Start cup/i }).click();
  await page.keyboard.down("w");
  await page.waitForFunction(() => window.__controlsTest?.getMode?.() === "race", { timeout: 9000 });
  await page.waitForTimeout(1800);
  await page.evaluate(() => window.__controlsTest.giveItem("laser"));
  await page.keyboard.press("Space");
  await page.waitForTimeout(1200);
  await page.evaluate(() => window.__controlsTest.giveItem("magnet"));
  await page.keyboard.press("Space");
  await page.waitForTimeout(1200);
  await page.evaluate(() => window.__controlsTest.giveItem("bone"));
  await page.keyboard.press("Space");
});
await capture("trial", 12, async (page) => {
  await page.keyboard.press("Space");
  await page.waitForSelector(".menu-card", { timeout: 8000 });
  await page.getByRole("button", { name: /Time Trial/i }).click();
  await page.getByRole("button", { name: /Start trial/i }).click();
  await page.keyboard.down("w");
  await page.waitForFunction(() => window.__controlsTest?.getMode?.() === "race", { timeout: 9000 });
});
await capture("coins", 12, async (page) => {
  await page.keyboard.press("Space");
  await page.waitForSelector(".menu-card", { timeout: 8000 });
  await page.getByRole("button", { name: /Coin Hunt/i }).click();
  await page.getByRole("button", { name: /Start hunt/i }).click();
  await page.keyboard.down("w");
  await page.waitForFunction(() => window.__controlsTest?.getMode?.() === "race", { timeout: 9000 });
});
console.log("takes done");
