import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';

const asset = name => readFileSync(new URL('../../public/world/' + name, import.meta.url));
const n = 321;
const heights = asset('valley.bin');
const elevation = (x, z) => heights.readInt16LE(2 * (n * z + x)) / 32;
const axis = Array.from({ length: n }, (_, i) => {
  const t = (i / (n - 1)) * 2 - 1;
  return t * (440 + 930 * t * t);
});

test('The six mountain sectors meet exactly at both geometry resolutions', () => {
  const b = asset('relief.bin');
  assert.equal(b.length, 6 * 257 * 129 * 2);
  const at = (s, x, y) => b.readInt16LE(2 * ((s * 129 + y) * 257 + x));
  for (let s = 0; s < 6; s++) {
    let peak = 0;
    for (let y = 0; y < 129; y++) {
      assert.equal(at(s, 256, y), at((s + 1) % 6, 0, y));
      for (let x = 0; x <= 256; x++) peak = Math.max(peak, at(s, x, y));
    }
    assert.ok(peak > 450 * 16);
  }
});

test('The terrain clears the full course and summit', () => {
  assert.equal(heights.length, n * n * 2);
  for (let z = 0; z < n; z++)
    for (let x = 0; x < n; x++) {
      if (axis[x] < -42 || axis[x] > 85 || axis[z] < -125 || axis[z] > 30) continue;
      assert.ok(elevation(x, z) < -80);
    }
});

for (const step of [1, 2]) {
  test('All waterfall pools feed one continuous river, grid step ' + step, () => {
    function nearest(value) {
      let best = 0;
      for (let i = step; i < n; i += step) if (Math.abs(axis[i] - value) < Math.abs(axis[best] - value)) best = i;
      return best;
    }
    const visited = new Set();
    const queue = [[nearest(66), nearest(-4)]];
    while (queue.length) {
      const [x, z] = queue.pop();
      const key = z * n + x;
      if (x < 0 || x >= n || z < 0 || z >= n || visited.has(key) || elevation(x, z) >= -274) continue;
      visited.add(key);
      queue.push([x + step, z], [x - step, z], [x, z + step], [x, z - step]);
    }
    for (const [x, z] of [
      [47, -154],
      [311, -205],
      [145, 278],
      [135, -627],
      [175, 634]
    ]) {
      assert.ok(visited.has(nearest(z) * n + nearest(x)), 'Disconnected water at ' + x + ', ' + z);
    }
  });
}

test('Lighting and channel tangent records agree with the terrain grid', () => {
  const map = asset('insolation.bin');
  assert.ok(map.length > n * n * 3);
  assert.equal((map.length - n * n * 3) % 6, 0);
  const flow = new Set();
  for (let i = n * n * 3; i < map.length; i += 6) {
    const x = map.readUInt16LE(i),
      z = map.readUInt16LE(i + 2);
    assert.ok(x < n && z < n);
    assert.ok(!flow.has(n * z + x));
    flow.add(n * z + x);
    assert.ok(Math.abs(Math.hypot(map.readInt8(i + 4), map.readInt8(i + 5)) - 127) < 1);
  }
  for (let z = 0; z < n; z++)
    for (let x = 0; x < n; x++) {
      if (Math.abs(axis[z]) < 705 && elevation(x, z) < -274) assert.ok(flow.has(z * n + x));
    }
});

test('Conifer placements lie within the atlas and terrain', () => {
  const b = asset('groves.bin');
  const species = new Set();
  assert.ok(b.length > 0);
  assert.equal(b.length % 8, 0);
  for (let i = 0; i < b.length; i += 8) {
    for (const offset of [0, 2]) {
      const uv = b.readUInt16LE(i + offset);
      assert.ok(uv > 0 && uv < 65535);
    }
    assert.ok(b.readUInt16LE(i + 4) > 0);
    species.add(b[i + 6]);
  }
  assert.deepEqual([...species].sort(), [0, 1, 2, 3, 4, 5, 6, 7]);
});

test('Academy faces, optional geometry and chimney records are complete', () => {
  const b = gunzipSync(asset('academy.bin'));
  let p = 0;
  const count = () => {
    const v = b.readUInt32LE(p);
    p += 4;
    return v;
  };
  const wards = count();
  assert.equal(wards, 3);
  for (let k = 0; k < wards; k++) {
    const faces = count(),
      vertices = count(),
      tris = count();
    let v = 0,
      t = 0,
      detail = false;
    for (let j = 0; j < faces; j++) {
      const flags = b[p++];
      const corners = flags & 16 ? 4 : 3;
      v += corners;
      t += corners - 2;
      if (flags & 32) detail = true;
      else assert.ok(!detail, 'Optional faces must be a contiguous suffix');
    }
    assert.equal(v, vertices);
    assert.equal(t, tris);
    assert.ok(detail);
    p += vertices * 3;
    for (let channel = 0; channel < 5; channel++) {
      let value = 0;
      for (let i = 0; i < vertices; i++, p += 2) {
        value = ((value + b.readInt16LE(p)) << 16) >> 16;
        if (channel === 1) assert.ok(value >= -290 * 64 && value < 26 * 64);
      }
    }
  }
  const sockets = count();
  assert.ok(sockets > 0);
  assert.equal(p + sockets * 6, b.length);
});

test('All world maps and both image resolutions are valid WebP containers', () => {
  const names = ['cirrus', 'cliff', 'flow', 'firs', 'stonework', 'slopes', 'strata'];
  for (let i = 0; i < 6; i++) names.push('peak' + i, 'ridge' + i);
  for (const name of names) {
    const b = asset(name + '.webp');
    assert.equal(b.toString('ascii', 0, 4), 'RIFF');
    assert.equal(b.readUInt32LE(4) + 8, b.length);
    assert.equal(b.toString('ascii', 8, 12), 'WEBP');
  }
});
