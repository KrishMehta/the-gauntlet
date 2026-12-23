"""Texture registration for the custom fitted heads.

Measure the visible portion of the portrait expression in 3D. The result for
each vertex is a pair of lookups into the reference, one for its own side
of the face and one for the opposite cheek. This is strictly a workshop
operation. The runtime only samples a conventional skinned UV texture.
"""

import json
import subprocess

import numpy as np
from scipy.interpolate import RBFInterpolator

from reference import ROOT, CACHE, OUT

# Redistribute the existing UV islands without changing a seam. The main
# chart runs sideways. Give the brows, cheeks and mouth most of the space.
U = [[0, 220, 294, 630, 695, 768], [0, 90, 178, 994, 1124, 1216]]
V = [[0, 341, 458, 535, 877, 954, 1071, 1416, 1856], [0, 119, 222, 348, 1180, 1306, 1409, 1528, 1824]]
SIZE = np.array([U[1][-1], V[1][-1]])
SOURCE = np.array([U[0][-1], V[0][-1]])


def unroll(uv):
    x, y = (uv * SOURCE).T
    return np.stack([np.interp(x, *U), np.interp(y, *V)], axis=1) / SIZE


def gaze_normals(index, record):
    """Orient the optical surface with each iris as it tracks the lens.

    The globe stays fitted to the orbit as the pupil turns. A refracting
    cornea has a smaller radius than this globe, so a positional blend
    alone leaves reflections near the edge of a turned eye.
    """
    from mesh import ease, unit
    from likeness import CAMERAS

    c = CAMERAS[index]
    eye = -np.asarray(c['translation']) @ np.asarray(c['rotation'])
    points = record['POSITION'] + record['morph:Portrait']
    normal = record['NORMAL']
    moved = normal.copy()
    for xy in ([0.291, 0.709], [0.709, 0.291]):
        radius = np.linalg.norm(record['TEXCOORD_0'] - xy, axis=1) / 0.127
        direction = unit(eye - points[np.argmin(radius)])
        # Shortest-arc rotation from the forward normal to the optical axis.
        a, b, _ = np.cross([0.0, 0.0, -1.0], direction)
        k = np.array([[0.0, 0.0, b], [0.0, 0.0, -a], [-b, a, 0.0]])
        delta = k + k @ k / (1.0 - direction[2])
        moved += (normal @ delta.T) * ease(1.34, 0.78, radius)[:, None]
    return unit(moved) - normal


def measurements(i):
    from face import Face, rig
    from mesh import Surface, unit
    from likeness import CAMERAS, ANCHORS

    face = Face(i)
    m = Surface(rig(face.male))
    face.geometry(m)
    record, tri = m.meshes['Face'][0]
    pos = record['POSITION']
    if i in (1, 2, 10):
        pos = pos + record['morph:Smile']
    normals = record['NORMAL']
    uv = record['TEXCOORD_0']
    source = uv * SOURCE
    target = unroll(uv) * SIZE
    # Inside the mouth is a separate, constant swatch.
    tri = tri[(np.linalg.norm(source[tri] - [42, 1452], axis=2) > 1).all(1)]
    data = json.loads((ROOT / 'contours.json').read_text())
    points = dict(zip(data['indices'], data['samples'][i]))
    curves = {k: [points[j] for j in v] for k, v in data['curves'].items()}

    camera = CAMERAS[i]
    rotation = np.array(camera['rotation'])
    centre = np.array([camera['width'], camera['height']]) * 0.5
    lens = np.array([camera['focal'], -camera['focal']])

    def project(p):
        view = p @ rotation.T + camera['translation']
        return view, centre + view[:, :2] * lens / (-view[:, 2:])

    # Small residuals between landmarks and the actual fitted surface
    # matter at lash lines and at the corners of the mouth. Regularize
    # them locally. Farther away, use the original perspective projection.
    keys = sorted(set(ANCHORS).intersection(points))
    _, anchors = project(face.points[[ANCHORS[k] for k in keys]])
    residual = np.array([points[k] for k in keys]) - anchors
    residual *= np.minimum(1.0, 6.0 / np.maximum(0.01, np.linalg.norm(residual, axis=1)))[:, None]
    warp = RBFInterpolator(anchors, residual, kernel='gaussian', epsilon=1.0 / 21.0, smoothing=0.13, degree=-1)

    def lookup(sign):
        view, xy = project(pos * [sign, 1, 1])
        n = normals * [sign, 1, 1] @ rotation.T
        facing = np.sum(-unit(view) * n, axis=1)
        return np.column_stack([xy, view[:, 2] * 1000, facing, xy + warp(xy)])

    eye = face.joints['eye.R'][0, 1]
    rel = (pos - [0, eye, 0]) * 1000
    record = np.column_stack([target, source, rel, lookup(1), lookup(-1)])
    assert np.isfinite(record).all()
    raw = CACHE / f'surface-{i}.bin'
    raw.write_bytes(record.astype('<f4').tobytes() + tri.astype('<u4').tobytes())
    meta = dict(id=i, name=camera['name'].split(' ')[0].lower(), curves=curves,
                portrait=(centre * 2).astype(int).tolist(), source=SOURCE.tolist(), size=SIZE.tolist(), u=U, v=V,
                vertices=len(record), stride=record.shape[1])
    (CACHE / f'surface-{i}.json').write_text(json.dumps(meta))


def bake(i, base):
    measurements(i)
    # The existing CC0 base covers the ears, underside, neck and concealed
    # regions. Pass its raw, unquantized pigment values to the baker.
    (CACHE / f'base-{i}.rgb').write_bytes(base.tobytes())
    subprocess.run(['node', ROOT / 'dermis.mjs', str(i), OUT], check=True)


def camera_frames():
    """Print the matching runtime pose and camera table for the viewer."""
    from scipy.spatial.transform import Rotation
    from likeness import CAMERAS
    from rig import HEAD

    print('''// Each row describes the head in the supplied portrait, relative to a front
// view. Rotation uses yaw, pitch and roll (YXZ). The last three values are
// the head pivot in the original camera's coordinates, in metres.
export const portraitFrames = [''')
    front = Rotation.from_euler("y", -np.pi)
    for camera in CAMERAS:
        matrix = np.asarray(camera['rotation'])
        pivot = matrix @ HEAD + camera['translation']
        angles = (front * Rotation.from_matrix(matrix)).as_euler("YXZ")
        line = ', '.join(f'{x: .5f}' for x in np.r_[angles, pivot])
        print(f"  [{line}],  // {camera['name'].split(' ')[0]}")
    print('] as const')


if __name__ == '__main__':
    camera_frames()
