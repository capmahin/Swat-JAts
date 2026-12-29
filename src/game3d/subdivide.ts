/**
 * Subdivision surfaces after Catmull and Clark. A coarse cage of four-sided faces goes in, a
 * smooth skin comes out: every round splits each face in four and pulls the points towards the
 * average of their neighbours. Edges marked sharp keep their crease.
 */
import * as THREE from "three";

type P = readonly [number, number, number];
/** More points than any cage has. */
const MANY = 1 << 24;

export class Cage {
  /** x, y, z, then the same point while the shape is still a stack of plain boxes, then a free weight. */
  public points: number[][] = [];
  public faces: number[][] = [];
  /** What each face is made of; picks the mesh it ends up in. */
  public parts: number[] = [];
  private creases = new Map<number, number>();

  public point(at: P, box: P = at, weight = 0): number {
    this.points.push([...at, ...box, weight]);
    return this.points.length - 1;
  }

  public face(part: number, ...ring: number[]): number {
    this.faces.push(ring);
    this.parts.push(part);
    return this.faces.length - 1;
  }

  private static key(a: number, b: number): number {
    return a < b ? a * MANY + b : b * MANY + a;
  }

  /** Keeps the edges along a line of points sharp for this many rounds. */
  public crease(line: readonly number[], rounds = 9): void {
    for (let i = 1; i < line.length; i += 1) this.creases.set(Cage.key(line[i - 1], line[i]), rounds);
  }

  /**
   * Rows of points become a tube of faces, as if boxes were stacked end to end. `part` names the
   * material of the strip between two neighbours, or -1 to leave it open.
   */
  public stack(rings: readonly (readonly number[])[], part: (ring: number, side: number) => number): void {
    for (let r = 1; r < rings.length; r += 1) {
      const n = rings[r].length;
      for (let i = 0; i < n; i += 1) {
        const p = part(r - 1, i);
        if (p >= 0) this.face(p, rings[r - 1][i], rings[r - 1][(i + 1) % n], rings[r][(i + 1) % n], rings[r][i]);
      }
    }
  }

  /** Pulls a face out of the surface, like the next box on the stack, and returns the new outer face. */
  public extrude(face: number, move: (p: number[], i: number) => P, part = this.parts[face], weight?: number): number {
    const old = this.faces[face];
    const ring = old.map((k, i) => {
      const at = move(this.points[k], i);
      return this.point(at, at, weight ?? this.points[k][6]);
    });
    old.forEach((k, i) => this.face(part, k, old[(i + 1) % old.length], ring[(i + 1) % old.length], ring[i]));
    this.faces[face] = ring;
    this.parts[face] = part;
    return face;
  }

