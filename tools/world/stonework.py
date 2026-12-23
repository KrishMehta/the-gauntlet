"""Hand-built material atlas for the academy and villages.

Each swatch spans one architectural bay. Recessed arches, paired lancets,
rose windows and the winged insignia use local drawings. Texture alpha below
one marks a luminous pane, read as emissive energy in the academy shader.
"""

from math import cos, sin, pi
from random import Random

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

from range import PUBLIC, HERE

(STONE, TRIM, WINDOW, SLIT, CHAPEL, ROOF, GATE, BANNER,
 PAVING, IRON, BRASS, RENDER, ROSE, SHINGLE, ARCADE, VAULT) = range(16)
STONE_SIZE = (4.8, 4.8)
WINDOW_SIZE = (3.12, 4.55)
SIZE = [
    STONE_SIZE, (2.4, 2.4), WINDOW_SIZE, (3.15, 4.25), (4.0, 8.0), (4.2, 4.2), None, None, (4.0, 4.0), (2.0, 2.0),
    (1.0, 1.0), (5.8, 4.4), None, (3.6, 3.6), (4.5, 5.8), (3.8, 3.8)
]


def tone(rgb, k):
    return tuple(min(255, max(0, round(v * k))) for v in rgb[:3]) + (255,)


def arch(x, y, w, h):
    return [
        (x - w, y), (x + w, y), (x + w, y - h + w * 1.32), (x + w * 0.94, y - h + w * 0.88),
        (x + w * 0.76, y - h + w * 0.57), (x, y - h), (x - w * 0.76, y - h + w * 0.57),
        (x - w * 0.94, y - h + w * 0.88), (x - w, y - h + w * 1.32)
    ]


def pane(x, y, w, h, d, rng, bright=False, deep=False):
    mortar = (74, 66, 55, 255)
    for shift, col in [(12, (172, 161, 136, 255)), (9, mortar), (6, (138, 134, 124, 255)), (0, (23, 24, 25, 255))]:
        d.polygon(arch(x, y + shift / 2, w + shift, h + shift * 1.75), fill=col)
    d.rectangle((x - w - 15, y + 2, x + w + 15, y + 10), fill=(176, 163, 140, 255))
    d.rectangle((x - w - 15, y + 10, x + w + 15, y + 14), fill=(58, 54, 50, 255))
    if deep:
        return
    n = 2 if w > 27 else 1
    delta = (2 * w - 12) / n
    for i in range(n):
        mid = x - w + 6 + (i + 0.5) * delta
        light = bright and rng.random() < 0.84
        fill = (81, 56, 32, 101) if light else (31, 38, 41, 255)
        d.polygon(arch(mid, y - 4, delta * 0.43, h - (25 if n > 1 else 9)), fill=fill)
        for yy in range(y - 35, y - h + 35, -36):
            d.line((mid - delta * 0.45, yy, mid + delta * 0.45, yy), fill=(66, 58, 48, 255), width=3)
    if n > 1:
        d.line((x, y, x, y - h + 34), fill=(158, 144, 129, 255), width=6)
        d.ellipse((x - 9, y - h + 12, x + 9, y - h + 30), fill=(32, 34, 31, 255), outline=(153, 138, 118, 255),
                  width=2)


def blocks(d, seed, base, rows, cols):
    h = 256 // rows
    width = 256 / cols
    for row in range(rows):
        y = row * h
        for col in range(-1, cols + 1):
            x = (col + 0.5 * (row % 2)) * width
            shade = seed.uniform(0.78, 1.12)
            d.rectangle((x, y, x + width - 1, y + h - 1), fill=tone(base, shade))
            d.line((x, y, x + width - 1, y), fill=tone(base, shade * 1.24), width=1)
            d.line((x + width - 1, y, x + width - 1, y + h - 1, x, y + h - 1), fill=tone(base, shade * 0.56),
                   width=1)


