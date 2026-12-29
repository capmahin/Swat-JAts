/** The other speedboats: the SB-2 Stiletto, a long racer, the SB-3 Manta on two hulls, and the SB-4 Bulwark, a patrol boat. */
import * as THREE from "three";
import { body } from "./rider";
import { bumper, cleats, fenders, lifeRing, strakes, strip, tabs, towRing, vents } from "./fittings";
import { ball, boxes, dashboard, deckHull, fine, gunShape, join, nozzle, PART, PARTS, racks, rod, rounds, screen, seen, tube, twinHull, wheel, wing, type Crate, type G, type P, type Shape, type Station, type TwinStation } from "./shipyard";
import { Cage } from "./subdivide";

const turret = (x: number, y: number, z: number, r = 0.62): G => new THREE.CylinderGeometry(r, r * 1.28, 0.34, 24).translate(x, y, z);
const seat = (c: Cage, x: number, w: number, z: number, floor: number, high = 1.62, box = 0): void => {
  if (box > 0) boxes(c, PART.paint, x, [[z - 0.6, w * 0.7, floor - box, floor + 0.2], [z, w * 0.74, floor - box, floor + 0.2], [z + 0.7, w * 0.7, floor - box, floor + 0.2]]);
  boxes(c, PART.leather, x, [[z - 0.75, w * 0.96, floor, floor + 0.7], [z, w, floor, floor + 0.6], [z + 0.45, w, floor, floor + 0.66]]);
  boxes(c, PART.leather, x, [[z + 0.42, w, floor, floor + high], [z + 0.65, w, floor, floor + high + 0.12], [z + 0.95, w * 0.94, floor, floor + high - 0.05]]);
};
const sideRail = (list: readonly (readonly [number, number, number])[], r: number): G[] => [-1, 1].map((s) => tube(list.map(([x, y, z]): P => [s * x, y, z]), r, 60));

/* ---------------------------------- SB-2 --------------------------------- */

const NEEDLE: readonly Station[] = [
  [-14.4, 1.62, 0.05, 1.72, 0.1, 2.02, 0.04, 2.06], [-12.0, 0.62, 0.36, 1.05, 0.72, 2.0, 0.4, 2.14], [-8.6, -0.3, 0.92, 0.42, 1.38, 1.94, 0.85, 2.2], [-5.0, -0.78, 1.42, 0.04, 1.86, 1.82, 1.15, 2.16],
  [-1.4, -0.94, 1.7, -0.18, 2.1, 1.68, 1.25, 1.98], [2.0, -0.98, 1.82, -0.3, 2.2, 1.56, 1.25, 1.8], [5.4, -0.95, 1.84, -0.35, 2.16, 1.46, 1.15, 1.68], [9.0, -0.9, 1.8, -0.36, 2.04, 1.38, 1.05, 1.54], [12.0, -0.82, 1.7, -0.34, 1.84, 1.3, 0.95, 1.42],
];

