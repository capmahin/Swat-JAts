/**
 * The Ash Shelf in 3D: an endless archipelago built in tiles around the player,
 * with ocean, sky, clouds, rain and working lighthouses.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { made } from "./ahead";
import { AIR, AIR_FN, installAir, SKY_FN, type Sky, skyTexture, solveSky, writeSky } from "./atmosphere";
import { Cloudscape, SHADE_FN } from "./cloudscape";
import { Pool, settled, Sheets } from "./bundle";
import { detail } from "./detail";
import { Mirror } from "./mirror";
import { lit } from "./lights";
import type { Bump } from "./riding";
import { DECK, LAMP_HEAD, lampGeometry, meterUv, railGeometry, ROAD_Y, roadGap, roadIndex, roadInTile, roadPlace, roadPoint, Traffic, wind } from "./roads";
import type { Pbr } from "./surfaces";
import { groundHeight, SEG, TILE, tileHeights } from "./terrain";
import { Clouds } from "./clouds";
import { fbm, hash2 } from "./textures";
import { cleared, Town } from "./town";
import { MAX_BEAMS } from "./volumetric";
import { Horizon } from "./varnish";
import { Wake, WAKE_FN } from "./wake";

export { groundHeight };

// Every material built after this shows haze from real scattering instead of flat fog.
installAir();

const RADIUS = 4;

type C3 = readonly [number, number, number];

/** Weather and time of day. Colors are linear light values. */
export interface Look {
  /** Shown to the player when this weather moves in. */
  name: string;
  zenith: C3;
  horizon: C3;
  glow: C3;
  sea: C3;
  light: C3;
  /** Direction towards the sun or moon. */
  sun: C3;
  fog: number;
  stars: number;
  cloud: C3;
  cloudShade: C3;
  ambient: number;
  rain: number;
  /** Snow lying on the land, 0 to 1: more brings the snow line down from the peaks to the shore. */
  snow: number;
  /** Snow in the air, 0 to 1. */
  flakes: number;
  /** How often lightning strikes, 0 for never. */
  bolts: number;
  lamps: number;
  /** How much of the sky the clouds take, 0 to 1. */
  cover: number;
  /** Underside of the clouds, in metres. */
  cloudY: number;
  /** Dust in the air: more makes the sun redder and its glow wider. */
  dust: number;
  /** How far weather hides the scattered sky behind the colours given here. */
  murk: number;
  /** Haze: all through the air, and lying in the valleys, per metre. */
  air: number;
  valley: number;
  /** Height of the waves in metres. */
  swell: number;
}

/** The menu's own sunset first, then the weathers that take turns in flight. */
export const LOOKS: readonly Look[] = [
  { name: "RED DUSK", zenith: [0.05, 0.06, 0.2], horizon: [0.5, 0.24, 0.24], glow: [3.0, 0.8, 0.18], sea: [0.012, 0.028, 0.055], light: [3.9, 1.7, 0.75], sun: [0.55, 0.095, -0.81], fog: 0.00016, stars: 0.4, cloud: [1.9, 0.72, 0.36], cloudShade: [0.2, 0.11, 0.22], ambient: 0.9, rain: 0, snow: 0.1, flakes: 0, bolts: 0, lamps: 1, cover: 0.64, cloudY: 480, dust: 2.4, murk: 0.15, air: 0.00004, valley: 0.00022, swell: 1.6 },
  // Black water, white peaks, cloud hanging low; what light there is comes from a hidden moon.
  { name: "NIGHT STORM", zenith: [0.018, 0.026, 0.042], horizon: [0.085, 0.105, 0.135], glow: [0.16, 0.2, 0.27], sea: [0.002, 0.005, 0.009], light: [0.6, 0.74, 1.0], sun: [0.52, 0.42, -0.74], fog: 0.0004, stars: 0, cloud: [0.2, 0.235, 0.29], cloudShade: [0.022, 0.029, 0.042], ambient: 0.62, rain: 0.35, snow: 0.72, flakes: 0.35, bolts: 0.5, lamps: 1, cover: 0.9, cloudY: 440, dust: 1.5, murk: 0.99, air: 0.00012, valley: 0.0005, swell: 3.0 },
  { name: "THUNDER", zenith: [0.03, 0.036, 0.046], horizon: [0.115, 0.135, 0.15], glow: [0.15, 0.17, 0.18], sea: [0.003, 0.009, 0.011], light: [0.6, 0.68, 0.76], sun: [0.45, 0.5, -0.74], fog: 0.0005, stars: 0, cloud: [0.21, 0.235, 0.26], cloudShade: [0.03, 0.037, 0.047], ambient: 0.85, rain: 1, snow: 0, flakes: 0, bolts: 1, lamps: 1, cover: 1, cloudY: 400, dust: 2, murk: 0.98, air: 0.00018, valley: 0.0006, swell: 3.3 },
  { name: "BLOOD SUNSET", zenith: [0.03, 0.02, 0.05], horizon: [0.26, 0.07, 0.055], glow: [2.8, 0.42, 0.1], sea: [0.012, 0.01, 0.02], light: [3.0, 0.82, 0.32], sun: [0.55, 0.075, -0.81], fog: 0.0003, stars: 0.35, cloud: [1.35, 0.3, 0.14], cloudShade: [0.075, 0.032, 0.06], ambient: 0.75, rain: 0, snow: 0, flakes: 0, bolts: 0.12, lamps: 1, cover: 0.76, cloudY: 500, dust: 3, murk: 0.62, air: 0.0001, valley: 0.0005, swell: 2.0 },
  { name: "MOONLIGHT", zenith: [0.012, 0.022, 0.058], horizon: [0.05, 0.08, 0.14], glow: [0.55, 0.68, 0.95], sea: [0.003, 0.012, 0.026], light: [0.85, 1.05, 1.5], sun: [0.5, 0.3, -0.81], fog: 0.0002, stars: 1.1, cloud: [0.34, 0.41, 0.56], cloudShade: [0.022, 0.032, 0.062], ambient: 0.6, rain: 0, snow: 0.3, flakes: 0, bolts: 0, lamps: 1, cover: 0.52, cloudY: 480, dust: 0.8, murk: 0.99, air: 0.00006, valley: 0.0005, swell: 1.4 },
  { name: "SNOWFALL", zenith: [0.13, 0.155, 0.2], horizon: [0.27, 0.31, 0.37], glow: [0.36, 0.38, 0.42], sea: [0.008, 0.022, 0.034], light: [0.95, 1.05, 1.25], sun: [0.5, 0.34, -0.8], fog: 0.0005, stars: 0, cloud: [0.42, 0.46, 0.53], cloudShade: [0.12, 0.145, 0.19], ambient: 0.95, rain: 0, snow: 1, flakes: 1, bolts: 0, lamps: 1, cover: 0.94, cloudY: 420, dust: 1.5, murk: 0.95, air: 0.00024, valley: 0.0007, swell: 1.8 },
  { name: "GOLDEN EVENING", zenith: [0.035, 0.11, 0.3], horizon: [0.34, 0.45, 0.6], glow: [1.7, 0.8, 0.32], sea: [0.006, 0.036, 0.062], light: [3.1, 2.2, 1.45], sun: [0.52, 0.12, -0.83], fog: 0.0003, stars: 0.4, cloud: [1.3, 0.92, 0.66], cloudShade: [0.17, 0.22, 0.35], ambient: 0.95, rain: 0, snow: 0, flakes: 0, bolts: 0, lamps: 1, cover: 0.62, cloudY: 540, dust: 1.8, murk: 0.1, air: 0.00009, valley: 0.00046, swell: 1.6 },
  { name: "CLEAR SKY", zenith: [0.06, 0.2, 0.58], horizon: [0.48, 0.68, 0.88], glow: [1.6, 1.2, 0.75], sea: [0.006, 0.07, 0.12], light: [4.3, 3.9, 3.3], sun: [0.5, 0.42, -0.7], fog: 0.00022, stars: 0, cloud: [1.5, 1.45, 1.38], cloudShade: [0.42, 0.54, 0.72], ambient: 1.2, rain: 0, snow: 0, flakes: 0, bolts: 0, lamps: 0, cover: 0.55, cloudY: 380, dust: 0.8, murk: 0.05, air: 0.00006, valley: 0.0003, swell: 1.2 },
  // The sunset of the boats: a low gold sun under a blue sky, and clear dark water.
  { name: "GOLD SUNSET", zenith: [0.035, 0.075, 0.23], horizon: [0.5, 0.3, 0.26], glow: [3.6, 1.15, 0.26], sea: [0.003, 0.019, 0.034], light: [4.6, 2.3, 0.95], sun: [0.55, 0.075, -0.81], fog: 0.00013, stars: 0.3, cloud: [2.3, 0.95, 0.46], cloudShade: [0.13, 0.11, 0.22], ambient: 0.85, rain: 0, snow: 0, flakes: 0, bolts: 0, lamps: 1, cover: 0.52, cloudY: 520, dust: 2.1, murk: 0.1, air: 0.00003, valley: 0.00012, swell: 2.0 },
];

/** The weather each story act opens with, by act number. */
export const ACT_WEATHER: readonly number[] = [0, 1, 2, 3, 4];

const smooth = (a: number, b: number, v: number): number => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Whether a road may pass through the column of tiles starting at x. */
const roadCrosses = (x: number, size: number): boolean => Math.abs(x + size / 2 - roadIndex(x + size / 2) * 2400) < 350 + size / 2;

/** The swell: direction, length in metres and share of the height of each wave. The same numbers move the water and what floats on it. */
const SWELL: ReadonlyArray<readonly [number, number, number, number]> = [
  [0.86, 0.51, 190, 0.42], [0.97, -0.24, 117, 0.27], [0.55, 0.84, 71, 0.16], [0.99, 0.12, 43, 0.1], [0.72, -0.69, 27, 0.06],
];
/** Steep waves the wind builds, only under a boat; from the air they would be wasted. Direction, length and height in metres. */
const WIND: ReadonlyArray<readonly [number, number, number, number]> = [
  [0.93, 0.37, 61, 0.8], [0.62, 0.78, 38, 0.55], [0.98, -0.2, 24, 0.34], [0.35, 0.94, 15.5, 0.19],
];
/** How far water moves sideways as a wave passes, as a share of its height: this sharpens the crests. */
const STEEP = 0.9;
/** The same for the waves of the wind: these stand almost at the point of breaking. */
const SHARP = 1.05;
/** Last wave in the sum that is long enough to throw a boat: the first one of the wind. */
const LONG = SWELL.length;
/** Both sets ready for the sum: direction, wave number, speed, height, sharpness. */
const SEA = [...SWELL.map(([x, z, l, a]) => [x, z, l, a, STEEP] as const), ...WIND.map(([x, z, l, a]) => [x, z, l, a, SHARP] as const)].map(([x, z, l, a, steep]) => [x, z, (Math.PI * 2) / l, Math.sqrt((9.81 * Math.PI * 2) / l), a, steep] as const);

const SKY = SKY_FN;
const FOG_FN = `
uniform float uFog;
float fogAmount(float d){ float f = d * uFog; return 1.0 - exp(-f * f); }`;

/** World position and normal for shaders that texture by position; works for instances too. */
const WORLD_VERT = `#include <begin_vertex>
  vec4 wp0 = vec4(transformed, 1.0); vec3 wn0 = objectNormal;
  #ifdef USE_INSTANCING
    wp0 = instanceMatrix * wp0; wn0 = mat3(instanceMatrix) * wn0;
  #endif
  vWp = (modelMatrix * wp0).xyz; vWn = mat3(modelMatrix) * wn0;`;

