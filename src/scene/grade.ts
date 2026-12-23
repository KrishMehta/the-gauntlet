import * as T from 'three';

import { V } from './kit';

const fullscreen = /*glsl*/ `
varying vec2 vUv;
void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}
`;
const blur = /*glsl*/ `
varying vec2 vUv;
uniform sampler2D source;
uniform vec2 stepSize;
uniform float cut;
vec3 sampleLuma(vec2 t){
 vec3 value=texture2D(source,t).rgb;
 return mix(value,max(value-.56,vec3(0.)),cut);
}
void main(){
 vec3 sum=sampleLuma(vUv)*.18;
 for(int i=1;i<=5;i++){
    float n=float(i);
    vec2 o=stepSize*n;
    sum+=(sampleLuma(vUv+o)+sampleLuma(vUv-o))*.18*exp(-n*n*.1);
 }
 gl_FragColor=vec4(sum,1.);
}`;
const finish = /*glsl*/ `
varying vec2 vUv;
uniform sampler2D radiance;
uniform sampler2D surface;
uniform sampler2D bloom;
uniform vec2 lens;
uniform vec2 pixel;
uniform vec2 frustum;
uniform vec2 offset;
uniform vec3 sunScreen;
uniform float aspect;
uniform float strength;
uniform float portrait;
float zAt(vec2 uv) {
  float d=texture2D(surface,uv).x;
  return lens.x*lens.y/(lens.y-d*(lens.y-lens.x));
}
// Include lens shift in the reconstructed view position when the
// camera frames the selected rider to one side of the pointer controls.
vec3 at(vec2 uv,float z){return vec3((uv*2.-1.+offset)*frustum,-1.)*z;}
float noise(vec2 uv){return fract(52.982*fract(dot(uv,vec2(.06711056,.00583715))));}
float occlusion(float z, float randomness){
 vec3 p=at(vUv,z);
 vec3 normal=normalize(cross(dFdx(p),dFdy(p)));
 if(z>51.||strength<.1)return 1.;
 float nearModel=step(.001,portrait)*(1.-smoothstep(4.5,5.8,z));
 float reach=mix(.44,.062,nearModel);
 vec2 radius=min(vec2(.14),vec2(reach)/(z*frustum));
 float n=randomness*6.283;
 vec2 dir=vec2(sin(n),cos(n));
 float ambient=0.;
 for(int i=0;i<12;i++){
   float t=(float(i)+.85)/12.;
   vec2 uv=vUv+dir*(t*t*.85+.019)*radius;
   vec3 off=at(uv,zAt(uv))-p;
   float dist=length(off);
   float lift=max(0.,dot(off,normal)/(dist+.001)-.11);
   ambient+=lift*(1.-smoothstep(.018,.71-.571*nearModel,dist));
   dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
 }
 return clamp(1.-strength*ambient*.121,.52,1.);
}
float shafts(vec2 d,float facing){
 if(sunScreen.z<.01)return 0.;
 float light=0.;
 // Scatter the most distant light through gaps in the near silhouettes.
 for(int i=0;i<10;i++){
   float f=(float(i)+noise(gl_FragCoord.xy))*.096;
   vec2 uv=mix(vUv,sunScreen.xy,f);
   if(min(uv.x,uv.y)>0.&&max(uv.x,uv.y)<1.){
     float depth=texture2D(surface,uv).r;
     float visible=smoothstep(.99947,.99998,depth);
     light+=visible*(1.-f*.67);
   }
 }
 return light*.014*sunScreen.z*facing;
}
// A shallow lens in the model viewer. Reject taps on the rider so a bright
// sky cannot smear a dark strand of hair or a blade across the silhouette.
vec3 rackFocus(vec3 sharp,float z,float seed){
 if(portrait==0.)return sharp;
 float plane=mix(4.58,2.08,clamp((portrait-.18)/.82,0.,1.));
 if(z<plane)return sharp;
 float blur=smoothstep(plane,plane+3.3,z);
 float radius=mix(.0041,.009,portrait)*blur;
 vec2 dir=vec2(cos(6.283*seed),sin(6.283*seed));
 vec3 sum=sharp;
 float weight=1.;
 for(int k=0;k<16;k++){
    vec2 uv=vUv+dir*vec2(1./aspect,1.)*radius*sqrt((float(k)+1.)/16.);
    float w=smoothstep(plane-.10,plane+.22,zAt(uv));
    sum+=texture2D(radiance,uv).rgb*w;
    weight+=w;
    dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
 }
 return sum/weight;
}
void main(){
 float z=zAt(vUv);
 float r=noise(gl_FragCoord.xy);
 vec3 value=rackFocus(texture2D(radiance,vUv).rgb,z,r);
 float contact=occlusion(z,r);
 float sitter=step(.001,portrait)*(1.-smoothstep(3.5,5.5,z));
 value*=mix(contact,.27+.73*contact,sitter);
 value+=texture2D(bloom,vUv).rgb*.21;
 vec2 d=(vUv-sunScreen.xy)*vec2(aspect,1.);
 float radius=length(d);
 float halo=exp(-radius*4.)*.077+exp(-radius*10.)*.114;
 float facing=1.-smoothstep(.02,1.5,radius);
 vec3 amb=vec3(1.0,.56,.27);
 float transmission=shafts(d,facing);
 value+=amb*(transmission+halo*sunScreen.z)*(.34+.66*smoothstep(1.,22.,z));
 // Gold highlights and blue-grey negative fill. Preserve the skin midtones.
 float lum=dot(value,vec3(.2126,.7152,.0722));
 float low=1.-smoothstep(0.,.3,lum);
 value=mix(vec3(lum),value,mix(1.035,.944,sitter));
 value*=mix(mix(vec3(1.079,1.012,.941),vec3(.81,.942,1.12),low),vec3(1.,.984,.965),sitter*.78);
 value+=vec3(.002,.003,.005)*low;
 value*=1.+.09*smoothstep(.1,.82,lum);
 gl_FragColor=vec4(max(vec3(0.),value),1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 gl_FragColor.rgb=(gl_FragColor.rgb-.33)*mix(1.058,.995,sitter)+.33+vec3((r-.5)*.008);
}`;

