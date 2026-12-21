/**
 * Optional local loopback fixture for iOS Simulator. XCUITest taps the mode in
 * mobile Safari. A separate test script reads the on-screen clock and sends
 * key events. The app bundle, game tick, browser RAF and positions are untouched.
 */
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {plan} from '../../../tools/route.ts'
import {codes} from '../../../tools/run-course.mjs'
import {host} from '../../../tools/browser.mjs'

const root=resolve(process.env.SITE||'.work/site/dist')
const html=readFileSync(root+'/fourth-wing.html','utf8')
const intro=330
const {inputs,done}=plan({mode:'presentation',intro,simple:true,barTime:.46,orbTime:.538})
if(!done)throw Error('Input plan did not finish')
function measure(inputs,codes,intro){
  const frames=[],errors=[],obstacles=[]
  const id=k=>document.getElementById(k)
  let held=[],at=0,first=0,previous=''
  const key=(type,k)=>document.dispatchEvent(new KeyboardEvent(type,{code:codes[k],key:k,bubbles:true,cancelable:true}))
  addEventListener('error',e=>errors.push(String(e.message)))
  addEventListener('unhandledrejection',e=>errors.push(String(e.reason)))
  const report=(screen,clock)=>{
    const canvas=id('vista')
    const gl=canvas.getContext('webgl2')
    const ext=gl.getExtension('WEBGL_debug_renderer_info')
    fetch('/result',{method:'POST',body:JSON.stringify({screen,clock,frames,obstacles,actions:at,errors,
        gpu:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unknown',
        userAgent:navigator.userAgent,viewport:[innerWidth,innerHeight],buffer:[canvas.width,canvas.height]})})
  }
  function frame(t){
    const screen=document.body.dataset.screen
    const clock=id('timer').textContent||'00:00'
    if(screen==='play'||screen==='cinema'){
      if(!first)first=t
      const [m,s]=clock.split(':').map(Number)
      const tick=(m*60+s)*120
      if(tick>0)frames.push([t,screen,clock,id('vista').width])
      const obstacle=id('obstacle').textContent
      if(previous!==obstacle){
        obstacles.push([obstacle,clock])
        previous=obstacle
      }
      if(screen==='play' && t-first>=intro*1000/120){
        while(at<inputs.length && inputs[at].tick-intro<=tick+.72){
          const next=inputs[at++].keys
          for(const k of held)if(!next.includes(k))key('keyup',k)
          for(const k of next)if(!held.includes(k))key('keydown',k)
          held=next
        }
      }
    }
    if(first && (['failed','results','paused'].includes(screen)||t-first>71500))return report(screen,clock)
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}
const {url,server}=await host(root)
const serve=server.listeners('request')[0]
server.removeListener('request',serve)
const parent='.work/iphone'
mkdirSync(parent,{recursive:true})
const addr=new URL('/benchmark',url).href
writeFileSync(parent+'/probe-url',addr)
console.log('Local iOS test URL',addr)
const timeout=setTimeout(()=>server.close(),600000)
server.on('request',(req,res)=>{
  if(req.url==='/benchmark' && req.method==='GET'){
    const data='('+measure.toString()+')('+JSON.stringify(inputs)+','+JSON.stringify(codes)+','+intro+')'
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'})
    return res.end(html.replace('</body>','<script>'+data+'</script></body>'))
  }
  if(req.url==='/result' && req.method==='POST'){
    let payload=''
    req.on('data',v=>{if(payload.length<524288)payload+=v})
    req.on('end',()=>{
      res.end('ok')
      const data=JSON.parse(payload)
      writeFileSync(parent+'/benchmark.json',JSON.stringify(data))
      const {frames,...items}=data
      console.log(JSON.stringify(items))
      for(const phase of ['play','cinema']){
        const list=frames.filter(f=>f[1]===phase)
        if(list.length<3)continue
        const span=list.at(-1)[0]-list[0][0]
        const dt=list.slice(1).map((f,i)=>f[0]-list[i][0]).sort((a,b)=>a-b)
        console.log(phase,list.length,(1000*(list.length-1)/span).toFixed(2),'fps, median/p95/p99 intervals',
           [.5,.95,.99].map(f=>dt[Math.floor(f*dt.length)].toFixed(1)).join('/'),'ms')
      }
      clearTimeout(timeout)
      server.close()
    })
    return
  }
  return serve(req,res)
})
