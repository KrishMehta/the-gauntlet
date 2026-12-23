import * as T from 'three';

import { ArtSampler } from '../art';
import { V } from '../scene/kit';
import { mix, TAU } from '../sim/course';

export type Point3 = [number, number, number];
export type Ring = [number, number, number, number, number?];
export type Weight = number | [number, number, number] | { ids: number[]; amount: number[] };
export type Swatch = number | T.Color;
export type Tint = (t: number, phi: number, k: number) => Swatch;
export type Bind = (t: number, v: T.Vector3) => Weight;
export type Art = {
  hide: T.MeshStandardMaterial;
  horn: T.MeshStandardMaterial;
  sail: T.MeshStandardMaterial;
  fire: T.MeshBasicMaterial;
};
const X = V(1, 0, 0),
  Y = V(0, 1, 0),
  Z = V(0, 0, 1);
const color = new T.Color();

export function vec(p: Point3 | Ring) {
  return V(p[0], p[1], p[2]);
}

export function point(v: T.Vector3): Point3 {
  return [v.x, v.y, v.z];
}

/** Each anatomical section is lofted on a transported frame, with any blend
 * of two adjacent joints. Positions are authored in the animal's rest space. */
export class Shell {
  pos: number[] = [];
  color: number[] = [];
  bones: number[] = [];
  weights: number[] = [];
  uv: number[] = [];
  index: number[] = [];
  seams: [number, number][] = [];

  add(p: T.Vector3, c: Swatch, b: Weight, u: number, v: number) {
    this.pos.push(p.x, p.y, p.z);
    color.set(c);
    this.color.push(color.r, color.g, color.b);
    this.uv.push(u, v);
    if (typeof b === 'number') {
      this.bones.push(b, 0, 0, 0);
      this.weights.push(1, 0, 0, 0);
    } else if (!Array.isArray(b)) {
      this.bones.push(...b.ids);
      this.weights.push(...b.amount);
    } else {
      this.bones.push(b[0], b[1], 0, 0);
      this.weights.push(1 - b[2], b[2], 0, 0);
    }
    return this.pos.length / 3 - 1;
  }

  triangle(a: number, b: number, c: number) {
    this.index.push(a, b, c);
  }

  quad(a: number, b: number, c: number, d: number) {
    this.triangle(a, b, c);
    this.triangle(a, c, d);
  }

  sweep(
    path: Ring[],
    sideCount: number,
    tint: Swatch | Tint,
    binding: Weight | Bind,
    options: { sub?: number; scale?: number; axis?: T.Vector3; ridge?: number; shape?: number; twist?: number } = {}
  ) {
    const n = sideCount,
      step = options.sub ?? 1,
      m = (path.length - 1) * step,
      tile = options.scale ?? 0.6;
    const curve = new T.CatmullRomCurve3(path.map(vec), false, 'centripetal');
    let major = 0;
    for (const row of path) major = Math.max(major, row[3], row[4] ?? 0);
    const repeat = Math.max(1, Math.round(TAU * major * tile));
    let length = 0,
      previous: T.Vector3 | undefined;
    const first = curve.getTangent(0);
    const seed = options.axis ?? (Math.abs(first.y) > 0.88 ? Z : Y);
    let lateral = V().crossVectors(seed, first).normalize();
    if (lateral.lengthSq() < 0.9) lateral.crossVectors(X, first).normalize();
    const cross = V(),
      p = V(),
      dir = V();
    const warp = (n: number) => Math.sign(n) * Math.abs(n) ** (options.shape ?? 1);
    for (let i = 0; i <= m; i++) {
      const t = i / m,
        mid = curve.getPoint(t),
        k = Math.min(path.length - 2, Math.floor(t * (path.length - 1))),
        f = t * (path.length - 1) - k;
      if (previous) length += previous.distanceTo(mid);
      previous = mid;
      curve.getTangent(t, dir);
      cross.crossVectors(dir, lateral).normalize();
      lateral.crossVectors(cross, dir).normalize();
      const rx = mix(path[k][3], path[k + 1][3], f),
        ry = mix(path[k][4] ?? path[k][3], path[k + 1][4] ?? path[k + 1][3], f);
      let a = 0;
      for (let j = 0; j <= n; j++) {
        const u = j / n,
          th = TAU * u + (options.twist ?? 0) * t;
        const extra = 1 + (options.ridge ?? 0) * Math.sin(th * 6.0 + length * 2.2);
        p.copy(mid)
          .addScaledVector(lateral, warp(Math.sin(th)) * rx * extra)
          .addScaledVector(cross, warp(Math.cos(th)) * ry * extra);
        const ix = this.add(
          p,
          typeof tint === 'function' ? tint(t, th, k) : tint,
          typeof binding === 'function' ? binding(t, p) : binding,
          repeat * u,
          length * tile
        );
        if (!j) a = ix;
        if (i && j) this.quad(ix - n - 2, ix - 1, ix, ix - n - 1);
      }
      if (i === 0 || i === m)
        for (let k = 1; k < n - 1; k++) {
          if (!i) this.triangle(a, a + k, a + k + 1);
          else this.triangle(a, a + k + 1, a + k);
        }
      this.seams.push([a, a + n]);
    }
  }

