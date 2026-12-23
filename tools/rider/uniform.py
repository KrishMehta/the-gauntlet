"""Cut, decorate and rig the uniform. The wearer is represented by clothing
surfaces, never by a skin mesh under the clothes. The hand topology supplies
the fitted glove and its finger articulations.
"""

import os
import sys

import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import gaussian_filter

from mesh import (PI, TAU, V, X, Y, Z, Surface, axis_frame, bake_ao, curve, ease, pigment, mag, mix, norms, perp,
                  tile, turn, unit)
from rig import ANKLE_Y, HIP_Y, HUMERUS, KNEE_Y, arm_frame, leg_offset, rig, shoulder, trunk_weights
from human import obj, morph, bones
from marks import FOREARMS, surface

NIGHT = '1f1f24'
BLACK = '26262a'
HIDE = '303036'
ASH = '48464a'
BROWN = '3b3433'
SADDLE = '443a37'
NICKEL = 'bcb8b3'
ANTIQUE = '857f79'
SILVER = 'd4d2ca'
STEEL = '818389'
FELT = '2a292c'
THREAD = '645549'


def field(u, v):
    return np.meshgrid(np.linspace(0, 1, u), np.linspace(0, 1, v))


def region_profile(mesh, points, widths, heights, weights, color, mat, normal, closed=False):
    # Flat strap with a rolled edge. The top surface follows a chosen normal,
    # with matching UV strips on the bevels, so the thread remains continuous.
    points = V(points)
    up = unit(V(normal))
    tangent = unit(np.gradient(points, axis=0))
    if closed:
        tangent[0] = tangent[-1] = unit(points[1] - points[-2])
    n = perp(tangent, up)
    lateral = np.cross(tangent, n)
    uv = tile(mat, *np.meshgrid(np.linspace(0, 1, len(points)), [0, 0.045, 0.145, 0.855, 0.955, 1]))
    profile = V([[-0.86, -0.82], [-1.0, 0.05], [-0.83, 0.90], [0.83, 0.90], [1.0, 0.05], [0.86, -0.82]])
    widths = np.broadcast_to(widths, (len(points),))
    heights = np.broadcast_to(heights, (len(points),))
    p = (
        points[None, :, :]
        + lateral[None, :, :] * widths[None, :, None] * profile[:, 0, None, None]
        + n[None, :, :] * heights[None, :, None] * profile[:, 1, None, None]
    )
    mesh.grid(p, weights, color, mat, uv=uv, flip=True, closed=closed)
    return p


def clasp(mesh, center, frame, width, height, weights, color=NICKEL, r=0.0022):
    t = np.linspace(0, TAU, 17)
    x, y = frame[:, 0], frame[:, 1]

    def square(v):
        return np.sign(v) * np.power(np.abs(v), 0.39)

    p = center + 0.5 * (width * square(np.cos(t))[:, None] * x + height * square(np.sin(t))[:, None] * y)
    mesh.tube(p, r, weights, color, n=5 if r <= 0.002 else 6, closed=True, axis=frame[:, 2])
    mesh.tube([center - x * width * 0.55, center, center + x * width * 0.27], r * 0.78, weights, color, n=5)


def buckle_at(mesh, center, outward, tangent, width, height, weights, color=NICKEL, r=0.0024):
    n = unit(V(outward))
    x = perp(n, V(tangent))
    y = np.cross(n, x)
    clasp(mesh, center, np.stack([x, y, n], axis=1), width, height, weights, color, r)


def plate(mesh, points, weights, color, mat, flip=False, edges=(), edge_color=ANTIQUE, thick=0.0016):
    mesh.grid(points, weights, color, mat, flip=flip)
    for edge in edges:
        p = [points[:, 0], points[:, -1], points[0], points[-1]][edge]
        mesh.tube(p, thick, weights, edge_color, n=4 if thick <= 0.00175 else 5)
    return points


def stitching(m, path, n, weight, tone='816951', pitch=0.0072):
    # Short saddle stitches stand just clear of the leather. Space
    # the threads by distance so they follow the curve evenly.
    length = np.r_[0.0, np.cumsum(mag(np.diff(path, axis=0)))]
    at = np.arange(0.010, length[-1] - 0.007, pitch)

    def sample(values):
        return np.stack([np.interp(at, length, v) for v in values.T], axis=1)

    tangent = unit(sample(np.gradient(path, axis=0)))
    up = unit(sample(n))
    lateral = np.cross(up, tangent)
    base = sample(path) + up * 0.00085
    delta = tangent * 0.0023
    seam = lateral * 0.00051
    corners = np.stack([base - delta - seam, base + delta - seam, base + delta + seam, base - delta + seam], axis=1)
    indices = 4 * np.arange(len(base))[:, None, None] + V([[0, 1, 2], [0, 2, 3]])
    square = tile('thread', V([0.26, 0.3, 0.3, 0.26]), V([0.38, 0.38, 0.62, 0.62]))
    uv = np.broadcast_to(square, (len(base), 4, 2))
    m.append(corners, indices, uv, weight, tone, normal=np.repeat(up, 4, axis=0))


# Shoulder and collar hide occupies the former chainmail inset of the atlas.
EXPOSED = 'mail'


