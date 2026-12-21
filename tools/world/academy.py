"""Build an original cliffside college in several interlocking wards.

All dimensions are in metres. The narrow, stacked halls follow two irregular
retaining walls. Viaducts link the gate houses across the river. The lower
valley uses the same architectural language at smaller scale.
"""
from contextlib import contextmanager
from math import sin,cos,radians,atan2,hypot,pi,sqrt,dist
from random import Random
import argparse

from oven import Model,write
from stonework import (STONE, TRIM, WINDOW, SLIT, CHAPEL, ROOF, GATE, BANNER,
    PAVING, IRON, BRASS, RENDER, ROSE, SHINGLE, ARCADE, VAULT, SIZE, PUBLIC)


rng=Random(72351)
tau=pi*2
LOWER_WARD=[(-78.,23.),(-68.,47.),(-54.,59.),(-31.,66.),(-17.,72.),
            (4.,69.),(30.,62.),(54.,50.),(73.,28.),(78.,5.),(0.,-12.)]


def outline(w,d):
    return [(-w/2,d/2),(w/2,d/2),(w/2,-d/2),(-w/2,-d/2)]


def loop(p):
    return zip(p,p[1:]+p[:1])


def circle(r,n=12):
    return [(r*sin(tau*i/n),r*cos(tau*i/n)) for i in range(n)]


