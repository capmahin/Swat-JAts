/**
 * What every craft on the water is made with. A hull starts as a stack of boxes; bending their
 * corners and subdividing the faces turns them into its shape. The shader keeps both, so in the
 * menu the boxes can be seen turning into the boat. The varnish on top is ray traced.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { detail } from "./detail";
import type { Body, Helm } from "./rider";
import { artwork, WEAR_ART } from "./skins";
import { Cage } from "./subdivide";
import { TRACE_FN } from "./varnish";

export type P = readonly [number, number, number];
export type G = THREE.BufferGeometry;

/** 0 a stack of boxes, 1 the finished craft. */
export const FORM: THREE.IUniform<number> = { value: 1 };

/** What every dashboard reads, each 0 to 1: speed, nitro, charge, hull. */
export const GAUGES = new THREE.Vector4(0, 1, 0, 1);

/** Four round gauges on one strip, needles and all, lit from inside. */
export const DIALS = `
varying vec2 vUv; uniform vec4 uRead; uniform vec3 uLamp;
float band(float d, float w){ float f = fwidth(d) + 0.0001; return 1.0 - smoothstep(w - f, w + f, abs(d)); }
void main(){
  vec2 p = vUv * vec2(7.6, 1.0) - vec2(0.0, 0.5);
  float slot = clamp(floor(p.x / 1.9), 0.0, 3.0), read = slot < 0.5 ? uRead.y : slot < 1.5 ? uRead.x : slot < 2.5 ? uRead.z : uRead.w;
  vec2 q = vec2(mod(p.x, 1.9) - 0.95, p.y); float r = length(q), a = atan(q.x, q.y), t = (a + 2.3) / 4.6;
  float on = step(0.0, t) * step(t, 1.0), f = fwidth(r) + 0.0001;
  vec3 c = vec3(0.012, 0.013, 0.017);
  float face = 1.0 - smoothstep(0.42 - f, 0.42 + f, r);
  c = mix(c, vec3(0.03, 0.035, 0.045) + 0.05 * uLamp * (1.0 - r * 2.0), face);
  float ten = abs(fract(t * 10.0 + 0.5) - 0.5) / 10.0 * 4.6 * r, fine = abs(fract(t * 40.0 + 0.5) - 0.5) / 40.0 * 4.6 * r;
  float red = slot < 1.5 && slot > 0.5 ? step(0.78, t) : step(t, 0.22);
  vec3 ink = mix(vec3(0.95, 0.9, 0.78), vec3(1.0, 0.16, 0.07), red);
  c += ink * on * (band(ten, 0.009) * step(0.29, r) * step(r, 0.385) * 1.5 + band(fine, 0.004) * step(0.345, r) * step(r, 0.385) * 0.7);
  c += uLamp * on * step(t, read) * band(r - 0.4, 0.011) * 1.6;
  float w = (read * 4.6 - 2.3); vec2 d = vec2(sin(w), cos(w)); float along = dot(q, d);
  c = mix(c, vec3(2.4, 0.5, 0.12), band(length(q - d * clamp(along, -0.07, 0.34)), 0.013));
  c = mix(c, vec3(0.05), 1.0 - smoothstep(0.045, 0.055, r));
  float rim = band(r - 0.45, 0.028); c = mix(c, vec3(0.75, 0.78, 0.82) * (0.25 + 0.75 * smoothstep(-0.4, 0.45, q.y)), rim);
  gl_FragColor = vec4(c, 1.0);
}`;

export const PART = { side: 0, bottom: 1, wood: 2, leather: 3, paint: 4, glass: 5 } as const;
export const PARTS = 6;
export const rounds = detail.phone ? 2 : 3;

/** The plain boxes a hull is bent from: half width, half width of the deck, floor, roof, where the first one starts and how long each is. */
export interface Crate {
  half: number;
  deck: number;
  low: number;
  high: number;
  from: number;
  step: number;
}

/** Bow to stern: z, keel height, chine (half width, height), gunwale (half width, height), deck edge half width, deck height, and how much the deck rises to its middle. */
export type Station = readonly [z: number, ky: number, cx: number, cy: number, gx: number, gy: number, dx: number, dy: number, crown?: number];

