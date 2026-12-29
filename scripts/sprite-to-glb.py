#!/usr/bin/env python3
"""Sprite → 3D GLB: inflate the original art into a rounded volume.

Front view = the painting. Orbit = a sculpted hull (ellipsoid depth from
the silhouette), original PNG as albedo — not a voxel card, not a smeared lathe.
"""
from __future__ import annotations

import io
import json
import math
import struct
from collections import deque
from pathlib import Path

from PIL import Image

ROOT = Path("/workspace")
SRC = ROOT / "public" / "sprites"
OUT = ROOT / "public" / "glb"
SHIPS = ["dogelon", "elon", "saylor", "vitalik", "jelly", "crab", "moth", "cactus"]
MESH_H = 140
ALPHA = 30
TEX_MAX = 512


def pad4(b: bytes, fill: bytes = b" ") -> bytes:
    return b + fill * ((-len(b)) % 4)


def f32(a: list[float]) -> bytes:
    return struct.pack("<" + "f" * len(a), *a)


def u32(a: list[int]) -> bytes:
    return struct.pack("<" + "I" * len(a), *a)


def dist_field(mask):
    h, w = len(mask), len(mask[0])
    inf = w + h + 5
    d = [[inf] * w for _ in range(h)]
    q = deque()
    for y in range(h):
        for x in range(w):
            if not mask[y][x]:
                continue
            edge = False
            for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                if nx < 0 or ny < 0 or nx >= w or ny >= h or not mask[ny][nx]:
                    edge = True
                    break
            if edge:
                d[y][x] = 0
                q.append((x, y))
    while q:
        x, y = q.popleft()
        nd = d[y][x] + 1
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= nx < w and 0 <= ny < h and mask[ny][nx] and d[ny][nx] > nd:
                d[ny][nx] = nd
                q.append((nx, ny))
    return d


