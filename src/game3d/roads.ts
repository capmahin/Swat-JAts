/**
 * Coast roads: one meandering highway every 2.4 km, always 13 m above the sea.
 * It cuts through hills and crosses water on pylons. Everything along it is
 * instanced from the road's own formula.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { detail } from "./detail";
import { hash2 } from "./textures";

export const ROAD_Y = 13;
const GAP = 2400;
const HALF = 9;
/** The same for the riders: three lanes each way instead of two. Everything that flies or floats keeps the narrow one. */
const WIDE = 13.4;
const LAMP_GAP = 50;

export const roadIndex = (x: number): number => Math.round(x / GAP);

const turns = new Map<number, readonly [number, number, number]>();
const turnsOf = (k: number): readonly [number, number, number] => {
  let t = turns.get(k);
  if (!t) turns.set(k, (t = [hash2(k, 1, 61) * 6.28, hash2(k, 2, 61) * 6.28, hash2(k, 3, 61) * 6.28]));
  return t;
};
/** The line the land is levelled for. */
function line(k: number, z: number): number {
  const [a, b] = turnsOf(k);
  return k * GAP + 260 * Math.sin(z / 900 + a) + 90 * Math.sin(z / 370 + b);
}

/** For the riders the road winds from side to side on its level strip: those who race need bends. The land stays as it is. */
const SWAY = 14;
let winding = false;
export const wind = (on: boolean): void => void (winding = on);

export function roadX(k: number, z: number): number {
  return winding ? line(k, z) + SWAY * Math.sin(z / 78 + 1.3 * Math.sin(z / 430 + turnsOf(k)[2])) : line(k, z);
}

const slope = (k: number, z: number): number => (roadX(k, z + 2) - roadX(k, z - 2)) / 4;

/** Distance to the middle of the nearest level strip, ignoring its slant: what the land is shaped by. */
export const roadDistance = (x: number, z: number): number => Math.abs(x - line(roadIndex(x), z));
/** Distance to the middle of the road that lies on it. */
export const roadGap = (x: number, z: number): number => Math.abs(x - roadX(roadIndex(x), z));

/** A place in the road's own terms: which road, metres to the right of its middle (seen looking towards +z: +x), and its slant there. */
export function roadPlace(x: number, z: number): { k: number; u: number; s: number } {
  const k = roadIndex(x);
  const s = slope(k, z);
  return { k, u: (x - roadX(k, z)) / Math.hypot(1, s), s };
}

/** World position of a point on a road. */
export function roadPoint(k: number, z: number, u: number, out: THREE.Vector3): THREE.Vector3 {
  const s = slope(k, z);
  const l = 1 / Math.hypot(1, s);
  return out.set(roadX(k, z) + u * l, ROAD_Y, z - u * s * l);
}
export const roadSlope = slope;
/** How sharply a road turns for someone who goes along it: radians a metre, to the left above 0. */
export function roadBend(k: number, z: number, way: number, over = 12): number {
  const [a, b] = [slope(k, z - (way * over) / 2), slope(k, z + (way * over) / 2)];
  return (Math.atan(b) - Math.atan(a)) / (over * Math.hypot(1, (a + b) / 2));
}
/** Half the width of the riders' deck with its hard shoulders, and the middles of its lanes. */
export const DECK = WIDE + 1.6;
export const LANES = [2.35, 6.6, 10.9] as const;
/** Beyond the deck the road runs out into the land over this width, or the pavement lies there. */
export const VERGE = DECK + 4.9;

/** Vertex-colored copy of a geometry. */
export function tint(g: THREE.BufferGeometry, color: string, boost = 1): THREE.BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(color).multiplyScalar(boost);
  const a = new Float32Array(n.getAttribute("position").count * 3);
  for (let i = 0; i < a.length; i += 3) a.set([c.r, c.g, c.b], i);
  n.setAttribute("color", new THREE.BufferAttribute(a, 3));
  return n;
}

/** Maps box-like geometry by world size, so textures keep their scale on every part. */
export function meterUv(g: THREE.BufferGeometry, m: number): THREE.BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g;
  const p = n.getAttribute("position");
  const q = n.getAttribute("normal");
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i += 1) {
    const ax = Math.abs(q.getX(i));
    const ay = Math.abs(q.getY(i));
    const az = Math.abs(q.getZ(i));
    const flat = ay > ax && ay > az;
    uv[i * 2] = (ax > az && !flat ? p.getZ(i) : p.getX(i)) / m;
    uv[i * 2 + 1] = (flat ? p.getZ(i) : p.getY(i)) / m;
  }
  n.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return n;
}

export interface RoadPieces {
  road: THREE.BufferGeometry;
  deck: THREE.BufferGeometry;
  lamps: THREE.Matrix4[];
  rails: THREE.Matrix4[];
  piers: THREE.Matrix4[];
}

