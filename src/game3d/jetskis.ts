/** Jet skis: the JS-1 Wasp, the long JS-2 Mako, and the JS-3 Hopper, which is ridden standing. */
import * as THREE from "three";
import { body, type Helm } from "./rider";
import { bumper, cleats, strakes, strip, tabs, towRing, vents } from "./fittings";
import { ball, boxes, dashboard, deckHull, fine, gunShape, join, nozzle, PART, PARTS, racks, rod, rounds, screen, seen, tube, type Crate, type G, type P, type Shape, type Station } from "./shipyard";
import { Cage } from "./subdivide";

/** Handlebar with grips on a column. It turns around the column, with the hands on it. */
const bars = (w: number, y: number, z: number, foot: P): { column: G; helm: Helm; hand: P; bar: P } => {
  const top: P = [0, y + 0.02, z - 0.06];
  const long = Math.hypot(top[1] - foot[1], top[2] - foot[2]);
  return {
    column: rod(foot, top, 0.08, 0.06),
    helm: {
      chrome: join([tube([[-w, y - 0.06, z + 0.16], [-w * 0.5, y + 0.03, z - 0.02], [0, y + 0.04, z - 0.06], [w * 0.5, y + 0.03, z - 0.02], [w, y - 0.06, z + 0.16]], 0.045, 30), ball([0, y + 0.04, z - 0.06], 0.1, 1.3, 0.7, 1)]),
      dark: join([-1, 1].flatMap((s) => [
        rod([s * w * 0.7, y, z + 0.06], [s * (w + 0.06), y - 0.07, z + 0.18], 0.06), ball([s * (w + 0.06), y - 0.07, z + 0.18], 0.075, 0.6, 1, 1),
        // Brake lever, and the box with the switches.
        rod([s * w * 0.55, y + 0.02, z - 0.08], [s * w * 0.98, y - 0.03, z - 0.04], 0.022), ball([s * w * 0.56, y + 0.03, z], 0.075, 1.3, 1, 1),
      ])),
      at: top, axis: [0, (top[1] - foot[1]) / long, (top[2] - foot[2]) / long], swing: 0.4,
    },
    hand: [w * 0.9, y - 0.04, z + 0.13], bar: [w * 0.3 + 0.06, -0.07, 0.12],
  };
};
const mirrors = (x: number, y: number, z: number): G[] => [-1, 1].flatMap((s) => [tube([[s * 0.4, y - 0.62, z + 0.05], [s * (x - 0.42), y - 0.26, z], [s * (x - 0.12), y - 0.05, z], [s * x, y, z]], 0.032, 14), ball([s * x, y + 0.02, z], 0.17, 1.25, 0.72, 0.6)]);
const turret = (y: number, z: number, r: number): G => new THREE.CylinderGeometry(r, r * 1.3, 0.2, 20).translate(0, y, z);

/* ---------------------------------- JS-1 --------------------------------- */

const WASP: readonly Station[] = [
  [-4.0, 0.72, 0.05, 0.84, 0.12, 1.1, 0.05, 1.14, 0.05], [-3.35, 0.12, 0.4, 0.52, 0.66, 1.12, 0.36, 1.3, 0.1], [-2.3, -0.22, 0.76, 0.18, 1.04, 1.04, 0.62, 1.46, 0.12], [-1.1, -0.38, 0.97, 0.02, 1.24, 0.9, 0.62, 1.2, 0.3],
  [0.1, -0.42, 1.06, -0.08, 1.3, 0.78, 0.8, 0.52, 0.7], [1.3, -0.42, 1.08, -0.1, 1.3, 0.7, 0.82, 0.46, 0.74], [2.5, -0.38, 1.05, -0.1, 1.24, 0.66, 0.78, 0.52, 0.5], [3.6, -0.34, 1.0, -0.08, 1.12, 0.62, 0.7, 0.66, 0.06],
];

