import {Color} from 'three'
import type {Studio} from './anatomy'
import {type Ring,type Weight} from './loft'
import {V,random} from '../scene/kit'
import {clamp,ease,mix,PI,TAU} from '../sim/course'

// Distances along the last three vertebrae are positive towards the tail.
// Match the neighbouring skin weights, including the bend before the stinger.
function terminal(s:Studio,tail:number[]){
 const [a,b,c,d]=tail.slice(-4)
 const [A,B,C,D]=[a,b,c,d].map(i=>s.art.points[i])
 const bind=(z:number):Weight=>z>=-D.z?d:z>=-C.z?[c,d,ease((z+C.z)/(C.z-D.z))]:
   z>=-B.z?[b,c,ease((z+B.z)/(B.z-C.z))]:[a,b,ease((z+A.z)/(A.z-B.z))]
 const y=(z:number)=>z>=-C.z?mix(C.y,D.y,clamp((z+C.z)/(C.z-D.z))):
   z>=-B.z?mix(B.y,C.y,(z+B.z)/(B.z-C.z)):mix(A.y,B.y,(z+A.z)/(A.z-B.z))
 return {d,bind,y}
}
type End=ReturnType<typeof terminal>

// Tairn. The iron-black scales wrap the flail, with a ring of raised
// keratin at the root of each spike. Leave a socket for the tail itself.
function mace(s:Studio,{d,bind}:End){
 const {spec,full,hide,horn}=s
 hide.sweep([[0,1.32,-9.92,.16],[0,1.22,-10.76,.191],[0,1.18,-11.32,.236],[0,1.17,-11.82,.388]],
   full?15:6,t=>t<.64?spec.hide:spec.plate,(_,p)=>bind(-p.z),{sub:full?3:1})
 const mid=V(0,1.161,-12.039)
 hide.ellipsoid([mid.x,mid.y,mid.z],[.642,.631,.651],d,spec.hide,full?25:8,[0,0,0],1)
 const rnd=random(508),n=full?35:17
 const ridge=new Color(spec.plate),root=new Color(spec.horn),tip=new Color(spec.tip),c=new Color()
 for(let j=0;j<n;j++){
   const z=-1+1.87*(j+.5)/n,a=2.399963*j+.34,r=Math.sqrt(1-z*z)
   const x=r*Math.sin(a),y=r*Math.cos(a)
   const at=(t:number,b:number):Ring=>[mid.x+x*t,mid.y+y*t,mid.z+z*t,b]
   if(full)hide.sweep([at(.574,.133),at(.622,.155),at(.686,.137),at(.728,.083)],10,
     t=>c.copy(root).lerp(ridge,ease(t*1.74)),d,{shape:.84})
   const size=1.008+rnd()*.19
   const h=(t:number,b:number)=>at(mix(.621,size,t),b)
   horn.sweep(full?[h(0,.126),h(.16,.129),h(.25,.104),h(.58,.061),h(1,.003)]:[h(-.09,.163),h(1,.006)],
     full?9:4,(t,a)=>c.copy(root).lerp(tip,t*t).multiplyScalar(.92+.1*Math.cos(a*3)),d,{ridge:.068})
 }
}

type Blade='Aotrom'|'Sliseag'|'Cath'|'Cuir'
const blades={
 // Length, width, depth, twist, polished edge. Cath has a flared shoulder.
 Aotrom:[13.82,.245,.104,-.55,0xc09770],
 Sliseag:[13.46,.222,.134,.35,0xe18170],
 Cath:[13.98,.303,.119,.54,0xd88965],
 Cuir:[13.63,.226,.148,-.27,0xb2bb69]
} as const
function dagger(s:Studio,{bind,y}:End,name:Blade){
 const {full,spec,horn}=s
 const [length,width,depth,twist,edge]=blades[name]
 const ring=full?[[0,1],[-.246,.82],[-.882,.088],[-1,0],[-.882,-.088],[-.246,-.82],[0,-1],[.246,-.82],[.882,-.088],[1,0],[.882,.088],[.246,.82]]:
   [[0,1],[-1,0],[0,-1],[1,0]]
 const metal=new Color(spec.plate),steel=new Color(spec.back),shine=new Color(edge)
 const rows=[
   [9.86,.165,.162],[10.32,.181,.165],[10.77,.202,.153],
   [11.31,width*(name==='Cath'?.72:1),depth*1.15],[11.79,width,depth],
   [12.26,width*(name==='Cath'?.96:.82),depth*.82],
   [mix(12.26,length,.66),width*.337,depth*.361],[length,.003,.002]
 ]
 // Keep the bevels sharp by not sharing normals across neighbouring facets.
 for(let i=0;i<ring.length;i++){
   const bevel=full?(i%6===0||i%6===5):i%2===1
   const facet=new Color().copy(metal).lerp(steel,i%3===1?.49:.23)
   if(bevel)facet.lerp(shine,full?.67:.22)
   const pigment=new Color()
   for(let j=0;j<rows.length;j++){
     const [z,ry,rx]=rows[j],t=(z-9.86)/(length-9.86)
     const a=.174+twist*ease(t*1.4),cs=Math.cos(a),sn=Math.sin(a)
     for(let k=0;k<2;k++){
       const [x0,y0]=ring[(i+k)%ring.length]
       const x=rx*x0,h=ry*y0
       pigment.copy(metal).lerp(facet,ease(t*2.74)).lerp(shine,t**9*.63)
       const ix=horn.add(V(x*cs-h*sn,y(z)+h*cs+x*sn,-z),pigment,bind(z),(i+k)*.011,t*.927)
       if(k&&j)horn.quad(ix-3,ix-1,ix,ix-2)
     }
   }
 }
}

