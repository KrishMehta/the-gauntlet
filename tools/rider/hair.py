"""Offline hair modelling for the eleven supplied portraits.

Paths and guides are in the neutral head frame. Scalp geometry follows each
individual skull. All fibres and plaits use the same hair atlas and material.
"""
import numpy as np
from mesh import PI, TAU, V, X, Y, Z, curve, ease, mag, mix, perp, tint, unit
from scipy.spatial import cKDTree

# Pigment and roughness, in rider order.
FINISH = [
    ('463127', .62), ('231a18', .72), ('2c201b', .65), ('62422c', .65),
    ('92785d', .72), ('493326', .66), ('3a2b28', .66), ('261c18', .67),
    ('1e1a1d', .63), ('2f211b', .67), ('c5a372', .66),
]

def uv_hair(u,v,card=0):
    left,width=[(.004,.367),(.379,.18),(.566,.18),(.754,.242)][card]
    return np.stack([left+u*width,.004+v*.992],axis=-1)

class Groom:
    def __init__(self,m,f):
        self.m=m
        self.index=f.index
        self.rng=np.random.default_rng(37012+f.index)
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
        self.color=tint(FINISH[self.index][0])
        self.m.layer='Hair'

    def path(self,a,t,off=0.,tight=0.):
        # Front widow's peak, short temple points, an opening for each ear
        # and a soft V-shape at the nape.
        a,t=np.broadcast_arrays(a,t)
        theta=abs((a+PI)%TAU-PI)
        cut=np.interp(theta,[0,.14,.42,.66,.81,.98,1.073,1.165,1.264,1.47,1.63,1.78,1.94,2.25,2.76,PI],
                      [1.15,1.078,1.076,1.139,1.242,1.264,1.568,1.718,1.69,1.564,1.575,1.91,2.176,2.254,2.393,2.46])
        cut+=.011*np.sin(7*a)+.010*np.sin(17*a)+.005*np.sin(a*37)
        cut-=.033*np.exp(-(theta/.12)**2)
        cut-=.047*ease(2.53,PI,theta)
        if self.index in (4,5,6,9,10):
            cut-=.086*ease(1.68,2.47,theta)+.021*ease(2.77,PI,theta)
            cut-=.039*np.exp(-((theta-1.168)/.098)**2)
        cut=mix(cut,1.103+1.269*(theta/PI)**1.25,ease(.064,.48,t))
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
        near=ease(.222,.004,t)
        d,i=self.shell.query(direction,k=9)
        blend=np.exp(-d**2/.013)
        distance=(self.radial[i]*blend).sum(-1)/np.maximum(blend.sum(-1),1e-5)
        radius=mix(1.,np.clip(distance,.81,1.18),near)
        lift+=near*(.00185+off-lift)
        return self.center+direction*(self.radius*radius[...,None]+lift[...,None]),direction

    def edge(self):
        # Short irregular roots cross the join to the scalp. Several longer
        # flyaways follow each temple, breaking the rim at glancing angles.
        rng=self.rng
        for k in range(106):
            a=TAU*(k+rng.uniform(-.47,.47))/106
            t=np.linspace(0,1,7)
            curl=rng.uniform(-.07,.07)
            v=mix(-rng.uniform(.002,.013),rng.uniform(.049,.122),t)
            center,n=self.path(a+curl*np.sin(PI*t),v,tight=.21 if self.index==0 else 1.47)
            center+=n*(.00035*np.sin(PI*t)-.0018*(1-t)**6)[:,None]
            width=rng.uniform(.0021,.0042)*(.42+.58*t)
            color=self.color*rng.uniform(.72,1.22)
            self.card(center[::-1],n[::-1],width[::-1],color,band=1)
        for s in (-1,1):
            for k in range(5):
                t=np.linspace(0,1,10)
                root=s*rng.uniform(.66,1.025)
                p,n=self.path(root+s*t*rng.uniform(.027,.156),.073-.108*t)
                sweep=rng.uniform(.004,.019)*np.sin(t*PI)
                p+=n*(sweep*.31)[:,None]
                p[:,1]-=t**1.7*rng.uniform(.002,.008)
                self.strand(p,n,rng.uniform(.00045,.00089),self.color*rng.uniform(.84,1.16))

        # Break the hard line above the temple. These roots follow the
        # ear opening down toward the preauricular tuft, then taper away.
        for s in (-1,1):
            for k in range(14):
                t=np.linspace(0,1,8)
                a=.97+k*.050+rng.uniform(-.018,.018)
                theta=s*(a+.082*(1-t))
                p,n=self.path(theta,mix(.116,-rng.uniform(.006,.045),t),tight=1.04)
                p+=n*(.0012*np.sin(PI*t)-.0027*(1-t)**3)[:,None]
                p[:,1]-=t**2*rng.uniform(.001,.005)
                width=.00014+.0033*(1-t)**.65
                color=self.color*rng.uniform(.81,1.17)
                self.strand(p+n*.00055,n,.00079,color)
                if k%3==0:self.lock(p,width*.67,width*.47,n,color,facets=4,tex=.05,soft=.4)
        if self.index in (0,2,3,6,8):
            for k in range(21):
                t=np.linspace(0,1,8)
                a=rng.uniform(-1.,1.)
                p,n=self.path(a+.11*np.sin(t*PI),mix(.076,-.016,t),tight=1.)
                p+=n*(.0014*np.sin(PI*t)-.001*(1-t))[:,None]
                p[:,1]-=.002*t**2
                self.card(p,n,.0022*(1-.81*t),self.color*.94,band=2)

        # Closely spaced, fine rooted hairs between the part and each ear.
        # Use opaque tapered filaments here to avoid dotted alpha edges
        # when a single strand is just one pixel wide in the portrait.
        for s in (-1,1):
            for k in range(35):
                a=rng.uniform(.48,1.55)*s
                t=np.linspace(0,1,11)
                start=rng.uniform(.063,.16)
                turn=.15*s*np.sin(PI*t+.58*k)
                p,n=self.path(a+turn,mix(start,-.017,t),tight=1.)
                p+=n*(rng.uniform(.001,.004)*np.sin(PI*t)-.0015*(1-t)**4)[:,None]
                p[:,1]-=rng.uniform(.001,.004)*t**2
                self.strand(p,n,rng.uniform(.00036,.00076),self.color*rng.uniform(.71,1.21))

    def crown(self):
        u,v=np.meshgrid(np.linspace(0,1,94),np.r_[0,.014,.032,np.linspace(.059,.998,25)])
        a=TAU*u
        p,n=self.path(a,v)
        # Turn the perimeter into the scalp so even head turns and grazing
        # close-ups show small rooted strands.
        p[0]-=.004*n[0]
        cols=self.color* (.57+.39*np.sin(PI*v)+.08*np.cos(a*17))[...,None]
        self.m.grid(p,'Head',cols,flip=True,closed=True,uv=uv_hair(u,v))
        # Individual locks sweep to the knot. Their varying width,
        # offset and direction keep the silhouette soft under a rim light.
        for k in range(34):
            start=(k+self.rng.uniform(-.4,.4))*TAU/34
            width=self.rng.uniform(.089,.198)
            phase=self.rng.uniform(0,TAU)
            u,v=np.meshgrid(np.linspace(0,1,5),np.r_[0,.017,.043,np.linspace(.08,.968,17)])
            a=start+(u-.5)*width*(.66+1.14*ease(.02,.23,v))+.031*np.sin(v*4+phase)+.119*np.sin(v*4)
            raise_by=(.0004+.0021*np.sin(PI*u)+.0016*np.sin(5*v+phase))*ease(.015,.14,v)
            p,n=self.path(a,v,raise_by)
            p-=.0044*n*ease(.28,.031,v)[...,None]
            p[:,[0,-1]]-=n[:,[0,-1]]*.0026
            c=self.color*self.rng.uniform(.79,1.12)*(.77+.23*np.sin(PI*u))[...,None]
            self.m.grid(p,'Head',c,flip=True,uv=uv_hair(u*.105+.032*(k%16),v))
        for k in range(48):
            start=(k+self.rng.uniform(-.5,.5))*TAU/48
            t=np.linspace(0,1,10)
            center,n=self.path(start+.069*np.sin(4*t+k)+.119*np.sin(3*t),t*.74,.0017+.00097*np.cos(k*4+t*6))
            center[:2]-=n[:2]*np.array([.009,.002])[:,None]
            self.card(center,n,.0038*(1-.47*t),self.color*self.rng.uniform(.84,1.24),band=2)

    @staticmethod
    def bands(color,n):
        """Allow colour changes along a lock, such as silvered ends or dye."""
        c=tint(color)
        return np.repeat(c,n,axis=0) if c.ndim==2 else c

    def card(self,p,n,width,color,weights='Head',band=1):
        n=np.broadcast_to(n,p.shape)
        along=unit(np.gradient(p,axis=0))
        a=unit(np.cross(along,n))
        t=np.linspace(0,1,len(p))
        u,v=np.meshgrid(np.linspace(0,1,3),t)
        w=np.broadcast_to(width,(len(p),))
        ridge=np.minimum(.0014,w*.18)
        patch=p[:,None,:]+a[:,None,:]*(w[:,None]*(2*u-1))[...,None]+n[:,None,:]*(ridge[:,None]*np.sin(PI*u))[...,None]
        self.m.grid(patch,weights,self.bands(color,3),uv=uv_hair(u,v,band))

    def lock(self,p,width,depth,normal,color,weights='Head',facets=6,tex=.43,soft=.0):
        d=unit(np.gradient(p,axis=0))
        loop=mag(p[-1]-p[0])<1e-7
        if loop:d[-1]=d[0]=unit(p[1]-p[-2])
        z=perp(d,V(normal))
        x=np.cross(d,z)
        u,v=np.meshgrid(np.linspace(0,1,facets+1),np.linspace(0,1,len(p)))
        theta=u*TAU
        w=np.broadcast_to(width,(len(p),))
        h=np.broadcast_to(depth,(len(p),))
        patch=p[:,None,:]+x[:,None,:]*(w[:,None]*np.sin(theta))[...,None]+z[:,None,:]*(h[:,None]*np.cos(theta))[...,None]
        self.m.grid(patch,weights,self.bands(color,facets+1),uv=uv_hair(u*tex+.36,v),closed=True,wrap=loop)
        if soft:
            # Round a clump into its neighbours. Blending normals near
            # the roots avoids a separate specular stripe for every fibre.
            normals=self.m.meshes[self.m.layer][-1][0]['NORMAL'].reshape(patch.shape)
            normals[:]=unit(mix(normals,unit(p-self.center)[:,None,:],soft))

    def strand(self,p,n,width,color,weights='Head'):
        """Tapered filament in the opaque fibre island for the outer silhouette."""
        t=np.linspace(0,1,len(p))
        d=unit(np.gradient(p,axis=0))
        side=unit(np.cross(d,n))
        w=width*(.42*(1-t)+.76*np.sin(PI*t)**.80)+.000038
        q=side*w[:,None]
        patch=np.stack([p-q,p+q],axis=1)
        u,v=np.meshgrid([.385,.401],t)
        self.m.grid(patch,weights,self.bands(color,2),uv=uv_hair(u,v))
        normals=self.m.meshes[self.m.layer][-1][0]['NORMAL'].reshape(patch.shape)
        normals[:]=unit(mix(normals,np.broadcast_to(n,p.shape)[:,None,:],.37))

    def tuft(self,controls,spread,width,layers,steps,loose=3):
        """Nest irregular locks and fine offshoots along an artist guide."""
        rng=self.rng
        t=np.linspace(0,1,steps)
        arch=np.sin(PI*t)**.68
        for k in range(layers):
            length=rng.uniform(.74,1.025)
            p=self.center+curve(V(controls)*.001,t*length)
            n=unit(p-self.center)
            phase=rng.uniform(0,TAU)
            side=unit(np.cross(unit(np.gradient(p,axis=0)),n))
            phase2=phase+6.4*t
            p+=.001*spread*(rng.uniform(-.94,.94)*X+rng.uniform(-.93,.93)*Y+
                            rng.uniform(-.76,.76)*Z)*(.64+.36*arch)[:,None]
            p+=.001*spread*(side*(.34*np.sin(phase2)*t)[:,None]+n*(.27*np.cos(phase2))[:,None])
            p+=n*(.001*(k-layers*.5)-.004*(1-t)**4)[:,None]
            # Keep a lifted crest rooted even at the outside of the part.
            root=(p[0]-self.center)/self.radius
            excess=max(0.,mag(root)-1.015)
            p-=unit(root)*self.radius*excess*ease(.35,0,t[:,None])
            w=.001*width*rng.uniform(.68,1.13)*(.51*(1-t)+.81*arch)
            w*=1-.67*ease(.38,.93,t)
            w+=.000097
            color=self.color*rng.uniform(.77,1.24)
            self.lock(p,w,w*.71,n,color,facets=5,tex=.09,soft=.29)
            for j in range(loose):
                a=phase+TAU*j/loose
                q=p+side*(w*np.cos(a)+.0022*np.sin(a+t*7)*t)[:,None]
                q+=n*(w*(.64+.36*np.sin(a))+.0038*np.sin(.5*a+t*4)*arch)[:,None]
                q+=.009*t[:,None]**3*(X*np.sin(a)+Y*np.cos(1.31*a)+Z*np.sin(1.7*a))
                self.strand(q,n,rng.uniform(.00032,.00088),color*rng.uniform(.79,1.46))

    def loose(self,p):
        # The pivot behind the head is far from the temples. Blend gently
        # into the first link only so the roots stay planted while running.
        t=ease(self.center[1]+.038,self.center[1]-.099,p[:,1])
        amount=(.34 if self.index==6 else .23)*t
        return {'Head':1-amount, 'Tail0':amount}

    def coronet(self):
        """Violet. A continuous three-way plait pinned up over the crown."""
        self.target=unit(V([.039,.108,1.]))
        self.crown()
        rng=self.rng
        # A skewed great circle across the crown dips below the occiput.
        # Weave in the local tangent frame, compensating for skull width.
        t=np.linspace(0,TAU,193)
        n=unit(np.stack([np.sin(t),.77*np.cos(t)+.155+.035*np.sin(t),
                         -.785*np.cos(t)+.049-.069*np.sin(t)],axis=-1))
        mid=self.center+n*(self.radius+(.0152+.0015*np.sin(3*t))[:,None])
        tangent=unit(np.gradient(mid,axis=0))
        tangent[0]=tangent[-1]=unit(mid[1]-mid[-2])
        side=unit(np.cross(tangent,n))
        normal=np.cross(side,tangent)
        size=.0136+.0012*np.cos(t+.66)+.0008*np.sin(5*t)
        for j in range(3):
            # The braid lightens along its length where the ends wrap over
            # the right temple. Brown roots remain visible between the turns.
            silver=ease(-.24,.65,np.sin(t+.201+.18*(j-1))+.337*np.cos(t))
            silver*=.96+.039*np.sin(11*t+j)
            light=tint(['b7b9bc','c4c7ca','a1a4ac'][j])
            color=mix(self.color*[.85,1.16,.79][j],light,silver[:,None]**2)
            phase=6*t+TAU*j/3+.27*np.sin(3*t)
            p=mid+side*(size*np.sin(phase))[:,None]+normal*(.54*size*np.sin(2*phase))[:,None]
            self.lock(p,.71*size,.665*size,normal,color,facets=8,tex=.19)
            for k in range(25):
                u=np.arange(k*192//25,k*192//25+15)%192
                h=np.linspace(0,1,len(u))
                a=k*2.38+j
                d=normal[u]*np.sin(a)+side[u]*np.cos(a)
                q=p[u]+d*(size[u]*(.61+.22*np.sin(PI*h)))[:,None]
                self.strand(q,d,.00067,color[u]*1.1)
            for k in range(22):
                a=k*192//22
                r=np.arange(a,a+rng.integers(9,18))%192
                v=np.linspace(0,1,len(r))
                offset=rng.uniform(-1.31,1.31)
                d=normal[r]*np.cos(offset)+side[r]*np.sin(offset)
                q=p[r]+d*(size[r]*(.51+.37*np.sin(PI*v)))[:,None]
                self.strand(q,d,.00048,color[r]*rng.uniform(.8,1.24))
                self.strand(q+normal[r]*(.0045*np.sin(PI*v))[:,None],d,.00036,color[r]*1.14)
        # Tuck the gathered ends just above the low rear pass of the
        # braid. The parted strands change direction here at the pins.
        knot=self.center+V([.004,.009,.099])
        for k in range(13):
            t=np.linspace(0,1,18)
            a=t*TAU*.54+k*TAU/13
            r=.002+.021*t+.005*np.cos(k*5+a*2)
            p=knot+X*(r*np.cos(a))[:,None]+Y*(r*np.sin(a)*.78)[:,None]
            p+=Z*(.013*np.sin(t*PI)+.009*(1-t)-.002+.002*np.cos(k*.8+t*7))[:,None]
            width=.004+.005*np.sin(PI*t)
            self.lock(p,width,width*.75,Z,self.color*rng.uniform(.69,1.1),facets=5,tex=.17,soft=.31)
        for s in (-1,1):
            # A few fine loose strands follow the cheek, with shorter
            # flyaways lifting away from the nape in the slipstream.
            for k in range(11):
                q=k/10
                root,_=self.path(s*(.81+.22*q),.057)
                tip=self.center+V([s*(.077+.004*np.cos(k)),-rng.uniform(.034,.078),-.048+.046*q])
                t=np.linspace(0,1,15)
                p=curve([root,root+V([.003*s,-.009,-.001]),
                         self.center+V([s*(.064+.017*q),.003,-.067+.043*q]),
                         self.center+V([s*(.074+.019*q),-.017,-.058+.044*q]),tip],t)
                p[:,0]+=s*.0027*np.sin(t*8+1.33*k)
                p[:,2]+=.0023*np.cos(9*t+2*k)
                width=rng.uniform(.00145,.0034)*(1-.87*t**1.5)
                normal=unit(p-self.center)
                if k in (1,5):self.lock(p,width*.49,width*.35,normal,self.color,self.loose,4,.075)
                self.strand(p+.00055*normal,normal,.00041,self.color*rng.uniform(.74,1.42),self.loose)
            for k in range(14):
                t=np.linspace(0,1,19)
                p,n=self.path(s*(.71+.029*k+.05*np.sin(PI*t)),mix(.076,.04,t))
                p[:,2]+=rng.uniform(.014,.081)*t**2
                p[:,1]-=rng.uniform(.055,.103)*t
                p[:,0]+=s*(.014*np.sin(PI*t)+.005*np.sin(8*t+k)+.024*t*t)
                self.strand(p,n,.00037,self.color*rng.uniform(.82,1.25),self.loose)
            for k in range(12):
                a=s*rng.uniform(1.61,2.85)
                t=np.linspace(0,1,13)
                p,n=self.path(a+rng.uniform(.1,.36)*s*t,mix(.29,.16,t))
                p+=n*(.004+.014*np.sin(PI*t))[:,None]
                p[:,2]+=t**2*rng.uniform(.022,.069)
                p[:,1]-=t**2*rng.uniform(.008,.046)
                self.strand(p,n,.00046,self.color*rng.uniform(.8,1.7),self.loose)

    def cornrows(self):
        """Rhiannon. Distinct scalp rows continue into short free plaits."""
        rng=self.rng
        self.target=unit(V([0.,.97,.34]))
        u,v=np.meshgrid(np.linspace(0,1,102),np.r_[0,.019,np.linspace(.045,1,17)])
        p,n=self.path(TAU*u,v,tight=1.)
        p[0]-=.004*n[0]
        self.m.grid(p,'Head',self.color*.80,flip=True,closed=True,uv=uv_hair(u,v,3))

        def trailing(p):
            # The tips of each row are free to trail behind the turn.
            t=ease(1.665,1.587,p[:,1])*ease(.005,.069,p[:,2])
            bend=ease(1.629,1.534,p[:,1])
            return {'Head':1-t,'Tail0':t*(1-bend),'Tail1':t*bend*(1-bend),
                    'Tail2':t*bend*bend}

        # Start at the hairline. Fan the rows over the top and around the
        # ears, separating into two overlapping layers at the nape.
        # angle at roots, angle over ears, lateral/rear guide, exit, tip
        rows=[
            (.128,.127, .125,.797, .123,.175, .009,.101),
            (.386,.395, .358,.709, .328,.105, .028,.099),
            (.643,.667, .554,.565, .550,.071, .047,.089),
            (.867,.923, .700,.408, .718,-.008, .064,.076),
            (1.038,1.156, .808,.245, .819,-.119, .080,.058),
            (1.305,1.343, .851,.066, .886,-.239, .091,.036),
            (1.594,1.507, .826,-.135, .777,-.396, .073,.050),
            (1.863,1.999, .663,-.396, .540,-.538, .050,.067),
            (2.257,2.296, .475,-.518, .241,-.601, .018,.070),
        ]
        for s in (-1,1):
            for j,(a,b,x,y,xx,yy,w,z) in enumerate(rows):
                root,n0=self.path(s*a,.009)
                n1=V([s*np.sin(b),np.cos(b),0.])
                n2=V([s*x,y,np.sqrt(1-x*x-y*y)])
                n3=V([s*xx,yy,np.sqrt(1-xx*xx-yy*yy)])
                # Smooth guides are evaluated on the ellipsoid rather than
                # interpolating directly through the temples or ears.
                guides=([n0,unit(n0+n1),n1,n2,n3] if j<6 else
                        [n0,unit(n0+n2),n2,n3])
                t=np.linspace(0,1,65)
                n=unit(curve(guides,t))
                p=self.center+n*(self.radius+.009)
                p+=(root-p[0])*(1-ease(.0,.16,t))[:,None]
                p+=n*(-.0010*np.sin(PI*t)-.010*ease(-.11,-.60,n[:,1]))[:,None]
                # The braid falls clear of the collar, closing in on the neck
                # slightly before swinging out to the loose ends.
                tip=V([s*(w+rng.uniform(-.004,.004)),rng.uniform(1.53,1.566),z+rng.uniform(-.008,.006)])
                tip[1]+=.026*ease(.062,.093,w)
                v=np.linspace(0,1,32)
                q=curve([p[-1],p[-1]+V([s*.002,-.014,.007]),
                         mix(p[-1],tip,.51)+V([s*.003,-.004,.006]),
                         tip+V([s*.003,.018,0.]),tip],v)
                q[:,0]+=.003*np.sin(v*6+j)*v
                q[:,2]+=.004*np.cos(v*9-j)*v
                line=np.vstack([p,q[1:]])
                normals=np.vstack([n,unit(mix(n[-1],unit(V([s*w,0.,z])),v[1:,None]))])
                distance=np.r_[0,np.cumsum(mag(np.diff(line,axis=0)))]
                count=int(distance[-1]/.00375)+1
                l=np.linspace(0,distance[-1],count)
                pos=np.interp(l,distance,np.arange(len(line)))
                p=curve(line,pos/(len(line)-1))
                normal=unit(curve(normals,pos/(len(line)-1)))
                side=unit(np.cross(unit(np.gradient(p,axis=0)),normal))
                normal=unit(np.cross(side,unit(np.gradient(p,axis=0))))
                width=.00565-.00159*ease(.44,.98,l/l[-1])
                width*=.36+.64*ease(.0,.028,l)
                width*=1-.70*ease(.970,1,l/l[-1])
                width*=rng.uniform(.91,1.085)
                angle=l*TAU/.024+rng.uniform(0,TAU)
                for sign in (-1,1):
                    cross=side*(.67*width*sign*np.sin(angle))[:,None]
                    raised=normal*(.43*width*sign*np.cos(angle))[:,None]
                    color=self.color*rng.uniform(.76,1.24)
                    self.lock(p+cross+raised,.71*width,.76*width,normal,color,trailing,6,.07)
                # Fine, broken surface fibres and a small unbound tip.
                for k in range(4):
                    i=rng.integers(0,count-10)
                    t=np.linspace(0,1,10)
                    patch=slice(i,i+10)
                    d=normal[patch]*np.sin(2*k)+side[patch]*np.cos(2*k)
                    q=p[patch]+d*(width[patch]*(.78+.52*np.sin(PI*t)))[:,None]
                    self.strand(q,d,.00051,color*1.34,trailing)
                end=curve([p[-4],p[-2],p[-1]-Y*.006],np.linspace(0,1,5))
                self.card(end,normal[-1],.0048,color,trailing)

    def undercut(self):
        """Imogen. A dark close shave and an asymmetric mass of dyed waves."""
        rng=self.rng
        self.target=unit(V([.12,.89,.18]))
        u,v=np.meshgrid(np.linspace(0,1,112),np.r_[0,.013,.022,np.linspace(.042,1,19)])
        a=TAU*u
        p,n=self.path(a,v,tight=1.08)
        p[0]-=.002*n[0]
        intensity=.62+.29*ease(-.12,-.72,n[...,0])+.039*np.cos(27*a+4*v)
        self.m.grid(p,'Head',self.color*intensity[...,None],flip=True,closed=True,uv=uv_hair(u,v,3))

        # Guide cross-sections from the foremost forelock, over the ear,
        # to the nape. Wind perturbs the lengths below the cheek.
        guides=V([
          [[-34, 49,-74],[-20, 69,-85], [  8, 75,-100],[41, 55,-106],[58, 20, -98],[68,-18,-89],[76,-58,-88],[76,-85,-81]],
          [[-38, 78,-48],[-23,100,-61], [ 19,103, -72],[57, 76, -76],[79, 35, -71],[80, -9,-67],[87,-60,-62],[85,-103,-49]],
          [[-45, 82, -4],[-26,107,-17], [ 26,115, -20],[70, 85, -27],[93, 40, -21],[97, -8,-22],[103,-61,-18],[98,-103,-4]],
          [[-42, 70, 42],[-21, 94, 44], [ 25,102, 43], [67, 71, 36],[89, 32, 39],[95,-13, 36],[95,-60, 37],[92,-93, 42]],
          [[-33, 37, 73],[-19, 55, 89], [ 18, 60, 89], [50, 44, 80],[71, 15, 69],[80,-13, 67],[83,-53, 65],[80,-82, 63]],
          [[-23, 13, 87],[-16, 21, 99], [ 13, 21,104], [35, 14, 94],[42, -4, 92],[49,-29, 86],[61,-57, 79],[64,-72, 78]],
        ])*.001
        for k in range(61):
            u=np.clip((k+rng.uniform(-.55,.55))/60,0,1)
            t=np.linspace(0,1,25)
            length=rng.uniform(.70,1.067)
            p=self.center+curve(curve(guides,u),t*length)
            p+=(unit(p-self.center)*.0041+(Y*.003-X*.003))*ease(.45,.15,t[:,None])
            d=unit(p-self.center)
            d[:,1]*=1-ease(.38,.67,t)
            d=unit(d)
            phase=rng.uniform(0,TAU)
            height=rng.uniform(-.008,.009)
            p+=d*((height+.0032*np.sin(10*t+phase))*ease(.02,.36,t))[:,None]
            p[:,0]+=.008*np.sin(17*t+phase)*t
            p[:,2]+=.011*np.sin(11*t+1.7*k)*t
            p[:,1]+=.004*np.cos(11*t+.7*k)
            width=rng.uniform(.0052,.0105)*(.61+.46*np.sin(PI*t**.78))*(1-.965*t**2.5)
            width+=.00016
            ratio=ease(.04+rng.uniform(0,.088),rng.uniform(.24,.51),t)
            rose=tint(['bd4358','dc617a','ae4459','db6c83','df7c8c'][k%5])
            color=mix(self.color,rose,ratio[:,None]**1.85)*rng.uniform(.65,1.18)
            self.lock(p,width,width*.65,d,color,self.loose,5,.094)
            self.strand(p+width[:,None]*d*.72,d,.0011,color*1.13,self.loose)
            if k%3!=0:
                loose=p+d*((width+.002)*(.60+.41*t)*ease(.02,.38,t))[:,None]
                loose[:,2]+=.0065*np.sin(13*t+k)*t
                loose[:,1]-=.011*t*t
                self.strand(loose,d,.00085,color*1.28,self.loose)
        # A deep, irregular sweep crosses the shaved part above the temple.
        fringe=[
            [[-44,56,-61],[-26,71,-88],[  7,72,-106],[ 41,59,-109],
             [ 63,25,-98],[ 67,-9,-96],[ 79,-41,-84],[ 72,-77,-83]],
            [[-28,57,-73],[-13,66,-94],[ 20,56,-110],[ 30,28,-111],
             [ 49,10,-105],[ 60,-27,-97],[ 58,-47,-92],[ 68,-52,-89]],
            [[-33,59,-66],[-25,85,-76],[ 11,90,-89],[ 49,79,-94],
             [ 77,44,-77],[ 92, 8,-70],[ 88,-45,-76],[ 98,-92,-54]],
            [[-26,79,-45],[-6,97,-69],[ 35,100,-73],[ 72,69,-56],
             [ 94,23,-56],[100,-18,-51],[91,-62,-52],[ 92,-106,-42]]]
        for j,control in enumerate(fringe):
            for k in range(9):
                t=np.linspace(0,1,25)
                p=self.center+curve(V(control)*.001,t*rng.uniform(.75,1.06))
                p[:,0]+=.006*np.sin(t*15+.64*k)+.0013*(k-4)
                p[:,1]+=.0041*np.sin(8*t+k)+.0021*(k-4)
                p[:,2]+=.006*np.cos(t*11+k)+.0013*(k-4)
                d=unit(p-self.center)
                d[:,1]*=1-ease(.3,.65,t)
                d=unit(d)
                shade=tint(['bc4a60','df6a81','e67a92','ac445e'][k%4])
                ratio=ease(.043,rng.uniform(.23,.42),t)
                color=mix(self.color,shade,ratio[:,None]**1.7)*rng.uniform(.71,1.09)
                w=rng.uniform(.0032,.0077)*(.21+.91*np.sin(PI*t)**.9)*(1-.93*t**1.43)+.00012
                if j==1:w*=.48
                self.lock(p,w,w*.74,d,color,self.loose,5,.084,soft=.23)
                for s in (-1,1):
                    q=p+d*(w*.64+.0026*t)[:,None]
                    q[:,0]+=s*.0043*np.sin(9*t+k)*t
                    q[:,1]-=t**3*rng.uniform(.003,.014)
                    self.strand(q,d,.00061,color*(1.10+.12*s),self.loose)
        # Short, directional growth softens the undercut against the ear.
        for k in range(166):
            t=np.linspace(0,1,7)
            a=-rng.uniform(.71,2.77)
            v=rng.uniform(.025,.57)
            p,n=self.path(a-.088*t,v+.073*t,tight=1.08)
            p+=n*(.0019*np.sin(PI*t)-.0012*(1-t))[:,None]
            self.strand(p,n,.00068,self.color*rng.uniform(.76,1.16))
        # Five graduated silver rings. Their planes turn with the ear
        # cartilage into a larger lobe hoop at the bottom.
        for x,y,z,r,tilt in [(-86,1637,-24,4,.26),(-86,1626,-20,4.1,.05),
                             (-84,1615,-23,4.3,-.27),(-81,1605,-30,4.6,-.69),
                             (-78,1593,-37,5.9,-1.19)]:
            a=np.linspace(0,TAU,18)
            axis=Z*np.cos(tilt)+Y*np.sin(tilt)
            p=V([x,y,z])*.001+.001*r*(X*np.sin(a[:,None])+axis*np.cos(a[:,None]))
            shine=.84+.16*np.cos(4*a)
            self.lock(p,.00079 if r<5 else .001,.00094,np.cross(X,axis),
                      tint('e3eeff')*shine[:,None],facets=6,tex=.012)

    def crop(self):
        # Profiles differ in the lift of the crown, width of the temple,
        # curl radius, loose length, swept direction and growth at the nape.
        # Dimensions are millimetres except length (fraction of a meridian)
        # and sweep (radians). Positive X is the rider's right.
        rise,side,radius,length,sweep,nape={
            2:(21,14,10,.51, .30,11),  # Ridoc
            3:(14, 6, 6,.48, .56, 3),  # Sawyer
            4:( 7, 1, 3,.25,-.21, 0),  # Jack
            5:(11, 3, 7,.34,-.31, 1),  # Dain
            7:(20,15,11,.35, .05,14),  # Bodhi
            8:(18, 9, 8,.50,-.28, 6),  # Xaden
            9:(10, 2, 5,.37, .39, 2),  # Garrick
           10:(13, 3, 6,.35, .22, 3),  # Liam
        }[self.index]
        rng=self.rng
        self.target=unit(V([sweep*.29,1.,.40]))
        coiled=self.index in (5,7,9)
        long=self.index in (2,3,8)
        def shape(a,t):
            p,n=self.path(a,t,tight=1.44)
            x,y,z=np.moveaxis(n,-1,0)
            upper=ease(.19,.84,y-.31*z)
            d=mix(nape,side,ease(-.22,.42,y-z*.58))
            bulk=mix(d,rise,upper)
            # Irregular low-frequency movement under the surface prevents
            # the silhouette from reducing to a sphere between strands.
            rumple=(.069*np.sin(11*x+8*y+3*z)+.056*np.cos(13*z-7*x+3*y)
                    +.043*np.cos(21*x+22*z+2*np.sin(11*y)))
            bulk*=1+rumple
            h=.001*bulk*ease(.024,.26,t)
            h+=.00062*(np.sin(36*x+11*y+8*z)+np.cos(19*x+32*z+4*y))*ease(.03,.35,t)
            if not long:
                curl=.0027 if self.index==7 else .00145
                h+=curl*(np.cos(31*x+14*y+2*np.sin(19*z))+
                         np.sin(29*y+37*z+1.4*np.sin(x*26)))*ease(.01,.17,t)
            return p+n*h[...,None],n,upper

        u,v=np.meshgrid(np.linspace(0,1,102),np.r_[0,.017,np.linspace(.042,1,20)])
        a=TAU*u
        p,n,upper=shape(a,v)
        p[0]-=.006*n[0]
        color=self.color*(.69+.119*v+.035*np.cos(28*a+v*7))[...,None]
        self.m.grid(p,'Head',color,flip=True,closed=True,uv=uv_hair(u,v,0 if long else 3))

        count=119 if long else (169 if self.index==7 else 207)
        # The short foundation beneath Bodhi's distinct outer ringlets
        # only needs eight samples. Keep the outer locks at full resolution.
        t=np.linspace(0,1,12 if long else (8 if self.index==7 else 10))
        arch=np.sin(PI*t)**.76
        for k in range(count):
            a=TAU*((k*.61803399+.11)%1)-PI
            v=(k+rng.uniform(.11,.89))/count
            v=.018+.973*(1-(1-v)**.66)
            if side<6:v=.10+.89*v
            center,n,upper=shape(a,v)
            f=(.18+.82*max(upper,side/16.))*ease(.005,.15,v)
            if self.index!=7 and f<.40:continue
            if long:
                # Flow from the crown over each temple. Use a broad,
                # shallow crest that merges smoothly with the scalp.
                start=min(.995,v+length*rng.uniform(.38,.71))
                end=max(.01,start-length*rng.uniform(.82,1.2))
                theta=a+sweep*t+.092*np.sin(6*t+k)
                p,n,_=shape(theta,mix(start,end,t))
                lift=(.001+.0016*np.cos(7*t+.32*k))*arch-.006*(1-arch)
                p+=n*lift[:,None]
                width=.0095*rng.uniform(.76,1.17)
            else:
                right=perp(n,V([np.cos(a),0.,np.sin(a)]))
                down=np.cross(n,right)
                phase=rng.uniform(0,TAU)
                if coiled:
                    r=radius*.001*rng.uniform(.69,1.19)*f
                    angle=t*TAU*rng.uniform(.53,.93)+phase
                    x=r*np.sin(angle)*(-1 if k%3==1 else 1)
                    y=r*(np.cos(angle)+1.69*t-.77)
                    h=r*(.50*arch-.29)-.0047*(1-ease(.38,.82,f))
                    width=.0068*(.51+.49*f)
                else:
                    r=.001*radius*rng.uniform(.61,1.1)
                    x=r*np.sin(6*t+phase)+.026*(sweep+.33*np.cos(phase))*(t-.5)
                    y=(t-.5)*(.020+.018*f)
                    h=(.006*arch-.004+.0017*np.cos(t*6+k))*f
                    width=.0064*(.42+.58*f)
                p=center+right*x[:,None]+down*y[:,None]+n*(h-.005*(1-t)**4-.003*(1-f))[:,None]
            w=width*rng.uniform(.76,1.12)*(.28*(1-t)+.76*arch)+.0002
            color=self.color*rng.uniform(.83,1.15)
            self.lock(p,w,w*.64,n,color,facets=4,tex=.109,soft=.42)
            if k%4==0:
                q=p+n*(w*.74+.0021*arch)[:,None]
                self.card(q,n,.0034*(1-.71*t),color*1.18,band=2)
        if self.index==10:self.golden_curls()
        elif self.index==7:self.curls(shape)
        elif long:self.waves()
        else:self.forelocks(shape,radius)
        if long or self.index==7:self.temples(shape)

    def temples(self,shape):
        # The thicker cuts fold backwards just above the ears.
        # These small locks soften the taper and sweep into the nape.
        for s in (-1,1):
            for i in range(9):
                t=np.linspace(0,1,11)
                a=s*(.88+i*.065+.36*t)
                v=.045+.29*(1-t)**1.4
                p,n,_=shape(a,v)
                arch=np.sin(PI*t)**.72
                p+=n*(.0041*arch-.005*(1-t)**4)[:,None]
                p[:,1]+=.004*np.sin(t*7+i)-.005*t
                w=.0046*arch+.00015
                self.lock(p,w,w*.76,n,self.color,facets=4,tex=.072,soft=.38)
                self.card(p+n*(w*.8)[:,None],n,w,self.color*1.28,band=2)

    def golden_curls(self):
        """Liam. Layered blond waves, falling forward at the part and lifting on the right."""
        guides=[
            [[-46,56,-51],[-53,70,-72],[-68,63,-58],[-79,43,-47],[-78,33,-31],[-87,37,-24]],
            [[-27,51,-75],[-40,72,-83],[-59,71,-71],[-67,69,-57],[-69,82,-42],[-65,87,-31]],
            [[ -8,48,-86],[-26,70,-96],[-46,79,-84],[-49,95,-63],[-41,105,-41],[-23,104,-37]],
            [[ 20,47,-84],[  5,65,-99],[-12,76,-94],[-13,95,-69],[  8,104,-51],[ 14,116,-37]],
            [[ 21,48,-78],[ 31,72,-94],[ 21,86,-92],[  5,92,-82],[ -6,110,-62],[  1,118,-39]],
            [[ 43,39,-73],[ 38,63,-92],[ 48,72,-82],[ 61,76,-60],[ 62,93,-46],[ 54,105,-28]],
            [[ 54,37,-54],[ 63,45,-67],[ 72,55,-54],[ 81,50,-44],[ 84,42,-25],[ 79,30,-17]],
            [[-34,74,-54],[-40,73,-84],[-38,58,-97],[-23,51,-102],[-22,55,-103],[-28,60,-98]],
            [[ 17,77,-67],[  4,79,-95],[ -5,58,-105],[  8,47,-107],[ 20,43,-104],[ 26,51,-96]],
            [[ 33,81,-58],[ 27,77,-81],[ 35,63,-96],[ 47,50,-92],[ 52,58,-85],[ 48,66,-79]],
            [[ -8,92,-18],[ 11,106,-54],[ 29,97,-62],[ 45,100,-44],[ 43,112,-21],[ 27,119,-17]],
        ]
        for s in (-1,1):
            self.tuft(V([[41,38,-69],[56,46,-70],[69,43,-53],[77,28,-34],[78,18,-20]])*[s,1,1],6.,4.,5,14)
            self.tuft(V([[23,88,-47],[39,94,-59],[57,95,-49],[67,88,-35],[76,95,-26]])*[s,1,1],7.1,4.2,5,17)
        for j,guide in enumerate(guides):
            if j in (7,8,9):self.tuft(guide,5.7,3.15,3,19)
            else:self.tuft(guide,9.5,4.7,6,18)
        self.tuft([[-4,61,-75],[9,73,-95],[24,59,-104],[17,43,-105],[10,35,-102],[3,38,-102]],4.,2.7,4,18)

    def waves(self):
        """Brush longer cuts over the temples before arranging the part."""
        for s in (-1,1):
            self.tuft(V([[43,72,-38],[66,73,-64],[73,44,-69],
                         [89,36,-51],[89,45,-35],[81,52,-25]])*[s,1,1],7.,5.8,5,18)
            self.tuft(V([[62,49,-18],[81,57,-46],[90,37,-34],
                         [86,17,-25],[98,7,-12]])*[s,1,1],6.5,5.0,4,17)
        # The larger waves carry the body of the cut. Smaller, loosely
        # grouped locks across the brow frame each rider's eyes differently.
        guides={
            2:[  # Ridoc
                [[-22,79,-40],[-9,96,-75],[35,78,-97],[65,56,-91],[82,46,-67],[90,63,-43]],
                [[-34,77,-36],[-28,96,-68],[-58,75,-88],[-71,51,-77],[-79,40,-53],[-91,49,-45]],
                [[ 9,96,-24],[26,113,-50],[54,92,-68],[71,74,-47],[84,84,-21]],
                [[ 9,96,-24],[-19,119,-38],[-41,99,-63],[-51,85,-49],[-75,89,-21]],
                [[-10,54,-76],[18,78,-102],[48,56,-107],[55,31,-98],[69,28,-91],[74,41,-81]],
                [[-23,76,-57],[-25,84,-94],[-43,64,-110],[-33,46,-119],[-41,30,-112],[-60,37,-103]],
                [[5,84,-64],[23,76,-98],[38,61,-111],[30,35,-119],[32,27,-116],[45,20,-110]],
                [[-13,91,-51],[9,87,-88],[10,69,-112],[-5,51,-121],[-1,29,-122],[-9,13,-114]],
                [[4,73,-63],[-15,77,-98],[-25,63,-113],[-19,46,-121],[-22,32,-118],[-30,26,-111]]],
            3:[  # Sawyer
                [[-35,76,-42],[-29,88,-70],[12,88,-92],[48,71,-91],[74,49,-63],[79,38,-32]],
                [[-46,68,-46],[-41,82,-68],[-62,61,-64],[-70,46,-57],[-70,30,-48],[-72,20,-33]],
                [[-29,87,-21],[-12,104,-60],[23,96,-70],[50,85,-46],[68,87,-26]],
                [[-16,56,-74],[-33,82,-85],[-56,65,-78],[-64,47,-68],[-68,38,-55]],
                [[-34,69,-54],[-29,81,-82],[2,77,-98],[29,61,-106],[46,49,-97],[65,34,-85]],
                [[-38,62,-57],[-18,77,-87],[28,72,-107],[43,54,-112],[39,31,-111],[50,16,-103]],
                [[-34,56,-66],[-26,75,-86],[0,70,-105],[22,58,-111],[24,38,-111],[38,30,-103]]],
            8:[  # Xaden
                [[35,76,-44],[33,87,-71],[-2,80,-100],[-36,63,-99],[-60,66,-86],[-69,73,-68]],
                [[20,81,-45],[32,93,-70],[59,67,-90],[69,49,-73],[80,41,-61],[94,56,-55]],
                [[28,78,-23],[19,96,-35],[-11,87,-69],[-35,97,-63],[-58,79,-47]],
                [[-30,75,-43],[-11,91,-73],[31,81,-82],[48,86,-65],[67,74,-41]],
                [[19,77,-39],[-14,94,-66],[-40,76,-87],[-57,54,-94],[-70,43,-72],[-82,52,-61]],
                [[41,66,-56],[13,80,-87],[-19,73,-108],[-24,53,-116],[-13,39,-119],[-22,23,-114]],
                [[5,79,-57],[4,82,-93],[29,66,-109],[20,53,-117],[24,34,-119],[36,25,-110]],
                [[31,55,-73],[14,67,-99],[-5,52,-111],[1,35,-115],[12,26,-114],[11,12,-110]],
                [[0,69,-69],[22,78,-98],[47,57,-103],[65,40,-97],[74,52,-78]]]
        }[self.index]
        for j,guide in enumerate(guides):
            if j<4:self.tuft(guide,10.1,5.3,6,20)
            elif j==4:self.tuft(guide,8.3,5.,5,19)
            else:self.tuft(guide,5.8,3.1,4,21,4)

        # Narrow groups of free strands settle lower under their own weight.
        if self.index==2:
            self.tuft([[17,78,-72],[31,68,-99],[20,47,-121],[11,41,-119],[18,27,-114],[13,11,-109]],5.,2.1,4,22)
        if self.index==8:
            self.tuft([[-14,77,-61],[-16,73,-103],[11,61,-112],[18,35,-119],[14,20,-113],[22,10,-107]],3.6,2.3,4,22)
            self.tuft([[16,80,-33],[5,101,-64],[-14,84,-78],[-31,83,-72],[-40,95,-57]],7.,3.3,4,21)

    def curls(self,shape):
        """Bodhi. Open ringlets curl around the ears and turn over the brow."""
        rng=self.rng
        for k in range(36):
            a=(k-17.5+rng.uniform(-.48,.48))*.084
            t=np.linspace(0,1,21)
            arch=np.sin(PI*t)**.68
            root,_,_=shape(a,rng.uniform(.11,.33))
            n=V([np.sin(a),0.,-np.cos(a)])
            right=V([np.cos(a),0.,np.sin(a)])
            height=.058+.009*np.sin(a*11)+rng.uniform(-.014,.009)-.016*abs(a)
            center=self.center+V([.083*np.sin(a),height,-.107*np.cos(a)])
            r=rng.uniform(.0088,.0154)
            spin=1 if k%3 else -1
            angle=t*TAU*rng.uniform(.77,1.18)+rng.uniform(-2.84,2.63)
            x=spin*r*(np.cos(angle)+.56*t)
            y=-.023*t+.78*r*np.sin(angle)
            p=mix(root,center,ease(.0,.83,t)[:,None])
            p+=(right*x[:,None]+Y*y[:,None])*ease(.01,.5,t[:,None])
            p+=n*((.012+.25*r*np.cos(angle))*arch-.008*(1-t)**4+.004*t)[:,None]
            w=rng.uniform(.0042,.0075)*(.34*(1-t)+.80*arch)*(1-.84*t*t)+.00011
            color=self.color*rng.uniform(.81,1.25)
            self.lock(p,w,w*.73,n,color,facets=5,tex=.147,soft=.24)
            for s in (-1,1):
                q=p+n*(w*.82+.002*t)[:,None]+right*(.0034*s*np.sin(t*8)*t)[:,None]
                self.strand(q,n,.00072,color*1.27)
                q+=Y*(.0047*s*np.cos(t*6.4+k)*t)[:,None]
                self.strand(q+right*.0026*s,n,.00055,color*1.17)
        for s in (-1,1):
            self.tuft(V([[37,80,-29],[50,90,-60],[71,72,-66],[84,64,-39],
                         [90,81,-22],[78,92,-26]])*[s,1,1],6.,6.,6,18)
            self.tuft(V([[72,46,-29],[91,36,-47],[88,13,-38],[99,4,-22],
                         [106,18,-11],[94,28,-19]])*[s,1,1],5.,5.,4,18)
        self.tuft([[-19,59,-72],[-37,73,-91],[-45,64,-99],[-42,46,-103],[-30,39,-109],[-27,48,-105]],5.,4.4,5,18)
        self.tuft([[11,78,-34],[18,99,-82],[49,71,-99],[37,42,-106],
                   [19,28,-116],[25,13,-123],[37,20,-115]],4.2,3.7,4,25)

    def forelocks(self,shape,radius):
        rng=self.rng
        # The shorter cuts lift away from the brow and turn under at
        # different heights.
        coiled=self.index in (5,9)
        for k in range(47):
            t=np.linspace(0,1,13)
            a=(k-23+rng.uniform(-.44,.44))*.039
            part={4:-.21,5:.13,9:.14}[self.index]
            theta=a+part*(t-.5)+.03*np.sin(8*t+k)
            p,n,_=shape(theta,mix(rng.uniform(.16,.45),.022,t))
            right=unit(np.stack([np.cos(theta),.04*np.sin(t*PI),np.sin(theta)],axis=-1))
            arch=np.sin(PI*t)**.75
            phase=rng.uniform(0,TAU)
            r=radius*.001*rng.uniform(.77,1.29)
            angle=TAU*t*rng.uniform(.81,1.26)+phase
            p+=right*(r*np.sin(angle))[:,None]
            p+=n*(.0029*arch-.008*(1-t)**3+.001*rng.uniform(-3,3)*t)[:,None]
            if coiled:
                p[:,1]+=r*np.cos(angle)
                p[:,2]-=.005*arch
                p[:,1]-=.004*t
            else:
                p[:,1]+=.005*arch-.005*t
                p[:,2]-=.004*arch
                if k%2:
                    p=p[::-1].copy()
                    n=n[::-1].copy()
                    p[:,1]+=rng.uniform(.002,.018)*t**2
                    p[:,0]+=.012*np.sin(5*t+.5*k)*t
            width=rng.uniform(.004,.0075)*(.41*(1-t)+.76*arch)+.00015
            width*=1-.64*ease(.58,.92,t)
            color=self.color*rng.uniform(.72,1.24)
            self.lock(p,width,width*.74,n,color,facets=5,tex=.061,soft=.34)
            q=p+n*(width*.66+.0016*t)[:,None]
            self.strand(q,n,.00093,color*1.16)
            q[:,0]+=t*.004*np.sin(5*t+1.47*k)
            q[:,1]-=.004*t**3
            self.strand(q+n*.0015,n,.00072,color*1.24)
            q+=right*(.0034*np.sin(t*8+phase))[:,None]
            self.strand(q+n*.0007,n,.00058,color*.97)

def groom(m,face):
    g=Groom(m,face)
    match face.index:
        case 0:g.coronet()
        case 1:g.cornrows()
        case 6:g.undercut()
        case _:g.crop()
    g.edge()
    return {'Hair':dict(map='groom.webp',normal='groom-n.webp',rough=FINISH[face.index][1],scale=1.05,double=True,alpha=.34)}