export function stiletto(): Shape {
  const c = new Cage();
  // A low spine runs over the foredeck into the screen, and on behind the driver as a long tail with a shark fin.
  boxes(c, PART.paint, 0, [[-9.2, 0.12, 2.0, 2.28], [-6.2, 0.42, 1.9, 2.62], [-3.4, 0.82, 1.8, 2.72], [-1.7, 1.0, 1.7, 2.5]]);
  boxes(c, PART.paint, 0, [[2.3, 0.92, 1.4, 2.7], [3.0, 1.05, 1.4, 3.16], [5.2, 0.92, 1.3, 2.98], [8.2, 0.62, 1.2, 2.34], [11.2, 0.26, 1.15, 1.72]]);
  boxes(c, PART.paint, 0, [[5.6, 0.05, 2.5, 2.98], [7.4, 0.09, 2.1, 3.6], [9.4, 0.1, 1.7, 4.0], [10.5, 0.05, 1.6, 3.96]]);
  for (const s of [-1, 1]) {
    boxes(c, PART.paint, s * 1.06, [[2.6, 0.24, 1.6, 2.3], [3.4, 0.32, 1.55, 2.5], [6.0, 0.24, 1.4, 2.16], [8.2, 0.1, 1.3, 1.7]]);
    boxes(c, PART.paint, s * 1.86, [[8.6, 0.05, 1.2, 1.6], [9.6, 0.09, 1.15, 2.6], [10.6, 0.1, 1.1, 3.42], [11.7, 0.06, 1.1, 3.5]]);
  }
  wing(c, PART.paint, 2.55, 3.02, 10.3, 1.5, 0.1);
  // Small wings at the bow keep it down.
  for (const s of [-1, 1]) boxes(c, PART.paint, s * 1.5, [[-10.6, 0.62, 1.94, 2.0], [-10.1, 0.86, 1.92, 2.06], [-9.4, 0.88, 1.96, 2.04]]);
  seat(c, 0, 0.78, 0.9, 0.5);
  const { glass, frame } = screen(1.2, 2.0, 2.98, -1.7, 0.95, 2.2);
  const board = dashboard(2.1, [0, 1.86, -0.95]);
  const helm = wheel(0, 2.02, -0.16, -0.95);
  const crew = [body({ size: 2, hip: [0, 1.32, 1.02], bend: [-0.12, 0.2], ...helm.grip, elbow: [0.72, 1.7, 0.7], knee: [0.34, 2.2, 0], foot: [0.26, 0.72, -0.35], toe: 0.08, sole: 0.35, low: -0.015, high: 0.035, free: 0 })];
  const air = vents(NEEDLE, 5.6, 0.55, 5, 0.62);
  const pipes = [-0.72, 0.72].map((x): P => [x, 0.22, 12.2]);
  const jets = pipes.map((p) => nozzle(p, 0.36));
  return {
    hull: deckHull(NEEDLE, { half: 1.9, deck: 1.1, low: -1.1, high: 1.6, from: -13.2, step: 3.1 }, [4, 5, 0.5]).build(rounds, PARTS),
    fit: c.build(fine, PARTS, 50), glass,
    chrome: join([
      ...sideRail(NEEDLE.map(([z, , , , gx, gy]) => [gx * 0.985 + 0.03, gy - 0.08, z]), 0.055), tube(frame.map(([x, y, z]): P => [x, y - 0.02, z]), 0.04, 40), helm.column, ...jets.map((j) => j.ring), ...air.chrome, ...cleats(NEEDLE, [-8.4, 0.4, 10.8], 0.34), ...towRing(1.86, -13.2, 0.16),
      // Six open pipes, three on each side.
      ...[-1, 1].flatMap((s) => [3.4, 4.3, 5.2].map((z) => tube([[s * 1.2, 2.1, z], [s * 1.58, 2.3, z + 0.35], [s * 1.74, 2.26, z + 1], [s * 1.8, 2.2, z + 1.9]], 0.11, 18, 10))),
    ]),
    dark: join([...jets.map((j) => j.hole), board.box, ...racks(2.36, 1.95, 4.6, 3, 1.9, 0.45), new THREE.BoxGeometry(1.1, 0.22, 0.5).translate(0, 2.92, 2.55), ...air.dark, ...strakes(NEEDLE, [0.4, 0.7], 0.07), ...tabs(NEEDLE, 0.7)]),
    dials: board.dials, crew, helm: helm.helm,
    base: join([turret(0, 2.6, -6.4, 0.5)]), gun: gunShape(), gunAt: [0, 2.94, -6.4], gunSize: 0.82,
    lamps: [[ball([-0.42, 2.18, -12.1], 0.09), "#ff2a18"], [ball([0.42, 2.18, -12.1], 0.09), "#19ff5a"], [ball([0, 3.72, 9.95], 0.09), "#fff2d0"], ...[-1, 1].map((s): [G, string] => [new THREE.BoxGeometry(0.5, 0.08, 0.06).translate(s * 1.1, 1.12, 12.04), "#ff3a20"]), [join(strip(NEEDLE, -8.8, 3.4, 0.035)), "glow", 1.7]],
    solids: [[[0, 2.1, 5.2], [0.95, 0.95, 2.8], "paint"], [[0, 1.5, 1.5], [0.8, 0.85, 0.3], "hide"], ...seen(crew[0]), [[0, 2.2, -3.8], [0.8, 0.5, 2.2], "paint"], [[0, 3.18, 11.0], [2.55, 0.12, 0.75], "paint"], [[0, 2.94, -6.4], [0.5, 0.35, 0.62], 0.05]],
    crate: { half: 1.9, deck: 1.1, low: -1.1, high: 1.6, from: -13.2, step: 3.1 },
    pipes, pipe: 0.36, tips: [[-2.5, 3.15, 11.4], [2.5, 3.15, 11.4]], length: 25.6,
  };
}