class Frame:
    def __init__(self,model,x,z,angle=0.):
        self.model=model
        self.x=x
        self.z=z
        self.angle=angle
        self.c=cos(angle)
        self.s=sin(angle)

    def point(self,x,y,z):
        return self.x+self.c*x-self.s*z,y,self.z+self.s*x+self.c*z

    def at(self,x,z,angle=0.):
        px,_,pz=self.point(x,0.,z)
        return Frame(self.model,px,pz,self.angle+radians(angle))

    def between(self,a,b):
        dx,dz=b[0]-a[0],b[1]-a[1]
        center=self.point((a[0]+b[0])/2.,0.,(a[1]+b[1])/2.)
        return Frame(self.model,center[0],center[2],self.angle+atan2(dz,dx)),hypot(dx,dz)

    @contextmanager
    def detail(self):
        previous=self.model.detail
        self.model.detail=True
        try:
            yield
        finally:
            self.model.detail=previous

    def face(self,pts,mat=STONE,uv=None,tint=1.):
        if uv is None:
            sx,sy=SIZE[mat] or (1.,1.)
            u=dist(pts[0],pts[1])/sx
            v=dist(pts[0],pts[-1])/sy
            uv=[(0.,0.),(u,0.),(u,v),(0.,v)] if len(pts)==4 else [(0.,0.),(u,0.),(.5*u,v)]
        self.model.face([self.point(*p) for p in pts],mat,uv,tint)

    def panel(self,x,front,base,w,h,mat,tint=1.):
        self.face([(x-w/2,base,front),(x+w/2,base,front),
                   (x+w/2,base+h,front),(x-w/2,base+h,front)],mat,
                  [(0.,0.),(1.,0.),(1.,1.),(0.,1.)],tint)

    def cap(self,p,y,mat=PAVING,tint=1.):
        scale=SIZE[mat] or (1.,1.)
        if len(p)==4:
            self.face([(x,y,z) for x,z in p],mat,
                      [(x/scale[0],z/scale[1]) for x,z in p],tint)
        else:
            for a,b in loop(p):
                self.face([(0.,y,0.),(a[0],y,a[1]),(b[0],y,b[1])],mat,
                          [(0.,0.),(a[0]/scale[0],a[1]/scale[1]),(b[0]/scale[0],b[1]/scale[1])],tint)

    def prism(self,p,low,high,mat=STONE,*,cap=PAVING,tint=1.,taper=1.,unwrap=False):
        if high<low+.003:
            return
        sx,sy=SIZE[mat] or (1.,1.)
        circum=sum(dist(a,b) for a,b in loop(p))
        u0=0.
        v=(high-low)/sy
        window=mat in (WINDOW,SLIT,CHAPEL,ARCADE,RENDER)
        if window:
            v=max(1,round(v))
        for a,b in loop(p):
            u=dist(a,b)/sx
            if unwrap:
                u=dist(a,b)/circum*max(1,round(circum/sx))
            elif window:
                u=max(1,round(u))
            self.face([(a[0],low,a[1]),(b[0],low,b[1]),
                       (b[0]*taper,high,b[1]*taper),(a[0]*taper,high,a[1]*taper)],
                       mat,[(u0,0.),(u0+u,0.),(u0+u,v),(u0,v)],tint)
            if unwrap:
                u0+=u
        if cap is not None:
            self.cap([(x*taper,z*taper) for x,z in p],high,cap,tint)

    def block(self,w,d,low,high,mat=STONE,**kw):
        self.prism(outline(w,d),low,high,mat,**kw)

    def round(self,r,n,low,high,mat=STONE,**kw):
        self.prism(circle(r,n),low,high,mat,unwrap=True,**kw)

    def cornice(self,w,d,y,t=.37):
        self.block(w,d,y,y+t,TRIM,cap=TRIM)

    def hip(self,w,d,y,rise,mat=ROOF,hip=.33):
        a,b,c,e=[(x,y,z) for x,z in outline(w,d)]
        end=max(.21,w*.5-d*hip)
        l=(-end,y+rise,0.)
        r=(end,y+rise,0.)
        u=w/4.2
        v=hypot(d*.5,rise)/4.2
        inset=(w*.5-end)/4.2
        uv=[(0.,0.),(u,0.),(u-inset,v),(inset,v)]
        self.face([a,b,r,l],mat,uv)
        self.face([c,e,l,r],mat,uv)
        edge=mat if hip>.10 else STONE
        self.face([b,c,r],edge)
        self.face([e,a,l],edge)
        with self.detail():
            self.block(2*end+.22,.36,y+rise-.12,y+rise+.22,IRON,cap=IRON)

    def tooth(self,w,d,low,top):
        self.block(w,d,low,top,TRIM,cap=TRIM,tint=.84)

    def standard(self,base,height,reach,drop):
        # The off-centre cut at the fly makes a forked silhouette. The cloth
        # is cut into strips along its length for the vertex wind animation.
        self.round(.095,5,base-.4,base+height,IRON,cap=BRASS)
        self.round(.172,6,base+height,base+height+.92,BRASS,taper=.06)
        head=base+height-.44
        for k in range(9):
            a,b=k/9,(k+1)/9
            def edge(t,q):
                x=t*reach
                taper=max(0.,t-.64)*1.05
                v=q*(1.-taper)
                y=head-(.5-.5*v)*drop-.14*t
                z=.22*t*sin(t*5.6+self.x*.3)
                return (x,y,z)
            for sign in (-1,1):
                pts=[edge(a,0),edge(b,0),edge(b,sign),edge(a,sign)]
                uv=[(a,.5),(b,.5),(b,.5+.5*sign),(a,.5+.5*sign)]
                self.face(pts[::sign],BANNER,uv[::sign])

    def spire(self,r,base,h,n=12,ornate=True):
        # Bell eave, steep slate, cap and bronze needle.
        self.round(r,n,base-.32,base+.1,IRON,cap=None)
        self.round(r,n,base+.1,base+h*.115,ROOF,taper=.79,cap=None)
        self.round(r*.79,n,base+h*.115,base+h*.41,ROOF,taper=.61,cap=None)
        self.round(r*.482,n,base+h*.41,base+h*.925,ROOF,taper=.081,cap=None)
        self.round(max(.06,r*.049),6,base+h*.925,base+h,BRASS,taper=.07,cap=None)
        if ornate and r>3.2:
            with self.detail():
                self.round(r*.202,8,base+h*.768,base+h*.789,IRON,cap=IRON,taper=.76)
                self.round(r*.102,8,base+h*.88,base+h*.887,BRASS,cap=BRASS,taper=.82)
                # Steep lucarnes, iron ribs and snow guards catch low light.
                for i in range(8):
                    pier=self.at(0.,0.,i*45.)
                    lucarne=pier.at(0.,r*.716)
                    w=r*.28
                    y=base+h*(.274 if i%2==0 else .215)
                    lucarne.block(w,w,base+.24,y,SLIT)
                    lucarne.hip(w*1.2,w*1.2,y,.176*h,ROOF,.07)
                    if i%2==0:
                        lucarne.at(0.,w*.36).round(.075,4,y,y+.19*h,BRASS,taper=.26)
                    a,b=base+h*.117,base+h*.904
                    pier.face([(-.096,a,r*.803),(.096,a,r*.803),
                               (.04,b,r*.077),(-.04,b,r*.077)],IRON,tint=1.74)

    def bastion(self,r,base,top,spire=0.,n=12,style=SLIT,foundation=0.,grand=False):
        if foundation>0:
            self.round(r*1.23,n,base-foundation,base,VAULT,taper=.84,cap=None)
        p=int(round((top-base)*.54))
        y=min(top-3.,base+p)
        if top-base<8.:
            y=base
        if y>base:
            self.round(r*1.07,n,base,y,STONE,taper=.932,cap=None)
            self.round(r*1.05,n,y-.41,y+.07,TRIM,cap=TRIM)
        self.round(r,n,y,top-.9,style,cap=None)
        self.round(r,n,top-.9,top-.31,TRIM,cap=None,taper=1.12,tint=.84)
        self.round(r*1.13,n,top-.31,top+.22,TRIM,cap=PAVING)
        if grand:
            for i in range(0,n,3):
                a=i*tau/n
                b=self.at(r*sin(a),r*cos(a),-i*360/n)
                b.block(1.14,1.62,base,top-.56,TRIM,taper=.71,cap=TRIM,tint=.87)
                if r>5. and i%2==0:
                    b.round(1.16,6,top-5.,top+2.8,SLIT)
                    b.spire(1.42,top+3.,7.3,6,False)
            with self.detail():
                for i in range(n):
                    bay=self.at(0.,0.,i*360/n).at(0.,r)
                    bay.block(.57,1.1,top-2.61,top-.39,TRIM,taper=1.52)
        if spire>0.:
            self.spire(r*1.25,top+.32,spire,n,grand)
        else:
            teeth=max(8,int(tau*r/2.4))
            for i,(x,z) in enumerate(circle(r*1.01,teeth)):
                self.at(x,z,-360*i/teeth).tooth(tau*r/teeth*.58,.78,top+.13,top+1.26)
            if grand:
                self.round(r*.66,n,top+.15,top+4.2,SLIT)
                self.spire(r*.8,top+4.35,r*1.7,n)

    def hall(self,w,d,base,h,*,roof=None,chapel=False,small=False,hips=.24,chimneys=True):
        mat=CHAPEL if chapel else RENDER if small else WINDOW
        top=base+h
        self.block(w,d,base-2.5,base+.86,STONE)
        self.block(w,d,base+.86,top,mat,cap=None,tint=rng.uniform(.9,1.1))
        self.cornice(w+.38,d+.38,top-.35,.41)
        rise=roof or d*.61
        self.hip(w+1.2,d+1.2,top+.16,rise,SHINGLE if small else ROOF,hips)
        with self.detail():
            if not small:
                for sign in (-1,1):
                    bays=max(2,round(w/4.35))
                    for i in range(bays+1):
                        x=(i/bays-.5)*w
                        pier=self.at(x,sign*d/2.)
                        pier.block(.83,1.6,base-.4,top-.62,TRIM,taper=.63,tint=.93)
                        if chapel:
                            pier.block(.63,1.18,top-.62,top+1.46,TRIM,taper=.68)
                            pier.spire(.52,top+1.52,2.67,5,False)
                    if not chapel:
                        for i in range(bays):
                            x=((i+.5)/bays-.5)*w
                            dormer=self.at(x,(d*.5-.25)*sign)
                            dormer.block(1.42,1.31,top+.68,top+2.49,WINDOW)
                            dormer.hip(1.65,1.49,top+2.49,1.06)
                if chapel:
                    self.at(-w*.5-.08,0.,90).panel(0.,.04,top-8.8,7.5,7.5,ROSE)
                    end=self.at(w*.5+.16,0.,-90)
                    if hips<.12:
                        end.panel(0.,.06,top-8.8,7.2,7.2,ROSE)
                        end.panel(0.,.04,base-.5,6.9,11.8,GATE)
                        end.panel(0.,.46,top+.46,5.4,6.4,CHAPEL)
                        end.block(1.16,1.47,top+5.9,top+rise+3.8,TRIM,taper=.69)
                        end.spire(.81,top+rise+3.8,4.1,6,False)
                        for side in (-1,1):
                            pier=end.at(side*d*.4,0.)
                            pier.block(1.5,2.3,base,top+1.46,TRIM,taper=.74)
                            pier.spire(1.2,top+1.63,7.5,6,False)
                            verge=end.at(.18*side,0.)
                            x=side*d*.46
                            verge.face([(0.,top+rise-.44,.84),(x,top+.8,.84),
                               (x,top+2.2,.84),(0.,top+rise+.81,.84)][::side],TRIM)
                            for k in range(3):
                                t=.18+.25*k
                                cross=verge.at(t*x,.68)
                                cross.round(.31,5,top+rise*(1-t),top+rise*(1-t)+2.8,TRIM,taper=.41)
            if chimneys:
                for i in range(1 if small else 2):
                    x=(-1 if i%2 else 1)*w*rng.uniform(.22,.37)
                    stack=self.at(x,d*rng.uniform(-.12,.09))
                    y=top+rise+rng.uniform(.55,2.)
                    stack.block(.74,.82,top+.51,y,VAULT)
                    stack.cornice(.96,1.13,y)
                    self.model.chimneys.append(stack.point(0.,y+.32,0.))

    def curtain(self,nodes,base,top,*,width=2.66,crenels=True,towers=None,banner=False,vaulted=False):
        for i,(a,b) in enumerate(loop(nodes)):
            wall,length=self.between(a,b)
            wall.block(length+.35,width,base,top,STONE)
            wall.block(length+.46,width+.79,top-.87,top,TRIM,cap=TRIM,tint=.83)
            if crenels:
                m=max(3,round(length/2.64))
                for j in range(m):
                    x=length*((j+.5)/m-.5)
                    wall.at(x,width*.38).tooth(1.34,.74,top,top+1.03)
            if banner and i%2==0:
                wall.panel(0,width*.5+1.22,top-9.25,3.14,8.19,BANNER)
            if vaulted:
                # A covered wall walk with recessed lancets above the base.
                wall.at(0.,width*.5+.02).block(length-.36,.23,top-7.8,top-2.,ARCADE,cap=TRIM,tint=.84)
                wall.at(0.,width*.5).cornice(length+.38,1.52,top-8.33,.53)
                wall.at(0.,width*.5).block(length-.1,.74,top-1.38,top-.76,TRIM)
                with self.detail():
                    for j in range(round(length/2.5)):
                        corbel=wall.at((j+.5)*2.5-length/2,width*.5)
                        corbel.block(.64,.7,top-2.71,top-1.2,TRIM,taper=1.48)
            with self.detail():
                for j in range(1,max(2,int(length/7.4))):
                    u=j/max(2,int(length/7.4))-.5
                    pilaster=wall.at(length*u,width*.42)
                    pilaster.block(1.56,3.35,base-.38,top-.92,TRIM,taper=.63,tint=.71)
            if towers:
                r,h,roof=towers[i%len(towers)]
                self.at(*a).bastion(r,base,top+h,roof,10,SLIT,foundation=5.)

    def viaduct(self,start,end,deck,spans,width=7.,height=84.,pier=3.,inner=False):
        # Each arch has a continuous, slightly pointed soffit. Twin courses
        # of pale voussoirs frame the dark underside of the bridge.
        bridge,total=self.between(start,end)
        step=total/spans
        base=deck-height
        shoulder=deck-3.5
        reveal=1.16 if inner else 1.34
        radius=(step-pier)*.5
        rise=min(radius*1.55,height*.52)
        spring=shoulder-rise-1.
        for i in range(spans+1):
            x=-total*.5+i*step
            shaft=bridge.at(x,0.)
            shaft.block(pier*1.52,width+2.41,base,spring+.12,VAULT,taper=.72)
            shaft.block(pier,width,spring,deck-1.7,STONE)
            shaft.cornice(pier+1.13,width+1.48,spring-.55,.8)
            with self.detail():
                shaft.block(pier*.61,width+2.1,spring,deck-1.34,TRIM,taper=.87,tint=.75)
                shaft.cornice(pier+.62,width+1.53,deck-1.88,.74)
                if not inner and height>124:
                    for side in (-1,1):
                        post=shaft.at(0.,side*width*.5)
                        post.block(1.1,1.21,deck-1.66,deck+3.5,STONE)
                        post.block(.86,.86,deck+3.37,deck+4.52,TRIM,taper=.46)
            if i==spans:
                continue
            stage=bridge.at(x+step*.5,0.)
            segments=14
            for j in range(segments):
                def archpoint(k):
                    t=(k/segments-.5)*pi
                    return sin(t)*radius,spring+rise*cos(t)*(1.-.16*abs(sin(t)))
                a,y=archpoint(j)
                b,h=archpoint(j+1)
                z=width*.5
                stage.face([(a,y,-z),(b,h,-z),(b,h,z),(a,y,z)],VAULT)
                for sign in (-1,1):
                    front=sign*z
                    pts=[(a,y,front),(b,h,front),(b,deck-1.7,front),(a,deck-1.7,front)]
                    uv=[(p[0]/4.8,p[1]/4.8) for p in pts]
                    stage.face(pts[::sign],STONE,uv[::sign])
                    edge=front+sign*.18
                    course=[(a,y,edge),(b,h,edge),(b,h+reveal,edge),(a,y+reveal,edge)]
                    stage.face(course[::sign],TRIM,tint=.91 if j%2 else .81)
            with self.detail():
                for side in (-1,1):
                    stage.at(0.,side*width*.5).block(1.21,.7,shoulder-1.6,deck-.92,TRIM)
        bridge.block(total+4.,width+.8,deck-1.96,deck,STONE)
        for side in (-1,1):
            ledge=bridge.at(0.,side*width*.5)
            ledge.block(total+.61,.72,deck-.29,deck+1.36,TRIM,cap=TRIM)
            with self.detail():
                for i in range(spans*4+1):
                    x=total*(i/(spans*4)-.5)
                    ledge.at(x,0.).tooth(.89,.89,deck+1.36,deck+1.91)
        if height>124. and not inner and step>20.:
            # Deep valleys require a second tier and substantial cutwaters.
            # Their shared springers land on the primary piers.
            level=deck-42.
            self.viaduct(start,end,level,spans,width+.63,32.,pier+.65,True)
            for i in range(spans+1):
                p=bridge.at(-total*.5+i*step,0.)
                p.block(pier*1.72,width+3.61,base,level-18.,VAULT,taper=.74)
                p.cornice(pier*1.65,width+3.,level-19.2,1.16)
                p.block(pier*1.32,width+1.85,level-18.75,level,STONE)
                p.block(pier*.46,width+2.6,level-14.,spring,TRIM,taper=.83,tint=.76)

    def stair(self,a,b,lower,upper,width):
        road,length=self.between(a,b)
        steps=max(3,int((upper-lower)/.49))
        for i in range(steps):
            frame=road.at(length*((i+.5)/steps-.5),0.)
            top=lower+(upper-lower)*(i+1)/steps
            frame.block(length/steps+.016,width,lower-2.,top,STONE,cap=TRIM)
            for side in (-1,1):
                frame.at(0.,width*side/2).block(length/steps+.04,.59,top-.42,top+1.25,TRIM)

    def flying(self,projection,y0,y1,width):
        # Pitched external load path from a high clerestory into a stone pier.
        for side in (-1,1):
            x=side*width*.5
            outline=[(x,y0,projection),(x,y0+1.8,projection),(x,y1,0.),
                     (x,y1-2.8,0.),(x,y1-4.95,projection*.55)]
            self.face(outline[:4][::side],TRIM,tint=.79)
            self.face([outline[0],outline[3],outline[4]][::side],VAULT,tint=.83)
        self.face([(-width*.5,y0+1.8,projection),(width*.5,y0+1.8,projection),
                   (width*.5,y1,0.),(-width*.5,y1,0.)],TRIM)
        pier=self.at(0.,projection)
        pier.block(width*1.67,2.31,y0-18.,y0+2.96,TRIM,taper=.69)
        pier.spire(width*.89,y0+3.,6.,6,False)


