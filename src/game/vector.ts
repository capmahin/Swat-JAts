/**
 * Hyper-stylized PBR vector art.
 *
 * Every craft is shaded like a glossy metallic object: a key-light gradient
 * across the hull, ambient occlusion toward the shadow corner, a specular
 * streak, a Fresnel rim light on the lit edge, glass canopies with a reflected
 * horizon, and additive emissive glow for engines, lamps and afterburners.
 */
import { CRAZY } from "./edition";

export const COLORS = {
  void: "#05070f",
  ink: "#f6f8ff",
  cyan: "#7df9ff",
  mint: "#a8ffd8",
  lime: "#d6ff5c",
  coral: "#ff6b4a",
  rose: "#ff4d7a",
  amber: "#ffb648",
  dim: "#7d88a4",
} as const;

export const INK = "#070a14";

export const FONT_DISPLAY =
  '"Space Grotesk Variable", "Space Grotesk", ui-sans-serif, system-ui, sans-serif';
export const FONT_MONO = '"JetBrains Mono Variable", ui-monospace, monospace';

export type Pt = readonly [number, number];
type Pal = {
  light: string;
  base: string;
  dark: string;
  deep: string;
  rim: string;
  accent: string;
  accentHot: string;
  metalLight: string;
  metalDark: string;
  glassTop: string;
  glassMid: string;
  glassBot: string;
  /** Baked PBR surface laid over the paint. Organic skins leave it out. */
  wear?: "rust" | "scratch";
};

/* ---- PBR surface tiles, supplied by the instanced renderer when available ---- */

type MaterialName = "brick" | "rust" | "scratch";
/** World units covered by one 256 px tile. */
const TILE_WORLD: Record<MaterialName, number> = { brick: 44, rust: 74, scratch: 82 };
let materials: Partial<Record<MaterialName, CanvasPattern>> = {};

export function setHullMaterials(
  ctx: CanvasRenderingContext2D,
  tiles: Record<MaterialName, HTMLCanvasElement> | null,
): void {
  materials = {};
  if (!tiles) return;
  for (const name of ["brick", "rust", "scratch"] as const) {
    const pattern = ctx.createPattern(tiles[name], "repeat");
    if (!pattern) continue;
    pattern.setTransform(new DOMMatrix().scale(TILE_WORLD[name] / tiles[name].width));
    materials[name] = pattern;
  }
}

/** Repeating lit texture for fillStyle, or null when the GPU layer is off. */
export function hullMaterial(name: MaterialName): CanvasPattern | null {
  return materials[name] ?? null;
}

const TAU = Math.PI * 2;
const LX = -0.62;
const LY = -0.78;

const ALLY: Pal = {
  wear: "scratch",
  light: "#f6faff",
  base: "#b7c9ec",
  dark: "#5a6c9e",
  deep: "#232c49",
  rim: "#8ff2ff",
  accent: "#c9ff4a",
  accentHot: "#f0ffb0",
  metalLight: "#8b9cc6",
  metalDark: "#1b2238",
  glassTop: "#e2fbff",
  glassMid: "#45b9de",
  glassBot: "#0a4765",
};

const FOE: Pal = {
  wear: "rust",
  light: "#ffd3b4",
  base: "#ff6a44",
  dark: "#ac2f40",
  deep: "#52162c",
  rim: "#ffb35c",
  accent: "#ffd75c",
  accentHot: "#fff3c4",
  metalLight: "#8a6470",
  metalDark: "#241722",
  glassTop: "#fff2c4",
  glassMid: "#ffb93f",
  glassBot: "#8b3d16",
};

const SHARD: Pal = {
  wear: "rust",
  light: "#ffc0a2",
  base: "#d9553f",
  dark: "#822a3b",
  deep: "#42142a",
  rim: "#ffad6a",
  accent: "#ffd75c",
  accentHot: "#fff1bd",
  metalLight: "#7d5a66",
  metalDark: "#20131d",
  glassTop: "#fff2c4",
  glassMid: "#ffb93f",
  glassBot: "#8b3d16",
};

const POD: Pal = {
  wear: "scratch",
  light: "#eef6ff",
  base: "#93a8d6",
  dark: "#3d4a72",
  deep: "#141a2c",
  rim: "#9df0ff",
  accent: "#ff6b4a",
  accentHot: "#ffd0c0",
  metalLight: "#b9c7e6",
  metalDark: "#1a2033",
  glassTop: "#ffe9d2",
  glassMid: "#ff7a4a",
  glassBot: "#5a1622",
};

/* -------------------------------------------------------------------------- */
/*                              Shading primitives                            */
/* -------------------------------------------------------------------------- */

const c01 = (v: number): number => Math.min(1, Math.max(0, v));

