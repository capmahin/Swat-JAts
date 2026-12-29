/**
 * The monsters. Each body is described as a skeleton wrapped in soft shapes that
 * melt into each other; a mesher turns that into one smooth skin, which the bones
 * then bend. Horns, teeth, claws, wings and tentacles are grown onto it.
 * All designs are our own.
 */
import * as THREE from "three";
import { hash2 } from "./textures";
import { TRACE_FN, traceUniforms, WET } from "./varnish";

type V = readonly [number, number, number];
export type MonsterKind = "brine" | "nightfang" | "titan" | "gloommaw" | "grimhowl" | "rotjaw" | "bat" | "serpent" | "razorfin";
export type Home = "sea" | "mountain" | "sky";

export interface MonsterSpec {
  name: string;
  model: string;
  home: Home;
  /** Metres per model unit. The body is about 200 units tall. */
  size: number;
  /** Radius that shots have to reach, in model units. */
  r: number;
  skin: string;
  belly: string;
  bone: string;
  glow: string;
  eye: string;
  wing?: string;
}

export const MONSTERS: Record<MonsterKind, MonsterSpec> = {
  brine: { name: "BRINESPINE", model: "SEA LIZARD", home: "sea", size: 0.85, r: 58, skin: "#33543a", belly: "#8f8e62", bone: "#7fa35e", glow: "#6dff7a", eye: "#7dffa0" },
  nightfang: { name: "NIGHTFANG", model: "BAT DEMON", home: "sky", size: 0.8, r: 58, skin: "#5b4750", belly: "#8a6a66", bone: "#d8c7a4", glow: "#ff5a3a", eye: "#ff3a22", wing: "#7c4a48" },
  titan: { name: "HORNED TITAN", model: "ELDER OF THE DEEP", home: "sea", size: 1.25, r: 62, skin: "#294f50", belly: "#857b58", bone: "#cdb98a", glow: "#7dff5a", eye: "#8dff4a", wing: "#8a4038" },
  gloommaw: { name: "GLOOMMAW", model: "MAW OF THE DEEP", home: "sea", size: 1, r: 60, skin: "#453350", belly: "#7d5674", bone: "#e6d7ae", glow: "#d45cff", eye: "#ffd24a" },
  grimhowl: { name: "GRIMHOWL", model: "RIDGE BEAST", home: "mountain", size: 0.8, r: 60, skin: "#453a3a", belly: "#6b5750", bone: "#cfc3a4", glow: "#ffb52e", eye: "#ffd02e" },
  rotjaw: { name: "ROTJAW", model: "SPORE BEAST", home: "mountain", size: 0.85, r: 62, skin: "#4c4058", belly: "#7a5668", bone: "#b9ab7c", glow: "#b0ff4a", eye: "#e07aff" },
  bat: { name: "GLOOM BAT", model: "SWARM", home: "sky", size: 0.2, r: 70, skin: "#54424c", belly: "#80625f", bone: "#d8c7a4", glow: "#ff5a3a", eye: "#ff3a22", wing: "#7c4a48" },
  serpent: { name: "TIDE SERPENT", model: "SEA MONSTER", home: "sea", size: 1, r: 17, skin: "#28555a", belly: "#9a9670", bone: "#5f9f8f", glow: "#5affd0", eye: "#fff06a" },
  razorfin: { name: "RAZORFIN", model: "REEF HUNTER", home: "sea", size: 1.35, r: 12, skin: "#1f3f4c", belly: "#b9b39a", bone: "#efe6cc", glow: "#ff7a3a", eye: "#ffb02e" },
};

/** Which monster rules which sector. Sector 10 belongs to Cantor-01; after that they return, stronger. */
const ORDER: readonly MonsterKind[] = ["brine", "nightfang", "gloommaw", "grimhowl", "titan", "rotjaw", "gloommaw", "nightfang", "titan"];
/** A boat meets more of the ones that live in the sea. */
const SEA_ORDER: readonly MonsterKind[] = ["brine", "gloommaw", "titan", "nightfang", "gloommaw", "brine", "titan", "nightfang", "gloommaw"];
export const bossFor = (sector: number, afloat = false): MonsterKind => (afloat ? SEA_ORDER : ORDER)[(sector - 1) % ORDER.length];

/* --------------------------------- Shapes --------------------------------- */

interface Shape {
  a: V;
  b: V;
  ra: number;
  rb: number;
  bone: number;
  /** 0 skin, 1 belly, 2 inside of the mouth. */
  tone: number;
  /** How softly it melts into its neighbours. */
  k: number;
  cut: boolean;
}

const cone = (s: Shape, x: number, y: number, z: number): number => {
  const [ax, ay, az] = s.a;
  const [bx, by, bz] = [s.b[0] - ax, s.b[1] - ay, s.b[2] - az];
  const [px, py, pz] = [x - ax, y - ay, z - az];
  const t = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / Math.max(1e-6, bx * bx + by * by + bz * bz)));
  return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (s.ra + (s.rb - s.ra) * t);
};

function field(list: readonly Shape[], x: number, y: number, z: number): number {
  let d = 1e3;
  for (const s of list) {
    if (s.cut) continue;
    const e = cone(s, x, y, z);
    const h = Math.max(0, s.k - Math.abs(d - e)) / s.k;
    d = Math.min(d, e) - h * h * s.k * 0.25;
  }
  for (const s of list) {
    if (!s.cut) continue;
    const e = -cone(s, x, y, z);
    const h = Math.max(0, s.k - Math.abs(d - e)) / s.k;
    d = Math.max(d, e) + h * h * s.k * 0.25;
  }
  return d;
}

/** Everything that makes up one species. Built once, shared by every monster of that kind. */
export interface Body {
  spec: MonsterSpec;
  names: string[];
  parents: number[];
  rest: V[];
  skin: THREE.BufferGeometry;
  wings: THREE.BufferGeometry | null;
}

class Sculptor {
  public readonly names: string[] = [];
  public readonly parents: number[] = [];
  public readonly rest: V[] = [];
  public readonly shapes: Shape[] = [];
  private readonly pos: number[] = [];
  private readonly col: number[] = [];
  /** Glow, then 1 for horn and tooth that must not get skin texture. */
  private readonly mark: number[] = [];
  private readonly si: number[] = [];
  private readonly sw: number[] = [];
  private readonly idx: number[] = [];
  private readonly wing = { pos: [] as number[], uv: [] as number[], si: [] as number[], sw: [] as number[], idx: [] as number[] };
  private readonly c: Record<string, THREE.Color>;

  constructor(private readonly spec: MonsterSpec) {
    this.c = { skin: new THREE.Color(spec.skin), belly: new THREE.Color(spec.belly), bone: new THREE.Color(spec.bone), glow: new THREE.Color(spec.glow), eye: new THREE.Color(spec.eye), mouth: new THREE.Color("#7a1220"), tongue: new THREE.Color("#b04a5c"), dark: new THREE.Color(spec.skin).multiplyScalar(0.35) };
  }

  public bone(name: string, parent: string | null, at: V): void {
    this.names.push(name);
    this.parents.push(parent ? this.names.indexOf(parent) : -1);
    this.rest.push(at);
  }

  private id(name: string): number {
    const i = this.names.indexOf(name);
    if (i < 0) throw new Error(`No bone ${name}`);
    return i;
  }

  public add(bone: string, a: V, b: V, ra: number, rb: number, k = 10, tone = 0): void {
    this.shapes.push({ a, b, ra, rb, bone: this.id(bone), k, tone, cut: false });
  }