def great_spire(ward,base):
    y=base
    ward.block(22,21,y-3,y+24,CHAPEL)
    ward.cornice(23,22,y+23.7,1.0)
    ward.block(20,19,y+24.7,y+46,ARCADE)
    ward.cornice(21.3,20.5,y+45,1.1)
    for side in (-1,1):
        for inner in (-1,1):
            flank=ward.at(side*9.97,inner*9.63)
            flank.bastion(2.01,y+4,y+51.5,17.2,8,SLIT,grand=True)
        facade=ward.at(0.,side*9.6,0. if side==1 else 180.)
        facade.panel(0.,.1,y+31.5,10.,10.,ROSE)
        for x in (-6.5,6.5):
            facade.panel(x,.16,y+27.2,2.1,14.7,BANNER)
            facade.at(x,0.).block(1.01,1.54,y+43.,y+60.1,TRIM,taper=.8)
            facade.at(x,0.).spire(1.01,y+60.4,7.6,6,False)
        for x in (-4.5,4.5):
            facade.at(x,.46).block(.92,1.13,y+29.,y+45.,TRIM,taper=.77)
    ward.block(17.8,17.5,y+46.,y+59.,CHAPEL)
    ward.cornice(19,19,y+58.6,.84)
    for p in circle(10.5,8)[1::2]:
        ward.at(*p).bastion(1.49,y+51.,y+60.,9.,7,SLIT)
    ward.round(9.34,8,y+59.38,y+67.84,ARCADE)
    ward.round(9.97,8,y+67.72,y+68.86,TRIM,taper=.97)
    ward.spire(10.2,y+68.94,34.7,8)
    ward.standard(y+101.4,7.4,9.1,3.4)
    for i in range(8):
        crown=ward.at(0.,0.,45*i).at(0.,9.51)
        crown.block(1.3,1.56,y+58.6,y+69.3,TRIM,taper=.81)
        crown.spire(1.12,y+69.55,9.8,6,False)
    for side in (-1,1):
        for offset in (-5.7,5.7):
            ward.at(offset,side*9.65,0. if side==1 else 180.).flying(9.,y+33.,y+44.,1.3)
    # A bracketed octagonal gallery at the foot of the lantern.
    with ward.detail():
        ward.round(11.23,8,y+57.87,y+59.63,TRIM,taper=1.06,cap=TRIM)
        for i in range(8):
            landing=ward.at(0.,0.,i*45+22.5).at(0.,10.86)
            landing.block(8.85,.62,y+59.51,y+60.09,STONE)
            for j in range(5):
                bracket=landing.at(-3.63+j*1.81,0.)
                bracket.block(.62,.66,y+59.9,y+61.54,TRIM)
                bracket.block(.87,1.63,y+55.19,y+58.41,TRIM,taper=1.31)
            landing.block(8.85,.6,y+61.45,y+61.95,TRIM)