  ellipsoid(mid: Point3, r: Point3, bone: Weight, tint: Swatch, detail = 10, angle: Point3 = [0, 0, 0], pow = 0.9) {
    const p = V(),
      rot = new T.Quaternion().setFromEuler(new T.Euler(...angle));
    const across = detail,
      along = Math.ceil(detail * 0.66);
    const warp = (x: number) => Math.sign(x) * Math.pow(Math.abs(x), pow);
    for (let i = 0; i <= along; i++) {
      const a = (i / along - 0.5) * Math.PI;
      let start = 0;
      for (let j = 0; j <= across; j++) {
        const th = (TAU * j) / across;
        p.set(
          warp(Math.sin(th) * Math.cos(a)) * r[0],
          warp(Math.sin(a)) * r[1],
          warp(Math.cos(th) * Math.cos(a)) * r[2]
        ).applyQuaternion(rot);
        p.x += mid[0];
        p.y += mid[1];
        p.z += mid[2];
        const ix = this.add(
          p,
          tint,
          bone,
          (j / across) * Math.max(0.18, TAU * r[0] * 0.57),
          (i / along) * Math.max(0.17, r[1] * 2.14)
        );
        if (j === 0) start = ix;
        if (i && j) this.quad(ix - across - 2, ix - across - 1, ix, ix - 1);
      }
      this.seams.push([start, start + across]);
    }
  }

  mesh(mat: T.Material, skeleton: T.Skeleton, cast = true) {
    const geom = new T.BufferGeometry();
    geom.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3));
    geom.setAttribute('color', new T.Float32BufferAttribute(this.color, 3));
    geom.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2));
    geom.setAttribute('skinIndex', new T.Uint16BufferAttribute(this.bones, 4));
    geom.setAttribute('skinWeight', new T.Float32BufferAttribute(this.weights, 4));
    geom.setIndex(this.index);
    geom.computeVertexNormals();
    const normals = geom.attributes.normal as T.BufferAttribute;
    const v = V(),
      w = V();
    for (const [a, b] of this.seams) {
      v.fromBufferAttribute(normals, a).add(w.fromBufferAttribute(normals, b)).normalize();
      normals.setXYZ(a, v.x, v.y, v.z);
      normals.setXYZ(b, v.x, v.y, v.z);
    }
    const mesh = new T.SkinnedMesh(geom, mat);
    mesh.bind(skeleton, new T.Matrix4());
    mesh.boundingSphere = new T.Sphere(V(), 22);
    mesh.receiveShadow = mesh.castShadow = cast;
    return mesh;
  }
}

export class Armature {
  bones: T.Bone[] = [];
  points: T.Vector3[] = [];

  add(at: Point3, parent = -1, name = '') {
    const bone = new T.Bone();
    bone.name = name;
    bone.position.set(...at);
    this.points.push(bone.position.clone());
    if (parent >= 0) {
      bone.position.sub(this.points[parent]);
      this.bones[parent].add(bone);
    }
    this.bones.push(bone);
    return this.bones.length - 1;
  }
}

