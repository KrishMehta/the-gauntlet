// Lower-detail clothing and heads for waiting cadets. All retained attributes
// and expression deltas use the same index remap to keep deformations stable.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { MeshoptSimplifier } from 'meshoptimizer'
await MeshoptSimplifier.ready
const cache = fileURLToPath(new URL('.work/', import.meta.url))
const out = process.env.RIDER_STAGING ? cache + 'rebuild/' : fileURLToPath(new URL('../../public/rider/', import.meta.url))
const compress = fileURLToPath(new URL('./compress.mjs',import.meta.url))
const targets = {
  Uniform: 10400, StowedGrip: 210, HeldBlade: 210, Hair: 3500,
  Face: 2200, Eyes: 340, Brow: 110, Lashes: 124,
}
const names = process.argv.slice(2)
const resized = new Set()
if (!names.length) names.push('uniform-f','uniform-m', ...Array.from({length:11},(_,i)=>'head-'+i))
for (const name of names) {
  const path=cache+name
  const doc=JSON.parse(readFileSync(path+'.json','utf8'))
  const raw=readFileSync(path+'.bin')
  const updates=new Map()
  let count=0
  const bytes = i => {
    const view=doc.bufferViews[i]
    return new Uint8Array(raw.buffer,raw.byteOffset+view.byteOffset,view.byteLength)
  }
  const asType = (type,i) => {
    const array=bytes(i)
    return new type(array.buffer,array.byteOffset,array.byteLength/type.BYTES_PER_ELEMENT)
  }
  for(const mesh of doc.meshes){
    const prim=mesh.primitives[0]
    const ids=prim.attributes
    const indices=Uint32Array.from(asType(Uint16Array,prim.indices))
    const positions=asType(Float32Array,ids.POSITION)
    const target=mesh.name.startsWith('Kit')?2200:targets[mesh.name]
    if(!target)throw Error('Missing detail budget for '+mesh.name)
    const normals=asType(Int8Array,ids.NORMAL)
    const uv=asType(Uint16Array,ids.TEXCOORD_0)
    // Hold the roots of the cropped scalp (last hair atlas island) in place.
    // This prevents thin fringes being collapsed into the face on distant riders.
    const hairline=mesh.name==='Hair'?new Uint8Array(positions.length/3):null
    const attrs=new Float32Array(positions.length/3*5)
    for(let i=0;i<positions.length/3;i++){
      attrs[i*5]=normals[i*4]/127
      attrs[i*5+1]=normals[i*4+1]/127
      attrs[i*5+2]=normals[i*4+2]/127
      attrs[i*5+3]=uv[i*2]/65535
      attrs[i*5+4]=uv[i*2+1]/65535
      if(hairline && attrs[i*5+3]>.75 && attrs[i*5+4]<.06) hairline[i]=1
    }
    const normalWeight=mesh.name==='Face'?.003:.001
    const weights=[normalWeight,normalWeight,normalWeight,.004,.004]
    const [simple]=MeshoptSimplifier.simplifyWithAttributes(
      indices,positions,3,attrs,5,weights,hairline,target*3,.047,['Permissive','Prune','RegularizeLight'])
    const [remap,size]=MeshoptSimplifier.compactMesh(simple)
    const lowIndices=Uint16Array.from(simple)
    updates.set(prim.indices,Buffer.from(lowIndices.buffer))
    doc.accessors[prim.indices].count=lowIndices.length
    count+=lowIndices.length/3
    for(const attr of [...Object.values(ids), ...(prim.targets||[]).map(t=>t.POSITION)]){
      const source=bytes(attr),stride=doc.bufferViews[attr].byteStride
      const targetData=Buffer.alloc(stride*size)
      for(let k=0;k<remap.length;k++){
        if(remap[k]===0xffffffff)continue
        targetData.set(source.subarray(k*stride,(k+1)*stride),remap[k]*stride)
      }
      const accessor=doc.accessors[attr]
      accessor.count=size
      if(accessor.min){
        const p=new Float32Array(targetData.buffer,targetData.byteOffset,size*3)
        accessor.min=[Infinity,Infinity,Infinity]
        accessor.max=[-Infinity,-Infinity,-Infinity]
        for(let i=0;i<p.length;i++){
          const j=i%3
          accessor.min[j]=Math.min(accessor.min[j],p[i])
          accessor.max[j]=Math.max(accessor.max[j],p[i])
        }
      }
      updates.set(attr,targetData)
    }
  }
  const chunks=[]
  let cursor=0
  for(const [i,view] of doc.bufferViews.entries()){
    const data=updates.get(i)||bytes(i)
    view.byteOffset=cursor
    view.byteLength=data.byteLength
    const pad=(4-data.byteLength%4)%4
    chunks.push(data,Buffer.alloc(pad))
    cursor+=data.byteLength+pad
  }
  for(const image of doc.images){
    if(!/^(?:hide|groom|face-|skin-n)/.test(image.uri))continue
    const skin=image.uri==='skin-n.webp'
    const size=skin?96:image.uri.startsWith('face-')?224:image.uri.startsWith('hide')?640:256
    const filename=image.uri.replace('.webp','-low.webp')
    if(!resized.has(filename)){
      execFileSync('cwebp',['-quiet','-q',skin?'67':'82','-resize',String(size),'0',out+image.uri,'-o',out+filename])
      resized.add(filename)
    }
    image.uri=filename
  }
  doc.buffers[0].byteLength=cursor
  writeFileSync(path+'-low.json',JSON.stringify(doc))
  writeFileSync(path+'-low.bin',Buffer.concat(chunks))
  execFileSync(process.execPath,[compress,path+'-low',out+name+'-low.glb'])
  console.log(name,count,'triangles')
}
