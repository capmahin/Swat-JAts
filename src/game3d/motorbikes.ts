/**
 * The motorbikes. Every one is put together the way a real one is: a frame, an engine with its
 * covers and screws, a fork with two clamps, a swingarm, wheels, brakes, a chain, and the panels
 * on top. The front points to -z and the tyres stand on y = 0.
 */
import * as THREE from "three";
import { detail } from "./detail";
import { aim, bar, block, chain, curve, fins, Kit, KIND, knob, lathe, nut, pair, pipe, ring, screw, spring, wheel, type G, type Kind, type Made, type P, type Tyre } from "./plate";
import { body, type Body } from "./rider";
import { screen, seen, type Crate, type Solid } from "./shipyard";
import { Cage } from "./subdivide";

const fine = !detail.phone;
const V3 = THREE.Vector3;

/** What can be seen shining: shape, colour ("glow": the one of the skin), strength. */
export type Lamp = readonly [shape: G, color: string, power: number];

export interface Machine {
  /** Fixed parts; what turns with the bar; the lower fork; the swingarm; both wheels around their own axle. */
  frame: Made;
  steer: Made;
  fork: Made;
  front: Made;
  arm: Made;
  rear: Made;
  glass: G | null;
  dials: G;
  /** The dials and the glass turn with the bar. */
  loose: boolean;
  lamps: Lamp[];
  /** Lamps that turn with the bar, and the ones on the wheels. */
  steerLamps: Lamp[];
  rims: G[];
  stop: G;
  crew: Body;
  /** Steering axis: a point on it and its direction. */
  helm: { at: P; axis: P; swing: number };
  /** Axles: y, z and the radius of the wheel. */
  axles: readonly [front: readonly [number, number, number], rear: readonly [number, number, number]];
  pivot: readonly [y: number, z: number];
  /** How far the springs travel. */
  travel: readonly [front: number, rear: number];
  gunAt: P;
  gun: G;
  /** Headlights, for their beams. */
  beams: P[];
  crate: Crate;
  solids: readonly Solid[];
  pipes: P[];
  pipe: number;
  tips: P[];
  eye: P;
}

/** A body of six-sided rings along z: z, floor, roof, then half widths at the floor, in the middle and at the roof. */
type Ring = readonly [z: number, y0: number, y1: number, w0: number, wm: number, w1: number, mid?: number];
function hull(k: Kit, rows: readonly Ring[], kind: Kind | -1 = -1, x = 0, angle = 42): void {
  const c = new Cage();
  const rings = rows.map(([z, y0, y1, w0, wm, w1, m = 0.5]) => {
    const ym = y0 + (y1 - y0) * m;
    return ([[x - w0, y0, z], [x + w0, y0, z], [x + wm, ym, z], [x + w1, y1, z], [x - w1, y1, z], [x - wm, ym, z]] as P[]).map((p) => c.point(p));
  });
  c.stack(rings, () => 0);
  c.face(0, ...[...rings[0]].reverse());
  c.face(0, ...rings[rings.length - 1]);
  k.cage(c, [kind], fine ? 3 : 2, angle);
}

/** A mudguard round a wheel, from one angle to another. 0 is straight up, positive angles lie in front. */
function guard(k: Kit, [y, z]: readonly [number, number], r: number, w: number, from: number, to: number, kind: Kind | -1 = -1, sharp = 0): void {
  const c = new Cage();
  const n = fine ? 9 : 5;
  const rings = Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1);
    const a = from + (to - from) * t;
    const s = w * (1 - 0.35 * Math.abs(t * 2 - 1) ** 3);
    const list = [[-s, -0.13], [-s * 0.72, 0.02], [0, 0.05 + sharp], [s * 0.72, 0.02], [s, -0.13], [s * 0.9, -0.15], [0, 0.0], [-s * 0.9, -0.15]];
    return list.map(([x, h]) => c.point([x, y + Math.cos(a) * (r + h), z - Math.sin(a) * (r + h)]));
  });
  c.stack(rings, () => 0);
  c.face(0, ...[...rings[0]].reverse());
  c.face(0, ...rings[n - 1]);
  k.cage(c, [kind], fine ? 2 : 1, 50);
}

/** A cast beam that gets thinner: half width and half depth at both ends. */
function beam(a: P, b: P, w0: number, d0: number, w1: number, d1: number, cut = 0.04): G {
  const d = new V3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const l = d.length();
  const g = block(1, l, 1, cut);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i += 1) {
    const t = p.getY(i) / l + 0.5;
    p.setXYZ(i, p.getX(i) * 2 * (w0 + (w1 - w0) * t), p.getY(i) + l / 2, p.getZ(i) * 2 * (d0 + (d1 - d0) * t));
  }
  g.computeVertexNormals();
  return aim(g, a, [d.x, d.y, d.z]);
}

/** Machined parts between two sheets: a silencer with its bands and the hole at its end. */
function can(k: Kit, a: P, b: P, r: number, kind: Kind = KIND.titan, oval = 1): void {
  const d = new V3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const l = d.length();
  const way: P = [d.x, d.y, d.z];
  const seg = fine ? 26 : 14;
  const put = (kd: Kind, rows: Array<[number, number]>): void => void k.add(kd, aim(lathe(rows, seg).scale(oval, 1, 1), a, way));
  put(kind, [[r * 0.45, 0], [r * 0.95, l * 0.14], [r, l * 0.16], [r, l * 0.86]]);
  put(KIND.carbon, [[r * 1.02, l * 0.86], [r * 1.02, l * 0.94], [r * 0.86, l], [r * 0.62, l]]);
  put(KIND.black, [[r * 0.62, l], [r * 0.56, l * 0.8], [0, l * 0.8]]);
  for (const t of [0.17, 0.82]) put(KIND.alu, [[r, l * t], [r * 1.05, l * t + 0.004], [r * 1.05, l * t + 0.05], [r, l * t + 0.054]]);
}

/** A cylinder: barrel with cooling fins, head, and a cover with its screws. */
function cylinder(k: Kit, at: P, way: P, w: number, high: number, count: number, cover: Kind = KIND.alu, round = false): void {
  const u = new V3(...way).normalize();
  const on = (t: number): P => [at[0] + u.x * t, at[1] + u.y * t, at[2] + u.z * t];
  const gap = (high * 0.62) / count;
  k.add(KIND.dull, aim(lathe([[0, 0], [w * 0.4, 0], [w * 0.4, high * 0.7], [0, high * 0.7]], 18), at, way));
  if (round) for (let i = 0; i < count; i += 1) k.add(KIND.black, aim(lathe([[w * 0.36, 0], [w * 0.52, 0.004], [w * 0.52, gap * 0.4], [w * 0.36, gap * 0.44]], fine ? 24 : 12), on(gap * (i + 0.4)), way));
  else fins(k, on(gap * 0.4), way, w, w * 0.94, count, gap, KIND.black);
  k.add(KIND.alu, aim(block(w * 0.96, high * 0.16, w * 0.9, 0.03), on(high * 0.72), way));
  k.add(cover, aim(round ? lathe([[w * 0.5, 0], [w * 0.5, high * 0.1], [w * 0.4, high * 0.18], [0, high * 0.2]], 22) : block(w * 0.86, high * 0.18, w * 0.78, 0.06).translate(0, high * 0.07, 0), on(high * 0.8), way));
  const top = on(high * (round ? 0.93 : 0.955));
  ring(k, top, way, w * 0.4, 4, 0.03, 0.785);
}

/** Gearbox and crank in one casting, with a round cover on each side. */
function cases(k: Kit, [y, z]: readonly [number, number], w: number, r: number, long: number): void {
  hull(k, [[z - long * 0.52, y - r * 0.5, y + r * 0.3, w * 0.6, w * 0.7, w * 0.5], [z - long * 0.3, y - r * 0.95, y + r * 0.75, w * 0.7, w * 0.92, w * 0.72], [z + long * 0.12, y - r, y + r * 0.8, w * 0.72, w * 0.94, w * 0.74], [z + long * 0.42, y - r * 0.7, y + r * 0.72, w * 0.6, w * 0.8, w * 0.6], [z + long * 0.56, y - r * 0.3, y + r * 0.4, w * 0.4, w * 0.6, w * 0.4]], KIND.dull);
  for (const s of [1, -1]) {
    const c: P = [s * w * 0.86, y - r * 0.06, z - long * 0.06];
    const R = r * (s > 0 ? 0.72 : 0.6);
    k.add(s > 0 ? KIND.black : KIND.alu, aim(lathe([[R * 1.12, 0], [R * 1.12, 0.05], [R, 0.09], [R * 0.92, 0.15], [R * 0.5, 0.18], [R * 0.46, 0.15], [0, 0.15]], fine ? 34 : 18), c, [s, 0, 0]));
    ring(k, [c[0] + s * 0.06, c[1], c[2]], [s, 0, 0], R * 1.05, fine ? 9 : 5, 0.03, 0.3);
    k.add(KIND.alu, aim(lathe([[0.2, 0], [0.2, 0.07], [0.15, 0.1], [0, 0.1]], 18), [s * w * 0.8, y + r * 0.1, z + long * 0.36], [s, 0, 0]));
    ring(k, [s * (w * 0.8 + 0.06), y + r * 0.1, z + long * 0.36], [s, 0, 0], 0.17, 3, 0.022);
  }
  nut(k, [w * 0.5, y - r * 0.85, z + 0.1], [0.6, -0.8, 0], 0.05, KIND.gold);
}

interface Fork {
  axle: readonly [y: number, z: number];
  rake: number;
  long: number;
  /** Half the distance between the legs, and their radius. */
  gap: number;
  r: number;
  tube: Kind;
  disc: number;
  /** Half width of the front tyre. */
  w: number;
  one?: boolean;
  boots?: boolean;
}

