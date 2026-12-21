import * as T from 'three'
import { partition } from './cull'
import { A, random, Batch, type Kit, type XYZ } from './kit'
import { clamp, mix, ease, METERS, TAU } from '../sim/course'
import { cliffX, detail, noise as lattice, wallX } from '../sim/rock'
export {cliffX,wallX}

// Cache the corner samples shared by many adjacent vertices. A 256-cell
// lattice covers the whole playable wall at every detail frequency.
function joints(){
 const field=new Float32Array(256*256)
 for(let i=0;i<field.length;i++)field[i]=lattice((i&255)-128,(i>>8)-128)
 const at=(i:number,j:number)=>field[((j+128)&255)*256+((i+128)&255)]
 return (x:number,y:number)=>{
   const i=Math.floor(x),j=Math.floor(y),u=ease(x-i),v=ease(y-j)
   return mix(mix(at(i,j),at(i+1,j),u),mix(at(i,j+1),at(i+1,j+1),u),v)
 }
}

/** A folded mineral band crossed by steeper joints. Carve the beds inward
 * and darken the inside of each fissure. Keep the surveyed outer envelope. */
function bedrock(y:number,z:number,wall:number,noise:typeof lattice){
 const u=z*.92-y*.26,dip=y*.76-wall*.41+z*.23
 const bent=dip+2*noise(u*.077,dip*.105)+.3*noise(u*.43,dip*.48)
 const layer=noise(u*.15,bent*.43)
 const joint=noise(u*.43+layer*.39,bent*.21)
 const ripple=noise(u*.25,bent*.93+joint*.32)
 const a=clamp(1-7.4*Math.abs(layer-.46)),b=clamp(1-9.2*Math.abs(joint-.56))
 const lift=ease((layer-.4)*8),lip=clamp((ripple-.49)*13)
 const split=clamp(1-6*Math.abs(ripple-.56))
 const inset=(a*.23+b*.2-.09*lift+.075+.075*(1-joint))*(.46+.76*noise(u*.17,bent*.16))+.12*split-.11*lip
 return {depth:clamp(inset,.01,.28),ao:clamp(.98-.38*a-.32*b+lift*.14-.2*split+.14*lip,.38,1.22)}
}

// Interpolate the rendered triangles so a ledge growing out of an inclined
// face meets it all along its length. Only needed while building the cliff.
function support(p:Float32Array,limit:Float32Array,stride:number,z0:number,y0:number,dz:number,dy:number){
 return (y:number,z:number,offset=0)=>{
   const u=(z-z0)*dz,v=(y-y0)*dy,i=Math.floor(u),j=Math.floor(v)
   // The jitter of each grid vertex is less than half a cell.
   for(let k=0;k<4;k++){
     const s=i+(k&1?(u-i<.5?-1:1):0),t=j+(k&2?(v-j<.5?-1:1):0)
     const a=(s+t*stride)*3,c=a+3*(stride+1)
     const cz=p[c+2]-p[a+2],cy=p[c+1]-p[a+1]
     const rz=z-p[a+2],ry=y-p[a+1]
     const b=a+3*(rz*cy>ry*cz?1:stride)
     const bz=p[b+2]-p[a+2],by=p[b+1]-p[a+1]
     const area=bz*cy-by*cz
     const beta=(rz*cy-ry*cz)/area,gamma=(ry*bz-rz*by)/area
     const alpha=1-beta-gamma
     if(!(alpha>=0&&beta>=0&&gamma>=0))continue
     const base=alpha*p[a]+beta*p[b]+gamma*p[c]
     const cap=alpha*limit[a/3]+beta*limit[b/3]+gamma*limit[c/3]
     return Math.min(base+offset,cap+.075)
   }
   return cliffX(y,z)-.19
 }
}

