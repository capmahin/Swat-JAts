/**
 * The eight player jets, in metres. Stations are measured from the nose tip,
 * so numbers can be read straight off a side or plan view.
 * The F-22, F-16, J-10, Su-27 and Rafale follow the general proportions of the
 * real aircraft; the SJ-1, KF-3 and NX-7 are this game's own designs.
 * All of them wear the squadron look: black hull, red claw marks and canopy
 * frame, blue edge panels, yellow intake grilles and curved shark fins.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** Fuselage slice: half width, height above and below its centre, corner sharpness (1 diamond, 2 round, 6 box). */
type Slice = { s: number; w: number; t: number; b: number; y?: number; x?: number; et?: number; eb?: number };
/** Flying surface station: distance out, leading edge, trailing edge, half thickness. */
type Rib = readonly [out: number, lead: number, trail: number, thick: number];
interface Surface3 {
  ribs: readonly Rib[];
  /** Root position. */
  x?: number;
  y?: number;
  /** Angle of the span: 0 is a wing, 90 stands straight up. */
  tilt?: number;
  /** Only one, on the centreline. */
  single?: boolean;
  /** Draws a control-surface hinge line. */
  flap?: boolean;
  /** Carries the tail number. */
  number?: boolean;
  /** Red slatted vents on top: span range, then chord ranges. */
  vents?: ReadonlyArray<readonly [out0: number, out1: number, c0: number, c1: number]>;
}
interface Nozzle {
  x: number;
  y: number;
  s: number;
  end: number;
  r: number;
  /** Flat, two-dimensional nozzle. */
  flat?: boolean;
}
interface Airframe {
  length: number;
  body: readonly Slice[];
  /** How many slices belong to the radome. */
  radome: number;
  extra?: ReadonlyArray<{ rings: readonly Slice[]; mirror?: boolean; mouth?: boolean }>;
  surfaces: readonly Surface3[];
  canopy: { from: number; to: number; w: number; h: number; y: number; bow: number | null; seats?: number };
  nozzles: readonly Nozzle[];
  /** Missiles: outboard position, height, nose station, on a pylon or a rail. */
  stores: ReadonlyArray<readonly [x: number, y: number, s: number, long: number]>;
  probe?: readonly [readonly [number, number, number], readonly [number, number, number]];
  pitot?: number;
  /** Infrared sensor ball ahead of the windscreen. */
  sensor?: readonly [number, number, number];
}