/** Ground surfaces blended by slope and height, projected so cliffs never stretch. */
const GROUND = `
varying vec3 vWp, vWn;
uniform sampler2D uNoise, tRock, tRockN, tGrass, tGrassN, tSand, tSandN;
uniform float uRain, uTime, uSnow; uniform vec3 uSun;
vec3 gNormal; float gRough;
${SHADE_FN}
vec3 gX, gY; /* Screen derivatives of the position, taken once so branches stay clean. */
vec4 T(sampler2D t, vec2 uv, vec2 dx, vec2 dy){ return textureGrad(t, uv, dx, dy); }
/* One rock layer at scale k: color, bump and roughness/cavity, reading only the sides that show. */
void layer(float k, vec3 w, inout vec3 col, inout vec3 bump, inout vec2 rc){
  vec3 p = vWp * k, x = gX * k, y = gY * k; col = bump = vec3(0.0); rc = vec2(0.0);
  if (w.x > 0.02) { vec4 n = T(tRockN, p.zy, x.zy, y.zy); col += T(tRock, p.zy, x.zy, y.zy).rgb * w.x; bump += vec3(0.0, n.y * 2.0 - 1.0, n.x * 2.0 - 1.0) * w.x; rc += n.ba * w.x; }
  if (w.y > 0.02) { vec4 n = T(tRockN, p.xz, x.xz, y.xz); col += T(tRock, p.xz, x.xz, y.xz).rgb * w.y; bump += vec3(n.x * 2.0 - 1.0, 0.0, n.y * 2.0 - 1.0) * w.y; rc += n.ba * w.y; }
  if (w.z > 0.02) { vec4 n = T(tRockN, p.xy, x.xy, y.xy); col += T(tRock, p.xy, x.xy, y.xy).rgb * w.z; bump += vec3(n.x * 2.0 - 1.0, n.y * 2.0 - 1.0, 0.0) * w.z; rc += n.ba * w.z; }
}
vec3 rockAt(vec3 n){
  vec3 w = pow(abs(n), vec3(4.0)); w /= w.x + w.y + w.z;
  vec3 wide, b2; vec2 r2; layer(1.0 / 143.0, w, wide, b2, r2);
  vec3 near = vec3(0.4), b1 = vec3(0.0); vec2 r1 = vec2(0.9, 0.8);
  float far = smoothstep(${detail.rock[0]}.0, ${detail.rock[1]}.0, length(vWp - cameraPosition));
  if (far < 1.0) { vec3 c; vec3 b; vec2 r; layer(1.0 / 26.0, w, c, b, r); near = mix(c, near * vec3(1.0, 0.96, 0.9), far); b1 = b * (1.0 - far); r1 = mix(r, r1, far); }
  gNormal = normalize(n + (b1 + b2 * 1.2) * 0.72);
  gRough = r1.x * 0.9;
  /* Beds of darker and rustier stone, bent a little so they never look ruled. */
  float bed = texture2D(uNoise, vec2(vWp.y / 170.0 + wide.g * 0.35, (vWp.x + vWp.z) / 2600.0)).b;
  vec3 tint = mix(vec3(0.33, 0.32, 0.31), vec3(0.56, 0.5, 0.43), smoothstep(0.34, 0.66, bed));
  return near * (0.5 + wide * 1.6) * tint * mix(1.0, r1.y * r2.y * 1.5, 0.9);
}
vec3 groundAt(vec3 n, float gully){
  gX = dFdx(vWp); gY = dFdy(vWp);
  gNormal = n; gRough = 0.9;
  /* Under water the vertex color is enough. */
  if (vWp.y < -1.2) return vec3(0.0);
  float A = T(uNoise, vWp.xz / 410.0, gX.xz / 410.0, gY.xz / 410.0).b, B = T(uNoise, vWp.xz / 61.0, gX.xz / 61.0, gY.xz / 61.0).b;
  /* Streams keep soil and grass in their beds; the ribs between them are washed bare. */
  float up = n.y + (A - 0.5) * 0.14 + (B - 0.5) * 0.16 - gully * 0.075;
  float kRock = max(1.0 - smoothstep(0.7, 0.84, up), smoothstep(210.0, 330.0, vWp.y + (A - 0.5) * 130.0));
  float kSand = (1.0 - smoothstep(3.0, 6.5, vWp.y + (B - 0.5) * 5.0)) * (1.0 - kRock * 0.7);
  /* Snow lies on ledges and slides off anything steep, so rock keeps showing through. */
  float fine = T(uNoise, vWp.zx / 23.0, gX.zx / 23.0, gY.zx / 23.0).a;
  float high = vWp.y + (A - 0.5) * 130.0 + (B - 0.5) * 60.0;
  float line = 250.0 * uSnow;
  float kSnow = smoothstep(265.0 - line, 335.0 - line, high - gully * 34.0) * smoothstep(0.6 - 0.24 * uSnow, 0.74 - 0.16 * uSnow, up + (fine - 0.5) * 0.34 + smoothstep(330.0, 460.0, high + line * 0.6) * 0.12);
  kSnow *= smoothstep(2.0, 6.0, vWp.y);
  vec3 c = vec3(0.0), soft = n; float rough = 0.95;
  if (kRock < 0.99) {
    if (kSand < 0.99) {
      vec4 gn = T(tGrassN, vWp.xz / 13.0, gX.xz / 13.0, gY.xz / 13.0), gw = T(tGrassN, vWp.zx / 71.0, gX.zx / 71.0, gY.zx / 71.0);
      c = T(tGrass, vWp.xz / 13.0, gX.xz / 13.0, gY.xz / 13.0).rgb * (0.4 + 2.6 * T(tGrass, vWp.zx / 71.0, gX.zx / 71.0, gY.zx / 71.0).g);
      c *= mix(vec3(0.72, 0.8, 0.72), vec3(1.24, 1.08, 0.82), smoothstep(0.35, 0.65, A)) * (0.85 + 0.65 * B);
      soft = normalize(n + vec3(gn.x - 0.5, 0.0, gn.y - 0.5) * 0.5 + vec3(gw.y - 0.5, 0.0, gw.x - 0.5) * 0.6);
    }
    if (kSand > 0.01) {
      vec4 sn = T(tSandN, vWp.xz / 9.0, gX.xz / 9.0, gY.xz / 9.0);
      /* The tide line stays dark and glossy. */
      float tide = 1.0 - smoothstep(0.4, 2.4, vWp.y + (B - 0.5) * 1.5);
      c = mix(c, T(tSand, vWp.xz / 9.0, gX.xz / 9.0, gY.xz / 9.0).rgb * mix(1.0, 0.45, tide), kSand);
      rough = mix(rough, mix(sn.b, 0.22, tide), kSand);
      soft = mix(soft, normalize(n + vec3(sn.x - 0.5, 0.0, sn.y - 0.5) * 0.9), kSand);
    }
  }
  if (kRock > 0.01) {
    vec3 stone = rockAt(n);
    /* Broken stone gathers in the gullies, paler and duller; rain keeps the deepest line dark. */
    stone *= mix(1.0, 0.62 + 0.7 * smoothstep(-0.75, 0.1, gully), smoothstep(25.0, 90.0, vWp.y)) * (1.0 + 0.22 * max(gully, 0.0));
    c = mix(c, stone, kRock); rough = mix(rough, gRough, kRock); soft = mix(soft, gNormal, kRock);
  }
  gNormal = normalize(soft); gRough = rough;
  c = mix(c, vec3(0.6, 0.68, 0.78) * (0.8 + 0.4 * fine), kSnow); gRough = mix(gRough, 0.62, kSnow); gNormal = normalize(mix(gNormal, n, kSnow * 0.35));
  /* Surf: a line of foam that runs up the beach and slides back. */
  if (vWp.y < 2.2) {
    float edge = vWp.y - 0.35 - 0.45 * sin(uTime * 0.55 + A * 25.0 + B * 9.0);
    float foam = smoothstep(-0.9, 0.0, edge) * (1.0 - smoothstep(0.0, 0.16, edge)) * smoothstep(0.25, 0.6, fine + 0.25 * smoothstep(-0.25, 0.05, edge));
    c = mix(c, vec3(0.72, 0.76, 0.78), foam * 0.85); gRough = mix(gRough, 0.7, foam);
  }
  /* Rain darkens the ground and gives it a sheen. */
  c *= 1.0 - uRain * 0.3; gRough = mix(gRough, gRough * 0.62, uRain);
  return c;
}`;

/**
 * The same ground for phones: one look per surface instead of three to six, taken from the side that faces the pixel
 * most, and the plain texture reads their graphics chips are quick at. Colors, snow, surf and rain are unchanged.
 */
const LEAN_GROUND = `
varying vec3 vWp, vWn;
uniform sampler2D uNoise, tRock, tRockN, tGrass, tGrassN, tSand, tSandN;
uniform float uRain, uTime, uSnow; uniform vec3 uSun;
vec3 gNormal, gX, gY; float gRough;
${SHADE_FN}
vec3 rockAt(vec3 n){
  vec3 w = abs(n); vec2 side = w.y > max(w.x, w.z) ? vWp.xz : w.x > w.z ? vWp.zy : vWp.xy;
  /* The side changes in a jump, so the size of a pixel is taken from the place itself. */
  vec2 sx = vec2(length(gX), 0.0), sy = vec2(0.0, length(gY));
  vec4 wn = textureGrad(tRockN, side / 143.0, sx / 143.0, sy / 143.0); vec3 wide = textureGrad(tRock, side / 143.0, sx / 143.0, sy / 143.0).rgb;
  vec3 near = vec3(0.4); vec4 nn = vec4(0.5, 0.5, 0.9, 0.8);
  float far = smoothstep(${detail.rock[0]}.0, ${detail.rock[1]}.0, length(vWp - cameraPosition));
  if (far < 1.0) { vec4 a = textureGrad(tRockN, side / 26.0, sx / 26.0, sy / 26.0); near = mix(textureGrad(tRock, side / 26.0, sx / 26.0, sy / 26.0).rgb, near, far); nn = mix(a, nn, far); }
  vec2 b = (nn.xy - 0.5) * 2.0 + (wn.xy - 0.5) * 2.4;
  gNormal = normalize(n + (w.y > max(w.x, w.z) ? vec3(b.x, 0.0, b.y) : w.x > w.z ? vec3(0.0, b.y, b.x) : vec3(b, 0.0)) * 0.72);
  gRough = nn.z * 0.9;
  float bed = texture2D(uNoise, vec2(vWp.y / 170.0 + wide.g * 0.35, (vWp.x + vWp.z) / 2600.0)).b;
  vec3 tint = mix(vec3(0.33, 0.32, 0.31), vec3(0.56, 0.5, 0.43), smoothstep(0.34, 0.66, bed));
  return near * (0.5 + wide * 1.6) * tint * mix(1.0, nn.w * wn.w * 1.5, 0.9);
}
vec3 groundAt(vec3 n, float gully){
  gX = dFdx(vWp); gY = dFdy(vWp);
  vec4 na = texture2D(uNoise, vWp.xz / 410.0), nb = texture2D(uNoise, vWp.xz / 61.0);
  vec2 g13 = vWp.xz / 13.0;
  gNormal = n; gRough = 0.9;
  if (vWp.y < -1.2) return vec3(0.0);
  float A = na.b, B = nb.b, fine = nb.a;
  float up = n.y + (A - 0.5) * 0.14 + (B - 0.5) * 0.16 - gully * 0.075;
  float kRock = max(1.0 - smoothstep(0.7, 0.84, up), smoothstep(210.0, 330.0, vWp.y + (A - 0.5) * 130.0));
  float kSand = (1.0 - smoothstep(3.0, 6.5, vWp.y + (B - 0.5) * 5.0)) * (1.0 - kRock * 0.7);
  float high = vWp.y + (A - 0.5) * 130.0 + (B - 0.5) * 60.0;
  float line = 250.0 * uSnow;
  float kSnow = smoothstep(265.0 - line, 335.0 - line, high - gully * 34.0) * smoothstep(0.6 - 0.24 * uSnow, 0.74 - 0.16 * uSnow, up + (fine - 0.5) * 0.34 + smoothstep(330.0, 460.0, high + line * 0.6) * 0.12);
  kSnow *= smoothstep(2.0, 6.0, vWp.y);
  vec3 c = vec3(0.0), soft = n; float rough = 0.95;
  if (kRock < 0.97) {
    if (kSand < 0.97) {
      c = texture2D(tGrass, g13).rgb * (0.4 + 2.6 * texture2D(tGrass, g13.yx * 0.18).g);
      c *= mix(vec3(0.72, 0.8, 0.72), vec3(1.24, 1.08, 0.82), smoothstep(0.35, 0.65, A)) * (0.85 + 0.65 * B);
      soft = normalize(n + vec3(nb.r - 0.5, 0.0, nb.g - 0.5) * 0.5);
    }
    if (kSand > 0.03) {
      float tide = 1.0 - smoothstep(0.4, 2.4, vWp.y + (B - 0.5) * 1.5);
      c = mix(c, texture2D(tSand, g13 * 1.44).rgb * mix(1.0, 0.45, tide), kSand);
      rough = mix(rough, mix(0.9, 0.22, tide), kSand);
    }
  }
  if (kRock > 0.03) {
    vec3 stone = rockAt(n);
    stone *= mix(1.0, 0.62 + 0.7 * smoothstep(-0.75, 0.1, gully), smoothstep(25.0, 90.0, vWp.y)) * (1.0 + 0.22 * max(gully, 0.0));
    c = mix(c, stone, kRock); rough = mix(rough, gRough, kRock); soft = mix(soft, gNormal, kRock);
  }
  gNormal = normalize(soft); gRough = rough;
  c = mix(c, vec3(0.6, 0.68, 0.78) * (0.8 + 0.4 * fine), kSnow); gRough = mix(gRough, 0.62, kSnow); gNormal = normalize(mix(gNormal, n, kSnow * 0.35));
  if (vWp.y < 2.2) {
    float edge = vWp.y - 0.35 - 0.45 * sin(uTime * 0.55 + A * 25.0 + B * 9.0);
    float foam = smoothstep(-0.9, 0.0, edge) * (1.0 - smoothstep(0.0, 0.16, edge)) * smoothstep(0.25, 0.6, fine + 0.25 * smoothstep(-0.25, 0.05, edge));
    c = mix(c, vec3(0.72, 0.76, 0.78), foam * 0.85); gRough = mix(gRough, 0.7, foam);
  }
  c *= 1.0 - uRain * 0.3; gRough = mix(gRough, gRough * 0.62, uRain);
  return c;
}`;

/**
 * Rough things on phones: the soft light of the sky, the sun and a simple sheen. The mirror image of the
 * sky would hardly show on bark and stone, and working it out is half of what such a pixel costs.
 */
const softSky = (frag: string): string =>
  detail.phone
    ? frag
        .replace("#include <lights_physical_pars_fragment>", `#include <lights_physical_pars_fragment>
          void directSoft(const in IncidentLight l, const in vec3 pos, const in vec3 n, const in vec3 v, const in vec3 cc, const in PhysicalMaterial m, inout ReflectedLight r){
            vec3 e = saturate(dot(n, l.direction)) * l.color; float a = m.roughness * m.roughness, h = saturate(dot(n, normalize(l.direction + v))), d = h * h * (a * a - 1.0) + 1.0;
            r.directSpecular += e * (0.0032 * a * a / (d * d * (0.3 + a))); r.directDiffuse += e * BRDF_Lambert(m.diffuseColor);
          }
          void skySoft(const in vec3 rad, const in vec3 irr, const in vec3 cc, const in vec3 pos, const in vec3 n, const in vec3 v, const in vec3 cn, const in PhysicalMaterial m, inout ReflectedLight r){
            r.indirectDiffuse += m.diffuseColor * irr * (0.96 * RECIPROCAL_PI);
          }
          #undef RE_Direct
          #define RE_Direct directSoft
          #undef RE_IndirectSpecular
          #define RE_IndirectSpecular skySoft`)
        .replace("#include <lights_fragment_maps>", "#if defined( USE_ENVMAP ) && defined( RE_IndirectDiffuse )\n iblIrradiance += getIBLIrradiance( geometryNormal );\n#endif")
    : frag;

/** Reads the planar mirror picture, bending the lookup by the surface ripple. */
const MIRROR_FN = `
uniform sampler2D uMirror; uniform mat4 uMirrorM;
vec4 mirrorAt(vec3 p, vec2 bend){
  vec4 m = uMirrorM * vec4(p, 1.0); vec2 uv = m.xy / max(m.w, 0.001) + bend;
  vec2 e = smoothstep(vec2(0.0), vec2(0.04), uv) * smoothstep(vec2(0.0), vec2(0.04), 1.0 - uv);
  return vec4(clamp(texture2D(uMirror, clamp(uv, 0.002, 0.998)).rgb, 0.0, 40.0), e.x * e.y * step(0.0, m.w));
}`;

interface Tile {
  group: THREE.Group;
  lamp: Lighthouse | null;
  /** Small things, hidden far away and in the mirror. */
  fine: THREE.Object3D[];
  forests: THREE.InstancedMesh[];
  /** Houses, piers and towers. */
  built: THREE.Object3D[];
  /** Surfaces that face the mirror and would block it. */
  flat: THREE.Object3D[];
  piers: THREE.Object3D | null;
  /** The land, in full and with a quarter of the triangles. Only phones have the second. */
  ground: THREE.Mesh;
  near: THREE.BufferGeometry;
  coarse: THREE.BufferGeometry | null;
  woods: THREE.InstancedMesh | null;
  /** Its pieces in the shared drawing jobs of phones. */
  slots: { far: number; road: number; beam: number };
  key: string;
  cx: number;
  cz: number;
}

/** The land with every second row and column left out: which points stay, and the triangles between them. The rim keeps all its points, so it fits both kinds of neighbours. */
let sparse: { from: number[]; index: number[] } | null = null;
function sparseGrid(): { from: number[]; index: number[] } {
  if (sparse) return sparse;
  const V = SEG + 1;
  const index: number[] = [];
  const seen = new Map<number, number>();
  const tri = (...p: number[]): void => p.forEach((i) => {
    if (!seen.has(i)) seen.set(i, seen.size);
    index.push(seen.get(i)!);
  });
  for (let j = 0; j < SEG; j += 2) {
    for (let i = 0; i < SEG; i += 2) {
      const at = (x: number, y: number): number => (j + y) * V + i + x;
      const [l, r, t, b] = [i === 0, i + 2 === SEG, j === 0, j + 2 === SEG];
      if (!(l || r || t || b)) {
        tri(at(0, 0), at(0, 2), at(2, 0));
        tri(at(2, 0), at(0, 2), at(2, 2));
        continue;
      }
      // Around the middle point, with an extra point on each side that lies on the rim.
      const ring = [at(0, 0), ...(l ? [at(0, 1)] : []), at(0, 2), ...(b ? [at(1, 2)] : []), at(2, 2), ...(r ? [at(2, 1)] : []), at(2, 0), ...(t ? [at(1, 0)] : [])];
      ring.forEach((p, k) => tri(at(1, 1), p, ring[(k + 1) % ring.length]));
    }
  }
  return (sparse = { from: [...seen.keys()], index });
}

