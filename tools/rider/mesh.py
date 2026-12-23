"""A small surface modeller for the rider's leatherwork, hair, skin and hardware.

All dimensions are metres. Bind pose axes match the game: +Y up, +Z toward
the camera, +X toward the rider's right. A patch is a grid of cross sections
with a skin weight function and texture coordinates in the uniform atlas.
"""

from __future__ import annotations

import json
import math
import os
import subprocess
from functools import lru_cache

import numpy as np
from numba import njit
from scipy.interpolate import CubicSpline, PchipInterpolator

from reference import ROOT, CACHE, OUT

PI = math.pi
TAU = math.tau
V = np.asarray
X, Y, Z = np.eye(3)


def mag(v):
    return np.linalg.norm(v, axis=-1)


def unit(v):
    return v / np.maximum(1e-12, mag(v)[..., None])


def mix(a, b, t):
    return a + (b - a) * t


def ease(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def turn(axis, angle):
    from scipy.spatial.transform import Rotation

    return Rotation.from_rotvec(unit(axis) * angle).as_matrix()


def curve(keys, t, monotonic=False):
    u = np.linspace(0, 1, len(keys))
    return (PchipInterpolator if monotonic else CubicSpline)(u, keys)(t)


def perp(direction, guide):
    return unit(guide - direction * np.sum(direction * guide, axis=-1, keepdims=True))


def axis_frame(origin, tip, broad=X):
    """Build an orthonormal rest frame with Y along the length of a limb."""
    y = unit(V(tip) - V(origin))
    x = perp(y, broad)
    z = np.cross(x, y)
    return np.stack([x, y, z], axis=-1)


@lru_cache(maxsize=512)
def pigment(name: str):
    color = np.array(list(bytes.fromhex(name.replace('#', ''))), dtype=float) / 255.0
    return np.where(color < 0.04045, color / 12.92, ((color + 0.055) / 1.055) ** 2.4)


def tint(value):
    if isinstance(value, str):
        return pigment(value)
    return V(value, dtype=float)


def patch(slot):
    """Local coordinates of a skin swatch on the matte island."""
    y = (slot // 2) * 512 // 3
    return slot % 2 * 256, y, 256, (slot // 2 + 1) * 512 // 3 - y


def tile(name, u, v):
    """Address an island of the leather, fabric and metalworking atlas."""
    ink = name.startswith('ink')
    x, y, w, h = REGIONS['matte' if ink else name]
    if ink or name == 'matte':
        dx, dy, w, h = patch(int(name[3:]) - 5 if ink else 0)
        x += dx
        y += dy
    pad = 3.0
    return np.stack([(x + pad + (w - 2 * pad) * u) / 2048.0, (y + pad + (h - 2 * pad) * v) / 2048.0], axis=-1)


REGIONS = {
    'hide': (0, 0, 1024, 1024),
    'wool': (1024, 0, 512, 512),
    'steel': (1536, 0, 512, 512),
    'matte': (1024, 512, 512, 512),
    'mail': (1536, 512, 512, 512),
    'belt': (0, 1024, 1024, 96),
    'welt': (0, 1120, 1024, 64),
    'gilt': (0, 1184, 1024, 128),
    'thread': (0, 1312, 1024, 48),
    'weave': (0, 1360, 1024, 192),
    'quilt': (0, 1552, 512, 496),
    'iron': (512, 1552, 512, 496),
    'sigil': (1024, 1024, 1024, 768),
    'scales': (1024, 1792, 1024, 256)
}


# Vertices are weighted in bind space before export. A bone may supply a scalar
# or a per-vertex weight field. We keep the four strongest influences.
def pack_weights(layout, points, weights):
    n = len(points)
    if callable(weights):
        weights = weights(points)
    if isinstance(weights, str):
        weights = {weights: 1.0}
    labels = np.asarray([layout.index(k) for k in weights], dtype=int)
    values = np.stack([np.broadcast_to(V(v).reshape(-1), (n,)) for v in weights.values()], axis=1)
    values = np.maximum(values, 0.0)
    if len(labels) > 4:
        order = np.argsort(-values, axis=1)[:, :4]
        values = np.take_along_axis(values, order, axis=1)
        joints = labels[order]
    else:
        joints = np.broadcast_to(labels, (n, len(labels)))
    fallback = np.sum(values, axis=1) < 0.001
    if np.any(fallback):
        values[fallback, 0] = 1
    values /= values.sum(1, keepdims=True)
    padding = ((0, 0), (0, 4 - joints.shape[1]))
    return np.pad(joints, padding), np.pad(values, padding)


def norms(p, tri):
    a, b, c = p[tri].transpose(1, 0, 2)
    normal = unit(np.cross(b - a, c - a))
    result = np.zeros_like(p)
    for i in range(3):
        np.add.at(result, tri[:, i], normal)
    return unit(result)


class Surface:
    def __init__(self, rig):
        self.rig = rig
        self.meshes = {}
        self.layer = 'Uniform'
        self.occlusion = True

    def append(self, points, indices, uv, weights, color='ffffff', normal=None, morphs=None, layer=None):
        p = V(points, dtype=float).reshape(-1, 3)
        idx = V(indices, dtype=int).reshape(-1, 3)
        tex = V(uv, dtype=float).reshape(-1, 2)
        assert np.isfinite(p).all() and len(tex) == len(p)
        if normal is None:
            normal = norms(p, idx)
        normal = V(normal, dtype=float).reshape(-1, 3)
        joints, influence = pack_weights(list(self.rig), p, weights)
        if callable(color):
            color = color(p)
        colors = np.broadcast_to(tint(color).reshape(-1, 3), p.shape).copy()
        record = {
            'POSITION': p,
            'NORMAL': normal,
            'TEXCOORD_0': tex,
            'JOINTS_0': joints,
            'WEIGHTS_0': influence,
            'COLOR_0': colors
        }
        if morphs:
            for key, value in morphs.items():
                record['morph:' + key] = V(value, dtype=float).reshape(-1, 3)
        self.meshes.setdefault(layer or self.layer, []).append((record, idx))

    def grid(self, points, weights, color='ffffff', mat='hide', uv=None,
             flip=False, closed=False, wrap=False, layer=None):
        points = V(points, dtype=float)
        h, w, _ = points.shape
        if uv is None:
            u, v = np.meshgrid(np.linspace(0, 1, w), np.linspace(0, 1, h))
            uv = tile(mat, u, v)
        i = (np.arange(h - 1)[:, None] * w + np.arange(w - 1)[None, :]).ravel()
        indices = np.stack(
            [np.stack([i, i + 1, i + w], axis=1), np.stack([i + 1, i + w + 1, i + w], axis=1)], axis=1
        ).reshape(-1, 3)
        if flip:
            indices = indices[:, ::-1]
        normal = norms(points.reshape(-1, 3), indices).reshape(h, w, 3)
        if closed:
            seam = unit(normal[:, 0] + normal[:, -1])
            normal[:, 0] = normal[:, -1] = seam
        if wrap:
            seam = unit(normal[0] + normal[-1])
            normal[0] = normal[-1] = seam
        self.append(points, indices, uv, weights, color, normal, layer=layer)

    def tube(self, points, radius, weights, color, mat='steel', n=6, axis=None, closed=False, uv=None, layer=None):
        p = V(points, dtype=float)
        r = np.broadcast_to(V(radius).reshape(-1), (len(p),))
        d = unit(np.gradient(p, axis=0))
        if closed:
            d[-1] = d[0] = unit(p[1] - p[-2])
        if axis is None:
            axis = np.eye(3)[np.argmin(np.abs(d).max(axis=0))]
        u = perp(d, V(axis))
        v = np.cross(u, d)
        a = np.linspace(0, TAU, n + 1)[None, :, None]
        q = p[:, None, :] + r[:, None, None] * (u[:, None, :] * np.sin(a) + v[:, None, :] * np.cos(a))
        self.grid(q, weights, color, mat, uv=uv, closed=True, wrap=closed, layer=layer)

    def loft(self, profile, weights, color, mat='hide', n=20, frame=None, offset=None, uv=None, layer=None):
        # [y, halfwidth, halfdepth, optional center x, optional center z]
        profile = V(profile, dtype=float)
        a = np.linspace(0, TAU, n + 1)
        h, b, d = profile[:, 0, None], profile[:, 1, None], profile[:, 2, None]
        px = profile[:, 3, None] if profile.shape[1] > 3 else 0.0
        pz = profile[:, 4, None] if profile.shape[1] > 4 else 0.0
        p = np.stack([px + b * np.sin(a), h + 0 * a, pz + d * np.cos(a)], axis=-1)
        if frame is not None:
            p = p @ frame.T
        if offset is not None:
            p += offset
        self.grid(p, weights, color, mat, closed=True, uv=uv, layer=layer)
        return p

    def rivet(self, center, outward, radius, weights, color, mat='steel', n=8, height=0.48):
        a = unit(V(outward, dtype=float))
        frame = axis_frame(np.zeros(3), a, np.eye(3)[np.argmin(np.abs(a))])
        self.loft(
            np.array(
                [[-0.20, 1, 1], [height * 0.52, 0.92, 0.92], [height, 0.49, 0.49], [height + 0.03, 0.01, 0.01]]
            )
            * radius,
            weights,
            color,
            mat,
            n=n,
            frame=frame,
            offset=center
        )

    def merged(self):
        for layer, items in self.meshes.items():
            faces = []
            cursor = 0
            attrs = {}
            keys = set(k for record, _ in items for k in record)
            for record, tri in items:
                faces.append(tri + cursor)
                cursor += len(record['POSITION'])
                for key in keys:
                    attrs.setdefault(key, []).append(
                        record[key] if key in record else np.zeros_like(record['POSITION'])
                    )
            yield layer, {k: np.concatenate(a) for k, a in sorted(attrs.items())}, np.concatenate(faces)

    def save(self, name, materials, nlight=52, resolution=1536):
        meshes = list(self.merged())
        if self.occlusion and os.getenv('QUICK') != '1':
            verts = []
            norms = []
            tris = []
            cursor = 0
            for _, record, indices in meshes:
                verts.append(record['POSITION'])
                norms.append(record['NORMAL'])
                tris.append(indices + cursor)
                cursor += len(record['POSITION'])
            allpoints, allnorms = np.concatenate(verts), np.concatenate(norms)
            ao = bake_ao(allpoints, allnorms, np.concatenate(tris), nlight, resolution)
            cursor = 0
            for layer, record, indices in meshes:
                n = len(record['POSITION'])
                strength = {'Eyes': 0.235, 'Brow': 0.22, 'Lashes': 0.25, 'Hair': 0.86, 'Face': 0.50}.get(layer, 0.9)
                record['COLOR_0'] *= 1 - strength + strength * ao[cursor : cursor + n, None]
                cursor += n
        glb = Glb(self.rig)
        for layer, record, indices in meshes:
            if layer == 'Face':
                from chart import unroll

                record['TEXCOORD_0'] = unroll(record['TEXCOORD_0'])
            optical = None
            if layer == 'Eyes' and 'morph:Portrait' in record:
                from chart import gaze_normals

                optical = gaze_normals(int(name.split('-')[1]), record)
            glb.geometry(layer, record, indices, materials[layer], optical)
            print(f'{name}/{layer}', len(record['POSITION']), 'vertices', len(indices), 'triangles')
        glb.write(name)


@njit(cache=True)
def _depth(pts, tri, buffer):
    for i in range(len(tri)):
        i0, i1, i2 = tri[i]
        x0, y0, z0 = pts[i0]
        x1, y1, z1 = pts[i1]
        x2, y2, z2 = pts[i2]
        x1 -= x0
        x2 -= x0
        y1 -= y0
        y2 -= y0
        z1 -= z0
        z2 -= z0
        det = x1 * y2 - x2 * y1
        if abs(det) < 0.000001:
            continue
        for y in range(
            max(0, math.ceil(y0 + min(0.0, y1, y2))), min(len(buffer), 1 + math.floor(y0 + max(0.0, y1, y2)))
        ):
            for x in range(
                max(0, math.ceil(x0 + min(0.0, x1, x2))), min(len(buffer), 1 + math.floor(x0 + max(0.0, x1, x2)))
            ):
                alpha = ((x - x0) * y2 - x2 * (y - y0)) / det
                beta = (x1 * (y - y0) - (x - x0) * y1) / det
                if alpha >= 0.0 and beta >= 0.0 and alpha + beta <= 1.0:
                    z = z0 + z1 * alpha + z2 * beta
                    if z > buffer[y, x]:
                        buffer[y, x] = z


def bake_ao(points, normal, tri, nlight, resolution):
    coverage = np.zeros(len(points))
    visible = np.zeros(len(points))
    for i in range(nlight):
        y = 2.0 * (i + 0.5) / nlight - 1.0
        r = np.sqrt(1.0 - y * y)
        a = i * PI * (3.0 - np.sqrt(5.0))
        front = V([np.cos(a) * r, y, np.sin(a) * r])
        right = unit(np.cross(Y, front))
        up = np.cross(front, right)
        frame = np.stack([right, up, front], axis=1)
        projected = points @ frame
        scale = (resolution - 6) / np.ptp(projected[:, :2], axis=0)
        projected[:, :2] = (projected[:, :2] - projected[:, :2].min(0)) * scale + 3.0
        depth = np.full((resolution, resolution), -100.0, dtype='f')
        _depth(projected, tri, depth)
        factor = np.clip(normal @ front, 0, 1)
        xi, yi = np.rint(projected[:, :2]).astype(int).T
        diff = depth[yi, xi] - projected[:, 2]
        bias = (0.8 / scale.min()) / np.maximum(0.22, factor)
        value = 1 - ease(bias, bias + 0.001, diff) * (1 - ease(0.04, 0.16, diff) * 0.55)
        coverage += factor
        visible += factor * value
    raw = visible / np.maximum(0.0001, coverage)
    raw[coverage < 1] = 1
    # Blur the samples over the actual surface, keeping authored seam splits.
    for _ in range(2):
        acc = np.zeros_like(raw)
        counts = np.zeros_like(raw)
        for j in range(3):
            index = tri[:, j]
            np.add.at(acc, index, raw[tri[:, (j + 1) % 3]] + raw[tri[:, (j + 2) % 3]])
            np.add.at(counts, index, 2.0)
        raw = mix(raw, acc / np.maximum(1, counts), 0.23)
    return np.clip(raw, 0.05, 1) ** 1.23


class Glb:
    def __init__(self, rig):
        self.data = bytearray()
        self.doc = {
            'asset': {'version': '2.0', 'generator': 'The Gauntlet, rider workshop'},
            'extensionsRequired': ['KHR_mesh_quantization', 'EXT_meshopt_compression'],
            'extensionsUsed': ['KHR_mesh_quantization', 'EXT_meshopt_compression'],
            'scene': 0,
            'scenes': [{'nodes': []}],
            'nodes': [],
            'meshes': [],
            'skins': [],
            'materials': [],
            'images': [],
            'textures': [],
            'buffers': [],
            'bufferViews': [],
            'accessors': []
        }
        self.root = self.doc['scenes'][0]['nodes']
        matrices = []
        for name, (parent, origin) in rig.items():
            node = {
                'name': name,
                'translation': list(np.round(V(origin) - V(rig[parent][1] if parent else [0.0, 0.0, 0.0]), 7))
            }
            if parent is None:
                self.root.append(len(self.doc['nodes']))
            else:
                self.doc['nodes'][list(rig).index(parent)].setdefault('children', []).append(len(self.doc['nodes']))
            self.doc['nodes'].append(node)
            matrix = np.eye(4)
            matrix[3, :3] = -V(origin)
            matrices.append(matrix.ravel())
        joints = list(range(len(matrices)))
        accessor = self.access(np.array(matrices, dtype='<f4'), 'MAT4')
        self.doc['skins'].append({'joints': joints, 'inverseBindMatrices': accessor, 'skeleton': 0})

    def access(self, array, kind, normalized=False, take_min=False, indices=False):
        a = V(array)
        if a.ndim == 1:
            a = a[:, None]
        i = len(self.doc['bufferViews'])
        component = {'uint8': 5121, 'int8': 5120, 'uint16': 5123, 'uint32': 5125, 'float32': 5126}[str(a.dtype)]
        item = {'bufferView': i, 'componentType': component, 'count': len(a), 'type': kind}
        if normalized:
            item['normalized'] = True
        if take_min:
            item['min'] = a.min(0).tolist()
            item['max'] = a.max(0).tolist()
        if not indices and a.dtype.itemsize * a.shape[1] % 4:
            a = np.pad(a, ((0, 0), (0, (4 - a.dtype.itemsize * a.shape[1] % 4) // a.dtype.itemsize)))
        view = {'buffer': 0, 'byteOffset': len(self.data), 'byteLength': a.nbytes}
        if indices:
            view['target'] = 34963
        elif kind != 'MAT4':
            view['target'] = 34962
            view['byteStride'] = a.dtype.itemsize * a.shape[1]
        self.doc['bufferViews'].append(view)
        self.doc['accessors'].append(item)
        self.data.extend(a.tobytes())
        while len(self.data) % 4:
            self.data.append(0)
        return i

    def texture(self, name):
        item = {'uri': name}
        images = self.doc['images']
        if item in images:
            return {'index': images.index(item)}
        images.append(item)
        texture = {'source': len(images) - 1}
        if name.endswith('.webp'):
            texture = {'extensions': {'EXT_texture_webp': texture}}
            for field in ['extensionsRequired', 'extensionsUsed']:
                if 'EXT_texture_webp' not in self.doc[field]:
                    self.doc[field].append('EXT_texture_webp')
        self.doc['textures'].append(texture)
        return {'index': len(images) - 1}

    def geometry(self, name, record, indices, mat, optical=None):
        attrs = {}
        targets = []
        names = []
        # Reflections on the corneal bulge, lips and upper lids move with
        # the expression. Add the change in surface normal to the artist's
        # smooth base normals so the UV seams stay invisible.
        expression = name in ('Eyes', 'Face')
        if expression:
            p = record['POSITION']
            base = norms(p, indices)
            if mat.get('smiling_normals'):
                raised = norms(p + record['morph:Smile'], indices)
                record['NORMAL'] = unit(record['NORMAL'] + base - raised)
        for key, a in record.items():
            if key.startswith('morph:'):
                target = {
                    'POSITION': self.access((np.round(a * 32768.0) / 32768.0).astype('<f4'), 'VEC3', take_min=True)
                }
                if expression:
                    delta = (
                        optical if key == 'morph:Portrait' and optical is not None else norms(p + a, indices) - base
                    )
                    target['NORMAL'] = self.access(np.rint(np.clip(delta, -1, 1) * 127).astype('i1'), 'VEC3', True)
                targets.append(target)
                names.append(key.split(':')[1])
            elif key == 'POSITION':
                attrs[key] = self.access((np.round(a * 32768.0) / 32768.0).astype('<f4'), 'VEC3', take_min=True)
            elif key == 'NORMAL':
                a = unit(a)
                a[mag(a) < 0.1] = Y
                attrs[key] = self.access(np.rint(a * 127).astype('i1'), 'VEC3', True)
            elif key == 'TEXCOORD_0':
                attrs[key] = self.access(np.clip(np.rint(a * 65535), 0, 65535).astype('<u2'), 'VEC2', True)
            elif key == 'JOINTS_0':
                attrs[key] = self.access(a.astype('u1'), 'VEC4')
            elif key == 'WEIGHTS_0':
                w = np.rint(a * 255).astype(int)
                w[np.arange(len(a)), np.argmax(w, axis=1)] += 255 - w.sum(1)
                attrs[key] = self.access(w.astype('u1'), 'VEC4', True)
            elif key == 'COLOR_0':
                attrs[key] = self.access(np.clip(np.rint(a * 4095) * 16, 0, 65535).astype('<u2'), 'VEC3', True)
        pbr = {'roughnessFactor': mat.get('rough', 1.0), 'metallicFactor': mat.get('metal', 0.0)}
        material = {'name': name, 'pbrMetallicRoughness': pbr, 'doubleSided': mat.get('double', False)}
        if mat.get('map'):
            pbr['baseColorTexture'] = self.texture(mat['map'])
        if mat.get('color'):
            pbr['baseColorFactor'] = list(mat['color']) + [1.0]
        if mat.get('orm'):
            pbr['metallicRoughnessTexture'] = self.texture(mat['orm'])
        if mat.get('normal'):
            material['normalTexture'] = {**self.texture(mat['normal']), 'scale': mat.get('scale', 1.0)}
        if mat.get('alpha'):
            material.update({'alphaMode': 'MASK', 'alphaCutoff': mat['alpha']})
        self.doc['materials'].append(material)
        idx = self.access(indices.ravel().astype('<u2' if np.max(indices) < 65535 else '<u4'), 'SCALAR',
                          indices=True)
        primitive = {'attributes': attrs, 'indices': idx, 'material': len(self.doc['materials']) - 1}
        mesh = {'name': name, 'primitives': [primitive]}
        if targets:
            mesh.update({'weights': [0.0] * len(targets), 'extras': {'targetNames': names}})
            primitive['targets'] = targets
        self.root.append(len(self.doc['nodes']))
        self.doc['nodes'].append({'mesh': len(self.doc['meshes']), 'skin': 0, 'name': name})
        self.doc['meshes'].append(mesh)

    def write(self, name):
        self.doc['buffers'] = [{'byteLength': len(self.data)}]
        (CACHE / (name + '.json')).write_text(json.dumps(self.doc, separators=(',', ':')))
        (CACHE / (name + '.bin')).write_bytes(self.data)
        subprocess.run(['node', ROOT / 'compress.mjs', CACHE / name, OUT / (name + '.glb')], check=True)
