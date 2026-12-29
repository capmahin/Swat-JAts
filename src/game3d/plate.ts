/**
 * Hard surfaces: the way real machines are put together. Panels are cut from an outline, bent over
 * the shape below them, given a thickness and a rolled edge that catches the light, and held by
 * screws. Everything else is turned, drilled, wound or welded: tyres, rims, discs, springs, chains.
 */
import * as THREE from "three";
import { detail } from "./detail";
import type { Cage } from "./subdivide";

export type P = readonly [number, number, number];
export type G = THREE.BufferGeometry;
type Q = readonly [z: number, y: number];

const V3 = THREE.Vector3;
const fine = !detail.phone;

/** What a machined part is made of. The shader keeps a colour, a roughness and a metalness for each. */
export const KIND = { black: 0, alu: 1, chrome: 2, titan: 3, rubber: 4, frame: 5, gold: 6, carbon: 7, disc: 8, red: 9, seat: 10, dull: 11 } as const;
export type Kind = (typeof KIND)[keyof typeof KIND];
export const KINDS = 12;

/** Many parts in one mesh, and which triangles belong to each piece. */
export interface Welded {
  geo: G;
  ranges: Map<number, [start: number, count: number]>;
}
export interface Made {
  metal: Welded | null;
  skin: Welded | null;
  boxes: THREE.Box3[];
}

const volume = (parts: G[]): number => {
  let v = 0;
  const [a, b, c] = [new V3(), new V3(), new V3()];
  for (const g of parts) {
    const [p, ix] = [g.getAttribute("position"), g.index];
    if (!p || !ix) continue;
    for (let i = 0; i < ix.count; i += 3) v += a.fromBufferAttribute(p, ix.getX(i)).dot(b.fromBufferAttribute(p, ix.getX(i + 1)).cross(c.fromBufferAttribute(p, ix.getX(i + 2))));
  }
  return v;
};
/** Turns a surface that came out inside out the right way round. */
const invert = (g: G): void => {
  const [ix, n] = [g.index, g.getAttribute("normal")];
  if (!ix || !n) return;
  for (let i = 0; i < ix.count; i += 3) {
    const k = ix.getX(i);
    ix.setX(i, ix.getX(i + 1));
    ix.setX(i + 1, k);
  }
  for (let i = 0; i < n.count; i += 1) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
};

/** Collects parts. Each belongs to one piece: pieces fly in one after another in the menu, and fall apart in a crash. */
export class Kit {
  private readonly metal: Array<{ g: G; kind: number; piece: number; fly: P }> = [];
  private readonly skin: Array<{ g: G; piece: number; fly: P }> = [];
  private piece = 0;
  private fly: P = [0, 0, 0];
  /** Middle and half size of every piece, for its fall. */
  public readonly boxes: THREE.Box3[] = [];

  /** Everything added from here on belongs to the next piece, which comes in from `fly`. */
  public part(fly: P = [0, 0, 0]): this {
    this.piece = this.boxes.length;
    this.fly = fly;
    this.boxes.push(new THREE.Box3());
    return this;
  }

  private note(g: G): void {
    g.computeBoundingBox();
    if (this.boxes.length === 0) this.part();
    this.boxes[this.piece].union(g.boundingBox!);
  }

  public add(kind: Kind, ...list: Array<G | G[]>): this {
    for (const g of list.flat()) {
      this.note(g);
      this.metal.push({ g, kind, piece: this.piece, fly: this.fly });
    }
    return this;
  }

  /** Painted bodywork: panels, or parts bent from a cage. */
  public paint(...list: Array<G | G[]>): this {
    for (const g of list.flat()) {
      if (!g.getAttribute("position")) continue;
      this.note(g);
      this.skin.push({ g, piece: this.piece, fly: this.fly });
    }
    return this;
  }

