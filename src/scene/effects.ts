import * as T from 'three';

import { A, random, V } from './kit';
import { landing } from './field';
import type { Eyrie } from '../drake';
import type { Beast } from '../drake/anatomy';
import { breathPoint } from '../drake/crown';
import { clamp, ease, PI, TAU, type Point } from '../sim/course';
import type { Run } from '../sim/game';

// Camera-facing quads keep smoke, flying grit and flame edges soft without
// stretching a screen-space sprite as the player looks down the mountain.
const vertex = /*glsl*/ `
  attribute vec3 at;
  attribute vec4 state;
  attribute vec3 pigment;
  varying vec2 st;
  varying vec3 glass;
  varying float opacity;
  varying float id;
  varying float distanceToEye;
  void main(){
    st=uv;glass=pigment;opacity=state.z;id=state.w;
    vec4 p=modelViewMatrix*vec4(at,1.);
    distanceToEye=-p.z;
    p.xy+=position.xy*state.xy;
    gl_Position=projectionMatrix*p;
  }
`;
const common = /*glsl*/ `
  varying vec2 st;
  varying vec3 glass;
  varying float opacity;
  varying float id;
  varying float distanceToEye;
  uniform sampler2D flow;
  uniform float t;
`;
const finish = /*glsl*/ `
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
const dust =
  common +
  /*glsl*/ `
  void main(){
    vec2 uv=st-.5;
    vec2 n=st*.34+vec2(id+t*.024,-t*.045-id);
    vec3 a=texture2D(flow,n).rgb;
    vec3 b=texture2D(flow,n*2.43+.124*a.gb).rgb;
    float billow=smoothstep(.19,.74,a.r*.61+b.r*.54+b.g*.19);
    float edge=(1.-smoothstep(.093,.5,length(uv+.093*(b.gb-.5))));
    float body=opacity*billow*edge*smoothstep(.17,1.41,distanceToEye);
    gl_FragColor=vec4(glass*(.7+.62*a.r),body);
` +
  finish;
const heat =
  common +
  /*glsl*/ `
  void main(){
    vec2 uv=st;
    float lifetime=t*(1.32+.29*fract(id*81.72));
    vec2 sampleAt=vec2(id+uv.x*.47,uv.y*.63-lifetime*.95);
    vec3 a=texture2D(flow,sampleAt*.75).rgb;
    vec3 b=texture2D(flow,vec2(1.42,.72)*sampleAt+.165*a.gb+vec2(id,lifetime*.256)).rgb;
    float h=st.y;
    float x=st.x-.5-h*(.094+.046*sin(2.56*t+id*58.9))+(a.r-.5)*(.21+.36*h);
    float heart=(.75*a.r+.54*b.r+.17*b.g);
    float d=abs(x)*1.96+h*1.21+.19*abs(b.r-.5);
    float f=heart*.49+.48-d;
    float cut=smoothstep(.0,.126,h);
    vec3 col=mix(vec3(3.11,.25,.009),vec3(6.1,2.22,.166),smoothstep(.11,.382,f));
    col=mix(col,vec3(9.,6.46,2.68),smoothstep(.43,.76,f));
    float alpha=smoothstep(.0,.24,f)*cut*opacity;
    gl_FragColor=vec4(col,alpha);
` +
  finish;
const mote =
  common +
  /*glsl*/ `
  void main(){
     float a=1.-smoothstep(.04,.49,distance(st,vec2(.5)));
     gl_FragColor=vec4(glass,a*a*opacity*smoothstep(.29,1.55,distanceToEye));
` +
  finish;

class Sprays {
  mesh: T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>;
  centres: T.InstancedBufferAttribute;
  settings: T.InstancedBufferAttribute;
  colors: T.InstancedBufferAttribute;
  count = 0;

  constructor(group: T.Group, capacity: number, map: T.Texture, formula: string, order: number, additive = false) {
    const g = new T.InstancedBufferGeometry();
    const quad = new T.PlaneGeometry(1, 1);
    g.index = quad.index;
    g.attributes.position = quad.attributes.position;
    g.attributes.uv = quad.attributes.uv;
    const slot = (name: string, n: number) => {
      const a = new T.InstancedBufferAttribute(new Float32Array(n * capacity), n).setUsage(T.DynamicDrawUsage);
      g.setAttribute(name, a);
      return a;
    };
    this.centres = slot('at', 3);
    this.settings = slot('state', 4);
    this.colors = slot('pigment', 3);
    g.instanceCount = 0;
    const material = new T.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: formula,
      transparent: true,
      depthWrite: false,
      uniforms: { t: { value: 0 }, flow: { value: map } },
      blending: additive ? T.AdditiveBlending : T.NormalBlending
    });
    this.mesh = new T.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
    group.add(this.mesh);
  }

  put(x: number, y: number, z: number, w: number, h: number, a: number, seed: number, r: number, g: number, b: number) {
    if (a < 0.001 || this.count >= this.centres.count) return;
    this.centres.setXYZ(this.count, x, y, z);
    this.settings.setXYZW(this.count, w, h, a, seed);
    this.colors.setXYZ(this.count++, r, g, b);
  }

  draw(t: number) {
    this.mesh.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    this.mesh.material.uniforms.t.value = t;
    this.centres.needsUpdate = this.settings.needsUpdate = this.colors.needsUpdate = true;
    this.count = 0;
  }
}

const origin = V(),
  axisX = V(1, 0, 0),
  q = new T.Quaternion(),
  matrix = new T.Matrix4(),
  scale = V(),
  axis = V(0.55, 0.621, 0.49).normalize();
type Gravel = {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  age: number;
  spin: number;
  ground?: number;
};
type Puff = { x: number; y: number; z: number; age: number; phase: number; size: number };
const frac = (n: number) => n - Math.floor(n);

export class Effects {
  group = new T.Group();
  plume: Sprays;
  motes: Sprays;
  flame: Sprays;
  debris: T.InstancedMesh;
  grit: Gravel[] = [];
  puffs: Puff[] = [];
  sources: Point[];
  fire: T.PointLight;
  contact: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>;
  private hatchling: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>;
  private paws: T.InstancedMesh<T.PlaneGeometry, T.MeshBasicMaterial>;
  private vapour: { p: T.Vector3; v: T.Vector3; age: number; life: number; seed: number; spark: boolean }[] = [];
  private exhaustClock = 0;
  history = -1;
  lastStep = -1;
  random = random(4707);
  dustAt = Array.from({ length: 410 }, () => [this.random(), this.random(), this.random(), this.random()]);
  nextDebris = 1.48;

  constructor(scene: T.Scene, flow: T.Texture, sources: Point[], soft: T.Texture) {
    this.sources = sources;
    this.motes = new Sprays(this.group, 780, flow, mote, 22, true);
    this.plume = new Sprays(this.group, 260, flow, dust, 18);
    this.flame = new Sprays(this.group, 80, flow, heat, 19);
    this.debris = new T.InstancedMesh(
      new T.IcosahedronGeometry(1),
      new T.MeshStandardMaterial({ roughness: 0.9 }),
      128
    );
    this.debris.count = 0;
    this.debris.frustumCulled = false;
    this.debris.castShadow = true;
    const color = new T.Color();
    for (let j = 0; j < 128; j++)
      this.debris.setColorAt(j, color.setHex(j % 2 ? 0x958477 : 0xa29688).multiplyScalar(0.24 + 0.75 * this.random()));
    this.group.add(this.debris);
    this.fire = new T.PointLight(0xff8635, 0, 5.4, 1.86);
    this.group.add(this.fire);
    this.contact = new T.Mesh(
      new T.PlaneGeometry(1, 1),
      new T.MeshBasicMaterial({ color: 0x0c0805, map: soft, transparent: true, depthWrite: false })
    );
    this.contact.rotation.x = -A;
    this.contact.position.set(landing.x, landing.y + 0.016, landing.z);
    this.hatchling = this.contact.clone();
    this.hatchling.material = this.contact.material.clone();
    this.paws = new T.InstancedMesh(this.contact.geometry, this.contact.material.clone(), 8);
    this.paws.frustumCulled = false;
    this.paws.material.opacity = 0.978;
    this.group.add(this.contact, this.hatchling, this.paws);
    scene.add(this.group);
  }

  start() {
    this.vapour.length = this.puffs.length = this.grit.length = 0;
    this.exhaustClock = 0;
    this.history = this.lastStep = -1;
    this.nextDebris = 1.4;
  }

  private addGrit(x: number, y: number, z: number, n: number, force: number, ground?: number) {
    const rand = this.random;
    for (let j = 0; j < n && this.grit.length < 125; j++) {
      const a = TAU * rand(),
        speed = force * (0.17 + 0.98 * rand());
      this.grit.push({
        x,
        y,
        z,
        vx: Math.sin(a) * speed,
        vy: force * (0.27 + 0.66 * rand()),
        vz: Math.cos(a) * speed,
        size: (0.008 + 0.052 * Math.pow(rand(), 2)) * (ground === undefined ? 0.92 : 1.44),
        age: 0,
        spin: rand() * TAU,
        ground
      });
    }
  }

  kick(p: Point, strength: number, surface: string) {
    const rand = this.random;
    if (surface === 'iron' || surface === 'air') return;
    for (let j = 0; j < 4; j++)
      this.puffs.push({
        x: p.x + (rand() - 0.5) * 0.37,
        y: p.y + 0.113,
        z: p.z + (rand() - 0.5) * 0.31,
        age: -rand() * 0.085,
        phase: rand(),
        size: (0.365 + 0.33 * rand()) * strength
      });
    if (surface === 'stone' || surface === 'grass') this.addGrit(p.x, p.y + 0.087, p.z, 7, strength * 1.66);
  }

  private braziers(cam: T.Camera, t: number, q: number) {
    let dist = 100;
    for (const p of this.sources) {
      const { x, y, z } = p;
      const dd = cam.position.distanceToSquared(p);
      if (dd > 5900 || dd < 0.72) continue;
      const num = 0.49 * x + 0.912 * z;
      const amp = 0.87 + 0.11 * Math.sin(t * 11.74 + num) + 0.046 * Math.sin(t * 36 + num * 67);
      const sz = (y > 50 ? 1.13 : 0.873) * amp;
      this.flame.put(x, y + 0.421 * sz, z, sz * 1.09, sz, 1, num, 1, 1, 1);
      this.motes.put(x, y + 0.242 * sz, z, sz * 2.33, sz * 2.04, 0.386, num, 2.47, 0.619, 0.132);
      this.plume.put(x + 0.17, y + 0.987 * sz, z, sz * 1.13, sz * 1.72, 0.18, num, 0.32, 0.28, 0.27);
      if (dd < dist) {
        dist = dd;
        this.fire.position.set(x, y + 0.288, z);
        this.fire.intensity = amp * (q === 0 ? 0 : 11.9) * ease((100 - dd) / 46);
      }
      if (dd > 625 || q === 0) continue;
      for (let j = 0; j < 14; j++) {
        const seed = j * 421.352 + num;
        const dt = frac(t * (0.423 + 0.37 * frac(seed * 0.032)) + seed);
        const w = 0.015 + 0.021 * frac(seed * 12.25);
        this.motes.put(
          x + 0.135 * Math.sin(seed + t * 3.46) + dt * dt * 0.41,
          y + 0.27 + dt * 1.56,
          z + 0.148 * Math.cos(seed),
          w,
          w * (1.3 + 0.21 * Math.sin(seed)),
          (1 - dt) ** 1.3,
          seed,
          5,
          1.28,
          0.172
        );
      }
    }
    if (dist === 100) this.fire.intensity = 0;
  }

  // The same soft contact under the cadet also anchors the talons between
  // shadow-map texels. Sample the actual feet during the impact squash.
  private grounding(t: number, dragons: Eyrie) {
    this.paws.count = 0;
    this.hatchling.visible = false;
    this.paws.visible = t >= 5.8;
    if (!this.paws.visible) return;
    q.setFromAxisAngle(axisX, -A);
    const anchor = (d: Beast) => {
      d.group.updateMatrixWorld(true);
      for (const limb of d.limbs) {
        origin.set(0, 0, 0.343).applyMatrix4(d.bones[limb.paw].matrixWorld);
        if (origin.y > landing.y + 0.455 * d.spec.scale) continue;
        const w = d.spec.scale * d.spec.bulk ** 0.67;
        origin.y = landing.y + 0.037;
        scale.set(2.38 * w, 2.89 * w, 1);
        this.paws.setMatrixAt(this.paws.count++, matrix.compose(origin, q, scale));
      }
    };
    anchor(dragons.sentinel);
    if (dragons.companion && t > 6.42) {
      const baby = dragons.companion,
        a = ease((t - 6.42) / 0.71);
      this.hatchling.visible = true;
      this.hatchling.position.copy(baby.group.position);
      this.hatchling.position.y = landing.y + 0.033;
      this.hatchling.scale.set(4.12 - a, 5, 1);
      this.hatchling.material.opacity = 0.85 * a;
      anchor(baby);
      const { x, z } = baby.group.position;
      if (t >= 7.12 && t < 7.41 && this.history < 7.12)
        this.addGrit(x, landing.y + 0.05, z, 13, 2.41, landing.y + 0.044);
      for (let j = 0; j < 23; j++) {
        const [u, v, w, h] = this.dustAt[j + 165];
        const f = (t - 7.06 - 0.21 * v) / (0.96 + w);
        if (f <= 0 || f >= 1) continue;
        const r = 0.55 + f * (2.3 + 1.45 * h),
          a = TAU * u,
          size = 0.53 + 0.69 * f;
        this.plume.put(
          x + Math.sin(a) * r,
          landing.y + 0.1 + 0.47 * f,
          z + Math.cos(a) * r,
          size,
          size * 0.56,
          0.226 * Math.sin(PI * f),
          v * 33,
          0.77,
          0.62,
          0.38
        );
      }
    }
    this.paws.instanceMatrix.needsUpdate = true;
  }

  private shock(t: number) {
    this.contact.visible = t > 4.44;
    if (t < 4.44 || t > 11) {
      if (t > 11) this.contact.material.opacity = 0.83;
      return;
    }
    const { x, y, z } = landing;
    const a = ease((t - 4.44) / 1.61);
    this.contact.material.opacity = 0.83 * a;
    this.contact.scale.set(7.76 + 5.6 * (1 - a), 11.49, 1);
    // The downdraft comes first. Two tighter waves follow hind and fore claws.
    for (let i = 0; i < 152; i++) {
      const [u, v, w, h] = this.dustAt[i];
      const pre = i < 46;
      const dt = t - (pre ? 5.26 + 0.55 * v : 5.973 + 0.234 * v);
      const life = (pre ? 1.63 : 2.24) + 1.72 * w,
        f = dt / life;
      if (f <= 0 || f >= 1) continue;
      const angle = u * TAU;
      const radius = (pre ? 4.1 : 0.92) + (0.5 + v * 0.77) * 10.2 * (1 - Math.exp(-dt * (pre ? 1.65 : 1.2)));
      const size = (pre ? 2.49 : 1.93) * (0.69 + 0.6 * h + 1.92 * f);
      const alpha = (pre ? 0.164 : 0.421) * (1 - ease((f - 0.16) / 0.84)) * ease(f * 7.89);
      const high = 0.217 + (0.4 + 2.6 * h) * f ** 0.67;
      this.plume.put(
        x + Math.sin(angle) * radius + f * 2.66,
        y + high,
        z + Math.cos(angle) * radius,
        size * 1.41,
        size * 0.843,
        alpha,
        u * 94.3,
        0.538 + 0.23 * u,
        0.376 + 0.24 * u,
        0.249 + 0.19 * u
      );
    }
    if (t >= 5.981 && t < 6.29 && this.history < 5.981) {
      for (const i of [-1, 1])
        for (const k of [-1, 1]) this.addGrit(x + i * 1.86, y + 0.18, z + k * 2.48, 21, 6.95, y + 0.072);
    }
  }

  /** The jet starts in animated skull space and detaches into the wind. */
  private breath(dt: number, t: number, dragon: Beast, cam: T.Camera) {
    if (t < 7.36) return;
    const head = dragon.bones[dragon.head];
    const roar = ease((t - 7.41) / 0.32) * (1 - ease((t - 8.4) / 0.52));
    const steam = ease((t - 9.63) / 0.45) * Math.max(0, Math.sin((t - 9.75) * 1.947)) ** 1.3;
    this.exhaustClock += dt * (85 * roar + 29 * steam);
    if (this.exhaustClock >= 1) head.updateWorldMatrix(true, false);
    const rand = this.random;
    while (this.exhaustClock >= 1) {
      this.exhaustClock--;
      const side = rand() < 0.5 ? -1 : 1,
        spark = roar > 0.2 && rand() > 0.28;
      const p = V(...breathPoint(dragon.spec, side, spark));
      if (spark) p.x += (rand() - 0.5) * 0.43;
      p.applyMatrix4(head.matrixWorld);
      const v = V(
        side * (spark ? 0.068 : 0.372) + (rand() - 0.5) * 0.28,
        spark ? -0.112 + rand() * 0.18 : 0.278 + rand() * 0.24,
        1
      );
      v.transformDirection(head.matrixWorld).multiplyScalar((spark ? 4.9 : 2.16) * (0.51 + rand()));
      this.vapour.push({ p, v, age: 0, life: (spark ? 0.65 : 1.7) * (0.54 + 0.87 * rand()), seed: rand(), spark });
    }
    for (let j = this.vapour.length - 1; j >= 0; j--) {
      const a = this.vapour[j],
        p = a.p,
        v = a.v;
      a.age += dt;
      if (a.age >= a.life) {
        this.vapour.splice(j, 1);
        continue;
      }
      const f = a.age / a.life,
        alpha = Math.sin(Math.PI * (0.07 + 0.93 * f));
      v.multiplyScalar(Math.exp(-dt * (a.spark ? 1.67 : 2.51)));
      v.x += dt * (a.spark ? 0.52 : 0.994);
      v.y += dt * (a.spark ? -3.7 : 1.767);
      p.addScaledVector(v, dt);
      if (a.spark) {
        const sz = 0.014 + 0.026 * a.seed;
        this.motes.put(p.x, p.y, p.z, sz, sz * 1.24, alpha, a.seed, 5.7, 1.3, 0.04);
      } else {
        const sz = 0.168 + 0.387 * a.seed + 1.17 * f;
        // Let the mist disperse at the lens during an intimate close-up.
        const opacity = 0.009 + 0.034 * ease((p.distanceTo(cam.position) - 4.69) / 4.69);
        this.plume.put(p.x, p.y, p.z, sz, sz * 1.29, opacity * alpha, a.seed * 51.3, 0.613, 0.634, 0.663);
      }
    }
  }

  update(
    dt: number,
    t: number,
    cam: T.Camera,
    run: Run,
    menu: boolean,
    qLevel: number,
    cinema: number,
    dragons: Eyrie
  ) {
    const win = run.state === 'won' && !menu;
    this.braziers(cam, t, qLevel);
    this.shock(win ? cinema : -1);
    this.grounding(win ? cinema : -1, dragons);
    if (win) this.breath(dt, cinema, dragons.sentinel, cam);
    this.history = win ? cinema : -1;
    const p = cam.position;
    const count = [110, 220, 325, 410][qLevel];
    for (let i = 0; i < count; i++) {
      const [u, v, w, h] = this.dustAt[i],
        size = 0.006 + h ** 3 * 0.025;
      const x = frac(u + t * (0.018 + 0.042 * h) - p.x / 21) * 21 - 10.5;
      const z = frac(w + t * 0.01 - p.z / 21) * 21 - 10.5;
      const y = frac(v + t * 0.0043 - p.y / 15) * 15 - 7.5 + Math.sin(u * 281 + t * 0.957) * 0.37;
      const a = clamp((10.5 - Math.hypot(x, y, z)) / 3) * (0.16 + 0.28 * Math.sin(t * 2.65 + u * 396));
      this.motes.put(p.x + x, p.y + y, p.z + z, size, size, a, u, 1.98, 1.58, 0.94);
    }
    if (!menu && !win) {
      const step = Math.floor(run.stride / 0.916);
      if (this.lastStep !== step && run.floor && run.speed > 3.74 && run.floor.deck.material === 'stone') {
        const s = run.p;
        this.puffs.push({ x: s.x, y: s.y + 0.087, z: s.z, phase: this.random(), size: 0.37, age: 0 });
      }
      this.lastStep = step;
      this.nextDebris -= dt;
      if (this.nextDebris < 0) {
        this.nextDebris = 2.3 + this.random() * 3.2;
        this.addGrit(
          run.p.x + 1.91,
          run.p.y + 0.13,
          run.p.z + (run.row % 2 ? 1 : -1) * (1.9 + this.random() * 4.51),
          6,
          0.86
        );
      }
    }
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      p.age += dt;
      const f = p.age * 1.34;
      if (f >= 1) {
        this.puffs.splice(i, 1);
        continue;
      }
      if (f < 0) continue;
      const w = (1 + f * 1.24) * p.size;
      this.plume.put(
        p.x + f * 0.61,
        p.y + f * 0.36,
        p.z,
        w,
        w * 0.736,
        0.284 * (1 - f),
        p.phase * 47.76,
        0.54,
        0.442,
        0.282
      );
    }
    let n = 0;
    for (let i = this.grit.length - 1; i >= 0; i--) {
      const g = this.grit[i];
      g.age += dt;
      const duration = g.ground ? 1.94 : 2.02;
      if (g.age > duration) {
        this.grit.splice(i, 1);
        continue;
      }
      g.x += g.vx * dt;
      g.z += g.vz * dt;
      g.vy -= 17.45 * dt;
      g.y += g.vy * dt;
      if (g.ground && g.y < g.ground) {
        g.y = g.ground;
        g.vy *= -0.35;
        g.vx *= 0.694;
        g.vz *= 0.694;
      }
      const s = g.size * ease((duration - g.age) * 3.6);
      matrix.compose(
        origin.set(g.x, g.y, g.z),
        q.setFromAxisAngle(axis, g.spin + g.age * 14),
        scale.set(s * 1.44, s * 0.755, s)
      );
      this.debris.setMatrixAt(n++, matrix);
    }
    this.debris.count = n;
    this.debris.visible = n > 0;
    this.debris.instanceMatrix.needsUpdate = true;
    this.motes.draw(t);
    this.flame.draw(t);
    this.plume.draw(t);
  }
}
