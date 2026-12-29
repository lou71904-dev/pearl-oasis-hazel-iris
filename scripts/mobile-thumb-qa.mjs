/**
 * Local QA for 3D Spike landscape thumb controls. Preview only.
 * Phone landscape: DRIFT + slide-to-steer, no old button cluster.
 * Portrait: rotate prompt. Desktop: pad hidden.
 */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const URL = "http://127.0.0.1:8080/";
const out = [];
const note = (id, ok, extra = {}) => {
  out.push({ id, ok: !!ok, ...extra });
  console.log(`${ok ? "ok" : "FAIL"}  ${id}${extra && Object.keys(extra).length ? " " + JSON.stringify(extra) : ""}`);
};
mkdirSync("/workspace/screenshots", { recursive: true });

const browser = await chromium.launch({ args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader"] });

const iphone = {
  isMobile: true,
  hasTouch: true,
  userAgent:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
};

async function openSpike(page) {
  await page.goto(URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForTimeout(2500);
  for (let i = 0; i < 4; i++) {
    const title = page.locator("button").filter({ hasText: /Tap to continue|Press space/i }).first();
    if (await title.count()) await title.click({ force: true, timeout: 4000 }).catch(() => {});
    if (await page.locator("[data-view=spike]").count()) break;
    await page.waitForTimeout(700);
  }
  await page.locator("[data-view=spike]").evaluate((el) => el.click());
  await page.waitForTimeout(150);
  await page.locator("[data-start]").evaluate((el) => el.click());
  await page.waitForSelector("[data-touch-controls]", { state: "attached", timeout: 20000 });
}

function readPad() {
  const root = document.querySelector("[data-touch-controls]");
  const drift = document.querySelector("[data-ctl=drift]");
  const steer = document.querySelector("[data-ctl=steer]");
  const gear = document.querySelector(".stc-gear");
  const rotate = document.querySelector("[data-rotate-prompt]");
  const item = document.querySelector("[data-hud=item]");
  const oldBtn = document.querySelector("[data-touch-btn]");
  const hint = document.querySelector(".stc-hint");
  const rs = root?.getBoundingClientRect();
  const ir = item?.getBoundingClientRect();
  const dr = drift?.getBoundingClientRect();
  let speedBox = null;
  let speedJustify = null;
  for (const el of document.querySelectorAll("p,span,div")) {
    if (el.childElementCount !== 0) continue;
    if ((el.textContent || "").trim().toLowerCase() !== "speed") continue;
    const plate = el.parentElement;
    const host = plate?.parentElement;
    speedBox = plate?.getBoundingClientRect() ?? null;
    speedJustify = host ? getComputedStyle(host).justifyContent : null;
    break;
  }
  const keys = window.__driveFeelAutoDrift?.keys;
  return {
    rootDisplay: root ? getComputedStyle(root).display : null,
    drift: drift?.textContent?.trim() ?? null,
    driftBox: dr ? { x: dr.x, y: dr.y, w: dr.width, h: dr.height } : null,
    hint: hint?.textContent ?? null,
    gear: !!gear,
    rotateOn: rotate?.classList.contains("is-on") ?? false,
    oldCluster: !!oldBtn,
    item: ir && ir.width ? { x: ir.x, y: ir.y, w: ir.width, h: ir.height } : null,
    view: { w: window.innerWidth, h: window.innerHeight },
    rootBox: rs ? { w: rs.width, h: rs.height } : null,
    speedBox: speedBox ? { x: speedBox.x, y: speedBox.y, w: speedBox.width, h: speedBox.height } : null,
    speedJustify,
    coarse: window.matchMedia("(pointer: coarse)").matches,
    touches: navigator.maxTouchPoints,
    keys: keys ? { accel: !!keys.accel, left: !!keys.left, right: !!keys.right, drift: !!keys.drift, brake: !!keys.brake } : null,
    countdown: root?.dataset.countdown ?? null,
    faded: root?.dataset.faded ?? null,
    pageErr: null,
  };
}

async function slide(page, x0, y0, x1, y1) {
  return page.evaluate(({ x0, y0, x1, y1 }) => {
    const fire = (type, x, y, phase) => {
      const target = document.elementFromPoint(x, y) || document.body;
      const touch = new Touch({ identifier: 3, target, clientX: x, clientY: y, pageX: x, pageY: y, screenX: x, screenY: y, radiusX: 8, radiusY: 8, force: 1 });
      const ev = new TouchEvent(type, {
        bubbles: true,
        cancelable: true,
        composed: true,
        touches: phase === "end" ? [] : [touch],
        targetTouches: phase === "end" ? [] : [touch],
        changedTouches: [touch],
      });
      target.dispatchEvent(ev);
      return target.className?.toString?.() || target.tagName;
    };
    const startT = fire("touchstart", x0, y0, "start");
    const moveT = fire("touchmove", x1, y1, "move");
    const keys = window.__driveFeelAutoDrift?.keys;
    const mid = { accel: !!keys?.accel, left: !!keys?.left, right: !!keys?.right, drift: !!keys?.drift, axis: window.__spikeSteerAxis ?? null };
    fire("touchend", x1, y1, "end");
    const after = { accel: !!keys?.accel, left: !!keys?.left, right: !!keys?.right };
    return { startT, moveT, mid, after };
  }, { x0, y0, x1, y1 });
}

const errors = [];
const landCtx = await browser.newContext({ ...iphone, viewport: { width: 844, height: 390 } });
const land = await landCtx.newPage();
land.on("pageerror", (e) => errors.push("land:" + e.message));
try {
  await openSpike(land);
  await land.waitForTimeout(800);
  const pad = await land.evaluate(readPad);
  note("land-drift", pad.drift === "DRIFT" && pad.rootDisplay === "block", { drift: pad.drift, display: pad.rootDisplay });
  note("land-hint", (pad.hint || "").includes("slide to steer"), { hint: pad.hint });
  note("land-gear", pad.gear);
  note("land-no-rotate", !pad.rotateOn);
  note("land-no-old-cluster", !pad.oldCluster);
  note("land-item-top", !!pad.item && pad.item.y < 120 && pad.item.x < 420, { item: pad.item });
  note("land-drift-bottom-right", !!pad.driftBox && pad.driftBox.x > 600 && pad.driftBox.y > 200, { driftBox: pad.driftBox });
  const speed = await land.evaluate(() => {
    const ms = document.querySelector("[data-hud=mspeed]");
    const time = document.querySelector("[data-hud=time]");
    const brake = document.querySelector("[data-ctl=brake]");
    const r = ms?.getBoundingClientRect();
    const t = time?.getBoundingClientRect();
    const b = brake?.getBoundingClientRect();
    const src = [...document.querySelectorAll("p")].find((p) => p.textContent === "Speed")?.parentElement;
    const sr = src?.getBoundingClientRect();
    const shown = !!(r && getComputedStyle(ms).display !== "none" && r.width > 0);
    return {
      mspeed: shown ? { x: r.x, y: r.y, w: r.width, h: r.height } : null,
      underTime: !!(shown && t && r.top >= t.bottom - 8),
      src: sr && sr.width ? { x: sr.x, y: sr.y, w: sr.width, h: sr.height, hidden: getComputedStyle(src).visibility === "hidden" } : null,
      brake: b && b.width ? { x: b.x, y: b.y, w: b.width, h: b.height, text: brake.textContent } : null,
    };
  });
  const speedClear = (speed.mspeed && speed.underTime && speed.mspeed.x > 480) || (speed.src && !speed.src.hidden && speed.src.y < 220 && speed.src.x > 480);
  note("land-speed-under-time", speedClear, speed);
  note("land-brake", !!speed.brake && speed.brake.x > 560 && speed.brake.text === "BRAKE", { brake: speed.brake });
  const steer = await land.evaluate(() => {
    const z = document.querySelector("[data-ctl=steer]")?.getBoundingClientRect();
    return z ? { x: z.x + 40, y: z.y + z.height * 0.55, w: z.width, h: z.height } : null;
  });
  const slid = steer ? await slide(land, steer.x, steer.y, steer.x + 90, steer.y) : null;
  note("steer-right", !!slid && slid.mid.right && !slid.mid.left && slid.mid.axis > 0.5 && slid.after.right === false, { slid, steer });
  const slidL = steer ? await slide(land, steer.x + 140, steer.y, steer.x + 20, steer.y) : null;
  note("steer-left", !!slidL && slidL.mid.left && !slidL.mid.right, { slidL });
  note("steer-is-gas", !!slid && slid.mid.accel === true && slid.after.accel === false);
  const driftAt = pad.driftBox ? { x: pad.driftBox.x + pad.driftBox.w / 2, y: pad.driftBox.y + pad.driftBox.h / 2 } : null;
  const held = driftAt
    ? await land.evaluate(({ x, y }) => {
        const target = document.elementFromPoint(x, y) || document.body;
        const touch = new Touch({ identifier: 9, target, clientX: x, clientY: y, pageX: x, pageY: y, screenX: x, screenY: y });
        target.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, cancelable: true, touches: [touch], targetTouches: [touch], changedTouches: [touch] }));
        const keys = window.__driveFeelAutoDrift?.keys;
        const mid = { drift: !!keys?.drift, accel: !!keys?.accel, on: document.querySelector("[data-ctl=drift]")?.classList.contains("is-on") };
        target.dispatchEvent(new TouchEvent("touchend", { bubbles: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [touch] }));
        const keys2 = window.__driveFeelAutoDrift?.keys;
        return { mid, after: !!keys2?.drift, target: target.getAttribute?.("data-ctl") || target.className };
      }, driftAt)
    : null;
  note("drift-hold", !!held && held.mid.drift === true && held.after === false, { held });
  await land.screenshot({ path: "/workspace/screenshots/thumb-landscape.png" });
} catch (e) {
  note("land-threw", false, { error: String(e).slice(0, 400) });
}

