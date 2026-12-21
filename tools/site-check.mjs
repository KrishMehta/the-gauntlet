/** Compare public routes and asset bodies against the site's checked-out distribution. */
import {createHash} from 'node:crypto'
import {readdirSync,readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import path from 'node:path'
const [stage,root]=process.argv.slice(2)
if(!['baseline','post','check'].includes(stage)||!root)throw Error('Pass baseline, post or check and a reference site dist directory')
const folder='.work/'+stage
mkdirSync(folder,{recursive:true})
const origin='https://krishvmehta.com'
const hash=d=>createHash('sha256').update(d).digest('hex')
const files=readdirSync(root,{recursive:true,withFileTypes:true}).filter(f=>f.isFile()).map(f=>path.relative(root,path.join(f.parentPath,f.name))).filter(n=>!n.includes('fourth-wing')&&!n.includes('.DS_Store')).sort()
let checks={}
const uris=new Map(files.map(f=>['/'+f.replace(/^(index)\.html$/,'').replace(/\.html$/,''),f]))
for(const u of ['/credits.html','/sibbork.html','/index.html','/sibbork?layer=forest','/missing-gauntlet-baseline-404','/fourth-wing']) uris.set(u,null)
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
const ctx=await browser.newContext({viewport:{width:1440,height:950},colorScheme:'light',reducedMotion:'reduce'})
const page=await ctx.newPage()
console.log(await page.evaluate(()=>{const g=document.createElement('canvas').getContext('webgl2');return g?.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)}))
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
for(const [url,key] of [['/','homepage'],['/sibbork','sibbork'],['/credits','credits']]){
  const requests=[]
  const count=r=>requests.push(new URL(r.url()).pathname)
  page.on('request',count)
  const res=await page.goto(origin+url,{waitUntil:'networkidle'})
  assert.equal(res.status(),200)
  await page.evaluate(()=>document.fonts.ready)
  assert.ok(!await page.locator('[href*="fourth-wing"],[src*="fourth-wing"]').count())
  assert.ok(!requests.some(x=>x.includes('fourth-wing')))
  await page.screenshot({path:folder+'/'+key+'.png'})
  page.off('request',count)
}
const queue=Array.from(uris)
async function check(){
 while(queue.length){
 const [u,file]=queue.shift()
 const res=await ctx.request.get(origin+u,{maxRedirects:0,failOnStatusCode:false})
 const h=res.headers(),d=await res.body()
 checks[u]={code:res.status(),redirect:h.location||'',index:h['x-robots-tag']||'',mime:h['content-type'],hash:res.status()===200?hash(d):null}
 if(file){
   const local=hash(readFileSync(path.join(root,file)))
   if(local!==hash(d)) errors.push(u+' body differs from reference build')
 }
 if(u==='/fourth-wing'&&stage==='post'){
   assert.equal(res.status(),200)
   for(const k of ['noindex','nofollow','noarchive'])assert.ok(h['x-robots-tag'].includes(k)&&d.toString().includes(k))
 }
 }
}
await Promise.all(Array.from({length:4},check))
const sorted=Object.fromEntries(Object.entries(checks).sort(([a],[b])=>a.localeCompare(b)))
writeFileSync(folder+'/routes.json',JSON.stringify(sorted,null,2))
if(stage!=='baseline'){
 const before=JSON.parse(readFileSync('.work/baseline/routes.json','utf8'))
 for(const u of Object.keys(before))if(u!=='/fourth-wing'&&JSON.stringify(before[u])!==JSON.stringify(checks[u]))errors.push(u+' changed since baseline')
}
console.log('Checked',Object.keys(checks).length,'routes including',files.length,'static files',checks['/fourth-wing'],errors)
assert.deepEqual(errors,[])
}finally{await browser.close()}
