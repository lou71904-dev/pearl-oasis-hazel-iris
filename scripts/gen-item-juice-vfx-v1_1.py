#!/usr/bin/env python3
"""Item Juice Mode-7 pack v1.1 — VFX strips (RGBA). Preview/Build only.

Usage:
  /workspace/.venv-itemjuice/bin/python scripts/gen-item-juice-vfx-v1_1.py

Writes:
  public/sprites/vfx/pickup-burst.png         (384x64, 6x64)
  public/sprites/vfx/shield-pickup-flash.png  (384x96, 4x96)
  public/sprites/vfx/spinout-tell.png         (384x64, 6x64)

Does NOT touch ship sheets, road textures, shield-bubble.png, or rally.ts.
"""
from __future__ import annotations

import math
import random
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "sprites" / "vfx"


def clamp(v, lo=0.0, hi=1.0):
    return lo if v < lo else hi if v > hi else v


def lerp(a, b, t):
    return a + (b - a) * t


def stamp_disc(img, cx, cy, radius, color, soft=0.55):
    w, h = img.size
    px = img.load()
    r0, g0, b0, a0 = color
    rad = max(0.5, radius)
    soft = clamp(soft, 0.05, 0.95)
    x0, x1 = max(0, int(cx - rad - 1)), min(w - 1, int(cx + rad + 1))
    y0, y1 = max(0, int(cy - rad - 1)), min(h - 1, int(cy + rad + 1))
    inv = 1.0 / rad
    for y in range(y0, y1 + 1):
        dy = (y + 0.5) - cy
        for x in range(x0, x1 + 1):
            dx = (x + 0.5) - cx
            d = math.hypot(dx, dy) * inv
            if d >= 1.0:
                continue
            fall = 1.0 if d < soft else (1.0 - (d - soft) / (1.0 - soft)) ** 2
            aa = (a0 / 255.0) * fall
            if aa <= 0.002:
                continue
            sr, sg, sb, sa = px[x, y]
            sa_f = sa / 255.0
            out_a = aa + sa_f * (1.0 - aa)
            nr = min(255, int(round((r0 * aa + sr * sa_f * (1.0 - aa)) / out_a + 40 * aa * sa_f)))
            ng = min(255, int(round((g0 * aa + sg * sa_f * (1.0 - aa)) / out_a + 40 * aa * sa_f)))
            nb = min(255, int(round((b0 * aa + sb * sa_f * (1.0 - aa)) / out_a + 40 * aa * sa_f)))
            px[x, y] = (nr, ng, nb, int(round(out_a * 255)))


def stamp_streak(img, cx, cy, angle, length, width, color):
    w, h = img.size
    px = img.load()
    r0, g0, b0, a0 = color
    ca, sa = math.cos(angle), math.sin(angle)
    half_l = max(0.5, length * 0.5)
    half_w = max(0.45, width * 0.5)
    pad = length + width + 2
    x0, x1 = max(0, int(cx - pad)), min(w - 1, int(cx + pad))
    y0, y1 = max(0, int(cy - pad)), min(h - 1, int(cy + pad))
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            dx = (x + 0.5) - cx
            dy = (y + 0.5) - cy
            along = dx * ca + dy * sa
            across = -dx * sa + dy * ca
            u = along / half_l
            if abs(u) > 1.0:
                continue
            v = across / half_w
            if abs(v) > 1.0:
                continue
            tip = (1.0 - abs(u)) ** 1.05
            radial = (1.0 - abs(v)) ** 1.55
            fall = tip * radial
            fall *= (0.5 + 0.5 * u) if u > 0 else 0.4
            aa = (a0 / 255.0) * fall
            if aa <= 0.003:
                continue
            sr, sg, sb, sa_a = px[x, y]
            sa_f = sa_a / 255.0
            out_a = aa + sa_f * (1.0 - aa)
            nr = min(255, int(round((r0 * aa + sr * sa_f * (1.0 - aa)) / out_a)))
            ng = min(255, int(round((g0 * aa + sg * sa_f * (1.0 - aa)) / out_a)))
            nb = min(255, int(round((b0 * aa + sb * sa_f * (1.0 - aa)) / out_a)))
            px[x, y] = (nr, ng, nb, int(round(out_a * 255)))


def stamp_ring(img, cx, cy, radius, thickness, color, soft=0.7):
    w, h = img.size
    px = img.load()
    r0, g0, b0, a0 = color
    rad = max(1.0, radius)
    th = max(0.6, thickness)
    x0, x1 = max(0, int(cx - rad - th - 1)), min(w - 1, int(cx + rad + th + 1))
    y0, y1 = max(0, int(cy - rad - th - 1)), min(h - 1, int(cy + rad + th + 1))
    for y in range(y0, y1 + 1):
        dy = (y + 0.5) - cy
        for x in range(x0, x1 + 1):
            dx = (x + 0.5) - cx
            d = math.hypot(dx, dy)
            dist = abs(d - rad) / th
            if dist >= 1.0:
                continue
            fall = (1.0 - dist) ** (1.0 + (1.0 - soft))
            aa = (a0 / 255.0) * fall
            if aa <= 0.003:
                continue
            sr, sg, sb, sa_a = px[x, y]
            sa_f = sa_a / 255.0
            out_a = aa + sa_f * (1.0 - aa)
            nr = min(255, int(round((r0 * aa + sr * sa_f * (1.0 - aa)) / out_a)))
            ng = min(255, int(round((g0 * aa + sg * sa_f * (1.0 - aa)) / out_a)))
            nb = min(255, int(round((b0 * aa + sb * sa_f * (1.0 - aa)) / out_a)))
            px[x, y] = (nr, ng, nb, int(round(out_a * 255)))


