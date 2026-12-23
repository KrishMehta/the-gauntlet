import * as T from 'three';

import { loadKit, V } from './kit';
import { createWorld } from '../world';
import { CourseArt } from './works';
import { createCliff } from './cliff';
import { type Point } from '../sim/course';

export const lightVector = V(0.76, 0.233, -0.54).normalize();

/** Small HDR lighting probe. The visible sky is supplied by the mountain scene. */
function skyProbe() {
  const w = 192,
    h = 96,
    buf = new Uint16Array(w * h * 4);
  const dir = V(),
    sunColor = new T.Color(0xffe8bd);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = (x / w) * Math.PI * 2 - Math.PI,
        v = (y / h - 0.5) * Math.PI;
      dir.set(Math.cos(u) * Math.cos(v), Math.sin(v), Math.sin(u) * Math.cos(v));
      const light = Math.max(0, dir.dot(lightVector));
      const col = new T.Color(0xadd2ff).lerp(
        new T.Color(0xffe1b3),
        Math.pow(1 - Math.abs(dir.y), 4) * (0.48 + light * 0.35)
      );
      col.multiplyScalar(dir.y < 0 ? 0.075 : 1.15);
      const sun = light ** 1200 * 45 + light ** 25 * 2.35;
      const off = (y * w + x) * 4;
      for (const [c, value] of [
        col.r + sun * sunColor.r,
        col.g + sun * sunColor.g,
        col.b + sun * sunColor.b,
        1
      ].entries())
        buf[off + c] = T.DataUtils.toHalfFloat(value);
    }
  const t = new T.DataTexture(buf, w, h, T.RGBAFormat, T.HalfFloatType);
  t.mapping = T.EquirectangularReflectionMapping;
  t.magFilter = t.minFilter = T.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** On GPUs without float render targets, the normal renderer cannot
 * prefilter an HDR map. Bake diffuse sky and progressively wider sun
 * reflections straight into a small 8-bit cubemap instead. */
function compactSky() {
  const dir = V(),
    sky = new T.Color(0xadd2ff),
    warm = new T.Color(0xffe1b3);
  const tone = new T.Color(),
    sun = new T.Color(0xffe8bd);
  const levels: T.CubeTexture[] = [];
  for (let size = 64, lod = 0; size >= 1; size >>= 1, lod++) {
    const rough = 1 - Math.sqrt(1 - Math.min(1, lod / 5));
    const blur = 0.075 + 0.91 * rough ** 1.6;
    const faces: T.DataTexture[] = [];
    for (let face = 0; face < 6; face++) {
      const data = new Uint8Array(size * size * 4);
      for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
          const u = (2 * (x + 0.5)) / size - 1,
            v = (2 * (y + 0.5)) / size - 1;
          if (face === 0) dir.set(-1, -v, -u);
          if (face === 1) dir.set(1, -v, u);
          if (face === 2) dir.set(-u, 1, v);
          if (face === 3) dir.set(-u, -1, -v);
          if (face === 4) dir.set(-u, -v, 1);
          if (face === 5) dir.set(u, -v, -1);
          dir.normalize();
          const toward = Math.max(0, dir.dot(lightVector));
          const light = 0.075 + 1.075 * T.MathUtils.smoothstep(dir.y, -blur, blur);
          tone.copy(sky).lerp(warm, (1 - Math.abs(dir.y)) ** 4 * (0.48 + 0.46 * toward));
          tone.multiplyScalar(light);
          const halo = (toward ** (28 / (1 + 12 * rough ** 2)) * 2.4) / (1 + 11 * rough ** 2);
          const i = 4 * (size * y + x);
          data[i] = Math.min(255, (tone.r + sun.r * halo) * 112);
          data[i + 1] = Math.min(255, (tone.g + sun.g * halo) * 112);
          data[i + 2] = Math.min(255, (tone.b + sun.b * halo) * 112);
          data[i + 3] = 255;
        }
      faces.push(new T.DataTexture(data, size, size));
    }
    levels.push(new T.CubeTexture(faces));
  }
  const cube = levels[0];
  cube.name = 'Baked sky';
  cube.mipmaps = levels.slice(1);
  cube.generateMipmaps = false;
  cube.isPMREMTexture = true;
  cube.minFilter = T.LinearMipmapLinearFilter;
  cube.needsUpdate = true;
  return cube;
}

export function rendererFor(canvas: HTMLCanvasElement, q: number, preserve = false) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: q >= 1,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: preserve,
    alpha: false,
    stencil: false
  });
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.03;
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.enabled = true;
  return renderer;
}

// The opening in the cloud shifts from side to side in the supplied
// portraits. Per sitter, set the direction and strength of direct sunlight,
// the light from the opposite sky, and the diffuse light in the valley.
// These are actual scene lights, fixed in place as the rider turns.
const portraitLight = [
  // Sun x,y,z, power,    sky x, y, power, bounce
  [0.46, 0.21, -0.91, 5.65, -0.29, 0.38, 0.85, 1.67], // Violet
  [-0.63, 0.31, -0.83, 6.19, 0.33, 0.47, 0.74, 1.56], // Rhiannon
  [-0.74, 0.14, -0.67, 6.21, 0.31, 0.45, 0.7, 1.48], // Ridoc
  [0.57, 0.2, -0.88, 5.25, -0.34, 0.58, 0.68, 1.49], // Sawyer
  [0.49, 0.27, -0.9, 4.89, -0.25, 0.52, 0.62, 1.58], // Jack
  [0.48, 0.31, -0.91, 5.96, -0.41, 0.46, 0.84, 1.6], // Dain
  [-0.7, 0.09, -0.73, 6.75, 0.18, 0.34, 0.742, 1.68], // Imogen
  [-0.52, 0.43, -0.87, 5.44, 0.24, 0.45, 0.719, 1.56], // Bodhi
  [-0.638, 0.16, -0.764, 6.21, 0.207, 0.54, 0.778, 1.38], // Xaden
  [-0.76, 0.19, -0.68, 6.52, 0.23, 0.48, 0.674, 1.55], // Garrick
  [-0.78, 0.09, -0.66, 6.47, 0.32, 0.51, 0.75, 1.48] // Liam
] as const;

