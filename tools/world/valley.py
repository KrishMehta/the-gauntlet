"""Sculpt the valley, terraces, watercourses and grove locations as one DEM.

The world grid concentrates samples around the playable region. Lighting,
steep-slope material changes, forest shadows and riverbanks share that grid.
Only the compressed baked assets are served to the browser.
"""
import argparse
import math
import os
import time

import numpy as np
from numba import njit, prange, set_num_threads
from scipy import ndimage as ndi
from scipy.interpolate import CubicSpline
from scipy.spatial import cKDTree
from PIL import Image, ImageDraw

from range import HERE, PUBLIC, SUN, smooth, field, blur

RIVER = -274.
GRID = 320
DEG = math.pi/180.


def axis(n):
    t=np.linspace(-1.,1.,n,dtype='f')
    return t*(440.+930.*t*t)


def watercourses(x,z,grain):
    # The river descends through the pass behind the castle, loops around the
    # eastern bastion, then winds south across the lower forest.
    controls=[(-1400.,210),(-1070,186),(-892,230),(-795,149),(-721,175),(-642,135),
              (-534,210),(-453,155),(-386,215),(-333,257),(-271,267),(-215,275),
              (-173,288),(-139,249),(-104,138),(-61,105),(-16,63),(21,65),
              (93,133),(147,95),(211,64),(246,87),(272,186),(311,241),
              (360,227),(417,173),(485,109),
              (598,176),(682,195),(746,140),(807,181),(916,187),(1080,256),(1400,257)]
    # Arc-length parameterisation rounds the inside of the hairpins without
    # tearing holes through a ridge as a projection onto z would. Record
    # the tangent of the nearest channel for the flowing water shader.
    xx,zz=np.broadcast_arrays(x,z)
    d=np.full(xx.shape,226.,dtype='f')
    flow=np.zeros(xx.shape+(2,),dtype='b')
    def stream(points,width):
        p=np.array(points)
        ds=np.linalg.norm(np.diff(p,axis=0),axis=1)
        curve=CubicSpline(np.r_[0.,np.cumsum(ds)],p,bc_type='natural')
        t=np.arange(0.,ds.sum()+.33,.66)
        mid=curve(t)
        current=curve(t,1)
        current/=np.linalg.norm(current,axis=1,keepdims=True)
        if width is None:
            q=mid[:,1]
            width=16.8+2.7*np.sin(q*.054)+1.65*np.cos(q*.027)+2.8*np.sin(q*.017+1.3)
            width+=6.5*smooth(389.,685.,np.abs(q))
        low=mid.min(axis=0)-230.
        high=mid.max(axis=0)+230.
        query=(xx>=low[0])&(xx<=high[0])&(zz>=low[1])&(zz<=high[1])
        xyz=np.stack([xx[query],zz[query]],axis=-1)
        delta,indices=cKDTree(mid).query(xyz,workers=4)
        delta-=width if np.isscalar(width) else width[indices]
        closer=delta<d[query]
        d[query]=np.minimum(d[query],delta)
        values=flow[query]
        values[closer]=np.rint(127.*current[indices[closer]]).astype('b')
        flow[query]=values
    stream([(px,pz) for pz,px in controls],None)
    stream([(48,-154),(57,-129),(85,-112),(106,-87),(136,-102)],5.6)
    stream([(312,-205),(294,-209),(270,-217)],6.3)
    stream([(145,278),(113,259),(88,246)],5.5)
    for px,pz,rx,rz in [(47,-154,17,12),(311,-205,12,20),(145,278,18,16),(110,101,19,12),(252,-327,22,16)]:
        d=np.minimum(d,(np.sqrt(((x-px)/rx)**2+((z-pz)/rz)**2)-1.)*15.)
    d+=grain*1.09
    return d,flow