export const AIRFRAMES: readonly Airframe[] = [
  // SJ-1 Night Claw: needle nose, two-seat bubble, wide slab body, short swept wings at the back.
  {
    length: 19.4, radome: 2,
    body: [
      { s: 0, w: 0.02, t: 0.02, b: 0.02, y: -0.34 }, { s: 1.2, w: 0.2, t: 0.17, b: 0.17, y: -0.31 }, { s: 3, w: 0.56, t: 0.46, b: 0.42, y: -0.2 }, { s: 5, w: 0.86, t: 0.78, b: 0.62, y: -0.08 },
      { s: 7.4, w: 1.06, t: 0.92, b: 0.72 }, { s: 10, w: 1.12, t: 0.92, b: 0.7 }, { s: 13, w: 0.98, t: 0.74, b: 0.6 }, { s: 16, w: 0.7, t: 0.46, b: 0.42 }, { s: 17.6, w: 0.3, t: 0.16, b: 0.16 },
    ],
    extra: [
      { mirror: true, mouth: true, rings: [{ s: 7.7, x: 1.72, y: -0.52, w: 0.7, t: 0.4, b: 0.46, et: 7, eb: 5 }, { s: 9.6, x: 1.75, y: -0.45, w: 0.74, t: 0.5, b: 0.5, et: 6, eb: 4 }, { s: 13, x: 1.75, y: -0.25, w: 0.78, t: 0.6, b: 0.6, et: 3, eb: 3 }, { s: 16.4, x: 1.75, y: -0.1, w: 0.8, t: 0.76, b: 0.76 }] },
      { rings: [{ s: 8.2, y: 0.78, w: 0.42, t: 0.5, b: 0.3 }, { s: 10.4, y: 0.72, w: 0.34, t: 0.42, b: 0.3 }, { s: 13, y: 0.6, w: 0.2, t: 0.24, b: 0.2 }, { s: 15.4, y: 0.4, w: 0.03, t: 0.03, b: 0.03 }] },
    ],
    surfaces: [
      { y: 0.06, vents: [[1.45, 2.5, 0.12, 0.2], [1.5, 2.6, 0.27, 0.4]], ribs: [[0.6, 6.7, 17, 0.42], [1.4, 7.4, 17.2, 0.46], [2.5, 8.7, 17, 0.38], [3.3, 10.4, 16.7, 0.24], [3.7, 11.7, 16.4, 0.12]] },
      { y: 0.04, tilt: -5, flap: true, ribs: [[3.2, 11.4, 16.4, 0.17], [4.6, 13, 17.2, 0.13], [7, 15.8, 18.5, 0.06], [7.5, 16.6, 18.6, 0.03]] },
      { x: 2.75, y: 0.22, tilt: 66, number: true, ribs: [[0, 11.2, 16.6, 0.14], [3.7, 16.4, 18.2, 0.03]] },
    ],
    canopy: { from: 3.5, to: 8.5, w: 0.66, h: 0.84, y: 0.44, bow: null, seats: 2 },
    nozzles: [{ x: 1.75, y: -0.1, s: 16.6, end: 18.9, r: 0.76 }],
    stores: [[4.3, -0.62, 12.6, 3.4]], pitot: 0.9,
  },
  // KF-3 Kestrel: forward-swept wing with canards.
  {
    length: 18, radome: 3,
    body: [
      { s: 0, w: 0.02, t: 0.02, b: 0.02, y: -0.18 }, { s: 0.8, w: 0.24, t: 0.2, b: 0.2, y: -0.16 }, { s: 2.4, w: 0.55, t: 0.48, b: 0.46, y: -0.08 }, { s: 4.4, w: 0.72, t: 0.76, b: 0.6 },
      { s: 7, w: 1.15, t: 0.84, b: 0.62, et: 2, eb: 3 }, { s: 10, w: 1.55, t: 0.7, b: 0.66, et: 2.4, eb: 3.6 }, { s: 14, w: 1.4, t: 0.5, b: 0.55, et: 3, eb: 3.4 }, { s: 16.6, w: 0.3, t: 0.2, b: 0.2 },
    ],
    extra: [{ mirror: true, mouth: true, rings: [{ s: 7, x: 1.02, y: -0.45, w: 0.44, t: 0.4, b: 0.46, et: 5, eb: 4 }, { s: 9, x: 1, y: -0.35, w: 0.5, t: 0.5, b: 0.55, et: 4, eb: 4 }, { s: 13, x: 0.85, y: -0.1, w: 0.55, t: 0.5, b: 0.55 }] }],
    surfaces: [
      { y: 0.12, ribs: [[0.5, 5.3, 14.6, 0.16], [1.3, 7.3, 14.8, 0.14], [1.9, 8.9, 15, 0.1]] },
      { y: 0.12, flap: true, ribs: [[1.3, 9.1, 14.6, 0.18], [3.6, 8.5, 12.2, 0.11], [6.5, 7.6, 9.3, 0.045], [6.9, 7.8, 9.05, 0.03]] },
      { y: 0.3, ribs: [[0.8, 5.5, 7.9, 0.08], [3.1, 7.4, 8.4, 0.03]] },
      { y: 0.02, ribs: [[1.2, 14.2, 17, 0.08], [3, 16.5, 17.8, 0.03]] },
      { x: 1.55, y: 0.3, tilt: 80, number: true, flap: true, ribs: [[0, 12, 15.6, 0.11], [2.8, 14.6, 16.4, 0.04]] },
    ],
    canopy: { from: 3.7, to: 6.9, w: 0.46, h: 0.72, y: 0.48, bow: 4.7 },
    nozzles: [{ x: 0.7, y: -0.06, s: 14.6, end: 17, r: 0.6 }],
    stores: [[2.5, -0.28, 9.4, 3.2], [3.9, -0.2, 8.9, 2.9]], pitot: 0.8, sensor: [0.16, 0.5, 3.3],
  },
  // F-22: chined nose, clipped diamond wings, canted fins, flat nozzles.
  {
    length: 18.9, radome: 3,
    body: [
      { s: 0, w: 0.02, t: 0.02, b: 0.02, y: -0.06 }, { s: 0.7, w: 0.33, t: 0.17, b: 0.17, y: -0.05, et: 1.5, eb: 1.5 }, { s: 2.2, w: 0.78, t: 0.42, b: 0.4, et: 1.45, eb: 1.5 }, { s: 4, w: 1.06, t: 0.66, b: 0.56, et: 1.5, eb: 1.7 },
      { s: 5.8, w: 1.28, t: 0.78, b: 0.66, et: 1.7, eb: 2.4 }, { s: 7.6, w: 2.05, t: 0.82, b: 0.74, et: 1.9, eb: 4 }, { s: 10.5, w: 2.35, t: 0.76, b: 0.76, et: 2.1, eb: 5 }, { s: 14, w: 2.15, t: 0.58, b: 0.56, et: 2.5, eb: 5 }, { s: 16.1, w: 1.55, t: 0.4, b: 0.38, et: 4, eb: 6 },
    ],
    extra: [{ mirror: true, mouth: true, rings: [{ s: 5.5, x: 1.62, y: -0.06, w: 0.46, t: 0.54, b: 0.58, et: 6, eb: 8 }, { s: 7.4, x: 1.7, w: 0.52, t: 0.56, b: 0.7, et: 4, eb: 7 }, { s: 10, x: 1.6, w: 0.6, t: 0.5, b: 0.7, et: 3, eb: 6 }] }],
    surfaces: [
      { y: 0.16, flap: true, ribs: [[1.5, 6.5, 15.5, 0.2], [3.4, 8.2, 14.95, 0.15], [6, 10.55, 14.2, 0.06], [6.78, 11.3, 12.9, 0.03]] },
      { y: 0.02, ribs: [[1.5, 14.2, 17, 0.09], [3.3, 15.75, 18.9, 0.06], [4.45, 16.9, 18.05, 0.025]] },
      { x: 1.72, y: 0.45, tilt: 62, number: true, flap: true, ribs: [[0, 11.7, 16, 0.12], [2.6, 13.9, 16.3, 0.06], [3.15, 14.5, 16, 0.03]] },
    ],
    canopy: { from: 3.2, to: 7, w: 0.52, h: 0.72, y: 0.44, bow: null },
    nozzles: [{ x: 0.76, y: -0.02, s: 15.4, end: 17.5, r: 0.66, flat: true }],
    stores: [],
  },
  // F-16: bubble canopy, chin intake, strakes blended into a cropped delta.
  {
    length: 15.1, radome: 3,
    body: [
      { s: 0, w: 0.02, t: 0.02, b: 0.02, y: -0.08 }, { s: 0.6, w: 0.18, t: 0.17, b: 0.17, y: -0.07 }, { s: 2, w: 0.44, t: 0.4, b: 0.38, y: -0.02 }, { s: 3.6, w: 0.55, t: 0.6, b: 0.5 },
      { s: 5.4, w: 0.72, t: 0.78, b: 0.6 }, { s: 7.4, w: 1.0, t: 0.78, b: 0.72, et: 2, eb: 2.4 }, { s: 9.6, w: 1.02, t: 0.7, b: 0.74, et: 2, eb: 2.4 }, { s: 12, w: 0.76, t: 0.62, b: 0.66 }, { s: 13.4, w: 0.62, t: 0.6, b: 0.6 },
    ],
    extra: [
      { mouth: true, rings: [{ s: 4.7, y: -0.98, w: 0.6, t: 0.32, b: 0.34, et: 3, eb: 2.4 }, { s: 6.4, y: -0.86, w: 0.62, t: 0.45, b: 0.42, et: 3, eb: 2.6 }, { s: 9, y: -0.6, w: 0.62, t: 0.5, b: 0.45 }, { s: 11.6, y: -0.3, w: 0.5, t: 0.3, b: 0.36 }] },
      { mirror: true, rings: [{ s: 10.6, x: 0.86, w: 0.24, t: 0.16, b: 0.16, et: 5, eb: 5 }, { s: 13.9, x: 0.78, w: 0.2, t: 0.1, b: 0.1, et: 5, eb: 5 }] },
    ],
    surfaces: [
      { y: 0.08, ribs: [[0.35, 3.5, 11.6, 0.14], [0.75, 4.9, 11.6, 0.13], [1.4, 6.8, 11.5, 0.1]] },
      { y: 0.08, flap: true, ribs: [[1, 6.65, 11.35, 0.13], [4.6, 9.7, 11.15, 0.04]] },
      { y: 0, tilt: -6, ribs: [[0.8, 11.3, 14, 0.07], [2.9, 13.1, 14.5, 0.025]] },
      { y: 0.55, tilt: 90, single: true, number: true, flap: true, ribs: [[0, 8.4, 13.4, 0.13], [0.5, 9.9, 13.45, 0.1], [2.7, 12, 13.95, 0.04]] },
      { x: 0.45, y: -0.5, tilt: -72, ribs: [[0, 10.4, 12, 0.04], [0.85, 11, 12, 0.02]] },
    ],
    canopy: { from: 2.7, to: 6.4, w: 0.45, h: 0.82, y: 0.36, bow: null },
    nozzles: [{ x: 0, y: 0, s: 13.2, end: 14.9, r: 0.64 }],
    stores: [[4.72, 0.08, 8.8, 2.9], [3.5, -0.3, 8.6, 3.1], [2.3, -0.4, 7.6, 3.6]], pitot: 0.9,
  },
  // J-10: canard delta with a boxy belly intake.
  {
    length: 16.4, radome: 3,
    body: [
      { s: 0, w: 0.02, t: 0.02, b: 0.02, y: -0.06 }, { s: 0.7, w: 0.2, t: 0.19, b: 0.19, y: -0.05 }, { s: 2.2, w: 0.48, t: 0.44, b: 0.42 }, { s: 4, w: 0.62, t: 0.68, b: 0.56 },
      { s: 6.2, w: 0.82, t: 0.86, b: 0.62 }, { s: 9, w: 0.98, t: 0.8, b: 0.72, et: 1.9, eb: 2.4 }, { s: 12, w: 0.86, t: 0.7, b: 0.7 }, { s: 14.8, w: 0.64, t: 0.6, b: 0.6 },
    ],
    extra: [
      { mouth: true, rings: [{ s: 5.2, y: -0.96, w: 0.66, t: 0.36, b: 0.36, et: 9, eb: 7 }, { s: 7, y: -0.84, w: 0.68, t: 0.45, b: 0.44, et: 7, eb: 5 }, { s: 10, y: -0.55, w: 0.62, t: 0.45, b: 0.42, et: 3, eb: 3 }, { s: 12.6, y: -0.3, w: 0.5, t: 0.3, b: 0.36 }] },
      { rings: [{ s: 6, y: 0.7, w: 0.34, t: 0.36, b: 0.3 }, { s: 9.5, y: 0.66, w: 0.28, t: 0.26, b: 0.3 }, { s: 13, y: 0.5, w: 0.2, t: 0.2, b: 0.2 }] },
    ],
    surfaces: [
      { y: -0.1, flap: true, ribs: [[0.6, 6.5, 14.2, 0.15], [1.6, 8.1, 14.15, 0.12], [4.45, 11.7, 13.9, 0.045], [4.88, 12.5, 13.85, 0.025]] },
      { y: 0.22, tilt: 5, ribs: [[0.5, 4.6, 7.1, 0.07], [2.75, 6.9, 7.75, 0.025]] },
      { y: 0.6, tilt: 90, single: true, number: true, flap: true, ribs: [[0, 9.6, 14.7, 0.13], [0.5, 10.6, 14.8, 0.1], [2.9, 13.7, 15.6, 0.035]] },
      { x: 0.5, y: -0.5, tilt: -66, ribs: [[0, 11.6, 14, 0.05], [1.05, 12.8, 14.2, 0.02]] },
    ],
    canopy: { from: 3.2, to: 6.1, w: 0.45, h: 0.74, y: 0.44, bow: 3.95 },
    nozzles: [{ x: 0, y: 0, s: 14.6, end: 16.3, r: 0.64 }],
    stores: [[3.6, -0.36, 9.9, 3], [2.5, -0.46, 8.8, 3.6]], pitot: 1, probe: [[0.3, 0.45, 4], [0.62, 0.62, 2.3]],
  },
  // NX-7 Batwing: a blended body with scalloped wings.
  {
    length: 15.6, radome: 2,
    body: [
      { s: 0, w: 0.03, t: 0.02, b: 0.02, y: -0.08 }, { s: 0.9, w: 0.42, t: 0.2, b: 0.2, et: 1.5, eb: 1.5 }, { s: 2.8, w: 0.95, t: 0.52, b: 0.42, et: 1.5, eb: 1.6 }, { s: 5, w: 1.35, t: 0.8, b: 0.58, et: 1.6, eb: 1.8 },
      { s: 8, w: 1.9, t: 0.84, b: 0.62, et: 1.7, eb: 2.4 }, { s: 11, w: 1.8, t: 0.6, b: 0.5, et: 2, eb: 3 }, { s: 13.4, w: 1.4, t: 0.36, b: 0.34, et: 3, eb: 4 },
    ],
    extra: [{ mirror: true, mouth: true, rings: [{ s: 5.6, x: 1.35, y: 0.22, w: 0.44, t: 0.4, b: 0.26, et: 2.4, eb: 5 }, { s: 7.6, x: 1.25, y: 0.2, w: 0.55, t: 0.5, b: 0.3 }, { s: 12, x: 0.95, y: 0.05, w: 0.55, t: 0.34, b: 0.3 }] }],
    surfaces: [
      {
        y: 0.02, tilt: 2,
        ribs: [[0.7, 3.4, 14.4, 0.2], [1.9, 5.4, 13.3, 0.18], [2.7, 6.3, 12.3, 0.15], [3.6, 7.3, 12.2, 0.12], [4.2, 7.9, 13.6, 0.1], [5, 8.8, 12, 0.08], [5.9, 9.8, 11.9, 0.06], [6.5, 10.5, 13.2, 0.05], [7.2, 11.5, 12.6, 0.035], [8.1, 13, 13.3, 0.02]],
      },
      { x: 1.5, y: 0.45, tilt: 66, number: true, ribs: [[0, 10.4, 13.6, 0.1], [1.4, 12.2, 14.2, 0.05], [2.2, 13.6, 14.5, 0.02]] },
      { x: 0.62, y: 0.55, tilt: 68, ribs: [[0, 6.4, 7.6, 0.07], [0.62, 7.4, 7.85, 0.02]] },
    ],
    canopy: { from: 2.6, to: 6.2, w: 0.5, h: 0.62, y: 0.44, bow: 3.7 },
    nozzles: [{ x: 0.72, y: 0.02, s: 13, end: 14.7, r: 0.56, flat: true }],
    stores: [[2.7, -0.42, 7.6, 3.2]],
  },
  // Su-27: drooped nose, twin tunnels, tall fins, tail stinger.
  {
    length: 21.9, radome: 3,
    body: [
      { s: 0, w: 0.02, t: 0.02, b: 0.02, y: -0.42 }, { s: 1, w: 0.3, t: 0.27, b: 0.27, y: -0.38 }, { s: 3, w: 0.66, t: 0.6, b: 0.6, y: -0.22 }, { s: 5, w: 0.82, t: 0.82, b: 0.74, y: -0.02 },
      { s: 7.4, w: 0.95, t: 1.02, b: 0.6, y: 0.1 }, { s: 10, w: 1.2, t: 0.86, b: 0.3, y: 0.12 }, { s: 13.5, w: 1.0, t: 0.52, b: 0.26, y: 0.1 }, { s: 17, w: 0.5, t: 0.34, b: 0.3 }, { s: 20, w: 0.3, t: 0.27, b: 0.27 }, { s: 21.8, w: 0.17, t: 0.16, b: 0.16 },
    ],
    extra: [{ mirror: true, mouth: true, rings: [{ s: 9.4, x: 1.5, y: -0.66, w: 0.56, t: 0.6, b: 0.62, et: 9, eb: 9 }, { s: 11.4, x: 1.5, y: -0.55, w: 0.64, t: 0.64, b: 0.68, et: 5, eb: 5 }, { s: 14.4, x: 1.5, y: -0.36, w: 0.72, t: 0.68, b: 0.7, et: 2.3, eb: 2.4 }, { s: 17.4, x: 1.5, y: -0.24, w: 0.7, t: 0.68, b: 0.68 }] }],
    surfaces: [
      { y: 0.1, ribs: [[0.5, 5.4, 17.6, 0.28], [1.1, 7, 17.5, 0.26], [1.7, 8.7, 17.4, 0.22], [2.35, 10.2, 17.1, 0.14]] },
      { y: 0.1, flap: true, ribs: [[2, 9.9, 15.7, 0.17], [4.6, 12.3, 15.9, 0.1], [7.15, 14.6, 16.1, 0.045]] },
      { y: -0.22, ribs: [[2, 15.9, 19.2, 0.1], [4.95, 18.7, 20.2, 0.035]] },
      { x: 2.28, y: 0, tilt: 90, number: true, flap: true, ribs: [[0, 13.6, 17.6, 0.12], [3.6, 16.5, 18.5, 0.05], [4, 17.1, 18.6, 0.03]] },
      { x: 2.28, y: -0.1, tilt: -88, ribs: [[0, 14.6, 17.2, 0.05], [1.05, 15.8, 17.3, 0.02]] },
    ],
    canopy: { from: 4.2, to: 7.5, w: 0.52, h: 0.84, y: 0.44, bow: 5.3 },
    nozzles: [{ x: 1.5, y: -0.24, s: 17.2, end: 19.6, r: 0.7 }],
    stores: [[7.35, 0.1, 13.3, 3], [6, -0.3, 13.1, 3], [4.4, -0.36, 11.7, 4]], pitot: 1.1, sensor: [0, 0.58, 4.05],
  },
  // Rafale: close-coupled canards, tucked side intakes, one tall fin.
  {
    length: 15.3, radome: 3,
    body: [
      { s: 0, w: 0.02, t: 0.02, b: 0.02, y: -0.12 }, { s: 0.7, w: 0.2, t: 0.18, b: 0.18, y: -0.1 }, { s: 2, w: 0.43, t: 0.4, b: 0.4, y: -0.04 }, { s: 3.8, w: 0.6, t: 0.7, b: 0.6 },
      { s: 5.6, w: 0.8, t: 0.86, b: 0.72, et: 2, eb: 2.6 }, { s: 7.6, w: 1.2, t: 0.8, b: 0.74, et: 1.8, eb: 3.4 }, { s: 10.4, w: 1.25, t: 0.68, b: 0.68, et: 2, eb: 3.4 }, { s: 13.3, w: 1.02, t: 0.5, b: 0.52, et: 2.6, eb: 3 },
    ],
    extra: [{ mirror: true, mouth: true, rings: [{ s: 5, x: 0.86, y: -0.42, w: 0.42, t: 0.4, b: 0.44, et: 2.4, eb: 3 }, { s: 6.6, x: 0.86, y: -0.34, w: 0.48, t: 0.46, b: 0.48, et: 2.4, eb: 3 }, { s: 10, x: 0.72, y: -0.12, w: 0.5, t: 0.46, b: 0.55 }] }],
    surfaces: [
      { y: -0.05, flap: true, ribs: [[0.7, 6, 13.5, 0.15], [1.7, 7.5, 13.3, 0.12], [4.9, 11, 12.75, 0.045], [5.25, 11.5, 12.7, 0.03]] },
      { y: 0.42, tilt: 4, ribs: [[0.6, 4.9, 6.9, 0.07], [1.2, 5.3, 7.1, 0.06], [2.75, 6.9, 7.5, 0.025]] },
      { y: 0.55, tilt: 90, single: true, number: true, flap: true, ribs: [[0, 8.2, 13, 0.14], [0.55, 9.8, 13.2, 0.1], [3.1, 12.7, 14.4, 0.035]] },
    ],
    canopy: { from: 2.9, to: 5.9, w: 0.45, h: 0.72, y: 0.42, bow: 3.8 },
    nozzles: [{ x: 0.55, y: -0.02, s: 13, end: 14.7, r: 0.5 }],
    stores: [[5.4, -0.05, 9.9, 3], [3.7, -0.34, 9.4, 3], [2.4, -0.42, 8, 3.8]], probe: [[0.24, 0.36, 3], [0.4, 0.72, 0.9]], sensor: [0, 0.42, 2.7],
  },
];