function pass(fragmentShader: string, uniforms: Record<string, T.IUniform>) {
  return new T.ShaderMaterial({
    uniforms,
    vertexShader: fullscreen,
    fragmentShader,
    depthTest: false,
    depthWrite: false
  });
}

export class Grade {
  private readonly output = new T.Scene();
  private readonly screen = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly model: T.Mesh<T.PlaneGeometry, T.ShaderMaterial>;
  private readonly hdr = new T.WebGLRenderTarget(2, 2, {
    type: T.HalfFloatType,
    depthBuffer: true,
    depthTexture: new T.DepthTexture(2, 2, T.UnsignedIntType)
  });
  private readonly x = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false });
  private readonly y = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false });
  private readonly blur = pass(blur, {
    source: { value: this.hdr.texture },
    stepSize: { value: new T.Vector2() },
    cut: { value: 1 }
  });
  private readonly grade = pass(finish, {
    radiance: { value: this.hdr.texture },
    surface: { value: this.hdr.depthTexture },
    bloom: { value: this.y.texture },
    lens: { value: new T.Vector2() },
    pixel: { value: new T.Vector2() },
    frustum: { value: new T.Vector2() },
    offset: { value: new T.Vector2() },
    sunScreen: { value: V() },
    aspect: { value: 1 },
    strength: { value: 1 },
    portrait: { value: 0 }
  });
  private readonly enabled: boolean;
  private allocated = false;
  private size = new T.Vector2();
  private sun = V(0.76, 0.233, -0.54).normalize();
  private vec = V();

  constructor(private renderer: T.WebGLRenderer) {
    this.enabled = renderer.extensions.has('EXT_color_buffer_float');
    this.model = new T.Mesh(new T.PlaneGeometry(2, 2), this.grade);
    this.model.frustumCulled = false;
    this.output.add(this.model);
    this.blur.toneMapped = false;
  }

  render(scene: T.Scene, camera: T.PerspectiveCamera, q: number, portrait = 0) {
    const renderer = this.renderer;
    if (!this.enabled || q < 2) {
      if (this.allocated) {
        this.hdr.dispose();
        this.x.dispose();
        this.y.dispose();
        this.allocated = false;
      }
      renderer.render(scene, camera);
      return;
    }
    this.allocated = true;
    renderer.getDrawingBufferSize(this.size);
    const { x: w, y: h } = this.size;
    const samples = q >= 3 ? 4 : 2;
    if (this.hdr.width !== w || this.hdr.height !== h || this.hdr.samples !== samples) {
      if (this.hdr.samples !== samples && this.hdr.width === w && this.hdr.height === h) this.hdr.dispose();
      this.hdr.setSize(w, h);
      this.hdr.samples = samples;
      this.x.setSize(Math.max(1, Math.floor(w / 5)), Math.max(1, Math.floor(h / 5)));
      this.y.setSize(this.x.width, this.x.height);
    }
    renderer.setRenderTarget(this.hdr);
    renderer.render(scene, camera);
    this.model.material = this.blur;
    const u = this.blur.uniforms;
    u.source.value = this.hdr.texture;
    u.cut.value = 1;
    u.stepSize.value.set(1.3 / this.x.width, 0);
    renderer.setRenderTarget(this.x);
    renderer.render(this.output, this.screen);
    u.source.value = this.x.texture;
    u.cut.value = 0;
    u.stepSize.value.set(0, 1.3 / this.x.height);
    renderer.setRenderTarget(this.y);
    renderer.render(this.output, this.screen);
    const g = this.grade.uniforms;
    g.portrait.value = portrait;
    g.aspect.value = camera.aspect;
    g.pixel.value.set(1 / w, 1 / h);
    g.frustum.value.set(1 / camera.projectionMatrix.elements[0], 1 / camera.projectionMatrix.elements[5]);
    g.offset.value.set(camera.projectionMatrix.elements[8], camera.projectionMatrix.elements[9]);
    g.lens.value.set(camera.near, camera.far);
    const intensity = T.MathUtils.smoothstep(camera.getWorldDirection(this.vec).dot(this.sun), 0.18, 0.84);
    this.vec.copy(camera.position).addScaledVector(this.sun, 1000).project(camera);
    g.sunScreen.value.set(this.vec.x * 0.5 + 0.5, this.vec.y * 0.5 + 0.5, intensity);
    g.strength.value = q >= 3 ? 1.3 : 1.06;
    this.model.material = this.grade;
    renderer.setRenderTarget(null);
    renderer.render(this.output, this.screen);
  }
}
