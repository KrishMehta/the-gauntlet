// The source mesh buffers are already quantized and laid out by mesh.py.
// Keep the model a portable glTF 2.0 file while shrinking the vertex streams.
import { readFileSync, writeFileSync } from 'node:fs';

import { MeshoptEncoder } from 'meshoptimizer';

await MeshoptEncoder.ready;
const [input, output] = process.argv.slice(2);
const doc = JSON.parse(readFileSync(input + '.json'));
const raw = readFileSync(input + '.bin');
const parts = [];
let cursor = 0;
doc.buffers.push({ extensions: { EXT_meshopt_compression: { fallback: true } }, byteLength: raw.length });
for (const [i, view] of doc.bufferViews.entries()) {
  const count = doc.accessors[i].count;
  const mode = view.target === 34963 ? 'TRIANGLES' : 'ATTRIBUTES';
  const data = new Uint8Array(raw.buffer, raw.byteOffset + view.byteOffset, view.byteLength);
  const byteStride = data.byteLength / count;
  const bytes = MeshoptEncoder.encodeGltfBuffer(data, count, byteStride, mode, 0);
  view.buffer = 1;
  view.extensions = {
    EXT_meshopt_compression: { buffer: 0, byteOffset: cursor, byteLength: bytes.byteLength, byteStride, count, mode }
  };
  const pad = (4 - (bytes.byteLength & 3)) & 3;
  parts.push(bytes, Buffer.alloc(pad));
  cursor += bytes.byteLength + pad;
}
doc.buffers[0].byteLength = cursor;
const json = Buffer.from(JSON.stringify(doc));
const space = Buffer.alloc((4 - (json.length & 3)) & 3, 32);
const size = json.length + space.length;
const ints = (...numbers) => Buffer.from(Uint32Array.from(numbers).buffer);
writeFileSync(
  output,
  Buffer.concat([
    ints(0x46546c67, 2, 28 + size + cursor, size, 0x4e4f534a),
    json,
    space,
    ints(cursor, 0x004e4942),
    ...parts
  ])
);
