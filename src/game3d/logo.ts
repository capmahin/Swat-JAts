/** The lettering of the title: our own angular block letters, drawn from code so they stay sharp at any size. */

type P = readonly [number, number];
/** Letter outlines in a unit-high box. The first loop is the shape, others are holes. */
const GLYPHS: Record<string, { w: number; loops: readonly (readonly P[])[] }> = {
  S: { w: 0.92, loops: [[[0.12, 0], [1.02, 0], [0.92, 0.25], [0.34, 0.25], [0.34, 0.38], [0.88, 0.38], [1, 0.5], [1, 0.88], [0.88, 1], [-0.04, 1], [0.06, 0.75], [0.66, 0.75], [0.66, 0.62], [0.12, 0.62], [0, 0.5], [0, 0.12]]] },
  W: { w: 1.3, loops: [[[0, 0], [0.23, 0], [0.3, 0.6], [0.41, 0.14], [0.59, 0.14], [0.7, 0.6], [0.77, 0], [1, 0], [0.85, 1], [0.61, 1], [0.5, 0.56], [0.39, 1], [0.15, 1]]] },
  A: { w: 1.06, loops: [[[0.3, 0], [0.7, 0], [1, 1], [0.7, 1], [0.65, 0.81], [0.35, 0.81], [0.3, 1], [0, 1]], [[0.5, 0.25], [0.59, 0.59], [0.41, 0.59]]] },
  T: { w: 0.94, loops: [[[0, 0], [1, 0], [0.96, 0.26], [0.67, 0.26], [0.67, 1], [0.33, 1], [0.33, 0.26], [0.04, 0.26]]] },
  E: { w: 0.86, loops: [[[0.02, 0], [1.02, 0], [0.93, 0.25], [0.34, 0.25], [0.34, 0.38], [0.86, 0.38], [0.79, 0.62], [0.34, 0.62], [0.34, 0.75], [1, 0.75], [0.91, 1], [0.02, 1]]] },
  F: { w: 0.84, loops: [[[0.02, 0], [1.04, 0], [0.94, 0.26], [0.36, 0.26], [0.36, 0.42], [0.86, 0.42], [0.77, 0.67], [0.36, 0.67], [0.36, 1], [0.02, 1]]] },
  G: { w: 0.96, loops: [[[0.12, 0], [1.02, 0], [0.92, 0.26], [0.34, 0.26], [0.34, 0.75], [0.68, 0.75], [0.68, 0.64], [0.5, 0.64], [0.58, 0.42], [1, 0.42], [1, 0.88], [0.88, 1], [0.12, 1], [0, 0.88], [0, 0.12]]] },
  N: { w: 1, loops: [[[0, 0], [0.34, 0], [0.69, 0.52], [0.69, 0], [1, 0], [1, 1], [0.68, 1], [0.31, 0.46], [0.31, 1], [0, 1]]] },
  J: { w: 0.86, loops: [[[0.3, 0], [1, 0], [1, 0.86], [0.86, 1], [0.12, 1], [0, 0.86], [0, 0.6], [0.34, 0.6], [0.34, 0.75], [0.65, 0.75], [0.65, 0.26], [0.3, 0.26]]] },
};
const GAP = 0.07;
const SPACE = 0.42;

/** Corners of the plate the word lies on: top left, top right, bottom right, bottom left. */
export type Quad = readonly [P, P, P, P];

/** Perspective map from the unit square onto a quad. */
function mapper(q: Quad): (u: number, v: number) => P {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const sx = x0 - x1 + x2 - x3;
  const sy = y0 - y1 + y2 - y3;
  const dx1 = x1 - x2;
  const dx2 = x3 - x2;
  const dy1 = y1 - y2;
  const dy2 = y3 - y2;
  const den = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / den;
  const h = (dx1 * sy - sx * dy1) / den;
  return (u, v) => {
    const w = g * u + h * v + 1;
    return [((x1 - x0 + g * x1) * u + (x3 - x0 + h * x3) * v + x0) / w, ((y1 - y0 + g * y1) * u + (y3 - y0 + h * y3) * v + y0) / w];
  };
}

