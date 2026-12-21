"""Build the surrounding alpine massif as a swept 3D terrain ring.

Relief adapted from swissALTI3D, ©swisstopo. This is an invented landscape.
The six massifs are rescaled, curved, blended, snowed and illuminated offline.
The texture stores linear baked skylight and direct radiance (square encoding).
"""
import argparse
from pathlib import Path
import os
import time

import numpy as np
from scipy import ndimage as ndi
from PIL import Image
from numba import njit, prange, set_num_threads
import alps


PUBLIC = Path(__file__).resolve().parents[2] / 'public' / 'world'
HERE = Path(__file__).resolve().parent / '.work'
SUN = (.76,.233,-.54)
FIRST = np.deg2rad(-20.)
INNER = 970
OUTER = 3100
SECTORS = (
    # source, valley floor datum, vertical scale, peak emphasis
    ('Weisshorn',2890,.49,1.03),
    ('Eiger',2050,.41,1.02),
    ('Doldenhorn',2020,.45,1.11),
    ('Schreckhorn',2500,.55,1.02),
    ('Jungfrau',2320,.41,1.07),
    ('Wetterhorn',1950,.56,1.03),
)


def smooth(a,b,x):
    t=np.clip((x-a)/(b-a),0.,1.)
    return (3.-2.*t)*t*t


def field(rng,shape,cell,order=3):
    seed=rng.normal(0.,1.,size=tuple(max(2,int(n/cell)) for n in shape)).astype('f')
    return ndi.zoom(seed,[x/y for x,y in zip(shape,seed.shape)],order=order)


def blur(image,sigma):
    # Accelerate the wide filters by operating on coarser mip levels.
    shrink=max(1,int(sigma/4.))
    mini=image[::shrink,::shrink]
    low=ndi.gaussian_filter(mini,sigma/shrink)
    if shrink==1:
        return low
    return ndi.zoom(low,[n/m for n,m in zip(image.shape,mini.shape)],order=1)


def relief(size):
    sectors=[]
    width,height=size
    for i,(name,datum,scale,power) in enumerate(SECTORS):
        raw=alps.read(name)
        if i==0:
            raw=raw[::-1]
        h=ndi.zoom(raw,[height/raw.shape[0],width/raw.shape[1]],order=1,mode='nearest')
        h=(h-datum)*scale
        broad=blur(h,height*.026)
        h+=(h-broad)*.32
        u,v=np.meshgrid(np.linspace(0.,1.,width,dtype='f'),np.linspace(0.,1.,height,dtype='f'))
        # Buttress the central peak, dropping the shoulders into adjoining
        # saddles. The head of each ravine meets the nearer wooded foothills.
        crest=abs(u-.557)
        h-=145.*(crest/.49)**1.35*(1.15 if i==0 else .85)
        h=power*h
        # The transition into the lower passes must vary smoothly along
        # azimuth as well as depth. Projecting a single narrow cut of a
        # glacier down the whole face would make long vertical streaks.
        apron=blur(h,137./(OUTER-INNER)*height)[:1,:]
        h-=np.maximum(0.,apron+275.)*np.maximum(0.,1.-v/.65)**1.67
        weight=smooth(.0,.11,v)
        h=weight*h-(1.-weight)*310.
        sectors.append(h)
    whole=np.concatenate(sectors,axis=1)
    # Join the valleys by draping neighbouring sectors onto a common seam.
    span=width//10
    for i in range(len(sectors)):
        left=i*width-1-np.arange(span)
        right=i*width+np.arange(span)
        l=whole[:,left].copy()
        r=whole[:,right].copy()
        w=.5*smooth(1.,0.,np.linspace(0.,1.,span,dtype='f'))[None,:]
        whole[:,left]=l*(1.-w)+r*w
        whole[:,right]=r*(1.-w)+l*w
    return whole


@njit(parallel=True,cache=True)
def occlusion(heights):
    """Directional mountain shadow with a small penumbra, across sector seams."""
    ny,nx=heights.shape
    out=np.empty_like(heights)
    delta=(OUTER-INNER)/(ny-1)
    for j in prange(ny):
        r=INNER+j*delta
        for i in range(nx):
            a=FIRST+i*(2.*np.pi)/nx
            x=r*np.sin(a)
            z=-r*np.cos(a)
            elev=heights[j,i]+.9
            t=1.3*delta
            largest=-14.
            while t<4100.:
                tx=x+SUN[0]*t
                tz=z+SUN[2]*t
                rad=np.sqrt(tx*tx+tz*tz)
                if rad>OUTER:
                    break
                if rad>INNER:
                    u=(np.arctan2(tx,-tz)-FIRST)*nx/(2.*np.pi)
                    i0=int(np.floor(u))
                    v=(rad-INNER)/delta
                    j0=min(int(v),ny-2)
                    fu=u-i0
                    fv=v-j0
                    i1=(i0+1)%nx
                    i0=i0%nx
                    low=heights[j0,i0]+fu*(heights[j0,i1]-heights[j0,i0])
                    high=heights[j0+1,i0]+fu*(heights[j0+1,i1]-heights[j0+1,i0])
                    diff=low+fv*(high-low)-elev-SUN[1]*t
                    largest=max(largest,diff/(.95+.007*t))
                    if largest>1.:
                        break
                t+=delta*1.15+.06*t
            out[j,i]=min(1.,max(0.,.52-.5*largest))
    return out


