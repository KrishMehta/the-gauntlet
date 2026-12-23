import { ShaderChunk, type MeshStandardMaterial } from 'three';

/** The grazing part of the diffuse lobe is broader on skin, especially
 * in the red wavelengths. Keep the specular lobe and visibility tests
 * from the original GGX material. Works in the sun and in the viewer. */
export function skin(material: MeshStandardMaterial) {
  material.roughness = 0.493;
  material.normalScale.multiplyScalar(1.43);
  material.normalMap?.repeat.set(3.24, 2.55);
  material.customProgramCacheKey = () => 'rider-skin';
  material.onBeforeCompile = shader => {
    const lights = ShaderChunk.lights_physical_pars_fragment.replace(
      'reflectedLight.directDiffuse += irradiance * diffuseBRDF',
      `float incidence = dot(geometryNormal,directLight.direction);
      vec3 spread = vec3(.29,.17,.11);
      vec3 transmitted = max(vec3(0.),incidence+spread)/(1.+spread);
      vec3 skinLight = mix(irradiance,transmitted*directLight.color,.56);
      reflectedLight.directDiffuse += skinLight * diffuseBRDF`
    );
    // Use the overall outline of the head for transmission. A tiny
    // concavity at the lips or between the teeth is not a silhouette.
    shader.vertexShader =
      'varying vec3 cranium;\n' +
      shader.vertexShader.replace(
        '#include <skinnormal_vertex>',
        `
        #include <skinnormal_vertex>
        vec3 radial=(position-vec3(0.,1.622,-.043))*vec3(1.36,.82,1.);
        cranium=normalMatrix*mat3(skinMatrix)*radial;
      `
      );
    shader.fragmentShader =
      'varying vec3 cranium;\n' +
      shader.fragmentShader
        .replace('#include <lights_physical_pars_fragment>', lights)
        .replace(
          '#include <roughnessmap_fragment>',
          `
        #include <roughnessmap_fragment>
        // The face UVs run from temple to temple along v, hairline to
        // jaw along u. Slightly glossier lips, T-zone and lower lids.
        vec2 p = (vMapUv-vec2(.428,.419))*vec2(1.,1.5);
        vec2 eye = vec2(p.x-.017,abs(p.y)-.125);
        float lid = 1.-smoothstep(.005,.040,length(eye*vec2(1.,.48)));
        float lips = 1.-smoothstep(.027,.061,length((p-vec2(.28,0.))*vec2(1.,.43)));
        float face = 1.-smoothstep(.23,.47,length(p-vec2(.08,0.)));
        float t = 1.-smoothstep(.015,.12,length(vec2(.43*(p.x-.08),p.y)));
        roughnessFactor += .058*(1.-face)-.045*t-.039*lips-.057*lid;
        vec3 pigment=diffuseColor.rgb;
        float blush=dot(pigment,vec3(.24,.65,.11));
        // Retain the darker vermilion edge in each individual albedo.
        diffuseColor.rgb=mix(pigment,vec3(blush),.092*lips);
        roughnessFactor += .03*(1.-smoothstep(.08,.32,dot(diffuseColor.rgb,vec3(.25,.6,.15))));
      `
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
        #include <normal_fragment_maps>
        // Use the fine relief of expression lines beneath the PBR pores.
        // Derivatives are bounded at seams and fade out in the distance.
        float detail = dot(sampledDiffuseColor.rgb,vec3(.26,.54,.20));
        vec2 slope = clamp(vec2(dFdx(detail),dFdy(detail)),vec2(-.11),vec2(.11));
        float proximity = 1.-smoothstep(1.75,3.35,length(vViewPosition));
        // Keep pore relief on the surface under grazing light, even
        // where two adjacent fragments have nearly identical albedo.
        normal=normalize(normal-vec3(slope,0.)*.84*proximity*face);
      `
        )
        .replace(
          '#include <opaque_fragment>',
          `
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
        outgoingLight = totalDiffuse + totalSpecular * .683 + totalEmissiveRadiance + fuzz;
        #include <opaque_fragment>
      `
        );
  };
}

/** Clothes, hands and forearms use one atlas and one draw per garment.
 * Separate their response to the environment in the same material. */
export function trainingKit(material: MeshStandardMaterial) {
  material.customProgramCacheKey = () => 'rider-kit';
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
        vec2 st = vMapUv;
        float matte = step(.5,st.x)*step(st.x,.75)*step(.25,st.y)*step(st.y,.5);
        float uncovered = matte*smoothstep(.065,.16,vColor.r);
        float leather = step(st.x,.5)*step(st.y,.5)
                      + step(.75,st.x)*step(.25,st.y)*step(st.y,.5);
        float wool = step(.5,st.x)*step(st.x,.75)*step(st.y,.25);
        // Soft skylight through the outer layers of exposed skin.
        // Ink sits below that surface, so the sheen crosses it intact.
        float elevation = inverseTransformDirection(normal,viewMatrix).y;
        vec3 wrap = vec3(.224,.207,.184)*diffuseColor.rgb*(.88+.49*elevation);
        vec3 flesh = 1.13*totalDiffuse + .53*totalSpecular + wrap;
        // The oiled grain and knit pick up the cool overcast sky. The
        // grain is stronger on high, wet points of the shoulder panels.
        float grazing = pow(1.-abs(clamp(dot(normal,geometryViewDir),-1.,1.)),2.);
        float wet = 1.-smoothstep(.21,.63,roughnessFactor);
        vec3 overcast = vec3(.9,.95,1.)*(.002+.009*grazing);
        vec3 cloth = totalDiffuse*(1.+.24*leather+.21*wool)
                     + totalSpecular*(1.+.91*leather*(.4+wet))
                     + overcast*(.46*wool+leather*(.61+wet));
        outgoingLight = mix(cloth,flesh,uncovered)+totalEmissiveRadiance;
        #include <opaque_fragment>
      `
    );
  };
}

