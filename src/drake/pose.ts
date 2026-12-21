import type { Beast } from './anatomy'
import {clamp,ease,mix} from '../sim/course'
import {V} from '../scene/kit'

const support=V()
export interface Motion {
  t:number
  phase:number
  fly:number
  power:number
  bank:number
  roar:number
  jaw:number
  impact:number
  reach:number
  guard:number
  watch:number
}
export function animate(model:Beast,m:Motion){
 const {bones:b,tail,wings,limbs,core,neck,throat,atlas,head,jaw}=model
 const {t,phase,bank,roar,impact,reach,guard,fly,power,watch}=m
 const breath=Math.sin(t*1.94)
 if(model.eyes.length){
   const pulse=(x:number)=>ease((x+.093)/.095)*(1-ease(x/.133))
   const beat=Math.max(pulse(t-6.17),pulse(t-9.66),t>12?pulse((t-12.72)%5.71-.96):0)
   for(const eye of model.eyes)b[eye].scale.y=1-.98*beat
 }
 const stretched=fly*(1-reach*.87)
 const dip=-impact*.68+(.056+.03*roar)*breath-.076*guard
 const c=b[core]
 c.position.y=3.38+dip
 c.rotation.set(impact*.083+fly*.066*Math.cos(phase-.22)-.115*roar,0,0)
 b[neck].rotation.set(.48*stretched+.212*guard+.065*impact-.16*roar-.133*reach+.025*breath,.43*watch,.045*Math.sin(.79*t))
 b[throat].rotation.set(.26*stretched+.19*guard-.136*roar+.021*Math.sin(1.94*t-.44),.42*watch,0)
 b[atlas].rotation.set(-.19*stretched-.135*guard+.135*impact+.033*breath,.32*watch,-bank*.28)
 b[head].rotation.set(-.52*stretched-.127*guard+.095*reach+.162*roar+.025*Math.cos(2.31*t),.21*watch+.061*Math.cos(1.41*t),.048*Math.sin(.85*t))
 b[jaw].rotation.x=.003+.015*(.5+.5*Math.sin(t*1.94))+.79*m.jaw
 for(let i=0;i<tail.length;i++){
    const k=(i+1)/tail.length,angle=t*(1.44+fly*.54)-i*.66
    b[tail[i]].rotation.set(fly*(.043+.05*Math.cos(phase*.75-i*.51))+(1-fly)*(.017*Math.cos(angle)+.018*i/8+.015*roar),
      (.039+.112*k)*Math.sin(angle)-.105*bank+(1-fly)*(.141-.079*k),.023*Math.cos(angle))
 }
 for(const limb of limbs){
   const {front,u,shoulder,elbow,wrist,paw}=limb
   const fold=fly*(1-reach)
   b[shoulder].rotation.set(fold*(front?1.073:.951)+u*.035*fold*Math.sin(t),u*.072*fold,u*(.13*fold+.18*impact))
   b[elbow].rotation.set(fold*(front?1.12:-.27),0,-u*impact*.32)
   b[wrist].rotation.x=fold*(front?.25:1.08)
   b[paw].rotation.set(-.39*fold,0,0)
   if(fold>=.018){
      b[shoulder].position.copy(limb.rest[0])
      b[elbow].position.copy(limb.rest[1])
      b[wrist].position.copy(limb.rest[2])
      b[paw].position.copy(limb.rest[3])
   }else{
      // Keep each palm planted during the landing compression and recovery.
      const knee=b[elbow],ankle=b[wrist],leg=b[shoulder]
      const restFront=front?.916:-.589
      leg.position.y=(front?.36:-.01)-dip*.19
      knee.position.y=(front?-1.55:-1.29)-dip*.38
      knee.position.z=restFront-(front?1.45:-1.67)+(front?-1:1)*impact*.33
      ankle.position.y=(front?-1.4:-1.13)-dip*.43
      ankle.position.z=(front?2.395:-2.531)-restFront-(front?-1:1)*impact*.33
      ankle.updateWorldMatrix(true,false)
      support.set(u*(front?1.84:1.757),front?.272:.282,front?2.937:-1.749)
      support.applyMatrix4(model.group.matrixWorld)
      ankle.worldToLocal(support);b[paw].position.copy(support)
      b[paw].rotation.set(-c.rotation.x,0,-(b[shoulder].rotation.z+b[elbow].rotation.z))
   }
 }
 for(const {u,upper,lower,carpal,digits}of wings){
   const offset=bank*u*.18
   const beat=Math.sin(phase)*power
   const sweep=Math.sin(phase-.86)*power
   const braking=reach*fly
   const folding=1-Math.max(fly,roar*.59,impact*.82)
   b[upper].rotation.set(-.164*braking-.088*folding,
      u*(.126*folding+.074*beat+offset),u*(.112+.827*folding+.528*beat+.215*braking+offset),'YZX')
   b[lower].rotation.set(-.181*braking,
      u*(.29*folding+.141*Math.cos(phase-.29)*power),u*(-.422*folding-.009+.157*sweep-.071*braking),'ZYX')
   b[carpal].rotation.set(.064*beat,
      u*(.991*folding+.122*Math.cos(phase)*power),u*(-.422*folding+.213*sweep-.21*braking),'YXZ')
   for(let j=0;j<digits.length;j++){
      const {bone,joint}=digits[j]
      const k=j/(digits.length-1)
      b[bone].rotation.set(-.042*folding,u*(.296-k*1.057)*folding,u*(.021+.13*Math.sin(phase-1.09)*power))
      b[joint].rotation.set(-.044*folding,u*(.146-.15*k)*folding,u*(-.44*folding+.374*power*Math.sin(phase-1.44)-braking*.193))
   }
 }
}
export function soar(t:number,phase:number,bank=0):Motion{
 const power=.072+.93*ease(.5+.915*Math.sin(t*.838))
 return {t,phase,fly:1,power,bank,roar:0,jaw:0,impact:0,reach:0,guard:0,watch:.17*Math.sin(.767*t)}
}
export function landingPose(t:number):Motion{
 const settled=ease((t-5.63)/1.47)
 const impact=t<5.76?0:ease((t-5.76)/.41)*(1-ease((t-6.16)/.97))
 const call=ease((t-7.06)/.69)*(1-ease((t-8.23)/1.17))
 const jaw=ease((t-7.29)/.38)*(1-ease((t-8.38)/.77))
 const phase=t*2.564+(.24*Math.sin(t*1.75))-.75
 return {t,phase,fly:1-settled,power:.79*(1-ease((t-5.4)/1.14)),bank:.12*Math.sin(t*1.26)*(1-settled),
   roar:call,jaw:jaw*(.94+.06*Math.sin(t*16)),impact,reach:ease((t-4.03)/1.67)*(1-ease((t-7.19)/.83)),
   guard:ease((t-5.48)/.65)*(1-ease((t-6.5)/.83))+.81*ease((t-8.61)/1.54),
   watch:-.18+.102*Math.cos(t*1.03)}
}
