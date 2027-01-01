/**
 * More dirt bikes: a light two-stroke for jumps, a tall rally machine, and one that left the dirt for the
 * street. Built from the same parts as the others in motorbikes.ts.
 */
import * as THREE from "three";
import { detail } from "./detail";
import { bars, beam, both, can, cases, CRATE, cylinder, dash, forks, guard, hull, merged, pegs, radiator, slit, solidsOf, swingarm, type Lamp, type Machine } from "./motorbikes";
import { aim, bar, block, curve, Kit, KIND, knob, lathe, nut, pair, pipe, screw, spring, wheel, type G, type P, type Tyre } from "./plate";
import { body } from "./rider";
import { screen } from "./shipyard";

const fine = !detail.phone;
const V3 = THREE.Vector3;
const kits = (): Kit[] => Array.from({ length: 6 }, () => new Kit());

/** A pipe that swells and narrows on its way: its radius at even steps from one end to the other. */
export function swell(list: readonly P[], radii: readonly number[], seg = 44): G {
  const line = new THREE.CatmullRomCurve3(list.map((p) => new V3(...p)), false, "catmullrom", 0.5);
  const [n, sides] = [fine ? seg : Math.ceil(seg * 0.6), fine ? 16 : 8];
  const g = new THREE.TubeGeometry(line, n, 1, sides);
  const p = g.getAttribute("position");
  const wide = curve(radii.map((r, i) => [i / (radii.length - 1), r] as const));
  const c = new V3();
  for (let i = 0; i <= n; i += 1) {
    line.getPointAt(i / n, c);
    const r = wide(i / n);
    for (let j = 0; j <= sides; j += 1) {
      const k = i * (sides + 1) + j;
      p.setXYZ(k, c.x + (p.getX(k) - c.x) * r, c.y + (p.getY(k) - c.y) * r, c.z + (p.getZ(k) - c.z) * r);
    }
  }
  return g;
}

/* --------------------------------- MB-7 Cricket -------------------------------- */

