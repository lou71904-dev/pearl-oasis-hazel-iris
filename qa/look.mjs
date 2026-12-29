import { chromium } from "playwright";
const browser = await chromium.launch({ args: ["--ignore-gpu-blocklist", "--use-angle=default"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
const errs = [];
page.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 400)); });
page.on("pageerror", (e) => errs.push("PAGE " + String(e).slice(0, 400)));
await page.goto("http://127.0.0.1:8080/", { waitUntil: "domcontentloaded", timeout: 30000 });
await page.waitForTimeout(1200);
await page.screenshot({ path: "/workspace/screenshots/now-menu-dpr2.png" });
const info = await page.evaluate(() => {
  const c = document.querySelector("canvas");
  return {
    dpr: devicePixelRatio,
    inner: [innerWidth, innerHeight],
    canvas: c ? { w: c.width, h: c.height, cw: c.clientWidth, ch: c.clientHeight } : null,
    body: document.body.innerText.replace(/\s+/g, " ").slice(0, 500),
  };
});
console.log("MENU", JSON.stringify(info));
const cont = page.locator("text=/continue/i").first();
if (await cont.count()) await cont.click({ force: true }).catch(() => {});
else await page.keyboard.press("Space");
await page.waitForTimeout(900);
await page.screenshot({ path: "/workspace/screenshots/now-open-dpr2.png" });
const info2 = await page.evaluate(() => {
  const canvases = [...document.querySelectorAll("canvas")].map((c) => ({ w: c.width, h: c.height, cw: Math.round(c.clientWidth), ch: Math.round(c.clientHeight) }));
  return { canvases, text: document.body.innerText.replace(/\s+/g, " ").slice(0, 600) };
});
console.log("OPEN", JSON.stringify(info2));
console.log("ERRS", JSON.stringify(errs.slice(0, 15)));
await browser.close();
