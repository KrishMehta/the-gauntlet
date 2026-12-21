// Relaxed poses for the model viewer. Wrist positions are in rider space,
// relative to planted boots. The animation solver supplies the elbow bend,
// palm orientation and moving shoulder girdle. Obstacle contact takes priority.
type V3=[number,number,number]
export interface RestingArm {
  wrist:V3
  elbow:V3
  fingers:V3
  palm:V3
  curl:number
}
export interface Posture {
  turn:number
  lift:number
  tilt:number
  left?:RestingArm
  right?:RestingArm
  curl?:number
  smile?:number
}

function atBelt(side:number):RestingArm{
  return {wrist:[.197*side,1.078,-.077],elbow:[.86*side,-.25,.62],
    fingers:[-.35*side,-.64,-.68],palm:[-.8*side,.02,.37],curl:.26}
}
function onStrap(side:number):RestingArm{
  return {wrist:[.096*side,1.184,-.21],elbow:[.91*side,-1.5,-.04],
    fingers:[-.7*side,.67,.27],palm:[-.05*side,-.17,.89],curl:.58}
}
const folded={
  left:{wrist:[.094,1.128,-.197],elbow:[-1,-1.6,-.45],
    fingers:[.81,.23,.49],palm:[-.36,.19,.82],curl:.24},
  right:{wrist:[-.085,1.248,-.238],elbow:[1,-1.28,-.78],
    fingers:[-.87,.13,.44],palm:[.38,-.27,.89],curl:.22},
} satisfies Pick<Posture,'left'|'right'>
const parade={
  left:{wrist:[-.044,1.132,.193],elbow:[-1,-.92,.42],
    fingers:[.96,-.11,-.09],palm:[-.28,.06,-.98],curl:.18},
  right:{wrist:[.072,1.082,.225],elbow:[1,-.93,.55],
    fingers:[-.94,.15,-.15],palm:[.45,-.16,-.85],curl:.43},
} satisfies Pick<Posture,'left'|'right'>

export const postures:Posture[]=[
  {turn:.52,lift:-.083,tilt:.009},                                  // Violet
  {turn:.59,lift:.025,tilt:.11,left:atBelt(-1),smile:1},            // Rhiannon
  {turn:.38,lift:.042,tilt:.135,right:onStrap(1),smile:1},          // Ridoc
  {turn:-.3,lift:-.024,tilt:-.106,...folded},                       // Sawyer
  {turn:-.12,lift:-.19,tilt:.024,curl:.69},                         // Jack
  {turn:.52,lift:.009,tilt:-.045,...parade},                        // Dain
  {turn:-.47,lift:.068,tilt:-.139,...folded},                       // Imogen
  {turn:-.48,lift:-.017,tilt:-.114,left:onStrap(-1)},              // Bodhi
  {turn:-.49,lift:.023,tilt:.066,...folded},                        // Xaden
  {turn:.48,lift:.085,tilt:-.058,right:atBelt(1),curl:.36},         // Garrick
  {turn:-.27,lift:.025,tilt:-.115,right:atBelt(1),smile:1},          // Liam
]
