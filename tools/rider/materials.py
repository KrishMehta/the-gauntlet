"""Generate the rider PBR atlas, strand textures and local web texture assets."""

import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, distance_transform_edt

from mesh import CACHE, OUT, REGIONS, ease


def pack(image, name, quality=88):
    path = CACHE / f'{name}.png'
    image.save(path, compress_level=1)
    subprocess.run(['cwebp', '-quiet', '-m', '5', '-q', str(quality), '-sharp_yuv', path, '-o', OUT / f'{name}.webp'],
                   check=True)


def noise(rng, size, radius=0):
    n = rng.normal(0, 1, size).astype('f')
    if radius:
        n = gaussian_filter(n, radius, mode='wrap')
        n /= np.std(n) + 0.00001
    return n


def field(x):
    return np.uint8(np.clip(x * 255, 0, 255))


def stitch(x, y, h, offset, period, width):
    yy = np.minimum(abs(y - offset), abs(h - y - offset))
    d = np.abs((x + period / 2) % period - period / 2)
    ends = np.maximum(d - period * 0.31, 0)
    seam = np.clip(width + 0.5 - np.hypot(yy, ends), 0.0, 1.0)
    puncture = np.exp(-((d - period * 0.31) ** 2 + yy ** 2) / (width * 1.7) ** 2)
    return seam, puncture


def crest():
    # Backplate inlay. Two folded, hooked wings shelter a descending lance.
    # Drawing coordinates are in loom threads so that edge stitches follow
    # the curve at a constant spacing.
    im = Image.new('L', (1024, 768))
    draw = ImageDraw.Draw(im)

    def points(s, poly):
        return [(512 + s * x, y) for x, y in poly]

    for side in (-1, 1):

        def line(poly, value=255, w=6):
            draw.line(points(side, poly), fill=value, width=w, joint='curve')

        def shape(poly, value=255):
            draw.polygon(points(side, poly), fill=value)

        line([(12, 266), (100, 161), (323, 83), (449, 50), (407, 110)], 166, 4)
        shape([(15, 295), (129, 171), (330, 102), (426, 72), (303, 198), (321, 153), (154, 210), (44, 312)])
        shape([(36, 330), (157, 231), (286, 177), (230, 245), (165, 260), (69, 361)])
        shape([(63, 378), (161, 294), (210, 266), (171, 323), (122, 349), (82, 399)])
        shape([(81, 422), (141, 368), (137, 408), (74, 473)])
        shape([(71, 501), (111, 456), (94, 508), (56, 560)])
        line([(0, 696), (145, 457), (218, 347), (371, 185)], 222, 6)
        line([(0, 719), (153, 466), (236, 343)], 138, 3)
        for k in range(10):
            a = 18 + 10 * k
            line([(a, 674 - 1.63 * a), (a + 6, 664 - 1.63 * a)], 210, 3)
        line([(9, 222), (9, 137), (34, 110), (9, 89)], 212, 5)
        line([(42, 198), (42, 148), (70, 121)], 155, 3)
        line([(0, 263), (58, 332), (0, 408)], 224, 6)
        shape([(0, 295), (31, 336), (0, 377)])
        line([(0, 437), (34, 395), (40, 452), (0, 532)], 204, 6)
        shape([(0, 463), (23, 432), (0, 507)])
        shape([(0, 540), (30, 505), (0, 635)])
    draw.polygon([(512, 41), (528, 81), (512, 107), (496, 81)], fill=245)
    return np.asarray(im, dtype='f') / 255.0


