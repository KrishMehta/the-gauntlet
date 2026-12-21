import {Color} from 'three'
import {V} from '../scene/kit'
import {clamp,ease,mix,TAU} from '../sim/course'
import type {Studio} from './anatomy'
import type {Dragon} from './bonds'
import {fit,form,patch,shade,type Form} from './cranium'
import {crests} from './craniumHorns'
import {gaze,socket} from './gaze'
import type {Point3,Ring,Weight} from './loft'

// Longitudinal stations from the neck to the tip of the muzzle. Each row
// gives depth, cheek width, skull roof, corner of the mouth and chin.
const stations=[
  [4.51,.24,5.99,5.50,5.44],[4.74,.63,6.31,5.49,5.29],
  [5.07,.906,6.51,5.412,5.12],[5.43,1.067,6.598,5.348,5.014],
  [5.77,1.125,6.55,5.372,4.953],[6.00,1.104,6.49,5.384,4.966],
  [6.23,.998,6.39,5.417,4.978],[6.46,.80,6.26,5.419,4.942],
  [6.70,.673,6.134,5.388,4.921],[6.98,.591,6.037,5.351,4.925],
  [7.25,.578,5.962,5.328,4.941],[7.46,.557,5.898,5.314,4.966],
  [7.62,.51,5.805,5.29,4.971],[7.737,.39,5.667,5.291,5.032],
  [7.81,.222,5.521,5.299,5.138],[7.843,.096,5.425,5.31,5.241],
  [7.85,.005,5.326,5.317,5.31]
]
// One lateral half of a cross section, from the midline to the lip and
// back around the underside. Both jaws use the same line of occlusion.
const section=[
  [0,1],[.246,.972],[.484,.913],[.7,.808],[.883,.668],[.98,.502],
  [1,.378],[.993,.266],[.977,.162],[.95,.062],[.884,0],
  [.771,.036],[.58,.123],[.302,.148],[0,.156]
]
const cub=(table:number[][],at:number,col:number)=>{
  const n=table.length-1,i=Math.min(n-1,Math.floor(at)),f=at-i
  const a=table[Math.max(0,i-1)][col],b=table[i][col]
  const c=table[i+1][col],d=table[Math.min(n,i+2)][col]
  return b+.5*f*(c-a+f*(2*a-5*b+4*c-d+f*(3*(b-c)+d-a)))
}
function surface(row:number,r:number,side:number,lower=false):Point3{
  const w=cub(stations,row,1),lip=cub(stations,row,3),z=cub(stations,row,0)
  const height=cub(stations,row,lower?4:2)-lip
  const width=w*cub(section,r,0)
  const close=lower?Math.max(0,z-5.66)*.011*ease((r-7)/3):0
  return [side*width*(lower?.968:1),lip+height*cub(section,r,1)+close,z-(lower?.015*ease((row-10)/5):0)]
}
const nostril=surface(12.54,2.76,1)
export function breathPoint(spec:Dragon,side:number,spark:boolean):Point3{
  const [x,y,z]=fit(form(spec),spark?[0,4.98,7.29]:nostril)
  return [side*x,y-5.82,z-5.04]
}

/** A folded nasal rim with a dark funnel cut into the same surface.
 * The two coordinate axes lie on the slope of the nasal bone. */