/** An upside-down fork: two clamps and the thick tubes turn with the bar, the thin legs slide in them with axle and brakes. */
function forks(top: Kit, low: Kit, f: Fork): { head: P; axis: P; at: (t: number, x: number, off?: number) => P } {
  const [c, s] = [Math.cos(f.rake), Math.sin(f.rake)];
  const [y, z] = f.axle;
  const at = (t: number, x: number, off = 0): P => [x, y + c * t - s * off, z + s * t + c * off];
  const up: P = [0, c, s];
  const tilt = (g: G): G => g.rotateX(f.rake);
  top.part([0, 1.6, -1.2]);
  for (const x of [-f.gap, f.gap]) {
    top.add(f.tube, aim(lathe([[f.r * 0.8, 0], [f.r * 1.02, 0.03], [f.r * 1.02, 0.12], [f.r * 0.94, 0.14], [f.r, f.long * 0.3], [f.r, f.long * 0.62], [0, f.long * 0.62]], fine ? 20 : 10), at(f.long * 0.42, x), up));
    top.add(KIND.black, aim(lathe([[f.r * 0.66, -0.03], [f.r * 0.98, -0.03], [f.r * 0.98, 0], [f.r * 0.8, 0]], 16), at(f.long * 0.42, x), up));
    // Caps with the screw that sets the damping.
    top.add(KIND.gold, aim(lathe([[f.r * 0.92, 0], [f.r * 0.92, 0.05], [f.r * 0.5, 0.07], [f.r * 0.5, 0.1], [0, 0.1]], 6), at(f.long * 1.04, x), up));
  }
  for (const [t, deep] of [[f.long * 0.72, 0.34], [f.long * 0.99, 0.28]] as const) {
    const mid = at(t, 0, 0.12);
    top.add(KIND.alu, tilt(block(f.gap * 2 + f.r * 1.2, 0.11, deep * 0.72, 0.035)).translate(...mid));
    for (const x of [-f.gap, f.gap]) {
      top.add(KIND.alu, aim(lathe([[f.r * 1.0, -0.065], [f.r * 1.42, -0.065], [f.r * 1.42, 0.065], [f.r * 1.0, 0.065]], 18), at(t, x), up));
      for (const h of [-0.03, 0.03]) if (fine) screw(top, [x * 1.02 + Math.sign(x) * f.r * 0.1, ...at(t + h, 0, -f.r * 1.42).slice(1)] as unknown as P, [0, s, -c], 0.02);
    }
  }
  nut(top, at(f.long * 0.99 + 0.05, 0, 0.12), up, 0.1, KIND.chrome);
  low.part([0, -0.6, -1.6]);
  for (const x of [-f.gap, f.gap]) {
    low.add(f.boots ? KIND.black : KIND.chrome, aim(lathe([[0, 0], [f.r * 0.7, 0], [f.r * 0.7, f.long * 0.42], [0, f.long * 0.42]], fine ? 18 : 10), at(0.2, x), up));
    if (f.boots) for (let i = 0; i < 9; i += 1) low.add(KIND.black, aim(lathe([[f.r * 0.8, 0], [f.r * 1.05, 0.03], [f.r * 0.8, 0.06]], 14), at(0.42 + i * 0.062, x), up));
    // The foot that holds the axle.
    low.add(KIND.black, beam(at(-0.14, x, -0.03), at(0.42, x), 0.075, 0.12, 0.085, 0.09));
    nut(low, [x + Math.sign(x) * 0.075, y, z], [Math.sign(x), 0, 0], 0.07);
    for (const t of [-0.08, 0.08]) screw(low, at(t, x, 0.12), [0, -s, c], 0.026);
    if (f.one && x > 0) continue;
    // Brake caliper: two halves, four pistons, two bolts, and its hose.
    const d = Math.sign(x) * f.w * 0.98;
    const mid = at(f.disc * 0.62, d, f.disc * 0.7);
    for (const e of [-1, 1]) low.add(KIND.red, tilt(block(0.085, 0.36, 0.2, 0.035)).translate(mid[0] + e * 0.072, mid[1], mid[2]));
    low.add(KIND.black, tilt(block(0.06, 0.3, 0.12, 0.02)).translate(...mid));
    for (const h of [-0.09, 0.09]) {
      const p = [mid[0] + Math.sign(x) * 0.11, mid[1] + c * h, mid[2] + s * h] as P;
      low.add(KIND.black, aim(lathe([[0.062, 0], [0.062, 0.012], [0.045, 0.02], [0, 0.02]], 14), p, [Math.sign(x), 0, 0]));
      screw(low, [mid[0], mid[1] + c * h * 1.7 - s * 0.1, mid[2] + s * h * 1.7 + c * 0.1], [0, -s, c], 0.026);
    }
    low.add(KIND.black, beam(at(f.disc * 0.55, x, 0.02), at(f.disc * 0.62, x * 0.98, f.disc * 0.5), 0.03, 0.06, 0.03, 0.05));
    low.add(KIND.black, pipe([[mid[0], mid[1] + 0.18, mid[2] + 0.04], at(f.long * 0.42, x * 0.86, 0.22), at(f.long * 0.66, x * 0.5, 0.16)], 0.018, 18, 6));
  }
  low.add(KIND.alu, aim(lathe([[0.05, -f.gap], [0.05, f.gap]], 12), [0, y, z], [1, 0, 0]));
  return { head: at(f.long * 0.99, 0, 0.12), axis: up, at };
}

interface Bars {
  /** Half width, and where the middle and the grips are. */
  w: number;
  y: number;
  z: number;
  /** How far the grips lie behind and above the middle. */
  back: number;
  rise: number;
  /** Two stubs clamped to the fork instead of one bar. */
  clip?: number;
  guards?: boolean;
  mirrors?: readonly [x: number, y: number, z: number] | "ends";
  bar?: Kind;
}

/** Grips, levers, switches, hoses, and the mirrors. Returns where a hand closes. */
function bars(k: Kit, o: Bars, head: P): { hand: P; bar: P; elbow: P } {
  k.part([0, 1.8, 0.4]);
  const [gy, gz] = [o.y + o.rise, o.z + o.back];
  const kind = o.bar ?? KIND.black;
  const way: P = [0.4, -0.05, 0.14];
  const end = (s: number, t: number): P => [s * (o.w - 0.42 + way[0] * t), gy - way[1] * -t, gz + way[2] * t];
  if (o.clip) for (const s of [1, -1]) {
    k.add(KIND.alu, block(0.2, 0.09, 0.24, 0.03).translate(s * o.clip, o.y, o.z));
    k.add(kind, bar([s * o.clip, o.y, o.z], end(s, 0.05), 0.042));
  } else {
    k.add(kind, pipe([end(-1, 0.6), end(-1, 0), [-o.w * 0.3, o.y + o.rise * 0.2, o.z], [o.w * 0.3, o.y + o.rise * 0.2, o.z], end(1, 0), end(1, 0.6)], 0.045, 40, 10));
    for (const x of [-0.13, 0.13]) {
      k.add(KIND.alu, block(0.12, 0.2, 0.16, 0.03).translate(x, o.y + o.rise * 0.1, o.z));
      for (const d of [-0.05, 0.05]) screw(k, [x, o.y + o.rise * 0.1 + 0.1, o.z + d], [0, 1, 0], 0.022);
      k.add(KIND.alu, bar([x, o.y - 0.02, o.z], [x, head[1], head[2]], 0.05));
    }
  }
  for (const s of [1, -1]) {
    const [a, b] = [end(s, 0.12), end(s, 1.05)];
    k.add(KIND.rubber, bar(a, b, 0.062));
    if (fine) for (let i = 1; i < 9; i += 1) k.add(KIND.rubber, aim(lathe([[0.06, -0.008], [0.069, 0], [0.06, 0.008]], 12), [a[0] + ((b[0] - a[0]) * i) / 9, a[1] + ((b[1] - a[1]) * i) / 9, a[2] + ((b[2] - a[2]) * i) / 9], [s * way[0], way[1], way[2]]));
    k.add(KIND.black, aim(lathe([[0.09, 0], [0.09, 0.025], [0.06, 0.03]], 16), a, [s * way[0], way[1], way[2]]));
    k.add(KIND.alu, aim(lathe([[0.05, 0], [0.068, 0.02], [0.068, 0.08], [0.04, 0.1], [0, 0.1]], 14), b, [s * way[0], way[1], way[2]]));
    // Lever with its bent tip.
    const p = end(s, -0.12);
    k.add(KIND.alu, pipe([[p[0], p[1] + 0.02, p[2] - 0.08], [p[0] + s * 0.12, p[1] + 0.01, p[2] - 0.17], end(s, 0.55).map((v, i) => v + [0, 0, -0.19][i]) as unknown as P, end(s, 0.98).map((v, i) => v + [0, -0.01, -0.14][i]) as unknown as P], 0.02, 20, 6));
    k.add(KIND.alu, knob(end(s, 0.98).map((v, i) => v + [0, -0.01, -0.14][i]) as unknown as P, 0.032));
    // Pump and its cup on the right, clutch on the left, and the box with the switches.
    k.add(KIND.black, block(0.16, 0.1, 0.13, 0.025).translate(p[0], p[1] + 0.015, p[2] - 0.05));
    k.add(KIND.black, block(0.12, 0.13, 0.13, 0.035).translate(...end(s, -0.02)));
    k.add(s > 0 ? KIND.red : KIND.alu, knob([end(s, -0.02)[0], end(s, 0)[1] + 0.02, end(s, 0)[2] + 0.07], 0.022));
    k.add(KIND.black, aim(lathe([[0.062, 0], [0.066, 0.13], [0, 0.13]], 16), [p[0] - s * 0.05, p[1] + 0.09, p[2] - 0.12], [0, 1, 0]));
    k.add(KIND.alu, aim(lathe([[0.07, 0], [0.07, 0.025], [0, 0.03]], 16), [p[0] - s * 0.05, p[1] + 0.22, p[2] - 0.12], [0, 1, 0]));
    k.add(KIND.black, pipe([[p[0], p[1], p[2] - 0.08], [p[0] * 0.75, p[1] - 0.06, p[2] - 0.26], [p[0] * 0.3, head[1] - 0.1, head[2] - 0.22], [p[0] * 0.2, head[1] - 0.5, head[2] - 0.1]], 0.02, 22, 6));
    if (o.guards) {
      const g = [end(s, 1.15), end(s, 0.9).map((v, i) => v + [0, 0.02, -0.3][i]), end(s, 0.1).map((v, i) => v + [0, 0.02, -0.34][i]), end(s, -0.35).map((v, i) => v + [0, 0, -0.1][i])] as P[];
      k.add(KIND.alu, pipe(g, 0.024, 22, 6));
      k.paint(knob(end(s, 0.5).map((v, i) => v + [0, 0.03, -0.3][i]) as unknown as P, 0.3, 1.2, 0.62, 0.3));
    }
    if (o.mirrors === "ends") {
      const q: P = [b[0] + s * 0.14, b[1] + 0.2, b[2]];
      k.add(KIND.black, bar(b, q, 0.022));
      k.add(KIND.black, aim(lathe([[0, -0.04], [0.12, -0.03], [0.15, 0.01], [0.14, 0.02]], 20), q, [0, 0.12, 1]));
      k.add(KIND.chrome, aim(new THREE.CircleGeometry(0.135, 20).rotateX(-Math.PI / 2).translate(0, 0.018, 0), q, [0, 0.12, 1]));
    } else if (o.mirrors) {
      const [x, y, z] = o.mirrors;
      k.add(KIND.black, pipe([[p[0], p[1] + 0.05, p[2] - 0.05], [p[0] + s * 0.06, (p[1] + y) / 2 + 0.05, (p[2] + z) / 2 - 0.02], [s * (x - 0.05), y - 0.06, z]], 0.022, 12, 6));
      k.add(KIND.black, knob([s * x, y, z], 0.17, 1.15, 0.7, 0.35));
      k.add(KIND.chrome, new THREE.CircleGeometry(0.15, 20).scale(1.15, 0.7, 1).rotateY(-s * 0.16).translate(s * x, y, z + 0.062));
    }
  }
  const h = end(1, 0.55);
  return { hand: h, bar: way, elbow: [o.w + 0.35, gy - 0.1, gz + 1.05] };
}

/** The screen above the bar: gauges on a tilted plate, screwed on. */
function dash(k: Kit, w: number, at: P, tilt = -0.75): G {
  k.add(KIND.black, block(w * 1.12, w * 0.2, 0.08, 0.03).rotateX(tilt).translate(...at));
  k.add(KIND.black, block(w * 1.16, 0.03, 0.14, 0.01).translate(0, w * 0.1, 0.03).rotateX(tilt).translate(...at));
  return new THREE.PlaneGeometry(w, w * 0.1316).translate(0, 0, 0.045).rotateX(tilt).translate(...at);
}

interface Arm {
  pivot: readonly [y: number, z: number];
  axle: readonly [y: number, z: number, r: number];
  x: number;
  kind: Kind;
  /** One thick arm on the left only. */
  one?: boolean;
  sprocket: number;
  drive: readonly [y: number, z: number, r: number];
  /** Where the chain runs. */
  cx: number;
}