/** Each eye is a curved cap fitted to the surrounding lids. The gaze
 * deforms the cap normals so a reflection travels across the iris
 * independently of the pigment below it. */
export function cornea(material: MeshStandardMaterial) {
  material.roughness = 0.203;
  material.customProgramCacheKey = () => 'rider-cornea';
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        vec2 centre = vMapUv.x<vMapUv.y ? vec2(.291,.709) : vec2(.709,.291);
        vec2 disc = (vMapUv-centre)/.127;
        float radial = length(disc);
        float iris = 1.-smoothstep(.94,1.05,radial);
        // The sclera is off-white. An optically deeper iris catches
        // more of the sky through its lower half, beneath the upper lid.
        float shade = .92-.218*smoothstep(1.02,1.66,radial);
        float rim = smoothstep(.77,.98,radial);
        float light = (1.89 + .92*disc.y)*(1.-.39*rim);
        diffuseColor.rgb *= mix(vec3(1.48,1.13,.87)*shade,vec3(1.06,1.,.8)*light,iris);
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.24,.65,.11))),.192*iris);
      `
      )
      .replace(
        '#include <opaque_fragment>',
        `
        vec3 glance = reflect(-geometryViewDir,normal);
        // A narrow break in the clouds and a broad cool sky reflection.
        vec3 skylight = inverseTransformDirection(glance,viewMatrix);
        float sky = smoothstep(-.24,.42,skylight.y);
        // A long skylight and two bright openings between peaks. Integrate
        // the reflection over each pixel so a catchlight stays steady on
        // a moving eye rather than popping in and out at full length.
        vec2 pixel = fwidth(skylight.xy);
        float footprint = min(.5,dot(pixel,pixel)*.073);
        vec2 a = (skylight.xy-vec2(-.577,-.118))*vec2(.84,1.48);
        vec2 b = (skylight.xy-vec2(-.21,-.082))*vec2(1.08,1.64);
        float spot = .91*exp(-dot(a,a)/(.0052+footprint))/(1.+footprint/.0052)
                   + .18*exp(-dot(b,b)/(.011+footprint))/(1.+footprint/.011);
        float opening=smoothstep(.27,.73,skylight.z);
        float dawn=exp(-pow(abs(skylight.y+.017)*5.,2.))*opening;
        float wet=mix(.21,1.,iris);
        float broad=mix(.74,.43,iris);
        vec3 reflection=(vec3(.022,.025,.031)*sky + vec3(.014,.013,.012)*dawn)*broad
                      + vec3(1.04,1.,.94)*spot*opening;
        // Soft ambient light scattered through the aqueous layer tints
        // the dark pupil, strongest where it reflects the sky above.
        reflection += vec3(.005,.0045,.0041)*iris*(.75+.25*sky);
        // Light diffuses through the sclera. A small fraction also
        // reaches the lower lid when the eye is in shadow.
        vec3 whiteBounce=diffuseColor.rgb*vec3(.156,.126,.098)*(1.-iris);
        outgoingLight = totalDiffuse + whiteBounce + min(totalSpecular,vec3(.083))*.35 + wet*reflection;
        #include <opaque_fragment>
      `
      );
  };
}