  public cut(bone: string, a: V, b: V, ra: number, rb: number, k = 3): void {
    this.shapes.push({ a, b, ra, rb, bone: this.id(bone), k, tone: 2, cut: true });
  }

  /** Walks from outside towards a point until it meets the skin. */
  public surface(from: V, to: V): V {
    const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
    const l = Math.hypot(...d);
    let t = 0;
    for (let i = 0; i < 40 && t < l; i += 1) {
      const e = field(this.shapes, from[0] + (d[0] / l) * t, from[1] + (d[1] / l) * t, from[2] + (d[2] / l) * t);
      if (e < 0.2) break;
      t += e * 0.8;
    }
    return [from[0] + (d[0] / l) * t, from[1] + (d[1] / l) * t, from[2] + (d[2] / l) * t];
  }

  /** A round, tapering rod along a curve: horns, claws, teeth, tails, tentacles, wing bones. */
  public rod(points: readonly V[], radius: (t: number) => number, bone: (t: number) => readonly [string, string, number], color: string, o: { sides?: number; steps?: number; tip?: string; glow?: number; ridged?: number; flat?: number } = {}): void {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    const steps = o.steps ?? Math.max(3, points.length * 3);
    const sides = o.sides ?? 7;
    const start = this.pos.length / 3;
    const tan = new THREE.Vector3();
    const n = new THREE.Vector3(0.31, 0.2, 0.93);
    const b = new THREE.Vector3();
    const p = new THREE.Vector3();
    const c = new THREE.Color();
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      curve.getPoint(t, p);
      curve.getTangent(t, tan);
      n.addScaledVector(tan, -n.dot(tan)).normalize();
      b.crossVectors(tan, n);
      const r = radius(t) * (1 + (o.ridged ?? 0) * Math.sin(t * 46));
      const [b0, b1, w] = bone(t);
      c.copy(this.c[color]);
      if (o.tip) c.lerp(this.c[o.tip], t * t);
      for (let j = 0; j < sides; j += 1) {
        const a = (j / sides) * Math.PI * 2;
        const [u, v] = [Math.cos(a) * r, Math.sin(a) * r * (o.flat ?? 1)];
        this.pos.push(p.x + n.x * u + b.x * v, p.y + n.y * u + b.y * v, p.z + n.z * u + b.z * v);
        this.col.push(c.r, c.g, c.b);
        this.mark.push(o.glow ?? 0, color === "skin" ? 0 : 1);
        this.si.push(this.id(b0), this.id(b1), 0, 0);
        this.sw.push(1 - w, w, 0, 0);
        if (i < steps) {
          const [q, q1] = [start + i * sides + j, start + i * sides + ((j + 1) % sides)];
          this.idx.push(q, q1, q + sides, q1, q1 + sides, q + sides);
        }
      }
    }
  }

  /** A spike standing on the skin at `at`, leaning along `dir`. */
  public spike(at: V, dir: V, length: number, r: number, bone: string, color = "bone", bend: V = [0, 0, 0], tip?: string): void {
    const l = Math.hypot(...dir) || 1;
    const on = (t: number, sink: number): V => [0, 1, 2].map((k) => at[k] + (dir[k] / l) * (length * t - sink) + bend[k] * t * t) as unknown as V;
    this.rod([on(0, r * 0.6), on(0.5, 0), on(1, 0)], (t) => r * (1 - t) ** 0.8 + 0.02, () => [bone, bone, 0], color, { sides: 6, steps: 5, tip });
  }

  public ball(at: V, r: number, bone: string, color: string, glow: number, squash: V = [1, 1, 1]): void {
    const g = new THREE.SphereGeometry(r, 12, 9);
    const p = g.getAttribute("position");
    const start = this.pos.length / 3;
    const c = this.c[color];
    for (let i = 0; i < p.count; i += 1) {
      this.pos.push(at[0] + p.getX(i) * squash[0], at[1] + p.getY(i) * squash[1], at[2] + p.getZ(i) * squash[2]);
      this.col.push(c.r, c.g, c.b);
      this.mark.push(glow, 1);
      this.si.push(this.id(bone), 0, 0, 0);
      this.sw.push(1, 0, 0, 0);
    }
    for (const i of Array.from(g.getIndex()!.array)) this.idx.push(start + i);
    g.dispose();
  }

  /** Skin stretched between two edges, with a scalloped rim. */
  public membrane(origin: (u: number) => V, edge: (u: number) => V, bone: (u: number, v: number) => readonly [string, string, number], lane: number, scallop: number): void {
    const N = 9;
    const w = this.wing;
    const start = w.pos.length / 3;
    for (let j = 0; j <= N; j += 1) {
      for (let i = 0; i <= N; i += 1) {
        const [u, v] = [i / N, j / N];
        const [o, e] = [origin(u), edge(u)];
        const s = v * (1 - scallop * Math.sin(Math.PI * u) * v);
        w.pos.push(o[0] + (e[0] - o[0]) * s, o[1] + (e[1] - o[1]) * s, o[2] + (e[2] - o[2]) * s - Math.sin(Math.PI * u) * v * 7);
        w.uv.push(lane + u, v);
        const [b0, b1, k] = bone(u, v);
        w.si.push(this.id(b0), this.id(b1), 0, 0);
        w.sw.push(1 - k, k, 0, 0);
        if (i < N && j < N) {
          const q = start + j * (N + 1) + i;
          w.idx.push(q, q + 1, q + N + 1, q + 1, q + N + 2, q + N + 1);
        }
      }
    }
  }

  /** Turns the soft shapes into a mesh, a slice at a time so the game keeps running. */
  public *build(cell: number): Generator<void, Body> {
    const lo = [1e9, 1e9, 1e9];
    const hi = [-1e9, -1e9, -1e9];
    for (const s of this.shapes) {
      if (s.cut) continue;
      for (let k = 0; k < 3; k += 1) {
        lo[k] = Math.min(lo[k], s.a[k] - s.ra - 6, s.b[k] - s.rb - 6);
        hi[k] = Math.max(hi[k], s.a[k] + s.ra + 6, s.b[k] + s.rb + 6);
      }
    }
    const [nx, ny, nz] = [0, 1, 2].map((k) => Math.ceil((hi[k] - lo[k]) / cell) + 1);
    const f = new Float32Array(nx * ny * nz).fill(50);
    const B = 8;
    const half = (B * cell * Math.sqrt(3)) / 2;
    for (let bz = 0; bz < nz; bz += B) {
      for (let by = 0; by < ny; by += B) {
        for (let bx = 0; bx < nx; bx += B) {
          const [cx, cy, cz] = [lo[0] + (bx + B / 2) * cell, lo[1] + (by + B / 2) * cell, lo[2] + (bz + B / 2) * cell];
          const near = this.shapes.filter((s) => cone(s, cx, cy, cz) < half + 14);
          if (!near.some((s) => !s.cut && cone(s, cx, cy, cz) < half + 5)) continue;
          for (let k = bz; k < Math.min(nz, bz + B); k += 1) {
            for (let j = by; j < Math.min(ny, by + B); j += 1) {
              for (let i = bx; i < Math.min(nx, bx + B); i += 1) f[(k * ny + j) * nx + i] = field(near, lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
            }
          }
        }
        yield;
      }
    }
    // Surface nets: one vertex in every cell the skin passes through, one face across every edge it cuts.
    const cellOf = new Int32Array(nx * ny * nz).fill(-1);
    const start = this.pos.length / 3;
    const at = (i: number, j: number, k: number): number => f[(k * ny + j) * nx + i];
    const tones = [this.c.skin, this.c.belly, this.c.mouth];
    let made = 0;
    for (let k = 0; k < nz - 1; k += 1) {
      yield;
      for (let j = 0; j < ny - 1; j += 1) {
        for (let i = 0; i < nx - 1; i += 1) {
          let [sx, sy, sz, n] = [0, 0, 0, 0];
          for (let e = 0; e < 12; e += 1) {
            const axis = e >> 2;
            const [p, q] = [e & 1, (e >> 1) & 1];
            const c0 = axis === 0 ? [0, p, q] : axis === 1 ? [p, 0, q] : [p, q, 0];
            const c1 = [c0[0] + (axis === 0 ? 1 : 0), c0[1] + (axis === 1 ? 1 : 0), c0[2] + (axis === 2 ? 1 : 0)];
            const [a, b] = [at(i + c0[0], j + c0[1], k + c0[2]), at(i + c1[0], j + c1[1], k + c1[2])];
            if (a < 0 === b < 0) continue;
            const t = a / (a - b);
            sx += c0[0] + (c1[0] - c0[0]) * t;
            sy += c0[1] + (c1[1] - c0[1]) * t;
            sz += c0[2] + (c1[2] - c0[2]) * t;
            n += 1;
          }
          if (n === 0) continue;
          const [x, y, z] = [lo[0] + (i + sx / n) * cell, lo[1] + (j + sy / n) * cell, lo[2] + (k + sz / n) * cell];
          cellOf[(k * ny + j) * nx + i] = this.pos.length / 3;
          this.pos.push(x, y, z);
          this.paint(x, y, z, tones);
          made += 1;
          if (made % 220 === 0) yield;
        }
      }
    }
    for (let k = 1; k < nz - 1; k += 1) {
      yield;
      for (let j = 1; j < ny - 1; j += 1) {
        for (let i = 1; i < nx - 1; i += 1) {
          const inside = at(i, j, k) < 0;
          for (let axis = 0; axis < 3; axis += 1) {
            if (at(i + (axis === 0 ? 1 : 0), j + (axis === 1 ? 1 : 0), k + (axis === 2 ? 1 : 0)) < 0 === inside) continue;
            const c = (u: number, v: number): number => {
              const [di, dj, dk] = axis === 0 ? [0, u, v] : axis === 1 ? [v, 0, u] : [u, v, 0];
              return cellOf[((k + dk) * ny + j + dj) * nx + i + di];
            };
            const q = [c(-1, -1), c(0, -1), c(0, 0), c(-1, 0)];
            if (!inside) q.reverse();
            this.idx.push(q[0], q[1], q[2], q[0], q[2], q[3]);
          }
        }
      }
    }
    if (this.pos.length / 3 === start) throw new Error("Empty monster");
    const skin = new THREE.BufferGeometry();
    skin.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    skin.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    skin.setAttribute("aMark", new THREE.Float32BufferAttribute(this.mark, 2));
    skin.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(this.si, 4));
    skin.setAttribute("skinWeight", new THREE.Float32BufferAttribute(this.sw, 4));
    yield;
    skin.setIndex(this.idx);
    yield;
    skin.computeVertexNormals();
    yield;
    let wings: THREE.BufferGeometry | null = null;
    if (this.wing.pos.length > 0) {
      wings = new THREE.BufferGeometry();
      wings.setAttribute("position", new THREE.Float32BufferAttribute(this.wing.pos, 3));
      wings.setAttribute("uv", new THREE.Float32BufferAttribute(this.wing.uv, 2));
      wings.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(this.wing.si, 4));
      wings.setAttribute("skinWeight", new THREE.Float32BufferAttribute(this.wing.sw, 4));
      wings.setIndex(this.wing.idx);
      wings.computeVertexNormals();
    }
    return { spec: this.spec, names: this.names, parents: this.parents, rest: this.rest, skin, wings };
  }

  /** Colour and bones of one point of the skin, from the shapes around it. */
  private paint(x: number, y: number, z: number, tones: THREE.Color[]): void {
    let best = 1e9;
    const d = this.shapes.map((s) => {
      const e = Math.abs(cone(s, x, y, z));
      if (e < best && !s.cut) best = e;
      return e;
    });
    const w = new Map<number, number>();
    let [r, g, b, t] = [0, 0, 0, 0];
    let cut = 0;
    this.shapes.forEach((s, i) => {
      if (s.cut) {
        if (d[i] < 1.6) cut = 1;
        return;
      }
      const k = Math.exp(-(d[i] - best) / 3.6);
      if (k < 0.02) return;
      w.set(s.bone, (w.get(s.bone) ?? 0) + k);
      const c = tones[s.tone];
      r += c.r * k;
      g += c.g * k;
      b += c.b * k;
      t += k;
    });
    const c = cut ? tones[2] : null;
    this.col.push(c ? c.r : r / t, c ? c.g : g / t, c ? c.b : b / t);
    this.mark.push(0, cut);
    const four = [...w].sort((p, q) => q[1] - p[1]).slice(0, 4);
    const all = four.reduce((n, q) => n + q[1], 0);
    for (let i = 0; i < 4; i += 1) {
      this.si.push(four[i]?.[0] ?? 0);
      this.sw.push((four[i]?.[1] ?? 0) / all);
    }
  }
}

