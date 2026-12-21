import { Color } from 'three'
import { V } from '../scene/kit'
import { ease } from '../sim/course'
import type { Studio } from './anatomy'
import type { Point3 } from './loft'
import {fit,form,patch,shade,type Form} from './cranium'

/** Carve back the facial surface where it meets the recessed eye socket. */
export function socket(shape:Form,p:Point3){
  const sign=Math.sign(p[0])
  const dx=Math.abs(p[0])-.712,dz=p[2]-6.469
  if(Math.abs(dx)>.62||Math.abs(dz)>.61)return
  const x=.725*dx-.689*dz
  const y=p[1]-(shape.young?5.972:6.022)-x*shape.tilt/(.242*shape.eye)
  const r=Math.hypot(x/(.32*shape.eye),y/(shape.young?.297:.207))
  const carve=ease((1.38-r)/.66)*Math.max(0,.689*dx+.725*dz+.147)
  p[0]-=sign*carve*.689
  p[2]-=carve*.725
}

/** The lids and iris share a moving rim. As the eye closes, the outer edge
 * stays on the skull and carries the loose tissue across the cornea. */
export function gaze(s:Studio,side:number){
  const {hide,fire,full,spec}=s,shape=form(spec)
  const {young,eye,tilt}=shape
  const half=.242*eye,height=(young?.169:.107)*eye,level=young?5.972:6.022
  const lid=full?s.art.add(fit(shape,[side*.712,level,6.469]),s.head,'Blink'):s.head
  if(full)s.eyes.push(lid)
  function place(x:number,y:number,d:number):Point3{
    const along=x*half,dy=tilt*x+height*y
    const depth=d-(young?.053:.026)+eye*(.052-.068*x*x-.039*y*y)-.21*dy
    return [side*(.712+.725*along+.689*depth),level+dy,6.469-.689*along+.725*depth]
  }
  const open=young?.96:spec.name==='Aotrom'||spec.name==='Glane'?.738:
    spec.name==='Cuir'||spec.name==='Baide'?.666:spec.name==='Tairn'||spec.name==='Sgaeyl'?.496:.562
  const heightAt=(x:number,sign:number)=>Math.max(.0001,1-x*x)**(young?.621:.68)*
    (sign>0?open:(young?.94:.965))
  const w=full?58:8,h=full?32:4
  const iris=new Color(spec.iris),tone=new Color()
  for(let i=0;i<=h;i++){
    const v=2*i/h-1
    for(let j=0;j<=w;j++){
      const x=2*j/w-1,y=heightAt(x,v)*v
      const a=x*(young?1.154:1.796)+(young?.178:.26),b=y*(young?.978:.895)+.051*x+.031
      const radius=Math.hypot(a,b),angle=Math.atan2(b,a)
      const pupil=Math.sqrt((a/(young?.513:.222))**2+(b/.938)**2)+Math.abs(a)*.37
      const fibre=.793+.229*Math.sin(49*angle+radius*3)+.14*Math.cos(73*angle-6*radius)
      const pigment=ease((pupil-.82)/.245)*(1-ease((radius-.79)/.212))
      const rim=(.26+.74*ease((1-Math.abs(v))/.562))*(.145+.83*ease((.752-v)/.946))
      const radiance=pigment*fibre*rim*(.358-.251*b+.112*Math.cos(15*radius))
      const sky=.071*Math.exp(-((b-.32)**2)*22)*(1.13-.49*Math.cos(a*8+v))*rim
      const spark=1.28*Math.exp(-((a+.276*side)**2*174+(b-.169)**2*314))+.19*Math.exp(-((a-.136*side)**2*321+(b+.374)**2*346))
      if(full){
        tone.copy(iris).multiplyScalar(radiance)
        tone.r+=.005+.64*sky+spark*1.36
        tone.g+=.004+.76*sky+spark*1.14
        tone.b+=.003+sky+spark
      }else tone.copy(iris).multiplyScalar((.021+.48*ease(Math.abs(x)*(young?2.1:4))*ease((1-Math.abs(x))*2))*(1-.56*Math.abs(v)))
      // At flight distance the eye itself folds into the skin, replacing the lids.
      const depth=full?0:.056-.136*(x**6+v**6)
      const k=fire.add(V(...place(1.025*x,1.058*y,depth)),tone,lid,j/w,i/h)
      if(i&&j)patch(fire,k,w,side>0)
    }
  }
  if(!full)return
  // The outer fold turns into the bony cheek. Pigment darkens toward the
  // contact crease so the silhouette survives reduced shadow resolution.
  const rows=[
    [.984,.969,-.016,1,.42],[1.016,1.043,.018,.953,.19],
    [1.053,1.19,.039,.627,.62],[1.14,1.415,.047,.328,1.01],
    [1.24,1.57,.035,.124,.84],[1.34,1.712,.019,.026,.53],
    [1.51,1.968,.013,0,.84],[1.74,2.43,-.086,0,.72]
  ]
  const n=72
  for(let i=0;i<rows.length;i++){
    const [rx,ry,depth,weight,light]=rows[i]
    const first=hide.pos.length/3
    for(let j=0;j<=n;j++){
      const angle=j*Math.PI*2/n
      const x=Math.cos(angle),sign=Math.sin(angle)>=0?1:-1,y=sign*heightAt(x,sign)
      const p=place(x*rx,y*ry,depth+(ry-1)*(young?.012:.039))
      const rim=young?.457+.287*y:.232-.193*y
      const color=shade(i<2?0x190f0d:spec.hide,spec.plate,rim,light)
      const k=hide.add(V(...p),color,[s.head,lid,weight],x*rx*.582,y*ry*.264)
      if(i&&j)patch(hide,k,n,side<0)
    }
    hide.seams.push([first,first+n])
  }
}
