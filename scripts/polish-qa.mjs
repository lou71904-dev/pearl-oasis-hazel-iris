import { chromium } from "playwright";

const errors = [];
const notes = [];
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on("pageerror", (e) => errors.push("page:" + e.message));
page.on("console", (m) => {
  if (m.type() === "error") errors.push("console:" + m.text());
});

const st = () => page.evaluate(() => window.__controlsTest?.getState?.() ?? null);
const waitMode = async (want, ms = 8000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const m = await page.evaluate(() => window.__controlsTest?.getMode?.());
    if (m === want) return true;
    await page.waitForTimeout(40);
  }
  return false;
};

await page.goto("http://127.0.0.1:8080/", { waitUntil: "networkidle" });
await page.waitForTimeout(800);
await page.screenshot({ path: "/workspace/screenshots/pol-01-title.png" });
notes.push({ step: "title", mode: await page.evaluate(() => window.__controlsTest?.getMode?.()) });

const press = page.getByText(/Press space to continue/i);
if (await press.isVisible().catch(() => false)) {
  await page.keyboard.press("Space");
  await page.waitForTimeout(400);
}
await page.screenshot({ path: "/workspace/screenshots/pol-02-menu.png" });

const play = page.getByRole("button", { name: /Start (race|trial|hunt)/i });
notes.push({ step: "menu", play: await play.isVisible() });
await play.click();
const raced = (await waitMode("countdown", 4000)) || (await waitMode("race", 4000));
notes.push({ step: "started", raced, mode: await page.evaluate(() => window.__controlsTest?.getMode?.()) });
await page.waitForTimeout(3500);
await page.evaluate(() => window.__controlsTest?.setKeys?.(["KeyW"]));
await page.waitForTimeout(600);
const withW = await st();
notes.push({ step: "w-accel", speed: withW?.speed, ok: (withW?.speed ?? 0) > 400 });
await page.screenshot({ path: "/workspace/screenshots/pol-03-race.png" });

await page.evaluate(() => {
  window.__controlsTest.setX(0);
  window.__controlsTest.setKeys(["KeyA", "KeyW"]);
});
await page.waitForTimeout(400);
const left = await st();
await page.evaluate(() => {
  window.__controlsTest.setX(0);
  window.__controlsTest.setKeys(["KeyD", "KeyW"]);
});
await page.waitForTimeout(400);
const right = await st();
notes.push({
  step: "steer",
  left: { x: left?.x, yaw: left?.heading },
  right: { x: right?.x, yaw: right?.heading },
  aLeft: (left?.x ?? 0) < -0.02 || (left?.heading ?? 0) > 0.05,
  dRight: (right?.x ?? 0) > 0.02 || (right?.heading ?? 0) < -0.05,
});
await page.screenshot({ path: "/workspace/screenshots/pol-04-steer.png" });

await page.evaluate(() => window.__controlsTest.setKeys(["KeyW"]));
await page.waitForTimeout(200);
const pack = await page.evaluate(() => window.__controlsTest?.pack?.());
notes.push({ step: "pack", n: pack?.length, ids: pack?.map((p) => p.id) });

await page.evaluate(() => window.__controlsTest.setCoins(100));
const beforeItem = await st();
await page.evaluate(() => window.__controlsTest.hit("item"));
await page.waitForTimeout(50);
const afterItem = await st();
const lostItem = (beforeItem?.coins ?? 0) - (afterItem?.coins ?? 0);
notes.push({
  step: "item-hit-coins",
  before: beforeItem?.coins,
  after: afterItem?.coins,
  lost: lostItem,
  ok: lostItem >= 30 && lostItem <= 60 && (afterItem?.coins ?? 0) > 0,
});

await page.evaluate(() => window.__controlsTest.setCoins(100));
const beforeMet = await st();
await page.evaluate(() => window.__controlsTest.hit("meteor"));
await page.waitForTimeout(50);
const afterMet = await st();
notes.push({
  step: "meteor-wipe",
  before: beforeMet?.coins,
  after: afterMet?.coins,
  ok: (afterMet?.coins ?? 99) === 0,
});

await page.evaluate(() => {
  window.__controlsTest.setX(0);
  window.__controlsTest.setKeys(["KeyW"]);
  window.__controlsTest.giveItem("slick");
});
const x0 = (await st())?.x;
await page.keyboard.press("Space");
await page.waitForTimeout(250);
const afterSlick = await st();
notes.push({
  step: "slick-no-self",
  x0,
  spin: afterSlick?.announcement,
  falling: afterSlick?.falling,
  ok: (afterSlick?.falling ?? 0) === 0 && !(afterSlick?.announcement || "").includes("coins"),
});
await page.screenshot({ path: "/workspace/screenshots/pol-05-slick.png" });

await page.evaluate(() => {
  window.__controlsTest.setX(0);
  window.__controlsTest.setKeys(["KeyW"]);
});
await page.waitForTimeout(1300);
await page.evaluate(() => window.__controlsTest.giveItem("star"));
await page.keyboard.press("Space");
await page.waitForTimeout(150);
const star = await st();
notes.push({
  step: "star-hyper",
  hyper: star?.hyper,
  speed: star?.speed,
  ok: !!star?.hyper && (star?.speed ?? 0) > 1000,
});
await page.screenshot({ path: "/workspace/screenshots/pol-06-star.png" });

await page.evaluate(() => {
  window.__controlsTest.giveItem("missile");
});
await page.keyboard.press("Space");
await page.waitForTimeout(180);
await page.screenshot({ path: "/workspace/screenshots/pol-07-missile.png" });
await page.evaluate(() => window.__controlsTest.giveItem("comet"));
await page.keyboard.press("Space");
await page.waitForTimeout(180);
await page.screenshot({ path: "/workspace/screenshots/pol-08-comet.png" });

await page.evaluate(() => window.__controlsTest.finish());
const fin = await waitMode("results", 4000);
await page.screenshot({ path: "/workspace/screenshots/pol-09-results.png" });
notes.push({ step: "finish-results", fin, mode: await page.evaluate(() => window.__controlsTest?.getMode?.()) });

const hud = await page.evaluate(() => document.body.innerText);
notes.push({
  step: "copy",
  itemSome: /item hits take some coins/i.test(hud) || /Item hits take some/i.test(hud),
});

console.log(JSON.stringify({ errors, notes }, null, 2));
await browser.close();
process.exit(errors.length ? 1 : 0);
