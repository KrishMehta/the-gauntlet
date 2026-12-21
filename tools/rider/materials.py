"""Generate the rider PBR atlas, strand textures and local web texture assets."""
import subprocess
import sys
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, distance_transform_edt
from mesh import CACHE,OUT,REGIONS,ease,TAU

def pack(image,name,quality=88):
    path=CACHE/f'{name}.png'
    image.save(path,compress_level=1)
    subprocess.run(['cwebp','-quiet','-m','5','-q',str(quality),'-sharp_yuv',path,'-o',OUT/f'{name}.webp'],check=True)

def noise(rng,size,radius=0):
    n=rng.normal(0,1,size).astype('f')
    if radius:
        n=gaussian_filter(n,radius,mode='wrap')
        n/=np.std(n)+.00001
    return n

def field(x):
    return np.uint8(np.clip(x*255,0,255))

def stitch(x,y,h,offset,period,width):
    yy=np.minimum(abs(y-offset),abs(h-y-offset))
    d=np.abs((x+period/2)%period-period/2)
    ends=np.maximum(d-period*.31,0)
    seam=np.clip(width+.5-np.hypot(yy,ends),0.,1.)
    puncture=np.exp(-((d-period*.31)**2+yy**2)/(width*1.7)**2)
    return seam,puncture

def crest():
    # Backplate inlay. Two folded, hooked wings shelter a descending lance.
    # Drawing coordinates are in loom threads so that edge stitches follow
    # the curve at a constant spacing.
    im=Image.new('L',(1024,768))
    draw=ImageDraw.Draw(im)
    def points(s,poly):
        return [(512+s*x,y) for x,y in poly]
    for side in (-1,1):
        def line(poly,value=255,w=6):
            draw.line(points(side,poly),fill=value,width=w,joint='curve')
        def shape(poly,value=255):
            draw.polygon(points(side,poly),fill=value)
        line([(12,266),(100,161),(323,83),(449,50),(407,110)],166,4)
        shape([(15,295),(129,171),(330,102),(426,72),(303,198),(321,153),(154,210),(44,312)])
        shape([(36,330),(157,231),(286,177),(230,245),(165,260),(69,361)])
        shape([(63,378),(161,294),(210,266),(171,323),(122,349),(82,399)])
        shape([(81,422),(141,368),(137,408),(74,473)])
        shape([(71,501),(111,456),(94,508),(56,560)])
        line([(0,696),(145,457),(218,347),(371,185)],222,6)
        line([(0,719),(153,466),(236,343)],138,3)
        for k in range(10):
            a=18+10*k
            line([(a,674-1.63*a),(a+6,664-1.63*a)],210,3)
        line([(9,222),(9,137),(34,110),(9,89)],212,5)
        line([(42,198),(42,148),(70,121)],155,3)
        line([(0,263),(58,332),(0,408)],224,6)
        shape([(0,295),(31,336),(0,377)])
        line([(0,437),(34,395),(40,452),(0,532)],204,6)
        shape([(0,463),(23,432),(0,507)])
        shape([(0,540),(30,505),(0,635)])
    draw.polygon([(512,41),(528,81),(512,107),(496,81)],fill=245)
    return np.asarray(im,dtype='f')/255.

