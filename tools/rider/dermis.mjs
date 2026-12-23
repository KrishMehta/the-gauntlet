// Register skin pigment on the true three-dimensional surface. Nothing from
// the eyes, enamel, hair or background belongs in the skin's reflectance map.
// Only the final atlas is needed in-game, at any expression and viewing angle.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [key, output] = process.argv.slice(2);
const path = fileURLToPath(new URL('.work/', import.meta.url));
const meta = JSON.parse(readFileSync(path + 'surface-' + key + '.json'));
const {
  id,
  curves,
  portrait: [pw, ph],
  size: [w, h],
  source: [sw, sh],
  stride,
  vertices
} = meta;
const base = readFileSync(path + 'base-' + key + '.rgb');
const raw = readFileSync(path + 'surface-' + key + '.bin');
const v = new Float32Array(raw.buffer, raw.byteOffset, stride * vertices);
const triangles = new Uint32Array(raw.buffer, raw.byteOffset + v.byteLength);
const ref = fileURLToPath(new URL('../../src/rider/portraits/' + meta.name + '.webp', import.meta.url));
const source = execFileSync('dwebp', ['-quiet', ref, '-ppm', '-o', '-'], { maxBuffer: 1e7 }).subarray(-pw * ph * 3);
if (base.length !== sw * sh * 3 || source.length !== pw * ph * 3 || stride !== 19) throw Error('Incorrect chart size');
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;

const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function sample(buf, width, x, y, channel = 0, n = 3) {
  const u = x | 0,
    v = y | 0,
    addr = (u + v * width) * n + channel,
    end = addr + width * n;
  return mix(mix(buf[addr], buf[addr + n], x - u), mix(buf[end], buf[end + n], x - u), y - v);
}

// A summed-area table separates the broad light falling across the head
// from the finer information carried by pores, stubble and expression lines.
const sums = new Float64Array(pw * ph);
for (let y = 0; y < ph; y++) {
  let row = 0;
  for (let x = 0; x < pw; x++) {
    const i = y * pw + x;
    row += 0.26 * source[i * 3] + 0.56 * source[i * 3 + 1] + 0.18 * source[i * 3 + 2];
    sums[i] = row + (y ? sums[i - pw] : 0);
  }
}

function mean(x, y, r) {
  const i = (y - r) * pw + x - r,
    d = 2 * r;
  return (sums[i + d * (pw + 1)] + sums[i] - sums[i + d] - sums[i + pw * d]) / (d * d);
}

const tones = curves.reference.map(([x, y]) => mean(Math.round(x), Math.round(y), 10)).sort((a, b) => a - b);
const mid = tones[tones.length >> 1];
const boundaries = Object.fromEntries(
  Object.entries(curves).map(([key, points]) => {
    const xs = points.map(p => p[0]),
      ys = points.map(p => p[1]);
    const bounds = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    const edges = points.map(([x, y], i) => {
      const [u, v] = points[(i + 1) % points.length],
        dx = u - x,
        dy = v - y;
      return [x, y, dx, dy, 1 / Math.max(dx * dx + dy * dy, 0.001)];
    });
    return [key, { bounds, edges }];
  })
);

// Negative inside. Use distances at the inner margins, never square masks.
function distance({ bounds: b, edges }, x, y, r = 12) {
  if (x < b[0] - r || y < b[1] - r || x > b[2] + r || y > b[3] + r) return r;
  let inside = false,
    min = r * r;
  for (let j = 0; j < edges.length; j++) {
    const e = edges[j],
      u = x - e[0],
      v = y - e[1],
      dx = e[2],
      dy = e[3];
    if (v > 0 !== v > dy && u * dy * (dy > 0 ? 1 : -1) < v * dx * (dy > 0 ? 1 : -1)) inside = !inside;
    const t = clamp((u * dx + v * dy) * e[4], 0, 1);
    min = Math.min(min, (u - dx * t) ** 2 + (v - dy * t) ** 2);
  }
  return Math.sqrt(min) * (inside ? -1 : 1);
}