def march_tower(site,y):
    site.block(13.4,13.4,y-8.,y+18.,SLIT)
    site.cornice(14.9,14.9,y+17.15,1.03)
    site.block(12.3,12.3,y+18.,y+28.,ARCADE)
    for x,z in outline(12.,12.):
        site.at(x,z).bastion(1.38,y+8.,y+31.,8.5,6,SLIT)
    site.cornice(13.9,13.9,y+27.9,.71)
    site.hip(12.99,12.99,y+28.9,11.4,ROOF,.45)
    site.round(2.61,8,y+34.,y+42.,SLIT)
    site.spire(3.24,y+42.7,12.,8,False)
    for x in (-4.,4.):
        site.panel(x,6.93,y+4.3,2.14,11.3,BANNER)


def armoury(frame,base):
    # Broad keep with a pitched upper storey and a pair of unequal flanking
    # turrets. Relieve the repeated cones of the inner ward.
    frame.block(15.,13.,base-4.,base+13.4,SLIT)
    frame.cornice(16.,14.,base+13.2,.91)
    frame.block(15.6,13.6,base+13.96,base+19.68,ARCADE)
    frame.cornice(16.62,14.62,base+19.56,.86)
    frame.hip(16.71,14.71,base+20.55,10.6,hip=.095)
    frame.at(-7.,4.6).bastion(2.74,base-12.,base+23.6,8.1,10)
    frame.at(6.5,5.1).bastion(2.63,base-10.,base+19.,0.,9)
    frame.at(5.51,-4.86).standard(base+26.7,5.2,5.76,2.5)
    frame.panel(0.,7.66,base+3.7,3.84,9.4,BANNER)
    for dx in (-3.,0.,3.):
        frame.at(dx,6.31).block(1.,1.7,base-5.,base+14.,TRIM,taper=.72)
        frame.at(dx,6.62).block(.89,1.45,base+13.27,base+19.9,TRIM,taper=.78)