export function wasp(): Shape {
  const c = new Cage();
  const crate: Crate = { half: 1.2, deck: 0.7, low: -0.5, high: 0.9, from: -3.7, step: 1.05 };
  boxes(c, PART.paint, 0, [[-3.35, 0.3, 1.0, 1.36], [-2.6, 0.58, 1.1, 1.86], [-1.7, 0.7, 1.1, 2.12], [-1.0, 0.52, 1.1, 2.2], [-0.5, 0.26, 1.1, 1.96]]);
  // Two gills on each side of the hood, and the tail with its stinger.
  for (const s of [-1, 1]) {
    boxes(c, PART.paint, s * 0.78, [[-2.9, 0.06, 1.15, 1.4], [-2.0, 0.17, 1.05, 1.76], [-1.0, 0.15, 0.95, 1.7], [-0.1, 0.05, 0.9, 1.24]]);
    boxes(c, PART.paint, s * 0.62, [[2.2, 0.06, 0.8, 1.3], [3.0, 0.1, 0.75, 1.62], [3.8, 0.05, 0.8, 1.74]]);
  }
  boxes(c, PART.paint, 0, [[2.35, 0.5, 0.7, 1.42], [3.1, 0.46, 0.7, 1.4], [3.9, 0.2, 0.8, 1.24]]);
  boxes(c, PART.leather, 0, [[-0.42, 0.26, 1.1, 1.8], [0.3, 0.36, 0.95, 1.7], [1.25, 0.46, 0.9, 1.72], [1.5, 0.48, 0.9, 1.96], [2.3, 0.44, 0.85, 1.92], [2.75, 0.3, 0.8, 1.55]]);
  const { glass, frame } = screen(0.56, 2.06, 2.66, -1.62, 0.5, 0.55);
  const board = dashboard(1.02, [0, 2.24, -1.02], -0.62);
  const grip = bars(0.66, 2.5, -0.62, [0, 2.0, -0.95]);
  const crew = [body({ size: 2.7, hip: [0, 2.0, 1.02], bend: [0.22, 0.62], hand: grip.hand, bar: grip.bar, thick: 0.06, elbow: [1.05, 2.3, 0.35], knee: [0.86, 2.1, -0.4], foot: [0.86, 0.94, 0.42], toe: 0.12, sole: 0.04, low: -0.01, high: 0.13, free: 1, bare: [true, false], peak: true })];
  const hull = deckHull(WASP, crate, null, true).build(rounds, PARTS);
  const air = vents(WASP, 2.1, 0.52, 4, 0.3);
  const pipes: P[] = [[0, 0.12, 3.82]];
  const jet = nozzle(pipes[0], 0.3);
  return {
    hull, fit: c.build(fine, PARTS, 50), glass,
    chrome: join([grip.column, jet.ring, tube(frame.map(([x, y, z]): P => [x, y - 0.01, z]), 0.02, 24), tube([[-0.4, 1.5, 2.9], [-0.36, 1.86, 3.3], [0.36, 1.86, 3.3], [0.4, 1.5, 2.9]], 0.05, 24), ...mirrors(0.98, 2.3, -1.3), ...air.chrome, ...cleats(WASP, [-2.2, 2.9], 0.26), ...towRing(1.28, -3.5, 0.09)]),
    dark: join([jet.hole, board.box, ...racks(1.42, 0.98, 1.5, 1.7, 1.1, 0.35), bumper(WASP, 0.03, 0.03, 0.075, hull), ...strakes(WASP, [0.42, 0.74], 0.035), ...air.dark, ...tabs(WASP, 0.32)]),
    dials: board.dials, crew, helm: grip.helm,
    base: join([turret(1.72, -2.85, 0.24)]), gun: gunShape(), gunAt: [0, 1.96, -2.85], gunSize: 0.42,
    lamps: [...[-1, 1].map((s): [G, string] => [ball([s * 0.36, 1.32, -3.28], 0.1, 1.5, 0.6, 1), "#eaf6ff"]), [ball([0, 1.12, 3.7], 0.07, 3.4, 0.7, 0.7), "#ff3a20"], [join(strip(WASP, -2.6, 1.3, 0.022)), "glow", 1.7]],
    solids: [[[0, 1.6, -1.6], [0.66, 0.5, 1.3], "paint"], [[0, 1.45, 1.1], [0.44, 0.45, 1.5], "hide"], ...seen(crew[0]), [[0, 1.15, 3.1], [0.5, 0.28, 0.75], "paint"], [[0, 2.42, -0.6], [0.75, 0.07, 0.12], 0.04]],
    crate, pipes, pipe: 0.28, tips: [[-1.1, 0.7, 3.6], [1.1, 0.7, 3.6]], length: 8,
  };
}