function pit(p:Point3){
  const x=Math.abs(p[0])-nostril[0],y=p[1]-nostril[1],z=p[2]-nostril[2]
  if(Math.abs(x)>.33||Math.abs(y)>.34||Math.abs(z)>.35)return
  const r=Math.hypot((x*.812-y*.579-z*.064)/.056,(x*.389+y*.619-z*.681)/.142)
  const h=Math.max(0,x*.435+y*.528+z*.728+.091)*ease((2.17-r)/1.18)
  p[0]-=Math.sign(p[0])*h*.435
  p[1]-=h*.528
  p[2]-=h*.728
}
function nose(s:Studio,side:number){
  const {hide,spec,head}=s
  const n=s.full?32:6
  const rows=s.full?[
    [.003,-.043,.006],[.57,-.028,.015],[.853,-.011,.03],
    [1,.004,.29],[1.16,.017,.84],[1.43,.016,1.04],[1.79,.011,.98],[2.31,-.053,.78]
  ]:[[.001,.025,.01],[.776,.029,.042],[1.26,-.061,.221]]
  for(let i=0;i<rows.length;i++){
    const [r,d,l]=rows[i],first=hide.pos.length/3
    for(let j=0;j<=n;j++){
      const th=j*TAU/n,b=Math.sin(th)
      const h=.056*r*Math.cos(th)*(1+.36*b),v=.142*r*b
      const depth=d-.023*r*r*b*b
      const color=shade(spec.hide,spec.plate,.16+.43*b,l)
      const p=V(side*(nostril[0]+.812*h+.389*v+.435*depth),
        nostril[1]-.579*h+.619*v+.528*depth,nostril[2]-.064*h-.681*v+.728*depth)
      const k=hide.add(p,color,head,h*2.61,v*2.18)
      if(i&&j)patch(hide,k,n,side<0)
    }
    hide.seams.push([first,first+n])
  }
}
function bonePlate(s:Studio,shape:Form,lower:boolean){
  const {full,hide,spec}=s
  const n=full?(lower?60:72):10,m=full?(lower?59:74):16
  const dark=new Color(spec.back),base=new Color(spec.hide)
  const chin=shade(spec.hide,spec.belly,shape.young?.81:.42)
  const color=new Color(),inside=new Color(0x411a21)
  for(let i=0;i<=m;i++){
    const row=16*i/m,first=hide.pos.length/3
    const anchor:Weight=lower?[s.head,s.jaw,ease((row-1.1)/3.5)]:s.head
    const w=cub(stations,row,1),d=Math.abs(cub(stations,row,lower?4:2)-cub(stations,row,3))
    for(let j=0;j<=n;j++){
      const side=j<n*.5?-1:1,r=full?Math.abs(j/n-.5)*28:[0,2.53,4.883,7.42,10,14][Math.abs(j-5)]
      const p=surface(row,r,side,lower)
      const lip=Math.exp(-((r-10)**2)*1.42)
      if(lower){
        p[0]*=mix(shape.young?.73:.906,1,ease((r-1)/9))
        if(shape.young)p[1]=mix(cub(stations,row,3),p[1],.78)
        p[1]+=(full?.006:.016)*lip
      }else{
        p[1]-=(full?.014:.027)*lip
        if(full){
          socket(shape,p)
          pit(p)
        }
        p[1]+=(shape.young?.138:.028)*ease((row-2)/4)*ease((9-row)/2)*ease((4.3-r)/3.1)
      }
      const hue=ease((row-3)/8)
      const light=.947+.082*Math.cos(r*3.43+row*1.17)+.072*Math.cos(r*7.1-row*8.22)
      color.copy(base).lerp(chin,lower?.987-.64*ease((r-3)/6):.12*hue+.15*ease((r-6)/3))
      color.lerp(dark,.46*ease((3-r)/3)*(1-hue))
      color.multiplyScalar(light*(1-.91*ease((r-9.16)/.78)))
      if(r>10&&full)color.lerp(inside,ease((r-10.55)/1.22))
      // Curve the UV chart around the nose instead of collapsing every
      // longitude of the muzzle onto a single polar texel.
      const u=side*w*(.313*Math.sin(r*.178)+r*.102)
      const v=7.51-p[2]+d*Math.cos(.146*r)
      const k=hide.add(V(...p),color,anchor,1.31*u+.019*Math.sin(11.6*v+4.13*u),1.353*v+.023*Math.sin(13.3*u-7.21*v))
      if(i&&j)patch(hide,k,n,lower)
    }
    hide.seams.push([first,first+n])
    if(i===0||i===m){
      for(let j=1;j<n-1;j++){
        if(lower===!!i)hide.triangle(first,first+j,first+j+1)
        else hide.triangle(first,first+j+1,first+j)
      }
    }
  }
}

