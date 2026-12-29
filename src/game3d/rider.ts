/**
 * The people on board. A body is lofted from rings of eight points and subdivided until it is
 * smooth, already sitting or standing in the pose its seat asks for. Fifteen bones bend it from
 * there: the hands never leave the bars and the boots never leave the floor, so arms and knees
 * work whenever the hull turns, leaps or lands.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { detail } from "./detail";
import { Cage } from "./subdivide";

type P = readonly [number, number, number];
type G = THREE.BufferGeometry;
const V3 = THREE.Vector3;
const Q4 = THREE.Quaternion;

/** What the hands hold and turn: handlebar or wheel. `swing`: radians at full lock. */
export interface Helm {
  chrome: G;
  dark: G;
  at: P;
  axis: P;
  swing: number;
}

/** Where someone sits and what they hold. Points are given for the right side, x counted from the middle of the body. */
export interface Seat {
  /** Craft units to one metre of a person of 1.8 m. */
  size: number;
  /** Middle of the hips, in the craft. */
  hip: P;
  /** How far the hips and the chest tip forward, in radians. */
  bend: readonly [hips: number, chest: number];
  /** Middle of the fist, the way the bar runs through it, and the radius of that bar. */
  hand: P;
  bar: P;
  thick: number;
  /** Which way elbow and knee point. */
  elbow: P;
  knee: P;
  /** Ankle, how far the toes point outwards, and how steep the sole stands. */
  foot: P;
  toe: number;
  sole: number;
  /** How far the hips may sink and rise, in metres. */
  low: number;
  high: number;
  /** 0 strapped into a seat, 1 free to hang off a jet ski. */
  free: number;
  /** Bare forearms, bare shins, a peak on the helmet. */
  bare?: readonly [arms: boolean, shins: boolean];
  peak?: boolean;
  /** This one holds a rail instead of the helm. */
  mate?: boolean;
}

/** What the hull does to the people on it. */
export interface Motion {
  steer: number;
  /** 0 to 1 of nitro speed, and the nitro itself. */
  speed: number;
  burn: number;
  /** 0 on the water, 1 in the air. */
  air: number;
  /** Speed of a landing, for one step. */
  slam: number;
  /** Upward speed and attitude of the hull. */
  vy: number;
  pitch: number;
  roll: number;
  time: number;
  /** Motorbikes: how far the bar is turned, and 1 with a foot on the ground. */
  bar?: number;
  dab?: number;
}

/** What a face is made of. */
const M = { suit: 0, vest: 1, skin: 2, glove: 3, shoe: 4, shell: 5, visor: 6, strap: 7 } as const;
const BONE = { hips: 0, chest: 1, head: 2, armR: 3, armL: 6, legR: 9, legL: 12, count: 16 } as const;
/** Lengths of a body in metres. */
const ARM = [0.29, 0.26] as const;
const LEG = [0.43, 0.42] as const;
const SHOULDER = 0.452;
const CHEST = 0.22;
const HEAD = 0.56;
const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Along the limb, then its radius to the side, outwards and inwards; the last number is what it is made of from here on. */
type Row = readonly [s: number, side: number, out: number, into: number, part?: number];
interface Frame {
  at: THREE.Vector3;
  u: THREE.Vector3;
  v: THREE.Vector3;
}
type Weigh = (s: number) => Array<readonly [bone: number, share: number]>;

/** Corners of a ring of eight that make a round limb after subdivision. */
const ROUND = 1.108;

/** Turns the parts of one closed surface into skin: what it is made of, where on the limb it lies, and which bones move it. */
function skin(parts: G[], weigh: Weigh): G | null {
  const out: G[] = [];
  let volume = 0;
  const [a, b, c] = [new V3(), new V3(), new V3()];
  parts.forEach((g, part) => {
    const pos = g.getAttribute("position");
    if (!pos) return;
    const spot = g.getAttribute("aSpot") ?? g.getAttribute("aBox");
    const n = pos.count;
    const [bones, shares, kind] = [new Uint8Array(n * 4), new Float32Array(n * 4), new Float32Array(n).fill(part)];
    for (let i = 0; i < n; i += 1) weigh(spot.getX(i)).forEach(([bone, share], k) => ([bones[i * 4 + k], shares[i * 4 + k]] = [bone, share]));
    const ix = g.index!;
    for (let i = 0; i < ix.count; i += 3) volume += a.fromBufferAttribute(pos, ix.getX(i)).dot(b.fromBufferAttribute(pos, ix.getX(i + 1)).cross(c.fromBufferAttribute(pos, ix.getX(i + 2))));
    const o = new THREE.BufferGeometry();
    o.setAttribute("position", pos);
    o.setAttribute("normal", g.getAttribute("normal"));
    o.setAttribute("aSpot", spot);
    o.setAttribute("aPart", new THREE.BufferAttribute(kind, 1));
    o.setAttribute("skinIndex", new THREE.BufferAttribute(bones, 4));
    o.setAttribute("skinWeight", new THREE.BufferAttribute(shares, 4));
    o.setIndex(ix);
    out.push(o);
  });
  // A mirrored limb comes out inside out: turn it the right way round.
  if (volume < 0) {
    for (const g of out) {
      const [ix, nor] = [g.index!, g.getAttribute("normal")];
      for (let i = 0; i < ix.count; i += 3) {
        const k = ix.getX(i);
        ix.setX(i, ix.getX(i + 1));
        ix.setX(i + 1, k);
      }
      for (let i = 0; i < nor.count; i += 1) nor.setXYZ(i, -nor.getX(i), -nor.getY(i), -nor.getZ(i));
    }
  }
  return out.length > 0 ? mergeGeometries(out) : null;
}

