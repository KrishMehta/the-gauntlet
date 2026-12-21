import {CatmullRomCurve3,Color} from 'three'
import {V} from '../scene/kit'
import {ease,mix} from '../sim/course'
import type {Studio} from './anatomy'
import type {DragonName} from './bonds'
import {shade,patch,type Form} from './cranium'
import {vec,type Point3,type Ring} from './loft'

type Surface=(row:number,r:number,side:number,lower?:boolean)=>Point3
type Horn=[number,Point3,Point3,Point3,Point3]
// Root girth and the centreline of the animal's principal pair. These are
// profiled in three dimensions, including silhouettes seen during a bank.
const paths:Record<DragonName,Horn>={
 Tairn:   [.364,[.818,6.66,5.491],[1.057,7.079,5.076],[1.15,7.556,4.608],[1.03,8.05,4.275]],
 Andarna: [.25,[.912,6.61,5.688],[1.075,7.071,5.914],[.896,7.39,6.217],[.542,7.284,6.389]],
 Feirge:  [.267,[.876,6.68,5.56],[1.124,7.205,5.264],[1.084,7.651,5.13],[.712,7.997,5.355]],
 Aotrom:  [.353,[.873,6.656,5.598],[1.174,7.051,5.196],[1.19,7.43,4.845],[.754,7.816,4.963]],
 Sliseag: [.342,[.941,6.731,5.52],[1.343,7.169,5.06],[1.747,7.37,4.664],[2.201,7.231,4.404]],
 Deigh:   [.274,[.86,6.677,5.403],[1.193,7.087,4.886],[1.474,7.463,4.337],[1.678,7.82,3.488]],
 Baide:   [.334,[.888,6.59,5.654],[1.179,6.983,5.408],[1.407,7.477,5.289],[1.401,7.875,5.391]],
 Cath:    [.286,[1.007,6.521,5.601],[1.621,6.729,5.322],[2.121,6.977,5.273],[2.168,7.398,5.513]],
 Glane:   [.253,[.841,6.676,5.54],[1.247,7.073,5.179],[1.746,7.505,4.773],[2.115,7.71,4.455]],
 Cuir:    [.361,[.888,6.7,5.557],[1.138,7.162,5.263],[1.256,7.466,5.273],[1.058,7.89,5.544]],
 Sgaeyl:  [.304,[.879,6.7,5.568],[1.123,7.209,5.27],[1.041,7.704,4.946],[.642,8.189,4.735]],
 Chradh:  [.328,[1.081,6.442,5.45],[1.493,6.525,5.196],[1.917,6.664,5.008],[1.986,7.12,5.116]]
}
function mainHorn(s:Studio,side:number){
  const {spec,full,horn,head}=s,[radius,...path]=paths[spec.name]
  const curve=new CatmullRomCurve3([V(.557,6.17,5.807),...path.map(vec)])
  const rings:Ring[]=[]
  const coarse=spec.name==='Chradh'||spec.name==='Sliseag'
  const ivory=spec.name==='Andarna'
  const growth=coarse?12:ivory?14:spec.name==='Tairn'||spec.name==='Sgaeyl'?17:15
  const n=full?growth*5:5
  // A keratin growth line slopes across the shaft, dark at the undercut,
  // paler on the more exposed annular lip. The lines thin toward the tip.
  const lip=[.23,.82,.664,.486,.311]
  const d=full?22:5,start=horn.pos.length
  const age=(k:number)=>{
    const u=k/n
    return u+.015*Math.sin(Math.PI*u*3)+.01*Math.sin(u*Math.PI*5)
  }
  for(let i=0;i<=n;i++){
    const t=age(i),p=curve.getPoint(t)
    const band=full?lip[i%5]:.5
    const relief=coarse?.161:ivory?.088:.121
    const width=radius*(1-t)**(coarse?.728:.813)*(1+.142*Math.sin(t*Math.PI))
    const r=.002+width*(1+relief*(band-.3)*ease((1-t)*5.15))
    rings.push([p.x*side,p.y,p.z,r,r*(coarse?1.177:1.048)])
  }
  horn.sweep(rings,d,(t,a)=>{
    const band=full?lip[Math.round(t*n)%5]:.5
    const light=.63+.565*band+.125*Math.cos(8*a-t*17.4)+.088*Math.cos(16*a-4.21*t)
    const foot=shade(spec.hide,spec.horn,ease((t-.101)/.291))
    const tip=ivory?.061:spec.name==='Aotrom'||spec.name==='Baide'?.164:.34
    return shade(foot,spec.tip,.017+tip*ease((t-.626)/.416)+(band>.8?.122:0),light)
  },head,{twist:side*.52,ridge:coarse?.076:.032,shape:coarse?.818:.925,scale:1.38})
  if(!full)return
  for(let i=1;i<n;i++){
    const t=age(i),axis=curve.getTangent(t)
    const f=(ivory?.62:1)*ease(t*5)*ease((1-t)*4)
    for(let j=0;j<=d;j++){
      const k=start+(i*(d+1)+j)*3,phi=j*2*Math.PI/d
      const wear=f*(.026*Math.sin(3*phi+t*8.41)+.011*Math.cos(8*phi-t*19.21)+.005*Math.cos(phi*9+t*73))
      horn.pos[k]+=side*axis.x*wear
      horn.pos[k+1]+=axis.y*wear
      horn.pos[k+2]+=axis.z*wear
    }
  }
}

