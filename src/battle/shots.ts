/** Everything that flies and hurts in Team Battle: bullets, missiles, flares. Plain numbers, no pictures. */
import type { MissileId } from "../game/rack";
import type { Land } from "./place";
import { HURT, type Point, type Weapon } from "./rules";

/** A jet as its enemies' weapons see it. */
export interface Mark {
  id: number;
  side: number;
  alive: boolean;
  at: Point;
  /** The way it flies, one metre long. */
  way: Point;
  speed: number;
  /** How fast it turns in a ring, radians a second, or 0. */
  turn: number;
}
export interface Bullet {
  p: Point;
  v: Point;
  life: number;
  by: number;
  side: number;
  strong: boolean;
}
export interface Rocket {
  p: Point;
  v: Point;
  life: number;
  by: number;
  side: number;
  kind: MissileId | "power";
  /** The jet it follows, or -1. */
  after: number;
  /** A flare it has fallen for. */
  lured: Point | null;
  age: number;
  /** Counts up with every missile of a match, so that a server and a player can talk about the same one. */
  id: number;
  /** Only a picture of a missile that flies on the server: it hurts nobody, and waits at its end until the server says what happened. */
  ghost: boolean;
  /** A ghost at its end: the jet it has reached, or -1, and how long it still waits. */
  held: number;
  wait: number;
}
interface Spark {
  at: Point;
  t: number;
  by: number;
  side: number;
}

/** How each missile flies: top speed, how fast it can turn (radians a second), seconds in the air, how close is a hit, and how far its blast reaches. */
export const FLIGHT: Record<MissileId | "power", { top: number; turn: number; life: number; fuse: number; reach: number }> = {
  hunter: { top: 820, turn: 2, life: 4.5, fuse: 16, reach: 0 },
  swarm: { top: 560, turn: 2.5, life: 4.2, fuse: 13, reach: 0 },
  cluster: { top: 660, turn: 1.9, life: 4.6, fuse: 30, reach: 0 },
  shock: { top: 680, turn: 1.9, life: 4.6, fuse: 30, reach: 420 },
  inferno: { top: 560, turn: 1.6, life: 5.5, fuse: 45, reach: 230 },
  power: { top: 680, turn: 1.7, life: 4, fuse: 16, reach: 0 },
};
/** Bullets fly this much faster than the jet, and hit within this distance of its middle. */
export const MUZZLE = 950;
export const GIRTH = 12;
export const GUN_LIFE = 1.15;
/** Lock, and with it missiles, reach this far. */
export const LOCK = 1300;

export interface Ears {
  hit(who: number, by: number, weapon: Weapon, amount: number, at: Point): void;
  /** A missile goes off. `cause` is the jet it hit, or -1. */
  blast(r: Rocket, cause: number): void;
  /** One of the many blasts of a cluster missile. */
  pop(at: Point): void;
  /** Lightning from a shock missile. */
  arc(from: Point, to: Point): void;
  /** A bullet ends in the sea or in a mountain. */
  dust(at: Point, wet: boolean): void;
}

const dist = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** Where something of speed `s` leaving `from` now meets a jet that keeps its course, or its circle. */
export function meet(from: Point, m: Mark, s: number, out: Point): Point {
  const [x, y, z] = [m.at.x - from.x, m.at.y - from.y, m.at.z - from.z];
  const dot = (x * m.way.x + y * m.way.y + z * m.way.z) * m.speed;
  const k = s * s - m.speed * m.speed;
  const t = k > 1 ? Math.min(3, (dot + Math.sqrt(dot * dot + k * (x * x + y * y + z * z))) / k) : 0;
  const on = m.turn ? (Math.sin(m.turn * t) / m.turn) * m.speed : m.speed * t;
  const side = m.turn ? ((1 - Math.cos(m.turn * t)) / m.turn) * m.speed : 0;
  out.x = m.at.x + m.way.x * on - m.way.z * side;
  out.y = m.at.y + m.way.y * m.speed * t;
  out.z = m.at.z + m.way.z * on + m.way.x * side;
  return out;
}

