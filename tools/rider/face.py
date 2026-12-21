"""Fit the supplied rider portrayals to CC0 reference geometry offline."""
import numpy as np
from mesh import Surface, V, ease, norms
from human import obj,morph,bones,delta
from rig import HEAD,rig
from features import Portrait, RIM, LINING, RECESS
from vellus import groom_face, lash_tint
from tessellate import refine
import throat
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
BROW_COLOR=['5c4739','2c1d1b','281f1c','433224','a48e7a','4b3628',
            '2d201e','211819','211c1d','342420','51362a']
EYE_WHITE=['b8b4b4','a79b95','afa6a1','b7b1ab','b7b1ae','b7ada7',
           'bdb4b4','b3a79f','afa29a','bab3ae','b9b6b1']

def wound(x,y):
    """Signed distance in millimetres to the scar crossing the left brow."""
    return -x-53.1+.224*y+.25*np.sin(y*.31)+.16*np.sin(y*.73)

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
        # Sculpt below the temples in metric space. Keep the preliminary
        # mesh separate from the calibrated face to preserve scalp anchors.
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
        self.figure=Portrait(self)
        self.figure.apply()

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
        # The concealed neck follows the sewn collar, then releases
        # gradually to the upper cervical joint and the jaw.
        y,z=p[:,1],p[:,2]
        chin=ease(-.073,-.104,z)
        free=np.maximum(ease(1.504,1.553,y),chin)
        head=free*ease(1.47,1.56,y)
        chest=.72*(1.-free)
        if self.index==8:
            chest+=.28*(1.-ease(1.381,1.445,y))
        return {'Head':head,'Neck':1-head-chest,'Chest':chest}

    def chart(self):
        """Map model vertices to the same texture pixels used by the baker."""
        raw=obj()
        refs=raw.faces[:,:,0]
        keep=(self.points[refs,1].min(1)>1.41)&(abs(self.points[refs,0]).max(1)<.108)
        if self.index==8:
            keep |= throat.neckline(self.points,refs)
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
        # Fit the lower neck inside the sloped stand, including the seam
        # allowance. Protect the underside of the chin and the hairline.
        x,y,z=p.T
        base=np.maximum(1.522-y,0.)
        width=(.080 if self.male else .073)+.282*base
        depth=.061+.307*base
        r=np.hypot(x/width,(z+.013)/depth)
        constrained=.85+.083*np.tanh((r-.85)/.083)
        keep=1.-(1.-ease(1.516,1.55,y))*(1.-ease(-.073,-.103,z))
        k=1.-(1.-keep)*np.where(r>.85,1.-constrained/np.maximum(r,.001),0.)
        p[:,0]*=k
        p[:,2]=(z+.013)*k-.013
        uv=raw.uv[ti]
        u,v=uv.T
        skin=(u>.631)&(v>.144)&(v<.826)
        deep=(v<.141)|((u<.161)&(v<.661))
        neck=~(skin|deep)
        pixels=uv*[2048,-2048]+[0,2048]
        pixels[skin]-=FACE_RECT[:2]
        pixels[neck]+=[-NECK_RECT[0],FACE_RECT[3]-FACE_RECT[1]]
        if self.index==8:
            throat.shape(p,self.points[vi],pixels,neck)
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
        lash_tint(self,vi,vertex)
        vertex[np.isin(vi,RIM)]*=[.93,.89,.85]
        vertex[np.isin(vi,LINING)]*=[.44,.34,.30]
        vertex[np.isin(vi,RECESS)]*=[.13,.061,.049]
        # The same normal on shared vertices prevents hard lines between
        # different UV islands under the jaw, ears and eyelids.
        fitted=self.points.copy()
        fitted[vi]=p
        normals=norms(fitted,vi[tri])[vi]
        morphs={name:t[vi]*self.scale for name,t in self.morphs.items()}
        p,tri,atlas,normals,vertex,morphs=refine(
            self.figure.origin,p,tri,atlas,normals,vertex,morphs,deep,vi,self.index)
        if self.opening:
            # Bake the portrait shape into the existing Smile channel. The
            # artist-fitted UVs and normals stay aligned with its landmarks.
            p=p-morphs['Smile']
        m.append(p,tri,atlas,self.weights,vertex,normals,morphs,layer='Face')
        if self.index in (1,2,10):
            self.teeth(m)
        eyebrow='eyebrow005' if self.index in (4,8) else 'eyebrow001'
        for side in (0,1):
            self.figure.eye(m,side,EYE_WHITE[self.index])
        groom_face(m,self,eyebrow,BROW_COLOR[self.index],wound)
        return {
            'Face':dict(map=f'face-{self.index}.webp',normal='skin-n.webp',scale=.169,rough=.628,
                        smiling_normals=bool(self.opening)),
            'Eyes':dict(map=f'eyes-{self.index}.webp',rough=.155),
            'Brow':dict(map=eyebrow+'.webp',rough=.84,alpha=.47,double=True),
            'Lashes':dict(map='eyelashes03.webp',rough=.88,alpha=.54,double=True),
        }

    def teeth(self,m):
        """Upper arcade, fixed to the maxilla during jaw movement."""
        i=self.index
        mouth=self.points[474,1]
        bridge=self.points[537,2]-.00015
        drop={1:9.69,2:5.21,10:6.61}[i]
        offset={1:-.62,2:-.93,10:-.42}[i]
        curve={1:.35,2:-.19,10:.0}[i]
        rows=np.array([0.,.30,.55,.77,.895,.96,.99,1.])[:,None]
        columns=np.array([-1.,-.94,-.78,-.47,0.,.47,.78,.94,1.])[None,:]
        for side in (-1,1):
            start=0.
            teeth=[(8.49,.0,.75),(6.68,.65,1.38),(5.72,.32,1.83),(4.46,.87,1.25)]
            for j,(width,reduction,radius) in enumerate(teeth):
                centre=side*(start+width*.5)
                # Slight individual rotations, curved enamel and a softer
                # incisal margin than the more upright sides of each tooth.
                tilt=.14*np.sin(i+side*3.7+j*2.3)
                incisor=.32*rows**12+.27*(1.-rows)**5
                xx=centre+columns*(width*.5+.091-incisor)
                x=xx+offset
                crown=radius*columns**6*rows**6
                y=(1.-rows)*4.-rows*(drop-reduction)
                y=y+crown+.003*xx**2+tilt*columns+curve*xx*.05
                y+=.12*np.sin(1.42*j+.92*side)*rows
                z=.0218*xx**2+.0000078*xx**4
                z+=.39*columns**4+.76*(rows-.62)**2+.24*rows**14+tilt*columns
                xyz=np.stack([x,y,z],axis=2)*.001+[0.,mouth,bridge]
                # The lip shades the roots and the cheeks shade the back
                # teeth. Light passes more easily through the thin edge.
                shade=.98-.24*columns**6-.11*rows**13-.14*columns**2
                shade*=.27+.73*ease(.33,.76,rows)
                shade*=1.-.82*ease(6.9,24.1,abs(xx))
                shade*=[.87,.84,.73,.68][j]
                hue=np.array([1.,.79,.579])*(1.+(.036 if side==1 else -.025)*tilt)
                c=np.clip(shade[:,:,None]*hue,.018,1.)
                uv=np.broadcast_to(np.array([726,1452])/SIZE,(*x.shape,2))
                m.grid(xyz,'Head',c,uv=uv,layer='Face')
                start+=width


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
