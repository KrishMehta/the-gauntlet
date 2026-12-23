import * as T from 'three';

import { A, Batch, V, type Kit, type XYZ } from './kit';
import { BALL_RADIUS, hooks, shake, surfaces, TAU, zAt, type Hook, type Point, type Surface } from '../sim/course';
import type { Pendulum } from '../sim/swing';
import { cliffX } from './cliff';
import { badge } from './insignia';

const both = [-1, 1];
const up = V(0, 1, 0);

function armature(b: Batch, hook: Hook) {
  const { x, length, row, s } = hook,
    y = hook.y + length,
    z = zAt(row, s);
  // A cantilever suspended from an iron tie above the load. Keep the
  // compression braces close to the rock so the swing arc below stays clear.
  // The last sphere sits directly below the leap for the first bar.
  // A deeper socket and a short cap keep the upper lane clear of timber.
  const underBars = row === 1 && hook.n === 5;
  const footY = y - (underBars ? 6.38 : 3.96),
    lower = cliffX(footY, z) - 0.73;
  const root = underBars ? x - 4.52 : Math.min(x - 4.66, Math.max(x - 6.16, lower + 0.19));
  const mast = x - 4.18;
  b.beam('timber', [root - 0.33, y + 0.3, z], [x + 1.94, y + 0.3, z], 0.432, 0.436, 0.035, 0x958b7e);
  b.beam('timber', [x - 3.62, y + 0.09, z], [lower, footY, z], 0.38, 0.36, 0.023, 0x796353);
  b.beam('timber', [root, y + 0.16, z], [lower - 0.27, footY, z], 0.37, 0.425, 0.018, 0xa18e7d);
  // The beam ends sit on the lower strut. Keep the head short of the
  // next flight and bind the joint with a forged shoe and through bolt.
  b.box('iron', [root, y + 0.3, z], [0.215, 0.506, 0.511], 0.013, 0xb89e88);
  b.rod('iron', [root, y + 0.3, z - 0.298], [root, y + 0.3, z + 0.298], 0.064, 8);
  b.rod('iron', [lower - 0.31, footY + 0.09, z], [lower + 0.886, footY + 0.09, z], 0.171, 10);
  b.beam('timber', [mast, y + 0.18, z], [mast - 0.32, y + 1.83, z], 0.3, 0.353, 0.022, 0xbaa28d);
  b.beam('timber', [root, y + 0.25, z], [mast - 0.32, y + 1.71, z], 0.214, 0.26, 0.017, 0x896e57);
  for (const side of both) {
    const p: XYZ = [mast - 0.31, y + 1.61, z + side * 0.16];
    const to: XYZ = [x + 1.71, y + 0.47, z + side * 0.16];
    b.rod('iron', p, to, 0.046, 8);
    b.rod('brass', p, [mast - 0.057, y + 1.563, p[2]], 0.068, 9);
  }
  b.box('iron', [mast - 0.32, y + 1.61, z], [0.365, 0.29, 0.414], 0.026);
  b.beam('iron', [root - 0.41, y + 0.49, z], [x + 1.32, y + 0.49, z], 0.123, 0.46, 0.008);
  for (const at of [-3.22, -2.98, -1.25, 0, 1.28, 1.78]) {
    b.box('iron', [x + at, y + 0.29, z], [0.178, 0.5, 0.468], 0.012);
    for (const side of both)
      b.rod('brass', [x + at, y + 0.29, z + side * 0.223], [x + at, y + 0.29, z + side * 0.268], 0.05, 7);
  }
  for (const t of both) {
    b.beam('iron', [x + 1.62, y + 0.68, z + t * 0.1], [x - 3.26, y + 0.68, z + t * 0.1], 0.063, 0.068, 0.007);
    b.rod('iron', [x + t * 1.03, y - 0.087, z], [x + t * 1.03, y + 0.77, z], 0.084, 10);
    b.rod('brass', [x + t * 1.03, y + 0.76, z], [x + t * 1.03, y + 0.99, z], 0.117, 7, 0xd6a75b, 0.08);
  }
  b.hoop('iron', [x, y + 0.04, z], 0.177, 0.051, [A, 0, 0], 18, 7);
}

function safety(b: Batch) {
  const x = 0.85;
  b.rod('rope', [x, 0.034, 0], [x, -8, 0], 0.048, 10);
  for (let j = 0; j < 8; j++) {
    b.rod('rope', [x, -j - 0.28, 0], [x, -j - 0.39, 0], 0.062, 9);
    b.hoop('paint', [x, -j - 0.34, 0], 0.061, 0.016, [A, 0, 0], 10, 4);
  }
  b.rod('brass', [x, -8, 0], [x, -8.18, 0], 0.06, 9);
}

