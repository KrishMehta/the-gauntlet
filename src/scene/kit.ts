import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

import { artBuffer } from '../art';
import { partition } from './cull';
import { TieredTextures } from '../textures';

export const A = Math.PI / 2;
export const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
export const GOLD = 0xe3b568;
export const random =
  (seed = 384) =>
  () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
export const content = (key: string) => import.meta.env.BASE_URL + 'materials/' + key;
export const surfaceNames = [
  'grass',
  'timber',
  'bark',
  'granite',
  'cobble',
  'forge',
  'schist',
  'stone',
  'strata',
  'grit',
  'outcrop',
  'fault',
  'boulder',
  'fern'
] as const;
export type Skin = (typeof surfaceNames)[number];
export type Scan = 'outcrop' | 'fault' | 'boulder' | 'fern';
export type Swatch = Skin | 'brass' | 'iron' | 'rope' | 'paint' | 'dark' | 'ember' | 'leaf';
export type Paint = Record<Swatch, T.MeshStandardMaterial>;
export type Kit = { mat: Paint; scans: Record<Scan, T.BufferGeometry>; textures: TieredTextures };
const up = V(0, 1, 0);

/** Project tileable rock grain along the three principal axes. Scanned geometry
 * keeps its veins after simplification, even where a UV island has collapsed. */
function mineral(material: T.MeshStandardMaterial, freq: number) {
  material.customProgramCacheKey = () => 'mineral-v1';
  material.onBeforeCompile = shader => {
    shader.uniforms.grainScale = { value: freq };
    const vary = 'varying vec3 vRidge;varying vec3 vStoneNormal;\n';
    shader.vertexShader =
      vary +
      'uniform float grainScale;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      vRidge=(modelMatrix*vec4(position,1.)).xyz*grainScale;
      vStoneNormal=mat3(modelMatrix)*normal;
    `
      );
    shader.fragmentShader =
      vary +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
      vec3 stonePlane=normalize(vStoneNormal);
      vec3 weights=stonePlane*stonePlane;
      weights*=weights;
      weights/=max(dot(weights,vec3(1.)),.00001);
      vec3 detail=texture2D(map,vRidge.zy).rgb*weights.x+
        texture2D(map,vRidge.xz).rgb*weights.y+
        texture2D(map,vRidge.xy).rgb*weights.z;
      diffuseColor.rgb*=detail;
    `
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
      vec2 tx=texture2D(normalMap,vRidge.zy).rg*2.-1.;
      vec2 ty=texture2D(normalMap,vRidge.xz).rg*2.-1.;
      vec2 tz=texture2D(normalMap,vRidge.xy).rg*2.-1.;
      vec3 shift=vec3(0.,tx.y,tx.x)*weights.x+vec3(ty.x,0.,ty.y)*weights.y+vec3(tz.xy,0.)*weights.z;
      normal=normalize(normal+mat3(viewMatrix)*shift*.7);
    `
        );
  };
}

/** Host rock and exposed joints share a continuous projection, including
 * the areas where the wall turns on itself or forms a horizontal lip. */
function gneiss(material: T.MeshStandardMaterial, schist: T.MeshStandardMaterial) {
  material.name = 'Foliated gneiss';
  material.customProgramCacheKey = () => 'gneiss';
  material.onBeforeCompile = shader => {
    shader.uniforms.mica = { value: schist.map };
    shader.uniforms.cleavage = { value: schist.normalMap };
    const vary = 'varying vec3 vRock;varying vec3 vRockNormal;\n';
    shader.vertexShader =
      vary +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
     #include <begin_vertex>
     vRock=(modelMatrix*vec4(position,1.)).xyz;
     vRockNormal=mat3(modelMatrix)*normal;
     // Deform texture coordinates, keeping the deformation low-frequency
     // so a projecting fragment and its root have the same pattern.
     vRock+=vec3(.6,.52,.85)*sin(vRock.yzx*.37+vRock.zxy*.19);
     vRock+=vec3(.45,.33,.58)*sin(vRock.zxy*.72-vRock.xyz*.16);
   `
      );
    shader.fragmentShader =
      vary +
      'uniform sampler2D mica;uniform sampler2D cleavage;\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
     vec3 n=normalize(vRockNormal);
     vec3 w=n*n;
     w*=w;
     w/=max(w.x+w.y+w.z,.0001);
     vec2 bed=vec2(vRock.z*.927-vRock.y*.23,vRock.y*.8-vRock.x*.42+vRock.z*.24);
     vec2 strata=bed*vec2(.127,.202);
     vec3 plate=texture2D(cleavage,strata).xyz*2.-1.;
     vec2 seam=vec2(vRock.y*.043-vRock.x*.022,-vRock.x*.034);
     vec3 mineral=texture2D(mica,strata).rgb;
     vec2 west=mat2(.966,.259,-.259,.966)*vRock.zy*vec2(.139,.196)+seam;
     vec2 top=mat2(.975,-.22,.22,.975)*vRock.zx*vec2(.114,.197)+seam;
     vec2 side=mat2(.807,.59,-.59,.807)*vRock.xy*vec2(.135,.188)+seam;
     vec3 detail=texture2D(map,west).rgb*w.x+texture2D(map,top).rgb*w.y+texture2D(map,side).rgb*w.z;
     float luma=dot(detail,vec3(.28,.53,.19));
     vec3 host=mix(detail,vec3(luma),.54);
     float fracture=smoothstep(.007,.056,luma);
     float fleck=clamp(dot(mineral,vec3(.26,.53,.21))*4.-.16,-.14,.81);
     host*=vec3(1.036,1.14,1.31)*(.58+fracture*.85+fleck*.63)*(.65+.44*plate.z);
     float quartz=clamp((mineral.g-mineral.r)*16.+.24,0.,1.);
     host*=mix(vec3(1.),vec3(.93,1.14,1.07),quartz);
     diffuseColor.rgb*=max(host,vec3(.001));
   `
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
     vec2 tx=texture2D(normalMap,west).rg*2.-1.;
     vec2 ty=texture2D(normalMap,top).rg*2.-1.;
     vec2 tz=texture2D(normalMap,side).rg*2.-1.;
     vec3 shift=vec3(0.,tx.y,tx.x)*w.x+vec3(ty.y,0.,ty.x)*w.y+vec3(tz.xy,0.)*w.z;
     vec2 surface=plate.xy*1.02;
     shift+=vec3(-surface.y*.42,surface.y*.8-surface.x*.23,surface.x*.927+surface.y*.24);
     shift-=dot(n,shift)*n;
     vec3 eye=normalize(vViewPosition);
     float slope=abs(dot(eye,normal));
     vec3 crag=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
     float edge=smoothstep(.07,.55,1.-dot(crag,normal));
     normal=normalize(mix(normal,crag,.07+.23*edge)+mat3(viewMatrix)*shift*(.67+smoothstep(.0,.9,slope)*.51));
     normal=normalize(normal+eye*max(.13-dot(normal,eye),0.));
   `
        );
  };
}

