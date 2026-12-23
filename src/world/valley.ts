import {
  Box3,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
  Sphere,
  Uint16BufferAttribute,
  Uint8BufferAttribute,
  Vector3,
  type Texture
} from 'three';

import { artBuffer } from '../art';
import { asset, atmosphere, finish, sampler } from './atmosphere';
import { outcrops } from './outcrops';

const resolution = 320;
const span = resolution / 4;
const creek = -274;

function position(u: number) {
  const t = u * 2 - 1;
  return t * (440 + 930 * t * t);
}

function ordinate(x: number) {
  // Inverse of the non-uniform ground grid.
  const f = Math.sqrt(440 / 2790);
  return 0.5 + f * Math.sinh(Math.asinh((3 * x) / (880 * f)) / 3);
}

const packed = (url: string) => artBuffer(asset(url));

class Ground {
  readonly offsets: Float32Array;
  readonly currents: Int8Array;
  readonly axis = Float32Array.from({ length: resolution + 1 }, (_, i) => position(i / resolution));

  constructor(
    readonly samples: Int16Array,
    readonly incident: Uint8Array,
    public step: number
  ) {
    if (samples.length !== (resolution + 1) ** 2) throw new Error('Incomplete terrain');
    const offset = samples.length * 3;
    if (incident.length < offset || (incident.length - offset) % 6 !== 0)
      throw new Error('Incomplete mountain lighting');
    const source = new DataView(incident.buffer, incident.byteOffset, incident.byteLength);
    this.currents = new Int8Array(samples.length * 2);
    for (let i = offset; i < incident.length; i += 6) {
      const x = source.getUint16(i, true),
        z = source.getUint16(i + 2, true);
      if (x > resolution || z > resolution) throw new Error('Invalid river tangent');
      const k = z * (resolution + 1) + x;
      this.currents[k * 2] = source.getInt8(i + 4);
      this.currents[k * 2 + 1] = source.getInt8(i + 5);
    }
    this.offsets = new Float32Array(samples.length * 2);
    // Erosion exposes tilted beds and ledges. Horizontal displacements let
    // steep folds project past the slope underneath, including overhangs.
    for (let i = 0; i < samples.length; i++) {
      const x = position((i % (resolution + 1)) / resolution);
      const z = position(Math.floor(i / (resolution + 1)) / resolution);
      const y = samples[i] / 32;
      const steep = Math.max(0, 1 - incident[3 * i + 2] / 190);
      let amp = Math.min(1, Math.max(0, (y - creek - 12) / 28)) * steep;
      if (
        (Math.abs(x - 44) < 14 && Math.abs(z + 169) < 13) ||
        (Math.abs(x - 326) < 19 && Math.abs(z + 218) < 18) ||
        (Math.abs(x - 146) < 15 && Math.abs(z - 295) < 15)
      )
        amp *= 0.07;
      const bed = y * 0.176 + x * 0.028 - z * 0.039;
      this.offsets[2 * i] = amp * (3.6 * Math.sin(bed) + 2.7 * Math.sin(z * 0.13 + x * 0.21));
      this.offsets[2 * i + 1] = amp * (3.2 * Math.cos(bed) + 3.1 * Math.sin(z * 0.23 - x * 0.1));
    }
  }

  at(u: number, v: number, channel = -1) {
    // Use the same diagonal as the index buffer. Bilinear interpolation can
    // suspend a fir above the ground where the soil drops away sharply.
    const n = this.step;
    const x = Math.min(resolution - n, Math.floor((u * resolution) / n) * n);
    const z = Math.min(resolution - n, Math.floor((v * resolution) / n) * n);
    const i = Math.max(0, z * (resolution + 1) + x);
    const j = i + n * (resolution + 1);
    const a = (u * resolution - x) / n;
    const b = (v * resolution - z) / n;
    const sample = (k: number) =>
      channel < 0
        ? this.samples[k] / 32
        : channel < 2
          ? this.offsets[2 * k + channel]
          : this.incident[3 * k + channel - 2] / 255;
    if (a + b < 1) return sample(i) * (1 - a - b) + sample(i + n) * a + sample(j) * b;
    return sample(j + n) * (a + b - 1) + sample(i + n) * (1 - b) + sample(j) * (1 - a);
  }