/** Bends rings along a path into one closed, smooth surface. `square` pushes the corners out. */
function loft(rows: readonly Row[], frame: (s: number) => Frame, part: number, size: number, square = 1, rounds = detail.phone ? 1 : 2): G[] {
  const c = new Cage();
  const kinds = rows.map((r) => r[4] ?? part);
  const rings = rows.map(([s, side, out, into]) => {
    const { at, u, v } = frame(s);
    return Array.from({ length: 8 }, (_, i) => {
      const w = (i * Math.PI) / 4;
      const [x, y] = [Math.cos(w), Math.sin(w)];
      const k = ROUND * size * (i % 2 ? square : 1);
      const [p, q] = [x * side * k, y * (y > 0 ? out : into) * k];
      return c.point([at.x + u.x * p + v.x * q, at.y + u.y * p + v.y * q, at.z + u.z * p + v.z * q], [s, x, y]);
    });
  });
  c.stack(rings, (r) => kinds[r]);
  c.face(kinds[0], ...[...rings[0]].reverse());
  c.face(kinds[rows.length - 1], ...rings[rings.length - 1]);
  return c.build(rounds, 8, 70);
}

/** Two straight bones with a soft bend between them, and the axes of a ring at any place along them. */
function path(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, size: number, first: number, blend: number): (s: number) => Frame {
  const d0 = b.clone().sub(a).normalize();
  const d1 = c.clone().sub(b).normalize();
  const side = d0.clone().cross(d1).normalize();
  const outer = b.clone().sub(a.clone().add(c).multiplyScalar(0.5));
  return (s) => {
    const t = Math.min(1, Math.max(0, (s - first + blend) / (2 * blend)));
    const dir = d0.clone().lerp(d1, t).normalize();
    // Outside the bend the path is straight; inside it follows a parabola.
    const at = b.clone();
    if (t <= 0) at.addScaledVector(d0, (s - first) * size);
    else if (t >= 1) at.addScaledVector(d1, (s - first) * size);
    else at.addScaledVector(d0, -blend * (1 - t) ** 2 * size).addScaledVector(d1, blend * t * t * size);
    const v = side.clone().cross(dir).normalize();
    if (v.dot(outer) < 0) v.negate();
    return { at, u: side, v };
  };
}

/** Where the middle joint of a limb goes when its two ends are held. */
function reach(a: THREE.Vector3, c: THREE.Vector3, hint: THREE.Vector3, la: number, lb: number, out: THREE.Vector3): THREE.Vector3 {
  const d = Math.min(a.distanceTo(c), (la + lb) * 0.998);
  const dir = T.dir.subVectors(c, a).normalize();
  const side = T.side.subVectors(hint, a);
  side.addScaledVector(dir, -side.dot(dir)).normalize();
  const along = (la * la - lb * lb + d * d) / (2 * d);
  return out.copy(a).addScaledVector(dir, along).addScaledVector(side, Math.sqrt(Math.max(0, la * la - along * along)));
}
const T = { dir: new V3(), side: new V3(), x: new V3(), y: new V3(), z: new V3(), m: new THREE.Matrix4(), long: new THREE.Matrix4(), q: new Q4() };

/** The turn of a bone that runs along `dir` while its limb bends in the plane of `hint`. */
function basis(dir: THREE.Vector3, hint: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  T.x.copy(dir).normalize();
  T.z.crossVectors(T.x, hint).normalize();
  T.y.crossVectors(T.z, T.x);
  return out.setFromRotationMatrix(T.m.makeBasis(T.x, T.y, T.z));
}

/* ---------------------------------- shapes ---------------------------------- */

