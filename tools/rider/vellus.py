"""Sculpt the brow and lash lines on the fitted skin, in head-local mm."""

import numpy as np
from scipy.interpolate import CubicSpline, LinearNDInterpolator, NearestNDInterpolator
from scipy.spatial import cKDTree

from features import UPPER, LOWER
from likeness import project
from mesh import ease, unit, tint, mag


class Forehead:
    """Visible surface of the frontal bone, independent of UV seams."""

    def __init__(self, f, m):
        record, _ = m.meshes['Face'][0]
        p = record['POSITION'].copy()
        if f.opening:
            p += record['morph:Smile']
        self.figure = f.figure
        self.index = f.index
        p = (p - self.figure.origin) * 1000.0
        x, y, z = p.T
        n = record['NORMAL']
        good = (y > -16.0) & (y < 52.0) & (abs(x) < 74.0) & (z < -67.0) & (n[:, 2] < -0.19)
        good &= record['TEXCOORD_0'][:, 0] > 0.14
        pts = p[good]
        values = np.column_stack((pts[:, 2], n[good]))
        self.lookup = LinearNDInterpolator(pts[:, :2], values)
        self.nearest = NearestNDInterpolator(pts[:, :2], values)
        self.skin = record['COLOR_0']
        self.points = p

    def sample(self, xy):
        depth = self.lookup(xy)
        missing = ~np.isfinite(depth[..., 0])
        if np.any(missing):
            depth[missing] = self.nearest(xy[missing])
        return np.concatenate([xy, depth[..., :1]], axis=-1), unit(depth[..., 1:])

    def screen(self, xy):
        p, _ = self.sample(xy)
        return project(self.index, p * 0.001 + self.figure.origin)

    def arch(self, side):
        # Register the five guides along each brow. The restrained prior
        # keeps the tail on the forehead in foreshortened poses.
        target = self.figure.target['brow'][side * 5 : side * 5 + 5]
        if not side:
            target = target[::-1]
        sign = -1 if side else 1
        prior = np.array([[11.0, 11.0], [20.0, 14.0], [31.0, 16.0], [43.0, 16.0], [52.0, 11.0]])
        prior[:, 0] *= sign
        roots = prior.copy()
        spring = np.array([[2.0, 0.0], [0.0, 0.38]])
        for _ in range(8):
            uv = self.screen(roots)
            dx = (self.screen(roots + [0.1, 0.0]) - uv) * 10.0
            dy = (self.screen(roots + [0.0, 0.1]) - uv) * 10.0
            J = np.stack([dx, dy], axis=-1)
            jt = np.swapaxes(J, 1, 2)
            bias = (prior - roots) @ spring
            d = np.linalg.solve(jt @ J + spring, jt @ (target - uv)[:, :, None] + bias[:, :, None])
            roots += np.clip(d[:, :, 0], -2.5, 2.5)
        if self.index == 8:
            roots[:, 0] += sign * np.array([-1.67, -0.74, 0.0, 1.5, 3.7])
            roots[:, 1] += np.array([-0.26, -0.99, -0.44, 0.27, 0.04])
        if self.index == 10:
            roots[:, 1] += np.array([1.12, 0.19, -0.2, 0.0, 0.0])
        return roots


def strips(m, layer, origin, guide, normals, width, color, swatch, moves=None):
    """Vary the width and tip of each curved strand. No planar hair stack."""
    count, sections = guide.shape[:2]

    def shape(p):
        tangent = np.gradient(p, axis=1)
        cross = unit(np.cross(tangent, normals))
        delta = cross * width[..., None] * 0.5
        values = np.stack([p - delta, p + delta], axis=2)
        return values.reshape(count, sections * 2, 3)[:, :-1]

    p = shape(guide)
    n = np.repeat(normals, 2, axis=1)[:, :-1]
    indexes = np.arange(sections * 2 - 3)
    tri = np.c_[indexes, indexes + 1, indexes + 2]
    tri[1::2] = tri[1::2, ::-1]
    tri = tri + (np.arange(count) * (sections * 2 - 1))[:, None, None]
    uv = np.broadcast_to(np.asarray(swatch) / 256.0, (*p.shape[:2], 2))
    c = np.broadcast_to(color[:, None, :], p.shape)
    targets = {k: (shape(v) - p) * 0.001 for k, v in moves.items()} if moves else None
    m.append(p * 0.001 + origin, tri, uv, 'Head', c, n, targets, layer=layer)


