"""Shared bind skeleton for both cuts of the cadet uniform and all eleven heads."""
import numpy as np
from mesh import Z,turn,V,ease

ARM_ANGLE=.424
HUMERUS=.309
RADIUS=.268
SHOULDER_Y=1.424
HIP_Y=.943
KNEE_Y=.520
ANKLE_Y=.093
HEAD=V([0.,1.607,-.033])
HIPS=V([0.,HIP_Y,0.])
TAIL=[V([0.,1.686,.069]),V([0.,1.601,.130]),V([0.,1.510,.154]),V([0.,1.425,.165]),V([0.,1.335,.178])]
SCARF=[V([.081,1.480,.087]),V([.102,1.394,.154]),V([.125,1.301,.189]),V([.141,1.204,.191])]

def arm_frame(side):
    return turn(Z,side*ARM_ANGLE)

def leg_offset(male):
    return .093 if male else .095

def shoulder(side,male):
    return V([side*(.198 if male else .18),SHOULDER_Y,0.])

def rig(male):
    bones={
        'Pelvis':(None,HIPS),
        'Spine':('Pelvis',V([0.,1.047,0.])),
        'Chest':('Spine',V([0.,1.220,.006])),
        'Neck':('Chest',V([0.,1.468,.003])),
        'Head':('Neck',HEAD)
    }
    for i,p in enumerate(TAIL):
        bones[f'Tail{i}']=(f'Tail{i-1}' if i else 'Head',p)
    for i,p in enumerate(SCARF):
        bones[f'Scarf{i}']=(f'Scarf{i-1}' if i else 'Chest',p)
    for s,label in [(-1,'L'),(1,'R')]:
        wide=leg_offset(male)
        start=shoulder(s,male)
        axis=arm_frame(s)
        elbow=start-axis[:,1]*HUMERUS
        wrist=elbow-axis[:,1]*RADIUS
        bones['Shoulder'+label]=('Chest',V([s*.052,1.417,-.008]))
        bones['Upper'+label]=('Shoulder'+label,start)
        bones['Fore'+label]=('Upper'+label,elbow)
        bones['Palm'+label]=('Fore'+label,wrist)
        bones['Fingers'+label]=('Palm'+label,wrist+axis@V([0.,-.091,.003]))
        bones['Tips'+label]=('Fingers'+label,wrist+axis@V([s*-.011,-.117,.009]))
        bones['Thumb'+label]=('Palm'+label,wrist+axis@V([s*-.012,-.048,-.040]))
        bones['Thigh'+label]=('Pelvis',V([wide*s,HIP_Y,0.]))
        bones['Calf'+label]=('Thigh'+label,V([wide*s,KNEE_Y,0.]))
        bones['Boot'+label]=('Calf'+label,V([wide*s,ANKLE_Y,0.]))
        bones['Toe'+label]=('Boot'+label,V([wide*s,.043,-.103]))
        bones['Skirt'+label]=('Pelvis',V([.095*s,.990,.097]))
    # Preserve cloth volume at high flexion and keep overlapping plates
    # rigid. These pivots share their origins with the articulation below.
    for label in ('L','R'):
        for joint,source in [('Yoke','Upper'),('Scale','Upper'),('Elbow','Fore'),('Cuff','Palm')]:
            bones[joint+label]=bones[source+label]
    return bones

def trunk_weights(p):
    y=p[:,1]
    upper=ease(1.120,1.335,y)
    lower=1-ease(1.014,1.139,y)
    return {'Pelvis':lower,'Spine':1-upper-lower,'Chest':upper}

def chain_weights(prefix,parameter,n):
    t=np.clip(parameter,0,n-1)
    return {f'{prefix}{i}':np.clip(1-abs(t-i),0,1) for i in range(n)}
