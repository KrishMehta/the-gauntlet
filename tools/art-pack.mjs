/** Group assets by when the scene actually needs them. The build checks the
 * decoder against every original file before writing any release output. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

import { unpackArt } from '../src/pack.ts';

function predict(input, w) {
  const flat = new Int16Array(new Uint8Array(input).buffer);
  const out = new Uint8Array(input.length);
  for (let i = flat.length - 1; i > 0; i--) flat[i] -= flat[i - 1];
  for (let i = flat.length - 1; i >= w; i--) flat[i] -= flat[i - w];
  for (let i = 0; i < flat.length; i++) {
    const code = (flat[i] << 1) ^ (flat[i] >> 15);
    out[i] = code;
    out[i + flat.length] = code >>> 8;
  }
  return out;
}

function groupBytes(input, stride) {
  const out = new Uint8Array(input.length);
  let n = 0;
  for (let j = 0; j < stride; j++) for (let i = j; i < input.length; i += stride) out[n++] = input[i];
  return out;
}

function arrange(key, input) {
  if (key === 'world/relief.bin') return predict(input, 257);
  if (key === 'world/valley.bin') return predict(input, 321);
  if (key === 'world/groves.bin') return groupBytes(input, 8);
  if (key === 'world/insolation.bin') {
    const split = 321 * 321 * 3;
    return Buffer.concat([groupBytes(input.subarray(0, split), 3), groupBytes(input.subarray(split), 6)]);
  }
  return input;
}

export function assembleArt(dir = 'public') {
  const files = new Map(),
    groups = new Map(),
    index = [];
  const contents = new Map(
    readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter(f => f.isFile() && !f.name.startsWith('.'))
      .map(f => join(f.parentPath, f.name).slice(dir.length + 1))
      .sort()
      .map(name => [name, readFileSync(join(dir, name))])
  );
  function category(key) {
    if (key.endsWith('.bin')) return 'terrain';
    if (key.startsWith('rider/')) {
      const file = key.split('/')[1];
      if (file.startsWith('hide')) return file.includes('-low') ? 'leather-light' : 'leather';
      // The six potential background cadets share one transfer. Additional
      // low-detail faces are only needed when racing that rider's ghost.
      const low = file.match(/^(?:head|face)-(\d+)-low\./);
      if (low && ![0, 1, 2, 3, 4, 6].includes(+low[1])) return 'visitor-' + low[1];
      if (file.includes('-low.')) return 'cadets';
      if (file.startsWith('uniform')) return file.slice(0, -4);
      const face = file.match(/^(?:head|face)-(\d+)\./);
      if (face) return 'rider-' + face[1];
      return 'grooming';
    }
    if (/^world\/(?:ridge|slopes)/.test(key)) return 'range-light';
    if (/^world\/(?:peak|strata)/.test(key)) return 'range';
    if (key.endsWith('-low.webp')) return 'rock-light';
    if (contents.has(key.replace(/\.webp$/, '-low.webp')) && key.endsWith('.webp')) return 'rock';
    if (key.endsWith('.webp')) return 'surfaces';
    return null;
  }
  for (const [key, buf] of contents) {
    const group = category(key);
    if (group === null) files.set(key, buf);
    else {
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push(key);
    }
  }
  let members = 0;
  function build(name, keys, part) {
    const raw = Buffer.concat(keys.map(k => arrange(k, contents.get(k))));
    const gzip = keys.some(k => k.endsWith('.glb') || k.endsWith('.bin'));
    const body = gzip ? gzipSync(raw, { level: 9 }) : raw;
    // Keep the macOS gzip OS byte from the original release so Linux produces the same URLs.
    if (gzip) body[9] = 19;
    const tag = createHash('sha256').update(body).digest('hex').slice(0, 16);
    const file = 'packs/' + name + (part ? '-' + part : '') + '-' + tag + '.bin';
    const pack = { file, bytes: body.length, gzip, members: keys.map(k => [k, contents.get(k).length]) };
    const decoded = unpackArt(pack, body);
    for (const k of keys) {
      assert.ok(contents.get(k).equals(new Uint8Array(decoded.get(k))), k + ' did not round-trip');
      members++;
    }
    index.push(pack);
    files.set(file, body);
  }
  for (const [name, keys] of groups) {
    let current = [],
      size = 0,
      part = 0;
    for (const k of keys) {
      const bytes = contents.get(k).length;
      if (size && size + bytes > 2400000) {
        build(name, current, part++);
        current = [];
        size = 0;
      }
      size += bytes;
      current.push(k);
    }
    build(name, current, part);
  }
  console.log('Verified', members, 'art assets in', index.length, 'lossless packages');
  return { index, files };
}

export function artPlugin(assets) {
  return {
    name: 'gauntlet-artwork',
    generateBundle() {
      for (const [fileName, source] of assets.files) this.emitFile({ type: 'asset', fileName, source });
    }
  };
}
