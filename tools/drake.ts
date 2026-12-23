// Local art inspection. Vite builds only the game's index.html.
import * as T from 'three';
import { Octree } from 'three/addons/math/Octree.js';

import { createStage, rendererFor } from '../src/scene/stage';
import { paints } from '../src/drake/loft';
import { animate, landingPose, soar } from '../src/drake/pose';
import { dragons, type DragonName } from '../src/drake/bonds';
import { sculpt, type Beast } from '../src/drake/anatomy';
import { Grade } from '../src/scene/grade';
import { DragonPortrait } from '../src/drake/portrait';
import { Eyrie } from '../src/drake';
import { bondFor } from '../src/drake/bonds';
import { LIP, SUMMIT } from '../src/sim/course';
import { presets } from '../src/rider/pose';
import { Effects } from '../src/scene/effects';
import { ContactShadow } from '../src/scene/contact';
import { Run } from '../src/sim/game';
import { landing } from '../src/scene/field';

const renderer = rendererFor(document.querySelector('canvas')!, 3, true);
renderer.setSize(innerWidth, innerHeight);
const cam = new T.PerspectiveCamera(40, innerWidth / innerHeight, 0.067, 6300);
const [stage, art] = await Promise.all([createStage(renderer, 3), paints(true)]);
const grade = new Grade(renderer);
let model: Beast | undefined;
let eyrie: Eyrie | undefined, effects: Effects | undefined;
const run = new Run();
run.state = 'won';
Object.assign(run.p, { x: SUMMIT.x, y: SUMMIT.y, z: -LIP - 3.27 });

