/**
 * More racing bikes: a prototype for the track, a classic with a round lamp, and a long one made for
 * nothing but speed. Built from the same parts as the others in motorbikes.ts.
 */
import * as THREE from "three";
import { detail } from "./detail";
import { swell } from "./dirtbikes";
import { bars, beam, both, can, cases, CRATE, cylinder, dash, forks, guard, hull, merged, pegs, radiator, slit, solidsOf, swingarm, type Lamp, type Machine } from "./motorbikes";
import { aim, bar, block, curve, Kit, KIND, knob, lathe, nut, pair, pipe, ring, screw, spring, wheel, type Tyre } from "./plate";
import { body } from "./rider";
import { screen } from "./shipyard";

const fine = !detail.phone;
const kits = (): Kit[] => Array.from({ length: 6 }, () => new Kit());

/* ---------------------------------- MB-10 Apex --------------------------------- */

/** A prototype: one closed skin from nose to belly, wings in two storeys, a fin on the tail, and nothing the street asks for. */
export function apex(): Machine {
  const [frame, steer, fork, front, arm, rear] = kits();
  const [f, r]: [Tyre, Tyre] = [{ r: 0.85, w: 0.18, wall: 0.19, tread: "road" }, { r: 0.9, w: 0.3, wall: 0.2, tread: "road" }];
  const axles = [[0.85, -1.98, 0.85], [0.9, 1.86, 0.9]] as const;
  const { head, axis } = forks(steer, fork, { axle: [0.85, -1.98], rake: 0.4, long: 1.72, gap: 0.3, r: 0.09, tube: KIND.carbon, disc: 0.55, w: f.w });
  const grip = bars(steer, { w: 0.84, y: head[1] - 0.05, z: head[2] - 0.06, back: 0.12, rise: 0.0, clip: 0.3 }, head);
  const dials = dash(steer, 0.52, [0, head[1] + 0.16, head[2] - 0.3]);
  fork.part([0, 0.8, -1.4]);
  guard(fork, [0.85, -1.98], 0.91, 0.23, -1.15, 0.72);

  // Two wide beams round the engine, straight from the steering head to the arm.
  frame.part([0, 1.2, 0]);
  frame.add(KIND.alu, aim(lathe([[0.15, -0.32], [0.15, 0.22], [0.1, 0.24]], 18), [0, head[1] - 0.26, head[2] + 0.02], axis));
  for (const s of [1, -1]) {
    frame.add(KIND.frame, beam([s * 0.17, 2.08, -1.06], [s * 0.42, 1.9, -0.36], 0.05, 0.24, 0.05, 0.2), beam([s * 0.42, 1.9, -0.36], [s * 0.42, 1.52, 0.5], 0.05, 0.2, 0.055, 0.2), beam([s * 0.42, 1.52, 0.5], [s * 0.37, 1.0, 0.64], 0.055, 0.2, 0.05, 0.16));
    for (const [y, z] of [[1.9, -0.44], [1.66, 0.16], [1.3, 0.56]] as const) nut(frame, [s * 0.475, y, z], [s, 0, 0], 0.06, KIND.gold);
    frame.add(KIND.carbon, beam([s * 0.34, 1.74, 0.36], [s * 0.18, 2.36, 1.44], 0.035, 0.08, 0.03, 0.04));
  }
  frame.part([0, -1.6, 0]);
  cases(frame, [0.96, 0.0], 0.34, 0.42, 1.3);
  for (const s of [1, -1]) cylinder(frame, [s * 0.18, 1.12, -0.4], [0, 0.5, -0.86], 0.36, 0.58, 4, KIND.gold);
  radiator(frame, 0.92, 0.84, 1.4, -1.0, 0.14);
  spring(frame, [0, 1.12, 0.76], [0, 1.9, 0.44], 0.13);
  // Exhausts: two short ones low on the right, one under the tail.
  frame.part([1.8, -0.4, 0.4]);
  for (const [y, z] of [[0.5, 0.84], [0.68, 0.72]] as const) {
    frame.add(KIND.titan, pipe([[0.16, 0.5, -0.5], [0.34, y, 0.0], [0.46, y + 0.04, z]], 0.085));
    frame.add(KIND.titan, aim(lathe([[0.085, 0], [0.12, 0.3], [0.13, 0.34], [0.115, 0.34], [0.08, 0.06], [0, 0.06]], fine ? 24 : 14), [0.46, y + 0.04, z], [0.12, 0.08, 1]));
  }
  frame.add(KIND.titan, pipe([[0.0, 1.5, 0.46], [0.0, 2.02, 0.84], [0.0, 2.36, 1.5]], 0.085));
  can(frame, [0, 2.3, 1.36], [0, 2.56, 2.34], 0.11);
  pegs(frame, 0.5, 1.22, 1.04, [0.36, 1.36, 0.62]);

  frame.part([0, 1.9, 0.2]);
  hull(frame, [[-1.0, 2.1, 2.46, 0.16, 0.26, 0.14], [-0.66, 2.0, 2.74, 0.28, 0.48, 0.26], [-0.2, 1.96, 2.8, 0.3, 0.5, 0.26], [0.24, 1.96, 2.62, 0.24, 0.36, 0.18], [0.6, 2.0, 2.34, 0.16, 0.22, 0.12]]);
  frame.part([0, 1.6, 1.1]);
  hull(frame, [[0.52, 2.16, 2.28, 0.2, 0.24, 0.14], [0.86, 2.14, 2.32, 0.27, 0.31, 0.24], [1.14, 2.2, 2.38, 0.24, 0.28, 0.2]], KIND.seat);
  frame.part([0, 1.2, 1.7]);
  hull(frame, [[0.7, 2.06, 2.2, 0.22, 0.3, 0.2], [1.12, 2.16, 2.46, 0.24, 0.34, 0.22], [1.34, 2.24, 2.82, 0.24, 0.34, 0.24], [1.9, 2.42, 2.94, 0.2, 0.28, 0.16], [2.4, 2.66, 2.9, 0.12, 0.18, 0.1]]);
  // Fins like the back of a fish.
  for (const s of [1, -1]) frame.add(KIND.carbon, block(0.022, 0.36, 0.5, 0.01).rotateX(-0.34).rotateZ(-s * 0.34).translate(s * 0.19, 3.02, 2.06));

  frame.part([0, 0.8, -2]);
  hull(frame, [[-2.5, 1.98, 2.08, 0.1, 0.16, 0.08], [-2.3, 1.84, 2.3, 0.24, 0.36, 0.2], [-1.86, 1.78, 2.56, 0.32, 0.5, 0.3], [-1.44, 1.84, 2.64, 0.34, 0.56, 0.42], [-1.24, 1.96, 2.58, 0.32, 0.54, 0.44]]);
  // The mouth the engine breathes through.
  frame.add(KIND.black, block(0.3, 0.16, 0.1, 0.04).translate(0, 1.98, -2.44), block(0.24, 0.12, 0.14, 0.03).translate(0, 1.98, -2.46));
  const wide = curve([[-2.2, 0.26], [-1.75, 0.53], [-1.1, 0.64], [-0.3, 0.6], [0.7, 0.44]]);
  const tall = curve([[0.3, 0.52], [0.7, 0.82], [1.2, 1], [1.8, 1], [2.45, 0.86]]);
  const over = (z: number, y: number): number => wide(z) * tall(y);
  frame.part([1.6, 0.4, -0.8]);
  pair(frame, { outline: [[-1.84, 2.28, 0.12], [-1.2, 2.44, 0.1], [-0.3, 2.06, 0.14], [0.06, 1.66, 0.12], [-0.5, 1.5, 0.1], [-1.5, 1.3, 0.14], [-1.74, 1.8, 0.12]], over, screws: [[-1.36, 2.3], [-0.34, 1.9], [-1.4, 1.46], [-0.5, 1.64]] });
  frame.part([1.6, -0.6, -0.4]);
  pair(frame, { outline: [[-1.42, 1.24, 0.1], [-0.5, 1.44, 0.08], [0.24, 1.6, 0.14], [0.62, 1.1, 0.16], [0.94, 0.56, 0.08], [0.72, 0.36, 0.1], [-0.6, 0.32, 0.2], [-1.16, 0.64, 0.18]], over, screws: [[-1.2, 1.16], [0.1, 1.42], [0.7, 0.66], [-0.76, 0.56], [0.0, 0.5]] });
  for (const s of [1, -1]) {
    // Two storeys of wings, closed at their ends.
    for (const [y, z, l] of [[2.12, -1.6, 0.5], [1.84, -1.66, 0.46]] as const) frame.add(KIND.carbon, block(l, 0.03, 0.28, 0.012).rotateZ(-s * 0.1).rotateX(0.14).translate(s * (over(z, y) + l * 0.42), y, z));
    frame.add(KIND.carbon, block(0.026, 0.42, 0.34, 0.012).translate(s * (over(-1.62, 2) + 0.44), 1.94, -1.62));
    frame.add(KIND.carbon, block(0.4, 0.03, 0.3, 0.012).rotateZ(-s * 0.16).rotateX(0.12).translate(s * (over(-0.86, 0.96) + 0.1), 0.96, -0.86));
  }
  const pane = screen(0.38, 2.5, 2.94, -1.92, 0.5, 0.5);

  swingarm(arm, { pivot: [1.14, 0.64], axle: axles[1], x: 0.42, kind: KIND.carbon, sprocket: 0.42, drive: [1.04, 0.54, 0.15], cx: -0.33 });
  arm.part([0, 0.9, 1.4]);
  guard(arm, [0.9, 1.86], 0.96, 0.3, 0.4, 1.5, KIND.carbon);
  // A spoon in front of the rear tyre.
  arm.add(KIND.carbon, block(0.5, 0.03, 0.36, 0.012).rotateX(0.24).translate(0, 0.42, 1.0), block(0.5, 0.03, 0.3, 0.012).rotateX(0.24).translate(0, 0.34, 1.02));
  front.part([0, 0, -2.4]);
  wheel(front, f, "blade", [-1, 1], 0.55, 0, KIND.gold);
  rear.part([0, 0, 2.4]);
  wheel(rear, r, "blade", [1], 0.34, 0.42, KIND.gold);
  const crew = body({ size: 2.7, hip: [0, 2.44, 0.84], bend: [0.82, 1.12], ...grip, thick: 0.062, knee: [0.74, 2.24, -0.5], foot: [0.5, 1.38, 1.04], toe: 0.1, sole: -0.38, low: -0.02, high: 0.06, free: 1 });
  return {
    frame: frame.build(), steer: steer.build(), fork: fork.build(), front: front.build(), arm: arm.build(), rear: rear.build(), glass: pane.glass, dials, loose: false,
    lamps: [...both((s) => slit(s * 0.28, 2.16, -2.27, 0.16, 0.035, s * -0.6, s * 0.2)).map((g): Lamp => [g, "#eaf6ff", 10]), ...both((s) => slit(s * 0.31, 2.06, -2.24, 0.1, 0.02, s * -0.6, s * 0.2)).map((g): Lamp => [g, "glow", 3])],
    steerLamps: [], rims: [], stop: slit(0, 2.78, 2.42, 0.07, 0.15, 0),
    crew, helm: { at: head, axis, swing: 0.4 }, axles, pivot: [1.14, 0.64], travel: [0.18, 0.18], gunAt: [0, 1.74, -1.76], beams: [[-0.24, 2.16, -2.4], [0.24, 2.16, -2.4]],
    crate: CRATE, solids: solidsOf(crew, [[0, 2.4, -0.3], [0.44, 0.42, 0.75], "paint"], [[0, 2.56, 1.7], [0.28, 0.24, 0.64], "paint"]),
    pipes: [[0.5, 0.57, 1.2], [0.5, 0.75, 1.08], [0, 2.58, 2.4]], pipe: 0.11, tips: [[-0.54, 1.9, 1.5], [0.54, 1.9, 1.5]], eye: [0, 3.28, -0.04],
  };
}

