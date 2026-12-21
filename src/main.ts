import './menu.css'
import './hud.css'
import { crest } from './emblem'

function fail(message:string){
 const loader=document.getElementById('loader')!
 loader.hidden=false
 loader.classList.remove('done')
 const label=document.getElementById('load-state')!
 label.textContent=message
 const button=document.createElement('button');button.textContent='Try again'
 button.onclick=()=>location.reload()
 label.append(button)
}
document.getElementById('seal')!.innerHTML=crest()
const canvas=document.getElementById('vista') as HTMLCanvasElement
function load(value:number,label?:string){
 document.getElementById('progress')!.style.width=(value*100)+'%'
 if(label)document.getElementById('load-state')!.textContent=label
}
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();fail('The graphics device stopped responding. Your saved progress is safe.')})
canvas.addEventListener('webglcontextrestored',()=>location.reload())
async function start(){
 if(!document.createElement('canvas').getContext('webgl2')){
   fail('The Gauntlet needs WebGL 2. Enable hardware acceleration or open the game in a recent browser.')
   return
 }
 load(.045)
 const {Game}=await import('./app')
 const game=new Game(canvas)
 await game.init(load)
}
start().catch(e=>{console.error('Could not enter the pass',e);fail('The mountain could not load. Check your connection and try again.')})
