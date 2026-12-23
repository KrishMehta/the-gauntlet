/** Check the deployed glTF streams directly, without any modelling cache. */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

import { MeshoptDecoder } from 'meshoptimizer';

import { presets } from '../../src/rider/pose.ts';

const base = new URL('../../public/rider/', import.meta.url);
const files = new Set(readdirSync(base).filter(file => !file.startsWith('.')));
const used = new Set();

const read = name => {
  assert.match(name, /^[a-z0-9-]+\.(?:glb|webp)$/);
  used.add(name);
  return readFileSync(new URL(name, base));
};

await MeshoptDecoder.ready;
const skeletons = new Map();
let vertices = 0;

function inspect(name, cut) {
  const bytes = read(name);
  assert.equal(bytes.readUInt32LE(0), 0x46546c67, name);
  assert.equal(bytes.readUInt32LE(4), 2, name);
  assert.equal(bytes.readUInt32LE(8), bytes.length, name);
  assert.equal(bytes.readUInt32LE(16), 0x4e4f534a, name);
  const end = 20 + bytes.readUInt32LE(12);
  const doc = JSON.parse(bytes.subarray(20, end).toString());
  assert.equal(bytes.readUInt32LE(end + 4), 0x004e4942, name);
  if (name.startsWith('uniform-')) {
    assert.deepEqual(
      new Set(doc.meshes.map(mesh => mesh.name)),
      new Set([
        'Uniform',
        'StowedGrip',
        'HeldBlade',
        ...(cut === 'm' ? ['Carving'] : []),
        ...presets.flatMap(({ body }, i) => (body === cut ? ['Kit' + i] : []))
      ]),
      name + ' equipment'
    );
  } else {
    const slot = Number(/^head-(\d+)/.exec(name)[1]);
    assert.ok(
      doc.images.some(im => im.uri === 'face-' + slot + (name.endsWith('-low.glb') ? '-low' : '') + '.webp'),
      name + ' complexion'
    );
    assert.ok(
      doc.images.some(im => im.uri === 'eyes-' + slot + '.webp'),
      name + ' eyes'
    );
  }
  const data = bytes.subarray(end + 8);
  assert.equal(data.length, bytes.readUInt32LE(end), name);
  assert.equal(data.length, doc.buffers[0].byteLength, name);
  assert.ok(
    doc.buffers.every(buffer => !buffer.uri),
    name + ' external buffer'
  );
  for (const ext of ['EXT_meshopt_compression', 'KHR_mesh_quantization', 'EXT_texture_webp']) {
    assert.ok(doc.extensionsRequired.includes(ext), name + ' ' + ext);
  }
  for (const image of doc.images) {
    const src = read(image.uri);
    assert.equal(src.toString('ascii', 0, 4), 'RIFF', image.uri);
    assert.equal(src.toString('ascii', 8, 12), 'WEBP', image.uri);
    assert.equal(src.readUInt32LE(4) + 8, src.length, image.uri);
  }
  const raw = doc.bufferViews.map(view => {
    const stream = view.extensions.EXT_meshopt_compression;
    assert.equal(stream.count * stream.byteStride, view.byteLength, name + ' stream length');
    const source = data.subarray(stream.byteOffset, stream.byteOffset + stream.byteLength);
    assert.equal(source.length, stream.byteLength, name + ' stream bounds');
    const output = new Uint8Array(view.byteLength);
    MeshoptDecoder.decodeGltfBuffer(output, stream.count, stream.byteStride, source, stream.mode);
    return output.buffer;
  });
  const skin = doc.skins[0];
  const bones = skin.joints.map(j => doc.nodes[j]);
  assert.equal(bones.length, 46, name + ' rig');
  const signature = { bones, bind: Buffer.from(raw[skin.inverseBindMatrices]).toString('base64') };
  if (skeletons.has(cut)) assert.deepEqual(signature, skeletons.get(cut), name + ' shared bind pose');
  else skeletons.set(cut, signature);
  for (const mesh of doc.meshes) {
    const part = name + '/' + mesh.name;
    const prim = mesh.primitives[0];
    const attr = prim.attributes;
    const coords = new Float32Array(raw[attr.POSITION]);
    const count = coords.length / 3;
    const joints = new Uint8Array(raw[attr.JOINTS_0]);
    const weights = new Uint8Array(raw[attr.WEIGHTS_0]);
    const normals = new Int8Array(raw[attr.NORMAL]);
    const index = doc.accessors[prim.indices];
    assert.ok([5123, 5125].includes(index.componentType), part + ' index width');
    if (name.endsWith('-low.glb')) assert.equal(index.componentType, 5123, part + ' reduced indices');
    const IndexArray = index.componentType === 5125 ? Uint32Array : Uint16Array;
    const indices = new IndexArray(raw[prim.indices]);
    assert.equal(indices.length, index.count, part + ' declared index count');
    assert.ok(coords.every(Number.isFinite), part + ' positions');
    assert.equal(count, doc.accessors[attr.POSITION].count, part);
    assert.equal(weights.length, count * 4, part + ' weights');
    assert.equal(joints.length, count * 4, part + ' skin indices');
    assert.ok(
      joints.every(j => j < bones.length),
      part + ' joint bounds'
    );
    assert.equal(indices.length % 3, 0, part + ' triangles');
    assert.ok(
      indices.every(i => i < count),
      part + ' index bounds'
    );
    for (let i = 0; i < 4 * count; i += 4) {
      const total = weights[i] + weights[i + 1] + weights[i + 2] + weights[i + 3];
      if (total !== 255) assert.fail(part + ' weight sum at ' + i / 4);
      const length = Math.hypot(normals[i], normals[i + 1], normals[i + 2]);
      if (Math.abs(length - 127) > 1.01) assert.fail(part + ' normal at ' + i / 4);
    }
    if (mesh.name === 'Eyes') {
      const names = mesh.extras.targetNames;
      assert.deepEqual(new Set(names), new Set(['Glance', 'Look', 'Portrait']), part + ' gaze controls');
      const glance = prim.targets[names.indexOf('Portrait')];
      assert.ok(
        new Float32Array(raw[glance.POSITION]).some(d => Math.abs(d) > 0.00012),
        part + ' independent iris position'
      );
    }
    for (const target of prim.targets || []) {
      if (mesh.name === 'Eyes' || mesh.name === 'Face') {
        const n = doc.accessors[target.NORMAL];
        assert.ok(n.normalized && n.componentType === 5120 && n.count === count, part + ' morph normals');
        const tilt = new Int8Array(raw[target.NORMAL]);
        for (let i = 0; i < count * 4; i += 4) {
          const len = Math.hypot(normals[i] + tilt[i], normals[i + 1] + tilt[i + 1], normals[i + 2] + tilt[i + 2]);
          if (!Number.isFinite(len) || len < 12) assert.fail(part + ' degenerate morph normal at ' + i / 4);
        }
      }
      const delta = new Float32Array(raw[target.POSITION]);
      assert.equal(delta.length, coords.length, part + ' morph count');
      assert.ok(delta.every(Number.isFinite), part + ' morph values');
    }
    vertices += count;
  }
}

for (const level of ['', '-low']) {
  for (const cut of ['f', 'm']) inspect('uniform-' + cut + level + '.glb', cut);
  for (const [i, { body }] of presets.entries()) inspect('head-' + i + level + '.glb', body);
}
assert.deepEqual(used, files, 'unused public rider data');
console.log('Verified', files.size, 'rider assets and', vertices, 'weighted vertices.');