/** What a mirrored ray can hit on the craft itself, in its own space: centre, half size, colour. A negative width makes it round. The first four count most: phones trace no more. */
export type Solid = readonly [at: P, half: P, tint: "paint" | "hide" | "stripe" | "lip" | number];
/** Chest and head of someone on board, for the mirrored rays. */
export const seen = (b: Body, shell: "paint" | "lip" = "paint"): Solid[] => {
  const [S, [hx, hy, hz]] = [b.seat.size, b.seat.hip];
  const { x, y, z } = b.head;
  return [[[x, (hy + y) / 2 - 0.02 * S, (hz + z) / 2], [-0.19 * S, 0.27 * S, 0.17 * S], "stripe"], [[hx, y + 0.1 * S, z - 0.012 * S], [-0.13 * S, 0.14 * S, 0.15 * S], shell]];
};
const SOLID_COUNT = detail.phone ? 4 : 9;
/** Fittings are bent once more on desktops, where the camera comes close. */
export const fine = detail.phone ? 2 : 3;

/** One finished shape. The lists hold a geometry for each PART. */
export interface Shape {
  hull: G[];
  fit: G[];
  glass: G | null;
  chrome: G;
  dark: G;
  dials: G;
  /** Everyone on board, the one at the helm first, and what their hands turn. */
  crew: Body[];
  helm: Helm;
  /** Life rings. */
  rings?: G;
  base: G;
  gun: G;
  gunAt: P;
  gunSize: number;
  /** Things that shine: shape, colour ("glow": the one of the skin) and how strongly. */
  lamps: Array<[G, string, number?]>;
  solids: readonly Solid[];
  crate: Crate;
  pipes: P[];
  pipe: number;
  tips: P[];
  length: number;
}

/** Sinks a cockpit into the deck between two rings. `right`, `mid` and `left` name the points along the deck. */
function sink(c: Cage, rings: number[][], at: (ring: number) => { x: number; z: number; bz: number }, crate: Crate, [from, to, floor]: readonly [number, number, number], [right, mid, left]: readonly [number, number, number]): void {
  const low = rings.map((_, i) => {
    if (i < from || i > to) return [];
    const { x, z, bz } = at(i);
    const deep = crate.high - 1.3 * ((crate.high - crate.low) / 2.8);
    return [c.point([x * 0.92, floor, z], [crate.deck, deep, bz]), c.point([-x * 0.92, floor, z], [-crate.deck, deep, bz])];
  });
  for (let i = from + 1; i <= to; i += 1) {
    const [a, b] = [rings[i - 1], rings[i]];
    const [f, g] = [low[i - 1], low[i]];
    c.face(PART.leather, f[0], g[0], b[right], a[right]);
    c.face(PART.leather, a[left], b[left], g[1], f[1]);
    c.face(PART.leather, f[1], g[1], g[0], f[0]);
  }
  const [r0, r1, l0, l1] = [rings[from], rings[to], low[from], low[to]];
  c.face(PART.leather, l0[1], l0[0], r0[right], r0[mid], r0[left]);
  c.face(PART.leather, l1[0], l1[1], r1[left], r1[mid], r1[right]);
  const span = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  c.crease([...span.map((i) => rings[i][right]), r1[mid], ...[...span].reverse().map((i) => rings[i][left]), r0[mid], r0[right]], 3);
  for (const s of [0, 1]) c.crease(span.map((i) => low[i][s]), 1);
}

