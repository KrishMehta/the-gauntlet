import * as T from 'three'
import { V } from '../scene/kit'
import { clamp, ease } from '../sim/course'
import type { Studio } from './anatomy'
import type { Point3, Ring } from './loft'

/** A convex cornea inside the socket. Its surface is a tilted almond, with
 * pigment fibres following the radius of the iris around a vertical slit. */
export function gaze(s:Studio,u:number){
  const {hide,horn,fire}=s
  const head=s.art.add([u*.784,5.972,6.314],s.head,'Nictitating lid')
  s.eyes.push(head)
  const position=(x:number,v:number,depth=0):Point3=>{
    const lid=Math.max(.00001,1-x*x)**.665
    const along=.181*x
    const dy=lid*v*(v>0?.077:.095)
    const curve=.046-.083*x*x-dy*dy*2.52+depth
    return [u*(.784+.663*along+.749*curve),5.972+.036*x+dy,6.314-.749*along+.663*curve]
  }
  // The eyes point slightly inwards to watch the cadet.
  const w=54,h=36
  const light=new T.Color()
  for(let i=0;i<=h;i++){
    for(let j=0;j<=w;j++){
       const x=(j/w-.5)*2,v=(i/h-.5)*2
       const p=position(x,v)
       const a=x*1.91+.163,b=(p[1]-5.969)*10.65
       const radius=Math.hypot(a,b),angle=Math.atan2(b,a)
       const slit=Math.hypot(a*4.28,b*.95+Math.abs(a)*.7)
       const bright=ease((slit-.6)/.42)*(1-ease((radius-.78)/.221))
       const fibres=.83+.183*Math.sin(87*angle+radius*6)+.104*Math.cos(124*angle-radius*7)
       const iris=fibres*bright*(.84+.24*Math.sin(radius*10.21)+.36*(1-b))
       const lining=clamp(1-v*v)
       const spark=1.84*Math.exp(-((a+.34)**2*74+(b-.296)**2*144))
       const reflection=(.016+.13*Math.exp(-((b-.272)**2)*17))*lining
       light.setRGB(.008+iris*1.54+spark*3.1+reflection,.004+iris*.337+spark*2+reflection,.003+iris*.014+spark+reflection*1.44)
       const k=fire.add(V(...p),light,head,j/w,i/h)
       if(i&&j){
         if(u>0)fire.quad(k-w-2,k-w-1,k,k-1)
         else fire.quad(k-1,k,k-w-1,k-w-2)
       }
    }
  }
  for(const side of [-1,1]){
    const rim:Ring[]=[],ridge:Ring[]=[]
    for(let j=0;j<=12;j++){
      const x=(j/12-.5)*2
      const at=position(x,side,.003)
      const smooth=Math.sin(Math.PI*j/12)
      rim.push([...at,.013+.01*smooth,.011+.009*smooth])
      const anchor=position(x,side,-.017)
      ridge.push([anchor[0],anchor[1]+side*.035,anchor[2],.025+.026*smooth,.039+.019*smooth])
    }
    horn.sweep(rim,8,0x20171a,head,{sub:2})
    hide.sweep(ridge,11,side>0?0x474643:0x84725d,head,{sub:2,scale:1.7,ridge:.054})
  }
  const tide=position(-.266,.371,.003)
  fire.ellipsoid(tide,[.009,.007,.009],head,new T.Color(5.4,4.03,2.38),8)
}
