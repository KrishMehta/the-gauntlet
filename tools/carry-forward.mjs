/** A browser with the previous game open may still need a rider, a map or
 * the other costume. Keep the specified generation of immutable
 * dependencies, without retaining its HTML or referencing it from the new page.
 * Pass a clean dist directory from the verified prior production commit.
 */
import assert from 'node:assert/strict'
import {copyFileSync,existsSync,readFileSync,readdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {createHash} from 'node:crypto'

assert.ok(process.argv[2], 'Pass the previous production dist directory')
const site=resolve(process.argv[2])
const old=join(site,'assets/fourth-wing')
const build=resolve('.work/release')
const page=readFileSync(join(site,'fourth-wing.html'),'utf8')
assert.match(page,/<title>THE GAUNTLET<\/title>/)
assert.match(page,/name="robots" content="noindex, nofollow, noarchive"/)
assert.match(readFileSync(join(build,'index.html'),'utf8'),/\/assets\/fourth-wing\/build\//)
const remaining=new Map()
for(const dir of ['packs','build']){
  for(const entry of readdirSync(join(old,dir),{withFileTypes:true})){
    assert.ok(entry.isFile(),entry.name)
    assert.match(entry.name,dir==='build'?/^[\w-]+-[\w-]{8}\.(?:css|mjs|woff2|webp)$/:/^[\w-]+-[0-9a-f]{16}\.bin$/)
    remaining.set(entry.name,join(dir,entry.name))
  }
}
// Only retain files reachable from the prior entry point. The website may
// already contain older versions under these two immutable URL prefixes.
const queue=[page]
const missing=[]
for(const code of queue){
  for(const [name,file] of remaining){
    if(!code.includes(name))continue
    remaining.delete(name)
    const data=readFileSync(join(old,file))
    if(name.endsWith('.bin'))assert.ok(name.endsWith('-'+createHash('sha256').update(data).digest('hex').slice(0,16)+'.bin'))
    if(/\.(?:css|mjs)$/.test(name))queue.push(data.toString('utf8'))
    if(existsSync(join(build,file))){
      assert.ok(readFileSync(join(build,file)).equals(data),'Immutable URL collision at '+file)
    }else missing.push(file)
  }
}
assert.ok(queue.length>=3,'Expected an entry point and a stylesheet')
for(const file of missing)copyFileSync(join(old,file),join(build,file))
console.log('Retained',missing.length,'previously published dependencies for open tabs')
