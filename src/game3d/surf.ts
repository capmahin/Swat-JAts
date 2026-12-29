/** Broken water: the spray a hull throws, the splash of a landing, and the foam both leave behind. */
import * as THREE from "three";
import type { Buoyancy } from "./buoyancy";
import { detail } from "./detail";
import { PUFF, type Particles } from "./effects";
import { FIRST_BOAT, type Spray } from "./fleet";
import type { Wake } from "./wake";

const rand = (a: number, b: number): number => a + Math.random() * (b - a);
const MORE = detail.phone ? 0.5 : 1;
const WHITE = "#ffffff";
/** Flying drops for every bit of water that comes off. */
const DROPS = detail.phone ? 2 : 6;
/** Half the width of a drop in metres: most are tiny, a few are fat. */
const bead = (): number => 0.011 + 0.05 * Math.random() ** 3;

export class Surf {
  private due = 0;
  private run = 0;
  private readonly p = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  private readonly last = new THREE.Vector3(1e9, 0, 0);

  /** How the player's craft breaks the water. */
  public spray: Spray = FIRST_BOAT.spray;

  constructor(private readonly fx: Particles, private readonly wake: Wake, private readonly sea: (x: number, z: number) => number) {}

  /** Water thrown up around a boat under way. `at` holds its position and attitude. */
  public hull(dt: number, time: number, b: Buoyancy, at: THREE.Object3D, burn: number): void {
    const speed = Math.max(0, b.speed);
    const [fx, fz] = [-Math.sin(b.yaw), -Math.cos(b.yaw)];
    const q = at.quaternion;
    const k = Math.min(1.5, speed / 62);
    const { cut, tail, size, much } = this.spray;
    const [from, to, bow, beam] = cut;
    const split = from + 3.5 * (beam / 2.4);
    const hard = Math.min(1, Math.max(0, -b.vel.y) / 9);
    if (b.wet > 0 && speed > 5) {
      // Where a chine cuts the surface the water peels off in a sheet, which tears into drops and mist.
      this.due += dt * (70 + 210 * k) * Math.min(1, k * 1.4) * MORE * much;
      for (; this.due >= 1; this.due -= 1) {
        const s = Math.random() < 0.5 ? -1 : 1;
        const z = rand(from, to) + b.pitch * -from * 1.867;
        const wide = z < split ? bow : beam;
        this.p.set(s * wide, -0.4 * Math.min(1, beam / 2.4), z).applyQuaternion(q).add(b.pos);
        const top = this.sea(this.p.x, this.p.z);
        const dig = top - this.p.y;
        if (dig < -0.35) continue;
        // Spread over the way since the last frame, so that the water comes off in one piece.
        const late = Math.random() * dt;
        const [x, zz] = [this.p.x - b.vel.x * late, this.p.z - b.vel.z * late];
        const force = Math.min(1.5, 0.55 + 0.4 * Math.max(0, dig) + 0.7 * hard) * k * (0.45 + 0.55 * size);
        const out = s * rand(5, 12) * force;
        const up = rand(3.5, 8.5) * force;
        const keep = rand(0.72, 0.9);
        const [vx, vz] = [b.vel.x * keep - fz * out, b.vel.z * keep + fx * out];
        if (Math.random() < 0.42) this.fx.sheet(x, top - 0.1, zz, vx, up * 0.9, vz, rand(0.4, 0.75), rand(1.3, 2.2) * (0.35 + 0.65 * size) * Math.min(1.2, 0.5 + force * 0.5), fx * rand(1.4, 2.6) * size, fz * rand(1.4, 2.6) * size);
        for (let n = DROPS; n > 0; n -= 1) this.fx.add(PUFF.drop, x + rand(-0.5, 0.5), top + 0.1, zz + rand(-0.5, 0.5), vx * rand(0.86, 1.04) - fz * s * rand(0, 3) * k, up * rand(0.7, 1.55), vz * rand(0.86, 1.04) + fx * s * rand(0, 3) * k, rand(0.5, 1.15), bead() * (0.55 + 0.45 * size), WHITE);
        if (Math.random() < 0.34) this.fx.add(PUFF.mist, x, top + 0.3, zz, vx * 0.8, up * 0.55, vz * 0.8, rand(0.6, 1.1), rand(0.9, 1.9) * size, WHITE);
      }
      // The water jets throw a rooster tail: a tall solid core with a veil around it.
      const n = dt * (50 + 150 * k + burn * 240) * k * MORE * much;
      for (let i = Math.floor(n + Math.random()); i > 0; i -= 1) {
        const side = rand(-1, 1);
        this.p.set(side * tail[1], 0, tail[0]).applyQuaternion(q).add(b.pos);
        const top = this.sea(this.p.x, this.p.z);
        if (this.p.y > top + 1.6) continue;
        const late = Math.random() * dt;
        const [x, z] = [this.p.x - b.vel.x * late, this.p.z - b.vel.z * late];
        const keep = rand(0.42, 0.66) - burn * 0.14;
        const up = (rand(7, 13) * (0.5 + 0.45 * k) + burn * 5) * tail[2];
        const out = side * rand(0.5, 3.5);
        for (let m = DROPS; m > 0; m -= 1) this.fx.add(PUFF.drop, x, top, z, b.vel.x * keep - fz * out + rand(-1, 1), up * rand(0.75, 1.12), b.vel.z * keep + fx * out + rand(-1, 1), rand(0.7, 1.35), bead() * (0.6 + 0.6 * size), WHITE);
        if (Math.random() < 0.34) this.fx.add(PUFF.mist, x, top + 0.2, z, b.vel.x * keep, up * 0.62, b.vel.z * keep, rand(0.7, 1.25), (rand(0.8, 1.7) + burn * 0.7) * size, WHITE);
      }
    }
    // Drops stream off the hull while it flies.
    if (b.air > 0.05 && b.air < 1.3) {
      for (let n = Math.floor(dt * 260 * MORE + Math.random()); n > 0; n -= 1) {
        this.p.set(rand(-beam, beam) * 0.92, -0.7 * Math.min(1, beam / 2.4), rand(from * 0.67, tail[0] * 0.88)).applyQuaternion(q).add(b.pos);
        this.fx.add(PUFF.drop, this.p.x, this.p.y, this.p.z, b.vel.x * 0.9 + rand(-1, 1), b.vel.y * 0.5 - 1, b.vel.z * 0.9 + rand(-1, 1), rand(0.5, 0.9), bead() * (0.5 + 0.5 * size), WHITE);
      }
    }
    if (b.slam > 3) this.land(b, time, q);
    this.trail(time, b, speed, fx, fz, k);
  }

