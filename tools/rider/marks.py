"""Intradermal ink on the five exposed forearms.

A mark follows the muscle as it changes shape, right down to the lowest
detail level. All six variants including bare skin share the existing
matte island, with the same roughness and normal map under the pigment.
"""

import json

import numpy as np
from scipy.spatial import cKDTree

from mesh import ROOT, TAU, REGIONS, curve, ease, patch, tile

_DYES = json.loads((ROOT.parents[1] / 'src/rider/undertones.json').read_text())
FOREARMS = {int(i): (tone, -1 if int(i) < 9 else 1) for i, tone in _DYES.items()}


def surface(index, side, u, v):
    marked = FOREARMS[index][1] == side
    return tile('ink' + str(index), 1 - u if side < 0 else u, v) if marked else tile('matte', u, v)


def finish(albedo, relief, rough):
    # Exactly the same UV transform as the live mesh on both sides,
    # including the gutter. Continue each line across the hidden seam.
    for index in FOREARMS:
        key = 'ink' + str(index)
        x, y, w, h = patch(index - 5)
        v, u = np.mgrid[:h, :w].astype('f') + 0.5
        uv = tile(key, np.array([0.0, 1.0]), np.array([0.0, 1.0])) * 2048 - REGIONS['matte'][:2]
        angle = (u + x - uv[0, 0]) / (uv[1, 0] - uv[0, 0]) * TAU
        d = 0.552 - 0.224 * (v + y - uv[0, 1]) / (uv[1, 1] - uv[0, 1])
        weight = pattern(index, angle, d)
        assert weight.max() > 0.99 and 0.02 < weight.mean() < 0.74, index
        strength = {6: 0.58, 7: 0.59, 8: 0.57, 9: 0.73, 10: 0.52}[index]
        grey = weight * strength
        albedo[y : y + h, x : x + w] *= np.sqrt(1.0 - grey[:, :, None] * [1.12, 1.024, 0.845])
    relief *= 0.53
    rough[:] = np.clip(rough - 0.069, 0.51, 0.76)