function brow(s:Studio,side:number,shape:Form){
  const {spec,head,full,hide,horn}=s
  const {young,crest}=shape
  if(young)return
  const proud=spec.name==='Cath'||spec.name==='Chradh'
  const soft=spec.name==='Aotrom'||spec.name==='Glane'
  const rise=proud?-.048:soft?.002:-.032
  const h=(x:number,y:number,z:number,r:number,k=1):Ring=>[side*x,y+rise,z,r,r*k]
  const thickness=soft?.112:proud?.143:.131
  hide.sweep([
    h(.237,6.015,6.823,.025),h(.383,6.068,6.719,thickness*.62),
    h(.587,6.167,6.607,thickness*.93,.82),
    h(.795,6.295,6.379,thickness),h(.914,6.377,6.132,thickness*1.15),
    h(1.033,6.441,5.905,thickness*.86),h(1.146,6.548,5.628,.009)
  ],full?11:5,(t)=>shade(spec.hide,spec.plate,.26+.56*t),head,
  {sub:full?3:1,shape:.81,scale:1.08})
  if(!full)return
  // Shingled superciliary scales bridge the snout and the horns.
  for(let i=0;i<7;i++){
    const t=i/6,w=thickness*(.62+.406*t+.1*Math.cos(i*7.57)),x=.347+.768*t-.142*t*t
    const y=6.122+.524*t+.036*Math.sin(8.34*i),z=6.791-.732*t-.172*t*t
    hide.sweep([
      h(x-.126,y-.065,z+.054,w*.14),h(x-.032,y+.005,z,w),
      h(x+.042,y+.074,z-.028,w*.92),h(x+.131,y+(.194+.046*Math.sin(8.64*i))*crest,z-.135,w*.349),
      h(x+.195,y+(.246+.067*Math.sin(8.64*i))*crest,z-.225,.004)
    ],9,(t)=>shade(spec.hide,spec.plate,.236+t*.682),head,{shape:.815,scale:1.63})
  }
  // Angular bosses on the temples catch the rim light behind the brow.
  for(let j=0;j<3;j++){
    const x=.876+j*.04,y=6.316-j*.109,z=5.99-j*.207
    horn.sweep([h(x-.133,y-.11,z+.216,.152),h(x+.05,y+.073,z,.113),
      h(x+.171,y+.286,z-.222,.069),h(x+.283,y+.425,z-.384,.003)],9,
      t=>shade(spec.hide,spec.tip,.393*t),head,{sub:2,ridge:.084})
  }
}