def path(points):
    s = np.r_[0.0, np.cumsum(mag(np.diff(points, axis=0)))]
    return CubicSpline(s / s[-1], points, bc_type='natural'), s[-1]


def brow(m, field, side, rng, name, tone, scar):
    i = field.index
    gain = [0.88, 1.03, 1.30, 1.07, 1.05, 1.04, 0.97, 1.29, 1.40, 1.19, 1.08][i]
    center, length = path(field.arch(side))

    def radius(u):
        return gain * np.interp(u, [0.0, 0.05, 0.16, 0.44, 0.66, 0.83, 1.0],
                                [2.6, 3.68, 4.2, 3.94, 3.62, 2.93, 1.91])

    def surface(u, elevation):
        xy = center(u)
        xy[..., 1] += elevation
        return field.sample(xy)

    # Occlusion beneath the roots follows the actual surface distance.
    # It also gives the arch a continuous falloff when individual hairs
    # approach a fraction of a pixel or are removed at the lower LOD.
    t = np.linspace(0.0, 1.0, 71)
    p, _ = surface(t, 0.0)
    dist, k = cKDTree(p).query(field.points)
    shadow = np.exp(-((dist / (1.04 * radius(t[k]))) ** 2))
    strength = [0.25, 0.35, 0.37, 0.29, 0.14, 0.32, 0.31, 0.37, 0.52, 0.38, 0.31][i]
    shadow *= 0.9 + 0.1 * ease(0.0, 0.21, t[k])
    shadow *= 1.0 - 0.55 * ease(0.76, 1.0, t[k])
    if i == 8 and side:
        shadow *= ease(0.39, 1.84, abs(scar(*field.points[:, :2].T)))
    field.skin *= 1.0 - strength * shadow[:, None]

    # Soft, fine undercoat using the alpha pattern from the grooming atlas.
    samples = [11, 21, 31, 51, 71, 96, 121, 146, 171, 196, 221, 241]
    if name == 'eyebrow005':
        mid = [106, 103, 103, 102, 101, 101, 102, 102, 102, 105, 113, 131]
        opacity = [15, 15, 15, 13, 16, 17, 19, 19, 19, 19, 14, 4]
        swatch = [24.5, 103.5]
    else:
        mid = [107, 103, 100, 95, 92, 90, 89, 90, 95, 102, 113, 124]
        opacity = [21, 28, 24, 21, 17, 16, 15, 11, 11, 9, 6, 3]
        swatch = [71.5, 92.5]
    # A denser grid keeps the coat above the arc of the orbital rim
    # and makes the channel through the left brow just scar-width.
    cols = 45 if i == 8 and side else 30
    u, v = np.meshgrid(np.linspace(0.0, 1.0, cols), np.linspace(-1.0, 1.0, 6))
    q, n = surface(u, -v * radius(u) * 1.31)
    q += n * 0.41
    j = np.arange(cols - 1)[None, :] + cols * np.arange(5)[:, None]
    faces = np.array([[j, j + 1, j + cols], [j + 1, j + cols + 1, j + cols]]).transpose(0, 2, 3, 1).reshape(-1, 3)
    if i == 8 and side:
        d = scar(*q.reshape(-1, 3)[:, :2].T)[faces]
        faces = faces[np.abs(d.mean(1)) > 0.72]
    tex = 9.0 + u * 231.0
    vtex = np.interp(tex, samples, mid) + v * np.interp(tex, samples, opacity) * 0.70
    uv = np.stack([tex, vtex], axis=2) / 256.0
    m.append(q * 0.001 + field.figure.origin, faces[:, ::-1] if side else faces, uv, 'Head', tone, n, layer='Brow')

    # Arch hairs start upright near the glabella and flatten toward the tail.
    count = int((224 if i == 8 else 202) * gain)
    u = rng.uniform(-0.017, 0.912, size=(count, 1))
    u += 0.026 * rng.normal(size=u.shape) * ease(0.29, 0.0, u)
    rise = 1.0 - ease(0.04, 0.38, u)
    if i == 8:
        rise *= 1.12
    if i == 10:
        rise *= 0.82
    l = rng.uniform(3.65, 7.6, size=u.shape) * (1.0 - 0.47 * rise)
    t = np.array([0.0, 0.38, 0.7, 1.0])
    s = u + l * t / length
    r = rng.uniform(-1.0, 1.0, size=u.shape)
    start = r * (1.0 - 0.42 * rise) - 0.34 * rise
    bend = rng.normal(0.54, 0.26, size=u.shape)
    stop = 0.41 * start + 0.75 * rise + rng.normal(0.08, 0.38, size=u.shape)
    if i == 8:
        s -= rise * (0.046 * t - 0.024 * t * t)
        start -= 0.08
        stop += 0.23 * rise
    height = start * (1.0 - t) + stop * t + bend * t * (1.0 - t) + rng.normal(0.0, 0.13, size=u.shape)
    hair, normal = surface(s, radius(s) * height)
    depth = 0.22 + 0.56 * np.sin(t * 2.4) + rng.uniform(-0.17, 0.36, size=u.shape)
    hair += normal * depth[..., None]
    mask = np.ones(count, dtype=bool)
    if i == 8 and side:
        d = scar(hair[..., 0], hair[..., 1])
        mask = (d > 0.42).all(1) | (d < -0.42).all(1)
    if i == 8:
        mask &= rng.uniform(0.0, 1.0, count) > (0.21 * rise[:, 0] + 0.18 * ease(0.78, 1.0, u[:, 0]))
    strand = rng.uniform(0.192, 0.39, size=u.shape) * np.array([0.62, 1.0, 0.58, 0.0])
    strand *= 0.58 + 0.42 * ease(-0.018, 0.13, u)
    color = tint(tone) * rng.uniform(0.68, 1.62, size=u.shape)
    if i == 4:
        color *= rng.uniform(1.03, 1.58, size=u.shape)
    strips(m, 'Brow', field.figure.origin, hair[mask], normal[mask], strand[mask], np.clip(color[mask], 0.0, 1.0),
           swatch)


