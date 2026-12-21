import {ArtSampler} from '../art'
import * as T from 'three'
import {V} from '../scene/kit'
import {TAU, clamp, mix} from '../sim/course'

export type Point3=[number,number,number]
export type Ring=[number,number,number,number,number?]
export type Weight=number|[number,number,number]|{ids:number[];amount:number[]}
export type Swatch=number|T.Color
export type Tint=(t:number,phi:number,k:number)=>Swatch
export type Bind=(t:number,v:T.Vector3)=>Weight
export type Art={hide:T.MeshStandardMaterial;horn:T.MeshStandardMaterial;sail:T.MeshStandardMaterial;fire:T.MeshBasicMaterial}
const X=V(1,0,0),Y=V(0,1,0),Z=V(0,0,1)
const color=new T.Color()
export function vec(p:Point3|Ring){return V(p[0],p[1],p[2])}
export function point(v:T.Vector3):Point3{return [v.x,v.y,v.z]}

/** Each anatomical section is lofted on a transported frame, with any blend
 * of two adjacent joints. Positions are authored in the animal's rest space. */
export class Shell{
 pos:number[]=[]
 color:number[]=[]
 bones:number[]=[]
 weights:number[]=[]
 uv:number[]=[]
 index:number[]=[]
 seams:[number,number][]=[]
 add(p:T.Vector3,c:Swatch,b:Weight,u:number,v:number){
   this.pos.push(p.x,p.y,p.z)
   color.set(c)
   this.color.push(color.r,color.g,color.b)
   this.uv.push(u,v)
   if(typeof b==='number'){this.bones.push(b,0,0,0);this.weights.push(1,0,0,0)}
   else if(!Array.isArray(b)){this.bones.push(...b.ids);this.weights.push(...b.amount)}
   else{this.bones.push(b[0],b[1],0,0);this.weights.push(1-b[2],b[2],0,0)}
   return this.pos.length/3-1
 }
 triangle(a:number,b:number,c:number){this.index.push(a,b,c)}
 quad(a:number,b:number,c:number,d:number){
    this.triangle(a,b,c);this.triangle(a,c,d)
 }
 sweep(path:Ring[],sideCount:number,tint:Swatch|Tint,binding:Weight|Bind,options:{sub?:number;scale?:number;axis?:T.Vector3;ridge?:number;shape?:number;twist?:number}={}){
   const n=sideCount,step=options.sub??1,m=(path.length-1)*step,tile=options.scale??.6
   const curve=new T.CatmullRomCurve3(path.map(vec),false,'centripetal')
   let major=0
   for(const row of path)major=Math.max(major,row[3],row[4]??0)
   const repeat=Math.max(1,Math.round(TAU*major*tile))
   let length=0,previous:T.Vector3|undefined
   const first=curve.getTangent(0)
   const seed=options.axis??(Math.abs(first.y)>.88?Z:Y)
   let lateral=V().crossVectors(seed,first).normalize()
   if(lateral.lengthSq()<.9)lateral.crossVectors(X,first).normalize()
   const cross=V(),p=V(),dir=V()
   const warp=(n:number)=>Math.sign(n)*Math.abs(n)**(options.shape??1)
   for(let i=0;i<=m;i++){
     const t=i/m,mid=curve.getPoint(t),k=Math.min(path.length-2,Math.floor(t*(path.length-1))),f=t*(path.length-1)-k
     if(previous)length+=previous.distanceTo(mid)
     previous=mid
     curve.getTangent(t,dir)
     cross.crossVectors(dir,lateral).normalize()
     lateral.crossVectors(cross,dir).normalize()
     const rx=mix(path[k][3],path[k+1][3],f),ry=mix(path[k][4]??path[k][3],path[k+1][4]??path[k+1][3],f)
     let a=0
     for(let j=0;j<=n;j++){
        const u=j/n,th=TAU*u+(options.twist??0)*t
        const extra=1+(options.ridge??0)*Math.sin(th*6.0+length*2.2)
        p.copy(mid).addScaledVector(lateral,warp(Math.sin(th))*rx*extra).addScaledVector(cross,warp(Math.cos(th))*ry*extra)
        const ix=this.add(p,typeof tint==='function'?tint(t,th,k):tint,typeof binding==='function'?binding(t,p):binding,repeat*u,length*tile)
        if(!j)a=ix
        if(i&&j)this.quad(ix-n-2,ix-1,ix,ix-n-1)
     }
     if(i===0||i===m)for(let k=1;k<n-1;k++){
       if(!i)this.triangle(a,a+k,a+k+1)
       else this.triangle(a,a+k+1,a+k)
     }
     this.seams.push([a,a+n])
   }
 }
 ellipsoid(mid:Point3,r:Point3,bone:Weight,tint:Swatch,detail=10,angle:Point3=[0,0,0],pow=.9){
    const p=V(),rot=new T.Quaternion().setFromEuler(new T.Euler(...angle))
    const across=detail,along=Math.ceil(detail*.66)
    const warp=(x:number)=>Math.sign(x)*Math.pow(Math.abs(x),pow)
    for(let i=0;i<=along;i++){
      const a=(i/along-.5)*Math.PI
      let start=0
      for(let j=0;j<=across;j++){
        const th=TAU*j/across
        p.set(warp(Math.sin(th)*Math.cos(a))*r[0],warp(Math.sin(a))*r[1],warp(Math.cos(th)*Math.cos(a))*r[2]).applyQuaternion(rot)
        p.x+=mid[0];p.y+=mid[1];p.z+=mid[2]
        const ix=this.add(p,tint,bone,j/across*Math.max(.18,TAU*r[0]*.57),i/along*Math.max(.17,r[1]*2.14))
        if(j===0)start=ix
        if(i&&j)this.quad(ix-across-2,ix-across-1,ix,ix-1)
      }
      this.seams.push([start,start+across])
    }
 }
 mesh(mat:T.Material,skeleton:T.Skeleton,cast=true){
   const geom=new T.BufferGeometry()
   geom.setAttribute('position',new T.Float32BufferAttribute(this.pos,3))
   geom.setAttribute('color',new T.Float32BufferAttribute(this.color,3))
   geom.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2))
   geom.setAttribute('skinIndex',new T.Uint16BufferAttribute(this.bones,4))
   geom.setAttribute('skinWeight',new T.Float32BufferAttribute(this.weights,4))
   geom.setIndex(this.index)
   geom.computeVertexNormals()
   const normals=geom.attributes.normal as T.BufferAttribute
   const v=V(),w=V()
   for(const [a,b]of this.seams){
     v.fromBufferAttribute(normals,a).add(w.fromBufferAttribute(normals,b)).normalize()
     normals.setXYZ(a,v.x,v.y,v.z);normals.setXYZ(b,v.x,v.y,v.z)
   }
   const mesh=new T.SkinnedMesh(geom,mat)
   mesh.bind(skeleton,new T.Matrix4())
   mesh.boundingSphere=new T.Sphere(V(),22)
   mesh.receiveShadow=mesh.castShadow=cast
   return mesh
 }
}