/* --------------------------------- Meshing -------------------------------- */

type G = THREE.BufferGeometry;

/** Adds planar texture coordinates, and drops everything the merger doesn't need. */
function skin(g: G): G {
  const out = g.index ? g.toNonIndexed() : g;
  const p = out.getAttribute("position");
  const n = out.getAttribute("normal");
  const uv = new Float32Array(p.count * 2);
  // One choice per triangle, so the texture never smears between projections.
  for (let i = 0; i < p.count; i += 3) {
    const side = Math.abs(n.getX(i) + n.getX(i + 1) + n.getX(i + 2)) > 2.1;
    for (let k = i; k < i + 3; k += 1) {
      uv[k * 2] = (side ? p.getY(k) : p.getX(k)) / 9;
      uv[k * 2 + 1] = p.getZ(k) / 9;
    }
  }
  out.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return out;
}

/** Turns a mesh right side out, judged by its volume around its own middle. */
function outward(pos: number[], idx: number[]): number[] {
  const c = [0, 0, 0];
  for (let i = 0; i < pos.length; i += 1) c[i % 3] += pos[i] / (pos.length / 3);
  const v = (i: number): [number, number, number] => [pos[i * 3] - c[0], pos[i * 3 + 1] - c[1], pos[i * 3 + 2] - c[2]];
  let vol = 0;
  for (let i = 0; i < idx.length; i += 3) {
    const [a, b, d] = [v(idx[i]), v(idx[i + 1]), v(idx[i + 2])];
    vol += a[0] * (b[1] * d[2] - b[2] * d[1]) - a[1] * (b[0] * d[2] - b[2] * d[0]) + a[2] * (b[0] * d[1] - b[1] * d[0]);
  }
  if (vol >= 0) return idx;
  const out = idx.slice();
  for (let i = 0; i < out.length; i += 3) [out[i], out[i + 1]] = [out[i + 1], out[i]];
  return out;
}

