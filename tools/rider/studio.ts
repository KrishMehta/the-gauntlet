import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

import { createRider } from '../../src/rider/index';
import { arc, board, chimney, embed } from './fixtures';
import { CHIMNEY, rampPoint } from '../../src/sim/course';

const args = new URLSearchParams(location.search);
const gl = new T.WebGLRenderer({
  canvas: document.querySelector('#view')!,
  antialias: true,
  preserveDrawingBuffer: true
});
gl.setSize(innerWidth, innerHeight);
gl.toneMapping = T.ACESFilmicToneMapping;
gl.toneMappingExposure = +(args.get('exposure') ?? 1.12);
gl.shadowMap.enabled = true;
gl.shadowMap.type = T.PCFShadowMap;
const scene = new T.Scene();
scene.background = new T.Color(args.get('bg') ?? '#65737b');
const pmrem = new T.PMREMGenerator(gl);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.06).texture;
scene.environmentIntensity = 0.46;
const camera = new T.PerspectiveCamera(29, innerWidth / innerHeight, 0.02, 50);
const light = new T.DirectionalLight(0xffdfb2, 3.0);
light.position.set(-3, 4, 2);
light.shadow.camera.left = -1.6;
light.shadow.camera.right = 1.6;
light.shadow.camera.top = 2.45;
light.shadow.camera.bottom = -0.95;
light.shadow.camera.near = 0.1;
light.shadow.camera.far = 15;
light.shadow.mapSize.set(2048, 2048);
light.shadow.bias = -0.00004;
light.shadow.normalBias = 0.002;
light.castShadow = true;
scene.add(light);
const edge = new T.DirectionalLight(0xffe4b7, 4.7);
edge.position.set(3, 2, -2);
scene.add(edge, new T.HemisphereLight(0xc0e2ff, 0xbda083, 1.12));
const ground = new T.Mesh(new T.PlaneGeometry(30, 30), new T.MeshStandardMaterial({ color: 0x68747c, roughness: 1 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);
const group = new T.Group();
scene.add(group);
let rider: any;
if (args.has('raw')) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  for (const path of args.get('raw')!.split(',')) {
    let asset = await loader.loadAsync(import.meta.env.BASE_URL + 'rider/' + path + '.glb');
    asset.scene.traverse(o => {
      if ((o as T.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        if (o.name === 'HeldBlade') o.visible = false;
      }
    });
    group.add(asset.scene);
  }
} else {
  rider = await createRider(+(args.get('preset') || 0), args.has('background'));
  if (args.has('light')) await rider.setLowCostume(true);
  group.add(rider.group);
}
const states: Record<string, object> = {
  idle: {},
  walk: { state: 'move', speed: 1.8 },
  run: { state: 'move', speed: 4.5 },
  sprint: { state: 'move', speed: 6.7 },
  jump: { state: 'jump', vertical: 3, speed: 4.4 },
  fall: { state: 'fall', vertical: -9 },
  land: { state: 'land', progress: 0.2 },
  balance: { state: 'balance', speed: 2.5, balance: 0.38 },
  hang: { state: 'hang', leftHand: { x: -0.21, y: 1.99, z: -0.33 }, rightHand: { x: 0.21, y: 1.99, z: -0.33 } },
  swing: {
    state: 'swing',
    swing: 0.63,
    leftHand: { x: -0.2, y: 2.015, z: 0.04 },
    rightHand: { x: 0.2, y: 2.015, z: 0.04 }
  },
  climb: { state: 'climb' },
  pull: { state: 'pull', progress: 0.5 },
  slide: { state: 'slide' },
  recover: { state: 'recover', progress: 0.32 },
  win: { state: 'win' },
  exhausted: { state: 'exhausted', stamina: 0.08 },
  crouch: { state: 'crouch' },
  brace: { state: 'brace' },
  dagger: { state: 'dagger' },
  rope: { state: 'rope' }
};
const ledge = new T.Mesh(new T.BoxGeometry(2, 2, 2), new T.MeshStandardMaterial({ color: 0xa0998c }));
const bar = new T.Mesh(
  new T.CylinderGeometry(0.038, 0.038, 2, 24),
  new T.MeshStandardMaterial({ color: 0x44433e, metalness: 0.63 })
);
const rope = new T.Mesh(new T.CylinderGeometry(0.048, 0.048, 3, 24), new T.MeshStandardMaterial({ color: 0x735c44 }));
for (const m of [ledge, bar, rope]) {
  m.visible = false;
  m.receiveShadow = true;
  group.add(m);
}
const ramp = new T.Mesh(board(), new T.MeshStandardMaterial({ color: 0x8e6950, side: T.DoubleSide }));
const walls = [-1, 1].map(s => {
  const wall = new T.Mesh(new T.BoxGeometry(0.23, 4, 2.34), ledge.material);
  wall.position.set(s * (CHIMNEY.half + 0.115), 0.721, -0.69);
  return wall;
});
for (const m of [ramp, ...walls]) {
  m.visible = false;
  m.receiveShadow = true;
  group.add(m);
}
const smooth = (t: number) => (t < 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

function render(o: {
  angle?: number;
  depth?: number;
  height?: number;
  offset?: number;
  tilt?: number;
  state?: string;
  phase?: number;
  ghost?: boolean;
  pose?: any;
  progress?: number;
}) {
  const { angle = 0, depth = 3.95, height = 0.9, tilt = 0, offset = 0, phase = 0.32, state = 'idle' } = o;
  group.rotation.y = (angle * Math.PI) / 180;
  camera.position.set(offset, height + tilt, depth);
  camera.lookAt(offset, height, 0);
  if (rider) {
    rider.setGhost(o.ghost ?? false);
    const pose = { ...states[state], phase, wind: 0.4, ...o.pose };
    if (o.progress != null) pose.progress = o.progress;
    if (args.has('holds')) {
      const progress = pose.progress ?? 0;
      ledge.visible = state === 'hang' || state === 'pull';
      bar.visible = state === 'swing';
      rope.visible = state === 'rope';
      ground.visible = !(ledge.visible || bar.visible || rope.visible || state === 'jump' || state === 'fall');
      if (ledge.visible) {
        ledge.position.set(
          0,
          1.98 * (1 - smooth(1.17 * progress)) - 0.082 * Math.sin(Math.PI * progress) - 1,
          -1.34 + 0.82 * smooth((progress - 0.31) / 0.69)
        );
        pose.leftHand =
          progress > 0.63 ? undefined : { x: -0.265, y: ledge.position.y + 1.012, z: ledge.position.z + 1 };
        pose.rightHand =
          progress > 0.63 ? undefined : { x: 0.265, y: ledge.position.y + 1.012, z: ledge.position.z + 1 };
      }
      if (bar.visible) {
        bar.position.set(0, 2.015, 0.04);
        bar.rotation.z = Math.PI * 0.5;
        pose.swing = pose.progress ?? pose.swing;
      }
      if (rope.visible) rope.position.set(0, 1.05, -0.27);
      ramp.visible = state === 'dagger' || state === 'slide' || state === 'ramp';
      for (const w of walls) w.visible = state === 'brace';
      if (state === 'brace') {
        Object.assign(pose, chimney(phase));
        ground.visible = false;
      }
      if (ramp.visible) {
        ground.visible = false;
        if (state === 'dagger') {
          const embedment = embed(phase, progress);
          Object.assign(pose, embedment.pose);
          ramp.position.set(0, -embedment.y, -embedment.z);
        } else {
          const point = rampPoint(progress);
          ramp.position.set(0, -point.y, point.s);
          Object.assign(pose, {
            state: state === 'ramp' ? 'move' : 'slide',
            speed: 5.6,
            slope: progress,
            ramp: arc(point.y, -point.s)
          });
        }
      }
    }
    for (const k of ['leftHand', 'rightHand', 'leftFoot', 'rightFoot']) {
      if (pose[k]) pose[k] = new T.Vector3().copy(pose[k]).applyQuaternion(group.quaternion);
    }
    for (let frame = 0; frame < 65; frame++) rider.update(1 / 60, pose);
  }
  gl.render(scene, camera);
  return { calls: gl.info.render.calls, tris: gl.info.render.triangles };
}

async function select(index: number, low = args.has('background')) {
  rider?.dispose();
  rider = await createRider(index, low);
  if (args.has('light')) await rider.setLowCostume(true);
  group.add(rider.group);
  Object.assign(window, { rider });
}

Object.assign(window, { render, gl, scene, group, rider, states, select });
render({});