def construct(n):
    rng=np.random.default_rng(32409)
    a=axis(n)
    x,z=a[None,:],a[:,None]
    shape=(n,n)
    def f(scale):
        return field(rng,shape,n*scale/2200)
    major=f(186)
    medium=f(62)
    minor=f(24)
    grain=.52*f(9)+.31*f(3)+.18*rng.standard_normal(shape,dtype='f')
    water,_=watercourses(x,z,minor+.5*grain)
    rangeXZ=np.sqrt(x*x+z*z)
    # Two layers of foothills break the foot of the alpine range into
    # contrasting silhouettes and leave a light channel over the castle.
    xx=x+major*28.+medium*11.+minor*3.
    zz=z+f(137)*27.+f(58)*12.+f(17)*3.
    az=(np.arctan2(xx,-zz)/DEG)%360.
    r=np.sqrt(xx*xx+zz*zz)
    def ring(points):
        indices,values=zip(*points)
        return CubicSpline(indices,values,bc_type='periodic')(az).astype('f')
    silhouette=ring([(0,-16),(13,-54),(27,-88),(40,-91),(55,-26),(72,80),
                     (98,89),(120,15),(143,37),(160,13),(180,-32),(194,-17),
                     (217,95),(245,10),(267,105),(295,82),(323,130),(346,104),(360,-16)])
    high=ring([(0,65),(15,14),(40,-23),(60,34),(82,120),(110,149),(144,31),
               (178,48),(206,109),(230,128),(273,202),(307,143),(330,84),(360,65)])
    ridge=ring([(0,547),(45,680),(88,505),(118,521),(150,702),(175,680),
                (220,498),(270,456),(309,618),(332,426),(360,547)])
    broad=np.maximum(silhouette-(np.abs(r-ridge)/345.)**1.28*384.,
                     high-(np.abs(r-963.-57.*np.sin(az*.084))/277.)**1.4*318.)
    # Broken ridges, talus and rougher rocky strata.
    noise=33.*major+12.*medium+5.5*minor+2.0*grain
    ridgelets=6.*(1.-np.abs(f(18)))+2.8*(1.-np.abs(f(7)))
    foothills=broad+noise+ridgelets
    floor=-252.+7.5*major+5.*medium+3.*minor+.93*grain
    floor+=np.clip((-x-18.)/160.,0.,1.)*83.
    floor+=np.exp(-((x-227.)**2+(z-89.)**2)/18050.)*61.
    floor+=np.exp(-((x-14.)**2+(z-266.)**2)/14200.)*72.
    h=floor+np.maximum(0.,foothills-floor)*smooth(180.,474.,rangeXZ)
    # Incise a channel down to the flood plain. A lower distant pass along
    # the watercourse makes the river's route legible from the training wall.
    incision=smooth(30.,180.,water)
    runoff=1.-smooth(705.,995.,rangeXZ)
    h-=np.maximum(0.,h-floor)*(1.-incision)*runoff
    # Main fortress rock: broad top bench, lower court, rain-cut basalt apron.
    cosa,sina=np.cos(20*DEG),np.sin(20*DEG)
    u=((x-175.)*cosa+(z+220.)*sina).astype('f')
    v=(-(x-175.)*sina+(z+220.)*cosa).astype('f')
    irregular=3.*medium+2.2*minor+1.3*grain
    outcrop=(np.sqrt(((u-1.)/81.)**2+((v+3.)/52.)**2)-1.)*62.+irregular
    lower=(np.sqrt(((u+5.)/75.)**2+((v-23.)/33.)**2)-1.)*50.+irregular
    mesa=np.minimum(outcrop,lower)
    apron=np.maximum(0.,mesa)
    ledge=-105.-smooth(-13.,8.,outcrop)*18. - smooth(1.5,17.,apron)*72.-apron*1.27
    ledge+=np.clip(irregular*.78,-6.,1.)
    # Protect the upper and lower foundations from the underlying hillside.
    h-=np.maximum(0.,h+143.)*(1.-smooth(1.,30.,mesa))
    h=np.maximum(h,ledge)
    # Buttresses for the two large bridges, outer watch towers, and the
    # outlying settlement. Soft shoulders prevent circular terrace outlines.
    pads=[
      (376.,-140.,55.,50.,-109.),
      (30.,-209.,51.,42.,-126.),
      (140.,332.,67.,50.,-117.),
      (290.,186.,60.,47.,-158.),
      (295.,-440.,42.,41.,-128.),
      (-18.,-365.,36.,33.,-84.),
    ]
    exclusion=1.-smooth(0.,15.,mesa)
    for cx,cz,rx,rz,top in pads:
        sd=(np.hypot((x-cx)/rx,(z-cz)/rz)-1.)*42.+irregular*2.
        table=top+np.minimum(irregular*1.44,1.)-np.maximum(0.,sd)*1.38-smooth(-5.,34.,sd)*75.
        h=np.maximum(table,h-(1.-smooth(-8.,22.,sd))*np.maximum(0.,h-top+8.))
        exclusion=np.maximum(exclusion,1.-smooth(-12.,5.,sd))
    # The lips of three natural falls. Their curtain meshes follow the
    # crags from these spill points into the pools carved below.
    lips=[(44.,-169.,.18,.984,-116.),(326.,-218.,-.77,.638,-86.),(146.,295.,-.06,-.998,-119.)]
    for px,pz,dx,dz,elev in lips:
        front=(x-px)*dx+(z-pz)*dz
        lateral=(x-px)*dz-(z-pz)*dx
        dist=np.maximum(front,-front-57.)
        bound=np.maximum(np.abs(lateral)-22.,dist+7.)+.7*irregular
        face=elev-9.*np.maximum(0.,dist)-np.maximum(0.,bound)*1.44+grain*2.
        face-=smooth(5.,25.,bound)*127.
        trough=smooth(13.,6.,np.abs(lateral))*smooth(-32.,-8.,front)*smooth(53.,27.,front)
        h=np.maximum(face,h-np.maximum(0.,h-elev+148.)*trough)
        exclusion=np.maximum(exclusion,trough)
    # Banks intersect the river plane. Blend them with a continuous gravel
    # and grass strip, rather than stretching a painted strip over terrain.
    bank=RIVER+np.minimum(3.5,water*.46)+np.minimum(0.,water*.28)
    strength=smooth(-1.,26.,water)
    h=bank+(h-bank)*(1.-runoff*(1.-strength))
    headrace=np.zeros_like(h)
    for px,pz,dx,dz,elev in lips:
        front=(x-px)*dx+(z-pz)*dz
        lateral=(x-px)*dz-(z-pz)*dx
        trough=np.maximum(np.abs(lateral)-9.,0.)
        spill=front+.031*trough**2+irregular*.23*smooth(4.,15.,np.abs(lateral))
        body=elev-.85*grain-20.8*np.maximum(0.,spill)-1.3*trough
        body-=np.maximum(0.,np.abs(lateral)+.21*irregular-15.)*6.6
        body-=np.maximum(0.,-front-37.)*7.6
        h=np.maximum(h,body)
        exclusion=np.maximum(exclusion,smooth(elev-40.,elev-2.,body))
        headrace=np.maximum(headrace,smooth(RIVER+3.,elev-66.,body))
    # Cut the paved wards into the top bench and leave a lower revetment
    # beneath the barbican. None of the inner roofs may intersect the rock.
    paved=((u+1.)/81.)**4+((v-2.)/53.)**4
    h-=np.maximum(0.,h+119.)*(1.-smooth(.78,1.32,paved))
    skirt=(np.hypot((u+4.)/92.,(v-19.)/61.)-1.)*62.+irregular
    support=-137.+np.minimum(irregular,2.)-3.3*np.maximum(0.,skirt)
    h=np.maximum(h,support)
    exclusion=np.maximum(exclusion,1.-smooth(-4.,10.,skirt))
    from academy import LOWER_WARD,loop
    # Keep a narrow strip of bedrock under the lower ward. Use the same
    # outline as the wall builder to avoid any unsupported parapets.
    edge=np.full_like(h,-2000.)
    for (ax,az),(bx,bz) in loop(LOWER_WARD):
        dx,dz=bx-ax,bz-az
        edge=np.maximum(edge,((v-az)*dx-(u-ax)*dz)/math.hypot(dx,dz))
    seat=-139.+np.minimum(irregular*.8,2.)-6.8*np.maximum(0.,edge-3.)
    seat-=smooth(4.,15.,edge)*91.+143.*(1.-smooth(0.,5.,water))
    # Small keeps stand on irregular shelves extending below their curtain
    # walls. The shoulders recede steeply before reaching the water.
    for cx,cz,angle,y in [(30.,-209.,-15.,-125.),(140.,332.,152.,-119.),
                          (295.,-440.,23.,-120.)]:
        ca,sa=np.cos(angle*DEG),np.sin(angle*DEG)
        u=((x-cx)*ca+(z-cz)*sa).astype('f')
        v=(-(x-cx)*sa+(z-cz)*ca).astype('f')
        outside=np.hypot(np.maximum(0.,np.abs(u)-21.),np.maximum(0.,np.abs(v)-13.))
        base=y+np.minimum(irregular*.68,.7)-5.4*np.maximum(0.,outside-13.+.51*irregular)
        base-=smooth(20.,32.,outside)*98.
        h=np.maximum(h,base)
        exclusion=np.maximum(exclusion,1.-smooth(5.,15.,outside))
    # Preserve the river all the way past the foot of the keep. A larger
    # apron would otherwise dam it and bury the eastern plunge pool.
    cut=runoff*(1.-smooth(0.,24.,water))*(1.-headrace)
    h=np.maximum(seat,h-np.maximum(0.,h-bank)*cut)
    h-=np.maximum(0.,h+235.)*smooth(1040.,1310.,rangeXZ)
    h=h.astype('f')
    return h,water,exclusion,major,medium,minor,grain