/* --------------------------------- Species -------------------------------- */

const lerp = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const fixed = (b: string) => (): readonly [string, string, number] => [b, b, 0];

/** Rows of teeth around the front of a jaw. */
function teeth(m: Sculptor, bone: string, y: number, z: number, width: number, depth: number, up: number, size: number, count: number): void {
  for (let i = 0; i < count; i += 1) {
    const t = (i / (count - 1)) * 2 - 1;
    const fang = Math.abs(Math.abs(t) - 0.42) < 0.12 ? 1.7 : 0.75 + hash2(i, count, 5) * 0.5;
    m.spike([Math.sin(t * 1.5) * width, y, z - (1 - Math.cos(t * 1.5)) * depth], [t * 0.12, up, 0.18], size * fang, size * 0.24, bone);
  }
}

function wingsOn(m: Sculptor, span: number, lift: number): void {
  for (const s of [-1, 1]) {
    const n = s < 0 ? "L" : "R";
    const S: V = [s * 20, 26, -20];
    const E: V = [s * span * 0.3, 26 + lift, -36];
    const W: V = [s * span * 0.52, 34 + lift * 1.35, -34];
    const T: V[] = [[s * span, 22 + lift * 0.7, -44], [s * span * 0.94, -22 + lift * 0.2, -52], [s * span * 0.74, -52, -56], [s * span * 0.46, -62, -52]];
    const root: V = [s * 16, -46, -24];
    m.bone(`w1${n}`, "chest", S);
    m.bone(`w2${n}`, `w1${n}`, E);
    m.bone(`w3${n}`, `w2${n}`, W);
    m.rod([S, lerp(S, E, 0.5), E], (t) => 7.5 - t * 2.4, fixed(`w1${n}`), "skin", { sides: 9 });
    m.rod([E, lerp(E, W, 0.5), W], (t) => 5.4 - t * 1.4, (t) => [`w1${n}`, `w2${n}`, Math.min(1, t * 4)], "skin", { sides: 9 });
    m.spike(W, [s * 0.4, 1, 0.3], 17, 3, `w3${n}`, "bone", [s * -6, 0, 6]);
    for (const tip of T) m.rod([W, [W[0] * 0.45 + tip[0] * 0.55, W[1] * 0.45 + tip[1] * 0.55 + 7, W[2] * 0.45 + tip[2] * 0.55 + 3], tip], (t) => 3.6 * (1 - t) + 0.5, (t) => [`w2${n}`, `w3${n}`, Math.min(1, t * 5)], "skin", { sides: 6, steps: 9, tip: "dark" });
    for (let i = 0; i < 3; i += 1) m.membrane(() => W, (u) => lerp(T[i], T[i + 1], u), () => [`w3${n}`, `w3${n}`, 0], i, 0.2);
    m.membrane((u) => (u < 0.5 ? lerp(W, E, u * 2) : lerp(E, S, u * 2 - 1)), (u) => lerp(T[3], root, u), (u, v) => (u < 0.5 ? [`w3${n}`, `w2${n}`, u * 2 * (1 - v * 0.4)] : [`w2${n}`, `w1${n}`, u * 2 - 1]), 3, 0.16);
  }
}

