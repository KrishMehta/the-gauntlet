import { CatmullRomCurve3, Color } from 'three'
import { V, random } from '../scene/kit'
import { clamp, ease, mix, PI, TAU } from '../sim/course'
import type { Studio } from './anatomy'
import type { DragonName } from './bonds'
import { point, vec, type Point3, type Ring, type Weight } from './loft'

// Scale height, sweep, breadth, number, webbing. These control the silhouette
// along the spine, separately from each dragon's crown and tail armament.
const crests:Record<DragonName,number[]> = {
  Tairn:[.89,.87,1.34,39,.42],  Andarna:[.25,.97,.76,42,0],
  Feirge:[.76,.76,1.11,34,.67], Aotrom:[.55,.79,1.4,33,.31],
  Sliseag:[.94,.97,1.33,31,.32],Deigh:[.84,.68,1.06,42,.4],
  Baide:[.69,.56,.97,32,.18],   Cath:[.64,.83,.89,41,.57],
  Glane:[.58,.86,.7,35,.21],    Cuir:[.48,.52,1.52,30,.51],
  Sgaeyl:[.97,.69,.98,43,.22],  Chradh:[.56,.8,1.45,33,0]
}

export function spine(s:Studio){
 const {art,full,core,neck,throat,atlas,head,hide,horn,sail,spec}=s
 const tail:number[]=[]
 const profile:Ring[]=[
   [0,1.16,-11.9,.017,.019],[0,1.16,-11.79,.118,.118],[0,1.22,-10.76,.145,.151],
   [0,1.46,-9.16,.222,.24],[0,1.79,-7.62,.339,.353],[0,2.22,-6.06,.493,.476],
   [0,2.76,-4.59,.664,.613],[0,3.08,-3.25,.837,.796],[0,3.2,-2.34,1.039,.989],
   [0,3.22,-1.71,1.165,1.061],[0,3.216,-.67,1.124,1.168],[0,3.264,.28,1.30,1.356],
   [0,3.43,1.22,1.4,1.466],[0,3.66,1.98,1.254,1.239],[0,4.046,2.58,1.049,1.102],
   [0,4.71,3.06,.897,.914],[0,5.27,3.57,.759,.79],[0,5.64,4.13,.725,.709],
   [0,5.813,4.72,.732,.738],[0,5.85,5.31,.599,.557],[0,5.83,5.53,.198,.204]
 ]
 const [height,sweep,breadth,number,fins]=crests[spec.name]
 const juvenile=spec.name==='Andarna'
 for(let i=3;i<profile.length;i++){
   const r=profile[i]
   const delta=(spec.bulk-1)*ease((i-3)/4)*(.86-.23*ease((i-11)/6))
   const collar=ease((i-10)/5)*(1-ease((i-16)/3.2))
   const mass=juvenile?.061:spec.name==='Feirge'||spec.name==='Glane'?.123:
     spec.name==='Chradh'||spec.name==='Sliseag'||spec.name==='Tairn'?.361:.26
   r[3]*=1+delta+mass*collar
   r[4]!*=1+.85*delta+mass*collar*.83
 }
 for(let i=8;i>0;i--){
   const r=profile[i]
   tail.push(art.add([0,r[1],r[2]],tail.at(-1)??core,'Tail '+(9-i)))
 }
 // Use the longitudinal station for all the vertices on one section.
 // The plates follow their skin, even when the throat folds during a roar.
 const bind=(t:number):Weight=>{
    if(t<9){
      if(t<=1)return tail.at(-1)!
      const j=8-Math.floor(t)
      return [j===0?core:tail[j-1],tail[j],ease(9-j-t)]
    }
    if(t<11.84)return core
    if(t<14)return [core,neck,ease((t-11.84)/2.16)]
    if(t<16)return [neck,throat,ease((t-14)/2)]
    if(t<17.72)return [throat,atlas,ease((t-16)/1.72)]
    return [atlas,head,ease((t-17.72)/1.65)]
 }
 const body=new CatmullRomCurve3(profile.map(vec))
 const radius=new CatmullRomCurve3(profile.map(r=>V(r[3],r[4]!,0)),false,'catmullrom',.48)
 const sample=(t:number)=>{
   const a=clamp(t/20),c=body.getPoint(a),v=body.getTangent(a)
   const {x:w,y:h}=radius.getPoint(a)
   const place=(theta:number,extrude=0)=>{
     const x=Math.sin(theta),y=Math.cos(theta)
     const f=1+.018*Math.cos(theta*6+t*.48)+.011*Math.cos(t*3.37-2*y)
     const d=y*(h*f+extrude)
     return V(x*(w*f+extrude),c.y+v.z*d,c.z-v.y*d)
   }
   return {c,w,h,v,place,b:bind(t)}
 }
 const flank=new Color(spec.hide),back=new Color(spec.back),breast=new Color(spec.belly)
 const rim=new Color(spec.plate),end=new Color(spec.tip),ink=new Color(),rnd=random(478+number)
 const n=full?40:12,N=full?117:23
 let length=0,last=profile[0][2]
 for(let i=0;i<=N;i++){
   const t=20*i/N
   const a=sample(t)
   length+=(a.c.z-last)/Math.max(.43,a.v.z)
   last=a.c.z
   for(let j=0;j<=n;j++){
     const theta=TAU*j/n,y=Math.cos(theta)
     const shade=(.96+.077*Math.cos(t*3.64-y)*Math.cos(theta*8)+.063*Math.sin(t*12+y*6))*(
        1-.33*ease((y-.33)*2)-.18*ease((-y-.64)*4))
     ink.copy(flank).lerp(back,ease((y-.21)*1.47)*.88).lerp(breast,ease((-y-.47)*3.14))
     const id=hide.add(a.place(theta),ink.multiplyScalar(shade),a.b,j/n*4,length*.47)
     if(j&&i)hide.quad(id-n-2,id-1,id,id-n-1)
     if(j===n)hide.seams.push([id-n,id])
   }
 }
 // A central keel with swept, ridged blades. The small web at their bases
 // shares the adjacent vertebrae instead of sliding when the head turns.
 let previous:{base:Point3;peak:Point3;b:Weight}|undefined
 const count=full?number:Math.round(number*.57)
 for(let j=0;j<count;j++){
   const t=3.36+15.15*(j+rnd()*.17)/(count-1)
   const {w,place,v,b}=sample(t)
   const collar=ease((t-12.18)/4.2)
   const peak=height*(.8+rnd()*.35)*(.42+.62*collar)*ease((t-2.04)/4)
   const r=Math.min(breadth*(.104+.027*collar),w*.31)
   const at=(f:number,x:number):Ring=>{
     const a=place(0,peak*(f-.093)-r*.49*(1-f))
     const d=peak*sweep*(.18*f+.81*f*f)
     return [Math.sin(j*6.73)*.042*f,a.y-d*v.y,a.z-d*v.z,r*x,r*1.62*x]
   }
   const path=full?[at(0,1.06),at(.22,1),at(.48,.731),at(.75,.43),at(1,.025)]:[at(-.1,1.2),at(.46,.75),at(1,.04)]
   horn.sweep(path,full?8:4,f=>ink.copy(back).lerp(rim,f*.91).lerp(end,ease((f-.79)*4)*.62),b,{shape:.83,ridge:.096})
   const base=point(place(0)),p=point(vec(at(fins,1)))
   if(fins&&t>13.13&&previous){
     const a=sail.add(vec(previous.base),back,previous.b,.2,0)
     sail.add(vec(base),back,b,.81,0)
     sail.add(vec(p),rim,b,.81,.67)
     sail.add(vec(previous.peak),rim,previous.b,.2,.67)
     sail.quad(a,a+1,a+2,a+3)
   }
   previous={base,peak:p,b}
 }
 if(!full)return tail
 // Overlapping articulated shields from belly to chin. The V of each
 // shingle stays raised as the throat swells, with a dark, rolled bevel.
 for(let j=0;j<33;j++){
    const t=5.89+j*.386
    const w=mix(.62,.81,ease((t-8)/5))
    const base=.81+rnd()*.19
    for(let i=0;i<=5;i++){
      const f=i/5
      for(let k=0;k<=12;k++){
        const u=k/6-1,a=Math.abs(u)
        const z=t+.551*f+.244*a**.83*(1-.54*f)
        const ridge=[.001,.087,.086,.057,.021,-.036][i]
        const scale=sample(z)
        const extra=ridge*(1-.61*a*a)+.038*(1-a)-.035*a**6
        const p=scale.place(PI+w*u*(.935+.065*Math.sin(f*PI)),extra)
        ink.copy(breast).lerp(flank,.27*a**3).multiplyScalar(base*[.36,1,.97,.87,.61,.46][i]*(1-.21*a))
        const ix=horn.add(p,ink,scale.b,k/27,(t+f*.62)*.35)
        if(i&&k)horn.quad(ix-14,ix-1,ix,ix-13)
      }
    }
 }
 // Smaller pointed osteoderms overlap the hide along both sides of the
 // neck, along the back and all the way to the base of the tail blades.
 for(const side of [-1,1])for(let row=0;row<5;row++){
   const count=row>2?24:38
   for(let j=0;j<count;j++){
     const t=(row>2?9.58:3.61)+(j+.53*(row%2)+rnd()*.137)/(count-.4)*(row>2?8.82:14.83)
     const a=(.299+row*.352+.052*Math.cos(t*1.9+row*.46)+rnd()*.051)*side
     const lift=(.052+.114*ease((t-11)/5.31))*(1.23-row*.145)*Math.min(1,sample(t).w*2)
     const width=.188+rnd()*.08
     const len=.48+.25*rnd()
     const value=.44-rnd()*.17+.07*Math.sin(t*.9+row)
     for(let i=0;i<=4;i++){
       const f=i/4,z=t+len*(f-.54)
       const p=sample(z)
       for(let k=0;k<=4;k++){
         const lateral=(k/2-1),u=Math.abs(lateral)
         const depth=lift*(1-.52*u**1.43)*(1-f**2)*[1,.925,.73,.32,0][i]-.03*(i===4?2:1)*(.5+u)
         const theta=a+lateral*width*[.028,.56,.957,1,.69][i]
         const pigment=ink.copy(row>=2?flank:back).lerp(rim,value+.42*(1-f)).multiplyScalar(1-.24*u-.41*f)
         const ix=hide.add(p.place(theta,depth),pigment,p.b,(k+row)*.047,(f*.32+t)*.38)
         if(i&&k)hide.quad(ix-6,ix-1,ix,ix-5)
       }
     }
   }
 }
 return tail
}