/** A two-stroke: hardly any weight, one fat pipe round its engine, and plates for a number instead of lamps. */
export function cricket(): Machine {
  const [frame, steer, fork, front, arm, rear] = kits();
  const [f, r]: [Tyre, Tyre] = [{ r: 0.97, w: 0.13, wall: 0.19, tread: "knob" }, { r: 0.89, w: 0.18, wall: 0.26, tread: "knob" }];
  const axles = [[0.97, -2.06, 0.97], [0.89, 1.72, 0.89]] as const;
  const { head, axis, at } = forks(steer, fork, { axle: [0.97, -2.06], rake: 0.45, long: 2.16, gap: 0.27, r: 0.08, tube: KIND.alu, disc: 0.38, w: f.w, one: true });
  const grip = bars(steer, { w: 1.1, y: head[1] + 0.18, z: head[2] + 0.02, back: 0.18, rise: 0.24, bar: KIND.frame }, head);
  // The pad on the bar, square like a pillow.
  steer.add(KIND.seat, block(0.5, 0.17, 0.17, 0.06).translate(0, head[1] + 0.36, head[2] + 0.04));
  const dials = dash(steer, 0.3, [0, head[1] + 0.15, head[2] - 0.16]);
  steer.part([0, 0.9, -1.8]);
  hull(steer, [[-1.66, 2.16, 2.3, 0.17, 0.24, 0.2], [-1.62, 2.08, 2.74, 0.22, 0.32, 0.3], [-1.5, 2.1, 2.8, 0.22, 0.32, 0.3], [-1.42, 2.2, 2.72, 0.18, 0.27, 0.24]]);
  steer.part([0, 1.2, -1.6]);
  hull(steer, [[-2.92, 2.3, 2.34, 0.09, 0.15, 0.08], [-2.6, 2.2, 2.28, 0.18, 0.24, 0.16], [-2.05, 2.1, 2.2, 0.19, 0.25, 0.14], [-1.5, 1.98, 2.08, 0.16, 0.21, 0.1], [-1.16, 1.84, 1.92, 0.09, 0.13, 0.06]]);
  for (const s of [1, -1]) {
    fork.part([s * 0.9, 0, -0.9]);
    fork.paint(beam(at(0.06, s * 0.28, -0.12), at(0.84, s * 0.28, -0.11), 0.075, 0.02, 0.07, 0.02));
  }

  // Round steel tubes: one spine, one down tube that splits under the engine.
  frame.part([0, 1.2, 0]);
  frame.add(KIND.frame, aim(lathe([[0.12, -0.4], [0.12, 0.08], [0.1, 0.1]], 18), [0, head[1] - 0.18, head[2]], axis));
  frame.add(KIND.frame, bar([0, 2.44, -0.98], [0, 2.14, 0.3], 0.07), pipe([[0, 2.26, -1.02], [0, 1.7, -0.84], [0, 1.2, -0.66]], 0.06, 20, 10));
  for (const s of [1, -1]) {
    frame.add(KIND.frame, pipe([[0, 1.24, -0.68], [s * 0.15, 0.86, -0.56], [s * 0.22, 0.6, -0.24], [s * 0.24, 0.6, 0.3], [s * 0.27, 0.82, 0.58], [s * 0.28, 1.12, 0.64], [s * 0.24, 1.7, 0.44], [s * 0.05, 2.14, 0.24]], 0.048, 46, 8));
    frame.add(KIND.frame, bar([s * 0.08, 2.14, 0.3], [s * 0.17, 2.56, 1.56], 0.032), bar([s * 0.25, 1.5, 0.54], [s * 0.17, 2.46, 1.24], 0.028), bar([s * 0.02, 2.3, -0.6], [s * 0.2, 1.84, 0.36], 0.036));
    frame.add(KIND.alu, block(0.03, 0.34, 0.26, 0.012).rotateX(0.2).translate(s * 0.29, 1.18, 0.62));
    nut(frame, [s * 0.3, 1.14, 0.64], [s, 0, 0], 0.07);
  }
  frame.part([0, -1.6, 0]);
  cases(frame, [0.96, 0.02], 0.32, 0.34, 0.98);
  cylinder(frame, [0, 1.2, -0.2], [0, 0.97, -0.26], 0.5, 0.62, 5, KIND.alu, true);
  // Carburettor behind it, with the rubber that leads to the air box.
  frame.add(KIND.alu, aim(lathe([[0.1, 0], [0.13, 0.04], [0.13, 0.2], [0.1, 0.24]], 18), [0, 1.5, 0.02], [0, 0.2, 1]), block(0.16, 0.2, 0.16, 0.04).translate(0, 1.42, 0.14));
  frame.add(KIND.rubber, pipe([[0, 1.54, 0.24], [0, 1.62, 0.46], [0, 1.78, 0.68]], 0.1, 12, 10));
  spring(frame, [0, 0.98, 0.76], [0, 1.96, 0.56], 0.14, 8);
  for (const s of [1, -1]) frame.add(KIND.black, block(0.1, 0.62, 0.36, 0.03).rotateX(-0.25).translate(s * 0.28, 1.98, -0.74));
  // The pipe: thin at the engine, fat as a leg beside it, thin again.
  frame.part([1.8, 0.4, 0.4]);
  frame.add(KIND.titan, swell([[0.0, 1.5, -0.46], [0.04, 1.3, -0.84], [0.3, 1.0, -0.92], [0.43, 1.02, -0.5], [0.42, 1.36, -0.08], [0.37, 1.7, 0.3], [0.33, 1.94, 0.7]], [0.07, 0.085, 0.13, 0.175, 0.17, 0.11, 0.055]));
  for (const p of [[0.33, 1.9, 0.62], [0.24, 1.04, -0.9]] as P[]) frame.add(KIND.alu, knob(p, 0.045));
  can(frame, [0.33, 1.92, 0.66], [0.34, 2.3, 1.5], 0.095, KIND.alu);
  pegs(frame, 0.5, 1.12, 0.44, [0.28, 1.12, 0.6]);

  // Plastic: short shrouds, square plates for the number, tail kicked up.
  const wide = curve([[-1.3, 0.6], [-0.8, 0.5], [-0.2, 0.32], [0.5, 0.31], [1.6, 0.25]]);
  const over = (z: number, y: number): number => wide(z) * (1 - 0.14 * Math.abs(y - 2.2));
  frame.part([1.5, 0.7, -0.6]);
  pair(frame, { outline: [[-1.26, 2.58, 0.08], [-0.6, 2.7, 0.1], [0.1, 2.56, 0.08], [-0.34, 2.26, 0.06], [-0.62, 1.8, 0.07], [-0.9, 1.68, 0.1], [-1.02, 2.14, 0.1]], over, screws: [[-0.92, 2.5], [-0.38, 2.44], [-0.8, 1.9]] });
  frame.part([1.5, 0.5, 1]);
  pair(frame, { outline: [[0.38, 2.5, 0.06], [1.56, 2.6, 0.08], [1.44, 2.1, 0.12], [0.9, 1.78, 0.12], [0.46, 1.96, 0.08]], over, screws: [[0.56, 2.34], [1.34, 2.46], [0.94, 1.92]] });
  frame.part([0, 1.9, 0]);
  hull(frame, [[-0.9, 2.5, 2.68, 0.1, 0.16, 0.09], [-0.56, 2.38, 2.8, 0.17, 0.24, 0.13], [-0.1, 2.38, 2.72, 0.17, 0.22, 0.12], [0.16, 2.42, 2.6, 0.13, 0.17, 0.1]]);
  frame.add(KIND.black, aim(lathe([[0.09, 0], [0.09, 0.05], [0.07, 0.07], [0, 0.07]], 16), [0, 2.78, -0.5], [0, 1, -0.1]), pipe([[0, 2.84, -0.5], [0.04, 2.96, -0.66], [0.05, 2.9, -0.9]], 0.016, 12, 6));
  frame.part([0, 1.8, 0.8]);
  hull(frame, [[-0.62, 2.74, 2.88, 0.1, 0.14, 0.08], [0.0, 2.58, 2.86, 0.15, 0.19, 0.13], [0.8, 2.56, 2.82, 0.18, 0.22, 0.17], [1.4, 2.62, 2.86, 0.16, 0.2, 0.15], [1.62, 2.7, 2.82, 0.11, 0.14, 0.09]], KIND.seat);
  frame.part([0, 1.1, 1.7]);
  hull(frame, [[1.1, 2.5, 2.62, 0.16, 0.22, 0.13], [1.7, 2.66, 2.78, 0.17, 0.23, 0.13], [2.2, 2.9, 2.98, 0.14, 0.19, 0.11], [2.46, 3.04, 3.08, 0.08, 0.12, 0.07]]);

  swingarm(arm, { pivot: [1.12, 0.66], axle: axles[1], x: 0.32, kind: KIND.alu, sprocket: 0.46, drive: [1.02, 0.46, 0.12], cx: -0.23 });
  front.part([0, 0, -2.4]);
  wheel(front, f, "wire", [-1], 0.38, 0, KIND.frame);
  rear.part([0, 0, 2.4]);
  wheel(rear, r, "wire", [1], 0.32, 0.46, KIND.frame);
  const crew = body({ size: 2.7, hip: [0, 2.98, 0.62], bend: [0.34, 0.68], ...grip, elbow: [1.62, 3.46, 0.15], thick: 0.062, knee: [0.7, 2.32, -0.44], foot: [0.5, 1.28, 0.42], toe: 0.1, sole: -0.05, low: -0.03, high: 0.28, free: 1, peak: true });
  return {
    frame: frame.build(), steer: steer.build(), fork: fork.build(), front: front.build(), arm: arm.build(), rear: rear.build(), glass: null, dials, loose: true,
    lamps: [], steerLamps: [[slit(0, 2.24, -1.69, 0.34, 0.07, 0), "#eaf6ff", 9]], rims: [],
    stop: slit(0, 2.94, 2.3, 0.16, 0.04, 0), crew, helm: { at: head, axis, swing: 0.58 }, axles, pivot: [1.12, 0.66], travel: [0.46, 0.46], gunAt: [0, 1.72, -1.5], beams: [[0, 2.24, -1.78]],
    crate: CRATE, solids: solidsOf(crew, [[0, 2.52, -0.5], [0.36, 0.3, 0.66], "paint"], [[0, 2.66, 1.5], [0.22, 0.14, 0.74], "paint"]),
    pipes: [[0.34, 2.32, 1.56]], pipe: 0.09, tips: [[-0.48, 2.14, 1.45], [0.58, 2.02, 1.45]], eye: [0, 4.14, 0.02],
  };
}