class Jacket:
    def __init__(self, mesh, male):
        self.m = mesh
        self.male = male
        # Back yoke, shaped waist, shoulder slope, front and back depths.
        # Distinct sleeve settings and proportions for the two cuts.
        cuts = np.array(
            [
                [0.886, 0.146, 0.105, 0.108], [0.914, 0.161, 0.110, 0.120], [0.967, 0.159, 0.110, 0.128],
                [1.023, 0.151, 0.106, 0.117], [1.086, 0.131, 0.100, 0.100], [1.130, 0.125, 0.099, 0.096],
                [1.213, 0.139, 0.111, 0.106], [1.265, 0.150, 0.129, 0.113], [1.316, 0.159, 0.138, 0.120],
                [1.372, 0.165, 0.123, 0.116], [1.413, 0.170, 0.100, 0.101], [1.440, 0.159, 0.083, 0.088],
                [1.462, 0.131, 0.078, 0.078], [1.480, 0.091, 0.069, 0.072], [1.489, 0.044, 0.044, 0.048]
            ]
        )
        if male:
            cuts[:, 1] += V(
                [
                    0.008, 0.005, 0.004, 0.006, 0.019, 0.022, 0.024, 0.028, 0.025, 0.022, 0.020, 0.015, 0.014,
                    0.006, 0.004
                ]
            )
            cuts[:, 2] += V(
                [0, 0, 0, 0.004, 0.010, 0.014, 0.010, 0.002, 0.001, 0.008, 0.010, 0.007, 0.005, 0.003, 0.002]
            )
            cuts[:, 3] += 0.007
        self.silhouette = PchipInterpolator(cuts[:, 0], cuts[:, 1:], extrapolate=True)

    def at(self, a, y, offset=0):
        a, y = np.broadcast_arrays(a, y)
        widths = self.silhouette(np.clip(y, 0.886, 1.489))
        s = np.sin(a)
        c = np.cos(a)
        front = np.where(c < 0, widths[..., 1], widths[..., 2])
        # The side seams stretch between the cinched waist and the armhole.
        # Creases start at either seam, losing height as they approach the
        # front placket. Keep all layers on the same contour, even the laces.
        panel = np.abs(s)
        flank = panel ** 1.3
        drape = 0.0
        for height, lean, bend, lift in [
            (1.106, 0.013, -0.042, 0.0071), (1.145, -0.018, -0.043, 0.0081), (1.172, 0.027, -0.039, 0.0061),
            (1.240, -0.042, -0.058, 0.0052), (1.277, 0.037, 0.037, 0.0041)
        ]:
            t = (y - height - lean * s - bend * panel ** 2 + 0.008 * np.sin(a * 3 + height * 52)) / 0.013
            drape += lift * (np.exp(-((t - 0.87) ** 2)) - 0.8 * np.exp(-((t + 0.34) ** 2))) * (0.46 + 0.59 * flank)
        drape += (
            0.0036
            * np.sin(197 * y + 6 * s + 2.1 * np.sin(3 * a))
            * flank
            * ease(1.30, 1.11, y)
            * ease(1.066, 1.122, y)
        )
        # Fine diagonal tension from the armhole and button line, over
        # the flatter pectoral planes. Every layer follows these wrinkles.
        chest = ease(1.176, 1.267, y) * ease(1.438, 1.37, y) * ease(-0.1, -0.66, c)
        pull = 103 * y + 5 * s + 1.06 * np.sin(a * 9 + y * 43)
        drape += chest * (0.0018 * np.sin(pull + 14 * panel) + 0.0011 * np.sin(2.4 * pull - 19 * panel))
        drape += 0.0034 * chest * np.exp(-(((panel - 0.44 + 0.65 * (y - 1.30)) / 0.066) ** 2))
        x = (widths[..., 0] + offset + drape) * s
        # The sternum lies behind the two front planes. Shoulder blades and
        # the shallow groove between them continue into the back yoke.
        depth = np.exp(-(((y - 1.307) / (0.097 if self.male else 0.070)) ** 2))
        ridge = np.exp(-(((panel - 0.49) / 0.30) ** 2))
        breast = (0.008 if self.male else 0.015) * depth * ridge
        back = 0.008 * np.exp(-(((y - 1.355) / 0.122) ** 2)) * (ridge - 0.59 * np.exp(-((s / 0.25) ** 2)))
        shape = np.where(c < 0, breast, back)
        z = (front + shape + offset + drape) * c
        z += 0.004 * ease(1.07, 1.3, y) - 0.007 * ease(1.42, 1.49, y)
        # Cut away the front beneath the split stand collar.
        z += 0.050 * ease(1.398, 1.463, y) * ease(-0.65, -1.0, c)
        return np.stack([x, y, z], axis=-1)

    def n(self, a):
        a = V(a)
        return np.stack([np.sin(a), a * 0, np.cos(a)], axis=-1)

    def sew(self, a, y, width, color, mat='belt', offset=0.008,
            thickness=0.0027, weights=trunk_weights, closed=False):
        return region_profile(self.m, self.at(a, y, offset), width, thickness, weights, color, mat, self.n(a),
                              closed=closed)

    def shell(self):
        u, v = field(18, 12)
        a = TAU * u
        y = 0.973 + v * 0.504
        lining = self.at(a, y, -0.002)
        lining[..., 2] += 0.082 * ease(1.268, 1.401, y) * ease(-0.58, -0.90, np.cos(a))
        lining[..., 1] -= 0.024 * ease(1.426, 1.475, y) + 0.054 * ease(1.336, 1.475, y) * ease(
            -0.37, -0.9, np.cos(a)
        )
        self.m.grid(lining, trunk_weights, FELT, 'wool', closed=True)
        for side in [-1, 1]:
            u, v = field(8, 22)
            a = side * (0.84 + 0.11 * np.sin(v * PI) + u * (1.32 - 0.18 * v))
            y = 0.970 + v * 0.411
            p = self.at(a, y, 0.0035)
            plate(self.m, p, trunk_weights, BLACK, 'wool', flip=side < 0, edges=(0, 1), edge_color=HIDE)

            # Long back and breast panels sit in stitched seams. Leave a
            # channel at the spine for a narrow strip of flexible knit.
            u, v = field(14, 32)
            y = 0.976 + v * 0.453 - 0.031 * v * u ** 3
            arc = 0.021 + u * (0.87 + 0.26 * v ** 2)
            a = side * arc
            p = self.at(a, y, 0.005)
            plate(self.m, p, trunk_weights, HIDE, 'hide', flip=side < 0, edges=(0, 1), edge_color=ASH, thick=0.0013)
            # Leave a real opening from the uppermost fastening to the
            # throat. Each rider wears either a closed placket or lapels.
            a = PI - side * (arc + 0.264 * (1 - u) * ease(1.274, 1.425, y))
            p = self.at(a, y, 0.005)
            # Turn each breast piece beneath the edge of the stand.
            # Even in profile its two corners stay inside the facing.
            inner = ease(1.379, 1.423, y) * ease(0.26, 0.02, u)
            p[..., 0] += side * 0.016 * inner
            p[..., 2] += 0.006 * inner
            p[..., 1] -= 0.008 * inner
            plate(self.m, p, trunk_weights, HIDE, 'hide', flip=side > 0, edges=(0, 1), edge_color=ASH, thick=0.0013)
            # Curved inset seams follow the waist and continue into the yoke.
            t = np.linspace(0, 1, 29)
            a = side * (0.58 + 0.065 * t + 0.15 * np.sin(PI * t))
            y = 1.024 + 0.377 * t
            for seam in (a, PI - a):
                self.sew(seam, y, 0.004, BLACK, 'thread', offset=0.006, thickness=0.0012)

            # A high, segmented yoke crosses the shoulders, leaving
            # clearance under the raised collar and articulated caps.
            u, v = field(14, 9)
            a = side * (0.014 + u * 1.557)
            lower = 1.365 + 0.023 * np.sin(PI * u) + 0.016 * u
            for back in (True, False):
                angle = a if back else PI - side * (0.327 + u * 1.244)
                if not back:
                    lower = 1.380 + 0.025 * u ** 0.74 + 0.008 * np.sin(PI * u)
                ca = np.cos(angle)
                to_throat = ease(-0.3, -1.0, ca)
                bottom = self.at(angle, lower, 0.009)
                x = np.sin(angle) * 0.084
                if not back:
                    x += side * 0.038 * (1 - u) ** 2
                y = 1.468 - 0.056 * to_throat - 0.005 * ca
                z = ca * (0.080 + 0.016 * to_throat) - 0.007
                inside = np.stack([x, y, z], axis=-1)
                arc = unit(self.n(angle) + Y * 0.76)
                p = mix(bottom, inside, v[..., None])
                p += arc * (np.sin(v * PI) * (0.012 - 0.010 * to_throat))[..., None]
                if not back:
                    p += arc * (0.0016 * np.sin(u * 19 + v * 4.1 + self.male) * np.sin(PI * v))[..., None]
                    p[..., 0] += side * 0.006 * ease(0.39, 0.015, u)
                    p[..., 1] -= 0.012 * ease(0.52, 0.0, u) * v
                plate(self.m, p, trunk_weights, '373638', EXPOSED, flip=(side < 0) == back,
                      edges=(0, 1, 2) if back else (1, 2), edge_color=BLACK, thick=0.0019)
                stitching(self.m, p[1], arc[1], trunk_weights)

        # A small, weathered academy stamp on the back of the tunic.
        u, v = field(15, 13)
        a = (u - 0.5) * 0.80
        y = 1.218 + 0.119 * v + 0.027 * abs(2 * u - 1) * (1 - v)
        p = self.at(a, y, 0.0077)
        self.m.grid(p, trunk_weights, '8d9395', uv=tile('sigil', u, 1 - v))
        for q in [p[:, 0], p[:, -1], p[0], p[-1]]:
            self.m.tube(q, 0.0016, trunk_weights, BLACK, 'hide', n=4)
        y = np.linspace(1.04, 1.278, 21)
        self.sew(np.full_like(y, PI), y, 0.008, BLACK, 'welt', offset=0.010 + 0.012 * ease(1.36, 1.416, y),
                 thickness=0.0021)
        # Knit facing underneath the leather follows a moving neck.
        w = {'Chest': 0.78, 'Neck': 0.22}
        u, v = field(33, 5)
        a = TAU * u
        x = np.sin(a) * (0.120 - 0.087 * v)
        y = 1.410 + 0.053 * v - 0.043 * v * ease(-0.18, -0.72, np.cos(a))
        z = np.cos(a) * (0.087 - 0.050 * v) - 0.006
        z += 0.045 * ease(-0.41, -1.0, np.cos(a))
        self.m.grid(np.stack([x, y, z], axis=-1), w, NIGHT, 'wool', closed=True)

    def open_stand(self):
        # Xaden leaves the top pair of straps undone. The opening continues
        # down to a dark undershirt, with two rolled lapels over the yoke.
        m = self.m

        def neckline(p):
            # Match the lower rows of the head chart where they disappear
            # into the collar. The chest stays fixed below the opening.
            turn = 0.28 * ease(1.381, 1.445, p[:, 1])
            return {'Chest': 1 - turn, 'Neck': turn}

        # Three relief lines in the facing are folded rather than flat
        # strips, so the edge turns softly into shadow at grazing angles.
        for side in (-1, 1):
            u, v = field(7, 18)
            y = 1.264 + 0.171 * v
            path = PchipInterpolator(
                [1.264, 1.293, 1.352, 1.38, 1.403, 1.435],
                [[-0.001, 0.135], [-0.001, 0.147], [0.003, 0.143], [0.018, 0.130], [0.041, 0.117], [0.079, 0.078]]
            )(y)
            margin, depth = path[..., 0], path[..., 1]
            x = side * (margin * (1 - u) + u * 0.098)
            z = -depth + 0.023 * u + 0.0013 * np.sin(4 * PI * u + v * 4) + 0.0014 * np.cos(43 * v + 6 * u)
            p = np.stack([x, y, z], axis=-1)
            plate(m, p, neckline, NIGHT, 'wool', flip=side > 0)
            m.tube(p[3:-1, 0], 0.0011, neckline, '242224', 'wool', n=5)
            # Inner lip, rounded roll and sewn-down outer edge. Asymmetry
            # keeps the raised points from meeting directly below the chin.
            rows = V(
                [
                    [1.261, 0.002, 0.024, 0.135, 0.133], [1.288, 0.004, 0.027, 0.152, 0.143],
                    [1.327, 0.011, 0.036, 0.152, 0.147], [1.366, 0.024, 0.062, 0.146, 0.144],
                    [1.394, 0.039, 0.079, 0.135, 0.133], [1.419, 0.055, 0.101, 0.127, 0.119],
                    [1.438, 0.067, 0.118, 0.109, 0.104], [1.461, 0.077, 0.124, 0.089, 0.081],
                    [1.478, 0.088, 0.128, 0.057, 0.054], [1.483, 0.092, 0.129, 0.020, 0.020]
                ]
            )
            u, v = field(9, 23)
            y = PchipInterpolator([0, 0.68, 0.91, 1.0], [1.261, 1.423, 1.472, 1.483])(v)
            inside, outside, front, rear = PchipInterpolator(rows[:, 0], rows[:, 1:])(y).transpose(2, 0, 1)
            widen = ease(1.293, 1.390, y)
            x = side * (inside + (outside - inside) * u) + widen * (0.0035 + 0.0018 * np.sin(98 * y))
            x += 0.0024 * widen * np.sin(68 * y + side * 0.31 + 2.8 * u)
            z = -(front + (rear - front) * u)
            z -= 0.0023 * np.sin(PI * u) + 0.0013 * np.sin(2 * PI * u + 0.26 * np.sin(68 * y))
            z += 0.0023 * widen * np.sin(132 * y - 4 * u + 0.69 * side) * np.sin(PI * v)
            y += 0.0032 * widen * (side + 0.65 * np.sin(17 * v + u)) - 0.012 * ease(0.86, 1.0, v)
            p = np.stack([x, y, z], axis=-1)
            n = -side * unit(np.cross(np.gradient(p, axis=1), np.gradient(p, axis=0)))
            plate(m, p, neckline, '323135', EXPOSED, flip=side > 0, edges=(0,), edge_color=BLACK, thick=0.0019)
            m.tube(p[3:, -1], 0.0016, neckline, BLACK, 'welt', n=5)
            # Return the lapel underneath its upper edge, so even when
            # seen from across the collar there is no exposed sheet.
            lining = p[:, 0] + Z * 0.011 + side * X * 0.005
            facing = lining + Z * 0.023 + side * X * 0.012
            m.grid(np.stack([facing, lining, p[:, 0]]), neckline, NIGHT, 'hide', flip=side < 0)
            under = p[:, -1] + Z * 0.017 - side * X * 0.004 - Y * 0.007
            m.grid(np.stack([p[:, -1], under]), neckline, BLACK, 'hide', flip=side < 0)
            stitching(m, p[:, 2], n[:, 2], neckline, '775e50', 0.0059)
            stitching(m, p[:, -2], n[:, -2], neckline, '674f41', 0.0063)
            m.tube(p[3:, -4], 0.00095, neckline, '393638', 'welt', n=4)

        # A separate, stiff standing collar with twin seams. The outward
        # flare and slight tilt echo the two raised points in the portrait.
        u, v = field(33, 9)
        a = (2 * u - 1) * (PI - 0.675 - 0.10 * v) + 0.038 * v
        front = ease(0.41, -0.91, np.cos(a))
        x = np.sin(a) * (0.104 - 0.009 * v - 0.004 * np.sin(PI * v)) + 0.003 * v
        z = np.cos(a) * (0.088 - 0.016 * v - 0.002 * np.sin(PI * v)) - 0.013 - 0.021 * front * (1 - v)
        y = 1.417 + 0.110 * v - front * (0.032 - 0.021 * v) + 0.003 * np.cos(3 * a + v)
        y += 0.011 * v * np.sin(a + 0.45) - 0.003 * v * np.sin(4 * a + 0.12)
        p = np.stack([x, y, z], axis=-1)
        n = unit(np.cross(np.gradient(p, axis=1), np.gradient(p, axis=0)))
        plate(m, p, neckline, '343438', EXPOSED, edges=(0, 1, 3), edge_color=BLACK, thick=0.0021)
        lining = p - n * 0.0045
        m.grid(lining[::2], neckline, '141419', 'wool', flip=True)
        stitching(m, p[-2], n[-2], neckline, '8b735f', 0.0065)
        stitching(m, p[4], n[4], neckline, '6b5547', 0.0066)
        m.tube(p[3], 0.0013, neckline, BLACK, 'welt', n=4)
        for k in [1, -2]:
            m.rivet(p[5, k] + n[5, k] * 0.001, n[5, k], 0.0038, neckline, STEEL, n=8)

    def collar(self, index):
        if index == 8:
            self.open_stand()
            return
        # The stitched central inset sits underneath both breast panels.
        u, v = field(8, 13)
        a = PI + 0.84 * (u - 0.5)
        y = 1.248 + 0.185 * v
        self.m.grid(self.at(a, y, 0.003), trunk_weights, HIDE, 'hide')
        y = np.linspace(1.277, 1.414, 11)
        # Continue the change of grain from both shoulder panels across
        # the sternum. The buckle and piping cover this overlapping seam.
        u, v = field(12, 5)
        a = PI + 0.84 * (u - 0.5)
        h = 1.373 + 0.012 * (2 * u - 1) ** 2
        p = self.at(a, h + v * (1.414 - h), 0.010 + 0.009 * v)
        plate(self.m, p, trunk_weights, '373638', EXPOSED, edges=(2,), edge_color=BLACK)
        stitching(self.m, p[1], self.n(a[1]), trunk_weights, '796351')
        self.sew(np.full_like(y, PI), y, 0.008, BLACK, 'welt', offset=0.010 + 0.012 * ease(1.36, 1.416, y),
                 thickness=0.0021)
        # The remaining riders share a fitted back. Measure at the nape
        # and left and right points of the split.
        height, gap, turn = [
            (74, 0.19, -0.02), (83, 0.33, 0.06), (64, 0.48, -0.09), (72, 0.31, -0.04), (74, 0.44, 0.03),
            (71, 0.25, 0.01), (77, 0.36, -0.05), (70, 0.37, 0.05), None, (79, 0.37, 0.06), (71, 0.32, -0.04)
        ][index]
        weight = {'Chest': 0.72, 'Neck': 0.28}
        u, v = field(35, 8)
        t = 2 * u - 1
        a = t * (PI - 0.049 - (gap - 0.049) * v ** 1.12) + turn * v * v
        c = np.cos(a)
        near = ease(0.28, -0.95, c)
        # The stand is cut on a bias. It rises over the nape, and its
        # slender halves fall away below the chin at different angles.
        width = 0.080 if self.male else 0.073
        x = np.sin(a) * (0.108 * (1 - v) + width * v - 0.002 * np.sin(PI * v))
        z = c * (0.096 - 0.033 * v - 0.004 * np.sin(PI * v) + 0.002 * c) - 0.013
        y = 1.439 - 0.025 * near + 0.001 * c + v * (0.083 + (height * 0.001 - 0.083) * near)
        y += 0.003 * v * np.sin(PI * u) + 0.003 * np.sin(2 * a + 0.9) * v
        y += 0.007 * near * v * (0.5 + t * turn * 6.0) + 0.003 * np.sin(2 * PI * v + 0.35) * near
        z -= 0.021 * near * (1 - v) ** 2
        p = np.stack([x, y, z], axis=-1)
        n = self.n(a)
        plate(self.m, p, weight, '343337', EXPOSED, edges=(0, 1, 3), edge_color=BLACK, thick=0.0019)
        stitching(self.m, p[-2], n[-2], weight, '96795e')
        lining = p[0] * V([0.80, 1.0, 0.76]) - Y * 0.006
        self.m.grid(np.stack([lining, p[0]]), weight, BLACK, 'hide')
        # Keep a short second row of stitches just above the base seam.
        self.m.tube(p[2], 0.0013, weight, BLACK, 'welt', n=4)
        stitching(self.m, p[3], n[3], weight, '5a4b43', 0.0082)
        # A slim facing closes the bottom of the split. It overlaps the
        # cut edge of the neck skin even as a lowered head turns sideways.
        u, v = field(9, 4)
        opening = mix(p[:4, :1], p[:4, -1:], u[..., None])
        opening[..., 1] -= 0.006 * v * np.sin(PI * u)
        opening[..., 2] += 0.001 - 0.003 * np.sin(PI * u)
        self.m.grid(opening, weight, NIGHT, 'wool', flip=True)
        self.m.tube(opening[-1], 0.0016, weight, BLACK, 'welt', n=5)
        for i in (1, -2):
            self.m.rivet(p[4, i], n[4, i], 0.0031, weight, STEEL, n=6)
        if index in (6, 7):
            # Imogen and Bodhi wear the two pips on the split stand.
            for k in (2, 4):
                tangent = unit(p[4, k + 1] - p[4, k - 1])
                normal = unit(np.cross(tangent, p[5, k] - p[3, k]))
                silver_star(self.m, p[4, k] + normal * 0.003, normal, weight, 0.0125)

    def belt(self):
        # Leather backing keeps the belt and its keeper tabs snug over the
        # lower ribs, including on the inside of a deep torso bend.
        u, v = field(37, 8)
        a = TAU * u
        y = 0.976 + 0.089 * v
        radius = 0.004 + 0.009 * ease(0.976, 0.993, y) * ease(1.065, 1.043, y)
        self.m.grid(self.at(a, y, radius), 'Pelvis', NIGHT, 'hide', closed=True)
        # Leather waist belt and second cinch. Small fittings descend a little
        # with the weight of the dagger sheath.
        a = np.linspace(0, TAU, 47)
        y = 1.035 - 0.010 * np.sin(a)
        self.sew(a, y, 0.025, '37363b', 'belt', offset=0.018, thickness=0.004, weights='Pelvis', closed=True)
        y = 0.994 + 0.024 * np.sin(a - 0.42)
        self.sew(a, y, 0.012, '2f2f32', 'welt', offset=0.019, thickness=0.003, weights='Pelvis', closed=True)
        for a0 in [-2.63, -1.8, -1.1, -0.64, 0.04, 0.78, 1.22, 1.85, 2.52]:
            y = 1.035 - 0.010 * np.sin(a0)
            self.sew(np.full(7, a0), np.linspace(y - 0.030, y + 0.029, 7), 0.010, '39383b', 'welt', 0.025, 0.0024,
                     'Pelvis')
            self.m.rivet(self.at(a0, y + 0.014, 0.028), self.n(a0), 0.0036, 'Pelvis', ANTIQUE)
        center = self.at(PI, 1.036, 0.029)
        buckle_at(self.m, center, -Z, X, 0.070, 0.052, 'Pelvis', color=NICKEL, r=0.003)
        self.m.rivet(center + X * 0.022, -Z, 0.007, 'Pelvis', ANTIQUE, n=10)
        for a0 in np.linspace(0.25, 2.41, 9):
            for a1 in (a0, -a0):
                y = 1.035 - 0.010 * np.sin(a1)
                self.m.rivet(self.at(a1, y, 0.023), self.n(a1), 0.0034, 'Pelvis', ANTIQUE, n=6)

    def tails(self):
        for side, label in [(-1, 'L'), (1, 'R')]:
            # Notched jacket hem, divided for riding. Each flap gets its own
            # secondary bone to clear the thigh when stepping onto stone.
            u, v = field(16, 12)
            a = side * (0.055 + u * 1.93 + 0.086 * (1 - v))
            y = 0.791 + 0.218 * v + 0.117 * (1 - v) * u ** 1.37 - 0.018 * np.sin(PI * u)
            w = 0.182 + 0.026 * (1 - v)
            z = 0.145 + 0.063 * (1 - v)
            point = np.stack([np.sin(a) * w, y, np.cos(a) * z + 0.008], axis=2)

            def coat(p):
                t = 1 - ease(0.835, 0.998, p[:, 1])
                leg = ease(0.11, 0.19, np.abs(p[:, 0])) * t
                return {'Pelvis': 1 - t, 'Skirt' + label: t - leg, 'Thigh' + label: leg}

            plate(self.m, point, coat, '353437', 'hide', flip=side < 0, edges=(0, 1, 2), edge_color='5d4f43',
                  thick=0.0026)
            self.m.tube(point[1] + Z * 0.0014, 0.0016, coat, ANTIQUE, n=5)
            self.m.tube(point[2] + Z * 0.0012, 0.0011, coat, '66574c', n=5)
            for i in range(2):
                self.m.rivet(point[2 + i * 2, 2], Z, 0.0048, coat, ANTIQUE, n=6)

    def build(self):
        self.shell()
        self.belt()
        self.tails()


