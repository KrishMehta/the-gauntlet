import { clamp, ease, FLIGHTS, METERS, mix, RADIUS, sAt } from './course';

function hash(i: number, j: number) {
  const h = Math.sin(i * 217.571 + j * 317.043) * 46281.201;
  return h - Math.floor(h);
}

export function noise(x: number, y: number) {
  const i = Math.floor(x),
    j = Math.floor(y),
    f = ease(x - i),
    v = ease(y - j);
  return mix(mix(hash(i, j), hash(i + 1, j), f), mix(hash(i, j + 1), hash(i + 1, j + 1), f), v);
}

export function deckAt(i: number, z: number) {
  const r = FLIGHTS[i],
    s = sAt(i, z);
  if (i === 3) return r.start + 1.35 * clamp(s / 18) + 8.65 * ease((s - 24.1) / 5);
  if (i === 4) return r.start + 6.8 * ease((s - 26.4) / 6);
  return mix(r.start, r.end, clamp(s / METERS));
}

/** The parapets and chains anchor into the same terraced face used by camera collision. */
export function wallX(y: number, z: number) {
  let x = -4.66;
  for (let i = 1; i < 5; i++) {
    const h = deckAt(i, z);
    x -= 2 * RADIUS * ease((y - h + 9) / 9.3);
  }
  if (y < -5) x += Math.pow((-y - 5) / 148, 1.8) * 26;
  const distance = Math.max(-z - METERS, z, 0);
  if (distance < 10) {
    const outside = ease(distance / 4.85);
    const second = z > 0 ? 2 : 1;
    for (let i = second; i < 5; i += 2) {
      const offset = deckAt(i, z) - y;
      x -= 3.5 * outside * ease((10 - Math.abs(offset - 3)) * 0.12);
    }
  } else {
    const t = distance - 10;
    x += Math.min(12, t * 0.17) * Math.sin(0.072 * z + 0.46 * y * 0.05);
    x -= Math.max(t - 48, 0) * 0.33;
  }
  if (y > 51) x -= Math.min(34, (y - 51) * 1.4) + ease((-z - 34) / 9) * ease((y - 51) / 3) * 13;
  return x;
}

export function detail(y: number, z: number) {
  const fracture = noise(z * 0.17 + Math.sin(y * 0.05), y * 0.14);
  const shelf = Math.sin(1.44 * y + z * 0.69 + 2.23 * noise(z * 0.45, y * 0.23));
  return (
    (noise(z * 0.075 + y * 0.012, y * 0.031) - 0.59) * 4.6 +
    (0.5 - Math.abs(noise(z * 0.27 + y * 0.035, y * 0.11) - 0.54)) * 2.68 -
    1.05 +
    fracture * 0.49 +
    (noise(z * 0.97, y * 0.74) - 0.6) * 0.8 +
    (noise(z * 3.27, y * 3.96) - 0.5) * 0.22 +
    Math.tanh(shelf * 3.25) * 0.14
  );
}

export const cliffX = (y: number, z: number) => wallX(y, z) + detail(y, z);
