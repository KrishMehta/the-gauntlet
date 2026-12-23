import { Matrix4, Quaternion, Vector3 } from 'three';

import type { Rider, RiderPose } from '../../src/rider';
import { contact, face, getDeck, LOG_R, POST_R, saves, shake, zAt } from '../../src/sim/course';
import { neutral, Run } from '../../src/sim/game';
import { measure } from './metrics';

export type DeckName = 'log' | 'post' | 'iron';

export function fixture(form: DeckName, offset: number, angle = 0, time = 1.26) {
  const deck = getDeck(form === 'log' ? 'log' : form + '1');
  const yaw = face(deck.row) + angle;
  const shift = shake(deck.n!, time);
  const center = zAt(deck.row, (deck.a + deck.b) / 2);
  const x = deck.x + (form === 'post' ? 0 : offset) + (form === 'iron' ? shift.dx : 0);
  const z = center + (form === 'post' ? offset : form === 'iron' ? shift.dz : 0);
  const hit = contact(deck, x, z, time)!;
  const origin = new Vector3(x, hit.y, z);
  const space = new Matrix4().makeRotationY(yaw).setPosition(origin);
  const pose: RiderPose = {
    state: form === 'log' ? 'balance' : 'idle',
    balance: offset * 1.55,
    support: { deck, time },
    slope: hit.slope
  };
  const clearance = (point: Vector3) => {
    const v = point.applyMatrix4(space);
    if (form === 'iron') return (v.y - hit.y) * Math.cos(shift.roll) - (v.x - x) * Math.sin(shift.roll);
    const r = form === 'log' ? LOG_R : POST_R;
    const u = form === 'log' ? v.x - deck.x : v.z - center;
    return Math.hypot(u, v.y - deck.y + r) - r;
  };
  return { origin, yaw, pose, clearance };
}

export function floorTests(rider: Rider, checks: ReturnType<typeof measure>) {
  const out = [];
  for (const form of ['log', 'post', 'iron'] as const) {
    for (const offset of [-0.435, -0.241, 0, 0.243, 0.435]) {
      for (const angle of [0, 0.72, 1.57, 3.1416]) {
        const { origin, yaw, pose, clearance } = fixture(form, offset, angle, 1.417 + angle);
        rider.group.position.copy(origin);
        rider.group.rotation.y = yaw;
        checks.sample(pose, 36);
        out.push({ form, offset, angle, state: 'stand', ...checks.clearance(clearance) });
        if (angle !== 0) continue;
        pose.state = form === 'log' ? 'balance' : 'move';
        pose.speed = form === 'post' ? 7.3 : 4.16;
        for (const phase of [0, 1.2, Math.PI, Math.PI + 1.2]) {
          checks.sample({ ...pose, phase }, 36);
          out.push({ form, offset, angle, state: 'stride', phase, ...checks.clearance(clearance) });
        }
      }
    }
  }
  rider.group.position.set(0, 0, 0);
  rider.group.rotation.set(0, 0, 0);
  rider.group.updateMatrixWorld(true);
  return out;
}

export function rollovers(rider: Rider, fps: 30 | 60 = 60) {
  const group = rider.group;
  const run = new Run(
    'practice',
    saves.findIndex(s => s.name === 'Spinning Posts')
  );
  const input = { ...neutral(), forward: 1, sprint: true, yaw: Math.PI };
  const joints = ['BootL', 'BootR', 'CalfL', 'CalfR', 'ThighL', 'ThighR', 'Pelvis'].map(name => ({
    bone: group.getObjectByName(name)!,
    last: new Quaternion(),
    point: new Vector3()
  }));
  const orientation = new Quaternion(),
    point = new Vector3();
  const out = [];
  for (let i = -fps; i < (146 * fps) / 60; i++) {
    if (i >= 0) for (let tick = 0; tick < 120 / fps; tick++) run.tick(input);
    group.position.copy(run.p);
    group.rotation.y = run.yaw;
    if (!run.floor) throw new Error('Lost the sprint line on post ' + run.s);
    const { deck } = run.floor;
    rider.update(1 / fps, {
      state: i < 0 ? 'idle' : 'move',
      speed: run.speed,
      balance: run.lean,
      slope: run.tilt,
      support: { deck, time: run.time }
    });
    group.updateMatrixWorld(true);
    for (const item of joints) {
      const { bone, last } = item;
      bone.getWorldQuaternion(orientation);
      bone.getWorldPosition(point);
      if (i > 0)
        out.push({
          frame: i,
          from: deck.id,
          joint: bone.name,
          phase: Math.round(rider.stridePhase * 100),
          angle: Math.round((orientation.angleTo(last) * 180) / Math.PI),
          distance: Math.round(point.distanceTo(item.point) * 1000)
        });
      item.point.copy(point);
      last.copy(orientation);
    }
  }
  group.position.set(0, 0, 0);
  group.rotation.set(0, 0, 0);
  group.updateMatrixWorld(true);
  return out;
}