/** The stretch of road whose centre line lies inside a tile, in the tile's own space. */
export function roadInTile(ox: number, oz: number, size: number, ground: (x: number, z: number) => number, wide = false): RoadPieces | null {
  const half = wide ? WIDE : HALF;
  const ks = [roadIndex(ox), roadIndex(ox + size)];
  const pos: number[] = [];
  const uv: number[] = [];
  const side: number[] = [];
  const sideN: number[] = [];
  const sideUv: number[] = [];
  const lamps: THREE.Matrix4[] = [];
  const rails: THREE.Matrix4[] = [];
  const piers: THREE.Matrix4[] = [];
  const Y = new THREE.Vector3(0, 1, 0);
  const put = (list: THREE.Matrix4[], x: number, y: number, z: number, yaw: number, sx = 1, sy = 1, sz = 1): void =>
    void list.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(Y, yaw), new THREE.Vector3(sx, sy, sz)));
  for (const k of new Set(ks)) {
    const inside = (z: number): boolean => {
      const x = roadX(k, z);
      return x >= ox && x < ox + size;
    };
    const STEP = 12.5;
    for (let j = 0; j * STEP < size; j += 1) {
      const z0 = oz + j * STEP;
      const z1 = z0 + STEP;
      const mid = z0 + STEP / 2;
      if (!inside(mid)) continue;
      const edge = (z: number, u: number, y: number): [number, number, number] => {
        const s = slope(k, z);
        const l = 1 / Math.hypot(1, s);
        return [roadX(k, z) + u * l - ox, y, z - u * s * l - oz];
      };
      const quad = (a: number[], b: number[], c: number[], d: number[], out: number[]): void => void out.push(...a, ...b, ...c, ...b, ...d, ...c);
      const w = half + 1.6;
      quad(edge(z0, -w, ROAD_Y), edge(z1, -w, ROAD_Y), edge(z0, w, ROAD_Y), edge(z1, w, ROAD_Y), pos);
      quad([-w, z0], [-w, z1], [w, z0], [w, z1], uv);
      // Steel girders under both edges, and the underside.
      for (const q of [-1, 1]) {
        const t0 = edge(z0, w * q, ROAD_Y);
        const t1 = edge(z1, w * q, ROAD_Y);
        const b0 = edge(z0, w * q, ROAD_Y - 2.6);
        const b1 = edge(z1, w * q, ROAD_Y - 2.6);
        if (q > 0) quad(t0, t1, b0, b1, side);
        else quad(t1, t0, b1, b0, side);
        for (let i = 0; i < 6; i += 1) sideN.push(q, 0, 0);
        quad([z0 / 5, 0.5], [z1 / 5, 0.5], [z0 / 5, 0], [z1 / 5, 0], sideUv);
      }
      quad(edge(z0, w, ROAD_Y - 2.4), edge(z1, w, ROAD_Y - 2.4), edge(z0, -w, ROAD_Y - 2.4), edge(z1, -w, ROAD_Y - 2.4), side);
      for (let i = 0; i < 6; i += 1) sideN.push(0, -1, 0);
      quad([4, z0 / 5], [4, z1 / 5], [0, z0 / 5], [0, z1 / 5], sideUv);

      const s = slope(k, mid);
      const yaw = Math.atan(s);
      for (const q of [-1, 1]) {
        const e = edge(mid, (half + 1.1) * q, ROAD_Y);
        put(rails, e[0], ROAD_Y, e[2], yaw, 1, 1, Math.hypot(1, s));
      }
      const n = Math.round(z0 / STEP);
      if (n % (LAMP_GAP / STEP) === 0) {
        const q = (n / (LAMP_GAP / STEP)) % 2 === 0 ? 1 : -1;
        const e = edge(z0, (half + 1.2) * q, ROAD_Y);
        put(lamps, e[0], ROAD_Y, e[2], Math.atan(slope(k, z0)) + (q > 0 ? 0 : Math.PI));
        const g = ground(roadX(k, z0), z0);
        if (g < ROAD_Y - 5) {
          for (const u of [2.5 - half, half - 2.5]) {
            const f = edge(z0, u, 0);
            put(piers, f[0], ROAD_Y - 2.4, f[2], yaw, 1, ROAD_Y - 2.4 - g + 3, 1);
          }
        }
      }
    }
  }
  if (pos.length === 0) return null;
  const mesh = (p: number[], t: number[], n: number[] | null): THREE.BufferGeometry => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(t, 2));
    if (n) g.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3));
    else g.computeVertexNormals();
    return g;
  };
  return { road: mesh(pos, uv, null), deck: mesh(side, sideUv, sideN), lamps, rails, piers };
}

/** One guard-rail bay, 12.5 m long. */
export const railGeometry = (): THREE.BufferGeometry =>
  mergeGeometries([
    meterUv(new THREE.BoxGeometry(0.14, 0.34, 12.5).translate(0, 0.95, 0), 4),
    meterUv(new THREE.BoxGeometry(0.1, 0.12, 12.5).translate(0, 0.45, 0), 4),
    ...(detail.phone ? [-3.1, 3.1] : [-4.7, -1.55, 1.55, 4.7]).map((z) => meterUv(new THREE.BoxGeometry(0.2, 1.15, 0.2).translate(0, 0.55, z), 4)),
  ]);