class Sleeve:
    def __init__(self, m, male, side):
        self.m = m
        self.male = male
        self.s = side
        self.suffix = 'R' if side == 1 else 'L'
        self.top = shoulder(side, male)
        self.frame = arm_frame(side)
        self.upper = 'Upper' + self.suffix
        self.fore = 'Fore' + self.suffix
        self.hand = 'Palm' + self.suffix
        self.clav = 'Shoulder' + self.suffix
        self.cap = 'Yoke' + self.suffix
        self.scale = 'Scale' + self.suffix
        self.elbow = 'Elbow' + self.suffix
        self.cuff = 'Cuff' + self.suffix
        self.size = 1.06 if male else 0.96
        # Depth along the sleeve, radius along outside seam and front.
        curve = np.array(
            [
                [-0.045, 0.012, 0.015], [-0.033, 0.030, 0.034], [-0.012, 0.052, 0.056], [0.026, 0.060, 0.065],
                [0.074, 0.063, 0.066], [0.130, 0.060, 0.065], [0.185, 0.055, 0.059], [0.235, 0.050, 0.055],
                [0.276, 0.046, 0.048], [0.310, 0.044, 0.045], [0.337, 0.046, 0.049], [0.382, 0.048, 0.051],
                [0.428, 0.045, 0.046], [0.480, 0.040, 0.040], [0.527, 0.033, 0.034], [0.567, 0.029, 0.032],
                [0.597, 0.027, 0.034]
            ]
        )
        self.cut = PchipInterpolator(curve[:, 0], curve[:, 1:] * self.size)

    def at(self, a, d, offset=0.0):
        a, d = np.broadcast_arrays(a, d)
        q = self.cut(d)
        # A soft, offset triceps plane descends behind the elbow. The
        # extensor muscles of the forearm narrow into the glove opening.
        biceps = np.exp(-(((d - 0.166) / 0.076) ** 2))
        lower = np.exp(-(((d - 0.408) / 0.098) ** 2))
        bias = 0.0032 * biceps * np.sin(2 * a + 0.42 * self.s)
        bend = a * self.s + 3.5 * (d - 0.406)
        bias += lower * (0.0024 * np.cos(3 * bend - 0.47) + 0.0014 * np.sin(4 * bend + 0.36))
        bias += 0.0012 * np.cos(7 * bend) * np.exp(-(((d - 0.511) / 0.037) ** 2))
        radial = offset + bias
        x = np.sin(a) * (q[..., 0] + radial) + self.s * (0.0015 * biceps + 0.0023 * lower)
        z = np.cos(a) * (q[..., 1] + radial) - 0.0023 * lower - 0.0027 * biceps
        p = np.stack([x, -d, z], axis=-1)
        return p @ self.frame.T + self.top

    def n(self, a):
        return np.stack([np.sin(a), 0 * a, np.cos(a)], axis=-1) @ self.frame.T

    def weights(self, p):
        distance = (self.top - p) @ self.frame[:, 1]
        upper = ease(-0.051, 0.071, distance)
        lower = ease(HUMERUS - 0.060, HUMERUS + 0.052, distance)
        hand = ease(0.548, 0.597, distance)
        cap = 2 * np.minimum(upper, 1 - upper)
        elbow = 2 * np.minimum(lower, 1 - lower)
        cuff = 2 * np.minimum(hand, 1 - hand)
        return {
            self.clav: 1 - upper - 0.5 * cap,
            self.cap: cap,
            self.upper: upper - lower - 0.5 * (cap + elbow),
            self.elbow: elbow,
            self.fore: lower - hand - 0.5 * (elbow + cuff),
            self.cuff: cuff,
            self.hand: hand - 0.5 * cuff
        }

    def strap(self, d, width, offset, mat='belt', color=BROWN, fasten=True):
        a = np.linspace(0, TAU, 23)
        region_profile(self.m, self.at(a, d, offset), width, 0.0024, self.weights, color, mat, self.n(a),
                       closed=True)
        if fasten:
            angle = V(self.s * 1.13)
            buckle_at(self.m, self.at(angle, d, offset + 0.003), self.n(angle), self.frame[:, 2], 0.026,
                      2 * width + 0.005, self.weights, ANTIQUE, 0.0017)
            self.m.rivet(self.at(self.s * 0.68, d, offset + 0.004), self.n(self.s * 0.68), 0.0032, self.weights,
                         ANTIQUE, n=6)

    def body(self):
        u, v = field(25, 50)
        a = u * TAU
        # Keep the loops close together in the bunched cloth above the elbow.
        d = np.interp(v, [0, 0.14, 0.71, 0.905, 1], [0.338, 0.289, 0.135, 0.049, -0.044])
        # Long slack panels over the upper arm break into shorter opposing
        # pleats toward the elbow. Each crease dies along the sleeve.
        sweep = a * self.s
        pull = ease(0.029, 0.099, d) * ease(0.29, 0.19, d)
        folds = 0.0022 * np.sin(6 * sweep + 25 * d + 0.71 * np.sin(a * 3)) * pull
        folds += 0.0015 * np.sin(9 * sweep - 9 * d + 0.48 * np.cos(a * 3)) * pull
        for k, (centre, width, lift, lean, bias) in enumerate(
            [
                (0.064, 0.011, 0.0043, 0.037, 0.68), (0.112, 0.010, 0.0037, -0.018, 1.27),
                (0.142, 0.008, 0.0056, 0.034, 2.85), (0.172, 0.008, 0.0046, -0.022, 4.60),
                (0.193, 0.009, 0.0068, 0.017, 2.79), (0.210, 0.008, 0.0064, -0.018, 1.26),
                (0.229, 0.007, 0.0062, 0.023, 3.54), (0.250, 0.008, 0.0071, 0.016, 1.11),
                (0.274, 0.011, 0.0095, -0.010, 4.15), (0.306, 0.008, 0.0074, -0.009, 2.60)
            ]
        ):
            axis = sweep - bias - 0.27 * self.s
            line = centre + lean * np.sin(axis + 0.72 * self.s) + 0.004 * np.sin(3 * sweep + 0.92 * k)
            t = (d - line) / width
            gather = 0.23 + 0.91 * ease(-0.9, 0.87, np.cos(axis))
            folds += lift * gather * (np.exp(-t * t) - 0.71 * np.exp(-((t - 1.33) ** 2)))
        folds += 0.0021 * np.sin(211 * d + 4 * np.cos(a) + np.sin(3 * a)) * ease(0.131, 0.255, d)
        folds = 0.76 * gaussian_filter(folds, (0.59, 0.46), mode=('nearest', 'wrap'))
        folds[:, 0] = folds[:, -1] = 0.5 * (folds[:, 0] + folds[:, -1])
        # The upper sleeve turns under the stitched lip at the armhole.
        # Taper the knit here so the inset can pivot inside the shoulder.
        folds -= 0.018 * ease(0.078, 0.004, d) * ease(-0.63, 0.27, self.s * np.sin(a))
        folds -= 0.009 * ease(0.092, 0.047, d) * ease(0.10, -0.64, np.cos(a))
        p = self.at(a, d, folds - 0.007 * ease(0.286, 0.34, d))
        shade = pigment(FELT) * np.clip(1.0 + 59 * folds[..., None], 0.46, 1.62)
        self.m.grid(p, self.weights, shade, 'wool', closed=True)
        # A fitted armpit gusset joins the torso during overhead reaches.
        u, v = field(10, 8)
        a = self.s * (-PI + u * PI)
        d = 0.122 - 0.164 * v
        p = self.at(a, d, -0.005)
        blend = ease(0.21, 0.94, v)[..., None]
        chest = V([self.s * (0.156 if self.male else 0.14), 1.369, 0.0]) + np.stack(
            [0 * a, 0.025 * v, np.cos(a) * 0.071], axis=-1
        )
        p = mix(p, chest, blend)
        t = ease(0.17, 0.91, v)
        gusset = {'Chest': t * t, self.cap: 2 * t * (1 - t), self.upper: (1 - t) ** 2}
        self.m.grid(p, gusset, NIGHT, 'wool', flip=self.s < 0)
        # A continuous inset under the shoulder cap follows the clavicle
        # rather than the rotating upper arm. The two overlap on the way
        # up, keeping the armhole closed even at full overhead extension.
        u, v = field(13, 5)
        a = TAU * u
        x = self.top[0] - self.s * 0.086 * (1 - v)
        y = 1.392 + 0.029 * v + (0.061 - 0.016 * v) * np.cos(a)
        z = (0.069 - 0.014 * v) * np.sin(a)
        inset = {'Chest': (1 - v) ** 2, self.clav: 2 * v - v * v}
        self.m.grid(np.stack([x, y, z], axis=-1), inset, FELT, 'wool', flip=self.s < 0, closed=True)
        a = np.full(13, self.s * 0.19)
        d = np.linspace(0.113, 0.264, len(a))
        self.m.tube(self.at(a, d, 0.002), 0.0016, self.weights, ASH, 'thread', n=4)

    def gauntlet(self):
        self.strap(0.556, 0.010, 0.004, 'belt', HIDE, False)
        self.strap(0.573, 0.007, 0.003, 'welt', NIGHT, False)
        # A flexible gusset closes the wrist under the stiff binding.
        # Pronating the hand compresses one side and stretches the other.
        u, v = field(15, 5)
        a = TAU * u
        d = 0.560 + 0.043 * v
        x = np.sin(a) * (0.032 - 0.011 * v * v) - self.s * 0.004 * v
        z = np.cos(a) * (0.036 - 0.004 * v * v)
        p = np.stack([x * self.size, -d, z * self.size], axis=-1) @ self.frame.T + self.top
        self.m.grid(p, self.weights, '2b292d', 'hide', closed=True)

    def lame(self, j):
        # Extra overlapping lames below the shoulder cap.
        u, v = field(16, 8)
        a = self.s * (-0.27 + 3.68 * u)
        crown = np.sin(PI * u) ** 1.4
        d = 0.045 + j * 0.024 - 0.018 * (1.0 - crown) - v * (0.051 - 0.007 * j)
        d += 0.005 * np.sin(2 * PI * u + 0.46 * j + 0.61 * self.s) * (0.85 + 0.15 * v)
        radial = (
            0.005 + 0.0025 * crown + 0.0018 * np.cos(PI * (v - 0.24)) - 0.0025 * j - 0.010 * ease(0.31, 0.94, v)
        )
        p = self.at(a, d, radial)
        joint = self.scale if j == 1 else self.upper
        plate(self.m, p, joint, '353336', EXPOSED, flip=self.s < 0, edges=(0, 1, 2), edge_color=BLACK, thick=0.0017)
        stitching(self.m, p[1], self.n(a[1]), joint)
        for k in [2, 13]:
            self.m.rivet(p[2, k] + self.n(a[2, k]) * 0.001, self.n(a[2, k]), 0.0034, joint, STEEL, n=6)

    def shoulderplate(self):
        # A single piece of hide runs from the chest, over the joint and
        # back into the rear yoke. Only the outer edge moves with the arm.
        # The sleeve and its gusset close the front when the elbow lifts.
        m = self.m
        x = abs(self.top[0])
        u = np.linspace(0, 1, 25)
        a = self.s * (-0.34 + (PI + 0.70) * u)
        arch = np.sin(PI * u)
        arc = np.cos(PI * u)
        front = ease(0.54, 1.0, u)
        limb = self.at(a, 0.041 + 0.020 * front - 0.004 * arch, 0.001)
        limb[:, 2] -= front * 0.011 * arch

        def saddle(inset, reach, start, rise, depth, drop):
            span = x - inset + reach * arch ** 0.81
            y = start + rise * arch ** 0.99 - drop * front
            z = depth * arc - 0.006 * front - front * 0.007 * arch
            return np.stack([self.s * span, y, z], axis=-1)

        # Set the leather closer to the shoulder blade than the breast.
        # Turning the front corner inward removes the abrupt step where
        # a symmetric cylindrical cap would sit away from a crossed arm.
        end = ease(0.40, 0.97, abs(arc))[:, None]
        guides = [
            mix(limb, saddle(0.038, 0.095, 1.381, 0.025, 0.102, 0.013), end),
            saddle(0.042, 0.097, 1.388, 0.042, 0.105, 0.013),
            saddle(0.049, 0.095, 1.396, 0.052, 0.107, 0.012),
            saddle(0.058, 0.089, 1.403, 0.053, 0.105, 0.008),
            saddle(0.071, 0.070, 1.408, 0.058, 0.102, 0.005),
            saddle(0.085, 0.052, 1.414, 0.056, 0.095, 0.003),
            saddle(0.099, 0.026, 1.425, 0.049, 0.086, 0.001),
            saddle(0.113, 0.012, 1.434, 0.042, 0.073, 0.001)
        ]
        p = curve(guides, np.linspace(0, 1, 17), True)
        t = np.linspace(0, 1, len(p))[:, None]
        # Tension lines run from the arm opening toward the neck. Their
        # peaks stay shallow and lose height at the turned hem.
        kink = np.sin(PI * t) ** 0.72
        p[..., 1] += 0.0026 * np.sin(5 * PI * u + 0.78 * self.s + 1.42 * t) * kink
        p[..., 1] += 0.0021 * np.sin(10 * PI * u + 0.59 * self.s - 3 * t) * kink
        p[..., 2] += 0.0017 * np.sin(6 * PI * u + 1.17 * self.s + 5 * t) * kink
        p[..., 0] += self.s * 0.0015 * np.cos(8 * PI * u + 5 * t) * kink
        n = unit(np.cross(np.gradient(p, axis=1), np.gradient(p, axis=0))) * self.s

        def weight(points):
            lateral = abs(points[:, 0])
            outer = ease(x - 0.090, x + 0.055, lateral)
            lift = ease(x - 0.030, x + 0.061, lateral)
            # The front of the armhole follows the deltoid as the arm
            # folds across the chest. The top still rests on the yoke.
            front = ease(-0.016, -0.104, points[:, 2]) * ease(1.451, 1.369, points[:, 1])
            reach = front * ease(x - 0.094, x - 0.027, lateral)
            outer += 0.63 * reach * (1.0 - outer)
            lift += 0.25 * reach * (1.0 - lift)
            return {'Chest': 1 - outer, self.cap: outer * (1 - lift), self.scale: outer * lift}

        # A softly turned lip with a tapered edge lies against the
        # knitted sleeve. The lining runs beneath both adjoining surfaces.
        edge = p[0]
        rim = edge - n[0] * 0.003
        inside = self.at(a, 0.030 + 0.011 * front, -0.018)
        underside = mix(rim, inside, 0.56) + Y * 0.004
        lining = np.stack([inside, underside, rim, edge])

        def turn(q):
            t = np.repeat([1.0, 0.54, 0.0, 0.0], len(edge))
            leather, knit = weight(q), self.weights(q)
            return {
                bone: (1 - t) * leather.get(bone, 0.0) + t * knit.get(bone, 0.0)
                for bone in ('Chest', self.clav, self.cap, self.scale, self.upper)
            }

        m.grid(lining, turn, '201f22', 'wool', flip=self.s < 0)
        tone = pigment('38373b') * (1 + 0.089 * np.sin(u * 13 + t * 5) + 0.062 * np.cos(u * 7 - t * 9))[..., None]
        plate(m, p, weight, tone, EXPOSED, flip=self.s < 0, edges=(0, 1, 2), edge_color='25252a', thick=0.00155)
        stitching(m, p[1], n[1], weight, '867360', 0.0061)
        # A pair of worked seams follows the outer perimeter. A narrower
        # binding overlaps the yoke close to the neck.
        m.tube(p[2] + n[2] * 0.0005, 0.0010, weight, '39383a', 'welt', n=4)
        for k in (1, -2):
            stitching(m, p[:, k], n[:, k], weight, '806956', 0.0066)
        stitching(m, p[-3], n[-3], weight, '695747')
        for k in (3, -4):
            m.rivet(p[3, k] + n[3, k] * 0.001, n[3, k], 0.0034, weight, STEEL, n=7)
        for k in (0, -1):
            lining = p[:, k].copy()
            lining[:, 0] *= 0.86
            lining[:, 1] -= 0.012
            lining[:, 2] *= 0.81
            m.grid(np.stack([p[:, k], lining]), weight, '28262a', 'wool', flip=(k == 0) == (self.s < 0))

    def hand_mesh(self):
        # The fitted climbing glove and the exposed hand share the same
        # joint centres, palm surface, finger spread and grip geometry.
        p = morph(
            {
                'caucasian-female-young': 0.67,
                'caucasian-male-young': 0.33,
                'universal-female-young-maxmuscle-averageweight': 0.27
            }
        )
        b = bones(p)
        wrist = b['wrist.R'][0]
        down = unit(b['finger3-1.R'][0] - wrist)
        forward = perp(down, b['finger2-1.R'][0] - b['finger5-1.R'][0])
        lateral = np.cross(down, forward)
        hand = (p - wrist) @ np.stack([lateral, -down, -forward], axis=1)
        hand *= V([0.109, 0.099, 0.102]) * self.size
        raw = obj()
        indices = raw.faces[:, :, 0]
        cut = (hand[:, 1] < 0.030) & (mag(hand) < 0.234)
        indices = indices[cut[indices].all(1)]
        used, tri = np.unique(indices, return_inverse=True)
        tri = tri.reshape(-1, 3)
        if self.s < 0:
            tri = tri[:, ::-1]
        local = hand[used]
        local[:, 0] *= self.s
        uv = np.column_stack(
            [np.clip((local[:, 2] + 0.105) / 0.206, 0, 1), np.clip(0.14 - local[:, 1] * 4.2, 0.0, 1.0)]
        )
        # The thumb opposes the closing fingers. Keep it separate around
        # the palm so it can wrap a rope or a bar.
        from human import WEIGHTS

        lookup = np.zeros(len(p))
        for i in (1, 2, 3):
            for idx, k in WEIGHTS[f'finger1-{i}.R']:
                lookup[idx] += k
        thumb = np.minimum(lookup[used], 1.0)
        # A closer finger spread keeps adjacent pads alongside one another
        # when the hand takes a grip, while retaining an opposing thumb.
        for finger, length, shift in [
            (2, 0.162, 0.014), (3, 0.174, -0.006), (4, 0.161, -0.018), (5, 0.128, -0.019)
        ]:
            lookup.fill(0)
            for j in (1, 2, 3):
                for idx, k in WEIGHTS[f'finger{finger}-{j}.R']:
                    lookup[idx] += k
            t = ease(0.074, length, -local[:, 1] / self.size)
            local[:, 2] += shift * self.size * t * np.minimum(lookup[used], 1.0)
        distal = np.zeros_like(thumb)
        for finger in range(1, 6):
            lookup.fill(0)
            for idx, k in WEIGHTS[f'finger{finger}-3.R']:
                lookup[idx] = k
            mask = lookup[used] > 0.61
            height = local[mask, 1]
            distal[mask] = ease(0.016, 0.010, (height - height.min()) / self.size)
        points = local @ self.frame.T + self.m.rig[self.hand][1]
        d = -local[:, 1] + local[:, 2] * 0.15
        curl = ease(0.075 * self.size, 0.10 * self.size, d) * (1 - thumb)
        tip = ease(0.110 * self.size, 0.133 * self.size, d) * (1 - thumb)
        # Only the proximal wrist flexes into the forearm. The palm and
        # fingers keep their calibrated shape and grip pivot at every pose.
        bridge = ease(0.001, 0.030, local[:, 1]) * (1 - thumb)
        weights = {
            self.hand: 1 - curl - thumb - 0.91 * bridge,
            self.cuff: 0.63 * bridge,
            self.fore: 0.28 * bridge,
            'Fingers' + self.suffix: curl - tip,
            'Tips' + self.suffix: tip,
            'Thumb' + self.suffix: thumb
        }
        normal = norms(points, tri)
        back = normal @ self.frame[:, 0] * self.s
        nail = distal * ease(0.45, 0.8, back)
        warmth = ease(0.062, 0.105, d) * ease(0.15, 0.113, d)
        tone = pigment('333137') * (
            1.0 + nail[:, None] * V([0.19, 0.16, 0.22]) - warmth[:, None] * V([0.0, 0.065, 0.07])
        )
        self.m.append(points, tri, tile('matte', *uv.T), weights, tone, normal=normal)
        # Find the open boundary of the hand topology. Save its exact
        # positions and normals for the forearm to meet under wrist twist.
        edges = np.vstack([tri[:, [i, (i + 1) % 3]] for i in range(3)])
        pairs, hits = np.unique(np.sort(edges, axis=1), axis=0, return_counts=True)
        rim = np.unique(pairs[hits == 1])
        theta = np.arctan2(local[rim, 0], local[rim, 2]) % TAU
        order = rim[theta.argsort()]
        ring = np.r_[order, order[0]]
        self.wrist = points[ring], normal[ring], {bone: values[ring] for bone, values in weights.items()}

    def knuckles(self):
        # A shaped, padded back fits over the knuckles. Keep the underside
        # of the fingers unobstructed for the ledge and cylinder grips.
        u, v = field(13, 10)
        z = (u - 0.5) * (0.049 + 0.015 * np.sin(0.78 * PI * v))
        y = -0.013 - v * (0.063 + 0.010 * np.sin(u * PI) - 0.004 * u)
        x = 0.020 - 0.008 * ease(0.23, 1.1, v) - 0.033 * (u - 0.5) ** 2
        x += 0.0014 * np.sin(PI * v) ** 2 * np.cos(u * 6 * PI + 0.8)
        local = np.stack([x * self.s, y, z], axis=-1) * self.size
        p = local @ self.frame.T + self.m.rig[self.hand][1]
        n = unit(np.cross(np.gradient(p, axis=1), np.gradient(p, axis=0))) * self.s
        plate(self.m, p, self.hand, HIDE, 'hide', flip=self.s < 0, edges=(0, 1, 3), edge_color='514840',
              thick=0.0011)
        stitching(self.m, p[-2], n[-2], self.hand)
        for k in (2, 5, 8, 11):
            self.m.rivet(p[-3, k], n[-3, k], 0.0033, self.hand, STEEL, n=6)
            line = p[3:-3, k] + n[3:-3, k] * 0.0005
            self.m.tube(line, 0.0012, self.hand, '4a4342', 'hide', n=4)

    def build(self):
        self.body()
        self.shoulderplate()
        self.hand_mesh()


