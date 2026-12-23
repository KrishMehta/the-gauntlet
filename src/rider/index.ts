import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

import { artBuffer, ArtSampler } from '../art';
import { TieredTextures } from '../textures';
import { dressHair } from './hair';
import { cornea, skin, trainingKit } from './surface';
import { Motion } from './motion';
import { holdCarving } from './keepsake';
import { createTailoring } from './proportions';
import { presets, type RiderPose } from './pose';

export { presets, type RiderPose, type RiderState, type Contact } from './pose';

export interface Rider {
  /** Position at the soles. Rotate about Y, with zero facing along -Z. */
  group: THREE.Group;
  /** Normalized gait cycle. Left heel contact is 0, right heel contact is .5. */
  readonly stridePhase: number;
  update(dt: number, pose?: RiderPose): void;
  /** Hero only. Preserve the portrait and material maps, reduce the costume geometry. */
  setLowCostume(enabled: boolean): Promise<void>;
  setGhost(enabled: boolean): void;
  dispose(): void;
}

const library = new Map<string, Promise<THREE.Group>>();
const textures = new Map<string, THREE.Texture>();
// GLTF geometry can be shared by an onlooker and a Time Trial ghost. On the
// last release, let Three free the buffers and its hidden morph data textures.
// Keep the parsed assets for instant re-selection without another download.
type HeadResource = THREE.Texture | THREE.BufferGeometry;
const resident = new Map<HeadResource, number>();

function useHead(head: THREE.Group) {
  const items = new Set<HeadResource>();
  head.traverse(part => {
    if (!(part instanceof THREE.SkinnedMesh)) return;
    items.add(part.geometry);
    if (part.name === 'Face' || part.name === 'Eyes') {
      const { map } = part.material as THREE.MeshStandardMaterial;
      if (map) items.add(map);
    }
  });
  for (const item of items) resident.set(item, (resident.get(item) ?? 0) + 1);
  return () => {
    for (const item of items) {
      const refs = resident.get(item)!;
      if (refs > 1) resident.set(item, refs - 1);
      else {
        resident.delete(item);
        item.dispose();
      }
    }
    items.clear();
  };
}

const leather = new TieredTextures(2, url => url.replace(/hide(-[nr])?\.webp$/, 'hide$1-low.webp'), true);
const manager = new THREE.LoadingManager().addHandler(/^hide(?:-[nr])?(?:-low)?\.webp$/, leather);
manager.addHandler(/\.webp$/, new ArtSampler());
const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
const path = import.meta.env.BASE_URL + 'rider/';

export function setRiderTextureQuality(quality: number) {
  leather.setQuality(quality);
}

function asset(name: string): Promise<THREE.Group> {
  let promise = library.get(name);
  if (!promise) {
    promise = artBuffer(path + name + '.glb')
      .then(raw => loader.parseAsync(raw, path))
      .then(({ scene }) => {
        const costume = name.startsWith('uniform-');
        scene.traverse(node => {
          if (!(node instanceof THREE.SkinnedMesh)) return;
          const material = node.material as THREE.MeshStandardMaterial;
          // GLTFLoader can resolve a scene after a failed image request. Both
          // detail levels need these maps, so reject before caching a bare mesh.
          const needsNormal = costume || node.name === 'Face' || node.name === 'Hair';
          if (
            !material.map ||
            (needsNormal && !material.normalMap) ||
            (costume && (!material.roughnessMap || !material.metalnessMap))
          ) {
            throw new Error('Missing rider texture for ' + name + '/' + node.name);
          }
          // The two cuts use one atlas and all portraits share several
          // charts. GLTFLoader's cache ends at each file, so intern these
          // textures across files before the renderer allocates GPU storage.
          for (const channel of ['map', 'normalMap', 'roughnessMap', 'metalnessMap'] as const) {
            const texture = material[channel];
            if (!texture?.name) continue;
            const key = texture.name + '|' + texture.colorSpace;
            const shared = textures.get(key);
            if (shared) material[channel] = shared;
            else textures.set(key, texture);
          }
          if (node.name === 'Uniform' || node.name.startsWith('Kit')) trainingKit(material);
          if (node.name === 'Hair') dressHair(material);
          if (node.name === 'Face') skin(material);
          if (node.name === 'Eyes') cornea(material);
          if (node.name === 'Brow' || node.name === 'Lashes') {
            material.alphaTest = 0.025;
            material.transparent = true;
            material.depthWrite = false;
            material.forceSinglePass = true;
            material.opacity = node.name === 'Brow' ? 0.93 : 0.82;
          }
          if (material.map) material.map.anisotropy = 4;
          if (material.normalMap) material.normalMap.anisotropy = 2;
          material.shadowSide = THREE.FrontSide;
        });
        return scene;
      })
      .catch(error => {
        library.delete(name);
        throw error;
      });
    library.set(name, promise);
  }
  return promise;
}

const echo = new THREE.MeshStandardMaterial({
  color: 0x9ecace,
  emissive: 0x417f87,
  emissiveIntensity: 0.78,
  transparent: true,
  opacity: 0.235,
  roughness: 0.75,
  depthWrite: false
});
echo.onBeforeCompile = shader => {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <opaque_fragment>',
    `
    float rim = pow(1.0 - min(1.0, abs(dot(normal, normalize(vViewPosition)))), 2.2);
    outgoingLight += vec3(0.49, 0.92, 1.06) * rim;
    diffuseColor.a += rim * 0.49;
    #include <opaque_fragment>
  `
  );
};
// A depth-only pass keeps overlapping straps, hair cards and the tunic
// from accumulating multiple layers of opacity on a single silhouette.
const silhouette = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true });

