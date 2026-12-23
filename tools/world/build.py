"""Regenerate all assets owned by the distant mountain environment."""

import os
import subprocess
import sys
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
CACHE = HERE / '.work'
PUBLIC = HERE.parents[1] / 'public' / 'world'


def run(*cmd):
    print(' '.join(str(x) for x in cmd), flush=True)
    subprocess.run(cmd, cwd=HERE, check=True)


if __name__ == '__main__':
    CACHE.mkdir(exist_ok=True)
    PUBLIC.mkdir(parents=True, exist_ok=True)
    for task in ('alps', 'range', 'crag', 'weather', 'groves', 'stonework'):
        run(sys.executable, task + '.py')
    run(sys.executable, 'academy.py', '--samples', '40')
    run(sys.executable, 'valley.py')
    run(os.environ.get('CXX', 'c++'), '-std=c++17', '-O3', '-ffast-math', '-pthread',
        'clouds.cpp', '-o', CACHE / 'clouds')
    run(CACHE / 'clouds', '4096', CACHE / 'clouds.ppm')
    with Image.open(CACHE / 'clouds.ppm') as sky:
        sky.save(PUBLIC / 'cirrus.webp', method=6, quality=96)
