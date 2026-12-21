import * as T from 'three'
import {V} from '../scene/kit'
import {mix,clamp,ease,PI} from '../sim/course'
import {type Weight,type Point3,type Ring,vec,point} from './loft'
import type {Studio} from './anatomy'
import type {DragonName} from './bonds'

// Span measured from the shoulder, chord, wrist height offset, depth
// of each trailing scallop, length of the thumb claw, sweep and extent of
// the leading finger. In flight those last two define the wingtip silhouette.
const plan:Record<DragonName,[number,number,number,number,number,number,number]>={
 Tairn:  [1.06,1.11,.411,.143,1.19,.235,.35],
 Andarna:[.698,.78,.37,.221,.65,.82,-1.21],
 Feirge: [1.04,.967,.28,.169,1.04,-1.24,.611],
 Aotrom: [.98,1,.097,.138,.96,.335,-.41],
 Sliseag:[1.02,1.076,.21,.176,1.14,.546,.31],
 Deigh:  [1.03,1.04,.12,.131,1.07,-.674,.713],
 Baide:  [.957,.948,.421,.19,1.11,-.857,-.131],
 Cath:   [.989,1.054,.555,.116,.923,.829,-.71],
 Glane:  [1.086,.922,-.129,.197,1.01,-1.675,.957],
 Cuir:   [.972,1.093,.487,.136,.991,.128,-.72],
 Sgaeyl: [1.089,1.046,.237,.181,1.18,-.967,.643],
 Chradh: [1.013,1.13,.644,.122,1.11,-.211,-.094]
}

// The broad-winged adults drape the wrist further down the flank.
// Scorpion tails require room to rise inside the leading edge.
const rest:Record<DragonName,number>={
 Tairn:.637,Andarna:.535,Feirge:.669,Aotrom:.683,Sliseag:.632,Deigh:.586,
 Baide:.478,Cath:.773,Glane:.557,Cuir:.743,Sgaeyl:.625,Chradh:.473
}

function span(a:Weight,b:Weight,t:number):Weight{
 const pair=(w:Weight)=>typeof w==='number'?[w,w,0]:Array.isArray(w)?w:[w.ids[0],w.ids[1],w.amount[1]]
 const [i,j,q]=pair(a),[k,l,r]=pair(b)
 return {ids:[i,j,k,l],amount:[(1-t)*(1-q),(1-t)*q,t*(1-r),t*r]}
}

