/**
 * Procedural architecture. No building was modelled by hand: every lot along the road gets a seed,
 * and from it a plan – a brick walk-up with a fire escape, a stepped tower, a flat block with
 * balconies, a glass office, a shed, a filling station – is worked out down to cornices, water
 * tanks and signs. Streets are raised a hundred metres at a time as the rider comes near.
 */
import * as THREE from "three";
import { detail } from "./detail";
import { facade, SIGNS, signTone, WALL } from "./facade";
import { lit } from "./lights";
import type { Bump } from "./riding";
import { DECK, ROAD_Y, roadIndex, roadPlace, roadPoint, roadSlope, tint } from "./roads";
import { groundHeight } from "./terrain";
import { hash2, valueNoise } from "./textures";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const V3 = THREE.Vector3;
type V3 = THREE.Vector3;
const LONG = 100;
/** How many stretches are standing ahead and behind. */
const AHEAD = detail.phone ? 5 : 9;
/** Where houses begin, measured from the middle of the road, and height of the pavement. */
const FRONT = 15.6;
const KERB = ROAD_Y + 0.16;
/** Land this far from a street belongs to the town: no trees, no rocks. */
export const TOWN_WIDE = 84;

const smooth = (a: number, b: number, v: number): number => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How much of a town stands here, 0 to 1. The city of the ride lies on road 2. */
export function urban(k: number, z: number): number {
  if (k === 2 && z > 12200 && z < 16400) return smooth(13180, 13420, z) * smooth(15120, 14880, z);
  return smooth(0.6, 0.72, valueNoise(z / 1300 + k * 7.3, k * 3.1, 77));
}
/** True where the town has cleared the land. */
export const cleared = (x: number, z: number): boolean => {
  const { k, u } = roadPlace(x, z);
  return Math.abs(u) < TOWN_WIDE && urban(k, z) > 0.1;
};

const onLand = (k: number, z: number): boolean => {
  const p = roadPoint(k, z, 26, new V3());
  const q = roadPoint(k, z, -26, new V3());
  return groundHeight(p.x, p.z) > 9 && groundHeight(q.x, q.z) > 9;
};

/* ------------------------------ Bricklaying ----------------------------- */

interface Skin {
  front?: number;
  side?: number;
  back?: number;
  top?: number;
  color?: string;
  roof?: string;
  /** Second look of a wall: brick or plaster, across or along. */
  tone?: number;
}

/** Lays quads for one stretch of street. Every building has its own frame: along its front, up, and back from the street. */
class Mason {
  public readonly pos: number[] = [];
  public readonly nor: number[] = [];
  public readonly col: number[] = [];
  public readonly wall: number[] = [];
  public readonly idx: number[] = [];
  private readonly o = new V3();
  private readonly a = new V3(1, 0, 0);
  private readonly n = new V3(0, 0, 1);
  private readonly tones = new Map<string, THREE.Color>();
  public seed = 0;
  public readonly lamps: Array<{ at: V3; color: string; power: number; reach: number }> = [];
  public readonly walls: Block[] = [];

  constructor(private readonly ox: number, private readonly oz: number) {}

  public frame(at: V3, face: V3, seed: number): void {
    this.o.copy(at);
    this.n.copy(face);
    this.a.set(face.z, 0, -face.x);
    this.seed = seed;
  }

  public spot(a: number, y: number, d: number): V3 {
    return new V3(this.o.x + this.a.x * a - this.n.x * d, y, this.o.z + this.a.z * a - this.n.z * d);
  }

