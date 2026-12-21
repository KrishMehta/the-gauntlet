/** Tileable shield scales and pleated, veined membrane. No input artwork. */
import {execFileSync} from 'node:child_process'
import {mkdirSync} from 'node:fs'
const TAU=Math.PI*2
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
     const a=(x-j-phase+(r-.5)*.26)*(1.54+r*.38)
     const b=(y-i+(s-.5)*.32)*(1.1+.27*s)
     const q=Math.abs(a)**(1.36+.62*s)+Math.abs(b+.13*a*a)**2.18+Math.max(b,0)*Math.abs(a)*.88
     const edge=smooth((1-q)*4.61)
     const keel=Math.exp(-a*a*(30+42*r))*smooth((1-q)*2.81)
     const k=edge*(.61+.21*r+.09*b)+keel*(.24+.14*s)-.34*q+.13*b
     if(k<h)continue
     h=k
     bright=(.74+r*.25+.076*b-.16*q+.063*keel)*(.45+.55*edge)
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
 const hide=name==='scales',N=hide?1024:768,height=new Float32Array(N*N)
 const pixels=Buffer.alloc(N*N*3),normal=Buffer.alloc(N*N*3)
 for(let j=0;j<N;j++)for(let i=0;i<N;i++){
   const x=i/N,y=j/N,f=j*N+i
   const micro=noise(x,y,179)-.5,grain=noise(x,y,436)-.5
   const g=noise(x,y,46),g2=noise(x,y,8),g3=noise(x,y,3),g4=noise(x,y,12,68)
   if(hide){
     // Several wavelengths of displacement break the repetition of
     // overlapping rows when the muzzle fills the screen.
     const xx=x+.019*(g2-.5)+.0035*(g-.5)+.004*noise(x+.25,y,21)
     const yy=y+.004*g4+.021*g3+.0031*g+.00093*micro
     const [h,l]=scute(xx,yy,15,20)
     const pores=cell(xx+.001*micro,yy+.001*g,98,107)
     const rift=Math.max(0,.16-pores)*smooth(1.23-h)
     const base=noise(xx,yy,23,174)
     height[f]=h+.064*micro+.042*grain+.048*g+.051*g4-.56*rift+.064*base
     const v=.263+.721*l+.072*grain+.055*micro+.103*(g2-.5)+.067*(g-.43)-.64*rift
     pixels[f*3]=255*clamp(v*(.958+g3*.081))
     pixels[f*3+1]=255*clamp(v*(.962+g2*.075))
     pixels[f*3+2]=255*clamp(v*(1.025-g3*.074))
   }else{
     const u=x+.067*g2+.007*g+.002*micro,v=y+.067*g3+.014*g2+.001*g
     const great=cell(u,v,10,4),fine=cell(u+.014*g,v,31,15)
     const branches=cell(u+.004*g,v+.013*g2,51,24)
     const vein=Math.exp(-great*24)+Math.exp(-fine*46)*.54+Math.exp(-branches*28)*.29
     const wrinkle=Math.sin(TAU*(52*u+g2*.46+4*v))
     const fibre=noise(u,v,174,8)
     const v0=.89+.081*(g-.5)+.162*(g3-.5)+.185*(g2-.5)+micro*.114+grain*.086-.324*vein+.078*(fibre-.5)
     height[f]=.169*vein+.019*wrinkle+.097*g+.052*grain+.031*micro+.081*fibre
     pixels[f*3]=255*clamp(v0*1.012)
     pixels[f*3+1]=255*clamp(v0*(.951+.074*g3))
     pixels[f*3+2]=255*clamp(v0*(.89+.142*g2))
   }
 }
 const h=(x,y)=>height[mod(y,N)*N+mod(x,N)]
 for(let j=0;j<N;j++)for(let i=0;i<N;i++){
   const u=h(i-1,j)-h(i+1,j),v=h(i,j+1)-h(i,j-1),w=hide?.214:.184
   const m=127.45/Math.hypot(u,v,w),t=(j*N+i)*3
   normal[t]=128+u*m;normal[t+1]=128+v*m;normal[t+2]=128+w*m
 }
 for(const [data,tag] of [[pixels,''],[normal,'-n']]){
   const png=execFileSync('ffmpeg',['-loglevel','error','-f','rawvideo','-pix_fmt','rgb24','-s',N+'x'+N,'-i','-','-frames:v','1','-f','image2pipe','-c:v','png','-'],{input:data,maxBuffer:5e6})
   execFileSync('cwebp',['-quiet','-q',tag?'83':'85','-m','6','-o','public/drake/'+name+tag+'.webp','--','-'],{input:png})
 }
}
mkdirSync('public/drake',{recursive:true})
render('scales')
render('membrane')