/** Turns direction `d` towards `want` by at most `most` radians. Both are one metre long. */
export function bend(d: Point, want: Point, most: number): void {
  const cos = Math.max(-1, Math.min(1, d.x * want.x + d.y * want.y + d.z * want.z));
  const angle = Math.acos(cos);
  if (angle < 1e-4) return;
  // Straight behind there is no nearest way round: any will do.
  if (angle > 3.1) want = { x: want.x + 0.12, y: want.y + 0.05, z: want.z - 0.1 };
  const k = Math.min(1, most / angle);
  // Along the arc, not the chord, or wide turns would start too slowly.
  const [a, b] = angle > 3.1 ? [1 - k, k] : [Math.sin((1 - k) * angle) / Math.sin(angle), Math.sin(k * angle) / Math.sin(angle)];
  d.x = d.x * a + want.x * b;
  d.y = d.y * a + want.y * b;
  d.z = d.z * a + want.z * b;
  const l = Math.hypot(d.x, d.y, d.z) || 1;
  d.x /= l;
  d.y /= l;
  d.z /= l;
}

export class Shots {
  public bullets: Bullet[] = [];
  public rockets: Rocket[] = [];
  private sparks: Spark[] = [];
  private readonly aim: Point = { x: 0, y: 0, z: 0 };
  private turn = 0;
  private count = 0;

  constructor(private readonly land: Land, private readonly ears: Ears, private readonly random: () => number = Math.random) {}

  public clear(): void {
    this.bullets = [];
    this.rockets = [];
    this.sparks = [];
  }

  public gun(by: Mark, from: Point, dir: Point, strong: boolean): void {
    const s = MUZZLE + by.speed;
    this.bullets.push({ p: { ...from }, v: { x: dir.x * s, y: dir.y * s, z: dir.z * s }, life: GUN_LIFE, by: by.id, side: by.side, strong });
  }

  /** Starts one missile, or eight for a swarm. `after` is the locked jet or -1, `ghost` the number a server gave it. Returns the first one. */
  public launch(by: Mark, kind: MissileId | "power", dir: Point, after: number, marks: readonly Mark[], ghost = -1): Rocket {
    const n = kind === "swarm" ? 8 : 1;
    // A swarm spreads over everybody in front.
    const near = n > 1 && after >= 0
      ? marks.filter((m) => m.alive && m.side !== by.side && m.id !== after && dist(m.at, marks[after].at) < 380 && this.land.clear(by.at, m.at)).map((m) => m.id)
      : [];
    const first = this.rockets.length;
    for (let i = 0; i < n; i += 1) {
      const s = by.speed + (n > 1 ? 70 : 160);
      const v = { x: dir.x * s, y: dir.y * s, z: dir.z * s };
      if (n > 1) {
        const w = (i / n) * Math.PI * 2;
        const flat = Math.hypot(dir.x, dir.z) || 1;
        v.x += (-dir.z / flat) * Math.cos(w) * 60;
        v.z += (dir.x / flat) * Math.cos(w) * 60;
        v.y += Math.sin(w) * 45;
      }
      // Half of a swarm keeps to the locked jet.
      const to = near.length > 0 && i % 2 === 1 ? near[((i - 1) / 2) % near.length] : after;
      this.rockets.push({ p: { x: by.at.x + dir.x * 8, y: by.at.y + dir.y * 8 - 2, z: by.at.z + dir.z * 8 }, v, life: FLIGHT[kind].life, by: by.id, side: by.side, kind, after: to, lured: null, age: 0, id: ghost < 0 ? (this.count += 1) : ghost + i, ghost: ghost >= 0, held: -1, wait: 0 });
    }
    return this.rockets[first];
  }

  /** The server says that this missile has gone off. Returns it, or null when it is not known here. */
  public end(id: number): Rocket | null {
    const i = this.rockets.findIndex((r) => r.ghost && r.id === id);
    return i < 0 ? null : this.rockets.splice(i, 1)[0];
  }