def cell(slot):
    rng = Random(749 + slot)
    gray = (153, 146, 132)
    tile = Image.new('RGBA', (256, 256), gray)
    d = ImageDraw.Draw(tile)
    if slot in (STONE, TRIM, WINDOW, SLIT, CHAPEL, GATE, PAVING, ROSE, ARCADE, VAULT):
        rows, cols = 16, 8
        color = gray
        if slot == STONE:
            color = (140, 135, 124)
        if slot == TRIM:
            color = (184, 175, 158)
            rows, cols = 8, 4
        if slot == PAVING:
            color = (125, 119, 108)
            rows, cols = 16, 12
        if slot == VAULT:
            color = (121, 112, 100)
        if slot in (CHAPEL, GATE, ARCADE):
            color = (146, 136, 115)
        blocks(d, rng, color, rows, cols)
        if slot == SLIT:
            pane(126, 178, 10, 100, d, rng)
        elif slot == WINDOW:
            pane(128, 174, 28, 115, d, rng, bright=True)
        elif slot == CHAPEL:
            pane(128, 211, 44, 164, d, rng, bright=True)
        elif slot == ARCADE:
            pane(128, 244, 97, 227, d, rng, deep=True)
        elif slot == GATE:
            pane(128, 251, 81, 214, d, rng, deep=True)
            for x in range(60, 200, 17):
                d.line((x, 76 + abs(x - 128) * 0.5, x, 254), fill=(59, 49, 40, 255), width=4)
            for y in range(111, 251, 32):
                d.line((53, y, 204, y), fill=(66, 55, 41, 255), width=5)
        elif slot == ROSE:

            def circle(x, y, r, color, stroke=2):
                d.ellipse((x - r, y - r, x + r, y + r), fill=color, outline=(182, 168, 142, 255), width=stroke)

            circle(128, 128, 115, (61, 59, 51, 255), 9)
            circle(128, 128, 98, (32, 31, 29, 255), 5)
            for i in range(8):
                ang = (i + 0.5) * pi / 4
                x, y = cos(ang), sin(ang)
                petal = [(28, 0), (54, 15), (77, 19), (89, 8), (96, 0), (89, -8), (77, -19), (54, -15)]
                pts = [(128 + a * x - y * b, 128 + a * y + x * b) for a, b in petal]
                tint = (116, 47, 26, 94) if i % 2 else (81, 77, 92, 177)
                d.polygon(pts, fill=tint, outline=(153, 137, 109, 255), width=5)
                d.line((128 + 36 * x, 128 + 36 * y, 128 + 93 * x, 128 + 93 * y), fill=(129, 113, 98, 255), width=2)
            circle(128, 128, 27, (125, 98, 58, 104), 6)
            circle(128, 128, 15, (121, 66, 33, 82), 3)
    if slot in (ROOF, SHINGLE):
        color = (77, 87, 91) if slot == ROOF else (82, 68, 60)
        blocks(d, rng, color, 16, 12)
        for x in (40, 175):
            d.line((x, 0, x, 256), fill=tone(color, 1.4), width=3)
            d.line((x + 3, 0, x + 3, 256), fill=tone(color, 0.7), width=2)
    if slot == BANNER:
        d.rectangle((0, 0, 255, 255), fill=(19, 21, 24, 255))
        gold = (195, 147, 77, 255)
        for x in (8, 18, 238, 248):
            d.line((x, 0, x, 256), fill=gold, width=3)
        for side in (-1, 1):
            pts = [(9, 113), (33, 66), (99, 37), (65, 78), (77, 73), (52, 95), (62, 94), (37, 114), (25, 145)]
            d.polygon([(128 + side * x, y) for x, y in pts], fill=gold)
        d.polygon([(128, 65), (139, 113), (128, 204), (117, 113)], fill=gold)
    if slot == IRON:
        d.rectangle((0, 0, 255, 255), fill=(40, 39, 38, 255))
    if slot == BRASS:
        d.rectangle((0, 0, 255, 255), fill=(196, 147, 71, 255))
    if slot == RENDER:
        d.rectangle((0, 0, 255, 255), fill=(174, 153, 127, 255))
        for x in (0, 128, 255):
            d.line((x, 0, x, 256), fill=(68, 51, 38, 255), width=11)
            if x > 0:
                pane(x - 64, 180, 18, 102, d, rng, bright=rng.random() < 0.25)
        for y in (6, 52, 207, 252):
            d.line((0, y, 256, y), fill=(63, 48, 39, 255), width=12)
    # Stone grain and rain stains. The atlas includes a wrapping gutter so
    # distant roof tiles never borrow their neighbours' window highlights.
    img = np.asarray(tile).astype('f')
    seed = np.random.default_rng(57 + slot)
    noise = seed.standard_normal((256, 256), dtype='f')
    stain = 0.068 * noise + ndi.gaussian_filter(noise, (19.0, 4.0), mode='wrap') * 2.35
    img[:, :, :3] *= np.maximum(0.55, 1.0 + stain[:, :, None])
    return Image.fromarray(np.uint8(np.clip(img, 0.0, 255.0)))


def bake():
    atlas = Image.new('RGBA', (1024, 1024))
    for slot in range(16):
        t = cell(slot).resize((232, 232), Image.Resampling.LANCZOS)
        q = Image.fromarray(np.pad(np.asarray(t), ((12, 12), (12, 12), (0, 0)), mode='wrap'))
        atlas.paste(q, (slot % 4 * 256, slot // 4 * 256))
    atlas.save(PUBLIC / 'stonework.webp', method=6, quality=90)
    atlas.save(HERE / 'stonework.png')


if __name__ == '__main__':
    bake()
