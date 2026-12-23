import { Color } from 'three';

import { clamp, ease, mix } from '../sim/course';
import type { Dragon } from './bonds';
import type { Point3, Shell, Swatch } from './loft';

// Brow width, muzzle width, facial depth, snout length, eye aperture and
// cant, cheek spine length, and the relief of the median crest.
type Shape = [number, number, number, number, number, number, number, number];
const forms: Record<Dragon['name'], Shape> = {
  Tairn: [1.155, 1.12, 1.12, 1.067, 1.065, 0.084, 1.065, 1.23],
  Andarna: [1.14, 0.781, 1.19, 0.54, 1.22, 0.038, 0.56, 0.63],
  Feirge: [0.89, 0.71, 0.96, 1.09, 1.05, 0.105, 1.08, 0.78],
  Aotrom: [1.01, 1.01, 1.01, 0.96, 1.13, 0.069, 0.72, 0.8],
  Sliseag: [1.13, 1.03, 1.12, 0.97, 0.94, 0.073, 1.06, 1.31],
  Deigh: [0.94, 0.86, 0.96, 1.05, 1.0, 0.083, 0.93, 1.18],
  Baide: [1.03, 0.94, 0.99, 0.88, 1.13, 0.093, 1.09, 0.93],
  Cath: [1.12, 1.22, 1.11, 0.89, 0.882, 0.053, 0.78, 1.09],
  Glane: [0.91, 0.77, 0.91, 1.04, 1.15, 0.105, 1.13, 0.85],
  Cuir: [1.1, 1.15, 1.03, 1.025, 1.08, 0.097, 0.72, 0.78],
  Sgaeyl: [1.0, 0.88, 1.03, 1.04, 1.06, 0.102, 1.02, 1.23],
  Chradh: [1.21, 1.313, 1.16, 0.847, 0.925, 0.041, 1.04, 0.78]
};
// Bridge fullness, tip taper, chin mass and upturn at the nostrils.
const muzzles: Record<Dragon['name'], [number, number, number, number]> = {
  Tairn: [0.065, 0.097, 1.043, -0.062],
  Andarna: [-0.15, 0.04, 0.79, 0.062],
  Feirge: [-0.087, 0.158, 0.95, -0.1],
  Aotrom: [0.034, 0.04, 0.987, 0.035],
  Sliseag: [0.061, 0.082, 1.045, -0.019],
  Deigh: [-0.015, 0.114, 0.936, -0.052],
  Baide: [0.105, 0.034, 0.89, 0.018],
  Cath: [0.102, 0.021, 1.12, 0.084],
  Glane: [-0.112, 0.177, 0.904, -0.128],
  Cuir: [0.081, 0.042, 1.03, -0.01],
  Sgaeyl: [-0.034, 0.216, 0.99, -0.146],
  Chradh: [0.134, 0.013, 1.189, 0.123]
};

export function form(spec: Dragon) {
  const [width, muzzle, depth, length, eye, tilt, fan, crest] = forms[spec.name];
  const [bridge, taper, chin, upturn] = muzzles[spec.name];
  return {
    width,
    muzzle,
    depth,
    length,
    eye,
    tilt,
    fan,
    crest,
    bridge,
    taper,
    chin,
    upturn,
    young: spec.name === 'Andarna'
  };
}

export type Form = ReturnType<typeof form>;

/** Reshape a whole cranium together, including the borders between lips,
 * gums and teeth. Leave the neck attachment and mandible pivot in place. */
export function fit(shape: Form, [x, y, z]: Point3): Point3 {
  const face = ease((z - 4.55) / 0.86);
  const nose = ease((z - 6.4) / 1.04);
  const tip = ease((z - 7.08) / 0.712);
  const cheek = shape.young ? 1 - 0.132 * ease((5.79 - y) / 0.534) : 1;
  const w = mix(shape.width, shape.muzzle, nose) * (1 + shape.bridge * nose * (1 - tip) - shape.taper * tip) * cheek;
  const h = mix(shape.depth, shape.young ? 0.954 : shape.depth, nose);
  const height = mix(1, h, Math.max(face, ease((y - 6.31) / 0.784)));
  const jaw = Math.min(0, y - 5.344) * (shape.chin - 1) * face;
  // A smooth start to the change in length avoids a kink below each eye.
  const dz = z <= 6.29 ? 0 : z < 6.65 ? (z - 6.29) ** 2 / 0.72 : z - 6.47;
  return [
    x * mix(1, w, Math.max(face, ease((Math.abs(x) - 0.57) * 2.5))),
    5.52 + (y - 5.52) * height + jaw + tip * shape.upturn,
    z + dz * (shape.length - 1)
  ];
}

export function shade(a: Swatch, b: Swatch, u: number, value = 1) {
  return new Color(a).lerp(new Color(b), clamp(u)).multiplyScalar(value);
}

export function patch(shell: Shell, i: number, width: number, positive: boolean) {
  if (positive) shell.quad(i - width - 2, i - width - 1, i, i - 1);
  else shell.quad(i - 1, i, i - width - 1, i - width - 2);
}