function mixHex(from: string, to: string, t: number): string {
  const a = Number.parseInt(from.slice(1), 16);
  const b = Number.parseInt(to.slice(1), 16);
  const k = c01(t);
  const ch = (shift: number): number => {
    const av = (a >> shift) & 255;
    const bv = (b >> shift) & 255;
    return Math.round(av + (bv - av) * k);
  };
  const hex = ((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, "0");
  return `#${hex}`;
}

/** Brief white-hot hit tint instead of a full palette swap. */
function tintPal(pal: Pal, flash: number): Pal {
  const k = c01(flash / 0.07) * 0.5;
  if (k <= 0) return pal;
  return {
    ...pal,
    light: mixHex(pal.light, "#ffffff", k),
    base: mixHex(pal.base, "#fff1e6", k),
    dark: mixHex(pal.dark, "#ffb9a0", k * 0.7),
    deep: mixHex(pal.deep, "#e08a78", k * 0.45),
    rim: mixHex(pal.rim, "#ffffff", k),
  };
}

export function withAlpha(hex: string, alpha: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function trace(ctx: CanvasRenderingContext2D, pts: readonly Pt[], close = true): void {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i += 1) {
    const [x, y] = pts[i];
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  if (close) ctx.closePath();
}

type Box = { x0: number; y0: number; x1: number; y1: number; w: number; h: number };

function boxOf(pts: readonly Pt[]): Box {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of pts) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}

function mirror(pts: readonly Pt[]): Pt[] {
  return pts.map(([x, y]) => [-x, y] as Pt);
}

type HullOpts = {
  /** Ambient occlusion + key highlight layers. Disable for tiny parts. */
  detail?: boolean;
  /** Slanted specular streak across the lit side. */
  spec?: boolean;
  rimWidth?: number;
  edgeWidth?: number;
  rimAlpha?: number;
};

/**
 * The core PBR primitive. Fills a polygon with a directional metal gradient,
 * adds an ambient-occlusion falloff and a key-light bloom, clips in a specular
 * streak, paints a Fresnel rim light on the lit edge and finishes with a thin
 * dark contour so the silhouette stays crisp.
 */
function drawHull(
  ctx: CanvasRenderingContext2D,
  pts: readonly Pt[],
  pal: Pal,
  opts: HullOpts = {},
): void {
  const b = boxOf(pts);
  const cx = (b.x0 + b.x1) / 2;
  const cy = (b.y0 + b.y1) / 2;
  const span = Math.hypot(b.w, b.h) / 2 + 0.01;

  const g = ctx.createLinearGradient(cx + LX * span, cy + LY * span, cx - LX * span, cy - LY * span);
  g.addColorStop(0, pal.light);
  g.addColorStop(0.3, pal.base);
  g.addColorStop(0.72, pal.dark);
  g.addColorStop(1, pal.deep);
  trace(ctx, pts);
  ctx.fillStyle = g;
  ctx.fill();

  if (opts.detail !== false) {
    ctx.save();
    trace(ctx, pts);
    ctx.clip();

    const ao = ctx.createLinearGradient(cx + LX * span, cy + LY * span, cx - LX * span, cy - LY * span);
    ao.addColorStop(0, "rgba(2,5,12,0)");
    ao.addColorStop(0.52, "rgba(2,5,12,0)");
    ao.addColorStop(1, "rgba(2,5,12,0.6)");
    ctx.fillStyle = ao;
    ctx.fillRect(b.x0 - 3, b.y0 - 3, b.w + 6, b.h + 6);

    const hx = cx + LX * span * 0.52;
    const hy = cy + LY * span * 0.52;
    const hl = ctx.createRadialGradient(hx, hy, 0, hx, hy, span * 0.92);
    hl.addColorStop(0, "rgba(255,255,255,0.34)");
    hl.addColorStop(0.42, "rgba(255,255,255,0.07)");
    hl.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = hl;
    ctx.fillRect(b.x0 - 3, b.y0 - 3, b.w + 6, b.h + 6);

    if (pal.wear) {
      const area = [b.x0 - 1, b.y0 - 1, b.w + 2, b.h + 2] as const;
      const base = ctx.globalAlpha;
      if (pal.wear === "rust" && materials.rust) {
        ctx.globalAlpha = base * 0.62;
        ctx.fillStyle = materials.rust;
        ctx.fillRect(...area);
      }
      if (materials.scratch) {
        ctx.globalAlpha = base * 0.8;
        ctx.fillStyle = materials.scratch;
        ctx.fillRect(...area);
      }
      ctx.globalAlpha = base;
    }

    if (opts.spec !== false) {
      trace(ctx, [
        [b.x0 + b.w * 0.14, b.y0 + b.h * 0.06],
        [b.x0 + b.w * 0.3, b.y0 + b.h * 0.1],
        [b.x0 + b.w * 0.52, b.y0 + b.h * 0.66],
        [b.x0 + b.w * 0.44, b.y0 + b.h * 0.7],
      ]);
      ctx.fillStyle = "rgba(255,255,255,0.22)";
      ctx.fill();
    }
    ctx.restore();
  }

  // Fresnel rim light: a translated stroke clipped inside the hull leaves a
  // bright band along the lit (top-left) edge.
  if (opts.rimAlpha !== 0) {
    ctx.save();
    trace(ctx, pts);
    ctx.clip();
    ctx.globalAlpha *= (opts.rimAlpha ?? 1) * 0.9;
    ctx.strokeStyle = pal.rim;
    ctx.lineWidth = (opts.rimWidth ?? 2) * 2;
    ctx.lineJoin = "round";
    ctx.translate(2.1, 2.3);
    trace(ctx, pts);
    ctx.stroke();
    ctx.restore();
  }

  trace(ctx, pts);
  ctx.strokeStyle = "rgba(4,8,17,0.92)";
  ctx.lineWidth = opts.edgeWidth ?? 1.25;
  ctx.lineJoin = "round";
  ctx.stroke();
}

/** Reflective glass: gradient body, reflected horizon band and a bright glint. */
function drawGlass(
  ctx: CanvasRenderingContext2D,
  pts: readonly Pt[],
  pal: Pal,
  edgeWidth = 1.4,
): void {
  const b = boxOf(pts);
  trace(ctx, pts);
  const g = ctx.createLinearGradient(b.x0, b.y0, b.x1, b.y1);
  g.addColorStop(0, pal.glassTop);
  g.addColorStop(0.5, pal.glassMid);
  g.addColorStop(1, pal.glassBot);
  ctx.fillStyle = g;
  ctx.fill();

  ctx.save();
  trace(ctx, pts);
  ctx.clip();
  trace(ctx, [
    [b.x0 - 2, b.y0 + b.h * 0.34],
    [b.x1 + 2, b.y0 + b.h * 0.2],
    [b.x1 + 2, b.y0 + b.h * 0.36],
    [b.x0 - 2, b.y0 + b.h * 0.5],
  ]);
  ctx.fillStyle = "rgba(255,255,255,0.3)";
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(
    b.x0 + b.w * 0.34,
    b.y0 + b.h * 0.3,
    Math.max(0.6, b.w * 0.16),
    Math.max(0.8, b.h * 0.2),
    -0.5,
    0,
    TAU,
  );
  ctx.fillStyle = "rgba(255,255,255,0.6)";
  ctx.fill();
  ctx.restore();

  trace(ctx, pts);
  ctx.strokeStyle = "rgba(4,8,17,0.92)";
  ctx.lineWidth = edgeWidth;
  ctx.lineJoin = "round";
  ctx.stroke();
}

/** Soft additive light bloom. */
function glow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
  alpha: number,
): void {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, withAlpha(color, alpha));
  g.addColorStop(0.4, withAlpha(color, alpha * 0.38));
  g.addColorStop(1, withAlpha(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** Emissive lamp: bloom halo plus a white-hot core. */
function lamp(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
): void {
  glow(ctx, x, y, r * 5.5, color, 0.55);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.strokeStyle = withAlpha(color, 0.85);
  ctx.lineWidth = r * 0.7;
  ctx.stroke();
}

/** Additive thrust plume: white-hot root, amber body, transparent tip. */
function pbrFlame(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  len: number,
  w: number,
  dir: 1 | -1,
  phase: number,
): void {
  const flick = 0.9 + 0.1 * Math.sin(phase * 1.7);
  const L = len * flick;

  glow(ctx, x, y, w * 4.4, "#ff9b3a", 0.42);

  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const g = ctx.createLinearGradient(0, y, 0, y + dir * L);
  g.addColorStop(0, "rgba(255,255,255,0.95)");
  g.addColorStop(0.22, "rgba(255,226,142,0.9)");
  g.addColorStop(0.58, "rgba(255,128,48,0.66)");
  g.addColorStop(1, "rgba(255,60,20,0)");
  trace(ctx, [
    [x - w, y],
    [x + w, y],
    [x + w * 0.52, y + dir * L * 0.5],
    [x, y + dir * L],
    [x - w * 0.52, y + dir * L * 0.5],
  ]);
  ctx.fillStyle = g;
  ctx.fill();

  trace(ctx, [
    [x - w * 0.42, y],
    [x + w * 0.42, y],
    [x, y + dir * L * 0.56],
  ]);
  ctx.fillStyle = "rgba(255,255,255,0.82)";
  ctx.fill();
  ctx.restore();
}

/** Thin glossy accent strip. */
function stripe(
  ctx: CanvasRenderingContext2D,
  pts: readonly Pt[],
  hot: string,
  cool: string,
): void {
  const b = boxOf(pts);
  trace(ctx, pts);
  const g = ctx.createLinearGradient(b.x0, b.y0, b.x1, b.y1);
  g.addColorStop(0, hot);
  g.addColorStop(1, cool);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = "rgba(4,8,17,0.6)";
  ctx.lineWidth = 1;
  ctx.lineJoin = "round";
  ctx.stroke();
}

function seam(ctx: CanvasRenderingContext2D, pts: readonly Pt[], alpha = 0.55, width = 1.15): void {
  ctx.save();
  ctx.strokeStyle = `rgba(4,8,17,${alpha})`;
  ctx.lineWidth = width;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  trace(ctx, pts, false);
  ctx.stroke();
  ctx.restore();
}

/* -------------------------------------------------------------------------- */
/*                           Player jets and liveries                         */
/* -------------------------------------------------------------------------- */

export type LaserStyle = "pillar" | "twin" | "prism" | "stinger" | "helix" | "fang" | "lance" | "fan";

/**
 * Per-jet character: every airframe flies differently, charges its own kind of
 * red laser, and hits differently with guns, missiles and specials.
 */
export interface JetStyle {
  id: string;
  /** One-line unique-power summary shown in the hangar. */
  trait: string;
  /** Unique power line shown on the jet-select card. */
  ability: string;
  speedMul: number;
  hullStart: number;
  chargeTime: number;
  chargeMin: number;
  laser: LaserStyle;
  laserLabel: string;
  laserDmgMul: number;
  laserWidthMul: number;
  cannonDmgMul: number;
  cannonRateMul: number;
  missileDmgMul: number;
  missileIntervalMul: number;
  missileExtra: number;
  scatterExtra: number;
  novaRadiusMul: number;
  barrageExtra: number;
  barrageDmgMul: number;
}

export const JET_STYLES: readonly JetStyle[] = [
  {
    id: "vx9",
    trait: "Balanced gunfighter · widest power missile blast",
    ability: "Widest power missile blast · balanced",
    speedMul: 1,
    hullStart: 3,
    chargeTime: 1.04,
    chargeMin: 0.42,
    laser: "pillar",
    laserLabel: "Crimson pillar",
    laserDmgMul: 1,
    laserWidthMul: 1,
    cannonDmgMul: 1,
    cannonRateMul: 1,
    missileDmgMul: 1,
    missileIntervalMul: 1,
    missileExtra: 0,
    scatterExtra: 0,
    novaRadiusMul: 1,
    barrageExtra: 0,
    barrageDmgMul: 1,
  },
  {
    id: "kf3",
    trait: "Rapid interceptor · twin rail lances · fast charge + extra missiles",
    ability: "Fastest charge · +1 missile",
    speedMul: 1.14,
    hullStart: 3,
    chargeTime: 0.84,
    chargeMin: 0.36,
    laser: "twin",
    laserLabel: "Twin rail lances",
    laserDmgMul: 1.1,
    laserWidthMul: 0.94,
    cannonDmgMul: 0.92,
    cannonRateMul: 0.84,
    missileDmgMul: 0.95,
    missileIntervalMul: 0.8,
    missileExtra: 1,
    scatterExtra: 1,
    novaRadiusMul: 1,
    barrageExtra: 0,
    barrageDmgMul: 1,
  },
  {
    id: "aw4",
    trait: "Raptor stealth striker · strong power missile · tougher hull",
    ability: "Strong power missile · heavy hull",
    speedMul: 0.93,
    hullStart: 4,
    chargeTime: 1.22,
    chargeMin: 0.46,
    laser: "prism",
    laserLabel: "Prism fan laser",
    laserDmgMul: 1.18,
    laserWidthMul: 0.98,
    cannonDmgMul: 1.24,
    cannonRateMul: 1.06,
    missileDmgMul: 1.3,
    missileIntervalMul: 1.05,
    missileExtra: 0,
    scatterExtra: 0,
    novaRadiusMul: 1.16,
    barrageExtra: 1,
    barrageDmgMul: 1.3,
  },
  {
    id: "f16",
    trait: "Light multirole · fastest charge and guns",
    ability: "Fastest guns · quick charge",
    speedMul: 1.2,
    hullStart: 3,
    chargeTime: 0.9,
    chargeMin: 0.34,
    laser: "stinger",
    laserLabel: "Stinger lance",
    laserDmgMul: 1,
    laserWidthMul: 1,
    cannonDmgMul: 1,
    cannonRateMul: 0.86,
    missileDmgMul: 1,
    missileIntervalMul: 0.9,
    missileExtra: 0,
    scatterExtra: 1,
    novaRadiusMul: 1,
    barrageExtra: 0,
    barrageDmgMul: 1,
  },
  {
    id: "j10",
    trait: "Canard-delta striker · strong power missile · heavy rockets",
    ability: "Strong power missile · heavy rockets",
    speedMul: 1.05,
    hullStart: 4,
    chargeTime: 1.12,
    chargeMin: 0.44,
    laser: "helix",
    laserLabel: "Helix cross laser",
    laserDmgMul: 1.14,
    laserWidthMul: 0.96,
    cannonDmgMul: 1.1,
    cannonRateMul: 1,
    missileDmgMul: 1.1,
    missileIntervalMul: 1,
    missileExtra: 0,
    scatterExtra: 0,
    novaRadiusMul: 1.08,
    barrageExtra: 1,
    barrageDmgMul: 1.12,
  },
  {
    id: "nx7",
    trait: "Bat-wing stealth strike jet · strong power missile · heavy missiles",
    ability: "Strong power missile · heavy missiles",
    speedMul: 1.08,
    hullStart: 4,
    chargeTime: 1.0,
    chargeMin: 0.4,
    laser: "fang",
    laserLabel: "Nightfang cross",
    laserDmgMul: 1.12,
    laserWidthMul: 0.95,
    cannonDmgMul: 1.15,
    cannonRateMul: 0.96,
    missileDmgMul: 1.2,
    missileIntervalMul: 0.95,
    missileExtra: 0,
    scatterExtra: 0,
    novaRadiusMul: 1.06,
    barrageExtra: 0,
    barrageDmgMul: 1.14,
  },
  {
    id: "su27",
    trait: "Heavy twin-engine flanker · wide power missile blast · shield-grade hull",
    ability: "Wide power missile blast · heavy guns & hull",
    speedMul: 0.97,
    hullStart: 5,
    chargeTime: 1.18,
    chargeMin: 0.45,
    laser: "fan",
    laserLabel: "Flanker fan laser",
    laserDmgMul: 1.08,
    laserWidthMul: 1,
    cannonDmgMul: 1.3,
    cannonRateMul: 1.12,
    missileDmgMul: 1.15,
    missileIntervalMul: 1,
    missileExtra: 0,
    scatterExtra: 1,
    novaRadiusMul: 1.1,
    barrageExtra: 1,
    barrageDmgMul: 1.15,
  },
  {
    id: "rafale",
    trait: "Omnirole delta · strongest power missile · quick everything",
    ability: "Strongest power missile · fast reloads",
    speedMul: 1.1,
    hullStart: 3,
    chargeTime: 0.98,
    chargeMin: 0.38,
    laser: "lance",
    laserLabel: "Boss-hunter lance",
    laserDmgMul: 1.24,
    laserWidthMul: 1,
    cannonDmgMul: 1.05,
    cannonRateMul: 0.95,
    missileDmgMul: 1.05,
    missileIntervalMul: 0.92,
    missileExtra: 0,
    scatterExtra: 0,
    novaRadiusMul: 1,
    barrageExtra: 0,
    barrageDmgMul: 1,
  },
  {
    id: "sb1",
    trait: "Rides the open sea and leaps off the waves · turret gun · strong hull",
    ability: "Leaps off waves · turret aims by itself · strong hull",
    speedMul: 0.92,
    hullStart: 5,
    chargeTime: 0.96,
    chargeMin: 0.4,
    laser: "pillar",
    laserLabel: "Deck launcher",
    laserDmgMul: 1.12,
    laserWidthMul: 1.05,
    cannonDmgMul: 1.2,
    cannonRateMul: 0.95,
    missileDmgMul: 1.1,
    missileIntervalMul: 0.9,
    missileExtra: 0,
    scatterExtra: 1,
    novaRadiusMul: 1.05,
    barrageExtra: 1,
    barrageDmgMul: 1.05,
  },
  {
    id: "sb2",
    trait: "Long offshore racer · the fastest boat · quick charge",
    ability: "Fastest boat · quick power missile",
    speedMul: 1.16,
    hullStart: 4,
    chargeTime: 0.9,
    chargeMin: 0.36,
    laser: "pillar",
    laserLabel: "Deck launcher",
    laserDmgMul: 1.05,
    laserWidthMul: 1,
    cannonDmgMul: 1,
    cannonRateMul: 0.9,
    missileDmgMul: 1,
    missileIntervalMul: 0.88,
    missileExtra: 0,
    scatterExtra: 0,
    novaRadiusMul: 1,
    barrageExtra: 0,
    barrageDmgMul: 1,
  },
  {
    id: "sb3",
    trait: "Two hulls with a tunnel of air between · turns flat · wide power missile blast",
    ability: "Turns flat · strong power missile",
    speedMul: 1.08,
    hullStart: 4,
    chargeTime: 1.08,
    chargeMin: 0.4,
    laser: "pillar",
    laserLabel: "Deck launcher",
    laserDmgMul: 1.24,
    laserWidthMul: 1.06,
    cannonDmgMul: 1.1,
    cannonRateMul: 1,
    missileDmgMul: 1.15,
    missileIntervalMul: 1,
    missileExtra: 0,
    scatterExtra: 0,
    novaRadiusMul: 1.12,
    barrageExtra: 1,
    barrageDmgMul: 1.12,
  },
  {
    id: "sb4",
    trait: "Patrol gunboat · toughest hull on the water · heavy gun",
    ability: "Toughest hull · heavy gun · slow",
    speedMul: 0.89,
    hullStart: 6,
    chargeTime: 1.14,
    chargeMin: 0.44,
    laser: "pillar",
    laserLabel: "Deck launcher",
    laserDmgMul: 1.16,
    laserWidthMul: 1.05,
    cannonDmgMul: 1.42,
    cannonRateMul: 1.05,
    missileDmgMul: 1.2,
    missileIntervalMul: 1,
    missileExtra: 0,
    scatterExtra: 1,
    novaRadiusMul: 1,
    barrageExtra: 1,
    barrageDmgMul: 1.15,
  },
  {
    id: "js1",
    trait: "Sport jet ski · sharp turns · small target · fast guns",
    ability: "Sharp turns · small target · fast guns",
    speedMul: 1.1,
    hullStart: 3,
    chargeTime: 0.92,
    chargeMin: 0.35,
    laser: "stinger",
    laserLabel: "Deck launcher",
    laserDmgMul: 0.98,
    laserWidthMul: 1,
    cannonDmgMul: 0.95,
    cannonRateMul: 0.8,
    missileDmgMul: 1,
    missileIntervalMul: 0.88,
    missileExtra: 0,
    scatterExtra: 1,
    novaRadiusMul: 1,
    barrageExtra: 0,
    barrageDmgMul: 1,
  },
  {
    id: "js2",
    trait: "Long, powerful jet ski · the fastest thing on the water · strong missiles",
    ability: "Fastest on the water · strong missiles",
    speedMul: 1.25,
    hullStart: 3,
    chargeTime: 0.98,
    chargeMin: 0.38,
    laser: "fang",
    laserLabel: "Deck launcher",
    laserDmgMul: 1.12,
    laserWidthMul: 1,
    cannonDmgMul: 1.02,
    cannonRateMul: 0.92,
    missileDmgMul: 1.22,
    missileIntervalMul: 1,
    missileExtra: 0,
    scatterExtra: 0,
    novaRadiusMul: 1,
    barrageExtra: 0,
    barrageDmgMul: 1,
  },
  {
    id: "js3",
    trait: "Small ski ridden standing · leaps highest · hardest to hit",
    ability: "Leaps highest · hardest to hit · fastest charge",
    speedMul: 0.98,
    hullStart: 3,
    chargeTime: 0.82,
    chargeMin: 0.32,
    laser: "stinger",
    laserLabel: "Deck launcher",
    laserDmgMul: 0.94,
    laserWidthMul: 1,
    cannonDmgMul: 0.92,
    cannonRateMul: 0.82,
    missileDmgMul: 1,
    missileIntervalMul: 0.84,
    missileExtra: 0,
    scatterExtra: 0,
    novaRadiusMul: 1.08,
    barrageExtra: 0,
    barrageDmgMul: 1,
  },
  {
    id: "mb1",
    trait: "Fastest thing on the road · grips like glue on dry tar",
    ability: "Top speed on tar · knee-down corners",
    speedMul: 1.24,
    hullStart: 3,
    chargeTime: 1.0,
    chargeMin: 0.4,
    laser: "pillar",
    laserLabel: "Fairing launcher",
    laserDmgMul: 1,
    laserWidthMul: 1,
    cannonDmgMul: 0.96,
    cannonRateMul: 0.84,
    missileDmgMul: 1,
    missileIntervalMul: 1,
    missileExtra: 0,
    scatterExtra: 0,
    novaRadiusMul: 1,
    barrageExtra: 0,
    barrageDmgMul: 1,
  },
  {
    id: "mb2",
    trait: "Lives in the mountains · huge jumps, never bogs down",
    ability: "Biggest jumps · climbs anything",
    speedMul: 1.0,
    hullStart: 3,
    chargeTime: 1.0,
    chargeMin: 0.4,
    laser: "pillar",
    laserLabel: "Plate launcher",
    laserDmgMul: 1,
    laserWidthMul: 1,
    cannonDmgMul: 0.9,
    cannonRateMul: 0.8,
    missileDmgMul: 1,
    missileIntervalMul: 0.84,
    missileExtra: 0,
    scatterExtra: 0,
    novaRadiusMul: 1,
    barrageExtra: 0,
    barrageDmgMul: 1,
  },
  {
    id: "mb3",
    trait: "Quick hands · first one into every gap",
    ability: "Changes lane in a blink · sharp in traffic",
    speedMul: 1.16,
    hullStart: 3,
    chargeTime: 1.0,
    chargeMin: 0.4,
    laser: "pillar",
    laserLabel: "Fork launcher",
    laserDmgMul: 1,
    laserWidthMul: 1,
    cannonDmgMul: 0.98,
    cannonRateMul: 0.7,
    missileDmgMul: 1,
    missileIntervalMul: 1,
    missileExtra: 0,
    scatterExtra: 0,
    novaRadiusMul: 1,
    barrageExtra: 0,
    barrageDmgMul: 1,
  },
  {
    id: "mb4",
    trait: "Goes everywhere · steady on rock, snow and wet tar",
    ability: "Steady everywhere · road and rock alike",
    speedMul: 1.04,
    hullStart: 4,
    chargeTime: 1.0,
    chargeMin: 0.4,
    laser: "pillar",
    laserLabel: "Case launcher",
    laserDmgMul: 1,
    laserWidthMul: 1,
    cannonDmgMul: 1.04,
    cannonRateMul: 0.94,
    missileDmgMul: 1,
    missileIntervalMul: 1,
    missileExtra: 1,
    scatterExtra: 0,
    novaRadiusMul: 1,
    barrageExtra: 0,
    barrageDmgMul: 1,
  },
  {
    id: "mb5",
    trait: "Heavy iron · pushes everybody aside",
    ability: "Hard to push · wins every shoving match",
    speedMul: 0.94,
    hullStart: 5,
    chargeTime: 1.0,
    chargeMin: 0.4,
    laser: "pillar",
    laserLabel: "Pipe launcher",
    laserDmgMul: 1.12,
    laserWidthMul: 1,
    cannonDmgMul: 1.3,
    cannonRateMul: 1.0,
    missileDmgMul: 1,
    missileIntervalMul: 1,
    missileExtra: 0,
    scatterExtra: 0,
    novaRadiusMul: 1,
    barrageExtra: 0,
    barrageDmgMul: 1,
  },
  {
    id: "mb6",
    trait: "Silent and brutal · full power from the first metre",
    ability: "Instant power · fastest of all with nitro",
    speedMul: 1.2,
    hullStart: 3,
    chargeTime: 0.8,
    chargeMin: 0.4,
    laser: "pillar",
    laserLabel: "Arc launcher",
    laserDmgMul: 1.1,
    laserWidthMul: 1,
    cannonDmgMul: 1.0,
    cannonRateMul: 0.86,
    missileDmgMul: 1,
    missileIntervalMul: 1,
    missileExtra: 0,
    scatterExtra: 0,
    novaRadiusMul: 1,
    barrageExtra: 0,
    barrageDmgMul: 1,
  },
  {
    id: "mb7",
    trait: "Weighs next to nothing · flies off every ramp",
    ability: "Lightest of all · highest jumps",
    speedMul: 1.02,
    hullStart: 3,
    chargeTime: 0.8,
    chargeMin: 0.4,
    laser: "pillar",
    laserLabel: "Arc launcher",
    laserDmgMul: 1.1,
    laserWidthMul: 1,
    cannonDmgMul: 1.0,
    cannonRateMul: 0.86,
    missileDmgMul: 1,
    missileIntervalMul: 1,
    missileExtra: 0,
    scatterExtra: 0,
    novaRadiusMul: 1,
    barrageExtra: 0,
    barrageDmgMul: 1,
  },
  {
    id: "mb8",
    trait: "Built to cross a desert · never gets lost",
    ability: "Calm on any ground · soft landings",
    speedMul: 1.06,
    hullStart: 3,
    chargeTime: 0.8,
    chargeMin: 0.4,
    laser: "pillar",
    laserLabel: "Arc launcher",
    laserDmgMul: 1.1,
    laserWidthMul: 1,
    cannonDmgMul: 1.0,
    cannonRateMul: 0.86,
    missileDmgMul: 1,
    missileIntervalMul: 1,
    missileExtra: 0,
    scatterExtra: 0,
    novaRadiusMul: 1,
    barrageExtra: 0,
    barrageDmgMul: 1,
  },
  {
    id: "mb9",
    trait: "Dirt bike on road tyres · turns on a coin",
    ability: "Sharpest turns · wild wheelies",
    speedMul: 1.12,
    hullStart: 3,
    chargeTime: 0.8,
    chargeMin: 0.4,
    laser: "pillar",
    laserLabel: "Arc launcher",
    laserDmgMul: 1.1,
    laserWidthMul: 1,
    cannonDmgMul: 1.0,
    cannonRateMul: 0.86,
    missileDmgMul: 1,
    missileIntervalMul: 1,
    missileExtra: 0,
    scatterExtra: 0,
    novaRadiusMul: 1,
    barrageExtra: 0,
    barrageDmgMul: 1,
  },
  {
    id: "mb10",
    trait: "Straight from the race track · glued to the line",
    ability: "Best grip and brakes · leans deepest",
    speedMul: 1.24,
    hullStart: 3,
    chargeTime: 0.8,
    chargeMin: 0.4,
    laser: "pillar",
    laserLabel: "Arc launcher",
    laserDmgMul: 1.1,
    laserWidthMul: 1,
    cannonDmgMul: 1.0,
    cannonRateMul: 0.86,
    missileDmgMul: 1,
    missileIntervalMul: 1,
    missileExtra: 0,
    scatterExtra: 0,
    novaRadiusMul: 1,
    barrageExtra: 0,
    barrageDmgMul: 1,
  },
  {
    id: "mb11",
    trait: "Old school · light, honest and quick",
    ability: "Easy to ride · good at everything on tar",
    speedMul: 1.14,
    hullStart: 3,
    chargeTime: 0.8,
    chargeMin: 0.4,
    laser: "pillar",
    laserLabel: "Arc launcher",
    laserDmgMul: 1.1,
    laserWidthMul: 1,
    cannonDmgMul: 1.0,
    cannonRateMul: 0.86,
    missileDmgMul: 1,
    missileIntervalMul: 1,
    missileExtra: 0,
    scatterExtra: 0,
    novaRadiusMul: 1,
    barrageExtra: 0,
    barrageDmgMul: 1,
  },
  {
    id: "mb12",
    trait: "A missile on two wheels · needs room to turn",
    ability: "Highest top speed · slow to turn",
    speedMul: 1.24,
    hullStart: 3,
    chargeTime: 0.8,
    chargeMin: 0.4,
    laser: "pillar",
    laserLabel: "Arc launcher",
    laserDmgMul: 1.1,
    laserWidthMul: 1,
    cannonDmgMul: 1.0,
    cannonRateMul: 0.86,
    missileDmgMul: 1,
    missileIntervalMul: 1,
    missileExtra: 0,
    scatterExtra: 0,
    novaRadiusMul: 1,
    barrageExtra: 0,
    barrageDmgMul: 1,
  },
];

export function jetStyle(jet: number): JetStyle {
  return JET_STYLES[clampIndex(jet, JET_STYLES.length)];
}

export interface ShipColorway {
  id: string;
  name: string;
  /** Accent used for tracers, lamps and the charge aura. */
  glow: string;
  pal: Pal;
  /** 3D paint: hull, claw marks, edge panels, intake lips. */
  trim: readonly [string, string, string, string];
  /** Artwork of boats, jet skis and motorbikes, by its number in skins.ts. Jets have none. */
  art?: number;
  /** Worn in Team Battle only; the menu does not offer it. */
  team?: boolean;
}

/** What a craft is: it decides how it is steered, seen and talked about. */
export type CraftKind = "jet" | "boat" | "ski" | "bike";

export const SHIP_JETS: ReadonlyArray<{ id: string; name: string; role: string; moniker: string; kind?: CraftKind }> = [
  CRAZY
    ? { id: "vx9", name: "JF-1 Night Fang", role: "Two-seat night strike jet", moniker: "Night Fang" }
    : { id: "vx9", name: "SJ-1 Night Claw", role: "Two-seat vigilante strike jet", moniker: "Night Claw" },
  { id: "kf3", name: "KF-3 Kestrel", role: "Forward-swept interceptor", moniker: "Kestrel" },
  { id: "aw4", name: "F-22 Raptor", role: "Stealth air-superiority fighter", moniker: "Raptor — stealth" },
  { id: "f16", name: "F-16 Viper", role: "Single-engine multirole fighter", moniker: "Fighting Falcon" },
  { id: "j10", name: "J-10 Dragon", role: "Canard-delta multirole fighter", moniker: "Vigorous Dragon" },
  CRAZY
    ? { id: "nx7", name: "NX-7 Shade", role: "Tailless stealth strike jet", moniker: "Shade" }
    : { id: "nx7", name: "NX-7 Batwing", role: "Bat-wing stealth strike jet", moniker: "Batwing" },
  { id: "su27", name: "SU-27 Flanker", role: "Heavy twin-engine fighter", moniker: "Flanker" },
  { id: "rafale", name: "RAFALE", role: "Canard-delta omnirole fighter", moniker: "Rafale" },
  { id: "sb1", name: "SB-1 Riptide", role: "Armed speedboat", moniker: "Riptide", kind: "boat" },
  { id: "sb2", name: "SB-2 Stiletto", role: "Offshore racing boat", moniker: "Stiletto", kind: "boat" },
  { id: "sb3", name: "SB-3 Manta", role: "Twin-hull speedboat", moniker: "Manta", kind: "boat" },
  { id: "sb4", name: "SB-4 Bulwark", role: "Patrol gunboat", moniker: "Bulwark", kind: "boat" },
  { id: "js1", name: "JS-1 Wasp", role: "Sport jet ski", moniker: "Wasp", kind: "ski" },
  { id: "js2", name: "JS-2 Mako", role: "Long-hull power jet ski", moniker: "Mako", kind: "ski" },
  { id: "js3", name: "JS-3 Hopper", role: "Stand-up jet ski", moniker: "Hopper", kind: "ski" },
  { id: "mb1", name: "MB-1 Rosso", role: "Track superbike", moniker: "Rosso", kind: "bike" },
  { id: "mb2", name: "MB-2 Dune", role: "Motocross dirt bike", moniker: "Dune", kind: "bike" },
  { id: "mb3", name: "MB-3 Vipera", role: "Naked streetfighter", moniker: "Vipera", kind: "bike" },
  { id: "mb4", name: "MB-4 Nomad", role: "Mountain enduro", moniker: "Nomad", kind: "bike" },
  { id: "mb5", name: "MB-5 Baron", role: "V-twin cruiser", moniker: "Baron", kind: "bike" },
  { id: "mb6", name: "MB-6 Volt", role: "Electric street bike", moniker: "Volt", kind: "bike" },
  { id: "mb7", name: "MB-7 Cricket", role: "Two-stroke dirt bike", moniker: "Cricket", kind: "bike" },
  { id: "mb8", name: "MB-8 Mesa", role: "Desert rally bike", moniker: "Mesa", kind: "bike" },
  { id: "mb9", name: "MB-9 Imp", role: "Street dirt bike", moniker: "Imp", kind: "bike" },
  { id: "mb10", name: "MB-10 Apex", role: "Race track prototype", moniker: "Apex", kind: "bike" },
  { id: "mb11", name: "MB-11 Margrave", role: "Classic racing bike", moniker: "Margrave", kind: "bike" },
  { id: "mb12", name: "MB-12 Marlin", role: "Top-speed racing bike", moniker: "Marlin", kind: "bike" },
];

/** The first boat; the start screen gets it ready ahead of time. */
export const BOAT = SHIP_JETS.findIndex((s) => s.id === "sb1");
export const craftKind = (jet: number): CraftKind => SHIP_JETS[jet]?.kind ?? "jet";

export const SHIP_COLORS: readonly ShipColorway[] = [
  {
    id: "arctic",
    name: CRAZY ? "Fang" : "SWAT",
    trim: CRAZY ? ["#1c2a38", "#f1ecdf", "#e2441c", "#19b3a6"] : ["#24272c", "#d3141b", "#2440d8", "#f0b41c"],
    glow: "#9df0ff",
    pal: ALLY,
  },
  {
    id: "ember",
    name: "Ember",
    trim: ["#2a2522", "#ff6a14", "#ffc02e", "#f4ead6"],
    glow: "#ffb45c",
    pal: {
      light: "#fff4e6",
      base: "#ff9d63",
      dark: "#b4482f",
      deep: "#47161c",
      rim: "#ffd08a",
      accent: "#ffe04a",
      accentHot: "#fff6c0",
      metalLight: "#b08a92",
      metalDark: "#2a1a22",
      glassTop: "#fff4dc",
      glassMid: "#ffb347",
      glassBot: "#7a2f12",
    },
  },
  {
    id: "venom",
    name: "Venom",
    trim: ["#1f2822", "#58d63a", "#12805e", "#e6e23a"],
    glow: "#c9ff7a",
    pal: {
      light: "#f2ffe4",
      base: "#79e06a",
      dark: "#2f7d3e",
      deep: "#0f3220",
      rim: "#c9ff8a",
      accent: "#f2ff5a",
      accentHot: "#fbffc4",
      metalLight: "#8ca690",
      metalDark: "#182a22",
      glassTop: "#efffe0",
      glassMid: "#6ada74",
      glassBot: "#1a5a2e",
    },
  },
  {
    id: "royal",
    name: "Royal",
    trim: ["#26222e", "#a23cf0", "#ff4fb4", "#e8c24a"],
    glow: "#e3b8ff",
    pal: {
      light: "#f7ecff",
      base: "#b78cff",
      dark: "#5b3aab",
      deep: "#231348",
      rim: "#e3b8ff",
      accent: "#ff6ad5",
      accentHot: "#ffd6f2",
      metalLight: "#a394c0",
      metalDark: "#221a36",
      glassTop: "#ffe9ff",
      glassMid: "#c26aff",
      glassBot: "#4a1472",
    },
  },
  {
    id: "razor",
    name: "Razor",
    trim: ["#4a5058", "#d3141b", "#15181d", "#f0b41c"],
    glow: "#9fe4ff",
    pal: {
      light: "#e4ecff",
      base: "#8294bb",
      dark: "#333e64",
      deep: "#0e1328",
      rim: "#8fd8ff",
      accent: "#ff5a2a",
      accentHot: "#ffd0b0",
      metalLight: "#9fadcb",
      metalDark: "#1a2136",
      glassTop: "#e2fbff",
      glassMid: "#4fb3dd",
      glassBot: "#0d4a6a",
    },
  },
  {
    id: "onyx",
    name: "Onyx",
    trim: ["#17181b", "#ffb21e", "#8a93a3", "#ffb21e"],
    glow: "#ffb648",
    pal: {
      light: "#a9b3d2",
      base: "#4d587c",
      dark: "#1e2540",
      deep: "#080b17",
      rim: "#ffcf7a",
      accent: "#ffb648",
      accentHot: "#ffe8b8",
      metalLight: "#8d99ba",
      metalDark: "#0d1222",
      glassTop: "#ffe9c4",
      glassMid: "#ff9a3c",
      glassBot: "#5a2a10",
    },
  },
  // From here on: boats, jet skis and motorbikes only.
  { id: "inferno", name: "Inferno", trim: ["#120d0d", "#e02a0c", "#ff8a12", "#ffd23c"], glow: "#ffb04a", art: 1, pal: ALLY },
  { id: "tiger", name: "Tiger", trim: ["#14100d", "#ff8218", "#d9480c", "#fff0d8"], glow: "#ffc06a", art: 2, pal: ALLY },
  { id: "koi", name: "Koi", trim: ["#f3efe6", "#e8390f", "#ff7a1a", "#16171b"], glow: "#ffd9c0", art: 3, pal: ALLY },
  { id: "tidal", name: "Tidal", trim: ["#0b2a4a", "#0f5f9c", "#17a3b8", "#eef6f4"], glow: "#7fe6ff", art: 4, pal: ALLY },
  { id: "neon", name: "Neon", trim: ["#0c0b18", "#19e6ff", "#ff2bb0", "#b6ff3a"], glow: "#5af0ff", art: 5, pal: ALLY },
  { id: "rally", name: "Rally", trim: ["#f2f3f1", "#d31424", "#1a49c9", "#15171c"], glow: "#ffffff", art: 6, pal: ALLY },
  { id: "dazzle", name: "Dazzle", trim: ["#eceee9", "#2b7fc4", "#f2b41c", "#14171c"], glow: "#a8dcff", art: 7, pal: ALLY },
  { id: "gold", name: "Liquid Gold", trim: ["#121110", "#f0a81c", "#ffd766", "#fff2c0"], glow: "#ffdf8a", art: 8, pal: ALLY },
  {
    id: "frost",
    name: "Frost",
    team: true,
    trim: ["#c9d6e4", "#1668f0", "#0b2c78", "#8fd2ff"],
    glow: "#9fdcff",
    pal: ALLY,
  },
];

/** How many of them the menu offers. */
export const PAINTS = SHIP_COLORS.filter((c) => !c.team).length;

/** Paint a craft may wear. The artwork of the water fleet does not fit a jet, which then flies in its first one. */
export const skinFor = (jet: number, color: number): number => {
  const i = clampIndex(color, SHIP_COLORS.length);
  return craftKind(jet) === "jet" && SHIP_COLORS[i].art ? 0 : i;
};

function colorwayFor(color: number): ShipColorway {
  return SHIP_COLORS[clampIndex(color, SHIP_COLORS.length)];
}

function clampIndex(value: number, length: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(length - 1, Math.max(0, Math.round(value)));
}

/** Accent glow for the chosen livery (lamps, bullets, charge aura). */
export function shipGlow(color: number): string {
  return colorwayFor(color).glow;
}

export interface ShipArt {
  x: number;
  y: number;
  time: number;
  tilt?: number;
  scale?: number;
  thrust?: number;
  alpha?: number;
  weapon?: number;
  /** 0 = VX-9 Vector, 1 = KF-3 Kestrel, 2 = AW-4 Talon. */
  jet?: number;
  /** Index into SHIP_COLORS. */
  color?: number;
}

/* ---- shared airframe hardware ---- */

const ORDNANCE: Pal = {
  light: "#ffffff",
  base: "#d3dcee",
  dark: "#8590ac",
  deep: "#3a425e",
  rim: "#ffffff",
  accent: "#ff5a3a",
  accentHot: "#ffd0c0",
  metalLight: "#aab6d0",
  metalDark: "#20263a",
  glassTop: "#ffffff",
  glassMid: "#cfe4ff",
  glassBot: "#9ab0d8",
};

const INTAKE_PAL: Pal = {
  light: "#5a6588",
  base: "#2c3552",
  dark: "#151a2b",
  deep: "#0a0d18",
  rim: "#8aa0d4",
  accent: "#ff5a3a",
  accentHot: "#ffd0c0",
  metalLight: "#68738f",
  metalDark: "#151a2b",
  glassTop: "#fff",
  glassMid: "#7f93c4",
  glassBot: "#2c3552",
};

function radomeOf(pal: Pal): Pal {
  return { ...pal, light: "#e3ecff", base: pal.metalLight, dark: pal.dark, deep: pal.deep, rim: "#ffffff" };
}

function nozzleOf(pal: Pal): Pal {
  return { ...pal, light: pal.metalLight, base: "#5c6a94", dark: pal.metalDark, deep: "#0e1320", rim: pal.rim };
}

/** A pylon-mounted air-to-air missile seen from above, nose pointing up. */
function hardpointMissile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  len: number,
  ang: number,
  tip: string,
  time = 0,
): void {
  const w = Math.max(2.05, len * 0.104);
  const nose = -len * 0.56;
  const tail = len * 0.5;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);

  // Pylon / launch rail under the body.
  drawHull(
    ctx,
    [[-2.5, -len * 0.06], [2.5, -len * 0.06], [2.9, len * 0.32], [-2.9, len * 0.32]],
    { ...ORDNANCE, light: "#8d9ab8", base: "#4a5674", dark: "#242c42", deep: "#0e1220", rim: "#9fb0d0" },
    { detail: false, rimWidth: 0.7, edgeWidth: 0.85 },
  );

  // Tail fins.
  for (const sx of [-1, 1]) {
    drawHull(
      ctx,
      [[sx * w * 0.8, tail - len * 0.22], [sx * w * 2.5, tail], [sx * w * 0.8, tail], [sx * w * 0.5, tail - len * 0.08]],
      { ...ORDNANCE, light: "#e6eeff", base: "#93a0bd", dark: "#5b6684", deep: "#2a3148" },
      { detail: false, rimWidth: 0.6, edgeWidth: 0.75 },
    );
  }

  // Mid-body strakes.
  for (const sx of [-1, 1]) {
    drawHull(
      ctx,
      [[sx * w, tail - len * 0.46], [sx * w * 1.95, tail - len * 0.34], [sx * w, tail - len * 0.24]],
      { ...ORDNANCE, light: "#d5e0f6", base: "#7f8ca9", dark: "#4e5876", deep: "#232a40" },
      { detail: false, rimWidth: 0.5, edgeWidth: 0.65 },
    );
  }

  // Motor body.
  drawHull(
    ctx,
    [[0, nose], [w, nose + len * 0.2], [w, tail], [-w, tail], [-w, nose + len * 0.2]],
    ORDNANCE,
    { rimWidth: 1.05, edgeWidth: 0.95, spec: true },
  );

  // Warhead seeker cone in the livery accent.
  drawHull(ctx, [[0, nose], [w, nose + len * 0.2], [-w, nose + len * 0.2]], { ...ORDNANCE, light: "#fff3ee", base: tip, dark: tip, deep: tip, rim: "#ffffff" }, {
    detail: false,
    rimWidth: 0.75,
    edgeWidth: 0.8,
  });

  // Identification band.
  stripe(ctx, [[-w, nose + len * 0.27], [w, nose + len * 0.27], [w, nose + len * 0.35], [-w, nose + len * 0.35]], "#ffffff", tip);

  // Seeker eye: blinks while the missile is awake on the rail.
  const blink = 0.5 + 0.5 * Math.sin(time * 7 + x * 0.13 + y * 0.07);
  glow(ctx, 0, nose + len * 0.1, 6 + blink * 3, tip, 0.3 + blink * 0.3);
  ctx.beginPath();
  ctx.arc(0, nose + len * 0.1, 1.1 + blink * 0.5, 0, TAU);
  ctx.fillStyle = "#ffffff";
  ctx.fill();

  ctx.restore();
}