def trousers(m, male):
    cloth = obj(group_name='helper-tights')
    sex = 'male' if male else 'female'
    ref = morph(
        {
            f'caucasian-{sex}-young': 0.60,
            f'african-{sex}-young': 0.26,
            f'asian-{sex}-young': 0.14,
            f'universal-{sex}-young-maxmuscle-averageweight': 0.40
        }
    )
    sk = bones(ref)
    hip, knee, ankle = [sk[name][0] for name in ['upperleg01.R', 'lowerleg01.R', 'foot.R']]
    p = ref * np.array([-1, 1, -1])
    scale = (HIP_Y - KNEE_Y) / (hip[1] - knee[1])
    y = HIP_Y + (p[:, 1] - hip[1]) * scale
    centerx = np.interp(y, [ANKLE_Y, KNEE_Y, HIP_Y], [-ankle[0], -knee[0], -hip[0]]) * scale
    centerz = np.interp(y, [ANKLE_Y, KNEE_Y, HIP_Y], [-ankle[2], -knee[2], -hip[2]]) * scale
    fitted = leg_offset(male)
    target = np.abs(p[:, 0]) * scale - centerx + fitted
    x = mix(target, np.abs(p[:, 0]) * scale * 0.984, ease(0.763, 0.947, y))
    z = (p[:, 2] * scale - centerz) * 1.024
    # Tailor the trouser legs to the boot tops and cinches. The source
    # pattern provides natural joint loops, while these profiles establish
    # the same contact surface for the body, seams and hardware.
    profile = PchipInterpolator(
        [0.33, 0.397, 0.430, 0.472, 0.510, 0.557, 0.600, 0.676, 0.738, 0.795, 0.837, 0.910, 0.970, 1.030, 1.065],
        np.array(
            [
                [0.048, 0.049, 0.017], [0.053, 0.052, 0.012], [0.056, 0.054, 0.010], [0.059, 0.060, 0.009],
                [0.060, 0.061, 0.002], [0.062, 0.064, -0.003], [0.065, 0.074, -0.009], [0.075, 0.086, -0.015],
                [0.083, 0.093, -0.015], [0.086, 0.098, -0.011], [0.090, 0.101, 0.003], [0.092, 0.106, 0.005],
                [0.084, 0.117, 0.004], [0.071, 0.098, 0.002], [0.060, 0.090, 0.002]
            ]
        )
    )

    def leg(a, y, s, off=0.0):
        a, y = np.broadcast_arrays(a, y)
        w = profile(y)
        return np.stack(
            [fitted * s + (w[..., 0] + off) * np.sin(a), y, (w[..., 1] + off) * np.cos(a) + w[..., 2]], axis=-1
        )

    env = profile(np.clip(y, 0.33, 1.065))
    angle = np.arctan2((x - fitted) / env[:, 0], (z - env[:, 2]) / env[:, 1])
    t = ease(0.833, 0.923, y)
    x = mix(fitted + np.sin(angle) * env[:, 0], x * 0.965, t)
    z = mix(np.cos(angle) * env[:, 1] + env[:, 2], z * 0.975, t)
    # Smooth the short transition from the inner thighs to the waistband.
    # The centre seam should lie behind the front faces of the two legs.
    fly = ease(0.822, 0.917, y) * ease(1.01, 0.949, y) * ease(0.103, 0.025, x) * ease(-0.033, -0.082, z)
    z += fly * (0.026 if male else 0.012)
    # Slip the upper pattern under the short, fitted jacket.
    narrow = ease(0.926, 1.006, y)
    x *= 1 - 0.132 * narrow
    z *= 1 - 0.198 * narrow
    # Fine leather folds under and behind the knee, with stress lines
    # beneath the thigh bindings.
    folds = 0.0034 * np.sin((y - 0.513) * 124 + 2.25 * np.cos(angle * 2)) * np.exp(-(((y - 0.55) / 0.078) ** 2))
    folds += 0.0034 * np.sin(y * 140 + 1.4 * np.sin(angle)) * np.exp(-(((y - 0.757) / 0.117) ** 2))
    # Slanting creases above the legs and a shallow stitched front opening.
    ease_front = ease(-0.025, -0.076, z)
    folds += 0.0046 * ease_front * np.sin(132 * y - 44 * x) * np.exp(-(((y - 0.877) / 0.098) ** 2))
    z += (
        ease_front
        * ease(0.839, 0.939, y)
        * (0.009 * np.exp(-((x / 0.016) ** 2)) - 0.0037 * np.exp(-(((x - 0.023) / 0.01) ** 2)))
    )
    x += np.sin(angle) * folds
    z += np.cos(angle) * folds
    points = np.stack([np.sign(p[:, 0]) * x, y, z], axis=-1)
    selected = cloth.faces[:, :, 0]
    selected = selected[((y[selected].min(1) > 0.338) & (y[selected].max(1) < 1.061))]
    ids, indices = np.unique(selected, return_inverse=True)
    indices = indices.reshape(-1, 3)
    points = points[ids]
    y = points[:, 1]
    x = points[:, 0]
    z = points[:, 2]
    lower = 1 - ease(0.464, 0.583, y)
    top = ease(0.818, 0.985, y)
    side = ease(-0.039, 0.039, x)
    weights = {
        'Pelvis': top,
        'ThighR': (1 - lower - top) * side,
        'ThighL': (1 - lower - top) * (1 - side),
        'CalfR': lower * side,
        'CalfL': lower * (1 - side)
    }
    uv = tile('matte', 0.5 + x * 2.16, (y - 0.31) * 1.28)
    front = ease(-0.045, -0.092, z) * ease(0.868, 0.929, y)
    seam = np.exp(-(((x - 0.005) / 0.018) ** 2)) * front
    m.append(points, indices, uv, weights, pigment('333236') * (1.0 - 0.25 * seam[:, None]))
    # The outer seams follow the extents of the fitted pattern.
    for s, label in [(-1, 'L'), (1, 'R')]:
        heights = np.linspace(0.559, 0.852, 21)
        center = leg(s * PI * 0.5, heights, s, 0.003)
        region_profile(m, center, 0.009, 0.002, 'Thigh' + label, '584a42', 'welt', s * X)
        for step in (0.68, 0.775):
            if s == 1 and step > 0.70:
                continue
            a = np.linspace(0, TAU, 27)
            y0 = step + 0.014 * np.sin(a)
            q = leg(a, y0, s, 0.004)
            outward = unit(q - V([s * fitted, step, -0.004]))
            region_profile(m, q, 0.015, 0.0028, 'Thigh' + label, '543d32', 'belt', outward, closed=True)
            k = 8 if s > 0 else 18
            buckle_at(m, q[k] + outward[k] * 0.004, outward[k], q[k + 1] - q[k - 1], 0.036, 0.030, 'Thigh' + label,
                      ANTIQUE)
            for j in [3, 5, 21, 23]:
                m.rivet(q[j] + outward[j] * 0.003, outward[j], 0.0038, 'Thigh' + label, ANTIQUE, n=6)