function orb(kit: Kit, h: Hook, root: T.Group) {
  const b = new Batch(),
    r = BALL_RADIUS,
    y = r + 0.187;
  const core = new T.SphereGeometry(r, 38, 26);
  b.put(core, 'forge', [0, y, 0], [1, 1, 1], [0, h.n * 1.28, 0], 0x858b91, [2, 1.36]);
  for (const side of both) {
    const offset = side * 0.57,
      rr = Math.sqrt(r * r - offset * offset);
    b.hoop('iron', [0, y + offset, 0], rr, 0.061, [A, 0, 0], 34, 7, 0xb3ad9a);
    for (let n = 0; n < 8; n++) {
      const theta = (TAU * n) / 8;
      b.rod(
        'brass',
        [rr * Math.sin(theta), y + offset, rr * Math.cos(theta)],
        [(rr + 0.073) * Math.sin(theta), y + offset, (rr + 0.073) * Math.cos(theta)],
        0.039,
        7
      );
    }
    b.hoop('brass', [0, y + side * 0.092, 0], r, 0.019, [A, 0, 0], 36, 7, 0xca9f61);
    b.hoop('iron', [0, y, 0], r - 0.011, 0.047, [0, side * 0.794, 0], 34, 6);
    badge(b, y, side, r, h.n);
    b.rod('iron', [side * 0.459, -0.04, 0], [side * 0.459, 0.414, 0], 0.063, 10);
    b.rod('brass', [side * 0.459, 0.24, 0], [side * 0.459, 0.314, 0], 0.087, 10);
    b.rod('iron', [side * 0.27, -0.271, 0], [side * 0.431, 0, 0], 0.044, 10);
    b.rod('rope', [side * 0.113, 0, 0], [side * 0.32, 0, 0], 0.039, 12, 0x967c65);
    for (const x of [0.107, 0.321]) b.rod('brass', [side * x, 0, 0], [side * (x + 0.016), 0, 0], 0.046, 12, 0xdaa671);
    for (let j = 0; j < 9; j++) {
      b.hoop(
        'rope',
        [side * (0.132 + 0.021 * j), 0, 0],
        0.038,
        0.0052,
        [0, A, 0.206 * side],
        10,
        4,
        j % 3 ? 0xa48259 : 0x926345
      );
    }
  }
  b.rod('iron', [0, y + 0.8, 0], [0, y + 1.06, 0], 0.269, 15);
  b.rod('brass', [0, y + 1.015, 0], [0, y + 1.083, 0], 0.294, 17);
  b.hoop('iron', [0, y + 1.222, 0], 0.189, 0.057, [0, 0, 0], 20);
  b.rod('brass', [-0.54, 0, 0], [0.54, 0, 0], 0.037, 16);
  b.beam('brass', [-0.287, -0.253, 0], [0.287, -0.253, 0], 0.054, 0.048, 0.011);
  if (h.n % 2) {
    b.rod('iron', [0.85, -0.025, 0], [0.85, 0.794, 0], 0.061, 9);
    b.hoop('brass', [0.85, 0, 0], 0.087, 0.024, [A, 0, 0], 10);
    safety(b);
  }
  b.bake(kit, root);
}

function gripBar(kit: Kit, h: Hook, root: T.Group) {
  const b = new Batch();
  b.rod('iron', [-1.22, 0, 0], [1.22, 0, 0], 0.035, 17);
  for (const side of both) {
    b.rod('brass', [side * 0.12, 0, 0], [side * 0.88, 0, 0], 0.037, 16);
    for (let i = 0; i < 10; i++) {
      b.hoop('rope', [side * (0.13 + i * 0.077), 0, 0], 0.037, 0.004, [0, A, 0], 10, 5);
    }
    b.rod('iron', [side * 0.969, 0, 0], [side * 1.181, 0, 0], 0.136, 12);
    b.rod('brass', [side * 1.181, 0, 0], [side * 1.273, 0, 0], 0.117, 14);
    b.hoop('iron', [side * 1.03, 0.108, 0], 0.13, 0.041, [0, A, 0], 15);
  }
  if (h.n % 2) safety(b);
  b.bake(kit, root);
}

function suspension(kit: Kit, root: T.Group, n: number) {
  const group = new T.Group();
  const b = new Batch();
  const count = Math.ceil(n / 0.144);
  const pitch = n / count;
  for (let i = 0; i < count; i++) {
    b.hoop(
      i % 7 === 3 ? 'brass' : 'iron',
      [0, (i + 0.5) * pitch, 0],
      0.075,
      0.021,
      [0, (i & 1) * A + 0.4, 0],
      11,
      5,
      0xd4d5d2
    );
  }
  b.bake(kit, group);
  root.add(group);
  return group;
}

