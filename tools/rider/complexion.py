"""Build skin and eyebrow PBR maps from the local CC0 reference set.

All design work is in calibrated millimetres on the wearable head mesh.
The offline bake samples those fields in both UV islands, including across
their boundary under the ears. No projections or decals run in the game.
"""

import numpy as np
from numba import njit
from PIL import Image
from scipy.ndimage import gaussian_filter, distance_transform_edt

from face import Face, SIZE, FACE_RECT, NECK_RECT, EXPRESSION, wound
from mesh import CACHE, ease

LIGHT_F = 'young_lightskinned_female_diffuse'
DARK_F = 'young_darkskinned_female_diffuse'
LIGHT_M = 'young_lightskinned_male_diffuse'
SKINS = [
    LIGHT_F, DARK_F, LIGHT_M + '3', LIGHT_M, LIGHT_M, LIGHT_M + '3', LIGHT_F + '3', LIGHT_M, LIGHT_M, LIGHT_M + '3',
    LIGHT_M
]


@njit(cache=True)
def raster(points, pixels, tri, w, h):
    # Recover the skin position at each texel by inverse mapping triangles.
    atlas = np.zeros((h, w, 3), dtype=np.float32)
    for a, b, c in tri:
        ax, ay = pixels[a] - 0.5
        bx, by = pixels[b] - 0.5
        cx, cy = pixels[c] - 0.5
        det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
        if abs(det) < 1.0e-8:
            continue
        for y in range(int(np.ceil(min(ay, by, cy))), 1 + int(max(ay, by, cy))):
            for x in range(int(np.ceil(min(ax, bx, cx))), 1 + int(max(ax, bx, cx))):
                u = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / det
                v = ((y - ay) * (bx - ax) - (x - ax) * (by - ay)) / det
                if u < 0 or v < 0 or u + v > 1:
                    continue
                for i in range(3):
                    atlas[y, x, i] = points[a, i] * (1 - u - v) + points[b, i] * u + points[c, i] * v
    return atlas


def brow(name):
    # The original hair albedo is jet black. Retain its wisps and their
    # relative shades, with colour supplied by each rider's vertex tint.
    im = Image.open(CACHE / (name + '.png')).convert('RGBA')
    rgba = np.array(im)
    shade = 0.77 + 0.23 * ease(0, 35, rgba[:, :, 0].astype(float))
    rgba[:, :, :3] = np.rint(shade[:, :, None] * 255).astype('uint8')
    rgba[:, :, 3] = np.minimum(255, rgba[:, :, 3] * 1.15)
    return Image.fromarray(rgba).resize((256, 256), Image.Resampling.LANCZOS)


def complexion(index):
    f = Face(index)
    source = Image.open(CACHE / (SKINS[index] + '.png')).convert('RGB')
    image = np.concatenate([np.asarray(source.crop(rect), dtype='f') for rect in (FACE_RECT, NECK_RECT)])
    _, tri, p, pixels, deep = f.chart()
    assert np.all((pixels > 1) & (pixels < np.asarray(SIZE) - 1))
    coord = raster(p * 1000, pixels, tri[~deep[tri].any(1)], *SIZE)
    valid = coord[:, :, 1] > 0
    details(f, image, valid, coord)
    # Extend map edges into the gutter to avoid bleeding at low mip levels.
    dist, near = distance_transform_edt(~valid, return_indices=True)
    fill = (dist > 0) & (dist < 12)
    image[fill] = image[near[0, fill], near[1, fill]]
    # Tiny dedicated swatches for the mouth lining and the tooth enamel.
    image[1426:1478, 16:68] = [121, 52, 48]
    image[1426:1478, 700:752] = [242, 231, 216]
    return Image.fromarray(np.clip(image, 0, 255).astype('uint8'))


def freckles(rng, uv, density, shape):
    """Overlapping tiny freckles, grouped sun spots and larger birthmarks."""
    result = np.zeros(shape, dtype='f')
    for scale, rate, pigment in (
        (0.51, 0.042, 0.22),
        (0.94, 0.014, 0.23),
        (1.32, 0.004, 0.26),
        (1.86, 0.00065, 0.26)
    ):
        layer = np.zeros_like(result)
        pick = rng.random(density.shape) < rate * density
        layer[uv[0][pick], uv[1][pick]] = rng.uniform(0.28, 1.0, pick.sum())
        layer = gaussian_filter(layer, scale)
        result += layer * (2 * np.pi * scale * scale) * pigment
    return np.minimum(0.48, result[uv])


