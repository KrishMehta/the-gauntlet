"""A small groom system. Meridians flow over the scalp into a tied plait.
Broad locks give a continuous silhouette while alpha ribbons break the edge."""
import numpy as np
from mesh import PI, TAU, V, X, Y, Z, axis_frame, curve, ease, mag, mix, perp, tint, unit
from rig import TAIL, chain_weights
from scipy.spatial import cKDTree

def uv_hair(u,v,card=0):
    left,width=[(.004,.367),(.379,.18),(.566,.18),(.754,.242)][card]
    return np.stack([left+u*width,.004+v*.992],axis=-1)

class Groom:
    def __init__(self,m,f):
        self.m=m
        self.index=f.index
        self.rng=np.random.default_rng(37012+f.index)
        self.tint=['663729','2a221e','34272a','795439','442a22','29201d'][self.index]
        top=f.points[:13370,1].max()
        eye=f.joints['eye.R'][0][1]
        self.center=V([0.,eye+.012,-.039 if f.male else -.038])
        cut=f.points[:13370]
        temple=cut[(cut[:,1]>eye+.012)&(cut[:,1]<eye+.05)&(cut[:,2]<-.018)&(cut[:,2]>-.102)]
        width=np.clip(np.max(abs(temple[:,0])),.072,.083)
        self.radius=V([width+.002,top-self.center[1]+.001,.109 if f.male else .098])
        # Fit a smooth spherical radial field to each skull. The hairline
        # follows its wearer around the temple, ear and back of the neck.
        sample=(cut-self.center)/self.radius
        sample=sample[(mag(sample)>.68)&(mag(sample)<1.34)]
        self.shell=cKDTree(unit(sample))
        self.radial=mag(sample)
        self.target=unit(V([.02,.31,1.]))
        self.color=tint(self.tint)
        self.m.layer='Hair'

    def path(self,a,t,off=0.,tight=0.):
        # Front widow's peak, short temple points, an opening for each ear
        # and a soft V-shape at the nape.
        a,t=np.broadcast_arrays(a,t)
        theta=abs((a+PI)%TAU-PI)
        cut=np.interp(theta,[0,.14,.42,.66,.81,.98,1.085,1.145,1.24,1.47,1.63,1.78,1.94,2.25,2.76,PI],
                      [1.15,1.078,1.076,1.139,1.242,1.264,1.527,1.835,1.58,1.446,1.536,1.91,2.176,2.254,2.393,2.46])
        cut+=.011*np.sin(7*a)+.010*np.sin(17*a)+.005*np.sin(a*37)
        cut-=.033*np.exp(-(theta/.12)**2)
        cut=mix(cut,1.103+1.315*(theta/PI)**1.25,ease(.064,.48,t))
        x=np.sin(cut)*np.sin(a)
        z=-np.sin(cut)*np.cos(a)
        start=np.stack([x,np.cos(cut),z],axis=-1)
        arc=np.arccos(np.clip(start@self.target,-.99999,.99999))
        direction=unit(start*np.sin((1-t)*arc)[...,None]+self.target*np.sin(t*arc)[...,None])
        # The head narrows behind the ears. Seat the roots into that contour.
        back=ease(.08,.92,direction[...,2])*ease(-.12,-.85,direction[...,1])
        lift=.0026+.0062*np.maximum(0,np.sin(PI*t))**.75-.010*back
        lift+=.0014*np.sin(23*a+.95*np.sin(4*t))*(1-t)
        lift+=.003*ease(-.46,-.90,direction[...,2])*(1-t)**2
        lift+=.004*ease(.18,.85,direction[...,2])
        lift+=off-.002*tight
        near=ease(.225,.0,t)
        d,i=self.shell.query(direction,k=9)
        blend=np.exp(-d**2/.013)
        distance=(self.radial[i]*blend).sum(-1)/np.maximum(blend.sum(-1),1e-5)
        radius=mix(1.,np.clip(distance,.81,1.18),near)
        lift+=near*(.00135+off-lift)
        return self.center+direction*(self.radius*radius[...,None]+lift[...,None]),direction

    def edge(self):
        # Short irregular roots cross the join to the scalp. Several longer
        # flyaways follow each temple, breaking the rim at glancing angles.
        rng=self.rng
        for k in range(124):
            a=TAU*(k+rng.uniform(-.47,.47))/124
            t=np.linspace(0,1,7)
            curl=rng.uniform(-.07,.07)
            v=mix(-rng.uniform(.002,.013),rng.uniform(.049,.122),t)
            center,n=self.path(a+curl*np.sin(PI*t),v)
            center+=n*(.0014*np.sin(PI*t)-.0014*(1-t)**6)[:,None]
            width=rng.uniform(.0034,.0071)*(.48+.52*t)
            color=self.color*rng.uniform(.72,1.22)
            self.card(center[::-1],n[::-1],width[::-1],color,band=1)
        for s in (-1,1):
            for k in range(9):
                t=np.linspace(0,1,10)
                root=s*rng.uniform(.66,1.025)
                p,n=self.path(root+s*t*rng.uniform(.027,.156),.073-.108*t)
                sweep=rng.uniform(.004,.019)*np.sin(t*PI)
                p+=n*(sweep*.31)[:,None]
                p[:,1]-=t**1.7*rng.uniform(.003,.018)
                self.card(p,n,rng.uniform(.00094,.0022)*(1-.64*t),self.color*rng.uniform(.84,1.16))

    def crown(self):
        u,v=np.meshgrid(np.linspace(0,1,108),np.r_[0,.014,.032,np.linspace(.059,.998,17)])
        a=TAU*u
        p,n=self.path(a,v)
        # Turn the perimeter into the scalp so even head turns and grazing
        # close-ups reveal small rooted strands rather than a raised edge.
        p[0]-=.004*n[0]
        cols=self.color* (.57+.39*np.sin(PI*v)+.08*np.cos(a*17))[...,None]
        self.m.grid(p,'Head',cols,flip=True,closed=True,uv=uv_hair(u,v))
        # Individual gathered locks sweep to the tie. Their varying width,
        # offset and direction keep the silhouette soft under a rim light.
        for k in range(36):
            start=(k+self.rng.uniform(-.4,.4))*TAU/36
            width=self.rng.uniform(.089,.198)
            phase=self.rng.uniform(0,TAU)
            u,v=np.meshgrid(np.linspace(0,1,5),np.r_[0,.017,.043,np.linspace(.08,.965,16)])
            a=start+(u-.5)*width*(1.12+.94*ease(.02,.23,v))+.054*np.sin(v*4+phase)
            raise_by=(.0005+.0042*np.sin(PI*u)+.0016*np.sin(5*v+phase))*ease(.015,.14,v)
            p,n=self.path(a,v,raise_by)
            p-=.003*n*ease(.09,.017,v)[...,None]
            p[:,[0,-1]]-=n[:,[0,-1]]*.0019
            c=self.color*self.rng.uniform(.69,1.26)*(.66+.34*np.sin(PI*u))[...,None]
            self.m.grid(p,'Head',c,flip=True,uv=uv_hair(u*.21+.03*(k%16),v))
        for k in range(48):
            start=(k+self.rng.uniform(-.5,.5))*TAU/48
            t=np.linspace(0,1,10)
            center,n=self.path(start+.069*np.sin(4*t+k),t*.74,.005+.0016*np.cos(k*4+t*6))
            center[:2]-=n[:2]*np.array([.009,.002])[:,None]
            self.card(center,n,.0085*(1-.5*t),self.color*self.rng.uniform(.86,1.4))

    def card(self,p,n,width,color,weights='Head',band=1):
        n=np.broadcast_to(n,p.shape)
        along=unit(np.gradient(p,axis=0))
        a=unit(np.cross(along,n))
        t=np.linspace(0,1,len(p))
        u,v=np.meshgrid(np.linspace(0,1,3),t)
        w=np.broadcast_to(width,(len(p),))
        ridge=np.minimum(.0014,w*.18)
        patch=p[:,None,:]+a[:,None,:]*(w[:,None]*(2*u-1))[...,None]+n[:,None,:]*(ridge[:,None]*np.sin(PI*u))[...,None]
        self.m.grid(patch,weights,color,uv=uv_hair(u,v,band))

    def lock(self,p,width,depth,normal,color,weights='Head',facets=6,tex=.43):
        d=unit(np.gradient(p,axis=0))
        z=perp(d,V(normal))
        x=np.cross(d,z)
        u,v=np.meshgrid(np.linspace(0,1,facets+1),np.linspace(0,1,len(p)))
        theta=u*TAU
        w=np.broadcast_to(width,(len(p),))
        h=np.broadcast_to(depth,(len(p),))
        patch=p[:,None,:]+x[:,None,:]*(w[:,None]*np.sin(theta))[...,None]+z[:,None,:]*(h[:,None]*np.cos(theta))[...,None]
        self.m.grid(patch,weights,color,uv=uv_hair(u*tex+.36,v),closed=True)

    def fringe(self,short=False):
        for s in (-1,1):
            for k in range(6 if not short else 3):
                a=s*(.75+.079*k)
                start,n=self.path(a,.064)
                tipy=1.586+.012*k+(.045 if short else 0)
                controls=[start,start+V([s*.010,-.006,-.005]),V([s*.068,1.671,-.106+.008*k]),
                          V([s*(.075+.003*k),1.636+.008*k,-.094+.009*k]),
                          V([s*(.066+.005*k),tipy+.018,-.090+.011*k]),V([s*.071,tipy,-.096+.012*k])]
                t=np.linspace(0,1,14)
                p=curve(controls,t)
                p[:,0]+=.0025*s*np.sin(7*t+k)
                normal=unit(p-self.center)
                width=(.0032-.00045*k)*(1.-t**2.64)
                if k==1 or k==3:self.lock(p,width*.63,width*.38,normal,self.color*.82,tex=.24,facets=4)
                self.card(p+.0012*normal,normal,width*1.83,self.color*1.12)
                if k<3:
                    p[:,0]+=s*.004*np.sin(t*6.13+k)
                    self.card(p+.0013*normal,normal,width*.93,self.color*1.42,band=2)

    def braid(self):
        controls=[V([0,1.682,.056]),V([-.004,1.684,.096]),V([-.012,1.637,.119]),
                  V([-.026,1.555,.139]),V([-.044,1.474,.158]),V([-.052,1.400,.173]),
                  V([-.040,1.327,.180]),V([-.028,1.273,.184])]
        def weights(p):
            t=np.interp(p[:,1],V([v[1] for v in TAIL])[::-1],[4.,3.,2.,1.,0.])
            return chain_weights('Tail',t,5)
        t=np.linspace(0,1,121)
        center=curve(controls,t)
        direction=unit(np.gradient(center,axis=0))
        x=perp(direction,X)
        z=np.cross(direction,x)
        for i in range(3):
            a=t*TAU*3.84+i*TAU/3
            diameter=(.0245-.011*t)*(.36+.64*ease(0,.12,t))*(1-.69*ease(.88,1,t))
            offset=x*(diameter*np.sin(a))[:,None]+z*(.53*diameter*np.sin(2*a))[:,None]
            p=center+offset
            color=self.color*[.75,.96,1.14][i]
            self.lock(p,diameter*.67,diameter*.63,z,color,weights,8)
            for k in range(3):
                t0=12+k*33
                q=p[t0:t0+38].copy()
                n=z[t0:t0+38]*.8+(i-1)*X*.5
                q+=unit(n)*diameter[t0:t0+38,None]*.65
                self.card(q,n,.012,color*1.32,weights)
            for k in range(9):
                start=self.rng.integers(8,93)
                points=p[start:start+26]
                t2=np.linspace(0,1,len(points))
                side_angle=self.rng.uniform(-2.55,2.55)
                n=x[start:start+26]*np.sin(side_angle)+z[start:start+26]*np.cos(side_angle)
                r=diameter[start:start+26]*(.54+.42*np.sin(t2*PI))
                self.card(points+n*r[:,None],n,.004*(1.-t2*.83),color*1.42,weights,band=2)
        for t0,r,clr in [(.12,.028,'362521'),(.13,.029,'9a7649'),(.91,.016,'392727'),(.935,.015,'c69954')]:
            d=unit(curve(controls,t0+.002)-curve(controls,t0-.002))
            axis=axis_frame([0.,0.,0.],d,X)
            profile=V([[-.006,r,r],[-.004,r+.001,r+.001],[.002,r+.001,r+.001],[.005,r,r]])
            self.m.loft(profile,weights,clr,n=12,frame=axis,offset=curve(controls,t0),uv=uv_hair(*np.meshgrid(np.linspace(0,1,13),np.linspace(0,1,4))))
        for k in range(9):
            t=np.linspace(0,1,12)
            tip=curve(controls,.935)+V([.021*np.sin(3*k),-.078+.015*np.cos(2*k),.026*np.cos(3*k)])
            q=curve([curve(controls,.923),curve(controls,.958)+X*np.sin(4*k)*.011,tip+Y*.035,tip],t)
            q[:,0]+=.006*np.sin(PI*t+k)
            self.card(q,unit(np.broadcast_to(V([np.sin(k),0.,np.cos(k)]),q.shape)),.018*(1-.8*t),self.color*self.rng.uniform(.72,1.2),weights)

    def close_crop(self,waves=False):
        self.target=unit(V([.08,1.,.11]))
        rng=self.rng
        def tuft(a,t):
            p,n=self.path(a,t,tight=.6)
            broad=.002+(.022 if waves else .019)*ease(.067,.55,t)
            surface=(.0025*np.sin(42*a+1.4*np.cos(t*26))+.0015*np.sin(a*25+t*34)+.0014*np.sin(a*15-t*52))*(1-t)**.53
            if not waves:
                x,y,z=np.moveaxis(n,-1,0)
                surface+=.0021*(np.sin(41*x+18*y+5*np.cos(23*z))+
                      np.sin(37*y+48*z+3*np.sin(29*x))+np.cos(42*x+33*z-19*y))*ease(.02,.28,t)
            return p+n*(broad+surface)[...,None],n
        u,v=np.meshgrid(np.linspace(0,1,112),np.r_[0,.019,np.linspace(.045,.998,25)])
        a=TAU*u
        p,n=tuft(a,v)
        p[0]-=.007*n[0]
        intensity=.66+.24*v+np.sin(23*a+3*v)*.093
        self.m.grid(p,'Head',self.color*intensity[...,None],flip=True,closed=True,uv=uv_hair(u,v,0 if waves else 3))
        if waves:
            for k in range(59):
                a=TAU*((k+.43)*.6180339%1)
                t=np.linspace(0,1,16)
                turn=rng.uniform(.15,.39)
                v=mix(rng.uniform(.019,.31),.98,t)
                p,n=tuft(a+turn*np.sin(PI*t)+.03*np.sin(k+7*t),v)
                arch=np.sin(PI*t)
                p+=n*(-.011+.015*arch**.67+.0025*np.sin(t*PI*3.+a))[:,None]
                color=self.color*rng.uniform(.66,1.23)
                self.lock(p,.0005+.0095*arch,.0015+.0038*arch,n,color,facets=5)
                self.card(p[::-1]+n[::-1]*.004,n[::-1],.008*arch,color*1.22)
            # Loose wave across the forehead, swept to one side.
            for k in range(14):
                t=np.linspace(0,1,13)
                q=k/13
                p=curve([[-.059,1.687,-.086+.037*q],[-.043,1.714,-.134+.043*q],
                       [.005,1.738,-.143+.043*q],[.053,1.720,-.114+.041*q],
                       [.062,1.690,-.079+.018*q]],t)
                p[:,1]+=.034*q+.007*np.sin(k*.63+t*6)
                p[:,0]+=.005*np.cos(4*t+1.28*k)
                p[:,2]+=.004*np.sin(7*t+.42*k)
                n=unit(p-self.center)
                color=self.color*rng.uniform(.71,1.23)
                self.lock(p,.002+.007*np.sin(t*PI),.003+.004*np.sin(PI*t),n,color,facets=6)
                self.card(p+n*.006,n,.010*(1-t**3),color*1.07)
        else:
            # Tight curls taper toward the sides of the cropped hairstyle.
            for k in range(418):
                a=k*2.399963
                t=np.linspace(0,1,7)
                y0=.022+.961*(1.-(1.-k/417.)**.677)
                center,n=tuft(a,V(y0))
                x=perp(n,X if abs(n[0])<.9 else Y)
                z=np.cross(n,x)
                width=(.0025+.0035*ease(.045,.34,y0))*rng.uniform(.76,1.22)
                arc=t*TAU*rng.uniform(.31,.75)+.35*k
                p=center+width*(x*np.cos(arc)[:,None]+z*np.sin(arc)[:,None]+n*(1.06*np.sin(t*PI)-.66)[:,None])
                r=width*(.22+.47*np.sin(t*PI))
                color=self.color*rng.uniform(.68,1.20)
                if k%3!=0:self.lock(p,r,r,n,color,facets=4,tex=.29)
                self.card(p+n*.003,n,r*2.1,color*1.21,band=2)

    def knot(self):
        self.target=unit(V([.04,.78,.71]))
        self.crown()
        self.fringe()
        center=self.center+self.target*.126+Y*.011
        u=perp(self.target,X)
        v=np.cross(self.target,u)
        for k in range(13):
            t=np.linspace(0,1,30)
            a=t*TAU+.48*k
            r=.037+.008*np.cos(k*2+t*TAU*2.3)
            h=.017*np.sin(k*2.1+t*TAU)+.006*np.cos(3*a)
            p=center+u*(r*np.cos(a))[:,None]+v*(r*np.sin(a))[:,None]+self.target*h[:,None]
            n=unit(p-center)
            color=self.color*self.rng.uniform(.56,1.19)
            self.lock(p,.012,.011,n,color)
            self.card(p+n*.009,n,.012,color*1.14)
        # A slim crossed fastening from the academy metalwork.
        for s in (-1,1):
            d=unit(V([s*.91,.43,-.13]))
            profile=[[-.073,.0005,.0005],[-.038,.0026,.0026],[.053,.0032,.0032],[.058,.0051,.0051],[.063,.0038,.0038],[.070,.0052,.0052],[.083,.0004,.0004]]
            self.m.loft(profile,'Head','dab575',n=7,frame=axis_frame([0.,0.,0.],d,Y),offset=center+self.target*.016,uv=uv_hair(*np.meshgrid(np.linspace(0,1,8),np.linspace(0,1,len(profile)))))

    def plaits(self):
        self.target=unit(V([0.,.56,1.]))
        self.crown()
        for k in range(18):
            a=TAU*k/18
            t=np.linspace(0,1,33)
            p,n=self.path(a+.035*np.sin(6*t),t,.004*np.sin(t*PI))
            width=.004+.005*np.sin(PI*t)
            for j in (-1,1):
                d=perp(n,V([np.cos(a),.15,np.sin(a)]))
                q=p+d*(j*.45*width*np.sin(23*PI*t))[:,None]+n*(width*(.48+j*.19*np.cos(t*23*PI)))[:,None]
                self.lock(q,width*.52,width*.52,n,self.color*(1+j*.16),facets=4,tex=.25)
        center=self.center+self.target*.104
        def weights(p):
            return chain_weights('Tail',np.interp(p[:,1],[1.33,1.427,1.505,1.60,1.675],[4,3,2,1,0]),5)
        for k in range(11):
            a=k*2.399963
            t=np.linspace(0,1,45)
            z=.022*np.sin(a)
            x=.091*np.cos(a)
            p=curve([center,center+V([x*.23,.018,.035]),center+V([x*.62,-.015,.065+z]),
                     V([x*.91,1.564,.143+z]),V([x,1.458,.156+z]),V([x*.67,1.393+.053*np.cos(a),.172+z])],t)
            for j in (-1,1):
                q=p+X*(j*.006*np.sin(21*PI*t))[:,None]+Z*(j*.006*np.cos(21*PI*t))[:,None]
                r=.0075*(1-.46*t)
                self.lock(q,r,r,Z,self.color*self.rng.uniform(.64,1.27),weights,facets=4,tex=.28)
            if k%3!=0:
                i=34+k%7
                axis=axis_frame(p[i-1],p[i],X)
                profile=V([[-.008,.011,.011],[-.007,.012,.012],[.006,.012,.012],[.007,.011,.011]])
                self.m.loft(profile,weights,'d2ad72',n=7,frame=axis,offset=p[i],uv=uv_hair(*np.meshgrid(np.linspace(0,1,8),np.linspace(0,1,len(profile)))))

    def queue(self):
        self.target=unit(V([0.,.17,1.]))
        self.crown()
        self.fringe(short=True)
        def weights(p):
            return chain_weights('Tail',np.interp(p[:,1],[1.33,1.427,1.505,1.60,1.675],[4,3,2,1,0]),5)
        center=self.center+self.target*.104
        for i in range(18):
            a=i*2.399963
            x=.034*np.cos(a)
            z=.025*np.sin(a)
            t=np.linspace(0,1,18)
            p=curve([center+V([x*.68,0.,0.]),center+V([x*.51,0.,.038]),
                     V([x,1.621,.120+z]),V([x*1.26,1.561,.134+z]),
                     V([x*.94,1.484,.158+z]),V([x*1.29,1.419+.041*np.sin(a),.169+z])],t)
            p[:,0]+=.009*t*np.sin(8*t+a)
            width=.014*(1-.96*t**3)
            n=unit(np.broadcast_to(V([x,0,z]),p.shape))
            clr=self.color*self.rng.uniform(.75,1.36)
            self.lock(p,width,width*.82,n,clr,weights,5)
            self.card(p+n*.006,n,.018*(1-.56*t),clr*1.2,weights)
        axis=axis_frame([0.,0.,0.],Z,X)
        self.m.loft([[-.01,.031,.029],[0,.031,.030],[.008,.028,.028]],'Tail0','704734',n=12,frame=axis,offset=center+Z*.021,uv=uv_hair(*np.meshgrid(np.linspace(0,1,13),np.linspace(0,1,3))))


def groom(m,face):
    g=Groom(m,face)
    match face.index:
        case 0:
            g.crown()
            g.fringe()
            g.braid()
        case 1:g.close_crop()
        case 2:g.knot()
        case 3:g.close_crop(waves=True)
        case 4:g.plaits()
        case 5:g.queue()
    g.edge()
    roughness=[.60,.78,.634,.689,.72,.66][face.index]
    return {'Hair':dict(map='groom.webp',normal='groom-n.webp',rough=roughness,scale=1.05,double=True,alpha=.34)}
