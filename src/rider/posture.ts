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
  left?:RestingArm
  right?:RestingArm
  curl?:number
  squint:number
  smile?:number
}

function atBelt(side:number):RestingArm{
  return {wrist:[.151*side,1.021,-.086],elbow:[.70*side,-.78,.4],
    fingers:[-.35*side,-.64,-.68],palm:[-.8*side,.02,.37],curl:.26}
}
function onStrap(side:number):RestingArm{
  return {wrist:[.096*side,1.184,-.220],elbow:[.91*side,-1.5,-.04],
    fingers:[-.7*side,.67,.105],palm:[-.05*side,-.17,.89],curl:.43}
}
function folded(reach:number,z:number,towards:number):Pick<Posture,'left'|'right'> {
  return {
    left:{wrist:[reach,1.214,z-.006],elbow:[-.95,-1.6,-.53],
      fingers:[.87,.13,towards],palm:[-.38,-.32,.89],curl:.21},
    right:{wrist:[-.092,1.063,-.208],elbow:[.85,-1.6,-.52],
      fingers:[-.81,.22,.52],palm:[.36,.19,.82],curl:.32},
  }
}
const parade={
  left:{wrist:[-.046,1.06,.216],elbow:[-.43,-1.48,.19],
    fingers:[.96,-.11,-.09],palm:[-.28,.06,-.98],curl:.18},
  right:{wrist:[.045,.984,.259],elbow:[.39,-1.57,.22],
    fingers:[-.94,.15,-.15],palm:[.45,-.16,-.85],curl:.43},
} satisfies Pick<Posture,'left'|'right'>

const carving: RestingArm = {
  wrist:[.052,1.101,-.231],elbow:[.75,-1.63,.24],
  fingers:[-.86,.19,-.16],palm:[.13,-.06,.93],curl:.64,
}
const relaxed: RestingArm = {
  wrist:[.03,1.038,-.214],elbow:[.36,-1.64,.26],
  fingers:[-.81,-.53,.02],palm:[.1,-.16,.92],curl:.26,
}
const hip: RestingArm = {
  wrist:[.144,.987,-.186],elbow:[1.75,-.74,.09],
  fingers:[-.32,-.52,-.8],palm:[-.99,.15,.24],curl:.31,
}

export const postures:Posture[]=[
  {turn:.982,squint:.050},                              // Violet
  {turn:.93,squint:.139,left:atBelt(-1),smile:1},       // Rhiannon
  {turn:.708,squint:.082,right:hip,smile:.91},          // Ridoc
  {turn:-.71,squint:.079,...folded(.104,-.244,.34)},    // Sawyer
  {turn:-.205,squint:.058,curl:.69},                    // Jack
  {turn:1.116,squint:.041,...parade},                   // Dain
  {turn:-.56,squint:.066,...folded(.114,-.234,.36)},    // Imogen
  {turn:-.57,squint:.036,left:onStrap(-1)},             // Bodhi
  {turn:-.65,squint:.105,...folded(.11,-.253,.33)},     // Xaden
  {turn:.825,squint:.076,right:relaxed,curl:.36},       // Garrick
  {turn:.872,squint:.095,right:carving,smile:1},        // Liam
]
