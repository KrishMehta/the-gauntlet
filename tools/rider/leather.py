"""Finish the existing uniform atlas with oiled leather, rain and woven cloth."""
import numpy as np
from scipy.ndimage import distance_transform_edt, gaussian_filter
from mesh import ease


def finish(key,x,y,albedo,relief,rough,metal,noise):
    if key not in ('hide','mail','wool','matte','belt','welt','thread'):
        return albedo,relief,rough,metal
    rng=np.random.default_rng(902521+len(key))
    def field(radius=0):
        return noise(rng,x.shape,radius)
    if key=='matte':
        # Muted suede is also the neutral patch under exposed forearm tints.
        grey=.811+.021*field()+.017*field(1.2)+.013*field(4)+.012*field(19)
        albedo=np.repeat(grey[...,None],3,axis=2)
        return albedo,relief*.67,rough+.045,metal
    if key=='wool':
        # The fine, raised ribs of double knit bunch under the armholes.
        phase=field(18)
        vertical=x*1.46+phase*1.6
        stitches=np.sin(vertical)*np.sin(y*1.12+phase)
        ribs=np.cos(vertical*.5)
        fibre=gaussian_filter(field(),(3,.25))
        grey=.775+.072*ribs+.047*fibre+.063*stitches+.033*field(4)+.035*field(17)
        albedo=np.repeat(grey[...,None],3,axis=2)
        relief=relief*.51+.085*ribs+.098*stitches+.085*fibre
        return albedo,relief,rough+.044,metal
    leather=key in ('hide','mail')
    # Rough, multi-scale pebble grain. The shallow valleys between the
    # rounded cells remain darker even at a grazing angle.
    soft=field(22)
    mottled=field(6)
    grain=field(.66)
    pores=distance_transform_edt(rng.random(x.shape)>.049)
    cut=ease(.09,.50,pores-gaussian_filter(pores,1.3))
    scuff=ease(.66,2.9,soft*.54+field(2.2)*.55+grain*.57)
    if leather:
        grey=.785+soft*.051+mottled*.036+grain*.051-.092*cut+.081*scuff
        relief=.12*soft+.21*mottled+.15*grain-.27*cut+.06*field()
        rough=.497+.034*mottled+.044*grain+.096*cut+.1*scuff
        metal=0*x
        if key=='mail':
            # This inset is reserved for the exposed shoulder and neck panels.
            # Uneven, sparse droplets flatten against the surface at the rim.
            humidity=.4*mottled+.6*soft
            seeds=rng.random(x.shape)<.0021*ease(-1.1,.67,humidity)
            dist,nearest=distance_transform_edt(~seeds,return_indices=True)
            sizes=.83+3.6*rng.random(x.shape)**3
            r=sizes[tuple(nearest)]
            t=dist/r
            droplet=ease(1.03,.84,t)
            relief+=.73*droplet*np.sqrt(np.maximum(1-t*t,0))*r
            rough=rough-.034-droplet*.29
            grey-=.107*droplet
            # Restrained wear at the stitched rims of each leather piece.
            edge=np.minimum.reduce([x,y,x.shape[1]-x,y.shape[0]-y])
            grey+=ease(15,2,edge)*(.047+.16*scuff)
        albedo=np.repeat(grey[...,None],3,axis=2)
    else:
        albedo+=(.029*grain-.057*cut+.031*scuff)[...,None]
        relief+=.081*grain-.16*cut
        rough-=.027
    return albedo,relief,rough,metal