  /** Foam behind the stern, and the two arms of the bow wave. */
  private trail(time: number, b: Buoyancy, speed: number, fx: number, fz: number, k: number): void {
    this.run += this.v.copy(b.pos).setY(0).sub(this.last).length();
    if (this.run > 200) this.run = 0;
    this.last.copy(b.pos).setY(0);
    const gap = Math.max(2.6, speed * 0.06);
    if (this.run < gap) return;
    this.run = 0;
    if (b.wet <= 0 || speed < 2) return;
    const { foam, tail } = this.spray;
    const aft = tail[0] - 1.9;
    this.wake.stamp(b.pos.x - fx * aft, b.pos.z - fz * aft, time, 5.5 + 3 * k, 1.9 * foam, 0.5 + 0.45 * Math.min(1, k), { vx: fx * speed * 0.1, vz: fz * speed * 0.1, grow: 1.3 * foam, long: 1.5 / Math.min(1, foam), turn: b.yaw });
    if (speed < 12 || b.pitch > 0.4) return;
    for (const s of [-1, 1]) {
      const [ox, oz] = [-fz * s, fx * s];
      const w = 3 * foam;
      this.wake.stamp(b.pos.x + fx * w + ox * w, b.pos.z + fz * w + oz * w, time, 4.4, 1.05 * (0.4 + 0.6 * Math.min(1, foam)), 0.34 * Math.min(1, k), { vx: ox * 8.5 * Math.min(1.2, k), vz: oz * 8.5 * Math.min(1.2, k), grow: 0.75, ridge: 0.85, long: 2.6, turn: b.yaw });
    }
  }

