"""Adaptive, conforming refinement of the facial skin in the workshop."""
import numpy as np
from mesh import unit, mag


def divide(tri,mid,p):
    """Split from one to three edges while retaining winding and silhouette."""
    code=(mid>=0).astype(int)@np.array([1,2,4])
    out=[tri[code==0]]
    for rotation in range(3):
        for n in (1,2):
            mask=code==([1,2,4] if n==1 else [3,6,5])[rotation]
            if not mask.any():
                continue
            a,b,c=np.roll(tri[mask],-rotation,axis=1).T
            d,e,_=np.roll(mid[mask],-rotation,axis=1).T
            if n==1:
                out.extend([np.c_[a,d,c],np.c_[d,b,c]])
            else:
                # Choose the shorter internal edge of the remaining quad.
                out.append(np.c_[d,b,e])
                shorter=mag(p[a]-p[e])<=mag(p[d]-p[c])
                j=np.c_[a,d,e,c]
                j[~shorter]=np.roll(j[~shorter],1,axis=1)
                out.extend([j[:,[0,1,2]],j[:,[0,2,3]]])
    mask=code==7
    a,b,c=tri[mask].T
    d,e,f=mid[mask].T
    out.extend([np.c_[a,d,f],np.c_[d,b,e],np.c_[e,c,f],np.c_[d,e,f]])
    return np.vstack(out)


def refine(origin,p,tri,uv,normal,color,morphs,deep,vi):
    # Apply the same decision on either side of every UV seam. Retain
    # original resolution for the back of the skull, ears and oral cavity.
    edges=np.stack([tri,np.roll(tri,-1,axis=1)],axis=2).reshape(-1,2)
    edges,remap=np.unique(np.sort(edges,axis=1),axis=0,return_inverse=True)
    left,right=edges.T
    middle=(p[left]+p[right])*.5
    x,y,z=((middle-origin)*1000.).T
    length=mag(p[right]-p[left])
    active=(z<-39.)&(abs(x)<70.)&(y>-119.)&(y<55.)&(length>.00188)
    shared,back=np.unique(np.sort(vi[edges],axis=1),axis=0,return_inverse=True)
    back=back.ravel()
    blocked=np.zeros(len(shared),dtype=bool)
    blocked[back[np.any(deep[edges],axis=1)]]=True
    active&=~blocked[back]
    a,b=edges[active].T
    index=np.full(len(edges),-1)
    index[active]=len(p)+np.arange(len(a))
    split=index[remap.reshape(-1,3)]

    # Interpolate the midpoint between the two vertex tangent planes.
    # Limit curvature on sharp creases to avoid folding across a lip.
    chord=p[b]-p[a]
    va=(normal[a]*chord).sum(1)[:,None]
    vb=(normal[b]*chord).sum(1)[:,None]
    offset=.125*(normal[b]*vb-normal[a]*va)
    cap=np.minimum(.0008,.105*length[active])
    offset*=np.minimum(1.,cap/np.maximum(1.e-12,mag(offset)))[:,None]
    points=np.vstack([p,middle[active]+offset])
    faces=divide(tri,split,points)

    def extend(value):
        return np.vstack([value,.5*(value[a]+value[b])])
    targets={key:extend(motion) for key,motion in morphs.items()}
    flutter(points,faces,targets['Blink'],encoded=True)
    return points,faces,extend(uv),unit(extend(normal)),extend(color),targets

def flutter(base,tri,blink,encoded=False):
    """Prevent the mobile lid from folding through itself near the canthi.

    Preserve the signed area of each triangular patch during closure. Only
    the vertices of overly compressed patches receive an adjustment.
    """
    active=mag(blink)>.00003
    faces=tri[active[tri].any(1)]
    idx,indices=np.unique(faces,return_inverse=True)
    indices=indices.reshape(-1,3)
    p=base[idx]
    d=blink[idx].copy()
    q=p[indices]
    if encoded:
        q=np.concatenate((q,np.round(q*32768.)/32768.))
        indices=np.concatenate((indices,indices))
    rest=q.copy()
    area=np.cross(q[:,1]-q[:,0],q[:,2]-q[:,0])
    axis=unit(area)
    # Tiny triangles at the corners need a little extra room for GLB
    # quantization, which rounds the displacement and rest pose separately.
    margin=np.where(mag(area)<1.5e-7,.73,.27) if encoded else .27
    minimum=margin*mag(area)
    for _ in range(44):
        q=rest+d[indices]
        a,b,c=q.transpose(1,0,2)
        slack=(axis*np.cross(b-a,c-a)).sum(1)-minimum
        active=slack<-1.e-10
        if not active.any():
            break
        local=q[active]
        gradient=np.cross(local[:,[1,2,0]]-local[:,[2,0,1]],axis[active,None,:])
        cost=np.maximum(1.e-14,(gradient**2).sum((1,2)))
        step=gradient*(-slack[active]/cost)[:,None,None]
        correction=np.zeros_like(d)
        weight=np.zeros(len(d))
        np.add.at(correction,indices[active],step)
        np.add.at(weight,indices[active],1.)
        d+=correction/np.maximum(1.,weight)[:,None]
    blink[idx]=d

def relax(v,tri,weight):
    """Ease angular transitions at the tip of the nose and along the jaw."""
    ids=tri[(weight[tri]>.001).any(1)]
    a=ids.ravel()
    b=np.roll(ids,1,axis=1).ravel()
    i,j=np.r_[a,b],np.r_[b,a]
    for _ in range(3):
        difference=v[j]-v[i]
        length=np.maximum(mag(difference),.1)
        pull=np.zeros_like(v)
        total=np.zeros(len(v))
        np.add.at(pull,i,difference/length[:,None])
        np.add.at(total,i,1./length)
        v+=pull*(weight/np.maximum(total,1.e-4))[:,None]
    return v