interface Look {
  /** Thickness of the body and of the limbs. */
  bulk: number;
  limb: number;
  head: "dragon" | "lizard" | "bat" | "wolf" | "jaw";
  wings?: number;
  legs: boolean;
  tail: boolean;
}

/** Upright monsters share one build: chest at the origin, looking along +z. */
function beast(m: Sculptor, o: Look): void {
  const B = o.bulk;
  const L = o.limb;
  m.bone("hips", null, [0, -50, -6]);
  m.bone("spine", "hips", [0, -28, -4]);
  m.bone("chest", "spine", [0, 0, 0]);
  m.bone("neck", "chest", [0, 24, 4]);
  m.bone("head", "neck", [0, 42, 16]);
  m.bone("jaw", "head", [0, 38, 18]);

  m.add("hips", [0, -60, -8], [0, -40, -6], 23 * B, 21 * B);
  m.add("spine", [0, -36, -2], [0, -10, 0], 21 * B, 26 * B, 14);
  m.add("chest", [-17 * B, 6, -4], [17 * B, 6, -4], 25 * B, 25 * B, 14);
  // Back muscles, breast plates and rows of belly plates.
  m.add("chest", [-20 * B, 22, -14], [20 * B, 22, -14], 14 * B, 14 * B, 12);
  for (const s of [-1, 1]) m.add("chest", [s * 13 * B, 8, 15 * B], [s * 20 * B, 14, 9 * B], 13 * B, 11 * B, 5, 1);
  for (let i = 0; i < 3; i += 1) for (const s of [-1, 1]) m.add("spine", [s * 7 * B, -12 - i * 13, 17 * B - i], [s * 9 * B, -13 - i * 13, 16 * B - i], 8 * B, 7.4 * B, 3.5, 1);
  m.add("neck", [0, 18, -2], [0, 40, 12], 18 * B, 13 * Math.sqrt(B), 12);

  for (const s of [-1, 1]) {
    const n = s < 0 ? "L" : "R";
    const sh: V = [s * 36 * B, 18, -4];
    const el: V = [s * (52 * B + 6), -20, 6];
    const wr: V = [s * (48 * B + 10), -34, 42];
    m.bone(`a1${n}`, "chest", sh);
    m.bone(`a2${n}`, `a1${n}`, el);
    m.bone(`a3${n}`, `a2${n}`, wr);
    m.add(`a1${n}`, [s * 33 * B, 20, -4], [s * 40 * B, 14, -2], 17 * L, 18 * L, 12);
    m.add(`a1${n}`, sh, el, 14 * L, 11 * L, 8);
    m.add(`a1${n}`, [s * 42 * B, 4, 5], [s * 47 * B, -7, 8], 11 * L, 10 * L, 5);
    m.add(`a2${n}`, el, lerp(el, wr, 0.45), 11 * L, 13 * L, 8);
    m.add(`a2${n}`, lerp(el, wr, 0.4), wr, 12.5 * L, 8 * L, 8);
    m.add(`a3${n}`, wr, [wr[0], wr[1] - 4, wr[2] + 10], 9.5 * L, 9 * L, 6);
    for (let i = 0; i < 4; i += 1) {
      const u = i === 3 ? -s * 1.3 : s * (i - 1) * 0.55;
      const k: V = [wr[0] + u * 12 * L, wr[1] - 3, wr[2] + (i === 3 ? 10 : 22)];
      const e: V = [k[0] + u * 5, k[1] - 13, k[2] + 8];
      m.add(`a3${n}`, [wr[0] + u * 6 * L, wr[1] - 2, wr[2] + 10], k, 4.6 * L, 4 * L, 3);
      m.add(`a3${n}`, k, e, 4.2 * L, 3 * L, 2.5);
      m.spike(e, [u * 0.2, -1, 0.35], 14, 2.9 * L, `a3${n}`, "bone", [0, -2, -6]);
    }
    if (o.legs) {
      const kn: V = [s * 30 * B, -88, 16];
      const an: V = [s * 30 * B, -118, -8];
      m.bone(`l1${n}`, "hips", [s * 16 * B, -60, -6]);
      m.bone(`l2${n}`, `l1${n}`, kn);
      m.add(`l1${n}`, [s * 16 * B, -60, -6], kn, 18 * L * B, 13 * L, 10);
      m.add(`l2${n}`, kn, an, 13 * L, 7.5 * L, 8);
      m.add(`l2${n}`, an, [s * 32 * B, -128, 12], 8 * L, 7.5 * L, 6);
      for (let i = -1; i <= 1; i += 1) {
        const t: V = [s * 32 * B + i * 8, -130, 24];
        m.add(`l2${n}`, [s * 32 * B, -127, 12], t, 6 * L, 4.4 * L, 3);
        m.spike(t, [i * 0.2, -0.35, 1], 12, 3 * L, `l2${n}`, "bone", [0, -4, 0]);
      }
    }
  }

  const long = { dragon: 30, lizard: 32, bat: 14, wolf: 27, jaw: 46 }[o.head];
  const wide = { dragon: 11, lizard: 11, bat: 8, wolf: 8, jaw: 14 }[o.head];
  const big = { dragon: 16, lizard: 14.5, bat: 15, wolf: 15, jaw: 17 }[o.head];
  const nose: V = [0, 44, 22 + long];
  m.add("head", [0, 50, 16], [0, 49, 22], big, big * 0.95, 10);
  m.add("head", [0, 48, 24], nose, wide + 1.5, wide * (o.head === "wolf" ? 0.62 : 0.78), 8);
  // Heavy brows give it a scowl; nostrils sit on the nose.
  for (const s of [-1, 1]) {
    m.add("head", [s * 3, 53, 32], [s * 12, 60, 22], 4.2, 3.6, 3);
    m.add("head", [s * 9, 45, 24], [s * 11, 42, 14], 6.5, 6, 5);
    m.cut("head", [s * wide * 0.35, 49.5, nose[2] + 3], [s * wide * 0.3, 48, nose[2]], 1.5, 1.2, 1.5);
  }
  m.add("jaw", [0, 35, 14], [0, 24, 18 + long * 0.9], 9.5, wide * 0.72, 5);
  m.cut("head", [0, 37, 24], [0, 34, 34 + long], wide * 0.62, wide * 0.86, 2.5);
  teeth(m, "head", 41 - wide * 0.24, nose[2] + 4, wide * 0.92, long * 0.8, -1, 6.5, 15);
  teeth(m, "jaw", 27 + wide * 0.32, 20 + long * 0.9, wide * 0.78, long * 0.72, 1, 5.6, 13);
  m.rod([[0, 32, 20], [0, 30, 20 + long * 0.5], [0, 32, 22 + long * 0.95], [0, 27, 30 + long]], (t) => 4 * (1 - t * 0.75), fixed("jaw"), "tongue", { flat: 0.45 });
  for (const s of [-1, 1]) m.ball(m.surface([s * 22, 56, 50], [s * 7, 51, 24]), 3.1, "head", "eye", 1, [1, 0.6, 0.8]);

  if (o.tail) {
    const pts: V[] = [[0, -58, -22], [0, -72, -52], [6, -76, -84], [14, -66, -114], [20, -48, -138], [22, -28, -156]];
    pts.forEach((p, i) => m.bone(`t${i}`, i ? `t${i - 1}` : "hips", p));
    m.rod(pts, (t) => (o.head === "bat" ? 6 : 17 * B) * (1 - t) ** 0.8 + 1, (t) => {
      const k = Math.min(4.999, t * 5);
      return [`t${Math.floor(k)}`, `t${Math.floor(k) + 1}`, k % 1];
    }, "skin", { sides: 10, steps: 24, tip: "dark" });
  }
  if (o.wings) wingsOn(m, o.wings, o.head === "bat" ? 26 : 40);
}

