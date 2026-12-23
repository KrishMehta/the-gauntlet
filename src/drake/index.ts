import * as T from 'three';

import { sculpt, type Beast } from './anatomy';
import { animate, landingPose } from './pose';
import { bondFor, flightOrder, type Dragon } from './bonds';
import { Patrol } from './patrol';
import { paints, type Art } from './loft';
import { landing, perch } from '../scene/field';
import { V } from '../scene/kit';
import { clamp, ease, mix, type Point } from '../sim/course';
import type { Soundscape } from '../sound';

const temp = V(),
  eye = V(),
  look = V();

function release(animal: Beast) {
  animal.group.removeFromParent();
  animal.skeleton.dispose();
  for (const part of animal.group.children) if (part instanceof T.SkinnedMesh) part.geometry.dispose();
}

/** The hatchling glides inside the larger arc, banks over the stone and
 * alights a beat later, independently from Tairn. Her wings stay tucked
 * during his roar. She turns to look at Violet as the big head drops. */
// Half-second stations relative to the landing circle. Stay below the
// adult's left wing, then sweep up the approach ahead of the dust.
const glide = new T.CatmullRomCurve3(
  [
    V(18, 25, -69),
    V(13.3, 22.4, -62.6),
    V(9.1, 19.7, -56.4),
    V(5.6, 16.8, -50.45),
    V(1.83, 13.5, -44.55),
    V(-1.12, 11.2, -38.23),
    V(-3.16, 9.35, -31.42),
    V(-4.44, 7.41, -24.36),
    V(-5.58, 5.15, -16.29),
    V(-6.89, 3.43, -8.86),
    V(-7.21, 2.53, -2.64),
    V(-7.23, 2.19, 2.31),
    V(-7.16, 1.91, 5.73),
    V(-6.47, 1.28, 7.53),
    V(-5.31, 0.218, 8.22),
    perch
  ],
  false,
  'catmullrom',
  0.45
);

function descend(companion: Beast, t: number) {
  const g = companion.group;
  const flare = ease((t - 4.27) / 2.85);
  const path = clamp((t < 7 ? t * 2 : 14 + (t - 7) / 0.12) / 15);
  const motion = landingPose(6 + (t - 7.12) * 1.12);
  const answer = ease((t - 8.58) / 0.36) * (1 - ease((t - 9.08) / 0.49));
  motion.phase = 4.88 * t + 0.32 * Math.sin(t * 2);
  motion.roar = 0.055 * answer;
  motion.jaw = 0.285 * answer;
  motion.impact *= 0.81;
  motion.guard *= 0.42;
  motion.watch = mix(-0.12, -0.296, flare) + 0.071 * Math.cos(t * 1.632);
  g.visible = true;
  glide.getPoint(path, g.position);
  if (t > 7) g.position.y = 0.218 * (1 - ease((t - 7) / 0.12));
  g.position.add(landing);
  const tilt = ease((t - 5.84) / 1.28);
  const turn = -0.412 + 0.921 * ease((t - 3.94) / 2.03);
  g.rotation.set(
    0.113 * (1 - flare),
    mix(turn, -0.311, tilt),
    (1 - tilt) * (0.17 * Math.cos(t * 1.76) + 0.31 * Math.sin(t * 1.08)),
    'YXZ'
  );
  animate(companion, motion);
}

export class Eyrie {
  static async create(preset = 0) {
    const material = await paints(true);
    return new Eyrie(material, preset);
  }

  readonly root = new T.Group();
  readonly patrol: Beast[];
  private readonly air: Patrol;
  sentinel!: Beast;
  companion?: Beast;
  nearest?: T.Vector3;
  lastTime = -1;
  private introP = V();
  private introQ = new T.Quaternion();
  private introFov = 56;

  constructor(
    private art: Art,
    preset = 0
  ) {
    this.patrol = flightOrder.map(spec => sculpt(false, art, spec));
    this.air = new Patrol(this.patrol);
    this.root.add(...this.patrol.map(a => a.group));
    this.choose(preset);
  }

