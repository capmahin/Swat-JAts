/**
 * The SB-1 Riptide, a gun boat in lacquered mahogany. It starts as a stack of boxes; bending
 * their corners and subdividing the faces turns them into the hull. The shader keeps both shapes,
 * so in the menu the boxes can be seen turning into the boat.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { detail } from "./detail";
import { Cage } from "./subdivide";
import { traceUniforms, TRACE_FN } from "./varnish";

type P = readonly [number, number, number];
type G = THREE.BufferGeometry;

/** 0 a stack of boxes, 1 the finished boat. */
export const FORM: THREE.IUniform<number> = { value: 1 };

export interface BoatRig {
  /** Turns with the aim. */
  gun: THREE.Object3D;
  extras: THREE.Object3D;
  /** Hidden while the player looks through their eyes. */
  pilot: THREE.Object3D;
}

/** What every dashboard reads, each 0 to 1: speed, nitro, charge, hull. */
export const GAUGES = new THREE.Vector4(0, 1, 0, 1);

/** Four round gauges on one strip, needles and all, lit from inside. */
const DIALS = `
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

const PART = { side: 0, bottom: 1, wood: 2, leather: 3, paint: 4, glass: 5 } as const;
const PARTS = 6;

/** Bow to stern: z, keel height, chine (half width, height), gunwale (half width, height), deck edge half width, deck height. */
const STATIONS: ReadonlyArray<readonly [number, number, number, number, number, number, number, number]> = [
  [-11.2, 1.75, 0.07, 1.9, 0.16, 2.6, 0.07, 2.66],
  [-9.5, 0.35, 0.5, 1.15, 1.25, 2.5, 0.75, 2.66],
  [-7.0, -0.55, 1.35, 0.4, 2.25, 2.32, 1.5, 2.56],
  [-4.2, -0.98, 2.0, -0.02, 2.85, 2.1, 1.85, 2.36],
  [-1.6, -1.08, 2.3, -0.24, 3.05, 1.9, 1.9, 2.12],
  [1.6, -1.05, 2.42, -0.34, 3.02, 1.72, 1.9, 1.92],
  [4.6, -0.98, 2.42, -0.38, 2.86, 1.58, 1.85, 1.78],
  [7.8, -0.9, 2.34, -0.38, 2.62, 1.45, 1.65, 1.66],
  [10.4, -0.82, 2.2, -0.36, 2.36, 1.32, 1.4, 1.5],
];
const [WELL0, WELL1] = [4, 6];
const FLOOR = 0.62;

function hullCage(): Cage {
  const c = new Cage();
  const rings = STATIONS.map(([z, ky, cx, cy, gx, gy, dx, dy], i) => {
    const bz = -10.5 + i * 2.625;
    // Eight corners per box: keel, chine, gunwale and deck, right side first. Weight 1 marks the rim of the deck.
    const at: Array<[P, P, number]> = [
      [[0, ky, z], [0, -1.1, bz], 0], [[cx, cy, z], [2.3, -1.1, bz], 0], [[gx, gy, z], [2.3, 1.7, bz], 1], [[dx, dy, z], [1.4, 1.7, bz], 0.35],
      [[0, dy + 0.1, z], [0, 1.7, bz], 0], [[-dx, dy, z], [-1.4, 1.7, bz], 0.35], [[-gx, gy, z], [-2.3, 1.7, bz], 1], [[-cx, cy, z], [-2.3, -1.1, bz], 0],
    ];
    return at.map(([p, b, w]) => c.point(p, b, w));
  });
  const skin = [PART.bottom, PART.side, PART.wood, PART.wood, PART.wood, PART.wood, PART.side, PART.bottom];
  c.stack(rings, (r, i) => (r >= WELL0 && r < WELL1 && (i === 3 || i === 4) ? -1 : skin[i]));
  c.face(PART.side, ...[...rings[0]].reverse());
  c.face(PART.side, ...rings[rings.length - 1]);
  // Hard lines: the chine that throws the spray, the edge of the deck, the transom and the stem.
  for (const side of [1, 7]) c.crease(rings.map((r) => r[side]), 3);
  for (const side of [2, 6]) c.crease(rings.map((r) => r[side]), 2);
  c.crease(rings.map((r) => r[0]), 2);
  const last = rings[rings.length - 1];
  c.crease([...last, last[0]], 3);

  // The cockpit is sunk into the deck between two boxes.
  const low = rings.map((_, i) => {
    if (i < WELL0 || i > WELL1) return [];
    const [z, , , , , , dx] = STATIONS[i];
    const bz = -10.5 + i * 2.625;
    return [c.point([dx * 0.92, FLOOR, z], [1.4, 0.4, bz]), c.point([-dx * 0.92, FLOOR, z], [-1.4, 0.4, bz])];
  });
  for (let i = WELL0 + 1; i <= WELL1; i += 1) {
    const [a, b] = [rings[i - 1], rings[i]];
    const [f, g] = [low[i - 1], low[i]];
    c.face(PART.leather, f[0], g[0], b[3], a[3]);
    c.face(PART.leather, a[5], b[5], g[1], f[1]);
    c.face(PART.leather, f[1], g[1], g[0], f[0]);
  }
  const [r0, r1, l0, l1] = [rings[WELL0], rings[WELL1], low[WELL0], low[WELL1]];
  c.face(PART.leather, l0[1], l0[0], r0[3], r0[4], r0[5]);
  c.face(PART.leather, l1[0], l1[1], r1[5], r1[4], r1[3]);
  const rim = [...[4, 5, 6].map((i) => rings[i][3]), r1[4], ...[6, 5, 4].map((i) => rings[i][5]), r0[4], r0[3]];
  c.crease(rim, 3);
  for (const s of [0, 1]) c.crease([WELL0, WELL0 + 1, WELL1].map((i) => low[i][s]), 1);
  return c;
}

/** A row of boxes along z, each with its own half width, floor and roof: seats, hoods, scoops. */
function boxes(c: Cage, part: number, x: number, rows: ReadonlyArray<readonly [z: number, w: number, y0: number, y1: number]>): void {
  const rings = rows.map(([z, w, y0, y1]) => {
    const list: P[] = [[x - w, y0, z], [x + w, y0, z], [x + w, y1, z], [x - w, y1, z]];
    return list.map((p) => c.point(p, p));
  });
  c.stack(rings, () => part);
  c.face(part, ...[...rings[0]].reverse());
  c.face(part, ...rings[rings.length - 1]);
}

function fittingsCage(): Cage {
  const c = new Cage();
  // Two benches with their backs.
  for (const z of [0.7, 3.2]) {
    boxes(c, PART.leather, 0, [[z - 0.75, 1.55, FLOOR, FLOOR + 0.7], [z, 1.6, FLOOR, FLOOR + 0.62], [z + 0.45, 1.6, FLOOR, FLOOR + 0.66]]);
    boxes(c, PART.leather, 0, [[z + 0.42, 1.62, FLOOR, FLOOR + 1.62], [z + 0.62, 1.62, FLOOR, FLOOR + 1.72], [z + 0.95, 1.56, FLOOR, FLOOR + 1.6]]);
  }
  // Engine hood with a scoop on each side.
  boxes(c, PART.paint, 0, [[5.0, 0.7, 1.55, 1.95], [5.7, 1.15, 1.5, 2.55], [7.6, 1.2, 1.4, 2.62], [9.2, 0.9, 1.3, 2.1], [9.9, 0.6, 1.25, 1.6]]);
  for (const s of [-1, 1]) boxes(c, PART.paint, s * 0.62, [[5.9, 0.3, 2.35, 3.0], [6.7, 0.34, 2.3, 3.02], [8.2, 0.2, 2.2, 2.62]]);
  // Two swept fins hold the wing.
  for (const s of [-1, 1]) boxes(c, PART.paint, s * 2.12, [[6.4, 0.07, 1.3, 1.6], [7.6, 0.1, 1.25, 2.7], [8.9, 0.12, 1.2, 3.75], [10.1, 0.08, 1.15, 3.9]]);
  const wing = [-2.7, -1.35, 0, 1.35, 2.7].map((x) => {
    const lift = 0.35 * (1 - (x / 2.7) ** 2);
    const list: P[] = [[x, 3.62 + lift, 8.8], [x, 3.82 + lift, 8.9], [x, 3.78 + lift, 10.5], [x, 3.7 + lift, 10.5]];
    return list.map((p) => c.point(p, p));
  });
  c.stack(wing, () => PART.paint);
  c.face(PART.paint, ...[...wing[0]].reverse());
  c.face(PART.paint, ...wing[4]);
  return c;
}

function screenCage(): Cage {
  const c = new Cage();
  const xs = [-1.95, -1.3, 0, 1.3, 1.95];
  const low = xs.map((x) => c.point([x, 2.1, -1.95 + (Math.abs(x) / 1.95) ** 2.4 * 1.5]));
  const top = xs.map((x) => c.point([x * 0.93, 3.08 - Math.abs(x) * 0.09, -1.15 + (Math.abs(x) / 1.95) ** 2.4 * 1.7]));
  for (let i = 1; i < xs.length; i += 1) c.face(PART.glass, low[i - 1], low[i], top[i], top[i - 1]);
  return c;
}

const tube = (list: readonly P[], r: number, seg = 40, sides = 8): G => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(list.map((p) => new THREE.Vector3(...p))), seg, r, sides);
const rod = (a: P, b: P, r0: number, r1 = r0): G => {
  const [p, q] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
  const d = q.clone().sub(p);
  return new THREE.CylinderGeometry(r1, r0, d.length(), 14).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
};
const ball = (at: P, r: number, sx = 1, sy = 1, sz = 1): G => new THREE.SphereGeometry(r, 18, 12).scale(sx, sy, sz).translate(...at);
const join = (list: G[]): G => {
  const flat = list.map((g) => (g.index ? g.toNonIndexed() : g));
  for (const g of flat) for (const n of Object.keys(g.attributes)) if (n !== "position" && n !== "normal") g.deleteAttribute(n);
  return mergeGeometries(flat);
};

/** What the traced rays can hit on the boat itself, in its own space: centre, half size, colour. */
const SOLIDS: ReadonlyArray<readonly [P, P, string]> = [
  [[0, 2.05, 7.4], [1.15, 0.62, 2.2], "HOOD"],
  [[0, 1.5, 1.35], [1.6, 0.8, 0.26], "HIDE"],
  [[0, 1.5, 3.85], [1.6, 0.8, 0.26], "HIDE"],
  [[-0.75, 2.5, 0.9], [0.36, 0.55, 0.36], "vec3(0.03)"],
  [[0, 2.95, -5.4], [0.62, 0.42, 0.75], "vec3(0.05)"],
  [[0, 4.0, 9.7], [2.7, 0.14, 0.8], "HOOD"],
];

const GLOSS = `
uniform mat4 modelMatrix; uniform vec3 uPaint, uHide; uniform float uForm;
varying vec3 vObj, vWorld, vBox; varying float vRim;
#define HOOD uPaint
#define HIDE uHide
/* Slabs: the first of the boat's own boxes on the way of the ray. */
vec3 traceBoat(vec3 o, vec3 d, vec3 world, vec3 w){
  float best = 1e4; vec3 paint = vec3(0.0), n = vec3(0.0); vec3 inv = 1.0 / (d + vec3(0.00001));
${SOLIDS.slice(0, detail.phone ? 4 : SOLIDS.length)
  .map(([at, half, color]) => `  { vec3 a = (vec3(${at.join(", ")}) - o) * inv, b = abs(inv) * vec3(${half.join(", ")}); vec3 t0 = a - b, t1 = a + b; float in0 = max(max(t0.x, t0.y), t0.z), out0 = min(min(t1.x, t1.y), t1.z); if (in0 < out0 && in0 > 0.03 && in0 < best) { best = in0; paint = ${color}; n = -sign(d) * step(t0.yzx, t0.xyz) * step(t0.zxy, t0.xyz); } }`)
  .join("\n")}
  if (best > 9e3) return traceWorld(world, w);
  vec3 wn = normalize(mat3(modelMatrix) * n);
  return paint * (uLight * max(dot(wn, uSun), 0.0) * 0.32 + skyColor(normalize(wn + vec3(0.0, 1.0, 0.0))) * 0.9) + traceSky(world, normalize(reflect(w, wn) + vec3(0.0, 0.02, 0.0))) * 0.06;
}
vec3 vary(vec3 a, vec3 b, float t){ return mix(a, b, clamp(t, 0.0, 1.0)); }`;

/** Puts the box shape, the wood or paint, and the traced coat of varnish into a standard material. */
function lacquer(m: THREE.MeshStandardMaterial, key: string, o: { u: Record<string, THREE.IUniform>; form: THREE.IUniform<number>; paint: THREE.Color; hide: THREE.Color; coat: number; body?: string; extra?: Record<string, THREE.IUniform> }): THREE.MeshStandardMaterial {
  m.customProgramCacheKey = () => `boat-${key}`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, o.u, { uForm: o.form, uPaint: { value: o.paint }, uHide: { value: o.hide } }, o.extra);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 aBox; attribute float aWeight; uniform float uForm; varying vec3 vObj, vWorld, vBox; varying float vRim;")
      .replace("#include <begin_vertex>", `vec3 transformed = mix(aBox, position, uForm); vObj = position; vBox = aBox; vRim = aWeight; vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\n${TRACE_FN}\n${GLOSS}\n${o.extra ? "uniform vec3 uStripe, uEdge, uLip;" : ""}`)
      .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nif (uForm < 0.985) normal = normalize(mix(normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))), normal, smoothstep(0.6, 1.0, uForm)));\nvec3 coatN = normal;")
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\n${o.body ?? ""}`)
      .replace("#include <opaque_fragment>", `{
        vec3 w = normalize(vWorld - cameraPosition), n = inverseTransformDirection(coatN, viewMatrix), r = reflect(w, n);
        float f = 0.045 + 0.955 * pow(1.0 - clamp(dot(-w, n), 0.0, 1.0), 5.0);
        vec3 seen = min(traceBoat(vObj + (vec4(n, 0.0) * modelMatrix).xyz * 0.02, (vec4(r, 0.0) * modelMatrix).xyz, vWorld, r), vec3(26.0));
        outgoingLight = mix(outgoingLight, seen, f * ${o.coat.toFixed(2)});
        /* While it is still a stack of boxes, its edges glow. */
        if (uForm < 0.995) { vec3 e = abs(vBox) - vec3(2.3, 0.0, 0.0); float line = min(abs(fract((vBox.z + 10.5) / 2.625 + 0.5) - 0.5) * 2.625, min(max(abs(e.x), min(abs(vBox.y - 1.7), abs(vBox.y + 1.1))), 9.0)); outgoingLight += vec3(3.4, 1.9, 0.5) * (1.0 - smoothstep(0.02, 0.07, line)) * (1.0 - smoothstep(0.75, 1.0, uForm)); }
      }\n#include <opaque_fragment>`);
  };
  return m;
}