/** The outline of a word, laid onto a plate. */
export function wordPath(word: string, quad: Quad): Path2D {
  const width = [...word].reduce((n, c) => n + (c === " " ? SPACE : GLYPHS[c].w + GAP), -GAP);
  const at = mapper(quad);
  const path = new Path2D();
  let x = 0;
  for (const c of word) {
    if (c === " ") {
      x += SPACE;
      continue;
    }
    const { w, loops } = GLYPHS[c];
    for (const loop of loops) {
      loop.forEach(([u, v], i) => {
        const p = at((x + u * w) / width, v);
        if (i) path.lineTo(p[0], p[1]);
        else path.moveTo(p[0], p[1]);
      });
      path.closePath();
    }
    x += w + GAP;
  }
  return path;
}

/** Four ragged claw rips that run back from (x, y). `len` may be negative to point left. */
export function claws(x: number, y: number, len: number, gap: number, thick: number, slope: number): Path2D {
  const path = new Path2D();
  const rnd = (i: number): number => {
    const v = Math.sin(i * 91.7) * 4375.5;
    return v - Math.floor(v);
  };
  for (let k = 0; k < 4; k += 1) {
    const l = len * [0.86, 1, 0.94, 0.7][k];
    const y0 = y + k * gap;
    const x0 = x + len * [0.06, 0, 0.03, 0.1][k];
    const N = 14;
    const pts: P[] = [];
    for (const top of [1, -1]) {
      for (let i = 0; i <= N; i += 1) {
        const t = top > 0 ? i / N : 1 - i / N;
        const w = thick * (1 - t) ** 0.7 * Math.min(1, 0.1 + t * 7) * (0.72 + rnd(k * 40 + i * 3 + top) * 0.56);
        pts.push([x0 + l * t, y0 + l * t * slope * Math.sign(len) - top * w * 0.5]);
      }
    }
    pts.forEach((p, i) => (i ? path.lineTo(p[0], p[1]) : path.moveTo(p[0], p[1])));
    path.closePath();
  }
  return path;
}

/** Comic lettering: black block depth, ink outline, red face with print dots fading up from below. */
export function comicWord(g: CanvasRenderingContext2D, word: string, quad: Quad, depth: P): void {
  const face = wordPath(word, quad);
  const h = Math.abs(quad[2][1] - quad[1][1]);
  g.save();
  g.lineJoin = "miter";
  g.miterLimit = 3;
  g.fillStyle = g.strokeStyle = "#07070a";
  g.lineWidth = Math.max(2, h * 0.03);
  const n = Math.ceil(Math.hypot(depth[0], depth[1]));
  for (let i = n; i >= 0; i -= 1) {
    g.save();
    g.translate((depth[0] * i) / n, (depth[1] * i) / n);
    g.fill(face);
    g.stroke(face);
    g.restore();
  }
  g.clip(face);
  const ys = quad.map((p) => p[1]);
  const xs = quad.map((p) => p[0]);
  const top = Math.min(...ys);
  const low = Math.max(...ys);
  const fade = g.createLinearGradient(0, top, 0, low);
  fade.addColorStop(0, "#ff3a34");
  fade.addColorStop(1, "#e01e22");
  g.fillStyle = fade;
  g.fillRect(Math.min(...xs), top, Math.max(...xs) - Math.min(...xs), low - top);
  const step = Math.max(4.5, h * 0.034);
  g.fillStyle = "#5d0a10";
  g.beginPath();
  const at = mapper(quad);
  const cols = Math.ceil((quad[1][0] - quad[0][0]) / step);
  const rows = Math.ceil(h / step) * 2;
  for (let j = 0; j <= rows; j += 1) {
    const v = j / rows;
    const r = step * 0.68 * Math.max(0, v - 0.22) ** 0.9;
    if (r < 0.35) continue;
    for (let i = 0; i <= cols; i += 1) {
      const [x, y] = at((i + (j % 2) * 0.5) / cols, v);
      g.moveTo(x + r, y);
      g.arc(x, y, r, 0, 6.283);
    }
  }
  g.fill();
  g.restore();
}
