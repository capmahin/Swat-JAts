/**
 * Two wheels on the ground. The machine follows the very triangles the land is drawn with, leaves
 * them where they fall away faster than its springs can reach, leans as far as its speed and turn
 * ask for, and slides when the ground gives less hold than that.
 */
import * as THREE from "three";
import { DECK, LANES, ROAD_Y, roadBend, roadPlace, roadPoint, roadSlope, VERGE } from "./roads";
import { groundHeight, SEG, TILE } from "./terrain";

const CELL = TILE / SEG;
/** About 120 steps a second. A frame is cut into equal ones, so the bike moves with every picture, whatever the screen's rate. */
const STEP = 1 / 120;
const G = 19;
/** How hard the springs push the wheels after ground that falls away. */
const STICK = 62;
/** Half the distance between the wheels. */
const BASE = 0.72;

const corners = new Map<number, number>();
function corner(i: number, j: number): number {
  const key = (i + 40000) * 131072 + j + 40000;
  let h = corners.get(key);
  if (h === undefined) {
    if (corners.size > 6000) corners.clear();
    corners.set(key, (h = groundHeight(i * CELL, j * CELL)));
  }
  return h;
}

/** Height of the land as it is drawn: on its triangles, not on the formula between them. */
export function landHeight(x: number, z: number): number {
  const [u, v] = [x / CELL, z / CELL];
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const [a, b] = [u - i, v - j];
  const [p, q, r] = [corner(i + 1, j), corner(i, j + 1), a + b < 1 ? corner(i, j) : corner(i + 1, j + 1)];
  return a + b < 1 ? r + (p - r) * a + (q - r) * b : r + (q - r) * (1 - a) + (p - r) * (1 - b);
}

export type Surface = "road" | "dirt" | "sand" | "water" | "wood";
export interface Floor {
  y: number;
  kind: Surface;
}

/** Something that stands in the way: which way out, how deep the wheel is in it, and how it moves itself. */
export interface Bump {
  nx: number;
  nz: number;
  deep: number;
  kind: "tree" | "rock" | "wall" | "car" | "rail" | "post" | "bike";
  vx: number;
  vz: number;
  /** The one that was hit, for whoever keeps it. */
  what?: unknown;
}

/** What the bike meets besides the land. */
export interface Obstacles {
  /** Ramps and other things to ride on; null where there is nothing but land and road. */
  over(x: number, z: number): number | null;
  touch(x: number, z: number, y: number, r: number): Bump | null;
}

export interface Handling {
  /** Hold on asphalt and on loose ground. */
  grip: readonly [road: number, dirt: number];
  /** Metres per second squared, on asphalt and on loose ground. */
  pull: readonly [road: number, dirt: number];
  brake: number;
  /** Furthest lean in radians and how quickly it tips over. */
  lean: number;
  flick: number;
  /** How readily the front wheel comes up. */
  wheelie: number;
  /** Travel of the springs: long ones swallow bigger landings. */
  soft: number;
  /** Radius of the wheels in metres. */
  wheel: number;
}

export interface Reins {
  steer: number;
  want: number;
  push: number;
  brake: boolean;
  /** The bars are let go: it follows the road by itself. */
  free: boolean;
  /** Which lane to hold while it does, or null for the one it is in. */
  lane: number | null;
  wet: number;
  /** How much of every bend it takes by itself: 1 follows the road with the bars let go, 0 leaves all of it to the rider. */
  assist: number;
}

const wrap = (v: number): number => Math.atan2(Math.sin(v), Math.cos(v));
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

