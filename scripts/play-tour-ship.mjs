#!/usr/bin/env node
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
mkdirSync('/workspace/screenshots', { recursive: true });

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const issues = [];
const notes = [];

const browser = await chromium.launch({ headless: true, args: ['--use-gl=angle'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const logs = [];
page.on('pageerror', (e) => logs.push('pageerror ' + e));
page.on('console', (m) => {
  if (m.type() === 'error') logs.push('console ' + m.text().slice(0, 240));
});

await page.goto('http://127.0.0.1:8080/', { waitUntil: 'networkidle', timeout: 30000 });
await page.waitForTimeout(1800);
const tourBtn = page.locator('#tourBtn');
if (!(await tourBtn.count())) issues.push('Tour button missing');
await tourBtn.click({ force: true });
await page.waitForFunction(() => globalThis.__tourGltf === 'ok' || globalThis.__tourGltf === 'sprite', { timeout: 15000 });
await page.waitForTimeout(900);
const status = await page.evaluate(() => globalThis.__tourGltf);
notes.push('load=' + status);
if (status !== 'ok' && status !== 'sprite') issues.push('Tour ship did not load, status=' + status);

await page.waitForTimeout(400);
await page.screenshot({ path: '/workspace/screenshots/tour-test-start.png' });

await page.evaluate(() => window.__controlsTest?.setKeys(['KeyW']));
await page.waitForTimeout(1100);
const y0 = await page.evaluate(() => window.__controlsTest?.getYaw?.());
const s0 = await page.evaluate(() => window.__controlsTest?.getSpeed?.());
notes.push('speed=' + s0 + ' yaw0=' + y0);
if (!(s0 > 10)) issues.push('W did not add speed, speed=' + s0);

await page.evaluate(() => window.__controlsTest?.setKeys(['KeyW', 'KeyA']));
await page.waitForTimeout(650);
const yA = await page.evaluate(() => window.__controlsTest?.getYaw?.());
const dA = wrap(yA - y0);
notes.push('A Δyaw=' + dA.toFixed(3));
if (!(dA > 0.04)) issues.push('A did not yaw left Δ=' + dA.toFixed(3));
await page.screenshot({ path: '/workspace/screenshots/tour-test-A.png' });

await page.evaluate(() => window.__controlsTest?.setKeys(['KeyW', 'Space']));
await page.waitForTimeout(400);
const yB0 = await page.evaluate(() => window.__controlsTest?.getYaw?.());
await page.evaluate(() => window.__controlsTest?.setKeys(['KeyW', 'Space', 'KeyA']));
await page.waitForTimeout(600);
const yBA = await page.evaluate(() => window.__controlsTest?.getYaw?.());
const dBA = wrap(yBA - yB0);
notes.push('boost+A Δyaw=' + dBA.toFixed(3));
if (!(dBA > 0.04)) issues.push('boost+A did not yaw left Δ=' + dBA.toFixed(3));
await page.evaluate(() => window.__controlsTest?.setKeys(['KeyW', 'Space']));
await page.waitForTimeout(350);
const yB1 = await page.evaluate(() => window.__controlsTest?.getYaw?.());
await page.evaluate(() => window.__controlsTest?.setKeys(['KeyW', 'Space', 'KeyD']));
await page.waitForTimeout(600);
const yBD = await page.evaluate(() => window.__controlsTest?.getYaw?.());
const dBD = wrap(yBD - yB1);
notes.push('boost+D Δyaw=' + dBD.toFixed(3));
if (!(dBD < -0.04)) issues.push('boost+D did not yaw right Δ=' + dBD.toFixed(3));

// level out before testing D
await page.evaluate(() => window.__controlsTest?.setKeys(['KeyW']));
await page.waitForTimeout(1100);
const yLevel = await page.evaluate(() => window.__controlsTest?.getYaw?.());
const bLevel = await page.evaluate(() => window.__controlsTest?.getBank?.());
await page.evaluate(() => window.__controlsTest?.setKeys(['KeyW', 'KeyD']));
await page.waitForTimeout(1100);
const yD = await page.evaluate(() => window.__controlsTest?.getYaw?.());
const bD = await page.evaluate(() => window.__controlsTest?.getBank?.());
const dD = wrap(yD - yLevel);
notes.push('D Δyaw=' + dD.toFixed(3) + ' bank ' + Number(bLevel).toFixed(3) + '→' + Number(bD).toFixed(3));
if (!(dD < -0.04)) issues.push('D did not yaw right Δ=' + dD.toFixed(3));
await page.screenshot({ path: '/workspace/screenshots/tour-test-D.png' });

await page.evaluate(() => window.__controlsTest?.setKeys(['ArrowUp']));
await page.waitForTimeout(900);
const sArr = await page.evaluate(() => window.__controlsTest?.getSpeed?.());
notes.push('ArrowUp speed=' + sArr);
if (!(sArr > 8)) issues.push('ArrowUp did not add speed, speed=' + sArr);
const yArr0 = await page.evaluate(() => window.__controlsTest?.getYaw?.());
await page.evaluate(() => window.__controlsTest?.setKeys(['ArrowUp', 'ArrowLeft']));
await page.waitForTimeout(600);
const yArrA = await page.evaluate(() => window.__controlsTest?.getYaw?.());
const dArrA = wrap(yArrA - yArr0);
notes.push('ArrowLeft Δyaw=' + dArrA.toFixed(3));
if (!(dArrA > 0.04)) issues.push('ArrowLeft did not yaw left Δ=' + dArrA.toFixed(3));

await page.evaluate(() => window.__controlsTest?.setKeys(['ArrowUp']));
const tog = await page.evaluate(() => window.__controlsTest?.toggleBoost?.());
notes.push('boostToggle=' + tog);
const yT0 = await page.evaluate(() => window.__controlsTest?.getYaw?.());
await page.evaluate(() => window.__controlsTest?.setKeys(['ArrowUp', 'ArrowLeft']));
await page.waitForTimeout(600);
const yT1 = await page.evaluate(() => window.__controlsTest?.getYaw?.());
const dT = wrap(yT1 - yT0);
const boostOn = await page.evaluate(() => window.__controlsTest?.boosting?.());
notes.push('toggle+Up+Left Δyaw=' + dT.toFixed(3) + ' boosting=' + boostOn);
if (!boostOn) issues.push('boost toggle did not stay on without holding Space');
if (!(dT > 0.04)) issues.push('Up+Left with boost toggle did not yaw left Δ=' + dT.toFixed(3));
await page.evaluate(() => { if (window.__controlsTest?.boosting?.()) window.__controlsTest.toggleBoost(); });

await page.evaluate(() => window.__controlsTest?.setKeys(['KeyW']));
await page.waitForTimeout(900);
await page.screenshot({ path: '/workspace/screenshots/tour-test-fly.png' });

const yAlt0 = await page.evaluate(() => window.__controlsTest?.getY?.());
const p0 = await page.evaluate(() => window.__controlsTest?.getPitch?.());
await page.evaluate(() => window.__controlsTest?.setKeys(['KeyW', 'KeyR']));
await page.waitForTimeout(900);
const yAltR = await page.evaluate(() => window.__controlsTest?.getY?.());
const pR = await page.evaluate(() => window.__controlsTest?.getPitch?.());
notes.push('R climb Δy=' + (yAltR - yAlt0).toFixed(2) + ' pitch ' + Number(p0).toFixed(3) + '→' + Number(pR).toFixed(3));
if (!(pR > p0 + 0.12)) issues.push('R did not pitch up Δp=' + (pR - p0).toFixed(3));
if (!(yAltR > yAlt0 + 0.8)) issues.push('R did not climb Δy=' + (yAltR - yAlt0).toFixed(2));
await page.screenshot({ path: '/workspace/screenshots/tour-test-climb.png' });

await page.evaluate(() => window.__controlsTest?.setKeys(['KeyW', 'KeyF']));
await page.waitForTimeout(2000);
const yAltF = await page.evaluate(() => window.__controlsTest?.getY?.());
const pF = await page.evaluate(() => window.__controlsTest?.getPitch?.());
notes.push('F dive Δy=' + (yAltF - yAltR).toFixed(2) + ' pitch→' + Number(pF).toFixed(3));
if (!(pF < -0.2)) issues.push('F did not pitch down p=' + Number(pF).toFixed(3));
if (!(yAltF < yAltR - 2)) issues.push('F did not dive Δy=' + (yAltF - yAltR).toFixed(2));
await page.screenshot({ path: '/workspace/screenshots/tour-test-dive.png' });

await page.evaluate(() => window.__controlsTest?.setKeys(['KeyW']));
await page.keyboard.press('KeyC');
await page.waitForTimeout(200);
const cockpit = await page.evaluate(() => window.__controlsTest?.cockpit?.());
notes.push('cockpit=' + cockpit);
if (!cockpit) issues.push('C did not enter cockpit peek');
await page.screenshot({ path: '/workspace/screenshots/tour-test-cockpit.png' });
await page.waitForTimeout(3100);
const cockpitOff = await page.evaluate(() => window.__controlsTest?.cockpit?.());
if (cockpitOff) issues.push('Cockpit peek did not end');

await page.keyboard.press('KeyP');
await page.waitForTimeout(250);
const photo = await page.evaluate(() => window.__controlsTest?.photo?.());
const photoClass = await page.evaluate(() => document.querySelector('.mission-shell')?.classList.contains('tour-photo'));
notes.push('photo=' + photo + ' class=' + photoClass);
if (!photo || !photoClass) issues.push('P did not enter photo mode');
await page.screenshot({ path: '/workspace/screenshots/tour-test-photo.png' });
await page.keyboard.press('KeyP');
await page.waitForTimeout(150);

const climbBtn = await page.locator('#salvClimbBtn').count();
const diveBtn = await page.locator('#salvDiveBtn').count();
notes.push('touch climb/dive buttons=' + climbBtn + '/' + diveBtn);

const idleSp = await page.evaluate(async () => {
  window.__controlsTest?.setKeys([]);
  await new Promise((r) => setTimeout(r, 1100));
  return window.__controlsTest?.getSpeed?.();
});
notes.push('idleSpeed=' + idleSp);
if (idleSp > 3) issues.push('ship coasts without input speed=' + idleSp);

await page.evaluate(() => window.__controlsTest?.setKeys(['KeyW', 'KeyV']));
await page.waitForTimeout(300);
const locV = await page.evaluate(() => window.__controlsTest?.localCam?.());
const vOn = await page.evaluate(() => window.__controlsTest?.engineCam?.());
notes.push('V cam=' + vOn + ' local=' + JSON.stringify(locV));
if (!vOn) issues.push('V did not enter engine cam');
if (!(locV && locV.z > 5)) issues.push('engine cam not behind bells z=' + locV?.z);
await page.screenshot({ path: '/workspace/screenshots/tour-test-engine.png' });

await browser.close();
console.log(JSON.stringify({ issues, notes, logs: logs.slice(0, 16) }, null, 2));
if (issues.length) process.exit(1);
