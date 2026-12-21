import * as T from 'three'
import { loadKit, V } from './kit'
import { createWorld } from '../world'
import { CourseArt } from './works'
import { createCliff } from './cliff'
import { clamp,mix,type Point } from '../sim/course'

export const lightVector=V(.76,.233,-.54).normalize()
/** Small HDR lighting probe. The visible sky is supplied by the mountain scene. */
function skyProbe(){
  const w=192,h=96,buf=new Uint16Array(w*h*4)
  const dir=V(),sunColor=new T.Color(0xffe8bd)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const u=x/w*Math.PI*2-Math.PI,v=(y/h-.5)*Math.PI
    dir.set(Math.cos(u)*Math.cos(v),Math.sin(v),Math.sin(u)*Math.cos(v))
    const light=Math.max(0,dir.dot(lightVector))
    const col=new T.Color(0xadd2ff).lerp(new T.Color(0xffe1b3),Math.pow(1-Math.abs(dir.y),4)*(.48+light*.35))
    col.multiplyScalar(dir.y<0?.075:1.15)
    const sun=light**1200*45+light**25*2.35
    const off=(y*w+x)*4
    for(const [c,value] of [col.r+sun*sunColor.r,col.g+sun*sunColor.g,col.b+sun*sunColor.b,1].entries())buf[off+c]=T.DataUtils.toHalfFloat(value)
  }
  const t=new T.DataTexture(buf,w,h,T.RGBAFormat,T.HalfFloatType)
  t.mapping=T.EquirectangularReflectionMapping;t.magFilter=t.minFilter=T.LinearFilter;t.needsUpdate=true
  return t
}
/** On GPUs without float render targets, the normal renderer cannot
 * prefilter an HDR map. Bake diffuse sky and progressively wider sun
 * reflections straight into a small 8-bit cubemap instead. */