const TORSO: readonly Row[] = [
  [-0.135, 0.085, 0.07, 0.075], [-0.08, 0.15, 0.1, 0.12], [0, 0.166, 0.112, 0.132], [0.08, 0.15, 0.106, 0.108], [0.16, 0.136, 0.102, 0.09], [0.25, 0.148, 0.116, 0.1],
  [0.34, 0.166, 0.13, 0.112], [0.42, 0.168, 0.115, 0.108], [0.475, 0.132, 0.084, 0.092], [0.512, 0.076, 0.064, 0.07], [0.555, 0.057, 0.056, 0.058], [0.63, 0.055, 0.055, 0.057],
];
/** The life vest over it: two straps around the body, open at the shoulders. */
const VEST: readonly Row[] = [
  [0.075, 0.148, 0.108, 0.112], [0.085, 0.165, 0.128, 0.128], [0.165, 0.16, 0.136, 0.118, 7], [0.198, 0.16, 0.137, 0.118], [0.262, 0.17, 0.152, 0.128, 7], [0.295, 0.173, 0.156, 0.13],
  [0.375, 0.181, 0.158, 0.136], [0.43, 0.165, 0.14, 0.134], [0.482, 0.128, 0.104, 0.116], [0.5, 0.098, 0.082, 0.092],
];
const arms = (part: number): readonly Row[] => [
  [-0.05, 0.034, 0.036, 0.036], [-0.02, 0.058, 0.06, 0.056], [0.05, 0.062, 0.064, 0.058], [0.12, 0.053, 0.055, 0.056], [0.19, 0.047, 0.049, 0.052], [0.255, 0.043, 0.044, 0.042], [0.29, 0.044, 0.044, 0.038, part],
  [0.325, 0.047, 0.043, 0.043, part], [0.38, 0.046, 0.041, 0.043, part], [0.45, 0.037, 0.034, 0.035, part], [0.505, 0.03, 0.026, 0.027, M.glove], [0.52, 0.034, 0.03, 0.031, M.glove], [0.56, 0.031, 0.026, 0.027, M.glove],
];
const legs = (part: number): readonly Row[] => [
  [-0.07, 0.06, 0.06, 0.06], [-0.02, 0.094, 0.096, 0.1], [0.07, 0.092, 0.096, 0.094], [0.17, 0.081, 0.087, 0.082], [0.28, 0.068, 0.073, 0.068], [0.375, 0.058, 0.06, 0.056], [0.43, 0.059, 0.062, 0.048, part],
  [0.49, 0.054, 0.053, 0.056, part], [0.56, 0.055, 0.047, 0.067, part], [0.65, 0.047, 0.041, 0.057, part], [0.745, 0.036, 0.035, 0.041, M.shoe], [0.765, 0.042, 0.042, 0.047, M.shoe], [0.86, 0.038, 0.04, 0.043, M.shoe],
];
/** A boot from heel to toe, measured from the ankle. */
const BOOT: readonly Row[] = [
  [-0.075, 0.026, 0.02, 0.034], [-0.06, 0.034, 0.05, 0.044], [0, 0.036, 0.06, 0.045], [0.05, 0.039, 0.043, 0.045], [0.11, 0.046, 0.026, 0.045], [0.165, 0.044, 0.018, 0.044], [0.2, 0.03, 0.008, 0.036],
];

/** A full-face helmet around the middle of the head: a chin guard, the frame of the visor, and the visor set into it. */
function helmet(peak: boolean, at: THREE.Vector3, size: number): G[] {
  const cols: number[] = [];
  for (let a = -180; a < 180; a += detail.phone ? 20 : 10) cols.push(a);
  for (const a of [-74, -70, 70, 74]) if (!cols.includes(a)) cols.push(a);
  cols.sort((a, b) => a - b);
  const bounds = (az: number): [number, number] => {
    const k = (Math.min(Math.abs(az), 80) / 70) ** 2;
    return [-15 + 11 * k, 25 - 8 * k];
  };
  const [below, inside, above] = detail.phone ? [4, 3, 4] : [8, 6, 8];
  const rows: Array<(az: number) => number> = [];
  for (let i = 0; i <= below; i += 1) rows.push((az) => -62 + (bounds(az)[0] - 3 + 62) * (i / below));
  for (let i = 0; i <= inside; i += 1) rows.push((az) => { const [a, b] = bounds(az); return a + (b - a) * (i / inside); });
  for (let i = 0; i <= above; i += 1) rows.push((az) => { const top = bounds(az)[1] + 3; return top + (90 - top) * (i / above); });
  const [first, last] = [below + 1, below + 1 + inside];
  const pos: number[] = [];
  rows.forEach((row, r) => {
    for (const az of cols) {
      const [a, e] = [(az * Math.PI) / 180, (row(az) * Math.PI) / 180];
      const [x, y, z] = [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)];
      const front = Math.max(0, -z);
      const glass = r >= first && r <= last && Math.abs(az) <= 70;
      const chin = smooth(-4, -34, row(az)) * front ** 1.5;
      const k = glass ? 0.968 : 1;
      pos.push(x * 0.127 * k * (1 - 0.1 * chin), y * (y > 0 ? 0.137 : 0.145) * k - 0.012 * chin, z * (z < 0 ? 0.147 : 0.153) * k - 0.034 * chin);
    }
  });
  const n = cols.length;
  const whole: number[] = [];
  const by: number[][] = Array.from({ length: 8 }, () => []);
  for (let r = 1; r < rows.length; r += 1) {
    for (let i = 0; i < n; i += 1) {
      const j = (i + 1) % n;
      const [a, b, c, d] = [(r - 1) * n + i, (r - 1) * n + j, r * n + j, r * n + i];
      const wide = Math.max(Math.abs(cols[i]), i + 1 < n ? Math.abs(cols[j]) : 180);
      const part = r > first && r <= last && wide <= 70 ? M.visor : r >= first && r <= last + 1 && wide <= 74 ? M.strap : M.shell;
      const quad = [a, b, c, a, c, d];
      whole.push(...quad);
      by[part].push(...quad);
    }
  }
  // The opening for the neck.
  const hole = pos.length / 3;
  pos.push(0, -0.1, 0.01);
  for (let i = 0; i < n; i += 1) {
    whole.push(hole, (i + 1) % n, i);
    by[M.strap].push(hole, (i + 1) % n, i);
  }
  const all = new THREE.BufferGeometry();
  all.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  all.setIndex(whole);
  all.computeVertexNormals();
  const spot = new THREE.Float32BufferAttribute([...pos], 3);
  const move = (g: G): G => g.scale(size, size, size).translate(at.x, at.y, at.z);
  const parts = by.map((ix) => {
    const g = new THREE.BufferGeometry();
    if (ix.length === 0) return g;
    // Only the corners this part uses, so nothing is stored twice for no reason.
    const map = new Map<number, number>();
    const [p, q, o] = [[], [], []] as number[][];
    const nor = all.getAttribute("normal");
    const index = ix.map((k) => {
      let id = map.get(k);
      if (id === undefined) {
        map.set(k, (id = map.size));
        p.push(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]);
        q.push(nor.getX(k), nor.getY(k), nor.getZ(k));
        o.push(spot.getX(k), spot.getY(k), spot.getZ(k));
      }
      return id;
    });
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(q, 3));
    g.setAttribute("aSpot", new THREE.Float32BufferAttribute(o, 3));
    g.setIndex(index);
    return move(g);
  });
  all.dispose();
  if (peak) {
    const c = new Cage();
    const rings = ([[-0.075, 0.092, 0.075, 0.012], [-0.135, 0.108, 0.088, 0.01], [-0.2, 0.112, 0.08, 0.007], [-0.245, 0.106, 0.05, 0.005]] as const).map(([z, y, w, t]) =>
      ([[-w, y - 0.018 - t, z], [w, y - 0.018 - t, z], [w, y - 0.018, z], [0, y + t, z], [-w, y - 0.018, z]] as P[]).map((p) => c.point(p, p)),
    );
    c.stack(rings, () => M.shell);
    c.face(M.shell, ...[...rings[0]].reverse());
    c.face(M.shell, ...rings[3]);
    parts.push(...c.build(detail.phone ? 1 : 2, 8, 50).map((g) => (g.getAttribute("position") ? move(g) : g)));
  }
  return parts;
}