def lower_ward(city):
    # The military service court wraps onto a third shelf, below the main
    # gate. Crenellations step down in height with the edge of the spur.
    outer=LOWER_WARD
    city.prism(outer,-197.,-130.,VAULT,cap=PAVING)
    city.curtain(outer,-157.,-126.,width=2.4,crenels=True,vaulted=True)
    for i in (1,3,5,7,8):
        bast=city.at(*outer[i])
        bast.bastion(4.6,-170.,-121.+(i%3)*1.35,0.,12,SLIT,foundation=19.)
        bast.round(2.07,8,-123.,-117.,SLIT)
        if i%3:
            bast.spire(2.54,-116.7,7.6,8,False)
        else:
            bast.standard(-117.,5.2,4.3,2.45)
    for x,z,angle in [(-47.,53.,14.),(18.,55.,-16.),(52.,41.,-34.)]:
        city.at(x,z,angle).hall(18.,6.9,-130.,7.,small=True,roof=3.9)
    city.stair((-15.,68.),(-15.,49.),-130.,-114.9,6.2)
    for x in (-21.,-9.):
        city.at(x,63.).bastion(1.74,-134.,-121.,5.9,7,SLIT)
    for x,z,angle in [(-57,43,29),(-35,51,16),(2,52,-1),(27,49,-9),(55,39,-37)]:
        shoulder=city.at(x,z,angle)
        shoulder.flying(6.85,-118.6,-106.3,1.72)
        shoulder.at(-4.,0.).flying(6.2,-118.3,-107.1,1.51)


