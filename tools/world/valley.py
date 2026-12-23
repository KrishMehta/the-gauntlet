"""Sculpt the valley, terraces, watercourses and grove locations as one DEM.

The world grid concentrates samples around the playable region. Lighting,
steep-slope material changes, forest shadows and riverbanks share that grid.
Only the compressed baked assets are served to the browser.
"""

import argparse
import math
import os
import time

import numpy as np
from numba import njit, prange, set_num_threads
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
from scipy.interpolate import CubicSpline
from scipy.spatial import cKDTree

from range import HERE, PUBLIC, SUN, smooth, field, blur

RIVER = -274.0
GRID = 320
DEG = math.pi / 180.0


def axis(n):
    t = np.linspace(-1.0, 1.0, n, dtype='f')
    return t * (440.0 + 930.0 * t * t)


def watercourses(x, z, grain):
    # The river descends through the pass behind the castle, loops around the
    # eastern bastion, then winds south across the lower forest.
    controls = [
        (-1400.0, 210), (-1070, 186), (-892, 230), (-795, 149), (-721, 175), (-642, 135), (-534, 210), (-453, 155),
        (-386, 215), (-333, 257), (-271, 267), (-215, 275), (-173, 288), (-139, 249), (-104, 138), (-61, 105),
        (-16, 63), (21, 65), (93, 133), (147, 95), (211, 64), (246, 87), (272, 186), (311, 241), (360, 227),
        (417, 173), (485, 109), (598, 176), (682, 195), (746, 140), (807, 181), (916, 187), (1080, 256), (1400, 257)
    ]
    # Arc-length parameterisation rounds the inside of the hairpins without
    # tearing holes through a ridge as a projection onto z would. Record
    # the tangent of the nearest channel for the flowing water shader.
    xx, zz = np.broadcast_arrays(x, z)
    d = np.full(xx.shape, 226.0, dtype='f')
    flow = np.zeros(xx.shape + (2,), dtype='b')

    def stream(points, width):
        p = np.array(points)
        ds = np.linalg.norm(np.diff(p, axis=0), axis=1)
        curve = CubicSpline(np.r_[0.0, np.cumsum(ds)], p, bc_type='natural')
        t = np.arange(0.0, ds.sum() + 0.33, 0.66)
        mid = curve(t)
        current = curve(t, 1)
        current /= np.linalg.norm(current, axis=1, keepdims=True)
        if width is None:
            q = mid[:, 1]
            width = 16.8 + 2.7 * np.sin(q * 0.054) + 1.65 * np.cos(q * 0.027) + 2.8 * np.sin(q * 0.017 + 1.3)
            width += 6.5 * smooth(389.0, 685.0, np.abs(q))
        low = mid.min(axis=0) - 230.0
        high = mid.max(axis=0) + 230.0
        query = (xx >= low[0]) & (xx <= high[0]) & (zz >= low[1]) & (zz <= high[1])
        xyz = np.stack([xx[query], zz[query]], axis=-1)
        delta, indices = cKDTree(mid).query(xyz, workers=4)
        delta -= width if np.isscalar(width) else width[indices]
        closer = delta < d[query]
        d[query] = np.minimum(d[query], delta)
        values = flow[query]
        values[closer] = np.rint(127.0 * current[indices[closer]]).astype('b')
        flow[query] = values

    stream([(px, pz) for pz, px in controls], None)
    stream([(48, -154), (57, -129), (85, -112), (106, -87), (136, -102)], 5.6)
    stream([(312, -205), (294, -209), (270, -217)], 6.3)
    stream([(145, 278), (113, 259), (88, 246)], 5.5)
    for px, pz, rx, rz in [
        (47, -154, 17, 12), (311, -205, 12, 20), (145, 278, 18, 16), (110, 101, 19, 12), (252, -327, 22, 16)
    ]:
        d = np.minimum(d, (np.sqrt(((x - px) / rx) ** 2 + ((z - pz) / rz) ** 2) - 1.0) * 15.0)
    d += grain * 1.09
    return d, flow