export class Riding {
  public readonly pos = new THREE.Vector3();
  public readonly vel = new THREE.Vector3();
  public yaw = 0;
  public pitch = 0;
  public roll = 0;
  /** Front wheel lifted, in radians; negative stands it on its nose. */
  public nose = 0;
  private noseV = 0;
  /** Seconds in the air, and height above the ground. */
  public air = 0;
  public lift = 0;
  /** Strength of the last landing; whoever reads it sets it back to 0. */
  public slam = 0;
  public surface: Surface = "road";
  /** Speed sideways: the tyres are sliding. */
  public slip = 0;
  /** Springs, front and rear, 0 to 1; below 0 the wheel hangs. */
  public dive = 0.2;
  public squat = 0.25;
  private diveV = 0;
  private squatV = 0;
  /** Turn of the bars -1 to 1, and of the wheels in radians. */
  public bar = 0;
  public front = 0;
  public rear = 0;
  public braking = 0;
  /** The hardest thing hit since the last look, and how hard. */
  public bump: Bump | null = null;
  public blow = 0;
  /** Scraping along a guard rail, on this side. */
  public scrape = 0;
  /** In deep water. */
  public drowned = false;
  /** Seconds spent standing. */
  public still = 0;
  private rest = 0;
  private lane = 0;
  private held = false;
  public feel: Handling | null = null;

  constructor(private readonly things: Obstacles) {}

  /** Stands the bike on a road, looking along it. */
  public place(k: number, z: number, way: 1 | -1, u: number, speed: number): void {
    roadPoint(k, z, u, this.pos);
    const s = roadSlope(k, z);
    this.yaw = way < 0 ? Math.atan(s) : Math.atan(s) + Math.PI;
    this.lane = u;
    this.held = true;
    this.vel.set(-Math.sin(this.yaw) * speed, 0, -Math.cos(this.yaw) * speed);
    this.pitch = this.roll = this.nose = this.noseV = this.air = this.lift = this.slam = this.slip = this.bar = this.braking = this.blow = this.scrape = this.still = 0;
    this.dive = this.squat = 0.22;
    this.diveV = this.squatV = 0;
    this.bump = null;
    this.drowned = false;
    this.surface = "road";
  }

  /** What is under a point: the deck of a road, its verge, a ramp, or land. */
  public floor(x: number, z: number, out: Floor): Floor {
    const land = landHeight(x, z);
    const { u } = roadPlace(x, z);
    const off = Math.abs(u);
    out.y = land;
    out.kind = land < -0.35 ? "water" : land < 4.2 ? "sand" : "dirt";
    if (off <= DECK) {
      out.y = Math.max(land, ROAD_Y);
      out.kind = "road";
    } else if (off < VERGE && land > 7) {
      const t = (off - DECK) / (VERGE - DECK);
      out.y = Math.max(land, ROAD_Y + (land - ROAD_Y) * t);
      out.kind = t < 0.5 ? "road" : "dirt";
    }
    const up = this.things.over(x, z);
    if (up !== null && up > out.y) {
      out.y = up;
      out.kind = "wood";
    }
    return out;
  }

  public get speed(): number {
    return this.vel.length();
  }

  /** Speed along the machine, backwards below 0. */
  public get ahead(): number {
    return -this.vel.x * Math.sin(this.yaw) - this.vel.z * Math.cos(this.yaw);
  }

  /** Throws the bike up. False while it flies already. */
  public hop(up: number): boolean {
    if (this.air > 0.06) return false;
    this.vel.y = Math.max(0, this.vel.y) + up;
    this.pos.y += 0.05;
    this.air = 0.001;
    this.lift = 0.05;
    this.noseV += 1.5;
    this.diveV -= 6;
    this.squatV -= 4;
    return true;
  }

  public update(dt: number, r: Reins): void {
    this.rest = Math.min(this.rest + dt, 0.06);
    this.scrape = 0;
    if (this.rest < 0.001) return;
    const n = Math.max(1, Math.ceil(this.rest / STEP - 0.2));
    const h = this.rest / n;
    this.rest = 0;
    for (let i = 0; i < n; i += 1) this.step(h, r);
  }