function mesh(pos: number[], idx: number[]): G {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(outward(pos, idx));
  g.computeVertexNormals();
  return skin(g);
}

const smooth = (t: number): number => t * t * (3 - 2 * t);

/** Adds in-between slices, so long curves stay round. */
function refine(rings: readonly Slice[]): Slice[] {
  const fine: Slice[] = [];
  const steps = 4;
  rings.forEach((a, i) => {
    const b = rings[i + 1];
    if (!b) return void fine.push(a);
    const before = rings[i - 1] ?? a;
    const after = rings[i + 2] ?? b;
    for (let k = 0; k < steps; k += 1) {
      const t = k / steps;
      // Monotone-ish cubic between slices.
      const mix = (f: (r: Slice) => number): number => {
        const span = b.s - a.s;
        const va = f(a);
        const vb = f(b);
        const lim = (m: number): number => ((vb - va) * m <= 0 ? 0 : Math.sign(m) * Math.min(Math.abs(m), (3 * Math.abs(vb - va)) / span));
        const ma = i === 0 ? (vb - va) / span : lim((vb - f(before)) / (b.s - before.s));
        const mb = rings[i + 2] ? lim((f(after) - va) / (after.s - a.s)) : (vb - va) / span;
        const t2 = t * t;
        const t3 = t2 * t;
        return (2 * t3 - 3 * t2 + 1) * va + (t3 - 2 * t2 + t) * ma * span + (3 * t2 - 2 * t3) * vb + (t3 - t2) * mb * span;
      };
      const lin = (p: number, q: number): number => p + (q - p) * smooth(t);
      fine.push({ s: a.s + (b.s - a.s) * t, w: mix((r) => r.w), t: mix((r) => r.t), b: mix((r) => r.b), y: mix((r) => r.y ?? 0), x: mix((r) => r.x ?? 0), et: lin(a.et ?? 2, b.et ?? 2), eb: lin(a.eb ?? 2, b.eb ?? 2) });
    }
  });
  return fine;
}

