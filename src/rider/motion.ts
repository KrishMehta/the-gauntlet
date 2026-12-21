import { Bone, Euler, Matrix4, Quaternion, Vector3, type Group, type Skeleton, type SkinnedMesh } from 'three'
import { postures } from './posture'
import { portraitFrames } from './portrait'
import { mantleStep } from './mantle'
import { movingFloor, settleBoot } from './support'
import { POST_GAP, getDeck, zAt } from '../sim/course'
import type { Contact, RiderPose, RiderState } from './pose'

const tau = Math.PI * 2
const { sin, cos, max, min, sqrt, abs, exp } = Math
const vec = (x = 0, y = 0, z = 0) => new Vector3(x, y, z)
const clamp = (v: number, a = 0, b = 1) => max(a, min(b, v))
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const envelope = (a: number, b: number, t: number) => {
  const x = clamp((t - a) / (b - a))
  return x * x * (3 - 2 * x)
}
const damp = (a: number, b: number, k: number, dt: number) => mix(a, b, 1 - exp(-k * dt))
const angles = (x: number, y: number, z: number) => new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'))
const sideLabel = (s: number) => s === 1 ? 'R' : 'L'
const sides = [-1, 1] as const
const bindArm = .424
const boot = .086
const firstPost = getDeck('post0')
const heldPoses = new Set<RiderState>(['hang', 'swing', 'climb', 'pull', 'brace', 'dagger', 'rope', 'slide'])

type Arc = RiderPose['ramp']
const halfPi = Math.PI / 2
const rampAngle = (a: NonNullable<Arc>, y: number) => Math.acos(clamp((a.y - y) / a.radius))
const rampZ = (a: NonNullable<Arc>, y: number) => a.z - a.radius * sin(rampAngle(a, y))
const normalAt = (angle: number) => vec(0, cos(angle), sin(angle))
const along = (angle: number) => vec(0, sin(angle), -cos(angle))

// Evaluate a boot or glove contact at signed distance down a circular ramp.
// Outside the quarter-circle the wood continues along the tangent.
function surface(arc: Arc, slope: number, x: number, down: number) {
  if (!arc) return { angle: slope, point: vec(x, -down * sin(slope), down * cos(slope)) }
  const ideal = Math.atan2(arc.z, arc.y) - down / arc.radius
  const angle = clamp(ideal, 0, halfPi)
  const point = vec(x, arc.y - arc.radius * cos(angle), arc.z - arc.radius * sin(angle))
  point.addScaledVector(along(angle), (ideal - angle) * arc.radius)
  return { angle, point }
}

/** Joint transforms in rider space, independent of the scene graph and camera.
 * Solve both arms and legs without updating the whole hierarchy repeatedly. */
class Joint {
  readonly position = vec()
  readonly rotation = new Quaternion()
  readonly bind: Vector3
  constructor(readonly bone: Bone, readonly parent?: Joint) {
    this.bind = bone.position.clone()
    this.local()
  }
  origin() {
    this.position.copy(this.bone.position)
    if (this.parent) this.position.applyQuaternion(this.parent.rotation).add(this.parent.position)
    return this.position
  }
  local(x = 0, y = 0, z = 0) {
    this.origin()
    this.bone.quaternion.setFromEuler(new Euler(x, y, z, 'YXZ'))
    this.rotation.copy(this.bone.quaternion)
    if (this.parent) this.rotation.premultiply(this.parent.rotation)
  }
  absolute(q: Quaternion) {
    this.origin()
    this.rotation.copy(q)
    this.bone.quaternion.copy(q)
    if (this.parent) this.bone.quaternion.premultiply(this.parent.rotation.clone().invert())
  }
}

/** Law-of-cosines solve. The pole is the preferred direction of the bent
 * elbow or knee. Clamping the reach avoids flipping at full extension. */
function reach(upper: Joint, lower: Joint, end: Joint, target: Vector3, pole: Vector3) {
  const first = lower.bind.length(), second = end.bind.length()
  const axis = target.clone().sub(upper.origin())
  const length = clamp(axis.length(), abs(first - second) + .002, first + second - .0004)
  axis.normalize()
  const forward = (length * length + first * first - second * second) / (2 * length)
  const bend = sqrt(max(0, first * first - forward * forward))
  pole.addScaledVector(axis, -pole.dot(axis)).normalize()
  const proximal = axis.clone().multiplyScalar(forward).addScaledVector(pole, bend)
  const distal = axis.multiplyScalar(length).sub(proximal)
  upper.absolute(new Quaternion().setFromUnitVectors(lower.bind.clone().normalize(), proximal.normalize()))
  lower.absolute(new Quaternion().setFromUnitVectors(end.bind.clone().normalize(), distal.normalize()))
}

// Orient the upper sleeve in the plane of the lift. Near the crown of the
// head a shortest-arc rotation alone is ambiguous. External rotation keeps
// the armoured seam on the outside, even when a bar swings behind the body.
function sleeve(arm: Joint, fore: Joint, hand: Joint, chest: Joint, side: number) {
  const humerus = fore.bind.clone().normalize().applyQuaternion(arm.rotation)
  const radius = hand.bind.clone().normalize().applyQuaternion(fore.rotation)
  const relative = humerus.clone().applyQuaternion(chest.rotation.clone().invert())
  const lift = envelope(.06, .841, relative.y)
  const axle = vec(mix(-relative.z, 1, lift), 0, relative.x * (1 - lift))
  if (axle.lengthSq() < .000001) axle.x = 1
  const roll = new Quaternion().setFromAxisAngle(axle.normalize(), Math.acos(clamp(-relative.y, -1, 1)))
  const direction = vec(0, -1, 0).applyQuaternion(roll)
  roll.premultiply(new Quaternion().setFromUnitVectors(direction, relative))
  roll.multiply(angles(0, 0, -side * bindArm)).premultiply(chest.rotation)
  arm.absolute(roll)
  fore.absolute(new Quaternion().setFromUnitVectors(humerus, radius).multiply(roll))
  return lift
}

