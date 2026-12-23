import assert from 'node:assert/strict';
import test from 'node:test';
import { gzipSync } from 'node:zlib';

import { unpackArt, type ArtPack } from '../src/pack.ts';

const sample = new Uint8Array([8, 4, 2, 1]);
const bundle: ArtPack = {
  file: 'example',
  bytes: 4,
  members: [
    ['a', 2],
    ['b', 2]
  ],
  gzip: false
};

test('Decoding allocates independent images for compressed and raw transfers', () => {
  for (const gzip of [false, true]) {
    const input = gzip ? gzipSync(sample) : new Uint8Array(sample);
    const decoded = unpackArt({ ...bundle, gzip, bytes: input.length }, input);
    input.fill(0);
    assert.deepEqual(new Uint8Array(decoded.get('a')!), new Uint8Array([8, 4]));
    assert.deepEqual(new Uint8Array(decoded.get('b')!), new Uint8Array([2, 1]));
  }
});

test('A truncated, duplicate or overlong pack never returns partial artwork', () => {
  assert.throws(() => unpackArt(bundle, sample.subarray(0, 3)), /incomplete/);
  assert.throws(
    () =>
      unpackArt(
        {
          ...bundle,
          members: [
            ['a', 2],
            ['a', 2]
          ]
        },
        sample
      ),
    /Invalid/
  );
  assert.throws(() => unpackArt({ ...bundle, members: [['a', 5]] }, sample), /Invalid/);
  assert.throws(() => unpackArt({ ...bundle, members: [['a', 0]] }, sample), /Invalid/);
  assert.throws(() => unpackArt({ ...bundle, members: [['a', 3]] }, sample), /Unexpected/);
});
