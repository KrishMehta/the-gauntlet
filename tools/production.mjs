/** Package only the public game at the same paths on Vercel and the main site. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { game } from './game-paths.mjs';

const release = '.work/release';
const archive = 'deploy/compatibility';
const page = readFileSync(join(release, 'index.html'), 'utf8');
for (const tag of ['robots', 'googlebot']) {
  assert.ok(page.includes('<meta name="' + tag + '" content="noindex, nofollow, noarchive">'));
}
assert.ok(page.includes('src="/' + game.assets + '/build/'));

function files(root) {
  const paths = [];
  for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (entry.isDirectory()) continue;
    assert.ok(entry.isFile(), entry.name);
    const name = join(entry.parentPath, entry.name).slice(root.length + 1);
    if (name.startsWith('packs/')) {
      const hash = createHash('sha256')
        .update(readFileSync(join(root, name)))
        .digest('hex')
        .slice(0, 16);
      assert.ok(name.endsWith('-' + hash + '.bin'), name);
    }
    paths.push(name);
  }
  return paths;
}

// Old tabs still request immutable files by hash. Never replace a published URL with different bytes.
for (const name of files(archive)) {
  assert.match(name, /^(?:build\/[\w-]+-[\w-]{8}\.(?:mjs|css|woff2|webp)|packs\/[\w-]+-[0-9a-f]{16}\.bin)$/);
  const old = join(archive, name);
  const current = join(release, name);
  if (existsSync(current)) assert.ok(readFileSync(current).equals(readFileSync(old)), 'Immutable URL changed: ' + name);
  else copyFileSync(old, current);
}

const bundle = files(release);
rmSync('dist', { recursive: true, force: true });
for (const name of bundle) {
  assert.match(
    name,
    /^(?:index\.html|mark\.svg|credits\.txt|sounds\/[\w-]+\.mp3|build\/[\w-]+-[\w-]{8}\.(?:mjs|css|woff2|webp)|packs\/[\w-]+-[0-9a-f]{16}\.bin)$/
  );
  const path = name === 'index.html' ? game.page : join(game.assets, name);
  mkdirSync(dirname(join('dist', path)), { recursive: true });
  copyFileSync(join(release, name), join('dist', path));
}
console.log('Prepared', bundle.length, 'game files in dist/');
