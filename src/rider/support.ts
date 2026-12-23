import { Matrix4, Quaternion, Vector3 } from 'three';

import { clamp, ease, LOG_R, mix, POST_GAP, POST_R, shake, surfaces, zAt } from '../sim/course';
import type { RiderPose } from './pose';

type Support = NonNullable<RiderPose['support']>;
const up = new Vector3(0, 1, 0);
const right = new Vector3(1, 0, 0);
const heights = surfaces.filter(deck => deck.form === 'post').map(deck => deck.y);
const crestAt = (index: number) => heights[clamp(index, 0, heights.length - 1)];

export function movingFloor(support: RiderPose['support']) {
  const form = support?.deck.form;
  return form === 'log' || form === 'post' || form === 'iron';
}

/**
 * Find a tangent plane at the loaded part of the sole, in world space.
 * Projecting the heel and the ball independently of the root allows the two
 * feet to rest at different heights, including when turning across a roller.
 */
export function settleBoot(
  { deck, time }: Support,
  world: Matrix4,
  inverse: Matrix4,
  x: number,
  z: number,
  yaw: number,
  pitch: number,
  height: number,
  transfer: number
) {
  const stride = new Quaternion().setFromAxisAngle(up, yaw);
  const pivot = Math.max(-0.134, Math.min(0.049, 0.414 * Math.sin(pitch)));
  const offset = new Vector3(0, 0, pivot).applyQuaternion(stride);
  const point = new Vector3(x, 0, z).add(offset).applyMatrix4(world);
  const normal = new Vector3();
  if (deck.form === 'iron') {
    const { dx, dy, roll } = shake(deck.n!, time);
    point.y = deck.y + dy + (point.x - deck.x - dx) * Math.tan(roll);
    normal.set(-Math.sin(roll), Math.cos(roll), 0);
  } else {
    const log = deck.form === 'log';
    const axis = log ? 'x' : 'z';
    const centre = log ? deck.x : zAt(deck.row, 0.5 * (deck.a + deck.b));
    const radius = log ? LOG_R : POST_R;
    // If the origin overhangs a lip, keep the ball of the supporting foot on
    // the timber. The simulation alone owns slips, falls and velocity transfer.
    const spread = log ? 0.88 : 0.76;
    const offset = point[axis] - centre;
    const t = clamp(offset / radius, -spread, spread);
    const h = Math.sqrt(1 - t * t);
    normal.y = h;
    normal[axis] = t;
    point[axis] = centre + radius * t;
    point.y = deck.y + radius * (h - 1);
    if (!log && transfer > 0.001) {
      // A lifted boot travels over the gap while the simulation origin passes
      // from one axle to the next. Interpolate the arc only during flight.
      const n = Math.floor(offset / POST_GAP);
      const f = offset / POST_GAP - n;
      const a = ease((f - 0.184) / 0.632);
      const crest = mix(crestAt(deck.n! + n), crestAt(deck.n! + n + 1), a);
      point.y = mix(point.y, crest, transfer);
      point.z = mix(point.z, centre + offset, transfer);
      normal.lerp(up, transfer).normalize();
    }
  }
  normal.transformDirection(inverse);
  const tangent = new Quaternion().setFromUnitVectors(up, normal);
  const ankle = point.applyMatrix4(inverse).sub(offset.applyQuaternion(tangent)).addScaledVector(normal, height);
  const rotation = tangent.multiply(stride).multiply(new Quaternion().setFromAxisAngle(right, pitch));
  return { ankle, rotation };
}