  /** Every missile after this jet loses it and flies to the flares. Returns how many did. */
  public flares(by: Mark): number {
    let n = 0;
    for (const r of this.rockets) {
      if (r.after !== by.id) continue;
      r.after = -1;
      r.lured = { x: by.at.x - by.way.x * 60, y: by.at.y - 50, z: by.at.z - by.way.z * 60 };
      n += 1;
    }
    return n;
  }

  /** The nearest missile that follows this jet, in metres, or Infinity. */
  public danger(id: number, at: Point): number {
    let best = Infinity;
    for (const r of this.rockets) if (r.after === id) best = Math.min(best, dist(r.p, at));
    return best;
  }

  public tick(dt: number, marks: readonly Mark[]): void {
    this.turn += 1;
    for (let i = this.bullets.length - 1; i >= 0; i -= 1) if (!this.fly(this.bullets[i], dt, marks, i)) this.bullets.splice(i, 1);
    for (let i = this.rockets.length - 1; i >= 0; i -= 1) if (!this.chase(this.rockets[i], dt, marks)) this.rockets.splice(i, 1);
    for (let i = this.sparks.length - 1; i >= 0; i -= 1) {
      const s = this.sparks[i];
      if ((s.t -= dt) > 0) continue;
      this.sparks.splice(i, 1);
      this.ears.pop(s.at);
      for (const m of marks) if (m.alive && m.side !== s.side && dist(m.at, s.at) < 62) this.ears.hit(m.id, s.by, "cluster", 9, s.at);
    }
  }

  /** One step of a bullet. False when it has hit something or is spent. */
  private fly(b: Bullet, dt: number, marks: readonly Mark[], i: number): boolean {
    if ((b.life -= dt) <= 0) return false;
    const [sx, sy, sz] = [b.v.x * dt, b.v.y * dt, b.v.z * dt];
    const long = sx * sx + sy * sy + sz * sz;
    for (const m of marks) {
      if (!m.alive || m.side === b.side) continue;
      const [x, y, z] = [m.at.x - b.p.x, m.at.y - b.p.y, m.at.z - b.p.z];
      const k = Math.max(0, Math.min(1, (x * sx + y * sy + z * sz) / long));
      const [dx, dy, dz] = [x - sx * k, y - sy * k, z - sz * k];
      if (dx * dx + dy * dy + dz * dz > GIRTH * GIRTH) continue;
      this.ears.hit(m.id, b.by, "gun", b.strong ? HURT.strongGun : HURT.gun, m.at);
      return false;
    }
    b.p.x += sx;
    b.p.y += sy;
    b.p.z += sz;
    if (b.p.y < 1 || (b.p.y < 720 && (i + this.turn) % 3 === 0)) {
      const floor = this.land.at(b.p.x, b.p.z);
      if (b.p.y < Math.max(1, floor)) {
        this.ears.dust(b.p, floor <= 0);
        return false;
      }
    }
    return true;
  }

