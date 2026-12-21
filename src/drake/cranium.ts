import { Color } from 'three'
import {clamp,ease,mix} from '../sim/course'
import type {Dragon} from './bonds'
import type {Point3,Shell,Swatch} from './loft'

// Brow width, muzzle width, facial depth, snout length, eye aperture and
// cant, cheek spine length, and the relief of the median crest.
type Shape=[number,number,number,number,number,number,number,number]
const forms:Record<Dragon['name'],Shape>={
  Tairn:   [1.155,1.12,1.12,1.067,1.065,.084,1.065,1.23],
  Andarna: [1.14, .781,1.19, .54,1.22,.038, .56, .63],
  Feirge:  [ .89, .71, .96,1.09,1.05,.105,1.08, .78],
  Aotrom:  [1.01,1.01,1.01, .96,1.13,.069, .72, .80],
  Sliseag: [1.13,1.03,1.12, .97, .94,.073,1.06,1.31],
  Deigh:   [ .94, .86, .96,1.05,1.00,.083, .93,1.18],
  Baide:   [1.03, .94, .99, .88,1.13,.093,1.09, .93],
  Cath:    [1.12,1.22,1.11, .89, .882,.053, .78,1.09],
  Glane:   [ .91, .77, .91,1.04,1.15,.105,1.13, .85],
  Cuir:    [1.1,1.15,1.03,1.025,1.08,.097, .72, .78],
  Sgaeyl:  [1.00, .88,1.03,1.04,1.06,.102,1.02,1.23],
  Chradh:  [1.21,1.313,1.16, .847, .925,.041,1.04, .78]
}
// Bridge fullness, tip taper, chin mass and upturn at the nostrils.
const muzzles:Record<Dragon['name'],[number,number,number,number]>={
  Tairn:   [ .065,.097,1.043,-.062],  Andarna: [-.15,.04,.79,.062],
  Feirge:  [-.087,.158,.95,-.10],    Aotrom:  [ .034,.04,.987,.035],
  Sliseag: [ .061,.082,1.045,-.019], Deigh:   [-.015,.114,.936,-.052],
  Baide:   [ .105,.034,.89,.018],    Cath:    [ .102,.021,1.12,.084],
  Glane:   [-.112,.177,.904,-.128],  Cuir:    [ .081,.042,1.03,-.01],
  Sgaeyl:  [-.034,.216,.99,-.146],   Chradh:  [ .134,.013,1.189,.123]
}
export function form(spec:Dragon){
  const [width,muzzle,depth,length,eye,tilt,fan,crest]=forms[spec.name]
  const [bridge,taper,chin,upturn]=muzzles[spec.name]
  return {width,muzzle,depth,length,eye,tilt,fan,crest,bridge,taper,chin,upturn,young:spec.name==='Andarna'}
}
export type Form=ReturnType<typeof form>

/** Reshape a whole cranium together, including the borders between lips,
 * gums and teeth. Leave the neck attachment and mandible pivot in place. */
export function fit(shape:Form,[x,y,z]:Point3):Point3{
  const face=ease((z-4.55)/.86)
  const nose=ease((z-6.40)/1.04)
  const tip=ease((z-7.08)/.712)
  const cheek=shape.young?1-.132*ease((5.79-y)/.534):1
  const w=mix(shape.width,shape.muzzle,nose)*(1+shape.bridge*nose*(1-tip)-shape.taper*tip)*cheek
  const h=mix(shape.depth,shape.young?.954:shape.depth,nose)
  const height=mix(1,h,Math.max(face,ease((y-6.31)/.784)))
  const jaw=Math.min(0,y-5.344)*(shape.chin-1)*face
  // A smooth start to the change in length avoids a kink below each eye.
  const dz=z<=6.29?0:z<6.65?(z-6.29)**2/.72:z-6.47
  return [x*mix(1,w,Math.max(face,ease((Math.abs(x)-.57)*2.5))),
    5.52+(y-5.52)*height+jaw+tip*shape.upturn,z+dz*(shape.length-1)]
}
export function shade(a:Swatch,b:Swatch,u:number,value=1){
  return new Color(a).lerp(new Color(b),clamp(u)).multiplyScalar(value)
}
export function patch(shell:Shell,i:number,width:number,positive:boolean){
  if(positive)shell.quad(i-width-2,i-width-1,i,i-1)
  else shell.quad(i-1,i,i-width-1,i-width-2)
}
