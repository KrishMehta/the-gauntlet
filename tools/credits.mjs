import fs from 'node:fs';

const read = f => fs.readFileSync(f, 'utf8').trim();
const licenses = [
  'three/LICENSE',
  'meshoptimizer/LICENSE.md',
  'fflate/LICENSE',
  'vite/LICENSE.md',
  '@fontsource-variable/cinzel/LICENSE',
  '@fontsource-variable/crimson-pro/LICENSE'
];
const credit = read('ASSETS.md').replace(/^#+ /gm, '') + '\n\n';
const text =
  credit +
  licenses
    .map(
      f =>
        f.split('/').slice(0, -1).join('/') +
        '\n\n' +
        read('node_modules/' + f)
          .split('\n# Licenses of bundled dependencies')[0]
          .trimEnd()
    )
    .join('\n\n');
const geometry = 'Earcut 3.0.2\n\n' + read('tools/licenses/earcut-3.0.2.txt');
fs.writeFileSync('public/credits.txt', text + '\n\n' + geometry + '\n');
