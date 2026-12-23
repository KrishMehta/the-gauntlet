import { Color, Vector3, type BufferGeometry, type SkinnedMesh } from 'three';

import dyes from './undertones.json';

// Alter the patterns in bind space, before motion or inverse kinematics.
// Dimensions are changes in millimetres to the two base jacket cuts. The
// last pair change shoulder slope and the position of the fitted waist.
type Pattern = [
  shoulder: number,
  chest: number,
  depth: number,
  waist: number,
  hip: number,
  upperArm: number,
  forearm: number,
  thigh: number,
  slope: number,
  waistRise: number
];
const patterns: Pattern[] = [
  [-19, -10, -7, -6, -9, -7, -5, -7, 15, 12], // Violet
  [-7, 4, 3, 5, 2, 1, 0, 0, 11, -5], // Rhiannon
  [-10, 2, 2, -7, -7, -3, -2, -5, 16, -7], // Ridoc
  [-6, 4, 3, -5, -6, -1, -1, -4, 13, -4], // Sawyer
  [8, 17, 14, 13, 4, 10, 6, 3, 9, 8], // Jack
  [-2, 6, 4, 2, -2, 2, 1, -2, 12, 1], // Dain
  [-6, 1, -1, -2, -5, 2, 2, -2, 9, 5], // Imogen
  [-4, 6, 3, -5, -5, 1, 1, -4, 11, 5], // Bodhi
  [12, 21, 13, 0, -5, 7, 4, -4, 12, 0], // Xaden
  [15, 24, 14, 8, 1, 12, 8, 2, 11, -6], // Garrick
  [4, 10, 7, 1, -3, 5, 3, -2, 14, -3] // Liam
];

// With the sleeves rolled up the wrists and hands are bare. Match the
// exposed forearm tone and preserve baked occlusion between the fingers.
const forearmTones: Record<number, number> = Object.fromEntries(
  Object.entries(dyes).map(([i, tone]) => [i, parseInt(tone, 16)])
);
const sleeveSin = Math.sin(0.424),
  sleeveCos = Math.cos(0.424);
const sleeveY = 1424;
const glove = new Color(0x333137).multiplyScalar(0.7);