/** Swingarm, chain, adjusters and the rear brake. */
function swingarm(k: Kit, a: Arm): void {
  k.part([0, -0.4, 1.7]);
  const [py, pz] = a.pivot;
  const [y, z] = a.axle;
  k.add(a.kind, aim(lathe([[0, -a.x * 0.96], [0.13, -a.x * 0.96], [0.13, a.x * 0.96], [0, a.x * 0.96]], 18), [0, py, pz], [1, 0, 0]));
  for (const s of a.one ? [-1] : [1, -1]) {
    const x = s * a.x;
    const knee: P = [x, (py + y) / 2 + 0.13, (pz + z) / 2];
    const t = a.one ? 1.5 : 1;
    k.add(a.kind, beam([x * 0.94, py, pz], knee, 0.07 * t, 0.17, 0.065 * t, 0.15), beam(knee, [x, y, z + 0.06], 0.065 * t, 0.15, 0.06 * t, a.one ? 0.2 : 0.11));
    k.add(a.kind, block(0.13 * t, 0.24, 0.34, 0.04).translate(x, y, z));
    k.add(KIND.black, block(0.14 * t, 0.07, 0.24, 0.02).translate(x + s * 0.01, y, z));
    nut(k, [x + s * 0.07 * t, y, z], [s, 0, 0], 0.085, KIND.chrome);
    screw(k, [x, y, z + 0.17], [0, 0, 1], 0.034);
    nut(k, [x * 0.94 + s * 0.06, py, pz], [s, 0, 0], 0.08);
    // Triangle that stiffens the arm.
    if (!a.one) k.add(a.kind, bar([x * 0.96, py + 0.12, pz + 0.12], [x * 0.98, y + 0.44, (pz + z) / 2 + 0.05], 0.035), bar([x * 0.98, y + 0.44, (pz + z) / 2 + 0.05], [x, y + 0.08, z - 0.16], 0.035));
  }
  if (a.one) k.add(a.kind, aim(lathe([[0.12, 0], [0.24, 0.02], [0.24, 0.12], [0.16, 0.16], [0, 0.16]], 24), [-a.x - 0.05, y, z], [-1, 0, 0]));
  // Brake caliper and the plate that holds it.
  const b = a.one ? -a.x * 0.6 : a.x * 0.78;
  k.add(KIND.red, block(0.14, 0.17, 0.26, 0.035).translate(b, y + 0.36, z - 0.14));
  k.add(KIND.black, block(0.05, 0.36, 0.09, 0.015).rotateX(-0.35).translate(b, y + 0.18, z - 0.08));
  chain(k, a.cx, [a.drive[1], a.drive[0], a.drive[2]], [z, y, a.sprocket]);
  // Guard over the chain.
  k.add(KIND.black, beam([a.cx - 0.02, py + a.drive[2] + 0.1, pz + 0.1], [a.cx - 0.02, y + a.sprocket + 0.07, z - 0.12], 0.045, 0.02, 0.045, 0.02));
}

/** Footrest, heel plate and its pedal on both sides. */
function pegs(k: Kit, x: number, y: number, z: number, frame: P): void {
  k.part([0.3, -1, 0.3]);
  for (const s of [1, -1]) {
    k.add(KIND.alu, beam([s * frame[0], frame[1], frame[2]], [s * (x - 0.13), y, z], 0.03, 0.09, 0.03, 0.06), aim(lathe([[0.045, 0], [0.05, 0.03], [0.04, 0.24], [0.052, 0.27], [0, 0.27]], 12), [s * (x - 0.12), y, z], [s, 0.04, 0.1]));
    k.add(KIND.carbon, block(0.025, 0.34, 0.2, 0.01).rotateX(0.25).translate(s * (x - 0.13), y + 0.2, z + 0.13));
    k.add(KIND.alu, pipe([[s * (x - 0.1), y - 0.02, z + 0.02], [s * (x - 0.07), y - 0.02, z - 0.24], [s * (x - 0.02), y + 0.02, z - 0.4], [s * (x + 0.12), y + 0.03, z - 0.42]], 0.024, 14, 6));
    screw(k, [s * frame[0] + s * 0.03, frame[1], frame[2]], [s, 0, 0], 0.036);
    screw(k, [s * (x - 0.1), y + 0.02, z + 0.04], [s, 0, 0], 0.034);
  }
}

/** Radiator with its fan, set in front of the engine. */
function radiator(k: Kit, w: number, h: number, y: number, z: number, tilt = -0.2): void {
  const put = (g: G): G => g.rotateX(tilt).translate(0, y, z);
  k.add(KIND.black, put(block(w, h, 0.1, 0.02)));
  for (const s of [-1, 1]) k.add(KIND.alu, put(block(0.09, h * 1.04, 0.13, 0.03).translate((s * w) / 2, 0, 0)));
  if (fine) for (let i = 0; i < 16; i += 1) k.add(KIND.alu, put(new THREE.BoxGeometry(w * 0.92, 0.008, 0.02).translate(0, (i / 15 - 0.5) * h * 0.92, -0.055)));
}

/** Two short barrels, one on each side of the fork, on a common yoke. */
function twin(gap: number): G {
  const k = new Kit();
  for (const s of [-1, 1]) {
    k.add(KIND.black, aim(lathe([[0, 0], [0.085, 0], [0.085, 0.42], [0.05, 0.46], [0.05, 0.95], [0.066, 0.96], [0.066, 1.12], [0.03, 1.12], [0.03, 1.0], [0, 1.0]], fine ? 16 : 8), [s * gap, 0, 0.34], [0, 0, -1]));
    k.add(KIND.black, block(0.18, 0.2, 0.34, 0.03).translate(s * gap, 0, 0.2));
  }
  k.add(KIND.black, bar([-gap, 0, 0.2], [gap, 0, 0.2], 0.045));
  const { geo } = k.build().metal!;
  geo.deleteAttribute("aFly");
  geo.deleteAttribute("aTag");
  return geo;
}

const slit = (x: number, y: number, z: number, w: number, h: number, turn: number, roll = 0): G => block(w, h, 0.06, 0.015).rotateZ(roll).rotateY(turn).translate(x, y, z);
const both = (f: (s: number) => G): G[] => [1, -1].map(f);
export const merged = (list: G[]): G => {
  const k = new Kit();
  k.add(KIND.black, ...list);
  const { geo } = k.build().metal!;
  geo.deleteAttribute("aFly");
  geo.deleteAttribute("aTag");
  return geo;
};
/** A ring of light on a wheel. */
const hoop = (r: number, x: number): G => new THREE.TorusGeometry(r, 0.014, 6, fine ? 60 : 30).rotateY(Math.PI / 2).translate(x, 0, 0);

const CRATE: Crate = { half: 0.5, deck: 0.3, low: 0, high: 2.6, from: -2.2, step: 0.62 };
const solidsOf = (crew: Body, tank: Solid, tail: Solid): readonly Solid[] => [tank, ...seen(crew, "paint"), tail, [[0, tank[0][1] - 1.15, 0], [0.42, 0.6, 0.8], 0.05], [[0, 2.5, -1.05], [0.8, 0.06, 0.1], 0.04]];

/* ---------------------------------- MB-1 Rosso --------------------------------- */

