/** Compare a clean website build or the public Vercel response with the
 * exact release. Refuse redirects, missing bytes or a misplaced script.
 */
import {readFileSync, readdirSync, writeFileSync, mkdirSync} from 'node:fs'
import {join,relative,resolve} from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {request} from 'playwright'

const live=process.argv[2]==='--live'
const site=resolve(!live&&process.argv[2]||'.work/site/dist')
const release=resolve('.work/release')
const root='assets/fourth-wing/'
const origin='https://krishvmehta.com'
const digest=data=>createHash('sha256').update(data).digest('hex')
const scan=dir=>readdirSync(dir,{recursive:true,withFileTypes:true}).filter(p=>p.isFile()).map(p=>relative(dir,join(p.parentPath,p.name))).sort()
const list=scan(release)
const page='fourth-wing.html'
const filename=file=>file==='index.html'?page:root+file
const html=readFileSync(join(release,'index.html'),'utf8')
for(const name of ['robots','googlebot'])assert.ok(html.includes('<meta name="'+name+'" content="noindex, nofollow, noarchive">'))
const src=[...html.matchAll(/(?:src|href)="(.*?)"/g)].map(m=>m[1])
assert.equal(src.length,3)
for(const path of src){
  assert.ok(path.startsWith('/'+root))
  assert.ok(list.includes(path.slice(root.length+1)))
}
for(const file of list){
  if(file.endsWith('.mjs')||file.endsWith('.html')){
    assert.doesNotMatch(readFileSync(join(release,file),'utf8'),/sourceMappingURL=|@vite\/client|\/tools\/inspect|localhost:|\/Users\/|navigator\.serviceWorker\.register|\.stepFrames\b|window\.telemetry/)
  }
}
const results={},issues=[]
const baseline=JSON.parse(readFileSync('.work/baseline/routes.json','utf8'))
if(!live){
  const original=scan(site).filter(p=>p!==page&&!p.startsWith(root))
  assert.equal(original.length,39)
  for(const file of original){
    const route='/'+file.replace(/^index\.html$/,'').replace(/\.html$/,'')
    const content=readFileSync(join(site,file))
    assert.equal(digest(content),baseline[route]?.hash,file)
    if(/\.(?:html|css|js|json|xml|txt)$/.test(file))assert.ok(!content.toString().includes('fourth-wing'),file+' references the game')
  }
  assert.deepEqual(scan(join(site,root)),list.filter(f=>f!=='index.html'))
  console.log(original.length,'existing files match the production baseline with zero game references')
}
const http=live?await request.newContext({baseURL:origin,timeout:25000}):null
const queue=[...list]
const directives=['noindex','nofollow','noarchive']
async function check(){
 while(queue.length){
   const file=queue.shift()
   const path=filename(file)
   const route=path===page?'/fourth-wing':'/'+path
   const expected=readFileSync(join(release,file))
   try{
     let body
     if(http){
       const res=await http.get(route,{maxRedirects:0})
       assert.equal(res.status(),200,route+' '+res.status())
       const h=res.headers()
       const robots=(h['x-robots-tag']||'').toLowerCase().split(/\s*,\s*/)
       for(const key of directives)assert.ok(robots.includes(key),route+' missing '+key)
       if(file.startsWith('build/')||file.startsWith('packs/')){
         assert.match(h['cache-control']||'',/\bimmutable\b/i,route)
         assert.match(h['cache-control']||'',/\bmax-age=31536000\b/i,route)
       }else assert.doesNotMatch(h['cache-control']||'',/\bimmutable\b/i,route)
       if(path.endsWith('.mjs'))assert.match(h['content-type'],/javascript/)
       if(path===page)assert.match(h['content-type'],/^text\/html/)
       if(path.endsWith('.css'))assert.match(h['content-type'],/^text\/css/)
       body=await res.body()
       results[route]={code:res.status(),robots:h['x-robots-tag'],mime:h['content-type'],cache:h['cache-control'],bytes:body.length,hash:digest(body)}
       await res.dispose()
     }else body=readFileSync(join(site,path))
     assert.equal(digest(body),digest(expected),route+' differs from release')
   }catch(error){issues.push([route,error.message])}
 }
}
await Promise.all(Array.from({length:4},check))
if(http){
  if(issues.length)console.log('File issues',issues.slice(0,5))
  for(const suffix of ['?direct=1','/','/?direct=1','.html','.html/']){
    const res=await http.get('/fourth-wing'+suffix,{maxRedirects:0})
    if(suffix[0]==='?'){
      assert.equal(res.status(),200)
      assert.equal(digest(await res.body()),digest(Buffer.from(html)))
      for(const k of directives)assert.ok(res.headers()['x-robots-tag']?.includes(k),suffix+' missing '+k)
    }else if(res.status()===200){
      assert.equal(digest(await res.body()),digest(Buffer.from(html)))
      for(const k of directives)assert.ok(res.headers()['x-robots-tag']?.includes(k),suffix+' missing '+k)
    }else {
      assert.ok([301,302,307,308].includes(res.status()))
      assert.equal(new URL(res.headers().location,origin).href,origin+'/fourth-wing')
    }
    console.log('Variant',suffix,res.status(),res.headers().location||'game')
  }
  mkdirSync('.work/post',{recursive:true})
  writeFileSync('.work/post/game.json',JSON.stringify(results,null,2))
  await http.dispose()
}
if(issues.length)console.log('First errors',issues.slice(0,5))
assert.equal(issues.length,0)
console.log('Verified',list.length,'isolated files at',live?origin+'/fourth-wing':site,
   list.reduce((n,p)=>n+readFileSync(join(release,p)).length,0),'bytes')
if(live)console.log(results['/fourth-wing'])
