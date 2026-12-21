import assert from 'node:assert/strict'
import {test} from 'node:test'
import {Hud} from '../src/hud'
import {Run,neutral} from '../src/sim/game'
import {getDeck, WHEEL, TAU} from '../src/sim/course'

const hud=new Hud()
const hint=(r:Run)=>hud.prompt(r,'keys').replace(/<[^>]+>|&nbsp;/g,' ').replace(/\s+/g,' ').trim()
// A long final leap can land directly on the first stair.
const reached=(r:Run,goal:string)=>r.floor?.deck.id===goal || (goal==='anvil'||goal==='ironLanding')&&r.floor?.deck.form==='stairs'
const next=(r:Run,forward=1,jump=false,sprint=false,grab=false)=>r.tick({...neutral(),forward,yaw:r.facing,jump,sprint,grab})

// Model a person's response to the prompts, not an ideal input tape. The
// camera and HUD run more slowly than the contact solver on real devices.
test('read the wheel instructions at 30 fps and respond 217 ms later',()=>{
 for(let phase=0;phase<120*TAU/WHEEL.rate;phase+=7){
   const r=new Run('practice',2)
   for(let n=0;n<phase;n++)next(r,0)
   let previous='',forward=0
   const actions:{due:number;move:number;jump?:boolean}[]=[]
   for(let t=0;t<1660&&r.floor?.deck.id!=='wheelExit'&&r.state!=='dead';t++){
     if(t%4===0){
       const cue=hint(r)
       if(cue!==previous){
         previous=cue
         if(/Walk up|Through|Step up/.test(cue))actions.push({due:t+26,move:1})
         if(/^(Stop here|Wait)/.test(cue))actions.push({due:t+26,move:0})
         if(cue.includes('Jump forward'))actions.push({due:t+26,move:1,jump:true})
       }
     }
     const action=actions[0]?.due===t?actions.shift():null
     if(action)forward=action.move
     next(r,forward,action?.jump)
   }
   assert.equal(r.floor?.deck.id,'wheelExit','phase '+phase+' '+previous)
 }
})

test('normal and sprinting approaches both permit reacting to the release cues',()=>{
 for(const cp of [3,4])for(const sprint of [false,true])for(const delay of [18,27,32,38,44,52,64]){
   const r=new Run('practice',cp),spheres=cp===3
   const launch=getDeck(spheres?'launch':'barStart'),goal=spheres?'anvil':'ironBase'
   let leapt=false,release=-1,grips=0
   for(let t=0;t<2300&&!reached(r,goal)&&r.state!=='dead';t++){
     let jump=false
     if(!leapt&&r.s>=launch.b-.58)jump=leapt=true
     if(r.state==='swing'&&release<0&&hint(r).includes('Release')){release=t+delay;grips++}
     if(t===release){jump=true;release=-1}
     next(r,1,jump,sprint,true)
   }
   assert.ok(reached(r,goal),JSON.stringify({cp,sprint,delay,grips}))
   assert.equal(grips,spheres?6:4)
   assert.equal(r.penalties,0)
 }
})

test('both pillar chains allow a jump rhythm or stopping on each landing',()=>{
 for(const cp of [1,5])for(const spacing of [90,93,0])for(let phase=0;phase<720;phase+=30){
   const r=new Run('practice',cp),base=cp===1?'quarry':'ironBase',goal=cp===1?'wheelEntry':'ironLanding'
   for(let t=0;t<phase;t++)next(r,0)
   let last='',jumpAt=-1
   for(let t=0;t<1400&&!reached(r,goal)&&r.state!=='dead';t++){
     const id=r.floor?.deck.id
     if(id===base&&r.s>=getDeck(base).b-.85&&jumpAt<0)jumpAt=t
     if(id&&id!==last){
       if(!spacing&&id!==base)jumpAt=t+26
       last=id
     }
     const jump=jumpAt===t
     const rest=!spacing&&id&&id!==base&&t<jumpAt
     if(jump)jumpAt=spacing?t+spacing:-1
     next(r,rest?0:1,jump)
   }
   assert.ok(reached(r,goal),JSON.stringify({phase,spacing,cp}))
 }
})

test('a sprint into the bars gives an airborne warning before the iron pillars',()=>{
 for(const [device,delay] of [['touch',18],['keys',26],['pad',30]] as const){
   for(let phase=0;phase<720;phase+=30){
     const r=new Run('practice',4)
     for(let n=0;n<phase;n++)next(r,0)
     let leapt=false,release=-1,slow=-1,land=-1,jumpAt=-1,prev=''
     for(let t=0;t<1600&&!reached(r,'ironLanding')&&r.state!=='dead';t++){
       const sprint=slow<0||t<slow+26
       const prompt=hud.prompt(r,device,true,sprint)
       if(r.state==='swing'&&release<0&&prompt.includes('Release'))release=t+delay
       if(slow<0&&prompt.includes('to slow')){
         slow=t
         assert.equal(r.state,'air')
         assert.match(prompt,/Jump as you land/)
       }
       const id=r.floor?.deck.id
       if(id==='ironBase'&&land<0){land=t;jumpAt=t+4}
       if(r.floor?.deck.form==='iron'&&id!==prev){prev=id;jumpAt=t+7}
       let jump=false
       if(!leapt&&r.s>=4.22-.67)jump=leapt=true
       if(t===release){jump=true;release=-1}
       next(r,1,jump||t===jumpAt,sprint,land<0)
     }
     assert.ok(slow>0&&land-slow>=60,'give half a second to release sprint')
     assert.ok(reached(r,'ironLanding'),JSON.stringify({device,delay,phase}))
     assert.equal(r.penalties,0)
   }
 }
})
test('a lit Hand control stays on at the chimney, and the off state gets a tap cue',()=>{
 const r=new Run('practice',7)
 assert.match(hud.prompt(r,'touch',true),/Keep on to brace/)
 assert.match(hud.prompt(r,'touch',false),/Tap to brace/)
})
