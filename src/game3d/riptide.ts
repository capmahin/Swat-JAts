/** The SB-1 Riptide, the first boat of the fleet: varnished mahogany, two benches, a turret on the foredeck and a wing. */
import * as THREE from "three";
import { body } from "./rider";
import { cleats, strakes, strip, tabs, towRing, vents } from "./fittings";
import { ball, boxes, dashboard, deckHull, fine, gunShape, join, PART, PARTS, rod, rounds, screen, seen, tube, wheel, wing, type Crate, type P, type Shape, type Solid, type Station } from "./shipyard";
import { Cage } from "./subdivide";

/** Bow to stern: z, keel height, chine (half width, height), gunwale (half width, height), deck edge half width, deck height. */
const STATIONS: readonly Station[] = [
  [-11.2, 1.75, 0.07, 1.9, 0.16, 2.6, 0.07, 2.66],
  [-9.5, 0.35, 0.5, 1.15, 1.25, 2.5, 0.75, 2.66],
  [-7.0, -0.55, 1.35, 0.4, 2.25, 2.32, 1.5, 2.56],
  [-4.2, -0.98, 2.0, -0.02, 2.85, 2.1, 1.85, 2.36],
  [-1.6, -1.08, 2.3, -0.24, 3.05, 1.9, 1.9, 2.12],
  [1.6, -1.05, 2.42, -0.34, 3.02, 1.72, 1.9, 1.92],
  [4.6, -0.98, 2.42, -0.38, 2.86, 1.58, 1.85, 1.78],
  [7.8, -0.9, 2.34, -0.38, 2.62, 1.45, 1.65, 1.66],
  [10.4, -0.82, 2.2, -0.36, 2.36, 1.32, 1.4, 1.5],
];
const CRATE: Crate = { half: 2.3, deck: 1.4, low: -1.1, high: 1.7, from: -10.5, step: 2.625 };
const FLOOR = 0.62;

function fittingsCage(): Cage {
  const c = new Cage();
  // Two benches with their backs.
  for (const z of [0.7, 3.2]) {
    boxes(c, PART.leather, 0, [[z - 0.75, 1.55, FLOOR, FLOOR + 0.7], [z, 1.6, FLOOR, FLOOR + 0.62], [z + 0.45, 1.6, FLOOR, FLOOR + 0.66]]);
    boxes(c, PART.leather, 0, [[z + 0.42, 1.62, FLOOR, FLOOR + 1.62], [z + 0.62, 1.62, FLOOR, FLOOR + 1.72], [z + 0.95, 1.56, FLOOR, FLOOR + 1.6]]);
  }
  // Engine hood with a scoop on each side.
  boxes(c, PART.paint, 0, [[5.0, 0.7, 1.55, 1.95], [5.7, 1.15, 1.5, 2.55], [7.6, 1.2, 1.4, 2.62], [9.2, 0.9, 1.3, 2.1], [9.9, 0.6, 1.25, 1.6]]);
  for (const s of [-1, 1]) boxes(c, PART.paint, s * 0.62, [[5.9, 0.3, 2.35, 3.0], [6.7, 0.34, 2.3, 3.02], [8.2, 0.2, 2.2, 2.62]]);
  // Two swept fins hold the wing.
  for (const s of [-1, 1]) boxes(c, PART.paint, s * 2.12, [[6.4, 0.07, 1.3, 1.6], [7.6, 0.1, 1.25, 2.7], [8.9, 0.12, 1.2, 3.75], [10.1, 0.08, 1.15, 3.9]]);
  wing(c, PART.paint, 2.7, 3.62, 8.8, 1.7);
  return c;
}

/** What the traced rays can hit on the boat itself, in its own space: centre, half size, colour. */
const SOLIDS: readonly Solid[] = [
  [[0, 2.05, 7.4], [1.15, 0.62, 2.2], "paint"],
  [[0, 1.5, 1.35], [1.6, 0.8, 0.26], "hide"],
  [[0, 1.5, 3.85], [1.6, 0.8, 0.26], "hide"],
  [[0, 2.95, -5.4], [0.62, 0.42, 0.75], 0.05],
  [[0, 4.0, 9.7], [2.7, 0.14, 0.8], "paint"],
];