  /** One quad: corners as [along, up, back] in order round the edge, its way out in the same terms, and the wall coordinates of each corner. */
  public quad(c: ReadonlyArray<readonly [number, number, number]>, out: readonly [number, number, number], uv: ReadonlyArray<readonly [number, number]>, kind: number, color: string, tone = 0.3): void {
    const at = this.pos.length / 3;
    let tint3 = this.tones.get(color);
    if (!tint3) this.tones.set(color, (tint3 = new THREE.Color(color)));
    const [nx, ny, nz] = [this.a.x * out[0] - this.n.x * out[2], out[1], this.a.z * out[0] - this.n.z * out[2]];
    const l = Math.hypot(nx, ny, nz) || 1;
    c.forEach(([a, y, d], i) => {
      this.pos.push(this.o.x + this.a.x * a - this.n.x * d - this.ox, y, this.o.z + this.a.z * a - this.n.z * d - this.oz);
      this.nor.push(nx / l, ny / l, nz / l);
      this.col.push(tint3.r, tint3.g, tint3.b);
      this.wall.push(uv[i][0], uv[i][1], kind, this.seed + Math.max(0.06, Math.min(0.94, tone)));
    });
    const p = (i: number): V3 => new V3(this.pos[(at + i) * 3], this.pos[(at + i) * 3 + 1], this.pos[(at + i) * 3 + 2]);
    const turn = p(1).sub(p(0)).cross(p(2).sub(p(0)));
    const good = turn.x * nx + turn.y * ny + turn.z * nz > 0;
    this.idx.push(...(good ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map((i) => at + i));
  }

  public box(a0: number, a1: number, y0: number, y1: number, d0: number, d1: number, s: Skin = {}, from = y0): void {
    const { front = WALL.plain, color = "#8d8a84", tone = 0.3 } = s;
    const side = s.side ?? front;
    const back = s.back ?? side;
    const [w, h0, h1, e] = [a1 - a0, y0 - from, y1 - from, d1 - d0];
    this.quad([[a0, y0, d0], [a1, y0, d0], [a1, y1, d0], [a0, y1, d0]], [0, 0, -1], [[0, h0], [w, h0], [w, h1], [0, h1]], front, color, tone);
    if (back >= 0) this.quad([[a1, y0, d1], [a0, y0, d1], [a0, y1, d1], [a1, y1, d1]], [0, 0, 1], [[0, h0], [w, h0], [w, h1], [0, h1]], back, color, tone);
    this.quad([[a1, y0, d0], [a1, y0, d1], [a1, y1, d1], [a1, y1, d0]], [1, 0, 0], [[0, h0], [e, h0], [e, h1], [0, h1]], side, color, tone);
    this.quad([[a0, y0, d1], [a0, y0, d0], [a0, y1, d0], [a0, y1, d1]], [-1, 0, 0], [[0, h0], [e, h0], [e, h1], [0, h1]], side, color, tone);
    if ((s.top ?? 0) >= 0) this.quad([[a0, y1, d0], [a1, y1, d0], [a1, y1, d1], [a0, y1, d1]], [0, 1, 0], [[a0, d0], [a1, d0], [a1, d1], [a0, d1]], s.top ?? WALL.plain, s.roof ?? color, tone);
  }

  /** The underside of something that hangs over the street. */
  public under(a0: number, a1: number, y: number, d0: number, d1: number, color: string, kind: number = WALL.plain): void {
    this.quad([[a0, y, d0], [a1, y, d0], [a1, y, d1], [a0, y, d1]], [0, -1, 0], [[a0, d0], [a1, d0], [a1, d1], [a0, d1]], kind, color);
  }

  /** An upright drum, with a pointed lid if asked for. */
  public drum(a: number, d: number, r: number, y0: number, y1: number, lid: number, kind: number, color: string, sides = 9): void {
    for (let i = 0; i < sides; i += 1) {
      const [w0, w1] = [(i / sides) * Math.PI * 2, ((i + 1) / sides) * Math.PI * 2];
      const [c0, s0, c1, s1] = [Math.cos(w0) * r, Math.sin(w0) * r, Math.cos(w1) * r, Math.sin(w1) * r];
      const [m, q] = [Math.cos((w0 + w1) / 2), Math.sin((w0 + w1) / 2)];
      const [u0, u1] = [w0 * r, w1 * r];
      this.quad([[a + c0, y0, d + s0], [a + c1, y0, d + s1], [a + c1, y1, d + s1], [a + c0, y1, d + s0]], [m, 0, q], [[u0, y0], [u1, y0], [u1, y1], [u0, y1]], kind, color);
      this.quad([[a + c0, y1, d + s0], [a + c1, y1, d + s1], [a, y1 + lid, d], [a, y1 + lid, d]], [m * lid, r + 0.01, q * lid], [[u0, 0], [u1, 0], [u0, r], [u0, r]], kind, color);
    }
  }

  /** A neon sign flat on a wall, or sticking out over the pavement when `out` is set. */
  public sign(a: number, y: number, wide: number, i: number, d = 0, out = false): void {
    const high = wide / 4;
    const [cu, cv] = [(i % 2) * 0.5, 1 - (Math.floor(i / 2) + 1) / 8];
    const uv = [[cu + 0.004, cv + 0.004], [cu + 0.496, cv + 0.004], [cu + 0.496, cv + 0.121], [cu + 0.004, cv + 0.121]] as const;
    if (out) {
      const [d0, d1] = [d - 0.3 - wide, d - 0.3];
      this.quad([[a - 0.09, y, d1], [a - 0.09, y, d0], [a - 0.09, y + high, d0], [a - 0.09, y + high, d1]], [-1, 0, 0], uv, WALL.sign, "#ffffff");
      this.quad([[a + 0.09, y, d0], [a + 0.09, y, d1], [a + 0.09, y + high, d1], [a + 0.09, y + high, d0]], [1, 0, 0], uv, WALL.sign, "#ffffff");
      this.quad([[a - 0.09, y, d0], [a + 0.09, y, d0], [a + 0.09, y + high, d0], [a - 0.09, y + high, d0]], [0, 0, -1], [[0, 0], [1, 0], [1, 1], [0, 1]], WALL.plain, "#15171a");
      this.box(a - 0.05, a + 0.05, y + high * 0.5 - 0.05, y + high * 0.5 + 0.05, d1, d, { color: "#22252a" });
    } else {
      this.box(a - wide / 2 - 0.1, a + wide / 2 + 0.1, y - 0.1, y + high + 0.1, d - 0.2, d, { color: "#14161a", back: -1 });
      this.quad([[a - wide / 2, y, d - 0.22], [a + wide / 2, y, d - 0.22], [a + wide / 2, y + high, d - 0.22], [a - wide / 2, y + high, d - 0.22]], [0, 0, -1], uv, WALL.sign, "#ffffff");
    }
    this.lamps.push({ at: this.spot(a, y + high / 2, d - (out ? wide / 2 : 1.4)), color: signTone(i), power: 7 + wide * 1.6, reach: 15 + wide * 1.6 });
  }

  /** Something solid that a rider can run into. */
  public solid(a0: number, a1: number, d0: number, d1: number, top: number): void {
    const c = this.spot((a0 + a1) / 2, 0, (d0 + d1) / 2);
    this.walls.push({ x: c.x, z: c.z, ax: this.a.x, az: this.a.z, w: (a1 - a0) / 2, d: (d1 - d0) / 2, top });
  }

  public mesh(material: THREE.Material): THREE.Mesh | null {
    if (this.idx.length === 0) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute("aWall", new THREE.Float32BufferAttribute(this.wall, 4));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, material);
    m.position.set(this.ox, 0, this.oz);
    m.receiveShadow = true;
    return m;
  }
}

/* -------------------------------- Plans --------------------------------- */

const BRICKS = ["#a4664c", "#8a5140", "#b58462", "#7d5a4a", "#9a7460"];
const PLASTER = ["#a9a294", "#8f959a", "#b39d84", "#7e8a86", "#a38a86", "#6f7780"];
const AWNING = ["#8c1f22", "#1f4a3c", "#22406e", "#b07a1e", "#3a2c4a"];
const BASE = ROAD_Y - 2.4;
const pickOf = <T,>(list: readonly T[], v: number): T => list[Math.min(list.length - 1, Math.floor(v * list.length))];

/** Machines, tanks and masts on a flat roof. */
function crown(m: Mason, w: number, y: number, d0: number, d1: number, r: (i: number) => number): void {
  if (detail.phone && r(60) > 0.5) return;
  const mid = (d0 + d1) / 2;
  if (r(61) > 0.45) {
    const [a, d] = [w * (0.25 + r(62) * 0.5), mid + (r(63) - 0.5) * 3];
    for (const [x, z] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]]) m.box(a + x - 0.1, a + x + 0.1, y, y + 2.4, d + z - 0.1, d + z + 0.1, { color: "#3a322c" });
    m.drum(a, d, 1.75, y + 2.4, y + 5.4, 1.1, WALL.ramp, "#6d5138");
  }
  for (let i = 0; i < 3; i += 1) {
    if (r(64 + i) < 0.35) continue;
    const [a, d] = [2 + r(68 + i) * (w - 5), d0 + 2 + r(72 + i) * Math.max(1, d1 - d0 - 5)];
    m.box(a, a + 1.8, y, y + 1.3, d, d + 1.5, { front: WALL.sheet, color: "#8f9498", tone: 0.8 });
  }
  m.box(w * 0.62, w * 0.62 + 2.6, y, y + 2.5, mid + 0.6, mid + 3.4, { color: "#77716a" });
}