/** Rest-frame palm orientation. The fingers extend along -Y and flex toward
 * the thumb. Specifying a surface normal keeps the palm on the bar or lip. */
function gripFrame(side: number, fingers: Vector3, pressure: Vector3) {
  const y = fingers.normalize().negate()
  const z = pressure.multiplyScalar(-side).cross(y).normalize()
  const x = y.clone().cross(z)
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z))
    .multiply(angles(0, 0, -side * bindArm))
}

class Spring {
  value = 0
  velocity = 0
  follow(goal: number, frequency: number, dt: number) {
    const shift = this.value - goal
    const drift = this.velocity + shift * frequency
    const decay = exp(-frequency * dt)
    this.value = goal + (shift + drift * dt) * decay
    this.velocity = (this.velocity - frequency * drift * dt) * decay
    return this.value
  }
}

type Step = {
  ankle: Vector3; pitch: number; toe: number; yaw: number; roll: number; pole: Vector3
  contactRotation?: Quaternion
}
type Sample = ReturnType<Motion['sample']>
type Grip = {
  target: Vector3; rotation: Quaternion; amount: number; weight: number
  inset: number; span: number; thumb?: Vector3
}

export class Motion {
  private readonly bones: Record<string, Joint> = Object.create(null)
  private readonly inverse = new Matrix4()
  private readonly face: SkinnedMesh[]
  private readonly bend = new Spring()
  private readonly sway = new Spring()
  private readonly cloth = new Spring()
  private readonly weights: Record<RiderState, number> = {
    idle: 1, move: 0, jump: 0, fall: 0, land: 0, balance: 0, hang: 0, swing: 0,
    climb: 0, pull: 0, slide: 0, recover: 0, win: 0, exhausted: 0, crouch: 0,
    brace: 0, dagger: 0, rope: 0,
  }
  private time: number
  private stride = .18
  private nextFoot = 0
  private onPosts = false
  private sampledStride = this.stride
  get stridePhase() {
    return ((this.sampledStride / tau) % 1 + 1) % 1
  }
  private climbCycle = 0
  private speed = 0
  private lean = 0
  private previous: RiderState = 'idle'
  private age = 0
  private jumpSide = 1
  private swingAngle = 0
  private pullAge = 0
  private landingAge = 0
  private breathClock = 0
  private grips: (Grip | undefined)[] = []
  constructor(private readonly group: Group, skeleton: Skeleton, parts: SkinnedMesh[], private readonly index: number) {
    for (const bone of skeleton.bones) {
      this.bones[bone.name] = new Joint(bone, bone.parent instanceof Bone ? this.bones[bone.parent.name] : undefined)
    }
    this.face = parts.filter(p => !!p.morphTargetInfluences)
    this.time = index * 1.381
    this.breathClock = this.time * 2.2
  }
  private local(point: Contact) {
    return vec(point.x, point.y, point.z).applyMatrix4(this.inverse)
  }

