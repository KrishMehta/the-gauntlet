"""Periodic scalar weather field for drifting mist, water, spray and stone."""
from range import PUBLIC
import numpy as np
from PIL import Image
from scipy import ndimage as ndi


def turbulence():
    rng=np.random.default_rng(4017)
    n=512
    yy,xx=np.mgrid[0:n,0:n].astype('f')/n
    def sample(x,y,size):
        grid=rng.uniform(-1.,1.,(size,size)).astype('f')
        return ndi.map_coordinates(grid,(y*size,x*size),mode='grid-wrap')
    u=xx+.036*sample(xx,yy,6)+.009*sample(xx,yy,18)
    v=yy+.036*sample(xx,yy,6)+.009*sample(xx,yy,18)
    broad=sum(sample(u,v,6*2**i)*.61**i for i in range(7))
    ridge=sum(np.abs(sample(u,v,16*2**i))*.71**i for i in range(5))
    fine=sum(sample(u,v,36*2**i)*.86**i for i in range(4))
    def norm(x):
        return ((x-x.mean())/x.std()).clip(-2.45,2.45)*48.+127.
    pixels=np.stack([norm(broad),norm(fine),norm(ridge)],axis=2).astype('uint8')
    Image.fromarray(pixels).save(PUBLIC/'flow.webp',quality=94,method=6)


if __name__=='__main__':
    turbulence()