/** A planing hull with a hard chine. `well` sinks a cockpit between two stations down to a floor. */
export function deckHull(stations: readonly Station[], crate: Crate, well: readonly [from: number, to: number, floor: number] | null, sharpDeck = false): Cage {
  const c = new Cage();
  const { half, deck, low, high } = crate;
  const place = (i: number): number => crate.from + i * crate.step;
  const rings = stations.map(([z, ky, cx, cy, gx, gy, dx, dy, crown = 0.1], i) => {
    const bz = place(i);
    // Eight corners per box: keel, chine, gunwale and deck, right side first. Weight 1 marks the rim of the deck.
    const at: Array<[P, P, number]> = [
      [[0, ky, z], [0, low, bz], 0], [[cx, cy, z], [half, low, bz], 0], [[gx, gy, z], [half, high, bz], 1], [[dx, dy, z], [deck, high, bz], 0.35],
      [[0, dy + crown, z], [0, high, bz], 0], [[-dx, dy, z], [-deck, high, bz], 0.35], [[-gx, gy, z], [-half, high, bz], 1], [[-cx, cy, z], [-half, low, bz], 0],
    ];
    return at.map(([p, b, w]) => c.point(p, b, w));
  });
  const skin = [PART.bottom, PART.side, PART.wood, PART.wood, PART.wood, PART.wood, PART.side, PART.bottom];
  c.stack(rings, (r, i) => (well && r >= well[0] && r < well[1] && (i === 3 || i === 4) ? -1 : skin[i]));
  c.face(PART.side, ...[...rings[0]].reverse());
  c.face(PART.side, ...rings[rings.length - 1]);
  // Hard lines: the chine that throws the spray, the edge of the deck, the transom and the stem.
  for (const side of [1, 7]) c.crease(rings.map((r) => r[side]), 3);
  for (const side of [2, 6]) c.crease(rings.map((r) => r[side]), 2);
  if (sharpDeck) for (const side of [3, 5]) c.crease(rings.map((r) => r[side]), 1);
  c.crease(rings.map((r) => r[0]), 2);
  const last = rings[rings.length - 1];
  c.crease([...last, last[0]], 3);
  if (well) sink(c, rings, (i) => ({ x: stations[i][6], z: stations[i][0], bz: place(i) }), crate, well, [3, 4, 5]);
  return c;
}

/** Bow to stern: z, how far the middle lies behind the bows, tunnel roof (height, half width), keel, chine, gunwale and deck edge (half width, height each). */
export type TwinStation = readonly [z: number, notch: number, ty: number, tx: number, kx: number, ky: number, cx: number, cy: number, gx: number, gy: number, dx: number, dy: number];

/** Two slim hulls under one deck, with a tunnel of air between them. */
export function twinHull(stations: readonly TwinStation[], crate: Crate, well: readonly [from: number, to: number, floor: number]): Cage {
  const c = new Cage();
  const { half, deck, low, high } = crate;
  const place = (i: number): number => crate.from + i * crate.step;
  const mid = low + (high - low) * 0.55;
  const rings = stations.map(([z, notch, ty, tx, kx, ky, cx, cy, gx, gy, dx, dy], i) => {
    const bz = place(i);
    const right: Array<[P, P, number]> = [
      [[tx, ty - 0.08, z], [half * 0.45, mid, bz], 0], [[kx, ky, z], [half * 0.5, low, bz], 0], [[cx, cy, z], [half, low, bz], 0], [[gx, gy, z], [half, high, bz], 1], [[dx, dy, z], [deck, high, bz], 0.35],
    ];
    const at: Array<[P, P, number]> = [
      [[0, ty, z + notch], [0, mid, bz], 0], ...right, [[0, dy + 0.1, z + notch], [0, high, bz], 0],
      ...[...right].reverse().map(([p, b, w]): [P, P, number] => [[-p[0], p[1], p[2]], [-b[0], b[1], b[2]], w]),
    ];
    return at.map(([p, b, w]) => c.point(p, b, w));
  });
  const { bottom, side, wood } = PART;
  const skin = [bottom, bottom, bottom, side, wood, wood, wood, wood, side, bottom, bottom, bottom];
  c.stack(rings, (r, i) => (r >= well[0] && r < well[1] && (i === 5 || i === 6) ? -1 : skin[i]));
  c.face(side, ...[...rings[0]].reverse());
  c.face(side, ...rings[rings.length - 1]);
  for (const i of [2, 3, 4, 8, 9, 10]) c.crease(rings.map((r) => r[i]), i === 3 || i === 9 ? 3 : 2);
  c.crease([...rings[0], rings[0][0]], 1);
  const last = rings[rings.length - 1];
  c.crease([...last, last[0]], 3);
  sink(c, rings, (i) => ({ x: stations[i][10], z: stations[i][0], bz: place(i) }), crate, well, [5, 6, 7]);
  return c;
}

