/**
 * A boat that really floats. Points along the keel ask the sea how deep they are; each one that is
 * under water is pushed up. Speed, weight and the waves do the rest: the bow climbs a crest, the
 * hull leaves the water, hangs, and falls back in.
 */
import * as THREE from "three";
import { FIRST_BOAT, type HullFeel } from "./fleet";

/** Heavier than on Earth, so that leaps stay snappy next to jets. */
const G = 19;
/** Depth in metres at which the hull carries its weight while it lies still. */
const DRAFT = 0.55;
/** The water is worked out about 120 times a second. A frame is cut into equal steps, so the craft moves with every picture, whatever the screen's rate. */
const STEP = 1 / 120;
/** Speed in metres per second at which a hull skims over the short waves instead of following them. */
const SKIM = 55;
/** How far a jump looks ahead at the waves, in seconds. */
const SOON = 0.45;

/** Height of the water. `skim`, 0 to 1, asks for the water as a fast hull feels it. */
export type Sea = (x: number, z: number, skim?: number) => number;

export interface Helm {
  /** -1 to 1, right is positive. */
  steer: number;
  /** Speed asked for, and how eagerly the engine works towards it. */
  want: number;
  push: number;
}

export class Buoyancy {
  public readonly pos = new THREE.Vector3();
  public readonly vel = new THREE.Vector3();
  public yaw = 0;
  public pitch = 0;
  public roll = 0;
  private yawV = 0;
  private pitchV = 0;
  private rollV = 0;
  /** Share of the hull in the water, 0 to 1. */
  public wet = 1;
  /** Seconds since the hull last touched the water, and how high above it the keel is. */
  public air = 0;
  public lift = 0;
  /** Seconds after a jump in which the water does not hold the hull back. */
  private sprung = 0;
  /** Strength of the last landing in metres per second; whoever reads it sets it back to 0. */
  public slam = 0;
  /** True while the keel scrapes over ground. */
  public aground = false;
  private rest = 0;
  /** The craft that floats here. */
  public hull: HullFeel = FIRST_BOAT.hull;

  constructor(private readonly sea: Sea, private readonly bed: (x: number, z: number) => number) {}

  public place(x: number, z: number, yaw: number, speed = 0): void {
    this.pos.set(x, this.sea(x, z), z);
    this.yaw = yaw;
    this.vel.set(-Math.sin(yaw) * speed, 0, -Math.cos(yaw) * speed);
    this.pitch = this.roll = this.yawV = this.pitchV = this.rollV = this.air = this.slam = this.rest = this.lift = 0;
    this.wet = 1;
    this.aground = false;
  }

  /** Throws the craft off the water, `up` metres per second. False while it flies: there is nothing to push off from. */
  public hop(up: number): boolean {
    if (this.wet <= 0) return false;
    // A wave that comes up ahead must not swallow the jump: its rise over the next moment is added.
    const go = Math.max(0, this.speed);
    const skim = Math.min(1, go / SKIM);
    const [dx, dz] = [-Math.sin(this.yaw) * go * SOON, -Math.cos(this.yaw) * go * SOON];
    const rise = (this.sea(this.pos.x + dx, this.pos.z + dz, skim) - this.sea(this.pos.x, this.pos.z, skim)) / SOON;
    this.vel.y = Math.max(0, this.vel.y * 0.4, Math.min(8, rise * 0.8)) + up;
    this.sprung = 0.3;
    // A long hull is slow to lift its bow.
    this.pitchV += this.hull.carve > 0.5 ? 0.75 : 0.22;
    return true;
  }

  /** Speed along the keel. */
  public get speed(): number {
    return -this.vel.x * Math.sin(this.yaw) - this.vel.z * Math.cos(this.yaw);
  }

  public update(dt: number, helm: Helm, sea: Sea = this.sea): void {
    this.rest = Math.min(this.rest + dt, 0.06);
    if (this.rest < 0.001) return;
    const n = Math.max(1, Math.ceil(this.rest / STEP - 0.2));
    const h = this.rest / n;
    this.rest = 0;
    for (let i = 0; i < n; i += 1) this.step(h, helm, sea);
  }