export async function paints(detailed: boolean): Promise<Art> {
  const loader = new ArtSampler();
  const channel = async (name: string, normal: boolean) => {
    const tex = await loader.loadAsync(import.meta.env.BASE_URL + 'drake/' + name + (normal ? '-n' : '') + '.webp');
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    if (!normal) tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  };
  const [scale, relief, wing, ribs] = await Promise.all([
    channel('scales', false),
    channel('scales', true),
    channel('membrane', false),
    channel('membrane', true)
  ]);
  const hide = new T.MeshStandardMaterial({
    map: scale,
    normalMap: relief,
    vertexColors: true,
    roughness: 0.366,
    metalness: 0.176,
    normalScale: new T.Vector2(1.01, 1.01)
  });
  const horn = new T.MeshStandardMaterial({
    map: wing,
    normalMap: ribs,
    vertexColors: true,
    roughness: 0.372,
    metalness: 0.133,
    normalScale: new T.Vector2(0.351, 0.351)
  });
  const sail = new T.MeshStandardMaterial({
    map: wing,
    normalMap: ribs,
    vertexColors: true,
    roughness: 0.623,
    metalness: 0.02,
    side: T.DoubleSide,
    normalScale: new T.Vector2(0.66, 0.66)
  });
  const fire = new T.MeshBasicMaterial({ vertexColors: true });
  // Scale tips reflect the sky while pigment and roughness collect in the
  // furrows. Sample in bind space to keep the mottling fixed on flexing skin.
  for (const mat of [hide, horn, sail]) {
    mat.customProgramCacheKey = () => (mat === sail ? 'flight-skin' : mat === hide ? 'scutes' : 'keratin');
    mat.onBeforeCompile = shader => {
      shader.vertexShader =
        'varying vec3 resting;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n resting=position;');
      shader.fragmentShader =
        'varying vec3 resting;\n' +
        shader.fragmentShader
          .replace(
            '#include <color_fragment>',
            `
         #include <color_fragment>
         float openScale=smoothstep(.17,.87,sampledDiffuseColor.g);
         vec2 details=resting.xy+vec2(.59,.37)*resting.z;
         vec3 stain=texture2D(map,details*.046).rgb;
         float grain=texture2D(map,details*1.763).g;
         float occlusion=.499+stain.g*.491+.148*grain;
         occlusion*=.73+.27*openScale;
         // Mottled pigment under the scales, a little sooty near the roots.
         float tone=mix(.8,1.16,smoothstep(.22,.81,stain.g*.68+grain*.32));
         occlusion*=tone;
         float y=dot(diffuseColor.rgb,vec3(.26,.586,.154));
         diffuseColor.rgb=mix(diffuseColor.rgb,vec3(y),.146)*occlusion;
         diffuseColor.rgb*=vec3(.978,.956,.972)+.07*stain;
       `
          )
          .replace(
            '#include <roughnessmap_fragment>',
            `
         #include <roughnessmap_fragment>
         roughnessFactor=clamp(roughnessFactor+.29*(.7-openScale)+.139*(.66-grain),.218,.88);
         ${
           mat === hide
             ? `
         // Broaden the highlight over the long, narrow leading edges.
         float wingBone=smoothstep(1.8,3.8,abs(resting.x))*smoothstep(2.6,3.3,resting.y);
         roughnessFactor=max(roughnessFactor,.57*wingBone);
         `
             : ''
         }
       `
          )
          .replace(
            '#include <opaque_fragment>',
            `
         vec3 sunRay=normalize(mat3(viewMatrix)*vec3(.76,.233,-.54));
         float silhouette=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.2);
         float skyLight=clamp(dot(normal,mat3(viewMatrix)*vec3(-.61,.75,.21)),0.,1.);
         float rimSun=pow(max(0.,dot(normal,sunRay)),3.);
         ${mat === hide ? 'rimSun*=1.-.77*wingBone;' : ''}
         outgoingLight+=silhouette*(.31+.69*openScale)*
           (vec3(.038,.059,.091)*skyLight+vec3(.49,.312,.18)*rimSun);
         ${
           mat === sail
             ? `
         // The membrane scatters the evening light between its ribs.
         float through=pow(max(0.,-dot(normal,sunRay)),1.26);
         outgoingLight+=diffuseColor.rgb*(.032+1.21*through)*vec3(1.,.876,.731);
         `
             : ''
         }
         // A little extra mountain haze separates the far patrol from the
         // nearer passes. Keep the colour and contrast of the close beast.
         float mist=smoothstep(73.,257.,length(vViewPosition));
         float towardSun=max(0.,dot(-normalize(vViewPosition),sunRay));
         vec3 veil=mix(vec3(.137,.168,.225),vec3(.528,.41,.334),pow(towardSun,6.));
         outgoingLight=mix(outgoingLight,veil,.372*mist);
         #include <opaque_fragment>
       `
          );
    };
  }
  return { hide, horn, sail, fire };
}