  /** Adds the parts of a cage: the first list goes to the paint, all others to a kind of metal. */
  public cage(c: Cage, kinds: ReadonlyArray<Kind | -1>, rounds = fine ? 2 : 1, angle = 42): this {
    const parts = c.build(rounds, kinds.length, angle);
    if (volume(parts) < 0) parts.forEach(invert);
    parts.forEach((g, i) => {
      if (!g.getAttribute("position")) return;
      if (kinds[i] === -1) this.paint(g);
      else this.add(kinds[i] as Kind, g);
    });
    return this;
  }

  private static weld(list: ReadonlyArray<{ g: G; piece: number; fly: P; kind?: number }>): Welded {
    let [n, m] = [0, 0];
    for (const { g } of list) {
      n += g.getAttribute("position").count;
      m += g.index ? g.index.count : g.getAttribute("position").count;
    }
    const [pos, nor, fly, tag] = [new Float32Array(n * 3), new Float32Array(n * 3), new Float32Array(n * 3), new Float32Array(n * 2)];
    const index = n > 65535 ? new Uint32Array(m) : new Uint16Array(m);
    const ranges = new Map<number, [number, number]>();
    let [at, k] = [0, 0];
    for (const { g, piece, fly: f, kind = 0 } of list) {
      const [p, q] = [g.getAttribute("position"), g.getAttribute("normal")];
      for (let i = 0, j = at * 3, t = at * 2; i < p.count; i += 1, j += 3, t += 2) {
        [pos[j], pos[j + 1], pos[j + 2]] = [p.getX(i), p.getY(i), p.getZ(i)];
        [nor[j], nor[j + 1], nor[j + 2]] = [q.getX(i), q.getY(i), q.getZ(i)];
        [fly[j], fly[j + 1], fly[j + 2]] = f;
        [tag[t], tag[t + 1]] = [piece, kind];
      }
      const ix = g.index;
      const c = ix ? ix.count : p.count;
      const r = ranges.get(piece);
      if (r) r[1] += c;
      else ranges.set(piece, [k, c]);
      for (let i = 0; i < c; i += 1) index[k++] = at + (ix ? ix.getX(i) : i);
      at += p.count;
      g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    out.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    out.setAttribute("aFly", new THREE.BufferAttribute(fly, 3));
    out.setAttribute("aTag", new THREE.BufferAttribute(tag, 2));
    out.setIndex(new THREE.BufferAttribute(index, 1));
    out.computeBoundingSphere();
    return { geo: out, ranges };
  }

  public build(): Made {
    return { metal: this.metal.length > 0 ? Kit.weld(this.metal) : null, skin: this.skin.length > 0 ? Kit.weld(this.skin) : null, boxes: this.boxes };
  }
}

/* ---------------------------------- panels --------------------------------- */

/** Value from a table of [at, value] rows, eased between them. */
export const curve = (rows: ReadonlyArray<readonly [number, number]>) => (t: number): number => {
  if (t <= rows[0][0]) return rows[0][1];
  for (let i = 1; i < rows.length; i += 1) {
    const [a, b] = [rows[i - 1], rows[i]];
    if (t > b[0]) continue;
    const k = (t - a[0]) / (b[0] - a[0]);
    return a[1] + (b[1] - a[1]) * k * k * (3 - 2 * k);
  }
  return rows[rows.length - 1][1];
};

export interface Sheet {
  /** Corners in the side view, z then y, in order. A third number is the radius the corner is rounded with. */
  outline: ReadonlyArray<readonly [z: number, y: number, r?: number]>;
  /** How far the surface lies from the middle of the machine at a place in the side view. */
  over: (z: number, y: number) => number;
  /** Width of the rolled edge, and how thick the sheet looks. */
  roll?: number;
  thick?: number;
  /** Screws, in the side view. */
  screws?: readonly Q[];
}

function rounded(list: Sheet["outline"]): Q[] {
  const out: Q[] = [];
  const n = list.length;
  for (let i = 0; i < n; i += 1) {
    const [p, a, q] = [list[(i + n - 1) % n], list[i], list[(i + 1) % n]];
    const [ux, uy, vx, vy] = [p[0] - a[0], p[1] - a[1], q[0] - a[0], q[1] - a[1]];
    const [lu, lv] = [Math.hypot(ux, uy), Math.hypot(vx, vy)];
    const r = Math.min(a[2] ?? 0.05, lu * 0.48, lv * 0.48);
    const [s, e]: [Q, Q] = [[a[0] + (ux / lu) * r, a[1] + (uy / lu) * r], [a[0] + (vx / lv) * r, a[1] + (vy / lv) * r]];
    const steps = fine ? 4 : 2;
    for (let k = 0; k <= steps; k += 1) {
      const t = k / steps;
      const w = 1 - t;
      out.push([w * w * s[0] + 2 * w * t * a[0] + t * t * e[0], w * w * s[1] + 2 * w * t * a[1] + t * t * e[1]]);
    }
  }
  // Long edges need points of their own, or they would cut across the curve below them.
  const fineLine: Q[] = [];
  const most = fine ? 0.16 : 0.34;
  out.forEach((a, i) => {
    const b = out[(i + 1) % out.length];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1e-4) return;
    const k = Math.max(1, Math.ceil(l / most));
    for (let j = 0; j < k; j += 1) fineLine.push([a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k]);
  });
  return fineLine;
}

