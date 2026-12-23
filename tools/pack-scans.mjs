import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

import { MeshoptSimplifier as mesh } from 'meshoptimizer';

await mesh.ready;
const out = 'public/materials/';
for (const [id, slug, n, tri, width] of [
  ['rock_face_01', 'outcrop', 0, 2520, 1024],
  ['rock_face_02', 'fault', 0, 2260, 1024],
  ['boulder_01', 'boulder', 0, 650, 768],
  ['boulder_01', 'pebble', 0, 98, 0],
  ['fern_02', 'fern', 2, 460, 512]
]) {
  const dir = '.work/source/' + id + '/';
  const json = JSON.parse(fs.readFileSync(dir + id + '.gltf')),
    p = json.meshes[n].primitives[0];
  const bin = fs.readFileSync(dir + json.buffers[0].uri);
  const read = key => {
    const a = json.accessors[key],
      view = json.bufferViews[a.bufferView];
    const type = { 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[a.componentType];
    return new type(
      bin.buffer,
      bin.byteOffset + (view.byteOffset || 0) + (a.byteOffset || 0),
      a.count * { SCALAR: 1, VEC3: 3, VEC2: 2 }[a.type]
    );
  };
  const verts = read(p.attributes.POSITION),
    uv = read(p.attributes.TEXCOORD_0),
    norm = read(p.attributes.NORMAL);
  const index = new Uint32Array(read(p.indices));
  const [ix, error] = mesh.simplifyWithAttributes(
    index,
    verts,
    3,
    uv,
    2,
    [0.72, 0.72],
    null,
    tri * 3,
    0.13,
    id === 'boulder_01' ? ['RegularizeLight', 'Permissive'] : ['RegularizeLight']
  );
  const [map, size] = mesh.compactMesh(ix);
  const bounds = json.accessors[p.attributes.POSITION],
    extent = bounds.max.map((x, j) => x - bounds.min[j]);
  console.log(
    slug,
    'tris',
    ix.length / 3,
    'vertices',
    size,
    'error',
    error.toFixed(3),
    'box',
    extent.map(n => n.toFixed(2)).join(',')
  );
  if (size > 65535) throw Error('mesh too large');
  const packed = new Int16Array(8 * size);
  for (let i = 0; i < map.length; i++) {
    const j = map[i];
    if (j >= size) continue;
    for (let k = 0; k < 3; k++) {
      packed[8 * j + k] = Math.round(((verts[i * 3 + k] - bounds.min[k]) / extent[k] - 0.5) * 62000);
      packed[8 * j + 3 + k] = Math.round(norm[i * 3 + k] * 30000);
    }
    for (let k = 0; k < 2; k++) packed[8 * j + 6 + k] = Math.round((uv[i * 2 + k] - 0.5) * 32000);
  }
  const header = new Uint32Array([size, ix.length]);
  fs.writeFileSync(
    out + slug + '.bin',
    Buffer.concat([
      Buffer.from(header.buffer),
      Buffer.from(new Float32Array([...extent, 0]).buffer),
      Buffer.from(packed.buffer),
      Buffer.from(new Uint16Array(ix).buffer)
    ])
  );
  for (const [key, suffix, q] of [
    ['diff', '', 84],
    ['nor_gl', '-n', 74]
  ]) {
    if (id === 'boulder_01' || (id === 'fern_02' && suffix)) continue;
    execFileSync('cwebp', [
      '-quiet',
      '-m',
      '6',
      '-resize',
      String(width),
      '0',
      '-q',
      String(q),
      dir + 'textures/' + id + '_' + key + '_1k.jpg',
      '-o',
      out + slug + suffix + '.webp'
    ]);
  }
}