/* ---------------------------------- SB-3 --------------------------------- */

const TWIN: readonly TwinStation[] = [
  [-11.9, 5.4, 1.72, 2.62, 2.86, 1.42, 3.02, 1.56, 3.08, 2.0, 2.84, 2.06], [-10.2, 4.7, 1.5, 2.42, 2.95, 0.5, 3.45, 1.05, 3.62, 2.06, 2.7, 2.24], [-7.6, 3.0, 1.25, 2.28, 3.0, -0.35, 3.76, 0.36, 4.02, 2.02, 2.4, 2.36], [-4.4, 1.1, 1.05, 2.2, 3.05, -0.78, 3.94, 0, 4.22, 1.92, 2.0, 2.34],
  [-1.0, 0, 0.95, 2.15, 3.05, -0.94, 3.98, -0.2, 4.26, 1.82, 1.7, 2.2], [2.4, 0, 0.9, 2.15, 3.05, -0.98, 3.98, -0.3, 4.2, 1.72, 1.7, 2.04], [6.0, 0, 0.9, 2.2, 3.05, -0.92, 3.9, -0.32, 4.1, 1.62, 1.7, 1.9], [9.6, 0, 0.95, 2.25, 3.05, -0.82, 3.78, -0.3, 3.94, 1.52, 1.7, 1.78],
];