/** Thin nose probe. */
function pitot(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, pal: Pal): void {
  ctx.save();
  ctx.strokeStyle = pal.metalLight;
  ctx.lineWidth = 1.5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - len);
  ctx.stroke();
  ctx.strokeStyle = "rgba(8,12,24,0.55)";
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(x + 0.8, y);
  ctx.lineTo(x + 0.8, y - len);
  ctx.stroke();
  ctx.restore();
}

/** Pilot silhouette hinted under the canopy glass. */
function pilotHint(ctx: CanvasRenderingContext2D, y: number, rx: number, ry: number): void {
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, y, rx, ry, 0, 0, TAU);
  ctx.fillStyle = "rgba(8,14,28,0.55)";
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-rx * 0.25, y - ry * 0.3, rx * 0.4, ry * 0.34, -0.4, 0, TAU);
  ctx.fillStyle = "rgba(255,255,255,0.4)";
  ctx.fill();
  ctx.restore();
}

function intakePair(
  ctx: CanvasRenderingContext2D,
  x0: number,
  x1: number,
  yTop: number,
  yBot: number,
): void {
  for (const sx of [-1, 1]) {
    const a = sx < 0 ? x0 : -x0;
    const b = sx < 0 ? x1 : -x1;
    drawHull(ctx, [[a, yTop], [b, yTop], [b + sx * 0.8, yBot], [a + sx * 1.2, yBot]], INTAKE_PAL, {
      detail: false,
      rimWidth: 0.95,
      edgeWidth: 1,
    });
  }
}

/**
 * F-9 Vector — twin-engine, twin-tail air-superiority fighter.
 * Six live hardpoints: two under each wing plus a wingtip rail on each side.
 */
function jetVector(
  ctx: CanvasRenderingContext2D,
  time: number,
  thrust: number,
  weapon: number,
  pal: Pal,
  glow: string,
): void {
  const fuel = 28 + thrust * 28;
  pbrFlame(ctx, -7.4, 40.6, fuel, 5.8, 1, time * 31 + 0.4);
  pbrFlame(ctx, 7.4, 40.6, fuel, 5.8, 1, time * 35);
  pbrFlame(ctx, -7.4, 40.6, fuel * 0.55, 2.6, 1, time * 43 + 1);
  pbrFlame(ctx, 7.4, 40.6, fuel * 0.55, 2.6, 1, time * 41 + 2);

  // All-moving horizontal stabilators (shadowed left, lit right).
  const stab: Pt[] = [[-9.4, 29.6], [-22.8, 37.4], [-24.6, 41.2], [-11.2, 39]];
  drawHull(ctx, stab, { ...pal, light: pal.dark, base: pal.dark }, { rimWidth: 1.4 });
  drawHull(ctx, mirror(stab), pal, { rimWidth: 1.4 });

  // Canted twin tails, seen edge-on from above.
  const fin: Pt[] = [[-7.4, 16.4], [-11.8, 32.6], [-15, 35.6], [-9.8, 18.6]];
  drawHull(ctx, fin, { ...pal, light: pal.dark, base: pal.dark }, { detail: false, rimWidth: 1.2 });
  drawHull(ctx, mirror(fin), pal, { detail: false, rimWidth: 1.2 });
  for (const sx of [-1, 1]) {
    stripe(
      ctx,
      sx < 0
        ? [[-11.6, 31.6], [-14.4, 34.4], [-15, 35.6], [-12.2, 32.8]]
        : [[11.6, 31.6], [14.4, 34.4], [15, 35.6], [12.2, 32.8]],
      pal.accentHot,
      pal.accent,
    );
  }

  // Swept wings with a dog-tooth leading edge and clipped tips.
  const wing: Pt[] = [[-7.8, -8.6], [-19.6, 5.2], [-23.2, 4.2], [-36.2, 15.4], [-37.8, 21.8], [-11.6, 27.4], [-8.6, 10.4]];
  drawHull(ctx, wing, pal, { rimWidth: 2 });
  drawHull(ctx, mirror(wing), { ...pal, light: pal.base, base: pal.base }, { rimWidth: 1.2, rimAlpha: 0.35, spec: false });
  for (const sx of [-1, 1]) {
    stripe(
      ctx,
      sx < 0
        ? [[-33.8, 14.6], [-36.6, 16.1], [-37.8, 21.8], [-35.4, 22.3]]
        : [[33.8, 14.6], [36.6, 16.1], [37.8, 21.8], [35.4, 22.3]],
      pal.accentHot,
      pal.accent,
    );
    seam(ctx, sx < 0 ? [[-10.4, 12], [-24, 18.4], [-33.2, 21]] : [[10.4, 12], [24, 18.4], [33.2, 21]], 0.5, 1.15);
    seam(ctx, sx < 0 ? [[-22.2, 5.4], [-23.8, 12.4]] : [[22.2, 5.4], [23.8, 12.4]], 0.5, 1.1);
  }

  // Leading-edge root extensions.
  const lerx: Pt[] = [[-6.2, -25.8], [-13, -5.8], [-9.4, -1.6], [-6.2, -10.6]];
  drawHull(ctx, lerx, { ...pal, light: pal.light, base: pal.base }, { rimWidth: 1.5 });
  drawHull(ctx, mirror(lerx), { ...pal, light: pal.base, base: pal.base }, { rimWidth: 1, rimAlpha: 0.4 });

  // Engine intakes under the strakes.
  intakePair(ctx, 6.8, 10.4, -8.4, 5);

  // Fuselage.
  const fuse: Pt[] = [
    [0, -50], [-3.2, -41], [-5.2, -30], [-6.4, -18], [-7.6, -6], [-8.6, 8], [-8.8, 20], [-8.2, 29],
    [-6.8, 35.4], [-3.4, 38.2], [0, 38.6], [3.4, 38.2], [6.8, 35.4], [8.2, 29], [8.8, 20], [8.6, 8],
    [7.6, -6], [6.4, -18], [5.2, -30], [3.2, -41],
  ];
  drawHull(ctx, fuse, pal, { rimWidth: 2.4, edgeWidth: 1.4 });

  // Radome and nose probe.
  drawHull(ctx, [[0, -50], [-3.2, -41], [-2.2, -36.8], [0, -35.8], [2.2, -36.8], [3.2, -41]], radomeOf(pal), {
    detail: false,
    rimWidth: 1.2,
    edgeWidth: 1.05,
  });
  pitot(ctx, 0, -50, 10, pal);

  // Panel lines.
  seam(ctx, [[-6.4, -18], [-6.2, 6], [-6.8, 26]]);
  seam(ctx, [[6.4, -18], [6.2, 6], [6.8, 26]]);
  seam(ctx, [[-8.8, 14], [-12.6, 22]]);
  seam(ctx, [[8.8, 14], [12.6, 22]]);
  seam(ctx, [[-3.4, 31.4], [3.4, 31.4]]);

  // Realism pass: dielectric nose band, intake lips, hatches, formation strips.
  seam(ctx, [[-4.4, -36], [0, -34.6], [4.4, -36]], 0.5, 1.05);
  for (const sx of [-1, 1]) {
    stripe(ctx, [[sx * 7.6, -6.6], [sx * 9.8, -6.6], [sx * 9.9, -4.4], [sx * 7.7, -4.4]], pal.light, pal.metalLight);
    seam(ctx, [[sx * 18.6, 8.4], [sx * 26.6, 13], [sx * 27.4, 16.2], [sx * 20.4, 12.6], [sx * 18.6, 8.4]], 0.45, 1);
    stripe(ctx, [[sx * 14.6, 9.4], [sx * 17.4, 10.8], [sx * 16.9, 12.2], [sx * 14.2, 10.8]], pal.accentHot, pal.accent);
    seam(ctx, [[sx * 10.4, 27.4], [sx * 12.4, 31], [sx * 11.4, 33.8]], 0.45, 1);
  }
  // Refuel probe, canopy frames, airbrake panels.
  seam(ctx, [[4.4, -29.4], [7.6, -36.4]], 0.6, 1.3);
  lamp(ctx, 7.6, -36.8, 1.1, glow);
  seam(ctx, [[-4, -25.4], [0, -26.6], [4, -25.4]], 0.5, 1);
  seam(ctx, [[-4.2, -17.6], [0, -18.6], [4.2, -17.6]], 0.5, 1);
  seam(ctx, [[-6.6, 27], [0, 28.6], [6.6, 27]], 0.45, 1.05);

  // Bubble canopy with a pilot hint.
  drawGlass(
    ctx,
    [[0, -35.6], [-3.6, -27.6], [-4.2, -18.6], [-2.6, -11.4], [0, -9.4], [2.6, -11.4], [4.2, -18.6], [3.6, -27.6]],
    pal,
    1.5,
  );
  pilotHint(ctx, -19.4, 2.4, 3.2);
  seam(ctx, [[0, -34.4], [0, -10.8]], 0.6, 1.05);

  // Wing-root cannon breeches (MK II+).
  if (weapon >= 2) {
    cannonPod(ctx, -1, -2, 13, pal, glow);
    cannonPod(ctx, 1, -2, 13, pal, glow);
  }

  // Twin engine nozzles.
  for (const sx of [-1, 1]) nozzle(ctx, sx * 7.4, 33.2, 3.7, 8.6, nozzleOf(pal), glow);

  // Ordnance: two under each wing, plus wingtip rails.
  hardpointMissile(ctx, -21.8, 9.4, 26, -0.05, pal.accent, time);
  hardpointMissile(ctx, 21.8, 9.4, 26, 0.05, pal.accent, time);
  hardpointMissile(ctx, -30.2, 15.2, 24, -0.09, pal.accent, time);
  hardpointMissile(ctx, 30.2, 15.2, 24, 0.09, pal.accent, time);
  hardpointMissile(ctx, -36.2, 19.2, 19, -0.12, pal.accent, time);
  hardpointMissile(ctx, 36.2, 19.2, 19, 0.12, pal.accent, time);

  // Navigation lamps.
  lamp(ctx, -36.6, 22.4, 1.6, glow);
  lamp(ctx, 36.6, 22.4, 1.6, glow);
  lamp(ctx, -13.2, 35.2, 1.3, glow);
  lamp(ctx, 13.2, 35.2, 1.3, glow);

  // MK III nose rail gun.
  if (weapon >= 3) railGun(ctx, -40, pal, glow);
}

/**
 * KF-3 Kestrel — forward-swept interceptor with canards and a single
 * centreline afterburner. Six missiles ride the wings and tips.
 */
function jetKestrel(
  ctx: CanvasRenderingContext2D,
  time: number,
  thrust: number,
  weapon: number,
  pal: Pal,
  glow: string,
): void {
  // Centreline afterburner.
  pbrFlame(ctx, 0, 43.2, 34 + thrust * 30, 6.6, 1, time * 34);
  pbrFlame(ctx, 0, 43.2, 21 + thrust * 17, 3.2, 1, time * 45 + 1);

  // V-tail fins.
  const fin: Pt[] = [[-5.2, 21], [-8.8, 35.4], [-12.2, 37.4], [-8, 23]];
  drawHull(ctx, fin, { ...pal, light: pal.dark, base: pal.dark }, { detail: false, rimWidth: 1.2 });
  drawHull(ctx, mirror(fin), pal, { detail: false, rimWidth: 1.2 });

  // Forward-swept wings.
  const wing: Pt[] = [[-6.6, -3], [-27.4, -19.6], [-32, -15.2], [-29.6, -6.4], [-9.4, 15.8], [-7.6, 8]];
  drawHull(ctx, wing, pal, { rimWidth: 2 });
  drawHull(ctx, mirror(wing), { ...pal, light: pal.base, base: pal.base }, { rimWidth: 1.2, rimAlpha: 0.35, spec: false });
  for (const sx of [-1, 1]) {
    stripe(
      ctx,
      sx < 0
        ? [[-29.2, -17.6], [-32, -15.2], [-29.6, -6.4], [-27.2, -8]]
        : [[29.2, -17.6], [32, -15.2], [29.6, -6.4], [27.2, -8]],
      pal.accentHot,
      pal.accent,
    );
    seam(ctx, sx < 0 ? [[-9.4, 5], [-20, -4.6], [-27.4, -10.4]] : [[9.4, 5], [20, -4.6], [27.4, -10.4]], 0.5, 1.15);
    seam(ctx, sx < 0 ? [[-17, -1.8], [-22.4, -11]] : [[17, -1.8], [22.4, -11]], 0.5, 1.05);
  }

  // Canards.
  const canard: Pt[] = [[-5.2, -28], [-16.8, -23.4], [-16.2, -18], [-5.8, -20.4]];
  drawHull(ctx, canard, { ...pal, light: pal.light, base: pal.base }, { rimWidth: 1.4 });
  drawHull(ctx, mirror(canard), { ...pal, light: pal.base, base: pal.base }, { detail: false, rimWidth: 1, rimAlpha: 0.4 });

  // Intakes.
  intakePair(ctx, 5.8, 8.8, -10.4, 2.4);

  // Slender fuselage.
  const fuse: Pt[] = [
    [0, -53], [-2.6, -44], [-4.6, -32], [-6, -20], [-7, -6], [-7.8, 8], [-8, 22], [-7.2, 33], [-5.4, 39.4],
    [-2.6, 42.2], [0, 42.8], [2.6, 42.2], [5.4, 39.4], [7.2, 33], [8, 22], [7.8, 8], [7, -6], [6, -20],
    [4.6, -32], [2.6, -44],
  ];
  drawHull(ctx, fuse, pal, { rimWidth: 2.3, edgeWidth: 1.35 });

  drawHull(ctx, [[0, -53], [-2.6, -44], [-1.8, -39.8], [0, -38.8], [1.8, -39.8], [2.6, -44]], radomeOf(pal), {
    detail: false,
    rimWidth: 1.2,
    edgeWidth: 1.05,
  });
  pitot(ctx, 0, -53, 10, pal);

  seam(ctx, [[-5.6, -20], [-5.2, 4], [-5.8, 24]]);
  seam(ctx, [[5.6, -20], [5.2, 4], [5.8, 24]]);
  seam(ctx, [[-6.6, 26], [6.6, 26]]);

  // Realism pass: IRST sensor ball, refuel probe, intake lips, hatches.
  drawHull(
    ctx,
    [[0, -45.6], [-1.9, -43.6], [0, -41.6], [1.9, -43.6]],
    { ...pal, base: "#1b2238", light: "#3d4967", dark: "#0d1220", deep: "#070a12", rim: pal.rim },
    { detail: false, rimWidth: 0.7, edgeWidth: 0.9 },
  );
  lamp(ctx, 0, -43.6, 1.0, glow);
  seam(ctx, [[3.8, -33], [7, -38.6]], 0.6, 1.2);
  for (const sx of [-1, 1]) {
    stripe(ctx, [[sx * 5.8, -9.8], [sx * 8.1, -9.6], [sx * 8.3, -7.6], [sx * 6, -7.6]], pal.light, pal.metalLight);
    seam(ctx, [[sx * 12.6, -3], [sx * 21, -8.6], [sx * 26.6, -12.2]], 0.45, 1.05);
    seam(ctx, [[sx * 14, 10.4], [sx * 21.4, 13.4], [sx * 23.6, 8.8], [sx * 15.4, 5]], 0.45, 1);
    stripe(ctx, [[sx * 21.4, -11.6], [sx * 23.4, -13], [sx * 22.6, -14.4], [sx * 20.6, -13]], pal.accentHot, pal.accent);
    seam(ctx, [[sx * 5.2, 35.4], [sx * 3.8, 39.4]], 0.45, 1);
  }
  seam(ctx, [[-3.4, -26.6], [0, -27.6], [3.4, -26.6]], 0.5, 1);

  // Canopy.
  drawGlass(
    ctx,
    [[0, -37.6], [-3.6, -29.6], [-4, -20.4], [-2.4, -12.6], [0, -10.6], [2.4, -12.6], [4, -20.4], [3.6, -29.6]],
    pal,
    1.5,
  );
  pilotHint(ctx, -21.4, 2.3, 3);
  seam(ctx, [[0, -36.4], [0, -11.8]], 0.6, 1.05);

  if (weapon >= 2) {
    cannonPod(ctx, -1, -4, 12, pal, glow);
    cannonPod(ctx, 1, -4, 12, pal, glow);
    cannonPod(ctx, -1, 7, 8, pal, glow);
    cannonPod(ctx, 1, 7, 8, pal, glow);
  }

  // Single big afterburner nozzle.
  nozzle(ctx, 0, 33.2, 5.6, 9.6, nozzleOf(pal), glow);

  // Ordnance.
  hardpointMissile(ctx, -17.6, -9.4, 25, -0.04, pal.accent, time);
  hardpointMissile(ctx, 17.6, -9.4, 25, 0.04, pal.accent, time);
  hardpointMissile(ctx, -25.6, -13.6, 23, -0.07, pal.accent, time);
  hardpointMissile(ctx, 25.6, -13.6, 23, 0.07, pal.accent, time);
  hardpointMissile(ctx, -30.2, -9.4, 18, -0.1, pal.accent, time);
  hardpointMissile(ctx, 30.2, -9.4, 18, 0.1, pal.accent, time);

  lamp(ctx, -30.6, -5.4, 1.5, glow);
  lamp(ctx, 30.6, -5.4, 1.5, glow);
  lamp(ctx, 0, -46.4, 1.4, glow);

  if (weapon >= 3) railGun(ctx, -43, pal, glow);
}

/**
 * AW-4 Talon — lambda-wing stealth striker with twin 2D nozzles.
 * Missiles hang on two outboard rails per wing and on the wingtips.
 */
