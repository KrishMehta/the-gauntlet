/** A browser with the previous game open may still need a rider, a map or
 * the other costume. Keep the specified generation of immutable
 * dependencies, without retaining its HTML or referencing it from the new page.
 * Accept either the previous release branch or a complete website build.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { game, legacy } from './game-paths.mjs';

assert.ok(process.argv[2], 'Pass the previous production dist directory');
const site = resolve(process.argv[2]);
const packaged = !existsSync(join(site, game.page)) && !existsSync(join(site, legacy.page));
const previous = packaged || existsSync(join(site, game.page)) ? game : legacy;
const old = packaged ? site : join(site, previous.assets);
const archive = resolve('deploy/compatibility');
const page = readFileSync(join(site, packaged ? 'index.html' : previous.page), 'utf8');
assert.match(page, /<title>THE GAUNTLET<\/title>/);
assert.match(page, /name="robots" content="noindex, nofollow, noarchive"/);
assert.ok(page.includes('/' + previous.assets + '/build/'));
const remaining = new Map();
for (const dir of ['packs', 'build']) {
  for (const entry of readdirSync(join(old, dir), { withFileTypes: true })) {
    assert.ok(entry.isFile(), entry.name);
    assert.match(
      entry.name,
      dir === 'build' ? /^[\w-]+-[\w-]{8}\.(?:css|mjs|woff2|webp)$/ : /^[\w-]+-[0-9a-f]{16}\.bin$/
    );
    remaining.set(entry.name, join(dir, entry.name));
  }
}
// Only walk files reachable from the previous entry point. The URL migration
// also preserves every versioned file that used the legacy route.
const queue = [page];
const missing = [];
for (const code of queue) {
  for (const [name, file] of remaining) {
    if (previous !== legacy && !code.includes(name)) continue;
    remaining.delete(name);
    const data = readFileSync(join(old, file));
    if (name.endsWith('.bin'))
      assert.ok(name.endsWith('-' + createHash('sha256').update(data).digest('hex').slice(0, 16) + '.bin'));
    if (/\.(?:css|mjs)$/.test(name)) queue.push(data.toString('utf8'));
    if (existsSync(join(archive, file))) {
      assert.ok(readFileSync(join(archive, file)).equals(data), 'Immutable URL collision at ' + file);
    } else missing.push(file);
  }
}
assert.ok(queue.length >= 3, 'Expected an entry point and a stylesheet');
for (const file of missing) copyFileSync(join(old, file), join(archive, file));
console.log('Retained', missing.length, 'previously published dependencies for open tabs');