async function unpack(name: Scan | 'pebble') {
  const raw = await artBuffer(content(name + '.bin'));
  const [count, length] = new Uint32Array(raw, 0, 2),
    extent = new Float32Array(raw, 8, 3);
  const data = new Int16Array(raw, 24, count * 8);
  const pos = new Float32Array(count * 3),
    nrm = new Float32Array(count * 3),
    uv = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    for (let j = 0; j < 3; j++) {
      pos[i * 3 + j] = data[i * 8 + j] / 62000;
      nrm[i * 3 + j] = (data[i * 8 + 3 + j] / 30000) * extent[j];
    }
    for (let j = 0; j < 2; j++) uv[2 * i + j] = data[i * 8 + 6 + j] / 32000 + 0.5;
  }
  const g = new T.BufferGeometry();
  g.setIndex(new T.BufferAttribute(new Uint16Array(raw, 24 + count * 16, length), 1));
  g.setAttribute('position', new T.BufferAttribute(pos, 3));
  g.setAttribute('normal', new T.BufferAttribute(nrm, 3));
  g.setAttribute('uv', new T.BufferAttribute(uv, 2));
  g.normalizeNormals();
  return g;
}

export async function loadKit(anisotropy: number, progress: (n: number) => void, quality: number): Promise<Kit> {
  const loader = new TieredTextures(quality);
  const mat = {} as Paint,
    scans = {} as Kit['scans'];
  let loaded = 0;
  const get = async (name: Skin, normal = false) => {
    const t = await loader.loadAsync(content(name + (normal ? '-n' : '') + '.webp'));
    if (!normal) t.colorSpace = T.SRGBColorSpace;
    if (['fault', 'outcrop', 'fern', 'boulder'].includes(name)) t.flipY = false;
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.anisotropy = anisotropy;
    t.name = name;
    progress(++loaded / (surfaceNames.length * 2 - 3));
    return t;
  };
  const make = (opt: T.MeshStandardMaterialParameters) =>
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.89, ...opt });
  await Promise.all([
    ...(['outcrop', 'fault', 'fern', 'boulder'] as const).map(async n => {
      scans[n] = await unpack(n);
    }),
    ...surfaceNames
      .filter(n => n !== 'boulder')
      .map(async n => {
        const [map, normalMap] = await Promise.all([get(n), n === 'fern' ? null : get(n, true)]);
        const strength = n === 'strata' ? 0.86 : n === 'bark' ? 0.56 : n === 'cobble' ? 0.72 : 0.7;
        mat[n] = make({ map, normalMap, normalScale: new T.Vector2(strength, strength) });
        mat[n].name = n;
      })
  ]);
  scans.boulder.userData.pebble = await unpack('pebble');
  mat.boulder = mat.schist.clone();
  mat.boulder.name = 'Boulder';
  mineral(mat.boulder, 0.52);
  gneiss(mat.strata, mat.schist);
  mat.fern.side = T.DoubleSide;
  mat.brass = make({
    color: 0xffdb95,
    metalness: 0.71,
    roughness: 0.4,
    map: mat.forge.map,
    normalMap: mat.forge.normalMap
  });
  mat.iron = make({
    color: 0x8e8681,
    metalness: 0.69,
    roughness: 0.49,
    map: mat.forge.map,
    normalMap: mat.forge.normalMap
  });
  mat.forge.metalness = 0.57;
  mat.forge.roughness = 0.51;
  mat.forge.color.set(0x887e76);
  mat.rope = make({ color: 0xdac2a3, roughness: 0.96, map: mat.timber.map, normalMap: mat.bark.normalMap });
  mat.dark = make({ color: 0x211e1c });
  mat.paint = make({ color: 0xe4c380, roughness: 0.72 });
  mat.ember = make({ color: 0xffbc54, emissive: 0xff6009, emissiveIntensity: 4 });
  mat.leaf = make({ side: T.DoubleSide, roughness: 0.94 });
  return { mat, scans, textures: loader };
}