/** Shops along the pavement: windows, a door case, a blind of cloth and a name above. Returns their height. */
function shops(m: Mason, w: number, depth: number, color: string, r: (i: number) => number): number {
  const top = ROAD_Y + 4.7;
  m.box(0, w, BASE, top, 0, depth, { front: WALL.shop, side: WALL.brick, color, top: -1 }, KERB);
  m.box(-0.1, w + 0.1, top - 0.85, top + 0.12, -0.26, 0.3, { color: "#2a2c30", back: -1 });
  const bays = Math.floor(w / 4.2);
  for (let i = 0; i <= bays; i += 1) m.box(i * 4.2 - 0.18, i * 4.2 + 0.18, BASE, top - 0.8, -0.16, 0.1, { color, back: -1, top: -1 });
  if (r(20) > 0.3) {
    const cloth = pickOf(AWNING, r(21));
    const from = Math.floor(r(22) * Math.max(1, bays - 2));
    for (let i = from; i < Math.min(bays, from + 3); i += 1) {
      const [a0, a1, y] = [i * 4.2 + 0.25, i * 4.2 + 3.95, top - 1.0];
      m.quad([[a0, y - 0.75, -1.7], [a1, y - 0.75, -1.7], [a1, y, -0.2], [a0, y, -0.2]], [0, 1.4, -0.9], [[0, 0], [3.7, 0], [3.7, 1.6], [0, 1.6]], WALL.plain, cloth);
      m.quad([[a0, y - 1.0, -1.7], [a1, y - 1.0, -1.7], [a1, y - 0.75, -1.7], [a0, y - 0.75, -1.7]], [0, 0, -1], [[0, 0], [3.7, 0], [3.7, 0.3], [0, 0.3]], WALL.plain, cloth);
    }
  }
  m.sign(w * (0.3 + r(23) * 0.4), top + 0.35, Math.min(5.4, w * 0.4), Math.floor(r(24) * SIGNS.length));
  if (r(25) > 0.45) m.sign(r(26) > 0.5 ? 0.6 : w - 0.6, top + 1.6, 3.2, Math.floor(r(27) * SIGNS.length), 0, true);
  return top;
}

/** Three to six floors of brick over shops, with a cornice on brackets and often a fire escape. */
function walkup(m: Mason, w: number, depth: number, r: (i: number) => number): number {
  const brick = r(1) > 0.35;
  const color = brick ? pickOf(BRICKS, r(2)) : pickOf(PLASTER, r(2));
  const y0 = shops(m, w, depth, color, r);
  const floors = 2 + Math.floor(r(3) * 4);
  const top = y0 + floors * 3.4;
  m.box(0, w, y0, top, 0, depth, { front: WALL.windows, side: WALL.brick, back: WALL.windows, top: WALL.roof, roof: "#4a4642", color, tone: brick ? 0.8 : 0.2 });
  const trim = r(4) > 0.5 ? "#b9b0a0" : "#4b4d50";
  const cells = Math.floor(w / 3);
  // Sills and lintels stand out from the wall.
  if (!detail.phone) for (let f = 0; f < floors; f += 1) for (let i = 0; i < cells; i += 1) {
    const [a, y] = [i * 3, y0 + f * 3.4];
    m.box(a + 0.6, a + 2.4, y + 0.8, y + 0.93, -0.16, 0.02, { color: trim, back: -1 });
    m.box(a + 0.6, a + 2.4, y + 2.86, y + 3.06, -0.09, 0.02, { color: trim, back: -1 });
  }
  if (r(5) > 0.4) for (let i = 0; i <= cells; i += 2) m.box(i * 3 - 0.22, i * 3 + 0.22, y0, top, -0.14, 0.05, { front: brick ? WALL.brick : WALL.plain, color, back: -1, top: -1 });
  m.box(-0.35, w + 0.35, top, top + 0.55, -0.55, 0.3, { color: trim });
  m.under(-0.35, w + 0.35, top, -0.55, 0, trim);
  if (!detail.phone) for (let i = 0; i < w / 0.9; i += 1) m.box(i * 0.9 + 0.2, i * 0.9 + 0.5, top - 0.35, top, -0.42, 0.02, { color: trim, back: -1, top: -1 });
  for (const [a0, a1, d0, d1] of [[0, w, 0, 0.3], [0, w, depth - 0.3, depth], [0, 0.3, 0, depth], [w - 0.3, w, 0, depth]]) m.box(a0, a1, top, top + 1, d0, d1, { front: brick ? WALL.brick : WALL.plain, color });
  if (r(6) > 0.45) {
    const a = 3 * Math.floor(r(7) * Math.max(1, cells - 2));
    const iron = { color: "#1d1f22" };
    for (let f = 0; f < floors; f += 1) {
      const y = y0 + f * 3.4 + 0.45;
      m.box(a + 0.3, a + 5.7, y, y + 0.07, -1.35, 0, iron);
      m.under(a + 0.3, a + 5.7, y, -1.35, 0, "#1d1f22");
      m.box(a + 0.3, a + 5.7, y + 0.95, y + 1.01, -1.37, -1.31, iron);
      if (!detail.phone) for (let i = 0; i <= 9; i += 1) m.box(a + 0.3 + i * 0.59, a + 0.34 + i * 0.59, y, y + 0.98, -1.36, -1.32, iron);
      if (f > 0) {
        const [x0, x1] = f % 2 ? [a + 1.4, a + 4.6] : [a + 4.6, a + 1.4];
        for (const d of [-1.15, -0.55]) m.quad([[x0, y - 3.4, d], [x0, y - 3.2, d], [x1, y + 0.05, d], [x1, y - 0.15, d]], [0, 0, -1], [[0, 0], [0, 0.2], [4, 0.2], [4, 0]], WALL.plain, "#1d1f22");
        m.quad([[x0, y - 3.4, -1.15], [x0, y - 3.4, -0.55], [x1, y, -0.55], [x1, y, -1.15]], [x0 < x1 ? -1 : 1, 1, 0], [[0, 0], [0.6, 0], [0.6, 4], [0, 4]], WALL.plain, "#26292d");
      }
    }
  }
  crown(m, w, top, 0, depth, r);
  return top;
}

