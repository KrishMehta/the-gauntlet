import assert from 'node:assert/strict';
import { test } from 'node:test';

import * as T from 'three';

import { sculpt } from '../src/drake/anatomy';
import { animate, landingPose, soar } from '../src/drake/pose';
import { DragonPortrait } from '../src/drake/portrait';
import { Eyrie } from '../src/drake';
import { LIP, SUMMIT } from '../src/sim/course';
import { landing, perch } from '../src/scene/field';
import { bondFor, bondLabel, flightOrder } from '../src/drake/bonds';
import { LIAM, presets } from '../src/rider/pose';
import type { Soundscape } from '../src/sound';

const m = new T.MeshStandardMaterial();
const art = { hide: m, horn: m, sail: m, fire: new T.MeshBasicMaterial() };
test('all dragon vertices have normalized positive skin weights and a valid skeleton', () => {
  for (const spec of flightOrder)
    for (const full of [true, false]) {
      const d = sculpt(full, art, spec);
      assert.equal(d.group.name, spec.name);
      if (full) assert.equal(d.eyes.length, 2);
      assert.equal(d.wings.length, 2);
      assert.equal(d.limbs.length, 4);
      assert.ok(d.bones.length > 40);
      for (const s of d.group.children) {
        if (!(s instanceof T.SkinnedMesh)) continue;
        const attrs = s.geometry.attributes;
        const weights = attrs.skinWeight.array;
        const ids = attrs.skinIndex.array;
        for (let n = 0; n < weights.length; n += 4) {
          assert.ok(Math.abs(weights[n] + weights[n + 1] + weights[n + 2] + weights[n + 3] - 1) < 1e-5);
          for (let j = n; j < n + 4; j++) assert.ok(weights[j] >= 0 && ids[j] < d.bones.length);
        }
        for (const attr of Object.values(attrs)) assert.ok(attr.array.every(Number.isFinite));
      }
    }
});
test('the landing plants all four feet through the compression and the roar', () => {
  for (const spec of flightOrder) {
    const d = sculpt(true, art, spec),
      tmp = new T.Vector3();
    const parts = d.group.children.filter(s => s instanceof T.SkinnedMesh) as T.SkinnedMesh[];
    for (const t of [6.015, 6.18, 6.45, 7.1, 7.94, 8.5, 9.86, 10.5, 11.1, 16.35]) {
      animate(d, landingPose(t));
      d.group.updateMatrixWorld(true);
      const min = [Infinity, Infinity, Infinity, Infinity];
      for (const p of parts) {
        const base = p.geometry.attributes.position;
        for (let i = 0; i < base.count; i++) {
          const y = p.getVertexPosition(i, tmp).y;
          assert.ok(y > -0.044, 'underground at ' + t + ' in ' + p.name + ' y ' + y);
          if (base.getY(i) > 0.57) continue;
          const k = (base.getZ(i) > 0 ? 0 : 2) + (base.getX(i) > 0 ? 1 : 0);
          min[k] = Math.min(min[k], y);
        }
      }
      assert.ok(
        min.every(y => Math.abs(y) < 0.038),
        spec.name + ' paw height ' + min.join(',')
      );
    }
  }
});
test('a second flight restores the same skeleton after the first landing', () => {
  const d = sculpt(true, art);
  const get = () => {
    animate(d, soar(4, 3.1, 0.122));
    d.group.updateMatrixWorld(true);
    return d.bones.map(b => b.matrixWorld.toArray());
  };
  const initial = get();
  animate(d, landingPose(6.21));
  animate(d, landingPose(10.76));
  assert.deepEqual(get(), initial);
});
test('camera cut, moving light target and both sets of audio cues fire once', () => {
  const d = new Eyrie(art);
  const camera = new T.PerspectiveCamera(56, 1.77, 0.07, 6500);
  const log: string[] = [];
  const replies: string[] = [];
  const sound = {
    cue(name: string) {
      log.push(name);
    },
    fledgling(name: string) {
      replies.push(name);
    }
  } as Soundscape;
  const rider = { x: SUMMIT.x, y: SUMMIT.y, z: -LIP - 3.27 };
  for (let i = 0; i < 337; i++) {
    d.finale(i / 30, rider, camera, sound, false);
    assert.ok(camera.matrixWorld.elements.every(Number.isFinite));
    assert.ok(camera.fov > 30 && camera.fov < 65);
  }
  const p = d.sentinel.group.position;
  assert.ok(p.distanceTo(new T.Vector3(landing.x, landing.y, landing.z)) < 1e-7);
  assert.deepEqual(log, ['wing', 'wing', 'impact', 'roar']);
  assert.ok(d.patrol.every(a => !a.group.visible));
  assert.ok(d.companion!.group.position.distanceTo(perch.clone().add(landing)) < 1e-7);
  assert.deepEqual(replies, ['wing', 'wing', 'land', 'reply']);
  // Inspecting the unlocked rider uses a separate off-axis portrait lens.
  // Backing out must not play the descent again or retain the shifted lens.
  camera.setViewOffset(177, 100, 34, 21, 177, 100);
  d.flight(0.016, 13, rider, camera, 3);
  d.finale(11.3, rider, camera, sound, false);
  assert.equal(camera.view?.enabled, false);
  assert.equal(log.length, 4);
  assert.equal(replies.length, 4);
});

