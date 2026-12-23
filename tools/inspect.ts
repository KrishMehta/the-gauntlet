import * as T from 'three';

import { createStage, rendererFor } from '../src/scene/stage';
import { paints } from '../src/drake/loft';
import { animate, landingPose, soar } from '../src/drake/pose';
import { Eyrie } from '../src/drake';
import { LIP, SUMMIT } from '../src/sim/course';
import { Grade } from '../src/scene/grade';
import { landing } from '../src/scene/field';

const renderer = rendererFor(document.querySelector('canvas')!, 2, true);
renderer.setSize(innerWidth, innerHeight);
const camera = new T.PerspectiveCamera(56, innerWidth / innerHeight, 0.072, 6300);
const stage = await createStage(renderer, 2);
const paint = await paints(true);
const eyrie = new Eyrie(paint);
const drake = eyrie.sentinel;
const grade = new Grade(renderer);
drake.group.visible = false;
stage.scene.add(eyrie.root);
for (const other of eyrie.patrol) other.group.visible = false;

function view([x = 0, y = 2.6, z = 5.1, az = 0, pitch = -10, fov = 56, t = 6.36, pose = -1]) {
  drake.group.visible = pose >= 0;
  if (eyrie.companion) eyrie.companion.group.visible = false;
  if (pose >= 0) {
    drake.group.position.copy(landing);
    const frame = pose === 1 ? landingPose(t) : soar(t, t * 3.11);
    if (pose === 2) drake.group.position.y += 40;
    animate(drake, frame);
    x += drake.group.position.x;
    y += drake.group.position.y;
    z += drake.group.position.z;
  }
  camera.position.set(x, y, z);
  camera.rotation.set((pitch * Math.PI) / 180, (-az * Math.PI) / 180, 0, 'YXZ');
  camera.fov = fov;
  camera.updateProjectionMatrix();
  if (pose === 3) {
    eyrie.finale(t, { x: SUMMIT.x, y: SUMMIT.y, z: -LIP - 3.27 }, camera, { cue() {}, fledgling() {} } as any, false);
    stage.update(1 / 60, t, camera, drake.group.position, 0.52);
    grade.render(stage.scene, camera, 2);
  } else {
    stage.update(1 / 60, t, camera, { x, y: y - 1, z }, 0.52);
    renderer.render(stage.scene, camera);
  }
  return { ...renderer.info.render, ...renderer.info.memory };
}

Object.assign(window, { view, stage, renderer, camera });
view([]);