/* -------------------------------- MB-11 Margrave ------------------------------- */

/** A classic racer: a dome round one big lamp, a long tank with room for the knees, two upright cylinders and two horns. */
export function margrave(): Machine {
  const [frame, steer, fork, front, arm, rear] = kits();
  const [f, r]: [Tyre, Tyre] = [{ r: 0.92, w: 0.14, wall: 0.18, tread: "road" }, { r: 0.9, w: 0.2, wall: 0.2, tread: "road" }];
  const axles = [[0.92, -2.02, 0.92], [0.9, 1.8, 0.9]] as const;
  const { head, axis } = forks(steer, fork, { axle: [0.92, -2.02], rake: 0.45, long: 1.72, gap: 0.28, r: 0.078, tube: KIND.chrome, disc: 0.5, w: f.w });
  const grip = bars(steer, { w: 0.86, y: head[1] - 0.02, z: head[2] - 0.04, back: 0.12, rise: 0.02, clip: 0.28, bar: KIND.chrome }, head);
  const dials = dash(steer, 0.46, [0, head[1] + 0.14, head[2] - 0.2], -0.8);
  fork.part([0, 0.8, -1.4]);
  guard(fork, [0.92, -2.02], 0.98, 0.18, -1.1, 0.55, KIND.alu);
  for (const s of [1, -1]) fork.add(KIND.chrome, bar([s * 0.24, 0.94, -2.02], [s * 0.15, 1.86, -1.7], 0.02));

  // Two thin loops, like a bedstead: nickel all over.
  frame.part([0, 1.2, 0]);
  frame.add(KIND.frame, aim(lathe([[0.13, -0.36], [0.13, 0.12], [0.1, 0.14]], 18), [0, head[1] - 0.2, head[2] + 0.02], axis));
  for (const s of [1, -1]) {
    frame.add(KIND.frame, pipe([[s * 0.08, 2.28, -1.12], [s * 0.22, 2.06, -0.5], [s * 0.26, 1.98, 0.3], [s * 0.25, 2.02, 1.0], [s * 0.22, 2.14, 1.7]], 0.045, 36, 8));
    frame.add(KIND.frame, pipe([[s * 0.08, 2.1, -1.18], [s * 0.2, 1.5, -0.92], [s * 0.28, 0.72, -0.62], [s * 0.3, 0.52, -0.2], [s * 0.3, 0.54, 0.4], [s * 0.28, 1.1, 0.74], [s * 0.26, 1.98, 0.62]], 0.045, 44, 8));
    frame.add(KIND.frame, bar([s * 0.28, 1.16, 0.74], [s * 0.24, 2.04, 1.24], 0.034));
  }
  frame.part([0, -1.6, 0]);
  cases(frame, [0.9, 0.04], 0.44, 0.38, 1.24);
  for (const s of [1, -1]) {
    cylinder(frame, [s * 0.19, 1.12, -0.16], [0, 0.98, -0.18], 0.4, 0.8, 8, KIND.alu, true);
    // Carburettors with open bell mouths.
    frame.add(KIND.alu, block(0.15, 0.2, 0.16, 0.04).translate(s * 0.19, 1.66, 0.2), aim(lathe([[0.07, 0], [0.075, 0.1], [0.11, 0.2], [0.13, 0.22], [0.1, 0.2], [0.06, 0.1], [0, 0.1]], 20), [s * 0.19, 1.68, 0.26], [0, 0.16, 1]));
    spring(frame, [s * 0.33, 1.02, 1.62], [s * 0.3, 1.98, 1.28], 0.085, 9, 0.024);
  }
  frame.add(KIND.alu, block(0.34, 0.5, 0.42, 0.06).translate(0, 1.44, 0.72));
  for (const s of [1, -1]) {
    frame.part([s * 1.6, -0.3, 0.5]);
    frame.add(KIND.chrome, pipe([[s * 0.19, 1.62, -0.42], [s * 0.3, 1.4, -0.84], [s * 0.42, 0.9, -0.82], [s * 0.48, 0.62, -0.4], [s * 0.5, 0.6, 0.3], [s * 0.5, 0.64, 0.7]], 0.072, 40));
    frame.add(KIND.chrome, swell([[s * 0.5, 0.63, 0.62], [s * 0.51, 0.72, 1.2], [s * 0.53, 0.84, 1.9]], [0.072, 0.105, 0.15], 20));
    frame.add(KIND.chrome, aim(lathe([[0.15, 0], [0.155, 0.03], [0.13, 0.12], [0.085, 0.16], [0.07, 0.14], [0, 0.1]], fine ? 26 : 14), [s * 0.53, 0.84, 1.9], [s * 0.02, 0.17, 1]));
    frame.add(KIND.black, block(0.03, 0.2, 0.09, 0.01).translate(s * 0.45, 0.84, 1.1));
  }
  pegs(frame, 0.5, 1.14, 0.98, [0.3, 1.16, 0.72]);

  // A long tank, cut away where the knees go, with a strap along its back.
  frame.part([0, 1.9, 0.1]);
  hull(frame, [[-1.12, 2.14, 2.44, 0.14, 0.22, 0.12], [-0.84, 2.06, 2.62, 0.26, 0.42, 0.2], [-0.4, 2.02, 2.68, 0.28, 0.46, 0.22], [-0.02, 2.02, 2.62, 0.2, 0.32, 0.18], [0.34, 2.02, 2.46, 0.16, 0.24, 0.14], [0.52, 2.06, 2.34, 0.12, 0.18, 0.1]]);
  frame.add(KIND.seat, pipe([[0, 2.44, -1.1], [0, 2.63, -0.84], [0, 2.69, -0.4], [0, 2.63, -0.02], [0, 2.47, 0.34]], 0.032, 26, 6));
  frame.add(KIND.chrome, aim(lathe([[0.13, 0], [0.13, 0.03], [0.1, 0.05], [0, 0.05]], 24), [0, 2.68, -0.56], [0, 1, -0.06]));
  ring(frame, [0, 2.73, -0.56], [0, 1, -0.06], 0.08, 4, 0.016);
  frame.part([0, 1.6, 1.1]);
  hull(frame, [[0.42, 2.14, 2.28, 0.16, 0.2, 0.12], [0.74, 2.12, 2.32, 0.24, 0.28, 0.2], [1.2, 2.14, 2.36, 0.24, 0.28, 0.2], [1.36, 2.2, 2.46, 0.2, 0.24, 0.17]], KIND.seat);
  frame.part([0, 1.2, 1.7]);
  hull(frame, [[0.66, 2.02, 2.14, 0.2, 0.26, 0.2], [1.2, 2.06, 2.3, 0.22, 0.3, 0.22], [1.38, 2.08, 2.66, 0.22, 0.3, 0.2], [1.76, 2.14, 2.66, 0.2, 0.28, 0.17], [2.06, 2.24, 2.54, 0.12, 0.18, 0.1]]);
  frame.add(KIND.chrome, aim(lathe([[0.1, 0], [0.11, 0.02], [0.11, 0.07], [0.09, 0.08]], 20), [0, 2.38, 2.02], [0, 0, 1]));
  // Ovals for the number on both sides.
  const side = curve([[0.3, 0.31], [1.4, 0.33]]);
  frame.part([1.4, 0.2, 1]);
  pair(frame, { outline: [[0.42, 1.96, 0.16], [1.1, 1.98, 0.16], [1.08, 1.5, 0.18], [0.5, 1.46, 0.18]], over: (z) => side(z), screws: [[0.56, 1.72], [0.98, 1.74]] });

  // The dome and the lamp in it.
  frame.part([0, 0.8, -2]);
  hull(frame, [[-2.14, 1.94, 2.5, 0.2, 0.31, 0.2], [-2.02, 1.84, 2.62, 0.28, 0.42, 0.28], [-1.7, 1.82, 2.7, 0.36, 0.56, 0.36], [-1.34, 1.9, 2.66, 0.42, 0.66, 0.46], [-1.08, 2.02, 2.56, 0.46, 0.7, 0.52]], -1, 0, 60);
  frame.add(KIND.chrome, aim(lathe([[0.26, -0.04], [0.285, 0], [0.28, 0.06], [0.24, 0.07]], fine ? 36 : 20), [0, 2.22, -2.14], [0, 0, -1]));
  for (const s of [1, -1]) {
    frame.add(KIND.black, bar([s * 0.14, 2.1, -1.16], [s * 0.5, 2.2, -1.3], 0.024));
    screw(frame, [s * 0.68, 2.28, -1.24], [s, 0.1, -0.3], 0.03);
  }
  const pane = screen(0.4, 2.62, 3.0, -1.84, 0.46, 0.48);

  swingarm(arm, { pivot: [1.0, 0.76], axle: axles[1], x: 0.32, kind: KIND.alu, sprocket: 0.42, drive: [0.92, 0.58, 0.14], cx: -0.26 });
  arm.part([0, 1.1, 1.4]);
  guard(arm, [0.9, 1.8], 0.97, 0.23, -1.2, 0.7, KIND.alu);
  front.part([0, 0, -2.4]);
  wheel(front, f, "wire", [-1, 1], 0.48);
  rear.part([0, 0, 2.4]);
  wheel(rear, r, "wire", [1], 0.36, 0.42);
  const crew = body({ size: 2.7, hip: [0, 2.42, 0.82], bend: [0.68, 0.98], ...grip, thick: 0.062, knee: [0.66, 2.18, -0.44], foot: [0.48, 1.3, 0.98], toe: 0.1, sole: -0.3, low: -0.02, high: 0.1, free: 1 });
  return {
    frame: frame.build(), steer: steer.build(), fork: fork.build(), front: front.build(), arm: arm.build(), rear: rear.build(), glass: pane.glass, dials, loose: true,
    lamps: [[new THREE.SphereGeometry(0.245, 24, 10, 0, Math.PI * 2, 0, 1.1).scale(1, 0.34, 1).rotateX(-Math.PI / 2).translate(0, 2.22, -2.13), "#fff1d6", 5]], steerLamps: [], rims: [],
    stop: knob([0, 2.38, 2.1], 0.085, 1, 1, 0.5), crew, helm: { at: head, axis, swing: 0.4 }, axles, pivot: [1.0, 0.76], travel: [0.22, 0.2], gunAt: [0, 1.74, -1.7], beams: [[0, 2.22, -2.3]],
    crate: CRATE, solids: solidsOf(crew, [[0, 2.34, -0.4], [0.42, 0.34, 0.75], "paint"], [[0, 2.34, 1.6], [0.26, 0.24, 0.5], "paint"]),
    pipes: [[-0.53, 0.88, 2.08], [0.53, 0.88, 2.08]], pipe: 0.1, tips: [[-0.5, 1.8, 1.5], [0.5, 1.8, 1.5]], eye: [0, 3.34, 0.04],
  };
}