def construct(n):
    rng = np.random.default_rng(32409)
    a = axis(n)
    x, z = a[None, :], a[:, None]
    shape = (n, n)

    def f(scale):
        return field(rng, shape, n * scale / 2200)

    major = f(186)
    medium = f(62)
    minor = f(24)
    grain = 0.52 * f(9) + 0.31 * f(3) + 0.18 * rng.standard_normal(shape, dtype='f')
    water, _ = watercourses(x, z, minor + 0.5 * grain)
    rangeXZ = np.sqrt(x * x + z * z)
    # Two layers of foothills break the foot of the alpine range into
    # contrasting silhouettes and leave a light channel over the castle.
    xx = x + major * 28.0 + medium * 11.0 + minor * 3.0
    zz = z + f(137) * 27.0 + f(58) * 12.0 + f(17) * 3.0
    az = (np.arctan2(xx, -zz) / DEG) % 360.0
    r = np.sqrt(xx * xx + zz * zz)

    def ring(points):
        indices, values = zip(*points)
        return CubicSpline(indices, values, bc_type='periodic')(az).astype('f')

    silhouette = ring(
        [
            (0, -16), (13, -54), (27, -88), (40, -91), (55, -26), (72, 80), (98, 89), (120, 15), (143, 37),
            (160, 13), (180, -32), (194, -17), (217, 95), (245, 10), (267, 105), (295, 82), (323, 130), (346, 104),
            (360, -16)
        ]
    )
    high = ring(
        [
            (0, 65), (15, 14), (40, -23), (60, 34), (82, 120), (110, 149), (144, 31), (178, 48), (206, 109),
            (230, 128), (273, 202), (307, 143), (330, 84), (360, 65)
        ]
    )
    ridge = ring(
        [
            (0, 547), (45, 680), (88, 505), (118, 521), (150, 702), (175, 680), (220, 498), (270, 456), (309, 618),
            (332, 426), (360, 547)
        ]
    )
    broad = np.maximum(silhouette - (np.abs(r - ridge) / 345.0) ** 1.28 * 384.0,
                       high - (np.abs(r - 963.0 - 57.0 * np.sin(az * 0.084)) / 277.0) ** 1.4 * 318.0)
    # Broken ridges, talus and rougher rocky strata.
    noise = 33.0 * major + 12.0 * medium + 5.5 * minor + 2.0 * grain
    ridgelets = 6.0 * (1.0 - np.abs(f(18))) + 2.8 * (1.0 - np.abs(f(7)))
    foothills = broad + noise + ridgelets
    floor = -252.0 + 7.5 * major + 5.0 * medium + 3.0 * minor + 0.93 * grain
    floor += np.clip((-x - 18.0) / 160.0, 0.0, 1.0) * 83.0
    floor += np.exp(-((x - 227.0) ** 2 + (z - 89.0) ** 2) / 18050.0) * 61.0
    floor += np.exp(-((x - 14.0) ** 2 + (z - 266.0) ** 2) / 14200.0) * 72.0
    h = floor + np.maximum(0.0, foothills - floor) * smooth(180.0, 474.0, rangeXZ)
    # Incise a channel down to the flood plain. A lower distant pass along
    # the watercourse makes the river's route legible from the training wall.
    incision = smooth(30.0, 180.0, water)
    runoff = 1.0 - smooth(705.0, 995.0, rangeXZ)
    h -= np.maximum(0.0, h - floor) * (1.0 - incision) * runoff
    # Main fortress rock: broad top bench, lower court, rain-cut basalt apron.
    cosa, sina = np.cos(20 * DEG), np.sin(20 * DEG)
    u = ((x - 175.0) * cosa + (z + 220.0) * sina).astype('f')
    v = (-(x - 175.0) * sina + (z + 220.0) * cosa).astype('f')
    irregular = 3.0 * medium + 2.2 * minor + 1.3 * grain
    outcrop = (np.sqrt(((u - 1.0) / 81.0) ** 2 + ((v + 3.0) / 52.0) ** 2) - 1.0) * 62.0 + irregular
    lower = (np.sqrt(((u + 5.0) / 75.0) ** 2 + ((v - 23.0) / 33.0) ** 2) - 1.0) * 50.0 + irregular
    mesa = np.minimum(outcrop, lower)
    apron = np.maximum(0.0, mesa)
    ledge = -105.0 - smooth(-13.0, 8.0, outcrop) * 18.0 - smooth(1.5, 17.0, apron) * 72.0 - apron * 1.27
    ledge += np.clip(irregular * 0.78, -6.0, 1.0)
    # Protect the upper and lower foundations from the underlying hillside.
    h -= np.maximum(0.0, h + 143.0) * (1.0 - smooth(1.0, 30.0, mesa))
    h = np.maximum(h, ledge)
    # Buttresses for the two large bridges, outer watch towers, and the
    # outlying settlement. Soft shoulders prevent circular terrace outlines.
    pads = [
        (376.0, -140.0, 55.0, 50.0, -109.0), (30.0, -209.0, 51.0, 42.0, -126.0), (140.0, 332.0, 67.0, 50.0, -117.0),
        (290.0, 186.0, 60.0, 47.0, -158.0), (295.0, -440.0, 42.0, 41.0, -128.0), (-18.0, -365.0, 36.0, 33.0, -84.0)
    ]
    exclusion = 1.0 - smooth(0.0, 15.0, mesa)
    for cx, cz, rx, rz, top in pads:
        sd = (np.hypot((x - cx) / rx, (z - cz) / rz) - 1.0) * 42.0 + irregular * 2.0
        table = top + np.minimum(irregular * 1.44, 1.0) - np.maximum(0.0, sd) * 1.38 - smooth(-5.0, 34.0, sd) * 75.0
        h = np.maximum(table, h - (1.0 - smooth(-8.0, 22.0, sd)) * np.maximum(0.0, h - top + 8.0))
        exclusion = np.maximum(exclusion, 1.0 - smooth(-12.0, 5.0, sd))
    # The lips of three natural falls. Their curtain meshes follow the
    # crags from these spill points into the pools carved below.
    lips = [
        (44.0, -169.0, 0.18, 0.984, -116.0), (326.0, -218.0, -0.77, 0.638, -86.0),
        (146.0, 295.0, -0.06, -0.998, -119.0)
    ]
    for px, pz, dx, dz, elev in lips:
        front = (x - px) * dx + (z - pz) * dz
        lateral = (x - px) * dz - (z - pz) * dx
        dist = np.maximum(front, -front - 57.0)
        bound = np.maximum(np.abs(lateral) - 22.0, dist + 7.0) + 0.7 * irregular
        face = elev - 9.0 * np.maximum(0.0, dist) - np.maximum(0.0, bound) * 1.44 + grain * 2.0
        face -= smooth(5.0, 25.0, bound) * 127.0
        trough = smooth(13.0, 6.0, np.abs(lateral)) * smooth(-32.0, -8.0, front) * smooth(53.0, 27.0, front)
        h = np.maximum(face, h - np.maximum(0.0, h - elev + 148.0) * trough)
        exclusion = np.maximum(exclusion, trough)
    # Banks intersect the river plane. Blend them with a continuous gravel
    # and grass strip, rather than stretching a painted strip over terrain.
    bank = RIVER + np.minimum(3.5, water * 0.46) + np.minimum(0.0, water * 0.28)
    strength = smooth(-1.0, 26.0, water)
    h = bank + (h - bank) * (1.0 - runoff * (1.0 - strength))
    headrace = np.zeros_like(h)
    for px, pz, dx, dz, elev in lips:
        front = (x - px) * dx + (z - pz) * dz
        lateral = (x - px) * dz - (z - pz) * dx
        trough = np.maximum(np.abs(lateral) - 9.0, 0.0)
        spill = front + 0.031 * trough ** 2 + irregular * 0.23 * smooth(4.0, 15.0, np.abs(lateral))
        body = elev - 0.85 * grain - 20.8 * np.maximum(0.0, spill) - 1.3 * trough
        body -= np.maximum(0.0, np.abs(lateral) + 0.21 * irregular - 15.0) * 6.6
        body -= np.maximum(0.0, -front - 37.0) * 7.6
        h = np.maximum(h, body)
        exclusion = np.maximum(exclusion, smooth(elev - 40.0, elev - 2.0, body))
        headrace = np.maximum(headrace, smooth(RIVER + 3.0, elev - 66.0, body))
    # Cut the paved wards into the top bench and leave a lower revetment
    # beneath the barbican. None of the inner roofs may intersect the rock.
    paved = ((u + 1.0) / 81.0) ** 4 + ((v - 2.0) / 53.0) ** 4
    h -= np.maximum(0.0, h + 119.0) * (1.0 - smooth(0.78, 1.32, paved))
    skirt = (np.hypot((u + 4.0) / 92.0, (v - 19.0) / 61.0) - 1.0) * 62.0 + irregular
    support = -137.0 + np.minimum(irregular, 2.0) - 3.3 * np.maximum(0.0, skirt)
    h = np.maximum(h, support)
    exclusion = np.maximum(exclusion, 1.0 - smooth(-4.0, 10.0, skirt))
    from academy import LOWER_WARD, loop

    # Keep a narrow strip of bedrock under the lower ward. Use the same
    # outline as the wall builder to avoid any unsupported parapets.
    edge = np.full_like(h, -2000.0)
    for (ax, az), (bx, bz) in loop(LOWER_WARD):
        dx, dz = bx - ax, bz - az
        edge = np.maximum(edge, ((v - az) * dx - (u - ax) * dz) / math.hypot(dx, dz))
    seat = -139.0 + np.minimum(irregular * 0.8, 2.0) - 6.8 * np.maximum(0.0, edge - 3.0)
    seat -= smooth(4.0, 15.0, edge) * 91.0 + 143.0 * (1.0 - smooth(0.0, 5.0, water))
    # Small keeps stand on irregular shelves extending below their curtain
    # walls. The shoulders recede steeply before reaching the water.
    for cx, cz, angle, y in [
        (30.0, -209.0, -15.0, -125.0), (140.0, 332.0, 152.0, -119.0), (295.0, -440.0, 23.0, -120.0)
    ]:
        ca, sa = np.cos(angle * DEG), np.sin(angle * DEG)
        u = ((x - cx) * ca + (z - cz) * sa).astype('f')
        v = (-(x - cx) * sa + (z - cz) * ca).astype('f')
        outside = np.hypot(np.maximum(0.0, np.abs(u) - 21.0), np.maximum(0.0, np.abs(v) - 13.0))
        base = y + np.minimum(irregular * 0.68, 0.7) - 5.4 * np.maximum(0.0, outside - 13.0 + 0.51 * irregular)
        base -= smooth(20.0, 32.0, outside) * 98.0
        h = np.maximum(h, base)
        exclusion = np.maximum(exclusion, 1.0 - smooth(5.0, 15.0, outside))
    # Preserve the river all the way past the foot of the keep. A larger
    # apron would otherwise dam it and bury the eastern plunge pool.
    cut = runoff * (1.0 - smooth(0.0, 24.0, water)) * (1.0 - headrace)
    h = np.maximum(seat, h - np.maximum(0.0, h - bank) * cut)
    h -= np.maximum(0.0, h + 235.0) * smooth(1040.0, 1310.0, rangeXZ)
    h = h.astype('f')
    return h, water, exclusion, major, medium, minor, grain


