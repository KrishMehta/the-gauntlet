import { Color } from 'three'
import { V } from '../scene/kit'
import { ease,mix,PI } from '../sim/course'
import type { DragonName } from './bonds'
import type { Studio } from './anatomy'
import type { Point3, Ring, Weight } from './loft'

const cross=(a:number,c:number,t:number):Weight=>[a,c,ease(t)]

function toes(s:Studio,x:number,y:number,z:number,paw:number,front:boolean,sign:number){
 const {spec,hide,horn,full}=s
 const juvenile=spec.name==='Andarna'
 const broad=(front?1.075:.93)*(.58+.42*spec.bulk)
 const talon=juvenile?.4:spec.name==='Tairn'?1.18:spec.name==='Sgaeyl'?1.15:1
 const nail=new Color(spec.claw),ridge=new Color(spec.tip),tone=new Color()
 const digits=front||juvenile?4:3
 const pad=new Color(spec.hide),light=new Color(spec.plate)
 if(juvenile)pad.lerp(new Color(spec.belly),.47)
 hide.ellipsoid([x,y+.02,z+.083],[.562*broad,y+.02,.662*broad],paw,pad,full?17:7,[0,sign*.067,0],.855)
 for(let j=0;j<digits;j++){
   const u=(j/(digits-1)-.5)*2,a=Math.abs(u),side=u*broad
   const xx=x+.436*side,zz=z+(.657-.158*a+.046*u*sign)*broad
   const size=(front?.171:.193)*broad*(1.08-.055*a)
   const p=(dx:number,h:number,d:number,w:number,k=1):Ring=>[xx+side*dx,h,zz+d*broad,w*size,w*.165*k]
   const rings=[p(-.234,.306,-.547,.73),p(-.072,.265,-.222,1.04,1.13),
     p(.003,.217,-.016,1.087,1.12),p(.045,.231,.113,1.051,1.17),
     p(.081,.204,.221,.932,1.081),p(.098,.194,.271,.59,1)]
   hide.sweep(rings,full?12:5,(f,h)=>tone.copy(pad).lerp(light,.31*ease(1-Math.abs(.62-f)*4))
     .multiplyScalar((.71+.29*ease(Math.cos(h)+.41))*(1-.26*ease((f-.833)*6.17))),paw,
     {sub:full?2:1,shape:.86,scale:.85})
   if(full)for(let k=0;k<3;k++){
     // A short ridge immediately behind each nail marks the folded skin.
     const h=.336+.061*Math.sin(k*.94+.29),a=(k-1)*.084
     hide.sweep([p(-.015+a*.15,h-.058,a+.154,.48,.39),p(.019+a*.15,h,a+.091,.814,.28),
       p(.021+a*.15,h-.007,a+.021,.792,.29),p(.012+a*.15,h-.055,a-.054,.39,.26)],
       7,f=>tone.copy(pad).lerp(light,.41*f).multiplyScalar(.94),paw,{shape:.87})
   }
   const claw=[
     p(.041,.193,.131,.61,.72),p(.088,.235,.202,.771,.8),
     p(.102,.252,.235+.051*talon,.72,.72),p(.118,.248,.235+.166*talon,.62,.591),
     p(.146,.181,.24+.278*talon,.4,.357),p(.163,.106,.244+.332*talon,.191,.178),
     p(.158,.014,.252+.354*talon,.012,.011)]
   horn.sweep(full?claw:[claw[0],claw[3],claw[6]],full?11:5,(f,h)=>tone.copy(nail)
     .lerp(ridge,.12*ease(f*3)+.22*f**4).multiplyScalar(.84+.116*Math.cos(h*7)+.074*Math.sin(h*11+f)),
     paw,{sub:full?2:1,shape:.826,ridge:.017,scale:1.05})
 }
}

// Individual stance in metres. Positive stride advances the right forepaw
// and left hind paw. The long-boned fliers keep their feet closer together.
const stance:Record<DragonName,[number,number,number]>={
  // half-width adjustment, stride, reach
  Tairn:[.283,-.37,.153], Andarna:[-.14,.373,.051],
  Feirge:[-.176,.154,-.14], Aotrom:[.131,.363,.136],
  Sliseag:[.243,-.317,.119], Deigh:[.042,.286,.072],
  Baide:[.239,-.344,.227], Cath:[-.065,.118,-.31],
  Glane:[-.157,-.22,.132], Cuir:[.14,.254,.278],
  Sgaeyl:[.318,-.381,.266], Chradh:[.323,.334,.021]
}