export function riptide(): Shape {
  const { glass, frame } = screen(1.95, 2.1, 3.08, -1.95, 0.8);
  const board = dashboard(3.16, [0, 1.85, -1.35]);
  const rail = (s: number): P[] => STATIONS.map(([z, , , , gx, gy]) => [s * (gx * 0.985 + 0.03), gy - 0.09, z] as P);
  const helm = wheel(-0.75, 2.04, -0.36, -1.35);
  const crew = [body({ size: 2, hip: [-0.75, 1.44, 0.82], bend: [-0.1, 0.2], ...helm.grip, elbow: [0.72, 1.8, 0.5], knee: [0.32, 2.3, -0.2], foot: [0.26, 0.84, -0.55], toe: 0.08, sole: 0.35, low: -0.015, high: 0.035, free: 0 })];
  const air = vents(STATIONS, 6.4, 0.5, 5, 0.62);
  const chrome = [
    ...air.chrome, ...cleats(STATIONS, [-6.4, -0.6, 8.6], 0.36), ...towRing(1.6, -10.95, 0.16),
    ...[-1, 1].map((s) => tube(rail(s), 0.075, 60)),
    tube([[0, 2.7, -11.3], [0, 1.95, -11.12], [0, 1.2, -10.5], [0, 0.5, -9.65], [0, 0, -8.3]], 0.07, 24),
    tube(frame.map(([x, y, z]): P => [x, y - 0.02, z]), 0.045, 40),
    // Hand rails on the foredeck, cleats, and the exhausts along the hood.
    ...[-1, 1].flatMap((s) => [tube([[s * 1.5, 2.55, -4], [s * 1.35, 2.78, -5.2], [s * 1.05, 2.86, -6.8], [s * 0.7, 2.74, -8]], 0.035, 24), rod([s * 2.2, 1.6, 9.2], [s * 2.2, 1.85, 9.2], 0.06), tube([[s * 1.15, 1.95, 5.8], [s * 1.5, 2.05, 6.2], [s * 1.62, 1.95, 7.6], [s * 1.6, 1.8, 9.3], [s * 1.7, 1.75, 10.5]], 0.13, 30, 10)]),
    helm.column,
    // Nozzles of the two water jets.
    ...[-1, 1].map((s) => new THREE.CylinderGeometry(0.42, 0.5, 0.7, 20, 1, true).rotateX(Math.PI / 2).translate(s * 1.05, 0.25, 10.6)),
  ];
  const dark = [
    ...[-1, 1].map((s) => new THREE.CircleGeometry(0.44, 20).translate(s * 1.05, 0.25, 10.45)),
    board.box, ...air.dark, ...strakes(STATIONS, [0.4, 0.7], 0.075), ...tabs(STATIONS, 0.75),
    // Louvres on the engine hood.
    ...[-1, 1].flatMap((s) => [0, 1, 2, 3].map((i) => new THREE.BoxGeometry(0.62, 0.035, 0.1).rotateX(0.5).translate(s * 0.02 * i, 2.6 - i * 0.035, 7.3 + i * 0.26))),
    // Rails that carry the two missiles.
    ...[-1, 1].flatMap((s) => [new THREE.BoxGeometry(0.16, 0.14, 3).translate(s * 2.62, 2.12, 5), rod([s * 2.55, 1.5, 4.1], [s * 2.62, 2.1, 4.1], 0.07), rod([s * 2.5, 1.45, 5.9], [s * 2.62, 2.1, 5.9], 0.07)]),
  ];
  return {
    hull: deckHull(STATIONS, CRATE, [4, 6, FLOOR]).build(rounds, PARTS),
    fit: fittingsCage().build(fine, PARTS, 50),
    glass,
    chrome: join(chrome), dark: join(dark),
    dials: board.dials,
    crew, helm: helm.helm,
    base: join([new THREE.CylinderGeometry(0.62, 0.8, 0.34, 24).translate(0, 2.55, -5.4)]),
    gun: gunShape(), gunAt: [0, 2.98, -5.4], gunSize: 1,
    lamps: [[ball([-0.62, 2.72, -9.35], 0.11), "#ff2a18"], [ball([0.62, 2.72, -9.35], 0.11), "#19ff5a"], [ball([0, 4.3, 10.3], 0.1), "#fff2d0"], [join(strip(STATIONS, -7.4, 3, 0.035)), "glow", 1.7]],
    solids: [...SOLIDS.slice(0, 2), ...seen(crew[0]), ...SOLIDS.slice(2)], crate: CRATE,
    pipes: [[-1.05, 0.25, 10.9], [1.05, 0.25, 10.9]], pipe: 0.4,
    tips: [[-2.7, 3.7, 10.2], [2.7, 3.7, 10.2]], length: 21.6,
  };
}
