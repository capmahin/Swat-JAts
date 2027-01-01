/**
 * SWAT JATS in 3D: third-person dogfights over the Ash Shelf.
 *
 * Same public interface as the 2D engine, so the menus, hangar, story, radar
 * and saved progress work unchanged on top of it.
 */
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { Sfx, type SfxName } from "../game/audio";
import type { GameCallbacks } from "../game/engine";
import { CRAZY } from "../game/edition";
import { store } from "../game/portal";
import { actForSector, AMBIENT_LINES, beatForSector, BOSS_LINES, ENDINGS, type EndingId } from "../game/story";
import { RACK, type MissileId } from "../game/rack";
import type { HudState, MetaState, Phase } from "../game/types";
import { craftKind, jetStyle, SHIP_COLORS, SHIP_JETS, skinFor, type JetStyle } from "../game/vector";
import { Particles, PUFF, Tracers } from "./effects";
import { Hangar, type ChoirType, type Craft } from "./models";
import { portrait, warmPortrait } from "./portraits";
import { Poster } from "./poster";
import { Beads, carrierGeometry, rocketGeometry, rocketPaint } from "./rockets";
import { MissileDeck } from "./deck";
import { GlowPass, smallColor } from "./glow";
import { DRONE_TIPS, Drones, MAX_DRONES } from "./drones";
import { breathe, made } from "./ahead";
import { fitting, GpuClock, Memory, ROOM } from "./pace";
import { VolumetricPass } from "./volumetric";
import { Cockpit } from "./cockpit";
import { bossFor, Lair, Monster, MONSTERS, type Beast, type MonsterKind } from "./monsters";
import { GAUGES, FORM } from "./boat";
import { FIRST_BOAT, vesselOf, type Vessel } from "./fleet";
import { Buoyancy } from "./buoyancy";
import { disposeRazorfin, Razorfin } from "./razorfin";
import { Surf } from "./surf";
import { Falls } from "./falls";
import { Debris, Vortices } from "./flow";
import { detail } from "./detail";
import { Tour } from "./tour";
import { Battle, ME } from "./battle";
import { Land } from "../battle/place";
import type { Settings } from "../battle/room";
import type { Race as RacePlan, Skill } from "../race/career";
import { GROUND } from "../battle/wings";
import { ASSIST, Race } from "./race";
import { LANES } from "./roads";
import { BIKE_SCALE, cycleEye, disposeCycles, stand } from "./cycle";
import { ACT_WEATHER, groundHeight, LOOKS, World } from "./world";

// A low sun mirrored in a flat wing is hundreds of times brighter than the paint and would hide the whole jet.
// Real film clips that glare; here it is held back before it reaches the picture.
THREE.ShaderChunk.lights_fragment_end += `
reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(0.05));
#ifdef USE_CLEARCOAT
clearcoatSpecularDirect = min(clearcoatSpecularDirect, vec3(0.08));
#endif
`;