  canRoot(u: number, v: number) {
    // Test the displaced triangle itself. A gentle patch in the original
    // height field may become the lip of a sheer cliff after erosion.
    const n = this.step;
    const x = Math.floor((u * resolution) / n) * n;
    const z = Math.floor((v * resolution) / n) * n;
    const i = z * (resolution + 1) + x;
    const j = i + (resolution + 1) * n;
    const lo = u * resolution + v * resolution < x + z + n;
    const corner = lo ? i : j + n;
    const sign = lo ? 1 : -1;
    const xEnd = lo ? i + n : j,
      zEnd = lo ? j : i + n;
    const h = this.samples,
      shift = this.offsets;
    const dx = sign * (this.axis[x + n] - this.axis[x]);
    const dz = sign * (this.axis[z + n] - this.axis[z]);
    const a = dx + shift[2 * xEnd] - shift[2 * corner];
    const b = (h[xEnd] - h[corner]) / 32;
    const c = shift[2 * xEnd + 1] - shift[2 * corner + 1];
    const d = shift[2 * zEnd] - shift[2 * corner];
    const e = (h[zEnd] - h[corner]) / 32;
    const f = dz + shift[2 * zEnd + 1] - shift[2 * corner + 1];
    const nx = e * c - f * b,
      ny = f * a - d * c,
      nz = d * b - e * a;
    if (ny <= 0 || ny * ny < 0.98 * (nx * nx + nz * nz)) return false;
    return this.at(u, v, 4) > 0.61;
  }

  normal(x: number, z: number, out: Vector3) {
    // Use matching tangents at both sides of a chunk boundary.
    const n = this.step;
    const stride = resolution + 1;
    const u = Math.max(0, x - n),
      v = Math.min(resolution, x + n);
    const s = Math.max(0, z - n),
      t = Math.min(resolution, z + n);
    const west = z * stride + u,
      east = z * stride + v;
    const north = s * stride + x,
      south = t * stride + x;
    const h = this.samples,
      shift = this.offsets;
    const a = this.axis[v] - this.axis[u] + shift[2 * east] - shift[2 * west];
    const b = (h[east] - h[west]) / 32;
    const c = shift[2 * east + 1] - shift[2 * west + 1];
    const d = shift[2 * south] - shift[2 * north];
    const e = (h[south] - h[north]) / 32;
    const f = this.axis[t] - this.axis[s] + shift[2 * south + 1] - shift[2 * north + 1];
    return out.set(e * c - f * b, f * a - d * c, d * b - e * a).normalize();
  }

  surface(x: number, z: number, anchor: Vector3, up: Vector3, light: Vector3) {
    const u = ordinate(x),
      v = ordinate(z);
    anchor.set(x + this.at(u, v, 0), this.at(u, v), z + this.at(u, v, 1));
    this.normal(Math.round(u * resolution), Math.round(v * resolution), up);
    light.set(this.at(u, v, 2), this.at(u, v, 3), this.at(u, v, 4));
  }

