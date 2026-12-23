// Lower-detail clothing and heads for waiting cadets. All retained attributes
// and expression deltas use the same index remap to keep deformations stable.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { MeshoptSimplifier } from 'meshoptimizer';

await MeshoptSimplifier.ready;
const cache = fileURLToPath(new URL('.work/', import.meta.url));
const out = process.env.RIDER_STAGING
  ? cache + 'rebuild/'
  : fileURLToPath(new URL('../../public/rider/', import.meta.url));
const compress = fileURLToPath(new URL('./compress.mjs', import.meta.url));
const targets = {
  Uniform: 10400,
  StowedGrip: 210,
  HeldBlade: 210,
  Carving: 180,
  Hair: 3500,
  Face: 2200,
  Eyes: 340,
  Brow: 110,
  Lashes: 124
};

// The two halves of each hanging plait weave around one another. Edge
// collapse would reduce both to disconnected pieces. Keep one continuous
// strand, widening its cross-section to fill the space occupied by the pair.
function hangingBraids(attrs, positions) {
  const result = [];
  const n = attrs.length / 5;
  const core = i => i < n && attrs[i * 5 + 3] > 0.025 && attrs[i * 5 + 3] < 0.2;
  const origin = [0, 1.657, -0.038];
  let phase = 0;
  for (let i = 0; i < n;) {
    if (!core(i)) {
      i++;
      continue;
    }
    // Groom.core writes a complete row at v=0 followed by increasing v.
    // The original UV seam, normals and bone weights survive the remap.
    const start = i;
    while (core(i) && attrs[i * 5 + 4] < 0.01) i++;
    const stride = i - start;
    if (stride < 5) throw Error('Invalid plait cross-section');
    while (core(i) && attrs[i * 5 + 4] > 0.01) i += stride;
    if (phase++ % 2) continue;
    const last = (i - start) / stride - 1;
    const segments = last > 39 ? 13 : 7;
    const vertex = (r, c) => start + Math.round((r * last) / segments) * stride + Math.round((c * (stride - 1)) / 4);
    for (let r = 0; r <= segments; r++) {
      // Raise the roots just enough to compensate for the straighter chords.
      const row = vertex(r, 0);
      const lift = 0.037 * Math.min(1, (1 - r / segments) * 2.5);
      for (let k = 0; k < 3; k++) {
        const p = c => positions[(row + c) * 3 + k];
        const middle = 0.5 * (p(0) + p(Math.floor(stride / 2)));
        const high = (p(0) - middle) * 1.12;
        const wide = (p(1) - p(stride - 2)) * 0.96;
        const center = middle + (middle - origin[k]) * lift;
        const profile = [high, wide, -high, -wide, high];
        for (let c = 0; c < 5; c++) positions[3 * vertex(r, c) + k] = center + profile[c];
      }
      if (!r) continue;
      for (let c = 0; c < 4; c++) {
        const a = vertex(r - 1, c),
          b = vertex(r - 1, c + 1),
          d = vertex(r, c),
          e = vertex(r, c + 1);
        result.push(a, b, d, b, e, d);
      }
    }
  }
  return result;
}

// Preserve the scalp separately from the opaque braid cores and broad
// locks. The finer flyaways in fibres.py are subpixel on waiting riders.
function distantHair(name, indices, positions, attrs, roots, target) {
  const scalp = [],
    cores = [],
    locks = [];
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i],
      b = indices[i + 1],
      c = indices[i + 2];
    const u = attrs[a * 5 + 3];
    if (u > 0.75) scalp.push(a, b, c);
    else if (u > 0.025 && u < 0.2) cores.push(a, b, c);
    else if (u > 0.2 && u < 0.35) locks.push(a, b, c);
  }
  function reduce(group, budget) {
    if (group.length <= budget * 3) return group;
    const flags = ['Permissive', 'RegularizeLight'];
    if (group === locks) flags.push('Prune');
    const [simple] = MeshoptSimplifier.simplifyWithAttributes(
      Uint32Array.from(group),
      positions,
      3,
      attrs,
      5,
      [0.003, 0.003, 0.003, 0.002, 0.002],
      group === scalp ? roots : null,
      budget * 3,
      0.072,
      flags
    );
    return simple;
  }
  const out = [...reduce(scalp, 1250)];
  if (name === 'head-1') {
    out.push(...hangingBraids(attrs, positions));
  } else {
    out.push(...reduce(cores, 1480));
    out.push(...reduce(locks, Math.max(0, target - out.length / 3)));
  }
  return Uint32Array.from(out);
}