const summit = { x: SUMMIT.x, y: SUMMIT.y, z: -LIP - 3.27 };
const silent = { cue() {}, fledgling() {} } as Soundscape;
test('the eleven roster choices keep their named bonds, including Liam last', () => {
  const d = new Eyrie(art);
  const names = [
    'Tairn',
    'Andarna',
    'Feirge',
    'Aotrom',
    'Sliseag',
    'Deigh',
    'Baide',
    'Cath',
    'Glane',
    'Cuir',
    'Sgaeyl',
    'Chradh'
  ];
  assert.deepEqual(
    d.patrol.map(a => a.spec.name),
    names
  );
  assert.ok(d.patrol.every(a => !a.full));
  assert.equal(bondLabel(LIAM), 'Deigh');
  const expected = [
    'Violet/Tairn & Andarna',
    'Rhiannon/Feirge',
    'Ridoc/Aotrom',
    'Sawyer/Sliseag',
    'Jack/Baide',
    'Dain/Cath',
    'Imogen/Glane',
    'Bodhi/Cuir',
    'Xaden/Sgaeyl',
    'Garrick/Chradh',
    'Liam/Deigh'
  ];
  const actual = presets.map((r, i) => {
    d.choose(i);
    const chosen = d.companion ? [d.sentinel, d.companion] : [d.sentinel];
    assert.ok(chosen.every(a => a.full));
    assert.deepEqual(
      chosen.map(a => a.spec),
      bondFor(i)
    );
    assert.equal(d.root.children.length, names.length + chosen.length);
    return r.name.split(' ')[0] + '/' + bondLabel(i);
  });
  assert.deepEqual(actual, expected);
});

test('selecting another rider releases both close models without rebuilding the patrol', () => {
  const d = new Eyrie(art),
    pair = [d.sentinel, d.companion!];
  const sky = [...d.patrol];
  let released = 0;
  for (const a of pair)
    for (const mesh of a.group.children)
      if (mesh instanceof T.SkinnedMesh) {
        mesh.geometry.addEventListener('dispose', () => released++);
      }
  d.choose(0);
  assert.equal(released, 0);
  d.choose(8);
  assert.equal(d.sentinel.spec.name, 'Sgaeyl');
  assert.equal(d.companion, undefined);
  assert.equal(released, 8);
  assert.ok(pair.every(a => !a.group.parent));
  const cam = new T.PerspectiveCamera(55, 16 / 9, 0.07, 6000);
  d.finale(10.5, summit, cam, silent, false);
  assert.deepEqual(
    d.root.children.filter(g => g.visible).map(g => g.name),
    ['Sgaeyl']
  );
  d.choose(0);
  assert.ok(d.patrol.every((a, i) => a === sky[i]));
  assert.ok(d.companion);
  assert.notEqual(d.companion, pair[1]);
});

