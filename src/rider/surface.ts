import { ShaderChunk, type MeshStandardMaterial } from 'three'

/** The grazing part of the diffuse lobe is broader on skin, especially
 * in the red wavelengths. Keep the specular lobe and visibility tests
 * from the original GGX material. Works in the sun and in the viewer. */
export function skin(material: MeshStandardMaterial) {
  material.roughness = .458
  material.normalScale.multiplyScalar(1.76)
  material.normalMap?.repeat.set(3.24,2.55)
  material.customProgramCacheKey = () => 'rider-skin'
  material.onBeforeCompile = shader => {
    const lights = ShaderChunk.lights_physical_pars_fragment.replace(
      'reflectedLight.directDiffuse += irradiance * diffuseBRDF',
      `float incidence = dot(geometryNormal,directLight.direction);
      vec3 spread = vec3(.29,.155,.10);
      vec3 transmitted = max(vec3(0.),incidence+spread)/(1.+spread);
      vec3 skinLight = mix(irradiance,transmitted*directLight.color,.64);
      reflectedLight.directDiffuse += skinLight * diffuseBRDF`)
    // Use the overall outline of the head for transmission. A tiny
    // concavity at the lips or between the teeth is not a silhouette.
    shader.vertexShader = 'varying vec3 cranium;\n' + shader.vertexShader
      .replace('#include <skinnormal_vertex>', `
        #include <skinnormal_vertex>
        vec3 radial=(position-vec3(0.,1.622,-.043))*vec3(1.36,.82,1.);
        cranium=normalMatrix*mat3(skinMatrix)*radial;
      `)
    shader.fragmentShader = 'varying vec3 cranium;\n' + shader.fragmentShader
      .replace('#include <lights_physical_pars_fragment>', lights)
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        // The face UVs run from temple to temple along v, hairline to
        // jaw along u. Slightly glossier lips, T-zone and lower lids.
        vec2 p = (vMapUv-vec2(.428,.419))*vec2(1.,1.5);
        vec2 eye = vec2(p.x-.017,abs(p.y)-.125);
        float lid = 1.-smoothstep(.005,.040,length(eye*vec2(1.,.48)));
        float lips = 1.-smoothstep(.027,.061,length((p-vec2(.28,0.))*vec2(1.,.43)));
        float face = 1.-smoothstep(.23,.47,length(p-vec2(.08,0.)));
        float t = 1.-smoothstep(.015,.12,length(vec2(.43*(p.x-.08),p.y)));
        roughnessFactor += .075*(1.-face)-.064*t-.082*lips-.052*lid;
        vec3 pigment=diffuseColor.rgb;
        float blush=dot(pigment,vec3(.24,.65,.11));
        diffuseColor.rgb=mix(pigment,vec3(blush),.22*lips);
        diffuseColor.rgb*=1.+vec3(.085,.122,-.06)*lips;
        roughnessFactor += .03*(1.-smoothstep(.08,.32,dot(diffuseColor.rgb,vec3(.25,.6,.15))));
      `)
      .replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        // Use the fine relief of expression lines beneath the PBR pores.
        // Derivatives are bounded at seams and fade out in the distance.
        float detail = dot(sampledDiffuseColor.rgb,vec3(.26,.54,.20));
        vec2 slope = clamp(vec2(dFdx(detail),dFdy(detail)),vec2(-.11),vec2(.11));
        float proximity = 1.-smoothstep(1.75,3.35,length(vViewPosition));
        normal=normalize(normal-vec3(slope,0.)*.74*proximity*face);
      `)
      .replace('#include <opaque_fragment>', `
        // A soft sheen on vellus hairs as the silhouette approaches grazing.
        float grazing = pow(1.-saturate(dot(geometryViewDir,normal)),2.65);
        vec3 headNormal=normalize(cranium);
        float edge=1.-smoothstep(.12,.68,dot(headNormal,geometryViewDir));
        grazing*=edge;
        vec3 fuzz = sqrt(max(vec3(0.),totalDiffuse))*vec3(.19,.16,.14)*grazing;
        // Thin skin and peach fuzz admit a narrow band of backlight.
        #if NUM_DIR_LIGHTS > 0
          vec3 sun = directionalLights[0].direction;
          float toward = smoothstep(-.20,.49,dot(normal,sun));
          float spect = smoothstep(.44,.92,-dot(geometryViewDir,sun));
          fuzz += vec3(.151,.083,.032)*directionalLights[0].color*grazing*toward*spect;
        #endif
        outgoingLight = totalDiffuse + totalSpecular * .91 + totalEmissiveRadiance + fuzz;
        #include <opaque_fragment>
      `)
  }
}

/** Each eye is a curved cap fitted to the surrounding lids. The gaze
 * deforms the cap normals so a reflection travels across the iris
 * independently of the pigment below it. */
export function cornea(material: MeshStandardMaterial) {
  material.roughness = .236
  material.customProgramCacheKey = () => 'rider-cornea'
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        vec2 centre = vMapUv.x<vMapUv.y ? vec2(.291,.709) : vec2(.709,.291);
        vec2 disc = (vMapUv-centre)/.127;
        float radial = length(disc);
        float iris = 1.-smoothstep(.94,1.05,radial);
        // The sclera is off-white. An optically deeper iris catches
        // more of the sky through its lower half, beneath the upper lid.
        float shade = .78-.18*smoothstep(1.04,1.7,radial);
        diffuseColor.rgb *= mix(shade,1.65+.60*disc.y,iris);
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.24,.65,.11))),.23*iris);
      `)
      .replace('#include <opaque_fragment>', `
        vec3 glance = reflect(-geometryViewDir,normal);
        // A narrow break in the clouds and a broad cool sky reflection.
        vec3 skylight = inverseTransformDirection(glance,viewMatrix);
        float sky = smoothstep(.04,.56,skylight.y);
        vec2 offset = (skylight.xy-vec2(-.615,.195))*vec2(.9,1.31);
        float opening = dot(offset,offset);
        float wet = mix(.14,1.,iris);
        float gap = distance(skylight,vec3(-.072,.259,.963));
        float catchLight = .55*exp(-opening*134.)*smoothstep(.08,.46,skylight.z)+.092*exp(-gap*gap*84.);
        float haze = smoothstep(-.56,.23,skylight.y);
        outgoingLight = totalDiffuse + min(totalSpecular,vec3(.11))*.63 +
           wet*(vec3(.018,.020,.023)*sky + vec3(.011,.010,.009)*haze + vec3(1.,.973,.904)*catchLight);
        #include <opaque_fragment>
      `)
  }
}