class Boot:
    def __init__(self, m, male, s):
        self.m = m
        self.male = male
        self.s = s
        self.label = 'L' if s < 0 else 'R'
        self.calf = 'Calf' + self.label
        self.thigh = 'Thigh' + self.label
        self.boot = 'Boot' + self.label
        self.toe = 'Toe' + self.label
        self.x = leg_offset(male) * s
        self.size = 1.037 if male else 0.99
        self.shaft = PchipInterpolator(
            [0.069, 0.110, 0.141, 0.197, 0.268, 0.337, 0.395, 0.433, 0.457],
            np.array(
                [
                    [0.045, 0.052, 0.007], [0.047, 0.055, 0.007], [0.048, 0.054, 0.010], [0.044, 0.056, 0.014],
                    [0.053, 0.066, 0.017], [0.066, 0.074, 0.019], [0.072, 0.074, 0.015], [0.069, 0.071, 0.009],
                    [0.066, 0.066, 0.007]
                ]
            )
            * self.size
        )

    def leg(self, a, y, off=0.0):
        a, y = np.broadcast_arrays(a, y)
        vals = self.shaft(y)
        return np.stack(
            [self.x + (vals[..., 0] + off) * np.sin(a), y, vals[..., 2] + (vals[..., 1] + off) * np.cos(a)], axis=-1
        )

    def weights(self, p):
        lower = 1 - ease(0.089, 0.147, p[:, 1])
        toe = 1 - ease(-0.137, -0.087, p[:, 2])
        return {self.calf: 1 - lower, self.boot: lower * (1 - toe), self.toe: lower * toe}

    def vamp(self):
        # Horizontal profiles from outsole through the toe box, arch, heel
        # and ankle. Width is largest at the ball, tapered at both ends.
        cuts = V(
            [
                [0.008, 0.063, 0.073, -0.205, 0.027], [0.014, 0.065, 0.074, -0.208, 0.024],
                [0.027, 0.065, 0.072, -0.207, 0.021], [0.030, 0.061, 0.072, -0.203, 0.021],
                [0.035, 0.063, 0.074, -0.206, 0.021], [0.041, 0.060, 0.070, -0.201, 0.020],
                [0.056, 0.058, 0.067, -0.196, 0.019], [0.067, 0.055, 0.066, -0.187, 0.018],
                [0.080, 0.053, 0.064, -0.153, 0.013], [0.093, 0.048, 0.063, -0.107, 0.008],
                [0.113, 0.048, 0.062, -0.082, 0.001], [0.135, 0.047, 0.062, -0.062, 0.000],
                [0.150, 0.043, 0.060, -0.048, 0.000]
            ]
        )
        a = np.linspace(0, TAU, 25)
        t = 0.5 - 0.5 * np.cos(a)
        width = 0.82 + 0.24 * np.exp(-(((t - 0.70) / 0.24) ** 2)) - 0.12 * np.exp(-(((t - 0.32) / 0.16) ** 2))
        sin = np.sin(a)
        x = self.x + cuts[:, 1, None] * self.size * (
            np.sign(sin) * abs(sin) ** 0.79 * width - 0.12 * self.s * t * t
        )
        z = (cuts[:, 2, None] * (1 - t) + cuts[:, 3, None] * t) * self.size
        y = cuts[:, 0, None] + cuts[:, 4, None] * ease(0.72, 1.0, t)
        # The notched heel makes a planted foot distinct from a flat sole.
        y += np.exp(-(((t - 0.35) / 0.100) ** 4)) * 0.016 * ease(0.057, 0.010, y)
        p = np.stack([x, y, z], axis=2)
        self.m.grid(p[:6], self.weights, '292324', 'matte', closed=True)
        self.m.grid(p[5:], self.weights, '393337', 'hide', closed=True)
        # Sole cap.
        ctr = np.broadcast_to(V([self.x, 0.006, -0.063]), p[0].shape)
        self.m.grid(np.stack([ctr, p[0]], axis=0), self.weights, '1e1a19', 'matte', closed=True)
        self.m.tube(p[4], 0.0022, self.weights, '62554e', 'matte', n=5, closed=True)
        self.m.tube(p[2], 0.0013, self.weights, '46382e', 'hide', n=4, closed=True)
        cap = p[5:9, 9:20].copy()
        cap[..., 1] += 0.0019
        cap[..., 2] -= 0.0028
        plate(self.m, cap, self.weights, '454344', 'iron', edges=(0, 1, 3), edge_color='78695a', thick=0.0014)
        # Double crossed instep straps.
        for side in [-1, 1]:
            t = np.linspace(0, 1, 11)
            q = curve(
                [
                    [self.x + side * 0.048, 0.055, -0.085], [self.x + side * 0.036, 0.088, -0.079],
                    [self.x, 0.114, -0.079], [self.x - side * 0.044, 0.126, -0.043],
                    [self.x - side * 0.045, 0.131, 0.012]
                ],
                t
            )
            q += Y * 0.003 * (side + 1)
            normal = unit(q - V([self.x, 0.047, -0.015]))
            region_profile(self.m, q, 0.010, 0.002, self.weights, BROWN, 'welt', normal)
            if side == self.s:
                buckle_at(self.m, q[4] + normal[4] * 0.006, normal[4], q[6] - q[2], 0.029, 0.026, self.weights,
                          ANTIQUE, 0.0018)

    def gaiter(self):
        u, v = field(20, 24)
        a = TAU * u
        y = 0.099 + 0.349 * v
        folds = (0.003 * np.sin(159 * y + 0.8 * np.sin(a)) + 0.0028 * np.cos(119 * y - 2 * np.cos(a))) * np.exp(
            -(((y - 0.195) / 0.070) ** 2)
        )
        p = self.leg(a, y, folds)
        self.m.grid(p, self.weights, '383137', 'hide', closed=True)
        # Front greave with a shallow central ridge.
        u, v = field(12, 13)
        a = PI + (u - 0.5) * (0.92 + 1.34 * v)
        y = 0.156 + 0.286 * v + 0.024 * abs(u - 0.5)
        p = self.leg(a, y, 0.006 + 0.005 * np.exp(-(((u - 0.5) / 0.092) ** 2)))
        plate(self.m, p, self.weights, '4b4746', 'iron', edges=(0, 1, 2, 3), edge_color='726a60')
        # Rolled boot cuffs and the bindings around each calf.
        for y, width, off, mat, color in [
            (0.145, 0.012, 0.008, 'welt', HIDE),
            (0.184, 0.012, 0.011, 'belt', BROWN),
            (0.318, 0.011, 0.010, 'belt', '3e3838'),
            (0.388, 0.012, 0.012, 'belt', '3e3838'),
            (0.434, 0.019, 0.011, 'welt', HIDE)
        ]:
            a = np.linspace(0, TAU, 21)
            p = self.leg(a, y, off)
            n = np.stack([np.sin(a), 0 * a, np.cos(a)], axis=1)
            region_profile(self.m, p, width, 0.003, self.weights, color, mat, n, closed=True)
            if mat == 'belt':
                k = 6 * self.s
                buckle_at(self.m, p[k] + n[k] * 0.005, n[k], p[k + 1] - p[k - 1], 0.024, 0.030, self.weights,
                          ANTIQUE, 0.0018)
                for i in (k - 2, k + 3):
                    self.m.rivet(p[i] + n[i] * 0.004, n[i], 0.0037, self.weights, ANTIQUE, n=6)
        # Stitched vertical back seam follows the calf silhouette.
        y = np.linspace(0.145, 0.415, 12)
        p = self.leg(0.10 * self.s, y, 0.003)
        region_profile(self.m, p, 0.008, 0.002, self.weights, '59443a', 'thread', Z)
        # Knuckle-shaped floating knee guard, articulated between shin and thigh.
        u, v = field(14, 11)
        a = (u - 0.5) * 2.88 + PI
        y = 0.437 + v * 0.165 + 0.015 * np.sin(PI * u) * np.cos(PI * (v - 1))
        r = 0.069 + 0.010 * np.sin(v * PI) - 0.003 * np.cos(PI * u * 2)
        p = np.stack(
            [self.x + np.sin(a) * r, y, np.cos(a) * (0.066 + 0.023 * np.sin(PI * v) ** 0.8) - 0.002], axis=2
        )

        def knee(points):
            k = ease(0.467, 0.568, points[:, 1])
            return {self.calf: 1 - k, self.thigh: k}

        plate(self.m, p, knee, '444044', 'hide', edges=(0, 1, 2, 3), edge_color='594e42', thick=0.002)
        a = (u - 0.5) * 2.07 + PI
        y = 0.450 + v * 0.135 + 0.024 * np.sin(PI * u) * np.cos(PI * (v - 1))
        p = np.stack(
            [
                self.x + np.sin(a) * (0.069 + 0.014 * np.sin(PI * v)),
                y,
                np.cos(a) * (0.078 + 0.020 * np.sin(PI * v)) - 0.004
            ],
            axis=2
        )
        plate(self.m, p, knee, '49494f', 'iron', edges=(0, 1, 2, 3), edge_color='8b8073', thick=0.0016)
        for k in [1, -2]:
            for l in (2, -3):
                self.m.rivet(p[k, l], -Z, 0.004, knee, ANTIQUE, n=6)
        for y0 in [0.491, 0.565]:
            a = np.linspace(-1.96, 1.96, 16)
            radius = 0.067 if y0 < 0.52 else 0.069
            p = np.stack(
                [self.x + radius * np.sin(a), y0 + np.sin(a) * 0.005, (radius + 0.006) * np.cos(a)], axis=1
            )
            region_profile(self.m, p, 0.009, 0.002, knee, BROWN, 'welt', unit(p - V([self.x, y0, 0.0])))

    def build(self):
        self.vamp()
        self.gaiter()