/** A row of boxes along z, each with its own half width, floor and roof: seats, hoods, scoops. */
export function boxes(c: Cage, part: number, x: number, rows: ReadonlyArray<readonly [z: number, w: number, y0: number, y1: number]>): void {
  const rings = rows.map(([z, w, y0, y1]) => {
    const list: P[] = [[x - w, y0, z], [x + w, y0, z], [x + w, y1, z], [x - w, y1, z]];
    return list.map((p) => c.point(p, p));
  });
  c.stack(rings, () => part);
  c.face(part, ...[...rings[0]].reverse());
  c.face(part, ...rings[rings.length - 1]);
}

/** Rings of four corners along a curve: a body bent from boxes. `tilt` turns a ring about its width. */
export function loft(c: Cage, part: number, rows: ReadonlyArray<readonly [at: P, w: number, d: number, tilt: number]>): void {
  const rings = rows.map(([[x, y, z], w, d, tilt]) => {
    const [s, k] = [Math.sin(tilt) * d, Math.cos(tilt) * d];
    const list: P[] = [[x - w, y - s, z - k], [x + w, y - s, z - k], [x + w, y + s, z + k], [x - w, y + s, z + k]];
    return list.map((p) => c.point(p, p));
  });
  c.stack(rings, () => part);
  c.face(part, ...[...rings[0]].reverse());
  c.face(part, ...rings[rings.length - 1]);
}

/** A wing across the craft, thin at both edges. */
export function wing(c: Cage, part: number, span: number, y: number, z: number, chord: number, arch = 0.35, sweep = 0): void {
  const rings = [-1, -0.5, 0, 0.5, 1].map((k) => {
    const lift = arch * (1 - k * k);
    const back = z + Math.abs(k) * sweep;
    const list: P[] = [[k * span, y + lift, back], [k * span, y + 0.2 + lift, back + 0.1], [k * span, y + 0.16 + lift, back + chord], [k * span, y + 0.08 + lift, back + chord]];
    return list.map((p) => c.point(p, p));
  });
  c.stack(rings, () => part);
  c.face(part, ...[...rings[0]].reverse());
  c.face(part, ...rings[4]);
}

/** A bent windscreen: half width, height of its foot and top, and where its middle stands. It wraps back at the sides. */
export function screen(w: number, y0: number, y1: number, z: number, rake: number, wrap = 1.5): { glass: G; frame: P[] } {
  const c = new Cage();
  const xs = [-1, -2 / 3, 0, 2 / 3, 1];
  const top = xs.map((k): P => [k * w * 0.93, y1 - Math.abs(k) * 0.179 * (y1 - y0), z + rake + Math.abs(k) ** 2.4 * (wrap + 0.2)]);
  const low = xs.map((k) => c.point([k * w, y0, z + Math.abs(k) ** 2.4 * wrap]));
  const high = top.map((p) => c.point(p));
  for (let i = 1; i < xs.length; i += 1) c.face(PART.glass, low[i - 1], low[i], high[i], high[i - 1]);
  return { glass: c.build(3, PARTS, 80)[PART.glass], frame: [[-w, y0, z + wrap], ...top, [w, y0, z + wrap]] };
}

export const tube = (list: readonly P[], r: number, seg = 40, sides = 8): G => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(list.map((p) => new THREE.Vector3(...p))), seg, r, sides);
export const rod = (a: P, b: P, r0: number, r1 = r0): G => {
  const [p, q] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
  const d = q.clone().sub(p);
  return new THREE.CylinderGeometry(r1, r0, d.length(), 14).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
};
export const ball = (at: P, r: number, sx = 1, sy = 1, sz = 1): G => new THREE.SphereGeometry(r, 18, 12).scale(sx, sy, sz).translate(...at);
export const join = (list: G[]): G => {
  const flat = list.map((g) => (g.index ? g.toNonIndexed() : g));
  for (const g of flat) for (const n of Object.keys(g.attributes)) if (n !== "position" && n !== "normal") g.deleteAttribute(n);
  return mergeGeometries(flat);
};