// The lining folds between two moving jaws. Wrapping it around the back
// of the mouth keeps the valley out of sight during a low-angle roar.
function throat(s:Studio){
  const {head,jaw,horn}=s,n=34,h=8
  for(const side of [-1,1])for(let i=0;i<=h;i++){
    const t=i/h,weight:Weight=[head,jaw,t],fold=Math.sin(Math.PI*t)
    for(let j=0;j<=n;j++){
      const u=2*j/n-1,f=Math.abs(u)
      const wide=Math.sin(Math.PI*.5*clamp(f/.53))
      const row=5.14+3.183*clamp((f-.46)/.54)
      const a=surface(row,9.48,u<0?-1:1),b=surface(row,9.48,u<0?-1:1,true)
      const sideWall=ease((f-.47)/.53)
      const p=V(mix(a[0],b[0],t)*wide*(.921-.045*fold+side*.016*(1-sideWall)),
        mix(a[1]+.081,b[1]-.069,t),a[2]-.136*fold+.008*side*(1-sideWall))
      const muscle=.514+.202*Math.cos(u*84.2+t*4.1)+.622*sideWall
      const c=shade(0x1c0710,0x833c40,sideWall,muscle*(1-.46*fold))
      const k=horn.add(p,c,weight,u*1.714,t*.975)
      if(i&&j)patch(horn,k,n,side>0)
    }
  }
  const cross=30,long=22
  for(let i=0;i<=long;i++){
    const t=i/long,row=4.957+6.361*t
    const width=cub(stations,row,1)*(.58+.046*Math.sin(t*9.7))*(1-.947*ease((t-.81)/.19))
    const first=horn.pos.length/3
    for(let j=0;j<=cross;j++){
      const a=TAU*j/cross,x=width*Math.sin(a)
      const groove=Math.exp(-x*x*316)
      const height=(.146-.058*t)*Math.cos(a)-.029*groove
      const p=V(x,cub(stations,row,3)-.074+height,cub(stations,row,0))
      const c=shade(0x420e1a,0xb1504e,ease(t*1.42),.91-.22*groove+.062*Math.sin(16*a+11*t))
      const k=horn.add(p,c,jaw,j/cross*5,p.z*2.093)
      if(i&&j)patch(horn,k,cross,false)
    }
    horn.seams.push([first,first+cross])
  }
}

function mouth(s:Studio){
  const {horn,head,jaw,spec}=s
  throat(s)
  for(let i=0;i<7;i++){
    const row=7+i*.61
    const arch:Ring[]=[]
    for(let j=-4;j<=4;j++){
      const p=surface(row-Math.abs(j)*.064,14-Math.abs(j)*.632,Math.sign(j))
      arch.push([p[0],p[1]-.013,p[2],.032,.038])
    }
    horn.sweep(arch,6,i<2?0x39101c:0x622027,head)
  }
  for(const side of [-1,1]){
    const fangs=spec.name==='Baide'||spec.name==='Sgaeyl'
    for(const lower of [false,true]){
      const anchor=lower?jaw:head,sign=lower?1:-1
      const hue=lower?0x833834:0x76302f
      const border=(f:number):Point3=>{
        const row=5.4+Math.min(f,1)*(lower?6.13:6.47)
        const p=surface(row,lower?11.96:11.66,side,lower)
        if(f<=1)return p
        const k=clamp((f-1)/.34)
        return [p[0]*Math.cos(k*Math.PI*.5),p[1],p[2]+(lower?.086:.113)*Math.sin(k*Math.PI*.5)]
      }
      const gum=Array.from({length:24},(_,i):Ring=>[...border(1.34*i/23),.054,.044])
      horn.sweep(gum,8,hue,anchor)
      for(let k=0;k<16;k++){
        const canine=!lower&&(k===4||k===10)
        const wide=canine&&fangs&&k===10
        const [x,y,z]=border(.132+(k+(lower?.42:0))*(lower?.076:.0782))
        const r=canine?.061:.037+.008*Math.sin(k*7.996)
        const length=sign*(canine?(wide?.267:.243):.158+.034*Math.sin(k*9.796))*(lower?.77:1)*(spec.name==='Andarna'?.79:1)
        const X=x+side*(wide?.169:.011)
        horn.sweep([[x,y-sign*.052,z,r*.94],[X,y+length*.19,z+.021,r],
          [X+side*.009,y+length*.61,z+.015,r*.63],
          [X-side*.009,y+length,z-.058,.002]],7,
          t=>shade(0x916048,0xe3c99c,ease(t*1.59),.86+.09*Math.sin(k*17.35)),anchor)
      }
    }
  }
}

export function crown(s:Studio){
  const shape=form(s.spec)
  const shells=[s.hide,s.horn,s.fire]
  const start=shells.map(x=>x.pos.length)
  bonePlate(s,shape,false)
  bonePlate(s,shape,true)
  if(s.full)mouth(s)
  for(const side of [-1,1]){
    gaze(s,side)
    nose(s,side)
  }
  crests(s,shape,surface)
  // Only the new vertices belong to this skull. The adjoining neck and
  // tail were already sculpted directly in their final proportions.
  shells.forEach(({pos},j)=>{
    for(let i=start[j];i<pos.length;i+=3){
      const p=fit(shape,[pos[i],pos[i+1],pos[i+2]])
      pos[i]=p[0];pos[i+1]=p[1];pos[i+2]=p[2]
    }
  })
}