function jetTalon(
  ctx: CanvasRenderingContext2D,
  time: number,
  thrust: number,
  weapon: number,
  pal: Pal,
  glow: string,
): void {
  const fuel = 28 + thrust * 28;
  pbrFlame(ctx, -6.8, 39.6, fuel, 5.4, 1, time * 31 + 0.7);
  pbrFlame(ctx, 6.8, 39.6, fuel, 5.4, 1, time * 37);

  // Canted V-tails.
  const fin: Pt[] = [[-7.4, 22], [-10.8, 34.6], [-14.2, 36.4], [-10.4, 23.6]];
  drawHull(ctx, fin, { ...pal, light: pal.dark, base: pal.dark }, { detail: false, rimWidth: 1.2 });
  drawHull(ctx, mirror(fin), pal, { detail: false, rimWidth: 1.2 });

  // Lambda planform.
  const left: Pt[] = [
    [0, -48], [-2.8, -41], [-6, -28], [-9.4, -9], [-24, -2], [-38.6, 10.6], [-37.4, 19.8], [-23, 26.6],
    [-12.6, 24.8], [-11.4, 35.4], [-5, 39.8], [0, 39.2],
  ];
  const right: Pt[] = left.slice(1, -1).reverse().map(([x, y]) => [-x, y] as Pt);
  drawHull(ctx, [...left, ...right], pal, { rimWidth: 2.3, edgeWidth: 1.35 });

  // Spine highlight.
  drawHull(
    ctx,
    [[0, -48], [-3.4, -36], [-5.2, -18], [-5.8, 2], [-5.4, 20], [-3.8, 34], [0, 36.4], [3.8, 34], [5.4, 20], [5.8, 2], [5.2, -18], [3.4, -36]],
    { ...pal, light: pal.light, base: pal.base, dark: pal.dark },
    { rimWidth: 1.6, edgeWidth: 1.1 },
  );

  for (const sx of [-1, 1]) {
    stripe(
      ctx,
      sx < 0
        ? [[-34.6, 11.6], [-37.4, 12.6], [-37.4, 19.8], [-34.8, 20.6]]
        : [[34.6, 11.6], [37.4, 12.6], [37.4, 19.8], [34.8, 20.6]],
      pal.accentHot,
      pal.accent,
    );
    seam(ctx, sx < 0 ? [[-11.4, 12], [-25, 18.4], [-35.6, 17.2]] : [[11.4, 12], [25, 18.4], [35.6, 17.2]], 0.5, 1.15);
    seam(ctx, sx < 0 ? [[-20.4, 1.4], [-27.4, 10.2]] : [[20.4, 1.4], [27.4, 10.2]], 0.5, 1.05);
  }

  intakePair(ctx, 6.4, 9, -9.6, 5.4);

  drawHull(ctx, [[0, -48], [-2.8, -41], [-2, -37], [0, -36], [2, -37], [2.8, -41]], radomeOf(pal), {
    detail: false,
    rimWidth: 1.2,
    edgeWidth: 1.05,
  });
  pitot(ctx, 0, -48, 10, pal);

  seam(ctx, [[-5.8, -18], [-5.4, 4], [-5.8, 26]]);
  seam(ctx, [[5.8, -18], [5.4, 4], [5.8, 26]]);
  seam(ctx, [[-3.2, 33], [3.2, 33]]);

  // Realism pass: sawtooth dielectric panels, weapons-bay doors, strips.
  for (const sx of [-1, 1]) {
    seam(
      ctx,
      [[sx * 13.6, -10.6], [sx * 18.4, -8.2], [sx * 20, -4], [sx * 24.6, -0.6], [sx * 27.6, 5.2], [sx * 30.4, 11]],
      0.45,
      1.05,
    );
    seam(ctx, [[sx * 16.4, 0.8], [sx * 22.4, 4.6], [sx * 24, 2], [sx * 18.2, -2], [sx * 16.4, 0.8]], 0.45, 1);
    seam(ctx, [[sx * 8.4, 16.4], [sx * 9.6, 21.6], [sx * 11.8, 23.4]], 0.45, 1);
    stripe(ctx, [[sx * 25.4, 1.2], [sx * 30, 3.6], [sx * 29.4, 5], [sx * 24.8, 2.6]], pal.accentHot, pal.accent);
  }
  seam(ctx, [[-5.6, -6.4], [0, -8.2], [5.6, -6.4]], 0.5, 1);
  seam(ctx, [[-4.8, 13], [0, 14.4], [4.8, 13]], 0.5, 1);

  drawGlass(
    ctx,
    [[0, -34.6], [-3.3, -26.6], [-3.7, -18], [-2.3, -11], [0, -9.2], [2.3, -11], [3.7, -18], [3.3, -26.6]],
    pal,
    1.5,
  );
  pilotHint(ctx, -18.8, 2.2, 3);
  seam(ctx, [[0, -33.4], [0, -10.6]], 0.6, 1.05);

  if (weapon >= 2) {
    cannonPod(ctx, -1, -2, 12, pal, glow);
    cannonPod(ctx, 1, -2, 12, pal, glow);
  }

  // Twin 2D nozzles.
  for (const sx of [-1, 1]) nozzle(ctx, sx * 6.8, 33.8, 3.4, 8.2, nozzleOf(pal), glow);

  // Ordnance.
  hardpointMissile(ctx, -19.6, 4.4, 24, -0.05, pal.accent, time);
  hardpointMissile(ctx, 19.6, 4.4, 24, 0.05, pal.accent, time);
  hardpointMissile(ctx, -28.6, 10.2, 22, -0.08, pal.accent, time);
  hardpointMissile(ctx, 28.6, 10.2, 22, 0.08, pal.accent, time);
  hardpointMissile(ctx, -36.2, 15, 17, -0.11, pal.accent, time);
  hardpointMissile(ctx, 36.2, 15, 17, 0.11, pal.accent, time);

  lamp(ctx, -36.8, 20, 1.6, glow);
  lamp(ctx, 36.8, 20, 1.6, glow);
  lamp(ctx, -11.2, 34.8, 1.3, glow);
  lamp(ctx, 11.2, 34.8, 1.3, glow);

  if (weapon >= 3) railGun(ctx, -38, pal, glow);
}

/**
 * F-16 Viper — single-engine multirole fighter: blended wing-body, long bubble
 * canopy, chin intake lips, one tall fin, ventral fins, a cropped-delta wing
 * with wingtip launch rails and four underwing missiles.
 */
function jetViper(
  ctx: CanvasRenderingContext2D,
  time: number,
  thrust: number,
  weapon: number,
  pal: Pal,
  glowColor: string,
): void {
  const fuel = 32 + thrust * 32;
  pbrFlame(ctx, 0, 43.4, fuel, 6.6, 1, time * 33);
  pbrFlame(ctx, 0, 43.4, fuel * 0.62, 3.2, 1, time * 44 + 1);

  // Ventral fins beside the nozzle.
  for (const sx of [-1, 1]) {
    drawHull(
      ctx,
      sx < 0
        ? [[-6.4, 29.6], [-11, 36.6], [-8.6, 38.6], [-5.4, 32.4]]
        : [[6.4, 29.6], [11, 36.6], [8.6, 38.6], [5.4, 32.4]],
      { ...pal, light: sx < 0 ? pal.light : pal.base, base: sx < 0 ? pal.base : pal.dark },
      { detail: false, rimWidth: 1.1, rimAlpha: sx < 0 ? 1 : 0.4, edgeWidth: 1.15 },
    );
  }

  // Horizontal stabilators.
  const stab: Pt[] = [[-8.8, 28.6], [-22.2, 36.4], [-23.8, 40.6], [-10.4, 38.8]];
  drawHull(ctx, stab, { ...pal, light: pal.dark, base: pal.dark }, { rimWidth: 1.4 });
  drawHull(ctx, mirror(stab), pal, { rimWidth: 1.4 });

  // The single tall fin, seen along the centreline.
  const finHalf: Pt[] = [[0, 22], [1.5, 31.6], [3.6, 41], [0.5, 42.8], [0.2, 33.6]];
  drawHull(ctx, mirror(finHalf), { ...pal, light: pal.dark, base: pal.dark }, { detail: false, rimWidth: 1.1 });
  drawHull(ctx, finHalf, pal, { detail: false, rimWidth: 1.3 });
  stripe(ctx, [[-3.1, 39.2], [3.1, 39.2], [2.2, 42.4], [-2.2, 42.4]], pal.accentHot, pal.accent);

  // Cropped-delta wings with wingtip launch rails.
  const wing: Pt[] = [[-7.2, -12], [-34.2, 11], [-35, 18.4], [-26, 23], [-13, 27.4], [-8.2, 22], [-7.6, 6]];
  drawHull(ctx, wing, pal, { rimWidth: 2 });
  drawHull(ctx, mirror(wing), { ...pal, light: pal.base, base: pal.base }, { rimWidth: 1.2, rimAlpha: 0.35, spec: false });
  for (const sx of [-1, 1]) {
    drawHull(
      ctx,
      [[sx * 34.4, 9.4], [sx * 36.6, 10.6], [sx * 36.6, 25.6], [sx * 34.6, 25]],
      { ...pal, base: pal.metalLight, light: "#e3ecff", dark: pal.metalDark, deep: pal.deep },
      { detail: false, rimWidth: 1, edgeWidth: 1.05 },
    );
    stripe(ctx, [[sx * 15.6, 13.6], [sx * 20.4, 12.2], [sx * 20.8, 14.6], [sx * 16, 16]], pal.accentHot, pal.accent);
    stripe(ctx, [[sx * 26.4, 18.2], [sx * 30.2, 16.4], [sx * 30.6, 18.8], [sx * 26.8, 20.6]], pal.accentHot, pal.accent);
    seam(ctx, [[sx * 10.4, -4], [sx * 18, 5.6], [sx * 27, 15.4]], 0.45, 1.05);
    seam(ctx, [[sx * 13.4, 20.6], [sx * 22, 19], [sx * 30.4, 15.2]], 0.45, 1.05);
    seam(ctx, [[sx * 34.6, 11.6], [sx * 34.8, 20.4]], 0.4, 0.95);
  }

  // Leading-edge root extensions, blended into the fuselage.
  const lerx: Pt[] = [[-6.2, -32], [-12.6, -6], [-9.2, -2.2], [-6, -12]];
  drawHull(ctx, lerx, { ...pal, light: pal.light, base: pal.base }, { rimWidth: 1.5 });
  drawHull(ctx, mirror(lerx), { ...pal, light: pal.base, base: pal.base }, { rimWidth: 1, rimAlpha: 0.4 });
  // Port-side cannon port.
  drawHull(
    ctx,
    [[-12.4, -13], [-10.3, -12.8], [-10.5, -10.2], [-12.6, -10.4]],
    { ...pal, light: "#3a4664", base: "#1a2130", dark: "#0b0f1a", deep: "#05070d", rim: pal.rim },
    { detail: false, rimWidth: 0.5, edgeWidth: 0.9 },
  );

  // Chin intake lips under the cockpit.
  drawHull(
    ctx,
    [[0, -20.6], [-8.6, -15.4], [-10.8, -3], [0, 3.4], [10.8, -3], [8.6, -15.4]],
    { ...pal, light: "#4a5674", base: "#222b42", dark: "#111828", deep: "#070a12", rim: pal.rim },
    { detail: false, rimWidth: 1.2, edgeWidth: 1.3 },
  );

  // Svelte single-engine fuselage.
  drawHull(
    ctx,
    [[0, -54], [-3.2, -46], [-5.8, -34], [-7.6, -18], [-8.6, -2], [-8.4, 12], [-7.6, 26], [-5.6, 33.4], [0, 35.4], [5.6, 33.4], [7.6, 26], [8.4, 12], [8.6, -2], [7.6, -18], [5.8, -34], [3.2, -46]],
    pal,
    { rimWidth: 2.4, edgeWidth: 1.45 },
  );
  drawHull(
    ctx,
    [[0, -54], [-3.2, -46], [-2.2, -42], [0, -41], [2.2, -42], [3.2, -46]],
    radomeOf(pal),
    { detail: false, rimWidth: 1.2, edgeWidth: 1.05 },
  );
  pitot(ctx, 0, -54, 11, pal);

  // Panel work, hatches and dielectric band.
  seam(ctx, [[-4.8, -42.4], [0, -41.2], [4.8, -42.4]], 0.5, 1);
  seam(ctx, [[-5.4, -34], [-6.2, -18], [-6.4, 4], [-6, 24]], 0.5, 1.05);
  seam(ctx, [[5.4, -34], [6.2, -18], [6.4, 4], [6, 24]], 0.5, 1.05);
  seam(ctx, [[-6.6, 8], [0, 9.6], [6.6, 8]], 0.45, 1);
  seam(ctx, [[-7, 22], [0, 23.4], [7, 22]], 0.45, 1);

  // Long bubble canopy.
  drawGlass(
    ctx,
    [[0, -38.8], [-4.6, -30], [-5.4, -19.8], [-3.4, -10.6], [0, -8], [3.4, -10.6], [5.4, -19.8], [4.6, -30]],
    pal,
    1.5,
  );
  pilotHint(ctx, -21.6, 2.6, 3.4);
  seam(ctx, [[0, -37.4], [0, -9.4]], 0.55, 1);
  seam(ctx, [[-4.8, -29.4], [0, -30.6], [4.8, -29.4]], 0.45, 0.95);

  if (weapon >= 2) {
    cannonPod(ctx, -1, -1, 12, pal, glowColor);
    cannonPod(ctx, 1, -1, 12, pal, glowColor);
  }

  // Single engine nozzle.
  nozzle(ctx, 0, 33.8, 5.6, 9.4, nozzleOf(pal), glowColor);
  seam(ctx, [[-5.8, 35.4], [0, 36.6], [5.8, 35.4]], 0.5, 1.05);

  // Ordnance: four underwing missiles plus a Sidewinder rail on each tip.
  hardpointMissile(ctx, -20.2, 10.6, 23, -0.04, pal.accent, time);
  hardpointMissile(ctx, 20.2, 10.6, 23, 0.04, pal.accent, time);
  hardpointMissile(ctx, -28, 14.2, 21, -0.07, pal.accent, time);
  hardpointMissile(ctx, 28, 14.2, 21, 0.07, pal.accent, time);
  hardpointMissile(ctx, -36.4, 15.6, 18, -0.1, pal.accent, time);
  hardpointMissile(ctx, 36.4, 15.6, 18, 0.1, pal.accent, time);

  lamp(ctx, -36.6, 9.8, 1.4, glowColor);
  lamp(ctx, 36.6, 9.8, 1.4, glowColor);
  lamp(ctx, 0, 41.2, 1.5, glowColor);

  if (weapon >= 3) railGun(ctx, -45, pal, glowColor);
}

/**
 * J-10 Dragon — single-engine canard-delta: big delta wing, close-coupled
 * canards behind the cockpit, one swept fin, starboard refuelling probe, a
 * chin intake and six underwing rails.
 */
function jetDragon(
  ctx: CanvasRenderingContext2D,
  time: number,
  thrust: number,
  weapon: number,
  pal: Pal,
  glowColor: string,
): void {
  const fuel = 33 + thrust * 33;
  pbrFlame(ctx, 0, 43.2, fuel, 6.8, 1, time * 32);
  pbrFlame(ctx, 0, 43.2, fuel * 0.6, 3.3, 1, time * 44 + 1);

  // Ventral fins.
  for (const sx of [-1, 1]) {
    drawHull(
      ctx,
      sx < 0
        ? [[-6.8, 27.6], [-11.4, 35], [-9, 37.2], [-5.8, 30.6]]
        : [[6.8, 27.6], [11.4, 35], [9, 37.2], [5.8, 30.6]],
      { ...pal, light: sx < 0 ? pal.light : pal.base, base: sx < 0 ? pal.base : pal.dark },
      { detail: false, rimWidth: 1.1, rimAlpha: sx < 0 ? 1 : 0.4, edgeWidth: 1.15 },
    );
  }

  // Swept single fin.
  const finHalf: Pt[] = [[0, 19], [2.4, 29], [4.4, 41.2], [1, 42.6], [0.4, 32]];
  drawHull(ctx, mirror(finHalf), { ...pal, light: pal.dark, base: pal.dark }, { detail: false, rimWidth: 1.1 });
  drawHull(ctx, finHalf, pal, { detail: false, rimWidth: 1.3 });
  stripe(ctx, [[-3.8, 39], [4.1, 39], [3.1, 42.2], [-2.7, 42.2]], pal.accentHot, pal.accent);

  // Big delta wing.
  const wing: Pt[] = [[-7.4, -12], [-35.4, 15], [-35.2, 19.6], [-27, 24.6], [-12.6, 30.8], [-8, 25.6]];
  drawHull(ctx, wing, pal, { rimWidth: 2 });
  drawHull(ctx, mirror(wing), { ...pal, light: pal.base, base: pal.base }, { rimWidth: 1.2, rimAlpha: 0.35, spec: false });
  for (const sx of [-1, 1]) {
    stripe(ctx, [[sx * 31.8, 15.8], [sx * 34.6, 16.4], [sx * 34.4, 19.4], [sx * 31.4, 20]], pal.accentHot, pal.accent);
    stripe(ctx, [[sx * 14.6, 12.8], [sx * 19, 11.6], [sx * 19.4, 13.8], [sx * 15, 15]], pal.accentHot, pal.accent);
    seam(ctx, [[sx * 9.4, -3], [sx * 18.6, 7.4], [sx * 28.6, 16.6]], 0.45, 1.05);
    seam(ctx, [[sx * 12.6, 22.4], [sx * 22, 18.6], [sx * 30.6, 16.2]], 0.45, 1.05);
    seam(ctx, [[sx * 10.4, 9.4], [sx * 15.4, 12.4], [sx * 13.4, 17]], 0.4, 1);
  }

  // Close-coupled canards.
  const canard: Pt[] = [[-5.6, -31.4], [-17.8, -25.6], [-16.8, -20], [-5.8, -22.6]];
  drawHull(ctx, canard, { ...pal, light: pal.light, base: pal.base }, { rimWidth: 1.5 });
  drawHull(ctx, mirror(canard), { ...pal, light: pal.base, base: pal.base }, { rimWidth: 1, rimAlpha: 0.4 });
  for (const sx of [-1, 1]) {
    stripe(ctx, [[sx * 14.6, -25.8], [sx * 16.8, -25.4], [sx * 16.4, -22.6], [sx * 14.2, -23]], pal.accentHot, pal.accent);
  }

  // Chin intake collar.
  drawHull(
    ctx,
    [[0, -18.4], [-8.8, -13.2], [-10.6, -1], [0, 5.2], [10.6, -1], [8.8, -13.2]],
    { ...pal, light: "#4a5674", base: "#222b42", dark: "#111828", deep: "#070a12", rim: pal.rim },
    { detail: false, rimWidth: 1.2, edgeWidth: 1.3 },
  );

  // Starboard refuelling probe.
  drawHull(
    ctx,
    [[4.8, -40.2], [5.8, -39.2], [12.6, -46.6], [11.6, -47.6]],
    { ...pal, base: pal.metalLight, light: "#eef4ff", dark: pal.metalDark, deep: pal.deep, rim: pal.rim },
    { detail: false, rimWidth: 0.9, edgeWidth: 1 },
  );
  lamp(ctx, 12.1, -47.1, 1.2, glowColor);

  // Fuselage.
  drawHull(
    ctx,
    [[0, -54], [-3.4, -46], [-5.8, -35], [-7.8, -21], [-8.8, -4], [-8.6, 12], [-7.4, 26], [-5.6, 33.4], [0, 35.6], [5.6, 33.4], [7.4, 26], [8.6, 12], [8.8, -4], [7.8, -21], [5.8, -35], [3.4, -46]],
    pal,
    { rimWidth: 2.4, edgeWidth: 1.45 },
  );
  drawHull(
    ctx,
    [[0, -54], [-3.4, -46], [-2.3, -42], [0, -41], [2.3, -42], [3.4, -46]],
    radomeOf(pal),
    { detail: false, rimWidth: 1.2, edgeWidth: 1.05 },
  );
  pitot(ctx, 0, -54, 11, pal);

  // Panel work.
  seam(ctx, [[-4.8, -42.4], [0, -41.2], [4.8, -42.4]], 0.5, 1);
  seam(ctx, [[-5.6, -35], [-6.4, -20], [-6.8, 4], [-6.2, 24]], 0.5, 1.05);
  seam(ctx, [[5.6, -35], [6.4, -20], [6.8, 4], [6.2, 24]], 0.5, 1.05);
  seam(ctx, [[-7, 8], [0, 9.6], [7, 8]], 0.45, 1);
  seam(ctx, [[-7, 21.6], [0, 23], [7, 21.6]], 0.45, 1);

  // Bubble canopy.
  drawGlass(
    ctx,
    [[0, -38], [-4.4, -30], [-5, -20], [-3.2, -11], [0, -8.4], [3.2, -11], [5, -20], [4.4, -30]],
    pal,
    1.5,
  );
  pilotHint(ctx, -21.4, 2.6, 3.3);
  seam(ctx, [[0, -36.6], [0, -9.8]], 0.55, 1);
  seam(ctx, [[-4.5, -29.4], [0, -30.6], [4.5, -29.4]], 0.45, 0.95);

  if (weapon >= 2) {
    cannonPod(ctx, -1, 0, 12, pal, glowColor);
    cannonPod(ctx, 1, 0, 12, pal, glowColor);
  }

  // Single slatted nozzle.
  nozzle(ctx, 0, 33.8, 6.2, 9.8, nozzleOf(pal), glowColor);
  seam(ctx, [[-6.2, 35.4], [0, 36.8], [6.2, 35.4]], 0.5, 1.1);

  // Ordnance: three rails per wing.
  hardpointMissile(ctx, -16.8, 8.6, 24, -0.04, pal.accent, time);
  hardpointMissile(ctx, 16.8, 8.6, 24, 0.04, pal.accent, time);
  hardpointMissile(ctx, -24.6, 12.4, 22, -0.07, pal.accent, time);
  hardpointMissile(ctx, 24.6, 12.4, 22, 0.07, pal.accent, time);
  hardpointMissile(ctx, -31.8, 16.4, 19, -0.1, pal.accent, time);
  hardpointMissile(ctx, 31.8, 16.4, 19, 0.1, pal.accent, time);

  lamp(ctx, -34.8, 17.6, 1.4, glowColor);
  lamp(ctx, 34.8, 17.6, 1.4, glowColor);
  lamp(ctx, 0, 41, 1.5, glowColor);

  if (weapon >= 3) railGun(ctx, -45, pal, glowColor);
}

/**
 * NX-7 Batwing — black-program bat-wing stealth strike jet: a broad scalloped
 * bat-wing planform around a slim armoured pod, twin swept "ear" fins, twin
 * buried engines, a needle radome and six rails of nightfang missiles.
 */