/** The dashboard: four gauges on a sloping face, and the box behind them. */
export function dashboard(w: number, [x, y, z]: P, tilt = -0.5): { dials: G; box: G } {
  return {
    dials: new THREE.PlaneGeometry(w, w * 0.1316).translate(0, 0, w * 0.0494).rotateX(tilt).translate(x, y, z),
    box: new THREE.BoxGeometry(w * 1.05, w * 0.158, w * 0.095).rotateX(tilt).translate(x, y, z),
  };
}

/** A steering wheel on its column, and where the right hand holds it, counted from the middle of the wheel. */
export function wheel(x: number, y: number, z: number, dash: number): { column: G; helm: Helm; grip: { hand: P; bar: P; thick: number } } {
  const [r, tilt, high] = [0.36, -0.5, 0.42];
  const set = (g: G): G => g.rotateX(tilt).translate(x, y, z);
  const axis: P = [0, -Math.sin(tilt), Math.cos(tilt)];
  const [cs, sn] = [Math.cos(high), Math.sin(high)];
  return {
    column: rod([x, y - axis[1] * 0.06, z - axis[2] * 0.06], [x, y - axis[1] * 0.06 - (z - dash) * 0.5, dash], 0.045),
    helm: {
      chrome: join([set(new THREE.CylinderGeometry(0.075, 0.09, 0.09, 18).rotateX(Math.PI / 2)), ...[0.25, Math.PI - 0.25, -Math.PI / 2].map((w) => set(rod([0, 0, 0], [Math.cos(w) * r, Math.sin(w) * r, 0], 0.024)))]),
      dark: join([set(new THREE.TorusGeometry(r, 0.036, 10, 36))]),
      at: [x, y, z], axis, swing: 0.75,
    },
    // The tangent of the rim runs through the fist.
    grip: { hand: [cs * r, y + sn * r * Math.cos(tilt), z + sn * r * Math.sin(tilt)], bar: [-sn, cs * Math.cos(tilt), cs * Math.sin(tilt)], thick: 0.036 },
  };
}

/** Rails that carry the two missiles, and the arms that hold them to the hull. */
export const racks = (x: number, y: number, z: number, long: number, inner: number, drop: number): G[] =>
  [-1, 1].flatMap((s) => [
    new THREE.BoxGeometry(long * 0.053, long * 0.047, long).translate(s * x, y, z),
    ...[-0.3, 0.3].map((k) => rod([s * inner, y - drop, z + k * long], [s * x, y - 0.02, z + k * long], long * 0.023)),
  ]);

/** A water jet or exhaust: the ring and the dark hole in it. */
export const nozzle = ([x, y, z]: P, r: number): { ring: G; hole: G } => ({
  ring: new THREE.CylinderGeometry(r, r * 1.19, r * 1.6, 20, 1, true).rotateX(Math.PI / 2).translate(x, y, z),
  hole: new THREE.CircleGeometry(r * 1.05, 20).translate(x, y, z - r * 0.4),
});

/** The twin gun on its ball. */
export const gunShape = (): G =>
  join([ball([0, 0, 0], 0.55, 1, 0.8, 1.25), ...[-0.3, 0.3].flatMap((x) => [rod([x, 0.04, -0.3], [x, 0.04, -2.9], 0.12, 0.1), rod([x, 0.04, -2.6], [x, 0.04, -3.05], 0.17, 0.17)]), new THREE.BoxGeometry(1.5, 0.75, 0.09).rotateX(0.35).translate(0, 0.18, 0.45)]);