function view(
  name: DragonName,
  part: string,
  t: number,
  low = false,
  angle?: number,
  rise?: number,
  distance?: number
) {
  const spec = dragons[name];
  if (!spec) throw Error('Unknown dragon ' + name);
  const portrait = part === 'portrait' || part === 'wide';
  if (part === 'arrival' || part === 'reduced' || portrait) {
    if (model) model.group.visible = false;
    const index = presets.findIndex((_, i) => bondFor(i).some(d => d.name === name));
    if (!eyrie) {
      eyrie = new Eyrie(art, index);
      stage.scene.add(eyrie.root);
      const contact = new ContactShadow(stage.scene);
      effects = new Effects(stage.scene, stage.world.flow, stage.course.braziers, contact.patches[0].material.map!);
    }
    eyrie.root.visible = true;
    eyrie.choose(index);
    if (t < eyrie.lastTime) effects!.start();
    stage.portrait(-1, true);
    eyrie.finale(t, run.p, cam, { cue() {}, fledgling() {} } as any, part === 'reduced');
    if (portrait) {
      const photo = new DragonPortrait();
      photo.reset(name === 'Andarna');
      if (part === 'wide') photo.toggle();
      if (distance !== undefined) photo.zoomBy(distance - (part === 'wide' ? 0 : 0.78));
      photo.turn(angle || 0, rise || 0);
      photo.frame(0, eyrie, cam, { x: 0, y: 0 }, true);
    }
    effects!.update(1 / 60, t + 53, cam, run, false, 3, t, eyrie);
    stage.update(1 / 60, t + 53, cam, t > 4 ? eyrie.sentinel.group.position : run.p, 0.37);
    grade.render(stage.scene, cam, 3);
    return { name, part, t };
  }
  if (eyrie) eyrie.root.visible = false;
  stage.portrait(-1, true);
  cam.fov = 40;
  if (model) model.group.visible = true;
  if (!model || spec !== model.spec || model.full === low) {
    if (model) {
      model.group.removeFromParent();
      model.group.traverse(o => {
        if (o instanceof T.SkinnedMesh) o.geometry.dispose();
      });
      model.skeleton.dispose();
    }
    model = sculpt(!low, art, spec);
    stage.scene.add(model.group);
  }
  const m = model,
    g = m.group,
    flying = ['fly', 'top', 'under'].includes(part);
  g.position.copy(landing);
  if (flying) g.position.y += 69;
  else if (['flank', 'full', 'tail', 'end'].includes(part)) g.position.y += 25;
  g.updateMatrixWorld(true);
  animate(m, flying ? soar(t, t * 3.11) : landingPose(t));
  g.updateMatrixWorld(true);
  const head = m.bones[m.head],
    tail = m.bones[m.tail.at(-1)!];
  const focus = new T.Vector3(0, 4.2, 0).add(g.position);
  let yaw = -38,
    pitch = 3,
    range = 24;
  switch (part) {
    case 'face':
    case 'front':
    case 'side':
    case 'eye':
      focus.set(0, 0.27, 1.1).applyMatrix4(head.matrixWorld);
      yaw = part === 'front' ? 0 : part === 'side' ? -84 : -31;
      pitch = 4;
      range = part === 'eye' ? 2.73 : 6.8;
      if (part === 'eye') focus.set(-0.65, 0.13, 1.31).applyMatrix4(head.matrixWorld);
      break;
    case 'tail':
    case 'end':
      focus.copy(tail.getWorldPosition(new T.Vector3()));
      yaw = -132;
      pitch = 18;
      range = part === 'end' ? 6.4 : 16;
      break;
    case 'fly':
      yaw = -25;
      pitch = 4;
      range = 28;
      break;
    case 'top':
      yaw = 0;
      pitch = 79;
      range = 30;
      break;
    case 'under':
      yaw = -23;
      pitch = -40;
      range = 29;
      break;
    case 'flank':
      yaw = -88;
      pitch = 7;
      range = 20;
      break;
    case 'feet':
      focus.set(0, 1.1, 2.6).add(g.position);
      yaw = -35;
      pitch = 8;
      range = 7;
      break;
  }
  const vector = new T.Vector3().setFromSphericalCoords(
    distance ?? range,
    ((90 - (rise ?? pitch)) * Math.PI) / 180,
    ((angle ?? yaw) * Math.PI) / 180
  );
  if (['face', 'eye', 'front', 'side'].includes(part))
    vector.applyQuaternion(head.getWorldQuaternion(new T.Quaternion()));
  cam.position.copy(focus).add(vector);
  cam.lookAt(focus);
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
  stage.update(1 / 60, t, cam, focus, 0.31);
  grade.render(stage.scene, cam, 3);
  const tris = g.children.reduce((n, m) => n + (m instanceof T.SkinnedMesh ? m.geometry.index!.count / 3 : 0), 0);
  return { name, part, t, tris, bones: m.bones.length };
}