// Rasterize the same topology in the camera's depth plane and UV space.
function raster(u, width, height, visit) {
  for (let t = 0; t < triangles.length; t += 3) {
    const a = triangles[t] * stride,
      b = triangles[t + 1] * stride,
      c = triangles[t + 2] * stride;
    const ax = v[a + u] - 0.5,
      ay = v[a + u + 1] - 0.5,
      bx = v[b + u] - 0.5,
      by = v[b + u + 1] - 0.5,
      cx = v[c + u] - 0.5,
      cy = v[c + u + 1] - 0.5;
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))),
      y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy)));
    const x1 = Math.min(width - 1, Math.max(ax, bx, cx)),
      y1 = Math.min(height - 1, Math.max(ay, by, cy));
    const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(det) < 1e-7) continue;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const B = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / det;
        const C = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / det;
        if (B < -1e-6 || C < -1e-6 || B + C > 1.000001) continue;
        visit(y * width + x, a, b, c, 1 - B - C, B, C);
      }
  }
}

const depth = new Float32Array(pw * ph).fill(-1e6);
raster(7, pw, ph, (i, a, b, c, A, B, C) => {
  depth[i] = Math.max(depth[i], A * v[a + 9] + B * v[b + 9] + C * v[c + 9]);
});

// Relative to the undertone already supplied by the vertex pigments.
// Match hidden regions to the visible skin while preserving the CC0 details.
const palette = [
  [193, 164, 138],
  [123, 81, 50],
  [197, 157, 119],
  [193, 151, 116],
  [173, 139, 113],
  [202, 157, 114],
  [222, 172, 129],
  [215, 178, 131],
  [214, 183, 142],
  [180, 142, 109],
  [178, 139, 111]
][id];
const reference = [224, 177, 152];
if (id === 1) reference.splice(0, 3, 108, 62, 43);
if ([2, 5, 9].includes(id)) reference.splice(0, 3, 209, 159, 135);
if ([3, 4, 7, 8, 10].includes(id)) reference.splice(0, 3, 231, 173, 144);
const correction = palette.map((x, c) => x / reference[c]);
const rgb = Buffer.alloc(w * h * 3);
const covered = new Uint8Array(w * h);
const at = new Float64Array(stride);
const own = new Float64Array(3),
  reverse = new Float64Array(3);
const eyeR = boundaries['eye.R'],
  eyeL = boundaries['eye.L'];
const { oval, outer, inner, browR, browL } = boundaries;
// The upper limits of uninterrupted skin in the reference. Hair (including
// wisps in front of the face) is already fitted to its own animated mesh.
const exposed = [
  [
    [461, 496],
    [523, 333],
    [632, 213],
    [735, 211],
    [796, 335]
  ],
  [
    [389, 258],
    [470, 202],
    [652, 111],
    [739, 156]
  ],
  [
    [451, 404],
    [527, 332],
    [659, 287],
    [753, 197],
    [792, 240]
  ],
  [
    [372, 358],
    [440, 303],
    [509, 216],
    [633, 171],
    [715, 290]
  ],
  [
    [412, 271],
    [519, 246],
    [586, 296],
    [690, 246],
    [747, 292]
  ],
  [
    [421, 242],
    [527, 166],
    [635, 159],
    [700, 115],
    [759, 244]
  ],
  [
    [455, 456],
    [504, 234],
    [579, 160],
    [684, 116],
    [770, 190]
  ],
  [
    [314, 372],
    [387, 314],
    [444, 244],
    [538, 216],
    [577, 170],
    [670, 323]
  ],
  [
    [512, 346],
    [575, 279],
    [623, 250],
    [692, 224],
    [734, 176],
    [802, 309]
  ],
  [
    [449, 239],
    [512, 166],
    [659, 125],
    [703, 204]
  ],
  [
    [398, 261],
    [439, 210],
    [558, 149],
    [638, 133],
    [697, 226]
  ]
][id];