/** One panel on the right side (`side` 1) or its mirror image on the left (-1). */
export function panel(o: Sheet, side: 1 | -1 = 1): G {
  const line = rounded(o.outline);
  const n = line.length;
  const area = line.reduce((s, a, i) => s + a[0] * line[(i + 1) % n][1] - line[(i + 1) % n][0] * a[1], 0);
  if (area < 0) line.reverse();
  const roll = o.roll ?? 0.035;
  const thick = o.thick ?? 0.09;
  const [cz, cy] = [line.reduce((s, p) => s + p[0], 0) / n, line.reduce((s, p) => s + p[1], 0) / n];
  /** Outward direction in the side view at every point of the edge. */
  const out = line.map((_, i): Q => {
    const [a, b] = [line[(i + n - 1) % n], line[(i + 1) % n]];
    const [dz, dy] = [b[0] - a[0], b[1] - a[1]];
    const l = Math.hypot(dz, dy) || 1;
    return [dy / l, -dz / l];
  });
  const pos: number[] = [];
  const nor: number[] = [];
  const E = 0.012;
  const put = (z: number, y: number, deep: number, tip: number, edge: Q): void => {
    const x = o.over(z, y);
    const sz = (o.over(z + E, y) - o.over(z - E, y)) / (2 * E);
    const sy = (o.over(z, y + E) - o.over(z, y - E)) / (2 * E);
    const l = Math.hypot(1, sz, sy);
    const [nx, ny, nz] = [1 / l, -sy / l, -sz / l];
    pos.push(side * (x - nx * deep), y - ny * deep, z - nz * deep);
    // Towards the rim the light sees the edge turning away.
    const [ez, ey] = [edge[0], edge[1]];
    const ex = -(ey * ny + ez * nz) / nx;
    const el = Math.hypot(ex, ey, ez);
    const [c, s] = [Math.cos(tip), Math.sin(tip)];
    nor.push(side * (nx * c + (ex / el) * s), ny * c + (ey / el) * s, nz * c + (ez / el) * s);
  };
  const rings: Array<(i: number) => void> = [];
  const HALF = Math.PI / 2;
  const at = (inset: number, deep: number, tip: number) => (i: number): void => put(line[i][0] - out[i][0] * inset, line[i][1] - out[i][1] * inset, deep, tip, out[i]);
  rings.push(at(0, thick, HALF), at(0, roll, HALF * 0.92));
  if (fine) rings.push(at(roll * 0.3, roll * 0.3, HALF * 0.5));
  rings.push(at(roll, 0, 0));
  const steps = fine ? [0.2, 0.42, 0.66, 0.86] : [0.34, 0.7];
  for (const t of steps) rings.push((i) => put(line[i][0] - out[i][0] * roll + (cz - line[i][0]) * t, line[i][1] - out[i][1] * roll + (cy - line[i][1]) * t, 0, 0, out[i]));
  for (const r of rings) for (let i = 0; i < n; i += 1) r(i);
  put(cz, cy, 0, 0, [1, 0]);
  const index: number[] = [];
  const tri = (a: number, b: number, c: number): void => void (side > 0 ? index.push(a, c, b) : index.push(a, b, c));
  for (let r = 1; r < rings.length; r += 1) {
    for (let i = 0; i < n; i += 1) {
      const j = (i + 1) % n;
      const [a, b, c, d] = [(r - 1) * n + i, (r - 1) * n + j, r * n + j, r * n + i];
      tri(a, b, c);
      tri(a, c, d);
    }
  }
  const [last, mid] = [(rings.length - 1) * n, rings.length * n];
  for (let i = 0; i < n; i += 1) tri(last + i, last + ((i + 1) % n), mid);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(index);
  return g;
}

