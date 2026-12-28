/**
 * Subdivision surfaces after Catmull and Clark. A coarse cage of four-sided faces goes in, a
 * smooth skin comes out: every round splits each face in four and pulls the points towards the
 * average of their neighbours. Edges marked sharp keep their crease.
 */
import * as THREE from "three";

type P = readonly [number, number, number];

export class Cage {
  /** x, y, z, then the same point while the shape is still a stack of plain boxes, then a free weight. */
  public points: number[][] = [];
  public faces: number[][] = [];
  /** What each face is made of; picks the mesh it ends up in. */
  public parts: number[] = [];
  private creases = new Map<string, number>();

  public point(at: P, box: P = at, weight = 0): number {
    this.points.push([...at, ...box, weight]);
    return this.points.length - 1;
  }

  public face(part: number, ...ring: number[]): number {
    this.faces.push(ring);
    this.parts.push(part);
    return this.faces.length - 1;
  }

  private static key(a: number, b: number): string {
    return a < b ? `${a}_${b}` : `${b}_${a}`;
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

  private refine(): Cage {
    const out = new Cage();
    const dim = this.points[0].length;
    const mean = (list: readonly (readonly number[])[]): number[] => Array.from({ length: dim }, (_, k) => list.reduce((s, p) => s + p[k], 0) / list.length);
    // The box shape and the weight only get finer, never rounder.
    const plain = (soft: number[], flat: readonly number[]): number[] => soft.map((v, k) => (k < 3 ? v : flat[k]));
    const mids = this.faces.map((f) => mean(f.map((k) => this.points[k])));
    const edges = new Map<string, { a: number; b: number; faces: number[]; id: number }>();
    const around: Array<{ faces: number[]; edges: string[] }> = this.points.map(() => ({ faces: [], edges: [] }));
    this.faces.forEach((f, n) => {
      f.forEach((a, i) => {
        const b = f[(i + 1) % f.length];
        const key = Cage.key(a, b);
        let e = edges.get(key);
        if (!e) {
          edges.set(key, (e = { a, b, faces: [], id: 0 }));
          around[a].edges.push(key);
          around[b].edges.push(key);
        }
        e.faces.push(n);
        around[a].faces.push(n);
      });
    });
    const hard = (key: string): number => (edges.get(key)!.faces.length < 2 ? 9 : this.creases.get(key) ?? 0);
    const half = (key: string): number[] => mean([this.points[edges.get(key)!.a], this.points[edges.get(key)!.b]]);

    this.points.forEach((p, i) => {
      const { faces, edges: near } = around[i];
      if (near.length === 0) return void out.points.push([...p]);
      const sharp = near.filter((k) => hard(k) > 0);
      const n = faces.length;
      const q = mean(faces.map((f) => mids[f]));
      const r = mean(near.map(half));
      const soft = p.map((v, k) => (q[k] + 2 * r[k] + (n - 3) * v) / n);
      if (sharp.length < 2) return void out.points.push(plain(soft, p));
      if (sharp.length > 2) return void out.points.push([...p]);
      const ends = sharp.map((k) => this.points[edges.get(k)!.a === i ? edges.get(k)!.b : edges.get(k)!.a]);
      const line = p.map((v, k) => (6 * v + ends[0][k] + ends[1][k]) / 8);
      const t = Math.min(1, (hard(sharp[0]) + hard(sharp[1])) / 2);
      out.points.push(plain(soft.map((v, k) => v + (line[k] - v) * t), p));
    });
    const mid0 = out.points.length;
    out.points.push(...mids);
    for (const [key, e] of edges) {
      const flat = half(key);
      const s = hard(key);
      const soft = e.faces.length < 2 ? flat : mean([this.points[e.a], this.points[e.b], mids[e.faces[0]], mids[e.faces[1]]]);
      e.id = out.points.length;
      out.points.push(plain(soft.map((v, k) => v + (flat[k] - v) * Math.min(1, s)), flat));
      if (s > 1) out.crease([e.a, e.id, e.b], s - 1);
    }
    this.faces.forEach((f, n) => {
      f.forEach((a, i) => {
        const e0 = edges.get(Cage.key(a, f[(i + 1) % f.length]))!.id;
        const e1 = edges.get(Cage.key(a, f[(i + f.length - 1) % f.length]))!.id;
        out.face(this.parts[n], a, e0, mid0 + n, e1);
      });
    });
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
      const l = Math.hypot(...n) || 1;
      return n.map((v) => v / l);
    });
    const around: number[][] = c.points.map(() => []);
    c.faces.forEach((f, n) => f.forEach((k) => around[k].push(n)));
    const limit = Math.cos((angle * Math.PI) / 180);
    return Array.from({ length: parts }, (_, part) => {
      const seen = new Map<string, number>();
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
          const l = Math.hypot(x, y, z) || 1;
          const key = `${k}_${Math.round((x / l) * 50)}_${Math.round((y / l) * 50)}_${Math.round((z / l) * 50)}`;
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
