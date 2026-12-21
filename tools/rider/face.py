"""Fit the supplied rider portrayals to CC0 reference geometry offline."""
import numpy as np
from mesh import Surface, V, X, Y, ease, norms, turn, unit
from human import obj,morph,bones,delta,binding
from rig import HEAD,rig
import sys

# Adult craniofacial presets. Each design combines independent CC0 morphs
# and local modelling around the zygoma, jaw hinge, lips and neck. Expressions
# stay subtle in the rest pose so the same face also works in a difficult jump.
HEADS=[
    # Violet
    ((.82,.04,.14),{
        'head-oval':.27,'head-fat-decr':.30,'chin-prominent-incr':.19,
        'chin-width-incr':-.13,'chin-height-decr':.17,'nose-point-up':.08,
        'nose-scale-horiz-decr':.22,'nose-hump-incr':.13,
        'eyebrows-angle-up':.26,'eyebrows-trans-down':.06,
        'mouth-scale-horiz-incr':.04,'mouth-upperlip-volume-incr':.25}),
    # Rhiannon
    ((.06,.88,.06),{
        'head-oval':.25,'head-fat-decr':.15,'chin-height-decr':.1,
        'chin-prominent-incr':.07,'nose-point-up':.13,
        'nose-scale-horiz-decr':.12,'eyebrows-angle-up':.25,
        'mouth-angles-up':.29,'mouth-upperlip-volume-incr':.13}),
    # Ridoc
    ((.54,.16,.30),{
        'head-square':.22,'head-oval':.11,'chin-height-decr':.14,
        'chin-prominent-incr':.18,'chin-width-incr':.09,
        'nose-point-down':.1,'nose-hump-incr':.19,
        'mouth-scale-horiz-incr':.12,'mouth-upperlip-volume-incr':.15,
        'mouth-angles-up':.13,'eyebrows-angle-up':.12,'eyebrows-trans-down':.10}),
    # Sawyer
    ((.85,.07,.08),{
        'head-fat-decr':.16,'head-age-incr':.13,'chin-width-incr':.23,
        'chin-height-decr':.28,'chin-prominent-incr':.1,'nose-hump-incr':.33,
        'nose-scale-depth-incr':.11,'nose-point-down':.08,
        'mouth-scale-horiz-incr':.2,'mouth-angles-up':.16,
        'eyebrows-trans-down':.05,'eyebrows-angle-up':.13}),
    # Jack
    ((.90,.04,.06),{
        'head-square':.46,'head-fat-decr':-.08,'head-age-incr':.16,
        'chin-width-incr':.40,'chin-height-decr':.18,'chin-prominent-incr':.25,
        'nose-point-up':.16,'nose-scale-horiz-decr':-.16,'nose-hump-incr':.08,
        'mouth-angles-up':-.17,'mouth-scale-horiz-incr':.02,
        'eyebrows-angle-up':.52,'eyebrows-trans-down':.16}),
    # Dain
    ((.8,.12,.08),{
        'head-square':.2,'head-fat-decr':.32,'head-age-incr':.23,
        'chin-prominent-incr':.31,'chin-width-incr':.15,'nose-hump-incr':.32,
        'nose-point-down':.18,'nose-scale-horiz-decr':.12,
        'mouth-scale-horiz-incr':.11,'mouth-upperlip-volume-incr':.13,
        'eyebrows-angle-up':.21,'eyebrows-trans-down':.1}),
    # Imogen
    ((.65,.08,.27),{
        'head-diamond':.22,'head-fat-decr':.31,'chin-width-incr':-.14,
        'chin-height-decr':.14,'chin-prominent-incr':.24,'nose-point-up':.18,
        'nose-scale-depth-incr':.13,'nose-scale-horiz-decr':.16,
        'mouth-upperlip-volume-incr':.29,'mouth-scale-horiz-incr':.17,
        'eyebrows-angle-up':.34,'eyebrows-trans-down':.08}),
    # Bodhi
    ((.46,.23,.31),{
        'head-oval':.16,'head-fat-decr':.18,'chin-prominent-incr':.24,
        'chin-height-decr':.17,'nose-hump-incr':.14,'nose-scale-depth-incr':.08,
        'mouth-angles-up':.16,'mouth-scale-horiz-incr':.22,
        'mouth-upperlip-volume-incr':.11,'eyebrows-angle-up':.14}),
    # Xaden
    ((.57,.12,.31),{
        'head-diamond':.13,'head-square':.19,'head-fat-decr':.49,
        'head-age-incr':.16,'chin-prominent-incr':.34,'chin-width-incr':.17,
        'nose-scale-horiz-decr':.1,'nose-hump-incr':.33,'nose-point-down':.06,
        'nose-scale-depth-incr':.21,'mouth-scale-horiz-incr':.18,
        'mouth-upperlip-volume-incr':.26,'mouth-angles-up':-.04,
        'eyebrows-angle-up':.33,'eyebrows-trans-down':.12}),
    # Garrick
    ((.72,.18,.10),{
        'head-square':.36,'head-fat-decr':.18,'chin-width-incr':.38,
        'chin-prominent-incr':.27,'chin-height-decr':.31,
        'nose-scale-depth-incr':.1,'nose-hump-incr':.20,
        'mouth-scale-horiz-incr':.06,'mouth-upperlip-volume-incr':.25,
        'eyebrows-angle-up':.18,'eyebrows-trans-down':.08}),
    # Liam
    ((.86,.06,.08),{
        'head-oval':.20,'head-fat-decr':.29,'head-square':.15,
        'chin-width-incr':.23,'chin-prominent-incr':.25,'chin-height-decr':.17,
        'nose-point-up':.06,'nose-hump-incr':.12,'nose-scale-horiz-decr':.15,
        'mouth-angles-up':.32,'mouth-scale-horiz-incr':.18,
        'eyebrows-angle-up':.13,'eyebrows-trans-down':.02})
]
# Left and right in the rider's anatomical frame. Small asymmetries shape
# the gaze and lift one corner of the mouth on the more playful riders.
#               squint, brow left/right, smile left/right
EXPRESSION=[
    (.20, .22,.12, .015,.045),
    (.24, .04,.03, .49,.54),
    (.28, .16,.03, .43,.14),
    (.23, .13,.10, .133,.053),
    (.26, .54,.57, .042,-.025),
    (.20, .21,.15, .058,.014),
    (.18, .06,.23, .19,.039),
    (.26, .09,.03, .37,.3),
    (.25, .30,.28, .009,.004),
    (.26, .15,.14, .034,.02),
    (.24, .04,.03, .56,.58)
]
# Local offsets in mm at the jaw, cheek, lateral neck and upper lip.
SCULPT=[
    (-1.8,  .65, -1., -.30), ( .5, 1.25, .0,  .45), (1.,  .5, 1.,  .30),
    ( 1.2, 1.25,  .6, -.25), (3.6,  .60, 4.,  .20), (1.9, .2, 2., -.15),
    (-2.1, 1.55, -.4,  .50), (-.4,  .65, .4,  .40), (2.2,1.7,2.1,  .65),
    ( 3.8,  .75, 4.4,  .50), (1.9,  .95,1.3, -.20)
]
TINT=[
    (.83,.73,.74),(1.,.98,.96),(.53,.41,.375),(.91,.78,.75),
    (.94,.82,.81),(.68,.55,.48),(.79,.65,.68),(.60,.42,.36),
    (.54,.38,.32),(.75,.58,.52),(.91,.79,.73)
]

