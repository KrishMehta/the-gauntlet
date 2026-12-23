import { BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, ShaderMaterial, type Texture } from 'three';

import { atmosphere, finish } from './atmosphere';

// Distances are in metres. Each curtain has its own silhouette, density,
// wind speed, and level in the valley. Fog above the pass receives warm
// backlight. Mist below the training wall is in cool open shade.
type Bank = [bearing: number, radius: number, y: number, width: number, height: number, opacity: number, tilt?: number];
type Position = readonly [number, number, number];
const banks: Bank[] = [
  [2, 1020, 87, 1310, 114, 0.7, -0.025],
  [34, 890, 26, 1150, 129, 0.74, 0.068],
  [90, 1000, 103, 1240, 162, 0.78, 0.017],
  [145, 1020, 139, 1390, 111, 0.68, -0.045],
  [176, 905, 81, 1040, 138, 0.72, 0.047],
  [215, 920, 166, 1070, 170, 0.61, -0.041],
  [273, 970, 115, 1380, 192, 0.74, 0.085],
  [321, 904, 122, 1380, 147, 0.7, -0.05],
  [-8, 525, -57, 635, 93, 0.63, -0.009],
  [41, 434, -81, 567, 88, 0.8, 0.066],
  [79, 524, -38, 681, 141, 0.69, 0.028],
  [127, 565, -62, 732, 121, 0.69, -0.07],
  [171, 485, -75, 622, 143, 0.64, 0.07],
  [205, 515, -50, 634, 82, 0.61, 0.079],
  [261, 588, -35, 898, 136, 0.7, 0.043],
  [310, 499, -79, 741, 142, 0.69, -0.068],
  [8, 226, -195, 300, 66, 0.5, 0.039],
  [42, 342, -158, 407, 77, 0.53, 0.013],
  [89, 259, -200, 317, 52, 0.48, -0.024],
  [129, 251, -181, 361, 61, 0.5, 0.105],
  [164, 236, -181, 379, 51, 0.47, 0.032],
  [208, 252, -191, 363, 63, 0.43, -0.065],
  [280, 263, -172, 488, 78, 0.57, -0.011],
  [344, 170, -211, 242, 65, 0.52, -0.073],
  [34, 191, -152, 257, 46, 0.41, -0.043],
  [59, 274, -118, 334, 39, 0.35, 0.126],
  [107, 321, -203, 261, 49, 0.39, 0.043],
  [172, 292, -116, 379, 53, 0.37, -0.091],
  [19, 155, -252, 194, 34, 0.38, -0.061],
  [87, 121, -247, 266, 41, 0.43, 0.11],
  [149, 126, -246, 182, 38, 0.42, -0.042]
];

const lips = [
  [44, -116, -169, 0.18, 0.984, 7.7],
  [326, -86, -218, -0.77, 0.638, 10.2],
  [146, -119, 295, -0.06, -0.998, 8.9]
] as const;