def coord_to_uv(a):
    # Solve x = 440 t + 930 t^3 with four Newton steps.
    t = np.clip(a / 800.0, -1.0, 1.0)
    for _ in range(5):
        t -= (t * (440.0 + 930.0 * t * t) - a) / (440.0 + 2790.0 * t * t)
    return 0.5 + 0.5 * t


@njit(cache=True, parallel=True)
def sunlight(h, ordinates, lookup):
    shadow = np.empty_like(h)
    size = len(ordinates)
    for j in prange(size):
        for i in range(size):
            x = ordinates[i]
            z = ordinates[j]
            base = h[j, i] + 1.1
            t = 3.4
            occlusion = -1.0
            while t < 1500.0:
                wx = x + t * SUN[0]
                wz = z + t * SUN[2]
                if wx > 1369.0 or wz < -1369.0:
                    break
                u = lookup[int((wx + 1370.0) * 10.0)]
                v = lookup[int((wz + 1370.0) * 10.0)]
                sx = int(u)
                sz = int(v)
                a = u - sx
                b = v - sz
                lo = h[sz, sx] * (1.0 - a) + a * h[sz, sx + 1]
                hi = h[sz + 1, sx] * (1.0 - a) + a * h[sz + 1, sx + 1]
                height = (lo + b * (hi - lo)) - (base + SUN[1] * t)
                occlusion = max(occlusion, height / (1.6 + 0.012 * t))
                if occlusion > 1.0:
                    break
                t += 3.0 + 0.08 * t
            shadow[j, i] = max(0.0, min(1.0, 0.5 - 0.5 * occlusion))
    return shadow