  sample(dt: number, pose: RiderPose) {
    const state = pose.state ?? 'idle'
    const w = this.weights
    const change = state !== this.previous
    this.age = change ? 0 : this.age + dt
    if (change && state === 'jump') this.jumpSide = cos(this.stride) > 0 ? -1 : 1
    this.previous = state
    this.time += dt
    const t = this.time
    const approach = pose.support?.deck.id === 'spinBase'
    if (pose.leftHand || pose.rightHand || pose.leftFoot || pose.rightFoot || movingFloor(pose.support) || approach) {
      this.group.updateWorldMatrix(true, false)
      this.inverse.copy(this.group.matrixWorld).invert()
    }
    const rate = state === 'land' ? 33 : heldPoses.has(state) ? 27 : state === 'win' ? 3.9 : 17
    for (const key of Object.keys(w) as RiderState[]) {
      if (key === state || w[key]) {
        w[key] = damp(w[key], key === state ? 1 : 0, rate, dt)
        if (key !== state && w[key] < .0001) w[key] = 0
      }
    }
    const moving = ['move', 'balance', 'crouch', 'land', 'recover'].includes(state)
    this.speed = damp(this.speed, moving ? abs(pose.speed ?? 0) : 0, 18, dt)
    this.lean = damp(this.lean, clamp(pose.balance ?? 0, -1, 1), 11, dt)
    const walk = envelope(.045, 1.17, this.speed)
    const run = envelope(1.52, 3.86, this.speed)
    const sprint = envelope(4.23, 7.13, this.speed)
    let cadence = .69 + .265 * min(2, this.speed) + .091 * max(0, this.speed - 2) + .223 * run
    // Find a leading foot on the run-up. Waiting until the hips cross the
    // first axle can pull a trailing boot off the flat deck in one frame.
    const post = approach ? firstPost : pose.support?.deck.form === 'post' ? pose.support.deck : undefined
    const lead = approach ? envelope(-1.85, -.65, this.group.matrixWorld.elements[14] - zAt(firstPost.row, firstPost.a)) : 1
    const crossing = post && pose.phase == null ? lead * envelope(4.37, 5.72, this.speed)
      * envelope(.67, .92, -this.group.matrixWorld.elements[10]) : 0
    cadence = mix(cadence, this.speed / (2 * POST_GAP), crossing)
    this.stride = (this.stride + dt * tau * cadence * envelope(.035, .23, this.speed)) % tau
    if (post && crossing > 0) {
      const centre = zAt(post.row, (post.a + post.b) / 2)
      const target = ((this.group.matrixWorld.elements[14] - centre) / POST_GAP + post.n!) * Math.PI + .664
      if (!this.onPosts) this.nextFoot = Math.round((this.stride - target) / Math.PI) * Math.PI
      const err = target + this.nextFoot - this.stride
      this.stride = (this.stride + tau + Math.atan2(sin(err), cos(err)) * crossing * (1-exp(-14*dt))) % tau
    }
    this.onPosts = crossing > 0
    const stride = this.sampledStride = pose.phase ?? this.stride
    const phase = stride - .60
    const lean = this.lean * (w.balance + w.recover)
    const fatigue = max(1 - clamp(pose.stamina ?? 1), w.exhausted)
    const gripStress = 1 - clamp(pose.grip ?? 1)
    this.breathClock += dt * (2.1 + 2.3 * fatigue + 1.6 * run)
    const breathe = sin(this.breathClock) * (.004 + fatigue * .010 + run * .003)
    const vy = clamp(pose.vertical ?? 0, -18, 10)
    const flight = pose.vertical == null ? .42 : clamp((6.9 - vy) / 13.8)
    const tuck = sin(Math.PI * flight) ** .81
    this.climbCycle += dt * (pose.vertical == null ? 3.4 : vy * 4.8)
    const inputL = pose.leftHand ? this.local(pose.leftHand) : undefined
    const inputR = pose.rightHand ? this.local(pose.rightHand) : undefined
    // The lifeline hand placements already encode climb phase. Match the
    // opposite boot to the rising hand even when a catch interrupts a gait.
    const climbing = pose.phase ?? (state === 'rope' && inputL && inputR
      ? Math.asin(clamp((inputL.y - inputR.y) / .72, -1, 1)) : this.climbCycle)
    const bar = inputL && inputR ? inputL.clone().lerp(inputR, .5) : vec(0, 2.013, 0)
    const receivedAngle = pose.swing ?? Math.atan2(bar.z, max(bar.y, .1))
    this.swingAngle = damp(this.swingAngle, state === 'swing' ? clamp(receivedAngle, -1.29, 1.29) : 0, 20, dt)
    const swing = this.swingAngle
    const grounded = w.idle + w.move + w.balance + w.recover + w.land + w.crouch + w.win + w.exhausted
    const slope = clamp(pose.slope ?? 0, -1.16, halfPi) * (grounded + w.slide)
    if (state === 'pull') this.pullAge = clamp(pose.progress ?? this.age / .76)
    if (state === 'land' || state === 'recover') this.landingAge = clamp(pose.progress ?? this.age / .38)
    else this.landingAge += dt / .38
    const pull = this.pullAge
    const land = w.land * (1 - envelope(.18, .98, this.landingAge))
    const stumble = w.recover * (1 - envelope(.07, .89, this.landingAge))
    const press = envelope(.2, .61, pull) * (1 - envelope(.68, 1, pull))
    const relief = w.win * (1 - envelope(.17, 1.62, this.age))
    const wind = clamp(pose.wind ?? .36)
    return {
      portrait: pose.portrait && state === 'idle' ? postures[this.index] : undefined,
      t, w, state, vy, walk, run, sprint, cadence, stride, phase, lean, fatigue, gripStress,
      breathe, tuck, flight, climbing, inputL, inputR, bar, swing, slope, pull, land, stumble,
      press, relief, wind, arc: pose.ramp, grounded, lateral: clamp(pose.strafe ?? 0, -1, 1),
    }
  }

