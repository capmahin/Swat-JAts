/** Where Team Battle is flown: a long island with a wall of mountains, open sea on both sides, and one pass to the south. */
import type { Point, Role } from "./rules";

export const CENTRE = { x: 3550, z: 8250 };
/** Jets are turned back beyond this distance from the centre. */
export const EDGE = 2700;
export const RING = 150;
/** A lies behind the highest peaks, B beside the pass. Both are equally far for both teams. */
export const RINGS: readonly [Point, Point] = [{ x: 4300, y: 270, z: 7000 }, { x: 4300, y: 270, z: 9500 }];
/** Where a team is when the fight begins, and the way it looks. */
export const GATES: Record<Role, Point & { yaw: number }> = {
  ember: { x: 1400, y: 360, z: 8250, yaw: -Math.PI / 2 },
  frost: { x: 5700, y: 360, z: 8250, yaw: Math.PI / 2 },
};
/** In the shop the teams fly towards their gate at this speed, in metres a second. */
export const PARADE = 60;
/** Places in the formation: to the right, up, ahead. The first one sees all others. */
const SLOTS: ReadonlyArray<readonly [number, number, number]> = [[0, 0, 0], [46, 4, 62], [-46, 4, 62], [92, 12, 118], [-92, 12, 118]];

/** A place in the formation, `gone` metres after it set off. */
export function slotAt(role: Role, slot: number, gone: number, out: Point): Point {
  const g = GATES[role];
  const [right, up, ahead] = SLOTS[slot % SLOTS.length];
  const on = gone + ahead - 900;
  const [dx, dz] = [-Math.sin(g.yaw), -Math.cos(g.yaw)];
  out.x = g.x + dx * on - dz * right;
  out.y = g.y + up;
  out.z = g.z + dz * on + dx * right;
  return out;
}

const X0 = -200;
const Z0 = 4700;
const CELL = 30;
const NX = 251;
const NZ = 238;

/** The heights of the arena, read once. Asking the land itself a thousand times a second would be too slow. */
export class Land {
  private readonly h = new Float32Array(NX * NZ);
  private row = 0;

  constructor(private readonly height: (x: number, z: number) => number) {}

  /** The heights as 16-bit numbers, in steps of 5 centimetres, for a server that has no land of its own. */
  public pack(): Uint16Array {
    return Uint16Array.from(this.h, (v) => Math.min(65535, Math.round(v * 20)));
  }

  public static unpack(data: ArrayBuffer): Land {
    const list = new Uint16Array(data);
    if (list.length !== NX * NZ) throw new Error("This is not the land of the arena");
    const land = new Land(() => 0);
    for (let i = 0; i < list.length; i += 1) land.h[i] = list[i] / 20;
    land.row = NZ;
    return land;
  }

  /** Reads some more rows. True when all are there. */
  public read(rows = NZ): boolean {
    for (const end = Math.min(NZ, this.row + rows); this.row < end; this.row += 1) {
      for (let i = 0; i < NX; i += 1) this.h[this.row * NX + i] = Math.max(0, this.height(X0 + i * CELL, Z0 + this.row * CELL));
    }
    return this.row >= NZ;
  }

  /** Ground or water, whichever is higher. */
  public at(x: number, z: number): number {
    const fx = Math.max(0, Math.min(NX - 1.001, (x - X0) / CELL));
    const fz = Math.max(0, Math.min(NZ - 1.001, (z - Z0) / CELL));
    const [i, j] = [Math.floor(fx), Math.floor(fz)];
    const [u, v, k] = [fx - i, fz - j, j * NX + i];
    return (this.h[k] * (1 - u) + this.h[k + 1] * u) * (1 - v) + (this.h[k + NX] * (1 - u) + this.h[k + NX + 1] * u) * v;
  }

  /** True when no mountain stands between two points. */
  public clear(a: Point, b: Point): boolean {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 45);
    for (let i = 1; i < n; i += 1) {
      const k = i / n;
      if (this.at(a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k) > a.y + (b.y - a.y) * k) return false;
    }
    return true;
  }
}
