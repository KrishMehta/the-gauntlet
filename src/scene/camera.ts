import * as T from 'three'
import {cliffX} from './cliff'
import {damp, clamp, ease, wrap, PI, lane, WHEEL, groundAt, face, type Point} from '../sim/course'
import type {Run} from '../sim/game'
import { V } from './kit'
import { portraitFrames } from '../rider/portrait'

interface CameraPrefs {sensitivity:number;reducedMotion:boolean;invertY:boolean}
const temp=V(),target=V(),pivot=V(),move=V()
export class Lens {
  camera=new T.PerspectiveCamera(57,1,.066,6400)
  yaw=0
  guide=0
  pitch=.39
  pitchBias=0
  orbit=0
  lookAge=0
  height=0
  distance=4.02
  recoil=0
  shoulder=0
  onWheel=false
  private opening=0
  constructor(){this.resize()}
  resize(){
    this.camera.aspect=innerWidth/innerHeight
    this.camera.updateProjectionMatrix()
  }
  look(dx:number,dy:number,pref:CameraPrefs){
    if(!dx&&!dy)return
    if(this.opening>0){
      this.orbit=wrap(this.yaw-this.guide)
      this.pitchBias=this.pitch-.42
      this.opening=0
    }
    this.orbit=wrap(this.orbit-dx*pref.sensitivity*.00247)
    this.pitchBias=clamp(this.pitchBias+dy*pref.sensitivity*.00226*(pref.invertY?-1:1),-1.56,1.05)
    this.lookAge=0
  }
  recenter(){this.opening=0;this.lookAge=100;this.orbit=this.pitchBias=0}
  reset(run:Run,pref:CameraPrefs){
    this.yaw=this.guide=run.facing;this.pitch=.39;this.distance=4.22;this.height=run.p.y
    this.recenter()
    this.opening=run.time===0&&run.checkpoint===0&&run.mode!=='trial'&&!pref.reducedMotion?1:0
    this.track(run,0,pref,true)
  }
  bearing(run:Run){
    // A moving camera can follow a hairpin without remapping the left/right control mid-jump.
    return run.facing+this.orbit
  }
  track(run:Run,dt:number,pref:CameraPrefs,snap=false){
    const camera=this.camera,p=run.p,s=run.s
    if(camera.view?.enabled)camera.clearViewOffset()
    const step=run.floor?.deck.form==='stairs'
    const airborne=run.state==='air'
    const blade=run.state==='dagger',brace=run.state==='brace'
    const sideRope=run.row===3&&s>20.45&&s<24.5&&run.p.x>lane(3)+1.36
    const hanging=run.state==='hang'||run.state==='pull'||run.state==='rope'||blade
    const swinging=run.state==='swing'
    const moving=run.speed>.25
    const wheel=run.row===0?ease((s-27)/4)*ease((42-s)/4.2):0
    const pillars=run.row===0?ease((s-6.5)/3.3)*ease((30-s)/4):
        run.row===2?.89*ease((s-21.8)/3.6)*ease((40.3-s)/3.6):
        run.row===3?.59*ease((s-2.1)/3.2)*ease((18-s)/3):0
    const reduced=pref.reducedMotion
    // The first look runs entirely under live control. Any input immediately
    // hands framing to the normal follow camera. It never gates a takeoff.
    if(reduced||run.time>2.94)this.opening=0
    if(run.started)this.opening=Math.max(0,this.opening-dt/.39)
    const establishing=ease(this.opening)*ease((2.94-run.time)/2.78)
    this.lookAge+=dt
    if(moving&&this.lookAge>1.45&&Math.abs(this.orbit)<1.09){
      this.orbit=damp(this.orbit,0,step?4.3:2.8,dt)
      this.pitchBias=damp(this.pitchBias,0,3.4,dt)
    }
    if(hanging)this.guide+=wrap(run.yaw-this.guide)*(1-Math.exp(-3.2*dt))
    else this.guide+=wrap(run.facing-this.guide)*(1-Math.exp(-(step?27:7.5)*dt))
    const suspended=run.row===1?ease((s-2.7)/5.7)*ease((40-s)/5):run.row===2?ease((s-2.7)/4.8)*ease((26-s)/5):0
    const chimney=run.row===3?ease((s-15.8)/4.2)*ease((27-s)/3.4):0
    const desired=this.guide+this.orbit+establishing*.464+suspended*(run.row===1?.71:-.68)-(sideRope?.43:0)-(blade?.66:0)
    this.yaw+=wrap(desired-this.yaw)*(snap?1:1-Math.exp(-26*dt))
    const sway=reduced?0:Math.min(run.speed/5,1)*Math.sin(run.stride*4.38)*.016
    this.onWheel=wheel>.1
    const fall=clamp((-run.rise-.6)*.23)
    const up=run.row===4?ease((s-12)/8.2)*ease((28-s)/2.6):0
    const basePitch=-.567*establishing+(step?.214:hanging?.205:swinging?.219:.42)+pillars*.19-wheel*.032-suspended*(swinging?0:.102)+fall*.64-.35*up-.377*chimney+(hanging?.089:0)
    const angle=clamp(basePitch+this.pitchBias,-1.21,1.505)
    this.pitch=snap?angle:damp(this.pitch,angle,this.lookAge<.2?25:6,dt)
    const y=p.y+.05
    const landDip=Math.sin(Math.min(1,run.sinceLanding/.28)*PI)*run.landing
    this.height=snap?y:damp(this.height,y,airborne?10:21,dt)
    const height=this.height+(hanging||brace?1.38:1.16)+sway-(reduced?0:.087)*landDip
    const z=Math.cos(this.yaw),x=Math.sin(this.yaw)
    const framing=step||brace?0:hanging?sideRope?-.27:blade?-.42:.34:wheel*.36+.18+pillars*.18+suspended*(run.row===1?.38:-.8)
    this.shoulder=snap?framing-.81*establishing:damp(this.shoulder,framing-.81*establishing,10,dt)
    const scale=clamp(1.33-camera.aspect,0,.55)
    const length=(swinging?5.33:blade?3.26:hanging?3.96:4.27+suspended*.76)+scale*1.27-.72*wheel-.99*establishing+(reduced?0:run.sprinting?.22:0)
    pivot.set(p.x+z*this.shoulder,height,p.z-x*this.shoulder)
    move.set(Math.cos(this.pitch)*x,Math.sin(this.pitch),Math.cos(this.pitch)*z)
    // On a side view the shoulder offset can put the pivot *inside* the
    // stone. Keep the boom outside the handhold until the head clears it.
    if(run.hold&&hanging){
      const {hand,nx,nz}=run.hold
      const depth=(pivot.x-hand.x)*nx+(pivot.z-hand.z)*nz
      const back=Math.max(0,-move.x*nx-move.z*nz)
      const offset=Math.max(0,.34+Math.min(.26,back*1.9)-depth)*ease((hand.y+.65-height)/.72)
      pivot.x+=nx*offset
      pivot.z+=nz*offset
    }
    let distance=length
    // Sweep from the rider to the proposed eye. Keep a near-plane margin for stone and decking.
    for(let d=.46;d<length+.21;d+=.21){
      temp.copy(pivot).addScaledVector(move,d)
      if(temp.x<cliffX(temp.y,temp.z)+.26){distance=Math.max(.49,d-.48);break}
      if(d>1.04){
        const c=groundAt(temp.x,temp.z,temp.y+1.12,run.time,.16)
        if(c&&c.y>temp.y-.24){distance=d-.28;break}
      }
    }
    this.distance=snap||distance<this.distance?distance:damp(this.distance,distance,7.7,dt)
    camera.position.copy(pivot).addScaledVector(move,this.distance)
    const pitch=-this.pitch+.122*(this.distance/4.24)-.069*chimney-.057*up
    const roll=reduced?0:run.lean*.022
    camera.rotation.set(pitch,this.yaw,roll,'YXZ')
    const fov=56.5+establishing*10+(reduced?0:run.sprinting?4.25:0)+scale*8+wheel*3+(swinging?3:0)
    const next=snap?fov:damp(camera.fov,fov,7,dt)
    if(Math.abs(next-camera.fov)>.002){camera.fov=next;camera.updateProjectionMatrix()}
    camera.updateMatrixWorld()
  }
  portrait(head:T.Object3D,index:number,zoom:number){
    const camera=this.camera,aspect=camera.aspect
    const tall=aspect<=1
    const [,,,x,y,z]=portraitFrames[index]
    // Preserve the calibrated perspective as the player switches from
    // the upper body to a closer look at the face. Pull the camera back
    // only for the whole figure, to keep the legs in proportion.
    const seated=T.MathUtils.smoothstep(zoom,0,.76)
    const dist=T.MathUtils.lerp(3.95,-z,seated)
    const wide=tall?4.01:2.27, close=tall?.868:.530
    const height=wide*Math.pow(close/wide,zoom)*Math.max(1,(tall?.46:1.21)/aspect)
    const shiftX=tall?.5:Math.min(.758,.72+.022*zoom)
    const lift=zoom<.75?0:T.MathUtils.smoothstep(zoom,.75,1)
    const shiftY=tall?.075+.123*zoom+.032*lift:.126+.234*zoom+.045*lift
    // Move the lens parallel to the subject. Aiming a wide lens diagonally
    // past the face would elongate the features at the side of the frame.
    camera.rotation.set(0,-.39,0,'YXZ')
    const dx=x*seated,dy=T.MathUtils.lerp(.455,y,seated)
    target.set(dx,dy,-dist).applyQuaternion(camera.quaternion)
    head.getWorldPosition(camera.position).sub(target)
    camera.fov=2*Math.atan(.5*height/dist)*180/Math.PI
    camera.setViewOffset(aspect,1,(.5-shiftX)*aspect+dx/height,.5-shiftY-dy/height,aspect,1)
    camera.updateMatrixWorld()
  }
  title(t:number,center:Point){
    const camera=this.camera,aspect=camera.aspect,u=.5+.5*Math.sin(t*.115)
    if(camera.view?.enabled)camera.clearViewOffset()
    const width=clamp(aspect/1.45,.48,1.23)
    const a=.746+u*.147,lateral=.5*width
    const dist=(3.37+u*.21)*Math.max(1,1.05/aspect)
    camera.position.set(center.x-Math.sin(a)*dist,center.y+1.577+.028*Math.sin(t*.146),center.z+Math.cos(a)*dist)
    target.set(center.x-lateral*1.71,center.y+1.18,center.z-lateral*1.24)
    camera.lookAt(target);camera.fov=48+clamp(1-aspect)*12
    camera.updateProjectionMatrix();camera.updateMatrixWorld()
  }
}