def samples(data, u, v):
    return ndi.map_coordinates(data, (v * (len(data) - 1), u * (len(data) - 1)), order=1, mode='nearest')


def architecture(h):
    # Project the architectural mesh, including openings under each viaduct,
    # into light space. The same sun and azimuth are used in the stone bake.
    from academy import wards
    from oven import exposure

    xyz = []
    faces = []
    for model in wards().values():
        faces.extend(np.asarray(model.faces, dtype=np.int32) + len(xyz))
        xyz.extend(model.xyz)
    points = np.asarray(xyz, dtype='f')
    faces = np.asarray(faces, dtype=np.int32)
    a = axis(len(h))
    x, z = np.meshgrid(a, a)
    probe = np.stack([x, h + 0.57, z], axis=-1).reshape((-1, 3))
    sun = exposure(SUN, points, probe, faces, 3072).reshape(h.shape)
    return ndi.gaussian_filter(sun.astype('f'), 0.53)


def groves(n, h, treeMask, light, grain):
    rng = np.random.default_rng(6008)
    # Randomly jitter a regular grid, then reject points near the river,
    # barren slopes, buildings and upper reaches above the tree line.
    cells = np.arange(-1115.0, 1116.0, 3.08, dtype='f')
    x, z = np.meshgrid(cells, cells)
    x = x.ravel() + rng.uniform(-1.41, 1.41, x.size)
    z = z.ravel() + rng.uniform(-1.41, 1.41, z.size)
    u, v = coord_to_uv(x), coord_to_uv(z)
    density = samples(treeMask, u, v)
    desired = density > rng.uniform(0.0, 1.0, x.size)
    u, v, x, z = [k[desired] for k in (u, v, x, z)]
    power = samples(light, u, v)
    count = len(u)
    heights = rng.uniform(6.7, 16.8, count) * (1.0 + 0.14 * samples(grain, u, v))
    species = (rng.uniform(0.0, 1.0, count) * 7.999).astype(int)
    # Compact per-tree pack. Elevation is sampled against the active render
    # mesh at runtime, so foliage stays anchored on every geometry level.
    rows = np.stack(
        [
            u * 65535.0,
            v * 65535.0,
            np.clip(heights * 32.0, 1.0, 65535.0),
            (np.clip(power * 255.0, 0.0, 255.0).astype(int) << 8) + species
        ],
        axis=-1
    )
    np.rint(rows).astype('<u2').tofile(PUBLIC / 'groves.bin')
    print('Trees', count, flush=True)
    # Approximate canopy shadow and soil darkening at the base of each pine.
    canopy = np.zeros_like(h)
    projected = np.zeros_like(h)
    for i in range(12):
        reach = i * heights * 0.18
        uu = coord_to_uv(x - reach * SUN[0])
        vv = coord_to_uv(z - reach * SUN[2])
        j = np.rint(vv * (n - 1)).astype(int)
        k = np.rint(uu * (n - 1)).astype(int)
        if i == 0:
            np.add.at(canopy, (j, k), 1.0)
        np.add.at(projected, (j, k), (0.2 + 0.8 * power) * (1.0 - i / 17.0))
    cloud = ndi.gaussian_filter(canopy, n * 0.00115)
    cast = ndi.gaussian_filter(projected, n * 0.00075)
    return np.exp(-np.minimum(1.6, cloud * (n / 520.0) ** 2 + cast * (n / 1410.0) ** 2))