function boundary(x) {
  if (x <= exposed[0][0]) return exposed[0][1];
  for (let j = 1; j < exposed.length; j++) {
    const [u, v] = exposed[j - 1],
      [r, s] = exposed[j];
    if (x <= r) return mix(v, s, (x - u) / (r - u));
  }
  return exposed.at(-1)[1];
}

function pigment(k, dest, mirrored) {
  const eyeHeight = at[5],
    cheek = Math.abs(at[4]);
  if (eyeHeight > 67 || eyeHeight < -111 || at[6] > -44 || cheek > 79) return 0;
  const x = at[k + 4] - 0.5,
    y = at[k + 5] - 0.5;
  if (x < 60 || x > pw - 61 || y < 60 || y > ph - 61) return 0;
  const px = at[k] | 0,
    py = at[k + 1] | 0;
  let visible = smooth(0.045, 0.51, at[k + 3]) * smooth(2.9, 0.36, depth[py * pw + px] - at[k + 2]);
  visible *= smooth(-44, -81, at[6]) * smooth(79, 55, cheek) * smooth(62, 34, eyeHeight);
  visible *= smooth(1, -29, distance(oval, x, y, 30));
  visible *= smooth(-6, 28, y - boundary(x));
  if (id === 0) visible *= smooth(499, 548, x);
  // Keep the raised scar in the model's chart. Fade only along
  // its path, preserving the expression either side of the brow.
  if (id === 8 && at[4] < -30) visible *= 0.075 + 0.925 * smooth(2.5, 8, Math.abs(at[4] + 53.1 - 0.224 * eyeHeight));
  if (visible < 0.001) return 0;
  const eye = Math.min(distance(eyeR, x, y), distance(eyeL, x, y));
  const lips = distance(outer, x, y);
  const mouth = distance(inner, x, y);
  const brow = Math.min(distance(browR, x, y), distance(browL, x, y));
  const lip = smooth(6, -2, lips);
  visible *= smooth(-0.6, 4.4, eye) * smooth(-0.4, 3.1, mouth);
  // Brows are actual raised geometry. Keep their roots, not a second arch.
  visible *= 0.25 + 0.75 * smooth(0, 10, brow);
  if (mirrored) visible *= smooth(5, 20, cheek) * (1 - 0.92 * lip) * smooth(1, 11, eye) * 0.49;
  if (visible < 0.001) return 0;
  const u = Math.round(x),
    z = Math.round(y);
  const broad = mean(u, z, 56),
    local = mean(u, z, 16),
    small = mean(u, z, 3);
  const r = sample(source, pw, x, y, 0),
    g = sample(source, pw, x, y, 1),
    b = sample(source, pw, x, y, 2);
  const luma = 0.26 * r + 0.56 * g + 0.18 * b;
  const stubble = (id === 5 ? 0.8 : id === 8 ? 0.57 : 0.18) * smooth(-33, -58, eyeHeight) * smooth(8, 18, cheek);
  const moustache = id === 5 ? smooth(-27, -41, eyeHeight) * smooth(-51, -41, eyeHeight) * smooth(31, 18, cheek) : 0;
  const beard = Math.max(stubble, 0.81 * moustache);
  const lowerLid = smooth(-1, -7, eyeHeight) * smooth(-24, -12, eyeHeight) * smooth(24, 9, Math.abs(cheek - 32));
  // Reject clipped highlights, cut-in locks and cold specular reflections.
  const hairline = Math.max(smooth(18, 43, eyeHeight), smooth(44, 61, cheek));
  visible *= 1 - hairline * (1 - smooth(0.23, 0.57, local / mid)) * (1 - beard);
  visible *= smooth(1.85, 1.18, (0.66 * local + 0.34 * small) / mid) * smooth(-31, -2, r - b);
  // Decompose log contrast. Retain texture at full strength, reduce broad
  // directional light and let the 3D normals produce the large gradients.
  const low = mix(0.19, 0.53, Math.max(lip * 0.56, beard));
  const thread = smooth(0.75, 0.24, luma / mid) * smooth(1, 0.46, luma / Math.max(1, small));
  visible *= 1 - 0.91 * thread * hairline;
  const amplitude = mix(0.81, 0.938, Math.max(beard, id === 3 ? 0.41 : 0));
  const value = Math.max(
    0.19,
    1 +
      (((luma - small) * 1.13 + (small - local) * 0.94 + (local - broad) * 0.61) * amplitude + (broad - mid) * low) /
        Math.max(0.85 * mid, mix(mid, broad, 0.61))
  );
  // The region immediately below the eye is slightly less reflective
  // than the cheek. Preserve the crescent without baking in a cast shadow.
  const socket = [0.048, 0.025, 0.032, 0.097, 0.042, 0.099, 0.052, 0.046, 0.031, 0.064, 0.055][id];
  const softLip = [0.984, 1.105, 1.122, 1.019, 1.017, 1.036, 1.022, 1.083, 1.036, 1.03, 1.158][id];
  const tone = clamp(value, 0.37, 1.246) * (1 - lowerLid * socket) * (1 - 0.123 * moustache) * mix(1, softLip, lip);
  const d = Math.max(40, luma);
  const blush = clamp((r - g) / d - 0.35, -0.2, 0.33);
  const ochre = clamp((g - b) / d - 0.14, -0.23, 0.19);
  const strength = 0.389 + 0.18 * lip;
  dest[0] = tone * palette[0] * (1 + strength * (0.58 * blush + 0.12 * ochre));
  dest[1] = tone * palette[1] * (1 + strength * (-0.58 * blush + 0.35 * ochre));
  dest[2] = tone * palette[2] * (1 + strength * (-0.38 * blush - 1.06 * ochre));
  return visible;
}

