"""Finish the existing uniform atlas with oiled leather, rain and woven cloth."""

import numpy as np
from scipy.ndimage import distance_transform_edt, gaussian_filter

from mesh import ease


def finish(key, x, y, albedo, relief, rough, metal, noise):
    if key not in ('hide', 'mail', 'wool', 'matte', 'belt', 'welt', 'thread'):
        return albedo, relief, rough, metal
    rng = np.random.default_rng(902521 + len(key))

    def field(radius=0):
        return noise(rng, x.shape, radius)

    if key == 'matte':
        # Muted suede is also the neutral patch under exposed forearm tints.
        grey = 0.811 + 0.021 * field() + 0.017 * field(1.2) + 0.013 * field(4) + 0.012 * field(19)
        albedo = np.repeat(grey[..., None], 3, axis=2)
        return albedo, relief * 0.67, rough + 0.045, metal
    if key == 'wool':
        # The fine, raised ribs of double knit bunch under the armholes.
        phase = field(18)
        vertical = x * 1.72 + phase * 1.7
        stitches = np.sin(vertical) * np.sin(y * 1.12 + phase)
        ribs = np.cos(vertical * 0.5)
        fibre = gaussian_filter(field(), (3, 0.25))
        grey = 0.733 + 0.047 * ribs + 0.057 * fibre + 0.071 * stitches + 0.039 * field(4) + 0.045 * field(17)
        albedo = np.repeat(grey[..., None], 3, axis=2)
        relief = relief * 0.51 + 0.055 * ribs + 0.098 * stitches + 0.105 * fibre
        return albedo, relief, rough + 0.044, metal
    leather = key in ('hide', 'mail')
    # Rough, multi-scale pebble grain. The shallow valleys between the
    # rounded cells remain darker even at a grazing angle.
    soft = field(22)
    mottled = field(6)
    grain = field(0.66)
    pores = distance_transform_edt(rng.random(x.shape) > 0.049)
    cut = ease(0.09, 0.50, pores - gaussian_filter(pores, 1.3))
    scuff = ease(0.66, 2.9, soft * 0.54 + field(2.2) * 0.55 + grain * 0.57)
    if leather:
        # Supple oiled leather has a second, wider pitch beneath its
        # pebble grain. Irregular stress lines break up grazing highlights.
        size = x.shape[1] / 512
        warp = field(8 * size)
        crease = field(13 * size) + 0.22 * field(4 * size)
        k = 0.18 * np.cos(x / (21 * size) + y / (7 * size) + warp * 1.8)
        crease = np.exp(-(((crease + k) * 4.9) ** 2))
        burnish = ease(0.51, 1.41, soft * 0.74 + mottled * 0.32)
        grey = 0.738 + soft * 0.064 + mottled * 0.053 + grain * 0.058 - 0.108 * cut + 0.137 * scuff
        grey += 0.039 * burnish - 0.046 * crease
        relief = 0.31 * soft + 0.27 * mottled + 0.16 * grain - 0.32 * cut + 0.07 * field() - 0.31 * crease
        rough = 0.506 + 0.036 * mottled + 0.047 * grain + 0.104 * cut + 0.1 * scuff - 0.062 * burnish
        metal = 0 * x
        if key == 'mail':
            # This inset is reserved for the exposed shoulder and neck panels.
            # Uneven, sparse droplets flatten against the surface at the rim.
            humidity = 0.4 * mottled + 0.6 * soft
            seeds = rng.random(x.shape) < 0.0029 * ease(-1.1, 0.67, humidity)
            dist, nearest = distance_transform_edt(~seeds, sampling=(0.78, 1.0), return_indices=True)
            sizes = 1.08 + 4.23 * rng.random(x.shape) ** 3
            r = sizes[tuple(nearest)]
            t = dist / r
            droplet = ease(1.03, 0.84, t)
            relief += 0.86 * droplet * np.sqrt(np.maximum(1 - t * t, 0)) * r
            rough = rough - 0.022 - droplet * 0.34
            # Darker ring of wet grain and a narrow caustic beneath
            # the drop survive partial mip filtering on the shoulder.
            rim = ease(0.51, 1, t) * ease(1.33, 1.0, t)
            focus = ease(0.22, 0.93, (y - nearest[0]) / r)
            grey += 0.057 * droplet - 0.271 * rim + 0.19 * focus * droplet
            # Restrained wear at the stitched rims of each leather piece.
            edge = np.minimum.reduce([x, y, x.shape[1] - x, y.shape[0] - y])
            grey += ease(15, 2, edge) * (0.047 + 0.16 * scuff)
        albedo = np.repeat(grey[..., None], 3, axis=2)
    else:
        albedo += (0.029 * grain - 0.057 * cut + 0.031 * scuff)[..., None]
        relief += 0.081 * grain - 0.16 * cut
        rough -= 0.027
    return albedo, relief, rough, metal
