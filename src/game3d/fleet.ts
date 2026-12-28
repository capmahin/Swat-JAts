/** How every craft on the water handles: how fast it is, how it floats and turns, what it throws up, and where the cameras stand. */
type P = readonly [number, number, number];

/** What the water feels of a hull. */
export interface HullFeel {
  /** Where it feels the water: x, y, z in metres, bow at -z. */
  feet: readonly P[];
  /** How slowly it tips over its bow and over its side. */
  heavy: readonly [pitch: number, roll: number];
  /** Radians it leans into a full turn, at rest and at speed. */
  lean: readonly [number, number];
  /** How fast the wheel turns it, at rest and at speed. */
  turn: readonly [number, number];
  /** How hard a rising wave throws it up. */
  climb: number;
  /** How far ahead and behind its middle it feels the ground, and how much water it needs. */
  reach: number;
  depth: number;
  /** Share of its speed that it takes round a turn; the rest slides away sideways. */
  carve: number;
}

export interface Spray {
  /** Where the bow cuts the water, from and to, and half the width there and further aft. */
  cut: readonly [from: number, to: number, bow: number, beam: number];
  /** The pump: how far aft, half its width, and how high its tail of water stands. */
  tail: readonly [z: number, half: number, high: number];
  /** Size and number of the drops. */
  size: number;
  much: number;
  /** Width of the foam behind it. */
  foam: number;
}

export interface Vessel {
  id: string;
  /** What the game calls it. */
  word: string;
  ski: boolean;
  /** Metres per second: slow, cruise, full throttle, nitro. */
  knots: { slow: number; cruise: number; full: number; nitro: number };
  push: number;
  /** Upward speed of a jump in metres per second; 0 for craft that can't. */
  jump: number;
  hull: HullFeel;
  /** Height of its middle above the water, where shots meet it. */
  mid: number;
  /** Share of the usual size enemies have to hit. */
  girth: number;
  /** Cinematic, wide and chase: metres behind, metres above, lens. */
  cams: ReadonlyArray<readonly [back: number, up: number, fov: number]>;
  /** Eyes of the one who drives, and how low the camera may go over the waves. */
  eye: P;
  low: number;
  /** Where the two missiles hang, and their size. */
  store: readonly [x: number, y: number, z: number, size: number];
  spray: Spray;
  /** Pitch of the engine. */
  tone: number;
}

const feet = (bow: number, fore: number, beam: number, z: readonly [number, number, number, number], deep: number): readonly P[] =>
  z.flatMap((at, i): P[] => {
    const [x, y] = [[bow, fore, beam, beam][i], [-deep * 0.25, -deep * 0.75, -deep, -deep][i]];
    return [[-x, y, at], [x, y, at]];
  });