function coarseLand(g: THREE.BufferGeometry, x: number, z: number): THREE.BufferGeometry {
  const { from, index } = sparseGrid();
  const out = pick(g, from, x, z);
  const y = out.getAttribute("position").array;
  const shown: number[] = [];
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i], index[i + 1], index[i + 2]];
    // The deep sea floor is never seen.
    if (y[a * 3 + 1] > -46 || y[b * 3 + 1] > -46 || y[c * 3 + 1] > -46) shown.push(a, b, c);
  }
  out.setIndex(shown);
  return out;
}

/** The listed points of a surface, moved to their place in the world. Without a list: all of them. */
function pick(g: THREE.BufferGeometry, from: number[] | null, x: number, z: number): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) {
    const [n, size, src] = [from ? from.length : a.count, a.itemSize, a.array];
    const array = new Float32Array(n * size);
    for (let i = 0; i < n; i += 1) {
      const at = (from ? from[i] : i) * size;
      for (let k = 0; k < size; k += 1) array[i * size + k] = src[at + k];
      if (name !== "position") continue;
      array[i * size] += x;
      array[i * size + 2] += z;
    }
    out.setAttribute(name, new THREE.BufferAttribute(array, size));
  }
  out.computeBoundingSphere();
  return out;
}

/** A trunk or a boulder, for whoever rides into it. `part`: where it stands in its list, as thinned-out woods leave out the last ones. */
interface Solid {
  x: number;
  z: number;
  r: number;
  top: number;
  tree: boolean;
  part: number;
}
const CELL = 20;

interface Lighthouse {
  beam: THREE.Group;
  phase: number;
}

