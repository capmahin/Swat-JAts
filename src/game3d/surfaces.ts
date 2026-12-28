/**
 * Procedural PBR surfaces: every material is computed once at start as color,
 * height, normals, roughness and metalness. Nothing is loaded from disk.
 */
import * as THREE from "three";
import { fbm, hash2, valueNoise } from "./textures";

/** One texel: linear-ish sRGB color 0..1, height 0..1, roughness, metalness. */
interface Texel {
  r: number;
  g: number;
  b: number;
  h: number;
  rough: number;
  metal: number;
}

export interface Pbr {
  /** RGB = color, A = height. */
  map: THREE.DataTexture;
  /** RG = normal, B = roughness, A = cavity. For the world shaders. */
  packed: THREE.DataTexture;
  /** Standard maps, for ordinary materials. */
  normal: THREE.DataTexture;
  orm: THREE.DataTexture;
}

function tile(data: Uint8Array, n: number, srgb: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(data, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/** Runs a seamless texel function over an n x n tile. `relief` scales the normals. */
function build(n: number, relief: number, fn: (u: number, v: number, out: Texel) => void): Pbr {
  const px = n * n;
  const map = new Uint8Array(px * 4);
  const packed = new Uint8Array(px * 4);
  const normal = new Uint8Array(px * 4);
  const orm = new Uint8Array(px * 4);
  const h = new Float32Array(px);
  const o: Texel = { r: 0, g: 0, b: 0, h: 0, rough: 1, metal: 0 };
  const byte = (v: number): number => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0; y < n; y += 1) {
    for (let x = 0; x < n; x += 1) {
      const i = y * n + x;
      fn(x / n, y / n, o);
      h[i] = o.h;
      map.set([byte(o.r), byte(o.g), byte(o.b), byte(o.h)], i * 4);
      packed[i * 4 + 2] = byte(o.rough);
      orm.set([255, byte(o.rough), byte(o.metal), 255], i * 4);
    }
  }
  const at = (x: number, y: number): number => h[((y + n) % n) * n + ((x + n) % n)];
  const s = (relief * n) / 256;
  for (let y = 0; y < n; y += 1) {
    for (let x = 0; x < n; x += 1) {
      const i = (y * n + x) * 4;
      const dx = (at(x - 1, y) - at(x + 1, y)) * s;
      const dy = (at(x, y - 1) - at(x, y + 1)) * s;
      const l = 1 / Math.hypot(dx, dy, 1);
      normal.set([byte(dx * l * 0.5 + 0.5), byte(dy * l * 0.5 + 0.5), byte(l * 0.5 + 0.5), 255], i);
      packed[i] = normal[i];
      packed[i + 1] = normal[i + 1];
      // Cavities: texels lower than their surroundings.
      const c = at(x, y) - (at(x - 4, y) + at(x + 4, y) + at(x, y - 4) + at(x, y + 4)) / 4;
      packed[i + 3] = byte(0.8 + c * 3);
      orm[i] = packed[i + 3];
    }
  }
  return { map: tile(map, n, true), packed: tile(packed, n, false), normal: tile(normal, n, false), orm: tile(orm, n, false) };
}

/** Distance between the two nearest cell points: near zero along straight, angular cracks. */
function cells(x: number, y: number, wx: number, wy: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let a = 9;
  let b = 9;
  for (let j = -1; j <= 1; j += 1) {
    for (let i = -1; i <= 1; i += 1) {
      const cx = (((xi + i) % wx) + wx) % wx;
      const cy = (((yi + j) % wy) + wy) % wy;
      const d = Math.hypot(xi + i + hash2(cx, cy, seed) - x, yi + j + hash2(cx, cy, seed + 1) - y);
      if (d < a) {
        b = a;
        a = d;
      } else if (d < b) b = d;
    }
  }
  return b - a;
}

const step = (a: number, b: number, v: number): number => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const set = (o: Texel, r: number, g: number, b: number, k = 1): void => {
  o.r = r * k;
  o.g = g * k;
  o.b = b * k;
};

/** Fractured mountain granite: angular blocks, ledges and fine grain. */
export const rock = (): Pbr =>
  build(512, 10, (u, v, o) => {
    const wx = (fbm(u * 4, v * 4, 2, 301, 4) - 0.5) * 0.9;
    const wy = (fbm(u * 4, v * 4, 2, 305, 4) - 0.5) * 0.9;
    const big = fbm(u * 5 + wx, v * 5 + wy, 3, 311, 5);
    // Blocks are wider than tall, like bedded stone.
    const c1 = cells(u * 5 + wx, v * 9 + wy, 5, 9, 323);
    const c2 = cells(u * 14 + wx * 2, v * 22 + wy * 2, 14, 22, 327);
    const fine = fbm(u * 60, v * 60, 2, 331, 60);
    // Cracks open and close along their length, so blocks never read as tiles.
    const open = step(0.46, 0.64, fbm(u * 7, v * 7, 2, 337, 7));
    const cut = (1 - step(0, 0.08, c1)) * open;
    const nick = (1 - step(0, 0.13, c2)) * 0.5 * (1 - open);
    const rough = 1 - Math.abs(fbm(u * 9 + wx, v * 16 + wy, 4, 345, 144) * 2 - 1);
    o.h = big * 0.62 + Math.min(c1, 0.3) * 0.28 + rough * 0.26 + fine * 0.16 - cut * 0.16 - nick * 0.14;
    const t = 0.19 + big * 0.36 + rough * 0.14 + fine * 0.22 - cut * 0.13 - nick * 0.1;
    const warm = fbm(u * 3, v * 3, 2, 351, 3);
    set(o, 0.98 + (warm - 0.5) * 0.16, 0.95, 0.9 - (warm - 0.5) * 0.18, t);
    o.rough = 0.8 + fine * 0.2 - cut * 0.1;
    o.metal = 0;
  });

/** Moorland: clumped grass, dry stalks and patches of bare earth. */
export const grass = (): Pbr =>
  build(256, 5, (u, v, o) => {
    const clump = fbm(u * 9, v * 9, 3, 401, 9);
    const blade = valueNoise(u * 90, v * 90, 411, 90) * 0.5 + fbm(u * 64, v * 64, 2, 412, 64) * 0.5;
    const dry = step(0.5, 0.74, fbm(u * 5, v * 5, 3, 421, 5));
    const dirt = step(0.62, 0.76, fbm(u * 7, v * 7, 3, 431, 7));
    const t = 0.55 + blade * 0.55 + (clump - 0.5) * 0.6;
    set(o, 0.27 + dry * 0.17, 0.335 + dry * 0.09, 0.15 + dry * 0.05, t);
    o.r += (0.27 * t - o.r) * dirt;
    o.g += (0.215 * t - o.g) * dirt;
    o.b += (0.155 * t - o.b) * dirt;
    o.h = clump * 0.6 + blade * 0.4 - dirt * 0.18;
    o.rough = 0.92;
    o.metal = 0;
  });

/** Shingle beach: wet-dry sand with pebbles. */
export const sand = (): Pbr =>
  build(256, 4, (u, v, o) => {
    const ripple = Math.sin((v * 14 + fbm(u * 4, v * 4, 3, 501, 4) * 3) * Math.PI * 2) * 0.5 + 0.5;
    const peb = step(0.66, 0.8, valueNoise(u * 42, v * 42, 511, 42));
    const f = hash2(Math.floor(u * 256), Math.floor(v * 256), 5);
    const t = 0.82 + f * 0.14 + ripple * 0.08;
    set(o, 0.6, 0.53, 0.42, t);
    const k = 0.32 + valueNoise(u * 21, v * 21, 521, 21) * 0.3;
    o.r += (k - o.r) * peb;
    o.g += (k * 0.98 - o.g) * peb;
    o.b += (k * 0.95 - o.b) * peb;
    o.h = ripple * 0.3 + peb * 0.45 + f * 0.1;
    o.rough = 0.9 - peb * 0.25;
    o.metal = 0;
  });

/** Old asphalt: stone chips, tar seams and hairline cracks. */
export const asphalt = (): Pbr =>
  build(256, 3, (u, v, o) => {
    const chip = valueNoise(u * 150, v * 150, 601, 150);
    const worn = fbm(u * 5, v * 5, 4, 611, 5);
    const crack = (1 - step(0, 0.02, cells(u * 4 + worn, v * 4 + worn, 4, 4, 621))) * step(0.5, 0.6, worn);
    const t = 0.2 + chip * 0.13 + (worn - 0.5) * 0.18 - crack * 0.13;
    set(o, 1, 0.985, 0.96, t);
    o.h = chip * 0.35 + worn * 0.4 - crack * 0.5 + 0.2;
    o.rough = 0.84 + chip * 0.12 - step(0.5, 0.7, worn) * 0.1;
    o.metal = 0;
  });

/** Painted steel losing to salt air: flaking paint, rust blooms, runs and scratches. */
export const rust = (): Pbr =>
  build(256, 6, (u, v, o) => {
    const n = fbm(u * 6, v * 6, 5, 701, 6);
    // Water carries the rust downwards.
    const run = fbm(u * 26, v * 3, 3, 711, 26) * step(0.04, 0.2, v) * step(0.98, 0.8, v);
    const k = step(0.5, 0.58, n + (run - 0.5) * 0.16);
    const f = fbm(u * 40, v * 40, 2, 721, 40);
    const pit = step(0.62, 0.8, valueNoise(u * 64, v * 64, 731, 64)) * k;
    let scratch = 0;
    for (let i = 0; i < 9; i += 1) {
      const a = 0.4 + hash2(i, 1, 74) * 0.5;
      const d = Math.abs((u - hash2(i, 2, 74)) * a + (v - hash2(i, 3, 74)) * (1 - a));
      if (d < 0.0016 && Math.abs(u - hash2(i, 2, 74)) < 0.16) scratch = 1;
    }
    scratch *= 1 - k;
    const p = 0.9 + f * 0.16;
    set(o, 0.33 * p, 0.37 * p, 0.38 * p);
    const e = step(0.44, 0.5, n) * (1 - k);
    o.r += (0.3 - o.r) * e * 0.6;
    o.g += (0.2 - o.g) * e * 0.6;
    o.b += (0.13 - o.b) * e * 0.6;
    o.r += (0.3 + f * 0.36 - o.r) * k;
    o.g += (0.13 + f * 0.17 - o.g) * k;
    o.b += (0.06 + f * 0.06 - o.b) * k;
    if (scratch) set(o, 0.7, 0.71, 0.72);
    o.h = 0.6 - k * 0.16 + f * k * 0.22 - pit * 0.2 - scratch * 0.12;
    o.rough = 0.42 + f * 0.12 + k * 0.45 - scratch * 0.2;
    o.metal = scratch ? 0.95 : 0.35 * (1 - k);
  });

/** Weathered brick with recessed mortar. */
export const brick = (): Pbr =>
  build(256, 5, (u, v, o) => {
    const row = Math.floor(v * 16);
    const x = u * 8 + (row % 2) * 0.5;
    const col = ((Math.floor(x) % 8) + 8) % 8;
    const fx = x - Math.floor(x);
    const fy = v * 16 - row;
    const wob = (valueNoise(u * 40, v * 40, 801, 40) - 0.5) * 0.05;
    const m = Math.min(step(0.02, 0.07, fx + wob) * step(0.98, 0.93, fx + wob), step(0.05, 0.15, fy + wob) * step(0.96, 0.86, fy + wob));
    const id = hash2(col, row, 8);
    const f = fbm(u * 32, v * 32, 2, 811, 32);
    const soot = step(0.45, 0.75, fbm(u * 3, v * 3, 3, 821, 3)) * 0.35;
    set(o, 0.36 + id * 0.17, 0.175 + id * 0.09, 0.13 + id * 0.05, (0.75 + f * 0.5) * (1 - soot));
    const g = 0.36 + f * 0.14;
    o.r += (g - o.r) * (1 - m);
    o.g += (g * 0.96 - o.g) * (1 - m);
    o.b += (g * 0.9 - o.b) * (1 - m);
    o.h = m * 0.6 + f * 0.25 + id * 0.1;
    o.rough = 0.88 + (1 - m) * 0.1;
    o.metal = 0;
  });

/**
 * Tree atlas. Left half: a spruce from the side. Right top: the same tree from
 * above. Right bottom: a windblown broadleaf. Row 0 is the top of the picture.
 */
export function treeAtlas(): THREE.DataTexture {
  const s = 512;
  const c = document.createElement("canvas");
  c.width = c.height = s;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g) throw new Error("2D canvas unavailable");
  let seed = 0;
  const rnd = (): number => hash2((seed += 1), 3, 91);
  const green = (l: number): string => `rgb(${30 + l * 46 + rnd() * 10},${46 + l * 58 + rnd() * 12},${26 + l * 24 + rnd() * 6})`;
  /** A drooping branch with needles on both sides. */
  const branch = (x: number, y: number, dx: number, dy: number, l: number): void => {
    const n = Math.max(3, Math.floor(Math.hypot(dx, dy) / 3));
    for (let i = 0; i <= n; i += 1) {
      const t = i / n;
      const px = x + dx * t;
      const py = y + dy * t * t;
      const w = (1 - t * 0.6) * 9;
      g.strokeStyle = green(l * (0.4 + t * 0.9));
      g.lineWidth = 1.5;
      g.beginPath();
      for (const q of [-1, 1]) {
        g.moveTo(px, py);
        g.lineTo(px + dx * 0.05 + (rnd() - 0.5) * 5, py + q * w * (0.4 + rnd() * 0.6) + 2);
      }
      g.stroke();
    }
  };
  g.fillStyle = "#3b2c21";
  g.fillRect(124, 60, 7, 452);
  for (let i = 0; i < 46; i += 1) {
    const t = i / 45;
    const y = 10 + t * 440;
    const w = (6 + t ** 0.85 * 106) * (0.82 + rnd() * 0.3);
    for (let k = 0; k < 7; k += 1) {
      const e = (k / 6) * 2 - 1;
      branch(128, y + Math.abs(e) * -4, e * w, 10 + Math.abs(e) * 20 * (0.4 + t), 0.2 + rnd() * 0.8);
    }
  }
  g.save();
  g.beginPath();
  g.rect(257, 1, 254, 254);
  g.clip();
  for (let ring = 0; ring < 4; ring += 1) {
    for (let i = 0; i < 26; i += 1) {
      const a = (i / 26) * Math.PI * 2 + ring;
      const r = (122 - ring * 28) * (0.8 + rnd() * 0.2);
      branch(384, 128, Math.cos(a) * r, Math.sin(a) * r, 0.15 + ring * 0.28);
    }
  }
  g.beginPath();
  g.rect(257, 257, 254, 254);
  g.restore();
  g.fillStyle = "#41352a";
  g.fillRect(379, 420, 10, 92);
  for (let i = 0; i < 2600; i += 1) {
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(rnd());
    const lump = 0.86 + 0.14 * Math.sin(a * 5 + 1);
    const x = 384 + Math.cos(a) * r * 112 * lump;
    const y = 362 + Math.sin(a) * r * 92 * lump;
    const l = Math.max(0, Math.min(1, 0.55 - (y - 362) / 190 + (rnd() - 0.5) * 0.5));
    g.fillStyle = `rgb(${44 + l * 62},${58 + l * 62},${28 + l * 22})`;
    g.beginPath();
    g.ellipse(x, y, 2 + rnd() * 4, 1.5 + rnd() * 2.6, rnd() * 3, 0, 7);
    g.fill();
  }
  const d = g.getImageData(0, 0, s, s).data;
  const out = new Uint8Array(d.length);
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    // Clear texels keep a leaf color, so edges never turn black at a distance.
    out.set(a > 20 ? [d[i], d[i + 1], d[i + 2], a] : [44, 58, 32, a], i);
  }
  const t = new THREE.DataTexture(out, s, s);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
