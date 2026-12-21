"""Cut, decorate and rig the uniform. The wearer is represented by clothing
surfaces, never by a skin mesh under the clothes. The hand topology supplies
the fitted glove and its finger articulations.
"""
import os
import sys
import numpy as np
from scipy.interpolate import PchipInterpolator
from mesh import (
    PI, TAU, V, X, Y, Z, Surface, axis_frame, bake_ao, curve, ease, pigment,
    mag, mix, perp, tile, turn, unit,
)
from rig import (
    ANKLE_Y, HIP_Y, HUMERUS, KNEE_Y, arm_frame,
    leg_offset, rig, shoulder, trunk_weights,
)
from human import obj,morph,bones

NIGHT='1f1f24'
BLACK='26262a'
HIDE='303036'
ASH='48464a'
BROWN='3b3433'
SADDLE='443a37'
NICKEL='bcb8b3'
ANTIQUE='857f79'
SILVER='d4d2ca'
STEEL='818389'
FELT='2a292c'
THREAD='645549'

def field(u,v):
    return np.meshgrid(np.linspace(0,1,u),np.linspace(0,1,v))

def region_profile(mesh,points,widths,heights,weights,color,mat,normal,closed=False):
    # Flat strap with a rolled edge. The top surface follows a chosen normal,
    # with matching UV strips on the bevels, so the thread remains continuous.
    points=V(points)
    up=unit(V(normal))
    tangent=unit(np.gradient(points,axis=0))
    if closed:tangent[0]=tangent[-1]=unit(points[1]-points[-2])
    n=perp(tangent,up)
    lateral=np.cross(tangent,n)
    uv=tile(mat,*np.meshgrid(np.linspace(0,1,len(points)),[0,.045,.145,.855,.955,1]))
    profile=V([[-.86,-.82],[-1.,.05],[-.83,.90],[.83,.90],[1.,.05],[.86,-.82]])
    widths=np.broadcast_to(widths,(len(points),))
    heights=np.broadcast_to(heights,(len(points),))
    p=points[None,:,:]+lateral[None,:,:]*widths[None,:,None]*profile[:,0,None,None]+n[None,:,:]*heights[None,:,None]*profile[:,1,None,None]
    mesh.grid(p,weights,color,mat,uv=uv,flip=True,closed=closed)
    return p

def clasp(mesh,center,frame,width,height,weights,color=NICKEL,r=.0022):
    t=np.linspace(0,TAU,17)
    x,y=frame[:,0],frame[:,1]
    def square(v):return np.sign(v)*np.power(np.abs(v),.39)
    p=center+.5*(width*square(np.cos(t))[:,None]*x+height*square(np.sin(t))[:,None]*y)
    mesh.tube(p,r,weights,color,n=6,closed=True,axis=frame[:,2])
    mesh.tube([center-x*width*.55,center,center+x*width*.27],r*.78,weights,color,n=5)

def buckle_at(mesh,center,outward,tangent,width,height,weights,color=NICKEL,r=.0024):
    n=unit(V(outward))
    x=perp(n,V(tangent))
    y=np.cross(n,x)
    clasp(mesh,center,np.stack([x,y,n],axis=1),width,height,weights,color,r)

def plate(mesh,points,weights,color,mat,flip=False,edges=(),edge_color=ANTIQUE,thick=.0016):
    mesh.grid(points,weights,color,mat,flip=flip)
    for edge in edges:
        p=[points[:,0],points[:,-1],points[0],points[-1]][edge]
        mesh.tube(p,thick,weights,edge_color,n=5)
    return points

def stitching(m,path,n,weight,tone='816951',pitch=.0072):
    # Short saddle stitches stand just clear of the leather. Space
    # the threads by distance so they follow the curve evenly.
    length=np.r_[0.,np.cumsum(mag(np.diff(path,axis=0)))]
    at=np.arange(.010,length[-1]-.007,pitch)
    def sample(values):
        return np.stack([np.interp(at,length,v) for v in values.T],axis=1)
    tangent=unit(sample(np.gradient(path,axis=0)))
    up=unit(sample(n))
    lateral=np.cross(up,tangent)
    base=sample(path)+up*.00085
    delta=tangent*.0023
    seam=lateral*.00051
    corners=np.stack([base-delta-seam,base+delta-seam,base+delta+seam,base-delta+seam],axis=1)
    indices=4*np.arange(len(base))[:,None,None]+V([[0,1,2],[0,2,3]])
    square=tile('thread',V([.26,.3,.3,.26]),V([.38,.38,.62,.62]))
    uv=np.broadcast_to(square,(len(base),4,2))
    m.append(corners,indices,uv,weight,tone,normal=np.repeat(up,4,axis=0))

# Shoulder and collar hide occupies the former chainmail inset of the atlas.
EXPOSED='mail'

