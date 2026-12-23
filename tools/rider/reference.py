"""Fetch only the CC0 human topology and adult morphs used to build each rider."""

import hashlib
import json
import os
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CACHE = ROOT / '.work'
OUT = CACHE / 'rebuild' if os.environ.get('RIDER_STAGING') else ROOT.parents[1] / 'public' / 'rider'
SOURCES = json.loads((ROOT / 'references.json').read_text())


def request(url, *options):
    return subprocess.check_output(['curl', '--retry', '2', '-fsSL', *options, url])


def ensure(group, relative, load):
    """Cache only manifest entries whose content matches the reviewed source."""
    path = CACHE / Path(relative).name
    expected = SOURCES[group]['sha256'][relative]
    if path.is_file() and hashlib.sha256(path.read_bytes()).hexdigest() == expected:
        return
    data = load()
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError(f'Checksum failed for {group}/{relative}')
    path.write_bytes(data)


def fetch(relative):
    ensure('core', relative, lambda: request(SOURCES['core']['url'] + relative))


if __name__ == '__main__':
    CACHE.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(max_workers=5) as pool:
        list(pool.map(fetch, SOURCES['core']['sha256']))
    print('Verified the MakeHuman core references.')