def shade(data):
    h, water, exclusion, major, medium, minor, grain = data
    n = len(h)
    a = axis(n)
    slopeZ, slopeX = np.gradient(h, a, a)
    up = 1.0 / np.sqrt(1.0 + slopeX * slopeX + slopeZ * slopeZ)
    lambert = np.clip(up * (-SUN[0] * slopeX + SUN[1] - SUN[2] * slopeZ), 0.0, 1.0)
    lookup = coord_to_uv(np.linspace(-1370.0, 1370.0, 27401)).astype('f') * 1023.0
    coarse = ndi.zoom(h, 1024.0 / n, order=1)
    small = sunlight(coarse, axis(1024), lookup) * architecture(coarse)
    visibility = ndi.zoom(ndi.gaussian_filter(small, 0.85), n / 1024.0, order=1)
    curvature = np.clip((h - blur(h, n * 0.009)) / 12.0, -1.0, 1.0)
    detail = np.clip((h - blur(h, n * 0.0017)) * 0.49, -1.0, 1.0)
    ao = np.clip(0.78 + 0.22 * curvature + 0.16 * detail, 0.17, 1.1)

    def pack(channel):
        resolved = ndi.zoom(channel, (GRID + 1) / n, order=1, mode='nearest')
        return np.clip(np.rint(255.0 * resolved), 0, 255).astype('u1')

    incident = np.stack([pack(visibility), pack(blur(ao, n * 0.0014)), pack(up)], axis=-1)
    grid = axis(GRID + 1)
    d, flow = watercourses(grid[None, :], grid[:, None], 0.0)
    channel = d < 28.0
    records = np.empty(channel.sum(), dtype=[('x', '<u2'), ('z', '<u2'), ('flow', 'i1', 2)])
    records['z'], records['x'] = np.nonzero(channel)
    records['flow'] = flow[channel]
    (PUBLIC / 'insolation.bin').write_bytes(incident.tobytes() + records.tobytes())
    soil = smooth(0.41, 0.82, up + minor * 0.10 + grain * 0.16)
    shade = smooth(0.0, 9.0, water)
    grass = soil * shade
    seedbeds = smooth(-1.65, 0.6, 0.8 * minor + 0.73 * medium + 0.55 * major)
    extent = np.hypot(a[None, :], a[:, None])
    treeMask = grass * (1.0 - exclusion) * smooth(290.0, 64.0, h)
    treeMask *= smooth(1030.0, 742.0, extent) * (0.36 + 0.90 * seedbeds)
    treeMask *= 1.0 - smooth(330.0, 920.0, extent) * 0.55
    canopy = groves(n, h, treeMask, visibility, grain)
    bands = 0.5 + 0.5 * np.sin(0.75 * h + 0.61 * minor + 0.33 * grain)
    mineral = np.clip(0.93 + 0.12 * minor + 0.18 * grain + 0.09 * medium + 0.14 * detail + 0.11 * bands, 0.25, 1.47)
    plants = np.clip((0.89 + 0.12 * medium + 0.19 * minor + 0.22 * grain) * canopy, 0.13, 1.36)
    edge = 1.0 - smooth(-1.0, 4.0, water)
    rgb = []
    for k in range(3):
        albedo = grass * plants * (0.125, 0.151, 0.071)[k]
        albedo += (1.0 - grass) * mineral * (0.19, 0.174, 0.155)[k]
        albedo *= 1.0 - 0.24 * edge
        diffuse = lambert * visibility * (1.61, 0.94, 0.45)[k]
        ambient = ao * (0.24 + 0.76 * up) * (0.216, 0.326, 0.487)[k]
        radiance = albedo * (diffuse + ambient)
        rgb.append(np.uint8(255.0 * np.sqrt(np.clip(radiance / 0.95, 0.0, 1.0)) + 0.5))
    return Image.fromarray(np.stack(rgb, axis=-1))