  /** Steers along the road while the bars are free. */
  private follow(r: Reins, far: number): number {
    const at = roadPlace(this.pos.x, this.pos.z);
    const way = Math.cos(this.yaw) > 0 ? -1 : 1;
    const along = way < 0 ? Math.atan(at.s) : Math.atan(at.s) + Math.PI;
    const off = wrap(along - this.yaw);
    const on = Math.abs(at.u) <= DECK + 0.4 && this.surface === "road";
    if (!on || Math.abs(off) > 0.8 || !r.free || r.assist < 1) {
      this.held = false;
      if (!on || Math.abs(off) > 0.5 || r.assist <= 0) return r.steer;
      // The lean this bend needs, and the rider's own steering on top of it.
      const pace = this.speed;
      const need = Math.atan((roadBend(at.k, this.pos.z + way * pace * 0.22, way) * pace * pace) / 24);
      const calm = r.free ? clamp(-off * 1.2, -0.3, 0.3) : 0;
      return clamp(r.steer + (calm - clamp(need / far, -1, 1)) * r.assist, -1, 1);
    }
    if (!this.held) {
      this.held = true;
      // Into the middle of the lane it is in.
      const a = Math.abs(at.u);
      this.lane = Math.sign(at.u || 1) * (a > 8.8 ? LANES[2] : a > 4.4 ? LANES[1] : LANES[0]);
    }
    if (r.lane !== null) this.lane = r.lane;
    const v = Math.max(8, this.speed);
    // Looking ahead, or every bend would be met too late.
    const next = roadSlope(at.k, this.pos.z + way * v * 0.35);
    const bend = way < 0 ? wrap(Math.atan(next) - this.yaw) : wrap(Math.atan(next) + Math.PI - this.yaw);
    // To the right is +u when it heads for -z.
    const side = (this.lane - at.u) * -way;
    const turn = bend - clamp(side * 1.1, -6, 6) / v;
    return clamp((-turn * v) / 13, -1, 1);
  }