  /** One round. Written with plain loops and number keys: this is most of the work of making a boat or a bike. */
  private refine(): Cage {
    const out = new Cage();
    const { points, faces } = this;
    const dim = points[0].length;
    const mids = faces.map((f) => {
      const m = new Array<number>(dim);
      for (let k = 0; k < dim; k += 1) {
        let s = 0;
        for (let i = 0; i < f.length; i += 1) s += points[f[i]][k];
        m[k] = s / f.length;
      }
      return m;
    });
    const at = new Map<number, number>();
    const [ends, other]: [number[], number[]] = [[], []];
    const [count, left, right]: [number[], number[], number[]] = [[], [], []];
    const facesAt: number[][] = points.map(() => []);
    const edgesAt: number[][] = points.map(() => []);
    for (let n = 0; n < faces.length; n += 1) {
      const f = faces[n];
      for (let i = 0; i < f.length; i += 1) {
        const a = f[i];
        const b = f[(i + 1) % f.length];
        const key = Cage.key(a, b);
        let e = at.get(key);
        if (e === undefined) {
          at.set(key, (e = ends.length));
          ends.push(a);
          other.push(b);
          count.push(0);
          left.push(-1);
          right.push(-1);
          edgesAt[a].push(e);
          edgesAt[b].push(e);
        }
        if (count[e] === 0) left[e] = n;
        else if (count[e] === 1) right[e] = n;
        count[e] += 1;
        facesAt[a].push(n);
      }
    }
    const hard = ends.map((a, e) => (count[e] < 2 ? 9 : this.creases.get(Cage.key(a, other[e])) ?? 0));
    const half = ends.map((a, e) => {
      const [p, q] = [points[a], points[other[e]]];
      const m = new Array<number>(dim);
      for (let k = 0; k < dim; k += 1) m[k] = (p[k] + q[k]) / 2;
      return m;
    });

    for (let i = 0; i < points.length; i += 1) {
      const p = points[i];
      const near = edgesAt[i];
      const [round, n] = [facesAt[i], facesAt[i].length];
      const made = p.slice();
      out.points.push(made);
      if (near.length === 0) continue;
      let [sharp, s0, s1] = [0, -1, -1];
      for (const e of near) {
        if (hard[e] <= 0) continue;
        if (sharp === 0) s0 = e;
        else if (sharp === 1) s1 = e;
        sharp += 1;
      }
      if (sharp > 2) continue;
      // The box shape and the weight only get finer, never rounder: only the place itself moves.
      for (let k = 0; k < 3; k += 1) {
        let [q, r] = [0, 0];
        for (let j = 0; j < n; j += 1) q += mids[round[j]][k];
        for (let j = 0; j < near.length; j += 1) r += half[near[j]][k];
        const soft = (q / n + 2 * (r / near.length) + (n - 3) * p[k]) / n;
        if (sharp < 2) {
          made[k] = soft;
          continue;
        }
        const [e0, e1] = [points[ends[s0] === i ? other[s0] : ends[s0]], points[ends[s1] === i ? other[s1] : ends[s1]]];
        const line = (6 * p[k] + e0[k] + e1[k]) / 8;
        made[k] = soft + (line - soft) * Math.min(1, (hard[s0] + hard[s1]) / 2);
      }
    }
    const mid0 = out.points.length;
    for (const m of mids) out.points.push(m);
    const edge0 = out.points.length;
    for (let e = 0; e < ends.length; e += 1) {
      const flat = half[e];
      const s = hard[e];
      const made = flat.slice();
      const [p, q] = [points[ends[e]], points[other[e]]];
      for (let k = 0; k < 3; k += 1) {
        const soft = count[e] < 2 ? flat[k] : (p[k] + q[k] + mids[left[e]][k] + mids[right[e]][k]) / 4;
        made[k] = soft + (flat[k] - soft) * Math.min(1, s);
      }
      out.points.push(made);
      if (s > 1) out.crease([ends[e], edge0 + e, other[e]], s - 1);
    }
    for (let n = 0; n < faces.length; n += 1) {
      const f = faces[n];
      let last = edge0 + at.get(Cage.key(f[0], f[f.length - 1]))!;
      for (let i = 0; i < f.length; i += 1) {
        const next = edge0 + at.get(Cage.key(f[i], f[(i + 1) % f.length]))!;
        out.faces.push([f[i], next, mid0 + n, last]);
        out.parts.push(this.parts[n]);
        last = next;
      }
    }
    return out;
  }

  /** The smooth skin after some rounds, one geometry per part. Shading breaks only where faces meet at more than `angle` degrees. */
  public build(rounds: number, parts: number, angle = 38): THREE.BufferGeometry[] {
    let c: Cage = this;
    for (let i = 0; i < rounds; i += 1) c = c.refine();
    const normals = c.faces.map((f) => {
      const [a, b, d, e] = f.map((k) => c.points[k]);
      const [ux, uy, uz] = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
      const [vx, vy, vz] = [e[0] - b[0], e[1] - b[1], e[2] - b[2]];
      return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    });
    const unit = normals.map((n) => {
      const l = Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) || 1;
      return [n[0] / l, n[1] / l, n[2] / l];
    });
    const around: number[][] = c.points.map(() => []);
    c.faces.forEach((f, n) => f.forEach((k) => around[k].push(n)));
    const limit = Math.cos((angle * Math.PI) / 180);
    return Array.from({ length: parts }, (_, part) => {
      const seen = new Map<number, number>();
      const pos: number[] = [];
      const box: number[] = [];
      const nor: number[] = [];
      const wgt: number[] = [];
      const idx: number[] = [];
      c.faces.forEach((f, n) => {
        if (c.parts[n] !== part) return;
        const ids = f.map((k) => {
          let [x, y, z] = [0, 0, 0];
          for (const m of around[k]) {
            if (unit[m][0] * unit[n][0] + unit[m][1] * unit[n][1] + unit[m][2] * unit[n][2] < limit) continue;
            x += normals[m][0];
            y += normals[m][1];
            z += normals[m][2];
          }
          const l = Math.sqrt(x * x + y * y + z * z) || 1;
          const key = ((k * 128 + 64 + Math.round((x / l) * 50)) * 128 + 64 + Math.round((y / l) * 50)) * 128 + 64 + Math.round((z / l) * 50);
          let id = seen.get(key);
          if (id === undefined) {
            seen.set(key, (id = pos.length / 3));
            const p = c.points[k];
            pos.push(p[0], p[1], p[2]);
            box.push(p[3], p[4], p[5]);
            wgt.push(p[6]);
            nor.push(x / l, y / l, z / l);
          }
          return id;
        });
        idx.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
      });
      const g = new THREE.BufferGeometry();
      if (pos.length === 0) return g;
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute("aBox", new THREE.Float32BufferAttribute(box, 3));
      g.setAttribute("aWeight", new THREE.Float32BufferAttribute(wgt, 1));
      g.setIndex(idx);
      return g;
    });
  }
}