  private step(side: number, pose: RiderPose, c: Sample): Step {
    const { w, t, stride, walk, run, sprint, slope, lateral, land, tuck, swing, bar, pull, climbing } = c
    const u = (stride / tau + (side > 0 ? .5 : 0) + 100) % 1
    const duty = min(mix(.598, .32, run) - .06 * sprint,
      (.75 + .147 * run + .055 * sprint) * c.cadence / max(this.speed, .01))
    const toeClearance = abs(this.bones.UpperR.bind.x) > .138 ? .219 : .210
    const span = this.speed * duty / c.cadence
    const push = clamp(u / duty)
    const air = clamp((u - duty) / (1 - duty))
    const lift = sin(Math.PI * air)
    const toeOff = envelope(.426, 1, push) * (1 - envelope(.139, .612, air))
    let z = span * (push - mix(.462, .383, run) - envelope(0, 1, air))
    z += span * (.093 + .071 * run) * sin(air * tau)
    const pitch = walk * (.115 * (1 - envelope(.02, .23, push) + envelope(.69, 1, air)) - (.38 + .64 * run) * toeOff)
    const h = lift * (.056 + .226 * run + .051 * sprint) * (1.35 - .68 * air) * walk
    const width = mix(.116 - .045 * walk, .054, w.balance)
    const x = side * (width + land * .023 + w.crouch * .045) - lateral * z
    z *= 1 - .65 * abs(lateral)
    z += side * .046 * w.idle
    // A rolling foot pivots around the ball. As the heel rises the ankle
    // travels forward, leaving the toes planted through the push.
    z -= .094 * max(0, -sin(pitch)) + .121 * (1 - cos(pitch))
    const floor = surface(c.arc, slope, x, z)
    const rollUp = max(0, -sin(pitch)) * .134 + max(0, sin(pitch)) * .058
    const ankle = floor.point.addScaledVector(normalAt(floor.angle), h + boot + rollUp + (c.arc ? .003 : 0))
    const result: Step = {
      ankle, pitch: pitch + floor.angle, toe: .47 * toeOff * walk, yaw: -side * (.127 - walk * .063),
      roll: 0, pole: vec(side * .152, sin(slope), -cos(slope)),
    }
    if (pose.support && movingFloor(pose.support) && c.grounded > .001) {
      const target = settleBoot(pose.support, this.group.matrixWorld, this.inverse,
        x, z, result.yaw, pitch, h + boot + rollUp, envelope(.003, .136, h))
      ankle.copy(target.ankle)
      result.contactRotation = target.rotation
    }
    function aim(amount: number, target: Vector3, pitch: number, roll = 0, outward = .14, yaw = -.06 * side) {
      if (amount < .0001) return
      ankle.lerp(target, amount)
      result.pitch = mix(result.pitch, pitch, amount)
      result.roll = mix(result.roll, roll, amount)
      result.yaw = mix(result.yaw, yaw, amount)
      result.toe *= 1 - amount
      result.pole.x = mix(result.pole.x, side * outward, amount)
    }
    const lead = side === this.jumpSide
    if (w.jump) {
      const pitchForward = -.08 + .17 * envelope(.47, .94, c.flight)
      aim(w.jump, vec(side * (.101 + .043 * tuck), boot + (lead ? .288 : .203) * tuck,
        (lead ? -.284 : .339) * (.42 + .58 * tuck)), lead ? pitchForward : -.29 - .61 * tuck, 0, .24)
    }
    if (w.fall) aim(w.fall, vec(side * (.20 + .051 * sin(4.67 * t + side)), .141 + .125 * (1 + side * sin(5.44 * t)),
      side * .29 * cos(t * 4.7)), -.54 - .17 * sin(t * 3 + side), .16 * side, .36)
    if (c.stumble) aim(c.stumble, vec(side * .194, boot, side * .217), 0, 0, .27)
    if (w.hang) aim(w.hang, vec(side * .136, side === 1 ? .182 : .124, -.134 + .008 * sin(t * 2 + side)), -.39 + .078 * side, 0, .81)
    if (w.swing) {
      const knee = clamp(.14 + .18 * c.gripStress + .1 * cos(t * 3.2 + side))
      const off = vec(side * .106, -1.889 + knee * .45, -.16 * swing + .096 * side + .062 * sin(t * 5))
        .applyAxisAngle(vec(1, 0, 0), swing)
      aim(w.swing, bar.clone().add(off), swing - .49, 0, .18)
    }
    if (w.climb || w.rope || w.dagger) {
      const hook = .5 + .5 * side * sin(climbing)
      const high = .148 + .381 * hook
      const cord = c.state === 'rope' && c.inputL && c.inputR ? bar.z : -.27
      const pinch = (toeClearance > .21 ? .115 : .111) + .006 * hook
      aim(w.rope, vec(side * pinch, high, cord + .116 - .037 * hook), -.41, side * .071, .61, .083 * side)
      aim(w.climb, vec(side * .156, high + .018, -.159 - .039 * hook), -.22, 0, .54)
      if (w.dagger && c.arc) {
        const pad = (side < 0 ? .208 : -.048 + .103 * envelope(1.24, 1.56, rampAngle(c.arc, 0)))
          + .132 * envelope(1.67, .945, c.inputR?.y ?? 1.67)
        const angle = rampAngle(c.arc, pad)
        const point = vec(side * .174, pad, rampZ(c.arc, pad)).addScaledVector(normalAt(angle), toeClearance)
        aim(w.dagger, point, angle - 1.16, 0, .94, 0)
        result.pole.lerp(vec(side * .94, .17, -.409), w.dagger)
      } else aim(w.dagger, vec(side * .149, side > 0 ? .154 : .479, -.146), -.34, side * .053, .59)
    }
    if (w.brace) {
      const high = .5 + .5 * side * sin(climbing)
      aim(w.brace, vec(side * .573, .20 + .34 * high, -.24), 0, side * Math.PI * .5, .147, 0)
    }
    if (w.pull) {
      const step = mantleStep(side, pull)
      // The toe finds the lip first, then the sole takes the weight while
      // the trailing leg folds forward. Keep the planted foot on the stone.
      if (side < 0) {
        const y = 1.98 * (1 - envelope(0, 1, pull * 1.17)) - .082 * sin(pull * Math.PI)
        step.ankle.y = mix(step.ankle.y, y + boot, envelope(.553, .64, pull))
        step.ankle.y += .022 * envelope(.51, .58, pull) * (1 - envelope(.586, .64, pull))
      } else step.ankle.y += .028 * envelope(.74, .82, pull) * (1 - envelope(.845, .945, pull))
      const pitch = side < 0 ? -.44 * (1 - envelope(.267, .56, pull))
        : (-.317 - .694 * envelope(.189, .684, pull)) * (1 - envelope(.721, 1, pull))
      aim(w.pull, step.ankle, pitch)
      result.pole.lerp(step.pole, w.pull)
    }
    if (w.slide) {
      const board = surface(c.arc, slope, side * .187, side < 0 ? .076 : .241)
      const contact = board.point.addScaledVector(normalAt(board.angle), toeClearance)
      aim(w.slide, contact, board.angle - 1.16, 0, 1.16, 0)
      const pole = along(board.angle).multiplyScalar(.54).addScaledVector(normalAt(board.angle), -.30)
      result.pole.lerp(pole.setX(side * 1.16), w.slide)
    }
    // The boots cannot swing through the face as the hands take the load.
    if ((c.state === 'hang' || c.state === 'pull' && pull < .14) && c.inputL && c.inputR) {
      const clear = toeClearance + .009 + (c.arc ? .029 : 0)
      ankle.z = max(ankle.z, bar.z + clear)
      result.pole.x = side * max(abs(result.pole.x), 1.16 + (1-envelope(.22,.98,bar.y)) * 1.45)
    }
    const goal = side === 1 ? pose.rightFoot : pose.leftFoot
    if (goal) {
      ankle.copy(this.local(goal))
      if (c.state === 'brace') {
        // The chimney sends boot centres 82 mm inside either wall.
        ankle.x -= side * .004
        result.roll = side * Math.PI * .5
        result.pitch = result.toe = result.yaw = 0
      } else ankle.add(vec(0, boot, 0).applyQuaternion(angles(result.pitch, result.yaw, result.roll)))
    }
    return result
  }

