"""Small deterministic light baker for the academy's static architecture.

Each façade receives a projected sun shadow and sky visibility integrated
over a Fibonacci hemisphere. The packer quantises and differences position,
UV and lighting streams independently. No runtime light baking is needed.
"""

import gzip
import struct
from math import sqrt, sin, cos

import numpy as np
from numba import njit

from range import SUN


class Model:
    def __init__(self):
        self.xyz = []
        self.uv = []
        self.style = []
        self.faces = []
        self.tint = []
        self.detail = False
        self.chimneys = []

    def face(self, points, material, uv, tint=1.0):
        count = len(points)
        assert count in (3, 4) and len(uv) == count
        i = len(self.xyz)
        self.xyz.extend(points)
        self.uv.extend(uv)
        self.tint.extend([tint] * count)
        flags = material + (16 if count == 4 else 0) + (32 if self.detail else 0)
        self.style.append(flags)
        self.faces.append((i, i + 1, i + 2))
        if count == 4:
            self.faces.append((i, i + 2, i + 3))


@njit(cache=True)
def zpass(screen, faces, size):
    depth = np.full((size, size), -10000.0, dtype=np.float32)
    for i in range(faces.shape[0]):
        a, b, c = faces[i]
        ax, ay, az = screen[a]
        bx, by, bz = screen[b]
        cx, cy, cz = screen[c]
        x0, y0 = int(np.ceil(min(ax, bx, cx))), int(np.ceil(min(ay, by, cy)))
        x1, y1 = int(np.floor(max(ax, bx, cx))), int(np.floor(max(ay, by, cy)))
        dx1, dy1 = bx - ax, by - ay
        dx2, dy2 = cx - ax, cy - ay
        det = dx1 * dy2 - dy1 * dx2
        if abs(det) < 1.0e-5:
            continue
        for y in range(y0, y1 + 1):
            dy = y - ay
            for x in range(x0, x1 + 1):
                dx = x - ax
                u = (dx * dy2 - dy * dx2) / det
                v = (dy * dx1 - dx * dy1) / det
                if u >= 0.0 and v >= 0.0 and u + v <= 1.0:
                    z = az + u * (bz - az) + v * (cz - az)
                    if z > depth[y, x]:
                        depth[y, x] = z
    return depth


def exposure(direction, verts, probe, faces, size):
    normal = np.asarray(direction, dtype='f')
    normal /= np.linalg.norm(normal)
    tangent = np.array((-normal[2], 0.0, normal[0]), dtype='f')
    tangent /= np.linalg.norm(tangent)
    vertical = np.cross(tangent, normal)
    axes = np.stack([tangent, vertical, normal], axis=-1)
    screen = verts @ axes
    sample = probe @ axes
    low = screen[:, :2].min(axis=0)
    high = screen[:, :2].max(axis=0)
    scale = (size - 12) / np.maximum(high - low, 0.01)
    screen[:, :2] = (screen[:, :2] - low) * scale + 5.0
    sample[:, :2] = (sample[:, :2] - low) * scale + 5.0
    depths = zpass(screen, faces, size)
    x = np.clip(np.rint(sample[:, 0]).astype(int), 0, size - 1)
    y = np.clip(np.rint(sample[:, 1]).astype(int), 0, size - 1)
    tol = 0.35 / np.min(scale)
    return depths[y, x] <= sample[:, 2] + tol