def lashes(m, f, side, rng, upper):
    ids = (UPPER if upper else LOWER) + 6784 * side
    root = (f.points[ids] - f.figure.origin) * 1000.0
    edge, _ = path(root)
    closed, _ = path(root + f.blink[ids] * f.scale * 1000.0)
    gain = [1.06, 1.15, 0.93, 0.84, 0.78, 0.81, 1.08, 0.91, 0.89, 0.82, 0.79][f.index]
    count = int((87 if upper else 34) * gain)
    s = np.linspace(0.16, 0.98, count)[:, None] + rng.normal(0.0, 0.006, (count, 1))
    u = np.array([0.0, 0.34, 0.71, 1.0])
    fan = 0.16 + 0.66 * s ** 1.5 + rng.normal(0.0, 0.087, size=s.shape)
    fan *= -1.0 if side else 1.0
    curve = rng.normal(0.0, 0.08, size=s.shape)
    profile = np.maximum(0.0, np.sin((s - 0.063) * np.pi * 0.855)) ** 0.68
    length = gain * (7.7 if upper else 2.5) * profile * rng.uniform(0.74, 1.15, size=s.shape)
    width = rng.uniform(0.13, 0.24, size=s.shape) * (1.08 if upper else 0.56) * [0.9, 1.0, 0.53, 0.0]
    variance = rng.uniform(0.0, 0.33, size=s.shape)
    normal = unit(
        np.c_[np.full(count, -0.21 if side else 0.21), np.full(count, 0.3 if upper else -0.2), np.full(count, -1.0)]
    )
    normal = np.broadcast_to(normal[:, None, :], (count, len(u), 3))

    def shape(curve_at, blink):
        root = curve_at(s)
        x = length * (fan * u + 0.06 * u * u)
        z = -length * (0.97 * u - 0.31 * u * u)
        if upper:
            y = length * ((-0.14 + curve) * u + 0.49 * u * u - blink * (0.58 * u + 0.14 * u * u))
            y += variance + 0.12
        else:
            y = -length * ((0.4 + curve) * u + 0.3 * u * u) - variance
        return root + np.stack([x, y, z], axis=2)

    p = shape(edge, 0.0)
    target = shape(closed, 1.0)
    color = np.broadcast_to(tint('ffffff'), (count, 3))
    strips(m, 'Lashes', f.figure.origin, p, normal, width, color, [62.5, 21.5], {'Blink': target})


def groom_face(m, f, atlas, tone, scar):
    field = Forehead(f, m)
    rng = np.random.default_rng(29301 + f.index)
    for side in (0, 1):
        brow(m, field, side, rng, atlas, tone, scar)
        for upper in [True, False]:
            lashes(m, f, side, rng, upper)
    if f.index in (5, 8):
        swatch = [24.5, 100.5] if f.index == 8 else [71.5, 89.5]
        stubble(m, f, rng, swatch, tone)