type Barb='Feirge'|'Deigh'|'Glane'|'Sgaeyl'
const barbs={
 // Pairs, reach, sweep, blade width and first barb position.
 Feirge:[9,.502,.613,.149,8.96],
 Deigh:[13,.464,.535,.111,8.68],
 Glane:[9,.617,.618,.103,9.13],
 Sgaeyl:[12,.559,.601,.139,8.77]
} as const
function barbed(s:Studio,{bind,y}:End,name:Barb){
 const {full,spec,hide,horn}=s
 const [count,reach,slant,width,start]=barbs[name]
 const n=full?count:Math.ceil(count*.61)
 const spine:Ring[]=[[0,1.46,-9.16,.19],[0,1.32,-9.91,.196],[0,1.22,-10.76,.166],
  [0,1.16,-11.79,.136],[0,1.153,-12.33,.088],[0,1.14,-12.77,.042],[0,1.164,-13.4,.003]]
 hide.sweep(spine,full?13:6,t=>t>.77?spec.tip:spec.plate,(_,p)=>bind(-p.z),{sub:full?3:1,shape:.88})
 const root=new Color(spec.hide),plate=new Color(spec.plate),light=new Color(spec.tip)
 const leaf=name==='Feirge',rnd=random(379)
 const c=new Color()
 for(let i=0;i<n;i++){
   const t=i/(n-1),z=mix(start,12.51,t)+.066*(rnd()-.5)
   const spread=.89+.132*Math.sin(t*4.5)-.28*ease((t-.8)/.21)
   const length=reach*spread*(.901+.194*rnd()),r=width*spread*(full?1:1.26)
   const base=.218-.137*t
   const set=full?4:2
   for(let j=0;j<set;j++){
     const a=.21+.375*t+.14*(rnd()-.5)+PI*j+(j>1?PI*.5:0)
     const side=j>1?.424:1
     const at=(d:number,f:number,w:number):Ring=>[
       Math.sin(a)*d,y(z)+Math.cos(a)*d,-z-slant*f,w*r*(leaf?.466:.628),w*r]
     const p=(f:number,v:number,w:number)=>at(base+length*v*side,f*side,w*side)
     horn.sweep(full?[p(-.35,-.24,.49),p(-.094,.04,1.24),p(leaf?.288:.17,.509,leaf?.917:.709),p(.559,.829,.367),p(1,1,.018)]:
       [p(-.27,-.14,1),p(.29,.616,.717),p(1,1,.032)],full?8:4,(t,a)=>{
         c.copy(root).lerp(plate,ease(t*1.81)).lerp(light,t**3*.86)
         return c.multiplyScalar(.91+.117*Math.cos(2*a))
       },bind(z),{sub:full&&j<2?2:1,shape:leaf?.913:.794,axis:V(Math.sin(a),Math.cos(a),0)})
   }
 }
}

function stinger(s:Studio,{d,bind}:End){
 const {full,spec,hide,horn}=s
 const broad=spec.name==='Chradh'
 const k=broad?1.15:1
 const bulb:Ring[]=[[0,1.31,-10,.153],[0,1.224,-10.76,.204],[0,1.17,-11.18,.225],
   [0,1.16,-11.44,.31*k],[0,1.17,-11.78,.367*k],[0,1.225,-12.08,.289*k],[0,1.31,-12.37,.126]]
 const color=new Color(),plate=new Color(spec.plate),shell=new Color(spec.hide)
 hide.sweep(bulb,full?22:7,(t,a)=>color.copy(shell).lerp(plate,ease((t-.28)*3)*(.7+.18*Math.cos(a*6))),
   (_,p)=>bind(-p.z),{sub:full?4:1,ridge:.045,shape:.92})
 if(full){
   for(let i=0;i<4;i++){
     const [,h,z,r]=bulb[2+i]
     const [,y,b,w]=bulb[3+i]
     for(let j=0;j<9;j++){
       const a=(j+i*.5)*TAU/9
       const at=(t:number,d:number,x:number):Ring=>{
         const v=d*mix(r,w,t)
         return [v*Math.sin(a),mix(h,y,t)+v*Math.cos(a),mix(z,b,t),x,x*.45]
       }
       hide.sweep([at(-.3,.79,.047),at(.34,.98,.123),at(.73,1.072,.11),at(1.29,1.1,.012)],
         7,j%3?spec.plate:spec.hide,(_,p)=>bind(-p.z),{axis:V(Math.sin(a),Math.cos(a),0),shape:.81})
     }
   }
 }
 const base=new Color(spec.claw),tip=new Color(spec.tip)
 const hook:Ring[]=[[0,1.223,-12.116,.213*k],[0,1.314,-12.343,.163*k],
   [0,1.433,-12.579,.115],[0,1.613,-12.788,.082],[0,1.86,-12.963,.047],[0,2.093,-13.018,.02],
   [0,broad?2.392:2.23,broad?-12.953:-13.019,.002]]
 horn.sweep(hook,full?14:5,t=>color.copy(base).lerp(tip,t**4*.49),d,{sub:full?4:1,shape:.88,ridge:.041})
}