class Jacket:
    def __init__(self,mesh,male):
        self.m=mesh
        self.male=male
        # Back yoke, shaped waist, shoulder slope, front and back depths.
        # Distinct sleeve settings and proportions for the two cuts.
        cuts=np.array([
            [.886,.146,.105,.108],
            [.914,.161,.110,.120],
            [.967,.159,.110,.128],
            [1.023,.151,.106,.117],
            [1.086,.131,.100,.100],
            [1.130,.125,.099,.096],
            [1.213,.139,.111,.106],
            [1.265,.150,.129,.113],
            [1.316,.159,.138,.120],
            [1.372,.165,.123,.116],
            [1.413,.170,.100,.101],
            [1.440,.159,.083,.088],
            [1.462,.131,.078,.078],
            [1.480,.091,.069,.072],
            [1.489,.044,.044,.048]
        ])
        if male:
            cuts[:,1]+=V([.008,.005,.004,.006,.019,.022,.024,.028,.025,.022,.020,.015,.014,.006,.004])
            cuts[:,2]+=V([0,0,0,.004,.010,.014,.010,.002,.001,.008,.010,.007,.005,.003,.002])
            cuts[:,3]+=.007
        self.silhouette=PchipInterpolator(cuts[:,0],cuts[:,1:],extrapolate=True)

    def at(self,a,y,offset=0):
        a,y=np.broadcast_arrays(a,y)
        widths=self.silhouette(np.clip(y,.886,1.489))
        s=np.sin(a)
        c=np.cos(a)
        front=np.where(c<0,widths[...,1],widths[...,2])
        # The side seams stretch between the cinched waist and the armhole.
        # Creases start at either seam, losing height as they approach the
        # front placket. Keep all layers on the same contour, even the laces.
        panel=np.abs(s)
        flank=panel**1.3
        drape=0.
        for height,lean,bend,lift in [
                (1.106,.013,-.042,.0071),(1.145,-.018,-.043,.0081),
                (1.172,.027,-.039,.0061),(1.240,-.042,-.058,.0052),
                (1.277,.037,.037,.0041)]:
            t=(y-height-lean*s-bend*panel**2+.008*np.sin(a*3+height*52))/.013
            drape+=lift*(np.exp(-(t-.87)**2)-.8*np.exp(-(t+.34)**2))*(.46+.59*flank)
        drape+=.0036*np.sin(197*y+6*s+2.1*np.sin(3*a))*flank*ease(1.30,1.11,y)*ease(1.066,1.122,y)
        x=(widths[...,0]+offset+drape)*s
        # The sternum lies behind the two front planes. Shoulder blades and
        # the shallow groove between them continue into the back yoke.
        depth=np.exp(-((y-1.307)/(.097 if self.male else .070))**2)
        ridge=np.exp(-((panel-.49)/.30)**2)
        breast=(.008 if self.male else .015)*depth*ridge
        back=.008*np.exp(-((y-1.355)/.122)**2)*(ridge-.59*np.exp(-(s/.25)**2))
        shape=np.where(c<0,breast,back)
        z=(front+shape+offset+drape)*c
        z+=.004*ease(1.07,1.3,y)-.007*ease(1.42,1.49,y)
        # Cut away the front beneath the split stand collar.
        z+=.050*ease(1.398,1.463,y)*ease(-.65,-1.,c)
        return np.stack([x,y,z],axis=-1)

    def n(self,a):
        a=V(a)
        return np.stack([np.sin(a),a*0,np.cos(a)],axis=-1)

    def sew(self,a,y,width,color,mat='belt',offset=.008,thickness=.0027,weights=trunk_weights,closed=False):
        return region_profile(self.m,self.at(a,y,offset),width,thickness,weights,color,mat,self.n(a),closed=closed)

    def shell(self):
        u,v=field(18,12)
        a=TAU*u
        y=.973+v*.504
        self.m.grid(self.at(a,y,-.002),trunk_weights,FELT,'wool',closed=True)
        for side in [-1,1]:
            u,v=field(9,25)
            a=side*(.84+.11*np.sin(v*PI)+u*(1.32-.18*v))
            y=.970+v*.411
            p=self.at(a,y,.0035)
            plate(self.m,p,trunk_weights,BLACK,'wool',flip=side<0,edges=(0,1),edge_color=HIDE)

            # Long back and breast panels sit in stitched seams. Leave a
            # channel at the spine for a narrow strip of flexible knit.
            u,v=field(16,36)
            y=.976+v*.453-.031*v*u**3
            arc=.021+u*(.87+.26*v**2)
            a=side*arc
            p=self.at(a,y,.005)
            plate(self.m,p,trunk_weights,HIDE,'hide',flip=side<0,edges=(0,1),edge_color=ASH,thick=.0013)
            a=PI-side*arc
            p=self.at(a,y,.005)
            plate(self.m,p,trunk_weights,HIDE,'hide',flip=side>0,edges=(0,1),edge_color=ASH,thick=.0013)
            # Curved inset seams follow the waist and continue into the yoke.
            t=np.linspace(0,1,29)
            a=side*(.58+.065*t+.15*np.sin(PI*t))
            y=1.024+.377*t
            for seam in (a,PI-a):
                self.sew(seam,y,.004,BLACK,'thread',offset=.006,thickness=.0012)

            # A high, segmented yoke crosses the shoulders, leaving
            # clearance under the raised collar and articulated caps.
            u,v=field(16,11)
            a=side*(.014+u*1.557)
            lower=1.365+.023*np.sin(PI*u)+.016*u
            for back in (True,False):
                angle=a if back else PI-a
                ca=np.cos(angle)
                to_throat=ease(-.3,-1.,ca)
                bottom=self.at(angle,lower,.009)
                x=np.sin(angle)*.084
                y=1.468-.056*to_throat-.005*ca
                z=ca*(.073+.026*to_throat)-.007
                inside=np.stack([x,y,z],axis=-1)
                arc=unit(self.n(angle)+Y*.76)
                p=mix(bottom,inside,v[...,None])
                p+=arc*(np.sin(v*PI)*(.012-.009*to_throat))[...,None]
                plate(self.m,p,trunk_weights,'373638',EXPOSED,
                      flip=(side<0)==back,edges=(0,1,2) if back else (1,2),edge_color=BLACK,thick=.0019)
                stitching(self.m,p[1],arc[1],trunk_weights)

        # A small, weathered academy stamp on the back of the tunic.
        u,v=field(15,13)
        a=(u-.5)*.80
        y=1.218+.119*v+.027*abs(2*u-1)*(1-v)
        p=self.at(a,y,.0077)
        self.m.grid(p,trunk_weights,'8d9395',uv=tile('sigil',u,1-v))
        for q in [p[:,0],p[:,-1],p[0],p[-1]]:
            self.m.tube(q,.0016,trunk_weights,BLACK,'hide',n=4)
        y=np.linspace(1.04,1.414,31)
        self.sew(np.full_like(y,PI),y,.008,BLACK,'welt',
                 offset=.010+.012*ease(1.36,1.416,y),thickness=.0021)
        # Knit facing underneath the leather follows a moving neck.
        w={'Chest':.78,'Neck':.22}
        u,v=field(33,5)
        a=TAU*u
        x=np.sin(a)*(.122-.087*v)
        y=1.410+.064*v-.035*v*ease(-.56,-1.,np.cos(a))
        z=np.cos(a)*(.087-.050*v)-.006
        self.m.grid(np.stack([x,y,z],axis=-1),w,NIGHT,'wool',closed=True)

    def collar(self,index):
        # Open-neck, low stand and high stand variations all share a fitted
        # back. Measure at the nape and left and right points of the split.
        height,gap,turn=[
            (74,.19,-.02),(83,.33,.06),(64,.48,-.09),(72,.31,-.04),
            (74,.44,.03),(71,.25,.01),(77,.36,-.05),(70,.37,.05),
            (83,.67,-.10),(79,.37,.06),(71,.32,-.04)
        ][index]
        weight={'Chest':.72,'Neck':.28}
        u,v=field(35,8)
        t=2*u-1
        a=t*(PI-.049-(gap-.049)*v**1.12)+turn*v*v
        c=np.cos(a)
        near=ease(.28,-.95,c)
        # The stand is cut on a bias. It rises over the nape, and its
        # slender halves fall away below the chin at different angles.
        width=.080 if self.male else .073
        x=np.sin(a)*(.108*(1-v)+width*v-.002*np.sin(PI*v))
        z=c*(.096-.033*v-.004*np.sin(PI*v)+.002*c)-.013
        y=1.439-.025*near+.001*c+v*(.083+(height*.001-.083)*near)
        y+=.003*v*np.sin(PI*u)+.003*np.sin(2*a+.9)*v
        y+=.007*near*v*(.5+t*turn*6.)+.003*np.sin(2*PI*v+.35)*near
        z-=.021*near*(1-v)**2
        p=np.stack([x,y,z],axis=-1)
        n=self.n(a)
        plate(self.m,p,weight,'343337',EXPOSED,edges=(0,1,3),edge_color=BLACK,thick=.0019)
        stitching(self.m,p[-2],n[-2],weight,'96795e')
        lining=p[0]*V([.80,1.,.76])-Y*.006
        self.m.grid(np.stack([lining,p[0]]),weight,BLACK,'hide')
        # Keep a short second row of stitches just above the base seam.
        self.m.tube(p[2],.0013,weight,BLACK,'welt',n=4)
        stitching(self.m,p[3],n[3],weight,'5a4b43',.0082)
        # A slim facing closes the bottom of the split. It overlaps the
        # cut edge of the neck skin even as a lowered head turns sideways.
        u,v=field(9,4)
        opening=mix(p[:4,:1],p[:4,-1:],u[...,None])
        opening[...,1]-=.006*v*np.sin(PI*u)
        opening[...,2]+=.001-.003*np.sin(PI*u)
        self.m.grid(opening,weight,NIGHT,'wool',flip=True)
        self.m.tube(opening[-1],.0016,weight,BLACK,'welt',n=5)
        for i in (1,-2):
            self.m.rivet(p[4,i],n[4,i],.0031,weight,STEEL,n=6)
        if index in (6,7):
            # Imogen and Bodhi wear the two pips on the split stand.
            for k in (2,4):
                tangent=unit(p[4,k+1]-p[4,k-1])
                normal=unit(np.cross(tangent,p[5,k]-p[3,k]))
                silver_star(self.m,p[4,k]+normal*.002,normal,weight,.0125)

    def belt(self):
        # Leather backing keeps the belt and its keeper tabs snug over the
        # lower ribs, including on the inside of a deep torso bend.
        u,v=field(37,8)
        a=TAU*u
        y=.976+.089*v
        radius=.004+.009*ease(.976,.993,y)*ease(1.065,1.043,y)
        self.m.grid(self.at(a,y,radius),'Pelvis',NIGHT,'hide',closed=True)
        # Leather waist belt and second cinch. Small fittings descend a little
        # with the weight of the dagger sheath.
        a=np.linspace(0,TAU,47)
        y=1.035-.010*np.sin(a)
        self.sew(a,y,.025,'37363b','belt',offset=.018,thickness=.004,weights='Pelvis',closed=True)
        y=.994+.024*np.sin(a-.42)
        self.sew(a,y,.012,'2f2f32','welt',offset=.019,thickness=.003,weights='Pelvis',closed=True)
        for a0 in [-2.63,-1.8,-1.1,-.64,.04,.78,1.22,1.85,2.52]:
            y=1.035-.010*np.sin(a0)
            self.sew(np.full(7,a0),np.linspace(y-.030,y+.029,7),.010,'39383b','welt',.025,.0024,'Pelvis')
            self.m.rivet(self.at(a0,y+.014,.028),self.n(a0),.0036,'Pelvis',ANTIQUE)
        center=self.at(PI,1.036,.029)
        buckle_at(self.m,center,-Z,X,.070,.052,'Pelvis',color=NICKEL,r=.003)
        self.m.rivet(center+X*.022,-Z,.007,'Pelvis',ANTIQUE,n=10)
        for a0 in np.linspace(.25,2.41,9):
            for a1 in (a0,-a0):
                y=1.035-.010*np.sin(a1)
                self.m.rivet(self.at(a1,y,.023),self.n(a1),.0034,'Pelvis',ANTIQUE,n=6)

    def tails(self):
        for side,label in [(-1,'L'),(1,'R')]:
            # Notched jacket hem, divided for riding. Each flap gets its own
            # secondary bone to clear the thigh when stepping onto stone.
            u,v=field(16,12)
            a=side*(.055+u*1.93+.086*(1-v))
            y=.791+.218*v+.117*(1-v)*u**1.37-.018*np.sin(PI*u)
            w=.182+.026*(1-v)
            z=.145+.063*(1-v)
            point=np.stack([np.sin(a)*w,y,np.cos(a)*z+.008],axis=2)
            def coat(p):
                t=1-ease(.835,.998,p[:,1])
                leg=ease(.11,.19,np.abs(p[:,0]))*t
                return {'Pelvis':1-t,'Skirt'+label:t-leg,'Thigh'+label:leg}
            plate(self.m,point,coat,'353437','hide',flip=side<0,edges=(0,1,2),edge_color='5d4f43',thick=.0026)
            self.m.tube(point[1]+Z*.0014,.0016,coat,ANTIQUE,n=5)
            self.m.tube(point[2]+Z*.0012,.0011,coat,'66574c',n=5)
            for i in range(2):
                self.m.rivet(point[2+i*2,2],Z,.0048,coat,ANTIQUE,n=6)

    def build(self):
        self.shell()
        self.belt()
        self.tails()

