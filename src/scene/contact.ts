import * as T from 'three';

import { clamp, direction, groundAt, LOG_R } from '../sim/course';

const footShadow = () => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const c = canvas.getContext('2d')!;
  const a = c.createRadialGradient(48, 48, 1, 48, 48, 48);
  for (const [s, v] of [
    [0, 0.85],
    [0.17, 0.82],
    [0.31, 0.66],
    [0.57, 0.29],
    [0.73, 0.12],
    [1, 0]
  ])
    a.addColorStop(s, 'rgba(255,255,255,' + v + ')');
  c.fillStyle = a;
  c.fillRect(0, 0, 96, 96);
  return new T.CanvasTexture(canvas);
};

const colors = [0x100f0e, 0x0d0b0a, 0x0d0b0a];

/** Three soft contact patches sit on the sampled support surface. */
export class ContactShadow {
  group = new T.Group();
  patches: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>[] = [];

  constructor(scene: T.Scene, texture: T.Texture = footShadow()) {
    for (const color of colors) {
      const m = new T.Mesh(
        new T.PlaneGeometry(1, 1),
        new T.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.44,
          map: texture,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1
        })
      );
      m.rotation.x = -Math.PI / 2;
      this.patches.push(m);
      this.group.add(m);
    }
    scene.add(this.group);
  }

  // While waiting on the plaza, both boots stay planted in the rest
  // stance. Keep the occlusion underneath the soles as the rider turns.
  stand(actor: T.Group) {
    this.group.visible = actor.visible;
    if (!actor.visible) return;
    const a = actor.rotation.y,
      c = Math.cos(a),
      s = Math.sin(a);
    for (const [i, m] of this.patches.entries()) {
      const sign = i === 0 ? 0 : i === 1 ? 1 : -1;
      const x = sign * 0.124,
        z = sign * 0.046 - 0.061;
      m.visible = true;
      m.position.set(actor.position.x + c * x + s * z, actor.position.y, actor.position.z + c * z - s * x);
      m.rotation.set(-Math.PI / 2, 0, a - sign * 0.127, 'ZXY');
      m.material.opacity = i ? 0.94 : 0.52;
      m.scale.set(i ? 0.265 : 0.86, i ? 0.53 : 0.69, 1);
    }
  }

  follow(actor: T.Group, time: number) {
    this.group.visible = actor.visible;
    if (!actor.visible) return;
    for (const [i, m] of this.patches.entries()) {
      const a = actor.rotation.y;
      const sign = i === 0 ? 0 : i === 1 ? 1 : -1;
      const x = actor.position.x + sign * 0.131 * Math.cos(a),
        z = actor.position.z - sign * 0.131 * Math.sin(a);
      const c = groundAt(x, z, actor.position.y + 0.27, time, 0.04);
      const ydiff = c ? actor.position.y - c.y : 20;
      m.visible = !!c && ydiff < 1.84;
      if (!c || !m.visible) continue;
      const log = c.deck.form === 'log';
      const t = clamp(ydiff / 1.6);
      const f = 1 + t * 0.5;
      m.material.opacity = clamp((i ? 0.64 : 0.59) * (1 - t * 1.3));
      if (!i) m.scale.set(log ? 0.71 : 1.05 * f, 0.68 * f, 1);
      else m.scale.set(0.32 * f, 0.54 * f, 1);
      m.position.set(x, c.y + 0.025, z);
      const angle = log ? -Math.asin(clamp((x - c.deck.x) / LOG_R, -1, 1)) : 0;
      m.rotation.set(-Math.PI / 2 + c.slope * direction(c.deck.row), 0, angle, 'ZXY');
      if (!log && c.slope === 0) m.rotateZ(a);
    }
  }
}
