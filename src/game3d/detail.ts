/**
 * How much work the picture may cost. Every effect runs on every device; phones
 * march fewer steps, on smaller pictures, and refresh the slow ones less often.
 */
export interface Detail {
  phone: boolean;
  /** Most canvas pixels per CSS pixel. */
  ratio: number;
  /** Share of those pixels drawn at the start, and the least it may drop to. */
  scale: number;
  least: number;
  /** Hardware edge smoothing. Without it the last pass smooths the edges itself, for far less memory traffic. */
  samples: number;
  /** Sizes of the soft pictures, as a share of the main one. */
  bloom: number;
  mirror: number;
  clouds: number;
  light: number;
  /** Steps through the clouds, a lighthouse beam, the sun shafts, a blast, and along a blur. */
  cloudSteps: number;
  beamSteps: number;
  shaftSteps: number;
  blastSteps: number;
  blurSteps: number;
  rushSteps: number;
  /** The mirror and the 3D missile menu are redrawn once in this many frames. */
  mirrorEvery: number;
  deckEvery: number;
  deckRatio: number;
  shadow: number;
  /** Rings and spokes of the sea, and how far out its waves move the mesh (1 = full distance). */
  sea: readonly [number, number];
  seaReach: number;
  /** Distances in metres: small things near and at all, trees near and middle, trees in the mirror, fine rock. */
  fineNear: number;
  fine: number;
  trees: readonly [number, number];
  /** Phones: full land and full trees up to here, simpler ones behind. */
  landNear: number;
  treeNear: number;
  /** Share of the trees drawn near, in the middle and far away. */
  woods: readonly [number, number, number];
  mirrorFar: number;
  /** Houses, bridge piers and towers end here, in the picture and in the mirror. */
  built: number;
  builtMirror: number;
  rock: readonly [number, number];
  drops: number;
  flakes: number;
  /** Milliseconds per frame for building land that comes into range; 0 builds one whole tile at a time. */
  build: number;
  overlay: number;
}

const DESKTOP: Detail = {
  phone: false, ratio: 1.5, scale: 1, least: 0.5, samples: 4,
  bloom: 0.45, mirror: 0.45, clouds: 0.36, light: 0.4,
  cloudSteps: 48, beamSteps: 9, shaftSteps: 16, blastSteps: 12, blurSteps: 8, rushSteps: 5,
  mirrorEvery: 2, deckEvery: 2, deckRatio: 1.6, shadow: 1024,
  sea: [172, 168], seaReach: 1, fineNear: 800, fine: 1450, trees: [1300, 2300], landNear: Infinity, treeNear: Infinity, woods: [1, 0.6, 0.32], mirrorFar: 1300, built: Infinity, builtMirror: Infinity, rock: [900, 1300],
  drops: 3400, flakes: 2600, build: 0, overlay: 2,
};

const PHONE: Detail = {
  phone: true, ratio: 1.3, scale: 0.77, least: 0.42, samples: 0,
  bloom: 0.36, mirror: 0.3, clouds: 0.3, light: 0.28,
  cloudSteps: 24, beamSteps: 6, shaftSteps: 11, blastSteps: 7, blurSteps: 4, rushSteps: 3,
  mirrorEvery: 4, deckEvery: 4, deckRatio: 1.3, shadow: 512,
  sea: [92, 96], seaReach: 0.62, fineNear: 500, fine: 950, trees: [850, 1700], landNear: 1050, treeNear: 700, woods: [1, 0.5, 0.24], mirrorFar: 550, built: 2000, builtMirror: 800, rock: [420, 700],
  drops: 1900, flakes: 1500, build: 1.6, overlay: 1.5,
};

/** Phones and tablets are the devices whose main pointer is a finger. */
export const detail: Detail = window.matchMedia?.("(pointer: coarse)").matches ? PHONE : DESKTOP;