@njit(cache=True)
def bristles(u, v, angle, length, width, height):
    result = np.zeros((height, width), dtype=np.float32)
    for i in range(len(u)):
        steps = int(np.ceil(length[i] * 1.8))
        dx = np.cos(angle[i]) * length[i]
        dy = np.sin(angle[i]) * length[i]
        for n in range(1 + steps):
            t = n / steps
            x = u[i] + dx * t
            y = v[i] + dy * t
            ix = int(x)
            iy = int(y)
            if ix < 0 or ix + 1 >= width or iy < 0 or iy + 1 >= height:
                continue
            a = x - ix
            b = y - iy
            strength = 1.0 - 0.58 * t * t
            result[iy, ix] = max(result[iy, ix], strength * (1 - a) * (1 - b))
            result[iy + 1, ix] = max(result[iy + 1, ix], strength * (1 - a) * b)
            result[iy, ix + 1] = max(result[iy, ix + 1], strength * a * (1 - b))
            result[iy + 1, ix + 1] = max(result[iy + 1, ix + 1], strength * a * b)
    return result


def beard_growth(index, x, y, z, lip):
    """Coverage and direction fields in the local face frame (mm)."""
    a = abs(x)
    sweep = lip - 11.1 + 0.0135 * a * a
    upper = ease(27, 18, a) * ease(6.4, 1.5, abs(sweep))
    upper *= 0.57 + 0.43 * ease(0.1, 5, a)
    corner = 0.63 * ease(29, 23, a) * ease(18, 23, a) * ease(-12, -3, lip) * ease(11, 4, lip)
    centre = ease(11, 6, a) * ease(-8, -13, lip) * ease(-24, -21, lip)
    chin = ease(-11, -24, lip) * ease(-53, -37, lip) * ease(-50, -97, z)
    jaw = ease(16, 39, a) * ease(-33, -66, y + 1.05 * (60 - a)) * ease(-119, -97, y) * ease(-34, -77, z)
    side = ease(46, 68, a) * ease(-3, -36, y) * ease(-92, -62, y) * ease(-42, -77, z)
    growth = np.maximum.reduce([upper, corner, centre, chin, jaw, side])
    growth *= ease(-28, -64, z)
    # Leave the mucosal margin and earlobes completely clear.
    clear = ease(0.85, 1.28, np.hypot(a / 23.0, (lip + 0.12) / 8.75))
    growth *= clear * ease(77, 61, a)
    if index == 8:
        growth *= 0.46 + 0.54 * ease(-39, -69, y)
    return growth, upper, side


def beard(rng, index, uv, x, y, z, lip, shape):
    """Grade growth by anatomical region, then lay individual short hairs."""
    amount = [0, 0, 0.04, 0.14, 0, 1.0, 0, 0.045, 0.46, 0.19, 0.03][index]
    growth, upper, side = beard_growth(index, x, y, z, lip)
    # The face island is rotated. Its horizontal texture direction leads
    # from the forehead toward the chin, with the whiskers sweeping out.
    pick = rng.random(x.shape) < growth * (0.035 + 0.11 * amount + 0.19 * amount * upper)
    angle = np.sign(x) * (0.23 + upper * 1.07 + side * 0.22)
    angle = angle[pick] + rng.normal(0, 0.31, pick.sum())
    length = rng.uniform(0.8, 2.9, pick.sum()) * (0.36 + 0.99 * amount ** 2)
    roots = bristles(uv[1][pick].astype(float), uv[0][pick].astype(float), angle, length, shape[1], shape[0])
    if index == 8:
        roots = gaussian_filter(roots, 0.47)
    hair = np.minimum(1.0, roots[uv] * 1.22)
    density = (0.325 + 0.09 * upper) * amount * growth
    return density + (1.0 - density) * hair * (amount ** 0.72) * 0.56 * np.sqrt(growth)