/** A superbike: everything under one skin, wings at the nose, one arm at the back. */
export function rosso(): Machine {
  const [frame, steer, fork, front, arm, rear] = Array.from({ length: 6 }, () => new Kit());
  const [f, r]: [Tyre, Tyre] = [{ r: 0.86, w: 0.17, wall: 0.2, tread: "road" }, { r: 0.88, w: 0.26, wall: 0.2, tread: "road" }];
  const axles = [[0.86, -1.95, 0.86], [0.88, 1.82, 0.88]] as const;
  const { head, axis, at } = forks(steer, fork, { axle: [0.86, -1.95], rake: 0.41, long: 1.72, gap: 0.29, r: 0.085, tube: KIND.gold, disc: 0.5, w: f.w });
  const grip = bars(steer, { w: 0.86, y: head[1] - 0.02, z: head[2] - 0.06, back: 0.1, rise: 0.02, clip: 0.29 }, head);
  const dials = dash(steer, 0.62, [0, head[1] + 0.2, head[2] - 0.34]);
  fork.part([0, 0.8, -1.4]);
  guard(fork, [0.86, -1.95], 0.92, 0.21, -1.05, 0.5);
  for (const s of [1, -1]) screw(fork, [s * 0.23, ...at(0.86, 0, 0.02).slice(1)] as unknown as P, [s, 0.2, 0], 0.03);

  // Tubes welded into triangles, from the steering head to the pivot of the arm.
  frame.part([0, 1.2, 0]);
  const n: P[] = [[0.16, 2.24, -1.02], [0.2, 1.86, -1.06], [0.34, 2.08, -0.42], [0.36, 1.62, -0.55], [0.38, 1.78, 0.2], [0.36, 1.3, 0.12], [0.34, 1.22, 0.56]];
  for (const s of [1, -1]) {
    for (const [a, b] of [[0, 2], [1, 3], [0, 3], [1, 2], [2, 4], [3, 4], [2, 3], [3, 5], [4, 5], [4, 6]] as const) frame.add(KIND.frame, bar([s * n[a][0], n[a][1], n[a][2]], [s * n[b][0], n[b][1], n[b][2]], 0.045));
    for (const p of n) frame.add(KIND.frame, knob([s * p[0], p[1], p[2]], 0.058));
    frame.add(KIND.black, beam([s * 0.32, 1.78, 0.2], [s * 0.2, 2.24, 1.2], 0.035, 0.06, 0.03, 0.04), beam([s * 0.34, 1.35, 0.5], [s * 0.2, 2.18, 1.1], 0.03, 0.045, 0.03, 0.04));
  }
  frame.add(KIND.alu, aim(lathe([[0.14, -0.3], [0.14, 0.26], [0.1, 0.28]], 18), [head[0], head[1] - 0.28, head[2] + 0.02], axis));

  frame.part([0, -1.6, 0]);
  cases(frame, [0.98, 0.02], 0.42, 0.42, 1.25);
  cylinder(frame, [0, 1.12, -0.42], [0, 0.32, -0.95], 0.56, 0.62, 5, KIND.red);
  cylinder(frame, [0, 1.3, 0.1], [0, 0.98, 0.18], 0.54, 0.6, 5, KIND.red);
  radiator(frame, 0.78, 0.78, 1.52, -1.0, 0.12);
  spring(frame, [0, 1.12, 0.72], [0, 1.9, 0.42], 0.13);
  frame.part([1.8, -0.4, 0.4]);
  frame.add(KIND.titan, pipe([[0.06, 1.16, -0.92], [0.1, 0.82, -1.0], [0.14, 0.52, -0.72], [0.16, 0.46, -0.1], [0.3, 0.52, 0.42]], 0.082), pipe([[0.1, 1.7, 0.42], [0.34, 1.5, 0.52], [0.36, 0.95, 0.5], [0.3, 0.56, 0.44]], 0.082));
  can(frame, [0.3, 0.52, 0.4], [0.46, 0.72, 1.28], 0.12);
  can(frame, [0.3, 0.7, 0.42], [0.46, 0.98, 1.22], 0.12);
  pegs(frame, 0.5, 1.14, 0.98, [0.32, 1.3, 0.62]);

  frame.part([0, 1.9, 0.2]);
  hull(frame, [[-1.02, 2.12, 2.5, 0.16, 0.24, 0.12], [-0.72, 2.0, 2.8, 0.26, 0.42, 0.2], [-0.25, 1.95, 2.92, 0.3, 0.48, 0.26, 0.6], [0.2, 1.95, 2.76, 0.24, 0.36, 0.2, 0.6], [0.5, 1.98, 2.42, 0.18, 0.26, 0.16], [0.66, 2.02, 2.26, 0.14, 0.18, 0.12]]);
  frame.add(KIND.alu, aim(lathe([[0.15, 0], [0.15, 0.02], [0.12, 0.035], [0.05, 0.035], [0.04, 0.06], [0, 0.06]], 24), [0, 2.9, -0.42], [0, 1, -0.12]));
  ring(frame, [0, 2.92, -0.42], [0, 1, -0.12], 0.125, 6, 0.017);
  frame.part([0, 1.6, 1.1]);
  hull(frame, [[0.5, 2.12, 2.26, 0.2, 0.24, 0.14], [0.8, 2.1, 2.3, 0.26, 0.31, 0.22], [1.2, 2.16, 2.36, 0.24, 0.28, 0.2], [1.4, 2.26, 2.44, 0.18, 0.2, 0.16]], KIND.seat);
  frame.part([0, 1.2, 1.7]);
  hull(frame, [[0.72, 2.02, 2.16, 0.24, 0.3, 0.2], [1.2, 2.14, 2.42, 0.2, 0.32, 0.2], [1.55, 2.3, 2.72, 0.16, 0.3, 0.16], [2.05, 2.52, 2.84, 0.1, 0.2, 0.1], [2.42, 2.68, 2.84, 0.05, 0.09, 0.05]]);
  frame.add(KIND.black, beam([0, 2.3, 1.95], [0, 1.66, 2.38], 0.05, 0.03, 0.1, 0.02), block(0.36, 0.24, 0.02, 0.008).rotateX(-0.35).translate(0, 1.62, 2.42));

  // The skin: nose, two panels on each side, belly pan, and four small wings.
  frame.part([0, 0.8, -2]);
  hull(frame, [[-2.42, 2.06, 2.16, 0.05, 0.08, 0.04], [-2.2, 1.94, 2.38, 0.2, 0.32, 0.16], [-1.8, 1.86, 2.62, 0.28, 0.48, 0.28], [-1.42, 1.9, 2.66, 0.3, 0.54, 0.4], [-1.25, 2.0, 2.6, 0.3, 0.52, 0.42]]);
  frame.add(KIND.black, slit(0, 2.02, -2.28, 0.26, 0.1, 0));
  const wide = curve([[-2.2, 0.22], [-1.75, 0.5], [-1.1, 0.62], [-0.3, 0.58], [0.6, 0.36]]);
  const tall = curve([[0.35, 0.5], [0.75, 0.84], [1.25, 1], [1.8, 1], [2.45, 0.86]]);
  const over = (z: number, y: number): number => wide(z) * tall(y);
  frame.part([1.6, 0.4, -0.8]);
  pair(frame, { outline: [[-1.78, 2.34, 0.12], [-1.2, 2.46, 0.1], [-0.42, 2.08, 0.16], [-0.62, 1.72, 0.08], [-1.02, 1.62, 0.06], [-1.34, 1.42, 0.1], [-1.66, 1.92, 0.12]], over, screws: [[-1.3, 2.32], [-0.62, 2.0], [-1.28, 1.62]] });
  frame.part([1.6, -0.6, -0.4]);
  pair(frame, { outline: [[-1.24, 1.4, 0.08], [-0.98, 1.54, 0.05], [-0.56, 1.64, 0.08], [0.02, 1.26, 0.12], [0.5, 0.74, 0.1], [0.62, 0.46, 0.08], [-0.42, 0.38, 0.16], [-0.98, 0.62, 0.14]], over, screws: [[-0.6, 1.52], [0.36, 0.66], [-0.84, 0.74], [-1.08, 1.34]] });
  for (const s of [1, -1]) for (const [y, z, l] of [[1.98, -1.62, 0.44], [1.62, -1.36, 0.36]] as const) {
    frame.add(KIND.carbon, block(l, 0.03, 0.26, 0.012).rotateZ(-s * 0.12).rotateX(0.1).translate(s * (over(z, y) + l * 0.44), y, z));
    frame.add(KIND.carbon, block(0.025, 0.16, 0.28, 0.01).translate(s * (over(z, y) + l * 0.93), y - 0.06, z));
  }
  const pane = screen(0.38, 2.56, 3.02, -1.86, 0.52, 0.5);
  steer.part([0, 1.4, -1]);
  for (const s of [1, -1]) {
    frame.add(KIND.black, bar([s * 0.46, 2.5, -1.6], [s * 0.74, 2.66, -1.52], 0.024));
    frame.add(KIND.black, knob([s * 0.84, 2.68, -1.5], 0.17, 1.15, 0.6, 0.4));
    frame.add(KIND.chrome, new THREE.CircleGeometry(0.15, 20).scale(1.15, 0.6, 1).rotateY(-s * 0.16).translate(s * 0.84, 2.68, -1.427));
  }

  swingarm(arm, { pivot: [1.18, 0.6], axle: axles[1], x: 0.36, kind: KIND.alu, one: true, sprocket: 0.42, drive: [1.08, 0.5, 0.15], cx: -0.29 });
  arm.part([0, 0.9, 1.4]);
  guard(arm, [0.88, 1.82], 0.94, 0.27, 0.35, 1.5, KIND.carbon);
  front.part([0, 0, -2.4]);
  wheel(front, f, "cast", [-1, 1], 0.5, 0, KIND.black);
  rear.part([0, 0, 2.4]);
  wheel(rear, r, "cast", [-1], 0.36, 0.42, KIND.black);
  const crew = body({ size: 2.7, hip: [0, 2.42, 0.86], bend: [0.72, 1.02], ...grip, thick: 0.062, knee: [0.72, 2.2, -0.5], foot: [0.5, 1.3, 0.98], toe: 0.1, sole: -0.35, low: -0.02, high: 0.08, free: 1 });
  return {
    frame: frame.build(), steer: steer.build(), fork: fork.build(), front: front.build(), arm: arm.build(), rear: rear.build(), glass: pane.glass, dials, loose: false,
    lamps: [...both((s) => slit(s * 0.21, 2.2, -2.19, 0.24, 0.05, s * -0.5, s * 0.16)).map((g): Lamp => [g, "#eaf6ff", 9]), ...both((s) => slit(s * 0.3, 2.09, -2.1, 0.03, 0.12, s * -0.7)).map((g): Lamp => [g, "glow", 3])],
    steerLamps: [], rims: [], stop: merged(both((s) => slit(s * 0.075, 2.72, 2.4, 0.13, 0.045, s * 0.4))),
    crew, helm: { at: head, axis, swing: 0.42 }, axles, pivot: [1.18, 0.6], travel: [0.2, 0.2], gunAt: [0, 1.78, -1.72], gun: twin(0.36), beams: [[-0.2, 2.2, -2.3], [0.2, 2.2, -2.3]],
    crate: CRATE, solids: solidsOf(crew, [[0, 2.42, -0.3], [0.42, 0.42, 0.75], "paint"], [[0, 2.5, 1.7], [0.26, 0.2, 0.6], "paint"]),
    pipes: [[0.47, 0.73, 1.33], [0.47, 1.0, 1.28]], pipe: 0.12, tips: [[-0.52, 1.9, 1.5], [0.52, 1.9, 1.5]], eye: [0, 3.34, 0.02],
  };
}

/* ---------------------------------- MB-2 Dune --------------------------------- */

