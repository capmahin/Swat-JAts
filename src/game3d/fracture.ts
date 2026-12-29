/**
 * Fracture. A solid is cut along the borders of a Voronoi pattern: each cell keeps the triangles
 * that lie in it, trimmed to its walls, and the cuts are closed with fresh torn faces. The pieces
 * are real geometry – put together again they are the car – and fly as rigid bodies of their own
 * size and weight that tumble, bounce, slide and come to rest.
 */
import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { PART } from "./cars";
import { detail } from "./detail";

const V3 = THREE.Vector3;
type V3 = THREE.Vector3;
/** A corner: position, normal, material. */
type Corner = [number, number, number, number, number, number, number];

/** Repeats the same numbers every time, so every wreck of a kind shares its pieces. */
const dice = (seed: number): (() => number) => {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
};

/** One piece: its geometry round its own middle, that middle, and half its size. */
export interface Shard {
  geo: THREE.BufferGeometry;
  at: V3;
  half: V3;
}

/** Cuts a mesh into cells round `n` random points. */
export function shatter(geo: THREE.BufferGeometry, n: number, seed: number, inner: number = PART.torn): Shard[] {
  const p = geo.getAttribute("position");
  const q = geo.getAttribute("normal");
  const kind = geo.getAttribute("aPart") as THREE.BufferAttribute | undefined;
  geo.computeBoundingBox();
  const { min, max } = geo.boundingBox!;
  const r = dice(seed);
  const cells = Array.from({ length: n }, () => new V3(min.x + r() * (max.x - min.x), min.y + (0.1 + r() * 0.85) * (max.y - min.y), min.z + r() * (max.z - min.z)));
  const at = (i: number): Corner => [p.getX(i), p.getY(i), p.getZ(i), q.getX(i), q.getY(i), q.getZ(i), kind?.getX(i) ?? 0];
  const corners = Array.from({ length: p.count }, (_, i) => at(i));
  // A triangle with all corners nearest to the same point lies in that cell as a whole. Only the others need a knife.
  const home = corners.map((v) => {
    let [best, near] = [Infinity, 0];
    for (let j = 0; j < n; j += 1) {
      const c = cells[j];
      const far = (v[0] - c.x) ** 2 + (v[1] - c.y) ** 2 + (v[2] - c.z) ** 2;
      if (far < best) [best, near] = [far, j];
    }
    return near;
  });
  const out: Shard[] = [];
  for (const [me, c] of cells.entries()) {
    const walls = cells.filter((o) => o !== c).map((o) => {
      const d = new V3().subVectors(o, c).normalize();
      return { d, k: d.dot(new V3().addVectors(o, c).multiplyScalar(0.5)), rim: [] as V3[] };
    });
    const tri: Corner[] = [];
    for (let i = 0; i < p.count; i += 3) {
      const whole = home[i] === home[i + 1] && home[i] === home[i + 2];
      if (whole) {
        if (home[i] === me) tri.push(corners[i], corners[i + 1], corners[i + 2]);
        continue;
      }
      let poly: Corner[] = [corners[i], corners[i + 1], corners[i + 2]];
      for (const w of walls) {
        // Nearly every triangle lies fully on one side of a wall.
        let beyond = 0;
        for (let j = 0; j < poly.length; j += 1) if (poly[j][0] * w.d.x + poly[j][1] * w.d.y + poly[j][2] * w.d.z - w.k > 0) beyond += 1;
        if (beyond === 0) continue;
        if (beyond === poly.length) {
          poly = [];
          break;
        }
        const far = poly.map((v) => v[0] * w.d.x + v[1] * w.d.y + v[2] * w.d.z - w.k);
        const next: Corner[] = [];
        poly.forEach((v, j) => {
          const o = (j + 1) % poly.length;
          if (far[j] <= 0) next.push(v);
          if (far[j] <= 0 !== far[o] <= 0) {
            const t = far[j] / (far[j] - far[o]);
            const cut = v.map((a, m) => (m === 6 ? a : a + (poly[o][m] - a) * t)) as Corner;
            next.push(cut);
            w.rim.push(new V3(cut[0], cut[1], cut[2]));
          }
        });
        poly = next;
        if (poly.length < 3) break;
      }
      for (let j = 1; j + 1 < poly.length; j += 1) tri.push(poly[0], poly[j], poly[j + 1]);
    }
    if (tri.length < 9) continue;
    // Close each cut with a fan round its middle. Points on the rim that another wall has cut away are left out.
    for (const w of walls) {
      const rim = w.rim.filter((v) => walls.every((o) => o === w || v.dot(o.d) - o.k < 0.02));
      if (rim.length < 3) continue;
      const mid = rim.reduce((s, v) => s.add(v), new V3()).divideScalar(rim.length);
      const e1 = new V3(w.d.y, w.d.z, -w.d.x).cross(w.d).normalize();
      const e2 = new V3().crossVectors(w.d, e1);
      const round = rim.map((v) => ({ v, a: Math.atan2(v.clone().sub(mid).dot(e2), v.clone().sub(mid).dot(e1)) })).sort((a, b) => a.a - b.a);
      const step = Math.max(1, Math.floor(round.length / 16));
      const few = round.filter((_, i) => i % step === 0);
      few.forEach(({ v }, i) => {
        const o = few[(i + 1) % few.length].v;
        for (const x of [mid, v, o]) tri.push([x.x, x.y, x.z, w.d.x, w.d.y, w.d.z, inner]);
      });
    }
    const box = new THREE.Box3();
    for (const v of tri) box.expandByPoint(new V3(v[0], v[1], v[2]));
    const m = box.getCenter(new V3());
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(tri.flatMap((v) => [v[0] - m.x, v[1] - m.y, v[2] - m.z]), 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(tri.flatMap((v) => [v[3], v[4], v[5]]), 3));
    g.setAttribute("aPart", new THREE.Float32BufferAttribute(tri.map((v) => v[6]), 1));
    out.push({ geo: mergeVertices(g), at: m, half: box.getSize(new V3()).multiplyScalar(0.5) });
  }
  return out;
}