/* ---------------------------------- a body ---------------------------------- */

interface Limb {
  a: THREE.Vector3;
  b: THREE.Vector3;
  c: THREE.Vector3;
  long: readonly [number, number];
  /** Turns of both bones in the pose of the seat, inverted. */
  turn: readonly [THREE.Quaternion, THREE.Quaternion];
}

/** One finished body in the pose of its seat, and where its joints are. Shared by every craft of that kind. */
export interface Body {
  seat: Seat;
  skin: G;
  /** Forearms and gloves: these stay in sight when the player looks through these eyes. */
  hands: G;
  chest: THREE.Vector3;
  head: THREE.Vector3;
  fists: THREE.Vector3[];
  arms: Limb[];
  legs: Limb[];
}

const limb = (a: THREE.Vector3, c: THREE.Vector3, hint: THREE.Vector3, [la, lb]: readonly [number, number], size: number): Limb => {
  // Someone who can't quite reach has slightly longer arms.
  const k = size * Math.max(1, a.distanceTo(c) / ((la + lb) * size * 0.97));
  const long = [la * k, lb * k] as const;
  const b = reach(a, c, hint, long[0], long[1], new V3());
  const out = b.clone().sub(a);
  return { a, b, c, long, turn: [basis(out, c.clone().sub(a), new Q4()).invert(), basis(c.clone().sub(b), b.clone().sub(a).negate(), new Q4()).invert()] };
};