class Sleeve:
    def __init__(self,m,male,side):
        self.m=m
        self.male=male
        self.s=side
        self.suffix='R' if side==1 else 'L'
        self.top=shoulder(side,male)
        self.frame=arm_frame(side)
        self.upper='Upper'+self.suffix
        self.fore='Fore'+self.suffix
        self.hand='Palm'+self.suffix
        self.clav='Shoulder'+self.suffix
        self.cap='Yoke'+self.suffix
        self.scale='Scale'+self.suffix
        self.elbow='Elbow'+self.suffix
        self.cuff='Cuff'+self.suffix
        self.size=1.06 if male else .96
        # Depth along the sleeve, radius along outside seam and front.
        curve=np.array([
            [-.045,.012,.015],[-.033,.030,.034],[-.012,.052,.056],
            [.026,.060,.065],[.074,.063,.066],[.130,.060,.065],
            [.185,.055,.059],[.235,.050,.055],[.276,.046,.048],
            [.310,.044,.045],[.337,.046,.049],[.382,.048,.051],
            [.428,.045,.046],[.480,.040,.040],[.527,.033,.034],
            [.567,.029,.032],[.597,.027,.034]
        ])
        self.cut=PchipInterpolator(curve[:,0],curve[:,1:]*self.size)

    def at(self,a,d,offset=0.):
        a,d=np.broadcast_arrays(a,d)
        q=self.cut(d)
        # A soft, offset triceps plane descends behind the elbow. The
        # extensor muscles of the forearm narrow into the glove opening.
        biceps=np.exp(-((d-.166)/.076)**2)
        lower=np.exp(-((d-.408)/.098)**2)
        bias=.0032*biceps*np.sin(2*a+.42*self.s)
        bend=a*self.s+3.5*(d-.406)
        bias+=lower*(.0024*np.cos(3*bend-.47)+.0014*np.sin(4*bend+.36))
        bias+=.0012*np.cos(7*bend)*np.exp(-((d-.511)/.037)**2)
        radial=offset+bias
        x=np.sin(a)*(q[...,0]+radial)+self.s*(.0015*biceps+.0023*lower)
        z=np.cos(a)*(q[...,1]+radial)-.0023*lower-.0027*biceps
        p=np.stack([x,-d,z],axis=-1)
        return p@self.frame.T+self.top

    def n(self,a):
        return np.stack([np.sin(a),0*a,np.cos(a)],axis=-1)@self.frame.T

    def weights(self,p):
        distance=(self.top-p)@self.frame[:,1]
        upper=ease(-.051,.071,distance)
        lower=ease(HUMERUS-.060,HUMERUS+.052,distance)
        hand=ease(.548,.597,distance)
        cap=2*np.minimum(upper,1-upper)
        elbow=2*np.minimum(lower,1-lower)
        cuff=2*np.minimum(hand,1-hand)
        return {self.clav:1-upper-.5*cap,self.cap:cap,
                self.upper:upper-lower-.5*(cap+elbow),self.elbow:elbow,
                self.fore:lower-hand-.5*(elbow+cuff),self.cuff:cuff,self.hand:hand-.5*cuff}

    def strap(self,d,width,offset,mat='belt',color=BROWN,fasten=True):
        a=np.linspace(0,TAU,23)
        region_profile(self.m,self.at(a,d,offset),width,.0024,self.weights,color,mat,self.n(a),closed=True)
        if fasten:
            angle=V(self.s*1.13)
            buckle_at(self.m,self.at(angle,d,offset+.003),self.n(angle),self.frame[:,2],.026,2*width+.005,self.weights,ANTIQUE,.0017)
            self.m.rivet(self.at(self.s*.68,d,offset+.004),self.n(self.s*.68),.0032,self.weights,ANTIQUE,n=6)

    def body(self):
        u,v=field(20,47)
        a=u*TAU
        # Keep the loops close together in the bunched cloth above the elbow.
        d=np.interp(v,[0,.11,.71,.905,1],[.583,.341,.135,.049,-.044])
        folds=.0014*np.sin(5*a+24*d)*ease(.075,.133,d)
        for k,(center,width,lift,angle) in enumerate([
                (.086,.011,.0048,.016),(.121,.012,.0061,-.022),(.159,.010,.0072,.029),
                (.199,.014,.0076,-.026),(.234,.010,.0072,.018),
                (.267,.009,.0085,.018),(.303,.011,.0062,-.015)]):
            t=(d-center-angle*np.cos(a+.32*k)-.008*np.sin(2*a+k*self.s)) / width
            weight=.26+.60*ease(-.55,.98,np.cos(2*a+self.s*1.19*k))
            folds+=weight*lift*(np.exp(-t*t)-.61*np.exp(-(t-1.38)**2))
        p=self.at(a,d,folds-.006*ease(.286,.35,d)*(1-ease(.549,.574,d))-.008*ease(.570,.584,d))
        shade=pigment(FELT)*(1.+32*folds[...,None])
        self.m.grid(p,self.weights,shade,'wool',closed=True)
        # A fitted armpit gusset joins the torso during overhead reaches.
        u,v=field(11,10)
        a=self.s*(-PI+u*PI)
        d=.122-.164*v
        p=self.at(a,d,-.005)
        blend=ease(.21,.94,v)[...,None]
        chest=V([self.s*(.156 if self.male else .14),1.369,0.])+np.stack([0*a,.025*v,np.cos(a)*.071],axis=-1)
        p=mix(p,chest,blend)
        t=ease(.17,.91,v)
        gusset={'Chest':t*t,self.cap:2*t*(1-t),self.upper:(1-t)**2}
        self.m.grid(p,gusset,NIGHT,'wool',flip=self.s<0)
        a=np.full(13,self.s*.19)
        d=np.linspace(.113,.264,len(a))
        self.m.tube(self.at(a,d,.002),.0016,self.weights,ASH,'thread',n=4)
        self.strap(.556,.013,.005,'belt',HIDE,False)
        self.strap(.573,.007,.003,'welt',NIGHT,False)
        # A flexible gusset closes the wrist under the stiff binding.
        # Pronating the hand compresses one side and stretches the other.
        u,v=field(15,5)
        a=TAU*u
        d=.560+.043*v
        x=np.sin(a)*(.032-.011*v*v)-self.s*.004*v
        z=np.cos(a)*(.036-.004*v*v)
        p=np.stack([x*self.size,-d,z*self.size],axis=-1)@self.frame.T+self.top
        self.m.grid(p,self.weights,'2b292d','hide',closed=True)

    def lame(self,j):
        # Extra overlapping lames below the shoulder cap.
        u,v=field(16,8)
        a=self.s*(-.27+3.68*u)
        crown=np.sin(PI*u)**1.4
        d=.054+j*.029-.030*(1.-crown)-v*(.071-.012*j)
        radial=.007+.0038*crown+.0018*np.cos(PI*(v-.24))-.0034*j
        p=self.at(a,d,radial)
        joint=self.scale if j==1 else self.upper
        plate(self.m,p,joint,'353336',EXPOSED,flip=self.s<0,
              edges=(0,1,2),edge_color=BLACK,thick=.0017)
        stitching(self.m,p[1],self.n(a[1]),joint)
        for k in [2,13]:
            self.m.rivet(p[2,k]+self.n(a[2,k])*.001,self.n(a[2,k]),.0034,joint,STEEL,n=6)

    def shoulderplate(self):
        # One continuous piece of moulded leather. The cut follows the arm
        # around the lower edge, then turns in over the shoulder toward the
        # collar. A fitted overlap covers the transition into the yoke.
        u=np.linspace(0,1,21)
        a=self.s*(-.24+(PI+.48)*u)
        arch=np.sin(PI*u)
        arc=np.cos(PI*u)
        d=.027+.027*arch**1.15
        r=.008+.002*arch
        x=abs(self.top[0])
        def saddle(base,span,y,rise,z):
            return np.stack([self.s*(base+span*arch),y+rise*arch**.87,z*arc],axis=-1)
        guides=[
            self.at(a,d,r),
            self.at(a,d*.67,r),
            self.at(a,.016,r),
            self.at(a,-.002+.008*(1-arch)**2,r),
            saddle(x-.040,.088,1.412,.052,.081),
            saddle(x-.059,.055,1.414,.059,.087),
            saddle(x-.078,.032,1.417,.063,.089),
            saddle(x-.106,.010,1.424,.056,.085)
        ]
        p=curve(guides,np.linspace(0,1,18),True)
        profile=np.linspace(0,1,len(p))[:,None]
        p[...,1]-=.010*ease(.71,1.,u)*(1.-profile)**.29
        p[...,1]+=.004*ease(1.,.12,profile)*np.sin(2*PI*u+.12*self.s)
        p[...,0]+=.0016*self.s*np.sin(3*PI*u+.71)*np.sin(profile*PI)
        p[...,2]+=.0015*np.sin(5*PI*u+.32)*np.sin(profile*PI)
        p[...,2]*=1.-.075*ease(.48,1.,profile)
        normals=unit(np.cross(np.gradient(p,axis=1),np.gradient(p,axis=0)))*self.s
        def weight(points):
            # The collar end stays on the torso. Further out the cap can
            # pivot with the arm without pulling the neckline out of shape.
            d=(self.top-points)@self.frame[:,1]
            collar=ease(x+.011,.095,abs(points[:,0]))*ease(.033,-.028,d)
            high=ease(.039,-.024,d)
            return {'Chest':collar,self.cap:(1-collar)*high,self.scale:(1-collar)*(1-high)}
        m=self.m
        # The lip rolls under the top plate and onto the lined sleeve.
        bottom=self.at(a,d-.006,-.006)
        m.grid(np.stack([bottom,p[0]]),weight,NIGHT,'wool',flip=self.s<0)
        plate(m,p[:8],weight,'37363a',EXPOSED,flip=self.s<0,edges=(0,1,2),edge_color=BLACK,thick=.0017)
        stitching(m,p[1],normals[1],weight)
        n=normals[7:]
        q=p[7:]+n*.0020
        m.grid(np.stack([p[7],q[0]]),weight,BLACK,'hide',flip=self.s<0)
        plate(m,q,weight,'39383a',EXPOSED,flip=self.s<0,edges=(0,1,2,3),edge_color=BLACK,thick=.0021)
        stitching(m,q[1],n[1],weight)
        stitching(m,q[-2],n[-2],weight)
        # A return underneath the inner rim keeps the overlap closed as
        # the shoulder rolls forward when the forearms cross.
        rim=np.concatenate([q[:,0],q[-1,1:],q[-2::-1,-1]])
        lining=rim.copy()
        lining[:,0]*=.83
        lining[:,1]-=.021
        lining[:,2]*=.68
        m.grid(np.stack([rim,lining]),weight,NIGHT,'hide',flip=self.s<0)
        for k in (3,-4):
            for patch,axes,col in ((p,normals,STEEL),(q,n,ANTIQUE)):
                v=axes[2,k]
                m.rivet(patch[2,k]+v*.001,v,.0044,weight,col,n=7)
        for k in (1,-2):
            v=n[-3,k]
            m.rivet(q[-3,k]+v*.0006,v,.004,weight,STEEL,n=6)

    def fingertips(self,p,tri,uv,weights,cut,distal):
        # Split the hand at the four first joints and the thumb joint.
        # Interpolate each new vertex on its parent edge so that the new
        # seam and its two sides stay together when the grip curls shut.
        from mesh import norms
        corners=V(tri)
        normal=norms(p,corners)
        # The shallow nail beds face away from the palm. A restrained
        # highlight follows the tips under closed or half gloves.
        back=normal@self.frame[:,0]*self.s
        nail=distal*ease(.45,.8,back)
        lanes=np.column_stack([p,normal,uv,*weights.values(),nail])
        exposed=cut>0
        across=np.ptp(exposed[corners].astype(int),axis=1).astype(bool)
        edge_ids={}
        new=[]
        cuffs=[]
        pieces=[[],[]]
        for face in corners[across]:
            polys=[[],[]]
            ends=[]
            for a,b in zip(face,np.roll(face,-1)):
                polys[int(exposed[a])].append(a)
                if exposed[a]==exposed[b]:continue
                key=tuple(sorted((a,b)))
                if key not in edge_ids:
                    t=cut[a]/(cut[a]-cut[b])
                    edge_ids[key]=len(p)+len(new)
                    new.append(mix(lanes[a],lanes[b],t))
                k=edge_ids[key]
                ends.append(k)
                for poly in polys:poly.append(k)
            cuffs.append(ends)
            for part,poly in zip(pieces,polys):
                for j in range(2,len(poly)):part.append([poly[0],poly[j-1],poly[j]])
        lanes=np.vstack([lanes,new])
        def bind(samples):
            return {name:samples[:,8+i] for i,name in enumerate(weights)}
        for i,part in enumerate(pieces):
            faces=np.vstack([part,corners[~across&(exposed[corners[:,0]]==i)]])
            ids,indices=np.unique(faces,return_inverse=True)
            data=lanes[ids]
            # Only the fingertips occupy the neutral suede inset. The runtime
            # restores the selected skin colour there for half gloves.
            tex=tile('matte' if i else 'hide',data[:,6],data[:,7])
            tint=pigment('333137')*(1.+data[:,[-1]]*V([.33,.23,.39]))
            self.m.append(data[:,:3],indices.reshape(-1,3),tex,bind(data),tint,normal=data[:,3:6])

        rim=lanes[len(p):]
        above=unit(rim[:,3:6])
        along=perp(above,self.frame[:,1])
        lifted=rim[:,:3]+.0009*above
        band=np.vstack([lifted+.0026*along,lifted-.0014*along])
        a,b=(V(cuffs)-len(p)).T
        c,d=a+len(rim),b+len(rim)
        halves=np.vstack([np.column_stack([a,b,c]),np.column_stack([c,b,d])])
        strip=np.vstack([rim,rim])
        tex=tile('welt',strip[:,6],np.repeat([.05,.95],len(rim)))
        self.m.append(band,halves,tex,bind(strip),'3f3835',normal=strip[:,3:6])

    def glove(self):
        p=morph({'caucasian-female-young':.67,'caucasian-male-young':.33,'universal-female-young-maxmuscle-averageweight':.27})
        b=bones(p)
        wrist=b['wrist.R'][0]
        down=unit(b['finger3-1.R'][0]-wrist)
        forward=perp(down,b['finger2-1.R'][0]-b['finger5-1.R'][0])
        lateral=np.cross(down,forward)
        hand=(p-wrist)@np.stack([lateral,-down,-forward],axis=1)
        hand*=V([.109,.099,.102])*self.size
        raw=obj()
        indices=raw.faces[:,:,0]
        cut=(hand[:,1]<.030)&(mag(hand)<.234)
        indices=indices[cut[indices].all(1)]
        used,tri=np.unique(indices,return_inverse=True)
        tri=tri.reshape(-1,3)
        if self.s<0:tri=tri[:,::-1]
        local=hand[used]
        local[:,0]*=self.s
        uv=np.column_stack([np.clip((local[:,2]+.105)/.206,0,1),np.clip(.14-local[:,1]*4.2,.0,1.)])
        # The thumb opposes the closing fingers. Keep it separate around
        # the palm so it can wrap a rope or a bar.
        from human import WEIGHTS
        lookup=np.zeros(len(p))
        for i in (1,2,3):
            for idx,k in WEIGHTS[f'finger1-{i}.R']:lookup[idx]+=k
        thumb=np.minimum(lookup[used],1.)
        # A closer finger spread keeps adjacent pads alongside one another
        # when the hand takes a grip, while retaining an opposing thumb.
        for finger,length,shift in [(2,.162,.014),(3,.174,-.006),(4,.161,-.018),(5,.128,-.019)]:
            lookup.fill(0)
            for j in (1,2,3):
                for idx,k in WEIGHTS[f'finger{finger}-{j}.R']:lookup[idx]+=k
            t=ease(.074,length,-local[:,1]/self.size)
            local[:,2]+=shift*self.size*t*np.minimum(lookup[used],1.)
        distal=np.zeros_like(thumb)
        for finger in range(1,6):
            lookup.fill(0)
            for idx,k in WEIGHTS[f'finger{finger}-3.R']:lookup[idx]=k
            mask=lookup[used]>.61
            height=local[mask,1]
            distal[mask]=ease(.016,.010,(height-height.min())/self.size)
        points=local@self.frame.T+self.m.rig[self.hand][1]
        d=-local[:,1]+local[:,2]*.15
        curl=ease(.075*self.size,.10*self.size,d)*(1-thumb)
        tip=ease(.110*self.size,.133*self.size,d)*(1-thumb)
        weights={self.hand:1-curl-thumb,'Fingers'+self.suffix:curl-tip,'Tips'+self.suffix:tip,'Thumb'+self.suffix:thumb}
        cut=mix(d-.105*self.size,-local[:,1]-.059*self.size,thumb)
        self.fingertips(points,tri,uv,weights,cut,distal)
        # A shaped, padded back fits over the knuckles. Keep the underside
        # of the fingers unobstructed for the ledge and cylinder grips.
        u,v=field(13,10)
        z=(u-.5)*(.049+.015*np.sin(.78*PI*v))
        y=-.013-v*(.063+.010*np.sin(u*PI)-.004*u)
        x=.020-.008*ease(.23,1.1,v)-.033*(u-.5)**2
        x+=.0014*np.sin(PI*v)**2*np.cos(u*6*PI+.8)
        local=np.stack([x*self.s,y,z],axis=-1)*self.size
        p=local@self.frame.T+self.m.rig[self.hand][1]
        n=unit(np.cross(np.gradient(p,axis=1),np.gradient(p,axis=0)))*self.s
        plate(self.m,p,self.hand,HIDE,'hide',flip=self.s<0,edges=(0,1,3),edge_color='514840',thick=.0011)
        stitching(self.m,p[-2],n[-2],self.hand)
        for k in (2,5,8,11):
            self.m.rivet(p[-3,k],n[-3,k],.0033,self.hand,STEEL,n=6)
            line=p[3:-3,k]+n[3:-3,k]*.0005
            self.m.tube(line,.0012,self.hand,'4a4342','hide',n=4)

    def build(self):
        self.body()
        self.shoulderplate()
        self.glove()

