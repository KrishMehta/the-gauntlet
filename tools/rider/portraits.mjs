/** Package the supplied portraits for the rider chooser at two resolutions.
 * Run with Node 24 and cwebp. The source PNGs stay outside the public site.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { presets } from '../../src/rider/pose.ts';

const folder = process.argv[2];
if (!folder) throw Error('Pass the folder containing the eleven named PNGs');
const out = fileURLToPath(new URL('../../src/rider/portraits/', import.meta.url));
mkdirSync(out, { recursive: true });
for (const { name } of presets) {
  const file = join(folder, name + '.png');
  const id = name.split(' ')[0].toLowerCase();
  for (const small of [false, true]) {
    const to = join(out, id + (small ? '-small' : '') + '.webp');
    execFileSync('cwebp', [
      '-quiet',
      '-m',
      '6',
      '-mt',
      '-q',
      small ? '84' : '91',
      '-sharp_yuv',
      ...(small ? ['-resize', '192', '0'] : []),
      '-metadata',
      'none',
      file,
      '-o',
      to
    ]);
    console.log(name, small ? 'thumbnail' : 'portrait', statSync(to).size);
  }
}
