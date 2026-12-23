"""Read MakeHuman's CC0 numeric references. Fit the head, gloves and trouser panels."""

import json
from dataclasses import dataclass
from functools import lru_cache

import numpy as np

from reference import CACHE


@dataclass
class Surface:
    points: np.ndarray
    uv: np.ndarray
    faces: np.ndarray


@lru_cache(None)
def obj(name='base', group_name='body'):
    verts, uv, faces = [], [], []
    group = ''
    for line in (CACHE / f'{name}.obj').read_text().splitlines():
        if line.startswith('v '):
            verts.append(list(map(float, line.split()[1:4])))
        elif line.startswith('vt '):
            uv.append(list(map(float, line.split()[1:3])))
        elif line.startswith('g '):
            group = line.split()[1]
        elif line.startswith('f ') and (name != 'base' or group == group_name):
            corners = [tuple(int(k) - 1 for k in pair.split('/')[:2]) for pair in line.split()[1:]]
            for i in range(1, len(corners) - 1):
                faces.append([corners[0], corners[i], corners[i + 1]])
    return Surface(np.array(verts), np.array(uv), np.array(faces))


SKEL = json.loads((CACHE / 'default.mhskel').read_text())
WEIGHTS = json.loads((CACHE / 'default_weights.mhw').read_text())['weights']


@lru_cache(None)
def delta(target):
    reference = obj()
    data = np.loadtxt(CACHE / f'{target}.target')
    result = np.zeros_like(reference.points)
    result[data[:, 0].astype(int)] = data[:, 1:]
    return result


def morph(targets):
    vertices = obj().points.copy()
    for name, factor in targets.items():
        vertices += delta(name) * factor
    return vertices


def bones(positions):
    return {
        name: [positions[SKEL['joints'][bone[end]]].mean(0) for end in ('head', 'tail')]
        for name, bone in SKEL['bones'].items()
    }


def binding(name, positions):
    surface = obj(name)
    text = (CACHE / f'{name}.mhclo').read_text().splitlines()
    scales = np.ones(3)
    for line in text:
        if line.startswith(('x_scale ', 'y_scale ', 'z_scale ')):
            a, b, extent = line.split()[1:]
            axis = 'xyz'.index(line[0])
            scales[axis] = abs(positions[int(a), axis] - positions[int(b), axis]) / float(extent)
    start = next(i for i, line in enumerate(text) if line.startswith('verts ')) + 1
    rows = []
    for line in text[start : start + len(surface.points)]:
        record = line.split()
        if len(record) == 1:
            record += ['0', '0', '1', '0', '0', '0', '0', '0']
        rows.append(record)
    data = np.asarray(rows, dtype=float)
    j = data[:, :3].astype(int)
    return (positions[j] * data[:, 3:6, None]).sum(axis=1) + data[:, 6:9] * scales
