import { Vector3 } from 'three';

// Articulated leg targets sampled at twelfths of the support phase. Each
// row gives the boot followed by a preferred knee direction (millimetres).
// Both were fitted together to clear a 1.98 m ledge with a smooth arc.
// These animate the limbs only. The simulation supplies support and progress.
const plant = [
  [-137, 138, -135, -89, -373, -180],
  [-137, 147, -124, -98, -368, -186],
  [-138, 187, -87, -127, -346, -208],
  [-145, 261, -35, -165, -292, -258],
  [-162, 363, 20, -208, -148, -337],
  [-186, 459, 76, -230, 78, -345],
  [-209, 474, 146, -188, 245, -289],
  [-224, 415, 131, -90, 319, -264],
  [-202, 263, -156, -75, 262, -323],
  [-170, 111, -275, -105, 52, -406],
  [-143, 51, -166, -99, -215, -351],
  [-121, 65, -65, -63, -372, -191],
  [-110, 87, -30, -28, -421, -38]
];
const trail = [
  [136, 180, -135, 72, -340, -241],
  [136, 181, -129, 72, -341, -239],
  [132, 174, -62, 77, -360, -208],
  [126, 163, 56, 86, -378, -170],
  [116, 141, 211, 103, -375, -166],
  [106, 122, 379, 122, -383, -131],
  [100, 116, 530, 140, -399, -19],
  [100, 122, 633, 150, -371, 134],
  [99, 132, 670, 145, -303, 258],
  [99, 135, 607, 156, -323, 223],
  [97, 121, 445, 159, -383, 85],
  [97, 88, 212, 109, -408, -9],
  [110, 87, 35, 28, -422, -4]
];

export function mantleStep(side: number, progress: number) {
  const keys = side < 0 ? plant : trail;
  const k = progress * (keys.length - 1);
  const i = Math.min(keys.length - 2, Math.floor(k)),
    t = k - i;
  const a = keys[Math.max(0, i - 1)],
    b = keys[i];
  const c = keys[i + 1],
    d = keys[Math.min(i + 2, keys.length - 1)];
  function channel(j: number) {
    const m = (c[j] - a[j]) * 0.5,
      n = (d[j] - b[j]) * 0.5;
    const delta = c[j] - b[j];
    return 0.001 * (b[j] + t * (m + t * (3 * delta - 2 * m - n + t * (m + n - 2 * delta))));
  }
  return {
    ankle: new Vector3(channel(0), channel(1), channel(2)),
    pole: new Vector3(channel(3), channel(4), channel(5)).normalize()
  };
}