/** A line of spikes down the back. */
function crest(m: Sculptor, count: number, size: number, color: string, tip?: string): void {
  for (let i = 0; i < count; i += 1) {
    const t = i / (count - 1);
    const y = 58 - t * 112;
    const at = m.surface([0, y, -90], [0, y, y > 26 ? 12 : 0]);
    const s = size * (0.55 + Math.sin(Math.min(1, t * 1.15) * Math.PI) * 0.75);
    m.spike(at, [0, 0.55, -1], s, s * 0.2, y > 40 ? "head" : y > 22 ? "neck" : y > -14 ? "chest" : y > -40 ? "spine" : "hips", color, [0, s * 0.18, -2], tip);
  }
}

/** Glowing boils scattered over shoulders and back. */
function spots(m: Sculptor, count: number, r: number): void {
  for (let i = 0; i < count; i += 1) {
    const w = (hash2(i, 3, 81) - 0.5) * 5.2 + Math.PI;
    const y = -30 + hash2(i, 4, 82) * 62;
    const at = m.surface([Math.sin(w) * 110, y + 24, Math.cos(w) * 110], [Math.sin(w) * 6, y, Math.cos(w) * 6 - 4]);
    const s = r * (0.5 + hash2(i, 5, 83) * 0.9);
    const arm = Math.abs(at[0]) > 34;
    m.ball(at, s, arm ? (at[0] < 0 ? (at[1] > -8 ? "a1L" : "a2L") : at[1] > -8 ? "a1R" : "a2R") : y > -16 ? "chest" : "spine", "glow", 0.75, [1, 1, 0.8]);
  }
}

/** A curled arm with suckers. Its bones are named after it. */
function tentacle(m: Sculptor, name: string, parent: string, pts: V[], r: number): void {
  pts.forEach((p, i) => m.bone(`${name}${i}`, i ? `${name}${i - 1}` : parent, p));
  const n = pts.length - 1;
  const bones = (t: number): readonly [string, string, number] => {
    const k = Math.min(n - 0.001, t * n);
    return [`${name}${Math.floor(k)}`, `${name}${Math.floor(k) + 1}`, k % 1];
  };
  m.rod(pts, (t) => r * (1 - t) ** 0.75 + 0.7, bones, "skin", { sides: 10, steps: n * 5, tip: "belly" });
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  for (let i = 2; i < n * 4; i += 1) {
    const t = i / (n * 4 + 1);
    const p = c.getPoint(t);
    const g = c.getTangent(t);
    const s = r * (1 - t) ** 0.75;
    // Suckers sit on the side the arm curls towards.
    const side = new THREE.Vector3(-p.x, 0, -p.z).normalize().addScaledVector(g, -g.dot(new THREE.Vector3(-p.x, 0, -p.z).normalize())).normalize();
    m.ball([p.x + side.x * s * 0.85, p.y + side.y * s * 0.85, p.z + side.z * s * 0.85], s * 0.36, bones(t)[0], i % 4 === 0 ? "glow" : "belly", i % 4 === 0 ? 0.6 : 0);
  }
}