export function makeWing(s:Studio,u:number){
 const {art,full,core,hide,horn,sail,spec}=s
 const [reach,chord,arch,split,talon,sweep,lead]=plan[spec.name]
 const p=(x:number,y:number,z:number):Point3=>[
   u*(.911+(x-.911)*reach),
   4.053+(y-4.053)*Math.sqrt(reach)+arch*ease((x-1)/5),
   1.171+(z-1.171)*chord+sweep*ease((x-6.42)/10)
 ]
 const root=p(.911,4.053,1.171),elbow=p(3.573,4.994,-.42),wrist=p(6.411,5.735,2.841)
 const upper=art.add(root,core,'Wing root')
 const lower=art.add(elbow,upper,'Wing elbow')
 const carpal=art.add(wrist,lower,'Wing wrist')
 const dark=new T.Color(spec.back),hideTone=new T.Color(spec.hide),scale=new T.Color(spec.plate)
 const nail=new T.Color(spec.claw),light=new T.Color(spec.tip),web=new T.Color(spec.wing)
 const shade=new T.Color()
 const hand=spec.bulk**.74*reach**.4
 const arm=(t:number):Weight=>t<.17?[core,upper,ease(t*6)]:t<.56?[upper,lower,ease((t-.39)*6.06)]:[lower,carpal,ease((t-.89)*8.1)]
 const bone=(x:number,y:number,z:number,r:number,d=r):Ring=>[...p(x,y,z),r*hand,d*hand]
 const path:Ring[]=[
   bone(.911,4.053,1.171,.555,.501),bone(1.685,4.331,.854,.5,.534),
   bone(2.331,4.613,.291,.393,.516),bone(3.111,4.856,-.262,.259,.316),bone(3.573,4.994,-.42,.281),
   bone(4.091,5.135,-.018,.299,.325),bone(4.872,5.337,.93,.277),bone(5.798,5.609,2.163,.184),bone(6.411,5.735,2.841,.203)]
 const limb=new T.CatmullRomCurve3(path.map(vec))
 hide.sweep(path,full?16:7,(t,a)=>shade.copy(hideTone).lerp(dark,.12+.47*ease(t*1.84))
    .lerp(scale,.4*ease((Math.cos(a)-.46)*2)),arm,{sub:full?4:1,shape:.88,ridge:.024})
 horn.sweep([bone(3.573,4.994,-.42,.259),bone(3.84,5.106,-.686,.158),bone(4.382,5.319,-1.347,.007)],
   full?10:4,t=>shade.copy(dark).lerp(light,t**3*.77),upper,{sub:full?3:1})
 if(full){
   // Scutes on the extensor muscles, graduating into the thin forearm.
   for(let i=0;i<6;i++){
     const t=.146+.059*i,q=limb.getPoint(t),r=hand*(.594-.061*i)
     const at=(f:number,d:number,w:number):Ring=>[q.x+u*f*r,q.y+d*r,q.z-f*r*.87,w*r,w*r*.693]
     hide.sweep([at(-.41,.655,.235),at(-.063,.867,.44),at(.396,1.01,.318),at(.997,1.138,.025)],
       9,i%2===0?scale:hideTone,arm(t),{sub:2,shape:.811})
   }
 }
 // The enlarged wrist ends in a recurved claw above the five flight fingers.
 hide.ellipsoid(wrist,[.324*hand,.294*hand,.39*hand],carpal,hideTone,full?14:6)
 const hook=(x:number,y:number,z:number,r:number):Ring=>[
   wrist[0]+u*x*talon,wrist[1]+y*talon,wrist[2]+z*talon,r*hand,r*hand*1.182]
 horn.sweep([hook(-.17,.013,-.218,.14),hook(.033,.144,.079,.203),hook(.122,.221,.322,.161),
    hook(.152,.208,.526,.111),hook(.135,.091,.701,.068),hook(.091,-.173,.799,.005)],full?13:5,
   t=>shade.copy(hideTone).lerp(nail,ease((t-.211)*2.79)).lerp(light,t**5*.55),carpal,
   {sub:full?4:1,shape:.82,ridge:.041})
 const spars:[Point3,Point3][]=[
    [p(10.141+.24*lead,5.991,3.471),p(16.426+lead,4.593+(spec.name==='Glane'?1.03:0),1.36)],
    [p(9.481,5.891,1.894),p(14.851,4.266,-1.838)],
    [p(8.556,5.811,.228),p(12.367,3.915,-4.817)],
    [p(7.147,5.463,-1.094),p(8.211,3.268,-6.593)],
    [p(5.632,5.048,-1.421),p(4.437,3.326,-6.796)]
 ]
 const digits=spars.map(([knuckle,tip],j)=>{
   const bone=art.add(wrist,carpal,'Wing ray '+j)
   const joint=art.add(knuckle,bone,'Finger '+j)
   const q0=vec(wrist),q1=vec(knuckle),q2=vec(tip)
   const path=new T.CatmullRomCurve3([q0,q1,q1.clone().lerp(q2,.66).add(V(.113*u,.29,.109)),q2])
   const bind=(t:number):Weight=>[bone,joint,ease((t-.293)*9.52)]
   const at=(t:number)=>path.getPoint(t)
   const r=(j===0?.231:.133)*hand
   const nodes=Array.from({length:full?19:6},(_,n):Ring=>{
     const t=n/(full?18:5),thick=r*(1-t*.878)*(.843+.29*ease(1-Math.abs(t-.33)*19))+.009
     return [...point(at(t)),thick,thick*.914]
   })
   hide.sweep(nodes,full?10:4,(t,a)=>shade.copy(dark).lerp(hideTone,.451+.184*Math.cos(a)+.29*t),t=>bind(t),{scale:.94})
   if(full){
     hide.ellipsoid(knuckle,[r*.961,r*.905,r*.977],joint,hideTone,9)
     if(j===0)horn.sweep([[...knuckle,.115],[q1.x+.243*u,q1.y+.129,q1.z+.268,.078],
       [q1.x+.422*u,q1.y+.206,q1.z+.346,.003]],8,t=>shade.copy(nail).lerp(light,t*t*.72),joint,{sub:3})
   }
   const tipPoint=q2.clone().sub(at(.92)).multiplyScalar(.732*talon).add(q2)
   tipPoint.y-=.131
   horn.sweep([[...point(at(.965)),.055],[...tip,.042],[...point(tipPoint),.003]],full?7:3,
     t=>shade.copy(nail).lerp(light,t*t),joint)
   return {bone,joint,at,bind}
 })

 // Carry the proximal panel back along the actual forearm, including the
 // joint weights. This keeps it attached even with a fully flexed wrist.
 const spine=new T.CatmullRomCurve3([vec(elbow),V(2.813*u,4.314,-.575),V(.766*u,3.741,-1.044),V(.328*u,3.25,-2.031)])
 const inner={
   at:(t:number)=>t<.5?limb.getPoint(1-t):spine.getPoint((t-.5)*2),
   bind:(t:number):Weight=>t<.5?arm(1-t):t<.566?[upper,lower,.5*(1-ease((t-.5)*15.16))]:[upper,core,ease((t-.566)*4.39)]
 }
 const rays=[...digits,inner]
 const tissue=dark.clone().lerp(web,.139),vein=tissue.clone().lerp(hideTone,.37)
 const scar=new T.Color(0xce9e85)
 const worn=spec.name==='Tairn'||spec.name==='Chradh'
 for(let j=0;j<rays.length-1;j++){
    const a=rays[j],b=rays[j+1]
    const across=full?20:6,along=full?32:8
    const scars=full&&worn&&u===1&&(j===2||spec.name==='Tairn'&&j===1)
    const branches=Array.from({length:3},(_,i)=>.236+.171*i+.018*Math.sin(j*5.64+i))
    const curve=(t:number,k:number)=>{
      const gap=clamp(Math.sin(k*PI))
      const tear=worn&&j===3?.073*ease(1-12*Math.abs(k-(u>0?.32:.68))):0
      const chip=worn?.023*Math.sin(k*PI*13+j*3.96+u)*gap:0
      const tt=t-t**5*(gap**.75*split*(j===4?1.185:1)+tear+chip)
      const q=a.at(tt).lerp(b.at(tt),k)
      q.y+=gap*(.099+.307*t)*Math.sin(t*2.816)
      q.y+=.051*Math.sin(k*PI*7+2*t)*t*gap
      return q
    }
    const bind=(t:number,k:number)=>span(a.bind(t),b.bind(t),k)
    for(let m=0;m<=along;m++){
       for(let n=0;n<=across;n++){
          let k=n/across,t=m/along,mark=0
          if(scars){
             // Compress two crossing strips of membrane into healed ridges.
             // They are part of the surface, so no decal can lift on a fold.
             const x=k-.5,y=t-.5
             const dx=x*(.108+.892*ease(Math.abs(x)*3.1))
             const dy=y*(.126+.874*ease(Math.abs(y)*4.9))
             k=mix(k,.5+dx,Math.sin(t*PI))
             t=mix(t,.5+dy,Math.sin(k*PI))
             k+=4*k*(1-k)*Math.sin(t*PI)*(-.534*dy+.009*Math.sin(36*dy))
             t+=4*t*(1-t)*Math.sin(k*PI)*(.277*dx+.006*Math.sin(30*dx))
             if(!x)mark=(j===2?.54:.271)*ease((.221-Math.abs(y+.052))/.144)
             if(!y)mark=(j===2?.61:.279)*ease((.343-Math.abs(x-.046))/.201)
          }
          const gap=clamp(Math.sin(k*PI)),p=curve(t,k)
          p.y+=mark*.061
          // Tapering blood vessels are embedded in the membrane. Separate
          // subpixel tubes would catch the sun in a row of bright sparks.
          let vessel=0
          if(full)for(let i=0;i<branches.length;i++){
            const f=(t-branches[i])/.268
            if(f<=0||f>=1)continue
            const delta=(i===1?1-k:k)-f*.34
            vessel+=ease(1-Math.abs(delta)/.066)*(1-f)*ease(gap*6)
          }
          p.y-=vessel*.019
          const density=(.4+.6*gap**.42)*ease((t+.043)*2.36)*(.53+.47*ease((1-t)*21.2))
          const pigment=spec.name==='Andarna'?1.09:spec.name==='Deigh'?.84:spec.name==='Cuir'?.79:.93
          const c=shade.copy(tissue).lerp(web,density*(j===0?.711:j===4?.841:1)*pigment)
            .lerp(vein,.45*vessel).lerp(scar,mark)
          const ix=sail.add(p,c,bind(t,k),k+.247*j+.065*u,t*1.71+.409*j)
          if(m>1&&n)sail.quad(ix-across-2,ix-across-1,ix,ix-1)
          else if(m===1&&n)sail.triangle(ix-across-2,ix,ix-1)
       }
    }
    if(full){
       // The trailing edge has a keratin thread.
       const seam=Array.from({length:across+1},(_,k):Ring=>[...point(curve(1,k/across)),.024])
       horn.sweep(seam,5,vein,t=>bind(1,t))
    }
 }
 // The axillary web bridges humerus and flank. Its outside edge follows
 // the same samples and bone weights as the last membrane panel above.
 const rootRows=full?12:3,fold=full?5:2
 for(let j=0;j<=rootRows;j++){
   const t=j/rootRows,front=.5*(1-t),rear=.5+.375*t
   for(let i=0;i<=fold;i++){
     const k=i/fold
     const position=limb.getPoint(front).lerp(inner.at(rear),k)
     position.y+=.048*t*Math.sin(PI*k)
     const c=shade.copy(hideTone).lerp(tissue,k)
     const ix=sail.add(position,c,span(arm(front),inner.bind(rear),k),k,t)
     if(i&&j>1)sail.triangle(ix-fold-2,ix-fold-1,ix)
     if(i&&j)sail.triangle(ix-fold-2,ix,ix-1)
   }
 }
 // The thicker forward membrane follows both arms to the base of the thumb.
 const segments=full?32:8,depth=full?6:3
 for(let j=0;j<=segments;j++){
    const t=j/segments
    const edge=vec(root).lerp(vec(wrist),t)
    edge.y+=Math.sin(t*PI)*.145
    edge.z-=Math.sin(t*PI)*.441
    for(let i=0;i<=depth;i++){
       const f=i/depth
       const position=edge.clone().lerp(limb.getPoint(t),f)
       position.y+=Math.sin(t*PI)*.17*Math.sin(PI*f)
       const c=shade.copy(dark).lerp(tissue,Math.sin(f*PI)*Math.sin(t*PI))
       const ix=sail.add(position,c,span([upper,lower,ease((t-.249)*2)],arm(t),f),t,f)
       if(i&&j>1)sail.triangle(ix-depth-2,ix-depth-1,ix)
       if(i&&j&&j<segments)sail.triangle(ix-depth-2,ix,ix-1)
    }
 }
 return {u,upper,lower,carpal,digits,fold:rest[spec.name]}
}
