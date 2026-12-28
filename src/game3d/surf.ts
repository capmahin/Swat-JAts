/** Broken water: the spray a hull throws, the splash of a landing, and the foam both leave behind. */
import * as THREE from "three";
import type { Buoyancy } from "./buoyancy";
import { detail } from "./detail";
import { PUFF, type Particles } from "./effects";
import type { Wake } from "./wake";

const rand = (a: number, b: number): number => a + Math.random() * (b - a);
const MORE = detail.phone ? 0.5 : 1;
const WHITE = "#ffffff";

export class Surf {
  private due = 0;
  private run = 0;
  private readonly p = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  private readonly last = new THREE.Vector3(1e9, 0, 0);

  constructor(private readonly fx: Particles, private readonly wake: Wake, private readonly sea: (x: number, z: number) => number) {}

  /** Water thrown up around a boat under way. `at` holds its position and attitude. */
  public hull(dt: number, time: number, b: Buoyancy, at: THREE.Object3D, burn: number): void {
    const speed = Math.max(0, b.speed);
    const [fx, fz] = [-Math.sin(b.yaw), -Math.cos(b.yaw)];
    const q = at.quaternion;
    const k = Math.min(1.5, speed / 62);
    if (b.wet > 0 && speed > 5) {
      this.due += dt * (60 + 260 * k) * k * MORE;
      for (; this.due >= 1; this.due -= 1) {
        // The bow cuts the water where the chine meets the surface, further aft the higher it rides.
        const s = Math.random() < 0.5 ? -1 : 1;
        const z = rand(-7.5, 1.5) + b.pitch * 14;
        const wide = z < -4 ? 1.7 : 2.4;
        this.p.set(s * wide, -0.4, z).applyQuaternion(q).add(b.pos);
        const top = this.sea(this.p.x, this.p.z);
        if (this.p.y > top + 0.9) continue;
        const out = s * rand(7, 17) * k;
        const up = rand(3.5, 9.5) * k * (Math.random() < 0.18 ? 1.6 : 1);
        const keep = rand(0.55, 0.85);
        this.fx.add(PUFF.spray, this.p.x, top + 0.15, this.p.z, b.vel.x * keep - fz * out, up, b.vel.z * keep + fx * out, rand(0.6, 1.2), rand(0.6, 1.7) * (0.7 + 0.5 * k), WHITE);
      }
      // The water jets throw a rooster tail.
      const n = dt * (30 + 90 * k + burn * 150) * k * MORE;
      for (let i = Math.floor(n + Math.random()); i > 0; i -= 1) {
        this.p.set(rand(-1.4, 1.4), 0, 11.4).applyQuaternion(q).add(b.pos);
        const top = this.sea(this.p.x, this.p.z);
        if (this.p.y > top + 1.6) continue;
        const keep = rand(0.35, 0.62) - burn * 0.12;
        this.fx.add(PUFF.spray, this.p.x, top, this.p.z, b.vel.x * keep + rand(-3, 3), rand(6, 13) * (0.55 + 0.5 * k) + burn * 5, b.vel.z * keep + rand(-3, 3), rand(0.8, 1.5), rand(0.8, 2) + burn, WHITE);
      }
    }
    // Drops stream off the hull while it flies.
    if (b.air > 0.05 && b.air < 1.1 && Math.random() < dt * 70 * MORE) {
      this.p.set(rand(-2.2, 2.2), -0.7, rand(-5, 10)).applyQuaternion(q).add(b.pos);
      this.fx.add(PUFF.spray, this.p.x, this.p.y, this.p.z, b.vel.x * 0.8 + rand(-1, 1), b.vel.y * 0.5 - 1, b.vel.z * 0.8 + rand(-1, 1), rand(0.5, 0.9), rand(0.5, 1.2), WHITE);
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
    this.wake.stamp(b.pos.x - fx * 9.5, b.pos.z - fz * 9.5, time, 5.5 + 3 * k, 1.9, 0.5 + 0.45 * Math.min(1, k), { vx: fx * speed * 0.1, vz: fz * speed * 0.1, grow: 1.3, long: 1.5, turn: b.yaw });
    if (speed < 12 || b.pitch > 0.4) return;
    for (const s of [-1, 1]) {
      const [ox, oz] = [-fz * s, fx * s];
      this.wake.stamp(b.pos.x + fx * 3 + ox * 3, b.pos.z + fz * 3 + oz * 3, time, 4.4, 1.05, 0.34 * Math.min(1, k), { vx: ox * 8.5 * Math.min(1.2, k), vz: oz * 8.5 * Math.min(1.2, k), grow: 0.75, ridge: 0.85, long: 2.6, turn: b.yaw });
    }
  }

  private land(b: Buoyancy, time: number, q: THREE.Quaternion): void {
    const hard = Math.min(1, b.slam / 14);
    const n = Math.round((24 + 90 * hard) * MORE);
    for (let i = 0; i < n; i += 1) {
      const s = i % 2 ? 1 : -1;
      this.p.set(s * 2.3, 0, rand(-8, 10)).applyQuaternion(q).add(b.pos);
      const out = s * rand(6, 12 + 16 * hard);
      this.fx.add(PUFF.spray, this.p.x, this.sea(this.p.x, this.p.z), this.p.z, b.vel.x * rand(0.55, 0.95) + Math.cos(b.yaw) * out, rand(4, 8 + 13 * hard), b.vel.z * rand(0.55, 0.95) - Math.sin(b.yaw) * out, rand(0.8, 1.6), rand(1.3, 3.2 + 1.8 * hard), WHITE);
    }
    this.wake.stamp(b.pos.x, b.pos.z, time, 6, 4 + 3 * hard, 0.9, { grow: 2.4, long: 2, turn: b.yaw });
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
