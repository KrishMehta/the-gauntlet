import * as THREE from 'three';

import { createWorld } from '../../src/world';

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.03;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xb0c2ca, 0.0013);
const camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, 0.08, 5600);
const sun = new THREE.DirectionalLight(0xffdfae, 3);
sun.position.set(0.76, 0.233, -0.54);
scene.add(sun, new THREE.HemisphereLight(0xc1d9ff, 0x90786b, 1.6));
const q = Number(new URLSearchParams(location.search).get('q') || 2);
const world = await createWorld(scene, q);

function view([azimuth = 25, pitch = 0, fov = 52, x = 0, y = 3, z = 3, time = 2]) {
  const rad = Math.PI / 180;
  camera.position.set(x, y, z);
  camera.rotation.set(pitch * rad, -azimuth * rad, 0, 'YXZ');
  camera.fov = fov;
  camera.updateProjectionMatrix();
  world.update(1 / 60, time, camera);
  renderer.render(scene, camera);
  return { ...renderer.info.render, ...renderer.info.memory };
}

Object.assign(window, { view, world, scene, renderer });
view([]);