  private torso(c: Sample, feet: Step[]) {
    const { t, w, walk, run, sprint, phase, stride, lean, fatigue, breathe, land, pull, press, relief, swing, bar } = c
    const b = this.bones
    const yaw = -.108 * cos(phase) * walk + .051 * sin(c.climbing) * (w.climb + w.rope + w.brace)
    let sway = sin(stride + .45) * .029 * walk * (1 - run * .47)
    sway += lean * .046 + c.stumble * .095 * sin(4.2 * t) + .038 * w.pull * press
    sway += (.007 * sin(.97 * t) + .006 * sin(.38 * t)) * w.idle + .026 * w.win
    const bob = mix(.894 - .022 * cos((stride - .24) * 2),
      .874 - .042 * cos(phase * 2), run)
    let hipHeight = mix(.934, bob, walk)
    hipHeight += breathe * .38 - land * .205 - w.crouch * .358 - w.jump * .024 - c.stumble * .159
    const knifePull = w.dagger * envelope(1.67, .945, c.inputR?.y ?? 1.67)
    hipHeight -= w.exhausted * .067 + relief * .065 + w.brace * .143 + .124 * knifePull + .023 * w.dagger
    hipHeight -= (.435 + .095 * envelope(.45, .632, pull)) * press * w.pull
      + .023 * w.hang + .057 * w.dagger
    const off = .005 + .069 * land + .127 * w.crouch + .035 * w.exhausted
      + .159 * w.pull * envelope(.18, .45, pull) * (1 - envelope(.52, .72, pull))
    // For a planted stride the foot remains on its contact plane and the
    // pelvis yields first. The toes roll off the surface at the end of stance.
    const planted = c.grounded
    const incline = c.slope * (.37 + .291 * envelope(.38, 1.4, c.slope)) * planted
    const ct = cos(incline), st = sin(incline)
    hipHeight -= .139 * envelope(.38, 1.42, c.slope) * planted
    for (const [i, foot] of feet.entries()) {
      if (planted < .01) break
      const dx = foot.ankle.x - sway - sides[i] * .094
      const dz = foot.ankle.z * ct - foot.ankle.y * st - off + sides[i] * .094 * sin(yaw)
      const reachY = sqrt(max(.26, .848 ** 2 - dx ** 2 - dz ** 2))
      hipHeight = mix(hipHeight, min(hipHeight, foot.ankle.y * ct + foot.ankle.z * st + reachY), planted)
    }
    const pelvis = b.Pelvis
    pelvis.bone.position.set(sway, hipHeight * ct - off * st, off * ct + hipHeight * st)
    // The side ropes, rescue lines and trailing ropes hang at different
    // offsets. Keep enough room between the cord and the upper chest.
    if (c.state === 'rope' && c.inputL && c.inputR) pelvis.bone.position.z += max(0, bar.z + .255)
    // For a knee-height catch, fold into a crouch as the hands reach the lip.
    const catchWeight = c.state === 'hang' && c.inputL && c.inputR ? envelope(-.013, .059, this.age) : 0
    if (c.state === 'hang' && c.inputL && c.inputR) {
      const low = clamp(1.03 - bar.y, 0, .394) * catchWeight
      pelvis.bone.position.y += max(0,bar.y-2.085) - low
      pelvis.bone.position.z += max(0,bar.z+.34) * .85
    }
    if (w.dagger && c.arc && c.inputR) {
      const wall = rampZ(c.arc, hipHeight)
      const approach = max(wall + .243, min(.04, c.inputR.z + .598))
      pelvis.bone.position.z = mix(pelvis.bone.position.z, approach, w.dagger)
    }
    if (w.slide) {
      const slide = normalAt(c.slope).multiplyScalar(.342).addScaledVector(along(c.slope), .509)
      pelvis.bone.position.lerp(slide, w.slide)
    }
    if (w.swing) {
      const fromHands = vec(0, -1.047, -.014).applyAxisAngle(vec(1, 0, 0), swing)
      pelvis.bone.position.lerp(bar.clone().add(fromHands), w.swing)
    }
    pelvis.local(-.034 * run + swing * w.swing + (c.slope - halfPi) * .823 * w.slide,
      yaw + .075 * w.pull * press, -.038 * walk * sin(phase) - lean * .065 + .018 * sin(t) * w.idle)
    const ascent = w.hang + w.climb + w.brace + w.rope + w.dagger
    const hardWork = w.exhausted + .7 * relief
    const forward = catchWeight * 1.239 * (1 - envelope(.165, 1.05, bar.y)) + .022 * w.idle + .108 * run + .106 * sprint + .189 * w.jump + .279 * land + .657 * w.crouch
      + .096 * fatigue + .521 * hardWork + .323 * c.stumble + .54 * press * w.pull
      + .088 * ascent + .162 * w.slide - .016 * w.win - .266 * c.slope * walk
    const twist = .066 * sin(c.climbing) * (w.climb + w.rope + w.brace)
    const quake = (.002 + c.gripStress * .014) * sin(t * 24.3) * ascent
    b.Spine.local(-forward * .46 + breathe + quake, -yaw * .91 - twist, -.14 * lean + .055 * w.fall * sin(4.7 * t))
    b.Chest.local(-forward * .67 + breathe * 1.61 + quake, -yaw * 1.48 - twist + .010 * cos(t * 1.22),
      -.13 * lean + .027 * w.balance * sin(t * 3.4) + .10 * w.pull * press)
    const lookUp = (.038 + .026 * cos(.51 * t)) * w.idle + .213 * ascent + .134 * w.swing - .27 * w.fall + .12 * w.win - relief * .24
    b.Neck.bone.position.y = b.Neck.bind.y - (c.portrait?.drawIn ?? 0)
    if (c.portrait) {
      const [heading, pitch, tilt] = portraitFrames[this.index]
      const orient = angles(pitch + .009 * sin(t * .85), heading - c.portrait.turn + .015 * sin(t * .74),
        tilt + .006 * sin(.59 * t))
      // Distribute the turn across the cervical joints. The head stays
      // steady as the chest rises and the shoulders follow the breath.
      b.Neck.absolute(b.Chest.rotation.clone().slerp(orient, .38))
      b.Head.absolute(orient)
    } else {
      b.Neck.local(forward * .39 - .022 + .012 * cos(t) + lookUp * .4, .022 * sin(t * .82), .07 * lean)
      b.Head.local(forward * .36 + .018 * sin(t * .85) + lookUp * .6,
        yaw * .62 + .054 * sin(t * .74), .066 * lean + .011 * sin(.59 * t))
    }
  }

