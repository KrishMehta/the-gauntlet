/** Browser checks for pose continuity and contacts with a moving world origin. */
import { Quaternion, SkinnedMesh, Vector3 } from 'three';

import type { Rider, RiderPose } from '../../src/rider';
import { measure } from './metrics';
import { chimney } from './fixtures';

type Checks = ReturnType<typeof measure>;

export function cycles(rider: Rider, checks: Checks) {
  const { group } = rider;
  const { skeleton } = group.getObjectByName('Uniform') as SkinnedMesh;
  const watched = skeleton.bones.filter(b => /^(Upper|Fore|Palm|Yoke|Scale|Calf|Thigh|Boot)/.test(b.name));
  const last = watched.map(() => new Quaternion());
  const rotation = new Quaternion();
  const point = new Vector3();
  const out: Record<string, object> = {};

  function test(name: string, path: (t: number) => RiderPose, warmup = 60, frames = 180) {
    let miss = 0,
      fastest = 0,
      joint = '',
      frame = 0,
      valid = true;
    const maxPerJoint: Record<string, number> = {};
    for (let i = -warmup; i <= frames; i++) {
      const t = Math.max(0, i) / 60;
      const input = path(t);
      group.position.set(102 + Math.cos(t), 59 + 0.63 * Math.sin(t * 1.5), 274 - 2.15 * t);
      group.rotation.y = 2.77 + 0.13 * t;
      for (const key of ['leftHand', 'rightHand', 'leftFoot', 'rightFoot'] as const) {
        const p = input[key];
        if (p) input[key] = group.localToWorld(new Vector3(p.x, p.y, p.z));
      }
      rider.update(1 / 60, input);
      group.updateMatrixWorld(true);
      if (i < 0) continue;
      if (input.leftHand && input.rightHand) {
        const palms = checks.palms(input);
        miss = Math.max(
          miss,
          point.copy(input.leftHand).distanceTo(palms[0]),
          point.copy(input.rightHand).distanceTo(palms[1])
        );
      }
      for (const [j, bone] of watched.entries()) {
        bone.getWorldQuaternion(rotation);
        const angle = (rotation.angleTo(last[j]) * 180) / Math.PI;
        const key = bone.name.slice(0, -1);
        if (i > 0) {
          if (angle > fastest) {
            joint = bone.name;
            fastest = angle;
            frame = i;
          }
          maxPerJoint[key] = Math.max(maxPerJoint[key] || 0, Math.round(angle));
        }
        valid &&= Number.isFinite(angle);
        last[j].copy(rotation);
      }
    }
    out[name] = { miss: Math.round(miss * 1000), fastest: Math.round(fastest), frame, joint, maxPerJoint, valid };
  }

  test('pendulum', t => {
    const angle = 0.79 * Math.sin(t * 2);
    const y = 1.994 * Math.cos(angle),
      z = 1.994 * Math.sin(angle);
    const drift = 0.043 * Math.sin(4 * t);
    return {
      state: 'swing',
      swing: angle,
      grip: 0.65,
      wind: 0.67,
      leftHand: { x: drift - 0.214, y, z },
      rightHand: { x: drift + 0.214, y, z }
    };
  });
  test('rope', t => ({
    state: 'rope',
    vertical: 2.08,
    grip: 0.54,
    phase: t * 9.984,
    leftHand: { x: 0, y: 1.6 + 0.36 * Math.sin(9.984 * t), z: -0.27 },
    rightHand: { x: 0, y: 1.6 - 0.36 * Math.sin(9.984 * t), z: -0.27 }
  }));
  test('chimney', t => chimney(t * 8.71, 0.063 * Math.sin(5.74 * t)));
  test('log', t => ({ state: 'balance', speed: 4.1, balance: 0.79 * Math.sin(3.4 * t) }));
  test('sprint', () => ({ state: 'move', speed: 7.44, stamina: 0.6 }));
  test('jump', t => ({ state: 'jump', speed: 6.1, vertical: 6.79 - t * 15.1 }), 60, 57);
  const ease = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t));
  test(
    'mantle',
    t => {
      const progress = t / 0.76;
      const y = 1.98 * (1 - ease(progress * 1.17)) - 0.082 * Math.sin(progress * Math.PI) + 0.012;
      const z = -0.34 + 0.82 * ease((progress - 0.31) / 0.69);
      const contact = progress > 0.63 ? {} : { leftHand: { x: -0.265, y, z }, rightHand: { x: 0.265, y, z } };
      return { state: progress > 0 ? 'pull' : 'hang', progress, ...contact };
    },
    60,
    46
  );
  group.position.set(0, 0, 0);
  group.rotation.set(0, 0, 0);
  group.updateMatrixWorld(true);
  return out;
}

export function cost(rider: Rider) {
  const { group } = rider;
  const { skeleton } = group.getObjectByName('Uniform') as SkinnedMesh;
  const results: Record<string, number> = {};
  const poses: Record<string, RiderPose> = {
    idle: { state: 'idle' },
    sprint: { state: 'move', speed: 7.44, stamina: 0.6 },
    swing: {
      state: 'swing',
      swing: 0.6,
      leftHand: { x: -0.214, y: 1.64, z: 1.13 },
      rightHand: { x: 0.214, y: 1.64, z: 1.13 }
    }
  };
  function many(pose: RiderPose, n: number) {
    const t = performance.now();
    for (let i = 0; i < n; i++) {
      rider.update(1 / 60, pose);
      group.updateMatrixWorld(true);
      skeleton.update();
    }
    return ((performance.now() - t) * 1000) / n;
  }
  for (const [name, pose] of Object.entries(poses)) {
    many(pose, 84);
    const times = Array.from({ length: 5 }, () => many(pose, 240)).sort((a, b) => a - b);
    results[name] = Math.round(times[2]);
  }
  return results;
}
