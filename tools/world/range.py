"""Build the surrounding alpine massif as a swept 3D terrain ring.

Relief adapted from swissALTI3D, ©swisstopo. This is an invented landscape.
The six massifs are rescaled, curved, blended, snowed and illuminated offline.
The texture stores linear baked skylight and direct radiance (square encoding).
"""

import argparse
import os
import time
from pathlib import Path

import numpy as np
from numba import njit, prange, set_num_threads
from PIL import Image
from scipy import ndimage as ndi

import alps

PUBLIC = Path(__file__).resolve().parents[2] / 'public' / 'world'
HERE = Path(__file__).resolve().parent / '.work'
SUN = (0.76, 0.233, -0.54)
FIRST = np.deg2rad(-20.0)
INNER = 970
OUTER = 3100
SECTORS = (
    # source, valley floor datum, vertical scale, peak emphasis
    ('Weisshorn', 2890, 0.49, 1.03),
    ('Eiger', 2050, 0.41, 1.02),
    ('Doldenhorn', 2020, 0.45, 1.11),
    ('Schreckhorn', 2500, 0.55, 1.02),
    ('Jungfrau', 2320, 0.41, 1.07),
    ('Wetterhorn', 1950, 0.56, 1.03)
)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return (3.0 - 2.0 * t) * t * t


def field(rng, shape, cell, order=3):
    seed = rng.normal(0.0, 1.0, size=tuple(max(2, int(n / cell)) for n in shape)).astype('f')
    return ndi.zoom(seed, [x / y for x, y in zip(shape, seed.shape)], order=order)


def blur(image, sigma):
    # Accelerate the wide filters by operating on coarser mip levels.
    shrink = max(1, int(sigma / 4.0))
    mini = image[::shrink, ::shrink]
    low = ndi.gaussian_filter(mini, sigma / shrink)
    if shrink == 1:
        return low
    return ndi.zoom(low, [n / m for n, m in zip(image.shape, mini.shape)], order=1)


def relief(size):
    sectors = []
    width, height = size
    for i, (name, datum, scale, power) in enumerate(SECTORS):
        raw = alps.read(name)
        if i == 0:
            raw = raw[::-1]
        h = ndi.zoom(raw, [height / raw.shape[0], width / raw.shape[1]], order=1, mode='nearest')
        h = (h - datum) * scale
        broad = blur(h, height * 0.026)
        h += (h - broad) * 0.32
        u, v = np.meshgrid(np.linspace(0.0, 1.0, width, dtype='f'), np.linspace(0.0, 1.0, height, dtype='f'))
        # Buttress the central peak, dropping the shoulders into adjoining
        # saddles. The head of each ravine meets the nearer wooded foothills.
        crest = abs(u - 0.557)
        h -= 145.0 * (crest / 0.49) ** 1.35 * (1.15 if i == 0 else 0.85)
        h = power * h
        # The transition into the lower passes must vary smoothly along
        # azimuth as well as depth. Projecting a single narrow cut of a
        # glacier down the whole face would make long vertical streaks.
        apron = blur(h, 137.0 / (OUTER - INNER) * height)[:1, :]
        h -= np.maximum(0.0, apron + 275.0) * np.maximum(0.0, 1.0 - v / 0.65) ** 1.67
        weight = smooth(0.0, 0.11, v)
        h = weight * h - (1.0 - weight) * 310.0
        sectors.append(h)
    whole = np.concatenate(sectors, axis=1)
    # Join the valleys by draping neighbouring sectors onto a common seam.
    span = width // 10
    for i in range(len(sectors)):
        left = i * width - 1 - np.arange(span)
        right = i * width + np.arange(span)
        l = whole[:, left].copy()
        r = whole[:, right].copy()
        w = 0.5 * smooth(1.0, 0.0, np.linspace(0.0, 1.0, span, dtype='f'))[None, :]
        whole[:, left] = l * (1.0 - w) + r * w
        whole[:, right] = r * (1.0 - w) + l * w
    return whole


@njit(parallel=True, cache=True)
def occlusion(heights):
    """Directional mountain shadow with a small penumbra, across sector seams."""
    ny, nx = heights.shape
    out = np.empty_like(heights)
    delta = (OUTER - INNER) / (ny - 1)
    for j in prange(ny):
        r = INNER + j * delta
        for i in range(nx):
            a = FIRST + i * (2.0 * np.pi) / nx
            x = r * np.sin(a)
            z = -r * np.cos(a)
            elev = heights[j, i] + 0.9
            t = 1.3 * delta
            largest = -14.0
            while t < 4100.0:
                tx = x + SUN[0] * t
                tz = z + SUN[2] * t
                rad = np.sqrt(tx * tx + tz * tz)
                if rad > OUTER:
                    break
                if rad > INNER:
                    u = (np.arctan2(tx, -tz) - FIRST) * nx / (2.0 * np.pi)
                    i0 = int(np.floor(u))
                    v = (rad - INNER) / delta
                    j0 = min(int(v), ny - 2)
                    fu = u - i0
                    fv = v - j0
                    i1 = (i0 + 1) % nx
                    i0 = i0 % nx
                    low = heights[j0, i0] + fu * (heights[j0, i1] - heights[j0, i0])
                    high = heights[j0 + 1, i0] + fu * (heights[j0 + 1, i1] - heights[j0 + 1, i0])
                    diff = low + fv * (high - low) - elev - SUN[1] * t
                    largest = max(largest, diff / (0.95 + 0.007 * t))
                    if largest > 1.0:
                        break
                t += delta * 1.15 + 0.06 * t
            out[j, i] = min(1.0, max(0.0, 0.52 - 0.5 * largest))
    return out