def coord_to_uv(a):
    # Solve x = 440 t + 930 t^3 with four Newton steps.
    t=np.clip(a/800.,-1.,1.)
    for _ in range(5):
        t-=(t*(440.+930.*t*t)-a)/(440.+2790.*t*t)
    return .5+.5*t


@njit(cache=True, parallel=True)
def sunlight(h,ordinates,lookup):
    shadow=np.empty_like(h)
    size=len(ordinates)
    for j in prange(size):
        for i in range(size):
            x=ordinates[i]
            z=ordinates[j]
            base=h[j,i]+1.1
            t=3.4
            occlusion=-1.
            while t<1500.:
                wx=x+t*SUN[0]
                wz=z+t*SUN[2]
                if wx>1369. or wz< -1369.:
                    break
                u=lookup[int((wx+1370.)*10.)]
                v=lookup[int((wz+1370.)*10.)]
                sx=int(u)
                sz=int(v)
                a=u-sx
                b=v-sz
                lo=h[sz,sx]*(1.-a)+a*h[sz,sx+1]
                hi=h[sz+1,sx]*(1.-a)+a*h[sz+1,sx+1]
                height=(lo+b*(hi-lo))-(base+SUN[1]*t)
                occlusion=max(occlusion,height/(1.6+.012*t))
                if occlusion>1.:
                    break
                t+=3.+.08*t
            shadow[j,i]=max(0.,min(1.,.5-.5*occlusion))
    return shadow


