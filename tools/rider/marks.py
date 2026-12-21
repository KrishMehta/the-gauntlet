"""Intradermal ink on the five exposed forearms.

A mark follows the muscle as it changes shape, right down to the lowest
detail level. All six variants including bare skin share the existing
matte island, with the same roughness and normal map under the pigment.
"""
import json
import numpy as np
from scipy.spatial import cKDTree
from mesh import ROOT, TAU, REGIONS, curve, ease, patch, tile

_DYES = json.loads((ROOT.parents[1]/'src/rider/undertones.json').read_text())
FOREARMS = {int(i):(tone, -1 if int(i)<9 else 1) for i,tone in _DYES.items()}


def surface(index, side, u, v):
    marked = FOREARMS[index][1] == side
    return tile('ink'+str(index), 1-u if side<0 else u, v) if marked else tile('matte',u,v)


def finish(albedo, relief, rough):
    # Exactly the same UV transform as the live mesh on both sides,
    # including the gutter. Continue each line across the hidden seam.
    for index in FOREARMS:
        key = 'ink'+str(index)
        x,y,w,h = patch(index-5)
        v,u=np.mgrid[:h,:w].astype('f')+.5
        uv=tile(key,np.array([0.,1.]),np.array([0.,1.]))*2048-REGIONS['matte'][:2]
        angle=(u+x-uv[0,0])/(uv[1,0]-uv[0,0])*TAU
        d=.552-.224*(v+y-uv[0,1])/(uv[1,1]-uv[0,1])
        weight=pattern(index,angle,d)
        assert weight.max()>.99 and .02<weight.mean()<.74, index
        strength={6:.58,7:.59,8:.57,9:.73,10:.52}[index]
        grey=weight*strength
        albedo[y:y+h,x:x+w]*=np.sqrt(1.-grey[:,:,None]*[1.12,1.024,.845])
    relief*=.53
    rough[:]=np.clip(rough-.069,.51,.76)


def pattern(index,a,d):
    ink=np.zeros_like(a)
    grid=np.column_stack([.045*a.ravel(), d.ravel()])
    def curl(keys,width=.009):
        t=np.linspace(0,1,541)
        arc,height=curve(keys,t).T
        # Width is in metres, measured perpendicular to each stroke.
        radius=.89*width*np.sin(t*np.pi)**.74*(.73+.27*np.sin(t*2*np.pi))
        stations=np.concatenate([np.column_stack([.045*(arc+step),height])
                                 for step in (-TAU,0,TAU)])
        delta,nearest=cKDTree(stations).query(grid)
        thickness=radius[nearest%len(t)]
        opacity=ease(.00096,-.00053,delta-thickness)*ease(0.,.00084,thickness)
        np.maximum(ink,opacity.reshape(ink.shape),out=ink)

    if index==6:
        # Imogen has open spirals, with long, fine tapering tails.
        curl([[-.5,.38],[.56,.413],[1.72,.426],[2.24,.396],[1.57,.373],[1.12,.391],[1.46,.406]],.007)
        curl([[2.81,.358],[2.54,.418],[1.48,.466],[.77,.442],[1.4,.428]],.006)
        curl([[.24,.414],[.63,.462],[1.67,.488],[2.36,.529]],.006)
        curl([[2.83,.403],[2.41,.463],[1.92,.474],[2.16,.445]],.0045)
        curl([[-.39,.447],[.37,.480],[.022,.506],[-.92,.479],[-1.04,.438]],.005)
        curl([[-.68,.480],[.47,.535],[1.70,.515],[2.23,.503],[2.78,.474]],.0032)
    elif index==9:
        # Garrick's curling dark plumes overlap in broad, ragged bands.
        curl([[-.31,.345],[.73,.364],[2.15,.400],[2.45,.424],[2.94,.445]],.014)
        curl([[.36,.350],[1.21,.353],[2.35,.371],[2.77,.410],[2.46,.401]],.008)
        curl([[.29,.373],[1.11,.387],[1.59,.414],[1.16,.419],[.79,.397]],.012)
        curl([[.17,.391],[.71,.428],[1.78,.441],[2.23,.414],[1.69,.407]],.008)
        curl([[1.57,.425],[1.74,.445],[2.38,.469],[2.90,.458],[3.29,.419]],.010)
        curl([[2.17,.431],[2.71,.472],[2.55,.501],[1.84,.477]],.009)
        curl([[-.11,.423],[.68,.452],[1.27,.491],[2.38,.518]],.011)
        curl([[1.36,.452],[1.88,.474],[2.13,.489],[2.5,.491]],.005)
        curl([[.11,.447],[.54,.502],[1.40,.524],[1.84,.544]],.008)
        curl([[-.36,.393],[.07,.453],[.42,.467],[.91,.467]],.006)
    elif index==8:
        # Long branches split near the flexor, curling back under the
        # folded cuff. The exposed ends converge on the inside of the arm.
        curl([[1.84,.551],[1.72,.51],[1.81,.481],[2.16,.441],
              [2.49,.416],[2.87,.382],[2.78,.351],[2.63,.333]],.0058)
        curl([[1.37,.547],[1.48,.505],[1.75,.475],[2.15,.444],
              [2.52,.409],[2.78,.397],[3.36,.373]],.0056)
        curl([[2.36,.429],[2.72,.397],[3.14,.381],[3.20,.353],[2.89,.329]],.0038)
        curl([[1.02,.512],[1.44,.474],[1.82,.455],[2.15,.443],[2.40,.427]],.0032)
        curl([[.26,.533],[.78,.477],[1.29,.455],[1.79,.442],[2.11,.429],
              [2.24,.404],[2.14,.382],[1.94,.368]],.0058)
        curl([[.24,.42],[.79,.429],[1.19,.445],[1.78,.437],[2.15,.412],
              [2.21,.395]],.0035)
        curl([[.50,.467],[1.16,.471],[1.48,.461],[1.96,.451]],.0032)
        curl([[-1.39,.394],[-.68,.458],[.40,.476],[.94,.451]],.0066)
        curl([[-1.75,.41],[-1.22,.483],[-.42,.509],[.52,.502],[.76,.477]],.0054)
    elif index==7:
        for k in range(3):
            d=.449+k*.026
            curl([[-.92,d+.037],[.26,d+.022],[1.36,d],[2.28,d-.037],[2.92,d-.054]],.0072-k*.0011)
        curl([[.77,.419],[1.78,.398],[2.07,.394],[2.64,.367]],.0045)
        curl([[1.68,.466],[1.92,.486],[2.40,.524],[3.28,.542]],.005)
    else:
        # Fine, branching lines leave most of Liam's forearm clear.
        curl([[-.39,.362],[.72,.397],[1.46,.406],[2.41,.393],[2.03,.373],[1.73,.380]],.0048)
        curl([[-.61,.387],[.54,.437],[1.55,.429],[2.81,.389]],.006)
        curl([[.31,.389],[1.15,.385],[1.71,.358],[2.06,.371],[1.79,.387]],.0034)
        curl([[.79,.427],[1.39,.458],[2.28,.484],[2.94,.495]],.003)
        curl([[1.05,.420],[1.6,.441],[2.36,.448],[2.94,.421]],.0028)
    return ink