def illuminate(h, shadow, az, i):
    height, width = h.shape
    rng = np.random.default_rng(1417 + i)
    # Geographic widths change with range. Use actual metres for the gradients.
    r = np.linspace(INNER, OUTER, height, dtype='f')[:, None]
    bearing = az[None, :]
    perPixel = (OUTER - INNER) / height
    rock = field(rng, h.shape, 35.0 / perPixel) * 0.54 + field(rng, h.shape, 11.0 / perPixel) * 0.29
    rock += field(rng, h.shape, 3.8 / perPixel, 1) * 0.20 + rng.standard_normal(h.shape, dtype='f') * 0.065
    fine = blur(h, 5.0 / perPixel)
    broad = blur(h, 35.0 / perPixel)
    macro = blur(h, 155.0 / perPixel)
    curvature = np.clip((h - broad) / 25.0, -1.0, 1.0)
    sky = np.clip(0.82 + 0.31 * curvature + 0.18 * (h - macro) / 90.0 + 0.08 * (h - fine), 0.28, 1.24)
    g, dx = np.gradient(h + 0.37 * rock)
    g /= perPixel
    dx /= r * (np.pi / 3.0 / width)
    ny = 1.0 / np.sqrt(dx * dx + g * g + 1.0)
    nx = -(np.sin(bearing) * g + np.cos(bearing) * dx) * ny
    nz = (np.cos(bearing) * g - np.sin(bearing) * dx) * ny
    direct = np.maximum(SUN[0] * nx + SUN[1] * ny + SUN[2] * nz, 0.0) * shadow
    # Snow builds up in gullies and on sheltered slopes, revealing strata on
    # the windward faces. Ridge shape remains visible even on glacial shelves.
    gs, ds = np.gradient(fine)
    slope = 1.0 / np.sqrt(1.0 + (ds / (r * np.pi / 3.0 / width)) ** 2 + (gs / perPixel) ** 2)
    shelter = 0.58 * ny + 0.42 * slope - 0.13 * curvature + 0.09 * rock
    cap = np.clip(h / 670.0, 0.0, 1.0)
    snow = smooth(0.0, 0.16, shelter - 0.87 + 0.64 * cap)
    snow *= smooth(125.0, 280.0, h + rock * 34.0 - curvature * 75.0)
    vein = np.sin(0.54 * h + 0.09 * broad + rock * 1.5)
    stone = (1.0 + rock * 0.22 + 0.07 * vein + 0.07 * np.clip(h - fine, -2.0, 2.0)) * sky
    ground = np.clip(ny ** 2 * (1.0 - smooth(-160.0, 160.0, h)), 0.0, 1.0)
    rgb = []
    for k in range(3):
        albedo = (0.183, 0.169, 0.164)[k] * stone * (1.0 - ground * (0.36, 0.22, 0.46)[k]) * (1.0 - snow)
        albedo += (0.83, 0.91, 1.0)[k] * snow * (0.96 + 0.035 * rock)
        bounce = sky * (0.31 + 0.69 * ny) * (0.20, 0.30, 0.46)[k] * (0.72 + 0.28 * shadow)
        diffuse = direct * (1.74, 0.80, 0.30)[k]
        radiance = albedo * (bounce + diffuse)
        rgb.append(np.uint8(255.0 * np.sqrt(np.clip(radiance / 1.65, 0.0, 1.0)) + 0.5))
    return Image.fromarray(np.stack(rgb, axis=-1))


def build(width=2048):
    set_num_threads(min(5, os.cpu_count() or 1))
    size = width, width * 3 // 4
    start = time.time()
    heights = relief(size)
    print('Relief built', time.time() - start, flush=True)
    scale = 512.0 / width
    shadow = occlusion(ndi.zoom(heights, scale, order=1))
    shadow = ndi.gaussian_filter(shadow, 0.38)
    print('Shadows', time.time() - start, flush=True)
    azimuth = np.linspace(FIRST, FIRST + np.pi * 2, width * len(SECTORS), endpoint=False, dtype='f')
    chunks = []
    for i, (name, *_) in enumerate(SECTORS):
        span = slice(i * width, (i + 1) * width)
        h = heights[:, span]
        light = ndi.zoom(shadow[:, i * 512 : (i + 1) * 512], 1.0 / scale, order=1)
        im = illuminate(h, light, azimuth[span], i)
        im.save(PUBLIC / f'peak{i}.webp', method=5, quality=88)
        # Preserve enough micro-contrast to keep ridges legible on phones.
        im.resize((768, 576), Image.Resampling.LANCZOS).save(PUBLIC / f'ridge{i}.webp', method=5, quality=91)
        # Preserve the sharp silhouette by blending local extrema. Rows are
        # packed with a duplicated edge vertex shared between adjacent tiles.
        grid = ndi.zoom(h, [(129) / size[1], (257) / size[0]], order=1)
        hi = ndi.maximum_filter(h, size=(max(1, size[1] // 224), max(1, size[0] // 380)))
        terrace = ndi.zoom(hi, [(129) / size[1], (257) / size[0]], order=1)
        grid += 0.37 * (terrace - grid)
        chunks.append(grid)
        print(name, grid.min(), grid.max(), time.time() - start, flush=True)
    for i in range(len(chunks)):
        chunks[i][:, 0] = chunks[i - 1][:, -1]
    heights = np.stack(chunks, axis=0)
    assert heights.max() < 2047 and heights.min() > -2047
    np.rint(heights * 16.0).astype('<i2').tofile(PUBLIC / 'relief.bin')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--width', type=int, default=2048)
    build(parser.parse_args().width)
