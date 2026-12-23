import { Euler, Quaternion } from 'three';

import { ease, mix, PI } from '../sim/course';
import type { Beast } from './anatomy';
import type { Motion } from './pose';

const facing = new Euler(0, 0, 0, 'YXZ');
const parent = new Quaternion(),
  aim = new Quaternion(),
  joint = new Quaternion();
const rad = PI / 180;
// Absolute headings along the eight vertebrae. The heavy, pendulous
// club rides above the stone. Scorpion tails pass under the wrist first
// and then turn upwards, leaving room for the descending membranes.
const reach = [26, 54, 85, 114, 137, 159, 176, 194];
const heavy = [-7, -15, -18, -13, -7, 4, 8, 0];
const low = [-8, -16, -20, -17, -10, -3, 3, 0];
const coil = [28, 58, 89, 113, 131, 132, 122, 105];
const arch = [-10, -13, -15, -12, 15, 52, 97, 160];

export function sweepTail(model: Beast, m: Motion) {
  const { bones, tail, plume, spec } = model;
  const { t, bank, phase, fly, roar, impact } = m;
  const scorpion = spec.name === 'Baide' || spec.name === 'Chradh';
  const mace = spec.name === 'Tairn';
  const feather = spec.name === 'Andarna';
  const speed = feather ? 2.2 : mace ? 1.08 : spec.cadence * 1.42;
  const attack = ease((t - 4.58) / 1.74);
  const grounded = fly < 1 || m.reach > 0;
  const settle = grounded ? Math.max(1 - fly, attack) : 0;
  // Tuck the sting until it clears the wrist during the last wingbeat.
  const tuck = scorpion ? 8 * Math.sin(PI * settle) : 0;
  parent.copy(bones[model.core].quaternion);
  for (let i = 0; i < tail.length; i++) {
    const k = (i + 1) / tail.length,
      lag = t * speed - i * 0.77;
    const b = bones[tail[i]];
    b.rotation.set(
      0.039 + 0.051 * Math.cos(phase * 0.75 - i * 0.51),
      (0.039 + 0.108 * k) * Math.sin(t * 1.98 - i * 0.66) - 0.103 * bank,
      0.023 * Math.cos(lag)
    );
    if (!settle) continue;
    const v = i < tail.length - 1 ? bones[tail[i + 1]].position : null;
    const base = v ? Math.atan2(v.y, -v.z) : 0;
    const wave = (0.024 + 0.072 * k) * Math.sin(lag);
    const yaw =
      (scorpion ? coil[i] : reach[i]) * rad +
      0.025 * Math.sin(t * 0.79 - i * 0.43) +
      wave +
      (mace ? -0.065 : feather ? 0.065 : 0) +
      roar * 0.086;
    const pitch =
      (scorpion ? arch[i] - tuck : mace ? heavy[i] : low[i]) * rad -
      base +
      (feather ? 0.048 : 0) +
      wave * 0.63 +
      (0.106 * impact + 0.124 * roar) * (1 - k) +
      (scorpion ? 0.116 * k * Math.sin(t * 1.97) : 0.051 * k * Math.sin(t * 1.43));
    // Remove the accumulated parent rotation, so planted tail height
    // stays independent from the chest rising and falling.
    aim.setFromEuler(facing.set(pitch, yaw, 0.069 * k * Math.sin(lag * 0.47), 'YXZ'));
    joint.copy(parent).invert().multiply(aim);
    b.quaternion.slerp(joint, settle);
    parent.copy(aim);
  }
  for (let j = 0; j < plume.length; j++) {
    const a = t * 3.28 - j * 0.89;
    bones[plume[j]].rotation.set(
      mix(0.077, 0.184, fly) * Math.sin(a),
      (0.05 + 0.051 * fly) * Math.sin(a * 0.74),
      0.096 * Math.sin(a - 1.3)
    );
  }
}