def lash_tint(f, vi, color):
    """Warm wet edge on the lower lid, soft occlusion under the upper lashes."""
    eye = (f.points[vi] - f.figure.origin) * 1000.0
    for side in (0, 1):

        def bed(loop):
            samples = (f.points[loop + 6784 * side] - f.figure.origin) * 1000.0
            s, _ = path(samples)
            distance, _ = cKDTree(s(np.linspace(0.0, 1.0, 55))).query(eye)
            return distance

        top = bed(UPPER)[:, None]
        lower = bed(LOWER)[:, None]
        color *= 1.0 - np.exp(-((top / 0.94) ** 2)) * [0.68, 0.71, 0.69]
        color *= 1.0 - np.exp(-((top / 2.57) ** 2)) * [0.15, 0.16, 0.14]
        color *= 1.0 - np.exp(-((lower / 0.92) ** 2)) * [0.21, 0.32, 0.24]
        color *= 1.0 - np.exp(-((lower / 2.4) ** 2)) * [0.07, 0.09, 0.06]


def stubble(m, f, rng, swatch, tone):
    """Scatter tapered bristles weighted by the beard coverage on the skin."""
    from complexion import beard_growth

    record, faces = m.meshes['Face'][0]
    skin = (record['POSITION'] - f.figure.origin) * 1000.0
    x, y, z = skin.T
    lip = (record['POSITION'][:, 1] - f.points[474, 1]) * 1000.0
    growth, upper, side = beard_growth(f.index, x, y, z, lip)
    exterior = (record['TEXCOORD_0'][:, 0] > 0.14) & (record['NORMAL'][:, 2] < 0.65)
    a, b, c = skin[faces].transpose(1, 0, 2)
    density = growth ** 1.72 * (1.0 + 1.47 * upper + 0.56 * side)
    density *= ease(-75.0, -109.0, z) + 0.42 * side
    density *= ease(-117.0, -91.0, y) * ease(-19.0, -42.0, y)
    density *= ease(-0.18, 0.22, np.maximum(0.0, -record['NORMAL'][:, 2]))
    mass = mag(np.cross(b - a, c - a)) * density[faces].mean(1) * exterior[faces].all(1)
    heavy = f.index == 5
    count = 1970 if heavy else 1180
    select = rng.choice(len(faces), count, replace=True, p=mass / mass.sum())
    base = faces[select]
    weights = rng.dirichlet(np.ones(3), size=count)

    def surface(values):
        return np.einsum('ij,ij...->i...', weights, values[base])

    position = surface(skin)
    n = unit(surface(record['NORMAL']))
    fringe = surface(growth)
    arch = surface(upper)
    angle = np.sign(position[:, 0]) * (0.22 + arch * 0.55 + surface(side) * 0.17)
    angle += rng.normal(0.0, 0.21 if heavy else 0.42, size=count)
    down = np.stack([np.sin(angle), -np.cos(angle), np.zeros(count)], axis=1)
    direction = unit(down - n * (n * down).sum(1)[:, None])
    sweep = rng.uniform(0.21, 0.57, count) if heavy else rng.uniform(0.36, 0.92, count)
    axis = unit(direction + n * sweep[:, None])
    across = unit(np.cross(direction, n))
    length = rng.uniform(2.5, 5.2, count) if heavy else rng.uniform(0.82, 1.95, count)
    length *= 1.0 - 0.42 * arch
    size = (length * (0.38 + 0.62 * fringe))[:, None]
    width = rng.uniform(0.22, 0.36, count) if heavy else rng.uniform(0.13, 0.21, count)
    offset = across * width[:, None] * 0.5
    start = position + n * 0.085
    p = np.stack([start - offset, start + offset, start + axis * size], axis=1)
    tri = np.arange(count * 3).reshape(-1, 3)
    colors = tint(tone) * rng.uniform(0.74, 1.61, (count, 1))
    diffuse = np.broadcast_to(colors[:, None, :], p.shape)
    normal = np.broadcast_to(n[:, None, :], p.shape)
    uv = np.broadcast_to(np.asarray(swatch) / 256.0, (count, 3, 2))
    moves = {}
    for key in ['Breathe', 'Smile']:
        delta = surface(record['morph:' + key])
        moves[key] = np.broadcast_to(delta[:, None, :], p.shape)
    m.append(p * 0.001 + f.figure.origin, tri, uv, 'Head', diffuse, normal, moves, layer='Brow')
