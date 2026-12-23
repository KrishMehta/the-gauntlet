import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const source = '.work/source';
const out = 'public/materials';
const names = {
  sparse_grass: ['grass', 1024],
  dark_rock_02: ['strata', 2048],
  lichen_rock: ['schist', 1024],
  rough_wood: ['timber', 1024],
  knotted_pine_bark: ['bark', 1024],
  rusty_metal_02: ['forge', 768],
  granite_wall: ['granite', 1024],
  cobblestone_large_01: ['cobble', 1024],
  rocky_terrain: ['grit', 1024],
  rock_01: ['stone', 1024]
};
for (const p of [source, out]) fs.mkdirSync(p, { recursive: true });

async function grab(url, file) {
  if (fs.existsSync(file)) return;
  if (!/^https:\/\/(dl|api)\.polyhaven\.(com|org)\//.test(url)) throw Error(url);
  const part = file + '.part';
  await run('curl', ['-fsSL', '--retry', '3', '-A', 'TheGauntlet/1.0 (krishvmehta.com)', url, '-o', part]);
  fs.renameSync(part, file);
}

async function get(id) {
  const file = source + '/' + id + '.json';
  await grab('https://api.polyhaven.com/files/' + id, file);
  const data = JSON.parse(fs.readFileSync(file));
  if (names[id]) {
    let [label, width] = names[id];
    for (const [ch, suffix, q] of [
      ['Diffuse', '', 86],
      ['nor_gl', '-n', 78]
    ]) {
      const sel = data[ch]?.[width > 1024 ? '2k' : '1k']?.jpg;
      if (!sel) throw Error('Missing channel ' + id + ' ' + ch);
      const src = source + '/' + id + suffix + '.jpg';
      await grab(sel.url, src);
      await run('cwebp', [
        '-quiet',
        '-q',
        String(q),
        '-m',
        '6',
        '-resize',
        String(width),
        '0',
        src,
        '-o',
        out + '/' + label + suffix + '.webp'
      ]);
    }
  } else {
    const model = data.gltf['1k'].gltf;
    for (const [name, v] of [[id + '.gltf', model], ...Object.entries(model.include)]) {
      const dst = path.resolve(source, id, name);
      if (!dst.startsWith(path.resolve(source, id) + '/')) throw Error(name);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      await grab(v.url, dst);
    }
  }
  console.log('ready', id);
}

const queue = [...Object.keys(names), 'rock_face_02', 'rock_face_01', 'fern_02', 'boulder_01'];
if (process.argv[2]) queue.splice(0, queue.length, ...queue.filter(id => process.argv.slice(2).includes(id)));
await Promise.all(
  Array.from({ length: 3 }, async () => {
    while (queue.length)
      try {
        await get(queue.shift());
      } catch (e) {
        console.warn(e.message);
        process.exitCode = 1;
      }
  })
);