function ledges(face:ReturnType<typeof support>,start:number,ix:number[]){
 const rand=random(31099),p:number[]=[],c:number[]=[],plants:XYZ[]=[]
 // Each section runs from a buried root to a projecting lip and then
 // back inside the host rock. Adjacent broken beds share their dip.
 const profile=[[-.72,-1,.51],[-.41,-.05,.58],[-.22,.34,.72],[.025,.96,.86],[.26,.87,1.04],[.38,.17,1.11],[.55,-1,.66]]
 for(let group=0;group<153;group++){
   const z0=-56+rand()*72,y0=-9+rand()*62
   const width=2.36+rand()*6.3,dip=-.19+.355*(rand()-.5)
   const series=2+Math.floor(rand()*2.22)
   for(let layer=0;layer<series;layer++){
     const z=z0+(rand()-.5)*width
     const y=y0+layer*width*.15+dip*(z-z0)
     const span=width*(.49+rand()*.73)
     const h=Math.min(2.61,span*(.17+rand()*.32))
     const reach=.132+rand()*.21,warm=rand()*.12
     const count=Math.ceil(span/.35)+2
     const bend=.23*rand()-.11,shear=rand()*.39-.19,stagger=rand()*.32-.16
     for(let i=0;i<=count;i++){
       const t=i/count,along=span*(t-.5)
       const edge=clamp(Math.min(t,1-t)*4.5)
       const depth=reach*(.73+rand()*.4)*edge
       const thick=h*(.54+rand()*.23+.19*edge)
       const base=y+along*dip+Math.abs(along+stagger*span)*bend+(rand()-.5)*h*.095
       for(let j=0;j<profile.length;j++){
         const [v,s,light]=profile[j]
         const zz=z+along+shear*v*thick
         const yy=base+thick*(v+(rand()-.5)*.056)
         const xx=face(yy,zz,depth*s-(1-edge)*.55+(rand()-.5)*.052)
         const value=light*(.72+rand()*.22)
         if(j===4&&i===Math.floor(count*.55)&&layer===0&&xx>face(yy+.075,zz)+.082)plants.push([xx-.042,yy-.014,zz])
         const n=start+p.length/3
         p.push(xx,yy,zz)
         c.push(value*(.89+warm),value*.94,value*(1.02-warm*.6))
         if(i&&j){const a=n-profile.length-1;ix.push(a,a+1,n,a,n,n-1)}
       }
     }
   }
 }
 return {p,c,plants}
}

function append(grid:Float32Array,extra:number[]){
 const out=new Float32Array(grid.length+extra.length)
 out.set(grid);out.set(extra,grid.length)
 return out
}
function sheets(kit:Kit,parent:T.Group,noise:typeof lattice,fromZ:number,toZ:number,low:number,high:number,nz:number,ny:number,close:boolean){
 const g=new T.BufferGeometry()
 const limit=new Float32Array((nz+1)*(ny+1))
 let points=new Float32Array(limit.length*3),colors=new Float32Array(points.length)
 const ix:number[]=[],rand=random(39)
 let n=0
 for(let j=0;j<=ny;j++){
   for(let i=0;i<=nz;i++){
     const z=mix(fromZ,toZ,(i+(i>0&&i<nz?(rand()-.5)*.44:0))/nz)
     const y=mix(low,high,(j+(j>0&&j<ny?(rand()-.5)*.32:0))/ny)
     const f=detail(y,z)
     const distance=clamp((Math.max(z,-z-METERS,-y)-32)/100)
     const lateral=distance*18*(noise(y*.023,z*.046)-.57)
     let wall=wallX(y,z)
     // Ease out the space cut for the turns beyond the ends of the course.
     const d=Math.max(z,-z-METERS)-10
     if(d>=0&&d<6)wall-=Math.max(0,wall-wallX(y,z>0?9.99:-METERS-9.99))*ease(1-d/6)
     const rock=bedrock(y,z,wall,noise)
     limit[n]=wall+f*(1+distance*1.75)+lateral-(close?0:2.33)
     points.set([limit[n]-rock.depth,y,z],n*3)
     const warm=noise(z*.32,y*.21)
     const light=rock.ao*clamp((.91+f*.135)*(.63+.48*noise(z*.085,y*.135))*(.76+noise(z*.51,y*.6)*.36),.17,1.38)
     const blue=.89+(1-warm)*.24
     colors.set([light*(.86+.22*warm),light*.977,light*blue],n*3)
     if(i&&j){const a=n-nz-2;ix.push(a,n-1,n,a,n,a+1)}
     n++
   }
 }
 let plants:XYZ[]=[]
 if(close){
   const face=support(points,limit,nz+1,fromZ,low,nz/(toZ-fromZ),ny/(high-low))
   const lips=ledges(face,n,ix)
   plants=lips.plants
   points=append(points,lips.p)
   colors=append(colors,lips.c)
 }
 g.setAttribute('position',new T.BufferAttribute(points,3))
 g.setAttribute('color',new T.BufferAttribute(colors,3))
 g.setIndex(ix);g.computeVertexNormals()
 const rock=new T.Mesh(g,kit.mat.strata)
 rock.name='Gneiss wall'
 rock.receiveShadow=close;rock.castShadow=close
 const strips=partition(rock)
 parent.add(...strips)
 return {strips,plants}
}

