/**
 * The shape of the land. Mountains start as warped ridges; an erosion filter
 * then lets water run down them: it reads the slope at every point and carves
 * gullies that follow it, larger ones first, smaller ones branching into those.
 */
import { ROAD_Y, roadDistance } from "./roads";
import { fbm, hash2, valueNoise } from "./textures";

export const TILE = 1000;
export const SEG = 70;
const STEP = TILE / SEG;

const smooth = (a: number, b: number, v: number): number => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Land before any water touched it. */
export function rawHeight(x: number, z: number): number {
  const mask = smooth(0.52, 0.84, fbm(x / 1700 + 40, z / 1700 + 17, 3, 11));
  if (mask <= 0) return -60;
  let peak = 0;
  if (mask > 0.02) {
    // Bending the map first turns round cones into crests that wander and fork.
    const wx = x + (valueNoise(x / 430, z / 430, 31) - 0.5) * 300;
    const wz = z + (valueNoise(x / 430 + 9, z / 430, 32) - 0.5) * 300;
    let r = 1 - Math.abs(valueNoise(wx / 640, wz / 640, 23) * 2 - 1);
    r *= r;
    let sum = r;
    let amp = 0.5;
    let f = 1 / 330;
    // Each smaller ridge grows only where the larger one is already high.
    for (let i = 0; i < 3; i += 1) {
      const n = 1 - Math.abs(valueNoise(wx * f, wz * f, 24 + i) * 2 - 1);
      const w = Math.min(1, r * 1.7);
      r = n * n * w;
      sum += r * amp;
      amp *= 0.5;
      f *= 2.1;
    }
    peak = smooth(0.25, 1, mask) * (0.05 + (sum / 1.5) ** 1.5) * 540;
  }
  return -60 + smooth(0, 0.4, mask) * 72 + mask * 18 + peak + (fbm(x / 130, z / 130, 2, 57) - 0.5) * 20 * mask;
}

/** Depth of the last gully carved, -1 in a stream bed to 1 on a rib. For the look of the ground. */
export let flow = 0;

/** Carves gullies into a point of height y whose land falls by (gx, gz) per metre. */
function erode(x: number, z: number, y: number, gx: number, gz: number): number {
  flow = 0;
  const steep = Math.hypot(gx, gz);
  const much = smooth(10, 70, y) * smooth(0.1, 0.5, steep);
  if (much <= 0) return y;
  // Water runs along the slope, so the ribs between streams are counted across it.
  let dx = -gz / Math.max(steep, 0.001);
  let dz = gx / Math.max(steep, 0.001);
  let size = 210;
  let amp = 34;
  let total = 0;
  for (let o = 0; o < 3; o += 1) {
    const px = x / size;
    const pz = z / size;
    const ix = Math.floor(px);
    const iz = Math.floor(pz);
    let sum = 0;
    let turn = 0;
    let wt = 0;
    for (let j = -1; j <= 1; j += 1) {
      for (let i = -1; i <= 1; i += 1) {
        const cx = ix + i;
        const cz = iz + j;
        const ax = px - cx - hash2(cx, cz, 601 + o);
        const az = pz - cz - hash2(cx, cz, 611 + o);
        const q = ax * ax + az * az;
        if (q > 2.6) continue;
        const w = Math.exp(-q * 2.6);
        const phase = (ax * dx + az * dz) * 6.2832;
        sum += Math.cos(phase) * w;
        turn -= Math.sin(phase) * w;
        wt += w;
      }
    }
    sum /= wt;
    turn /= wt;
    // Sharp ribs, rounded beds; the next, smaller streams run into these at an angle.
    const rib = 1 - Math.sqrt(Math.max(0, 0.5 - 0.5 * sum));
    total += (rib - 0.55) * amp;
    flow += sum * [0.55, 0.3, 0.15][o];
    const nx = dx + -dz * turn * 1.1;
    const nz = dz + dx * turn * 1.1;
    const l = Math.hypot(nx, nz) || 1;
    dx = nx / l;
    dz = nz / l;
    size *= 0.46;
    amp *= 0.5;
  }
  flow *= much;
  return y + total * much;
}

/** Beaches and the level bench under roads. */
function finish(x: number, z: number, h: number): number {
  let y = h > 0 && h < 14 ? h * h * (1 / 14) * 0.7 + h * 0.3 : h;
  if (y > -6) {
    // Hills are cut back beside a road, low ground is filled.
    const d = roadDistance(x, z);
    if (d < 420) {
      // Cuttings are blasted, not planed: their slope and ledges wander.
      const far = Math.max(0, d - 40);
      const wild = far > 0 && y > ROAD_Y ? fbm(x / 120, z / 120, 3, 91) : 0.5;
      y = Math.min(y, ROAD_Y - 0.7 + far * (0.45 + wild * 0.95) + (wild - 0.5) * Math.min(60, far * 0.9));
      y += (ROAD_Y - 0.7 - y) * smooth(-5, 6, y) * smooth(80, 40, d);
    }
  }
  return y;
}

/** Ground height at any point; below zero is sea bed. The same everywhere, every run. */
export function groundHeight(x: number, z: number): number {
  const h = rawHeight(x, z);
  if (h <= 14) return finish(x, z, h);
  return finish(x, z, erode(x, z, h, (rawHeight(x + STEP, z) - h) / STEP, (rawHeight(x, z + STEP) - h) / STEP));
}

/** All heights of one tile with a ring around it, and its gullies: the same values as groundHeight, three times faster. Pauses every few rows. */
export function* tileHeights(ox: number, oz: number): Generator<void, { h: Float32Array; gully: Float32Array; top: number }> {
  const N = SEG + 3;
  const M = N + 1;
  const raw = new Float32Array(M * M);
  for (let j = 0; j < M; j += 1) {
    if (j % 4 === 3) yield;
    for (let i = 0; i < M; i += 1) raw[j * M + i] = rawHeight(ox + (i - 1) * STEP, oz + (j - 1) * STEP);
  }
  const h = new Float32Array(N * N);
  const gully = new Float32Array(N * N);
  let top = -99;
  for (let j = 0; j < N; j += 1) {
    if (j % 3 === 2) yield;
    for (let i = 0; i < N; i += 1) {
      const [x, z, k] = [ox + (i - 1) * STEP, oz + (j - 1) * STEP, j * M + i];
      const y = raw[k];
      let v = y;
      if (y > 14) {
        v = erode(x, z, y, (raw[k + 1] - y) / STEP, (raw[k + M] - y) / STEP);
        gully[j * N + i] = flow;
      }
      v = finish(x, z, v);
      h[j * N + i] = v;
      if (v > top) top = v;
    }
  }
  return { h, gully, top };
}