def samples(data,u,v):
    return ndi.map_coordinates(data,(v*(len(data)-1),u*(len(data)-1)),order=1,mode='nearest')


def architecture(h):
    # Project the architectural mesh, including openings under each viaduct,
    # into light space. The same sun and azimuth are used in the stone bake.
    from academy import wards
    from oven import exposure
    xyz=[]
    faces=[]
    for model in wards().values():
        faces.extend(np.asarray(model.faces,dtype=np.int32)+len(xyz))
        xyz.extend(model.xyz)
    points=np.asarray(xyz,dtype='f')
    faces=np.asarray(faces,dtype=np.int32)
    a=axis(len(h))
    x,z=np.meshgrid(a,a)
    probe=np.stack([x,h+.57,z],axis=-1).reshape((-1,3))
    sun=exposure(SUN,points,probe,faces,3072).reshape(h.shape)
    return ndi.gaussian_filter(sun.astype('f'),.53)


def groves(n,h,treeMask,light,grain):
    rng=np.random.default_rng(6008)
    # Randomly jitter a regular grid, then reject points near the river,
    # barren slopes, buildings and upper reaches above the tree line.
    cells=np.arange(-1115.,1116.,3.08,dtype='f')
    x,z=np.meshgrid(cells,cells)
    x=x.ravel()+rng.uniform(-1.41,1.41,x.size)
    z=z.ravel()+rng.uniform(-1.41,1.41,z.size)
    u,v=coord_to_uv(x),coord_to_uv(z)
    density=samples(treeMask,u,v)
    desired=density>rng.uniform(0.,1.,x.size)
    u,v,x,z=[k[desired] for k in (u,v,x,z)]
    power=samples(light,u,v)
    count=len(u)
    heights=rng.uniform(6.7,16.8,count)*(1.+.14*samples(grain,u,v))
    species=(rng.uniform(0.,1.,count)*7.999).astype(int)
    # Compact per-tree pack. Elevation is sampled against the active render
    # mesh at runtime, so foliage stays anchored on every geometry level.
    rows=np.stack([u*65535.,v*65535.,np.clip(heights*32.,1.,65535.),
                   (np.clip(power*255.,0.,255.).astype(int)<<8)+species],axis=-1)
    np.rint(rows).astype('<u2').tofile(PUBLIC/'groves.bin')
    print('Trees',count,flush=True)
    # Approximate canopy shadow and soil darkening at the base of each pine.
    canopy=np.zeros_like(h)
    projected=np.zeros_like(h)
    for i in range(12):
        reach=i*heights*.18
        uu=coord_to_uv(x-reach*SUN[0])
        vv=coord_to_uv(z-reach*SUN[2])
        j=np.rint(vv*(n-1)).astype(int)
        k=np.rint(uu*(n-1)).astype(int)
        if i==0:
            np.add.at(canopy,(j,k),1.)
        np.add.at(projected,(j,k),(.2+.8*power)*(1.-i/17.))
    cloud=ndi.gaussian_filter(canopy,n*.00115)
    cast=ndi.gaussian_filter(projected,n*.00075)
    return np.exp(-np.minimum(1.6,cloud*(n/520.)**2+cast*(n/1410.)**2))