  private step(h: number, helm: Helm, water: Sea): void {
    const { feet: FEET, heavy, lean: tip, turn, climb, reach, depth, carve } = this.hull;
    const [sy, cy, sp, cp] = [Math.sin(this.yaw), Math.cos(this.yaw), Math.sin(this.pitch), Math.cos(this.pitch)];
    const sr = Math.sin(this.roll);
    let up = -G;
    this.sprung -= h;
    let turnP = 0;
    let turnR = 0;
    let wet = 0;
    let gap = Infinity;
    const share = G / (FEET.length * DRAFT);
    const fast = Math.min(1, Math.max(0, this.speed) / 70);
    const skim = Math.min(1, Math.max(0, this.speed) / SKIM);
    const sea = (x: number, z: number): number => water(x, z, skim);
    for (const [x, y, z] of FEET) {
      const wx = this.pos.x + x * cy + z * sy;
      const wz = this.pos.z - x * sy + z * cy;
      const at = this.pos.y + y * cp - z * sp + x * sr;
      const deep = sea(wx, wz) - at;
      gap = Math.min(gap, -deep);
      if (deep <= 0) continue;
      wet += 1 / FEET.length;
      // How fast this part of the hull moves up or down, compared with the water passing below it.
      const ahead = 0.6;
      const rise = (sea(wx - sy * ahead, wz - cy * ahead) - sea(wx, wz)) / ahead;
      const sink = this.vel.y - z * this.pitchV + x * this.rollV - rise * this.speed * climb;
      // Going down, the water stops the hull harder the deeper it gets; coming up it lets go. So a landing is heavy but does not bounce.
      const over = Math.max(0, deep - 1);
      const load = Math.min(deep, 1) + (sink < 0 ? Math.min(7, over * 1.2 + over * over * 1.6) : 0);
      const force = share * load * (1 + fast * 0.3) - sink * (sink < 0 ? 1.4 : this.sprung > 0 ? 0 : 0.25);
      up += force;
      turnP -= force * z;
      turnR += force * x;
    }
    const [fx, fz] = [-sy, -cy];
    const along = this.vel.x * fx + this.vel.z * fz;
    const side = this.vel.x * -fz + this.vel.z * fx;
    // The propeller only bites in the water, and the keel only holds there.
    const bite = Math.min(1, wet * 2.2);
    let push = (helm.want - along) * helm.push * bite;
    push = Math.max(-38 * Math.max(1, helm.push), Math.min(46, push));
    const slip = -side * (2.1 - fast * 0.7) * bite;
    this.vel.x += (fx * push - fz * slip) * h;
    this.vel.z += (fz * push + fx * slip) * h;
    this.vel.y += up * h;
    if (carve > 0) {
      // A short hull cuts round a turn and keeps its speed.
      const w = this.yawV * h * carve * bite;
      const [vx, vz] = [this.vel.x, this.vel.z];
      this.vel.x = vx * Math.cos(w) + vz * Math.sin(w);
      this.vel.z = vz * Math.cos(w) - vx * Math.sin(w);
    }

    // On the plane the bow rides high, and the boat leans into its turns.
    const trim = 0.035 + 0.05 * fast + push * 0.0012;
    const lean = -helm.steer * (tip[0] + tip[1] * fast);
    turnP = turnP / heavy[0] + (trim - this.pitch) * 2.2 * bite - this.pitchV * (0.55 + 1.5 * bite);
    if (carve > 0 && bite < 1) {
      // The rider keeps the bow along the arc: up on the way up, and a little up again for the landing.
      const arc = Math.max(-0.12, Math.min(0.42, Math.atan2(this.vel.y, Math.max(20, along)) * 0.9 + 0.06));
      turnP += ((arc - this.pitch) * 16 - this.pitchV * 5) * (1 - bite);
    }
    turnR = turnR / heavy[1] + (lean - this.roll) * (3 + 9 * bite) - this.rollV * (1.6 + 4 * bite);
    this.pitchV += turnP * h;
    this.rollV += turnR * h;
    const grip = helm.steer * (turn[0] + turn[1] * Math.min(1, Math.abs(along) / 26)) * (1.05 - fast * 0.25);
    this.yawV += (-grip - this.yawV) * (bite > 0 ? 4.6 : 0.6) * h;
    this.pitch = Math.max(-0.7, Math.min(0.75, this.pitch + this.pitchV * h));
    this.roll = Math.max(-0.9, Math.min(0.9, this.roll + this.rollV * h));
    this.yaw += this.yawV * h;

    if (wet > 0 && this.wet === 0 && this.air > 0.12) this.slam = Math.max(this.slam, -this.vel.y);
    this.wet = wet;
    this.lift = Math.max(0, gap);
    this.air = wet > 0 ? 0 : this.air + h;

    // Shallow water: the ground pushes back, down the slope of the beach.
    this.aground = false;
    for (const z of [-reach, 0, reach]) {
      const bx = this.pos.x + z * sy;
      const bz = this.pos.z + z * cy;
      const land = this.bed(bx, bz);
      if (land < -depth || land < this.pos.y - 3) continue;
      const nx = this.bed(bx + 3, bz) - this.bed(bx - 3, bz);
      const nz = this.bed(bx, bz + 3) - this.bed(bx, bz - 3);
      const l = Math.hypot(nx, nz) || 1;
      const into = (this.vel.x * nx + this.vel.z * nz) / l;
      const hard = Math.min(4, land + depth);
      if (into > 0) {
        this.vel.x -= (nx / l) * into * 1.25;
        this.vel.z -= (nz / l) * into * 1.25;
      }
      this.vel.x -= (nx / l) * hard * 22 * h;
      this.vel.z -= (nz / l) * hard * 22 * h;
      this.pos.x -= (nx / l) * hard * 6 * h;
      this.pos.z -= (nz / l) * hard * 6 * h;
      this.aground = true;
    }
    this.pos.addScaledVector(this.vel, h);
  }
}