def dagger(m, origin, direction, flat, weights, scale=1.0, drawn=False, stow=False):
    # A flat scabbard, split guard, spiral wrapped grip and faceted nickel pommel.
    frame = axis_frame(np.zeros(3), direction, np.cross(direction, flat))

    def place(p):
        return origin + (V(p) * scale) @ frame.T

    def body(profile, color, mat, n=9):
        return m.loft(V(profile) * scale, weights, color, mat, n=n, frame=frame, offset=origin)

    if not drawn:
        body(
            [
                [-0.191, 0.001, 0.001], [-0.180, 0.010, 0.007], [-0.15, 0.014, 0.008], [-0.011, 0.024, 0.011],
                [0, 0.023, 0.011]
            ],
            BROWN,
            'hide'
        )
        body(
            [
                [-0.195, 0.001, 0.001], [-0.189, 0.007, 0.005], [-0.173, 0.013, 0.009], [-0.169, 0.013, 0.009],
                [-0.166, 0.001, 0.001]
            ],
            ANTIQUE,
            'steel'
        )
        body([[-0.024, 0.024, 0.012], [-0.021, 0.026, 0.012], [-0.004, 0.026, 0.012], [0, 0.024, 0.012]], NICKEL,
             'gilt')
        for s in [-1, 1]:
            p = place([[0.009 * s, -0.161, 0.006], [0.017 * s, -0.078, 0.008], [0.020 * s, -0.017, 0.007]])
            m.tube(p, 0.0013 * scale, weights, ANTIQUE, 'steel', n=4)
            m.rivet(p[1], frame[:, 2], 0.0031 * scale, weights, NICKEL, n=6)
    else:
        body(
            [
                [-0.199, 0.0001, 0.0001], [-0.149, 0.013, 0.004], [-0.089, 0.015, 0.005], [-0.009, 0.022, 0.006],
                [0.006, 0.020, 0.006]
            ],
            'edeae4',
            'steel',
            4
        )
        for s in [-1, 1]:
            m.tube(place([[s * 0.011, -0.032, 0.003], [s * 0.007, -0.11, 0.003], [0.0, -0.181, 0.001]]), 0.0008,
                   weights, STEEL, n=4)
    old = m.layer
    if stow:
        m.layer = 'StowedGrip'
    body([[0.001, 0.012, 0.012], [0.006, 0.020, 0.016], [0.016, 0.019, 0.015], [0.026, 0.013, 0.013]], NICKEL,
         'gilt', 10)
    # Swept guard.
    g = place(
        [
            [-0.052, -0.016, 0.002], [-0.045, 0.004, 0], [-0.026, 0.015, 0], [0, 0.015, 0], [0.029, 0.013, 0],
            [0.046, 0.007, 0], [0.055, 0.023, 0]
        ]
    )
    m.tube(g, V([0.002, 0.006, 0.007, 0.008, 0.007, 0.005, 0.002]) * scale, weights, ANTIQUE, n=7, axis=frame[:, 2])
    body([[0.022, 0.012, 0.012], [0.032, 0.015, 0.014], [0.087, 0.013, 0.012], [0.112, 0.015, 0.013]], '47302a',
         'hide', n=10)
    t = np.linspace(0, 1, 53)
    p = np.stack([0.014 * np.sin(t * TAU * 7), 0.029 + 0.076 * t, 0.013 * np.cos(t * TAU * 7)], axis=1)
    m.tube(place(p), 0.0016 * scale, weights, '786552', 'welt', n=4, axis=frame[:, 1])
    body(
        [
            [0.100, 0.015, 0.014], [0.106, 0.019, 0.016], [0.114, 0.014, 0.012], [0.124, 0.020, 0.017],
            [0.136, 0.015, 0.014], [0.147, 0.002, 0.002]
        ],
        NICKEL,
        'steel',
        n=8
    )
    m.rivet(place([0, 0.125, 0.015]), frame[:, 2], 0.007, weights, '80292c', n=8)
    m.layer = old


def equipment(m, male):
    # Back scabbard and a second knife fixed to the outside of the left thigh.
    dagger(m, V([0.082, 1.033, 0.151 if not male else 0.157]), unit(V([0.89, 0.43, -0.082])), Z, 'Pelvis', 1.12,
           stow=True)
    dagger(m, V([-0.184, 0.824, -0.028]), unit(V([-0.14, 0.948, 0.23])), -X, 'ThighL', 0.9)
    # Two cinch loops around the back scabbard.
    for k in (-0.091, 0.005):
        y = 1.033 + (k - 0.082) * 0.48
        p = V([k, y, 0.165 + (0.006 if male else 0)])
        q = p + V(
            [
                [-0.022, 0.038, -0.014], [-0.013, 0.022, 0.004], [0, 0, 0.007], [0.016, -0.034, 0.001],
                [0.027, -0.051, -0.017]
            ]
        )
        region_profile(m, q, 0.014, 0.0034, 'Pelvis', SADDLE, 'welt', Z)
        m.rivet(q[2] + Z * 0.002, Z, 0.005, 'Pelvis', ANTIQUE, n=6)
    m.layer = 'HeldBlade'
    parent = 'PalmR'
    frame = arm_frame(1)
    origin = m.rig[parent][1] + frame @ V([-0.041, -0.086, -0.065])
    dagger(m, origin, frame[:, 2], frame[:, 0], parent, 1.0, drawn=True)
    m.layer = 'Uniform'


# Each cut has one common garment and a detachable layer per rider. The
# layers use the same atlas and bind pose as the two climbing-knife states.
RIDERS_BY_CUT = {'f': (0, 1, 6), 'm': (2, 3, 4, 5, 7, 8, 9, 10)}


def bare_arm(sleeve, index, a, d):
    skin, _ = FOREARMS[index]
    # Warmth by the elbow, a gradual shift around each tendon and deeper
    # shading below the turned-up sleeve. Continue this tone under the ink.
    tint = pigment(skin) / 0.70
    color = tint * (1.0 - 0.23 * ease(0.389, 0.333, d)[..., None] * V([0.55, 1.0, 1.0]))
    muscle = 0.046 * np.cos(2 * a + 0.6) * np.exp(-(((d - 0.407) / 0.066) ** 2))
    tendon = 0.025 * np.sin(7 * a + sleeve.s * d * 13) * ease(0.423, 0.514, d)
    return color * (1.0 + muscle + tendon - 0.03 * ease(0.518, 0.556, d))[..., None]


def forearm(sleeve, index):
    m = sleeve.m
    if index in FOREARMS:
        # The sleeve ends at the elbow, so an exposed wrist must articulate
        # with the hand, including at the extreme bends on bars and ropes.
        wrist, normal, seam = sleeve.wrist
        u, v = field(len(wrist), 20)
        a = TAU * u
        d = 0.552 - v * 0.224
        p = sleeve.at(a, d, 0.001)
        p[0] = wrist
        p[1] = mix(p[2], wrist, 0.61)
        weights = sleeve.weights(p.reshape(-1, 3))
        n = len(wrist)
        for bone in (sleeve.hand, sleeve.cuff, sleeve.fore):
            weights[bone][:n] = seam[bone]
        weights[sleeve.cuff][n : 2 * n] = 0.29
        weights[sleeve.fore][n : 2 * n] = 0.71
        m.grid(p, weights, bare_arm(sleeve, index, a, d), uv=surface(index, sleeve.s, u, v), closed=True)
        m.meshes[m.layer][-1][0]['NORMAL'][:n] = normal
        u, v = field(23, 22)
        a = TAU * u
        # The rolled cuff follows the flexure instead of forming a band
        # around it. Loose folds are fuller on the inside of the elbow.
        sweep = a * sleeve.s
        turn = sweep + 0.39 * sleeve.s
        d = 0.361 - 0.141 * v + 0.006 * np.sin(turn + 0.76 * v) + 0.0042 * np.cos(3 * turn - 1.73 * v)
        roll = 0.007 + 0.0016 * np.sin(6 * turn + 0.7 * v)
        for i, (height, lean, phase) in enumerate(
            [(0.12, 0.084, 1.1), (0.31, -0.062, 3.9), (0.52, 0.069, 2.4), (0.68, -0.103, 0.2), (0.87, 0.074, 4.3)]
        ):
            path = height + lean * np.sin(turn + phase) + 0.022 * np.cos(3 * turn - i)
            t = (v - path) / 0.057
            pull = 0.72 + 0.46 * np.sin(turn - 0.64 * i)
            roll += 0.008 * pull * (np.exp(-t * t) - 0.62 * np.exp(-((t + 1.55) ** 2)))
        roll = gaussian_filter(roll, (0.36, 0.38), mode=('nearest', 'wrap'))
        roll[:, 0] = roll[:, -1] = 0.5 * (roll[:, 0] + roll[:, -1])
        hem = 0.007 * np.exp(-(((v - 0.057) / 0.050) ** 2))
        edge = ease(0, 0.084, v) * ease(1, 0.83, v)
        p = sleeve.at(a, d, np.maximum(roll * edge, 0.0011) + 0.0032 + hem)
        shade = pigment('302f32') * np.clip(0.57 + 45 * roll[..., None], 0.43, 1.41)

        def folded(q):
            # A smooth transfer over the elbow prevents a hard peak
            # when two opposed sleeves press against one another.
            dist = (sleeve.top - q) @ sleeve.frame[:, 1]
            t = ease(HUMERUS - 0.064, HUMERUS + 0.056, dist)
            cloth = {sleeve.upper: (1 - t) ** 3, sleeve.elbow: 3 * t * (1 - t), sleeve.fore: t ** 3}
            fore = sleeve.weights(q)
            cuff = ease(0.309, 0.326, dist)
            return {key: mix(value, fore[key], cuff) for key, value in cloth.items()}

        m.grid(p, folded, shade, 'wool', closed=True)
        stitching(m, p[1], sleeve.n(a[1]), folded, '4d4641', 0.0061)
        lining = sleeve.at(a[0], d[0] - 0.007, -0.006)
        m.grid(np.stack([lining, p[0]]), folded, '222124', 'wool', closed=True)
    else:
        sleeve.gauntlet()
        sleeve.knuckles()
        # Reinforced climbing sleeves. Sawyer wears weathered oxblood
        # bracers. The riders with heavier shoulder lames use iron guards.
        u, v = field(19, 11)
        a = u * TAU
        d = 0.56 - 0.251 * v
        r = 0.0006 + 0.0024 * ease(0.447, 0.318, d) * np.sin(d * 210 + 2 * np.sin(a))
        m.grid(sleeve.at(a, d, r), sleeve.weights, FELT, 'wool', closed=True)
        sleeve.strap(0.319, 0.005, 0.002, 'welt', FELT, False)
        u, v = field(14, 10)
        a = sleeve.s * (-0.63 + 4.34 * u - 0.08 * v)
        d = 0.553 - v * (0.148 + 0.041 * np.sin(PI * u) ** 1.35)
        p = sleeve.at(a, d, 0.0039)
        stitching(m, p[-2], sleeve.n(a[-2]), sleeve.weights)
        color = '62493e' if index == 3 else HIDE
        plate(m, p, sleeve.weights, color, 'iron' if index in (4, 5) else 'hide', flip=sleeve.s < 0,
              edges=(0, 1, 3), edge_color=BLACK)
        sleeve.strap(0.45 if index == 3 else 0.427, 0.010, 0.006, 'welt', BROWN, False)
        if index in (1, 3, 4):
            sleeve.strap(0.516, 0.008, 0.006, 'belt', BROWN)
        if index in (0, 4, 5):
            for a0 in (1.11, 1.57, 2.04):
                t = np.linspace(0, 1, 8)
                a = sleeve.s * (a0 + 0.11 * np.sin(PI * t))
                d = 0.516 - 0.139 * t
                m.tube(sleeve.at(a, d, 0.006), 0.00165, sleeve.weights, '625955', n=5)


def silver_star(m, center, n, weight, radius):
    # Folded silver points catch four different facets of the sky.
    axis = unit(np.cross(Y, n))
    up = np.cross(n, axis)
    theta = np.arange(9) * PI / 4
    r = np.where(np.arange(9) % 2, 0.30 * radius, radius)
    arms = np.cos(theta)[:, None] * axis + np.sin(theta)[:, None] * up
    rim = center + r[:, None] * arms
    for k in range(8):
        p = np.stack([center + 0.0045 * n, rim[k], rim[k + 1]])
        m.append(p, [[0, 1, 2]], tile('steel', V([0.5, 0.2, 0.8]), V([0.3, 0.6, 0.8])), weight,
                 SILVER if k % 2 == 0 else ANTIQUE)


def rank_stars(coat, count):
    for j in range(count):
        a = PI - (0.235 + j * 0.148)
        center = coat.at(a, 1.388 + 0.003 * j, 0.024)
        n = unit(coat.n(a) + Y * 0.32)
        silver_star(coat.m, center, n, 'Chest', 0.014)


