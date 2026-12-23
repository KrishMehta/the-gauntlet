"""Pack a single material lookup for steep rock walls.

Cliff Side by Dario Barresi, James Ray Cock and Jenelle van Heerden.
CC0, https://polyhaven.com/a/cliff_side
"""

import numpy as np
import requests
from PIL import Image

from range import HERE, PUBLIC


def channel(name, mode):
    file = HERE / f'bank-{name}.jpg'
    if not file.exists():
        url = f'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/cliff_side/cliff_side_{name}_1k.jpg'
        response = requests.get(url, timeout=90, headers={'User-Agent': 'TheGauntlet/1.0 (krishvmehta.com)'})
        response.raise_for_status()
        file.write_bytes(response.content)
    return np.asarray(Image.open(file).convert(mode), dtype='f') / 255.0


def pack():
    normal = channel('nor_gl', 'RGB')
    value = channel('diff', 'L')
    depth = channel('disp', 'L')
    exposure = channel('ao', 'L')
    albedo = (value * 0.68 + depth * 0.27 + 0.09) * (0.4 + 0.6 * exposure) * (0.45 + 0.55 * normal[:, :, 2])
    albedo = (albedo - albedo.mean()) * 0.93 + 0.5
    data = np.stack([albedo, normal[:, :, 0], normal[:, :, 1]], axis=-1)
    Image.fromarray(np.uint8(np.clip(data * 255.0 + 0.5, 0.0, 255.0))).save(
        PUBLIC / 'cliff.webp', quality=90, method=6
    )


if __name__ == '__main__':
    pack()