/** Stone piers that run through to a stepped top. */
function stepped(m: Mason, w: number, depth: number, r: (i: number) => number): number {
  const color = pickOf(["#b3a78f", "#a5a7a6", "#94887a", "#b89a80"], r(2));
  let y = shops(m, w, depth, color, r);
  let [a0, a1, d0, d1] = [0, w, 0, depth];
  const tiers = 2 + Math.floor(r(3) * 2);
  for (let t = 0; t < tiers; t += 1) {
    const top = y + (t === 0 ? 5 + Math.floor(r(4) * 4) : 3 + Math.floor(r(5 + t) * 3)) * 3.4;
    m.box(a0, a1, y, top, d0, d1, { front: WALL.windows, top: WALL.roof, roof: "#57534d", color, tone: 0.2 });
    for (let a = a0; a <= a1 + 0.01; a += 3) {
      const x = Math.min(a, a1);
      m.box(x - 0.24, x + 0.24, y, top + 1.3, d0 - 0.32, d0 + 0.1, { color });
      m.box(x - 0.24, x + 0.24, y, top + 1.3, d1 - 0.1, d1 + 0.32, { color });
    }
    for (let d = d0 + 3; d < d1; d += 3) for (const x of [a0, a1]) m.box(x - 0.3, x + 0.3, y, top + 0.9, d - 0.24, d + 0.24, { color });
    m.box(a0 - 0.05, a1 + 0.05, top, top + 0.8, d0 - 0.05, d0 + 0.3, { color });
    y = top;
    const cut = 3;
    if (a1 - a0 < 12 || d1 - d0 < 11) break;
    [a0, a1, d0, d1] = [a0 + cut, a1 - cut, d0 + cut, d1 - cut];
  }
  const mid = (a0 + a1) / 2;
  m.box(mid - 2, mid + 2, y, y + 3.2, (d0 + d1) / 2 - 2, (d0 + d1) / 2 + 2, { front: WALL.glow, color: pickOf(["#ff9a4a", "#ffd08a", "#6ad8ff"], r(12)), top: WALL.plain });
  m.box(mid - 0.12, mid + 0.12, y + 3.2, y + 11, (d0 + d1) / 2 - 0.12, (d0 + d1) / 2 + 0.12, { color: "#2b2e33" });
  return y;
}

/** Offices behind glass: a shaft or two of different height, fins, a line of light at the top and a mast. */
function office(m: Mason, w: number, depth: number, core: number, r: (i: number) => number): number {
  const color = pickOf(["#5b6a74", "#6c6258", "#4c5a5a", "#70757c"], r(2));
  const foot = shops(m, w, depth, "#6b6e72", r) + 3.6;
  m.box(0, w, foot - 3.6, foot, 0, depth, { front: WALL.glass, color, top: WALL.roof, roof: "#4c4e50", tone: 0.4 });
  const shaft = (a0: number, a1: number, d0: number, d1: number, floors: number, tone: number): number => {
    const top = foot + floors * 3.6;
    m.box(a0, a1, foot, top, d0, d1, { front: WALL.glass, color, tone, top: WALL.roof, roof: "#4c4e50" });
    if (tone > 0.5) for (let a = a0; a <= a1 + 0.01; a += 3.4) m.box(a - 0.09, a + 0.09, foot, top + 1.2, d0 - 0.45, d0, { color: "#c3c7ca", back: -1 });
    m.box(a0 - 0.12, a1 + 0.12, top, top + 0.35, d0 - 0.12, d1 + 0.12, { front: WALL.glow, color: pickOf(["#58d6ff", "#ffb36a", "#ff5a6e", "#c9d8ff"], r(9)), top: WALL.plain });
    return top;
  };
  const floors = 7 + Math.floor((r(3) * 0.6 + core * 0.4) * (detail.phone ? 18 : 26));
  const w0 = 1.7 * Math.floor((w * 0.62) / 1.7);
  const top = shaft(1, 1 + w0, 1.5, depth - 1, floors, r(4));
  if (w - w0 > 8) shaft(2 + w0, 2 + w0 + 1.7 * Math.floor((w - w0 - 3) / 1.7), 3, depth - 2, Math.floor(floors * (0.45 + r(5) * 0.3)), r(6));
  const [a, d] = [1 + w0 / 2, depth / 2];
  m.box(a - 3, a + 3, top + 0.35, top + 3.4, d - 2.5, d + 2.5, { front: WALL.sheet, color: "#5c6166", tone: 0.8 });
  m.box(a - 0.15, a + 0.15, top + 3.4, top + 15, d - 0.15, d + 0.15, { color: "#8d2a22" });
  m.box(a - 0.3, a + 0.3, top + 15, top + 15.6, d - 0.3, d + 0.3, { front: WALL.glow, color: "#ff2a1a", top: WALL.glow });
  return top;
}

/** A plain block of flats: a balcony for everyone. */
function flats(m: Mason, w: number, depth: number, r: (i: number) => number): number {
  const color = pickOf(PLASTER, r(2));
  const y0 = shops(m, w, depth, color, r);
  const floors = 5 + Math.floor(r(3) * 6);
  const top = y0 + floors * 3.4;
  m.box(0, w, y0, top, 0, depth, { front: WALL.windows, side: WALL.plain, back: WALL.windows, top: WALL.roof, roof: "#4e4b47", color, tone: 0.2 });
  const cells = Math.floor(w / 3);
  const rail = pickOf(["#7f3f34", "#3f5d68", "#6c6f52", "#494d55"], r(4));
  for (let f = 0; f < floors; f += 1) for (let i = r(5) > 0.5 ? 0 : 1; i < cells; i += 2) {
    const [a, y] = [i * 3 + 0.2, y0 + f * 3.4 + 0.3];
    m.box(a, a + 2.6, y, y + 0.16, -1.3, 0, { color: "#8e8c86", back: -1 });
    m.under(a, a + 2.6, y, -1.3, 0, "#77756f");
    m.box(a, a + 2.6, y + 0.16, y + 1.05, -1.32, -1.24, { front: r(6) > 0.5 ? WALL.sheet : WALL.plain, color: rail, tone: 0.2 });
  }
  m.box(0, w, top, top + 0.8, 0, 0.25, { color });
  crown(m, w, top, 0, depth, r);
  return top;
}