function jetBatwing(
  ctx: CanvasRenderingContext2D,
  time: number,
  thrust: number,
  weapon: number,
  pal: Pal,
  glowColor: string,
): void {
  const fuel = 30 + thrust * 30;
  // Twin buried engines.
  pbrFlame(ctx, -4.8, 37.4, fuel, 5.2, 1, time * 33 + 0.5);
  pbrFlame(ctx, 4.8, 37.4, fuel, 5.2, 1, time * 36);

  // Swept ear fins behind the wing.
  const finR: Pt[] = [[7.2, -8], [10.4, -24], [14, -35.5], [16.2, -31.6], [13.4, -12], [9.6, -1.6]];
  drawHull(ctx, finR, pal, { detail: true, rimWidth: 1.7 });
  drawHull(ctx, mirror(finR), { ...pal, light: pal.base, base: pal.base }, { detail: false, rimWidth: 1.1, rimAlpha: 0.45 });
  for (const sx of [-1, 1]) {
    stripe(
      ctx,
      sx < 0
        ? [[-12.6, -30.4], [-15, -33], [-15.6, -34.6], [-13.2, -32]]
        : [[12.6, -30.4], [15, -33], [15.6, -34.6], [13.2, -32]],
      pal.accentHot,
      pal.accent,
    );
  }

  // Scalloped bat-wing planform, right half then mirrored left half.
  const wingR: Pt[] = [
    [6.8, -15],
    [17.4, -3.4],
    [29.4, 4.8],
    [39.6, 9.4],
    [47.4, 12.6],
    [48.2, 18.6],
    [39.4, 17.4],
    [34.6, 23.8],
    [26.4, 19.6],
    [20.4, 27.4],
    [13.6, 22.6],
    [9.6, 29.4],
    [6.6, 25.6],
    [5.6, 12],
  ];
  drawHull(ctx, wingR, pal, { rimWidth: 2.1, edgeWidth: 1.35, spec: true });
  drawHull(ctx, mirror(wingR), { ...pal, light: pal.base, base: pal.base }, { rimWidth: 1.2, rimAlpha: 0.45, spec: false });
  for (const sx of [-1, 1]) {
    // Accent chevrons and panel seams across each wing.
    stripe(ctx, [[sx * 19, 0.6], [sx * 25.6, 3.2], [sx * 25, 5.6], [sx * 18.4, 3]], pal.accentHot, pal.accent);
    stripe(ctx, [[sx * 31.4, 7.6], [sx * 37.4, 9.8], [sx * 37, 12], [sx * 31, 9.8]], pal.accentHot, pal.accent);
    seam(ctx, [[sx * 12, -7.6], [sx * 23, 1.6], [sx * 36, 9]], 0.5, 1.1);
    seam(ctx, [[sx * 11, 12.6], [sx * 22, 12.2], [sx * 32.6, 14]], 0.45, 1.05);
    seam(ctx, [[sx * 22, 12.2], [sx * 20.4, 25.6]], 0.45, 1);
    seam(ctx, [[sx * 32.6, 14], [sx * 34.2, 22.6]], 0.45, 1);
    // Inner wing glove and intake lip.
    stripe(ctx, [[sx * 8.4, 4], [sx * 12, 3.4], [sx * 12.4, 5.4], [sx * 8.8, 6]], pal.light, pal.metalLight);
    drawHull(
      ctx,
      sx < 0
        ? [[-6.6, 4], [-11.6, 5.6], [-11.2, 13.6], [-6, 15.6]]
        : [[6.6, 4], [11.6, 5.6], [11.2, 13.6], [6, 15.6]],
      { ...pal, light: "#4a5674", base: "#222b42", dark: "#111828", deep: "#070a12", rim: pal.rim },
      { detail: false, rimWidth: 1.1, edgeWidth: 1.25 },
    );
  }

  // Slim armoured centre pod.
  drawHull(
    ctx,
    [[0, -50], [-3.4, -42], [-5.8, -30], [-7.4, -14], [-7.4, 4], [-6.2, 20], [-4.8, 30], [0, 34], [4.8, 30], [6.2, 20], [7.4, 4], [7.4, -14], [5.8, -30], [3.4, -42]],
    pal,
    { rimWidth: 2.4, edgeWidth: 1.45 },
  );
  drawHull(
    ctx,
    [[0, -50], [-3.4, -42], [-2.2, -38], [0, -37.2], [2.2, -38], [3.4, -42]],
    radomeOf(pal),
    { detail: false, rimWidth: 1.2, edgeWidth: 1.05 },
  );
  pitot(ctx, 0, -50, 10, pal);
  seam(ctx, [[-4.8, -39], [0, -37.8], [4.8, -39]], 0.5, 1);
  seam(ctx, [[-5.4, -29], [-6, -10], [-6, 10], [-5, 24]], 0.5, 1.05);
  seam(ctx, [[5.4, -29], [6, -10], [6, 10], [5, 24]], 0.5, 1.05);
  seam(ctx, [[-6.6, 18], [0, 19.4], [6.6, 18]], 0.45, 1);

  // Narrow bat-style canopy.
  drawGlass(
    ctx,
    [[0, -31.6], [-3, -23.6], [-3.4, -15.4], [-2, -9.4], [0, -7.4], [2, -9.4], [3.4, -15.4], [3, -23.6]],
    pal,
    1.5,
  );
  pilotHint(ctx, -14.6, 2.1, 3);
  seam(ctx, [[0, -30.4], [0, -8.8]], 0.55, 1);

  // Twin buried nozzles.
  for (const sx of [-1, 1]) {
    drawHull(
      ctx,
      [[sx * 1.8, 28.4], [sx * 6.8, 28.4], [sx * 6.2, 36.4], [sx * 2.4, 36.4]],
      nozzleOf(pal),
      { detail: false, rimWidth: 1, edgeWidth: 1.1 },
    );
    lamp(ctx, sx * 4.2, 33.4, 1.5, glowColor);
  }

  if (weapon >= 2) {
    cannonPod(ctx, -1, -12, 11, pal, glowColor);
    cannonPod(ctx, 1, -12, 11, pal, glowColor);
  }

  // Ordnance: three rails per wing, laid along the bat-wing chord.
  hardpointMissile(ctx, -22.4, 9.4, 23, -0.05, pal.accent, time);
  hardpointMissile(ctx, 22.4, 9.4, 23, 0.05, pal.accent, time);
  hardpointMissile(ctx, -34.6, 9.2, 21, -0.09, pal.accent, time);
  hardpointMissile(ctx, 34.6, 9.2, 21, 0.09, pal.accent, time);
  hardpointMissile(ctx, -45.6, 12, 17, -0.12, pal.accent, time);
  hardpointMissile(ctx, 45.6, 12, 17, 0.12, pal.accent, time);

  lamp(ctx, -47.8, 19.6, 1.5, glowColor);
  lamp(ctx, 47.8, 19.6, 1.5, glowColor);
  lamp(ctx, -13.4, 35.4, 1.2, glowColor);
  lamp(ctx, 13.4, 35.4, 1.2, glowColor);
  lamp(ctx, 0, -46.4, 1.3, glowColor);

  if (weapon >= 3) railGun(ctx, -37, pal, glowColor);
}

/**
 * SU-27 Flanker — heavy twin-engine air-superiority fighter: wide-spaced twin
 * engines with a centre tunnel, long nose with an IRST ball, swept wings,
 * twin outward-canted fins and big stabilators.
 */
function jetFlanker(
  ctx: CanvasRenderingContext2D,
  time: number,
  thrust: number,
  weapon: number,
  pal: Pal,
  glowColor: string,
): void {
  const fuel = 30 + thrust * 30;
  pbrFlame(ctx, -10.6, 39.4, fuel, 5.6, 1, time * 32 + 0.3);
  pbrFlame(ctx, 10.6, 39.4, fuel, 5.6, 1, time * 35);

  // Big stabilators.
  const stab: Pt[] = [[-11, 26], [-25.4, 33.6], [-27.2, 38.4], [-12.8, 36.6]];
  drawHull(ctx, stab, { ...pal, light: pal.dark, base: pal.dark }, { rimWidth: 1.4 });
  drawHull(ctx, mirror(stab), pal, { rimWidth: 1.4 });

  // Outward-canted twin fins.
  for (const sx of [-1, 1]) {
    drawHull(
      ctx,
      sx < 0
        ? [[-9.4, 8], [-14.8, 24], [-18.4, 26.4], [-12, 10.4]]
        : [[9.4, 8], [14.8, 24], [18.4, 26.4], [12, 10.4]],
      { ...pal, light: sx < 0 ? pal.light : pal.base, base: pal.base },
      { detail: false, rimWidth: 1.3, rimAlpha: sx < 0 ? 1 : 0.45, edgeWidth: 1.25 },
    );
    stripe(
      ctx,
      sx < 0
        ? [[-15.6, 22.4], [-17.8, 24.6], [-18.4, 26.2], [-16.2, 24]]
        : [[15.6, 22.4], [17.8, 24.6], [18.4, 26.2], [16.2, 24]],
      pal.accentHot,
      pal.accent,
    );
  }

  // Swept wings.
  const wing: Pt[] = [[-8.6, -14], [-21, 2], [-24.6, 1], [-36.4, 13], [-37.6, 19.6], [-13, 25.6], [-9.4, 8]];
  drawHull(ctx, wing, pal, { rimWidth: 2 });
  drawHull(ctx, mirror(wing), { ...pal, light: pal.base, base: pal.base }, { rimWidth: 1.2, rimAlpha: 0.35, spec: false });
  for (const sx of [-1, 1]) {
    stripe(ctx, [[sx * 33, 13.8], [sx * 35.8, 15], [sx * 35.2, 18], [sx * 32.4, 17]], pal.accentHot, pal.accent);
    seam(ctx, [[sx * 11, 6], [sx * 22, 12.6], [sx * 32, 16.6]], 0.45, 1.05);
    seam(ctx, [[sx * 20, 2.6], [sx * 22.6, 9.4]], 0.45, 1);
  }

  // Wing gloves / LERX.
  const glove: Pt[] = [[-7, -26], [-13.4, -4], [-10, 0], [-6.8, -11]];
  drawHull(ctx, glove, { ...pal, light: pal.light, base: pal.base }, { rimWidth: 1.5 });
  drawHull(ctx, mirror(glove), { ...pal, light: pal.base, base: pal.base }, { rimWidth: 1, rimAlpha: 0.4 });

  // Wide twin-engine fuselage with the centre tunnel.
  drawHull(
    ctx,
    [[0, -52], [-3.6, -43], [-6.2, -31], [-8.4, -14], [-9.6, 2], [-9.2, 18], [-7.6, 30], [-4.6, 36], [0, 37.4], [4.6, 36], [7.6, 30], [9.2, 18], [9.6, 2], [8.4, -14], [6.2, -31], [3.6, -43]],
    pal,
    { rimWidth: 2.4, edgeWidth: 1.45 },
  );
  drawHull(
    ctx,
    [[-4.6, 6], [4.6, 6], [4.2, 30], [0, 33], [-4.2, 30]],
    { ...pal, light: "#4a5674", base: "#222b42", dark: "#111828", deep: "#070a12", rim: pal.rim },
    { detail: false, rimWidth: 1.1, edgeWidth: 1.2 },
  );
  drawHull(ctx, [[0, -52], [-3.6, -43], [-2.4, -38.6], [0, -37.6], [2.4, -38.6], [3.6, -43]], radomeOf(pal), {
    detail: false,
    rimWidth: 1.2,
    edgeWidth: 1.05,
  });
  pitot(ctx, 0, -52, 10, pal);

  // IRST sensor ball ahead of the canopy.
  drawHull(
    ctx,
    [[0, -40.6], [-2, -38.4], [0, -36.4], [2, -38.4]],
    { ...pal, base: "#1b2238", light: "#3d4967", dark: "#0d1220", deep: "#070a12", rim: pal.rim },
    { detail: false, rimWidth: 0.8, edgeWidth: 0.95 },
  );
  lamp(ctx, 0, -38.4, 1.1, glowColor);

  seam(ctx, [[-6.8, -30], [-7.2, -12], [-7, 8], [-6.2, 26]], 0.5, 1.05);
  seam(ctx, [[6.8, -30], [7.2, -12], [7, 8], [6.2, 26]], 0.5, 1.05);
  seam(ctx, [[-8.8, 14], [-13, 20.6]], 0.45, 1);
  seam(ctx, [[8.8, 14], [13, 20.6]], 0.45, 1);

  // Canopy.
  drawGlass(ctx, [[0, -34.6], [-4.2, -26.6], [-4.8, -17.4], [-2.8, -10.4], [0, -8.4], [2.8, -10.4], [4.8, -17.4], [4.2, -26.6]], pal, 1.5);
  pilotHint(ctx, -18.6, 2.5, 3.2);
  seam(ctx, [[0, -33.2], [0, -10.2]], 0.55, 1);

  if (weapon >= 2) {
    cannonPod(ctx, -1, -4, 12, pal, glowColor);
    cannonPod(ctx, 1, -4, 12, pal, glowColor);
  }

  // Widely-spaced engine nozzles.
  for (const sx of [-1, 1]) nozzle(ctx, sx * 10.6, 30.6, 4.4, 9.2, nozzleOf(pal), glowColor);

  // Ordnance.
  hardpointMissile(ctx, -21.8, 8.6, 24, -0.05, pal.accent, time);
  hardpointMissile(ctx, 21.8, 8.6, 24, 0.05, pal.accent, time);
  hardpointMissile(ctx, -30.4, 13.4, 22, -0.08, pal.accent, time);
  hardpointMissile(ctx, 30.4, 13.4, 22, 0.08, pal.accent, time);
  hardpointMissile(ctx, -36.4, 16.6, 18, -0.11, pal.accent, time);
  hardpointMissile(ctx, 36.4, 16.6, 18, 0.11, pal.accent, time);

  lamp(ctx, -36.8, 20.2, 1.6, glowColor);
  lamp(ctx, 36.8, 20.2, 1.6, glowColor);
  lamp(ctx, -16.8, 27, 1.3, glowColor);
  lamp(ctx, 16.8, 27, 1.3, glowColor);

  if (weapon >= 3) railGun(ctx, -41, pal, glowColor);
}

/**
 * RAFALE — omnirole delta with close-coupled canards, a single swept fin,
 * twin close-set engines, a refuelling probe and six rails. Boss-hunter.
 */
function jetRafale(
  ctx: CanvasRenderingContext2D,
  time: number,
  thrust: number,
  weapon: number,
  pal: Pal,
  glowColor: string,
): void {
  const fuel = 28 + thrust * 28;
  pbrFlame(ctx, -5.4, 38.4, fuel, 5, 1, time * 34 + 0.4);
  pbrFlame(ctx, 5.4, 38.4, fuel, 5, 1, time * 37);

  // Ventral fins.
  for (const sx of [-1, 1]) {
    drawHull(
      ctx,
      sx < 0
        ? [[-6.2, 25.6], [-10.6, 33], [-8.4, 35], [-5.4, 28.4]]
        : [[6.2, 25.6], [10.6, 33], [8.4, 35], [5.4, 28.4]],
      { ...pal, light: sx < 0 ? pal.light : pal.base, base: sx < 0 ? pal.base : pal.dark },
      { detail: false, rimWidth: 1.1, rimAlpha: sx < 0 ? 1 : 0.4, edgeWidth: 1.15 },
    );
  }

  // Single swept fin.
  const finHalf: Pt[] = [[0, 17], [2.2, 27], [4.2, 39.6], [1, 41.4], [0.4, 30]];
  drawHull(ctx, mirror(finHalf), { ...pal, light: pal.dark, base: pal.dark }, { detail: false, rimWidth: 1.1 });
  drawHull(ctx, finHalf, pal, { detail: false, rimWidth: 1.3 });
  stripe(ctx, [[-3.6, 37.4], [3.8, 37.4], [2.8, 40.6], [-2.6, 40.6]], pal.accentHot, pal.accent);

  // Delta wing.
  const wing: Pt[] = [[-7.6, -14], [-36.4, 14], [-36, 19.4], [-27.6, 24.8], [-13, 30.6], [-8.2, 24.6]];
  drawHull(ctx, wing, pal, { rimWidth: 2 });
  drawHull(ctx, mirror(wing), { ...pal, light: pal.base, base: pal.base }, { rimWidth: 1.2, rimAlpha: 0.35, spec: false });
  for (const sx of [-1, 1]) {
    stripe(ctx, [[sx * 32.6, 15.6], [sx * 35.4, 16.2], [sx * 35.2, 19.2], [sx * 32.2, 19.8]], pal.accentHot, pal.accent);
    stripe(ctx, [[sx * 14.8, 12.4], [sx * 19.2, 11.2], [sx * 19.6, 13.4], [sx * 15.2, 14.6]], pal.accentHot, pal.accent);
    seam(ctx, [[sx * 9.6, -4], [sx * 18.8, 6.6], [sx * 28.8, 15.8]], 0.45, 1.05);
    seam(ctx, [[sx * 12.8, 21.8], [sx * 22.4, 18.2], [sx * 31, 15.8]], 0.45, 1.05);
  }

  // Close-coupled canards.
  const canard: Pt[] = [[-5.8, -30.6], [-18.2, -25], [-17.4, -19.4], [-6, -22]];
  drawHull(ctx, canard, { ...pal, light: pal.light, base: pal.base }, { rimWidth: 1.5 });
  drawHull(ctx, mirror(canard), { ...pal, light: pal.base, base: pal.base }, { rimWidth: 1, rimAlpha: 0.4 });
  for (const sx of [-1, 1]) {
    stripe(ctx, [[sx * 15, -25.2], [sx * 17.2, -24.8], [sx * 16.8, -22.2], [sx * 14.6, -22.6]], pal.accentHot, pal.accent);
  }

  // Chin intake collar.
  drawHull(
    ctx,
    [[0, -17.6], [-8.6, -12.6], [-10.4, -1], [0, 4.8], [10.4, -1], [8.6, -12.6]],
    { ...pal, light: "#4a5674", base: "#222b42", dark: "#111828", deep: "#070a12", rim: pal.rim },
    { detail: false, rimWidth: 1.2, edgeWidth: 1.3 },
  );

  // Nose refuelling probe (port side).
  drawHull(
    ctx,
    [[-4.6, -39.4], [-5.6, -38.4], [-12.2, -45.8], [-11.2, -46.8]],
    { ...pal, base: pal.metalLight, light: "#eef4ff", dark: pal.metalDark, deep: pal.deep, rim: pal.rim },
    { detail: false, rimWidth: 0.9, edgeWidth: 1 },
  );
  lamp(ctx, -11.7, -46.3, 1.2, glowColor);

  // Fuselage.
  drawHull(
    ctx,
    [[0, -53], [-3.4, -45], [-5.8, -34], [-7.8, -20], [-8.8, -4], [-8.6, 12], [-7.4, 25.6], [-5.6, 32.6], [0, 34.8], [5.6, 32.6], [7.4, 25.6], [8.6, 12], [8.8, -4], [7.8, -20], [5.8, -34], [3.4, -45]],
    pal,
    { rimWidth: 2.4, edgeWidth: 1.45 },
  );
  drawHull(ctx, [[0, -53], [-3.4, -45], [-2.3, -41.2], [0, -40.2], [2.3, -41.2], [3.4, -45]], radomeOf(pal), {
    detail: false,
    rimWidth: 1.2,
    edgeWidth: 1.05,
  });
  pitot(ctx, 0, -53, 11, pal);

  seam(ctx, [[-4.8, -41.6], [0, -40.4], [4.8, -41.6]], 0.5, 1);
  seam(ctx, [[-5.6, -34], [-6.4, -19], [-6.8, 4], [-6.2, 23]], 0.5, 1.05);
  seam(ctx, [[5.6, -34], [6.4, -19], [6.8, 4], [6.2, 23]], 0.5, 1.05);
  seam(ctx, [[-7, 8], [0, 9.6], [7, 8]], 0.45, 1);

  // Canopy.
  drawGlass(ctx, [[0, -37.2], [-4.4, -29.2], [-5, -19.4], [-3.2, -10.6], [0, -8.2], [3.2, -10.6], [5, -19.4], [4.4, -29.2]], pal, 1.5);
  pilotHint(ctx, -20.8, 2.6, 3.3);
  seam(ctx, [[0, -35.8], [0, -9.6]], 0.55, 1);

  if (weapon >= 2) {
    cannonPod(ctx, -1, 0, 12, pal, glowColor);
    cannonPod(ctx, 1, 0, 12, pal, glowColor);
  }

  // Twin close-set nozzles.
  for (const sx of [-1, 1]) nozzle(ctx, sx * 5.4, 32.4, 3.6, 8.6, nozzleOf(pal), glowColor);

  // Ordnance.
  hardpointMissile(ctx, -17.2, 8.2, 24, -0.04, pal.accent, time);
  hardpointMissile(ctx, 17.2, 8.2, 24, 0.04, pal.accent, time);
  hardpointMissile(ctx, -25, 11.8, 22, -0.07, pal.accent, time);
  hardpointMissile(ctx, 25, 11.8, 22, 0.07, pal.accent, time);
  hardpointMissile(ctx, -32.2, 15.8, 19, -0.1, pal.accent, time);
  hardpointMissile(ctx, 32.2, 15.8, 19, 0.1, pal.accent, time);

  lamp(ctx, -35.2, 17.2, 1.4, glowColor);
  lamp(ctx, 35.2, 17.2, 1.4, glowColor);
  lamp(ctx, 0, 40.4, 1.5, glowColor);

  if (weapon >= 3) railGun(ctx, -44, pal, glowColor);
}

function nozzle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  pal: Pal,
  glowColor: string,
): void {
  drawHull(
    ctx,
    [[x - w, y], [x + w, y], [x + w * 0.84, y + h], [x - w * 0.84, y + h]],
    pal,
    { detail: false, rimWidth: 1.2, edgeWidth: 1.1 },
  );
  lamp(ctx, x, y + h * 0.42, 1.8, glowColor);
}

function cannonPod(ctx: CanvasRenderingContext2D, sx: number, y: number, len: number, pal: Pal, glowColor: string): void {
  drawHull(
    ctx,
    [[sx * 13.4, y], [sx * 18.6, y], [sx * 18.2, y - len], [sx * 16.6, y - len - 3], [sx * 14.6, y - len]],
    { ...pal, base: pal.metalLight, light: "#e3ecff", dark: pal.metalDark, deep: pal.deep },
    { detail: false, rimWidth: 1, edgeWidth: 1.05 },
  );
  lamp(ctx, sx * 16.6, y - len + 0.4, 1.5, glowColor);
}

function railGun(ctx: CanvasRenderingContext2D, noseY: number, pal: Pal, glowColor: string): void {
  drawHull(
    ctx,
    [[-3, noseY + 13], [3, noseY + 13], [2.2, noseY - 6], [-2.2, noseY - 6]],
    { ...pal, base: pal.metalLight, light: "#e3ecff", dark: pal.metalDark, deep: pal.deep },
    { detail: false, rimWidth: 1, edgeWidth: 1.05 },
  );
  lamp(ctx, 0, noseY - 7.5, 2.1, glowColor);
  glow(ctx, 0, noseY - 7.5, 16, glowColor, 0.35);
}

/** Draws the chosen player jet in the chosen livery, nose up. */
export function drawPlayerShip(ctx: CanvasRenderingContext2D, art: ShipArt): void {
  const {
    x,
    y,
    time,
    tilt = 0,
    scale = 1,
    thrust = 0.5,
    alpha = 1,
    weapon = 1,
    jet = 0,
    color = 0,
  } = art;

  const way = colorwayFor(color);
  const pal: Pal = { ...way.pal, wear: "scratch" };
  const glowColor = way.glow;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.scale(scale, scale);
  ctx.globalAlpha *= alpha;

  const jetIndex = clampIndex(jet, SHIP_JETS.length);
  if (jetIndex === 1) jetKestrel(ctx, time, thrust, weapon, pal, glowColor);
  else if (jetIndex === 2) jetTalon(ctx, time, thrust, weapon, pal, glowColor);
  else if (jetIndex === 3) jetViper(ctx, time, thrust, weapon, pal, glowColor);
  else if (jetIndex === 4) jetDragon(ctx, time, thrust, weapon, pal, glowColor);
  else if (jetIndex === 5) jetBatwing(ctx, time, thrust, weapon, pal, glowColor);
  else if (jetIndex === 6) jetFlanker(ctx, time, thrust, weapon, pal, glowColor);
  else if (jetIndex === 7) jetRafale(ctx, time, thrust, weapon, pal, glowColor);
  else jetVector(ctx, time, thrust, weapon, pal, glowColor);

  ctx.restore();
}

/* -------------------------------------------------------------------------- */
/*                                  Enemies                                   */
/* -------------------------------------------------------------------------- */

export type EnemyArtType =
  | "drone"
  | "dart"
  | "splitter"
  | "shard"
  | "turret"
  | "wasp"
  | "marauder"
  | "dogfighter";

export interface EnemyArt {
  x: number;
  y: number;
  time: number;
  rot?: number;
  flash?: number;
  alpha?: number;
}

/** Rift-army biomech skin used by the alien jets. */
const ALIEN: Pal = {
  wear: "scratch",
  light: "#e6dcff",
  base: "#8a5fe0",
  dark: "#3b2380",
  deep: "#150b32",
  rim: "#b6ff5c",
  accent: "#b6ff5c",
  accentHot: "#f4ffd9",
  metalLight: "#b9a4ea",
  metalDark: "#1a1233",
  glassTop: "#f6ffd9",
  glassMid: "#b6ff5c",
  glassBot: "#2f5a12",
};

function probeDown(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, color: string): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y + len);
  ctx.stroke();
  ctx.strokeStyle = "rgba(8,12,24,0.5)";
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(x + 0.8, y);
  ctx.lineTo(x + 0.8, y + len);
  ctx.stroke();
  ctx.restore();
}

