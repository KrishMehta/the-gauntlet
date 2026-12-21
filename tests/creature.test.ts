import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {sculpt} from '../src/drake/anatomy'
import {animate,landingPose,soar} from '../src/drake/pose'
import {Eyrie} from '../src/drake'
import {SUMMIT,LIP} from '../src/sim/course'
import {landing} from '../src/scene/field'

const m=new T.MeshStandardMaterial()
const art={hide:m,horn:m,sail:m,fire:new T.MeshBasicMaterial()}
test('all dragon vertices have normalized positive skin weights and a valid skeleton',()=>{
 for(const full of [true,false]){
   const d=sculpt(full,art)
   assert.equal(d.wings.length,2)
   assert.equal(d.limbs.length,4)
   assert.ok(d.bones.length>40)
   for(const s of d.group.children){
     if(!(s instanceof T.SkinnedMesh))continue
     const attrs=s.geometry.attributes
     const weights=attrs.skinWeight.array
     const ids=attrs.skinIndex.array
     for(let n=0;n<weights.length;n+=4){
       assert.ok(Math.abs(weights[n]+weights[n+1]+weights[n+2]+weights[n+3]-1)<1e-5)
       for(let j=n;j<n+4;j++)assert.ok(weights[j]>=0&&ids[j]<d.bones.length)
     }
     for(const attr of Object.values(attrs))assert.ok(attr.array.every(Number.isFinite))
   }
 }
})
test('the landing plants all four feet through the compression and the roar',()=>{
 const d=sculpt(true,art),tmp=new T.Vector3()
 const parts=d.group.children.filter(s=>s instanceof T.SkinnedMesh) as T.SkinnedMesh[]
 for(const t of [6.015,6.18,6.45,7.1,7.94,8.5,9.86,10.5,11.1,16.35]){
   animate(d,landingPose(t))
   d.group.updateMatrixWorld(true)
   const min=[Infinity,Infinity,Infinity,Infinity]
   for(const p of parts){
     const base=p.geometry.attributes.position
     for(let i=0;i<base.count;i++){
       const y=p.getVertexPosition(i,tmp).y
       assert.ok(y>-.044,'underground at '+t+' in '+p.name+' y '+y)
       if(base.getY(i)>.57)continue
       const k=(base.getZ(i)>0?0:2)+(base.getX(i)>0?1:0)
       min[k]=Math.min(min[k],y)
     }
   }
   assert.ok(min.every(y=>Math.abs(y)<.038),'paw height '+min.join(','))
 }
})
test('a second flight restores the same skeleton after the first landing',()=>{
 const d=sculpt(true,art)
 const get=()=>{
   animate(d,soar(4,3.1,.122))
   d.group.updateMatrixWorld(true)
   return d.bones.map(b=>b.matrixWorld.toArray())
 }
 const initial=get()
 animate(d,landingPose(6.21))
 animate(d,landingPose(10.76))
 assert.deepEqual(get(),initial)
})
test('camera cut, moving light target, landing and four audio cues fire once',()=>{
 const d=new Eyrie(art)
 const camera=new T.PerspectiveCamera(56,1.77,.07,6500)
 const log:string[]=[]
 const sound={cue(name:string){log.push(name)}} as any
 const rider={x:SUMMIT.x,y:SUMMIT.y,z:-LIP-3.27}
 for(let i=0;i<337;i++){
   d.finale(i/30,rider,camera,sound,false)
   assert.ok(camera.matrixWorld.elements.every(Number.isFinite))
   assert.ok(camera.fov>30&&camera.fov<65)
 }
 const p=d.sentinel.group.position
 assert.ok(p.distanceTo(new T.Vector3(landing.x,landing.y,landing.z))<1e-7)
 assert.deepEqual(log,['wing','wing','impact','roar'])
 assert.ok(d.patrol.every(a=>!a.group.visible))
})
