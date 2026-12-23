/** An etched alpine panorama for the loading screen. One draw, no image fetch. */
export function frontispiece(loader: HTMLElement) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.className = 'panorama';
  const context = canvas.getContext('2d');
  if (!context) return;
  const c = context;
  const paint = () => {
    if (loader.hidden) return;
    const ratio = innerWidth / Math.max(1, innerHeight);
    const W = (canvas.width = Math.min(2320, Math.ceil(innerWidth * Math.min(devicePixelRatio, 1.5))));
    const H = (canvas.height = Math.min(1600, Math.ceil(W / ratio)));
    const width = Math.min(W, H * 2.4);
    let seed = 83957;
    const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
    const line = (x: number, y: number, u: number, v: number) => {
      c.moveTo(x, y);
      c.lineTo(u, v);
    };
    // The illuminated edge follows a fracture from one piece of rock to the next.
    function ridge(profile: number[], color: string, incised: string, detail: number, depth: number) {
      const peaks = new Float32Array(W + 1);
      const stroke = new Path2D();
      function fracture(x: number, y: number, u: number, v: number) {
        if (u - x <= 1) {
          peaks[x] = y;
          peaks[u] = v;
          return;
        }
        const mid = x + Math.floor((u - x) * 0.5);
        const d = (mid - x) / (u - x);
        const top = y + (v - y) * d + (random() - 0.47) * detail * Math.pow(u - x, 0.77);
        fracture(x, y, mid, top);
        fracture(mid, top, u, v);
      }
      for (let i = 2; i < profile.length; i += 2) {
        const pos = (j: number) => Math.round(W * profile[j]);
        const high = (j: number) => H * (profile[j] + (1 - Math.min(1, ratio)) * 0.39 * (1 - profile[j]));
        fracture(pos(i - 2), high(i - 1), pos(i), high(i + 1));
      }
      for (let x = 0; x <= W; x++) stroke.lineTo(x, peaks[x]);
      const body = new Path2D(stroke);
      body.lineTo(W, H);
      body.lineTo(0, H);
      body.closePath();
      c.fillStyle = color;
      c.fill(body);
      c.save();
      c.clip(body);
      c.strokeStyle = incised;
      c.lineWidth = 0.57;
      // Short uneven cuts break up the shaded planes below the ridgeline.
      for (let band = 0; band < 2; band++) {
        c.beginPath();
        for (let x = 2; x < W - 2; x += 2) {
          const y = peaks[x],
            side = x < W * 0.5 ? 1 : -1;
          const face = Math.min(1, Math.max(0.02, 0.23 + side * (peaks[x + 2] - peaks[x - 2]) * 0.18));
          const longer = width * (0.02 + 0.1 * random()) * face * depth;
          const end = longer * (band ? 0.35 : 1);
          const slope = side * (0.53 + 0.3 * Math.sin(x * 0.079) + 0.33 * Math.cos(x * 0.025));
          let a = x,
            b = y;
          for (let step = 1; step <= 6; step++) {
            const t = step / 6;
            const u = x + end * t * slope + random() * 1.85,
              v = y + end * t;
            if (random() > 0.18) line(a, b, u, v);
            a = u;
            b = v;
          }
        }
        c.stroke();
      }
      c.restore();
      c.strokeStyle = incised;
      c.lineWidth = 0.85;
      c.stroke(stroke);
      return peaks;
    }
    const mist = c.createRadialGradient(W * 0.51, H * 0.58, 0, W * 0.51, H * 0.58, Math.hypot(W * 0.47, H * 0.57));
    mist.addColorStop(0, '#89745420');
    mist.addColorStop(0.53, '#41445138');
    mist.addColorStop(1, '#100f1100');
    c.fillStyle = mist;
    c.fillRect(0, 0, W, H);
    c.fillStyle = '#f1dba9';
    for (let n = 0; n < W * 0.29; n++) {
      const s = random() ** 4 * 1.9 + 0.36;
      c.globalAlpha = random() * 0.43;
      c.fillRect(random() * W, random() * H * 0.67, s, s);
    }
    c.globalAlpha = 1;
    ridge(
      [0, 0.39, 0.16, 0.48, 0.24, 0.38, 0.36, 0.64, 0.49, 0.7, 0.62, 0.65, 0.72, 0.49, 0.83, 0.4, 1, 0.38],
      '#171b20',
      '#b79f781f',
      0.9,
      0.8
    );
    ridge(
      [
        0, 0.34, 0.11, 0.18, 0.23, 0.55, 0.28, 0.49, 0.4, 0.73, 0.53, 0.78, 0.68, 0.66, 0.76, 0.47, 0.82, 0.53, 0.94,
        0.21, 1, 0.3
      ],
      '#11161d',
      '#c1a77d45',
      1.15,
      1.4
    );
    ridge(
      [0, 0.27, 0.1, 0.48, 0.18, 0.59, 0.25, 0.56, 0.42, 0.84, 0.57, 0.88, 0.69, 0.74, 0.76, 0.68, 0.89, 0.45, 1, 0.27],
      '#0a0f15',
      '#8e9eae3a',
      1.25,
      2.1
    );
    const valley = ridge(
      [0, 0.59, 0.12, 0.67, 0.18, 0.8, 0.31, 0.81, 0.48, 0.96, 0.62, 0.94, 0.75, 0.79, 0.89, 0.7, 1, 0.47],
      '#080b0f',
      '#9c846029',
      0.78,
      1.2
    );
    // Thin conifer silhouettes, denser near the two cliff edges.
    c.strokeStyle = '#04080dcf';
    c.lineWidth = 1;
    c.beginPath();
    for (let i = 0; i < W * 0.42; i++) {
      const x = Math.floor(random() * W);
      const y = valley[x] + random() * H * 0.065;
      const h = Math.pow(random(), 2) * width * (Math.abs(x / W - 0.5) * 0.11 + 0.004);
      line(x, y, x, y - h);
      for (let n = 1; n < 10; n++) {
        const t = n * 0.09;
        line(x - h * t * 0.105, y - (1 - t * 1.2) * h, x, y - h * (1 - t));
        line(x + h * t * 0.105, y - (1 - t * 1.18) * h, x, y - h * (1 - t));
      }
    }
    c.stroke();
  };
  paint();
  loader.prepend(canvas);
  let timer = 0;
  const resize = () => {
    clearTimeout(timer);
    timer = window.setTimeout(paint, 120);
  };
  window.addEventListener('resize', resize);
  return () => {
    clearTimeout(timer);
    window.removeEventListener('resize', resize);
    canvas.remove();
    canvas.width = canvas.height = 1;
  };
}
