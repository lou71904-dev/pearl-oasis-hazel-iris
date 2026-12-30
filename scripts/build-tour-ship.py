#!/usr/bin/env python3
"""Procedural Dogelon courier GLB. +Z nose, -Z engines, +Y dorsal, origin at CG."""
from __future__ import annotations

import json
import math
import os
import struct
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageEnhance

ROOT = Path("/workspace")
OUT = ROOT / "public" / "tour-ship.glb"
REF_TURN = ROOT / "attachments" / "8634.jpg"
REF_STILL = ROOT / "attachments" / "8630.jpg"
TEX_DIR = ROOT / "public" / "tour-ship-tex"


def pad4(b: bytes) -> bytes:
    n = (4 - (len(b) % 4)) % 4
    return b + (b" " if b[:1] == b"{" else b"\x00") * n


def v3(a, b):
    return (a[0] + b[0], a[1] + b[1], a[2] + b[2])


def scale(a, s):
    return (a[0] * s, a[1] * s, a[2] * s)


def sub(a, b):
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def cross(a, b):
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def norm(a):
    l = math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) or 1.0
    return (a[0] / l, a[1] / l, a[2] / l)


class Mesh:
    def __init__(self, name="mesh"):
        self.name = name
        self.pos = []
        self.nrm = []
        self.uv = []
        self.idx = []

    def add_tri(self, p0, p1, p2, uv0, uv1, uv2):
        n = norm(cross(sub(p1, p0), sub(p2, p0)))
        i = len(self.pos)
        for p, u in ((p0, uv0), (p1, uv1), (p2, uv2)):
            self.pos.append(p)
            self.nrm.append(n)
            self.uv.append(u)
        self.idx.extend((i, i + 1, i + 2))

    def add_quad(self, p00, p10, p11, p01, uv00, uv10, uv11, uv01):
        self.add_tri(p00, p10, p11, uv00, uv10, uv11)
        self.add_tri(p00, p11, p01, uv00, uv11, uv01)


def lathe(profile, segs, v0=0.0, v1=1.0, theta0=0.0, theta1=2 * math.pi, flip=False):
    m = Mesh("lathe")
    rings = len(profile)
    cols = segs + 1
    span = theta1 - theta0
    verts = []
    uvs = []
    for i, (z, r) in enumerate(profile):
        v = v0 + (v1 - v0) * (i / (rings - 1))
        for j in range(cols):
            t = j / segs
            th = theta0 + span * t
            x = r * math.sin(th)
            y = r * math.cos(th)
            verts.append((x, y, z))
            uvs.append((t, v))
    for i in range(rings - 1):
        for j in range(segs):
            a = i * cols + j
            b = a + 1
            c = a + cols
            d = c + 1
            if flip:
                m.add_quad(verts[a], verts[c], verts[d], verts[b], uvs[a], uvs[c], uvs[d], uvs[b])
            else:
                m.add_quad(verts[a], verts[b], verts[d], verts[c], uvs[a], uvs[b], uvs[d], uvs[c])
    return m


def box(cx, cy, cz, sx, sy, sz, rx=0, ry=0, rz=0):
    m = Mesh("box")
    hx, hy, hz = sx / 2, sy / 2, sz / 2
    corners = [
        (-hx, -hy, -hz),
        (hx, -hy, -hz),
        (hx, hy, -hz),
        (-hx, hy, -hz),
        (-hx, -hy, hz),
        (hx, -hy, hz),
        (hx, hy, hz),
        (-hx, hy, hz),
    ]
    cr, sr = math.cos(rx), math.sin(rx)
    cp, sp = math.cos(ry), math.sin(ry)
    cy_, sy_ = math.cos(rz), math.sin(rz)

    def rot(p):
        x, y, z = p
        y, z = y * cr - z * sr, y * sr + z * cr
        x, z = x * cp + z * sp, -x * sp + z * cp
        x, y = x * cy_ - y * sy_, x * sy_ + y * cy_
        return (x + cx, y + cy, z + cz)

    pts = [rot(p) for p in corners]
    faces = (
        (0, 1, 2, 3),
        (5, 4, 7, 6),
        (4, 0, 3, 7),
        (1, 5, 6, 2),
        (3, 2, 6, 7),
        (4, 5, 1, 0),
    )
    uvs = ((0, 0), (1, 0), (1, 1), (0, 1))
    for f in faces:
        m.add_quad(pts[f[0]], pts[f[1]], pts[f[2]], pts[f[3]], *uvs)
    return m


