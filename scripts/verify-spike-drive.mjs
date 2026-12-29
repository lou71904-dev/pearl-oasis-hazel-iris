import { chromium } from "playwright";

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
  if (/\/spike\/|spike3d|buildKenney|ship-dogelon|GLTFLoader/.test(u)) {
    reqs.push({ url: u.replace(/^https?:\/\/[^/]+/, ""), status: res.status() });
  }
});

await page.goto(url, { waitUntil: "networkidle", timeout: 45000 });
await page.waitForTimeout(500);
const press = page.getByText(/Press space|Tap to continue/i);
if (await press.count()) await press.click({ force: true });
else await page.keyboard.press("Space");
await page.waitForTimeout(500);
await page.getByRole("button", { name: /3D Spike/i }).click();
await page.waitForTimeout(1800);
await page.screenshot({ path: `${outDir}/spike-drive-00-idle.png` });

await page.keyboard.down("KeyW");
await page.waitForTimeout(2200);
await page.screenshot({ path: `${outDir}/spike-drive-01-accel.png` });
await page.keyboard.down("Space");
await page.waitForTimeout(700);
await page.screenshot({ path: `${outDir}/spike-drive-02-boost.png` });
await page.keyboard.up("Space");
await page.keyboard.up("KeyW");

const hud = await page.locator("text=/3D SPIKE/i").first().textContent().catch(() => null);
const canvases = await page.locator("canvas").count();

console.log(JSON.stringify({
  hud,
  canvases,
  reqs,
  failed: failed.filter((f) => /spike|kenney|three|ship/i.test(f.url)),
  consoleErrors,
  pageErrors,
}, null, 2));
await browser.close();
process.exit(pageErrors.length ? 2 : 0);