export function manta(): Shape {
  const c = new Cage();
  const crate: Crate = { half: 4, deck: 2, low: -1.1, high: 1.8, from: -10.4, step: 2.9 };
  // A pod with an engine on each hull.
  for (const s of [-1, 1]) {
    boxes(c, PART.paint, s * 3.02, [[-4.8, 0.2, 1.9, 2.3], [-3.2, 0.56, 1.8, 2.95], [0.5, 0.72, 1.7, 3.12], [5.2, 0.66, 1.5, 2.84], [8.4, 0.4, 1.4, 2.2]]);
    boxes(c, PART.paint, s * 3.78, [[5.4, 0.06, 1.5, 1.8], [7.2, 0.11, 1.45, 3.3], [8.6, 0.13, 1.4, 4.5], [10.2, 0.08, 1.4, 4.7]]);
    seat(c, s * 0.76, 0.6, 1.0, 0.7, 1.5);
  }
  // The body between them ends in a hump behind the seats.
  boxes(c, PART.paint, 0, [[-5.6, 0.3, 2.1, 2.45], [-3.6, 1.0, 2.0, 2.86], [-1.5, 1.42, 1.9, 2.72]]);
  boxes(c, PART.paint, 0, [[2.5, 1.35, 1.7, 2.7], [3.4, 1.42, 1.6, 3.0], [6.0, 1.05, 1.5, 2.6], [8.8, 0.5, 1.4, 1.95]]);
  wing(c, PART.paint, 4.3, 4.0, 8.35, 1.8, 0.4, 0.3);
  // The front wing hangs between the two bows.
  wing(c, PART.paint, 2.75, 1.72, -9.3, 0.95, 0.12);
  const { glass, frame } = screen(1.62, 2.1, 3.12, -1.6, 0.85, 1.6);
  const board = dashboard(2.7, [0, 1.98, -0.95]);
  const helm = wheel(-0.76, 2.14, -0.08, -0.95);
  const crew = [body({ size: 2, hip: [-0.76, 1.52, 1.12], bend: [-0.1, 0.2], ...helm.grip, elbow: [0.72, 1.85, 0.8], knee: [0.32, 2.4, 0.1], foot: [0.26, 0.92, -0.25], toe: 0.08, sole: 0.35, low: -0.015, high: 0.035, free: 0, peak: true })];
  const flanks = TWIN.map((r): Station => [r[0], r[5], r[6], r[7], r[8], r[9], r[10], r[11]]);
  const air = vents(flanks, 5.0, 0.55, 5, 0.66);
  const pipes = [-3.05, 3.05].map((x): P => [x, 0.25, 9.9]);
  const jets = pipes.map((p) => nozzle(p, 0.44));
  return {
    hull: twinHull(TWIN, crate, [4, 5, 0.7]).build(rounds, PARTS),
    fit: c.build(fine, PARTS, 50), glass,
    chrome: join([
      ...sideRail(TWIN.map((r) => [r[8] * 0.985 + 0.04, r[9] - 0.08, r[0]]), 0.065), tube(frame.map(([x, y, z]): P => [x, y - 0.02, z]), 0.045, 40), helm.column, ...jets.map((j) => j.ring), ...air.chrome, ...cleats(flanks, [-6.8, 1.4, 8.6], 0.36),
      ...[-1, 1].flatMap((s) => [-0.36, 0.36].map((d) => tube([[s * 3.02 + d, 2.7, 4.4], [s * 3.02 + d * 1.5, 3.02, 5.4], [s * 3.02 + d * 1.6, 2.86, 7.2], [s * 3.02 + d * 1.6, 2.74, 8.6]], 0.13, 24, 10))),
      // A ring around each intake.
      ...[-1, 1].map((s) => new THREE.TorusGeometry(0.42, 0.05, 8, 24).scale(1, 0.8, 1).translate(s * 3.02, 2.5, -3.98)),
    ]),
    dark: join([...air.dark, ...tabs(flanks, 0.8), ...jets.map((j) => j.hole), board.box, ...racks(1.84, 2.62, 4.6, 3, 1.5, 0.5), ...[-1, 1].map((s) => new THREE.SphereGeometry(0.42, 18, 12).scale(1, 0.8, 0.5).translate(s * 3.02, 2.5, -3.9))]),
    dials: board.dials, crew, helm: helm.helm,
    base: join([turret(0, 2.72, -4.2)]), gun: gunShape(), gunAt: [0, 3.14, -4.2], gunSize: 1,
    lamps: [[ball([-3.1, 2.12, -11.2], 0.11), "#ff2a18"], [ball([3.1, 2.12, -11.2], 0.11), "#19ff5a"], [ball([0, 4.7, 9.2], 0.1), "#fff2d0"], ...[-1, 1].map((s): [G, string] => [new THREE.BoxGeometry(0.9, 0.1, 0.06).translate(s * 3.05, 1.18, 9.64), "#ff3a20"]), [join(strip(flanks, -8.2, 2.6, 0.038)), "glow", 1.7]],
    solids: [[[-3.02, 2.3, 1.6], [0.68, 0.72, 5.4], "paint"], [[3.02, 2.3, 1.6], [0.68, 0.72, 5.4], "paint"], [[0, 2.15, 4.6], [1.25, 0.7, 2.6], "paint"], [[0, 1.6, 1.55], [1.4, 0.8, 0.28], "hide"], ...seen(crew[0], "lip"), [[0, 4.4, 9.4], [4.3, 0.16, 0.9], "paint"]],
    crate, pipes, pipe: 0.44, tips: [[-4.2, 4.1, 10], [4.2, 4.1, 10]], length: 22,
  };
}

/* ---------------------------------- SB-4 --------------------------------- */

