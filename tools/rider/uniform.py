"""Cut, decorate and rig the uniform. The wearer is represented by clothing
surfaces, never by a skin mesh under the clothes. The hand topology supplies
the fitted glove and its finger articulations.
"""
import sys
import numpy as np
from scipy.interpolate import PchipInterpolator
from mesh import (
    PI, TAU, V, X, Y, Z, Surface, axis_frame, curve, ease,
    mag, mix, perp, tile, turn, unit,
)
from rig import (
    ANKLE_Y, HIP_Y, HUMERUS, KNEE_Y, SCARF, arm_frame, chain_weights,
    leg_offset, rig, shoulder, trunk_weights,
)
from human import obj,morph,bones

NIGHT='232327'
PEWTER='484a4e'
BLACK='29292c'
HIDE='3a3836'
ASH='45454a'
BROWN='4f3930'
SADDLE='634335'
GOLD='d9ac63'
ANTIQUE='b59157'
SILVER='c6c2b9'
STEEL='818389'
FELT='333337'
RUBY='972637'
WINE='691c29'
THREAD='86725a'

def field(u,v):
    return np.meshgrid(np.linspace(0,1,u),np.linspace(0,1,v))

def curve_frame(points):
    d=unit(np.gradient(points,axis=0))
    x=np.eye(3)[np.argmin(np.abs(d).max(0))]
    return perp(d,x),d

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

def clasp(mesh,center,frame,width,height,weights,color=GOLD,r=.0022):
    t=np.linspace(0,TAU,17)
    x,y=frame[:,0],frame[:,1]
    def square(v):return np.sign(v)*np.power(np.abs(v),.39)
    p=center+.5*(width*square(np.cos(t))[:,None]*x+height*square(np.sin(t))[:,None]*y)
    mesh.tube(p,r,weights,color,n=6,closed=True,axis=frame[:,2])
    mesh.tube([center-x*width*.55,center,center+x*width*.27],r*.78,weights,color,n=5)

def buckle_at(mesh,center,outward,tangent,width,height,weights,color=GOLD,r=.0024):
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