  private chase(r: Rocket, dt: number, marks: readonly Mark[]): boolean {
    const f = FLIGHT[r.kind];
    if (r.wait > 0) {
      if (r.held >= 0) Object.assign(r.p, marks[r.held].at);
      return (r.wait -= dt) > 0;
    }
    r.life -= dt;
    r.age += dt;
    if (r.after >= 0 && !marks[r.after].alive) r.after = -1;
    const was = Math.hypot(r.v.x, r.v.y, r.v.z);
    const d = { x: r.v.x / was, y: r.v.y / was, z: r.v.z / was };
    let top = f.top;
    const goal = r.after >= 0 ? meet(r.p, marks[r.after], Math.max(was, 300), this.aim) : r.lured;
    if (goal && r.age > 0.15) {
      const want = { x: goal.x - r.p.x, y: goal.y - r.p.y, z: goal.z - r.p.z };
      const far = Math.hypot(want.x, want.y, want.z) || 1;
      want.x /= far;
      want.y /= far;
      want.z /= far;
      // Over a ridge that lies between it and the jet, not into it.
      if (far > 200 && r.p.y + d.y * 130 < this.land.at(r.p.x + d.x * 130, r.p.z + d.z * 130) + 14) {
        want.y += 0.7;
        const l = Math.hypot(want.x, want.y, want.z);
        want.x /= l;
        want.y /= l;
        want.z /= l;
      }
      const off = Math.acos(Math.max(-1, Math.min(1, d.x * want.x + d.y * want.y + d.z * want.z)));
      top *= Math.max(0.55, Math.min(1, 1.15 - off * 0.45));
      bend(d, want, f.turn * dt);
    }
    const s = was + Math.max(-700 * dt, Math.min(520 * dt, top - was));
    const from = { ...r.p };
    r.v.x = d.x * s;
    r.v.y = d.y * s;
    r.v.z = d.z * s;
    r.p.x += r.v.x * dt;
    r.p.y += r.v.y * dt;
    r.p.z += r.v.z * dt;
    for (const m of marks) {
      // It goes off at any enemy it comes close to, not only at the one it follows.
      if (!m.alive || m.side === r.side) continue;
      const [sx, sy, sz] = [r.p.x - from.x, r.p.y - from.y, r.p.z - from.z];
      const k = Math.max(0, Math.min(1, ((m.at.x - from.x) * sx + (m.at.y - from.y) * sy + (m.at.z - from.z) * sz) / (sx * sx + sy * sy + sz * sz || 1)));
      const close = Math.hypot(m.at.x - from.x - sx * k, m.at.y - from.y - sy * k, m.at.z - from.z - sz * k);
      if (close > f.fuse) continue;
      r.p.x = from.x + sx * k;
      r.p.y = from.y + sy * k;
      r.p.z = from.z + sz * k;
      return this.burst(r, m.id, marks);
    }
    if (r.life <= 0 || r.p.y < 1 || r.p.y < this.land.at(r.p.x, r.p.z) || (r.lured && dist(r.p, r.lured) < 40)) {
      return this.burst(r, -1, marks);
    }
    return true;
  }

  /** True when the missile stays for now, because it is only a ghost. */
  private burst(r: Rocket, cause: number, marks: readonly Mark[]): boolean {
    if (r.ghost) {
      r.held = cause;
      r.wait = 0.6;
      return true;
    }
    this.ears.blast(r, cause);
    if (cause >= 0) this.ears.hit(cause, r.by, r.kind, HURT[r.kind], r.p);
    if (r.kind === "cluster") {
      const some = (n: number): number => (this.random() * 2 - 1) * n;
      // The little bombs fly on with the jet that was hit.
      const m = marks[cause];
      for (let i = 0; i < 9; i += 1) {
        const t = 0.1 + i * 0.075;
        const on = m ? m.speed * t * 0.9 : 0;
        this.sparks.push({ at: { x: r.p.x + some(75) + (m?.way.x ?? 0) * on, y: r.p.y + some(45) + (m?.way.y ?? 0) * on, z: r.p.z + some(75) + (m?.way.z ?? 0) * on }, t, by: r.by, side: r.side });
      }
    }
    if (r.kind === "shock") {
      const near = marks.filter((m) => m.alive && m.side !== r.side && m.id !== cause && dist(m.at, r.p) < FLIGHT.shock.reach).slice(0, 3);
      for (const m of near) {
        this.ears.arc(r.p, m.at);
        this.ears.hit(m.id, r.by, "shock", 25, m.at);
      }
    }
    if (r.kind === "inferno") {
      for (const m of marks) {
        const d = dist(m.at, r.p);
        if (m.alive && m.side !== r.side && m.id !== cause && d < FLIGHT.inferno.reach) this.ears.hit(m.id, r.by, "inferno", 75 * (1 - (d / FLIGHT.inferno.reach) * 0.7), m.at);
      }
    }
    return false;
  }
}