/** A motocross bike: long springs, wire wheels, knobs, and as little of everything else as possible. */
export function dune(): Machine {
  const [frame, steer, fork, front, arm, rear] = Array.from({ length: 6 }, () => new Kit());
  const [f, r]: [Tyre, Tyre] = [{ r: 0.95, w: 0.14, wall: 0.2, tread: "knob" }, { r: 0.9, w: 0.19, wall: 0.26, tread: "knob" }];
  const axles = [[0.95, -2.1, 0.95], [0.9, 1.82, 0.9]] as const;
  const { head, axis, at } = forks(steer, fork, { axle: [0.95, -2.1], rake: 0.46, long: 2.15, gap: 0.29, r: 0.085, tube: KIND.gold, disc: 0.4, w: f.w, one: true });
  const grip = bars(steer, { w: 1.12, y: head[1] + 0.2, z: head[2], back: 0.16, rise: 0.2, guards: true, bar: KIND.gold }, head);
  steer.add(KIND.black, bar([-0.42, head[1] + 0.34, head[2] + 0.02], [0.42, head[1] + 0.34, head[2] + 0.02], 0.09));
  const dials = dash(steer, 0.42, [0, head[1] + 0.12, head[2] - 0.2]);
  // Front plate with the lamp, and the high beak.
  steer.part([0, 0.9, -1.8]);
  hull(steer, [[-1.62, 2.02, 2.36, 0.16, 0.26, 0.2], [-1.56, 1.98, 2.62, 0.2, 0.33, 0.26], [-1.4, 2.0, 2.72, 0.22, 0.34, 0.26], [-1.3, 2.1, 2.6, 0.16, 0.26, 0.2]]);
  steer.part([0, 1.2, -1.6]);
  hull(steer, [[-3.05, 2.2, 2.24, 0.06, 0.1, 0.05], [-2.7, 2.14, 2.22, 0.16, 0.22, 0.12], [-2.1, 2.06, 2.18, 0.2, 0.26, 0.12], [-1.55, 1.94, 2.06, 0.2, 0.25, 0.12], [-1.1, 1.72, 1.82, 0.12, 0.16, 0.08]]);
  for (const s of [1, -1]) {
    fork.part([s * 0.9, 0, -0.9]);
    fork.paint(beam(at(0.1, s * 0.3, -0.13), at(0.86, s * 0.3, -0.12), 0.06, 0.02, 0.09, 0.02));
  }

  // One spine and a double cradle under the engine.
  frame.part([0, 1.2, 0]);
  frame.add(KIND.alu, aim(lathe([[0.13, -0.42], [0.13, 0.1], [0.1, 0.12]], 18), [0, head[1] - 0.2, head[2]], axis));
  for (const s of [1, -1]) {
    frame.add(KIND.alu, beam([s * 0.14, 2.5, -0.98], [s * 0.3, 1.9, 0.3], 0.05, 0.12, 0.045, 0.1), beam([s * 0.3, 1.9, 0.3], [s * 0.32, 1.12, 0.62], 0.05, 0.11, 0.05, 0.13));
    frame.add(KIND.alu, pipe([[s * 0.1, 2.3, -0.95], [s * 0.16, 1.4, -0.82], [s * 0.22, 0.7, -0.5], [s * 0.24, 0.58, 0], [s * 0.28, 0.74, 0.5], [s * 0.3, 1.1, 0.62]], 0.05, 34, 8));
    frame.add(KIND.alu, bar([s * 0.28, 1.95, 0.3], [s * 0.2, 2.56, 1.7], 0.035), bar([s * 0.28, 1.4, 0.62], [s * 0.2, 2.46, 1.35], 0.03));
    screw(frame, [s * 0.36, 1.86, 0.32], [s, 0, 0], 0.04);
  }
  frame.part([0, -1.6, 0]);
  cases(frame, [0.98, 0.0], 0.36, 0.38, 1.1);
  cylinder(frame, [0, 1.24, -0.22], [0, 0.98, -0.12], 0.54, 0.76, 6, KIND.red);
  spring(frame, [0, 1.0, 0.78], [0, 1.98, 0.52], 0.15, 8);
  for (const s of [1, -1]) frame.add(KIND.black, block(0.12, 0.72, 0.4, 0.03).rotateX(-0.25).translate(s * 0.32, 1.92, -0.72));
  frame.add(KIND.black, block(0.5, 0.04, 0.7, 0.02).translate(0, 0.54, -0.1));
  frame.part([1.8, 0.4, 0.4]);
  frame.add(KIND.titan, pipe([[0.04, 1.62, -0.5], [0.16, 1.5, -0.78], [0.38, 1.3, -0.62], [0.42, 1.42, -0.1], [0.4, 1.72, 0.35], [0.36, 1.9, 0.8]], 0.085, 40));
  can(frame, [0.36, 1.9, 0.78], [0.38, 2.32, 1.85], 0.15, KIND.alu, 0.85);
  pegs(frame, 0.52, 1.14, 0.42, [0.3, 1.14, 0.6]);

  // Plastic: shrouds, side plates, tail; a long flat seat over all of it.
  const wide = curve([[-1.3, 0.62], [-0.8, 0.54], [-0.2, 0.36], [0.5, 0.34], [1.6, 0.24]]);
  const over = (z: number, y: number): number => wide(z) * (1 - 0.16 * Math.abs(y - 2.1));
  frame.part([1.5, 0.7, -0.6]);
  pair(frame, { outline: [[-1.32, 2.36, 0.1], [-0.7, 2.68, 0.14], [0.14, 2.44, 0.1], [-0.1, 2.12, 0.1], [-0.62, 1.84, 0.1], [-0.96, 1.5, 0.12], [-1.12, 1.94, 0.14]], over, screws: [[-0.9, 2.38], [-0.24, 2.3], [-0.92, 1.72]] });
  frame.part([1.5, 0.5, 1]);
  pair(frame, { outline: [[0.44, 2.4, 0.08], [1.66, 2.56, 0.1], [1.5, 2.2, 0.12], [0.9, 1.72, 0.12], [0.5, 1.82, 0.1]], over, screws: [[0.62, 2.24], [1.4, 2.4]] });
  frame.part([0, 1.9, 0]);
  hull(frame, [[-0.95, 2.46, 2.64, 0.12, 0.18, 0.1], [-0.6, 2.3, 2.78, 0.2, 0.28, 0.16], [-0.1, 2.3, 2.7, 0.2, 0.26, 0.14], [0.2, 2.35, 2.56, 0.16, 0.2, 0.12]]);
  frame.part([0, 1.8, 0.8]);
  hull(frame, [[-0.5, 2.66, 2.84, 0.13, 0.17, 0.1], [0.1, 2.5, 2.8, 0.17, 0.21, 0.14], [0.9, 2.48, 2.76, 0.2, 0.25, 0.18], [1.6, 2.58, 2.82, 0.18, 0.22, 0.16], [1.8, 2.66, 2.78, 0.12, 0.15, 0.1]], KIND.seat);
  frame.part([0, 1.1, 1.7]);
  hull(frame, [[1.2, 2.44, 2.56, 0.18, 0.24, 0.14], [1.8, 2.6, 2.72, 0.18, 0.24, 0.12], [2.4, 2.8, 2.88, 0.12, 0.17, 0.08], [2.72, 2.9, 2.94, 0.06, 0.1, 0.05]]);

  swingarm(arm, { pivot: [1.14, 0.66], axle: axles[1], x: 0.34, kind: KIND.alu, sprocket: 0.44, drive: [1.04, 0.48, 0.13], cx: -0.24 });
  front.part([0, 0, -2.4]);
  wheel(front, f, "wire", [-1], 0.4);
  rear.part([0, 0, 2.4]);
  wheel(rear, r, "wire", [1], 0.34, 0.44);
  const crew = body({ size: 2.7, hip: [0, 2.94, 0.72], bend: [0.3, 0.62], ...grip, elbow: [1.6, 3.4, 0.25], thick: 0.062, knee: [0.72, 2.3, -0.4], foot: [0.52, 1.3, 0.4], toe: 0.1, sole: -0.05, low: -0.03, high: 0.26, free: 1, peak: true });
  return {
    frame: frame.build(), steer: steer.build(), fork: fork.build(), front: front.build(), arm: arm.build(), rear: rear.build(), glass: null, dials, loose: true,
    lamps: [], steerLamps: [[block(0.3, 0.16, 0.06, 0.03).translate(0, 2.28, -1.62), "#eaf6ff", 8], ...both((s) => slit(s * 0.2, 2.42, -1.59, 0.03, 0.18, 0)).map((g): Lamp => [g, "glow", 3])], rims: [],
    stop: slit(0, 2.78, 2.5, 0.2, 0.05, 0), crew, helm: { at: head, axis, swing: 0.55 }, axles, pivot: [1.14, 0.66], travel: [0.44, 0.44], gunAt: [0, 1.72, -1.5], gun: twin(0.42), beams: [[0, 2.28, -1.75]],
    crate: CRATE, solids: solidsOf(crew, [[0, 2.45, -0.5], [0.4, 0.36, 0.7], "paint"], [[0, 2.6, 1.6], [0.24, 0.14, 0.8], "paint"]),
    pipes: [[0.38, 2.34, 1.9]], pipe: 0.13, tips: [[-0.5, 2.12, 1.55], [0.62, 2.0, 1.55]], eye: [0, 4.08, 0.12],
  };
}

/* ---------------------------------- MB-3 Vipera --------------------------------- */

/** A naked streetfighter: a big engine on show, a short tail and a low, mean face. */
export function vipera(): Machine {
  const [frame, steer, fork, front, arm, rear] = Array.from({ length: 6 }, () => new Kit());
  const [f, r]: [Tyre, Tyre] = [{ r: 0.86, w: 0.17, wall: 0.2, tread: "road" }, { r: 0.88, w: 0.27, wall: 0.2, tread: "road" }];
  const axles = [[0.86, -1.92, 0.86], [0.88, 1.8, 0.88]] as const;
  const { head, axis } = forks(steer, fork, { axle: [0.86, -1.92], rake: 0.42, long: 1.76, gap: 0.3, r: 0.088, tube: KIND.black, disc: 0.52, w: f.w });
  const grip = bars(steer, { w: 1.04, y: head[1] + 0.14, z: head[2] + 0.02, back: 0.12, rise: 0.1, mirrors: "ends" }, head);
  const dials = dash(steer, 0.5, [0, head[1] + 0.3, head[2] - 0.22]);
  steer.part([0, 0.9, -1.8]);
  hull(steer, [[-1.98, 2.0, 2.14, 0.1, 0.17, 0.08], [-1.84, 1.9, 2.36, 0.2, 0.31, 0.16], [-1.58, 1.94, 2.62, 0.2, 0.31, 0.18], [-1.34, 2.1, 2.7, 0.14, 0.24, 0.16]]);
  steer.add(KIND.black, block(0.4, 0.14, 0.12, 0.03).translate(0, 1.96, -1.84));
  fork.part([0, 0.8, -1.4]);
  guard(fork, [0.86, -1.92], 0.92, 0.2, -0.85, 0.42);

  // Two cast beams hold the engine from above.
  frame.part([0, 1.2, 0]);
  frame.add(KIND.alu, aim(lathe([[0.14, -0.34], [0.14, 0.2], [0.1, 0.22]], 18), [0, head[1] - 0.26, head[2] + 0.02], axis));
  for (const s of [1, -1]) {
    frame.add(KIND.frame, beam([s * 0.16, 2.12, -1.02], [s * 0.44, 1.92, -0.3], 0.05, 0.2, 0.055, 0.17), beam([s * 0.44, 1.92, -0.3], [s * 0.42, 1.5, 0.5], 0.055, 0.17, 0.055, 0.2), beam([s * 0.42, 1.5, 0.5], [s * 0.36, 1.05, 0.64], 0.055, 0.2, 0.05, 0.14));
    for (const [y, z] of [[1.94, -0.36], [1.7, 0.14], [1.38, 0.52]] as const) nut(frame, [s * 0.49, y, z], [s, 0, 0], 0.055);
    frame.add(KIND.black, beam([s * 0.36, 1.72, 0.42], [s * 0.2, 2.3, 1.45], 0.035, 0.07, 0.03, 0.04), beam([s * 0.36, 1.4, 0.56], [s * 0.2, 2.2, 1.3], 0.03, 0.045, 0.03, 0.035));
  }
  frame.part([0, -1.6, 0]);
  cases(frame, [0.96, 0.0], 0.44, 0.44, 1.3);
  // Four cylinders in a V: two banks, each two wide.
  for (const s of [1, -1]) {
    cylinder(frame, [s * 0.19, 1.14, -0.4], [0, 0.55, -0.84], 0.38, 0.6, 5, KIND.red);
    cylinder(frame, [s * 0.19, 1.28, 0.06], [0, 0.97, 0.24], 0.38, 0.56, 5, KIND.red);
    frame.add(KIND.titan, pipe([[s * 0.2, 1.26, -0.98], [s * 0.24, 0.9, -1.06], [s * 0.18, 0.55, -0.72], [s * 0.1, 0.44, -0.1], [0.12, 0.48, 0.4]], 0.07));
  }
  radiator(frame, 0.86, 0.62, 1.68, -1.0, 0.1);
  spring(frame, [0.06, 1.1, 0.74], [0.06, 1.9, 0.4], 0.13);
  frame.part([1.8, -0.4, 0.4]);
  frame.add(KIND.titan, pipe([[0.12, 0.48, 0.35], [0.34, 0.56, 0.62], [0.46, 0.76, 0.9]], 0.1));
  can(frame, [0.44, 0.72, 0.82], [0.56, 1.24, 1.62], 0.17, KIND.black, 0.9);
  frame.add(KIND.black, block(0.56, 0.26, 0.9, 0.1).translate(0, 0.5, 0.06));
  pegs(frame, 0.5, 1.14, 0.88, [0.36, 1.26, 0.62]);

  frame.part([0, 1.9, 0.1]);
  hull(frame, [[-1.0, 2.14, 2.5, 0.14, 0.24, 0.12], [-0.7, 2.02, 2.84, 0.28, 0.5, 0.2, 0.55], [-0.25, 1.98, 2.92, 0.3, 0.5, 0.24, 0.55], [0.22, 1.98, 2.7, 0.22, 0.34, 0.18], [0.58, 2.02, 2.36, 0.16, 0.22, 0.12]]);
  frame.add(KIND.alu, aim(lathe([[0.15, 0], [0.15, 0.02], [0.12, 0.035], [0.04, 0.04], [0, 0.06]], 24), [0, 2.91, -0.42], [0, 1, -0.1]));
  const over = (z: number, y: number): number => curve([[-1.4, 0.5], [-1.0, 0.6], [-0.4, 0.55], [0.2, 0.44]])(z) * (1 - 0.1 * Math.abs(y - 1.9));
  frame.part([1.6, 0.5, -0.8]);
  pair(frame, { outline: [[-1.36, 2.02, 0.08], [-0.92, 2.44, 0.1], [-0.36, 2.22, 0.12], [-0.6, 1.92, 0.08], [-0.98, 1.52, 0.1]], over, screws: [[-0.9, 2.2], [-1.0, 1.74]] });
  frame.part([1.4, -0.8, -0.6]);
  pair(frame, { outline: [[-0.86, 0.78, 0.08], [-0.3, 0.72, 0.1], [0.56, 0.62, 0.08], [0.42, 0.4, 0.08], [-0.62, 0.4, 0.12]], over: (_z, y) => 0.38 + (y - 0.4) * 0.2, screws: [[-0.6, 0.62], [0.36, 0.52]] });
  for (const s of [1, -1]) for (const y of [2.12, 1.86]) {
    frame.add(KIND.carbon, block(0.34, 0.028, 0.22, 0.012).rotateZ(-s * 0.14).translate(s * (over(-1.16, y) + 0.15), y, -1.16));
    frame.add(KIND.carbon, block(0.024, 0.13, 0.24, 0.01).translate(s * (over(-1.16, y) + 0.32), y - 0.05, -1.16));
  }
  frame.part([0, 1.6, 1.1]);
  hull(frame, [[0.42, 2.16, 2.32, 0.18, 0.22, 0.12], [0.8, 2.12, 2.36, 0.27, 0.32, 0.22], [1.18, 2.2, 2.44, 0.24, 0.28, 0.2], [1.4, 2.36, 2.6, 0.17, 0.2, 0.15], [1.8, 2.52, 2.7, 0.13, 0.16, 0.1]], KIND.seat);
  frame.part([0, 1.2, 1.6]);
  hull(frame, [[0.7, 2.04, 2.18, 0.22, 0.29, 0.2], [1.25, 2.2, 2.4, 0.18, 0.28, 0.18], [1.75, 2.42, 2.62, 0.12, 0.2, 0.12], [2.12, 2.6, 2.7, 0.06, 0.11, 0.06]]);
  frame.add(KIND.black, beam([0, 1.0, 2.1], [0, 1.22, 2.72], 0.05, 0.03, 0.12, 0.02), block(0.36, 0.24, 0.02, 0.008).rotateX(-0.3).translate(0, 1.32, 2.74));

  swingarm(arm, { pivot: [1.16, 0.62], axle: axles[1], x: 0.37, kind: KIND.alu, one: true, sprocket: 0.42, drive: [1.06, 0.5, 0.15], cx: -0.3 });
  arm.part([0, 0.9, 1.4]);
  guard(arm, [0.88, 1.8], 0.94, 0.28, 0.3, 1.45, KIND.carbon);
  front.part([0, 0, -2.4]);
  wheel(front, f, "cast", [-1, 1], 0.52, 0, KIND.gold);
  rear.part([0, 0, 2.4]);
  wheel(rear, r, "blade", [-1], 0.36, 0.42, KIND.gold);
  const crew = body({ size: 2.7, hip: [0, 2.48, 0.84], bend: [0.44, 0.76], ...grip, elbow: [1.42, 2.8, 0.15], thick: 0.062, knee: [0.74, 2.2, -0.45], foot: [0.5, 1.3, 0.88], toe: 0.1, sole: -0.25, low: -0.02, high: 0.1, free: 1 });
  return {
    frame: frame.build(), steer: steer.build(), fork: fork.build(), front: front.build(), arm: arm.build(), rear: rear.build(), glass: null, dials, loose: true,
    lamps: [], steerLamps: [...both((s) => slit(s * 0.15, 2.14, -1.95, 0.17, 0.045, s * -0.5, s * 0.35)).map((g): Lamp => [g, "#eaf6ff", 9]), [slit(0, 1.97, -1.92, 0.22, 0.05, 0), "#dff0ff", 5]], rims: [],
    stop: merged(both((s) => slit(s * 0.06, 2.64, 2.12, 0.1, 0.04, s * 0.4))), crew, helm: { at: head, axis, swing: 0.48 }, axles, pivot: [1.16, 0.62], travel: [0.22, 0.22], gunAt: [0, 1.7, -1.6], gun: twin(0.42), beams: [[0, 2.1, -2.08]],
    crate: CRATE, solids: solidsOf(crew, [[0, 2.45, -0.3], [0.44, 0.42, 0.7], "paint"], [[0, 2.42, 1.4], [0.24, 0.18, 0.6], "paint"]),
    pipes: [[0.57, 1.28, 1.68]], pipe: 0.16, tips: [[-0.54, 1.84, 1.3], [0.64, 1.84, 1.3]], eye: [0, 3.66, 0.12],
  };
}