/* --------------------------------- MB-12 Marlin -------------------------------- */

/** Long, wide and smooth: a bike that cuts a hole into the air and pulls its rider through it. */
export function marlin(): Machine {
  const [frame, steer, fork, front, arm, rear] = kits();
  const [f, r]: [Tyre, Tyre] = [{ r: 0.88, w: 0.18, wall: 0.18, tread: "road" }, { r: 0.92, w: 0.36, wall: 0.2, tread: "road" }];
  const axles = [[0.88, -2.3, 0.88], [0.92, 2.14, 0.92]] as const;
  const { head, axis } = forks(steer, fork, { axle: [0.88, -2.3], rake: 0.45, long: 1.72, gap: 0.33, r: 0.092, tube: KIND.gold, disc: 0.54, w: f.w });
  const grip = bars(steer, { w: 0.9, y: head[1] + 0.02, z: head[2] - 0.02, back: 0.16, rise: 0.04, clip: 0.33 }, head);
  const dials = dash(steer, 0.7, [0, head[1] + 0.2, head[2] - 0.32], -0.7);
  // Covers the front wheel down to its axle.
  fork.part([0, 0.8, -1.4]);
  guard(fork, [0.88, -2.3], 0.94, 0.28, -1.35, 0.95, -1, 0.03);
  for (const s of [1, -1]) fork.paint(beam([s * 0.37, 1.5, -2.02], [s * 0.37, 0.92, -2.28], 0.03, 0.26, 0.025, 0.1));

  frame.part([0, 1.2, 0]);
  frame.add(KIND.alu, aim(lathe([[0.15, -0.34], [0.15, 0.2], [0.1, 0.22]], 18), [0, head[1] - 0.26, head[2] + 0.02], axis));
  for (const s of [1, -1]) {
    frame.add(KIND.frame, beam([s * 0.18, 2.08, -1.36], [s * 0.46, 1.8, -0.5], 0.055, 0.2, 0.055, 0.19), beam([s * 0.46, 1.8, -0.5], [s * 0.44, 1.3, 0.72], 0.055, 0.19, 0.055, 0.2));
    frame.add(KIND.black, beam([s * 0.36, 1.68, 0.4], [s * 0.2, 2.2, 1.6], 0.035, 0.08, 0.03, 0.045));
  }
  frame.part([0, -1.6, 0]);
  cases(frame, [0.96, 0.04], 0.4, 0.44, 1.5);
  for (const x of [-0.33, -0.11, 0.11, 0.33]) cylinder(frame, [x, 1.16, -0.34], [0, 0.72, -0.69], 0.24, 0.62, 5, KIND.black);
  radiator(frame, 1.0, 0.8, 1.38, -1.24, 0.12);
  spring(frame, [0, 1.12, 0.94], [0, 1.9, 0.6], 0.13);
  for (const s of [1, -1]) {
    frame.part([s * 1.8, -0.4, 0.4]);
    frame.add(KIND.titan, pipe([[s * 0.2, 0.5, -0.5], [s * 0.38, 0.48, 0.1], [s * 0.5, 0.6, 0.8]], 0.095));
    can(frame, [s * 0.5, 0.58, 0.7], [s * 0.6, 0.94, 2.3], 0.16, KIND.titan, 0.85);
  }
  pegs(frame, 0.5, 1.14, 1.06, [0.36, 1.24, 0.72]);

  frame.part([0, 1.9, 0.1]);
  hull(frame, [[-1.24, 2.08, 2.46, 0.18, 0.3, 0.16], [-0.84, 1.96, 2.74, 0.32, 0.52, 0.28], [-0.26, 1.92, 2.8, 0.34, 0.54, 0.28], [0.26, 1.92, 2.56, 0.26, 0.38, 0.2], [0.68, 1.96, 2.3, 0.18, 0.24, 0.14]]);
  frame.add(KIND.black, aim(lathe([[0.14, 0], [0.14, 0.02], [0.11, 0.035], [0, 0.035]], 24), [0, 2.78, -0.5], [0, 1, -0.1]));
  frame.part([0, 1.6, 1.1]);
  hull(frame, [[0.56, 2.06, 2.2, 0.2, 0.24, 0.14], [0.92, 2.04, 2.26, 0.3, 0.34, 0.25], [1.34, 2.1, 2.32, 0.27, 0.31, 0.22], [1.56, 2.2, 2.44, 0.2, 0.24, 0.18]], KIND.seat);
  // One long back, all the way behind the wheel.
  frame.part([0, 1.2, 1.7]);
  hull(frame, [[0.74, 1.88, 2.08, 0.28, 0.38, 0.26], [1.4, 1.96, 2.34, 0.28, 0.42, 0.28], [1.7, 2.06, 2.74, 0.26, 0.4, 0.26], [2.3, 2.22, 2.76, 0.22, 0.34, 0.2], [2.86, 2.42, 2.66, 0.13, 0.22, 0.11], [3.06, 2.5, 2.6, 0.08, 0.14, 0.07]]);
  frame.add(KIND.black, beam([0, 2.3, 2.5], [0, 1.76, 2.86], 0.05, 0.03, 0.1, 0.02), block(0.36, 0.24, 0.02, 0.008).rotateX(-0.35).translate(0, 1.72, 2.9));

  frame.part([0, 0.8, -2]);
  hull(frame, [[-2.78, 1.86, 2.0, 0.14, 0.22, 0.12], [-2.56, 1.72, 2.24, 0.28, 0.42, 0.24], [-2.1, 1.66, 2.5, 0.38, 0.58, 0.36], [-1.6, 1.74, 2.62, 0.4, 0.64, 0.48], [-1.36, 1.86, 2.56, 0.38, 0.62, 0.5]], -1, 0, 60);
  const wide = curve([[-2.5, 0.3], [-1.9, 0.6], [-1.2, 0.72], [-0.2, 0.68], [0.9, 0.48], [1.6, 0.42]]);
  const tall = curve([[0.3, 0.56], [0.75, 0.84], [1.25, 1], [1.8, 1], [2.45, 0.84]]);
  const over = (z: number, y: number): number => wide(z) * tall(y);
  frame.part([1.6, 0.4, -0.8]);
  pair(frame, { outline: [[-2.0, 2.2, 0.16], [-1.36, 2.42, 0.14], [-0.5, 2.1, 0.2], [0.36, 1.86, 0.24], [0.7, 1.5, 0.2], [-0.2, 1.36, 0.16], [-1.1, 1.3, 0.16], [-1.72, 1.56, 0.2]], over, screws: [[-1.5, 2.2], [-0.5, 1.94], [0.42, 1.62], [-1.4, 1.52]] });
  frame.part([1.6, -0.6, -0.4]);
  pair(frame, { outline: [[-1.5, 1.2, 0.14], [-0.9, 1.2, 0.08], [0.0, 1.26, 0.08], [0.72, 1.38, 0.16], [0.86, 0.8, 0.2], [0.58, 0.36, 0.14], [-0.66, 0.32, 0.22], [-1.22, 0.62, 0.2]], over, screws: [[-1.28, 1.08], [0.56, 1.22], [-0.8, 0.52], [0.5, 0.56]] });
  // Gills where the hot air leaves.
  for (const s of [1, -1]) for (let i = 0; i < 4; i += 1) {
    const [z, y] = [-1.0 + i * 0.22, 1.74 - i * 0.012];
    frame.add(KIND.black, block(0.03, 0.34, 0.07, 0.012).rotateX(-0.42).translate(s * (over(z, y) + 0.006), y, z));
  }
  for (const s of [1, -1]) {
    frame.add(KIND.black, bar([s * 0.54, 2.42, -1.84], [s * 0.82, 2.62, -1.72], 0.026));
    frame.paint(knob([s * 0.93, 2.64, -1.71], 0.18, 1.2, 0.6, 0.6));
    frame.add(KIND.chrome, new THREE.CircleGeometry(0.15, 20).scale(1.2, 0.58, 1).rotateY(-s * 0.16).translate(s * 0.93, 2.64, -1.6));
  }
  const pane = screen(0.46, 2.46, 2.98, -2.14, 0.66, 0.56);

  swingarm(arm, { pivot: [1.1, 0.84], axle: axles[1], x: 0.48, kind: KIND.alu, sprocket: 0.42, drive: [1.0, 0.72, 0.16], cx: -0.39 });
  arm.part([0, 0.9, 1.4]);
  guard(arm, [0.92, 2.14], 0.98, 0.37, -0.1, 1.35, KIND.black);
  front.part([0, 0, -2.4]);
  wheel(front, f, "cast", [-1, 1], 0.54);
  rear.part([0, 0, 2.4]);
  wheel(rear, r, "solid", [1], 0.36, 0.42);
  const crew = body({ size: 2.7, hip: [0, 2.38, 0.94], bend: [0.78, 1.08], ...grip, thick: 0.062, knee: [0.76, 2.16, -0.42], foot: [0.5, 1.3, 1.06], toe: 0.1, sole: -0.35, low: -0.02, high: 0.07, free: 1 });
  return {
    frame: frame.build(), steer: steer.build(), fork: fork.build(), front: front.build(), arm: arm.build(), rear: rear.build(), glass: pane.glass, dials, loose: false,
    lamps: [[merged([slit(0, 2.06, -2.69, 0.3, 0.1, 0), ...both((s) => slit(s * 0.33, 2.1, -2.5, 0.2, 0.09, s * -0.75))]), "#eaf6ff", 8], ...both((s) => slit(s * 0.37, 1.92, -2.46, 0.14, 0.025, s * -0.7)).map((g): Lamp => [g, "glow", 3])],
    steerLamps: [], rims: [], stop: merged(both((s) => slit(s * 0.13, 2.56, 2.98, 0.16, 0.05, s * 0.6))),
    crew, helm: { at: head, axis, swing: 0.38 }, axles, pivot: [1.1, 0.84], travel: [0.18, 0.18], gunAt: [0, 1.7, -2.0], beams: [[-0.2, 2.08, -2.8], [0.2, 2.08, -2.8]],
    crate: CRATE, solids: solidsOf(crew, [[0, 2.36, -0.3], [0.5, 0.42, 0.9], "paint"], [[0, 2.36, 1.9], [0.34, 0.28, 0.9], "paint"]),
    pipes: [[-0.6, 0.96, 2.36], [0.6, 0.96, 2.36]], pipe: 0.15, tips: [[-0.6, 1.9, 1.6], [0.6, 1.9, 1.6]], eye: [0, 3.3, 0.02],
  };
}