/* ---------------------------------- JS-2 --------------------------------- */

const MAKO: readonly Station[] = [
  [-5.3, 0.82, 0.05, 0.92, 0.14, 1.16, 0.05, 1.2, 0.05], [-4.4, 0.1, 0.42, 0.52, 0.74, 1.18, 0.4, 1.42, 0.1], [-3.0, -0.26, 0.84, 0.16, 1.14, 1.1, 0.72, 1.62, 0.12], [-1.5, -0.42, 1.06, 0, 1.36, 0.96, 0.72, 1.36, 0.3],
  [0, -0.46, 1.16, -0.1, 1.44, 0.84, 0.88, 0.54, 0.76], [1.5, -0.46, 1.18, -0.12, 1.46, 0.76, 0.9, 0.48, 0.8], [3.0, -0.42, 1.14, -0.12, 1.4, 0.72, 0.86, 0.54, 0.56], [4.5, -0.36, 1.06, -0.1, 1.24, 0.68, 0.76, 0.72, 0.08],
];

export function mako(): Shape {
  const c = new Cage();
  const crate: Crate = { half: 1.35, deck: 0.8, low: -0.55, high: 1.0, from: -4.9, step: 1.35 };
  // A long snout, an air scoop on top of it, and a shark's fin over the tail.
  boxes(c, PART.paint, 0, [[-4.7, 0.26, 1.05, 1.36], [-3.7, 0.64, 1.2, 1.94], [-2.4, 0.82, 1.2, 2.26], [-1.4, 0.62, 1.2, 2.34], [-0.7, 0.3, 1.2, 2.08]]);
  boxes(c, PART.paint, 0, [[-3.1, 0.24, 1.95, 2.3], [-2.4, 0.28, 2.1, 2.48], [-1.7, 0.16, 2.15, 2.44]]);
  boxes(c, PART.paint, 0, [[2.7, 0.05, 1.5, 1.8], [3.5, 0.1, 1.2, 2.5], [4.4, 0.12, 1.1, 3.0], [4.95, 0.05, 1.3, 3.02]]);
  boxes(c, PART.paint, 0, [[2.75, 0.56, 0.75, 1.55], [3.8, 0.52, 0.75, 1.5], [4.9, 0.24, 0.85, 1.28]]);
  for (const s of [-1, 1]) {
    boxes(c, PART.paint, s * 0.9, [[-3.6, 0.07, 1.25, 1.5], [-2.4, 0.2, 1.1, 1.92], [-1.2, 0.18, 1.0, 1.84], [-0.1, 0.06, 0.95, 1.34]]);
    // Swept fins at the side, like the ones of the fish.
    boxes(c, PART.paint, s * 1.62, [[-0.4, 0.12, 0.88, 0.94], [0.5, 0.34, 0.84, 0.96], [1.6, 0.4, 0.8, 0.9]]);
  }
  boxes(c, PART.leather, 0, [[-0.6, 0.28, 1.2, 1.9], [0.3, 0.4, 1.0, 1.78], [1.35, 0.5, 0.95, 1.8], [1.6, 0.52, 0.95, 2.05], [2.6, 0.48, 0.9, 2.02], [3.1, 0.34, 0.85, 1.65]]);
  const { glass, frame } = screen(0.64, 2.2, 2.92, -2.05, 0.62, 0.65);
  const board = dashboard(1.12, [0, 2.38, -1.3], -0.62);
  const grip = bars(0.7, 2.62, -0.85, [0, 2.1, -1.2]);
  const crew = [body({ size: 2.75, hip: [0, 2.12, 1.05], bend: [0.34, 0.8], hand: grip.hand, bar: grip.bar, thick: 0.06, elbow: [1.1, 2.35, 0.2], knee: [0.92, 2.2, -0.5], foot: [0.92, 1.0, 0.42], toe: 0.12, sole: 0.04, low: -0.01, high: 0.12, free: 1 })];
  const hull = deckHull(MAKO, crate, null, true).build(rounds, PARTS);
  const air = vents(MAKO, 2.7, 0.52, 4, 0.34);
  const pipes: P[] = [[-0.38, 0.12, 4.68], [0.38, 0.12, 4.68]];
  const jets = pipes.map((p) => nozzle(p, 0.26));
  return {
    hull, fit: c.build(fine, PARTS, 50), glass,
    chrome: join([grip.column, ...jets.map((j) => j.ring), tube(frame.map(([x, y, z]): P => [x, y - 0.01, z]), 0.022, 24), ...mirrors(1.08, 2.44, -1.7), ...air.chrome, ...cleats(MAKO, [-3, 3.9], 0.28), ...towRing(1.4, -4.7, 0.1), ...[-1, 1].map((s) => tube([[s * 0.95, 1.35, 0.4], [s * 1.02, 1.3, 1.6], [s * 0.94, 1.28, 3], [s * 0.86, 1.26, 4.6]], 0.1, 26, 10))]),
    dark: join([...jets.map((j) => j.hole), board.box, ...racks(1.62, 1.12, 2.4, 1.9, 1.2, 0.4), bumper(MAKO, 0.03, 0.03, 0.08, hull), ...strakes(MAKO, [0.42, 0.74], 0.04), ...air.dark, ...tabs(MAKO, 0.36),
      // Gills.
      ...[-1, 1].flatMap((s) => [0, 1, 2].map((i) => new THREE.BoxGeometry(0.05, 0.42 - i * 0.05, 0.07).rotateX(0.35).translate(s * 1.09, 1.48, -2.2 + i * 0.32)))]),
    dials: board.dials, crew, helm: grip.helm,
    base: join([turret(1.86, -3.7, 0.28)]), gun: gunShape(), gunAt: [0, 2.14, -3.7], gunSize: 0.5,
    lamps: [...[-1, 1].map((s): [G, string] => [ball([s * 0.42, 1.42, -4.2], 0.1, 0.8, 0.5, 2), "#eaf6ff"]), ...[-1, 1].map((s): [G, string] => [ball([s * 0.2, 1.12, 4.72], 0.07, 2.2, 0.7, 0.7), "#ff3a20"]), [join(strip(MAKO, -3.4, 1.7, 0.024)), "glow", 1.7]],
    solids: [[[0, 1.7, -2.2], [0.78, 0.55, 1.7], "paint"], [[0, 1.5, 1.2], [0.48, 0.5, 1.8], "hide"], ...seen(crew[0], "lip"), [[0, 1.2, 3.8], [0.55, 0.32, 1.0], "paint"], [[0, 2.2, 4.3], [0.1, 0.75, 0.55], "paint"]],
    crate, pipes, pipe: 0.25, tips: [[-1.25, 0.8, 4.5], [1.25, 0.8, 4.5]], length: 10.4,
  };
}

