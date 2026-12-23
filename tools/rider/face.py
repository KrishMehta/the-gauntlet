"""Fit the supplied rider portrayals to CC0 reference geometry offline."""

import sys

import numpy as np

from mesh import Surface, V, ease, norms
from human import obj, morph, bones, delta
from rig import HEAD, rig
from features import Portrait, RIM, LINING, RECESS
from vellus import groom_face, lash_tint
from tessellate import refine
import throat

# Adult craniofacial presets. Each design combines independent CC0 morphs
# and local modelling around the zygoma, jaw hinge, lips and neck. Expressions
# stay subtle in the rest pose so the same face also works in a difficult jump.
HEADS = [
    # Violet
    (
        (0.82, 0.04, 0.14),
        {
            'head-oval': 0.27,
            'head-fat-decr': 0.30,
            'chin-prominent-incr': 0.19,
            'chin-width-incr': -0.13,
            'chin-height-decr': 0.17,
            'nose-point-up': 0.08,
            'nose-scale-horiz-decr': 0.22,
            'nose-hump-incr': 0.13,
            'eyebrows-angle-up': 0.26,
            'eyebrows-trans-down': 0.06,
            'mouth-scale-horiz-incr': 0.04,
            'mouth-upperlip-volume-incr': 0.25
        }
    ),
    # Rhiannon
    (
        (0.06, 0.88, 0.06),
        {
            'head-oval': 0.25,
            'head-fat-decr': 0.15,
            'chin-height-decr': 0.1,
            'chin-prominent-incr': 0.07,
            'nose-point-up': 0.13,
            'nose-scale-horiz-decr': 0.12,
            'eyebrows-angle-up': 0.25,
            'mouth-angles-up': 0.29,
            'mouth-upperlip-volume-incr': 0.13
        }
    ),
    # Ridoc
    (
        (0.54, 0.16, 0.30),
        {
            'head-square': 0.22,
            'head-oval': 0.11,
            'chin-height-decr': 0.14,
            'chin-prominent-incr': 0.18,
            'chin-width-incr': 0.09,
            'nose-point-down': 0.1,
            'nose-hump-incr': 0.19,
            'mouth-scale-horiz-incr': 0.12,
            'mouth-upperlip-volume-incr': 0.15,
            'mouth-angles-up': 0.13,
            'eyebrows-angle-up': 0.12,
            'eyebrows-trans-down': 0.10
        }
    ),
    # Sawyer
    (
        (0.85, 0.07, 0.08),
        {
            'head-fat-decr': 0.16,
            'head-age-incr': 0.13,
            'chin-width-incr': 0.23,
            'chin-height-decr': 0.28,
            'chin-prominent-incr': 0.1,
            'nose-hump-incr': 0.33,
            'nose-scale-depth-incr': 0.11,
            'nose-point-down': 0.08,
            'mouth-scale-horiz-incr': 0.2,
            'mouth-angles-up': 0.16,
            'eyebrows-trans-down': 0.05,
            'eyebrows-angle-up': 0.13
        }
    ),
    # Jack
    (
        (0.90, 0.04, 0.06),
        {
            'head-square': 0.46,
            'head-fat-decr': -0.08,
            'head-age-incr': 0.16,
            'chin-width-incr': 0.40,
            'chin-height-decr': 0.18,
            'chin-prominent-incr': 0.25,
            'nose-point-up': 0.16,
            'nose-scale-horiz-decr': -0.16,
            'nose-hump-incr': 0.08,
            'mouth-angles-up': -0.17,
            'mouth-scale-horiz-incr': 0.02,
            'eyebrows-angle-up': 0.52,
            'eyebrows-trans-down': 0.16
        }
    ),
    # Dain
    (
        (0.8, 0.12, 0.08),
        {
            'head-square': 0.2,
            'head-fat-decr': 0.32,
            'head-age-incr': 0.23,
            'chin-prominent-incr': 0.31,
            'chin-width-incr': 0.15,
            'nose-hump-incr': 0.32,
            'nose-point-down': 0.18,
            'nose-scale-horiz-decr': 0.12,
            'mouth-scale-horiz-incr': 0.11,
            'mouth-upperlip-volume-incr': 0.13,
            'eyebrows-angle-up': 0.21,
            'eyebrows-trans-down': 0.1
        }
    ),
    # Imogen
    (
        (0.65, 0.08, 0.27),
        {
            'head-diamond': 0.22,
            'head-fat-decr': 0.31,
            'chin-width-incr': -0.14,
            'chin-height-decr': 0.14,
            'chin-prominent-incr': 0.24,
            'nose-point-up': 0.18,
            'nose-scale-depth-incr': 0.13,
            'nose-scale-horiz-decr': 0.16,
            'mouth-upperlip-volume-incr': 0.29,
            'mouth-scale-horiz-incr': 0.17,
            'eyebrows-angle-up': 0.34,
            'eyebrows-trans-down': 0.08
        }
    ),
    # Bodhi
    (
        (0.46, 0.23, 0.31),
        {
            'head-oval': 0.16,
            'head-fat-decr': 0.18,
            'chin-prominent-incr': 0.24,
            'chin-height-decr': 0.17,
            'nose-hump-incr': 0.14,
            'nose-scale-depth-incr': 0.08,
            'mouth-angles-up': 0.16,
            'mouth-scale-horiz-incr': 0.22,
            'mouth-upperlip-volume-incr': 0.11,
            'eyebrows-angle-up': 0.14
        }
    ),
    # Xaden
    (
        (0.57, 0.12, 0.31),
        {
            'head-diamond': 0.13,
            'head-square': 0.19,
            'head-fat-decr': 0.49,
            'head-age-incr': 0.16,
            'chin-prominent-incr': 0.34,
            'chin-width-incr': 0.17,
            'nose-scale-horiz-decr': 0.1,
            'nose-hump-incr': 0.33,
            'nose-point-down': 0.06,
            'nose-scale-depth-incr': 0.21,
            'mouth-scale-horiz-incr': 0.18,
            'mouth-upperlip-volume-incr': 0.26,
            'mouth-angles-up': -0.04,
            'eyebrows-angle-up': 0.33,
            'eyebrows-trans-down': 0.12
        }
    ),
    # Garrick
    (
        (0.72, 0.18, 0.10),
        {
            'head-square': 0.36,
            'head-fat-decr': 0.18,
            'chin-width-incr': 0.38,
            'chin-prominent-incr': 0.27,
            'chin-height-decr': 0.31,
            'nose-scale-depth-incr': 0.1,
            'nose-hump-incr': 0.20,
            'mouth-scale-horiz-incr': 0.06,
            'mouth-upperlip-volume-incr': 0.25,
            'eyebrows-angle-up': 0.18,
            'eyebrows-trans-down': 0.08
        }
    ),
    # Liam
    (
        (0.86, 0.06, 0.08),
        {
            'head-oval': 0.20,
            'head-fat-decr': 0.29,
            'head-square': 0.15,
            'chin-width-incr': 0.23,
            'chin-prominent-incr': 0.25,
            'chin-height-decr': 0.17,
            'nose-point-up': 0.06,
            'nose-hump-incr': 0.12,
            'nose-scale-horiz-decr': 0.15,
            'mouth-angles-up': 0.32,
            'mouth-scale-horiz-incr': 0.18,
            'eyebrows-angle-up': 0.13,
            'eyebrows-trans-down': 0.02
        }
    )
]
# Left and right in the rider's anatomical frame. Small asymmetries shape
# the gaze and lift one corner of the mouth on the more playful riders.
#               squint, brow left/right, smile left/right
EXPRESSION = [
    (0.20, 0.22, 0.12, 0.015, 0.045), (0.24, 0.04, 0.03, 0.49, 0.54), (0.28, 0.16, 0.03, 0.43, 0.14),
    (0.23, 0.13, 0.10, 0.133, 0.053), (0.26, 0.54, 0.57, 0.042, -0.025), (0.20, 0.21, 0.15, 0.058, 0.014),
    (0.18, 0.06, 0.23, 0.19, 0.039), (0.26, 0.09, 0.03, 0.37, 0.3), (0.25, 0.30, 0.28, 0.009, 0.004),
    (0.26, 0.15, 0.14, 0.034, 0.02), (0.24, 0.04, 0.03, 0.56, 0.58)
]
# Local offsets in mm at the jaw, cheek, lateral neck and upper lip.
SCULPT = [
    (-1.8, 0.65, -1.0, -0.30), (0.5, 1.25, 0.0, 0.45), (1.0, 0.5, 1.0, 0.30), (1.2, 1.25, 0.6, -0.25),
    (3.6, 0.60, 4.0, 0.20), (1.9, 0.2, 2.0, -0.15), (-2.1, 1.55, -0.4, 0.50), (-0.4, 0.65, 0.4, 0.40),
    (2.2, 1.7, 2.1, 0.65), (3.8, 0.75, 4.4, 0.50), (1.9, 0.95, 1.3, -0.20)
]
TINT = [
    (0.83, 0.73, 0.74), (1.0, 0.98, 0.96), (0.53, 0.41, 0.375), (0.91, 0.78, 0.75), (0.94, 0.82, 0.81),
    (0.68, 0.55, 0.48), (0.79, 0.65, 0.68), (0.60, 0.42, 0.36), (0.54, 0.38, 0.32), (0.75, 0.58, 0.52),
    (0.91, 0.79, 0.73)
]

