"""Small deterministic light baker for the academy's static architecture.

Each façade receives a projected sun shadow and sky visibility integrated
over a Fibonacci hemisphere. The packer quantises and differences position,
UV and lighting streams independently. No runtime light baking is needed.
"""
import gzip
from math import sqrt,pi,sin,cos
import struct

import numpy as np
from numba import njit
from range import SUN


class Model:
    def __init__(self):
        self.xyz=[]
        self.uv=[]
        self.style=[]
        self.faces=[]
        self.tint=[]
        self.detail=False
        self.chimneys=[]

    def face(self,points,material,uv,tint=1.):
        count=len(points)
        assert count in (3,4) and len(uv)==count
        i=len(self.xyz)
        self.xyz.extend(points)
        self.uv.extend(uv)
        self.tint.extend([tint]*count)
        flags=material+(16 if count==4 else 0)+(32 if self.detail else 0)
        self.style.append(flags)
        self.faces.append((i,i+1,i+2))
        if count==4:
            self.faces.append((i,i+2,i+3))


@njit(cache=True)
def zpass(screen,faces,size):
    depth=np.full((size,size),-10000.,dtype=np.float32)
    for i in range(faces.shape[0]):
        a,b,c=faces[i]
        ax,ay,az=screen[a]
        bx,by,bz=screen[b]
        cx,cy,cz=screen[c]
        x0,y0=int(np.ceil(min(ax,bx,cx))),int(np.ceil(min(ay,by,cy)))
        x1,y1=int(np.floor(max(ax,bx,cx))),int(np.floor(max(ay,by,cy)))
        dx1,dy1=bx-ax,by-ay
        dx2,dy2=cx-ax,cy-ay
        det=dx1*dy2-dy1*dx2
        if abs(det)<1.e-5:
            continue
        for y in range(y0,y1+1):
            dy=y-ay
            for x in range(x0,x1+1):
                dx=x-ax
                u=(dx*dy2-dy*dx2)/det
                v=(dy*dx1-dx*dy1)/det
                if u>=0. and v>=0. and u+v<=1.:
                    z=az+u*(bz-az)+v*(cz-az)
                    if z>depth[y,x]:
                        depth[y,x]=z
    return depth


def exposure(direction,verts,probe,faces,size):
    normal=np.asarray(direction,dtype='f')
    normal/=np.linalg.norm(normal)
    tangent=np.array((-normal[2],0.,normal[0]),dtype='f')
    tangent/=np.linalg.norm(tangent)
    vertical=np.cross(tangent,normal)
    axes=np.stack([tangent,vertical,normal],axis=-1)
    screen=verts@axes
    sample=probe@axes
    low=screen[:,:2].min(axis=0)
    high=screen[:,:2].max(axis=0)
    scale=(size-12)/np.maximum(high-low,.01)
    screen[:,:2]=(screen[:,:2]-low)*scale+5.
    sample[:,:2]=(sample[:,:2]-low)*scale+5.
    depths=zpass(screen,faces,size)
    x=np.clip(np.rint(sample[:,0]).astype(int),0,size-1)
    y=np.clip(np.rint(sample[:,1]).astype(int),0,size-1)
    tol=.35/np.min(scale)
    return depths[y,x]<=sample[:,2]+tol