/** Skins slices into a hull. */
function hullOf(rings: readonly Slice[], mid: number, side = 1, seg = 32, until = Infinity): G {
  const fine = refine(rings);
  while (fine.length > 2 && fine[fine.length - 1].s > until) fine.pop();
  const pos: number[] = [];
  const idx: number[] = [];
  for (const r of fine) {
    for (let i = 0; i < seg; i += 1) {
      const a = (i / seg) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const k = 2 / ((s >= 0 ? r.et : r.eb) ?? 2);
      pos.push(((r.x ?? 0) + Math.sign(c) * Math.abs(c) ** k * r.w) * side, (r.y ?? 0) + Math.sign(s) * Math.abs(s) ** k * (s >= 0 ? r.t : r.b), r.s - mid);
    }
  }
  for (let j = 0; j < fine.length - 1; j += 1) {
    for (let i = 0; i < seg; i += 1) {
      const a = j * seg + i;
      const b = j * seg + ((i + 1) % seg);
      idx.push(a, b, a + seg, b, b + seg, a + seg);
    }
  }
  // Close the tail.
  const last = (fine.length - 1) * seg;
  for (let i = 1; i < seg - 1; i += 1) idx.push(last, last + i, last + i + 1);
  return mesh(pos, idx);
}

/** Aerofoil: chord position and thickness. */
const FOIL: ReadonlyArray<readonly [number, number]> = [[0, 0], [0.03, 0.36], [0.12, 0.72], [0.36, 1], [0.7, 0.62], [1, 0.06]];
const foilAt = (c: number): number => {
  const i = Math.max(1, FOIL.findIndex(([x]) => x >= c));
  const [x0, t0] = FOIL[i - 1];
  const [x1, t1] = FOIL[i];
  return t0 + ((t1 - t0) * (c - x0)) / (x1 - x0);
};

