/** Small procedural textures shared by the 3D world. Nothing is loaded from disk or network. */
import * as THREE from "three";

/** Deterministic hash of two integers to 0..1. */
export function hash2(x: number, y: number, seed = 0): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function valueNoise(x: number, y: number, seed = 0, wrap = 0): number {
  let xi = Math.floor(x);
  let yi = Math.floor(y);
  let fx = x - xi;
  let fy = y - yi;
  fx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  fy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  let x1 = xi + 1;
  let y1 = yi + 1;
  if (wrap > 0) {
    xi = ((xi % wrap) + wrap) % wrap;
    yi = ((yi % wrap) + wrap) % wrap;
    x1 = ((x1 % wrap) + wrap) % wrap;
    y1 = ((y1 % wrap) + wrap) % wrap;
  }
  const a = hash2(xi, yi, seed);
  const b = hash2(x1, yi, seed);
  const c = hash2(xi, y1, seed);
  const d = hash2(x1, y1, seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

export function fbm(x: number, y: number, octaves: number, seed = 0, wrap = 0): number {
  let sum = 0;
  let amp = 0.5;
  let total = 0;
  for (let i = 0; i < octaves; i += 1) {
    sum += amp * valueNoise(x, y, seed + i * 17, wrap);
    total += amp;
    amp *= 0.5;
    x *= 2;
    y *= 2;
    wrap *= 2;
  }
  return sum / total;
}

/** RGBA noise tile: rg = wave slope, b = soft noise, a = fine noise. Seamless. */
export function noiseTile(): THREE.DataTexture {
  const n = 256;
  const h = new Float32Array(n * n);
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) h[y * n + x] = fbm((x / n) * 8, (y / n) * 8, 5, 3, 8);
  for (let y = 0; y < n; y += 1) {
    for (let x = 0; x < n; x += 1) {
      const i = y * n + x;
      const dx = h[y * n + ((x + 1) % n)] - h[y * n + ((x + n - 1) % n)];
      const dy = h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x];
      data[i * 4] = Math.max(0, Math.min(255, 127.5 + dx * 1150));
      data[i * 4 + 1] = Math.max(0, Math.min(255, 127.5 + dy * 1150));
      data[i * 4 + 2] = Math.max(0, Math.min(255, h[i] * 255));
      data[i * 4 + 3] = fbm((x / n) * 32, (y / n) * 32, 3, 91, 32) * 255;
    }
  }
  const t = new THREE.DataTexture(data, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/**
 * One tile of real sea: ninety waves of all lengths, most of them running with
 * the wind. rg = slope, b = height, a = how sharp the crest is.
 */
export function waveTile(): THREE.DataTexture {
  const n = 256;
  const h = new Float32Array(n * n);
  const sx = new Float32Array(n * n);
  const sy = new Float32Array(n * n);
  const val = new Float32Array(n);
  const slope = new Float32Array(n);
  for (let w = 0; w < 90; w += 1) {
    const k = 2.2 * 24 ** hash2(w, 1, 611);
    const turn = 0.5 + (hash2(w, 2, 611) + hash2(w, 3, 611) + hash2(w, 4, 611) - 1.5) * 1.5;
    const kx = Math.round(Math.cos(turn) * k);
    const ky = Math.round(Math.sin(turn) * k);
    if (kx === 0 && ky === 0) continue;
    const phase = hash2(w, 5, 611) * Math.PI * 2;
    const steep = Math.hypot(kx, ky) ** -0.3;
    // Water rises to narrow crests and lies in wide troughs.
    for (let i = 0; i < n; i += 1) {
      const t = (i / n) * Math.PI * 2 + phase;
      val[i] = Math.exp(Math.sin(t) - 1);
      slope[i] = val[i] * Math.cos(t);
    }
    const [ux, uy] = [kx / k, ky / k];
    for (let y = 0; y < n; y += 1) {
      for (let x = 0; x < n; x += 1) {
        const p = (((kx * x + ky * y) % n) + n) % n;
        const i = y * n + x;
        h[i] += ((val[p] - 0.46) * steep) / k;
        sx[i] += slope[p] * steep * ux;
        sy[i] += slope[p] * steep * uy;
      }
    }
  }
  const rms = (a: Float32Array): number => Math.sqrt(a.reduce((t, v) => t + v * v, 0) / a.length);
  const [ks, kh] = [32 / Math.hypot(rms(sx), rms(sy)), 44 / rms(h)];
  const data = new Uint8Array(n * n * 4);
  const byte = (v: number): number => Math.max(0, Math.min(255, Math.round(v)));
  for (let i = 0; i < n * n; i += 1) data.set([byte(127.5 + sx[i] * ks), byte(127.5 + sy[i] * ks), byte(118 + h[i] * kh), byte(fbm(((i % n) / n) * 24, (Math.floor(i / n) / n) * 24, 4, 93, 24) * 255)], i * 4);
  const t = new THREE.DataTexture(data, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

function canvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g) throw new Error("2D canvas unavailable");
  return [c, g];
}

function asTexture(c: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export interface Surface {
  map: THREE.Texture;
  /** G = roughness, B = metalness, as MeshStandardMaterial expects. */
  orm: THREE.Texture;
  normal: THREE.Texture;
}

/**
 * Painted aircraft skin: panel lines, rivets, grime streaks, chipped paint and
 * scratches down to bare metal. The rusty version adds rust blooms and runs.
 * Color, roughness, metalness and height are drawn together, so they agree.
 */
export function hullSurface(rusty: boolean): Surface {
  const s = 512;
  const px = rusty ? 512 : 1024;
  const [c, g] = canvas(px);
  const [c2, r] = canvas(px);
  const [c3, d] = canvas(px);
  for (const q of [g, r, d]) q.scale(px / s, px / s);
  let seed = rusty ? 500 : 0;
  const rnd = (): number => hash2((seed += 1), 77, 5);
  g.fillStyle = "#dfe2e6";
  g.fillRect(0, 0, s, s);
  r.fillStyle = "rgb(255,122,110)";
  r.fillRect(0, 0, s, s);
  d.fillStyle = "#a0a0a0";
  d.fillRect(0, 0, s, s);
  /** A flake of missing paint: bare metal, slightly below the paint. */
  const chip = (x: number, y: number, z: number): void => {
    g.fillStyle = rusty ? "rgba(122,66,34,0.9)" : "rgba(150,154,160,0.9)";
    r.fillStyle = rusty ? "rgb(255,220,20)" : "rgb(255,74,235)";
    d.fillStyle = "#7c7c7c";
    for (const q of [g, r, d]) {
      q.beginPath();
      for (let i = 0; i < 7; i += 1) {
        const a = (i / 7) * 6.283;
        const l = z * (0.5 + hash2(i, seed, 6) * 0.8);
        q.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l * 1.5);
      }
      q.fill();
    }
  };
  for (let y = 0; y < s; y += 128) {
    for (let x = 0; x < s; ) {
      const w = Math.min(s - x, 96 + Math.floor(rnd() * 3) * 64);
      const v = rnd();
      g.fillStyle = `rgba(${v > 0.5 ? "255,255,255" : "40,50,75"},${0.04 + Math.abs(v - 0.5) * 0.1})`;
      g.fillRect(x, y, w, 128);
      r.fillStyle = `rgba(255,${96 + v * 60},110,0.6)`;
      r.fillRect(x, y, w, 128);
      // Exhaust and hydraulic grime trails back from the front seam.
      for (let k = 0; k < 7; k += 1) {
        const gx = x + rnd() * w;
        const gl = 30 + rnd() * 80;
        const fade = g.createLinearGradient(0, y, 0, y + gl);
        fade.addColorStop(0, `rgba(38,34,30,${0.1 + rnd() * 0.16})`);
        fade.addColorStop(1, "rgba(38,34,30,0)");
        g.fillStyle = fade;
        g.fillRect(gx, y, 1.5 + rnd() * 5, gl);
      }
      g.strokeStyle = "rgba(16,20,30,0.62)";
      d.strokeStyle = "#3a3a3a";
      g.lineWidth = 1.1;
      d.lineWidth = 1.6;
      for (const q of [g, d]) q.strokeRect(x + 0.5, y + 0.5, w, 128);
      g.fillStyle = "rgba(20,24,34,0.32)";
      d.fillStyle = "#c8c8c8";
      for (let k = 6; k < w; k += 9) {
        for (const q of [g, d]) {
          q.fillRect(x + k, y + 4, 1.5, 1.5);
          q.fillRect(x + k, y + 122, 1.5, 1.5);
        }
      }
      // Paint chips gather along the seams, where hands and tools go.
      for (let k = 0; k < (rusty ? 16 : 7); k += 1) {
        const along = rnd() < 0.6;
        chip(along ? x + rnd() * w : x + (rnd() - 0.5) * 5, along ? y + (rnd() - 0.5) * 6 : y + rnd() * 128, 0.6 + rnd() ** 3 * (rusty ? 5 : 2.6));
      }
      x += w;
    }
  }
  if (rusty) {
    const img = g.getImageData(0, 0, s, s);
    const orm = r.getImageData(0, 0, s, s);
    const dep = d.getImageData(0, 0, s, s);
    for (let y = 0; y < s; y += 1) {
      for (let x = 0; x < s; x += 1) {
        const n = fbm((x / s) * 6, (y / s) * 6, 5, 40, 6) + (fbm((x / s) * 30, (y / s) * 3, 2, 44, 30) - 0.5) * 0.12;
        const k = Math.max(0, Math.min(1, (n - 0.53) * 11));
        if (k <= 0) continue;
        const f = fbm((x / s) * 40, (y / s) * 40, 2, 60, 40);
        const i = (y * s + x) * 4;
        img.data[i] += (84 + f * 120 - img.data[i]) * k;
        img.data[i + 1] += (34 + f * 62 - img.data[i + 1]) * k;
        img.data[i + 2] += (16 + f * 22 - img.data[i + 2]) * k;
        orm.data[i + 1] += (236 - orm.data[i + 1]) * k;
        orm.data[i + 2] += (8 - orm.data[i + 2]) * k;
        const h = 90 + f * 130;
        for (let q = 0; q < 3; q += 1) dep.data[i + q] += (h - dep.data[i + q]) * k * 0.8;
      }
    }
    g.putImageData(img, 0, 0);
    r.putImageData(orm, 0, 0);
    d.putImageData(dep, 0, 0);
  }
  for (let i = 0; i < 130; i += 1) {
    const x = rnd() * s;
    const y = rnd() * s;
    const a = 1.35 + (rnd() - 0.5) * 0.6;
    const l = 6 + rnd() ** 2 * 80;
    const deep = rnd() < 0.45;
    g.strokeStyle = deep ? "rgba(172,176,182,0.9)" : "rgba(60,64,72,0.3)";
    r.strokeStyle = deep ? "rgba(255,62,240,0.95)" : "rgba(255,150,110,0.6)";
    d.strokeStyle = deep ? "#606060" : "#8c8c8c";
    const w = 0.35 + rnd() * 0.8;
    for (const q of [g, r, d]) {
      q.lineWidth = w;
      q.beginPath();
      q.moveTo(x, y);
      q.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      q.stroke();
    }
  }
  return { map: asTexture(c, true), orm: asTexture(c2, false), normal: normalFrom(c3, d, 2.2) };
}

/** Turns a grey height picture into a tangent-space normal map. */
function normalFrom(c: HTMLCanvasElement, g: CanvasRenderingContext2D, k: number): THREE.Texture {
  const n = c.width;
  const src = g.getImageData(0, 0, n, n).data;
  const out = g.createImageData(n, n);
  const at = (x: number, y: number): number => src[((((y + n) % n) * n + ((x + n) % n)) * 4)] / 255;
  for (let y = 0; y < n; y += 1) {
    for (let x = 0; x < n; x += 1) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * k;
      const dy = (at(x, y + 1) - at(x, y - 1)) * k;
      const l = 127.5 / Math.hypot(dx, dy, 1);
      const i = (y * n + x) * 4;
      out.data[i] = 127.5 + dx * l;
      out.data[i + 1] = 127.5 + dy * l;
      out.data[i + 2] = 127.5 + l;
      out.data[i + 3] = 255;
    }
  }
  g.putImageData(out, 0, 0);
  return asTexture(c, false);
}

/** Stencilled tail number on a clear background. */
export function numberTexture(text: string): THREE.Texture {
  const [c, g] = canvas(128);
  g.font = "800 92px 'Saira Stencil One', 'JetBrains Mono Variable', monospace";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "rgba(14,18,26,0.85)";
  g.fillText(text, 64, 68);
  return asTexture(c, true);
}