  private step(dt: number, r: Reins): void {
    const feel = this.feel!;
    const flying = this.air > 0;
    let [sy, cy] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    let v = -this.vel.x * sy - this.vel.z * cy;
    const pace = Math.abs(v);
    const loose = this.surface !== "road" && this.surface !== "wood";

    // Lean comes first, and the turn follows from it.
    const far = feel.lean * clamp(pace / 14, 0.12, 1) * (loose ? 0.72 : 1);
    const steer = flying ? r.steer : this.follow(r, far);
    this.roll += clamp(-steer * far - this.roll, -feel.flick * dt, feel.flick * dt) * (flying ? 0.35 : 1) * Math.min(1, Math.abs(-steer * far - this.roll) * 6 + 0.25);
    if (!flying) {
      const turn = clamp((24 * Math.tan(this.roll)) / Math.max(pace, 5), -1.75, 1.75) * clamp(pace / 3, 0, 1);
      this.yaw += turn * dt * (v < 0 ? -1 : 1);
      this.bar += (clamp(-turn * 0.42 + (this.slip * (v > 0 ? 1 : 0)) * 0.05, -1, 1) - this.bar) * Math.min(1, dt * 14);
    } else this.yaw += -steer * 0.7 * dt;
    [sy, cy] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    v = -this.vel.x * sy - this.vel.z * cy;
    // Right of the machine is (cos, -sin).
    let side = this.vel.x * cy - this.vel.z * sy;

    this.braking += ((r.brake && v > 0.6 ? 1 : 0) - this.braking) * Math.min(1, dt * 14);
    let gain = 0;
    if (!flying) {
      const grip = feel.grip[loose ? 1 : 0] * (loose ? 1 : 1 - r.wet * 0.42) * (this.braking > 0.5 && Math.abs(this.roll) > 0.35 ? 0.55 : 1) * (this.surface === "sand" ? 0.75 : 1);
      side *= Math.exp(-grip * dt);
      const slope = Math.tan(this.pitch - this.nose);
      const cos = 1 / Math.hypot(1, slope);
      const pull = feel.pull[loose ? 1 : 0] * r.push;
      const before = v;
      if (r.brake) {
        // Held on after standing still it is walked backwards.
        if (v > 0.4) v -= Math.min(v, feel.brake * (loose ? 0.6 : 1 - r.wet * 0.25) * dt);
        else if (this.still > 0.7) v += (-2.6 - v) * Math.min(1, dt * 3);
        else v = 0;
      } else v += clamp((r.want - v) * 1.5, -9, pull * clamp(1.15 - v / Math.max(20, r.want * 1.35), 0.22, 1)) * dt;
      gain = (v - before) / dt;
      v -= G * slope * cos * cos * 0.72 * dt;
      if (slope > 1.05) v -= 46 * (slope - 1.05) * dt * Math.sign(v || 1);
      const drag = this.surface === "water" ? 1.6 : this.surface === "sand" ? 0.16 : loose ? 0.05 : 0;
      v *= Math.exp(-drag * dt);
      if (Math.abs(side) > 0.5) v *= Math.exp(-Math.min(6, Math.abs(side)) * 0.035 * dt);
    }
    this.slip = side;
    this.vel.x = -sy * v + cy * side;
    this.vel.z = -cy * v - sy * side;
    this.still = Math.abs(v) < 0.8 ? this.still + dt : 0;

    // On.
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    this.edge(dt);
    this.knock();
    const f = this.floor(this.pos.x - sy * BASE, this.pos.z - cy * BASE, FRONT);
    const b = this.floor(this.pos.x + sy * BASE, this.pos.z + cy * BASE, REAR);
    const y = (f.y + b.y) / 2;
    const tilt = Math.atan2(f.y - b.y, BASE * 2);
    const rise = (y - this.pos.y) / dt;
    this.surface = b.kind;
    if (!flying) {
      const was = this.vel.y;
      // Ground that comes up lifts the bike at once; what falls away is followed only as fast as the springs push.
      this.vel.y = clamp(rise, was - STICK * dt, 40);
      const steep = Math.max(0, this.vel.y - Math.max(was, 0));
      if (steep > 1.2) {
        this.diveV += Math.min(9, steep * 0.9);
        this.squatV += Math.min(7, steep * 0.6);
        // A bank costs speed: what goes up no longer goes forward.
        const lost = clamp(1 - steep * 0.012, 0.86, 1);
        this.vel.x *= lost;
        this.vel.z *= lost;
      }
      this.pos.y += this.vel.y * dt;
      const gap = this.pos.y - y;
      if (gap > 0.34) {
        this.air = dt;
        this.vel.y = Math.min(was, 26);
      } else this.pitch += (tilt - (this.pitch - this.nose)) * Math.min(1, dt * 16);
      this.lift = 0;
      this.noseV += (clamp(gain - (loose ? 17 : 15), 0, 14) * feel.wheelie - this.nose * (11 + 80 * Math.max(0, this.nose)) - this.noseV * 3.4) * dt;
      if (r.brake && v > 12) this.noseV -= feel.wheelie * 0.55 * dt * clamp(v / 30, 0, 1);
    } else {
      this.air += dt;
      this.vel.y -= G * dt;
      this.pos.y += this.vel.y * dt;
      this.lift = Math.max(0, this.pos.y - y);
      // It noses over slowly, following its own path through the air.
      const path = Math.atan2(this.vel.y, Math.max(12, pace)) * 0.6;
      this.pitch += (path - this.pitch) * Math.min(1, dt * 1.5);
      this.noseV += (-this.nose * 1.5 - this.noseV) * dt;
      if (this.pos.y <= y) {
        const hit = Math.max(0, Math.tan(tilt) * pace - this.vel.y);
        this.pos.y = y;
        this.vel.y = Math.max(this.vel.y, Math.tan(tilt) * v);
        this.slam = Math.max(this.slam, hit);
        this.air = 0;
        this.diveV += Math.min(16, hit * 0.95) / feel.soft;
        this.squatV += Math.min(18, hit * 1.1) / feel.soft;
        this.pitch = tilt + (this.pitch - tilt) * 0.3;
      }
    }
    this.nose = clamp(this.nose + this.noseV * dt, -0.16, 0.5);
    if (this.nose <= -0.16 || this.nose >= 0.5) this.noseV = 0;
    if (!flying && this.nose < 0 && !r.brake) this.nose *= Math.exp(-dt * 8);
    this.pitch = clamp(this.pitch, -1.2, 1.2);

    // Springs.
    const [d0, s0] = this.air > 0 ? [-0.25, -0.25] : [0.22 + this.braking * 0.34 - clamp(gain, 0, 20) * 0.008, 0.24 - this.braking * 0.18 + clamp(gain, 0, 20) * 0.012 + Math.abs(this.roll) * 0.14];
    this.diveV += ((d0 - this.dive) * 190 - this.diveV * 17) * dt;
    this.squatV += ((s0 - this.squat) * 170 - this.squatV * 16) * dt;
    this.dive = clamp(this.dive + this.diveV * dt, -0.3, 1);
    this.squat = clamp(this.squat + this.squatV * dt, -0.3, 1);

    const spin = (v / feel.wheel) * dt;
    this.front = (this.front + spin) % (Math.PI * 200);
    this.rear = (this.rear + spin * (r.push > 1.2 && loose && !r.brake ? 1.35 : 1)) % (Math.PI * 200);
    if (this.surface === "water" && y < -1.1 && this.pos.y < 0.2) this.drowned = true;
  }

