import { chromium } from "playwright";
const browser = await chromium.launch({
  executablePath: "/opt/pw-browsers/chromium-1234/chrome-linux64/chrome",
  headless: true,
  args: ["--no-sandbox"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));
await page.goto("http://127.0.0.1:8080/?spikeDebug", { waitUntil: "networkidle" });
await page.keyboard.press("Space");
await page.waitForTimeout(300);
await page.locator("[data-view=spike]").click();
await page.locator("[data-mode=gp]").click();
await page.locator("[data-start]").click();
await page.waitForTimeout(700);
const report = await page.evaluate(() => {
  const d = window.__spikeDebug;
  const deg = (a) => {
    let x = (a * 180) / Math.PI;
    while (x > 180) x -= 360;
    while (x < -180) x += 360;
    return x;
  };
  d.setNoFinish(true);
  for (let i = 0; i < 50; i++) d.stepFixed(50);
  const snap = () => {
    const s = d.driveState();
    const road = d.frameAt(s.tParam);
    const roadYaw = Math.atan2(road.tangent[0], road.tangent[1]);
    return {
      sp: +s.speed.toFixed(1),
      lat: +s.lateral.toFixed(2),
      zone: s.g?.zone,
      dH: +deg(s.heading - roadYaw).toFixed(1),
      ship: +deg(s.heading).toFixed(1),
      road: +deg(roadYaw).toFixed(1),
    };
  };
  const c = d.course();
  const sweepT = c.corners[0].s0 / c.trackLength + 0.02;
  const run = (label, t, input, ms) => {
    d.warpToT(t, 0, 0);
    d.setSpeed(24);
    d.setInput(input);
    const h0 = d.driveState().heading;
    const r0 = (() => { const f = d.frameAt(t); return Math.atan2(f.tangent[0], f.tangent[1]); })();
    const marks = [];
    for (let i = 0; i < ms / 50; i++) {
      d.stepFixed(50);
      if (i === 8 || i === ms / 50 - 1) {
        const s = snap();
        marks.push({ s: +((i + 1) * 0.05).toFixed(2), ...s, turned: +deg(d.driveState().heading - h0).toFixed(1), roadTurned: +deg(Math.atan2(d.frameAt(d.driveState().tParam).tangent[0], d.frameAt(d.driveState().tParam).tangent[1]) - r0).toFixed(1) });
      }
    }
    d.setInput(null);
    return { label, marks };
  };
  const coast = run("corner throttle only", sweepT, { accel: true }, 1400);
  const dodge = run("full left straight", 0.03, { accel: true, left: true }, 800);
  const rows = d.pickups().rows;
  const before = d.pickups().boxes;
  d.warpToT(rows[0].t, rows[0].offsets[1] ?? rows[0].offsets[0], 0);
  d.setSpeed(18);
  d.setInput({ accel: true });
  for (let i = 0; i < 10; i++) d.stepFixed(50);
  const box = { before, after: d.pickups().boxes };
  d.setInput(null);
  const rs0 = d.driveState().rs.freshHits;
  const riv = d.rivals();
  let bump = { n: riv.length };
  if (riv[2]) {
    d.warpToT(riv[2].progress % 1, riv[2].lateral, 0);
    d.setSpeed(22);
    d.setInput({ accel: true, right: true });
    for (let i = 0; i < 16; i++) d.stepFixed(50);
    bump = { n: riv.length, fresh: d.driveState().rs.freshHits - rs0, sfx: d.driveState().rs.bumpSfx };
  }
  d.setInput(null);
  return { coast, dodge, box, bump };
});
console.log("errs", errs);
console.log(JSON.stringify(report, null, 2));
await browser.close();