def tab_closure(coat, index):
    # Individual strap tabs, each with one keeper, tongue and rivet.
    if index == 0:
        return
    m = coat.m
    levels = {
        1: (1.243, 1.321, 1.398), 2: (1.154, 1.232), 3: (1.176, 1.284, 1.382), 4: (1.234, 1.306, 1.38),
        5: (1.158, 1.263, 1.354), 6: (1.254, 1.337), 7: (1.197, 1.304), 8: (1.248, 1.314), 9: (1.192, 1.284),
        10: (1.198, 1.292, 1.376)
    }
    size = 1.03 if index in (4, 6, 10) else 0.86 if index == 8 else 0.94
    for level in levels[index]:
        t = np.linspace(0, 1, 15)
        a = PI + (0.28 - 0.585 * t) * size
        y = level + 0.002 * np.sin(t * PI) + (0.013 if index == 8 else 0.005) * (0.48 - t)
        # Taper the loose end. Follow the contours of the centre placket
        # and close the last few millimetres under the metal keeper.
        middle = ease(0.062, 0.016, abs(np.sin(a)) * 0.18)
        extra = 0.006 * ease(1.36, 1.391, level) + (0.007 if index == 8 and level > 1.27 else 0.0)
        offset = 0.009 + (0.005 + extra) * middle
        if index == 8:
            offset -= 0.005 * (ease(0.22, 0.0, t) + ease(0.78, 1.0, t))
        width = 0.0112 * size * (0.12 + 0.88 * ease(1.04, 0.79, t))
        q = coat.sew(a, y, width, HIDE, 'belt', offset=offset, thickness=0.0019)
        edge = coat.n(a)
        for side in [2, 3]:
            stitching(m, q[side], edge, trunk_weights, '766251', 0.006)
        loc = a[6]
        n = edge[6]
        center = coat.at(loc, y[6], offset[6] + 0.004)
        buckle_at(m, center, n, X, 0.022 * size, 0.027 * size, trunk_weights,
                  NICKEL if index in (3, 6, 10) else STEEL if index == 8 else ANTIQUE, 0.00185)
        m.rivet(coat.at(a[-4], y[-4], offset[-4] + 0.002), edge[-4], 0.0032, trunk_weights, STEEL, n=6)


def baldric(coat, side, width):
    # The diagonal shoulder belt wraps continuously across front and back
    # and runs beneath the main belt where the loose end is secured.
    t = np.linspace(0, 1, 27)
    a = side * curve([-1.42, -0.94, -0.47, -0.11, 0.16, 0.37, 0.56, 0.72, 0.79], t, True)
    y = curve([1.042, 1.09, 1.146, 1.198, 1.25, 1.30, 1.358, 1.408, 1.442], t, True)
    gap = 0.011 + 0.007 * np.sin(PI * t) ** 2 + 0.006 * ease(0.62, 0.84, t) - 0.024 * ease(0.85, 0.98, t)
    back = coat.at(a, y, gap - 0.004)
    front = coat.at(PI - a, y, gap + 0.002)
    # The baldric rises over the yoke in a continuous curve. Keep the
    # edges tangent to both panels as the belt rounds the shoulder.
    x = side * 0.139
    t0 = np.linspace(0, 1, 10)[1:]
    back[-9:] = curve(
        [
            back[-10], [side * 0.107, 1.363, 0.130], [side * 0.126, 1.405, 0.118], [x, 1.438, 0.096],
            [x, 1.463, 0.068]
        ],
        t0
    )
    front[-9:] = curve(
        [
            front[-10], [side * 0.106, 1.354, -0.139], [side * 0.126, 1.400, -0.128], [x, 1.433, -0.111],
            [x, 1.456, -0.090]
        ],
        t0
    )
    over = curve(
        [back[-1], [x, 1.476, 0.035], [x, 1.479, -0.010], [x, 1.473, -0.051], front[-1]], np.linspace(0, 1, 10)
    )[1:-1]
    strap = np.vstack([back, over, front[::-1]])
    on = unit(over - V([x, 1.405, 0.0]))
    outward = np.vstack([coat.n(a), on, coat.n(PI - a)[::-1]])
    rise = ease(16, 23, np.arange(len(strap))) * ease(45, 38, np.arange(len(strap)))
    rounded = unit(strap - V([x * 0.86, 1.389, 0.0]))
    outward = unit(mix(outward, rounded, rise[:, None]))
    region_profile(coat.m, strap, width, 0.0035, trunk_weights, '403b39', 'belt', outward)
    for border in [-1, 1]:
        tangent = unit(np.gradient(strap, axis=0))
        across = np.cross(tangent, perp(tangent, outward))
        stitching(coat.m, strap + across * (width * 0.62 * border) + outward * 0.0035, outward, trunk_weights,
                  '937a63', 0.0096)
    for k in [17, 43]:
        buckle_at(coat.m, strap[k] + outward[k] * 0.005, outward[k], strap[k + 1] - strap[k - 1], 0.035,
                  width * 2 + 0.005, trunk_weights, color=NICKEL)
        coat.m.rivet(strap[k - 2] + outward[k - 2] * 0.003, outward[k - 2], 0.004, trunk_weights, ANTIQUE, n=6)


def scale_lacing(coat):
    # Violet's fitted side gussets, rows of overlapping scales and rawhide
    # laces threaded across the seam beneath each arm.
    m = coat.m
    for side in (-1, 1):
        u, v = field(10, 9)
        a = side * (0.86 + u * 1.35)
        y = 1.181 + 0.184 * v + 0.028 * np.cos(2 * PI * u)
        p = coat.at(a, y, 0.009)
        plate(m, p, trunk_weights, '454344', 'scales', flip=side < 0, edges=(0, 1), edge_color=HIDE)
        # Shoulder blades are reinforced in two stepped chevrons.
        for back in (True, False):
            u, v = field(13, 8)
            a = side * (0.034 + u * 1.02)
            edge = 1.328 + 0.047 * np.sin(u * PI * 0.80) - 0.053 * u ** 3
            y = edge * (1 - v) + 1.401 * v - 0.004 * u * v
            if not back:
                a = PI - a
            p = coat.at(a, y, 0.013 - 0.009 * ease(0.45, 1.0, v))
            plate(m, p, trunk_weights, '35363a', 'hide', flip=(side < 0) == back, edges=(2,), edge_color=BLACK,
                  thick=0.0022)
            m.tube(p[1], 0.0008, trunk_weights, THREAD, 'thread', n=4)
        for sign in (-1, 1):
            path = []
            for j in range(6):
                y = 1.065 + 0.028 * j
                a = side * (2.152 + sign * (-1) ** j * 0.124)
                n = coat.n(a)
                pt = coat.at(a, y, 0.013)
                m.rivet(pt, n, 0.006, trunk_weights, ANTIQUE, 'steel', n=7, height=0.22)
                path.append(pt + 0.002 * n)
            m.tube(path, 0.0023, trunk_weights, '483832', 'hide', n=6)
    # Two short spare knives in a side carrier. The climbing dagger stays
    # in the shared rear sheath, where the draw pose expects it.
    for j in range(2):
        a = 2.166 + 0.233 * j
        pt = coat.at(a, 1.063, 0.031)
        n = coat.n(a)
        blade_axis = unit(Y - 0.085 * X + (0.175 - 0.19 * j) * Z)
        dagger(m, pt, blade_axis, n, 'Pelvis', 0.65)
    coat.sew(np.linspace(1.97, 2.57, 11), 1.024, 0.014, HIDE, 'welt', 0.029, 0.003, 'Pelvis')


def sword_pair(m):
    # Garrick's two short swords cross behind the shoulder blades. The
    # hilts and guards are rigid with the chest. Scabbards end just above
    # the rear climbing blade, leaving both shoulder joints unobstructed.
    for s in (-1, 1):
        # Spread the left hilt outside the head and tilt it forward. Its
        # blade crosses just behind the right in the common suspension.
        mount = V([-0.176, 1.421, 0.153]) if s < 0 else V([0.114, 1.435, 0.156])
        axis = unit(V([-0.79, 1.0, -0.24]) if s < 0 else V([0.495, 1.0, 0.085]))
        frame = axis_frame(np.zeros(3), axis, np.cross(axis, Z))
        joint = 'Chest'

        def place(points):
            return mount + V(points) @ frame.T

        def lathe(table, color, mat='steel', n=10):
            m.loft(table, joint, color, mat, n, frame=frame, offset=mount)

        lathe(
            [
                [-0.425, 0.005, 0.005], [-0.390, 0.019, 0.010], [-0.25, 0.024, 0.011], [-0.045, 0.030, 0.014],
                [0, 0.031, 0.014]
            ],
            '2b2829',
            'hide'
        )
        lathe([[-0.432, 0.001, 0.001], [-0.422, 0.012, 0.007], [-0.388, 0.021, 0.012]], STEEL)
        lathe([[-0.046, 0.029, 0.014], [-0.043, 0.032, 0.016], [-0.022, 0.033, 0.016], [-0.019, 0.030, 0.014]],
              BROWN, 'belt')
        lathe([[-0.018, 0.029, 0.014], [-0.015, 0.033, 0.016], [-0.003, 0.033, 0.016], [0, 0.024, 0.012]], ANTIQUE)
        for sign in (-1, 1):
            line = place(
                [[sign * 0.004, -0.421, 0.004], [sign * 0.018, -0.34, 0.008], [sign * 0.026, -0.048, 0.008]]
            )
            m.tube(line, 0.0016, joint, '706556', 'welt', n=5)
        # Swept, blunted quillons and black leather wrapped over the tang.
        loop = place(
            [
                [0, -0.090, -0.102], [-0.030, -0.076, -0.032], [-0.032, -0.063, 0.008], [0, -0.063, 0.017],
                [0.031, -0.063, 0.008], [0.03, -0.076, -0.032], [0, -0.09, -0.102]
            ]
        )
        m.tube(loop, 0.007, joint, BROWN, 'belt', n=6, closed=True)
        m.rivet(loop[3], frame[:, 2], 0.005, joint, NICKEL, n=6)
        h = np.linspace(-1, 1, 13)
        guard = place(np.stack([0.087 * h, 0.011 - 0.026 * h * h, 0.004 * h * h], axis=1))
        m.tube(guard, 0.007 + 0.004 * np.cos(2 * PI * h) ** 2, joint, STEEL, n=8, axis=Z)
        for k, near in [(0, 1), (-1, -2)]:
            m.rivet(guard[k], guard[k] - guard[near], 0.011, joint, ANTIQUE, n=8)
        lathe(
            [
                [0.006, 0.020, 0.017], [0.016, 0.022, 0.017], [0.038, 0.016, 0.014], [0.109, 0.014, 0.013],
                [0.169, 0.017, 0.016]
            ],
            '372c29',
            'hide'
        )
        t = np.linspace(0, 1, 90)
        radius = 0.015 + 0.002 * abs(t * 2 - 1)
        braid = place(
            np.stack([radius * np.cos(t * TAU * 10), 0.031 + 0.131 * t, radius * np.sin(t * TAU * 10)], axis=1)
        )
        m.tube(braid, 0.0022, joint, '675044', 'hide', n=4, axis=axis)
        for h in (0.022, 0.168):
            lathe(
                [
                    [h - 0.008, 0.016, 0.013], [h - 0.005, 0.021, 0.018], [h + 0.005, 0.021, 0.018],
                    [h + 0.008, 0.017, 0.014]
                ],
                NICKEL
            )
        lathe([[0.172, 0.014, 0.013], [0.184, 0.027, 0.023], [0.200, 0.025, 0.022], [0.215, 0.002, 0.001]],
              '878684', 'iron', 8)
        m.rivet(place([0, 0.19, 0.021]), frame[:, 2], 0.007, joint, ANTIQUE, n=6)
    # Back suspension frog. A shallow leather binding slips beneath the
    # crossed sheaths at its ends and secures the two at their intersection.
    arc = np.linspace(0, TAU, 17)
    strap = np.stack([0.052 * np.cos(arc), 1.206 + 0.014 * np.sin(arc), 0.167 + 0.055 * np.sin(arc)], axis=1)
    m.tube(strap, 0.011, 'Chest', BROWN, 'belt', n=6, closed=True)
    m.rivet([0, 1.220, 0.232], Z, 0.013, 'Chest', NICKEL, n=9)


def quiver(m):
    # Ridoc's back quiver is canted toward the right hand. Each shaft has
    # dark feather vanes bound with a short ring of contrasting thread.
    start = V([-0.085, 1.102, 0.155])
    direction = unit(V([0.51, 1.0, 0.083]))
    frame = axis_frame(np.zeros(3), direction, np.cross(direction, Z))
    w = 'Chest'

    def place(points):
        return start + V(points) @ frame.T

    m.loft(
        [
            [0, 0.001, 0.001], [0.008, 0.032, 0.024], [0.032, 0.038, 0.028], [0.308, 0.049, 0.036],
            [0.366, 0.052, 0.039]
        ],
        w,
        HIDE,
        'hide',
        n=18,
        frame=frame,
        offset=start
    )
    for h, r, mat in [(0.024, 0.040, 'belt'), (0.073, 0.041, 'welt'), (0.279, 0.05, 'belt'), (0.36, 0.055, 'welt')]:
        m.loft(
            [
                [h - 0.012, r - 0.003, r * 0.71], [h - 0.009, r, r * 0.76], [h + 0.009, r, r * 0.76],
                [h + 0.012, r - 0.003, r * 0.71]
            ],
            w,
            '524239',
            mat,
            n=16,
            frame=frame,
            offset=start
        )
        m.rivet(place([0, h, r * 0.77]), frame[:, 2], 0.0045, w, ANTIQUE, n=6)
    for h in (0.073, 0.279):
        anchor = place([[0, h - 0.017, -0.092], [0, h, -0.073], [0, h, -0.011]])
        region_profile(m, anchor, 0.012, 0.005, w, BROWN, 'welt', frame[:, 1])
    for s in (-1, 1):
        seam = place([[0.021 * s, 0.024, 0.019], [0.024 * s, 0.199, 0.025], [0.030 * s, 0.359, 0.030]])
        m.tube(seam, 0.0012, w, THREAD, 'thread', n=4)
    for i in range(6):
        angle = i * TAU / 6
        a = np.cos(angle)
        b = np.sin(angle)
        stem = place([a * 0.031, 0.329, b * 0.023])
        tip = place([a * 0.050, 0.477 + 0.019 * np.sin(i * 2.24), b * 0.042])
        axis = unit(tip - stem)
        m.tube([stem, tip], 0.0036, w, '67513d', 'hide', n=6)
        m.rivet(tip, axis, 0.0036, w, '554230', 'hide', n=6)
        for y in (0.011, 0.079):
            m.tube([tip - axis * y, tip - axis * (y + 0.009)], 0.0045, w, '97866c', 'thread', n=6)
        for j in range(3):
            radial = turn(axis, TAU * j / 3 + 0.37 * i) @ perp(axis, Z)
            shaft = tip - axis * V([0.02, 0.029, 0.054, 0.079])[:, None]
            feather = shaft + radial * V([0.009, 0.014, 0.012, 0.003])[:, None]
            m.grid(np.stack([shaft, feather]), w, '393737' if j else '594943', 'weave')