const V3 = THREE.Vector3;
type V3 = THREE.Vector3;
/** Seconds of fire that charge the power missile of a battle, and the character all its jets share. */
const BATTLE_CHARGE = 6;
const EVEN: JetStyle = { ...jetStyle(0), speedMul: 1 };
const BEST_KEY = "vectorline.best.v1";
const PACE_KEY = "swatjats.pace.v1";
/** Milliseconds for a picture below which a graphics chip has the strength for the full edge smoothing. */
const QUICK = 6;
const MAX_MARK = 7;
const MAX_LASER = 10;
const MISSILE_INTERVAL = [0, 2.7, 2.15, 1.75, 1.4, 1.1, 0.9, 0.72];
const CD = { scatter: 1.45, nova: 6.5, barrage: 5, thunder: 11.5 };
const CRUISE = 150;
const CEILING = 1250;
/** How far the radar reaches. */
const RADAR = 1600;
/** Seconds of nitro in a full tank, and seconds to fill it again. In a race it takes longer: bold riding fills it faster. */
const NITRO = { burn: 4.5, fill: 6, race: 15 };
/** How long the missile camera stays on the blast. */
const BLAST_VIEW = 1.7;
const LOCK_RANGE = 1300;
/** Seconds a target must stay in the sight before missiles lock on. */
const LOCK_TIME = 0.5;
const STEER_KEYS = ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
/** Guns and power missiles can point this far (radians) away from the nose. */
const GIMBAL = 0.5;
/** The boat's turret reaches much further round. */
const TURRET = 1.15;
/** Weather each act of a boat run opens with. It starts in the sunset. */
const BOAT_WEATHER = [8, 8, 6, 4, 8];
/** Sectors that hide one of the six jammer buoys. */
const JAMMER_SECTORS = [2, 3, 5, 6, 8, 9];
const ROMAN = ["0", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
const roman = (n: number): string => ROMAN[n] ?? String(n);
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const rand = (a: number, b: number): number => a + Math.random() * (b - a);

const CHOIR_SPECS: Record<ChoirType, { model: string; hp: number; speed: number; turn: number; r: number; score: number; gap: number; burst: number }> = {
  hornet: { model: "CX-1 HORNET", hp: 5, speed: 135, turn: 0.85, r: 17, score: 100, gap: 2.8, burst: 2 },
  lance: { model: "CX-4 LANCE", hp: 4, speed: 185, turn: 0.95, r: 16, score: 140, gap: 3.2, burst: 1 },
  widow: { model: "CX-7 WIDOW", hp: 9, speed: 140, turn: 0.8, r: 18, score: 180, gap: 3.4, burst: 4 },
  bastion: { model: "CX-9 BASTION", hp: 24, speed: 105, turn: 0.5, r: 27, score: 320, gap: 2.6, burst: 6 },
};
/** The Choir flies under the callsigns of pilots who never came home. */
const LOST_PILOTS = ["HARROW-1", "VESPER-3", "TALLOW-6", "MARROW-2", "CINDER-9", "WICK-4", "GANNET-7", "SEXTON-5", "PYRE-8", "HOLLOW-3", "EMBER-1", "REQUIEM-6"];

type PickupType = "power" | "missile" | "laser" | "repair" | "overdrive" | "ghost" | "magnet" | "aegis";
const PICKUP_LOOK: Record<PickupType, { color: string; tag: string }> = {
  power: { color: "#b8ff5c", tag: "CANNON" },
  missile: { color: "#ffb04a", tag: "MISSILE" },
  // The charged shot: a laser in the classic game, a power missile here.
  laser: { color: "#ff6a4a", tag: "POWER MISSILE" },
  repair: { color: "#7df9ff", tag: "REPAIR" },
  overdrive: { color: "#ff9a5c", tag: "OVERDRIVE" },
  ghost: { color: "#e3b8ff", tag: "GHOST" },
  magnet: { color: "#5cff9d", tag: "MAGNET" },
  aegis: { color: "#c9a6ff", tag: "AEGIS" },
};

/** What the radio says before each boss. */
const MONSTER_LINES: Partial<Record<MonsterKind, string>> = {
  brine: "LANTERN — Big contact under the surface, Four. Spines, claws, and it's coming up fast.",
  nightfang: "VESPER-2 — Look up. That's no aircraft in the clouds. It's hunting by sound, and you're loud.",
  gloommaw: "LANTERN — The whole sea just opened its mouth. Stay clear of the arms and shoot down its throat.",
  grimhowl: "VESPER-2 — Something is standing on the ridge. It jumps between mountains. Don't let it land on you.",
  titan: "THE CHOIR — KNEEL. THE HORNED ONE IS OLDER THAN YOUR FLAG.",
  rotjaw: "LANTERN — Heat bloom on the mountain. It's covered in spores, Four. Aim for the parts that glow.",
};

interface Foe {
  /** Behind a mountain or too far away, in Team Battle: the pilot does not know where it is. */
  hidden?: boolean;
  kind: ChoirType | MonsterKind | "cantor" | "hunter";
  boss: boolean;
  root: THREE.Object3D;
  craft: Craft | null;
  /** Set for living things. */
  lev: Beast | null;
  /** Ridge beasts: where a leap began, and how far it has got. Razorfins: upward speed of a leap. */
  from?: V3;
  jump?: number;
  pos: V3;
  dir: V3;
  speed: number;
  turn: number;
  roll: number;
  goal: V3;
  attack: boolean;
  modeT: number;
  fireT: number;
  burst: number;
  hp: number;
  maxHp: number;
  r: number;
  score: number;
  name: string;
  model: string;
  flash: number;
  t: number;
  pattern: number;
}
interface Shot {
  p: V3;
  v: V3;
  life: number;
  dmg: number;
  size: number;
  /** Falls like a thrown rock. */
  g?: number;
}
interface Missile {
  p: V3;
  v: V3;
  life: number;
  dmg: number;
  splash: number;
  target: Foe | null;
  smoke: number;
  /** A large missile: one hit destroys any jet. */
  heavy: boolean;
  /** Picked from the missile menu. Charged and automatic missiles have none. */
  kind?: MissileId;
  /** Colour of its paint and flame, and of its smoke. */
  tint: string;
  haze: string;
}
/** The missile camera: it follows one missile, then looks at its blast. */
interface Chase {
  m: Missile;
  name: string;
  color: string;
  age: number;
  /** Seconds since the blast, or -1 while the missile flies. */
  t: number;
  at: V3;
  dir: V3;
  far: number;
}
interface Pickup {
  type: PickupType;
  mesh: THREE.Mesh;
  life: number;
  homing: boolean;
}
interface Buoy {
  root: THREE.Group;
  lamp: THREE.Mesh;
  relay: boolean;
  hp: number;
  maxHp: number;
}
interface Float {
  text: string;
  color: string;
  size: number;
  t: number;
  life: number;
  world: V3 | null;
}
interface Bolt {
  a: V3;
  b: V3;
  t: number;
  life: number;
  w: number;
}

const FINAL_FRAG = `
uniform sampler2D tDiffuse; uniform float uTime, uBoost, uHurt, uGold, uSat, uExposure, uContrast; uniform vec3 uShadow, uMid, uHigh; varying vec2 vUv;
uniform sampler2D tDepth; uniform mat4 uBack; uniform float uShutter; uniform vec2 uLens;
/* Where the blur begins, how long a streak may get, and the box round the bike that stays sharp. */
uniform vec3 uSmear; uniform mat4 uHero; uniform float uHeroOn;
float smear(vec2 uv, float z, float far){
  float k = smoothstep(uSmear.x, uSmear.y, far);
  if (uHeroOn > 0.0 && k > 0.0) { vec4 h = uHero * vec4(vec3(uv, z) * 2.0 - 1.0, 1.0); vec3 q = abs(h.xyz / h.w); k *= step(1.0, max(q.x, max(q.y, q.z))); }
  return k;
}
uniform sampler2D tDeck; uniform vec4 uDeck; uniform float uNight;
#ifdef LEAN
uniform sampler2D tVol, tGlow; uniform float uGlowK;
#endif
/* Distance along the view, from the depth buffer. */
float reach(float z){ return uLens.x * uLens.y / max(uLens.y - z * (uLens.y - uLens.x), 0.001); }
#ifdef SMOOTH
/* Smooths stair-stepped edges in one look around each pixel, for devices where drawing every edge four times is too slow. */
float grey(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 dim(vec2 uv){ vec3 c = max(texture2D(tDiffuse, uv).rgb, vec3(0.0)) * uExposure; return c / (1.0 + grey(c)); }
vec3 undim(vec3 c){ return c / (max(1.0 - grey(c), 0.004) * max(uExposure, 0.001)); }
vec3 look(vec2 uv){
  vec2 px = 1.0 / vec2(textureSize(tDiffuse, 0));
  vec3 mid = dim(uv);
  float m = grey(mid), a = grey(dim(uv + px * vec2(-1.0, 1.0))), b = grey(dim(uv + px)), c = grey(dim(uv - px)), d = grey(dim(uv + px * vec2(1.0, -1.0)));
  float lo = min(m, min(min(a, b), min(c, d))), hi = max(m, max(max(a, b), max(c, d)));
  vec3 made = texture2D(tDiffuse, uv).rgb;
  if (hi - lo >= max(0.025, hi * 0.12)) {
  vec2 way = vec2(c + d - a - b, a + c - b - d);
  way = clamp(way / (min(abs(way.x), abs(way.y)) + max((a + b + c + d) * 0.03, 0.008)), -8.0, 8.0) * px;
  vec3 near = 0.5 * (dim(uv - way / 6.0) + dim(uv + way / 6.0));
  vec3 wide = near * 0.5 + 0.25 * (dim(uv - way * 0.5) + dim(uv + way * 0.5));
  float w = grey(wide);
  made = undim(w < lo || w > hi ? near : wide);
  }
  return made;
}
#else
#define look(uv) texture2D(tDiffuse, uv).rgb
#endif
#ifdef LEAN
/* Phones do in this one pass what bigger devices do in four: motion blur or smooth edges, the light in the air, the missile menu and the glow. */
vec3 shot(vec4 menu, float jit){
  vec3 mid = texture2D(tDiffuse, vUv).rgb; vec3 c = mid; bool still = true;
  if (uShutter > 0.0 && menu.a < 0.2) {
    float z = texture2D(tDepth, vUv).x;
    vec4 was = uBack * vec4(vec3(vUv, z) * 2.0 - 1.0, 1.0);
    vec2 v = (vUv - (was.xy / max(was.w, 0.001) * 0.5 + 0.5)) * uShutter * smear(vUv, z, reach(z));
    float len = length(v);
    if (len > 0.0022 && was.w > 0.0) {
      still = false; v *= min(1.0, uSmear.z / len); float w = 1.0;
      for (int i = 0; i < ${detail.blurSteps}; i++) {
        vec2 q = clamp(vUv + v * ((float(i) + jit) / ${detail.blurSteps}.0 - 0.5), 0.001, 0.999);
        float qz = texture2D(tDepth, q).x, k = smear(q, qz, reach(qz));
        c += min(texture2D(tDiffuse, q).rgb, vec3(24.0)) * k; w += k;
      }
      c /= w;
    }
  }
  /* What is smeared has no edges left to smooth. */
  if (still) c = look(vUv);
  vec2 d = vUv - 0.5; float r2 = dot(d, d);
  if (r2 > 0.1) { vec2 ca = d * r2 * 0.0055; c.r += texture2D(tDiffuse, vUv - ca).r - mid.r; c.b += texture2D(tDiffuse, vUv + ca).b - mid.b; }
  c = max(c, vec3(0.0));
  if (uBoost > 0.02) { for (int i = 1; i <= ${detail.rushSteps}; i++) c += texture2D(tDiffuse, vUv - d * r2 * uBoost * ${(0.15 / detail.rushSteps).toFixed(3)} * float(i)).rgb; c /= ${detail.rushSteps + 1}.0; }
  vec2 px = 0.6 / vec2(textureSize(tVol, 0));
  vec4 air = (texture2D(tVol, vUv + px * vec2(1.0, 0.5)) + texture2D(tVol, vUv - px * vec2(1.0, 0.5))) * 0.5;
  c = c * air.a + air.rgb;
  c = c * (1.0 - menu.a) + menu.rgb;
  return c + texture2D(tGlow, vUv).rgb * uGlowK;
}
#endif
vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
void main(){
  vec2 d = vUv - 0.5; float r2 = dot(d, d);
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy + uTime * 60.0, vec2(0.06711056, 0.00583715))));
  vec2 dk = (vUv - uDeck.xy) / max(uDeck.zw, vec2(1e-4));
  vec4 menu = uDeck.z > 0.0 && dk.x > 0.0 && dk.y > 0.0 && dk.x < 1.0 && dk.y < 1.0 ? texture2D(tDeck, dk) : vec4(0.0);
#ifdef LEAN
  vec3 c = shot(menu, jit);
#else
  vec3 c = look(vUv);
  /* Motion blur: find where this spot was one frame ago and smear along that path, as an open shutter does.
     Whatever flies along with the camera stays sharp and does not leak into the streaks. */
  if (uShutter > 0.0 && menu.a < 0.2) {
    float z = texture2D(tDepth, vUv).x;
    vec4 was = uBack * vec4(vec3(vUv, z) * 2.0 - 1.0, 1.0);
    vec2 v = (vUv - (was.xy / max(was.w, 0.001) * 0.5 + 0.5)) * uShutter * smear(vUv, z, reach(z));
    float len = length(v);
    if (len > 0.0006 && was.w > 0.0) {
      v *= min(1.0, uSmear.z / len); float w = 1.0;
      for (int i = 0; i < ${detail.blurSteps}; i++) {
        vec2 q = clamp(vUv + v * ((float(i) + jit) / ${detail.blurSteps}.0 - 0.5), 0.001, 0.999);
        float qz = texture2D(tDepth, q).x, k = smear(q, qz, reach(qz));
        c += min(texture2D(tDiffuse, q).rgb, vec3(24.0)) * k; w += k;
      }
      c /= w;
    }
  }
  /* A real lens bends red and blue a little differently near its rim. */
  vec2 ca = d * r2 * 0.0055;
  c.r += texture2D(tDiffuse, vUv - ca).r - texture2D(tDiffuse, vUv).r;
  c.b += texture2D(tDiffuse, vUv + ca).b - texture2D(tDiffuse, vUv).b;
  c = max(c, vec3(0.0));
  /* Rush towards the edges while boosting. */
  if (uBoost > 0.02) { for (int i = 1; i <= ${detail.rushSteps}; i++) c += texture2D(tDiffuse, vUv - d * r2 * uBoost * ${(0.15 / detail.rushSteps).toFixed(3)} * float(i)).rgb; c /= ${detail.rushSteps + 1}.0; }
  /* The missile menu once more at full sharpness; its glow is already in the picture. */
  c = mix(c, menu.rgb, menu.a * 0.75);
#endif
  c = aces(c * uExposure);
  /* Film curve: deeper shadows, soft shoulder. */
  c = mix(c, c * c * (3.0 - 2.0 * c), uContrast);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  /* Three-way grade: each zone has its own tint. */
  float s = 1.0 - smoothstep(0.0, 0.38, l), h = smoothstep(0.42, 1.0, l), m = 1.0 - s - h;
  /* Bright and very dark areas lose color first, as on film. */
  c = mix(vec3(l), c, uSat * (1.0 - 0.22 * h - 0.12 * s));
  c *= uShadow * s + uMid * max(m, 0.0) + uHigh * h;
  c = mix(c, vec3(1.0, 0.12, 0.08) * (0.25 + l), uHurt * smoothstep(0.05, 0.4, r2));
  c += vec3(1.0, 0.78, 0.35) * uGold * 0.35;
  c *= 1.0 - r2 * 0.75;
  /* Night vision: light is counted and amplified, colour is lost, and the tube adds its own grain and rim. */
  if (uNight > 0.0) {
    float g = dot(texture2D(tDiffuse, vUv).rgb, vec3(0.3, 0.6, 0.35)) * 3.4; g = pow(max(g / (g + 0.6), 0.0), 1.55) * 1.35;
    g += (fract(sin(dot(floor(gl_FragCoord.xy * 0.5) + uTime * 7.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.09;
    g *= (0.93 + 0.07 * sin(gl_FragCoord.y * 1.6)) * (1.0 - smoothstep(0.12, 0.62, r2 * 1.35));
    c = mix(c, vec3(0.1, 0.85, 0.28) * max(g, 0.0) + vec3(0.5, 0.6, 0.45) * max(g - 0.72, 0.0), uNight);
  }
  /* Film never reaches pure black. */
  c = c * 0.988 + vec3(0.0022, 0.0028, 0.0042);
  c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
  c += (fract(sin(dot(gl_FragCoord.xy + uTime, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * mix(0.03, 0.01, smoothstep(0.1, 0.8, l));
  gl_FragColor = vec4(c, 1.0);
}`;

/** Where the drones fly around the jet for each order, in metres: right, up, back. Formation, hunt, guard. */
const DRONE_SLOTS: ReadonlyArray<ReadonlyArray<readonly [number, number, number]>> = [
  [[21, 4, -10], [-21, 4, -10], [0, 13, -34]],
  [[52, 6, -100], [-52, 6, -100], [0, 26, -150]],
  [[14, 3, 1], [-14, 3, 1], [0, 9, -14]],
];
const DRONE_SIZE = 0.72;

/** Open water with sharp mountains where the menu's sun goes down, and an island ahead for the first sector: x, z, heading. */
const HOME = [2250, 7000, 1.57] as const;
/** How far the menu flight goes before the picture fades and starts over. */
const LAP = 1300;
/** Riders in the menu: where on road 2, in its city, the ride begins. */
const STREET = 13620;
/** How hard a rider has to hit something to fall, for the three settings. */
const FALL = [30, 25, 20] as const;

/** Shadow, midtone and highlight tint, saturation, exposure. Same order as LOOKS. */
const GRADE: ReadonlyArray<readonly [string, string, string, number, number]> = [
  ["#b4bdf0", "#fff4ea", "#ffd9a8", 1.12, 1.0],
  ["#a9c4ea", "#eef5fb", "#f2f7ff", 0.82, 1.22],
  ["#b2c8d6", "#f0f6f6", "#f2f8f8", 0.8, 1.3],
  ["#b7b0dc", "#fff0e8", "#ffc8a0", 1.1, 1.12],
  ["#a4bcf0", "#eaf1fd", "#eef5ff", 0.95, 1.5],
  ["#c0d2ea", "#f5f9fc", "#f6faff", 0.8, 1.12],
  ["#b9d2f5", "#fbfaf6", "#ffe6c4", 0.94, 1.06],
  ["#cddcf2", "#fdfcf8", "#fff2d8", 0.94, 0.86],
  ["#a9c3ee", "#fdf8f0", "#ffe2b4", 1.1, 1.0],
];
/** How long one weather stays before the next one moves in, seconds. */
const SPELL: readonly [number, number] = [55, 80];
/** Weathers of the menu, one for each time round. */
const MENU_SKIES = [0, 4, 1, 3, 5, 2] as const;
const BIKE_SKIES = [2, 0, 4, 3, 1, 8] as const;
/** The order weathers follow each other in flight: never two of a kind in a row. */
const SKY_ORDER: readonly number[] = [1, 4, 2, 6, 5, 3, 7];
const BOAT_ORDER: readonly number[] = [1, 4, 2, 6, 5, 8, 7];

/** From the bike's own space to a box of one unit each way. */
const HERO = new THREE.Matrix4().makeTranslation(0, 0.92, 0).scale(new THREE.Vector3(0.62, 1.12, 1.6)).invert();

export class Flight3D {
  private readonly view: HTMLCanvasElement;
  private readonly overlay: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(62, 1, 1, 9000);
  private readonly composer: EffectComposer;
  private readonly deck: MissileDeck;
  private readonly rays: VolumetricPass;
  private readonly debris = new Debris();
  private readonly vortices: Vortices;
  /** How hard the wings are working, 0 to 1. */
  private load = 0;
  private readonly viewNow = new THREE.Matrix4();
  private readonly viewWas = new THREE.Matrix4();
  private readonly viewInv = new THREE.Matrix4();
  private readonly eyeWas = new THREE.Vector3(0, -1e5, 0);
  private readonly calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  private readonly bloom: UnrealBloomPass | GlowPass;
  private readonly final: ShaderPass;
  private readonly pmrem: THREE.PMREMGenerator;
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private envTimer = -1;
  private readonly noise = made("noise");
  private readonly world: World;
  private readonly hangar: Hangar;
  private readonly fx = new Particles(this.noise);
  private readonly myTracers = new Tracers(260, new THREE.Color(1.6, 5, 7));
  private readonly foeTracers = new Tracers(700, new THREE.Color(9, 1.6, 0.5));
  private readonly boltMesh = new Tracers(420, new THREE.Color(5, 7, 12));
  private readonly poster = new Poster();
  private readonly rockets: THREE.InstancedMesh;
  /** Cluster missiles are drones with a shape of their own. */
  private readonly carriers: THREE.InstancedMesh;
  /** The picked missile, hanging ready under the wings. */
  private readonly loaded: THREE.InstancedMesh;
  private readonly beads = new Beads(64);
  private readonly novaBall: THREE.Mesh;
  private readonly drones = new Drones();
  private readonly pickupGeo = new THREE.OctahedronGeometry(6, 0);
  /** Kept for the whole session: disposing the last user of a shader forces a slow rebuild. */
  private readonly pickupMats = new Map<PickupType, THREE.Material>();
  private readonly lair = new Lair();
  private readonly spareMon: Monster[] = [];
  private readonly cockpit: Cockpit;
  /** The speedboat: how it floats, the water it throws, where its turret points, and the highest point of a leap. */
  private readonly ship: Buoyancy;
  private vessel: Vessel = FIRST_BOAT;
  /** Seconds of the running step, for things that follow the craft. */
  private stepped = 0.016;
  /** Height the menu's camera has got used to. */
  private menuY = 0;
  private readonly surf: Surf;
  /** Streets, traffic and police. Built when the first motorbike is picked. */
  private tour: Tour | null = null;
  /** The race, while one is ridden, and how fast time runs in it. */
  private race: Race | null = null;
  /** How long the riders of the next race have been getting ready: below 0 before that, from 100 on the pictures since. */
  private drillT = -1;
  private skill: Skill = 0;
  private tempo = 1;
  /** Team Battle, while one is flown, the paint and jet to go back to, and the heights of its land once they are read. */
  private battle: Battle | null = null;
  private own: { jet: number; color: number } | null = null;
  private arena: Land | null = null;
  /** Jets that have been shot down and are still in the air. */
  private readonly falls: Falls;
  /** Kept so that its shaders stay built. */
  private spareFin: Razorfin | null = null;
  /** A carbon deck, a foam deck with a rider, and the mahogany boat: together they use every paint of the fleet. */
  private readonly unknown = ["sb1", "js1", "sb2", "mb1"];
  /** Whether the street has been made ready behind the menu: 0 not yet, 1 cutting pieces, 2 done. */
  private scouted = 0;
  /** When the menu may prepare the next of them. */
  private nextT = 2;
  /** Waiting for their shaders. */
  private readonly cold: Array<{ root: THREE.Object3D; age: number; done?: () => void; idle?: () => boolean }> = [];
  /** Skins whose shaders are built, and the one that is being built for the craft in the menu. */
  private readonly worn = new Set<string>();
  private next = -1;
  private gunYaw = 0;
  private leap = 0;
  /** A jump asked for: it waits this long for the hull to touch the water. */
  private hopT = 0;
  /** Seconds until the next jump may start, and whether this leap was a jump. */
  private hopRest = 0;
  private hopped = false;
  private wetT = 0;
  private camYaw = 0;
  private camY = 0;
  private camTilt = 0;
  /** How far the camera has moved back from the place where the jet was lost, 0 to 1. */
  private camBack = 0;
  /** Share of its full distance the camera has behind a bike, before a wall. */
  private camRoom = 1;
  private ashore = false;
  private readonly buoyGeo = new THREE.CylinderGeometry(3, 9, 26, 10).translate(0, 12, 0);
  private readonly buoyMat = new THREE.MeshStandardMaterial({ color: "#7c3a26", roughness: 0.7, metalness: 0.5 });

  private readonly sfx: Sfx;
  private raf = 0;
  private last = 0;
  private dead = false;
  private readonly ac = new AbortController();
  private W = 1;
  private H = 1;
  private scale = detail.scale;
  private slow = 0;
  // Sharpness on computers, see tuneDesk().
  private readonly clock: GpuClock | null;
  private readonly memory = new Memory();
  private place = "";
  /** Sharpness that proved too much today, for each kind of craft. */
  private readonly roofs = new Map<string, number>();
  /** Share of late pictures lately and in this whole flight, its length in seconds, and the graphics time of a usual picture. */
  private late = 0;
  private lateAll = 0;
  private span = 0;
  private heavy = 0;

  private phase: Phase = "menu";
  private time = 0;
  private jet = 0;
  private color = 0;
  private camMode = 0;
  private lastCam = 0;
  private odd = false;
  private readonly paint = new THREE.Color();
  private readonly m2 = new THREE.Matrix4();
  private meta: MetaState = { salvage: 0, lv: { hull: 0, dmg: 0, charge: 0, msl: 0, xp: 0, relic: 0 } };
  private plan = new Set<string>();

  private craft!: Craft;
  private readonly home = new V3();
  private homeYaw = 0;
  private readonly pos = new V3();
  private readonly fwd = new V3(0, 0, -1);
  private readonly vel = new V3();
  private yaw = 0;
  private pitch = 0;
  private roll = 0;
  private steerX = 0;
  private steerY = 0;
  private speed = CRUISE;
  private readonly camPos = new V3();
  private readonly camQuat = new THREE.Quaternion();
  private camReady = false;
  private shake = 0;

  /** Menu showcase: the angle the player has turned the jet to, its momentum, and the arrival flourish. */
  private spin = 0;
  private spinV = 0;
  private tilt = 0;
  private arrive = 1;
  /** Brightness set by the look, and the menu's fade between two laps. */
  private exposure = 1;
  private menuT = 0;
  /** Land is still being built after a jump to another place, and how far the menu's picture has come out of the dark since. */
  private settling = false;
  private dawn = 1;

  private readonly keys = new Set<string>();
  private throttle = 0;
  /** Nitro: what is left in the tank, whether it burns, and how strongly it shows (eased). */
  private nitro = 1;
  private burning = false;
  private burn = 0;
  private wantedBoost = false;
  private pointer: { id: number; x0: number; y0: number; x: number; y: number } | null = null;
  /** Mouse flight: the jet turns toward the cursor, and the guns aim at it. Canvas pixels. */
  private readonly mouse = { on: false, x: 0, y: 0, moved: 0, grip: 0, away: -1, fire: false, wheel: 0, wheelAt: 0 };

  /** Dev and test switch: the player takes no damage. */
  public invincible = false;
  private alive = false;
  private hull = 3;
  private maxHull = 3;
  private invuln = 0;
  private hurt = 0;
  private gold = 0;
  private deadT = 0;
  private weapon = 1;
  private missileTier = 1;
  private laserLv = 1;
  private rank = 1;
  private score = 0;
  private best = 0;
  private newBest = false;
  private banked = true;
  private chain = 1;
  private chainCount = 0;
  private chainT = 0;
  private level = 1;
  private stage: "intro" | "combat" | "warn" | "boss" | "clear" = "intro";
  private stageT = 0;
  private kills = 0;
  private target = 8;
  private totalKills = 0;
  private bossKills = 0;
  private spawnT = 0;
  private charge = 0;
  private charged = false;
  private fireT = 0;
  private missileT = 2;
  private cd = { scatter: 0, nova: 0, barrage: 0, thunder: 0 };
  private overdrive = 0;
  private ghost = 0;
  private magnet = 0;
  private xp = 0;
  private pilotLv = 1;
  /** Support drones flying with the player; every level up brings one more. */
  private wings = 0;
  /** Wingman orders: 0 fly formation, 1 hunt, 2 shoot down incoming fire. */
  private pipMode = 0;
  private readonly dronePos = Array.from({ length: MAX_DRONES }, () => new V3());
  private readonly droneQ = Array.from({ length: MAX_DRONES }, () => new THREE.Quaternion());
  private readonly droneT = [1, 1, 1];
  private shots = 0;
  private hits = 0;
  private runTime = 0;
  private hasFired = false;
  private jammers = 0;
  private endingShown = false;
  private comms = "";
  private commsT = 0;
  private ambientT = 30;
  private lowWarned = false;
  /** Cockpit switches. The jet flies and shoots by itself while these are on. */
  private autoFly = false;
  private autoShot = false;
  private nightOn = false;
  private gunHeld = false;
  private autoFire = false;
  /** Seconds left of turning away from something it came too close to. */
  private evadeT = 0;
  private gLoad = 1;
  private lightningT = 5;
  /** Index into LOOKS, and how long this weather still stays. */
  private weather = 0;
  private weatherT = 60;
  private toneT = 9;
  private readonly tint = new THREE.Color();
  private lap = 0;
  private pullUp = 0;
  private lockT = 0;
  private lock: Foe | null = null;
  /** Seconds the locked target has been outside the sight. */
  private lockLost = 0;
  /** A target the pilot picked with the right mouse button. */
  private pinned: Foe | null = null;
  private aimDist = 700;
  private novaT = 0;
  private flybyT = 0;

  private foes: Foe[] = [];
  private bullets: Shot[] = [];
  private foeShots: Shot[] = [];
  private missiles: Missile[] = [];
  /** Missile menu: the picked one, and seconds until each is ready. */
  private rackPick = 0;
  private rackT = RACK.map(() => 0);
  private chase: Chase | null = null;
  private chaseOn = true;
  /** Cluster bombs still to go off. */
  private pops: { at: V3; t: number }[] = [];
  private pickups: Pickup[] = [];
  private buoys: Buoy[] = [];
  private floats: Float[] = [];
  private bolts: Bolt[] = [];
  private banner: { title: string; sub: string; t: number; life: number; color: string } | null = null;
  private hudT = 0;
  /** Touch controls are on screen, and where their stick is held. */
  private pad = false;
  private stick: { x: number; y: number } | null = null;
  // Speed control on phones, see tunePhone().
  private tick = 0;
  private lean = 0;
  private mean = 1 / 60;
  private rest = 2;
  private easy = 0;
  private roof = 9;
  /** Time per frame when it was last too slow. */
  private cost = 9;
  private trying = false;
  /** Trees being tried again, and the fewest that were ever too many. */
  private planting = false;
  private thin = 0;
  private half = false;
  private hudKey = "";

  // Scratch objects, reused every frame.
  private readonly a = new V3();
  private readonly b = new V3();
  private readonly c = new V3();
  private readonly eye = new V3();
  private readonly ray = new V3();
  private readonly spot = new V3();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler(0, 0, 0, "YXZ");
  private readonly m = new THREE.Matrix4();

  constructor(
    private readonly input: HTMLCanvasElement,
    private readonly callbacks: GameCallbacks,
    soundOn: boolean,
  ) {
    const layer = (z: number): HTMLCanvasElement => {
      const c = document.createElement("canvas");
      c.style.cssText = `position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:${z}`;
      return c;
    };
    // The engine owns its canvases, so a remount always starts from a clean GL context.
    this.view = layer(0);
    this.overlay = layer(1);
    this.renderer = new THREE.WebGLRenderer({ canvas: this.view, antialias: false, powerPreference: "high-performance" });
    const g = this.overlay.getContext("2d");
    if (!g) throw new Error("2D canvas unavailable");
    this.g = g;
    input.after(this.view, this.overlay);
    this.sfx = new Sfx(soundOn);
    // Asking for compile logs makes the browser wait for every shader in turn.
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV && !location.search.includes("fast");
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.clock = detail.phone ? null : new GpuClock(this.renderer.getContext() as WebGL2RenderingContext);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = detail.phone ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;

    this.world = new World(this.scene, this.noise);
    this.hangar = new Hangar(made("hull"), made("rustyHull"), this.noise, this.world.shared);
    this.pmrem = new THREE.PMREMGenerator(this.renderer);

    this.rockets = new THREE.InstancedMesh(
      rocketGeometry(),
      rocketPaint(),
      64,
    );
    this.carriers = new THREE.InstancedMesh(carrierGeometry(), this.rockets.material, 8);
    this.loaded = new THREE.InstancedMesh(this.rockets.geometry, this.rockets.material, 2);
    for (const m of [this.rockets, this.carriers, this.loaded]) {
      m.setColorAt(0, new THREE.Color("#ffffff"));
      m.frustumCulled = false;
      m.count = 0;
    }
    this.novaBall = new THREE.Mesh(
      new THREE.SphereGeometry(1, 48, 32),
      new THREE.ShaderMaterial({
        uniforms: { uK: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        vertexShader: `varying vec3 vN, vV; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `uniform float uK; varying vec3 vN, vV; void main(){ float rim = pow(max(0.0, 1.0 - abs(dot(normalize(vN), normalize(vV)))), 3.0); gl_FragColor = vec4(vec3(0.5, 2.6, 3.4) * (rim + 0.05) * uK, 1.0); }`,
      }),
    );
    this.novaBall.visible = false;
    this.ship = new Buoyancy((x, z, skim) => this.world.seaHeight(x, z, this.time, skim), groundHeight);
    this.falls = new Falls(this.fx, (x, z) => this.floorAt(x, z).y);
    this.surf = new Surf(this.fx, this.world.wake, (x, z) => this.world.seaHeight(x, z, this.time));
    this.fx.lightFrom(this.world.shared);
    this.vortices = new Vortices(this.world.shared);
    this.cockpit = new Cockpit(this.noise, this.world.shared.uSun, this.world.shared.uLight);
    this.scene.add(this.cockpit.root);
    this.scene.add(this.debris.mesh, this.vortices.mesh, this.fx.mesh, this.myTracers.mesh, this.foeTracers.mesh, this.boltMesh.mesh, this.rockets, this.carriers, this.loaded, this.beads.mesh, this.novaBall, this.drones.root, this.poster.plate);

    const color = detail.phone ? smallColor(this.renderer) : { type: THREE.HalfFloatType, format: THREE.RGBAFormat };
    this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(4, 4, { ...color, samples: detail.samples, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) }));
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.rays = new VolumetricPass(this.camera, this.world.shared);
    this.composer.addPass(this.rays);
    this.deck = new MissileDeck(this.rockets.geometry, this.carriers.geometry);
    this.bloom = detail.phone ? new GlowPass(color.type, color.format, { value: this.rays.light }, this.deck.uniforms, 1.1) : new UnrealBloomPass(new THREE.Vector2(4, 4), 0.42, 0.62, 1.1);
    this.composer.addPass(this.bloom);
    this.final = new ShaderPass({
      defines: detail.phone ? { SMOOTH: 1, LEAN: 1 } : {},
      uniforms: {
        tDiffuse: { value: null }, uTime: { value: 0 }, uBoost: { value: 0 }, uHurt: { value: 0 }, uGold: { value: 0 }, uSat: { value: 1 }, uContrast: { value: 0.3 }, uExposure: { value: 1 },
        tDepth: { value: null }, uBack: { value: new THREE.Matrix4() }, uShutter: { value: 0 }, uNight: { value: 0 }, uSmear: { value: new THREE.Vector3(60, 150, 0.045) }, uHero: { value: new THREE.Matrix4() }, uHeroOn: { value: 0 }, uLens: { value: new THREE.Vector2(this.camera.near, this.camera.far) },
        uShadow: { value: new THREE.Color(1, 1, 1) }, uMid: { value: new THREE.Color(1, 1, 1) }, uHigh: { value: new THREE.Color(1, 1, 1) },
      },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: FINAL_FRAG,
    });
    this.composer.addPass(this.final);
    // With one pass left there is nothing to hand over: phones keep to a single picture in memory.
    this.final.needsSwap = !detail.phone;
    this.rays.lay(this.deck.uniforms);
    Object.assign(this.final.uniforms, this.deck.uniforms);
    if (this.bloom instanceof GlowPass) Object.assign(this.final.uniforms, { tVol: { value: this.rays.light }, tGlow: { value: this.bloom.texture }, uGlowK: { value: 0.42 * GlowPass.share } });

    try {
      const v = Number.parseInt(store.getItem(BEST_KEY) ?? "0", 10);
      this.best = Number.isFinite(v) && v > 0 ? v : 0;
    } catch {
      /* storage unavailable */
    }

    this.home.set(HOME[0], 105, HOME[1]);
    this.homeYaw = HOME[2];
    this.setCrafts();
    this.goHome();
    this.world.bakeClouds(this.renderer);
    this.look(0, true);
    this.world.stream(this.home.x, this.home.z, 200);
    if (detail.phone) this.startPace();
    this.resize();
    this.listen();
    this.hud(true);
    if (import.meta.env.DEV) (window as unknown as { __vectorline?: unknown }).__vectorline = this;
  }

  /** Gets the shaders ready and starts the pictures. `tell` hears the share of the shaders that is done. */
  public async open(tell: (share: number) => void, pictures = true): Promise<void> {
    await this.prewarm(tell, pictures);
    if (this.dead) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  /* --------------------------------- Setup -------------------------------- */

  /** True while the player drives a boat or a jet ski. */
  private get afloat(): boolean {
    const kind = craftKind(this.jet);
    return kind === "boat" || kind === "ski";
  }

  /** True while the player rides a motorbike. */
  private get riding(): boolean {
    return craftKind(this.jet) === "bike";
  }

  /** True for everything that does not fly. */
  private get low(): boolean {
    return craftKind(this.jet) !== "jet";
  }

  /** Whatever carries the player over water or road: both have the same readings. */
  private get mount(): Buoyancy | Tour["bike"] {
    return this.riding && this.tour ? this.tour.bike : this.ship;
  }

  private bossKind(level: number): MonsterKind {
    return bossFor(level, this.afloat);
  }

  /** How the player's craft handles on the water. */
  private craftOf(jet: number): Vessel {
    return vesselOf(SHIP_JETS[jet]?.id ?? "") ?? FIRST_BOAT;
  }

  private get kmh(): number {
    return this.speed * (this.riding ? 3.6 : this.afloat ? 1.9 : 4.6);
  }

  private goHome(sailing = false): void {
    if (this.riding) return this.goStreet();
    this.leaveStreet();
    this.home.set(HOME[0], this.afloat ? 2 : 105, HOME[1]);
    this.pos.copy(this.home);
    this.yaw = this.homeYaw;
    this.pitch = this.roll = this.steerX = this.steerY = this.gunYaw = this.leap = this.hopT = this.hopRest = 0;
    this.hopped = false;
    this.speed = CRUISE;
    this.world.rough = this.afloat ? 1 : 0;
    FORM.value = 1;
    if (this.afloat) {
      // Launched before the menu had finished building the boat: it is complete at once.
      const { extras } = this.craft.boat!;
      extras.visible = true;
      extras.scale.setScalar(1);
      if (sailing) this.yaw = this.openSea(this.home.x, this.home.z);
      this.ship.place(this.home.x, this.home.z, this.yaw, sailing ? 34 : 18);
      this.world.horizon.scan(this.home.x, this.home.z, 96);
      this.camYaw = this.yaw;
    }
    this.camReady = false;
    for (const p of this.dronePos) p.copy(this.home);
    this.orient();
  }

  /** Back in the air or on the water: the land gets its trees and jets' roads back. */
  private leaveStreet(): void {
    if (this.tour?.group.visible) this.tour.leave();
    if (!this.world.riding) return;
    this.world.ride(false);
    const s = this.final.uniforms.uSmear.value as V3;
    s.set(60, 150, 0.045);
    this.final.uniforms.uHeroOn.value = 0;
  }

  /** Puts the bike on the road of the menu, with a town round it. */
  private goStreet(): void {
    this.world.ride(true);
    this.hitTheRoad();
    this.tour!.begin(this.vessel, 2, STREET, 1, -LANES[0], 12, 1);
    this.onRoad();
  }

  /** Wherever the ride has put the bike: the picture, the camera and the land go there as well. */
  private onRoad(): void {
    const tour = this.tour!;
    tour.group.visible = true;
    tour.nitro = this.vessel.knots.nitro;
    this.home.copy(tour.bike.pos);
    this.pitch = this.roll = this.steerX = this.steerY = this.gunYaw = this.leap = this.hopT = this.hopRest = 0;
    this.speed = tour.bike.speed;
    this.world.rough = 0;
    FORM.value = 1;
    const { extras } = this.craft.boat!;
    extras.visible = true;
    extras.scale.setScalar(1);
    this.camYaw = tour.bike.yaw;
    this.camReady = false;
    this.settle(this.home);
    this.world.town?.update(this.home.x, this.home.z, this.settling ? 2 : 99);
    (this.final.uniforms.uSmear.value as V3).set(0.5, 2.5, 0.075);
    this.orient();
  }

  /**
   * Another place, all at once. A computer builds its land in small portions while the picture is still dark, so
   * that nothing stops; only the loader has the time to do it in one go.
   */
  private settle(at: V3): void {
    if (detail.phone || this.menuT === 0) return this.world.stream(at.x, at.z, detail.phone ? 14 : 200);
    this.world.stream(at.x, at.z, 0);
    this.settling = true;
    this.dawn = 0;
  }

  /** The land close by, or the houses along the road, are still missing after such a jump. */
  private get bare(): boolean {
    return this.settling && (this.world.gap < 3 || (this.riding && this.world.town?.ready === false));
  }

  /** Streets, cars and wreckage are made once, the first time somebody rides. */
  private hitTheRoad(): void {
    if (this.tour) return;
    this.tour = new Tour({
      world: this.world, fx: this.fx, sfx: this.sfx, rays: this.rays,
      boom: (at, size, color, drift) => this.boom(at, size, color, drift),
      hurt: (hard) => this.tumble(hard),
      shake: (k) => (this.shake = Math.max(this.shake, k)),
      style: (what, much) => this.race?.cheer(what, much),
      float: (text, color, size, at) => this.float(text, color, size, at ?? null),
      sound: (name, at, pitch) => this.sound(name, at, pitch),
      ram: (c, hard) => this.race?.ram(c, hard),
      rub: (what, nx, _nz, hard) => this.race?.rub(what, nx, hard),
      cut: () => (this.camReady = false),
    });
    this.scene.add(this.tour.group);
  }

  private setCrafts(): void {
    this.vessel = this.craftOf(this.jet);
    this.ship.hull = this.vessel.hull;
    this.surf.spray = this.vessel.spray;
    this.sfx.setTone(this.low ? this.vessel.tone : 1);
    const old = this.craft as Craft | undefined;
    if (old) {
      this.scene.remove(old.root);
      for (const f of old.flames) (f.material as THREE.Material).dispose();
      old.boat?.dispose();
    }
    this.craft = this.hangar.player(this.jet, this.color);
    this.worn.add(`${this.jet}:${this.color}`);
    this.scene.add(this.craft.root);
  }

  /** Compiles every shader up front, so the first enemy or boss never stutters. */
  private async prewarm(tell: (share: number) => void, pictures: boolean): Promise<void> {
    const tmp = new THREE.Group();
    for (const t of Object.keys(CHOIR_SPECS) as ChoirType[]) tmp.add(this.hangar.choir(t).root);
    const m = new Monster("bat", this.lair.cast("bat"), this.noise, this.world.shared);
    tmp.add(m.root);
    this.spareMon.push(m);
    // Wet skin is a shader of its own.
    const wet = new Monster("serpent", this.lair.cast("serpent"), this.noise, this.world.shared);
    this.spareMon.push(wet);
    tmp.add(wet.root);
    this.lair.order("serpent");
    this.lair.order("bat");
    this.cockpit.root.visible = true;
    this.cockpit.root.position.copy(this.camera.position);
    this.cockpit.root.quaternion.copy(this.camera.quaternion);
    this.addBuoy(true);
    this.addPickup("power", this.pos, false);
    // What only turns up on the water or in the street comes along when that is where the flight begins.
    // Computers get all of it now, behind the cover, so that nothing heavy is left for the running menu.
    const all = !detail.phone;
    const jobs: Array<() => boolean> = [];
    if (this.afloat || all) tmp.add((this.spareFin ??= new Razorfin(this.world.shared)).root);
    if (all) {
      for (const id of this.unknown.splice(0)) {
        await breathe();
        if (this.dead) return;
        tmp.add(this.hangar.player(SHIP_JETS.findIndex((s) => s.id === id), this.color).root);
      }
      this.world.found();
      this.hitTheRoad();
      this.scouted = 2;
      // The driver builds shaders for seconds. Meanwhile there is time for the bodies of all craft and the pieces of all cars.
      jobs.push(() => this.tour!.learn());
      for (const i of SHIP_JETS.keys()) jobs.push(() => {
        this.lay(this.hangar.player(i, this.color));
        return false;
      });
      // The hangar has lamps of its own, which makes other shaders. One of each kind of craft shows the driver all of them.
      const kinds = new Map(SHIP_JETS.map((_, i) => [craftKind(i), i] as const).reverse());
      kinds.set(craftKind(this.jet), this.jet);
      if (pictures) for (const i of kinds.values()) {
        await breathe();
        if (this.dead) return;
        void this.focus(i, this.color).catch(() => undefined);
      }
    }
    const street = this.riding || all;
    if (street) tmp.add(this.tour!.kit());
    if (!this.riding && this.tour) this.tour.group.visible = false;
    tmp.position.copy(this.pos).addScaledVector(this.fwd, 60);
    this.scene.add(tmp);
    // Draw it all once into the real render target: drivers only finish a shader on first use.
    const hidden: THREE.Object3D[] = [];
    this.scene.traverse((o) => {
      if (o.frustumCulled) {
        o.frustumCulled = false;
        hidden.push(o);
      }
    });
    const crowd = [tmp, this.cockpit.root, this.novaBall, ...this.buoys.map((b) => b.root), ...this.pickups.map((p) => p.mesh)];
    this.novaBall.visible = this.vortices.mesh.visible = this.poster.plate.visible = true;
    this.drones.show(1);
    this.debris.mesh.count = 1;
    for (const t of [this.myTracers, this.foeTracers, this.boltMesh]) t.mesh.count = 1;
    this.rockets.count = this.carriers.count = this.beads.mesh.count = 1;
    this.world.showRain(true);
    this.camera.updateMatrixWorld();
    await this.forge(tell, jobs);
    if (this.dead) return;
    this.world.vapour.render(this.renderer, this.camera);
    if (!detail.phone) {
      // Timed as the menu looks, without the crowd that is only here to be warmed up.
      for (const o of crowd) o.visible = false;
      for (const o of hidden) o.frustumCulled = true;
      this.world.showRain(false);
      this.weigh();
      this.world.showRain(true);
      for (const o of hidden) o.frustumCulled = false;
      for (const o of crowd) o.visible = true;
    }
    this.rehearse(true);
    this.world.wake.warm(this.renderer);
    this.deck.warm(this.renderer, this.scene.environment);
    this.world.showRain(false);
    for (const t of [this.myTracers, this.foeTracers, this.boltMesh]) t.mesh.count = 0;
    this.rockets.count = this.carriers.count = this.beads.mesh.count = 0;
    this.novaBall.visible = this.poster.plate.visible = false;
    this.drones.show(0);
    for (const o of hidden) o.frustumCulled = true;
    this.scene.remove(tmp);
    if (street) this.tour!.unpack();
    this.cockpit.root.visible = false;
    this.clearField();
  }

  /**
   * Draws the scene once, unseen, everywhere a thing can show up later: in the picture, in its shadow and in
   * the mirror of the water. The driver finishes a shader for each of them separately, and only when it is drawn. `far` also shows
   * the mirror what is too far away for it now.
   */
  private rehearse(far = false): void {
    const r = this.renderer;
    r.setRenderTarget(this.composer.renderTarget1);
    r.render(this.scene, this.camera);
    r.setRenderTarget(null);
    const y = this.camera.position.y;
    // Under water there is no mirror.
    this.camera.position.y = Math.max(y, this.world.mirror.level + 8);
    this.world.reflect(r, this.camera, [], far);
    this.camera.position.y = y;
    this.camera.updateMatrixWorld();
  }

  /**
   * Times a few pictures with the light edge smoothing. A chip that is quick at it can afford to draw every edge
   * four times instead, which looks a touch finer but takes nearly twice as long.
   */
  private weigh(): void {
    const known = this.memory.edges;
    if (known) return this.smooth(known === "full" ? detail.samples : 0);
    const gl = this.renderer.getContext();
    this.smooth(0);
    const dot = new Uint8Array(4);
    let best = Infinity;
    let until = Infinity;
    // The first ones include work that is done only once, and a resting chip needs a moment to wake up.
    for (let i = 0; i < 40 && (i < 5 || (performance.now() < until && best > QUICK * 0.7)); i += 1) {
      const t = performance.now();
      if (i === 1) until = t + 300;
      this.composer.render(0);
      this.renderer.setRenderTarget(null);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, dot);
      best = Math.min(best, performance.now() - t);
    }
    if (import.meta.env.DEV) console.info("picture takes", best.toFixed(1), "ms");
    this.memory.edges = best < QUICK ? "full" : "light";
    if (best < QUICK) this.smooth(detail.samples);
  }

  /** Edges drawn several times by the graphics chip, or smoothed afterwards by the last pass (0). */
  private smooth(samples: number): void {
    for (const t of [this.composer.renderTarget1, this.composer.renderTarget2]) {
      if (t.samples === samples) continue;
      t.samples = samples;
      t.dispose();
    }
    const { defines } = this.final.material;
    if (samples) delete defines.SMOOTH;
    else defines.SMOOTH = 1;
    this.final.material.needsUpdate = true;
  }

  /** Hands all shaders of the scene to the driver at once. It works on several side by side, and the page stays awake meanwhile. */
  private async forge(tell: (share: number) => void, jobs: Array<() => boolean> = []): Promise<void> {
    const r = this.renderer;
    // Shaders depend on the target they are drawn into.
    r.setRenderTarget(this.composer.renderTarget1);
    let from = performance.now();
    // In small portions, so that the page stays awake.
    for (const o of [...this.scene.children].flatMap((c) => (c.children.length > 1 && c.children.length < 40 ? c.children : [c]))) {
      if (performance.now() - from > 25) {
        r.setRenderTarget(null);
        await breathe(0);
        if (this.dead) return;
        r.setRenderTarget(this.composer.renderTarget1);
        from = performance.now();
      }
      r.compile(o, this.camera, this.scene);
    }
    // The passes that finish every picture keep their materials to themselves.
    const passes = new THREE.Scene();
    const flat = new THREE.PlaneGeometry(2, 2);
    for (const owner of [this.world.vapour, this.rays, this.bloom, this.world.wake, this.deck]) {
      for (const m of Object.values(owner).flat()) if (m instanceof THREE.ShaderMaterial) passes.add(new THREE.Mesh(flat, m));
    }
    r.compile(passes, this.camera);
    r.setRenderTarget(null);
    passes.clear();
    passes.add(new THREE.Mesh(flat, this.final.material));
    if (!detail.phone) {
      const { uniforms, vertexShader, fragmentShader } = this.final.material;
      passes.add(new THREE.Mesh(flat, new THREE.ShaderMaterial({ defines: { SMOOTH: 1 }, uniforms, vertexShader, fragmentShader })));
    }
    r.compile(passes, this.camera);
    flat.dispose();
    const all = (r.info.programs ?? []) as unknown as Array<{ isReady(): boolean }>;
    const total = Math.max(1, all.length);
    let open = [...all];
    const until = performance.now() + 25000;
    const work = Math.max(1, jobs.length);
    while (!this.dead && (jobs.length > 0 || performance.now() < until)) {
      open = open.filter((p) => !p.isReady());
      tell(Math.min(1 - open.length / total, jobs.length ? 1 - (0.5 * jobs.length) / work : 1));
      if (open.length === 0 && jobs.length === 0) return;
      // A job that is not finished comes round again.
      if (jobs.length > 0) {
        if (!jobs[0]()) jobs.shift();
        await breathe();
      } else await new Promise((done) => window.setTimeout(done, 30));
    }
  }

  private look(index: number, instant: boolean): void {
    this.weather = index;
    this.weatherT = rand(...SPELL);
    this.world.setLook(index, instant);
    this.toneT = 0;
    this.lightningT = rand(2, 5);
    if (instant) {
      this.tone(1);
      this.bakeSky();
    } else this.envTimer = 4;
  }

  private get heading(): number {
    return ((-this.yaw * 57.2958) % 360 + 360) % 360;
  }

  /** Moves the film grade towards the one of the present weather. */
  private tone(t: number): void {
    const [s, m, h, sat, exp] = GRADE[this.weather];
    const u = this.final.uniforms;
    // Tints keep their brightness: only the color balance shifts.
    for (const [k, v] of [["uShadow", s], ["uMid", m], ["uHigh", h]] as const) {
      const c = this.tint.set(v).convertLinearToSRGB();
      const l = c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;
      (u[k].value as THREE.Color).lerp(c.multiplyScalar(1 / l), t);
    }
    u.uSat.value += (sat - u.uSat.value) * t;
    this.exposure += (exp - this.exposure) * t;
  }

  /** Brings in the next weather, by itself after a while or because the player asked for it. */
  public nextWeather(): void {
    if (this.phase !== "playing" || this.battle) return;
    const order = this.afloat ? BOAT_ORDER : SKY_ORDER;
    this.look(order[(order.indexOf(this.weather) + 1) % order.length], false);
    this.float(LOOKS[this.weather].name, "#a6f7c1", 18);
    this.sfx.play("static");
    this.hud(true);
  }

  /** Tells the motion blur how the camera moved since the last frame. */
  private shutter(dt: number): void {
    const u = this.final.uniforms;
    const cam = this.camera;
    const now = this.viewNow.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    // A cut to another camera is not a movement.
    const cut = this.eyeWas.distanceTo(cam.position) > 40 || this.phase === "menu" || dt <= 0;
    u.uShutter.value = cut || this.calm.matches ? 0 : clamp(1 / 60 / dt, 0.3, 1.5) * 0.85;
    (u.uBack.value as THREE.Matrix4).multiplyMatrices(this.viewWas, this.viewInv.copy(now).invert());
    u.tDepth.value = this.rays.depth;
    if (this.riding) {
      // The world smears, the one who rides through it does not: everything in this box round the bike stays sharp.
      const on = this.craft.root.visible && this.alive;
      u.uHeroOn.value = on ? 1 : 0;
      if (on) (u.uHero.value as THREE.Matrix4).copy(HERO).multiply(this.m2.copy(this.craft.root.matrixWorld).invert()).multiply(this.viewInv);
    }
    this.viewWas.copy(now);
    this.eyeWas.copy(cam.position);
  }

  private bakeSky(): void {
    const next = this.pmrem.fromScene(this.world.skyScene(), 0.02, 0.1, 200);
    this.scene.environment = next.texture;
    this.scene.environmentIntensity = 0.95;
    this.envTarget?.dispose();
    this.envTarget = next;
  }

  private resize(): void {
    const box = this.input.getBoundingClientRect();
    const first = this.W !== Math.max(1, Math.round(box.width)) || this.H !== Math.max(1, Math.round(box.height));
    this.W = Math.max(1, Math.round(box.width));
    this.H = Math.max(1, Math.round(box.height));
    const dpr = window.devicePixelRatio || 1;
    const sharp = Math.min(dpr, detail.ratio);
    const ratio = sharp * this.scale;
    // The canvas keeps its size: giving it a new one in mid-flight would stop the game for a moment.
    // Before the flight, phones that draw few pixels get a small canvas too, as filling it is work of its own.
    const full = !detail.phone ? sharp : this.phase === "playing" && !first ? this.renderer.getPixelRatio() : this.scale < 0.6 ? Math.min(dpr, 1) : sharp;
    if (first || this.renderer.getPixelRatio() !== full) {
      this.renderer.setPixelRatio(full);
      this.renderer.setSize(this.W, this.H, false);
    }
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(this.W, this.H);
    // Soft effects need fewer pixels than the picture itself.
    const soft = (target: { setSize(w: number, h: number): void }, share: number): void => target.setSize(this.W * ratio * share, this.H * ratio * share);
    if (!detail.phone) soft(this.bloom, detail.bloom);
    soft(this.world.mirror, detail.mirror);
    // It is empty now, so the next picture has to fill it again, not the one after.
    if (!detail.phone) this.odd = false;
    soft(this.world.vapour, detail.clouds);
    // The start screen always prints at full sharpness; in flight it is left alone.
    if (this.phase === "menu" || first) this.poster.resize(this.W, this.H);
    const o = Math.min(detail.overlay, dpr);
    if (this.overlay.width !== Math.round(this.W * o) || this.overlay.height !== Math.round(this.H * o)) {
      this.overlay.width = Math.round(this.W * o);
      this.overlay.height = Math.round(this.H * o);
    }
    this.g.setTransform(o, 0, 0, o, 0, 0);
    this.camera.aspect = this.W / this.H;
    this.camera.updateProjectionMatrix();
  }

  private listen(): void {
    const opt = { signal: this.ac.signal };
    window.addEventListener("resize", () => this.resize(), opt);
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(this.input);
    this.ac.signal.addEventListener("abort", () => ro.disconnect());
    window.addEventListener("keydown", (e) => this.keyDown(e), opt);
    window.addEventListener("keyup", (e) => {
      this.keys.delete(e.code);
      if (e.code === "Tab") this.battleList(false);
      if (e.code === "Space" && !this.firing()) this.release();
    }, opt);
    const calm = (): void => {
      this.calmInput();
      if (this.phase === "playing") this.pause();
    };
    window.addEventListener("blur", calm, opt);
    document.addEventListener("visibilitychange", () => document.hidden && calm(), opt);
    this.input.addEventListener("contextmenu", (e) => e.preventDefault(), opt);
    this.input.addEventListener("pointerdown", (e) => {
      this.sfx.unlock();
      if (e.pointerType === "mouse") return;
      // Keeps the browser from sending a second, fake mouse click after a touch.
      e.preventDefault();
      // With the touch controls on screen, a touch beside them does nothing.
      if (this.phase !== "playing" || this.pointer || this.pad) return;
      this.pointer = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY };
      try {
        this.input.setPointerCapture(e.pointerId);
      } catch {
        /* the pointer may already be gone */
      }
    }, opt);
    this.input.addEventListener("pointermove", (e) => {
      if (this.pointer?.id !== e.pointerId) return;
      this.pointer.x = e.clientX;
      this.pointer.y = e.clientY;
    }, opt);
    const up = (e: PointerEvent): void => {
      if (this.pointer?.id !== e.pointerId) return;
      this.pointer = null;
      if (!this.keys.has("Space")) this.release();
    };
    this.input.addEventListener("pointerup", up, opt);
    this.input.addEventListener("pointercancel", up, opt);
    this.listenMouse(opt);
    this.view.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      if (this.phase === "playing") this.pause();
    }, opt);
    this.view.addEventListener("webglcontextrestored", () => {
      this.world.bakeClouds(this.renderer);
      this.bakeSky();
    }, opt);
  }

  /** Move = fly and aim, left button = fire and charge, right button = pick a target, wheel = speed. */
  private listenMouse(opt: { signal: AbortSignal }): void {
    const m = this.mouse;
    const place = (e: globalThis.MouseEvent): void => {
      const box = this.input.getBoundingClientRect();
      m.x = e.clientX - box.left;
      m.y = e.clientY - box.top;
      m.away = -1;
    };
    // On the window, so steering goes on while the cursor crosses the HUD.
    window.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse" || this.phase !== "playing" || this.race) return;
      const px = m.x;
      const py = m.y;
      place(e);
      if (m.on || (!this.low && this.steering())) return;
      m.moved += Math.abs(m.x - px) + Math.abs(m.y - py);
      if (m.moved > 30) this.takeMouse();
    }, opt);
    document.documentElement.addEventListener("mouseleave", () => (m.away = 0), opt);
    this.input.addEventListener("mousedown", (e) => {
      if (this.phase !== "playing") return;
      e.preventDefault();
      // In a race hands stay on the bars.
      if (this.race) return;
      place(e);
      if (this.battle && !this.alive) return this.battle.free ? this.battle.next() : undefined;
      if (e.button === 0) {
        if (this.chase) return this.endChase();
        m.fire = true;
      }
      if (e.button === 1) this.fireMissile();
      if (e.button === 2) {
        this.takeMouse();
        this.pick();
      }
    }, opt);
    window.addEventListener("mouseup", (e) => {
      if (e.button !== 0 || !m.fire) return;
      m.fire = false;
      if (!this.firing()) this.release();
    }, opt);
    this.input.addEventListener("wheel", (e) => {
      if (this.phase !== "playing") return;
      e.preventDefault();
      if (this.race) return;
      const now = performance.now();
      if (now - m.wheelAt > 300) m.wheel = 0;
      m.wheel += e.deltaY * (e.deltaMode === 0 ? 1 : 40);
      m.wheelAt = now;
      if (Math.abs(m.wheel) < 60) return;
      const next = clamp(this.throttle - Math.sign(m.wheel), -1, 1);
      m.wheel = 0;
      if (next === this.throttle) return;
      this.throttle = next;
      this.float(["BRAKE", "CRUISE", "BOOST"][next + 1], "#7df9ff", 15);
    }, { ...opt, passive: false });
  }

  private takeMouse(): void {
    if (this.mouse.on || this.autoFly || (this.battle && !this.battle.free)) return;
    this.mouse.on = true;
    this.mouse.grip = 0;
  }

  private dropMouse(): void {
    this.mouse.on = false;
    this.mouse.moved = 0;
  }

  /** True while a steering key is held: the keyboard always wins over the mouse. */
  private steering(): boolean {
    return STEER_KEYS.some((k) => this.keys.has(k));
  }

  private firing(): boolean {
    return this.keys.has("Space") || this.pointer !== null || this.mouse.fire || this.gunHeld || this.autoFire;
  }

  /** Touch controls on screen: they steer and fire, not touches on the picture. */
  public setPad(on: boolean): void {
    this.pad = on;
    this.stick = this.pointer = null;
    this.hud(true);
  }

  /** The thumb stick: -1 to 1 each way, up is positive. Null when it is let go. */
  public thumb(x: number | null, y = 0): void {
    this.stick = x === null ? null : { x, y };
  }

  /** The round gun button of the cockpit: held like the space bar. */
  public holdGun(on: boolean): void {
    if (this.gunHeld === on) return;
    this.gunHeld = on && this.phase === "playing";
    if (!on && !this.firing()) this.release();
  }

  public toggleAuto(which: "fly" | "shot"): void {
    if (this.phase !== "playing" || this.battle) return;
    let on: boolean;
    if (which === "fly") {
      on = this.autoFly = !this.autoFly;
      if (on) this.dropMouse();
    } else {
      on = this.autoShot = !this.autoShot;
      if (!on) this.autoFire = false;
    }
    this.float(`${which === "fly" ? "AUTO PILOT" : "AUTO SHOT"} ${on ? "ON" : "OFF"}`, on ? "#8dffa6" : "#ffd76a", 16);
    this.sfx.play("ui");
    this.hud(true);
  }

  public toggleNight(): void {
    if (this.phase !== "playing") return;
    if (this.camMode !== 3) return this.float(this.afloat ? "NIGHT VISION WORKS AT THE HELM" : "NIGHT VISION WORKS IN THE COCKPIT", "#ffd76a", 14);
    this.nightOn = !this.nightOn;
    this.sfx.play("ui");
    this.hud(true);
  }

  public nextDroneOrder(): void {
    if (this.phase !== "playing" || this.battle || this.wings <= 0) return;
    this.pipMode = (this.pipMode + 1) % 3;
    this.float(["DRONES · FORM", "DRONES · HUNT", "DRONES · GUARD"][this.pipMode], "#7df9ff", 16);
    this.sfx.play("ui");
  }

  /** Steering of the auto pilot: after the locked enemy, else the nearest one, else a buoy, and around anything too close. */
  private pilot(dt: number): [number, number] {
    let goal: V3 | null = this.lock?.pos ?? null;
    let near = goal && this.lock ? this.lock.r : 20;
    if (!goal) {
      let best = Infinity;
      for (const f of this.foes) {
        // Someone far off in front is a better choice than someone close on the tail.
        const d = f.pos.distanceTo(this.pos) + (1 - this.facing(f.pos)) * 900;
        if (d < best) [best, goal, near] = [d, f.pos, f.r];
      }
    }
    if (!goal && this.buoys[0]) [goal, near] = [this.buoys[0].root.position, 20];
    const level = clamp((190 - this.pos.y) / 260, -0.35, 0.5);
    this.evadeT = Math.max(0, this.evadeT - dt);
    if (!goal) return [0, clamp((level - this.pitch) * 2, -1, 1)];
    const dx = goal.x - this.pos.x;
    const dz = goal.z - this.pos.z;
    const flat = Math.hypot(dx, dz);
    const off = Math.atan2(-dx, -dz) - this.yaw;
    const turn = Math.atan2(Math.sin(off), Math.cos(off));
    if (flat < near + 170 && Math.abs(turn) < 1.3) this.evadeT = 1.8;
    // Turning with an enemy on the tail only leads round in circles: gain distance first, then come about.
    if (this.evadeT <= 0 && this.time % 8 < 3 && flat < 520 && Math.abs(turn) > 1.7) return [Math.sin(this.time * 0.8) * 0.35, clamp((Math.max(level, 0.05) - this.pitch) * 2, -1, 1)];
    if (this.evadeT > 0) return [turn > 0 ? 0.8 : -0.8, clamp((Math.max(level, 0.12) - this.pitch) * 2, -1, 1)];
    const climb = Math.max(Math.atan2(goal.y - this.pos.y, Math.max(1, flat)), this.pos.y < 70 ? 0.1 : -0.6);
    return [clamp(-turn * 1.8, -1, 1), clamp((climb - this.pitch) * 2.4, -1, 1)];
  }

  private calmInput(): void {
    this.keys.clear();
    this.pointer = this.stick = null;
    this.throttle = 0;
    this.gunHeld = this.autoFire = false;
    this.mouse.fire = false;
    this.dropMouse();
  }

  private keyDown(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    this.sfx.unlock();
    if (this.phase === "playing" && (e.code === "Space" || e.code.startsWith("Arrow"))) e.preventDefault();
    if (this.battle && this.phase === "playing" && e.code === "Tab") e.preventDefault();
    if (e.repeat) return;
    // A focused button handles Enter and Space by itself.
    if ((e.code === "Enter" || e.code === "Space") && this.phase !== "playing" && document.activeElement instanceof HTMLButtonElement) return;
    if (e.code === "Enter" || e.code === "KeyR") {
      if (this.phase === "gameover" && this.callbacks.onRetry) return this.callbacks.onRetry();
      if (this.phase === "gameover" || (this.phase === "menu" && e.code === "Enter") || (this.phase === "paused" && e.code === "KeyR" && !this.battle && !this.race)) return this.start();
      if (this.phase === "paused" && e.code === "KeyR" && this.race) return this.callbacks.onRace?.(true);
      if (this.phase === "paused") return this.resume();
    }
    if (e.code === "KeyP" || e.code === "Escape") {
      if (this.phase === "playing") this.pause();
      else if (this.phase === "paused") this.resume();
      return;
    }
    if (this.phase !== "playing") return;
    if (this.battle && this.battleKey(this.battle, e)) return;
    if (this.race && this.raceKey(this.race, e)) return;
    this.keys.add(e.code);
    if (STEER_KEYS.includes(e.code) && !this.low) this.dropMouse();
    const slot = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
    if (slot) this.pickMissile(Number(slot[1]) - 1);
    if (e.code === "KeyF") this.fireMissile();
    if (e.code === "KeyG") {
      this.chaseOn = !this.chaseOn;
      if (!this.chaseOn) this.endChase();
      this.float(this.chaseOn ? "MISSILE CAMERA ON" : "MISSILE CAMERA OFF", "#ffd76a", 16);
      this.sfx.play("ui");
    }
    if (e.code === "KeyC") {
      const next = this.camMode === 3 ? this.lastCam : 3;
      if (this.camMode !== 3) this.lastCam = this.camMode;
      this.setCamMode(next);
      this.callbacks.onCam?.(next);
      this.sfx.play("ui");
    }
    if (e.code === "KeyM") this.triggerScatter();
    if (e.code === "KeyN") this.triggerNova();
    if (e.code === "KeyB") this.triggerBarrage();
    if (e.code === "KeyV") this.triggerThunder();
    if (e.code === "KeyJ") this.nextWeather();
    if (e.code === "KeyQ") this.nextDroneOrder();
    if (e.code === "KeyT") this.toggleAuto("fly");
    if (e.code === "KeyY") this.toggleAuto("shot");
    if (e.code === "KeyH") this.toggleNight();
    if (e.code === "KeyZ" || e.code === "KeyE") this.jump();
  }

  /* ---------------------------- Public controls --------------------------- */

  public start(): void {
    // On a bike there is no mission to fly: the races are in the menu.
    if (this.riding) return this.callbacks.onRace?.(false);
    if (this.next >= 0) {
      this.worn.add(`${this.jet}:${this.next}`);
      this.setShip(this.jet, this.next);
    }
    // A slow moment last time need not mean a slow phone.
    this.half = false;
    if (detail.phone) this.resize();
    // Launched before the picture for the other menus was taken.
    if (this.phase === "menu" && this.poster.stale) this.wallpaper();
    this.sfx.unlock();
    this.calmInput();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    this.clearField();
    const hull = this.style.hullStart + this.meta.lv.hull + (this.plan.has("ironhull") ? 1 : 0);
    this.hull = this.maxHull = hull;
    this.alive = true;
    this.banked = false;
    this.invuln = 2.5;
    this.weapon = this.missileTier = this.laserLv = this.rank = this.chain = this.pilotLv = 1;
    this.score = this.chainCount = this.totalKills = this.bossKills = this.xp = this.jammers = this.shots = this.hits = this.runTime = 0;
    this.newBest = this.hasFired = this.endingShown = this.lowWarned = false;
    this.wings = 0;
    this.drones.show(0);
    this.cd = { scatter: 0, nova: 0, barrage: 0, thunder: 0 };
    this.overdrive = this.ghost = this.magnet = this.charge = this.hurt = this.gold = 0;
    this.missileT = 2;
    this.ambientT = 30;
    this.pipMode = 0;
    this.rackT.fill(0);
    this.nitro = 1;
    this.burning = this.wantedBoost = this.autoFly = this.autoShot = this.nightOn = false;
    this.evadeT = 0;
    this.gLoad = 1;
    this.burn = 0;
    this.charged = false;
    this.goHome(true);
    this.craft.root.visible = true;
    let first = 1;
    if (import.meta.env.DEV) {
      const n = Number.parseInt(new URLSearchParams(window.location.search).get("sector") ?? "1", 10);
      if (n > 1) first = n;
    }
    this.beginLevel(first, true);
    this.setPhase("playing");
    this.sfx.play("start");
    this.sfx.startAmbience();
  }

  public pause(): void {
    if (this.phase !== "playing") return;
    this.calmInput();
    if (this.battle) this.battle.listed = false;
    this.battle?.online?.rest(true);
    this.sfx.duckAmbience(true);
    this.setPhase("paused");
  }

  public resume(): void {
    if (this.phase !== "paused") return;
    this.battle?.online?.rest(false);
    this.sfx.duckAmbience(false);
    this.setPhase("playing");
  }

  public toMenu(): void {
    this.saveBest();
    this.endBattle();
    this.endRace();
    this.clearField();
    this.alive = false;
    this.wings = 0;
    this.craft.root.visible = true;
    this.goHome();
    if (detail.phone) this.world.stream(this.home.x, this.home.z, 200);
    else this.settle(this.home);
    this.lap = 0;
    this.look(this.riding ? BIKE_SKIES[0] : 0, true);
    this.sfx.stopAmbience();
    this.setPhase("menu");
  }

  public setPlan(perks: readonly string[]): void {
    this.plan = new Set(perks);
    this.hud(true);
  }

  public setMeta(meta: MetaState): void {
    this.meta = meta;
  }

  public setCamMode(mode: number): void {
    this.camMode = clamp(Math.round(mode), 0, 3);
    this.camReady = false;
  }

  public setSoundEnabled(on: boolean): void {
    this.sfx.setEnabled(on);
    if (on && this.phase === "playing") this.sfx.startAmbience();
  }

  public unlockAudio(): void {
    this.sfx.unlock();
  }

  public setShip(jet: number, wish: number): void {
    const color = skinFor(jet, wish);
    this.next = -1;
    if (jet === this.jet && color === this.color) return;
    if (jet === this.jet && this.phase === "menu" && SHIP_COLORS[color].art && !this.worn.has(`${jet}:${color}`)) {
      // A new pattern needs new shaders. The craft keeps its old skin until they are ready, so the menu never stops.
      this.next = color;
      const craft = this.hangar.player(jet, color);
      this.cold.unshift({
        root: craft.root, age: -1, done: () => {
          for (const f of craft.flames) (f.material as THREE.Material).dispose();
          craft.boat?.dispose();
          this.worn.add(`${jet}:${color}`);
          if (this.next === color && this.jet === jet) this.setShip(jet, color);
        },
      });
      return;
    }
    const swapped = this.jet !== jet;
    const element = swapped && (this.low || craftKind(jet) !== "jet");
    const was = craftKind(this.jet);
    this.jet = jet;
    this.color = color;
    this.setCrafts();
    if (this.riding) this.hitTheRoad();
    if (element && this.phase === "menu") {
      // From the air to the water or back, or onto another hull.
      this.clearField();
      this.goHome();
      if (this.afloat) this.warmBoat();
      // The street has a sky of its own; everybody else keeps theirs.
      if ((was === "bike") !== this.riding) {
        if (!this.riding) this.settle(this.home);
        this.lap = 0;
        this.look(this.riding ? BIKE_SKIES[0] : 0, true);
      }
    } else this.orient();
    if (swapped && this.phase === "menu") {
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) this.arrive = 0;
      this.sfx.play("flyby", 1.1);
    }
  }

  /** Turns the jet in the menu by a drag distance in pixels. */
  public turnShowcase(dx: number, dy: number): void {
    this.spinV = clamp(dx * 0.35, -7, 7);
    this.spin -= dx * 0.008;
    this.tilt = clamp(this.tilt - dy * 0.004, -0.9, 0.9);
  }

  /** True on the start screen. */
  public get resting(): boolean {
    return this.phase === "menu";
  }

  /** Prepares `picture()` in the background. */
  public async focus(jet: number, color: number): Promise<void> {
    const craft = this.hangar.player(jet, color);
    await warmPortrait(this.renderer, craft, this.scene.environment);
    this.lay(craft);
  }

  /** Puts a craft aside that was only built to have its parts ready. */
  private lay(craft: Craft): void {
    craft.boat?.dispose();
    for (const f of craft.flames) (f.material as THREE.Material).dispose();
  }

  /** A picture of a jet in a livery: "top" for the hangar strip, others for checking shapes. */
  public picture(jet: number, color: number, view: "top" | "side" | "front" | "hero" = "top", w = 220, h = 220): string {
    const at = { top: new V3(0, 1, 0), side: new V3(-1, 0, 0), front: new V3(0, 0.02, -1), hero: new V3(-0.75, 0.5, -0.9).normalize() }[view];
    const up = view === "top" ? new V3(0, 0, -1) : new V3(0, 1, 0);
    const craft = this.hangar.player(jet, color);
    const form = FORM.value;
    FORM.value = 1;
    // A motorbike stands on its wheels: its middle lies above the ground.
    if (craft.cycle) craft.root.position.y = -0.95;
    const url = portrait(this.renderer, craft, this.scene.environment, w, h, at, up, view === "top" ? craft.length * 1.06 : craft.cycle ? craft.length * 1.5 : craft.boat ? craft.length * 1.12 : 22);
    FORM.value = form;
    craft.boat?.dispose();
    for (const f of craft.flames) (f.material as THREE.Material).dispose();
    return url;
  }

  /** On-screen throttle: 1 boosts, -1 brakes, 0 cruises. */
  public setThrottle(v: number): void {
    this.throttle = this.phase === "playing" ? Math.sign(v) : 0;
  }

  public destroy(): void {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.ac.abort();
    this.sfx.dispose();
    this.clearField();
    this.world.dispose();
    for (const m of this.spareMon) m.dispose();
    this.lair.dispose();
    this.spareFin?.dispose();
    disposeRazorfin();
    this.tour?.dispose();
    disposeCycles();
    this.cockpit.dispose();
    for (const m of this.pickupMats.values()) m.dispose();
    this.hangar.dispose();
    this.poster.dispose();
    this.fx.dispose();
    this.beads.dispose();
    this.drones.dispose();
    this.carriers.geometry.dispose();
    for (const t of [this.myTracers, this.foeTracers, this.boltMesh]) t.dispose();
    this.composer.dispose();
    this.deck.dispose();
    this.debris.dispose();
    this.vortices.dispose();
    this.pmrem.dispose();
    this.envTarget?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.view.remove();
    this.overlay.remove();
  }

  /* ------------------------------- Team Battle ------------------------------ */

  /** Flies to the arena. The match begins as soon as the land there stands. */
  public startBattle(s: Settings): void {
    if (this.phase !== "menu" || this.battle) return;
    const before = { jet: this.jet, color: this.color };
    // From the water or the road into the air first.
    if (this.low) this.setShip(s.jet, this.color);
    this.half = false;
    if (detail.phone) this.resize();
    this.sfx.unlock();
    this.calmInput();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    this.clearField();
    this.own = before;
    this.weapon = this.missileTier = this.laserLv = this.rank = this.chain = this.pilotLv = 1;
    this.score = this.chainCount = this.totalKills = this.bossKills = this.xp = this.shots = this.hits = this.runTime = 0;
    this.wings = 0;
    this.drones.show(0);
    this.overdrive = this.ghost = this.magnet = this.charge = this.hurt = this.gold = this.invuln = this.evadeT = this.burn = 0;
    this.burning = this.wantedBoost = this.autoFly = this.autoShot = this.nightOn = this.charged = false;
    this.nitro = this.gLoad = 1;
    this.hull = this.maxHull = 4;
    this.alive = true;
    this.banked = true;
    this.setPhase("playing");
    this.arena ??= new Land(groundHeight);
    this.battle = new Battle({
      scene: this.scene, camera: this.camera, hangar: this.hangar, fx: this.fx, sfx: this.sfx, mine: this.myTracers, theirs: this.foeTracers, rockets: this.rockets, carriers: this.carriers, beads: this.beads, pos: this.pos, falls: this.falls,
      own: () => this.craft.root,
      flames: (c, power) => this.flames(c, power),
      boom: (at, size, color, drift) => this.boom(at, size, color, drift),
      bolt: (from, to, width, life) => this.lightning(from, to, width, life),
      sound: (name, at, pitch) => this.sound(name, at, pitch),
      shake: (k) => (this.shake = Math.max(this.shake, k)),
      hurt: (k) => (this.hurt = Math.max(this.hurt, k)),
      flash: (k) => (this.world.flash = this.calm.matches ? k * 0.3 : k),
      float: (text, color, size) => this.float(text, color, size),
      banner: (title, sub, color, life) => (this.banner = { title, sub, color, life, t: 0 }),
      cut: (far) => this.battleCut(far),
      wear: (paint) => this.setShip(s.jet, paint),
    }, this.arena, s);
    this.battleFoes();
    // One weather for the whole match, and one in which jets stand out against the sky: both sunsets, dusk and moonlight.
    this.look([8, 0, 4, 3][s.sky ?? Math.floor(Math.random() * 4)], true);
    this.weatherT = 1e9;
    this.battleCut(true);
    this.battlePose();
    this.sfx.startAmbience();
    this.hud(true);
  }

  /** The same match again, after the last one is over. */
  public battleAgain(): void {
    if (!this.battle || this.battle.online || this.battle.room.match.stage !== "over") return;
    this.battle.again();
    this.battleFoes();
  }

  private endBattle(): void {
    if (!this.battle) return;
    // Its jets are taken away by the battle itself.
    this.foes = [];
    this.battle.dispose();
    this.battle = null;
    if (this.own) this.setShip(this.own.jet, this.own.color);
    this.own = null;
    this.rackT.fill(0);
  }

  /** The enemies, as the sights, the lock and the cockpit know them. */
  private battleFoes(): void {
    const b = this.battle!;
    const { match, wings } = b.room;
    this.lock = this.pinned = null;
    this.foes = match.seats.filter((s) => s.side !== b.mySide).map((s) => ({
      kind: "hunter", boss: false, root: b.craft(s.id)!.root, craft: null, lev: null, pos: new V3(), dir: new V3(0, 0, -1), speed: wings[s.id].speed, turn: 0, roll: 0, goal: new V3(), attack: false, modeT: 0, fireT: 0, burst: 0,
      hp: 100, maxHp: 100, r: 9, score: 0, name: s.name.toUpperCase(), model: (SHIP_JETS[s.jet]?.name ?? "").split(" ")[0], hidden: true, seat: s.id,
    }) as unknown as Foe);
  }

  /** Everything that only the last place or the last jet had goes away. */
  private battleCut(far: boolean): void {
    this.camReady = false;
    this.vortices.clear();
    if (!far) return;
    this.falls.drop(this.craft.root);
    this.fx.clear();
    this.debris.clear();
    this.bolts = [];
    this.floats = [];
    this.lock = this.pinned = null;
    this.charge = 0;
    this.charged = false;
    this.nitro = 1;
    this.burning = this.wantedBoost = false;
    this.throttle = 0;
    this.steerX = this.steerY = 0;
    this.mouse.fire = false;
    this.dropMouse();
    if (!this.battle) return;
    this.battlePose();
    this.world.stream(this.pos.x, this.pos.z, 0);
    this.settling = true;
  }

  /** Before the fight, and while a bot flies it, the jet is where the room has put it. */
  private battlePose(): void {
    const w = this.battle!.mine;
    this.pos.set(w.at.x, w.at.y, w.at.z);
    [this.yaw, this.pitch, this.roll, this.speed] = [w.yaw, w.pitch, w.roll, w.speed];
    this.orient();
  }

  /** Keys that mean something else in a battle. True when that is all they do. */
  private battleKey(b: Battle, e: KeyboardEvent): boolean {
    if (e.code === "Tab") {
      e.preventDefault();
      this.battleList(true);
      return true;
    }
    const { match } = b.room;
    if (match.stage === "over" && e.code === "Enter") {
      this.battleAgain();
      return true;
    }
    if (e.code === "Space" && !this.alive) {
      if (b.free) b.next();
      return true;
    }
    if (e.code === "KeyE") this.battleFlares();
    // What the missions have and a battle has not.
    return ["KeyE", "KeyG", "KeyM", "KeyN", "KeyB", "KeyV", "KeyJ", "KeyQ", "KeyT", "KeyY", "KeyZ", "Enter"].includes(e.code);
  }

  public battleFlares(): void {
    const b = this.battle;
    if (!b || this.phase !== "playing" || !this.alive) return;
    if (b.room.match.use(ME, "flares")) b.room.flare(ME);
    else if (b.fighting) this.tell("NO FLARES LEFT", "#ffb09a");
    this.hud(true);
  }

  /** A short word to the player; the same one not twice at a time. */
  private tell(text: string, color: string): void {
    if (!this.floats.some((f) => f.text === text && f.life > 0.25)) this.float(text, color, 15);
  }

  /** Watches the next teammate. */
  public battleNext(): void {
    if (this.battle?.free && !this.alive) this.battle.next();
    this.hud(true);
  }

  public battleList(open: boolean): void {
    if (!this.battle || this.battle.listed === open) return;
    this.battle.listed = open;
    this.hud(true);
  }

  /** One step of a battle: the player's own jet, and then the room with everybody in it. */
  private battleStep(b: Battle, dt: number): void {
    this.hurt = Math.max(0, this.hurt - dt * 1.5);
    this.lightningT = this.weatherT = 1e9;
    if (b.loading) {
      this.battlePose();
      b.prepare(!this.settling);
      return;
    }
    const { match } = b.room;
    const seat = match.seats[ME];
    const w = b.mine;
    for (const [i, r] of RACK.entries()) this.rackT[i] = seat.pack.rack[r.id] > 0 ? 0 : r.reload;
    if (seat.alive && b.free) {
      this.fly(dt);
      Object.assign(w.at, { x: this.pos.x, y: this.pos.y, z: this.pos.z });
      Object.assign(w.way, { x: this.fwd.x, y: this.fwd.y, z: this.fwd.z });
      Object.assign(w, { yaw: this.yaw, pitch: this.pitch, roll: this.roll, speed: this.speed, stickX: this.steerX, stickY: this.steerY, burning: this.burning, nitro: this.nitro });
      this.battleGuns(b, dt);
    }
    b.update(dt, this.time);
    const { wings } = b.room;
    for (const f of this.foes as Array<Foe & { seat: number }>) {
      const e = wings[f.seat];
      const s = match.seats[f.seat];
      f.pos.set(e.at.x, e.at.y, e.at.z);
      f.dir.set(e.way.x, e.way.y, e.way.z);
      f.speed = e.speed;
      f.hp = s.alive ? s.health : 0;
      f.hidden = !s.alive || match.stage === "ready" || !b.seen(f.seat);
    }
    const { root } = this.craft;
    if (this.alive && !seat.alive) {
      if (!this.falls.has(root)) root.visible = false;
      this.sfx.setThrust(0);
      this.release();
      this.lock = this.pinned = null;
      this.deadT = 0;
    }
    this.alive = seat.alive;
    this.hull = seat.alive ? Math.max(1, Math.ceil(seat.health / 25)) : 4;
    if (seat.alive && !b.free) {
      this.battlePose();
      root.visible = true;
      this.flames(this.craft, 1);
      this.sfx.setThrust(0.3, 0);
      this.burn = 0;
    } else if (!seat.alive) {
      this.burn = 0;
      // All the way down, and then a moment at the place where it happened.
      if (this.falls.has(root)) {
        this.pos.copy(root.position);
        this.deadT = 0;
      } else if ((this.deadT += dt) < 1.3) this.speed = 60;
      else {
        [this.yaw, this.pitch, this.roll, this.speed] = b.follow(this.time, this.pos);
        this.e.set(this.pitch, this.yaw, this.roll);
        this.fwd.set(0, 0, -1).applyEuler(this.e);
        this.vel.copy(this.fwd).multiplyScalar(this.speed);
      }
    }
    this.drawBolts(dt);
  }

  /** The gun, the power missile and the lock of a battle. */
  private battleGuns(b: Battle, dt: number): void {
    this.fireT = Math.max(this.fireT - dt, -0.05);
    if (this.firing() && b.fighting) {
      this.hasFired = true;
      this.charge = Math.min(1, this.charge + dt / BATTLE_CHARGE);
      if (this.charge >= 1 && !this.charged) {
        this.charged = true;
        this.sfx.play("chargeReady");
      }
      if (this.fireT <= 0) {
        this.fireT += 0.125;
        b.room.gun(ME, this.aim(this.c), this.pos);
        this.fx.add(PUFF.glow, this.pos.x + this.fwd.x * 10, this.pos.y + this.fwd.y * 10, this.pos.z + this.fwd.z * 10, this.vel.x * 2.2, this.vel.y * 2.2, this.vel.z * 2.2, 0.05, 1.6, "#7de8ff");
        this.sfx.play("shoot", rand(0.94, 1.06));
      }
    }
    this.updateLock(dt);
  }

  /** The locked enemy, for a missile. */
  private get marked(): number {
    return this.lock && this.lockT >= LOCK_TIME ? (this.lock as Foe & { seat: number }).seat : -1;
  }

  private battleMissile(b: Battle): void {
    if (!this.alive) return b.next();
    if (!b.fighting) return;
    const { pack } = b.room.match.seats[ME];
    // An empty rail: the next one that is left.
    if (pack.rack[RACK[this.rackPick].id] < 1) {
      const i = RACK.findIndex((r) => pack.rack[r.id] > 0);
      if (i < 0) return this.tell("NO MISSILES LEFT", "#ffb09a");
      this.rackPick = i;
    }
    if (this.marked < 0) return this.tell("KEEP AN ENEMY IN THE SIGHT TO LOCK", "#ffd76a");
    const { id } = RACK[this.rackPick];
    if (!b.room.match.use(ME, id)) return;
    b.room.launch(ME, id, this.aim(new V3()), this.marked);
    this.shake = Math.max(this.shake, 0.6);
    this.hud(true);
  }

  /**
   * Where the gun of a battle points: for a mouse exactly through the cursor. A thumb or the keys are coarser, so
   * an enemy close to the sight pulls the gun a part of the way towards the place where the bullets would meet him.
   */
  private battleAim(b: Battle, out: V3): V3 {
    this.sight();
    const loose = !this.mouse.on;
    let best = loose ? 0.9965 : 0.985;
    let near: Foe | null = null;
    for (const f of this.foes) {
      if (f.hidden) continue;
      const d = f.pos.distanceTo(this.pos);
      const p = loose ? b.meeting(b.room.wings[(f as Foe & { seat: number }).seat], this.pos, this.speed, this.b) : f.pos;
      const cos = this.onSight(p);
      if (d > 1000 || cos < best) continue;
      best = cos;
      near = f;
    }
    // Both streams meet where the enemy is, or some way ahead.
    this.aimDist = near ? Math.max(80, near.pos.distanceTo(this.pos)) : 700;
    out.copy(this.eye).addScaledVector(this.ray, this.aimDist + this.eye.distanceTo(this.pos)).sub(this.pos).normalize();
    if (near && loose) out.lerp(b.meeting(b.room.wings[(near as Foe & { seat: number }).seat], this.pos, this.speed, this.b).sub(this.pos).normalize(), 0.6).normalize();
    const off = out.angleTo(this.fwd);
    return off > GIMBAL ? out.lerp(this.fwd, 1 - GIMBAL / off).normalize() : out;
  }

  /** Chooses the missile that `fireMissile` launches. */
  public pickMissile(i: number): void {
    if (this.phase !== "playing" || !RACK[i] || i === this.rackPick) return;
    this.rackPick = i;
    this.float(`${RACK[i].name.toUpperCase()} MISSILE`, RACK[i].color, 17);
    this.sfx.play("ui");
    this.hud(true);
  }

  /** Launches the picked missile. While the camera follows one, it brings the view back to the jet. */
  public fireMissile(): void {
    if (this.phase !== "playing") return;
    if (this.battle) return this.battleMissile(this.battle);
    if (!this.alive) return;
    if (this.chase) return this.endChase();
    const spec = RACK[this.rackPick];
    if (this.rackT[this.rackPick] > 0) {
      this.float(`${spec.name.toUpperCase()} READY IN ${Math.ceil(this.rackT[this.rackPick])}`, "#ffb09a", 15);
      return;
    }
    this.rackT[this.rackPick] = spec.reload;
    this.hasFired = true;
    const dmg = spec.dmg * this.style.missileDmgMul * this.power;
    const dir = this.aim(new V3());
    const first = this.lock ?? (this.buoyAhead(dir) ? null : this.seek(this.pos, dir));
    const from = this.missiles.length;
    if (spec.id === "swarm") {
      const near = this.foes.filter((f) => f !== first && this.facing(f.pos) > 0.3 && f.pos.distanceTo(this.pos) < LOCK_RANGE);
      const targets = first ? [first, ...near] : near;
      for (let i = 0; i < 8; i += 1) this.launch(targets.length ? targets[i % targets.length] : null, dmg, 3, (i / 8) * Math.PI * 2, "swarm");
    } else this.launchBig(dir, first, dmg, 12, spec.id);
    this.sfx.play("missile", spec.id === "inferno" ? 0.7 : 1);
    this.watch(this.missiles[from], spec.name, spec.color);
    this.hud(true);
  }

  public triggerScatter(): void {
    if (!this.ready("scatter")) return;
    const n = 18 + this.style.scatterExtra * 4;
    for (let i = 0; i < n; i += 1) {
      const d = this.aim(this.a).clone();
      const s = i === 0 ? 0 : 0.085;
      d.x += rand(-s, s);
      d.y += rand(-s, s);
      d.z += rand(-s, s);
      this.shoot(d.normalize(), 2.4 * this.power * this.style.cannonDmgMul, 0.75);
    }
    this.shake = Math.max(this.shake, 0.5);
    this.sfx.play("scatter");
  }

  public triggerNova(): void {
    if (!this.ready("nova")) return;
    this.novaT = 1;
    const R = 420 * this.style.novaRadiusMul;
    for (const f of [...this.foes]) {
      if (f.pos.distanceTo(this.pos) < R + f.r) this.damage(f, (f.boss ? 26 : 14) * this.power, f.pos);
    }
    this.foeShots = this.foeShots.filter((s) => s.p.distanceTo(this.pos) > R);
    this.shake = Math.max(this.shake, 0.9);
    this.sfx.play("nova");
  }

  public triggerBarrage(): void {
    if (!this.ready("barrage")) return;
    const targets = this.foes.filter((f) => this.facing(f.pos) > 0.3).sort((p, q) => p.pos.distanceTo(this.pos) - q.pos.distanceTo(this.pos));
    const n = 8 + this.style.barrageExtra * 2;
    for (let i = 0; i < n; i += 1) this.launch(targets.length ? targets[i % targets.length] : null, 4.2 * this.power * this.style.barrageDmgMul, 1.6, (i / n) * Math.PI * 2);
    this.sfx.play("barrage");
  }

  public triggerThunder(): void {
    if (!this.ready("thunder")) return;
    const list = this.foes.filter((f) => f.pos.distanceTo(this.pos) < 1500).slice(0, 8);
    for (const f of list) {
      this.lightning(this.a.copy(f.pos).add(this.b.set(rand(-90, 90), 620, rand(-90, 90))), f.pos, 2.2, 0.4);
      this.boom(f.pos, 12, "#9fd0ff");
      this.damage(f, (f.boss ? 55 : 30) * this.power, f.pos);
    }
    this.world.flash = 1;
    this.shake = Math.max(this.shake, 1);
    this.sfx.play("thunder");
  }

  private ready(k: keyof typeof CD): boolean {
    if (this.phase !== "playing" || this.battle || this.race || !this.alive || this.chase || this.cd[k] > 0) return false;
    this.cd[k] = CD[k];
    this.hasFired = true;
    return true;
  }

  public chooseEnding(choice: EndingId): void {
    if (this.phase !== "ending") return;
    const id: EndingId = choice === "secret" && this.jammers < 6 ? "break" : choice;
    this.callbacks.onEndingChoice?.(id);
    const def = ENDINGS[id];
    this.beginLevel(this.level + 1, false);
    this.setPhase("playing");
    if (id === "obey") {
      this.boom(this.a.copy(this.pos).addScaledVector(this.fwd, 260), 70, "#ffb648");
      this.shake = 1.4;
      this.sfx.play("bigExplode");
    } else this.gold = 1;
    this.banner = { title: def.title, sub: def.sub, t: 0, life: 3, color: id === "obey" ? "#ff8a6a" : "#7df9ff" };
    this.say(`${def.speaker} — ${def.text}`, 8.5);
    this.sfx.play("levelUp");
    this.hud(true);
  }

  /* --------------------------------- Rules -------------------------------- */

  private get style(): JetStyle {
    // All jets of a battle fly the same.
    if (this.battle) return EVEN;
    return jetStyle(this.jet);
  }

  /** Damage bonus from rank, pilot level, hangar upgrades and sortie plan. */
  private get power(): number {
    return clamp((1 + (this.rank - 1) * 0.06) * (1 + (this.pilotLv - 1) * 0.04) * (1 + this.meta.lv.dmg * 0.06) * (this.plan.has("hotguns") ? 1.12 : 1), 1, 3.8);
  }

  private get missileGap(): number {
    return MISSILE_INTERVAL[clamp(this.missileTier, 1, MAX_MARK)] * 1.25 * this.style.missileIntervalMul * Math.max(0.8, 1 - (this.pilotLv - 1) * 0.02) * (1 - this.meta.lv.msl * 0.08) * (this.plan.has("deepracks") ? 0.85 : 1);
  }

  private setPhase(p: Phase): void {
    this.phase = p;
    this.callbacks.onPhase(p);
    this.hud(true);
  }

  /** Pays out the run once. The score itself stays for the results screen. */
  private bankSalvage(): void {
    if (this.banked) return;
    this.banked = true;
    this.callbacks.onSalvage?.(Math.floor((Math.floor(this.score / 250) + this.bossKills * 15) * (this.plan.has("scavenger") ? 1.4 : 1)));
    this.saveBest();
  }

  private saveBest(): void {
    try {
      store.setItem(BEST_KEY, String(Math.floor(this.best)));
    } catch {
      /* storage unavailable */
    }
  }

  private addScore(n: number): void {
    this.score += n;
    if (this.score > this.best) {
      this.newBest = this.best > 0 || this.newBest;
      this.best = this.score;
    }
  }

  private clearField(): void {
    this.falls.clear();
    for (const f of this.foes) this.dropFoe(f);
    for (const p of this.pickups) this.dropPickup(p);
    for (const b of this.buoys) this.dropBuoy(b);
    this.foes = [];
    this.pickups = [];
    this.buoys = [];
    this.bullets = [];
    this.foeShots = [];
    this.missiles = [];
    this.pops = [];
    this.chase = null;
    this.camReady = false;
    this.floats = [];
    this.bolts = [];
    this.banner = null;
    this.lock = null;
    this.pinned = null;
    this.novaT = 0;
    this.novaBall.visible = false;
    this.comms = "";
    this.commsT = 0;
    this.fx.clear();
    this.debris.clear();
    this.vortices.clear();
    this.world.wake.clear();
  }

  private beginLevel(level: number, instant: boolean): void {
    this.level = level;
    this.stage = "intro";
    this.stageT = 0;
    this.kills = 0;
    this.target = Math.min(22, 5 + level * 2);
    this.spawnT = 0.5;
    // Every act opens with its own weather; after that they take turns.
    if (instant || actForSector(level) !== actForSector(level - 1)) this.look((this.afloat ? BOAT_WEATHER : ACT_WEATHER)[actForSector(level)], instant);
    if (this.low && instant) this.weatherT = 150;
    if (level !== 10) this.lair.order(this.bossKind(level));
    const beat = beatForSector(level);
    this.banner = { title: `SECTOR ${String(level).padStart(2, "0")}`, sub: beat.tag, t: 0, life: 2.6, color: "#7df9ff" };
    this.say(`${beat.speaker} — ${beat.text}`, 8);
    this.callbacks.onStory?.(level);
    if (level >= 2 && this.wings === 0) this.addDrone();
    for (const b of this.buoys) this.dropBuoy(b);
    this.buoys = [];
    if (level === 1) this.addBuoy(true);
    if (JAMMER_SECTORS.includes(level)) this.addBuoy(false);
  }

  private say(text: string, life: number): void {
    this.comms = text;
    this.commsT = life;
    this.sfx.play(/VESPER|CHOIR|CANTOR/.test(text.split(" — ")[0].toUpperCase()) ? "ghost" : "static");
    this.hud(true);
  }

  private float(text: string, color: string, size: number, world: V3 | null = null): void {
    this.floats.push({ text, color, size, t: 0, life: world ? 0.95 : 1.6, world: world ? world.clone() : null });
    if (this.floats.length > 14) this.floats.shift();
  }

  private gainXp(n: number): void {
    this.xp += n * (1 + this.meta.lv.xp * 0.15) * (this.plan.has("uplink") ? 1.25 : 1);
    while (this.xp >= this.xpNeed) {
      this.xp -= this.xpNeed;
      this.pilotLv += 1;
      this.gold = 0.7;
      this.float(`PILOT LEVEL ${this.pilotLv}`, "#ffd76a", 20);
      if (this.pilotLv % 3 === 0 && this.maxHull < 8 + this.meta.lv.hull) this.maxHull += 1;
      this.hull = Math.min(this.maxHull, this.hull + 1);
      if (this.wings < MAX_DRONES) {
        if (this.wings === 0) this.say("LANTERN — Support drone launched, Vesper-4. It flies with you and shoots what you face. Every level brings another.", 6.2);
        this.addDrone();
      }
      this.sfx.play("levelUp");
    }
  }

  /** Launches one more support drone. It catches up from behind. */
  private addDrone(): void {
    if (this.wings >= MAX_DRONES) return;
    this.dronePos[this.wings].copy(this.pos).addScaledVector(this.fwd, -170).setY(this.pos.y + 30);
    this.droneT[this.wings] = 1.2;
    this.wings += 1;
    this.float(`SUPPORT DRONE ${this.wings} ONLINE`, "#7df9ff", 18);
  }

  private get xpNeed(): number {
    return Math.round(110 * this.pilotLv ** 1.32);
  }

  /* --------------------------------- Foes --------------------------------- */

  private spawnFoe(): void {
    const n = Math.random();
    const lv = this.level;
    const kind: ChoirType = lv >= 4 && n < 0.12 + lv * 0.01 ? "bastion" : lv >= 3 && n < 0.36 ? "widow" : lv >= 2 && n < 0.64 ? "lance" : "hornet";
    if (this.spawnBeast()) return;
    const s = CHOIR_SPECS[kind];
    const craft = this.hangar.choir(kind);
    const ang = this.yaw + rand(-0.55, 0.55);
    const d = rand(900, 1250);
    const pos = new V3(this.pos.x - Math.sin(ang) * d, 0, this.pos.z - Math.cos(ang) * d);
    pos.y = clamp(this.pos.y + rand(-60, 120), Math.max(0, groundHeight(pos.x, pos.z)) + 80, CEILING - 60);
    const hp = s.hp * (1 + (lv - 1) * 0.22);
    this.scene.add(craft.root);
    const used = new Set(this.foes.map((f) => f.name));
    const names = LOST_PILOTS.filter((x) => !used.has(x));
    this.foes.push({
      kind, boss: false, root: craft.root, craft, lev: null, pos, dir: new V3().subVectors(this.pos, pos).normalize(), speed: s.speed * (1 + Math.min(0.3, lv * 0.015)), turn: s.turn, roll: 0,
      goal: new V3(), attack: true, modeT: rand(3, 6), fireT: rand(1.2, 2.6), burst: 0, hp, maxHp: hp, r: s.r, score: s.score,
      name: names[Math.floor(Math.random() * names.length)] ?? "UNKNOWN", model: s.model, flash: 0, t: rand(0, 9), pattern: 0,
    });
  }

  /** Some of the enemies are alive: bats in the air, serpents where there is deep water ahead. */
  private spawnBeast(): boolean {
    const n = Math.random();
    const kind = this.afloat ? (n < 0.3 ? "razorfin" : n < 0.5 ? "serpent" : n < 0.6 && this.level >= 2 ? "bat" : null) : n < 0.24 ? "serpent" : n < 0.46 && this.level >= 2 ? "bat" : null;
    if (!kind || (kind !== "razorfin" && !this.lair.has(kind)) || this.foes.filter((f) => f.lev).length >= 3) return false;
    const pos = new V3();
    let ok = false;
    for (let i = 0; i < 10 && !ok; i += 1) {
      const w = this.yaw + rand(-0.6, 0.6);
      const d = this.afloat && kind !== "bat" ? rand(380, 620) : rand(750, 1100);
      pos.set(this.pos.x - Math.sin(w) * d, 0, this.pos.z - Math.cos(w) * d);
      const h = groundHeight(pos.x, pos.z);
      ok = kind === "bat" || h < -14;
      pos.y = kind === "bat" ? clamp(this.pos.y + rand(-30, 120), Math.max(0, h) + 90, CEILING - 60) : -20;
    }
    if (!ok) return false;
    const spec = MONSTERS[kind];
    const mon = kind === "razorfin" ? new Razorfin(this.world.shared) : new Monster(kind, this.lair.get(kind), this.noise, this.world.shared);
    this.scene.add(mon.root);
    const hp = (kind === "bat" ? 6 : kind === "razorfin" ? 8 : 11) * (1 + (this.level - 1) * 0.2);
    this.foes.push({
      kind, boss: false, root: mon.root, craft: null, lev: mon, pos, dir: new V3().subVectors(this.pos, pos).setY(0).normalize(), speed: kind === "bat" ? 140 : 175, turn: kind === "bat" ? 1.05 : 1.3, roll: 0,
      goal: new V3(), attack: true, modeT: rand(3, 6), fireT: rand(1.5, 3), burst: 0, hp, maxHp: hp, r: spec.r * spec.size, score: kind === "bat" ? 160 : kind === "razorfin" ? 220 : 240, name: spec.name, model: spec.model, flash: 0, t: rand(0, 9), pattern: 0,
    });
    return true;
  }

  private spawnBoss(): void {
    const cantor = this.level === 10;
    const pos = this.pos.clone().addScaledVector(this.b.set(this.fwd.x, 0, this.fwd.z).normalize(), 850);
    const hp = (400 + this.level * 170) * (1 + Math.max(0, this.level - 4) * 0.08);
    const base = {
      boss: true, pos, dir: new V3().copy(this.fwd).negate(), roll: 0, goal: pos.clone(), attack: true, modeT: 5, fireT: 3, burst: 0, hp, maxHp: hp, score: 1500 + this.level * 350, flash: 0, t: 0, pattern: 0,
    };
    if (cantor) {
      const craft = this.hangar.choir("bastion");
      craft.root.scale.setScalar(4.2);
      pos.y = clamp(this.pos.y + 60, 200, 500);
      this.scene.add(craft.root);
      this.foes.push({ ...base, kind: "cantor", root: craft.root, craft, lev: null, speed: 150, turn: 0.62, r: 46, name: "CANTOR-01", model: "CHOIRMASTER" });
    } else {
      const kind = this.bossKind(this.level);
      const spec = MONSTERS[kind];
      const lev = new Monster(kind, this.lair.get(kind), this.noise, this.world.shared);
      lev.mouth = 1;
      const f: Foe = { ...base, kind, root: lev.root, craft: null, lev, speed: 60, turn: 1, r: spec.r * spec.size, name: spec.name, model: spec.model };
      this.scene.add(lev.root);
      this.foes.push(f);
      this.station(f, this.afloat ? 460 : 850);
      pos.set(f.goal.x, spec.home === "sky" ? this.pos.y + 420 : spec.home === "sea" ? -170 : f.goal.y, f.goal.z);
      if (spec.home === "sky") lev.air = 1;
      else this.eruption(this.a.set(pos.x, Math.max(0, groundHeight(pos.x, pos.z)), pos.z), f.r);
    }
    this.sfx.play("roar");
    this.shake = 1.2;
  }

  /** Water or rock thrown up in a ring by something huge. */
  private eruption(at: V3, size: number): void {
    const wet = groundHeight(at.x, at.z) <= 0;
    if (wet) {
      this.surf.splash(at.x, at.z, this.time, size * 1.5);
      this.surf.splash(at.x, at.z, this.time, size * 0.7);
      this.sfx.play("splash", 0.6);
    }
    for (let i = 0; i < (wet ? 45 : 90); i += 1) {
      const w = Math.random() * 6.28;
      const k = size / 54;
      this.fx.add(PUFF.smoke, at.x + Math.cos(w) * size, at.y + 4, at.z + Math.sin(w) * size, Math.cos(w) * 70 * k, rand(40, 190) * k, Math.sin(w) * 70 * k, rand(1.4, 3), rand(16, 40) * k, wet ? "#cfe4ee" : "#8f8067");
    }
    if (!wet) this.debris.burst(this.b.copy(at).setY(at.y + 12), 60);
  }

  /** Picks the next place for a boss: open water, a mountain top, or a stretch of sky ahead of the player. */
  private station(f: Foe, far: number): void {
    const spec = f.lev!.spec;
    const h = this.yaw + rand(-0.7, 0.7);
    f.goal.set(this.pos.x - Math.sin(h) * far, 0, this.pos.z - Math.cos(h) * far);
    if (spec.home === "sky") {
      f.goal.y = clamp(this.pos.y + rand(-30, 80), Math.max(0, groundHeight(f.goal.x, f.goal.z)) + 120, CEILING - 150);
      return;
    }
    let best = -1e9;
    for (let i = 0; i < 150; i += 1) {
      const w = this.yaw + rand(-1.15, 1.15) * (i < 90 ? 1 : 2.6);
      const d = rand(far * 0.65, far * 1.7);
      const x = this.pos.x - Math.sin(w) * d;
      const z = this.pos.z - Math.cos(w) * d;
      const y = groundHeight(x, z);
      // Mountains should be high but not out of reach; the sea should be deep and near the course.
      const score = spec.home === "sea" ? Math.min(-y, 40) * 5 - Math.abs(d - far) * 0.1 : Math.min(y, 260) - Math.abs(d - far) * 0.09 - Math.abs(Math.atan2(Math.sin(w - this.yaw), Math.cos(w - this.yaw))) * 40;
      if (score <= best) continue;
      best = score;
      f.goal.set(x, y, z);
    }
  }

  /** Height of a boss's chest when it stands, wades or rests at a point. */
  private stand(f: Foe, x: number, z: number): number {
    const { home } = f.lev!.spec;
    const size = f.lev!.spec.size;
    const y = groundHeight(x, z);
    // In deep water they show from the waist up.
    return Math.max(46 * size, y + (home === "mountain" || f.kind === "titan" ? 126 : 62) * size) + (y < 0 ? this.world.seaHeight(x, z, this.time) * 0.85 + Math.sin(f.t * 0.8) * 3 : Math.sin(f.t * 0.8) * 1.5);
  }

  private dropFoe(f: Foe): void {
    this.scene.remove(f.root);
    f.lev?.dispose();
    for (const fl of f.craft?.flames ?? []) (fl.material as THREE.Material).dispose();
  }

  private steer(f: Foe, want: V3, rate: number, dt: number): void {
    const ang = f.dir.angleTo(want);
    if (ang < 1e-4) return;
    const side = f.dir.x * want.z - f.dir.z * want.x;
    if (ang > 3) want.x += 0.1;
    f.dir.lerp(want, Math.min(1, (rate * dt) / ang)).normalize();
    f.roll += (clamp(-Math.sign(side) * Math.min(1, ang * 1.8), -1, 1) * 1.15 - f.roll) * Math.min(1, dt * 3);
  }

  private updateFoes(dt: number): void {
    let attackers = 0;
    for (const f of [...this.foes]) {
      f.t += dt;
      f.flash = Math.max(0, f.flash - dt * 6);
      f.modeT -= dt;
      f.fireT -= dt;
      const to = this.a.subVectors(this.pos, f.pos);
      const dist = to.length();
      if (f.lev && f.boss) {
        this.updateBeast(f, dt, dist);
        continue;
      }
      if (f.kind === "serpent") {
        this.updateSerpent(f, dt, dist);
        continue;
      }
      if (f.kind === "razorfin") {
        this.updateRazorfin(f, dt, dist);
        continue;
      }
      if (f.attack) attackers += 1;
      if (f.modeT <= 0 || (f.attack && dist < 130)) {
        // Alternate between runs at the player and flights through the player's view.
        f.attack = !f.attack && attackers <= 2 + Math.floor(this.level / 3);
        f.modeT = f.attack ? rand(4, 8) : rand(4, 7);
        this.b.set(rand(-1, 1), 0, rand(-1, 1)).normalize();
        f.goal.copy(this.b).multiplyScalar(260).setY(rand(-40, 90));
      }
      if (f.attack) this.c.copy(this.vel).multiplyScalar(dist / 600).add(this.pos).sub(f.pos);
      else this.c.copy(this.pos).addScaledVector(this.fwd, 620).add(f.goal).sub(f.pos);
      // Come back around if left far behind.
      if (dist > 2400) {
        f.pos.copy(this.pos).addScaledVector(this.fwd, 1250).add(f.goal);
        f.pos.y = clamp(f.pos.y, Math.max(0, groundHeight(f.pos.x, f.pos.z)) + 80, CEILING);
      }
      const floor = Math.max(0, groundHeight(f.pos.x + f.dir.x * 160, f.pos.z + f.dir.z * 160)) + 45 + f.r;
      if (f.pos.y < floor) this.c.normalize().setY(0.9);
      this.steer(f, this.c.normalize(), f.turn, dt);
      f.pos.addScaledVector(f.dir, f.speed * dt);
      f.pos.y = Math.max(f.pos.y, Math.max(0, groundHeight(f.pos.x, f.pos.z)) + 14 + f.r * 0.5);

      f.root.position.copy(f.pos);
      if (f.lev) {
        this.e.set(-Math.asin(clamp(f.dir.y, -1, 1)), Math.atan2(f.dir.x, f.dir.z), -f.roll);
        f.lev.air = 1;
        f.lev.mouth += ((f.fireT < 0.5 || dist < 260 ? 1 : 0.15) - f.lev.mouth) * Math.min(1, dt * 7);
        f.lev.update(f.t, 0.2, f.flash);
      } else {
        this.e.set(Math.asin(clamp(f.dir.y, -1, 1)), Math.atan2(-f.dir.x, -f.dir.z), f.roll);
        this.flames(f.craft!, 1.1);
      }
      f.root.quaternion.setFromEuler(this.e);

      const seen = this.facing(f.pos) > -0.1;
      const aimed = this.b.copy(to).divideScalar(dist).dot(f.dir) > 0.86;
      if (f.fireT <= 0 && seen && aimed && dist < 950 && dist > 110 && this.stage !== "clear") {
        const s = f.boss ? { gap: 1.5, burst: 9 } : f.lev ? { gap: 3.2, burst: 1 } : CHOIR_SPECS[f.kind as ChoirType];
        this.foeFire(f.pos, 330, f.boss ? 0.045 : 0.03 + 0.03 * Math.random());
        f.burst += 1;
        if (f.burst >= s.burst) {
          f.burst = 0;
          f.fireT = s.gap * rand(0.8, 1.25) * Math.max(0.55, 1 - this.level * 0.03);
        } else f.fireT = 0.13;
      }
      if (!f.lev && f.hp < f.maxHp * 0.45 && Math.random() < dt * 26) this.fx.add(PUFF.smoke, f.pos.x, f.pos.y, f.pos.z, 0, 4, 0, 1.6, 6, "#2c2f38");
      if (dist < f.r + 9 && this.alive) {
        this.damage(f, 14, f.pos);
        this.hitPlayer();
      }
    }
  }

  /** Serpents race along under the surface ahead of the player and leap out to bite and spit. */
  private updateSerpent(f: Foe, dt: number, dist: number): void {
    const lev = f.lev!;
    if (f.modeT <= 0 || dist > 2300) {
      f.modeT = rand(2.5, 4.5);
      for (let i = 0; i < 12; i += 1) {
        const w = this.yaw + rand(-0.5, 0.5);
        const d = this.afloat ? rand(170, 420) : rand(380, 900);
        f.goal.set(this.pos.x - Math.sin(w) * d, 0, this.pos.z - Math.cos(w) * d);
        if (groundHeight(f.goal.x, f.goal.z) < -14) break;
      }
      // It never crosses land: far behind, it simply shows up again ahead.
      if (dist > 2300) f.pos.set(f.goal.x, -30, f.goal.z);
    }
    this.c.subVectors(f.goal, f.pos).setY(0);
    if (this.c.lengthSq() > 1) {
      this.b.copy(f.dir).setY(0).normalize();
      this.b.lerp(this.c.normalize(), Math.min(1, dt * f.turn)).normalize();
    }
    const wet = groundHeight(f.pos.x + this.b.x * 70, f.pos.z + this.b.z * 70) < -8;
    if (!wet) f.modeT = 0;
    const was = f.pos.y;
    const from = this.c.copy(f.pos);
    if (wet) f.pos.addScaledVector(this.b, f.speed * dt);
    else this.b.applyAxisAngle(this.spot.set(0, 1, 0), dt * 2.4);
    // Higher leaps when the player flies high, up to what a serpent can do.
    const top = clamp(this.pos.y * 0.9, this.afloat ? 44 : 60, 190);
    const arc = Math.sin(f.t * 1.25);
    f.pos.y = arc > 0 ? arc * top - 12 : arc * 26 - 12;
    f.dir.subVectors(f.pos, from);
    if (f.dir.lengthSq() < 1e-6) f.dir.copy(this.b);
    f.dir.normalize();
    if (was < 0 !== f.pos.y < 0) {
      this.surf.splash(f.pos.x, f.pos.z, this.time, 24, this.b.x * 40, this.b.z * 40);
      this.sound("splash", f.pos, 0.9);
    }
    // Water streams off its back.
    if (f.pos.y > 0) for (let i = 0; i < 3; i += 1) if (Math.random() < dt * 45) this.fx.add(PUFF.spray, f.pos.x - f.dir.x * rand(5, 45), f.pos.y - f.dir.y * 24 - 7, f.pos.z - f.dir.z * rand(5, 45), f.dir.x * 60 + rand(-4, 4), rand(-6, 2), f.dir.z * 60 + rand(-4, 4), rand(0.8, 1.5), rand(1.6, 3.6), "#ffffff");
    if (f.pos.y > -16 && f.pos.y < 3) this.surf.cut(dt, this.time, f.pos.x, f.pos.z, this.b.x * 60, this.b.z * 60, 15);
    lev.mouth = 1;
    lev.update(f.t, 0, f.flash);
    lev.slither(f.pos, f.dir);
    if (f.fireT <= 0 && arc > 0.55 && dist < 950 && this.stage !== "clear" && this.facing(f.pos) > -0.1) {
      const at = lev.muzzle(new V3());
      for (let i = -1; i <= 1; i += 1) this.foeShots.push({ p: at.clone(), v: this.leadDir(at, 250, new V3()).applyAxisAngle(this.b.set(0, 1, 0), i * 0.06).multiplyScalar(250), life: 5, dmg: 1, size: this.afloat ? 2.05 : 2.6 });
      this.sound("enemyShoot", at, 0.8);
      f.fireT = rand(3, 4.5);
    }
    if (dist < f.r + 9 && this.alive) {
      this.damage(f, 14, f.pos);
      this.hitPlayer();
    }
  }

  /** Razorfins circle the boat with the fin out of the water, then charge and leap over it with open jaws. */
  private updateRazorfin(f: Foe, dt: number, dist: number): void {
    const lev = f.lev!;
    const sea = (x: number, z: number): number => this.world.seaHeight(x, z, this.time);
    const deep = (x: number, z: number): boolean => groundHeight(x, z) < -9;
    if (dist > 1500) {
      // Far behind, it simply shows up again ahead.
      for (let i = 0; i < 12; i += 1) {
        const w = this.yaw + rand(-0.8, 0.8);
        f.pos.set(this.pos.x - Math.sin(w) * 420, -9, this.pos.z - Math.cos(w) * 420);
        if (deep(f.pos.x, f.pos.z)) break;
      }
      f.jump = undefined;
      f.attack = false;
    }
    if (f.jump !== undefined) {
      f.jump -= 40 * dt;
      f.pos.addScaledVector(f.dir, f.speed * dt);
      f.pos.y += f.jump * dt;
      lev.mouth += ((dist < 90 ? 1 : 0.5) - lev.mouth) * Math.min(1, dt * 9);
      if (Math.random() < dt * 60) this.fx.add(PUFF.spray, f.pos.x - f.dir.x * rand(0, 18), f.pos.y - 4, f.pos.z - f.dir.z * rand(0, 18), f.dir.x * f.speed * 0.7, f.jump * 0.3, f.dir.z * f.speed * 0.7, rand(0.7, 1.2), rand(1.2, 2.6), "#ffffff");
      if (f.jump < 0 && f.pos.y < sea(f.pos.x, f.pos.z) - 1) {
        f.jump = undefined;
        f.attack = false;
        f.modeT = rand(3.5, 6);
        this.surf.splash(f.pos.x, f.pos.z, this.time, 22, f.dir.x * 40, f.dir.z * 40);
        this.sound("splash", f.pos, 0.8);
      }
    } else {
      if (f.modeT <= 0) {
        f.attack = !f.attack && dist < 420;
        f.modeT = f.attack ? 5 : rand(3, 5);
        this.b.set(rand(-1, 1), 0, rand(-1, 0.3)).normalize();
        f.goal.copy(this.b).multiplyScalar(rand(80, 140));
      }
      const t = clamp(dist / 130, 0, 1.4);
      if (f.attack) this.c.copy(this.vel).multiplyScalar(t).add(this.pos);
      else this.c.copy(f.goal).applyAxisAngle(this.b.set(0, 1, 0), this.yaw + Math.sin(f.t * 0.4) * 0.8).add(this.pos).addScaledVector(this.vel, 0.8);
      this.c.sub(f.pos).setY(0);
      const far = this.c.length();
      const was = Math.atan2(f.dir.x, f.dir.z);
      this.b.copy(f.dir).setY(0).normalize().lerp(this.c.divideScalar(Math.max(1, far)), Math.min(1, dt * (f.attack ? 3 : 2))).normalize();
      // It never swims ashore.
      if (!deep(f.pos.x + this.b.x * 60, f.pos.z + this.b.z * 60)) this.b.applyAxisAngle(this.spot.set(0, 1, 0), dt * 5);
      f.dir.copy(this.b);
      const turned = Math.atan2(f.dir.x, f.dir.z) - was;
      f.roll += (clamp(-Math.atan2(Math.sin(turned), Math.cos(turned)) / Math.max(dt, 0.001) * 0.35, -0.7, 0.7) - f.roll) * Math.min(1, dt * 4);
      const pace = f.attack ? 125 : clamp(this.speed * 0.8 + far * 0.35, 40, 150);
      f.speed += (pace - f.speed) * Math.min(1, dt * 2);
      if (deep(f.pos.x + f.dir.x * 24, f.pos.z + f.dir.z * 24)) f.pos.addScaledVector(f.dir, f.speed * dt);
      const want = sea(f.pos.x, f.pos.z) - (f.attack ? 5.4 : 6.8);
      f.pos.y += (want - f.pos.y) * Math.min(1, dt * 5);
      lev.mouth += ((f.attack ? 0.35 : 0) - lev.mouth) * Math.min(1, dt * 4);
      this.surf.cut(dt, this.time, f.pos.x + f.dir.x * 3, f.pos.z + f.dir.z * 3, f.dir.x * f.speed, f.dir.z * f.speed, 11);
      if (f.attack && dist < 105 && dist > 40) {
        // The leap: aimed at where the boat will be.
        f.jump = 27;
        f.speed = clamp(dist * 1.15 + this.speed * 0.4, 70, 150);
        this.surf.splash(f.pos.x, f.pos.z, this.time, 18, f.dir.x * 50, f.dir.z * 50);
        this.sound("splash", f.pos, 1.1);
        this.sound("roar", f.pos, 1.5);
      }
    }
    f.root.position.copy(f.pos);
    this.e.set(f.jump === undefined ? 0 : -Math.atan2(f.jump, f.speed), Math.atan2(f.dir.x, f.dir.z), f.roll);
    f.root.quaternion.slerp(this.q.setFromEuler(this.e), 1 - Math.exp(-dt * 9));
    lev.update(f.t, f.attack ? 0.8 : 0, f.flash);
    if (dist < f.r + 3 && this.alive && this.invuln <= 0) {
      this.damage(f, 8, f.pos);
      this.hitPlayer();
    }
  }

  private updateBeast(f: Foe, dt: number, dist: number): void {
    const rage = 1 - f.hp / f.maxHp;
    const lev = f.lev!;
    const { home, size } = lev.spec;
    const roar = f.t < 3 || f.fireT < 0.45 || f.burst > 0;
    lev.mouth += ((roar ? 1 : 0.12) - lev.mouth) * Math.min(1, dt * 6);
    let yaw = Math.atan2(this.pos.x - f.pos.x, this.pos.z - f.pos.z);
    if (home === "sky") {
      // Circles ahead of the player; every third move is a dive straight at the jet.
      if (f.modeT <= 0 || dist > 1500) {
        f.burst = 0;
        f.attack = !f.attack && f.t > 6 && Math.random() < 0.55 + rage * 0.3;
        f.modeT = f.attack ? 2.8 : rand(4, 6.5);
        this.station(f, 640);
      }
      if (f.attack) f.goal.copy(this.pos).addScaledVector(this.vel, 0.5);
      this.c.subVectors(f.goal, f.pos);
      const far = this.c.length();
      f.dir.lerp(this.c.divideScalar(Math.max(1, far)), Math.min(1, dt * 2.2)).normalize();
      f.speed += ((dist > 1500 ? 420 : f.attack ? 250 + rage * 60 : clamp(far, 40, 170)) - f.speed) * Math.min(1, dt * 2);
      f.pos.addScaledVector(f.dir, f.speed * dt);
      f.pos.y = Math.max(f.pos.y, Math.max(0, groundHeight(f.pos.x, f.pos.z)) + 70 * size);
      f.roll += (clamp(Math.sin(f.t * 0.7) * 0.25, -0.3, 0.3) - f.roll) * Math.min(1, dt * 2);
      f.root.rotation.z = f.roll;
    } else if (home === "mountain") {
      if (f.jump === undefined && (f.modeT <= 0 || dist > 1900)) {
        f.modeT = rand(11, 16) - rage * 4;
        this.station(f, 800);
        if (f.t > 4 && f.goal.distanceTo(f.pos) > 140) {
          f.from = f.pos.clone();
          f.jump = 0;
          this.sound("roar", f.pos, 1.1);
        }
      }
      if (f.jump !== undefined && f.from) {
        // A leap from one mountain to the next.
        f.jump = Math.min(1, f.jump + dt / 2.3);
        const k = f.jump;
        const y1 = this.stand(f, f.goal.x, f.goal.z);
        f.pos.set(f.from.x + (f.goal.x - f.from.x) * k, f.from.y + (y1 - f.from.y) * k + Math.sin(Math.PI * k) * (120 + f.from.distanceTo(f.goal) * 0.22), f.from.z + (f.goal.z - f.from.z) * k);
        yaw = Math.atan2(f.goal.x - f.from.x, f.goal.z - f.from.z);
        if (k >= 1) {
          f.jump = undefined;
          this.eruption(this.a.set(f.pos.x, Math.max(0, groundHeight(f.pos.x, f.pos.z)), f.pos.z), f.r);
          this.sound("bigExplode", f.pos, 0.6);
          this.shake = Math.max(this.shake, clamp(1.4 - dist / 900, 0.1, 1.1));
          f.fireT = Math.min(f.fireT, 0.5);
        }
      } else f.pos.y += (this.stand(f, f.pos.x, f.pos.z) - f.pos.y) * Math.min(1, dt * 3);
    } else {
      // Keeps station in front of the pilot's course, so every pass gives a clean shot.
      if (f.modeT <= 0 || dist > 1500) {
        f.modeT = rand(5, 8);
        this.station(f, this.afloat ? 420 : 850);
      }
      const speed = dist > 1500 ? 330 : 60 + rage * 50;
      this.c.subVectors(f.goal, f.pos).setY(0);
      const moving = this.c.length() > 30;
      if (moving) f.pos.addScaledVector(this.c.normalize(), speed * dt);
      f.pos.y += (this.stand(f, f.pos.x, f.pos.z) - f.pos.y) * Math.min(1, dt * 0.9);
      if (groundHeight(f.pos.x, f.pos.z) < 0) {
        // Surf breaks around its body, and it leans with the waves it stands in.
        this.surf.ruffle(f.pos.x, f.pos.z, this.time, 34 * size, dt * (moving ? 44 : 20));
        if (moving) this.surf.cut(dt, this.time, f.pos.x + this.c.x * 26 * size, f.pos.z + this.c.z * 26 * size, this.c.x * speed, this.c.z * speed, 30 * size);
        const s = 26 * size;
        const tilt = (dx: number, dz: number): number => (this.world.seaHeight(f.pos.x + dx, f.pos.z + dz, this.time) - this.world.seaHeight(f.pos.x - dx, f.pos.z - dz, this.time)) / (2 * s);
        f.root.rotation.z += (clamp(tilt(s, 0), -0.2, 0.2) - f.root.rotation.z) * Math.min(1, dt * 1.6);
        f.root.rotation.x += (clamp(-tilt(0, s), -0.2, 0.2) - f.root.rotation.x) * Math.min(1, dt * 1.6);
      }
    }
    f.root.position.copy(f.pos);
    f.root.rotation.y += Math.atan2(Math.sin(yaw - f.root.rotation.y), Math.cos(yaw - f.root.rotation.y)) * Math.min(1, dt * (f.attack && home === "sky" ? 3 : 1.6));
    lev.update(f.t, rage, f.flash);
    if (dist < f.r + 6 && this.alive) this.hitPlayer();
    if (f.fireT > 0 || f.t < 3 || dist > 1500 || this.stage !== "boss") return;
    const eye = f.lev!.muzzle(new V3());
    const act = actForSector(this.level);
    // Early bosses leave longer gaps between attacks.
    const calm = Math.max(1, 1.7 - this.level * 0.15);
    const move = f.pattern % 4;
    // In a street it stands much nearer: slower shots leave a rider the same time to swerve.
    const slow = this.riding ? 0.42 : 1;
    const ball = this.riding ? 2.2 : 3.4;
    if (move === 3) {
      // Lumps of acid or rock in a high arc, or a call for the swarm.
      const bats = this.foes.filter((x) => x.kind === "bat").length;
      if ((f.kind === "nightfang" || f.kind === "titan") && bats < 2) this.brood(eye);
      else {
        const n = 4 + act;
        const g = 95;
        const t = Math.max(1.4, dist / 300);
        for (let i = 0; i < n; i += 1) {
          const to = this.b.copy(this.pos).addScaledVector(this.vel, t).add(this.c.set(rand(-70, 70), rand(-25, 25), rand(-70, 70)).multiplyScalar(slow));
          this.foeShots.push({ p: eye.clone(), v: new V3((to.x - eye.x) / t, (to.y - eye.y) / t + 0.5 * g * t, (to.z - eye.z) / t), life: t + 2, dmg: 1, size: 4.6, g });
        }
      }
      f.fireT = (2 - rage * 0.6) * calm;
    } else if (move === 0) {
      // Fan of orbs across the flight path.
      const n = 7 + act * 2;
      const dir = this.leadDir(eye, 250 * slow, new V3());
      for (let i = 0; i < n; i += 1) {
        const v = dir.clone().applyAxisAngle(this.b.set(0, 1, 0), (i - (n - 1) / 2) * 0.075);
        this.foeShots.push({ p: eye.clone(), v: v.multiplyScalar(250 * slow), life: 6, dmg: 1, size: ball });
      }
      f.fireT = (1.7 - rage * 0.6) * calm;
    } else if (move === 1) {
      // A ring that opens like a flower.
      const n = 14 + act * 3;
      const dir = this.leadDir(eye, 210 * slow, new V3());
      const side = new V3().crossVectors(dir, this.b.set(0, 1, 0)).normalize();
      const up = new V3().crossVectors(side, dir);
      for (let i = 0; i < n; i += 1) {
        const w = (i / n) * 6.283;
        const v = dir.clone().addScaledVector(side, Math.cos(w) * 0.2).addScaledVector(up, Math.sin(w) * 0.2);
        this.foeShots.push({ p: eye.clone(), v: v.multiplyScalar(210 * slow), life: 7, dmg: 1, size: ball });
      }
      f.fireT = (2 - rage * 0.6) * calm;
    } else {
      this.foeFire(eye, 360 * slow, 0.02);
      f.burst += 1;
      f.fireT = 0.14;
      if (f.burst < 8 + act * 2) return;
      f.burst = 0;
      f.fireT = (1.6 - rage * 0.5) * calm;
    }
    f.pattern += 1;
    this.sound("enemyShoot", eye, 0.7);
  }

  /** Two bats fly out of a boss. They don't count towards the sector. */
  private brood(at: V3): void {
    for (const s of [-1, 1]) {
      const spec = MONSTERS.bat;
      const lev = new Monster("bat", this.lair.get("bat"), this.noise, this.world.shared);
      this.scene.add(lev.root);
      const hp = 5 + this.level;
      this.foes.push({
        kind: "bat", boss: false, root: lev.root, craft: null, lev, pos: at.clone().add(this.c.set(s * 40, 20, 0)), dir: new V3(s, 0.4, 0).normalize(), speed: 150, turn: 1.1, roll: 0, goal: new V3(), attack: true, modeT: 5, fireT: 2.5, burst: 0,
        hp, maxHp: hp, r: spec.r * spec.size, score: 120, name: spec.name, model: spec.model, flash: 0, t: rand(0, 9), pattern: 0,
      });
    }
  }

  /** Direction that would meet the player if the player holds course. */
  private leadDir(from: V3, speed: number, out: V3): V3 {
    const t = from.distanceTo(this.pos) / (speed + 60);
    return out.copy(this.pos).addScaledVector(this.vel, t).sub(from).normalize();
  }

  private foeFire(from: V3, speed: number, spread: number): void {
    const v = this.leadDir(from, speed, new V3());
    if (this.ghost > 0) spread += 0.16;
    v.x += rand(-spread, spread);
    v.y += rand(-spread, spread);
    v.z += rand(-spread, spread);
    this.foeShots.push({ p: from.clone().addScaledVector(v, speed < 200 ? 2.5 : 14), v: v.normalize().multiplyScalar(speed), life: 3.6, dmg: 1, size: 1.5 });
    this.sound("enemyShoot", from, 1);
  }

  private damage(f: Foe, dmg: number, at: V3): void {
    if (f.hp <= 0) return;
    f.hp -= dmg * (this.overdrive > 0 ? 1.5 : 1);
    f.flash = Math.min(1, f.flash + 0.25);
    this.fx.add(PUFF.glow, at.x, at.y, at.z, 0, 0, 0, 0.12, 7, "#ffd9a0");
    for (let i = 0; i < 3; i += 1) this.fx.add(PUFF.spark, at.x, at.y, at.z, rand(-60, 60), rand(-60, 60), rand(-60, 60), 0.35, 0.5, "#ffd76a");
    if (f.hp <= 0) this.kill(f);
  }

  private kill(f: Foe): void {
    const i = this.foes.indexOf(f);
    if (i < 0) return;
    this.foes.splice(i, 1);
    if (this.lock === f) this.lock = null;
    const gain = Math.round(f.score * this.chain);
    this.addScore(gain);
    this.totalKills += 1;
    this.chainCount += 1;
    this.chainT = 9;
    const before = this.chain;
    this.chain = Math.min(6, 1 + Math.floor(this.chainCount / 4));
    if (this.chain > before) {
      this.float(`${["", "", "DOUBLE KILL", "RAMPAGE", "MASSACRE", "UNSTOPPABLE", "SKY REAPER"][this.chain]} ×${this.chain}`, "#b8ff5c", 20);
      this.sfx.play("sting", 0.85 + this.chain * 0.08);
    }
    this.float(`+${gain}`, this.chain > 1 ? "#b8ff5c" : "#ffffff", f.boss ? 30 : 17, f.pos);
    // Jets fall burning, as long as there are not too many of them in the air already.
    const falls = f.craft !== null && !f.boss && this.falls.count < (detail.phone ? 2 : 3) && this.phase === "playing";
    if (!falls) this.dropFoe(f);
    if (!f.boss) {
      this.kills += 1;
      const size = f.kind === "bastion" ? 26 : 16;
      const drift = new V3().copy(f.dir).multiplyScalar(f.speed);
      this.boom(f.pos, size, "#ff6a3c", drift);
      this.sound("explode", f.pos, 1);
      if (falls) {
        this.falls.add(f.root, drift, 4, (at) => {
          this.boom(at.clone(), size * 1.3, "#ff8a4a");
          this.sound("explode", at, 0.75);
        }, () => this.dropFoe(f));
      }
      this.shake = Math.max(this.shake, clamp(1 - f.pos.distanceTo(this.pos) / 500, 0.1, 0.6));
      this.gainXp(f.score / 10);
      if (Math.random() < 0.3) this.addPickup(this.usefulPickup(), f.pos, false);
      return;
    }
    // Boss down: a chain of blasts, a full spread of salvage and a promotion.
    this.bossKills += 1;
    for (let k = 0; k < 7; k += 1) this.boom(this.a.copy(f.pos).add(this.b.set(rand(-50, 50), rand(-60, 60), rand(-50, 50))), rand(30, 70), "#ffb45c");
    this.world.flash = 1;
    this.shake = 1.8;
    this.sfx.play("bigExplode");
    for (const x of [...this.foes]) if (!x.boss) this.damage(x, 1e6, x.pos);
    this.foeShots = [];
    const relics: PickupType[] = ["overdrive", "ghost", "magnet"];
    for (const t of ["power", "missile", "laser", "repair", "aegis", relics[Math.floor(Math.random() * 3)]] as PickupType[]) {
      this.addPickup(t, this.a.copy(f.pos).add(this.b.set(rand(-60, 60), rand(-30, 60), rand(-60, 60))), true);
    }
    this.gainXp(300);
    this.rank += 1;
    this.maxHull = Math.min(6 + this.meta.lv.hull, Math.max(this.maxHull, this.maxHull + (this.rank % 2)));
    this.hull = Math.min(this.maxHull, this.hull + 2);
    this.banner = { title: `RANK ${roman(this.rank)}`, sub: `${f.name} DOWN`, t: 0, life: 2.8, color: "#ffd76a" };
    this.gold = 1;
    this.sfx.play("levelUp");
    this.stage = "clear";
    this.stageT = 0;
    if (f.kind === "cantor" && !this.endingShown) {
      this.endingShown = true;
      this.calmInput();
      this.callbacks.onEnding?.({ buoys: this.jammers, secret: this.jammers >= 6 });
      this.setPhase("ending");
    }
  }

  /* -------------------------------- Pickups ------------------------------- */

  private usefulPickup(): PickupType {
    const list: PickupType[] = ["overdrive", "magnet", "ghost", "aegis"];
    if (this.hull < this.maxHull) list.push("repair", "repair", "repair");
    if (this.weapon < MAX_MARK) list.push("power", "power", "power");
    if (this.missileTier < MAX_MARK) list.push("missile", "missile");
    if (this.laserLv < MAX_LASER) list.push("laser", "laser");
    return list[Math.floor(Math.random() * list.length)];
  }

  private addPickup(type: PickupType, at: V3, homing: boolean): void {
    let mat = this.pickupMats.get(type);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(PICKUP_LOOK[type].color).multiplyScalar(2.4), fog: false });
      this.pickupMats.set(type, mat);
    }
    const mesh = new THREE.Mesh(this.pickupGeo, mat);
    mesh.position.copy(at);
    this.scene.add(mesh);
    this.pickups.push({ type, mesh, life: 22, homing });
  }

  private dropPickup(p: Pickup): void {
    this.scene.remove(p.mesh);
  }

  private updatePickups(dt: number): void {
    for (let i = this.pickups.length - 1; i >= 0; i -= 1) {
      const p = this.pickups[i];
      p.life -= dt;
      p.mesh.rotation.y += dt * 2.4;
      const to = this.a.subVectors(this.pos, p.mesh.position);
      const d = to.length();
      const range = this.magnet > 0 ? 2500 : 420;
      if (this.alive && (p.homing || d < range)) p.mesh.position.addScaledVector(to, Math.min(1, ((this.speed + 190) * dt) / Math.max(1, d)));
      if (p.life <= 0) {
        this.dropPickup(p);
        this.pickups.splice(i, 1);
      } else if (this.alive && d < 26) {
        this.dropPickup(p);
        this.pickups.splice(i, 1);
        this.collect(p.type);
      }
    }
  }

  private collect(type: PickupType): void {
    const relic = 1 + this.meta.lv.relic * 0.25;
    let label = "+400";
    if (type === "power" && this.weapon < MAX_MARK) label = `CANNONS MK ${roman((this.weapon += 1))}`;
    else if (type === "missile" && this.missileTier < MAX_MARK) label = `MISSILES TIER ${roman((this.missileTier += 1))}`;
    else if (type === "laser" && this.laserLv < MAX_LASER) label = `POWER MISSILE LV ${roman((this.laserLv += 1))}`;
    else if (type === "repair" && this.hull < this.maxHull) {
      this.hull += 1;
      label = "HULL +1";
    } else if (type === "overdrive") {
      this.overdrive = 12 * relic;
      label = "OVERDRIVE";
    } else if (type === "ghost") {
      this.ghost = 10 * relic;
      label = "GHOST";
    } else if (type === "magnet") {
      this.magnet = 14 * relic;
      label = "MAGNET";
    } else if (type === "aegis") {
      this.invuln = Math.max(this.invuln, 7);
      label = "AEGIS 7s";
    } else this.addScore(400);
    this.float(label, PICKUP_LOOK[type].color, 18);
    this.sfx.play(type === "aegis" || type === "ghost" ? "shield" : "powerup");
    this.hud(true);
  }

  /* --------------------------------- Buoys -------------------------------- */

  private addBuoy(relay: boolean): void {
    const root = new THREE.Group();
    root.add(new THREE.Mesh(this.buoyGeo, this.buoyMat));
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(3.4, 12, 10), new THREE.MeshBasicMaterial({ color: relay ? new THREE.Color(6, 4, 1) : new THREE.Color(7, 0.8, 1.6) }));
    lamp.position.y = 28;
    root.add(lamp);
    const b: Buoy = { root, lamp, relay, hp: relay ? 14 : 18, maxHp: relay ? 14 : 18 };
    this.placeBuoy(b);
    this.scene.add(root);
    this.buoys.push(b);
  }

  private placeBuoy(b: Buoy): void {
    // Prefer open water, a little off the current course.
    for (let i = 0; i < 24; i += 1) {
      const w = this.yaw + rand(-0.5, 0.5);
      const d = this.afloat ? rand(520, 900) : rand(1200, 1900);
      const x = this.pos.x - Math.sin(w) * d;
      const z = this.pos.z - Math.cos(w) * d;
      const h = groundHeight(x, z);
      b.root.position.set(x, Math.max(-1, h - 1), z);
      b.root.userData.afloat = h < -5;
      if (h < -5) return;
    }
  }

  private dropBuoy(b: Buoy): void {
    this.scene.remove(b.root);
    b.lamp.geometry.dispose();
    (b.lamp.material as THREE.Material).dispose();
  }

  private hitBuoy(b: Buoy, dmg: number): void {
    b.hp -= dmg;
    if (b.hp > 0) return;
    const i = this.buoys.indexOf(b);
    if (i < 0) return;
    this.buoys.splice(i, 1);
    const at = b.root.position.clone().setY(b.root.position.y + 16);
    this.boom(at, 24, b.relay ? "#ffb648" : "#ff5a7a");
    this.sound("explode", at, 0.8);
    this.dropBuoy(b);
    this.gainXp(15);
    if (b.relay) {
      this.addScore(400);
      this.float("+400 RELAY SILENCED", "#ffb648", 17);
      this.say("VESPER-2 — —if anybody's up there, don't climb into the white. It's listening to how you bank—", 7.2);
      return;
    }
    this.jammers += 1;
    this.addScore(250);
    this.float(`JAMMER ${this.jammers}/6 SILENCED`, "#ff8aa5", 17);
    if (this.jammers === 1) this.say("LANTERN — Static spike silenced. There are five more spliced into this sea, Four. Hunt them all and the deck itself may burn.", 7.2);
    if (this.jammers === 6) this.say("VESPER-2 — That's the last jammer, Four. When the storm lifts… look at Oakhaven. Really look.", 7.6);
  }

  /* -------------------------------- Weapons ------------------------------- */

  /** Cosine between the nose and a point. */
  private facing(p: V3): number {
    const dx = p.x - this.pos.x;
    const dy = p.y - this.pos.y;
    const dz = p.z - this.pos.z;
    return (dx * this.fwd.x + dy * this.fwd.y + dz * this.fwd.z) / Math.max(1, Math.hypot(dx, dy, dz));
  }

  /** Fills `eye` and `ray` with where the pilot points: along the nose, or through the mouse cursor. */
  private sight(): void {
    if (!this.mouse.on || this.chase) {
      this.eye.copy(this.pos);
      this.ray.copy(this.fwd);
      return;
    }
    this.eye.copy(this.camera.position);
    this.ray.set((this.mouse.x / this.W) * 2 - 1, 1 - (this.mouse.y / this.H) * 2, 0.5).unproject(this.camera).sub(this.eye).normalize();
  }

  /** Cosine between the pilot's line of sight and a point. Call `sight()` first. */
  private onSight(p: V3): number {
    return this.spot.subVectors(p, this.eye).normalize().dot(this.ray);
  }

  /** Where a shot of speed `s` fired now meets a target that keeps its course. */
  private lead(from: V3, f: Foe, s: number, out: V3): V3 {
    out.copy(f.pos);
    if (f.lev && (f.boss || f.kind === "serpent")) return out;
    const { x, y, z } = this.spot.subVectors(f.pos, from);
    const dot = (x * f.dir.x + y * f.dir.y + z * f.dir.z) * f.speed;
    const k = s * s - f.speed * f.speed;
    const t = k > 1 ? (dot + Math.sqrt(dot * dot + k * (x * x + y * y + z * z))) / k : 0;
    return out.addScaledVector(f.dir, f.speed * Math.min(t, 3));
  }

  /** Aim direction from the jet. A target close to the sight pulls the guns onto its lead point. */
  private aim(out: V3): V3 {
    if (this.battle) return this.battleAim(this.battle, out);
    this.sight();
    let best = this.mouse.on ? 0.992 : 0.982;
    let foe: Foe | null = null;
    let buoy: Buoy | null = null;
    const near = (p: V3, r: number): boolean => {
      const d = p.distanceTo(this.pos);
      if (d > LOCK_RANGE) return false;
      const cos = this.onSight(p) + Math.min(0.03, (r / Math.max(1, d)) * 0.05);
      if (cos <= best) return false;
      best = cos;
      return true;
    };
    for (const f of this.foes) if (near(f.pos, f.r)) foe = f;
    for (const b of this.buoys) if (near(this.c.copy(b.root.position).setY(b.root.position.y + 14), 14)) buoy = b;
    if (buoy) out.copy(buoy.root.position).setY(buoy.root.position.y + 14);
    else if (foe) this.lead(this.pos, foe, 950 + this.speed, out);
    else out.copy(this.eye).addScaledVector(this.ray, 900);
    out.sub(this.pos);
    this.aimDist = Math.max(60, out.length());
    out.divideScalar(this.aimDist);
    const off = out.angleTo(this.fwd);
    const reach = this.low ? TURRET : GIMBAL;
    return off > reach ? out.lerp(this.fwd, 1 - reach / off).normalize() : out;
  }

  /** Right mouse button: locks the enemy nearest the cursor and stays on it. On empty sky it lets go. */
  private pick(): void {
    if (!this.alive || this.chase) return;
    this.sight();
    let best = 0.965;
    let hit: Foe | null = null;
    for (const f of this.foes) {
      const v = !f.hidden && f.pos.distanceTo(this.pos) < LOCK_RANGE * 1.4 ? this.onSight(f.pos) : -1;
      if (v > best) {
        best = v;
        hit = f;
      }
    }
    this.pinned = hit;
    if (!hit) return;
    if (this.lock !== hit || this.lockT < LOCK_TIME) this.sfx.play("lockon");
    this.lock = hit;
    this.lockT = LOCK_TIME;
    this.lockLost = 0;
  }

  private updateLock(dt: number): void {
    this.sight();
    if (this.pinned && (this.pinned.hp <= 0 || this.pinned.hidden || this.pinned.pos.distanceTo(this.pos) > LOCK_RANGE * 1.4)) this.pinned = null;
    let best = this.pinned;
    if (!best) {
      let top = this.mouse.on ? 0.93 : 0.87;
      for (const f of this.foes) {
        const d = f.pos.distanceTo(this.pos);
        if (d > LOCK_RANGE || f.hidden) continue;
        const v = this.onSight(f.pos) + (f === this.lock ? 0.012 : 0) - d / 45000;
        if (v > top) {
          top = v;
          best = f;
        }
      }
    }
    // A target that slips out of the sight for a moment keeps its lock.
    const old = this.lock;
    if (!best && old && old.hp > 0 && !old.hidden && this.lockLost < 0.9 && this.facing(old.pos) > 0.3) {
      this.lockLost += dt;
      best = old;
    } else this.lockLost = 0;
    if (best !== this.lock) {
      this.lock = best;
      this.lockT = 0;
    }
    if (!this.lock) return;
    const was = this.lockT;
    this.lockT += dt;
    if (was < LOCK_TIME && this.lockT >= LOCK_TIME) this.sfx.play("lockon");
  }

  /** Damage already flying toward a target. */
  private inbound(f: Foe): number {
    let sum = 0;
    for (const m of this.missiles) if (m.target === f) sum += m.heavy ? 1e9 : m.dmg;
    return sum;
  }

  /** The best enemy for a missile at `p` flying along `dir`: close, ahead, and not already doomed. */
  private seek(p: V3, dir: V3): Foe | null {
    let best = Infinity;
    let hit: Foe | null = null;
    for (const f of this.foes) {
      this.spot.subVectors(f.pos, p);
      const d = this.spot.length();
      if (d > LOCK_RANGE) continue;
      const cost = d * (1.6 - this.spot.dot(dir) / Math.max(1, d)) + (this.inbound(f) >= f.hp ? 1500 : 0);
      if (cost < best) {
        best = cost;
        hit = f;
      }
    }
    return hit;
  }

  private shoot(dir: V3, dmg: number, size: number, from: V3 = this.pos): void {
    this.bullets.push({ p: from.clone().addScaledVector(dir, 11), v: dir.clone().multiplyScalar(950 + this.speed), life: 1.25, dmg, size });
  }

  /** Shows the picked missile under both wings while it is ready to fire. */
  private hang(): void {
    const on = this.craft.root.visible && this.rackT[this.rackPick] <= 0 && this.phase !== "gameover" && !this.riding;
    this.loaded.count = on ? 2 : 0;
    if (!on) return;
    this.craft.root.updateMatrixWorld();
    this.paint.set(RACK[this.rackPick].color);
    this.q.identity();
    for (let i = 0; i < 2; i += 1) {
      const [x, y, z, size] = this.low ? this.vessel.store : [3.1, -0.72, 1.2, 0.72];
      this.m2.compose(this.a.set(i ? x : -x, y, z), this.q, this.b.setScalar(size)).premultiply(this.craft.root.matrixWorld);
      this.loaded.setMatrixAt(i, this.m2);
      this.loaded.setColorAt(i, this.paint);
    }
    this.loaded.instanceMatrix.needsUpdate = true;
    if (this.loaded.instanceColor) this.loaded.instanceColor.needsUpdate = true;
  }

  /** Every missile flies in the colour of the one picked in the menu. */
  private colours(): { tint: string; haze: string } {
    const tint = RACK[this.rackPick].color;
    return { tint, haze: `#${new THREE.Color("#efe6cc").lerp(new THREE.Color(tint), 0.5).getHexString()}` };
  }

  private launch(target: Foe | null, dmg: number, splash: number, spin: number, kind?: MissileId): void {
    const v = this.fwd.clone().multiplyScalar(this.speed + 60);
    this.a.set(Math.cos(spin) * 55, Math.sin(spin) * 40 + (this.low ? 34 : 8), 0).applyQuaternion(this.craft.root.quaternion);
    this.missiles.push({ p: this.pos.clone().addScaledVector(this.a, 0.06), v: v.add(this.a), life: 4.6, dmg, splash, target, smoke: 0, heavy: false, kind, ...this.colours() });
  }

  private release(): void {
    if (this.phase !== "playing" || !this.alive) return;
    if (this.battle) {
      if (this.charge >= 1 && this.battle.fighting) this.battle.room.launch(ME, "power", this.aim(new V3()), this.marked);
    } else if (this.charge >= 1 && !this.chase) this.launchPower();
    this.charge = 0;
    this.charged = false;
  }

  /** The charged shot: one heavy missile. Any jet it hits is destroyed; bosses lose a big piece. */
  private launchPower(): void {
    const dir = this.aim(new V3());
    const target = this.lock ?? (this.buoyAhead(dir) ? null : this.seek(this.pos, dir));
    const dmg = (85 + this.laserLv * 26) * this.style.laserDmgMul * this.power;
    const from = this.missiles.length;
    this.launchBig(dir, target, dmg, 14 + this.laserLv * 2);
    this.sfx.play("missile", 0.6);
    this.watch(this.missiles[from], "Power", "#ff3b2a");
  }

  private launchBig(dir: V3, target: Foe | null, dmg: number, splash: number, kind?: MissileId): void {
    // From the deck it climbs away from the waves first.
    if (this.low) dir.setY(Math.max(dir.y, 0.16)).normalize();
    const p = this.pos.clone().addScaledVector(dir, 9).add(this.a.set(0, this.low ? 1.5 : -2, 0));
    // With nothing to chase it flies straight ahead and goes off.
    this.missiles.push({ p, v: dir.clone().multiplyScalar(this.speed + 220), life: target ? 5 : 2.2, dmg, splash, target, smoke: 0, heavy: true, kind, ...this.colours() });
    this.shake = Math.max(this.shake, 0.8);
    this.fx.add(PUFF.glow, this.pos.x, this.pos.y, this.pos.z, this.vel.x, this.vel.y, this.vel.z, 0.22, 16, "#ff7a3a");
    this.sfx.play("barrage", 0.7);
  }

  /** Points the missile camera at a missile that was just fired. */
  private watch(m: Missile | undefined, name: string, color: string): void {
    if (!m || !this.chaseOn) return;
    this.chase = { m, name, color, age: 0, t: -1, at: m.p.clone(), dir: m.v.clone().normalize(), far: 24 };
    this.mouse.fire = false;
    this.charge = 0;
    this.charged = false;
  }

  /** Back to the jet, with a moment to find your bearings. */
  private endChase(): void {
    if (!this.chase) return;
    this.chase = null;
    this.camReady = false;
    this.mouse.grip = 0;
    this.invuln = Math.max(this.invuln, 0.8);
  }

  /** Slow motion just before the hit and through the blast. */
  private get pace(): number {
    const c = this.chase;
    if (!c) return 1;
    if (c.t >= 0) return c.t < 0.9 ? 0.4 : 0.8;
    const f = c.m.target;
    return f && f.pos.distanceTo(c.m.p) - f.r < c.m.v.length() * 0.22 ? 0.35 : 1;
  }

  private buoyAhead(dir: V3): boolean {
    return this.buoys.some((b) => {
      this.spot.copy(b.root.position).setY(b.root.position.y + 14).sub(this.pos);
      return this.spot.length() < LOCK_RANGE && this.spot.normalize().dot(dir) > 0.998;
    });
  }

  private updateWeapons(dt: number): void {
    const s = this.style;
    for (const k of Object.keys(this.cd) as Array<keyof typeof CD>) this.cd[k] = Math.max(0, this.cd[k] - dt);
    this.rackT = this.rackT.map((t) => Math.max(0, t - dt));
    // Nobody is at the guns while the camera is away with a missile.
    const firing = !this.chase && this.firing();
    this.fireT -= dt;
    if (firing) {
      this.hasFired = true;
      this.charge = Math.min(1, this.charge + dt / (s.chargeTime * 2.2 * (1 - this.meta.lv.charge * 0.08) * (this.plan.has("fastcap") ? 0.8 : 1)));
      if (this.charge >= 1 && !this.charged) {
        this.charged = true;
        this.sfx.play("chargeReady");
      }
      if (this.fireT <= 0) {
        this.fireT = Math.max(0.055, (0.125 - this.weapon * 0.006) / s.cannonRateMul) * (this.overdrive > 0 ? 0.6 : 1);
        const dir = this.aim(new V3());
        const at = dir.clone().multiplyScalar(this.aimDist).add(this.pos);
        const dmg = (0.95 + this.weapon * 0.2) * s.cannonDmgMul * this.power;
        for (const side of this.weapon >= 4 ? [-5.2, -2.6, 2.6, 5.2] : [-2.6, 2.6]) {
          if (this.craft.boat) this.craft.boat.gun.localToWorld(this.b.set(Math.sign(side) * 0.3, Math.abs(side) > 3 ? 0.3 : 0.04, 4));
          else this.b.set(side, -0.4, 0).applyQuaternion(this.craft.root.quaternion).add(this.pos);
          // Each barrel points at the same spot, so both streams meet on the target.
          this.shoot(dir.subVectors(at, this.b).normalize(), this.weapon >= 4 ? dmg * 0.62 : dmg, 0.42, this.b);
        }
        this.shots += 1;
        if (this.craft.boat) {
          this.craft.boat.gun.localToWorld(this.b.set(0, 0.04, -3.6));
          this.fx.add(PUFF.glow, this.b.x, this.b.y, this.b.z, this.vel.x, this.vel.y, this.vel.z, 0.05, 1.5, "#ffd9a0");
        } else this.fx.add(PUFF.glow, this.pos.x + this.fwd.x * 10, this.pos.y + this.fwd.y * 10, this.pos.z + this.fwd.z * 10, this.vel.x * 2.2, this.vel.y * 2.2, this.vel.z * 2.2, 0.05, 1.6, "#7de8ff");
        this.sfx.play("shoot", rand(0.94, 1.06));
      }
    }

    this.updateLock(dt);
    this.missileT -= dt;
    if (this.lock && this.lockT >= LOCK_TIME && this.missileT <= 0 && this.facing(this.lock.pos) > 0.2) {
      const n = ([1, 1, 2, 2, 3, 3, 4][this.missileTier - 1] ?? 1) + s.missileExtra;
      const dmg = (3.4 + this.missileTier * 1.35) * s.missileDmgMul * this.power;
      let sent = 0;
      for (let i = 0; i < n; i += 1) {
        // When enough is already on its way, the next missile takes another enemy, or waits.
        let t: Foe | null = this.lock;
        if (this.inbound(t) >= t.hp) {
          t = this.seek(this.pos, this.fwd);
          if (!t || this.inbound(t) >= t.hp || this.facing(t.pos) < 0.5) break;
        }
        this.launch(t, dmg, 1.2 + this.missileTier, i % 2 ? 0 : Math.PI);
        sent += 1;
      }
      if (sent > 0) {
        this.missileT = this.missileGap;
        this.sfx.play("missile");
      }
    }

    if (this.novaT > 0) {
      this.novaT = Math.max(0, this.novaT - dt * 1.7);
      const k = 1 - this.novaT;
      this.novaBall.position.copy(this.pos);
      this.novaBall.scale.setScalar(12 + 420 * s.novaRadiusMul * (1 - (1 - k) ** 3));
      (this.novaBall.material as THREE.ShaderMaterial).uniforms.uK.value = this.novaT;
    }
    this.novaBall.visible = this.novaT > 0;
  }

  private lightning(from: V3, to: V3, width: number, life: number): void {
    const n = 12;
    let prev = from.clone();
    const len = from.distanceTo(to);
    for (let i = 1; i <= n; i += 1) {
      const p = new V3().lerpVectors(from, to, i / n);
      if (i < n) p.add(this.c.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(len * 0.05));
      this.bolts.push({ a: prev, b: p, t: 0, life, w: width });
      prev = p;
    }
  }

  /** Flies a missile one step toward the point where it will meet its target. Returns where it was. */
  private guide(r: Missile, dt: number): V3 {
    r.life -= dt;
    const from = r.p.clone();
    const dir = this.a.copy(r.v).normalize();
    if (r.target && r.target.hp <= 0) r.target = this.seek(r.p, dir);
    const was = r.v.length();
    const spec = RACK.find((x) => x.id === r.kind);
    let top = spec?.speed ?? (r.heavy ? 720 : 560);
    if (r.target && r.life < (r.heavy ? 4.9 : 4.4)) {
      const want = this.lead(r.p, r.target, Math.max(was, 300), this.b).sub(r.p);
      const far = want.length();
      want.divideScalar(Math.max(1, far));
      // Climb over ground and water that lies between the missile and its target.
      const gx = r.p.x + dir.x * 130;
      const gz = r.p.z + dir.z * 130;
      if (far > 200 && r.p.y + dir.y * 130 < Math.max(0, groundHeight(gx, gz)) + 14) want.setY(want.y + 0.7).normalize();
      const ang = dir.angleTo(want);
      // Slow down for a hard turn, so it curves in instead of circling the target.
      top *= clamp(1.15 - ang * 0.55, 0.42, 1);
      if (ang > 3.1) dir.x += 0.05;
      dir.lerp(want, ang < 1e-4 ? 1 : Math.min(1, (6.5 * dt) / ang)).normalize();
    }
    const sp = was + clamp(top - was, -900 * dt, (r.heavy ? 700 : 420) * dt);
    r.v.copy(dir).multiplyScalar(sp);
    r.p.addScaledVector(r.v, dt);
    r.smoke -= dt;
    if (r.smoke <= 0) {
      r.smoke = 0.016;
      const k = r.heavy ? 2.3 : 1;
      // Missiles roll as they fly, which winds their smoke into a screw.
      const turn = r.life * 21;
      this.b.set(-dir.z, 0, dir.x).normalize().multiplyScalar(Math.cos(turn) * 5 * k);
      this.b.y = Math.sin(turn) * 5 * k;
      this.fx.add(PUFF.smoke, r.p.x, r.p.y, r.p.z, this.b.x + rand(-1, 1), this.b.y + rand(-1, 1), this.b.z + rand(-1, 1), 1.3 * (r.heavy ? 1.5 : 1), 1.9 * k, r.haze);
      // Glowing grains are thrown off behind the nozzle.
      if (r.heavy) for (let i = 0; i < 2; i += 1) this.fx.add(PUFF.spark, r.p.x - dir.x * 20, r.p.y - dir.y * 20, r.p.z - dir.z * 20, r.v.x * 0.12 + rand(-22, 22), r.v.y * 0.12 + rand(-22, 22), r.v.z * 0.12 + rand(-22, 22), rand(0.25, 0.6), 0.4, r.tint);
    }
    return from;
  }

  private updateShots(dt: number): void {
    const seg = this.a;
    this.myTracers.begin();
    for (let i = this.bullets.length - 1; i >= 0; i -= 1) {
      const s = this.bullets[i];
      const step = s.v.length() * dt;
      const dir = this.b.copy(s.v).normalize();
      s.life -= dt;
      let gone = s.life <= 0;
      const touches = (p: V3, r: number): boolean => {
        seg.subVectors(p, s.p);
        const t = clamp(seg.dot(dir), 0, step);
        return seg.addScaledVector(dir, -t).lengthSq() < r * r;
      };
      for (const f of this.foes) {
        if (gone || !touches(f.pos, f.r)) continue;
        gone = true;
        this.hits += 1;
        const at = f.boss ? s.p.clone().addScaledVector(dir, Math.max(0, s.p.distanceTo(f.pos) - f.r * 0.9)) : f.pos.clone();
        this.damage(f, s.dmg, at);
        this.sound("hit", f.pos, 1);
        break;
      }
      for (const b of this.buoys) {
        if (gone || !touches(this.c.copy(b.root.position).setY(b.root.position.y + this.hub), 17)) continue;
        gone = true;
        this.hits += 1;
        this.fx.add(PUFF.glow, s.p.x, s.p.y, s.p.z, 0, 0, 0, 0.12, 6, "#ffd9a0");
        this.hitBuoy(b, s.dmg);
        break;
      }
      s.p.addScaledVector(s.v, dt);
      if (!gone && (this.afloat ? s.p.y < 9 && s.life < 1.1 && s.p.y < this.world.seaHeight(s.p.x, s.p.z, this.time) : s.p.y < 1)) {
        gone = true;
        for (let j = 0; j < 3; j += 1) this.fx.add(PUFF.spray, s.p.x, Math.max(0, s.p.y), s.p.z, rand(-3, 3), rand(9, 22), rand(-3, 3), rand(0.7, 1.2), rand(1.4, 2.8), "#ffffff");
      } else if (!gone && s.p.y < 720 && i % 3 === 0 && s.p.y < groundHeight(s.p.x, s.p.z)) {
        gone = true;
        this.fx.add(PUFF.smoke, s.p.x, s.p.y + 2, s.p.z, 0, 12, 0, 0.9, 5, "#8a7a62");
      }
      if (gone) this.bullets.splice(i, 1);
      else this.myTracers.push(s.p, s.v, s.size, 9);
    }
    this.myTracers.end();

    this.foeTracers.begin();
    for (let i = this.foeShots.length - 1; i >= 0; i -= 1) {
      const s = this.foeShots[i];
      if (s.g) s.v.y -= s.g * dt;
      s.p.addScaledVector(s.v, dt);
      s.life -= dt;
      const orb = s.size > 2;
      if (this.alive && s.p.distanceToSquared(this.pos) < (orb ? 49 : 30) * (this.afloat ? this.vessel.girth ** 2 : 1)) {
        this.hitPlayer();
        s.life = 0;
      }
      if (s.life <= 0 || s.p.y < (this.afloat ? -5 : 0)) this.foeShots.splice(i, 1);
      else this.foeTracers.push(s.p, s.v, s.size, orb ? s.size : 7);
    }
    this.foeTracers.end();

    let n = 0;
    let drones = 0;
    this.beads.begin();
    for (let i = this.missiles.length - 1; i >= 0; i -= 1) {
      const r = this.missiles[i];
      const from = this.guide(r, dt);
      const f = r.target;
      let hit = false;
      if (f) {
        // Closest point of this frame's path, so a fast missile can't jump past its target.
        const near = this.a.copy(f.pos).sub(from).dot(this.b.subVectors(r.p, from)) / Math.max(1e-6, this.b.lengthSq());
        const gap = this.a.copy(from).addScaledVector(this.b, clamp(near, 0, 1)).distanceTo(f.pos);
        // A near miss counts too: the fuse fires as the missile starts to move away.
        hit = gap < f.r + 9 || (gap < f.r + 24 && this.c.subVectors(f.pos, r.p).dot(r.v) < 0);
        if (hit) r.p.copy(this.a);
      }
      const buoy = r.heavy ? this.buoys.find((b) => this.c.copy(b.root.position).setY(b.root.position.y + this.hub).distanceTo(r.p) < 26) : undefined;
      if (hit || buoy || r.life <= 0 || r.p.y < (this.afloat ? -3 : 0) || r.p.y < groundHeight(r.p.x, r.p.z)) {
        this.missiles.splice(i, 1);
        const at = r.p.clone();
        if (this.chase?.m === r) {
          this.chase.t = 0;
          this.chase.at.copy(at);
        }
        const reach = this.blast(r, at);
        for (const o of [...this.foes]) {
          if (o === f && hit) this.damage(o, r.heavy && !o.boss ? Math.max(r.dmg, o.hp) : r.dmg, at);
          else if (o.pos.distanceTo(at) < reach + o.r) this.damage(o, r.splash * this.power, o.pos);
        }
        if (r.heavy) for (const b of [...this.buoys]) if (this.c.copy(b.root.position).setY(b.root.position.y + 14).distanceTo(at) < reach) this.hitBuoy(b, r.dmg);
        continue;
      }
      this.q.setFromUnitVectors(this.b.set(0, 0, -1), this.a.copy(r.v).normalize());
      const size = r.heavy ? 2.4 : 1;
      this.beads.push(r.p, this.q, size, r.tint);
      this.m.compose(r.p, this.q, this.b.setScalar(size));
      this.paint.set(r.tint);
      if (r.kind === "cluster" && drones < 8) {
        this.carriers.setMatrixAt(drones, this.m);
        this.carriers.setColorAt(drones, this.paint);
        drones += 1;
      } else if (n < 64) {
        // The one on camera rolls slowly to show its fins.
        if (this.chase?.m === r) this.m.multiply(this.m2.makeRotationZ(this.chase.age * 1.6));
        this.rockets.setMatrixAt(n, this.m);
        this.rockets.setColorAt(n, this.paint);
        n += 1;
      }
    }
    this.beads.end();
    this.rockets.count = n;
    this.carriers.count = drones;
    for (const m of [this.rockets, this.carriers]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }

    for (let i = this.pops.length - 1; i >= 0; i -= 1) {
      const p = this.pops[i];
      if ((p.t -= dt) > 0) continue;
      this.pops.splice(i, 1);
      this.boom(p.at, 20, "#a8ff6a");
      this.fx.add(PUFF.glow, p.at.x, p.at.y, p.at.z, 0, 0, 0, 0.18, 32, "#d8ff9a");
      this.sound("explode", p.at, 0.8);
      for (const o of [...this.foes]) if (o.pos.distanceTo(p.at) < 75 + o.r) this.damage(o, 12 * this.power, p.at);
    }

    this.drawBolts(dt);
  }

  private drawBolts(dt: number): void {
    this.boltMesh.begin();
    for (let i = this.bolts.length - 1; i >= 0; i -= 1) {
      const b = this.bolts[i];
      b.t += dt;
      if (b.t >= b.life) {
        this.bolts.splice(i, 1);
        continue;
      }
      const v = this.a.subVectors(b.b, b.a);
      const l = v.length();
      this.boltMesh.push(this.b.copy(b.a).addScaledVector(v, 0.5), v, b.w * (1 - b.t / b.life), l * 0.56);
    }
    this.boltMesh.end();
  }

  /** The explosion of one missile: what it looks like, and what its kind does. Returns how far it reaches. */
  private blast(r: Missile, at: V3): number {
    const fx = this.fx;
    const glow = (size: number, color: string, life = 0.35): void => fx.add(PUFF.glow, at.x, at.y, at.z, 0, 0, 0, life, size, color);
    if (!r.heavy) {
      this.boom(at, r.kind ? 14 : 9, "#ffb04a");
      glow(r.kind ? 26 : 16, r.tint, 0.2);
      this.sound("explode", at, 1.4);
      return 60;
    }
    this.shake = Math.max(this.shake, clamp(1.3 - at.distanceTo(this.pos) / 900, 0.25, 1.1));
    this.sound("bigExplode", at, r.kind === "hunter" ? 1.2 : 1);
    if (r.kind === "cluster") {
      this.boom(at, 26, "#a8ff6a");
      glow(60, "#d8ff9a", 0.22);
      for (let i = 0; i < 9; i += 1) this.pops.push({ at: at.clone().add(this.b.set(rand(-85, 85), rand(-40, 55), rand(-85, 85))), t: 0.1 + i * 0.075 });
    } else if (r.kind === "shock") {
      this.boom(at, 24, "#9fd0ff");
      glow(95, "#8fc4ff", 0.4);
      this.world.flash = 0.8;
      this.sfx.play("thunder");
      const near = this.foes.filter((f) => f !== r.target && f.pos.distanceTo(at) < 900).sort((p, q) => p.pos.distanceTo(at) - q.pos.distanceTo(at));
      for (const f of near.slice(0, 6)) {
        this.lightning(at, f.pos, 2.4, 0.6);
        this.damage(f, 26 * this.power, f.pos);
      }
      for (let i = 0; i < 7; i += 1) this.lightning(at, this.b.copy(at).add(this.c.set(rand(-150, 150), rand(-110, 150), rand(-150, 150))), 1.6, rand(0.3, 0.7));
    } else if (r.kind === "inferno") {
      this.boom(at, 62, "#ff7a1f");
      glow(150, "#ffb060", 0.4);
      this.shake = Math.max(this.shake, 1.2);
      for (let i = 0; i < 46; i += 1) {
        const w = (i / 46) * Math.PI * 2;
        const v = rand(190, 330);
        fx.add(PUFF.fire, at.x, at.y, at.z, Math.cos(w) * v, rand(-30, 60), Math.sin(w) * v, rand(0.8, 1.5), rand(24, 44), "#ff8a2a");
      }
    } else {
      this.boom(at, 34, "#ff5a2a");
      glow(75, r.tint, 0.25);
    }
    return RACK.find((x) => x.id === r.kind)?.reach ?? 95 * this.style.laserWidthMul;
  }

  private hitPlayer(): void {
    if (!this.alive || this.invuln > 0 || this.invincible || this.chase || this.race || this.battle) return;
    this.hull -= 1;
    this.invuln = 1.7;
    this.hurt = 1;
    this.shake = Math.max(this.shake, 1);
    this.chain = 1;
    this.chainCount = 0;
    this.sfx.play("hurt");
    this.fx.explode(this.pos, 5, "#ffb060", this.vel);
    if (this.hull === 1 && !this.lowWarned) {
      this.lowWarned = true;
      this.say("LANTERN — You're coming apart, Four. One more like that and I'm talking to an empty sky.", 5.5);
      this.sfx.play("alarm");
    }
    if (this.hull <= 0) {
      this.alive = false;
      this.deadT = 0;
      this.sfx.setThrust(0);
      if (this.low) {
        this.craft.root.visible = false;
        this.boom(this.pos, 30, "#ff8a4a", this.vel);
        this.sfx.play("bigExplode");
      } else {
        // A jet burns, falls, and blows up down there.
        this.boom(this.pos, 18, "#ff8a4a", this.vel);
        this.sfx.play("explode", 0.8);
        this.falls.add(this.craft.root, this.vel, 5, (at) => this.wrecked(at));
      }
    }
    this.hud(true);
  }

  /** The end of the player's jet, where it came down. */
  private wrecked(at: V3): void {
    this.pos.copy(at);
    this.vel.set(0, 0, 0);
    this.deadT = 0.3;
    this.shake = Math.max(this.shake, 1.5);
    this.boom(this.pos, 36, "#ff8a4a");
    this.sfx.play("bigExplode");
  }

  /** The jet has touched the ground or the sea: it blows up, whatever it had left. False when that does not count, and it is lifted off again. */
  private crashed(auto: boolean, wet: boolean): boolean {
    if (this.battle) return this.battle.crash();
    // The missile camera and the auto pilot never cost a jet.
    if (this.invincible || this.chase || auto) return false;
    this.alive = false;
    this.hull = 0;
    this.chain = 1;
    this.chainCount = 0;
    this.hurt = 1;
    this.craft.root.visible = false;
    this.sfx.setThrust(0);
    this.release();
    this.float(wet ? "YOU HIT THE SEA" : "YOU HIT THE GROUND", "#ff7a6c", 20);
    this.wrecked(this.pos);
    this.hud(true);
    return true;
  }

  /* -------------------------------- Flight -------------------------------- */

  /** Heading with the most open water ahead, towards the sun if there is a choice: the sunset belongs in the first picture. */
  private openSea(x: number, z: number): number {
    const sun = LOOKS[0].sun;
    const glow = Math.atan2(-sun[0], -sun[2]);
    let [best, top] = [this.homeYaw, -1e9];
    for (let i = 0; i < 48; i += 1) {
      const w = (i / 48) * Math.PI * 2;
      let d = 60;
      while (d < 2600 && groundHeight(x - Math.sin(w) * d, z - Math.cos(w) * d) < -7) d += 40;
      const v = Math.min(d, 1800) + Math.cos(w - glow) * 900;
      if (v > top) [best, top] = [w, v];
    }
    return best;
  }

  /** Copies the boat's place and attitude. The guns look where the turret points. */
  private board(): void {
    const b = this.mount;
    this.yaw = b.yaw;
    this.speed = Math.max(0, b.speed);
    this.vel.copy(b.vel);
    this.e.set(b.pitch, b.yaw, b.roll);
    const { root, boat } = this.craft;
    root.quaternion.setFromEuler(this.e);
    root.position.copy(b.pos);
    if (this.riding && this.tour) root.position.y += stand(this.vessel.id, b.pos, root.quaternion, this.tour.floor, b.air > 0);
    this.pos.copy(b.pos);
    this.pos.y += this.vessel.mid;
    const w = b.yaw + this.gunYaw;
    this.fwd.set(-Math.sin(w) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(w) * Math.cos(this.pitch));
    if (!boat) return;
    const v = this.a.copy(this.fwd).applyQuaternion(this.q.copy(root.quaternion).invert());
    // The crew hangs into the turn, ducks under nitro, rises on the legs in the air and takes the blow of a landing.
    const steer = this.phase === "playing" ? this.steerX : 0;
    if (this.craft.cycle && this.tour) {
      const { ride } = this.craft.cycle;
      const { bike } = this.tour;
      Object.assign(ride, { front: bike.front, rear: bike.rear, whirl: this.speed / this.vessel.wheels!.wheel, dive: bike.dive, squat: bike.squat, bar: bike.bar, brake: bike.braking });
    }
    boat.live(this.stepped, { steer, speed: clamp(this.speed / this.vessel.knots.nitro, 0, 1), burn: this.burn, air: clamp(b.air * 2.5, 0, 1), slam: b.slam, vy: b.vel.y, pitch: b.pitch, roll: b.roll, time: this.time });
    this.stepped = 0;
    boat.gun.rotation.set(Math.asin(clamp(v.y, -0.25, 0.95)), Math.atan2(-v.x, -v.z), 0, "YXZ");
  }

  /** Steers around land: warns early, and turns the wheel itself when the player does nothing. */
  private steerClear(ix: number, dt: number): number {
    const free = (w: number): number => {
      const end = Math.max(170, this.speed * 4.4);
      for (let d = 24; d < end; d += 24) if (groundHeight(this.pos.x - Math.sin(w) * d, this.pos.z - Math.cos(w) * d) > -3) return d;
      return 1e4;
    };
    const ahead = free(this.yaw);
    const near = Math.max(110, this.speed * 3);
    this.pullUp = clamp(this.pullUp + (ahead < near ? 5 : -4) * dt, 0, 1);
    if (ahead > near * 1.35) return ix;
    let [left, right] = [0, 0];
    for (const w of [0.3, 0.7, 1.2]) {
      left += Math.min(900, free(this.yaw + w));
      right += Math.min(900, free(this.yaw - w));
    }
    if (Math.abs(ix) > 0.55 && ahead > near * 0.4) return ix;
    return clamp(ix * 0.4 + (left > right ? -1 : 1) * (1.5 - ahead / (near * 1.35)), -1, 1);
  }

  /** Turns the turret: to the cursor, or else by itself to the best target within its reach. */
  private turnGun(dt: number): void {
    const wrap = (v: number): number => Math.atan2(Math.sin(v), Math.cos(v));
    let [w, up] = [0, 0.03];
    let rate = 5;
    if (this.mouse.on && !this.chase) {
      this.sight();
      this.a.copy(this.eye).addScaledVector(this.ray, 800).sub(this.pos);
      [w, up, rate] = [wrap(Math.atan2(-this.a.x, -this.a.z) - this.yaw), Math.atan2(this.a.y, Math.hypot(this.a.x, this.a.z)), 14];
    } else {
      let best = Infinity;
      const look = (p: V3, bonus: number): void => {
        const [dx, dy, dz] = [p.x - this.pos.x, p.y - this.pos.y, p.z - this.pos.z];
        const flat = Math.hypot(dx, dz);
        const turn = wrap(Math.atan2(-dx, -dz) - this.yaw);
        if (flat > LOCK_RANGE || Math.abs(turn) > TURRET) return;
        const cost = flat + Math.abs(turn) * 420 - bonus;
        if (cost < best) [best, w, up] = [cost, turn, Math.atan2(dy, flat)];
      };
      for (const f of this.foes) look(this.lead(this.pos, f, 950, this.c), f === this.pinned ? 3000 : f === this.lock ? 260 : 0);
      if (best === Infinity) for (const b of this.buoys) look(this.c.copy(b.root.position).setY(b.root.position.y + 14), 0);
    }
    const k = 1 - Math.exp(-dt * rate);
    this.gunYaw += (clamp(w, -TURRET, TURRET) - this.gunYaw) * k;
    this.pitch += (clamp(up, -0.09, 0.95) - this.pitch) * k;
  }

  /** Everything on the water can jump. Asked for shortly before a landing, the jump follows right after it. */
  public jump(): void {
    if (this.phase === "playing" && this.low && this.alive && this.vessel.jump > 0) this.hopT = 0.3;
  }

  /** Where the one at the bars or the wheel looks from. On a bike they are measured as it was modelled. */
  private get eyes(): Vessel["eye"] {
    return this.riding ? cycleEye(this.vessel.id) : this.vessel.eye;
  }

  /** Height of a buoy's middle. */
  private get hub(): number {
    return 14;
  }

  private spring(dt: number): void {
    this.hopRest = Math.max(0, this.hopRest - dt);
    if (this.hopT <= 0) return;
    this.hopT -= dt;
    const b = this.mount;
    if (this.hopRest > 0 || !b.hop(this.vessel.jump)) return;
    this.hopT = 0;
    this.hopRest = 0.45;
    this.hopped = true;
    if (this.riding) return this.sfx.play("shift", 0.6);
    this.surf.kick(this.ship, this.time);
    this.sfx.play("splash", 1.6);
  }

  /** One step of the boat: helm, engine, waves, leaps and landings. */
  private sail(dt: number): void {
    const b = this.ship;
    const { knots: KNOTS, push } = this.vessel;
    this.stepped = dt;
    const gas = this.keys.has("KeyW") || this.keys.has("ArrowUp");
    const boost = !this.chase && (this.keys.has("ShiftLeft") || this.keys.has("ShiftRight") || this.throttle > 0);
    this.updateNitro(boost, dt);
    const brake = this.keys.has("KeyX") || this.keys.has("KeyS") || this.keys.has("ArrowDown") || this.throttle < 0;
    const want = this.burning ? KNOTS.nitro : boost || gas ? KNOTS.full : brake ? KNOTS.slow : KNOTS.cruise;
    const before = b.speed;
    this.spring(dt);
    b.update(dt, { steer: this.steerX, want, push: (this.burning ? 1.4 : want === KNOTS.slow ? 2 : 0.9) * push });
    this.sfx.setThrust(clamp(b.speed / 130, 0.15, 0.9) * (b.wet > 0 ? 1 : 1.15), this.burn * 0.8);
    this.gLoad += (1 + Math.abs(this.steerX) * this.speed * 0.03 - this.gLoad) * Math.min(1, dt * 6);
    this.load = 0;
    if (b.air > 0) this.leap = Math.max(this.leap, b.lift);
    if (b.slam > 0) {
      if (b.slam > 4) {
        this.shake = Math.max(this.shake, clamp(b.slam / 22, 0.15, 0.75) * (this.hopped ? 0.55 : 1));
        this.sfx.play("splash", clamp(1.3 - b.slam / 30, 0.7, 1.2));
      }
      // A jump alone earns nothing: it takes a wave or nitro as well.
      const { ski, jump } = this.vessel;
      if (this.leap > (this.hopped ? jump ** 2 / 38 + (ski ? 2 : 4.4) : ski ? 4.6 : 6)) {
        const gain = Math.round(this.leap * 6) * 5;
        this.addScore(gain);
        this.float(`BIG AIR ${this.leap.toFixed(1)} M  +${gain}`, "#7df9ff", 17);
      }
      this.leap = 0;
    }
    // Skipping over the water after a jump still belongs to that jump.
    if (b.wet <= 0 || this.hopRest > 0) this.wetT = 0;
    else if ((this.wetT += dt) > 0.5) this.hopped = false;
    // Running up a beach at speed hurts.
    if (b.aground && !this.ashore && before > 34) {
      this.hitPlayer();
      this.shake = Math.max(this.shake, 1);
    }
    this.ashore = b.aground;
    this.turnGun(dt);
    this.board();
    GAUGES.set(clamp(this.speed / KNOTS.nitro, 0, 1) * 0.96, this.nitro, this.charge, this.hull / this.maxHull);
    this.surf.hull(dt, this.time, b, this.craft.root, this.burn);
    b.slam = 0;
    if (this.hull === 1 && Math.random() < dt * 30) this.fx.add(PUFF.smoke, this.pos.x, this.pos.y + 1, this.pos.z, this.vel.x * 0.6, 6, this.vel.z * 0.6, 1.4, 3, "#23262e");
    this.flames(this.craft, 0.1 + this.burn * 2);
    for (const f of this.craft.flames) f.visible = this.burn > 0.03;
    if (this.burn > 0.05) this.nitroFire(dt);
    this.craft.root.visible = this.alive && (this.invuln <= 0 || this.hurt <= 0 || Math.sin(this.time * 38) > -0.4);
  }

  /** One step of the ride: reins, engine, road, and all that drives and burns beside it. */
  private wheel(dt: number, free: boolean): void {
    const tour = this.tour!;
    const race = this.race!;
    const { knots, push } = this.vessel;
    this.stepped = dt;
    const hold = race.stage === "count" || race.stage === "load";
    const over = race.free;
    const hand = this.keys.has("KeyW") || this.keys.has("ArrowUp");
    const boost = this.keys.has("ShiftLeft") || this.keys.has("ShiftRight") || this.throttle > 0;
    // With thumbs on the glass the gas is always open.
    const gas = hand || boost || this.pad || this.pointer !== null;
    race.gas(hand || boost);
    this.updateNitro(boost && race.riding, dt);
    const brake = !over && !hold && (this.keys.has("KeyX") || this.keys.has("KeyS") || this.keys.has("ArrowDown") || this.throttle < 0);
    const want = (over ? knots.cruise * 0.7 : this.burning ? knots.nitro : gas ? knots.full : hold ? 0 : knots.cruise * 0.6) * race.draft;
    if (!hold && !over) this.spring(dt);
    const assist = over ? 1 : Math.max(ASSIST[this.skill], detail.phone ? 0.85 : 0);
    tour.update(dt, { steer: over ? 0 : this.steerX, want, push: (this.burning ? 1.7 : gas ? 1.2 : 0.7) * push, brake, free: over || free, auto: over, easy: false, burn: this.burn, hold, assist }, true, knots.nitro);
    this.gLoad += (1 + Math.abs(tour.bike.roll) * 1.2 - this.gLoad) * Math.min(1, dt * 6);
    this.load = 0;
    // That step may have ended against a wall.
    if (!this.alive) return;
    this.sfx.setThrust(clamp(tour.bike.speed / 130, 0.1, 0.8), this.burn * 0.7);
    this.board();
    GAUGES.set(clamp(this.speed / knots.nitro, 0, 1) * 0.96, this.nitro, race.focus, 1);
    this.flames(this.craft, 0.1 + this.burn * 2);
    for (const f of this.craft.flames) f.visible = this.burn > 0.03;
    if (this.burn > 0.05) this.nitroFire(dt);
    this.craft.root.visible = tour.ghost <= 0 || Math.sin(this.time * 38) > -0.4;
  }

  /* ---------------------------------- Races --------------------------------- */

  /** Off to the grid. The lights begin as soon as the street there stands. */
  public startRace(plan: RacePlan, skill: Skill): void {
    if (!this.riding || (this.phase !== "menu" && !this.race)) return;
    if (this.next >= 0) {
      this.worn.add(`${this.jet}:${this.next}`);
      this.setShip(this.jet, this.next);
    }
    this.half = false;
    if (detail.phone) this.resize();
    if (this.phase === "menu" && this.poster.stale) this.wallpaper();
    this.sfx.unlock();
    this.calmInput();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    this.endRace();
    this.clearField();
    this.skill = skill;
    this.hull = this.maxHull = 3;
    this.score = this.chainCount = this.totalKills = this.bossKills = this.xp = this.shots = this.hits = this.runTime = 0;
    this.wings = 0;
    this.drones.show(0);
    this.overdrive = this.ghost = this.magnet = this.charge = this.hurt = this.gold = this.invuln = this.burn = this.deadT = 0;
    this.burning = this.wantedBoost = this.autoFly = this.autoShot = this.nightOn = this.charged = false;
    this.nitro = 0.6;
    this.gLoad = this.tempo = 1;
    this.alive = this.banked = true;
    this.comms = "";
    this.world.ride(true);
    this.hitTheRoad();
    const tour = this.tour!;
    this.race = new Race({
      scene: this.scene, hangar: this.hangar, tour, fx: this.fx, sfx: this.sfx,
      banner: (title, sub, color, life) => (this.banner = { title, sub, color, life, t: 0 }),
      float: (text, color, size, at) => this.float(text, color, size, at ?? null),
      sound: (name, at, pitch) => this.sound(name, at, pitch),
      shake: (k) => (this.shake = Math.max(this.shake, k)),
      fuel: (n) => (this.nitro = clamp(this.nitro + n, 0, 1)),
      kick: (speed) => tour.bike.vel.set(-Math.sin(tour.bike.yaw) * speed, 0, -Math.cos(tour.bike.yaw) * speed),
    }, plan, skill, this.vessel);
    this.drillT = -1;
    this.look(plan.sky, true);
    this.weatherT = 1e9;
    this.craft.root.visible = true;
    this.onRoad();
    this.setPhase("playing");
    this.sfx.play("start");
    this.sfx.startAmbience();
    this.sfx.duckAmbience(false);
    this.hud(true);
  }

  private endRace(): void {
    if (!this.race) return;
    this.race.dispose();
    this.race = null;
    this.tempo = 1;
  }

  /** Keys that mean something else in a race, or nothing at all. True when that is all they do. */
  private raceKey(r: Race, e: KeyboardEvent): boolean {
    if (e.code === "KeyR") this.rescue();
    if (e.code === "Space" || e.code === "KeyF") r.toggleFocus();
    return !(STEER_KEYS.includes(e.code) || ["ShiftLeft", "ShiftRight", "KeyX", "KeyC", "KeyZ", "KeyE"].includes(e.code));
  }

  /** Slow motion, from the button on a phone. */
  public raceFocus(): void {
    this.race?.toggleFocus();
    this.hud(true);
  }

  /** Back on the road, for those who have lost it. */
  public rescue(): void {
    const r = this.race;
    if (!r?.riding || !this.alive || this.phase !== "playing" || this.tour!.ghost > 0.9) return;
    r.away = r.lost = 0;
    this.tour!.upright(16);
  }

  /** The rider has hit something. A light knock costs time, a hard one throws them off. */
  private tumble(hard: number): void {
    const r = this.race;
    if (!r?.riding || !this.alive || this.invincible || this.tour!.ghost > 0) return;
    if (hard > 6) this.hurt = Math.max(this.hurt, clamp(hard / 50, 0.15, 0.6));
    if (hard < FALL[this.skill]) return;
    this.alive = false;
    this.deadT = 0;
    this.hurt = 0.8;
    this.shake = 1;
    this.burning = this.wantedBoost = false;
    this.craft.root.visible = true;
    this.tour!.shatterBike(this.craft.root, this.craft.cycle!);
    this.boom(this.pos, 1.5, "#ff8a4a", this.vel);
    this.sfx.play("hurt");
    this.sfx.setEngine({ turns: 0, pull: 0, slide: 0 });
    this.sfx.setThrust(0);
    r.fall();
  }

  /**
   * While it is still dark every rider is drawn once, unseen: a bike of a kind that has not been seen yet brings shaders
   * of its own, and the picture would stop for them in the middle of the countdown. True when there is nothing left to do.
   */
  private drill(r: Race, dt: number): boolean {
    const gl = this.renderer;
    const roots = r.rivals.map((q) => q.craft.root);
    if (this.drillT < 0) {
      this.drillT = 0;
      gl.setRenderTarget(this.composer.renderTarget1);
      for (const o of roots) gl.compile(o, this.camera, this.scene);
      gl.setRenderTarget(null);
      return false;
    }
    // The chip needs a few pictures more to digest it.
    if (this.drillT >= 100) return (this.drillT += 1) > 120;
    this.drillT += dt;
    const all = (gl.info.programs ?? []) as unknown as Array<{ isReady(): boolean }>;
    if (this.drillT < 5 && all.some((p) => !p.isReady())) return false;
    const hidden: THREE.Object3D[] = [];
    const culled: THREE.Object3D[] = [];
    for (const root of roots) {
      if (!root.visible) hidden.push(root);
      root.visible = true;
      root.traverse((o) => {
        if (!o.frustumCulled) return;
        o.frustumCulled = false;
        culled.push(o);
      });
    }
    this.rehearse();
    for (const o of hidden) o.visible = false;
    for (const o of culled) o.frustumCulled = true;
    this.drillT = 100;
    return false;
  }

  private raceStep(r: Race, dt: number): void {
    const tour = this.tour!;
    this.runTime += dt;
    this.hurt = Math.max(0, this.hurt - dt * 1.5);
    if (r.stage === "load") {
      this.stepped = dt;
      this.board();
      if (!this.settling && this.drill(r, dt)) r.ready();
      return;
    }
    if (this.alive) this.fly(dt);
    else {
      this.deadT += dt;
      this.burn = 0;
      tour.update(dt, { steer: 0, want: 0, push: 0, brake: false, free: true, auto: false, easy: false, burn: 0 }, false, this.vessel.knots.nitro);
      if (this.deadT > 1.45) {
        // Up again, and already rolling.
        tour.mend();
        this.alive = true;
        tour.upright(this.vessel.knots.cruise * 0.55);
        this.nitro = Math.max(this.nitro, 0.3);
        this.stepped = dt;
        this.board();
      }
    }
    r.update(dt, this.alive);
    if (r.away > 3.5 || r.lost > 6) this.rescue();
    this.storm(dt);
  }

  /** Gets the reef hunter and the first sea boss ready while the player is still in the menu. */
  private warmBoat(): void {
    if (!this.spareFin) {
      this.spareFin = new Razorfin(this.world.shared);
      this.cold.push({ root: this.spareFin.root, age: -1 });
    }
    this.lair.order("brine");
  }

  /** The street is made ready behind the menu in small steps, so that the first switch to a bike is quick. */
  private scout(): void {
    this.nextT = this.menuT + 0.7;
    if (this.scouted === 0) {
      this.scouted = 1;
      this.world.found();
      this.hitTheRoad();
      if (!this.riding) this.tour!.group.visible = false;
      return;
    }
    const tour = this.tour!;
    if (tour.learn()) return;
    this.scouted = 2;
    if (!this.riding) this.cold.push({ root: tour.kit(), age: -1, done: () => tour.unpack(), idle: () => !this.riding });
  }

  /**
   * Builds the shaders of things that will appear later. The driver works on them next to the
   * running game; once done they are drawn once, unseen, so that their first real picture is quick.
   */
  private thaw(dt: number): void {
    if (this.unknown.length > 0 && this.cold.length === 0 && this.phase === "menu" && this.menuT > this.nextT) {
      // The paint shop keeps the materials, so picking a boat later is quick. One at a time, with a rest in between.
      this.nextT = this.menuT + 1.2;
      const id = this.unknown.shift();
      const i = SHIP_JETS.findIndex((s) => s.id === id);
      if (i !== this.jet) this.cold.push({ root: this.hangar.player(i, this.color).root, age: -1, idle: () => true });
    }
    if (this.scouted < 2 && this.unknown.length === 0 && this.cold.length === 0 && this.phase === "menu" && this.menuT > this.nextT) this.scout();
    // What this flight has no use for waits until the player is back in the menu.
    const c = this.phase === "menu" ? this.cold[0] : this.cold.find((x) => !x.idle?.());
    if (!c) return;
    const r = this.renderer;
    if (c.age < 0) {
      c.age = 0;
      // Shaders depend on the target they are drawn into.
      r.setRenderTarget(this.composer.renderTarget1);
      r.compile(c.root, this.camera, this.scene);
      r.setRenderTarget(null);
      return;
    }
    let ready = true;
    c.root.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (!m) return;
      for (const one of Array.isArray(m) ? m : [m]) {
        const p = (r.properties.get(one) as { currentProgram?: { isReady(): boolean } }).currentProgram;
        if (p && !p.isReady()) ready = false;
      }
    });
    if (!ready && (c.age += dt) < 8) return;
    this.cold.splice(this.cold.indexOf(c), 1);
    c.root.position.copy(this.camera.position).addScaledVector(this.camera.getWorldDirection(this.b), 80);
    const culled: THREE.Object3D[] = [];
    c.root.traverse((o) => {
      if (!o.frustumCulled) return;
      o.frustumCulled = false;
      culled.push(o);
    });
    this.scene.add(c.root);
    this.rehearse();
    this.scene.remove(c.root);
    for (const o of culled) o.frustumCulled = true;
    c.done?.();
  }

  private orient(): void {
    if (this.low) return this.board();
    this.e.set(this.pitch, this.yaw, this.roll);
    this.craft.root.quaternion.setFromEuler(this.e);
    this.craft.root.position.copy(this.pos);
    this.fwd.set(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
    this.vel.copy(this.fwd).multiplyScalar(this.speed);
  }

  /** Where the nose points on the screen, in canvas pixels. */
  private nose(out: V3): V3 {
    if (this.low) this.b.set(-Math.sin(this.yaw) * 900, 0, -Math.cos(this.yaw) * 900).add(this.pos);
    else this.b.copy(this.pos).addScaledVector(this.fwd, 900);
    this.project(this.b, out);
    return out;
  }

  /** How steeply a jet has to climb to clear the land of the next `far` seconds by `gap` metres, `turn` to the left of its nose. */
  private rise(turn: number, far = 4.2, gap = 45): number {
    const w = this.yaw + turn;
    let most = -1;
    for (const t of [0.6, 1.1, 1.7, 2.4, 3.2, 4.2]) {
      if (t > far) break;
      const d = t * this.speed;
      const h = groundHeight(this.pos.x - Math.sin(w) * d, this.pos.z - Math.cos(w) * d) + gap;
      // The sea is no mountain.
      if (h > gap) most = Math.max(most, Math.atan2(h - this.pos.y, d));
    }
    return most;
  }

  private fly(dt: number): void {
    const k = (c: string, d: string): number => (this.keys.has(c) || this.keys.has(d) ? 1 : 0);
    let ix = k("KeyD", "ArrowRight") - k("KeyA", "ArrowLeft");
    let iy = k("KeyW", "ArrowUp") - k("KeyS", "ArrowDown");
    if (this.pointer) {
      const reach = Math.min(110, Math.min(this.W, this.H) * 0.2);
      const curve = (v: number): number => Math.sign(v) * Math.min(1, Math.abs(v)) ** 1.35;
      ix = ix || curve((this.pointer.x - this.pointer.x0) / reach);
      iy = iy || curve((this.pointer.y0 - this.pointer.y) / reach);
    }
    if (this.stick) {
      const curve = (v: number): number => Math.sign(v) * Math.min(1, Math.abs(v)) ** 1.4;
      ix = ix || curve(this.stick.x);
      iy = iy || curve(this.stick.y);
    }
    const m = this.mouse;
    if (m.away >= 0 && (m.away += dt) > 1.5) {
      // The cursor left the window: fly straight until it comes back.
      m.away = -1;
      this.dropMouse();
    }
    // The jet holds its course while the camera follows a missile.
    if (this.chase) ix = iy = 0;
    const byMouse = m.on && !this.pointer && !this.stick && !this.chase;
    if (byMouse) {
      // The jet turns until its nose is under the cursor.
      m.grip = Math.min(1, m.grip + dt * 1.4);
      const nose = this.nose(this.a);
      const reach = Math.min(this.W, this.H) * 0.34;
      const curve = (v: number): number => Math.sign(v) * Math.min(1, Math.max(0, Math.abs(v) - 0.03)) ** 1.3 * m.grip;
      // At the helm, A and D may steer while the mouse aims.
      if (!this.low || !ix) ix = curve((m.x - nose.x) / reach);
      iy = curve((nose.y - m.y) / reach);
    }
    // Any steering of your own takes over from the auto pilot for as long as it lasts.
    const auto = this.autoFly && !this.chase && !this.pointer && !byMouse && !ix && !iy;
    if (auto) {
      [ix, iy] = this.pilot(dt);
      // Up in time, and round what is too steep.
      const steep = this.rise(0);
      if (!this.low && steep > this.pitch - 0.05) {
        iy = clamp((steep + 0.12 - this.pitch) * 4, 0, 1);
        if (steep > 0.55) ix = this.rise(0.6) < this.rise(-0.6) ? -1 : 1;
      }
    }
    const aimed = this.autoShot && !this.chase && this.lock !== null && this.lockT >= LOCK_TIME && this.facing(this.lock.pos) > 0.96 && this.lock.pos.distanceTo(this.pos) < 1500;
    if (this.autoFire && !aimed) {
      this.autoFire = false;
      if (!this.firing()) this.release();
    }
    this.autoFire = aimed;
    if (this.afloat) ix = this.steerClear(ix, dt);
    if (this.battle) ix = this.battle.fence(this.pos, this.yaw, ix);
    const ease = Math.min(1, dt * (byMouse ? 8 : 5.5));
    this.steerX += (clamp(ix, -1, 1) - this.steerX) * ease;
    this.steerY += (clamp(iy, -1, 1) - this.steerY) * ease;
    if (this.riding) return this.wheel(dt, Math.abs(ix) < 0.04);
    if (this.afloat) return this.sail(dt);

    const boost = !this.chase && (this.keys.has("ShiftLeft") || this.keys.has("ShiftRight") || this.throttle > 0);
    this.updateNitro(boost, dt);
    const brake = this.keys.has("KeyX") || this.throttle < 0;
    const want = CRUISE * this.style.speedMul * (this.burning ? 2.8 : boost ? 1.85 : brake ? 0.55 : 1);
    this.speed += (want - this.speed) * Math.min(1, dt * (this.burning ? 3 : 1.7));
    this.sfx.setThrust(clamp((this.speed - 60) / 240, 0.15, 1), this.burn);

    // Slower flight turns tighter.
    const agility = clamp(1.3 - this.speed / 700, 0.85, 1.25);
    const load = clamp(1 + Math.hypot(this.steerX, this.steerY) * agility * (this.speed / CRUISE) * 5.2, 1, 11.9);
    this.gLoad += (load - this.gLoad) * Math.min(1, dt * 6);
    this.yaw -= this.steerX * 1.12 * agility * dt;
    this.pitch += this.steerY * 0.95 * agility * dt;
    if (Math.abs(iy) < 0.05) this.pitch *= 1 - Math.min(1, dt * (byMouse ? 0.2 : 0.75));
    this.pitch = clamp(this.pitch, -1.05, 1.05);

    // Soft ceiling, and a helping hand above the ground. Whoever pushes the nose down hard means it.
    if (this.pos.y > CEILING - 120 && this.pitch > 0) this.pitch *= 1 - Math.min(1, dt * 2.5 * ((this.pos.y - CEILING + 120) / 120));
    const ahead = Math.max(0, groundHeight(this.pos.x + this.fwd.x * this.speed * 0.9, this.pos.z + this.fwd.z * this.speed * 0.9));
    const clearance = this.pos.y + this.fwd.y * this.speed * 0.9 - ahead;
    // A mountain further ahead: there is still time to climb.
    const steep = this.rise(0, 2.4, 14);
    const help = 1 - clamp((-this.steerY - 0.35) / 0.4, 0, 1) * 0.85;
    this.pullUp = clearance < 22 || steep > this.pitch + 0.03 ? Math.min(1, this.pullUp + dt * 5) : Math.max(0, this.pullUp - dt * 4);
    if (clearance < 22) this.pitch += dt * clamp((22 - clearance) / 26, 0, 1.9) * help;
    else if (steep > this.pitch) this.pitch += dt * clamp((steep - this.pitch) * 4, 0, 1.3) * help;

    this.roll += (-this.steerX * 1.15 - this.roll) * Math.min(1, dt * 4.5);
    this.orient();
    this.pos.addScaledVector(this.vel, dt);
    this.pos.y = Math.min(this.pos.y, CEILING + 20);
    const ground = groundHeight(this.pos.x, this.pos.z);
    if (this.pos.y < Math.max(0, ground) + GROUND) {
      if (this.crashed(auto, ground <= 0)) return;
      this.pos.y = Math.max(0, ground) + GROUND + 3;
      this.pitch = Math.max(this.pitch, ground > 0 ? 0.5 : 0.1);
      if (ground > 0) this.hitPlayer();
    }
    this.craft.root.position.copy(this.pos);

    if (this.pos.y < 34 && ground < 0) {
      // Spray while skimming the sea.
      for (const s of [-1, 1]) {
        this.fx.add(PUFF.smoke, this.pos.x + rand(-4, 4), 1, this.pos.z + rand(-4, 4), s * Math.cos(this.yaw) * 16, rand(6, 22), -s * Math.sin(this.yaw) * 16, 0.8, 4 * (1 - this.pos.y / 40), "#e3eef4");
      }
    }
    this.wingAir(dt, boost);
    if (this.hull === 1 && Math.random() < dt * 30) this.fx.add(PUFF.smoke, this.pos.x, this.pos.y, this.pos.z, 0, 5, 0, 1.4, 3, "#23262e");
    this.flames(this.craft, (boost ? 2 : brake ? 0.4 : 1) + this.burn * 2.4);
    if (this.burn > 0.05) this.nitroFire(dt);
    this.craft.root.visible = this.alive && (this.invuln <= 0 || this.hurt <= 0 || Math.sin(this.time * 38) > -0.4);
  }

  /** Mist torn from the wingtips in hard turns, and flashing over the wings in the hardest. */
  private wingAir(dt: number, boost: boolean): void {
    const pull = Math.max(Math.abs(this.steerX), Math.abs(this.steerY) * 0.95);
    // Damp air, near clouds and in rain, shows it sooner.
    const damp = Math.max(this.world.look.rain * 0.3, clamp(1 - Math.abs(this.pos.y - this.world.look.cloudY - 200) / 380, 0, 1) * 0.35);
    const want = clamp((pull - 0.35) * 1.6 + damp + (boost ? 0.3 : 0) + this.burn * 0.25, 0, 1);
    this.load += (want - this.load) * Math.min(1, dt * 5);
    this.craft.root.updateMatrixWorld();
    this.craft.tips.forEach((t, i) => {
      this.a.copy(t).applyMatrix4(this.craft.root.matrixWorld);
      this.vortices.trace(i, this.a, this.time, this.load, Math.max(3.5, this.speed / 38));
      if (this.load > 0.8 && pull > 0.8 && Math.random() < dt * 40) {
        this.b.copy(this.a).lerp(this.pos, rand(0.35, 0.8));
        this.fx.add(PUFF.smoke, this.b.x, this.b.y + 0.5, this.b.z, this.vel.x * 1.1, this.vel.y * 1.1, this.vel.z * 1.1, 0.16, 2.2, "#f4f8fc");
      }
    });
  }

  /** What is under a falling piece: land, or moving water. */
  private readonly floorAt = (x: number, z: number): { y: number; wet: boolean } => {
    if (this.riding && this.tour) {
      const y = this.tour.floor(x, z);
      if (y > 0) return { y, wet: false };
    }
    const h = groundHeight(x, z);
    return h > 0 ? { y: h, wet: false } : { y: this.world.seaHeight(x, z, this.time), wet: true };
  };

  /** An explosion with everything that belongs to it: fire, wreckage, rays of light, and water or dust thrown up from below. */
  private boom(at: V3, size: number, color: THREE.ColorRepresentation, drift?: V3): void {
    this.fx.explode(at, size, color, drift);
    this.debris.burst(at, size, drift);
    this.rays.flash(at, "#ffb066", this.riding ? Math.min(1.1, size / 22) : Math.min(3.2, 0.5 + size / 22));
    const f = this.floorAt(at.x, at.z);
    const gap = at.y - f.y;
    if (gap > size * 1.6) return;
    if (f.wet && gap < size * 0.8) this.surf.splash(at.x, at.z, this.time, size * 0.9);
    const k = 1 - Math.max(0, gap) / (size * 1.6);
    const n = Math.round((8 + size * 0.3) * k);
    for (let i = 0; i < n; i += 1) {
      const w = (i / n) * Math.PI * 2 + rand(-0.2, 0.2);
      const [dx, dz] = [Math.cos(w), Math.sin(w)];
      // A ring racing outwards, and a column shooting up.
      this.fx.add(PUFF.smoke, at.x + dx * size * 0.3, f.y + 1, at.z + dz * size * 0.3, dx * size * 3, rand(2, 8), dz * size * 3, rand(1, 1.7), size * rand(0.22, 0.4), f.wet ? "#e4eef2" : "#94866c");
      this.fx.add(PUFF.smoke, at.x + dx * size * 0.12, f.y, at.z + dz * size * 0.12, dx * size * 0.5, size * rand(1.6, 3.4) * k, dz * size * 0.5, rand(1.2, 2), size * rand(0.1, 0.22), f.wet ? "#dbe6ea" : "#7d705a");
    }
  }

  private nitroT = 0;

  /** Each press of boost lights the nitro. An empty tank leaves the normal boost. */
  private updateNitro(held: boolean, dt: number): void {
    const fresh = held && !this.wantedBoost;
    this.wantedBoost = held;
    if (fresh && this.nitro > 0.15) {
      this.burning = true;
      this.shake = Math.max(this.shake, 0.85);
      this.sfx.play("burner");
      for (const f of this.craft.flames) {
        f.getWorldPosition(this.a);
        this.fx.add(PUFF.glow, this.a.x, this.a.y, this.a.z, this.vel.x * 2, this.vel.y * 2, this.vel.z * 2, 0.22, 4, "#7dd4ff");
      }
    }
    if (!held || this.nitro <= 0) this.burning = false;
    this.nitro = clamp(this.nitro + (this.burning ? -dt / NITRO.burn : dt / (this.race ? NITRO.race : NITRO.fill)), 0, 1);
    this.burn += ((this.burning ? 1 : 0) - this.burn) * Math.min(1, dt * (this.burning ? 9 : 5));
  }

  /** Sparks and torn-off flame that nitro leaves behind. The two long flames themselves are part of the jet. */
  private nitroFire(dt: number): void {
    for (const f of this.craft.flames) {
      f.getWorldPosition(this.a);
      this.nitroT += dt * 70 * this.burn;
      for (; this.nitroT >= 1; this.nitroT -= 1) {
        const d = rand(9, 22);
        const keep = rand(0.95, 1.2);
        const hot = Math.random() < 0.6;
        this.fx.add(
          hot ? PUFF.spark : PUFF.fire, this.a.x - this.fwd.x * d, this.a.y - this.fwd.y * d, this.a.z - this.fwd.z * d,
          this.vel.x * keep + rand(-5, 5), this.vel.y * keep + rand(-5, 5), this.vel.z * keep + rand(-5, 5),
          rand(0.12, 0.26), hot ? 0.12 : rand(0.3, 0.55), "#ff8a2a",
        );
      }
    }
  }

  private flames(c: Craft, power: number): void {
    for (const f of c.flames) {
      const j = power * (0.92 + Math.random() * 0.16);
      const wide = 1 + power * 0.12 + Math.max(0, power - 2) * 0.2;
      f.scale.set(wide, wide, 2.6 + j * 4.2);
      (f.material as THREE.ShaderMaterial).uniforms.uPower.value = 0.5 + j * 0.65;
    }
  }

  private updateFriends(dt: number): void {
    this.drones.show(this.wings);
    if (this.wings === 0) return;
    const tint = (SHIP_COLORS[this.color] ?? SHIP_COLORS[0]).trim[1];
    const foe = this.foes.find((f) => this.facing(f.pos) > 0.5 && f.pos.distanceTo(this.pos) < 900);
    for (let i = 0; i < this.wings; i += 1) {
      const at = this.dronePos[i];
      const [side, up, behind] = DRONE_SLOTS[this.pipMode][i];
      this.a.set(side, up + Math.sin(this.time * 1.3 + i * 2) * 1.5, behind).applyAxisAngle(this.b.set(0, 1, 0), this.yaw).add(this.pos);
      // The camera's place behind the jet stays free, and so does the ground.
      this.a.y = Math.max(this.a.y, Math.max(0, groundHeight(this.a.x, this.a.z)) + (this.afloat ? 15 : 9));
      at.addScaledVector(this.vel, dt).lerp(this.a, 1 - Math.exp(-dt * 3.4));
      this.e.set(this.low ? 0 : this.pitch * 0.8, this.yaw, this.roll * 0.9 + Math.sin(this.time * 0.9 + i * 2) * 0.06);
      const turn = this.droneQ[i].slerp(this.q.setFromEuler(this.e), 1 - Math.exp(-dt * 4));
      this.drones.put(i, at, turn, DRONE_SIZE, tint, this.time);
      DRONE_TIPS.forEach((t, j) => this.vortices.trace(2 + i * 2 + j, this.c.copy(t).multiplyScalar(DRONE_SIZE).applyQuaternion(turn).add(at), this.time, Math.max(0.22, this.load), Math.max(3.5, this.speed / 38)));
      this.droneT[i] -= dt;
      if (this.droneT[i] > 0) continue;
      if (this.pipMode === 2) {
        this.droneT[i] = 0.7;
        const k = this.foeShots.findIndex((s) => s.p.distanceTo(this.pos) < 170);
        if (k >= 0) {
          this.lightning(at, this.foeShots[k].p, 0.5, 0.12);
          this.foeShots.splice(k, 1);
        }
      } else if (foe) {
        this.droneT[i] = this.pipMode === 1 ? 0.3 : 0.44;
        this.a.copy(foe.pos).addScaledVector(foe.lev ? this.c.set(0, 0, 0) : foe.dir, (foe.speed * foe.pos.distanceTo(at)) / 1100).sub(at).normalize();
        this.shoot(this.a.clone(), 0.55 * this.power, 0.34, at);
      }
    }
  }

  private updateStage(dt: number): void {
    this.stageT += dt;
    if (this.stage === "intro" && this.stageT > 2.4) {
      this.stage = "combat";
      this.stageT = 0;
    }
    if (this.stage === "combat") {
      this.spawnT -= dt;
      const cap = Math.min(7, 2 + Math.ceil(this.level * 0.6));
      const left = this.target - this.kills - this.foes.length;
      if (this.spawnT <= 0 && this.foes.length < cap && left > 0) {
        this.spawnFoe();
        this.spawnT = this.foes.length < 2 ? 0.7 : rand(1.4, 2.8);
      }
      if (this.kills >= this.target && this.foes.length === 0) {
        this.stage = "warn";
        this.stageT = 0;
        // A field repair before the big one.
        if (this.hull < this.maxHull) {
          this.hull += 1;
          this.float("FIELD REPAIR · HULL +1", "#7df9ff", 17);
        }
        const line = BOSS_LINES[actForSector(this.level)];
        this.banner = { title: "WARNING", sub: this.level === 10 ? "CANTOR-01 INBOUND" : { sea: "SOMETHING IS SURFACING", mountain: "SOMETHING IS ON THE MOUNTAIN", sky: "SOMETHING IS IN THE CLOUDS" }[MONSTERS[this.bossKind(this.level)].home], t: 0, life: 2.6, color: "#ff5a4a" };
        this.say(this.level === 10 ? `${line.speaker} — ${line.text}` : MONSTER_LINES[this.bossKind(this.level)] ?? `${line.speaker} — ${line.text}`, 6.4);
        this.sfx.play("klaxon");
      }
    }
    if (this.stage === "warn" && this.stageT > 2.8) {
      this.stage = "boss";
      this.stageT = 0;
      this.spawnBoss();
    }
    if (this.stage === "clear" && this.stageT > 4.5) this.beginLevel(this.level + 1, false);
  }

  /** Storm lightning far off. */
  private storm(dt: number): void {
    this.lightningT -= dt;
    if (this.lightningT <= 0) {
      const { bolts } = LOOKS[this.weather];
      this.lightningT = bolts > 0 ? rand(2.5, 7) / bolts : 1e9;
      if (bolts > 0) {
        const w = this.yaw + rand(-0.9, 0.9);
        const at = new V3(this.pos.x - Math.sin(w) * 2600, 0, this.pos.z - Math.cos(w) * 2600);
        this.lightning(at.clone().setY(900), at, 5, 0.35);
        this.world.flash = this.calm.matches ? 0.15 : 0.35 + 0.4 * bolts;
        this.sfx.play("storm");
      }
    }
  }

  private simulate(dt: number): void {
    if (this.battle) return this.battleStep(this.battle, dt);
    if (this.race) return this.raceStep(this.race, dt);
    this.runTime += dt;
    this.invuln = Math.max(0, this.invuln - dt);
    this.hurt = Math.max(0, this.hurt - dt * 1.5);
    this.gold = Math.max(0, this.gold - dt * 1.6);
    this.overdrive = Math.max(0, this.overdrive - dt);
    this.ghost = Math.max(0, this.ghost - dt);
    this.magnet = Math.max(0, this.magnet - dt);
    if (this.chainT > 0 && (this.chainT -= dt) <= 0) {
      this.chain = 1;
      this.chainCount = 0;
    }
    if (this.alive) {
      this.fly(dt);
      this.updateWeapons(dt);
      this.updateFriends(dt);
      this.updateStage(dt);
    } else {
      if (this.falls.has(this.craft.root)) this.pos.copy(this.craft.root.position);
      else {
        this.deadT += dt;
        this.pos.addScaledVector(this.vel, dt * 0.25);
      }
      if (this.deadT > 1.8) {
        this.sfx.play("gameOver");
        this.sfx.stopAmbience();
        this.bankSalvage();
        this.setPhase("gameover");
        return;
      }
    }
    this.updateFoes(dt);
    this.updateShots(dt);
    this.updatePickups(dt);
    for (const b of this.buoys) {
      const p = b.root.position;
      if (b.root.userData.afloat) p.y = this.world.seaHeight(p.x, p.z, this.time) - 1;
      b.root.rotation.z = Math.sin(this.time * 1.1) * 0.06;
      b.lamp.visible = Math.sin(this.time * 6) > -0.3;
      if (b.root.position.distanceTo(this.pos) > 3600) this.placeBuoy(b);
    }
    if (this.commsT > 0 && (this.commsT -= dt) <= 0) this.comms = "";
    this.ambientT -= dt;
    if (this.ambientT <= 0 && !this.comms) {
      this.ambientT = rand(26, 42);
      const lines = AMBIENT_LINES[actForSector(this.level)];
      this.say(lines[Math.floor(Math.random() * lines.length)], 6);
    }
    this.storm(dt);
    if ((this.weatherT -= dt) <= 0) this.nextWeather();
    if (this.flybyT > 0) this.flybyT -= dt;
    else {
      const close = this.foes.find((f) => !f.boss && f.pos.distanceTo(this.pos) < 90);
      if (close) {
        this.sound("flyby", close.pos, 1);
        this.flybyT = 1.6;
      }
    }
  }

  /* --------------------------------- Frame -------------------------------- */

  private readonly frame = (now: number): void => {
    if (this.dead) return;
    this.raf = requestAnimationFrame(this.frame);
    const raw = (now - this.last) / 1000;
    // A screen with 120 pictures a second would make a phone work twice as hard and get hot. And a phone that
    // can't hold 60 looks smoother at an even 30 than at a restless 45.
    if (detail.phone && raw < (this.half ? 0.026 : 0.01)) return;
    this.last = now;
    this.clock?.start();
    this.step(clamp(raw, 0, 0.05));
    this.clock?.stop();
    this.tune(raw);
  };

  private step(dt: number): void {
    // With friends nobody can stop the time.
    if (this.phase === "playing" || (this.phase === "paused" && this.battle?.online)) {
      this.tempo += ((this.race?.pace ?? 1) - this.tempo) * Math.min(1, dt * 9);
      const slow = dt * this.pace * this.tempo;
      this.time += slow;
      this.falls.update(slow);
      this.simulate(slow);
    } else if (this.phase !== "paused") {
      this.time += dt;
      if (this.phase === "menu") this.cruise(dt);
      if (this.phase === "gameover") {
        this.falls.update(dt);
        this.updateFoes(dt);
        this.updateShots(dt);
      }
    }
    const land = this.settling ? 0 : 1;
    if (this.low) this.world.stream(this.pos.x - Math.sin(this.yaw) * 400, this.pos.z - Math.cos(this.yaw) * 400, land);
    else this.world.stream(this.pos.x + this.fwd.x * 500, this.pos.z + this.fwd.z * 500, land);
    if (this.settling) {
      this.world.hurry(7);
      this.settling = this.world.gap < Infinity || this.bare;
    }
    this.dawn = this.bare ? 0 : Math.min(1, this.dawn + dt * 2.5);
    if (this.afloat || this.foes.some((f) => f.lev?.spec.home === "sea")) this.world.horizon.scan(this.pos.x, this.pos.z, 2);
    this.lair.work(2.5);
    this.thaw(dt);
    this.moveCamera(dt);
    const menu = this.phase === "menu";
    this.poster.plate.visible = menu;
    // Dark weathers are exposed longer; the lettering keeps its own red.
    if (menu) this.poster.plate.material.color.setScalar(this.exposure ** -1.3);
    if (menu) {
      this.camera.updateMatrixWorld();
      const tint = (SHIP_COLORS[this.color] ?? SHIP_COLORS[0]).trim[1];
      this.poster.pose({ rockets: this.rockets, carriers: this.carriers, beads: this.beads, drones: this.drones, vortices: this.vortices, fx: this.fx }, this.craft, this.camera, this.vel, this.time, dt, (1 - this.arrive) ** 3, tint, this.yaw);
    }
    const first = this.camMode === 3 && !this.chase && this.alive && (this.phase === "playing" || this.phase === "paused");
    const inside = first && !this.low;
    if (this.craft.boat) this.craft.boat.inside(first ? this.eyes : null);
    // Arms on the bars are closer than anything else in the game.
    const near = this.riding ? (first ? 0.22 : 0.5) : first && this.afloat ? 0.55 : 1;
    if (this.camera.near !== near) {
      this.camera.near = near;
      this.camera.updateProjectionMatrix();
      (this.final.uniforms.uLens.value as THREE.Vector2).x = near;
    }
    this.cockpit.root.visible = inside;
    if (inside) {
      this.craft.root.visible = false;
      const t = this.lock;
      this.cockpit.fit(this.W / this.H);
      let aim: { x: number; y: number; locked: boolean } | null = null;
      if (t) {
        // Straight ahead is the middle of the scope, square behind is its rim.
        this.a.copy(t.pos).applyMatrix4(this.camera.matrixWorldInverse).normalize();
        const off = Math.acos(clamp(-this.a.z, -1, 1)) / Math.PI;
        const l = Math.max(0.001, Math.hypot(this.a.x, this.a.y));
        aim = { x: (this.a.x / l) * Math.min(1, off * 2), y: (this.a.y / l) * Math.min(1, off * 2), locked: this.lockT >= LOCK_TIME };
      }
      const sky = this.world.look;
      this.cockpit.update(dt, this.camera, {
        speed: this.speed * 4.6, alt: this.pos.y * 3, heading: this.heading, pitch: this.pitch, roll: this.roll, g: this.gLoad, hull: this.hull, maxHull: this.maxHull, nitro: this.nitro, burning: this.burning,
        missile: RACK[this.rackPick]?.name ?? "", racks: RACK.map((x, i) => ({ name: x.name, color: x.color, ready: 1 - Math.max(0, this.rackT[i]) / x.reload })),
        target: t ? t.name : "", range: t ? `${(t.pos.distanceTo(this.pos) / 300).toFixed(1)} KM` : "", aim, warn: this.pullUp > 0.5,
        wet: Math.max(sky.rain, sky.flakes * 0.3), frost: sky.flakes, flash: this.world.flash, time: this.time,
      });
    }
    this.hang();
    this.world.update(this.time, dt, this.pos, this.camera.position);
    this.sfx.setMotor(this.phase === "playing" && this.chase && this.chase.t < 0 ? 1 : 0);
    this.sfx.setRain(this.world.look.rain);
    if (this.toneT < 8) this.tone((this.toneT += dt) >= 8 ? 1 : 1 - Math.exp(-dt * 0.9));
    if (this.envTimer > 0 && (this.envTimer -= dt) <= 0) this.bakeSky();
    this.debris.update(this.phase === "paused" ? 0 : this.phase === "playing" ? dt * this.pace : dt, this.camera.position, this.fx, this.floorAt);
    this.vortices.update(this.time);
    this.fx.update(this.time, (this.scene.fog as THREE.FogExp2).color, (this.scene.fog as THREE.FogExp2).density, this.world.shared.uSun.value as V3);
    this.hangar.flameTime.value = this.time;
    const u = this.final.uniforms;
    u.uTime.value = this.time % 10;
    u.uBoost.value = this.phase === "playing" && !this.chase ? clamp(this.low ? (this.speed - this.vessel.knots.full - 8) / 90 : (this.speed - CRUISE * 1.25) / 120, 0, 1) + this.burn * 0.8 : 0;
    u.uHurt.value = this.hurt * 0.7;
    u.uGold.value = this.gold;
    u.uNight.value += ((first && this.nightOn ? 1 : 0) - u.uNight.value) * Math.min(1, dt * 7);
    if (u.uNight.value < 0.004) u.uNight.value = 0;
    this.camera.updateMatrixWorld();
    if (this.riding) this.tour!.draw(this.phase === "paused" ? 0 : dt, this.time, this.camera.position, this.craft.cycle!, this.craft.root, this.burn, this.alive || menu);
    else this.world.wake.render(this.renderer, this.time, this.camera.position.x * 0.4 + this.pos.x * 0.6 - Math.sin(this.yaw) * 60, this.camera.position.z * 0.4 + this.pos.z * 0.6 - Math.cos(this.yaw) * 60);
    // The mirror picture is soft and rippled: every second frame is enough.
    this.odd = !this.odd;
    this.tick += 1;
    const phone = detail.phone;
    // In the menu and behind a rocket the camera swings more, so the mirror is drawn more often there.
    const swing = !this.camReady || !!this.chase;
    if (phone ? this.tick % (swing ? 2 : detail.mirrorEvery + this.lean * 2) === 0 : this.odd || swing) this.world.reflect(this.renderer, this.camera, [this.fx.mesh, this.vortices.mesh, this.debris.mesh, this.cockpit.root, this.poster.plate]);
    this.rays.beams = this.world.beamsNear(this.camera.position, this.rays.beamPos, this.rays.beamDir);
    this.world.vapour.render(this.renderer, this.camera, phone && this.odd);
    this.rays.clouds = this.world.vapour.picture;
    this.shutter(dt);
    this.deck.render(this.renderer, this.scene.environment, this.input, this.phase === "playing" && !this.race, this.rackPick, this.rackT.map((t, i) => 1 - Math.max(0, t) / RACK[i].reload), this.time, dt, this.calm.matches, phone ? this.tick % detail.deckEvery !== 1 : this.odd);
    if (menu) {
      const gone = this.pos.distanceTo(this.home) / this.speed;
      u.uExposure.value = this.exposure * clamp(Math.min(gone + 0.15, LAP / this.speed - gone), 0, 1) * this.dawn;
      if (this.poster.stale && this.menuT > 0.5) this.wallpaper();
    } else u.uExposure.value = this.exposure * (this.battle ? this.battle.shade : this.race ? (this.race.stage === "load" ? 0 : this.dawn) : 1);
    if (phone) this.world.aim(this.camera);
    this.composer.render(dt);
    if (menu) this.g.clearRect(0, 0, this.W, this.H);
    else this.drawOverlay(dt);
    const cursor = this.phase === "playing" && this.mouse.on ? "none" : "";
    if (this.input.style.cursor !== cursor) this.input.style.cursor = cursor;
    this.hudT -= dt;
    if (this.hudT <= 0) {
      this.hudT = 0.1;
      this.hud(false);
    }
  }

  /** One frame of the menu's world without anything flying in it and without the title, for the other menus. */
  private wallpaper(): void {
    const hide = [this.poster.plate, this.craft.root, this.loaded, this.rockets, this.carriers, this.beads.mesh, this.drones.root, this.vortices.mesh, this.fx.mesh].filter((o) => o.visible);
    for (const o of hide) o.visible = false;
    this.composer.render(0);
    this.poster.share(this.view);
    for (const o of hide) o.visible = true;
  }

  /** Which way the menu's camera looks: at the setting sun, and just past it on narrow screens, where it would shine through the title. */
  private get menuView(): number {
    const sun = this.world.look.sun;
    return Math.atan2(sun[0], sun[2]) + (this.W < this.H ? 0.25 : 0.1);
  }

  /** Menu flight: a steady cruise out of the sunset. */
  private cruise(dt: number): void {
    this.menuT += dt;
    if (this.riding) return this.stroll(dt);
    if (this.afloat) return this.moor(dt);
    this.speed = 30;
    // The camera sits ahead of the jet and a little to its side.
    this.yaw = this.menuView + Math.PI - 2.5;
    this.arrive = Math.min(1, this.arrive + dt / 1.15);
    this.spinV *= Math.exp(-dt * 3.2);
    this.spin -= this.spinV * dt * 0.35;
    // A newly picked jet rolls in on full afterburner.
    const late = (1 - this.arrive) ** 3;
    this.roll = Math.sin(this.time * 0.6) * 0.1 - 0.3 + late * Math.PI * 2;
    this.pitch = Math.sin(this.time * 0.43) * 0.03;
    this.orient();
    this.pos.addScaledVector(this.vel, dt);
    this.pos.y = this.home.y;
    this.nextLap(dt);
    // Dragging turns the jet itself, so the sunset stays behind it.
    this.a.set(Math.cos(this.menuView), 0, -Math.sin(this.menuView));
    this.craft.root.quaternion.multiply(this.q.setFromAxisAngle(this.b.set(0, 1, 0), this.spin)).premultiply(this.q.setFromAxisAngle(this.a, this.tilt));
    this.craft.root.position.copy(this.pos);
    this.flames(this.craft, 1 + late * 2.4);
  }

  /** The boat in the menu: it runs slowly through the evening sea. A newly picked one is bent out of a stack of boxes first. */
  private moor(dt: number): void {
    this.arrive = Math.min(1, this.arrive + dt / 3);
    this.spinV *= Math.exp(-dt * 3.2);
    this.spin -= this.spinV * dt * 0.35;
    const k = clamp((this.arrive - 0.22) / 0.5, 0, 1);
    FORM.value = k * k * (3 - 2 * k);
    const fit = clamp((this.arrive - 0.6) / 0.3, 0, 1);
    const { extras } = this.craft.boat!;
    this.stepped = dt;
    extras.visible = fit > 0;
    extras.scale.setScalar(Math.max(0.001, 1 - (1 - fit) ** 3));
    const w = this.menuView + Math.PI - 2.3;
    this.ship.yaw = w;
    this.ship.update(dt, { steer: 0, want: 24, push: 0.9 });
    this.turnGun(dt);
    this.board();
    for (const f of this.craft.flames) f.visible = false;
    if (FORM.value > 0.9) this.surf.hull(dt, this.time, this.ship, this.craft.root, 0);
    this.ship.slam = 0;
    this.nextLap(dt);
    this.yaw = w;
    this.craft.root.quaternion.premultiply(this.q.setFromAxisAngle(this.b.set(0, 1, 0), this.spin));
  }

  /** The bike in the menu: down the main street at walking pace. A newly picked one is bolted together first. */
  private stroll(dt: number): void {
    this.arrive = Math.min(1, this.arrive + dt / 2.6);
    this.spinV *= Math.exp(-dt * 3.2);
    this.spin -= this.spinV * dt * 0.35;
    FORM.value = clamp(this.arrive / 0.8, 0, 1);
    const { extras } = this.craft.boat!;
    const fit = clamp((this.arrive - 0.55) / 0.35, 0, 1);
    extras.visible = fit > 0;
    extras.scale.setScalar(Math.max(0.001, 1 - (1 - fit) ** 3));
    this.stepped = dt;
    const tour = this.tour!;
    tour.update(dt, { steer: 0, want: 12, push: 0.9, brake: false, free: true, auto: false, easy: true, burn: 0 }, true, this.vessel.knots.nitro);
    this.board();
    for (const f of this.craft.flames) f.visible = false;
    this.nextLap(dt);
    this.craft.root.quaternion.premultiply(this.q.setFromAxisAngle(this.b.set(0, 1, 0), this.spin));
  }

  private nextLap(dt: number): void {
    if (this.pos.distanceTo(this.home) > LAP) {
      this.fx.clear();
      this.vortices.clear();
      this.world.wake.clear();
      this.goHome();
      // The picture is black for a moment here: another weather takes over.
      const skies = this.riding ? BIKE_SKIES : MENU_SKIES;
      this.look(skies[(this.lap += 1) % skies.length], true);
    }
    if (LOOKS[this.weather].bolts > 0.3 && (this.lightningT -= dt) <= 0) {
      this.lightningT = rand(3, 7) / LOOKS[this.weather].bolts;
      const w = this.menuView + Math.PI + rand(-0.5, 0.5);
      const at = new V3(this.pos.x - Math.sin(w) * 3000, 0, this.pos.z - Math.cos(w) * 3000);
      this.lightning(at.clone().setY(this.home.y + 300), at, 5, 0.35);
      this.world.flash = this.calm.matches ? 0.12 : 0.6;
    }
  }

  private moveCamera(dt: number): void {
    this.shake = Math.max(0, this.shake - dt * 1.9);
    const cam = this.camera;
    if (this.phase === "menu") {
      const tall = this.W < this.H;
      const w = this.menuView + Math.PI + Math.sin(this.time * 0.16) * 0.05;
      const lift = tall ? 0.2 : 0.17;
      const d = this.riding ? this.craft.length * (tall ? 3 : 1.75) + 0.8 : this.craft.length * (tall ? 3.35 : 1.5) + 3;
      const flat = Math.cos(lift) * d;
      cam.position.set(this.pos.x + Math.sin(w) * flat, this.pos.y + Math.sin(lift) * d, this.pos.z + Math.cos(w) * flat);
      cam.up.set(0, 1, 0);
      if (this.riding) cam.lookAt(this.a.copy(this.pos).setY(this.pos.y + 0.05));
      else if (this.afloat) {
        // The camera keeps its height while the boat rides the waves.
        const { mid, ski, low } = this.vessel;
        // A small craft would leave the picture with every wave, so there the camera goes along a little.
        const eye = mid + 0.6 + (ski ? (this.ship.pos.y - this.menuY) * 0.3 + this.menuY : 0);
        if (ski) this.menuY += (this.ship.pos.y - this.menuY) * Math.min(1, dt * 1.6);
        cam.position.y = Math.max(eye + Math.sin(lift) * d, this.world.seaHeight(cam.position.x, cam.position.z, this.time) + (ski ? low : 3));
        cam.lookAt(this.a.copy(this.pos).setY(eye));
      } else {
        const late = (1 - this.arrive) ** 3;
        // While a new jet arrives, it closes in from behind the frame.
        cam.lookAt(this.a.copy(this.pos).addScaledVector(this.fwd, late * 30));
      }
      cam.fov = 46;
      // Sit the jet in the gap between the title, the specs and the hangar strip.
      cam.setViewOffset(this.W, this.H, tall ? 0 : this.W * 0.03, tall ? this.H * 0.075 : -this.H * (this.low ? 0.03 : 0.1), this.W, this.H);
      this.camReady = false;
      return;
    }
    cam.clearViewOffset();
    if (this.phase === "paused" && !this.battle?.online && (this.camReady || this.chase)) return;
    if (this.chase) {
      if (this.phase === "playing" && this.followMissile(this.chase, dt)) return;
      this.endChase();
    }
    if (this.low) return this.ride(dt);
    // Whoever watches a teammate, or the own wreck, does so from behind.
    const mode = this.alive ? this.camMode : this.camMode % 3;
    if (mode === 3) return this.sitInside(dt);
    const [back, up, fov] = [[27, 7.6, 62], [40, 11, 68], [19, 5.2, 58]][mode];
    this.e.set(this.pitch * 0.92, this.yaw, this.roll * 0.3);
    this.q.setFromEuler(this.e);
    if (!this.camReady) this.camQuat.copy(this.q);
    else this.camQuat.slerp(this.q, 1 - Math.exp(-dt * 6));
    this.camReady = true;
    const rush = clamp((this.speed - CRUISE) / 130, -0.6, 1);
    // Back from a wreck on the ground, or else the smoke would hide everything.
    const lost = !this.alive && !this.falls.has(this.craft.root) && !(this.battle && this.battle.watching >= 0);
    this.camBack = lost ? this.camBack + (1 - this.camBack) * (1 - Math.exp(-dt * 3.5)) : 0;
    this.camPos.set(0, up + this.camBack * 62, back + rush * 5 + this.burn * 8 + this.camBack * 150).applyQuaternion(this.camQuat).add(this.pos);
    const floor = Math.max(0, groundHeight(this.camPos.x, this.camPos.z)) + 7;
    this.camPos.y = Math.max(this.camPos.y, floor);
    const s = this.shake * this.shake * 1.5;
    cam.position.copy(this.camPos).add(this.a.set(rand(-s, s), rand(-s, s), rand(-s, s)));
    cam.quaternion.copy(this.camQuat);
    // On tall phone screens widen the view, so enemies at the sides stay visible.
    cam.fov = fov + rush * 9 + this.burn * 11 + (this.W < this.H ? 14 : 0);
    cam.updateProjectionMatrix();
  }

  /** The boat's camera: level behind the stern, so that every leap shows. Or through the eyes of the one at the helm. */
  private ride(dt: number): void {
    const cam = this.camera;
    const b = this.mount;
    const thrown = this.riding && !this.alive ? this.tour!.pose(this.craft.root) : null;
    const cut = !this.camReady;
    this.camReady = true;
    const s = this.shake * this.shake * 1.1;
    const tall = this.W < this.H;
    if (this.camMode === 3 && !thrown) {
      this.q.setFromEuler(this.e.set(b.pitch * (this.riding ? 0.85 : 0.6) - (this.riding ? 0.15 : 0.02), b.yaw, b.roll * 0.55));
      if (cut) this.camQuat.copy(this.q);
      else this.camQuat.slerp(this.q, 1 - Math.exp(-dt * 12));
      this.camPos.set(...this.eyes).multiplyScalar(this.riding ? BIKE_SCALE : 1).applyQuaternion(this.craft.root.quaternion).add(b.pos);
      // A little back from the visor, so that hands, bars and dials are in the picture.
      if (this.riding) this.camPos.add(this.a.set(0, 0.05, 0.2).applyQuaternion(this.camQuat));
      cam.fov = 74 + this.burn * 9 + (tall ? 12 : 0);
    } else {
      const [back, up, fov] = this.vessel.cams[this.camMode % 3];
      const { riding } = this;
      const near = back / 27;
      const turn = Math.atan2(Math.sin(b.yaw - this.camYaw), Math.cos(b.yaw - this.camYaw));
      this.camYaw += cut ? turn : turn * (1 - Math.exp(-dt * 3.6));
      const y = thrown ? thrown.y - 0.6 : b.pos.y;
      this.camY += (y - this.camY) * (cut ? 1 : 1 - Math.exp(-dt * (riding ? (b.air > 0.1 && y > this.camY ? 5 : 15) : !this.vessel.ski ? 1.7 : b.pos.y < this.camY ? 6.5 : 3.5)));
      const rush = clamp((this.speed - this.vessel.knots.cruise) / 50, -0.7, 1);
      if (riding) this.camTilt += ((thrown ? 0 : clamp(b.pitch, -0.6, 0.6) * 0.75) - this.camTilt) * (cut ? 1 : 1 - Math.exp(-dt * 5));
      const tip = riding ? this.camTilt : 0;
      // At the start it comes round from the front.
      const view = this.camYaw + (this.race?.view ?? 0);
      this.camQuat.setFromEuler(this.e.set((riding ? -0.16 : -0.15) + tip, view, b.roll * 0.2));
      const far = back + (rush * 3 + this.burn * 5) * Math.min(1, near);
      this.camPos.set(0, up - Math.sin(tip) * far, far).applyAxisAngle(this.a.set(0, 1, 0), view);
      this.camPos.add(this.a.set(thrown?.x ?? b.pos.x, this.camY, thrown?.z ?? b.pos.z));
      if (riding) {
        if (cut) this.camRoom = 1;
        this.clearView(thrown ?? this.pos, dt);
      }
      else this.camPos.y = Math.max(this.camPos.y, this.world.seaHeight(this.camPos.x, this.camPos.z, this.time) + this.vessel.low, groundHeight(this.camPos.x, this.camPos.z) + 6);
      cam.fov = fov + rush * 7 + this.burn * 10 + (tall ? 14 : 0);
    }
    cam.position.copy(this.camPos).add(this.a.set(rand(-s, s), rand(-s, s), rand(-s, s)));
    cam.quaternion.copy(this.camQuat);
    cam.updateProjectionMatrix();
  }

  /** Behind a bike there may be a wall or a slope: the camera comes closer and stays above the ground. */
  private clearView(at: V3, dt: number): void {
    const { town } = this.world;
    const to = this.a.copy(at).setY(at.y + 0.9);
    const free = (k: number): boolean => {
      const p = this.b.copy(to).lerp(this.camPos, k);
      return !town!.on || town!.touch(p.x, p.z, p.y, 0.4) === null;
    };
    let room = 1;
    if (town && !free(1)) {
      // The wall is found to the centimetre: coarse steps would make the picture jump.
      let [near, far] = [0.1, 1];
      for (let k = 0.85; k > 0.1; k -= 0.15) {
        if (free(k)) {
          near = k;
          break;
        }
        far = k;
      }
      for (let i = 0; i < 7; i += 1) {
        const k = (near + far) / 2;
        if (free(k)) near = k;
        else far = k;
      }
      room = near;
    }
    // In at once, out again slowly, or it would swing to and fro along a row of houses.
    this.camRoom = Math.min(room, this.camRoom + dt * 0.9);
    this.camPos.lerpVectors(to, this.camPos, this.camRoom);
    this.camPos.y = Math.max(this.camPos.y, this.tour!.floor(this.camPos.x, this.camPos.z) + this.vessel.low);
  }

  /** The cockpit view: the head follows the jet a moment late and is pushed about by turns. */
  private sitInside(dt: number): void {
    const cam = this.camera;
    this.e.set(this.pitch, this.yaw, this.roll * 0.8);
    this.q.setFromEuler(this.e);
    if (!this.camReady) this.camQuat.copy(this.q);
    else this.camQuat.slerp(this.q, 1 - Math.exp(-dt * 13));
    this.camReady = true;
    const s = this.shake * this.shake * 0.5 + this.burn * 0.05;
    this.camPos.set(0, 1.8, -2).applyQuaternion(this.craft.root.quaternion).add(this.pos);
    cam.position.copy(this.camPos).add(this.a.set(rand(-s, s), rand(-s, s), rand(-s, s)));
    cam.quaternion.copy(this.camQuat);
    cam.fov = 70 + this.burn * 9 + (this.W < this.H ? 12 : 0);
    cam.updateProjectionMatrix();
  }

  /** The missile camera: out to the side at launch, then behind, then back from the blast. False when it is over. */
  private followMissile(c: Chase, dt: number): boolean {
    const cam = this.camera;
    c.age += dt;
    let look = c.at;
    if (c.t < 0) {
      if (c.age > 7) return false;
      c.at.copy(c.m.p);
      c.dir.lerp(this.a.copy(c.m.v).normalize(), 1 - Math.exp(-dt * 7)).normalize();
      const k = clamp((c.age - 0.25) / 0.9, 0, 1);
      // It never sits straight behind: the fins, the flame and the trail stay in sight.
      const turn = 0.62 + (1 - k * k * (3 - 2 * k)) * 0.75;
      this.b.set(-c.dir.z, 0, c.dir.x).normalize();
      this.camPos.copy(c.at).addScaledVector(c.dir, -Math.cos(turn) * c.far).addScaledVector(this.b, Math.sin(turn) * c.far);
      this.camPos.y += 6.5;
      look = this.spot.copy(c.at).addScaledVector(c.dir, 6);
    } else {
      c.t += dt;
      if (c.t > BLAST_VIEW) return false;
      // Pull back, so the whole blast fits on the screen.
      const big = c.m.kind === "inferno" ? 330 : c.m.heavy ? 200 : 110;
      c.far = Math.max(c.far + (big - c.far) * (1 - Math.exp(-dt * 6)), big * 0.45);
      this.camPos.copy(c.at).addScaledVector(c.dir, -c.far);
      this.camPos.y += 5 + c.far * 0.16;
    }
    this.camPos.y = Math.max(this.camPos.y, Math.max(0, groundHeight(this.camPos.x, this.camPos.z)) + 7);
    const s = c.t >= 0 ? this.shake * this.shake * 1.5 : 0.05;
    cam.position.copy(this.camPos).add(this.a.set(rand(-s, s), rand(-s, s), rand(-s, s)));
    cam.up.set(0, 1, 0);
    cam.lookAt(look);
    cam.fov = this.W < this.H ? 72 : 58;
    cam.updateProjectionMatrix();
    return true;
  }

  /** Lowers the render resolution when frames run long, and raises it again when they don't. */
  private tune(raw: number): void {
    if ((this.phase !== "playing" && this.phase !== "menu") || document.hidden || raw > 0.25) return;
    if ((this.battle && this.battle.shade < 1) || this.race?.stage === "load") {
      // The land is being built behind a dark picture. That says nothing about the fight.
      this.rest = Math.max(this.rest, 0.8);
      this.mean = 1 / 60;
      return;
    }
    if (detail.phone) return this.tunePhone(raw);
    this.tuneDesk(raw);
  }

  /**
   * Computers: when pictures come late, one step down to what the graphics chip can manage. Never up again during
   * a flight, as every change is a small hitch; a flight with time to spare lets the next one start sharper.
   */
  private tuneDesk(raw: number): void {
    const clock = this.clock!;
    const full = this.W * this.H * Math.min(window.devicePixelRatio || 1, detail.ratio) ** 2;
    const place = `${this.phase === "menu" ? "menu-" : ""}${craftKind(this.jet)}`;
    if (place !== this.place) {
      if (this.place && this.span > 8) {
        const room = this.heavy > 0 ? fitting(this.scale, this.heavy, detail.least) : this.lateAll / this.span < 0.01 ? 1 : 0;
        const roof = (this.roofs.get(this.place) ?? 2) - 0.05;
        this.memory.set(this.place, Math.max(this.scale, Math.min(room, this.scale + 0.1, roof)), full);
        // So much time left that all edges could be drawn four times: that begins with the next visit.
        if (this.heavy > 0 && this.scale >= 1 && this.heavy < ROOM / 2.2) this.memory.edges = "full";
      }
      this.place = place;
      this.span = this.late = this.lateAll = 0;
      return this.sharpen(this.memory.get(place, full, detail.least) ?? this.scale, 1.2);
    }
    if ((this.rest -= raw) > 0) return;
    const late = raw > 0.0195 ? raw : 0;
    this.span += raw;
    this.lateAll += late;
    this.late += ((late ? 1 : 0) - this.late) * Math.min(1, raw * 2.5);
    this.heavy = this.heavy ? this.heavy + (clock.ms - this.heavy) * Math.min(1, raw * 0.4) : clock.ms;
    if (this.late < 0.15 || this.scale <= detail.least) return;
    // Late although the graphics chip has time to spare: fewer pixels would not help.
    if (clock.ms > 0 && clock.ms < 10.5) return;
    if (this.composer.renderTarget1.samples > 0) {
      // The costly edges go first: that saves the most and shows the least.
      this.memory.edges = "light";
      this.smooth(0);
      return this.sharpen(this.scale, 2.5);
    }
    this.roofs.set(place, this.scale);
    const next = clock.ms > 0 ? Math.min(this.scale - 0.05, fitting(this.scale, clock.ms, detail.least)) : this.scale - 0.1;
    this.sharpen(Math.max(detail.least, next), 1.5);
    this.memory.set(place, this.scale, full);
  }

  private sharpen(scale: number, rest: number): void {
    this.rest = rest;
    this.late = this.heavy = 0;
    this.clock?.reset();
    if (Math.abs(scale - this.scale) < 0.01) return;
    this.scale = scale;
    this.resize();
  }

  /** What suited this phone last time is where the next visit starts. */
  private keepPace(): void {
    try {
      store.setItem(PACE_KEY, `${this.scale.toFixed(2)},${this.lean}`);
    } catch {
      /* storage unavailable */
    }
  }

  private startPace(): void {
    // Few processor cores or little memory: a small phone, so it starts with a lighter picture.
    const small = (navigator.hardwareConcurrency || 8) <= 4 || ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 3;
    let [scale, lean] = small ? [0.6, 1] : [detail.scale, 0];
    try {
      const [s, l] = (store.getItem(PACE_KEY) ?? "").split(",").map(Number);
      if (s >= detail.least && s <= 1 && l >= 0 && l <= 2) [scale, lean] = [s, l];
    } catch {
      /* storage unavailable */
    }
    this.scale = scale;
    this.lean = lean;
    this.world.lush = [1, 0.7, 0.45][lean];
  }

  /**
   * Phones hold a steady rate first and get sharper only when there is room: the picture drops
   * within half a second, then climbs back step by step and remembers a step that was too much.
   */
  private tunePhone(raw: number): void {
    this.mean += (raw - this.mean) * 0.06;
    if ((this.rest -= raw) > 0) return;
    const beat = this.half ? 1 / 30 : 1 / 60;
    if (this.mean > beat * 1.2) {
      this.easy = 0;
      if ((this.slow += raw) < 0.4) return;
      if (this.trying) this.roof = this.scale - 0.02;
      if (this.planting) this.thin = this.lean + 1;
      this.planting = false;
      // If fewer pixels didn't help last time, the processor is the slow part: draw fewer things and keep the picture sharp.
      const vain = this.mean > this.cost * 0.93;
      this.cost = this.mean;
      if (vain && this.lean < 2) this.world.lush = [1, 0.7, 0.45][(this.lean += 1)];
      else if (this.scale > (vain ? 0.6 : detail.least + 0.01)) this.scale = Math.max(detail.least, this.scale - (this.mean > beat * 1.7 ? 0.18 : 0.09));
      else if (this.lean < 2) this.world.lush = [1, 0.7, 0.45][(this.lean += 1)];
      else if (!this.half && this.mean > beat * 1.45) {
        // Even the lightest picture runs at 30: that is the phone's own limit, in power saving for example. So it may look better again.
        this.half = true;
        this.scale = Math.max(this.scale, 0.65);
        this.cost = 9;
      }
    } else {
      this.slow = 0;
      if (this.easy > 2.5) this.trying = this.planting = false;
      if ((this.easy += raw) < (this.phase === "menu" ? 3 : 7) || this.mean > beat * 1.06) return;
      if (this.lean > this.thin && this.scale >= 0.7) {
        // Sharp enough: the trees that were left out may grow back first.
        this.world.lush = [1, 0.7, 0.45][(this.lean -= 1)];
        this.planting = true;
      } else if (this.scale >= 1 || this.scale + 0.09 > this.roof) return;
      else {
        this.scale = Math.min(1, this.scale + 0.09);
        this.trying = true;
      }
    }
    this.slow = this.easy = 0;
    this.keepPace();
    // New sizes take a moment to settle, and that moment says nothing about the speed.
    this.rest = 0.35;
    this.mean = beat;
    this.resize();
  }

  /* -------------------------------- Overlay ------------------------------- */

  /** Projects a world point. Returns false when it is behind the camera. */
  private project(p: V3, out: V3): boolean {
    out.copy(p).applyMatrix4(this.camera.matrixWorldInverse);
    const front = out.z < -1;
    out.applyMatrix4(this.camera.projectionMatrix);
    out.set((out.x * 0.5 + 0.5) * this.W, (0.5 - out.y * 0.5) * this.H, 0);
    return front;
  }

  /**
   * Paints everything a flight can show over its picture onto a canvas nobody sees: outside, with a full charge,
   * and in the cockpit. The browser prepares its brushes the first time each is used, and that takes a while.
   */
  public sketch(canvas: HTMLCanvasElement, step: number): void {
    const g = canvas.getContext("2d");
    if (!g || this.dead || this.phase !== "menu") return;
    const { canvas: real } = this.g;
    if (canvas.width !== real.width || canvas.height !== real.height) [canvas.width, canvas.height] = [real.width, real.height];
    g.setTransform(this.g.getTransform());
    const { g: brush, phase, alive, charge, camMode, banner, floats, foes, lock, lockT, mouse } = this;
    // One enemy ahead, held in the sights, and one behind, with an arrow pointing at it.
    const ahead = { pos: this.camera.getWorldDirection(new V3()).multiplyScalar(300).add(this.camera.position), r: 9, hp: 2, maxHp: 3, name: "BANDIT", model: "MIG-29", boss: false } as Foe;
    const behind = { ...ahead, pos: this.camera.getWorldDirection(new V3()).multiplyScalar(-300).add(this.camera.position) } as Foe;
    Object.assign(this, { foes: [ahead, behind], lock: ahead, lockT: step === 1 ? LOCK_TIME / 2 : LOCK_TIME, mouse: { ...mouse, on: true, x: this.W * 0.4, y: this.H * 0.4 } });
    Object.assign(this, { g, phase: "playing", alive: true, charge: step === 1 ? 0.4 : 1, camMode: step === 3 ? 3 : 0 });
    // Fading in first, which takes brushes of its own.
    this.banner = { title: "READY", sub: "TAKE-OFF", t: step === 1 ? 0.1 : 1, life: 3, color: "#c8f8ff" };
    this.floats = [{ text: "READY", color: "#ffd76a", size: 14, t: step === 1 ? 1.9 : 0.1, life: 2, world: null }];
    // The menu's camera looks at the craft from the side, where the gunsight would be out of the picture.
    this.project = (at, out) => {
      out.set(this.W * 0.5, this.H * 0.45, 0.5);
      return at !== behind.pos;
    };
    try {
      this.drawOverlay(0);
    } catch (error) {
      console.warn("The instruments could not be tried out.", error);
    }
    Reflect.deleteProperty(this, "project");
    Object.assign(this, { g: brush, phase, alive, charge, camMode, banner, floats, foes, lock, lockT, mouse });
  }

  /** For which width of the picture that has been done. */
  private written = 0;

  /**
   * Sights, names and messages over the picture. A browser stops for a moment when it writes in a new size or fills a
   * shape in a new way for the first time. `test` does all of that at once, where a card hides it.
   */
  private drawOverlay(dt: number, test = false): void {
    const g = this.g;
    g.clearRect(0, 0, this.W, this.H);
    if (!test && this.phase !== "playing" && this.phase !== "paused") return;
    if (this.battle?.loading) {
      if (this.written === this.W) return;
      this.written = this.W;
      test = true;
    }
    const p = new V3();
    const mono = (size: number, weight = 600): string => `${weight} ${CRAZY ? Math.max(11, size) : size}px "JetBrains Mono", ui-monospace, Consolas, monospace`;
    const text = (s: string, x: number, y: number, color: string): void => {
      g.strokeStyle = "rgba(2,6,14,0.8)";
      g.lineWidth = 3;
      g.strokeText(s, x, y);
      g.fillStyle = color;
      g.fillText(s, x, y);
    };
    /** Where the gun points. */
    const spot = (x: number, y: number, hot: boolean): void => {
      const grad = g.createRadialGradient(x, y, 0, x, y, 9);
      grad.addColorStop(0, "#ffffff");
      grad.addColorStop(0.42, "#ffffff");
      grad.addColorStop(0.5, hot ? "rgba(255,90,80,0.55)" : "rgba(190,240,255,0.5)");
      grad.addColorStop(1, "rgba(190,240,255,0)");
      g.fillStyle = grad;
      g.beginPath();
      g.arc(x, y, 9, 0, 6.283);
      g.fill();
    };
    const headline = (title: string, sub: string, color: string): void => {
      const size = this.race ? clamp(this.W * 0.032, 24, 44) : clamp(this.W * 0.05, 30, 62);
      const y = this.H * (this.race ? 0.235 : 0.37);
      const grad = g.createLinearGradient(0, 0, this.W, 0);
      grad.addColorStop(0, "rgba(2,6,14,0)");
      grad.addColorStop(0.5, "rgba(2,6,14,0.62)");
      grad.addColorStop(1, "rgba(2,6,14,0)");
      g.fillStyle = grad;
      g.fillRect(0, y - size, this.W, size * 2.1);
      g.font = `800 ${size}px "Space Grotesk", system-ui, sans-serif`;
      text(title, this.W / 2, y - size * 0.16, color);
      g.font = mono(clamp(this.W * 0.014, 11, 16), 700);
      text(sub, this.W / 2, y + size * 0.62, "#ffffff");
    };
    g.lineJoin = "round";
    g.textAlign = "center";
    g.textBaseline = "middle";
    const km = (d: number): string => `${(d / 300).toFixed(1)} KM`;
    const small = this.W < 640;
    if (test) {
      const [caps, all] = ["ABCDEFGHIJKLMNOPQRSTUVWXYZ 0123456789.", "ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789.,"];
      headline(all, all, "#ffffff");
      for (const size of [18, 20]) {
        g.font = mono(size, 800);
        text(caps, this.W / 2, this.H / 2, "#ffffff");
      }
      for (const [size, weight] of small ? [[9, 800], [8, 700], [9, 700]] : [[10.5, 800], [9, 700], [10.5, 700]]) {
        g.font = mono(size, weight);
        text(all, this.W / 2, this.H / 2, "#ffffff");
      }
      for (const turn of [0, 0.7]) {
        g.save();
        g.translate(this.W / 2, this.H / 2);
        g.rotate(turn);
        for (const shape of [[[11, 0], [-7, -8], [-3, 0], [-7, 8]], [[-5, -7], [5, -7], [0, -1]]]) {
          g.beginPath();
          for (const [x, y] of shape) g.lineTo(x, y);
          g.closePath();
          g.fill();
          g.stroke();
        }
        g.beginPath();
        g.arc(0, 0, 17, 0, 4 + turn * 4);
        g.fill();
        g.stroke();
        g.restore();
      }
      spot(this.W / 2, this.H / 2, false);
      return;
    }
    // Beside the touch controls the readings move in, clear of both thumbs.
    const pad = this.pad;

    const taken: Array<[number, number]> = [];
    const edge = (at: V3, color: string, label: string): void => {
      // Arrow on an ellipse, pointing the shortest way to turn.
      this.a.copy(at).applyMatrix4(this.camera.matrixWorldInverse);
      const w = Math.atan2(-this.a.y, this.a.x);
      const x = this.W / 2 + Math.cos(w) * this.W * (small ? 0.4 : 0.3);
      const y = this.H / 2 + Math.sin(w) * this.H * 0.27;
      g.save();
      g.translate(x, y);
      g.rotate(w);
      g.beginPath();
      g.moveTo(11, 0);
      g.lineTo(-7, -8);
      g.lineTo(-3, 0);
      g.lineTo(-7, 8);
      g.closePath();
      g.fillStyle = color;
      g.fill();
      g.strokeStyle = "rgba(2,6,14,0.8)";
      g.lineWidth = 1.5;
      g.stroke();
      g.restore();
      g.font = mono(9);
      const lx = x - Math.cos(w) * 24;
      let ly = y - Math.sin(w) * 20;
      if (this.battle) {
        // Targets and jets that lie the same way: one line for each.
        while (taken.some(([tx, ty]) => Math.abs(tx - lx) < 74 && Math.abs(ty - ly) < 12)) ly += 12;
        taken.push([lx, ly]);
      }
      text(label, lx, ly, color);
    };

    const c = this.chase;
    if (c) {
      const y = small ? this.H * 0.3 : this.H * 0.2;
      g.font = `800 ${small ? 20 : 28}px "Space Grotesk", system-ui, sans-serif`;
      text(`${c.name.toUpperCase()} MISSILE`, this.W / 2, y, c.color);
      g.font = mono(small ? 10 : 12, 700);
      const f = c.m.target;
      if (c.t < 0) text(f ? `${f.name} · ${km(f.pos.distanceTo(c.m.p))}` : "NO TARGET", this.W / 2, y + 26, "#ffffff");
      text(pad ? "TAP BACK TO RETURN" : small ? "TAP FIRE TO GO BACK" : `F OR CLICK = BACK TO ${this.low ? this.vessel.word : "JET"}`, this.W / 2, y + 44, "rgba(255,255,255,0.7)");
    }
    for (const f of this.foes) {
      if (f.hidden || (c && (c.t >= 0 || f !== c.m.target))) continue;
      const d = f.pos.distanceTo(c ? this.camera.position : this.pos);
      const front = this.project(f.pos, p);
      const on = front && p.x > 10 && p.x < this.W - 10 && p.y > 10 && p.y < this.H - 10;
      if (!on) {
        edge(f.pos, f.boss ? "#ffb648" : "#ff6a5a", km(d));
        continue;
      }
      const px = (f.r / d) * (this.H / (2 * Math.tan((this.camera.fov * Math.PI) / 360)));
      const top = p.y - Math.max(16, px * (f.boss && f.lev ? 1.35 : 1.1)) - 12;
      const y = Math.max(pad && this.W > this.H ? 84 : small ? 190 : 150, top);
      const w = f.boss ? 150 : 74;
      const hp = clamp(f.hp / f.maxHp, 0, 1);
      g.font = mono(f.boss ? 13 : 11, 700);
      text(f.name, p.x, y - 25, "#ff7a6c");
      g.font = mono(9.5);
      text(`${km(d)} · ${f.model}`, p.x, y - 12, "#ffb3a6");
      g.fillStyle = "rgba(2,6,14,0.7)";
      g.fillRect(p.x - w / 2 - 1, y - 4, w + 2, 6);
      g.fillStyle = hp > 0.5 ? "#ff5a4a" : "#ffb648";
      g.fillRect(p.x - w / 2, y - 3, w * hp, 4);

      if (f === this.lock) {
        const k = clamp(this.lockT / LOCK_TIME, 0, 1);
        const s = Math.max(17, px * 1.05) + (1 - k) * 34;
        g.strokeStyle = k >= 1 ? "#ff4a3a" : "#ffd76a";
        g.lineWidth = 2;
        g.beginPath();
        for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          g.moveTo(p.x + sx * s, p.y + sy * s * 0.55);
          g.lineTo(p.x + sx * s, p.y + sy * s);
          g.lineTo(p.x + sx * s * 0.55, p.y + sy * s);
        }
        g.stroke();
        if (k >= 1) {
          // Locked: a red glass hexagon with a turning ring.
          const h = clamp(px * 0.5, 15, 34);
          g.beginPath();
          for (let i = 0; i < 6; i += 1) g.lineTo(p.x + Math.sin((i * Math.PI) / 3) * h, p.y - Math.cos((i * Math.PI) / 3) * h);
          g.closePath();
          g.fillStyle = "rgba(255,40,60,0.28)";
          g.fill();
          g.strokeStyle = "#ff3a4c";
          g.lineWidth = 2.5;
          g.stroke();
          g.beginPath();
          for (let i = 0; i < 3; i += 1) {
            const w = this.time * 2 + (i * Math.PI * 2) / 3;
            g.moveTo(p.x + Math.cos(w) * h * 0.55, p.y + Math.sin(w) * h * 0.55);
            g.arc(p.x, p.y, h * 0.55, w, w + 1.2);
          }
          g.stroke();
          g.font = mono(9.5, 700);
          text(f === this.pinned ? "TARGET LOCK" : "LOCK", p.x, p.y + s + 10, "#ff6a5a");
        }
      }
    }
    for (const b of c ? [] : this.buoys) {
      const at = this.c.copy(b.root.position);
      at.y += 34;
      const at2 = at.clone();
      const d = at2.distanceTo(this.pos);
      const color = b.relay ? "#ffc266" : "#ff8aa5";
      const name = b.relay ? "RELAY BUOY" : "JAMMER";
      if (!this.project(at2, p) || p.x < 20 || p.x > this.W - 20 || p.y < 20 || p.y > this.H - 20) {
        edge(at2, color, `${name} ${km(d)}`);
        continue;
      }
      g.save();
      g.translate(p.x, p.y);
      g.rotate(Math.PI / 4);
      g.strokeStyle = color;
      g.lineWidth = 2;
      g.strokeRect(-6, -6, 12, 12);
      g.restore();
      g.font = mono(9.5, 700);
      text(`${name} · ${km(d)}`, p.x, p.y - 18, color);
      if (b.hp < b.maxHp) {
        g.fillStyle = color;
        g.fillRect(p.x - 25, p.y + 14, 50 * clamp(b.hp / b.maxHp, 0, 1), 3);
      }
    }
    g.font = mono(9);
    for (const k of c ? [] : this.pickups) if (this.project(k.mesh.position, p)) text(PICKUP_LOOK[k.type].tag, p.x, p.y - 18, PICKUP_LOOK[k.type].color);

    if (this.battle && !this.battle.loading) this.battle.paint({ g, W: this.W, H: this.H, small, pad, time: this.time, project: (at, out) => this.project(at, out), edge, text, mono }, this.pos, this.fwd, this.speed, this.lock ? (this.lock as Foe & { seat: number }).seat : -1);
    // Behind the loading card as well: the first map and dial ever drawn make the browser stop for a moment.
    if (this.race) {
      this.race.paint(g, this.W, (at, out) => this.project(at, out), mono);
      if (!this.race.free) this.tour!.paint(g, this.W, this.H, { pad, small, nitro: this.nitro, burning: this.burning, crazy: CRAZY, riders: this.race.marks, gate: this.race.gate(this.c), time: this.time });
    }
    if (this.alive && !c && !this.race && (!this.battle || this.battle.free)) {
      // Gunsight, with charge ring.
      this.aim(this.a);
      this.project(this.b.copy(this.pos).addScaledVector(this.a, this.aimDist), p);
      const hot = this.lock !== null && this.lockT >= LOCK_TIME;
      const pit = this.camMode === 3 && !this.low;
      // A boat has no height to read, but the leap it is in.
      const alt = this.afloat ? `AIR ${this.ship.lift.toFixed(1)} M` : `ALT ${Math.round(this.pos.y * 3)} M`;
      if (pit) this.gunsight(g, p, hot, mono);
      else {
        g.strokeStyle = hot ? "#ff6a5a" : "rgba(200,248,255,0.95)";
        g.lineWidth = 1.8;
        g.beginPath();
        // Corner brackets around a glowing dot, with a tick on each side.
        const half = clamp(Math.min(this.H * 0.045, this.W * 0.06), 20, 42);
        const arm = half * 0.42;
        for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          g.moveTo(p.x + sx * half, p.y + sy * (half - arm));
          g.lineTo(p.x + sx * half, p.y + sy * half);
          g.lineTo(p.x + sx * (half - arm), p.y + sy * half);
        }
        for (const [sx, sy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          g.moveTo(p.x + sx * half * 0.72, p.y + sy * half * 0.72);
          g.lineTo(p.x + sx * (half + 5), p.y + sy * (half + 5));
        }
        g.stroke();
        spot(p.x, p.y, hot);
        if (this.charge > 0.05) {
          g.strokeStyle = this.charge >= 1 ? "#ff3b2a" : "#ffb09a";
          g.lineWidth = 3;
          g.beginPath();
          g.arc(p.x, p.y, half * 0.6, -1.571, -1.571 + 6.283 * this.charge);
          g.stroke();
          if (this.charge >= 1) {
            g.font = mono(small ? 9.5 : 11, 800);
            text("POWER MISSILE READY", p.x, p.y + half + 18, "#ffb09a");
          }
        }
      }
      if (this.mouse.on) {
        // A dot under the cursor, and a small mark where the nose points now.
        const n = this.nose(this.c);
        g.strokeStyle = "rgba(255,255,255,0.55)";
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(n.x - 9, n.y + 5);
        g.lineTo(n.x, n.y - 3);
        g.lineTo(n.x + 9, n.y + 5);
        g.stroke();
        g.beginPath();
        g.arc(this.mouse.x, this.mouse.y, 4.5, 0, 6.283);
        g.strokeStyle = "#ffd76a";
        g.lineWidth = 2;
        g.stroke();
      }
      if (!pit && pad && this.W > this.H) {
        // Both readings on the left: the right thumb's buttons need the other side, and the nitro button is its own gauge.
        g.font = mono(12, 700);
        g.textAlign = "right";
        const x = this.W / 2 - 122;
        // Very small phones have the auto buttons at that height.
        const y = this.H * 0.5 - (this.W < 640 ? 32 : 0);
        text(`${Math.round(this.kmh)} KM/H`, x, y - 9, "#c8f8ff");
        text(alt, x, y + 9, "#c8f8ff");
        g.textAlign = "center";
      } else if (!pit) {
        g.font = mono(small ? 10 : 12, 700);
        // On tall phones the missile column stands below these readings.
        const y = this.W < this.H ? Math.min(this.H * 0.5, this.H - 470) : this.H * 0.5;
        const off = Math.min(this.W * 0.36, 330);
        g.textAlign = "right";
        const left = this.W / 2 - off + 40;
        text(`${Math.round(this.kmh)} KM/H`, left, y, "#c8f8ff");
        // Nitro tank.
        const wide = small ? 58 : 84;
        g.fillStyle = "rgba(2,6,14,0.7)";
        g.fillRect(left - wide - 1, y + 13, wide + 2, 8);
        g.fillStyle = this.burning ? "#ff8a2a" : this.nitro > 0.15 ? "#4ab4ff" : "#7a8794";
        g.fillRect(left - wide * this.nitro, y + 14, wide * this.nitro, 6);
        g.font = mono(small ? 8 : 9, 700);
        text(small ? "NITRO" : "NITRO · SHIFT", left, y + 31, this.burning ? "#ffc08a" : "#a8dcff");
        g.font = mono(small ? 10 : 12, 700);
        g.textAlign = "left";
        text(alt, this.W / 2 + off - 40, y, "#c8f8ff");
        g.textAlign = "center";
      }
      if (this.pullUp > 0.5 && Math.sin(this.time * 14) > -0.2) {
        g.font = mono(20, 800);
        text(this.afloat ? "LAND AHEAD" : "PULL UP", this.W / 2, this.H * 0.66, "#ff5a4a");
      }
      if (this.pointer) {
        const o = this.input.getBoundingClientRect();
        const { x0, y0, x, y: y1 } = this.pointer;
        const reach = Math.min(110, Math.min(this.W, this.H) * 0.2);
        const l = Math.hypot(x - x0, y1 - y0);
        const c = l > reach ? reach / l : 1;
        g.strokeStyle = "rgba(200,248,255,0.4)";
        g.lineWidth = 1.5;
        g.beginPath();
        g.arc(x0 - o.left, y0 - o.top, reach * 0.62, 0, 6.283);
        g.stroke();
        g.fillStyle = "rgba(200,248,255,0.45)";
        g.beginPath();
        g.arc(x0 - o.left + (x - x0) * c * 0.62, y0 - o.top + (y1 - y0) * c * 0.62, 17, 0, 6.283);
        g.fill();
      }
    }

    const live = this.phase === "playing" ? dt : 0;
    let row = 0;
    for (let i = this.floats.length - 1; i >= 0; i -= 1) {
      const f = this.floats[i];
      f.t += live;
      if (f.t >= f.life) {
        this.floats.splice(i, 1);
        continue;
      }
      g.globalAlpha = Math.min(1, (f.life - f.t) * 3);
      g.font = mono(f.size, 800);
      if (f.world) {
        if (this.project(f.world, p)) text(f.text, p.x, p.y - f.t * 40, f.color);
      } else {
        // On the road they hang high, newest first, and never in front of what comes.
        if (!this.race) text(f.text, this.W / 2, this.H * 0.4 - row * 26 - f.t * 12, f.color);
        else if (row < 3) text(f.text, this.W / 2, this.H * 0.34 + row * f.size * 1.25, f.color);
        row += 1;
      }
    }
    g.globalAlpha = 1;
    if (this.banner) {
      const b = this.banner;
      b.t += live;
      const k = Math.min(1, b.t * 4, (b.life - b.t) * 3);
      if (b.t >= b.life) this.banner = null;
      else {
        g.globalAlpha = clamp(k, 0, 1);
        headline(b.title, b.sub, b.color);
        g.globalAlpha = 1;
      }
    }
  }

  /** Everything the cockpit's gunsight glass shows, in green light: ring, horizon, heading, speed and height. */
  private gunsight(g: CanvasRenderingContext2D, p: V3, hot: boolean, mono: (size: number, weight?: number) => string): void {
        const small = this.W < 640 || this.H < 480;
    const { W, H } = this;
    const [cx, cy] = [W / 2, H / 2];
    const unit = Math.min(H, W * 0.8);
    g.save();
    // Glows in the dark; against a bright sky a dark edge keeps it readable instead.
    const bright = this.world.look.horizon[1] * this.exposure > 0.28;
    const halo = bright ? "rgba(0,22,8,0.95)" : "rgba(40,255,110,0.55)";
    g.shadowColor = halo;
    // Blurred shadows are slow to draw on phones; a hard one does.
    g.shadowBlur = detail.phone ? 0 : bright ? 3 : 5;
    if (detail.phone) g.shadowOffsetX = g.shadowOffsetY = 1;
    const INK = bright ? "#b4ffc4" : "#8dffa6";
    g.fillStyle = g.strokeStyle = INK;
    // Pitch ladder: true to the world outside, so the zero line lies on the horizon.
    const per = H / 2 / Math.tan((this.camera.fov * Math.PI) / 360);
    const wide = unit * 0.3;
    this.e.setFromQuaternion(this.camera.quaternion, "YXZ");
    g.save();
    g.beginPath();
    g.rect(cx - wide, cy - unit * 0.24, wide * 2, unit * 0.44);
    g.clip();
    g.translate(cx, cy);
    g.rotate(this.e.z);
    g.globalAlpha = 0.62;
    g.lineWidth = 1.4;
    g.font = mono(small ? 8 : 10, 600);
    g.beginPath();
    for (let k = -6; k <= 6; k += 1) {
      const a = (k * 10 * Math.PI) / 180 - this.e.x;
      if (Math.abs(a) > 0.6) continue;
      const y = -Math.tan(a) * per;
      const [i, o] = k ? [unit * 0.14, unit * 0.2] : [unit * 0.13, unit * 0.27];
      for (const s of [-1, 1]) {
        g.moveTo(s * i, y);
        g.lineTo(s * o, y);
        if (k) g.lineTo(s * o, y + Math.sign(k) * 6);
        if (k) g.fillText(String(Math.abs(k * 10)), s * (o + 12), y);
      }
    }
    g.stroke();
    g.restore();
    g.globalAlpha = 1;

    // The ring around the aiming point; it closes in once a target is locked.
    const R = clamp(unit * 0.092, 34, 88);
    g.lineWidth = 2;
    g.beginPath();
    g.arc(p.x, p.y, R, 0, 6.283);
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * 6.283;
      const l = i % 3 ? 0.09 : 0.2;
      g.moveTo(p.x + Math.cos(a) * R, p.y + Math.sin(a) * R);
      g.lineTo(p.x + Math.cos(a) * R * (1 - l), p.y + Math.sin(a) * R * (1 - l));
    }
    g.stroke();
    g.globalAlpha = 0.5;
    g.lineWidth = 1.2;
    g.beginPath();
    for (const s of [0, 1]) {
      const a = this.time * 0.5 + s * Math.PI;
      g.moveTo(p.x + Math.cos(a) * R * 1.18, p.y + Math.sin(a) * R * 1.18);
      g.arc(p.x, p.y, R * 1.18, a, a + 1.9);
    }
    g.stroke();
    g.globalAlpha = 1;
    g.strokeStyle = g.fillStyle = hot ? "#ff5a44" : INK;
    g.shadowColor = hot ? "rgba(255,60,40,0.7)" : halo;
    g.lineWidth = 2;
    g.beginPath();
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      g.moveTo(p.x + x * 7, p.y + y * 7);
      g.lineTo(p.x + x * R * 0.36, p.y + y * R * 0.36);
    }
    g.stroke();
    g.beginPath();
    g.arc(p.x, p.y, 2.6, 0, 6.283);
    g.fill();
    g.textAlign = "center";
    if (this.charge > 0.05) {
      g.strokeStyle = g.fillStyle = this.charge >= 1 ? "#ff5a44" : "#ffc06a";
      g.lineWidth = 4;
      g.beginPath();
      g.arc(p.x, p.y, R * 0.8, -1.571, -1.571 + 6.283 * this.charge);
      g.stroke();
      if (this.charge >= 1) {
        g.font = mono(small ? 9 : 11, 800);
        g.fillText("RELEASE: POWER MISSILE", p.x, p.y + R + 16);
      }
    }
    g.fillStyle = g.strokeStyle = INK;
    g.shadowColor = halo;

    // Heading tape above, speed and height beside it, load and Mach below.
    const top = cy - (W < H ? 128 : unit * 0.27);
    const span = unit * 0.22;
    const head = this.heading;
    g.font = mono(small ? 8 : 10, 600);
    g.save();
    g.beginPath();
    g.rect(cx - span, top - 30, span * 2, 44);
    g.clip();
    for (let d = Math.ceil((head - 32) / 5) * 5; d <= head + 32; d += 5) {
      const x = cx + ((d - head) / 30) * span;
      const big = d % 10 === 0;
      g.fillRect(x - 0.7, top + (big ? 2 : 6), 1.4, big ? 10 : 6);
      if (big && Math.abs(d - head) > 6) g.fillText(String(((d % 360) + 360) % 360).padStart(3, "0"), x, top - 6);
    }
    g.restore();
    const cell = (s: string, x: number, y: number, w: number, warn = false): void => {
      const h = small ? 17 : 22;
      g.fillStyle = "rgba(4,20,10,0.55)";
      g.fillRect(x - w / 2, y - h / 2, w, h);
      g.fillStyle = g.strokeStyle = warn ? "#ff5a44" : INK;
      g.lineWidth = 1.5;
      g.strokeRect(x - w / 2, y - h / 2, w, h);
      g.font = mono(small ? 11 : 14, 700);
      g.fillText(s, x, y + 1);
      g.fillStyle = g.strokeStyle = INK;
    };
    cell(String(Math.round(head) % 360).padStart(3, "0"), cx, top - 8, small ? 40 : 50);
    const side = unit * (W < H ? 0.26 : 0.33);
    cell(String(Math.round((this.speed * 4.6) / 5) * 5), cx - side, cy, small ? 48 : 62);
    cell(String(Math.round((this.pos.y * 3) / 5) * 5), cx + side, cy, small ? 48 : 62, this.pullUp > 0.5);
    g.font = mono(small ? 8 : 10, 700);
    g.fillText("KM/H", cx - side, cy - (small ? 15 : 19));
    g.fillText("ALT M", cx + side, cy - (small ? 15 : 19));
    g.fillText(`M ${((this.speed * 4.6) / 1225).toFixed(2)}`, cx - side, cy + (small ? 17 : 22));
    g.fillText(`G ${this.gLoad.toFixed(1)}`, cx - side, cy + (small ? 28 : 36));
    g.fillText(RACK[this.rackPick]?.name.toUpperCase() ?? "", cx + side, cy + (small ? 17 : 22));
    if (this.autoFly) g.fillText("AUTO PILOT", cx + side, cy + (small ? 28 : 36));
    g.restore();
  }

  /* ---------------------------------- HUD --------------------------------- */

  private sound(name: SfxName, at: V3, pitch: number): void {
    this.a.copy(at).applyMatrix4(this.camera.matrixWorldInverse);
    this.sfx.play(name, pitch, clamp(this.a.x / Math.max(80, Math.abs(this.a.z)), -0.8, 0.8), this.a.length());
  }

  /** A place as the radar shows it: 1 is its edge, up is ahead. */
  private scope(px: number, pz: number): [number, number] {
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    const dx = (px - this.pos.x) / RADAR;
    const dz = (pz - this.pos.z) / RADAR;
    return [dx * c - dz * s, dx * s + dz * c];
  }

  private rings(): HudState["rings"] {
    if (!this.battle || this.battle.loading) return undefined;
    const { zone } = this.battle.room.match;
    const ring = (z: { x: number; z: number; wide: number }): { x: number; y: number; r: number } => {
      const [x, y] = this.scope(z.x, z.z);
      return { x: Math.round(x * 50) / 50, y: Math.round(y * 50) / 50, r: Math.round((z.wide / RADAR) * 50) / 50 };
    };
    return [ring(zone), ring(zone.next)];
  }

  private blips(): HudState["blips"] {
    const out: HudState["blips"] = [];
    const push = (p: V3, k: number): void => {
      let [x, y] = this.scope(p.x, p.z);
      const l = Math.hypot(x, y);
      if (l > 1) {
        x /= l;
        y /= l;
      }
      out.push({ x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, k });
    };
    if (this.battle) {
      this.battle.blips(push);
      return out;
    }
    for (const f of this.foes) push(f.pos, f.boss ? 1 : 0);
    for (const b of this.buoys) push(b.root.position, 2);
    for (const p of this.pickups) push(p.mesh.position, 3);
    for (let i = 0; i < this.wings; i += 1) push(this.dronePos[i], 4);
    return out;
  }

  private hud(force: boolean): void {
    const boss = this.foes.find((f) => f.boss);
    const inBoss = this.stage === "boss" || this.stage === "warn";
    const left = (k: keyof typeof CD): number => 1 - this.cd[k] / CD[k];
    const h: HudState = {
      score: this.score, best: this.best, sector: this.level, mode: inBoss ? "boss" : "sector",
      progress: inBoss ? (boss ? clamp(boss.hp / boss.maxHp, 0, 1) : 1) : clamp(this.kills / this.target, 0, 1),
      kills: this.kills, target: this.target, totalKills: this.totalKills, hull: Math.max(0, this.hull), maxHull: this.maxHull, chain: this.chain, weapon: this.weapon,
      newBest: this.newBest, hasFired: this.hasFired, charge: this.charge, missile: clamp(1 - this.missileT / this.missileGap, 0, 1),
      scatter: left("scatter"), nova: left("nova"), barrage: left("barrage"), thunder: left("thunder"),
      wingman: this.wings > 0, drones: this.wings, buoys: this.jammers, od: Math.ceil(this.overdrive), ghost: Math.ceil(this.ghost), magnet: Math.ceil(this.magnet),
      acc: this.shots > 0 ? Math.min(100, Math.round((50 * this.hits) / this.shots)) : 100, time: Math.floor(this.runTime),
      xp: clamp(this.xp / this.xpNeed, 0, 1), pilotLv: this.pilotLv, mote: false, bossKills: this.bossKills, boss: boss?.name, pipMode: this.pipMode, plan: [...this.plan],
      blips: this.blips(), rings: this.rings(), act: actForSector(this.level), comms: this.comms, rank: this.rank, missileTier: this.missileTier, laserLv: this.laserLv,
      rack: { pick: this.rackPick, ready: RACK.map((x, i) => Math.round(50 * (1 - this.rackT[i] / x.reload)) / 50), view: this.chaseOn, watching: this.chase !== null },
      weather: LOOKS[this.weather].name,
      battle: this.battle?.hud,
      race: this.race ? { ...this.race.hud, nitro: Math.round(this.nitro * 25) / 25, burning: this.burning, jump: this.tour!.bike.air < 0.25 } : undefined,
      pad: this.pad ? { autoFly: this.autoFly, autoShot: this.autoShot, nitro: Math.round(this.nitro * 25) / 25, burning: this.burning, locked: this.lock !== null && this.lockT >= LOCK_TIME, jump: this.low && this.vessel.jump > 0 ? this.ship.air < 0.25 : undefined } : undefined,
      pit: this.camMode !== 3 || this.low ? undefined : {
        kmh: Math.round((this.speed * 4.6) / 5) * 5, alt: Math.round((this.pos.y * 3) / 10) * 10, g: Math.round(this.gLoad * 2) / 2, nitro: Math.round(this.nitro * 50) / 50, burning: this.burning,
        lock: this.lock ? this.lock.name : "", locked: this.lock !== null && this.lockT >= LOCK_TIME, autoFly: this.autoFly, autoShot: this.autoShot, night: this.nightOn,
      },
    };
    const key = JSON.stringify(h);
    if (!force && key === this.hudKey) return;
    this.hudKey = key;
    this.callbacks.onHud(h);
  }
}

