/** Jet skis: the JS-1 Wasp, the long JS-2 Mako, and the JS-3 Hopper, which is ridden standing. Riders are bent from boxes too. */
import * as THREE from "three";
import { ball, boxes, dashboard, deckHull, gunShape, join, loft, nozzle, PART, PARTS, racks, rod, rounds, screen, tube, type Crate, type G, type P, type Shape, type Station } from "./shipyard";
import { Cage } from "./subdivide";

/** Where the body of a rider bends. Hands, elbows, knees and feet are for the right side; the left one mirrors them. */
interface Pose {
  hip: P;
  neck: P;
  head: P;
  shoulder: P;
  elbow: P;
  hand: P;
  knee: P;
  foot: P;
}

const mirror = ([x, y, z]: P, s: number): P => [x * s, y, z];

function rider(p: Pose): { suit: G; arms: G; vest: G; shell: G; visor: G; at: P } {
  const [hx, hy, hz] = p.head;
  const lean = Math.atan2(p.neck[2] - p.hip[2], p.neck[1] - p.hip[1]);
  const on = (t: number, out = 0): P => [0, p.hip[1] + (p.neck[1] - p.hip[1]) * t, p.hip[2] + (p.neck[2] - p.hip[2]) * t + out];
  const c = new Cage();
  loft(c, 0, [[on(-0.12), 0.26, 0.2, -lean], [on(0.05), 0.42, 0.3, -lean], [on(0.3), 0.34, 0.26, -lean]]);
  loft(c, 1, [[on(0.22), 0.38, 0.28, -lean], [on(0.5), 0.46, 0.35, -lean], [on(0.8), 0.48, 0.34, -lean], [on(0.98), 0.26, 0.22, -lean]]);
  const [body, vest] = c.build(2, 2, 70);
  const suit = [body, rod(on(0.9), [hx, hy - 0.2, hz + 0.05], 0.14, 0.13)];
  const arms: G[] = [];
  for (const s of [-1, 1]) {
    const [sh, el, ha, kn, ft] = [p.shoulder, p.elbow, p.hand, p.knee, p.foot].map((q) => mirror(q, s));
    const hip: P = [s * 0.24, p.hip[1], p.hip[2]];
    suit.push(ball(sh, 0.2), rod(sh, el, 0.17, 0.13), ball(el, 0.135), rod(hip, kn, 0.27, 0.19), ball(kn, 0.2), rod(kn, ft, 0.18, 0.12), ball([ft[0], ft[1] - 0.02, ft[2] - 0.16], 0.17, 0.85, 0.62, 1.8));
    arms.push(rod(el, ha, 0.125, 0.09), ball(ha, 0.135, 1.1, 0.95, 1.1), ball(el, 0.132));
  }
  const shell = [ball([hx, hy, hz], 0.36, 0.95, 1.02, 1.12), ball([hx, hy - 0.17, hz - 0.2], 0.24, 0.98, 0.72, 1.1), new THREE.BoxGeometry(0.09, 0.1, 0.62).translate(hx, hy + 0.35, hz + 0.02)];
  const visor = new THREE.SphereGeometry(0.375, 24, 10, Math.PI * 1.5 - 1.15, 2.3, 1.12, 0.62).scale(0.96, 1.02, 1.13).translate(hx, hy, hz);
  return { suit: join(suit), arms: join(arms), vest: join([vest]), shell: join(shell), visor: join([visor]), at: p.hip };
}