export async function createStage(renderer: T.WebGLRenderer, q: number, progress: (n: number) => void = () => {}) {
  const scene = new T.Scene();
  scene.background = new T.Color(0xacc0c6);
  scene.fog = new T.FogExp2(0xb0c2ca, 0.0013);
  const hemi = new T.HemisphereLight(0xc1d9ff, 0x90786b, 1.5);
  const sun = new T.DirectionalLight(0xffdfae, 3.26);
  const rim = new T.DirectionalLight(0xc4daf9, 0.68);
  rim.position.set(-0.7, 0.5, 1);
  scene.add(sun, sun.target, hemi, rim);
  const hdr = renderer.extensions.has('EXT_color_buffer_float');
  scene.environment = hdr ? skyProbe() : compactSky();
  scene.environmentIntensity = hdr ? 0.52 : (0.52 * 255) / 112;
  sun.castShadow = true;
  sun.shadow.camera.near = 0.5;
  sun.shadow.camera.far = 115;
  sun.shadow.bias = -0.00021;
  sun.shadow.normalBias = 0.016;
  sun.shadow.radius = 1.6;
  const [kit, world] = await Promise.all([
    loadKit(Math.min(8, renderer.capabilities.getMaxAnisotropy()), n => progress(n * 0.64), q),
    createWorld(scene, q)
  ]);
  progress(0.72);
  const escarpment = createCliff(kit, scene);
  const course = new CourseArt(kit, scene);
  progress(0.87);
  const focus = V(),
    previous = V(10000, 10000, 10000),
    key = lightVector.clone();
  let sitting = -1;
  // Spend the whole shadow map on the rider during inspection. Resolve
  // the plaits and the small shadows they cast across the face.
  const fitShadows = () => {
    const close = sitting >= 0,
      sh = sun.shadow;
    const r = close ? 1.35 : [11, 13, 15, 17][q];
    Object.assign(sh.camera, { left: -r, right: r, top: r, bottom: -r, near: close ? 53 : 0.5, far: close ? 59 : 115 });
    sh.camera.updateProjectionMatrix();
    sh.normalBias = close ? 0.0015 : 0.016;
    sh.bias = close ? -0.00012 : -0.00021;
    sh.radius = close ? (q < 2 ? 2.4 : 4.6) : 1.6;
  };
  const setQuality = (level: number) => {
    q = level;
    kit.textures.setQuality(q);
    world.setQuality(q);
    escarpment.setQuality(q);
    const size = [768, 1280, 2048, 3072][q];
    const sh = sun.shadow;
    if (sh.mapSize.x !== size) {
      sh.map?.dispose();
      sh.map = null;
      sh.mapSize.set(size, size);
    }
    fitShadows();
  };
  setQuality(q);
  const update = (dt: number, t: number, camera: T.PerspectiveCamera, p: Point, wind: number) => {
    camera.getWorldDirection(focus).multiplyScalar(sitting >= 0 ? 0 : 3.8);
    focus.x += p.x;
    focus.y += p.y + (sitting >= 0 ? 1.02 : 1.2);
    focus.z += p.z;
    if (previous.distanceToSquared(focus) > 0.65) {
      previous.copy(focus);
      sun.target.position.copy(focus);
      sun.position.copy(focus).addScaledVector(key, 56);
      sun.target.updateMatrixWorld();
    }
    course.update(t, wind, camera, sun);
    world.update(dt, t, camera);
  };
  // The backlight breaks from opposite sides of the ridge in the source
  // portraits. Keep the light fixed in world space as the model is turned.
  const portrait = (index: number, summit = false) => {
    const lighting = summit ? -2 : index;
    if (sitting === lighting) return;
    sitting = lighting;
    const lights = portraitLight[index];
    if (lights) {
      const [sx, sy, sz, s, fx, fy, f, ambient] = lights;
      key.set(sx, sy, sz).normalize().applyAxisAngle(T.Object3D.DEFAULT_UP, -0.39);
      rim.position.set(fx, fy, 1).applyAxisAngle(T.Object3D.DEFAULT_UP, -0.39);
      sun.intensity = s;
      sun.color.setHex(0xffcf91);
      rim.intensity = f;
      rim.color.setHex(0xfff6ed);
      hemi.intensity = ambient;
    } else {
      key.copy(lightVector);
      rim.position.set(-0.7, 0.5, 1);
      sun.intensity = summit ? 4.76 : 3.26;
      sun.color.setHex(0xffdfae);
      rim.color.setHex(0xc4daf9);
      rim.intensity = 0.68;
      hemi.intensity = 1.5;
    }
    if (summit) {
      // Cool skylight on the shadowed flank. A warmer bounce from the
      // field reveals the individual scales as the head lowers.
      rim.position.set(-1, 0.537, 0.503);
      rim.intensity = 1.79;
      rim.color.setHex(0xfff3df);
      hemi.intensity = 1.52;
    }
    previous.setScalar(10000);
    fitShadows();
  };
  return { scene, course, world, kit, sun, update, escarpment, setQuality, portrait };
}

export type Stage = Awaited<ReturnType<typeof createStage>>;