function spines(s:Studio,side:number,shape:Form){
  const {spec,hide,horn,head,jaw,full}=s
  const {young,fan}=shape
  const broad=spec.name==='Sliseag'||spec.name==='Chradh'
  const tall=spec.name==='Glane'||spec.name==='Feirge'||spec.name==='Baide'
  const n=full?(young?9:broad?7:tall?6:8):3
  // Stagger the lengths so each cheek has a fan of interlocking spurs.
  for(let j=0;j<n;j++){
    const t=j/(n-1),alt=j%2
    const cx=.946+.088*Math.sin(t*Math.PI)
    const y=6.16-.778*t
    const z=5.752+.348*t
    const long=broad&&j===(full?3:1)
    const span=fan*(.637+.12*Math.sin(j*2.57)-.078*alt)*(1-.37*t)*(long?1.55:1)
    const w=(full?.163:.19)*(1-.39*t)
    const lift=(tall?.684:.446)-(tall?.862:.653)*t+alt*.042
    const offset=span*(long?.246:tall?1.39:1.21)
    const root=young||long?horn:hide
    root.sweep([[side*(cx-.206),y,z+.18,w*.87],
      [side*(cx-.023),y+.11*lift,z,w*1.13,w*1.37],
      [side*(cx+span*.528),y+lift*.379-(long?.081:0),z-offset*.516,w*.76],
      [side*(cx+span),y+lift+(long?.065:0),z-offset,.004]],full?9:4,
      t=>shade(spec.hide,young?spec.plate:spec.horn,ease(t*1.242),.813+.444*t),head,
      {sub:full?2:1,shape:young?.93:.765,ridge:.049})
  }
  if(!full||young)return
  for(let j=0;j<6;j++){
    const t=j/5,x=.871-.314*t,y=5.261-.167*t,z=5.998+.812*t
    const scale=(shape.fan*.642+.105-.441*t)*(1+.16*Math.sin(4.317*j))
    const bound=j===0&&spec.name==='Sliseag'?.7:.44
    horn.sweep([[side*(x-.13),y+.138,z+.129,.133],[side*x,y,z,.086],
      [side*(x+.11*scale),y-.184*scale,z-.28*scale,.062],
      [side*(x+.267*scale),y-bound*scale,z-.64*scale,.003]],9,
      t=>shade(spec.back,spec.hide,t),jaw,{sub:2,shape:.86})
  }
}
function shields(s:Studio,shape:Form,surface:Surface){
  const {hide,spec,full,head}=s
  const blade=spec.name==='Sgaeyl'||spec.name==='Deigh'||spec.name==='Cath'
  const count=full?(shape.young?10:blade?9:spec.name==='Tairn'?11:13):4
  for(let j=0;j<count;j++){
    const f=j/(count-1),row=1.45+9.84*f
    const [,y,z]=surface(row,0,1)
    const r=(.154-.098*f)*(shape.young?.872:blade?.68:1)*(.955+.095*Math.cos(j*4.554))
    const h=(.398-.382*f)*shape.crest*(blade?1.31:1)*(1+.175*Math.cos(j*5.102))+(shape.young?.236*ease((8-row)/2):0)
    hide.sweep([[0,y-.049,z+r*1.561,r*.376,r*.37],
      [0,y+.021,z,r,r*.75],[0,y+h*.387,z-.123,r*.877,r*.651],
      [0,y+h*.744,z-h*.597-.128,r*.496,r*.399],
      [0,y+h+.021,z-h*(blade?1.25:.939)-.169,.004,.008]],full?10:4,
      t=>shade(spec.hide,spec.plate,.267+.659*t),head,{sub:full?2:1,shape:.766,ridge:.073})
  }
  if(!full)return
  for(const side of [-1,1]){
    for(let band=1;band<=3;band++){
      for(let j=0;j<(band===1?12:band===2?10:6);j++){
        const row=2.26+.866*j-.376*(band%2)+.091*Math.sin(j*5.141+band*.454)
        const [x,h,z]=surface(row,.832*band,side)
        const y=h+(shape.young?.118*ease((9-row)/2):0)
        const w=.16-.0071*row
        const rise=.134*shape.crest*ease((11-row)/8)+.057*Math.sin(j*9.18+band*2)
        hide.sweep([[x-side*w*.281,y-.074,z+.136,w*.172],
          [x,y+.017,z,w,w*.656],
          [x+side*w*.34,y+.011+rise,z-.14,w*.671,w*.46],
          [x+side*w*.61,y+.038+rise,z-.29,.005]],
          8,t=>shade(spec.hide,spec.plate,.069+.564*t),head,{shape:.78,scale:1.497})
      }
    }
  }
}