/* ---------------------------------- MB-4 Nomad --------------------------------- */

/** A big enduro for the mountains: tall screen, crash bars, metal cases and long springs. */
export function nomad(): Machine {
  const [frame, steer, fork, front, arm, rear] = Array.from({ length: 6 }, () => new Kit());
  const [f, r]: [Tyre, Tyre] = [{ r: 0.94, w: 0.16, wall: 0.2, tread: "trail" }, { r: 0.9, w: 0.23, wall: 0.24, tread: "trail" }];
  const axles = [[0.94, -2.15, 0.94], [0.9, 1.9, 0.9]] as const;
  const { head, axis, at } = forks(steer, fork, { axle: [0.94, -2.15], rake: 0.45, long: 2.0, gap: 0.31, r: 0.09, tube: KIND.black, disc: 0.48, w: f.w });
  const grip = bars(steer, { w: 1.1, y: head[1] + 0.2, z: head[2] + 0.06, back: 0.2, rise: 0.18, guards: true, mirrors: [0.92, head[1] + 0.86, head[2] - 0.06] }, head);
  fork.part([0, 0.8, -1.4]);
  guard(fork, [0.94, -2.15], 1.0, 0.2, -0.95, 0.35, KIND.black);
  for (const s of [1, -1]) fork.add(KIND.black, bar(at(0.7, s * 0.3), [s * 0.17, 1.9, -2.12], 0.03));

  frame.part([0, 1.2, 0]);
  frame.add(KIND.black, aim(lathe([[0.14, -0.4], [0.14, 0.16], [0.1, 0.18]], 18), [0, head[1] - 0.24, head[2] + 0.02], axis));
  const n: P[] = [[0.16, 2.36, -1.12], [0.18, 1.96, -1.18], [0.36, 2.1, -0.4], [0.38, 1.66, -0.5], [0.38, 1.82, 0.3], [0.36, 1.2, 0.62]];
  for (const s of [1, -1]) {
    for (const [a, b] of [[0, 2], [1, 3], [1, 2], [2, 4], [3, 4], [2, 3], [4, 5], [3, 5]] as const) frame.add(KIND.frame, bar([s * n[a][0], n[a][1], n[a][2]], [s * n[b][0], n[b][1], n[b][2]], 0.05));
    frame.add(KIND.black, beam([s * 0.36, 1.82, 0.3], [s * 0.24, 2.32, 1.8], 0.04, 0.06, 0.035, 0.045), beam([s * 0.36, 1.3, 0.6], [s * 0.24, 2.24, 1.5], 0.03, 0.045, 0.03, 0.035));
    // Crash bars round the engine.
    frame.add(KIND.frame, pipe([[s * 0.3, 2.0, -0.7], [s * 0.72, 1.86, -0.86], [s * 0.8, 1.36, -0.72], [s * 0.66, 0.84, -0.42], [s * 0.34, 0.62, 0.1]], 0.045, 34, 8), bar([s * 0.79, 1.4, -0.74], [s * 0.36, 1.5, -0.3], 0.036));
  }
  frame.part([0, -1.6, 0]);
  cases(frame, [1.02, 0.02], 0.44, 0.44, 1.3);
  // Boxer: a cylinder out to each side.
  for (const s of [1, -1]) {
    cylinder(frame, [s * 0.34, 1.16, -0.36], [s, 0.16, 0], 0.5, 0.62, 6, KIND.alu);
    frame.add(KIND.titan, pipe([[s * 0.62, 1.02, -0.56], [s * 0.6, 0.72, -0.66], [s * 0.34, 0.5, -0.3], [s * 0.2, 0.46, 0.3], [0.2, 0.6, 0.6]], 0.07));
  }
  frame.add(KIND.alu, block(0.7, 0.05, 1.0, 0.02).translate(0, 0.42, 0.0), block(0.66, 0.05, 0.5, 0.02).rotateX(0.7).translate(0, 0.58, -0.62));
  spring(frame, [0, 1.12, 0.78], [0, 2.0, 0.46], 0.15, 8);
  frame.part([-1.8, 0.2, 0.6]);
  frame.add(KIND.titan, pipe([[0.2, 0.6, 0.5], [-0.24, 0.86, 0.8], [-0.4, 1.2, 1.0]], 0.09));
  can(frame, [-0.4, 1.16, 0.95], [-0.5, 1.72, 2.2], 0.16, KIND.alu);
  pegs(frame, 0.54, 1.12, 0.52, [0.36, 1.2, 0.64]);

  // Tank with its shoulders, beak, screen.
  frame.part([0, 1.9, 0]);
  hull(frame, [[-1.12, 2.2, 2.62, 0.18, 0.34, 0.16], [-0.82, 2.04, 2.9, 0.34, 0.62, 0.24, 0.55], [-0.3, 2.0, 2.96, 0.34, 0.58, 0.26, 0.55], [0.2, 2.02, 2.72, 0.24, 0.36, 0.18], [0.5, 2.06, 2.44, 0.18, 0.24, 0.14]]);
  frame.add(KIND.alu, aim(lathe([[0.15, 0], [0.15, 0.03], [0.11, 0.05], [0, 0.05]], 24), [0, 2.95, -0.45], [0, 1, -0.06]));
  frame.part([0, 0.9, -1.9]);
  hull(frame, [[-2.95, 2.12, 2.18, 0.05, 0.09, 0.05], [-2.5, 2.04, 2.24, 0.16, 0.24, 0.12], [-1.9, 1.98, 2.4, 0.26, 0.4, 0.2], [-1.45, 2.0, 2.66, 0.28, 0.44, 0.28], [-1.2, 2.1, 2.7, 0.24, 0.38, 0.26]]);
  const over = (z: number, y: number): number => curve([[-1.7, 0.46], [-1.1, 0.7], [-0.5, 0.66], [0.2, 0.42]])(z) * (1 - 0.12 * Math.abs(y - 2.1));
  frame.part([1.6, 0.5, -0.8]);
  pair(frame, { outline: [[-1.66, 2.2, 0.1], [-1.1, 2.58, 0.1], [-0.3, 2.3, 0.14], [-0.46, 1.98, 0.08], [-0.98, 1.66, 0.12], [-1.4, 1.86, 0.1]], over, screws: [[-1.18, 2.4], [-0.6, 2.2], [-1.1, 1.86]] });
  const pane = screen(0.46, 2.66, 3.54, -1.72, 0.42, 0.42);
  for (const s of [1, -1]) frame.add(KIND.black, bar([s * 0.3, 2.5, -1.4], [s * 0.36, 3.16, -1.28], 0.026));
  const dials = dash(frame, 0.72, [0, 2.86, -1.3], -0.55);
  // Fog lamps on the crash bars.
  for (const s of [1, -1]) frame.add(KIND.black, aim(lathe([[0, 0], [0.09, 0.02], [0.13, 0.14], [0.13, 0.18]], 18), [s * 0.8, 1.72, -0.82], [0, 0, -1]));
  frame.part([0, 1.7, 0.9]);
  hull(frame, [[0.1, 2.36, 2.6, 0.18, 0.22, 0.14], [0.6, 2.28, 2.56, 0.3, 0.35, 0.26], [1.05, 2.3, 2.62, 0.3, 0.34, 0.26], [1.3, 2.36, 2.8, 0.28, 0.32, 0.26], [1.85, 2.44, 2.82, 0.24, 0.28, 0.22]], KIND.seat);
  frame.part([0, 1.2, 1.6]);
  hull(frame, [[0.6, 2.06, 2.3, 0.26, 0.36, 0.26], [1.3, 2.18, 2.42, 0.24, 0.34, 0.24], [1.95, 2.34, 2.54, 0.18, 0.26, 0.18], [2.3, 2.44, 2.54, 0.1, 0.16, 0.1]]);
  frame.add(KIND.black, block(0.6, 0.05, 0.62, 0.02).translate(0, 2.62, 2.14), ...[-0.22, 0.22].map((x) => bar([x, 2.4, 2.05], [x, 2.62, 2.1], 0.03)), beam([0, 2.35, 2.1], [0, 1.6, 2.62], 0.05, 0.03, 0.1, 0.02), block(0.36, 0.24, 0.02, 0.008).rotateX(-0.3).translate(0, 1.58, 2.66));
  // Cases of folded sheet: corners, straps, locks and rivets.
  for (const s of [1, -1]) {
    frame.part([s * 1.7, 0.4, 1.4]);
    const [x, y, z] = [s * 0.68, 1.92, 1.66];
    frame.add(KIND.alu, block(0.4, 0.78, 1.0, 0.05).translate(x, y, z));
    frame.add(KIND.alu, block(0.43, 0.12, 1.04, 0.05).translate(x, y + 0.42, z));
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      frame.add(KIND.black, block(0.05, 0.16, 0.16, 0.02).translate(x + s * 0.19, y + a * 0.32, z + b * 0.43));
      screw(frame, [x + s * 0.21, y + a * 0.32, z + b * 0.43], [s, 0, 0], 0.02);
    }
    for (const a of [-0.24, 0.24]) frame.add(KIND.black, block(0.04, 0.2, 0.09, 0.015).translate(x + s * 0.21, y + 0.36, z + a));
    if (fine) for (let i = -3; i <= 3; i += 1) screw(frame, [x + s * 0.2, y - 0.36, z + i * 0.13], [s, 0, 0], 0.013);
    frame.paint(block(0.02, 0.24, 0.5, 0.008).translate(x + s * 0.2, y + 0.04, z));
  }

  swingarm(arm, { pivot: [1.16, 0.66], axle: axles[1], x: 0.38, kind: KIND.black, sprocket: 0.42, drive: [1.06, 0.5, 0.14], cx: -0.28 });
  arm.part([0, 0.9, 1.4]);
  guard(arm, [0.9, 1.9], 0.98, 0.25, 0.2, 1.4, KIND.black);
  front.part([0, 0, -2.4]);
  wheel(front, f, "wire", [-1, 1], 0.48);
  rear.part([0, 0, 2.4]);
  wheel(rear, r, "wire", [1], 0.36, 0.42);
  const crew = body({ size: 2.7, hip: [0, 2.7, 0.74], bend: [0.1, 0.32], ...grip, elbow: [1.5, 2.95, 0.3], thick: 0.062, knee: [0.86, 2.3, -0.5], foot: [0.54, 1.28, 0.5], toe: 0.1, sole: -0.05, low: -0.02, high: 0.22, free: 0.9, peak: true });
  return {
    frame: frame.build(), steer: steer.build(), fork: fork.build(), front: front.build(), arm: arm.build(), rear: rear.build(), glass: pane.glass, dials, loose: false,
    lamps: [...both((s) => slit(s * 0.24, 2.32, -1.94, 0.24, 0.13, s * -0.55, s * 0.2)).map((g): Lamp => [g, "#eaf6ff", 8]), ...both((s) => new THREE.CircleGeometry(0.115, 18).rotateY(Math.PI).translate(s * 0.8, 1.72, -0.99)).map((g): Lamp => [g, "#ffe9b8", 6])], steerLamps: [], rims: [],
    stop: slit(0, 2.5, 2.33, 0.26, 0.07, 0), crew, helm: { at: head, axis, swing: 0.5 }, axles, pivot: [1.16, 0.66], travel: [0.4, 0.4], gunAt: [0, 1.84, -1.74], gun: twin(0.46), beams: [[-0.24, 2.32, -2.05], [0.24, 2.32, -2.05]],
    crate: CRATE, solids: solidsOf(crew, [[0, 2.5, -0.5], [0.54, 0.44, 0.7], "paint"], [[0, 1.92, 1.66], [0.86, 0.42, 0.5], 0.42]),
    pipes: [[-0.51, 1.75, 2.26]], pipe: 0.15, tips: [[-1.02, 1.95, 1.6], [1.02, 1.95, 1.6]], eye: [0, 3.94, 0.36],
  };
}