  /** The water a craft leaves behind when it jumps: a ring of foam and a short column under the stern. */
  public kick(b: Buoyancy, time: number): void {
    const { tail, size } = this.spray;
    const n = Math.round(170 * MORE);
    for (let i = 0; i < n; i += 1) {
      const w = Math.random() * 6.283;
      const out = rand(2, 9);
      const [x, z] = [b.pos.x + Math.sin(b.yaw) * tail[0] * 0.5, b.pos.z + Math.cos(b.yaw) * tail[0] * 0.5];
      this.fx.add(PUFF.drop, x, this.sea(x, z), z, b.vel.x * rand(0.3, 0.6) + Math.cos(w) * out, rand(3, 9), b.vel.z * rand(0.3, 0.6) + Math.sin(w) * out, rand(0.6, 1.2), bead() * (0.5 + 0.5 * size), WHITE);
      if (i % 12 === 0) this.fx.add(PUFF.mist, x, this.sea(x, z), z, b.vel.x * 0.5 + Math.cos(w) * out * 0.6, rand(2, 5), b.vel.z * 0.5 + Math.sin(w) * out * 0.6, rand(0.7, 1.2), rand(0.8, 1.6) * size, WHITE);
    }
    this.wake.ring(b.pos.x, b.pos.z, time, tail[0] * 1.4);
  }

  private land(b: Buoyancy, time: number, q: THREE.Quaternion): void {
    const hard = Math.min(1, b.slam / 14);
    const { cut, tail, size, much, foam } = this.spray;
    // The hull pushes the sea aside: a wall of water leaves both sides at once, low and wide, and breaks into drops.
    const [fx, fz] = [-Math.sin(b.yaw), -Math.cos(b.yaw)];
    const small = 0.4 + 0.6 * size;
    const walls = Math.round((10 + 16 * hard) * (0.4 + 0.6 * MORE));
    for (let i = 0; i < walls; i += 1) {
      const s = i % 2 ? 1 : -1;
      this.p.set(s * cut[3] * 0.96, 0, rand(cut[0] * 1.05, tail[0] * 0.9)).applyQuaternion(q).add(b.pos);
      const out = s * rand(7, 11 + 9 * hard) * small;
      this.fx.sheet(this.p.x, this.sea(this.p.x, this.p.z), this.p.z, b.vel.x * 0.88 - fz * out, rand(5, 7 + 6 * hard) * small, b.vel.z * 0.88 + fx * out, rand(0.6, 1.05), rand(1.8, 2.6 + 1.6 * hard) * small, fx * rand(1.8, 3) * size, fz * rand(1.8, 3) * size);
    }
    const n = Math.round((130 + 620 * hard) * MORE * much);
    for (let i = 0; i < n; i += 1) {
      const s = i % 2 ? 1 : -1;
      this.p.set(s * cut[3] * 0.96, 0, rand(cut[0] * 1.07, tail[0] * 0.88)).applyQuaternion(q).add(b.pos);
      const out = s * rand(5, 12 + 14 * hard) * small;
      const top = this.sea(this.p.x, this.p.z);
      this.fx.add(PUFF.drop, this.p.x, top, this.p.z, b.vel.x * rand(0.68, 0.96) - fz * out, rand(4, 8 + 9 * hard) * small, b.vel.z * rand(0.68, 0.96) + fx * out, rand(0.7, 1.5), bead() * 1.2 * small, WHITE);
      if (i % 14 === 0) this.fx.add(PUFF.mist, this.p.x, top, this.p.z, b.vel.x * 0.8 - fz * out * 0.7, rand(3, 5 + 4 * hard) * small, b.vel.z * 0.8 + fx * out * 0.7, rand(0.8, 1.5), rand(1.2, 2.4 + hard) * size, WHITE);
    }
    this.wake.stamp(b.pos.x, b.pos.z, time, 6, (4 + 3 * hard) * foam, 0.9, { grow: 2.4 * foam, long: 2, turn: b.yaw });
  }