/** Handlebar with grips, on a column. */
const bars = (w: number, y: number, z: number, foot: P): { chrome: G[]; dark: G[] } => ({
  chrome: [tube([[-w, y - 0.06, z + 0.16], [-w * 0.5, y + 0.03, z - 0.02], [0, y + 0.04, z - 0.06], [w * 0.5, y + 0.03, z - 0.02], [w, y - 0.06, z + 0.16]], 0.045, 30), rod(foot, [0, y + 0.02, z - 0.06], 0.08, 0.06)],
  dark: [-1, 1].flatMap((s) => [rod([s * w * 0.7, y, z + 0.06], [s * (w + 0.06), y - 0.07, z + 0.18], 0.07), rod([s * w * 0.55, y + 0.02, z - 0.08], [s * w * 0.98, y - 0.03, z - 0.04], 0.022)]),
});
const mirrors = (x: number, y: number, z: number): G[] => [-1, 1].flatMap((s) => [rod([s * (x - 0.3), y - 0.16, z], [s * x, y, z], 0.03), ball([s * x, y + 0.02, z], 0.17, 1.25, 0.72, 0.6)]);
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
  const r = rider({ hip: [0, 1.98, 1.02], neck: [0, 3.18, 0.42], head: [0, 3.6, 0.22], shoulder: [0.44, 3.0, 0.48], elbow: [0.84, 2.36, 0.18], hand: [0.6, 2.47, -0.52], knee: [0.72, 1.86, -0.02], foot: [0.86, 0.82, 0.5] });
  const pipes: P[] = [[0, 0.12, 3.82]];
  const jet = nozzle(pipes[0], 0.3);
  return {
    hull: deckHull(WASP, crate, null, true).build(rounds, PARTS), fit: c.build(2, PARTS, 50), glass,
    chrome: join([...grip.chrome, jet.ring, tube(frame.map(([x, y, z]): P => [x, y - 0.01, z]), 0.02, 24), tube([[-0.4, 1.5, 2.9], [-0.36, 1.86, 3.3], [0.36, 1.86, 3.3], [0.4, 1.5, 2.9]], 0.05, 24), ...mirrors(0.98, 2.3, -1.3)]),
    dark: join([...grip.dark, jet.hole, board.box, ...racks(1.42, 0.98, 1.5, 1.7, 1.1, 0.35), ...[-1, 1].map((s) => tube(WASP.slice(0, 8).map(([z, , , , gx, gy]): P => [s * (gx + 0.03), gy - 0.03, z]), 0.075, 40))]),
    dials: board.dials, pilot: r.suit, rider: { at: r.at, vest: r.vest, shell: r.shell, visor: r.visor }, arms: r.arms,
    base: join([turret(1.72, -2.85, 0.24)]), gun: gunShape(), gunAt: [0, 1.96, -2.85], gunSize: 0.42,
    lamps: [...[-1, 1].map((s): [G, string] => [ball([s * 0.36, 1.32, -3.28], 0.1, 1.5, 0.6, 1), "#eaf6ff"]), [ball([0, 1.12, 3.7], 0.07, 3.4, 0.7, 0.7), "#ff3a20"]],
    solids: [[[0, 1.6, -1.6], [0.66, 0.5, 1.3], "paint"], [[0, 1.45, 1.1], [0.44, 0.45, 1.5], "hide"], [[0, 2.6, 0.7], [0.45, 0.65, 0.4], 0.05], [[0, 1.15, 3.1], [0.5, 0.28, 0.75], "paint"]],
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
  const r = rider({ hip: [0, 2.08, 1.05], neck: [0, 3.18, 0.22], head: [0, 3.56, -0.04], shoulder: [0.45, 3.0, 0.32], elbow: [0.88, 2.42, 0.04], hand: [0.64, 2.58, -0.76], knee: [0.78, 1.98, -0.1], foot: [0.92, 0.88, 0.5] });
  const pipes: P[] = [[-0.38, 0.12, 4.68], [0.38, 0.12, 4.68]];
  const jets = pipes.map((p) => nozzle(p, 0.26));
  return {
    hull: deckHull(MAKO, crate, null, true).build(rounds, PARTS), fit: c.build(2, PARTS, 50), glass,
    chrome: join([...grip.chrome, ...jets.map((j) => j.ring), tube(frame.map(([x, y, z]): P => [x, y - 0.01, z]), 0.022, 24), ...mirrors(1.08, 2.44, -1.7), ...[-1, 1].map((s) => tube([[s * 0.95, 1.35, 0.4], [s * 1.02, 1.3, 1.6], [s * 0.94, 1.28, 3], [s * 0.86, 1.26, 4.6]], 0.1, 26, 10))]),
    dark: join([...grip.dark, ...jets.map((j) => j.hole), board.box, ...racks(1.62, 1.12, 2.4, 1.9, 1.2, 0.4), ...[-1, 1].map((s) => tube(MAKO.map(([z, , , , gx, gy]): P => [s * (gx + 0.03), gy - 0.03, z]), 0.08, 40)),
      // Gills.
      ...[-1, 1].flatMap((s) => [0, 1, 2].map((i) => new THREE.BoxGeometry(0.05, 0.42 - i * 0.05, 0.07).rotateX(0.35).translate(s * 1.09, 1.48, -2.2 + i * 0.32)))]),
    dials: board.dials, pilot: r.suit, rider: { at: r.at, vest: r.vest, shell: r.shell, visor: r.visor }, arms: r.arms,
    base: join([turret(1.86, -3.7, 0.28)]), gun: gunShape(), gunAt: [0, 2.14, -3.7], gunSize: 0.5,
    lamps: [...[-1, 1].map((s): [G, string] => [ball([s * 0.42, 1.42, -4.2], 0.1, 0.8, 0.5, 2), "#eaf6ff"]), ...[-1, 1].map((s): [G, string] => [ball([s * 0.2, 1.12, 4.72], 0.07, 2.2, 0.7, 0.7), "#ff3a20"])],
    solids: [[[0, 1.7, -2.2], [0.78, 0.55, 1.7], "paint"], [[0, 1.5, 1.2], [0.48, 0.5, 1.8], "hide"], [[0, 2.6, 0.6], [0.46, 0.65, 0.45], 0.05], [[0, 1.2, 3.8], [0.55, 0.32, 1.0], "paint"], [[0, 2.2, 4.3], [0.1, 0.75, 0.55], "paint"]],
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
  const r = rider({ hip: [0, 2.26, 1.5], neck: [0, 3.52, 0.98], head: [0, 3.94, 0.8], shoulder: [0.44, 3.34, 1.02], elbow: [0.8, 2.74, 0.72], hand: [0.55, 2.96, 0.04], knee: [0.42, 1.42, 0.86], foot: [0.34, 0.6, 1.5] });
  const pipes: P[] = [[0, 0.1, 3.2]];
  const jet = nozzle(pipes[0], 0.27);
  return {
    hull: deckHull(HOP, crate, null, true).build(rounds, PARTS), fit: c.build(2, PARTS, 50), glass: null,
    chrome: join([...grip.chrome, jet.ring, ...[-1, 1].map((s) => tube([[s * 0.5, 1.3, -1.6], [s * 0.62, 1.45, -1], [s * 0.6, 1.2, -0.3], [s * 0.72, 1.02, 0.4]], 0.06, 20))]),
    dark: join([...grip.dark, jet.hole, board.box, ...racks(1.16, 0.96, 0.9, 1.5, 0.85, 0.3), ...[-1, 1].map((s) => tube(HOP.map(([z, , , , gx, gy]): P => [s * (gx + 0.025), gy - 0.03, z]), 0.065, 40))]),
    dials: board.dials, pilot: r.suit, rider: { at: r.at, vest: r.vest, shell: r.shell, visor: r.visor }, arms: r.arms,
    base: join([turret(1.52, -2.4, 0.2)]), gun: gunShape(), gunAt: [0, 1.74, -2.4], gunSize: 0.36,
    lamps: [[ball([0, 1.2, -2.86], 0.09, 2.4, 0.6, 1), "#eaf6ff"], [ball([0, 0.46, 3.04], 0.06, 4, 0.7, 0.7), "#ff3a20"]],
    solids: [[[0, 1.35, -1.3], [0.54, 0.35, 1.1], "paint"], [[0, 2.8, 1.25], [0.44, 0.75, 0.38], 0.05], [[0, 2.2, -1.0], [0.14, 0.5, 0.9], "paint"], [[0, 0.75, 1.3], [0.74, 0.14, 1.2], "hide"]],
    crate, pipes, pipe: 0.25, tips: [[-0.9, 0.6, 3], [0.9, 0.6, 3]], length: 6.6,
  };
}