// Scutes grow toward the ear, overlapping at their free edges. Build these
// in the chart of the cheek so even the aft row curls around the zygoma.
function zygoma(s:Studio,side:number,shape:Form,surface:Surface){
  const {hide,spec,head,jaw}=s
  const cross=[[.51,.31,-.37],[.17,.89,.53],[-.28,1,1],[-.83,.64,.79],[-1.28,.03,-.27]]
  function shingle(row:number,r:number,span:number,radius:number,lift:number,lower=false){
    const rear=vec(surface(row-.04,r,side,lower)),front=vec(surface(row+.04,r,side,lower))
    const down=vec(surface(row,r+.04,side,lower)),up=vec(surface(row,r-.04,side,lower))
    const normal=front.sub(rear).cross(down.sub(up)).normalize().multiplyScalar(lower?-side:side)
    const muted=Math.cos(r*7.11+row*3.47)
    const field=shade(spec.hide,spec.plate,.28+.162*muted)
    if(lower)field.lerp(new Color(spec.belly),.26)
    const n=6
    for(let i=0;i<cross.length;i++){
      const [t,w,alt]=cross[i]
      for(let j=0;j<=n;j++){
        const f=(2*j/n-1)
        const k=r+f*w*radius+.592*t+.022*muted
        const u=row+span*(t-.368*f*f*w)
        const p=vec(surface(u,k,side,lower))
        if(lower)p.x*=mix(.906,1,ease((k-1)/9))
        const ridge=1-.635*Math.abs(f)-.618*f*f
        const z=lift*(alt-.369*(1-ridge))-.012
        p.addScaledVector(normal,z*(shape.young?.724:1))
        const c=field.clone().multiplyScalar(.704+.325*alt+.17*ridge+.067*muted)
        const ix=hide.add(p,c,lower?jaw:head,k*.224+row*.173,u*.366)
        if(i&&j)patch(hide,ix,n,side===(lower?-1:1))
      }
    }
  }
  for(let j=0;j<13;j++){
    const t=j/12,row=4.722+7.319*t+.061*Math.sin(j*6.52)
    shingle(row,8.625+.175*Math.cos(t*6.92),.573,.847,.059-.022*t)
    if(!shape.young&&j>1)shingle(row-.218,7.145+.465*t,.72,1.314,.054-.012*t,true)
  }
  for(let i=0;i<9;i++){
    const row=4.923+i*.729
    shingle(row,7.323-.921*ease((row-8)/2.7),.792,.917,.083-.0055*i)
  }
  for(let i=0;i<4;i++)for(let j=0;j<4;j++){
    shingle(2.38+.751*i+.291*(j%2),3.51+1.263*j+.174*Math.cos(i*5.34),.87,1.11,.098-.007*j)
  }
}
export function crests(s:Studio,shape:Form,surface:Surface){
  shields(s,shape,surface)
  for(const side of [-1,1]){
    mainHorn(s,side)
    brow(s,side,shape)
    spines(s,side,shape)
    if(s.full)zygoma(s,side,shape,surface)
  }
}