def relic(x, y, z):
    """Tapered ink branches around the left side of the throat."""
    azimuth = np.arctan2(-x, -z - 19) * 50 + 4.2 - 3.4 * np.sin(0.134 * (y - 1506))
    azimuth += 0.14 * np.sin(0.86 * y - 0.51 * x) + 0.075 * np.sin(0.92 * y + 0.27 * x)
    line = np.zeros_like(x)
    paths = [
        # Each station is (height above the ground, arc around neck, radius).
        [
            (1401, -2, 0.10), (1443, 6, 0.9), (1478, 16, 2.4), (1496, 25, 1.8), (1515, 37, 3.25), (1530, 53, 3.1),
            (1548, 62, 1.3), (1574, 78, 0.05)
        ],
        [(1427, 28, 0.1), (1458, 31, 0.85), (1492, 40, 2.4), (1519, 55, 3.9), (1539, 62, 2.2), (1574, 78, 0.05)],
        [(1442, 66, 0.1), (1483, 72, 3.8), (1509, 69, 4.1), (1534, 67, 2.2), (1574, 78, 0.05)],
        [(1461, 82, 0.1), (1503, 81, 2.5), (1515, 76, 1.7), (1534, 69, 0.05)],
        [(1466, 11, 0.05), (1480, 12, 0.8), (1494, 19, 1.3), (1508, 25, 1.15), (1515, 36, 1.0), (1524, 45, 0.1)],
        [(1476, 16, 0.1), (1494, 12, 0.7), (1499, 12, 0.15)],
        [(1517, 23, 0.05), (1530, 38, 1.45), (1535, 49, 1.5), (1544, 60, 0.05)],
        [(1532, 36, 0.05), (1540, 47, 1.0), (1548, 55, 0.1)],
        [(1461, 35, 0.1), (1486, 45, 1.1), (1502, 47, 0.3), (1513, 52, 0.05)]
    ]
    from scipy.interpolate import PchipInterpolator

    for path in paths:
        h, arc, r = np.asarray(path).T
        take = (y > h[0]) & (y < h[-1]) & (x < 0)
        target = PchipInterpolator(h, arc)(y[take])
        width = PchipInterpolator(h, r)(y[take])
        distance = np.abs(azimuth[take] - target) - width
        line[take] = np.maximum(line[take], ease(0.8, -0.7, distance))
    return line