def atlas():
    rng = np.random.default_rng(94027)
    diffuse = np.zeros((2048, 2048, 3), dtype=np.uint8)
    normals = diffuse.copy()
    orm = diffuse.copy()
    for key, (left, top, w, h) in REGIONS.items():
        y, x = np.mgrid[:h, :w].astype('f')
        size = (h, w)
        grain = noise(rng, size)
        pebble = noise(rng, size, 0.9)
        cloudy = noise(rng, size, 7)
        worn = noise(rng, size, 21)
        lines = np.sin(y * 0.23 + cloudy * 0.32 + worn)
        n = grain * 0.10 + pebble * 0.17 + cloudy * 0.32 + worn * 0.50
        v = 0.80 + grain * 0.025 + pebble * 0.03 + cloudy * 0.026 + worn * 0.035
        rough = 0.54 - n * 0.05 + grain * 0.03
        metal = x * 0
        relief = grain * 0.023 + pebble * 0.10 + cloudy * 0.16 + worn * 0.30
        albedo = np.repeat(v[..., None], 3, axis=2)

        def lighten(k):
            albedo[:] += k[..., None]

        if key in ('hide', 'matte', 'belt', 'welt', 'thread', 'quilt', 'sigil', 'scales'):
            # Cells compressed along grain, cut into an elastic height field.
            mask = rng.random(size) < 0.039
            a = distance_transform_edt(~mask)
            b = gaussian_filter(a, 1.4)
            c = np.minimum(1.0, (a - b) * 2.0)
            relief += np.minimum(0.20, c * 0.11)
            lighten(c * 0.03)
            rough += c * 0.027
            if key == 'matte':
                rough += 0.15
        if key in ('steel', 'iron', 'gilt'):
            scratches = gaussian_filter(grain, (0.3, 8.0))
            gray = gaussian_filter(grain, (1.6, 14.0))
            relief = relief * 0.38 + scratches * 0.16 + gray * 0.25
            lighten(scratches * 0.10 + gray * 0.17)
            rough = 0.35 + n * 0.07 + grain * 0.04
            metal[:] = 0.85 if key != 'iron' else 0.69
        if key in ('wool', 'mail', 'weave'):
            weave = np.sin((x + y) * 1.05) * np.sin((x - y) * 1.05)
            relief += weave * 0.09 + lines * 0.12
            lighten(weave * 0.075)
            rough += 0.18
            if key == 'mail':
                qx = x % 17.0
                qy = (y + np.floor(x / 17) % 2 * 7) % 14.0
                links = ease(0.40, 0, abs(np.hypot((qx - 8) / 6.0, (qy - 7) / 5.0) - 1))
                relief += links * 0.74
                rough -= 0.19 * links
                metal += 0.63 * links
                lighten(-0.32 + 0.47 * links)
        if key in ('belt', 'welt', 'thread', 'gilt', 'weave'):
            rim = np.minimum(y, h - y)
            t = 8.0 if key == 'thread' else 12.0
            fac = ease(7.0, 2.0, abs(rim - t))
            bevel = ease(4.0, 8.0, rim)
            relief += bevel * 0.84 - fac * 0.54
            lighten((bevel - 1) * 0.27 - fac * 0.12)
            if key != 'gilt':
                thread, hole = stitch(x, y, h, t + 1, 18.0, 1.65)
                relief += thread * 0.69 - hole * 0.31
                lighten(thread * 0.18 - hole * 0.16)
                rough += thread * 0.2
            else:
                engrave = ease(2.0, 0.3, abs(abs((x % 87.0) - 43.5) + abs(y - 64.0) * 0.97 - 31.0))
                circle = ease(3.0, 1.0, abs(np.hypot((x % 87.0) - 43.5, y - 64.0) - 8))
                relief -= engrave * 0.50 + circle * 0.61
                lighten(-0.38 * engrave - 0.33 * circle)
        if key == 'quilt':
            seam = np.minimum(abs((x + y) % 55 - 27), abs((x - y) % 55 - 27))
            roll = ease(1, 25, seam)
            hole = ease(4, 0, seam)
            relief += 2.8 * roll - hole * 1.1
            lighten((roll - 1) * 0.16 - hole * 0.20)
        if key == 'scales':
            center = x % 72.0 - 36
            rings = (y + center * center * 0.022) % 54.0
            scale = ease(2.0, 48.0, rings)
            edge = ease(5, 1, abs(rings - 5))
            relief += scale * 2.6 - edge * 0.92
            lighten(-0.16 + scale * 0.26 - edge * 0.22)
            metal += 0.28 + scale * 0.24
        if key == 'sigil':
            image = crest()
            thread = np.sin((x * 0.52 + y) * 1.47)
            raised = gaussian_filter(image, 1.08)
            edge = gaussian_filter(image, 4.5) - raised
            relief += raised * 2.3 + image * thread * 0.24 - edge * 0.69
            mark = np.array([0.87, 0.66, 0.36], dtype='f') + n[..., None] * 0.075 + thread[..., None] * 0.055
            base = albedo * np.array([0.224, 0.225, 0.244])
            albedo = base + (mark - base) * image[..., None]
            rough += image * (-0.13 + thread * 0.04)
            metal += image * 0.52
            lighten(-edge * 0.13)
        from leather import finish

        albedo, relief, rough, metal = finish(key, x, y, albedo, relief, rough, metal, noise)
        if key == 'matte':
            import marks

            marks.finish(albedo, relief, rough)
        dy, dx = np.gradient(relief)
        normal = np.stack([-dx, dy, np.ones_like(x)], axis=-1)
        normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
        sl = np.s_[top : top + h, left : left + w]
        diffuse[sl] = field(albedo)
        normals[sl] = field(normal * 0.5 + 0.5)
        orm[sl] = field(np.stack([np.ones_like(x), rough, metal], axis=-1))
    pack(Image.fromarray(diffuse), 'hide', 82)
    pack(Image.fromarray(normals), 'hide-n', 76)
    pack(Image.fromarray(orm), 'hide-r', 76)