/** A rigid body with the size of its box. */
export class Body {
  public readonly p = new V3();
  public readonly v = new V3();
  public readonly q = new THREE.Quaternion();
  public readonly w = new V3();
  public readonly half = new V3(0.2, 0.2, 0.2);
  public age = 0;
  public life = 14;
  public still = 0;
  /** Burns while it flies. */
  public hot = 0;
  /** Loudest knock since it was last asked. */
  public knock = 0;

  /** Falls, turns, and rests on whatever corner is lowest. */
  public move(dt: number, floor: (x: number, z: number) => number): void {
    this.age += dt;
    if (this.still > 0.6) return;
    this.v.y -= 17 * dt;
    this.p.addScaledVector(this.v, dt);
    const spin = this.w.length();
    if (spin > 0.001) this.q.premultiply(TURN.setFromAxisAngle(AXIS.copy(this.w).divideScalar(spin), spin * dt));
    // The lowest corner of its box.
    LOW.set(0, 0, 0);
    let deep = 1e9;
    for (let i = 0; i < 8; i += 1) {
      ARM.set(i & 1 ? this.half.x : -this.half.x, i & 2 ? this.half.y : -this.half.y, i & 4 ? this.half.z : -this.half.z).multiplyScalar(0.82).applyQuaternion(this.q);
      if (ARM.y < deep) {
        deep = ARM.y;
        LOW.copy(ARM);
      }
    }
    const y = floor(this.p.x, this.p.z);
    if (this.p.y + deep > y) {
      this.still = 0;
      return;
    }
    this.p.y = y - deep;
    // How fast that corner meets the ground.
    HIT.crossVectors(this.w, LOW).add(this.v);
    const down = HIT.y;
    if (down < 0) {
      this.knock = Math.max(this.knock, -down);
      const soft = 1 / Math.max(0.05, this.half.lengthSq());
      const J = (-(1 + (down < -2 ? 0.32 : 0)) * down) / (1 + (LOW.x * LOW.x + LOW.z * LOW.z) * soft);
      this.v.y += J;
      // Friction drags the corner and so rolls the piece.
      const grip = Math.min(0.55 * J, Math.hypot(HIT.x, HIT.z) * 0.5);
      const l = Math.hypot(HIT.x, HIT.z) || 1;
      PUSH.set((-HIT.x / l) * grip, J, (-HIT.z / l) * grip);
      this.v.x += PUSH.x;
      this.v.z += PUSH.z;
      this.w.addScaledVector(HIT.crossVectors(LOW, PUSH), soft * 0.85);
    }
    this.w.multiplyScalar(Math.exp(-dt * 3.2));
    this.v.x *= Math.exp(-dt * 1.6);
    this.v.z *= Math.exp(-dt * 1.6);
    this.still = this.v.lengthSq() < 0.9 && this.w.lengthSq() < 1.2 ? this.still + dt : 0;
  }
}
const [TURN, AXIS, LOW, ARM, HIT, PUSH] = [new THREE.Quaternion(), new V3(), new V3(), new V3(), new V3(), new V3()];

const MOST = detail.phone ? 90 : 260;
const TRIS = detail.phone ? 60000 : 220000;

interface Flying extends Body {
  slot: number;
}

interface Piece {
  id: number;
  at: V3;
  half: V3;
}