def atlas():
    rng=np.random.default_rng(94027)
    diffuse=np.zeros((2048,2048,3),dtype=np.uint8)
    normals=diffuse.copy()
    orm=diffuse.copy()
    for key,(left,top,w,h) in REGIONS.items():
        y,x=np.mgrid[:h,:w].astype('f')
        size=(h,w)
        grain=noise(rng,size)
        pebble=noise(rng,size,.9)
        cloudy=noise(rng,size,7)
        worn=noise(rng,size,21)
        lines=np.sin(y*.23+cloudy*.32+worn)
        n=grain*.10+pebble*.17+cloudy*.32+worn*.50
        v=.80+grain*.025+pebble*.03+cloudy*.026+worn*.035
        rough=.54-n*.05+grain*.03
        metal=x*0
        relief=grain*.023+pebble*.10+cloudy*.16+worn*.30
        albedo=np.repeat(v[...,None],3,axis=2)
        def lighten(k):albedo[:]+=k[...,None]
        if key in ('hide','matte','belt','welt','thread','quilt','sigil','scales'):
            # Cells compressed along grain, cut into an elastic height field.
            mask=rng.random(size)<.039
            a=distance_transform_edt(~mask)
            b=gaussian_filter(a,1.4)
            c=np.minimum(1.,(a-b)*2.)
            relief+=np.minimum(.20,c*.11)
            lighten(c*.03)
            rough+=c*.027
            if key=='matte':rough+=.15
        if key in ('steel','iron','gilt'):
            scratches=gaussian_filter(grain,(.3,8.))
            gray=gaussian_filter(grain,(1.6,14.))
            relief=relief*.38+scratches*.16+gray*.25
            lighten(scratches*.10+gray*.17)
            rough=.35+n*.07+grain*.04
            metal[:]=.85 if key!='iron' else .69
        if key in ('wool','mail','weave'):
            weave=np.sin((x+y)*1.05)*np.sin((x-y)*1.05)
            relief+=weave*.09+lines*.12
            lighten(weave*.075)
            rough+=.18
            if key=='mail':
                qx=x%17.
                qy=(y+np.floor(x/17)%2*7)%14.
                links=ease(.40,0,abs(np.hypot((qx-8)/6.,(qy-7)/5.)-1))
                relief+=links*.74
                rough-=.19*links
                metal+=.63*links
                lighten(-.32+.47*links)
        if key in ('belt','welt','thread','gilt','weave'):
            rim=np.minimum(y,h-y)
            t=8. if key=='thread' else 12.
            fac=ease(7.,2.,abs(rim-t))
            bevel=ease(4.,8.,rim)
            relief+=bevel*.84-fac*.54
            lighten((bevel-1)*.27-fac*.12)
            if key!='gilt':
                thread,hole=stitch(x,y,h,t+1,18.,1.65)
                relief+=thread*.69-hole*.31
                lighten(thread*.18-hole*.16)
                rough+=thread*.2
            else:
                engrave=ease(2.,.3,abs(abs((x%87.)-43.5)+abs(y-64.)*.97-31.))
                circle=ease(3.,1.,abs(np.hypot((x%87.)-43.5,y-64.)-8))
                relief-=engrave*.50+circle*.61
                lighten(-.38*engrave-.33*circle)
        if key=='quilt':
            seam=np.minimum(abs((x+y)%55-27),abs((x-y)%55-27))
            roll=ease(1,25,seam)
            hole=ease(4,0,seam)
            relief+=2.8*roll-hole*1.1
            lighten((roll-1)*.16-hole*.20)
        if key=='scales':
            center=x%72.-36
            rings=(y+center*center*.022)%54.
            scale=ease(2.,48.,rings)
            edge=ease(5,1,abs(rings-5))
            relief+=scale*2.6-edge*.92
            lighten(-.16+scale*.26-edge*.22)
            metal+=.28+scale*.24
        if key=='sigil':
            image=crest()
            thread=np.sin((x*.52+y)*1.47)
            raised=gaussian_filter(image,1.08)
            edge=gaussian_filter(image,4.5)-raised
            relief+=raised*2.3+image*thread*.24-edge*.69
            mark=np.array([.87,.66,.36],dtype='f')+n[...,None]*.075+thread[...,None]*.055
            base=albedo*np.array([.224,.225,.244])
            albedo=base+(mark-base)*image[...,None]
            rough+=image*(-.13+thread*.04)
            metal+=image*.52
            lighten(-edge*.13)
        dy,dx=np.gradient(relief)
        normal=np.stack([-dx,dy,np.ones_like(x)],axis=-1)
        normal/=np.linalg.norm(normal,axis=-1,keepdims=True)
        sl=np.s_[top:top+h,left:left+w]
        diffuse[sl]=field(albedo)
        normals[sl]=field(normal*.5+.5)
        orm[sl]=field(np.stack([np.ones_like(x),rough,metal],axis=-1))
    pack(Image.fromarray(diffuse),'hide',82)
    pack(Image.fromarray(normals),'hide-n',76)
    pack(Image.fromarray(orm),'hide-r',76)

def hair():
    rng=np.random.default_rng(2340001)
    size=512,1024
    y,x=np.mgrid[:512,:1024].astype('f')
    y/=511
    diffuse=np.zeros((*size,4),dtype='f')
    normal=np.zeros((*size,3),dtype='f')
    # The groom uses four UV islands. Broad locks have a continuous
    # backing, edge ribbons separate into groups of fibres and flyaways
    # use sparse individual strands that go soft in the lower mip levels.
    for section,(left,w) in enumerate(((0,384),(384,192),(576,192))):
        sl=np.s_[:,left:left+w]
        u=x[sl]-left
        v=y[sl]
        warp=noise(rng,u.shape,(37,11))*.71+(1+section)*np.sin(v*TAU+u*.037)
        q=u+warp
        r=rng.uniform(.38,.98,w)
        value=np.interp(q,np.arange(w),r)+noise(rng,u.shape,(3.,1.))*.018
        lines=np.cos(q*2.84+v*3.1)*.083+np.cos(q*.52)*.057
        flow=np.sin(v*TAU*.48)
        light=(.88+.13*flow)*value+lines
        opacity=np.ones_like(light)
        if section:
            strands=rng.uniform(0.,1.,w)
            tip=np.interp(q,np.arange(w),rng.uniform(.59,1.,w))
            edge=ease(95,55,abs(u-96.)+warp)
            opacity=ease(1.,.76,v/tip)*edge
            density=np.interp(q,np.arange(w),strands)
            if section==1:opacity*=ease(.063,.47,density)
            else:
                opacity*=ease(.38,.79,density)
                light*=1.082
        diffuse[sl]=np.stack([light,light,light,opacity],axis=2)
        slope=np.gradient(value+lines,axis=1)*1.32
        normal[sl]=np.stack([.5-slope*.5,np.full_like(u,.5),.5+.5*np.sqrt(np.maximum(0.,1.-slope**2))],axis=2)
    # Coils on a short crop need a tighter curl than the edge ribbons.
    shape=512,256
    v,u=np.mgrid[:512,:256].astype('f')
    a=noise(rng,shape,(7,3))
    q=u+1.6*a
    d=v+2.*noise(rng,shape,(7,3))
    coils=.52*np.sin(q*2.21+d*1.55)+.44*np.cos(q*1.93-d*1.32)
    lump=.44*noise(rng,shape,(2.7,1.45))+.32*a+.58*coils
    light=.67+.21*lump
    diffuse[:,768:]=np.stack([light,light,light,np.ones(shape)],axis=-1)
    dy,dx=np.gradient(lump)
    n=np.stack([-.42*dx,-.42*dy,np.ones(shape)],axis=2)
    normal[:,768:]=.5+.5*n/np.linalg.norm(n,axis=2)[...,None]
    pack(Image.fromarray(field(diffuse)),'groom',80)
    pack(Image.fromarray(field(normal)),'groom-n',77)

