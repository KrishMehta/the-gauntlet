import * as T from 'three'
import { Batch, type XYZ, type Kit, V, random, A } from './kit'
import { SUMMIT, LIP, PI, TAU, mix, clamp, ease } from '../sim/course'
import { vegetation } from './cliff'
import type { CourseArt } from './works'

export const landing={x:SUMMIT.x+2.85,y:SUMMIT.y,z:-LIP-22.5}
// Offset from the centre of the ring, between the stones and the path.
export const perch=V(-5.27,0,8.24)
const widthAt=(s:number)=>5.648+.72*ease(s/12)+10.9*ease((s-9.3)/12)-24.3*ease((s-31)/33)
function bluff(kit:Kit){
 const {x,y}=SUMMIT
 const nx=140,ny=45,positions:number[]=[],colors:number[]=[],uv:number[]=[],idx:number[]=[]
 const rand=random(625)
 // The field folds over a continuous buttress that joins the far end of the ridge.
 for(let j=0;j<=ny;j++){
   const v=j/ny
   for(let i=0;i<=nx;i++){
     const u=i/nx
     const s=u*110
     const shelf=widthAt(s)
     const a=s*.56+v*.39,b=v*29.64+Math.sin(s*.21)
     const fold=(Math.sin(a+b*.3)*.43+Math.cos(s*1.93+b*.1)*.26+Math.cos(b*1.33)+rand()*.49)*Math.min(1,v*6)
     const depth=v*40
     const profile=ease((s-12)/15)
     const xx=mix(shelf,mix(-.69,-12.4,profile),ease(depth/mix(6.36,28.5,profile)))+fold
     const zz=-LIP-s-(1-profile)*depth*.097
     const h=y+.17-depth+Math.min(v*6,1)*rand()*.25
     const base=positions.length/3
     positions.push(x+xx,h,zz)
     const light=(.76+.19*fold+rand()*.16)*(.6+.4*ease(depth/5))
     colors.push(light,light*.96,light*.927)
     uv.push((s+xx*.41+Math.cos(a)*.21)/6.2,(h+fold*.14-s*.15)/6.5)
     if(i&&j)idx.push(base-nx-2,base,base-nx-1,base-nx-2,base-1,base)
   }
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
 g.setIndex(idx);g.computeVertexNormals()
 const mesh=new T.Mesh(g,kit.mat.strata)
 mesh.name='The shoulder of the peak'
 mesh.receiveShadow=mesh.castShadow=true
 return mesh
}

function rite(b:Batch,r:number,w:number,thick:number){
 const {x,y,z}=landing
 const stone=.91
 const n=Math.round(TAU*r/stone)
 for(let j=0;j<n;j++){
   const a=j*TAU/n
   b.box('stone',[x+Math.sin(a)*r,y-.053,z+Math.cos(a)*r],[TAU*r/n-.023,.157,w],.017,j%4?0xbfb4a2:0x9b8e81,[0,a,0],[.74,.36,j*.128,r*.18])
   if(j%3===0)b.rod('brass',[x+Math.sin(a)*r,y,z+Math.cos(a)*r],[x+Math.sin(a)*r,y+.04,z+Math.cos(a)*r],.046,8)
 }
 if(thick)for(const t of [-1,1])b.hoop('iron',[x,y+.021,z],r+t*(w*.5-.023),thick,[A,0,0],108,6,0xc8bda7)
}

function fieldMesh(kit:Kit){
 const {x,y}=SUMMIT
 const rand=random(275)
 const nx=64,nz=120,positions:number[]=[],colors:number[]=[],uv:number[]=[],idx:number[]=[]
 for(let i=0;i<=nz;i++){
   const s=LIP+110*(i/nz)**1.35
   for(let j=0;j<=nx;j++){
     const dx=mix(-32,widthAt(s-LIP),j/nx)
     const rad=Math.hypot(x+dx-landing.x,-s-landing.z)
     const rim=ease((rad-9)/8)*ease((Math.abs(dx)-4.57)/4+(s-54)/8)
     const broad=ease((s-49)/34)
     const wave=(Math.cos(.45*dx+.2*s)*.36+Math.cos(.12*dx+.66*s)*.24+rand()*.117)*(1-broad)+broad*(Math.cos(.16*dx+.113*s)+Math.sin(.21*s))*.36
     const edge=ease((s-58)/34)
     const h=y-.026*ease((rad-11.26)/2.6)+rim*wave+edge*(2.16+wave*1.64)+ease((-dx-11)/17)*4
     const v=positions.length/3
     positions.push(x+dx,h,-s)
     const brightness=.82+wave*.12+rand()*.22
     colors.push(brightness,brightness*.92,brightness*.837)
     uv.push((dx+.12*wave)/4.6,(s-.15*wave)/4.6)
     if(i&&j)idx.push(v-nx-2,v-nx-1,v,v-nx-2,v,v-1)
   }
 }
 const geom=new T.BufferGeometry()
 geom.setAttribute('position',new T.Float32BufferAttribute(positions,3))
 geom.setAttribute('color',new T.Float32BufferAttribute(colors,3))
 geom.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 geom.setIndex(idx);geom.computeVertexNormals()
 const mesh=new T.Mesh(geom,kit.mat.grass)
 mesh.name='The presentation field'
 mesh.receiveShadow=true
 return mesh
}
export function presentationField(art:CourseArt){
 const b=new Batch(),group=new T.Group()
 const kit=art.kit,rand=random(9363)
 const x=SUMMIT.x,y=SUMMIT.y,z=-LIP
 art.root.add(group);group.add(fieldMesh(kit),bluff(kit))
 // A paved approach emerging over the wooden lip of the wall.
 b.box('granite',[x-.44,y-2.27,z-5.12],[11.22,4.37,10.16],.113,0xaa9c8c,[0,0,0],[4.58,1.83])
 b.box('schist',[x-.27,y-.31,z-1.57],[11.01,.53,3.13],.055,0x94867c,[0,0,0],[3.6,1.23])
 for(let j=0;j<15;j++){
   const r=j*.913
   for(let u=-2;u<=2;u++){
     const bias=(rand()-.5)*.026
     if(j>4&&Math.abs(u)===2||j>9&&Math.abs(u)>0&&rand()<(j-9)*.148)continue
     b.box('stone',[x+u*.981,y-.104+bias-Math.max(0,j-9)*.006,z-r-.46],[.964,.213,.889],.029,j%3===0?0xccbeaa:0xc0b39f,[0,0,0],[.84,.72,rand(),rand()])
   }
 }
 for(const side of [-1,1]){
   for(let j=0;j<3;j++)b.box('stone',[x+(j+2.95)*side,y-.17,z-.47],[.974,.344,.973],.053,0xb3a594,[0,0,0],[.69,.73,rand(),rand()])
   b.box('iron',[x+side*2.49,y-.084,z-2.28],[.113,.19,4.585],.017)
   for(let j=0;j<8;j++)b.rod('brass',[x+side*2.49,y,z-.26-j*.57],[x+side*2.49,y+.024,z-.26-j*.57],.038,8)
 }
 for(let i=0;i<97;i++){
   const side=i%2?1:-1,s=3.5+rand()*(i<56?32:52)
   const rr=(1.8+rand()**1.2*6.76)*(side>0?.34+.55*ease((s-9)/8):.97)
   // Leave a clear strip between the approach and the western outcrops
   // for the camera as it turns to follow the two landings.
   const wall=9.6+4.6*(1-ease((s-12)/10))
   const xx=side>0?widthAt(s)-rr*.32:-wall-rand()*6-6.7*ease((s-8)/8)
   const yy=side>0?y-rr*.749:y+rr*.39
   const key=side<0&&i%4===0?'outcrop':'boulder'
   b.put(kit.scans[key],key,[x+xx,yy,z-s],[rr*1.37,rr*1.85,rr*1.53],[rand()*.37,TAU*rand(),rand()*.24],i%2?0x8b8177:0xa89988)
 }
 for(let i=0;i<13;i++){
    const size=1.63+rand()*2.59,s=rand()*10
    b.put(kit.scans.boulder,'boulder',[x+4.5,y-size*.798-rand()*1.6,z-s-size*.51],[size*.87,size*1.5,size*1.5],[rand()*.29,TAU*rand(),.11],0x91877c)
 }
 rite(b,8.76,.688,.023)
 rite(b,7.53,.274,.012)
 const p=landing
 for(let i=0;i<22;i++){
    const a=TAU*i/22
    const u=Math.sin(a),v=Math.cos(a)
    // Tall standards flank the opening. The rear torches stay below the
    // sweep of the tails, including the mace as it swings out to the left.
    const banner=i===4||i===18
    const xx=p.x+u*10.44-(i===18?2.08:0),zz=p.z+v*10.44
    if(v>.51&&Math.abs(xx-x)<8.17)continue
    b.box('stone',[xx,y+.018,zz],[1.26,.42,1.176],.054,0xb7ab9a,[0,a,0],[.94,.85,rand(),rand()])
    const t=(v<-.29||i===17?.668:.976)+rand()*.094
    b.box('granite',[xx,y+t*.5+.147,zz],[.775,t,.76],.021,0x998777,[0,a,0],[.54,.69,rand(),rand()])
    b.box('stone',[xx,y+t+.173,zz],[.958,.214,.98],.043,0xab9e8e,[0,a,0],[.538,.764,rand(),rand()])
    if(banner){
       art.standard(b,xx,y+t+.24,zz,4.91,1.45,4,Math.sign(u))
    }else{
       b.rod('iron',[xx,y+t+.263,zz],[xx,y+t+.49,zz],.238,12,0x988271,1.6)
       b.rod('brass',[xx,y+t+.448,zz],[xx,y+t+.521,zz],.392,12)
       b.rod('dark',[xx,y+t+.502,zz],[xx,y+t+.548,zz],.331,12)
       art.braziers.push(V(xx,y+t+.527,zz))
    }
 }
 b.bake(kit,group,true,true)
 // Wind-scoured clumps, small scree and grass beside the approach.
 for(let j=0;j<430;j++){
   const side=rand()<.5?1:-1,s=.55+rand()*17
   const t=ease(s/7)
   const dx=side*(3.06-t*.43+rand()*(1.97+t*1.11))
   const scale=.34+rand()**2*1.27
   const u=dx+x-p.x,v=z-s-p.z
   if(Math.hypot(u,v)<9.36||Math.hypot(u-perch.x,v-perch.z)<2.19+scale*.42)continue
   const pt:XYZ=[x+dx,y-.063,z-s]
   if(j%2)vegetation(kit,b,pt,scale,rand,25)
   else b.put(kit.scans.boulder,'boulder',pt,[scale*.38,scale*.34,scale*.43],[rand(),rand()*TAU,0],0xa69d90)
 }
 b.bake(kit,group,false,true)
 return group
}