/* ---------------------------------- MB-8 Mesa --------------------------------- */

/** A rally bike: a tower of maps behind a tall screen, tanks on all sides, and a plate under the engine. */
export function mesa(): Machine {
  const [frame, steer, fork, front, arm, rear] = kits();
  const [f, r]: [Tyre, Tyre] = [{ r: 0.99, w: 0.15, wall: 0.21, tread: "knob" }, { r: 0.92, w: 0.21, wall: 0.26, tread: "trail" }];
  const axles = [[0.99, -2.24, 0.99], [0.92, 1.92, 0.92]] as const;
  const { head, axis, at } = forks(steer, fork, { axle: [0.99, -2.24], rake: 0.46, long: 2.22, gap: 0.3, r: 0.09, tube: KIND.gold, disc: 0.44, w: f.w, one: true });
  const grip = bars(steer, { w: 1.14, y: head[1] + 0.22, z: head[2] + 0.04, back: 0.16, rise: 0.2, guards: true }, head);
  steer.part([0, 1.2, -1.6]);
  hull(steer, [[-3.14, 2.24, 2.3, 0.07, 0.12, 0.06], [-2.75, 2.18, 2.28, 0.18, 0.24, 0.14], [-2.2, 2.12, 2.24, 0.22, 0.28, 0.15], [-1.64, 2.0, 2.12, 0.2, 0.26, 0.12], [-1.24, 1.84, 1.94, 0.12, 0.16, 0.08]]);
  for (const s of [1, -1]) {
    fork.part([s * 0.9, 0, -0.9]);
    fork.paint(beam(at(0.08, s * 0.31, -0.14), at(0.94, s * 0.31, -0.13), 0.085, 0.022, 0.1, 0.022));
  }

  frame.part([0, 1.2, 0]);
  frame.add(KIND.frame, aim(lathe([[0.14, -0.42], [0.14, 0.1], [0.1, 0.12]], 18), [0, head[1] - 0.2, head[2]], axis));
  const n: P[] = [[0.14, 2.52, -1.12], [0.16, 2.1, -1.2], [0.34, 2.24, -0.4], [0.36, 1.72, -0.56], [0.36, 1.9, 0.34], [0.34, 1.2, 0.64]];
  for (const s of [1, -1]) {
    for (const [a, b] of [[0, 2], [1, 3], [1, 2], [2, 4], [3, 4], [2, 3], [4, 5], [3, 5]] as const) frame.add(KIND.frame, bar([s * n[a][0], n[a][1], n[a][2]], [s * n[b][0], n[b][1], n[b][2]], 0.048));
    frame.add(KIND.frame, bar([s * 0.34, 1.9, 0.34], [s * 0.2, 2.56, 1.84], 0.036), bar([s * 0.34, 1.36, 0.6], [s * 0.2, 2.44, 1.5], 0.032));
    frame.add(KIND.frame, pipe([[s * 0.16, 2.06, -1.14], [s * 0.24, 1.3, -0.86], [s * 0.26, 0.66, -0.5], [s * 0.28, 0.6, 0.2], [s * 0.32, 1.0, 0.64]], 0.046, 34, 8));
  }
  frame.part([0, -1.6, 0]);
  cases(frame, [1.02, 0.0], 0.4, 0.4, 1.2);
  cylinder(frame, [0, 1.26, -0.24], [0, 0.98, -0.16], 0.58, 0.8, 6, KIND.alu);
  radiator(frame, 0.7, 0.66, 1.72, -0.98, 0.16);
  spring(frame, [0, 1.04, 0.8], [0, 2.06, 0.52], 0.15, 8);
  // The plate under it: folded sheet, bent up in front, with slots.
  frame.part([0, -1.4, -0.4]);
  frame.add(KIND.alu, block(0.74, 0.05, 1.1, 0.02).translate(0, 0.44, 0.04), block(0.7, 0.05, 0.62, 0.02).rotateX(0.86).translate(0, 0.66, -0.68));
  for (const s of [1, -1]) frame.add(KIND.alu, block(0.05, 0.3, 1.0, 0.02).rotateZ(-s * 0.3).translate(s * 0.4, 0.58, 0.04));
  if (fine) for (const s of [1, -1]) for (const z of [-0.3, 0.05, 0.4]) screw(frame, [s * 0.44, 0.62, z], [s, 0.3, 0], 0.03);
  frame.part([1.8, 0.4, 0.4]);
  frame.add(KIND.titan, pipe([[0.04, 1.72, -0.56], [0.14, 1.5, -0.86], [0.36, 1.26, -0.74], [0.44, 1.3, -0.1], [0.42, 1.6, 0.44], [0.4, 1.9, 0.9]], 0.085, 42));
  can(frame, [0.4, 1.86, 0.82], [0.44, 2.3, 1.96], 0.15, KIND.black, 0.85);
  pegs(frame, 0.54, 1.16, 0.46, [0.32, 1.18, 0.62]);

  // Tank, and the two others that hang low on its sides; the seat is flat and the tail holds water and tools.
  frame.part([0, 1.9, 0]);
  hull(frame, [[-1.04, 2.34, 2.66, 0.14, 0.26, 0.12], [-0.72, 2.2, 2.92, 0.28, 0.46, 0.2], [-0.2, 2.16, 2.9, 0.28, 0.42, 0.2], [0.2, 2.24, 2.72, 0.2, 0.28, 0.15], [0.42, 2.3, 2.56, 0.14, 0.18, 0.11]]);
  frame.add(KIND.alu, aim(lathe([[0.14, 0], [0.14, 0.03], [0.1, 0.05], [0, 0.05]], 24), [0, 2.9, -0.46], [0, 1, -0.02]));
  const wide = curve([[-1.5, 0.6], [-0.9, 0.72], [-0.3, 0.58], [0.3, 0.4], [1.7, 0.3]]);
  const over = (z: number, y: number): number => wide(z) * (1 - 0.13 * Math.abs(y - 1.9));
  frame.part([1.6, 0.5, -0.8]);
  pair(frame, { outline: [[-1.5, 2.7, 0.12], [-1.0, 2.84, 0.12], [-0.2, 2.56, 0.14], [0.06, 2.2, 0.1], [-0.3, 1.72, 0.14], [-0.62, 1.3, 0.16], [-1.06, 1.36, 0.16], [-1.24, 1.9, 0.14]], over, screws: [[-1.2, 2.62], [-0.3, 2.34], [-0.96, 1.52], [-0.52, 1.56]] });
  frame.part([1.5, 0.5, 1]);
  pair(frame, { outline: [[0.42, 2.44, 0.08], [1.84, 2.66, 0.1], [1.76, 2.26, 0.14], [1.0, 1.9, 0.14], [0.5, 1.96, 0.1]], over, screws: [[0.64, 2.3], [1.6, 2.5], [1.04, 2.06]] });
  frame.part([0, 1.8, 0.8]);
  hull(frame, [[0.1, 2.56, 2.78, 0.15, 0.2, 0.13], [0.5, 2.5, 2.74, 0.24, 0.28, 0.22], [1.1, 2.52, 2.78, 0.24, 0.28, 0.22], [1.56, 2.6, 2.84, 0.2, 0.24, 0.18]], KIND.seat);
  frame.part([0, 1.2, 1.7]);
  hull(frame, [[1.36, 2.5, 2.74, 0.2, 0.26, 0.2], [1.9, 2.62, 2.96, 0.22, 0.28, 0.2], [2.3, 2.74, 2.98, 0.18, 0.24, 0.16], [2.72, 2.88, 2.96, 0.09, 0.14, 0.08]]);
  // A bag on the tail, held by two straps.
  frame.add(KIND.seat, block(0.44, 0.24, 0.5, 0.08).translate(0, 3.04, 2.02));
  for (const z of [1.9, 2.14]) frame.add(KIND.frame, block(0.46, 0.26, 0.05, 0.02).translate(0, 3.04, z));

  // The tower: two lamps, one above the other, the roll of maps and the screen over all of it.
  frame.part([0, 0.9, -1.9]);
  hull(frame, [[-2.0, 2.34, 3.02, 0.14, 0.2, 0.14], [-1.9, 2.26, 3.14, 0.24, 0.33, 0.24], [-1.66, 2.3, 3.16, 0.28, 0.4, 0.3], [-1.46, 2.4, 3.1, 0.26, 0.38, 0.3]]);
  for (const s of [1, -1]) frame.add(KIND.black, bar([s * 0.14, 2.5, -1.1], [s * 0.24, 2.6, -1.5], 0.035), bar([s * 0.14, 2.16, -1.2], [s * 0.24, 2.4, -1.5], 0.03));
  frame.add(KIND.black, block(0.42, 0.42, 0.24, 0.05).rotateX(-0.3).translate(0, 3.3, -1.44));
  frame.add(KIND.alu, aim(lathe([[0.05, -0.27], [0.05, 0.27]], 12), [0, 3.38, -1.3], [1, 0, 0]));
  const dials = dash(frame, 0.56, [0, 3.08, -1.24], -0.42);
  const pane = screen(0.4, 3.08, 3.78, -1.88, 0.34, 0.4);
  for (const s of [1, -1]) frame.add(KIND.black, bar([s * 0.3, 2.96, -1.6], [s * 0.33, 3.5, -1.5], 0.022));

  swingarm(arm, { pivot: [1.16, 0.68], axle: axles[1], x: 0.36, kind: KIND.alu, sprocket: 0.44, drive: [1.06, 0.5, 0.13], cx: -0.26 });
  front.part([0, 0, -2.4]);
  wheel(front, f, "wire", [-1], 0.44, 0, KIND.black);
  rear.part([0, 0, 2.4]);
  wheel(rear, r, "wire", [1], 0.34, 0.44, KIND.black);
  const crew = body({ size: 2.7, hip: [0, 2.9, 0.72], bend: [0.18, 0.44], ...grip, elbow: [1.56, 3.24, 0.25], thick: 0.062, knee: [0.84, 2.36, -0.46], foot: [0.54, 1.32, 0.44], toe: 0.1, sole: -0.05, low: -0.02, high: 0.24, free: 0.9, peak: true });
  return {
    frame: frame.build(), steer: steer.build(), fork: fork.build(), front: front.build(), arm: arm.build(), rear: rear.build(), glass: pane.glass, dials, loose: false,
    lamps: [merged([2.54, 2.86].map((y) => new THREE.CircleGeometry(0.13, 22).rotateY(Math.PI).translate(0, y, -2.03)))].map((g): Lamp => [g, "#fff3dc", 9]), steerLamps: [], rims: [],
    stop: slit(0, 2.88, 2.62, 0.22, 0.05, 0), crew, helm: { at: head, axis, swing: 0.52 }, axles, pivot: [1.16, 0.68], travel: [0.46, 0.44], gunAt: [0, 1.84, -1.74], beams: [[0, 2.7, -2.12]],
    crate: CRATE, solids: solidsOf(crew, [[0, 2.5, -0.5], [0.5, 0.44, 0.74], "paint"], [[0, 2.66, 1.7], [0.28, 0.24, 0.8], "paint"]),
    pipes: [[0.45, 2.32, 2.02]], pipe: 0.13, tips: [[-0.52, 2.18, 1.7], [0.66, 2.0, 1.7]], eye: [0, 4.14, 0.36],
  };
}

