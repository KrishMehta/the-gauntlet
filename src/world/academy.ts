import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  ShaderMaterial,
  Uint8BufferAttribute
} from 'three';
import { gunzipSync } from 'three/addons/libs/fflate.module.js';

import { artBuffer } from '../art';
import { asset, atmosphere, finish, sampler } from './atmosphere';

// The bake stores the compact per-face topology separately from position,
// illumination and tiled coordinates. The frame loop only moves the pennants.
function decode(bytes: Uint8Array) {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let cursor = 0;
  function count() {
    const v = data.getUint32(cursor, true);
    cursor += 4;
    return v;
  }
  const chunks = count();
  if (chunks !== 3) throw new Error('Invalid number of academy precincts');
  const facades = Array.from({ length: chunks }, () => {
    const faceCount = count(),
      n = count(),
      triangles = count();
    if (cursor + faceCount + 13 * n > data.byteLength || triangles > 2 * faceCount) {
      throw new Error('Incomplete academy geometry');
    }
    const styles = bytes.subarray(cursor, cursor + faceCount);
    cursor += faceCount;
    const rgb = new Uint8Array(n * 3);
    for (let c = 0; c < 3; c++) for (let i = 0; i < n; i++) rgb[i * 3 + c] = bytes[cursor++];
    const xyz = new Float32Array(n * 3),
      tex = new Float32Array(n * 4);
    for (let c = 0; c < 5; c++) {
      let value = 0;
      for (let i = 0; i < n; i++) {
        value = ((value + data.getInt16(cursor, true)) << 16) >> 16;
        cursor += 2;
        if (c < 3) xyz[3 * i + c] = value / 64;
        else tex[4 * i + c - 3] = value / 128;
      }
    }
    const index = n < 65536 ? new Uint16Array(triangles * 3) : new Uint32Array(triangles * 3);
    let vertex = 0,
      start = 0,
      low = 0;
    for (const style of styles) {
      const corners = style & 16 ? 4 : 3;
      for (let i = 0; i < corners; i++) {
        tex[4 * (vertex + i) + 2] = style & 15;
        tex[4 * (vertex + i) + 3] = ((vertex * 1103515245) % 987) / 987;
      }
      index[start++] = vertex;
      index[start++] = vertex + 1;
      index[start++] = vertex + 2;
      if (corners === 4) {
        index[start++] = vertex;
        index[start++] = vertex + 2;
        index[start++] = vertex + 3;
      }
      vertex += corners;
      if (!(style & 32)) low = start;
    }
    if (vertex !== n || start !== index.length) throw new Error('Invalid academy topology');
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(xyz, 3));
    geometry.setAttribute('tile', new Float32BufferAttribute(tex, 4));
    geometry.setAttribute('radiance', new Uint8BufferAttribute(rgb, 3, true));
    geometry.setIndex(new BufferAttribute(index, 1));
    geometry.computeBoundingSphere();
    geometry.userData.low = low;
    return geometry;
  });
  const sockets = count();
  if (cursor + 6 * sockets !== data.byteLength) throw new Error('Incomplete chimney locations');
  const chimneys = Array.from({ length: sockets }, () => {
    const p = [
      data.getInt16(cursor, true) / 32,
      data.getInt16(cursor + 2, true) / 32,
      data.getInt16(cursor + 4, true) / 32
    ] as const;
    cursor += 6;
    return p;
  });
  return { facades, chimneys };
}

export async function academy(weatherTime: { value: number }, quality: number) {
  const group = new Group();
  group.name = 'The citadel';
  const [{ facades, chimneys }, stonework] = await Promise.all([
    artBuffer(asset('academy.bin')).then(data => decode(gunzipSync(new Uint8Array(data)))),
    sampler.loadAsync(asset('stonework.webp'))
  ]);
  stonework.anisotropy = 4;
  const material = new ShaderMaterial({
    uniforms: { weatherTime, stonework: { value: stonework } },
    side: DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec4 tile;
      attribute vec3 radiance;
      uniform float weatherTime;
      varying vec3 vWorld,vLight;
      varying vec4 vTile;
      void main() {
        vTile=tile;
        vLight=radiance*radiance*2.75;
        vWorld=position;
        if (tile.z==7.) {
          float curl=sin(weatherTime*3.65-position.x*1.56+position.z*.41+tile.y*1.3);
          vWorld+=vec3(.15,.21,.52)*curl*tile.x;
        }
        gl_Position = projectionMatrix*viewMatrix*vec4(vWorld,1.);
      }
    `,
    fragmentShader: /* glsl */ `
      ${atmosphere}
      uniform sampler2D stonework;
      varying vec3 vWorld,vLight;
      varying vec4 vTile;
      void main() {
        float slot=floor(vTile.z+.5);
        vec2 cell=vec2(mod(slot,4.),3.-floor(slot/4.));
        vec2 uv=(cell+.046875+.90625*fract(vTile.xy))*.25;
        vec2 dx=dFdx(vTile.xy)*.2265625;
        vec2 dy=dFdy(vTile.xy)*.2265625;
        vec4 finishMap=textureGrad(stonework,uv,dx,dy);
        vec3 surface=pow(finishMap.rgb,vec3(2.2));
        // Each room is stable in world space. Only a few catch the last
        // daylight or have a lamp burning behind the tracery.
        float room=fract(dot(floor(vTile.xy),vec2(.42981,.36731)) + vTile.w);
        float lamp=slot==12. ? .235 : smoothstep(.71,.98,room);
        vec3 candle=vec3(.64,.213,.044)*(1.-finishMap.a)*lamp;
        vec3 color=surface*vLight*(.92+.15*vTile.w)+candle;
        if (slot==10.) color += vec3(.112,.056,.014);
        // Grazing reflections on rain-wet slate. The baked radiance
        // attenuates the sheen where the roof falls into shadow.
        vec3 n=normalize(cross(dFdx(vWorld),dFdy(vWorld)));
        if (slot==5. || slot==13. || slot==9.) {
          vec3 eye=normalize(cameraPosition-vWorld);
          float rim=pow(1.-clamp(dot(n,eye),0.,1.),2.);
          vec3 h=normalize(sun+eye);
          float light=pow(max(0.,dot(n,h)),14.);
          float open=smoothstep(.09,.59,vLight.b);
          color+=vec3(.027,.049,.067)*rim*open;
          color+=vec3(.104,.051,.019)*light*open*(.78+finishMap.g);
        }
        float reach=length(vWorld-cameraPosition);
        vec3 veil = vec3(.117,.167,.236) + beam * .184 *
          pow(max(0.,dot(normalize(vWorld-cameraPosition),sun)),7.);
        float weight = smoothstep(122.,610.,reach)*.24 + .035;
        gl_FragColor = vec4(mix(aerialPerspective(color,vWorld),veil,weight),1.);
        ${finish}
      }
    `
  });
  facades.forEach((geometry, i) => {
    const precinct = new Mesh(geometry, material);
    precinct.renderOrder = 92;
    precinct.name = ['The lantern keep', 'Outer wards', 'Southern march'][i];
    group.add(precinct);
  });
  function setQuality(q: number) {
    for (const g of facades) g.setDrawRange(0, q === 0 ? g.userData.low : g.index!.count);
  }
  setQuality(quality);
  return {
    group,
    chimneys,
    setQuality,
    dispose() {
      stonework.dispose();
    }
  };
}