export function body(seat: Seat): Body {
  const S = seat.size;
  const [mx, my, mz] = seat.hip;
  const side = (p: P, s: number): THREE.Vector3 => new V3(mx + s * p[0], p[1], p[2]);
  // The spine as a curve: hips, chest, and a neck that holds the head up.
  const tilt = (s: number): number => seat.bend[0] + (seat.bend[1] - seat.bend[0]) * smooth(0, 0.34, s) - seat.bend[1] * 0.55 * smooth(0.47, 0.6, s);
  const spine = (s: number): Frame => {
    const at = new V3(mx, my, mz);
    const steps = 24;
    for (let i = 0; i < steps; i += 1) {
      const w = tilt((s * (i + 0.5)) / steps);
      at.y += (Math.cos(w) * s * S) / steps;
      at.z -= (Math.sin(w) * s * S) / steps;
    }
    const w = tilt(s);
    return { at, u: new V3(1, 0, 0), v: new V3(0, -Math.sin(w), -Math.cos(w)) };
  };
  const trunk: Weigh = (s) => {
    const [up, top] = [smooth(0.04, 0.3, s), smooth(0.52, 0.64, s)];
    return [[BONE.hips, 1 - up], [BONE.chest, up * (1 - top)], [BONE.head, up * top]];
  };
  const main: Array<G | null> = [skin(loft(TORSO, spine, M.suit, S, 1.05), trunk), skin(loft(VEST, spine, M.vest, S, 1.08), trunk)];
  const near: Array<G | null> = [];
  const chest = spine(CHEST).at;
  const head = spine(HEAD).at;
  main.push(skin(helmet(!!seat.peak, head.clone().add(new V3(0, 0.1 * S, -0.012 * S)), S), () => [[BONE.head, 1]]));
  const [fists, armList, legList]: [THREE.Vector3[], Limb[], Limb[]] = [[], [], []];

  for (const s of [1, -1]) {
    /* An arm, and a fist closed around the bar. */
    const top = spine(SHOULDER);
    const shoulder = top.at.clone().add(new V3(s * 0.172 * S, 0, 0)).addScaledVector(top.v, 0.012 * S);
    const grip = side(seat.hand, s);
    const hint = side(seat.elbow, s);
    const bar = new V3(s * seat.bar[0], seat.bar[1], seat.bar[2]).normalize();
    const back = hint.clone().sub(grip);
    back.addScaledVector(bar, -back.dot(bar)).normalize();
    const over = bar.clone().cross(back).normalize();
    if (over.dot(new V3(s * 0.8, 1, 0)) < 0) over.negate();
    const wrist = grip.clone().addScaledVector(back, 0.082 * S).addScaledVector(over, 0.012 * S);
    const arm = limb(shoulder, wrist, hint, ARM, S);
    const b0 = s > 0 ? BONE.armR : BONE.armL;
    const along = path(arm.a, arm.b, arm.c, S, ARM[0], 0.055);
    const bend: Weigh = (t) => {
      const [body, low, hand] = [0.75 * (1 - smooth(-0.05, 0.1, t)), smooth(ARM[0] - 0.06, ARM[0] + 0.06, t), smooth(0.52, 0.57, t)];
      return [[BONE.chest, body], [b0, (1 - body) * (1 - low)], [b0 + 1, low * (1 - hand)], [b0 + 2, low * hand]];
    };
    const rows = arms(seat.bare?.[0] ? M.skin : M.suit);
    // Upper arm and forearm are two closed pieces that slide into each other at the elbow.
    main.push(skin(loft([...rows.slice(0, 6), [0.29, 0.043, 0.044, 0.038], [0.325, 0.03, 0.03, 0.03]], along, M.suit, S), bend));
    near.push(skin(loft([[0.25, 0.03, 0.03, 0.03, rows[7][4]], ...rows.slice(6)], along, M.suit, S), bend));
    const hold: Weigh = () => [[b0 + 2, 1]];
    const r = seat.thick / S + 0.014;
    const roll: Row[] = [[-0.05, r * 0.6, r * 0.6, r * 0.6]];
    for (let i = 0; i < 4; i += 1) {
      const z = -0.046 + i * 0.0235;
      const k = [0.94, 1.02, 1.03, 0.96][i];
      roll.push([z, r * 0.88 * k, r * 0.88 * k, r * 0.88 * k], [z + 0.006, r * 1.04 * k, r * 1.06 * k, r * k], [z + 0.0165, r * 1.04 * k, r * 1.06 * k, r * k]);
    }
    roll.push([0.05, r * 0.6, r * 0.6, r * 0.6]);
    near.push(skin(loft(roll, (t) => ({ at: grip.clone().addScaledVector(bar, t * S), u: back, v: over }), M.glove, S, 1, 1), hold));
    const knuckle = grip.clone().addScaledVector(over, (r - 0.004) * S).addScaledVector(back, -0.014 * S);
    const palm = (t: number): Frame => ({ at: wrist.clone().lerp(knuckle, t), u: bar, v: over });
    near.push(skin(loft([[-0.18, 0.026, 0.02, 0.022], [0, 0.034, 0.025, 0.027], [0.45, 0.042, 0.022, 0.028], [0.85, 0.045, 0.016, 0.024], [1.08, 0.036, 0.008, 0.014]], palm, M.glove, S, 1.06), hold));
    // The thumb comes round from below.
    const inner = grip.clone().addScaledVector(bar, -0.05 * S);
    const thumb = (t: number): Frame => {
      const w = -0.3 + t * 2.5;
      return { at: inner.clone().addScaledVector(back, Math.cos(w) * r * S).addScaledVector(over, -Math.sin(w) * r * S).addScaledVector(bar, t * 0.012 * S), u: bar, v: back.clone().multiplyScalar(Math.cos(w)).addScaledVector(over, -Math.sin(w)) };
    };
    near.push(skin(loft([[0, 0.013, 0.012, 0.012], [0.3, 0.0145, 0.013, 0.013], [0.7, 0.0125, 0.012, 0.012], [1, 0.008, 0.007, 0.007]], thumb, M.glove, S, 1, 1), hold));
    fists.push(grip);
    armList.push(arm);

    /* A leg and its boot. */
    const hip = new V3(mx + s * 0.092 * S, my - 0.02 * S, mz);
    const ankle = side(seat.foot, s);
    const leg = limb(hip, ankle, side(seat.knee, s), LEG, S);
    const l0 = s > 0 ? BONE.legR : BONE.legL;
    const step: Weigh = (t) => {
      const [body, low, foot] = [0.8 * (1 - smooth(-0.06, 0.14, t)), smooth(LEG[0] - 0.075, LEG[0] + 0.075, t), smooth(0.75, 0.86, t)];
      return [[BONE.hips, body], [l0, (1 - body) * (1 - low)], [l0 + 1, low * (1 - foot)], [l0 + 2, low * foot]];
    };
    main.push(skin(loft(legs(seat.bare?.[1] ? M.skin : M.suit), path(leg.a, leg.b, leg.c, S, LEG[0], 0.075), M.suit, S), step));
    const [sy, cy, sp, cp] = [Math.sin(seat.toe) * s, Math.cos(seat.toe), Math.sin(seat.sole), Math.cos(seat.sole)];
    const forth = new V3(sy * cp, sp, -cy * cp);
    const across = new V3(cy, 0, sy);
    const up = across.clone().cross(forth).normalize();
    main.push(skin(loft(BOOT, (t) => ({ at: ankle.clone().addScaledVector(forth, t * S).addScaledVector(up, -0.04 * S), u: across, v: up }), M.shoe, S, 1.12), () => [[l0 + 2, 1]]));
    legList.push(leg);
  }
  const merge = (list: Array<G | null>): G => {
    const parts = list.filter((g): g is G => g !== null);
    const g = mergeGeometries(parts);
    for (const p of parts) p.dispose();
    return g;
  };
  return { seat, skin: merge(main), hands: merge(near), chest, head, fists, arms: armList, legs: legList };
}

