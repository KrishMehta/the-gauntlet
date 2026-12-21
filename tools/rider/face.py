"""Fitted original rider heads. Assets are prepared offline from CC0 references."""
import numpy as np
from reference import CACHE
from mesh import Surface, V, X, Y, ease, norms, turn
from human import obj,morph,bones,delta,binding
from rig import HEAD,rig
import sys

# Blend independent adult craniofacial proportions and individual feature
# sculpts. Expressions are layered after fitting, including eyelid closures.
HEADS=[
    ((.79,.08,.13),{'head-oval':.25,'head-fat-decr':.27,'chin-prominent-incr':.14,'eyebrows-angle-up':.22,'eyebrows-trans-down':.14,'nose-point-up':.12,'mouth-scale-horiz-incr':.08,'mouth-upperlip-volume-incr':.12}),
    ((.11,.85,.04),{'head-square':.32,'head-age-incr':.08,'chin-width-incr':.21,'chin-height-decr':.1,'nose-scale-horiz-decr':.09,'eyebrows-angle-up':.13,'eyebrows-trans-down':.18}),
    ((.09,.09,.82),{'head-diamond':.32,'head-fat-decr':.13,'eyebrows-angle-up':.11,'nose-scale-depth-incr':.08,'nose-point-down':.14,'mouth-upperlip-volume-incr':.14}),
    ((.79,.13,.08),{'head-fat-decr':.38,'head-age-incr':.20,'chin-width-incr':.17,'chin-prominent-incr':.19,'nose-hump-incr':.41,'nose-point-down':.13,'mouth-scale-horiz-incr':.16,'eyebrows-trans-down':.21}),
    ((.18,.71,.11),{'head-oval':.30,'head-fat-decr':.11,'chin-height-decr':.11,'nose-point-up':.16,'mouth-angles-up':.16,'eyebrows-angle-up':.24}),
    ((.15,.14,.71),{'head-square':.24,'head-age-incr':.10,'head-fat-decr':.28,'chin-prominent-incr':.21,'nose-hump-incr':.16,'nose-scale-depth-incr':.18,'eyebrows-angle-up':.19})
]
TINT=[
    (.91,.78,.72),(1.,.93,.85),(.88,.78,.72),(.90,.79,.72),(.98,.93,.90),(.71,.61,.55)
]