function plume(s:Studio,{d,bind,y}:End){
 const {art,spec,full,hide,sail,horn}=s
 const quill=art.add([0,y(11.79),-11.79],d,'Quill')
 const fringe=art.add([0,1.091,-13.052],quill,'Vanes')
 const flex=(z:number):Weight=>z<11.68?bind(z):z<12.31?[d,quill,ease((z-11.68)/.63)]:[quill,fringe,ease((z-12.75)/.966)]
 const c=new Color(),amber=new Color(spec.hide),honey=new Color(spec.plate),light=new Color(0xffeab7)
 hide.sweep([[0,1.233,-10.59,.13],[0,1.162,-11.426,.151],[0,1.15,-11.771,.151],
  [0,1.09,-12.004,.109],[0,.981,-12.69,.008]],full?12:5,t=>c.copy(amber).lerp(honey,t),
  (_,p)=>flex(-p.z),{sub:full?3:1})
 const count=full?17:7
 for(let i=0;i<count;i++){
   const central=i===0,sign=i%2?-1:1,pair=Math.ceil(i*.5)
   const k=pair/Math.ceil((count-1)*.5),a=2.4*i
   const axis=central?.85:1.028+.51*Math.cos(a)
   const z0=10.81+.51*k,span=central?3.924:3.66-1.226*k+.211*Math.cos(a*5)
   const spread=central?0:sign*(.029+.568*k)
   const curl=.213+.127*Math.sin(a*2)
   const n=full?21:7,across=full?6:2
   const at=(t:number,r:number):Ring=>{
      const z=z0+span*t
      const radiate=ease(t*1.916)*spread*(1-.321*t*t)
      const w=(central?.284:.217-.061*k)*Math.max(0,Math.sin(t*PI))**.666*ease(t*4.4)
      const cut=.947+.07*Math.cos(14.67*t+2*a)-.172*Math.abs(r)**4*Math.sin(61*t+a)
      const folded=.05*Math.cos(t*5.89+a)*t
      const off=r*w*cut
      const x=.167*Math.cos(a)*ease(t*2.37)+off*Math.cos(axis)+folded
      const h=y(z)+radiate-curl*Math.sin(PI*t)+.116*t*t+off*Math.sin(axis)
      return [x,h,-z-.548*Math.abs(r)*w,.016*(1-t*.94)]
   }
   for(let j=0;j<=n;j++){
     const t=j/n
     for(let l=0;l<=across;l++){
       const r=l/across*2-1
       const [x,h,z]=at(t,r)
       c.copy(amber).lerp(honey,.3+.39*t).lerp(light,t*t*.53+.17*Math.abs(r))
       c.multiplyScalar((.82+.18*Math.cos(a*2+t*3-r))*(.914+.1*Math.sin(73*t+a)))
       const ix=sail.add(V(x,h,z),c,flex(-z),.014*i+r*.046,t*.733)
       if(j&&l)sail.quad(ix-across-2,ix-across-1,ix,ix-1)
     }
   }
   if(full){
     horn.sweep(Array.from({length:n+1},(_,j)=>at(j/n,0)),4,
       t=>c.copy(honey).lerp(light,.16+.84*t),(_,p)=>flex(-p.z))
     // Fine curved barbs float just beyond the vanes. They use the
     // same flexible quill joints as the shaft along their full length.
     for(let j=0;j<9;j++){
       const from=.169+j*.076+.019*Math.cos(a+j*2.36)
       for(let l=0;l<=4;l++){
         const f=l/4
         for(let k=0;k<2;k++){
           const r=sign*(.604+.799*f+.113*(k-.5)*(1-f))
           const [x,h,z]=at(from+f*.172,r)
           c.copy(honey).lerp(light,.39+.49*f)
           const ix=sail.add(V(x,h,z),c,flex(-z),k*.05,f*.44)
           if(l&&k)sail.quad(ix-3,ix-2,ix,ix-1)
         }
       }
     }
   }
 }
 return [quill,fringe]
}

/** The terminal silhouette stays in the flying model even at distance. */
export function tip(s:Studio,tail:number[]):number[]{
 const end=terminal(s,tail)
 const {name}=s.spec
 switch(name){
   case 'Andarna':return plume(s,end)
   case 'Tairn':mace(s,end);break
   case 'Baide':case 'Chradh':stinger(s,end);break
   case 'Aotrom':case 'Sliseag':case 'Cath':case 'Cuir':dagger(s,end,name);break
   case 'Feirge':case 'Deigh':case 'Glane':case 'Sgaeyl':barbed(s,end,name);break
 }
 return []
}