/* ---------------------------------- in motion ---------------------------------- */

/** Bones that are worked out here and not by the scene. */
class Bones extends THREE.Skeleton {
  constructor() {
    super(Array.from({ length: BONE.count }, () => new THREE.Bone()), Array.from({ length: BONE.count }, () => new THREE.Matrix4()));
    for (let i = 0; i < BONE.count; i += 1) T.m.identity().toArray(this.boneMatrices as Float32Array, i * 16);
  }

  public override update(): void {
    if (this.boneTexture) this.boneTexture.needsUpdate = true;
  }

  /** Turns everything that hangs on a bone around the place its joint had in the seat, and moves that joint. */
  public put(i: number, turn: THREE.Quaternion, from: THREE.Vector3, to: THREE.Vector3): void {
    const shift = T.x.copy(from).applyQuaternion(turn).negate().add(to);
    T.m.makeRotationFromQuaternion(turn).setPosition(shift).toArray(this.boneMatrices as Float32Array, i * 16);
  }

  /** Lays a bone that ran from `a` to `b` between two other points, however far apart they are. */
  public stretch(i: number, a: THREE.Vector3, b: THREE.Vector3, na: THREE.Vector3, nb: THREE.Vector3): void {
    const was = T.dir.subVectors(b, a);
    const now = T.side.subVectors(nb, na);
    const k = now.length() / was.length();
    const { x, y, z } = was.normalize();
    // Longer along the bone, as thick as before.
    T.long.set(1 + (k - 1) * x * x, (k - 1) * x * y, (k - 1) * x * z, 0, (k - 1) * x * y, 1 + (k - 1) * y * y, (k - 1) * y * z, 0, (k - 1) * x * z, (k - 1) * y * z, 1 + (k - 1) * z * z, 0, 0, 0, 0, 1);
    T.m.makeRotationFromQuaternion(T.q.setFromUnitVectors(was, now.normalize())).multiply(T.long);
    T.m.setPosition(T.x.copy(b).applyMatrix4(T.m).negate().add(nb)).toArray(this.boneMatrices as Float32Array, i * 16);
  }
}

/** One value pulled towards another by a spring. */
class Spring {
  public v = 0;
  constructor(private readonly stiff: number, private readonly damp: number, public x = 0) {}
  public to(goal: number, dt: number): number {
    this.v += ((goal - this.x) * this.stiff - this.v * this.damp) * dt;
    return (this.x += this.v * dt);
  }
}

/** Someone on board, alive. */
export class Rider {
  public readonly body: THREE.SkinnedMesh;
  public readonly hands: THREE.SkinnedMesh;
  private readonly bones = new Bones();
  private readonly rise = new Spring(120, 13);
  private readonly fold = new Spring(90, 11);
  private readonly lean = new Spring(60, 12);
  private readonly look = new Spring(70, 14);
  private readonly nod = new Spring(150, 14);
  /** The eyes the player looks through, in the craft, or null when the player sees this one from outside. */
  public eyes: P | null = null;
  /** Radians the bar or wheel is turned. */
  public turned = 0;
  private lastVy = 0;
  private push = 0;
  private readonly at = Array.from({ length: 7 }, () => new V3());
  private readonly turns = Array.from({ length: 6 }, () => new Q4());
  private readonly e = new THREE.Euler();

  constructor(private readonly shape: Body, private readonly helm: Helm | null, material: THREE.Material, private readonly phase = 0) {
    const make = (g: G): THREE.SkinnedMesh => {
      const m = new THREE.SkinnedMesh(g, material);
      m.bindMode = "detached";
      m.bind(this.bones, new THREE.Matrix4());
      m.frustumCulled = false;
      m.castShadow = m.receiveShadow = true;
      return m;
    };
    this.body = make(shape.skin);
    this.hands = make(shape.hands);
    this.update(0, { steer: 0, speed: 0, burn: 0, air: 0, slam: 0, vy: 0, pitch: 0, roll: 0, time: 0 });
  }