// Blend the complexion across the gap between registering the front
// of the face and the concealed surfaces behind the ears. Measurements
// below are in the model's coordinates, in millimetres from eye height.
const grad = (x, r) => Math.exp((-x * x) / (r * r));
// Local corrections measured against the same patches on a lit head.
// Values are percentages, from brow to chin. These act on skin only,
// independently of eye shading, facial hair, background and camera.
const relief = [
  // brow  nose tip  orbit  cheek temple upper lip  jaw chin
  [-6, -9, 6, -6, -1, -5, -9, -4, 5], // Violet
  [-6, 5, 5, 10, 6, 4, 6, -4, 14], // Rhiannon
  [-4, -7, 16, -3, 6, -5, -9, -10, 3], // Ridoc
  [-10, -13, 10, -10, 5, -11, -9, -6, -3], // Sawyer
  [-5, -17, 6, -10, 2, -5, -13, -12, 2], // Jack
  [2, -13, 9, -12, -3, -7, -10, -5, 0], // Dain
  [7, -6, 19, -6, -1, -10, -9, -13, -4], // Imogen
  [8, -3, 14, -8, 7, -9, -13, -8, 0], // Bodhi
  [10, -3, 15, 9, 0, -12, -16, -12, 1], // Xaden
  [5, -7, 3, -2, 3, -9, -9, -4, 5], // Garrick
  [3, -10, 16, -9, 6, -7, -8, -7, 5] // Liam
][id];

