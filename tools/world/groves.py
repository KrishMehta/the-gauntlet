"""Rasterise bespoke pine silhouettes from generated branching structures.

The upper and lower atlas rows are views of the same trees. The crown view
fills the canopy when the camera is looking straight into the abyss.
"""

import math
from random import Random

from PIL import Image, ImageDraw

from range import PUBLIC, HERE


def tree(seed):
    rng = Random(172 + seed)
    base = rng.uniform(0.075, 0.21)
    lean = rng.uniform(-0.024, 0.024)
    spread = rng.uniform(0.12, 0.172)
    droop = rng.uniform(0.09, 0.38)
    power = rng.uniform(0.51, 1.02)
    nLevels = rng.randint(19, 28)
    bark = []
    stems = []

    def trunk(y):
        return (y * lean + 0.003 * math.sin(12.0 * y), y, 0.006 * math.cos(17.0 * y))

    for i in range(24):
        v = i / 24.0
        bark.append((trunk(v), trunk((i + 1) / 24.0), 0.014 * (1.0 - v * 0.83), 58))
    for j in range(nLevels):
        t = j / nLevels
        h = base + (1.0 - base) * t + rng.uniform(-0.016, 0.016)
        radius = spread * (1.0 - t) ** power * rng.uniform(0.74, 1.06)
        count = rng.randint(6, 10)
        for k in range(count):
            angle = (k / count + rng.uniform(-0.075, 0.075)) * math.tau
            stem = trunk(h + rng.uniform(-0.033, 0.033) * (1.0 - 0.63 * t))
            x, z = math.cos(angle), math.sin(angle)
            extent = radius * rng.uniform(0.53, 1.13)
            fall = rng.uniform(0.15, 0.55) * (1.0 - t) * 0.48 + droop
            curvature = rng.uniform(0.21, 0.54)

            def branch(u):
                length = u * extent
                return (
                    stem[0] + x * length,
                    stem[1] + length * (curvature * u - fall + 0.3 * t),
                    stem[2] + z * length
                )

            bright = rng.uniform(0.57, 1.0) * (0.71 + 0.26 * t)
            for i in range(14):
                u = (i + 1) / 14.0
                a, b = branch(i / 14.0), branch(u)
                stems.append((a, b, 0.005 + 0.002 * (1.0 - u), int(102 * bright)))
                for direction in (-1.0, 1.0):
                    length = extent * rng.uniform(0.16, 0.42) * (0.26 + 0.74 * (1.0 - u)) + 0.006
                    rise = length * rng.uniform(-1.03, 0.56)
                    end = (
                        b[0] + length * (x * 0.45 + direction * z),
                        b[1] + rise,
                        b[2] + length * (z * 0.45 - direction * x)
                    )
                    value = round(bright * (143.0 + u * 68.0 + rng.uniform(-32.0, 30.0)))
                    stems.append((b, end, 0.006, value))
                    for f in (0.27, 0.56, 0.80, 1.0):
                        p = tuple((1.0 - f) * b[q] + f * end[q] for q in range(3))
                        a = rng.uniform(0.0, math.tau)
                        width = rng.uniform(0.004, 0.015) * (1.0 - t * 0.48)
                        tip = (
                            p[0] + width * math.sin(a),
                            p[1] + rng.uniform(-0.011, 0.013),
                            p[2] + width * math.cos(a)
                        )
                        stems.append((p, tip, rng.uniform(0.004, 0.009), min(255, int(value * (1.0 + 0.23 * f)))))
    return bark + stems


def atlas():
    result = Image.new('RGBA', (1024, 512))
    scale = 3
    for seed in range(8):
        structure = tree(seed)
        for crown in (False, True):
            width, height = 128, 128 if crown else 320
            img = Image.new('RGBA', (width * scale, height * scale))
            draw = ImageDraw.Draw(img)

            def project(p):
                return (
                    (0.50 + 0.97 * p[0] / 0.4) * width * scale,
                    ((0.50 + 0.97 * p[2] / 0.4) if crown else (0.985 - 0.96 * p[1])) * height * scale
                )

            axis = 1 if crown else 2
            structure.sort(key=lambda item: item[0][axis] + item[1][axis])
            for start, end, size, lum in structure:
                draw.line([project(start), project(end)], (lum, lum, lum, 255), max(1, round(size * scale * 300.0)))
            result.paste(img.resize((width, height), Image.Resampling.LANCZOS), (width * seed, 352 if crown else 0))
    result.save(PUBLIC / 'firs.webp', quality=88, method=6)
    bg = Image.new('RGB', result.size, (88, 106, 116))
    bg.paste(result, mask=result.getchannel('A'))
    bg.save(HERE / 'trees.png')


if __name__ == '__main__':
    atlas()
