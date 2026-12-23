"""Build a shared colour/coverage and normal atlas for eleven rider grooms.

Widths are in texture pixels. Each group of fibres follows a common sweep,
then separates into individually shaded, tapered hairs at the ends. No input
bitmaps are required. All geometry using these charts lives in hair.py.
"""

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

from mesh import TAU, ease, mix, unit

# Opaque strand beds, loose locks, flyaways, fine fringe, close-cut scalp.
CHARTS = [(0, 256), (256, 192), (448, 192), (640, 160), (800, 160), (960, 320)]
HEIGHT, WIDTH = 640, 1280


def uv(u, v, chart=0):
    start, width = CHARTS[chart]
    return np.stack([(start + 5.0 + u * (width - 10.0)) / WIDTH, (0.008 + 0.984 * v)], axis=-1)


def field(rng, shape, width):
    x = gaussian_filter(rng.normal(size=shape), width, mode='wrap')
    return x / max(1e-5, np.std(x))


def strands(rng, width, chart):
    y, x = np.indices((HEIGHT, width), dtype=float)
    t = y / (HEIGHT - 1)
    # A small amount of variation spans several adjacent fibres. It should
    # remain visible at the scale of a gameplay camera's first two mip levels.
    wave = np.sin(t * 6.3 + np.cos(x * 0.08))
    sway = field(rng, x.shape, (83, 32)) * 3.4 + 0.8 * wave
    m = x + sway
    value = 0.704 + 0.052 * np.cos(m * 0.32) + 0.052 * np.sin(m * 0.84)
    opacity = np.ones_like(x) if chart == 0 else np.zeros_like(x)
    relief = np.zeros_like(x)
    profiles = [
        (39, 7, 1.8, 5.0, 1.0, 0.0), (18, 8, 1.98, 11.0, 0.75, 0.29), (14, 6, 1.71, 14.0, 0.63, 0.26),
        (6, 4, 1.67, 16.0, 0.81, 0.26), (9, 5, 1.91, 10.0, 0.71, 0.24)
    ]
    groups, n, radius, bend, duration, spread = profiles[chart]
    line = t[:, 0]
    for i in rng.permutation(groups):
        seed = (i + 0.5 + rng.uniform(-0.37, 0.37)) / groups
        center = width * (0.118 + 0.764 * seed if chart else seed)
        phase = rng.uniform(0, TAU)
        wobble = rng.uniform(4, 10)
        drift = rng.uniform(-0.7, 0.7) * bend
        root = center + bend * np.sin(phase + wobble * line) * 0.61 + drift * (line - 0.5)
        if chart == 0:
            root += 3 * np.sin(5 * line + phase)
        tint = rng.uniform(0.62, 0.87)
        last = duration + rng.uniform(-1, 1) * spread * 0.61
        for j in range(n):
            p = phase + rng.uniform(-0.79, 0.79)
            length = last + rng.uniform(-1, 1) * spread * 0.74
            slope = rng.uniform(-0.37, 0.37) * bend
            offset = rng.normal() * (2.6 if chart == 0 else 4.4)
            dx = root + offset + line ** 1.8 * slope + (0.81 + 0.16 * bend) * np.sin(line * (wobble + 2.5) + p)
            dx += 0.51 * np.sin(line * 21 + phase + 1.4 * j)
            band = np.arange(-7, 8)[None, :] + np.floor(dx[:, None]).astype(int)
            if chart:
                band = np.clip(band, 0, width - 1)
            rows = np.arange(HEIGHT)[:, None]
            a = band % width
            r = radius * rng.uniform(0.68, 1.27)
            r *= 1.0 + 0.11 * np.cos(line * 17 + p)
            if chart:
                r *= ease(length + 0.095, length - 0.15, line)
            z = (band - dx[:, None]) / np.maximum(0.001, r[:, None])
            strand = ease(1.16, 0.35, abs(z)) * rng.uniform(0.75, 1.0)
            light = tint + rng.uniform(-0.19, 0.19)
            colour = light + 0.081 * np.cos(2.1 * z) + 0.068 * np.sin(line[:, None] * 9 + p)
            height = 1.0 - np.minimum(1.0, z * z)
            value[rows, a] = mix(value[rows, a], colour, strand)
            relief[rows, a] = mix(relief[rows, a], height, strand)
            opacity[rows, a] += strand * (1 - opacity[rows, a])
    if not chart:
        opacity[:, :25] = 0.49
    if chart:
        opacity *= ease(4.0, 20.0, np.minimum(x, width - x))
        opacity *= ease(1.0, 0.926, t)
        value *= 0.84 + 0.16 * ease(0.0, 0.25, t)
    value += 0.016 * field(rng, x.shape, (5, 0.51))
    relief = relief + 0.14 * wave + value * 1.4
    return value, opacity, relief


def stubble(rng, width):
    # The scalp fades out through a few millimetres of irregular roots.
    t, u = np.indices((HEIGHT, width), dtype=float)
    drift = field(rng, t.shape, (26.0, 6.0))
    line = u + 0.89 * drift + 0.52 * np.sin(t * 0.068 + u * 0.24)
    crossing = t + 0.96 * field(rng, t.shape, (5.7, 3.5))
    flow = field(rng, t.shape, (5.0, 0.61))
    grain = field(rng, t.shape, (2.3, 0.72))
    tip = np.sin(line * 2.51 + 0.37 * crossing)
    relief = flow * 0.27 + grain * 0.23 + drift * 0.073 + tip * 0.30
    value = 0.717 + 0.166 * relief
    root = 0.55 * flow + 0.72 * grain + 0.53 * drift
    opacity = ease(11, 35, t + root * 7.7)
    return value, opacity, relief


def bake():
    from materials import field as pixels, pack

    rng = np.random.default_rng(6651003)
    diffuse = np.empty((HEIGHT, WIDTH, 4))
    normals = np.empty((HEIGHT, WIDTH, 3))
    for j, (left, width) in enumerate(CHARTS):
        part = np.s_[:, left : left + width]
        value, opacity, relief = stubble(rng, width) if j == 5 else strands(rng, width, j)
        dy, dx = np.gradient(relief)
        normal = unit(np.stack([-0.76 * dx, 0.52 * dy, np.ones_like(dx)], axis=-1))
        diffuse[part] = np.stack([value, value, value, np.maximum(0.008, opacity)], axis=-1)
        normals[part] = normal * 0.5 + 0.5
    pack(Image.fromarray(pixels(diffuse)), 'groom', 89)
    pack(Image.fromarray(pixels(normals)), 'groom-n', 83)


if __name__ == '__main__':
    bake()