def hair():
    from fibres import bake

    bake()


def skin():
    from complexion import SKINS, complexion, brow
    from chart import bake

    for i in range(len(SKINS)):
        bake(i, complexion(i))
    for name in ['eyebrow001', 'eyebrow005']:
        # The CC0 source PNG shares the runtime map's stem. Keep the baked
        # intermediate separate so repeat builds always read the same file.
        path = CACHE / ('tint-' + name + '.png')
        brow(name).save(path, compress_level=1)
        subprocess.run(
            ['cwebp', '-quiet', '-m', '5', '-q', '91', '-sharp_yuv', path, '-o', OUT / (name + '.webp')], check=True
        )
    name = 'eyelashes03'
    subprocess.run(
        [
            'cwebp', '-quiet', '-resize', '256', '256', '-q', '91', CACHE / (name + '.png'), '-o',
            OUT / (name + '.webp')
        ],
        check=True
    )


def irises():
    # Paired iris charts. A dark limbal ring and radial crypts sit behind
    # the clear specular response on the curved eye mesh.
    rng = np.random.default_rng(72108)
    y, x = np.mgrid[:384, :384].astype('f') / 384
    centers = np.array([(0.291, 0.709), (0.709, 0.291)])
    left = x < y
    xx = x - np.where(left, centers[0, 0], centers[1, 0])
    yy = y - np.where(left, centers[0, 1], centers[1, 1])
    r = np.hypot(xx, yy) / 0.127
    theta = np.arctan2(yy, xx)
    wave = noise(rng, r.shape, 1.35)
    arc = theta + 0.036 * wave
    fibres = (
        0.162 * np.sin(137 * arc + 2 * r)
        + 0.167 * np.sin(46 * theta - 2 * r + wave)
        + 0.085 * np.sin(17 * arc + 7 * r)
    )
    ring = 0.87 + 0.12 * np.sin(r * 14 + wave * 0.84) + fibres * 0.85 + 0.077 * wave
    shade = 0.78 - 0.14 * np.minimum(1.0, yy / 0.128) ** 2
    sclera = np.array([0.824, 0.793, 0.746]) * (0.93 + 0.09 * shade + 0.026 * wave)[..., None]
    # Each pair has a distinctive outer iris and an inner ring of pigment.
    colours = [
        ('827953', '9b753c'), ('54351d', '754022'), ('5b3522', '894f2c'), ('815d30', '9f732e'),
        ('788995', '526a79'), ('5e3a22', '8a5532'), ('7c8b58', '8f7946'), ('7e4a22', 'ad6728'),
        ('563427', '7f482a'), ('816435', 'a87d38'), ('64819b', '52697a')
    ]
    for i, (outer, centre) in enumerate(colours):
        color = np.array(list(bytes.fromhex(outer))) / 255.0
        inner_color = np.array(list(bytes.fromhex(centre))) / 255.0
        inner = ease(0.649, 0.402, r + 0.031 * wave + 0.025 * np.sin(31.0 * theta))[..., None]
        base = ((1.0 - inner) * color + inner * inner_color) * ring[..., None]
        edge = ease(0.992, 0.797, r)[..., None]
        iris = 0.087 * (1.0 - edge) + base * edge
        pupil_radius = [0.338, 0.391, 0.379, 0.367, 0.342, 0.372, 0.341, 0.388, 0.406, 0.348, 0.354][i]
        pupil = ease(pupil_radius - 0.046, pupil_radius + 0.076, r + 0.012 * wave)[..., None]
        iris = np.array([0.052, 0.039, 0.042]) * (1.0 - pupil) + iris * pupil
        blend = ease(0.909, 1.085, r)[..., None]
        image = (1.0 - blend) * iris + blend * sclera
        pack(Image.fromarray(field(image)), f'eyes-{i}', 93)


def pores():
    # A subtle normal field shared by the rider charts. No lighting is
    # painted onto the skin. The shape follows the scene's actual sun.
    rng = np.random.default_rng(94459)
    size = (768, 384)
    h = 0.54 * noise(rng, size, 0.41) + 0.16 * noise(rng, size, 1.23) + 0.17 * noise(rng, size, 3.25)
    dy, dx = np.gradient(h)
    n = np.stack([-0.36 * dx, -0.36 * dy, np.ones(size)], axis=2)
    n = 0.5 + 0.5 * n / np.linalg.norm(n, axis=2)[..., None]
    pack(Image.fromarray(field(n)), 'skin-n', 75)


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    for fn in [atlas, skin, hair, irises, pores]:
        if len(sys.argv) == 1 or fn.__name__ in sys.argv:
            fn()