def trousers(m,male):
    cloth=obj(group_name='helper-tights')
    sex='male' if male else 'female'
    ref=morph({f'caucasian-{sex}-young':.60,f'african-{sex}-young':.26,f'asian-{sex}-young':.14,f'universal-{sex}-young-maxmuscle-averageweight':.40})
    sk=bones(ref)
    hip,knee,ankle=[sk[name][0] for name in ['upperleg01.R','lowerleg01.R','foot.R']]
    p=ref*np.array([-1,1,-1])
    scale=(HIP_Y-KNEE_Y)/(hip[1]-knee[1])
    y=HIP_Y+(p[:,1]-hip[1])*scale
    centerx=np.interp(y,[ANKLE_Y,KNEE_Y,HIP_Y],[-ankle[0],-knee[0],-hip[0]])*scale
    centerz=np.interp(y,[ANKLE_Y,KNEE_Y,HIP_Y],[-ankle[2],-knee[2],-hip[2]])*scale
    fitted=leg_offset(male)
    target=np.abs(p[:,0])*scale-centerx+fitted
    x=mix(target,np.abs(p[:,0])*scale*.984,ease(.763,.947,y))
    z=(p[:,2]*scale-centerz)*1.024
    # Tailor the trouser legs to the boot tops and cinches. The source
    # pattern provides natural joint loops, while these profiles establish
    # the same contact surface for the body, seams and hardware.
    profile=PchipInterpolator([.33,.397,.430,.472,.510,.557,.600,.676,.738,.795,.837,.910,.970,1.030,1.065],np.array([
        [.048,.049,.017],[.053,.052,.012],[.056,.054,.010],
        [.059,.060,.009],[.060,.061,.002],[.062,.064,-.003],
        [.065,.074,-.009],[.075,.086,-.015],[.083,.093,-.015],
        [.086,.098,-.011],[.090,.101,.003],[.092,.106,.005],
        [.084,.117,.004],[.071,.098,.002],[.060,.090,.002]]))
    def leg(a,y,s,off=0.):
        a,y=np.broadcast_arrays(a,y)
        w=profile(y)
        return np.stack([fitted*s+(w[...,0]+off)*np.sin(a),y,(w[...,1]+off)*np.cos(a)+w[...,2]],axis=-1)
    env=profile(np.clip(y,.33,1.065))
    angle=np.arctan2((x-fitted)/env[:,0],(z-env[:,2])/env[:,1])
    t=ease(.833,.923,y)
    x=mix(fitted+np.sin(angle)*env[:,0],x*.965,t)
    z=mix(np.cos(angle)*env[:,1]+env[:,2],z*.975,t)
    # Smooth the short transition from the inner thighs to the waistband.
    # The centre seam should lie behind the front faces of the two legs.
    fly=ease(.822,.917,y)*ease(1.01,.949,y)*ease(.103,.025,x)*ease(-.033,-.082,z)
    z+=fly*(.026 if male else .012)
    # Slip the upper pattern under the short, fitted jacket.
    narrow=ease(.926,1.006,y)
    x*=1-.132*narrow
    z*=1-.198*narrow
    # Fine leather folds under and behind the knee, with stress lines
    # beneath the thigh bindings.
    folds=.0034*np.sin((y-.513)*124+2.25*np.cos(angle*2))*np.exp(-((y-.55)/.078)**2)
    folds+=.0034*np.sin(y*140+1.4*np.sin(angle))*np.exp(-((y-.757)/.117)**2)
    # Slanting creases above the legs and a shallow stitched front opening.
    ease_front=ease(-.025,-.076,z)
    folds+=.0046*ease_front*np.sin(132*y-44*x)*np.exp(-((y-.877)/.098)**2)
    z+=ease_front*ease(.839,.939,y)*(.009*np.exp(-(x/.016)**2)-.0037*np.exp(-((x-.023)/.01)**2))
    x+=np.sin(angle)*folds
    z+=np.cos(angle)*folds
    points=np.stack([np.sign(p[:,0])*x,y,z],axis=-1)
    selected=cloth.faces[:,:,0]
    selected=selected[((y[selected].min(1)>.338)&(y[selected].max(1)<1.061))]
    ids,indices=np.unique(selected,return_inverse=True)
    indices=indices.reshape(-1,3)
    points=points[ids]
    y=points[:,1]
    x=points[:,0]
    z=points[:,2]
    lower=1-ease(.464,.583,y)
    top=ease(.818,.985,y)
    side=ease(-.039,.039,x)
    weights={'Pelvis':top,'ThighR':(1-lower-top)*side,'ThighL':(1-lower-top)*(1-side),'CalfR':lower*side,'CalfL':lower*(1-side)}
    uv=tile('matte',.5+x*2.16,(y-.31)*1.28)
    front=ease(-.045,-.092,z)*ease(.868,.929,y)
    seam=np.exp(-((x-.005)/.018)**2)*front
    m.append(points,indices,uv,weights,pigment('333236')*(1.-.25*seam[:,None]))
    # The outer seams follow the extents of the fitted pattern.
    for s,label in [(-1,'L'),(1,'R')]:
        heights=np.linspace(.559,.852,21)
        center=leg(s*PI*.5,heights,s,.003)
        region_profile(m,center,.009,.002,'Thigh'+label,'584a42','welt',s*X)
        for step in (.68,.775):
            if s==1 and step>.70:continue
            a=np.linspace(0,TAU,27)
            y0=step+.014*np.sin(a)
            q=leg(a,y0,s,.004)
            outward=unit(q-V([s*fitted,step,-.004]))
            region_profile(m,q,.015,.0028,'Thigh'+label,'543d32','belt',outward,closed=True)
            k=8 if s>0 else 18
            buckle_at(m,q[k]+outward[k]*.004,outward[k],q[k+1]-q[k-1],.036,.030,'Thigh'+label,ANTIQUE)
            for j in [3,5,21,23]:m.rivet(q[j]+outward[j]*.003,outward[j],.0038,'Thigh'+label,ANTIQUE,n=6)

