"""Adaptive, conforming refinement of the facial skin in the workshop."""

import numpy as np

from mesh import unit, mag, ease


def divide(tri, mid, p):
    """Split from one to three edges while retaining winding and silhouette."""
    code = (mid >= 0).astype(int) @ np.array([1, 2, 4])
    out = [tri[code == 0]]
    for rotation in range(3):
        for n in (1, 2):
            mask = code == ([1, 2, 4] if n == 1 else [3, 6, 5])[rotation]
            if not mask.any():
                continue
            a, b, c = np.roll(tri[mask], -rotation, axis=1).T
            d, e, _ = np.roll(mid[mask], -rotation, axis=1).T
            if n == 1:
                out.extend([np.c_[a, d, c], np.c_[d, b, c]])
            else:
                # Choose the shorter internal edge of the remaining quad.
                out.append(np.c_[d, b, e])
                shorter = mag(p[a] - p[e]) <= mag(p[d] - p[c])
                j = np.c_[a, d, e, c]
                j[~shorter] = np.roll(j[~shorter], 1, axis=1)
                out.extend([j[:, [0, 1, 2]], j[:, [0, 2, 3]]])
    mask = code == 7
    a, b, c = tri[mask].T
    d, e, f = mid[mask].T
    out.extend([np.c_[a, d, f], np.c_[d, b, e], np.c_[e, c, f], np.c_[d, e, f]])
    return np.vstack(out)


def refine(origin, p, tri, uv, normal, color, morphs, deep, vi, index_of_rider):
    # Apply the same decision on either side of every UV seam. Retain
    # original resolution for the back of the skull, ears and oral cavity.
    edges = np.stack([tri, np.roll(tri, -1, axis=1)], axis=2).reshape(-1, 2)
    edges, remap = np.unique(np.sort(edges, axis=1), axis=0, return_inverse=True)
    left, right = edges.T
    middle = (p[left] + p[right]) * 0.5
    x, y, z = ((middle - origin) * 1000.0).T
    length = mag(p[right] - p[left])
    active = (z < -39.0) & (abs(x) < 70.0) & (y > -119.0) & (y < 55.0) & (length > 0.00188)
    shared, back = np.unique(np.sort(vi[edges], axis=1), axis=0, return_inverse=True)
    back = back.ravel()
    blocked = np.zeros(len(shared), dtype=bool)
    blocked[back[np.any(deep[edges], axis=1)]] = True
    active &= ~blocked[back]
    a, b = edges[active].T
    index = np.full(len(edges), -1)
    index[active] = len(p) + np.arange(len(a))
    split = index[remap.reshape(-1, 3)]

    # Interpolate the midpoint between the two vertex tangent planes.
    # Limit curvature on sharp creases to avoid folding across a lip.
    chord = p[b] - p[a]
    va = (normal[a] * chord).sum(1)[:, None]
    vb = (normal[b] * chord).sum(1)[:, None]
    offset = 0.125 * (normal[b] * vb - normal[a] * va)
    cap = np.minimum(0.0008, 0.105 * length[active])
    offset *= np.minimum(1.0, cap / np.maximum(1.0e-12, mag(offset)))[:, None]
    points = np.vstack([p, middle[active] + offset])
    faces = divide(tri, split, points)

    def extend(value):
        return np.vstack([value, 0.5 * (value[a] + value[b])])

    targets = {key: extend(motion) for key, motion in morphs.items()}
    result = (points, faces, extend(uv), unit(extend(normal)), extend(color), targets)
    if index_of_rider in (2, 4, 5, 8):
        result = furrows(index_of_rider, origin, *result)
    flutter(result[0], result[1], result[5]['Blink'], encoded=True)
    return result