def bake(n):
    set_num_threads(min(4, os.cpu_count() or 1))
    start = time.time()
    data = construct(n)
    print('Sculpted', time.time() - start, flush=True)
    h = data[0]
    geometry = ndi.zoom(h, (GRID + 1) / n, order=1, mode='nearest')
    np.rint(geometry * 32.0).astype('<i2').tofile(PUBLIC / 'valley.bin')
    image = shade(data)
    print('Shaded', time.time() - start, flush=True)
    image.save(PUBLIC / 'strata.webp', method=5, quality=90)
    image.resize((1024, 1024), Image.Resampling.LANCZOS).save(PUBLIC / 'slopes.webp', method=5, quality=92)
    print('Baked', time.time() - start, flush=True)
    # Plan view for placement of terraces, bridges, waterfalls and outposts.
    uv = coord_to_uv(np.arange(-600.0, 600.0) / 1.4)
    u, v = np.meshgrid(uv, uv)
    plan = np.stack([samples(np.asarray(image)[:, :, k], u, v) for k in range(3)], axis=-1)
    plan[samples(h, u, v) < RIVER] = [51, 137, 162]
    top = Image.fromarray(plan)
    draw = ImageDraw.Draw(top)
    for x in range(-400, 401, 50):
        for z in range(-400, 401, 50):
            y = samples(h, np.array([coord_to_uv(x)]), np.array([coord_to_uv(z)]))[0]
            draw.text((600 + x * 1.4, 600 + z * 1.4), f'{y:.0f}', fill='white')
    top.save(HERE / 'plan.png')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--size', type=int, default=2304)
    bake(parser.parse_args().size)