const FLEET: readonly Vessel[] = [
  {
    id: "sb1", word: "BOAT", ski: false, knots: { slow: 16, cruise: 62, full: 92, nitro: 140 }, push: 1, jump: 0,
    hull: { feet: [[-0.7, 0.15, -8.6], [0.7, 0.15, -8.6], [-1.7, -0.45, -4.2], [1.7, -0.45, -4.2], [-2.1, -0.6, 1.4], [2.1, -0.6, 1.4], [-2.1, -0.6, 7.6], [2.1, -0.6, 7.6]], heavy: [30, 7], lean: [0.12, 0.34], turn: [0.35, 0.85], climb: 0.42, reach: 8, depth: 1.6, carve: 0 },
    mid: 2.4, girth: 1, cams: [[27, 8.8, 60], [40, 13.5, 64], [20, 6.6, 58]], eye: [-0.62, 2.95, 1.05], low: 3.4, store: [2.62, 2.48, 5, 0.72],
    spray: { cut: [-7.5, 1.5, 1.7, 2.4], tail: [11.4, 1.4, 1], size: 1, much: 1, foam: 1 }, tone: 1,
  },
  {
    id: "sb2", word: "BOAT", ski: false, knots: { slow: 18, cruise: 74, full: 114, nitro: 172 }, push: 1.15, jump: 0,
    hull: { feet: feet(0.5, 1.2, 1.7, [-10.4, -5, 1.6, 9], 0.6), heavy: [44, 5.4], lean: [0.12, 0.38], turn: [0.3, 0.72], climb: 0.38, reach: 9.5, depth: 1.6, carve: 0 },
    mid: 2.2, girth: 0.9, cams: [[30, 8.6, 61], [43, 13.4, 65], [22, 6.4, 60]], eye: [0, 2.62, 1.15], low: 3.2, store: [2.36, 2.3, 4.6, 0.72],
    spray: { cut: [-9.5, 0.5, 1.2, 2.0], tail: [13, 1.1, 1.25], size: 0.95, much: 1.05, foam: 0.85 }, tone: 1.18,
  },
  {
    id: "sb3", word: "BOAT", ski: false, knots: { slow: 17, cruise: 69, full: 104, nitro: 158 }, push: 1.05, jump: 0,
    hull: { feet: feet(2.95, 3.1, 3.4, [-9.4, -4.6, 1.6, 8], 0.6), heavy: [34, 17], lean: [0.05, 0.16], turn: [0.42, 1.0], climb: 0.45, reach: 8.5, depth: 1.6, carve: 0.3 },
    mid: 2.6, girth: 1.08, cams: [[29, 9.6, 61], [42, 14.2, 65], [21.5, 7.4, 60]], eye: [-0.7, 2.98, 1.2], low: 3.6, store: [1.84, 2.98, 4.6, 0.72],
    spray: { cut: [-9.5, 1.5, 3.3, 4.0], tail: [10.8, 3.3, 1.1], size: 1, much: 1.15, foam: 1.5 }, tone: 1.08,
  },
  {
    id: "sb4", word: "BOAT", ski: false, knots: { slow: 14, cruise: 54, full: 80, nitro: 122 }, push: 0.85, jump: 0,
    hull: { feet: feet(1.0, 2.3, 2.7, [-9.2, -4.6, 1.5, 8.2], 0.72), heavy: [38, 11], lean: [0.08, 0.2], turn: [0.32, 0.74], climb: 0.36, reach: 8.8, depth: 1.8, carve: 0 },
    mid: 2.9, girth: 1.12, cams: [[31, 10.8, 60], [44, 15.5, 64], [24, 8.6, 58]], eye: [-0.95, 3.85, 0.75], low: 3.8, store: [2.2, 3.46, 7.4, 0.72],
    spray: { cut: [-8.5, 1.5, 2.4, 3.3], tail: [12.6, 2, 0.85], size: 1.15, much: 1.15, foam: 1.35 }, tone: 0.82,
  },
  {
    id: "js1", word: "JET SKI", ski: true, knots: { slow: 12, cruise: 64, full: 98, nitro: 150 }, push: 1.35, jump: 15,
    hull: { feet: feet(0.32, 0.72, 0.95, [-3.1, -1.5, 0.6, 3.0], 0.38), heavy: [4.6, 1.5], lean: [0.2, 0.62], turn: [0.55, 1.42], climb: 0.52, reach: 3.4, depth: 0.9, carve: 0.72 },
    mid: 1.9, girth: 0.72, cams: [[13.5, 5.1, 62], [21, 7.8, 65], [10, 3.9, 62]], eye: [0, 3.1, 1.25], low: 1.9, store: [1.42, 1.2, 1.5, 0.4],
    spray: { cut: [-2.7, 0.9, 0.7, 1.1], tail: [4.3, 0.26, 0.62], size: 0.62, much: 0.8, foam: 0.5 }, tone: 1.45,
  },
  {
    id: "js2", word: "JET SKI", ski: true, knots: { slow: 14, cruise: 74, full: 116, nitro: 178 }, push: 1.5, jump: 13.5,
    hull: { feet: feet(0.36, 0.82, 1.08, [-4.1, -2, 0.7, 3.8], 0.42), heavy: [7.2, 1.9], lean: [0.18, 0.56], turn: [0.45, 1.16], climb: 0.48, reach: 4.4, depth: 0.95, carve: 0.66 },
    mid: 1.9, girth: 0.8, cams: [[15.5, 5.5, 63], [23, 8.2, 66], [11.8, 4.2, 63]], eye: [0, 3.24, 1.1], low: 2, store: [1.62, 1.36, 2.4, 0.44],
    spray: { cut: [-3.5, 1, 0.8, 1.2], tail: [5.3, 0.5, 0.72], size: 0.7, much: 0.95, foam: 0.6 }, tone: 1.28,
  },
  {
    id: "js3", word: "JET SKI", ski: true, knots: { slow: 10, cruise: 56, full: 84, nitro: 132 }, push: 1.45, jump: 18.5,
    hull: { feet: feet(0.26, 0.6, 0.76, [-2.5, -1.2, 0.5, 2.5], 0.34), heavy: [3.1, 1.1], lean: [0.24, 0.68], turn: [0.7, 1.7], climb: 0.64, reach: 2.8, depth: 0.8, carve: 0.8 },
    mid: 1.9, girth: 0.62, cams: [[12.5, 5, 61], [19.5, 7.6, 64], [9.4, 4, 61]], eye: [0, 3.56, 1.75], low: 1.9, store: [1.16, 1.14, 0.9, 0.34],
    spray: { cut: [-2.2, 0.8, 0.6, 0.9], tail: [3.6, 0.22, 0.52], size: 0.55, much: 0.7, foam: 0.44 }, tone: 1.7,
  },
];

/** The numbers of a craft by its id, or null for everything that flies. */
export const vesselOf = (id: string): Vessel | null => FLEET.find((v) => v.id === id) ?? null;
export const FIRST_BOAT = FLEET[0];