export function leg(s:Studio,u:number,front:boolean){
 const {art,full,core,hide,horn,spec}=s
 const axis=front?-1:1
 const root:Point3=front?[u*.97,3.74,1.45]:[u*.862,3.37,-1.67]
 const knee:Point3=front?[u*1.58,2.19,.916]:[u*1.54,2.08,-.589]
 const hock:Point3=front?[u*1.735,.79,2.395]:[u*1.756,.95,-2.531]
 const foot:Point3=front?[u*1.84,.272,2.937]:[u*1.757,.282,-1.749]
 const [span,stride,reach]=stance[spec.name]
 const step=front?reach+u*stride:-.065-u*stride*.68
 const spread=u*span*(front?1:.52)
 knee[0]+=spread*.5; knee[2]+=step*.361
 hock[0]+=spread*.81; hock[2]+=step*.81
 foot[0]+=spread; foot[2]+=step
 const shoulder=art.add(root,core,front?'Shoulder':'Hip')
 const elbow=art.add(knee,shoulder,front?'Elbow':'Knee')
 const wrist=art.add(hock,elbow,'Hock')
 const paw=art.add(foot,wrist,'Foot')
 const avg=(a:Point3,b:Point3,k:number,r:number,h=r):Ring=>
    [mix(a[0],b[0],k),mix(a[1],b[1],k),mix(a[2],b[2],k),r,h]
 const young=spec.name==='Andarna'
 const muscle=young?1:1+.082*spec.bulk
 const a=(front?.795:.906)*spec.bulk*muscle,b=(front?.5:.446)*(.29+.71*spec.bulk)*muscle
 const skin=new Color(spec.hide),scale=new Color(spec.plate),back=new Color(spec.back),tip=new Color(spec.tip)
 const tone=new Color()
 const underLeg=(f:number):Weight=>cross(elbow,wrist,(f-.631)*5.3)
 const bind=(f:number):Weight=>f<.135?cross(core,shoulder,f/.135):f<.42?
    cross(shoulder,elbow,(f-.274)*5.5):f<.838?underLeg(f):cross(wrist,paw,(f-.838)*6.36)
 // The skin widens across the deltoid and forearm and then narrows into
 // two cords above the wrist. Do not let shoulder plates ride the elbow.
 hide.sweep([
   [root[0]-.28*u,root[1]+.258,root[2],a*.44,a*.68],
   avg(root,knee,.07,a*.895,a*1.045),avg(root,knee,.295,a,a*1.074),
   avg(root,knee,.548,a*.876,a*.944),avg(root,knee,.837,b*1.14,b*1.21),
   [...knee,b*1.085,b*1.13],avg(knee,hock,.221,b*1.182,b*1.235),
   avg(knee,hock,.497,b*1.007,b*.967),avg(knee,hock,.792,b*.785,b*.761),
   [...hock,b*.782,b*.817],avg(hock,foot,.437,b*.799,b*.794),
   [foot[0],foot[1]+.118,foot[2]-.054,b*.871,.284],[foot[0],foot[1],foot[2]+.163,.297,.15]
 ],full?23:8,(t,angle)=>{
   const side=u*Math.sin(angle)
   return tone.copy(skin).lerp(back,.44*ease((t-.693)*4)+.22*(1-ease(t*6)))
     .lerp(scale,.18*ease((side+.18)*1.24)).multiplyScalar((.91+.091*Math.sin(47*t+angle*6)+.067*Math.cos(26*t))*(.71+.29*ease(side+.98)))
 },bind,{sub:full?3:1,ridge:.039,shape:.932,axis:V(0,0,1),scale:.51})
 toes(s,...foot,paw,front,u)
 if(full){
   const at=(k:number,angle:number,offset:number):Point3=>{
     const p=avg(knee,hock,k,0)
     const size=b*(.829+.295*Math.cos(PI*k)+.103*Math.sin(PI*k))
     const dx=Math.sin(angle),dy=Math.cos(angle)
     return [p[0]+dx*(size+offset),p[1]+dy*(size+offset)*.742,p[2]-axis*dy*(size+offset)*.67]
   }
   for(let k=0;k<8;k++){
     const t=.125+.101*k
     const bone=underLeg((t*4+5)/12)
     for(const sign of [-1,0,1]){
       const a=sign*.735+.091*u
       // Swept overlapping knuckle scales follow the changing tendon radius.
       const r=b*(.286-.065*t)
       const samples:Ring[]=[
          [...at(t+.099,a,.085),.012,.009],
          [...at(t+.014,a,.009),r*1.42,r*.679],
          [...at(t-.062,a,-.069),r*1.22,r*.78],
          [...at(t-.107,a,-.16),r*.4,r*.23]]
       hide.sweep(samples,8,f=>tone.copy(skin).lerp(scale,(1-f)*.655).multiplyScalar(1-.33*f),bone,
         {twist:.087*sign,shape:.82,scale:.85})
     }
   }
   const scaleSize=young?.4:spec.name==='Chradh'||spec.name==='Sliseag'?1.14:1
   for(let j=0;j<6;j++){
     const t=.112+.091*j,center=avg(root,knee,t,0)
     const p=center[0]+u*a*(.668+.224*Math.sin(PI*t*1.67))
     const len=(.21+.046*Math.cos(j*3.815))*scaleSize
     const r=a*(.316-.013*j)
     hide.sweep([[p-u*.135,center[1]-.254,center[2]+.133,r*.48,r*.617],
       [p+u*.017,center[1]-.069,center[2],r*.725,r*1.33],
       [p+u*.619*len,center[1]+.077,center[2]-.137,r*.51,r],
       [p+u*len,center[1]+.214,center[2]-.235,r*.047,.022]],11,
        f=>tone.copy(skin).lerp(scale,f*f*.689).lerp(back,(1-f)**3*.77),shoulder,{sub:2,ridge:.023})
   }
   const spur=(front?.68:.47)*scaleSize
   horn.sweep([[knee[0],knee[1]+.08,knee[2]+axis*.1,.246],
     [knee[0]+u*.11,knee[1]+.127,knee[2]+axis*.29,.203],
     [knee[0]+u*.186,knee[1]+.241,knee[2]+axis*spur,.061],
     [knee[0]+u*.23,knee[1]+.338,knee[2]+axis*(spur+.062),.006]],10,
     f=>tone.copy(back).lerp(scale,f).lerp(tip,.53*f**3),elbow,{sub:2})
 }
 const rest=[shoulder,elbow,wrist,paw].map(j=>art.bones[j].position.clone())
 return {front,u,shoulder,elbow,wrist,paw,rest,foot}
}