class Boot:
    def __init__(self,m,male,s):
        self.m=m;self.male=male;self.s=s
        self.label='L' if s<0 else 'R'
        self.calf='Calf'+self.label
        self.thigh='Thigh'+self.label
        self.boot='Boot'+self.label
        self.toe='Toe'+self.label
        self.x=leg_offset(male)*s
        self.size=1.037 if male else .99
        self.shaft=PchipInterpolator([.069,.110,.141,.197,.268,.337,.395,.433,.457],np.array([
            [.045,.052,.007],[.047,.055,.007],[.048,.054,.010],[.044,.056,.014],
            [.053,.066,.017],[.066,.074,.019],[.072,.074,.015],[.069,.071,.009],[.066,.066,.007]])*self.size)

    def leg(self,a,y,off=0.):
        a,y=np.broadcast_arrays(a,y)
        vals=self.shaft(y)
        return np.stack([self.x+(vals[...,0]+off)*np.sin(a),y,vals[...,2]+(vals[...,1]+off)*np.cos(a)],axis=-1)

    def weights(self,p):
        lower=1-ease(.089,.147,p[:,1])
        toe=1-ease(-.137,-.087,p[:,2])
        return {self.calf:1-lower,self.boot:lower*(1-toe),self.toe:lower*toe}

    def vamp(self):
        # Horizontal profiles from outsole through the toe box, arch, heel
        # and ankle. Width is largest at the ball, tapered at both ends.
        cuts=V([
            [.008,.063,.073,-.205,.027],[.014,.065,.074,-.208,.024],
            [.027,.065,.072,-.207,.021],[.030,.061,.072,-.203,.021],
            [.035,.063,.074,-.206,.021],[.041,.060,.070,-.201,.020],
            [.056,.058,.067,-.196,.019],[.067,.055,.066,-.187,.018],
            [.080,.053,.064,-.153,.013],[.093,.048,.063,-.107,.008],
            [.113,.048,.062,-.082,.001],[.135,.047,.062,-.062,.000],
            [.150,.043,.060,-.048,.000]
        ])
        a=np.linspace(0,TAU,25)
        t=.5-.5*np.cos(a)
        width=(.82+.24*np.exp(-((t-.70)/.24)**2)-.12*np.exp(-((t-.32)/.16)**2))
        sin=np.sin(a)
        x=self.x+cuts[:,1,None]*self.size*(np.sign(sin)*abs(sin)**.79*width-.12*self.s*t*t)
        z=(cuts[:,2,None]*(1-t)+cuts[:,3,None]*t)*self.size
        y=cuts[:,0,None]+cuts[:,4,None]*ease(.72,1.,t)
        # The notched heel makes a planted foot distinct from a flat sole.
        y+=np.exp(-((t-.35)/.100)**4)*.016*ease(.057,.010,y)
        p=np.stack([x,y,z],axis=2)
        self.m.grid(p[:6],self.weights,'292324','matte',closed=True)
        self.m.grid(p[5:],self.weights,'393337','hide',closed=True)
        # Sole cap.
        ctr=np.broadcast_to(V([self.x,.006,-.063]),p[0].shape)
        self.m.grid(np.stack([ctr,p[0]],axis=0),self.weights,'1e1a19','matte',closed=True)
        self.m.tube(p[4],.0022,self.weights,'62554e','matte',n=5,closed=True)
        self.m.tube(p[2],.0013,self.weights,'46382e','hide',n=4,closed=True)
        cap=p[5:9,9:20].copy()
        cap[...,1]+=.0019
        cap[...,2]-=.0028
        plate(self.m,cap,self.weights,'454344','iron',edges=(0,1,3),edge_color='78695a',thick=.0014)
        # Double crossed instep straps.
        for side in [-1,1]:
            t=np.linspace(0,1,11)
            q=curve([[self.x+side*.048,.055,-.085],[self.x+side*.036,.088,-.079],[self.x,.114,-.079],[self.x-side*.044,.126,-.043],[self.x-side*.045,.131,.012]],t)
            q+=Y*.003*(side+1)
            normal=unit(q-V([self.x,.047,-.015]))
            region_profile(self.m,q,.010,.002,self.weights,BROWN,'welt',normal)
            if side==self.s:buckle_at(self.m,q[4]+normal[4]*.006,normal[4],q[6]-q[2],.029,.026,self.weights,ANTIQUE,.0018)

    def gaiter(self):
        u,v=field(20,24)
        a=TAU*u
        y=.099+.349*v
        folds=(.003*np.sin(159*y+.8*np.sin(a))+.0028*np.cos(119*y-2*np.cos(a)))*np.exp(-((y-.195)/.070)**2)
        p=self.leg(a,y,folds)
        self.m.grid(p,self.weights,'383137','hide',closed=True)
        # Front greave with a shallow central ridge.
        u,v=field(12,13)
        a=PI+(u-.5)*(.92+1.34*v)
        y=.156+.286*v+.024*abs(u-.5)
        p=self.leg(a,y,.006+.005*np.exp(-((u-.5)/.092)**2))
        plate(self.m,p,self.weights,'4b4746','iron',edges=(0,1,2,3),edge_color='726a60')
        # Rolled boot cuffs and the bindings around each calf.
        for y,width,off,mat,color in [(.145,.012,.008,'welt',HIDE),(.184,.012,.011,'belt',BROWN),(.318,.011,.010,'belt','3e3838'),(.388,.012,.012,'belt','3e3838'),(.434,.019,.011,'welt',HIDE)]:
            a=np.linspace(0,TAU,21)
            p=self.leg(a,y,off)
            n=np.stack([np.sin(a),0*a,np.cos(a)],axis=1)
            region_profile(self.m,p,width,.003,self.weights,color,mat,n,closed=True)
            if mat=='belt':
                k=6*self.s
                buckle_at(self.m,p[k]+n[k]*.005,n[k],p[k+1]-p[k-1],.024,.030,self.weights,ANTIQUE,.0018)
                for i in (k-2,k+3):
                    self.m.rivet(p[i]+n[i]*.004,n[i],.0037,self.weights,ANTIQUE,n=6)
        # Stitched vertical back seam follows the calf silhouette.
        y=np.linspace(.145,.415,12)
        p=self.leg(.10*self.s,y,.003)
        region_profile(self.m,p,.008,.002,self.weights,'59443a','thread',Z)
        # Knuckle-shaped floating knee guard, articulated between shin and thigh.
        u,v=field(14,11)
        a=(u-.5)*2.88+PI
        y=.437+v*.165+.015*np.sin(PI*u)*np.cos(PI*(v-1))
        r=.069+.010*np.sin(v*PI)-.003*np.cos(PI*u*2)
        p=np.stack([self.x+np.sin(a)*r,y,np.cos(a)*(.066+.023*np.sin(PI*v)**.8)-.002],axis=2)
        def knee(points):
            k=ease(.467,.568,points[:,1])
            return {self.calf:1-k,self.thigh:k}
        plate(self.m,p,knee,'444044','hide',edges=(0,1,2,3),edge_color='594e42',thick=.002)
        a=(u-.5)*2.07+PI
        y=.450+v*.135+.024*np.sin(PI*u)*np.cos(PI*(v-1))
        p=np.stack([self.x+np.sin(a)*(.069+.014*np.sin(PI*v)),y,np.cos(a)*(.078+.020*np.sin(PI*v))-.004],axis=2)
        plate(self.m,p,knee,'49494f','iron',edges=(0,1,2,3),edge_color='8b8073',thick=.0016)
        for k in [1,-2]:
            for l in (2,-3):
                self.m.rivet(p[k,l],-Z,.004,knee,ANTIQUE,n=6)
        for y0 in [.491,.565]:
            a=np.linspace(-1.96,1.96,16)
            radius=.067 if y0<.52 else .069
            p=np.stack([self.x+radius*np.sin(a),y0+np.sin(a)*.005,(radius+.006)*np.cos(a)],axis=1)
            region_profile(self.m,p,.009,.002,knee,BROWN,'welt',unit(p-V([self.x,y0,0.])))

    def build(self):
        self.vamp()
        self.gaiter()

def dagger(m,origin,direction,flat,weights,scale=1.,drawn=False,stow=False):
    # A flat scabbard, split guard, spiral wrapped grip and faceted nickel pommel.
    frame=axis_frame(np.zeros(3),direction,np.cross(direction,flat))
    def place(p):return origin+(V(p)*scale)@frame.T
    def body(profile,color,mat,n=9):
        return m.loft(V(profile)*scale,weights,color,mat,n=n,frame=frame,offset=origin)
    if not drawn:
        body([[-.191,.001,.001],[-.180,.010,.007],[-.15,.014,.008],[-.011,.024,.011],[0,.023,.011]],BROWN,'hide')
        body([[-.195,.001,.001],[-.189,.007,.005],[-.173,.013,.009],[-.169,.013,.009],[-.166,.001,.001]],ANTIQUE,'steel')
        body([[-.024,.024,.012],[-.021,.026,.012],[-.004,.026,.012],[0,.024,.012]],NICKEL,'gilt')
        for s in [-1,1]:
            p=place([[.009*s,-.161,.006],[.017*s,-.078,.008],[.020*s,-.017,.007]])
            m.tube(p,.0013*scale,weights,ANTIQUE,'steel',n=4)
            m.rivet(p[1],frame[:,2],.0031*scale,weights,NICKEL,n=6)
    else:
        body([[-.199,.0001,.0001],[-.149,.013,.004],[-.089,.015,.005],[-.009,.022,.006],[.006,.020,.006]],'edeae4','steel',4)
        for s in [-1,1]:
            m.tube(place([[s*.011,-.032,.003],[s*.007,-.11,.003],[0.,-.181,.001]]),.0008,weights,STEEL,n=4)
    old=m.layer
    if stow:m.layer='StowedGrip'
    body([[.001,.012,.012],[.006,.020,.016],[.016,.019,.015],[.026,.013,.013]],NICKEL,'gilt',10)
    # Swept guard.
    g=place([[-.052,-.016,.002],[-.045,.004,0],[-.026,.015,0],[0,.015,0],[.029,.013,0],[.046,.007,0],[.055,.023,0]])
    m.tube(g,V([.002,.006,.007,.008,.007,.005,.002])*scale,weights,ANTIQUE,n=7,axis=frame[:,2])
    body([[.022,.012,.012],[.032,.015,.014],[.087,.013,.012],[.112,.015,.013]],'47302a','hide',n=10)
    t=np.linspace(0,1,53)
    p=np.stack([.014*np.sin(t*TAU*7),.029+.076*t,.013*np.cos(t*TAU*7)],axis=1)
    m.tube(place(p),.0016*scale,weights,'786552','welt',n=4,axis=frame[:,1])
    body([[.100,.015,.014],[.106,.019,.016],[.114,.014,.012],[.124,.020,.017],[.136,.015,.014],[.147,.002,.002]],NICKEL,'steel',n=8)
    m.rivet(place([0,.125,.015]),frame[:,2],.007,weights,'80292c',n=8)
    m.layer=old

def equipment(m,male):
    # Back scabbard and a second knife fixed to the outside of the left thigh.
    dagger(m,V([.082,1.033,.151 if not male else .157]),unit(V([.89,.43,-.082])),Z,'Pelvis',1.12,stow=True)
    dagger(m,V([-.184,.824,-.028]),unit(V([-.14,.948,.23])),-X,'ThighL',.9)
    # Two cinch loops around the back scabbard.
    for k in (-.091,.005):
        y=1.033+(k-.082)*.48
        p=V([k,y,.165+(.006 if male else 0)])
        q=p+V([[-.022,.038,-.014],[-.013,.022,.004],[0,0,.007],[.016,-.034,.001],[.027,-.051,-.017]])
        region_profile(m,q,.014,.0034,'Pelvis',SADDLE,'welt',Z)
        m.rivet(q[2]+Z*.002,Z,.005,'Pelvis',ANTIQUE,n=6)
    m.layer='HeldBlade'
    parent='PalmR'
    frame=arm_frame(1)
    origin=m.rig[parent][1]+frame@V([-.041,-.086,-.065])
    dagger(m,origin,frame[:,2],frame[:,0],parent,1.,drawn=True)
    m.layer='Uniform'

