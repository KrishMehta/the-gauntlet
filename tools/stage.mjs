/** Stage only the release bundle in a separate checkout. Never pushes or deploys. */
import {lstatSync,readFileSync,mkdirSync,existsSync,renameSync,readdirSync,copyFileSync} from 'node:fs'
import {dirname,join,relative,resolve} from 'node:path'
import {execFileSync} from 'node:child_process'
import {strict as assert} from 'node:assert'
import {createHash} from 'node:crypto'
const site=resolve('.work/site'),release=resolve('.work/release')
const hash=file=>createHash('sha256').update(readFileSync(file)).digest('hex')
const scan=dir=>readdirSync(dir,{recursive:true,withFileTypes:true}).filter(entry=>entry.isFile()).map(entry=>relative(dir,join(entry.parentPath,entry.name))).sort()
const read=p=>readFileSync(p,'utf8')
const git=(...args)=>execFileSync('git',args,{cwd:site,encoding:'utf8'}).trim()
assert.match(git('remote','get-url','origin'),/github\.com[:/]KrishMehta\/krishvmehta\.com(?:\.git)?$/)
const current=git('rev-parse','--show-toplevel')
assert.equal(current,site)
const game='assets/fourth-wing',page='fourth-wing.html'
const html=read(join(release,'index.html'))
assert.match(html,/name="robots" content="noindex, nofollow, noarchive"/)
assert.match(html,/src="\/assets\/fourth-wing\/build\//)
const orig=JSON.parse(git('show','HEAD:vercel.json'))
const {headers,...config}=JSON.parse(read(join(site,'vercel.json')))
delete orig.headers
assert.deepEqual(orig,config)
assert.deepEqual(headers.slice(0,4).map(h=>h.source),['/fourth-wing','/fourth-wing/','/fourth-wing.html','/assets/fourth-wing/:path*'])
for(const h of headers.slice(0,4))assert.deepEqual(h.headers,[{key:'X-Robots-Tag',value:'noindex, nofollow, noarchive'}])
assert.deepEqual(headers.slice(4),['packs','build'].map(dir=>({
  source:'/assets/fourth-wing/'+dir+'/:path*',
  headers:[{key:'Cache-Control',value:'public, max-age=31536000, immutable'}]
})))
const bundle=scan(release)
for(const src of bundle){
  if(src.startsWith('packs/'))assert.ok(src.endsWith('-'+hash(join(release,src)).slice(0,16)+'.bin'),src)
  if(src.startsWith('build/'))assert.match(src,/-[a-zA-Z0-9_-]{8}\.(?:css|mjs|woff2|webp)$/)
  assert.ok(!/(secret|debug|^\.|\/\.|test|\.map$)/i.test(src),src)
  assert.match(src,/^(?:index\.html|mark\.svg|credits\.txt|(?:packs|rider|materials|world|drake|build|sounds)\/[a-zA-Z0-9_-]+\.(?:mjs|css|mp3|woff2|webp|bin|glb))$/)
}
const map=src=>src==='index.html'?page:join(game,src)
if(existsSync(join(site,page))||existsSync(join(site,game))){
 assert.match(read(join(site,page)),/<title>THE GAUNTLET<\/title>/)
 assert.ok(lstatSync(join(site,game)).isDirectory())
 const backup=resolve('.work/previous-bundles/'+Date.now())
 mkdirSync(backup,{recursive:true})
 renameSync(join(site,page),join(backup,page))
 renameSync(join(site,game),join(backup,'files'))
}
for(const src of bundle){
  const destination=join(site,map(src))
  mkdirSync(dirname(destination),{recursive:true})
  copyFileSync(join(release,src),destination)
}
execFileSync(process.execPath,['scripts/build.mjs'],{cwd:site,stdio:'inherit'})
const baseline=JSON.parse(read('.work/baseline/routes.json'))
const origPaths=scan(join(site,'dist')).filter(path=>!path.startsWith(game+'/')&&path!==page)
for(const path of origPaths){
  const route='/'+path.replace(/^index\.html$/,'').replace(/\.html$/,'')
  assert.equal(hash(join(site,'dist',path)),baseline[route]?.hash,route)
}
assert.equal(origPaths.length,39)
for(const path of bundle)assert.equal(hash(join(site,'dist',map(path))),hash(join(release,path)),path)
assert.ok(!read(join(site,'dist/sitemap.xml')).includes('fourth-wing'))
assert.ok(!read(join(site,'dist/index.html')).includes('fourth-wing'))
const files=git('status','--porcelain','--untracked-files=all').split('\n').map(line=>line.trim().split(/\s+/).slice(1).join(' '))
assert.ok(files.every(f=>[page,'scripts/build.mjs','vercel.json'].includes(f)||f.startsWith(game+'/')),files)
console.log('Staged',bundle.length,'isolated files. Byte-identical originals:',origPaths.length)
