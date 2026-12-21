/**
 * A real-time speed run on the untouched browser clock.
 * Read only the same stopwatch the player sees, use trusted keyboard events,
 * and report native frame intervals. No application globals or state writes.
 */
import {strict as assert} from 'node:assert'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {plan} from '../../tools/route.ts'
import {codes} from '../../tools/run-course.mjs'
import {setup} from '../../tools/browser.mjs'
import {installSoundCapture} from '../../tools/sound/capture.mjs'
const mode=process.env.MODE||'presentation', channel=process.env.CHANNEL||'chrome'
const quality=process.env.QUALITY??'-1',width=+(process.env.WIDTH||1600),height=+(process.env.HEIGHT||900)
const label=process.env.NAME||'live-'+channel+'-'+quality
const output=resolve('.work/timing')
mkdirSync(output,{recursive:true})
const game=await setup({url:process.env.URL,channel,viewport:{width,height}})
const {go,page,browser,shot,errors,close}=game
const audio=process.env.AUDIO?await installSoundCapture(page):null
const stamps=[]
const stream=process.env.VIDEO?await page.context().newCDPSession(page):null
const frameDir=join(output,label+'-frames')
if(stream){
  mkdirSync(frameDir,{recursive:true})
  stream.on('Page.screencastFrame',ev=>{
    void stream.send('Page.screencastFrameAck',{sessionId:ev.sessionId}).catch(()=>{})
    const path=join(frameDir,String(stamps.length).padStart(5,'0')+'.jpg')
    stamps.push(ev.metadata.timestamp)
    writeFileSync(path,Buffer.from(ev.data,'base64'))
  })
}
const intro=Number(process.env.INTRO||330)
const {inputs,done}=plan({mode,intro,simple:true,barTime:.46,orbTime:.538,blade:!!process.env.BLADE})
assert.ok(done)
try{
  await go()
  await page.keyboard.press('Shift')
  if(quality!=='-1'){
    await page.locator('[data-act=settings]').click()
    await page.locator('[data-key=quality]').selectOption(quality)
    await page.locator('[data-act=back]').click()
  }
  await page.waitForTimeout(850)
  if(stream)await stream.send('Page.startScreencast',{format:'jpeg',quality:94,maxWidth:width,maxHeight:height,everyNthFrame:1})
  const start=audio?await audio.start(join(output,label+'.wav'),{overwrite:true}):null
  if(audio)await page.waitForTimeout(3310)
  const platform=await page.evaluate(()=>{
    const gl=document.querySelector('canvas').getContext('webgl2')
    const ext=gl.getExtension('WEBGL_debug_renderer_info')
    const platform={renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unavailable',ua:navigator.userAgent}
    const find=id=>document.getElementById(id)
    window.telemetry=[]
    const draw=t=>{
      const phase=document.body.dataset.screen
      const obstacle=find('obstacle')?.textContent
      const hint=find('hint')?.textContent
      const time=find('timer')?.textContent||''
      const el=document.querySelector('#vista')
      window.telemetry.push([t,phase,obstacle,time,hint,el.width,el.height])
      requestAnimationFrame(draw)
    }
    requestAnimationFrame(draw)
    return platform
  })
  console.log(browser.version(),platform.renderer)
  await page.locator('[data-act='+mode+']').click()
  await page.waitForTimeout(intro*1000/120)
  let keys=[]
  const change=async next=>{
    for(const k of keys)if(!next.includes(k))await page.keyboard.up(codes[k])
    for(const k of next)if(!keys.includes(k))await page.keyboard.down(codes[k])
    keys=next
  }
  let last
  const drift=[]
  for(const event of inputs){
    const obs=await page.evaluate(tick=>new Promise(resolve=>{
      const check=()=>{
        const phase=document.body.dataset.screen
        const [m,s]=document.getElementById('timer').textContent.split(':').map(Number)
        const now=(m*60+s)*120
        if(now+.74>=tick||phase!=='play')return resolve({phase,place:document.getElementById('obstacle').textContent,now})
        requestAnimationFrame(check)
      }
      check()
    }),event.tick-intro)
    if(obs.phase!=='play')break
    if(obs.now-event.tick+intro>60) break
    await change(event.keys)
    drift.push(obs.now-event.tick+intro)
    if(obs.place!==last)console.log('At',Math.round(obs.now),last=obs.place)
  }
  await page.waitForFunction(()=>document.body.dataset.screen!=='play',null,{timeout:6600}).catch(()=>{})
  await change([])
  const finish=await page.locator('body').getAttribute('data-screen')
  if(finish==='cinema')await page.waitForTimeout(11800)
  await shot(label)
  const data=await page.evaluate(()=>({frames:window.telemetry,screen:document.body.dataset.screen,rec:JSON.parse(localStorage.getItem('gauntlet.v1'))?.stats}))
  const capture=audio?await audio.stop():null
  if(stream){
    await stream.send('Page.stopScreencast')
    console.log('Recorded',stamps.length,'frames at',((stamps.length-1)/(stamps.at(-1)-stamps[0])).toFixed(2),'fps')
  }
  const report={stamps,mode,width,height,quality,label,channel,start,capture,drift,platform,...data}
  writeFileSync(join(output,label+'.json'),JSON.stringify(report))
  for(const phase of ['play','cinema']){
    const ts=data.frames.filter(f=>f[1]===phase&&f[3]!=='00:00.00')
    if(!ts.length)continue
    const dt=ts.slice(1).map((f,i)=>f[0]-ts[i][0]).sort((a,b)=>a-b)
    const fps=1000*dt.length/(ts.at(-1)[0]-ts[0][0])
    const percentile=p=>+(dt[Math.floor(dt.length*p)]||0).toFixed(2)
    console.log(phase,ts.length,'frames',fps.toFixed(2),'fps, median',percentile(.5),'p95',percentile(.95),'p99',percentile(.99),'worst',dt.at(-1)?.toFixed(1),'ms')
  }
  console.log('End',data.screen,data.rec?.[mode],data.frames.filter(f=>f[1]==='play').at(-1))
  assert.equal(finish,'cinema')
  assert.equal(data.screen,'results')
  assert.equal(data.rec[mode].finishes,1)
  assert.equal(data.rec[mode].falls,0)
  assert.equal(data.rec[mode].rescues,0)
  assert.deepEqual(errors,[])
}finally{ await close() }
