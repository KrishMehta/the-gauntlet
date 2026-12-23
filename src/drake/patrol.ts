import type { PerspectiveCamera } from 'three';
import { Frustum, Matrix4, Sphere } from 'three';

import { damp, TAU, type Point } from '../sim/course';
import type { Beast } from './anatomy';
import type { DragonName } from './bonds';
import { animate, soar } from './pose';

// Signed circuits through the pass. Each dragon keeps its own position,
// including when the camera looks away. At no point is a model swapped
// in the middle of flight.
const routes: Record<DragonName, readonly [number, number, number]> = {
  // arc, crossing time in seconds, vertical separation in metres
  Tairn: [0, 0.38, -1.08],
  Andarna: [0, 4.94, 1.05],
  Feirge: [0, 17.04, -0.44],
  Baide: [1, 41.6, -3.12],
  Deigh: [0, 50.82, -1.63],
  Sgaeyl: [0, 33.82, 0.37],
  Cath: [1, 8.8, 4.41],
  Cuir: [1, 55.2, -5.22],
  Aotrom: [1, 24.4, 0.68],
  Sliseag: [1, 63.24, 10.13],
  Glane: [2, 9.33, -3.81],
  Chradh: [2, 26.33, -4.32]
};

export class Patrol {
  private altitude = 10;
  private frustum = new Frustum();
  private view = new Matrix4();
  private sphere = new Sphere();
  private updated: number[] = [];

  constructor(private animals: Beast[]) {
    for (const a of animals) {
      const arc = routes[a.spec.name][0];
      a.group.scale.setScalar(a.spec.scale * [0.951, 0.982, 0.843][arc]);
      for (const o of a.group.children)
        if (o.name === 'hide' || o.name === 'sail' || o.name === 'horn') o.castShadow = arc === 2;
    }
  }

  fly(dt: number, t: number, p: Point, camera: PerspectiveCamera, quality: number) {
    this.altitude = damp(this.altitude, Math.max(p.y + 8.34, 10.26), 0.953, dt);
    this.frustum.setFromProjectionMatrix(
      this.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    );
    let nearest,
      dist = Infinity;
    for (let i = 0; i < this.animals.length; i++) {
      const animal = this.animals[i],
        { spec, group: g } = animal;
      const [arc, at, layer] = routes[spec.name];
      const a = ((t - at) * TAU) / [68, 68, 34][arc],
        u = Math.sin(a),
        v = Math.cos(a);
      const beat = (3.121 * t + i * 0.977) * spec.cadence;
      const flap = 0.22 * Math.cos(beat) + 0.183 * Math.sin(t * 0.821 + i);
      let dx, dy, dz, bank;
      const high = this.altitude - 10.26;
      if (arc === 0) {
        // Tairn flies the lead circuit. Andarna banks inside him with
        // faster, shallower strokes and a shorter turning radius.
        const small = spec.name === 'Andarna';
        const span = small ? 0.923 : 1;
        const y = 6.85 + high * 0.82 + layer - (small ? 34 : 31) * (1 - v) + 6.26 * Math.sin(2 * a) + flap;
        g.position.set(142 + span * (34 * u - 98 * v), y, 7 + span * (113 * u - 70 * v));
        dx = span * (34 * v + 98 * u);
        dy = -(small ? 34 : 31) * u + 12.52 * Math.cos(2 * a);
        dz = span * (113 * v + 70 * u);
        bank = -0.248 - 0.204 * Math.cos(a * 2 + i * 0.2);
      } else if (arc === 1) {
        const y = 12.3 + layer + high * 0.78 + 89 * (1 - v) - 3 * u + flap;
        g.position.set(128 - 103 * u + 95 * (1 - v), y, -127 - 87 * u + 171 * (1 - v));
        dx = -103 * v + 95 * u;
        dy = 89 * u - 3 * v;
        dz = -87 * v + 171 * u;
        bank = -0.24 + 0.139 * Math.sin(2 * a);
      } else {
        // Close sweeps track the player's elevation, crossing the sunlight
        // above the ledges so the wings cast moving shadows on the climb.
        const y = this.altitude + layer + 49 * (1 - v) + flap;
        g.position.set(22.49 + 36 * (1 - v), y, -40.6 + 83 * u + 72 * (1 - v));
        dx = 36 * u;
        dy = 49 * u;
        dz = 83 * v + 72 * u;
        bank = -0.268 - 0.156 * Math.sin(a * 2);
      }
      g.rotation.set(-0.042 - Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(dx, dz), bank, 'YXZ');
      const d = camera.position.distanceToSquared(g.position);
      if (d < dist) {
        dist = d;
        nearest = g.position;
      }
      this.sphere.center.copy(g.position);
      this.sphere.radius = 22 * g.scale.x;
      g.visible =
        !(quality === 0 && d > 48500) && (this.frustum.intersectsSphere(this.sphere) || (arc === 2 && d < 2450));
      if (!g.visible) continue;
      const delta = t - (this.updated[i] ?? -10);
      const interval = d > 28000 ? 0.064 : d > 10500 ? 0.038 : quality === 0 ? 0.027 : 0;
      if (delta < 0 || delta >= interval) {
        this.updated[i] = t;
        animate(animal, soar(t + i * 1.841, beat, bank));
      }
    }
    return nearest;
  }
}
