import * as T from 'three'
import {V,random} from '../scene/kit'
import {TAU,PI,clamp,ease,mix} from '../sim/course'
import {Shell,Armature,type Bind,type Ring,type Swatch,type Art,type Weight,type Point3} from './loft'
import {makeWing} from './wings'
import {gaze} from './gaze'
export const skin=0x383b39,armour=0x51524e,onyx=0x1c1c1f,bronze=0x9d7550,edge=0xd4b58a
const rust=0x855135,dusk=0x282a2c,collar=0x565852
export const sides=[-1,1]
export type Beast=ReturnType<typeof sculpt>
export function studio(full:boolean){
 const art=new Armature()
 const hide=new Shell(),horn=new Shell(),sail=new Shell(),fire=new Shell()
 const core=art.add([0,3.38,0],-1,'Spine')
 const neck=art.add([0,3.86,1.67],core,'Neck root')
 const throat=art.add([0,4.71,3.01],neck,'Throat')
 const atlas=art.add([0,5.64,4.13],throat,'Atlas')
 const head=art.add([0,5.82,5.04],atlas,'Crown')
 const jaw=art.add([0,5.52,5.66],head,'Mandible')
 return {art,hide,horn,sail,fire,core,neck,throat,atlas,head,jaw,full,eyes:[] as number[]}
}
export type Studio=ReturnType<typeof studio>
const cross=(a:number,c:number,t:number):Weight=>[a,c,ease(t)]
function spine(s:Studio){
 const {art,full,core,neck,throat,atlas,head,hide,horn,sail}=s
 const tail:number[]=[]
 const body:Ring[]=[
   [0,1.26,-12.65,.009,.009],[0,1.16,-11.79,.095,.095],[0,1.22,-10.76,.125,.163],
   [0,1.46,-9.16,.209,.222],[0,1.79,-7.62,.312,.345],[0,2.22,-6.06,.469,.471],
   [0,2.76,-4.59,.62,.586],[0,3.08,-3.25,.793,.747],[0,3.2,-2.34,.982,.91],
   [0,3.22,-1.71,1.076,.994],[0,3.22,-.67,1.019,1.011],[0,3.28,.28,1.213,1.237],
   [0,3.44,1.22,1.306,1.359],[0,3.74,1.96,1.104,1.096],[0,4.02,2.51,.851,.956],
   [0,4.71,3.06,.723,.782],[0,5.32,3.57,.66,.657],[0,5.64,4.13,.626,.622],
   [0,5.844,4.72,.62,.635],[0,5.85,5.31,.58,.525],[0,5.83,5.53,.24,.255]
 ]
 for(let i=8;i>0;i--){
   const r=body[i]
   tail.push(art.add([0,r[1],r[2]],tail.at(-1)??core,'Tail '+(9-i)))
 }
 const bind:Bind=(_,p)=>{
    if(p.z< -1.84){
      for(let i=0;i<tail.length;i++){
        const a=i===0?-1.84:body[9-i][2],b=body[8-i][2]
        if(p.z>=b)return cross(i?tail[i-1]:core,tail[i],(p.z-a)/(b-a))
      }
      return tail.at(-1)!
    }
    if(p.z<1.35)return core
    if(p.z<2.48)return cross(core,neck,(p.z-1.35)/1.13)
    if(p.z<3.58)return cross(neck,throat,(p.z-2.48)/1.1)
    if(p.z<4.52)return cross(throat,atlas,(p.z-3.58)/.94)
    return cross(atlas,head,(p.z-4.52)/.81)
 }
 const warm=new T.Color(0xa27952),cool=new T.Color(skin),dorsal=new T.Color(onyx),v=new T.Color()
 hide.sweep(body,full?32:13,(t,a)=>{
   const up=Math.cos(a)
   return v.copy(cool).lerp(warm,ease((-up-.23)*2.12)).lerp(dorsal,ease((up-.14)*1.11)).multiplyScalar(.89+.22*Math.cos(t*18.4))
 },bind,{sub:full?4:1,shape:.94,ridge:.026,scale:.52})
 const sample=(t:number)=>{
   t=clamp(t,0,body.length-1.001)
   const k=Math.floor(t),f=t-k
   const r=body[k].map((v,n)=>mix(v!,body[k+1][n]!,f))
   const dx=body[k+1][2]-body[k][2],dy=body[k+1][1]-body[k][1]
   const pitch=-Math.atan2(dy,dx)
   const place=(a:number,extrude=0):Point3=>{
      const y=Math.cos(a)*(r[4]+extrude)
      return [Math.sin(a)*(r[3]+extrude),r[1]+Math.cos(pitch)*y,r[2]+Math.sin(pitch)*y]
   }
   return {r,place,pitch,b:bind(0,V(0,r[1],r[2]))}
 }
 const rand=random(887)
 let previous:Point3|undefined,prevBase:Point3|undefined,prevBone:Weight=0
 const n=full?53:25
 for(let j=0;j<n;j++){
   const t=1.7+16.9*j/(n-1)
   const {r,place,pitch,b}=sample(t)
   const ridge=(.51+rand()*.34)*(.4+.67*ease((t-12.5)/4))*Math.min(1,r[3]*2.1)
   const origin=place(0,-.087)
   const tip:Point3=[0,origin[1]+ridge*Math.cos(pitch+.15),origin[2]-ridge*(1-Math.sin(pitch)*.5)]
   const h=Math.min(.116,r[3]*.19)
   horn.sweep([[...origin,h,h*1.82],[0,origin[1]+ridge*.56,origin[2]-ridge*.32,h*.54,h],[...tip,.004,.012]],full?7:4,(f)=>f>.8?bronze:f>.22?armour:dusk,b,{sub:full?2:1})
   if(t>13.2&&previous&&prevBase){
     const a=sail.add(V(...prevBase),0x432d2d,prevBone,.2,0)
     sail.add(V(...origin),0x442621,b,.8,0)
     sail.add(V(...origin).lerp(V(...tip),.72),0x994a31,b,.8,.87)
     sail.add(V(...prevBase).lerp(V(...previous),.72),0x91472a,prevBone,.2,.84)
     sail.quad(a,a+1,a+2,a+3)
   }
   previous=tip;prevBase=origin;prevBone=b
   if(!full||j<4)continue
   const length=.16+Math.min(.35,r[3]*.41)
   for(const side of sides)for(let k=0;k<3;k++){
      const a=side*(.37+k*.404)
      const p=place(a,-.026)
      const dx=Math.sin(a),dy=Math.cos(a)
      const color=k===0?armour:k===1?collar:skin
      hide.sweep([
        [p[0]+dx*.073,p[1]+dy*.095,p[2]-length,.009,.014],
        [p[0]+dx*.05,p[1]+dy*.057,p[2]-length*.33,.129,.095],
        [p[0],p[1],p[2],.157,.128],
        [p[0]-dx*.09,p[1]-dy*.071,p[2]+length*.33,.065,.025]
      ],7,color,b,{twist:side*.17})
   }
 }
 for(const side of sides){
   const end=tail.at(-1)!,prev=tail.at(-2)!
   horn.sweep([[0,1.21,-10.6,.13],[side*.301,1.29,-11.27,.146],[side*.64,1.48,-11.86,.063],[side*.71,1.56,-12.11,.002]],full?9:5,(t)=>t>.51?bronze:armour,t=>cross(prev,end,t))
   const p=sail.add(V(0,1.27,-10.7),onyx,prev,0,0)
   sail.add(V(side*.31,1.31,-11.25),0x81412a,end,1,.43)
   sail.add(V(side*.68,1.52,-12.02),0x582c2a,end,.87,1)
   sail.add(V(0,1.19,-11.74),0x582327,end,.15,.62)
   sail.quad(p,p+1,p+2,p+3)
 }
 if(full){
   for(let j=0;j<48;j++){
     const t=7+j*.238
     const {place,b,r,pitch}=sample(t)
     const c=place(PI,-.063)
     const w=r[3]*.713
     horn.ellipsoid(c,[w,.107,.214],b,j%2===0?0x9c7e61:0x897155,12,[pitch,0,0],.87)
   }
 }
 return tail
}
function crown(s:Studio){
 const {hide,horn,fire,head,jaw,full}=s
 const d=full?38:9
 hide.sweep([[0,5.82,4.76,.41,.43],[0,5.84,5.13,.763,.71],[0,5.85,5.52,.882,.704],
   [0,5.77,5.91,.849,.574],[0,5.68,6.26,.725,.446],[0,5.632,6.59,.553,.327],
   [0,5.56,7.21,.492,.221],[0,5.55,7.47,.517,.249],[0,5.496,7.81,.295,.164],
   [0,5.357,7.992,.124,.127],[0,5.146,7.939,.02,.021]],d,(t,a)=>Math.cos(a)<-.58?0x562f29:t>.8?armour:skin,head,{sub:full?4:1,shape:.76,ridge:.016,scale:.85})
 hide.sweep([[0,5.46,5.16,.364,.26],[0,5.33,5.65,.667,.297],[0,5.27,6.14,.627,.218],
   [0,5.19,6.63,.472,.167],[0,5.144,7.21,.414,.132],[0,5.17,7.64,.344,.113],[0,5.26,7.833,.086,.083]],d,(t,a)=>Math.cos(a)>.36?0x532c2d:0x6c5746,jaw,{sub:full?3:1,shape:.77,scale:.87})
 if(full){
    horn.ellipsoid([0,5.425,5.884],[.55,.372,.39],head,0x301921,17)
    // Muscular tongue and two darker lips anchor the long jaw when it opens.
    horn.sweep([[0,5.357,5.811,.423,.17],[0,5.405,6.143,.442,.126],[0,5.353,6.491,.35,.09],[0,5.32,6.946,.32,.11],[0,5.326,7.289,.221,.076],[0,5.333,7.5,.091,.02]],14,0x863d3b,jaw,{sub:3})
    horn.sweep([[0,5.473,5.716,.468,.213],[0,5.463,6.25,.51,.146],[0,5.447,6.94,.452,.126],[0,5.405,7.644,.317,.087],[0,5.357,7.84,.154,.05]],12,0x472128,head,{sub:3})
 }
 // Paired brow plates, swept prongs, narrow pupils, mandible spines and serrated dentition.
 for(const u of sides){
   const h=(x:number,y:number,z:number,r:number,k=1):Ring=>[u*x,y,z,r,r*k]
   horn.sweep([h(.462,6.1,5.83,.315,1.2),h(.637,6.27,5.49,.34),h(.769,6.45,5.11,.27),h(.895,6.72,4.69,.211),
     h(1.056,7.02,4.16,.18),h(1.394,7.25,3.58,.114),h(1.862,7.353,3.16,.061),h(2.14,7.62,2.87,.005)],full?15:6,
     (t,a)=>new T.Color(t<.25?onyx:t<.64?0x715a43:0xc3995e).multiplyScalar(.88+.176*Math.sin(t*181+a*.74)),head,{sub:full?7:1,ridge:.08,twist:u*.64})
   horn.sweep([h(.552,5.83,5.96,.19),h(.89,5.93,5.36,.207),h(1.151,6.05,4.915,.145),h(1.494,6.208,4.42,.07),h(1.682,6.372,4.12,.004)],full?10:5,
     t=>t<.46?dusk:t<.79?0x866f4c:edge,head,{sub:full?3:1})
   horn.sweep([h(.356,5.879,6.865,.013),h(.497,5.979,6.543,.116,.87),h(.688,6.139,6.264,.117),h(.794,6.228,5.816,.182),h(.912,6.469,5.286,.071),h(1.14,6.631,4.914,.006)],full?12:6,t=>t<.48?collar:armour,head,{shape:.77,sub:full?3:1})
   for(let j=0;j<4;j++){
     const z=5.78+j*.181,y=5.91-.151*j
     horn.sweep([h(.641,y,z,.141,1.26),h(.839,y+.063,z-.29,.189,.84),h(1.16-.078*j,y+.046,z-.68,.114,.51),h(1.66-.153*j,y+.194-.12*j,z-1.47,.007)],full?8:4,t=>t<.6?armour:bronze,head,{sub:full?2:1})
   }
   const eye:Point3=[u*.693,5.967,6.184]
   hide.ellipsoid(eye,[.157,.167,.191],head,0x160e0b,full?21:7,[.11,u*.43,.066*u])
   if(!full){
     fire.ellipsoid([u*.777,5.971,6.24],[.083,.071,.141],head,new T.Color(1.26,.434,.02),8,[.073,u*.44,0])
     continue
   }
   gaze(s,u)
   horn.sweep([h(.756,5.86,5.921,.042),h(.785,5.809,6.067,.071),h(.732,5.853,6.306,.064),h(.614,5.924,6.471,.028)],9,bronze,head,{sub:3})
   hide.ellipsoid([u*.342,5.684,7.493],[.197,.127,.25],head,armour,15,[-.34,u*.29,0])
   horn.ellipsoid([u*.403,5.75,7.563],[.106,.081,.144],head,0x0c0a09,14,[-.47,u*.35,0],.94)
   // A fine raised lip, cheek plates and receding rows of scales interrupt
   // the silhouette from the corner of the jaw to the tip of the muzzle.
   hide.sweep([h(.844,5.711,5.97,.146),h(.718,5.62,6.253,.129),h(.601,5.546,6.41,.074),h(.483,5.5,7.023,.056),h(.473,5.48,7.492,.063),h(.327,5.433,7.764,.043),h(.159,5.347,7.932,.013)],12,0x423d36,head,{sub:3,shape:.77,scale:1.46})
   for(let j=0;j<8;j++){
     const t=j/7,z=6.46+1.25*t,y=5.53-.077*t,x=.562-.163*t+.016*Math.cos(j*1.7)
     const r=.07-.021*t
     horn.sweep([h(x-.017,y+.114,z+.095,r*.66,.85),h(x+.014,y+.058,z+.037,r,.87),h(x+.054,y+.038,z-.027,r*.78,1.32),h(x+.073,y+.071,z-.177,.009)],9,j%3===2?0x785f41:0x535149,head,{sub:2,shape:.77})
   }
   for(let j=0;j<7;j++){
      const z=6.34+.161*j,x=.555-.026*j,y=5.816-j*.028
      horn.sweep([h(x-.072,y-.122,z+.117,.083),h(x,y+.044,z,.069),h(x+.054,y+.115,z-.169,.012)],7,j%2?armour:collar,head)
   }
   for(let j=0;j<14;j++){
      const t=j/13,z=6.203+t*1.499,w=.532-.215*t+.012*Math.sin(j),y=5.45-.091*t
      const radius=j%4===2?.061:.041,dl=j===9||j===2?.239:.134+.036*Math.cos(j*22.76)
      horn.sweep([h(w,y+.092,z,radius),h(w+.017,y-.032,z,radius*.813),h(w+.008,y-.62*dl,z-.014,radius*.55),h(w-.015,y-dl,z-.062,.003)],9,t=>t<.31?bronze:edge,head,{sub:2})
      if(j%2===0)horn.sweep([h(w-.04,y-.249,z+.061,.039),h(w-.023,y-.188,z+.081,.031),h(w-.011,y-.069,z+.094,.004)],7,edge,jaw)
   }
   for(let j=0;j<4;j++){
     const t=j/3
     const z=5.772-j*.184,y=6.19+t*.19,x=.707+.044*j
     horn.sweep([h(x-.131,y-.071,z+.17,.115),h(x,y+.03,z,.103),h(x+.161,y+.23+.073*t,z-.21,.039),h(x+.24,y+.257+t*.133,z-.32,.005)],10,t=>t>.67?bronze:armour,head,{sub:3})
   }
   for(let j=0;j<5;j++){
     const x=.511-j*.047,z=6.28+j*.227,y=5.14-.034*j
     horn.sweep([h(x-.021,y+.053,z,.079),h(x,y,z-.085,.071),h(x+.044,y-.13,z-.26,.046),h(x+.103,y-.155,z-.36,.003)],9,t=>t>.6?bronze:dusk,jaw,{sub:2})
   }
   hide.sweep([h(.24,5.241,6.44,.109),h(.38,5.093,6.213,.124),h(.45,4.854,5.856,.076),h(.58,4.675,5.397,.012)],10,bronze,jaw,{sub:2})
 }
 horn.sweep([[0,5.601,7.67,.156],[0,5.812,7.523,.151],[0,6.073,7.32,.086],[0,6.281,6.939,.006]],full?12:6,t=>t>.42?edge:bronze,head,{sub:full?3:1})
 if(full){
    for(let i=0;i<6;i++){
      const n=5.011+i*.257
      const hh=6.49-.57*ease(i/5)
      horn.sweep([[0,hh-.13,n+.25,.176,.14],[0,hh+.023,n,.224,.129],[0,hh+.16,n-.246,.069,.063],[0,hh+.19,n-.397,.002]],9,i%2?collar:armour,head)
    }
 }
}
function leg(s:Studio,u:number,front:boolean){
 const {art,full,core,hide,horn}=s
 const axis=front?-1:1
 const root:Point3=front?[u*.97,3.74,1.45]:[u*.862,3.37,-1.67]
 const knee:Point3=front?[u*1.58,2.19,.916]:[u*1.54,2.08,-.589]
 const hock:Point3=front?[u*1.735,.79,2.395]:[u*1.756,.95,-2.531]
 const foot:Point3=front?[u*1.84,.272,2.937]:[u*1.757,.282,-1.749]
 const shoulder=art.add(root,core,front?'Shoulder':'Hip')
 const elbow=art.add(knee,shoulder,front?'Elbow':'Knee')
 const wrist=art.add(hock,elbow,'Hock')
 const paw=art.add(foot,wrist,'Foot')
 const avg=(a:Point3,b:Point3,k:number,r:number):Ring=>[mix(a[0],b[0],k),mix(a[1],b[1],k),mix(a[2],b[2],k),r]
 const a=front?.681:.805,b=front?.412:.452
 hide.sweep([
   [...root,a*.94],avg(root,knee,.261,a),avg(root,knee,.542,a*.92),avg(root,knee,.804,b*1.13),
   [...knee,b*1.024],avg(knee,hock,.203,b*1.188),avg(knee,hock,.517,b*.947),avg(knee,hock,.834,b*.711),
   [...hock,b*.79],avg(hock,foot,.5,b*.664),[...foot,b*.87]],full?19:7,(t,angle)=>Math.cos(angle)<-.57?0x775840:(t>.74?onyx:skin),
   t=>t<.42?cross(shoulder,elbow,(t-.261)*5):t<.825?cross(elbow,wrist,(t-.636)*5.3):cross(wrist,paw,(t-.836)*6),{sub:full?3:1,ridge:.034})
 const [x,y,z]=foot
 hide.ellipsoid([x,y,z+.074],[.44,.265,.59],paw,skin,full?16:8)
 for(let j=-1;j<=1;j++){
   const xx=x+j*.248,zz=z+.45+.127*(1-Math.abs(j))
   hide.sweep([[x+j*.13,.28,z,.158],[xx,.25,zz-.21,.151],[xx+j*.036,.19,zz+.16,.137,.171],[xx+j*.063,.141,zz+.282,.062]],full?9:5,armour,paw)
   horn.sweep([[xx+j*.034,.217,zz+.11,.126],[xx+j*.064,.223,zz+.297,.09],[xx+j*.086,.163,zz+.439,.053],[xx+j*.105,.018,zz+.55,.005]],full?9:4,(t)=>t>.37?edge:bronze,paw,{sub:full?3:1})
 }
 if(full){
   // The tendons flare over the wrist. Layer small scutes along the load-bearing side.
   for(let j=0;j<7;j++){
     const t=.136+.114*j
     const v=avg(knee,hock,t,0)
     const width=b*(1.13-.48*t)
     const bind=cross(elbow,wrist,(t-.32)*1.81)
     const angle=front?.781:-.534
     const q:Point3=[v[0]+u*.061,v[1]+.61*width,v[2]-axis*.602*width]
     horn.ellipsoid(q,[width*.718,.133,width*.77],bind,j%3===1?0x74634e:0x5b5347,12,[angle,u*.095,.031],.87)
   }
   for(let j=0;j<4;j++){
     const t=.12+.17*j
     const v=avg(root,knee,t,0)
     const p=v[0]+u*a*(.74+.155*Math.sin(PI*t*1.47))
     const start:Point3=[p-u*.1,v[1],v[2]]
     const end:Point3=[p+u*(.293-.036*j),v[1]+.35,v[2]-.33]
     horn.sweep([[...start,.164,.235],[p+u*.101,v[1]+.123,v[2]-.072,.134,.177],[...end,.004]],11,t=>t>.64?bronze:armour,shoulder,{sub:3,ridge:.061})
   }
   for(let j=0;j<6;j++){
      const t=.17+.11*j,at=avg(knee,hock,t,b)
      const len=.29-t*.14
      const p=at[0]+u*b*(1-t*.42)
      horn.sweep([[p,at[1]-.173,at[2],.092],[p,at[1],at[2],len,.146],[p+u*.114,at[1]+.233,at[2]+axis*.16,.024]],9,j%3===0?bronze:armour,elbow)
   }
   horn.sweep([[knee[0],knee[1]+.08,knee[2]+axis*.1,.245],[knee[0]+u*.098,knee[1]+.07,knee[2]+axis*.27,.18],[knee[0]+u*.218,knee[1]+.26,knee[2]+axis*.801,.01]],10,bronze,elbow)
 }
 const rest=[shoulder,elbow,wrist,paw].map(j=>art.bones[j].position.clone())
 return {front,u,shoulder,elbow,wrist,paw,rest}
}
export function sculpt(full:boolean,materials:Art){
 const s=studio(full)
 const tail=spine(s)
 crown(s)
 const limbs=sides.flatMap(u=>[leg(s,u,false),leg(s,u,true)])
 const wings=sides.map(u=>makeWing(s,u))
 const group=new T.Group()
 group.name=full?'The sentinel':'Sky patrol'
 group.add(s.art.bones[0])
 group.updateMatrixWorld(true)
 const skeleton=new T.Skeleton(s.art.bones)
 for(const key of ['hide','horn','sail','fire']as const){
    const mesh=s[key].mesh(materials[key],skeleton,full&&key!=='fire')
    mesh.name=key;group.add(mesh)
 }
 const {neck,throat,atlas,head,jaw,core}=s
 return {full,group,bones:s.art.bones,tail,wings,limbs,neck,throat,atlas,head,jaw,core,eyes:s.eyes}
}