  public update(step: number, m: Motion): void {
    const { seat, chest, head, fists, arms: armList, legs: legList } = this.shape;
    const { size: S, free } = seat;
    const dt = Math.min(step, 0.05);
    // The hull is thrown up or falls away; the body follows a moment later.
    if (dt > 0) {
      const g = Math.max(-40, Math.min(40, (m.vy - this.lastVy) / dt));
      this.push += (g - this.push) * (1 - Math.exp(-dt * 14));
      this.lastVy = m.vy;
    }
    if (m.slam > 2) {
      const hit = Math.min(m.slam, 16);
      this.rise.v -= hit * 0.085 * (0.35 + 0.65 * free);
      this.fold.v += hit * 0.2 * (0.45 + 0.55 * free);
      this.nod.v += hit * 0.16;
    }
    const live = Math.sin(m.time * 1.7 + this.phase) * 0.5 + 0.5;
    const n = dt > 0 ? Math.max(1, Math.ceil(dt / 0.012)) : 0;
    for (let i = 0; i < n; i += 1) {
      const h = dt / n;
      this.rise.to(seat.high * (0.75 * m.air + 0.3 * m.speed) - this.push * 0.0022, h);
      this.fold.to(free * (0.22 * m.burn + 0.14 * m.speed) + 0.05 * m.speed - 0.13 * m.air * (0.4 + 0.6 * free) + this.push * 0.004, h);
      this.lean.to(m.steer, h);
      this.look.to(m.steer, h);
      this.nod.to(this.push * 0.003, h);
    }
    const low = seat.low;
    if (this.rise.x < low) {
      this.rise.x = low;
      this.rise.v = Math.max(0, this.rise.v);
    }
    this.rise.x = Math.min(this.rise.x, seat.high * 1.15);
    const [rise, fold, lean] = [this.rise.x, Math.max(-0.35, Math.min(0.55, this.fold.x)), Math.max(-1.1, Math.min(1.1, this.lean.x))];

    const [hipAt, chestAt, headAt, a, c, hint, b] = this.at;
    const [q0, q1, q2, held, q, k] = this.turns;
    const hip = T.y.set(...seat.hip).clone();
    // On a motorbike they hang off into the bend and push the inner knee out.
    const bike = m.bar !== undefined;
    hipAt.copy(hip).add(c.set(lean * (bike ? 0.12 : 0.055) * free * S, rise * S, (0.02 * fold + 0.012 * m.burn) * S));
    q0.setFromEuler(this.e.set(-fold * 0.25, -lean * 0.1 * free, -lean * (0.03 + 0.16 * free), "YXZ"));
    chestAt.copy(chest).sub(hip).applyQuaternion(q0).add(hipAt);
    // A deep breath is all that moves at rest.
    q1.setFromEuler(this.e.set(-fold * 0.75 + live * 0.012, -lean * (0.06 + 0.16 * free), -lean * (0.07 + 0.17 * free) - m.roll * 0.12, "YXZ")).premultiply(q0);
    headAt.copy(head).sub(chest).applyQuaternion(q1).add(chestAt);
    // The eyes stay on the horizon and look into the turn.
    const wander = Math.sin(m.time * 0.43 + this.phase * 2) * Math.sin(m.time * 0.19 + this.phase) * 0.16 * (1 - m.speed);
    q2.setFromEuler(this.e.set(-m.pitch * 0.6 - this.nod.x * 1.4 - 0.04 * m.burn, -this.look.x * 0.5 + wander, -m.roll * 0.55 - lean * 0.05, "YXZ"));
    this.bones.put(BONE.hips, q0, hip, hipAt);
    this.bones.put(BONE.chest, q1, chest, chestAt);
    this.bones.put(BONE.head, q2, head, headAt);

    const pivot = this.helm && !seat.mate ? this.helm : null;
    held.identity();
    if (pivot) held.setFromAxisAngle(a.set(...pivot.axis), (this.turned = -(m.bar ?? lean) * pivot.swing));
    armList.forEach((arm, i) => {
      const bone = i === 0 ? BONE.armR : BONE.armL;
      a.copy(arm.a).sub(chest).applyQuaternion(q1).add(chestAt);
      hint.copy(arm.b).sub(chest).applyQuaternion(q1).add(chestAt);
      c.copy(arm.c);
      if (pivot) c.sub(b.set(...pivot.at)).applyQuaternion(held).add(b);
      this.bend(arm, a, c, hint, bone, q, k);
      b.copy(fists[i]);
      if (pivot) b.sub(hint.set(...pivot.at)).applyQuaternion(held).add(hint);
      this.bones.put(bone + 2, held, fists[i], b);
      // Seen from inside, the forearm runs back past the edge of the picture.
      if (this.eyes) {
        hint.set(this.eyes[0] + (i === 0 ? 0.36 : -0.36) * S, this.eyes[1] - 0.62 * S, this.eyes[2] + 0.5 * S);
        this.bones.stretch(bone + 1, arm.b, arm.c, hint, c);
        this.bones.stretch(bone, arm.a, arm.b, a.copy(hint).setZ(hint.z + 0.3 * S), hint);
      }
    });
    legList.forEach((leg, i) => {
      const bone = i === 0 ? BONE.legR : BONE.legL;
      a.copy(leg.a).sub(hip).applyQuaternion(q0).add(hipAt);
      hint.copy(leg.b);
      hint.x += lean * 0.03 * free * S;
      c.copy(leg.c);
      if (bike) {
        const inner = Math.max(0, i === 0 ? lean : -lean) * free;
        hint.x += (i === 0 ? 1 : -1) * inner * 0.3 * S;
        hint.y -= inner * 0.1 * S;
        // The left boot stands on the road while the bike waits.
        if (i === 1 && m.dab) {
          c.lerp(b.set(seat.hip[0] - 0.36 * S, 0.075 * S, seat.hip[2] - 0.12 * S), m.dab);
          hint.lerp(b.set(seat.hip[0] - 0.42 * S, seat.hip[1] * 0.6, seat.hip[2] - 0.5 * S), m.dab);
        }
      }
      this.bend(leg, a, c, hint, bone, q, k);
      this.bones.put(bone + 2, bike && i === 1 && m.dab ? q.setFromEuler(this.e.set(-seat.sole * m.dab, 0, 0)) : q.identity(), leg.c, c);
    });
  }