# Each cut has one common garment and a detachable layer per rider. The
# layers use the same atlas and bind pose as the two climbing-knife states.
RIDERS_BY_CUT={'f':(0,1,6),'m':(2,3,4,5,7,8,9,10)}
FOREARMS={
    6:('bd876f',-1), 7:('a67058',-1), 8:('a16c56',-1),
    9:('ad7761',1), 10:('c99278',1),
}

def bare_arm(sleeve,index,a,d):
    skin,_=FOREARMS[index]
    # Warmth by the elbow, a gradual shift around each tendon and deeper
    # shading below the turned-up sleeve. Continue this tone under the ink.
    tint=pigment(skin)/.70
    color=tint*(1.-.23*ease(.389,.333,d)[...,None]*V([.55,1.,1.]))
    muscle=.046*np.cos(2*a+.6)*np.exp(-((d-.407)/.066)**2)
    tendon=.025*np.sin(7*a+sleeve.s*d*13)*ease(.423,.514,d)
    return color*(1.+muscle+tendon-.15*ease(.518,.556,d))[...,None]

def arm_ink(sleeve,index):
    # Tapered strokes in sleeve angle and distance from the shoulder. Keep
    # the ink thin and flush against the arm as the elbow bends.
    def curl(keys,width=.009):
        t=np.linspace(0,1,23)
        a,d=curve(keys,t).T
        tangent=unit(np.stack([.045*np.gradient(a),np.gradient(d)],axis=1))
        r=.86*width*np.sin(t*PI)**.78*(.64+.36*np.sin(t*PI*2))
        # Four stops feather both edges into skin. Ink still picks up the
        # surface texture and the shadows between the wrist and sleeve.
        edge=V([-1.,-.69,.69,1.])
        a=sleeve.s*(a[:,None]+tangent[:,1,None]*edge*r[:,None]/.045)
        d=d[:,None]-tangent[:,0,None]*edge*r[:,None]
        p=sleeve.at(a,d,.0029)
        strength={6:.66,7:.64,8:.69,9:.74,10:.57}[index]
        ink=1.-strength*V([.18,1.,1.,.18])[:,None]*V([1.,.98,.85])
        sleeve.m.grid(p,sleeve.weights,bare_arm(sleeve,index,a,d)*ink,'matte',flip=sleeve.s>0)
    if index==6:
        # Imogen has open spirals, with long, fine tapering tails.
        curl([[-.5,.38],[.56,.413],[1.72,.426],[2.24,.396],[1.57,.373],[1.12,.391],[1.46,.406]],.007)
        curl([[2.81,.358],[2.54,.418],[1.48,.466],[.77,.442],[1.4,.428]],.006)
        curl([[.24,.414],[.63,.462],[1.67,.488],[2.36,.529]],.006)
        curl([[2.83,.403],[2.41,.463],[1.92,.474],[2.16,.445]],.0045)
        curl([[-.39,.447],[.37,.480],[.022,.506],[-.92,.479],[-1.04,.438]],.005)
        curl([[-.68,.480],[.47,.535],[1.70,.515],[2.23,.503],[2.78,.474]],.0032)
    elif index==9:
        # Garrick's curling dark plumes overlap in broad, ragged bands.
        curl([[-.31,.345],[.73,.364],[2.15,.400],[2.45,.424],[2.94,.445]],.014)
        curl([[.36,.350],[1.21,.353],[2.35,.371],[2.77,.410],[2.46,.401]],.008)
        curl([[.29,.373],[1.11,.387],[1.59,.414],[1.16,.419],[.79,.397]],.012)
        curl([[.17,.391],[.71,.428],[1.78,.441],[2.23,.414],[1.69,.407]],.008)
        curl([[1.57,.425],[1.74,.445],[2.38,.469],[2.90,.458],[3.29,.419]],.010)
        curl([[2.17,.431],[2.71,.472],[2.55,.501],[1.84,.477]],.009)
        curl([[-.11,.423],[.68,.452],[1.27,.491],[2.38,.518]],.011)
        curl([[1.36,.452],[1.88,.474],[2.13,.489],[2.5,.491]],.005)
        curl([[.11,.447],[.54,.502],[1.40,.524],[1.84,.544]],.008)
        curl([[-.36,.393],[.07,.453],[.42,.467],[.91,.467]],.006)
    elif index==8:
        # The dancing, split tails echo the mark above Xaden's collar.
        for k in range(3):
            d=.385+k*.025
            curl([[-.57,d+.079],[.41,d+.041],[1.09,d+.029],[1.99,d-.008],[2.80,d-.057],[3.35,d-.048]],.009-k*.001)
        curl([[-1.77,.403],[-1.22,.462],[-.85,.468],[-.26,.433]],.008)
        curl([[-1.65,.451],[-.84,.51],[.32,.485],[1.48,.44],[1.93,.433]],.009)
        curl([[.23,.535],[.94,.494],[1.63,.476],[2.48,.453],[3.31,.393]],.008)
        curl([[.47,.553],[1.19,.524],[2.13,.487],[2.86,.45]],.005)
    elif index==7:
        for k in range(3):
            d=.449+k*.026
            curl([[-.92,d+.037],[.26,d+.022],[1.36,d],[2.28,d-.037],[2.92,d-.054]],.0072-k*.0011)
        curl([[.77,.419],[1.78,.398],[2.07,.394],[2.64,.367]],.0045)
        curl([[1.68,.466],[1.92,.486],[2.40,.524],[3.28,.542]],.005)
    else:
        # Fine, branching lines leave most of Liam's forearm clear.
        curl([[-.39,.362],[.72,.397],[1.46,.406],[2.41,.393],[2.03,.373],[1.73,.380]],.0048)
        curl([[-.61,.387],[.54,.437],[1.55,.429],[2.81,.389]],.006)
        curl([[.31,.389],[1.15,.385],[1.71,.358],[2.06,.371],[1.79,.387]],.0034)
        curl([[.79,.427],[1.39,.458],[2.28,.484],[2.94,.495]],.003)
        curl([[1.05,.420],[1.6,.441],[2.36,.448],[2.94,.421]],.0028)

def forearm(sleeve,index):
    m=sleeve.m
    if index in FOREARMS:
        _,marked=FOREARMS[index]
        u,v=field(29,19)
        a=TAU*u
        d=.555-v*.227
        m.grid(sleeve.at(a,d,.001),sleeve.weights,bare_arm(sleeve,index,a,d),'matte',closed=True)
        if sleeve.s==marked:
            arm_ink(sleeve,index)
        u,v=field(21,20)
        a=TAU*u
        d=.354-.125*v+.007*np.sin(2*a+1.4*v)+.004*np.cos(3*a+v*6.)
        roll=.009+.0053*np.sin(v*PI*7+1.4*np.sin(a)+.8*np.sin(a*3))
        roll+=.0015*np.sin(v*PI)+.0022*np.sin(v*PI*5+2*np.sin(2*a))
        edge=ease(0,.11,v)*ease(1,.80,v)
        p=sleeve.at(a,d,roll*edge+.0025)
        m.grid(p,sleeve.weights,'302f32','wool',closed=True)
    else:
        # Reinforced climbing sleeves. Sawyer wears weathered oxblood
        # bracers. The riders with heavier shoulder lames use iron guards.
        u,v=field(19,11)
        a=u*TAU
        d=.56-.251*v
        r=.0006+.0024*ease(.447,.318,d)*np.sin(d*210+2*np.sin(a))
        m.grid(sleeve.at(a,d,r),sleeve.weights,FELT,'wool',closed=True)
        sleeve.strap(.319,.005,.002,'welt',FELT,False)
        u,v=field(14,10)
        a=sleeve.s*(-.63+4.34*u-.08*v)
        d=.553-v*(.148+.041*np.sin(PI*u)**1.35)
        p=sleeve.at(a,d,.0039)
        stitching(m,p[-2],sleeve.n(a[-2]),sleeve.weights)
        color='62493e' if index==3 else HIDE
        plate(m,p,sleeve.weights,color,'iron' if index in (4,5) else 'hide',
              flip=sleeve.s<0,edges=(0,1,3),edge_color=BLACK)
        sleeve.strap(.45 if index==3 else .427,.010,.006,'welt',BROWN,False)
        if index in (1,3,4):
            sleeve.strap(.516,.008,.006,'belt',BROWN)
        if index in (0,4,5):
            for a0 in (1.11,1.57,2.04):
                t=np.linspace(0,1,8)
                a=sleeve.s*(a0+.11*np.sin(PI*t))
                d=.516-.139*t
                m.tube(sleeve.at(a,d,.006),.00165,sleeve.weights,'625955',n=5)

def silver_star(m,center,n,weight,radius):
    # Folded silver points catch four different facets of the sky.
    axis=unit(np.cross(Y,n))
    up=np.cross(n,axis)
    theta=np.arange(9)*PI/4
    r=np.where(np.arange(9)%2,.30*radius,radius)
    arms=np.cos(theta)[:,None]*axis+np.sin(theta)[:,None]*up
    rim=center+r[:,None]*arms
    for k in range(8):
        p=np.stack([center+.0045*n,rim[k],rim[k+1]])
        m.append(p,[[0,1,2]],tile('steel',V([.5,.2,.8]),V([.3,.6,.8])),
                 weight,SILVER if k%2==0 else ANTIQUE)

def rank_stars(coat,count):
    for j in range(count):
        a=PI-(.235+j*.148)
        center=coat.at(a,1.394+.003*j,.021)
        n=unit(coat.n(a)+Y*.32)
        silver_star(coat.m,center,n,'Chest',.014)

def tab_closure(coat,index):
    # Individual strap tabs, each with one keeper, tongue and rivet.
    if index==0:
        return
    m=coat.m
    levels={1:(1.243,1.321,1.398),2:(1.154,1.232),3:(1.176,1.284,1.382),
            4:(1.234,1.306,1.38),5:(1.158,1.263,1.354),
            6:(1.254,1.337),7:(1.197,1.304),8:(1.208,1.271),
            9:(1.192,1.284),10:(1.198,1.292,1.376)}
    size=1.1 if index in (4,6,10) else .94
    for level in levels[index]:
        t=np.linspace(0,1,11)
        a=PI+(.31-.62*t)*size
        y=level+.004*np.sin(t*PI)
        extra=.008*ease(1.362,1.408,level)
        width=.0125*size*(.43+.57*ease(1.,.83,t))
        coat.sew(a,y,width,HIDE,'belt',offset=.013+extra,thickness=.0023)
        loc=a[4]
        n=coat.n(loc)
        center=coat.at(loc,y[4],.017+extra)
        buckle_at(m,center,n,X,.026*size,.031*size,trunk_weights,
                  NICKEL if index in (3,6,10) else ANTIQUE,.0021)
        m.rivet(coat.at(a[-3],y[-3],.016+extra),coat.n(a[-3]),.0038,trunk_weights,STEEL,n=6)