  private contact(side: number, c: Sample): Grip | undefined {
    const { state, pull, climbing } = c
    let target = side === 1 ? c.inputR : c.inputL
    const arm = side > 0 ? c.portrait?.right : c.portrait?.left
    if (!target && arm) {
      const point = vec(...arm.wrist)
      point.y += c.breathe * 1.2
      return {target:point,rotation:gripFrame(side,vec(...arm.fingers),vec(...arm.palm)),
        amount:arm.curl,weight:1,span:0,inset:0,thumb:arm.thumb ? vec(...arm.thumb) : undefined}
    }
    if (!target && !heldPoses.has(state)) return
    let rotation: Quaternion
    let amount = .86
    const broad = abs(this.bones.UpperR.bind.x) > .138
    let inset = broad ? .030 : .027
    let span = broad ? .093 : .086
    let thumb: Vector3 | undefined
    if (state === 'swing') {
      target ??= vec(side * .216, 2.013, 0)
      rotation = gripFrame(side, vec(0, cos(c.swing), sin(c.swing)), vec(0, sin(c.swing), -cos(c.swing)))
      // The target goes through the centre of the horizontal grip. The
      // palm lands on the near side with the thumb opposing the fingers.
      inset = broad ? .066 : .062
      span = broad ? .082 : .071
      amount = broad ? .20 : .28
      thumb = broad ? vec(.779, .035, -.456) : vec(.078, .028, -1.142)
    } else if (state === 'rope') {
      target ??= vec(0, 1.60 - .36 * side * sin(climbing), -.27)
      rotation = gripFrame(side, vec(0, .084, -1), vec(-side, 0, 0))
      inset = broad ? .074 : .071
      span = broad ? .073 : .066
      amount = broad ? .245 : .323
      thumb = broad ? vec(-.238, .264, -1.417) : vec(.022, .342, -1.411)
    } else if (state === 'brace') {
      target ??= vec(side * .655, 1.34 - .155 * side * sin(climbing), -.135)
      rotation = gripFrame(side, vec(0, .91, -.43), vec(side, 0, 0))
      inset = broad ? .044 : .039
      amount = broad ? -.174 : -.259
      thumb = vec(.35, -.28, .38)
    } else if (state === 'slide' || (state === 'dagger' && side < 0 && target && c.arc)) {
      const board = surface(c.arc, c.slope, side * .348, -1.076 - .097 * side - .042 * sin(c.t * 4.5 + side))
      target ??= board.point
      const angle = state === 'dagger' && c.arc ? rampAngle(c.arc, target.y) : board.angle
      if (state === 'dagger') target.z = rampZ(c.arc!, target.y)
      rotation = gripFrame(side, along(angle), normalAt(angle).negate())
      inset = broad ? .044 : .039
      amount = broad ? -.174 : -.259
      thumb = vec(.35, -.28, .38)
    } else if (state === 'dagger' && side > 0) {
      target ??= vec(.18, 1.870, -.227)
      rotation = angles(0, 0, Math.PI - bindArm)
      inset = .041
      span = .086
      amount = .99
    } else if (state === 'climb' || state === 'dagger') {
      target ??= vec(side * .19, 1.604 - .304 * side * sin(climbing), -.313)
      rotation = gripFrame(side, vec(0, 1, -.12), vec(0, 0, -1))
      amount = .48
    } else {
      const lip = state === 'pull' ? pull : 0
      if (!target && lip > .63) return
      const surfaceY = 1.98 * (1 - envelope(0, 1, 1.17 * lip)) - .082 * sin(lip * Math.PI)
      target ??= vec(side * .265, surfaceY + .012, -.34 + .82 * envelope(.31, 1, lip))
      const wrist = envelope(.096, .392, lip)
      rotation = gripFrame(side, vec(0, .83 * (1 - wrist), -.55 - .45 * wrist), vec(0, -.39 - wrist, -.69))
      inset = (broad ? .020 : .018) - .0027 * wrist
      span = (broad ? .094 : .089) - .004 * wrist
      amount = broad ? .376 - .37 * wrist - .18 * wrist ** 2 : .424 - .46 * wrist - .223 * wrist ** 2
      thumb = broad ? vec(.305, -.313, .418) : vec(.385, -.322, .406)
    }
    return { target, rotation, amount, inset, span, thumb, weight: 1 }
  }

