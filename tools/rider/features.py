"""Portrait anatomy and rig fitting. Work in the local head frame in mm."""
import numpy as np
from mesh import ease, tint, unit
from scipy.spatial.distance import cdist
from human import delta
from tessellate import relax, flutter
from likeness import TARGETS, SCULPT, project, shift

# Nasal vestibules, arranged as two nested loops.
RIM=np.r_[344:355,366,7105:7116,7126]
LINING=np.r_[381:392,7141:7152]
RECESS=np.r_[392:399,7152:7159]

# Within the two orbital loops vertex numbering is mirrored exactly.
UPPER=np.array([66,63,60,57,54,1,0,6,9,12,15,18])
LOWER=np.array([66,69,72,53,50,47,44,41,36,33,30,27,24,21,18])

class Portrait:
    def __init__(self,f):
        self.index=f.index
        self.target={key:np.asarray(value,float) for key,value in TARGETS[f.index].items()}
        self.origin=np.array([0.,f.joints['eye.R'][0,1],0.])
        source=np.array(SCULPT[f.index])
        self.centres=source[:,:3]
        self.trims=source[:,3:]
        self.f=f
        vi,tri,*_=f.chart()
        self.tri=vi[tri]

    def warp(self,p):
        return p+shift((p-self.origin)*1000,self.centres,self.trims)*.001

    def detail(self,p,joy):
        i=self.index
        v=(p-self.origin)*1000
        x,y,z=v.T.copy()
        a=abs(x)
        side=np.tanh(x/7)
        h=y-v[474,1]
        face=ease(-76,-122,z)
        # Fully relax the jaw until the inner edges of the lips meet.
        # Weights here come from the hinge, including the mouth corners.
        jaw=ease(6.,25.,-delta('jawOpen')[:,1]*self.f.scale[1]*1000)
        gap=np.clip(v[474,1]-v[493,1]+.34,.1,2.45)
        mouth=ease(25.,16.,a)*np.exp(-(h/10.5)**2)*face
        compress=.55*np.exp(-((a-11)/5.8)**2)
        close=mouth*(gap+compress)*(1.-joy)
        v[:,1]+=close*(jaw-.30)
        v[:,2]-=close*jaw*.35
        # The bow of the upper lip. The thin ridge turns into the philtrum.
        bow=np.exp(-((h-6.8)/4.1)**2)*face
        v[:,1]+=(.85*np.exp(-((a-5.)/3.8)**2)-.26*np.exp(-(x/3.2)**2))*bow
        v[:,2]-=(.52*np.exp(-((a-5.)/3.2)**2)-.32*np.exp(-(x/2.9)**2))*bow
        # Give volume to the paired lower lip pads and soften the transition
        # into the central depression above the mental eminence.
        pad=np.exp(-((a-7.)/9.)**2-((h+6.+joy*5.)/5.8)**2)*jaw*face
        v[:,2]-=.20*pad
        v[:,1]+=.96*pad*np.exp(-(a/8.8)**2)
        # A relaxed lip rounds back onto the teeth. Smiling narrows it
        # at the corners but still shows the thicker central vermilion.
        lower=h-(v[493,1]-v[474,1])
        body=jaw*face*np.exp(-((lower+5.)/7.9)**2-(a/19.)**4)
        full=[.74,1.68,1.01,.44,.61,.59,1.31,.57,1.24,.67,.6][i]
        v[:,2]-=full*body
        if joy:
            opening={1:.45,2:1.36,10:.0}[i]
            v[:,1]-=body*(opening+full*ease(-1.,-11.,lower))
            mid=face*ease(25.,5.,a)*np.exp(-((h+2.)/10.)**2)
            v[:,1]-=.39*mid
        # Fill out the labiomental fold without softening the free lip edge.
        # This also rounds the silhouette under the chin in a three-quarter pose.
        furrow=[3.14,1.34,1.5,1.92,1.5,1.77,2.41,2.08,2.6,1.91,1.82][i]
        crease=np.exp(-((y-v[491,1])/7.62)**2-(a/18.2)**2)*face
        v[:,2]-=furrow*crease
        v[:,2]-=.74*face*np.exp(-((a-18.)/13.)**2-((h+13.)/11.)**2)
        # Round the lower lip into this fold. At its centre, the source
        # topology turns almost at a right angle within one short edge.
        lower_edge=np.exp(-((y-v[492,1])/3.17)**2-(a/11.7)**2)*face
        projection=[1.27,.63,.62,.76,.89,.77,.71,.98,.54,1.14,.72][i]
        v[:,2]+=projection*lower_edge
        v[:,1]+=.59*lower_edge
        # Malar fat, nasolabial furrow and dimples. A lifted cheek shortens
        # the lower eyelid and deepens the crease on the same side.
        sides=[(.06,.1),(.98,1.),(.41,1.),(.31,.77),(.13,.72),(.32,.21),
               (.16,.47),(.35,.97),(.01,.04),(.27,.14),(.9,.83)]
        right,left=sides[i]
        lift=np.where(x>0,right,left)*face*(.22+.78*joy if self.f.opening else 1.)
        height=h-5.
        corner=np.where(x>0,v[423,0],-v[7182,0])
        foldpath=corner+3.8-.29*height-.009*height**2
        crest=np.exp(-((a-foldpath)/2.05)**2-((h-10.)/10.1)**2)
        dimple=np.exp(-((a-corner-3.5)/3.8)**2-((h-4.)/6.)**2)
        smile=np.exp(-((a-corner)/9.)**2-((h-2.)/7.9)**2)
        cheek=np.exp(-((a-39.)/18.)**2-((y+29.)/14.)**2)
        mound=np.exp(-((a-foldpath-8.4)/8.6)**2-((h-9.)/11.2)**2)
        v[:,0]+=side*lift*(.72*smile+1.1*cheek)
        v[:,1]+=lift*(1.14*smile*(1.-joy)+1.22*cheek)
        v[:,2]+=lift*(1.28*crest+1.57*dimple-2.24*cheek-1.67*mound)
        # The corner crease on Jack's left runs above the sealed lips.
        # Keep the crease independent from the line of the mouth.
        if i==4:
            crease=face*np.exp(-((a-corner+3.6)/12.)**2-(h/11.)**2)
            v[:,1]-=crease*np.where(x>0,.55,1.56)
        # Follow the outside corner across the cheek as it curls. The
        # relaxed mouth is a little narrower than the default smile.
        narrowing=[1.31,-.31,.0,.83,1.97,1.32,1.35,1.08,.0,1.08,.0][i]
        turning=[-.27,.14,.35,1.45,.82,1.04,.51,1.36,.0,.13,.23][i]
        lower_pad=[.58,.88,.14,.29,1.08,.16,.81,1.55,.0,.88,.28][i]
        curl=face*np.exp(-((a-corner+2.4)/11.6)**2-((h-1.)/12.5)**2)
        v[:,0]-=side*narrowing*curl
        v[:,1]+=lower_pad*body*ease(-1.,-9.,lower)-turning*curl
        if i==1:
            # High cheek pads raise both ends of Rhiannon's smile.
            v[:,1]+=.54*joy*smile*face
            v[:,2]-=.67*joy*cheek*face
            v[:,1]+=1.47*joy*body
        if i==2:
            # The right side of Ridoc's grin opens less than the left.
            v[:,1]-=.90*joy*curl*ease(-4.,15.,x)
        # Calibrate the chin height separately from the jaw hinge to keep
        # the different expressions legible at gameplay distance.
        length=[.35,-1.17,.0,1.44,2.06,.35,2.31,.95,.0,1.12,1.23][i]
        chin=np.exp(-((y+106.)/18.)**2)*ease(-60.,-105.,z)*ease(57.,22.,a)
        v[:,1]-=length*chin
        # Trace the visible hinge and chin against the reference profile.
        if i==0:
            jawline=np.exp(-((a-32.)/18.)**2-((y+85.)/23.)**2-((z+111.)/26.)**2)
            apex=np.exp(-((a-16.)/13.)**2-((y+99.)/13.)**2-((z+125.)/18.)**2)
            v[:,0]+=side*(3.5*jawline+1.9*apex)
            v[:,2]-=1.45*jawline
            v[:,1]-=1.05*jawline
        if i==4:
            v[:,0]+=2.85*np.exp(-((x-63.)/13.)**2-((y+59.)/29.)**2-((z+71.)/27.)**2)
            v[:,1]+=1.55*np.exp(-((x-42.)/16.)**2-((y+106.)/16.)**2-((z+94.)/32.)**2)
        if i==6:
            v[:,0]-=4.21*np.exp(-((x+53.)/16.)**2-((y+76.)/26.)**2-((z+82.)/34.)**2)
            v[:,1]+=.91*np.exp(-((x+24.)/21.)**2-((y+111.)/16.)**2-((z+105.)/31.)**2)
        if i==7:
            v[:,0]-=1.49*np.exp(-((x+51.)/22.)**2-((y+82.)/25.)**2-((z+79.)/33.)**2)
            v[:,1]-=1.10*np.exp(-((x+44.)/24.)**2-((y+94.)/22.)**2-((z+89.)/33.)**2)
        if i==8:
            # Square angle of the ramus, long plane below the cheekbone and
            # broad mental eminence. Keep the sternomastoid and ear roots
            # independent of the corner of the jaw when he turns his head.
            angle=np.exp(-((a-58.)/14.)**2-((y+86.)/21.)**2-((z+74.)/27.)**2)
            masseter=np.exp(-((a-55.)/17.)**2-((y+59.)/23.)**2-((z+91.)/32.)**2)
            inset=np.exp(-((a-47.)/13.)**2-((y+48.)/17.)**2-((z+111.)/19.)**2)
            chin=np.exp(-((a-17.)/14.)**2-((y+105.)/19.)**2-((z+127.)/24.)**2)
            base=np.exp(-((a-15.)/14.)**2-((y+115.)/8.)**2-((z+120.)/26.)**2)
            curve=np.exp(-((a-30.)/15.)**2-((y+79.)/29.)**2-((z+119.)/32.)**2)
            v[:,0]+=side*(2.14*angle+1.22*masseter+2.22*chin-.72*curve)
            v[:,1]-=3.45*angle+1.16*base
            v[:,2]+=1.25*inset-1.41*chin-.44*masseter
            taper=np.exp(-((x-55.)/17.)**2-((y+84.)/17.)**2-((z+88.)/19.)**2)
            v[:,0]-=2.02*taper
            v[:,1]+=1.81*np.exp(-((x-27.)/14.)**2-((y+108.)/8.4)**2-((z+121.)/19.)**2)
            # His top lip curls over the lower, but a narrow hard ridge
            # at the vermilion border would read as a pout in profile.
            lip=face*np.exp(-(a/21.)**4-((h-4.)/13.)**2)
            outer=face*np.exp(-((a-22.)/10.)**2-((h+.6)/12.)**2)
            border=face*np.exp(-(a/16.)**4-((h+9.)/5.6)**2)
            v[:,2]+=lip*(2.35-1.41*jaw)+.77*outer
            v[:,0]+=side*1.54*outer
            v[:,1]+=1.32*bow*np.exp(-((a-7.4)/7.4)**2)-1.27*border
            v[:,1]-=1.03*outer
            v[:,1]+=.84*lip*np.exp(-((h+1.8)/5.2)**2-((x+6.5)/12.)**2)
        # Blend the upper lip into the long columns of the philtrum. Avoid
        # concentrating a specular highlight on the top edge of the lip.
        ridge=np.exp(-((h-8.4)/3.6)**2-((a-6.7)/8.9)**2)*face
        v[:,2]+=ridge*(.97 if i==8 else .46)
        # Round the lobule and alar cartilage while preserving the thin
        # rim of each nostril and the separation at the columella.
        nose=y-v[297,1]
        nasal=ease(v[297,2]+29.,v[297,2]+8.,z)
        tip=np.exp(-((nose+.7)/5.7)**2-((a-5.8)/5.4)**2)*nasal
        wing=np.exp(-((nose+3.)/5.7)**2-((a-14.3)/4.4)**2)*face
        v[:,0]+=side*(.48*tip+.92*wing)
        v[:,2]-=.84*tip+.94*wing
        v[:,1]-=.52*wing
        dome=np.exp(-((nose-.23)/6.1)**2-(a/8.9)**2)*nasal
        radius=[1.57,.38,.54,.35,.67,.44,1.21,.68,.66,.63,.34][i]
        v[:,2]+=radius*dome
        v[:,1]+=.77*dome
        v[:,0]+=.64*side*dome
        if i==8:
            # Wide, rounded tip with a flatter bridge and a tucked
            # columella. Raise the nostril rim without pinching the wing.
            bridge=np.exp(-((nose-7.)/11.)**2-(a/9.2)**2)*nasal
            ala=np.exp(-((nose+5.)/6.1)**2-((a-14.1)/5.6)**2)*face
            v[:,2]+=2.12*bridge+.03*dome+.73*wing
            v[:,1]+=.22*ala-.68*dome
            v[:,0]+=side*(.18*dome-.48*ala)
        # Form the soft return under the ala and hollow out the airway.
        # The lateral ridge is supported independently of the septum.
        flare=[.82,1.12,.91,1.13,1.03,.95,.90,.96,.96,1.08,.99][i]
        for loop,depth,stretch in [(RIM,.05,.044),(LINING,.64,.064),(RECESS,2.25,.102)]:
            v[loop,0]+=stretch*flare*(x[loop]-np.sign(x[loop])*9.82)
            v[loop,1]+=depth*flare
            v[loop,2]+=.36*depth*flare
        # Lower orbital roll and subtle furrow between the eyebrows.
        orbit=y-np.where(x>0,v[44,1],v[6828,1])
        contour=orbit+4.1-.014*(a-32.)**2
        lid=np.exp(-((a-30.)/14.)**2)*face
        v[:,2]+=lid*(.30+.28*lift)*(.60*np.exp(-((contour+2.4)/2.4)**2)
                                     -1.18*np.exp(-(contour/2.55)**2))
        worry=[.17,.025,.12,.21,.97,.55,.22,.1,.89,.27,.21][i]
        brow=np.exp(-((y-15.)/10.7)**2)*face
        v[:,2]+=worry*brow*(.87*np.exp(-((a-3.9-.15*(y-13))/1.7)**2)
                             -1.23*np.exp(-((a-8.8)/4.2)**2))
        if i==8:
            # The paired corrugators sit just in front of the nasal root.
            # Deepen the converging furrow where they gather the brow.
            root=np.exp(-((y-7.8)/8.3)**2)*face
            v[:,2]+=root*(.94*np.exp(-((a-4.6-.17*y)/2.1)**2)
                         -1.37*np.exp(-((a-12.)/5.9)**2))
        # Round the columella into a saddle shape behind the nose tip.
        saddle=np.exp(-(x/5.8)**2-((nose+8.6)/4.6)**2)
        saddle*=ease(v[297,2]+23.,v[297,2]+11.,z)
        v[:,1]+=saddle*(.94 if i in (0,6,8) else .5)
        v[:,2]+=1.22*saddle
        nasal_skin=np.exp(-(a/19.)**4-(nose/11.)**4)*nasal
        nasal_skin[np.r_[LINING,RECESS]]=0.
        hinge=np.exp(-((a-52.)/24.)**2-((y+71.)/33.)**2-((z+88.)/25.)**2)
        weight=np.clip(.42*nasal_skin+.21*hinge+.18*ridge+.35*lower_edge,0.,.46)
        v=relax(v,self.tri,weight)
        # Model the leading edge of the ala as a round lobe. A shallow
        # notch separates it from the central dome. The nostril rolls up
        # into this lobe and curves back down on either side.
        x,y,z=v.T.copy()
        a=abs(x)
        b=y-v[297,1]
        tip_depth=v[297,2]
        lower=ease(tip_depth+27.,tip_depth+12.,z)
        nose=np.exp(-((b+5.)/8.7)**2)*lower
        divide=np.exp(-((a-10.6)/2.8)**2)*nose
        arch=np.exp(-((a-9.8)/4.1)**2-((b+5.)/4.)**2)*lower
        ridge=np.exp(-((a-14.6)/3.9)**2-((b+6.1)/6.1)**2)
        ridge*=ease(tip_depth+26.,tip_depth+17.,z)
        septum=np.exp(-(a/5.6)**2-((b+4.6)/5.5)**2)*lower
        v[:,1]+=1.04*arch-.24*ridge-.63*septum
        v[:,2]+=.91*divide-.35*ridge
        v[:,0]+=.42*lower*np.exp(-((b+6.)/6.3)**2)*np.tanh((a-9.5)/2.8)*np.tanh(x/5.3)
        # Allow a little asymmetry to the nasal tip relative to the root.
        # The wings follow, tapering into the fixed cheek beside each ala.
        offset=[
            (-.86,-.45,-.82),(.41,-1.13,.77),(.0,.0,.0),(-.34,1.13,.0),
            (-.81,.0,.12),(-.81,.17,-.31),(.75,1.17,-.88),(.0,.0,.0),
            (.0,.0,.0),(.0,.39,.0),(-.61,.39,-.55)
        ][i]
        lobule=np.exp(-(a/15.2)**4-((b+.41)/14.)**2)*lower
        v+=np.array(offset)*lobule[:,None]
        if i in (0,1,6):
            pinch={0:.41,1:.0,6:1.34}[i]
            v[:,0]-=np.sign(x)*pinch*ease(5.,14.,a)*np.exp(-(a/21.)**6-((b+3.)/8.)**2)*face
            v[:,1]-=.54*arch
        return v*.001+self.origin

    def apply(self):
        f=self.f
        prior=f.points.copy()
        fitted=self.warp(prior)
        result=self.detail(fitted,float(bool(f.opening)))
        # Match the projected spacing of the upper and lower lid margins.
        # Blink then closes the adjusted gap, even at full expression.
        move=self.warp(prior+f.blink*f.scale)-fitted
        x,y,z=((prior-self.origin)*1000).T
        move*=((ease(5.,15.,abs(x))*ease(59.,47.,abs(x))*ease(24.,10.,abs(y))*ease(-91.,-111.,z))[:,None])
        blink=np.zeros_like(move)
        for side in range(2):
            ids=np.r_[UPPER,LOWER[1:-1]]+6784*side
            contour=project(self.index,result[ids])
            a,top,b,bottom,iris=self.target['eyes'][5*side:5*side+5]
            tangent=unit(b-a)
            down=tangent[::-1]*[-1.,1.]
            w=np.linalg.norm(b-a)
            # Inclination of the canthi and surface-normal depth of each
            # eyelid are measured separately. Fill in the tear line with
            # a shallow arc, rising into the outer edge of each eye.
            t=np.clip((contour-a)@tangent/w,.0,1.)
            arc=(4.*t*(1.-t))**.92
            lift=(top-a)@down
            depth=(bottom-a)@down
            anchor=ids-6784*side
            is_upper=np.isin(anchor,UPPER)
            wants=arc*np.where(is_upper,lift,depth)
            contour_y=(contour-a)@down
            width=np.where(side,t,1.-t)
            tail=ease(.52,.92,width)
            target_y=.29*contour_y+.71*wants
            target_y-=tail*.9*arc
            target_y+=np.where(is_upper,0.,.96*arc-.28)
            if self.index==1:
                target_y+=np.where(is_upper,-1.82-.68*side,.33)*arc
            if self.index==4:
                # Jack peers a little upward, chin down under the heavy brow.
                target_y+=np.where(is_upper,-.28,.76)*arc
            if self.index==8:
                # The upper lid peaks above the iris, then turns down
                # sharply over the outside third. The inside stays low.
                rise=ease(.1,.5,width)
                target_y+=np.where(is_upper,.86-1.63*rise,.64)*arc
            # A hooded outer lid and slight hollow behind the tear meniscus
            # break the otherwise straight line where the lower lid turns.
            # Measurements are in projected portrait pixels, not world mm.
            hood=[.27,.12,-.67,.41,1.24,-.22,.32,.52,1.22,.61,.19][self.index]
            roundness=[1.13,.58,.46,.87,.39,.34,.56,.71,.79,1.29,.73][self.index]
            hollow=np.exp(-((t-.47)/.248)**2)
            target_y+=np.where(is_upper,hood+.84*tail-.44*hollow,
                               roundness*(1.31*hollow-.54))*arc
            move_up=[.12,1.48,.0,1.42,.51,1.01,.54,2.29,.0,.38,.18][self.index]
            target_y-=move_up*(.35+.65*arc)
            diff=target_y-contour_y
            slope=(project(self.index,result[ids]+[0.,.001,0.])-contour)@down
            dy=np.clip(diff/slope,-2.66,2.17)
            # A narrow RBF keeps the eyelid rim, duct, lash bed and
            # orbital roll continuous while leaving the skull intact.
            eye=result[ids]
            near=np.flatnonzero(np.linalg.norm(result-eye.mean(0),axis=1)<.047)
            def influence(p):
                distance=cdist(p,eye,'sqeuclidean')
                return np.exp(-distance/(2*.005**2))
            control=np.linalg.solve(influence(eye)+np.eye(len(ids))*.19,dy)
            change=influence(result[near])@control*.001
            result[near,1]+=change
            # The upper lid lies against the cornea, tucking in beneath
            # the brow. Shape the crease in relief on the moving skin.
            pts=(result[near]-self.origin)*1000.
            xx,yy,zz=pts.T
            loop=(result[UPPER+6784*side]-self.origin)*1000.
            lateral=np.abs(xx)
            d=yy-np.interp(lateral,abs(loop[:,0]),loop[:,1])
            shell=ease(-3.4,-1.4,np.interp(lateral,abs(loop[:,0]),loop[:,2])-zz)
            bed=shell*ease(15.,25.,lateral)*ease(48.,40.,lateral)
            fold=[.64,.53,.42,.56,.43,.47,.85,.63,.94,.45,.65][self.index]
            fold*=np.exp(-((d-3.75)/1.43)**2)-.43*np.exp(-((d-1.62)/1.12)**2)
            result[near,2]+=.001*bed*fold
            # Keep the blink endpoint over the anterior of the globe.
            mask=np.where((prior[:,0]<0)==side,1.,0.)[:,None]
            u,l=np.array([1,44])+6784*side
            stroke=move[l,1]-move[u,1]
            span=fitted[u,1]-fitted[l,1]
            blink+=mask*move*np.clip((span+.0017)/stroke,.63,1.)
            blink[near,1]-=change*.79
        f.points=result
        flutter(result,self.tri,blink)
        f.blink=blink/f.scale
        # The lower lid may rise with the cheek. Keep the caruncle and
        # outer canthus stable under a simultaneous smile and full blink.
        near_eyes=ease(3.,-13.,y+10.)+ease(59.,69.,abs(x))
        lower=np.clip(near_eyes,0.,1.)
        for name,key in [('breath','Breathe'),('smile','Smile')]:
            factor=-1 if f.opening and name=='smile' else 1
            d=f.morphs[key]*f.scale*factor
            adjusted=self.warp(prior+d)
            if factor<0:
                change=self.detail(adjusted,0.)-result
                change*=ease(-.014,-.038,(fitted-self.origin)[:,1])[:,None]
            else:
                change=adjusted-fitted
                change*=lower[:,None]
            setattr(f,name,change/(factor*f.scale))
        f.morphs.update(Blink=f.blink,Smile=f.smile,Breathe=f.breath)


    def eye(self,m,side,color):
        """Fit the scleral cap to both lids, then aim the iris at the portrait gaze."""
        ids=np.r_[UPPER,LOWER[1:-1]]+6784*side
        lid=(self.f.points[ids]-self.origin)*1000
        c=lid[[5,len(UPPER)+5]].mean(0)
        # The lid rests on an aspherical cap. A quadratic fit permits the
        # globe to sit deeper toward the lateral canthus than at the duct.
        def fields(xy):
            x,y=(xy-c[:2]).T
            return np.column_stack((np.ones_like(x),x,y,x*x,y*y,x*y))
        a=fields(lid[:,:2]); ridge=np.diag([1.4,5.,5.,32.,92.,80.])
        prior=np.array([c[2],.115*(-1 if side else 1),0.,.029,.029,0.])
        form=np.linalg.solve(a.T@a+ridge**2,a.T@lid[:,2]+ridge**2@prior)
        form[0]+=1.60
        def cap(xy,bulge=0.):
            rim=np.linalg.norm(xy-c[:2],axis=1)
            depth=fields(xy)@form-bulge+8.*ease(11.7,18.9,rim)
            return np.column_stack([xy,depth])*.001+self.origin
        # Center and change of gaze are independent per eye. Project back
        # onto this curved surface after the movement to avoid sliding.
        center=c[:2].copy()
        center[1]+=.53
        goal=self.target['eyes'][4+5*side]
        aim=center.copy()
        for _ in range(4):
            uv=project(self.index,cap(aim+np.r_[[[0.,0.]],np.eye(2)*.1],.69))
            aim+=np.linalg.solve((uv[1:]-uv[0]).T*10.,goal-uv[0])
        aim=center+np.clip(aim-center,[-6.9,-3.],[6.9,3.])
        # At a three-quarter angle the tear duct and the temple hide
        # different fractions of each globe. Align the visible pupil to
        # the viewer in the portrait pose, retaining the relaxed forward
        # gaze for traversal. Offsets are in mm on the curved eye cap.
        right,left,height=[
            (1.38,1.34,.94),(.88,.39,.47),(.67,.95,-.31),(.16,-1.04,.67),
            (1.18,1.84,1.23),(.94,.97,.58),(-1.08,-1.46,.76),(-1.26,-1.68,1.1),
            (1.85,.06,.27),(.99,.07,.64),(.70,.38,.44)
        ][self.index]
        aim+=[left if side else right,height]
        if self.index==8 and not side:
            aim[1]-=.26
        # The surface is most finely tessellated at the limbus.
        radius=[6.45,6.32,6.22,6.4,6.49,6.31,6.52,6.39,6.53,6.59,6.32][self.index]
        radial=np.array([1.2,2.6,3.85,5.1,radius,6.94,8.2,9.9,12.1,14.7,17.3,19.5])
        n=36
        a=np.arange(n)*2*np.pi/n
        direction=np.c_[np.cos(a),np.sin(a)]
        dr=np.vstack([np.zeros((1,2)),(radial[:,None,None]*direction).reshape(-1,2)])
        r=np.linalg.norm(dr,axis=1)
        # Round the corneal front. Hold the periphery of the globe still
        # beneath the lids during both eye-tracking and micro-movements.
        depth=.73*np.maximum(0.,1.-(r/6.65)**2)**1.35
        def place(offset):
            xy=center+dr+offset*ease(19.5,6.1,r)[:,None]
            return cap(xy,depth)
        p=place([0.,0.])
        moves={name:place(move)-p for name,move in [
            ('Portrait',aim-center),('Glance',[-1.28,0]),('Look',[0.,1.16])]}
        # Encode the paired iris charts at their native atlas positions.
        corner=np.array([.291,.709] if side else [.709,.291])
        scale=.127/np.maximum(radius,r*.515)
        uv=corner-dr*scale[:,None]
        tri=[]
        for k in range(n):
            j=(k+1)%n
            tri.append((0,j+1,k+1))
            for row in range(len(radial)-1):
                i=1+n*row
                tri.extend(((i+k,i+j,i+k+n),(i+j,i+j+n,i+k+n)))
        tri=np.asarray(tri)
        # Optical normals follow the steeper cornea then ease onto the
        # sclera. The outermost region stays inside the orbit during gaze.
        curvature=8.25+3.75*ease(.82*radius,1.09*radius,r)
        lateral=dr/curvature[:,None]
        lateral*=np.minimum(1.,.98/np.maximum(.01,np.linalg.norm(lateral,axis=1)))[:,None]
        n=np.c_[lateral,-np.sqrt(1.-(lateral*lateral).sum(1))]
        # Ambient shadow cast by the lash bed and the corners of the eye.
        # Evaluate it between the two main gaze poses so during an eye
        # movement it stays against the lid rather than crossing the pupil.
        xy=((p+moves['Portrait']*.83-self.origin)*1000.)[:,:2]
        x=xy[:,0]*(-1. if side else 1.)
        def rim(loop):
            v=(self.f.points[loop+6784*side]-self.origin)*1000.
            a=abs(v[:,0])
            order=np.argsort(a)
            return np.interp(x,a[order],v[order,1])
        u=rim(UPPER)
        l=rim(LOWER)
        h=np.clip((xy[:,1]-l)/np.maximum(u-l,1.5),0.,1.)
        corner=1.-ease(1.1,8.65,u-l)
        inner=ease(27.,19.,x)
        # The root of the upper lashes casts a soft shadow, most
        # pronounced where the eye tapers into either corner.
        top=ease(.17,.96,h)
        shade=(1.-.54*top-.13*ease(.33,.0,h))*(1.-.48*corner)
        # Fresher colour just inside the limbal ring. Leave the pupil
        # and outer border dark, even under the brightest fill light.
        iris=ease(.33,.56,r/radius)*ease(.98,.83,r/radius)
        shade*=1.+iris*(.52 if self.index in (1,2,3,5,7,8,9) else .09)
        attenuation=shade[:,None]*tint(color)*(1.-inner[:,None]*[.02,.18,.14])
        # Warm the sclera toward the canthi, where the lid adds colour
        # and the eye reflects less open sky.
        white=ease(.98,1.49,r/radius)
        density=[-.08,-.14,-.14,.15,.31,.14,-.05,-.02,.0,.24,.17][self.index]
        attenuation*=1.-white[:,None]*(np.array([.03,.15,.19])+density)
        # Some portraits face across the brighter valley, so the upper
        # lid shields one eye from a little more of the bounce light.
        if self.index in (0,1,2,8):
            attenuation*=1.16 if side else .964
        m.append(p,tri,uv,'Head',attenuation,n,moves,layer='Eyes')