GOLD = (255, 220, 90)
GOLD_HI = (255, 245, 190)
GOLD_DEEP = (210, 155, 50)
CYAN = (30, 255, 255)
CYAN_HI = (180, 255, 255)
CYAN_DEEP = (20, 190, 230)
WHITE = (255, 255, 255)
MAGENTA = (255, 80, 230)
RED = (230, 35, 40)
RED_HI = (255, 130, 110)
RED_DEEP = (170, 18, 28)


def make_pickup(size, frame, n=6):
    rng = random.Random(101 + frame * 19)
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    cx = cy = (size - 1) * 0.5
    t = frame / max(1, n - 1)
    expand = lerp(0.42, 1.08, t)
    alpha_mul = lerp(1.0, 0.22, t ** 0.75)

    if frame <= 2:
        stamp_disc(img, cx, cy, size * 0.11 * (1 + frame * 0.12), (*WHITE, int(255 * alpha_mul * (1 - frame * 0.25))), soft=0.28)
        stamp_disc(img, cx, cy, size * 0.18 * expand, (*GOLD_HI, int(200 * alpha_mul * (1 - frame * 0.2))), soft=0.4)
        stamp_disc(img, cx, cy, size * 0.26 * expand, (*CYAN, int(90 * alpha_mul)), soft=0.25)

    n_rays = 16 if frame < 4 else 12
    for i in range(n_rays):
        ang = (i / n_rays) * math.tau + 0.12 + frame * 0.04
        is_cyan = i % 2 == 0
        col = CYAN_HI if is_cyan else GOLD
        tip = CYAN if is_cyan else GOLD_HI
        length = size * lerp(0.32, 0.5, expand) * (0.9 + 0.15 * math.sin(i * 1.7))
        mx = cx + math.cos(ang) * length * 0.42
        my = cy + math.sin(ang) * length * 0.42
        width = size * lerp(0.07, 0.03, t)
        a = int(255 * alpha_mul)
        stamp_streak(img, mx, my, ang, length, width, (*col, a))
        stamp_streak(img, mx, my, ang, length * 0.85, width * 0.4, (*WHITE, int(a * 0.75)))
        tip_x = cx + math.cos(ang) * length * 0.92
        tip_y = cy + math.sin(ang) * length * 0.92
        stamp_disc(img, tip_x, tip_y, size * lerp(0.07, 0.03, t), (*tip, int(a * 0.95)), soft=0.35)
        stamp_disc(img, tip_x, tip_y, size * lerp(0.035, 0.015, t), (*WHITE, int(a * 0.9)), soft=0.4)

    for i in range(int(lerp(20, 6, t))):
        ang = rng.uniform(0, math.tau)
        dist = size * expand * rng.uniform(0.15, 0.45)
        sx = cx + math.cos(ang) * dist
        sy = cy + math.sin(ang) * dist
        col = GOLD_HI if i % 3 == 0 else (CYAN_HI if i % 3 == 1 else MAGENTA)
        a = int(230 * alpha_mul * rng.uniform(0.55, 1.0))
        stamp_disc(img, sx, sy, size * lerp(0.055, 0.022, t) * rng.uniform(0.7, 1.15), (*col, a), soft=0.45)

    stamp_disc(img, cx, cy, size * 0.4 * expand, (*GOLD_DEEP, int(55 * alpha_mul)), soft=0.12)
    return img


