// Relaxed poses for the model viewer. Wrist positions are in rider space,
// relative to planted boots. The animation solver supplies the elbow bend,
// palm orientation and moving shoulder girdle. Obstacle contact takes priority.
type V3 = [number, number, number];

export interface RestingArm {
  wrist: V3;
  elbow: V3;
  fingers: V3;
  palm: V3;
  thumb?: V3;
  curl: number;
}

export interface Posture {
  turn: number;
  /** Vertical neck compression (metres) and left/right clavicle lift (radians). */
  drawIn?: number;
  shoulders?: [number, number];
  left?: RestingArm;
  right?: RestingArm;
  curl?: number;
  squint: number;
  smile?: number;
}

function atBelt(side: number): RestingArm {
  return {
    wrist: [0.151 * side, 1.021, -0.086],
    elbow: [0.7 * side, -0.78, 0.4],
    fingers: [-0.35 * side, -0.64, -0.68],
    palm: [-0.8 * side, 0.02, 0.37],
    curl: 0.26
  };
}

function onStrap(side: number): RestingArm {
  return {
    wrist: [0.096 * side, 1.184, -0.22],
    elbow: [0.91 * side, -1.5, -0.04],
    fingers: [-0.7 * side, 0.67, 0.105],
    palm: [-0.05 * side, -0.17, 0.89],
    curl: 0.43
  };
}

// Each folded pose holds different volumes between the elbows. Set the
// elbow pole separately from the grip so the wrists rest against the
// opposite biceps without squeezing the bracer or flattening the hands.
const bracers = {
  left: {
    wrist: [0.102, 1.181, -0.185],
    elbow: [0.05, -0.229, -0.193],
    fingers: [0.89, 0.09, 0.44],
    palm: [-0.48, -0.44, 0.76],
    curl: 0.37
  },
  right: {
    wrist: [-0.055, 1.104, -0.167],
    elbow: [-0.039, -0.282, -0.125],
    fingers: [-0.78, 0.49, 0.13],
    palm: [0.29, 0.51, 0.85],
    curl: 0.42
  }
} satisfies Pick<Posture, 'left' | 'right'>;

const crossed = {
  left: {
    wrist: [0.107, 1.182, -0.178],
    elbow: [0.011, -0.235, -0.195],
    fingers: [0.86, 0.12, 0.45],
    palm: [-0.53, -0.43, 0.82],
    curl: 0.33
  },
  right: {
    wrist: [-0.084, 1.116, -0.189],
    elbow: [-0.014, -0.266, -0.143],
    fingers: [-0.79, 0.32, 0.35],
    palm: [0.28, 0.31, 0.84],
    curl: 0.31
  }
} satisfies Pick<Posture, 'left' | 'right'>;

const tucked = {
  left: {
    wrist: [0.09, 1.19, -0.147],
    elbow: [0.046, -0.245, -0.217],
    fingers: [0.92, 0.233, 0.586],
    palm: [-0.435, -0.48, 0.773],
    thumb: [0.23, 0.36, 0.18],
    curl: 0.37
  },
  right: {
    wrist: [-0.086, 1.105, -0.17],
    elbow: [-0.039, -0.282, -0.125],
    fingers: [-0.76, 0.43, 0.21],
    palm: [0.29, 0.51, 0.85],
    curl: 0.51
  }
} satisfies Pick<Posture, 'left' | 'right'>;

const parade = {
  left: {
    wrist: [-0.046, 1.06, 0.216],
    elbow: [-0.43, -1.48, 0.19],
    fingers: [0.96, -0.11, -0.09],
    palm: [-0.28, 0.06, -0.98],
    curl: 0.18
  },
  right: {
    wrist: [0.045, 0.984, 0.259],
    elbow: [0.39, -1.57, 0.22],
    fingers: [-0.94, 0.15, -0.15],
    palm: [0.45, -0.16, -0.85],
    curl: 0.43
  }
} satisfies Pick<Posture, 'left' | 'right'>;

const carving: RestingArm = {
  wrist: [0.052, 1.101, -0.231],
  elbow: [0.75, -1.63, 0.24],
  fingers: [-0.86, 0.19, -0.16],
  palm: [0.13, -0.06, 0.93],
  curl: 0.64
};
const relaxed: RestingArm = {
  wrist: [0.03, 1.038, -0.214],
  elbow: [0.36, -1.64, 0.26],
  fingers: [-0.81, -0.53, 0.02],
  palm: [0.1, -0.16, 0.92],
  curl: 0.26
};
const hip: RestingArm = {
  wrist: [0.144, 0.987, -0.186],
  elbow: [1.75, -0.74, 0.09],
  fingers: [-0.32, -0.52, -0.8],
  palm: [-0.99, 0.15, 0.24],
  curl: 0.31
};

export const postures: Posture[] = [
  { turn: 0.939, squint: 0.053, shoulders: [0.012, 0.064] }, // Violet
  { turn: 0.85, squint: 0.131, shoulders: [0.021, 0.065], left: atBelt(-1), smile: 1 }, // Rhiannon
  { turn: 0.645, squint: 0.065, shoulders: [0.06, 0.112], right: hip, smile: 0.91 }, // Ridoc
  { turn: -0.61, squint: 0.079, shoulders: [0.083, 0.036], ...bracers }, // Sawyer
  { turn: -0.224, squint: 0.058, drawIn: 0.008, shoulders: [0.077, 0.043], curl: 0.69 }, // Jack
  { turn: 1.067, squint: 0.041, shoulders: [0.03, 0.105], ...parade }, // Dain
  { turn: -0.48, squint: 0.083, shoulders: [0.095, 0.065], ...crossed }, // Imogen
  { turn: -0.618, squint: 0.057, shoulders: [0.07, 0.065], left: onStrap(-1) }, // Bodhi
  { turn: -0.402, squint: 0.091, drawIn: 0.01, shoulders: [0.113, 0.024], ...tucked }, // Xaden
  { turn: 0.788, squint: 0.09, drawIn: 0.009, shoulders: [0.07, 0.116], right: relaxed, curl: 0.36 }, // Garrick
  { turn: 0.874, squint: 0.095, shoulders: [0.021, 0.059], right: carving, smile: 1 } // Liam
];
