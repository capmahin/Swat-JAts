import type { RackState } from "./rack";
import type { BattleHud } from "../battle/board";
import type { RaceHud } from "../race/career";
export type PlanPerk = "ironhull" | "hotguns" | "fastcap" | "deepracks" | "scavenger" | "uplink";

export const PLAN_PERKS: ReadonlyArray<{ id: PlanPerk; name: string; desc: string }> = [
  { id: "ironhull", name: "Iron Hull", desc: "+1 hull this run" },
  { id: "hotguns", name: "Hot Guns", desc: "+12% damage" },
  { id: "fastcap", name: "Fast Capacitors", desc: "Power missile charges 20% faster" },
  { id: "deepracks", name: "Deep Racks", desc: "Missiles reload 15% faster" },
  { id: "scavenger", name: "Scavenger", desc: "+40% salvage payout" },
  { id: "uplink", name: "Combat Uplink", desc: "+25% pilot XP" },
];

export type UpgradeKey = "hull" | "dmg" | "charge" | "msl" | "xp" | "relic";

/** Persistent hangar meta-progression (salvage upgrades), saved across runs. */
export interface MetaState {
  salvage: number;
  lv: Record<UpgradeKey, number>;
}

export type Phase = "menu" | "playing" | "paused" | "gameover" | "ending";

export type HudMode = "sector" | "boss";

export interface HudState {
  score: number;
  best: number;
  sector: number;
  mode: HudMode;
  progress: number;
  kills: number;
  target: number;
  totalKills: number;
  hull: number;
  maxHull: number;
  chain: number;
  weapon: number;
  newBest: boolean;
  hasFired: boolean;
  /** 0..1 charge built up while the fire control is held. */
  charge: number;
  /** 0..1 readiness of the homing missile pods. */
  missile: number;
  /** Cooldown readiness for the M / N / B weapons: 1 = ready. */
  scatter: number;
  nova: number;
  barrage: number;
  /** Readiness of the V Thunderstrike super-weapon (1 = ready). */
  thunder: number;
  /** Whether the support wingman has linked up (from Sector 02). */
  wingman: boolean;
  /** How many support drones fly along (3D game only). */
  drones?: number;
  /** Jammer buoys silenced this run (of six hidden across Acts I–III). */
  buoys: number;
  /** Active relic timers in seconds: overdrive / ghost / magnet. */
  od: number;
  ghost: number;
  magnet: number;
  /** Cannon accuracy % and elapsed run seconds (results screen). */
  acc: number;
  time: number;
  /** Pilot XP progress 0..1 toward the next level, current level, MOTE online. */
  xp: number;
  pilotLv: number;
  mote: boolean;
  /** Bosses destroyed this run; PIP wingman mode 0 FORM · 1 HUNT · 2 GUARD. */
  bossKills: number;
  /** Name of the boss in the fight, in the 3D game. */
  boss?: string;
  pipMode: number;
  /** Active sortie-plan perk ids (up to two). */
  plan: string[];
  /** Normalized radar contacts around the player. */
  blips: Array<{ x: number; y: number; k: number }>;
  /** Circles on the radar, in the same measure: the zone of Team Battle, and where it closes to. */
  rings?: Array<{ x: number; y: number; r: number }>;
  /** Current story act (1–4). */
  act: number;
  /** Current radio transmission shown as an in-flight comms toast. */
  comms: string;
  /** Pilot rank: rises every time a sector boss is destroyed. */
  rank: number;
  /** Missile pod tier (I..V). */
  missileTier: number;
  /** Power missile (classic: laser) level (I..VIII). */
  laserLv: number;
  /** Missile menu; the classic game has none. */
  rack?: RackState;
  /** Name of the present weather, in the 3D game. */
  weather?: string;
  /** What the touch controls show; only there while they are on screen. */
  pad?: { autoFly: boolean; autoShot: boolean; nitro: number; burning: boolean; locked: boolean; /** On the water only: whether it can jump now. */ jump?: boolean };
  /** Team Battle; only there while one is flown. */
  battle?: BattleHud;
  /** A race; only there while one is ridden. */
  race?: RaceHud;
  /** What the cockpit panels show; only there while sitting in the cockpit. */
  pit?: PitState;
}

export interface PitState {
  kmh: number;
  alt: number;
  /** Load on the wings, in g. */
  g: number;
  nitro: number;
  burning: boolean;
  /** Name of the enemy in the sights, and whether the lock is complete. */
  lock: string;
  locked: boolean;
  autoFly: boolean;
  autoShot: boolean;
  night: boolean;
}

export const INITIAL_HUD: HudState = {
  score: 0,
  best: 0,
  sector: 1,
  mode: "sector",
  progress: 0,
  kills: 0,
  target: 10,
  totalKills: 0,
  hull: 3,
  maxHull: 3,
  chain: 1,
  weapon: 1,
  newBest: false,
  hasFired: false,
  charge: 0,
  missile: 0,
  scatter: 1,
  nova: 1,
  barrage: 1,
  thunder: 1,
  wingman: false,
  buoys: 0,
  act: 1,
  od: 0,
  ghost: 0,
  magnet: 0,
  acc: 100,
  time: 0,
  blips: [],
  xp: 0,
  pilotLv: 1,
  mote: false,
  bossKills: 0,
  pipMode: 0,
  plan: [],
  comms: "",
  rank: 1,
  missileTier: 1,
  laserLv: 1,
};