interface Frame3 {
  at(out: number, s: number, lift: number): [number, number, number];
}
function frameOf(f: Surface3, mid: number, side: number): Frame3 {
  const a = ((f.tilt ?? 0) * Math.PI) / 180;
  const x = f.x ?? 0;
  const y = f.y ?? 0;
  return { at: (out, s, lift) => [(x + Math.cos(a) * out - Math.sin(a) * lift) * side, y + Math.sin(a) * out + Math.cos(a) * lift, s - mid] };
}
function ribAt(ribs: readonly Rib[], out: number): Rib {
  const i = Math.max(1, Math.min(ribs.length - 1, ribs.findIndex((r) => r[0] >= out)));
  const a = ribs[i - 1];
  const b = ribs[i];
  const t = (out - a[0]) / (b[0] - a[0]);
  return [out, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
}

function panel(ribs: readonly Rib[], fr: Frame3, puff = 0): G {
  const n = FOIL.length * 2;
  const pos: number[] = [];
  const idx: number[] = [];
  for (const [out, lead, trail, thick] of ribs) {
    for (const up of [1, -1]) {
      const list = up > 0 ? FOIL : [...FOIL].reverse();
      for (const [c, t] of list) pos.push(...fr.at(out, lead + (trail - lead) * c, up * (t * thick + puff)));
    }
  }
  for (let j = 0; j < ribs.length - 1; j += 1) {
    for (let i = 0; i < n; i += 1) {
      const a = j * n + i;
      const b = j * n + ((i + 1) % n);
      idx.push(a, a + n, b, b, a + n, b + n);
    }
  }
  const e = (ribs.length - 1) * n;
  for (let i = 1; i < n - 1; i += 1) idx.push(e, e + i, e + i + 1);
  return mesh(pos, idx);
}

/** A thin strip lying on both faces of a surface. */
function strip(ribs: readonly Rib[], fr: Frame3, from: number, to: number, c0: number, c1: number): G {
  const pos: number[] = [];
  const idx: number[] = [];
  for (const up of [1, -1]) {
    const base = pos.length / 3;
    const N = 8;
    for (let i = 0; i <= N; i += 1) {
      const [out, lead, trail, thick] = ribAt(ribs, from + ((to - from) * i) / N);
      for (const c of [c0, c1]) pos.push(...fr.at(out, lead + (trail - lead) * c, up * (foilAt(c) * thick + 0.012)));
      if (i < N) {
        const a = base + i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return skin(g);
}

/** A painted area that follows the curve of a surface. `faces`: 1 is the top only. */
function patch(ribs: readonly Rib[], fr: Frame3, from: number, to: number, c0: number, c1: number, faces: readonly number[] = [1, -1]): G {
  const pos: number[] = [];
  const idx: number[] = [];
  const N = 12;
  const M = 10;
  for (const up of faces) {
    const base = pos.length / 3;
    for (let i = 0; i <= N; i += 1) {
      const [out, lead, trail, thick] = ribAt(ribs, from + ((to - from) * i) / N);
      for (let k = 0; k <= M; k += 1) {
        const c = c0 + ((c1 - c0) * k) / M;
        pos.push(...fr.at(out, lead + (trail - lead) * c, up * (foilAt(c) * thick + 0.016)));
        if (i < N && k < M) {
          const a = base + i * (M + 1) + k;
          idx.push(a, a + 1, a + M + 1, a + 1, a + M + 2, a + M + 1);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return skin(g);
}

/** A claw mark: starts wide beside the canopy, then curves back and down to a point. */
function claw(body: readonly Slice[], mid: number, side: number, s0: number, lean: number, width: number, a0: number, a1: number): G {
  const pos: number[] = [];
  const idx: number[] = [];
  const N = 16;
  const M = 3;
  for (let i = 0; i <= N; i += 1) {
    const u = i / N;
    const ang = ((a0 + (a1 - a0) * u) * Math.PI) / 180;
    for (let k = 0; k <= M; k += 1) {
      const s = s0 + lean * u ** 1.7 + (k / M - 0.5) * width * (1 - u) ** 0.75;
      const n = Math.max(1, body.findIndex((q) => q.s >= s));
      const p = body[n - 1];
      const q = body[n];
      const t = Math.min(1, Math.max(0, (s - p.s) / (q.s - p.s)));
      const mix = (f: (z: Slice) => number): number => f(p) + (f(q) - f(p)) * t;
      const c = Math.cos(ang);
      const h = Math.sin(ang);
      const e = 2 / mix((z) => (h >= 0 ? z.et : z.eb) ?? 2);
      pos.push(Math.abs(c) ** e * (mix((z) => z.w) + 0.02) * side, mix((z) => z.y ?? 0) + Math.sign(h) * Math.abs(h) ** e * (mix((z) => (h >= 0 ? z.t : z.b)) + 0.02), s - mid);
      if (i < N && k < M) {
        const a = i * (M + 1) + k;
        idx.push(a, a + 1, a + M + 1, a + 1, a + M + 2, a + M + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return skin(g);
}

/** Bends a straight tail fin into a shark fin: rounded front, hollow back, sharp tip. */
function shark(ribs: readonly Rib[]): Rib[] {
  const [o0, lead, trail, thick] = ribs[0];
  const end = ribs[ribs.length - 1];
  const h = (end[0] - o0) * 1.12;
  const tip = end[2] + 0.55;
  const N = 12;
  return Array.from({ length: N + 1 }, (_, i): Rib => {
    const t = i / N;
    const front = lead + (tip - 0.12 - lead) * (0.42 * t + 0.58 * t ** 2.3);
    const back = trail + (tip - trail) * t ** 2.6 - Math.sin(Math.PI * Math.min(1, t * 1.12)) * (trail - lead) * 0.13 * (t < 0.893 ? 1 : 0);
    return [o0 + h * t, front, Math.max(front + 0.1, back), thick * (1 - t * 0.8)];
  });
}

function rod(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, seg = 8): G {
  const g = new THREE.CylinderGeometry(r1, r0, a.distanceTo(b), seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return skin(g);
}

export interface JetParts {
  hull: G;
  /** Radome and other dark, matte pieces. */
  trim: G;
  /** Bare metal: nozzles and probes. */
  metal: G;
  /** Openings, hinge lines and the cockpit tub. */
  dark: G;
  /** Claw marks, canopy frame, vents and engine rings. */
  red: G;
  /** Edge panels, nose tip and flight suits. */
  blue: G;
  /** Intake lips and grilles. */
  yellow: G;
  stores: G;
  glass: G;
  pilot: G;
  marks: G;
  tips: THREE.Vector3[];
  pipes: Array<{ at: THREE.Vector3; rx: number; ry: number }>;
  length: number;
}

export function buildJet(index: number): JetParts {
  const j = AIRFRAMES[Math.max(0, Math.min(AIRFRAMES.length - 1, index))];
  const mid = j.length * 0.53;
  const hull: G[] = [];
  const trim: G[] = [];
  const metal: G[] = [];
  const dark: G[] = [];
  const red: G[] = [];
  const blue: G[] = [];
  const yellow: G[] = [];
  const pilot: G[] = [];
  const stores: G[] = [];
  const marks: G[] = [];
  const v = (x: number, y: number, s: number): THREE.Vector3 => new THREE.Vector3(x, y, s - mid);

  hull.push(hullOf(j.body, mid));
  // The radome is a thin shell over the nose, so the hull below stays one smooth piece.
  const nose = j.body.map((r) => ({ ...r, w: r.w * 1.012 + 0.004, t: r.t * 1.012 + 0.004, b: r.b * 1.012 + 0.004 }));
  trim.push(hullOf(nose, mid, 1, 32, j.body[j.radome - 1].s));
  const tipped = j.body.map((r) => ({ ...r, w: r.w * 1.03 + 0.008, t: r.t * 1.03 + 0.008, b: r.b * 1.03 + 0.008 }));
  blue.push(hullOf(tipped, mid, 1, 32, j.body[1].s));
  const body = refine(j.body);
  if (j.pitot) metal.push(rod(v(0, j.body[0].y ?? 0, 0.15), v(0, j.body[0].y ?? 0, -j.pitot), 0.045, 0.015));

  for (const e of j.extra ?? []) {
    for (const side of e.mirror ? [1, -1] : [1]) {
      hull.push(hullOf(e.rings, mid, side));
      if (!e.mouth) continue;
      // Open, dark duct set just inside the intake lip.
      const r = e.rings[0];
      const lip = 0.05;
      dark.push(hullOf([{ ...r, s: r.s - 0.012, w: r.w - lip, t: r.t - lip, b: r.b - lip }, { ...r, s: r.s + 0.01, w: r.w - lip, t: r.t - lip, b: r.b - lip }].map((q) => q), mid, side));
      const inner = { ...r, s: r.s - 0.014, w: 0.01, t: 0.01, b: 0.01 };
      yellow.push(hullOf([{ ...r, s: r.s + 0.004, w: r.w + 0.035, t: r.t + 0.035, b: r.b + 0.035 }, { ...r, s: r.s + 0.34, w: r.w + 0.03, t: r.t + 0.03, b: r.b + 0.03 }], mid, side));
      const bars = r.w > 0.5 ? 3 : 2;
      for (let k = 1; k <= bars; k += 1) {
        const bx = ((r.x ?? 0) + r.w * 0.86 * ((k / (bars + 1)) * 2 - 1)) * side;
        yellow.push(rod(v(bx - 0.09 * side, (r.y ?? 0) - r.b * 0.88, r.s - 0.02), v(bx + 0.09 * side, (r.y ?? 0) + r.t * 0.88, r.s - 0.02), 0.045, 0.045, 6));
      }
      dark.push(hullOf([inner, { ...r, s: r.s - 0.012, w: r.w - lip, t: r.t - lip, b: r.b - lip }], mid, side));
    }
  }

  const tips: THREE.Vector3[] = [];
  const flat = j.surfaces.filter((f) => Math.abs(f.tilt ?? 0) < 20);
  const span = (f: Surface3): number => f.ribs[f.ribs.length - 1][0];
  const wing = flat.reduce((a, b) => (span(b) > span(a) ? b : a));
  j.surfaces.forEach((raw) => {
    const f = raw.number ? { ...raw, ribs: shark(raw.ribs) } : raw;
    const end = f.ribs[f.ribs.length - 1];
    const start = f.ribs[0][0];
    const reach = end[0] - start;
    for (const side of f.single ? [1] : [1, -1]) {
      const fr = frameOf(f, mid, side);
      hull.push(panel(f.ribs, fr));
      if (f.flap) dark.push(strip(f.ribs, fr, start + reach * (f.tilt ? 0.12 : 0.24), end[0] - reach * 0.12, 0.765, 0.785));
      if (raw === wing) {
        // Two blue panels along the trailing edge, or the leading edge of a scalloped wing.
        if (f.ribs.length > 6) blue.push(patch(f.ribs, fr, 2.4, 4.6, 0.015, 0.12), patch(f.ribs, fr, 4.9, 7, 0.02, 0.16));
        else blue.push(patch(f.ribs, fr, start + reach * 0.3, start + reach * 0.58, 0.8, 0.985), patch(f.ribs, fr, start + reach * 0.62, start + reach * 0.92, 0.8, 0.985));
      }
      for (const [o0, o1, c0, c1] of f.vents ?? []) {
        for (let k = 0; k < 3; k += 1) red.push(patch(f.ribs, fr, o0 + ((o1 - o0) * k) / 3 + 0.03, o0 + ((o1 - o0) * (k + 1)) / 3 - 0.03, c0, c1, [1]));
      }
      if (f.number) blue.push(patch(f.ribs, fr, start + reach * 0.1, start + reach * 0.36, 0.74, 0.96), patch(f.ribs, fr, start + reach * 0.4, start + reach * 0.72, 0.74, 0.96));
      if (f.number) {
        const mk = (up: number): void => {
          const o0 = start + reach * 0.36;
          const o1 = start + reach * 0.62;
          const m = ribAt(f.ribs, (o0 + o1) / 2);
          const c = m[1] + (m[2] - m[1]) * 0.44;
          const half = (o1 - o0) * 0.62;
          const lift = up * (ribAt(f.ribs, o0)[3] + 0.02);
          const flip = up * side > 0 ? 1 : -1;
          const pts = [fr.at(o0, c - half * flip, lift), fr.at(o0, c + half * flip, lift), fr.at(o1, c + half * flip, lift), fr.at(o1, c - half * flip, lift)];
          const g = new THREE.BufferGeometry();
          const order = [0, 1, 2, 0, 2, 3];
          g.setAttribute("position", new THREE.Float32BufferAttribute(order.flatMap((k) => pts[k]), 3));
          g.setAttribute("uv", new THREE.Float32BufferAttribute(order.flatMap((k) => [[0, 0], [1, 0], [1, 1], [0, 1]][k]), 2));
          g.computeVertexNormals();
          marks.push(g);
        };
        mk(1);
        mk(-1);
      }
      if (!f.tilt && tips.length < 2 && end[0] > 4) tips.push(new THREE.Vector3(...fr.at(end[0], end[2], 0)));
    }
  });
  if (tips.length === 0) tips.push(v(-6.8, 0.1, 9), v(6.8, 0.1, 9));

  const pipes: JetParts["pipes"] = [];
  for (const n of j.nozzles) {
    for (const side of n.x > 0 ? [1, -1] : [1]) {
      const x = n.x * side;
      const ry = n.flat ? n.r * 0.5 : n.r;
      if (n.flat) {
        const box = (s: number, w: number, h: number): Slice => ({ s, x: n.x, y: n.y, w, t: h, b: h, et: 9, eb: 9 });
        metal.push(hullOf([box(n.s, n.r, ry * 1.12), box((n.s + n.end) / 2, n.r, ry), box(n.end, n.r * 0.94, ry * 0.6)], mid, side));
        dark.push(hullOf([box(n.end + 0.004, n.r * 0.84, ry * 0.46), box(n.end + 0.02, n.r * 0.84, ry * 0.46)], mid, side));
      } else {
        // Flat-shaded facets read as nozzle petals.
        const petals = (r0: number, r1: number, s0: number, s1: number): G => {
          const g = new THREE.CylinderGeometry(r1, r0, s1 - s0, 22, 1, true).rotateX(Math.PI / 2).toNonIndexed();
          g.translate(x, n.y, (s0 + s1) / 2 - mid);
          g.computeVertexNormals();
          return skin(g);
        };
        const m = n.s + (n.end - n.s) * 0.45;
        metal.push(petals(n.r * 1.02, n.r * 1.04, n.s, m), petals(n.r * 1.0, n.r * 0.78, m, n.end), petals(n.r * 0.72, n.r * 0.75, m, n.end));
        const back = new THREE.CircleGeometry(n.r * 0.74, 22);
        back.translate(x, n.y, m + 0.1 - mid);
        dark.push(skin(back));
      }
      const ring = (at: number, k: number): Slice => ({ s: at, x: n.x, y: n.y, w: n.r * k, t: ry * (n.flat ? k + 0.12 : k), b: ry * (n.flat ? k + 0.12 : k), ...(n.flat ? { et: 9, eb: 9 } : {}) });
      red.push(hullOf([ring(n.s - 0.7, 1.05), ring(n.s - 0.2, 1.13), ring(n.s + (n.end - n.s) * 0.4, 1.09)], mid, side));
      pipes.push({ at: v(x, n.y, n.end - 0.25), rx: n.r * (n.flat ? 0.8 : 0.7), ry: ry * (n.flat ? 0.5 : 0.7) });
    }
  }

  for (const [x, y, s, long] of j.stores) {
    for (const side of [1, -1]) {
      const r = 0.085;
      const at = (q: number, w: number): Slice => ({ s: s + q, x, y, w, t: w, b: w });
      stores.push(hullOf([at(0, 0.005), at(0.35, r), at(long, r)], mid, side, 12));
      for (const [f0, f1, h] of [[0.55, 0.85, 0.2], [long - 0.5, long - 0.05, 0.26]]) {
        for (const a of [45, 135, 225, 315]) stores.push(panel([[0, s + f0, s + f1, 0.012], [h, s + f0 + 0.2, s + f1, 0.006]], frameOf({ ribs: [], x, y, tilt: a }, mid, side)));
      }
      // Pylon up to the wing, or a rail at the tip.
      if (y < -0.15) hull.push(panel([[0, s + 0.7, s + long - 0.7, 0.05], [Math.abs(y) + 0.06, s + 0.4, s + long - 0.4, 0.05]], frameOf({ ribs: [], x, y: y + 0.06, tilt: 90 }, mid, side)));
    }
  }
  if (j.probe) {
    const [a, b] = j.probe;
    metal.push(rod(v(...a), v(...b), 0.07, 0.05), rod(v(...b), v(b[0], b[1], b[2] - 0.35), 0.06, 0.03));
  }
  if (j.sensor) {
    const g = new THREE.SphereGeometry(0.14, 14, 10);
    g.translate(j.sensor[0], j.sensor[1], j.sensor[2] - mid);
    dark.push(skin(g));
  }

  // Cockpit: tub, seat and pilot under a clear canopy.
  const c = j.canopy;
  const L = c.to - c.from;
  const dome = (k: number, w: number, h: number): Slice => ({ s: c.from + L * k, y: c.y, w: c.w * w, t: c.h * 1.3 * h, b: 0.12 });
  const shape = [dome(0, 0.12, 0.06), dome(0.14, 0.62, 0.42), dome(0.34, 0.95, 0.9), dome(0.5, 1, 1), dome(0.74, 0.86, 0.8), dome(1, 0.28, 0.24)];
  const glass = hullOf(shape, mid);
  // Red sill around the glass, running to a point ahead of it and behind it.
  const sill = (at: number, w: number, t: number): Slice => ({ s: at, y: c.y, w: c.w * w, t: c.h * t, b: 0.14 });
  red.push(hullOf([sill(c.from - 0.75, 0.05, 0.02), sill(c.from + L * 0.06, 0.72, 0.3), sill(c.from + L * 0.34, 1.14, 0.42), sill(c.from + L * 0.55, 1.17, 0.44), sill(c.from + L * 0.85, 0.96, 0.5), sill(c.to + 0.1, 0.62, 0.5), sill(c.to + 1.5, 0.05, 0.1)], mid));
  dark.push(hullOf(shape.map((r) => ({ ...r, w: r.w * 0.93, t: r.t * 0.46, b: 0.1 })), mid));
  const hoop = (at: number): void => {
    const i = Math.max(1, shape.findIndex((r) => r.s >= at));
    const a = shape[i - 1];
    const b = shape[i];
    const t = smooth((at - a.s) / (b.s - a.s));
    const w = a.w + (b.w - a.w) * t + 0.035;
    const h = a.t + (b.t - a.t) * t + 0.05;
    // A thin arch: outer skin, then the same shape a little smaller inside it.
    const N = 20;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let k = 0; k <= N; k += 1) {
      const g = (k / N) * Math.PI;
      for (const [z, m] of [[-0.09, 0.99], [0.09, 1], [0.09, 0.93], [-0.09, 0.92]]) pos.push(Math.cos(g) * w * m, c.y + Math.sin(g) * h * m, at + z - mid);
      if (k < N) for (let e = 0; e < 4; e += 1) idx.push(k * 4 + e, k * 4 + ((e + 1) % 4), k * 4 + 4 + e, k * 4 + ((e + 1) % 4), k * 4 + 4 + ((e + 1) % 4), k * 4 + 4 + e);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    red.push(skin(g));
  };
  for (const k of c.seats === 2 ? [0.3, 0.62] : [0.34]) hoop(c.from + L * k);
  // Claw marks rake back from the canopy.
  for (const k of c.seats === 2 ? [0.12, 0.36, 0.6, 0.84] : [0.16, 0.48, 0.8]) for (const side of [1, -1]) red.push(claw(body, mid, side, c.from + L * k, 0.75, 0.46, 58, -38));
  const ball = (r: number, x: number, y: number, z: number, sy = 1): G => skin(new THREE.SphereGeometry(r, 14, 10).scale(1, sy, 1).translate(x, y, z - mid));
  for (const k of c.seats === 2 ? [0.42, 0.74] : [0.52]) {
    // A cat pilot: blue helmet with ears, red mask, tan muzzle.
    const z = c.from + L * k;
    const y = c.y + c.h * (k > 0.7 ? 0.74 : 0.8);
    dark.push(hullOf([{ s: z + 0.2, y: c.y + 0.2, w: 0.24, t: 0.6, b: 0.2, et: 5, eb: 5 }, { s: z + 0.42, y: c.y + 0.2, w: 0.22, t: 0.62, b: 0.2, et: 5, eb: 5 }], mid));
    blue.push(ball(0.17, 0, y, z), ball(0.24, 0, y - 0.32, z + 0.04, 0.8));
    red.push(ball(0.1, 0, y + 0.03, z - 0.095));
    pilot.push(ball(0.105, 0, y - 0.07, z - 0.115, 0.8), ball(0.05, 0, y - 0.07, z - 0.21));
    for (const side of [1, -1]) pilot.push(skin(new THREE.ConeGeometry(0.06, 0.17, 6).rotateZ(-0.35 * side).translate(0.105 * side, y + 0.2, z - mid)));
  }

  const join = (list: G[]): G => {
    for (const g of list) for (const k of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(k)) g.deleteAttribute(k);
    return list.length ? mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g))) : new THREE.BufferGeometry();
  };
  return {
    hull: join(hull), trim: join(trim), metal: join(metal), dark: join(dark), red: join(red), blue: join(blue), yellow: join(yellow), stores: join(stores), glass, pilot: join(pilot), marks: join(marks), tips, pipes, length: j.length,
  };
}