/** Steel shed with roller doors and a saw-toothed roof. */
function shed(m: Mason, w: number, depth: number, r: (i: number) => number): number {
  const color = pickOf(["#5f6f74", "#7a4a3a", "#6d6a4c", "#4a5560"], r(2));
  const top = ROAD_Y + 7 + r(3) * 2;
  m.box(0, w, BASE, top, 0, depth, { front: WALL.sheet, color, tone: 0.2, top: WALL.sheet, roof: "#5b5f63" });
  const doors = Math.max(1, Math.floor(w / 8));
  for (let i = 0; i < doors; i += 1) {
    const a = (w / doors) * (i + 0.5);
    m.box(a - 2.3, a + 2.3, BASE, ROAD_Y + 4.6, -0.1, 0.05, { front: WALL.sheet, color: pickOf(["#b8aa8e", "#3d6a80", "#8c2a22", "#a0a4a6"], r(10 + i)), tone: 0.8, back: -1 });
    m.box(a - 0.35, a + 0.35, ROAD_Y + 5.2, ROAD_Y + 5.4, -0.7, 0, { front: WALL.glow, color: "#ffd9a0" });
  }
  for (let a = 0; a + 4 <= w; a += 4) {
    m.quad([[a, top, 0], [a, top + 1.7, 0], [a, top + 1.7, depth], [a, top, depth]], [-1, 0, 0], [[0, 0], [0, 1.7], [depth, 1.7], [depth, 0]], WALL.glow, "#c98f4a");
    m.quad([[a, top + 1.7, 0], [a + 4, top, 0], [a + 4, top, depth], [a, top + 1.7, depth]], [1.7, 4, 0], [[0, 0], [4.3, 0], [4.3, depth], [0, depth]], WALL.sheet, "#5b5f63");
    m.quad([[a, top, 0], [a + 4, top, 0], [a, top + 1.7, 0], [a, top + 1.7, 0]], [0, 0, -1], [[0, 0], [4, 0], [0, 1.7], [0, 1.7]], WALL.sheet, color);
  }
  m.sign(w * 0.5, top - 1.75, Math.min(6, w * 0.45), r(20) > 0.5 ? 0 : r(21) > 0.5 ? 6 : 15);
  return top;
}

/** A filling station: roof on four posts, pumps, a lit shop and a tall sign. */
function fuel(m: Mason, w: number, depth: number, r: (i: number) => number): number {
  const c = pickOf(["#c8321f", "#1f6ac8", "#1f9a5a"], r(2));
  const y = ROAD_Y + 5.4;
  m.box(2, w - 2, y, y + 0.9, 1, 9.5, { front: WALL.plain, color: "#d9d6cc" });
  m.box(1.95, w - 1.95, y + 0.1, y + 0.5, 0.95, 9.55, { front: WALL.glow, color: c, top: -1 });
  m.under(2, w - 2, y, 1, 9.5, "#fff1d8", WALL.glow);
  for (const a of [4, w - 4]) for (const d of [3, 7.6]) {
    m.box(a - 0.22, a + 0.22, BASE, y, d - 0.22, d + 0.22, { color: "#c9c6bc" });
    m.solid(a - 0.22, a + 0.22, d - 0.22, d + 0.22, y);
  }
  for (const a of [w * 0.36, w * 0.64]) {
    m.box(a - 1.5, a + 1.5, BASE, ROAD_Y - 0.1, 4.6, 6, { color: "#8f8d86" });
    for (const x of [-0.7, 0.7]) {
      m.box(a + x - 0.35, a + x + 0.35, ROAD_Y - 0.1, ROAD_Y + 1.7, 5, 5.6, { color: c });
      m.box(a + x - 0.28, a + x + 0.28, ROAD_Y + 1.05, ROAD_Y + 1.45, 4.97, 5.63, { front: WALL.glow, color: "#bfe8ff", top: -1 });
    }
    m.solid(a - 1.2, a + 1.2, 4.9, 5.7, ROAD_Y + 1.7);
    m.lamps.push({ at: m.spot(a, y - 0.5, 5), color: "#ffe9c8", power: 30, reach: 20 });
  }
  m.box(3, w - 3, BASE, ROAD_Y + 3.9, 12, depth, { front: WALL.shop, side: WALL.plain, color: "#c4c0b4", top: WALL.roof }, ROAD_Y - 0.6);
  m.solid(3, w - 3, 12, depth, ROAD_Y + 4);
  m.sign(w / 2, ROAD_Y + 4.05, 5, 11, 12);
  m.box(0.3, 0.7, BASE, ROAD_Y + 9.4, 0.3, 0.7, { color: "#3a3d42" });
  m.sign(0.5, ROAD_Y + 7.6, 4.4, 5, 1.2, false);
  return y;
}

/* -------------------------------- Things -------------------------------- */

interface Block {
  x: number;
  z: number;
  /** Way along its front, and half its size along and across. */
  ax: number;
  az: number;
  w: number;
  d: number;
  top: number;
}

export interface Prop {
  kind: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  gone: boolean;
}

interface Ramp {
  x: number;
  z: number;
  /** The way it climbs. */
  dx: number;
  dz: number;
  long: number;
  half: number;
  high: number;
}

interface Stretch {
  mesh: THREE.Mesh | null;
  walls: Block[];
  props: Prop[];
  ramps: Ramp[];
  lamps: Mason["lamps"];
}

/** Height of the ramp's curve: gentle at the foot, steep at the lip. */
const rise = (t: number): number => t ** 1.35;

/** Loose things on the pavement that burst when hit: cone, bin, crate, barrier, hydrant. */
export const PROPS = [
  () => mergeGeometries([tint(new THREE.ConeGeometry(0.2, 0.62, 12, 1).translate(0, 0.35, 0), "#ff5a12"), tint(new THREE.CylinderGeometry(0.105, 0.13, 0.12, 12).translate(0, 0.42, 0), "#f2f0ea"), tint(new THREE.BoxGeometry(0.44, 0.05, 0.44).translate(0, 0.025, 0), "#1c1d20")]),
  () => mergeGeometries([tint(new THREE.CylinderGeometry(0.34, 0.29, 0.95, 14).translate(0, 0.48, 0), "#38503f"), tint(new THREE.TorusGeometry(0.33, 0.035, 6, 14).rotateX(Math.PI / 2).translate(0, 0.94, 0), "#9aa0a4"), tint(new THREE.CylinderGeometry(0.28, 0.3, 0.12, 14).translate(0, 1.0, 0), "#15181a")]),
  () => mergeGeometries([tint(new THREE.BoxGeometry(0.9, 0.9, 0.9).translate(0, 0.45, 0), "#8a6438"), ...[-0.4, 0.4].flatMap((x) => [-0.4, 0.4].map((z) => tint(new THREE.BoxGeometry(0.13, 0.94, 0.13).translate(x, 0.47, z), "#5d4122"))), ...[0.07, 0.85].map((y) => tint(new THREE.BoxGeometry(0.95, 0.12, 0.95).translate(0, y, 0), "#6d4d2a"))]),
  () => mergeGeometries([tint(new THREE.BoxGeometry(1.7, 0.3, 0.09).translate(0, 0.86, 0), "#ff6a1a"), ...[-0.6, 0, 0.6].map((x) => tint(new THREE.BoxGeometry(0.28, 0.31, 0.1).translate(x, 0.86, 0), "#f4f2ea")), ...[-0.65, 0.65].flatMap((x) => [tint(new THREE.BoxGeometry(0.07, 1.0, 0.07).translate(x, 0.5, 0), "#d8d5cc"), tint(new THREE.BoxGeometry(0.1, 0.06, 0.6).translate(x, 0.03, 0), "#d8d5cc")])]),
  () => mergeGeometries([tint(new THREE.CylinderGeometry(0.14, 0.17, 0.62, 12).translate(0, 0.31, 0), "#b3241a"), tint(new THREE.SphereGeometry(0.15, 12, 7, 0, 6.3, 0, 1.6).translate(0, 0.62, 0), "#b3241a"), tint(new THREE.CylinderGeometry(0.07, 0.07, 0.46, 9).rotateZ(Math.PI / 2).translate(0, 0.42, 0), "#d8b04a"), tint(new THREE.CylinderGeometry(0.21, 0.21, 0.06, 12).translate(0, 0.03, 0), "#8a1c14")]),
] as const;
const PROP_MAX = detail.phone ? 40 : 110;