// Check the line of sight from the travelling camera to each eye against
// the actual rocks, standards and architecture of the presentation field.
function sightlines(names: DragonName[], ratios: number[], rate = 24, orbit = false) {
  const obstructions = new Octree();
  const min = new T.Vector3(landing.x - 22, landing.y + 0.18, landing.z - 24);
  const box = new T.Box3(min, new T.Vector3(landing.x + 28, landing.y + 14, landing.z + 31));
  const a = new T.Vector3(),
    b = a.clone(),
    c = a.clone();
  let triangles = 0;
  stage.course.root.updateMatrixWorld(true);
  stage.course.root.traverseVisible(mesh => {
    if (!(mesh instanceof T.Mesh) || mesh instanceof T.InstancedMesh) return;
    const { geometry: g, matrixWorld: matrix } = mesh;
    const pos = g.attributes.position;
    const point = (v: T.Vector3, j: number) =>
      v.fromBufferAttribute(pos, g.index ? g.index.getX(j) : j).applyMatrix4(matrix);
    for (let i = 0; i < (g.index?.count ?? pos.count); i += 3) {
      point(a, i);
      point(b, i + 1);
      point(c, i + 2);
      if (!box.containsPoint(a) && !box.containsPoint(b) && !box.containsPoint(c)) continue;
      obstructions.addTriangle(new T.Triangle(a.clone(), b.clone(), c.clone()));
      triangles++;
    }
  });
  obstructions.build();
  const ray = new T.Ray();
  const issues: Record<string, number[]> = {};
  let checked = 0;
  for (const name of names) {
    view(name, 'arrival', 1);
    if (orbit) {
      // Inspect a grid of horizontal and vertical angles, including the
      // perches nearest the standards, and the transition to full view.
      const photo = new DragonPortrait();
      const d = eyrie!,
        animal = name === 'Andarna' ? d.companion! : d.sentinel;
      for (const t of [10.6, 13, 15, 18.6, 25.45]) {
        d.finale(t, run.p, cam, { cue() {}, fledgling() {} } as any, false);
        animal.group.updateMatrixWorld(true);
        for (const ratio of ratios) {
          cam.aspect = ratio;
          for (let k = 0; k <= rate; k++)
            for (let i = -rate; i <= rate; i++)
              for (let j = -3; j <= 3; j++) {
                photo.reset(name === 'Andarna');
                photo.turn((2.11 * i) / rate, 0.17 * j);
                photo.zoomBy(k / rate - 0.78);
                photo.frame(0, d, cam, { x: 0, y: 0 }, true);
                for (const eye of animal.eyes) {
                  const dest = animal.bones[eye].getWorldPosition(a);
                  ray.origin.copy(cam.position);
                  ray.direction.subVectors(dest, cam.position).normalize();
                  const hit = obstructions.rayIntersect(ray);
                  const projected = b.copy(dest).project(cam);
                  const issue =
                    hit && hit.distance < dest.distanceTo(cam.position)
                      ? 'blocked'
                      : Math.abs(projected.x) > 0.965 || Math.abs(projected.y) > 0.92
                        ? 'outside'
                        : '';
                  checked++;
                  if (issue) {
                    const tag = [name, ratio, issue].join(' ');
                    const where = [k / rate, (2.11 * i) / rate, 0.17 * j, projected.x, projected.y];
                    if (hit)
                      where.push(hit.position.x - landing.x, hit.position.y - landing.y, hit.position.z - landing.z);
                    const item = (issues[tag] ??= [t, t, 0, ...where.map(x => Number(x.toFixed(2)))]);
                    item[1] = t;
                    item[2]++;
                  }
                }
              }
        }
      }
      continue;
    }
    for (const reduced of [false, true])
      for (const ratio of ratios) {
        cam.aspect = ratio;
        const start = Math.ceil(rate * 1.24);
        for (let i = start; i <= Math.ceil(11.3 * rate); i++) {
          const t = i / rate;
          const d = eyrie!;
          d.finale(t, run.p, cam, { cue() {}, fledgling() {} } as any, reduced);
          for (const animal of [d.sentinel, d.companion]) {
            if (!animal || (animal === d.companion && t >= 7.28 && t < 9.36)) continue;
            animal.group.updateMatrixWorld(true);
            for (const k of animal.eyes) {
              const dest = animal.bones[k].getWorldPosition(a);
              ray.origin.copy(cam.position);
              ray.direction.subVectors(dest, cam.position).normalize();
              const hit = obstructions.rayIntersect(ray);
              const projected = b.copy(dest).project(cam);
              const issue =
                hit && hit.distance < dest.distanceTo(cam.position)
                  ? 'blocked'
                  : Math.abs(projected.x) > 1 || Math.abs(projected.y) > 0.86
                    ? 'outside'
                    : '';
              checked++;
              if (issue) {
                const tag = [animal.spec.name, ratio, reduced ? 'reduced' : 'full', issue].join(' ');
                const location = hit
                  ? [hit.position.x - landing.x, hit.position.y - landing.y, hit.position.z - landing.z]
                  : [projected.x, projected.y];
                const item = (issues[tag] ??= [t, t, 0, ...location.map(x => Number(x.toFixed(2)))]);
                item[1] = t;
                item[2]++;
              }
            }
          }
        }
      }
  }
  return { triangles, checked, issues };
}

Object.assign(window, { view, sightlines, stage, renderer, cam });