const GLOSS = `
uniform mat4 modelMatrix; uniform vec3 uPaint, uHide, uAt[${SOLID_COUNT}], uHalf[${SOLID_COUNT}], uTint[${SOLID_COUNT}]; uniform vec4 uCrate; uniform float uForm, uFrom;
varying vec3 vObj, vWorld, vBox; varying float vRim;
/* Slabs: the first of the craft's own boxes on the way of the ray. */
vec3 traceBoat(vec3 o, vec3 d, vec3 world, vec3 w){
  float best = 1e4; vec3 paint = vec3(0.0), n = vec3(0.0); vec3 inv = 1.0 / (d + vec3(0.00001));
  for (int i = 0; i < ${SOLID_COUNT}; i++) {
    vec3 a = (uAt[i] - o) * inv, b = abs(inv) * uHalf[i], t0 = a - b, t1 = a + b;
    float in0 = max(max(t0.x, t0.y), t0.z), out0 = min(min(t1.x, t1.y), t1.z);
    if (uHalf[i].x < 0.0) {
      /* Round ones: a ball squeezed to its three half sizes. */
      vec3 h = abs(uHalf[i]), e = (o - uAt[i]) / h, k = d / h; float A = dot(k, k), B = dot(e, k), C = B * B - A * (dot(e, e) - 1.0);
      if (C > 0.0) { float t = (-B - sqrt(C)) / A; if (t > 0.03 && t < best) { best = t; paint = uTint[i]; n = normalize((e + k * t) / h); } }
    } else if (in0 < out0 && in0 > 0.03 && in0 < best) { best = in0; paint = uTint[i]; n = -sign(d) * step(t0.yzx, t0.xyz) * step(t0.zxy, t0.xyz); }
  }
  if (best > 9e3) return traceWorld(world, w);
  vec3 wn = normalize(mat3(modelMatrix) * n);
  return paint * (uLight * max(dot(wn, uSun), 0.0) * 0.32 + skyColor(normalize(wn + vec3(0.0, 1.0, 0.0))) * 0.9) + traceSky(world, normalize(reflect(w, wn) + vec3(0.0, 0.02, 0.0))) * 0.06;
}
vec3 vary(vec3 a, vec3 b, float t){ return mix(a, b, clamp(t, 0.0, 1.0)); }`;

/** Puts the box shape, the wood or paint, and the traced coat of varnish into a standard material. */
export function lacquer(m: THREE.MeshStandardMaterial, key: string, o: { u: Record<string, THREE.IUniform>; form: THREE.IUniform<number>; paint: THREE.Color; hide: THREE.Color; coat: number; body?: string; art?: number; extra?: Record<string, THREE.IUniform>; cast: Record<string, THREE.IUniform>; kit?: string }): THREE.MeshStandardMaterial {
  m.customProgramCacheKey = () => `boat-${key}-${o.art ?? 0}`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, o.u, { uForm: o.form, uPaint: { value: o.paint }, uHide: { value: o.hide } }, o.cast, o.extra);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>\n${o.kit ? "attribute vec3 aFly; attribute vec2 aTag;" : "attribute vec3 aBox; attribute float aWeight;"} uniform float uForm; varying vec3 vObj, vWorld, vBox; varying float vRim;`)
      .replace("#include <begin_vertex>", o.kit ? `${o.kit} vObj = position; vBox = position; vRim = 0.0; vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;` : `vec3 transformed = mix(aBox, position, uForm); vObj = position; vBox = aBox; vRim = aWeight; vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\n${TRACE_FN}\n${GLOSS}\n${o.extra ? "uniform vec3 uStripe, uEdge, uLip; uniform vec4 uSweep; uniform vec2 uLine; uniform float uDeck;" : ""}\n${artwork(o.art ?? 0)}`)
      .replace("#include <normal_fragment_begin>", o.kit ? "#include <normal_fragment_begin>\nvec3 coatN = normal;" : "#include <normal_fragment_begin>\nif (uForm < 0.985) normal = normalize(mix(normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))), normal, smoothstep(0.6, 1.0, uForm)));\nvec3 coatN = normal;")
      .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>\n${o.body ?? ""}\n${o.art ? WEAR_ART : ""}`)
      .replace("#include <opaque_fragment>", `{
        vec3 w = normalize(vWorld - cameraPosition), n = inverseTransformDirection(coatN, viewMatrix), r = reflect(w, n);
        float f = 0.055 + 0.945 * pow(1.0 - clamp(dot(-w, n), 0.0, 1.0), 5.0);
        vec3 seen = min(traceBoat(vObj + (vec4(n, 0.0) * modelMatrix).xyz * 0.02, (vec4(r, 0.0) * modelMatrix).xyz, vWorld, r), vec3(26.0));
        outgoingLight = mix(outgoingLight, seen, f * ${o.coat.toFixed(2)});
        ${o.kit ? "" : `/* While it is still a stack of boxes, its edges glow. */
        if (uForm < 0.995) { float ex = abs(vBox.x) - uCrate.x, line = min(abs(fract((vBox.z - uFrom) / uCrate.w + 0.5) - 0.5) * uCrate.w, min(max(abs(ex), min(abs(vBox.y - uCrate.z), abs(vBox.y - uCrate.y))), 9.0)); outgoingLight += vec3(3.4, 1.9, 0.5) * (1.0 - smoothstep(0.02, 0.07, line)) * (1.0 - smoothstep(0.75, 1.0, uForm)); }`}
      }\n#include <opaque_fragment>`);
  };
  return m;
}