function sculpt(kind: MonsterKind): Sculptor {
  const m = new Sculptor(MONSTERS[kind]);
  if (kind === "titan") {
    beast(m, { bulk: 1.08, limb: 1.08, head: "dragon", wings: 178, legs: true, tail: true });
    for (const s of [-1, 1]) {
      m.rod([[s * 9, 58, 14], [s * 26, 66, 6], [s * 34, 84, 8], [s * 25, 103, 20]], (t) => 6.4 * (1 - t) ** 0.7 + 0.2, fixed("head"), "bone", { sides: 10, steps: 26, ridged: 0.07 });
      m.rod([[s * 13, 45, 10], [s * 27, 42, 8], [s * 31, 30, 18], [s * 25, 25, 30]], (t) => 4 * (1 - t) ** 0.7 + 0.2, fixed("head"), "bone", { sides: 8, steps: 18, ridged: 0.07 });
      // Cheek fins and shoulder spikes.
      for (let i = 0; i < 4; i += 1) m.spike([s * 13, 50 - i * 5, 12], [s, 0.5 - i * 0.4, -0.7], 22 - i * 3, 2.2, "head", "belly", [0, 0, -4], "skin");
      for (let i = 0; i < 5; i += 1) m.spike(m.surface([s * (60 - i * 4), 70 - i * 9, -20 + i * 9], [s * 38, 14, -4]), [s * (0.5 + i * 0.16), 1 - i * 0.2, -0.3 + i * 0.12], 21 - i * 2.4, 4.6, s < 0 ? "a1L" : "a1R");
    }
    crest(m, 13, 24, "bone");
    spots(m, 16, 3.6);
  } else if (kind === "brine") {
    beast(m, { bulk: 1, limb: 0.98, head: "lizard", legs: false, tail: true });
    crest(m, 14, 34, "bone", "glow");
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i += 1) m.spike([s * 12, 56 - i * 6, 14], [s, 0.6 - i * 0.45, -0.6], 24 - i * 2, 2.4, "head", "bone", [0, 0, -5], "glow");
      for (let i = 0; i < 5; i += 1) m.spike(m.surface([s * 90, -10 - i * 5, 2 + i * 9], [s * 54, -22 - i * 3, 8 + i * 8]), [s, 0.35, -0.5], 17 - i * 2, 2.6, s < 0 ? "a2L" : "a2R", "bone", [0, 0, -4], "glow");
    }
    spots(m, 9, 2.6);
  } else if (kind === "nightfang" || kind === "bat") {
    beast(m, { bulk: 0.72, limb: 0.66, head: "bat", wings: 172, legs: true, tail: true });
    for (const s of [-1, 1]) {
      m.rod([[s * 9, 57, 14], [s * 17, 74, 10], [s * 23, 94, 6]], (t) => 8.5 * Math.sin(Math.min(1, t * 1.05 + 0.22) * Math.PI) ** 0.8 + 0.2, fixed("head"), "skin", { sides: 9, steps: 12, flat: 0.35, tip: "belly" });
    }
    crest(m, 11, 12, "dark");
  } else if (kind === "grimhowl") {
    beast(m, { bulk: 1.02, limb: 1.04, head: "wolf", legs: true, tail: false });
    for (const s of [-1, 1]) m.rod([[s * 10, 58, 12], [s * 15, 70, 8], [s * 17, 84, 4]], (t) => 6.4 * (1 - t) ** 0.8 + 0.2, fixed("head"), "skin", { sides: 8, flat: 0.45, tip: "dark" });
    // Matted fur: hundreds of tufts that lie along the body.
    for (let i = 0; i < 340; i += 1) {
      const w = (hash2(i, 1, 91) - 0.5) * 5 + Math.PI;
      const y = -58 + hash2(i, 2, 92) * 116;
      const at = m.surface([Math.sin(w) * 120, y + 10, Math.cos(w) * 120], [0, y, y > 30 ? 12 : -3]);
      if (at[2] > 26 && at[1] < 30) continue;
      const arm = Math.abs(at[0]) > 38;
      m.spike(at, [Math.sin(w) * 0.8, -0.55, Math.cos(w) * 0.8 - 0.25], 9 + hash2(i, 6, 94) * 9, 2.6, arm ? (at[1] > -10 ? "a1" : "a2") + (at[0] < 0 ? "L" : "R") : y > 40 ? "head" : y > 22 ? "neck" : y > -14 ? "chest" : y > -40 ? "spine" : "hips", "skin", [0, -5, 0], "dark");
    }
  } else if (kind === "rotjaw") {
    beast(m, { bulk: 1.06, limb: 1.02, head: "jaw", legs: true, tail: true });
    crest(m, 12, 30, "bone");
    spots(m, 34, 6);
    [[-1, 26, 24], [1, 26, 24], [-1, 6, 26], [1, 4, 26]].forEach(([s, y, z], i) => {
      tentacle(m, `k${i}_`, "chest", [[s * 14, y, z - 14], [s * 26, y - 4, z + 14], [s * 34, y - 16, z + 34], [s * 30, y - 24, z + 54], [s * 22, y - 14, z + 68]], 4.6);
    });
  } else if (kind === "gloommaw") {
    m.bone("hips", null, [0, -50, -10]);
    m.bone("chest", "hips", [0, -20, -14]);
    m.bone("jaw", "chest", [0, -8, 6]);
    m.add("chest", [0, -34, -22], [0, 14, -22], 38, 40, 14);
    m.add("chest", [0, 14, -26], [0, 34, 26], 38, 24, 14);
    m.add("jaw", [0, -20, 4], [0, -14, 44], 26, 17, 10);
    m.add("hips", [0, -70, -16], [0, -40, -16], 46, 42, 14);
    m.cut("chest", [0, 6, 0], [0, 12, 74], 17, 25, 4);
    for (let i = 0; i < 26; i += 1) {
      const w = (i / 26) * Math.PI * 2;
      const up = Math.sin(w) > 0;
      const p = m.surface([Math.cos(w) * 17, 10 + Math.sin(w) * 17, 96], [Math.cos(w) * 27, 10 + Math.sin(w) * 27, 0]);
      m.spike(p, [-Math.cos(w) * 0.55, -Math.sin(w) * 0.55, 1], 15 + hash2(i, 1, 71) * 9, 2.8, up ? "chest" : "jaw", "bone", [-Math.cos(w) * 7, -Math.sin(w) * 7, 0]);
    }
    m.rod([[0, 0, 6], [0, -4, 34], [5, 4, 58], [-3, 16, 72]], (t) => 7 * (1 - t * 0.8), fixed("jaw"), "tongue", { flat: 0.5, sides: 9 });
    for (const s of [-1, 1]) for (let i = 0; i < 3; i += 1) m.ball(m.surface([s * 90, 40 + i * 14, 50 - i * 22], [s * 12, 26 + i * 4, 6 - i * 16]), 4.6 - i * 0.8, "chest", "eye", 1);
    for (let i = 0; i < 26; i += 1) {
      const w = hash2(i, 1, 61) * 4.4 + Math.PI - 2.2;
      const y = -26 + hash2(i, 2, 62) * 76;
      m.ball(m.surface([Math.sin(w) * 120, y + 18, Math.cos(w) * 120 - 20], [0, y * 0.7, -20]), 3 + hash2(i, 3, 63) * 5, "chest", "glow", 0.8, [1, 1, 0.75]);
    }
    for (let a = 0; a < 9; a += 1) {
      const w = (a / 9) * Math.PI * 2 + 0.35;
      const [x, z] = [Math.sin(w), Math.cos(w)];
      const h = 40 + hash2(a, 7, 66) * 62;
      const q = 34 + hash2(a, 8, 67) * 16;
      tentacle(m, `k${a}_`, "hips", [[x * 26, -62, z * 26 - 14], [x * 60, -58, z * 60 - 10], [x * 92, -44, z * 92 - 8], [x * 108, -44 + h * 0.4, z * 108], [x * 104, -44 + h * 0.85, z * 104], [x * (104 - q * 0.6), -44 + h * 1.15, z * (104 - q * 0.6)], [x * (104 - q), -48 + h, z * (104 - q)]], 12);
    }
  } else {
    // The serpent: a head on a chain of bones that follow each other like links.
    for (let i = 0; i < LINKS; i += 1) m.bone(`s${i}`, null, [0, 0, -i * LINK]);
    m.add("s0", [0, 1, -4], [0, 1, 8], 8, 7, 5);
    m.add("s0", [0, 2, 6], [0, 1, 24], 6, 4.4, 4);
    m.add("s0", [0, -3, 0], [0, -6, 20], 4.6, 3, 2);
    m.cut("s0", [0, -2.4, 10], [0, -3, 32], 2.4, 3.6, 1);
    for (const s of [-1, 1]) {
      m.add("s0", [s * 2, 6, 10], [s * 6, 8, 3], 2.2, 1.8, 2);
      m.ball(m.surface([s * 16, 8, 20], [s * 3, 4, 5]), 1.9, "s0", "eye", 1);
      for (let i = 0; i < 4; i += 1) m.spike([s * 6, 5 - i * 3, -2], [s, 0.7 - i * 0.5, -0.7], 13, 1.2, "s0", "bone", [0, 0, -3], "glow");
    }
    teeth(m, "s0", 0.4, 27, 4.2, 14, -1, 3.2, 11);
    teeth(m, "s0", -4.6, 22, 3, 12, 1, 2.8, 9);
    const pts = Array.from({ length: LINKS }, (_, i): V => [0, 0, -i * LINK]);
    m.rod(pts, (t) => (t < 0.35 ? 7 + t * 9 : 10.2 * (1 - ((t - 0.35) / 0.65) ** 1.4)) + 0.4, (t) => {
      const k = Math.min(LINKS - 1.001, t * (LINKS - 1));
      return [`s${Math.floor(k)}`, `s${Math.floor(k) + 1}`, k % 1];
    }, "skin", { sides: 12, steps: LINKS * 4, tip: "dark" });
    for (let i = 1; i < LINKS * 2 - 5; i += 1) {
      const z = -i * LINK * 0.5;
      m.spike([0, 7.5 - Math.max(0, i / (LINKS * 2) - 0.4) * 9, z], [0, 1, -0.7], 11 * (1 - i / (LINKS * 2.4)) + 2, 1.7, `s${Math.min(LINKS - 1, Math.round(i / 2))}`, "bone", [0, 0, -3], "glow");
    }
  }
  return m;
}

const LINKS = 14;
const LINK = 9;
const CELL: Record<MonsterKind, number> = { brine: 2.3, nightfang: 1.9, titan: 2.3, gloommaw: 2.5, grimhowl: 2.3, rotjaw: 2.3, bat: 3, serpent: 0.95, razorfin: 1 };

