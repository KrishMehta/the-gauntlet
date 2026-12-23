"""Acquire the public 2 m swissALTI3D data used by the sky range generator.

Alpine terrain adapted from swissALTI3D, ©swisstopo
https://www.swisstopo.admin.ch/en/terms-of-use-free-geodata-and-geoservices
Elevation tiles are never deployed to the game. Cache source tiles locally.
"""

import concurrent.futures
import json
import time
from pathlib import Path

import numpy as np
import pyproj
import rasterio
import requests

HERE = Path(__file__).resolve().parent
CACHE = HERE / '.work' / 'swissalti3d'
TILES = HERE / 'swisstopo.json'
COLLECTION = 'https://data.geo.admin.ch/api/stac/v0.9/collections/ch.swisstopo.swissalti3d/items'
TO_WGS84 = pyproj.Transformer.from_crs(2056, 4326, always_xy=True)

# Rectangles in Swiss LV95 km. Ordered counter-clockwise from the Eiger.
SECTIONS = {
    'Eiger': (2640, 1157, 2646, 1161),
    'Jungfrau': (2637, 1153, 2643, 1157),
    'Schreckhorn': (2649, 1159, 2655, 1163),
    'Wetterhorn': (2649, 1164, 2655, 1168),
    'Weisshorn': (2618, 1104, 2624, 1108),
    'Doldenhorn': (2619, 1145, 2625, 1149)
}


def get(url, params=None):
    if not url.startswith("https://data.geo.admin.ch/"):
        raise ValueError("Expected a swisstopo URL")
    for i in range(5):
        try:
            response = requests.get(url, params=params, timeout=50)
            response.raise_for_status()
            return response
        except requests.RequestException:
            if i == 4:
                raise
            time.sleep(2 ** i)


def get_catalog():
    if TILES.exists():
        return json.loads(TILES.read_text())
    catalog = {}
    for x0, z0, x1, z1 in SECTIONS.values():
        lo, la = TO_WGS84.transform(x0 * 1000 + 250, z0 * 1000 + 250)
        hi, ha = TO_WGS84.transform(x1 * 1000 - 250, z1 * 1000 - 250)
        request = get(COLLECTION, {"bbox": f"{lo},{la},{hi},{ha}", "limit": "100"})
        while request:
            data = request.json()
            for feature in data["features"]:
                _, year, number = feature["id"].split("_")
                x, z = map(int, number.split("-"))
                if x0 <= x < x1 and z0 <= z < z1:
                    name = feature["id"] + "_2_2056_5728.tif"
                    if name in feature["assets"]:
                        catalog[number] = max(int(year), catalog.get(number, 0))
            next_link = next((link["href"] for link in data["links"] if link["rel"] == "next"), None)
            request = get(next_link) if next_link else None
    for x0, z0, x1, z1 in SECTIONS.values():
        for x in range(x0, x1):
            for z in range(z0, z1):
                if f"{x}-{z}" not in catalog:
                    raise ValueError(f"Missing tile {x}-{z}")
    TILES.write_text(json.dumps(catalog, indent=2, sort_keys=True) + "\n")
    return catalog


def acquire(item):
    number, year = item
    name = f"swissalti3d_{year}_{number}"
    fn = f"{name}_2_2056_5728.tif"
    url = f"https://data.geo.admin.ch/ch.swisstopo.swissalti3d/{name}/{fn}"
    dest = CACHE / fn
    if not dest.exists():
        data = get(url).content
        dest.with_suffix(".part").write_bytes(data)
        dest.with_suffix(".part").replace(dest)
        time.sleep(0.22)
    return dest


def read(name):
    """Return the elevation field. The nearest row is north (row zero)."""
    x0, z0, x1, z1 = SECTIONS[name]
    catalog = get_catalog()
    data = np.zeros(((z1 - z0) * 500, (x1 - x0) * 500), dtype=np.float32)
    for z in range(z0, z1):
        for x in range(x0, x1):
            number = f"{x}-{z}"
            with rasterio.open(acquire((number, catalog[number]))) as frame:
                i = 500 * (z1 - z - 1)
                j = 500 * (x - x0)
                data[i : i + 500, j : j + 500] = frame.read(1)
    if data.min() < 0 or data.max() > 5000:
        raise ValueError("Missing elevations")
    return data


if __name__ == "__main__":
    CACHE.mkdir(parents=True, exist_ok=True)
    catalog = get_catalog()
    print(f"Downloading {len(catalog)} public swissALTI3D tiles to {CACHE}", flush=True)
    with concurrent.futures.ThreadPoolExecutor(3) as pool:
        for i, _ in enumerate(pool.map(acquire, catalog.items())):
            if (i + 1) % 24 == 0:
                print(f"  {i + 1} tiles", flush=True)
    for name in SECTIONS:
        grid = read(name)
        print(name, grid.shape, grid.min(), grid.max())
