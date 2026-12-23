import { gunzipSync } from 'three/addons/libs/fflate.module.js';

/** A manifest is compiled into the application chunk. Every archive is
 * immutable and identified by the bytes actually sent to the browser. */
export type ArtPack = {
  file: string;
  bytes: number;
  gzip: boolean;
  members: [name: string, bytes: number][];
};

// Heights are signed 16-bit little endian samples. Predict neighbours across
// columns and rows, then group the low and high bytes before compression.
function height(data: Uint8Array, columns: number) {
  const n = data.length / 2;
  const flat = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const encoded = data[i] | (data[i + n] << 8);
    flat[i] = (encoded >>> 1) ^ -(encoded & 1);
  }
  for (let i = columns; i < n; i++) flat[i] += flat[i - columns];
  for (let i = 1; i < n; i++) flat[i] += flat[i - 1];
  return flat.buffer;
}

function interleave(input: Uint8Array, out: Uint8Array, stride: number) {
  let at = 0;
  for (let j = 0; j < stride; j++) {
    for (let i = j; i < out.length; i += stride) out[i] = input[at++];
  }
}

function recover(key: string, data: Uint8Array): ArrayBuffer {
  if (key === 'world/valley.bin') return height(data, 321);
  if (key === 'world/relief.bin') return height(data, 257);
  if (key === 'world/groves.bin' || key === 'world/insolation.bin') {
    const out = new Uint8Array(data.length);
    if (key === 'world/groves.bin') interleave(data, out, 8);
    else {
      const light = 321 * 321 * 3;
      interleave(data.subarray(0, light), out.subarray(0, light), 3);
      interleave(data.subarray(light), out.subarray(light), 6);
    }
    return out.buffer;
  }
  // All clients own their data, including the mesh decoder and ImageBitmap.
  // A view on the archive would keep the entire transfer buffer alive.
  return new Uint8Array(data).buffer;
}

export function unpackArt(pack: ArtPack, raw: Uint8Array) {
  if (raw.length !== pack.bytes) throw Error('The art transfer is incomplete');
  const data = pack.gzip ? gunzipSync(raw) : raw;
  const out = new Map<string, ArrayBuffer>();
  let offset = 0;
  for (const [key, size] of pack.members) {
    if (size <= 0 || offset + size > data.length || out.has(key)) throw Error('Invalid art archive');
    out.set(key, recover(key, data.subarray(offset, offset + size)));
    offset += size;
  }
  if (data.length !== offset) throw Error('Unexpected artwork length');
  return out;
}
