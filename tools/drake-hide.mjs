/** Tileable shield scales and pleated, veined membrane. No input artwork. */
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const TAU = Math.PI * 2;
const clamp = x => Math.min(1, Math.max(0, x));
const smooth = x => clamp(x) ** 2 * (3 - 2 * clamp(x));
const lerp = (a, b, t) => a + t * (b - a);
const mod = (n, s) => ((n % s) + s) % s;

const rnd = (x, y) => {
  let m = Math.imul(x + 11, 969109771) ^ Math.imul(y + 1111, 2105210519);
  m = Math.imul(m ^ (m >>> 16), 73244475);
  return ((m ^ (m >>> 16)) >>> 0) / 4294967296;
};

function noise(x, y, n, m = n) {
  x *= n;
  y *= m;
  const a = Math.floor(x),
    b = Math.floor(y),
    t = smooth(x - a),
    s = smooth(y - b);
  const g = (u, v) => rnd(mod(u, n), mod(v, m));
  return lerp(lerp(g(a, b), g(a + 1, b), t), lerp(g(a, b + 1), g(a + 1, b + 1), t), s);
}

function scute(x, y, n, m) {
  x *= n;
  y *= m;
  let h = 0,
    bright = 0;
  for (let i = Math.floor(y) - 1; i <= Math.floor(y) + 1; i++) {
    const v = mod(i, m);
    const phase = i * 0.5;
    for (let j = Math.round(x - phase) - 1; j <= Math.round(x - phase) + 1; j++) {
      const u = mod(j + Math.floor(i / 2), n);
      const r = rnd(u, v),
        s = rnd(u + 9, v + 17);
      const a = (x - j - phase + (r - 0.5) * 0.26) * (1.54 + r * 0.38);
      const b = (y - i + (s - 0.5) * 0.32) * (1.1 + 0.27 * s);
      const q =
        Math.abs(a) ** (1.36 + 0.62 * s) + Math.abs(b + 0.13 * a * a) ** 2.18 + Math.max(b, 0) * Math.abs(a) * 0.88;
      const edge = smooth((1 - q) * 4.61);
      const keel = Math.exp(-a * a * (30 + 42 * r)) * smooth((1 - q) * 2.81);
      const k = edge * (0.61 + 0.21 * r + 0.09 * b) + keel * (0.24 + 0.14 * s) - 0.34 * q + 0.13 * b;
      if (k < h) continue;
      h = k;
      bright = (0.74 + r * 0.25 + 0.076 * b - 0.16 * q + 0.063 * keel) * (0.45 + 0.55 * edge);
    }
  }
  return [h, bright];
}

function cell(x, y, n, m) {
  const a = Math.floor(x * n),
    b = Math.floor(y * m);
  let near = 4,
    far = 4;
  for (let i = a - 1; i <= a + 1; i++)
    for (let j = b - 1; j <= b + 1; j++) {
      const u = mod(i, n),
        v = mod(j, m);
      const d = Math.hypot(x * n - i - 0.1 - rnd(u, v) * 0.83, y * m - j - 0.06 - rnd(v + 1, u + 2) * 0.87);
      if (d < near) {
        far = near;
        near = d;
      } else if (d < far) far = d;
    }
  return far - near;
}