  private arms(side: number, c: Sample, dt: number) {
    const b = this.bones, key = sideLabel(side)
    const { t, w, run, walk, phase, lean, breathe, land, pull, relief } = c
    const oscillation = cos(phase + .47 * run) * -side
    const arm = b['Upper' + key], fore = b['Fore' + key], hand = b['Palm' + key]
    const clavicle = b['Shoulder' + key]
    const index = side === 1 ? 1 : 0
    const next = this.contact(side, c)
    let contact = next
    // Ease out of a reach after takeoff or a mantle. A real catch is
    // immediate so the hands cannot lag behind a moving obstacle.
    if (!next && this.grips[index]) {
      const old = this.grips[index]!
      old.weight *= exp((c.state === 'pull' ? -17 : -25) * dt)
      if (old.weight > .025) contact = old
    }
    this.grips[index] = c.portrait ? undefined : contact
    const lock = contact?.weight ?? 0
    const high = contact ? envelope(1.33, 1.926, contact.target.y) * lock : 0
    const forward = contact ? envelope(-.066, -.32, contact.target.z) * lock : 0
    clavicle.bone.position.copy(clavicle.bind)
    const breath = breathe * 5.4 + .012 * side * sin(.69 * t)
    const shrug = c.portrait?.shoulders?.[index] ?? 0
    clavicle.local(0, side * (.049 + .094 * oscillation * walk + .206 * forward),
      side * (-.045 + shrug + .134 * w.balance + .452 * high + .185 * w.fall + breath * w.idle))
    const origin = arm.origin()
    // Keep the gauntlet off the sword belt. The broader cut has room for
    // the knuckles to relax closer to the thigh without catching a buckle.
    const clearance = .102 - (.012 * envelope(.128, .146, abs(arm.bind.x)))
    const ease = w.idle * (.025 * side + .019 * sin(.926 * t + side))
    const a = -.125 + ease - walk * (.28 + .55 * run) * oscillation - .147 * run
    const f = a + .293 + run * (.888 + .363 * envelope(.12, .90, -oscillation)) + .11 * walk + breathe * 2
    const wrist = origin.clone().add(vec(
      side * (clearance + .008 * run), -.302 * cos(a) - .260 * cos(f), -.302 * sin(a) - .260 * sin(f)))
    const pole = vec(side * (.45 + .15 * run), -.26, 1)
    if (w.balance) {
      const tilt = -.127 - lean * side * .264 + .078 * sin(phase + side) + .045 * sin(4.2 * t + side)
      wrist.lerp(origin.clone().add(vec(side * (.484 + .023 * oscillation), tilt, -.091 + .127 * side * cos(phase))), w.balance)
      pole.lerp(vec(side * .56, -.37, .55), w.balance)
    }
    if (w.jump) {
      const leading = side !== this.jumpSide
      const reachUp = c.tuck * (1 - envelope(.58, .96, c.flight))
      wrist.lerp(origin.clone().add(vec(side * (.228 + .157 * (1 - reachUp)),
        leading ? -.17 + .449 * reachUp : -.213 + .095 * reachUp, leading ? -.346 : .319)), w.jump)
      pole.lerp(vec(side * .834, -.81, .161), w.jump)
    }
    if (w.fall) wrist.lerp(origin.clone().add(vec(side * (.313 + .086 * sin(4.5 * t)), .364 + .137 * sin(t * 5.2 + side), .182 * side)), w.fall)
    if (land) wrist.lerp(origin.clone().add(vec(side * .187, -.351, -.332)), land)
    if (c.stumble) wrist.lerp(origin.clone().add(vec(side * .35, -.322, -.244 + .18 * side)), c.stumble)
    if (w.crouch) wrist.lerp(vec(side * .241, .557 + .086 * oscillation, -.279 - .137 * oscillation), w.crouch)
    if (w.slide) wrist.lerp(vec(side * .272, side > 0 ? .162 : .411, side > 0 ? .185 : -.138), w.slide)
    if (w.pull) wrist.lerp(origin.clone().add(vec(side * .198, -.266, -.245 + .108 * side)), w.pull * envelope(.547, .688, pull) * (1 - envelope(.78, 1, pull)))
    if (w.exhausted || relief) wrist.lerp(vec(side * .164, .624, -.199), w.exhausted + relief)
    let grip = (c.portrait?.curl ?? .207) + .614 * run + .029 * sin(t + side) * w.idle
    if (contact) {
      const palm = vec(-side * contact.inset, -contact.span, .002)
        .applyQuaternion(angles(0, 0, side * bindArm)).applyQuaternion(contact.rotation)
      const goal = contact.target.clone().sub(palm)
      wrist.lerp(goal, lock)
      // Scapulae slide around the ribcage at full reach. Move the shoulder
      // girdle a few centimetres before asking the elbow to straighten.
      const line = wrist.clone().sub(origin)
      const advance = clamp(line.length() - .562, 0, .067)
      if (advance > 0) {
        const move = line.normalize().multiplyScalar(advance).applyQuaternion(b.Chest.rotation.clone().invert())
        clavicle.bone.position.add(move)
        clavicle.origin()
      }
      const rest = side > 0 ? c.portrait?.right : c.portrait?.left
      const elbow = rest ? vec(...rest.elbow) : c.state === 'rope' ? vec(side * 1.15, -.42, -.67) : vec(side * .884, -.318, .49)
      pole.lerp(elbow, lock)
      grip = mix(grip, contact.amount, lock)
    }
    reach(arm, fore, hand, wrist, pole)
    const lift = sleeve(arm, fore, hand, b.Chest, side)
    const neutral = fore.rotation.clone().multiply(angles(.042, -side * (.07 + .18 * run), (.09 * w.idle - .03) * side))
    if (contact && lock > 0) {
      const q = neutral.slerp(contact.rotation, lock)
      // Share axial twist with the vambrace, so the wrist stays full when
      // pronating to catch the bar or turning a palm over a ledge.
      const axis = hand.bind.clone().normalize().applyQuaternion(fore.rotation)
      const delta = q.clone().multiply(fore.rotation.clone().invert())
      const projection = delta.x * axis.x + delta.y * axis.y + delta.z * axis.z
      const turn = 2 * Math.atan2(projection * Math.sign(delta.w), abs(delta.w))
      const rotation = new Quaternion().setFromAxisAngle(axis, .44 * turn).multiply(fore.rotation)
      fore.absolute(rotation)
      hand.absolute(q)
    } else hand.absolute(neutral)
    // Intermediate pivots keep the deltoid and elbow round under flexion.
    // The scales ride separately so their rigid edges can slide past one
    // another as the rider reaches up.
    b['Yoke' + key].absolute(clavicle.rotation.clone().slerp(arm.rotation, .49 + .51 * lift))
    b['Scale' + key].absolute(clavicle.rotation.clone().slerp(arm.rotation, .785 + .215 * lift))
    b['Elbow' + key].absolute(arm.rotation.clone().slerp(fore.rotation, .50))
    b['Cuff' + key].absolute(fore.rotation.clone().slerp(hand.rotation, .50))
    b['Fingers' + key].local(0, 0, -.91 * side * grip)
    b['Tips' + key].local(0, 0, -1.20 * side * grip)
    const thumb = vec(-grip * .28, grip * .21, -.54 * grip)
    if (contact?.thumb) thumb.lerp(contact.thumb, lock)
    b['Thumb' + key].local(thumb.x, side * thumb.y, side * thumb.z)
  }