def shade(data):
    h,water,exclusion,major,medium,minor,grain=data
    n=len(h)
    a=axis(n)
    slopeZ,slopeX=np.gradient(h,a,a)
    up=1./np.sqrt(1.+slopeX*slopeX+slopeZ*slopeZ)
    lambert=np.clip(up*(-SUN[0]*slopeX+SUN[1]-SUN[2]*slopeZ),0.,1.)
    lookup=coord_to_uv(np.linspace(-1370.,1370.,27401)).astype('f')*1023.
    coarse=ndi.zoom(h,1024./n,order=1)
    small=sunlight(coarse,axis(1024),lookup)*architecture(coarse)
    visibility=ndi.zoom(ndi.gaussian_filter(small,.85),n/1024.,order=1)
    curvature=np.clip((h-blur(h,n*.009))/12.,-1.,1.)
    detail=np.clip((h-blur(h,n*.0017))*.49,-1.,1.)
    ao=np.clip(.78+.22*curvature+.16*detail,.17,1.1)
    def pack(channel):
        resolved=ndi.zoom(channel,(GRID+1)/n,order=1,mode='nearest')
        return np.clip(np.rint(255.*resolved),0,255).astype('u1')
    incident=np.stack([pack(visibility),pack(blur(ao,n*.0014)),pack(up)],axis=-1)
    grid=axis(GRID+1)
    d,flow=watercourses(grid[None,:],grid[:,None],0.)
    channel=d<28.
    records=np.empty(channel.sum(),dtype=[('x','<u2'),('z','<u2'),('flow','i1',2)])
    records['z'],records['x']=np.nonzero(channel)
    records['flow']=flow[channel]
    (PUBLIC/'insolation.bin').write_bytes(incident.tobytes()+records.tobytes())
    soil=smooth(.41,.82,up+minor*.10+grain*.16)
    shade=smooth(0.,9.,water)
    grass=soil*shade
    seedbeds=smooth(-1.65,.6,.8*minor+.73*medium+.55*major)
    extent=np.hypot(a[None,:],a[:,None])
    treeMask=grass*(1.-exclusion)*smooth(290.,64.,h)
    treeMask*=smooth(1030.,742.,extent)*(.36+.90*seedbeds)
    treeMask*=1.-smooth(330.,920.,extent)*.55
    canopy=groves(n,h,treeMask,visibility,grain)
    bands=.5+.5*np.sin(.75*h+.61*minor+.33*grain)
    mineral=np.clip(.93+.12*minor+.18*grain+.09*medium+.14*detail+.11*bands,.25,1.47)
    plants=np.clip((.89+.12*medium+.19*minor+.22*grain)*canopy,.13,1.36)
    edge=1.-smooth(-1.,4.,water)
    rgb=[]
    for k in range(3):
        albedo=grass*plants*(.125,.151,.071)[k]
        albedo+=(1.-grass)*mineral*(.19,.174,.155)[k]
        albedo*=1.-.24*edge
        diffuse=lambert*visibility*(1.61,.94,.45)[k]
        ambient=ao*(.24+.76*up)*(.216,.326,.487)[k]
        radiance=albedo*(diffuse+ambient)
        rgb.append(np.uint8(255.*np.sqrt(np.clip(radiance/.95,0.,1.))+.5))
    return Image.fromarray(np.stack(rgb,axis=-1))