def carving(m):
    # Liam's small whittled dragon rides on a tab above the left hip.
    # Local millimetres keep the separate horns, wing spars and curled tail
    # readable on a keepsake only nine centimetres high.
    origin = V([-0.088, 1.094, 0.133])
    frame = turn(Y, -0.49)
    n = frame[:, 2]

    def at(mm):
        return origin + V(mm) @ frame.T * 0.001

    w = 'Pelvis'
    leather = at([[0, -77, -9], [0, -50, -6], [0, -25, -6], [0, 3, -8], [0, 34, -8], [0, 47, -11]])
    region_profile(m, leather, V([0.015, 0.029, 0.029, 0.029, 0.025, 0.006]), 0.004, w, BROWN, 'welt', n)
    m.rivet(at([0, 38, -4]), n, 0.005, w, NICKEL, n=7)
    # Its own skin permits a hand-held version in the portrait pose. Keep
    # the belt tab above in the permanent layer, including its metal stud.
    m.layer = 'Carving'

    def chip(points, radii, tone='c28a4e', sides=6):
        m.tube(at(points), V(radii) * 0.001, w, tone, 'hide', n=sides, axis=n)

    # Body, arched neck, head and paired horns.
    chip([[-16, -24, 1], [-7, -11, 1], [1, -6, 2], [12, 4, 3], [14, 18, 3], [24, 24, 3], [35, 21, 3]],
         [2, 9, 13, 10, 6, 9, 4])
    chip([[20, 24, 4], [29, 22, 4], [41, 20, 5], [41, 18, 5]], [6, 6, 4, 2], 'd99f5f')
    for z in (0, 6):
        chip([[23, 29, z], [14, 34, z], [10, 40, z]], [4, 2, 0.2], 'd8a56b', 5)
    for side in (1, -1):
        m.rivet(at([27, 26, 3 + 8 * side]), n * side, 0.0018, w, '432919', 'hide', n=5)
        # Two folded wings. Hand cut ridges shade alternating facets of
        # the sails, which range back slightly to clear the arched neck.
        root = at([-6, -7, 3 + 6 * side])
        rim = at(
            [
                [-34, -3, 3 + 4 * side], [-38, 9, 3 + 6 * side], [-35, 23, 3 + 7 * side], [-25, 37, 3 + 10 * side],
                [-4, 25, 3 + 9 * side], [3, 7, 3 + 8 * side]
            ]
        )
        for i in range(len(rim) - 1):
            tri = np.stack([root, rim[i + 1], rim[i]])[::side]
            m.append(tri, [[0, 1, 2]], tile('hide', V([0.2, 0.6, 0.8]), V([0.2, 0.4, 0.9])), w,
                     'b77644' if i % 2 else 'a96737')
            m.tube([root, rim[i]], V([0.0026, 0.0008]), w, 'e3af6b', 'hide', n=5)
        m.tube(rim, 0.0023, w, 'dc9c59', 'hide', n=5)
    # A few small knife-cut spines continue down the neck.
    for x, y in [(15, 25), (10, 20), (8, 14), (5, 8)]:
        chip([[x + 2, y, 3], [x - 5, y + 6, 3]], [3.8, 0.25], 'd6a362', 4)
    chip([[-5, -8, 3], [-19, -10, 1], [-30, -21, 2], [-22, -35, 2], [0, -37, 4], [20, -30, 5], [28, -16, 5]],
         [8, 7, 5, 4, 3, 2, 0.2], 'bd8147')
    for x in (-9, 6):
        for z in (-3, 8):
            chip([[x, -7, z], [x + 4, -18, z], [x + 2, -27, z], [x + 12, -28, z]], [6, 4, 3, 1], 'cd9251', 5)
    m.layer = 'Kit10'


def insignia(sleeve, index):
    # Small black felt patches sewn to the open side of the upper arm.
    # Draw the embroidery in millimetres on the curved sleeve, including
    # the pale folded edges of the wing and the compass rose.
    def at(x, y, lift=0.008):
        return sleeve.at(sleeve.s * (1.48 + V(x) / 62.0), 0.201 - V(y) * 0.001, lift)

    def stitch(points, thick=1.1, color='998b78'):
        x, y = V(points).T
        sleeve.m.tube(at(x, y), thick * 0.001, sleeve.weights, color, 'thread', n=5)

    u, v = field(10, 7)
    x = (u - 0.5) * 88 * (1.0 - 0.16 * (1 - v) ** 4)
    y = (v - 0.5) * 97 - 9 * np.sin(PI * u) * (1 - v)
    p = at(x, y, 0.005)
    plate(sleeve.m, p, sleeve.weights, '252629', 'wool', flip=sleeve.s < 0, edges=(0, 1, 2, 3), edge_color='514941',
          thick=0.0012)
    if index == 5:
        for s in (-1, 1):
            for j in range(4):
                stitch([[0, 1], [s * 8, 13 - j * 3], [s * (25 - 3 * j), 20 - j * 5], [s * (36 - 5 * j), 35 - j * 6]],
                       1.45)
        arc = np.linspace(0, TAU, 21)
        stitch(np.stack([19 * np.cos(arc), 19 * np.sin(arc) - 24], axis=1), 1)
        for t in np.arange(8) * PI / 4:
            end = 24 if np.cos(4 * t) > 0 else 15
            stitch([[0, -24], [end * np.cos(t), -24 + end * np.sin(t)]], 1.25)
    elif index == 7:
        for s in (-1, 1):
            stitch([[s * 24, -40], [-s * 21, -2]], 1.5)
            stitch([[s * 9, -36], [s * 20, -25]], 1.25)
        stitch([[-33, 6], [-10, 35], [3, 15], [13, 28], [33, 6], [-33, 6]], 1.2)
        stitch([[-24, 16], [-15, 23], [-9, 16], [-5, 21]], 0.8)
    elif index == 9:
        arc = np.linspace(0, TAU, 30)
        stitch(np.stack([35 * np.cos(arc), 37 * np.sin(arc)], axis=1))
        # A sharp, branching flame enclosed in a ring.
        stitch(
            [
                [-2, -25], [-15, -16], [-20, -6], [-11, 15], [-9, 4], [5, 28], [3, 8], [11, 13], [18, -2],
                [15, -17], [7, -24]
            ],
            2.3
        )
        stitch([[-5, -21], [-9, -9], [0, 4], [-1, -8], [5, -2], [7, -17], [3, -23]], 1.9)


def weapon_badges(coat):
    # The right breast carries Garrick's five stitched weapon tabs.
    for j in range(5):
        y0 = 1.344 - 0.042 * (j // 2)
        a0 = PI - 0.875 + 0.273 * (j % 2)
        u, v = field(5, 4)
        a = a0 + 0.212 * (u - 0.5)
        y = y0 + 0.037 * (v - 0.5)
        p = coat.at(a, y, 0.009)
        plate(coat.m, p, trunk_weights, '252529', 'wool', edges=(0, 1, 2, 3), edge_color='4b4645', thick=0.001)

        def sew(points):
            x, y = V(points).T
            coat.m.tube(coat.at(a0 + x * 0.006, y0 + y * 0.001, 0.011), 0.0012, trunk_weights, NICKEL, 'thread',
                        n=4)

        if j in (0, 3):
            for sign in (-1, 1):
                sew([[sign * 12, -13], [-sign * 12, 13]])
                sew([[sign * 3, -12], [sign * 13, -3]])
        elif j == 1:
            sew([[-2, -14], [3, 13]])
            sew([[-9, 5], [13, 11], [13, 0], [2, 4], [-8, -4], [-9, 5]])
        elif j == 2:
            sew([[-11, -12], [12, 13]])
            sew([[1, 4], [12, 13], [5, 2]])
        else:
            sew([[-12, 14], [3, 11], [9, 4], [13, -12], [-12, 14]])
            sew([[-12, -12], [10, 11]])


def detailing(coat, index):
    m = coat.m
    if index == 1:
        # Rhiannon's stepped shoulder yoke and double row of fasteners.
        for s in (-1, 1):
            t = np.linspace(0, 1, 20)
            a = s * (0.026 + t * 1.06)
            y = 1.354 + 0.056 * t ** 0.8
            coat.sew(a, y, 0.012, HIDE, 'belt', offset=0.012)
            for k in (3, 15):
                m.rivet(coat.at(a[k], y[k], 0.016), coat.n(a[k]), 0.004, 'Chest', NICKEL, n=6)
    if index == 3:
        # Sawyer's brown bracers match the two fitted rear pack straps.
        for s in (-1, 1):
            t = np.linspace(0, 1, 23)
            a = s * (0.63 + 0.24 * t - 0.11 * np.sin(t * PI))
            y = 1.043 + 0.359 * t
            coat.sew(a, y, 0.010, '513d32', 'belt', offset=0.013)
            p = coat.at(a[13], y[13], 0.017)
            buckle_at(m, p, coat.n(a[13]), Y, 0.025, 0.026, trunk_weights, NICKEL, 0.0018)
    if index in (5, 6, 7):
        # Pair of short stitched epaulettes at the base of the collar.
        for s in (-1, 1):
            t = np.linspace(0, 1, 19)
            a = s * (0.29 + 0.93 * t)
            y = 1.436 - 0.028 * t + 0.006 * np.sin(t * PI)
            coat.sew(a, y, 0.014, HIDE, 'belt', offset=0.014)
            for k in (2, 6) if index == 6 else (3,):
                m.rivet(coat.at(a[k], y[k], 0.017), coat.n(a[k]), 0.005, 'Chest', NICKEL, n=6)
    if index == 7:
        # A small pair of swept wings on Bodhi's left breast.
        for s in (-1, 1):
            t = np.linspace(0, 1, 10)
            for k in range(3):
                a = PI + 0.98 + s * (0.02 + (0.23 - 0.043 * k) * t)
                y = 1.337 - 0.007 * k + 0.014 * t ** 1.3
                m.tube(coat.at(a, y, 0.012), 0.0026 - 0.0016 * t, 'Chest', ANTIQUE, 'thread', n=4)


def kit(coat, sleeves, index):
    coat.m.layer = 'Kit' + str(index)
    coat.collar(index)
    for sleeve in sleeves:
        forearm(sleeve, index)
        if (sleeve.s == 1 and index in (5, 9)) or (sleeve.s == -1 and index == 7):
            insignia(sleeve, index)
        if index in (1, 4, 5, 7, 10):
            sleeve.lame(1)
        if index == 4:
            sleeve.lame(2)
    tab_closure(coat, index)
    if index in (1, 3, 5, 6, 7):
        detailing(coat, index)
    if index in (5, 9):
        rank_stars(coat, 3 if index == 9 else 2)
    if index in (2, 4, 7, 9):
        baldric(coat, 1 if index == 2 else -1, 0.023 if index in (4, 9) else 0.019)
    if index == 0:
        scale_lacing(coat)
    if index == 2:
        quiver(coat.m)
    if index == 9:
        sword_pair(coat.m)
        weapon_badges(coat)
    if index == 10:
        carving(coat.m)
    coat.m.layer = 'Uniform'


def shade_garment(m):
    # The kit layers are mutually exclusive. Bake the body once, then
    # shade each accessory against it without shadows from other riders.
    m.occlusion = False
    if os.getenv('QUICK') == '1':
        return
    common = [
        pair
        for layer, meshes in m.meshes.items()
        if not layer.startswith('Kit') and layer != 'Carving'
        for pair in meshes
    ]
    # A detachable carving receives only its own fine contact shadows.
    separately = [common]
    if 'Carving' in m.meshes:
        separately.append(m.meshes['Carving'])
    scenes = [(parts, parts) for parts in separately]
    scenes.extend((parts, parts + common) for layer, parts in m.meshes.items() if layer.startswith('Kit'))
    for parts, scene in scenes:
        offsets = np.cumsum([0] + [len(obj['POSITION']) for obj, _ in scene])
        points = np.concatenate([obj['POSITION'] for obj, _ in scene])
        normals = np.concatenate([obj['NORMAL'] for obj, _ in scene])
        faces = np.concatenate([tri + offset for (_, tri), offset in zip(scene, offsets)])
        ao = bake_ao(points, normals, faces, 52, 1536)
        for (obj, _), start, end in zip(parts, offsets, offsets[1:]):
            obj['COLOR_0'] *= 0.1 + 0.9 * ao[start:end, None]


def build(male):
    m = Surface(rig(male))
    coat = Jacket(m, male)
    coat.build()
    trousers(m, male)
    sleeves = [Sleeve(m, male, s) for s in (-1, 1)]
    for sleeve in sleeves:
        Boot(m, male, sleeve.s).build()
        sleeve.build()
    equipment(m, male)
    cut = 'm' if male else 'f'
    for index in RIDERS_BY_CUT[cut]:
        kit(coat, sleeves, index)
    shade_garment(m)
    texture = dict(map='hide.webp', normal='hide-n.webp', orm='hide-r.webp', metal=1.0, scale=0.92, double=True)
    m.save('uniform-' + cut, {name: texture for name in m.meshes})


if __name__ == '__main__':
    for male, cut in [(False, 'f'), (True, 'm')]:
        if len(sys.argv) == 1 or cut in sys.argv:
            build(male)
