import { Bone, SkinnedMesh, Vector3 } from 'three';

import type { Rider, RiderPose } from '../../src/rider';
import { RAMP } from '../../src/sim/course';

export function measure(rider: Rider) {
  const skin = rider.group.getObjectByName('Uniform') as SkinnedMesh;
  const back = rider.group.getObjectByName('StowedGrip') as SkinnedMesh;
  const daggerHand = rider.group.getObjectByName('HeldBlade') as SkinnedMesh;
  const foot = [[], []] as number[][],
    glove = [[], []] as number[][],
    cuffs = [[], []] as number[][],
    waist = [[], []] as number[][];
  const parts: Record<string, number[]> = {};
  const { position, skinIndex, skinWeight } = skin.geometry.attributes;
  for (let k = 0; k < position.count; k++) {
    const x = position.getX(k),
      y = position.getY(k);
    const side = x < 0 ? 0 : 1;
    if (y < 0.023) foot[side].push(k);
    let slot = 0;
    for (let j = 1; j < 4; j++) if (skinWeight.getComponent(k, j) > skinWeight.getComponent(k, slot)) slot = j;
    const bone = skin.skeleton.bones[skinIndex.getComponent(k, slot)].name;
    (parts[bone] ??= []).push(k);
    if (y < 0.938 && Math.abs(x) > 0.34) glove[side].push(k);
    if (y >= 0.938 && y < 1.145 && Math.abs(x) > 0.278) cuffs[side].push(k);
    if (y < 1.161 && y > 0.58 && Math.abs(x) > 0.1 && Math.abs(x) < 0.259 && !/Arm|Upper|Fore|Palm/.test(bone))
      waist[side].push(k);
  }
  const dagger = Array.from({ length: back.geometry.attributes.position.count }, (_, i) => i);
  const p = new Vector3();
  function axisY(indices: number[]) {
    let low = Infinity;
    for (const k of indices) {
      skin.getVertexPosition(k, p);
      low = Math.min(p.y, low);
    }
    return low;
  }
  function gap(limb: number[], i: number) {
    // Outside envelope of the cinches around each hip. Include the pommel.
    const side = i === 0 ? -1 : 1;
    const cells = new Map<number, number>();
    const insert = (k: number, mesh = skin) => {
      mesh.getVertexPosition(k, p);
      const y = Math.round(p.y / 0.008),
        z = Math.round(p.z / 0.008),
        key = y * 1000 + z;
      cells.set(key, Math.max(cells.get(key) ?? -0.3, side * p.x));
    };
    for (const k of waist[i]) insert(k);
    for (const k of dagger) insert(k, back);
    let low = 0.3;
    for (const k of limb) {
      skin.getVertexPosition(k, p);
      const y = Math.round(p.y / 0.008),
        z = Math.round(p.z / 0.008),
        key = y * 1000 + z;
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++) low = Math.min(low, side * p.x - (cells.get(key + a * 1000 + b) ?? -0.3));
    }
    return low;
  }
  const bone = (name: string) => rider.group.getObjectByName(name) as Bone;
  const wrist = (side: number) => bone('Palm' + (side === 1 ? 'R' : 'L'));
  const head = bone('Head');
  function palms(pose: RiderPose) {
    const broad = bone('UpperR').position.x > 0.138;
    let inset = broad ? 0.03 : 0.027,
      span = broad ? 0.093 : 0.086;
    if (pose.state === 'rope') {
      inset = broad ? 0.074 : 0.071;
      span = broad ? 0.073 : 0.066;
    }
    if (pose.state === 'swing') {
      inset = broad ? 0.066 : 0.062;
      span = broad ? 0.082 : 0.071;
    }
    if (pose.state === 'brace') inset = broad ? 0.044 : 0.039;
    if (pose.state === 'hang' || pose.state === 'pull') {
      const x = Math.max(0, Math.min(1, ((pose.progress ?? 0) - 0.096) / 0.296));
      const turn = x * x * (3 - 2 * x);
      inset = (broad ? 0.02 : 0.018) - 0.0027 * turn;
      span = (broad ? 0.094 : 0.089) - 0.004 * turn;
    }
    return [-1, 1].map(s =>
      wrist(s).localToWorld(new Vector3(-s * inset, -span, 0.002).applyAxisAngle(new Vector3(0, 0, 1), s * 0.424))
    );
  }
  function sample(pose: RiderPose, steps = 1, dt = 1 / 60) {
    for (let i = 0; i < steps; i++) rider.update(dt, pose);
    // SkinnedMesh updates its inverse bind transform in updateMatrixWorld.
    // The similarly named updateWorldMatrix does not run that override.
    rider.group.updateMatrixWorld(true);
    return {
      soles: foot.map(axisY),
      gloveGap: pose.state === 'idle' ? glove.map(gap) : [],
      cuffsGap: pose.state === 'idle' ? cuffs.map(gap) : [],
      head: head.getWorldPosition(new Vector3()).toArray(),
      palms: palms(pose).map(v => v.toArray()),
      valid: skin.skeleton.bones.every(b => b.matrixWorld.elements.every(Number.isFinite))
    };
  }
  function ledge(y: number, z: number) {
    const out: Record<string, number> = {};
    const joints: Record<string, number[]> = {};
    for (const key of Object.keys(parts)) {
      if (/Tail|Scarf|Head|Neck|Chest|Spine/.test(key)) continue;
      let deepest = 0;
      for (const k of parts[key]) {
        skin.getVertexPosition(k, p);
        deepest = Math.max(deepest, Math.min(z - p.z, y - p.y));
      }
      if (deepest > 0.0005) out[key] = Math.round(deepest * 1000);
      if (/Calf|Boot|Pelvis/.test(key)) {
        joints[key] = bone(key)
          .getWorldPosition(p)
          .toArray()
          .map(x => Math.round(x * 1000));
      }
    }
    return { out, joints };
  }
  function clearance(sdf: (p: Vector3) => number) {
    const gap: Record<string, number> = {};
    let deepest = 1;
    for (const key of Object.keys(parts)) {
      let low = Infinity;
      for (const i of parts[key]) low = Math.min(low, sdf(skin.getVertexPosition(i, p)));
      gap[key] = Math.round(low * 1000);
      deepest = Math.min(deepest, low);
    }
    if (daggerHand.visible) {
      let low = Infinity;
      for (let i = 0; i < daggerHand.geometry.attributes.position.count; i++)
        low = Math.min(low, sdf(daggerHand.getVertexPosition(i, p)));
      gap.Blade = Math.round(low * 1000);
    }
    return { deepest: Math.round(deepest * 1000), gap };
  }
  function ramp(y: number, z: number) {
    const r = RAMP.radius;
    return clearance(p => r - Math.hypot(Math.min(0, p.y + y - RAMP.y - r), Math.min(0, p.z + z + RAMP.begin)));
  }
  function tunnel(lo: number, hi: number) {
    return clearance(p => Math.min(p.x - lo, hi - p.x));
  }
  return { sample, palms, ledge, ramp, tunnel, clearance };
}
