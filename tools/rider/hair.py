"""Offline hair modelling for the eleven supplied portraits.

Paths and guides are in the neutral head frame. Scalp geometry follows each
individual skull. All fibres and plaits use the same hair atlas and material.
"""

import numpy as np
from scipy.spatial import cKDTree

from mesh import PI, TAU, V, X, Y, Z, curve, ease, mag, mix, perp, tint, unit
from fibres import uv

# Pigment and roughness, in rider order.
FINISH = [
    ('554133', 0.62), ('2d2420', 0.68), ('352923', 0.65), ('684833', 0.64), ('ae916e', 0.70), ('65402c', 0.65),
    ('4c3e36', 0.66), ('2a211e', 0.67), ('211f24', 0.60), ('392923', 0.67), ('c4996d', 0.65)
]
# A trace of warm reflected skin under the fine clipped hairs at the temples.
ROOT = [
    'b58975', '633e31', '905c44', 'bb8360', 'b8856d', 'a26a50', 'af7b61', '956348', '93644f', 'a97256', 'c99978'
]


class Groom:
    def __init__(self, m, f):
        self.m = m
        self.index = f.index
        self.pattern = np.random.default_rng(881130 + f.index)
        self.rng = np.random.default_rng(37012 + f.index)
        top = f.points[:13370, 1].max()
        eye = f.joints['eye.R'][0][1]
        self.center = V([0.0, eye + 0.012, -0.039 if f.male else -0.038])
        cut = f.points[:13370]
        temple = cut[
            (cut[:, 1] > eye + 0.012) & (cut[:, 1] < eye + 0.05) & (cut[:, 2] < -0.018) & (cut[:, 2] > -0.102)
        ]
        width = np.clip(np.max(abs(temple[:, 0])), 0.072, 0.083)
        self.radius = V([width + 0.002, top - self.center[1] + 0.001, 0.109 if f.male else 0.098])
        # Fit a smooth spherical radial field to each skull. The hairline
        # follows its wearer around the temple, ear and back of the neck.
        sample = (cut - self.center) / self.radius
        sample = sample[(mag(sample) > 0.68) & (mag(sample) < 1.34)]
        self.shell = cKDTree(unit(sample))
        self.radial = mag(sample)
        self.color = tint(FINISH[self.index][0])
        self.m.layer = 'Hair'

    def path(self, a, t, off=0.0, tight=0.0):
        # Front widow's peak, short temple points, an opening for each ear
        # and a soft V-shape at the nape.
        a, t = np.broadcast_arrays(a, t)
        theta = abs((a + PI) % TAU - PI)
        cut = np.interp(
            theta,
            [0, 0.14, 0.42, 0.66, 0.81, 0.98, 1.073, 1.165, 1.264, 1.47, 1.63, 1.78, 1.94, 2.25, 2.76, PI],
            [
                1.15, 1.078, 1.076, 1.139, 1.242, 1.264, 1.568, 1.718, 1.69, 1.564, 1.575, 1.91, 2.176, 2.254,
                2.393, 2.46
            ]
        )
        cut += 0.011 * np.sin(7 * a) + 0.010 * np.sin(17 * a) + 0.005 * np.sin(a * 37)
        cut -= 0.033 * np.exp(-((theta / 0.12) ** 2))
        cut -= 0.047 * ease(2.53, PI, theta)
        if self.index == 4:
            cut -= 0.068 * ease(0.14, 0.63, theta) * ease(1.17, 0.76, theta)
        if self.index in (4, 5, 6, 9, 10):
            cut -= (0.022 if self.index in (9, 10) else 0.086) * ease(1.68, 2.47, theta) + 0.021 * ease(
                2.77, PI, theta
            )
            cut -= 0.012 * np.exp(-(((theta - 1.168) / 0.098) ** 2))
        if self.index == 0:
            cut -= 0.231 * np.exp(-(((theta - 1.13) / 0.195) ** 2))
            cut += 0.043 * np.exp(-(((theta - 0.69) / 0.22) ** 2))
        elif self.index == 1:
            cut -= 0.118 * np.exp(-(((theta - 1.13) / 0.15) ** 2))
        else:
            cut += (0.013 if self.index in (4, 5, 6, 9, 10) else 0.036) * np.exp(-(((theta - 1.123) / 0.116) ** 2))
        cut += 0.019 * np.sin(a * 3.4 + 0.79 * self.index) * ease(0.93, 0.02, theta)
        cut = mix(cut, 1.103 + 1.269 * (theta / PI) ** 1.25, ease(0.064, 0.48, t))
        x = np.sin(cut) * np.sin(a)
        z = -np.sin(cut) * np.cos(a)
        start = np.stack([x, np.cos(cut), z], axis=-1)
        arc = np.arccos(np.clip(start @ self.target, -0.99999, 0.99999))
        direction = unit(start * np.sin((1 - t) * arc)[..., None] + self.target * np.sin(t * arc)[..., None])
        # The head narrows behind the ears. Seat the roots into that contour.
        back = ease(0.08, 0.92, direction[..., 2]) * ease(-0.12, -0.85, direction[..., 1])
        lift = 0.0026 + 0.0062 * np.maximum(0, np.sin(PI * t)) ** 0.75 - 0.010 * back
        lift += 0.0014 * np.sin(23 * a + 0.95 * np.sin(4 * t)) * (1 - t)
        lift += 0.003 * ease(-0.46, -0.90, direction[..., 2]) * (1 - t) ** 2
        lift += 0.004 * ease(0.18, 0.85, direction[..., 2])
        lift += off - 0.002 * tight
        near = ease(0.222, 0.004, t)
        d, i = self.shell.query(direction, k=9)
        blend = np.exp(-(d ** 2) / 0.013)
        distance = (self.radial[i] * blend).sum(-1) / np.maximum(blend.sum(-1), 1e-5)
        radius = mix(1.0, np.clip(distance, 0.81, 1.18), near)
        lift += near * (0.00123 + off - lift)
        return self.center + direction * (self.radius * radius[..., None] + lift[..., None]), direction

    def scalp(self, p, n, c, v):
        # Repeat the short growth atlas around the head to resolve stubble at
        # portrait distance. Split only the UV seam, keeping normals continuous.
        edges = np.linspace(0, p.shape[1] - 1, 5, dtype=int)
        patches = []
        for start, end in zip(edges[:-1], edges[1:]):
            strip = np.s_[:, start : end + 1]
            u = np.broadcast_to(np.linspace(0, 1, end - start + 1), v[strip].shape)
            points = p[strip]
            self.m.grid(points, 'Head', c[strip], flip=True, uv=uv(u, v[strip], 5))
            record = self.m.meshes['Hair'][-1][0]
            normals = record['NORMAL'].reshape(points.shape)
            normals[:] = unit(mix(normals, n[strip], 0.36))
            patches.append((normals, record['COLOR_0'].reshape(points.shape), n[strip]))
        for k, (normals, _, _) in enumerate(patches):
            before = patches[k - 1][0]
            before[:, -1] = normals[:, 0] = unit(normals[:, 0] + before[:, -1])
        return patches

    def edge(self):
        # A broken, feathered transition to skin. The cropped cuts expose
        # more scalp around the temple and ear than the overhanging waves.
        rng = self.pattern
        crop = self.index in (4, 5, 6, 9, 10)
        skin = tint(ROOT[self.index])
        # Most of the hairline sits below longer layers on these cuts.
        count = 105 if self.index == 8 else (143 if self.index in (2, 6, 7) else 186)
        for k in range(count):
            a = (k + rng.uniform(-0.36, 0.36)) * TAU / count - PI
            temple = ease(0.67, 1.19, abs(a)) * ease(1.9, 1.32, abs(a))
            t = np.linspace(0, 1, 10)
            phase = rng.uniform(0, TAU)
            lean = -np.sign(a) * (0.11 + 0.062 * temple)
            angle = a + lean * (1 - t) + 0.028 * np.sin(5 * t + phase)
            length = rng.uniform(0.064, 0.136)
            end = rng.uniform(-0.041, -0.010) * (0.77 + 0.17 * temple)
            if self.index in (0, 1, 6):
                end *= 0.23
                angle += np.sign(a) * 0.154 * (1 - t) * ease(1.36, 0.92, abs(a))
            p, n = self.path(angle, mix(length, end, t))
            p += n * (0.0011 * np.sin(PI * t) - 0.0012 * (1 - t) ** 3)[:, None]
            p[:, 1] -= 0.0017 * temple * t * t
            p[:, 0] += 0.0012 * np.sin(8 * t + phase) * t
            c = self.color * rng.uniform(0.71, 1.18)
            intensity = (0.33 if crop else 0.19) * temple
            if self.index in (0, 1, 6):
                intensity += 0.19
            color = mix(c, skin, ((intensity + 0.16) * (t ** 1.66))[:, None])
            w = rng.uniform(0.0029, 0.0066) * (0.96 - 0.52 * t)
            if self.index in (0, 1, 6):
                w *= 0.64
            self.veil(p, n, w, w * 0.13, color, chart=2 if k % 3 else 4, rows=2, soft=0.67)
            if abs(a) < 1.4 or k % 2:
                q = p + n * (0.0014 * np.sin(PI * t))[:, None]
                q[:, 0] += 0.0022 * np.sin(6 * t + phase)
                self.strand(q, n, rng.uniform(0.00031, 0.00062), color)
        for side in (-1, 1):
            for j in range(21 if self.index == 8 else 33):
                t = np.linspace(0, 1, 12)
                a = side * rng.uniform(0.53, 1.42)
                p, n = self.path(a - side * 0.24 * (1 - t) + 0.038 * np.sin(6 * t + j), mix(0.24, -0.036, t))
                p += n * (0.0066 * np.sin(PI * t) - 0.006 * (1 - t) ** 4)[:, None]
                p[:, 1] -= rng.uniform(0.001, 0.005) * t ** 1.6
                c = self.color * rng.uniform(0.82, 1.39)
                self.strand(p, n, rng.uniform(0.00035, 0.00078), mix(c, skin, (0.31 * t * t)[:, None]))

    def clip(self, shape, sides=(-1, 1)):
        # Close directional growth catches the light over the undercut.
        rng = self.pattern
        skin = tint(ROOT[self.index])
        for sign in sides:
            for k in range(342 if self.index == 10 else 393):
                angle = sign * (0.82 + rng.random() ** 1.21 * 2.34)
                v = 0.027 + 0.72 * rng.random() ** 1.04
                t = np.linspace(0, 1, 6)
                direction = sign * rng.uniform(-0.03, 0.14)
                theta = angle + direction * t + 0.013 * np.sin(t * 5 + k)
                p, n, _ = shape(theta, mix(v + 0.088, v, t))
                c = mix(self.color * rng.uniform(0.51, 0.86), skin, 0.13 if self.index in (4, 6) else 0.075)
                p += n * (0.0016 * np.sin(t * PI) + t * 0.0011 + 0.00012 * (1 - t) ** 4)[:, None]
                width = rng.uniform(0.0029, 0.0054)
                self.veil(p, n, width * 1.94, 0.00061, c, chart=4, rows=2, soft=0.86)
                if k % 2 == 0:
                    self.strand(p + n * 0.00091, n, 0.00041, mix(c, skin, 0.067))

    def fuzz(self, shape):
        # Pulled-out filaments from the crown catch a rim along the contour.
        rng = self.pattern
        long = self.index in (2, 3, 7, 8, 10)
        for j in range(82 if self.index == 8 else 164):
            t = np.linspace(0, 1, 12)
            a = TAU * rng.random() - PI
            v = rng.uniform(0.19, 1.0)
            sweep = np.sign(a) * rng.uniform(-0.21, 0.33) * t
            p, n, f = shape(a + sweep, mix(v, np.maximum(0.033, v - rng.uniform(0.10, 0.31)), t))
            phase = rng.uniform(0, TAU)
            amount = rng.uniform(0.0022, 0.0114) * (0.86 + 0.68 * f)
            if not long:
                amount *= 0.72
            u = t * np.sin(5 * t + phase)
            side = np.column_stack([np.cos(a + sweep), t * 0, np.sin(a + sweep)])
            p += n * (amount * (np.sin(PI * t) ** 0.63 + 0.44 * t * t) - 0.006 * (1 - t) ** 3)[:, None]
            p += side * (amount * (0.52 * u + 0.81 * np.sin(t * 4 + phase) * t))[:, None]
            p[:, 1] += amount * (0.68 + np.sin(7 * t + phase)) * t * t
            if self.index == 8:
                p[1:-1] = 0.52 * p[1:-1] + 0.24 * (p[:-2] + p[2:])
            c = self.color * rng.uniform(0.67, 1.77)
            self.strand(p, n, rng.uniform(0.00031, 0.00068), c)

    def crown(self):
        # Tension combs the underlayer towards the pins at the back. The
        # shorter front pieces are dressed out from a slightly uneven part.
        u, v = np.meshgrid(np.linspace(0, 1, 95), np.r_[0, 0.012, 0.025, np.linspace(0.048, 0.998, 23)])
        a = TAU * u
        p, n = self.path(a, v)
        p[0] -= 0.003 * n[0]
        seam = (
            np.exp(-(((np.sin(a - 0.026) - 0.019 * np.cos(v * 37)) / 0.052) ** 2))
            * ease(0.35, 0.11, v)
            * ease(0.81, 0.33, 1.0 - np.cos(a))
        )
        color = self.color * (0.74 + 0.31 * np.sin(PI * v) + 0.082 * np.cos(a * 17))[..., None]
        color = mix(color, tint(ROOT[0]), (0.19 * seam)[..., None])
        self.scalp(p, n, color, v)
        for k in range(54):
            t = np.linspace(0, 1, 19)
            start = (k + self.rng.uniform(-0.46, 0.46)) * TAU / 54
            w = self.rng.uniform(0.0041, 0.011)
            phase = self.rng.uniform(0, TAU)
            a = start + 0.06 * np.sin(t * 4 + phase) + 0.15 * np.sin(3 * t)
            p, n = self.path(a, 0.018 + t * 0.914, 0.0018 + 0.0014 * np.sin(7 * t + phase))
            p -= n * (0.0088 * (1 - t) ** 4)[:, None]
            c = self.color * self.rng.uniform(0.74, 1.28)
            self.veil(p, n, w * (0.83 + 0.42 * np.sin(PI * t)), 0.0024, c, chart=1, soft=0.57)
            if k % 2 == 0:
                q = p + n * (0.0034 * np.sin(PI * t))[:, None]
                self.strand(q, n, 0.00074, c * 1.36)
        rng = self.pattern
        for s in (-1, 1):
            for k in range(49):
                t = np.linspace(0, 1, 22)
                q = (k + rng.random()) / 49
                phase = rng.uniform(0, TAU)
                a = 0.011 + s * (0.011 + t * rng.uniform(1.47, 2.15)) + 0.019 * np.sin(7 * t + phase)
                v = 0.025 + q * 0.226 + 0.024 * np.sin(t * 6 + phase) + 0.036 * np.sin(PI * t) + 0.066 * t ** 2
                p, n = self.path(a, v, 0.0044 + 0.0021 * np.sin(7 * t + phase))
                p += n * ((0.0016 + 0.0028 * np.cos(7 * t + phase)) - 0.009 * (1 - t) ** 6 - 0.011 * t ** 6)[:, None]
                for _ in range(2):
                    p[1:-1] = 0.23 * (p[:-2] + p[2:]) + 0.54 * p[1:-1]
                color = self.color * rng.uniform(0.74, 1.19)
                w = rng.uniform(0.0036, 0.0071) * (0.35 + 0.82 * np.sin(PI * t) ** 0.54)
                self.veil(p, n, w, 0.0018, color, chart=1 if k % 3 else 2, soft=0.63)
                r = p + n * (rng.uniform(0.003, 0.008) * np.sin(PI * t))[:, None]
                self.strand(r, n, rng.uniform(0.00035, 0.00078), color * 1.11)

        for s in (-1, 1):
            for k in range(23):
                t = np.linspace(0, 1, 18)
                end = rng.uniform(0.11, 1.32)
                a = s * end * (0.17 + 0.87 * t) + 0.021 * np.sin(8 * t + k)
                v = 0.001 + 0.018 * np.sin(5 * t + k) + 0.074 * t
                p, n = self.path(a, v)
                p += n * (0.0064 * np.sin(PI * t) - 0.0018 * (1 - t) ** 2)[:, None]
                c = mix(tint(ROOT[0]), self.color, (0.51 + 0.43 * t)[:, None])
                self.veil(p, n, 0.0031, 0.00049, c, chart=4, rows=2)

    @staticmethod
    def bands(color, n):
        """Allow colour changes along a lock, such as silvered ends or dye."""
        c = tint(color)
        return np.repeat(c, n, axis=0) if c.ndim == 2 else c

    @staticmethod
    def frame(p, n):
        # Carry the same side of a card around a bend. Simply using the
        # cross product can give a 180-degree turn as a tip springs outward.
        along = unit(np.gradient(p, axis=0))
        n = np.broadcast_to(n, p.shape)
        u = np.cross(along, n)
        short = mag(u) < 0.1
        if np.any(short):
            axis = np.eye(3)[np.argmin(abs(along[short]), axis=1)]
            u[short] = np.cross(along[short], axis)
        u = unit(u)
        flip = np.sum(u[1:] * u[:-1], axis=1) < 0
        if flip.any():
            u[1:] *= np.cumprod(np.where(flip, -1, 1))[:, None]
        for _ in range(2):
            avg = u[:-2] + u[1:-1] * 2 + u[2:]
            u[1:-1] = perp(along[1:-1], avg)
        return u, np.cross(u, along)

    def thin(self, patch):
        # Adjacent rows already encode texture, normal and skinning. Remove
        # alternate rows only where every point stays within a fraction of a
        # pixel of the original arc in a full-size portrait.
        h, w, _ = patch.shape
        if h < 8:
            return
        error = mag(patch[1:-1] - 0.5 * (patch[:-2] + patch[2:])).max(axis=1)
        keep = np.ones(h, dtype=bool)
        # The dense overlapping waves can shed more of their interior rows.
        tolerance = 0.000546 if self.index == 8 else 0.00046
        keep[1:-1:2] = error[::2] > tolerance
        count = np.count_nonzero(keep)
        if count == h:
            return
        pieces = self.m.meshes['Hair']
        record, tri = pieces[-1]
        use = np.repeat(keep, w)
        pieces[-1] = ({k: a[use] for k, a in record.items()}, tri[: 2 * (count - 1) * (w - 1)])

    def veil(self, p, n, width, depth, color, weights='Head', chart=1, rows=3, soft=0.36):
        # Each curved sheet carries from 10 to 100 individually shaded hairs.
        # The outward-facing normal field follows the overall mass of the cut.
        side, axis = self.frame(p, n)
        t = np.linspace(0, 1, len(p))
        u, v = np.meshgrid(np.linspace(0, 1, rows), t)
        x = u * 2 - 1
        w = np.broadcast_to(width, (len(p),))
        h = np.broadcast_to(depth, (len(p),))
        patch = (
            p[:, None, :]
            + side[:, None, :] * (w[:, None] * x)[..., None]
            + axis[:, None, :] * (h[:, None] * (0.78 - x * x))[..., None]
        )
        seed = self.pattern
        y0 = seed.uniform(0.001, 0.059)
        y1 = seed.uniform(0.87, 0.996)
        u = 1 - u if seed.random() < 0.5 else u
        if chart == 0 and rows == 2 and self.index in (2, 7, 8, 9, 10):
            # Use the same translucent strip as individual flyaways.
            u = 0.014 + 0.053 * u
        tex = uv(u, mix(y0, y1, v), chart)
        self.m.grid(patch, weights, self.bands(color, rows), uv=tex)
        normals = self.m.meshes[self.m.layer][-1][0]['NORMAL'].reshape(patch.shape)
        radial = unit(p - self.center)
        outward = unit(mix(np.broadcast_to(n, p.shape), radial, 0.57))
        orientation = np.where(np.sum(normals * outward[:, None, :], axis=-1, keepdims=True) < 0.0, -1.0, 1.0)
        normals[:] = unit(mix(normals, outward[:, None, :] * orientation, soft))
        self.thin(patch)

    def card(self, p, n, width, color, weights='Head', band=1):
        w = np.broadcast_to(width, (len(p),))
        self.veil(p, n, 1.46 * w, 0.34 * w, color, weights, chart=1 if band == 1 else 4)

    def lock(self, p, width, depth, normal, color, weights='Head', facets=6, tex=0.43, soft=0.0):
        if self.index == 4:
            w = np.broadcast_to(width, (len(p),))
            self.veil(p, normal, w * 1.24, w * 0.32, color, chart=1)
            self.veil(p + normal * (0.44 * w)[:, None], normal, 0.96 * w, 0.007 * w,
                      color * self.pattern.uniform(0.96, 1.41), chart=2, rows=2)
            return
        if self.index in (0, 1) or mag(p[-1] - p[0]) < 1e-7:
            self.core(p, width, depth, normal, color, weights, facets, tex, soft)
            return
        rng = self.pattern
        t = np.linspace(0, 1, len(p))
        side, n = self.frame(p, normal)
        w = np.broadcast_to(width, (len(p),))
        h = np.broadcast_to(depth, (len(p),))
        # Split the outer edge into clumps in different planes. The top
        # layer follows a different wave and breaks into individual ends.
        ph = rng.uniform(0, TAU)
        twist = 0.2 * np.sin(6 * t + ph)
        self.veil(p - n * (h * 0.23)[:, None], n + side * twist[:, None], w * 1.45, h * 0.89, color, weights,
                  chart=1, rows=4, soft=0.40)
        k = 1 if rng.random() < 0.5 else -1
        skew = k * (0.68 + 0.42 * np.sin(t * 7 + ph))
        q = p + n * (h * (0.63 + 0.22 * np.sin(t * 9 + ph)))[:, None] + side * (w * skew * 0.51)[:, None]
        q += side * (0.0032 * np.sin(8 * t + ph) * t)[:, None]
        self.veil(q, unit(n + side * skew[:, None]), w * 1.02 + 0.00072, 0.32 * h, color * rng.uniform(0.79, 1.27),
                  weights, chart=2, rows=3, soft=0.49)
        if self.index in (6, 10) or (facets >= 5 and rng.random() < 0.65):
            q = p + n * (h * 0.26)[:, None] - side * (w * skew * 0.91)[:, None]
            q += n * (0.0034 * np.cos(7 * t + ph) * t)[:, None]
            self.veil(q, unit(n - side * skew[:, None] * 2.04), w + 0.00093, 0.17 * h,
                      color * rng.uniform(0.86, 1.26), weights, chart=4, rows=2, soft=0.64)

    def core(self, p, width, depth, normal, color, weights='Head', facets=6, tex=0.43, soft=0.0):
        d = unit(np.gradient(p, axis=0))
        loop = mag(p[-1] - p[0]) < 1e-7
        if loop:
            d[-1] = d[0] = unit(p[1] - p[-2])
        z = perp(d, V(normal))
        x = np.cross(d, z)
        u, v = np.meshgrid(np.linspace(0, 1, facets + 1), np.linspace(0, 1, len(p)))
        theta = u * TAU
        w = np.broadcast_to(width, (len(p),))
        h = np.broadcast_to(depth, (len(p),))
        patch = (
            p[:, None, :]
            + x[:, None, :] * (w[:, None] * np.sin(theta))[..., None]
            + z[:, None, :] * (h[:, None] * np.cos(theta))[..., None]
        )
        self.m.grid(patch, weights, self.bands(color, facets + 1), uv=uv(u * tex + 0.36, v), closed=True, wrap=loop)
        if soft:
            normals = self.m.meshes[self.m.layer][-1][0]['NORMAL'].reshape(patch.shape)
            normals[:] = unit(mix(normals, unit(p - self.center)[:, None, :], soft))

    def strand(self, p, n, width, color, weights='Head'):
        """Individual flyaways and the last few hairs of a tapered group."""
        rng = self.pattern
        t = np.linspace(0, 1, len(p))
        side, facing = self.frame(p, n)
        w = (0.38 * (1 - t) + 0.78 * np.sin(PI * t) ** 0.80) * width
        if width > 0.00051 and rng.random() < 0.61:
            self.veil(p, n, w * 5.3 + 0.00083, w * 0.21, color, weights, chart=3, rows=2, soft=0.57)
            return
        q = side * (w * 0.46 + 0.000091)[:, None]
        patch = np.stack([p - q, p + q], axis=1)
        start = rng.uniform(0.014, 0.052)
        u, v = np.meshgrid([start, start + 0.024], t)
        self.m.grid(patch, weights, self.bands(color, 2), uv=uv(u, v))
        normals = self.m.meshes[self.m.layer][-1][0]['NORMAL'].reshape(patch.shape)
        normals[:] = unit(mix(facing, unit(p - self.center), 0.56))[:, None, :]
        self.thin(patch)

    def tuft(self, controls, spread, width, layers, steps, loose=3):
        """An artist guide carries a soft core and loosely grouped ends."""
        rng = self.rng
        t = np.linspace(0, 1, steps)
        arch = np.sin(PI * t) ** 0.68
        for k in range(layers):
            length = rng.uniform(0.75, 1.068)
            p = self.center + curve(V(controls) * 0.001, t * length)
            n = unit(p - self.center)
            phase = rng.uniform(0, TAU)
            side, _ = self.frame(p, n)
            wave = phase + t * rng.uniform(5.1, 9.3)
            p += (
                0.001
                * spread
                * (rng.uniform(-0.95, 0.95) * X + rng.uniform(-1.0, 1.0) * Y + rng.uniform(-0.82, 0.82) * Z)
                * (0.64 + 0.48 * arch)[:, None]
            )
            p += 0.001 * spread * (side * (0.56 * np.sin(wave) * t)[:, None] + n * (0.41 * np.cos(wave))[:, None])
            p += n * (0.00098 * (k - layers * 0.5) - 0.004 * (1 - t) ** 4)[:, None]
            # Seat every root, including those outside the part.
            root = (p[0] - self.center) / self.radius
            excess = max(0.0, mag(root) - 1.015)
            p -= unit(root) * self.radius * excess * ease(0.35, 0, t[:, None])
            w = 0.001 * width * rng.uniform(0.62, 1.06) * (0.51 * (1 - t) + 0.81 * arch)
            w *= 1 - 0.78 * ease(0.38, 0.93, t)
            w += 0.000097
            color = self.color * rng.uniform(0.74, 1.38)
            if self.index == 10:
                color = color * (0.47 + 0.52 * arch + 0.16 * np.sin(8.2 * t + phase))[:, None]
                w *= 0.86
            self.lock(p, w, w * 0.71, n, color, facets=5, tex=0.09, soft=0.29)
            for j in range(loose):
                a = phase + TAU * j / loose
                q = p + side * (w * np.cos(a) + 0.0043 * np.sin(a + t * 7) * t)[:, None]
                q += n * (w * (0.71 + 0.42 * np.sin(a)) + 0.0065 * np.sin(0.5 * a + t * 4) * arch)[:, None]
                q += 0.013 * t[:, None] ** 3 * (X * np.sin(a) + Y * np.cos(1.31 * a) + Z * np.sin(1.7 * a))
                self.strand(q, n, rng.uniform(0.00036, 0.00089), color * rng.uniform(0.79, 1.53))

    def loose(self, p):
        # The pivot behind the head is far from the temples. Blend gently
        # into the first link only so the roots stay planted while running.
        t = ease(self.center[1] + 0.038, self.center[1] - 0.099, p[:, 1])
        amount = (0.34 if self.index == 6 else 0.23) * t
        return {'Head': 1 - amount, 'Tail0': amount}

    def coronet(self):
        """Violet. A continuous three-way plait pinned up over the crown."""
        self.target = unit(V([0.039, 0.28, 1.0]))
        self.crown()
        rng = self.rng
        # A skewed great circle across the crown dips below the occiput.
        # Weave in the local tangent frame, compensating for skull width.
        t = np.linspace(0, TAU, 241)
        n = unit(
            np.stack(
                [
                    np.sin(t),
                    0.80 * np.cos(t) + 0.185 + 0.077 * np.sin(t),
                    -0.64 * np.cos(t) + 0.135 - 0.043 * np.sin(t)
                ],
                axis=-1
            )
        )
        mid = self.center + n * (self.radius + (0.0119 + 0.0019 * np.sin(3 * t))[:, None])
        tangent = unit(np.gradient(mid, axis=0))
        tangent[0] = tangent[-1] = unit(mid[1] - mid[-2])
        side = unit(np.cross(tangent, n))
        normal = np.cross(side, tangent)
        size = 0.0127 + 0.0014 * np.cos(t + 0.42) + 0.00063 * np.sin(5 * t) + 0.00055 * np.sin(t * 14 + 0.28)
        for j in range(3):
            # The last few turns wrap over the temple, the ends silvered
            # gradually with several brown fibres still visible among them.
            silver = ease(-0.016, 0.71, np.sin(t + 0.022 + 0.13 * (j - 1)) + 0.124 * np.cos(t))
            silver *= 0.983 + 0.015 * np.sin(11 * t + j)
            light = tint(['cccbc9', 'd7d8dc', 'b7babc'][j])
            color = mix(self.color * [0.85, 1.16, 0.79][j], light, silver[:, None] ** 2)
            phase = 6 * t + TAU * j / 3 + 0.29 * np.sin(3 * t) + 0.056 * np.sin(t * 11 + j)
            p = mid + side * (size * np.sin(phase))[:, None] + normal * (0.57 * size * np.sin(2 * phase))[:, None]
            self.core(p, 0.77 * size, 0.74 * size, normal, color, facets=10, tex=0.50, soft=0.22)
            face, axis = self.frame(p, normal)
            for k in range(72):
                r = np.arange(k * 240 // 72, k * 240 // 72 + rng.integers(11, 20)) % 240
                v = np.linspace(0, 1, len(r))
                a = rng.uniform(-1.59, 1.59) + v * rng.uniform(-0.66, 0.66)
                d = axis[r] * np.cos(a[:, None]) + face[r] * np.sin(a[:, None])
                radius = 0.68 + 0.212 * np.sin(PI * v) + 0.057 * np.cos(7 * v + k)
                q = p[r] + d * (size[r] * radius)[:, None]
                c = color[r] * rng.uniform(0.74, 1.26)
                if k % 12 == 0:
                    c = mix(c, self.color, 0.67)
                self.veil(q, d, rng.uniform(0.0037, 0.0074), 0.00081, c, chart=2, rows=2)
                q += d * (rng.uniform(0.0011, 0.0054) * np.sin(PI * v))[:, None]
                self.strand(q, d, rng.uniform(0.00036, 0.00076), color[r] * rng.uniform(0.89, 1.27))
                if k % 3 == 0:
                    q += d * (rng.uniform(0.0036, 0.0117) * np.sin(PI * v))[:, None]
                    self.strand(q, d, 0.00039, color[r] * rng.uniform(0.88, 1.41))
        # Tuck the gathered ends just above the low rear pass of the
        # braid. The parted strands change direction here at the pins.
        knot = self.center + V([0.004, 0.009, 0.099])
        for k in range(13):
            t = np.linspace(0, 1, 18)
            a = t * TAU * 0.54 + k * TAU / 13
            r = 0.002 + 0.021 * t + 0.005 * np.cos(k * 5 + a * 2)
            p = knot + X * (r * np.cos(a))[:, None] + Y * (r * np.sin(a) * 0.78)[:, None]
            p += Z * (0.013 * np.sin(t * PI) + 0.009 * (1 - t) - 0.002 + 0.002 * np.cos(k * 0.8 + t * 7))[:, None]
            width = 0.004 + 0.005 * np.sin(PI * t)
            self.lock(p, width, width * 0.75, Z, self.color * rng.uniform(0.69, 1.1), facets=5, tex=0.17, soft=0.31)
        for s in (-1, 1):
            # A few fine loose strands follow the cheek, with shorter
            # flyaways lifting away from the nape in the slipstream.
            for k in range(11):
                q = k / 10
                root, _ = self.path(s * (0.81 + 0.22 * q), 0.057)
                tip = self.center + V(
                    [s * (0.077 + 0.004 * np.cos(k)), -rng.uniform(0.034, 0.078), -0.048 + 0.046 * q]
                )
                t = np.linspace(0, 1, 15)
                p = curve(
                    [
                        root,
                        root + V([0.003 * s, -0.009, -0.001]),
                        self.center + V([s * (0.064 + 0.017 * q), 0.003, -0.067 + 0.043 * q]),
                        self.center + V([s * (0.074 + 0.019 * q), -0.017, -0.058 + 0.044 * q]),
                        tip
                    ],
                    t
                )
                p[:, 0] += s * 0.0027 * np.sin(t * 8 + 1.33 * k)
                p[:, 2] += 0.0023 * np.cos(9 * t + 2 * k)
                width = rng.uniform(0.00145, 0.0034) * (1 - 0.87 * t ** 1.5)
                normal = unit(p - self.center)
                if k == 5:
                    self.lock(p, width * 0.49, width * 0.35, normal, self.color, self.loose, 4, 0.075)
                self.strand(p + 0.00055 * normal, normal, 0.00041, self.color * rng.uniform(0.74, 1.42), self.loose)
            for k in range(14):
                t = np.linspace(0, 1, 19)
                p, n = self.path(s * (0.71 + 0.029 * k + 0.05 * np.sin(PI * t)), mix(0.076, 0.04, t))
                p[:, 2] += rng.uniform(0.014, 0.081) * t ** 2
                p[:, 1] -= rng.uniform(0.055, 0.103) * t
                p[:, 0] += s * (0.014 * np.sin(PI * t) + 0.005 * np.sin(8 * t + k) + 0.024 * t * t)
                self.strand(p, n, 0.00037, self.color * rng.uniform(0.82, 1.25), self.loose)
            for k in range(12):
                a = s * rng.uniform(1.61, 2.85)
                t = np.linspace(0, 1, 13)
                p, n = self.path(a + rng.uniform(0.1, 0.36) * s * t, mix(0.29, 0.16, t))
                p += n * (0.004 + 0.014 * np.sin(PI * t))[:, None]
                p[:, 2] += t ** 2 * rng.uniform(0.022, 0.069)
                p[:, 1] -= t ** 2 * rng.uniform(0.008, 0.046)
                self.strand(p, n, 0.00048, self.color * rng.uniform(0.8, 1.7), self.loose)

        # A few longer strands work loose above each cheekbone. The ends
        # trail out into the wind from the point where the plait is pinned.
        for s in (-1, 1):
            for k in range(32):
                t = np.linspace(0, 1, 20)
                a = s * rng.uniform(0.68, 1.29)
                p, n = self.path(a, 0.18)
                start = (p - self.center) * 1000
                curve1 = [
                    [s * 69, 34, -68], [s * 78, 16, -53], [s * 73, -4, -51], [s * 82, -23, -42], [s * 79, -46, -22],
                    [s * 88, -71, -19]
                ]
                curve2 = [
                    [s * 67, 30, -66], [s * 79, 6, -50], [s * 89, -18, -18], [s * 103, -37, 11], [s * 125, -48, 47],
                    [s * 139, -32, 96]
                ]
                blend = rng.uniform(0, 1)
                guide = np.vstack([start, mix(V(curve1), V(curve2), blend)])
                q = self.center + curve(guide * 0.001, t * rng.uniform(0.78, 1.11))
                q[:, 0] += (rng.uniform(0.0021, 0.0093) * np.sin(7 * t + k) + s * 0.012) * t
                q[:, 1] += rng.uniform(0.0021, 0.016) * np.cos(13 * t + k) * t
                q[:, 2] += 0.006 * np.cos(12 * t + k) * t
                self.strand(q, unit(q - self.center), rng.uniform(0.00041, 0.00066),
                            self.color * rng.uniform(1.26, 2.52), self.loose)

        # Wisps worked free of the plait catch the sky on both sides.
        for s in (-1, 1):
            for k in range(25):
                t = np.linspace(0, 1, 20)
                a = s * (rng.uniform(0.22, 1.44) + 0.69 * t)
                v = 0.11 + 0.42 * np.sin(1.57 * (k + 0.3) / 25) - 0.067 * t
                p, n = self.path(a, v)
                side = np.stack((np.cos(a), 0 * a, np.sin(a)), axis=1)
                loft = rng.uniform(0.011, 0.029)
                p += n * (loft * np.sin(t * PI) ** 0.78 + 0.0034 * t - 0.0021 * (1 - t))[:, None]
                p += side * (0.011 * np.sin(6 * t + k) * t)[:, None]
                p[:, 1] += np.sin(t * 7 + 0.71 * k) * 0.0051 * t
                self.strand(p, n, 0.00047, mix(self.color, tint('d29b67'), 0.39))
            for k in range(16):
                a = s * (1.32 + 0.31 * rng.random())
                t = np.linspace(0, 1, 21)
                p, n = self.path(a + 0.17 * s * t, 0.17 - 0.11 * t)
                p[:, 0] += s * (0.024 * np.sin(PI * t) ** 0.72 + 0.023 * t)
                p[:, 1] += rng.uniform(0.004, 0.012) * np.cos(9 * t + k) - rng.uniform(0.052, 0.116) * t
                p[:, 2] += rng.uniform(0.048, 0.116) * t
                self.strand(p, n, 0.00043, tint('a97653'), self.loose)

        # A few pieces thread through the braid before blowing out past
        # the cheek. The outer loops are lighter where the plait is silver.
        for guide in [
            [
                [26, 61, -54], [58, 57, -70], [69, 40, -70], [65, 15, -73], [74, -16, -63], [79, -33, -53],
                [70, -56, -61]
            ],
            [
                [45, 58, -43], [64, 54, -58], [73, 28, -60], [77, 3, -52], [81, -29, -25], [99, -45, -13],
                [124, -57, 3]
            ],
            [
                [52, 51, -18], [79, 54, -30], [82, 26, -47], [74, 5, -57], [70, -13, -62], [68, -25, -57],
                [77, -50, -51]
            ],
            [[47, 10, 35], [75, 19, 45], [87, -3, 37], [98, -20, 41], [124, -23, 53], [158, -43, 66]],
            [[44, 11, 30], [70, 17, 47], [86, -11, 32], [101, -36, 23], [125, -42, 31], [151, -65, 41]],
            [[-43, 49, -24], [-65, 48, -55], [-77, 30, -42], [-73, 7, -50], [-69, -13, -61], [-76, -28, -52]]
        ]:
            self.tendril(guide, 0.76)
        for guide in [
            [[25, 65, -34], [38, 92, -67], [59, 89, -58], [77, 70, -49], [76, 63, -40], [76, 54, -35]],
            [[11, 56, -24], [40, 95, -59], [70, 78, -59], [70, 53, -60], [77, 47, -53], [77, 38, -41]],
            [[34, 36, -34], [64, 74, -67], [85, 60, -44], [86, 31, -30], [84, 24, -15], [81, 23, -10]]
        ]:
            self.tendril(guide, 0.52, color=tint('877970'))

    def cornrows(self):
        """Rhiannon. Distinct scalp rows continue into short free plaits."""
        rng = self.rng
        self.target = unit(V([0.0, 0.97, 0.34]))
        u, v = np.meshgrid(np.linspace(0, 1, 173), np.r_[0, 0.019, np.linspace(0.045, 1, 23)])
        p, n = self.path(TAU * u, v, tight=1.0)
        p[0] -= 0.004 * n[0]
        base = np.broadcast_to(self.color, p.shape)
        cap = self.scalp(p, n, base, v)
        root_guides = []

        def trailing(p):
            # The tips of each row are free to trail behind the turn.
            t = ease(1.665, 1.587, p[:, 1]) * ease(0.005, 0.069, p[:, 2])
            bend = ease(1.629, 1.534, p[:, 1])
            return {
                'Head': 1 - t,
                'Tail0': t * (1 - bend),
                'Tail1': t * bend * (1 - bend),
                'Tail2': t * bend * bend
            }

        # Start at the hairline. Fan the rows over the top and around the
        # ears, separating into two overlapping layers at the nape.
        # angle at roots, angle over ears, lateral/rear guide, exit, tip
        rows = [
            (0.128, 0.127, 0.125, 0.797, 0.123, 0.175, 0.009, 0.101),
            (0.386, 0.395, 0.358, 0.709, 0.328, 0.105, 0.028, 0.099),
            (0.643, 0.667, 0.554, 0.565, 0.550, 0.071, 0.047, 0.089),
            (0.867, 0.923, 0.700, 0.408, 0.718, -0.008, 0.064, 0.076),
            (1.038, 1.156, 0.808, 0.245, 0.819, -0.119, 0.080, 0.058),
            (1.305, 1.343, 0.851, 0.066, 0.886, -0.239, 0.091, 0.036),
            (1.594, 1.507, 0.826, -0.135, 0.777, -0.396, 0.073, 0.050),
            (1.863, 1.999, 0.663, -0.396, 0.540, -0.538, 0.050, 0.067),
            (2.257, 2.296, 0.475, -0.518, 0.241, -0.601, 0.018, 0.070)
        ]
        for s in (-1, 1):
            for j, (a, b, x, y, xx, yy, w, z) in enumerate(rows):
                root, n0 = self.path(s * a, 0.028)
                n1 = V([s * np.sin(b), np.cos(b), 0.0])
                n2 = V([s * x, y, np.sqrt(1 - x * x - y * y)])
                n3 = V([s * xx, yy, np.sqrt(1 - xx * xx - yy * yy)])
                # Smooth guides are evaluated on the ellipsoid rather than
                # interpolating directly through the temples or ears.
                guides = [n0, unit(n0 + n1), n1, n2, n3] if j < 6 else [n0, unit(n0 + n2), n2, n3]
                t = np.linspace(0, 1, 65)
                n = unit(curve(guides, t))
                p = self.center + n * (self.radius + 0.0072)
                p += (root - p[0]) * (1 - ease(0.0, 0.16, t))[:, None]
                p += n * (-0.0010 * np.sin(PI * t) - 0.010 * ease(-0.11, -0.60, n[:, 1]))[:, None]
                root_guides.append(n)
                # The braid falls clear of the collar, closing in on the neck
                # slightly before swinging out to the loose ends.
                tip = V(
                    [s * (w + rng.uniform(-0.004, 0.004)), rng.uniform(1.53, 1.566), z + rng.uniform(-0.008, 0.006)]
                )
                tip[1] += 0.017 * ease(0.062, 0.093, w) + 0.012
                v = np.linspace(0, 1, 32)
                q = mix(p[-1], tip, v[:, None])
                q += V([s * 0.0014, 0.0, 0.0047]) * np.sin(PI * v[:, None])
                q[:, 0] += 0.0021 * np.sin(v * 6 + j) * v
                q[:, 2] += 0.0022 * np.cos(v * 9 - j) * v
                line = np.vstack([p, q[1:]])
                normals = np.vstack([n, unit(mix(n[-1], unit(V([s * w, 0.0, z])), v[1:, None]))])
                distance = np.r_[0, np.cumsum(mag(np.diff(line, axis=0)))]
                count = int(distance[-1] / 0.00312) + 1
                l = np.linspace(0, distance[-1], count)
                pos = np.interp(l, distance, np.arange(len(line)))
                p = curve(line, pos / (len(line) - 1))
                normal = unit(curve(normals, pos / (len(line) - 1)))
                side = unit(np.cross(unit(np.gradient(p, axis=0)), normal))
                normal = unit(np.cross(side, unit(np.gradient(p, axis=0))))
                width = 0.00525 - 0.00052 * ease(0.44, 0.98, l / l[-1])
                width *= 0.36 + 0.64 * ease(0.0, 0.028, l)
                width *= 1 - 0.49 * ease(0.982, 1, l / l[-1])
                width *= rng.uniform(0.91, 1.085)
                # Short sections of growth meet from both sides, feeding
                # the tightly plaited strands rather than standing in rows.
                end = max(8, int(0.59 * count))
                for sign in (-1, 1):
                    amount = ease(0.001, 0.026, l[:end])
                    roots = p[:end] - normal[:end] * (0.0021 + 0.005 * (1 - amount))[:, None]
                    roots += side[:end] * (0.0031 * sign * amount)[:, None]
                    self.veil(roots, normal[:end], 0.0051 * amount + 0.00017, 0.0013, self.color * 0.96, trailing,
                              1, 3)
                angle = l * TAU / 0.0220 + rng.uniform(0, TAU)
                for sign in (-1, 1):
                    cross = side * (0.59 * width * sign * np.sin(angle))[:, None]
                    raised = normal * (0.35 * width * sign * np.cos(angle))[:, None]
                    color = self.color * rng.uniform(0.76, 1.24)
                    self.core(p + cross + raised, 0.77 * width, 0.79 * width, normal, color, trailing, 5, 0.35,
                              0.29)
                    q = p + cross + raised + normal * (0.74 * width)[:, None]
                    self.veil(q, normal, width * 1.02, 0.0008, color, trailing, 2, 2)
                if j in (0, 1, 2, 3, 4, 5, 7):
                    # Smaller under-plaits splay independently below each ear.
                    v = np.linspace(0, 1, 39)
                    anchor = p[int(count * 0.61)]
                    tip = p[-1] + V([s * (0.012 + 0.002 * j), 0.012 - 0.002 * j, 0.013 - 0.0018 * j])
                    path = mix(anchor, tip, v[:, None])
                    path += normal[-1] * (0.008 * np.sin(v * PI))[:, None]
                    path[:, 0] += s * 0.0033 * np.sin(v * 8 + j)
                    path[:, 2] += 0.0029 * np.sin(v * 9 - j)
                    n = unit(mix(normal[int(count * 0.61)], normal[-1], v[:, None]))
                    x, _ = self.frame(path, n)
                    phi = v * TAU * 4.6 + j
                    r = 0.00353 * (1 - 0.27 * v ** 3)
                    for h in (-1, 1):
                        q = path + x * (0.57 * r * h * np.cos(phi))[:, None]
                        q += n * (0.44 * r * h * np.sin(phi))[:, None]
                        self.core(q, r * 0.81, r * 0.81, n, color, trailing, 4, 0.14, 0.34)
                        self.strand(q + n * 0.0023, n, 0.00061, color * 1.28, trailing)
                # Fine, broken surface fibres and a small unbound tip.
                for k in range(18):
                    i = rng.integers(0, count - 10)
                    t = np.linspace(0, 1, 10)
                    patch = slice(i, i + 10)
                    d = normal[patch] * np.sin(2 * k) + side[patch] * np.cos(2 * k)
                    q = p[patch] + d * (width[patch] * (0.79 + 1.22 * np.sin(PI * t)))[:, None]
                    self.strand(q, d, 0.00066, color * 1.28, trailing)
                end = curve([p[-4], p[-2], p[-1] - Y * 0.006], np.linspace(0, 1, 5))
                self.card(end, normal[-1], 0.0033, color, trailing)
                for i in range(6):
                    v = np.linspace(0, 1, 7)
                    tip = curve(end, v) + rng.normal(size=3) * 0.0011 * np.sin(PI * v[:, None])
                    tip[:, 1] -= rng.uniform(0.001, 0.006) * v
                    self.strand(tip, normal[-1], 0.00064, color, trailing)

        # Scalp is lighter at the actual partings. The shading is attached
        # to the head, avoiding a strip of skin floating on top of the hair.
        tree = cKDTree(np.concatenate(root_guides))
        for _, color, normal in cap:
            d, _ = tree.query(normal)
            w = ease(0.060, 0.130, d) * ease(0.19, 0.126, d)
            color[:] = mix(self.color, tint('97634e'), (0.052 + 0.54 * w)[..., None])

    def undercut(self):
        """Imogen. A dark close shave and an asymmetric mass of dyed waves."""
        rng = self.rng
        self.target = unit(V([0.12, 0.89, 0.18]))
        u, v = np.meshgrid(np.linspace(0, 1, 112), np.r_[0, 0.013, 0.022, np.linspace(0.042, 1, 19)])
        a = TAU * u
        p, n = self.path(a, v, tight=1.08)
        p[0] -= 0.002 * n[0]
        intensity = 0.62 + 0.29 * ease(-0.12, -0.72, n[..., 0]) + 0.039 * np.cos(27 * a + 4 * v)
        fade = (0.098 + 0.40 * ease(-0.05, -0.66, n[..., 0])) * ease(0.68, 0.018, v)
        base = mix(self.color * intensity[..., None], tint(ROOT[self.index]), fade[..., None])
        self.scalp(p, n, base, v)

        # Guide cross-sections from the foremost forelock, over the ear,
        # to the nape. Wind perturbs the lengths below the cheek.
        guides = (
            V(
                [
                    [
                        [-34, 49, -74], [-20, 69, -85], [8, 78, -100], [41, 57, -106], [58, 20, -103],
                        [65, -18, -99], [80, -58, -86], [83, -85, -77]
                    ],
                    [
                        [-38, 78, -48], [-23, 100, -61], [19, 108, -72], [61, 80, -76], [83, 36, -71],
                        [87, -9, -67], [96, -60, -62], [89, -102, -49]
                    ],
                    [
                        [-45, 82, -4], [-26, 107, -17], [26, 119, -20], [74, 87, -27], [100, 40, -22],
                        [102, -8, -22], [106, -61, -18], [112, -106, -4]
                    ],
                    [
                        [-42, 70, 42], [-21, 94, 44], [25, 102, 43], [67, 71, 36], [89, 32, 39], [95, -13, 36],
                        [95, -60, 37], [92, -93, 42]
                    ],
                    [
                        [-33, 37, 73], [-19, 55, 89], [18, 60, 89], [50, 44, 80], [71, 15, 69], [80, -13, 67],
                        [83, -53, 65], [80, -82, 63]
                    ],
                    [
                        [-23, 13, 87], [-16, 21, 99], [13, 21, 104], [35, 14, 94], [42, -4, 92], [49, -29, 86],
                        [61, -57, 79], [64, -72, 78]
                    ]
                ]
            )
            * 0.001
        )
        for k in range(61):
            u = np.clip((k + rng.uniform(-0.55, 0.55)) / 60, 0, 1)
            t = np.linspace(0, 1, 29)
            length = rng.uniform(0.82, 1.075)
            p = self.center + curve(curve(guides, u), t * length)
            p += (unit(p - self.center) * 0.0041 + (Y * 0.003 - X * 0.003)) * ease(0.45, 0.15, t[:, None])
            d = unit(p - self.center)
            d[:, 1] *= 1 - ease(0.38, 0.67, t)
            d = unit(d)
            phase = rng.uniform(0, TAU)
            height = rng.uniform(-0.008, 0.009)
            p += d * ((height + 0.0032 * np.sin(10 * t + phase)) * ease(0.02, 0.36, t))[:, None]
            p[:, 0] += 0.0101 * np.sin(15 * t + phase) * t
            p[:, 2] += 0.011 * np.sin(11 * t + 1.7 * k) * t
            p[:, 1] += 0.0048 * np.cos(11 * t + 0.7 * k)
            width = rng.uniform(0.0057, 0.0114) * (0.61 + 0.46 * np.sin(PI * t ** 0.78)) * (1 - 0.965 * t ** 2.5)
            width += 0.00016
            ratio = ease(0.04 + rng.uniform(0, 0.088), rng.uniform(0.24, 0.51), t)
            rose = tint(['ec658d', 'f794ac', 'de4f72', 'f47a92', 'ff9ab1'][k % 5])
            color = mix(self.color, rose, ratio[:, None] ** 1.41) * rng.uniform(0.77, 1.23)
            self.lock(p, width, width * 0.65, d, color, self.loose, 5, 0.094)
            self.strand(p + width[:, None] * d * 0.72, d, 0.0011, color * 1.13, self.loose)
            if k % 3 != 0:
                loose = p + d * ((width + 0.002) * (0.60 + 0.41 * t) * ease(0.02, 0.38, t))[:, None]
                loose[:, 2] += 0.0065 * np.sin(13 * t + k) * t
                loose[:, 1] -= 0.011 * t * t
                self.strand(loose, d, 0.00085, color * 1.28, self.loose)
        # A shorter second layer behind the ends keeps the lower curtain
        # full while small, wind-lifted tips can move clear of the cheek.
        for k in range(33):
            u = 0.06 + 0.63 * k / 32
            t = np.linspace(0, 1, 20)
            p = self.center + curve(curve(guides, u), 0.32 + t * rng.uniform(0.62, 0.78))
            d = unit(p - self.center)
            d[:, 1] = 0
            d = unit(d)
            p[:, 0] += 0.0058 * np.sin(12 * t + k) + 0.013 * t * t
            p[:, 2] += 0.0063 * np.sin(t * 9 + 0.78 * k)
            p[:, 1] -= 0.013 * t ** 2
            p -= d * (0.008 * (1 - t))[:, None]
            c = mix(tint('b83d5c'), tint('fc809c'), (0.69 + 0.29 * t)[:, None]) * rng.uniform(0.76, 1.22)
            w = rng.uniform(0.0071, 0.0132) * (0.4 + 0.67 * np.sin(PI * t))
            self.veil(p, d, w, 0.4 * w, c, self.loose, chart=1, rows=3)
            self.veil(p + d * 0.003, d, w * 0.81, 0.26 * w, c * 1.09, self.loose, chart=2, rows=2)
            self.strand(p + d * 0.006, d, 0.00059, c * 1.51, self.loose)
        # A deep, irregular sweep crosses the shaved part above the temple.
        fringe = [
            [
                [-44, 56, -61], [-26, 71, -88], [7, 72, -106], [41, 59, -109], [63, 25, -98], [67, -9, -96],
                [79, -41, -84], [72, -77, -83]
            ],
            [
                [-28, 57, -73], [-13, 66, -94], [20, 56, -110], [30, 28, -111], [49, 10, -105], [60, -27, -97],
                [58, -47, -92], [68, -52, -89]
            ],
            [
                [-33, 59, -66], [-25, 85, -76], [11, 90, -89], [49, 79, -94], [77, 44, -77], [92, 8, -70],
                [88, -45, -76], [98, -92, -54]
            ],
            [
                [-26, 79, -45], [-6, 97, -69], [35, 100, -73], [72, 69, -56], [94, 23, -56], [100, -18, -51],
                [91, -62, -52], [92, -106, -42]
            ]
        ]
        for j, control in enumerate(fringe):
            for k in range(9):
                t = np.linspace(0, 1, 29)
                p = self.center + curve(V(control) * 0.001, t * rng.uniform(0.75, 1.06))
                p[:, 0] += 0.006 * np.sin(t * 15 + 0.64 * k) + 0.0013 * (k - 4)
                p[:, 1] += 0.0041 * np.sin(8 * t + k) + 0.0021 * (k - 4)
                p[:, 2] += 0.006 * np.cos(t * 11 + k) + 0.0013 * (k - 4)
                d = unit(p - self.center)
                d[:, 1] *= 1 - ease(0.3, 0.65, t)
                d = unit(d)
                shade = tint(['e76a8d', 'ff869f', 'fb92ad', 'df4e71'][k % 4])
                ratio = ease(0.043, rng.uniform(0.23, 0.42), t)
                color = mix(self.color, shade, ratio[:, None] ** 1.29) * rng.uniform(0.87, 1.17)
                w = (
                    rng.uniform(0.0032, 0.0077) * (0.21 + 0.91 * np.sin(PI * t) ** 0.9) * (1 - 0.93 * t ** 1.43)
                    + 0.00012
                )
                if j == 1:
                    w *= 0.82
                self.lock(p, w, w * 0.74, d, color, self.loose, 5, 0.084, soft=0.23)
                for s in (-1, 1):
                    q = p + d * (w * 0.64 + 0.0026 * t)[:, None]
                    q[:, 0] += s * 0.0043 * np.sin(9 * t + k) * t
                    q[:, 1] -= t ** 3 * rng.uniform(0.003, 0.014)
                    self.strand(q, d, 0.00061, color * (1.10 + 0.12 * s), self.loose)

        def shape(a, v):
            p, n = self.path(a, v, tight=1.08)
            return p, n, n[..., 1]

        self.clip(shape, (-1,))
        self.windswept()
        # A brighter dyed layer crosses the shaved line and splits at the
        # jaw. Lift the strands clear of the eye without hiding the part.
        for guide in [
            [
                [-39, 56, -55], [-16, 75, -96], [18, 69, -115], [29, 43, -115], [31, 17, -110], [46, -3, -103],
                [49, -29, -105]
            ],
            [
                [-38, 64, -31], [-24, 86, -87], [12, 68, -111], [28, 37, -109], [37, 13, -106], [54, -16, -107],
                [51, -37, -98]
            ],
            [
                [-41, 56, -53], [-20, 80, -87], [13, 80, -113], [43, 53, -116], [55, 13, -110], [65, -32, -103],
                [68, -90, -99]
            ],
            [
                [-41, 65, -28], [-11, 93, -86], [44, 83, -92], [64, 49, -99], [74, 17, -96], [91, -8, -94],
                [99, -44, -75], [112, -69, -71]
            ],
            [
                [-33, 64, -34], [-14, 91, -88], [21, 84, -104], [47, 63, -103], [53, 24, -107], [63, -8, -106],
                [72, -56, -98], [69, -90, -86]
            ],
            [
                [-31, 71, -26], [7, 105, -78], [57, 90, -80], [78, 57, -93], [85, 22, -84], [83, -21, -88],
                [91, -62, -81], [84, -96, -76]
            ],
            [
                [-36, 64, -25], [-8, 107, -70], [51, 100, -81], [91, 60, -66], [106, 7, -59], [105, -28, -53],
                [121, -67, -34]
            ],
            [
                [-43, 62, -14], [-7, 114, -55], [59, 100, -68], [90, 50, -74], [106, 2, -65], [118, -25, -54],
                [130, -33, -48]
            ],
            [
                [-36, 68, -31], [-1, 102, -76], [52, 85, -84], [81, 48, -95], [90, 1, -88], [87, -32, -84],
                [97, -68, -72], [99, -107, -52]
            ]
        ]:
            self.tendril(guide, 1.18, color=tint('f781a0'))
        for width, guide in [
            (
                10,
                [
                    [-32, 59, -41], [-15, 78, -92], [18, 66, -113], [47, 42, -111], [51, 1, -112], [78, -32, -98],
                    [68, -64, -93], [64, -97, -80]
                ]
            ),
            (
                12,
                [
                    [-43, 56, -39], [-23, 89, -71], [22, 91, -96], [68, 60, -99], [81, 3, -92], [78, -34, -86],
                    [104, -71, -68], [91, -101, -53]
                ]
            ),
            (
                13,
                [
                    [-29, 64, -29], [-4, 99, -78], [37, 91, -99], [74, 47, -104], [94, 10, -86], [97, -27, -85],
                    [85, -66, -79], [96, -100, -68]
                ]
            ),
            (
                11,
                [
                    [-31, 63, -25], [-5, 104, -67], [41, 103, -90], [80, 60, -91], [91, 23, -82], [113, -17, -65],
                    [106, -58, -65], [103, -98, -53]
                ]
            ),
            (
                12,
                [
                    [-43, 61, -16], [2, 109, -45], [53, 101, -79], [83, 55, -76], [110, 2, -72], [103, -25, -66],
                    [118, -62, -59], [120, -91, -50]
                ]
            ),
            (
                5,
                [
                    [-38, 47, -36], [-25, 79, -85], [15, 62, -105], [25, 34, -114], [35, 11, -112], [49, -13, -105],
                    [53, -40, -102]
                ]
            )
        ]:
            self.crest(guide, width, 1.16, tint('ee668a'))

        # Five graduated silver rings. Their planes turn with the ear
        # cartilage into a larger lobe hoop at the bottom.
        for x, y, z, r, tilt in [
            (-86, 1637, -24, 4, 0.26), (-86, 1626, -20, 4.1, 0.05), (-84, 1615, -23, 4.3, -0.27),
            (-81, 1605, -30, 4.6, -0.69), (-78, 1593, -37, 5.9, -1.19)
        ]:
            a = np.linspace(0, TAU, 18)
            axis = Z * np.cos(tilt) + Y * np.sin(tilt)
            p = V([x, y, z]) * 0.001 + 0.001 * r * (X * np.sin(a[:, None]) + axis * np.cos(a[:, None]))
            shine = 0.84 + 0.16 * np.cos(4 * a)
            self.lock(p, 0.00079 if r < 5 else 0.001, 0.00094, np.cross(X, axis), tint('e3eeff') * shine[:, None],
                      facets=6, tex=0.012)

    def crop(self):
        # Profiles differ in the lift of the crown, width of the temple,
        # curl radius, loose length, swept direction and growth at the nape.
        # Dimensions are millimetres except length (fraction of a meridian)
        # and sweep (radians). Positive X is the rider's right.
        rise, side, radius, length, sweep, nape = {
            2: (21, 19, 10, 0.51, 0.30, 10),  # Ridoc
            3: (16, 8, 6, 0.48, 0.56, 4),  # Sawyer
            4: (3, 0, 2, 0.18, -0.21, 0),  # Jack
            5: (10, 3, 6, 0.34, -0.31, 1),  # Dain
            7: (20, 22, 12, 0.35, 0.05, 14),  # Bodhi
            8: (20, 18, 9, 0.52, -0.26, 13),  # Xaden
            9: (12, 4, 6, 0.37, 0.39, 3),  # Garrick
            10: (13, 4, 6, 0.35, 0.22, 4),  # Liam
        }[self.index]
        rng = self.rng
        self.target = unit(V([sweep * 0.29, 1.0, 0.40]))
        coiled = self.index in (5, 7, 9)
        long = self.index in (2, 3, 8)

        def shape(a, t):
            p, n = self.path(a, t, tight=1.44)
            x, y, z = np.moveaxis(n, -1, 0)
            upper = ease(0.19, 0.84, y - 0.31 * z)
            d = mix(nape, side, ease(-0.22, 0.42, y - z * 0.58))
            bulk = mix(d, rise, upper)
            # Irregular low-frequency movement under the surface prevents
            # the silhouette from reducing to a sphere between strands.
            rumple = (
                0.069 * np.sin(11 * x + 8 * y + 3 * z)
                + 0.056 * np.cos(13 * z - 7 * x + 3 * y)
                + 0.043 * np.cos(21 * x + 22 * z + 2 * np.sin(11 * y))
            )
            bulk *= 1 + rumple
            h = 0.001 * bulk * ease(0.024, 0.26, t)
            h += 0.00062 * (np.sin(36 * x + 11 * y + 8 * z) + np.cos(19 * x + 32 * z + 4 * y)) * ease(0.03, 0.35, t)
            if not long:
                curl = 0.0027 if self.index == 7 else 0.00058
                h += (
                    curl
                    * (
                        np.cos(31 * x + 14 * y + 2 * np.sin(19 * z))
                        + np.sin(29 * y + 37 * z + 1.4 * np.sin(x * 26))
                    )
                    * ease(0.01, 0.17, t)
                )
            return p + n * h[..., None], n, upper

        cols, rows = (85, 16) if self.index in (2, 7, 8, 10) else (102, 20)
        u, v = np.meshgrid(np.linspace(0, 1, cols), np.r_[0, 0.017, np.linspace(0.042, 1, rows)])
        a = TAU * u
        p, n, upper = shape(a, v)
        p[0] -= 0.003 * n[0]
        color = self.color * (0.81 + 0.22 * v + 0.047 * np.cos(28 * a + v * 7))[..., None]
        if self.index in (4, 5, 9, 10):
            fade = (0.06 + (0.58 if self.index == 4 else 0.27) * (1 - upper)) * ease(0.49, 0, v)
            color = mix(color, tint(ROOT[self.index]), fade[..., None])
        self.scalp(p, n, color, v)

        count = 97 if self.index == 8 else (119 if long else (130 if self.index == 7 else 207))
        # The short foundation beneath Bodhi's distinct outer ringlets
        # only needs eight samples. Keep the outer locks at full resolution.
        t = np.linspace(0, 1, 12 if long else (8 if self.index == 7 else 10))
        arch = np.sin(PI * t) ** 0.76
        for k in range(count):
            a = TAU * ((k * 0.61803399 + 0.11) % 1) - PI
            v = (k + rng.uniform(0.11, 0.89)) / count
            v = 0.018 + 0.973 * (1 - (1 - v) ** 0.66)
            if side < 6:
                v = 0.10 + 0.89 * v
            center, n, upper = shape(a, v)
            f = (0.18 + 0.82 * max(upper, side / 16.0)) * ease(0.005, 0.15, v)
            if self.index != 7 and f < 0.40:
                continue
            if long:
                # Flow from the crown over each temple. Use a broad,
                # shallow crest that merges smoothly with the scalp.
                start = min(0.995, v + length * rng.uniform(0.38, 0.71))
                end = max(0.01, start - length * rng.uniform(0.82, 1.2))
                if self.index == 8:
                    t = np.linspace(0, 1, 25 if start > 0.695 else 12)
                    arch = np.sin(PI * t) ** 0.76
                theta = a + sweep * t + 0.092 * np.sin(6 * t + k)
                p, n, _ = shape(theta, mix(start, end, t))
                lift = (0.001 + 0.0016 * np.cos(7 * t + 0.32 * k)) * arch - 0.006 * (1 - arch)
                p += n * lift[:, None]
                if self.index == 8:
                    p[1:-1] = 0.58 * p[1:-1] + 0.21 * (p[:-2] + p[2:])
                width = 0.0095 * rng.uniform(0.76, 1.17)
            else:
                right = perp(n, V([np.cos(a), 0.0, np.sin(a)]))
                down = np.cross(n, right)
                phase = rng.uniform(0, TAU)
                if coiled:
                    r = radius * 0.001 * rng.uniform(0.69, 1.19) * f
                    angle = t * TAU * rng.uniform(0.53, 0.93) + phase
                    x = r * np.sin(angle) * (-1 if k % 3 == 1 else 1)
                    y = r * (np.cos(angle) + 1.69 * t - 0.77)
                    h = r * (0.50 * arch - 0.29) - 0.0047 * (1 - ease(0.38, 0.82, f))
                    width = 0.0068 * (0.51 + 0.49 * f)
                else:
                    r = 0.001 * radius * rng.uniform(0.61, 1.1)
                    x = r * np.sin(6 * t + phase) + 0.026 * (sweep + 0.33 * np.cos(phase)) * (t - 0.5)
                    y = (t - 0.5) * (0.020 + 0.018 * f)
                    h = (0.006 * arch - 0.004 + 0.0017 * np.cos(t * 6 + k)) * f
                    width = 0.0064 * (0.42 + 0.58 * f)
                p = (
                    center
                    + right * x[:, None]
                    + down * y[:, None]
                    + n * (h - 0.005 * (1 - t) ** 4 - 0.003 * (1 - f))[:, None]
                )
            w = width * rng.uniform(0.76, 1.12) * (0.28 * (1 - t) + 0.76 * arch) + 0.0002
            color = self.color * rng.uniform(0.83, 1.15)
            self.lock(p, w, w * 0.64, n, color, facets=4, tex=0.109, soft=0.42)
            if k % 4 == 0:
                q = p + n * (w * 0.74 + 0.0021 * arch)[:, None]
                self.card(q, n, 0.0034 * (1 - 0.71 * t), color * 1.18, band=2)
        if self.index == 10:
            self.golden_curls()
        elif self.index == 7:
            self.curls(shape)
        elif long:
            self.waves()
        else:
            self.forelocks(shape, radius)
        if long or self.index == 7:
            self.temples(shape)
        if self.index == 7:
            self.ringlets(shape)
        if self.index in (4, 5, 9):
            self.cropped_waves()
        if self.index in (4, 5, 9, 10):
            self.clip(shape)
        self.fuzz(shape)
        if long or self.index == 7:
            self.nape(shape)
        self.windswept()
        if self.index in (2, 7, 9, 10):
            self.loose_layers()

    def loose_layers(self):
        # Curves in the head frame. A lock passes over the rim of the ear
        # before it coils up, while its neighbour folds into the nape.
        if self.index == 2:
            # Ridoc's longer tousled waves conceal the top of the ear.
            sides = [
                (
                    13,
                    [
                        [51, 54, -31], [78, 65, -64], [100, 50, -50], [112, 29, -26], [113, 12, 7], [104, -1, 27],
                        [114, 10, 39]
                    ]
                ),
                (
                    10,
                    [
                        [61, 29, -27], [81, 37, -51], [96, 24, -45], [102, 2, -34], [95, -11, -9], [95, -8, 13],
                        [106, 8, 21]
                    ]
                ),
                (
                    13,
                    [
                        [62, 33, 13], [89, 37, 26], [103, 12, 44], [96, -23, 44], [85, -41, 56], [85, -48, 73],
                        [95, -36, 82]
                    ]
                ),
                (
                    9,
                    [
                        [53, 8, 28], [78, 0, 48], [83, -23, 48], [73, -44, 57], [74, -58, 62], [81, -62, 73],
                        [88, -53, 83]
                    ]
                )
            ]
            fringe = [
                [[-24, 63, -47], [9, 101, -76], [53, 99, -91], [77, 80, -79], [94, 70, -76], [114, 82, -48]],
                [
                    [-4, 70, -68], [-18, 96, -99], [-38, 87, -106], [-57, 55, -95], [-49, 29, -104],
                    [-34, 24, -111], [-28, 37, -110]
                ],
                [
                    [23, 52, -49], [43, 85, -104], [72, 61, -100], [69, 37, -111], [49, 28, -115], [48, 14, -114],
                    [65, 8, -104]
                ]
            ]
        elif self.index == 7:
            # Bodhi's outer curls are more open than the tight underlayer.
            sides = [
                (
                    12,
                    [
                        [37, 59, -28], [64, 92, -68], [92, 77, -57], [103, 59, -48], [97, 39, -67], [84, 54, -77],
                        [89, 68, -69]
                    ]
                ),
                (
                    10,
                    [
                        [53, 53, -32], [82, 78, -49], [102, 55, -26], [109, 25, -8], [102, 3, -16], [96, 5, -34],
                        [98, 17, -44]
                    ]
                ),
                (
                    11,
                    [
                        [61, 31, -13], [85, 41, -27], [94, 18, -23], [94, -3, -7], [101, -7, 13], [106, 7, 25],
                        [98, 15, 12]
                    ]
                ),
                (
                    13,
                    [
                        [61, 22, 18], [92, 31, 30], [108, 6, 38], [102, -19, 43], [90, -36, 33], [85, -24, 21],
                        [97, -12, 23]
                    ]
                ),
                (
                    11,
                    [
                        [51, 4, 29], [80, -8, 43], [87, -30, 49], [81, -49, 55], [73, -57, 68], [82, -53, 70],
                        [86, -35, 64]
                    ]
                )
            ]
            fringe = [
                [
                    [-10, 64, -52], [14, 101, -96], [35, 96, -111], [44, 76, -112], [41, 59, -121], [22, 62, -123],
                    [26, 77, -118]
                ],
                [
                    [-30, 56, -46], [-54, 82, -94], [-67, 55, -96], [-59, 38, -109], [-39, 37, -118],
                    [-43, 53, -115], [-56, 58, -105]
                ],
                [
                    [4, 79, -49], [-20, 108, -84], [-54, 110, -71], [-78, 82, -76], [-89, 65, -69], [-100, 73, -64],
                    [-99, 88, -46]
                ]
            ]
        elif self.index == 9:
            # Garrick's short curls lift at the root and turn back at the ear.
            sides = [
                (
                    8,
                    [
                        [41, 56, -51], [62, 75, -68], [82, 63, -59], [88, 45, -44], [83, 36, -53], [75, 47, -68],
                        [86, 57, -56]
                    ]
                ),
                (
                    10,
                    [
                        [52, 43, -28], [78, 56, -44], [92, 39, -44], [88, 19, -36], [81, 14, -23], [89, 19, -10],
                        [94, 33, -7]
                    ]
                ),
                (
                    9,
                    [
                        [62, 30, -3], [78, 39, -22], [91, 21, -22], [86, 11, 2], [87, 13, 17], [99, 21, 12],
                        [97, 37, 2]
                    ]
                ),
                (
                    8,
                    [
                        [59, 31, 14], [81, 43, 25], [90, 20, 40], [82, 2, 39], [82, -14, 43], [91, -8, 58],
                        [93, 9, 57]
                    ]
                )
            ]
            fringe = [
                [
                    [11, 63, -46], [25, 97, -82], [53, 79, -98], [61, 49, -99], [48, 38, -110], [34, 47, -112],
                    [43, 57, -108]
                ],
                [
                    [-28, 67, -40], [-2, 90, -92], [23, 81, -105], [25, 59, -107], [11, 47, -112], [0, 55, -111],
                    [8, 62, -111]
                ],
                [
                    [-7, 75, -48], [-42, 89, -81], [-61, 68, -94], [-72, 48, -80], [-87, 54, -65], [-82, 71, -61],
                    [-69, 76, -67]
                ],
                [
                    [13, 76, -31], [39, 104, -63], [62, 89, -71], [68, 76, -76], [80, 73, -66], [85, 86, -47],
                    [80, 93, -38]
                ],
                [
                    [-9, 72, -31], [1, 101, -75], [12, 108, -77], [22, 93, -89], [16, 79, -105], [-4, 77, -101],
                    [-9, 93, -93]
                ],
                [
                    [-14, 68, -44], [-39, 90, -78], [-41, 105, -69], [-22, 103, -70], [-15, 88, -96],
                    [-35, 69, -100], [-49, 75, -86]
                ]
            ]
        else:
            # A few wider, loosely separated blond waves on Liam.
            sides = [
                (10, [[41, 57, -42], [65, 76, -56], [76, 59, -61], [82, 34, -46], [88, 34, -26], [92, 49, -23]]),
                (8, [[56, 42, -19], [79, 48, -41], [83, 29, -39], [80, 12, -21], [83, 8, -3], [88, 18, 3]]),
                (8, [[62, 38, 9], [79, 45, 18], [82, 29, 34], [81, 12, 42], [79, 1, 49], [80, 9, 65]])
            ]
            fringe = [
                [
                    [9, 76, -46], [48, 95, -85], [59, 69, -99], [49, 46, -106], [30, 34, -113], [31, 14, -112],
                    [42, 8, -108]
                ],
                [
                    [-15, 80, -46], [-5, 108, -84], [14, 94, -100], [34, 74, -106], [50, 74, -104], [63, 89, -98],
                    [51, 105, -97]
                ],
                [[-21, 61, -55], [-49, 82, -81], [-56, 63, -98], [-45, 41, -108], [-29, 43, -110], [-27, 55, -103]]
            ]
        for side in (-1, 1):
            for k, (width, path) in enumerate(sides):
                guide = V(path, dtype=float) * [side, 1, 1]
                t = np.linspace(0, 1, len(guide))
                guide[:, 1] += side * 6 * np.sin(t * 5.0 + k)
                guide[:, 2] += side * 5 * np.sin(t * 4.0 + k) * t
                if self.index in (9, 10):
                    guide[:, 0] *= 0.968
                    self.spray(guide, 5, 0.37 * width, 4.2, color=self.color * (0.76 if self.index == 10 else 1.0))
                else:
                    self.crest(guide, width, 0.67)
                if k % 2 == 0:
                    self.tendril(guide, 1.12)
        for guide in fringe:
            self.tendril(guide, 1.18)
            if self.index == 9:
                self.spray(guide, 5, 3.8, 4.6)

    def spray(self, path, count=5, width=2.8, jitter=3.0, weights='Head', color=None):
        # A loose wisp, drawn with no solid centre. Each small bundle leaves
        # its neighbours at a different point after following the guide.
        rng = self.pattern
        if self.index in (5, 9):
            # The short cuts curl back onto the forehead above the brow,
            # with tighter coils at the centre of Dain's hairline.
            path = V(path, dtype=float).copy()
            path[:, 1] += (8.0 if self.index == 5 else 4.0) * ease(72.0, 28.0, path[:, 1])
            if self.index == 5:
                path[:, 0] = 0.77 * path[:, 0] + 0.23 * np.mean(path[:, 0])
        steps = 25 if self.index in (2, 3, 5, 7, 8, 9) else 21
        t = np.linspace(0, 1, steps)
        start = self.center + V(path[0]) * 0.001
        p = self.center + curve(V(path) * 0.001, t)
        radial = unit(p - self.center)
        side, axis = self.frame(p, radial)
        if color is None:
            color = self.color
        for k in range(count):
            phase = k * TAU / count + rng.uniform(-0.49, 0.49)
            wind = rng.uniform(-0.51, 0.51) + (t * 2.0 - 1.0) * rng.uniform(-1.2, 1.2)
            along = t * rng.uniform(0.79, 1.053)
            q = self.center + curve(V(path) * 0.001, along)
            q += side * (0.001 * jitter * (np.cos(phase) + 0.68 * np.sin(7 * t + phase) + wind))[:, None]
            q += axis * (0.001 * jitter * (np.sin(phase) + 0.61 * np.cos(8 * t + phase) - 0.52 * wind))[:, None]
            q += (start - q[0]) * ease(0.24, 0, t[:, None])
            q += Y * (0.009 * np.sin(4.0 * t + 2.12 * k) * t ** 2)[:, None]
            w = (
                0.001
                * width
                * rng.uniform(0.78, 1.35)
                * (0.36 + 0.81 * np.sin(PI * t) ** 0.62)
                * (1 - 0.76 * t * t)
            )
            c = color * rng.uniform(0.79, 1.61)
            self.veil(q, radial, w * 1.63, w * 0.21, c, weights, 2 if k < 2 else 4, rows=2)
            q += side * (w * np.sin(7 * t + phase) + 0.0031 * np.cos(6 * t + phase) * t)[:, None]
            self.strand(q, radial, rng.uniform(0.00033, 0.00050), c, weights)

    def nape(self, shape):
        # Weave short curls directly into the nape. The outermost row
        # starts behind the ear, leaving the auricle and the collar clear.
        rng = self.pattern
        full = self.index in (2, 7)
        count = 24 if full else (19 if self.index == 8 else 28)
        for s in (-1, 1):
            for k in range(count):
                a = s * (1.835 + (k + rng.uniform(0, 1)) * 1.316 / count)
                t = np.linspace(0, 1, 17)
                b = rng.uniform(0.255, 0.40) if full else rng.uniform(0.145, 0.3)
                level = 0.176 + 0.037 * np.sin(k * 2.11 + s * 0.54) if full else 0.104
                shoulder, _, _ = shape(a, level)
                root, _, _ = shape(a, b)
                end, _, _ = shape(a, 0.091 if full else 0.046)
                n = np.array([np.sin(a), 0.0, -np.cos(a)])
                side = np.array([s * np.cos(a), 0.0, s * np.sin(a)])
                reach = 0.58 if self.index == 3 else 1.0
                if self.index == 7:
                    reach = 1.01
                drop = reach * rng.uniform(0.018, 0.031)
                offset = reach * rng.uniform(0.003, 0.011)
                start = shoulder + n * offset * 0.23
                finish = end + n * offset - Y * drop
                p = curve(
                    [
                        root - n * 0.009,
                        start,
                        end + n * offset * 0.89,
                        mix(end, finish, 0.57) + n * offset * 0.74,
                        finish
                    ],
                    t
                )
                if full:
                    # Keep a continuous sweep from the occiput into the
                    # nape, then splay the irregularly spaced tips.
                    phase = k * 1.74 + 0.4 * s
                    p += n * ((0.008 + 0.005 * np.sin(phase)) * np.sin(t * (2.22 + 0.31 * np.cos(k))))[:, None]
                    p += side * ((0.011 + 0.004 * np.sin(k)) * np.sin(5 * t + phase) * np.sin(PI * t))[:, None]
                    p += Y * ((-0.003 + 0.007 * np.cos(k * 3.7)) * t ** 3)[:, None]
                p[:, 1] = np.clip(p[:, 1], 1.534, None)
                angle = t * TAU * rng.uniform(0.63, 1.02) + rng.uniform(0, TAU)
                p += side * (offset * np.cos(angle) * t)[:, None]
                p += n * (0.54 * offset * np.sin(angle) * t)[:, None]
                if self.index == 7:
                    p += side * (0.0065 * np.sin(8 * t + k) * t)[:, None]
                    p += Y * (0.011 * np.cos(8 * t + k) * t * t)[:, None]
                w = (0.0062 + 0.0046 * np.sin(PI * t)) * (1 - 0.77 * t * t)
                c = self.color * rng.uniform(0.81, 1.42)
                if full:
                    p[1:-1] = 0.58 * p[1:-1] + 0.21 * (p[:-2] + p[2:])
                    w *= 0.61 + 0.27 * np.sin(PI * t)
                self.veil(p, n, w * 1.42, 0.53 * w, c, chart=1, rows=3)
                q = p + n * (w * 0.62 + 0.0011 * t)[:, None]
                self.veil(q, n, w, 0.26 * w, c * 1.22, chart=2, rows=2)
                self.strand(q + side * 0.0033, n, 0.00051, c)

    @staticmethod
    def tip_weights(p, bend):
        # The nape hinge already inherits head motion and wind. Map the
        # whole width of each lock to its guide, keeping the root fixed.
        amount = bend * ease(0.13, 1.0, np.linspace(0, 1, len(p)))

        def weights(v):
            tail = np.repeat(amount, len(v) // len(p))
            return {'Head': 1 - tail, 'Tail0': tail}

        return weights

    def crest(self, controls, width, drift=1.0, color=None):
        """Layer a thin solid keel, two separated ribbons and loose ends.

        A centre line remains legible at play distance. The split outer
        layers lift away from it and curl independently past the contour.
        Follow the same skin weights around the whole cross section.
        """
        rng = self.pattern
        detail = 3
        if self.index == 8:
            peak = max(point[1] for point in controls)
            detail = 6 if peak > 80 else 4 if peak >= 73 else 3
        t = np.linspace(0, 1, detail * len(controls) + 2)
        arch = np.sin(PI * t) ** 0.57
        p = self.center + curve(V(controls) * 0.001, t)
        s, n = self.frame(p, unit(p - self.center))
        weights = self.tip_weights(p, 0.12 + 0.08 * drift)
        phase = rng.uniform(0.0, TAU)
        width *= 0.001
        slender = width < 0.006
        w = width * (0.29 * (1 - t) + 0.78 * arch) * (0.86 + 0.14 * np.sin(11 * t + phase))
        w *= 0.57 if slender else 0.93
        if color is not None:
            # The long dyed lengths retain their body down to the jaw.
            w *= 1.0 - 0.81 * ease(0.75, 1.0, t)
        else:
            w *= 1.0 - (0.61 if slender else 0.83) * ease(0.47, 1.0, t)
        c = self.color if color is None else mix(self.color, color, ease(0.04, 0.35, t[:, None]))
        c = c * rng.uniform(0.78, 1.22)
        # Keep the reflective edge on the outer ribbons. The narrow core
        # fills the gaps through which the sky would otherwise show.
        core = 1 if self.index == 8 and slender else 0
        self.veil(p - n * (0.13 * w)[:, None], n, (0.45 if slender else 0.24) * w, 0.36 * w, c * 0.68, weights,
                  core, 3, 0.51)
        for k in (-1, 1):
            f = t * (8.6 + 2.1 * k) + phase
            offset = w * (0.39 + 0.24 * np.cos(f)) + 0.005 * drift * np.sin(f) * t
            lift = w * (0.51 + 0.46 * np.sin(f)) + 0.0037 * drift * np.cos(f) * t
            q = p + k * s * offset[:, None] + n * lift[:, None]
            spread = 0.72 * w + 0.00082 * (1.0 - t * t)
            self.veil(q, unit(n + k * s * 0.47), spread, 0.45 * w, c, weights, 2 if slender else 1,
                      2 if slender or k < 0 else 3, 0.48)
            q += n * (w * 0.35 + 0.0034 * drift * arch * np.cos(f + 1.3))[:, None]
            q += s * (k * w * 0.4 + 0.0046 * drift * (t + 0.25) * np.sin(f * 0.81 + 0.37))[:, None]
            self.veil(q, n, 0.86 * spread + 0.00062, w * 0.16, c * 1.18, weights, 4, 2, 0.62)
            q += s * (k * w * 0.42 + 0.0052 * drift * t * np.sin(0.55 * f + 1.6))[:, None]
            self.strand(q, n, 0.00048, c * 1.28, weights)
            if k < 0:
                continue
            q = p - s * (0.24 * w + 0.0095 * drift * t * np.cos(0.62 * f))[:, None]
            q += n * (w + 0.010 * drift * arch * np.sin(0.73 * f))[:, None]
            self.strand(q, n, 0.00048, c * 1.16, weights)

    def tendril(self, guide, width, count=2, color=None):
        """A few separated filaments that break away from a common root."""
        rng = self.pattern
        if color is None:
            color = self.color
        t = np.linspace(0.0, 1.0, (4 if self.index in (0, 6, 8, 10) else 3) * len(guide) + 2)
        p = self.center + curve(V(guide) * 0.001, t)
        s, n = self.frame(p, unit(p - self.center))
        for k in range(count):
            a = k * TAU / count + rng.uniform(-0.61, 0.61)
            # Follow the lock at the root, then unwind in different planes.
            wave = a + t * rng.uniform(4.0, 7.0)
            scatter = (0.0025 + 0.005 * t) * ease(0.0, 0.54, t)
            q = p + s * (scatter * (np.cos(a) + 0.62 * np.sin(wave)))[:, None]
            q += n * (scatter * (np.sin(a) + 0.93 * np.cos(wave)))[:, None]
            q += (p[-1] - p[-2]) * (rng.uniform(-2.1, 1.2) * t ** 2)[:, None]
            w = 0.001 * width * rng.uniform(0.41, 0.73) * (0.37 * (1 - t) + 0.93 * np.sin(PI * t) ** 0.54)
            if self.index == 8:
                w *= 0.68 - 0.24 * t
            w *= 1.0 - 0.71 * ease(0.44, 1.0, t)
            c = mix(self.color, color, ease(0.07, 0.38, t[:, None])) * rng.uniform(0.75, 1.22)
            weights = self.tip_weights(q, 0.24)
            self.veil(q, n, w, 0.1 * w, c, weights, 0, 2, 0.48)
            self.strand(q + s * (w + 0.0016 * t)[:, None], n, 0.00046, c * 1.26, weights)

    def storm(self):
        # Xaden. The left of the portrait falls over the brow. The other
        # side fans back into a rounded, layered sweep above the ear.
        for width, guide in [
            (15, [[-3, 64, -65], [-32, 89, -91], [-61, 81, -83], [-75, 68, -61], [-92, 69, -42], [-102, 84, -46]]),
            (13, [[-23, 54, -68], [-44, 64, -90], [-63, 50, -86], [-79, 44, -63], [-91, 47, -42], [-104, 61, -37]]),
            (14, [[-26, 50, -63], [-50, 56, -73], [-67, 42, -68], [-82, 30, -52], [-98, 33, -19], [-104, 47, -12]]),
            (11, [[-45, 36, -52], [-57, 44, -80], [-68, 29, -64], [-78, 15, -51], [-91, 14, -34], [-96, 22, -23]]),
            (5, [[-48, 46, -47], [-63, 47, -66], [-70, 27, -62], [-72, 0, -49], [-75, -24, -45]]),
            (6, [[-49, 42, -43], [-66, 39, -58], [-75, 16, -52], [-73, -1, -46], [-73, -24, -41], [-70, -41, -38]]),
            (5, [[-47, 35, -46], [-59, 30, -69], [-63, 15, -64], [-68, 5, -58], [-74, -5, -45], [-76, -23, -43]]),
            (11, [[-41, 44, -41], [-64, 39, -67], [-77, 17, -58], [-85, 3, -40], [-92, 0, -17], [-98, 12, 9]]),
            (13, [[-52, 41, -19], [-70, 43, -48], [-89, 28, -41], [-92, 14, -30], [-107, 10, -10], [-117, 26, 7]]),
            (14, [[-41, 67, -41], [-55, 76, -71], [-77, 55, -77], [-96, 51, -44], [-97, 64, -23], [-88, 70, -19]]),
            (11, [[-8, 44, -76], [-29, 57, -97], [-58, 60, -91], [-73, 78, -68], [-96, 69, -56], [-113, 72, -65]]),
            (4, [[-10, 56, -74], [-22, 67, -98], [-40, 63, -109], [-57, 53, -96], [-61, 47, -82], [-64, 40, -76]]),
            (2, [[-24, 68, -65], [-43, 66, -101], [-60, 61, -91], [-63, 43, -83], [-65, 24, -78], [-71, 15, -63]]),
            (
                14,
                [
                    [24, 44, -65], [45, 77, -91], [64, 72, -98], [76, 52, -91], [91, 39, -79], [116, 43, -71],
                    [132, 59, -73]
                ]
            ),
            (12, [[38, 50, -42], [57, 71, -73], [78, 62, -78], [90, 42, -72], [110, 34, -59], [125, 46, -63]]),
            (14, [[45, 63, -21], [62, 80, -59], [83, 70, -62], [94, 59, -55], [109, 71, -39], [102, 83, -28]]),
            (10, [[19, 56, -76], [39, 67, -106], [58, 53, -104], [65, 35, -101], [76, 25, -91], [87, 34, -67]]),
            (10, [[42, 44, -52], [58, 49, -79], [79, 39, -73], [88, 23, -63], [112, 13, -54], [126, 25, -36]]),
            (13, [[36, 65, -52], [57, 89, -87], [72, 84, -90], [95, 72, -81], [111, 77, -68], [109, 86, -56]]),
            (8, [[15, 89, -25], [44, 111, -47], [74, 99, -47], [94, 76, -52], [113, 75, -42], [125, 85, -36]]),
            (14, [[30, 67, -30], [18, 108, -59], [-7, 110, -84], [-29, 91, -92], [-40, 94, -83], [-58, 107, -62]]),
            (12, [[26, 63, -50], [21, 92, -86], [1, 85, -104], [-19, 74, -110], [-37, 83, -102], [-51, 97, -77]]),
            (9, [[-4, 66, -61], [24, 99, -81], [42, 89, -93], [60, 89, -89], [71, 102, -67], [88, 96, -57]]),
            (11, [[-30, 59, -38], [-49, 86, -67], [-56, 92, -76], [-68, 96, -69], [-80, 86, -59], [-91, 90, -46]]),
            (5, [[15, 63, -68], [-8, 72, -102], [-23, 68, -109], [-42, 80, -102], [-51, 91, -93], [-62, 90, -89]]),
            (6, [[19, 72, -57], [31, 97, -97], [51, 88, -107], [74, 84, -95], [88, 86, -75], [107, 93, -83]])
        ]:
            self.crest(guide, width)

        # The longest damp pieces turn back into a narrow point. Make the
        # ones over the eyes irregular and keep clear of the scar.
        for width, guide in [
            (
                5.2,
                [
                    [-10, 67, -69], [-26, 70, -99], [-36, 54, -106], [-38, 30, -108], [-32, 14, -108],
                    [-16, 3, -105], [-6, -3, -106]
                ]
            ),
            (
                2.6,
                [
                    [-9, 64, -72], [-25, 60, -103], [-32, 57, -110], [-37, 37, -110], [-36, 21, -108],
                    [-30, 9, -107], [-19, -1, -104]
                ]
            ),
            (
                1.7,
                [
                    [-17, 67, -61], [-18, 68, -96], [-31, 49, -109], [-38, 36, -108], [-32, 24, -111],
                    [-15, 17, -109], [7, 14, -108]
                ]
            ),
            (
                2.4,
                [
                    [-5, 67, -62], [-9, 67, -104], [-22, 52, -109], [-22, 39, -108], [-9, 27, -109], [3, 24, -108],
                    [7, 33, -109]
                ]
            ),
            (
                1.7,
                [
                    [3, 57, -65], [1, 67, -104], [-7, 59, -113], [-6, 39, -114], [-1, 21, -113], [7, 7, -111],
                    [5, -5, -108]
                ]
            ),
            (2.1, [[10, 58, -65], [11, 64, -112], [8, 54, -114], [5, 36, -111], [7, 15, -109], [2, 1, -107]]),
            (
                4.2,
                [
                    [14, 65, -57], [26, 78, -99], [30, 58, -118], [19, 39, -115], [18, 25, -110], [29, 14, -106],
                    [28, 5, -103]
                ]
            ),
            (
                2.7,
                [
                    [9, 58, -71], [23, 76, -107], [37, 69, -117], [37, 53, -116], [29, 34, -115], [33, 14, -109],
                    [39, 5, -107]
                ]
            ),
            (
                4.1,
                [
                    [18, 47, -67], [40, 66, -99], [58, 52, -108], [61, 22, -105], [56, 1, -98], [59, -14, -92],
                    [65, -28, -83]
                ]
            ),
            (
                3.1,
                [
                    [27, 57, -64], [55, 57, -97], [61, 35, -111], [55, 21, -111], [54, 9, -112], [61, -5, -107],
                    [66, -21, -99]
                ]
            ),
            (
                5.1,
                [
                    [31, 54, -59], [62, 64, -82], [76, 47, -96], [72, 27, -95], [79, 14, -88], [90, 16, -75],
                    [100, 25, -65]
                ]
            ),
            (
                3.6,
                [
                    [41, 52, -61], [64, 59, -87], [77, 47, -91], [84, 26, -86], [79, 11, -86], [66, -11, -82],
                    [72, -27, -75]
                ]
            )
        ]:
            self.crest(guide, width, 0.65)

        # Fine outer curls split where the wind lifts them off the temple.
        for width, guide in [
            (1.1, [[21, 60, -66], [39, 86, -105], [67, 75, -109], [81, 54, -96], [102, 50, -85], [117, 63, -73]]),
            (1.2, [[34, 57, -55], [68, 71, -81], [88, 53, -86], [98, 38, -76], [111, 31, -75], [122, 39, -79]]),
            (1.0, [[37, 63, -52], [73, 69, -68], [90, 36, -77], [95, 23, -75], [105, 20, -68], [115, 24, -60]]),
            (1.1, [[40, 62, -54], [71, 59, -96], [75, 33, -99], [82, 20, -88], [99, 19, -79], [116, 28, -75]]),
            (1.2, [[45, 50, -48], [84, 70, -65], [97, 70, -54], [107, 78, -48], [119, 72, -61], [113, 59, -71]]),
            (0.9, [[30, 54, -62], [63, 64, -92], [72, 34, -88], [75, 10, -84], [72, -12, -76], [83, -28, -68]]),
            (
                1.2,
                [
                    [11, 60, -60], [42, 77, -105], [54, 47, -112], [53, 20, -105], [58, -4, -98], [68, -17, -93],
                    [76, -35, -72]
                ]
            ),
            (1.0, [[15, 58, -62], [32, 73, -108], [45, 54, -119], [40, 32, -117], [32, 14, -111], [40, -2, -106]]),
            (1.1, [[1, 52, -71], [1, 60, -111], [-5, 38, -114], [6, 23, -111], [16, 7, -109], [14, -6, -107]]),
            (
                1.1,
                [[-15, 55, -70], [-26, 56, -111], [-35, 42, -114], [-36, 25, -109], [-20, 15, -112], [9, 18, -111]]
            ),
            (
                0.9,
                [
                    [-11, 55, -73], [-20, 62, -108], [-38, 44, -109], [-35, 33, -114], [-27, 14, -109],
                    [-19, 2, -107]
                ]
            ),
            (
                1.1,
                [[-9, 67, -69], [-34, 63, -101], [-44, 74, -104], [-54, 93, -97], [-69, 95, -87], [-81, 74, -67]]
            ),
            (1.1, [[-22, 72, -46], [-44, 91, -83], [-70, 99, -75], [-81, 83, -74], [-86, 55, -65], [-97, 39, -48]]),
            (
                1.2,
                [[-14, 55, -70], [-32, 62, -104], [-66, 71, -95], [-86, 59, -61], [-102, 52, -31], [-111, 61, -38]]
            ),
            (1.0, [[-46, 55, -28], [-80, 55, -38], [-95, 39, -24], [-104, 20, -19], [-100, 7, -6], [-98, 4, 13]]),
            (
                1.2,
                [[-28, 63, -44], [-67, 61, -78], [-86, 34, -70], [-97, 21, -42], [-110, 27, -30], [-106, 44, -23]]
            ),
            (1.0, [[-51, 48, -21], [-81, 53, -41], [-96, 52, -62], [-98, 62, -65], [-89, 80, -59], [-76, 75, -54]]),
            (1.1, [[18, 80, -37], [22, 101, -84], [38, 98, -95], [56, 83, -109], [73, 84, -104], [88, 98, -97]]),
            (1.3, [[16, 75, -39], [4, 95, -88], [-8, 86, -112], [-24, 78, -119], [-40, 86, -109], [-51, 98, -97]]),
            (1.1, [[28, 73, -41], [47, 88, -95], [54, 82, -115], [77, 77, -111], [99, 81, -97], [103, 91, -82]])
        ]:
            self.tendril(guide, width)

        # Give the reverse view a continuous, broken line from crown to nape.
        for side in (-1, 1):
            for width, guide in [
                (15, [[39, 59, 1], [70, 74, -17], [87, 55, -20], [96, 46, 2], [99, 60, 24], [92, 68, 20]]),
                (13, [[59, 41, -16], [74, 52, -25], [93, 43, -22], [96, 23, -9], [101, 15, 18], [95, 31, 38]]),
                (12, [[59, 45, -18], [77, 39, -29], [87, 21, -13], [93, 9, 7], [103, 7, 22], [109, 15, 27]]),
                (
                    11,
                    [
                        [64, 31, 7], [80, 35, -2], [92, 23, 14], [91, 3, 24], [83, -8, 34], [87, -21, 48],
                        [96, -18, 55]
                    ]
                ),
                (12, [[56, 47, 22], [85, 54, 21], [90, 30, 34], [85, 15, 51], [95, 14, 67], [104, 28, 66]]),
                (11, [[61, 11, 30], [84, 16, 48], [80, -1, 62], [72, -22, 55], [77, -37, 57], [89, -40, 61]]),
                (9, [[54, 2, 45], [74, -9, 49], [75, -24, 51], [65, -41, 56], [71, -61, 62], [79, -64, 69]]),
                (8, [[56, -6, 40], [65, -17, 50], [58, -36, 58], [56, -54, 56], [69, -71, 51], [65, -81, 40]]),
                (9, [[42, -3, 62], [50, -19, 89], [48, -39, 91], [44, -58, 76], [53, -75, 73], [48, -83, 69]])
            ]:
                points = V(guide, dtype=float) * [side, 1, 1]
                points[:, 1] += side * 3.0
                if side < 0:
                    # Sweep around the more exposed ear. The longer pieces
                    # lift away from the nape and fold back under themselves.
                    lo = ease(48.0, 13.0, points[:, 1])
                    points[:, 0] -= lo * ease(63.0, 95.0, -points[:, 0]) * 5.0
                    points[:, 1] -= lo * ease(8.0, 54.0, points[:, 2]) * 6.0
                self.crest(points, width)

        # Break the soft edge of the contour with lifted knots. The cheek
        # side has one narrow sideburn and a longer curl behind the ear.
        for width, guide in [
            (
                1.6,
                [[-46, 38, -30], [-67, 32, -54], [-73, 19, -56], [-71, -2, -49], [-72, -19, -47], [-72, -34, -43]]
            ),
            (2.1, [[-56, 19, -22], [-76, 21, -44], [-85, 12, -33], [-89, 5, -17], [-97, 9, 4], [-100, 23, 0]]),
            (1.6, [[-49, 32, 17], [-86, 43, 28], [-105, 29, 19], [-108, 12, 0], [-107, 4, -12], [-102, 1, -14]]),
            (2.2, [[-44, 18, 21], [-78, 21, 35], [-88, 4, 38], [-92, -20, 27], [-86, -35, 29], [-76, -46, 31]]),
            (1.8, [[-45, 29, 23], [-77, 18, 54], [-95, -4, 39], [-86, -22, 22], [-91, -33, 26], [-99, -25, 35]]),
            (1.4, [[-41, 16, 31], [-70, -9, 51], [-84, -26, 32], [-79, -46, 35], [-85, -58, 46], [-79, -64, 61]]),
            (1.4, [[-29, 0, 47], [-65, -21, 47], [-77, -40, 36], [-70, -56, 39], [-76, -75, 53], [-62, -89, 62]]),
            (1.0, [[-41, 43, -20], [-70, 57, -45], [-89, 53, -71], [-99, 66, -68], [-96, 78, -50], [-79, 64, -45]]),
            (1.4, [[-25, 56, -56], [-47, 74, -95], [-59, 94, -98], [-76, 97, -87], [-86, 87, -65], [-76, 70, -61]]),
            (
                1.4,
                [[17, 57, -45], [-7, 71, -99], [-16, 80, -118], [-35, 79, -121], [-49, 81, -105], [-66, 91, -91]]
            ),
            (
                1.1,
                [
                    [-4, 61, -56], [13, 82, -102], [-17, 94, -110], [-39, 93, -105], [-56, 104, -103],
                    [-61, 100, -85]
                ]
            ),
            (1.4, [[23, 73, -49], [31, 92, -92], [45, 100, -104], [71, 96, -92], [84, 88, -86], [93, 100, -87]]),
            (1.6, [[6, 64, -51], [36, 78, -95], [53, 86, -104], [74, 72, -119], [92, 75, -112], [106, 87, -92]]),
            (1.4, [[29, 49, -38], [47, 67, -85], [67, 49, -91], [81, 22, -87], [89, 1, -75], [99, -8, -53]])
        ]:
            self.tendril(guide, width)

        # Rolled lengths at the temple catch a line of sky through the
        # gap at the top of the ear and spring apart at the ends.
        for width, guide in [
            (
                11,
                [
                    [-55, 45, -28], [-82, 46, -56], [-103, 32, -35], [-106, 12, -4], [-98, 7, 12], [-102, 19, 35],
                    [-109, 30, 24]
                ]
            ),
            (
                10,
                [
                    [-65, 44, -16], [-82, 27, -32], [-94, 3, -8], [-100, 0, 13], [-109, -8, 22], [-103, -19, 23],
                    [-89, -18, 34]
                ]
            ),
            (12, [[-56, 9, 27], [-82, -12, 29], [-89, -29, 35], [-84, -51, 38], [-77, -64, 59], [-85, -67, 72]])
        ]:
            self.crest(guide, width, 0.89)
        for guide in [
            [[-72, 36, -39], [-98, 17, -31], [-105, 6, -11], [-100, 7, 15], [-113, 18, 26], [-119, 32, 13]],
            [[-83, 13, 1], [-91, 2, 7], [-108, -1, 17], [-114, -17, 34], [-100, -27, 41], [-86, -21, 39]],
            [[-64, 3, 32], [-92, -13, 35], [-94, -46, 36], [-79, -59, 38], [-82, -76, 54], [-85, -71, 65]]
        ]:
            self.tendril(guide, 1.57)

        # Strays wrap the outside of the heavier crown and lift off in
        # the wind. Sketch them separately from the clumps underneath.
        for guide in [
            [[32, 74, -54], [52, 108, -59], [67, 115, -51], [84, 99, -42], [102, 96, -43], [108, 103, -48]],
            [[12, 79, -13], [29, 121, -42], [55, 126, -38], [77, 112, -56], [85, 93, -65], [103, 89, -67]],
            [[-6, 75, -22], [19, 126, -42], [43, 129, -22], [62, 111, -15], [82, 94, -36], [97, 97, -43]],
            [[13, 84, -11], [-7, 130, -26], [-25, 129, -44], [-34, 115, -61], [-53, 107, -72], [-69, 111, -56]],
            [[19, 78, -31], [8, 129, -67], [-18, 132, -66], [-34, 131, -45], [-56, 120, -35], [-60, 106, -43]],
            [[-16, 82, 2], [-40, 120, -16], [-59, 120, -42], [-73, 93, -56], [-94, 74, -45], [-98, 88, -46]],
            [[-48, 70, 8], [-73, 94, 2], [-89, 90, -29], [-92, 73, -43], [-106, 65, -44], [-110, 78, -48]],
            [[29, 63, -54], [61, 84, -72], [85, 72, -72], [98, 49, -77], [115, 53, -79], [119, 69, -82]],
            [[46, 59, -45], [78, 72, -56], [87, 58, -69], [105, 39, -76], [118, 37, -73], [122, 41, -66]]
        ]:
            self.tendril(guide, 0.59)

    def windswept(self):
        # Free curls and asymmetric lengths traced from the portraits.
        if self.index == 8:
            self.storm()
        if self.index == 2:
            # Ridoc. A loose, uneven curtain curves from the part over
            # one eyebrow. The broad bend sits low on both sides.
            for s in (-1, 1):
                for width, guide in [
                    (
                        13,
                        [
                            [35, 52, -32], [50, 76, -78], [80, 60, -81], [94, 41, -58], [92, 20, -33], [99, 20, -7],
                            [105, 35, 3]
                        ]
                    ),
                    (
                        13,
                        [
                            [50, 63, -22], [70, 76, -62], [92, 62, -42], [102, 45, -23], [112, 52, -7],
                            [105, 66, -11]
                        ]
                    ),
                    (12, [[42, 29, -26], [62, 48, -55], [77, 28, -62], [90, 11, -53], [94, 4, -32], [89, 4, -10]]),
                    (
                        11,
                        [
                            [55, 34, 12], [78, 43, -4], [95, 29, 0], [101, 10, 19], [99, 1, 35], [90, -13, 43],
                            [95, -26, 32]
                        ]
                    ),
                    (11, [[52, 9, 26], [78, 16, 31], [84, -3, 29], [79, -20, 42], [84, -44, 45], [78, -61, 55]])
                ]:
                    points = V(guide, dtype=float) * [s, 1, 1]
                    points[:, 1] += s * 4.0
                    self.crest(points, width)
                for guide in [
                    [[7, 74, -31], [29, 101, -81], [53, 95, -94], [79, 66, -88], [101, 57, -72], [107, 67, -51]],
                    [[35, 62, -38], [64, 77, -76], [91, 53, -69], [100, 23, -52], [115, 17, -33], [113, 31, -26]],
                    [[53, 42, -39], [75, 53, -72], [81, 25, -66], [93, 5, -39], [89, -12, -26], [86, -20, -21]],
                    [[50, 46, -31], [81, 62, -47], [104, 55, -21], [116, 37, -9], [110, 21, 5], [99, 15, 20]]
                ]:
                    self.tendril(V(guide) * [s, 1, 1], 1.2)
            for width, guide in [
                (
                    4.3,
                    [
                        [-12, 66, -55], [-20, 80, -101], [-16, 51, -114], [-6, 35, -118], [-13, 15, -114],
                        [-22, 0, -110], [-18, -14, -106]
                    ]
                ),
                (
                    4.5,
                    [
                        [-23, 58, -58], [-31, 70, -94], [-42, 55, -106], [-45, 35, -111], [-35, 11, -107],
                        [-39, -3, -98]
                    ]
                ),
                (
                    6.5,
                    [
                        [7, 54, -68], [25, 75, -95], [39, 59, -110], [36, 35, -108], [44, 20, -107], [60, 19, -93],
                        [69, 29, -79]
                    ]
                ),
                (10, [[2, 59, -61], [17, 92, -98], [43, 80, -103], [69, 65, -91], [89, 66, -75], [101, 84, -51]]),
                (
                    9,
                    [
                        [-15, 62, -63], [-17, 91, -96], [-43, 83, -98], [-67, 67, -81], [-88, 47, -75],
                        [-92, 32, -50]
                    ]
                )
            ]:
                self.crest(guide, width)
            self.tendril([[-8, 63, -66], [-21, 74, -93], [-14, 53, -116], [0, 28, -120], [-9, 3, -114], [-16, -14, -104]],
                         1.4)
            self.tendril(
                [[9, 70, -49], [26, 91, -97], [56, 67, -105], [62, 39, -107], [72, 9, -88], [81, -9, -81]], 1.1
            )
            self.spray(
                [
                    [-37, 62, -57], [-29, 66, -92], [-22, 46, -109], [-11, 26, -113], [-11, 9, -115],
                    [-17, -5, -112], [-12, -16, -108]
                ],
                7,
                2.6,
                2.8
            )
            self.spray([[24, 78, -51], [34, 88, -95], [23, 56, -108], [39, 26, -116], [59, 6, -106], [69, 20, -89]],
                       8, 5.2, 5.3)
            self.spray([[29, 75, -54], [53, 78, -90], [64, 48, -86], [78, 22, -72], [96, 25, -54], [104, 39, -42]],
                       8, 5.4, 5.3)
            self.spray(
                [
                    [53, 50, -29], [81, 62, -55], [103, 58, -25], [99, 34, -12], [103, 5, -6], [89, -9, 12],
                    [81, 7, 16]
                ],
                8,
                5.7,
                7.0
            )
            self.spray([[-31, 69, -46], [-53, 86, -85], [-66, 66, -89], [-76, 35, -64], [-90, 38, -41], [-96, 49, -26]],
                       7, 4.1, 5.3)
            self.spray(
                [
                    [40, 58, -38], [72, 93, -53], [98, 61, -59], [96, 35, -52], [76, 16, -68], [87, -1, -44],
                    [111, 6, -18]
                ],
                8,
                5.1,
                5.2
            )
            self.spray(
                [
                    [2, 72, -49], [34, 104, -69], [83, 85, -81], [95, 57, -70], [100, 41, -46], [121, 42, -28],
                    [116, 65, -5]
                ],
                8,
                5.4,
                6.1
            )
            self.spray([[36, 79, -37], [63, 32, -81], [79, 29, -66], [94, 56, -69], [80, 74, -66], [74, 70, -83]],
                       6, 5.1, 4.9)
            self.spray(
                [
                    [-32, 64, -57], [-25, 76, -94], [-15, 47, -118], [-3, 21, -123], [-11, 6, -121], [-5, -6, -114],
                    [5, -12, -112]
                ],
                6,
                1.99,
                3.1
            )
        if self.index == 3:
            # Sawyer. The fringe starts high on the off-centre part,
            # drops at the far temple, then hooks back around the ear.
            for width, guide in [
                (13, [[-38, 58, -49], [-21, 95, -69], [16, 92, -92], [48, 85, -84], [71, 90, -61], [84, 78, -42]]),
                (9, [[-26, 58, -63], [-5, 80, -99], [27, 74, -107], [54, 65, -94], [77, 45, -78], [89, 42, -48]]),
                (
                    10,
                    [
                        [-38, 51, -47], [-53, 78, -72], [-70, 64, -74], [-80, 41, -61], [-83, 30, -37],
                        [-98, 43, -22]
                    ]
                ),
                (8, [[37, 53, -46], [60, 75, -66], [78, 56, -69], [88, 38, -52], [83, 18, -45], [89, 6, -35]]),
                (5, [[8, 61, -58], [33, 75, -91], [47, 62, -106], [42, 43, -111], [37, 24, -106], [45, 4, -101]]),
                (4, [[12, 58, -62], [40, 72, -89], [55, 51, -94], [52, 33, -99], [48, 16, -96], [55, 4, -88]])
            ]:
                self.crest(guide, width)
            for guide in [
                [[-33, 68, -50], [-16, 102, -72], [16, 112, -84], [43, 103, -92], [57, 93, -99], [72, 81, -87]],
                [[-45, 48, -35], [-51, 81, -69], [-73, 79, -71], [-86, 61, -54], [-91, 34, -36], [-97, 30, -27]],
                [[-21, 69, -56], [-1, 87, -98], [26, 72, -111], [38, 44, -112], [34, 20, -109], [41, 5, -100]],
                [[23, 48, -54], [53, 66, -82], [76, 52, -89], [84, 28, -67], [92, 17, -51], [93, 4, -34]],
                [[-26, 68, -52], [-3, 98, -83], [33, 93, -106], [63, 75, -94], [79, 64, -89], [99, 56, -51]],
                [[7, 76, -32], [31, 103, -62], [58, 101, -70], [76, 83, -61], [82, 60, -62], [90, 52, -57]]
            ]:
                self.tendril(guide, 1.2)
            self.spray([[3, 74, -48], [20, 91, -94], [24, 67, -106], [36, 43, -109], [45, 24, -109], [43, 10, -101]],
                       6, 3.4, 3.1)
            self.spray([[28, 75, -42], [52, 89, -64], [64, 65, -80], [66, 39, -69], [84, 26, -39], [89, 34, -31]],
                       8, 4.9, 4.4)
            self.spray([[-26, 69, -46], [-47, 87, -68], [-69, 56, -64], [-82, 24, -41], [-92, 18, -20], [-94, 37, -9]],
                       6, 4.0, 4.7)
            self.spray([[-37, 64, -34], [-19, 97, -66], [34, 98, -75], [69, 79, -54], [84, 89, -43], [89, 75, -40]],
                       5, 2.9, 4.6)
            self.spray(
                [
                    [-31, 70, -41], [-12, 94, -80], [11, 88, -103], [34, 72, -103], [41, 50, -112], [33, 34, -119],
                    [39, 16, -114]
                ],
                6,
                3.4,
                3.4
            )
            self.spray(
                [
                    [-41, 69, -51], [-11, 97, -77], [15, 87, -93], [41, 80, -96], [57, 60, -95], [74, 54, -91],
                    [79, 71, -85]
                ],
                6,
                4.1,
                4.2
            )
            self.spray(
                [
                    [-32, 71, -33], [-55, 91, -59], [-66, 55, -79], [-67, 42, -71], [-78, 29, -63], [-88, 31, -42],
                    [-94, 44, -25]
                ],
                7,
                3.6,
                4.7
            )
            self.spray(
                [
                    [29, 75, -38], [56, 90, -67], [65, 74, -86], [70, 48, -78], [59, 27, -88], [59, 17, -87],
                    [62, 6, -81]
                ],
                5,
                2.8,
                4.1
            )
            self.spray(
                [
                    [25, 74, -50], [28, 81, -92], [39, 63, -105], [39, 45, -109], [45, 27, -107], [46, 11, -103],
                    [53, 2, -101]
                ],
                6,
                3.2,
                4.5
            )
            self.spray(
                [
                    [17, 76, -31], [48, 96, -49], [72, 79, -65], [88, 55, -62], [90, 33, -44], [81, 23, -26],
                    [79, 11, -17]
                ],
                7,
                4.2,
                5.1
            )
        if self.index == 10:
            # Honey-blond tips lift in different directions at the part.
            for guide in [
                [
                    [-34, 50, -60], [-46, 71, -94], [-47, 68, -99], [-38, 59, -106], [-27, 60, -113],
                    [-25, 71, -111], [-34, 86, -98]
                ],
                [
                    [-12, 58, -59], [-9, 70, -107], [12, 62, -116], [35, 71, -103], [41, 94, -92], [24, 103, -96],
                    [17, 97, -101]
                ],
                [[-19, 74, -57], [-1, 93, -96], [15, 101, -91], [39, 86, -102], [49, 75, -104], [65, 73, -96]],
                [[-3, 66, -53], [28, 83, -94], [43, 69, -108], [37, 44, -108], [52, 22, -101], [50, 7, -96]],
                [[24, 64, -47], [39, 84, -97], [61, 71, -94], [69, 55, -88], [81, 44, -74], [90, 52, -67]],
                [[-31, 64, -57], [-49, 77, -81], [-66, 65, -86], [-72, 50, -64], [-86, 56, -49], [-84, 71, -53]],
                [[-15, 72, -52], [-7, 96, -97], [-22, 80, -114], [-39, 75, -107], [-59, 84, -91], [-72, 91, -76]],
                [[20, 60, -44], [22, 89, -87], [53, 105, -75], [64, 97, -82], [71, 85, -84], [80, 81, -82]]
            ]:
                self.tendril(guide, 0.94, count=1, color=tint('b68d61'))
            self.spray([[12, 74, -48], [16, 86, -86], [42, 58, -88], [52, 49, -91], [47, 29, -90], [52, 23, -83]],
                       5, 2.7, 6.7)
            self.spray([[7, 71, -54], [18, 83, -85], [34, 62, -99], [27, 49, -103], [24, 39, -99], [29, 29, -97]],
                       5, 2.2, 4.9)
            self.spray([[39, 72, -37], [42, 100, -52], [69, 78, -66], [72, 49, -56], [81, 48, -31], [90, 65, -28]],
                       6, 4.1, 5.7)
            self.spray([[-33, 67, -34], [-49, 81, -55], [-59, 64, -73], [-70, 41, -62], [-83, 41, -44], [-86, 57, -33]],
                       6, 3.7, 5.0)
            self.spray(
                [
                    [-24, 67, -51], [-19, 83, -89], [8, 75, -107], [21, 58, -108], [37, 45, -107], [33, 34, -104],
                    [27, 24, -99]
                ],
                5,
                2.3,
                3.9
            )
            self.spray(
                [
                    [-26, 71, -48], [-31, 78, -78], [-22, 57, -108], [9, 48, -112], [30, 54, -105], [43, 75, -90],
                    [54, 74, -79]
                ],
                5,
                2.1,
                5.1,
                color=self.color * 0.56
            )
            self.spray(
                [
                    [41, 59, -39], [46, 67, -86], [20, 68, -108], [-5, 77, -113], [-18, 83, -93], [-15, 94, -74],
                    [-1, 101, -64]
                ],
                6,
                2.9,
                4.2
            )
            self.spray([[48, 54, -27], [66, 61, -65], [60, 44, -75], [43, 38, -91], [40, 29, -96], [47, 18, -93]],
                       5, 2.6, 4.2)
            self.spray(
                [
                    [28, 74, -39], [39, 78, -86], [31, 68, -101], [41, 57, -108], [32, 42, -110], [38, 37, -101],
                    [54, 29, -96]
                ],
                5,
                2.7,
                5.8,
                color=self.color * 0.66
            )
            self.spray(
                [
                    [18, 61, -52], [28, 87, -69], [12, 74, -99], [12, 62, -110], [6, 57, -115], [-17, 66, -110],
                    [-34, 59, -98]
                ],
                5,
                2.6,
                7.1,
                color=self.color * 0.49
            )
            self.spray(
                [
                    [-29, 76, -28], [-16, 93, -52], [-12, 95, -73], [-25, 72, -99], [-43, 69, -102], [-51, 75, -92],
                    [-43, 91, -70]
                ],
                6,
                2.7,
                6.9,
                color=self.color * 0.86
            )
            self.spray(V([[35, 72, -46], [66, 74, -68], [71, 59, -68], [83, 44, -59], [85, 30, -45], [78, 21, -38]]),
                       6, 2.1, 4.9)
        if self.index == 6:
            for guide, count, width in [
                (
                    [[-37, 62, -48], [-15, 85, -82], [-3, 80, -114], [-8, 56, -120], [-6, 24, -115], [4, 0, -113]],
                    5,
                    1.56
                ),
                (
                    [
                        [-33, 72, -45], [-9, 81, -90], [13, 61, -101], [42, 27, -114], [52, -18, -115],
                        [61, -50, -106]
                    ],
                    4,
                    1.8
                ),
                (
                    [
                        [-28, 75, -39], [-4, 92, -83], [28, 73, -102], [51, 35, -104], [51, -15, -111],
                        [69, -49, -104], [80, -103, -76]
                    ],
                    8,
                    4.1
                ),
                (
                    [
                        [-21, 75, -41], [11, 84, -84], [53, 68, -91], [77, 31, -89], [90, -3, -78], [94, -61, -61],
                        [102, -99, -41]
                    ],
                    8,
                    6.2
                ),
                (
                    [
                        [-33, 67, -53], [-4, 82, -89], [49, 70, -91], [69, 22, -93], [85, -7, -92], [95, -56, -84],
                        [115, -73, -67]
                    ],
                    5,
                    3.9
                ),
                (
                    [
                        [-32, 80, -38], [9, 99, -63], [65, 72, -67], [87, 37, -66], [103, 5, -58], [131, -16, -35],
                        [139, -43, -24]
                    ],
                    5,
                    2.8
                ),
                (
                    [[-36, 70, -46], [2, 86, -84], [48, 77, -84], [76, 61, -87], [104, 47, -83], [117, 15, -61]],
                    4,
                    2.4
                ),
                (
                    [
                        [-39, 71, -38], [5, 99, -80], [42, 81, -101], [80, 43, -99], [96, 4, -101], [116, -48, -86],
                        [109, -83, -58]
                    ],
                    8,
                    4.3
                ),
                (
                    [
                        [-40, 79, -34], [-5, 104, -74], [38, 95, -98], [74, 66, -89], [108, 34, -85],
                        [135, -14, -67], [126, -55, -59]
                    ],
                    5,
                    2.3
                ),
                (
                    [
                        [-33, 65, -58], [-6, 94, -107], [29, 78, -115], [54, 48, -118], [55, 17, -121],
                        [47, -9, -115], [52, -38, -101]
                    ],
                    4,
                    2.4
                ),
                (
                    [
                        [-39, 69, -57], [-14, 96, -92], [8, 95, -115], [17, 80, -115], [9, 60, -117],
                        [10, 21, -116], [17, -3, -119]
                    ],
                    3,
                    1.99
                ),
                (
                    [
                        [-38, 73, -51], [3, 101, -89], [52, 79, -102], [91, 39, -92], [120, -16, -90],
                        [130, -62, -60], [114, -91, -61]
                    ],
                    6,
                    2.8
                )
            ]:
                self.spray(guide, count, width, 4.41, self.loose,
                           tint('ed8b95') * (0.62 + 0.53 * ease(0.04, 0.28, np.linspace(0, 1, 21)))[:, None])

    def temples(self, shape):
        # The thicker cuts fold backwards just above the ears.
        # These small locks soften the taper and sweep into the nape.
        for s in (-1, 1):
            for i in range(9):
                t = np.linspace(0, 1, 11)
                a = s * (0.88 + i * 0.065 + 0.36 * t)
                v = 0.045 + 0.29 * (1 - t) ** 1.4
                p, n, _ = shape(a, v)
                arch = np.sin(PI * t) ** 0.72
                p += n * (0.0041 * arch - 0.005 * (1 - t) ** 4)[:, None]
                p[:, 1] += 0.004 * np.sin(t * 7 + i) - 0.005 * t
                w = 0.0046 * arch + 0.00015
                self.lock(p, w, w * 0.76, n, self.color, facets=4, tex=0.072, soft=0.38)
                self.card(p + n * (w * 0.8)[:, None], n, w, self.color * 1.28, band=2)

    def golden_curls(self):
        """Liam. Layered blond waves, falling forward at the part and lifting on the right."""
        guides = [
            [[-46, 56, -51], [-53, 70, -72], [-68, 63, -58], [-79, 43, -47], [-78, 33, -31], [-87, 37, -24]],
            [[-27, 51, -75], [-40, 72, -83], [-59, 71, -71], [-67, 69, -57], [-69, 82, -42], [-65, 87, -31]],
            [[-6, 51, -81], [-26, 66, -93], [-46, 72, -80], [-46, 95, -63], [-38, 106, -41], [-23, 103, -37]],
            [[4, 44, -86], [11, 56, -94], [-5, 76, -97], [-27, 87, -74], [-24, 103, -54], [-11, 109, -38]],
            [[25, 39, -79], [33, 57, -92], [20, 71, -97], [4, 84, -92], [-12, 86, -81], [-16, 108, -63]],
            [[43, 39, -73], [44, 58, -91], [35, 72, -90], [31, 87, -76], [38, 91, -56], [46, 95, -37]],
            [[54, 37, -54], [63, 45, -67], [72, 55, -54], [81, 50, -44], [84, 42, -25], [79, 30, -17]],
            [[-34, 74, -54], [-40, 73, -84], [-38, 58, -97], [-23, 51, -102], [-22, 55, -103], [-28, 60, -98]],
            [[21, 77, -66], [22, 74, -93], [2, 60, -102], [5, 50, -104], [18, 42, -99], [16, 28, -97]],
            [[33, 81, -58], [27, 77, -81], [38, 63, -96], [47, 50, -92], [52, 58, -85], [48, 66, -79]],
            [[-8, 92, -18], [11, 106, -54], [29, 97, -62], [45, 100, -44], [43, 112, -21], [27, 119, -17]]
        ]
        for s in (-1, 1):
            self.tuft(V([[41, 38, -69], [56, 46, -70], [69, 43, -53], [77, 28, -34], [78, 18, -20]]) * [s, 1, 1],
                      6.0, 4.0, 5, 14)
            self.tuft(V([[23, 88, -47], [39, 94, -59], [57, 95, -49], [67, 88, -35], [76, 95, -26]]) * [s, 1, 1],
                      7.1, 4.2, 5, 17)
        for j, guide in enumerate(guides):
            if j in (7, 8, 9):
                self.tuft(guide, 6.7, 2.8, 3, 19)
            else:
                self.tuft(guide, 10.5, 3.4, 5, 18)
        self.tuft([[18, 62, -74], [28, 61, -98], [27, 48, -103], [39, 34, -102], [47, 23, -96], [49, 2, -87]], 4.2,
                  2.3, 3, 18)

    def waves(self):
        """Brush longer cuts over the temples before arranging the part."""
        for s in (-1, 1):
            self.tuft(
                V([[43, 72, -38], [66, 73, -64], [73, 44, -69], [89, 36, -51], [89, 45, -35], [81, 52, -25]])
                * [s, 1, 1],
                7.0,
                5.8,
                5,
                18
            )
            self.tuft(V([[62, 49, -18], [81, 57, -46], [90, 37, -34], [86, 17, -25], [98, 7, -12]]) * [s, 1, 1],
                      6.5, 5.0, 4, 17)
        # The larger waves carry the body of the cut. Smaller, loosely
        # grouped locks across the brow frame each rider's eyes differently.
        guides = {
            2: [  # Ridoc
                [[-22, 79, -40], [-9, 96, -75], [35, 78, -97], [65, 56, -91], [82, 46, -67], [90, 63, -43]],
                [[-34, 77, -36], [-28, 96, -68], [-58, 75, -88], [-71, 51, -77], [-79, 40, -53], [-91, 49, -45]],
                [[9, 96, -24], [26, 113, -50], [54, 92, -68], [71, 74, -47], [84, 84, -21]],
                [[9, 96, -24], [-19, 119, -38], [-41, 99, -63], [-51, 85, -49], [-75, 89, -21]],
                [[-10, 54, -76], [18, 78, -102], [48, 56, -107], [55, 31, -98], [69, 28, -91], [74, 41, -81]],
                [
                    [-23, 76, -57], [-25, 84, -94], [-43, 64, -110], [-33, 46, -119], [-41, 30, -112],
                    [-60, 37, -103]
                ],
                [[5, 84, -64], [23, 76, -98], [38, 61, -111], [30, 35, -119], [32, 27, -116], [45, 20, -110]],
                [[-13, 91, -51], [9, 87, -88], [10, 69, -112], [-5, 51, -121], [-1, 29, -122], [-9, 13, -114]],
                [[4, 73, -63], [-15, 77, -98], [-25, 63, -113], [-19, 46, -121], [-22, 32, -118], [-30, 26, -111]]
            ],
            3: [  # Sawyer
                [[-35, 76, -42], [-29, 88, -70], [12, 88, -92], [48, 71, -91], [74, 49, -63], [79, 38, -32]],
                [[-46, 68, -46], [-41, 82, -68], [-62, 61, -64], [-70, 46, -57], [-70, 30, -48], [-72, 20, -33]],
                [[-29, 87, -21], [-12, 104, -60], [23, 96, -70], [50, 85, -46], [68, 87, -26]],
                [[-16, 56, -74], [-33, 82, -85], [-56, 65, -78], [-64, 47, -68], [-68, 38, -55]],
                [[-34, 69, -54], [-29, 81, -82], [2, 77, -98], [29, 61, -106], [46, 49, -97], [65, 34, -85]],
                [[-38, 62, -57], [-18, 77, -87], [28, 72, -107], [43, 54, -112], [39, 31, -111], [50, 16, -103]],
                [[-34, 56, -66], [-26, 75, -86], [0, 70, -105], [22, 58, -111], [24, 38, -111], [38, 30, -103]]
            ],
            8: [  # Xaden
                [[35, 76, -44], [33, 87, -71], [-2, 80, -100], [-36, 63, -99], [-60, 66, -86], [-69, 73, -68]],
                [[20, 81, -45], [32, 93, -70], [59, 67, -90], [69, 49, -73], [80, 41, -61], [94, 56, -55]],
                [[28, 78, -23], [19, 96, -35], [-11, 87, -69], [-35, 97, -63], [-58, 79, -47]],
                [[-30, 75, -43], [-11, 91, -73], [31, 81, -82], [48, 86, -65], [67, 74, -41]],
                [[19, 77, -39], [-14, 94, -66], [-40, 76, -87], [-57, 54, -94], [-70, 43, -72], [-82, 52, -61]],
                [[41, 66, -56], [13, 80, -87], [-19, 73, -108], [-24, 53, -116], [-13, 39, -119], [-22, 23, -114]],
                [[5, 79, -57], [4, 82, -93], [29, 66, -109], [20, 53, -117], [24, 34, -119], [36, 25, -110]],
                [[31, 55, -73], [14, 67, -99], [-5, 52, -111], [1, 35, -115], [12, 26, -114], [11, 12, -110]],
                [[0, 69, -69], [22, 78, -98], [47, 57, -103], [65, 40, -97], [74, 52, -78]]
            ]
        }[self.index]
        for j, guide in enumerate(guides):
            if self.index == 8:
                self.tuft(guide, 8.0, 5.3 if j < 5 else 1.9, 4, 15, 1)
            elif j < 4:
                self.tuft(guide, 10.1, 5.3, 6, 20)
            elif j == 4:
                self.tuft(guide, 8.3, 5.0, 5, 19)
            else:
                self.tuft(guide, 5.8, 3.1, 4, 21, 4)

        # Narrow groups of free strands settle lower under their own weight.
        if self.index == 2:
            self.tuft([[17, 78, -72], [31, 68, -99], [20, 47, -121], [11, 41, -119], [18, 27, -114], [13, 11, -109]],
                      5.0, 2.1, 4, 22)
        if self.index == 8:
            self.tuft([[-14, 77, -61], [-16, 73, -103], [11, 61, -112], [18, 35, -119], [14, 20, -113], [22, 10, -107]],
                      3.6, 2.3, 4, 22)
            self.tuft([[16, 80, -33], [5, 101, -64], [-14, 84, -78], [-31, 83, -72], [-40, 95, -57]], 7.0, 3.3, 4,
                      21)

    def curls(self, shape):
        """Bodhi. Open ringlets curl around the ears and turn over the brow."""
        rng = self.rng
        for k in range(23):
            a = (k - 11 + rng.uniform(-0.48, 0.48)) * 0.125
            t = np.linspace(0, 1, 21)
            arch = np.sin(PI * t) ** 0.68
            root, _, _ = shape(a, rng.uniform(0.11, 0.33))
            n = V([np.sin(a), 0.0, -np.cos(a)])
            right = V([np.cos(a), 0.0, np.sin(a)])
            height = 0.068 + 0.009 * np.sin(a * 11) + rng.uniform(-0.014, 0.009) - 0.016 * abs(a)
            center = self.center + V([0.083 * np.sin(a), height, -0.107 * np.cos(a)])
            r = rng.uniform(0.0088, 0.0154)
            spin = 1 if k % 3 else -1
            angle = t * TAU * rng.uniform(0.77, 1.18) + rng.uniform(-2.84, 2.63)
            x = spin * r * (np.cos(angle) + 0.56 * t)
            y = -0.023 * t + 0.78 * r * np.sin(angle)
            p = mix(root, center, ease(0.0, 0.83, t)[:, None])
            p += (right * x[:, None] + Y * y[:, None]) * ease(0.01, 0.5, t[:, None])
            p += n * ((0.012 + 0.25 * r * np.cos(angle)) * arch - 0.008 * (1 - t) ** 4 + 0.004 * t)[:, None]
            w = rng.uniform(0.0042, 0.0075) * (0.34 * (1 - t) + 0.80 * arch) * (1 - 0.84 * t * t) + 0.00011
            color = self.color * rng.uniform(0.81, 1.25)
            self.lock(p, w, w * 0.73, n, color, facets=5, tex=0.147, soft=0.24)
            for s in (-1, 1):
                q = p + n * (w * 0.82 + 0.002 * t)[:, None] + right * (0.0034 * s * np.sin(t * 8) * t)[:, None]
                self.strand(q, n, 0.00072, color * 1.27)
                q += Y * (0.0047 * s * np.cos(t * 6.4 + k) * t)[:, None]
                self.strand(q + right * 0.0026 * s, n, 0.00055, color * 1.17)
        for s in (-1, 1):
            self.tuft(
                V([[37, 80, -29], [50, 90, -60], [71, 72, -66], [84, 64, -39], [90, 81, -22], [78, 92, -26]])
                * [s, 1, 1],
                6.0,
                6.0,
                6,
                18
            )
            self.tuft(
                V([[72, 46, -29], [91, 36, -47], [88, 13, -38], [99, 4, -22], [106, 18, -11], [94, 28, -19]])
                * [s, 1, 1],
                5.0,
                5.0,
                4,
                18
            )
        self.tuft([[-19, 59, -72], [-37, 73, -91], [-45, 64, -99], [-42, 46, -103], [-30, 39, -109], [-27, 48, -105]],
                  5.0, 4.4, 5, 18)
        self.tuft(
            [
                [11, 78, -34], [18, 99, -82], [49, 71, -99], [37, 42, -106], [19, 28, -116], [25, 13, -123],
                [37, 20, -115]
            ],
            4.2,
            3.7,
            4,
            25
        )

    def cropped_waves(self):
        """Keep the cuts distinct even in a distant silhouette."""
        if self.index == 4:
            # Jack's short damp spikes follow the front cowlick.
            rng = self.pattern
            for k in range(150):
                a = rng.uniform(-0.98, 0.98)
                t = np.linspace(0, 1, 12)
                q = 0.046 + rng.uniform(0.06, 0.41)
                angle = a * (1.0 - 0.43 * t) + rng.uniform(-0.27, 0.25) * t
                amount = rng.uniform(-0.051, 0.041)
                p, n = self.path(angle, mix(q, amount, t))
                side = unit(np.cross(Y, n))
                lift = rng.uniform(0.005, 0.014)
                pos = lift * (np.sin(t * PI * 0.88) + 0.28 * np.sin(8 * t + k) * t)
                p += n * (pos - 0.003 * (1 - t) ** 2)[:, None]
                p += side * (0.0044 * np.sin(t * 5 + 1.24 * k))[:, None]
                p[:, 1] -= 0.009 * np.cos(a * 3) * t ** 3
                color = self.color * rng.uniform(0.88, 1.89)
                w = rng.uniform(0.0018, 0.0049) * (1 - 0.74 * t)
                self.veil(p, n, w, 0.35 * w, color, chart=2, rows=2)
                self.strand(p + side * 0.0012 + n * 0.0024, n, 0.00053, color)
            for guide in [
                [[26, 38, -57], [39, 67, -80], [34, 67, -93], [20, 49, -102], [11, 44, -102], [1, 48, -105]],
                [[-13, 52, -55], [-21, 76, -85], [-22, 61, -101], [-14, 47, -105], [-15, 40, -101], [-20, 33, -99]],
                [[-28, 57, -48], [-42, 70, -77], [-42, 66, -91], [-48, 49, -93], [-44, 39, -88], [-41, 39, -90]],
                [[-23, 59, -46], [-6, 72, -88], [12, 63, -97], [18, 53, -103], [16, 44, -100], [8, 39, -105]],
                [[10, 51, -70], [12, 76, -85], [29, 70, -97], [40, 68, -102], [51, 83, -85], [49, 91, -70]],
                [[34, 57, -44], [52, 72, -72], [48, 76, -82], [37, 65, -98], [21, 59, -104], [10, 62, -107]],
                [[-21, 68, -53], [-14, 77, -86], [-23, 88, -89], [-36, 74, -91], [-41, 61, -93], [-31, 52, -96]]
            ]:
                self.tendril(guide, 0.71, count=1, color=tint('af8962'))
        if self.index == 5:
            # Dain's brown front curls run low across a tapered temple.
            self.spray(
                [
                    [-17, 63, -61], [-20, 68, -85], [-17, 54, -101], [-6, 38, -101], [8, 44, -99], [12, 55, -95],
                    [2, 61, -96]
                ],
                7,
                4.1,
                4.3
            )
            self.spray(
                [
                    [14, 69, -52], [17, 73, -80], [32, 58, -97], [40, 43, -94], [31, 44, -98], [21, 56, -101],
                    [24, 62, -93]
                ],
                6,
                3.9,
                4.8
            )
            self.spray([[-7, 74, -50], [-24, 72, -81], [-37, 51, -92], [-34, 39, -96], [-23, 43, -98], [-23, 56, -94]],
                       7, 4.1, 4.0)
            for s in (-1, 1):
                self.spray(
                    V(
                        [
                            [27, 61, -47], [48, 74, -66], [60, 48, -77], [53, 36, -81], [41, 40, -89],
                            [45, 51, -89], [55, 54, -75]
                        ]
                    )
                    * [s, 1, 1],
                    7,
                    4.4,
                    3.9
                )
            self.spray(
                [
                    [-5, 67, -50], [-12, 85, -87], [6, 68, -109], [21, 57, -110], [15, 40, -109], [6, 37, -105],
                    [-1, 45, -105]
                ],
                8,
                4.2,
                4.7
            )
            self.spray(
                [
                    [9, 73, -44], [8, 89, -80], [-15, 74, -108], [-27, 59, -106], [-18, 50, -109], [-7, 56, -109],
                    [-11, 66, -108]
                ],
                7,
                4.3,
                4.1
            )
            for guide in [
                [
                    [17, 64, -48], [14, 79, -90], [36, 73, -103], [41, 56, -103], [31, 42, -106], [18, 47, -113],
                    [17, 59, -108]
                ],
                [
                    [-7, 62, -57], [-25, 72, -100], [-23, 58, -107], [-15, 43, -110], [1, 42, -110], [3, 54, -108],
                    [-9, 60, -111]
                ],
                [[-19, 63, -55], [-43, 69, -91], [-51, 55, -92], [-40, 39, -101], [-24, 40, -107], [-22, 55, -110]],
                [[37, 57, -43], [61, 66, -82], [60, 54, -93], [51, 43, -93], [41, 41, -100], [36, 49, -95]],
                [[-20, 77, -35], [-8, 95, -67], [11, 101, -74], [26, 84, -87], [14, 73, -102], [-4, 74, -111]]
            ]:
                guide = V(guide) + [0, 7, 0]
                self.crest(guide, 5.4, 0.51)
                self.tendril(guide, 0.92)
        if self.index == 9:
            # Garrick's part runs diagonally over one eyebrow.
            self.spray(
                [
                    [8, 65, -60], [31, 70, -86], [45, 54, -94], [45, 35, -100], [37, 21, -101], [27, 31, -107],
                    [26, 43, -105]
                ],
                8,
                4.6,
                3.6
            )
            self.spray(
                [
                    [-21, 66, -49], [-19, 72, -89], [-4, 58, -101], [3, 36, -106], [16, 31, -104], [25, 39, -103],
                    [28, 49, -101]
                ],
                5,
                3.1,
                3.2
            )
            self.spray([[-27, 71, -52], [-34, 71, -76], [-46, 53, -89], [-53, 27, -84], [-51, 15, -90], [-43, 23, -89]],
                       5, 2.6, 3.7)
            self.spray([[23, 69, -45], [41, 77, -71], [61, 59, -68], [61, 38, -79], [55, 27, -83], [47, 43, -88]],
                       8, 3.6, 4.6)
            self.spray(
                [
                    [14, 81, -37], [9, 95, -57], [39, 81, -80], [53, 59, -98], [46, 41, -105], [30, 41, -111],
                    [26, 55, -110]
                ],
                7,
                4.2,
                6.1
            )
            self.spray(
                [
                    [-16, 69, -57], [-27, 85, -77], [-19, 71, -105], [6, 65, -111], [26, 53, -108], [23, 35, -112],
                    [8, 31, -113]
                ],
                6,
                3.9,
                5.9
            )
            for guide in [
                [
                    [-17, 68, -60], [-15, 77, -95], [4, 76, -105], [23, 54, -106], [18, 40, -108], [4, 39, -111],
                    [-2, 47, -105]
                ],
                [
                    [13, 59, -59], [30, 69, -89], [45, 64, -98], [49, 44, -92], [39, 36, -100], [33, 31, -103],
                    [33, 22, -101]
                ],
                [[-19, 58, -66], [-35, 68, -91], [-51, 55, -89], [-50, 42, -89], [-37, 38, -97], [-35, 47, -99]],
                [[-34, 60, -41], [-51, 71, -75], [-69, 66, -71], [-70, 45, -69], [-77, 39, -63], [-79, 49, -67]],
                [[23, 66, -37], [50, 82, -79], [68, 66, -74], [65, 45, -78], [75, 29, -57], [84, 29, -51]]
            ]:
                self.crest(guide, 5.7, 0.48)
                self.tendril(guide, 1.10)
        if self.index in (5, 9):
            rng = self.pattern
            for s in (-1, 1):
                for k in range(11):
                    a = s * rng.uniform(0.63, 1.41)
                    v = rng.uniform(0.19, 0.48)
                    c, n = self.path(a, v)
                    x = unit(np.cross(n, Y))
                    t = np.linspace(0, 1, 18)
                    phase = k + TAU * t * 0.94
                    p = c + n * (0.007 * np.sin(PI * t) + 0.003 * t - 0.003 * (1 - t) ** 3)[:, None]
                    p += 0.0071 * (x * np.cos(phase[:, None]) + Y * np.sin(phase[:, None]))
                    w = 0.0043 * (1 - 0.87 * t * t)
                    self.veil(p, n, w * 1.39, 0.3 * w, self.color, chart=2)
                    self.strand(p + n * 0.002, n, 0.00067, self.color * 1.37)

    def ringlets(self, shape):
        # Loosen individual coils around the ear and towards the nape,
        # starting just under the dense layer and turning back on themselves.
        rng = self.pattern
        for s in (-1, 1):
            for j in range(21):
                a = s * rng.uniform(0.65, 2.75)
                b = rng.uniform(0.08, 0.34)
                root, _, _ = shape(a, b)
                height = rng.uniform(0.006, 0.079) - 0.047 * (abs(a) - 1.28)
                height = np.clip(height, -0.005, 0.079)
                n = V([np.sin(a), 0.0, -np.cos(a)])
                x = V([np.cos(a), 0.0, np.sin(a)])
                q = self.center + n * V([0.099, 0.0, 0.105]) + Y * height
                t = np.linspace(0, 1, 22)
                phase = rng.uniform(0, TAU)
                angle = phase + t * TAU * rng.uniform(0.92, 1.43)
                radius = rng.uniform(0.008, 0.015)
                offset = radius * (x * np.cos(angle[:, None]) + Y * np.sin(angle[:, None]))
                offset += n * (0.005 * np.sin(angle * 0.8) + 0.005 * t)[:, None]
                p = mix(root, q + offset, ease(0.04, 0.58, t[:, None]))
                p[:, 1] -= t * 0.016
                p += n * (0.0074 * np.sin(PI * t))[:, None]
                w = rng.uniform(0.0048, 0.0081) * (1 - 0.58 * t * t)
                c = self.color * rng.uniform(0.67, 1.28)
                self.veil(p, n, w * 1.92, 0.74 * w, c, chart=1)
                self.veil(p + n * 0.0022, n, w * 1.12, 0.28 * w, c * 1.24, chart=2, rows=2)
                self.strand(p + n * 0.0039, n, 0.00071, c * 1.36)
                self.strand(p + n * 0.0057 + x * 0.003, n, 0.00046, c * 0.91)
        self.spray(
            [
                [-4, 78, -55], [15, 82, -84], [14, 50, -112], [1, 35, -117], [6, 17, -117], [21, 10, -111],
                [34, 18, -112], [32, 30, -113]
            ],
            10,
            5.4,
            4.1
        )
        self.spray(
            [
                [-36, 58, -49], [-48, 78, -93], [-44, 52, -108], [-23, 40, -112], [-24, 18, -115], [-44, 16, -110],
                [-51, 28, -104]
            ],
            7,
            4.8,
            4.2
        )
        for s in (-1, 1):
            self.spray(
                V(
                    [
                        [15, 86, -28], [36, 106, -61], [68, 84, -59], [65, 66, -78], [53, 65, -91], [52, 85, -73],
                        [60, 92, -60]
                    ]
                )
                * [s, 1, 1],
                7,
                4.2,
                4.7
            )
            self.spray(
                V(
                    [
                        [48, 59, -38], [73, 63, -71], [93, 40, -61], [107, 41, -43], [104, 56, -24], [86, 67, -22],
                        [84, 54, -31]
                    ]
                )
                * [s, 1, 1],
                6,
                4.4,
                4.5
            )
            self.spray(
                V(
                    [
                        [62, 41, -7], [82, 11, -33], [99, 6, -24], [108, 8, -4], [108, 24, 24], [94, 32, 20],
                        [93, 18, -1]
                    ]
                )
                * [s, 1, 1],
                6,
                4.3,
                5.1
            )

        # The foremost curl falls diagonally to the right brow. Vary the
        # ends and tilt of neighbouring curls so they read individually.
        for width, guide in [
            (
                6.5,
                [
                    [2, 59, -52], [23, 81, -94], [38, 66, -112], [18, 51, -116], [26, 29, -114], [40, 26, -109],
                    [43, 38, -101], [35, 40, -102]
                ]
            ),
            (
                5.6,
                [
                    [-26, 56, -59], [-48, 65, -99], [-54, 51, -113], [-36, 33, -111], [-26, 20, -113],
                    [-38, 12, -108], [-48, 18, -103]
                ]
            ),
            (
                6,
                [
                    [-13, 75, -46], [-20, 88, -96], [-1, 78, -115], [1, 58, -120], [-9, 47, -117], [-18, 52, -111],
                    [-19, 63, -108]
                ]
            )
        ]:
            self.crest(guide, width)
        for s in (-1, 1):
            for guide in [
                [
                    [46, 44, -39], [74, 49, -74], [95, 24, -54], [100, 9, -29], [96, 11, -14], [85, 24, -14],
                    [89, 30, -24]
                ],
                [
                    [45, 20, 15], [76, 11, 22], [94, -6, 16], [84, -28, 22], [88, -42, 40], [98, -30, 41],
                    [90, -22, 30]
                ],
                [
                    [41, 43, -29], [79, 65, -41], [107, 54, -27], [112, 34, -32], [105, 23, -44], [92, 28, -46],
                    [95, 39, -36]
                ],
                [
                    [50, 56, -22], [79, 90, -47], [105, 82, -40], [105, 65, -47], [93, 54, -63], [107, 43, -53],
                    [115, 53, -39]
                ],
                [
                    [21, 57, -41], [49, 99, -84], [50, 108, -93], [32, 112, -97], [29, 91, -112], [48, 83, -112],
                    [65, 91, -97]
                ]
            ]:
                self.tendril(V(guide) * [s, 1, 1], 1.37)

    def forelocks(self, shape, radius):
        rng = self.rng
        # The shorter cuts lift away from the brow and turn under at
        # different heights.
        coiled = self.index in (5, 9)
        count = 30 if self.index == 4 else 42
        for k in range(count):
            t = np.linspace(0, 1, 15)
            a = (k - (count - 1) / 2 + rng.uniform(-0.44, 0.44)) * 1.79 / count
            part = {4: -0.21, 5: 0.13, 9: 0.14}[self.index]
            theta = a + part * (t - 0.5) + 0.03 * np.sin(8 * t + k)
            p, n, _ = shape(theta, mix(rng.uniform(0.16, 0.45), 0.022, t))
            right = unit(np.stack([np.cos(theta), 0.04 * np.sin(t * PI), np.sin(theta)], axis=-1))
            arch = np.sin(PI * t) ** 0.75
            phase = rng.uniform(0, TAU)
            r = radius * 0.001 * rng.uniform(0.77, 1.29)
            angle = TAU * t * rng.uniform(0.81, 1.26) + phase
            p += right * (r * np.sin(angle))[:, None]
            p += n * (0.0029 * arch - 0.008 * (1 - t) ** 3 + 0.001 * rng.uniform(-3, 3) * t)[:, None]
            if coiled:
                p[:, 1] += r * np.cos(angle)
                p[:, 2] -= 0.005 * arch
                p[:, 1] -= 0.004 * t
            else:
                p[:, 1] += 0.005 * arch - 0.005 * t
                p[:, 2] -= 0.004 * arch
                if k % 2:
                    p = p[::-1].copy()
                    n = n[::-1].copy()
                    p[:, 1] += rng.uniform(0.002, 0.018) * t ** 2
                    p[:, 0] += 0.012 * np.sin(5 * t + 0.5 * k) * t
            width = rng.uniform(0.004, 0.0075) * (0.41 * (1 - t) + 0.76 * arch) + 0.00015
            width *= 1 - 0.64 * ease(0.58, 0.92, t)
            color = self.color * rng.uniform(0.72, 1.24)
            if self.index == 4:
                width *= 0.43
            self.lock(p, width, width * 0.74, n, color, facets=5, tex=0.061, soft=0.34)
            q = p + n * (width * 0.66 + 0.0016 * t)[:, None]
            self.strand(q, n, 0.00093, color * 1.16)
            q[:, 0] += t * 0.004 * np.sin(5 * t + 1.47 * k)
            q[:, 1] -= 0.007 * t ** 3
            self.strand(q + n * 0.0015, n, 0.00072, color * 1.24)
            q += right * (0.0034 * np.sin(t * 8 + phase))[:, None]
            self.strand(q + n * 0.0007, n, 0.00058, color * 0.97)


def groom(m, face):
    g = Groom(m, face)
    match face.index:
        case 0:
            g.coronet()
        case 1:
            g.cornrows()
        case 6:
            g.undercut()
        case _:
            g.crop()
    g.edge()
    return {
        'Hair': dict(map='groom.webp', normal='groom-n.webp', rough=FINISH[face.index][1], scale=1.05, double=True,
                     alpha=0.195)
    }