function fade(a: number, b: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// A sparse set of control rings, shared by the cloth, seams and fasteners.
// The arms have their own local frame. Changes go to zero before the wrist
// and before the top of the boot, leaving all contact surfaces unchanged.
function tailor(geometry: BufferGeometry, index: number, armBones: number[], common: boolean) {
  const [shoulder, chest, depth, waist, hip, biceps, forearm, thigh, slope, rise] = patterns[index];
  const shoulderX = [0, 1, 6].includes(index) ? 180 : 198;
  const { position, normal, skinWeight, skinIndex, color, uv } = geometry.attributes;
  const flesh = new Color(forearmTones[index] ?? 0);
  const side = new Vector3(),
    vertical = new Vector3(),
    forward = new Vector3();
  const p = new Vector3(),
    n = new Vector3(),
    cross = new Vector3();

  function move(out: Vector3, x: number, y: number, z: number, arm: number) {
    const dir = x < 0 ? -1 : 1;
    const lateral = Math.abs(x);
    let dx = 0,
      dy = 0,
      dz = 0;
    if (arm < 1) {
      const body = fade(760, 935, y);
      const waistline = fade(933, 1102, y);
      const rib = fade(1100, 1337, y);
      const top = fade(1340, 1450, y);
      const neck = fade(1410, 1490, y);
      const outer = fade(72, 190, lateral);
      const belt = hip + (waist - hip) * waistline;
      const breadth = belt + (chest - belt) * rib;
      const width = breadth + (shoulder * outer - breadth) * top;
      const thickness = (0.65 * belt + (depth - 0.65 * belt) * rib) * (1 - neck);
      const leg = fade(471, 694, y) * (1 - body);
      const trouser = leg * thigh * fade(0, 35, lateral);
      dx = body * width * Math.min(1, lateral / (165 - 32 * waistline + 52 * rib)) + (trouser * (lateral - 93)) / 86;
      dz = ((body * thickness) / 134 + trouser / 95) * z;
      dy = rise * fade(803, 1025, y) * fade(1255, 1047, y) - slope * top * outer;
    }
    if (arm > 0) {
      // The upper arm points 0.424 radians out from vertical in the rig.
      const u = sleeveCos * (lateral - shoulderX) + sleeveSin * (y - sleeveY);
      const d = sleeveSin * (lateral - shoulderX) - sleeveCos * (y - sleeveY);
      const cap = fade(303, 76, d);
      const swell =
        (biceps * (0.43 + 0.57 * fade(36, 155, d)) * fade(338, 205, d)) / 65 +
        (forearm * fade(241, 357, d) * fade(542, 408, d)) / 51;
      dx += arm * (cap * shoulder + u * sleeveCos * swell - dx);
      dy += arm * (-cap * slope + u * sleeveSin * swell - dy);
      dz += arm * (z * swell - dz);
    }
    return out.set(x + dir * dx, y + dy, z + dz);
  }

  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i) * 1000,
      y = position.getY(i) * 1000,
      z = position.getZ(i) * 1000;
    if (y <= 470) continue;
    let arm = 0,
      digit = false;
    for (let j = 0; j < 4; j++) {
      const joint = armBones[skinIndex.getComponent(i, j)];
      if (!joint) continue;
      const w = skinWeight.getComponent(i, j);
      arm += w;
      if (joint === 2 && w > 0) digit = true;
    }
    // The common hand mesh takes the forearm tone on the matte swatch.
    if (common && forearmTones[index] && digit && uv.getX(i) > 0.5 && uv.getY(i) < 0.5) {
      // Normalized ushort colors must saturate instead of wrapping at bright nails.
      color.setXYZ(
        i,
        Math.min(1, (color.getX(i) * flesh.r) / glove.r),
        Math.min(1, (color.getY(i) * flesh.g) / glove.g),
        Math.min(1, (color.getZ(i) * flesh.b) / glove.b)
      );
    }
    if (arm >= 0.999 && y < 876) continue;
    move(p, x, y, z, arm);
    position.setXYZ(i, p.x * 0.001, p.y * 0.001, p.z * 0.001);
    // Transform each baked normal by the cofactor of the local deformation.
    // Keep the matching normals along UV seams and overlapping leather hems.
    move(side, x + 0.25, y, z, arm).sub(p);
    move(vertical, x, y + 0.25, z, arm).sub(p);
    move(forward, x, y, z + 0.25, arm).sub(p);
    const a = normal.getX(i),
      b = normal.getY(i),
      c = normal.getZ(i);
    n.crossVectors(vertical, forward)
      .multiplyScalar(a)
      .addScaledVector(cross.crossVectors(forward, side), b)
      .addScaledVector(cross.crossVectors(side, vertical), c)
      .normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}

// Keep source geometry immutable for ghosts, other riders and LOD swaps.
// Each player only owns the fitted pieces that have actually been displayed.
export function createTailoring(index: number) {
  const cuts = new Map<BufferGeometry, BufferGeometry>();
  let arms: number[] | undefined;
  return {
    fit(mesh: SkinnedMesh) {
      const source = mesh.geometry;
      if (mesh.name !== 'Uniform' && mesh.name !== 'Kit' + index && mesh.name !== 'StowedGrip') return source;
      let garment = cuts.get(source);
      if (!garment) {
        arms ??= mesh.skeleton.bones.map(bone =>
          /^(Palm|Fingers|Tips|Thumb)/.test(bone.name)
            ? 2
            : /^(Shoulder|Upper|Fore|Yoke|Scale|Elbow|Cuff)[LR]$/.test(bone.name)
              ? 1
              : 0
        );
        garment = source.clone();
        tailor(garment, index, arms, mesh.name === 'Uniform');
        cuts.set(source, garment);
      }
      return garment;
    },
    dispose() {
      for (const garment of cuts.values()) garment.dispose();
      cuts.clear();
    }
  };
}
