/**
 * Everything on four wheels: a saloon, a tall wagon, a delivery truck, a coach, and the black car
 * of the Choir. Each is lofted from a handful of cross-sections, then fitted with glass, lamps,
 * seams and wheels. One material paints them all; what lights up is told by every car itself.
 */
import * as THREE from "three";
import { mergeGeometries, toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { detail } from "./detail";
import { lit } from "./lights";

type G = THREE.BufferGeometry;
/** What a triangle is made of. */
export const PART = { paint: 0, glass: 1, black: 2, chrome: 3, head: 4, tail: 5, left: 6, right: 7, red: 8, blue: 9, tyre: 10, torn: 11, cargo: 12, back: 13 } as const;

const part = (g: G, kind: number): G => {
  const n = g.index ? g.toNonIndexed() : g;
  n.deleteAttribute("uv");
  n.setAttribute("aPart", new THREE.BufferAttribute(new Float32Array(n.getAttribute("position").count).fill(kind), 1));
  return n;
};
const box = (kind: number, w: number, h: number, l: number, x: number, y: number, z: number, rx = 0): G => part(new THREE.BoxGeometry(w, h, l).rotateX(rx).translate(x, y, z), kind);
const twins = (kind: number, w: number, h: number, l: number, x: number, y: number, z: number, rx = 0): G[] => [box(kind, w, h, l, x, y, z, rx), box(kind, w, h, l, -x, y, z, rx)];

/** Skins a row of half cross-sections (x outwards, y up), mirrored, with closed ends. `kinds` names each strip. */
function loft(z: readonly number[], rows: ReadonlyArray<ReadonlyArray<readonly [number, number]>>, kinds: number | ((i: number, j: number) => number), crease = 0.62): G[] {
  const made = new Map<number, number[]>();
  const put = (kind: number, ...p: ReadonlyArray<readonly [number, number, number]>): void => {
    let list = made.get(kind);
    if (!list) made.set(kind, (list = []));
    for (const v of p) list.push(...v);
  };
  const n = rows[0].length;
  for (const m of [1, -1]) {
    for (let i = 0; i + 1 < rows.length; i += 1) for (let j = 0; j + 1 < n; j += 1) {
      const at = (a: number, b: number): readonly [number, number, number] => [rows[a][b][0] * m, rows[a][b][1], z[a]];
      const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      const kind = typeof kinds === "number" ? kinds : kinds(i, j);
      // Stations run from the front (-z) to the back.
      if (m > 0) put(kind, a, c, b, a, d, c);
      else put(kind, a, b, c, a, c, d);
    }
    for (const [i, s] of [[0, 1], [rows.length - 1, -1]] as const) for (let j = 0; j + 1 < n; j += 1) {
      const [p, q] = [rows[i][j], rows[i][j + 1]];
      const [a, b, c, d] = [[p[0] * m, p[1], z[i]], [q[0] * m, q[1], z[i]], [0, q[1], z[i]], [0, p[1], z[i]]] as const;
      const kind = typeof kinds === "number" ? kinds : kinds(-1, j);
      if (m * s > 0) put(kind, a, d, c, a, c, b);
      else put(kind, a, c, d, a, b, c);
    }
  }
  return [...made].map(([kind, p]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    g.computeVertexNormals();
    return part(toCreasedNormals(g, crease), kind);
  });
}

/** Tyre, rim with spokes, and the dark arch round it. */
function wheels(half: number, r: number, zs: readonly number[], wide = 0.22): G[] {
  const out: G[] = [];
  const seg = detail.phone ? 12 : 20;
  for (const z of zs) for (const s of [1, -1]) {
    const x = s * (half - wide * 0.45);
    out.push(part(new THREE.CylinderGeometry(r, r, wide, seg).rotateZ(Math.PI / 2).translate(x, r, z), PART.tyre));
    out.push(part(new THREE.CylinderGeometry(r * 0.66, r * 0.7, 0.03, seg).rotateZ(Math.PI / 2).translate(x + s * wide * 0.5, r, z), PART.black));
    for (let i = 0; i < 5; i += 1) out.push(part(new THREE.BoxGeometry(0.035, r * 1.2, 0.07).rotateX((i / 5) * Math.PI).translate(x + s * (wide * 0.5 + 0.02), r, z), PART.chrome));
    out.push(part(new THREE.RingGeometry(r * 1.0, r * 1.22, seg, 1, 0, Math.PI).rotateY((s * Math.PI) / 2).translate(s * (half + 0.006), r, z), PART.black));
  }
  return out;
}

/** Bonnet, boot and doors of a passenger car; `h` tells how tall it stands. */
function saloon(tall: boolean, hunter = false): G[] {
  const L = tall ? 4.75 : 4.55;
  const W = tall ? 0.95 : 0.91;
  const [belt, roof] = tall ? [1.08, 1.78] : [0.93, 1.42];
  const hood = belt - (tall ? 0.03 : 0.06);
  const f = -L / 2;
  const b = L / 2;
  const ring = (w: number, lo: number, hi: number, top: number): Array<[number, number]> => [[0, lo], [w * 0.86, lo], [w * 0.97, lo + 0.12], [w, (lo + hi) / 2], [w * 0.985, hi - 0.09], [w * 0.93, hi], [w * 0.5, top], [0, top + 0.012]];
  const rows: Array<[number, Array<[number, number]>]> = [
    [f, ring(W * 0.78, 0.3, hood - 0.22, hood - 0.2)], [f + 0.1, ring(W * 0.9, 0.22, hood - 0.13, hood - 0.1)], [f + 0.42, ring(W * 0.975, 0.2, hood - 0.05, hood - 0.02)], [f + 0.95, ring(W, 0.2, hood, hood + 0.035)],
    [-0.75, ring(W, 0.2, belt, belt + 0.02)], [0.6, ring(W, 0.2, belt + 0.01, belt + 0.02)], [b - (tall ? 0.5 : 0.95), ring(W, 0.2, belt + 0.03, belt + 0.05)], [b - 0.34, ring(W * 0.985, 0.2, belt + 0.02, belt + 0.045)], [b - 0.08, ring(W * 0.92, 0.26, belt - 0.02, belt)], [b, ring(W * 0.84, 0.34, belt - 0.1, belt - 0.09)],
  ];
  const out = loft(rows.map(([z]) => z), rows.map(([, r]) => r), (_, j) => (j < 2 ? PART.black : PART.paint));
  // Glasshouse: the pillars stay in the colour of the car.
  const [z0, z1, z2, z3] = tall ? [-0.95, -0.28, 1.72, 2.22] : [-0.98, -0.12, 1.02, 1.72];
  const cab = (lift: number, half: number): Array<[number, number]> => [[half * 0.955, belt - 0.02], [half * 0.955 - 0.115 * lift, belt + (roof - belt - 0.1) * lift], [half * 0.9 - 0.17 * lift, belt + (roof - belt - 0.02) * lift], [half * 0.45, belt + (roof - belt) * lift], [0, belt + (roof - belt + 0.015) * lift]];
  out.push(...loft([z0, z1, z1 + 0.05, z2 - 0.05, z2, z3], [cab(0.02, W), cab(1, W), cab(1, W), cab(1, W), cab(1, W), cab(0.03, W)], (i, j) => (i === 0 || i === 4 ? (j > 0 ? PART.glass : PART.paint) : i === 2 && j === 0 ? PART.glass : PART.paint), 0.5));
  for (const s of [1, -1]) {
    // Pillar between the doors, gutters and seams.
    const mid = (z1 + z2) / 2;
    out.push(part(new THREE.BoxGeometry(0.03, roof - belt - 0.06, 0.09).rotateZ(s * 0.17).translate(s * (W * 0.955 - 0.05), (belt + roof) / 2 - 0.04, mid), PART.black));
    for (const z of [z0 + 0.12, mid, z2 - 0.16]) out.push(box(PART.black, 0.014, belt - 0.36, 0.014, s * (W + 0.002), (belt + 0.3) / 2 + 0.02, z));
    out.push(box(PART.black, 0.014, 0.014, z2 - z0 - 0.3, s * (W + 0.002), 0.31, (z0 + z2) / 2));
    for (const z of [mid - 0.22, z2 - 0.34]) out.push(box(PART.chrome, 0.03, 0.03, 0.17, s * (W + 0.012), belt - 0.16, z));
    out.push(box(PART.paint, 0.2, 0.12, 0.1, s * (W + 0.1), belt + 0.1, z0 + 0.32), box(PART.glass, 0.16, 0.09, 0.01, s * (W + 0.1), belt + 0.1, z0 + 0.375));
  }
  out.push(...twins(PART.head, 0.4, 0.13, 0.06, W * 0.6, hood - 0.2, f + 0.03), ...twins(PART.tail, 0.46, 0.12, 0.05, W * 0.55, belt - 0.13, b - 0.002));
  out.push(box(PART.right, 0.12, 0.1, 0.07, W * 0.86, hood - 0.21, f + 0.07), box(PART.left, 0.12, 0.1, 0.07, -W * 0.86, hood - 0.21, f + 0.07), box(PART.right, 0.12, 0.09, 0.06, W * 0.8, belt - 0.25, b - 0.03), box(PART.left, 0.12, 0.09, 0.06, -W * 0.8, belt - 0.25, b - 0.03));
  out.push(box(PART.black, W * 0.9, 0.14, 0.05, 0, hood - 0.24, f + 0.005), box(PART.chrome, W * 0.92, 0.02, 0.05, 0, hood - 0.16, f), box(PART.black, W * 1.5, 0.15, 0.08, 0, 0.36, f + 0.04), box(PART.black, W * 1.5, 0.16, 0.08, 0, 0.42, b - 0.02), box(PART.back, 0.5, 0.11, 0.02, 0, 0.58, b + 0.004), box(PART.chrome, 0.16, 0.05, 0.12, W * 0.6, 0.27, b));
  out.push(...wheels(W, tall ? 0.37 : 0.33, [f + 0.88, b - 0.9]));
  if (hunter) {
    out.push(box(PART.black, 1.05, 0.08, 0.2, 0, roof + 0.03, 0.35), box(PART.red, 0.44, 0.1, 0.17, -0.29, roof + 0.11, 0.35), box(PART.blue, 0.44, 0.1, 0.17, 0.29, roof + 0.11, 0.35));
    // A ram of steel tube in front of the grille.
    for (const y of [0.42, 0.68]) out.push(part(new THREE.CylinderGeometry(0.04, 0.04, 1.35, 8).rotateZ(Math.PI / 2).translate(0, y, f - 0.13), PART.black));
    for (const x of [-0.45, 0.45]) out.push(part(new THREE.CylinderGeometry(0.045, 0.045, 0.5, 8).translate(x, 0.54, f - 0.12), PART.black));
  } else if (tall) for (const s of [1, -1]) out.push(box(PART.chrome, 0.035, 0.035, 1.6, s * 0.62, roof + 0.05, 0.72));
  return out;
}

function truck(): G[] {
  const [f, W] = [-3.7, 1.12];
  const face = (w: number, lo: number, hi: number): Array<[number, number]> => [[0, lo], [w * 0.95, lo], [w, lo + 0.15], [w, 1.55], [w * 0.95, hi - 0.12], [w * 0.86, hi], [0, hi + 0.03]];
  const out = loft([f, f + 0.12, f + 0.75, f + 1.75], [face(W * 0.94, 0.5, 1.95), face(W, 0.42, 2.25), face(W, 0.42, 2.45), face(W, 0.42, 2.45)], (_, j) => (j < 1 ? PART.black : PART.paint));
  out.push(box(PART.glass, W * 1.74, 0.78, 0.05, 0, 1.86, f + 0.03, 0.14), ...twins(PART.glass, 0.03, 0.62, 0.85, W - 0.005, 1.8, f + 0.85), ...twins(PART.black, 0.1, 0.42, 0.18, W + 0.16, 1.75, f + 0.35));
  out.push(box(PART.cargo, 2.36, 2.35, 5.35, 0, 1.98, 1.05), box(PART.black, 1.0, 0.24, 7.0, 0, 0.62, 0.05), box(PART.chrome, 2.4, 0.07, 5.4, 0, 0.82, 1.05), box(PART.chrome, 2.4, 0.07, 5.4, 0, 3.15, 1.05));
  for (const x of [-0.6, 0, 0.6]) out.push(box(PART.black, 0.03, 2.1, 0.02, x, 1.98, 3.735));
  for (const x of [-0.36, 0.36]) out.push(box(PART.chrome, 0.04, 2.0, 0.04, x, 1.98, 3.75));
  out.push(...twins(PART.head, 0.34, 0.18, 0.06, 0.74, 0.86, f - 0.005), ...twins(PART.tail, 0.3, 0.14, 0.06, 0.88, 0.72, 3.62), box(PART.right, 0.14, 0.14, 0.06, 1.02, 0.86, f + 0.02), box(PART.left, 0.14, 0.14, 0.06, -1.02, 0.86, f + 0.02), box(PART.right, 0.12, 0.12, 0.06, 1.06, 0.9, 3.7), box(PART.left, 0.12, 0.12, 0.06, -1.06, 0.9, 3.7));
  out.push(box(PART.black, 1.9, 0.32, 0.12, 0, 0.5, f), box(PART.black, 1.3, 0.34, 0.04, 0, 1.18, f - 0.01), box(PART.back, 0.5, 0.12, 0.02, 0, 0.62, 3.66), box(PART.black, 2.2, 0.12, 0.1, 0, 0.45, 3.6));
  out.push(...wheels(W, 0.46, [f + 1.05, 1.9, 2.95], 0.32));
  return out;
}

function coach(): G[] {
  const [f, b, W] = [-5.6, 5.6, 1.24];
  const ring = (w: number, lo: number, hi: number): Array<[number, number]> => [[0, lo], [w * 0.97, lo], [w, lo + 0.1], [w, 1.45], [w * 0.985, 2.6], [w * 0.95, hi - 0.1], [w * 0.8, hi], [0, hi + 0.04]];
  const out = loft([f, f + 0.18, f + 0.6, b - 0.25, b], [ring(W * 0.93, 0.5, 2.95), ring(W * 0.99, 0.4, 3.08), ring(W, 0.36, 3.12), ring(W, 0.36, 3.12), ring(W * 0.95, 0.5, 3.02)], (i, j) => (j < 1 ? PART.black : j === 3 && i > 0 && i < 3 ? PART.glass : PART.paint));
  out.push(box(PART.glass, W * 1.7, 1.35, 0.05, 0, 1.95, f + 0.02, 0.05), box(PART.glass, W * 1.5, 0.8, 0.04, 0, 2.15, b + 0.0));
  for (let i = 1; i < 8; i += 1) out.push(...twins(PART.black, 0.03, 1.12, 0.09, W * 0.995, 2.03, f + 0.6 + i * 1.32));
  out.push(...twins(PART.head, 0.36, 0.16, 0.06, 0.85, 0.82, f + 0.01), ...twins(PART.tail, 0.18, 0.5, 0.06, 1.02, 1.2, b - 0.01), box(PART.right, 0.14, 0.14, 0.08, 1.12, 0.84, f + 0.07), box(PART.left, 0.14, 0.14, 0.08, -1.12, 0.84, f + 0.07), box(PART.right, 0.14, 0.16, 0.06, 1.04, 0.82, b), box(PART.left, 0.14, 0.16, 0.06, -1.04, 0.82, b));
  out.push(box(PART.right, 1.5, 0.22, 0.05, 0, 2.86, f + 0.08), box(PART.black, 2.0, 0.24, 0.1, 0, 0.5, f + 0.02), box(PART.black, 2.0, 0.24, 0.1, 0, 0.5, b), box(PART.back, 0.5, 0.12, 0.02, 0, 0.72, b + 0.005), box(PART.cargo, 1.6, 0.26, 2.2, 0, 3.24, 1.5));
  out.push(...wheels(W, 0.48, [f + 1.9, b - 2.3], 0.32));
  return out;
}

export interface Model {
  geo: G;
  /** Half its width and length, and its height. */
  w: number;
  l: number;
  h: number;
  mass: number;
  /** Lamps: x outwards, y, z of the front and of the back. */
  head: readonly [number, number, number];
  tail: readonly [number, number, number];
}

let made: Model[] | null = null;
/** 0 saloon, 1 wagon, 2 truck, 3 coach, 4 hunter. */
export function models(): Model[] {
  if (made) return made;
  const m = (g: G[], w: number, l: number, h: number, mass: number, head: Model["head"], tail: Model["tail"]): Model => ({ geo: mergeGeometries(g), w, l, h, mass, head, tail });
  made = [
    m(saloon(false), 0.93, 2.3, 1.45, 1.3, [0.55, 0.68, -2.3], [0.5, 0.8, 2.3]),
    m(saloon(true), 0.97, 2.4, 1.85, 1.9, [0.57, 0.86, -2.4], [0.5, 0.95, 2.4]),
    m(truck(), 1.2, 3.75, 3.2, 5.5, [0.74, 0.86, -3.75], [0.88, 0.72, 3.7]),
    m(coach(), 1.26, 5.65, 3.2, 9, [0.85, 0.82, -5.65], [1.02, 1.2, 5.65]),
    m(saloon(false, true), 0.93, 2.42, 1.6, 1.8, [0.55, 0.68, -2.3], [0.5, 0.8, 2.3]),
  ];
  return made;
}

/** Paint, glass, lamps and tyres. `aLive`: brake, left, right, siren. */
export function coachwork(noise: THREE.IUniform, time: THREE.IUniform, rain: THREE.IUniform, lamps: THREE.IUniform): THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ envMapIntensity: 0.9 });
  m.customProgramCacheKey = () => "coachwork";
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uNoise: noise, uTime: time, uRain: rain, uLamps: lamps });
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>
        attribute float aPart; varying float vPart; varying vec3 vPaint, vAt; varying vec4 vLive;
        #ifdef USE_INSTANCING
        attribute vec3 aPaint; attribute vec4 aLive;
        #endif`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        vPart = aPart; vAt = position; vPaint = vec3(0.5); vLive = vec4(0.0);
        #ifdef USE_INSTANCING
        vPaint = aPaint; vLive = aLive;
        #endif
        #ifdef USE_BATCHING_COLOR
        vPaint = vColor.rgb; vLive = vec4(0.0, 0.0, 0.0, -1.0);
        #endif`);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vPart; varying vec3 vPaint, vAt; varying vec4 vLive; uniform sampler2D uNoise; uniform float uTime, uRain, uLamps; vec3 cGlow;")
      .replace("#include <color_fragment>", "")
      .replace("#include <metalnessmap_fragment>", `
        float metalnessFactor = 0.0;
        {
          int k = int(vPart + 0.5); cGlow = vec3(0.0); vec3 c = vPaint; float n = texture2D(uNoise, vAt.zy * 0.23 + vAt.x * 0.31).b, f = texture2D(uNoise, vAt.zy * 1.9 + vAt.x).a;
          /* A wreck has lost its shine, its light and most of its glass. */
          float dead = step(vLive.w, -0.5), on = (1.0 - dead);
          roughnessFactor = 0.24; metalnessFactor = 0.25;
          if (k == 0) { float dirt = smoothstep(0.75, 0.2, vAt.y + n * 0.3) * 0.5; c = mix(c, vec3(0.09, 0.08, 0.07), dirt); roughnessFactor = mix(0.2, 0.7, dirt); if (dead > 0.5) { c = mix(c * 0.6, vec3(0.012), smoothstep(0.35, 0.7, n + f * 0.25)); roughnessFactor = 0.6; } }
          else if (k == 1) { c = vec3(0.012, 0.016, 0.02); roughnessFactor = 0.05; metalnessFactor = 0.1; if (dead > 0.5) { float net = smoothstep(0.47, 0.5, abs(fract(f * 7.0) - 0.5)); c = mix(vec3(0.05), vec3(0.4), net); roughnessFactor = 0.5; } else cGlow = vec3(0.05, 0.035, 0.02) * uLamps * 0.35; }
          else if (k == 2) { c = vec3(0.018); roughnessFactor = 0.62; metalnessFactor = 0.0; }
          else if (k == 3) { c = vec3(0.72); roughnessFactor = 0.16; metalnessFactor = 1.0; }
          else if (k == 4) { c = vec3(0.7); cGlow = vec3(1.0, 0.9, 0.7) * (0.8 + 9.0 * uLamps) * on; }
          else if (k == 5) { c = vec3(0.24, 0.01, 0.008); cGlow = vec3(1.0, 0.045, 0.02) * (0.15 + 1.5 * uLamps + 9.0 * max(vLive.x, 0.0)) * on; }
          else if (k == 6 || k == 7) { float b = k == 6 ? vLive.y : vLive.z; c = vec3(0.35, 0.12, 0.01); cGlow = vec3(1.0, 0.36, 0.02) * (b * step(0.45, fract(uTime * 1.5)) * 9.0 + 0.12) * on; }
          else if (k == 8 || k == 9) { float flash = step(0.5, fract(uTime * 2.6 + (k == 8 ? 0.0 : 0.5))) * step(0.3, fract(uTime * 15.0)); c = k == 8 ? vec3(0.4, 0.01, 0.01) : vec3(0.01, 0.04, 0.5); cGlow = (k == 8 ? vec3(1.0, 0.04, 0.03) : vec3(0.06, 0.2, 1.0)) * (0.2 + 16.0 * flash * max(vLive.w, 0.0)) * on; }
          else if (k == 10) { c = vec3(0.016); roughnessFactor = 0.85; metalnessFactor = 0.0; }
          else if (k == 11) { /* torn edges: bright bent steel, soot and foam */ c = mix(vec3(0.34, 0.32, 0.3), vec3(0.03, 0.026, 0.022), smoothstep(0.38, 0.62, n * 0.5 + f * 0.5)); roughnessFactor = 0.5; metalnessFactor = 0.8; }
          else if (k == 12) { c = mix(vec3(0.62, 0.62, 0.6), vPaint, 0.18); c *= 0.85 + 0.3 * n; float stripe = step(abs(vAt.y - 1.45), 0.16); c = mix(c, vPaint, stripe); roughnessFactor = 0.45; metalnessFactor = 0.1; if (dead > 0.5) c *= 0.35 + 0.5 * f; }
          else { c = vec3(0.75, 0.72, 0.6) * (0.35 + 0.65 * step(0.35, fract(vAt.x * 14.0))); cGlow = c * 0.18 * uLamps * on; }
          roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.6, uRain * step(0.3, roughnessFactor));
          diffuseColor.rgb = c;
        }`)
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n totalEmissiveRadiance += cGlow;");
  };
  return lit(m);
}