/** All broken things of one material in one drawing job. */
export class Wreckage {
  public readonly mesh: THREE.BatchedMesh;
  private readonly kinds: Array<Piece[] | undefined> = [];
  private readonly live: Flying[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly one = new V3(1, 1, 1);
  private readonly tone = new THREE.Color();
  /** One piece that is never thrown. It gives the mesh its colours, and shows itself when shaders are made ready. */
  private spare = -1;

  constructor(material: THREE.Material, private readonly sorts: number, private readonly cut: (kind: number) => Shard[]) {
    this.mesh = new THREE.BatchedMesh(MOST, TRIS, TRIS, material);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = !detail.phone;
    this.mesh.receiveShadow = true;
    this.mesh.visible = false;
    // Pieces lie apart, so sorting them would only cost time.
    this.mesh.sortObjects = false;
    this.mesh.perObjectFrustumCulled = true;
  }

  /** Cuts one more kind of thing to pieces, in a quiet moment. False when all are done. */
  public learn(): boolean {
    for (let i = 0; i < this.sorts; i += 1) if (!this.kinds[i]) return this.pieces(i).length > 0;
    return false;
  }

  /** Shows the spare piece, so that the driver meets this mesh as it will look once something breaks. */
  public pose(on: boolean): void {
    if (this.spare < 0) this.learn();
    this.mesh.setVisibleAt(this.spare, on);
    this.mesh.perObjectFrustumCulled = !on;
    this.mesh.visible = on || this.live.length > 0;
  }

  /** The pieces of one kind, cut the first time somebody asks for them. */
  private pieces(kind: number): Piece[] {
    const known = this.kinds[kind];
    if (known) return known;
    const first = this.kinds.every((k) => !k);
    const made = (this.kinds[kind] = this.cut(kind).map((s) => {
      const id = this.mesh.addGeometry(s.geo);
      s.geo.dispose();
      return { id, at: s.at, half: s.half };
    }));
    if (first) {
      this.spare = this.mesh.addInstance(made[0].id);
      this.mesh.setColorAt(this.spare, this.tone.set("#ffffff"));
      this.mesh.setVisibleAt(this.spare, false);
    }
    return made;
  }

  /** Breaks one thing of a kind. `blow` is where the force comes from and `power` how fast it throws. */
  public break(kind: number, at: THREE.Matrix4, color: THREE.ColorRepresentation, vel: V3, blow: V3, power: number, life = 14, each?: (b: Body) => void): void {
    const q = new THREE.Quaternion().setFromRotationMatrix(at);
    for (const s of this.pieces(kind)) {
      if (this.live.length >= MOST - 2) this.drop(0);
      const b = new Body() as Flying;
      b.p.copy(s.at).applyMatrix4(at);
      b.q.copy(q);
      b.half.copy(s.half);
      const size = Math.max(0.12, s.half.length());
      b.v.subVectors(b.p, blow);
      const far = Math.max(0.6, b.v.length());
      b.v.divideScalar(far).multiplyScalar((power * (0.55 + Math.random() * 0.7)) / (0.5 + far * 0.3) / (0.55 + size * 0.5)).add(vel);
      b.v.y += power * (0.15 + Math.random() * 0.3);
      b.w.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(Math.min(16, power / size));
      b.life = life * (0.8 + Math.random() * 0.4);
      b.slot = this.mesh.addInstance(s.id);
      this.mesh.setColorAt(b.slot, this.tone.set(color));
      this.mesh.setMatrixAt(b.slot, this.m.compose(b.p, b.q, this.one));
      each?.(b);
      this.live.push(b);
      this.mesh.visible = true;
    }
  }

  private drop(i: number): void {
    this.mesh.deleteInstance(this.live[i].slot);
    this.live.splice(i, 1);
    // Nothing broken, nothing to draw.
    if (this.live.length === 0) this.mesh.visible = false;
  }

  public update(dt: number, floor: (x: number, z: number) => number, each: (b: Body, dt: number) => void): void {
    for (let i = this.live.length - 1; i >= 0; i -= 1) {
      const b = this.live[i];
      const slept = b.still > 0.6;
      b.move(dt, floor);
      if (b.age > b.life) {
        this.drop(i);
        continue;
      }
      each(b, dt);
      const out = b.life - b.age;
      if (slept && out > 1) continue;
      // At the end of their time they sink away.
      this.mesh.setMatrixAt(b.slot, this.m.compose(AXIS.copy(b.p).setY(b.p.y - Math.max(0, 1 - out) * b.half.y * 2.2), b.q, this.one));
    }
  }

  public get count(): number {
    return this.live.length;
  }

  public clear(): void {
    while (this.live.length > 0) this.drop(this.live.length - 1);
  }

  public dispose(): void {
    this.mesh.dispose();
  }
}
