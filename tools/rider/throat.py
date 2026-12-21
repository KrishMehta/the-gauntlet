"""Expose the sternum above the open jacket on the extended male cut.

Keep the existing chest triangles and skeletal weights. Sharing the neck's
surface, normals and chart also keeps ink and shadows continuous as the
head turns or the shoulders rise.
"""
import numpy as np
from scipy.interpolate import PchipInterpolator
from mesh import ease


def neckline(points, refs):
    region = points[refs]
    height = region[:,:,1].min(axis=1)
    return ((height > 1.302) & (height <= 1.41) &
            (abs(region[:,:,0]).max(axis=1) < .114) &
            (region[:,:,2].max(axis=1) < -.042))


def shape(p, rest, pixels, neck):
    # Fit to the inside of the wool placket. Above the stand, retain
    # the exact original edge so the shoulders can lift independently.
    x, y, z = rest.T
    front = ease(-.042, -.067, z)
    fade = front * ease(1.469, 1.425, y)
    depth = PchipInterpolator(
        [1.302,1.316,1.340,1.368,1.401,1.425,1.440,1.465],
        [-.142,-.141,-.136,-.118,-.095,-.077,-.062,-.057]
    )(np.clip(y,1.302,1.465))
    a = abs(x)
    centre = np.exp(-(a/.010)**2)
    # Suprasternal notch, heads of the clavicles and the sloping cords
    # either side of the throat. Distances are in bind space, in metres.
    sternal = .0038*centre*np.exp(-((y-1.408)/.019)**2)
    cords = np.exp(-((a-.015-.35*(y-1.405))/.010)**2)
    collar = np.exp(-((y-1.399-.278*a)/.009)**2)
    shape = depth + .014*(a/.061)**2 + sternal - .0032*cords*ease(1.38,1.42,y) - .0036*collar
    p[:,0] += fade*(x*.91-p[:,0])
    p[:,2] += fade*(shape-p[:,2])
    # Compress only the lower neck island. The head and the separate
    # enamel swatches keep their established atlas coordinates.
    pixels[neck,1] -= .493*np.maximum(0.,pixels[neck,1]-1634.)