/* ---------------------------------- MB-9 Imp --------------------------------- */

/** A dirt bike that moved to town: small wheels with soft road tyres, a huge front brake and two cans under the seat. */
export function imp(): Machine {
  const [frame, steer, fork, front, arm, rear] = kits();
  const [f, r]: [Tyre, Tyre] = [{ r: 0.84, w: 0.17, wall: 0.18, tread: "road" }, { r: 0.85, w: 0.23, wall: 0.19, tread: "road" }];
  const axles = [[0.84, -1.94, 0.84], [0.85, 1.72, 0.85]] as const;
  const { head, axis, at } = forks(steer, fork, { axle: [0.84, -1.94], rake: 0.43, long: 2.02, gap: 0.31, r: 0.088, tube: KIND.black, disc: 0.6, w: f.w, one: true });
  const grip = bars(steer, { w: 1.1, y: head[1] + 0.2, z: head[2] + 0.02, back: 0.14, rise: 0.16, guards: true, mirrors: "ends", bar: KIND.alu }, head);
  const dials = dash(steer, 0.42, [0, head[1] + 0.16, head[2] - 0.2]);
  // A face like a beetle: two slits over a short beak.
  steer.part([0, 0.9, -1.8]);
  hull(steer, [[-1.82, 2.06, 2.16, 0.1, 0.18, 0.1], [-1.7, 1.96, 2.44, 0.2, 0.34, 0.2], [-1.46, 1.96, 2.66, 0.24, 0.38, 0.24], [-1.26, 2.08, 2.62, 0.18, 0.28, 0.18]]);
  steer.part([0, 1.2, -1.6]);
  hull(steer, [[-2.44, 1.96, 2.0, 0.05, 0.1, 0.05], [-2.16, 1.92, 2.0, 0.15, 0.2, 0.11], [-1.7, 1.86, 1.96, 0.18, 0.23, 0.12], [-1.3, 1.76, 1.84, 0.12, 0.16, 0.08]]);
  for (const s of [1, -1]) {
    fork.part([s * 0.9, 0, -0.9]);
    fork.paint(beam(at(0.1, s * 0.33, -0.12), at(0.72, s * 0.33, -0.11), 0.05, 0.02, 0.08, 0.02));
  }
  fork.part([0, 0.8, -1.4]);
  guard(fork, [0.84, -1.94], 0.9, 0.2, -0.8, 0.3, KIND.carbon);

  frame.part([0, 1.2, 0]);
  frame.add(KIND.frame, aim(lathe([[0.13, -0.4], [0.13, 0.1], [0.1, 0.12]], 18), [0, head[1] - 0.2, head[2]], axis));
  const n: P[] = [[0.13, 2.36, -0.96], [0.15, 1.94, -1.02], [0.32, 2.1, -0.3], [0.33, 1.62, -0.48], [0.34, 1.8, 0.34], [0.33, 1.14, 0.6]];
  for (const s of [1, -1]) {
    for (const [a, b] of [[0, 2], [1, 3], [1, 2], [2, 4], [3, 4], [2, 3], [4, 5], [3, 5]] as const) frame.add(KIND.frame, bar([s * n[a][0], n[a][1], n[a][2]], [s * n[b][0], n[b][1], n[b][2]], 0.05));
    for (const p of n.slice(2)) frame.add(KIND.frame, knob([s * p[0], p[1], p[2]], 0.062));
    frame.add(KIND.frame, bar([s * 0.33, 1.8, 0.34], [s * 0.19, 2.5, 1.5], 0.034), bar([s * 0.33, 1.3, 0.58], [s * 0.19, 2.36, 1.2], 0.03));
  }
  frame.part([0, -1.6, 0]);
  cases(frame, [0.96, 0.0], 0.4, 0.4, 1.16);
  cylinder(frame, [0, 1.2, -0.28], [0, 0.94, -0.34], 0.6, 0.74, 5, KIND.red);
  radiator(frame, 0.66, 0.6, 1.56, -0.94, 0.14);
  spring(frame, [0.06, 1.04, 0.72], [0.06, 1.94, 0.44], 0.14, 7);
  hull(frame, [[-0.92, 0.72, 1.02, 0.14, 0.24, 0.16], [-0.66, 0.5, 1.0, 0.26, 0.42, 0.38], [0.1, 0.44, 0.78, 0.3, 0.45, 0.42], [0.56, 0.48, 0.66, 0.24, 0.34, 0.3]], -1, 0, 60);
  frame.part([1.2, 0.4, 0.8]);
  for (const s of [1, -1]) {
    frame.add(KIND.titan, pipe([[s * 0.06, 1.66, -0.62], [s * 0.2, 1.36, -0.86], [s * 0.36, 1.14, -0.6], [s * 0.4, 1.3, 0.0], [s * 0.36, 1.66, 0.52], [s * 0.24, 2.04, 1.0]], 0.066, 38));
    can(frame, [s * 0.23, 2.0, 0.94], [s * 0.2, 2.36, 1.94], 0.115, KIND.titan);
  }
  pegs(frame, 0.52, 1.14, 0.56, [0.32, 1.16, 0.6]);

  const wide = curve([[-1.3, 0.56], [-0.8, 0.56], [-0.2, 0.42], [0.5, 0.35], [1.6, 0.3]]);
  const over = (z: number, y: number): number => wide(z) * (1 - 0.16 * Math.abs(y - 2.1));
  frame.part([1.5, 0.7, -0.6]);
  pair(frame, { outline: [[-1.4, 2.16, 0.06], [-0.86, 2.56, 0.1], [0.14, 2.5, 0.1], [0.3, 2.28, 0.08], [-0.36, 2.02, 0.08], [-0.74, 1.6, 0.08], [-1.0, 1.84, 0.12]], over, screws: [[-0.86, 2.36], [-0.04, 2.36], [-0.78, 1.8]] });
  frame.part([1.5, 0.5, 1]);
  pair(frame, { outline: [[0.42, 2.46, 0.08], [1.5, 2.66, 0.08], [1.9, 2.72, 0.05], [1.3, 2.3, 0.12], [0.72, 2.04, 0.1]], over, screws: [[0.66, 2.34], [1.36, 2.52]] });
  frame.part([0, 1.9, 0]);
  hull(frame, [[-0.92, 2.34, 2.56, 0.12, 0.2, 0.1], [-0.56, 2.2, 2.74, 0.22, 0.32, 0.17], [-0.06, 2.22, 2.66, 0.22, 0.3, 0.16], [0.2, 2.28, 2.5, 0.16, 0.2, 0.12]]);
  frame.part([0, 1.8, 0.8]);
  hull(frame, [[-0.34, 2.62, 2.8, 0.13, 0.17, 0.1], [0.12, 2.44, 2.74, 0.18, 0.23, 0.15], [0.8, 2.42, 2.7, 0.23, 0.28, 0.21], [1.3, 2.54, 2.8, 0.2, 0.25, 0.18], [1.54, 2.62, 2.78, 0.14, 0.18, 0.12]], KIND.seat);
  frame.part([0, 1.1, 1.7]);
  hull(frame, [[1.1, 2.4, 2.54, 0.18, 0.25, 0.15], [1.6, 2.6, 2.76, 0.17, 0.24, 0.14], [2.06, 2.8, 2.9, 0.1, 0.16, 0.08]]);
  frame.add(KIND.black, beam([0, 2.5, 1.9], [0, 1.9, 2.3], 0.05, 0.03, 0.1, 0.02), block(0.34, 0.22, 0.02, 0.008).rotateX(-0.35).translate(0, 1.86, 2.34));

  swingarm(arm, { pivot: [1.12, 0.64], axle: axles[1], x: 0.37, kind: KIND.black, sprocket: 0.44, drive: [1.02, 0.48, 0.13], cx: -0.28 });
  arm.part([0, 0.9, 1.4]);
  guard(arm, [0.85, 1.72], 0.91, 0.24, 0.3, 1.3, KIND.carbon);
  front.part([0, 0, -2.4]);
  wheel(front, f, "wire", [-1], 0.58, 0, KIND.frame);
  rear.part([0, 0, 2.4]);
  wheel(rear, r, "wire", [1], 0.34, 0.44, KIND.frame);
  const crew = body({ size: 2.7, hip: [0, 2.84, 0.66], bend: [0.3, 0.6], ...grip, elbow: [1.56, 3.24, 0.15], thick: 0.062, knee: [0.74, 2.3, -0.42], foot: [0.5, 1.3, 0.54], toe: 0.1, sole: -0.1, low: -0.02, high: 0.2, free: 1, peak: true });
  return {
    frame: frame.build(), steer: steer.build(), fork: fork.build(), front: front.build(), arm: arm.build(), rear: rear.build(), glass: null, dials, loose: true,
    lamps: [], steerLamps: [...both((s) => slit(s * 0.15, 2.28, -1.72, 0.2, 0.06, s * -0.45, s * 0.3)).map((g): Lamp => [g, "#eaf6ff", 9]), [slit(0, 2.08, -1.79, 0.16, 0.03, 0), "glow", 3]], rims: [],
    stop: slit(0, 2.78, 2.04, 0.2, 0.045, 0), crew, helm: { at: head, axis, swing: 0.54 }, axles, pivot: [1.12, 0.64], travel: [0.32, 0.32], gunAt: [0, 1.72, -1.5], beams: [[0, 2.28, -1.85]],
    crate: CRATE, solids: solidsOf(crew, [[0, 2.4, -0.45], [0.42, 0.36, 0.7], "paint"], [[0, 2.56, 1.5], [0.24, 0.14, 0.6], "paint"]),
    pipes: [[-0.2, 2.38, 2.0], [0.2, 2.38, 2.0]], pipe: 0.11, tips: [[-0.5, 2.1, 1.5], [0.5, 2.1, 1.5]], eye: [0, 3.98, 0.06],
  };
}