# Upper part of the cut chart carries the face. A second island at the
# bottom keeps the real neck UVs for the ink running up to Xaden's jaw.
SIZE = (768, 1856)
FACE_RECT = (1280, 352, 2048, 1768)
NECK_RECT = (400, 0, 1168, 440)
BROW_COLOR = [
    '5c4739', '2c1d1b', '281f1c', '433224', 'a48e7a', '4b3628', '2d201e', '211819', '211c1d', '342420', '51362a'
]
EYE_WHITE = [
    'b8b4b4', 'a79b95', 'afa6a1', 'b7b1ab', 'b7b1ae', 'b7ada7', 'bdb4b4', 'b3a79f', 'afa29a', 'bab3ae', 'b9b6b1'
]


def wound(x, y):
    """Signed distance in millimetres to the scar crossing the left brow."""
    return -x - 53.1 + 0.224 * y + 0.25 * np.sin(y * 0.31) + 0.16 * np.sin(y * 0.73)


class Face:
    def __init__(self, index):
        self.index = index
        self.male = index not in (0, 1, 6)
        sex = 'male' if self.male else 'female'
        blend, features = HEADS[index]
        targets = {f'{n}-{sex}-young': w for n, w in zip(['caucasian', 'african', 'asian'], blend)}
        targets[f'universal-{sex}-young-maxmuscle-averageweight'] = 0.49
        targets.update(features)
        squint, left, right, smile_l, smile_r = EXPRESSION[index]
        targets.update(
            {
                'eyeSquintLeft': squint,
                'eyeSquintRight': squint * 0.92,
                'browDownLeft': left,
                'browDownRight': right,
                'mouthSmileLeft': smile_l,
                'mouthSmileRight': smile_r
            }
        )
        self.opening = {1: 0.142, 2: 0.058, 10: 0.156}.get(index, 0)
        targets['jawOpen'] = self.opening
        # The relaxed upper eyelid still closes fully in a blink.
        rest = [0.083, 0.079, 0.032, 0.031, 0.063, 0.023, 0.075, 0.036, 0.036, 0.036, 0.019][index]
        targets.update({'eyeBlinkLeft': rest, 'eyeBlinkRight': rest})
        self.ref = morph(targets)
        j = bones(self.ref)
        self.center = j['head'][0]
        height = self.ref[:13370, 1].max() - j['jaw'][1][1]
        self.scale = V([-1.0, 1.0, -1.0]) * (0.228 if self.male else 0.219) / height
        self.scale[0] *= 0.985
        self.scale[2] *= 0.985
        self.scale[1] *= 0.99
        # Sculpt below the temples in metric space. Keep the preliminary
        # mesh separate from the calibrated face to preserve scalp anchors.
        x, y, z = self.local(self.ref).T * 1000
        y -= self.local(j['eye.R'][0])[1] * 1000
        jaw, cheek, neck, lip = SCULPT[index]
        side = np.tanh(x / 32.0)
        mandible = np.exp(-(((y + 76) / 26) ** 2) - ((z + 75) / 44) ** 2)
        high = np.exp(-(((y + 23) / 17) ** 2) - ((z + 103) / 27) ** 2) * ease(23, 49, abs(x))
        throat = ease(-65, -124, y) * ease(-199, -132, y) * ease(87, 44, abs(x))
        cupid = np.exp(-(((y + 64) / 9) ** 2) - (x / 23) ** 2) * ease(-114, -133, z)
        self.ref[:, 0] += side * (mandible * jaw + high * cheek + throat * neck) * 0.001 / self.scale[0]
        self.ref[:, 2] -= (high * cheek * 0.82 + cupid * lip) * 0.001 / self.scale[2]
        # Tip projection, rotation and nostril width define the nose in
        # profile. These edits are confined to the lower nasal cartilage.
        bridge = np.exp(-(((y + (34 if not self.male else 40)) / 12) ** 2) - (x / 15) ** 2)
        tip = bridge * ease(-119, -148, z)
        pitch = [-3.4, -1.9, 0.4, -0.4, -1.2, -0.3, -2.9, -0.9, -0.45, -0.8, 0.65][index]
        reach = [-0.65, 1.6, -1.6, -0.3, -1.7, 0.8, -0.4, -0.55, 0.5, -1.5, -1.1][index]
        narrow = [-0.075, 0.026, -0.078, -0.062, 0.02, -0.081, -0.09, -0.015, -0.069, 0.013, -0.046][index]
        self.ref[:, 0] += x * tip * narrow * 0.001 / self.scale[0]
        self.ref[:, 1] += pitch * tip * 0.001 / self.scale[1]
        self.ref[:, 2] -= reach * tip * 0.001 / self.scale[2]
        # Shape the cheeks at the corners of the mouth, with a deeper
        # dimple on the side of a smile. Carry the expression into the
        # lower eyelid and the glabella, where the brows pull together.
        laugh = np.where(x < 0, smile_l, smile_r)
        a = abs(x)
        crease = np.exp(-(((a - 29.0) / 5.4) ** 2) - ((y + (57 if not self.male else 66)) / 7.8) ** 2)
        crease *= ease(-83, -119, z)
        orbicular = np.exp(-(((a - 29) / 15) ** 2) - ((y + 7.0) / 4.3) ** 2) * ease(-85, -115, z)
        frown = np.exp(-((x / 6.2) ** 2) - ((y - 14) / 13) ** 2) * ease(-81, -112, z)
        self.ref[:, 2] += (crease * laugh * 2.8 + frown * (left + right) * 1.85) * 0.001 / self.scale[2]
        self.ref[:, 1] += orbicular * laugh * 0.0016 / self.scale[1]
        self.points = self.local(self.ref)
        self.joints = {key: self.local(V(b)) for key, b in j.items()}
        self.blink = (delta('eyeBlinkLeft') + delta('eyeBlinkRight')) * (0.99 - rest)
        self.smile = delta('mouthSmileLeft') * (0.59 - smile_l * 0.66) + delta('mouthSmileRight') * (
            0.58 - smile_r * 0.66
        )
        self.breath = delta('jawOpen') * 0.105
        self.expression()
        self.morphs = {'Blink': self.blink, 'Breathe': self.breath, 'Smile': self.smile}
        self.figure = Portrait(self)
        self.figure.apply()

    def expression(self):
        # Work in the face plane below the eyes. The cranium, scalp fit and
        # joints are fixed independently of the rider's resting expression.
        x, y, z = self.points.T * 1000.0
        lip = y - y[474]
        y -= self.joints['eye.R'][0, 1] * 1000.0
        a = abs(x)
        side = np.tanh(x / 17.0)
        if self.index == 8:
            # Square off the angle of the mandible, tapering to the chin.
            hinge = np.exp(-(((y + 82) / 19) ** 2) - ((z + 77) / 37) ** 2)
            chin = np.exp(-(((y + 106) / 16) ** 2) - ((z + 115) / 31) ** 2)
            self.points[:, 0] += side * (0.0034 * hinge + 0.0019 * chin) * ease(-29, -50, y)
            self.points[:, 2] -= 0.0013 * chin * ease(-44, -62, y)
        if self.index not in (1, 2, 3, 10):
            return
        # Left and right zygomatic pull, lip separation and cheek volume.
        left, right, open_lips, full = {
            1: (0.319, 0.304, 4.2, 2.25), 2: (0.438, 0.021, 2.91, 1.9), 3: (0.112, 0.067, 0.0, 0.42),
            10: (0.281, 0.221, 3.25, 2.34)
        }[self.index]
        force = np.where(x < 0, left, right)
        face = ease(-4, -21, y) * ease(-43, -92, z)
        if self.opening:
            # The broad smiles belong to the portrait and victory poses.
            # Ease back the jaw and lip corners at rest. Keep the fitted
            # cheekbones, dimples and lower eyelid in both expressions.
            l, r = EXPRESSION[self.index][-2:]
            release = (
                delta('mouthSmileLeft') * (l - 0.095)
                + delta('mouthSmileRight') * (r - 0.075)
                + delta('jawOpen') * (self.opening + 0.006)
            )
            resting = self.points - release * self.scale * face[:, None]
        pull = delta('mouthSmileLeft') * left + delta('mouthSmileRight') * right
        self.points += pull * self.scale * face[:, None]
        # The upper lip lifts against the cheek and the lower lip releases
        # over the teeth. Infer the border from the mandible's skin weights.
        opening = ease(29, 16, a) * np.exp(-(((lip - 1) / 13.0) ** 2)) * face
        jaw = ease(6.0, 26.0, -delta('jawOpen')[:, 1] * self.scale[1] * 1000)
        self.points[:, 1] += opening * (open_lips * (0.49 - jaw) + 0.58 * np.exp(-((x / 10.0) ** 2))) * 0.001
        corner = np.exp(-(((a - 25) / 14.0) ** 2) - ((lip - 2.0) / 14.0) ** 2) * face
        cheek = np.exp(-(((a - 36) / 17.0) ** 2) - ((y + 28) / 18.0) ** 2) * face
        dimple = np.exp(-(((a - 33) / 4.7) ** 2) - ((lip - 3.0) / 6.0) ** 2) * face
        self.points[:, 0] += side * force * (corner * 0.006 + cheek * 0.003)
        self.points[:, 1] += force * (corner * 0.006 + cheek * 0.004)
        self.points[:, 2] += dimple * force * 0.00265 - cheek * full * 0.001
        if self.opening:
            self.smile = (self.points - resting) / self.scale
        else:
            self.smile *= 0.55

    def local(self, p):
        return (p - self.center) * self.scale + HEAD

    def weights(self, p):
        # The concealed neck follows the sewn collar, then releases
        # gradually to the upper cervical joint and the jaw.
        y, z = p[:, 1], p[:, 2]
        chin = ease(-0.073, -0.104, z)
        free = np.maximum(ease(1.504, 1.553, y), chin)
        head = free * ease(1.47, 1.56, y)
        chest = 0.72 * (1.0 - free)
        if self.index == 8:
            chest += 0.28 * (1.0 - ease(1.381, 1.445, y))
        return {'Head': head, 'Neck': 1 - head - chest, 'Chest': chest}

    def chart(self):
        """Map model vertices to the same texture pixels used by the baker."""
        raw = obj()
        refs = raw.faces[:, :, 0]
        keep = (self.points[refs, 1].min(1) > 1.41) & (abs(self.points[refs, 0]).max(1) < 0.108)
        if self.index == 8:
            keep |= throat.neckline(self.points, refs)
        kept = raw.faces[keep]
        unique, tri = np.unique(kept.reshape(-1, 2), axis=0, return_inverse=True)
        tri = tri.reshape(-1, 3)
        vi, ti = unique.T
        p = self.points[vi]
        # Taper the bottom rows inside the stand collar of both uniform cuts.
        base = ease(1.496, 1.439, p[:, 1])
        side = ease(1.51, 1.49, p[:, 1])
        p[:, 0] *= 1.0 - side * 0.3 * ease(0.055, 0.108, abs(p[:, 0]))
        p[:, 0] *= 1.0 - 0.08 * base
        p[:, 2] *= 1 - 0.18 * base
        # Fit the lower neck inside the sloped stand, including the seam
        # allowance. Protect the underside of the chin and the hairline.
        x, y, z = p.T
        base = np.maximum(1.522 - y, 0.0)
        width = (0.080 if self.male else 0.073) + 0.282 * base
        depth = 0.061 + 0.307 * base
        r = np.hypot(x / width, (z + 0.013) / depth)
        constrained = 0.85 + 0.083 * np.tanh((r - 0.85) / 0.083)
        keep = 1.0 - (1.0 - ease(1.516, 1.55, y)) * (1.0 - ease(-0.073, -0.103, z))
        k = 1.0 - (1.0 - keep) * np.where(r > 0.85, 1.0 - constrained / np.maximum(r, 0.001), 0.0)
        p[:, 0] *= k
        p[:, 2] = (z + 0.013) * k - 0.013
        uv = raw.uv[ti]
        u, v = uv.T
        skin = (u > 0.631) & (v > 0.144) & (v < 0.826)
        deep = (v < 0.141) | ((u < 0.161) & (v < 0.661))
        neck = ~(skin | deep)
        pixels = uv * [2048, -2048] + [0, 2048]
        pixels[skin] -= FACE_RECT[:2]
        pixels[neck] += [-NECK_RECT[0], FACE_RECT[3] - FACE_RECT[1]]
        if self.index == 8:
            throat.shape(p, self.points[vi], pixels, neck)
        pixels[deep] = [42.0, 1452.0]
        return vi, tri, p, pixels, deep

    def geometry(self, m):
        vi, tri, p, pixels, deep = self.chart()
        atlas = pixels / SIZE
        vertex = np.ones_like(p) * TINT[self.index]
        vertex[deep] *= np.array([0.265, 0.089, 0.083])

        # Sun and mountain wind leave a gentle flush on the bridge of the
        # nose, ears and exposed cheeks. The effect follows the skull.
        x = np.abs(p[:, 0])
        h = p[:, 1] - self.joints['eye.R'][0, 1]
        cheek = np.exp(-(((x - 0.046) / 0.029) ** 2) - ((h + 0.033) / 0.023) ** 2)
        nose = np.exp(-((x / 0.015) ** 2) - ((h + 0.027) / 0.021) ** 2)
        ear = ease(0.067, 0.083, x) * np.exp(-(((h + 0.019) / 0.043) ** 2))
        exposed = np.maximum(ear, np.maximum(cheek, nose) * ease(-0.067, -0.115, p[:, 2]))
        vertex *= 1.0 - exposed[:, None] * np.array([0.0, 0.135, 0.119])
        lash_tint(self, vi, vertex)
        vertex[np.isin(vi, RIM)] *= [0.93, 0.89, 0.85]
        vertex[np.isin(vi, LINING)] *= [0.44, 0.34, 0.30]
        vertex[np.isin(vi, RECESS)] *= [0.13, 0.061, 0.049]
        # The same normal on shared vertices prevents hard lines between
        # different UV islands under the jaw, ears and eyelids.
        fitted = self.points.copy()
        fitted[vi] = p
        normals = norms(fitted, vi[tri])[vi]
        morphs = {name: t[vi] * self.scale for name, t in self.morphs.items()}
        p, tri, atlas, normals, vertex, morphs = refine(self.figure.origin, p, tri, atlas, normals, vertex, morphs,
                                                        deep, vi, self.index)
        if self.opening:
            # Bake the portrait shape into the existing Smile channel. The
            # artist-fitted UVs and normals stay aligned with its landmarks.
            p = p - morphs['Smile']
        m.append(p, tri, atlas, self.weights, vertex, normals, morphs, layer='Face')
        if self.index in (1, 2, 10):
            self.teeth(m)
        eyebrow = 'eyebrow005' if self.index in (4, 8) else 'eyebrow001'
        for side in (0, 1):
            self.figure.eye(m, side, EYE_WHITE[self.index])
        groom_face(m, self, eyebrow, BROW_COLOR[self.index], wound)
        return {
            'Face': dict(map=f'face-{self.index}.webp', normal='skin-n.webp', scale=0.169, rough=0.628,
                         smiling_normals=bool(self.opening)),
            'Eyes': dict(map=f'eyes-{self.index}.webp', rough=0.155),
            'Brow': dict(map=eyebrow + '.webp', rough=0.84, alpha=0.47, double=True),
            'Lashes': dict(map='eyelashes03.webp', rough=0.88, alpha=0.54, double=True)
        }

    def teeth(self, m):
        """Upper arcade, fixed to the maxilla during jaw movement."""
        i = self.index
        mouth = self.points[474, 1]
        bridge = self.points[537, 2] - 0.00015
        drop = {1: 9.69, 2: 5.21, 10: 6.61}[i]
        offset = {1: -0.62, 2: -0.93, 10: -0.42}[i]
        curve = {1: 0.35, 2: -0.19, 10: 0.0}[i]
        rows = np.array([0.0, 0.30, 0.55, 0.77, 0.895, 0.96, 0.99, 1.0])[:, None]
        columns = np.array([-1.0, -0.94, -0.78, -0.47, 0.0, 0.47, 0.78, 0.94, 1.0])[None, :]
        for side in (-1, 1):
            start = 0.0
            teeth = [(8.49, 0.0, 0.75), (6.68, 0.65, 1.38), (5.72, 0.32, 1.83), (4.46, 0.87, 1.25)]
            for j, (width, reduction, radius) in enumerate(teeth):
                centre = side * (start + width * 0.5)
                # Slight individual rotations, curved enamel and a softer
                # incisal margin than the more upright sides of each tooth.
                tilt = 0.14 * np.sin(i + side * 3.7 + j * 2.3)
                incisor = 0.32 * rows ** 12 + 0.27 * (1.0 - rows) ** 5
                xx = centre + columns * (width * 0.5 + 0.091 - incisor)
                x = xx + offset
                crown = radius * columns ** 6 * rows ** 6
                y = (1.0 - rows) * 4.0 - rows * (drop - reduction)
                y = y + crown + 0.003 * xx ** 2 + tilt * columns + curve * xx * 0.05
                y += 0.12 * np.sin(1.42 * j + 0.92 * side) * rows
                z = 0.0218 * xx ** 2 + 0.0000078 * xx ** 4
                z += 0.39 * columns ** 4 + 0.76 * (rows - 0.62) ** 2 + 0.24 * rows ** 14 + tilt * columns
                xyz = np.stack([x, y, z], axis=2) * 0.001 + [0.0, mouth, bridge]
                # The lip shades the roots and the cheeks shade the back
                # teeth. Light passes more easily through the thin edge.
                shade = 0.98 - 0.24 * columns ** 6 - 0.11 * rows ** 13 - 0.14 * columns ** 2
                shade *= 0.27 + 0.73 * ease(0.33, 0.76, rows)
                shade *= 1.0 - 0.82 * ease(6.9, 24.1, abs(xx))
                shade *= [0.87, 0.84, 0.73, 0.68][j]
                hue = np.array([1.0, 0.79, 0.579]) * (1.0 + (0.036 if side == 1 else -0.025) * tilt)
                c = np.clip(shade[:, :, None] * hue, 0.018, 1.0)
                uv = np.broadcast_to(np.array([726, 1452]) / SIZE, (*x.shape, 2))
                m.grid(xyz, 'Head', c, uv=uv, layer='Face')
                start += width


def build(index, hair=True):
    face = Face(index)
    m = Surface(rig(face.male))
    materials = face.geometry(m)
    if hair:
        from hair import groom

        materials.update(groom(m, face))
    m.save('head-' + str(index), materials, nlight=50, resolution=792)


if __name__ == '__main__':
    for i in range(len(HEADS)):
        if len(sys.argv) == 1 or str(i) in sys.argv:
            build(i, True)