def baldric(coat,side,width):
    # The diagonal shoulder belt wraps continuously across front and back
    # and runs beneath the main belt where the loose end is secured.
    t=np.linspace(0,1,27)
    a=side*curve([-1.42,-.94,-.47,-.11,.16,.37,.56,.72,.79],t,True)
    y=curve([1.042,1.09,1.146,1.198,1.25,1.30,1.358,1.408,1.442],t,True)
    gap=.011+.007*np.sin(PI*t)**2+.006*ease(.62,.84,t)-.024*ease(.85,.98,t)
    back=coat.at(a,y,gap-.004)
    front=coat.at(PI-a,y,gap+.002)
    x=side*(.131 if coat.male else .116)
    over=curve([back[-1],[x,1.453,.038],[x,1.466,0.],[x,1.453,-.038],front[-1]],np.linspace(0,1,10))[1:-1]
    strap=np.vstack([back,over,front[::-1]])
    on=unit(over-V([side*.095,1.405,0.]))
    outward=np.vstack([coat.n(a),on,coat.n(PI-a)[::-1]])
    outward[24:38]=unit(strap[24:38]-V([side*.094,1.403,0.]))
    region_profile(coat.m,strap,width,.0035,trunk_weights,'403b39','belt',outward)
    for border in [-1,1]:
        tangent=unit(np.gradient(strap,axis=0))
        across=np.cross(tangent,perp(tangent,outward))
        stitching(coat.m,strap+across*(width*.62*border)+outward*.0035,outward,trunk_weights,'937a63',.0096)
    for k in [17,43]:
        buckle_at(coat.m,strap[k]+outward[k]*.005,outward[k],strap[k+1]-strap[k-1],
                  .035,width*2+.005,trunk_weights,color=NICKEL)
        coat.m.rivet(strap[k-2]+outward[k-2]*.003,outward[k-2],.004,trunk_weights,ANTIQUE,n=6)

def scale_lacing(coat):
    # Violet's fitted side gussets, rows of overlapping scales and rawhide
    # laces threaded across the seam beneath each arm.
    m=coat.m
    for side in (-1,1):
        u,v=field(10,9)
        a=side*(.86+u*1.35)
        y=1.181+.184*v+.028*np.cos(2*PI*u)
        p=coat.at(a,y,.009)
        plate(m,p,trunk_weights,'454344','scales',flip=side<0,edges=(0,1),edge_color=HIDE)
        # Shoulder blades are reinforced in two stepped chevrons.
        for back in (True,False):
            u,v=field(13,8)
            a=side*(.034+u*1.02)
            edge=1.328+.047*np.sin(u*PI*.80)-.053*u**3
            y=edge*(1-v)+1.401*v-.004*u*v
            if not back:a=PI-a
            p=coat.at(a,y,.013-.009*ease(.45,1.,v))
            plate(m,p,trunk_weights,'35363a','hide',flip=(side<0)==back,edges=(2,),edge_color=BLACK,thick=.0022)
            m.tube(p[1],.0008,trunk_weights,THREAD,'thread',n=4)
        for sign in (-1,1):
            path=[]
            for j in range(6):
                y=1.065+.028*j
                a=side*(2.152+sign*(-1)**j*.124)
                n=coat.n(a)
                pt=coat.at(a,y,.013)
                m.rivet(pt,n,.006,trunk_weights,ANTIQUE,'steel',n=7,height=.22)
                path.append(pt+.002*n)
            m.tube(path,.0023,trunk_weights,'483832','hide',n=6)
    # Two short spare knives in a side carrier. The climbing dagger stays
    # in the shared rear sheath, where the draw pose expects it.
    for j in range(2):
        a=2.166+.233*j
        pt=coat.at(a,1.063,.031)
        n=coat.n(a)
        blade_axis=unit(Y-.085*X+(.175-.19*j)*Z)
        dagger(m,pt,blade_axis,n,'Pelvis',.65)
    coat.sew(np.linspace(1.97,2.57,11),1.024,.014,HIDE,'welt',.029,.003,'Pelvis')

def sword_pair(m):
    # Garrick's two short swords cross behind the shoulder blades. The
    # hilts and guards are rigid with the chest. Scabbards end just above
    # the rear climbing blade, leaving both shoulder joints unobstructed.
    for s in (-1,1):
        # Spread the left hilt outside the head and tilt it forward. Its
        # blade crosses just behind the right in the common suspension.
        mount=V([-.176,1.421,.153]) if s<0 else V([.114,1.435,.156])
        axis=unit(V([-.79,1.,-.24]) if s<0 else V([.495,1.,.085]))
        frame=axis_frame(np.zeros(3),axis,np.cross(axis,Z))
        joint='Chest'
        def place(points):return mount+V(points)@frame.T
        def lathe(table,color,mat='steel',n=10):
            m.loft(table,joint,color,mat,n,frame=frame,offset=mount)
        lathe([[-.425,.005,.005],[-.390,.019,.010],[-.25,.024,.011],[-.045,.030,.014],[0,.031,.014]],'2b2829','hide')
        lathe([[-.432,.001,.001],[-.422,.012,.007],[-.388,.021,.012]],STEEL)
        lathe([[-.046,.029,.014],[-.043,.032,.016],[-.022,.033,.016],[-.019,.030,.014]],BROWN,'belt')
        lathe([[-.018,.029,.014],[-.015,.033,.016],[-.003,.033,.016],[0,.024,.012]],ANTIQUE)
        for sign in (-1,1):
            line=place([[sign*.004,-.421,.004],[sign*.018,-.34,.008],[sign*.026,-.048,.008]])
            m.tube(line,.0016,joint,'706556','welt',n=5)
        # Swept, blunted quillons and black leather wrapped over the tang.
        loop=place([[0,-.090,-.102],[-.030,-.076,-.032],[-.032,-.063,.008],[0,-.063,.017],[.031,-.063,.008],[.03,-.076,-.032],[0,-.09,-.102]])
        m.tube(loop,.007,joint,BROWN,'belt',n=6,closed=True)
        m.rivet(loop[3],frame[:,2],.005,joint,NICKEL,n=6)
        h=np.linspace(-1,1,13)
        guard=place(np.stack([.087*h,.011-.026*h*h,.004*h*h],axis=1))
        m.tube(guard,.007+.004*np.cos(2*PI*h)**2,joint,STEEL,n=8,axis=Z)
        for k,near in [(0,1),(-1,-2)]:
            m.rivet(guard[k],guard[k]-guard[near],.011,joint,ANTIQUE,n=8)
        lathe([[.006,.020,.017],[.016,.022,.017],[.038,.016,.014],[.109,.014,.013],[.169,.017,.016]],'372c29','hide')
        t=np.linspace(0,1,90)
        radius=.015+.002*abs(t*2-1)
        braid=place(np.stack([radius*np.cos(t*TAU*10),.031+.131*t,radius*np.sin(t*TAU*10)],axis=1))
        m.tube(braid,.0022,joint,'675044','hide',n=4,axis=axis)
        for h in (.022,.168):
            lathe([[h-.008,.016,.013],[h-.005,.021,.018],[h+.005,.021,.018],[h+.008,.017,.014]],NICKEL)
        lathe([[.172,.014,.013],[.184,.027,.023],[.200,.025,.022],[.215,.002,.001]],'878684','iron',8)
        m.rivet(place([0,.19,.021]),frame[:,2],.007,joint,ANTIQUE,n=6)
    # Back suspension frog. A shallow leather binding slips beneath the
    # crossed sheaths at its ends and secures the two at their intersection.
    arc=np.linspace(0,TAU,17)
    strap=np.stack([.052*np.cos(arc),1.206+.014*np.sin(arc),.167+.055*np.sin(arc)],axis=1)
    m.tube(strap,.011,'Chest',BROWN,'belt',n=6,closed=True)
    m.rivet([0,1.220,.232],Z,.013,'Chest',NICKEL,n=9)

def quiver(m):
    # Ridoc's back quiver is canted toward the right hand. Each shaft has
    # dark feather vanes bound with a short ring of contrasting thread.
    start=V([-.085,1.102,.155])
    direction=unit(V([.51,1.,.083]))
    frame=axis_frame(np.zeros(3),direction,np.cross(direction,Z))
    w='Chest'
    def place(points):return start+V(points)@frame.T
    m.loft([[0,.001,.001],[.008,.032,.024],[.032,.038,.028],
            [.308,.049,.036],[.366,.052,.039]],w,HIDE,'hide',n=18,frame=frame,offset=start)
    for h,r,mat in [(.024,.040,'belt'),(.073,.041,'welt'),(.279,.05,'belt'),(.36,.055,'welt')]:
        m.loft([[h-.012,r-.003,r*.71],[h-.009,r,r*.76],[h+.009,r,r*.76],
                [h+.012,r-.003,r*.71]],w,'524239',mat,n=16,frame=frame,offset=start)
        m.rivet(place([0,h,r*.77]),frame[:,2],.0045,w,ANTIQUE,n=6)
    for h in (.073,.279):
        anchor=place([[0,h-.017,-.092],[0,h,-.073],[0,h,-.011]])
        region_profile(m,anchor,.012,.005,w,BROWN,'welt',frame[:,1])
    for s in (-1,1):
        seam=place([[.021*s,.024,.019],[.024*s,.199,.025],[.030*s,.359,.030]])
        m.tube(seam,.0012,w,THREAD,'thread',n=4)
    for i in range(6):
        angle=i*TAU/6
        a=np.cos(angle)
        b=np.sin(angle)
        stem=place([a*.031,.329,b*.023])
        tip=place([a*.050,.477+.019*np.sin(i*2.24),b*.042])
        axis=unit(tip-stem)
        m.tube([stem,tip],.0036,w,'67513d','hide',n=6)
        m.rivet(tip,axis,.0036,w,'554230','hide',n=6)
        for y in (.011,.079):
            m.tube([tip-axis*y,tip-axis*(y+.009)],.0045,w,'97866c','thread',n=6)
        for j in range(3):
            radial=turn(axis,TAU*j/3+.37*i)@perp(axis,Z)
            shaft=tip-axis*V([.02,.029,.054,.079])[:,None]
            feather=shaft+radial*V([.009,.014,.012,.003])[:,None]
            m.grid(np.stack([shaft,feather]),w,'393737' if j else '594943','weave')