/** Mahogany planks with pale caulking, a darker covering board around the deck, and grain that runs with them. */
export const WOOD = `{
  vec2 q = vObj.xz; float lane = q.x / 0.36, id = floor(lane), gap = abs(fract(lane) - 0.5);
  float rnd = fract(sin(id * 91.7) * 437.5), rim = smoothstep(0.6, 0.64, vRim);
  vec2 g = rim > 0.5 ? vec2(vRim * 2.2, q.y) : vec2(q.x, q.y + rnd * 9.0);
  float bend = texture2D(uNoise, vec2(g.x * 0.21, g.y * 0.016) + rnd).b;
  float ring = sin((g.x * 5.0 + bend * 16.0) * 3.0) * 0.5 + 0.5, pore = texture2D(uNoise, vec2(g.x * 2.6, g.y * 0.07)).a;
  vec3 dark = vec3(0.105, 0.022, 0.008), warm = vec3(0.34, 0.098, 0.028);
  vec3 c = vary(dark, warm, 0.3 + 0.4 * ring * bend + (rnd - 0.5) * 0.3 + (pore - 0.5) * 0.55);
  c = mix(c, dark * (0.8 + pore * 0.8), rim * 0.85);
  float seam = smoothstep(0.462, 0.476, gap) * (1.0 - rim) + (1.0 - smoothstep(0.006, 0.02, abs(vRim - 0.61))); c = mix(c, vec3(0.62, 0.5, 0.33), clamp(seam, 0.0, 1.0) * 0.85);
  diffuseColor.rgb = c; roughnessFactor = 0.42;
}`;

/** Paint of the sides: a boot stripe at the waterline and three claw marks. */
export const SIDES = `{
  vec3 c = uPaint; float y = vObj.y - 0.012 * (vObj.z + 3.0);
  float claw = 0.0; for (int i = 0; i < 3; i++) { float u = vObj.z + 5.4 - float(i) * 0.95 + (vObj.y - 1.1) * 0.85, k = 1.0 - abs(vObj.y - 1.15) / (0.95 - float(i) * 0.12); claw = max(claw, smoothstep(0.0, 0.05, 0.2 * k - abs(u))); }
  c = mix(c, uStripe, claw);
  c = mix(c, uEdge, (1.0 - smoothstep(0.0, 0.02, abs(y - 0.42 - 0.03 * vObj.z * step(vObj.z, 0.0) * -1.0) - 0.05)) * step(-7.5, vObj.z));
  if (vObj.z > 10.2) { float band = (1.0 - smoothstep(0.0, 0.03, abs(vObj.y - 0.78) - 0.09)); c = mix(c, uStripe, band); }
  float dirt = texture2D(uNoise, vec2(vObj.z * 0.05, vObj.y * 0.3)).b; c *= 0.86 + 0.28 * dirt;
  diffuseColor.rgb = c; roughnessFactor = 0.34;
}`;

export const LEATHER = `{
  float roll = abs(fract(vObj.x * 1.7) - 0.5); diffuseColor.rgb = uHide * (0.72 + 0.28 * (1.0 - smoothstep(0.36, 0.47, roll))) * (0.85 + 0.3 * texture2D(uNoise, vObj.xz * 0.6 + vObj.y).a);
  diffuseColor.rgb *= smoothstep(0.3, 1.5, vObj.y) * 0.55 + 0.45; roughnessFactor = 0.62;
}`;