def bake(model,quality):
    xyz=np.asarray(model.xyz,dtype='f')
    uv=np.asarray(model.uv,dtype='f')
    faces=np.asarray(model.faces,dtype=np.int32)
    style=np.asarray(model.style,dtype=np.uint8)
    tint=np.asarray(model.tint,dtype='f')[:,None]
    counts=(3+((style>>4)&1)).astype(np.int32)
    starts=counts.cumsum()-counts
    a=xyz[starts]
    b=xyz[starts+1]
    c=xyz[starts+2]
    d=xyz[starts+counts-1]
    n=np.cross(b-a,d-a)
    n/=np.maximum(.00001,np.linalg.norm(n,axis=1,keepdims=True))
    center=(a+b+c+d)*.25
    normal=np.repeat(n,counts,axis=0)
    inward=np.repeat(center,counts,axis=0)-xyz
    inward*=np.minimum(.22,.22/np.maximum(.001,np.linalg.norm(inward,axis=1,keepdims=True)))
    probe=xyz+.12*normal+inward
    sun=np.asarray(SUN,dtype='f')
    sun/=np.linalg.norm(sun)
    sunlit=exposure(sun,xyz,probe,faces,4096 if quality>8 else 2048).astype('f')
    direct=np.maximum(0.,normal@sun)*sunlit
    ao=np.zeros(len(xyz),dtype='f')
    total=np.zeros_like(ao)
    for i in range(quality):
        theta=i*2.399963
        y=(i+.35)/quality
        a=sqrt(1.-y*y)
        light=(cos(theta)*a,y,sin(theta)*a)
        hits=exposure(light,xyz,probe,faces,1536 if quality>8 else 1024)
        intensity=np.maximum(0.,normal@np.asarray(light,dtype='f'))
        ao+=hits*intensity
        total+=intensity
    ao=(ao+.14)/(total+.21)
    # The sunset is behind this silhouette. A broad patch of warm sky
    # reflected off the clouds catches the exposed stone and steeple edges.
    h=np.clip((xyz[:,1]+122.)/131.,0.,1.)
    warmth=np.maximum(0.,normal[:,0]*.82+normal[:,1]*.58+normal[:,2]*.105)
    sky=(.095+.905*ao)*(.73+.27*normal[:,1])
    light=sky[:,None]*np.array([.288,.386,.538])
    light+=(direct+.52*warmth*ao)[:,None]*np.array([2.,1.185,.525])
    light+=(h*ao*(.43+np.clip(normal[:,1],0.,1.)))[:,None]*np.array([.271,.117,.032])
    light+=np.maximum(.0,.46-normal[:,1])[:,None]*np.array([.037,.025,.021])
    light*=tint
    # No allowed camera lies farther than 95 m from the origin. Drop only
    # surfaces definitely back-facing in every playable view. Keep them in
    # the occlusion pass above so window hoods and arches remain grounded.
    visible=np.sum(center*n,axis=1)<95.
    order=np.argsort((style>>5),kind='stable')
    order=order[visible[order]]
    styles=style[order]
    lengths=counts[order]
    allIndices=starts[order][:,None]+np.arange(4)[None,:]
    indices=allIndices[np.arange(4)[None,:]<lengths[:,None]]
    color=np.uint8(np.sqrt(np.clip(light[indices]/2.75,0.,1.))*255.+.5)
    values=np.concatenate([xyz[indices]*64.,uv[indices]*128.],axis=-1)
    assert np.max(abs(values))<32766.,np.max(abs(values),axis=0)
    quantised=np.rint(values).astype('<i2')
    quantised[1:]=np.diff(quantised,axis=0)
    packed=struct.pack('<III',len(order),len(indices),int((lengths-2).sum()))
    packed+=styles.tobytes()+color.T.copy().tobytes()+quantised.T.copy().tobytes()
    print(f"{len(xyz):7d} corners, {len(indices):7d} packed, {(lengths-2).sum():7d} triangles")
    return packed


def write(filepath,scenes,samples):
    packs=[]
    for name,model in scenes.items():
        print(f"Baking {name}",flush=True)
        packs.append(bake(model,samples))
    chimneys=[p for model in scenes.values() for p in model.chimneys]
    data=struct.pack('<I',len(packs))+b''.join(packs)
    data+=struct.pack('<I',len(chimneys))+np.rint(np.array(chimneys)*32.).astype('<i2').tobytes()
    filepath.write_bytes(gzip.compress(data,compresslevel=9,mtime=0))
    print('Packed',filepath,filepath.stat().st_size//1024,'KiB')