const names = process.argv.slice(2);
const resized = new Set();
if (!names.length) names.push('uniform-f', 'uniform-m', ...Array.from({ length: 11 }, (_, i) => 'head-' + i));
for (const name of names) {
  const path = cache + name;
  const doc = JSON.parse(readFileSync(path + '.json', 'utf8'));
  const raw = readFileSync(path + '.bin');
  const updates = new Map();
  let count = 0;
  const bytes = i => {
    const view = doc.bufferViews[i];
    return new Uint8Array(raw.buffer, raw.byteOffset + view.byteOffset, view.byteLength);
  };
  const asType = (type, i) => {
    const array = bytes(i);
    return new type(array.buffer, array.byteOffset, array.byteLength / type.BYTES_PER_ELEMENT);
  };
  for (const mesh of doc.meshes) {
    const prim = mesh.primitives[0];
    const ids = prim.attributes;
    // A close-up groom can cross the 16-bit limit even when the
    // simplified mesh will fit. Match the exporter's source index width.
    const index = doc.accessors[prim.indices];
    const type = index.componentType === 5125 ? Uint32Array : Uint16Array;
    const indices = Uint32Array.from(asType(type, prim.indices));
    if (indices.length !== index.count) throw Error('Bad source indices for ' + mesh.name);
    const positions = asType(Float32Array, ids.POSITION);
    const target = mesh.name.startsWith('Kit') ? 2200 : targets[mesh.name];
    if (!target) throw Error('Missing detail budget for ' + mesh.name);
    const normals = asType(Int8Array, ids.NORMAL);
    const uv = asType(Uint16Array, ids.TEXCOORD_0);
    // Hold the roots of the cropped scalp (last hair atlas island) in place.
    // This prevents thin fringes being collapsed into the face on distant riders.
    const hairline = mesh.name === 'Hair' ? new Uint8Array(positions.length / 3) : null;
    // The crown braid, cornrows and undercut need separate budgets for the
    // scalp and silhouette. Keep a single pass for the shorter hairstyles.
    const layered = hairline && ['head-0', 'head-1', 'head-6'].includes(name);
    const attrs = new Float32Array((positions.length / 3) * 5);
    for (let i = 0; i < positions.length / 3; i++) {
      attrs[i * 5] = normals[i * 4] / 127;
      attrs[i * 5 + 1] = normals[i * 4 + 1] / 127;
      attrs[i * 5 + 2] = normals[i * 4 + 2] / 127;
      attrs[i * 5 + 3] = uv[i * 2] / 65535;
      attrs[i * 5 + 4] = uv[i * 2 + 1] / 65535;
      if (hairline && attrs[i * 5 + 3] > 0.75 && attrs[i * 5 + 4] < (layered ? 0.028 : 0.06)) hairline[i] = 1;
    }
    const normalWeight = mesh.name === 'Face' ? 0.003 : 0.001;
    const weights = [normalWeight, normalWeight, normalWeight, 0.004, 0.004];
    // Preserve the neck and lip texture seams. A collapse across either
    // of them samples an unrelated region of the face on distant cadets.
    const flags = mesh.name === 'Face' ? ['Prune', 'RegularizeLight'] : ['Permissive', 'Prune', 'RegularizeLight'];
    const simple = layered
      ? distantHair(name, indices, positions, attrs, hairline, target)
      : MeshoptSimplifier.simplifyWithAttributes(
          indices,
          positions,
          3,
          attrs,
          5,
          weights,
          hairline,
          target * 3,
          0.047,
          flags
        )[0];
    const [remap, size] = MeshoptSimplifier.compactMesh(simple);
    if (size > 65535) throw Error('Too many vertices for a reduced ' + mesh.name);
    const lowIndices = Uint16Array.from(simple);
    updates.set(prim.indices, Buffer.from(lowIndices.buffer));
    index.componentType = 5123;
    index.count = lowIndices.length;
    count += lowIndices.length / 3;
    for (const attr of [...Object.values(ids), ...(prim.targets || []).flatMap(t => Object.values(t))]) {
      const source = bytes(attr),
        stride = doc.bufferViews[attr].byteStride;
      const targetData = Buffer.alloc(stride * size);
      for (let k = 0; k < remap.length; k++) {
        if (remap[k] === 0xffffffff) continue;
        targetData.set(source.subarray(k * stride, (k + 1) * stride), remap[k] * stride);
      }
      const accessor = doc.accessors[attr];
      accessor.count = size;
      if (accessor.min) {
        const p = new Float32Array(targetData.buffer, targetData.byteOffset, size * 3);
        accessor.min = [Infinity, Infinity, Infinity];
        accessor.max = [-Infinity, -Infinity, -Infinity];
        for (let i = 0; i < p.length; i++) {
          const j = i % 3;
          accessor.min[j] = Math.min(accessor.min[j], p[i]);
          accessor.max[j] = Math.max(accessor.max[j], p[i]);
        }
      }
      updates.set(attr, targetData);
    }
  }
  const chunks = [];
  let cursor = 0;
  for (const [i, view] of doc.bufferViews.entries()) {
    const data = updates.get(i) || bytes(i);
    view.byteOffset = cursor;
    view.byteLength = data.byteLength;
    const pad = (4 - (data.byteLength % 4)) % 4;
    chunks.push(data, Buffer.alloc(pad));
    cursor += data.byteLength + pad;
  }
  for (const image of doc.images) {
    if (!/^(?:hide|groom|face-|skin-n)/.test(image.uri)) continue;
    const skin = image.uri === 'skin-n.webp';
    const size = skin ? 96 : image.uri.startsWith('face-') ? 224 : image.uri.startsWith('hide') ? 640 : 256;
    const filename = image.uri.replace('.webp', '-low.webp');
    if (!resized.has(filename)) {
      execFileSync('cwebp', [
        '-quiet',
        '-q',
        skin ? '67' : '82',
        '-resize',
        String(size),
        '0',
        out + image.uri,
        '-o',
        out + filename
      ]);
      resized.add(filename);
    }
    image.uri = filename;
  }
  doc.buffers[0].byteLength = cursor;
  writeFileSync(path + '-low.json', JSON.stringify(doc));
  writeFileSync(path + '-low.bin', Buffer.concat(chunks));
  execFileSync(process.execPath, [compress, path + '-low', out + name + '-low.glb']);
  console.log(name, count, 'triangles');
}
