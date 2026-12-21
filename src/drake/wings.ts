import * as T from 'three'
import {V} from '../scene/kit'
import {mix,clamp,ease,PI} from '../sim/course'
import {type Weight,type Point3,type Ring,vec,point} from './loft'
import type { Studio } from './anatomy'

function span(a:Weight,b:Weight,t:number):Weight{
 const pair=(w:Weight)=>typeof w==='number'?[w,w,0]:Array.isArray(w)?w:[w.ids[0],w.ids[1],w.amount[1]]
 const [i,j,q]=pair(a),[k,l,r]=pair(b)
 return {ids:[i,j,k,l],amount:[(1-t)*(1-q),(1-t)*q,t*(1-r),t*r]}
}
export function makeWing(s:Studio,u:number){
 const {art,full,core,hide,horn,sail}=s
 const p=(x:number,y:number,z:number):Point3=>[u*x,y,z]
 const root=p(.911,4.053,1.171),elbow=p(3.573,4.994,-.42),wrist=p(6.411,5.735,2.841)
 const upper=art.add(root,core,'Wing root')
 const lower=art.add(elbow,upper,'Wing elbow')
 const carpal=art.add(wrist,lower,'Wing wrist')
 const radius=full?16:8
 const dark=0x353334,blue=0x464845
 hide.sweep([
   [...root,.588,.521],[u*1.685,4.331,.854,.561,.64],
   [u*2.331,4.613,.291,.393,.541],[u*3.111,4.856,-.262,.25,.32],[...elbow,.271],
   [u*4.091,5.135,-.018,.325,.358],[u*4.872,5.337,.93,.291],[u*5.798,5.609,2.163,.184],[...wrist,.203]
 ],radius,(t,a)=>t<.25?blue:Math.cos(a)<-.41?0x6d4d39:dark,
 t=>t<.56?[upper,lower,ease((t-.39)*6.06)]:[lower,carpal,ease((t-.89)*8.1)],{sub:full?4:1,shape:.84})
 horn.sweep([[...elbow,.293],[u*3.84,5.106,-.686,.18],[u*4.382,5.319,-1.347,.007]],full?11:5,t=>t<.51?dark:0xbda574,upper)
 hide.ellipsoid(wrist,[.337,.263,.306],carpal,blue,full?13:6)
 // Thumb hook and knuckles.
 horn.sweep([[...wrist,.166],[u*6.521,5.82,3.14,.149],[u*6.667,5.809,3.426,.083],[u*6.651,5.641,3.776,.012]],full?11:5,t=>t>.48?0xd6b585:0x957754,carpal,{sub:full?3:1})
 const spars:[Point3,Point3][]=[
    [p(10.141,5.991,3.471),p(16.426,4.593,1.36)],
    [p(9.481,5.891,1.894),p(14.851,4.266,-1.838)],
    [p(8.556,5.811,.228),p(12.367,3.915,-4.817)],
    [p(7.147,5.463,-1.094),p(8.211,3.268,-6.593)],
    [p(5.632,5.048,-1.421),p(4.437,2.789,-7.242)]
 ]
 const digits=spars.map(([knuckle,tip],j)=>{
   const bone=art.add(wrist,carpal,'Wing ray '+j)
   const joint=art.add(knuckle,bone,'Finger '+j)
   const q0=vec(wrist),q1=vec(knuckle),q2=vec(tip)
   const path=new T.CatmullRomCurve3([q0,q1,q1.clone().lerp(q2,.66).add(V(.091*u,.173,.08)),q2])
   const bind=(t:number):Weight=>[bone,joint,ease((t-.293)*9.52)]
   const at=(t:number)=>path.getPoint(t)
   const r=j===0?.208:.119
   const nodes=Array.from({length:full?17:6},(_,n):Ring=>{
     const t=n/(full?16:5)
     return [...point(at(t)),r*(1-t*.91)*(.82+.26*ease(1-Math.abs(t-.33)*30))+.009]
   })
   hide.sweep(nodes,full?9:4,(t)=>t<.39?dark:0x434144,t=>bind(t),{scale:.97})
   const tipPoint=q2.clone().sub(at(.926)).multiplyScalar(.55).add(q2)
   horn.sweep([[...point(at(.964)),.045],[...tip,.036],[...point(tipPoint),.003]],full?8:4,0xbc9b6a,joint)
   return {bone,joint,at,bind}
 })
 const spine=new T.CatmullRomCurve3([vec(wrist),vec(elbow),V(.766*u,3.741,-1.044),V(.401*u,3.131,-3.681)])
 const inner={at:(t:number)=>spine.getPoint(t),bind:(t:number):Weight=>t<.4?[lower,upper,ease(t*3.3)]:[upper,core,ease((t-.4)*3.82)]}
 const rays=[...digits,inner]
 // Draw separate curved panels. The flight fingers carry these continuous
 // skin weights all the way from the wrist to the trailing scallops.
 const shade=new T.Color(),jointColor=new T.Color(0x2f2424),lit=new T.Color(0x955845)
 for(let j=0;j<rays.length-1;j++){
    const a=rays[j],b=rays[j+1]
    const across=full?17:6,along=full?29:9
    const curve=(t:number,k:number)=>{
      const gap=Math.sin(k*PI)
      const tt=t-Math.pow(t,5)*Math.pow(Math.max(0,gap),.85)*(.08+(j===4?.025:.037))
      const q=a.at(tt).lerp(b.at(tt),k)
      q.y+=gap*(.094+.273*t)*Math.sin(t*2.86)
      q.y+=.034*Math.sin(k*PI*7+2*t)*t*gap
      return q
    }
    for(let m=0;m<=along;m++){
       const t=m/along
       for(let n=0;n<=across;n++){
          const k=n/across,gap=Math.sin(k*PI)
          const p=curve(t,k)
          const density=(.63+.37*gap)*ease((t+.03)*2.36)*(.78+.22*ease((.987-t)*13.4))
          const c=shade.copy(jointColor).lerp(lit,density*.81)
          if(j===0)c.multiplyScalar(.64)
          if(j===4)c.multiplyScalar(.77)
          const ix=sail.add(p,c,span(a.bind(t),b.bind(t),k),k+.044*j,t*1.74)
          if(m&&n)sail.quad(ix-across-2,ix-across-1,ix,ix-1)
       }
    }
    if(full){
       // Raised piping along the trailing edges and fine branching veins.
       const seam=Array.from({length:17},(_,k):Ring=>[...point(curve(1,k/16)),.026])
       horn.sweep(seam,5,0x663927,t=>span(a.bind(1),b.bind(1),t))
       for(let k=0;k<3;k++){
          const origin=.27+.17*k,sign=k===1?-1:1
          const start=sign<0?1:0
          const branch=Array.from({length:9},(_,n):Ring=>{
             const f=n/8
             const pt=curve(origin+f*.224,start+sign*f*.41)
             return [pt.x,pt.y-.01,pt.z,.016-.013*f]
          })
          horn.sweep(branch,4,0x652d21,t=>span(a.bind(origin+t*.224),b.bind(origin+t*.224),start+sign*t*.41))
       }
    }
 }
 // A smaller, thicker patagium between shoulder, elbow and thumb.
 for(let j=0;j<=(full?8:3);j++){
    const t=j/(full?8:3)
    const n=full?13:4
    for(let i=0;i<=n;i++){
       const f=i/n
       const position=vec(root).lerp(vec(wrist),t).lerp(vec(elbow),f)
       position.y+=Math.sin(t*PI)*.138*Math.sin(PI*f)
       const a=sail.add(position,0x41252b,span([upper,lower,t],upper,f),t,f)
       if(i&&j)sail.quad(a-n-2,a-n-1,a,a-1)
    }
 }
 return {u,upper,lower,carpal,digits}
}