/* ---------------------------------- JS-3 --------------------------------- */

const HOP: readonly Station[] = [
  [-3.3, 0.72, 0.05, 0.82, 0.12, 1.04, 0.05, 1.08, 0.05], [-2.7, 0.14, 0.34, 0.5, 0.56, 1.06, 0.3, 1.2, 0.08], [-1.8, -0.2, 0.64, 0.16, 0.86, 0.98, 0.5, 1.3, 0.1], [-0.8, -0.34, 0.8, 0.02, 0.98, 0.86, 0.56, 1.16, 0.14],
  [0.2, -0.38, 0.86, -0.06, 1.02, 0.78, 0.66, 0.5, 0.04], [1.2, -0.38, 0.88, -0.08, 1.02, 0.72, 0.68, 0.42, 0.02], [2.2, -0.34, 0.86, -0.08, 0.98, 0.66, 0.66, 0.42, 0.02], [3.0, -0.3, 0.82, -0.06, 0.9, 0.56, 0.62, 0.46, 0.02],
];

export function hopper(): Shape {
  const c = new Cage();
  const crate: Crate = { half: 0.95, deck: 0.6, low: -0.45, high: 0.85, from: -3.05, step: 0.87 };
  boxes(c, PART.paint, 0, [[-2.8, 0.26, 0.95, 1.24], [-2.1, 0.48, 1.0, 1.62], [-1.2, 0.56, 1.0, 1.72], [-0.4, 0.46, 0.9, 1.5], [0.05, 0.3, 0.8, 1.15]]);
  // The long arm of the handlebar swings up from the nose.
  boxes(c, PART.paint, 0, [[-2.1, 0.14, 1.5, 1.72], [-1.4, 0.16, 1.82, 2.1], [-0.7, 0.14, 2.28, 2.54], [-0.1, 0.12, 2.66, 2.88]]);
  for (const s of [-1, 1]) boxes(c, PART.leather, s * 0.62, [[0.1, 0.12, 0.7, 1.0], [1.0, 0.13, 0.62, 0.94], [2.4, 0.1, 0.55, 0.78]]);
  const board = dashboard(0.72, [0, 2.78, -0.42], -0.75);
  const grip = bars(0.6, 2.98, -0.08, [0, 2.72, -0.3]);
  const crew = [body({ size: 2.7, hip: [0, 2.3, 1.5], bend: [0.3, 0.62], hand: grip.hand, bar: grip.bar, thick: 0.06, elbow: [1.05, 2.6, 0.85], knee: [0.5, 1.5, 0.2], foot: [0.34, 0.73, 1.45], toe: 0.1, sole: 0, low: -0.2, high: 0.1, free: 1, bare: [true, true], peak: true })];
  const hull = deckHull(HOP, crate, null, true).build(rounds, PARTS);
  const air = vents(HOP, 1.5, 0.52, 4, 0.26);
  const pipes: P[] = [[0, 0.1, 3.2]];
  const jet = nozzle(pipes[0], 0.27);
  return {
    hull, fit: c.build(fine, PARTS, 50), glass: null,
    chrome: join([grip.column, jet.ring, ...air.chrome, ...towRing(1.18, -2.9, 0.08), ...[-1, 1].map((s) => tube([[s * 0.5, 1.3, -1.6], [s * 0.62, 1.45, -1], [s * 0.6, 1.2, -0.3], [s * 0.72, 1.02, 0.4]], 0.06, 20))]),
    dark: join([jet.hole, board.box, ...racks(1.16, 0.96, 0.9, 1.5, 0.85, 0.3), bumper(HOP, 0.025, 0.03, 0.065, hull), ...strakes(HOP, [0.45], 0.032), ...air.dark]),
    dials: board.dials, crew, helm: grip.helm,
    base: join([turret(1.52, -2.4, 0.2)]), gun: gunShape(), gunAt: [0, 1.74, -2.4], gunSize: 0.36,
    lamps: [[ball([0, 1.2, -2.86], 0.09, 2.4, 0.6, 1), "#eaf6ff"], [ball([0, 0.46, 3.04], 0.06, 4, 0.7, 0.7), "#ff3a20"], [join(strip(HOP, -2.0, 0.8, 0.02)), "glow", 1.7]],
    solids: [[[0, 1.35, -1.3], [0.54, 0.35, 1.1], "paint"], ...seen(crew[0]), [[0, 2.2, -1.0], [0.14, 0.5, 0.9], "paint"], [[0, 0.75, 1.3], [0.74, 0.14, 1.2], "hide"]],
    crate, pipes, pipe: 0.25, tips: [[-0.9, 0.6, 3], [0.9, 0.6, 3]], length: 6.6,
  };
}
