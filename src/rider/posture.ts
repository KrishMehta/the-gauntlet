// Relaxed poses for the model viewer. Wrist positions are in rider space,
// relative to planted boots. The animation solver supplies the elbow bend,
// palm orientation and moving shoulder girdle. Obstacle contact takes priority.
type V3=[number,number,number]
export interface RestingArm {
  wrist:V3
  elbow:V3
  fingers:V3
  palm:V3
  thumb?:V3
  curl:number
}
export interface Posture {
  turn:number
  /** Vertical neck compression (metres) and left/right clavicle lift (radians). */
  drawIn?:number
  shoulders?:[number,number]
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
// Each folded pose holds different volumes between the elbows. Set the
// elbow pole separately from the grip so the wrists rest against the
// opposite biceps without squeezing the bracer or flattening the hands.
const bracers = {
  left:{wrist:[.102,1.181,-.185],elbow:[.05,-.229,-.193],
    fingers:[.89,.09,.44],palm:[-.48,-.44,.76],curl:.37},
  right:{wrist:[-.055,1.104,-.167],elbow:[-.039,-.282,-.125],
    fingers:[-.78,.49,.13],palm:[.29,.51,.85],curl:.42},
} satisfies Pick<Posture,'left'|'right'>

const crossed = {
  left:{wrist:[.107,1.182,-.178],elbow:[.011,-.235,-.195],
    fingers:[.86,.12,.45],palm:[-.53,-.43,.82],curl:.33},
  right:{wrist:[-.084,1.116,-.189],elbow:[-.014,-.266,-.143],
    fingers:[-.79,.32,.35],palm:[.28,.31,.84],curl:.31},
} satisfies Pick<Posture,'left'|'right'>

const tucked = {
  left:{wrist:[.090,1.190,-.147],elbow:[.046,-.245,-.217],
    fingers:[.92,.233,.586],palm:[-.435,-.48,.773],thumb:[.23,.36,.18],curl:.37},
  right:{wrist:[-.086,1.105,-.17],elbow:[-.039,-.282,-.125],
    fingers:[-.76,.43,.21],palm:[.29,.51,.85],curl:.51},
} satisfies Pick<Posture,'left'|'right'>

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
  {turn:.939,squint:.053,shoulders:[.012,.064]},                              // Violet
  {turn:.85,squint:.131,shoulders:[.021,.065],left:atBelt(-1),smile:1},       // Rhiannon
  {turn:.645,squint:.065,shoulders:[.06,.112],right:hip,smile:.91},          // Ridoc
  {turn:-.61,squint:.079,shoulders:[.083,.036],...bracers},                   // Sawyer
  {turn:-.224,squint:.058,drawIn:.008,shoulders:[.077,.043],curl:.69},                    // Jack
  {turn:1.067,squint:.041,shoulders:[.03,.105],...parade},                   // Dain
  {turn:-.48,squint:.083,shoulders:[.095,.065],...crossed},                   // Imogen
  {turn:-.618,squint:.057,shoulders:[.07,.065],left:onStrap(-1)},             // Bodhi
  {turn:-.402,squint:.091,drawIn:.010,shoulders:[.113,.024],...tucked},                    // Xaden
  {turn:.788,squint:.09,drawIn:.009,shoulders:[.07,.116],right:relaxed,curl:.36},       // Garrick
  {turn:.874,squint:.095,shoulders:[.021,.059],right:carving,smile:1},        // Liam
]