def make_flash(size, frame, n=4):
    rng = random.Random(55 + frame * 11)
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    cx = cy = (size - 1) * 0.5
    t = frame / max(1, n - 1)
    radius = size * lerp(0.2, 0.44, t)
    thickness = size * lerp(0.1, 0.04, t)
    alpha_mul = lerp(1.0, 0.25, t ** 0.85)

    if frame == 0:
        stamp_disc(img, cx, cy, size * 0.1, (*WHITE, 210), soft=0.3)
        stamp_disc(img, cx, cy, size * 0.18, (*CYAN_HI, 130), soft=0.4)
    elif frame == 1:
        stamp_disc(img, cx, cy, size * 0.08, (*CYAN_HI, 70), soft=0.35)

    stamp_ring(img, cx, cy, radius, thickness * 1.8, (*CYAN_DEEP, int(100 * alpha_mul)), soft=0.3)
    stamp_ring(img, cx, cy, radius, thickness, (*CYAN, int(245 * alpha_mul)), soft=0.6)
    stamp_ring(img, cx, cy, radius, thickness * 0.45, (*WHITE, int(210 * alpha_mul)), soft=0.45)

    for i in range(int(lerp(16, 7, t))):
        ang = (i / max(1, int(lerp(16, 7, t)))) * math.tau + frame * 0.18
        sx = cx + math.cos(ang) * radius
        sy = cy + math.sin(ang) * radius
        col = WHITE if i % 2 == 0 else CYAN_HI
        a = int(255 * alpha_mul * rng.uniform(0.7, 1.0))
        stamp_disc(img, sx, sy, size * lerp(0.055, 0.028, t), (*col, a), soft=0.4)
        if frame < 3:
            stamp_streak(
                img,
                sx + math.cos(ang) * size * 0.05,
                sy + math.sin(ang) * size * 0.05,
                ang,
                size * lerp(0.14, 0.08, t),
                size * 0.028,
                (*CYAN_HI, int(a * 0.75)),
            )
    return img


def make_spin(size, frame, n=6):
    rng = random.Random(3 + frame * 29)
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    cx = cy = (size - 1) * 0.5
    t = frame / max(1, n - 1)
    expand = lerp(0.38, 1.02, t)
    alpha_mul = lerp(1.0, 0.2, t ** 0.7)

    if frame <= 2:
        stamp_disc(img, cx, cy, size * 0.14, (*WHITE, int(230 * alpha_mul * (1 - frame * 0.2))), soft=0.3)
        stamp_disc(img, cx, cy, size * 0.22, (*RED_HI, int(180 * alpha_mul * (1 - frame * 0.15))), soft=0.4)

    n_rays = 14 if frame < 4 else 10
    for i in range(n_rays):
        ang = (i / n_rays) * math.tau + 0.08 + frame * 0.03
        col = WHITE if i % 3 == 0 else (RED_HI if i % 2 == 0 else RED)
        length = size * lerp(0.3, 0.48, expand)
        mx = cx + math.cos(ang) * length * 0.4
        my = cy + math.sin(ang) * length * 0.4
        a = int(255 * alpha_mul)
        stamp_streak(img, mx, my, ang, length, size * lerp(0.065, 0.03, t), (*col, a))
        stamp_streak(img, mx, my, ang, length * 0.8, size * lerp(0.028, 0.014, t), (*WHITE, int(a * 0.7)))
        tip_x = cx + math.cos(ang) * length * 0.9
        tip_y = cy + math.sin(ang) * length * 0.9
        stamp_disc(img, tip_x, tip_y, size * lerp(0.06, 0.025, t), (*WHITE, int(a * 0.85)), soft=0.4)

    if frame < 4:
        for ang in (math.pi / 4, -math.pi / 4):
            stamp_streak(img, cx, cy, ang, size * lerp(0.28, 0.42, expand), size * 0.04, (*RED_DEEP, int(160 * alpha_mul)))

    for i in range(int(lerp(12, 4, t))):
        ang = rng.uniform(0, math.tau)
        dist = size * expand * rng.uniform(0.2, 0.42)
        col = RED_HI if i % 2 == 0 else WHITE
        stamp_disc(
            img,
            cx + math.cos(ang) * dist,
            cy + math.sin(ang) * dist,
            size * lerp(0.05, 0.02, t),
            (*col, int(200 * alpha_mul)),
            soft=0.45,
        )

    stamp_disc(img, cx, cy, size * 0.38 * expand, (*RED_DEEP, int(45 * alpha_mul)), soft=0.12)
    return img


def assemble(frames):
    fw, fh = frames[0].size
    sheet = Image.new("RGBA", (fw * len(frames), fh), (0, 0, 0, 0))
    for i, fr in enumerate(frames):
        sheet.paste(fr, (i * fw, 0), fr)
    return sheet


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    # never write shield-bubble
    bubble = OUT / "shield-bubble.png"
    had_bubble = bubble.exists()

    burst = assemble([make_pickup(64, i) for i in range(6)])
    flash = assemble([make_flash(96, i) for i in range(4)])
    spin = assemble([make_spin(64, i) for i in range(6)])
    burst.save(OUT / "pickup-burst.png", "PNG", optimize=True)
    flash.save(OUT / "shield-pickup-flash.png", "PNG", optimize=True)
    spin.save(OUT / "spinout-tell.png", "PNG", optimize=True)

    if had_bubble != bubble.exists():
        raise RuntimeError("shield-bubble.png must not be created/removed by Item Juice")

    for name, expect in (
        ("pickup-burst.png", (384, 64)),
        ("shield-pickup-flash.png", (384, 96)),
        ("spinout-tell.png", (384, 64)),
    ):
        p = OUT / name
        im = Image.open(p)
        assert im.size == expect and im.mode == "RGBA", (name, im.size, im.mode)
        print(f"{p.relative_to(ROOT)}  {im.size[0]}x{im.size[1]}  RGBA  {p.stat().st_size}b")


if __name__ == "__main__":
    main()