/** A luminous alien eye: dark socket, radial sclera, slit pupil, glint. */
function alienEye(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  iris: string,
  time: number,
  seed: number,
): void {
  glow(ctx, x, y, r * 3.6, iris, 0.4);
  ctx.beginPath();
  ctx.arc(x, y, r + 1.7, 0, TAU);
  ctx.fillStyle = "rgba(5,8,18,0.92)";
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.clip();
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.32, 0, x, y, r);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(0.42, "#f4ffd9");
  g.addColorStop(1, iris);
  ctx.fillStyle = g;
  ctx.fillRect(x - r - 2, y - r - 2, r * 2 + 4, r * 2 + 4);
  const lx = x + Math.sin(time * 1.6 + seed) * r * 0.22;
  const ly = y + Math.sin(time * 2.3 + seed * 0.6) * r * 0.1;
  ctx.beginPath();
  ctx.ellipse(lx, ly, r * 0.24, r * 0.7, 0, 0, TAU);
  ctx.fillStyle = "#06070f";
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(x - r * 0.34, y - r * 0.36, r * 0.22, 0, TAU);
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.fill();
}

/** Rift-army tentacle tendril trailing from a hull. */
function tendril(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  len: number,
  sway: number,
  time: number,
  seed: number,
  color: string,
): void {
  ctx.save();
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x, y);
  let px = x;
  let py = y;
  for (let i = 1; i <= 4; i += 1) {
    px = x + Math.sin(time * 2.4 + seed + i * 0.7) * sway * (i / 4);
    py = y - (len * i) / 4;
    ctx.lineTo(px, py);
  }
  ctx.strokeStyle = "rgba(5,8,18,0.85)";
  ctx.lineWidth = Math.max(2.6, 5.6 - len * 0.05);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.2, 3.2 - len * 0.03);
  ctx.stroke();
  ctx.restore();
  glow(ctx, px, py, 7, color, 0.4);
}

/** Enemy jets are all drawn nose-down (+y) in local space. */
export function drawEnemyVector(
  ctx: CanvasRenderingContext2D,
  type: EnemyArtType,
  art: EnemyArt,
): void {
  const { x, y, time, rot = 0, flash = 0, alpha = 1 } = art;
  const pale: Pal =
    type === "shard"
      ? tintPal(SHARD, flash)
      : type === "wasp" || type === "marauder"
        ? tintPal(ALIEN, flash)
        : tintPal(FOE, flash);

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha *= alpha;

  switch (type) {
    /* --------------------- HORNET — single-engine light jet ----------------- */
    case "drone": {
      pbrFlame(ctx, 0, -25.4, 13 + 3 * Math.sin(time * 26), 3.6, -1, time * 38);

      // Single tall fin + stabilators.
      drawHull(ctx, [[1.8, -14], [7.6, -30.4], [10.6, -29.2], [4, -12.4]], { ...pale, light: pale.dark, base: pale.dark }, { detail: false, rimWidth: 0.8, rimAlpha: 0.4, edgeWidth: 1.2 });
      drawHull(ctx, [[-1.8, -14], [-7.6, -30.4], [-10.6, -29.2], [-4, -12.4]], pale, { detail: false, rimWidth: 1.2, edgeWidth: 1.2 });
      for (const sx of [-1, 1]) {
        drawHull(
          ctx,
          sx < 0
            ? [[-4.2, -19.4], [-14.6, -25.4], [-15.4, -22], [-5, -16.4]]
            : [[4.2, -19.4], [14.6, -25.4], [15.4, -22], [5, -16.4]],
          { ...pale, light: sx < 0 ? pale.light : pale.base, base: pale.base },
          { detail: false, rimWidth: 1.1, edgeWidth: 1.15 },
        );
      }

      // Swept delta wings with empty rails.
      const wing: Pt[] = [[-5.6, 5.4], [-22.4, -4.6], [-26.8, -12.4], [-25.4, -18], [-7.6, -9.6], [-5.8, -1]];
      drawHull(ctx, wing, pale, { rimWidth: 1.9 });
      drawHull(ctx, mirror(wing), { ...pale, light: pale.base, base: pale.base }, { rimWidth: 1.1, rimAlpha: 0.4, spec: false });
      stripe(ctx, [[-25.4, -13.8], [-23.6, -12.4], [-20.8, -15.8], [-22.6, -17]], pale.accentHot, pale.accent);
      stripe(ctx, [[25.4, -13.8], [23.6, -12.4], [20.8, -15.8], [22.6, -17]], pale.accentHot, pale.accent);
      for (const sx of [-1, 1]) {
        seam(ctx, [[sx * 8, 2], [sx * 16, -3.4], [sx * 22, -8.6]], 0.45, 1.05);
        drawHull(
          ctx,
          [[sx * 17.4, -3.4], [sx * 20.4, -3], [sx * 20, -0.6], [sx * 17.2, -1]],
          { ...pale, base: pale.metalLight, light: "#e3ecff", dark: pale.metalDark, deep: pale.deep },
          { detail: false, rimWidth: 0.7, edgeWidth: 0.9 },
        );
      }

      // Fuselage, radome, probe.
      drawHull(
        ctx,
        [[0, 30], [-3.3, 21], [-5.1, 10], [-5.8, -2], [-5.4, -14], [-3.8, -22.6], [0, -25.4], [3.8, -22.6], [5.4, -14], [5.8, -2], [5.1, 10], [3.3, 21]],
        pale,
        { rimWidth: 2.2, edgeWidth: 1.35 },
      );
      drawHull(ctx, [[0, 30], [-3.3, 21], [-2.1, 17.6], [0, 16.8], [2.1, 17.6], [3.3, 21]], radomeOf(pale), { detail: false, rimWidth: 1.2, edgeWidth: 1.05 });
      probeDown(ctx, 0, 30, 8, pale.metalLight);

      // Canopy + seams.
      drawGlass(ctx, [[0, 15.4], [-3, 10.4], [-2.8, 4], [0, 1.2], [2.8, 4], [3, 10.4]], pale, 1.4);
      seam(ctx, [[-5, 8], [-5.2, -6], [-4.4, -17]], 0.5, 1.05);
      seam(ctx, [[5, 8], [5.2, -6], [4.4, -17]], 0.5, 1.05);
      seam(ctx, [[-3.2, 24.6], [3.2, 24.6]], 0.45, 1);

      // Spinner intake + nozzle.
      drawHull(ctx, [[-3, -21.8], [3, -21.8], [2.4, -27.8], [-2.4, -27.8]], nozzleOf(pale), { detail: false, rimWidth: 1, edgeWidth: 1.05 });
      ctx.save();
      ctx.translate(0, -24.8);
      ctx.rotate(time * 9);
      ctx.strokeStyle = "rgba(230,240,255,0.85)";
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 3; i += 1) {
        const a = (i / 3) * TAU;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * 2.6, Math.sin(a) * 2.6);
        ctx.stroke();
      }
      ctx.restore();
      lamp(ctx, 0, -25.4, 1.3, pale.accent);

      // Animated strobes: wingtips alternate, tail beacon pulses.
      const strobe = Math.sin(time * 6.2) > 0.55;
      const strobe2 = Math.sin(time * 6.2 + Math.PI) > 0.55;
      if (strobe) lamp(ctx, -25.6, -15.4, 1.7, "#ffffff");
      else lamp(ctx, -25.6, -15.4, 1.1, pale.rim);
      if (strobe2) lamp(ctx, 25.6, -15.4, 1.7, "#ffffff");
      else lamp(ctx, 25.6, -15.4, 1.1, pale.rim);
      if (Math.sin(time * 2.6) > 0.86) lamp(ctx, 0, -29.6, 1.8, "#ff5a5a");
      break;
    }

    /* -------------------- LANCE — fast forward-swept interceptor ------------ */
    case "dart": {
      pbrFlame(ctx, 0, -22.6, 20 + 4 * Math.sin(time * 31 + 1.2), 4.2, -1, time * 42 + 2);

      // Twin canted tail fins.
      drawHull(ctx, [[2.2, -12], [8.8, -27.6], [11.6, -26.4], [4.4, -10.6]], { ...pale, light: pale.dark, base: pale.dark }, { detail: false, rimWidth: 0.8, rimAlpha: 0.4, edgeWidth: 1.2 });
      drawHull(ctx, [[-2.2, -12], [-8.8, -27.6], [-11.6, -26.4], [-4.4, -10.6]], pale, { detail: false, rimWidth: 1.2, edgeWidth: 1.2 });

      // Forward-swept wings.
      const wing: Pt[] = [[-5, 2.6], [-22.6, 12.6], [-27, 7.2], [-25.4, -0.4], [-6, -6.2]];
      drawHull(ctx, wing, pale, { rimWidth: 1.9 });
      drawHull(ctx, mirror(wing), { ...pale, light: pale.base, base: pale.base }, { rimWidth: 1.1, rimAlpha: 0.4, spec: false });
      stripe(ctx, [[-24.6, 11.4], [-22.6, 11.6], [-21, 6.6], [-23, 6.2]], pale.accentHot, pale.accent);
      stripe(ctx, [[24.6, 11.4], [22.6, 11.6], [21, 6.6], [23, 6.2]], pale.accentHot, pale.accent);

      // Canards.
      for (const sx of [-1, 1]) {
        drawHull(
          ctx,
          sx < 0
            ? [[-4.4, 20], [-13, 17.4], [-12.4, 13.8], [-4.8, 15.2]]
            : [[4.4, 20], [13, 17.4], [12.4, 13.8], [4.8, 15.2]],
          { ...pale, light: sx < 0 ? pale.light : pale.base, base: pale.base },
          { detail: false, rimWidth: 1.1, edgeWidth: 1.15 },
        );
      }

      // Needle fuselage.
      drawHull(
        ctx,
        [[0, 35], [-2.4, 26], [-4.2, 16], [-5.4, 4], [-5.6, -8], [-4.8, -17], [-3.2, -23.4], [0, -26], [3.2, -23.4], [4.8, -17], [5.6, -8], [5.4, 4], [4.2, 16], [2.4, 26]],
        pale,
        { rimWidth: 2.2, edgeWidth: 1.35 },
      );
      drawHull(ctx, [[0, 35], [-2.4, 26], [-1.5, 23], [0, 22.4], [1.5, 23], [2.4, 26]], radomeOf(pale), { detail: false, rimWidth: 1.1, edgeWidth: 1.05 });
      probeDown(ctx, 0, 35, 9, pale.metalLight);

      drawGlass(ctx, [[0, 20], [-2.8, 15], [-2.6, 8.4], [0, 5.4], [2.6, 8.4], [2.8, 15]], pale, 1.35);
      seam(ctx, [[-5, 2], [-5.2, -10], [-4.2, -18]], 0.5, 1.05);
      seam(ctx, [[5, 2], [5.2, -10], [4.2, -18]], 0.5, 1.05);

      drawHull(ctx, [[-3, -22.6], [3, -22.6], [2.4, -28.4], [-2.4, -28.4]], nozzleOf(pale), { detail: false, rimWidth: 1, edgeWidth: 1.05 });
      lamp(ctx, 0, -26, 1.6, pale.accent);
      lamp(ctx, -26.4, 4.6, 1.4, pale.rim);
      lamp(ctx, 26.4, 4.6, 1.4, pale.rim);
      break;
    }

    /* ------------------- WIDOW — twin-boom heavy strike plane --------------- */
    case "splitter": {
      pbrFlame(ctx, -16.4, -28.6, 16 + 3 * Math.sin(time * 29), 3.4, -1, time * 37);
      pbrFlame(ctx, 16.4, -28.6, 16 + 3 * Math.sin(time * 31 + 1.4), 3.4, -1, time * 40 + 1);

      // Connecting tailplane.
      drawHull(ctx, [[-25, -24.6], [25, -24.6], [22.6, -31], [-22.6, -31]], { ...pale, light: pale.base, base: pale.base }, { detail: false, rimWidth: 1.2, edgeWidth: 1.2 });
      // Canted fins on the booms.
      for (const sx of [-1, 1]) {
        drawHull(
          ctx,
          sx < 0
            ? [[-19.6, -17], [-15.4, -33.6], [-12.6, -32.4], [-16.6, -15.6]]
            : [[19.6, -17], [15.4, -33.6], [12.6, -32.4], [16.6, -15.6]],
          { ...pale, light: sx < 0 ? pale.light : pale.base, base: pale.base },
          { detail: false, rimWidth: 1.2, edgeWidth: 1.2 },
        );
      }

      // Main wing.
      const wing: Pt[] = [[-6.4, -1.6], [-34, -11.4], [-34.4, -20.4], [-7.6, -15]];
      drawHull(ctx, wing, pale, { rimWidth: 1.9 });
      drawHull(ctx, mirror(wing), { ...pale, light: pale.base, base: pale.base }, { rimWidth: 1.1, rimAlpha: 0.4, spec: false });
      stripe(ctx, [[-33, -12.6], [-33.2, -18.6], [-29, -18.2], [-29, -12.8]], pale.accentHot, pale.accent);
      stripe(ctx, [[33, -12.6], [33.2, -18.6], [29, -18.2], [29, -12.8]], pale.accentHot, pale.accent);
      seam(ctx, [[-9, -10.6], [-20, -13.4], [-30, -15]], 0.5, 1.1);
      seam(ctx, [[9, -10.6], [20, -13.4], [30, -15]], 0.5, 1.1);

      // Twin engine booms.
      for (const sx of [-1, 1]) {
        const boom: Pt[] = [
          [sx * 10.4, 20], [sx * 12.4, 9], [sx * 12.8, -4], [sx * 12.4, -17], [sx * 13.2, -27],
          [sx * 20, -27], [sx * 21.2, -17], [sx * 21.6, -4], [sx * 21.4, 10], [sx * 19.6, 21],
        ];
        drawHull(ctx, boom, sx < 0 ? pale : { ...pale, light: pale.base, base: pale.base }, { rimWidth: sx < 0 ? 1.7 : 1.1, rimAlpha: sx < 0 ? 1 : 0.45 });
        drawHull(ctx, [[sx * 11.4, 20], [sx * 18.4, 21], [sx * 16, 26.4], [sx * 13.4, 25]], radomeOf(pale), { detail: false, rimWidth: 1, edgeWidth: 1.05 });
        drawHull(ctx, [[sx * 14.2, -26.4], [sx * 19.4, -26.4], [sx * 18.6, -31.6], [sx * 15, -31.6]], nozzleOf(pale), { detail: false, rimWidth: 1, edgeWidth: 1.05 });
        lamp(ctx, sx * 16.8, -29.4, 1.5, pale.accent);
      }

      // Central pod with canopy.
      drawHull(
        ctx,
        [[0, 29], [-4.6, 20], [-6.2, 8], [-6.6, -6], [-5.6, -15.6], [-2.6, -19.6], [2.6, -19.6], [5.6, -15.6], [6.6, -6], [6.2, 8], [4.6, 20]],
        pale,
        { rimWidth: 2.1, edgeWidth: 1.35 },
      );
      drawHull(ctx, [[0, 29], [-4.6, 20], [-2.8, 16.4], [0, 15.6], [2.8, 16.4], [4.6, 20]], radomeOf(pale), { detail: false, rimWidth: 1.1, edgeWidth: 1.05 });
      probeDown(ctx, 0, 29, 7, pale.metalLight);
      drawGlass(ctx, [[0, 13.6], [-3.4, 8.6], [-3, 2], [0, -0.6], [3, 2], [3.4, 8.6]], pale, 1.4);
      seam(ctx, [[0, 12], [0, -14]], 0.4, 1);
      drawHull(ctx, [[-2.8, -18], [2.8, -18], [2.2, -23], [-2.2, -23]], nozzleOf(pale), { detail: false, rimWidth: 1, edgeWidth: 1.05 });

      // Underwing rockets.
      hardpointMissile(ctx, -26.6, -9.6, 19, Math.PI - 0.06, pale.accent, time);
      hardpointMissile(ctx, 26.6, -9.6, 19, Math.PI + 0.06, pale.accent, time);
      lamp(ctx, -34, -16, 1.4, pale.rim);
      lamp(ctx, 34, -16, 1.4, pale.rim);
      break;
    }

    /* --------------------- SPLINTER — micro delta jet ----------------------- */
    case "shard": {
      pbrFlame(ctx, 0, -12.4, 10 + 3 * Math.sin(time * 34), 2.8, -1, time * 44 + 0.8);

      drawHull(ctx, [[1.6, -7], [5.4, -15.6], [7, -15], [2.8, -5.6]], { ...pale, light: pale.dark, base: pale.dark }, { detail: false, rimWidth: 0.7, rimAlpha: 0.4, edgeWidth: 1.05 });
      drawHull(ctx, [[-1.6, -7], [-5.4, -15.6], [-7, -15], [-2.8, -5.6]], pale, { detail: false, rimWidth: 1, edgeWidth: 1.05 });

      const wing: Pt[] = [[-3.2, 2.4], [-11.6, -2.8], [-13, -8.4], [-3.8, -7]];
      drawHull(ctx, wing, pale, { rimWidth: 1.5 });
      drawHull(ctx, mirror(wing), { ...pale, light: pale.base, base: pale.base }, { rimWidth: 0.9, rimAlpha: 0.4, spec: false });
      stripe(ctx, [[-12.2, -5.8], [-10.6, -5.6], [-10.2, -7.8], [-11.8, -8]], pale.accentHot, pale.accent);
      stripe(ctx, [[12.2, -5.8], [10.6, -5.6], [10.2, -7.8], [11.8, -8]], pale.accentHot, pale.accent);

      drawHull(ctx, [[0, 18], [-2.4, 11], [-3.8, 2], [-3.8, -7], [-2.6, -12.6], [0, -14.4], [2.6, -12.6], [3.8, -7], [3.8, 2], [2.4, 11]], pale, { rimWidth: 1.7, edgeWidth: 1.2 });
      drawHull(ctx, [[0, 18], [-2.4, 11], [-1.5, 8.8], [0, 8.2], [1.5, 8.8], [2.4, 11]], radomeOf(pale), { detail: false, rimWidth: 0.9, edgeWidth: 0.95 });
      drawGlass(ctx, [[0, 8.4], [-1.9, 5.4], [-1.8, 2.2], [0, 0.6], [1.8, 2.2], [1.9, 5.4]], pale, 1.2);
      drawHull(ctx, [[-2, -12.6], [2, -12.6], [1.6, -16.6], [-1.6, -16.6]], nozzleOf(pale), { detail: false, rimWidth: 0.9, edgeWidth: 0.95 });
      lamp(ctx, 0, -14.8, 1.3, pale.accent);
      break;
    }

    /* ---------------- BASTION — twin-engine armoured gunship ---------------- */
    case "turret": {
      pbrFlame(ctx, -20.4, -25.6, 19 + 3 * Math.sin(time * 25), 4.4, -1, time * 33);
      pbrFlame(ctx, 20.4, -25.6, 19 + 3 * Math.sin(time * 27 + 1.1), 4.4, -1, time * 35 + 1);

      // Canted twin tails.
      for (const sx of [-1, 1]) {
        drawHull(
          ctx,
          sx < 0
            ? [[-6.4, -19], [-12.6, -35.4], [-16, -34.4], [-9.4, -17.4]]
            : [[6.4, -19], [12.6, -35.4], [16, -34.4], [9.4, -17.4]],
          { ...pale, light: sx < 0 ? pale.light : pale.base, base: pale.base },
          { detail: false, rimWidth: 1.3, edgeWidth: 1.25 },
        );
      }
      // Horizontal stabilizers.
      for (const sx of [-1, 1]) {
        drawHull(
          ctx,
          sx < 0
            ? [[-5, -25], [-21, -30.6], [-21.6, -26.6], [-6, -21.4]]
            : [[5, -25], [21, -30.6], [21.6, -26.6], [6, -21.4]],
          { ...pale, light: sx < 0 ? pale.light : pale.base, base: pale.base },
          { detail: false, rimWidth: 1.2, edgeWidth: 1.2 },
        );
      }

      // Straight wings.
      const wing: Pt[] = [[-7.4, 5], [-35, 9.6], [-36.2, 0], [-8.6, -12]];
      drawHull(ctx, wing, pale, { rimWidth: 2 });
      drawHull(ctx, mirror(wing), { ...pale, light: pale.base, base: pale.base }, { rimWidth: 1.2, rimAlpha: 0.4, spec: false });
      stripe(ctx, [[-35.2, 8.8], [-35.6, 4], [-30, 3.4], [-30, 7.8]], pale.accentHot, pale.accent);
      stripe(ctx, [[35.2, 8.8], [35.6, 4], [30, 3.4], [30, 7.8]], pale.accentHot, pale.accent);
      seam(ctx, [[-10, -6], [-22, -1.6], [-32, 2.2]], 0.5, 1.15);
      seam(ctx, [[10, -6], [22, -1.6], [32, 2.2]], 0.5, 1.15);

      // Engine nacelles slung on the wings.
      for (const sx of [-1, 1]) {
        drawHull(
          ctx,
          [[sx * 15.4, 4.6], [sx * 25.4, 5.6], [sx * 25.8, -8], [sx * 24.6, -20.6], [sx * 16.6, -20.6], [sx * 15, -8]],
          { ...pale, light: sx < 0 ? pale.light : pale.base, base: pale.base },
          { detail: false, rimWidth: 1.6, edgeWidth: 1.3 },
        );
        drawHull(ctx, [[sx * 17.4, -20], [sx * 23.8, -20], [sx * 22.8, -26.4], [sx * 18.4, -26.4]], nozzleOf(pale), { detail: false, rimWidth: 1, edgeWidth: 1.05 });
        lamp(ctx, sx * 20.6, -24, 1.6, pale.accent);
        seam(ctx, [[sx * 17.4, 2], [sx * 23.8, 3.2]], 0.45, 1.1);
      }

      // Armoured fuselage.
      drawHull(
        ctx,
        [[0, 32], [-5.2, 23], [-7.6, 11], [-8.6, -2], [-8.2, -15], [-6.2, -24], [-2.8, -29], [2.8, -29], [6.2, -24], [8.2, -15], [8.6, -2], [7.6, 11], [5.2, 23]],
        pale,
        { rimWidth: 2.4, edgeWidth: 1.4 },
      );
      drawHull(ctx, [[0, 32], [-5.2, 23], [-3.4, 19.4], [0, 18.4], [3.4, 19.4], [5.2, 23]], radomeOf(pale), { detail: false, rimWidth: 1.2, edgeWidth: 1.1 });
      drawGlass(ctx, [[0, 16.6], [-4, 11.6], [-3.6, 5], [0, 2.2], [3.6, 5], [4, 11.6]], pale, 1.45);
      seam(ctx, [[-6.6, 6], [-7, -8], [-5.8, -20]], 0.5, 1.15);
      seam(ctx, [[6.6, 6], [7, -8], [5.8, -20]], 0.5, 1.15);
      seam(ctx, [[-3, 28], [3, 28]], 0.45, 1.05);

      // Twin cannon barrels under the nose.
      for (const sx of [-1, 1]) {
        drawHull(
          ctx,
          [[sx * 6.6, 18], [sx * 9.8, 18], [sx * 9.2, 36], [sx * 7.4, 36]],
          { ...pale, base: pale.metalLight, light: "#e3ecff", dark: pale.metalDark, deep: pale.deep, rim: pale.rim },
          { detail: false, rimWidth: 1, edgeWidth: 1.05 },
        );
        stripe(ctx, [[sx * 6.2, 33.6], [sx * 10, 33.6], [sx * 10, 37], [sx * 6.2, 37]], pale.accentHot, pale.accent);
        lamp(ctx, sx * 8.3, 38, 1.5, pale.accent);
      }

      // Engine nozzles at the tail.
      for (const sx of [-1, 1]) {
        drawHull(ctx, [[sx * 2.4, -28], [sx * 7, -28], [sx * 6.4, -33.4], [sx * 3, -33.4]], nozzleOf(pale), { detail: false, rimWidth: 1, edgeWidth: 1.05 });
        lamp(ctx, sx * 4.7, -31.4, 1.4, pale.accent);
      }

      // Underwing missiles.
      hardpointMissile(ctx, -29.6, -2.4, 18, Math.PI - 0.05, pale.accent, time);
      hardpointMissile(ctx, 29.6, -2.4, 18, Math.PI + 0.05, pale.accent, time);
      lamp(ctx, -35.4, 5, 1.4, pale.rim);
      lamp(ctx, 35.4, 5, 1.4, pale.rim);
      break;
    }

    /* ------------------- SABRE — Choir dogfighter (new kind) ---------------- */
    case "dogfighter": {
      pbrFlame(ctx, 0, -24.4, 16 + 3.4 * Math.sin(time * 30), 4, -1, time * 40);

      // Canted twin tail fins.
      drawHull(ctx, [[2.2, -13], [8.8, -29], [11.8, -27.8], [4.5, -11.4]], { ...pale, light: pale.dark, base: pale.dark }, { detail: false, rimWidth: 0.8, rimAlpha: 0.4, edgeWidth: 1.2 });
      drawHull(ctx, [[-2.2, -13], [-8.8, -29], [-11.8, -27.8], [-4.5, -11.4]], pale, { detail: false, rimWidth: 1.2, edgeWidth: 1.2 });

      // Horizontal stabilators.
      for (const sx of [-1, 1]) {
        drawHull(
          ctx,
          sx < 0
            ? [[-4.4, -20], [-16, -26], [-16.8, -22.4], [-5.2, -17]]
            : [[4.4, -20], [16, -26], [16.8, -22.4], [5.2, -17]],
          { ...pale, light: sx < 0 ? pale.light : pale.base, base: pale.base },
          { detail: false, rimWidth: 1.1, edgeWidth: 1.15 },
        );
      }

      // Swept dogfight wings.
      const wing: Pt[] = [[-6, 4], [-24.4, -6.4], [-28.6, -15], [-26.8, -20.4], [-7.8, -11], [-6, -2]];
      drawHull(ctx, wing, pale, { rimWidth: 2 });
      drawHull(ctx, mirror(wing), { ...pale, light: pale.base, base: pale.base }, { rimWidth: 1.1, rimAlpha: 0.4, spec: false });
      stripe(ctx, [[-27, -16.6], [-25, -15.2], [-21.8, -18.6], [-23.4, -19.8]], pale.accentHot, pale.accent);
      stripe(ctx, [[27, -16.6], [25, -15.2], [21.8, -18.6], [23.4, -19.8]], pale.accentHot, pale.accent);
      seam(ctx, [[-9, 0], [-17, -5.4], [-24, -11]], 0.5, 1.1);
      seam(ctx, [[9, 0], [17, -5.4], [24, -11]], 0.5, 1.1);

      // LERX strakes into the fuselage.
      const lerx: Pt[] = [[-5.6, 14], [-11.4, 4], [-8.6, 0.4], [-5.4, 6]];
      drawHull(ctx, lerx, { ...pale, light: pale.light, base: pale.base }, { rimWidth: 1.4 });
      drawHull(ctx, mirror(lerx), { ...pale, light: pale.base, base: pale.base }, { rimWidth: 1, rimAlpha: 0.4 });

      // Fuselage, radome, probe.
      drawHull(
        ctx,
        [[0, 31], [-3.2, 22], [-5, 11], [-5.8, -1], [-5.6, -13], [-4, -21.6], [0, -24.4], [4, -21.6], [5.6, -13], [5.8, -1], [5, 11], [3.2, 22]],
        pale,
        { rimWidth: 2.3, edgeWidth: 1.4 },
      );
      drawHull(ctx, [[0, 31], [-3.2, 22], [-2.1, 18.6], [0, 17.8], [2.1, 18.6], [3.2, 22]], radomeOf(pale), { detail: false, rimWidth: 1.2, edgeWidth: 1.05 });
      probeDown(ctx, 0, 31, 8, pale.metalLight);

      // Canopy + panel work.
      drawGlass(ctx, [[0, 16.4], [-3.1, 11.4], [-2.9, 4.6], [0, 1.8], [2.9, 4.6], [3.1, 11.4]], pale, 1.4);
      seam(ctx, [[-5, 7], [-5.3, -5], [-4.5, -16]], 0.5, 1.05);
      seam(ctx, [[5, 7], [5.3, -5], [4.5, -16]], 0.5, 1.05);

      // Engine nozzle + lamps + underwing missiles.
      drawHull(ctx, [[-3.1, -21.4], [3.1, -21.4], [2.5, -27.4], [-2.5, -27.4]], nozzleOf(pale), { detail: false, rimWidth: 1, edgeWidth: 1.05 });
      lamp(ctx, 0, -24.8, 1.6, pale.accent);
      hardpointMissile(ctx, -19.6, -6.4, 19, Math.PI - 0.05, pale.accent, time);
      hardpointMissile(ctx, 19.6, -6.4, 19, Math.PI + 0.05, pale.accent, time);
      lamp(ctx, -27.6, -17.4, 1.4, pale.rim);
      lamp(ctx, 27.6, -17.4, 1.4, pale.rim);
      break;
    }

    /* ----------------- WASP — alien-army interceptor (new kind) ------------- */
    case "wasp": {
      const glowC = pale.rim;
      pbrFlame(ctx, -4.8, -20.4, 15 + 3 * Math.sin(time * 30), 3.2, -1, time * 40);
      pbrFlame(ctx, 4.8, -20.4, 15 + 3 * Math.sin(time * 33 + 1.3), 3.2, -1, time * 42 + 1);

      // Trailing tendrils.
      tendril(ctx, -5, -15, 16, 4.4, time, 0.4, glowC);
      tendril(ctx, 5, -15, 16, 4.4, time, 2.1, glowC);

      // Scythe wings with glowing veins.
      const wing: Pt[] = [[-5.4, 7.6], [-17.6, 3.4], [-30.4, -8.6], [-29.4, -15.6], [-22, -14.6], [-9.4, -7.4], [-5.2, -3.4]];
      glow(ctx, -24, -10, 26, glowC, 0.18);
      drawHull(ctx, wing, pale, { rimWidth: 2, edgeWidth: 1.4 });
      glow(ctx, 24, -10, 26, glowC, 0.18);
      drawHull(ctx, mirror(wing), { ...pale, light: pale.base, base: pale.base }, { rimWidth: 1.2, rimAlpha: 0.45, spec: false });
      for (const sx of [-1, 1]) {
        seam(ctx, [[sx * 9, -2.4], [sx * 18, -7.4], [sx * 26, -12.4]], 0.5, 1.1);
        lamp(ctx, sx * 24, -8.6, 1.3, glowC);
        lamp(ctx, sx * 29, -12.4, 1.5, glowC);
      }

      // Carapace hull.
      drawHull(
        ctx,
        [[0, 32], [-4.6, 22], [-6.8, 8], [-6.4, -6], [-4.6, -15], [0, -20.4], [4.6, -15], [6.4, -6], [6.8, 8], [4.6, 22]],
        pale,
        { rimWidth: 2.3, edgeWidth: 1.45 },
      );
      // Mandible spikes.
      for (const sx of [-1, 1]) {
        drawHull(ctx, sx < 0 ? [[-5.6, 16], [-10.4, 27], [-6.6, 23.4]] : [[5.6, 16], [10.4, 27], [6.6, 23.4]], pale, { detail: false, rimWidth: 1.2, edgeWidth: 1.2 });
      }
      // Ribbed seams.
      seam(ctx, [[-6, 4], [0, 7.4], [6, 4]], 0.42, 1.1);
      seam(ctx, [[-5.6, -6], [0, -2.6], [5.6, -6]], 0.42, 1.1);
      seam(ctx, [[-3.4, -12], [0, -9], [3.4, -12]], 0.4, 1.05);

      // The great alien eye.
      alienEye(ctx, 0, 15.4, 5.4, glowC, time, 1.3);

      // Twin exhausts.
      for (const sx of [-1, 1]) {
        drawHull(ctx, [[sx * 2.2, -16.6], [sx * 7, -16.6], [sx * 6.4, -21.6], [sx * 2.8, -21.6]], nozzleOf(pale), { detail: false, rimWidth: 1, edgeWidth: 1.05 });
        lamp(ctx, sx * 4.6, -19.4, 1.4, glowC);
      }
      // Tail fins.
      for (const sx of [-1, 1]) {
        drawHull(
          ctx,
          sx < 0 ? [[-4.4, -14], [-10, -27.6], [-12.6, -26.4], [-6, -12.4]] : [[4.4, -14], [10, -27.6], [12.6, -26.4], [6, -12.4]],
          { ...pale, light: sx < 0 ? pale.light : pale.base, base: pale.base },
          { detail: false, rimWidth: 1.2, edgeWidth: 1.2 },
        );
      }
      break;
    }

    /* ---------------- MARAUDER — alien-army heavy bomber (new kind) ---------- */
    case "marauder": {
      const glowC = pale.rim;
      pbrFlame(ctx, 0, -32, 22 + 4 * Math.sin(time * 24), 5.4, -1, time * 30);
      pbrFlame(ctx, -18.4, -30.4, 19 + 3 * Math.sin(time * 27 + 1), 4.4, -1, time * 33 + 1);
      pbrFlame(ctx, 18.4, -30.4, 19 + 3 * Math.sin(time * 29 + 2), 4.4, -1, time * 35 + 2);

      // Trailing tendrils.
      tendril(ctx, -25, -15, 20, 5.6, time, 0.9, glowC);
      tendril(ctx, 25, -15, 20, 5.6, time, 2.6, glowC);

      // Broad biomech flying wing.
      const outline: Pt[] = [
        [0, 37], [-6, 31], [-15, 23], [-27, 15], [-41, 5], [-44, -8], [-38, -17.6], [-27, -16], [-17, -10], [-11, -20],
        [-6.4, -30], [0, -32], [6.4, -30], [11, -20], [17, -10], [27, -16], [38, -17.6], [44, -8], [41, 5], [27, 15], [15, 23], [6, 31],
      ];
      glow(ctx, -30, -6, 42, glowC, 0.18);
      glow(ctx, 30, -6, 42, glowC, 0.18);
      drawHull(ctx, outline, pale, { rimWidth: 2.8, edgeWidth: 1.6, spec: true });

      // Armoured spine ridge.
      drawHull(
        ctx,
        [[0, 32], [-5, 24], [-7.4, 10], [-7.4, -6], [-5.4, -18], [-2.4, -24], [2.4, -24], [5.4, -18], [7.4, -6], [7.4, 10], [5, 24]],
        { ...pale, light: pale.light, base: pale.base, dark: pale.dark },
        { rimWidth: 1.8, edgeWidth: 1.2 },
      );

      // Wing ribs and glowing pods.
      for (const sx of [-1, 1]) {
        seam(ctx, [[sx * 10, 20], [sx * 22, 8], [sx * 36, -2]], 0.45, 1.25);
        seam(ctx, [[sx * 12, -6], [sx * 26, -4], [sx * 39, -9]], 0.45, 1.2);
        seam(ctx, [[sx * 16, 4], [sx * 24, -10]], 0.4, 1.1);
        glow(ctx, sx * 28, 2, 20, glowC, 0.3 + 0.14 * Math.sin(time * 3 + sx));
        lamp(ctx, sx * 28, 2, 2.8, glowC);
        glow(ctx, sx * 36.4, 8, 16, glowC, 0.28 + 0.14 * Math.sin(time * 3.4 + sx * 2));
        lamp(ctx, sx * 36.4, 8, 2.2, glowC);
        lamp(ctx, sx * 39.4, -13, 1.6, glowC);
      }

      // Maw-sensor prow.
      drawHull(ctx, [[0, 37], [-7.6, 27.6], [-4, 25.6], [0, 27], [4, 25.6], [7.6, 27.6]], { ...pale, light: pale.dark, base: pale.dark, dark: pale.deep, deep: pale.deep, rim: glowC }, { rimWidth: 1.4, edgeWidth: 1.3 });
      ctx.save();
      ctx.fillStyle = pale.accentHot;
      ctx.strokeStyle = "rgba(5,8,18,0.7)";
      ctx.lineWidth = 0.9;
      for (const [tx0, ty0, tx1, ty1, tx2, ty2] of [
        [-6.4, 28.6, -4.4, 31.4, -2.4, 28.6],
        [-1.2, 28.8, 0.6, 31.8, 2.2, 28.8],
        [4.2, 28.6, 6, 31.2, 7, 28.2],
      ] as const) {
        ctx.beginPath();
        ctx.moveTo(tx0, ty0);
        ctx.lineTo(tx1, ty1);
        ctx.lineTo(tx2, ty2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();

      // Central sensor eye.
      alienEye(ctx, 0, 12, 7.4, glowC, time, 0.6);
      alienEye(ctx, -12.6, 19.6, 3.4, glowC, time, 2.4);
      alienEye(ctx, 12.6, 19.6, 3.4, glowC, time, 3.7);

      // Triple engines.
      for (const [ex, ey, ew] of [
        [-18.4, -27.6, 4.6],
        [0, -29.6, 5.2],
        [18.4, -27.6, 4.6],
      ] as const) {
        drawHull(ctx, [[ex - ew, ey], [ex + ew, ey], [ex + ew * 0.84, ey - 5.4], [ex - ew * 0.84, ey - 5.4]], nozzleOf(pale), { detail: false, rimWidth: 1.1, edgeWidth: 1.15 });
        lamp(ctx, ex, ey - 2.8, 1.7, glowC);
      }
      break;
    }

    default:
      break;
  }

  ctx.restore();
}