def carving(m):
    # Liam's small whittled dragon rides on a tab above the left hip.
    # Local millimetres keep the separate horns, wing spars and curled tail
    # readable on a keepsake only nine centimetres high.
    origin=V([-.088,1.094,.133])
    frame=turn(Y,-.49)
    n=frame[:,2]
    def at(mm):return origin+V(mm)@frame.T*.001
    w='Pelvis'
    leather=at([[0,-77,-9],[0,-50,-6],[0,-25,-6],[0,3,-8],[0,34,-8],[0,47,-11]])
    region_profile(m,leather,V([.015,.029,.029,.029,.025,.006]),.004,w,BROWN,'welt',n)
    m.rivet(at([0,38,-4]),n,.005,w,NICKEL,n=7)
    # Its own skin permits a hand-held version in the portrait pose. Keep
    # the belt tab above in the permanent layer, including its metal stud.
    m.layer='Carving'
    def chip(points,radii,tone='c28a4e',sides=6):
        m.tube(at(points),V(radii)*.001,w,tone,'hide',n=sides,axis=n)
    # Body, arched neck, head and paired horns.
    chip([[-16,-24,1],[-7,-11,1],[1,-6,2],[12,4,3],[14,18,3],[24,24,3],[35,21,3]],
         [2,9,13,10,6,9,4])
    chip([[20,24,4],[29,22,4],[41,20,5],[41,18,5]],[6,6,4,2],'d99f5f')
    for z in (0,6):
        chip([[23,29,z],[14,34,z],[10,40,z]],[4,2,.2],'d8a56b',5)
    for side in (1,-1):
        m.rivet(at([27,26,3+8*side]),n*side,.0018,w,'432919','hide',n=5)
        # Two folded wings. Hand cut ridges shade alternating facets of
        # the sails, which range back slightly to clear the arched neck.
        root=at([-6,-7,3+6*side])
        rim=at([[-34,-3,3+4*side],[-38,9,3+6*side],[-35,23,3+7*side],
                [-25,37,3+10*side],[-4,25,3+9*side],[3,7,3+8*side]])
        for i in range(len(rim)-1):
            tri=np.stack([root,rim[i+1],rim[i]])[::side]
            m.append(tri,[[0,1,2]],tile('hide',V([.2,.6,.8]),V([.2,.4,.9])),
                     w,'b77644' if i%2 else 'a96737')
            m.tube([root,rim[i]],V([.0026,.0008]),w,'e3af6b','hide',n=5)
        m.tube(rim,.0023,w,'dc9c59','hide',n=5)
    # A few small knife-cut spines continue down the neck.
    for x,y in [(15,25),(10,20),(8,14),(5,8)]:
        chip([[x+2,y,3],[x-5,y+6,3]],[3.8,.25],'d6a362',4)
    chip([[-5,-8,3],[-19,-10,1],[-30,-21,2],[-22,-35,2],[0,-37,4],[20,-30,5],[28,-16,5]],
         [8,7,5,4,3,2,.2],'bd8147')
    for x in (-9,6):
        for z in (-3,8):
            chip([[x,-7,z],[x+4,-18,z],[x+2,-27,z],[x+12,-28,z]],[6,4,3,1],'cd9251',5)
    m.layer='Kit10'

def insignia(sleeve,index):
    # Small black felt patches sewn to the open side of the upper arm.
    # Draw the embroidery in millimetres on the curved sleeve, including
    # the pale folded edges of the wing and the compass rose.
    def at(x,y,lift=.008):
        return sleeve.at(sleeve.s*(1.48+V(x)/62.),.201-V(y)*.001,lift)
    def stitch(points,thick=1.1,color='998b78'):
        x,y=V(points).T
        sleeve.m.tube(at(x,y),thick*.001,sleeve.weights,color,'thread',n=5)
    u,v=field(10,7)
    x=(u-.5)*88*(1.-.16*(1-v)**4)
    y=(v-.5)*97-9*np.sin(PI*u)*(1-v)
    p=at(x,y,.005)
    plate(sleeve.m,p,sleeve.weights,'252629','wool',
          flip=sleeve.s<0,edges=(0,1,2,3),edge_color='514941',thick=.0012)
    if index==5:
        for s in (-1,1):
            for j in range(4):
                stitch([[0,1],[s*8,13-j*3],[s*(25-3*j),20-j*5],[s*(36-5*j),35-j*6]],1.45)
        arc=np.linspace(0,TAU,21)
        stitch(np.stack([19*np.cos(arc),19*np.sin(arc)-24],axis=1),1)
        for t in np.arange(8)*PI/4:
            end=24 if np.cos(4*t)>0 else 15
            stitch([[0,-24],[end*np.cos(t),-24+end*np.sin(t)]],1.25)
    elif index==7:
        for s in (-1,1):
            stitch([[s*24,-40],[-s*21,-2]],1.5)
            stitch([[s*9,-36],[s*20,-25]],1.25)
        stitch([[-33,6],[-10,35],[3,15],[13,28],[33,6],[-33,6]],1.2)
        stitch([[-24,16],[-15,23],[-9,16],[-5,21]],.8)
    elif index==9:
        arc=np.linspace(0,TAU,30)
        stitch(np.stack([35*np.cos(arc),37*np.sin(arc)],axis=1))
        # A sharp, branching flame enclosed in a ring.
        stitch([[-2,-25],[-15,-16],[-20,-6],[-11,15],[-9,4],[5,28],[3,8],[11,13],[18,-2],[15,-17],[7,-24]],2.3)
        stitch([[-5,-21],[-9,-9],[0,4],[-1,-8],[5,-2],[7,-17],[3,-23]],1.9)

def weapon_badges(coat):
    # The right breast carries Garrick's five stitched weapon tabs.
    for j in range(5):
        y0=1.344-.042*(j//2)
        a0=PI-.875+.273*(j%2)
        u,v=field(5,4)
        a=a0+.212*(u-.5)
        y=y0+.037*(v-.5)
        p=coat.at(a,y,.009)
        plate(coat.m,p,trunk_weights,'252529','wool',edges=(0,1,2,3),edge_color='4b4645',thick=.001)
        def sew(points):
            x,y=V(points).T
            coat.m.tube(coat.at(a0+x*.006,y0+y*.001,.011),.0012,trunk_weights,NICKEL,'thread',n=4)
        if j in (0,3):
            for sign in (-1,1):
                sew([[sign*12,-13],[-sign*12,13]])
                sew([[sign*3,-12],[sign*13,-3]])
        elif j==1:
            sew([[-2,-14],[3,13]])
            sew([[-9,5],[13,11],[13,0],[2,4],[-8,-4],[-9,5]])
        elif j==2:
            sew([[-11,-12],[12,13]])
            sew([[1,4],[12,13],[5,2]])
        else:
            sew([[-12,14],[3,11],[9,4],[13,-12],[-12,14]])
            sew([[-12,-12],[10,11]])

def detailing(coat,index):
    m=coat.m
    if index==1:
        # Rhiannon's stepped shoulder yoke and double row of fasteners.
        for s in (-1,1):
            t=np.linspace(0,1,20)
            a=s*(.026+t*1.06)
            y=1.354+.056*t**.8
            coat.sew(a,y,.012,HIDE,'belt',offset=.012)
            for k in (3,15):
                m.rivet(coat.at(a[k],y[k],.016),coat.n(a[k]),.004,'Chest',NICKEL,n=6)
    if index==3:
        # Sawyer's brown bracers match the two fitted rear pack straps.
        for s in (-1,1):
            t=np.linspace(0,1,23)
            a=s*(.63+.24*t-.11*np.sin(t*PI))
            y=1.043+.359*t
            coat.sew(a,y,.010,'513d32','belt',offset=.013)
            p=coat.at(a[13],y[13],.017)
            buckle_at(m,p,coat.n(a[13]),Y,.025,.026,trunk_weights,NICKEL,.0018)
    if index in (5,6,7):
        # Pair of short stitched epaulettes at the base of the collar.
        for s in (-1,1):
            t=np.linspace(0,1,19)
            a=s*(.29+.93*t)
            y=1.436-.028*t+.006*np.sin(t*PI)
            coat.sew(a,y,.014,HIDE,'belt',offset=.014)
            for k in (2,6) if index==6 else (3,):
                m.rivet(coat.at(a[k],y[k],.017),coat.n(a[k]),.005,'Chest',NICKEL,n=6)
    if index==7:
        # A small pair of swept wings on Bodhi's left breast.
        for s in (-1,1):
            t=np.linspace(0,1,10)
            for k in range(3):
                a=PI+.98+s*(.02+(.23-.043*k)*t)
                y=1.337-.007*k+.014*t**1.3
                m.tube(coat.at(a,y,.012),.0026-.0016*t,'Chest',ANTIQUE,'thread',n=4)

def kit(coat,sleeves,index):
    coat.m.layer='Kit'+str(index)
    coat.collar(index)
    for sleeve in sleeves:
        forearm(sleeve,index)
        if (sleeve.s==1 and index in (5,9)) or (sleeve.s==-1 and index==7):
            insignia(sleeve,index)
        if index in (1,4,5,7,10):
            sleeve.lame(1)
        if index==4:
            sleeve.lame(2)
    tab_closure(coat,index)
    if index in (1,3,5,6,7):detailing(coat,index)
    if index in (5,9):rank_stars(coat,3 if index==9 else 2)
    if index in (2,4,7,9):
        baldric(coat,1 if index==2 else -1,.023 if index in (4,9) else .019)
    if index==0:scale_lacing(coat)
    if index==2:quiver(coat.m)
    if index==9:
        sword_pair(coat.m)
        weapon_badges(coat)
    if index==10:carving(coat.m)
    coat.m.layer='Uniform'

def shade_garment(m):
    # The kit layers are mutually exclusive. Bake the body once, then
    # shade each accessory against it without shadows from other riders.
    m.occlusion=False
    if os.getenv('QUICK')=='1':return
    common=[pair for layer,meshes in m.meshes.items() if not layer.startswith('Kit') and layer!='Carving' for pair in meshes]
    # A detachable carving receives only its own fine contact shadows.
    separately=[common]
    if 'Carving' in m.meshes:separately.append(m.meshes['Carving'])
    scenes=[(parts,parts) for parts in separately]
    scenes.extend((parts,parts+common) for layer,parts in m.meshes.items() if layer.startswith('Kit'))
    for parts,scene in scenes:
        offsets=np.cumsum([0]+[len(obj['POSITION']) for obj,_ in scene])
        points=np.concatenate([obj['POSITION'] for obj,_ in scene])
        normals=np.concatenate([obj['NORMAL'] for obj,_ in scene])
        faces=np.concatenate([tri+offset for (_,tri),offset in zip(scene,offsets)])
        ao=bake_ao(points,normals,faces,52,1536)
        for (obj,_),start,end in zip(parts,offsets,offsets[1:]):
            obj['COLOR_0']*=.1+.9*ao[start:end,None]

def build(male):
    m=Surface(rig(male))
    coat=Jacket(m,male)
    coat.build()
    trousers(m,male)
    sleeves=[Sleeve(m,male,s) for s in (-1,1)]
    for sleeve in sleeves:
        Boot(m,male,sleeve.s).build()
        sleeve.build()
    equipment(m,male)
    cut='m' if male else 'f'
    for index in RIDERS_BY_CUT[cut]:
        kit(coat,sleeves,index)
    shade_garment(m)
    texture=dict(map='hide.webp',normal='hide-n.webp',orm='hide-r.webp',metal=1.,scale=.92,double=True)
    m.save('uniform-'+cut,{name:texture for name in m.meshes})

if __name__=='__main__':
    for male,cut in [(False,'f'),(True,'m')]:
        if len(sys.argv)==1 or cut in sys.argv:build(male)