# Upper part of the cut chart carries the face. A second island at the
# bottom keeps the real neck UVs for the ink running up to Xaden's jaw.
SIZE=(768,1856)
FACE_RECT=(1280,352,2048,1768)
NECK_RECT=(400,0,1168,440)
BROW_COLOR=['4c3529','271817','211716','38251c','ae8c65','382419',
            '2d201e','211819','161417','342420','795337']
EYE_WHITE=['b1abad','958883','a49a91','b0a7a2','ada6a4','aaa198',
           'b0a7a6','a79a92','a19489','aea7a4','b2aea9']

def wound(x,y):
    """Signed distance in millimetres to the scar crossing the left brow."""
    return -x-44+.476*y+.4*np.sin(y*.31)+.22*np.sin(y*.73)

class Face:
    def __init__(self,index):
        self.index=index
        self.male=index not in (0,1,6)
        sex='male' if self.male else 'female'
        blend,features=HEADS[index]
        targets={f'{n}-{sex}-young':w for n,w in zip(['caucasian','african','asian'],blend)}
        targets[f'universal-{sex}-young-maxmuscle-averageweight']=.49
        targets.update(features)
        squint,left,right,smile_l,smile_r=EXPRESSION[index]
        targets.update({'eyeSquintLeft':squint,'eyeSquintRight':squint*.92,
                        'browDownLeft':left,'browDownRight':right,
                        'mouthSmileLeft':smile_l,'mouthSmileRight':smile_r})
        self.opening={1:.142,2:.058,10:.156}.get(index,0)
        targets['jawOpen']=self.opening
        # The relaxed upper eyelid still closes fully in a blink.
        rest=[.083,.079,.032,.031,.063,.023,.075,.036,.036,.036,.019][index]
        targets.update({'eyeBlinkLeft':rest,'eyeBlinkRight':rest})
        self.ref=morph(targets)
        j=bones(self.ref)
        self.center=j['head'][0]
        height=self.ref[:13370,1].max()-j['jaw'][1][1]
        self.scale=V([-1.,1.,-1.])*(.228 if self.male else .219)/height
        self.scale[0]*=.985
        self.scale[2]*=.985
        self.scale[1]*=.99
        # Sculpt below the temples in metric space. Apply the deformation to
        # the reference too, so bound eyelids and brows still fit the head.
        x,y,z=self.local(self.ref).T*1000
        y-=self.local(j['eye.R'][0])[1]*1000
        jaw,cheek,neck,lip=SCULPT[index]
        side=np.tanh(x/32.)
        mandible=np.exp(-((y+76)/26)**2-((z+75)/44)**2)
        high=np.exp(-((y+23)/17)**2-((z+103)/27)**2)*ease(23,49,abs(x))
        throat=ease(-65,-124,y)*ease(-199,-132,y)*ease(87,44,abs(x))
        cupid=np.exp(-((y+64)/9)**2-(x/23)**2)*ease(-114,-133,z)
        self.ref[:,0]+=side*(mandible*jaw+high*cheek+throat*neck)*.001/self.scale[0]
        self.ref[:,2]-=(high*cheek*.82+cupid*lip)*.001/self.scale[2]
        # Tip projection, rotation and nostril width define the nose in
        # profile. These edits are confined to the lower nasal cartilage.
        bridge=np.exp(-((y+(34 if not self.male else 40))/12)**2-(x/15)**2)
        tip=bridge*ease(-119,-148,z)
        pitch=[-3.4,-1.9,.4,-.4,-1.2,-.3,-2.9,-.9,-.45,-.8,.65][index]
        reach=[-.65,1.6,-1.6,-.3,-1.7,.8,-.4,-.55,.5,-1.5,-1.1][index]
        narrow=[-.075,.026,-.078,-.062,.02,-.081,-.09,-.015,-.069,.013,-.046][index]
        self.ref[:,0]+=x*tip*narrow*.001/self.scale[0]
        self.ref[:,1]+=pitch*tip*.001/self.scale[1]
        self.ref[:,2]-=reach*tip*.001/self.scale[2]
        # Shape the cheeks at the corners of the mouth, with a deeper
        # dimple on the side of a smile. Carry the expression into the
        # lower eyelid and the glabella, where the brows pull together.
        laugh=np.where(x<0,smile_l,smile_r)
        a=abs(x)
        crease=np.exp(-((a-29.)/5.4)**2-((y+(57 if not self.male else 66))/7.8)**2)
        crease*=ease(-83,-119,z)
        orbicular=np.exp(-((a-29)/15)**2-((y+7.)/4.3)**2)*ease(-85,-115,z)
        frown=np.exp(-(x/6.2)**2-((y-14)/13)**2)*ease(-81,-112,z)
        self.ref[:,2]+=(crease*laugh*2.8+frown*(left+right)*1.85)*.001/self.scale[2]
        self.ref[:,1]+=orbicular*laugh*.0016/self.scale[1]
        self.points=self.local(self.ref)
        self.joints={key:self.local(V(b)) for key,b in j.items()}
        self.blink=(delta('eyeBlinkLeft')+delta('eyeBlinkRight'))*(.99-rest)
        self.smile=(delta('mouthSmileLeft')*(.59-smile_l*.66)
                    +delta('mouthSmileRight')*(.58-smile_r*.66))
        self.breath=delta('jawOpen')*.105
        self.expression()
        self.morphs={'Blink':self.blink,'Breathe':self.breath,'Smile':self.smile}

    def expression(self):
        # Work in the face plane below the eyes. The cranium, scalp fit and
        # joints are fixed independently of the rider's resting expression.
        x,y,z=self.points.T*1000.
        lip=y-y[474]
        y-=self.joints['eye.R'][0,1]*1000.
        a=abs(x)
        side=np.tanh(x/17.)
        if self.index==8:
            # Square off the angle of the mandible, tapering to the chin.
            hinge=np.exp(-((y+82)/19)**2-((z+77)/37)**2)
            chin=np.exp(-((y+106)/16)**2-((z+115)/31)**2)
            self.points[:,0]+=side*(.0034*hinge+.0019*chin)*ease(-29,-50,y)
            self.points[:,2]-=.0013*chin*ease(-44,-62,y)
        if self.index not in (1,2,3,10):return
        # Left and right zygomatic pull, lip separation and cheek volume.
        left,right,open_lips,full={
            1:(.319,.304,4.2,2.25), 2:(.438,.021,2.91,1.9),
            3:(.112,.067,.0,.42),10:(.281,.221,3.25,2.34)
        }[self.index]
        force=np.where(x<0,left,right)
        face=ease(-4,-21,y)*ease(-43,-92,z)
        if self.opening:
            # The broad smiles belong to the portrait and victory poses.
            # Ease back the jaw and lip corners at rest. Keep the fitted
            # cheekbones, dimples and lower eyelid in both expressions.
            l,r=EXPRESSION[self.index][-2:]
            release=(delta('mouthSmileLeft')*(l-.095)+delta('mouthSmileRight')*(r-.075)
                     +delta('jawOpen')*(self.opening+.006))
            resting=self.points-release*self.scale*face[:,None]
        pull=delta('mouthSmileLeft')*left+delta('mouthSmileRight')*right
        self.points+=pull*self.scale*face[:,None]
        # The upper lip lifts against the cheek and the lower lip releases
        # over the teeth. Infer the border from the mandible's skin weights.
        opening=ease(29,16,a)*np.exp(-((lip-1)/13.)**2)*face
        jaw=ease(6.,26.,-delta('jawOpen')[:,1]*self.scale[1]*1000)
        self.points[:,1]+=opening*(open_lips*(.49-jaw)+.58*np.exp(-(x/10.)**2))*.001
        corner=np.exp(-((a-25)/14.)**2-((lip-2.)/14.)**2)*face
        cheek=np.exp(-((a-36)/17.)**2-((y+28)/18.)**2)*face
        dimple=np.exp(-((a-33)/4.7)**2-((lip-3.)/6.)**2)*face
        self.points[:,0]+=side*force*(corner*.006+cheek*.003)
        self.points[:,1]+=force*(corner*.006+cheek*.004)
        self.points[:,2]+=(dimple*force*.00265-cheek*full*.001)
        if self.opening:
            self.smile=(self.points-resting)/self.scale
        else:
            self.smile*=.55

    def local(self,p):
        return (p-self.center)*self.scale+HEAD

    def weights(self,p):
        head=ease(1.472,1.561,p[:,1])
        chest=.77*ease(1.505,1.443,p[:,1])
        return {'Head':head,'Neck':1-head-chest,'Chest':chest}

    def chart(self):
        """Map model vertices to the same texture pixels used by the baker."""
        raw=obj()
        refs=raw.faces[:,:,0]
        keep=(self.points[refs,1].min(1)>1.41)&(abs(self.points[refs,0]).max(1)<.108)
        kept=raw.faces[keep]
        unique,tri=np.unique(kept.reshape(-1,2),axis=0,return_inverse=True)
        tri=tri.reshape(-1,3)
        vi,ti=unique.T
        p=self.points[vi]
        # Taper the bottom rows inside the stand collar of both uniform cuts.
        base=ease(1.496,1.439,p[:,1])
        side=ease(1.51,1.49,p[:,1])
        p[:,0]*=1.-side*.3*ease(.055,.108,abs(p[:,0]))
        p[:,0]*=1.-.08*base
        p[:,2]*=1-.18*base
        uv=raw.uv[ti]
        u,v=uv.T
        skin=(u>.631)&(v>.144)&(v<.826)
        deep=(v<.141)|((u<.161)&(v<.661))
        neck=~(skin|deep)
        pixels=uv*[2048,-2048]+[0,2048]
        pixels[skin]-=FACE_RECT[:2]
        pixels[neck]+=[-NECK_RECT[0],FACE_RECT[3]-FACE_RECT[1]]
        pixels[deep]=[42.,1452.]
        return vi,tri,p,pixels,deep

    def geometry(self,m):
        vi,tri,p,pixels,deep=self.chart()
        atlas=pixels/SIZE
        vertex=np.ones_like(p)*TINT[self.index]
        vertex[deep]*=np.array([.265,.089,.083])

        # Sun and mountain wind leave a gentle flush on the bridge of the
        # nose, ears and exposed cheeks. The effect follows the skull.
        x=np.abs(p[:,0])
        h=p[:,1]-self.joints['eye.R'][0,1]
        cheek=np.exp(-((x-.046)/.029)**2-((h+.033)/.023)**2)
        nose=np.exp(-(x/.015)**2-((h+.027)/.021)**2)
        ear=ease(.067,.083,x)*np.exp(-((h+.019)/.043)**2)
        exposed=np.maximum(ear,np.maximum(cheek,nose)*ease(-.067,-.115,p[:,2]))
        vertex*=1.-exposed[:,None]*np.array([.0,.135,.119])
        # The same normal on shared vertices prevents hard lines between
        # different UV islands under the jaw, ears and eyelids.
        fitted=self.points.copy()
        fitted[vi]=p
        normals=norms(fitted,vi[tri])[vi]
        morphs={name:t[vi]*self.scale for name,t in self.morphs.items()}
        if self.opening:
            # Bake the portrait shape into the existing Smile channel. The
            # artist-fitted UVs and normals stay aligned with its landmarks.
            p=p-morphs['Smile']
        m.append(p,tri,atlas,self.weights,vertex,normals,morphs,layer='Face')
        if self.index in (1,2,10):
            self.teeth(m)
        eyebrow='eyebrow005' if self.index in (4,8) else 'eyebrow001'
        for key,layer in [('high-poly','Eyes'),(eyebrow,'Brow'),('eyelashes03','Lashes')]:
            base=obj(key)
            kept=base.faces
            # Use the gloss of the iris material directly and omit the separate
            # transparent cornea, avoiding an extra draw on every head.
            if layer=='Eyes':
                refuv=base.uv[kept[:,:,1]].mean(1)
                kept=kept[~((refuv[:,0]>.869)&(refuv[:,1]<.135))]
            refs=kept[:,:,0]
            unique,tri=np.unique(kept.reshape(-1,2),axis=0,return_inverse=True)
            tri=tri.reshape(-1,3)
            vi,ti=unique.T
            coords=self.local(binding(key,self.ref))
            p=coords[vi]
            uv=base.uv[ti]*[1,-1]+[0,1]
            n=norms(coords,refs)[vi]
            moves=None
            if key=='eyelashes03':
                moves={'Blink':self.local(binding(key,self.ref+self.blink))[vi]-p}
                anchor=self.joints['eye.R'][0][1]
                short=.56 if self.male else (.83 if self.index==6 else .715)
                p[:,1]=anchor+(p[:,1]-anchor)*short
                p[:,0]*=1.-ease(.037,.056,abs(p[:,0]))*(.086 if self.male else .034)
                p[:,2]+=.00065 if self.male else .0003
            if key==eyebrow:
                eye=self.joints['eye.R'][0,1]
                width=[1.03,1.02,1.24,1.10,1.15,1.12,1.09,1.15,1.23,1.23,1.05][self.index]
                sx=abs(p[:,0])
                if eyebrow=='eyebrow005':
                    # Softer, fuller growth over the inner eye.
                    middle=np.interp(sx,[.013,.022,.033,.043,.055],
                                     [.0061,.0069,.0087,.0112,.0107])
                    p[:,1]+=(p[:,1]-eye-middle)*(.88-.64*ease(.024,.042,sx))
                    p[:,1]+=.0012*ease(.032,.018,sx)-.002*ease(.045,.056,sx)
                p[:,2]-=.00084
                p[:,1]+=.0016+(width-1.)*(p[:,1]-eye-.010)
                if self.index==4:
                    p[:,1]+=.0031*ease(.022,.042,sx)-.0012*ease(.022,.013,sx)
                    p[:,0]*=1.-.14*ease(.038,.012,sx)
                    p[:,2]-=.0014*ease(.042,.022,sx)
                elif self.index==6:
                    p[:,1]+=.002*ease(.019,.041,sx)
                elif self.index in (1,2,7,10):
                    p[:,1]+=.0016*ease(.044,.018,sx)
                if self.index==8:
                    # A hairless notch along the same line that the cut takes
                    # over the underlying skin. Keep the normal and UV seams.
                    p,tri,uv,n=self.brow_gap(p,tri,uv,n)
            if layer=='Eyes':
                centre=np.where(p[:,0,None]>0,self.joints['eye.R'][0],self.joints['eye.L'][0])
                moves={'Glance':(p-centre)@(turn(Y,.110)-np.eye(3)).T,
                       'Look':(p-centre)@(turn(X,.092)-np.eye(3)).T}
                p[:,2]-=.00118
            color='ffffff'
            if layer=='Eyes':
                color=EYE_WHITE[self.index]
            if layer=='Brow':
                color=BROW_COLOR[self.index]
            m.append(p,tri,uv,'Head',color,n,moves,layer=layer)
        return {
            'Face':dict(map=f'face-{self.index}.webp',normal='skin-n.webp',scale=.169,rough=.628),
            'Eyes':dict(map=f'eyes-{self.index}.webp',rough=.155),
            'Brow':dict(map=eyebrow+'.webp',rough=.84,alpha=.47,double=True),
            'Lashes':dict(map='eyelashes03.webp',rough=.88,alpha=.54,double=True),
        }

    def teeth(self,m):
        # Upper incisors, lateral incisors and canines are fixed to the
        # maxilla, independent of the lower jaw's breathing animation.
        mouth=self.points[474,1]
        bridge=self.points[537,2]-.0003
        rows=np.array([0.,.14,.55,.85,.964,1.])[:,None]
        columns=np.array([-1.,-.86,-.48,0.,.48,.86,1.])[None,:]
        for side in (-1,1):
            start=0.
            for width,drop in [(8.55,6.85),(6.65,6.25),(6.5,6.8),(5.7,6.2)]:
                centre=side*(start+width*.5)
                x=centre+columns*(width*.5+.026)*(1.-.063*rows**11)
                y=(1.-rows)*8.-rows*drop+.61*columns**6*rows**8+.0037*x*x
                z=.0198*x*x+.52*columns**4+.68*(rows-.5)**2
                xyz=np.stack([x,y,z],axis=2)*.001+[0.,mouth,bridge]
                # Compensate for the occlusion baked with the lips at rest.
                shade=.988-.108*columns**6-.132*(1.-rows)-.0205*abs(x)
                uv=np.broadcast_to(np.array([726,1452])/SIZE,(*x.shape,2))
                m.grid(xyz,'Head',np.repeat(shade[:,:,None],3,axis=2),uv=uv,layer='Face')
                start+=width

    def brow_gap(self,p,tri,uv,n):
        # Clip both halves at the edges of the scar. Intersections inherit
        # the UVs of the original brow hairs, so neither half is stretched.
        d=wound(p[:,0]*1000,(p[:,1]-self.joints['eye.R'][0,1])*1000)
        points=list(np.hstack([p,uv,n]))
        faces=[]
        for side in (-1,1):
            dist=side*d-.92
            splits={}
            for face in tri:
                poly=[]
                for a,b in zip(face,np.roll(face,-1)):
                    if dist[a]>=0:poly.append(a)
                    if (dist[a]>=0)==(dist[b]>=0):continue
                    key=tuple(sorted([a,b]))
                    if key not in splits:
                        t=dist[a]/(dist[a]-dist[b])
                        splits[key]=len(points)
                        points.append(points[a]*(1-t)+points[b]*t)
                    poly.append(splits[key])
                for j in range(1,len(poly)-1):faces.append([poly[0],poly[j],poly[j+1]])
        used,idx=np.unique(faces,return_inverse=True)
        values=np.asarray(points)[used]
        return values[:,:3],idx.reshape(-1,3),values[:,3:5],unit(values[:,5:])

def build(index,hair=True):
    face=Face(index)
    m=Surface(rig(face.male))
    materials=face.geometry(m)
    if hair:
        from hair import groom
        materials.update(groom(m,face))
    m.save('head-'+str(index),materials,nlight=50,resolution=792)

if __name__=='__main__':
    for i in range(len(HEADS)):
        if len(sys.argv)==1 or str(i) in sys.argv:build(i,True)
