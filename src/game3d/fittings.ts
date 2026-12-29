/** Small things a finished boat has: strakes under the hull, vents, cleats, a strip of light, trim tabs, and a rubber edge that runs around the bow. */
import * as THREE from "three";
import { detail } from "./detail";
import { ball, rod, tube, type G, type P, type Station } from "./shipyard";

type Row = readonly [z: number, ky: number, cx: number, cy: number, gx: number, gy: number, dx: number, dy: number];

/** The hull's measures at any place between two stations. */
function at(list: readonly Station[], z: number): Row {
  let i = 1;
  while (i < list.length - 1 && list[i][0] < z) i += 1;
  const [a, b] = [list[i - 1], list[i]];
  const t = Math.min(1, Math.max(0, (z - a[0]) / (b[0] - a[0])));
  return Array.from({ length: 8 }, (_, k) => (a[k] as number) + ((b[k] as number) - (a[k] as number)) * t) as unknown as Row;
}
const both = (f: (s: number) => G[]): G[] => [-1, 1].flatMap(f);

/** Ridges along the bottom that lift the hull and split the water. */
export const strakes = (list: readonly Station[], shares: readonly number[], r: number): G[] =>
  both((s) => shares.map((t, n) => tube(list.slice(1 + n).map(([z, ky, cx, cy]): P => [s * cx * t, ky + (cy - ky) * t - r * 0.25, z]), r, detail.phone ? 20 : 44, 5)));

/** A point on the side of the hull, the way it faces, and the way along it. */
function flank(list: readonly Station[], s: number, z: number, h: number): { p: THREE.Vector3; turn: THREE.Matrix4 } {
  const spot = (k: number, up: number): THREE.Vector3 => {
    const [, , cx, cy, gx, gy] = at(list, k);
    return new THREE.Vector3(s * (cx + (gx - cx) * up), cy + (gy - cy) * up, k);
  };
  const along = spot(z + 0.15, h).sub(spot(z - 0.15, h)).normalize();
  const up = spot(z, h + 0.1).sub(spot(z, h - 0.1)).normalize();
  const out = up.clone().cross(along).normalize().multiplyScalar(s);
  if (out.x * s < 0) out.negate();
  return { p: spot(z, h), turn: new THREE.Matrix4().makeBasis(out, up, out.clone().cross(up)) };
}

/** Air vents in the side: slanted blades in a bright frame. */
export function vents(list: readonly Station[], z: number, h: number, count: number, size: number): { dark: G[]; chrome: G[] } {
  const place = (g: G, s: number, k: number): G => {
    const { p, turn } = flank(list, s, z + k, h);
    return g.applyMatrix4(turn).translate(p.x, p.y, p.z);
  };
  const dark: G[] = [];
  const chrome: G[] = [];
  for (const s of [-1, 1]) {
    for (let i = 0; i < count; i += 1) {
      const k = (i - (count - 1) / 2) * size * 0.52;
      dark.push(place(new THREE.BoxGeometry(size * 0.12, size * 0.9, size * 0.34).rotateX(0.35), s, k));
      chrome.push(place(new THREE.BoxGeometry(size * 0.17, size * 0.94, size * 0.05).rotateX(0.35).translate(0, 0, -size * 0.19), s, k));
    }
  }
  return { dark, chrome };
}

/** Cleats for the ropes, along both edges of the deck. */
export const cleats = (list: readonly Station[], zs: readonly number[], size: number): G[] =>
  both((s) => zs.flatMap((z) => {
    const [, , , , gx, gy, dx, dy] = at(list, z);
    const [x, y] = [s * (dx + (gx - dx) * 0.55), dy + (gy - dy) * 0.55];
    return [rod([x, y - size * 0.1, z - size * 0.2], [x, y + size * 0.3, z - size * 0.2], size * 0.08), rod([x, y - size * 0.1, z + size * 0.2], [x, y + size * 0.3, z + size * 0.2], size * 0.08), rod([x, y + size * 0.32, z - size * 0.55], [x, y + size * 0.32, z + size * 0.55], size * 0.07)];
  }));

/** A thin strip of light under the edge of the deck. */
export const strip = (list: readonly Station[], from: number, to: number, r: number): G[] =>
  both((s) => {
    const n = detail.phone ? 6 : 12;
    return [tube(Array.from({ length: n + 1 }, (_, i): P => {
      const { p } = flank(list, s, from + ((to - from) * i) / n, 0.86);
      return [p.x + s * r * 0.2, p.y, p.z];
    }), r, n * 3, 5)];
  });

/** Trim tabs: the two plates at the foot of the stern, and the rams that push them down. */
export const tabs = (list: readonly Station[], size: number): G[] => {
  const [z, , cx, cy] = list[list.length - 1];
  return both((s) => [new THREE.BoxGeometry(size * 1.5, size * 0.06, size).rotateX(-0.12).translate(s * cx * 0.72, cy - size * 0.1, z + size * 0.45), rod([s * cx * 0.72, cy + size * 0.7, z], [s * cx * 0.72, cy - size * 0.05, z + size * 0.6], size * 0.08, size * 0.05)]);
};

/** A rubber edge in one piece, from the stern around the bow and back. */
export const bumper = (list: readonly Station[], out: number, drop: number, r: number, hull: readonly G[], seg = 110): G => {
  let nose = Infinity;
  for (const g of hull) {
    const p = g.getAttribute("position");
    if (p) for (let i = 0; i < p.count; i += 1) nose = Math.min(nose, p.getZ(i));
  }
  const side = (s: number): P[] => list.filter(([z]) => z > nose + r).map(([z, , , , gx, gy]): P => [s * (gx + out), gy - drop, z]);
  const [, , , , , gy] = at(list, nose);
  return tube([...side(1).reverse(), [0, gy - drop, nose - r * 0.3], ...side(-1)], r, detail.phone ? 60 : seg);
};

/** A ring to throw to someone in the water. */
export const lifeRing = (x: number, y: number, z: number, r: number, s: number): G => new THREE.TorusGeometry(r, r * 0.27, 12, 30).rotateY((s * Math.PI) / 2).translate(x, y, z);

/** Soft fenders hanging over the side on their ropes. */
export const fenders = (list: readonly Station[], zs: readonly number[], size: number): G[] =>
  both((s) => zs.flatMap((z) => {
    const { p } = flank(list, s, z, 0.55);
    return [new THREE.CapsuleGeometry(size * 0.3, size * 0.8, 6, 14).translate(p.x + s * size * 0.38, p.y, p.z), rod([p.x + s * size * 0.36, p.y + size * 0.6, z], [p.x + s * size * 0.2, p.y + size * 1.5, z], size * 0.03)];
  }));

/** Ring on the bow to tow it by. */
export const towRing = (y: number, z: number, r: number): G[] => [new THREE.TorusGeometry(r, r * 0.24, 8, 20).rotateY(Math.PI / 2).translate(0, y, z), ball([0, y, z + r], r * 0.4)];