function undertone() {
  const x = Math.abs(at[4]),
    y = at[5],
    z = at[6];
  const front = smooth(-75, -112, z);
  const temple = smooth(38, 69, x) * smooth(-75, -23, y) * smooth(-52, -101, z);
  const jaw = grad(x - 57, 16) * grad(y + 61, 24) * smooth(-29, -86, z);
  const lower = smooth(-53, -84, y) * smooth(-133, -99, y) * smooth(-36, -93, z);
  const growth = [0.05, 0, 0.04, 0.103, 0.114, 0.095, 0.014, 0.041, 0.036, 0.099, 0.05][id];
  const brow = grad(x - 18, 37) * grad(y - 24, 24);
  const bridge = grad(x, 11) * grad(y + 7, 17);
  const tip = grad(x, 9) * grad(y + 33, 8);
  const socket = grad(x - 30, 22) * grad(y + 11, 14);
  const cheek = grad(x - 36, 21) * grad(y + 36, 19);
  const upperLip = grad(x, 22) * grad(y + 54, 5.3);
  const chin = grad(x, 22) * grad(y + 87, 15);
  const shift =
    relief[0] * brow +
    relief[1] * bridge +
    relief[2] * tip +
    relief[3] * socket +
    relief[4] * cheek +
    relief[6] * upperLip +
    relief[8] * chin;
  const halo = grad(x - 28, 28) * grad(y + 63, 14);
  const dimple = [0.008, 0, 0.023, 0.046, 0.044, 0.068, 0.004, 0.068, -0.037, 0.073, 0.05][id] * halo;
  // The jaw screens the upper neck from the sky. Keep the side of
  // the neck lighter where scattered light reaches around the ears.
  const neck = id === 8 ? 0 : smooth(-87, -66, z) * smooth(-80, -113, y) * (0.136 + 0.091 * grad(x, 33));
  return 1 + 0.01 * (shift * front + relief[5] * temple + relief[7] * jaw) - lower * growth - neck + dimple;
}

raster(0, w, h, (i, a, b, c, A, B, C) => {
  for (let j = 2; j < stride; j++) at[j] = A * v[a + j] + B * v[b + j] + C * v[c + j];
  const weight = pigment(7, own, false);
  const symmetry = weight > 0.99 ? 0 : pigment(13, reverse, true);
  const fade = undertone();
  for (let j = 0; j < 3; j++) {
    const colour = sample(base, sw, at[2] - 0.5, at[3] - 0.5, j) * correction[j];
    const val = mix(mix(colour, reverse[j], symmetry), own[j], weight * 0.963) * fade;
    rgb[i * 3 + j] = clamp(Math.round(val), 1, 255);
  }
  covered[i] = 1;
});

// Pad UV seams for linear filtering and mip levels. Bleed into unused
// space, then fill the separate enamel and mouth-lining swatches.
for (let pass = 0; pass < 16; pass++) {
  const next = pass + 2;
  for (let i = w; i < w * h - w; i++)
    if (!covered[i]) {
      let from = -1;
      for (const j of [i - 1, i + 1, i - w, i + w])
        if (covered[j] && covered[j] < next) {
          from = j;
          break;
        }
      if (from === -1) continue;
      covered[i] = next;
      for (let j = 0; j < 3; j++) rgb[i * 3 + j] = rgb[from * 3 + j];
    }
}

function location([src, dst], x) {
  const i = src.findIndex(a => a > x) - 1;
  return Math.round(mix(dst[i], dst[i + 1], (x - src[i]) / (src[i + 1] - src[i])));
}

for (const [x, colour] of [
  [42, [121, 52, 48]],
  [726, [242, 231, 216]]
]) {
  const u = location(meta.u, x),
    y = location(meta.v, 1452);
  for (let j = y - 16; j <= y + 16; j++) for (let k = u - 16; k <= u + 16; k++) rgb.set(colour, 3 * (j * w + k));
}
const filename = path + 'face-' + id + '.ppm';
writeFileSync(filename, Buffer.concat([Buffer.from('P6\n' + w + ' ' + h + '\n255\n'), rgb]));
execFileSync('cwebp', [
  '-quiet',
  '-m',
  '5',
  '-q',
  '91',
  '-sharp_yuv',
  filename,
  '-o',
  join(output, 'face-' + id + '.webp')
]);