export class Town {
  public readonly group = new THREE.Group();
  private readonly look: ReturnType<typeof facade>;
  private readonly stretches = new Map<number, Stretch>();
  private readonly things: THREE.InstancedMesh[];
  private readonly thingMat: THREE.MeshStandardMaterial;
  private road = 0;
  private stale = false;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly up = new V3(0, 1, 0);
  private readonly one = new V3(1, 1, 1);
  private readonly p = new V3();
  public on = false;

  constructor(shared: Record<string, THREE.IUniform>, brick: THREE.Texture) {
    this.look = facade(shared, brick);
    this.thingMat = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05 }));
    this.things = PROPS.map((make) => {
      const o = new THREE.InstancedMesh(make(), this.thingMat, PROP_MAX);
      o.count = 0;
      o.frustumCulled = false;
      o.castShadow = !detail.phone;
      o.receiveShadow = true;
      this.group.add(o);
      return o;
    });
    this.group.visible = false;
  }

  /** Raises what comes near and takes down what lies behind. Up to `many` stretches at a time. */
  public update(x: number, z: number, many: number): void {
    const k = roadIndex(x);
    if (k !== this.road) {
      this.clear();
      this.road = k;
    }
    const c = Math.floor(z / LONG);
    for (const [i, s] of this.stretches) if (Math.abs(i - c) > AHEAD + 1) {
      if (s.mesh) {
        this.group.remove(s.mesh);
        s.mesh.geometry.dispose();
      }
      this.stretches.delete(i);
      this.stale = true;
    }
    for (let n = 0; n <= AHEAD && many > 0; n += 1) for (const i of n ? [c - n, c + n] : [c]) {
      if (many <= 0 || this.stretches.has(i)) continue;
      const s = this.raise(k, i);
      this.stretches.set(i, s);
      if (s.mesh) this.group.add(s.mesh);
      this.stale = true;
      many -= 1;
    }
    if (this.stale) this.lay(x, z);
  }

  /** A scrap of wall, only to get its shader ready. */
  public sample(): THREE.Mesh {
    const g = new THREE.PlaneGeometry(1, 1);
    g.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(12).fill(1), 3));
    g.setAttribute("aWall", new THREE.Float32BufferAttribute(new Float32Array(16), 4));
    const m = new THREE.Mesh(g, this.look.material);
    m.receiveShadow = true;
    m.frustumCulled = false;
    return m;
  }

  public get ready(): boolean {
    return this.stretches.size >= AHEAD;
  }

  /** Puts the loose things in place, nearest first. */
  private lay(x: number, z: number): void {
    this.stale = false;
    const n = this.things.map(() => 0);
    const near = [...this.stretches.entries()].sort((a, b) => Math.abs(a[0] * LONG + 50 - z) - Math.abs(b[0] * LONG + 50 - z));
    for (const [, s] of near) for (const p of s.props) {
      if (p.gone || n[p.kind] >= PROP_MAX) continue;
      this.m.compose(this.p.set(p.x, p.y, p.z), this.q.setFromAxisAngle(this.up, p.yaw), this.one);
      this.things[p.kind].setMatrixAt(n[p.kind]++, this.m);
    }
    this.things.forEach((o, i) => {
      o.count = n[i];
      o.instanceMatrix.needsUpdate = true;
    });
    void x;
  }

  private raise(k: number, i: number): Stretch {
    const z0 = i * LONG;
    const mid = roadPoint(k, z0 + LONG / 2, 0, new V3());
    const m = new Mason(mid.x, mid.z);
    const props: Prop[] = [];
    const ramps: Ramp[] = [];
    const land = [0, 1, 2, 3, 4].map((n) => onLand(k, z0 + n * 25));
    const seed0 = Math.imul(k + 11, 7349) ^ i;
    const at = new V3();
    const face = new V3();
    const town = urban(k, z0 + LONG / 2);
    if (land.some(Boolean)) this.verge(m, k, z0, land);
    for (const side of [1, -1] as const) {
      let z = z0 + 1;
      for (let n = 0; n < 9 && z < z0 + LONG - 9; n += 1) {
        const r = (j: number): number => hash2(seed0 * 3 + n * 97 + j, side + 5, 913);
        const core = urban(k, z);
        const station = town < 0.05 && side > 0 && n === 0 && Math.abs(i) % 11 === 4;
        if (!station && core < 0.25) {
          z += 14;
          continue;
        }
        let w = station ? 27 : pickOf([12, 15, 18, 21, 24, 27], r(0));
        const left = z0 + LONG - z;
        if (w > left) w = Math.max(9, 3 * Math.floor(left / 3));
        const here = z + w / 2;
        z += w + (r(41) > 0.68 ? 9 : 0.05);
        if (!onLand(k, here)) continue;
        const depth = 12 + Math.floor(r(42) * 4) * 3;
        const s = roadSlope(k, here);
        const l = 1 / Math.hypot(1, s);
        // Its front looks at the road; its corner stands half its width to the left.
        face.set(-side * l, 0, side * s * l);
        const gap = station ? 1 : r(43) > 0.8 ? 3 : 0;
        roadPoint(k, here, side * (FRONT + gap), at);
        at.x -= face.z * (w / 2);
        at.z += face.x * (w / 2);
        m.frame(at, face, 1 + ((seed0 * 13 + n * 7 + (side > 0 ? 3 : 0)) & 1023));
        const style = r(44);
        let top: number;
        if (station) top = fuel(m, w, 22, r);
        else {
          if (core > 0.8 && w > 14 && style > 0.62) top = office(m, w, depth + 4, core, r);
          else if (core > 0.6 && w > 11 && style > 0.42) top = stepped(m, w, depth + 3, r);
          else if (style > 0.28) top = walkup(m, w, depth, r);
          else if (style > 0.12) top = flats(m, w, depth, r);
          else top = shed(m, w, depth, r);
          m.solid(0, w, 0, depth + 4, top);
        }
        // Behind the first row stands a second one, seen only over the roofs.
        if (core > 0.7 && r(45) > 0.45 && w > 14) {
          const b = (j: number): number => hash2(seed0 * 5 + n * 31 + j, side + 9, 917);
          roadPoint(k, here, side * (FRONT + 36), at);
          at.x -= face.z * (w / 2);
          at.z += face.x * (w / 2);
          m.frame(at, face, 1 + ((seed0 * 17 + n * 5) & 1023));
          const [color, high] = [pickOf(PLASTER, b(1)), ROAD_Y + 26 + b(2) * 46 * core];
          m.box(0, w, ROAD_Y - 14, high, 0, 18, { front: b(3) > 0.5 ? WALL.glass : WALL.windows, color, top: WALL.roof, roof: "#4a4a4a", tone: b(4) });
          m.box(-0.1, w + 0.1, high, high + 0.5, -0.1, 18.1, { front: b(5) > 0.6 ? WALL.glow : WALL.plain, color: b(5) > 0.8 ? "#ff8a4a" : b(5) > 0.6 ? "#7ad4ff" : color });
          m.solid(0, w, 0, 18, high);
        }
      }
      // What stands about on the pavement.
      for (let n = 0; n < (town > 0.3 ? 9 : 2); n += 1) {
        const r = (j: number): number => hash2(seed0 * 7 + n * 53 + j, side + 21, 919);
        const zz = z0 + r(0) * LONG;
        if (!onLand(k, zz) || (town <= 0.3 && r(1) > 0.4)) continue;
        const u = side * (town > 0.3 ? DECK + 0.9 + r(2) * 3.2 : DECK - 0.7);
        roadPoint(k, zz, u, at);
        const kind = town > 0.3 ? pickOf([1, 2, 1, 4, 0, 2, 3], r(3)) : 0;
        const y = Math.abs(u) < DECK ? ROAD_Y : KERB;
        props.push({ kind, x: at.x, y, z: at.z, yaw: kind === 3 ? Math.atan(roadSlope(k, zz)) + (r(4) - 0.5) * 0.5 : r(4) * 6.28, gone: false });
        if (kind === 2) for (const [dx, dy, dz] of [[1.0, 0, 0.1], [0.45, 0.95, 0.05]]) props.push({ kind, x: at.x + dz, y: y + dy, z: at.z + dx, yaw: r(5) * 0.4, gone: false });
      }
    }
    // A ramp on the hard shoulder, for whoever comes along on that side.
    if (land[2] && hash2(seed0, 4, 921) < 0.2) this.ramp(m, k, z0 + LONG / 2, hash2(seed0, 5, 921) > 0.5 ? 1 : -1, props, ramps);
    return { mesh: m.mesh(this.look.material), walls: m.walls, props, ramps, lamps: m.lamps };
  }

  /** Pavement with a kerb in town; elsewhere gravel that runs out into the land. */
  private verge(m: Mason, k: number, z0: number, land: boolean[]): void {
    const [p, q] = [new V3(), new V3()];
    const step = 12.5;
    m.seed = 3;
    m.frame(new V3(), new V3(0, 0, 1), 3);
    for (const side of [1, -1]) for (let i = 0; i < LONG / step; i += 1) {
      if (!land[Math.round((i * step) / 25)] || !land[Math.min(4, Math.round(((i + 1) * step) / 25))]) continue;
      const [za, zb] = [z0 + i * step, z0 + (i + 1) * step];
      const paved = urban(k, za + step / 2) > 0.25;
      const at = (z: number, u: number, y: number): [number, number, number] => {
        roadPoint(k, z, u * side, p);
        return [p.x, y, -p.z];
      };
      const low = (z: number): number => {
        roadPoint(k, z, 15.5 * side, q);
        return Math.min(ROAD_Y - 0.1, groundHeight(q.x, q.z)) - 0.25;
      };
      const [y, w] = paved ? [KERB, FRONT + 0.3] : [ROAD_Y - 0.02, 15.5];
      const ends = paved ? [KERB, KERB] : [low(za), low(zb)];
      const kind = paved ? WALL.paving : WALL.roof;
      const tone = paved ? "#8d8b86" : "#6f675b";
      m.quad([at(za, DECK, y), at(za, w, ends[0]), at(zb, w, ends[1]), at(zb, DECK, y)], [0, 1, 0], [[0, za % 60], [w - DECK, za % 60], [w - DECK, (za % 60) + step], [0, (za % 60) + step]], kind, tone);
      if (paved) {
        const s = roadSlope(k, za);
        m.quad([at(za, DECK, ROAD_Y - 0.1), at(zb, DECK, ROAD_Y - 0.1), at(zb, DECK, y), at(za, DECK, y)], [-side, 0, -side * s], [[0, 0], [step, 0], [step, 0.26], [0, 0.26]], WALL.plain, "#b8b5ac");
        // Its outer edge drops to the ground where no house stands.
        m.quad([at(za, w, BASE), at(zb, w, BASE), at(zb, w, y), at(za, w, y)], [side, 0, side * s], [[0, 0], [step, 0], [step, 2.6], [0, 2.6]], WALL.plain, "#7d7a74");
      }
    }
  }

  private ramp(m: Mason, k: number, z: number, side: 1 | -1, props: Prop[], ramps: Ramp[]): void {
    const [long, half, high] = [8.5, 1.35, 1.9];
    const u = side * 8.85;
    const p = roadPoint(k, z, u, new V3());
    const s = roadSlope(k, z);
    const l = 1 / Math.hypot(1, s);
    // On the right-hand side of someone heading for -z the ramp climbs that way.
    const [dx, dz] = [-side * s * l, -side * l];
    ramps.push({ x: p.x, z: p.z, dx, dz, long, half, high });
    m.frame(p, new V3(-dx, 0, -dz), 40);
    const N = 6;
    for (let i = 0; i < N; i += 1) {
      const [t0, t1] = [i / N, (i + 1) / N];
      const [y0, y1] = [ROAD_Y + 0.02 + rise(t0) * high, ROAD_Y + 0.02 + rise(t1) * high];
      const [d0, d1] = [t0 * long, t1 * long];
      m.quad([[-half, y0, d0], [half, y0, d0], [half, y1, d1], [-half, y1, d1]], [0, long, -(y1 - y0) * N], [[0, d0], [half * 2, d0], [half * 2, d1], [0, d1]], WALL.ramp, "#b98d55");
      for (const x of [-half, half]) m.quad([[x, ROAD_Y, d0], [x, ROAD_Y, d1], [x, y1, d1], [x, y0, d0]], [Math.sign(x), 0, 0], [[d0, 0], [d1, 0], [d1, y1 - ROAD_Y], [d0, y0 - ROAD_Y]], WALL.ramp, "#ffffff", 0.9);
    }
    m.box(-half, half, ROAD_Y, ROAD_Y + high, long - 0.12, long, { front: WALL.ramp, color: "#ffffff", tone: 0.9 });
    m.box(-half - 0.06, -half + 0.02, ROAD_Y + high, ROAD_Y + high + 0.08, long - 0.5, long, { front: WALL.glow, color: "#ff8a2a" });
    m.box(half - 0.02, half + 0.06, ROAD_Y + high, ROAD_Y + high + 0.08, long - 0.5, long, { front: WALL.glow, color: "#ff8a2a" });
    for (const [a, d] of [[-1.9, -1], [1.7, -1], [-1.9, 6]]) {
      const q = m.spot(a, ROAD_Y, d);
      if (Math.abs(roadPlace(q.x, q.z).u) < DECK - 0.3) props.push({ kind: 0, x: q.x, y: ROAD_Y, z: q.z, yaw: 0, gone: false });
    }
  }

  private *near(z: number): Generator<Stretch> {
    const c = Math.floor(z / LONG);
    for (const i of [c, c - 1, c + 1]) {
      const s = this.stretches.get(i);
      if (s) yield s;
    }
  }

  /** Height of ramps and pavement; null where there are none. */
  public over(x: number, z: number): number | null {
    if (!this.on) return null;
    const { k, u } = roadPlace(x, z);
    const a = Math.abs(u);
    if (a > FRONT + 0.4) return null;
    for (const s of this.near(z)) for (const r of s.ramps) {
      const [px, pz] = [x - r.x, z - r.z];
      const t = (px * r.dx + pz * r.dz) / r.long;
      if (t < 0 || t > 1 || Math.abs(px * r.dz - pz * r.dx) > r.half + 0.1) continue;
      return ROAD_Y + 0.02 + rise(t) * r.high;
    }
    return a > DECK && urban(k, z) > 0.25 && this.stretches.size > 0 && groundHeight(x, z) > 9 ? KERB : null;
  }

  /** The next ramp ahead on this side of the road, for a rider who wants to jump. */
  public nextRamp(z: number, way: number, far: number): V3 | null {
    let best: V3 | null = null;
    let near = far;
    for (const s of this.stretches.values()) for (const r of s.ramps) {
      const d = (r.z - z) * way;
      if (r.dz * way > 0 && d > 0 && d < near) [best, near] = [new V3(r.x, ROAD_Y, r.z), d];
    }
    return best;
  }

  public touch(x: number, z: number, y: number, r: number): Bump | null {
    if (!this.on) return null;
    for (const s of this.near(z)) for (const b of s.walls) {
      if (y > b.top - 0.4) continue;
      const [px, pz] = [x - b.x, z - b.z];
      const a = px * b.ax + pz * b.az;
      // Across the front: (-az, ax).
      const d = -px * b.az + pz * b.ax;
      const [ia, id] = [b.w + r - Math.abs(a), b.d + r - Math.abs(d)];
      if (ia <= 0 || id <= 0) continue;
      if (ia < id) return { nx: Math.sign(a) * b.ax, nz: Math.sign(a) * b.az, deep: ia, kind: "wall", vx: 0, vz: 0 };
      return { nx: -Math.sign(d) * b.az, nz: Math.sign(d) * b.ax, deep: id, kind: "wall", vx: 0, vz: 0 };
    }
    return null;
  }

  /** Is this point inside a building? For shots. */
  public inside(p: V3): boolean {
    return this.on && this.touch(p.x, p.z, p.y, 0) !== null;
  }

  /** Every loose thing within reach is taken off the pavement and handed over in pieces to whoever hit it. */
  public smash(p: V3, r: number, hit: (what: Prop) => void): void {
    if (!this.on) return;
    for (const s of this.near(p.z)) for (const t of s.props) {
      if (t.gone || Math.abs(t.x - p.x) > r + 0.8 || Math.abs(t.z - p.z) > r + 0.8 || Math.abs(t.y - p.y) > r + 1.2) continue;
      if (Math.hypot(t.x - p.x, t.z - p.z) > r + (t.kind === 3 ? 0.7 : t.kind === 2 ? 0.55 : 0.3)) continue;
      t.gone = true;
      this.stale = true;
      hit(t);
    }
  }

  /** The signs closest to the eye, for the moving lights. */
  public shine(eye: V3, show: (at: V3, color: string, power: number, reach: number) => void): void {
    for (const [i, s] of this.stretches) if (Math.abs(i * LONG + 50 - eye.z) < 170) for (const l of s.lamps) show(l.at, l.color, l.power, l.reach);
  }

  /** Far streets would hardly show in a mirror. */
  public far(eye: V3, much: number): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    for (const [i, s] of this.stretches) if (s.mesh && Math.abs(i * LONG + 50 - eye.z) > much) out.push(s.mesh);
    // Bins and boxes are too small for the little mirror of a phone.
    if (detail.phone) out.push(...this.things);
    return out;
  }

  public clear(): void {
    for (const s of this.stretches.values()) if (s.mesh) {
      this.group.remove(s.mesh);
      s.mesh.geometry.dispose();
    }
    this.stretches.clear();
    for (const o of this.things) o.count = 0;
  }

  public dispose(): void {
    this.clear();
    for (const o of this.things) {
      o.geometry.dispose();
      o.dispose();
    }
    this.thingMat.dispose();
    this.look.dispose();
  }
}