/* -------------------------------------------------------------------------- */
/*                      Boss: RIFT LEVIATHAN (alien horror)                   */
/* -------------------------------------------------------------------------- */

export interface BossArt {
  x: number;
  y: number;
  time: number;
  rot?: number;
  flash?: number;
  hpRatio: number;
  /** Sector tier: drives colour skin, size and eye state. */
  tier?: number;
  /** Fight phase 0..2: armour grows as the fight turns brutal. */
  phase?: number;
}

type MonsterSkin = {
  pal: Pal;
  glow: string;
  glowHot: string;
  sclera: string;
  iris: string;
  pupil: string;
  maw: string;
};

/** Four bioluminescent skins, cycled by sector tier. */
const MONSTER_SKINS: readonly MonsterSkin[] = [
  {
    pal: {
      light: "#ece1ff",
      base: "#8f61dc",
      dark: "#3e2484",
      deep: "#170b34",
      rim: "#9df0ff",
      accent: "#7df9ff",
      accentHot: "#eaffff",
      metalLight: "#c9b3f0",
      metalDark: "#1b1233",
      glassTop: "#f6ffd9",
      glassMid: "#b6ff5c",
      glassBot: "#2f5a12",
    },
    glow: "#7df9ff",
    glowHot: "#eaffff",
    sclera: "#f2ffc9",
    iris: "#7df9ff",
    pupil: "#04060f",
    maw: "#1a0a26",
  },
  {
    pal: {
      light: "#e2fff2",
      base: "#3fbf9c",
      dark: "#176a5e",
      deep: "#082a2c",
      rim: "#c9ffb0",
      accent: "#b6ff5c",
      accentHot: "#f4ffd9",
      metalLight: "#8fe0c4",
      metalDark: "#0e2622",
      glassTop: "#f6ffd9",
      glassMid: "#b6ff5c",
      glassBot: "#2f5a12",
    },
    glow: "#b6ff5c",
    glowHot: "#f6ffd9",
    sclera: "#fff6c9",
    iris: "#ffd75c",
    pupil: "#04060f",
    maw: "#0d1a12",
  },
  {
    pal: {
      light: "#ffe0d6",
      base: "#d84a5a",
      dark: "#7a1f3c",
      deep: "#300a1c",
      rim: "#ffb199",
      accent: "#ffd75c",
      accentHot: "#fff3d0",
      metalLight: "#e3a3a3",
      metalDark: "#240d16",
      glassTop: "#fff0cf",
      glassMid: "#ffb04a",
      glassBot: "#7a2a12",
    },
    glow: "#ffb04a",
    glowHot: "#fff3d0",
    sclera: "#fff0c9",
    iris: "#ffb648",
    pupil: "#0a0410",
    maw: "#1c0812",
  },
  {
    pal: {
      light: "#dcd6ff",
      base: "#5a6ad8",
      dark: "#26308a",
      deep: "#0d1238",
      rim: "#ff9ae0",
      accent: "#ff6ad5",
      accentHot: "#ffe0f6",
      metalLight: "#a3b0f0",
      metalDark: "#0e1330",
      glassTop: "#ffe9ff",
      glassMid: "#ff8ad8",
      glassBot: "#5a1a5a",
    },
    glow: "#ff8ad8",
    glowHot: "#ffe9ff",
    sclera: "#ffe9ff",
    iris: "#ff6ad5",
    pupil: "#05050f",
    maw: "#120a2a",
  },
];

const MANTLE_PTS: readonly Pt[] = [
  [0, -92],
  [16, -85],
  [34, -71],
  [52, -49],
  [64, -23],
  [70, 3],
  [68, 27],
  [58, 46],
  [44, 58],
  [30, 64],
  [15, 61],
  [0, 65],
  [-15, 61],
  [-30, 64],
  [-44, 58],
  [-58, 46],
  [-68, 27],
  [-70, 3],
  [-64, -23],
  [-52, -49],
  [-34, -71],
  [-16, -85],
];