def main_college(city):
    # Lower ramparts surrounding the courtyard. The upper keep sits above a
    # second revetment. Their plans respond independently to the cliff edge.
    ward=[(-74,7),(-67,32),(-49,47),(-22,51),(12,50),(42,45),(65,29),
          (76,5),(70,-16),(48,-36),(12,-46),(-32,-45),(-59,-30)]
    city.prism(ward,-167.,-115.,VAULT,taper=.976)
    city.curtain(ward,-138.,-106.2,width=3.4,banner=True,vaulted=True,
                 towers=[(4.85,5.,12.),(4.,3.,0.),(4.6,5.,0.),(5.3,6.4,11.2),(4.,4.,0.)])
    upper=[(-57,8),(-29,18),(-.5,19),(34,12),(60,1),(56,-20),(32,-32),
           (1,-39),(-36,-35),(-57,-18)]
    city.prism(upper,-122.,-91.,STONE,taper=.978)
    city.curtain(upper,-118.,-87.,width=2.4,vaulted=True,banner=True,
                 towers=[(4.2,9.,9.4),(3.,4.,0.),(3.4,2.,0.),(4.3,8.,13.),(3.2,6.,0.)])
    # Central nave and the tall octagonal lantern.
    city.at(-3.,-13.).hall(61.,17.5,-91.,22.,chapel=True,roof=14.4,hips=.035,chimneys=False)
    city.at(-8.,-14.,90).hall(47.,16.,-91.,21.,chapel=True,roof=14.,hips=.058,chimneys=False)
    great_spire(city.at(-9.,-12.),-89.6)
    city.at(-40.5,-16.).bastion(8.3,-91.,-50.,30.,16,CHAPEL,grand=True)
    armoury(city.at(-44.,.5,8.),-92.)
    city.at(29.,-16.).bastion(6.1,-92.,-57.3,19.,12,WINDOW,grand=True)
    city.at(44.,-8.).hall(12.,14.,-91.,20.,roof=10.6)
    march_tower(city.at(44.,-11.),-82.)
    city.at(14.2,6.3).hall(20.7,8.7,-91.,14.6)
    city.at(-25.,7.8).hall(13.2,9.6,-91.,11.4)
    city.at(-22.,-26.).bastion(4.6,-91.,-46.,22.,12,CHAPEL)
    city.at(9.,-24.).bastion(4.18,-91.,-41.2,18.,10,SLIT)
    city.at(-61.,-13.).bastion(5.8,-108.,-67.,0.,12,SLIT,grand=True)
    city.at(-65.,-11.).standard(-67.,8.6,5.8,2.6)
    city.at(24.,-32.).hall(22.,8.,-91.,9.6)
    city.at(-30.,-23.).bastion(3.52,-91.,-39.,16.,10,SLIT)
    city.at(-36.,-26.).bastion(2.17,-91.,-54.,12.,8,SLIT)
    city.at(-18.,8.).bastion(2.4,-91.,-59.,12.7,8,SLIT)
    city.at(1.8,5.5).bastion(2.28,-91.,-60.,10.8,8,SLIT)
    city.at(37.,-24.).bastion(2.7,-91.,-54.,16.6,8,SLIT)
    city.at(54.,-19.).bastion(3.57,-94.,-69.,11.8,10,SLIT)
    for x in (-30.,-25.,-20.,4.,9.,14.,19.,23.):
        city.at(x,-4.1).flying(7.7,-78.5,-67.,1.42)
    for x in (-17.5,1.7):
        city.at(x,13.).block(3.4,3.6,-90.,-73.,SLIT)
        city.at(x,13.).spire(2.8,-72.9,10.5,8,False)
    # The lower courtyard, wing dormitories and gate.
    for x,z,w,d,a,h in [(-50,28,17,10,27,13),(-24,26,18,9,11,12),
                        (18,24,25,9,-8,8),(46,21,21,10,-23,12),(6,43,18,7,1,6),
                        (31,40,17,7,-9,8),(-39,42,13,7,21,8),(61,8,13,8,-68,11)]:
        city.at(x,z,a).hall(w,d,-115.,h,small=h<9.)
    gate=city.at(-15.,49.,-2.)
    gate.block(19.,10.,-136.,-104.,STONE)
    gate.block(19.,10.,-104.,-98.,WINDOW)
    gate.panel(0.,5.11,-115.1,9.5,13.2,GATE)
    gate.hip(20.6,11.4,-98.,8.8)
    for x in (-8.,8.):
        gate.at(x,2.7).bastion(3.6,-127.,-93.1,11.8,10,SLIT)
    city.at(-55.,19.,26.).hall(18.,9.,-107.,16.,chapel=True)
    city.at(59.,-23.,-40.).hall(15.,8.,-107.,17.)
    city.at(36.,28.,-16.).bastion(3.27,-117.,-90.2,12.1,9,SLIT)
    city.at(-36.,28.,21.).bastion(4.24,-117.,-91.6,0.,9,SLIT)
    city.at(-36.,28.,8.).standard(-91.6,6.6,5.4,2.1)
    city.at(62.,-3.,-12.).bastion(3.2,-117.,-83.,0.,11,SLIT)
    city.stair((-9.,36.),(31.,20.),-114.2,-91.1,4.63)
    lower_ward(city)
    for x,z in [(-61,29),(46,36),(60,-12),(-27,32),(22,38)]:
        city.at(x,z).standard(-115.,16.5,4.9,2.4)
    # The western march, crossing the great gulf in two levels.
    city.viaduct((-57.,35.),(-145.,66.),-114.,4,width=6.8,height=169.,pier=2.9)
    city.viaduct((60.,-5.),(211.,2.),-100.,6,width=7.8,height=186.,pier=3.8)
    city.viaduct((13.,-37.),(37.,-247.),-108.,8,width=5.8,height=180.,pier=3.2)
    for x,z,y,h in [(-76.,42.,-114.,17.),(78.,-4.,-100.,22.),(189.,1.,-100.,14.)]:
        tower=city.at(x,z)
        tower.block(13.,10.,y-12.,y+9.7,STONE)
        tower.block(13.,10.,y+9.7,y+h,WINDOW)
        tower.panel(0.,5.2,y,7.5,9.8,GATE)
        tower.hip(14.,11.,y+h,7.5)
        tower.cornice(14.2,11.2,y+h-.42)
        for side in (-1,1):
            tower.at(5.6*side,4.1).bastion(1.48,y-12.,y+h+1.5,6.8,6,SLIT)