  /** Lays both bones of a limb between its two ends. */
  private bend(l: Limb, a: THREE.Vector3, c: THREE.Vector3, hint: THREE.Vector3, bone: number, q: THREE.Quaternion, k: THREE.Quaternion): void {
    const mid = reach(a, c, hint, l.long[0], l.long[1], this.mid);
    basis(this.d0.subVectors(mid, a), this.d1.subVectors(c, a), q).multiply(l.turn[0]);
    this.bones.put(bone, q, l.a, a);
    basis(this.d1.subVectors(c, mid), this.d0.negate(), k).multiply(l.turn[1]);
    this.bones.put(bone + 1, k, l.b, mid);
  }
  private readonly mid = new V3();
  private readonly d0 = new V3();
  private readonly d1 = new V3();

  public dispose(): void {
    this.bones.dispose();
  }
}

/** Colours of a rider, one for each thing they wear. */
export interface Dress {
  suit: string;
  skin: string;
  vest: THREE.Color;
  shell: THREE.Color;
  accent: THREE.Color;
}

/** One material for the whole person: neoprene, foam, skin, rubber, varnish and a mirrored visor. */
export function wear(d: Dress, noise: THREE.IUniform): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.6, envMapIntensity: 1 });
  const tones = [new THREE.Color(d.suit), d.vest, new THREE.Color(d.skin), new THREE.Color("#15181d"), new THREE.Color("#1a1d22"), d.shell, new THREE.Color("#2a2f38"), new THREE.Color("#0b0d10")];
  m.customProgramCacheKey = () => "rider";
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTone: { value: tones }, uAccent: { value: d.accent }, uNoise: noise });
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float aPart; attribute vec3 aSpot; varying float vPart; varying vec3 vSpot;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvPart = aPart; vSpot = aSpot;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vPart; varying vec3 vSpot; uniform vec3 uTone[8], uAccent; uniform sampler2D uNoise;")
      .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>
        {
          int part = int(vPart + 0.5); vec3 c = uTone[part]; vec3 f = fwidth(vSpot) + 0.0005;
          float cloth = texture2D(uNoise, vec2(vSpot.x * 3.1 + vSpot.z * 0.2, vSpot.y * 0.6)).a, rough = 0.5;
          if (part == 0) {
            /* A bright seam down the outside of every limb, and panels of thicker rubber. */
            float seam = abs(vSpot.y); c *= 0.8 + 0.4 * cloth;
            c = mix(c, uAccent * 0.8, smoothstep(0.93 - f.y, 0.93 + f.y, seam)); rough = 0.46 + 0.2 * cloth;
          } else if (part == 1) {
            float quilt = abs(fract(vSpot.x * 12.0) - 0.5), far = clamp(1.4 - f.x * 40.0, 0.0, 1.0);
            c *= (1.0 - 0.5 * smoothstep(0.4, 0.48, quilt) * far) * (0.85 + 0.3 * cloth);
            /* Two chevrons across the back. */
            float v = vSpot.x - 0.36 + abs(vSpot.y) * 0.075, back = smoothstep(0.1, -0.1, vSpot.z);
            for (int i = 0; i < 2; i++) c = mix(c, uAccent, back * (1.0 - smoothstep(0.014 - f.x, 0.014 + f.x, abs(v + float(i) * 0.052))));
            rough = 0.66;
          } else if (part == 2) { c *= 0.88 + 0.24 * cloth; rough = 0.42; }
          else if (part == 3) { c = mix(c, uAccent * 0.6, smoothstep(0.7, 0.8, vSpot.z) * step(0.0, vSpot.x) * step(vSpot.x, 0.8) * 0.55); rough = 0.7; }
          else if (part == 4) { c = mix(c, uAccent * 0.7, 1.0 - smoothstep(-0.78, -0.7, vSpot.z)); rough = 0.6; }
          else if (part == 5) {
            float line = abs(vSpot.x); vec2 q = vec2(vSpot.z * 0.8 + vSpot.y, vSpot.y);
            c = mix(c, uAccent, (1.0 - smoothstep(0.016 - f.x, 0.016 + f.x, line)) + (smoothstep(0.024 - f.x, 0.024 + f.x, line) * (1.0 - smoothstep(0.03 - f.x, 0.03 + f.x, line))));
            c = mix(c, uAccent, smoothstep(0.045, 0.05, line) * (1.0 - smoothstep(0.011, 0.014, abs(q.x - 0.01 - 0.35 * line))) * step(vSpot.y, 0.075));
            rough = 0.13;
          } else if (part == 6) { rough = 0.05; metalnessFactor = 1.0; }
          diffuseColor.rgb = c; roughnessFactor = rough;
        }`);
  };
  return m;
}