/** Grows species in the background and keeps them. */
export class Lair {
  private readonly bodies = new Map<MonsterKind, Body>();
  private readonly jobs: Array<[MonsterKind, Generator<void, Body>]> = [];

  /** Starts growing a species, if that has not happened yet. */
  public order(kind: MonsterKind): void {
    if (this.bodies.has(kind) || this.jobs.some(([k]) => k === kind)) return;
    this.jobs.push([kind, sculpt(kind).build(CELL[kind])]);
  }

  /** Works for a few milliseconds. */
  public work(ms: number): void {
    const end = performance.now() + ms;
    while (this.jobs.length > 0 && performance.now() < end) {
      const [kind, job] = this.jobs[0];
      const r = job.next();
      if (!r.done) continue;
      this.bodies.set(kind, r.value);
      this.jobs.shift();
    }
  }

  /** A crude cast of a species, ready in a blink: enough to get its shaders compiled. */
  public cast(kind: MonsterKind): Body {
    const job = sculpt(kind).build(12);
    for (;;) {
      const r = job.next();
      if (r.done) return r.value;
    }
  }

  public has(kind: MonsterKind): boolean {
    return this.bodies.has(kind);
  }

  /** The finished species; finishes it at once if it is needed early. */
  public get(kind: MonsterKind): Body {
    this.order(kind);
    while (!this.bodies.has(kind)) this.work(1000);
    return this.bodies.get(kind)!;
  }

  public dispose(): void {
    for (const b of this.bodies.values()) {
      b.skin.dispose();
      b.wings?.dispose();
    }
    this.bodies.clear();
    this.jobs.length = 0;
  }
}

/* -------------------------------- Creature -------------------------------- */

const SKIN_PARS = `
varying vec3 vRaw; varying vec2 vMark; uniform sampler2D uNoise; uniform float uStruck, uPulse;
vec4 hide(vec3 p, vec3 n, float s){ vec3 w = pow(abs(n), vec3(3.0)); w /= w.x + w.y + w.z; return texture2D(uNoise, p.zy * s) * w.x + texture2D(uNoise, p.xz * s) * w.y + texture2D(uNoise, p.xy * s) * w.z; }`;

/** What the engine asks of every living enemy. */
export interface Beast {
  readonly root: THREE.Group;
  readonly spec: MonsterSpec;
  mouth: number;
  air: number;
  update(time: number, rage: number, flash: number): void;
  slither(head: THREE.Vector3, dir: THREE.Vector3): void;
  muzzle(out: THREE.Vector3): THREE.Vector3;
  dispose(): void;
}

/** One living monster: its own bones and moods, on a shared body. */
export class Monster implements Beast {
  public readonly root = new THREE.Group();
  public readonly spec: MonsterSpec;
  /** 0 shut, 1 wide open. The engine opens it for roars and attacks. */
  public mouth = 0;
  /** 0 standing, 1 flying. */
  public air = 0;
  private readonly bones: THREE.Bone[];
  private readonly u = { uStruck: { value: 0 }, uPulse: { value: 0 }, uNoise: { value: null as THREE.Texture | null } };
  private readonly mats: THREE.MeshStandardMaterial[] = [];
  private readonly skeleton: THREE.Skeleton;
  private readonly seed = Math.random() * 40;
  private readonly trail: THREE.Vector3[] = [];

  constructor(public readonly kind: MonsterKind, private readonly body: Body, noise: THREE.Texture, private readonly world: Record<string, THREE.IUniform>) {
    this.spec = body.spec;
    this.u.uNoise.value = noise;
    const inner = new THREE.Group();
    inner.scale.setScalar(this.spec.size);
    this.bones = body.names.map(() => new THREE.Bone());
    body.parents.forEach((p, i) => {
      const [at, from] = [body.rest[i], p < 0 ? [0, 0, 0] : body.rest[p]];
      this.bones[i].position.set(at[0] - from[0], at[1] - from[1], at[2] - from[2]);
      (p < 0 ? inner : this.bones[p]).add(this.bones[i]);
    });
    inner.updateMatrixWorld(true);
    // Rest matrices without the scale of the group around the bones.
    const inverse = body.rest.map((r) => new THREE.Matrix4().makeTranslation(-r[0], -r[1], -r[2]));
    this.skeleton = new THREE.Skeleton(this.bones, inverse);
    const mesh = (g: THREE.BufferGeometry, m: THREE.MeshStandardMaterial): void => {
      const o = new THREE.SkinnedMesh(g, m);
      o.bind(this.skeleton, new THREE.Matrix4());
      o.frustumCulled = false;
      o.castShadow = o.receiveShadow = false;
      this.mats.push(m);
      inner.add(o);
    };
    mesh(body.skin, this.hide());
    if (body.wings) mesh(body.wings, this.leather(this.spec.wing ?? this.spec.skin));
    this.root.add(inner);
  }