def bake(model, quality):
    xyz = np.asarray(model.xyz, dtype='f')
    uv = np.asarray(model.uv, dtype='f')
    faces = np.asarray(model.faces, dtype=np.int32)
    style = np.asarray(model.style, dtype=np.uint8)
    tint = np.asarray(model.tint, dtype='f')[:, None]
    counts = (3 + ((style >> 4) & 1)).astype(np.int32)
    starts = counts.cumsum() - counts
    a = xyz[starts]
    b = xyz[starts + 1]
    c = xyz[starts + 2]
    d = xyz[starts + counts - 1]
    n = np.cross(b - a, d - a)
    n /= np.maximum(0.00001, np.linalg.norm(n, axis=1, keepdims=True))
    center = (a + b + c + d) * 0.25
    normal = np.repeat(n, counts, axis=0)
    inward = np.repeat(center, counts, axis=0) - xyz
    inward *= np.minimum(0.22, 0.22 / np.maximum(0.001, np.linalg.norm(inward, axis=1, keepdims=True)))
    probe = xyz + 0.12 * normal + inward
    sun = np.asarray(SUN, dtype='f')
    sun /= np.linalg.norm(sun)
    sunlit = exposure(sun, xyz, probe, faces, 4096 if quality > 8 else 2048).astype('f')
    direct = np.maximum(0.0, normal @ sun) * sunlit
    ao = np.zeros(len(xyz), dtype='f')
    total = np.zeros_like(ao)
    for i in range(quality):
        theta = i * 2.399963
        y = (i + 0.35) / quality
        a = sqrt(1.0 - y * y)
        light = (cos(theta) * a, y, sin(theta) * a)
        hits = exposure(light, xyz, probe, faces, 1536 if quality > 8 else 1024)
        intensity = np.maximum(0.0, normal @ np.asarray(light, dtype='f'))
        ao += hits * intensity
        total += intensity
    ao = (ao + 0.14) / (total + 0.21)
    # The sunset is behind this silhouette. A broad patch of warm sky
    # reflected off the clouds catches the exposed stone and steeple edges.
    h = np.clip((xyz[:, 1] + 122.0) / 131.0, 0.0, 1.0)
    warmth = np.maximum(0.0, normal[:, 0] * 0.82 + normal[:, 1] * 0.58 + normal[:, 2] * 0.105)
    sky = (0.095 + 0.905 * ao) * (0.73 + 0.27 * normal[:, 1])
    light = sky[:, None] * np.array([0.288, 0.386, 0.538])
    light += (direct + 0.52 * warmth * ao)[:, None] * np.array([2.0, 1.185, 0.525])
    light += (h * ao * (0.43 + np.clip(normal[:, 1], 0.0, 1.0)))[:, None] * np.array([0.271, 0.117, 0.032])
    light += np.maximum(0.0, 0.46 - normal[:, 1])[:, None] * np.array([0.037, 0.025, 0.021])
    light *= tint
    # No allowed camera lies farther than 95 m from the origin. Drop only
    # surfaces definitely back-facing in every playable view. Keep them in
    # the occlusion pass above so window hoods and arches remain grounded.
    visible = np.sum(center * n, axis=1) < 95.0
    order = np.argsort((style >> 5), kind='stable')
    order = order[visible[order]]
    styles = style[order]
    lengths = counts[order]
    allIndices = starts[order][:, None] + np.arange(4)[None, :]
    indices = allIndices[np.arange(4)[None, :] < lengths[:, None]]
    color = np.uint8(np.sqrt(np.clip(light[indices] / 2.75, 0.0, 1.0)) * 255.0 + 0.5)
    values = np.concatenate([xyz[indices] * 64.0, uv[indices] * 128.0], axis=-1)
    assert np.max(abs(values)) < 32766.0, np.max(abs(values), axis=0)
    quantised = np.rint(values).astype('<i2')
    quantised[1:] = np.diff(quantised, axis=0)
    packed = struct.pack('<III', len(order), len(indices), int((lengths - 2).sum()))
    packed += styles.tobytes() + color.T.copy().tobytes() + quantised.T.copy().tobytes()
    print(f"{len(xyz):7d} corners, {len(indices):7d} packed, {(lengths - 2).sum():7d} triangles")
    return packed


def write(filepath, scenes, samples):
    packs = []
    for name, model in scenes.items():
        print(f"Baking {name}", flush=True)
        packs.append(bake(model, samples))
    chimneys = [p for model in scenes.values() for p in model.chimneys]
    data = struct.pack('<I', len(packs)) + b''.join(packs)
    data += struct.pack('<I', len(chimneys)) + np.rint(np.array(chimneys) * 32.0).astype('<i2').tobytes()
    filepath.write_bytes(gzip.compress(data, compresslevel=9, mtime=0))
    print('Packed', filepath, filepath.stat().st_size // 1024, 'KiB')