export function vegetation(kit:Kit,batch:Batch,p:XYZ,size:number,rand:()=>number,strands=32){
 if(rand()<.45)batch.put(kit.scans.fern,'fern',[p[0],p[1]+.122*size,p[2]],[size,size*.62,size],[0,rand()*TAU,0],0x869a61)
 const g=new T.BufferGeometry(),v:number[]=[],c:number[]=[],ix:number[]=[]
 const cc=new T.Color()
 for(let i=0;i<strands;i++){
   const angle=rand()*TAU, bend=rand()*.62, r=rand()*.27*size, h=(.08+rand()*.28)*size,w=.012*size
   const x=r*Math.sin(angle),z=r*Math.cos(angle),j=v.length/3
   const sx=Math.cos(angle)*w,sz=-Math.sin(angle)*w
   const bx=bend*h*Math.sin(angle),bz=bend*h*Math.cos(angle)
   v.push(x-sx,-.025,z-sz,x+sx,-.025,z+sz,x+sx*.64+bx*.38,h*.57,z+sz*.64+bz*.38,x-sx*.64+bx*.38,h*.57,z-sz*.64+bz*.38,x+bx,h,z+bz)
   cc.setHex(rand()<.48?0x827544:rand()<.64?0x948953:0x6c773e)
   for(const a of [.32,.32,.8,1.03,1.56])c.push(cc.r*a,cc.g*a,cc.b*a)
   ix.push(j,j+1,j+2,j+2,j+3,j,j+2,j+4,j+3)
 }
 g.setAttribute('position',new T.Float32BufferAttribute(v,3));g.setAttribute('color',new T.Float32BufferAttribute(c,3))
 g.setIndex(ix);g.computeVertexNormals()
 batch.put(g,'leaf',p);g.dispose()
}
export function createCliff(kit:Kit,scene:T.Scene){
 const root=new T.Group();scene.add(root)
 root.name='The north escarpment'
 const noise=joints()
 const {strips:near,plants}=sheets(kit,root,noise,-68,27,-38,64,316,286,true)
 sheets(kit,root,noise,-319,237,-321,65,175,122,false)
 const rand=random(412),chunks:T.Group[]=[]
 // Reserve the large scans for buttresses below the reachable wall.
 for(let k=0;k<2;k++){
   const group=new T.Group();root.add(group);chunks.push(group)
   const b=new Batch()
   for(let i=0;i<(k===0?18:22);i++){
     const z=(rand()-.55)*154-17
     const y0=k===0?-62+rand()*68:-235+rand()*258
     const l=(k===0?10.3:19.2)*(.54+rand()*1.1)
     const y=Math.min(y0,-7-l*1.51)
     const type=rand()<.6?'outcrop':'fault'
     const x=wallX(y,z)-.85*l+rand()*.35
     b.put(kit.scans[type],'strata',[x,y,z],[l*1.39,l*(1.46+rand()),l*(1.52+rand())],[rand()*.48-.24,A+(rand()-.5)*1.7,rand()*.38-.17],rand()<.48?0xd1cbc1:0xa5a1a0)
   }
   b.bake(kit,group,false,false)
 }
 const foreground=new Batch()
 for(const point of plants){
   if(rand()<.52)vegetation(kit,foreground,point,.32+rand()*.57,rand,18)
 }
 foreground.bake(kit,root)
 return {setQuality(level:number){chunks[1].visible=level>0;for(const face of near)face.castShadow=level>=2},root}
}
