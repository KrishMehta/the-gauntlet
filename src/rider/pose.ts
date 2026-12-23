import type { Surface } from '../sim/course';

/** World-space targets, in metres. The carrier's local forward axis is -Z. */
export interface Contact {
  x: number;
  y: number;
  z: number;
}

export type RiderState =
  | 'idle'
  | 'move'
  | 'jump'
  | 'fall'
  | 'land'
  | 'balance'
  | 'hang'
  | 'swing'
  | 'climb'
  | 'pull'
  | 'slide'
  | 'recover'
  | 'win'
  | 'exhausted'
  | 'crouch'
  | 'brace'
  | 'dagger'
  | 'rope';

export interface RiderPose {
  state?: RiderState;
  /** Use the rider's individual resting stance in the character viewer. */
  portrait?: boolean;
  /** Horizontal speed and signed vertical velocity, in metres per second. */
  speed?: number;
  vertical?: number;
  /** Signed lateral movement and lean. Positive is the rider's right. */
  strafe?: number;
  balance?: number;
  /** 0 to 1, full stamina/grip at 1. */
  stamina?: number;
  grip?: number;
  /** Progress of a non-looping movement, 0 to 1. */
  progress?: number;
  /** Optional override for a looping stride or climb cycle, in radians. */
  phase?: number;
  /** Positive means feet forward, in radians. */
  swing?: number;
  /** Positive for an uphill walking surface, in radians. */
  slope?: number;
  /** The circular ramp's centre relative to the rider, with tangent landings. */
  ramp?: { y: number; z: number; radius: number };
  /** Ground beneath the simulation origin. Lets the soles conform independently. */
  support?: { deck: Surface; time: number };
  wind?: number;
  leftHand?: Contact;
  rightHand?: Contact;
  leftFoot?: Contact;
  rightFoot?: Contact;
}

// Slot numbers also identify the saved rider, recorded ghost, and mesh set.
export const presets = [
  { name: 'Violet Sorrengail', body: 'f' },
  { name: 'Rhiannon Matthias', body: 'f' },
  { name: 'Ridoc Gamlyn', body: 'm' },
  { name: 'Sawyer Henrick', body: 'm' },
  { name: 'Jack Barlowe', body: 'm' },
  { name: 'Dain Aetos', body: 'm' },
  { name: 'Imogen Cardulo', body: 'f' },
  { name: 'Bodhi Durran', body: 'm' },
  { name: 'Xaden Riorson', body: 'm' },
  { name: 'Garrick Tavis', body: 'm' },
  { name: 'Liam Mairi', body: 'm' }
] as const;
export const LIAM = 10;