/** One writhing tentacle, root at (baseX, baseY), drawn nose-up local space. */
function octoArm(
  ctx: CanvasRenderingContext2D,
  baseX: number,
  baseY: number,
  baseAng: number,
  len: number,
  baseW: number,
  pal: Pal,
  skin: MonsterSkin,
  time: number,
  seed: number,
  curl: number,
  back: boolean,
): void {
  const SEG = 9;
  const spine: Pt[] = [];
  const dirs: Pt[] = [];
  const widths: number[] = [];
  let x = baseX;
  let y = baseY;
  for (let i = 0; i <= SEG; i += 1) {
    const k = i / SEG;
    const ang =
      baseAng +
      Math.sin(time * 1.9 + seed * 1.7 - k * 2.6) * 0.32 * (0.2 + k) +
      curl * k * k +
      Math.sin(time * 1.1 + seed) * 0.12 * k;
    if (i > 0) {
      const step = len / SEG;
      x += Math.sin(ang) * step;
      y += Math.cos(ang) * step;
    }
    spine.push([x, y]);
    dirs.push([Math.sin(ang), Math.cos(ang)]);
    widths.push(baseW * Math.pow(1 - k, 0.72) + 2.6);
  }

  const left: Pt[] = [];
  const right: Pt[] = [];
  for (let i = 0; i <= SEG; i += 1) {
    const px = spine[i][0];
    const py = spine[i][1];
    const dx = dirs[i][0];
    const dy = dirs[i][1];
    const nx = dy;
    const ny = -dx;
    const w = widths[i];
    left.push([px + nx * w, py + ny * w]);
    right.push([px - nx * w, py - ny * w]);
  }
  right.reverse();
  const poly: Pt[] = [...left, ...right];
  drawHull(
    ctx,
    poly,
    back ? { ...pal, light: pal.dark, base: pal.dark, dark: pal.deep } : pal,
    {
      detail: false,
      rimWidth: back ? 0.8 : 1.3,
      rimAlpha: back ? 0.3 : 0.85,
      edgeWidth: back ? 1.3 : 1.6,
      spec: false,
    },
  );

  // Suction cups along the underside.
  if (!back) {
    for (let i = 2; i <= SEG - 1; i += 1) {
      const px = spine[i][0];
      const py = spine[i][1];
      const dx = dirs[i][0];
      const dy = dirs[i][1];
      const nx = dy;
      const ny = -dx;
      const w = widths[i];
      const side = i % 2 === 0 ? 1 : -1;
      const cx = px + nx * w * 0.4 * side;
      const cy = py + ny * w * 0.4 * side;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(1.2, w * 0.3), 0, TAU);
      ctx.fillStyle = skin.glow;
      ctx.fill();
      ctx.strokeStyle = "rgba(5,8,18,0.75)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  const tipX = spine[SEG][0];
  const tipY = spine[SEG][1];
  if (!back) glow(ctx, tipX, tipY, 11, skin.glow, 0.35);
  ctx.beginPath();
  ctx.arc(tipX, tipY, back ? 1.6 : 2.2, 0, TAU);
  ctx.fillStyle = skin.glowHot;
  ctx.fill();
}

/**
 * The RIFT LEVIATHAN: an octopus-like alien horror with a great slit eye,
 * a toothed maw, glowing pustules and eight writhing tentacles. The mantle
 * sits on (x, y); the tentacles fan out below it toward the defender.
 */
export function drawBossVector(ctx: CanvasRenderingContext2D, art: BossArt): void {
  const { x, y, time, rot = 0, flash = 0, hpRatio } = art;
  const fightPhase = Math.min(2, Math.max(0, Math.round(art.phase ?? 0)));
  const tier = Math.max(1, Math.round(art.tier ?? 1));
  const skin = MONSTER_SKINS[(tier - 1) % MONSTER_SKINS.length];
  const pal = tintPal(skin.pal, flash);
  const pulse = 0.5 + 0.5 * Math.sin(time * 4.1);
  const scale = 1.2 + Math.min(0.22, (tier - 1) * 0.035);
  const rage = hpRatio < 0.35;
  const t = time * (rage ? 1.4 : 1) + tier * 0.7;
  const iris = rage ? "#ff7a3a" : skin.iris;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(scale, scale);

  // Sickly alien halo.
  glow(ctx, 0, 16, 200, skin.glow, 0.14 + (rage ? 0.09 : 0) + 0.04 * pulse);

  // Tentacle layout: eight arms fanned from the skirt.
  const arms = Array.from({ length: 8 }, (_, i) => {
    const side = i - 3.5;
    return {
      baseX: side * 13.2,
      baseY: 40 - Math.abs(side) * 1.6,
      ang: side * 0.3,
      len: 102 - Math.abs(side) * 5 + (i % 2) * 7,
      w: 12.5 - Math.abs(side) * 0.9,
      seed: i * 1.83 + 0.6,
      curl: Math.sin(i * 2.1 + 0.4) * 0.52 + side * 0.05,
    };
  });

  // Rear arms sit behind the mantle.
  for (const idx of [0, 7, 1, 6]) {
    const a = arms[idx];
    octoArm(ctx, a.baseX, a.baseY, a.ang, a.len, a.w, pal, skin, t, a.seed, a.curl, true);
  }

  // Cuttlefish-like head fins behind the mantle.
  drawHull(ctx, [[-46, -62], [-84, -46], [-96, -20], [-68, -26], [-52, -40]], pal, {
    detail: false,
    rimWidth: 1.8,
    edgeWidth: 1.6,
  });
  drawHull(ctx, [[46, -62], [84, -46], [96, -20], [68, -26], [52, -40]], { ...pal, light: pal.base, base: pal.base }, {
    detail: false,
    rimWidth: 1,
    rimAlpha: 0.35,
    edgeWidth: 1.6,
  });

  // Mantle with PBR shading.
  drawHull(ctx, MANTLE_PTS, pal, { rimWidth: 3, edgeWidth: 2, spec: true });

  // Phase armour: grown plates (II) and a spike crown (III) as the fight turns.
  if (fightPhase >= 1) {
    const platePal: Pal = {
      ...pal,
      light: "#c9cede",
      base: "#5d6a86",
      dark: "#232c49",
      deep: "#0d1224",
      rim: skin.glow,
    };
    drawHull(ctx, [[-52, -52], [-30, -66], [-16, -58], [-24, -40], [-44, -38]], platePal, { rimWidth: 1.6, edgeWidth: 1.6 });
    drawHull(ctx, [[52, -52], [30, -66], [16, -58], [24, -40], [44, -38]], platePal, { rimWidth: 1.6, edgeWidth: 1.6 });
    drawHull(ctx, [[-16, -66], [16, -66], [11, -52], [-11, -52]], platePal, { rimWidth: 1.6, edgeWidth: 1.6 });
  }
  if (fightPhase >= 2) {
    for (const [sx, sy, len] of [[-34, -68, 17], [-17, -76, 21], [0, -80, 24], [17, -76, 21], [34, -68, 17]] as const) {
      drawHull(
        ctx,
        [[sx - 5, sy + 8], [sx + 5, sy + 8], [sx, sy - len]],
        { ...pal, light: pal.light, base: pal.base },
        { detail: false, rimWidth: 1.2, edgeWidth: 1.3 },
      );
    }
  }

  // Skin folds.
  seam(ctx, [[-26, -84], [-42, -56], [-50, -24]], 0.32, 1.3);
  seam(ctx, [[26, -84], [42, -56], [50, -24]], 0.32, 1.3);
  seam(ctx, [[-58, 34], [-40, 50], [-20, 56]], 0.3, 1.2);
  seam(ctx, [[58, 34], [40, 50], [20, 56]], 0.3, 1.2);

  // Bioluminescent pustules.
  const spots: ReadonlyArray<readonly [number, number, number, boolean]> = [
    [-44, -40, 6.2, true],
    [44, -38, 5.6, true],
    [-54, 2, 4.4, false],
    [56, 6, 4.8, false],
    [-38, 34, 4, false],
    [40, 36, 3.6, false],
    [-22, -64, 3.4, false],
    [22, -62, 4.2, true],
    [0, -76, 3, false],
  ];
  for (const [sx, sy, r, lit] of spots) {
    if (lit) glow(ctx, sx, sy, r * 4.2, skin.glow, 0.3 + 0.2 * pulse);
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, TAU);
    ctx.fillStyle = withAlpha(skin.glow, 0.25);
    ctx.fill();
    ctx.strokeStyle = "rgba(6,9,20,0.55)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(sx - r * 0.22, sy - r * 0.26, r * 0.36, 0, TAU);
    ctx.fillStyle = skin.glowHot;
    ctx.fill();
  }

  // Smaller side eyes.
  for (const [ex, ey, er] of [
    [-46, -14, 7.4],
    [46, -16, 6.2],
    [-34, -50, 3.6],
    [36, -52, 3.2],
  ] as const) {
    ctx.beginPath();
    ctx.arc(ex, ey, er + 1.6, 0, TAU);
    ctx.fillStyle = "rgba(6,8,18,0.9)";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ex, ey, er, 0, TAU);
    const eg = ctx.createRadialGradient(ex - er * 0.3, ey - er * 0.3, 0, ex, ey, er);
    eg.addColorStop(0, skin.sclera);
    eg.addColorStop(1, withAlpha(iris, 0.85));
    ctx.fillStyle = eg;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(ex, ey, er * 0.34, er * 0.74, 0, 0, TAU);
    ctx.fillStyle = skin.pupil;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ex - er * 0.3, ey - er * 0.34, er * 0.2, 0, TAU);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
  }

  // Toothy maw.
  const mawPts: Pt[] = [
    [-25, 36],
    [-11, 29],
    [0, 32],
    [11, 29],
    [25, 36],
    [19, 52],
    [0, 60],
    [-19, 52],
  ];
  drawHull(
    ctx,
    mawPts,
    { ...pal, light: "#3a1a44", base: skin.maw, dark: "#0d0516", deep: "#05020a", rim: skin.glow },
    { rimWidth: 1.2, rimAlpha: 0.7, edgeWidth: 1.6, detail: false },
  );
  glow(ctx, 0, 47, 16, rage ? "#ff7a3a" : "#b6ff5c", 0.4 + 0.25 * pulse);
  ctx.save();
  ctx.fillStyle = "#f4ffd9";
  ctx.strokeStyle = "rgba(6,9,20,0.7)";
  ctx.lineWidth = 1;
  for (const [tx0, ty0, tx1, ty1, tx2, ty2] of [
    [-20, 36, -13, 45, -7, 36.5],
    [-4, 33.5, 2, 38.5, 4.5, 31.5],
    [8, 34.5, 13, 44, 18, 36],
    [-13, 52, -7, 44, -2, 54],
    [4, 55, 9, 45, 14, 52],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(tx0, ty0);
    ctx.lineTo(tx1, ty1);
    ctx.lineTo(tx2, ty2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  // The great eye.
  glow(ctx, 0, -18, 62, iris, 0.2 + 0.12 * pulse);
  ctx.beginPath();
  ctx.arc(0, -18, 31, 0, TAU);
  ctx.fillStyle = "rgba(5,7,16,0.92)";
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, -18, 27, 0, TAU);
  ctx.clip();
  const sg = ctx.createRadialGradient(-9, -28, 2, 0, -18, 30);
  sg.addColorStop(0, "#ffffff");
  sg.addColorStop(0.45, skin.sclera);
  sg.addColorStop(1, withAlpha(iris, 0.75));
  ctx.fillStyle = sg;
  ctx.fillRect(-32, -50, 64, 64);
  ctx.strokeStyle = "rgba(122,26,42,0.4)";
  ctx.lineWidth = 1.1;
  for (const [vx, vy, vx2, vy2] of [
    [-24, -6, -15, -13],
    [-22, -32, -14, -25],
    [24, -8, 15, -15],
    [20, -34, 12, -26],
    [-6, -44, -2, -34],
    [10, -42, 5, -33],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(vx, vy);
    ctx.lineTo((vx + vx2) / 2 + 2, (vy + vy2) / 2);
    ctx.lineTo(vx2, vy2);
    ctx.stroke();
  }
  const lookX = 3 + Math.sin(time * 0.7) * 3.5;
  const lookY = -16 + Math.cos(time * 0.9) * 2.2;
  const ig = ctx.createRadialGradient(lookX, lookY, 3, lookX, lookY, 15.5);
  ig.addColorStop(0, "#fff6cf");
  ig.addColorStop(0.42, iris);
  ig.addColorStop(1, "#0a1a2a");
  ctx.beginPath();
  ctx.arc(lookX, lookY, 15.5, 0, TAU);
  ctx.fillStyle = ig;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(lookX, lookY, 4.6, 13.2, 0, 0, TAU);
  ctx.fillStyle = skin.pupil;
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.ellipse(-10, -29, 6.4, 3.8, -0.6, 0, TAU);
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(9, -8, 2.4, 0, TAU);
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, -18, 27, 0, TAU);
  ctx.strokeStyle = "rgba(5,8,18,0.92)";
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Front arms hang over the mantle skirt.
  for (const idx of [2, 5, 3, 4]) {
    const a = arms[idx];
    octoArm(ctx, a.baseX, a.baseY, a.ang, a.len, a.w, pal, skin, t, a.seed, a.curl, false);
  }

  ctx.restore();
}

/* -------------------------------------------------------------------------- */
/*                                  Missiles                                  */
/* -------------------------------------------------------------------------- */

/** Homing missile. Local +y is the direction of travel; call with the heading. */
export function drawMissile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  heading: number,
  time: number,
  seed = 0,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(heading);

  pbrFlame(ctx, 0, -13, 26 + 4 * Math.sin(time * 43 + seed), 3.6, -1, time * 50 + seed);

  // Fins.
  drawHull(ctx, [[-3.4, -8], [-8, -17], [-3.4, -14]], { ...POD, base: POD.dark, light: POD.base }, { detail: false, rimWidth: 1 });
  drawHull(ctx, [[3.4, -8], [8, -17], [3.4, -14]], { ...POD, base: POD.dark, light: POD.base }, { detail: false, rimWidth: 1 });

  // Body and nose cone.
  drawHull(ctx, [[-3.8, -15], [3.8, -15], [4.4, 4], [3, 13], [0, 18], [-3, 13], [-4.4, 4]], POD, {
    detail: true,
    rimWidth: 1.6,
    edgeWidth: 1.15,
  });
  drawHull(ctx, [[-3.2, 8], [3.2, 8], [0, 19]], { ...POD, base: "#ff5a3c", light: "#ffb59e", dark: "#a0203a", deep: "#4a0f24", rim: "#ffd0b0" }, {
    detail: false,
    rimWidth: 1.2,
  });
  stripe(ctx, [[-4.4, 2], [4.4, 2], [4.2, 5.4], [-4.2, 5.4]], POD.accentHot, POD.accent);
  seam(ctx, [[0, -13], [0, 2]], 0.5, 1);

  lamp(ctx, 0, 14, 1.3, "#ffd0b0");
  glow(ctx, 0, 19, 20, "#ff9b5a", 0.45);

  ctx.restore();
}

/* -------------------------------------------------------------------------- */
/*                                  Pickups                                   */
/* -------------------------------------------------------------------------- */

export type PickupArtType = "power" | "repair" | "missile" | "laser" | "aegis" | "overdrive" | "ghost" | "magnet";

type PickupSpec = {
  accent: string;
  label: string;
  pal: Pal;
};

function pickupPal(light: string, base: string, dark: string, deep: string, rim: string, glowMid: string, glowBot: string): Pal {
  return {
    light,
    base,
    dark,
    deep,
    rim,
    accent: light,
    accentHot: "#ffffff",
    metalLight: "#cfe6ff",
    metalDark: "#16203a",
    glassTop: "#ffffff",
    glassMid: glowMid,
    glassBot: glowBot,
  };
}

const PICKUP_SPECS: Record<PickupArtType, PickupSpec> = {
  power: {
    accent: COLORS.lime,
    label: "PWR",
    pal: pickupPal("#f6ffd0", "#c9ff4a", "#6f9a1e", "#2c4310", "#f4ffc0", "#f0ffc0", "#7ea32a"),
  },
  repair: {
    accent: COLORS.cyan,
    label: "FIX",
    pal: pickupPal("#e4ffff", "#5fe6ff", "#197b96", "#083246", "#d2fdff", "#d6feff", "#1e7f9c"),
  },
  missile: {
    accent: "#ffb04a",
    label: "MSL",
    pal: pickupPal("#fff3dc", "#ffb648", "#b06a12", "#4a2a08", "#ffe3b0", "#ffd68a", "#c07a1c"),
  },
  laser: {
    accent: "#ff6a4a",
    label: "LAS",
    pal: pickupPal("#ffe7e0", "#ff6a4a", "#a72c24", "#430f14", "#ffc9b8", "#ffb09a", "#b83a2c"),
  },
  aegis: {
    accent: "#c9a6ff",
    label: "SHD",
    pal: pickupPal("#f6ecff", "#b78cff", "#5b3aab", "#231348", "#e3c6ff", "#d9bcff", "#6f4cc4"),
  },
  overdrive: {
    accent: "#ff7847",
    label: "OVR",
    pal: pickupPal("#ffeee2", "#ff8c52", "#b03a1c", "#43100c", "#ffc4a3", "#ffb98c", "#c25224"),
  },
  ghost: {
    accent: "#e3b8ff",
    label: "GST",
    pal: pickupPal("#faf0ff", "#d9a8ff", "#7a4bb3", "#2c1545", "#f0dcff", "#e8ccff", "#8a5fc0"),
  },
  magnet: {
    accent: "#5cff9d",
    label: "MAG",
    pal: pickupPal("#eafff2", "#52e88f", "#1c7a44", "#0a2e1a", "#c2ffd9", "#a5ffc6", "#2c9e5f"),
  },
};

/** Powerup capsule: rotating rings, glossy gem body, white-hot icon and an ID tag. */
export function drawPickupVector(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  type: PickupArtType,
  time: number,
): void {
  const spec = PICKUP_SPECS[type] ?? PICKUP_SPECS.power;
  const accent = spec.accent;
  const pulse = 0.5 + 0.5 * Math.sin(time * 4.6 + x * 0.01);

  const hex: Pt[] = [];
  for (let i = 0; i < 6; i += 1) {
    const a = Math.PI / 6 + (i * Math.PI) / 3;
    hex.push([Math.cos(a) * 22, Math.sin(a) * 22]);
  }

  ctx.save();
  ctx.translate(x, y);

  // Halo and rotating light arcs.
  glow(ctx, 0, 0, 62, accent, 0.3 + 0.18 * pulse);

  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.rotate(time * 1.25);
  ctx.lineCap = "round";
  for (let i = 0; i < 3; i += 1) {
    const start = i * (TAU / 3);
    ctx.strokeStyle = withAlpha(accent, 0.22);
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(0, 0, 32 + pulse, start, start + 0.95);
    ctx.stroke();
    ctx.strokeStyle = withAlpha("#ffffff", 0.85);
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, 32 + pulse, start, start + 0.95);
    ctx.stroke();
  }
  ctx.restore();

  // Gem capsule.
  drawHull(ctx, hex, spec.pal, { rimWidth: 2.2, edgeWidth: 1.5 });
  seam(ctx, [[Math.cos(Math.PI / 6) * 14, Math.sin(Math.PI / 6) * 14], [-Math.cos(Math.PI / 6) * 14, Math.sin(Math.PI / 6) * 14]], 0.45, 1.1);

  // Icon.
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.shadowColor = accent;
  ctx.shadowBlur = 10;
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  if (type === "power") {
    ctx.moveTo(-7.6, 4.4);
    ctx.lineTo(0, -3.4);
    ctx.lineTo(7.6, 4.4);
    ctx.moveTo(-7.6, -4.6);
    ctx.lineTo(0, -12.4);
    ctx.lineTo(7.6, -4.6);
  } else if (type === "repair") {
    ctx.moveTo(-8.6, 0);
    ctx.lineTo(8.6, 0);
    ctx.moveTo(0, -8.6);
    ctx.lineTo(0, 8.6);
  } else if (type === "missile") {
    // Nose-up rocket.
    ctx.moveTo(0, -13);
    ctx.lineTo(4.6, -4);
    ctx.lineTo(4.6, 5.4);
    ctx.lineTo(-4.6, 5.4);
    ctx.lineTo(-4.6, -4);
    ctx.closePath();
    ctx.moveTo(-4.6, 3);
    ctx.lineTo(-8.2, 8.6);
    ctx.moveTo(4.6, 3);
    ctx.lineTo(8.2, 8.6);
    ctx.moveTo(-2.2, 10);
    ctx.lineTo(0, 13.6);
    ctx.lineTo(2.2, 10);
  } else if (type === "overdrive") {
    // Double speed chevrons.
    ctx.moveTo(-7, 6);
    ctx.lineTo(0, -1.5);
    ctx.lineTo(7, 6);
    ctx.moveTo(-7, -3.4);
    ctx.lineTo(0, -10.9);
    ctx.lineTo(7, -3.4);
  } else if (type === "ghost") {
    // Watching eye.
    ctx.moveTo(-9.6, 0);
    ctx.quadraticCurveTo(0, -8.4, 9.6, 0);
    ctx.quadraticCurveTo(0, 8.4, -9.6, 0);
    ctx.moveTo(-2.8, 0);
    ctx.arc(0, 0, 2.8, 0, Math.PI * 2);
  } else if (type === "magnet") {
    // Horseshoe magnet.
    ctx.moveTo(-7.4, -8.6);
    ctx.lineTo(-7.4, 2.4);
    ctx.quadraticCurveTo(-7.4, 8.8, 0, 8.8);
    ctx.quadraticCurveTo(7.4, 8.8, 7.4, 2.4);
    ctx.lineTo(7.4, -8.6);
    ctx.moveTo(-7.4, -3.2);
    ctx.lineTo(-3.4, -3.2);
    ctx.moveTo(3.4, -3.2);
    ctx.lineTo(7.4, -3.2);
  } else if (type === "laser") {
    // Lightning bolt.
    ctx.moveTo(3, -13);
    ctx.lineTo(-6, 1.4);
    ctx.lineTo(-0.8, 1.4);
    ctx.lineTo(-3, 13);
    ctx.lineTo(6.4, -1.6);
    ctx.lineTo(0.8, -1.6);
    ctx.closePath();
  } else {
    // Aegis shield with a core chevron.
    ctx.moveTo(0, -12.4);
    ctx.lineTo(9, -8.4);
    ctx.lineTo(9, 1.6);
    ctx.lineTo(0, 12);
    ctx.lineTo(-9, 1.6);
    ctx.lineTo(-9, -8.4);
    ctx.closePath();
    ctx.moveTo(-3.8, -0.4);
    ctx.lineTo(0, -4.4);
    ctx.lineTo(3.8, -0.4);
  }
  ctx.stroke();
  ctx.restore();

  const label = spec.label;
  ctx.font = `800 12px ${FONT_MONO}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = accent;
  ctx.shadowBlur = 12;
  ctx.fillStyle = "#ffffff";
  ctx.fillText(label, 0, 49);
  ctx.shadowBlur = 0;

  ctx.restore();
}

/* -------------------------------------------------------------------------- */
/*                              Sea buoys (objectives)                        */
/* -------------------------------------------------------------------------- */

export type BuoyKind = "relay" | "jammer";

/** A storm-tossed sea buoy: relay (amber) or Choir jammer (violet-red). */
export function drawBuoyVector(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  kind: BuoyKind,
  time: number,
  flash = 0,
): void {
  const relay = kind === "relay";
  const accent = relay ? "#ffb648" : "#ff5a7a";
  const blink = 0.5 + 0.5 * Math.sin(time * (relay ? 2.2 : 3.4) + x * 0.01);
  const hot = flash > 0;

  ctx.save();
  ctx.translate(x, y);

  // Water rings in the swell.
  ctx.save();
  ctx.strokeStyle = "rgba(140,190,230,0.28)";
  ctx.lineWidth = 1.4;
  for (const [rx, ry, ph] of [[30, 8, 0], [21, 5.6, 1.4]] as const) {
    const wob = 1 + 0.08 * Math.sin(time * 1.7 + ph);
    ctx.beginPath();
    ctx.ellipse(0, 17, rx * wob, ry * wob, 0, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();

  // Mast + crossbar + antenna.
  ctx.save();
  ctx.strokeStyle = "#8d99ba";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -6);
  ctx.lineTo(0, -30);
  ctx.moveTo(-8, -24);
  ctx.lineTo(8, -24);
  ctx.stroke();
  ctx.restore();
  if (!relay) {
    // Jammer dish, slowly sweeping.
    ctx.save();
    ctx.translate(0, -19);
    ctx.rotate(Math.sin(time * 0.9 + x * 0.02) * 0.7);
    ctx.beginPath();
    ctx.arc(0, 0, 7, -0.9, 0.9);
    ctx.strokeStyle = "#c9a6ff";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  // Beacon lamp.
  glow(ctx, 0, -33, 26, accent, 0.25 + blink * 0.4);
  ctx.beginPath();
  ctx.arc(0, -33, 4.4, 0, TAU);
  ctx.fillStyle = hot ? "#ffffff" : accent;
  ctx.fill();
  ctx.strokeStyle = "rgba(5,8,18,0.85)";
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Buoy hull riding the swell.
  const hullPal: Pal = {
    light: hot ? "#ffffff" : "#aebadd",
    base: hot ? "#ffe9d2" : relay ? "#5a6c9e" : "#6a4a72",
    dark: "#232c49",
    deep: "#0d1224",
    rim: accent,
    accent,
    accentHot: "#fff3d0",
    metalLight: "#8b9cc6",
    metalDark: "#141a2c",
    glassTop: "#fff",
    glassMid: accent,
    glassBot: "#333",
  };
  drawHull(
    ctx,
    [[-15, 2], [15, 2], [10, 14], [4, 18], [-4, 18], [-10, 14]],
    hullPal,
    { rimWidth: 1.8, edgeWidth: 1.5 },
  );
  drawHull(ctx, [[-6, -8], [6, -8], [4, 2], [-4, 2]], hullPal, { detail: false, rimWidth: 1.2, edgeWidth: 1.1 });
  stripe(ctx, [[-14, 6], [14, 6], [13, 9], [-13, 9]], accent, accent);

  ctx.restore();
}

/* -------------------------------------------------------------------------- */
/*                     MOTE — little support drone (not a jet)                */
/* -------------------------------------------------------------------------- */

/**
 * MOTE: a palm-sized support drone that orbits you from Pilot Level 2.
 * Saucer body, glass dome with a watching eye, rotating sensor ring and
 * twin micro-turrets — unmistakably a robot buddy, not an aircraft.
 */
export function drawSupportDrone(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  time: number,
  glowColor: string,
): void {
  const bob = Math.sin(time * 2.3) * 2.2;
  ctx.save();
  ctx.translate(x, y + bob);

  // Hover glow + downwash.
  glow(ctx, 0, 10, 26, glowColor, 0.22);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = withAlpha(glowColor, 0.35);
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(0, 12, 15 + Math.sin(time * 9) * 2, 4.5, 0, 0, TAU);
  ctx.stroke();
  ctx.restore();

  // Rotating sensor ring.
  ctx.save();
  ctx.rotate(Math.sin(time * 1.3) * 0.4);
  ctx.strokeStyle = withAlpha(glowColor, 0.75);
  ctx.lineWidth = 1.6;
  ctx.setLineDash([5, 6]);
  ctx.beginPath();
  ctx.ellipse(0, 0, 17, 6.5, 0, 0, TAU);
  ctx.stroke();
  ctx.restore();

  // Saucer body.
  const pal: Pal = {
    light: "#eef4ff",
    base: "#93a8d6",
    dark: "#3d4a72",
    deep: "#141a2c",
    rim: glowColor,
    accent: glowColor,
    accentHot: "#ffffff",
    metalLight: "#b9c7e6",
    metalDark: "#1a2033",
    glassTop: "#ffffff",
    glassMid: glowColor,
    glassBot: "#1c3a4d",
  };
  drawHull(ctx, [[-12, 0], [-7, -5], [7, -5], [12, 0], [7, 5], [-7, 5]], pal, {
    rimWidth: 1.6,
    edgeWidth: 1.2,
  });
  // Glass dome + eye.
  drawGlass(ctx, [[0, -13], [-4.6, -8], [-3.8, -4.6], [0, -3.4], [3.8, -4.6], [4.6, -8]], pal, 1.2);
  lamp(ctx, 0, -8.6, 1.9, glowColor);
  // Twin micro-turrets.
  for (const sx of [-1, 1]) {
    drawHull(ctx, [[sx * 12, -1], [sx * 15.4, 0.6], [sx * 12.4, 2.6]], pal, {
      detail: false,
      rimWidth: 0.7,
      edgeWidth: 0.9,
    });
    lamp(ctx, sx * 15.2, 1.2, 1, glowColor);
  }
  // Little skids.
  ctx.save();
  ctx.strokeStyle = "rgba(160,180,220,0.8)";
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(-6, 5);
  ctx.lineTo(-7.6, 9);
  ctx.moveTo(6, 5);
  ctx.lineTo(7.6, 9);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}
