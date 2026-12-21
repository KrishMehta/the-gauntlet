"""Offline hair modelling for the eleven supplied portraits.

Paths and guides are in the neutral head frame. Scalp geometry follows each
individual skull. All fibres and plaits use the same hair atlas and material.
"""
import numpy as np
from mesh import PI, TAU, V, X, Y, Z, curve, ease, mag, mix, perp, tint, unit
from scipy.spatial import cKDTree
from fibres import uv

# Pigment and roughness, in rider order.
FINISH = [
    ('554133', .62), ('2d2420', .68), ('352923', .65), ('563d31', .65),
    ('9c8569', .72), ('563a2a', .66), ('4c3e36', .66), ('2a211e', .67),
    ('232125', .63), ('392923', .67), ('b7936d', .66),
]
# A trace of warm reflected skin under the fine clipped hairs at the temples.
ROOT = ['b58975','633e31','905c44','bb8360','b8856d','a26a50',
        'af7b61','956348','93644f','a97256','c99978']

class Groom:
    def __init__(self,m,f):
        self.m=m
        self.index=f.index
        self.pattern=np.random.default_rng(881130+f.index)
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
        if self.index==4:
            cut-=.068*ease(.14,.63,theta)*ease(1.17,.76,theta)
        if self.index in (4,5,6,9,10):
            cut-=.086*ease(1.68,2.47,theta)+.021*ease(2.77,PI,theta)
            cut-=.012*np.exp(-((theta-1.168)/.098)**2)
        if self.index==0:
            cut-=.231*np.exp(-((theta-1.13)/.195)**2)
            cut+=.043*np.exp(-((theta-.69)/.22)**2)
        elif self.index==1:
            cut-=.118*np.exp(-((theta-1.13)/.15)**2)
        else:
            cut+=(.013 if self.index in (4,5,6,9,10) else .036)*np.exp(-((theta-1.123)/.116)**2)
        cut+=.019*np.sin(a*3.4+.79*self.index)*ease(.93,.02,theta)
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
        lift+=near*(.00123+off-lift)
        return self.center+direction*(self.radius*radius[...,None]+lift[...,None]),direction

    def scalp(self,p,n,c,v):
        # Repeat the short growth atlas around the head to resolve stubble at
        # portrait distance. Split only the UV seam, keeping normals continuous.
        edges=np.linspace(0,p.shape[1]-1,5,dtype=int)
        patches=[]
        for start,end in zip(edges[:-1],edges[1:]):
            strip=np.s_[:,start:end+1]
            u=np.broadcast_to(np.linspace(0,1,end-start+1),v[strip].shape)
            points=p[strip]
            self.m.grid(points,'Head',c[strip],flip=True,uv=uv(u,v[strip],5))
            record=self.m.meshes['Hair'][-1][0]
            normals=record['NORMAL'].reshape(points.shape)
            normals[:]=unit(mix(normals,n[strip],.36))
            patches.append((normals,record['COLOR_0'].reshape(points.shape),n[strip]))
        for k,(normals,_,_) in enumerate(patches):
            before=patches[k-1][0]
            before[:,-1]=normals[:,0]=unit(normals[:,0]+before[:,-1])
        return patches

    def edge(self):
        # A broken, feathered transition to skin. The cropped cuts expose
        # more scalp around the temple and ear than the overhanging waves.
        rng=self.pattern
        crop=self.index in (4,5,6,9,10)
        skin=tint(ROOT[self.index])
        for k in range(186):
            a=(k+rng.uniform(-.36,.36))*TAU/186-PI
            temple=ease(.67,1.19,abs(a))*ease(1.9,1.32,abs(a))
            t=np.linspace(0,1,10)
            phase=rng.uniform(0,TAU)
            lean=-np.sign(a)*(.11+.062*temple)
            angle=a+lean*(1-t)+.028*np.sin(5*t+phase)
            length=rng.uniform(.064,.136)
            end=rng.uniform(-.041,-.010)*(.77+.17*temple)
            if self.index in (0,1,6):
                end*=.23
                angle+=np.sign(a)*.154*(1-t)*ease(1.36,.92,abs(a))
            p,n=self.path(angle,mix(length,end,t))
            p+=n*(.0011*np.sin(PI*t)-.0012*(1-t)**3)[:,None]
            p[:,1]-=.0017*temple*t*t
            p[:,0]+=.0012*np.sin(8*t+phase)*t
            c=self.color*rng.uniform(.71,1.18)
            intensity=(.33 if crop else .19)*temple
            if self.index in (0,1,6):intensity+=.19
            color=mix(c,skin,((intensity+.16)*(t**1.66))[:,None])
            w=rng.uniform(.0029,.0066)*(.96-.52*t)
            if self.index in (0,1,6):w*=.64
            self.veil(p,n,w,w*.13,color,chart=2 if k%3 else 4,rows=2,soft=.67)
            if abs(a)<1.4 or k%2:
                q=p+n*(.0014*np.sin(PI*t))[:,None]
                q[:,0]+=.0022*np.sin(6*t+phase)
                self.strand(q,n,rng.uniform(.00031,.00062),color)
        for side in (-1,1):
            for j in range(33):
                t=np.linspace(0,1,12)
                a=side*rng.uniform(.53,1.42)
                p,n=self.path(a-side*.24*(1-t)+.038*np.sin(6*t+j),mix(.24,-.036,t))
                p+=n*(.0066*np.sin(PI*t)-.006*(1-t)**4)[:,None]
                p[:,1]-=rng.uniform(.001,.005)*t**1.6
                c=self.color*rng.uniform(.82,1.39)
                self.strand(p,n,rng.uniform(.00035,.00078),mix(c,skin,(.31*t*t)[:,None]))

    def clip(self,shape,sides=(-1,1)):
        # Close directional growth catches the light over the undercut.
        rng=self.pattern
        skin=tint(ROOT[self.index])
        for sign in sides:
            for k in range(393):
                angle=sign*(.82+rng.random()**1.21*2.34)
                v=.027+.72*rng.random()**1.04
                t=np.linspace(0,1,6)
                direction=sign*rng.uniform(-.03,.14)
                theta=angle+direction*t+.013*np.sin(t*5+k)
                p,n,_=shape(theta,mix(v+.088,v,t))
                c=mix(self.color*rng.uniform(.51,.86),skin,.13 if self.index in (4,6) else .075)
                p+=n*(.0016*np.sin(t*PI)+t*.0011+.00012*(1-t)**4)[:,None]
                width=rng.uniform(.0029,.0054)
                self.veil(p,n,width*1.94,.00061,c,chart=4,rows=2,soft=.86)
                if k%2==0:
                    self.strand(p+n*.00091,n,.00041,mix(c,skin,.067))

    def fuzz(self,shape):
        # Pulled-out filaments from the crown catch a rim along the contour.
        rng=self.pattern
        long=self.index in (2,3,7,8,10)
        for j in range(164):
            t=np.linspace(0,1,12)
            a=TAU*rng.random()-PI
            v=rng.uniform(.19,1.)
            sweep=np.sign(a)*rng.uniform(-.21,.33)*t
            p,n,f=shape(a+sweep,mix(v,np.maximum(.033,v-rng.uniform(.10,.31)),t))
            phase=rng.uniform(0,TAU)
            amount=rng.uniform(.0022,.0114)*(.86+.68*f)
            if not long:amount*=.72
            u=t*np.sin(5*t+phase)
            side=np.column_stack([np.cos(a+sweep),t*0,np.sin(a+sweep)])
            p+=n*(amount*(np.sin(PI*t)**.63+.44*t*t)-.006*(1-t)**3)[:,None]
            p+=side*(amount*(.52*u+.81*np.sin(t*4+phase)*t))[:,None]
            p[:,1]+=amount*(.68+np.sin(7*t+phase))*t*t
            c=self.color*rng.uniform(.67,1.77)
            self.strand(p,n,rng.uniform(.00031,.00068),c)

    def crown(self):
        # Tension combs the underlayer towards the pins at the back. The
        # shorter front pieces are dressed out from a slightly uneven part.
        u,v=np.meshgrid(np.linspace(0,1,95),np.r_[0,.012,.025,np.linspace(.048,.998,23)])
        a=TAU*u
        p,n=self.path(a,v)
        p[0]-=.003*n[0]
        seam=np.exp(-((np.sin(a-.026)-.019*np.cos(v*37))/.052)**2)*ease(.35,.11,v)*ease(.81,.33,1.-np.cos(a))
        color=self.color*(.74+.31*np.sin(PI*v)+.082*np.cos(a*17))[...,None]
        color=mix(color,tint(ROOT[0]),(.19*seam)[...,None])
        self.scalp(p,n,color,v)
        for k in range(54):
            t=np.linspace(0,1,19)
            start=(k+self.rng.uniform(-.46,.46))*TAU/54
            w=self.rng.uniform(.0041,.011)
            phase=self.rng.uniform(0,TAU)
            a=start+.06*np.sin(t*4+phase)+.15*np.sin(3*t)
            p,n=self.path(a,.018+t*.914,.0018+.0014*np.sin(7*t+phase))
            p-=n*(.0088*(1-t)**4)[:,None]
            c=self.color*self.rng.uniform(.74,1.28)
            self.veil(p,n,w*(.83+.42*np.sin(PI*t)),.0024,c,chart=1,soft=.57)
            if k%2==0:
                q=p+n*(.0034*np.sin(PI*t))[:,None]
                self.strand(q,n,.00074,c*1.36)
        rng=self.pattern
        for s in (-1,1):
            for k in range(49):
                t=np.linspace(0,1,22)
                q=(k+rng.random())/49
                phase=rng.uniform(0,TAU)
                a=.011+s*(.011+t*rng.uniform(1.47,2.15))+.019*np.sin(7*t+phase)
                v=.025+q*.226+.024*np.sin(t*6+phase)+.036*np.sin(PI*t)+.066*t**2
                p,n=self.path(a,v,.0044+.0021*np.sin(7*t+phase))
                p+=n*((.0016+.0028*np.cos(7*t+phase))-
                      .009*(1-t)**6-.011*t**6)[:,None]
                for _ in range(2):
                    p[1:-1]=.23*(p[:-2]+p[2:])+.54*p[1:-1]
                color=self.color*rng.uniform(.74,1.19)
                w=rng.uniform(.0036,.0071)*(.35+.82*np.sin(PI*t)**.54)
                self.veil(p,n,w,.0018,color,chart=1 if k%3 else 2,soft=.63)
                r=p+n*(rng.uniform(.003,.008)*np.sin(PI*t))[:,None]
                self.strand(r,n,rng.uniform(.00035,.00078),color*1.11)

        for s in (-1,1):
            for k in range(23):
                t=np.linspace(0,1,18)
                end=rng.uniform(.11,1.32)
                a=s*end*(.17+.87*t)+.021*np.sin(8*t+k)
                v=.001+.018*np.sin(5*t+k)+.074*t
                p,n=self.path(a,v)
                p+=n*(.0064*np.sin(PI*t)-.0018*(1-t)**2)[:,None]
                c=mix(tint(ROOT[0]),self.color,(.69+.29*t)[:,None])
                self.veil(p,n,.0031,.00049,c,chart=4,rows=2)

    @staticmethod
    def bands(color,n):
        """Allow colour changes along a lock, such as silvered ends or dye."""
        c=tint(color)
        return np.repeat(c,n,axis=0) if c.ndim==2 else c

    @staticmethod
    def frame(p,n):
        # Carry the same side of a card around a bend. Simply using the
        # cross product can give a 180-degree turn as a tip springs outward.
        along=unit(np.gradient(p,axis=0))
        n=np.broadcast_to(n,p.shape)
        u=np.cross(along,n)
        short=mag(u)<.1
        if np.any(short):
            axis=np.eye(3)[np.argmin(abs(along[short]),axis=1)]
            u[short]=np.cross(along[short],axis)
        u=unit(u)
        flip=np.sum(u[1:]*u[:-1],axis=1)<0
        if flip.any():u[1:]*=np.cumprod(np.where(flip,-1,1))[:,None]
        for _ in range(2):
            avg=u[:-2]+u[1:-1]*2+u[2:]
            u[1:-1]=perp(along[1:-1],avg)
        return u,np.cross(u,along)

    def thin(self,patch):
        # Adjacent rows already encode texture, normal and skinning. Remove
        # alternate rows only where every point stays within a fraction of a
        # pixel of the original arc in a full-size portrait.
        h,w,_=patch.shape
        if h<8:return
        error=mag(patch[1:-1]-.5*(patch[:-2]+patch[2:])).max(axis=1)
        keep=np.ones(h,dtype=bool)
        keep[1:-1:2]=error[::2]>.00046
        count=np.count_nonzero(keep)
        if count==h:return
        pieces=self.m.meshes['Hair']
        record,tri=pieces[-1]
        use=np.repeat(keep,w)
        pieces[-1]=({k:a[use] for k,a in record.items()},tri[:2*(count-1)*(w-1)])

    def veil(self,p,n,width,depth,color,weights='Head',chart=1,rows=3,soft=.36):
        # Each curved sheet carries from 10 to 100 individually shaded hairs.
        # The outward-facing normal field follows the overall mass of the cut.
        side,axis=self.frame(p,n)
        t=np.linspace(0,1,len(p))
        u,v=np.meshgrid(np.linspace(0,1,rows),t)
        x=u*2-1
        w=np.broadcast_to(width,(len(p),))
        h=np.broadcast_to(depth,(len(p),))
        patch=(p[:,None,:]+side[:,None,:]*(w[:,None]*x)[...,None]+
               axis[:,None,:]*(h[:,None]*(.78-x*x))[...,None])
        seed=self.pattern
        y0=seed.uniform(.001,.059)
        y1=seed.uniform(.87,.996)
        tex=uv(1-u if seed.random()<.5 else u,mix(y0,y1,v),chart)
        self.m.grid(patch,weights,self.bands(color,rows),uv=tex)
        normals=self.m.meshes[self.m.layer][-1][0]['NORMAL'].reshape(patch.shape)
        radial=unit(p-self.center)
        outward=unit(mix(np.broadcast_to(n,p.shape),radial,.57))
        orientation=np.where(np.sum(normals*outward[:,None,:],axis=-1,keepdims=True)<0.,-1.,1.)
        normals[:]=unit(mix(normals,outward[:,None,:]*orientation,soft))
        self.thin(patch)

    def card(self,p,n,width,color,weights='Head',band=1):
        w=np.broadcast_to(width,(len(p),))
        self.veil(p,n,1.46*w,.34*w,color,weights,chart=1 if band==1 else 4)

    def lock(self,p,width,depth,normal,color,weights='Head',facets=6,tex=.43,soft=.0):
        if self.index==4:
            w=np.broadcast_to(width,(len(p),))
            self.veil(p,normal,w*1.24,w*.32,color,chart=1)
            self.veil(p+normal*(.44*w)[:,None],normal,.96*w,.007*w,
                      color*self.pattern.uniform(.96,1.41),chart=2,rows=2)
            return
        if self.index in (0,1) or mag(p[-1]-p[0])<1e-7:
            self.core(p,width,depth,normal,color,weights,facets,tex,soft)
            return
        rng=self.pattern
        t=np.linspace(0,1,len(p))
        side,n=self.frame(p,normal)
        w=np.broadcast_to(width,(len(p),))
        h=np.broadcast_to(depth,(len(p),))
        # Split the outer edge into clumps in different planes. The top
        # layer follows a different wave and breaks into individual ends.
        ph=rng.uniform(0,TAU)
        twist=.2*np.sin(6*t+ph)
        self.veil(p-n*(h*.23)[:,None],n+side*twist[:,None],w*1.45,h*.89,
                  color,weights,chart=1,rows=4,soft=.40)
        k=1 if rng.random()<.5 else -1
        skew=k*(.68+.42*np.sin(t*7+ph))
        q=p+n*(h*(.63+.22*np.sin(t*9+ph)))[:,None]+side*(w*skew*.51)[:,None]
        q+=side*(.0032*np.sin(8*t+ph)*t)[:,None]
        self.veil(q,unit(n+side*skew[:,None]),w*1.02+.00072,.32*h,
                  color*rng.uniform(.79,1.27),weights,chart=2,rows=3,soft=.49)
        if self.index in (6,10) or (facets>=5 and rng.random()<.65):
            q=p+n*(h*.26)[:,None]-side*(w*skew*.91)[:,None]
            q+=n*(.0034*np.cos(7*t+ph)*t)[:,None]
            self.veil(q,unit(n-side*skew[:,None]*2.04),w+.00093,.17*h,
                      color*rng.uniform(.86,1.26),weights,chart=4,rows=2,soft=.64)

    def core(self,p,width,depth,normal,color,weights='Head',facets=6,tex=.43,soft=.0):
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
        self.m.grid(patch,weights,self.bands(color,facets+1),uv=uv(u*tex+.36,v),closed=True,wrap=loop)
        if soft:
            normals=self.m.meshes[self.m.layer][-1][0]['NORMAL'].reshape(patch.shape)
            normals[:]=unit(mix(normals,unit(p-self.center)[:,None,:],soft))

    def strand(self,p,n,width,color,weights='Head'):
        """Individual flyaways and the last few hairs of a tapered group."""
        rng=self.pattern
        t=np.linspace(0,1,len(p))
        side,facing=self.frame(p,n)
        w=(.38*(1-t)+.78*np.sin(PI*t)**.80)*width
        if width>.00051 and rng.random()<.61:
            self.veil(p,n,w*5.3+.00083,w*.21,color,weights,chart=3,rows=2,soft=.57)
            return
        q=side*(w*.46+.000091)[:,None]
        patch=np.stack([p-q,p+q],axis=1)
        start=rng.uniform(.014,.052)
        u,v=np.meshgrid([start,start+.024],t)
        self.m.grid(patch,weights,self.bands(color,2),uv=uv(u,v))
        normals=self.m.meshes[self.m.layer][-1][0]['NORMAL'].reshape(patch.shape)
        normals[:]=unit(mix(facing,unit(p-self.center),.56))[:,None,:]
        self.thin(patch)

    def tuft(self,controls,spread,width,layers,steps,loose=3):
        """An artist guide carries a soft core and loosely grouped ends."""
        rng=self.rng
        t=np.linspace(0,1,steps)
        arch=np.sin(PI*t)**.68
        for k in range(layers):
            length=rng.uniform(.75,1.068)
            p=self.center+curve(V(controls)*.001,t*length)
            n=unit(p-self.center)
            phase=rng.uniform(0,TAU)
            side,_=self.frame(p,n)
            wave=phase+t*rng.uniform(5.1,9.3)
            p+=.001*spread*(rng.uniform(-.95,.95)*X+rng.uniform(-1.,1.)*Y+
                            rng.uniform(-.82,.82)*Z)*(.64+.48*arch)[:,None]
            p+=.001*spread*(side*(.56*np.sin(wave)*t)[:,None]+n*(.41*np.cos(wave))[:,None])
            p+=n*(.00098*(k-layers*.5)-.004*(1-t)**4)[:,None]
            # Seat every root, including those outside the part.
            root=(p[0]-self.center)/self.radius
            excess=max(0.,mag(root)-1.015)
            p-=unit(root)*self.radius*excess*ease(.35,0,t[:,None])
            w=.001*width*rng.uniform(.62,1.06)*(.51*(1-t)+.81*arch)
            w*=1-.78*ease(.38,.93,t)
            w+=.000097
            color=self.color*rng.uniform(.74,1.38)
            if self.index==10:
                color=color*(.47+.52*arch+.16*np.sin(8.2*t+phase))[:,None]
                w*=.86
            self.lock(p,w,w*.71,n,color,facets=5,tex=.09,soft=.29)
            for j in range(loose):
                a=phase+TAU*j/loose
                q=p+side*(w*np.cos(a)+.0043*np.sin(a+t*7)*t)[:,None]
                q+=n*(w*(.71+.42*np.sin(a))+.0065*np.sin(.5*a+t*4)*arch)[:,None]
                q+=.013*t[:,None]**3*(X*np.sin(a)+Y*np.cos(1.31*a)+Z*np.sin(1.7*a))
                self.strand(q,n,rng.uniform(.00036,.00089),color*rng.uniform(.79,1.53))

    def loose(self,p):
        # The pivot behind the head is far from the temples. Blend gently
        # into the first link only so the roots stay planted while running.
        t=ease(self.center[1]+.038,self.center[1]-.099,p[:,1])
        amount=(.34 if self.index==6 else .23)*t
        return {'Head':1-amount, 'Tail0':amount}

    def coronet(self):
        """Violet. A continuous three-way plait pinned up over the crown."""
        self.target=unit(V([.039,.28,1.]))
        self.crown()
        rng=self.rng
        # A skewed great circle across the crown dips below the occiput.
        # Weave in the local tangent frame, compensating for skull width.
        t=np.linspace(0,TAU,241)
        n=unit(np.stack([np.sin(t),.80*np.cos(t)+.185+.077*np.sin(t),
                         -.64*np.cos(t)+.135-.043*np.sin(t)],axis=-1))
        mid=self.center+n*(self.radius+(.0119+.0019*np.sin(3*t))[:,None])
        tangent=unit(np.gradient(mid,axis=0))
        tangent[0]=tangent[-1]=unit(mid[1]-mid[-2])
        side=unit(np.cross(tangent,n))
        normal=np.cross(side,tangent)
        size=.0127+.0014*np.cos(t+.42)+.00063*np.sin(5*t)+.00055*np.sin(t*14+.28)
        for j in range(3):
            # The last few turns wrap over the temple, the ends silvered
            # gradually with several brown fibres still visible among them.
            silver=ease(-.016,.71,np.sin(t+.022+.13*(j-1))+.124*np.cos(t))
            silver*=.956+.041*np.sin(11*t+j)
            light=tint(['c2c3c1','d4d6d8','b0b3b5'][j])
            color=mix(self.color*[.85,1.16,.79][j],light,silver[:,None]**2)
            phase=6*t+TAU*j/3+.29*np.sin(3*t)+.056*np.sin(t*11+j)
            p=mid+side*(size*np.sin(phase))[:,None]+normal*(.57*size*np.sin(2*phase))[:,None]
            self.core(p,.77*size,.74*size,normal,color,facets=10,tex=.50,soft=.22)
            face,axis=self.frame(p,normal)
            for k in range(72):
                r=np.arange(k*240//72,k*240//72+rng.integers(11,20))%240
                v=np.linspace(0,1,len(r))
                a=rng.uniform(-1.59,1.59)+v*rng.uniform(-.66,.66)
                d=axis[r]*np.cos(a[:,None])+face[r]*np.sin(a[:,None])
                radius=.68+.212*np.sin(PI*v)+.057*np.cos(7*v+k)
                q=p[r]+d*(size[r]*radius)[:,None]
                c=color[r]*rng.uniform(.74,1.26)
                if k%12==0:c=mix(c,self.color,.67)
                self.veil(q,d,rng.uniform(.0037,.0074),.00081,c,chart=2,rows=2)
                q+=d*(rng.uniform(.0011,.0054)*np.sin(PI*v))[:,None]
                self.strand(q,d,rng.uniform(.00036,.00076),color[r]*rng.uniform(.89,1.27))
                if k%3==0:
                    q+=d*(rng.uniform(.0036,.0117)*np.sin(PI*v))[:,None]
                    self.strand(q,d,.00039,color[r]*rng.uniform(.88,1.41))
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
                if k==5:self.lock(p,width*.49,width*.35,normal,self.color,self.loose,4,.075)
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
                self.strand(p,n,.00048,self.color*rng.uniform(.8,1.7),self.loose)

        # A few longer strands work loose above each cheekbone. The ends
        # trail out into the wind from the point where the plait is pinned.
        for s in (-1,1):
            for k in range(32):
                t=np.linspace(0,1,20)
                a=s*rng.uniform(.68,1.29)
                p,n=self.path(a,.18)
                start=(p-self.center)*1000
                curve1=[[s*69,34,-68],[s*78,16,-53],[s*73,-4,-51],
                        [s*82,-23,-42],[s*79,-46,-22],[s*88,-71,-19]]
                curve2=[[s*67,30,-66],[s*79,6,-50],[s*89,-18,-18],
                        [s*103,-37,11],[s*125,-48,47],[s*139,-32,96]]
                blend=rng.uniform(0,1)
                guide=np.vstack([start,mix(V(curve1),V(curve2),blend)])
                q=self.center+curve(guide*.001,t*rng.uniform(.78,1.11))
                q[:,0]+=(rng.uniform(.0021,.0093)*np.sin(7*t+k)+s*.012)*t
                q[:,1]+=rng.uniform(.0021,.016)*np.cos(13*t+k)*t
                q[:,2]+=.006*np.cos(12*t+k)*t
                self.strand(q,unit(q-self.center),rng.uniform(.00041,.00066),
                            self.color*rng.uniform(1.26,2.52),self.loose)

        # Wisps worked free of the plait catch the sky on both sides.
        for s in (-1,1):
            for k in range(25):
                t=np.linspace(0,1,20)
                a=s*(rng.uniform(.22,1.44)+.69*t)
                v=.11+.42*np.sin(1.57*(k+.3)/25)-.067*t
                p,n=self.path(a,v)
                side=np.stack((np.cos(a),0*a,np.sin(a)),axis=1)
                loft=rng.uniform(.011,.029)
                p+=n*(loft*np.sin(t*PI)**.78+.0034*t-.0021*(1-t))[:,None]
                p+=side*(.011*np.sin(6*t+k)*t)[:,None]
                p[:,1]+=np.sin(t*7+.71*k)*.0051*t
                self.strand(p,n,.00047,mix(self.color,tint('d29b67'),.39))
            for k in range(16):
                a=s*(1.32+.31*rng.random())
                t=np.linspace(0,1,21)
                p,n=self.path(a+.17*s*t,.17-.11*t)
                p[:,0]+=s*(.024*np.sin(PI*t)**.72+.023*t)
                p[:,1]+=rng.uniform(.004,.012)*np.cos(9*t+k)-rng.uniform(.052,.116)*t
                p[:,2]+=rng.uniform(.048,.116)*t
                self.strand(p,n,.00043,tint('a97653'),self.loose)

    def cornrows(self):
        """Rhiannon. Distinct scalp rows continue into short free plaits."""
        rng=self.rng
        self.target=unit(V([0.,.97,.34]))
        u,v=np.meshgrid(np.linspace(0,1,173),np.r_[0,.019,np.linspace(.045,1,23)])
        p,n=self.path(TAU*u,v,tight=1.)
        p[0]-=.004*n[0]
        base=np.broadcast_to(self.color,p.shape)
        cap=self.scalp(p,n,base,v)
        root_guides=[]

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
                root,n0=self.path(s*a,.028)
                n1=V([s*np.sin(b),np.cos(b),0.])
                n2=V([s*x,y,np.sqrt(1-x*x-y*y)])
                n3=V([s*xx,yy,np.sqrt(1-xx*xx-yy*yy)])
                # Smooth guides are evaluated on the ellipsoid rather than
                # interpolating directly through the temples or ears.
                guides=([n0,unit(n0+n1),n1,n2,n3] if j<6 else
                        [n0,unit(n0+n2),n2,n3])
                t=np.linspace(0,1,65)
                n=unit(curve(guides,t))
                p=self.center+n*(self.radius+.0072)
                p+=(root-p[0])*(1-ease(.0,.16,t))[:,None]
                p+=n*(-.0010*np.sin(PI*t)-.010*ease(-.11,-.60,n[:,1]))[:,None]
                root_guides.append(n)
                # The braid falls clear of the collar, closing in on the neck
                # slightly before swinging out to the loose ends.
                tip=V([s*(w+rng.uniform(-.004,.004)),rng.uniform(1.53,1.566),z+rng.uniform(-.008,.006)])
                tip[1]+=.023*ease(.062,.093,w)+.009
                v=np.linspace(0,1,32)
                q=mix(p[-1],tip,v[:,None])
                q+=V([s*.0014,0.,.0047])*np.sin(PI*v[:,None])
                q[:,0]+=.0021*np.sin(v*6+j)*v
                q[:,2]+=.0022*np.cos(v*9-j)*v
                line=np.vstack([p,q[1:]])
                normals=np.vstack([n,unit(mix(n[-1],unit(V([s*w,0.,z])),v[1:,None]))])
                distance=np.r_[0,np.cumsum(mag(np.diff(line,axis=0)))]
                count=int(distance[-1]/.00312)+1
                l=np.linspace(0,distance[-1],count)
                pos=np.interp(l,distance,np.arange(len(line)))
                p=curve(line,pos/(len(line)-1))
                normal=unit(curve(normals,pos/(len(line)-1)))
                side=unit(np.cross(unit(np.gradient(p,axis=0)),normal))
                normal=unit(np.cross(side,unit(np.gradient(p,axis=0))))
                width=.00530-.00160*ease(.44,.98,l/l[-1])
                width*=.36+.64*ease(.0,.028,l)
                width*=1-.49*ease(.982,1,l/l[-1])
                width*=rng.uniform(.91,1.085)
                # Short sections of growth meet from both sides, feeding
                # the tightly plaited strands rather than standing in rows.
                end=max(8,int(.59*count))
                for sign in (-1,1):
                    amount=ease(.001,.026,l[:end])
                    roots=p[:end]-normal[:end]*(.0021+.005*(1-amount))[:,None]
                    roots+=side[:end]*(.0031*sign*amount)[:,None]
                    self.veil(roots,normal[:end],.0051*amount+.00017,.0013,self.color*.96,trailing,1,3)
                angle=l*TAU/.0220+rng.uniform(0,TAU)
                for sign in (-1,1):
                    cross=side*(.59*width*sign*np.sin(angle))[:,None]
                    raised=normal*(.35*width*sign*np.cos(angle))[:,None]
                    color=self.color*rng.uniform(.76,1.24)
                    self.core(p+cross+raised,.77*width,.79*width,normal,color,trailing,5,.35,.29)
                    q=p+cross+raised+normal*(.74*width)[:,None]
                    self.veil(q,normal,width*1.02,.0008,color,trailing,2,2)
                if j in (1,3,5):
                    # Smaller under-plaits splay independently below each ear.
                    v=np.linspace(0,1,39)
                    anchor=p[int(count*.61)]
                    tip=p[-1]+V([s*(.012+.002*j),.012-.002*j,.013-.0018*j])
                    path=mix(anchor,tip,v[:,None])
                    path+=normal[-1]*(.008*np.sin(v*PI))[:,None]
                    path[:,0]+=s*.0033*np.sin(v*8+j)
                    path[:,2]+=.0029*np.sin(v*9-j)
                    n=unit(mix(normal[int(count*.61)],normal[-1],v[:,None]))
                    x,_=self.frame(path,n)
                    phi=v*TAU*4.6+j
                    r=.00282*(1-.34*v**3)
                    for h in (-1,1):
                        q=path+x*(.57*r*h*np.cos(phi))[:,None]
                        q+=n*(.44*r*h*np.sin(phi))[:,None]
                        self.core(q,r*.81,r*.81,n,color,trailing,4,.14,.34)
                        self.strand(q+n*.0023,n,.00061,color*1.28,trailing)
                # Fine, broken surface fibres and a small unbound tip.
                for k in range(18):
                    i=rng.integers(0,count-10)
                    t=np.linspace(0,1,10)
                    patch=slice(i,i+10)
                    d=normal[patch]*np.sin(2*k)+side[patch]*np.cos(2*k)
                    q=p[patch]+d*(width[patch]*(.79+1.22*np.sin(PI*t)))[:,None]
                    self.strand(q,d,.00066,color*1.28,trailing)
                end=curve([p[-4],p[-2],p[-1]-Y*.006],np.linspace(0,1,5))
                self.card(end,normal[-1],.0033,color,trailing)
                for i in range(6):
                    v=np.linspace(0,1,7)
                    tip=curve(end,v)+rng.normal(size=3)*.0011*np.sin(PI*v[:,None])
                    tip[:,1]-=rng.uniform(.001,.006)*v
                    self.strand(tip,normal[-1],.00064,color,trailing)

        # Scalp is lighter at the actual partings. The shading is attached
        # to the head, avoiding a strip of skin floating on top of the hair.
        tree=cKDTree(np.concatenate(root_guides))
        for _,color,normal in cap:
            d,_=tree.query(normal)
            w=ease(.060,.130,d)*ease(.19,.126,d)
            color[:]=mix(self.color,tint('97634e'),(.052+.54*w)[...,None])

    def undercut(self):
        """Imogen. A dark close shave and an asymmetric mass of dyed waves."""
        rng=self.rng
        self.target=unit(V([.12,.89,.18]))
        u,v=np.meshgrid(np.linspace(0,1,112),np.r_[0,.013,.022,np.linspace(.042,1,19)])
        a=TAU*u
        p,n=self.path(a,v,tight=1.08)
        p[0]-=.002*n[0]
        intensity=.62+.29*ease(-.12,-.72,n[...,0])+.039*np.cos(27*a+4*v)
        fade=(.098+.40*ease(-.05,-.66,n[...,0]))*ease(.68,.018,v)
        base=mix(self.color*intensity[...,None],tint(ROOT[self.index]),fade[...,None])
        self.scalp(p,n,base,v)

        # Guide cross-sections from the foremost forelock, over the ear,
        # to the nape. Wind perturbs the lengths below the cheek.
        guides=V([
          [[-34, 49,-74],[-20, 69,-85], [  8, 78,-100],[41, 57,-106],[58, 20,-103],[65,-18,-99],[80,-58,-86],[83,-85,-77]],
          [[-38, 78,-48],[-23,100,-61], [ 19,108, -72],[61, 80, -76],[83, 36, -71],[87, -9,-67],[96,-60,-62],[89,-102,-49]],
          [[-45, 82, -4],[-26,107,-17], [ 26,119, -20],[74, 87, -27],[100, 40, -22],[102, -8,-22],[106,-61,-18],[112,-106,-4]],
          [[-42, 70, 42],[-21, 94, 44], [ 25,102, 43], [67, 71, 36],[89, 32, 39],[95,-13, 36],[95,-60, 37],[92,-93, 42]],
          [[-33, 37, 73],[-19, 55, 89], [ 18, 60, 89], [50, 44, 80],[71, 15, 69],[80,-13, 67],[83,-53, 65],[80,-82, 63]],
          [[-23, 13, 87],[-16, 21, 99], [ 13, 21,104], [35, 14, 94],[42, -4, 92],[49,-29, 86],[61,-57, 79],[64,-72, 78]],
        ])*.001
        for k in range(61):
            u=np.clip((k+rng.uniform(-.55,.55))/60,0,1)
            t=np.linspace(0,1,29)
            length=rng.uniform(.70,1.067)
            p=self.center+curve(curve(guides,u),t*length)
            p+=(unit(p-self.center)*.0041+(Y*.003-X*.003))*ease(.45,.15,t[:,None])
            d=unit(p-self.center)
            d[:,1]*=1-ease(.38,.67,t)
            d=unit(d)
            phase=rng.uniform(0,TAU)
            height=rng.uniform(-.008,.009)
            p+=d*((height+.0032*np.sin(10*t+phase))*ease(.02,.36,t))[:,None]
            p[:,0]+=.0082*np.sin(15*t+phase)*t
            p[:,2]+=.011*np.sin(11*t+1.7*k)*t
            p[:,1]+=.0048*np.cos(11*t+.7*k)
            width=rng.uniform(.0052,.0105)*(.61+.46*np.sin(PI*t**.78))*(1-.965*t**2.5)
            width+=.00016
            ratio=ease(.04+rng.uniform(0,.088),rng.uniform(.24,.51),t)
            rose=tint(['d36d7d','ee99a1','c65e74','e38895','eba3ab'][k%5])
            color=mix(self.color,rose,ratio[:,None]**1.41)*rng.uniform(.77,1.23)
            self.lock(p,width,width*.65,d,color,self.loose,5,.094)
            self.strand(p+width[:,None]*d*.72,d,.0011,color*1.13,self.loose)
            if k%3!=0:
                loose=p+d*((width+.002)*(.60+.41*t)*ease(.02,.38,t))[:,None]
                loose[:,2]+=.0065*np.sin(13*t+k)*t
                loose[:,1]-=.011*t*t
                self.strand(loose,d,.00085,color*1.28,self.loose)
        # A shorter second layer behind the ends keeps the lower curtain
        # full while small, wind-lifted tips can move clear of the cheek.
        for k in range(33):
            u=.06+.63*k/32
            t=np.linspace(0,1,20)
            p=self.center+curve(curve(guides,u),.32+t*rng.uniform(.62,.78))
            d=unit(p-self.center)
            d[:,1]=0
            d=unit(d)
            p[:,0]+=.0058*np.sin(12*t+k)+.013*t*t
            p[:,2]+=.0063*np.sin(t*9+.78*k)
            p[:,1]-=.013*t**2
            p-=d*(.008*(1-t))[:,None]
            c=mix(tint('873945'),tint('ec938c'),(.69+.29*t)[:,None])*rng.uniform(.76,1.22)
            w=rng.uniform(.0071,.0132)*(.4+.67*np.sin(PI*t))
            self.veil(p,d,w,.4*w,c,self.loose,chart=1,rows=3)
            self.veil(p+d*.003,d,w*.81,.26*w,c*1.09,self.loose,chart=2,rows=2)
            self.strand(p+d*.006,d,.00059,c*1.51,self.loose)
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
                t=np.linspace(0,1,29)
                p=self.center+curve(V(control)*.001,t*rng.uniform(.75,1.06))
                p[:,0]+=.006*np.sin(t*15+.64*k)+.0013*(k-4)
                p[:,1]+=.0041*np.sin(8*t+k)+.0021*(k-4)
                p[:,2]+=.006*np.cos(t*11+k)+.0013*(k-4)
                d=unit(p-self.center)
                d[:,1]*=1-ease(.3,.65,t)
                d=unit(d)
                shade=tint(['cf7485','f897a1','f999ac','c96777'][k%4])
                ratio=ease(.043,rng.uniform(.23,.42),t)
                color=mix(self.color,shade,ratio[:,None]**1.29)*rng.uniform(.87,1.17)
                w=rng.uniform(.0032,.0077)*(.21+.91*np.sin(PI*t)**.9)*(1-.93*t**1.43)+.00012
                if j==1:w*=.58
                self.lock(p,w,w*.74,d,color,self.loose,5,.084,soft=.23)
                for s in (-1,1):
                    q=p+d*(w*.64+.0026*t)[:,None]
                    q[:,0]+=s*.0043*np.sin(9*t+k)*t
                    q[:,1]-=t**3*rng.uniform(.003,.014)
                    self.strand(q,d,.00061,color*(1.10+.12*s),self.loose)
        def shape(a,v):
            p,n=self.path(a,v,tight=1.08)
            return p,n,n[...,1]
        self.clip(shape,(-1,))
        self.windswept()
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
            2:(21,17,10,.51, .30,11),  # Ridoc
            3:(14, 6, 6,.48, .56, 3),  # Sawyer
            4:( 4, 0, 2,.19,-.21, 0),  # Jack
            5:(11, 3, 7,.34,-.31, 1),  # Dain
            7:(20,21,12,.35, .05,15),  # Bodhi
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
                curl=.0027 if self.index==7 else .00058
                h+=curl*(np.cos(31*x+14*y+2*np.sin(19*z))+
                         np.sin(29*y+37*z+1.4*np.sin(x*26)))*ease(.01,.17,t)
            return p+n*h[...,None],n,upper

        u,v=np.meshgrid(np.linspace(0,1,102),np.r_[0,.017,np.linspace(.042,1,20)])
        a=TAU*u
        p,n,upper=shape(a,v)
        p[0]-=.003*n[0]
        color=self.color*(.81+.22*v+.047*np.cos(28*a+v*7))[...,None]
        if self.index in (4,5,9,10):
            fade=(.06+(.43 if self.index==4 else .27)*(1-upper))*ease(.49,0,v)
            color=mix(color,tint(ROOT[self.index]),fade[...,None])
        self.scalp(p,n,color,v)

        count=119 if long else (130 if self.index==7 else 207)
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
        if self.index==7:self.ringlets(shape)
        if self.index in (4,5,9):self.cropped_waves()
        if self.index in (4,5,9,10):self.clip(shape)
        self.fuzz(shape)
        if long or self.index==7:self.nape(shape)
        self.windswept()

    def spray(self,path,count=5,width=2.8,jitter=3.0,weights='Head',color=None):
        # A loose wisp, drawn with no solid centre. Each small bundle leaves
        # its neighbours at a different point after following the guide.
        rng=self.pattern
        steps=25 if self.index in (2,3,5,7,8,9) else 21
        t=np.linspace(0,1,steps)
        start=self.center+V(path[0])*.001
        p=self.center+curve(V(path)*.001,t)
        radial=unit(p-self.center)
        side,axis=self.frame(p,radial)
        if color is None:color=self.color
        for k in range(count):
            phase=k*TAU/count+rng.uniform(-.49,.49)
            wind=rng.uniform(-.51,.51)+(t*2.-1.)*rng.uniform(-1.2,1.2)
            along=t*rng.uniform(.79,1.053)
            q=self.center+curve(V(path)*.001,along)
            q+=side*(.001*jitter*(np.cos(phase)+.68*np.sin(7*t+phase)+wind))[:,None]
            q+=axis*(.001*jitter*(np.sin(phase)+.61*np.cos(8*t+phase)-.52*wind))[:,None]
            q+=(start-q[0])*ease(.24,0,t[:,None])
            q+=Y*(.009*np.sin(4.*t+2.12*k)*t**2)[:,None]
            w=.001*width*rng.uniform(.78,1.35)*(.36+.81*np.sin(PI*t)**.62)*(1-.76*t*t)
            c=color*rng.uniform(.79,1.61)
            self.veil(q,radial,w*1.63,w*.21,c,weights,2 if k<2 else 4,rows=2)
            q+=side*(w*np.sin(7*t+phase)+.0031*np.cos(6*t+phase)*t)[:,None]
            self.strand(q,radial,rng.uniform(.00033,.00050),c,weights)

    def nape(self,shape):
        # Weave short curls directly into the nape. The outermost row
        # starts behind the ear, leaving the auricle and the collar clear.
        rng=self.pattern
        for s in (-1,1):
            for k in range(28):
                a=s*(1.835+(k+rng.uniform(0,1))*.047)
                t=np.linspace(0,1,17)
                b=rng.uniform(.145,.3)
                shoulder,_,_=shape(a,.104)
                root,_,_=shape(a,b)
                end,_,_=shape(a,.046)
                n=np.array([np.sin(a),0.,-np.cos(a)])
                side=np.array([s*np.cos(a),0.,s*np.sin(a)])
                reach=.58 if self.index==3 else 1.
                if self.index==7:reach=1.01
                drop=reach*rng.uniform(.018,.031)
                offset=reach*rng.uniform(.003,.011)
                start=shoulder+n*offset*.23
                finish=end+n*offset-Y*drop
                p=curve([root-n*.009,start,end+n*offset*.89,
                         mix(end,finish,.57)+n*offset*.74,finish],t)
                p[:,1]=np.clip(p[:,1],1.534,None)
                angle=t*TAU*rng.uniform(.63,1.02)+rng.uniform(0,TAU)
                p+=side*(offset*np.cos(angle)*t)[:,None]
                p+=n*(.54*offset*np.sin(angle)*t)[:,None]
                if self.index==7:
                    p+=side*(.0065*np.sin(8*t+k)*t)[:,None]
                    p+=Y*(.011*np.cos(8*t+k)*t*t)[:,None]
                w=(.0062+.0046*np.sin(PI*t))*(1-.77*t*t)
                c=self.color*rng.uniform(.81,1.42)
                self.veil(p,n,w*1.42,.53*w,c,chart=1,rows=3)
                q=p+n*(w*.62+.0011*t)[:,None]
                self.veil(q,n,w,.26*w,c*1.22,chart=2,rows=2)
                self.strand(q+side*.0033,n,.00051,c)

    def windswept(self):
        # Free curls and asymmetric lengths traced from the portraits.
        if self.index==8:
            self.spray([[7,77,-52],[-16,84,-87],[-23,55,-99],[-15,30,-111],
                        [-15,18,-112],[-2,4,-115],[13,-1,-112]],8,3.9,3.5)
            self.spray([[14,66,-65],[-6,77,-98],[2,53,-107],[3,32,-112],
                        [20,19,-114],[34,22,-106]],6,2.6,4.2)
            self.spray([[18,73,-57],[46,77,-91],[52,48,-102],[65,26,-101],
                        [62,4,-111],[53,-13,-111],[64,-29,-99]],6,3.4,4.7)
            self.spray([[27,72,-43],[52,80,-88],[70,48,-91],[78,17,-91],
                        [71,-8,-88],[80,-20,-66]],5,2.8,4.3)
            self.spray([[42,61,-44],[58,74,-73],[83,56,-82],[96,35,-78],
                        [121,34,-72],[132,46,-65]],7,4.5,5.4)
            self.spray([[21,81,-34],[37,94,-61],[64,75,-80],[97,63,-60],
                        [114,77,-62],[126,72,-66]],6,3.9,5.3)
            self.spray([[-31,81,-31],[-44,94,-53],[-72,75,-57],[-86,55,-35],
                        [-101,52,-17],[-108,65,-14]],7,4.6,5.3)
            self.spray([[-37,68,-34],[-57,76,-48],[-73,52,-48],[-88,29,-33],
                        [-103,32,-19],[-101,45,-6]],6,4.1,4.9)
            self.spray([[25,58,-69],[51,69,-94],[57,46,-108],[55,26,-106],
                        [65,9,-104],[79,8,-95],[85,29,-78]],6,3.2,5.1)
            self.spray([[45,63,-37],[77,79,-66],[91,62,-69],[91,42,-77],
                        [98,29,-73],[118,26,-58],[135,32,-51]],7,3.5,5.3)
            self.spray([[13,64,-59],[-9,79,-105],[-22,53,-119],[-13,37,-126],
                        [-12,22,-121],[-3,8,-119],[8,3,-115]],5,4.2,4.1)
            self.spray([[29,73,-61],[13,83,-97],[21,69,-122],[44,72,-103],
                        [63,94,-78],[81,102,-54]],5,3.4,5.3)
            self.spray([[24,75,-62],[17,98,-84],[-4,83,-102],[-31,66,-116],
                        [-61,68,-102],[-72,82,-74]],4,3.6,5.1)
        if self.index==2:
            self.spray([[-37,62,-57],[-29,66,-92],[-22,46,-109],[-11,26,-113],
                        [-11,9,-115],[-17,-5,-112],[-12,-16,-108]],7,2.6,2.8)
            self.spray([[24,78,-51],[34,88,-95],[23,56,-108],[39,26,-116],
                        [59,6,-106],[69,20,-89]],8,5.2,5.3)
            self.spray([[29,75,-54],[53,78,-90],[64,48,-86],[78,22,-72],
                        [96,25,-54],[104,39,-42]],8,5.4,5.3)
            self.spray([[53,50,-29],[81,62,-55],[103,58,-25],[99,34,-12],
                        [103,5,-6],[89,-9,12],[81,7,16]],8,5.7,7.)
            self.spray([[-31,69,-46],[-53,86,-85],[-66,66,-89],[-76,35,-64],
                        [-90,38,-41],[-96,49,-26]],7,4.1,5.3)
            self.spray([[40,58,-38],[72,93,-53],[98,61,-59],[96,35,-52],
                        [76,16,-68],[87,-1,-44],[111,6,-18]],8,5.1,5.2)
            self.spray([[2,72,-49],[34,104,-69],[83,85,-81],[95,57,-70],
                        [100,41,-46],[121,42,-28],[116,65,-5]],8,5.4,6.1)
            self.spray([[36,79,-37],[63,32,-81],[79,29,-66],[94,56,-69],
                        [80,74,-66],[74,70,-83]],6,5.1,4.9)
            self.spray([[-32,64,-57],[-25,76,-94],[-15,47,-118],[-3,21,-123],
                        [-11,6,-121],[-5,-6,-114],[5,-12,-112]],6,1.99,3.1)
        if self.index==3:
            self.spray([[3,74,-48],[20,91,-94],[24,67,-106],[36,43,-109],
                        [45,24,-109],[43,10,-101]],6,3.4,3.1)
            self.spray([[28,75,-42],[52,89,-64],[64,65,-80],[66,39,-69],
                        [84,26,-39],[89,34,-31]],8,4.9,4.4)
            self.spray([[-26,69,-46],[-47,87,-68],[-69,56,-64],[-82,24,-41],
                        [-92,18,-20],[-94,37,-9]],6,4.0,4.7)
            self.spray([[-37,64,-34],[-19,97,-66],[34,98,-75],[69,79,-54],
                        [84,89,-43],[89,75,-40]],5,2.9,4.6)
            self.spray([[-31,70,-41],[-12,94,-80],[11,88,-103],[34,72,-103],
                        [41,50,-112],[33,34,-119],[39,16,-114]],6,3.4,3.4)
            self.spray([[-41,69,-51],[-11,97,-77],[15,87,-93],[41,80,-96],
                        [57,60,-95],[74,54,-91],[79,71,-85]],6,4.1,4.2)
            self.spray([[-32,71,-33],[-55,91,-59],[-66,55,-79],[-67,42,-71],
                        [-78,29,-63],[-88,31,-42],[-94,44,-25]],7,3.6,4.7)
            self.spray([[29,75,-38],[56,90,-67],[65,74,-86],[70,48,-78],
                        [59,27,-88],[59,17,-87],[62,6,-81]],5,2.8,4.1)
            self.spray([[25,74,-50],[28,81,-92],[39,63,-105],[39,45,-109],
                        [45,27,-107],[46,11,-103],[53,2,-101]],6,3.2,4.5)
            self.spray([[17,76,-31],[48,96,-49],[72,79,-65],[88,55,-62],
                        [90,33,-44],[81,23,-26],[79,11,-17]],7,4.2,5.1)
        if self.index==10:
            self.spray([[12,74,-48],[16,86,-86],[42,58,-88],[52,49,-91],
                        [47,29,-90],[52,23,-83]],5,2.7,6.7)
            self.spray([[7,71,-54],[18,83,-85],[34,62,-99],[27,49,-103],
                        [24,39,-99],[29,29,-97]],5,2.2,4.9)
            self.spray([[39,72,-37],[42,100,-52],[69,78,-66],[72,49,-56],
                        [81,48,-31],[90,65,-28]],6,4.1,5.7)
            self.spray([[-33,67,-34],[-49,81,-55],[-59,64,-73],[-70,41,-62],
                        [-83,41,-44],[-86,57,-33]],6,3.7,5.0)
            self.spray([[-24,67,-51],[-19,83,-89],[8,75,-107],[21,58,-108],
                        [37,45,-107],[33,34,-104],[27,24,-99]],5,2.3,3.9)
            self.spray([[-26,71,-48],[-31,78,-78],[-22,57,-108],[9,48,-112],
                        [30,54,-105],[43,75,-90],[54,74,-79]],5,2.1,5.1,color=self.color*.56)
            self.spray([[41,59,-39],[46,67,-86],[20,68,-108],[-5,77,-113],
                        [-18,83,-93],[-15,94,-74],[-1,101,-64]],6,2.9,4.2)
            self.spray([[48,54,-27],[66,61,-65],[60,44,-75],[43,38,-91],
                        [40,29,-96],[47,18,-93]],5,2.6,4.2)
            self.spray([[28,74,-39],[39,78,-86],[31,68,-101],[41,57,-108],
                        [32,42,-110],[38,37,-101],[54,29,-96]],5,2.7,5.8,color=self.color*.66)
            self.spray([[18,61,-52],[28,87,-69],[12,74,-99],[12,62,-110],
                        [6,57,-115],[-17,66,-110],[-34,59,-98]],5,2.6,7.1,color=self.color*.49)
            self.spray([[-29,76,-28],[-16,93,-52],[-12,95,-73],[-25,72,-99],
                        [-43,69,-102],[-51,75,-92],[-43,91,-70]],6,2.7,6.9,color=self.color*.86)
            self.spray(V([[35,72,-46],[66,74,-68],[71,59,-68],[83,44,-59],
                           [85,30,-45],[78,21,-38]]),6,2.1,4.9)
        if self.index==6:
            for guide,count,width in [
                ([[-37,62,-48],[-15,85,-82],[-3,80,-114],[-8,56,-120],
                  [-6,24,-115],[4,0,-113]],5,1.56),
                ([[-33,72,-45],[-9,81,-90],[13,61,-101],[42,27,-114],
                  [52,-18,-115],[61,-50,-106]],4,1.8),
                ([[-28,75,-39],[-4,92,-83],[28,73,-102],[51,35,-104],
                  [51,-15,-111],[69,-49,-104],[80,-103,-76]],8,4.1),
                ([[-21,75,-41],[11,84,-84],[53,68,-91],[77,31,-89],
                  [90,-3,-78],[94,-61,-61],[102,-99,-41]],8,6.2),
                ([[-33,67,-53],[-4,82,-89],[49,70,-91],[69,22,-93],
                  [85,-7,-92],[95,-56,-84],[115,-73,-67]],5,3.9),
                ([[-32,80,-38],[9,99,-63],[65,72,-67],[87,37,-66],
                  [103,5,-58],[131,-16,-35],[139,-43,-24]],5,2.8),
                ([[-36,70,-46],[2,86,-84],[48,77,-84],[76,61,-87],
                  [104,47,-83],[117,15,-61]],4,2.4),
                ([[-39,71,-38],[5,99,-80],[42,81,-101],[80,43,-99],
                  [96,4,-101],[116,-48,-86],[109,-83,-58]],8,4.3),
                ([[-40,79,-34],[-5,104,-74],[38,95,-98],[74,66,-89],
                  [108,34,-85],[135,-14,-67],[126,-55,-59]],5,2.3),
                ([[-33,65,-58],[-6,94,-107],[29,78,-115],[54,48,-118],
                  [55,17,-121],[47,-9,-115],[52,-38,-101]],4,2.4),
                ([[-39,69,-57],[-14,96,-92],[8,95,-115],[17,80,-115],
                  [9,60,-117],[10,21,-116],[17,-3,-119]],3,1.99),
                ([[-38,73,-51],[3,101,-89],[52,79,-102],[91,39,-92],
                  [120,-16,-90],[130,-62,-60],[114,-91,-61]],6,2.8),
            ]:
                self.spray(guide,count,width,4.41,self.loose,tint('ed8b95')*
                           (.62+.53*ease(.04,.28,np.linspace(0,1,21)))[:,None])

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
            [[ -6,51,-81],[-26,66,-93],[-46,72,-80],[-46,95,-63],[-38,106,-41],[-23,103,-37]],
            [[  4,44,-86],[ 11,56,-94],[ -5,76,-97],[-27,87,-74],[-24,103,-54],[-11,109,-38]],
            [[ 25,39,-79],[ 33,57,-92],[ 20,71,-97],[  4,84,-92],[-12,86,-81],[-16,108,-63]],
            [[ 43,39,-73],[ 44,58,-91],[ 35,72,-90],[ 31,87,-76],[ 38,91,-56],[ 46,95,-37]],
            [[ 54,37,-54],[ 63,45,-67],[ 72,55,-54],[ 81,50,-44],[ 84,42,-25],[ 79,30,-17]],
            [[-34,74,-54],[-40,73,-84],[-38,58,-97],[-23,51,-102],[-22,55,-103],[-28,60,-98]],
            [[ 21,77,-66],[ 22,74,-93],[  2,60,-102],[  5,50,-104],[ 18,42,-99],[ 16,28,-97]],
            [[ 33,81,-58],[ 27,77,-81],[ 38,63,-96],[ 47,50,-92],[ 52,58,-85],[ 48,66,-79]],
            [[ -8,92,-18],[ 11,106,-54],[ 29,97,-62],[ 45,100,-44],[ 43,112,-21],[ 27,119,-17]],
        ]
        for s in (-1,1):
            self.tuft(V([[41,38,-69],[56,46,-70],[69,43,-53],[77,28,-34],[78,18,-20]])*[s,1,1],6.,4.,5,14)
            self.tuft(V([[23,88,-47],[39,94,-59],[57,95,-49],[67,88,-35],[76,95,-26]])*[s,1,1],7.1,4.2,5,17)
        for j,guide in enumerate(guides):
            if j in (7,8,9):self.tuft(guide,6.7,2.8,3,19)
            else:self.tuft(guide,10.5,3.4,5,18)
        self.tuft([[18,62,-74],[28,61,-98],[27,48,-103],[39,34,-102],[47,23,-96],[49,2,-87]],4.2,2.3,3,18)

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
        for k in range(23):
            a=(k-11+rng.uniform(-.48,.48))*.125
            t=np.linspace(0,1,21)
            arch=np.sin(PI*t)**.68
            root,_,_=shape(a,rng.uniform(.11,.33))
            n=V([np.sin(a),0.,-np.cos(a)])
            right=V([np.cos(a),0.,np.sin(a)])
            height=.068+.009*np.sin(a*11)+rng.uniform(-.014,.009)-.016*abs(a)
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

    def cropped_waves(self):
        """Keep the cuts distinct even in a distant silhouette."""
        if self.index==4:
            # Jack's short damp spikes follow the front cowlick.
            rng=self.pattern
            for k in range(150):
                a=rng.uniform(-.98,.98)
                t=np.linspace(0,1,12)
                q=.046+rng.uniform(.06,.41)
                angle=a*(1.-.43*t)+rng.uniform(-.27,.25)*t
                amount=rng.uniform(-.051,.041)
                p,n=self.path(angle,mix(q,amount,t))
                side=unit(np.cross(Y,n))
                lift=rng.uniform(.005,.014)
                pos=lift*(np.sin(t*PI*.88)+.28*np.sin(8*t+k)*t)
                p+=n*(pos-.003*(1-t)**2)[:,None]
                p+=side*(.0044*np.sin(t*5+1.24*k))[:,None]
                p[:,1]-=.013*np.cos(a*3)*t**3
                color=self.color*rng.uniform(.88,1.89)
                w=rng.uniform(.0018,.0049)*(1-.74*t)
                self.veil(p,n,w,.35*w,color,chart=2,rows=2)
                self.strand(p+side*.0012+n*.0024,n,.00053,color)
        if self.index==5:
            # Dain's brown front curls run low across a tapered temple.
            self.spray([[-17,63,-61],[-20,68,-85],[-17,54,-101],[-6,38,-101],
                        [8,44,-99],[12,55,-95],[2,61,-96]],7,4.1,4.3)
            self.spray([[14,69,-52],[17,73,-80],[32,58,-97],[40,43,-94],
                        [31,44,-98],[21,56,-101],[24,62,-93]],6,3.9,4.8)
            self.spray([[-7,74,-50],[-24,72,-81],[-37,51,-92],[-34,39,-96],
                        [-23,43,-98],[-23,56,-94]],7,4.1,4.)
            for s in (-1,1):
                self.spray(V([[27,61,-47],[48,74,-66],[60,48,-77],[53,36,-81],
                              [41,40,-89],[45,51,-89],[55,54,-75]])*[s,1,1],7,4.4,3.9)
            self.spray([[-5,67,-50],[-12,85,-87],[6,68,-109],[21,57,-110],
                        [15,40,-109],[6,37,-105],[-1,45,-105]],8,4.2,4.7)
            self.spray([[9,73,-44],[8,89,-80],[-15,74,-108],[-27,59,-106],
                        [-18,50,-109],[-7,56,-109],[-11,66,-108]],7,4.3,4.1)
        if self.index==9:
            # Garrick's part runs diagonally over one eyebrow.
            self.spray([[8,65,-60],[31,70,-86],[45,54,-94],[45,35,-100],
                        [37,21,-101],[27,31,-107],[26,43,-105]],8,4.6,3.6)
            self.spray([[-21,66,-49],[-19,72,-89],[-4,58,-101],[3,36,-106],
                        [16,31,-104],[25,39,-103],[28,49,-101]],5,3.1,3.2)
            self.spray([[-27,71,-52],[-34,71,-76],[-46,53,-89],[-53,27,-84],
                        [-51,15,-90],[-43,23,-89]],5,2.6,3.7)
            self.spray([[23,69,-45],[41,77,-71],[61,59,-68],[61,38,-79],
                        [55,27,-83],[47,43,-88]],8,3.6,4.6)
            self.spray([[14,81,-37],[9,95,-57],[39,81,-80],[53,59,-98],
                        [46,41,-105],[30,41,-111],[26,55,-110]],7,4.2,6.1)
            self.spray([[-16,69,-57],[-27,85,-77],[-19,71,-105],[6,65,-111],
                        [26,53,-108],[23,35,-112],[8,31,-113]],6,3.9,5.9)
        if self.index in (5,9):
            rng=self.pattern
            for s in (-1,1):
                for k in range(11):
                    a=s*rng.uniform(.63,1.41)
                    v=rng.uniform(.19,.48)
                    c,n=self.path(a,v)
                    x=unit(np.cross(n,Y))
                    t=np.linspace(0,1,18)
                    phase=k+TAU*t*.94
                    p=c+n*(.007*np.sin(PI*t)+.003*t-.003*(1-t)**3)[:,None]
                    p+=.0071*(x*np.cos(phase[:,None])+Y*np.sin(phase[:,None]))
                    w=.0043*(1-.87*t*t)
                    self.veil(p,n,w*1.39,.3*w,self.color,chart=2)
                    self.strand(p+n*.002,n,.00067,self.color*1.37)

    def ringlets(self,shape):
        # Loosen individual coils around the ear and towards the nape,
        # starting just under the dense layer and turning back on themselves.
        rng=self.pattern
        for s in (-1,1):
            for j in range(21):
                a=s*rng.uniform(.65,2.75)
                b=rng.uniform(.08,.34)
                root,_,_=shape(a,b)
                height=rng.uniform(.006,.079)-.047*(abs(a)-1.28)
                height=np.clip(height,-.005,.079)
                n=V([np.sin(a),0.,-np.cos(a)])
                x=V([np.cos(a),0.,np.sin(a)])
                q=self.center+n*V([.099,.0,.105])+Y*height
                t=np.linspace(0,1,22)
                phase=rng.uniform(0,TAU)
                angle=phase+t*TAU*rng.uniform(.92,1.43)
                radius=rng.uniform(.008,.015)
                offset=radius*(x*np.cos(angle[:,None])+Y*np.sin(angle[:,None]))
                offset+=n*(.005*np.sin(angle*.8)+.005*t)[:,None]
                p=mix(root,q+offset,ease(.04,.58,t[:,None]))
                p[:,1]-=t*.016
                p+=n*(.0074*np.sin(PI*t))[:,None]
                w=rng.uniform(.0048,.0081)*(1-.58*t*t)
                c=self.color*rng.uniform(.67,1.28)
                self.veil(p,n,w*1.92,.74*w,c,chart=1)
                self.veil(p+n*.0022,n,w*1.12,.28*w,c*1.24,chart=2,rows=2)
                self.strand(p+n*.0039,n,.00071,c*1.36)
                self.strand(p+n*.0057+x*.003,n,.00046,c*.91)
        self.spray([[-4,78,-55],[15,82,-84],[14,50,-112],[1,35,-117],
                    [6,17,-117],[21,10,-111],[34,18,-112],[32,30,-113]],10,5.4,4.1)
        self.spray([[-36,58,-49],[-48,78,-93],[-44,52,-108],[-23,40,-112],
                    [-24,18,-115],[-44,16,-110],[-51,28,-104]],7,4.8,4.2)
        for s in (-1,1):
            self.spray(V([[15,86,-28],[36,106,-61],[68,84,-59],[65,66,-78],
                          [53,65,-91],[52,85,-73],[60,92,-60]])*[s,1,1],7,4.2,4.7)
            self.spray(V([[48,59,-38],[73,63,-71],[93,40,-61],[107,41,-43],
                          [104,56,-24],[86,67,-22],[84,54,-31]])*[s,1,1],6,4.4,4.5)
            self.spray(V([[62,41,-7],[82,11,-33],[99,6,-24],[108,8,-4],
                          [108,24,24],[94,32,20],[93,18,-1]])*[s,1,1],6,4.3,5.1)

    def forelocks(self,shape,radius):
        rng=self.rng
        # The shorter cuts lift away from the brow and turn under at
        # different heights.
        coiled=self.index in (5,9)
        count=30 if self.index==4 else 42
        for k in range(count):
            t=np.linspace(0,1,15)
            a=(k-(count-1)/2+rng.uniform(-.44,.44))*1.79/count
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
            if self.index==4:width*=.43
            self.lock(p,width,width*.74,n,color,facets=5,tex=.061,soft=.34)
            q=p+n*(width*.66+.0016*t)[:,None]
            self.strand(q,n,.00093,color*1.16)
            q[:,0]+=t*.004*np.sin(5*t+1.47*k)
            q[:,1]-=.007*t**3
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
    return {'Hair':dict(map='groom.webp',normal='groom-n.webp',rough=FINISH[face.index][1],scale=1.05,double=True,alpha=.195)}