export class Armature{
 bones:T.Bone[]=[]
 points:T.Vector3[]=[]
 add(at:Point3,parent=-1,name=''){
    const bone=new T.Bone()
    bone.name=name;bone.position.set(...at)
    this.points.push(bone.position.clone())
    if(parent>=0){bone.position.sub(this.points[parent]);this.bones[parent].add(bone)}
    this.bones.push(bone)
    return this.bones.length-1
 }
}

export async function paints(detailed:boolean):Promise<Art>{
 const loader=new ArtSampler()
 const channel=async(name:string,normal:boolean)=>{
   const tex=await loader.loadAsync(import.meta.env.BASE_URL+'drake/'+name+(normal?'-n':'')+'.webp')
   tex.wrapS=tex.wrapT=T.RepeatWrapping
   if(!normal)tex.colorSpace=T.SRGBColorSpace
   tex.anisotropy=4
   return tex
 }
 const [scale,relief,wing,ribs]=await Promise.all([channel('scales',false),channel('scales',true),channel('membrane',false),channel('membrane',true)])
 const hide=new T.MeshStandardMaterial({map:scale,normalMap:relief,vertexColors:true,roughness:.48,metalness:.23,normalScale:new T.Vector2(.89,.89)})
 const horn=new T.MeshStandardMaterial({map:wing,normalMap:ribs,vertexColors:true,roughness:.49,metalness:.19,normalScale:new T.Vector2(.46,.46)})
 const sail=new T.MeshStandardMaterial({map:wing,normalMap:ribs,vertexColors:true,roughness:.74,metalness:.06,side:T.DoubleSide,normalScale:new T.Vector2(.66,.66)})
 const fire=new T.MeshBasicMaterial({vertexColors:true})
 // The underside of the wing transmits evening light between the tendons.
 sail.onBeforeCompile=shader=>{
   shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
     float transmission=pow(max(0.,-dot(normal,normalize(mat3(viewMatrix)*vec3(.76,.233,-.54)))),1.5);
     outgoingLight+=diffuseColor.rgb*(.056+1.34*transmission)*vec3(1.,.716,.453);
     #include <opaque_fragment>
   `)
 }
 return {hide,horn,sail,fire}
}