const portCtx = await browser.newContext({ ...iphone, viewport: { width: 390, height: 844 } });
const port = await portCtx.newPage();
port.on("pageerror", (e) => errors.push("port:" + e.message));
try {
  await openSpike(port);
  await port.waitForTimeout(400);
  const pad = await port.evaluate(readPad);
  note("portrait-rotate", pad.rotateOn === true && pad.rootDisplay === "none", { rotateOn: pad.rotateOn, display: pad.rootDisplay });
  await port.screenshot({ path: "/workspace/screenshots/thumb-portrait.png" });
} catch (e) {
  note("port-threw", false, { error: String(e).slice(0, 400) });
}

const desk = await browser.newPage({ viewport: { width: 1280, height: 720 } });
desk.on("pageerror", (e) => errors.push("desk:" + e.message));
try {
  await openSpike(desk);
  await desk.waitForTimeout(400);
  const pad = await desk.evaluate(readPad);
  note("desktop-hidden", pad.rootDisplay === "none" && pad.rotateOn === false, { display: pad.rootDisplay, rotate: pad.rotateOn, coarse: pad.coarse, touches: pad.touches });
  note("desktop-item-bottom", !!pad.item && pad.item.y > 500, { item: pad.item });
} catch (e) {
  note("desk-threw", false, { error: String(e).slice(0, 400) });
}

note("no-pageerror", errors.length === 0, { errors: errors.slice(0, 6) });
const failed = out.filter((x) => !x.ok);
console.log(JSON.stringify({ failed: failed.length, total: out.length }, null, 2));
await browser.close();
process.exit(failed.length ? 1 : 0);
