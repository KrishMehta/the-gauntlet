import * as T from 'three'
import { groundAt,LOG_R,direction,clamp } from '../sim/course'
const footShadow=()=>{
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=96
  const c=canvas.getContext('2d')!
  const a=c.createRadialGradient(48,48,1,48,48,48)
  for(const [s,v] of [[0,.85],[.17,.82],[.31,.66],[.57,.29],[.73,.12],[1,0]])a.addColorStop(s,'rgba(255,255,255,'+v+')')
  c.fillStyle=a;c.fillRect(0,0,96,96)
  return new T.CanvasTexture(canvas)
}
const colors=[0x100f0e,0x0d0b0a,0x0d0b0a]
/** Three soft contact patches sit on the sampled support surface. */
export class ContactShadow{
 group=new T.Group()
 patches:T.Mesh<T.PlaneGeometry,T.MeshBasicMaterial>[]=[]
 constructor(scene:T.Scene,texture:T.Texture=footShadow()){
   for(const color of colors){
     const m=new T.Mesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({color,transparent:true,opacity:.44,map:texture,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}))
     m.rotation.x=-Math.PI/2
     this.patches.push(m);this.group.add(m)
   }
   scene.add(this.group)
 }
 // While waiting on the plaza, both boots stay planted in the rest
 // stance. Keep the occlusion underneath the soles as the rider turns.
 stand(actor:T.Group){
   this.group.visible=actor.visible
   if(!actor.visible)return
   const a=actor.rotation.y, c=Math.cos(a),s=Math.sin(a)
   for(const [i,m] of this.patches.entries()){
     const sign=i===0?0:i===1?1:-1
     const x=sign*.124,z=sign*.046-.061
     m.visible=true
     m.position.set(actor.position.x+c*x+s*z,actor.position.y,actor.position.z+c*z-s*x)
     m.rotation.set(-Math.PI/2,0,a-sign*.127,'ZXY')
     m.material.opacity=i?.94:.52
     m.scale.set(i?.265:.86,i?.53:.69,1)
   }
 }
 follow(actor:T.Group,time:number){
   this.group.visible=actor.visible
   if(!actor.visible)return
   for(const [i,m] of this.patches.entries()){
     const a=actor.rotation.y
     const sign=i===0?0:i===1?1:-1
     const x=actor.position.x+sign*.131*Math.cos(a),z=actor.position.z-sign*.131*Math.sin(a)
     const c=groundAt(x,z,actor.position.y+.27,time,.04)
     const ydiff=c?actor.position.y-c.y:20
     m.visible=!!c&&ydiff<1.84
     if(!c||!m.visible)continue
     const log=c.deck.form==='log'
     const t=clamp(ydiff/1.6)
     const f=1+t*.5
     m.material.opacity=clamp((i?.64:.59)*(1-t*1.3))
     if(!i)m.scale.set(log?.71:1.05*f,.68*f,1)
     else m.scale.set(.32*f,.54*f,1)
     m.position.set(x,c.y+.025,z)
     const angle=log?-Math.asin(clamp((x-c.deck.x)/LOG_R,-1,1)):0
     m.rotation.set(-Math.PI/2+c.slope*direction(c.deck.row),0,angle,'ZXY')
     if(!log&&c.slope===0)m.rotateZ(a)
   }
 }
}