export type XYZ = [number, number, number];
type Buffer = { pos: number[]; nrm: number[]; uv: number[]; colors: number[]; index: number[] };
const m = new T.Matrix4(),
  nm = new T.Matrix3(),
  v = V(),
  normal = V(),
  color = new T.Color();
const q = new T.Quaternion(),
  rot = new T.Euler();
// A one-segment RoundedBoxGeometry expands a 3×3 grid on each face into
// triangle corners. Restore its original indices, preserving every UV seam.
const roundedIndex = new T.BoxGeometry(1, 1, 1, 3, 3, 3).index!;
const roundedSource = new Uint16Array(6 * 4 * 4);
for (let i = 0; i < roundedIndex.count; i++) roundedSource[roundedIndex.getX(i)] = i;
const cube = new T.BoxGeometry();
const cylinders = new Map<number, T.CylinderGeometry>();
const vec = (p: XYZ) => V(p[0], p[1], p[2]);
const scale = [1, 1, 1] as XYZ;
export const directionQ = (a: XYZ, b: XYZ) => new T.Quaternion().setFromUnitVectors(up, vec(b).sub(vec(a)).normalize());

/** Combine the visible carpentry into indexed draw calls by material and spatial cell. */
export class Batch {
  streams = new Map<Swatch, Buffer>();

  put(
    geo: T.BufferGeometry,
    name: Swatch,
    center: XYZ = [0, 0, 0],
    size: XYZ = scale,
    angle: XYZ | T.Quaternion = [0, 0, 0],
    tint: number | T.Color = 0xffffff,
    tex?: [number, number, number?, number?]
  ) {
    if (name === 'boulder' && Math.max(...size) < 0.78 && geo.userData.pebble) geo = geo.userData.pebble;
    let b = this.streams.get(name);
    if (!b) {
      b = { pos: [], nrm: [], uv: [], colors: [], index: [] };
      this.streams.set(name, b);
    }
    const offset = b.pos.length / 3;
    m.compose(vec(center), angle instanceof T.Quaternion ? angle : q.setFromEuler(rot.set(...angle)), vec(size));
    nm.getNormalMatrix(m);
    const attr = geo.attributes,
      p = attr.position,
      n = attr.normal,
      uv = attr.uv,
      vc = attr.color;
    color.set(tint);
    const rounded = geo instanceof RoundedBoxGeometry && !geo.index && p.count === roundedIndex.count;
    const count = rounded ? roundedSource.length : p.count;
    for (let j = 0; j < count; j++) {
      const i = rounded ? roundedSource[j] : j;
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      normal.fromBufferAttribute(n, i).applyNormalMatrix(nm);
      b.pos.push(v.x, v.y, v.z);
      b.nrm.push(normal.x, normal.y, normal.z);
      const u = uv?.getX(i) ?? v.x,
        t = uv?.getY(i) ?? v.z;
      b.uv.push(tex ? u * tex[0] + (tex[2] ?? 0) : u, tex ? t * tex[1] + (tex[3] ?? 0) : t);
      b.colors.push(color.r * (vc?.getX(i) ?? 1), color.g * (vc?.getY(i) ?? 1), color.b * (vc?.getZ(i) ?? 1));
    }
    const index = rounded ? roundedIndex : geo.index;
    if (index) {
      for (let i = 0; i < index.count; i++) b.index.push(index.getX(i) + offset);
    } else for (let i = 0; i < count; i++) b.index.push(offset + i);
    return this;
  }

