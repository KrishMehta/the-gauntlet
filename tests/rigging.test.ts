import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Box3, Mesh, Scene, Triangle, Vector3 } from 'three';

import { Rigging } from '../src/scene/rigging';
import type { Kit } from '../src/scene/kit';
import { plan } from '../tools/route';

// Use the actual triangles rather than only the obstacle hit boxes. The
// timber carrying the last sphere sits just below the path to the first bar.
test('fixed hoists leave a clear corridor on both suspended ascents', () => {
  const scene = new Scene();
  new Rigging(scene, { mat: {} } as Kit);
  const track: Vector3[] = [];
  const run = plan({
    watch: (r, t) => {
      if (t % 3 === 0 && (r.row === 1 || r.row === 2)) track.push(new Vector3(r.p.x, r.p.y, r.p.z));
    }
  });
  assert.ok(run.done && track.length > 400);
  const box = new Box3(),
    face = new Triangle(),
    point = new Vector3(),
    nearest = new Vector3();
  let total = 0;
  // The fixed carpentry belongs to the scene. Moving iron tops, chains,
  // bars and spheres are separate groups with their own contact tests.
  for (const mesh of scene.children) {
    if (!(mesh instanceof Mesh)) continue;
    const index = mesh.geometry.index,
      vertices = mesh.geometry.attributes.position;
    for (let i = 0; i < index.count; i += 3) {
      face.a.fromBufferAttribute(vertices, index.getX(i));
      face.b.fromBufferAttribute(vertices, index.getX(i + 1));
      face.c.fromBufferAttribute(vertices, index.getX(i + 2));
      box.setFromPoints([face.a, face.b, face.c]).expandByScalar(1.15);
      box.min.y -= 1.8;
      total++;
      for (const sole of track) {
        if (!box.containsPoint(sole)) continue;
        for (const height of [0.12, 0.4, 0.68, 0.96, 1.24, 1.52, 1.8]) {
          point.copy(sole).y += height;
          face.closestPointToPoint(point, nearest);
          assert.ok(point.distanceTo(nearest) > 1.1, mesh.name + ' at ' + nearest.toArray());
        }
      }
    }
  }
  assert.ok(total > 1000);
});