function render(name) {
  const hide = name === 'scales',
    N = hide ? 1024 : 768,
    height = new Float32Array(N * N);
  const pixels = Buffer.alloc(N * N * 3),
    normal = Buffer.alloc(N * N * 3);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const x = i / N,
        y = j / N,
        f = j * N + i;
      const micro = noise(x, y, 179) - 0.5,
        grain = noise(x, y, 436) - 0.5;
      const g = noise(x, y, 46),
        g2 = noise(x, y, 8),
        g3 = noise(x, y, 3),
        g4 = noise(x, y, 12, 68);
      if (hide) {
        // Several wavelengths of displacement break the repetition of
        // overlapping rows when the muzzle fills the screen.
        const xx = x + 0.019 * (g2 - 0.5) + 0.0035 * (g - 0.5) + 0.004 * noise(x + 0.25, y, 21);
        const yy = y + 0.004 * g4 + 0.021 * g3 + 0.0031 * g + 0.00093 * micro;
        const [h, l] = scute(xx, yy, 15, 20);
        const pores = cell(xx + 0.001 * micro, yy + 0.001 * g, 98, 107);
        const rift = Math.max(0, 0.16 - pores) * smooth(1.23 - h);
        const base = noise(xx, yy, 23, 174);
        height[f] = h + 0.064 * micro + 0.042 * grain + 0.048 * g + 0.051 * g4 - 0.56 * rift + 0.064 * base;
        const v =
          0.263 + 0.721 * l + 0.072 * grain + 0.055 * micro + 0.103 * (g2 - 0.5) + 0.067 * (g - 0.43) - 0.64 * rift;
        pixels[f * 3] = 255 * clamp(v * (0.958 + g3 * 0.081));
        pixels[f * 3 + 1] = 255 * clamp(v * (0.962 + g2 * 0.075));
        pixels[f * 3 + 2] = 255 * clamp(v * (1.025 - g3 * 0.074));
      } else {
        const u = x + 0.067 * g2 + 0.007 * g + 0.002 * micro,
          v = y + 0.067 * g3 + 0.014 * g2 + 0.001 * g;
        const great = cell(u, v, 10, 4),
          fine = cell(u + 0.014 * g, v, 31, 15);
        const branches = cell(u + 0.004 * g, v + 0.013 * g2, 51, 24);
        const vein = Math.exp(-great * 24) + Math.exp(-fine * 46) * 0.54 + Math.exp(-branches * 28) * 0.29;
        const wrinkle = Math.sin(TAU * (52 * u + g2 * 0.46 + 4 * v));
        const fibre = noise(u, v, 174, 8);
        const v0 =
          0.89 +
          0.081 * (g - 0.5) +
          0.162 * (g3 - 0.5) +
          0.185 * (g2 - 0.5) +
          micro * 0.114 +
          grain * 0.086 -
          0.324 * vein +
          0.078 * (fibre - 0.5);
        height[f] = 0.169 * vein + 0.019 * wrinkle + 0.097 * g + 0.052 * grain + 0.031 * micro + 0.081 * fibre;
        pixels[f * 3] = 255 * clamp(v0 * 1.012);
        pixels[f * 3 + 1] = 255 * clamp(v0 * (0.951 + 0.074 * g3));
        pixels[f * 3 + 2] = 255 * clamp(v0 * (0.89 + 0.142 * g2));
      }
    }
  const h = (x, y) => height[mod(y, N) * N + mod(x, N)];
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const u = h(i - 1, j) - h(i + 1, j),
        v = h(i, j + 1) - h(i, j - 1),
        w = hide ? 0.214 : 0.184;
      const m = 127.45 / Math.hypot(u, v, w),
        t = (j * N + i) * 3;
      normal[t] = 128 + u * m;
      normal[t + 1] = 128 + v * m;
      normal[t + 2] = 128 + w * m;
    }
  for (const [data, tag] of [
    [pixels, ''],
    [normal, '-n']
  ]) {
    const png = execFileSync(
      'ffmpeg',
      [
        '-loglevel',
        'error',
        '-f',
        'rawvideo',
        '-pix_fmt',
        'rgb24',
        '-s',
        N + 'x' + N,
        '-i',
        '-',
        '-frames:v',
        '1',
        '-f',
        'image2pipe',
        '-c:v',
        'png',
        '-'
      ],
      { input: data, maxBuffer: 5e6 }
    );
    execFileSync(
      'cwebp',
      ['-quiet', '-q', tag ? '83' : '85', '-m', '6', '-o', 'public/drake/' + name + tag + '.webp', '--', '-'],
      { input: png }
    );
  }
}

mkdirSync('public/drake', { recursive: true });
render('scales');
render('membrane');