/* ---------------------------------- MB-5 Baron --------------------------------- */

/** A long, low cruiser: two big cylinders, a teardrop tank, and more chrome than it needs. */
export function baron(): Machine {
  const [frame, steer, fork, front, arm, rear] = Array.from({ length: 6 }, () => new Kit());
  const [f, r]: [Tyre, Tyre] = [{ r: 0.92, w: 0.15, wall: 0.2, tread: "road" }, { r: 0.86, w: 0.34, wall: 0.26, tread: "road" }];
  const axles = [[0.92, -2.75, 0.92], [0.86, 1.75, 0.86]] as const;
  const { head, axis } = forks(steer, fork, { axle: [0.92, -2.75], rake: 0.66, long: 2.05, gap: 0.3, r: 0.085, tube: KIND.chrome, disc: 0.44, w: f.w, one: true });
  const grip = bars(steer, { w: 1.12, y: head[1] + 0.18, z: head[2] + 0.02, back: 0.66, rise: 0.34, mirrors: [1.0, head[1] + 0.86, head[2] + 0.4], bar: KIND.chrome }, head);
  // A round lamp in a chrome shell, and the round clock above it.
  steer.part([0, 0.9, -1.8]);
  steer.add(KIND.chrome, aim(lathe([[0, -0.34], [0.12, -0.32], [0.23, -0.2], [0.27, 0], [0.27, 0.1], [0.24, 0.12]], fine ? 32 : 18), [0, 2.1, -1.9], [0, 0, -1]));
  steer.add(KIND.black, aim(lathe([[0.24, 0.11], [0, 0.02]], 24), [0, 2.1, -1.9], [0, 0, -1]));
  for (const s of [1, -1]) steer.add(KIND.chrome, bar([s * 0.3, 1.98, -1.7], [s * 0.2, 2.1, -1.84], 0.035));
  const dials = dash(steer, 0.44, [0, head[1] + 0.2, head[2] - 0.12], -0.7);
  fork.part([0, 0.8, -1.4]);
  guard(fork, [0.92, -2.75], 0.99, 0.23, -1.35, 0.5, -1, 0.02);

  // One backbone; two down tubes that run on under the engine.
  frame.part([0, 1.2, 0]);
  frame.add(KIND.frame, aim(lathe([[0.13, -0.4], [0.13, 0.1], [0.1, 0.12]], 18), [0, head[1] - 0.2, head[2] + 0.02], axis), pipe([[0, 2.2, -1.2], [0, 2.02, -0.4], [0, 1.72, 0.5], [0, 1.3, 1.0]], 0.075, 30, 10));
  for (const s of [1, -1]) frame.add(KIND.frame, pipe([[s * 0.08, 2.1, -1.28], [s * 0.2, 1.3, -1.12], [s * 0.3, 0.6, -0.86], [s * 0.32, 0.42, -0.4], [s * 0.32, 0.42, 0.5], [s * 0.3, 0.9, 0.86], [s * 0.2, 1.6, 0.82]], 0.055, 44, 8));
  frame.part([0, -1.6, 0]);
  cases(frame, [0.84, 0.06], 0.42, 0.4, 1.4);
  cylinder(frame, [0, 1.06, -0.28], [0, 0.92, -0.4], 0.66, 0.92, 9, KIND.chrome, true);
  cylinder(frame, [0, 1.06, 0.12], [0, 0.92, 0.4], 0.66, 0.92, 9, KIND.chrome, true);
  // Push rods beside the cylinders, and the round air filter between them.
  for (const [z0, z1] of [[-0.24, -0.5], [-0.14, -0.38], [0.06, 0.32], [0.16, 0.44]]) frame.add(KIND.chrome, bar([0.4, 0.96, z0], [0.34, 1.76, z1], 0.028));
  frame.add(KIND.chrome, aim(lathe([[0.3, 0], [0.33, 0.03], [0.33, 0.14], [0.27, 0.18], [0.14, 0.2], [0.13, 0.17], [0, 0.17]], fine ? 32 : 18), [0.38, 1.5, -0.06], [1, 0, 0]));
  ring(frame, [0.57, 1.5, -0.06], [1, 0, 0], 0.2, 3, 0.03);
  frame.add(KIND.black, block(0.36, 0.44, 0.44, 0.05).translate(-0.06, 1.2, 0.82));
  frame.part([1.8, -0.3, 0.6]);
  frame.add(KIND.chrome, pipe([[0.3, 1.5, -0.86], [0.46, 1.1, -0.98], [0.5, 0.66, -0.7], [0.52, 0.5, -0.1], [0.52, 0.5, 0.5]], 0.085), pipe([[0.3, 1.52, 0.62], [0.48, 1.26, 0.72], [0.52, 0.86, 0.6], [0.52, 0.76, 0.8]], 0.085));
  can(frame, [0.52, 0.5, 0.45], [0.54, 0.52, 2.35], 0.12, KIND.chrome);
  can(frame, [0.52, 0.78, 0.7], [0.54, 0.82, 2.1], 0.12, KIND.chrome);
  // Boards for the feet, far in front.
  frame.part([0.3, -1, -0.6]);
  for (const s of [1, -1]) {
    frame.add(KIND.chrome, beam([s * 0.3, 0.6, -0.86], [s * 0.5, 0.72, -1.02], 0.035, 0.06, 0.035, 0.05), aim(lathe([[0.05, 0], [0.055, 0.03], [0.045, 0.28], [0, 0.29]], 12), [s * 0.46, 0.72, -1.02], [s, 0.04, 0.05]));
    frame.add(KIND.chrome, pipe([[s * 0.48, 0.72, -1.02], [s * 0.52, 0.84, -1.3], [s * 0.6, 0.86, -1.36]], 0.026, 10, 6));
  }

  frame.part([0, 1.8, -0.2]);
  hull(frame, [[-1.18, 2.1, 2.32, 0.08, 0.14, 0.08], [-0.9, 1.96, 2.52, 0.24, 0.42, 0.18], [-0.45, 1.88, 2.56, 0.3, 0.5, 0.2], [0.05, 1.82, 2.36, 0.2, 0.32, 0.12], [0.42, 1.78, 2.04, 0.08, 0.14, 0.06], [0.58, 1.78, 1.9, 0.04, 0.06, 0.03]]);
  frame.add(KIND.chrome, aim(lathe([[0.13, 0], [0.14, 0.02], [0.14, 0.05], [0.08, 0.08], [0, 0.08]], 24), [0.14, 2.52, -0.62], [0.12, 1, 0]), aim(lathe([[0.13, 0], [0.14, 0.02], [0.14, 0.05], [0.08, 0.08], [0, 0.08]], 24), [-0.14, 2.52, -0.62], [-0.12, 1, 0]));
  frame.part([0, 1.6, 0.8]);
  hull(frame, [[0.3, 1.74, 1.92, 0.14, 0.18, 0.1], [0.7, 1.62, 1.84, 0.3, 0.36, 0.26], [1.1, 1.62, 1.9, 0.34, 0.4, 0.28], [1.36, 1.72, 2.12, 0.28, 0.32, 0.22], [1.48, 1.86, 2.1, 0.2, 0.24, 0.16]], KIND.seat);
  for (const s of [1, -1]) for (const z of [0.55, 0.85, 1.15]) screw(frame, [s * 0.36, 1.72, z], [s, 0.1, 0], 0.02);

  swingarm(arm, { pivot: [0.92, 0.84], axle: axles[1], x: 0.44, kind: KIND.black, sprocket: 0.4, drive: [0.84, 0.62, 0.15], cx: -0.36 });
  arm.part([0, 1.2, 1.4]);
  guard(arm, [0.86, 1.75], 0.94, 0.4, -1.75, 0.95, -1, 0.02);
  for (const s of [1, -1]) {
    arm.add(KIND.chrome, pipe([[s * 0.43, 0.9, 1.8], [s * 0.44, 1.6, 1.7], [s * 0.4, 1.86, 1.9]], 0.035, 14, 8));
    spring(arm, [s * 0.46, 0.98, 1.5], [s * 0.44, 1.6, 1.16], 0.09, 8, 0.025);
  }
  front.part([0, 0, -2.4]);
  wheel(front, f, "wire", [-1], 0.44);
  rear.part([0, 0, 2.4]);
  wheel(rear, r, "blade", [1], 0.36, 0.4);
  const crew = body({ size: 2.7, hip: [0, 2.0, 0.98], bend: [-0.1, 0.1], ...grip, elbow: [1.42, 2.3, 0.8], thick: 0.062, knee: [0.86, 2.2, -0.4], foot: [0.58, 0.98, -0.92], toe: 0.14, sole: 0.5, low: -0.02, high: 0.07, free: 0.45 });
  return {
    frame: frame.build(), steer: steer.build(), fork: fork.build(), front: front.build(), arm: arm.build(), rear: rear.build(), glass: null, dials, loose: true,
    lamps: [], steerLamps: [[new THREE.SphereGeometry(0.235, 22, 10, 0, Math.PI * 2, 0, 1.1).scale(1, 0.4, 1).rotateX(-Math.PI / 2).translate(0, 2.1, -1.93), "#fff1d6", 5]], rims: [],
    stop: knob([0, 1.62, 2.42], 0.09, 1.3, 1, 0.5), crew, helm: { at: head, axis, swing: 0.42 }, axles, pivot: [0.92, 0.84], travel: [0.2, 0.16], gunAt: [0, 1.62, -1.95], gun: twin(0.44), beams: [[0, 2.1, -2.1]],
    crate: CRATE, solids: solidsOf(crew, [[0, 2.2, -0.45], [0.42, 0.34, 0.75], "paint"], [[0, 1.76, 1.7], [0.36, 0.12, 0.7], "paint"]),
    pipes: [[0.54, 0.52, 2.42], [0.54, 0.82, 2.16]], pipe: 0.12, tips: [[-0.66, 1.5, 1.5], [0.72, 1.5, 1.5]], eye: [0, 3.42, 0.86],
  };
}

