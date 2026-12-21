import * as T from 'three'
import {Batch, type XYZ, type Swatch, A, V, random} from './kit'
import {RADIUS,PI,turnPos,direction,lane,path,type Surface} from '../sim/course'

/** The switchbacks are built over half-round watchtowers. The corbels
 * step the weight of the turn back into the rock below the galleries. */
export function bastion(b:Batch,d:Surface){
 const dir=direction(d.row),rand=random(7471+d.row*919)
 const centre=lane(d.row)-RADIUS,z=path(d.row),base=d.y-4.81
 const cast=(top:number,btm:number,rTop:number,rBottom:number,offset:number,tint:number,material:Swatch='granite',start=0)=>{
   const h=top-btm,g=new T.CylinderGeometry(rTop,rBottom,h,45,1,false,dir*A,PI)
   if(offset){
     const pts=g.getAttribute('position')
     for(let j=0;j<pts.count;++j)pts.setX(j,pts.getX(j)-offset*(.5-pts.getY(j)/h))
     g.computeVertexNormals()
   }
   b.put(g,material,[centre-start,(top+btm)/2,z],undefined,undefined,tint,[4.85,Math.max(.22,h/2.72),rand(),rand()])
   g.dispose()
 }
 // The inner crown sits well below the walkable surface, leaving a
 // hollow behind the inner rail. Narrow astragals separate the courses.
 cast(base+.09,base-.38,4.98,4.91,0,0xa8a49c,'stone')
 cast(base-.35,base-.52,4.82,4.75,0,0x6e7477)
 cast(base-.51,base-.73,4.85,4.82,0,0xb5aea2,'stone')
 cast(base-.71,base-4.38,4.74,2.12,2.17,0x898c90)
 cast(base-4.35,base-5.47,2.08,1.59,1.14,0x747478,'granite',2.13)
 cast(base+.59,base+.37,4.94,4.94,0,0x8f8d87,'stone')
 cast(base+.385,base+.049,4.88,4.88,0,0x88898c)
 // Tie the flat back of the tower to the live rock.
 b.box('granite',[centre-1.23,base-1.37,z-dir*.33],[7.57,3.19,.86],0,0x777e85,[0,0,0],[2.6,1.1])
 const axis=V(0,1,0),local=V(1,0,0)
 const bays=7
 for(let n=0;n<bays;n++){
    const t=(n+.5)/bays,a=t*PI*dir,ca=Math.cos(a),sa=Math.sin(a)
    const top=turnPos(d.row,t).y
    const centreY=top-1.64,bot=centreY-1.48
    const spot=(r:number,y:number,u:number):XYZ=>[centre+ca*r+sa*u,y,z-sa*r+ca*u]
    const rot=new T.Quaternion().setFromAxisAngle(axis,a)
    const block=(r:number,y:number,u:number,w:number,h:number,length:number,tint:number,angle=0,bevel=0)=>{
      const q=angle===0?rot:rot.clone().multiply(new T.Quaternion().setFromAxisAngle(local,angle))
      b.box('stone',spot(r,y,u),[w,h,length],bevel,tint,q,[.37,.51,rand(),rand()])
    }
    // Deep, narrow iron-grated lancets within cut stone surrounds.
    b.box('dark',spot(4.899,centreY-.742,0),[.052,1.492,.55],0,0x8d8784,rot)
    b.rod('dark',spot(4.87,centreY,0),spot(4.924,centreY,0),.276,18,0x8d8784)
    for(const side of [-1,1]){
      for(let j=0;j<4;j++){
        block(4.944,bot+.182+.37*j,.385*side,.245,.361,.226,j%2?0xbdb6a9:0xb1aba2)
      }
      b.rod('iron',spot(4.95,bot,side*.093),spot(4.95,centreY+.244,side*.093),.024,6,0x7b756f)
    }
    for(const delta of [.24,.96])b.box('iron',spot(4.958,bot+delta,0),[.049,.037,.61],0,0xaba399,rot)
    if((n+d.row)%3===1)b.box('ember',spot(4.93,bot+.73,-.01),[.006,.82,.047],0,0x644025,rot)
    for(let j=-3;j<=3;j++){
      const angle=j*PI/7
      block(4.951,centreY+.394*Math.cos(angle),.394*Math.sin(angle),j?.25:.314,j?.247:.318,.174,
        j?j%2?0xaba89f:0xc4bdb0:0xd7cbb7,angle)
    }
    block(4.957,bot-.11,0,.31,.21,1.12,0xc5bbaa,0,.022)
    block(4.946,bot-.255,0,.184,.083,1.01,0x928e86)
 }
 for(let n=1;n<bays;n++){
   const t=n/bays,a=t*PI*dir,ca=Math.cos(a),sa=Math.sin(a)
   const top=turnPos(d.row,t).y-.94
   const at=(r:number,y:number):XYZ=>[centre+ca*r,y,z-sa*r]
   b.box('granite',at(4.905,(base+top)*.5),[.379,top-base,.478],0,0xa2a6a3,[0,a,0],[.45,(top-base)/2.73,rand(),rand()])
   for(const [h,w,v,l,color] of [[base+.24,.58,.91,.723,0x958f85],[base+.76,.68,.17,.751,0xc4baac],
     [base+.91,.51,.15,.59,0xb4ae9e],[top-.29,.51,.234,.568,0xa6a49b],[top-.093,.631,.181,.693,0xb7b2a4]]){
     b.box('stone',at(4.917,h),[w,v,l],0,color,[0,a,0],[.58,.63,rand(),rand()])
   }
   const bottom=at(2.14,base-4.21)
   bottom[0]-=2.05
   b.beam('stone',at(4.97,base-.16),bottom,.435,.474,.015,0x979991)
 }
}