/** Puts a panel on both sides, with its screws. */
export function pair(k: Kit, o: Sheet, r = 0.034): void {
  for (const s of [1, -1] as const) {
    k.paint(panel(o, s));
    for (const [z, y] of o.screws ?? []) {
      const x = o.over(z, y);
      const sz = o.over(z + 0.02, y) - o.over(z - 0.02, y);
      const sy = o.over(z, y + 0.02) - o.over(z, y - 0.02);
      screw(k, [s * x, y, z], [s * 0.04, -sy, -sz], r);
    }
  }
}

/* ---------------------------------- turned parts --------------------------------- */

const UP = new V3(0, 1, 0);
/** Moves something built along +y so that it points along `way`. */
export const aim = (g: G, at: P, way: P): G => g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, new V3(...way).normalize())).translate(...at);

/** Turned on a lathe: radius and height, bottom to top. Edges stay crisp. */
export function lathe(rows: ReadonlyArray<readonly [r: number, y: number]>, seg = 20): G {
  const pos: number[] = [];
  const nor: number[] = [];
  const index: number[] = [];
  for (let k = 1; k < rows.length; k += 1) {
    const [a, b] = [rows[k - 1], rows[k]];
    const l = Math.hypot(b[1] - a[1], a[0] - b[0]) || 1;
    const [nr, ny] = [(b[1] - a[1]) / l, (a[0] - b[0]) / l];
    const base = pos.length / 3;
    for (let i = 0; i <= seg; i += 1) {
      const w = (i / seg) * Math.PI * 2;
      const [c, s] = [Math.cos(w), Math.sin(w)];
      pos.push(a[0] * c, a[1], a[0] * s, b[0] * c, b[1], b[0] * s);
      nor.push(nr * c, ny, nr * s, nr * c, ny, nr * s);
      if (i === seg) break;
      const j = base + i * 2;
      index.push(j, j + 1, j + 2, j + 2, j + 1, j + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(index);
  return g;
}

/** A button-head screw: washer, domed head and the hexagon for the key. */
export function screw(k: Kit, at: P, way: P, r = 0.036): void {
  const seg = fine ? 12 : 6;
  k.add(KIND.alu, aim(lathe([[r * 1.35, 0], [r * 1.35, r * 0.2], [r, r * 0.22], [r * 0.94, r * 0.6], [r * 0.66, r * 0.82], [r * 0.46, r * 0.84]], seg), at, way));
  k.add(KIND.black, aim(new THREE.CircleGeometry(r * 0.5, 6).rotateX(-Math.PI / 2).translate(0, r * 0.7, 0), at, way));
}

/** A hexagon nut on its washer. */
export function nut(k: Kit, at: P, way: P, r = 0.06, kind: Kind = KIND.chrome): void {
  k.add(kind, aim(lathe([[r * 1.5, 0], [r * 1.5, r * 0.18], [r * 1.1, r * 0.2]], fine ? 14 : 8), at, way));
  k.add(kind, aim(lathe([[r, r * 0.18], [r, r * 0.8], [r * 0.82, r * 0.95], [r * 0.4, r * 0.95], [r * 0.4, r * 1.25], [0, r * 1.3]], 6), at, way));
}

/** A ring of screws round a cover. */
export function ring(k: Kit, at: P, way: P, radius: number, count: number, r = 0.034, turn = 0): void {
  const q = new THREE.Quaternion().setFromUnitVectors(UP, new V3(...way).normalize());
  for (let i = 0; i < count; i += 1) {
    const w = turn + (i / count) * Math.PI * 2;
    const v = new V3(Math.cos(w) * radius, 0, Math.sin(w) * radius).applyQuaternion(q);
    screw(k, [at[0] + v.x, at[1] + v.y, at[2] + v.z], way, r);
  }
}

/** A box with its edges cut off, the plainest machined block. */
export function block(w: number, h: number, l: number, cut = 0.03): G {
  const c = Math.min(cut, w * 0.4, h * 0.4, l * 0.4);
  const [x, y, z] = [w / 2, h / 2, l / 2];
  const pos: number[] = [];
  const face = (list: P[]): void => {
    for (let i = 2; i < list.length; i += 1) pos.push(...list[0], ...list[i - 1], ...list[i]);
  };
  const faces: Array<[number, number, number]> = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  const half = [x, y, z];
  for (const f of faces) {
    const a = f.findIndex((v) => v !== 0);
    const [b, d] = [(a + 1) % 3, (a + 2) % 3];
    const s = f[a];
    const spot = (u: number, v: number): P => {
      const p = [0, 0, 0];
      p[a] = s * half[a];
      p[b] = u * (half[b] - c);
      p[d] = v * (half[d] - c);
      return p as unknown as P;
    };
    const quad = [spot(-1, -1), spot(1, -1), spot(1, 1), spot(-1, 1)];
    face(s > 0 ? quad : quad.reverse());
  }
  // Twelve cut edges and eight cut corners.
  for (let a = 0; a < 3; a += 1) {
    const [b, d] = [(a + 1) % 3, (a + 2) % 3];
    for (const s of [-1, 1]) {
      for (const t of [-1, 1]) {
        const spot = (on: number, u: number): P => {
          const p = [0, 0, 0];
          p[a] = u * (half[a] - c);
          p[b] = s * (half[b] - (on ? c : 0));
          p[d] = t * (half[d] - (on ? 0 : c));
          return p as unknown as P;
        };
        const quad = [spot(0, -1), spot(0, 1), spot(1, 1), spot(1, -1)];
        face(s * t > 0 ? quad.reverse() : quad);
      }
    }
  }
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    const tri: P[] = [[sx * x, sy * (y - c), sz * (z - c)], [sx * (x - c), sy * y, sz * (z - c)], [sx * (x - c), sy * (y - c), sz * z]];
    face(sx * sy * sz > 0 ? tri : tri.reverse());
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** A pipe through some points. */
export const pipe = (list: readonly P[], r: number, seg = 28, sides = fine ? 10 : 6): G =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(list.map((p) => new V3(...p)), false, "catmullrom", 0.5), fine ? seg : Math.ceil(seg * 0.6), r, sides);

/** A straight bar from one point to another. */
export const bar = (a: P, b: P, r0: number, r1 = r0, seg = fine ? 14 : 8): G => {
  const d = new V3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const l = d.length();
  return aim(lathe([[0, 0], [r0, 0], [r1, l], [0, l]], seg), a, [d.x, d.y, d.z]);
};

export const knob = (at: P, r: number, sx = 1, sy = 1, sz = 1): G => new THREE.SphereGeometry(r, fine ? 16 : 9, fine ? 12 : 7).scale(sx, sy, sz).translate(...at);

/** A coil spring round its damper. */
export function spring(k: Kit, a: P, b: P, r: number, turns = 7, wire = 0.035): void {
  const d = new V3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const l = d.length();
  const n = turns * (fine ? 14 : 8);
  const pts = Array.from({ length: n + 1 }, (_, i) => new V3(Math.cos((i / n) * turns * 6.2832) * r, l * (0.14 + 0.72 * (i / n)), Math.sin((i / n) * turns * 6.2832) * r));
  k.add(KIND.red, aim(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n, wire, fine ? 7 : 5), a, [d.x, d.y, d.z]));
  k.add(KIND.chrome, bar(a, b, r * 0.34));
  k.add(KIND.gold, aim(lathe([[r * 0.7, l * 0.55], [r * 0.7, l * 0.96], [0, l * 0.96]], 14), a, [d.x, d.y, d.z]));
  for (const t of [0.12, 0.88]) k.add(KIND.black, aim(lathe([[0, l * t - 0.03], [r * 1.25, l * t - 0.03], [r * 1.25, l * t + 0.03], [0, l * t + 0.03]], 16), a, [d.x, d.y, d.z]));
}

/** Cooling fins stacked along an axis. */
export function fins(k: Kit, at: P, way: P, w: number, l: number, count: number, gap: number, kind: Kind = KIND.alu): void {
  for (let i = 0; i < count; i += 1) {
    const taper = 1 - 0.12 * Math.abs(i / Math.max(1, count - 1) - 0.45);
    k.add(kind, aim(block(w * taper, gap * 0.42, l * taper, 0.018).translate(0, i * gap, 0), at, way));
  }
}

/* ---------------------------------- wheels --------------------------------- */

export interface Tyre {
  r: number;
  /** Half its width. */
  w: number;
  /** Height of the wall between rim and tread. */
  wall: number;
  tread: "road" | "knob" | "trail";
}

/** Tyre, rim, hub, spokes and brake discs round the x axis, the axle in the middle. */
export function wheel(k: Kit, t: Tyre, spokes: "cast" | "wire" | "blade" | "solid", discs: ReadonlyArray<-1 | 1>, disc = 0.5, sprocket = 0, tone: Kind = spokes === "wire" ? KIND.chrome : KIND.frame): void {
  const flip = (g: G): G => g.rotateZ(-Math.PI / 2);
  const seg = fine ? 48 : 26;
  const { r, w, wall } = t;
  const rim = r - wall;
  // A round crown: a motorbike runs on the side of its tyre in a bend.
  const crown: Array<[number, number]> = [];
  const n = fine ? 9 : 5;
  for (let i = 0; i <= n; i += 1) {
    const a = -1.25 + (2.5 * i) / n;
    crown.push([rim + 0.02 + (wall - 0.02) * (0.36 + 0.64 * Math.cos(a) ** (t.tread === "knob" ? 0.42 : 0.62)) - (t.tread === "road" ? 0 : 0.045), Math.sin(a) * w * 1.03]);
  }
  k.add(KIND.rubber, flip(smoothLathe([[rim, -w * 0.72], ...crown, [rim, w * 0.72]], seg)));
  if (t.tread !== "road") {
    const rows = t.tread === "knob" ? [-0.92, -0.46, 0, 0.46, 0.92] : [-0.8, -0.3, 0.3, 0.8];
    const count = fine ? (t.tread === "knob" ? 30 : 34) : 18;
    for (let i = 0; i < count; i += 1) {
      rows.forEach((x, j) => {
        const a = ((i + (j % 2) * 0.5) / count) * Math.PI * 2;
        const lean = x * 0.95;
        const h = r - 0.05 - wall * 0.3 * Math.abs(x) ** 2.4;
        const size = t.tread === "knob" ? 0.13 : 0.1;
        k.add(KIND.rubber, block(w * 0.36, 0.11, ((r * 6.283) / count) * (t.tread === "knob" ? 0.56 : 0.72), size * 0.16).rotateZ(-lean).translate(x * w * 0.9, h, 0).rotateX(a));
      });
    }
  }
  // The rim: two lips and a deep bed.
  const lip = w * 0.74;
  k.add(tone, flip(lathe([[rim - 0.07, -lip], [rim + 0.035, -lip], [rim + 0.035, -lip + 0.045], [rim - 0.01, -lip + 0.06], [rim - 0.07, -lip * 0.45], [rim - 0.075, lip * 0.45], [rim - 0.01, lip - 0.06], [rim + 0.035, lip - 0.045], [rim + 0.035, lip], [rim - 0.07, lip]], seg)));
  k.add(tone, flip(lathe([[rim - 0.07, lip], [rim - 0.115, lip * 0.4], [rim - 0.115, -lip * 0.4], [rim - 0.07, -lip]], seg)));
  const hub = spokes === "wire" ? 0.13 : 0.17;
  k.add(spokes === "wire" ? KIND.alu : tone, flip(lathe([[0, -w * 1.02], [hub * 0.6, -w * 1.02], [hub * 0.72, -w * 0.8], [hub, -w * 0.72], [hub * 0.8, -w * 0.3], [hub * 0.8, w * 0.3], [hub, w * 0.72], [hub * 0.72, w * 0.8], [hub * 0.6, w * 1.02], [0, w * 1.02]], 20)));
  if (spokes === "wire") {
    const count = fine ? 36 : 18;
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2;
      const [s, cross] = [i % 2 ? 1 : -1, (i % 4 < 2 ? 1 : -1) * 0.42];
      k.add(KIND.chrome, bar([s * w * 0.66, Math.cos(a + cross) * hub, Math.sin(a + cross) * hub], [s * 0.03, Math.cos(a) * (rim - 0.1), Math.sin(a) * (rim - 0.1)], 0.012, 0.012, 5));
    }
  } else if (spokes === "solid") {
    for (const s of [-1, 1]) {
      k.add(KIND.carbon, flip(lathe([[hub, s * w * 0.62], [rim * 0.55, s * w * 0.74], [rim - 0.06, s * w * 0.6]].sort((a, b) => (a[0] - b[0]) * s) as Array<[number, number]>, seg)));
      ring(k, [s * w * 0.72, 0, 0], [s, 0, 0], rim * 0.62, fine ? 9 : 5, 0.03);
    }
  } else {
    const count = spokes === "blade" ? 5 : 5;
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2;
      const fork = spokes === "blade" ? [0] : [-0.2, 0.2];
      for (const f of fork) {
        const long = rim - 0.1 - hub * 0.7;
        const g = block(w * (spokes === "blade" ? 0.62 : 0.5), long, spokes === "blade" ? 0.2 : 0.1, 0.024);
        const p = g.getAttribute("position");
        // Every spoke is thickest at the hub.
        for (let j = 0; j < p.count; j += 1) {
          const v = p.getY(j) / long + 0.5;
          p.setX(j, p.getX(j) * (1.15 - 0.4 * v));
          p.setZ(j, p.getZ(j) * (1.2 - 0.42 * v) + (spokes === "blade" ? 0.14 * v * v : f * v * 1.1 + f * 0.12));
        }
        g.computeVertexNormals();
        k.add(tone, g.translate(0, hub * 0.7 + long / 2, 0).rotateX(a));
      }
    }
  }
  for (const s of discs) {
    const x = s * w * 0.98;
    k.add(KIND.disc, flip(lathe([[disc * 0.68, x - 0.022], [disc, x - 0.022], [disc, x + 0.022], [disc * 0.68, x + 0.022], [disc * 0.68, x - 0.022]], fine ? 40 : 22)));
    // The carrier, and the floating rivets that join it to the ring.
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2;
      k.add(KIND.gold, block(0.03, disc * 0.52, 0.07, 0.01).translate(x, disc * 0.44, 0).rotateX(a));
      if (fine) k.add(KIND.chrome, aim(lathe([[0, -0.034], [0.03, -0.034], [0.03, 0.034], [0, 0.034]], 10), [x, Math.cos(a) * disc * 0.7, Math.sin(a) * disc * 0.7], [1, 0, 0]));
    }
    if (fine) {
      for (let i = 0; i < 28; i += 1) {
        const a = (i / 28) * Math.PI * 2;
        const q = disc * (0.76 + 0.08 * (i % 3));
        k.add(KIND.black, new THREE.CircleGeometry(0.016, 6).rotateY((s * Math.PI) / 2).translate(x + s * 0.024, Math.cos(a) * q, Math.sin(a) * q));
      }
    }
  }
  if (sprocket > 0) {
    const teeth = fine ? 38 : 20;
    const x = -w * 1.0;
    k.add(KIND.alu, flip(lathe([[sprocket * 0.62, x - 0.018], [sprocket * 0.96, x - 0.018], [sprocket * 0.96, x + 0.018], [sprocket * 0.62, x + 0.018], [sprocket * 0.62, x - 0.018]], 34)));
    for (let i = 0; i < teeth; i += 1) k.add(KIND.alu, block(0.03, 0.05, 0.035, 0.008).translate(x, sprocket * 0.98, 0).rotateX((i / teeth) * 6.2832));
    for (let i = 0; i < 5; i += 1) k.add(KIND.black, block(0.03, sprocket * 0.5, 0.09, 0.012).translate(x, sprocket * 0.42, 0).rotateX((i / 5) * 6.2832));
  }
  nut(k, [w * 1.02, 0, 0], [1, 0, 0], 0.075);
  nut(k, [-w * 1.02, 0, 0], [-1, 0, 0], 0.075);
}