/** A street lamp whose arm reaches over the road. */
export const lampGeometry = (): THREE.BufferGeometry =>
  mergeGeometries([
    meterUv(new THREE.CylinderGeometry(0.12, 0.2, 10, detail.phone ? 4 : 7).translate(0, 5, 0), 3),
    meterUv(new THREE.BoxGeometry(3.6, 0.14, 0.14).translate(-1.7, 9.95, 0), 3),
    meterUv(new THREE.BoxGeometry(1.3, 0.22, 0.5).translate(-3.3, 9.9, 0), 3),
  ]);

export const LAMP_HEAD = new THREE.Vector3(-3.3, 9.72, 0);

/** Traffic: cars that follow the two roads nearest to the player. */
export class Traffic {
  public readonly group = new THREE.Group();
  private readonly n = 64;
  private readonly body: THREE.InstancedMesh;
  private readonly lights: THREE.InstancedMesh;
  private readonly glow: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly one = new THREE.Vector3(1, 1, 1);
  private readonly up = new THREE.Vector3(0, 1, 0);

  constructor(paint: THREE.Material, lamp: THREE.Material, beam: THREE.Material) {
    const box = (w: number, h: number, l: number, y: number, z: number): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, l).translate(0, y, z);
    const cabin = box(1.75, 0.7, 2.5, 1.5, 0.25);
    const c = cabin.getAttribute("position");
    for (let i = 0; i < c.count; i += 1) if (c.getY(i) > 1.6) c.setXYZ(i, c.getX(i) * 0.82, c.getY(i), 0.25 + (c.getZ(i) - 0.25) * 0.7);
    cabin.computeVertexNormals();
    const wheels = [-1, 1].flatMap((x) => [-1.45, 1.45].map((z) => tint(new THREE.CylinderGeometry(0.36, 0.36, 0.26, 10).rotateZ(Math.PI / 2).translate(x * 0.86, 0.36, z), "#08090a")));
    const car = mergeGeometries([tint(box(1.95, 0.75, 4.6, 0.8, 0), "#ffffff"), tint(cabin, "#10141a"), ...wheels]);
    const lit = mergeGeometries([
      ...[-0.66, 0.66].map((x) => tint(box(0.42, 0.2, 0.08, 0.86, -2.32).translate(x, 0, 0), "#fff0cf", 9)),
      ...[-0.66, 0.66].map((x) => tint(box(0.46, 0.16, 0.08, 0.92, 2.32).translate(x, 0, 0), "#ff1408", 6)),
    ]);
    const wedge = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).scale(7, 1, 24).translate(0, 0.12, -14.3);
    this.body = new THREE.InstancedMesh(car, paint, this.n);
    this.lights = new THREE.InstancedMesh(lit, lamp, this.n);
    this.glow = new THREE.InstancedMesh(wedge, beam, this.n);
    this.glow.renderOrder = 2;
    const col = new THREE.Color();
    for (let i = 0; i < this.n; i += 1) this.body.setColorAt(i, col.set(["#b9bec4", "#20262e", "#7c1f1b", "#e2e2de", "#1d3a5c", "#4d5358"][Math.floor(hash2(i, 5, 88) * 6)]));
    for (const o of [this.body, this.lights, this.glow]) {
      o.frustumCulled = false;
      this.group.add(o);
    }
  }

  public update(time: number, x: number, z: number): void {
    const near = roadIndex(x);
    const other = near + (x > roadX(near, z) ? 1 : -1);
    const span = 3200;
    for (let i = 0; i < this.n; i += 1) {
      const k = i % 3 === 0 ? other : near;
      const way = i % 2 === 0 ? 1 : -1;
      const run = hash2(i, 3, 88) * span + time * (19 + hash2(i, 4, 88) * 9) * way;
      const cz = z + ((((run - z) % span) + span) % span) - span / 2;
      const s = slope(k, cz);
      const l = 1 / Math.hypot(1, s);
      // Keep right: cars heading towards -z use the +x lanes.
      const u = way * -(hash2(i, 6, 88) > 0.5 ? 2.4 : 6);
      this.p.set(roadX(k, cz) + u * l, ROAD_Y + 0.03, cz - u * s * l);
      this.q.setFromAxisAngle(this.up, Math.atan(s) + (way > 0 ? Math.PI : 0));
      this.m.compose(this.p, this.q, this.one);
      for (const o of [this.body, this.lights, this.glow]) o.setMatrixAt(i, this.m);
    }
    for (const o of [this.body, this.lights, this.glow]) o.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    for (const o of [this.body, this.lights, this.glow]) {
      o.geometry.dispose();
      o.dispose();
    }
  }
}