def illuminate(h,shadow,az,i):
    height,width=h.shape
    rng=np.random.default_rng(1417+i)
    # Geographic widths change with range. Use actual metres for the gradients.
    r=np.linspace(INNER,OUTER,height,dtype='f')[:,None]
    bearing=az[None,:]
    perPixel=(OUTER-INNER)/height
    rock=field(rng,h.shape,35./perPixel)*.54 + field(rng,h.shape,11./perPixel)*.29
    rock+=field(rng,h.shape,3.8/perPixel,1)*.20 + rng.standard_normal(h.shape,dtype='f')*.065
    fine=blur(h,5./perPixel)
    broad=blur(h,35./perPixel)
    macro=blur(h,155./perPixel)
    curvature=np.clip((h-broad)/25.,-1.,1.)
    sky=np.clip(.82+.31*curvature+.18*(h-macro)/90.+.08*(h-fine),.28,1.24)
    g,dx=np.gradient(h+.37*rock)
    g/=perPixel
    dx/=r*(np.pi/3./width)
    ny=1./np.sqrt(dx*dx+g*g+1.)
    nx=-(np.sin(bearing)*g+np.cos(bearing)*dx)*ny
    nz=(np.cos(bearing)*g-np.sin(bearing)*dx)*ny
    direct=np.maximum(SUN[0]*nx+SUN[1]*ny+SUN[2]*nz,0.)*shadow
    # Snow builds up in gullies and on sheltered slopes, revealing strata on
    # the windward faces. Ridge shape remains visible even on glacial shelves.
    gs,ds=np.gradient(fine)
    slope=1./np.sqrt(1.+(ds/(r*np.pi/3./width))**2+(gs/perPixel)**2)
    shelter=.58*ny+.42*slope-.13*curvature+.09*rock
    cap=np.clip(h/670.,0.,1.)
    snow=smooth(.0,.16,shelter-.87+.64*cap)
    snow*=smooth(125.,280.,h+rock*34.-curvature*75.)
    vein=np.sin(.54*h+.09*broad+rock*1.5)
    stone=(1.+rock*.22+.07*vein+.07*np.clip(h-fine,-2.,2.))*sky
    ground=np.clip(ny**2*(1.-smooth(-160.,160.,h)),0.,1.)
    rgb=[]
    for k in range(3):
        albedo=(.183,.169,.164)[k]*stone*(1.-ground*(.36,.22,.46)[k])*(1.-snow)
        albedo+=(.83,.91,1.)[k]*snow*(.96+.035*rock)
        bounce=sky*(.31+.69*ny)*(.20,.30,.46)[k]*(.72+.28*shadow)
        diffuse=direct*(1.74,.80,.30)[k]
        radiance=albedo*(bounce+diffuse)
        rgb.append(np.uint8(255.*np.sqrt(np.clip(radiance/1.65,0.,1.))+.5))
    return Image.fromarray(np.stack(rgb,axis=-1))


def build(width=2048):
    set_num_threads(min(5,os.cpu_count() or 1))
    size=width,width*3//4
    start=time.time()
    heights=relief(size)
    print('Relief built',time.time()-start,flush=True)
    scale=512./width
    shadow=occlusion(ndi.zoom(heights,scale,order=1))
    shadow=ndi.gaussian_filter(shadow,.38)
    print('Shadows',time.time()-start,flush=True)
    azimuth=np.linspace(FIRST,FIRST+np.pi*2,width*len(SECTORS),endpoint=False,dtype='f')
    chunks=[]
    for i,(name,*_) in enumerate(SECTORS):
        span=slice(i*width,(i+1)*width)
        h=heights[:,span]
        light=ndi.zoom(shadow[:,i*512:(i+1)*512],1./scale,order=1)
        im=illuminate(h,light,azimuth[span],i)
        im.save(PUBLIC/f'peak{i}.webp',method=5,quality=88)
        # Preserve enough micro-contrast to keep ridges legible on phones.
        im.resize((768,576),Image.Resampling.LANCZOS).save(PUBLIC/f'ridge{i}.webp',method=5,quality=91)
        # Preserve the sharp silhouette by blending local extrema. Rows are
        # packed with a duplicated edge vertex shared between adjacent tiles.
        grid=ndi.zoom(h,[(129)/size[1],(257)/size[0]],order=1)
        hi=ndi.maximum_filter(h,size=(max(1,size[1]//224),max(1,size[0]//380)))
        terrace=ndi.zoom(hi,[(129)/size[1],(257)/size[0]],order=1)
        grid+=.37*(terrace-grid)
        chunks.append(grid)
        print(name,grid.min(),grid.max(),time.time()-start,flush=True)
    for i in range(len(chunks)):
        chunks[i][:,0]=chunks[i-1][:,-1]
    heights=np.stack(chunks,axis=0)
    assert heights.max()<2047 and heights.min()>-2047
    np.rint(heights*16.).astype('<i2').tofile(PUBLIC/'relief.bin')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--width',type=int,default=2048)
    build(parser.parse_args().width)