  /** Guard rails hold the bike on bridges. */
  private edge(dt: number): void {
    const at = roadPlace(this.pos.x, this.pos.z);
    const off = Math.abs(at.u);
    if (off < DECK - 0.95 || off > DECK + 3 || this.pos.y < ROAD_Y - 2 || this.pos.y > ROAD_Y + 1.2) return;
    const s = Math.sign(at.u);
    const l = 1 / Math.hypot(1, at.s);
    if (landHeight(this.pos.x + s * 9, this.pos.z) > 7) return;
    // Out from the middle is (l, -slant · l).
    const [nx, nz] = [-s * l, s * at.s * l];
    const over = off - (DECK - 0.95);
    this.pos.x += nx * over;
    this.pos.z += nz * over;
    const into = this.vel.x * nx + this.vel.z * nz;
    if (into < 0) {
      this.vel.x -= nx * into * 1.15;
      this.vel.z -= nz * into * 1.15;
      this.vel.multiplyScalar(Math.exp(-0.24 * dt));
      this.scrape = s;
      if (-into > 15) this.strike({ nx, nz, deep: over, kind: "rail", vx: 0, vz: 0 }, -into);
    }
  }

  private knock(): void {
    const b = this.things.touch(this.pos.x, this.pos.z, this.pos.y, 0.42);
    if (!b) return;
    this.pos.x += b.nx * b.deep;
    this.pos.z += b.nz * b.deep;
    const into = (this.vel.x - b.vx) * b.nx + (this.vel.z - b.vz) * b.nz;
    if (into >= 0) return;
    // Two riders who touch swing apart softly.
    const back = b.kind === "bike" ? 0.75 : b.kind === "tree" || b.kind === "wall" || b.kind === "rock" ? 1.22 : 1.12;
    this.vel.x -= b.nx * into * back;
    this.vel.z -= b.nz * into * back;
    this.strike(b, -into);
  }

  private strike(b: Bump, how: number): void {
    if (how <= this.blow) return;
    this.blow = how;
    this.bump = b;
  }
}

const FRONT: Floor = { y: 0, kind: "road" };
const REAR: Floor = { y: 0, kind: "road" };
