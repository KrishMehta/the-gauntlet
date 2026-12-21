/** Tileable shield scales and pleated, veined membrane. No input artwork. */
import {execFileSync} from 'node:child_process'
import {mkdirSync} from 'node:fs'
const N=768,TAU=Math.PI*2
const clamp=(x)=>Math.min(1,Math.max(0,x))
const smooth=x=>clamp(x)**2*(3-2*clamp(x))
const lerp=(a,b,t)=>a+t*(b-a)
const mod=(n,s)=>(n%s+s)%s
const rnd=(x,y)=>{let m=Math.imul(x+11,969109771)^Math.imul(y+1111,2105210519);m=Math.imul(m^m>>>16,73244475);return ((m^m>>>16)>>>0)/4294967296}
function noise(x,y,n,m=n){
 x*=n;y*=m
 const a=Math.floor(x),b=Math.floor(y),t=smooth(x-a),s=smooth(y-b)
 const g=(u,v)=>rnd(mod(u,n),mod(v,m))
 return lerp(lerp(g(a,b),g(a+1,b),t),lerp(g(a,b+1),g(a+1,b+1),t),s)
}
function scute(x,y,n,m){
 x*=n;y*=m
 let h=0,bright=0
 for(let i=Math.floor(y)-1;i<=Math.floor(y)+1;i++){
   const v=mod(i,m)
   const phase=i*.5
   for(let j=Math.round(x-phase)-1;j<=Math.round(x-phase)+1;j++){
     const u=mod(j+Math.floor(i/2),n)
     const r=rnd(u,v),s=rnd(u+9,v+17)
     const a=(x-j-phase+(r-.5)*.113)*(1.75+r*.25)
     const b=(y-i+(s-.5)*.15)*1.29
     const q=Math.abs(a)**1.65+Math.abs(b+.105*a*a)**2.27+Math.max(b,0)*Math.abs(a)*.56
     const rim=1-q
     const bump=smooth(rim*5)
     const ridge=Math.exp(-a*a*78)*smooth(rim*2.1)
     const k=bump*(.65+.09*r+.12*b)+.36*ridge-.29*q+.12*b
     if(k<h)continue
     h=k;bright=(.76+r*.19+.1*b-.14*q+.087*ridge)*(.58+.42*bump)
   }
 }
 return [h,bright]
}
function cell(x,y,n,m){
 const a=Math.floor(x*n),b=Math.floor(y*m)
 let near=4,far=4
 for(let i=a-1;i<=a+1;i++)for(let j=b-1;j<=b+1;j++){
   const u=mod(i,n),v=mod(j,m)
   const d=Math.hypot(x*n-i-.1-rnd(u,v)*.83,y*m-j-.06-rnd(v+1,u+2)*.87)
   if(d<near){far=near;near=d}else if(d<far)far=d
 }
 return far-near
}
function render(name){
 const hide=name==='scales',height=new Float32Array(N*N)
 const pixels=Buffer.alloc(N*N*3),normal=Buffer.alloc(N*N*3)
 for(let j=0;j<N;j++)for(let i=0;i<N;i++){
   const x=i/N,y=j/N,f=j*N+i
   const micro=noise(x,y,179)-.5,grain=noise(x,y,436)-.5
   const g=noise(x,y,46),g2=noise(x,y,8),g3=noise(x,y,3),g4=noise(x,y,12,68)
   if(hide){
     const xx=x+.009*(g2-.5)+.0013*(g-.5),yy=y+.004*g4+.007*g3
     const [h,l]=scute(xx,yy,14,18)
     const scale=.95+g3*.07
     height[f]=h+.089*micro+.066*grain+.042*g+.059*g4
     const v=clamp(.28+.664*l+grain*.133+micro*.061+.066*(g2-.5)+.03*g)
     pixels[f*3]=255*clamp(v*scale)
     pixels[f*3+1]=255*clamp(v*(.94+g*.077))
     pixels[f*3+2]=255*clamp(v*(.93+g3*.106))
   }else{
     const u=x+.064*g2+.006*g,v=y+.04*g3+.018*g2
     const great=cell(u,v,11,3),fine=cell(u+.013*g,v,31,14)
     const vein=Math.exp(-great*27)+Math.exp(-fine*46)*.64
     const wrinkle=Math.sin(TAU*(31*u+g2*.342+2*v+g*.18))
     const intensity=.64+g*.09+g3*.17+g2*.23+micro*.186+grain*.165-vein*.41
     height[f]=.27*vein+.032*wrinkle+.11*g+.068*grain+.053*micro
     pixels[f*3]=255*clamp(intensity)
     pixels[f*3+1]=255*clamp(intensity*.76+.17*g3+.063*wrinkle)
     pixels[f*3+2]=255*clamp(intensity*.62+.168*g2+.08*wrinkle)
   }
 }
 const h=(x,y)=>height[mod(y,N)*N+mod(x,N)]
 for(let j=0;j<N;j++)for(let i=0;i<N;i++){
   const u=h(i-1,j)-h(i+1,j),v=h(i,j+1)-h(i,j-1),w=hide?.269:.214
   const m=127.45/Math.hypot(u,v,w),t=(j*N+i)*3
   normal[t]=128+u*m;normal[t+1]=128+v*m;normal[t+2]=128+w*m
 }
 for(const [data,tag] of [[pixels,''],[normal,'-n']]){
   const png=execFileSync('ffmpeg',['-loglevel','error','-f','rawvideo','-pix_fmt','rgb24','-s',N+'x'+N,'-i','-','-frames:v','1','-f','image2pipe','-c:v','png','-'],{input:data,maxBuffer:5e6})
   execFileSync('cwebp',['-quiet','-q',tag?'82':'87','-m','6','-o','public/drake/'+name+tag+'.webp','--','-'],{input:png})
 }
}
mkdirSync('public/drake',{recursive:true})
render('scales')
render('membrane')