class Jacket:
    def __init__(self,mesh,male):
        self.m=mesh
        self.male=male
        # Back yoke, shaped waist, shoulder slope, front and back depths.
        # Distinct sleeve settings and proportions for the two cuts.
        cuts=np.array([
            [.886,.146,.105,.108],
            [.914,.164,.110,.120],
            [.967,.165,.114,.132],
            [1.023,.151,.105,.122],
            [1.086,.127,.096,.105],
            [1.130,.123,.096,.100],
            [1.213,.136,.115,.102],
            [1.265,.151,.136,.113],
            [1.326,.167,.148,.121],
            [1.385,.174,.122,.115],
            [1.420,.187,.100,.095],
            [1.447,.182,.084,.086],
            [1.464,.151,.079,.080],
            [1.480,.086,.076,.075],
            [1.489,.049,.055,.055]
        ])
        if male:
            cuts[:,1]+=V([.008,.005,.003,.007,.021,.027,.029,.029,.024,.016,.013,.014,.010,.006,.004])
            cuts[:,2]+=V([0,0,0,.004,.011,.013,.007,-.005,-.011,.007,.006,.005,.003,.003,.002])
            cuts[:,3]+=.007
        self.silhouette=PchipInterpolator(cuts[:,0],cuts[:,1:],extrapolate=True)

    def at(self,a,y,offset=0):
        a,y=np.broadcast_arrays(a,y)
        widths=self.silhouette(np.clip(y,.886,1.489))
        s=np.sin(a)
        c=np.cos(a)
        front=np.where(c<0,widths[...,1],widths[...,2])
        x=(widths[...,0]+offset)*s
        # Refined contour at the upholstered chest and shoulder blades.
        anatomy=np.where(c<0,.007 if self.male else .012,.006)
        shape=anatomy*np.sin(2*a)**2*np.exp(-((y-1.326)/.12)**2)
        z=(front+shape+offset)*c
        z+=.005*ease(1.07,1.3,y)-.007*ease(1.42,1.49,y)
        return np.stack([x,y,z],axis=-1)

    def n(self,a):
        a=V(a)
        return np.stack([np.sin(a),a*0,np.cos(a)],axis=-1)

    def sew(self,a,y,width,color,mat='belt',offset=.008,thickness=.0027,weights=trunk_weights,closed=False):
        return region_profile(self.m,self.at(a,y,offset),width,thickness,weights,color,mat,self.n(a),closed=closed)

    def shell(self):
        u,v=field(43,37)
        a=TAU*u
        y=.951+v*.533
        # Fold stress follows the small of the back and the sleeve roots.
        fold=np.sin(126*y+3*np.cos(a*2))*np.exp(-((y-1.129)/.078)**2)*.002
        p=self.at(a,y,fold)
        self.m.grid(p,trunk_weights,FELT,'matte',closed=True)
        for side in [-1,1]:
            # Quilted side panel, edged with rolled leather.
            u,v=field(12,25)
            a=side*(.84+.11*np.sin(v*PI)+u*(1.32-.18*v))
            y=.970+v*.411
            p=self.at(a,y,.0035)
            plate(self.m,p,trunk_weights,BLACK,'quilt',flip=side<0,edges=(0,1),edge_color=HIDE)
            # Lower front and back chevron-cut doubled leather reinforcements.
            u,v=field(11,15)
            a=side*(.038+.77*u+.135*v)
            y=.968+.250*v-.026*np.sin(PI*u)+.031*u*v
            p=self.at(a,y,.004)
            plate(self.m,p,trunk_weights,HIDE,'hide',flip=side<0,edges=(0,1,3),edge_color=ASH)
            af=side*(PI-.018-.91*u-.088*v)
            pf=self.at(af,y+.047*v,.004)
            plate(self.m,pf,trunk_weights,HIDE,'hide',flip=side>0,edges=(0,1,3),edge_color=ASH)
            # Ribs are reinforced at the side where the arms would rub.
            for k in range(3):
                a=side*np.linspace(.12,1.07,17)
                y=1.103+k*.038+.038*np.sin(abs(a)*1.7)
                self.sew(a,y,.012,BLACK,'welt',offset=.009,thickness=.0016)
                self.sew(PI-a,y+.017,.011,BLACK,'welt',offset=.009,thickness=.0016)
            # Smooth reinforced chest panels, stitched and edged.
            u,v=field(17,18)
            a=side*(PI-.014-u*(1.06+.15*v))
            y=1.213+.192*v+.055*abs(u)**.8-.062*v*u**3+.041*v
            p=self.at(a,y,.007)
            plate(self.m,p,trunk_weights,'434246','hide',flip=side>0,edges=(0,1,2,3),edge_color='626063')
            # Tailored leather lapel.
            t=np.linspace(0,1,23)
            a=side*(PI-.055-.79*t**1.1)
            y=1.260+.202*t
            self.sew(a,y,.019-.011*t,BLACK,offset=.014)
            self.m.tube(self.at(a,y+.006,.019),.00125,trunk_weights,ANTIQUE,n=5)
        # A full embroidered back panel, curved with the shoulder blades.
        u,v=field(27,25)
        edge=abs(2*u-1)
        a=(u-.5)*(2.09-.30*(1-v))
        y=1.148+.30*v+.070*edge*(1-v)-.045*v*edge**3
        p=self.at(a,y,.011)
        self.m.grid(p,trunk_weights,'ffffff',uv=tile('sigil',u,1-v))
        for q in [p[:,0],p[:,-1],p[0],p[-1]]:
            self.m.tube(q,.0022,trunk_weights,'62594d',n=5)
        # High stand collar with dark turned edge and subtle contrast piping.
        u,v=field(33,10)
        a=TAU*u
        y=1.422+v*.073-.014*v*np.cos(a+PI)
        p=np.stack([np.sin(a)*(.107-.024*v),y,np.cos(a)*(.085-.011*v)-.006],axis=2)
        self.m.grid(p,{'Chest':.85,'Neck':.15},NIGHT,'hide',closed=True)
        self.m.tube(p[-1],.003,{'Chest':.85,'Neck':.15},ANTIQUE,n=6,closed=True)
        self.sew(np.full(27,PI),np.linspace(1.041,1.43,27),.012,HIDE,'welt',offset=.012)
        for y in [1.108,1.184,1.260,1.327,1.391]:
            self.m.rivet(self.at(PI,y,.015),-Z,.0055,trunk_weights,GOLD)

    def harness(self):
        # The straps arch over the shoulders and flank the back insignia.
        for s in (-1,1):
            a=V([.19,.42,.62,.88,1.,1.13,1.09,.93,.77,.63])
            y=V([1.02,1.079,1.144,1.20,1.281,1.35,1.40,1.437,1.452,1.462])
            t=np.linspace(0,1,30)
            a=curve(a,t,True)*s;y=curve(y,t,True)
            a*=1-.09*(1-ease(.13,.48,t))
            back=self.at(a,y,.016)
            front=self.at(PI-a,y,.017)
            over=curve([back[-1],[s*(.123 if not self.male else .131),1.477,.040],[s*(.126 if not self.male else .131),1.479,0.],[s*(.124 if not self.male else .129),1.477,-.040],front[-1]],np.linspace(0,1,9))[1:-1]
            strap=np.vstack([back,over,front[::-1]])
            on=unit(over-V([s*.095,1.404,0.]))
            outward=np.vstack([self.n(a),on,self.n(PI-a)[::-1]])
            outward[len(t)-3:len(t)+10]=unit(strap[len(t)-3:len(t)+10]-V([s*.092,1.407,0.]))
            region_profile(self.m,strap,.0195,.004,trunk_weights,'594235','belt',outward)
            for k in [13,21,46,53]:
                buckle_at(self.m,strap[k]+outward[k]*.006,outward[k],strap[k+1]-strap[k-1],.035,.046,trunk_weights,color=ANTIQUE)
                self.m.rivet(strap[k-2]+outward[k-2]*.004,outward[k-2],.0043,trunk_weights,GOLD)
        # Leather waist belt and second cinch. Small fittings descend a little
        # with the weight of the dagger sheath.
        a=np.linspace(0,TAU,53)
        y=1.035-.010*np.sin(a)
        self.sew(a,y,.032,'554033','belt',offset=.026,thickness=.005,weights='Pelvis',closed=True)
        y=.994+.024*np.sin(a-.42)
        self.sew(a,y,.014,'3f302a','welt',offset=.033,thickness=.0035,weights='Pelvis',closed=True)
        for a0 in [-2.63,-1.8,-1.1,-.64,.04,.78,1.22,1.85,2.52]:
            y=1.035-.010*np.sin(a0)
            self.sew(np.full(7,a0),np.linspace(y-.036,y+.035,7),.012,'3e3432','welt',.036,.003,'Pelvis')
            self.m.rivet(self.at(a0,y+.019,.039),self.n(a0),.0048,'Pelvis',ANTIQUE)
        center=self.at(PI,1.036,.037)
        buckle_at(self.m,center,-Z,X,.080,.066,'Pelvis',color=GOLD,r=.004)
        self.m.rivet(center+X*.022,-Z,.012,'Pelvis',ANTIQUE,n=10)
        for a0 in np.linspace(.25,2.41,9):
            for a1 in (a0,-a0):
                y=1.035-.010*np.sin(a1)
                self.m.rivet(self.at(a1,y,.032),self.n(a1),.004,'Pelvis',ANTIQUE,n=6)

    def tails(self):
        for side,label in [(-1,'L'),(1,'R')]:
            # Notched jacket hem, divided for riding. Each flap gets its own
            # secondary bone to clear the thigh when stepping onto stone.
            u,v=field(18,14)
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

    def scarf(self):
        # Multiple linen folds seat the scarf over the collar.
        u,v=field(44,16)
        a=TAU*u
        wrinkle=.005*np.sin(4*PI*v+np.sin(3*a)+.4*np.cos(5*a))+.0024*np.cos(7*PI*v+.7*np.sin(4*a))
        radius=.112-.016*v+.009*np.sin(PI*v)+wrinkle
        y=1.450+.073*v-.012*np.cos(a+PI)+.005*np.sin(a*2.)
        p=np.stack([radius*np.sin(a),y,(radius-.006)*np.cos(a)-.006],axis=2)
        w={'Chest':.68,'Neck':.32}
        self.m.grid(p,w,WINE,'wool',closed=True)
        self.m.tube(p[-1],.0022,w,RUBY,'wool',n=6,closed=True)
        # A small enamel throat clasp. Two separately worked brass wings
        # curve across the collar and meet at a red stone in a dark setting.
        center=V([0.,1.440,-.120 if not self.male else -.125])
        for side in (-1,1):
            for j in range(3):
                t=np.linspace(0,1,9)
                x=side*(.011+(.035-.007*j)*t)
                y=.003-.0058*j+(.018-.0032*j)*t+.0036*np.sin(PI*t)
                z=.0011+.0053*t**2
                self.m.tube(center+np.stack([x,y,z],axis=1),.0004+.00235*(1-t**3),w,
                            [GOLD,ANTIQUE,GOLD][j],'gilt',n=5,axis=Z)
        self.m.rivet(center,-Z,.016,w,'51423a',n=13)
        self.m.rivet(center-.003*Z,-Z,.0137,w,ANTIQUE,n=10)
        self.m.rivet(center-.005*Z,-Z,.010,w,'342b27',n=8)
        self.m.rivet(center-.007*Z,-Z,.0084,w,'a52432',n=8)
        # Cloth folds over the collar and closes the visible neck opening.
        a=np.linspace(0,TAU,44)
        inner=np.stack([.044*np.sin(a),1.492+.004*np.cos(a),.044*np.cos(a)-.015],axis=1)
        folded=np.stack([p[-1],mix(p[-1],inner,.35)+Y*.006,inner],axis=0)
        self.m.grid(folded,w,WINE,'wool',closed=True)
        # Turned knot and wind-driven split ends on the right shoulder.
        frame=turn(Y,.8)@turn(Z,-.22)
        self.m.loft([[-.034,.014,.009],[-.023,.034,.023],[0,.03,.026],[.017,.037,.026],[.027,.021,.016],[.03,.01,.01]],w,WINE,'wool',n=15,frame=frame,offset=SCARF[0])
        for i in (0,1):
            u,v=field(9,24)
            length=.82 if i else 1.
            ct=np.array([*SCARF,V([.146,1.122,.204])])
            time=v*length
            center=curve(ct,time)
            wide=.032-.012*v if i else .049-.010*v
            x=(u-.5)*2*wide
            x+=.053*i*np.sin(2.2*v)+.013*np.sin(5*v)
            y=-.020*(u-.5)+(.06*abs(u-.44)-.054*u)*v**8
            z=.017*np.sin(PI*u*2.7+.85*v)+.016*np.sin(PI*v*3+i)+.016*i
            p=center+np.stack([x,y,z],axis=2)
            def scarf_weights(points):
                progress=np.interp(points[:,1],V([point[1] for point in SCARF])[::-1],[3.,2.,1.,0.])
                return chain_weights('Scarf',progress,4)
            plate(self.m,p,scarf_weights,RUBY if i==0 else WINE,'weave',flip=True,edges=(0,1),edge_color='872a2e',thick=.0012)
            for j in (2,3):
                self.m.tube(p[-j]+Z*.0007,.00074,scarf_weights,'c88753','wool',n=4)

    def build(self):
        self.shell()
        self.harness()
        self.tails()
        self.scarf()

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
            [-.058,.018,.019],[-.043,.053,.048],[-.015,.075,.074],
            [.026,.080,.076],[.074,.073,.071],[.130,.057,.061],
            [.185,.054,.059],[.235,.048,.054],[.276,.046,.047],
            [.310,.043,.044],[.337,.046,.049],[.382,.049,.052],
            [.428,.045,.046],[.480,.040,.040],[.527,.033,.034],
            [.567,.029,.032],[.597,.027,.034]
        ])
        self.cut=PchipInterpolator(curve[:,0],curve[:,1:]*self.size)

    def at(self,a,d,offset=0.):
        a,d=np.broadcast_arrays(a,d)
        q=self.cut(d)
        p=np.stack([np.sin(a)*(q[...,0]+offset),-d,np.cos(a)*(q[...,1]+offset)],axis=-1)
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
        u,v=field(22,39)
        a=u*TAU
        d=.594-.650*v
        folds=(np.sin(d*222+2.6*np.cos(a))*.0028+.0024*np.cos(d*117+3*np.cos(a*2)))*np.exp(-((d-.285)/.089)**2)
        p=self.at(a,d,folds)
        self.m.grid(p,self.weights,'36363a','matte',closed=True)
        # A fitted armpit gusset joins the torso during overhead reaches.
        u,v=field(13,12)
        a=self.s*(-PI+u*PI)
        d=.122-.169*v
        p=self.at(a,d,-.005)
        blend=ease(.21,.94,v)[...,None]
        chest=V([self.s*(.156 if self.male else .14),1.369,0.])+np.stack([0*a,.025*v,np.cos(a)*.071],axis=-1)
        p=mix(p,chest,blend)
        t=ease(.17,.91,v)
        gusset={'Chest':t*t,self.cap:2*t*(1-t),self.upper:(1-t)**2}
        self.m.grid(p,gusset,NIGHT,'wool',flip=self.s<0)
        # Soft upper sleeves with a row of hidden lacing.
        u,v=field(12,14)
        a=self.s*(.09+2.93*u)
        d=.264-.162*v+.008*np.cos(PI*u)
        p=self.at(a,d,.005)
        plate(self.m,p,self.weights,HIDE,'quilt',flip=self.s<0,edges=(0,1),edge_color=BLACK)
        self.strap(.199,.011,.009,'welt',NIGHT)
        self.strap(.238,.009,.008,'welt',BROWN,False)
        # Forearm vambrace is open toward the elbow crease.
        u,v=field(19,15)
        a=self.s*(-.61+4.32*u)
        d=.559-v*(.170+.065*np.sin(PI*u)**2)
        p=self.at(a,d,.008)
        plate(self.m,p,self.weights,ASH,'hide',flip=self.s<0,edges=(0,1,2,3),edge_color=STEEL,thick=.0017)
        # Fine darkened steel ridges designed to catch grazing light.
        for j in range(3):
            t=np.linspace(0,1,14)
            a=self.s*(1.06+j*.47+.12*np.sin(PI*t))
            d=.514-.146*t
            self.m.tube(self.at(a,d,.009),.0021,self.weights,'6c6861',n=5)
        self.strap(.405,.012,.012,'belt',BROWN)
        self.strap(.516,.010,.012,'belt',BROWN)
        self.strap(.558,.014,.007,'gilt',HIDE,False)
        self.strap(.573,.008,.0045,'welt',NIGHT,False)

    def shoulderplate(self):
        # Three lames overlap like flight feathers. The high plate follows
        # the collarbone while the lower ones ride with the upper arm.
        for j in range(3):
            u,v=field(18,8)
            a=self.s*(-.29+3.73*u)
            crown=np.sin(PI*u)**1.48
            d=(.096+j*.044)-.045*(1-crown)-v*(.111-.014*j)
            radial=(.016+.011*crown+.004*np.cos(PI*(v-.19)))-.003*j
            p=self.at(a,d,radial)
            p[...,1]+=.014*np.sin(PI*u)*v
            pauldron=[self.cap,self.scale,self.upper][j]
            plate(self.m,p,pauldron,['56565b','434348','404047'][j],'iron' if j in (0,2) else 'scales',flip=self.s<0,edges=(0,1,2),edge_color=['bca071','8d8b87','afa491'][j],thick=.0022)
            # Saddle-bound edges and brass rivets.
            self.m.tube(p[1]+self.n(a[1])*.0008,.0011,pauldron,'393533',n=4)
            for k in [2,6,11,15]:
                self.m.rivet(p[2,k]+self.n(a[2,k])*.001,self.n(a[2,k]),.0049,pauldron,ANTIQUE,n=6)
        # A small stiff mantle fills the joint over the shoulder.
        u,v=field(15,7)
        a=PI*u
        d=.063-.119*v
        p=self.at(self.s*a,d,.020*(1-v))
        p[...,1]+=.032*v*np.sin(PI*u)**.4
        p[...,0]-=self.s*.055*v**2
        plate(self.m,p,{self.clav:.37,self.cap:.63},'414043','hide',flip=self.s<0,edges=(2,3),edge_color=HIDE)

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
        points=local@self.frame.T+self.m.rig[self.hand][1]
        uv=tile('matte',np.clip((local[:,2]+.105)/.206,0,1),np.clip(.14-local[:,1]*4.2,.0,1.))
        # The thumb opposes the closing fingers. Keep it separate around
        # the palm so it can wrap a rope or a bar.
        from human import WEIGHTS
        lookup=np.zeros(len(p))
        for i in (1,2,3):
            for idx,k in WEIGHTS[f'finger1-{i}.R']:lookup[idx]+=k
        thumb=np.minimum(lookup[used],1.)
        d=-local[:,1]+local[:,2]*.15
        curl=ease(.075*self.size,.10*self.size,d)*(1-thumb)
        tip=ease(.110*self.size,.133*self.size,d)*(1-thumb)
        weights={self.hand:1-curl-thumb,'Fingers'+self.suffix:curl-tip,'Tips'+self.suffix:tip,'Thumb'+self.suffix:thumb}
        self.m.append(points,tri,uv,weights,'333137')
        # Raised oxhide palm seam and stitched dorsal guard.
        u,v=field(8,9)
        z=(u-.5)*.065*self.size
        x=self.s*(.020-.006*v-.022*(u-.5)**2-.002*np.cos(v*2*PI))*self.size
        y=(-.017-v*.066+.009*(u-.5)**2)*self.size
        local=np.stack([x,y,z],axis=-1)
        p=local@self.frame.T+self.m.rig[self.hand][1]
        plate(self.m,p,self.hand,HIDE,'hide',flip=self.s<0,edges=(0,1,3),edge_color='594b3e',thick=.001)
        for k in (1,3,5,6):
            self.m.rivet(p[-2,k],self.frame[:,0]*self.s,.004,self.hand,STEEL,n=6)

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
    # Slip the upper pattern under the short, fitted jacket.
    narrow=ease(.926,1.006,y)
    x*=1-.132*narrow
    z*=1-.198*narrow
    # Fine leather folds under and behind the knee, with stress lines
    # beneath the thigh bindings.
    folds=.0034*np.sin((y-.513)*124+2.25*np.cos(angle*2))*np.exp(-((y-.55)/.078)**2)
    folds+=.0020*np.sin(y*140+1.4*np.sin(angle))*np.exp(-((y-.785)/.090)**2)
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
    m.append(points,indices,uv,weights,'39383c')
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
        a=np.linspace(0,TAU,29)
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
        self.m.tube(p[4],.0022,self.weights,'775940','matte',n=5,closed=True)
        self.m.tube(p[2],.0013,self.weights,'46382e','hide',n=4,closed=True)
        cap=p[5:9,9:20].copy()
        cap[...,1]+=.0019
        cap[...,2]-=.0028
        plate(self.m,cap,self.weights,'454344','iron',edges=(0,1,3),edge_color='78695a',thick=.0014)
        # Double crossed instep straps.
        for side in [-1,1]:
            t=np.linspace(0,1,13)
            q=curve([[self.x+side*.048,.055,-.085],[self.x+side*.036,.088,-.079],[self.x,.114,-.079],[self.x-side*.044,.126,-.043],[self.x-side*.045,.131,.012]],t)
            q+=Y*.003*(side+1)
            normal=unit(q-V([self.x,.047,-.015]))
            region_profile(self.m,q,.010,.002,self.weights,BROWN,'welt',normal)
            if side==self.s:buckle_at(self.m,q[4]+normal[4]*.006,normal[4],q[6]-q[2],.029,.026,self.weights,ANTIQUE,.0018)

    def gaiter(self):
        u,v=field(23,29)
        a=TAU*u
        y=.099+.349*v
        folds=(.003*np.sin(159*y+.8*np.sin(a))+.0028*np.cos(119*y-2*np.cos(a)))*np.exp(-((y-.195)/.070)**2)
        p=self.leg(a,y,folds)
        self.m.grid(p,self.weights,'383137','hide',closed=True)
        # Front greave with a shallow central ridge.
        u,v=field(13,15)
        a=PI+(u-.5)*(.92+1.34*v)
        y=.156+.286*v+.024*abs(u-.5)
        p=self.leg(a,y,.006+.005*np.exp(-((u-.5)/.092)**2))
        plate(self.m,p,self.weights,'4b4746','iron',edges=(0,1,2,3),edge_color='726a60')
        # Rolled boot cuffs and the bindings around each calf.
        for y,width,off,mat,color in [(.145,.012,.008,'welt',HIDE),(.184,.012,.011,'belt',BROWN),(.318,.011,.010,'belt','4b3730'),(.388,.012,.012,'belt','4b3730'),(.434,.019,.011,'welt',HIDE)]:
            a=np.linspace(0,TAU,25)
            p=self.leg(a,y,off)
            n=np.stack([np.sin(a),0*a,np.cos(a)],axis=1)
            region_profile(self.m,p,width,.003,self.weights,color,mat,n,closed=True)
            if mat=='belt':
                k=6*self.s
                buckle_at(self.m,p[k]+n[k]*.005,n[k],p[k+1]-p[k-1],.024,.030,self.weights,ANTIQUE,.0018)
                for i in (k-2,k+3):
                    self.m.rivet(p[i]+n[i]*.004,n[i],.0037,self.weights,ANTIQUE,n=6)
        # Stitched vertical back seam follows the calf silhouette.
        y=np.linspace(.145,.415,17)
        p=self.leg(.10*self.s,y,.003)
        region_profile(self.m,p,.008,.002,self.weights,'59443a','thread',Z)
        # Knuckle-shaped floating knee guard, articulated between shin and thigh.
        u,v=field(16,12)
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
            a=np.linspace(-1.96,1.96,21)
            radius=.067 if y0<.52 else .069
            p=np.stack([self.x+radius*np.sin(a),y0+np.sin(a)*.005,(radius+.006)*np.cos(a)],axis=1)
            region_profile(self.m,p,.009,.002,knee,BROWN,'welt',unit(p-V([self.x,y0,0.])))

    def build(self):
        self.vamp()
        self.gaiter()

