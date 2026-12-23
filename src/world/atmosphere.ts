import { BackSide, BoxGeometry, Mesh, RepeatWrapping, ShaderMaterial, type Texture } from 'three';

import { ArtSampler } from '../art';

export const asset = (name: string) => import.meta.env.BASE_URL + 'world/' + name;
export const sampler = new ArtSampler();

export const atmosphere = /* glsl */ `
  const vec3 sun = normalize(vec3(.76, .233, -.54));
  const vec3 beam = vec3(1., .46, .137);
  const vec3 silver = vec3(.133, .209, .300);
  const float pi = 3.14159265359;
  const float tau = 6.28318530718;
  uniform float weatherTime;

  vec3 airLight(vec3 dir) {
    float facing = max(0., dot(dir, sun));
    float forward = pow(facing, 7.);
    return silver * (.86 + .14 * facing)
      + beam * (.027 * facing + .23 * forward + .62 * pow(facing, 50.));
  }

  vec3 aerialPerspective(vec3 color, vec3 world) {
    vec3 view = world - cameraPosition;
    float reach = max(length(view), 1.);
    vec3 direction = view / reach;
    // Cooler air pools on the valley floor. Ridges sit in progressively
    // cleaner air, preserving the sunlit edges against the distant sky.
    float density = .00054 * exp(-.00266 * max(-275., world.y));
    density += .000052 * smoothstep(400., 1100., reach);
    float opacity = 1. - exp(-density * reach);
    vec3 tint = airLight(direction);
    tint *= mix(vec3(.60, .71, .82), vec3(1.), smoothstep(-340., 100., world.y));
    // Soft, angular shafts fan out from the gaps in the high clouds.
    vec3 right = vec3(.5792,0.,.8151);
    vec2 fan = vec2(dot(direction, right),dot(direction,cross(right,sun)));
    float d = length(fan);
    fan /= max(.001,d);
    float phase = dot(fan,vec2(1.,-.39))+.009*sin(weatherTime*.063);
    float bands = .48+.22*sin(phase*13.7)+.19*cos(phase*29.6)+.043*sin(phase*115.9);
    float rays = smoothstep(.25,.95,bands)*smoothstep(-.08,.33,-fan.y)
               * smoothstep(.65,.98,dot(direction,sun))*smoothstep(120.,690.,reach);
    return mix(color, tint, opacity) + beam * .049 * rays;
  }
`;

export const finish = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // Sub-LSB blue-noise-like interleaved grain limits banding in the haze.
  gl_FragColor.rgb += (fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711,.00584)))) - .5) / 255.;
`;

export const distantVertex = /* glsl */ `
  varying vec3 vWorld;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vWorld = (modelMatrix * vec4(position, 1.)).xyz;
    gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.);
  }
`;

export function sky(weatherTime: { value: number }, clouds: Texture) {
  clouds.wrapS = RepeatWrapping;
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: { weatherTime, clouds: { value: clouds } },
    vertexShader: /* glsl */ `
      varying vec3 vRay;
      void main() {
        vRay = position;
        gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.)).xyww;
      }
    `,
    fragmentShader: /* glsl */ `
      ${atmosphere}
      uniform sampler2D clouds;
      varying vec3 vRay;
      void main() {
        vec3 ray = normalize(vRay);
        float elevation = max(ray.y, 0.);
        float facing = max(dot(ray, sun), 0.);
        float horizon = exp(-4.7 * elevation);
        float sunRadius = length(sun-ray);
        float dusk = exp(-sunRadius*2.45);
        vec3 clear = mix(vec3(.016,.051,.10), vec3(.34,.46,.61), horizon);
        clear += vec3(.016,.030,.055) * (1. - elevation);
        clear += beam * (.33 * exp(-elevation*6.6) + .48*dusk + .58*pow(facing,27.));
        clear += vec3(.88,.48,.16) * (1.1*exp(-19.*sunRadius) + 4.*exp(-112.*sunRadius));

        // Advection in the horizontal plane, with parallax between the
        // cloud base and the high portions of the celestial vault.
        vec2 wind = vec2(.67, -.38) * sin(weatherTime * .00143);
        vec3 s = normalize(ray - vec3(wind.x, 0., wind.y) * (.085 + elevation));
        vec2 vault = vec2(.5 + atan(s.x, -s.z) / tau, asin(clamp(s.y,0.,1.)) * 2. / pi);
        vec2 dx = dFdx(vault), dy = dFdy(vault);
        dx.x -= floor(dx.x + .5);
        dy.x -= floor(dy.x + .5);
        vec3 volume = textureGrad(clouds, vault, dx, dy).rgb;
        float cover = smoothstep(.025, .11, elevation);
        volume *= cover;
        vec3 volumeLight = vec3(.099, .184, .308) * volume.g
          + vec3(1.48,.673,.263) * volume.r * (1. + 1.8 * pow(facing, 25.));
        volumeLight += vec3(.56,.221,.086) * volume.b * pow(facing,11.);
        volumeLight = mix(volumeLight, clear * volume.b, horizon * .71);
        vec3 radiance = clear * (1. - volume.b) + volumeLight;
        float transmission = 1. - .72 * volume.b;
        radiance += vec3(2.8,1.22,.23) * exp(-sunRadius*11.) * transmission;
        radiance += vec3(9.,7.,4.) * smoothstep(.999884,.999912,facing) * transmission;
        gl_FragColor = vec4(radiance, 1.);
        ${finish}
      }
    `
  });
  const vault = new Mesh(new BoxGeometry(2, 2, 2), material);
  vault.name = 'Sun and upper cloud vault';
  vault.frustumCulled = false;
  vault.renderOrder = 900;
  return vault;
}
