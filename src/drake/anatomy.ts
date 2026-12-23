import * as T from 'three';

import { Armature, Shell, type Art } from './loft';
import { leg } from './legs';
import { spine } from './spine';
import { tip } from './tips';
import { makeWing } from './wings';
import { crown } from './crown';
import { dragons, type Dragon } from './bonds';

export const sides = [-1, 1];
export type Beast = ReturnType<typeof sculpt>;

export function studio(full: boolean, spec: Dragon = dragons.Tairn) {
  const art = new Armature();
  const hide = new Shell(),
    horn = new Shell(),
    sail = new Shell(),
    fire = new Shell();
  const core = art.add([0, 3.38, 0], -1, 'Spine');
  const neck = art.add([0, 3.86, 1.67], core, 'Neck root');
  const throat = art.add([0, 4.71, 3.01], neck, 'Throat');
  const atlas = art.add([0, 5.64, 4.13], throat, 'Atlas');
  const head = art.add([0, 5.82, 5.04], atlas, 'Crown');
  const jaw = art.add([0, 5.52, 5.66], head, 'Mandible');
  return { spec, art, hide, horn, sail, fire, core, neck, throat, atlas, head, jaw, full, eyes: [] as number[] };
}

export type Studio = ReturnType<typeof studio>;

export function sculpt(full: boolean, materials: Art, spec: Dragon = dragons.Tairn) {
  const s = studio(full, spec);
  const tail = spine(s),
    plume = tip(s, tail);
  crown(s);
  const limbs = sides.flatMap(u => [leg(s, u, false), leg(s, u, true)]);
  const wings = sides.map(u => makeWing(s, u));
  const group = new T.Group();
  group.name = spec.name;
  group.add(s.art.bones[0]);
  group.updateMatrixWorld(true);
  const skeleton = new T.Skeleton(s.art.bones);
  for (const key of ['hide', 'horn', 'sail', 'fire'] as const) {
    const mesh = s[key].mesh(materials[key], skeleton, full && key !== 'fire');
    mesh.name = key;
    group.add(mesh);
  }
  const { neck, throat, atlas, head, jaw, core } = s;
  return {
    spec,
    full,
    group,
    skeleton,
    bones: s.art.bones,
    tail,
    plume,
    wings,
    limbs,
    neck,
    throat,
    atlas,
    head,
    jaw,
    core,
    eyes: s.eyes
  };
}