export async function createRider(preset = 0, background = false): Promise<Rider> {
  const index = Number.isInteger(preset) && presets[preset] ? preset : 0;
  const lod = background ? '-low' : '';
  const [uniform, head] = await Promise.all([
    asset('uniform-' + presets[index].body + lod),
    asset('head-' + index + lod)
  ]);
  const releaseHead = useHead(head);
  const group = clone(uniform) as THREE.Group;
  group.name = presets[index].name;
  // Both uniform cuts share their leather textures. Keep only the selected
  // rider's equipment, including on lower-detail cadets and trial ghosts.
  const unused: THREE.Object3D[] = [];
  group.traverse(part => {
    if (part.name.startsWith('Kit') && part.name !== 'Kit' + index) unused.push(part);
    if (part.name === 'Carving' && index !== 10) unused.push(part);
  });
  for (const part of unused) part.removeFromParent();
  const primary = group.getObjectByName('Uniform') as THREE.SkinnedMesh;
  const skeleton = primary.skeleton;
  // All costume pieces and the portrait share a single skeleton. Geometry,
  // textures and materials are shared with the other cadets and the ghost.
  head.traverse(node => {
    if (!(node instanceof THREE.SkinnedMesh)) return;
    const mesh = node.clone();
    mesh.bind(skeleton, node.bindMatrix);
    group.add(mesh);
  });
  const parts: THREE.SkinnedMesh[] = [];
  group.traverse(node => {
    if (!(node instanceof THREE.SkinnedMesh)) return;
    if (node.skeleton !== skeleton) node.bind(skeleton, node.bindMatrix);
    node.castShadow = !background && !['Brow', 'Lashes', 'Eyes'].includes(node.name);
    node.receiveShadow = true;
    node.frustumCulled = true;
    node.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.52);
    parts.push(node);
  });
  const tailoring = createTailoring(index);
  for (const mesh of parts) mesh.geometry = tailoring.fit(mesh);
  const materials = parts.map(p => p.material);
  const originals = parts.map(p => p.geometry);
  let costumeVersion = 0;
  const masks: THREE.SkinnedMesh[] = [];
  const held = group.getObjectByName('HeldBlade');
  const sheath = group.getObjectByName('StowedGrip');
  const carving = group.getObjectByName('Carving') as THREE.SkinnedMesh | undefined;
  const carvingIndex = carving ? parts.indexOf(carving) : -1;
  let belt = carving?.geometry;
  let inHand: THREE.BufferGeometry | undefined;
  let showing = false;
  function displayCarving(portrait: boolean) {
    if (!carving || !belt) return;
    showing = portrait;
    if (portrait) inHand ??= holdCarving(carving, belt);
    carving.geometry = portrait ? inHand! : belt;
    if (masks[carvingIndex]) masks[carvingIndex].geometry = carving.geometry;
  }
  const motion = new Motion(group, skeleton, parts, index);
  let ghost = false;
  function update(dt: number, pose: RiderPose = {}) {
    if (showing !== !!pose.portrait && carving) displayCarving(!!pose.portrait);
    if (held) held.visible = pose.state === 'dagger';
    if (sheath) sheath.visible = pose.state !== 'dagger';
    if (ghost)
      masks.forEach((mask, i) => {
        mask.visible = parts[i].visible;
      });
    motion.update(Math.max(0, Math.min(0.1, dt)), pose);
  }
  update(0);
  return {
    group,
    get stridePhase() {
      return motion.stridePhase;
    },
    update,
    async setLowCostume(enabled) {
      if (background) return;
      const version = ++costumeVersion;
      let reduced: THREE.Group | undefined;
      if (enabled) {
        // A lost connection should never remove the already playable hero.
        try {
          reduced = await asset('uniform-' + presets[index].body + '-low');
        } catch {
          return;
        }
      }
      if (version !== costumeVersion) return;
      // Both levels have identical skin indices, inverse bind matrices and
      // atlas coordinates. Keep every live bone and facial morph untouched.
      parts.forEach((mesh, i) => {
        if (!['Uniform', 'StowedGrip', 'HeldBlade', 'Carving', 'Kit' + index].includes(mesh.name)) return;
        const alternate = reduced?.getObjectByName(mesh.name) as THREE.SkinnedMesh | undefined;
        mesh.geometry = alternate ? tailoring.fit(alternate) : originals[i];
        if (mesh === carving && belt !== mesh.geometry) {
          inHand?.dispose();
          inHand = undefined;
          belt = mesh.geometry;
          displayCarving(showing);
        } else if (mesh === carving) displayCarving(showing);
        if (masks[i]) masks[i].geometry = mesh.geometry;
      });
    },
    setGhost(enabled) {
      if (enabled === ghost) return;
      ghost = enabled;
      parts.forEach((p, i) => {
        if (enabled) {
          const mask = p.clone();
          mask.name = 'EchoDepth' + i;
          mask.material = silhouette;
          mask.morphTargetInfluences = p.morphTargetInfluences;
          mask.castShadow = mask.receiveShadow = false;
          mask.renderOrder = -12;
          group.add(mask);
          masks.push(mask);
        }
        p.renderOrder = enabled ? -11 : 0;
        p.material = enabled ? echo : materials[i];
        p.castShadow = !enabled && !background && !['Brow', 'Lashes', 'Eyes'].includes(p.name);
        p.receiveShadow = !enabled;
      });
      if (!enabled) {
        for (const mask of masks) mask.removeFromParent();
        masks.length = 0;
      }
    },
    dispose() {
      ++costumeVersion;
      group.removeFromParent();
      skeleton.dispose();
      inHand?.dispose();
      tailoring.dispose();
      releaseHead();
      group.clear();
    }
  };
}
