import type { MeshStandardMaterial } from 'three';

// Shadowed direct lighting for cylindrical fibres. The two elongated highlights
// sit at different offsets along a strand. The broader one picks up the dye.
// vMapUv.y runs from root to tip throughout the hair atlas.
const scattering = /* glsl */ `
varying vec3 capNormal;
vec3 fibre;
float fibreVariation;
float freeEnds;

void strandLight(const in IncidentLight light, const in vec3 position,
    const in vec3 N, const in vec3 V, const in vec3 coat,
    const in PhysicalMaterial m, inout ReflectedLight result) {
  vec3 L = light.direction;
  vec3 H = normalize(L + V);
  float LN = dot(L, N);
  float LT = dot(L, fibre);
  float HT = dot(H, fibre);
  float HN = dot(H, N);
  float wrap = saturate(.36 + .64 * LN);
  float cylindrical = sqrt(max(.001, 1. - LT*LT));
  float diffuse = wrap * (.63 + .37 * cylindrical);
  float shine = HT + (.096 + .14 * fibreVariation) * HN;
  float tint = HT - (.17 - .18 * fibreVariation) * HN;
  float gloss = exp2(-126. * shine * shine);
  float secondary = exp2(-40. * tint * tint);
  float rim = 1. - min(1., abs(dot(N, V)));
  float scatter = (freeEnds + .52 * rim * rim) * max(.0, -LN + .24);
  vec3 pigment = sqrt(max(vec3(.0001), m.diffuseColor));
  vec3 sheen = gloss * .016 + secondary * (.009 + .073 * pigment);
  vec3 through = (.002 + .047 * pigment) * scatter;
  result.directSpecular += light.color * sheen * wrap * (.87 + fibreVariation);
  result.directDiffuse += light.color * (m.diffuseColor * RECIPROCAL_PI * diffuse + through);
}
#undef RE_Direct
#define RE_Direct strandLight
`;

/** Keep the existing skinned glTF material, maps, shadow and fog passes. */
export function dressHair(material: MeshStandardMaterial) {
  material.transparent = true;
  material.alphaTest = 0.109;
  material.forceSinglePass = true;
  material.onBeforeCompile = shader => {
    shader.vertexShader =
      'varying vec3 capNormal;\n' +
      shader.vertexShader.replace(
        '#include <skinnormal_vertex>',
        /* glsl */ `
        #include <skinnormal_vertex>
        vec3 root = (position - vec3(0.,1.657,-.039)) * vec3(1.28,1.,.94);
        capNormal = normalize(normalMatrix * mat3(skinMatrix) * root);
      `
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + scattering)
      .replace(
        '#include <alphatest_fragment>',
        /* glsl */ `
        if (vMapUv.x > .75) diffuseColor.a *= smoothstep(.025, .113, vMapUv.y);
        if (vMapUv.x > .20 && vMapUv.x < .75) {
          diffuseColor.a *= smoothstep(.022, .155, vMapUv.y);
          // Let skylight through loose strata while keeping the base opaque.
          diffuseColor.a *= vMapUv.x < .35 ? .853 : .764;
        }
        freeEnds = (1. - diffuseColor.a) * .17;
        diffuseColor.a = smoothstep(alphaTest, .93, diffuseColor.a);
        if (diffuseColor.a <= .052) discard;
        diffuseColor.rgb *= 1.45;
      `
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `
        #include <normal_fragment_maps>
        fibre = tbn[1] * inversesqrt(max(.000001, dot(tbn[1], tbn[1])));
        fibreVariation = clamp(1.18*(sampledDiffuseColor.g - .41), -.40, .50);
      `
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        outgoingLight -= .44 * reflectedLight.indirectSpecular;
        #if NUM_DIR_LIGHTS > 0
          // Light passes between strays even if the denser locks below
          // them already cast a solid shadow. Fade it towards the roots.
          vec3 crown = normalize(capNormal);
          vec3 key = directionalLights[0].direction;
          float sky = smoothstep(-.78, .78, crown.y);
          float band = dot(fibre, normalize(geometryViewDir + vec3(.36,.53,.1)));
          float gloss = exp2(-12. * band * band);
          float strand = clamp(.85 + 1.6*fibreVariation, .08, 1.6);
          outgoingLight += vec3(.0061,.0068,.0077)*strand*sky*(.25+1.03*gloss);
          float rim = 1. - smoothstep(.045,.56 + freeEnds*.78,abs(dot(crown,geometryViewDir)));
          vec2 axis = key.xy * vec2(1., .72);
          float side = dot(crown.xy,axis) / max(.12,length(axis));
          float toward = smoothstep(.08,.91,side);
          float behind = smoothstep(.20,.87,-dot(key,geometryViewDir));
          float luma = clamp(.29 + 1.98*fibreVariation + 2.13*freeEnds, .06, 1.);
          vec3 red = directionalLights[0].color * vec3(1.,.665,.407);
          float glow = behind * toward * rim * luma * luma;
          // Dark clumps absorb much more light than isolated fibres.
          float pigment = smoothstep(.002, .092, diffuseColor.r);
          float wisp = vMapUv.x < .019 ? 1. : .0;
          float veil = vMapUv.x > .50 && vMapUv.x < .625 ? 1. : .0;
          // At full-body distance the last flyaway occupies a fraction of
          // one pixel. Soften isolated specular peaks as fibres merge.
          float closeUp = 1. - smoothstep(.52,2.65,length(vViewPosition));
          float scatter = (.032 + 1.57*freeEnds) * (.42 + .85*pigment);
          scatter += (.175*wisp + .135*veil) * strand;
          outgoingLight += red * glow * scatter * (.55+.74*strand) * (.48+.52*closeUp);
          // Overcast daylight on the raised, reflective surfaces of each
          // lock. A stray that rises above the crown catches the low sun.
          float ridge = smoothstep(.54,.97,dot(normal,normalize(vec3(-.35,.38,1.))));
          float comb = exp2(-38.*band*band)*sky*strand*strand;
          vec3 tint = vec3(.87,.92,1.)*.009 + .071*diffuseColor.rgb;
          outgoingLight += tint*(.24+ridge)*comb;
          float lifted = smoothstep(.44,.89,crown.y);
          float mantle = (.18 + .43*strand) * rim * (.41+.59*lifted);
          outgoingLight += vec3(.022,.021,.022) * mantle * closeUp;
          outgoingLight += red * behind * lifted * toward * (.38+freeEnds) *
            (.009 + .024*pigment) * strand*strand * (.34+gloss);
          outgoingLight += vec3(.02,.019,.018) * wisp * (rim + .17*sky) * strand * closeUp;
        #endif
        #include <opaque_fragment>
      `
      );
  };
  material.customProgramCacheKey = () => 'rider-fibres';
}