def build(im: Image.Image):
    w0, h0 = im.size
    scale = MESH_H / h0
    w, h = max(12, round(w0 * scale)), MESH_H
    work = im.resize((w, h), Image.Resampling.BILINEAR)
    px = work.load()
    mask = [[px[x, y][3] >= ALPHA for x in range(w)] for y in range(h)]
    dist = dist_field(mask)
    maxd = max((dist[y][x] for y in range(h) for x in range(w) if mask[y][x]), default=1)
    # bounding ellipse
    xs = [x for y in range(h) for x in range(w) if mask[y][x]]
    ys = [y for y in range(h) for x in range(w) if mask[y][x]]
    cx = (min(xs) + max(xs)) * 0.5
    cy = (min(ys) + max(ys)) * 0.5
    rx = max(1.0, (max(xs) - min(xs)) * 0.5)
    ry = max(1.0, (max(ys) - min(ys)) * 0.5)
    # thickness: ~55% of height so a side view is clearly a 3D body
    zmax = ry * 0.62

    def Z(x, y):
        nx = (x - cx) / rx
        ny = (y - cy) / ry
        ell = max(0.0, 1.0 - nx * nx * 0.92 - ny * ny * 0.92)
        bulge = math.sqrt(ell) if ell > 0 else 0.0
        dnorm = dist[y][x] / max(1, maxd)
        # edge thins out, core stays fat
        return zmax * (0.22 + 0.78 * bulge) * (0.35 + 0.65 * min(1.0, dnorm * 1.8))

    # vertex per opaque pixel (front + back)
    index_of = {}  # (x,y,side) -> vert
    pos: list[float] = []
    nrm: list[float] = []
    uv: list[float] = []
    col: list[float] = []
    idx: list[int] = []

    def push(x, y, side):
        key = (x, y, side)
        if key in index_of:
            return index_of[key]
        z = Z(x, y) * (1 if side == 1 else -1)
        # mesh space: X right, Y up, Z toward camera (sprite front)
        vx = (x - cx)
        vy = (h - 1 - y - (h - 1 - cy))
        i = len(pos) // 3
        pos.extend((vx, vy, z))
        # normal later
        nrm.extend((0, 0, float(side)))
        uv.extend((x / (w - 1), 1.0 - y / (h - 1)))
        shade = 1.0 if side == 1 else 0.55
        col.extend((shade, shade, shade))
        index_of[key] = i
        return i

    # front + back quads
    for y in range(h - 1):
        for x in range(w - 1):
            if not (mask[y][x] and mask[y][x + 1] and mask[y + 1][x] and mask[y + 1][x + 1]):
                continue
            # front (CCW from +Z)
            a, b, c, d = push(x, y, 1), push(x + 1, y, 1), push(x + 1, y + 1, 1), push(x, y + 1, 1)
            idx.extend((a, b, c, a, c, d))
            # back (CCW from -Z)
            a, b, c, d = push(x, y, -1), push(x, y + 1, -1), push(x + 1, y + 1, -1), push(x + 1, y, -1)
            idx.extend((a, b, c, a, c, d))

    # silhouette ribbon (sides)
    for y in range(h):
        for x in range(w):
            if not mask[y][x]:
                continue
            for dx, dy in ((1, 0), (0, 1)):
                nx, ny = x + dx, y + dy
                if nx >= w or ny >= h:
                    continue
                if mask[ny][nx]:
                    continue
                # edge between (x,y) and empty (nx,ny) — actually we need edges
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                inside = 0 <= nx < w and 0 <= ny < h and mask[ny][nx]
                if inside:
                    continue
                # boundary pixel: stitch this pixel front-back with neighbor along the tangent
                # use the two corners of this pixel along the edge
    # Better side stitch: for each boundary between solid and empty, emit a quad
    # along pixel edges.
    def solid(x, y):
        return 0 <= x < w and 0 <= y < h and mask[y][x]

    # horizontal pixel edges
    for y in range(h):
        for x in range(w - 1):
            a_s, b_s = solid(x, y), solid(x + 1, y)
            if a_s == b_s:
                continue
            # vertical edge at x+0.5 — skip, we stitch using pixel centers
    # Pixel-center ribbon: adjacent solid/empty → connect this pixel's front/back
    # to a neighboring solid pixel's front/back along the silhouette.
    for y in range(h):
        for x in range(w):
            if not mask[y][x]:
                continue
            for dx, dy in ((1, 0), (0, 1)):
                sx, sy = x + dx, y + dy
                if not solid(sx, sy):
                    continue
                # if the edge (x,y)-(sx,sy) is on the silhouette (a perp neighbor empty)
                perp = (-dy, dx)
                n1 = (x + perp[0], y + perp[1])
                n2 = (sx + perp[0], sy + perp[1])
                n3 = (x - perp[0], y - perp[1])
                n4 = (sx - perp[0], sy - perp[1])
                rim = (not solid(*n1) or not solid(*n2)) or (not solid(*n3) or not solid(*n4))
                # only emit if at least one side is empty (silhouette)
                if solid(*n1) and solid(*n2) and solid(*n3) and solid(*n4):
                    continue
                if not rim:
                    continue
                f0, b0 = push(x, y, 1), push(x, y, -1)
                f1, b1 = push(sx, sy, 1), push(sx, sy, -1)
                # outward-ish: if left empty, winding
                idx.extend((f0, f1, b1, f0, b1, b0))

    # recompute normals from triangles
    nacc = [[0.0, 0.0, 0.0] for _ in range(len(pos) // 3)]
    for i in range(0, len(idx), 3):
        ia, ib, ic = idx[i], idx[i + 1], idx[i + 2]
        ax, ay, az = pos[ia * 3 : ia * 3 + 3]
        bx, by, bz = pos[ib * 3 : ib * 3 + 3]
        cx, cy, cz = pos[ic * 3 : ic * 3 + 3]
        ux, uy, uz = bx - ax, by - ay, bz - az
        vx, vy, vz = cx - ax, cy - ay, cz - az
        nx = uy * vz - uz * vy
        ny = uz * vx - ux * vz
        nz = ux * vy - uy * vx
        for ii in (ia, ib, ic):
            nacc[ii][0] += nx
            nacc[ii][1] += ny
            nacc[ii][2] += nz
    nrm = []
    for nx, ny, nz in nacc:
        ln = math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0
        nrm.extend((nx / ln, ny / ln, nz / ln))

    # scale to unit height ~1.7
    ys = pos[1::3]
    xs = pos[0::3]
    zs = pos[2::3]
    cy2 = (min(ys) + max(ys)) * 0.5
    cx2 = (min(xs) + max(xs)) * 0.5
    cz2 = (min(zs) + max(zs)) * 0.5
    span = max(max(ys) - min(ys), 1)
    s = 1.7 / span
    out = []
    for i in range(0, len(pos), 3):
        out.extend(((pos[i] - cx2) * s, (pos[i + 1] - cy2) * s, (pos[i + 2] - cz2) * s))
    return out, nrm, uv, col, idx


def write_glb(path: Path, pos, nrm, uv, col, idx, png: bytes):
    pos_b, nrm_b, uv_b, col_b = f32(pos), f32(nrm), f32(uv), f32(col)
    idx_b = u32(idx)

    def al(b, fill=b"\x00"):
        return b + fill * ((-len(b)) % 4)

    chunks = [al(pos_b), al(nrm_b), al(uv_b), al(col_b), al(idx_b), al(png)]
    blob = b"".join(chunks)
    off, o = [], 0
    for c in chunks:
        off.append(o)
        o += len(c)
    nvert = len(pos) // 3
    xs, ys, zs = pos[0::3], pos[1::3], pos[2::3]
    doc = {
        "asset": {"version": "2.0", "generator": "drr-sprite-inflate"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0, "name": path.stem}],
        "meshes": [{
            "primitives": [{
                "attributes": {"POSITION": 0, "NORMAL": 1, "TEXCOORD_0": 2, "COLOR_0": 3},
                "indices": 4,
                "material": 0,
            }]
        }],
        "materials": [{
            "name": "paint",
            "pbrMetallicRoughness": {
                "baseColorTexture": {"index": 0},
                "metallicFactor": 0.18,
                "roughnessFactor": 0.42,
            },
        }],
        "textures": [{"source": 0, "sampler": 0}],
        "samplers": [{"magFilter": 9729, "minFilter": 9729, "wrapS": 33071, "wrapT": 33071}],
        "images": [{"mimeType": "image/png", "bufferView": 5}],
        "accessors": [
            {"bufferView": 0, "componentType": 5126, "count": nvert, "type": "VEC3",
             "min": [min(xs), min(ys), min(zs)], "max": [max(xs), max(ys), max(zs)]},
            {"bufferView": 1, "componentType": 5126, "count": nvert, "type": "VEC3"},
            {"bufferView": 2, "componentType": 5126, "count": nvert, "type": "VEC2"},
            {"bufferView": 3, "componentType": 5126, "count": nvert, "type": "VEC3"},
            {"bufferView": 4, "componentType": 5125, "count": len(idx), "type": "SCALAR"},
        ],
        "bufferViews": [
            {"buffer": 0, "byteOffset": off[0], "byteLength": len(chunks[0]), "target": 34962},
            {"buffer": 0, "byteOffset": off[1], "byteLength": len(chunks[1]), "target": 34962},
            {"buffer": 0, "byteOffset": off[2], "byteLength": len(chunks[2]), "target": 34962},
            {"buffer": 0, "byteOffset": off[3], "byteLength": len(chunks[3]), "target": 34962},
            {"buffer": 0, "byteOffset": off[4], "byteLength": len(chunks[4]), "target": 34963},
            {"buffer": 0, "byteOffset": off[5], "byteLength": len(png)},
        ],
        "buffers": [{"byteLength": len(blob)}],
    }
    js = pad4(json.dumps(doc, separators=(",", ":")).encode())
    blob = pad4(blob, b"\x00")
    total = 12 + 8 + len(js) + 8 + len(blob)
    path.write_bytes(
        struct.pack("<4sII", b"glTF", 2, total)
        + struct.pack("<I4s", len(js), b"JSON") + js
        + struct.pack("<I4s", len(blob), b"BIN\x00") + blob
    )


def convert(name: str):
    src = SRC / f"ship-{name}.png"
    dst = OUT / f"ship-{name}.glb"
    im = Image.open(src).convert("RGBA")
    bbox = im.getbbox()
    im = im.crop(bbox)
    tex = im.copy()
    tw, th = tex.size
    sc = TEX_MAX / max(tw, th)
    if sc < 1:
        tex = tex.resize((max(8, round(tw * sc)), max(8, round(th * sc))), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    tex.save(buf, format="PNG", optimize=True)
    png = buf.getvalue()
    pos, nrm, uv, col, idx = build(im)
    write_glb(dst, pos, nrm, uv, col, idx, png)
    print(f"{name:10} verts={len(pos)//3:6} tris={len(idx)//3:6}  {dst.stat().st_size/1024:.0f}KB")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for n in SHIPS:
        convert(n)


if __name__ == "__main__":
    main()
