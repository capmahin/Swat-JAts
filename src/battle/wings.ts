/** How jets fly in Team Battle when no person is flying them by hand: bots, and everybody who circles in a ring. The same numbers as in the 3D engine. */
import { bend, type Mark } from "./shots";
import type { Land } from "./place";
import type { Point } from "./rules";

export const CRUISE = 150;
const TOP = 1250;
const NITRO = { burn: 4.5, fill: 6 };
/** The slow circle inside a ring. */
const CIRCLE = { wide: 75, speed: 82, turn: 1.9 };

export interface Wing extends Mark {
  /** Where the nose points. In a ring that is where the pilot looks, and `way` is where the jet flies. */
  yaw: number;
  pitch: number;
  roll: number;
  stickX: number;
  stickY: number;
  nitro: number;
  burning: boolean;
  /** Circles in a ring: which way round, or 0. */
  circling: number;
}

export const newWing = (id: number, side: number): Wing => ({
  id, side, alive: true, at: { x: 0, y: 300, z: 0 }, way: { x: 0, y: 0, z: -1 }, speed: CRUISE, turn: 0, yaw: 0, pitch: 0, roll: 0, stickX: 0, stickY: 0, nitro: 1, burning: false, circling: 0,
});

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

export function nose(w: Wing, out: Point): Point {
  const c = Math.cos(w.pitch);
  out.x = -Math.sin(w.yaw) * c;
  out.y = Math.sin(w.pitch);
  out.z = -Math.cos(w.yaw) * c;
  return out;
}

/** One step of free flight. `x` and `y` are the stick, `gas` is 1 for boost and -1 for the brake, `hot` lights the nitro. */
export function glide(w: Wing, x: number, y: number, gas: number, hot: boolean, dt: number, land: Land): void {
  const ease = Math.min(1, dt * 5.5);
  w.stickX += (clamp(x, -1, 1) - w.stickX) * ease;
  w.stickY += (clamp(y, -1, 1) - w.stickY) * ease;
  w.burning = gas > 0 && (w.burning ? w.nitro > 0 : hot && w.nitro > 0.3);
  w.nitro = clamp(w.nitro + (w.burning ? -dt / NITRO.burn : dt / NITRO.fill), 0, 1);
  const want = CRUISE * (w.burning ? 2.8 : gas > 0 ? 1.85 : gas < 0 ? 0.55 : 1);
  w.speed += (want - w.speed) * Math.min(1, dt * (w.burning ? 3 : 1.7));
  const agile = clamp(1.3 - w.speed / 700, 0.85, 1.25);
  w.yaw -= w.stickX * 1.12 * agile * dt;
  w.pitch = clamp(w.pitch + w.stickY * 0.95 * agile * dt, -1.05, 1.05);
  if (w.at.y > TOP - 120 && w.pitch > 0) w.pitch *= 1 - Math.min(1, dt * 2.5 * ((w.at.y - TOP + 120) / 120));
  w.roll += (-w.stickX * 1.15 - w.roll) * Math.min(1, dt * 4.5);
  nose(w, w.way);
  w.at.x += w.way.x * w.speed * dt;
  w.at.y = Math.min(TOP + 20, w.at.y + w.way.y * w.speed * dt);
  w.at.z += w.way.z * w.speed * dt;
  const floor = Math.max(10, land.at(w.at.x, w.at.z) + 9);
  if (w.at.y < floor) {
    w.at.y = floor;
    w.pitch = Math.max(w.pitch, 0.35);
  }
  w.circling = w.turn = 0;
}

/** One step of the slow circle round the middle of a ring. The nose stays free to look and shoot. */
export function circle(w: Wing, ring: Point, dt: number): void {
  const [x, z] = [w.at.x - ring.x, w.at.z - ring.z];
  const far = Math.hypot(x, z) || 1;
  // Round the way it already flies.
  if (!w.circling) w.circling = x * w.way.z - z * w.way.x > 0 ? 1 : -1;
  const pull = clamp((far - CIRCLE.wide) / 45, -1.5, 1.5);
  const want = { x: (-z / far) * w.circling - (x / far) * pull, y: clamp((ring.y - w.at.y) / 70, -0.6, 0.6), z: (x / far) * w.circling - (z / far) * pull };
  const l = Math.hypot(want.x, want.y, want.z) || 1;
  bend(w.way, { x: want.x / l, y: want.y / l, z: want.z / l }, CIRCLE.turn * dt);
  w.speed += (CIRCLE.speed - w.speed) * Math.min(1, dt * 3.6);
  w.turn = far < CIRCLE.wide * 1.3 ? (w.circling * w.speed) / CIRCLE.wide : 0;
  w.at.x += w.way.x * w.speed * dt;
  w.at.y += w.way.y * w.speed * dt;
  w.at.z += w.way.z * w.speed * dt;
  w.roll += (-0.85 * w.circling - w.roll) * Math.min(1, dt * 3);
  w.burning = false;
  w.nitro = Math.min(1, w.nitro + dt / NITRO.fill);
}