  private hide(): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.52, metalness: 0.02, envMapIntensity: 0.9 });
    // Those from the sea are dripping wet: sky, clouds, sun and waves are mirrored in their skin.
    const wet = this.spec.home === "sea";
    m.customProgramCacheKey = () => `hide-${wet}`;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, wet ? traceUniforms(this.world) : {}, this.u);
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 aMark; varying vec3 vRaw; varying vec2 vMark;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvRaw = position; vMark = aMark;");
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", `#include <common>\n${SKIN_PARS}`)
        .replace("#include <color_fragment>", `#include <color_fragment>
          vec3 rn = normalize(cross(dFdx(vRaw), dFdy(vRaw)) + 0.00001); float soft = 1.0 - vMark.y;
          vec4 h1 = hide(vRaw, rn, 0.021), h2 = hide(vRaw, rn, 0.075);
          float lump = h1.b * 0.55 + h2.b * 0.45;
          /* Pale scars and worn ridges, dark filth in the folds. */
          diffuseColor.rgb *= mix(1.0, 0.42 + 1.1 * lump, soft) * mix(1.0, 0.8 + 0.4 * h2.a, soft);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.55, 0.5, 0.6), soft * smoothstep(0.5, 0.3, h1.b));`.replace("smoothstep(0.5, 0.3, h1.b)", "(1.0 - smoothstep(0.3, 0.5, h1.b))"))
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(0.38, clamp(0.32 + 0.5 * lump, 0.2, 0.9), soft);")
        .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
          { /* Warts and wrinkles, from the slope of the same noise. */
            float hgt = (lump * 1.6 + h2.a * 0.12) * soft * 1.5; vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
            vec3 r1 = cross(dy, normal), r2 = cross(normal, dx); float det = dot(dx, r1);
            vec3 g = sign(det) * (dFdx(hgt) * r1 + dFdy(hgt) * r2); normal = normalize(max(abs(det), 0.000001) * normal - g); }`)
        .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
          totalEmissiveRadiance += vColor.rgb * vMark.x * (2.2 + 1.6 * uPulse) + (vec3(0.9, 0.25, 0.1) + vColor.rgb) * uStruck * 0.7;`);
      if (!wet) return;
      s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${WET.pars}`).replace("#include <project_vertex>", `#include <project_vertex>\n${WET.vertex}`);
      s.fragmentShader = s.fragmentShader
        .replace(SKIN_PARS, SKIN_PARS.replace("uniform sampler2D uNoise;", ""))
        .replace("#include <common>", `#include <common>\n${TRACE_FN}\n${WET.pars}`)
        .replace("#include <opaque_fragment>", `${WET.fragment(0.85)}\n#include <opaque_fragment>`);
    };
    return m;
  }

  private leather(color: string): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.66, side: THREE.DoubleSide, alphaTest: 0.5, map: this.u.uNoise.value });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.u);
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform float uStruck;")
        .replace("#include <map_fragment>", `
          vec4 wn = texture2D(map, vMapUv * vec2(0.33, 0.4)); vec4 wf = texture2D(map, vMapUv * vec2(1.3, 0.9) + 0.3); float lane = fract(vMapUv.x);
          /* Veins branch out from the finger bones; the rim is torn. */
          float vein = 1.0 - smoothstep(0.0, 0.035, abs(wf.b - 0.5)); float rim = min(lane, 1.0 - lane);
          diffuseColor.rgb *= (0.5 + 0.9 * wn.b) * mix(1.0, 0.55, vein * 0.7) * mix(0.55, 1.0, smoothstep(0.0, 0.16, rim));
          diffuseColor.a = 1.0 - smoothstep(0.02, 0.03, (wf.b - 0.66) * smoothstep(0.55, 0.9, vMapUv.y) + max(0.0, vMapUv.y - 0.965 + wn.a * 0.03));`)
        /* Thin skin lets some sun through. */
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * (0.16 + uStruck * 0.8);");
    };
    return m;
  }

  private turn(name: string, x: number, y: number, z: number): void {
    const i = this.body.names.indexOf(name);
    if (i >= 0) this.bones[i].rotation.set(x, y, z);
  }

  public update(time: number, rage: number, flash: number): void {
    const t = time + this.seed;
    this.u.uStruck.value = flash;
    this.u.uPulse.value = Math.sin(t * 3.2) * 0.5 + rage;
    if (this.kind === "serpent") return;
    const s = Math.sin;
    const v = 1 + rage * 0.7;
    const open = this.mouth;
    const fly = this.air;
    if (this.kind === "gloommaw") {
      this.turn("chest", s(t * 0.9) * 0.06 - open * 0.22, s(t * 0.5) * 0.12, s(t * 0.7) * 0.05);
      this.turn("jaw", 0.05 + open * 0.42 + s(t * 2.1) * 0.05, 0, 0);
    } else {
      const hunch = this.kind === "rotjaw" ? 0.34 : this.kind === "grimhowl" ? 0.22 : 0.05;
      const flat = fly * (this.kind === "titan" ? 0.35 : 0.62);
      this.turn("hips", flat, 0, s(t * 0.8) * 0.02);
      this.turn("spine", hunch + s(t * 1.3 * v) * 0.03, s(t * 0.55) * 0.08, 0);
      this.turn("chest", hunch * 0.6 + s(t * 1.3 * v + 0.6) * 0.035 - open * 0.12, s(t * 0.55 + 0.5) * 0.1, 0);
      this.turn("neck", -hunch * 0.7 - flat * 0.4 - open * 0.1, s(t * 0.7) * 0.16, s(t * 0.9) * 0.05);
      this.turn("head", -hunch * 0.6 - flat * 0.4 - open * 0.26 + s(t * 1.1) * 0.05, s(t * 0.7 + 0.7) * 0.16, 0);
      this.turn("jaw", -0.16 + open * 0.62 + s(t * 2.3) * 0.045, 0, 0);
      for (const side of [-1, 1]) {
        const n = side < 0 ? "L" : "R";
        const p = t * 1.05 * v + (side < 0 ? 0 : 2.4);
        // Raking swings: up and out, then down and in. Thrown wide while it roars.
        this.turn(`a1${n}`, -0.12 + s(p) * 0.34 - open * 0.5 + fly * 0.5, side * (0.1 + open * 0.3), side * (0.12 + s(p * 0.7) * 0.12 + open * 0.4));
        this.turn(`a2${n}`, -0.1 + s(p - 0.7) * 0.3 - open * 0.25, 0, side * s(p * 0.9) * 0.1);
        this.turn(`a3${n}`, s(p - 1.3) * 0.4 + open * 0.4, 0, 0);
        this.turn(`l1${n}`, s(t * 1.4 + side) * 0.05 + fly * 0.35, 0, side * 0.05);
        this.turn(`l2${n}`, fly * 0.6 + s(t * 1.7 + side) * 0.08 * fly, 0, 0);
        const beat = t * (this.kind === "bat" ? 11 : 4.6) * (fly > 0.5 ? 1 : 0.32);
        const deep = fly > 0.5 ? 0.62 : 0.14;
        // The outer wing lags behind the inner one.
        this.turn(`w1${n}`, 0, side * s(beat + 0.6) * 0.12, side * (s(beat) * deep + (1 - fly) * 0.22));
        this.turn(`w2${n}`, 0, side * (1 - fly) * 0.25, side * s(beat - 0.75) * deep * 0.6);
        this.turn(`w3${n}`, 0, side * (1 - fly) * 0.35, side * s(beat - 1.5) * deep * 0.75);
      }
      for (let i = 0; i < 6; i += 1) this.turn(`t${i}`, s(t * 1.2 - i * 0.55) * 0.1, s(t * 1.5 * v - i * 0.7) * 0.2, 0);
    }
    for (let a = 0; a < 9; a += 1) {
      for (let i = 1; i < 7; i += 1) this.turn(`k${a}_${i}`, s(t * 1.3 * v - i * 0.6 + a * 1.9) * 0.17, s(t * 0.8 + a) * 0.06, s(t * 1.1 * v - i * 0.5 + a * 2.7) * 0.19);
    }
  }

  /** Lays the serpent's body along the path its head took. */
  public slither(head: THREE.Vector3, dir: THREE.Vector3): void {
    const tr = this.trail;
    if (tr.length === 0 || tr[0].distanceTo(head) > 200) {
      tr.length = 0;
      for (let i = 0; i < 90; i += 1) tr.push(head.clone().addScaledVector(dir, -i * 2));
    }
    if (tr[0].distanceTo(head) > 2) {
      tr.unshift(head.clone());
      if (tr.length > 110) tr.pop();
    }
    this.root.position.set(0, 0, 0);
    this.root.rotation.set(0, 0, 0);
    const look = new THREE.Vector3().copy(dir);
    const up = new THREE.Vector3(0, 1, 0);
    const m = new THREE.Matrix4();
    let [k, run] = [0, 0];
    const p = head.clone();
    let from = head.clone();
    for (let i = 0; i < LINKS; i += 1) {
      if (i > 0) {
        while (k < tr.length - 1 && run < i * LINK * this.spec.size) {
          run += from.distanceTo(tr[k]);
          from = tr[k];
          k += 1;
        }
        const prev = p.clone();
        p.copy(from);
        look.subVectors(prev, p);
        if (look.lengthSq() < 1e-4) look.copy(dir);
        look.normalize();
      }
      const b = this.bones[i];
      b.position.copy(p).divideScalar(this.spec.size);
      m.lookAt(look, up.clone().set(0, 0, 0), up);
      b.quaternion.setFromRotationMatrix(m);
    }
  }

  /** Where its shots come from. */
  public muzzle(out: THREE.Vector3): THREE.Vector3 {
    const i = this.body.names.indexOf(this.kind === "serpent" ? "s0" : this.kind === "gloommaw" ? "chest" : "jaw");
    return this.bones[i].localToWorld(out.set(0, this.kind === "gloommaw" ? 30 : 0, this.kind === "serpent" ? 26 : this.kind === "gloommaw" ? 80 : 30));
  }

  public dispose(): void {
    for (const m of this.mats) m.dispose();
    this.skeleton.dispose();
  }
}