def upper_guard(frame,y,watch=True):
    # Independently rotated outer keeps and lookout towers.
    plan=[(-26,4),(-11,15),(13,13),(25,1),(19,-16),(-13,-18),(-26,-8)]
    frame.prism(plan,-281.,y,VAULT,taper=.973)
    frame.curtain(plan,y-6.,y+4.7,width=1.82,crenels=True)
    frame.at(-8.,-4.).hall(20.,9.,y,12.8)
    frame.at(-18.,6.).bastion(4.3,y-25.,y+15.1,11.4,10,SLIT)
    frame.at(11.,-7.).bastion(6.2,y-13.,y+24.,17.6 if watch else 0.,12,SLIT,grand=True)
    frame.at(14.,11.).bastion(3.2,y-8.,y+10.,0.,8,SLIT)
    frame.at(1.,7.).hall(10.,6.,y,7.,small=True)
    for x,z in [(-24,-7),(21,-13),(-10,13)]:
        turret=frame.at(x,z)
        turret.bastion(2.27,y-17.,y+10.,7.8,7,SLIT)
    frame.at(-6.,-13.).bastion(3.13,y-5.,y+19.,10.,8,SLIT)
    frame.at(-16.,9.).standard(y+12.6,7.,5.61,3.1)


def sluice(site,y):
    # A masonry headrace and arch where the water emerges from the rock.
    for x in (-5.65,5.65):
        site.at(x,-7.).block(2.8,15.6,y-14.,y+2.24,VAULT)
        site.at(x,-7.).cornice(3.,15.8,y+2.24,.48)
    site.at(0.,-10.8).block(16.2,7.5,y-4.,y+9.91,STONE)
    site.panel(0.,-6.98,y,10.,8.65,GATE)
    site.at(0.,-10.8).hip(17.,8.2,y+9.94,5.24)
    for x in (-7.2,7.2):
        site.at(x,-9.5).bastion(2.4,y-9.,y+12.,6.8,8,SLIT)