/** Mahogany planks with pale caulking, a darker covering board around the deck, and grain that runs with them. */
const WOOD = `{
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
const SIDES = `{
  vec3 c = uPaint; float y = vObj.y - 0.012 * (vObj.z + 3.0);
  float claw = 0.0; for (int i = 0; i < 3; i++) { float u = vObj.z + 5.4 - float(i) * 0.95 + (vObj.y - 1.1) * 0.85, k = 1.0 - abs(vObj.y - 1.15) / (0.95 - float(i) * 0.12); claw = max(claw, smoothstep(0.0, 0.05, 0.2 * k - abs(u))); }
  c = mix(c, uStripe, claw);
  c = mix(c, uEdge, (1.0 - smoothstep(0.0, 0.02, abs(y - 0.42 - 0.03 * vObj.z * step(vObj.z, 0.0) * -1.0) - 0.05)) * step(-7.5, vObj.z));
  if (vObj.z > 10.2) { float band = (1.0 - smoothstep(0.0, 0.03, abs(vObj.y - 0.78) - 0.09)); c = mix(c, uStripe, band); }
  float dirt = texture2D(uNoise, vec2(vObj.z * 0.05, vObj.y * 0.3)).b; c *= 0.86 + 0.28 * dirt;
  diffuseColor.rgb = c; roughnessFactor = 0.34;
}`;

const LEATHER = `{
  float roll = abs(fract(vObj.x * 1.7) - 0.5); diffuseColor.rgb = uHide * (0.72 + 0.28 * (1.0 - smoothstep(0.36, 0.47, roll))) * (0.85 + 0.3 * texture2D(uNoise, vObj.xz * 0.6 + vObj.y).a);
  diffuseColor.rgb *= smoothstep(0.3, 1.5, vObj.y) * 0.55 + 0.45; roughnessFactor = 0.62;
}`;

let shapes: { hull: G[]; fit: G[]; glass: G; chrome: G; dark: G; dials: G; pilot: G; base: G; gun: G; lamps: Array<[G, string]> } | null = null;
const rounds = detail.phone ? 2 : 3;

function shape(): NonNullable<typeof shapes> {
  if (shapes) return shapes;
  const rail = (s: number): P[] => STATIONS.map(([z, , , , gx, gy]) => [s * (gx * 0.985 + 0.03), gy - 0.09, z] as P);
  const chrome = [
    ...[-1, 1].map((s) => tube(rail(s), 0.075, 60)),
    tube([[0, 2.7, -11.3], [0, 1.95, -11.12], [0, 1.2, -10.5], [0, 0.5, -9.65], [0, 0, -8.3]], 0.07, 24),
    tube([-1.95, -1.3, 0, 1.3, 1.95].map((x) => [x * 0.93, 3.06 - Math.abs(x) * 0.09, -1.15 + (Math.abs(x) / 1.95) ** 2.4 * 1.7] as P), 0.045, 40),
    // Hand rails on the foredeck, cleats, and the exhausts along the hood.
    ...[-1, 1].flatMap((s) => [tube([[s * 1.5, 2.55, -4], [s * 1.35, 2.78, -5.2], [s * 1.05, 2.86, -6.8], [s * 0.7, 2.74, -8]], 0.035, 24), rod([s * 2.2, 1.6, 9.2], [s * 2.2, 1.85, 9.2], 0.06), tube([[s * 1.15, 1.95, 5.8], [s * 1.5, 2.05, 6.2], [s * 1.62, 1.95, 7.6], [s * 1.6, 1.8, 9.3], [s * 1.7, 1.75, 10.5]], 0.13, 30, 10)]),
    new THREE.TorusGeometry(0.34, 0.035, 8, 26).rotateX(-0.5).translate(-0.75, 1.95, -0.65),
    rod([-0.75, 1.85, -0.75], [-0.75, 1.6, -1.35], 0.04),
    // Nozzles of the two water jets.
    ...[-1, 1].map((s) => new THREE.CylinderGeometry(0.42, 0.5, 0.7, 20, 1, true).rotateX(Math.PI / 2).translate(s * 1.05, 0.25, 10.6)),
  ];
  const dark = [
    ...[-1, 1].map((s) => new THREE.CircleGeometry(0.44, 20).translate(s * 1.05, 0.25, 10.45)),
    new THREE.BoxGeometry(3.3, 0.5, 0.3).rotateX(-0.5).translate(0, 1.85, -1.35),
    // Rails that carry the two missiles.
    ...[-1, 1].flatMap((s) => [new THREE.BoxGeometry(0.16, 0.14, 3).translate(s * 2.62, 2.12, 5), rod([s * 2.55, 1.5, 4.1], [s * 2.62, 2.1, 4.1], 0.07), rod([s * 2.5, 1.45, 5.9], [s * 2.62, 2.1, 5.9], 0.07)]),
  ];
  const pilot = [ball([-0.75, 2.52, 0.85], 0.33, 1, 1.1, 1.12), ball([-0.75, 1.85, 0.95], 0.46, 1, 1.05, 0.62), rod([-1.1, 2.05, 0.8], [-1.02, 1.95, -0.45], 0.12, 0.09), rod([-0.4, 2.05, 0.8], [-0.48, 1.95, -0.45], 0.12, 0.09)];
  shapes = {
    hull: hullCage().build(rounds, PARTS),
    fit: fittingsCage().build(2, PARTS, 50),
    glass: screenCage().build(3, PARTS, 80)[PART.glass],
    chrome: join(chrome), dark: join(dark),
    dials: new THREE.PlaneGeometry(3.16, 0.416).translate(0, 0, 0.156).rotateX(-0.5).translate(0, 1.85, -1.35),
    pilot: join(pilot),
    base: join([new THREE.CylinderGeometry(0.62, 0.8, 0.34, 24).translate(0, 2.55, -5.4)]),
    gun: join([ball([0, 0, 0], 0.55, 1, 0.8, 1.25), ...[-0.3, 0.3].flatMap((x) => [rod([x, 0.04, -0.3], [x, 0.04, -2.9], 0.12, 0.1), rod([x, 0.04, -2.6], [x, 0.04, -3.05], 0.17, 0.17)]), new THREE.BoxGeometry(1.5, 0.75, 0.09).rotateX(0.35).translate(0, 0.18, 0.45)]),
    lamps: [[ball([-0.62, 2.72, -9.35], 0.11), "#ff2a18"], [ball([0.62, 2.72, -9.35], 0.11), "#19ff5a"], [ball([0, 4.3, 10.3], 0.1), "#fff2d0"]],
  };
  return shapes;
}

/** Builds the boat in one livery. Materials are kept by the hangar's own cache. */
export function buildBoat(trim: readonly [string, string, string, string], color: number, world: Record<string, THREE.IUniform>, mat: (key: string, make: () => THREE.Material) => THREE.Material): { root: THREE.Group; rig: BoatRig; pipes: P[]; tips: THREE.Vector3[]; length: number } {
  const s = shape();
  const root = new THREE.Group();
  const extras = new THREE.Group();
  const form = FORM;
  const u = traceUniforms(world);
  const [base, stripe, edge, lip] = trim.map((c) => new THREE.Color(c));
  const hide = new THREE.Color("#d9c3a0");
  const extra = { uStripe: { value: stripe }, uEdge: { value: edge }, uLip: { value: lip } };
  const add = (to: THREE.Group, g: G, m: THREE.Material, shadow = true): THREE.Mesh | null => {
    if (!g.getAttribute("position")) return null;
    const o = new THREE.Mesh(g, m);
    o.castShadow = o.receiveShadow = shadow;
    to.add(o);
    return o;
  };
  const std = (p: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ envMapIntensity: 0.7, ...p });
  const side = mat(`boatSide${color}`, () => lacquer(std({ metalness: 0.1 }), "side", { u, form, paint: base, hide, coat: 0.95, body: SIDES, extra }));
  const wood = mat(`boatWood${color}`, () => lacquer(std({}), "wood", { u, form, paint: base, hide, coat: 1, body: WOOD }));
  const leather = mat(`boatHide${color}`, () => lacquer(std({ side: THREE.DoubleSide }), "hide", { u, form, paint: base, hide, coat: 0.18, body: LEATHER }));
  const paint = mat(`boatPaint${color}`, () => lacquer(std({ metalness: 0.1, roughness: 0.32 }), "paint", { u, form, paint: base, hide, coat: 0.95, body: "{ diffuseColor.rgb = mix(uPaint, uStripe, smoothstep(0.5, 0.52, fract(vObj.x * 0.42 + 0.29)) * step(vObj.y, 3.2) * step(abs(vObj.x), 1.21) + step(3.55, vObj.y)); }", extra }));
  const bottom = mat(`boatBottom${color}`, () => lacquer(std({ color: stripe, roughness: 0.45 }), "bottom", { u, form, paint: stripe, hide, coat: 0.6 }));
  const by = [side, bottom, wood, leather, paint];
  s.hull.forEach((g, i) => i < 5 && add(root, g, by[i]));
  s.fit.forEach((g, i) => i < 5 && add(extras, g, by[i]));
  // The gauges lie on the sloping face of the dashboard, towards the driver.
  add(extras, s.dials, mat("boatDials", () => new THREE.ShaderMaterial({ uniforms: { uRead: { value: GAUGES }, uLamp: { value: new THREE.Color("#ffb45e") } }, vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", fragmentShader: DIALS })), false);
  add(extras, s.chrome, mat("boatChrome", () => std({ color: "#dfe3e8", roughness: 0.09, metalness: 1, envMapIntensity: 1.25, side: THREE.DoubleSide })));
  add(extras, s.dark, mat("boatDark", () => std({ color: "#0e1116", roughness: 0.55, metalness: 0.4, side: THREE.DoubleSide })));
  const pilot = add(extras, s.pilot, mat("boatPilot", () => std({ color: "#1c222c", roughness: 0.38 })));
  add(extras, s.base, mat("boatDark", () => std({})));
  const gun = new THREE.Group();
  gun.position.set(0, 2.98, -5.4);
  add(gun, s.gun, mat("boatGun", () => std({ color: "#3b4149", roughness: 0.36, metalness: 0.85 })));
  extras.add(gun);
  const glass = add(extras, s.glass, mat("boatGlass", () => new THREE.MeshPhysicalMaterial({ color: "#9cc6ea", roughness: 0.03, metalness: 0.2, transparent: true, opacity: 0.24, forceSinglePass: detail.phone, envMapIntensity: 2.2, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide })), false);
  if (glass) glass.renderOrder = 2;
  for (const [g, c] of s.lamps) add(extras, g, mat(`boatLamp${c}`, () => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(7) })), false);
  root.add(extras);
  return { root, rig: { gun, extras, pilot: pilot ?? extras }, pipes: [[-1.05, 0.25, 10.9], [1.05, 0.25, 10.9]], tips: [new THREE.Vector3(-2.7, 3.7, 10.2), new THREE.Vector3(2.7, 3.7, 10.2)], length: 21.6 };
}

export function disposeBoat(): void {
  if (!shapes) return;
  for (const g of [...shapes.hull, ...shapes.fit, shapes.glass, shapes.chrome, shapes.dark, shapes.dials, shapes.pilot, shapes.base, shapes.gun, ...shapes.lamps.map(([l]) => l)]) g.dispose();
  shapes = null;
}
