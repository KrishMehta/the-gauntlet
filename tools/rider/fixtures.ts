import {CHIMNEY, RAMP, SUMMIT, rampPoint, woodAt} from '../../src/sim/course'
import {BufferGeometry,Float32BufferAttribute} from 'three'
import type {RiderPose} from '../../src/rider'

export function chimney(phase:number,bias=0): RiderPose {
  const pump=Math.sin(phase), wall=CHIMNEY.half
  return {
    state:'brace',phase,
    leftHand:{x:-wall+bias,y:1.34+.155*pump,z:-.135},
    rightHand:{x:wall+bias,y:1.34-.155*pump,z:-.135},
    leftFoot:{x:-wall+bias+.082,y:.37-.17*pump,z:-.24},
    rightFoot:{x:wall+bias-.082,y:.37+.17*pump,z:-.24},
  }
}

export function embed(angle:number,progress:number) {
  const point=rampPoint(angle)
  const planted=Math.min(SUMMIT.y-.15,point.y+1.69)
  const y=planted-1.67+.725*progress
  const z=Math.max(-woodAt(y)+.08,-woodAt(planted)+.45)
  const free=Math.min(planted+.4,y+1.24)
  const pose:RiderPose={
    state:'dagger',progress,ramp:arc(y,z),
    rightHand:{x:.24,y:planted-y,z:-woodAt(planted)+.18-z},
    leftHand:{x:-.31,y:free-y,z:-woodAt(free)+.02-z}
  }
  return {pose,y,z}
}

export function arc(y:number,z:number) {
  return {y:RAMP.y+RAMP.radius-y,z:-RAMP.begin-z,radius:RAMP.radius}
}

export function board(){
  const pos:number[]=[],indices:number[]=[]
  let j=0
  function pair(y:number,z:number){
    if(j>0)indices.push(j-2,j-1,j,j,j-1,j+1)
    pos.push(-1.35,y,z,1.35,y,z)
    j+=2
  }
  pair(RAMP.y,-RAMP.begin+3)
  for(let i=0;i<=60;i++){
    const p=rampPoint(Math.PI*.5*i/60)
    pair(p.y,-p.s)
  }
  pair(SUMMIT.y+.15,-woodAt(SUMMIT.y))
  const geom=new BufferGeometry().setAttribute('position',new Float32BufferAttribute(pos,3)).setIndex(indices)
  geom.computeVertexNormals()
  return geom
}