class Face:
    def __init__(self,index):
        self.index=index
        self.male=bool(index%2)
        sex='male' if self.male else 'female'
        blend,features=HEADS[index]
        targets={f'{n}-{sex}-young':w for n,w in zip(['caucasian','african','asian'],blend)}
        targets[f'universal-{sex}-young-maxmuscle-averageweight']=.49
        targets.update(features)
        targets.update({'eyeSquintLeft':.144,'eyeSquintRight':.148,'browDownLeft':.11,'browDownRight':.09})
        self.ref=morph(targets)
        j=bones(self.ref)
        self.center=j['head'][0]
        height=self.ref[:13370,1].max()-j['jaw'][1][1]
        self.scale=V([-1.,1.,-1.])*(.228 if self.male else .219)/height
        self.scale[0]*=.985
        self.scale[2]*=.985
        self.scale[1]*=.99
        self.points=self.local(self.ref)
        self.joints={key:self.local(V(b)) for key,b in j.items()}
        self.blink=(delta('eyeBlinkLeft')+delta('eyeBlinkRight'))*.99
        self.smile=(delta('mouthSmileLeft')+delta('mouthSmileRight'))*.53
        self.breath=delta('jawOpen')*.105
        self.morphs={'Blink':self.blink,'Breathe':self.breath,'Smile':self.smile}

    def local(self,p):
        return (p-self.center)*self.scale+HEAD

    def weights(self,p):
        t=ease(1.472,1.561,p[:,1])
        return {'Head':t,'Neck':1-t}

    def geometry(self,m):
        raw=obj()
        refs=raw.faces[:,:,0]
        # Only skin above the mandible and neck, the interior of the mouth
        # and eye socket returns are retained. No body lies below the jacket.
        kept=raw.faces[self.points[refs,1].min(1)>1.466]
        unique,tri=np.unique(kept.reshape(-1,2),axis=0,return_inverse=True)
        tri=tri.reshape(-1,3)
        vi,ti=unique.T
        p=self.points[vi]
        uv=raw.uv[ti]
        u,v=uv.T
        face=(u>.631)&(v>.144)&(v<.826)
        deep=(v<.141)|((u<.161)&(v<.661))
        neck=~(face|deep)
        atlas=np.stack([(u*2048-1280)/768,((1-v)*2048-352)/1416],axis=1)
        atlas[~face]=[.637,.465]
        vertex=np.ones_like(p)*TINT[self.index]
        vertex[deep]*=np.array([.265,.089,.083])
        # Sample the smaller neck island into its dense mesh vertices.
        # Match both UV charts on their shared edge below the ear.
        from PIL import Image
        from materials import SKINS
        source=np.asarray(Image.open(CACHE/(SKINS[self.index]+'.png'))).astype(float)/255.
        source=np.where(source<=.04045,source/12.92,((source+.055)/1.055)**2.4)
        neck_uv=np.stack([v[neck],u[neck]],axis=1)*[-2048,2048]+[2048,0]
        samples=source[tuple(np.floor(neck_uv).astype(int).T)]
        basecolor=source[int(352+.465*1416),int(1280+.637*768)]
        vertex[neck]*=np.clip(samples/np.maximum(.01,basecolor),.18,1.25)
        matched={i:t for i,t in zip(vi[face],atlas[face])}
        for k in np.flatnonzero(neck):
            if vi[k] in matched:
                a,b=matched[vi[k]]
                shade=source[int(352+1416*b),int(1280+768*a)]
                vertex[k]=np.asarray(TINT[self.index])*np.clip(shade/np.maximum(.01,basecolor),.12,1.2)

        # Sun and mountain wind leave a gentle flush on the bridge of the
        # nose, ears and exposed cheeks. The effect follows the skull.
        x=np.abs(p[:,0])
        h=p[:,1]-self.joints['eye.R'][0,1]
        cheek=np.exp(-((x-.046)/.029)**2-((h+.033)/.023)**2)
        nose=np.exp(-(x/.015)**2-((h+.027)/.021)**2)
        ear=ease(.067,.083,x)*np.exp(-((h+.019)/.043)**2)
        exposed=np.maximum(ear,np.maximum(cheek,nose)*ease(-.067,-.115,p[:,2]))
        vertex*=1.-exposed[:,None]*np.array([.0,.135,.119])
        if self.index==3:
            # Three-day stubble follows the mandible and cheeks, with a
            # separate narrow growth above the upper lip.
            x=np.abs(p[:,0])
            lower=ease(1.593,1.569,p[:,1]) * ease(1.525,1.546,p[:,1])
            cheek=ease(.019,.055,x) * ease(1.622,1.599,p[:,1])
            moustache=ease(.031,.016,x) * ease(1.572,1.565,p[:,1]) * ease(1.554,1.563,p[:,1])
            clear=ease(.019,.032,x)+ease(1.563,1.545,p[:,1])
            degree=np.maximum(np.maximum(lower,cheek)*np.clip(clear,0,1),moustache)
            vertex*=1-.46*degree[:,None]*ease(-.046,-.080,p[:,2])[:,None]
        # The same normal on shared vertices prevents hard lines between
        # different UV islands under the jaw, ears and eyelids.
        normals=norms(self.points,kept[:,:,0])[vi]
        morphs={name:t[vi]*self.scale for name,t in self.morphs.items()}
        m.append(p,tri,atlas,self.weights,vertex,normals,morphs,layer='Face')
        eyebrow='eyebrow005' if self.male else 'eyebrow001'
        for key,layer in [('high-poly','Eyes'),(eyebrow,'Brow'),('eyelashes03','Lashes')]:
            base=obj(key)
            kept=base.faces
            # The reference model also has an outer, transparent cornea.
            # Bake its gloss into the visible iris, avoiding another draw.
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
                p[:,1]=anchor+(p[:,1]-anchor)*.82
                p[:,2]+=.0003
            if key==eyebrow:
                p[:,2]-=.0005
                p[:,1]+=.0016
            if layer=='Eyes':
                centre=np.where(p[:,0,None]>0,self.joints['eye.R'][0],self.joints['eye.L'][0])
                moves={'Glance':(p-centre)@(turn(Y,.110)-np.eye(3)).T,
                       'Look':(p-centre)@(turn(X,.092)-np.eye(3)).T}
                p[:,2]-=.00118
            color='ffffff'
            if layer=='Eyes':
                color=['c6cdd1','a59c94','c2b9b0','cac4be','b2a599','c8b8a9'][self.index]
            m.append(p,tri,uv,'Head',color,n,moves,layer=layer)
        return {
            'Face':dict(map=f'face-{self.index}.webp',normal='skin-n.webp',scale=.169,rough=.628),
            'Eyes':dict(map=f'eyes-{self.index}.webp',rough=.212),
            'Brow':dict(map=eyebrow+'.webp',rough=.84,alpha=.47,double=True),
            'Lashes':dict(map='eyelashes03.webp',rough=.88,alpha=.54,double=True),
        }

def build(index,hair=True):
    face=Face(index)
    m=Surface(rig(face.male))
    materials=face.geometry(m)
    if hair:
        from hair import groom
        materials.update(groom(m,face))
    m.save('head-'+str(index),materials,nlight=50,resolution=792)

if __name__=='__main__':
    for i in range(6):
        if len(sys.argv)==1 or str(i) in sys.argv:build(i,True)