def cone(z0, z1, r0, r1, segs, cx=0.0, cy=0.0):
    m = Mesh("cone")
    cols = segs + 1
    rings = ((z0, r0), (z1, r1))
    verts = []
    uvs = []
    for i, (z, r) in enumerate(rings):
        for j in range(cols):
            t = j / segs
            th = t * 2 * math.pi
            verts.append((cx + r * math.sin(th), cy + r * math.cos(th), z))
            uvs.append((t, i))
    for j in range(segs):
        a, b, c, d = j, j + 1, j + cols, j + 1 + cols
        m.add_quad(verts[a], verts[b], verts[d], verts[c], uvs[a], uvs[b], uvs[d], uvs[c])
    # caps
    if r0 > 0.001:
        c0 = (cx, cy, z0)
        for j in range(segs):
            m.add_tri(c0, verts[j + 1], verts[j], (0.5, 0.5), uvs[j + 1], uvs[j])
    if r1 > 0.001:
        c1 = (cx, cy, z1)
        base = cols
        for j in range(segs):
            m.add_tri(c1, verts[base + j], verts[base + j + 1], (0.5, 0.5), uvs[base + j], uvs[base + j + 1])
    return m


def merge(meshes: list[Mesh]) -> Mesh:
    out = Mesh(meshes[0].name if meshes else "m")
    for m in meshes:
        base = len(out.pos)
        out.pos.extend(m.pos)
        out.nrm.extend(m.nrm)
        out.uv.extend(m.uv)
        out.idx.extend(i + base for i in m.idx)
    return out


def noise2(x, y):
    return math.sin(x * 12.9898 + y * 78.233) * 43758.5453 % 1


def draw_dogelon_face(size=512) -> Image.Image:
    """Clean painted Dogelon courier-mark — round skull, pricked ears, cream blaze."""
    s = size
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    cx, cy = s // 2, int(s * 0.56)
    r = int(s * 0.34)
    orange = (255, 107, 36, 255)
    deep = (232, 78, 18, 255)
    cream = (255, 236, 210, 255)
    ink = (28, 22, 18, 255)
    white = (255, 255, 255, 255)
    # ears
    ear_l = [(cx - int(r * 0.92), cy - int(r * 0.15)), (cx - int(r * 1.05), cy - int(r * 1.35)), (cx - int(r * 0.18), cy - int(r * 0.72))]
    ear_r = [(cx + int(r * 0.92), cy - int(r * 0.15)), (cx + int(r * 1.05), cy - int(r * 1.35)), (cx + int(r * 0.18), cy - int(r * 0.72))]
    d.polygon(ear_l, fill=orange)
    d.polygon(ear_r, fill=orange)
    d.polygon([
        (ear_l[0][0] + 10, ear_l[0][1] - 4),
        (ear_l[1][0] + 14, ear_l[1][1] + 18),
        (ear_l[2][0] - 4, ear_l[2][1] + 6),
    ], fill=cream)
    d.polygon([
        (ear_r[0][0] - 10, ear_r[0][1] - 4),
        (ear_r[1][0] - 14, ear_r[1][1] + 18),
        (ear_r[2][0] + 4, ear_r[2][1] + 6),
    ], fill=cream)
    # head
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=orange)
    # cream blaze / muzzle
    d.ellipse((cx - int(r * 0.62), cy - int(r * 0.08), cx + int(r * 0.62), cy + int(r * 0.92)), fill=cream)
    d.ellipse((cx - int(r * 0.28), cy - int(r * 0.85), cx + int(r * 0.28), cy - int(r * 0.05)), fill=cream)
    # brows
    d.ellipse((cx - int(r * 0.58), cy - int(r * 0.28), cx - int(r * 0.08), cy + int(r * 0.22)), fill=deep)
    d.ellipse((cx + int(r * 0.08), cy - int(r * 0.28), cx + int(r * 0.58), cy + int(r * 0.22)), fill=deep)
    # eyes
    for sx in (-1, 1):
        ex = cx + sx * int(r * 0.28)
        ey = cy - int(r * 0.02)
        d.ellipse((ex - 28, ey - 32, ex + 28, ey + 32), fill=ink)
        d.ellipse((ex - 10, ey - 18, ex + 6, ey - 2), fill=white)
    # nose + mouth
    d.ellipse((cx - 16, cy + int(r * 0.28), cx + 16, cy + int(r * 0.48)), fill=ink)
    d.arc((cx - int(r * 0.42), cy + int(r * 0.28), cx + int(r * 0.42), cy + int(r * 0.78)), 15, 165, fill=ink, width=7)
    return im