function compactSky(){
 const dir=V(),sky=new T.Color(0xadd2ff),warm=new T.Color(0xffe1b3)
 const tone=new T.Color(),sun=new T.Color(0xffe8bd)
 const levels:T.CubeTexture[]=[]
 for(let size=64,lod=0;size>=1;size>>=1,lod++){
   const rough=1-Math.sqrt(1-Math.min(1,lod/5))
   const blur=.075+.91*rough**1.6
   const faces:T.DataTexture[]=[]
   for(let face=0;face<6;face++){
     const data=new Uint8Array(size*size*4)
     for(let y=0;y<size;y++)for(let x=0;x<size;x++){
       const u=2*(x+.5)/size-1,v=2*(y+.5)/size-1
       if(face===0)dir.set(-1,-v,-u)
       if(face===1)dir.set(1,-v,u)
       if(face===2)dir.set(-u,1,v)
       if(face===3)dir.set(-u,-1,-v)
       if(face===4)dir.set(-u,-v,1)
       if(face===5)dir.set(u,-v,-1)
       dir.normalize()
       const toward=Math.max(0,dir.dot(lightVector))
       const light=.075+1.075*T.MathUtils.smoothstep(dir.y,-blur,blur)
       tone.copy(sky).lerp(warm,(1-Math.abs(dir.y))**4*(.48+.46*toward))
       tone.multiplyScalar(light)
       const halo=toward**(28/(1+12*rough**2))*2.4/(1+11*rough**2)
       const i=4*(size*y+x)
       data[i]=Math.min(255,(tone.r+sun.r*halo)*112)
       data[i+1]=Math.min(255,(tone.g+sun.g*halo)*112)
       data[i+2]=Math.min(255,(tone.b+sun.b*halo)*112)
       data[i+3]=255
     }
     faces.push(new T.DataTexture(data,size,size))
   }
   levels.push(new T.CubeTexture(faces))
 }
 const cube=levels[0]
 cube.name='Baked sky'
 cube.mipmaps=levels.slice(1)
 cube.generateMipmaps=false
 cube.isPMREMTexture=true
 cube.minFilter=T.LinearMipmapLinearFilter
 cube.needsUpdate=true
 return cube
}
export function rendererFor(canvas:HTMLCanvasElement,q:number,preserve=false){
 const renderer=new T.WebGLRenderer({canvas,antialias:q>=1,powerPreference:'high-performance',preserveDrawingBuffer:preserve,alpha:false,stencil:false})
 renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.03;renderer.outputColorSpace=T.SRGBColorSpace
 renderer.shadowMap.type=T.PCFShadowMap;renderer.shadowMap.enabled=true
 return renderer
}
export async function createStage(renderer:T.WebGLRenderer,q:number,progress:(n:number)=>void=()=>{}){
 const scene=new T.Scene()
 scene.background=new T.Color(0xacc0c6)
 scene.fog=new T.FogExp2(0xb0c2ca,.0013)
 const hemi=new T.HemisphereLight(0xc1d9ff,0x90786b,1.5)
 const sun=new T.DirectionalLight(0xffdfae,3.26)
 const rim=new T.DirectionalLight(0xc4daf9,.68)
 rim.position.set(-.7,.5,1)
 scene.add(sun,sun.target,hemi,rim)
 const hdr=renderer.extensions.has('EXT_color_buffer_float')
 scene.environment=hdr?skyProbe():compactSky()
 scene.environmentIntensity=hdr?.52:.52*255/112
 sun.castShadow=true;sun.shadow.camera.near=.5;sun.shadow.camera.far=115
 sun.shadow.bias=-.00021;sun.shadow.normalBias=.016;sun.shadow.radius=1.6
 const [kit,world]=await Promise.all([
   loadKit(Math.min(8,renderer.capabilities.getMaxAnisotropy()),n=>progress(n*.64),q),createWorld(scene,q)
 ])
 progress(.72)
 const escarpment=createCliff(kit,scene)
 const course=new CourseArt(kit,scene)
 progress(.87)
 const focus=V(),previous=V(10000,10000,10000),key=lightVector.clone()
 let sitting=-1
 // Spend the whole shadow map on the rider during inspection. Resolve
 // the plaits and the small shadows they cast across the face.
 const fitShadows=()=>{
   const close=sitting>=0,sh=sun.shadow
   const r=close?1.35:[11,13,15,17][q]
   Object.assign(sh.camera,{left:-r,right:r,top:r,bottom:-r,near:close?53:.5,far:close?59:115})
   sh.camera.updateProjectionMatrix()
   sh.normalBias=close?.0015:.016
   sh.bias=close?-.00012:-.00021
   sh.radius=close?(q<2?2.4:4.6):1.6
 }
 const setQuality=(level:number)=>{
   q=level;kit.textures.setQuality(q);world.setQuality(q);escarpment.setQuality(q)
   const size=[768,1280,2048,3072][q]
   const sh=sun.shadow
   if(sh.mapSize.x!==size){
     sh.map?.dispose();sh.map=null
     sh.mapSize.set(size,size)
   }
   fitShadows()
 }
 setQuality(q)
 const update=(dt:number,t:number,camera:T.PerspectiveCamera,p:Point,wind:number)=>{
   camera.getWorldDirection(focus).multiplyScalar(sitting>=0?0:3.8)
   focus.x+=p.x;focus.y+=p.y+(sitting>=0?1.02:1.2);focus.z+=p.z
   if(previous.distanceToSquared(focus)>.65){
     previous.copy(focus)
     sun.target.position.copy(focus);sun.position.copy(focus).addScaledVector(key,56)
     sun.target.updateMatrixWorld()
   }
   course.update(t,wind,camera,sun);world.update(dt,t,camera)
 }
 // The backlight breaks from opposite sides of the ridge in the source
 // portraits. Keep the light fixed in world space as the model is turned.
 const portrait=(index:number,summit=false)=>{
   const lighting=summit?-2:index
   if(sitting===lighting)return
   sitting=lighting
   const active=index>=0
   if(active){
     const side=[1,-1,-1,1,1,1,-1,-1,-1,-1,-1][index]
     key.set(.53*side,.39,-.85).normalize().applyAxisAngle(T.Object3D.DEFAULT_UP,-.39)
     rim.position.set(-side*.45,.50,1).applyAxisAngle(T.Object3D.DEFAULT_UP,-.39)
   }else{
     key.copy(lightVector)
     rim.position.set(-.7,.5,1)
   }
   sun.intensity=active?5.75:summit?4.76:3.26
   sun.color.setHex(active?0xffcf91:0xffdfae)
   rim.color.setHex(active?0xfffce9:0xc4daf9)
   rim.intensity=active?.904:.68
   hemi.intensity=active?1.29:1.5
   if(summit){
     // Cool skylight on the shadowed flank. A warmer bounce from the
     // field reveals the individual scales as the head lowers.
     rim.position.set(-1,.537,.503)
     rim.intensity=1.79
     rim.color.setHex(0xfff3df)
     hemi.intensity=1.52
   }
   previous.setScalar(10000)
   fitShadows()
 }
 return {scene,course,world,kit,sun,update,escarpment,setQuality,portrait}
}
export type Stage=Awaited<ReturnType<typeof createStage>>
