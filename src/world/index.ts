import {
  Frustum,
  Group,
  Matrix4,
  Mesh,
  RepeatWrapping,
  type Material,
  type PerspectiveCamera,
  type Scene
} from 'three';

import { asset, sampler, sky } from './atmosphere';
import { TieredTextures } from '../textures';
import { alpineRange } from './range';
import { valley } from './valley';
import { weather as wind } from './weather';
import { academy } from './academy';

/** One metre to a unit. +Y is up. Sun travels from the north-east. */
export async function createWorld(scene: Scene, quality: number) {
  const group = new Group();
  group.name = 'The heights';
  const weatherTime = { value: 0 };
  const repeat = (name: string) =>
    sampler.loadAsync(asset(name)).then(texture => {
      texture.wrapS = texture.wrapT = RepeatWrapping;
      return texture;
    });
  const weather = repeat('flow.webp'),
    stone = repeat('cliff.webp');
  const skyMaps = new TieredTextures(quality);
  const [clouds, range, flow, cliff, land, castle] = await Promise.all([
    skyMaps.loadAsync(asset('cirrus.webp')),
    alpineRange(weatherTime, quality, stone),
    weather,
    stone,
    valley(weatherTime, weather, stone, quality),
    academy(weatherTime, quality)
  ]);
  group.add(
    sky(weatherTime, clouds),
    ...range.meshes,
    land.group,
    wind(weatherTime, flow, castle.chimneys),
    castle.group
  );
  scene.add(group);
  // Static geometry is in world coordinates. Tight bounds avoid drawing
  // distant ranges behind the player when looking down into the ravine.
  const frustum = new Frustum(),
    viewProjection = new Matrix4();
  const chunks: Mesh[] = [];
  group.traverse(node => {
    if (node instanceof Mesh && node.frustumCulled && !node.material.transparent) chunks.push(node);
  });
  return {
    flow,
    update(_dt: number, time: number, camera: PerspectiveCamera) {
      weatherTime.value = time;
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(
        viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      );
      for (const mesh of chunks) {
        const g = mesh.geometry;
        if (!g.boundingBox) g.computeBoundingBox();
        mesh.visible = !g.boundingBox!.isEmpty() && frustum.intersectsBox(g.boundingBox!);
      }
    },
    setQuality(q: number) {
      skyMaps.setQuality(q);
      range.setQuality(q);
      land.setQuality(q);
      castle.setQuality(q);
    },
    dispose() {
      scene.remove(group);
      range.dispose();
      land.dispose();
      castle.dispose();
      skyMaps.dispose();
      clouds.dispose();
      cliff.dispose();
      flow.dispose();
      const materials = new Set<Material>();
      group.traverse(node => {
        if (node instanceof Mesh) {
          node.geometry.dispose();
          materials.add(node.material);
        }
      });
      for (const material of materials) material.dispose();
    }
  };
}
