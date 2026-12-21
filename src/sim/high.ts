import {RAMP as R,CHIMNEY as C,rampAngleAt,rampPoint,LIP,SUMMIT,sideLine,woodAt,getDeck,groundAt,lane,zAt,clamp,PI,damp,wrap} from './course'
import type {Run,Input} from './game'

/** Wall friction, foot pressure, and curved movement share the player's world-space velocity. */
export class HighPath {
  turn=0
  traction=1
  needRunUp=false
  lastPress=0
  drive=0
  angle=0
  planted=0
  lastKnife=false
  recentBlade=0
  reset(){this.needRunUp=false;this.turn=this.lastPress=this.drive=this.angle=this.planted=this.recentBlade=0;this.lastKnife=false}
  intercept(r:Run,i:Input,dt:number){
    const newKnife=i.dagger&&!this.lastKnife
    this.lastKnife=i.dagger
    this.recentBlade=Math.max(0,this.recentBlade-dt)
    if(r.row===3){
      if(r.state==='brace'){
        this.climb(r,i,dt);return true
      }
      const at=r.s>=C.begin-.23&&r.s<=C.end+.12&&r.p.y<C.top-1.5
      if(at&&(r.state==='ground'||r.state==='air')&&r.gripLock<=0&&i.grab){
        if(Math.abs(r.p.x-sideLine.x)<.87&&r.s>C.end-1.17&&r.p.y>=C.base-.66){
          r.rescue(sideLine)
          return true
        }
        if(Math.abs(r.p.x-C.x)<(r.s<C.begin+.03?C.braceReach:.512)){
          r.reach(getDeck('chimneyBase'))
          r.setState('brace');r.floor=undefined
          r.coyote=0;r.v.x=r.v.z=0;r.yaw=PI;r.tilt=0
          this.lastPress=0;this.turn=0
          r.emit('grab')
          this.climb(r,i,dt)
          return true
        }
      }
    }
    if(r.row!==4)return false
    if(r.s<R.begin-3.04)this.needRunUp=false
    if(r.state==='dagger'){
      this.useBlade(r,i,dt)
      return true
    }
    if(r.floor?.deck.form==='ramp'||r.state==='slide'){
      this.runRamp(r,i,dt,newKnife)
      return true
    }
    if(r.state==='air'){
      const inReach=Math.abs(r.p.x-lane(4))<=R.width*.5+.24
      if(!inReach)return false
      if(r.catchGrace>0&&r.gripLock<=0&&r.p.y>SUMMIT.y-2.205&&r.s>LIP-.78&&r.p.y<SUMMIT.y-.12){
        this.catchLip(r)
        return true
      }
      const reach=woodAt(r.p.y+1.39)-r.s
      if(newKnife&&reach<.94&&reach>-.19&&r.p.y>R.y+1.5&&r.grip>.1&&this.recentBlade<=0){
        this.embed(r)
        return true
      }
      // Constrain a full-body collision against the face of the concave ramp.
      if(Math.abs(r.p.x-lane(4))<=R.width*.5&&r.s>R.begin&&r.s>=woodAt(r.p.y)-.003&&r.v.y<=0&&r.p.y<SUMMIT.y-1.93){
        this.angle=Math.min(PI*.5-.014,rampAngleAt(r.s))
        this.drive=Math.min(-.4,r.v.y)
        r.setState('slide')
        r.emit('slide');return true
      }
    }
    return false
  }
  private climb(r:Run,i:Input,dt:number){
    const p=r.p
    r.grip=clamp(r.grip-dt*(.071+.026*Math.abs(i.forward)))
    r.stamina=clamp(r.stamina-.012*dt)
    const lift=i.forward>.18? .51:i.forward<-.15? -1.94:0
    if(i.drop||!r.grip){
      r.letGo()
      return
    }
    this.lastPress-=dt
    const side=Math.abs(i.right)>.47?Math.sign(i.right):0
    if(this.lastPress<=0&&(r.buffer>0||side&&side!==this.turn)){
      this.turn=side||(this.turn===1?-1:1)
      this.lastPress=.321
      r.v.y=3.54+clamp(r.stamina)*.67
      r.buffer=0
      r.stamina=clamp(r.stamina-.046)
      r.emit('scrape',.65)
    }
    r.v.y=r.v.y>lift?Math.max(lift,r.v.y-8.45*dt):Math.min(lift,r.v.y+8.45*dt)
    const old=p.y
    p.y=Math.max(C.base,p.y+r.v.y*dt)
    r.stride+=Math.abs(p.y-old)
    p.x=damp(p.x,C.x-this.turn*.063,17,dt)
    const step=clamp(i.forward,0,1)*1.43
    p.z=Math.min(zAt(3,C.end-.33),p.z+step*dt)
    r.v.z=p.z>=zAt(3,C.end-.33)?0:step
    const pump=Math.sin((p.y-C.base)*3)
    r.leftHand={x:C.x+C.half,y:p.y+1.34+.155*pump,z:p.z+.135}
    r.rightHand={x:C.x-C.half,y:p.y+1.34-.155*pump,z:p.z+.135}
    r.leftFoot={x:C.x+C.half-.082,y:p.y+.37-.17*pump,z:p.z+.24}
    r.rightFoot={x:C.x-C.half+.082,y:p.y+.37+.17*pump,z:p.z+.24}
    if(p.y>C.top-2.076){
       p.y=C.top-2.056
       if(r.s>C.end-.79){
         r.clearHold()
         r.hang({deck:getDeck('chimneyLip'),hand:{x:p.x,y:C.top,z:zAt(3,C.end)},nx:0,nz:-1})
       }
    }
  }
  enter(r:Run){
    this.angle=rampAngleAt(r.s)
    this.drive=Math.max(.15,-r.v.z)
    if(this.drive>=6.8)this.needRunUp=false
    this.traction=.46+.54*clamp((this.drive-4.9)/2.16)
    r.tilt=this.angle
  }
  private runRamp(r:Run,i:Input,dt:number,newKnife:boolean){
    r.stamina=clamp(r.stamina-dt*.096)
    const forward=clamp(i.forward*Math.cos(i.yaw)+i.right*Math.sin(i.yaw),-1,1)
    const sprint=i.sprint&&!r.exhausted&&r.stamina>.018
    const theta=this.angle
    if(newKnife&&theta>.824&&r.grip>.1&&this.recentBlade<=0){
      this.embed(r);return
    }
    if(r.buffer>0&&this.drive>1.16&&r.state!=='slide'){
      r.setState('air');r.floor=undefined;r.buffer=r.coyote=0
      r.v.y=6.13+Math.sin(theta)*this.drive*.367
      r.v.z=-Math.max(.95,this.drive*Math.cos(theta)*.85)
      r.stamina=clamp(r.stamina-.11)
      r.fallReason='Slipped from the ramp';r.emit('jump')
      this.drive=0;return
    }
    // Tangential gravity increases along the arc as the normal force from feet decreases.
    const push=(sprint?17.55*this.traction:8.94)*Math.cos(theta)*forward
    const downhill=17.45*Math.sin(theta)
    const loss=this.drive>0?.95:-1.85
    const force=(r.state==='slide'?0:push)-downhill-loss
    this.drive+=force*dt
    if(sprint)this.drive=Math.min(this.drive,7.55)
    else if(this.drive>4.56)this.drive=Math.max(4.56,this.drive-5*dt)
    r.sprinting=sprint&&this.drive>0
    if(this.drive<=0&&r.state!=='slide'){
      r.setState('slide');r.emit('slide');r.fallReason='Slipped from the ramp'
    }
    this.angle=clamp(theta+this.drive*dt/R.radius,0,PI*.5-.018)
    if(this.angle>=PI*.5-.018)this.drive=Math.min(this.drive,-.01)
    const point=rampPoint(this.angle)
    r.p.y=point.y;r.p.z=-point.s
    r.v.z=-Math.cos(this.angle)*this.drive;r.v.y=Math.sin(this.angle)*this.drive
    r.v.x=damp(r.v.x,i.right*3.66+r.wind*.21,13,dt)
    r.p.x+=r.v.x*dt
    r.tilt=this.angle
    r.stride+=Math.abs(this.drive)*dt
    r.yaw+=wrap(-r.yaw)*(1-Math.exp(-15*dt))
    if(Math.abs(r.p.x-lane(4))>R.width*.5){
      r.floor=undefined;r.setState('air')
      return
    }
    r.floor=groundAt(r.p.x,r.p.z,r.p.y+.07,r.time)
    r.height=R.y
    if(this.angle<=.0001&&this.drive<=0){
      r.p.z=-R.begin+.21
      r.v.z=Math.min(6.02,-this.drive*.67)
      this.needRunUp=true
      r.recovery=.44
      this.drive=0
      r.tilt=0
      r.setState('ground')
      r.floor=groundAt(r.p.x,r.p.z,R.y+.03,r.time)
      r.emit('land',.7)
    }
  }
  private catchLip(r:Run){
    r.clearHold()
    r.hang({deck:SUMMIT,hand:{x:r.p.x,y:SUMMIT.y,z:-LIP},nx:0,nz:1})
    r.emit('scrape',.53)
  }
  private embed(r:Run){
    const y=Math.min(SUMMIT.y-.15,r.p.y+1.69)
    this.planted=y
    r.rightHand={x:r.p.x+.24,y,z:-woodAt(y)+.18}
    r.leftHand={x:r.p.x-.31,y:y-.43,z:-woodAt(y-.43)+.04}
    r.p.y=y-1.67
    r.p.z=Math.max(-woodAt(r.p.y)+.08,-woodAt(y)+.45)
    r.v={x:0,y:0,z:0};r.yaw=0
    r.setState('dagger');r.coyote=r.buffer=0;r.floor=undefined
    this.recentBlade=.35;r.tilt=0
    r.emit('dagger')
  }
  private useBlade(r:Run,i:Input,dt:number){
    r.grip=clamp(r.grip-dt*.144)
    if(i.drop||r.grip<=0){r.letGo();return}
    if(r.p.y>SUMMIT.y-2.16&&i.grab&&r.stateTime>.15){
      this.catchLip(r);return
    }
    const climb=clamp(i.forward)
    const delta=Math.max(0,this.planted-.945-r.p.y)
    r.v.y=Math.min(delta/dt,1.39*climb)
    r.p.y+=r.v.y*dt
    const y=Math.min(this.planted+.4,r.p.y+1.24)
    r.leftHand={x:r.p.x-.31,y,z:-woodAt(y)+.02}
    r.p.z=damp(r.p.z,Math.max(-woodAt(r.p.y)+.075,-woodAt(this.planted)+.44),12,dt)
    r.p.z=Math.max(r.p.z,-LIP+.34)
    if(r.buffer>0&&r.stateTime>.19){
       r.clearHold();r.setState('air')
       r.v.y=6.34;r.v.z=-2.27
       r.gripLock=.104;r.buffer=0
       r.emit('release');this.recentBlade=.194
    }
  }
}