  tile(index: number) {
    const step = this.step;
    const startX = (index % 4) * span;
    const startZ = Math.floor(index / 4) * span;
    const stride = span / step + 1;
    const positions = new Float32Array(stride * stride * 3);
    const normals = new Float32Array(stride * stride * 3);
    const up = new Vector3();
    const uvs = new Float32Array(stride * stride * 2);
    const light = new Uint8Array(stride * stride * 3);
    const indices: number[] = [];
    let i = 0;
    for (let z = startZ; z <= startZ + span; z += step) {
      const v = z / resolution;
      for (let x = startX; x <= startX + span; x += step, i++) {
        const u = x / resolution;
        const k = z * (resolution + 1) + x;
        positions[3 * i] = position(u) + this.offsets[2 * k];
        positions[3 * i + 1] = this.samples[k] / 32;
        positions[3 * i + 2] = position(v) + this.offsets[2 * k + 1];
        this.normal(x, z, up).toArray(normals, 3 * i);
        light[3 * i] = this.incident[3 * k];
        light[3 * i + 1] = this.incident[3 * k + 1];
        light[3 * i + 2] = this.incident[3 * k + 2];
        uvs[2 * i] = u;
        uvs[2 * i + 1] = 1 - v;
        if (x !== startX && z !== startZ) {
          indices.push(i - stride - 1, i - 1, i - stride, i - stride, i - 1, i);
        }
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
    geometry.setAttribute('exposure', new Uint8BufferAttribute(light, 3, true));
    geometry.setIndex(new Uint16BufferAttribute(indices, 1));
    geometry.computeBoundingSphere();
    return geometry;
  }

  channel() {
    const xyz: number[] = [];
    const depth: number[] = [];
    const flow: number[] = [];
    const indices: number[] = [];
    const n = this.step;
    const emit = (x: number, z: number, h: number) => {
      xyz.push(position(x / resolution), creek, position(z / resolution));
      depth.push(creek - h, 0);
      const k = z * (resolution + 1) + x;
      flow.push(this.currents[k * 2] / 127, this.currents[k * 2 + 1] / 127, this.incident[k * 3] / 255);
    };
    for (let z = 0; z < resolution; z += n) {
      for (let x = 0; x < resolution; x += n) {
        if (Math.abs(position(x / resolution)) > 760 || Math.abs(position(z / resolution)) > 870) continue;
        const i = z * (resolution + 1) + x,
          j = i + n * (resolution + 1);
        const h = this.samples;
        if (Math.min(h[i], h[i + n], h[j], h[j + n]) >= creek * 32) continue;
        const offset = xyz.length / 3;
        emit(x, z, h[i] / 32);
        emit(x + n, z, h[i + n] / 32);
        emit(x, z + n, h[j] / 32);
        emit(x + n, z + n, h[j + n] / 32);
        indices.push(offset, offset + 2, offset + 1, offset + 1, offset + 2, offset + 3);
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(xyz, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute(depth, 2));
    geometry.setAttribute('current', new Float32BufferAttribute(flow, 3));
    geometry.setIndex(indices);
    return geometry;
  }
}

function conifers(pack: Uint16Array, ground: Ground, q: number) {
  const batches = Array.from({ length: 16 }, () => ({
    origins: [] as number[],
    meta: [] as number[],
    bounds: new Box3()
  }));
  const point = new Vector3();
  for (let i = 0; i < pack.length; i += 4) {
    const u = pack[i] / 65535,
      v = pack[i + 1] / 65535;
    const x = position(u),
      z = position(v);
    const height = pack[i + 2] / 32;
    const y = ground.at(u, v);
    if (y < creek + 1 || !ground.canRoot(u, v)) continue;
    if (q === 0 && (height < 9 || x * x + z * z > 540 ** 2)) continue;
    if (q === 1 && x * x + z * z > 780 ** 2) continue;
    const cell = Math.floor(u * 4) + Math.floor(v * 4) * 4;
    const { origins, meta, bounds } = batches[cell];
    point.set(x + ground.at(u, v, 0), y - 0.79, z + ground.at(u, v, 1));
    bounds.expandByPoint(point);
    origins.push(point.x, point.y, point.z);
    meta.push(height, pack[i + 3] & 255, (pack[i + 3] >> 8) / 255);
  }
  return batches.map(({ origins, meta, bounds }, i) => {
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute(
      'position',
      new Float32BufferAttribute(
        [-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0, -0.5, 0, 1, 0.5, 0, 1, -0.5, 1, 1, 0.5, 1, 1],
        3
      )
    );
    const near = [5, 6, 9, 10].includes(i);
    geometry.setIndex(near ? [0, 1, 2, 2, 1, 3, 4, 5, 6, 6, 5, 7] : [0, 1, 2, 2, 1, 3]);
    geometry.setAttribute('root', new InstancedBufferAttribute(new Float32Array(origins), 3));
    geometry.setAttribute('tree', new InstancedBufferAttribute(new Float32Array(meta), 3));
    geometry.instanceCount = origins.length / 3;
    geometry.boundingBox = bounds.expandByScalar(25);
    geometry.boundingSphere = bounds.getBoundingSphere(new Sphere());
    return geometry;
  });
}

export async function valley(
  weatherTime: { value: number },
  weather: Promise<Texture>,
  stone: Promise<Texture>,
  quality: number
) {
  const group = new Group();
  const imageName = (q: number) => asset(q > 1 ? 'strata.webp' : 'slopes.webp');
  const [heights, groves, strata, firs, cliff, lighting, flow] = await Promise.all([
    packed('valley.bin'),
    packed('groves.bin'),
    sampler.loadAsync(imageName(quality)),
    sampler.loadAsync(asset('firs.webp')),
    stone,
    packed('insolation.bin'),
    weather
  ]);
  cliff.anisotropy = 4;
  const step = (q: number) => (q > 1 ? 1 : 2);
  const ground = new Ground(new Int16Array(heights), new Uint8Array(lighting), step(quality));
  const forest = new Uint16Array(groves);
  strata.anisotropy = 4;
  const texture = { value: strata };
  const uniforms = { weatherTime, flow: { value: flow } };
  const land = new ShaderMaterial({
    uniforms: { ...uniforms, strata: texture, cliff: { value: cliff } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      attribute vec3 exposure;
      varying vec3 vWorld, vNormal, vClimate;
      void main() {
        vUv = uv;
        vNormal = normal;
        vClimate = exposure;
        vWorld = position;
        gl_Position = projectionMatrix * viewMatrix * vec4(position,1.);
      }
    `,
    fragmentShader: /* glsl */ `
      ${atmosphere}
      varying vec2 vUv;
      varying vec3 vWorld, vNormal, vClimate;
      uniform sampler2D strata;
      uniform sampler2D cliff;
      uniform sampler2D flow;
      void main() {
        vec3 flatNormal = normalize(cross(dFdx(vWorld),dFdy(vWorld)));
        vec3 face = normalize(mix(vNormal,flatNormal,vUv==vec2(0.) ? .25 : .08));
        float steep = 1. - smoothstep(.38,.85,min(face.y,vClimate.z));
        vec3 terrain = texture2D(strata,vUv,steep * 2.4).rgb;
        vec2 scale = vec2(vWorld.x + .59 * vWorld.z, vWorld.y - .38 * vWorld.z);
        vec3 variation = texture2D(flow, scale * vec2(.0056,.009)).rgb;
        vec3 detail = texture2D(flow, scale * .024).rgb;
        float mineral = .66 + .27 * variation.b + .32 * detail.g + .09 * variation.r;
        vec3 color = terrain * terrain * .95 * mineral;
        // Reproject photogrammetric rock onto the cliff's vertical planes,
        // avoiding the texture stretch of a top-down terrain map.
        vec3 fold=texture2D(flow,vWorld.xz*.00153+vec2(.33,-.13)+vWorld.y*.00091).rgb;
        vec3 warp = .0094 * vWorld + .113 * (variation-.5) + .018 * (detail-.5) + .21*(fold-.5);
        warp.y += .143*warp.x - .19*warp.z;
        vec3 stoneA = texture2D(cliff,mat2(.978,.208,-.208,.978)*warp.xy).rgb;
        vec3 stoneB = texture2D(cliff,mat2(.92,-.39,.39,.92)*warp.zy + vec2(.172,.47)).rgb;
        vec3 stoneC = texture2D(cliff,warp.xz - .39).rgb;
        vec3 weight = pow(abs(face),vec3(3.));
        weight /= dot(weight,vec3(1.));
        vec3 stone = weight.z * stoneA + weight.x * stoneB + weight.y * stoneC;
        vec2 fleck = mat2(.50,.864,-.864,.50) * scale;
        vec3 small = texture2D(cliff,fleck*vec2(.027,.021)+variation.rg*.037).rgb;
        float base = clamp(1. + 3.33*(stone.r-.5) + 2.37*(small.r-.5),.10,1.98);
        float ledge = 1. + .73*(stone.b-.5) + .83*(stone.g-.5);
        vec3 normalMap = normalize(face + vec3((stone.g-.5)*1.37,(stone.b-.5)*1.3,(small.b-.5)*1.37));
        float shadow = .027 + .973 * vClimate.x;
        float direct = max(0.,dot(normalMap,sun)) * shadow;
        vec3 rockLight = vec3(.197,.274,.381) * vClimate.y * (.69 + .33 * normalMap.y);
        rockLight += vec3(1.11,.672,.368) * direct;
        float seams = smoothstep(.21,.82,variation.r+.21*(detail.g-.5)-.15*(stone.r-.5));
        vec3 vein = mix(vec3(.099,.103,.106),vec3(.212,.192,.164),seams);
        float moss=smoothstep(.51,.75,face.y*.58+.62*fold.r+.41*(variation.r-.5));
        vec3 crag = mix(vein,vec3(.069,.091,.048),moss*.86) * base * ledge * rockLight;
        color = mix(color,crag,steep);
        gl_FragColor = vec4(aerialPerspective(color,vWorld), 1.);
        ${finish}
      }
    `
  });
  const tiles = Array.from({ length: 16 }, (_, i) => {
    const tile = new Mesh(ground.tile(i), land);
    tile.renderOrder = 130;
    tile.name = 'Wooded highlands ' + i;
    return tile;
  });
  const ridges = outcrops(ground, quality).map((geometry, i) => {
    const mesh = new Mesh(geometry, land);
    mesh.name = 'Fractured rock ' + i;
    mesh.renderOrder = 129;
    return mesh;
  });
  const river = new Mesh(
    ground.channel(),
    new ShaderMaterial({
      uniforms,
      vertexShader: /* glsl */ `
      attribute vec3 current;
      varying vec3 vWorld, vCurrent;
      varying float vDepth;
      void main() {
        vWorld=position;
        vCurrent=current;
        vDepth=uv.x;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }
    `,
      fragmentShader: /* glsl */ `
      ${atmosphere}
      varying vec3 vWorld, vCurrent;
      varying float vDepth;
      uniform sampler2D flow;
      void main() {
        vec3 v = normalize(cameraPosition-vWorld);
        vec2 p = vWorld.xz * .017;
        vec2 velocity = vCurrent.xy;
        // Two overlapping advection intervals keep the ripples aligned
        // through every bend without accumulating distortion over time.
        vec2 phase=fract(vec2(.0,.5)+weatherTime*.169);
        vec2 a=p-velocity*phase.x*.23;
        vec2 b=p-velocity*phase.y*.23;
        float blend=abs(phase.x*2.-1.);
        vec3 eddy = mix(texture2D(flow,a).rgb,texture2D(flow,b).rgb,blend);
        vec3 ripple = mix(texture2D(flow,a*3.24-.07*eddy.rg).rgb,
                          texture2D(flow,b*3.24-.07*eddy.rg).rgb,blend);
        vec3 normal = normalize(vec3((eddy.r + ripple.g - 1.) * .34, 1., (ripple.r + eddy.b - 1.) * .23));
        vec3 ray = reflect(-v, normal);
        float specular = pow(max(dot(ray,sun),0.),80.);
        float deep = smoothstep(.32,7.4,vDepth);
        float exposure = .63+.37*vCurrent.z;
        vec3 bed = mix(vec3(.028,.119,.11),vec3(.014,.064,.077),deep);
        bed *= (.29 + .86*eddy.r + .47*ripple.g);
        float fresnel = .15+.66*pow(max(0.,1.-abs(dot(normal, v))),3.);
        float surf = (1.-smoothstep(.0,1.8,vDepth)) * smoothstep(.54,.89,ripple.r+.31*eddy.g);
        float swell = smoothstep(.79,.99,.7*eddy.r+.28*ripple.g+.24*ripple.r);
        vec3 color = mix(bed*exposure, airLight(ray) * (.67 + .72 * ripple.b), fresnel);
        color += beam * (1.8*specular)*exposure;
        color += vec3(.094,.157,.173)*(surf+.31*swell);
        gl_FragColor = vec4(aerialPerspective(color, vWorld),1.);
        ${finish}
      }
    `
    })
  );
  river.name = 'Glacial river and tributaries';
  river.renderOrder = 135;
  const foliage = new ShaderMaterial({
    uniforms: { weatherTime, firs: { value: firs } },
    vertexShader: /* glsl */ `
      attribute vec3 root;
      attribute vec3 tree;
      varying vec2 vUv;
      varying vec3 vLight;
      varying vec3 vWorld;
      uniform float weatherTime;
      void main() {
        vec3 view = normalize(cameraPosition-root);
        vec3 lateral = normalize(vec3(view.z,.0,-view.x));
        float crown = position.z;
        float width = tree.x * .457;
        vec3 local = lateral * (position.x * width);
        local.y = position.y * tree.x * .966;
        float v = (192. + position.y * 320.) / 512.;
        if (crown>.5) {
          local += vec3(-lateral.z,0.,lateral.x) * ((.5-position.y)*width);
          local.y = tree.x * .57;
          if (view.y < .29) local=vec3(0.);
          v = (32. + position.y*128.) / 512.;
        }
        float lean = sin(.96*weatherTime+root.x*.26+root.z*.13) * .055;
        vWorld = root + local + vec3(lean*position.y,0.,0.);
        vUv = vec2((tree.y+position.x+.5)/8.,v);
        float rim = .5 + .5 * dot(lateral,vec3(.76,.233,-.54)) * position.x * 2.;
        vLight = vec3(tree.y,tree.z * (rim+.37),mix(position.y,.79,crown));
        gl_Position = projectionMatrix*viewMatrix*vec4(vWorld,1.);
      }
    `,
    fragmentShader: /* glsl */ `
      ${atmosphere}
      varying vec2 vUv;
      varying vec3 vLight;
      varying vec3 vWorld;
      uniform sampler2D firs;
      void main() {
        vec4 needles = texture2D(firs,vUv);
        if (needles.a < .37) discard;
        vec3 base = mix(vec3(.033,.071,.056),vec3(.111,.128,.061),vLight.x/7.);
        if (vLight.x>6.5) base = vec3(.192,.113,.038);
        float tint = .27 + .94*vLight.z;
        vec3 energy = vec3(.31,.43,.56) + vec3(1.3,.73,.25) * vLight.y * tint;
        vec3 color = base * energy * tint * needles.r * 1.72;
        gl_FragColor = vec4(aerialPerspective(color,vWorld),1.);
        ${finish}
      }
    `
  });
  const pines = conifers(forest, ground, quality).map((geometry, i) => {
    const mesh = new Mesh(geometry, foliage);
    mesh.name = 'Fir, spruce and larch ' + i;
    mesh.renderOrder = 140;
    return mesh;
  });
  group.name = 'The lower valley';
  group.add(...tiles, ...ridges, river, ...pines);
  let q = quality;
  let disposed = false;
  return {
    group,
    elevation: (x: number, z: number) => ground.at(ordinate(x), ordinate(z)),
    setQuality(next: number) {
      if (next === q || (q > 1 && next > 1)) return;
      const replace = step(q) !== step(next);
      const rebuildRidges = replace || q === 0 || next === 0;
      q = next;
      if (replace) {
        ground.step = step(q);
        river.geometry.dispose();
        river.geometry = ground.channel();
        tiles.forEach((tile, i) => {
          tile.geometry.dispose();
          tile.geometry = ground.tile(i);
        });
        sampler.load(imageName(q), map => {
          if (disposed || step(q) !== step(next)) return map.dispose();
          texture.value.dispose();
          map.anisotropy = 4;
          texture.value = map;
        });
      }
      if (rebuildRidges)
        outcrops(ground, q).forEach((geometry, i) => {
          ridges[i].geometry.dispose();
          ridges[i].geometry = geometry;
        });
      conifers(forest, ground, q).forEach((geometry, i) => {
        pines[i].geometry.dispose();
        pines[i].geometry = geometry;
      });
    },
    dispose() {
      disposed = true;
      texture.value.dispose();
      firs.dispose();
    }
  };
}