def make_hull_albedo(shiba: Image.Image, mars: Image.Image, w=2048, h=1024) -> Image.Image:
    im = Image.new("RGB", (w, h))
    px = im.load()
    for y in range(h):
        streak = 10 * math.sin(y * 0.17) + 6 * math.sin(y * 0.53)
        for x in range(w):
            n = 228 + streak + 8 * noise2(x * 0.04, y * 0.9) + 5 * noise2(x * 0.2, y * 0.05)
            weld = 14 if (y % 90 < 3) else 0
            n = max(170, min(250, n - weld))
            px[x, y] = (int(n), int(n + 1), int(n + 3))
    sw = int(w * 0.045)
    for xoff in list(range(0, sw)) + list(range(w - sw, w)):
        for y in range(h):
            r, g, b = px[xoff, y]
            t = 0.82
            px[xoff, y] = (
                int(r * (1 - t) + 255 * t),
                int(g * (1 - t) + 107 * t),
                int(b * (1 - t) + 36 * t),
            )
    face = shiba if shiba is not None and shiba.width > 24 else draw_dogelon_face(640)

    def paste_decal(dec, u, v, max_w, max_h):
        dec = dec.convert("RGBA")
        ratio = min(max_w / dec.width, max_h / dec.height)
        nw, nh = max(1, int(dec.width * ratio)), max(1, int(dec.height * ratio))
        dec = dec.resize((nw, nh), Image.Resampling.LANCZOS)
        x = int(u * w - nw / 2)
        y = int((1 - v) * h - nh / 2)
        for ox in (x - w, x, x + w):
            if ox + nw <= 0 or ox >= w:
                continue
            im.paste(dec, (ox, y), dec)

    # Roof (dorsal, aft) so the chase cam looking down-back can see it
    paste_decal(face, 0.22, 0.58, int(w * 0.30), int(h * 0.42))
    paste_decal(mars, 0.78, 0.50, int(w * 0.10), int(h * 0.18))
    for y in range(int(h * 0.18), int(h * 0.48)):
        for x in range(int(w * 0.88), int(w * 0.96)):
            r, g, b = px[x, y]
            cell = 18 if ((x // 8 + y // 8) % 2 == 0) else 0
            px[x, y] = (max(40, r // 4 + cell), max(48, g // 4 + cell + 8), max(70, b // 3 + cell + 22))
    return im.filter(ImageFilter.SMOOTH)


def make_tile_tex(w=1024, h=1024) -> Image.Image:
    im = Image.new("RGB", (w, h), (18, 18, 20))
    draw = ImageDraw.Draw(im)
    R = 28
    dy = int(R * 1.732)
    for row, y in enumerate(range(-R, h + R, dy)):
        ox = (R if row % 2 else 0)
        for x in range(-R, w + R, R * 2):
            cx, cy = x + ox, y
            pts = []
            for k in range(6):
                a = math.pi / 6 + k * math.pi / 3
                pts.append((cx + R * 0.92 * math.cos(a), cy + R * 0.92 * math.sin(a)))
            shade = 16 + int(10 * noise2(cx * 0.02, cy * 0.02))
            draw.polygon(pts, fill=(22 + shade, 20 + shade, 18 + shade), outline=(8, 8, 9))
    return im


def make_metal_tex(w=512, h=512, base=(70, 74, 80)) -> Image.Image:
    im = Image.new("RGB", (w, h))
    px = im.load()
    for y in range(h):
        for x in range(w):
            n = 12 * noise2(x * 0.15, y * 0.15)
            px[x, y] = (
                max(0, min(255, int(base[0] + n))),
                max(0, min(255, int(base[1] + n))),
                max(0, min(255, int(base[2] + n))),
            )
    return im


def extract_shiba(path: Path) -> Image.Image:
    """Pull the painted Dogelon face from 8634 mid-left side view."""
    im = Image.open(path).convert("RGBA")
    w, h = im.size
    cell = im.crop((int(w * 0.08), int(h * 0.36), int(w * 0.46), int(h * 0.62)))
    px = cell.load()
    cw, ch = cell.size
    keep = [[False] * cw for _ in range(ch)]
    for y in range(ch):
        for x in range(cw):
            r, g, b, a = px[x, y]
            if r > 235 and g > 235 and b > 235:
                continue
            steel = abs(r - g) < 18 and abs(g - b) < 22 and 90 < r < 210
            if steel:
                continue
            orange = r > 150 and g > 70 and g < 200 and b < 130 and r > b + 30
            cream = r > 200 and g > 160 and b > 90 and r >= g and g > b
            if orange or cream:
                keep[y][x] = True
    # eyes / nose: dark pixels inside dilated face
    dil = [row[:] for row in keep]
    for y in range(ch):
        for x in range(cw):
            if keep[y][x]:
                for dy in (-2, -1, 0, 1, 2):
                    for dx in (-2, -1, 0, 1, 2):
                        ny, nx = y + dy, x + dx
                        if 0 <= ny < ch and 0 <= nx < cw:
                            dil[ny][nx] = True
    for y in range(ch):
        for x in range(cw):
            if dil[y][x] and not keep[y][x]:
                r, g, b, a = px[x, y]
                if r < 90 and g < 80 and b < 80:
                    keep[y][x] = True
    seen = [[False] * cw for _ in range(ch)]
    best = []
    for y in range(ch):
        for x in range(cw):
            if not keep[y][x] or seen[y][x]:
                continue
            stack = [(x, y)]
            blob = []
            seen[y][x] = True
            while stack:
                cx, cy = stack.pop()
                blob.append((cx, cy))
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    nx, ny = cx + dx, cy + dy
                    if 0 <= nx < cw and 0 <= ny < ch and keep[ny][nx] and not seen[ny][nx]:
                        seen[ny][nx] = True
                        stack.append((nx, ny))
            if len(blob) > len(best):
                best = blob
    out = Image.new("RGBA", cell.size, (0, 0, 0, 0))
    op = out.load()
    for x, y in best:
        r, g, b, a = px[x, y]
        if abs(r - g) < 16 and abs(g - b) < 18 and r < 205:
            continue
        op[x, y] = (r, g, b, 255)
    bbox = out.getbbox()
    if bbox:
        out = out.crop(bbox)
    pad = 12
    canvas = Image.new("RGBA", (out.width + pad * 2, out.height + pad * 2), (0, 0, 0, 0))
    canvas.paste(out, (pad, pad), out)
    return canvas


def extract_mars(path: Path) -> Image.Image:
    im = Image.open(path).convert("RGBA")
    w, h = im.size
    cell = im.crop((int(w * 0.52), int(h * 0.36), int(w * 0.95), int(h * 0.64)))
    px = cell.load()
    cw, ch = cell.size
    out = Image.new("RGBA", cell.size, (0, 0, 0, 0))
    op = out.load()
    for y in range(ch):
        for x in range(cw):
            r, g, b, a = px[x, y]
            if r > 90 and r > g + 15 and r > b + 20 and g < 140:
                op[x, y] = (r, g, b, 255)
    bbox = out.getbbox()
    if bbox:
        out = out.crop(bbox)
    return out


def extract_shiba_still(path: Path) -> Image.Image:
    im = Image.open(path).convert("RGBA")
    w, h = im.size
    cell = im.crop((int(w * 0.30), int(h * 0.36), int(w * 0.48), int(h * 0.56)))
    px = cell.load()
    cw, ch = cell.size
    out = Image.new("RGBA", cell.size, (0, 0, 0, 0))
    op = out.load()
    mask = [[0] * cw for _ in range(ch)]
    for y in range(ch):
        for x in range(cw):
            r, g, b, a = px[x, y]
            steel = abs(r - g) < 22 and abs(g - b) < 26 and abs(r - b) < 28
            if steel:
                continue
            orange = r > 130 and g > 70 and r > b + 18 and g > b
            cream = r > 200 and g > 175 and b > 130 and r >= g
            ink = r < 70 and g < 60 and b < 55
            if orange or cream or ink:
                op[x, y] = (r, g, b, 255)
                mask[y][x] = 1
    # keep largest blob
    seen = [[False] * cw for _ in range(ch)]
    best = []
    for y in range(ch):
        for x in range(cw):
            if not mask[y][x] or seen[y][x]:
                continue
            stack = [(x, y)]
            blob = []
            seen[y][x] = True
            while stack:
                cx, cy = stack.pop()
                blob.append((cx, cy))
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    nx, ny = cx + dx, cy + dy
                    if 0 <= nx < cw and 0 <= ny < ch and mask[ny][nx] and not seen[ny][nx]:
                        seen[ny][nx] = True
                        stack.append((nx, ny))
            if len(blob) > len(best):
                best = blob
    cleaned = Image.new("RGBA", cell.size, (0, 0, 0, 0))
    cp = cleaned.load()
    keep = set(best)
    for x, y in keep:
        cp[x, y] = op[x, y]
    bbox = cleaned.getbbox()
    if bbox:
        cleaned = cleaned.crop(bbox)
    pad = 10
    canvas = Image.new("RGBA", (cleaned.width + pad * 2, cleaned.height + pad * 2), (0, 0, 0, 0))
    canvas.paste(cleaned, (pad, pad), cleaned)
    return canvas


def png_bytes(im: Image.Image) -> bytes:
    import io

    buf = io.BytesIO()
    im.save(buf, format="PNG", optimize=True)
    return buf.getvalue()


def build_geometry():
    # Nose +Z, engines -Z. Length ~5.2, origin mid-barrel.
    profile = [
        (2.60, 0.00),
        (2.42, 0.10),
        (2.18, 0.22),
        (1.85, 0.36),
        (1.40, 0.48),
        (0.85, 0.56),
        (0.20, 0.60),
        (-0.50, 0.64),
        (-1.20, 0.68),
        (-1.85, 0.71),
        (-2.25, 0.73),
        (-2.42, 0.72),
        (-2.52, 0.68),
    ]
    hull = lathe(profile, 64)
    # belly tiles: lower hemisphere, slightly offset
    tile_prof = [(z, r + 0.012) for z, r in profile[4:-1]]
    tiles = lathe(tile_prof, 48, theta0=math.pi * 0.55, theta1=math.pi * 1.45)

    # aft plug
    plug = cone(-2.50, -2.58, 0.68, 0.62, 48)
    # inner wells
    bells = []
    glow_pts = []
    tri = [(0.0, 0.18), (-0.20, -0.12), (0.20, -0.12)]
    for cx, cy in tri:
        bells.append(cone(-2.52, -2.92, 0.16, 0.13, 24, cx, cy))  # outer
        bells.append(cone(-2.58, -2.88, 0.11, 0.04, 20, cx, cy))  # inner throat
        glow_pts.append((cx, cy, -2.90))

    # grid fins — four lattice frames mid-aft
    fins = []
    for k, ang in enumerate((0.55, 2.59, -0.55, -2.59)):
        ca, sa = math.cos(ang), math.sin(ang)
        r = 0.78
        x, y = r * sa, r * ca
        # panel
        fins.append(box(x, y, -1.05, 0.04, 0.22, 0.38, rz=ang))
        # lattice bars
        for t in (-0.12, 0.0, 0.12):
            fins.append(box(x, y, -1.05 + t, 0.05, 0.20, 0.03, rz=ang))

    # orange winglets
    wings = []
    for side in (-1, 1):
        z0, z1 = -1.55, -2.35
        y = -0.12
        x0 = side * 0.70
        x1 = side * 1.18
        p0 = (x0, y, z0)
        p1 = (x1, y - 0.02, (z0 + z1) / 2)
        p2 = (x0, y, z1)
        p0u = (x0, y + 0.035, z0)
        p1u = (x1, y + 0.015, (z0 + z1) / 2)
        p2u = (x0, y + 0.035, z1)
        wm = Mesh("wing")
        wm.add_tri(p0, p1, p2, (0, 0), (1, 0.5), (0, 1))
        wm.add_tri(p0u, p2u, p1u, (0, 0), (0, 1), (1, 0.5))
        wm.add_quad(p0, p0u, p1u, p1, (0, 0), (0, 1), (1, 1), (1, 0))
        wm.add_quad(p1, p1u, p2u, p2, (0, 0), (0, 1), (1, 1), (1, 0))
        wm.add_quad(p2, p2u, p0u, p0, (0, 0), (0, 1), (1, 1), (1, 0))
        wings.append(wm)

    return {
        "hull": hull,
        "tiles": tiles,
        "plug": plug,
        "bells": merge(bells),
        "fins": merge(fins),
        "wings": merge(wings),
        "glow": glow_pts,
    }


def pack_glb(parts, images, materials):
    """parts: list of (mesh, material_index). images: list of png bytes."""
    bin_chunks = []
    buffer_views = []
    accessors = []
    gl_images = []
    textures = []
    gl_mats = []
    primitives = []

    def add_view(data: bytes, target=None):
        data = pad4(data)
        off = sum(len(c) for c in bin_chunks)
        bin_chunks.append(data)
        bv = {"buffer": 0, "byteOffset": off, "byteLength": len(data)}
        if target is not None:
            bv["target"] = target
        buffer_views.append(bv)
        return len(buffer_views) - 1

    def add_accessor(mesh_attr, component, count, raw, target, mn=None, mx=None):
        view = add_view(raw, target)
        acc = {
            "bufferView": view,
            "componentType": component,
            "count": count,
            "type": mesh_attr,
        }
        if mn is not None:
            acc["min"] = mn
            acc["max"] = mx
        accessors.append(acc)
        return len(accessors) - 1

    for png in images:
        view = add_view(png, None)
        gl_images.append({"mimeType": "image/png", "bufferView": view})
        textures.append({"source": len(gl_images) - 1, "sampler": 0})

    for spec in materials:
        mat = {
            "name": spec["name"],
            "pbrMetallicRoughness": {
                "baseColorFactor": spec.get("color", [1, 1, 1, 1]),
                "metallicFactor": spec.get("metal", 0.8),
                "roughnessFactor": spec.get("rough", 0.3),
            },
        }
        if "tex" in spec:
            mat["pbrMetallicRoughness"]["baseColorTexture"] = {"index": spec["tex"]}
        if spec.get("double"):
            mat["doubleSided"] = True
        gl_mats.append(mat)

    for mesh, mi in parts:
        nvert = len(mesh.pos)
        pos = b"".join(struct.pack("<3f", *p) for p in mesh.pos)
        nrm = b"".join(struct.pack("<3f", *p) for p in mesh.nrm)
        uv = b"".join(struct.pack("<2f", *p) for p in mesh.uv)
        # indices
        if nvert > 65535:
            ind = b"".join(struct.pack("<I", i) for i in mesh.idx)
            ctype = 5125
        else:
            ind = b"".join(struct.pack("<H", i) for i in mesh.idx)
            ctype = 5123
        xs = [p[0] for p in mesh.pos]
        ys = [p[1] for p in mesh.pos]
        zs = [p[2] for p in mesh.pos]
        ip = add_accessor("VEC3", 5126, nvert, pos, 34962, [min(xs), min(ys), min(zs)], [max(xs), max(ys), max(zs)])
        inn = add_accessor("VEC3", 5126, nvert, nrm, 34962)
        iu = add_accessor("VEC2", 5126, nvert, uv, 34962)
        ii = add_accessor("SCALAR", ctype, len(mesh.idx), ind, 34963)
        primitives.append(
            {
                "attributes": {"POSITION": ip, "NORMAL": inn, "TEXCOORD_0": iu},
                "indices": ii,
                "material": mi,
            }
        )

    blob = b"".join(bin_chunks)
    gltf = {
        "asset": {"version": "2.0", "generator": "dogelon-mission-control"},
        "scene": 0,
        "scenes": [{"nodes": [0], "name": "Courier"}],
        "nodes": [{"mesh": 0, "name": "DogelonCourier"}],
        "meshes": [{"name": "Courier", "primitives": primitives}],
        "buffers": [{"byteLength": len(blob)}],
        "bufferViews": buffer_views,
        "accessors": accessors,
        "samplers": [{"magFilter": 9729, "minFilter": 9729, "wrapS": 10497, "wrapT": 10497}],
        "images": gl_images,
        "textures": textures,
        "materials": gl_mats,
    }
    js = pad4(json.dumps(gltf, separators=(",", ":")).encode("utf-8"))
    blob = pad4(blob)
    length = 12 + 8 + len(js) + 8 + len(blob)
    header = struct.pack("<4sII", b"glTF", 2, length)
    json_chunk = struct.pack("<I4s", len(js), b"JSON") + js
    bin_chunk = struct.pack("<I4s", len(blob), b"BIN\x00") + blob
    return header + json_chunk + bin_chunk


def main():
    TEX_DIR.mkdir(parents=True, exist_ok=True)
    chase = ROOT / "public" / "tour-ship.png"
    if chase.exists():
        shiba = Image.open(TEX_DIR / "dogelon-face.png").convert("RGBA")
    else:
        shiba_b = extract_shiba(REF_TURN)
        shiba = shiba_b
    mars = extract_mars(REF_TURN)
    if mars.width < 8:
        mars = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
        d = ImageDraw.Draw(mars)
        d.ellipse((4, 4, 60, 60), fill=(168, 72, 42, 255))
        d.ellipse((18, 8, 38, 24), fill=(230, 230, 235, 255))
    hull_tex = make_hull_albedo(shiba, mars)
    tile_tex = make_tile_tex()
    metal_tex = make_metal_tex()
    orange_tex = make_metal_tex(base=(255, 107, 36))
    hull_tex.save(TEX_DIR / "hull.png")
    tile_tex.save(TEX_DIR / "tiles.png")
    shiba.save(TEX_DIR / "shiba.png")
    mars.save(TEX_DIR / "mars.png")

    geo = build_geometry()
    images = [png_bytes(hull_tex), png_bytes(tile_tex), png_bytes(metal_tex), png_bytes(orange_tex)]
    materials = [
        {"name": "Hull", "tex": 0, "metal": 0.38, "rough": 0.46},
        {"name": "Tiles", "tex": 1, "metal": 0.08, "rough": 0.78},
        {"name": "Bells", "tex": 2, "metal": 0.9, "rough": 0.22, "color": [0.35, 0.32, 0.28, 1]},
        {"name": "Fins", "tex": 2, "metal": 0.7, "rough": 0.4},
        {"name": "Wings", "tex": 3, "metal": 0.28, "rough": 0.4, "double": True, "color": [1, 0.42, 0.14, 1]},
    ]
    parts = [
        (geo["hull"], 0),
        (geo["tiles"], 1),
        (geo["plug"], 1),
        (geo["bells"], 2),
        (geo["fins"], 3),
        (geo["wings"], 4),
    ]
    glb = pack_glb(parts, images, materials)
    OUT.write_bytes(glb)
    print("wrote", OUT, "bytes", len(glb))
    print("tris", sum(len(p[0].idx) // 3 for p in parts))
    print("shiba", shiba.size, "mars", mars.size)


if __name__ == "__main__":
    main()
