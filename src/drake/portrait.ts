import { Vector3, type PerspectiveCamera } from 'three';

import { landing } from '../scene/field';
import { clamp, damp, mix } from '../sim/course';
import type { Eyrie } from './index';

/** A short orbit in the presentation field. Reuse the live, breathing
 * dragon and its light, no duplicated model or second rendering context. */
export class DragonPortrait {
  secondary = false;
  private azimuth = -0.36;
  private elevation = 0.043;
  private zoom = 0.78;
  private az = this.azimuth;
  private pitch = this.elevation;
  private distance = this.zoom;
  private aim = new Vector3();
  private eye = new Vector3();

  reset(secondary = false) {
    this.secondary = secondary;
    this.az = this.azimuth = secondary ? 0.16 : -0.36;
    this.pitch = this.elevation = 0.043;
    this.distance = this.zoom = 0.78;
  }

  turn(dx: number, dy: number) {
    this.azimuth = clamp(this.azimuth + dx, -0.96, 1.17);
    this.elevation = clamp(this.elevation + dy, -0.184, 0.49);
  }

  toggle() {
    this.zoom = this.zoom > 0.43 ? 0 : 0.78;
    this.azimuth = clamp(this.azimuth, -0.49, 0.46);
    this.elevation = 0.045;
  }

  zoomBy(delta: number) {
    const before = this.close;
    this.zoom = clamp(this.zoom + delta);
    return this.close !== before;
  }

  get close() {
    return this.zoom > 0.43;
  }

  bind(area: HTMLElement, changed: () => void) {
    const contacts = new Map<number, { x: number; y: number }>();
    const spread = () => {
      const [p, q] = contacts.values();
      return Math.hypot(p.x - q.x, p.y - q.y);
    };
    const adjust = (delta: number) => {
      if (this.zoomBy(delta)) changed();
    };
    area.onpointerdown = e => {
      if (e.button !== 0 || contacts.size >= 2) return;
      contacts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      area.setPointerCapture(e.pointerId);
      area.classList.add('turning');
    };
    area.onpointermove = e => {
      const p = contacts.get(e.pointerId);
      if (!p) return;
      const d = Math.max(225, Math.min(area.clientWidth, area.clientHeight));
      const pinch = contacts.size === 2 ? spread() : 0;
      if (contacts.size === 1) this.turn(((p.x - e.clientX) * 2.6) / d, ((e.clientY - p.y) * 1.26) / d);
      p.x = e.clientX;
      p.y = e.clientY;
      if (pinch) adjust(((spread() - pinch) * 1.63) / d);
    };
    area.onlostpointercapture = e => {
      contacts.delete(e.pointerId);
      if (!contacts.size) area.classList.remove('turning');
    };
    area.onwheel = e => {
      e.preventDefault();
      adjust(-Math.sign(e.deltaY) * Math.min(0.14, Math.abs(e.deltaY) * 0.00276));
    };
  }

  frame(dt: number, dragons: Eyrie, camera: PerspectiveCamera, pad: { x: number; y: number }, reduced: boolean) {
    const d = (this.secondary && dragons.companion) || dragons.sentinel;
    const s = d.spec.scale,
      young = d.spec.name === 'Andarna',
      both = d.spec.name === 'Tairn';
    if (pad.x || pad.y) this.turn(pad.x * dt * 1.64, pad.y * dt);
    const a = reduced ? 1 : 1 - Math.exp(-dt * 17);
    this.az = mix(this.az, this.azimuth, a);
    this.pitch = mix(this.pitch, this.elevation, a);
    this.distance = reduced ? this.zoom : damp(this.distance, this.zoom, 11, dt);
    // Interpolate the optical axis from the sternum to the brow. At full
    // length constrain the camera to the open arc between the standards.
    const k = this.distance,
      u = clamp(k / 0.78),
      slim = clamp((1.22 - camera.aspect) / 0.78);
    const angular = clamp(this.az, -0.54 - 0.45 * u, 0.54 + 0.67 * u);
    const yaw = angular + d.group.rotation.y - 0.17 * u;
    const pitch = mix(0.067, this.pitch, u);
    const radius = s * mix(both ? 18.21 : 16.77, young ? 3.62 + slim * 0.91 : 4.34, k);
    const head = d.bones[d.head];
    head.updateWorldMatrix(true, false);
    this.eye.set(0, young ? 0.36 : 0.29, young ? 0.83 : 1.17).applyMatrix4(head.matrixWorld);
    if (both) this.aim.set(-1.74, 3.37 * s, 3.19 * s);
    else this.aim.set(0, 3.89 * s, 1.71 * s);
    this.aim.add(d.group.position);
    // A profile on a phone can put the snout beyond the edge of the
    // frame. Follow the head a little more closely in the narrow view.
    const centre = slim * (young ? 0.54 : both ? 0.04 : 0.35) * (1 - u);
    this.aim.x = mix(this.aim.x, this.eye.x, centre);
    this.aim.z = mix(this.aim.z, this.eye.z, centre);
    this.aim.lerp(this.eye, u);
    camera.position.setFromSphericalCoords(radius, Math.PI / 2 - pitch, yaw).add(this.aim);
    camera.position.y = Math.max(camera.position.y, d.group.position.y + s * 0.85);
    const fov = mix(both ? 53.2 : 49.7, 39.8, u) + slim * 21.8;
    // The two tall ramp standards come just behind the rider. Keep the
    // lens inside the arch and compensate for the shorter viewing distance.
    const stop = landing.z + 18.59;
    if (camera.position.z > stop) {
      const fraction = (stop - this.aim.z) / (camera.position.z - this.aim.z);
      camera.position.lerp(this.aim, 1 - fraction);
      camera.fov = (Math.atan(Math.tan((fov * Math.PI) / 360) / fraction) * 360) / Math.PI;
    } else camera.fov = fov;
    camera.lookAt(this.aim);
    if (camera.view?.enabled) camera.clearViewOffset();
    else camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
}
