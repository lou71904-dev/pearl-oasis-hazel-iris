#!/usr/bin/env node
/**
 * Regenerates public/vfx/plume-core.png + plume-soft.png
 * Neutral white radial falloff with true alpha (tinted in-engine).
 * Usage: node scripts/gen-plume-vfx.mjs
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(__dirname, "../public/vfx");

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const typeB = Buffer.from(type);
  const crcB = Buffer.alloc(4);
  crcB.writeUInt32BE(crc32(Buffer.concat([typeB, data])));
  return Buffer.concat([len, typeB, data, crcB]);
}
function writePNG(filePath, w, h, rgbaFn) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    const row = y * (w * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < w; x++) {
      const [r, g, b, a] = rgbaFn(x, y, w, h);
      const i = row + 1 + x * 4;
      raw[i] = r;
      raw[i + 1] = g;
      raw[i + 2] = b;
      raw[i + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  fs.writeFileSync(
    filePath,
    Buffer.concat([
      sig,
      chunk("IHDR", ihdr),
      chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  );
}

/**
 * Pass 2 (MK8 thrust + drift MT colors): textures are NEUTRAL WHITE luminance
 * falloff with true alpha, so spike3d.ts can tint them exactly per tier
 * (idle warm / boost gold / drift gray / blue / orange) via material colour.
 *  - plume-core.png: tight white-hot disc (nozzle mouth + spark points)
 *  - plume-soft.png: wide soft round bloom (nozzle heat glow)
 */
function softGlow(x, y, w, h, mode) {
  const cx = (w - 1) / 2;
  const cy = (h - 1) / 2;
  const dx = (x - cx) / (w / 2);
  const dy = (y - cy) / (h / 2);
  const rr = Math.sqrt(dx * dx + dy * dy);
  const t = Math.max(0, 1 - rr);
  let a;
  if (mode === "core") {
    // hot plateau + quick falloff
    a = Math.min(1, Math.pow(t, 2.2) * 1.6);
  } else {
    // wide gaussian-ish bloom
    a = Math.pow(t, 2.6) * 0.95;
  }
  const lum = Math.round(255 * (0.86 + 0.14 * Math.pow(t, 0.5)));
  return [lum, lum, lum, Math.round(255 * a)];
}

fs.mkdirSync(outDir, { recursive: true });
writePNG(path.join(outDir, "plume-core.png"), 64, 64, (x, y, w, h) =>
  softGlow(x, y, w, h, "core"),
);
writePNG(path.join(outDir, "plume-soft.png"), 128, 128, (x, y, w, h) =>
  softGlow(x, y, w, h, "soft"),
);
console.log("Wrote", outDir + "/plume-core.png", "+ plume-soft.png");