/** A lathe with soft shading along its whole outline. */
export function smoothLathe(rows: ReadonlyArray<readonly [r: number, y: number]>, seg: number): G {
  const m = rows.length;
  const pos: number[] = [];
  const nor: number[] = [];
  const index: number[] = [];
  for (let k = 0; k < m; k += 1) {
    const [a, b] = [rows[Math.max(0, k - 1)], rows[Math.min(m - 1, k + 1)]];
    const l = Math.hypot(b[1] - a[1], a[0] - b[0]) || 1;
    const [nr, ny] = [(b[1] - a[1]) / l, (a[0] - b[0]) / l];
    for (let i = 0; i <= seg; i += 1) {
      const w = (i / seg) * Math.PI * 2;
      pos.push(rows[k][0] * Math.cos(w), rows[k][1], rows[k][0] * Math.sin(w));
      nor.push(nr * Math.cos(w), ny, nr * Math.sin(w));
      if (k === 0 || i === seg) continue;
      const j = (k - 1) * (seg + 1) + i;
      index.push(j, j + seg + 1, j + 1, j + 1, j + seg + 1, j + seg + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(index);
  return g;
}

/** A chain round two sprockets, link by link. Both circles are given as z, y and radius. */
export function chain(k: Kit, x: number, a: readonly [z: number, y: number, r: number], b: readonly [z: number, y: number, r: number]): void {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const w = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const lean = Math.asin((b[2] - a[2]) / d);
  const line: Array<[number, number]> = [];
  const arc = (c: readonly [number, number, number], from: number, to: number): void => {
    for (let i = 0; i <= 10; i += 1) {
      const t = from + ((to - from) * i) / 10;
      line.push([c[0] + Math.cos(t) * c[2], c[1] + Math.sin(t) * c[2]]);
    }
  };
  arc(b, w - Math.PI / 2 - lean, w + Math.PI / 2 + lean);
  arc(a, w + Math.PI / 2 + lean, w + Math.PI * 1.5 - lean);
  line.push(line[0]);
  const long = line.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - line[i][0], p[1] - line[i][1]), 0);
  const count = Math.round(long / (fine ? 0.1 : 0.2));
  let [i, gone] = [0, 0];
  for (let n = 0; n < count; n += 1) {
    const want = (n / count) * long;
    let l = Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]);
    while (gone + l < want && i < line.length - 2) {
      gone += l;
      i += 1;
      l = Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]);
    }
    const t = (want - gone) / Math.max(l, 1e-4);
    const [z, y] = [line[i][0] + (line[i + 1][0] - line[i][0]) * t, line[i][1] + (line[i + 1][1] - line[i][1]) * t];
    const turn = -Math.atan2(line[i + 1][1] - line[i][1], line[i + 1][0] - line[i][0]);
    k.add(n % 2 ? KIND.dull : KIND.alu, block(n % 2 ? 0.075 : 0.05, 0.06, (long / count) * 1.15, 0.014).rotateX(turn).translate(x, y, z));
  }
}