  private secondary(c: Sample, dt: number) {
    const b = this.bones
    const { w, t, run, wind, phase, stride, walk, vy } = c
    // Critically damped filters add inertia without tying the simulation to
    // the rendering frame rate. Braid motion trails the scarf by a beat.
    const trail = this.bend.follow(.17 * run + .075 * wind + .032 * max(0, -vy), 8, dt)
    const sway = this.sway.follow(c.lean * .37 + c.lateral * .49 + .16 * wind * sin(t * 1.7), 8.5, dt)
    const flag = this.cloth.follow(.84 * run + .21 * wind + .043 * max(0, -vy), 11, dt)
    for (let i = 0; i < 5; i++) {
      const swish = sin(stride - i * .72) * walk * .079
      b['Tail' + i].local(-.22 * trail + .018 * sin(t * 2.4 - i * .85), .006 * cos(t * 3.6 - i), swish - .22 * sway)
    }
    for (let i = 0; i < 4; i++) {
      const flutter = sin(t * 5.41 - i * 1.37) * (.036 + .044 * run)
      b['Scarf' + i].local(-flag * .228 + flutter, flutter * .87, .055 * wind + .049 * sin(t * 4 - i * .8))
    }
    for (const side of sides) {
      b['Skirt' + sideLabel(side)].local(-.024 - .08 * run + .042 * sin(phase + side), side * .019, 0)
    }
    // The upper lid sweeps down quickly, rests, then opens more slowly.
    // Vary the cadence so the line of cadets does not blink in unison.
    const blinkPhase = (t * (.84 + .047 * sin(this.index * 3.71)) + .071 * sin(t * .41)) % 3.3
    const blink = envelope(1.649, 1.718, blinkPhase) * (1 - envelope(1.729, 1.852, blinkPhase))
    for (const mesh of this.face) {
      const ids = mesh.morphTargetDictionary!
      const weight = mesh.morphTargetInfluences!
      if (ids.Blink != null) weight[ids.Blink] = mix(c.portrait?.squint ?? 0, 1, blink)
      if (ids.Portrait != null) weight[ids.Portrait] = c.portrait ? 1 : 0
      if (ids.Glance != null) weight[ids.Glance] = c.portrait ? .086 * Math.tanh(6 * sin(t * .98)) : (.44 * Math.tanh(5 * sin(1.13 * t + .7))
        + .19 * Math.tanh(8 * cos(2.03 * t))) * w.idle - .23 * c.lean
      if (ids.Look != null) weight[ids.Look] = c.portrait ? .055 * sin(t * .91) : .23 * sin(.65 * t) * w.idle
        + .57 * (w.hang + w.rope + w.climb + w.dagger) - .42 * (walk + w.jump)
      if (ids.Breathe != null) weight[ids.Breathe] = min(1, .14 + c.fatigue * .71 + run * .27) * (.62 + .38 * cos(this.breathClock))
      if (ids.Smile != null) weight[ids.Smile] = c.portrait?.smile ?? w.win * (1 - c.relief)
    }
  }

  update(dt: number, pose: RiderPose) {
    const c = this.sample(dt, pose)
    const feet = sides.map(s => this.step(s, pose, c))
    this.torso(c, feet)
    for (const [i, side] of sides.entries()) {
      const key = sideLabel(side)
      const foot = feet[i]
      const end = this.bones['Boot' + key]
      reach(this.bones['Thigh' + key], this.bones['Calf' + key], end, foot.ankle, foot.pole)
      const rotation = angles(foot.pitch, foot.yaw, foot.roll)
      if (foot.contactRotation) rotation.slerp(foot.contactRotation, c.grounded)
      end.absolute(rotation)
      this.bones['Toe' + key].local(foot.toe)
      this.arms(side, c, dt)
    }
    this.secondary(c, dt)
  }
}
