import { presets } from '../rider/pose';

/** Colours are sRGB swatches sampled in open shade. The scale, vein and
 * keratin patterns, light, and cast shadows are applied in the renderer. */
const dragon = <N extends string>(
  name: N,
  hide: number,
  plate: number,
  back: number,
  belly: number,
  horn: number,
  tip: number,
  wing: number,
  iris: number,
  claw: number,
  bulk: number,
  scale: number,
  cadence: number
) => ({ name, hide, plate, back, belly, horn, tip, wing, iris, claw, bulk, scale, cadence }) as const;

// bulk controls the build of the animal, scale its size in the landscape.
// cadence is relative to the wingbeat of an adult at cruising speed.
export const dragons = {
  Tairn: dragon(
    'Tairn',
    0x32302e,
    0x464342,
    0x212022,
    0x4f4945,
    0x3e3c3c,
    0x87817c,
    0x393439,
    0xffad1f,
    0x292222,
    1.24,
    1.12,
    0.84
  ),
  Andarna: dragon(
    'Andarna',
    0xe79525,
    0xf9b93c,
    0xab5f11,
    0xffd787,
    0xe29a35,
    0xad6528,
    0xffb73f,
    0xfcb333,
    0xdfaa57,
    0.87,
    0.36,
    1.8
  ),
  Feirge: dragon(
    'Feirge',
    0x485831,
    0x6d783d,
    0x26351a,
    0xb1a973,
    0x3b3d29,
    0xa19261,
    0x788529,
    0xffb63d,
    0x433627,
    0.88,
    0.93,
    1.08
  ),
  Aotrom: dragon(
    'Aotrom',
    0x68411f,
    0x8c5828,
    0x42291b,
    0xb78754,
    0x44291a,
    0x966741,
    0x864a26,
    0xffc35a,
    0x42291e,
    0.99,
    0.98,
    1.04
  ),
  Sliseag: dragon(
    'Sliseag',
    0x7a2114,
    0xa4311f,
    0x451313,
    0xad6f42,
    0x621815,
    0xb8613c,
    0x932315,
    0xffac1d,
    0x412327,
    1.12,
    1.02,
    0.98
  ),
  Deigh: dragon(
    'Deigh',
    0x781519,
    0x982125,
    0x480911,
    0x955744,
    0x45101c,
    0x8f3030,
    0x971015,
    0xff9923,
    0x3e2125,
    1,
    0.99,
    1
  ),
  Baide: dragon(
    'Baide',
    0xba510e,
    0xe57a19,
    0x6c2406,
    0xd19453,
    0x462918,
    0x866143,
    0xd95f10,
    0xffb51c,
    0x331f1f,
    0.97,
    0.94,
    1.11
  ),
  Cath: dragon(
    'Cath',
    0x8b2816,
    0xb23b20,
    0x541407,
    0xbf7947,
    0x391617,
    0x98693d,
    0xa92b16,
    0xffba42,
    0x43201e,
    1.06,
    1,
    0.96
  ),
  Glane: dragon(
    'Glane',
    0xb75314,
    0xdf761f,
    0x8f3309,
    0xd79554,
    0x723414,
    0x573324,
    0xd96c0e,
    0xffbb34,
    0x47302a,
    0.85,
    0.91,
    1.16
  ),
  Cuir: dragon(
    'Cuir',
    0x284a24,
    0x4a6533,
    0x152b1d,
    0x91915d,
    0x2b3422,
    0x85805a,
    0x486324,
    0xffb02c,
    0x342821,
    1.09,
    0.99,
    1
  ),
  Sgaeyl: dragon(
    'Sgaeyl',
    0x172946,
    0x314568,
    0x0d1827,
    0x67758a,
    0x1b2b4b,
    0x63738e,
    0x283554,
    0xffb12e,
    0x1c2433,
    1.04,
    1.04,
    0.94
  ),
  Chradh: dragon(
    'Chradh',
    0x5c3b25,
    0x7b532e,
    0x372318,
    0xb6834a,
    0x47301e,
    0x976942,
    0x864720,
    0xffad38,
    0x34211b,
    1.18,
    1.06,
    0.91
  )
} as const;
export type DragonName = keyof typeof dragons;
export type Dragon = (typeof dragons)[DragonName];
export const flightOrder = Object.values(dragons);

// Use names, not ordinal offsets. Liam is the last unlock in the roster
// but Deigh is sixth in the order of the dragon references.
type Rider = (typeof presets)[number]['name'];
const bonds = {
  'Violet Sorrengail': [dragons.Tairn, dragons.Andarna],
  'Rhiannon Matthias': [dragons.Feirge],
  'Ridoc Gamlyn': [dragons.Aotrom],
  'Sawyer Henrick': [dragons.Sliseag],
  'Liam Mairi': [dragons.Deigh],
  'Jack Barlowe': [dragons.Baide],
  'Dain Aetos': [dragons.Cath],
  'Imogen Cardulo': [dragons.Glane],
  'Bodhi Durran': [dragons.Cuir],
  'Xaden Riorson': [dragons.Sgaeyl],
  'Garrick Tavis': [dragons.Chradh]
} as const satisfies Record<Rider, readonly [Dragon, Dragon?]>;

export function bondFor(preset: number) {
  return bonds[presets[preset].name];
}

export function bondLabel(preset: number) {
  return bondFor(preset)
    .map(d => d.name)
    .join(' & ');
}