  box(
    name: Swatch,
    c: XYZ,
    size: XYZ,
    bevel = 0,
    tint = 0xffffff,
    angle: XYZ | T.Quaternion = [0, 0, 0],
    tex?: [number, number, number?, number?]
  ) {
    const g = bevel ? new RoundedBoxGeometry(...size, 1, bevel) : cube;
    this.put(g, name, c, bevel ? scale : size, angle, tint, tex);
    if (bevel) g.dispose();
    return this;
  }

  beam(name: Swatch, a: XYZ, b: XYZ, w: number, h = w, bevel = 0.012, tint = 0xffffff) {
    const l = vec(a).distanceTo(vec(b));
    return this.box(
      name,
      [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5],
      [w, l, h],
      bevel,
      tint,
      directionQ(a, b),
      [w * 1.23, l * 0.65, (a[0] * 3.4) % 1, (b[1] * 0.5) % 1]
    );
  }

  rod(name: Swatch, a: XYZ, b: XYZ, r: number, n = 12, tint = 0xffffff, ratio = 1) {
    if (!cylinders.has(n)) cylinders.set(n, new T.CylinderGeometry(1, 1, 1, n));
    const geom = ratio === 1 ? cylinders.get(n)! : new T.CylinderGeometry(ratio, 1, 1, n);
    const l = vec(a).distanceTo(vec(b));
    this.put(geom, name, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], [r, l, r], directionQ(a, b), tint, [
      r * Math.PI * 1.7,
      l * 0.7
    ]);
    if (ratio !== 1) geom.dispose();
    return this;
  }

  hoop(
    name: Swatch,
    c: XYZ,
    r: number,
    wire: number,
    angle: XYZ | T.Quaternion = [0, 0, 0],
    major = 24,
    minor = 6,
    tint = 0xffffff,
    span = Math.PI * 2
  ) {
    const g = new T.TorusGeometry(r, wire, minor, major, span);
    this.put(g, name, c, scale, angle, tint);
    g.dispose();
    return this;
  }

  chain(a: XYZ, b: XYZ, s = 0.06, bronze = false) {
    const axis = vec(b).sub(vec(a)),
      len = axis.length();
    const count = Math.ceil(len / (s * 2.45)),
      mag = len / count;
    const shape = new T.TorusGeometry(s, s * 0.29, 5, 10);
    const orient = directionQ(a, b);
    const at = vec(a);
    for (let i = 0; i < count; i++) {
      v.copy(at).addScaledVector(axis, (i + 0.5) / count);
      const quat = orient.clone().multiply(new T.Quaternion().setFromAxisAngle(up, Math.PI * 0.25 + i * A));
      this.put(shape, bronze && i % 7 === 0 ? 'brass' : 'iron', [v.x, v.y, v.z], [1, mag / (s * 1.68), 1], quat);
    }
    shape.dispose();
    return this;
  }

  bake(kit: Kit, parent: T.Object3D, cast = true, receive = true) {
    const meshes: T.Mesh[] = [];
    for (const [name, b] of this.streams) {
      const g = new T.BufferGeometry();
      g.setIndex(b.index);
      g.setAttribute('position', new T.Float32BufferAttribute(b.pos, 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(b.nrm, 3));
      g.setAttribute('uv', new T.Float32BufferAttribute(b.uv, 2));
      g.setAttribute('color', new T.Float32BufferAttribute(b.colors, 3));
      g.computeBoundingSphere();
      const mesh = new T.Mesh(g, kit.mat[name]);
      mesh.name = name;
      mesh.castShadow = cast;
      mesh.receiveShadow = receive;
      for (const part of partition(mesh)) {
        parent.add(part);
        meshes.push(part);
      }
    }
    this.streams.clear();
    return meshes;
  }
}