  /** A fountain and a ring of foam, where a body of about this many metres goes in or comes out. */
  public splash(x: number, z: number, time: number, size: number, vx = 0, vz = 0): void {
    const y = this.sea(x, z);
    const n = Math.round(Math.min(130, 26 + size * 3.4) * MORE);
    for (let i = 0; i < n; i += 1) {
      const w = Math.random() * 6.283;
      const mid = Math.random() < 0.4;
      const r = size * (mid ? rand(0, 0.25) : rand(0.35, 0.6));
      const out = Math.sqrt(size) * (mid ? rand(0, 1.4) : rand(1.6, 5));
      this.fx.add(PUFF.spray, x + Math.cos(w) * r, y, z + Math.sin(w) * r, Math.cos(w) * out + vx * 0.5, Math.sqrt(size) * (mid ? rand(4, 9) : rand(1.6, 5.4)), Math.sin(w) * out + vz * 0.5, rand(1.2, 2.4), size * rand(0.1, 0.26) + 0.8, WHITE);
    }
    this.wake.ring(x, z, time, size);
  }

  /** The bow wave of something swimming at the surface. */
  public cut(dt: number, time: number, x: number, z: number, vx: number, vz: number, size: number): void {
    const speed = Math.hypot(vx, vz) || 1;
    const [fx, fz] = [vx / speed, vz / speed];
    const n = Math.floor(dt * 70 * MORE + Math.random());
    for (let i = 0; i < n; i += 1) {
      const s = Math.random() < 0.5 ? -1 : 1;
      const out = s * rand(3, 11);
      this.fx.add(PUFF.spray, x - fz * s * size * 0.2, this.sea(x, z) + 0.2, z + fx * s * size * 0.2, vx * 0.6 - fz * out, rand(3, 9), vz * 0.6 + fx * out, rand(0.6, 1.2), size * rand(0.1, 0.22) + 0.5, WHITE);
    }
    if (Math.random() > dt * 14) return;
    // Wide patches lie many deep on each other, so each is thinner.
    const thin = Math.min(1, 10 / size);
    this.wake.stamp(x, z, time, 5, size * 0.28, 0.7 * thin, { grow: size * 0.16, long: 2.2, turn: Math.atan2(-fx, -fz) });
    for (const s of [-1, 1]) this.wake.stamp(x - fz * s * size * 0.3, z + fx * s * size * 0.3, time, 4, size * 0.16, 0.3 * thin, { vx: -fz * s * 8, vz: fx * s * 8, ridge: 0.8, long: 3, turn: Math.atan2(-fx, -fz), grow: size * 0.08 });
  }

  /** Surf around something that stands in the water. */
  public ruffle(x: number, z: number, time: number, size: number, chance: number): void {
    if (Math.random() > chance) return;
    const w = Math.random() * 6.283;
    const [cx, cz] = [Math.cos(w), Math.sin(w)];
    const y = this.sea(x + cx * size, z + cz * size);
    for (let i = 0; i < 3; i += 1) this.fx.add(PUFF.spray, x + cx * size + rand(-4, 4), y, z + cz * size + rand(-4, 4), cx * rand(4, 16), rand(7, 21), cz * rand(4, 16), rand(1, 1.9), size * rand(0.05, 0.11) + 1, WHITE);
    this.wake.stamp(x + cx * size * 0.9, z + cz * size * 0.9, time, 4.5, size * 0.2, 0.42, { vx: cx * 5, vz: cz * 5, grow: size * 0.12, ridge: 0.5 });
  }
}
