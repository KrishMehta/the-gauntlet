/**
 * Optional geometry regression for the double landing, run separately from
 * fast unit tests. Compare the deformed meshes on each animation sample.
 * The tree splits by triangle centroids once. Refit bounds after skinning
 * each frame so only nearby triangle pairs need an edge intersection test.
 * This tests sampled crossings, not continuous contact or coincident faces.
 * Run with RATE=120 TO=24 node --import tsx tests/playability/pair.mjs
 */
import assert from 'node:assert/strict';

import * as T from 'three';

import { Eyrie } from '../../src/drake/index.ts';
import { landing } from '../../src/scene/field.ts';

function tree(triangles) {
  const box = new T.Box3();
  for (const tri of triangles) box.expandByPoint(tri.A).expandByPoint(tri.B).expandByPoint(tri.C);
  if (triangles.length < 10) return { box, triangles };
  const s = box.getSize(new T.Vector3()),
    axis = s.x > s.y && s.x > s.z ? 'x' : s.y > s.z ? 'y' : 'z';
  const q = tri => tri.A[axis] + tri.B[axis] + tri.C[axis];
  triangles.sort((a, b) => q(a) - q(b));
  const middle = Math.floor(triangles.length / 2);
  return { box, left: tree(triangles.slice(0, middle)), right: tree(triangles.slice(middle)) };
}

function refresh(root) {
  const { box, left, right, triangles } = root;
  box.makeEmpty();
  if (left) {
    refresh(left);
    refresh(right);
    box.union(left.box).union(right.box);
  } else for (const tri of triangles) box.expandByPoint(tri.A).expandByPoint(tri.B).expandByPoint(tri.C);
}

const ray = new T.Ray(),
  hit = new T.Vector3();

function edge(a, b, right) {
  ray.origin.copy(a);
  ray.direction.subVectors(b, a);
  return (
    ray.intersectTriangle(right.A, right.B, right.C, false, hit) && hit.distanceToSquared(a) <= ray.direction.lengthSq()
  );
}

function through({ A, B, C }, right) {
  return edge(A, B, right) || edge(B, C, right) || edge(C, A, right);
}

function contacts(a, b, log) {
  if (!a.box.intersectsBox(b.box)) return;
  if (a.left && (!b.left || a.box.max.x - a.box.min.x > b.box.max.x - b.box.min.x)) {
    contacts(a.left, b, log);
    contacts(a.right, b, log);
  } else if (b.left) {
    contacts(a, b.left, log);
    contacts(a, b.right, log);
  } else {
    for (const p of a.triangles)
      for (const q of b.triangles) {
        if (through(p, q) || through(q, p)) {
          log.count++;
          if (!log.hit) log.hit = hit.toArray().map(n => +n.toFixed(2));
          log.parts.add(p.part + ' : ' + q.part);
          log.range.expandByPoint(hit);
        }
      }
  }
}

function actor(beast) {
  const triangles = [],
    meshes = [];
  const fp = beast.wings[0].upper,
    sp = beast.wings[1].upper;
  for (const m of beast.group.children)
    if (m.isSkinnedMesh) {
      const geo = m.geometry,
        ix = geo.index.array;
      const pos = geo.attributes.position,
        skin = geo.attributes.skinIndex.array,
        weight = geo.attributes.skinWeight.array;
      const points = Array.from({ length: pos.count }, (_, i) => new T.Vector3().fromBufferAttribute(pos, i));
      for (let i = 0; i < ix.length; i += 3) {
        const a = ix[i],
          b = ix[i + 1],
          c = ix[i + 2];
        let max = 0,
          dom = -1;
        for (let j = 4 * a; j < 4 * a + 4; j++)
          if (weight[j] > max) {
            max = weight[j];
            dom = skin[j];
          }
        const part = m.name + ' ' + (dom >= sp ? '+X ' : dom >= fp ? '-X ' : '') + beast.bones[dom].name;
        triangles.push({ A: points[a], B: points[b], C: points[c], part });
      }
      meshes.push({ m, points });
    }
  assert.ok(triangles.length, 'Missing indexed skinned meshes');
  const root = tree(triangles);
  return {
    root,
    update() {
      for (const { m, points } of meshes)
        for (let i = 0; i < points.length; i++) m.getVertexPosition(i, points[i]).applyMatrix4(m.matrixWorld);
      refresh(root);
    }
  };
}

const e = new Eyrie({}),
  camera = new T.PerspectiveCamera(),
  audio = { cue() {}, fledgling() {} },
  p = new T.Vector3().copy(landing);
const a = actor(e.sentinel),
  b = actor(e.companion);
const start = Number(process.env.FROM ?? 0),
  end = Number(process.env.TO ?? 12),
  rate = Number(process.env.RATE ?? 24);
assert.ok(start >= 0 && end > start && Number.isFinite(end) && Number.isSafeInteger(rate) && rate > 0);
const frames = Math.floor((end - start) * rate) + 1;
let count = 0;
for (let i = 0; i < frames; i++) {
  const t = start + i / rate;
  e.finale(t, p, camera, audio, false);
  e.root.updateMatrixWorld(true);
  a.update();
  b.update();
  const log = { t, count: 0, range: new T.Box3(), parts: new Set() };
  contacts(a.root, b.root, log);
  if (log.count) {
    console.log(JSON.stringify({ ...log, parts: [...log.parts] }));
    count++;
  }
  if (i % rate === 0) console.error('checked t=' + t + ', ' + count + ' overlapping samples');
}
assert.equal(count, 0, 'Tairn and Andarna crossed during the encounter');
console.log('PASS', frames, 'frames at', rate, 'Hz');