  // Only the confirmed rider's full-resolution models are resident. The
  // flight models share materials, not geometry or an animation clock.
  choose(preset: number) {
    const [lead, second] = bondFor(preset);
    if (this.sentinel?.spec === lead) return;
    const make = (spec: Dragon) => {
      const d = sculpt(true, this.art, spec);
      d.group.visible = false;
      d.group.scale.setScalar(spec.scale);
      this.root.add(d.group);
      return d;
    };
    if (this.sentinel) release(this.sentinel);
    if (this.companion) release(this.companion);
    this.sentinel = make(lead);
    this.companion = second ? make(second) : undefined;
    this.lastTime = -1;
  }

  flight(dt: number, time: number, p: Point, camera: T.PerspectiveCamera, quality: number) {
    this.lastTime = -1;
    this.sentinel.group.visible = false;
    if (this.companion) this.companion.group.visible = false;
    this.nearest = this.air.fly(dt, time, p, camera, quality);
  }

  finale(t: number, p: Point, cam: T.PerspectiveCamera, sound: Soundscape, reduced: boolean) {
    const animal = this.sentinel,
      g = animal.group;
    const pair = this.companion;
    if (this.lastTime < 0 && t < 10.5) {
      this.introP.copy(cam.position);
      this.introQ.copy(cam.quaternion);
      this.introFov = cam.fov;
    }
    // A return from the reward portrait resumes a finished sequence.
    if (this.lastTime < 0 && t >= 10.5) this.lastTime = t;
    for (const other of this.patrol) other.group.visible = false;
    g.visible = true;
    const remaining = clamp(1 - t / 6);
    const fade = ease((t - 4.1) / 1.9),
      royal = ease((t - 8.3) / 1.81);
    const pose = landingPose(t);
    const side = 40 * remaining ** 1.74;
    const distant = -67 * remaining ** 1.28;
    const height = 33 * remaining ** 1.096;
    g.position.set(landing.x + side, landing.y + height, landing.z + distant);
    g.rotation.set(
      0.133 * (1 - fade) - 0.135 * pose.reach * (1 - pose.impact) * (1 - fade),
      -0.573 + 0.465 * fade,
      (1 - fade) * (0.107 - 0.32 * Math.sin(t * 1.33)),
      'YXZ'
    );
    animate(animal, pose);
    if (pair) descend(pair, t);
    this.nearest = g.position;
    for (const [at, cue, value] of [
      [1.5, 'wing', 0.65],
      [4, 'wing', 1],
      [6, 'impact', 1],
      [7.65, 'roar', 1]
    ] as const) {
      if (this.lastTime < at && t >= at) sound.cue(cue, g.position, value, animal.spec.cadence);
    }
    if (pair)
      for (const [at, cue] of [
        [3.4, 'wing'],
        [5.91, 'wing'],
        [7.12, 'land'],
        [8.92, 'reply']
      ] as const) {
        if (this.lastTime < at && t >= at) sound.fledgling(cue, pair.group.position);
      }
    this.lastTime = t;
    const narrow = clamp((1.56 - cam.aspect) / 0.89);
    const upright = cam.aspect <= 1;
    const close = ease((1.56 - cam.aspect) / 0.96);
    const begin = ease(t / 0.86);
    const jolt = reduced ? 0 : 0.174 * Math.sin(t * 76.41) * pose.impact;
    let fov = 49;
    if (t < 2.34 || (reduced && t < 4.02)) {
      const dolly = reduced ? 0 : ease(t / 2.43);
      eye.set(p.x - 1.18 - dolly * 1.48, p.y + 1.32 - 0.68 * dolly, p.z + 3.2 - 0.72 * dolly);
      look.set(g.position.x + (pair ? -2 - 10 * close : 1), g.position.y - 6.44, g.position.z + 2);
      fov = mix(56, 44, dolly);
    } else if (t < 4.02) {
      const u = (t - 2.34) / 1.68;
      eye.copy(g.position).add(temp.set(-19.53 - u * 3.12 - (pair ? 2.15 : 0), -0.88 + u * 1.09, 14.62 - 11.36 * u));
      look.copy(g.position).add(temp.set(pair ? -5.82 : -1, pair ? -1.33 : 3.41, pair ? -1.69 : 1.69));
      fov = (pair ? 60.78 : 47.9) - 2.74 * u;
      if (pair && close > 0) {
        // Keep the small dragon on screen during the travelling shot.
        temp.copy(pair.group.position).lerp(g.position, 0.5);
        temp.x -= 3.14 - 1.067 * u;
        temp.y += 3.61;
        temp.z += 3.59 - 0.21 * u;
        look.lerp(temp, close);
        eye.addScaledVector(temp.subVectors(eye, look), close * (1.38 - 0.67 * u));
      }
    } else if (t < 7.28) {
      const u = reduced ? 0 : ease((t - 4.02) / 3.26);
      eye.set(p.x - 1.08 - u * 0.68, p.y + 1.26 - 0.37 * u + jolt, p.z + 3.1 + 0.11 * u);
      look.copy(g.position).add(temp.set(-0.625 - (pair ? 3.21 * close : 0), 3.51, 0.2));
      if (pair && close > 0) {
        eye.addScaledVector(temp.subVectors(eye, look), close * 0.184);
        eye.y += close * 1.62;
      }
      fov = 54.3 - 4.4 * u;
    } else {
      const u = reduced ? 1 : ease((t - 7.28) / 3.46);
      const scale = animal.spec.scale;
      const proud = animal.spec.name === 'Cath' || animal.spec.name === 'Feirge';
      const crouch = animal.spec.name === 'Sgaeyl' || animal.spec.name === 'Cuir';
      const x = pair ? -9.21 : proud ? -6.81 : -6.56,
        y = pair ? 2.59 : proud ? 3.36 : 3.08;
      eye
        .copy(g.position)
        .add(temp.set(mix(-9.84, x, u), mix(3.06, y, u), mix(11.39, pair ? 15.3 : 13.57, u)).multiplyScalar(scale));
      look
        .copy(g.position)
        .add(
          temp
            .set(
              mix(-1.82, pair ? -6.54 : -4.54, royal),
              mix(6.65, pair ? 3.016 : proud ? 4.02 : crouch ? 3.47 : 3.76, royal),
              mix(5.28, pair ? 6.68 : 5.82, royal)
            )
            .multiplyScalar(scale)
        );
      fov = mix(46.8, pair ? 51.97 : proud ? 52.12 : 50.91, royal);
      if (upright) {
        look.x += (pair ? 3.07 : 3.17) * scale * royal;
        if (pair) fov += 14.65 * royal;
        eye.x = mix(eye.x, g.position.x - (pair ? 7.9 : 4.41), royal);
        eye.y = mix(eye.y, g.position.y + (pair ? 3.12 : 3.97), royal);
        // Remain inside the two standards flanking the approach.
        eye.z = mix(eye.z, g.position.z + 19.13, royal);
      }
    }
    cam.position.copy(eye);
    cam.lookAt(look);
    if (begin < 1) {
      cam.position.lerp(this.introP, 1 - begin);
      cam.quaternion.slerp(this.introQ, 1 - begin);
    }
    cam.fov = mix(this.introFov, Math.min(upright ? 78.6 : 64.6, fov + 11.8 * narrow), begin);
    // Portrait score sheets sit underneath the wings. On narrower laptop
    // screens allow space for wide horns at the right of the score.
    const a = cam.aspect;
    const shift = upright ? 0 : 0.064 * ease((1.44 - a) / 0.44) - 0.053 * ease((a - 2) / 0.72);
    if (royal > 0 && (upright || shift !== 0)) {
      cam.setViewOffset(a, 1, a * shift * royal, upright ? 0.227 * royal : 0, a, 1);
    } else if (cam.view?.enabled) cam.clearViewOffset();
    else cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }
}