const PATROL: readonly Station[] = [
  [-11.8, 1.9, 0.3, 2.3, 0.62, 3.3, 0.3, 3.32], [-10.1, 0.5, 1.05, 1.45, 1.95, 3.2, 1.2, 3.3], [-7.4, -0.55, 1.9, 0.55, 2.85, 2.98, 1.9, 3.1], [-4.4, -1.0, 2.5, 0.06, 3.32, 2.74, 2.2, 2.84],
  [-1.6, -1.12, 2.76, -0.2, 3.5, 2.48, 2.3, 2.54], [1.6, -1.12, 2.86, -0.3, 3.52, 2.28, 2.3, 2.34], [4.8, -1.08, 2.86, -0.34, 3.42, 2.12, 2.2, 2.18], [8.0, -1.0, 2.8, -0.34, 3.22, 2.0, 2.1, 2.06], [10.8, -0.92, 2.7, -0.32, 3.02, 1.92, 1.9, 1.98],
];

export function bulwark(): Shape {
  const c = new Cage();
  const crate: Crate = { half: 2.9, deck: 2, low: -1.1, high: 2.3, from: -11, step: 2.7 };
  // Wheelhouse front, roof on four posts, mast.
  boxes(c, PART.paint, 0, [[-3.6, 1.2, 2.4, 2.9], [-2.7, 1.9, 2.3, 3.5], [-1.9, 2.05, 2.2, 3.55]]);
  boxes(c, PART.paint, 0, [[-1.9, 1.7, 5.0, 5.16], [-1.1, 2.1, 4.98, 5.34], [2.4, 2.1, 4.98, 5.36], [4.2, 1.8, 5.02, 5.22]]);
  for (const s of [-1, 1]) {
    seat(c, s * 1.0, 0.66, 0.9, 1.3, 1.7, 0.4);
    // Three outboard engines stand at the stern; two of them here.
    boxes(c, PART.paint, s * 1.75, [[10.6, 0.42, 1.5, 2.6], [11.2, 0.54, 1.3, 3.05], [12.2, 0.48, 1.35, 2.95], [12.7, 0.3, 1.5, 2.5]]);
  }
  boxes(c, PART.paint, 0, [[10.6, 0.42, 1.5, 2.6], [11.2, 0.54, 1.3, 3.05], [12.2, 0.48, 1.35, 2.95], [12.7, 0.3, 1.5, 2.5]]);
  boxes(c, PART.leather, 0, [[5.9, 1.5, 1.9, 2.7], [6.6, 1.6, 1.9, 2.95], [8.6, 1.5, 1.8, 2.8]]);
  const { glass, frame } = screen(2.0, 3.5, 5.0, -2.2, 0.5, 1.3);
  const board = dashboard(3.2, [0, 3.0, -1.5]);
  const hull = deckHull(PATROL, crate, [4, 6, 0.95]).build(rounds, PARTS);
  const air = vents(PATROL, 5.6, 0.42, 5, 0.6);
  const helm = wheel(-1.0, 3.02, -0.28, -1.5);
  const sit = { size: 2.25, bend: [-0.06, 0.16], ...helm.grip, elbow: [0.8, 2.5, 0.7], knee: [0.36, 3.2, 0], foot: [0.28, 1.2, -0.3], toe: 0.1, sole: 0.3, low: -0.015, high: 0.035, free: 0 } as const;
  // The second one of the crew holds on to a rail.
  const crew = [body({ ...sit, hip: [-1.0, 2.1, 1.04] }), body({ ...sit, hip: [1.0, 2.1, 1.04], hand: [0.36, 2.98, -0.3], bar: [1, 0, 0], thick: 0.045, mate: true })];
  const pipes = [-1.75, 0, 1.75].map((x): P => [x, 0.1, 12.2]);
  return {
    hull,
    fit: c.build(fine, PARTS, 50), glass,
    chrome: join([
      tube(frame.map(([x, y, z]): P => [x, y - 0.02, z]), 0.05, 40), helm.column, tube([[0.4, 2.7, -1.35], [0.42, 2.98, -0.4], [0.6, 2.98, -0.3], [1.4, 2.98, -0.3], [1.58, 2.98, -0.4], [1.6, 2.7, -1.35]], 0.045, 40),
      ...[-1, 1].flatMap((s) => [
        rod([s * 1.95, 3.3, -1.3], [s * 1.95, 5.05, -0.9], 0.07), rod([s * 1.95, 2.2, 3.7], [s * 1.9, 5.05, 3.4], 0.08),
        // Rails around the foredeck, and the arch at the stern.
        tube([[s * 0.8, 3.3, -11], [s * 1.5, 4.0, -10.2], [s * 2.35, 3.95, -7.6], [s * 2.75, 3.75, -4.8], [s * 2.75, 2.8, -4.1]], 0.05, 36), rod([s * 2.05, 3.2, -8.8], [s * 2.0, 3.95, -8.8], 0.04), rod([s * 2.5, 2.95, -6.4], [s * 2.5, 3.85, -6.4], 0.04),
      ]),
      tube([[-0.8, 3.3, -11], [0, 3.9, -11.3], [0.8, 3.3, -11]], 0.05, 20), tube([[-2.5, 2, 9], [-2.4, 4.3, 9.3], [0, 4.6, 9.4], [2.4, 4.3, 9.3], [2.5, 2, 9]], 0.08, 40),
      rod([0, 5.3, 2.4], [0, 7.2, 2.7], 0.07, 0.04), rod([-0.9, 6.5, 2.6], [0.9, 6.5, 2.6], 0.04), rod([1.7, 5.3, 2.6], [1.9, 8.4, 3.2], 0.025, 0.01), ...air.chrome, ...cleats(PATROL, [-8.2, 9.6], 0.42), ...towRing(2.5, -10.9, 0.2),
    ]),
    dark: join([
      // The rubber collar all around, the radar, the propeller shafts.
      bumper(PATROL, 0.1, 0.26, 0.34, hull, 150), ...air.dark, ...strakes(PATROL, [0.4, 0.72], 0.08), ...tabs(PATROL, 0.8), ...fenders(PATROL, [-3.4, 3.6, 7.2], 0.62), new THREE.BoxGeometry(2.0, 0.3, 0.32).translate(0, 7.2, 2.7), new THREE.CylinderGeometry(0.55, 0.6, 0.42, 24).translate(-0.95, 5.55, 1.0),
      ...pipes.flatMap(([x]) => [rod([x, 1.5, 11.6], [x, -0.7, 11.8], 0.2, 0.14), new THREE.SphereGeometry(0.24, 14, 10).scale(1, 1, 2.2).translate(x, 0.05, 11.95), new THREE.BoxGeometry(0.9, 0.05, 0.6).translate(x, 0.45, 12)]),
      board.box, ...racks(2.2, 3.1, 7.4, 3, 1.9, 0.8),
    ]),
    dials: board.dials, crew, helm: helm.helm, rings: join([-1, 1].map((s) => lifeRing(s * 2.12, 4.05, 3.45, 0.42, 1))),
    base: join([turret(0, 3.32, -6.8, 0.85)]), gun: gunShape(), gunAt: [0, 3.95, -6.8], gunSize: 1.35,
    lamps: [[ball([-1.2, 3.62, -10.1], 0.12), "#ff2a18"], [ball([1.2, 3.62, -10.1], 0.12), "#19ff5a"], [ball([0, 7.45, 2.7], 0.11), "#fff2d0"], ...[-1.3, -0.45, 0.45, 1.3].map((x): [G, string] => [new THREE.BoxGeometry(0.5, 0.16, 0.08).translate(x, 5.36, -1.7), "#fff0cc"]), [join(strip(PATROL, -7.4, 3.4, 0.04)), "glow", 1.7]],
    solids: [[[0, 5.18, 1.2], [2.1, 0.18, 3.0], "paint"], [[0, 2.95, -2.6], [1.95, 0.55, 0.9], "paint"], [[0, 2.0, 1.6], [1.65, 1.0, 0.3], "hide"], ...seen(crew[0]), ...seen(crew[1]).slice(0, 1), [[0, 2.2, 11.7], [2.3, 0.8, 0.95], "paint"], [[0, 3.95, -6.8], [0.85, 0.55, 1.0], 0.05], [[0, 2.4, 7.4], [1.55, 0.5, 1.4], "hide"]],
    crate, pipes, pipe: 0.3, tips: [[-3, 2.4, 10.8], [3, 2.4, 10.8]], length: 24.6,
  };
}