/* ---------------------------------- MB-6 Volt --------------------------------- */

/** An electric bike: one battery, two closed wheels, and lines of light where the engine would be. */
export function volt(): Machine {
  const [frame, steer, fork, front, arm, rear] = Array.from({ length: 6 }, () => new Kit());
  const [f, r]: [Tyre, Tyre] = [{ r: 0.9, w: 0.2, wall: 0.17, tread: "road" }, { r: 0.92, w: 0.3, wall: 0.17, tread: "road" }];
  const axles = [[0.9, -2.05, 0.9], [0.92, 1.9, 0.92]] as const;
  const { head, axis } = forks(steer, fork, { axle: [0.9, -2.05], rake: 0.44, long: 1.74, gap: 0.33, r: 0.09, tube: KIND.black, disc: 0.5, w: f.w });
  const grip = bars(steer, { w: 0.92, y: head[1] + 0.02, z: head[2] - 0.02, back: 0.1, rise: 0.04, clip: 0.33, mirrors: "ends" }, head);
  const dials = dash(steer, 0.66, [0, head[1] + 0.2, head[2] - 0.28], -0.7);
  fork.part([0, 0.8, -1.4]);
  guard(fork, [0.9, -2.05], 0.96, 0.25, -0.9, 0.75);

  // The battery is the frame: finned blocks between two plates.
  frame.part([0, -1.7, 0]);
  frame.add(KIND.dull, block(0.62, 0.98, 1.36, 0.08).translate(0, 1.02, -0.22));
  for (let i = 0; i < 9; i += 1) frame.add(KIND.black, block(0.72, 0.045, 1.26, 0.018).translate(0, 0.62 + i * 0.1, -0.22));
  frame.add(KIND.alu, aim(lathe([[0, -0.42], [0.34, -0.42], [0.36, -0.36], [0.36, 0.36], [0.34, 0.42], [0, 0.42]], fine ? 30 : 16), [0, 1.02, 0.66], [1, 0, 0]));
  for (const s of [1, -1]) ring(frame, [s * 0.42, 1.02, 0.66], [s, 0, 0], 0.28, 8, 0.03);
  for (const s of [1, -1]) frame.add(KIND.gold, pipe([[s * 0.2, 1.5, 0.5], [s * 0.36, 1.42, 0.66], [s * 0.3, 1.24, 0.82]], 0.045, 14, 8));
  frame.part([0, 1.2, 0]);
  frame.add(KIND.alu, aim(lathe([[0.15, -0.34], [0.15, 0.2], [0.1, 0.22]], 18), [0, head[1] - 0.26, head[2] + 0.02], axis));
  for (const s of [1, -1]) {
    frame.add(KIND.frame, beam([s * 0.18, 2.1, -1.1], [s * 0.4, 1.74, -0.5], 0.05, 0.16, 0.05, 0.13), beam([s * 0.4, 1.74, -0.5], [s * 0.42, 1.2, 0.6], 0.05, 0.13, 0.05, 0.16));
    frame.add(KIND.black, beam([s * 0.34, 1.7, 0.2], [s * 0.18, 2.24, 1.4], 0.035, 0.08, 0.03, 0.045));
    nut(frame, [s * 0.47, 1.22, 0.58], [s, 0, 0], 0.07);
  }
  spring(frame, [0, 1.3, 0.92], [0, 1.96, 0.48], 0.12);
  pegs(frame, 0.5, 1.12, 0.96, [0.38, 1.26, 0.62]);

  frame.part([0, 1.9, 0]);
  hull(frame, [[-1.12, 2.08, 2.52, 0.16, 0.3, 0.14], [-0.75, 1.92, 2.78, 0.3, 0.48, 0.22], [-0.2, 1.88, 2.8, 0.32, 0.48, 0.22], [0.3, 1.9, 2.58, 0.24, 0.34, 0.18], [0.7, 1.98, 2.28, 0.16, 0.22, 0.12]]);
  frame.part([0, 0.8, -2]);
  hull(frame, [[-2.3, 2.0, 2.1, 0.14, 0.2, 0.1], [-2.08, 1.84, 2.34, 0.28, 0.42, 0.2], [-1.66, 1.8, 2.6, 0.32, 0.5, 0.26], [-1.3, 1.9, 2.62, 0.3, 0.48, 0.3]]);
  const over = (z: number, y: number): number => curve([[-1.6, 0.5], [-0.9, 0.62], [0, 0.58], [0.9, 0.44]])(z) * (1 - 0.2 * Math.max(0, 0.9 - y));
  frame.part([1.7, 0, -0.4]);
  pair(frame, { outline: [[-1.5, 2.14, 0.12], [-1.1, 2.36, 0.12], [-0.3, 2.14, 0.1], [0.5, 1.94, 0.16], [0.16, 1.66, 0.08], [-0.62, 1.7, 0.1], [-1.04, 1.2, 0.16], [-1.3, 1.66, 0.14]], over, screws: [[-1.16, 2.18], [0.18, 1.88], [-1.06, 1.5]] });
  frame.part([1.7, -0.7, 0]);
  pair(frame, { outline: [[-0.9, 0.94, 0.12], [-0.2, 0.78, 0.08], [0.5, 0.78, 0.12], [0.36, 0.42, 0.14], [-0.66, 0.4, 0.18]], over, screws: [[-0.7, 0.72], [0.36, 0.64]] });
  const pane = screen(0.36, 2.54, 2.86, -1.72, 0.5, 0.46);
  frame.part([0, 1.6, 1.1]);
  hull(frame, [[0.56, 2.08, 2.2, 0.2, 0.24, 0.14], [0.86, 2.08, 2.26, 0.27, 0.32, 0.22], [1.25, 2.16, 2.34, 0.23, 0.27, 0.19], [1.45, 2.3, 2.42, 0.16, 0.18, 0.13]], KIND.seat);
  frame.part([0, 1.2, 1.7]);
  hull(frame, [[0.66, 1.96, 2.14, 0.24, 0.32, 0.22], [1.3, 2.12, 2.36, 0.22, 0.32, 0.2], [1.9, 2.36, 2.6, 0.18, 0.28, 0.16], [2.36, 2.54, 2.66, 0.14, 0.22, 0.12]]);

  swingarm(arm, { pivot: [1.1, 0.72], axle: axles[1], x: 0.4, kind: KIND.black, one: true, sprocket: 0.4, drive: [1.02, 0.66, 0.16], cx: -0.33 });
  front.part([0, 0, -2.4]);
  wheel(front, f, "solid", [-1, 1], 0.5);
  rear.part([0, 0, 2.4]);
  wheel(rear, r, "solid", [], 0, 0.4);
  const crew = body({ size: 2.7, hip: [0, 2.38, 0.92], bend: [0.6, 0.94], ...grip, thick: 0.062, knee: [0.74, 2.16, -0.4], foot: [0.5, 1.28, 0.96], toe: 0.1, sole: -0.3, low: -0.02, high: 0.08, free: 1 });
  const line = both((s) => pipe([[-1.4, 1.98], [-0.9, 1.66], [-0.4, 1.5], [0.2, 1.52], [0.6, 1.66]].map(([z, y]): P => [s * (over(z, y) + 0.01), y, z]), 0.018, 30, 6));
  return {
    frame: frame.build(), steer: steer.build(), fork: fork.build(), front: front.build(), arm: arm.build(), rear: rear.build(), glass: pane.glass, dials, loose: false,
    lamps: [[slit(0, 2.12, -2.27, 0.66, 0.04, 0), "#eaf6ff", 10], ...both((s) => slit(s * 0.37, 2.16, -2.1, 0.04, 0.16, s * -0.7)).map((g): Lamp => [g, "#eaf6ff", 6]), [merged(line), "glow", 3.2], [merged(both((s) => slit(s * 0.325, 1.02, -0.22, 0.02, 0.6, 0))), "glow", 3]], steerLamps: [],
    rims: [merged([hoop(0.66, 0.155), hoop(0.66, -0.155)]), merged([hoop(0.68, 0.23), hoop(0.68, -0.23)])],
    stop: slit(0, 2.6, 2.38, 0.4, 0.035, 0), crew, helm: { at: head, axis, swing: 0.42 }, axles, pivot: [1.1, 0.72], travel: [0.22, 0.22], gunAt: [0, 1.7, -1.78], gun: twin(0.42), beams: [[-0.22, 2.12, -2.4], [0.22, 2.12, -2.4]],
    crate: CRATE, solids: solidsOf(crew, [[0, 2.35, -0.4], [0.44, 0.42, 0.8], "paint"], [[0, 2.36, 1.75], [0.28, 0.16, 0.65], "paint"]),
    pipes: [[-0.14, 2.46, 2.36], [0.14, 2.46, 2.36]], pipe: 0.1, tips: [[-0.54, 1.86, 1.5], [0.54, 1.86, 1.5]], eye: [0, 3.44, 0.1],
  };
}
