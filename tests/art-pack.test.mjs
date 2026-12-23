import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';

import { assembleArt } from '../tools/art-pack.mjs';

test('game packs keep the original gzip header and hash the bytes served to players', t => {
  const dir = mkdtempSync(join(tmpdir(), 'gauntlet-pack-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const original = Buffer.from('sample terrain');
  writeFileSync(join(dir, 'sample.bin'), original);
  const { files, index } = assembleArt(dir);
  const body = files.get(index[0].file);
  assert.equal(body[9], 19);
  assert.deepEqual(gunzipSync(body), original);
  const hash = createHash('sha256').update(body).digest('hex').slice(0, 16);
  assert.equal(index[0].file, 'packs/terrain-' + hash + '.bin');
});