function mist(chimneys: Position[]) {
  const p: number[] = [],
    cells: number[] = [],
    data: number[] = [];
  function quad(
    x: number,
    y: number,
    z: number,
    dx: number,
    dz: number,
    width: number,
    height: number,
    alpha: number,
    seed: number,
    tilt = 0
  ) {
    const offset = p.length / 3;
    for (const u of [-0.5, 0.5])
      for (const v of [-0.5, 0.5]) {
        p.push(x + dx * width * u, y + height * v + width * u * tilt, z + dz * width * u);
        data.push(u * 2, v * 2, alpha, seed);
      }
    cells.push(offset, offset + 2, offset + 1, offset + 1, offset + 2, offset + 3);
  }
  banks.forEach(([angle, r, y, w, h, a, tilt], i) => {
    const theta = (angle * Math.PI) / 180;
    const x = Math.sin(theta),
      z = -Math.cos(theta);
    quad(x * r, y, z * r, -z, x, w, h, a, i + 1, tilt);
  });
  for (const [x, y, z, dx, dz] of lips) {
    const r = Math.hypot(x, z);
    for (let i = 0; i < 4; i++) {
      quad(
        x + 19 * dx + i * 3,
        -267 + i * 10,
        z + 20 * dz,
        -z / r,
        x / r,
        44 + i * 13,
        32 + i * 11,
        0.64 - i * 0.104,
        i + 41,
        0.1
      );
    }
    quad(x + 14 * dx + 3, (y - 274) * 0.5, z + 14 * dz, -z / r, x / r, 26, 161, 0.46, 47, 0.04);
  }
  chimneys.forEach(([x, y, z], index) => {
    if (index % 5 !== 2) return;
    const r = Math.hypot(x, z);
    const height = 15 + (index % 7) * 1.65;
    quad(x, y + height * 0.5, z, -z / r, x / r, 14, height, 0.47, -index - 1);
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(p, 3));
  geometry.setAttribute('bank', new Float32BufferAttribute(data, 4));
  geometry.setIndex(cells);
  return geometry;
}

function cataracts() {
  const p: number[] = [],
    f: number[] = [],
    indices: number[] = [];
  for (const [phase, [x, y, z, dx, dz, width]] of lips.entries()) {
    // Time-parameterised free fall. A second broken strand curls in the
    // crosswind slightly ahead of the main sheet of water.
    for (let strand = 0; strand < 3; strand++) {
      for (let t = -5; t <= 35; t++) {
        const s = Math.max(0, t / 35);
        for (let c = 0; c <= 10; c++) {
          const u = c / 10 - 0.5;
          const across = u * width * (1 + s * (0.55 + strand * 0.66)) + strand * s * 1.47;
          const travel = (t < 0 ? -2 + t * 1.54 : -2 + 20 * s) + strand * 1.68 * s - u * u * 2.1;
          const xx = x + dx * travel + dz * across;
          const zz = z + dz * travel - dx * across;
          const yy = y + 1.94 - (y + 280) * s * s - Math.min(0, t) * 0.06;
          const i = p.length / 3;
          p.push(xx + s * s * 2.5, yy, zz);
          f.push(u, t < 0 ? t * 0.055 : s, strand, phase);
          if (t > -5 && c) indices.push(i - 12, i - 11, i - 1, i - 1, i - 11, i);
        }
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(p, 3));
  geometry.setAttribute('fall', new Float32BufferAttribute(f, 4));
  geometry.setIndex(indices);
  return geometry;
}

export function weather(weatherTime: { value: number }, flow: Texture, chimneys: Position[]) {
  const group = new Group();
  group.name = 'Mist and spray';
  const uniforms = { weatherTime, flow: { value: flow } };
  const veils = new Mesh(
    mist(chimneys),
    new ShaderMaterial({
      uniforms,
      side: DoubleSide,
      forceSinglePass: true,
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
      attribute vec4 bank;
      uniform float weatherTime;
      varying vec4 vBank;
      varying vec3 vWorld;
      void main() {
        vBank=bank;
        vWorld=position;
        if (bank.w<0.) {
          float t=.5+.5*bank.y;
          vWorld.x+=t*(8.4+2.7*sin(bank.w+weatherTime*.59));
          vWorld.z-=t*1.52;
        }
        gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
      }
    `,
      fragmentShader: /* glsl */ `
      ${atmosphere}
      uniform sampler2D flow;
      varying vec4 vBank;
      varying vec3 vWorld;
      void main() {
        vec2 p = vBank.xy;
        float r = dot(p,p);
        float seed = vBank.w;
        if (seed<0.) {
          float t=.5+.5*p.y;
          vec2 samplePos=p*vec2(.29,.47)+vec2(seed*.319,-weatherTime*.086);
          vec3 a=texture2D(flow,samplePos).rgb;
          vec3 b=texture2D(flow,samplePos*1.81-a.rg*.14).rgb;
          float w=abs(p.x+.38*(a.r-.5)*t+.19*(b.g-.5)*t);
          float plume=1.-smoothstep(.0,.091+t*.91,w);
          float opacity=plume*(1.-t)*vBank.z*smoothstep(.11,.76,a.r+.22*b.r);
          gl_FragColor=vec4(vec3(.262,.275,.302),opacity);
          ${finish}
          return;
        }
        if (r>1.) discard;
        float wet = step(40.,seed);
        vec2 shape = mix(vec2(.87,.247),vec2(.28,.34),wet);
        vec2 scale = p * shape;
        vec2 wind = vec2(-.00096-.00021*mod(seed,3.),.00017);
        wind += vec2(-.006,-.013)*wet;
        vec2 uv = scale + vec2(seed*.493,seed*.182);
        vec3 a = texture2D(flow,uv+wind*weatherTime).rgb;
        vec3 b = texture2D(flow,uv*1.91+wind*weatherTime*1.35+a.rb*.058).rgb;
        float cover=.68*a.r+.32*b.r+.065*(b.g-.5);
        float opacity = smoothstep(.22,.87,cover+.24-r*.64);
        opacity *= (1.-smoothstep(.37,1.,r)) * vBank.z * (.51+.45*wet);
        vec3 d = normalize(vWorld-cameraPosition);
        float backlight = pow(max(dot(d,sun),0.),7.);
        float silver = clamp(.69 + .43*cover + p.y*.27, .29, 1.23);
        vec3 shade = mix(vec3(.136,.208,.286),vec3(.307,.434,.594),
                     smoothstep(-180.,155.,vWorld.y));
        shade += vec3(.16,.19,.23)*wet;
        vec3 lit=shade+vec3(.646,.284,.084)*backlight;
        gl_FragColor=vec4(lit*silver,opacity);
        ${finish}
      }
    `
    })
  );
  veils.name = 'Wind through the passes';
  veils.renderOrder = -80;
  const falls = new Mesh(
    cataracts(),
    new ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      forceSinglePass: true,
      vertexShader: /* glsl */ `
      uniform float weatherTime;
      attribute vec4 fall;
      varying vec3 vWorld;
      varying vec4 vFall;
      void main() {
        vWorld = position;
        vFall = fall;
        float s = max(0.,fall.y);
        float t = weatherTime+fall.w*3.5;
        vWorld.x += s * (sin(1.26*t-11.*s+3.*fall.x)*1.04 + .58*sin(21.*s-t));
        vWorld.z += s * sin(t*.91-13.*s+4.*fall.x)*.83;
        gl_Position = projectionMatrix*viewMatrix*vec4(vWorld,1.);
      }
    `,
      fragmentShader: /* glsl */ `
      ${atmosphere}
      uniform sampler2D flow;
      varying vec3 vWorld;
      varying vec4 vFall;
      void main() {
        float s = max(0.,vFall.y);
        float u = vFall.x;
        float drift = vFall.z;
        float t = weatherTime+vFall.w*3.5;
        vec2 fall = vec2(u*.42, vFall.y*.26-t*.043);
        vec3 a = texture2D(flow,fall+drift*.68).rgb;
        vec3 b = texture2D(flow,vec2(u*1.03+a.r*.069, vFall.y*.57-t*.106)).rgb;
        vec3 d = texture2D(flow,vec2(u*3.8+a.g*.17,vFall.y*.93-t*.16)).rgb;
        float veil = .42*a.r+.41*b.r+.17*d.r+.27*(b.g-.5);
        float lip = 1.-smoothstep(.16,.5,abs(u)+.19*s*(a.r-.5));
        float body = smoothstep(.17,.76,veil+.31-s*.29+.33*(d.r-.5));
        float opacity = lip * body * (1.-.418*drift) * (1.-smoothstep(.91,1.,s));
        if (drift>.5) opacity*=smoothstep(.0,.33,s);
        vec3 c = vec3(.378,.465,.533) * (.36+.74*veil+.45*d.g);
        gl_FragColor = vec4(aerialPerspective(c,vWorld),opacity);
        ${finish}
      }
    `
    })
  );
  falls.name = 'Three cascades';
  falls.renderOrder = -90;
  group.add(veils, falls);
  return group;
}