def skin():
    from complexion import SKINS,complexion,brow
    for i in range(len(SKINS)):
        pack(complexion(i),f'face-{i}',90)
    for name in ['eyebrow001','eyebrow005']:
        # The CC0 source PNG shares the runtime map's stem. Keep the baked
        # intermediate separate so repeat builds always read the same file.
        path=CACHE/('tint-'+name+'.png')
        brow(name).save(path,compress_level=1)
        subprocess.run(['cwebp','-quiet','-m','5','-q','91','-sharp_yuv',path,'-o',OUT/(name+'.webp')],check=True)
    name='eyelashes03'
    subprocess.run(['cwebp','-quiet','-resize','256','256','-q','91',CACHE/(name+'.png'),'-o',OUT/(name+'.webp')],check=True)

def irises():
    # Paired iris charts. A dark limbal ring and radial crypts sit behind
    # the clear specular response on the curved eye mesh.
    rng=np.random.default_rng(72108)
    y,x=np.mgrid[:384,:384].astype('f')/384
    centers=np.array([(.291,.709),(.709,.291)])
    left=x<y
    xx=x-np.where(left,centers[0,0],centers[1,0])
    yy=y-np.where(left,centers[0,1],centers[1,1])
    r=np.hypot(xx,yy)/.127
    theta=np.arctan2(yy,xx)
    wave=noise(rng,r.shape,1.35)
    arc=theta+.036*wave
    fibres=.162*np.sin(137*arc+2*r)+.167*np.sin(46*theta-2*r+wave)+.085*np.sin(17*arc+7*r)
    ring=.86+.17*np.sin(r*14+wave*.84)+fibres+.11*wave
    shade=.78-.14*np.minimum(1.,yy/.128)**2
    sclera=np.array([.824,.793,.746])*(.93+.09*shade+.026*wave)[...,None]
    # Each pair has a distinctive outer iris and an inner ring of pigment.
    colours=[
        ('6d7747','99682d'), ('4b3023','67442a'), ('542e1e','7f4b2c'),
        ('72643e','987437'), ('7797ac','617776'), ('543b27','815435'),
        ('708057','8e7944'), ('744124','985728'), ('41281f','6f4325'),
        ('6d744c','936531'), ('5c80a4','597787')
    ]
    for i,(outer,centre) in enumerate(colours):
        color=np.array(list(bytes.fromhex(outer)))/255.
        inner_color=np.array(list(bytes.fromhex(centre)))/255.
        inner=ease(.649,.402,r+.031*wave+.025*np.sin(31.*theta))[...,None]
        base=((1.-inner)*color+inner*inner_color)*ring[...,None]
        edge=ease(.994,.852,r)[...,None]
        iris=.048*(1.-edge)+base*edge
        pupil=ease(.37,.414,r+.005*wave)[...,None]
        iris=np.array([.038,.030,.033])*(1.-pupil)+iris*pupil
        blend=ease(.948,1.028,r)[...,None]
        image=(1.-blend)*iris+blend*sclera
        pack(Image.fromarray(field(image)),f'eyes-{i}',93)

def pores():
    # A subtle normal field shared by the rider charts. No lighting is
    # painted onto the skin. The shape follows the scene's actual sun.
    rng=np.random.default_rng(94459)
    size=(768,384)
    h=.54*noise(rng,size,.41)+.16*noise(rng,size,1.23)+.17*noise(rng,size,3.25)
    dy,dx=np.gradient(h)
    n=np.stack([-.36*dx,-.36*dy,np.ones(size)],axis=2)
    n=.5+.5*n/np.linalg.norm(n,axis=2)[...,None]
    pack(Image.fromarray(field(n)),'skin-n',75)

if __name__=='__main__':
    OUT.mkdir(parents=True,exist_ok=True)
    for fn in [atlas,skin,hair,irises,pores]:
        if len(sys.argv)==1 or fn.__name__ in sys.argv:fn()
