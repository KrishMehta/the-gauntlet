/** Stage only the release bundle in a separate checkout. Never pushes or deploys. */
import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

import { game, legacy, redirects } from './game-paths.mjs';

const site = resolve('.work/site'),
  release = resolve('.work/release');
const hash = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const scan = dir =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => relative(dir, join(entry.parentPath, entry.name)))
    .sort();
const read = p => readFileSync(p, 'utf8');
const git = (...args) => execFileSync('git', args, { cwd: site, encoding: 'utf8' }).trim();
assert.match(git('remote', 'get-url', 'origin'), /github\.com[:/]KrishMehta\/krishvmehta\.com(?:\.git)?$/);
const current = git('rev-parse', '--show-toplevel');
assert.equal(current, site);
const { assets, page, route } = game;
const html = read(join(release, 'index.html'));
assert.match(html, /name="robots" content="noindex, nofollow, noarchive"/);
assert.ok(html.includes('src="/' + assets + '/build/'));
const orig = JSON.parse(git('show', 'HEAD:vercel.json'));
const { headers, redirects: rules, ...config } = JSON.parse(read(join(site, 'vercel.json')));
delete orig.headers;
delete orig.redirects;
assert.deepEqual(orig, config);
assert.deepEqual(rules, redirects);
assert.deepEqual(
  headers.slice(0, 4).map(h => h.source),
  [route, route + '/', '/' + page, '/' + assets + '/:path*']
);
for (const h of headers.slice(0, 4))
  assert.deepEqual(h.headers, [{ key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' }]);
assert.deepEqual(
  headers.slice(4),
  ['packs', 'build'].map(dir => ({
    source: '/' + assets + '/' + dir + '/:path*',
    headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }]
  }))
);
const bundle = scan(release);
for (const src of bundle) {
  if (src.startsWith('packs/')) assert.ok(src.endsWith('-' + hash(join(release, src)).slice(0, 16) + '.bin'), src);
  if (src.startsWith('build/')) assert.match(src, /-[a-zA-Z0-9_-]{8}\.(?:css|mjs|woff2|webp)$/);
  assert.ok(!/(secret|debug|^\.|\/\.|test|\.map$)/i.test(src), src);
  assert.match(
    src,
    /^(?:index\.html|mark\.svg|credits\.txt|(?:packs|rider|materials|world|drake|build|sounds)\/[a-zA-Z0-9_-]+\.(?:mjs|css|mp3|woff2|webp|bin|glb))$/
  );
}
const map = src => (src === 'index.html' ? page : join(assets, src));
const previous = existsSync(join(site, legacy.page)) ? legacy : game;
if (previous === legacy) {
  assert.ok(!existsSync(join(site, page)) && !existsSync(join(site, assets)));
  for (const file of scan(join(site, legacy.assets))) {
    if (/^(build|packs)\//.test(file))
      assert.equal(hash(join(site, legacy.assets, file)), hash(join(release, file)), file);
  }
}
if (existsSync(join(site, previous.page)) || existsSync(join(site, previous.assets))) {
  assert.match(read(join(site, previous.page)), /<title>THE GAUNTLET<\/title>/);
  assert.ok(lstatSync(join(site, previous.assets)).isDirectory());
  const backup = resolve('.work/previous-bundles/' + Date.now());
  mkdirSync(backup, { recursive: true });
  renameSync(join(site, previous.page), join(backup, previous.page));
  renameSync(join(site, previous.assets), join(backup, 'files'));
}
for (const src of bundle) {
  const destination = join(site, map(src));
  mkdirSync(dirname(destination), { recursive: true });
  copyFileSync(join(release, src), destination);
}
execFileSync(process.execPath, ['scripts/build.mjs'], { cwd: site, stdio: 'inherit' });
const baseline = JSON.parse(read('.work/baseline/routes.json'));
const origPaths = scan(join(site, 'dist')).filter(path => !path.startsWith(assets + '/') && path !== page);
for (const path of origPaths) {
  const route = '/' + path.replace(/^index\.html$/, '').replace(/\.html$/, '');
  assert.equal(hash(join(site, 'dist', path)), baseline[route]?.hash, route);
}
assert.equal(origPaths.length, 39);
for (const path of bundle) assert.equal(hash(join(site, 'dist', map(path))), hash(join(release, path)), path);
for (const slug of [game.slug, legacy.slug]) {
  assert.ok(!read(join(site, 'dist/sitemap.xml')).includes(slug));
  assert.ok(!read(join(site, 'dist/index.html')).includes(slug));
}
const files = git('status', '--porcelain', '--no-renames', '--untracked-files=all').split('\n').filter(Boolean);
for (const line of files) {
  const [status, file] = line.trim().split(/\s+(.+)/);
  if (status === 'D' && (file === legacy.page || file.startsWith(legacy.assets + '/'))) continue;
  assert.ok([page, 'scripts/build.mjs', 'vercel.json'].includes(file) || file.startsWith(assets + '/'), line);
}
console.log('Staged', bundle.length, 'isolated files. Byte-identical originals:', origPaths.length);