def details(f, image, valid, coord):
    i = f.index
    rng = np.random.default_rng(120093 + i)
    # The jaw shades the nape all the way around the open collar.
    # A hard cut through the neck would leave a visible line on rotation.
    uv = np.nonzero(valid if i == 8 else valid & (coord[:, :, 2] < 16))
    x, h, z = coord[uv].T
    y = h - f.joints['eye.R'][0, 1] * 1000
    lip = h - f.points[474, 1] * 1000
    a = abs(x)
    front = ease(-66, -106, z)
    eye = front * np.exp(-(((a - 31) / 22) ** 2) - ((y - 2) / 10.5) ** 2)
    cheek = front * np.exp(-(((a - 39) / 24) ** 2) - ((y + 26) / 18) ** 2)
    nose = front * np.exp(-((a / 17) ** 2) - ((y + 26) / 18) ** 2)
    # Warm capillaries on the cheeks and bridge of the nose. Vary exposure,
    # eye shadow and lip tones between portraits while retaining the pores.
    albedo = image[uv]
    redness = [0.09, 0.035, 0.047, 0.064, 0.17, 0.07, 0.108, 0.041, 0.039, 0.08, 0.071][i]
    albedo *= 1.0 - (redness * (cheek + nose * 0.82))[:, None] * np.array([0.22, 1.0, 0.56])
    shadow = [0.15, 0.12, 0.15, 0.12, 0.17, 0.1, 0.215, 0.135, 0.125, 0.12, 0.12][i]
    albedo *= 1.0 - (eye * shadow)[:, None] * np.array([0.95, 1.0, 0.89])
    mouth = ease(26, 18, a) * ease(11, 6, abs(lip + 0.06 * a)) * front
    albedo *= 1.0 - (mouth * (0.14 if not f.male else 0.074))[:, None] * [0.36, 1.0, 0.29]
    # Fine lines stay in the areas compressed by the smile or frown.
    _, left, right, smile_l, smile_r = EXPRESSION[i]
    joy = np.where(x < 0, smile_l, smile_r)
    dimple = np.exp(-(((a - 29) / 3.8) ** 2) - ((lip - 3) / 6.4) ** 2)
    fold = a - 27.0 + 0.039 * lip + 0.017 * lip ** 2
    smile_line = np.exp(-((fold / 1.9) ** 2) - ((lip - 10) / 10.2) ** 2)
    temple = np.exp(-(((a - 45) / 7) ** 2) - ((y + 5 - 0.24 * (a - 44)) / 0.75) ** 2)
    brow = np.exp(-(((a - 2.1 - 0.009 * y * y) / 1.17) ** 2) - ((y - 12) / 10.0) ** 2)
    worry = left + right
    crease = joy * (0.206 * dimple + 0.112 * smile_line + 0.143 * temple) + 0.112 * worry * brow
    albedo *= 1.0 - (crease * front)[:, None]
    # Small clusters break up the otherwise even complexion, especially the
    # dense band of freckles over Sawyer's nose and across the cheeks.
    abundance = [0.19, 0.035, 0.1, 2.6, 0.09, 0.11, 0.17, 0.095, 0.092, 0.32, 0.25][i]
    exposure = (
        (0.018 + 0.74 * cheek + 0.86 * nose + front * 0.19 * np.exp(-(((y - 30) / 24) ** 2)))
        * ease(67, 48, y)
        * (1 - eye)
        * ease(-106, -68, y)
    )
    if i == 3:
        exposure *= 0.77 + 0.25 * ease(-12.0, 18.0, y)
        exposure += front * 0.095 * np.exp(-(((y - 29.0) / 19.0) ** 2))
    specks = freckles(rng, uv, exposure * abundance, image.shape[:2])
    albedo *= 1.0 - specks[:, None] * ([0.98, 1.04, 1.16] if i == 3 else [0.85, 1.06, 1.01])
    if f.male and i != 4:
        hair = beard(rng, i, uv, x, y, z, lip, image.shape[:2])
        albedo *= 1.0 - hair[:, None] * [0.95, 0.91, 0.87]
    if i == 8:
        # Dark, faded ink under the surface, visible above the collar.
        # The shadow beneath the mandible covers both UV islands. Vary
        # it around the sternocleidomastoid, ending in the shirt opening.
        throat = ease(1573, 1538, h) * ease(-103, -70, z)
        low = ease(1483, 1437, h)
        notch = np.exp(-(((a - 17 - (h - 1404) * 0.26) / 8.8) ** 2))
        hollow = np.exp(-(((a - 28 - (h - 1404) * 0.18) / 13.2) ** 2))
        sides = ease(6, 56, a)
        # Compression where the jaw meets the throat, with a shallow
        # groove below the larynx and a soft highlight on each tendon.
        valley = np.exp(-(((a - 6) / 9.0) ** 2) - ((h - 1452) / 14.0) ** 2)
        cords = np.exp(-(((a - 16.0 - (h - 1450) * 0.53) / 5.8) ** 2) - ((h - 1487) / 60.0) ** 2)
        ao = 0.17 * throat + 0.15 * low + (0.14 * sides + 0.10 * hollow - 0.078 * notch) * low
        ao += 0.064 * valley - 0.060 * cords
        ao *= 1.0 - 0.62 * ease(0.0, 56.0, z) * ease(1490.0, 1550.0, h)
        ao += 0.085 * np.exp(-(((h - 1534) / 22.0) ** 2)) * throat
        albedo *= 1.0 - ao[:, None] * [0.98, 1.0, 1.075]
        ink = relic(x, h, z) * (0.96 + 0.035 * rng.random(len(x)))
        albedo *= 1.0 - ink[:, None] * [0.495, 0.405, 0.285]
        # Old scar tissue reflects as an irregular, thin thread with a
        # brown edge, interrupted at the brow. Keep pigment off the lashes.
        distance = wound(x, y) + rng.normal(0, 0.159, len(x))
        scale = ease(-31, -8, y) * ease(42, 21, y) * ease(-81, -110, z)
        width = 0.96 + 0.169 * np.sin(1.43 * y) + 0.12 * np.sin(0.67 * y + 1.2)
        rim = scale * ease(2.06, 0.41, abs(distance) / width)
        albedo *= 1.0 - rim[:, None] * [0.15, 0.25, 0.195]
        core = scale * ease(0.91, 0.16, abs(distance - 0.22) / width)
        raised = 0.78 + 0.28 * np.sin(y * 1.64 - 0.61) + rng.normal(0, 0.126, len(x))
        albedo += core[:, None] * raised[:, None] * [66, 67, 64]
    image[uv] = albedo