/** Rings of water around the camera: small steps close by, wide ones toward the horizon. */
function seaGeometry(): THREE.BufferGeometry {
  const [RINGS, TURN] = detail.sea;
  // Fewer rings take wider steps, so the sea always reaches the horizon.
  const grow = 1.047 ** (171 / (RINGS - 1));
  const pos = new Float32Array((RINGS * TURN + 1) * 3);
  const idx: number[] = [];
  for (let r = 0; r < RINGS; r += 1) {
    const d = 4 * grow ** r + r * 0.4;
    for (let a = 0; a < TURN; a += 1) {
      const w = ((a + (r % 2) * 0.5) / TURN) * Math.PI * 2;
      const i = r * TURN + a + 1;
      pos.set([Math.cos(w) * d, 0, Math.sin(w) * d], i * 3);
      const next = r * TURN + ((a + 1) % TURN) + 1;
      if (r === 0) idx.push(0, next, i);
      else idx.push(i, i - TURN, next, next, i - TURN, next - TURN);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

export class World {
  public readonly group = new THREE.Group();
  public readonly sun = new THREE.DirectionalLight("#ffffff", 1);
  private readonly hemi = new THREE.HemisphereLight("#ffffff", "#20242c", 1);
  private readonly fog = new THREE.FogExp2("#000000", 0.0004);

  private readonly tiles = new Map<string, Tile | null>();
  private queue: Array<[number, number]> = [];
  private center = "";
  private poolsAt = "";
  /** The tile being built, on devices that spread it over several frames. */
  private job: { i: number; j: number; work: Generator<void, Tile | null> } | null = null;
  /** Everything on wheels: a town along the road, woods and rocks one can hit, a road that mirrors like water. */
  public riding = false;
  public town: Town | null = null;
  private readonly solids = new Map<string, Map<number, Solid[]>>();
  /** Share of the trees and small things drawn, lowered when a phone can't keep up. */
  public lush = 1;

  private readonly u: Record<string, THREE.IUniform>;
  private readonly dome: THREE.Mesh;
  private readonly ocean: THREE.Mesh;
  private readonly seabed: THREE.Mesh;
  private readonly clouds: Clouds;
  public readonly vapour: Cloudscape;
  private readonly skyTex = skyTexture();
  private readonly skies: Sky[];
  /** LOOKS with sky, sunlight and haze worked out by the scattering model. */
  private readonly looks: Look[];
  private readonly lut: Float32Array;
  private readonly airA: number[];
  private readonly airB: number[];
  private skyGoal: Sky;
  private readonly rain: THREE.LineSegments;
  private readonly snow: THREE.Mesh;
  public readonly mirror = new Mirror();
  /** Foam and ridges that boats and monsters leave on the water. */
  public readonly wake = new Wake();
  /** Land on the horizon, for whatever is mirrored in varnish and wet skin. */
  public readonly horizon = new Horizon(groundHeight);
  private readonly surf: Record<"rock" | "grass" | "sand" | "asphalt" | "rust" | "brick", Pbr>;
  private readonly land: THREE.MeshStandardMaterial;
  private readonly boulder: THREE.MeshStandardMaterial;
  private readonly boulderGeo: THREE.BufferGeometry;
  private readonly spruceGeo: THREE.BufferGeometry;
  private readonly leafGeo: THREE.BufferGeometry;
  private readonly treeMat: THREE.MeshStandardMaterial;
  private readonly bushGeo: THREE.BufferGeometry;
  private readonly farSpruce: THREE.BufferGeometry | null = null;
  private readonly farLeaf: THREE.BufferGeometry | null = null;
  private readonly roofGeo: THREE.BufferGeometry;
  private readonly steel: THREE.MeshStandardMaterial;
  private readonly tankGeo: THREE.BufferGeometry;
  private readonly roadMat: THREE.MeshStandardMaterial;
  private readonly railGeo = railGeometry();
  private readonly postGeo = lampGeometry();
  private readonly pierGeo = meterUv(new THREE.CylinderGeometry(1.3, 1.5, 1, 14).translate(0, -0.5, 0), 6);
  private readonly concrete: THREE.MeshStandardMaterial;
  private readonly streetGeo = new THREE.BoxGeometry(1.1, 0.1, 0.4).translate(LAMP_HEAD.x, LAMP_HEAD.y, LAMP_HEAD.z);
  private readonly streetMat = new THREE.MeshBasicMaterial({ color: "#ffffff" });
  private readonly hazeGeo = new THREE.CylinderGeometry(0.3, 5.2, 9.6, 14, 1, true).translate(LAMP_HEAD.x, LAMP_HEAD.y - 4.8, 0);
  private readonly hazeMat: THREE.ShaderMaterial;
  private readonly carMats: THREE.Material[];
  private readonly traffic: Traffic;
  private readonly houseGeo: THREE.BufferGeometry;
  private readonly houseMat: THREE.MeshStandardMaterial;
  private readonly windowGeo: THREE.BufferGeometry;
  private readonly windowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.7, 0.6) });
  private readonly towerGeo: THREE.BufferGeometry;
  private readonly brick: THREE.MeshStandardMaterial;
  private readonly capGeo: THREE.BufferGeometry;
  private readonly capMat = new THREE.MeshStandardMaterial({ color: "#6b2a22", roughness: 0.6, metalness: 0.4 });
  private readonly lampGeo = new THREE.SphereGeometry(4, detail.phone ? 8 : 12, detail.phone ? 5 : 10);
  private readonly lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 5, 2.6) });
  private readonly beamGeo: THREE.BufferGeometry;
  private readonly beamMat: THREE.ShaderMaterial;
  private readonly bin: Array<{ dispose(): void }> = [];

  /** Phones only: far land, all roads and everything built, each in one drawing job. */
  private readonly far: Sheets | null = null;
  private readonly roads: Sheets | null = null;
  private readonly beams: Sheets | null = null;
  private readonly pools: Record<"house" | "roof" | "window" | "tank" | "lamp" | "tower" | "cap" | "bulb", Pool> | null = null;
  private readonly frustum = new THREE.Frustum();
  private readonly sight = new THREE.Matrix4();
  private readonly ball = new THREE.Sphere();
  private readonly at = new THREE.Vector3();
  private bakeScene: THREE.Scene | null = null;
  private drift = 0;
  private readonly lastEye = new THREE.Vector3();
  private now: Look;
  private goal: Look;
  /** Lightning brightness, decays to zero. */
  public flash = 0;

  constructor(
    private readonly scene: THREE.Scene,
    noise: THREE.Texture,
  ) {
    this.skies = LOOKS.map((l) => solveSky(l.sun, l.dust, l.murk, l, 11));
    this.looks = LOOKS.map((l, i) => ({ ...l, zenith: this.skies[i].zenith, horizon: this.skies[i].air, light: this.skies[i].light }));
    this.now = this.goal = this.looks[0];
    this.skyGoal = this.skies[0];
    this.lut = this.skyGoal.lut.slice();
    this.airA = [...this.skyGoal.air];
    this.airB = [...this.skyGoal.airSun];
    const v3 = (): THREE.IUniform<THREE.Vector3> => ({ value: new THREE.Vector3() });
    this.u = {
      uZenith: v3(), uHorizon: v3(), uGlow: v3(), uSun: v3(), uSea: v3(), uLight: v3(), uCloud: v3(), uShade: v3(),
      uFog: { value: 0.0004 }, uTime: { value: 0 }, uStars: { value: 0 }, uFlash: { value: 0 }, uRain: { value: 0 }, uSnow: { value: 0 }, uFlakes: { value: 0 }, uLamps: { value: 1 }, uNoise: { value: noise },
      uMirror: this.mirror.texture, uMirrorM: this.mirror.matrix, uWaves: { value: made("waves") }, uCover: { value: 0.5 }, uRush: v3(), uSky: { value: this.skyTex }, uCloudY: { value: 560 }, uSwell: { value: 1.5 }, uChop: { value: 0 }, uRidge: { value: this.horizon.texture }, uLevel: { value: 0 }, ...this.wake.uniforms, ...AIR,
    };
    const surf = (this.surf = { rock: made("rock"), grass: made("grass"), sand: made("sand"), asphalt: made("asphalt"), rust: made("rust"), brick: made("brick") });
    scene.fog = this.fog;
    scene.add(this.group, this.hemi, this.sun, this.sun.target);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(detail.shadow, detail.shadow);
    Object.assign(this.sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 160 });
    this.sun.shadow.bias = -0.0012;
    this.sun.shadow.normalBias = 0.04;

    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(7000, 48, 32),
      new THREE.ShaderMaterial({
        uniforms: this.u, side: THREE.BackSide, depthWrite: false, fog: false,
        vertexShader: `varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `varying vec3 vD; uniform sampler2D uNoise; uniform float uTime, uStars, uFlash, uCover; uniform vec3 uCloud, uShade, uLight; ${SKY}
          void main(){
            vec3 d = normalize(vD);
            vec3 c = skyColor(d);
            float s = dot(d, uSun);
            c += uLight * smoothstep(0.99955, 0.9998, s) * 5.0;
            if (d.y > 0.01) {
              /* Stars: one jittered point per cell of a cube-ish grid. */
              vec3 g = d * 170.0; vec3 id = floor(g);
              vec3 r = fract(sin(vec3(dot(id, vec3(127.1,311.7,74.7)), dot(id, vec3(269.5,183.3,246.1)), dot(id, vec3(113.5,271.9,124.6)))) * 43758.5453);
              float st = (1.0 - smoothstep(0.0, 0.17, length(fract(g) - 0.25 - r * 0.5))) * step(0.93, r.x);
              c += st * uStars * smoothstep(0.02, 0.45, d.y) * (0.6 + 0.4 * sin(uTime * 2.0 + r.y * 40.0)) * 1.6;
              /* High cirrus, combed out by the wind; in a storm the same layer closes into a low grey lid. */
              float lid = smoothstep(0.85, 1.0, uCover);
              vec2 p = d.xz / (d.y + mix(0.22, 0.12, lid));
              vec2 q = mix(vec2(p.x * 0.09 + p.y * 0.04, p.y * 0.2 - p.x * 0.08), p * 0.13, lid);
              float n = texture2D(uNoise, q + uTime * 0.0006).b * 0.6 + texture2D(uNoise, q * 3.1 - uTime * 0.0009).b * 0.28 + texture2D(uNoise, q * 9.0).a * 0.12;
              float k = mix(smoothstep(0.46, 0.8, n) * 0.5, 0.94, lid) * smoothstep(0.02, 0.2, d.y);
              vec3 thin = mix(uShade, uCloud, 0.4 + 0.6 * pow(max(s, 0.0), 2.0));
              vec3 low = mix(uShade * 0.75, uCloud * 0.85, smoothstep(0.3, 0.72, n));
              c = mix(c, mix(thin, low, lid), k);
            }
            c += vec3(0.5, 0.62, 0.9) * uFlash * (0.35 + 0.65 * (1.0 - abs(d.y)));
            gl_FragColor = vec4(c, 1.0);
          }`,
      }),
    );
    this.dome.frustumCulled = false;
    // Phones draw the sky last of all solid things, so only where it shows.
    this.dome.renderOrder = detail.phone ? 2 : -10;

    this.ocean = new THREE.Mesh(
      seaGeometry(),
      new THREE.ShaderMaterial({
        uniforms: this.u, transparent: true, depthWrite: true,
        vertexShader: `varying vec3 vW; varying vec2 vS; varying float vCrest, vFold; uniform float uTime, uSwell, uChop;
          void wave(vec2 d, float len, float high, float steep, vec2 p, float far, inout vec3 o, inout vec2 s, inout float c, inout float f){
            /* Waves too short for the mesh out there are left to the normal maps. */
            float a = high * (1.0 - smoothstep(len * ${(3.5 * detail.seaReach).toFixed(2)}, len * ${(9 * detail.seaReach).toFixed(2)}, far)); if (a <= 0.0) return;
            float k = 6.28318 / len, t = dot(d, p) * k - sqrt(9.81 * k) * uTime, sn = sin(t), cs = cos(t);
            /* Water circles as a wave passes: that piles it into sharp crests and flat troughs. */
            o += vec3(d.x * cs * a * steep, sn * a, d.y * cs * a * steep); s += d * cs * a * k; c += sn * a;
            /* How far the surface is pushed together here: where it folds, the wave breaks. */
            f += sn * a * k * steep;
          }
          void main(){
            vec4 w = modelMatrix * vec4(position, 1.0); float far = length(position.xz);
            vec3 o = vec3(0.0); vS = vec2(0.0); vCrest = 0.0; vFold = 0.0;
            ${SWELL.map(([x, z, l, a]) => `wave(vec2(${x.toFixed(3)}, ${z.toFixed(3)}), ${l.toFixed(1)}, uSwell * ${a.toFixed(3)}, ${STEEP}, w.xz, far, o, vS, vCrest, vFold);`).join("\n            ")}
            if (uChop > 0.0) {
              ${WIND.map(([x, z, l, a]) => `wave(vec2(${x.toFixed(3)}, ${z.toFixed(3)}), ${l.toFixed(1)}, uChop * ${a.toFixed(3)}, ${SHARP}, w.xz, far, o, vS, vCrest, vFold);`).join("\n              ")}
            }
            w.xyz += o; vCrest /= max(uSwell, 0.1); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: `varying vec3 vW; varying vec2 vS; varying float vCrest, vFold; uniform sampler2D uNoise, uWaves; uniform float uTime, uFlash, uRain, uChop, uLevel; uniform vec3 uSea, uLight, uHorizon; ${SKY} ${AIR_FN} ${MIRROR_FN} ${SHADE_FN} ${WAKE_FN}
          void main(){
            /* With the camera just above the water, a pixel on the horizon can land infinitely far away. */
            vec3 toEye = clamp(cameraPosition - vW, -3e4, 3e4);
            float dist = max(length(toEye), 0.01);
            vec3 V = toEye / dist;
            vec3 at = cameraPosition - toEye; float shade = cloudShade(at);
            vec2 p = at.xz;
            /* Gusts leave rougher, darker patches on the water. */
            float gust = smoothstep(0.32, 0.68, texture2D(uNoise, p / 2100.0 + uTime * 0.0011).b);
            float chop = mix(0.62, 1.0, gust) * (1.0 + uRain * 0.45);
            /* The same sea three times over: swell, waves and ripples, turned so the tile never shows. */
            vec4 w1 = texture2D(uWaves, p / 290.0 - uTime * vec2(0.017, 0.009));
            vec4 w2 = texture2D(uWaves, vec2(p.x * 0.8 + p.y * 0.6, p.y * 0.8 - p.x * 0.6) / 83.0 - uTime * vec2(0.034, 0.004));
            vec4 w3 = texture2D(uWaves, vec2(p.x * 0.9 - p.y * 0.44, p.y * 0.9 + p.x * 0.44) / 21.0 - uTime * vec2(0.06, 0.03));
            vec2 s1 = w1.rg - 0.5, s2 = w2.rg - 0.5, s3 = w3.rg - 0.5;
            s2 = vec2(s2.x * 0.8 - s2.y * 0.6, s2.y * 0.8 + s2.x * 0.6); s3 = vec2(s3.x * 0.9 + s3.y * 0.44, s3.y * 0.9 - s3.x * 0.44);
            float near = 1.0 / (1.0 + dist / 420.0);
            vec2 s = (s1 * mix(0.62, 0.34, near) + s2 * 0.8 + s3 * 0.9 * near) * chop + vS * 1.25;
            /* From a boat the eye is close: fine ripples run over the waves. */
            float boat = min(uChop, 1.0), close = boat / (1.0 + dist * dist / 5200.0);
            ${detail.phone ? "" : "if (close > 0.02) s += ((texture2D(uWaves, p / 7.3 + uTime * vec2(0.09, -0.05)).rg - 0.5) * 0.55 + (texture2D(uWaves, vec2(p.y, -p.x) / 2.9 - uTime * vec2(0.13, 0.07)).rg - 0.5) * 0.3) * close;"}
            vec3 trail = wakeAt(p); s += trail.yz;
            vec3 N = normalize(vec3(-s.x, 1.0, -s.y));
            /* Waves too small to see still tilt the surface: far water mirrors higher, darker sky. */
            float blur = chop * (0.07 + 0.13 * (1.0 - near));
            float mu = clamp(dot(N, V), 0.0, 1.0);
            float f = 0.02 + 0.98 * pow(1.0 - mu, 5.0 * exp(-2.0 * blur)) / (1.0 + 13.0 * pow(blur, 1.2));
            vec3 R = reflect(-V, N); R.y = abs(R.y) + blur * 0.8; R = normalize(R);
            float sp = max(dot(R, uSun), 0.0);
            /* The mirror picture holds the real coast, lamps and jets; choppy or far water falls back to sky. */
            vec4 mir = mirrorAt(vec3(at.x, uLevel, at.z), N.xz * vec2(0.13, 0.3));
            vec3 above = mix(skyColor(R), mir.rgb, mir.a * (1.0 - smoothstep(1500.0, 3800.0, dist)));
            /* Light shines green through the tops of the waves. */
            float top = smoothstep(0.45, 0.85, w1.b * 0.3 + w2.b * 0.4 + 0.15 + vCrest * 0.35);
            vec3 body = uSea * (0.45 + 0.4 * shade) * (1.0 + top * vec3(0.7, 1.5, 1.15) * (0.4 + 0.6 * near));
            vec3 c = mix(body, above, f);
            /* Sun glitter: hard sparks close by, one broad path of light far off. */
            c += uLight * (pow(sp, 520.0) * 5.0 * near + pow(sp, mix(70.0, 190.0, near)) * 0.2) * shade * smoothstep(-0.02, 0.05, uSun.y);
            if (boat > 0.0) {
              /* The sun lays a wide road of gold on the sea, broken into sparks close by. */
              c += uLight * boat * shade * smoothstep(-0.02, 0.05, uSun.y) * (pow(sp, 40.0) * 0.05 + pow(sp, 220.0) * 0.5 + pow(sp, 1500.0) * 9.0 * near);
              /* Against the light a wave top is thin enough to shine through: green glass under gold. */
              float thru = pow(max(dot(-V, normalize(vec3(uSun.x, 0.06, uSun.z))), 0.0), 3.0) * (1.0 - f) * near;
              c += (uLight * 0.4 + 0.25) * vec3(0.03, 0.2, 0.17) * smoothstep(0.0, 0.55, vFold) * (0.12 + 0.88 * thru) * boat * shade;
            }
            /* White caps break on the highest crests, mostly where it blows. */
            float cap = smoothstep(0.6, 0.78, w1.b * 0.3 + w2.b * 0.5 + 0.1 + vCrest * 0.2 + (w3.a - 0.5) * 0.16) * smoothstep(0.3, 0.75, w3.a * 0.6 + w3.b * 0.4) * (gust * 0.32 + uRain * 0.38);
            c = mix(c, uHorizon * 0.8 + uLight * 0.16 * shade, clamp(cap, 0.0, 0.85) * (0.35 + 0.65 * near));
            /* Churned water: thick white where it is fresh, then lace, then nothing. */
            float froth = 0.0;
            if (boat > 0.0) {
              /* Breaking crests: solid white on the edge, torn into lace and streaks down the back of the wave. */
              float brk = smoothstep(0.2, 0.52, vFold + (w2.b - 0.45) * 0.34) * boat, old = smoothstep(-0.05, 0.3, vFold + (gust - 0.6) * 0.25) * 0.3 * boat * gust;
              if (max(brk, old) > 0.01) {
                float net = texture2D(uWaves, p / 9.0 + uTime * 0.013).b * 0.5 + texture2D(uWaves, vec2(-p.y, p.x) / 3.7 - uTime * 0.019).b * 0.3 + texture2D(uWaves, vec2(p.x * 0.93 + p.y * 0.37, (p.y * 0.93 - p.x * 0.37) * 3.2) / 60.0).b * 0.32;
                float much = max(brk * 0.9, old);
                froth = smoothstep(1.02 - much, 1.12 - much * 0.55, net + 0.06) * (0.3 + 0.7 * near);
                vec3 foam = mix(uHorizon, vec3(dot(uHorizon, vec3(0.3, 0.55, 0.15))), 0.4) * 0.85 + mix(uLight, vec3(dot(uLight, vec3(0.3, 0.55, 0.15))), 0.3) * (0.05 + 0.2 * max(dot(N, uSun), 0.0) + 0.07 * pow(max(dot(-V, uSun), 0.0), 4.0)) * shade;
                c = mix(c, foam, froth * 0.92);
              }
            }
            if (trail.x > 0.004) {
              float lace = texture2D(uWaves, p / 13.0 + uTime * 0.011).b * 0.42 + texture2D(uWaves, vec2(-p.y, p.x) / 5.3 - uTime * 0.017).b * 0.38 + (texture2D(uWaves, vec2(p.x * 0.7 - p.y * 0.7, p.x * 0.7 + p.y * 0.7) / 47.0 + uTime * 0.006).b - 0.2) * 0.34;
              if (boat > 0.0) lace += ((texture2D(uWaves, p / 4.1 + uTime * 0.02).b - 0.5) * 0.5 + (texture2D(uWaves, vec2(p.y, -p.x) / 1.7 - uTime * 0.03).b - 0.5) * 0.35 * near) * boat;
              /* Even the wildest water keeps dark holes and streaks between the foam. */
              float churn = min(trail.x, 0.8);
              froth = max(froth, smoothstep(1.0 - churn, 1.14 - churn * 0.6, lace + 0.12));
              c = mix(c, body * 2.2 + uHorizon * 0.1, clamp(trail.x * 1.4, 0.0, 0.7) * (1.0 - f));
              c = mix(c, uHorizon * 0.75 + uLight * (0.1 + 0.16 * max(dot(N, uSun), 0.0) + 0.05 * pow(max(dot(-V, uSun), 0.0), 4.0)) * shade, froth * 0.9);
            }
            c += uFlash * 0.12;
            c = airOver(c, -toEye);
            gl_FragColor = vec4(clamp(c, 0.0, 64.0), mix(0.7 + 0.3 * f, 1.0, max(max(1.0 - exp(-airDepth(-toEye)), max(cap, froth)), smoothstep(500.0, 2600.0, dist) * 0.6)));
          }`,
      }),
    );
    this.ocean.renderOrder = 1;
    this.ocean.frustumCulled = false;
    this.seabed = new THREE.Mesh(new THREE.PlaneGeometry(14000, 14000).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#02101c" }));
    this.seabed.position.y = -61;
    if (detail.phone) this.seabed.renderOrder = 1;

    // Flat cloud cards are enough for the mirror; the main view gets the real, marched ones.
    this.clouds = new Clouds(this.u, FOG_FN);
    this.clouds.mesh.visible = false;
    this.vapour = new Cloudscape(this.u, detail.cloudSteps);
    this.rain = this.makeRain();
    this.snow = this.makeSnow();
    this.group.add(this.dome, this.ocean, this.seabed, this.clouds.mesh, this.vapour.layer, this.rain, this.snow);

    // Every ground-like material shares the same position-based texturing.
    const ground = (m: THREE.MeshStandardMaterial, key: string, color: string): THREE.MeshStandardMaterial => {
      m.customProgramCacheKey = () => key;
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, {
          uNoise: this.u.uNoise, uRain: this.u.uRain, uSnow: this.u.uSnow, uTime: this.u.uTime, uSun: this.u.uSun, uCover: this.u.uCover, uCloudY: this.u.uCloudY,
          tRock: { value: surf.rock.map }, tRockN: { value: surf.rock.packed }, tGrass: { value: surf.grass.map }, tGrassN: { value: surf.grass.packed }, tSand: { value: surf.sand.map }, tSandN: { value: surf.sand.packed },
        });
        sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWp, vWn;").replace("#include <begin_vertex>", WORLD_VERT);
        sh.fragmentShader = sh.fragmentShader
          .replace("#include <common>", `#include <common>\n${detail.phone ? LEAN_GROUND : GROUND}`)
          .replace("#include <color_fragment>", color)
          .replace("#include <roughnessmap_fragment>", "float roughnessFactor = clamp(gRough, 0.05, 1.0);")
          .replace("#include <normal_fragment_maps>", "normal = normalize((viewMatrix * vec4(gNormal, 0.0)).xyz);")
          .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\n{ float shade = cloudShade(vWp); reflectedLight.directDiffuse *= shade; reflectedLight.directSpecular *= shade; }");
        sh.fragmentShader = softSky(sh.fragmentShader);
      };
      return m;
    };
    const soil = (): THREE.MeshStandardMaterial => lit(ground(new THREE.MeshStandardMaterial({ vertexColors: true, envMapIntensity: 0.75 }), "land", `
      { vec3 n0 = normalize(vWn);
        diffuseColor.rgb = mix(vColor, groundAt(n0, vColor.r * 2.0 - 1.0), smoothstep(-1.2, 0.6, vWp.y));
        /* Broken water over the shallows, seen through the surface. */
        float br = smoothstep(-5.5, -0.8, vWp.y) * (1.0 - step(-0.6, vWp.y)); if (br > 0.0) { float w = texture2D(uNoise, vWp.xz / 37.0 + uTime * 0.012).a, l = sin(vWp.y * 2.6 + uTime * 0.8 + w * 7.0); diffuseColor.rgb += br * smoothstep(0.35, 0.95, l) * smoothstep(0.42, 0.68, w) * 0.75; } }`));
    this.land = soil();
    this.boulder = lit(ground(new THREE.MeshStandardMaterial({ envMapIntensity: 0.75 }), "boulder", "gX = dFdx(vWp); gY = dFdy(vWp); diffuseColor.rgb = rockAt(normalize(vWn)) * 0.95; { float cap = smoothstep(0.35, 0.75, gNormal.y) * smoothstep(0.2, 0.7, uSnow); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.6, 0.68, 0.78), cap); gRough = mix(gRough, 0.62, cap); }"));
    const stone = new THREE.IcosahedronGeometry(1, detail.phone ? 1 : 2);
    const sp = stone.getAttribute("position");
    for (let i = 0; i < sp.count; i += 1) {
      const [x, y, z] = [sp.getX(i), sp.getY(i), sp.getZ(i)];
      const k = 0.62 + fbm(x * 1.3 + z + 7, y * 1.3 + z * 0.7 + 3, 3, 55) * 0.75;
      sp.setXYZ(i, x * k, y * k * 0.72, z * k);
    }
    stone.computeVertexNormals();
    this.boulderGeo = stone;

    this.treeMat = new THREE.MeshStandardMaterial({ map: made("trees"), roughness: 0.9, alphaTest: 0.42, side: THREE.DoubleSide, envMapIntensity: 1.15, color: "#c6cbbd" });
    this.treeMat.alphaToCoverage = true;
    this.treeMat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = this.u.uTime;
      sh.uniforms.uRain = this.u.uRain;
      sh.uniforms.uSnow = this.u.uSnow;
      // Crowns lean and shiver in the wind, harder in a storm; every tree in its own rhythm.
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime, uRain; varying float vTop;").replace("#include <begin_vertex>", `#include <begin_vertex>
        vTop = normalize(objectNormal).y;
        #ifdef USE_INSTANCING
        { float hgt = max(position.y, 0.0), ph = instanceMatrix[3].x * 0.043 + instanceMatrix[3].z * 0.031;
          float gust = 0.5 + 0.5 * sin(uTime * 0.6 + ph * 0.4), bend = hgt * hgt * 0.0016 * (1.0 + 2.2 * uRain);
          transformed.x += bend * (gust * 1.1 + 0.5 * sin(uTime * 2.3 + ph)); transformed.z += bend * 0.6 * sin(uTime * 1.9 + ph * 1.7); }
        #endif`);
      sh.fragmentShader = sh.fragmentShader
        // Leaves keep the crown's rounded shading on both faces, and stay solid at a distance.
        .replace("#include <normal_fragment_begin>", "float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;")
        .replace("#include <common>", "#include <common>\nuniform float uSnow; varying float vTop;")
        // Snow settles on the upper side of every crown, and patchily.
        .replace("#include <map_fragment>", "#include <map_fragment>\n { float lit = dot(diffuseColor.rgb, vec3(0.33)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.7, 0.8), smoothstep(0.35, 0.95, vTop + lit * 1.6) * smoothstep(0.3, 1.0, uSnow) * 0.7); }\n diffuseColor.a = min(1.0, diffuseColor.a * (1.0 + length(vViewPosition) / 260.0));");
      sh.fragmentShader = softSky(sh.fragmentShader);
    };
    this.treeMat.customProgramCacheKey = () => "tree";
    lit(this.treeMat);
    this.spruceGeo = this.makeTree([[0, 0, 0.5, 1, 11.5, 23]], [[0.5, 0, 1, 0.5, 9.5, 6.5], [0.5, 0, 1, 0.5, 6, 12]]);
    this.bushGeo = this.makeTree([[0.5, 0.5, 1, 1, 6.5, 4.6]], [[0.54, 0.54, 0.96, 0.9, 5.4, 2.6]], 3);
    this.leafGeo = this.makeTree([[0.5, 0.5, 1, 1, 13, 13]], [[0.54, 0.54, 0.96, 0.9, 9.5, 11.2]], 4);
    if (detail.phone) {
      this.bushGeo = this.makeTree([[0.5, 0.5, 1, 1, 6.5, 4.6]], [[0.54, 0.54, 0.96, 0.9, 5.4, 2.6]], 1, 2);
      this.farSpruce = this.makeTree([[0, 0, 0.5, 1, 11.5, 23]], [[0.5, 0, 1, 0.5, 7.6, 8]], 0, 2);
      this.farLeaf = this.makeTree([[0.5, 0.5, 1, 1, 13, 13]], [[0.54, 0.54, 0.96, 0.9, 11, 8]], 0, 2);
    }

    const std = (p: Pbr, o: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial =>
      lit(new THREE.MeshStandardMaterial({ map: p.map, normalMap: p.normal, roughnessMap: p.orm, metalnessMap: p.orm, roughness: 1, metalness: 1, ...o }));
    this.brick = std(surf.brick, { normalScale: new THREE.Vector2(1.2, 1.2) });
    this.houseMat = std(surf.brick, { color: "#d8cdc2" });
    this.steel = std(surf.rust, { side: THREE.DoubleSide });
    this.concrete = std(surf.asphalt, { color: "#ffffff", metalness: 0 });
    this.concrete.color.setScalar(2);
    this.houseGeo = meterUv(new THREE.BoxGeometry(12, 8, 9).translate(0, 4, 0), 7);
    this.roofGeo = meterUv(new THREE.CylinderGeometry(0.1, 9.2, 5.4, 4, 1).rotateY(Math.PI / 4).toNonIndexed().scale(1.05, 1, 0.85).translate(0, 10.7, 0), 6);
    this.roofGeo.computeVertexNormals();
    this.tankGeo = mergeGeometries([
      new THREE.CylinderGeometry(9, 9, 11, 28, 1, true).translate(0, 5.5, 0),
      new THREE.ConeGeometry(9.2, 2.2, 28, 1, true).translate(0, 12.1, 0),
      new THREE.TorusGeometry(9.1, 0.22, 6, 28).rotateX(Math.PI / 2).translate(0, 7.4, 0),
      new THREE.TorusGeometry(9.1, 0.22, 6, 28).rotateX(Math.PI / 2).translate(0, 3.7, 0),
    ]);
    const tv = this.tankGeo.getAttribute("uv");
    for (let i = 0; i < tv.count; i += 1) tv.setXY(i, tv.getX(i) * 6, tv.getY(i) * 1.3);

    const win = [-3.4, 0, 3.4].flatMap((x) => [4.55, -4.55].map((z) => new THREE.BoxGeometry(1.5, 2, 0.12).translate(x, 4.4, z)));
    this.windowGeo = mergeGeometries(win);
    this.towerGeo = new THREE.CylinderGeometry(4.6, 7.4, 58, 28, 1).translate(0, 29, 0);
    const uv = this.towerGeo.getAttribute("uv");
    for (let i = 0; i < uv.count; i += 1) uv.setXY(i, uv.getX(i) * 5, uv.getY(i) * 8);
    this.capGeo = mergeGeometries([
      new THREE.CylinderGeometry(6.6, 6.6, 1.6, 18).translate(0, 58.6, 0),
      new THREE.ConeGeometry(6, 6, 18).translate(0, 71.5, 0),
      ...[0, 1, 2, 3, 4, 5].map((i) => new THREE.CylinderGeometry(0.3, 0.3, 10, 5).translate(Math.cos((i / 6) * 6.283) * 5, 64, Math.sin((i / 6) * 6.283) * 5)),
    ]);

    // Wet road: worn asphalt and paint, puddles that mirror the scene, lamp light on the surface.
    this.roadMat = new THREE.MeshStandardMaterial({ metalness: 0 });
    this.roadMat.customProgramCacheKey = () => "road";
    this.roadMat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uNoise: this.u.uNoise, uRain: this.u.uRain, uSnow: this.u.uSnow, uLamps: this.u.uLamps, uTime: this.u.uTime, uLevel: this.u.uLevel, uMirror: this.u.uMirror, uMirrorM: this.u.uMirrorM, tRoad: { value: surf.asphalt.map }, tRoadN: { value: surf.asphalt.packed } });
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWp, vWn; varying vec2 vRoad;").replace("#include <begin_vertex>", `${WORLD_VERT}\nvRoad = uv;`).replace("#include <uv_vertex>", "#include <uv_vertex>");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", `#include <common>
          varying vec3 vWp, vWn; varying vec2 vRoad; uniform sampler2D uNoise, tRoad, tRoadN; uniform float uRain, uSnow, uLamps, uTime, uLevel; ${MIRROR_FN}
          float rPud, rWet; vec4 rN;
          /* Rings that falling drops push into the water: a drop in every cell, each at its own moment. */
          vec2 ringAt(vec2 p){
            vec2 sum = vec2(0.0);
            for (int i = 0; i < ${detail.phone ? 1 : 3}; i++) {
              vec2 q = p * (1.7 + float(i) * 0.9) + float(i) * 7.3, id = floor(q); vec3 h = fract(sin(vec3(dot(id, vec2(127.1, 311.7)), dot(id, vec2(269.5, 183.3)), dot(id, vec2(419.2, 371.9)))) * 43758.5453);
              float t = fract(uTime * 1.5 + h.z); vec2 d = fract(q) - 0.3 - h.xy * 0.4; float r = length(d), w = r - t * 0.42;
              sum += d / max(r, 0.01) * sin(w * 62.0) * exp(-abs(w) * 26.0) * (1.0 - t) * step(h.x, uRain * 1.3);
            }
            return sum;
          }`)
        .replace("#include <color_fragment>", `
          { vec3 t = texture2D(tRoad, vWp.xz / 9.0).rgb; rN = texture2D(tRoadN, vWp.xz / 9.0);
            float n = texture2D(uNoise, vWp.xz / 74.0).b, m = texture2D(uNoise, vWp.zx / 19.0).b;
            bool wide = uLevel > 0.0; float edge = wide ? 13.0 : 8.3;
            float u = vRoad.x, v = vRoad.y, aa = max(fwidth(u) * 0.7, 0.004);
            /* Tyres polish two tracks in each lane. */
            float track = exp(-pow(abs(abs(mod(abs(u), 4.4) - 2.2) - 0.8) * 2.4, 2.0));
            t *= 1.0 - track * 0.16;
            float line = 2.0 - smoothstep(0.1, 0.1 + aa, abs(abs(u) - edge)) - smoothstep(0.09, 0.09 + aa, abs(abs(u) - 0.24));
            line += (1.0 - smoothstep(0.08, 0.08 + aa, min(abs(abs(u) - 4.4), abs(abs(u) - (wide ? 8.8 : 4.4))))) * step(fract(v / 12.0), 0.36);
            t = mix(t, vec3(0.62, 0.6, 0.54), clamp(line, 0.0, 1.0) * smoothstep(0.28, 0.5, m + rN.a * 0.2) * 0.85);
            rPud = smoothstep(0.47 - uRain * 0.14, 0.55 - uRain * 0.12, n * 0.72 + m * 0.28 + track * 0.04);
            rWet = clamp(max(rPud, 0.55 + uRain * 0.45), 0.0, 1.0);
            /* Snow is ploughed to the edges and stays between the wheel tracks. */
            float drift = uSnow * smoothstep(0.3, 0.75, m * 0.6 + rN.a * 0.35 + smoothstep(edge - 1.8, edge + 0.7, abs(u)) * 0.45 - track * 0.3);
            rPud *= 1.0 - drift;
            diffuseColor.rgb = mix(t * mix(1.0, 0.42, rWet), vec3(0.5, 0.57, 0.66), drift * 0.8); }`)
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(mix(rN.b, 0.34, rWet), 0.05, rPud);")
        .replace("#include <normal_fragment_maps>", `
          vec2 rip = (texture2D(uNoise, vWp.xz / 5.0 + uTime * vec2(0.05, 0.03)).rg - 0.5) * 0.1 * uRain;
          if (uLevel > 0.0 && uRain > 0.02) { float d = length(vWp - cameraPosition); if (d < 34.0) rip += ringAt(vWp.xz) * 0.3 * (1.0 - d / 34.0) * (0.35 + 0.65 * rPud); }
          vec3 wnr = normalize(vec3((rN.x - 0.5) * 0.5 * (1.0 - rPud) + rip.x, 1.0, (rN.y - 0.5) * 0.5 * (1.0 - rPud) + rip.y));
          normal = normalize((viewMatrix * vec4(wnr, 0.0)).xyz);`)
        .replace("#include <emissivemap_fragment>", `
          for (int i = 0; i < 2; i++) {
            float k = floor(vRoad.y / 50.0) + float(i); float s = mod(k, 2.0) < 0.5 ? 1.0 : -1.0;
            vec2 d = vec2(vRoad.x - s * (uLevel > 0.0 ? 11.3 : 6.9), vRoad.y - k * 50.0);
            totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.7, 0.36) * uLamps * 9.0 / (1.0 + dot(d, d) / 46.0) / (1.0 + dot(d, d) / 210.0);
          }`)
        .replace("#include <opaque_fragment>", `
          vec3 rd = normalize(vWp - cameraPosition);
          /* The road lies above the mirror plane, so follow the bounced ray to about lamp height and look that point up. */
          vec3 rp = vWp + vec3(rd.x, abs(rd.y), rd.z) * clamp(4.0 / max(-rd.y, 0.02), 6.0, 400.0);
          vec4 mr; float fr = 0.14 + 0.86 * pow(1.0 - clamp(-rd.y, 0.0, 1.0), 2.4);
          if (uLevel > 0.0) {
            /* For the riders the mirror lies in the road itself. Rough wet stone draws every light out into a long streak; a puddle shows it whole. */
            float far = length(vWp - cameraPosition), soft = (1.0 - rPud) * (0.05 + 0.32 / (1.0 + far * 0.12)), j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
            vec2 bend = wnr.xz * mix(vec2(0.1, 0.24), vec2(0.03, 0.06), rPud) / (1.0 + far * 0.05); mr = vec4(0.0);
            for (int i = 0; i < ${detail.phone ? 3 : 7}; i++) { float t = (float(i) + 0.5 + j) / ${detail.phone ? "3.0" : "7.0"} - 0.35; mr += mirrorAt(vec3(vWp.x, uLevel, vWp.z), bend + vec2(0.0, t * soft)); }
            mr /= ${detail.phone ? "3.0" : "7.0"}; fr = 0.05 + 0.95 * pow(1.0 - clamp(-rd.y, 0.0, 1.0), 3.4);
          } else mr = mirrorAt(rp, wnr.xz * vec2(0.05, 0.1));
          outgoingLight = mix(outgoingLight, mr.rgb, mr.a * fr * mix((0.4 + uRain * 0.35) * rWet, 1.0, rPud));
          #include <opaque_fragment>`);
    };
    lit(this.roadMat, true);
    this.hazeMat = new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: `varying float vH; varying vec3 vN, vV; void main(){ vH = uv.y; vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0); vN = normalMatrix * mat3(instanceMatrix) * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying float vH; varying vec3 vN, vV; uniform float uLamps, uRain; ${FOG_FN} void main(){ float b = pow(abs(dot(normalize(vN), normalize(vV))), 1.8); float d = length(vV); gl_FragColor = vec4(vec3(1.0, 0.68, 0.34) * b * vH * vH * uLamps * (0.16 + uRain * 0.3) * (1.0 - fogAmount(d)), 1.0); }`,
    });
    const beamMat = new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `varying vec2 vUv; varying float vD; void main(){ vUv = uv; vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0); vD = length(mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec2 vUv; varying float vD; uniform float uLamps; ${FOG_FN} void main(){ float w = abs(vUv.x - 0.5) * 2.0; float a = (1.0 - smoothstep(0.0, 0.3 + vUv.y * 0.7, w)) * pow(max(1.0 - vUv.y, 0.0), 1.5) * smoothstep(0.0, 0.05, vUv.y); gl_FragColor = vec4(vec3(1.0, 0.9, 0.7) * a * 0.5 * uLamps * (1.0 - fogAmount(vD)), 1.0); }`,
    });
    this.carMats = [new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.45 }), new THREE.MeshBasicMaterial({ vertexColors: true }), beamMat];
    this.traffic = new Traffic(this.carMats[0], this.carMats[1], this.carMats[2]);
    this.group.add(this.traffic.group);
    this.beamGeo = new THREE.CylinderGeometry(3, 95, 1300, 24, 1, true).translate(0, -650, 0).rotateX(Math.PI / 2 + 0.03);
    this.beamMat = new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: `varying float vA; varying vec3 vN, vV, vW; void main(){ vA = uv.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -mv.xyz; vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying float vA; varying vec3 vN, vV, vW; uniform sampler2D uNoise; uniform float uTime, uLamps; ${FOG_FN}
        void main(){
          /* Thick in the middle, nothing at the rim: reads as a filled cone of lit mist. */
          float body = pow(abs(dot(normalize(vN), normalize(vV))), 2.4);
          float mist = 0.45 + 0.9 * texture2D(uNoise, vW.xz / 420.0 + vW.y / 300.0 + uTime * 0.01).b;
          float d = length(vV);
          float a = body * mist * vA * vA * 0.34 * uLamps * (1.0 - fogAmount(d)) * smoothstep(20.0, 160.0, d);
          gl_FragColor = vec4(vec3(1.0, 0.82, 0.52) * a, 1.0);
        }`,
    });
    if (detail.phone) {
      const beam = lit(this.steel.clone());
      // Painted copies need a shader of their own, and a material that changes between two of them is slow.
      const painted = lit(this.steel.clone());
      const rim = SEG * 2;
      this.far = new Sheets(settled(soil()), 121, (SEG / 2 + 1) ** 2 + rim * 2, (SEG / 2) ** 2 * 6 + rim * 12);
      this.roads = new Sheets(settled(this.roadMat), 80, 480, 0);
      this.beams = new Sheets(settled(beam), 80, 1440, 0);
      // Windows are flat here: nobody sees how thick the glass is.
      const glass = mergeGeometries([-3.4, 0, 3.4].flatMap((x) => [1, -1].map((s) => new THREE.PlaneGeometry(1.5, 2).rotateY(s > 0 ? 0 : Math.PI).translate(x, 4.4, 4.61 * s))));
      this.bin.push(glass, beam, painted, this.far, this.roads, this.beams);
      const near = detail.built + TILE / 2;
      this.pools = {
        house: new Pool(this.houseGeo, this.houseMat, true, near), roof: new Pool(this.roofGeo, painted, true, near), window: new Pool(glass, this.windowMat, false, near), tank: new Pool(this.tankGeo, painted, true, near),
        lamp: new Pool(this.streetGeo, this.streetMat, false, Infinity), tower: new Pool(this.towerGeo, this.brick, false, near), cap: new Pool(this.capGeo, this.capMat, false, near), bulb: new Pool(this.lampGeo, this.lampMat, false, Infinity),
      };
      this.group.add(this.far.mesh, this.roads.mesh, this.beams.mesh, ...Object.values(this.pools).map((p) => p.mesh));
    }
    this.apply(1);
  }

  /* ------------------------------ Builders ------------------------------ */

  /** Crossed cards from the tree atlas, plus level ones so a forest looks full from the air. */
  private makeTree(upright: number[][], level: number[][], lean = 0, cards = 3): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = [];
    const uvs = (g: THREE.BufferGeometry, [u0, v0, u1, v1]: number[]): void => {
      const uv = g.getAttribute("uv");
      for (let i = 0; i < uv.count; i += 1) uv.setXY(i, u0 + (u1 - u0) * uv.getX(i), v1 + (v0 - v1) * uv.getY(i));
    };
    for (const c of upright) {
      for (let k = 0; k < cards; k += 1) {
        const g = new THREE.PlaneGeometry(c[4], c[5]).translate(0, c[5] / 2, 0);
        uvs(g, c);
        parts.push(g.rotateY((k / cards) * Math.PI));
      }
    }
    for (const c of level) {
      // Broad crowns get several leaning cards, so no single plane shows.
      for (let k = 0; k < Math.max(1, lean); k += 1) {
        const g = new THREE.PlaneGeometry(c[4], c[4]).rotateX(-Math.PI / 2);
        uvs(g, c);
        if (lean) g.translate(0, 0, c[4] * 0.3).rotateX(0.62).rotateY((k / lean) * Math.PI * 2 + 0.5);
        parts.push(g.translate(0, c[5], 0));
      }
    }
    const g = mergeGeometries(parts);
    const p = g.getAttribute("position");
    const n = g.getAttribute("normal");
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i += 1) {
      v.set(p.getX(i) * 0.55, (p.getY(i) - 5) * 0.35 + 4.5, p.getZ(i) * 0.55).normalize();
      n.setXYZ(i, v.x, v.y, v.z);
    }
    return g;
  }

  private makeRain(): THREE.LineSegments {
    const n = detail.drops;
    const pos = new Float32Array(n * 6);
    for (let i = 0; i < n; i += 1) {
      const p = [hash2(i, 1, 4) * 110, hash2(i, 2, 4) * 80, hash2(i, 3, 4) * 110];
      pos.set([...p, ...p], i * 6);
    }
    const end = new Float32Array(n * 2).map((_, i) => i % 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aEnd", new THREE.BufferAttribute(end, 1));
    const m = new THREE.LineSegments(
      g,
      new THREE.ShaderMaterial({
        uniforms: this.u, transparent: true, depthWrite: false,
        /* A drop smears along its path across the lens: down, and towards you when you fly fast. */
        vertexShader: `attribute float aEnd; uniform float uTime; uniform vec3 uRush; varying float vA; void main(){
          vec3 box = vec3(110.0, 80.0, 110.0); vec3 fall = vec3(7.0, -46.0, 3.0); vec3 p = position + fall * uTime;
          p = mod(p - cameraPosition + box * 0.5, box) - box * 0.5 + cameraPosition;
          float d = length(p - cameraPosition);
          p += aEnd * (fall - uRush) * 0.016; vA = (0.25 + 0.75 * aEnd) * smoothstep(3.0, 12.0, d) * (1.0 - smoothstep(28.0, 55.0, d)); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
        fragmentShader: `uniform float uRain; uniform vec3 uHorizon; varying float vA; void main(){ gl_FragColor = vec4(uHorizon * 1.5 + 0.1, vA * 0.2 * uRain); }`,
      }),
    );
    m.frustumCulled = false;
    m.renderOrder = 6;
    return m;
  }

  /** Snowflakes: soft dots that tumble on the wind and stretch into streaks once you fly fast. */
  private makeSnow(): THREE.Mesh {
    const n = detail.flakes;
    const at = new Float32Array(n * 4).map((_, i) => hash2(i >> 2, i & 3, 9) * [120, 70, 120, 1][i & 3]);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute("aAt", new THREE.InstancedBufferAttribute(at, 4));
    g.instanceCount = n;
    const m = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: this.u, transparent: true, depthWrite: false,
        vertexShader: `attribute vec4 aAt; uniform float uTime, uFlakes; uniform vec3 uRush; varying vec2 vQ; varying float vA; void main(){
          vec3 box = vec3(120.0, 70.0, 120.0), fall = vec3(9.0, -7.0 - 5.0 * aAt.w, 4.0);
          vec3 p = aAt.xyz + fall * uTime + vec3(sin(uTime * 1.3 + aAt.w * 40.0), 0.0, cos(uTime * 1.1 + aAt.w * 70.0)) * 1.6;
          p = mod(p - cameraPosition + box * 0.5, box) - box * 0.5 + cameraPosition;
          vec3 go = (fall - uRush) * 0.007; go *= min(1.0, 2.6 / max(length(go), 0.001));
          vec4 a = viewMatrix * vec4(p, 1.0); vec3 dir = mat3(viewMatrix) * go;
          float size = 0.05 + 0.06 * fract(aAt.w * 7.0);
          vec2 along = dir.xy, side = length(along) > 0.0001 ? normalize(vec2(-along.y, along.x)) : vec2(1.0, 0.0), front = vec2(side.y, -side.x);
          a.xyz += dir * position.y * 0.5; a.xy += side * position.x * size + front * position.y * size;
          float d = -a.z; vQ = position.xy;
          vA = uFlakes * step(aAt.w, 0.25 + 0.75 * uFlakes) * smoothstep(2.5, 9.0, d) * (1.0 - smoothstep(34.0, 58.0, d)) / (1.0 + length(go) * 1.6);
          gl_Position = vA > 0.002 ? projectionMatrix * a : vec4(2.0, 2.0, 2.0, 1.0); }`,
        fragmentShader: `uniform vec3 uHorizon, uLight; varying vec2 vQ; varying float vA; void main(){ float r = dot(vQ, vQ); if (r > 1.0) discard; gl_FragColor = vec4(uHorizon * 1.6 + uLight * 0.3 + 0.05, vA * (1.0 - r) * 0.95); }`,
      }),
    );
    m.frustumCulled = false;
    m.renderOrder = 6;
    return m;
  }

  /** Builds one tile of land. It pauses often, so slow devices can spread the work over many frames. */
  private *buildTile(tx: number, tz: number): Generator<void, Tile | null> {
    const ox = tx * TILE;
    const oz = tz * TILE;
    const step = TILE / SEG;
    const N = SEG + 3; // One extra ring so normals match across tile borders.
    const { h, gully, top } = yield* tileHeights(ox, oz);
    if (top < -45 && !roadCrosses(ox, TILE)) return null;

    const V = SEG + 1;
    const pos = new Float32Array(V * V * 3);
    const nor = new Float32Array(V * V * 3);
    const col = new Float32Array(V * V * 3);
    const idx: number[] = [];
    const n = new THREE.Vector3();
    const mix = (a: C3, b: C3, t: number): C3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    for (let j = 0; j < V; j += 1) {
      if (j % 12 === 11) yield;
      for (let i = 0; i < V; i += 1) {
        const k = j * V + i;
        const c = (j + 1) * N + i + 1;
        const y = h[c];
        n.set(h[c - 1] - h[c + 1], step * 2, h[c - N] - h[c + N]).normalize();
        pos.set([i * step, y, j * step], k * 3);
        nor.set([n.x, n.y, n.z], k * 3);
        let t: C3;
        if (y < 0) {
          // Lagoon: turquoise shallows that sink into blue.
          t = y > -14 ? mix([0.16, 0.7, 0.62], [0.55, 0.62, 0.42], (y + 14) / 14) : mix([0.005, 0.05, 0.09], [0.16, 0.7, 0.62], smooth(-50, -14, y));
        } else t = [gully[c] * 0.5 + 0.5, 0.45, 0.34];
        col.set(t, k * 3);
        if (i < SEG && j < SEG) idx.push(k, k + V, k + 1, k + 1, k + V, k + V + 1);
      }
    }
    // The deep sea floor is black water anyway: leaving it out saves lighting pixels nobody sees.
    const shown = idx.filter((_, i) => {
      const t = i - (i % 3);
      return pos[idx[t] * 3 + 1] > -46 || pos[idx[t + 1] * 3 + 1] > -46 || pos[idx[t + 2] * 3 + 1] > -46;
    });
    yield;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.setIndex(shown);
    const group = new THREE.Group();
    group.position.set(ox, 0, oz);
    const ground = new THREE.Mesh(g, this.land);
    group.add(ground);
    let coarse: THREE.BufferGeometry | null = null;
    const slots = { far: -1, road: -1, beam: -1 };
    const key = `${tx},${tz}`;
    const pools = this.pools;
    if (detail.phone) {
      yield;
      coarse = coarseLand(g, ox, oz);
      yield;
      slots.far = this.far?.add(coarse) ?? -1;
      yield;
    }

    // Ground height read back from the tile's own grid: far cheaper than the noise.
    const at = (x: number, z: number): number => {
      const u = x / step + 1;
      const v = z / step + 1;
      const i = Math.floor(u);
      const j = Math.floor(v);
      const a = u - i;
      const b = v - j;
      const k = j * N + i;
      return (h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + N] * (1 - a) + h[k + N + 1] * a) * b;
    };

    // Forests, boulders, villages, fuel tanks and one possible lighthouse, all from the tile's own seed.
    const spruce: THREE.Matrix4[] = [];
    const leafy: THREE.Matrix4[] = [];
    const rocks: THREE.Matrix4[] = [];
    const houses: THREE.Matrix4[] = [];
    const tanks: THREE.Matrix4[] = [];
    const q = new THREE.Quaternion();
    const Y = new THREE.Vector3(0, 1, 0);
    let light: THREE.Vector3 | null = null;
    const seed = Math.imul(tx, 7919) ^ tz;
    const place = (list: THREE.Matrix4[], x: number, y: number, z: number, yaw: number, sx: number, sy: number, sz: number): void =>
      void list.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(Y, yaw), new THREE.Vector3(sx, sy, sz)));
    if (top > 1) {
      for (let k = 0; k < 3000; k += 1) {
        if (k % 100 === 99) yield;
        const x = hash2(k, seed, 1) * TILE;
        const z = hash2(k, seed, 2) * TILE;
        const y = at(x, z);
        if (y < -1.5) continue;
        const slope = Math.abs(at(Math.min(TILE, x + 12), z) - y) + Math.abs(at(x, Math.min(TILE, z + 12)) - y);
        const road = roadGap(ox + x, oz + z);
        if (road < (this.riding ? 27 : 21) || (this.riding && road < 130 && cleared(ox + x, oz + z))) continue;
        const pick = hash2(k, seed, 7);
        if (!light && !(this.riding && road < 400) && k < 1100 && y > 2.5 && y < 26 && slope < 7 && road > 60) light = new THREE.Vector3(x, y - 1, z);
        if (pick < (slope > 13 ? 0.12 : y < 5 ? 0.1 : 0.012)) {
          const s = 1 + hash2(k, seed, 8) ** 4 * 7;
          place(rocks, x, y - s * 0.12, z, k, s, s * (0.7 + hash2(k, seed, 9) * 0.6), s);
          continue;
        }
        if (y < 2) continue;
        const town = fbm((ox + x) / 320, (oz + z) / 320, 2, 71);
        if (y < 22 && y > 3 && slope < 5 && town > 0.6) {
          if (k > 1100) continue;
          if (tanks.length < 5 && y < 13 && town > 0.63 && pick > 0.9) place(tanks, x, y - 0.6, z, k, 1, 0.8 + hash2(k, seed, 4) * 0.7, 1);
          else if (houses.length < 46) place(houses, x, y - 0.8, z, Math.floor(hash2(k, seed, 3) * 8) * 0.785, 1, 0.8 + hash2(k, seed, 4) * 0.8, 1);
        } else if (y > 5 && y < 250 && slope < 19) {
          // Forests gather in stands with clearings between them.
          if (fbm((ox + x) / 230, (oz + z) / 230, 2, 77) + (pick - 0.5) * 0.3 < 0.45) continue;
          // Trees shrink towards the tree line.
          const s = (0.62 + hash2(k, seed, 5) * 0.75) * (1 - 0.45 * smooth(90, 250, y));
          const broad = y < 60 && fbm((ox + x) / 170, (oz + z) / 170, 1, 78) > 0.54;
          place(broad ? leafy : spruce, x, y - 0.5, z, k, s, s * (0.8 + hash2(k, seed, 6) * 0.45), s);
        }
      }
    }
    // Undergrowth: thickest at the edge of the woods, thinning out into the open.
    const bushes: THREE.Matrix4[] = [];
    if (top > 3) {
      for (let k = 0; k < 1300; k += 1) {
        if (k % 100 === 99) yield;
        const x = hash2(k, seed, 21) * TILE;
        const z = hash2(k, seed, 22) * TILE;
        const y = at(x, z);
        if (y < 2.6 || y > 270) continue;
        const wood = fbm((ox + x) / 230, (oz + z) / 230, 2, 77);
        if (Math.abs(wood - 0.46) * 5 + hash2(k, seed, 23) * 0.6 > 0.95) continue;
        if (Math.abs(at(Math.min(TILE, x + 12), z) - y) + Math.abs(at(x, Math.min(TILE, z + 12)) - y) > 17 || roadGap(ox + x, oz + z) < (this.riding ? 23 : 17) || (this.riding && cleared(ox + x, oz + z))) continue;
        const s = 0.5 + hash2(k, seed, 24) ** 2 * 0.9;
        place(bushes, x, y - 0.4, z, k, s * (0.8 + hash2(k, seed, 25) * 0.5), s, s);
      }
    }
    const fine: THREE.Object3D[] = [];
    const forests: THREE.InstancedMesh[] = [];
    const flat: THREE.Object3D[] = [];
    let piers: THREE.Object3D | null = null;
    const tone = new THREE.Color();
    const scatter = (list: THREE.Matrix4[], geo: THREE.BufferGeometry, mat: THREE.Material, vary = 0): THREE.InstancedMesh | null => {
      if (list.length === 0) return null;
      const m = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((mm, i) => {
        m.setMatrixAt(i, mm);
        if (vary > 0) m.setColorAt(i, tone.setRGB(1 + (hash2(i, seed, 12) - 0.4) * vary, 1 + (hash2(i, seed, 13) - 0.5) * vary * 0.7, 1 + (hash2(i, seed, 14) - 0.55) * vary));
      });
      m.computeBoundingSphere();
      group.add(m);
      return m;
    };
    yield;
    for (const m of [scatter(spruce, this.spruceGeo, this.treeMat, 0.3), scatter(leafy, this.leafGeo, this.treeMat, 0.4)]) {
      if (!m) continue;
      m.userData.leafy = m.geometry === this.leafGeo;
      forests.push(m);
    }
    // Far away one kind of tree has to do for the whole tile: half the draw calls.
    let woods: THREE.InstancedMesh | null = null;
    if (this.farSpruce && this.farLeaf) {
      const some = [...spruce, ...leafy].filter((_, i) => hash2(i, seed, 15) < detail.woods[2]);
      woods = scatter(some, leafy.length > spruce.length ? this.farLeaf : this.farSpruce, this.treeMat, 0.35);
      if (woods) woods.visible = false;
    }
    yield;
    rocks.sort((a, b) => b.elements[5] - a.elements[5]);
    if (this.riding) this.solids.set(key, this.harden(spruce, leafy, rocks, ox, oz));
    for (const m of [scatter(rocks, this.boulderGeo, this.boulder), scatter(bushes, this.bushGeo, this.treeMat, 0.5)]) {
      if (!m) continue;
      m.userData.sorted = true;
      fine.push(m);
    }
    yield;
    const built: THREE.Object3D[] = [];
    const dye = (vary: number) => (i: number): THREE.Color => tone.setRGB(1 + (hash2(i, seed, 12) - 0.4) * vary, 1 + (hash2(i, seed, 13) - 0.5) * vary * 0.7, 1 + (hash2(i, seed, 14) - 0.55) * vary);
    if (pools) {
      pools.house.add(key, houses, ox, oz, TILE, dye(0.35));
      pools.roof.add(key, houses, ox, oz, TILE, dye(0.4));
      pools.window.add(key, houses, ox, oz, TILE, null);
      pools.tank.add(key, tanks, ox, oz, TILE, dye(0.25));
    } else for (const m of [
      scatter(houses, this.houseGeo, this.houseMat, 0.35),
      scatter(houses, this.roofGeo, this.steel, 0.4),
      scatter(houses, this.windowGeo, this.windowMat),
      scatter(tanks, this.tankGeo, this.steel, 0.25),
    ]) if (m) built.push(m);

    yield;
    const way = roadInTile(ox, oz, TILE, groundHeight, this.riding);
    if (way) {
      if (this.roads && this.beams) {
        const [a, b] = [pick(way.road, null, ox, oz), pick(way.deck, null, ox, oz)];
        slots.road = this.roads.add(a);
        slots.beam = this.beams.add(b);
      } else {
        const road = new THREE.Mesh(way.road, this.roadMat);
        const deck = new THREE.Mesh(way.deck, this.steel);
        group.add(road, deck);
        flat.push(road, deck);
      }
      piers = scatter(way.piers, this.pierGeo, this.concrete);
      if (piers) built.push(piers);
      if (pools) pools.lamp.add(key, way.lamps, ox, oz, TILE, null);
      else scatter(way.lamps, this.streetGeo, this.streetMat);
      const haze = scatter(way.lamps, this.hazeGeo, this.hazeMat);
      if (haze) haze.renderOrder = 3;
      // On land the riders may leave the road; rails stand only where it is a bridge.
      const rails = !this.riding ? way.rails : way.rails.filter(({ elements: e }) => groundHeight(ox + e[12] + Math.sign(roadPlace(ox + e[12], oz + e[14]).u) * 8, oz + e[14]) <= 7);
      for (const m of [scatter(rails, this.railGeo, this.steel), scatter(way.lamps, this.postGeo, this.steel), haze]) if (m) fine.push(m);
    }

    let lamp: Lighthouse | null = null;
    if (light && hash2(tx, tz, 33) < 0.42) {
      const tower = new THREE.Group();
      tower.position.copy(light);
      const bulb = new THREE.Mesh(this.lampGeo, this.lampMat);
      bulb.position.y = 64;
      const beam = new THREE.Group();
      beam.position.y = 64;
      const cone = new THREE.Mesh(this.beamGeo, this.beamMat);
      cone.renderOrder = 5;
      // The main view gets marched beams; this simple cone is only for the mirror.
      cone.visible = false;
      beam.userData.cone = cone;
      beam.add(cone);
      if (pools) {
        const foot = [new THREE.Matrix4().setPosition(light)];
        pools.tower.add(key, foot, ox, oz, TILE, null);
        pools.cap.add(key, foot, ox, oz, TILE, null);
        pools.bulb.add(key, [new THREE.Matrix4().setPosition(light.x, light.y + 64, light.z)], ox, oz, TILE, null);
        tower.add(beam);
      } else {
        const walls = [new THREE.Mesh(this.towerGeo, this.brick), new THREE.Mesh(this.capGeo, this.capMat)];
        tower.add(...walls, bulb, beam);
        built.push(...walls);
      }
      group.add(tower);
      lamp = { beam, phase: hash2(tx, tz, 34) * 6.28 };
    }
    if (detail.phone) {
      // Land never moves: only the lighthouse beam needs its place worked out again every frame.
      group.traverse((o) => {
        o.updateMatrix();
        o.matrixAutoUpdate = o === lamp?.beam;
      });
      group.updateMatrixWorld(true);
      group.updateMatrixWorld = () => lamp?.beam.updateMatrixWorld();
    }
    this.group.add(group);
    return { group, lamp, fine, forests, built, flat, piers, ground, near: g, coarse, woods, slots, key, cx: ox + TILE / 2, cz: oz + TILE / 2 };
  }

  /** Sorts trunks and boulders into a grid of small cells. */
  private harden(spruce: THREE.Matrix4[], leafy: THREE.Matrix4[], rocks: THREE.Matrix4[], ox: number, oz: number): Map<number, Solid[]> {
    const grid = new Map<number, Solid[]>();
    const put = (list: THREE.Matrix4[], tree: boolean): void => list.forEach(({ elements: e }, i) => {
      const s = Math.hypot(e[0], e[1], e[2]);
      const high = Math.hypot(e[4], e[5], e[6]);
      // Stones no higher than a wheel are just rolled over.
      if (!tree && high < 1.25) return;
      const r = tree ? 0.34 * s : 0.84 * s;
      const o: Solid = { x: ox + e[12], z: oz + e[14], r, top: e[13] + (tree ? 18 : 0.62) * high, tree, part: tree ? i / list.length : 0 };
      const reach = r + 0.6;
      for (let a = Math.floor((o.x - reach) / CELL); a <= Math.floor((o.x + reach) / CELL); a += 1) for (let b = Math.floor((o.z - reach) / CELL); b <= Math.floor((o.z + reach) / CELL); b += 1) {
        const k = a * 65536 + b;
        const cell = grid.get(k);
        if (cell) cell.push(o);
        else grid.set(k, [o]);
      }
    });
    put(spruce, true);
    put(leafy, true);
    put(rocks, false);
    return grid;
  }

  /** What a wheel at this place runs into: a house, a lamp post, a tree or a boulder. */
  public touch(x: number, z: number, y: number, r: number): Bump | null {
    const wall = this.town?.touch(x, z, y, r);
    if (wall) return wall;
    const round = (cx: number, cz: number, cr: number, kind: Bump["kind"]): Bump | null => {
      const [dx, dz] = [x - cx, z - cz];
      const d = Math.hypot(dx, dz);
      return d >= cr + r ? null : { nx: d > 0.001 ? dx / d : 1, nz: d > 0.001 ? dz / d : 0, deep: cr + r - d, kind, vx: 0, vz: 0 };
    };
    const at = roadPlace(x, z);
    if (Math.abs(at.u) > DECK - 2 && Math.abs(at.u) < DECK + 1.5 && y < ROAD_Y + 9 && y > ROAD_Y - 3) {
      // Lamps stand every fifty metres, on one side and then on the other.
      const n = Math.round(z / 50);
      const p = roadPoint(at.k, n * 50, (n % 2 === 0 ? 1 : -1) * (DECK - 0.4), this.at);
      const hit = round(p.x, p.z, 0.16, "post");
      if (hit) return hit;
    }
    const cell = this.solids.get(`${Math.floor(x / TILE)},${Math.floor(z / TILE)}`)?.get(Math.floor(x / CELL) * 65536 + Math.floor(z / CELL));
    if (cell) for (const o of cell) {
      if (y > o.top || o.part > this.lush) continue;
      const hit = round(o.x, o.z, o.r, o.tree ? "tree" : "rock");
      if (hit) return hit;
    }
    return null;
  }

  /** The lamp heads next to a place on the road. */
  public lampsNear(x: number, z: number, show: (at: THREE.Vector3) => void): void {
    const k = roadIndex(x);
    const n = Math.round(z / 50);
    for (const i of [n, n - 1, n + 1]) {
      roadPoint(k, i * 50, (i % 2 === 0 ? 1 : -1) * (DECK - 0.4 - 3.3), this.at);
      show(this.at.setY(ROAD_Y + LAMP_HEAD.y));
    }
  }

  /** Changes between the world of the riders and that of everything that flies or floats. All land is built again. */
  /** The town's builder, before anybody rides there. */
  public found(): void {
    if (this.town) return;
    this.town = new Town(this.u, this.surf.brick.map);
    this.group.add(this.town.group);
  }

  public ride(on: boolean): void {
    if (on === this.riding) return;
    if (this.job) {
      // Finished first, or half of it would stay behind in the shared drawing jobs.
      let step = this.job.work.next();
      while (!step.done) step = this.job.work.next();
      if (step.value) this.dropTile(step.value);
      this.job = null;
    }
    for (const t of this.tiles.values()) if (t) this.dropTile(t);
    this.tiles.clear();
    this.solids.clear();
    this.queue = [];
    this.center = "";
    this.riding = on;
    wind(on);
    if (on) this.found();
    if (this.town) {
      this.town.on = this.town.group.visible = on;
      if (!on) this.town.clear();
    }
    this.traffic.group.visible = !on;
    this.mirror.level = on ? ROAD_Y : 0;
    this.u.uLevel.value = this.mirror.level;
    // A bike is small: its shadow gets all the points there are.
    const half = on ? 11 : 16;
    Object.assign(this.sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half });
    this.sun.shadow.camera.updateProjectionMatrix();
  }

  private dropTile(t: Tile): void {
    this.solids.delete(t.key);
    this.group.remove(t.group);
    t.near.dispose();
    t.coarse?.dispose();
    this.far?.drop(t.slots.far);
    this.roads?.drop(t.slots.road);
    this.beams?.drop(t.slots.beam);
    for (const p of Object.values(this.pools ?? {})) p.drop(t.key);
    for (const o of t.group.children) {
      if (o instanceof THREE.InstancedMesh) o.dispose();
      else if (o instanceof THREE.Mesh) o.geometry.dispose();
    }
  }

  /** Requests the tiles around a point and builds up to `budget` of the nearest. */
  public stream(x: number, z: number, budget: number): void {
    const cx = Math.floor(x / TILE);
    const cz = Math.floor(z / TILE);
    const key = `${cx},${cz}`;
    if (key !== this.center) {
      this.center = key;
      this.queue = [];
      for (let j = -RADIUS; j <= RADIUS; j += 1) {
        for (let i = -RADIUS; i <= RADIUS; i += 1) {
          if (i * i + j * j <= RADIUS * RADIUS + 2 && !this.tiles.has(`${cx + i},${cz + j}`)) this.queue.push([cx + i, cz + j]);
        }
      }
      this.queue.sort((a, b) => Math.hypot(a[0] - cx, a[1] - cz) - Math.hypot(b[0] - cx, b[1] - cz));
      for (const [k, t] of this.tiles) {
        const [i, j] = k.split(",").map(Number);
        if (Math.max(Math.abs(i - cx), Math.abs(j - cz)) <= RADIUS + 1) continue;
        if (t) this.dropTile(t);
        this.tiles.delete(k);
      }
    }
    if (budget === 1 && detail.build > 0) return this.buildSlowly(cx, cz);
    for (let n = 0; n < budget && this.queue.length > 0; n += 1) this.buildNext();
  }

  private buildNext(): void {
    const [i, j] = this.queue.shift()!;
    if (this.tiles.has(`${i},${j}`)) return;
    const work = this.buildTile(i, j);
    let step = work.next();
    while (!step.done) step = work.next();
    this.tiles.set(`${i},${j}`, step.value);
  }

  /** Builds missing land, the nearest first, until `ms` milliseconds are over. */
  public hurry(ms: number): void {
    const until = performance.now() + ms;
    while (this.queue.length > 0 && performance.now() < until) this.buildNext();
  }

  /** How many tiles away the nearest missing land is. */
  public get gap(): number {
    const next = this.queue[0];
    if (!next) return Infinity;
    const [x, z] = this.center.split(",").map(Number);
    return Math.hypot(next[0] - x, next[1] - z);
  }

  /** Works on the next tile for a few milliseconds and goes on with it in the next frame. */
  private buildSlowly(cx: number, cz: number): void {
    const until = performance.now() + detail.build;
    do {
      if (!this.job) {
        const next = this.queue.shift();
        if (!next) return;
        if (this.tiles.has(`${next[0]},${next[1]}`)) continue;
        this.job = { i: next[0], j: next[1], work: this.buildTile(next[0], next[1]) };
      }
      const { i, j, work } = this.job;
      const step = work.next();
      if (!step.done) continue;
      this.job = null;
      if (Math.max(Math.abs(i - cx), Math.abs(j - cz)) <= RADIUS + 1 && !this.tiles.has(`${i},${j}`)) this.tiles.set(`${i},${j}`, step.value);
      else if (step.value) this.dropTile(step.value);
    } while (performance.now() < until);
  }

  /* ------------------------------- Weather ------------------------------ */

  public setLook(index: number, instant = false): void {
    const i = Math.max(0, Math.min(this.looks.length - 1, index));
    this.goal = this.looks[i];
    this.skyGoal = this.skies[i];
    this.drift = 0;
    if (instant) {
      this.apply(1);
      this.now = this.goal;
    }
  }

  /** The current look, for things outside the world that need to match it. */
  public get look(): Look {
    return this.now;
  }

  /** Rough water for the boat: higher swell and short chop. Eased in, so the sea never jumps. */
  public rough = 0;

  private get swell(): number {
    const calm = this.now.swell;
    return calm + (Math.max(2.8, Math.min(3.9, calm * 1.5)) - calm) * this.rough;
  }

  /** Height of the wind's own waves: more of it in a storm. */
  private get wind(): number {
    return this.rough * (0.78 + 0.14 * this.now.swell);
  }

  /**
   * Height of the water at a point, for things that float on it. The waves also carry water
   * sideways, so this first finds the bit of sea that has been pushed to this very place.
   * No hull can follow short waves at full speed: with `skim` it feels only a little of them and
   * rides near their tops, while the long ones still throw it into the air.
   */
  public seaHeight(x: number, z: number, time: number, skim = 0): number {
    const a = this.swell;
    const w = this.wind;
    const n = w > 0 ? SEA.length : SWELL.length;
    let [px, pz, y] = [x, z, 0];
    for (let turn = 0; turn < 3; turn += 1) {
      let [ox, oz] = [0, 0];
      y = 0;
      for (let i = 0; i < n; i += 1) {
        const [dx, dz, k, speed, part, steep] = SEA[i];
        const h = part * (i < SWELL.length ? a : w);
        const t = (dx * px + dz * pz) * k - speed * time;
        const c = Math.cos(t) * h * steep;
        y += i > LONG && skim > 0 ? h * (Math.sin(t) * (1 - 0.85 * skim) + 0.5 * skim) : Math.sin(t) * h;
        ox += dx * c;
        oz += dz * c;
      }
      px = x - ox;
      pz = z - oz;
    }
    return y;
  }

  /** Forces the rain on, so its shader can be built before the first storm. */
  public showRain(on: boolean): void {
    this.rain.visible = on || this.now.rain > 0.02;
    this.snow.visible = on || this.now.flakes > 0.02;
  }

  private apply(t: number): void {
    const a = this.now;
    const b = this.goal;
    const c3 = (p: C3, q: C3): C3 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
    const n1 = (p: number, q: number): number => p + (q - p) * t;
    this.now = {
      name: b.name, snow: n1(a.snow, b.snow), flakes: n1(a.flakes, b.flakes), bolts: b.bolts,
      zenith: c3(a.zenith, b.zenith), horizon: c3(a.horizon, b.horizon), glow: c3(a.glow, b.glow), sea: c3(a.sea, b.sea), light: c3(a.light, b.light), sun: c3(a.sun, b.sun),
      cloud: c3(a.cloud, b.cloud), cloudShade: c3(a.cloudShade, b.cloudShade), fog: n1(a.fog, b.fog), stars: n1(a.stars, b.stars), ambient: n1(a.ambient, b.ambient), rain: n1(a.rain, b.rain), cover: n1(a.cover, b.cover), cloudY: n1(a.cloudY, b.cloudY), dust: n1(a.dust, b.dust), murk: n1(a.murk, b.murk), air: n1(a.air, b.air), valley: n1(a.valley, b.valley), swell: n1(a.swell, b.swell), lamps: n1(a.lamps, b.lamps),
    };
    const l = this.now;
    const put = (k: string, v: C3): void => void (this.u[k].value as THREE.Vector3).set(v[0], v[1], v[2]);
    put("uZenith", l.zenith);
    put("uHorizon", l.horizon);
    put("uGlow", l.glow);
    put("uSea", l.sea);
    put("uLight", l.light);
    put("uCloud", l.cloud);
    put("uShade", l.cloudShade);
    put("uSun", l.sun);
    (this.u.uSun.value as THREE.Vector3).normalize();
    this.u.uFog.value = l.fog;
    this.u.uStars.value = l.stars;
    this.u.uRain.value = l.rain;
    // A rider sees the ground from so near that snow must lie in the valleys too.
    this.u.uSnow.value = l.snow > 0.9 && this.riding ? 1.3 : l.snow;
    this.u.uFlakes.value = l.flakes;
    this.u.uCover.value = l.cover;
    this.u.uCloudY.value = l.cloudY;
    for (let i = 0; i < this.lut.length; i += 1) this.lut[i] += (this.skyGoal.lut[i] - this.lut[i]) * t;
    writeSky(this.skyTex, this.lut);
    const sun = this.u.uSun.value as THREE.Vector3;
    for (let k = 0; k < 3; k += 1) {
      this.airA[k] += (this.skyGoal.air[k] - this.airA[k]) * t;
      this.airB[k] += (this.skyGoal.airSun[k] - this.airB[k]) * t;
      AIR.uAirA.value[k] = this.airA[k];
      AIR.uAirB.value[k] = this.airB[k];
      AIR.uAirSun.value[k] = sun.getComponent(k);
    }
    AIR.uAirK.value.set([l.air, l.valley, 85]);
    this.u.uLamps.value = 0.15 + l.lamps * 0.85;
    this.fog.color.setRGB(...l.horizon);
    this.fog.density = l.fog;
    const m = Math.max(...l.light);
    this.sun.color.setRGB(l.light[0] / m, l.light[1] / m, l.light[2] / m);
    this.sun.intensity = m * 1.15;
    this.hemi.color.setRGB(l.horizon[0] * 1.6 + 0.12, l.horizon[1] * 1.6 + 0.14, l.horizon[2] * 1.6 + 0.2);
    this.hemi.groundColor.setRGB(l.sea[0] + 0.03, l.sea[1] + 0.03, l.sea[2] + 0.04);
    this.hemi.intensity = 1.5 * l.ambient;
    this.rain.visible = l.rain > 0.02;
    this.snow.visible = l.flakes > 0.02;
    this.windowMat.color.setRGB(3 * l.lamps + 0.1, 1.7 * l.lamps + 0.12, 0.6 * l.lamps + 0.16);
    this.streetMat.color.setRGB(9 * l.lamps + 0.3, 5.8 * l.lamps + 0.3, 2.6 * l.lamps + 0.3);
  }

  public update(time: number, dt: number, focus: THREE.Vector3, eye: THREE.Vector3): void {
    if (this.now !== this.goal) {
      // An approach never quite arrives: settle once it can no longer be seen.
      this.drift += dt;
      this.apply(this.drift > 7 ? 1 : 1 - Math.exp(-dt * 0.9));
      if (this.drift > 7) this.now = this.goal;
    } else this.drift = 0;
    this.flash = Math.max(0, this.flash - dt * 3.4);
    this.u.uTime.value = time;
    this.u.uSwell.value = this.swell;
    this.u.uChop.value = this.wind;
    // How fast the camera itself moves decides how the rain streaks.
    if (dt > 0) {
      const rush = this.u.uRush.value as THREE.Vector3;
      const v = this.lastEye.subVectors(eye, this.lastEye).divideScalar(dt);
      if (v.length() < 900) rush.lerp(v, Math.min(1, dt * 8));
      this.lastEye.copy(eye);
    }
    this.clouds.update(time, eye, this.now.cover);
    const spark = this.flash * (0.6 + 0.4 * Math.sin(time * 90));
    this.u.uFlash.value = spark;
    // A strike lights the land for a moment, not only the sky.
    this.hemi.intensity = 1.5 * this.now.ambient + spark * 2.6;
    this.dome.position.copy(eye);
    this.ocean.position.set(eye.x, 0, eye.z);
    this.seabed.position.set(eye.x, -61, eye.z);
    this.sun.target.position.copy(focus);
    this.sun.position.copy(focus).addScaledVector(this.u.uSun.value as THREE.Vector3, 80);
    if (!this.riding) this.traffic.update(time, focus.x, focus.z);
    if (this.pools) {
      for (const p of Object.values(this.pools)) p.settle(eye.x, eye.z, this.poolsAt !== this.center);
      this.poolsAt = this.center;
    }
    // Between houses and hills nobody sees far: on phones the simpler land begins sooner for a rider.
    const near = this.riding && detail.phone ? 1.7 : 1;
    for (const t of this.tiles.values()) {
      if (!t) continue;
      if (t.lamp) t.lamp.beam.rotation.y = time * 0.5 + t.lamp.phase;
      // With fewer things to draw, their distances shrink as well.
      const d = Math.max(Math.abs(t.cx - eye.x), Math.abs(t.cz - eye.z)) * near / (0.4 + 0.6 * this.lush);
      for (const o of t.fine) {
        o.visible = d < detail.fine;
        // Rocks are sorted by size: far away only the big ones matter.
        if (o.userData.sorted) (o as THREE.InstancedMesh).count = Math.ceil((o as THREE.InstancedMesh).instanceMatrix.count * (d < detail.fineNear ? 1 : 0.35) * this.lush);
      }
      if (detail.phone) for (const o of t.built) o.visible = d < detail.built;
      if (t.coarse) {
        t.ground.visible = d < detail.landNear || t.slots.far < 0;
        if (t.slots.far >= 0) this.far?.show(t.slots.far, !t.ground.visible);
        if (t.slots.beam >= 0) this.beams?.show(t.slots.beam, d < detail.trees[1]);
        for (const f of t.forests) {
          const leafy = f.userData.leafy as boolean;
          if (d < detail.treeNear) f.geometry = leafy ? this.leafGeo : this.spruceGeo;
          else f.geometry = (leafy ? this.farLeaf : this.farSpruce) ?? f.geometry;
          f.visible = d < detail.trees[1];
        }
        if (t.woods) {
          t.woods.visible = d >= detail.trees[1] && d < 5400;
          t.woods.count = Math.ceil(t.woods.instanceMatrix.count * this.lush);
        }

      }
      for (const f of t.forests) f.count = Math.ceil(f.instanceMatrix.count * detail.woods[d < detail.trees[0] ? 0 : d < detail.trees[1] ? 1 : 2] * this.lush);
    }
  }

  /** Leaves out whole tiles of land that the camera can't see, before every single thing on them is looked at. */
  public aim(camera: THREE.PerspectiveCamera): void {
    this.frustum.setFromProjectionMatrix(this.sight.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const t of this.tiles.values()) if (t) t.group.visible = this.frustum.intersectsSphere(this.ball.set(this.at.set(t.cx, 170, t.cz), 860));
  }

  /** Draws the mirrored world. Surfaces that lie in the mirror are left out. */
  public reflect(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, hide: readonly THREE.Object3D[], whole = false): void {
    const off: THREE.Object3D[] = [this.ocean, this.seabed, this.rain, this.snow, this.vapour.layer, ...(this.roads && this.beams ? [this.roads.mesh, this.beams.mesh] : []), ...(this.riding && this.town ? this.town.far(camera.position, detail.phone ? 150 : 420) : []), ...hide].filter((o) => o.visible);
    const cones: THREE.Object3D[] = [];
    const eye = camera.position;
    for (const t of this.tiles.values()) {
      if (!t) continue;
      t.group.visible = true;
      const d = whole ? 0 : Math.max(Math.abs(t.cx - eye.x), Math.abs(t.cz - eye.z));
      const far = d > detail.mirrorFar;
      if (d > detail.builtMirror) for (const o of t.built) if (o.visible && o !== t.piers) off.push(o);
      for (const o of far ? [...t.flat, ...t.fine, ...t.forests, ...(t.woods ? [t.woods] : [])] : t.flat) if (o.visible) off.push(o);
      // Close to the road its own pillars would stand in the way of what it mirrors.
      if (whole) for (const o of [...t.fine, ...t.forests]) o.visible = true;
      else if ((eye.y < 40 || d > detail.builtMirror) && t.piers?.visible) off.push(t.piers);
      const cone = t.lamp?.beam.userData.cone as THREE.Object3D | undefined;
      if (cone && (!detail.phone || d < 2600)) cones.push(cone);
    }
    for (const o of off) o.visible = false;
    for (const c of cones) c.visible = true;
    this.clouds.mesh.visible = true;
    // The shadow of the last picture is good enough here: drawing it twice would cost as much as the mirror itself.
    renderer.shadowMap.autoUpdate = false;
    this.mirror.render(renderer, this.scene, camera);
    renderer.shadowMap.autoUpdate = true;
    this.clouds.mesh.visible = false;
    for (const o of off) o.visible = true;
    for (const c of cones) c.visible = false;
  }

  /** Copies the nearest lighthouse beams into the volumetric pass; returns how many. */
  public beamsNear(eye: THREE.Vector3, pos: THREE.Vector3[], dir: THREE.Vector3[]): number {
    const near: Array<[number, Lighthouse]> = [];
    for (const t of this.tiles.values()) if (t?.lamp) near.push([Math.hypot(t.cx - eye.x, t.cz - eye.z), t.lamp]);
    near.sort((a, b) => a[0] - b[0]);
    const n = Math.min(MAX_BEAMS, near.length);
    for (let i = 0; i < n; i += 1) {
      const b = near[i][1].beam;
      b.getWorldPosition(pos[i]);
      dir[i].set(-Math.sin(b.rotation.y), -0.03, -Math.cos(b.rotation.y)).normalize();
    }
    return n;
  }

  /** Values other passes share with the world: sun, fog, time and noise. */
  public get shared(): Record<string, THREE.IUniform> {
    return this.u;
  }

  /** Draws the cloud shapes. Call once at the start and after a lost graphics context. */
  public bakeClouds(renderer: THREE.WebGLRenderer): void {
    this.clouds.bake(renderer);
  }

  /** Sky-only scene for baking reflections. */
  public skyScene(): THREE.Scene {
    if (this.bakeScene) return this.bakeScene;
    const s = new THREE.Scene();
    // The baker makes and drops a material like this each time. Holding a twin keeps its shader built.
    const twin = new THREE.MeshBasicMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, color: "#000000" });
    const dot = new THREE.Mesh(new THREE.BoxGeometry(0.001, 0.001, 0.001), twin);
    dot.frustumCulled = false;
    s.add(dot);
    this.bin.push(twin, dot.geometry);
    this.bakeScene = s;
    const d = new THREE.Mesh(this.dome.geometry, this.dome.material);
    d.scale.setScalar(0.01);
    s.add(d);
    return s;
  }

  public dispose(): void {
    for (const t of this.tiles.values()) if (t) this.dropTile(t);
    this.tiles.clear();
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) o.geometry.dispose();
    });
    this.traffic.dispose();
    this.town?.dispose();
    this.clouds.dispose();
    this.vapour.dispose();
    this.skyTex.dispose();
    (this.u.uWaves.value as THREE.Texture).dispose();
    this.mirror.dispose();
    this.wake.dispose();
    this.horizon.dispose();
    this.treeMat.map?.dispose();
    for (const p of Object.values(this.surf)) for (const t of [p.map, p.packed, p.normal, p.orm]) t.dispose();
    for (const d of [this.boulder, this.boulderGeo, this.spruceGeo, this.leafGeo, this.bushGeo, ...(this.farSpruce && this.farLeaf ? [this.farSpruce, this.farLeaf] : []), this.roofGeo, this.steel, this.tankGeo, this.roadMat, this.railGeo, this.postGeo, this.pierGeo, this.concrete, this.streetGeo, this.streetMat, this.hazeGeo, this.hazeMat, ...this.carMats]) d.dispose();
    for (const d of [this.land, this.treeMat, this.houseGeo, this.houseMat, this.windowGeo, this.windowMat, this.towerGeo, this.brick, this.capGeo, this.capMat, this.lampGeo, this.lampMat, this.beamGeo, this.beamMat, ...this.bin]) d.dispose();
  }
}