def furrows(index, origin, p, tri, uv, normal, color, morphs):
    """Fine creases between the eyebrows in the more intense expressions.

    The original mesh is spaced at up to 8 mm here. Refine this small
    region as the glabella gathers and the forehead forms fine ridges.
    """
    edges = np.stack([tri, np.roll(tri, -1, axis=1)], axis=2).reshape(-1, 2)
    edges, remap = np.unique(np.sort(edges, axis=1), axis=0, return_inverse=True)
    a, b = edges.T
    x, y, z = (((p[a] + p[b]) * 0.5 - origin) * 1000.0).T
    width = 43.0 if index in (2, 5) else 19.0
    centre = (abs(x) < 18.0) & (y > 1.7)
    rows = (abs(x) < width) & (y > 11.6)
    active = (centre | rows) & (y < 36.0) & (z < -113.0) & (mag(p[a] - p[b]) > 0.00184)
    mids = np.full(len(edges), -1)
    mids[active] = len(p) + np.arange(active.sum())

    def subdivide(attr):
        return np.vstack((attr, (attr[a[active]] + attr[b[active]]) * 0.5))

    p = subdivide(p)
    normal = unit(subdivide(normal))
    color = subdivide(color)
    tri = divide(tri, mids[remap.reshape(-1, 3)], p)
    x, y, z = ((p - origin) * 1000.0).T
    amount, lines = {2: (0.28, 0.81), 4: (0.66, 0.09), 5: (0.58, 0.47), 8: (0.89, 0.08)}[index]

    def relief(x, y):
        # Corrugator creases diverge as they ascend the frontal bone.
        a = np.abs(x - 0.35)
        path = 4.42 + 0.24 * (y - 6.0) + 0.008 * (y - 6.0) ** 2 + 0.14 * np.tanh(x)
        d = a - path
        mask = np.exp(-(((y - 10.2) / 9.35) ** 2)) * ease(-1.0, 3.2, y)
        h = amount * mask * (0.93 * np.exp(-((d / 1.31) ** 2)) - 0.58 * np.exp(-(((d - 2.6) / 2.41) ** 2)))
        # On the riders raising one brow, carry the upward pull across
        # the forehead. The creases taper and break toward the temples.
        for row in (0, 1):
            q = y - 19.8 - 8.1 * row + 0.15 * x - 0.0017 * x * x + 0.72 * np.sin(x * 0.24 + row)
            q += 0.007 * np.maximum(a - 15.0, 0.0) ** 2
            arc = np.exp(-(((x + 4.0) / 26.3) ** 4))
            h += lines * arc * (0.45 * np.exp(-((q / 1.21) ** 2)) - 0.28 * np.exp(-(((q - 1.94) / 2.33) ** 2)))
        return h * ease(-113.0, -129.0, z) * ease(37.0, 32.0, y)

    # Displace the actual surface, transforming its normals by the same
    # field so the folds receive the moving light from either side.
    delta = relief(x, y)
    p[:, 2] += 0.001 * delta
    normal[:, 0] -= normal[:, 2] * (relief(x + 0.25, y) - relief(x - 0.25, y)) * 2.0
    normal[:, 1] -= normal[:, 2] * (relief(x, y + 0.25) - relief(x, y - 0.25)) * 2.0
    color *= 1.0 - 0.17 * np.maximum(0.0, delta[:, None])
    return p, tri, subdivide(uv), unit(normal), color, {k: subdivide(v) for k, v in morphs.items()}


def flutter(base, tri, blink, encoded=False):
    """Prevent the mobile lid from folding through itself near the canthi.

    Preserve the signed area of each triangular patch during closure. Only
    the vertices of overly compressed patches receive an adjustment.
    """
    active = mag(blink) > 0.00003
    faces = tri[active[tri].any(1)]
    idx, indices = np.unique(faces, return_inverse=True)
    indices = indices.reshape(-1, 3)
    p = base[idx]
    d = blink[idx].copy()
    q = p[indices]
    if encoded:
        q = np.concatenate((q, np.round(q * 32768.0) / 32768.0))
        indices = np.concatenate((indices, indices))
    rest = q.copy()
    area = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])
    axis = unit(area)
    # Tiny triangles at the corners need a little extra room for GLB
    # quantization, which rounds the displacement and rest pose separately.
    margin = np.where(mag(area) < 1.5e-7, 0.73, 0.27) if encoded else 0.27
    minimum = margin * mag(area)
    for _ in range(44):
        q = rest + d[indices]
        a, b, c = q.transpose(1, 0, 2)
        slack = (axis * np.cross(b - a, c - a)).sum(1) - minimum
        active = slack < -1.0e-10
        if not active.any():
            break
        local = q[active]
        gradient = np.cross(local[:, [1, 2, 0]] - local[:, [2, 0, 1]], axis[active, None, :])
        cost = np.maximum(1.0e-14, (gradient ** 2).sum((1, 2)))
        step = gradient * (-slack[active] / cost)[:, None, None]
        correction = np.zeros_like(d)
        weight = np.zeros(len(d))
        np.add.at(correction, indices[active], step)
        np.add.at(weight, indices[active], 1.0)
        d += correction / np.maximum(1.0, weight)[:, None]
    blink[idx] = d


def relax(v, tri, weight):
    """Ease angular transitions at the tip of the nose and along the jaw."""
    ids = tri[(weight[tri] > 0.001).any(1)]
    a = ids.ravel()
    b = np.roll(ids, 1, axis=1).ravel()
    i, j = np.r_[a, b], np.r_[b, a]
    for _ in range(3):
        difference = v[j] - v[i]
        length = np.maximum(mag(difference), 0.1)
        pull = np.zeros_like(v)
        total = np.zeros(len(v))
        np.add.at(pull, i, difference / length[:, None])
        np.add.at(total, i, 1.0 / length)
        v += pull * (weight / np.maximum(total, 1.0e-4))[:, None]
    return v
