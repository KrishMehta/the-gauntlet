"""Read only the required CC0 asset-pack members and verify their digests."""

import re
import struct
import zlib
from concurrent.futures import ThreadPoolExecutor
from zipfile import ZipFile, ZIP_DEFLATED, ZIP_STORED

from reference import CACHE, SOURCES, ensure, request

ASSETS = SOURCES['system']['url']
EXPRESSIONS = SOURCES['faceunits']['url']


def member(entry, base):
    # Header offsets are relative to the portion of the directory we cached.
    start = entry.header_offset + base
    end = start + 128 + len(entry.filename) + entry.compress_size
    data = request(ASSETS, '--range', f'{start}-{end}', '--max-filesize', str(end - start + 1))
    if data[:4] != b'PK\x03\x04':
        raise ValueError('The archive server did not return the requested ZIP member.')
    offset = 30 + sum(struct.unpack('<HH', data[26:30]))
    payload = data[offset : offset + entry.compress_size]
    if entry.compress_type == ZIP_DEFLATED:
        return zlib.decompress(payload, -15)
    if entry.compress_type == ZIP_STORED:
        return payload
    raise ValueError(f'Unsupported compression in {entry.filename}')


def system_assets():
    directory, headers = CACHE / 'central.zip', CACHE / 'zipheaders.txt'
    if not directory.exists() or not headers.exists():
        directory.write_bytes(request(ASSETS, '--range', '-65536', '--max-filesize', '1048576', '-D', headers))
    match = re.search('content-range: bytes ([0-9]+)-', headers.read_text(), re.I)
    if not match:
        raise ValueError('No HTTP byte-range information found for the system assets pack.')
    base = int(match.group(1))
    with ZipFile(directory) as archive:

        def fetch(name):
            ensure('system', name, lambda: member(archive.getinfo(name), base))

        with ThreadPoolExecutor(max_workers=3) as pool:
            list(pool.map(fetch, SOURCES['system']['sha256']))


def expression_assets():
    package = CACHE / 'faceunits.zip'
    if not package.exists():
        package.write_bytes(request(EXPRESSIONS))
    with ZipFile(package) as archive:
        for name in SOURCES['faceunits']['sha256']:
            ensure('faceunits', name, lambda: archive.read(name))


if __name__ == '__main__':
    CACHE.mkdir(parents=True, exist_ok=True)
    system_assets()
    expression_assets()
    print('Verified the CC0 face maps, brows, lashes and expressions.')