def dagger(m,origin,direction,flat,weights,scale=1.,drawn=False,stow=False):
    # A flat scabbard, split guard, spiral wrapped grip and faceted gold pommel.
    frame=axis_frame(np.zeros(3),direction,np.cross(direction,flat))
    def place(p):return origin+(V(p)*scale)@frame.T
    def body(profile,color,mat,n=9):
        return m.loft(V(profile)*scale,weights,color,mat,n=n,frame=frame,offset=origin)
    if not drawn:
        body([[-.191,.001,.001],[-.180,.010,.007],[-.15,.014,.008],[-.011,.024,.011],[0,.023,.011]],BROWN,'hide')
        body([[-.195,.001,.001],[-.189,.007,.005],[-.173,.013,.009],[-.169,.013,.009],[-.166,.001,.001]],ANTIQUE,'steel')
        body([[-.024,.024,.012],[-.021,.026,.012],[-.004,.026,.012],[0,.024,.012]],GOLD,'gilt')
        for s in [-1,1]:
            p=place([[.009*s,-.161,.006],[.017*s,-.078,.008],[.020*s,-.017,.007]])
            m.tube(p,.0013*scale,weights,ANTIQUE,'steel',n=4)
            m.rivet(p[1],frame[:,2],.0031*scale,weights,GOLD,n=6)
    else:
        body([[-.199,.0001,.0001],[-.149,.013,.004],[-.089,.015,.005],[-.009,.022,.006],[.006,.020,.006]],'edeae4','steel',4)
        for s in [-1,1]:
            m.tube(place([[s*.011,-.032,.003],[s*.007,-.11,.003],[0.,-.181,.001]]),.0008,weights,STEEL,n=4)
    old=m.layer
    if stow:m.layer='StowedGrip'
    body([[.001,.012,.012],[.006,.020,.016],[.016,.019,.015],[.026,.013,.013]],GOLD,'gilt',10)
    # Swept guard.
    g=place([[-.052,-.016,.002],[-.045,.004,0],[-.026,.015,0],[0,.015,0],[.029,.013,0],[.046,.007,0],[.055,.023,0]])
    m.tube(g,V([.002,.006,.007,.008,.007,.005,.002])*scale,weights,ANTIQUE,n=7,axis=frame[:,2])
    body([[.022,.012,.012],[.032,.015,.014],[.087,.013,.012],[.112,.015,.013]],'47302a','hide',n=10)
    t=np.linspace(0,1,53)
    p=np.stack([.014*np.sin(t*TAU*7),.029+.076*t,.013*np.cos(t*TAU*7)],axis=1)
    m.tube(place(p),.0016*scale,weights,'b18e65','welt',n=4,axis=frame[:,1])
    body([[.100,.015,.014],[.106,.019,.016],[.114,.014,.012],[.124,.020,.017],[.136,.015,.014],[.147,.002,.002]],GOLD,'steel',n=8)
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

def build(male):
    m=Surface(rig(male))
    Jacket(m,male).build()
    trousers(m,male)
    for s in [-1,1]:
        Boot(m,male,s).build()
        Sleeve(m,male,s).build()
    equipment(m,male)
    texture=dict(map='hide.webp',normal='hide-n.webp',orm='hide-r.webp',metal=1.,scale=.92,double=True)
    m.save('uniform-'+('m' if male else 'f'),{name:texture for name in ('Uniform','HeldBlade','StowedGrip')})

if __name__=='__main__':
    for male,cut in [(False,'f'),(True,'m')]:
        if len(sys.argv)==1 or cut in sys.argv:build(male)