test('both eyes of each bonded dragon are framed beside or above the score', () => {
  const d = new Eyrie(art),
    v = new T.Vector3();
  for (const i of presets.keys()) {
    d.choose(i);
    for (const aspect of [390 / 844, 1, 1.04, 4 / 3, 16 / 9, 844 / 390, 844 / 292]) {
      const cam = new T.PerspectiveCamera(56, aspect, 0.07, 6300);
      for (const reduced of [false, true])
        for (const t of [10.5, 11.32, 13.55, 18, 32]) {
          d.finale(t, summit, cam, silent, reduced);
          for (const a of [d.sentinel, d.companion]) {
            if (!a) continue;
            a.group.updateMatrixWorld(true);
            for (const k of a.eyes) {
              a.bones[k].getWorldPosition(v).project(cam);
              const x = (1 + v.x) / 2,
                y = (1 - v.y) / 2;
              assert.ok(
                Math.abs(v.z) < 1 &&
                  x < 0.992 &&
                  y > 0.02 &&
                  y < 0.94 &&
                  (aspect <= 1 ? x > 0.05 && y < 0.45 : x > 0.535),
                a.spec.name + ' ' + aspect + ' at ' + t + ' s ' + x + ' ' + y
              );
            }
          }
        }
    }
  }
});

test('the live close-up stays inside the standards and can switch between both dragons', () => {
  const d = new Eyrie(art),
    p = new DragonPortrait(),
    v = new T.Vector3();
  for (const i of presets.keys()) {
    d.choose(i);
    for (const aspect of [390 / 844, 4 / 3, 16 / 9, 844 / 292]) {
      const cam = new T.PerspectiveCamera(56, aspect, 0.07, 6300);
      d.finale(11.32, summit, cam, silent, false);
      for (const a of [d.sentinel, d.companion]) {
        if (!a) continue;
        for (const action of ['start', 'wide', 'profile', 'other side']) {
          p.reset(a === d.companion);
          assert.ok(p.close);
          if (action === 'wide') p.toggle();
          if (action === 'profile' || action === 'other side') {
            p.turn(action === 'profile' ? 4 : -4, action === 'profile' ? 0.45 : -1);
            p.zoomBy(1);
          }
          p.frame(1 / 60, d, cam, { x: 0, y: 0 }, true);
          assert.ok(!cam.view?.enabled);
          assert.ok(cam.position.z < landing.z + 19);
          assert.equal(p.close, action !== 'wide');
          for (const k of a.eyes) {
            a.bones[k].getWorldPosition(v).project(cam);
            assert.ok(
              Math.abs(v.z) < 1 && Math.abs(v.x) < 0.98 && Math.abs(v.y) < 0.92,
              a.spec.name + ' ' + action + ' ' + aspect + ' ' + v.toArray()
            );
          }
        }
      }
    }
  }
});

test('sky routes stay apart for a complete cycle at both ends of the climb', () => {
  const d = new Eyrie(art),
    cam = new T.PerspectiveCamera(56, 16 / 9, 0.07, 6000);
  for (const y of [0, summit.y]) {
    for (let step = 0; step < 68 * 12; step++) {
      const t = step / 12;
      d.flight(step === 0 ? 20 : 1 / 12, t, { x: 0, y, z: 0 }, cam, 0);
      for (const [i, a] of d.patrol.entries()) {
        const p = a.group.position;
        assert.ok(p.x > 20);
        for (let j = 0; j < i; j++)
          assert.ok(
            p.distanceTo(d.patrol[j].group.position) > 20,
            a.spec.name + ' too close to ' + d.patrol[j].spec.name + ' at ' + t
          );
      }
    }
  }
});