def wards():
    rng.seed(72351)
    central=Model()
    main_college(Frame(central,175.,-220.,radians(20.)))
    lower=Model()
    upper_guard(Frame(lower,30.,-209.,radians(-15.)),-115.)
    upper_guard(Frame(lower,376.,-140.,radians(53.)),-99.,False)
    upper_guard(Frame(lower,295.,-440.,radians(23.)),-108.,False)
    lower_pass=Frame(lower,0.,0.)
    lower_pass.viaduct((21.,-218.),(-18.,-365.),-115.,6,width=4.6,height=159.,pier=2.7)
    march_tower(Frame(lower,-18.,-365.,radians(34.)),-85.)
    Frame(lower,-18.,-365.).round(12.,12,-227.,-85.,VAULT)
    sluice(Frame(lower,44.,-169.,radians(-10.)),-114.)
    sluice(Frame(lower,326.,-218.,radians(50.)),-84.)
    south=Model()
    upper_guard(Frame(south,140.,332.,radians(152.)),-107.)
    upper_guard(Frame(south,290.,186.,radians(120.)),-149.,False)
    Frame(south,0.,0.).viaduct((161.,333.),(279.,192.),-108.,8,width=6.4,height=178.)
    Frame(south,270.,207.).bastion(5.21,-169.,-91.,16.,12,SLIT)
    gate=Frame(south,279.,192.,radians(40.))
    gate.block(17.,14.,-226.,-108.,VAULT)
    gate.block(17.,14.,-108.,-92.,SLIT)
    gate.hip(17.7,14.7,-92.,8.6)
    gate.panel(0.,7.28,-108.,8.,11.,GATE)
    gate.at(-8.6,-5.2).bastion(3.23,-165.,-87.,13.,10)
    gate.at(8.6,-5.2).bastion(3.23,-165.,-90.,0.,10)
    sluice(Frame(south,146.,295.,radians(176.)),-117.)
    return {'Academy':central,'Outer wards':lower,'Southern March':south}


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--samples',type=int,default=24)
    args=parser.parse_args()
    write(PUBLIC/'academy.bin',wards(),args.samples)