function ironPillar(kit: Kit, d: Surface) {
  const b = new Batch();
  const { w } = d,
    l = d.b - d.a;
  b.box('forge', [0, -0.254, 0], [w - 0.044, 0.412, l - 0.044], 0.061, 0xaeaaa7);
  b.box('iron', [0, -0.064, 0], [w, 0.129, l], 0.024, 0xc0c4c9, [0, 0, 0], [1.72, 1.74]);
  for (const z of both)
    for (const x of both) {
      b.rod('brass', [x * 0.683, -0.01, z * 0.68], [x * 0.683, 0.022, z * 0.68], 0.062, 8);
      b.beam('brass', [x * 0.73, 0.004, z * 0.57], [x * 0.73, 0.004, 0], 0.016, 0.026, 0);
      b.beam('brass', [x * 0.57, 0.004, z * 0.73], [0, 0.004, z * 0.73], 0.016, 0.026, 0);
    }
  for (let i = 0; i < 8; i++) {
    const u = (i - 3.5) * 0.137;
    b.rod('iron', [-0.554, -0.007, u], [0.554, -0.007, u], 0.018, 7);
  }
  b.rod('forge', [0, -2.12, 0], [0, -0.38, 0], 0.472, 20, 0xaaa6a2);
  for (let i = 0; i < 6; i++) {
    b.rod('iron', [0, -0.63 - 0.25 * i, 0], [0, -0.51 - 0.25 * i, 0], 0.53, 20);
  }
  b.rod('iron', [0, -4, 0], [0, -1.91, 0], 0.335, 18);
  const top = new T.Group();
  b.bake(kit, top);
  return top;
}

export class Rigging {
  hooks: { h: Hook; grip: T.Group; pendant: T.Group[]; pivot: T.Vector3 }[] = [];
  lands: { d: Surface; top: T.Group }[] = [];

  constructor(scene: T.Scene, kit: Kit) {
    const beam = new Batch();
    for (const h of hooks) {
      armature(beam, h);
      const root = new T.Group();
      scene.add(root);
      const grip = new T.Group();
      const sphere = h.type === 'sphere';
      if (sphere) orb(kit, h, grip);
      else gripBar(kit, h, grip);
      const pendant = (sphere ? [0] : both).map(() => suspension(kit, root, h.length - (sphere ? 2.372 : 0.14)));
      const pivot = V(h.x, h.y + h.length, zAt(h.row, h.s));
      root.add(grip);
      this.hooks.push({ h, grip, pendant, pivot });
    }
    for (const d of surfaces.filter(s => s.form === 'iron')) {
      const z = zAt(d.row, (d.a + d.b) / 2);
      beam.rod('forge', [d.x, d.y - 11, z], [d.x, d.y - 2.88, z], 0.532, 16);
      for (let i = 0; i < 7; i++) beam.rod('iron', [d.x, d.y - 3.32 - i, z], [d.x, d.y - 3.08 - i, z], 0.639, 16);
      beam.beam('timber', [d.x, d.y - 4.18, z], [d.x - 7.5, d.y - 9.74, z], 0.44, 0.47, 0.034);
      beam.beam('timber', [d.x - 5.6, d.y - 6.4, z], [d.x, d.y - 6.4, z], 0.36, 0.35, 0.018);
      const top = ironPillar(kit, d);
      this.lands.push({ d, top });
      scene.add(top);
    }
    beam.bake(kit, scene);
  }

  update(time: number, swings: Pendulum[], camera: T.Camera, player: Point) {
    const view = V().copy(camera.position);
    const sight = V().copy(player);
    sight.y += 1.4;
    sight.sub(view);
    const len = sight.length();
    sight.normalize();
    for (const { h, grip, pendant, pivot } of this.hooks) {
      const swing = swings[h.id];
      const p = swing.at(),
        sphere = h.type === 'sphere';
      const cy = sphere ? BALL_RADIUS + 0.187 : 0;
      grip.position.copy(p);
      const mid = V(p.x, p.y + cy, p.z).sub(view),
        along = mid.dot(sight);
      const dist = mid.addScaledVector(sight, -along).length();
      const see = along < -0.3 || along > len - 0.44 || dist > (sphere ? 1.22 : 0.54);
      grip.visible = see;
      const link = V(pivot.x - p.x, pivot.y - p.y - (sphere ? 2.372 : 0.14), pivot.z - p.z);
      for (const [n, chain] of pendant.entries()) {
        chain.position.copy(p);
        chain.position.x += sphere ? 0 : (n ? 1 : -1) * 1.03;
        chain.position.y += sphere ? 2.372 : 0.14;
        chain.visible = see;
        chain.scale.y = link.length() / (h.length - (sphere ? 2.372 : 0.14));
        chain.quaternion.setFromUnitVectors(up, link.clone().normalize());
      }
    }
    for (const { d, top } of this.lands) {
      const q = shake(d.n!, time);
      top.position.set(d.x + q.dx, d.y + q.dy, zAt(d.row, (d.a + d.b) / 2) + q.dz);
      top.rotation.z = q.roll;
    }
  }
}
