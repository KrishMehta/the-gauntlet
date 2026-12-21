import * as T from 'three'
import {sculpt,type Beast} from './anatomy'
import {animate,soar,landingPose} from './pose'
import {paints,type Art} from './loft'
import {landing} from '../scene/field'
import {V,random} from '../scene/kit'
import {clamp,ease,damp,mix,PI,type Point} from '../sim/course'
import type {Soundscape} from '../sound'

const temp=V(),eye=V(),look=V()
export class Eyrie {
 static async create(){
    const material=await paints(true)
    return new Eyrie(material)
 }
 readonly root=new T.Group()
 readonly patrol:Beast[]=[]
 readonly sentinel:Beast
 nearest?:T.Vector3
 lastTime=-1
 introP=V()
 introQ=new T.Quaternion()
 introFov=56
 altitude=10
 animTime=[-10,-10,-10]
 constructor(art:Art){
    this.sentinel=sculpt(true,art)
    this.root.add(this.sentinel.group)
    this.sentinel.group.visible=false
    for(let i=0;i<3;i++){
       const dragon=sculpt(false,art)
       this.patrol.push(dragon)
       this.root.add(dragon.group)
       dragon.group.scale.setScalar([.913,.737,.68][i])
       if(i===2)dragon.group.traverse(c=>{if(c instanceof T.Mesh)c.castShadow=true})
    }
 }
 flight(dt:number,time:number,p:Point,menu:boolean,camera:T.PerspectiveCamera,quality:number){
    const pat=this.patrol
    let dist=Infinity
    this.lastTime=-1
    this.sentinel.group.visible=false
    this.altitude=damp(this.altitude,Math.max(p.y+7.03,9.41),.754,dt)
    for(let i=0;i<3;i++){
       const animal=pat[i],g=animal.group
       g.visible=!(i===2&&menu||i===1&&quality===0)
       if(!g.visible)continue
       let dx=0,dz=0,bank=0
       if(i===0){
          const a=time*.091+.009
          const u=Math.sin(a),v=Math.cos(a)
          g.position.set(72+88*u+64*(1-v),16.8+7.8*Math.sin(a*2.4)+.27*Math.cos(time*3.04),-109+54*u-85*(1-v))
          dx=88*v+64*u;dz=54*v-85*u;bank=-.29-.15*v
       }else if(i===1){
          const a=time*.067
          g.position.set(216+132*Math.sin(a),33+16*Math.sin(1.76*a),-118+173*Math.sin(a+.92))
          dx=Math.cos(a)*132;dz=173*Math.cos(a+.92);bank=.31+.14*Math.sin(a)
       }else{
          // A low sweep across the sun can throw the moving wing shadow over the route.
          const a=time*.221-1.181
          g.position.set(22.14+85*(1-Math.cos(a)),this.altitude+12*(1-Math.cos(a))+.263*Math.cos(time*3.17),-33.56+74*Math.sin(a))
          dx=85*Math.sin(a);dz=74*Math.cos(a);bank=-.279-.18*Math.sin(a*1.72)
       }
       g.rotation.set(-.058,Math.atan2(dx,dz),bank,'YXZ')
       const d=camera.position.distanceToSquared(g.position)
       if(d<dist){dist=d;this.nearest=g.position}
       const delta=time-this.animTime[i]
       if(delta<0||delta>(d>27000?.045:d>9800?.028:0)){
         this.animTime[i]=time
         animate(animal,soar(time+i*4.054,time*(3.04+.065*i)+i*1.24+.29,bank))
       }
    }
 }
 finale(t:number,p:Point,cam:T.PerspectiveCamera,sound:Soundscape,reduced:boolean){
    const animal=this.sentinel,g=animal.group
    if(this.lastTime<0){
      this.introP.copy(cam.position)
      this.introQ.copy(cam.quaternion)
      this.introFov=cam.fov
    }
    for(const other of this.patrol)other.group.visible=false
    g.visible=true
    const remaining=clamp(1-t/6)
    const fade=ease((t-4.1)/1.9),royal=ease((t-8.3)/1.81)
    const pose=landingPose(t)
    const side=40*remaining**1.74
    const distant=-67*remaining**1.28
    const height=33*remaining**1.096
    g.position.set(landing.x+side,landing.y+height,landing.z+distant)
    g.rotation.set(.133*(1-fade)-.135*pose.reach*(1-pose.impact)*(1-fade),
      -.573+.465*fade,(1-fade)*(.107-.32*Math.sin(t*1.33)),'YXZ')
    animate(animal,pose)
    this.nearest=g.position
    for(const [at,cue,value]of [[1.5,'wing',.65],[4,'wing',1],[6,'impact',1],[7.65,'roar',1]]as const){
       if(this.lastTime<at&&t>=at)sound.cue(cue,g.position,value)
    }
    this.lastTime=t
    const wide=clamp((1.59-cam.aspect)/.96)
    const begin=ease(t/.86)
    const jolt=reduced?0:.174*Math.sin(t*76.41)*pose.impact
    let fov=49
    if(t<2.34||reduced&&t<4.02){
       const dolly=reduced?0:ease(t/2.43)
       eye.set(p.x-1.18-dolly*1.48,p.y+1.32-.68*dolly,p.z+3.2-.72*dolly)
       look.set(g.position.x+1,g.position.y-6.44,g.position.z+2)
       fov=mix(56,44,dolly)
    }else if(t<4.02){
       const u=(t-2.34)/1.68
       eye.copy(g.position).add(temp.set(-14.13-u*5.06,-1.68+u*1.08,14.6-5.04*u))
       look.copy(g.position).add(temp.set(-1,3.41,2.56))
       fov=52-.96*u
    }else if(t<7.28){
       const u=reduced?0:ease((t-4.02)/3.26)
       eye.set(p.x-1.08-u*.68,p.y+1.26-.37*u+jolt,p.z+3.1+.11*u)
       look.copy(g.position).add(temp.set(-.625,3.51,.2))
       fov=54.3-4.4*u
    }else{
       const u=reduced?.66:ease((t-7.28)/3.46)
       eye.copy(g.position).add(temp.set(-9.71+u*1.96,3.14+1.21*u,10.68+u*1.34))
       look.copy(g.position).add(temp.set(-.911-1.86*royal,6.91-2.78*royal,5.39-.6*u))
       fov=45.5-royal*5.19
    }
    cam.position.copy(eye)
    cam.lookAt(look)
    if(begin<1){
      cam.position.lerp(this.introP,1-begin)
      cam.quaternion.slerp(this.introQ,1-begin)
    }
    cam.fov=mix(this.introFov,fov+12*wide,begin)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
 }
}