def pattern(index, a, d):
    ink = np.zeros_like(a)
    grid = np.column_stack([0.045 * a.ravel(), d.ravel()])

    def curl(keys, width=0.009):
        t = np.linspace(0, 1, 541)
        arc, height = curve(keys, t).T
        # Width is in metres, measured perpendicular to each stroke.
        radius = 0.89 * width * np.sin(t * np.pi) ** 0.74 * (0.73 + 0.27 * np.sin(t * 2 * np.pi))
        stations = np.concatenate([np.column_stack([0.045 * (arc + step), height]) for step in (-TAU, 0, TAU)])
        delta, nearest = cKDTree(stations).query(grid)
        thickness = radius[nearest % len(t)]
        opacity = ease(0.00096, -0.00053, delta - thickness) * ease(0.0, 0.00084, thickness)
        np.maximum(ink, opacity.reshape(ink.shape), out=ink)

    if index == 6:
        # Imogen has open spirals, with long, fine tapering tails.
        curl(
            [
                [-0.5, 0.38], [0.56, 0.413], [1.72, 0.426], [2.24, 0.396], [1.57, 0.373], [1.12, 0.391],
                [1.46, 0.406]
            ],
            0.007
        )
        curl([[2.81, 0.358], [2.54, 0.418], [1.48, 0.466], [0.77, 0.442], [1.4, 0.428]], 0.006)
        curl([[0.24, 0.414], [0.63, 0.462], [1.67, 0.488], [2.36, 0.529]], 0.006)
        curl([[2.83, 0.403], [2.41, 0.463], [1.92, 0.474], [2.16, 0.445]], 0.0045)
        curl([[-0.39, 0.447], [0.37, 0.480], [0.022, 0.506], [-0.92, 0.479], [-1.04, 0.438]], 0.005)
        curl([[-0.68, 0.480], [0.47, 0.535], [1.70, 0.515], [2.23, 0.503], [2.78, 0.474]], 0.0032)
    elif index == 9:
        # Garrick's curling dark plumes overlap in broad, ragged bands.
        curl([[-0.31, 0.345], [0.73, 0.364], [2.15, 0.400], [2.45, 0.424], [2.94, 0.445]], 0.014)
        curl([[0.36, 0.350], [1.21, 0.353], [2.35, 0.371], [2.77, 0.410], [2.46, 0.401]], 0.008)
        curl([[0.29, 0.373], [1.11, 0.387], [1.59, 0.414], [1.16, 0.419], [0.79, 0.397]], 0.012)
        curl([[0.17, 0.391], [0.71, 0.428], [1.78, 0.441], [2.23, 0.414], [1.69, 0.407]], 0.008)
        curl([[1.57, 0.425], [1.74, 0.445], [2.38, 0.469], [2.90, 0.458], [3.29, 0.419]], 0.010)
        curl([[2.17, 0.431], [2.71, 0.472], [2.55, 0.501], [1.84, 0.477]], 0.009)
        curl([[-0.11, 0.423], [0.68, 0.452], [1.27, 0.491], [2.38, 0.518]], 0.011)
        curl([[1.36, 0.452], [1.88, 0.474], [2.13, 0.489], [2.5, 0.491]], 0.005)
        curl([[0.11, 0.447], [0.54, 0.502], [1.40, 0.524], [1.84, 0.544]], 0.008)
        curl([[-0.36, 0.393], [0.07, 0.453], [0.42, 0.467], [0.91, 0.467]], 0.006)
    elif index == 8:
        # Long branches split near the flexor, curling back under the
        # folded cuff. The exposed ends converge on the inside of the arm.
        curl(
            [
                [1.84, 0.551], [1.72, 0.51], [1.81, 0.481], [2.16, 0.441], [2.49, 0.416], [2.87, 0.382],
                [2.78, 0.351], [2.63, 0.333]
            ],
            0.0058
        )
        curl(
            [
                [1.37, 0.547], [1.48, 0.505], [1.75, 0.475], [2.15, 0.444], [2.52, 0.409], [2.78, 0.397],
                [3.36, 0.373]
            ],
            0.0056
        )
        curl([[2.36, 0.429], [2.72, 0.397], [3.14, 0.381], [3.20, 0.353], [2.89, 0.329]], 0.0038)
        curl([[1.02, 0.512], [1.44, 0.474], [1.82, 0.455], [2.15, 0.443], [2.40, 0.427]], 0.0032)
        curl(
            [
                [0.26, 0.533], [0.78, 0.477], [1.29, 0.455], [1.79, 0.442], [2.11, 0.429], [2.24, 0.404],
                [2.14, 0.382], [1.94, 0.368]
            ],
            0.0058
        )
        curl([[0.24, 0.42], [0.79, 0.429], [1.19, 0.445], [1.78, 0.437], [2.15, 0.412], [2.21, 0.395]], 0.0035)
        curl([[0.50, 0.467], [1.16, 0.471], [1.48, 0.461], [1.96, 0.451]], 0.0032)
        curl([[-1.39, 0.394], [-0.68, 0.458], [0.40, 0.476], [0.94, 0.451]], 0.0066)
        curl([[-1.75, 0.41], [-1.22, 0.483], [-0.42, 0.509], [0.52, 0.502], [0.76, 0.477]], 0.0054)
    elif index == 7:
        for k in range(3):
            d = 0.449 + k * 0.026
            curl([[-0.92, d + 0.037], [0.26, d + 0.022], [1.36, d], [2.28, d - 0.037], [2.92, d - 0.054]],
                 0.0072 - k * 0.0011)
        curl([[0.77, 0.419], [1.78, 0.398], [2.07, 0.394], [2.64, 0.367]], 0.0045)
        curl([[1.68, 0.466], [1.92, 0.486], [2.40, 0.524], [3.28, 0.542]], 0.005)
    else:
        # Fine, branching lines leave most of Liam's forearm clear.
        curl([[-0.39, 0.362], [0.72, 0.397], [1.46, 0.406], [2.41, 0.393], [2.03, 0.373], [1.73, 0.380]], 0.0048)
        curl([[-0.61, 0.387], [0.54, 0.437], [1.55, 0.429], [2.81, 0.389]], 0.006)
        curl([[0.31, 0.389], [1.15, 0.385], [1.71, 0.358], [2.06, 0.371], [1.79, 0.387]], 0.0034)
        curl([[0.79, 0.427], [1.39, 0.458], [2.28, 0.484], [2.94, 0.495]], 0.003)
        curl([[1.05, 0.420], [1.6, 0.441], [2.36, 0.448], [2.94, 0.421]], 0.0028)
    return ink
