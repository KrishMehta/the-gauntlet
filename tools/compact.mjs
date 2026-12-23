// Run from the project root after generating the material and cloud maps.
// node --import tsx tools/compact.mjs
import { execFileSync } from 'node:child_process';
import { statSync } from 'node:fs';

import { lowWidths } from '../src/textures.ts';

let bytes = 0,
  count = 0;
for (const [stem, width] of Object.entries(lowWidths)) {
  for (const suffix of stem.startsWith('materials/') ? ['', '-n'] : ['']) {
    const file = stem + suffix + '.webp';
    const output = 'public/' + stem + suffix + '-low.webp';
    execFileSync('cwebp', [
      '-quiet',
      '-resize',
      String(width),
      '0',
      '-q',
      suffix ? '95' : '92',
      '-m',
      '3',
      '-sharp_yuv',
      'public/' + file,
      '-o',
      output
    ]);
    bytes += statSync(output).size;
    count++;
  }
}
console.log(`Generated ${count} Low graphics textures, ${bytes} bytes.`);
