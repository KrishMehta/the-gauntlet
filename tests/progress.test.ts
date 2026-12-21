import assert from 'node:assert/strict'
import {beforeEach,test} from 'node:test'
import {Journal,Echo,STORE_KEY,clock} from '../src/progress'
import {plan} from '../tools/route'

const memory=new Map<string,string>()
const local={
  getItem:(k:string)=>memory.get(k)??null,
  setItem:(k:string,v:string)=>memory.set(k,v),
}
beforeEach(()=>{
  memory.clear()
  Object.defineProperty(globalThis,'matchMedia',{configurable:true,value:()=>({matches:false})})
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:local})
})

test('clocks preserve exact centiseconds across thousands of fixed simulation steps',()=>{
 assert.equal(clock(11.649999999999979),'00:11.65')
 assert.equal(clock(49.887),'00:49.88')
 assert.equal(clock(59.99999999999979),'01:00.00')
 assert.equal(clock(74.536,false),'01:14')
 assert.equal(clock(3910),'1∶05∶10')
})

test('only a faster full trial updates the saved ghost and each mode keeps its own record',()=>{
 const journal=new Journal()
 const race=(intro:number,rope=false)=>{
   const track=new Echo()
   const {r}=plan({mode:'trial',intro,rope,watch(r){
     track.record(r,{state:r.state==='swing'?'swing':'move'})
   }})
   return {r,track}
 }
 const slow=race(85,true)
 assert.ok(journal.finish(slow.r,slow.track,true))
 const first=memory.get(STORE_KEY+'.echo')
 assert.ok(first)
 const best=race(0)
 journal.data.settings.preset=4
 assert.ok(journal.finish(best.r,best.track,true))
 const second=memory.get(STORE_KEY+'.echo')
 assert.notEqual(second,first)
 assert.equal(journal.finish(slow.r,slow.track,true),false)
 assert.equal(memory.get(STORE_KEY+'.echo'),second)
 assert.ok(journal.finish(plan().r,new Echo(),true))
 assert.equal(journal.finish(plan({mode:'practice',checkpoint:8}).r,new Echo(),false),false)
 const restored=new Journal()
 assert.deepEqual(restored.data,journal.data)
 assert.equal(restored.data.stats.practice.best,undefined)
 assert.equal(restored.data.stats.trial.best?.time,best.r.total)
 assert.equal(restored.data.stats.trial.finishes,3)
 const ghost=new Echo()
 assert.ok(ghost.load(restored.data.stats.trial.best))
 assert.equal(ghost.preset,4)
 for(const i of [1,47,523,284,519]){
   const [ms,x,y,z]=best.track.samples[i]
   const frame=ghost.sample(ms*.001)
   assert.ok(frame)
   assert.ok(Math.hypot(frame.pos.x-x*.001,frame.pos.y-y*.001,frame.pos.z-z*.001)<.001)
 }
 assert.equal(ghost.sample(99),undefined)
})
test('ghost interpolation uses the shortest turn and hides gaps from penalties',()=>{
 const track=new Echo()
 track.samples=[[0,0,0,0,3130,0,0,0,0,0],[68,100,130,0,-3130,0,0,0,0,0],[30136,110,220,0,-3100,0,0,0,0,0]]
 assert.ok(Math.abs(track.sample(.034)!.yaw-Math.PI)<.01)
 assert.equal(track.sample(16),undefined)
 assert.equal(track.sample(30.136)!.pos.y,.22)
})
test('corrupt data, denied storage and full disks never prevent play',()=>{
 memory.set(STORE_KEY,'broken')
 const fresh=new Journal()
 assert.equal(fresh.data.unlocked,0)
 assert.equal(fresh.persistent,false)
 fresh.save()
 assert.equal(fresh.persistent,true)
 memory.set(STORE_KEY,JSON.stringify({settings:{quality:23,music:-.7,preset:9,hints:'x'},unlocked:88,stats:{trial:{attempts:-2,best:{time:3,splits:[6,6,3,5,4]}}}}))
 const sanitized=new Journal()
 assert.equal(sanitized.data.settings.quality,3)
 assert.equal(sanitized.data.settings.music,0)
 assert.equal(sanitized.data.settings.preset,5)
 assert.equal(sanitized.data.settings.hints,true)
 assert.equal(sanitized.data.unlocked,8)
 assert.equal(sanitized.data.stats.trial.best,undefined)
 assert.equal(sanitized.data.stats.trial.attempts,0)
 Object.defineProperty(globalThis,'localStorage',{configurable:true,get:()=>{throw Error('storage unavailable')}})
 const locked=new Journal()
 const {r}=plan({mode:'trial'})
 assert.ok(locked.finish(r,new Echo(),true))
 assert.equal(locked.data.stats.trial.best?.time,r.total)
 assert.equal(locked.persistent,false)
 assert.equal(new Echo().load(locked.data.stats.trial.best),false)
})
