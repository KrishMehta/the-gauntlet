/** An etched alpine panorama for the loading screen. One draw, no image fetch. */
export function frontispiece(loader:HTMLElement) {
  const canvas=document.createElement('canvas')
  canvas.setAttribute('aria-hidden','true')
  canvas.className='panorama'
  const context=canvas.getContext('2d')
  if(!context)return
  const c=context
  const paint=()=>{
    if(loader.hidden)return
    const ratio=innerWidth/Math.max(1,innerHeight)
    const W=canvas.width=Math.min(2320,Math.ceil(innerWidth*Math.min(devicePixelRatio,1.5)))
    const H=canvas.height=Math.min(1600,Math.ceil(W/ratio))
    const width=Math.min(W,H*2.4)
    let seed=83957
    const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
    const line=(x:number,y:number,u:number,v:number)=>{c.moveTo(x,y);c.lineTo(u,v)}
    // The illuminated edge follows a fracture from one piece of rock to the next.
    function ridge(profile:number[],color:string,incised:string,detail:number,depth:number) {
      const peaks=new Float32Array(W+1)
      const stroke=new Path2D()
      function fracture(x:number,y:number,u:number,v:number){
        if(u-x<=1){peaks[x]=y;peaks[u]=v;return}
        const mid=x+Math.floor((u-x)*.5)
        const d=(mid-x)/(u-x)
        const top=y+(v-y)*d+(random()-.47)*detail*Math.pow(u-x,.77)
        fracture(x,y,mid,top)
        fracture(mid,top,u,v)
      }
      for(let i=2;i<profile.length;i+=2){
        const pos=(j:number)=>Math.round(W*profile[j])
        const high=(j:number)=>H*(profile[j]+(1-Math.min(1,ratio))*.39*(1-profile[j]))
        fracture(pos(i-2),high(i-1),pos(i),high(i+1))
      }
      for(let x=0;x<=W;x++)stroke.lineTo(x,peaks[x])
      const body=new Path2D(stroke)
      body.lineTo(W,H);body.lineTo(0,H);body.closePath()
      c.fillStyle=color;c.fill(body)
      c.save()
      c.clip(body)
      c.strokeStyle=incised
      c.lineWidth=.57
      // Short uneven cuts break up the shaded planes below the ridgeline.
      for(let band=0;band<2;band++){
        c.beginPath()
        for(let x=2;x<W-2;x+=2){
          const y=peaks[x],side=x<W*.5?1:-1
          const face=Math.min(1,Math.max(.02,.23+side*(peaks[x+2]-peaks[x-2])*.18))
          const longer=width*(.02+.10*random())*face*depth
          const end=longer*(band?.35:1)
          const slope=side*(.53+.3*Math.sin(x*.079)+.33*Math.cos(x*.025))
          let a=x,b=y
          for(let step=1;step<=6;step++){
            const t=step/6
            const u=x+end*t*slope+random()*1.85,v=y+end*t
            if(random()>.18)line(a,b,u,v)
            a=u;b=v
          }
        }
        c.stroke()
      }
      c.restore()
      c.strokeStyle=incised
      c.lineWidth=.85
      c.stroke(stroke)
      return peaks
    }
    const mist=c.createRadialGradient(W*.51,H*.58,0,W*.51,H*.58,Math.hypot(W*.47,H*.57))
    mist.addColorStop(0,'#89745420');mist.addColorStop(.53,'#41445138');mist.addColorStop(1,'#100f1100')
    c.fillStyle=mist;c.fillRect(0,0,W,H)
    c.fillStyle='#f1dba9'
    for(let n=0;n<W*.29;n++){
      const s=random()**4*1.9+.36
      c.globalAlpha=random()*.43
      c.fillRect(random()*W,random()*H*.67,s,s)
    }
    c.globalAlpha=1
    ridge([0,.39,.16,.48,.24,.38,.36,.64,.49,.70,.62,.65,.72,.49,.83,.4,1,.38],
      '#171b20','#b79f781f',.9,.8)
    ridge([0,.34,.11,.18,.23,.55,.28,.49,.4,.73,.53,.78,.68,.66,.76,.47,.82,.53,.94,.21,1,.30],
      '#11161d','#c1a77d45',1.15,1.4)
    ridge([0,.27,.1,.48,.18,.59,.25,.56,.42,.84,.57,.88,.69,.74,.76,.68,.89,.45,1,.27],
      '#0a0f15','#8e9eae3a',1.25,2.1)
    const valley=ridge([0,.59,.12,.67,.18,.80,.31,.81,.48,.96,.62,.94,.75,.79,.89,.70,1,.47],
      '#080b0f','#9c846029',.78,1.2)
    // Thin conifer silhouettes, denser near the two cliff edges.
    c.strokeStyle='#04080dcf';c.lineWidth=1
    c.beginPath()
    for(let i=0;i<W*.42;i++){
      const x=Math.floor(random()*W)
      const y=valley[x]+random()*H*.065
      const h=Math.pow(random(),2)*width*(Math.abs(x/W-.5)*.11+.004)
      line(x,y,x,y-h)
      for(let n=1;n<10;n++){
        const t=n*.09
        line(x-h*t*.105,y-(1-t*1.2)*h,x,y-h*(1-t))
        line(x+h*t*.105,y-(1-t*1.18)*h,x,y-h*(1-t))
      }
    }
    c.stroke()
  }
  paint()
  loader.prepend(canvas)
  let timer=0
  const resize=()=>{clearTimeout(timer);timer=window.setTimeout(paint,120)}
  window.addEventListener('resize',resize)
  return ()=>{
    clearTimeout(timer)
    window.removeEventListener('resize',resize)
    canvas.remove()
    canvas.width=canvas.height=1
  }
}