/** Paint of the newer craft: a bright sweep along the side with a thin line beside it, and a second line at the water. */
export const LIVERY = `{
  float s = vObj.z - uSweep.x + (vObj.y - uSweep.w) * uSweep.y, f = fwidth(s) + 0.004;
  float at = uSweep.z * (0.75 + 0.25 * sin(vObj.y * 2.2 / uSweep.z));
  vec3 c = mix(uPaint, uStripe, smoothstep(-f, f, s) * (1.0 - smoothstep(at - f, at + f, s)));
  c = mix(c, uLip, smoothstep(-f, f, s - at - uSweep.z * 0.12) * (1.0 - smoothstep(-f, f, s - at - uSweep.z * 0.2)));
  float g = fwidth(vObj.y) + 0.003, line = abs(vObj.y - uLine.x) - uLine.y;
  c = mix(c, uEdge, 1.0 - smoothstep(-g, g, line));
  c *= 0.86 + 0.28 * texture2D(uNoise, vec2(vObj.z * 0.05, vObj.y * 0.3)).b;
  diffuseColor.rgb = c; roughnessFactor = 0.3;
}`;

/** Decks of the newer craft: 0 woven carbon, 1 grooved foam that gives a foot some hold. Both have a painted rim. */
export const SKIN = `{
  float rim = smoothstep(0.62, 0.66, vRim); vec2 q = vObj.xz; vec3 c;
  if (uDeck < 0.5) {
    vec2 g = q * 9.0, id = floor(g), e = fract(g) - 0.5; float over = step(mod(id.x + id.y, 4.0), 1.5), far = clamp(1.4 - max(fwidth(g.x), fwidth(g.y)) * 1.6, 0.0, 1.0);
    float bow = over > 0.5 ? 1.0 - 4.0 * e.x * e.x : 1.0 - 4.0 * e.y * e.y;
    c = vec3(0.014, 0.015, 0.019) * mix(1.6, (over > 0.5 ? 1.0 : 2.4) * (0.45 + 0.9 * bow), far); roughnessFactor = 0.32;
  } else {
    float u = abs(fract(q.x * 4.2) - 0.5), far = clamp(1.3 - fwidth(q.x * 4.2) * 2.0, 0.0, 1.0);
    c = mix(vec3(0.05, 0.055, 0.062), uStripe * 0.16 + 0.02, 0.35) * (1.0 - 0.6 * smoothstep(0.4, 0.46, u) * far) * (0.85 + 0.3 * texture2D(uNoise, q * 0.9).a); roughnessFactor = 0.88;
  }
  float w = fwidth(vRim) + 0.002;
  c = mix(c, uPaint, rim); c = mix(c, uStripe, 1.0 - smoothstep(0.014 - w, 0.014 + w, abs(vRim - 0.64)));
  diffuseColor.rgb = c; roughnessFactor = mix(roughnessFactor, 0.3, rim);
}`;

/** Uniforms every lacquered part of one shape reads: what its rays can hit, and the boxes it was bent from. */
export function castOf(shape: Shape, paint: THREE.Color, hide: THREE.Color, stripe: THREE.Color, lip: THREE.Color): Record<string, THREE.IUniform> {
  const list = Array.from({ length: SOLID_COUNT }, (_, i) => shape.solids[i] ?? ([[0, -900, 0], [0, 0, 0], 0] as Solid));
  const { half, low, high, step, from } = shape.crate;
  return {
    uAt: { value: list.map(([at]) => new THREE.Vector3(...at)) },
    uHalf: { value: list.map(([, h]) => new THREE.Vector3(...h)) },
    uTint: { value: list.map(([, , t]) => (t === "paint" ? paint : t === "hide" ? hide : t === "stripe" ? stripe : t === "lip" ? lip : new THREE.Color(t, t, t))) },
    uCrate: { value: new THREE.Vector4(half, low, high, step) },
    uFrom: { value: from },
  };
}