def bake(n):
    set_num_threads(min(4,os.cpu_count() or 1))
    start=time.time()
    data=construct(n)
    print('Sculpted',time.time()-start,flush=True)
    h=data[0]
    geometry=ndi.zoom(h,(GRID+1)/n,order=1,mode='nearest')
    np.rint(geometry*32.).astype('<i2').tofile(PUBLIC/'valley.bin')
    image=shade(data)
    print('Shaded',time.time()-start,flush=True)
    image.save(PUBLIC/'strata.webp',method=5,quality=90)
    image.resize((1024,1024),Image.Resampling.LANCZOS).save(PUBLIC/'slopes.webp',method=5,quality=92)
    print('Baked',time.time()-start,flush=True)
    # Plan view for placement of terraces, bridges, waterfalls and outposts.
    uv=coord_to_uv(np.arange(-600.,600.)/1.4)
    u,v=np.meshgrid(uv,uv)
    plan=np.stack([samples(np.asarray(image)[:,:,k],u,v) for k in range(3)],axis=-1)
    plan[samples(h,u,v)<RIVER]=[51,137,162]
    top=Image.fromarray(plan)
    draw=ImageDraw.Draw(top)
    for x in range(-400,401,50):
        for z in range(-400,401,50):
            y=samples(h,np.array([coord_to_uv(x)]),np.array([coord_to_uv(z)]))[0]
            draw.text((600+x*1.4,600+z*1.4),f'{y:.0f}',fill='white')
    top.save(HERE/'plan.png')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--size',type=int,default=2304)
    bake(parser.parse_args().size)
