import { Sfx, type SfxName } from "./audio";
import { store } from "./portal";
import { GRADES, mixGrade, type Grade } from "./grading";
import { BULLET_KIND, InstancedLayer, type Blocker, type FieldView, type LightBeam } from "./instancing";
import {
  AMBIENT_LINES,
  BOSS_LINES,
  ENDINGS,
  actForSector,
  beatForSector,
  type EndingId,
} from "./story";
import type { HudState, MetaState, Phase, PlanPerk } from "./types";
import {
  COLORS,
  FONT_DISPLAY,
  FONT_MONO,
  drawBossVector,
  drawBuoyVector,
  drawEnemyVector,
  drawSupportDrone,
  drawMissile,
  drawPickupVector,
  drawPlayerShip,
  hullMaterial,
  jetStyle,
  setHullMaterials,
  shipGlow,
  skinFor,
  SHIP_JETS,
  type JetStyle,
  trace,
  withAlpha,
  type EnemyArtType,
  type PickupArtType,
  type ShipArt,
  type Pt,
} from "./vector";

const BASE_H = 960;
/** Widest world we ever simulate; shorter frames crop the vertical field instead. */
const MAX_WORLD_W = 1450;
const TAU = Math.PI * 2;
const PLAYER_SPEED = 660;
const MAX_PARTICLES = 460;
const BEAM_LIFE = 0.46;
/** Auto-missile launch interval by missile tier (I..VII). */
const MISSILE_INTERVAL: readonly number[] = [0, 2.7, 2.15, 1.75, 1.4, 1.1, 0.9, 0.72];
/** Highest cannon mark / missile tier / hull / laser level the pilot can reach. */
const MAX_MARK = 7;
const MAX_HULL = 6;
const MAX_LASER = 10;
const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
const roman = (n: number): string => ROMAN[n] ?? String(n);
/** Cooldowns for the three special weapons (M / N / B). */
const SCATTER_CD = 1.45;
const NOVA_CD = 6.5;
const BARRAGE_CD = 5;
/** Orbital thunderstrike — the heaviest weapon in the arsenal. */
const THUNDER_CD = 11.5;
const BEST_KEY = "vectorline.best.v1";

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));
const rand = (min: number, max: number): number => min + Math.random() * (max - min);
const pad2 = (value: number): string => String(value).padStart(2, "0");

/** Additive radial light used for bloom, flares and panel glows. */
function radialGlow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  stops: ReadonlyArray<readonly [number, string]>,
): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  for (const [at, color] of stops) g.addColorStop(at, color);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** Cheap soft light disc; relies on the caller's blend mode. */
function softCircle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
  alpha: number,
): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = withAlpha(color, alpha);
  ctx.fill();
}
type LevelPhase = "intro" | "combat" | "boss" | "clear";
type EnemyType = "drone" | "dart" | "splitter" | "shard" | "turret" | "wasp" | "marauder" | "dogfighter" | "boss";
type NormalEnemyType = Exclude<EnemyType, "boss">;
type ParticleKind = "streak" | "dot" | "smoke" | "fire";
type BannerTone = "player" | "enemy";

interface Player {
  x: number;
  y: number;
  vx: number;
  vy: number;
  weapon: number;
  hull: number;
  maxHull: number;
  fireTimer: number;
  invuln: number;
  hurt: number;
  alive: boolean;
  tilt: number;
}

interface Enemy {
  type: EnemyType;
  x: number;
  y: number;
  baseX: number;
  vx: number;
  vy: number;
  speed: number;
  hSpeed: number;
  amp: number;
  freq: number;
  sway: number;
  seed: number;
  hoverY: number;
  hp: number;
  maxHp: number;
  r: number;
  score: number;
  age: number;
  rot: number;
  rotSpeed: number;
  flash: number;
  shootTimer: number;
  shootInterval: number;
  bulletSpeed: number;
  entered: boolean;
  patternIndex: number;
  patternTimer: number;
  bossIndex: number;
  targetY: number;
  /** Boss phase 0..2; rises as the Leviathan is worn down. */
  phase: number;
  /** True for Cantor-01, the habit-mirroring command craft (every 10th sector). */
  cantor?: boolean;
  dartT?: number;
  /** Tentacle-slam telegraph timer and target column. */
  slamT?: number;
  slamX?: number;
}

interface PBullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  damage: number;
  kind: "cannon" | "pellet" | "wing";
}

interface EBullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  kind: "aimed" | "orb";
  rot: number;
}

interface Pickup {
  x: number;
  baseX: number;
  y: number;
  vy: number;
  t: number;
  seed: number;
  type: PickupArtType;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  len: number;
  width: number;
  color: string;
  kind: ParticleKind;
  drag: number;
  gravity: number;
}

interface Shockwave {
  x: number;
  y: number;
  r: number;
  vr: number;
  life: number;
  maxLife: number;
  color: string;
  sides: number;
  rot: number;
  rotSpeed: number;
  width: number;
}

interface Burst {
  x: number;
  y: number;
  r0: number;
  r1: number;
  life: number;
  maxLife: number;
  color: string;
  rot: number;
  spin: number;
  spikes: number;
}

interface Missile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Rotation for drawMissile, where local +y is the direction of travel. */
  angle: number;
  life: number;
  trail: number;
  smoke: number;
  seed: number;
  homing: boolean;
  dmg: number;
  splash: number;
  bossDmg: number;
  /** Rail-ride time before ignition (launch animation). */
  age: number;
  anchor: number;
  fan: number;
}

interface Buoy {
  kind: "relay" | "jammer";
  x: number;
  baseX: number;
  y: number;
  hoverY: number;
  hp: number;
  maxHp: number;
  r: number;
  t: number;
  flash: number;
}

interface Mine {
  x: number;
  y: number;
  t: number;
  armT: number;
}

interface Strike {
  x: number;
  y: number;
  /** Seconds until the bolt lands. */
  delay: number;
  life: number;
  maxLife: number;
  radius: number;
  dmg: number;
  bossDmg: number;
  hit: boolean;
  seed: number;
}

interface Wingman {
  x: number;
  y: number;
  fireTimer: number;
  /** Bobbing phase so the little jet doesn't sit frozen. */
  phase: number;
}

interface Beam {
  x: number;
  y: number;
  half: number;
  life: number;
  maxLife: number;
  charge: number;
  /** Which airframe fired it: pillar, twin rails or prism fan. */
  style: JetStyle["laser"];
}

interface FloatText {
  x: number;
  y: number;
  vy: number;
  text: string;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface Banner {
  title: string;
  sub: string;
  t: number;
  duration: number;
  tone: BannerTone;
}

interface Star {
  x: number;
  y: number;
  depth: number;
  speed: number;
  size: number;
  alpha: number;
  color: string;
  twinkle: number;
  phase: number;
  sparkle: boolean;
}

interface BgShape {
  x: number;
  y: number;
  size: number;
  speed: number;
  sides: number;
  rot: number;
  rotSpeed: number;
  alpha: number;
  color: string;
}

interface PointerState {
  active: boolean;
  id: number;
  anchorX: number;
  anchorY: number;
  startX: number;
  startY: number;
  dx: number;
  dy: number;
  /** Low-pass filtered steering target (world units) — kills pointer jitter. */
  sx: number;
  sy: number;
  hasSmooth: boolean;
}

export interface GameCallbacks {
  onHud: (hud: HudState) => void;
  onPhase: (phase: Phase) => void;
  /** Highest sector reached in the current run (used to unlock story beats). */
  onStory?: (maxSector: number) => void;
  /** Cantor-01 is down: present the ending choice. */
  onEnding?: (info: { buoys: number; secret: boolean }) => void;
  /** The player picked an ending (persist it in the log). */
  onEndingChoice?: (id: EndingId) => void;
  /** Salvage earned when a run ends (hangar upgrade currency). */
  onSalvage?: (amount: number) => void;
  /** Enter or R on the results screen (3D game). Without it the next run starts at once. */
  onRetry?: () => void;
  /** A motorbike needs a race: the list of them, or with `again` the same one once more. */
  onRace?: (again: boolean) => void;
  /** The view was changed from the keyboard (3D game). */
  onCam?: (mode: number) => void;
}

const KEY_PREVENT = new Set(["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);

export class VectorlineGame {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly callbacks: GameCallbacks;
  private readonly sfx: Sfx;

  private W = 700;
  private H = BASE_H;
  private scale = 1;
  private viewW = 1;
  private viewH = 1;
  private dpr = 1;

  private running = false;
  private raf = 0;
  private lastTs = 0;
  private resizeObs: ResizeObserver | null = null;

  private time = 0;
  private runTime = 0;
  private phase: Phase = "menu";

  private keys = new Set<string>();
  private pointer: PointerState = {
    active: false,
    id: -1,
    anchorX: 0,
    anchorY: 0,
    startX: 350,
    startY: 850,
    dx: 0,
    dy: 0,
    sx: 0,
    sy: 0,
    hasSmooth: false,
  };

  private stars: Star[] = [];
  private shapes: BgShape[] = [];

  private player: Player = {
    x: 350,
    y: 850,
    vx: 0,
    vy: 0,
    weapon: 1,
    hull: 3,
    maxHull: 3,
    fireTimer: 0,
    invuln: 0,
    hurt: 0,
    alive: false,
    tilt: 0,
  };
  private bullets: PBullet[] = [];
  private enemyBullets: EBullet[] = [];
  private enemies: Enemy[] = [];
  private boss: Enemy | null = null;
  private pickups: Pickup[] = [];
  private particles: Particle[] = [];
  /** Instanced GPU renderer; null means everything uses the 2D paths. */
  private gpu: InstancedLayer | null = null;
  private look: Grade = GRADES[0];
  private readonly mirrorSky = document.createElement("canvas");
  private readonly mirrorCraft = document.createElement("canvas");
  private shocks: Shockwave[] = [];
  private bursts: Burst[] = [];
  private floats: FloatText[] = [];
  private banner: Banner | null = null;

  private score = 0;
  private best = 0;
  private newBest = false;
  private totalKills = 0;
  private chain = 1;
  private chainCount = 0;

  private level = 1;
  private levelPhase: LevelPhase = "intro";
  private levelTimer = 0;
  private killsLevel = 0;
  private targetKills = 10;
  private spawnTimer = 0;
  private spawnGap = 1;

  private shake = 0;
  private hasFired = false;
  private charge = 0;
  private charging = false;
  private chargeReady = false;
  private chargeFx = 0;
  private chargeSfxTimer = 0;
  private beam: Beam | null = null;
  private missiles: Missile[] = [];
  private missileTimer = 1.9;
  private missileSide = -1;
  private scatterTimer = 0;
  private novaTimer = 0;
  private barrageTimer = 0;
  private scatterCd: number = SCATTER_CD;
  private novaCd: number = NOVA_CD;
  private barrageCd: number = BARRAGE_CD;
  private thunderTimer = 0;
  private thunderCd: number = THUNDER_CD;
  private strikes: Strike[] = [];
  private wingman: Wingman = { x: 0, y: 0, fireTimer: 0, phase: 0 };
  private buoys: Buoy[] = [];
  private jammerCount = 0;
  private endingShown = false;
  /** Player habits Cantor-01 learns from: turn bias, burst length, laser use. */
  private habits = { left: 0, right: 0, bursts: [] as number[], laserUses: 0, burstT: 0 };
  private lightningT = 6;
  private strikeFlash = 0;
  private fogLift = 0;
  private tanker = { active: false, x: -220, y: 0, timer: 7, announced: false };
  private wingSide = -1;
  /** The support jet only links up once you reach Sector 02. */
  private wingmanOn = false;
  /** Hit-stop: brief slow-motion on heavy impacts for extra punch. */
  private freeze = 0;
  /** Cinematic camera: eased focus + zoom that frames the action. */
  private cam = { x: 0, y: 0, zoom: 1 };
  private camKick = 0;
  /** 0 cinematic follow · 1 wide locked · 2 chase close. */
  private camMode = 0;
  private camRoll = 0;
  /** Letterbox bars (boss intros, ending) 0..1. */
  private cine = 0;
  private overdriveT = 0;
  private ghostT = 0;
  private magnetT = 0;
  private meta: MetaState = { salvage: 0, lv: { hull: 0, dmg: 0, charge: 0, msl: 0, xp: 0, relic: 0 } };
  private mines: Mine[] = [];
  private pipMode = 0;
  private guardT = 0;
  private planSet = new Set<PlanPerk>();
  private vaporT = 0;
  private bossKills = 0;
  private ambientT = 26;
  private lowHullWarned = false;
  /** Pilot XP / level (separate from rank): levels feed damage and unlock MOTE. */
  private xp = 0;
  private pilotLv = 1;
  private mote = { on: false, angle: 0, x: 0, y: 0, zapT: 1 };
  private zaps: Array<{ x1: number; y1: number; x2: number; y2: number; life: number }> = [];
  private goldFlash = 0;
  private shotsFired = 0;
  private shotsHit = 0;
  private lastShotAt = -9;
  private speedRatio = 0;
  private trail: Array<{ x: number; y: number; life: number; max: number }> = [];
  private wingTrail: Array<{ x: number; y: number; life: number; max: number }> = [];
  private trailT = 0;
  private wingTrailT = 0;
  /** Pilot progression: rank rises with every boss felled. */
  private rank = 1;
  private missileTier = 1;
  private laserLv = 1;
  private dropPity = 0;
  private bossSpawnTimer = 0;
  private shipJet = 0;
  private shipColor = 0;
  private flash = 0;
  private hudClock = 0;
  private lastHudKey = "";
  private gameOverAge = 0;
  private comms = "";
  private commsTimer = 0;
  private storyMax = 0;

  constructor(canvas: HTMLCanvasElement, callbacks: GameCallbacks, soundOn = true) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Canvas 2D context unavailable");
    this.ctx = ctx;
    this.sfx = new Sfx(soundOn);
    this.best = this.readBest();

    const forced2d = import.meta.env.DEV && new URLSearchParams(window.location.search).get("gpu") === "0";
    this.gpu = forced2d ? null : InstancedLayer.create();
    setHullMaterials(ctx, this.gpu?.tiles ?? null);
    this.createStars();
    this.createShapes();
    this.attach();
    this.handleResize();
    this.running = true;
    this.lastTs = performance.now();
    this.raf = requestAnimationFrame(this.frame);
    this.emitHud(true);
    if (import.meta.env.DEV) {
      (window as unknown as { __vectorline?: VectorlineGame }).__vectorline = this;
    }
  }

  /* ---------------------------------------------------------------------- */
  /*                              Public controls                           */
  /* ---------------------------------------------------------------------- */

  public start(): void {
    this.sfx.unlock();
    if (this.phase !== "menu") this.keys.clear();
    this.releasePointer();
    this.wipeRun();
    this.player.alive = true;
    this.player.invuln = 1.1;
    this.player.fireTimer = 0;
    this.initializeLevel(this.devStartSector());
    this.cam.zoom = 1.16;
    this.cam.x = this.player.x;
    this.cam.y = this.player.y - 80;
    this.setPhase("playing");
    this.sfx.play("start");
    this.sfx.startAmbience();
  }

  /** Dev-only: allows `?sector=5` to jump straight to a sector during QA. */
  private devStartSector(): number {
    if (!import.meta.env.DEV) return 1;
    const params = new URLSearchParams(window.location.search);
    const sector = Number.parseInt(params.get("sector") ?? "", 10);
    if (!Number.isFinite(sector) || sector < 2) return 1;
    return Math.min(99, Math.floor(sector));
  }

  public pause(): void {
    if (this.phase !== "playing") return;
    this.releasePointer();
    this.keys.clear();
    this.charge = 0;
    this.charging = false;
    this.chargeReady = false;
    this.sfx.duckAmbience(true);
    this.setPhase("paused");
  }

  public resume(): void {
    if (this.phase !== "paused") return;
    this.sfx.unlock();
    this.sfx.duckAmbience(false);
    this.lastTs = performance.now();
    this.setPhase("playing");
  }

  public toMenu(): void {
    this.sfx.unlock();
    this.releasePointer();
    this.keys.clear();
    this.wipeRun();
    this.sfx.stopAmbience();
    this.setPhase("menu");
    this.sfx.play("ui");
  }

  /** Applies the pre-flight sortie plan (up to two perks). */
  public setPlan(perks: readonly string[]): void {
    const valid: PlanPerk[] = ["ironhull", "hotguns", "fastcap", "deepracks", "scavenger", "uplink"];
    this.planSet = new Set(perks.filter((x): x is PlanPerk => valid.includes(x as PlanPerk)).slice(0, 2));
  }

  /** Applies persistent hangar upgrades (salvage tree). */
  public setMeta(meta: MetaState): void {
    this.meta = {
      salvage: Math.max(0, Math.floor(meta.salvage) || 0),
      lv: { ...meta.lv },
    };
  }

  public setCamMode(mode: number): void {
    this.camMode = clamp(Math.round(Number.isFinite(mode) ? mode : 0), 0, 2);
  }

  public setSoundEnabled(enabled: boolean): void {
    this.sfx.setEnabled(enabled);
  }

  /** Call from a click/keypress when sound is turned back on. */
  public unlockAudio(): void {
    this.sfx.unlock();
  }

  /** Hangar selection: jet model and livery (colourway) indexes. */
  public setShip(jet: number, color: number): void {
    const j = Number.isFinite(jet) ? Math.round(jet) : 0;
    const c = Number.isFinite(color) ? Math.round(color) : 0;
    this.shipJet = clamp(j, 0, SHIP_JETS.length - 1);
    this.shipColor = skinFor(this.shipJet, c);
  }

  public triggerScatter(): void {
    this.fireScatter();
  }

  public triggerNova(): void {
    this.fireNova();
  }

  public triggerBarrage(): void {
    this.fireBarrage();
  }

  public triggerThunder(): void {
    this.fireThunder();
  }

  public destroy(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.releasePointer();
    this.detach();
    if (this.resizeObs) {
      this.resizeObs.disconnect();
      this.resizeObs = null;
    }
    this.sfx.dispose();
    this.gpu?.dispose();
    this.gpu = null;
    if (import.meta.env.DEV) {
      delete (window as unknown as { __vectorline?: VectorlineGame }).__vectorline;
    }
  }

  /* ---------------------------------------------------------------------- */
  /*                              Setup / teardown                          */
  /* ---------------------------------------------------------------------- */

  private attach(): void {
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onWindowBlur);
    window.addEventListener("resize", this.handleResize);
    document.addEventListener("visibilitychange", this.onVisibility);
    this.canvas.addEventListener("pointerdown", this.onPointerDown, { passive: false });
    this.canvas.addEventListener("pointermove", this.onPointerMove, { passive: false });
    this.canvas.addEventListener("pointerup", this.onPointerUp);
    this.canvas.addEventListener("pointercancel", this.onPointerUp);
    this.canvas.addEventListener("lostpointercapture", this.onPointerUp);
    this.canvas.addEventListener("contextmenu", this.onContextMenu);
    if (typeof ResizeObserver !== "undefined") {
      this.resizeObs = new ResizeObserver(this.handleResize);
      this.resizeObs.observe(this.canvas);
    }
  }

  private detach(): void {
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onWindowBlur);
    window.removeEventListener("resize", this.handleResize);
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.canvas.removeEventListener("pointerdown", this.onPointerDown);
    this.canvas.removeEventListener("pointermove", this.onPointerMove);
    this.canvas.removeEventListener("pointerup", this.onPointerUp);
    this.canvas.removeEventListener("pointercancel", this.onPointerUp);
    this.canvas.removeEventListener("lostpointercapture", this.onPointerUp);
    this.canvas.removeEventListener("contextmenu", this.onContextMenu);
  }

  private readBest(): number {
    try {
      const raw = store.getItem(BEST_KEY);
      const parsed = raw ? Number.parseInt(raw, 10) : 0;
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    } catch {
      return 0;
    }
  }

  private writeBest(): void {
    try {
      store.setItem(BEST_KEY, String(Math.floor(this.best)));
    } catch {
      /* Storage may be unavailable in private mode; the game still works. */
    }
  }

  private createStars(): void {
    const palette = [
      { color: COLORS.ink, weight: 0.7 },
      { color: COLORS.cyan, weight: 0.14 },
      { color: COLORS.amber, weight: 0.1 },
      { color: COLORS.rose, weight: 0.06 },
    ];
    const count = 112;
    for (let i = 0; i < count; i += 1) {
      const depth = Math.random();
      const pick = Math.random();
      let acc = 0;
      let color: string = COLORS.ink;
      for (const entry of palette) {
        acc += entry.weight;
        if (pick <= acc) {
          color = entry.color;
          break;
        }
      }
      this.stars.push({
        x: Math.random(),
        y: Math.random(),
        depth,
        speed: 16 + depth * depth * 150,
        size: 0.65 + depth * 1.45,
        alpha: 0.28 + depth * 0.55,
        color,
        twinkle: 0.7 + Math.random() * 2.2,
        phase: Math.random() * TAU,
        sparkle: depth > 0.84 && Math.random() < 0.65,
      });
    }
  }

  private createShapes(): void {
    const palette = [COLORS.cyan, COLORS.coral, COLORS.ink, COLORS.cyan];
    for (let i = 0; i < 4; i += 1) {
      this.shapes.push({
        x: Math.random(),
        y: Math.random(),
        size: rand(20, 52),
        speed: rand(26, 64),
        sides: 3 + Math.floor(Math.random() * 4),
        rot: rand(0, TAU),
        rotSpeed: rand(-0.18, 0.18),
        alpha: rand(0.1, 0.2),
        color: palette[i % palette.length],
      });
    }
  }

  /* ---------------------------------------------------------------------- */
  /*                                 Input                                  */
  /* ---------------------------------------------------------------------- */

  private isInteractiveTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    return (
      target.tagName === "BUTTON" ||
      target.tagName === "A" ||
      target.tagName === "INPUT" ||
      target.tagName === "TEXTAREA" ||
      target.isContentEditable
    );
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    const interactive = this.isInteractiveTarget(event.target);
    if (!interactive && KEY_PREVENT.has(event.code)) event.preventDefault();
    if (event.repeat) return;
    if (interactive && (event.code === "Enter" || event.code === "Space")) return;

    this.keys.add(event.code);

    if (this.phase === "menu") {
      if (event.code === "Enter" || event.code === "Space") this.start();
      return;
    }
    if (this.phase === "playing") {
      if (event.code === "KeyM") this.fireScatter();
      else if (event.code === "KeyN") this.fireNova();
      else if (event.code === "KeyB") this.fireBarrage();
      else if (event.code === "KeyV") this.fireThunder();
      else if (event.code === "KeyQ") this.cyclePipMode();
      if (event.code === "Escape" || event.code === "KeyP") this.pause();
      return;
    }
    if (this.phase === "paused") {
      if (event.code === "Escape" || event.code === "KeyP" || event.code === "Enter") this.resume();
      else if (event.code === "KeyR") this.start();
      return;
    }
    if (this.phase === "gameover") {
      if ((event.code === "Enter" || event.code === "KeyR") && this.gameOverAge > 0.45) {
        this.start();
      }
    }
  };

  private onKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };

  private onWindowBlur = (): void => {
    this.keys.clear();
    this.releasePointer();
    if (this.phase === "playing") this.pause();
  };

  private onVisibility = (): void => {
    if (document.hidden) {
      this.keys.clear();
      this.releasePointer();
      if (this.phase === "playing") this.pause();
    } else {
      this.lastTs = performance.now();
    }
  };

  private onContextMenu = (event: Event): void => {
    event.preventDefault();
  };

  private onPointerDown = (event: PointerEvent): void => {
    if (this.phase !== "playing" || this.pointer.active) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.preventDefault();
    try {
      this.canvas.setPointerCapture(event.pointerId);
    } catch {
      /* pointer capture is best-effort */
    }
    this.pointer = {
      active: true,
      id: event.pointerId,
      anchorX: event.clientX,
      anchorY: event.clientY,
      startX: this.player.x,
      startY: this.player.y,
      dx: 0,
      dy: 0,
      sx: this.player.x,
      sy: this.player.y,
      hasSmooth: true,
    };
  };

  private onPointerMove = (event: PointerEvent): void => {
    if (!this.pointer.active || event.pointerId !== this.pointer.id) return;
    event.preventDefault();
    const worldPerPixel = this.H / Math.max(1, this.viewH) / Math.max(0.5, this.cam.zoom);
    this.pointer.dx = (event.clientX - this.pointer.anchorX) * worldPerPixel;
    this.pointer.dy = (event.clientY - this.pointer.anchorY) * worldPerPixel;
  };

  private onPointerUp = (event: PointerEvent): void => {
    if (!this.pointer.active || event.pointerId !== this.pointer.id) return;
    this.releasePointer();
  };

  private releasePointer(): void {
    const id = this.pointer.id;
    if (this.pointer.active && id >= 0) {
      try {
        if (this.canvas.hasPointerCapture(id)) this.canvas.releasePointerCapture(id);
      } catch {
        /* ignore */
      }
    }
    this.pointer.active = false;
    this.pointer.id = -1;
    this.pointer.dx = 0;
    this.pointer.dy = 0;
    this.pointer.hasSmooth = false;
  }

  /* ---------------------------------------------------------------------- */
  /*                          Resize / coordinate space                     */
  /* ---------------------------------------------------------------------- */

  private handleResize = (): void => {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    this.viewW = rect.width;
    this.viewH = rect.height;
    // Full-window canvas on hi-dpi screens: cap the backing store around ~4.8 MP
    // so rendering stays sharp without melting GPUs on 4K displays.
    const rawDpr = clamp(window.devicePixelRatio || 1, 1, 2);
    const area = Math.max(1, rect.width * rect.height);
    const nextDpr = clamp(Math.min(rawDpr, Math.sqrt(5_800_000 / area)), 1, 2);
    this.dpr = nextDpr;
    const bw = Math.round(rect.width * nextDpr);
    const bh = Math.round(rect.height * nextDpr);
    if (this.canvas.width !== bw || this.canvas.height !== bh) {
      this.canvas.width = bw;
      this.canvas.height = bh;
    }

    // Fit the base world, but never let it grow wider than MAX_WORLD_W. On short
    // landscape frames the world becomes less tall instead of endlessly wide.
    const nextScale = Math.max(rect.height / BASE_H, rect.width / MAX_WORLD_W);
    const nextW = rect.width / nextScale;
    const nextH = rect.height / nextScale;
    const oldW = this.W;
    const oldH = this.H;
    this.scale = nextScale;
    this.W = nextW;
    this.H = nextH;
    if (oldW > 0 && oldH > 0 && (Math.abs(nextW - oldW) > 0.5 || Math.abs(nextH - oldH) > 0.5)) {
      this.rescaleWorld(nextW / oldW, nextH / oldH);
    }
  };

  private rescaleWorld(rx: number, ry: number): void {
    this.releasePointer();
    const limit = (value: number, margin: number): number =>
      clamp(value, margin, Math.max(margin, this.W - margin));
    const minY = this.minPlayerY();

    this.player.x = limit(this.player.x * rx, 34);
    this.player.y = clamp(this.player.y * ry, minY, Math.max(minY, this.H - 52));
    for (const b of this.bullets) {
      b.x *= rx;
      b.y *= ry;
    }
    for (const b of this.enemyBullets) {
      b.x *= rx;
      b.y *= ry;
    }
    for (const e of this.enemies) {
      e.x = limit(e.x * rx, 20);
      e.baseX = limit(e.baseX * rx, 20);
      e.y *= ry;
      if (e.type === "turret") e.hoverY *= ry;
    }
    if (this.boss) {
      this.boss.x = limit(this.boss.x * rx, 10);
      this.boss.y *= ry;
      this.boss.hoverY *= ry;
      this.boss.targetY *= ry;
      this.boss.baseX = this.W / 2;
    }
    for (const item of this.pickups) {
      item.x = limit(item.x * rx, 20);
      item.baseX = limit(item.baseX * rx, 20);
      item.y *= ry;
    }
    for (const part of this.particles) {
      part.x *= rx;
      part.y *= ry;
    }
    this.gpu?.rescale(rx, ry);
    for (const s of this.shocks) {
      s.x *= rx;
      s.y *= ry;
    }
    for (const f of this.floats) {
      f.x *= rx;
      f.y *= ry;
    }
    this.wingman.x = limit(this.wingman.x * rx, 16);
    this.wingman.y = clamp(this.wingman.y * ry, 40, Math.max(40, this.H - 30));
    for (const z of this.strikes) {
      z.x *= rx;
      z.y *= ry;
    }
    for (const m of this.missiles) {
      m.x *= rx;
      m.y *= ry;
    }
    if (this.beam) {
      this.beam.x *= rx;
      this.beam.y *= ry;
    }
  }

  /* ---------------------------------------------------------------------- */
  /*                               Main loop                                */
  /* ---------------------------------------------------------------------- */

  private frame = (ts: number): void => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.frame);
    const raw = (ts - this.lastTs) / 1000;
    this.lastTs = ts;
    let dt = clamp(raw, 0, 0.033);
    if (this.phase === "paused") return;
    if (this.freeze > 0) {
      this.freeze = Math.max(0, this.freeze - raw);
      dt *= 0.14;
    }
    this.update(dt);
    this.updateCamera(dt);
    this.render();
  };

  /** Eases the camera toward whoever matters: you, your charge, or the boss. */
  /** Three camera views: cinematic follow, wide locked, chase close. */
  private updateCamera(dt: number): void {
    // Ease between looks so a new act never snaps to its colors.
    const look = GRADES[this.phase === "menu" ? 0 : actForSector(this.level)] ?? GRADES[1];
    this.look = mixGrade(this.look, look, 1 - Math.exp(-dt * 1.6));
    const p = this.player;
    const mode = this.camMode;
    let tx = this.W / 2;
    let ty = this.H * 0.52;
    let tz = 1;
    if (this.phase !== "menu" && p.alive) {
      if (mode === 1) {
        // Wide: locked centre, whole field framed.
        tz = 0.94;
      } else if (mode === 2) {
        // Chase: tight on the jet with strong lookahead.
        tx = p.x + p.vx * 0.13;
        ty = p.y - 46 + p.vy * 0.07;
        tz = 1.22;
        if (this.boss) tz = 1.08;
        if (this.charge > 0.02) {
          ty -= 30 * this.charge;
          tz += this.charge * 0.06;
        }
      } else {
        tx += (p.x - this.W / 2) * 0.16 + p.vx * 0.05;
        ty += (p.y - this.H * 0.58) * 0.2 + p.vy * 0.04;
        if (this.boss) {
          tz = 0.95;
          ty -= 24;
          // Frame both duelists: drift toward the midpoint of the fight.
          ty = ty * 0.72 + ((p.y + this.boss.y) / 2) * 0.28;
        }
        if (this.charge > 0.02) {
          ty -= 34 * this.charge;
          tz = Math.max(tz, 1 + this.charge * this.charge * 0.05);
        }
      }
    }
    if (this.phase === "gameover") {
      // Death cam: slow push-in on the wreck.
      tx = p.x;
      ty = p.y;
      tz = 1.3;
    }
    this.camKick = Math.max(0, this.camKick - dt * 0.22);
    tz += this.camKick;
    const kx = 1 - Math.exp(-dt * 4.2);
    const kz = 1 - Math.exp(-dt * 3.2);
    this.cam.x += (clamp(tx, this.W * 0.3, this.W * 0.7) - this.cam.x) * kx;
    this.cam.y += (clamp(ty, this.H * 0.3, this.H * 0.72) - this.cam.y) * kx;
    this.cam.zoom += (tz - this.cam.zoom) * kz;

    // Subtle bank roll in follow/chase views; letterbox for boss intros & endings.
    const rollTarget =
      this.phase !== "menu" && p.alive && mode !== 1 ? clamp(-p.vx * 0.000011, -0.009, 0.009) : 0;
    this.camRoll += (rollTarget - this.camRoll) * (1 - Math.exp(-dt * 5));
    const cineTarget =
      this.phase === "ending" || (this.banner && this.banner.tone === "enemy" && this.phase === "playing") ? 1 : 0;
    this.cine += (cineTarget - this.cine) * (1 - Math.exp(-dt * 3));
  }

  private update(dt: number): void {
    this.time += dt;
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * (24 + this.shake * 3.2));
      if (this.shake < 0.06) this.shake = 0;
    }
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 2.2);
    if (this.strikeFlash > 0) this.strikeFlash = Math.max(0, this.strikeFlash - dt * 1.5);
    if (this.fogLift > 0) this.fogLift = Math.max(0, this.fogLift - dt);
    if (this.goldFlash > 0) this.goldFlash = Math.max(0, this.goldFlash - dt * 1.8);

    if (this.phase === "menu") return;

    if (this.phase === "gameover") {
      this.gameOverAge += dt;
      this.updateEffects(dt);
      return;
    }

    if (this.phase === "ending") {
      this.updateEffects(dt);
      this.updateBeam(dt);
      this.updateStrikes(dt);
      return;
    }

    this.runTime += dt;
    if (this.player.alive) {
      if (this.scatterTimer > 0) this.scatterTimer = Math.max(0, this.scatterTimer - dt);
      if (this.novaTimer > 0) this.novaTimer = Math.max(0, this.novaTimer - dt);
      if (this.barrageTimer > 0) this.barrageTimer = Math.max(0, this.barrageTimer - dt);
      if (this.thunderTimer > 0) this.thunderTimer = Math.max(0, this.thunderTimer - dt);
      if (this.overdriveT > 0) this.overdriveT = Math.max(0, this.overdriveT - dt);
      if (this.ghostT > 0) this.ghostT = Math.max(0, this.ghostT - dt);
      if (this.magnetT > 0) this.magnetT = Math.max(0, this.magnetT - dt);
    }
    this.updatePlayer(dt);
    this.updateWingman(dt);
    this.updateMote(dt);
    this.updateWeather(dt);
    this.updateTanker(dt);
    this.updateBuoys(dt);
    this.updateMines(dt);
    this.updateLevelFlow(dt);
    this.updateSpawner(dt);
    this.updateEnemies(dt);
    this.updateBoss(dt);
    this.updateMissiles(dt);
    this.updateBeam(dt);
    this.updateStrikes(dt);
    this.updateBullets(dt);
    this.updateEnemyBullets(dt);
    this.updatePickups(dt);
    this.resolveCollisions();
    this.updateEffects(dt);
    this.updateBanner(dt);
    if (this.commsTimer > 0) {
      this.commsTimer = Math.max(0, this.commsTimer - dt);
      if (this.commsTimer === 0) this.comms = "";
    }
    // Ambient radio life between the scripted beats.
    if (this.phase === "playing" && this.inAction) {
      this.ambientT -= dt;
      if (this.ambientT <= 0) {
        this.ambientT = rand(38, 55);
        if (Math.random() < 0.55) {
          const pool = AMBIENT_LINES[actForSector(this.level)] ?? AMBIENT_LINES[1];
          this.pushComms(pool[Math.floor(Math.random() * pool.length)], 6);
        }
      }
    }

    this.hudClock += dt;
    if (this.hudClock >= 0.08) {
      this.hudClock = 0;
      this.emitHud(false);
    }
  }

  private setPhase(next: Phase): void {
    this.phase = next;
    this.callbacks.onPhase(next);
    this.emitHud(true);
  }

  private snapshotHud(): HudState {
    const bossMode = this.boss !== null || this.levelPhase === "boss";
    let progress = 0;
    if (this.levelPhase === "clear") progress = 1;
    else if (bossMode) progress = this.boss ? clamp(this.boss.hp / this.boss.maxHp, 0, 1) : 1;
    else progress = clamp(this.killsLevel / Math.max(1, this.targetKills), 0, 1);
    return {
      score: Math.floor(this.score),
      best: Math.floor(this.best),
      sector: this.level,
      mode: bossMode ? "boss" : "sector",
      progress,
      kills: this.killsLevel,
      target: this.targetKills,
      totalKills: this.totalKills,
      hull: this.player.hull,
      maxHull: this.player.maxHull,
      chain: this.chain,
      weapon: this.player.weapon,
      newBest: this.newBest,
      hasFired: this.hasFired,
      charge: this.charge,
      missile: this.missileReady(),
      scatter: clamp(1 - this.scatterTimer / Math.max(0.01, this.scatterCd), 0, 1),
      nova: clamp(1 - this.novaTimer / Math.max(0.01, this.novaCd), 0, 1),
      barrage: clamp(1 - this.barrageTimer / Math.max(0.01, this.barrageCd), 0, 1),
      thunder: clamp(1 - this.thunderTimer / Math.max(0.01, this.thunderCd), 0, 1),
      od: Math.ceil(this.overdriveT),
      ghost: Math.ceil(this.ghostT),
      magnet: Math.ceil(this.magnetT),
      xp: clamp(this.xp / Math.max(1, this.xpNeed(this.pilotLv)), 0, 1),
      pilotLv: this.pilotLv,
      mote: this.mote.on,
      bossKills: this.bossKills,
      pipMode: this.pipMode,
      plan: [...this.planSet],
      acc: this.shotsFired > 0 ? Math.round((100 * this.shotsHit) / this.shotsFired) : 100,
      time: Math.floor(this.runTime),
      blips: this.radarBlips(),
      wingman: this.wingmanOn,
      comms: this.comms,
      rank: this.rank,
      missileTier: this.missileTier,
      laserLv: this.laserLv,
      buoys: this.jammerCount,
      act: actForSector(this.level),
    };
  }

  /** Plays a sound positioned by world x (left/right pan follows the action). */
  private sfxAt(name: SfxName, x: number, pitch = 1): void {
    const pan = clamp((x / Math.max(1, this.W) - 0.5) * 1.15, -0.8, 0.8);
    this.sfx.play(name, pitch, pan);
  }

  private missileReady(): number {
    const interval = (MISSILE_INTERVAL[clamp(this.missileTier, 1, MAX_MARK)] ?? 2.7) * this.airframe.missileIntervalMul;
    return clamp(1 - this.missileTimer / interval, 0, 1);
  }

  /** Global damage bonus earned with each rank. */
  private rankMul(): number {
    const rankPart = 1 + (this.rank - 1) * 0.06;
    const xpPart = 1 + (this.pilotLv - 1) * 0.04;
    const metaPart = 1 + this.meta.lv.dmg * 0.06;
    const planPart = this.planSet.has("hotguns") ? 1.12 : 1;
    return clamp(rankPart * xpPart * metaPart * planPart, 1, 3.8);
  }

  private xpNeed(level: number): number {
    return Math.round(110 * Math.pow(level, 1.32));
  }

  private gainXp(amount: number): void {
    if (amount <= 0) return;
    this.xp += amount * (1 + this.meta.lv.xp * 0.15) * (this.planSet.has("uplink") ? 1.25 : 1);
    while (this.xp >= this.xpNeed(this.pilotLv)) {
      this.xp -= this.xpNeed(this.pilotLv);
      this.pilotLv += 1;
      this.onPilotLevelUp();
    }
  }

  /** Pilot level-up: gold shockwave, a growing bonus, and at Lv 2 — MOTE. */
  private onPilotLevelUp(): void {
    const p = this.player;
    this.goldFlash = Math.max(this.goldFlash, 0.55);
    this.addShockwave(p.x, p.y, 30, 900, 0.55, "#ffd76a", 14, rand(0, TAU), 3);
    this.addBurst(p.x, p.y, 80, "#ffd76a", 0.5);
    this.addSparks(p.x, p.y, "#ffe9a8", 20, 140, 640, 0.55, "streak", 0, 1.8);
    this.addFloatText(p.x, Math.max(110, p.y - 96), `PILOT LEVEL ${this.pilotLv}`, "#ffd76a", clamp(this.W * 0.026, 14, 20), 1.5);
    if (this.pilotLv % 3 === 0 && p.maxHull < 8 + this.meta.lv.hull) {
      p.maxHull += 1;
      this.addFloatText(p.x, Math.max(130, p.y - 72), "HULL +1 (LEVEL)", "#ffe08a", clamp(this.W * 0.018, 11, 15), 1.4);
    }
    p.hull = Math.min(p.maxHull, p.hull + 1);
    if (this.pilotLv >= 2 && !this.mote.on) {
      this.mote.on = true;
      this.mote.x = p.x - 40;
      this.mote.y = p.y + 10;
      this.addFloatText(p.x, Math.max(100, p.y - 118), "MOTE ONLINE", "#7df9ff", clamp(this.W * 0.022, 12, 17), 1.6);
      this.pushComms("LANTERN — Little support drone just woke up on your wing, Vesper-4. Callsign MOTE. It bites.", 6.2);
    }
    this.sfx.play("levelUp");
    this.emitHud(true);
  }

  /** Missile / rocket stats for the current tier. */
  /** Normalized radar contacts around the player (k: 0 hostile · 1 boss · 2 buoy · 3 salvage · 4 wingman). */
  private radarBlips(): HudState["blips"] {
    const out: HudState["blips"] = [];
    const px = this.player.x;
    const py = this.player.y;
    const rx = Math.max(1, this.W * 0.75);
    const ry = Math.max(1, this.H * 0.75);
    const push = (x: number, y: number, k: number): void => {
      out.push({
        x: Math.round(clamp((x - px) / rx, -1, 1) * 100) / 100,
        y: Math.round(clamp((y - py) / ry, -1, 1) * 100) / 100,
        k,
      });
    };
    for (const e of this.enemies.slice(0, 24)) push(e.x, e.y, 0);
    if (this.boss) push(this.boss.x, this.boss.y, 1);
    for (const b of this.buoys) push(b.x, b.y, 2);
    for (const item of this.pickups.slice(0, 6)) push(item.x, item.y, 3);
    if (this.wingmanOn && this.player.alive) push(this.wingman.x, this.wingman.y, 4);
    return out;
  }

  /** Missile / rocket stats for the current tier, airframe and rank. */
  private missileStats(): { dmg: number; splash: number; bossDmg: number; interval: number; count: number } {
    const craft = this.airframe;
    const tier = clamp(this.missileTier, 1, MAX_MARK);
    const mul = this.rankMul() * craft.missileDmgMul;
    return {
      dmg: (2.4 + tier * 1.35) * mul,
      splash: (1.2 + tier * 1.15) * mul,
      bossDmg: (3.4 + tier * 1.6) * mul,
      interval:
        (MISSILE_INTERVAL[tier] ?? 2.7) *
        craft.missileIntervalMul *
        Math.max(0.8, 1 - (this.pilotLv - 1) * 0.02) *
        (1 - this.meta.lv.msl * 0.08) *
        (this.planSet.has("deepracks") ? 0.85 : 1),
      count: ([1, 1, 2, 2, 3, 3, 4][tier - 1] ?? 1) + craft.missileExtra,
    };
  }

  /** True while the fight is live (wave sweep or boss encounter). */
  private get inAction(): boolean {
    return this.levelPhase === "combat" || this.levelPhase === "boss";
  }

  /** Character of the selected airframe: speed, laser style, gun/missile power. */
  private get airframe(): JetStyle {
    return jetStyle(this.shipJet);
  }

  private emitHud(force: boolean): void {
    const hud = this.snapshotHud();
    const key = `${hud.score}|${hud.best}|${hud.sector}|${hud.mode}|${Math.round(hud.progress * 1000)}|${hud.kills}|${hud.target}|${hud.totalKills}|${hud.hull}|${hud.chain}|${hud.weapon}|${hud.newBest}|${hud.hasFired}|${Math.round(hud.charge * 24)}|${Math.round(hud.missile * 12)}|${Math.round(hud.scatter * 6)}|${Math.round(hud.nova * 4)}|${Math.round(hud.barrage * 4)}|${hud.comms}|${hud.rank}|${hud.missileTier}|${hud.laserLv}|${Math.round(hud.thunder * 6)}|${hud.wingman ? 1 : 0}|${hud.buoys}|${hud.act}|${hud.od}|${hud.ghost}|${hud.magnet}|${hud.acc}|${hud.time}|${hud.blips.map((b) => `${b.x},${b.y},${b.k}`).join(';')}`;
    if (!force && key === this.lastHudKey) return;
    this.lastHudKey = key;
    this.callbacks.onHud(hud);
  }

  /* ---------------------------------------------------------------------- */
  /*                               Run / levels                             */
  /* ---------------------------------------------------------------------- */

  private wipeRun(): void {
    this.bullets = [];
    this.enemyBullets = [];
    this.enemies = [];
    this.boss = null;
    this.pickups = [];
    this.particles = [];
    this.gpu?.clearSparks();
    this.shocks = [];
    this.bursts = [];
    this.floats = [];
    this.banner = null;
    this.beam = null;
    this.missiles = [];
    this.charge = 0;
    this.charging = false;
    this.chargeReady = false;
    this.flash = 0;
    this.missileTimer = 1.9;
    this.missileSide = -1;
    this.scatterTimer = 0;
    this.novaTimer = 0;
    this.barrageTimer = 0;
    this.scatterCd = SCATTER_CD;
    this.novaCd = NOVA_CD;
    this.barrageCd = BARRAGE_CD;
    this.thunderTimer = 0;
    this.thunderCd = THUNDER_CD;
    this.strikes = [];
    this.overdriveT = 0;
    this.ghostT = 0;
    this.magnetT = 0;
    this.mines = [];
    this.pipMode = 0;
    this.guardT = 0;
    this.vaporT = 0;
    this.bossKills = 0;
    this.ambientT = 26;
    this.lowHullWarned = false;
    this.xp = 0;
    this.pilotLv = 1;
    this.mote = { on: false, angle: 0, x: 0, y: 0, zapT: 1 };
    this.zaps = [];
    this.goldFlash = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.lastShotAt = -9;
    this.wingSide = -1;
    this.wingmanOn = false;
    this.freeze = 0;
    this.buoys = [];
    this.jammerCount = 0;
    this.endingShown = false;
    this.habits = { left: 0, right: 0, bursts: [], laserUses: 0, burstT: 0 };
    this.lightningT = 6;
    this.strikeFlash = 0;
    this.fogLift = 0;
    this.tanker = { active: false, x: -220, y: 0, timer: 7, announced: false };
    this.rank = 1;
    this.missileTier = 1;
    this.laserLv = 1;
    this.dropPity = 0;
    this.bossSpawnTimer = 0;

    this.score = 0;
    this.newBest = false;
    this.totalKills = 0;
    this.chain = 1;
    this.chainCount = 0;
    this.level = 1;
    this.levelPhase = "intro";
    this.levelTimer = 0;
    this.killsLevel = 0;
    this.targetKills = 10;
    this.spawnTimer = 0;
    this.spawnGap = 1;
    this.shake = 0;
    this.runTime = 0;
    this.hasFired = false;
    this.hudClock = 0;
    this.lastHudKey = "";
    this.gameOverAge = 0;
    this.comms = "";
    this.commsTimer = 0;
    this.storyMax = 0;

    const startHull = this.airframe.hullStart + this.meta.lv.hull + (this.planSet.has("ironhull") ? 1 : 0);
    this.player = {
      x: this.W / 2,
      y: this.H - 150,
      vx: 0,
      vy: 0,
      weapon: 1,
      hull: startHull,
      maxHull: startHull,
      fireTimer: 0,
      invuln: 0,
      hurt: 0,
      alive: false,
      tilt: 0,
    };
    this.wingman = {
      x: this.player.x - 52,
      y: this.player.y + 28,
      fireTimer: 0.7,
      phase: rand(0, TAU),
    };
    this.cam = { x: this.W / 2, y: this.H * 0.52, zoom: 1 };
    this.camKick = 0;
    this.trail = [];
    this.wingTrail = [];
  }

  /** Radio cue under each transmission: squelch for humans, wrongness for ghosts. */
  private playCommsCue(speaker: string): void {
    const ghost = /VESPER|CHOIR|CANTOR|OMEGA/.test(speaker.toUpperCase());
    this.sfx.play(ghost ? "ghost" : "static");
  }

  /** Pushes a mid-flight radio line (events, not lore walls). */
  private pushComms(text: string, duration = 6.4): void {
    this.comms = text;
    this.commsTimer = duration;
    const speaker = text.split(" — ")[0] ?? "";
    this.playCommsCue(speaker);
    this.emitHud(true);
  }

  private spawnBuoy(kind: Buoy["kind"], x: number, y: number): void {
    const margin = 44;
    const bx = clamp(x, margin, Math.max(margin, this.W - margin));
    const hp = kind === "relay" ? 26 : 18;
    this.buoys.push({
      kind,
      x: bx,
      baseX: bx,
      y,
      hoverY: kind === "relay" ? 168 : rand(140, 250),
      hp,
      maxHp: hp,
      r: 24,
      t: rand(0, TAU),
      flash: 0,
    });
  }

  private updateBuoys(dt: number): void {
    for (const b of this.buoys) {
      b.t += dt;
      b.flash = Math.max(0, b.flash - dt);
      if (b.y < b.hoverY) b.y = Math.min(b.hoverY, b.y + 22 * dt);
      b.x = b.baseX + Math.sin(b.t * 0.7) * 8;
    }
  }

  private damageBuoy(index: number, damage: number): void {
    const b = this.buoys[index];
    if (!b) return;
    b.hp -= damage;
    b.flash = 0.09;
    if (b.hp > 0) {
      this.sfxAt("hit", b.x);
      return;
    }
    this.buoys.splice(index, 1);
    this.gainXp(15);
    this.spawnExplosion(b.x, b.y, 30, b.kind === "relay" ? COLORS.amber : "#ff5a7a");
    this.addShockwave(b.x, b.y, 18, 460, 0.4, b.kind === "relay" ? COLORS.amber : "#ff5a7a", 10, rand(0, TAU), 2.4);
    this.sfxAt("explode", b.x);
    if (b.kind === "relay") {
      this.score += 400;
      this.addFloatText(b.x, b.y - 20, "+400 RELAY SILENCED", COLORS.amber, clamp(this.W * 0.02, 12, 16), 1.1);
      this.pushComms(
        "VESPER-2 — —if anybody's up there, don't climb into the white. It's listening to how you bank—",
        7.2,
      );
    } else {
      this.jammerCount += 1;
      this.score += 250;
      this.addFloatText(b.x, b.y - 20, `JAMMER ${this.jammerCount}/6 SILENCED`, "#ff8aa5", clamp(this.W * 0.02, 12, 16), 1.1);
      if (this.jammerCount === 1) {
        this.pushComms("LANTERN — Static spike silenced. There are five more spliced into this sea, Four. Hunt them all and the deck itself may burn.", 7.2);
      } else if (this.jammerCount === 6) {
        this.pushComms("VESPER-2 — That's the last jammer, Four. When the storm lifts… look at Oakhaven. Really look.", 7.6);
      }
    }
    this.emitHud(true);
  }

  private nearestEnemyIndex(x: number, y: number): { i: number; d: number } {
    let bi = -1;
    let bd = Infinity;
    this.enemies.forEach((e, i) => {
      const d = (e.x - x) * (e.x - x) + (e.y - y) * (e.y - y);
      if (d < bd) {
        bd = d;
        bi = i;
      }
    });
    return { i: bi, d: Math.sqrt(bd) };
  }

  /** MOTE support drone: orbits you and zaps the nearest hostile. */
  private updateMote(dt: number): void {
    const m = this.mote;
    for (let i = this.zaps.length - 1; i >= 0; i -= 1) {
      this.zaps[i].life -= dt;
      if (this.zaps[i].life <= 0) this.zaps.splice(i, 1);
    }
    if (!m.on || !this.player.alive) return;
    const p = this.player;
    m.angle += dt * 1.5;
    const tx = p.x + Math.cos(m.angle) * 66;
    const ty = p.y - 4 + Math.sin(m.angle) * 46;
    const k = 1 - Math.exp(-dt * 6);
    m.x += (tx - m.x) * k;
    m.y += (ty - m.y) * k;

    if (!this.inAction) return;
    m.zapT -= dt;
    if (m.zapT > 0) return;
    m.zapT = 1.5;
    const near = this.nearestEnemyIndex(m.x, m.y);
    const dmg = 1.4 * this.rankMul();
    if (near.i >= 0 && near.d < 350) {
      const e = this.enemies[near.i];
      this.zaps.push({ x1: m.x, y1: m.y - 6, x2: e.x, y2: e.y, life: 0.09 });
      this.addSparks(e.x, e.y, "#bfe9ff", 3, 90, 280, 0.25, "dot", 0, 2);
      this.sfxAt("sting", e.x, 1.5);
      this.damageEnemy(near.i, dmg);
      return;
    }
    const b = this.boss;
    if (b && Math.hypot(b.x - m.x, b.y - m.y) < 380) {
      this.zaps.push({ x1: m.x, y1: m.y - 6, x2: b.x + rand(-40, 40), y2: b.y + 20, life: 0.09 });
      this.sfxAt("sting", b.x, 1.4);
      this.hitBoss(2 * this.rankMul());
    }
  }

  private explodeMine(index: number): void {
    const m = this.mines[index];
    if (!m) return;
    this.mines.splice(index, 1);
    this.spawnExplosion(m.x, m.y, 26, "#ff8a5c");
    this.addShockwave(m.x, m.y, 14, 420, 0.35, "#ffb04a", 10, rand(0, TAU), 2.2);
    this.sfxAt("explode", m.x, 1.2);
    const p = this.player;
    if (p.alive && Math.hypot(p.x - m.x, p.y - m.y) < 86) this.hurtPlayer();
  }

  private updateMines(dt: number): void {
    const p = this.player;
    for (let i = this.mines.length - 1; i >= 0; i -= 1) {
      const m = this.mines[i];
      m.t += dt;
      m.armT += dt;
      m.y += 34 * dt;
      m.x += Math.sin(m.t * 1.3) * 6 * dt;
      if (m.y > this.H + 30) {
        this.mines.splice(i, 1);
        continue;
      }
      if (m.armT > 0.5 && p.alive && Math.hypot(p.x - m.x, p.y - m.y) < 50) {
        this.explodeMine(i);
      }
    }
  }

  /** Storm weather: lightning over the Shelf (Acts I–III), clear when the deck burns. */
  private updateWeather(dt: number): void {
    if (this.phase !== "playing" || actForSector(this.level) >= 4 || this.fogLift > 0) return;
    this.lightningT -= dt;
    if (this.lightningT > 0) return;
    this.lightningT = rand(6, 13);
    this.strikeFlash = 0.55;
    this.sfx.play("storm");
  }

  /** The Act II salvage tanker crossing the corridor (atmospheric, drops supplies). */
  private updateTanker(dt: number): void {
    const t = this.tanker;
    if (actForSector(this.level) !== 2 || this.phase !== "playing") {
      t.active = false;
      return;
    }
    if (!t.active) {
      t.timer -= dt;
      if (t.timer > 0 || !this.inAction) return;
      t.active = true;
      t.x = -190;
      t.y = this.H * 0.3;
      if (!t.announced) {
        t.announced = true;
        this.pushComms("LANTERN — Tanker in your corridor, Four. Keep the Choir off her back and she'll drop what she can spare.", 6.8);
      }
      return;
    }
    t.x += 56 * dt;
    if (t.x > this.W + 190) {
      t.active = false;
      t.timer = rand(17, 24);
      this.spawnPickup(clamp(t.x - 190, 60, this.W - 60), t.y + 44, "repair");
      this.pushComms("LANTERN — Tanker clear. Supplies away. Even out here, somebody still shares.", 5.6);
    }
  }

  private initializeLevel(level: number): void {
    this.level = level;
    this.killsLevel = 0;
    this.levelPhase = "intro";
    // Every sector is a wave sweep followed by its own Leviathan.
    this.targetKills = 4 + Math.ceil(level * 1.2);
    this.levelTimer = level === 1 ? 1.45 : 1.2;
    this.spawnTimer = 0.4;
    this.spawnGap = Math.max(0.3, 0.92 - 0.045 * level);
    const beat = beatForSector(level);
    this.comms = `${beat.speaker.toUpperCase()} — ${beat.text}`;
    this.commsTimer = 6.4;
    this.playCommsCue(beat.speaker);
    // Diegetic objectives: the rogue relay (Act I) and hidden jammer buoys.
    this.buoys = [];
    if (level === 1) this.spawnBuoy("relay", this.W * 0.5, 168);
    else if ([2, 3, 5, 6, 8, 9].includes(level)) {
      this.spawnBuoy("jammer", rand(96, Math.max(97, this.W - 96)), -36);
    }
    this.banner = {
      title: `SECTOR ${pad2(level)}`,
      sub: beat.tag,
      t: 0,
      duration: 1.65,
      tone: "player",
    };
    this.storyMax = Math.max(this.storyMax, level);
    this.callbacks.onStory?.(this.storyMax);
    if (level >= 2 && !this.wingmanOn) {
      this.wingmanOn = true;
      this.wingman.x = clamp(this.player.x - 56, 24, Math.max(24, this.W - 24));
      this.wingman.y = clamp(this.player.y + 30, this.minPlayerY(), this.H - 34);
      this.wingman.fireTimer = 0.5;
      this.addFloatText(this.player.x, this.player.y - 92, "PIP ONLINE", COLORS.cyan, clamp(this.W * 0.024, 13, 18), 1.5);
      this.addShockwave(this.player.x - 52, this.player.y + 26, 20, 420, 0.42, COLORS.cyan, 12, rand(0, TAU), 2);
      this.sfx.play("radio");
      this.sfx.play("powerup");
    }
    this.emitHud(true);
  }

  /** Wave quota met: clear the leftovers and call in this sector's boss. */
  private beginBossPhase(): void {
    if (this.levelPhase !== "combat") return;
    this.levelPhase = "boss";
    this.bossSpawnTimer = 1.2;
    // Let the sector transmission fade out so it never covers the creature.
    if (this.commsTimer > 1.1) this.commsTimer = 1.1;
    this.sweepField();
    this.neutralizeBullets();
    this.banner = {
      title: `LEVIATHAN ${roman(this.level)}`,
      sub: "RIFT ENTITY SURFACING — AIM FOR THE EYE",
      t: 0,
      duration: 1.85,
      tone: "enemy",
    };
    this.flash = Math.max(this.flash, 0.16);
    this.sfx.play("klaxon");
    const bossLine = BOSS_LINES[actForSector(this.level)] ?? BOSS_LINES[1];
    this.pushComms(`${bossLine.speaker} — ${bossLine.text}`, 6.8);
    this.emitHud(true);
  }

  private updateLevelFlow(dt: number): void {
    if (this.levelPhase === "intro") {
      this.levelTimer -= dt;
      if (this.levelTimer <= 0) {
        this.levelPhase = "combat";
        this.spawnTimer = 0.35;
        this.emitHud(true);
      }
    } else if (this.levelPhase === "boss") {
      if (this.bossSpawnTimer > 0) {
        this.bossSpawnTimer -= dt;
        if (this.bossSpawnTimer <= 0) this.spawnBoss();
      }
    } else if (this.levelPhase === "clear") {
      this.levelTimer -= dt;
      if (this.levelTimer <= 0) {
        this.initializeLevel(this.level + 1);
      }
    }
  }

  private updateBanner(dt: number): void {
    if (!this.banner) return;
    this.banner.t += dt;
    if (this.banner.t >= this.banner.duration) this.banner = null;
  }

  private clearLevel(): void {
    if (this.levelPhase === "clear") return;
    this.levelPhase = "clear";
    this.levelTimer = 2.35;
    this.sweepField();
    this.neutralizeBullets();

    const bonus = 800 + this.level * 150;
    this.score += bonus;
    this.banner = {
      title: "SECTOR CLEAR",
      sub: `RANK ${roman(this.rank)} · +${bonus} BONUS`,
      t: 0,
      duration: 2.05,
      tone: "player",
    };
    this.sfx.play("levelUp");
    this.emitHud(true);
  }

  private sweepField(): void {
    for (let i = this.enemies.length - 1; i >= 0; i -= 1) {
      const e = this.enemies[i];
      this.spawnExplosion(e.x, e.y, Math.max(16, e.r * 0.8), COLORS.coral);
    }
    this.enemies = [];
  }

  private neutralizeBullets(): void {
    for (const b of this.enemyBullets) {
      this.addSparks(b.x, b.y, COLORS.amber, 1, 60, 140, 0.3, "dot", 0, 1.5);
    }
    this.enemyBullets = [];
  }

  /* ---------------------------------------------------------------------- */
  /*                                 Spawning                               */
  /* ---------------------------------------------------------------------- */

  private updateSpawner(dt: number): void {
    if (this.levelPhase !== "combat") return;
    if (this.boss) return;
    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;
    this.spawnTimer = this.spawnGap * rand(0.84, 1.16);
    if (this.enemies.length >= Math.min(16, 11 + Math.floor(this.level / 3))) {
      this.spawnTimer = 0.25;
      return;
    }
    this.spawnWave();
  }

  private spawnWave(): void {
    const lv = this.level;
    const turretCount = this.enemies.reduce((n, e) => n + (e.type === "turret" ? 1 : 0), 0);
    const heavyCount = this.enemies.reduce((n, e) => n + (e.type === "marauder" ? 1 : 0), 0);
    const options: Array<{ type: NormalEnemyType; weight: number }> = [
      { type: "drone", weight: 38 },
    ];
    // Variety from the first sector: Lances dive at you and Sabres dogfight you.
    options.push({ type: "dart", weight: 22 });
    options.push({ type: "dogfighter", weight: 20 });
    if (lv >= 2) options.push({ type: "wasp", weight: 14 });
    if (lv >= 3 && turretCount < Math.min(3, 1 + Math.floor(lv / 4))) {
      options.push({ type: "turret", weight: 14 });
    }
    // The alien army fields its own jet designs: Wasp interceptors from sector 2,
    // Marauder bombers from sector 5.
    if (lv >= 3) options.push({ type: "splitter", weight: 17 });
    if (lv >= 5 && heavyCount < 1 + Math.floor((lv - 5) / 6)) {
      options.push({ type: "marauder", weight: 12 });
    }

    const totalWeight = options.reduce((sum, o) => sum + o.weight, 0);
    let roll = Math.random() * totalWeight;
    let type: NormalEnemyType = "drone";
    for (const option of options) {
      roll -= option.weight;
      if (roll <= 0) {
        type = option.type;
        break;
      }
    }

    const margin = 68;
    const x = rand(margin, Math.max(margin + 1, this.W - margin));

    if (type === "drone" && this.enemies.length <= 9 && Math.random() < 0.34) {
      const span = Math.min(60, this.W * 0.15);
      for (const offset of [-span, 0, span]) {
        this.addEnemy("drone", clamp(x + offset, 40, Math.max(40, this.W - 40)), {
          y: -50 - Math.abs(offset) * 0.35,
        });
      }
    } else if (type === "dogfighter" && lv >= 3 && this.enemies.length <= 9 && Math.random() < 0.4) {
      const span = Math.min(120, this.W * 0.22);
      this.addEnemy("dogfighter", clamp(x - span / 2, 50, Math.max(50, this.W - 50)), { y: -56 });
      this.addEnemy("dogfighter", clamp(x + span / 2, 50, Math.max(50, this.W - 50)), { y: -96 });
    } else {
      this.addEnemy(type, x);
    }
  }

  private makeEnemy(
    type: NormalEnemyType,
    x: number,
    opts: { y?: number; vx?: number; vy?: number } = {},
  ): Enemy {
    const lv = this.level;
    const ramp = clamp(lv - 1, 0, 16);
    const mul = (1 + ramp * 0.06) * this.fieldFactor;
    const e: Enemy = {
      type,
      x,
      y: opts.y ?? -50,
      baseX: x,
      vx: opts.vx ?? 0,
      vy: opts.vy ?? 0,
      speed: 0,
      hSpeed: 0,
      amp: 0,
      freq: 0,
      sway: 0,
      seed: rand(0, TAU),
      hoverY: 0,
      hp: 1,
      maxHp: 1,
      r: 20,
      score: 100,
      age: 0,
      rot: 0,
      rotSpeed: 0,
      flash: 0,
      shootTimer: 0,
      shootInterval: 1,
      bulletSpeed: 0,
      entered: false,
      patternIndex: 0,
      patternTimer: 0,
      bossIndex: 0,
      targetY: 0,
      phase: 0,
      cantor: false,
      dartT: 0,
    };

    switch (type) {
      case "drone":
        e.r = 20;
        e.hp = Math.min(4, 1 + Math.floor((lv - 1) / 4));
        e.score = 100;
        e.speed = (150 + 7 * lv) * mul;
        e.freq = 1.5 + Math.random() * 1.3;
        e.sway = 26 + Math.random() * 26;
        break;
      case "dart":
        e.r = 19;
        e.hp = Math.min(6, 2 + Math.floor((lv - 1) / 5));
        e.score = 160;
        e.speed = (225 + 8 * lv) * mul;
        e.hSpeed = e.speed * 0.9 * this.wideFactor;
        break;
      case "splitter":
        e.r = 26;
        e.hp = Math.min(7, 3 + Math.floor(lv / 5));
        e.score = 240;
        e.speed = (118 + 5 * lv) * mul;
        e.amp = 38 + Math.random() * 28;
        e.rotSpeed = (Math.random() < 0.5 ? -1 : 1) * rand(0.9, 1.5);
        break;
      case "shard":
        e.r = 13;
        e.hp = 1;
        e.score = 60;
        e.speed = 1;
        e.vx = opts.vx ?? rand(-150, 150);
        e.vy = opts.vy ?? rand(220, 280) * mul;
        e.rotSpeed = rand(-5, 5);
        break;
      case "turret":
        e.r = 29;
        e.hp = Math.min(16, 5 + Math.floor(lv * 0.75));
        e.score = 320;
        e.speed = (170 + 5 * lv) * mul;
        e.hoverY = rand(this.H * 0.16, this.H * 0.29);
        e.amp = 46 + Math.random() * 34;
        e.shootInterval = Math.max(1.05, 2.5 - lv * 0.07);
        e.bulletSpeed = 235 + lv * 10;
        e.shootTimer = 1.1 + Math.random();
        break;
      case "dogfighter":
        e.r = 20;
        e.hp = Math.min(8, 3 + Math.floor((lv - 1) / 3));
        e.score = 220;
        e.speed = (296 + 7 * lv) * mul;
        e.shootInterval = 0.55;
        e.bulletSpeed = 305 + lv * 8;
        e.shootTimer = 0.6 + Math.random() * 0.5;
        break;
      case "wasp":
        e.r = 19;
        e.hp = Math.min(8, 2 + Math.floor((lv - 1) / 4));
        e.score = 200;
        e.speed = (150 + 6 * lv) * mul;
        e.amp = 62 + Math.random() * 56;
        e.freq = 1.6 + Math.random() * 0.9;
        e.shootInterval = Math.max(1.05, 2.1 - lv * 0.06);
        e.bulletSpeed = 250 + lv * 9;
        e.shootTimer = 0.9 + Math.random() * 0.9;
        break;
      case "marauder":
        e.r = 34;
        e.hp = Math.min(28, 9 + Math.floor(lv * 0.85));
        e.score = 420;
        e.speed = (62 + 2.6 * lv) * mul;
        e.amp = 28 + Math.random() * 22;
        e.freq = 0.62 + Math.random() * 0.3;
        e.shootInterval = Math.max(1.5, 2.9 - lv * 0.07);
        e.bulletSpeed = 220 + lv * 8;
        e.shootTimer = 1.1 + Math.random();
        break;
      default:
        break;
    }

    e.maxHp = e.hp;
    const margin =
      type === "shard" ? 26 : type === "marauder" ? 78 : type === "turret" ? 54 : type === "wasp" ? 44 : 48;
    e.x = clamp(x, margin, Math.max(margin, this.W - margin));
    e.baseX = e.x;
    return e;
  }

  private addEnemy(
    type: NormalEnemyType,
    x: number,
    opts: { y?: number; vx?: number; vy?: number } = {},
  ): Enemy {
    const e = this.makeEnemy(type, x, opts);
    if (this.enemies.length < 24) this.enemies.push(e);
    return e;
  }

  private spawnBoss(): void {
    const tier = Math.max(1, this.level);
    const hoverY = clamp(this.H * 0.232, 172, 232);
    // Quadratic growth: every sector's Leviathan is tougher than the last and
    // takes real time to wear down, even for a ranked-up pilot.
    const hp = Math.round(520 + 360 * (tier - 1) + 30 * tier * (tier - 1));
    const b: Enemy = {
      type: "boss",
      x: this.W / 2,
      y: -190,
      baseX: this.W / 2,
      vx: 0,
      vy: 0,
      speed: 215,
      hSpeed: 0,
      amp: 0,
      freq: 0,
      sway: 0,
      seed: rand(0, TAU),
      hoverY,
      hp,
      maxHp: hp,
      r: 96,
      score: 3500 + (tier - 1) * 900,
      age: 0,
      rot: 0,
      rotSpeed: 0,
      flash: 0,
      shootTimer: 0.45,
      shootInterval: 0.95,
      bulletSpeed: Math.min(600, 300 + tier * 18),
      entered: false,
      patternIndex: 0,
      patternTimer: Math.max(2.4, 4.2 - tier * 0.12),
      bossIndex: tier,
      targetY: hoverY,
      phase: 0,
    };
    if (this.level % 10 === 0) {
      // Cantor-01: the command craft that learned to fly like you.
      b.cantor = true;
      b.hp = Math.round(b.hp * 1.25);
      b.maxHp = b.hp;
      b.score += 2500;
    }
    this.boss = b;
    this.addShockwave(this.W / 2, hoverY + 40, 40, 1000, 0.8, "#ff4a30", 14, rand(0, TAU), 3);
    this.shake = Math.max(this.shake, 10);
    this.sfx.play("roar");
  }

  /** Act II+ Leviathans seed the lane with proximity mines. */
  private dropMines(b: Enemy, count: number): void {
    for (let i = 0; i < count; i += 1) {
      this.mines.push({
        x: clamp(b.x + (i - (count - 1) / 2) * 64 + rand(-14, 14), 40, Math.max(40, this.W - 40)),
        y: b.y + 56,
        t: rand(0, TAU),
        armT: 0,
      });
    }
  }

  private spawnBossAdds(): void {
    if (this.enemies.length >= 7) return;
    const tier = this.boss?.bossIndex ?? 1;
    this.addEnemy("drone", this.W * 0.14, { y: -46 });
    this.addEnemy("drone", this.W * 0.86, { y: -46 });
    if (tier >= 2 && this.enemies.length < 7) this.addEnemy("dart", this.W * 0.5);
    if (tier >= 4 && this.enemies.length < 7) this.addEnemy("drone", this.W * 0.36, { y: -84 });
    if (tier >= 4 && this.enemies.length < 7) this.addEnemy("dogfighter", this.W * 0.5, { y: -70 });
    if (tier >= 5 && this.enemies.length < 7) this.addEnemy("wasp", this.W * 0.24, { y: -78 });
    if (tier >= 6 && this.enemies.length < 7) this.addEnemy("splitter", this.W * 0.68, { y: -64 });
    if (tier >= 8 && this.enemies.length < 7) this.addEnemy("turret", this.W * 0.76, { y: -90 });
  }

  /* ---------------------------------------------------------------------- */
  /*                                  Player                                */
  /* ---------------------------------------------------------------------- */

  private minPlayerY(): number {
    return this.boss ? clamp(this.H * 0.56, 240, 330) : clamp(this.H * 0.42, 210, 300);
  }

  /** Shorter worlds (landscape phones) run the simulation a little slower. */
  private get fieldFactor(): number {
    return clamp(this.H / BASE_H, 0.72, 1);
  }

  /** Keeps horizontal handling time consistent on wide or narrow frames. */
  private get wideFactor(): number {
    return clamp(this.W / 756, 0.8, 2.2);
  }

  private updatePlayer(dt: number): void {
    const p = this.player;
    if (!p.alive) return;
    p.invuln = Math.max(0, p.invuln - dt);
    p.hurt = Math.max(0, p.hurt - dt);

    let dirX = 0;
    let dirY = 0;
    if (this.keys.has("ArrowLeft") || this.keys.has("KeyA")) dirX -= 1;
    if (this.keys.has("ArrowRight") || this.keys.has("KeyD")) dirX += 1;
    if (this.keys.has("ArrowUp") || this.keys.has("KeyW")) dirY -= 1;
    if (this.keys.has("ArrowDown") || this.keys.has("KeyS")) dirY += 1;
    const mag = Math.hypot(dirX, dirY);
    if (mag > 0) {
      dirX /= mag;
      dirY /= mag;
    }

    let desiredVx = 0;
    let desiredVy = 0;
    const pointer = this.pointer;
    if (pointer.active) {
      // Two-stage smoothing: low-pass the drag target, then ramp velocity to it.
      const rawTx = clamp(pointer.startX + pointer.dx * 1.12, 34, this.W - 34);
      const rawTy = clamp(pointer.startY + pointer.dy * 1.12, this.minPlayerY(), this.H - 52);
      const ks = 1 - Math.exp(-dt * 26);
      if (!pointer.hasSmooth) {
        pointer.sx = rawTx;
        pointer.sy = rawTy;
        pointer.hasSmooth = true;
      }
      pointer.sx += (rawTx - pointer.sx) * ks;
      pointer.sy += (rawTy - pointer.sy) * ks;
      const capX = 920 * this.wideFactor * this.airframe.speedMul;
      desiredVx = clamp((pointer.sx - p.x) * 11, -capX, capX);
      desiredVy = clamp((pointer.sy - p.y) * 11, -920 * this.airframe.speedMul, 920 * this.airframe.speedMul);
    } else if (mag > 0) {
      const sp = this.airframe.speedMul;
      desiredVx = dirX * PLAYER_SPEED * this.wideFactor * this.fieldFactor * sp;
      desiredVy = dirY * PLAYER_SPEED * this.fieldFactor * sp;
    }

    if (this.overdriveT > 0) {
      desiredVx *= 1.15;
      desiredVy *= 1.15;
    }

    // Acceleration-ramped velocity: fast response, no jitter, soft stops.
    const rate = pointer.active ? 4600 : mag > 0 ? 3600 : 3000;
    p.vx += clamp(desiredVx - p.vx, -rate * dt, rate * dt);
    p.vy += clamp(desiredVy - p.vy, -rate * dt, rate * dt);
    p.x = clamp(p.x + p.vx * dt, 34, this.W - 34);
    p.y = clamp(p.y + p.vy * dt, this.minPlayerY(), this.H - 52);

    this.sfx.setThrust(clamp(Math.hypot(p.vx, p.vy) / 660, 0, 1));
    this.speedRatio = clamp(Math.hypot(p.vx, p.vy) / 660, 0, 1);
    // Wingtip vapor in hard banks — the sky answers your turns.
    if (Math.abs(p.vx) > 430) {
      this.vaporT -= dt;
      if (this.vaporT <= 0) {
        this.vaporT = 0.05;
        const side = p.vx > 0 ? -1 : 1;
        this.addSparks(p.x + side * 33, p.y + 13, "#d7e9ff", 1, 12, 42, 0.4, "smoke", -10, 1.2);
      }
    }
    this.trailT -= dt;
    if (this.trailT <= 0) {
      this.trailT = 0.016;
      this.trail.push({ x: p.x - p.vx * 0.02, y: p.y + 36, life: 0.5, max: 0.5 });
      if (this.trail.length > 42) this.trail.shift();
    }

    const targetTilt = clamp(p.vx / 720, -1, 1) * 0.22;
    p.tilt += (targetTilt - p.tilt) * (1 - Math.exp(-dt * 10));

    if (dirX < 0) this.habits.left += dt;
    else if (dirX > 0) this.habits.right += dt;

    p.fireTimer -= dt;
    const held = this.keys.has("Space") || this.pointer.active;
    if (held) {
      this.habits.burstT += dt;
      if (!this.charging) {
        this.charging = true;
        this.charge = 0;
        this.chargeReady = false;
      }
      this.charge = Math.min(1, this.charge + dt / (this.airframe.chargeTime * (1 - this.meta.lv.charge * 0.08) * (this.planSet.has("fastcap") ? 0.8 : 1)));

      this.chargeFx -= dt;
      if (this.chargeFx <= 0) {
        this.chargeFx = 0.055;
        this.spawnChargeMotes();
      }
      this.chargeSfxTimer -= dt;
      if (this.chargeSfxTimer <= 0) {
        this.chargeSfxTimer = 0.13;
        this.sfx.play("charge", 0.7 + this.charge * 1.1);
      }
      if (this.charge >= 1 && !this.chargeReady) {
        this.chargeReady = true;
        this.sfx.play("chargeReady");
        this.addShockwave(p.x, p.y, 40, 260, 0.42, "#ff4a30", 12, rand(0, TAU), 2.2);
        this.addSparks(p.x, p.y, "#ff5a3c", 14, 140, 420, 0.42, "streak", 0, 2.2);
        this.addBurst(p.x, p.y, 60, "#ff5a3c", 0.4);
      }

      if (p.fireTimer <= 0) this.firePlayerWeapon();
    } else if (this.charging) {
      this.charging = false;
      if (this.habits.burstT > 0.12) {
        this.habits.bursts.push(this.habits.burstT);
        if (this.habits.bursts.length > 14) this.habits.bursts.shift();
      }
      this.habits.burstT = 0;
      const released = this.charge;
      this.charge = 0;
      this.chargeReady = false;
      if (released >= this.airframe.chargeMin) this.releaseBeam(released);
    }
  }

  private spawnChargeMotes(): void {
    const p = this.player;
    const a = rand(0, TAU);
    const dist = rand(58, 108) * (1 - this.charge * 0.22);
    const x = p.x + Math.cos(a) * dist;
    const y = p.y + Math.sin(a) * dist;
    this.addSparks(x, y, this.charge >= 1 ? "#fff0d8" : "#ff5a3c", 1, 220, 320, 0.3, "dot", 0, 0.4, 0.35, a + Math.PI);
  }

  /** Geometry of a jet's charged laser: pillar, twin parallel rails or a prism fan. */
  private laserRayGeometry(
    style: JetStyle["laser"],
    half: number,
  ): Array<{ ox: number; angle: number; half: number; mul: number }> {
    if (style === "lance") {
      // Boss-hunter lance: one thin, brutal line.
      return [{ ox: 0, angle: 0, half: Math.max(10, half * 0.3), mul: 1.55 }];
    }
    if (style === "fan") {
      // Flanker fan: four prongs rake the whole lane.
      return [-0.21, -0.07, 0.07, 0.21].map((a) => ({
        ox: 0,
        angle: a,
        half: Math.max(10, half * 0.26),
        mul: 0.44,
      }));
    }
    if (style === "stinger") {
      // One razor-thin lance: narrow, fast to charge, brutal on a single target.
      return [{ ox: 0, angle: 0, half: Math.max(9, half * 0.34), mul: 1.4 }];
    }
    if (style === "fang") {
      // Nightfang: two blades rake inward and merge into one lance ahead of the nose.
      const off = Math.min(this.W * 0.05, 9);
      return [
        { ox: -off, angle: 0.026, half: Math.max(12, half * 0.36), mul: 0.62 },
        { ox: off, angle: -0.026, half: Math.max(12, half * 0.36), mul: 0.62 },
      ];
    }
    if (style === "helix") {
      // Two thin lances crossing into an X a little above the nose.
      const off = Math.min(this.W * 0.08, Math.max(9, 11));
      return [
        { ox: -off, angle: 0.058, half: Math.max(11, half * 0.3), mul: 0.72 },
        { ox: off, angle: -0.058, half: Math.max(11, half * 0.3), mul: 0.72 },
      ];
    }
    if (style === "twin") {
      const off = Math.min(this.W * 0.17, Math.max(15, 18 + half * 0.3));
      return [
        { ox: -off, angle: 0, half: half * 0.42, mul: 0.68 },
        { ox: off, angle: 0, half: half * 0.42, mul: 0.68 },
      ];
    }
    if (style === "prism") {
      return [
        { ox: 0, angle: 0, half: half * 0.34, mul: 0.64 },
        { ox: 0, angle: -0.17, half: half * 0.27, mul: 0.56 },
        { ox: 0, angle: 0.17, half: half * 0.27, mul: 0.56 },
      ];
    }
    return [{ ox: 0, angle: 0, half, mul: 1 }];
  }

  /** Fires the charged red laser: airframe-specific style that pierces the column. */
  private releaseBeam(charge: number): void {
    const p = this.player;
    if (!p.alive) return;
    const craft = this.airframe;
    const half = Math.min(this.W * 0.42, (36 + charge * 92) * craft.laserWidthMul);
    const originY = p.y - 46;
    this.beam = { x: p.x, y: originY, half, life: BEAM_LIFE, maxLife: BEAM_LIFE, charge, style: craft.laser };
    this.camKick = Math.max(this.camKick, 0.045);
    this.flash = Math.max(this.flash, 0.42 + charge * 0.5);
    this.shake = Math.max(this.shake, 14 + charge * 26);
    p.vy += 210 * charge;
    p.vx *= 0.4;
    p.invuln = Math.max(p.invuln, 0.22 + charge * 0.2);

    const hot = craft.laser === "prism" ? "#ff2a5a" : "#ff4a30";
    this.addBurst(p.x, originY - 10, 80 + charge * 92, hot, 0.55);
    this.addBurst(p.x, originY - 10, 52 + charge * 58, "#fff0d8", 0.38);
    this.addShockwave(p.x, originY, half * 0.6, 1000, 0.55, hot, 14, rand(0, TAU), 3.2);
    this.addShockwave(p.x, originY, half * 0.34, 1500, 0.46, "#fff0d8", 14, rand(0, TAU), 2.2);
    this.addSparks(p.x, originY, "#ff5a3c", 26, 240, 980, 0.55, "streak", 0, 1.5);
    this.addSparks(p.x, originY, "#fff0d8", 12, 180, 760, 0.42, "dot", 0, 1.6);
    this.addSparks(p.x, originY, "#9fb6d8", 8, 40, 150, 0.9, "smoke", -20, 1.4);
    this.sfx.play("beam");
    this.habits.laserUses += 1;
    this.hasFired = true;

    if (this.inAction) {
      // Rank, laser level and the airframe's own laser bonus all feed the beam.
      const base =
        (10 + charge * 46) * (1 + (this.laserLv - 1) * 0.12) * this.rankMul() * craft.laserDmgMul;
      const rays = this.laserRayGeometry(craft.laser, half);

      for (let j = this.buoys.length - 1; j >= 0; j -= 1) {
        const buoy = this.buoys[j];
        if (buoy.y > originY + 20) continue;
        let dealt = 0;
        for (const ray of rays) {
          const rx = p.x + ray.ox + Math.tan(ray.angle) * (originY - buoy.y);
          if (Math.abs(buoy.x - rx) <= ray.half + buoy.r * 0.92) dealt += base * ray.mul;
        }
        if (dealt > 0) this.damageBuoy(j, dealt);
      }

      for (let j = this.enemies.length - 1; j >= 0; j -= 1) {
        const e = this.enemies[j];
        if (!e || e.y > originY + 20) continue;
        let dealt = 0;
        for (const ray of rays) {
          const rx = p.x + ray.ox + Math.tan(ray.angle) * (originY - e.y);
          if (Math.abs(e.x - rx) <= ray.half + e.r * 0.92) dealt += base * ray.mul;
        }
        if (dealt > 0) {
          this.addBurst(e.x, e.y, Math.max(26, e.r * 1.6), "#ffd9b0", 0.32);
          this.addSparks(e.x, e.y, "#ff5a3c", 6, 180, 620, 0.4, "streak", 60, 2);
          this.damageEnemy(j, dealt);
        }
      }

      const boss = this.boss;
      if (boss && boss.y < originY + 20) {
        let dealt = 0;
        for (const ray of rays) {
          const rx = p.x + ray.ox + Math.tan(ray.angle) * (originY - boss.y);
          if (Math.abs(boss.x - rx) <= ray.half + 100) dealt += base * ray.mul;
        }
        if (dealt > 0) {
          this.addBurst(boss.x, boss.y + 16, 120, "#ffd9b0", 0.4);
          this.hitBoss(dealt * 0.95);
        }
      }

      for (let i = this.enemyBullets.length - 1; i >= 0; i -= 1) {
        const b = this.enemyBullets[i];
        if (!b) continue;
        let cleared = Math.hypot(b.x - p.x, b.y - p.y) < 220;
        if (!cleared && b.y <= originY + 12) {
          for (const ray of rays) {
            const rx = p.x + ray.ox + Math.tan(ray.angle) * (originY - b.y);
            if (Math.abs(b.x - rx) <= ray.half + 24) {
              cleared = true;
              break;
            }
          }
        }
        if (cleared) {
          this.addSparks(b.x, b.y, "#ffe2b0", 2, 60, 180, 0.25, "dot", 0, 2);
          this.enemyBullets.splice(i, 1);
        }
      }
    }
    this.emitHud(true);
  }

  private updateBeam(dt: number): void {
    const b = this.beam;
    if (!b) return;
    b.life -= dt;
    if (b.life <= 0) this.beam = null;
  }

  private nearestTarget(x: number, y: number): { x: number; y: number } | null {
    let bestX = 0;
    let bestY = 0;
    let bestD = Infinity;
    let found = false;
    for (const e of this.enemies) {
      const dx = e.x - x;
      const dy = e.y - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        bestX = e.x;
        bestY = e.y;
        found = true;
      }
    }
    const boss = this.boss;
    if (boss) {
      const bx = boss.x;
      const by = boss.y + 16;
      const dx = bx - x;
      const dy = by - y;
      const d = (dx * dx + dy * dy) * 0.5;
      if (d < bestD) {
        bestD = d;
        bestX = bx;
        bestY = by;
        found = true;
      }
    }
    return found ? { x: bestX, y: bestY } : null;
  }

  private launchMissiles(): void {
    const p = this.player;
    const stats = this.missileStats();
    const sides: number[] =
      stats.count >= 5
        ? [0, -1, 1, -2, 2]
        : stats.count === 4
          ? [-1, 1, -2, 2]
          : stats.count === 3
            ? [0, -1, 1]
            : stats.count === 2
              ? [-1, 1]
              : [this.missileSide];
    if (stats.count === 1) this.missileSide = -this.missileSide;
    this.sfx.play("lockon");
    for (const side of sides.slice(0, stats.count)) {
      const x = clamp(p.x + side * 21, 16, Math.max(16, this.W - 16));
      const y = p.y + 4;
      this.missiles.push({
        x,
        y,
        vx: side * 130,
        vy: -430,
        angle: 0,
        life: 4.6,
        trail: 0,
        smoke: 0,
        seed: rand(0, TAU),
        homing: true,
        dmg: stats.dmg,
        splash: stats.splash,
        bossDmg: stats.bossDmg,
        age: 0,
        anchor: side * 21,
        fan: 0,
      });
      this.addSparks(x, y, COLORS.amber, 4, 50, 160, 0.25, "dot", 0, 2);
      this.addSparks(x, y, "#9fb6d8", 2, 20, 60, 0.5, "smoke", -20, 1.6);
      this.sfx.play("missile", 1, clamp(side * 0.55, -0.7, 0.7));
    }
  }

  private updateMissiles(dt: number): void {
    const p = this.player;
    if (p.alive) {
      this.missileTimer -= dt;
      if (this.missileTimer <= 0) {
        const hasTarget = this.enemies.length > 0 || this.boss !== null;
        if (hasTarget && this.levelPhase !== "clear") {
          this.launchMissiles();
          this.missileTimer = this.missileStats().interval * rand(0.94, 1.06);
        } else {
          this.missileTimer = 0.3;
        }
      }
    }

    for (let i = this.missiles.length - 1; i >= 0; i -= 1) {
      const m = this.missiles[i];
      if (!m) continue;
      m.life -= dt;
      m.age += dt;

      // Rail-ride: the missile sits on your wing for a beat, then ignites.
      if (m.age < 0.22) {
        m.x = clamp(p.x + m.anchor, 14, Math.max(14, this.W - 14));
        m.y = p.y + 6 + m.age * 26;
        m.angle = -Math.PI;
        if (m.age + dt >= 0.22) {
          if (m.homing) {
            m.vx = Math.sign(m.anchor || 1) * 120;
            m.vy = -430;
          } else {
            m.vx = Math.sin(m.fan) * 780;
            m.vy = -Math.cos(m.fan) * 780;
          }
          this.addSparks(m.x, m.y + 8, "#ffb04a", 3, 40, 140, 0.25, "smoke", 60, 1.6);
        }
        continue;
      }

      const heading = Math.atan2(m.vy, m.vx);
      let h2 = heading;
      if (m.homing) {
        const target = this.nearestTarget(m.x, m.y);
        if (target) {
          const desired = Math.atan2(target.y - m.y, target.x - m.x);
          let diff = desired - heading;
          while (diff > Math.PI) diff -= TAU;
          while (diff < -Math.PI) diff += TAU;
          h2 = heading + clamp(diff, -5.2 * dt, 5.2 * dt);
        }
        const speed = Math.min(760, Math.hypot(m.vx, m.vy) + 540 * dt);
        m.vx = Math.cos(h2) * speed;
        m.vy = Math.sin(h2) * speed;
      }
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.angle = h2 - Math.PI / 2;

      m.trail -= dt;
      if (m.trail <= 0) {
        m.trail = 0.028;
        this.addSparks(
          m.x - Math.cos(h2) * 15,
          m.y - Math.sin(h2) * 15,
          "#ffc36a",
          1,
          24,
          70,
          0.26,
          "dot",
          0,
          2.2,
          0.6,
          h2 + Math.PI,
        );
      }
      m.smoke -= dt;
      if (m.smoke <= 0) {
        m.smoke = 0.075;
        this.addSparks(
          m.x - Math.cos(h2) * 18,
          m.y - Math.sin(h2) * 18,
          "#8fa6c8",
          1,
          10,
          40,
          0.55,
          "smoke",
          -14,
          1.8,
          0.9,
          h2 + Math.PI,
        );
      }

      let hit = false;
      for (let j = this.enemies.length - 1; j >= 0; j -= 1) {
        const e = this.enemies[j];
        if (!e) continue;
        const dx = e.x - m.x;
        const dy = e.y - m.y;
        const rr = e.r + 10;
        if (dx * dx + dy * dy <= rr * rr) {
          this.missiles.splice(i, 1);
          this.explodeMissile(m, j);
          hit = true;
          break;
        }
      }
      if (hit) continue;

      const boss = this.boss;
      if (boss) {
        const nx = (m.x - boss.x) / 116;
        const ny = (m.y - (boss.y + 2)) / 88;
        if (nx * nx + ny * ny <= 1) {
          this.missiles.splice(i, 1);
          this.explodeMissile(m, null);
          continue;
        }
      }

      if (m.life <= 0 || m.y < -130 || m.y > this.H + 90 || m.x < -100 || m.x > this.W + 100) {
        this.missiles.splice(i, 1);
      }
    }
  }

  /** Splash-damage missile detonation. */
  /** Splash-damage missile detonation; numbers come from the missile itself. */
  private explodeMissile(m: Missile, hitIndex: number | null): void {
    const radius = 92;
    this.addBurst(m.x, m.y, 66, "#ffd75c", 0.4);
    this.addShockwave(m.x, m.y, 24, 540, 0.4, "#ffd75c", 12, rand(0, TAU), 2.6);
    this.addSparks(m.x, m.y, "#ffb04a", 18, 160, 620, 0.5, "streak", 80, 2);
    this.addSparks(m.x, m.y, "#fff6c9", 8, 120, 420, 0.4, "dot", 40, 2.2);
    this.addSparks(m.x, m.y, "#8fa6c8", 5, 30, 110, 0.9, "smoke", -24, 1.5);
    this.shake = Math.max(this.shake, 9);
    this.flash = Math.max(this.flash, 0.12);
    this.sfxAt("explode", m.x);

    if (this.inAction) {
      if (hitIndex !== null) this.damageEnemy(hitIndex, m.dmg);
      for (let j = this.enemies.length - 1; j >= 0; j -= 1) {
        const e = this.enemies[j];
        if (!e) continue;
        const dx = e.x - m.x;
        const dy = e.y - m.y;
        const rr = radius + e.r * 0.5;
        if (dx * dx + dy * dy <= rr * rr) this.damageEnemy(j, m.splash);
      }
      const boss = this.boss;
      if (boss) {
        const nx = (m.x - boss.x) / 124;
        const ny = (m.y - (boss.y + 2)) / 92;
        if (nx * nx + ny * ny <= 1) this.hitBoss(m.bossDmg);
      }
    }
    this.emitHud(true);
  }

  private firePlayerWeapon(): void {
    const p = this.player;
    const craft = this.airframe;
    const mark = clamp(p.weapon, 1, MAX_MARK);
    const cooldowns = [0, 0.155, 0.147, 0.139, 0.131, 0.123, 0.116, 0.109];
    p.fireTimer = cooldowns[mark] * craft.cannonRateMul * (this.overdriveT > 0 ? 0.55 : 1);
    const speed = 1080;
    const noseY = p.y - (mark >= 3 ? 48 : 38);
    const dmg = [1, 1, 1.5, 1.5, 2, 2.2, 2.6][mark - 1] * this.rankMul() * craft.cannonDmgMul;
    const volleys: Record<number, ReadonlyArray<readonly [number, number]>> = {
      1: [[0, 0]],
      2: [[-13, 0], [13, 0]],
      3: [[0, 0], [-13, -0.08], [13, 0.08]],
      4: [[-26, -0.1], [-13, 0], [13, 0], [26, 0.1]],
      5: [[0, 0], [-26, -0.11], [-13, 0], [13, 0], [26, 0.11]],
      6: [[-30, -0.13], [-18, -0.06], [-6, 0], [6, 0], [18, 0.06], [30, 0.13]],
      7: [[0, 0], [-30, -0.14], [-18, -0.07], [-6, 0], [6, 0], [18, 0.07], [30, 0.14]],
    };
    for (const [dx, ang] of volleys[mark] ?? volleys[1]) {
      this.addPBullet(
        p.x + dx,
        noseY + 6 + Math.abs(dx) * 0.16,
        Math.sin(ang) * speed,
        -Math.cos(ang) * speed,
        dmg,
      );
    }

    this.addSparks(p.x, noseY + 3, shipGlow(this.shipColor), 2, 40, 130, 0.1, "dot", 0, 0, 0.9, -Math.PI / 2);
    this.lastShotAt = this.time;
    this.sfx.play("shoot", 0.94 + Math.random() * 0.12);
    if (!this.hasFired) {
      this.hasFired = true;
      this.emitHud(true);
    }
  }

  private addPBullet(
    x: number,
    y: number,
    vx: number,
    vy: number,
    damage = 1,
    kind: PBullet["kind"] = "cannon",
  ): void {
    if (this.bullets.length >= 120) this.bullets.shift();
    this.bullets.push({ x, y, vx, vy, r: kind === "pellet" ? 6 : 7, damage, kind });
    if (kind !== "wing") this.shotsFired += 1;
  }

  private markFired(): void {
    if (!this.hasFired) {
      this.hasFired = true;
      this.emitHud(true);
    }
  }

  /** M — Scatter cannon: a tight fan of seven hard-hitting pellets. */
  /** PIP wingman orders: FORM shadow · HUNT roam · GUARD intercept. */
  private cyclePipMode(): void {
    if (!this.wingmanOn) return;
    this.pipMode = (this.pipMode + 1) % 3;
    const names = ["PIP · FORM", "PIP · HUNT", "PIP · GUARD"];
    this.addFloatText(this.wingman.x, this.wingman.y - 26, names[this.pipMode], COLORS.cyan, clamp(this.W * 0.018, 11, 15), 1.1);
    this.sfx.play("radio");
    this.emitHud(true);
  }

  /** The little wingman jet: shadows the player and snipes at the nearest target. */
  private updateWingman(dt: number): void {
    const p = this.player;
    const w = this.wingman;
    w.phase += dt;
    if (!p.alive) return;
    if (!this.wingmanOn) {
      w.x = clamp(p.x - 56, 24, Math.max(24, this.W - 24));
      w.y = clamp(p.y + 30, this.minPlayerY(), this.H - 34);
      return;
    }

    // Keep the wingman on whichever side has more room.
    if (p.x > this.W * 0.7) this.wingSide = -1;
    else if (p.x < this.W * 0.3) this.wingSide = 1;

    // PIP orders: FORM shadows you · HUNT roams to the fight · GUARD intercepts.
    let tx = clamp(p.x + this.wingSide * 52, 24, Math.max(24, this.W - 24));
    let ty = clamp(p.y + 30 + Math.sin(w.phase * 3.1) * 5, this.minPlayerY(), this.H - 34);
    let followK = 7.5;
    if (this.pipMode === 1) {
      const hunt = this.nearestTarget(w.x, w.y);
      if (hunt) {
        tx = clamp(hunt.x + Math.cos(w.phase * 1.7) * 54, 24, Math.max(24, this.W - 24));
        ty = clamp(hunt.y + 44, 60, this.H - 40);
        followK = 5.2;
      }
    } else if (this.pipMode === 2) {
      tx = clamp(p.x + this.wingSide * 30, 24, Math.max(24, this.W - 24));
      ty = clamp(p.y + 16, this.minPlayerY(), this.H - 34);
      followK = 10;
      // Point defence: swat incoming rounds out of your sky.
      this.guardT -= dt;
      if (this.guardT <= 0 && this.inAction) {
        this.guardT = 0.35;
        let swatted = 0;
        for (let i = this.enemyBullets.length - 1; i >= 0 && swatted < 2; i -= 1) {
          const eb = this.enemyBullets[i];
          if (Math.hypot(eb.x - p.x, eb.y - p.y) < 118) {
            this.addSparks(eb.x, eb.y, "#bfe9ff", 2, 60, 200, 0.22, "dot", 0, 2);
            this.enemyBullets.splice(i, 1);
            swatted += 1;
          }
        }
        if (swatted > 0) this.sfxAt("hit", p.x, 1.7);
      }
    }
    const k = 1 - Math.exp(-dt * followK);
    w.x += (tx - w.x) * k;
    w.y += (ty - w.y) * k;

    if (!this.inAction) return;
    this.wingTrailT -= dt;
    if (this.wingTrailT <= 0) {
      this.wingTrailT = 0.02;
      this.wingTrail.push({ x: w.x, y: w.y + 18, life: 0.4, max: 0.4 });
      if (this.wingTrail.length > 30) this.wingTrail.shift();
    }

    w.fireTimer -= dt;
    if (w.fireTimer > 0) return;
    const target = this.nearestTarget(w.x, w.y);
    if (!target) {
      w.fireTimer = 0.2;
      return;
    }
    const rate = (this.rank >= 5 ? 0.27 : 0.34) * (this.pipMode === 2 ? 0.8 : 1);
    w.fireTimer = rate * rand(0.92, 1.08);
    const dmg = (0.55 + (this.rank - 1) * 0.07) * this.rankMul() * (1 + (this.laserLv - 1) * 0.04);
    const speed = 960;
    const ang = Math.atan2(target.y - (w.y - 10), target.x - w.x);
    const twin = this.rank >= 4;
    const shots = twin ? [-0.055, 0.055] : [0];
    for (const off of shots) {
      this.addPBullet(
        w.x,
        w.y - 12,
        Math.cos(ang + off) * speed,
        Math.sin(ang + off) * speed,
        dmg,
        "wing",
      );
    }
    this.addSparks(w.x, w.y - 14, shipGlow(this.shipColor), 2, 40, 120, 0.12, "dot", 0, 0, 0.8, -Math.PI / 2);
    this.sfxAt("shoot", w.x, 1.3);
    this.markFired();
  }

  /** V — Thunderstrike: calls orbital lightning down on every target in range. */
  private fireThunder(): void {
    if (this.phase !== "playing" || !this.player.alive || !this.inAction) return;
    if (this.thunderTimer > 0) return;
    const p = this.player;
    this.thunderCd = Math.max(8, THUNDER_CD - (this.rank - 1) * 0.3);
    this.thunderTimer = this.thunderCd;

    const mul = this.rankMul();
    const enemyDmg = (30 + this.rank * 6) * mul;
    const bossDmg = (48 + this.rank * 9) * mul;
    const spots: Array<{ x: number; y: number; boss: boolean }> = [];

    const live = [...this.enemies].sort((a, b) => b.y - a.y).slice(0, 6);
    for (const e of live) spots.push({ x: clamp(e.x, 30, this.W - 30), y: e.y + e.r * 0.4, boss: false });
    const b = this.boss;
    if (b) {
      spots.push({ x: clamp(b.x - 44, 30, this.W - 30), y: b.y + 8, boss: true });
      spots.push({ x: clamp(b.x + 44, 30, this.W - 30), y: b.y + 26, boss: true });
    }
    if (spots.length === 0) {
      for (let i = 0; i < 3; i += 1) {
        spots.push({ x: this.W * (0.25 + i * 0.25), y: this.H * 0.36, boss: false });
      }
    }

    spots.forEach((spot, i) => {
      this.strikes.push({
        x: spot.x,
        y: spot.y,
        delay: 0.1 + i * 0.11,
        life: 0.5,
        maxLife: 0.5,
        radius: spot.boss ? 120 : 86,
        dmg: spot.boss ? 0 : enemyDmg,
        bossDmg: spot.boss ? bossDmg : enemyDmg * 0.5,
        hit: false,
        seed: rand(0, TAU),
      });
    });

    this.flash = Math.max(this.flash, 0.34);
    this.shake = Math.max(this.shake, 14);
    this.addBurst(p.x, p.y - 70, 64, "#c9e6ff", 0.36);
    this.addShockwave(p.x, p.y - 70, 30, 1100, 0.45, "#9fd8ff", 16, rand(0, TAU), 2.6);
    this.sfx.play("thunder");
    this.markFired();
    this.emitHud(true);
  }

  private updateStrikes(dt: number): void {
    for (let i = this.strikes.length - 1; i >= 0; i -= 1) {
      const z = this.strikes[i];
      if (z.delay > 0) {
        z.delay -= dt;
        continue;
      }
      if (!z.hit) {
        z.hit = true;
        this.freeze = Math.max(this.freeze, 0.05);
        this.flash = Math.max(this.flash, 0.2);
        this.shake = Math.max(this.shake, 13);
        this.addBurst(z.x, z.y, z.radius * 0.9, "#bfe9ff", 0.42);
        this.addBurst(z.x, z.y, z.radius * 0.5, "#ffffff", 0.3);
        this.addShockwave(z.x, z.y, 20, z.radius * 7, 0.45, "#9fd8ff", 14, rand(0, TAU), 3);
        this.addSparks(z.x, z.y, "#e8f6ff", 22, 180, 780, 0.5, "streak", 60, 2.2);
        this.addSparks(z.x, z.y, "#ffd75c", 10, 140, 560, 0.42, "dot", 40, 2.2);
        this.addSparks(z.x, z.y, "#9fb6d8", 5, 40, 150, 0.9, "smoke", -20, 1.4);

        if (this.inAction) {
          for (let j = this.enemies.length - 1; j >= 0; j -= 1) {
            const e = this.enemies[j];
            if (!e) continue;
            const dx = e.x - z.x;
            const dy = e.y - z.y;
            const rr = z.radius + e.r * 0.6;
            if (dx * dx + dy * dy <= rr * rr) this.damageEnemy(j, z.dmg);
          }
          const b = this.boss;
          if (b) {
            const nx = (z.x - b.x) / 132;
            const ny = (z.y - (b.y + 12)) / 92;
            if (nx * nx + ny * ny <= 1) this.hitBoss(z.bossDmg);
          }
          for (let k = this.enemyBullets.length - 1; k >= 0; k -= 1) {
            const eb = this.enemyBullets[k];
            if (eb && Math.hypot(eb.x - z.x, eb.y - z.y) < z.radius + 30) this.enemyBullets.splice(k, 1);
          }
          for (let k = this.mines.length - 1; k >= 0; k -= 1) {
            const mn = this.mines[k];
            if (Math.hypot(mn.x - z.x, mn.y - z.y) < z.radius + 20) this.explodeMine(k);
          }
        }
        this.sfx.play("explode");
      }
      z.life -= dt;
      if (z.life <= 0) this.strikes.splice(i, 1);
    }
  }

  /** M — Scatter cannon: a fan of pellets that widens with rank. */
  private fireScatter(): void {
    if (this.phase !== "playing" || !this.player.alive || !this.inAction) return;
    if (this.scatterTimer > 0) return;
    const p = this.player;
    const pellets = 7 + Math.min(4, Math.floor((this.rank - 1) / 2)) + this.airframe.scatterExtra;
    const cd = Math.max(1.0, SCATTER_CD - (this.rank - 1) * 0.03);
    this.scatterCd = cd;
    this.scatterTimer = cd;
    const speed = 1040;
    const spread = 0.72 + (pellets - 7) * 0.04;
    const dmg = (1 + Math.floor((this.rank - 1) / 5)) * this.rankMul();
    for (let i = 0; i < pellets; i += 1) {
      const a = (i / (pellets - 1) - 0.5) * spread;
      this.addPBullet(
        p.x + Math.sin(a) * 18,
        p.y - 34,
        Math.sin(a) * speed,
        -Math.cos(a) * speed,
        dmg,
        "pellet",
      );
    }
    this.addBurst(p.x, p.y - 40, 34, "#ffb04a", 0.22);
    this.addSparks(p.x, p.y - 38, "#ffb04a", 12, 120, 420, 0.3, "streak", 0, 2, 0.9, -Math.PI / 2);
    this.shake = Math.max(this.shake, 4);
    this.sfx.play("scatter");
    this.markFired();
    this.emitHud(true);
  }

  /** N — Nova pulse: a radial shockwave that burns nearby jets and wipes bullets. */
  /** N — Nova pulse: burns everything nearby and wipes incoming fire. */
  private fireNova(): void {
    if (this.phase !== "playing" || !this.player.alive || !this.inAction) return;
    if (this.novaTimer > 0) return;
    const p = this.player;
    const cd = Math.max(4.2, NOVA_CD - (this.rank - 1) * 0.12);
    this.novaCd = cd;
    this.novaTimer = cd;
    const radius = Math.min(440, (300 + (this.rank - 1) * 6) * this.airframe.novaRadiusMul);
    const mul = this.rankMul();
    this.flash = Math.max(this.flash, 0.3);
    this.shake = Math.max(this.shake, 16);
    this.addBurst(p.x, p.y, 110, "#ffd75c", 0.5);
    this.addBurst(p.x, p.y, 70, "#ffffff", 0.34);
    this.addShockwave(p.x, p.y, 44, 1500, 0.55, "#ffd75c", 14, rand(0, TAU), 3);
    this.addShockwave(p.x, p.y, 30, 1900, 0.5, "#ffffff", 14, rand(0, TAU), 2);
    this.addSparks(p.x, p.y, "#ffd75c", 26, 220, 900, 0.5, "streak", 0, 1.8);
    this.addSparks(p.x, p.y, "#ffffff", 10, 160, 640, 0.4, "dot", 0, 1.8);

    for (let j = this.enemies.length - 1; j >= 0; j -= 1) {
      const e = this.enemies[j];
      if (e && Math.hypot(e.x - p.x, e.y - p.y) <= radius + e.r) {
        this.addBurst(e.x, e.y, Math.max(26, e.r * 1.5), "#ffd75c", 0.3);
        this.damageEnemy(j, (5 + this.rank) * mul);
      }
    }
    const boss = this.boss;
    if (boss && Math.hypot(boss.x - p.x, boss.y - p.y) <= radius + 110) {
      this.addBurst(boss.x, boss.y + 16, 110, "#ffd75c", 0.36);
      this.hitBoss((8 + this.rank) * mul);
    }
    for (let i = this.enemyBullets.length - 1; i >= 0; i -= 1) {
      const b = this.enemyBullets[i];
      if (b && Math.hypot(b.x - p.x, b.y - p.y) < radius + 40) {
        this.addSparks(b.x, b.y, "#ffe2b0", 2, 60, 180, 0.25, "dot", 0, 2);
        this.enemyBullets.splice(i, 1);
      }
    }
    this.sfx.play("nova");
    this.markFired();
    this.emitHud(true);
  }

  /** B — Barrage: a fan of five straight-flying rockets with splash damage. */
  /** B — Barrage: straight-flying rockets with splash damage; more with rank. */
  private fireBarrage(): void {
    if (this.phase !== "playing" || !this.player.alive || !this.inAction) return;
    if (this.barrageTimer > 0) return;
    const p = this.player;
    const cd = Math.max(3.2, BARRAGE_CD - (this.rank - 1) * 0.12);
    this.barrageCd = cd;
    this.barrageTimer = cd;
    const stats = this.missileStats();
    const craft = this.airframe;
    const speed = 780;
    const count = 5 + Math.min(4, Math.floor((this.rank - 1) / 2)) + craft.barrageExtra;
    const spread = 0.11 * count + 0.02;
    for (let i = 0; i < count; i += 1) {
      const a = (i / (count - 1) - 0.5) * spread;
      const x = clamp(p.x + Math.sin(a) * 34, 14, Math.max(14, this.W - 14));
      this.missiles.push({
        x,
        y: p.y - 8,
        vx: Math.sin(a) * speed,
        vy: -Math.cos(a) * speed,
        angle: a,
        life: 1.9,
        trail: 0,
        smoke: 0,
        seed: rand(0, TAU),
        homing: false,
        age: 0,
        anchor: Math.sin(a) * 34,
        fan: a,
        dmg: stats.dmg * craft.barrageDmgMul,
        splash: stats.splash * craft.barrageDmgMul,
        bossDmg: stats.bossDmg * craft.barrageDmgMul,
      });
      this.addSparks(x, p.y - 8, "#ffb04a", 3, 50, 160, 0.25, "dot", 0, 2);
    }
    this.addBurst(p.x, p.y - 30, 44, "#ffb04a", 0.26);
    this.shake = Math.max(this.shake, 6);
    this.sfx.play("barrage");
    this.markFired();
    this.emitHud(true);
  }

  private hurtPlayer(): void {
    const p = this.player;
    if (!p.alive || p.invuln > 0) return;
    p.hull -= 1;
    p.invuln = 1.6;
    p.hurt = 0.45;
    this.chain = 1;
    this.chainCount = 0;
    this.shake = Math.max(this.shake, 16);

    this.addShockwave(p.x, p.y, 26, 360, 0.45, COLORS.coral, 8, rand(0, TAU), 2.4);
    this.addSparks(p.x, p.y, COLORS.coral, 18, 160, 520, 0.5);
    this.addSparks(p.x, p.y, COLORS.amber, 8, 180, 460, 0.42);
    this.sfx.play("hurt");
    if (p.hull === 1) {
      this.sfx.play("alarm");
      if (!this.lowHullWarned) {
        this.lowHullWarned = true;
        this.pushComms("LANTERN — Hull critical, Vesper-4. One more hit and I'm reading your name off a list. Break off or burn them first.", 6.4);
      }
    }
    this.emitHud(true);
    if (p.hull <= 0) this.gameOver();
  }

  private gameOver(): void {
    const p = this.player;
    if (!p.alive) return;
    p.alive = false;
    p.invuln = 0;
    this.spawnExplosion(p.x, p.y, 64, shipGlow(this.shipColor));
    this.addSparks(p.x, p.y, COLORS.ink, 30, 180, 760, 0.9);
    this.addSparks(p.x, p.y, COLORS.amber, 18, 180, 620, 0.8);
    this.addShockwave(p.x, p.y, 38, 520, 0.9, COLORS.mint, 6, rand(0, TAU), 3);
    this.shake = 28;
    this.releasePointer();
    this.keys.clear();
    this.charge = 0;
    this.charging = false;
    this.chargeReady = false;
    this.beam = null;

    this.sfx.play("gameOver");
    this.sfx.stopAmbience();
    this.callbacks.onSalvage?.(Math.floor((Math.floor(this.score / 250) + this.bossKills * 15) * (this.planSet.has("scavenger") ? 1.4 : 1)));
    if (this.score > this.best) {
      this.best = Math.floor(this.score);
      this.newBest = true;
      this.writeBest();
    } else {
      this.newBest = false;
    }
    this.gameOverAge = 0;
    this.setPhase("gameover");
  }

  /* ---------------------------------------------------------------------- */
  /*                                  Enemies                               */
  /* ---------------------------------------------------------------------- */

  private updateEnemies(dt: number): void {
    for (let i = this.enemies.length - 1; i >= 0; i -= 1) {
      const e = this.enemies[i];
      e.age += dt;
      e.flash = Math.max(0, e.flash - dt);
      const p = this.player;
      const prevY = e.y;

      switch (e.type) {
        case "drone": {
          e.y += e.speed * dt;
          e.x = e.baseX + Math.sin(e.age * e.freq + e.seed) * e.sway;
          e.rot = Math.sin(e.age * e.freq + e.seed) * 0.1;
          break;
        }
        case "dart": {
          const desired = clamp((p.x - e.x) * 2.4, -e.hSpeed, e.hSpeed);
          e.vx += (desired - e.vx) * Math.min(1, dt * 2.6);
          e.x += e.vx * dt;
          e.y += e.speed * dt;
          const targetRot = -Math.atan2(e.vx, e.speed) * 0.92;
          e.rot += (targetRot - e.rot) * Math.min(1, dt * 6);
          break;
        }
        case "splitter": {
          e.y += e.speed * dt;
          e.x = e.baseX + Math.sin(e.age * 1.2 + e.seed) * e.amp;
          e.rot += e.rotSpeed * dt;
          break;
        }
        case "shard": {
          e.x += e.vx * dt;
          e.y += e.vy * dt;
          e.rot += e.rotSpeed * dt;
          break;
        }
        case "turret": {
          if (e.y < e.hoverY) {
            e.y += e.speed * dt;
            e.x = e.baseX;
          } else {
            e.x = e.baseX + Math.sin(e.age * 0.8 + e.seed) * e.amp;
            e.y = e.hoverY + Math.sin(e.age * 1.5 + e.seed) * 8;
            e.rot = Math.sin(e.age * 0.8 + e.seed) * 0.06;
            e.shootTimer -= dt;
            if (e.shootTimer <= 0) {
              this.turretShoot(e);
              e.shootTimer = e.shootInterval * rand(0.92, 1.12);
            }
          }
          break;
        }
        case "wasp": {
          // Fast weaving interceptor: scythes across the lane and snaps off shots.
          e.y += e.speed * dt;
          const weave = Math.sin(e.age * e.freq + e.seed);
          e.x = e.baseX + weave * e.amp;
          e.rot = Math.cos(e.age * e.freq + e.seed) * 0.34;
          if (e.y > 44 && e.y < this.H * 0.72) {
            e.shootTimer -= dt;
            if (e.shootTimer <= 0) {
              this.waspShoot(e);
              e.shootTimer = e.shootInterval * rand(0.9, 1.15);
            }
          }
          break;
        }
        case "marauder": {
          // Slow armoured bomber: drifts down and lobs spore fans.
          e.y += e.speed * dt;
          e.x = e.baseX + Math.sin(e.age * e.freq + e.seed) * e.amp;
          e.rot = Math.cos(e.age * e.freq + e.seed) * 0.07;
          if (e.y > 30 && e.y < this.H * 0.66) {
            e.shootTimer -= dt;
            if (e.shootTimer <= 0) {
              this.marauderShoot(e);
              e.shootTimer = e.shootInterval * rand(0.92, 1.1);
            }
          }
          break;
        }
        case "dogfighter": {
          // Real dogfight: perch above the player, dive in firing, break, climb, repeat.
          if (e.vx === 0 && e.vy === 0) e.vy = e.speed;
          let tx = p.x;
          let ty = p.y - 240;
          let spd = e.speed;
          if (e.patternIndex === 0) {
            // Ingress to a perch above the player.
            if (Math.hypot(p.x - e.x, p.y - 240 - e.y) < 130 || e.age > 3.4) {
              e.patternIndex = 1;
            }
          } else if (e.patternIndex === 1) {
            // Attack pass: lead the player slightly and fire when lined up.
            tx = p.x + p.vx * 0.22;
            ty = p.y + p.vy * 0.22;
            spd = e.speed * 1.18;
            const aim = Math.atan2(ty - e.y, tx - e.x);
            const velA = Math.atan2(e.vy, e.vx);
            let d = Math.abs(((aim - velA + Math.PI * 3) % TAU) - Math.PI);
            if (d > Math.PI) d = TAU - d;
            e.shootTimer -= dt;
            if (d < 0.4 && Math.hypot(tx - e.x, ty - e.y) < 440 && e.shootTimer <= 0) {
              this.dogfighterShoot(e);
              e.shootTimer = e.shootInterval * rand(0.9, 1.1);
            }
            if (e.y > p.y + 46 || Math.hypot(p.x - e.x, p.y - e.y) < 54) {
              e.patternIndex = 2;
              e.patternTimer = 1.05;
              e.seed = e.x < p.x ? 1 : -1;
            }
          } else if (e.patternIndex === 2) {
            // Break away hard, then climb back for another pass.
            tx = e.x + e.seed * 280;
            ty = e.y - 200;
            spd = e.speed * 1.32;
            e.patternTimer -= dt;
            if (e.patternTimer <= 0) {
              e.patternIndex = 3;
              e.baseX = rand(70, Math.max(71, this.W - 70));
            }
          } else if (e.patternIndex === 3) {
            tx = e.baseX;
            ty = 118;
            spd = e.speed * 1.05;
            if (Math.hypot(tx - e.x, ty - e.y) < 84) e.patternIndex = 1;
          } else {
            // Veteran leaves the fight after ~30 s.
            tx = e.x;
            ty = this.H + 220;
            spd = e.speed * 1.25;
          }
          if (e.age > 30 && e.patternIndex !== 4) e.patternIndex = 4;
          if (e.patternIndex < 4) tx = clamp(tx, 36, Math.max(36, this.W - 36));

          const dx = tx - e.x;
          const dy = ty - e.y;
          const desA = Math.atan2(dy, dx);
          const curA = Math.atan2(e.vy, e.vx);
          let diff = ((desA - curA + Math.PI * 3) % TAU) - Math.PI;
          if (diff > Math.PI) diff -= TAU;
          const turn = 2.75;
          const na = curA + clamp(diff, -turn * dt, turn * dt);
          e.vx = Math.cos(na) * spd;
          e.vy = Math.sin(na) * spd;
          e.x += e.vx * dt;
          e.y += e.vy * dt;
          e.rot = Math.atan2(-e.vx, e.vy);
          break;
        }
        default:
          break;
      }

      // Telegraph: gunships light their lamps a beat before they fire.
      if (
        (e.type === "wasp" || e.type === "turret" || e.type === "dogfighter") &&
        e.shootTimer > 0 &&
        e.shootTimer < 0.28
      ) {
        e.flash = Math.max(e.flash, 0.06);
      }

      if (
        p.alive &&
        (e.type === "dart" || e.type === "wasp" || e.type === "dogfighter") &&
        prevY < p.y &&
        e.y >= p.y &&
        Math.abs(e.x - p.x) < 170
      ) {
        this.sfx.play("flyby", e.type === "dart" ? 1.15 : 0.9, clamp((e.x - p.x) / 220, -0.8, 0.8));
      }

      if (e.y > this.H + 70 || e.x < -110 || e.x > this.W + 110) {
        this.enemies.splice(i, 1);
      }
    }
  }

  /** Sabre dogfighter: aimed cannon shot along its dive. */
  private dogfighterShoot(e: Enemy): void {
    const p = this.player;
    if (!p.alive) return;
    const fromY = e.y + 22;
    const aim = Math.atan2(p.y - fromY, p.x - e.x);
    this.addEBullet(
      e.x,
      fromY,
      Math.cos(aim) * e.bulletSpeed,
      Math.sin(aim) * e.bulletSpeed,
      9,
      "aimed",
    );
    this.sfxAt("enemyShoot", e.x, 1.1);
  }

  /** Alien Wasp: aimed spore dart (a tight pair at high sectors). */
  private waspShoot(e: Enemy): void {
    const p = this.player;
    if (!p.alive) return;
    const fromY = e.y + 26;
    const aim = Math.atan2(p.y - fromY, p.x - e.x);
    const count = this.level >= 9 ? 2 : 1;
    for (let i = 0; i < count; i += 1) {
      const offset = count === 1 ? 0 : (i - 0.5) * 0.14;
      this.addEBullet(
        e.x,
        fromY,
        Math.cos(aim + offset) * e.bulletSpeed,
        Math.sin(aim + offset) * e.bulletSpeed,
        8.5,
        "orb",
      );
    }
    this.sfxAt("enemyShoot", e.x);
  }

  /** Alien Marauder: three-way fan of heavy spore orbs. */
  private marauderShoot(e: Enemy): void {
    const p = this.player;
    if (!p.alive) return;
    const fromY = e.y + 34;
    const aim = Math.atan2(p.y - fromY, p.x - e.x);
    const spread = 0.25;
    for (const offset of [-spread, 0, spread]) {
      this.addEBullet(
        e.x + offset * 20,
        fromY,
        Math.cos(aim + offset) * e.bulletSpeed,
        Math.sin(aim + offset) * e.bulletSpeed,
        9.5,
        "orb",
      );
    }
    this.sfxAt("enemyShoot", e.x);
  }

  private turretShoot(e: Enemy): void {
    const p = this.player;
    if (!p.alive) return;
    const fromY = e.y + 30;
    const aim = Math.atan2(p.y - fromY, p.x - e.x);
    const offsets = this.level >= 8 ? [-0.11, 0.11] : [0];
    for (const offset of offsets) {
      this.addEBullet(
        e.x,
        fromY,
        Math.cos(aim + offset) * e.bulletSpeed,
        Math.sin(aim + offset) * e.bulletSpeed,
        9.5,
        "aimed",
      );
    }
    this.sfxAt("enemyShoot", e.x);
  }

  /** Mid-fight phase break: radial spore ring, fresh escorts and a warning flare. */
  private bossPhaseBreak(b: Enemy, phase: number): void {
    this.camKick = Math.max(this.camKick, 0.05);
    this.freeze = Math.max(this.freeze, 0.13);
    this.flash = Math.max(this.flash, 0.32);
    this.shake = Math.max(this.shake, 22);
    const hot = phase === 2 ? "#ff5a3c" : "#ffd75c";
    this.addShockwave(b.x, b.y + 10, 50, 1200, 0.8, hot, 16, rand(0, TAU), 3.4);
    this.addShockwave(b.x, b.y + 10, 36, 1700, 0.7, "#ffffff", 16, rand(0, TAU), 2.4);
    this.addBurst(b.x, b.y + 10, 130, hot, 0.55);
    this.addSparks(b.x, b.y + 10, "#ffb04a", 30, 260, 1000, 0.6, "streak", 0, 1.8);
    const count = 12 + phase * 5 + Math.min(6, b.bossIndex);
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * TAU + rand(-0.07, 0.07);
      const speed = Math.min(480, 190 + b.bossIndex * 12 + phase * 28);
      this.addEBullet(
        b.x,
        b.y + 24,
        Math.cos(a) * speed,
        Math.sin(a) * speed,
        9.5,
        i % 2 === 0 ? "orb" : "aimed",
      );
    }
    this.addFloatText(
      b.x,
      Math.max(120, b.y - 96),
      phase === 2 ? "LEVIATHAN ENRAGED" : "LEVIATHAN PHASE II",
      "#ffd75c",
      clamp(this.W * 0.03, 15, 22),
      1.8,
    );
    b.patternIndex = phase === 2 ? 1 : 2;
    b.patternTimer = 3.2;
    b.shootTimer = 0.55;
    this.spawnBossAdds();
    this.spawnBossAdds();
    this.sfx.play("bigExplode");
    this.sfx.play("roar", phase === 2 ? 0.75 : 1);
    if (phase === 1) {
      this.pushComms("VESPER-2 — Its shell cracked, Four. It felt that. Keep cutting and don't stop.", 5.6);
    } else {
      this.pushComms("THE CHOIR — SCREAM WITH US, LITTLE PILOT. WE SAVED YOU A THROAT.", 5.6);
    }
    this.emitHud(true);
  }

  private updateBoss(dt: number): void {
    const b = this.boss;
    if (!b) return;
    b.age += dt;
    b.flash = Math.max(0, b.flash - dt);

    if (!b.entered) {
      b.y += b.speed * dt;
      if (b.y >= b.hoverY) {
        b.y = b.hoverY;
        b.entered = true;
        b.patternIndex = 0;
        if (b.cantor) {
          this.addFloatText(b.x, Math.max(112, b.y - 118), "CANTOR-01", "#c9a6ff", clamp(this.W * 0.034, 16, 24), 1.9);
          this.sfx.play("roar", 0.85);
        }
        b.patternTimer = Math.max(2.6, 4.3 - b.bossIndex * 0.11);
        b.shootTimer = 0.45;
      }
      return;
    }

    const tier = b.bossIndex;
    const amp = Math.max(26, this.W / 2 - 150);
    const prevX = b.x;
    b.x = b.baseX + Math.sin(b.age * (0.7 + Math.min(0.45, tier * 0.02))) * amp;
    b.vx = (b.x - prevX) / Math.max(dt, 0.0001);
    b.y = b.hoverY + Math.sin(b.age * 1.25) * 11;
    b.rot = clamp(b.vx / (amp * 0.7 + 1), -1, 1) * 0.1;

    if (b.cantor) {
      // It mirrors your habits: haunts your favourite side, darts off your laser line.
      b.dartT = Math.max(0, (b.dartT ?? 0) - dt);
      const pref = this.habits.left > this.habits.right ? -1 : 1;
      const anchorX = this.W / 2 + pref * this.W * 0.1;
      b.baseX += (anchorX - b.baseX) * Math.min(1, dt * 0.45);
      if (this.charge >= 0.985 && (b.dartT ?? 0) <= 0) {
        const away = b.x < this.player.x ? -1 : 1;
        b.baseX = clamp(b.baseX + away * 210, 130, Math.max(130, this.W - 130));
        b.dartT = 1.5;
        this.addSparks(b.x, b.y + 26, "#c9a6ff", 12, 160, 620, 0.4, "streak", 0, 2);
        this.sfxAt("flyby", b.x, 0.8);
      }
    }

    if (!this.inAction) return;

    // Armour breaks at 67% and 34%: the Leviathan enrages and changes its assault.
    const ratio = b.hp / b.maxHp;
    const phase = ratio <= 0.34 ? 2 : ratio <= 0.67 ? 1 : 0;
    if (phase > b.phase) {
      b.phase = phase;
      this.bossPhaseBreak(b, phase);
    }
    const rage = ratio < 0.2 ? 0.55 : 1;
    const danger = b.phase;

    // Tentacle slam lands.
    if ((b.slamT ?? 0) > 0) {
      b.slamT = (b.slamT ?? 0) - dt;
      if ((b.slamT ?? 0) <= 0) {
        const sx = b.slamX ?? b.x;
        this.addShockwave(sx, this.player.y, 30, 700, 0.5, "#ff5a3c", 12, rand(0, TAU), 3);
        this.addSparks(sx, this.player.y, "#ffb04a", 22, 200, 700, 0.5, "streak", 60, 2);
        this.addBurst(sx, this.player.y - 30, 60, "#ff5a3c", 0.4);
        this.shake = Math.max(this.shake, 16);
        this.sfxAt("explode", sx, 0.9);
        if (Math.abs(this.player.x - sx) < 48 && this.player.y > b.y) this.hurtPlayer();
      }
    }

    b.patternTimer -= dt;
    b.shootTimer -= dt;
    if (b.patternTimer <= 0) {
      b.patternIndex = (b.patternIndex + 1) % 3;
      b.patternTimer = Math.max(2.6, 4.3 - tier * 0.11) * rage;
      b.shootTimer = 0.3 * rage;
      if (b.patternIndex === 2) {
        this.spawnBossAdds();
        if (actForSector(this.level) >= 2) this.dropMines(b, 2);
      }
      return;
    }
    if (b.shootTimer > 0) return;

    const coreY = b.y + 40;
    if (b.patternIndex === 0) {
      // Aimed fan: wider and denser every sector.
      const avgBurst = this.habits.bursts.length
        ? this.habits.bursts.reduce((a, c) => a + c, 0) / this.habits.bursts.length
        : 0.35;
      const count = b.cantor
        ? clamp(Math.round(2 + avgBurst * 3.4), 3, 9)
        : Math.min(11, 3 + Math.floor((tier + 1) / 2) + danger);
      const spread = 0.34 + count * 0.045;
      const aim = Math.atan2(this.player.y - coreY, this.player.x - b.x);
      for (let i = 0; i < count; i += 1) {
        const offset = (i / (count - 1) - 0.5) * spread;
        const speed = Math.min(480, b.bulletSpeed);
        this.addEBullet(
          b.x,
          coreY,
          Math.cos(aim + offset) * speed,
          Math.sin(aim + offset) * speed,
          9.5,
          "aimed",
        );
      }
      b.shootTimer = Math.max(0.42, 0.95 - tier * 0.035) * rage;
      this.sfx.play("enemyShoot");
    } else if (b.patternIndex === 1) {
      // Orb curtain: more bullets and faster arcs at higher tiers.
      const count = Math.min(25, 9 + tier + danger * 3);
      const spread = Math.PI - 0.5;
      const speed = Math.min(465, 225 + tier * 11 + danger * 16);
      // Act III+ Leviathans wind the curtain into a spiral.
      const twist = actForSector(this.level) >= 3 ? Math.sin(b.age * 0.9) * 0.35 : 0;
      for (let i = 0; i < count; i += 1) {
        const angle = Math.PI - 0.25 - (i / (count - 1)) * spread + twist;
        this.addEBullet(
          b.x,
          coreY,
          Math.cos(angle) * speed,
          Math.sin(angle) * speed,
          9.5,
          "orb",
        );
      }
      b.shootTimer = Math.max(0.7, 1.3 - tier * 0.04) * rage;
      this.sfx.play("enemyShoot");
    } else if (tier >= 3) {
      // Tentacle slam: telegraphed column strike on the player's line.
      if ((b.slamT ?? 0) <= 0 && b.patternIndex === 2) {
        b.slamX = this.player.x;
        b.slamT = 0.85;
        this.sfxAt("klaxon", b.x, 1.4);
      }
      b.shootTimer = 0.9;
    } else {
      // Escorted burst.
      const count = Math.min(8, 2 + Math.floor(tier / 2) + danger);
      const aim = Math.atan2(this.player.y - coreY, this.player.x - b.x);
      for (let i = 0; i < count; i += 1) {
        const offset = (i - (count - 1) / 2) * 0.11;
        const speed = Math.min(490, b.bulletSpeed - 30);
        this.addEBullet(
          b.x,
          coreY,
          Math.cos(aim + offset) * speed,
          Math.sin(aim + offset) * speed,
          9.5,
          "aimed",
        );
      }
      b.shootTimer = Math.max(0.4, 0.8 - tier * 0.025) * rage;
      this.sfx.play("enemyShoot");
    }
  }

  private addEBullet(
    x: number,
    y: number,
    vx: number,
    vy: number,
    r: number,
    kind: EBullet["kind"],
  ): void {
    if (this.enemyBullets.length >= 180) this.enemyBullets.splice(0, 1);
    const k = this.fieldFactor;
    const bvx = vx * k;
    const bvy = vy * k;
    this.enemyBullets.push({
      x,
      y,
      vx: bvx,
      vy: bvy,
      r,
      life: 9,
      kind,
      rot: Math.atan2(bvy, bvx) + Math.PI / 2,
    });
  }

  /* ---------------------------------------------------------------------- */
  /*                             Bullets / pickups                          */
  /* ---------------------------------------------------------------------- */

  private updateBullets(dt: number): void {
    for (let i = this.bullets.length - 1; i >= 0; i -= 1) {
      const b = this.bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.y < -50 || b.x < -50 || b.x > this.W + 50) this.bullets.splice(i, 1);
    }
  }

  private updateEnemyBullets(dt: number): void {
    for (let i = this.enemyBullets.length - 1; i >= 0; i -= 1) {
      const b = this.enemyBullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      b.rot += dt * (b.kind === "orb" ? 2.6 : 5);
      if (
        b.life <= 0 ||
        b.y > this.H + 50 ||
        b.y < -80 ||
        b.x < -60 ||
        b.x > this.W + 60
      ) {
        this.enemyBullets.splice(i, 1);
      }
    }
  }

  private updatePickups(dt: number): void {
    const p = this.player;
    for (let i = this.pickups.length - 1; i >= 0; i -= 1) {
      const item = this.pickups[i];
      item.t += dt;
      item.y += item.vy * dt;
      // MAGNET relic: salvage drifts home from across the lane.
      if (this.magnetT > 0 && p.alive) {
        const mdx = p.x - item.x;
        const mdy = p.y - item.y;
        const md = Math.hypot(mdx, mdy);
        if (md < 300 && md > 1) {
          item.baseX += (mdx / md) * 300 * dt;
          item.y += (mdy / md) * 300 * dt;
        }
      }
      item.x = item.baseX + Math.sin(item.t * 1.6 + item.seed) * 16;

      if (item.y > this.H + 50) {
        this.pickups.splice(i, 1);
        continue;
      }
      if (!p.alive) continue;

      const dx = item.x - p.x;
      const dy = item.y - p.y;
      if (dx * dx + dy * dy > 52 * 52) continue;

      this.pickups.splice(i, 1);
      let label = "";
      let color: string = COLORS.lime;
      switch (item.type) {
        case "power":
          color = COLORS.lime;
          if (p.weapon < MAX_MARK) {
            p.weapon += 1;
            label = `CANNONS MK ${roman(p.weapon)}`;
          } else {
            this.score += 400;
            label = "+400";
          }
          break;
        case "missile":
          color = "#ffb04a";
          if (this.missileTier < MAX_MARK) {
            this.missileTier += 1;
            label = `MISSILES TIER ${roman(this.missileTier)}`;
          } else {
            this.score += 400;
            label = "+400";
          }
          break;
        case "laser":
          color = "#ff6a4a";
          if (this.laserLv < MAX_LASER) {
            this.laserLv += 1;
            label = `LASER LV ${roman(this.laserLv)}`;
          } else {
            this.score += 400;
            label = "+400";
          }
          break;
        case "overdrive":
          color = "#ff9a5c";
          this.overdriveT = 12 * (1 + this.meta.lv.relic * 0.25);
          label = "OVERDRIVE 12s";
          break;
        case "ghost":
          color = "#e3b8ff";
          this.ghostT = 10 * (1 + this.meta.lv.relic * 0.25);
          label = "GHOST 10s";
          break;
        case "magnet":
          color = "#5cff9d";
          this.magnetT = 14 * (1 + this.meta.lv.relic * 0.25);
          label = "MAGNET 14s";
          break;
        case "aegis":
          color = "#c9a6ff";
          p.invuln = Math.max(p.invuln, 7);
          label = "AEGIS 7s";
          this.addShockwave(p.x, p.y, 30, 720, 0.5, "#c9a6ff", 14, rand(0, TAU), 2.4);
          break;
        case "repair":
        default:
          color = COLORS.cyan;
          if (p.hull < p.maxHull) {
            p.hull += 1;
            label = "HULL +1";
          } else {
            this.score += 400;
            label = "+400";
          }
          break;
      }
      this.addFloatText(p.x, p.y - 54, label, color, clamp(this.W * 0.021, 13, 17), 0.95);
      this.addSparks(item.x, item.y, color, 10, 90, 280, 0.45);
      this.addShockwave(item.x, item.y, 18, 200, 0.36, color, 6, rand(0, TAU), 1.8);
      if (item.type === "aegis" || item.type === "ghost") this.sfx.play("shield", item.type === "ghost" ? 0.8 : 1);
      else this.sfx.play("powerup", item.type === "missile" ? 0.92 : item.type === "laser" ? 1.18 : item.type === "repair" ? 0.85 : item.type === "overdrive" ? 1.3 : item.type === "magnet" ? 0.8 : 1);
      this.emitHud(true);
    }
  }

  /** Upgrade types that would still help the pilot right now. */
  private usefulPickupTypes(): PickupArtType[] {
    const p = this.player;
    const out: PickupArtType[] = [];
    if (p.hull < p.maxHull) out.push("repair");
    if (p.weapon < MAX_MARK) out.push("power");
    if (this.missileTier < MAX_MARK) out.push("missile");
    if (this.laserLv < MAX_LASER) out.push("laser");
    return out;
  }

  private dropForEnemy(e: Enemy): void {
    if (this.pickups.length >= 8) return;
    this.dropPity += 1;
    const chance =
      e.type === "dogfighter"
        ? 0.24
        : e.type === "marauder"
          ? 0.36
          : e.type === "turret"
            ? 0.34
            : e.type === "splitter"
              ? 0.26
              : e.type === "wasp"
                ? 0.22
                : e.type === "dart"
                  ? 0.2
                  : e.type === "shard"
                    ? 0.08
                    : 0.16;
    const forced = this.dropPity >= 4;
    if (!forced && Math.random() > chance) return;
    this.dropPity = 0;

    // Rare relics: temporary powers instead of permanent upgrades.
    if (Math.random() < 0.13) {
      const relics: PickupArtType[] = ["overdrive", "ghost", "magnet"];
      this.spawnPickup(e.x, e.y, relics[Math.floor(Math.random() * relics.length)]);
      return;
    }
    const useful = this.usefulPickupTypes();
    if (useful.length === 0 || Math.random() < 0.14) {
      this.spawnPickup(e.x, e.y, "aegis");
      return;
    }
    const type = useful[Math.floor(Math.random() * useful.length)];
    this.spawnPickup(e.x, e.y, type);
  }

  private spawnPickup(x: number, y: number, type: PickupArtType): void {
    if (this.pickups.length >= 8) this.pickups.shift();
    const margin = 36;
    const px = clamp(x, margin, Math.max(margin, this.W - margin));
    this.pickups.push({
      x: px,
      baseX: px,
      y: clamp(y, 80, this.H - 120),
      vy: 130,
      t: rand(0, TAU),
      seed: rand(0, TAU),
      type,
    });
  }

  /* ---------------------------------------------------------------------- */
  /*                               Collisions                               */
  /* ---------------------------------------------------------------------- */

  private resolveCollisions(): void {
    if (!this.inAction) return;
    const p = this.player;

    // Player shots can detonate proximity mines.
    for (let i = this.bullets.length - 1; i >= 0; i -= 1) {
      const b = this.bullets[i];
      let consumed = false;
      for (let j = this.mines.length - 1; j >= 0; j -= 1) {
        const m = this.mines[j];
        const rr = 15 + b.r;
        const dx = m.x - b.x;
        const dy = m.y - b.y;
        if (dx * dx + dy * dy <= rr * rr) {
          consumed = true;
          this.bullets.splice(i, 1);
          this.explodeMine(j);
          break;
        }
      }
      if (consumed) continue;
    }

    // Player shots against sea buoys (relay / jammer objectives).
    for (let i = this.bullets.length - 1; i >= 0; i -= 1) {
      const b = this.bullets[i];
      let consumed = false;
      for (let j = this.buoys.length - 1; j >= 0; j -= 1) {
        const buoy = this.buoys[j];
        const rr = buoy.r + b.r;
        const dx = buoy.x - b.x;
        const dy = buoy.y - b.y;
        if (dx * dx + dy * dy <= rr * rr) {
          consumed = true;
          this.bullets.splice(i, 1);
          this.damageBuoy(j, b.damage);
          break;
        }
      }
      if (consumed) continue;
    }

    // Player shots against enemies and the boss.
    for (let i = this.bullets.length - 1; i >= 0; i -= 1) {
      const b = this.bullets[i];
      let consumed = false;
      for (let j = this.enemies.length - 1; j >= 0; j -= 1) {
        const e = this.enemies[j];
        const rr = e.r + b.r;
        const dx = e.x - b.x;
        const dy = e.y - b.y;
        if (dx * dx + dy * dy <= rr * rr) {
          consumed = true;
          this.shotsHit += 1;
          this.bullets.splice(i, 1);
          this.damageEnemy(j, b.damage);
          break;
        }
      }
      if (consumed) continue;

      const boss = this.boss;
      if (boss) {
        const nx = (b.x - boss.x) / 114;
        const ny = (b.y - (boss.y + 2)) / 88;
        if (nx * nx + ny * ny <= 1) {
          this.shotsHit += 1;
          this.bullets.splice(i, 1);
          this.hitBoss(b.damage);
        }
      }
    }

    if (!p.alive) return;

    // Enemy bullets against the ship (GHOST relic lets them pass through).
    if (p.invuln <= 0 && this.ghostT <= 0) {
      for (let i = this.enemyBullets.length - 1; i >= 0; i -= 1) {
        const b = this.enemyBullets[i];
        const rr = b.r + 15;
        const dx = b.x - p.x;
        const dy = b.y - p.y;
        if (dx * dx + dy * dy <= rr * rr) {
          this.enemyBullets.splice(i, 1);
          this.hurtPlayer();
          break;
        }
      }
    }
    // Flying into the Leviathan's tentacle reach is a very bad idea.
    if (this.boss && p.invuln <= 0) {
      const b = this.boss;
      const nx = (p.x - b.x) / 118;
      const ny = (p.y - (b.y + 92)) / 108;
      if (nx * nx + ny * ny <= 1) {
        this.hurtPlayer();
        p.vy += 320;
        p.y += 12;
        return;
      }
    }
    if (!p.alive) return;

    // Ramming an enemy hurts and destroys the enemy, but awards nothing.
    if (p.invuln <= 0) {
      for (let j = this.enemies.length - 1; j >= 0; j -= 1) {
        const e = this.enemies[j];
        const rr = e.r * 0.82 + 15;
        const dx = e.x - p.x;
        const dy = e.y - p.y;
        if (dx * dx + dy * dy <= rr * rr) {
          this.hurtPlayer();
          this.destroyEnemySilently(j);
          break;
        }
      }
    }
  }

  private damageEnemy(index: number, damage: number): void {
    const e = this.enemies[index];
    if (!e) return;
    e.hp -= damage;
    e.flash = 0.08;
    if (e.hp > 0) {
      this.addSparks(e.x, e.y, COLORS.ink, 2, 130, 280, 0.22, "streak", 60, 2.4);
      this.addBurst(e.x + rand(-6, 6), e.y + rand(-6, 6), 15, "#ffe9a8", 0.16, true);
      this.sfx.play("hit");
      return;
    }

    const wasSplitter = e.type === "splitter";
    const { x, y, r } = e;
    if (e.maxHp >= 3) this.freeze = Math.max(this.freeze, 0.05);
    this.enemies.splice(index, 1);

    this.collectKill(e);
    this.spawnExplosion(x, y, Math.max(19, r * 0.9), COLORS.coral);
    this.sfxAt("explode", x);
    this.dropForEnemy(e);

    if (wasSplitter) {
      this.addEnemy("shard", x - 8, { y: y + 8, vx: -rand(110, 170), vy: rand(220, 275) });
      this.addEnemy("shard", x + 8, { y: y + 8, vx: rand(110, 170), vy: rand(220, 275) });
    }

    if (this.levelPhase === "combat" && this.killsLevel >= this.targetKills) {
      this.beginBossPhase();
    }
    this.emitHud(true);
  }

  private destroyEnemySilently(index: number): void {
    const e = this.enemies[index];
    if (!e) return;
    this.enemies.splice(index, 1);
    this.spawnExplosion(e.x, e.y, Math.max(18, e.r * 0.8), COLORS.coral, 0.7);
    this.sfxAt("explode", e.x);
  }

  private hitBoss(damage: number): void {
    const b = this.boss;
    if (!b) return;
    b.hp -= damage;
    b.flash = 0.07;
    if (b.hp <= 0) {
      this.defeatBoss();
      return;
    }
    this.addSparks(b.x + rand(-70, 70), b.y + rand(-10, 50), COLORS.ink, 2, 120, 300, 0.24);
    this.addBurst(b.x + rand(-78, 78), b.y + rand(-8, 52), 16, "#ffe9a8", 0.17, true);
    this.sfx.play("hit");
  }

  /** Rises the pilot's rank and spreads the upgrade across every system. */
  private rankUp(): void {
    const p = this.player;
    const gained: string[] = [];
    this.rank += 1;
    if (p.weapon < MAX_MARK) {
      p.weapon += 1;
      gained.push(`CANNONS MK ${roman(p.weapon)}`);
    }
    if (this.missileTier < MAX_MARK) {
      this.missileTier += 1;
      gained.push(`MISSILES TIER ${roman(this.missileTier)}`);
    }
    if (this.laserLv < MAX_LASER) {
      this.laserLv += 1;
      gained.push(`LASER LV ${roman(this.laserLv)}`);
    }
    if (p.maxHull < MAX_HULL) {
      p.maxHull += 1;
      gained.push("HULL +1");
    }
    p.hull = Math.min(p.maxHull, p.hull + 2);

    this.flash = Math.max(this.flash, 0.2);
    this.addBurst(p.x, p.y, 110, "#ffd75c", 0.55);
    this.addBurst(p.x, p.y, 70, "#ffffff", 0.4);
    this.addShockwave(p.x, p.y, 40, 1100, 0.6, "#ffd75c", 16, rand(0, TAU), 3);
    this.addSparks(p.x, p.y, "#ffd75c", 26, 160, 760, 0.6, "streak", 0, 1.8);
    const baseY = Math.max(110, p.y - 88);
    this.addFloatText(p.x, baseY, `RANK ${roman(this.rank)}`, "#ffe08a", clamp(this.W * 0.03, 16, 22), 1.7);
    let y = baseY + 24;
    for (const item of gained) {
      this.addFloatText(p.x, y, item, COLORS.lime, clamp(this.W * 0.018, 11, 15), 1.7);
      y += 20;
    }
    this.sfx.play("levelUp");
    this.sfx.play("powerup");
    this.emitHud(true);
  }

  /** Resolves the Act IV choice and flies on into the endless patrol. */
  public chooseEnding(choice: EndingId): void {
    if (this.phase !== "ending") return;
    const id: EndingId = choice === "secret" && this.jammerCount < 6 ? "break" : choice;
    this.callbacks.onEndingChoice?.(id);
    const def = ENDINGS[id];
    this.initializeLevel(this.level + 1);
    this.setPhase("playing");
    if (id === "secret") this.fogLift = 26;
    if (id === "obey") {
      this.flash = Math.max(this.flash, 0.5);
      this.shake = Math.max(this.shake, 22);
      this.spawnExplosion(this.W / 2, this.H * 0.3, 90, COLORS.amber);
      this.sfx.play("bigExplode");
    }
    this.banner = { title: def.title, sub: def.sub, t: 0, duration: 2.3, tone: id === "obey" ? "enemy" : "player" };
    this.pushComms(`${def.speaker} — ${def.text}`, 8.5);
    this.sfx.play("levelUp");
    this.emitHud(true);
  }

  private defeatBoss(): void {
    const b = this.boss;
    if (!b) return;

    const gain = Math.round(b.score * this.chain);
    this.score += gain;
    this.gainXp(300);
    this.bossKills += 1;
    this.totalKills += 1;
    this.advanceChain();
    this.addFloatText(
      clamp(b.x, 80, this.W - 80),
      b.y + 20,
      `+${gain}`,
      COLORS.amber,
      clamp(this.W * 0.052, 24, 36),
      1.35,
    );
    this.addFloatText(this.W / 2, b.y - 64, `LEVIATHAN ${roman(b.bossIndex)} DOWN`, COLORS.lime, clamp(this.W * 0.028, 15, 20), 1.5);

    this.camKick = Math.max(this.camKick, 0.07);
    this.freeze = Math.max(this.freeze, 0.32);
    this.sfxAt("bigExplode", b.x);
    this.shake = 32;
    this.spawnBossExplosion(b);
    this.boss = null;

    // Guaranteed salvage spread: one upgrade of every kind plus an aegis shield.
    const loot: PickupArtType[] = ["power", "missile", "laser", "repair"];
    const cx = clamp(b.x, 96, Math.max(96, this.W - 96));
    loot.forEach((type, index) => {
      this.spawnPickup(cx + (index - 1.5) * 62, Math.max(230, b.y + 22 + (index % 2) * 28), type);
    });
    this.spawnPickup(cx, Math.max(250, b.y + 84), "aegis");
    const bossRelics: PickupArtType[] = ["overdrive", "ghost", "magnet"];
    this.spawnPickup(cx, Math.max(300, b.y + 128), bossRelics[Math.floor(Math.random() * bossRelics.length)]);

    this.rankUp();

    // Cantor-01 down on Sector 10: the story demands a choice.
    if (b.cantor && this.level === 10 && !this.endingShown) {
      this.endingShown = true;
      this.callbacks.onEnding?.({ buoys: this.jammerCount, secret: this.jammerCount >= 6 });
      this.setPhase("ending");
      return;
    }
    this.clearLevel();
  }

  private collectKill(e: Enemy): void {
    const gain = Math.round(e.score * this.chain);
    this.score += gain;
    this.gainXp(e.score / 10);
    this.totalKills += 1;
    if (this.levelPhase === "combat") this.killsLevel += 1;

    this.addFloatText(
      clamp(e.x, 46, Math.max(46, this.W - 46)),
      Math.max(80, e.y),
      `+${gain}`,
      this.chain > 1 ? COLORS.lime : COLORS.ink,
      clamp(this.W * 0.022, 13, 18),
      0.78,
    );
    this.advanceChain();
  }

  private advanceChain(): void {
    const before = this.chain;
    this.chainCount += 1;
    this.chain = Math.min(6, 1 + Math.floor(this.chainCount / 4));
    if (this.chain > before && this.chain >= 2 && this.player.alive) {
      const labels = ["", "", "DOUBLE KILL", "RAMPAGE", "MASSACRE", "UNSTOPPABLE", "SKY REAPER"];
      this.addFloatText(
        this.player.x,
        Math.max(120, this.player.y - 96),
        `${labels[this.chain]} ×${this.chain}`,
        COLORS.lime,
        clamp(this.W * 0.024, 13, 19),
        1.05,
      );
      this.sfx.play("sting", 0.85 + this.chain * 0.08);
    }
  }

  /* ---------------------------------------------------------------------- */
  /*                             Visual effects                             */
  /* ---------------------------------------------------------------------- */

  private addSparks(
    x: number,
    y: number,
    color: string,
    count: number,
    speedMin: number,
    speedMax: number,
    life = 0.5,
    kind: ParticleKind = "streak",
    gravity = 180,
    drag = 2.4,
    spread = TAU,
    baseAngle = 0,
  ): void {
    if (this.gpu?.ready) {
      // Particles are nearly free here, so real bursts can afford denser sprays.
      const dense = kind === "streak" && count >= 6 ? Math.round(count * 1.6) : count;
      this.gpu.emit({ x, y, color, count: dense, speedMin, speedMax, life, kind, gravity, drag, spread, baseAngle });
      return;
    }
    for (let i = 0; i < count; i += 1) {
      const angle = baseAngle + rand(-spread / 2, spread / 2);
      const speed = rand(speedMin, speedMax);
      const maxLife = life * rand(0.72, 1.15);
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: maxLife,
        maxLife,
        len: kind === "dot" || kind === "smoke" ? 0 : rand(7, 17),
        width: kind === "dot" ? rand(1.5, 2.8) : kind === "smoke" ? rand(5.5, 11) : kind === "fire" ? rand(9, 16) : rand(1.2, 2.4),
        color,
        kind,
        drag,
        gravity,
      });
    }
  }

  private addShockwave(
    x: number,
    y: number,
    r: number,
    vr: number,
    life: number,
    color: string,
    sides: number,
    rot: number,
    width = 2.2,
  ): void {
    if (this.shocks.length >= 22) this.shocks.shift();
    this.shocks.push({
      x,
      y,
      r,
      vr,
      life,
      maxLife: life,
      color,
      sides,
      rot,
      rotSpeed: rand(-1.8, 1.8),
      width,
    });
  }

  private addBurst(
    x: number,
    y: number,
    size: number,
    color: string,
    life = 0.34,
    simple = false,
  ): void {
    if (this.bursts.length >= 26) this.bursts.shift();
    this.bursts.push({
      x,
      y,
      r0: size * 0.42,
      r1: size * 1.75,
      life,
      maxLife: life,
      color,
      rot: rand(0, TAU),
      spin: rand(-2.4, 2.4),
      spikes: simple ? 7 : 9 + Math.floor(Math.random() * 4),
    });
    if (simple) this.bursts[this.bursts.length - 1].r1 = size * 2.1;
  }

  private addFloatText(
    x: number,
    y: number,
    text: string,
    color: string,
    size: number,
    life = 0.85,
  ): void {
    if (this.floats.length >= 26) this.floats.shift();
    this.floats.push({
      x,
      y,
      vy: -58,
      text,
      life,
      maxLife: life,
      color,
      size,
    });
  }

  private spawnExplosion(x: number, y: number, size: number, color: string, lifeScale = 1): void {
    const count = Math.round(7 + size * 0.3);
    this.addSparks(x, y, color, count, 130, 420 + size * 5, 0.5 * lifeScale, "streak", 140, 2.2);
    this.addSparks(x, y, COLORS.amber, Math.max(3, Math.round(count * 0.34)), 170, 540, 0.42 * lifeScale, "streak", 90, 2.4);
    this.addSparks(x, y, "#fff6c9", 3, 90, 260, 0.34 * lifeScale, "dot", 40, 2.4);
    this.addSparks(x, y, "#8fa6c8", 3 + Math.round(size * 0.06), 20, 70, 0.9 * lifeScale, "smoke", -30, 1.6);
    this.addSparks(x, y, "#ff9a3c", 2, 10, 60, 0.5 * lifeScale, "fire", -30, 1.1);
    this.addBurst(x, y, Math.max(28, size * 1.35), color, 0.36 * lifeScale);
    this.addShockwave(x, y, size * 0.8, size * 5.6, 0.42 * lifeScale, color, 12, rand(0, TAU), 2.4);
  }

  private spawnBossExplosion(b: Enemy): void {
    this.addBurst(b.x, b.y + 14, 170, COLORS.amber, 0.62);
    this.addBurst(b.x, b.y + 14, 110, "#ffffff", 0.4);
    this.addBurst(b.x - 74, b.y - 8, 116, COLORS.coral, 0.52);
    this.addBurst(b.x + 74, b.y - 8, 116, COLORS.coral, 0.52);
    this.addShockwave(b.x, b.y + 20, 50, 640, 1.15, "#fff6cf", 12, rand(0, TAU), 3.2);
    this.addShockwave(b.x, b.y + 20, 80, 400, 0.85, COLORS.coral, 12, rand(0, TAU), 2.4);
    const offsets: Array<[number, number, number]> = [
      [0, 4, 90],
      [-72, -32, 60],
      [72, -32, 60],
      [-42, 52, 56],
      [42, 52, 56],
      [0, 80, 52],
      [-104, 22, 44],
      [104, 22, 44],
    ];
    for (const [ox, oy, size] of offsets) {
      this.spawnExplosion(b.x + ox, b.y + oy, size, COLORS.coral, 1.1);
    }
    this.addSparks(b.x, b.y + 18, "#c9a6ff", 38, 220, 980, 1.0, "streak", 90, 1.9);
    this.addSparks(b.x, b.y + 18, "#b6ff5c", 18, 160, 820, 0.85, "streak", 60, 2.1);
  }

  private updateEffects(dt: number): void {
    this.gpu?.tick(dt);
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.exp(-p.drag * dt);
      p.vy = p.vy * Math.exp(-p.drag * dt) + p.gravity * dt;
    }
    if (this.particles.length > MAX_PARTICLES) {
      this.particles.splice(0, this.particles.length - MAX_PARTICLES);
    }

    for (let i = this.shocks.length - 1; i >= 0; i -= 1) {
      const s = this.shocks[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.shocks.splice(i, 1);
        continue;
      }
      s.r += s.vr * dt;
      s.vr *= Math.exp(-2.2 * dt);
      s.rot += s.rotSpeed * dt;
    }

    for (let i = this.bursts.length - 1; i >= 0; i -= 1) {
      const b = this.bursts[i];
      b.life -= dt;
      if (b.life <= 0) {
        this.bursts.splice(i, 1);
        continue;
      }
      b.rot += b.spin * dt;
    }

    for (const list of [this.trail, this.wingTrail]) {
      for (let i = list.length - 1; i >= 0; i -= 1) {
        const pt = list[i];
        pt.life -= dt;
        pt.y += 26 * dt;
        if (pt.life <= 0) list.splice(i, 1);
      }
    }

    for (let i = this.floats.length - 1; i >= 0; i -= 1) {
      const f = this.floats[i];
      f.life -= dt;
      if (f.life <= 0) {
        this.floats.splice(i, 1);
        continue;
      }
      f.y += f.vy * dt;
      f.vy *= Math.exp(-1.5 * dt);
    }
  }

  /* ---------------------------------------------------------------------- */
  /*                                Rendering                               */
  /* ---------------------------------------------------------------------- */

  private render(): void {
    if (this.viewW < 2 || this.viewH < 2) return;
    const ctx = this.ctx;
    const z = this.phase === "menu" ? 1 : this.cam.zoom;
    const scale = this.scale * this.dpr * z;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);

    const shakeX = this.shake > 0 ? rand(-this.shake, this.shake) : 0;
    const shakeY = this.shake > 0 ? rand(-this.shake, this.shake) : 0;
    ctx.save();
    if (this.phase !== "menu") {
      const cx = this.viewW / (this.scale * z) / 2 - this.cam.x;
      const cy = this.viewH / (this.scale * z) / 2 - this.cam.y;
      ctx.translate(cx + shakeX, cy + shakeY);
      if (Math.abs(this.camRoll) > 0.0004) {
        ctx.translate(this.cam.x, this.cam.y);
        ctx.rotate(this.camRoll);
        ctx.translate(-this.cam.x, -this.cam.y);
      }
    } else {
      ctx.translate(shakeX, shakeY);
    }
    this.drawBackground(ctx);

    if (this.phase === "menu") {
      this.drawMenuScene(ctx);
      if (this.gpu?.ready) this.gpu.drawPost(ctx, 0.5, this.look);
      ctx.restore();
      return;
    }

    this.drawTanker(ctx);
    if (this.gpu?.ready) this.drawAirLight(ctx, this.gpu);
    else if (this.boss) this.drawSearchlights(ctx);
    this.drawShadows(ctx);
    this.drawMines(ctx);
    this.drawBuoys(ctx);
    this.drawPickups(ctx);
    if (this.gpu?.ready) {
      this.drawBulletsInstanced(ctx, this.gpu);
    } else {
      this.drawEnemyBullets(ctx);
      this.drawPBullets(ctx);
    }
    this.drawEnemies(ctx);
    if (this.boss) {
      drawBossVector(ctx, {
        x: this.boss.x,
        y: this.boss.y,
        time: this.time,
        rot: this.boss.rot,
        flash: this.boss.flash,
        hpRatio: clamp(this.boss.hp / this.boss.maxHp, 0, 1),
        tier: this.boss.bossIndex,
        phase: this.boss.phase,
      });
    }
    this.drawThreatArrows(ctx, z);
    this.drawBeam(ctx);
    this.drawMissiles(ctx);
    this.drawMote(ctx);
    this.drawTrails(ctx);
    this.drawWingman(ctx);
    this.drawPlayer(ctx);
    this.drawShockwaves(ctx);
    if (this.gpu?.ready) this.gpu.drawSparks(ctx);
    this.drawParticles(ctx);
    this.drawBursts(ctx);
    this.drawStrikes(ctx);
    // Before the text and full-screen flashes, which must stay crisp.
    if (this.gpu?.ready) this.gpu.drawPost(ctx, 0.9, this.look);
    this.drawFloats(ctx);
    if (this.phase === "playing") this.drawBanner(ctx);
    this.drawFlash(ctx);
    if (this.strikeFlash > 0.005) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = `rgba(225,238,255,${clamp(this.strikeFlash * 0.5, 0, 0.5)})`;
      ctx.fillRect(-400, -400, this.W + 800, this.H + 800);
      ctx.restore();
    }
    if (this.goldFlash > 0.005) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = `rgba(255,205,100,${clamp(this.goldFlash * 0.3, 0, 0.3)})`;
      ctx.fillRect(-400, -400, this.W + 800, this.H + 800);
      ctx.restore();
    }

    // Cinematic letterbox bars (boss intros, ending choice).
    if (this.cine > 0.01) {
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      const bh = this.viewH * 0.07 * this.cine;
      ctx.fillStyle = "#01020a";
      ctx.fillRect(0, 0, this.viewW, bh);
      ctx.fillRect(0, this.viewH - bh, this.viewW, bh);
    }

    ctx.restore();
  }

  private drawBackground(ctx: CanvasRenderingContext2D): void {
    const W = this.W;
    const H = this.H;

    const bg = ctx.createLinearGradient(0, -80, 0, H + 80);
    bg.addColorStop(0, "#070e22");
    bg.addColorStop(0.45, "#050a17");
    bg.addColorStop(1, "#02040a");
    ctx.fillStyle = bg;
    ctx.fillRect(-380, -380, W + 760, H + 760);

    // Volumetric nebula glow.
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const drift = Math.sin(this.time * 0.06) * 26;
    let g = ctx.createRadialGradient(W * 0.2 + drift, H * 0.2, 0, W * 0.2 + drift, H * 0.2, Math.max(W, H) * 0.62);
    g.addColorStop(0, "rgba(64,148,255,0.16)");
    g.addColorStop(0.42, "rgba(60,110,255,0.08)");
    g.addColorStop(1, "rgba(30,60,200,0)");
    ctx.fillStyle = g;
    ctx.fillRect(-380, -380, W + 760, H + 760);

    g = ctx.createRadialGradient(W * 0.86, H * 0.84, 0, W * 0.86, H * 0.84, Math.max(W, H) * 0.56);
    g.addColorStop(0, "rgba(255,96,86,0.12)");
    g.addColorStop(0.45, "rgba(190,60,150,0.07)");
    g.addColorStop(1, "rgba(110,30,140,0)");
    ctx.fillStyle = g;
    ctx.fillRect(-380, -380, W + 760, H + 760);

    g = ctx.createRadialGradient(W * 0.5, H * 0.52, 0, W * 0.5, H * 0.52, Math.max(W, H) * 0.42);
    g.addColorStop(0, "rgba(120,255,224,0.045)");
    g.addColorStop(1, "rgba(120,255,224,0)");
    ctx.fillStyle = g;
    ctx.fillRect(-380, -380, W + 760, H + 760);

    for (let i = 0; i < 3 && !this.gpu?.ready; i += 1) {
      const x = ((i * 0.31 + 0.1 + this.time * 0.004) % 1) * W;
      const shaft = ctx.createLinearGradient(x, -110, x - 70, H + 110);
      shaft.addColorStop(0, "rgba(125,249,255,0.05)");
      shaft.addColorStop(0.55, "rgba(125,249,255,0.012)");
      shaft.addColorStop(1, "rgba(125,249,255,0)");
      trace(ctx, [[x + 44, -110], [x + 92, -110], [x - 40, H + 110], [x - 88, H + 110]]);
      ctx.fillStyle = shaft;
      ctx.fill();
    }
    ctx.restore();

    const gpu = this.gpu?.ready ? this.gpu : null;
    const view: FieldView = {
      time: this.time,
      W,
      H,
      shiftPlayer: this.phase === "playing" ? -(this.player.x - W / 2) * 0.035 : 0,
      shiftCam: -(this.cam.x - W / 2),
      planet: this.planetDisc(),
    };
    this.drawPlanet(ctx);
    if (gpu) {
      const lights = this.bursts.map((b) => {
        const k = clamp(b.life / b.maxLife, 0, 1);
        return { x: b.x, y: b.y, radius: 110 + b.r1 * 1.9, strength: 3.2 * k * k, color: b.color };
      });
      if (this.beam) {
        // The laser lights wreckage along its whole length.
        const k = clamp(this.beam.life / this.beam.maxLife, 0, 1);
        for (let i = 0; i < 3; i += 1) {
          lights.push({ x: this.beam.x, y: this.beam.y - 110 - i * 210, radius: 300, strength: 2.6 * k, color: "#ff5a34" });
        }
      }
      gpu.drawField(ctx, view, lights);
      if (this.phase === "menu") gpu.drawBeams(ctx, this.menuBeams(), [], this.time);
    }
    else this.drawField2d(ctx);

    // Foreground wisps: near clouds rushing past below the fight (depth).
    ctx.save();
    for (let i = 0; i < 3; i += 1) {
      const wx = ((((i * 0.37 + this.time * (0.014 + i * 0.006)) % 1.3) + 1.3) % 1.3 - 0.15) * W;
      const wy = H * (0.74 + i * 0.09);
      ctx.save();
      ctx.translate(wx, wy);
      ctx.scale(1, 0.32);
      const wg = ctx.createRadialGradient(0, 0, 0, 0, 0, 130 + i * 46);
      wg.addColorStop(0, "rgba(8,13,26,0.20)");
      wg.addColorStop(0.7, "rgba(8,13,26,0.08)");
      wg.addColorStop(1, "rgba(8,13,26,0)");
      ctx.fillStyle = wg;
      ctx.beginPath();
      ctx.arc(0, 0, 130 + i * 46, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // Storm deck: drifting fog banks (Acts I–III; burned away in Act IV / secret ending).
    if (actForSector(this.level) < 4 && this.fogLift <= 0 && this.phase !== "menu") {
      ctx.save();
      for (let i = 0; i < 3; i += 1) {
        const fy = ((((i * 0.34 + this.time * (0.006 + i * 0.0035)) % 1.25) + 1.25) % 1.25 - 0.12) * H;
        const fg = ctx.createLinearGradient(0, fy - 70, 0, fy + 70);
        fg.addColorStop(0, "rgba(170,200,235,0)");
        fg.addColorStop(0.5, `rgba(170,200,235,${0.036 + i * 0.01})`);
        fg.addColorStop(1, "rgba(170,200,235,0)");
        ctx.fillStyle = fg;
        ctx.fillRect(-60, fy - 70, W + 120, 140);
      }
      ctx.restore();
    }
  }

  /** 2D fallback for the star field and drifting shapes. */
  private drawField2d(ctx: CanvasRenderingContext2D): void {
    const W = this.W;
    const H = this.H;
    ctx.save();
    for (const sh of this.shapes) {
      const y = (((sh.y + (this.time * sh.speed) / H) % 1.16) - 0.08) * H;
      const x = sh.x * W;
      const pts: Pt[] = [];
      for (let i = 0; i < sh.sides; i += 1) {
        const a = sh.rot + this.time * sh.rotSpeed + (i * TAU) / sh.sides;
        pts.push([x + Math.cos(a) * sh.size, y + Math.sin(a) * sh.size]);
      }
      trace(ctx, pts);
      const dg = ctx.createLinearGradient(x - sh.size, y - sh.size, x + sh.size, y + sh.size);
      dg.addColorStop(0, "rgba(160,196,246,0.2)");
      dg.addColorStop(0.5, "rgba(48,62,96,0.15)");
      dg.addColorStop(1, "rgba(8,12,24,0.22)");
      ctx.fillStyle = dg;
      ctx.fill();
      ctx.strokeStyle = withAlpha(sh.color, 0.22);
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,0.22)";
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      ctx.lineTo(pts[1][0], pts[1][1]);
      ctx.stroke();
    }
    ctx.restore();

    // Stars: soft bloom halo plus white-hot core.
    ctx.save();
    const parallax = this.phase === "playing" ? -(this.player.x - W / 2) * 0.035 : 0;
    for (const st of this.stars) {
      const y = ((((st.y + (this.time * st.speed) / H) % 1.06) + 1.06) % 1.06 - 0.03) * H;
      const x = st.x * W + parallax * st.depth - (this.cam.x - W / 2) * st.depth * 0.35;
      const twinkle = 0.68 + 0.32 * Math.sin(this.time * st.twinkle + st.phase);
      const a = clamp(st.alpha * twinkle, 0, 1);
      if (st.sparkle) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = a;
        softCircle(ctx, x, y, st.size * 5.5, st.color, 0.16);
        ctx.fillStyle = st.color;
        for (let k = 0; k < 2; k += 1) {
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(k * Math.PI * 0.25);
          const rr = st.size * (k === 0 ? 3.4 : 2.0);
          trace(ctx, [[-rr, 0], [0, -rr * 0.16], [rr, 0], [0, rr * 0.16]]);
          ctx.fill();
          ctx.restore();
        }
        softCircle(ctx, x, y, st.size * 0.9, "#ffffff", 0.9);
        ctx.restore();
      } else {
        ctx.globalAlpha = a;
        ctx.fillStyle = st.color;
        ctx.beginPath();
        ctx.arc(x, y, st.size, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private planetDisc(): { x: number; y: number; r: number } {
    return { x: this.W * 0.84, y: this.H * 0.14, r: clamp(this.W * 0.29, 120, 245) };
  }

  private drawPlanet(ctx: CanvasRenderingContext2D): void {
    const { x: cx, y: cy, r: R } = this.planetDisc();
    ctx.save();
    ctx.translate(cx, cy);

    // Atmosphere bloom.
    radialGlow(ctx, 0, 0, R * 1.75, [
      [0, "rgba(80,190,240,0)"],
      [0.5, "rgba(80,190,240,0.16)"],
      [0.68, "rgba(80,190,240,0.07)"],
      [1, "rgba(80,190,240,0)"],
    ]);

    // Far half of the ring.
    ctx.save();
    ctx.rotate(-0.34);
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(70,140,190,0.5)";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, R * 1.78, R * 0.5, 0, Math.PI, TAU);
    ctx.stroke();
    ctx.restore();

    // Sphere body with key light from the upper left.
    const pale = actForSector(this.level) >= 4 && this.phase !== "menu";
    const sphere = ctx.createRadialGradient(-R * 0.38, -R * 0.42, R * 0.04, 0, 0, R * 1.04);
    sphere.addColorStop(0, pale ? "#cfe0ee" : "#63b6df");
    sphere.addColorStop(0.3, pale ? "#7d9cbd" : "#2b6fa0");
    sphere.addColorStop(0.66, pale ? "#33465e" : "#103352");
    sphere.addColorStop(1, pale ? "#101722" : "#050d1c");
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, TAU);
    ctx.fillStyle = sphere;
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, R - 0.5, 0, TAU);
    ctx.clip();

    const bands: ReadonlyArray<readonly [number, number, string]> = [
      [-R * 1.1, R * 0.26, "rgba(10,30,52,0.5)"],
      [-R * 0.62, R * 0.24, "rgba(52,140,182,0.28)"],
      [-R * 0.2, R * 0.2, "rgba(8,26,46,0.42)"],
      [R * 0.26, R * 0.22, "rgba(40,116,158,0.24)"],
      [R * 0.66, R * 0.2, "rgba(6,20,38,0.5)"],
    ];
    for (const [yTop, h, color] of bands) {
      trace(ctx, [
        [-R * 1.2, yTop],
        [R * 1.2, yTop - R * 0.42],
        [R * 1.2, yTop - R * 0.42 + h],
        [-R * 1.2, yTop + h],
      ]);
      ctx.fillStyle = color;
      ctx.fill();
    }

    // Bright storm band near the lit limb.
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    trace(ctx, [[-R * 1.1, -R * 0.5], [-R * 0.1, -R * 0.72], [R * 0.1, -R * 0.5], [-R * 0.5, -R * 0.2], [-R * 1.1, -R * 0.24]]);
    ctx.fillStyle = "rgba(170,240,255,0.14)";
    ctx.fill();
    ctx.restore();

    // Terminator falloff toward the dark side.
    const term = ctx.createRadialGradient(-R * 0.42, -R * 0.45, R * 0.1, -R * 0.1, -R * 0.05, R * 1.5);
    term.addColorStop(0, "rgba(2,5,12,0)");
    term.addColorStop(0.52, "rgba(2,5,12,0.1)");
    term.addColorStop(0.8, "rgba(2,5,12,0.72)");
    term.addColorStop(1, "rgba(2,5,12,0.92)");
    ctx.fillStyle = term;
    ctx.fillRect(-R, -R, R * 2, R * 2);
    ctx.restore();

    // Atmosphere rim light.
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = "rgba(150,235,255,0.7)";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, R, Math.PI * 0.78, Math.PI * 1.66);
    ctx.stroke();
    ctx.strokeStyle = "rgba(150,235,255,0.18)";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(0, 0, R, Math.PI * 0.8, Math.PI * 1.64);
    ctx.stroke();
    ctx.restore();

    // Near half of the ring with a glossy gradient.
    ctx.save();
    ctx.rotate(-0.34);
    ctx.lineCap = "round";
    const ringGrad = ctx.createLinearGradient(-R * 1.8, 0, R * 1.8, 0);
    ringGrad.addColorStop(0, "rgba(80,180,230,0.14)");
    ringGrad.addColorStop(0.32, "rgba(150,235,255,0.75)");
    ringGrad.addColorStop(0.68, "rgba(150,235,255,0.6)");
    ringGrad.addColorStop(1, "rgba(80,180,230,0.12)");
    ctx.strokeStyle = ringGrad;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(0, 0, R * 1.78, R * 0.5, 0, 0, Math.PI);
    ctx.stroke();
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = "rgba(125,249,255,0.28)";
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.ellipse(0, 0, R * 1.78, R * 0.5, 0, 0.12, Math.PI * 0.86);
    ctx.stroke();
    ctx.restore();

    // Beacon lamp riding the ring.
    const a = this.time * 0.23;
    const bx = Math.cos(a) * R * 1.78;
    const by = Math.sin(a) * R * 0.5;
    radialGlow(ctx, bx, by, 26, [
      [0, "rgba(255,214,120,0.9)"],
      [0.35, "rgba(255,180,80,0.35)"],
      [1, "rgba(255,150,60,0)"],
    ]);
    ctx.fillStyle = "#fff6d8";
    ctx.beginPath();
    ctx.arc(bx, by, 3, 0, TAU);
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  private drawMenuScene(ctx: CanvasRenderingContext2D): void {
    const t = this.time;
    // Wide windows (landscape desktops / sideways phones) put the launch copy on
    // the left, so the living showcase sits on the right half of the field.
    const wide = this.W / this.H > 1.24;
    const R = clamp(wide ? this.H * 0.21 : Math.min(this.H * 0.17, this.W * 0.3), 84, 210);
    const base = wide
      ? Math.min(this.H / 900, this.W / 1200)
      : this.H / 1000;
    const hx =
      (wide ? this.W * 0.685 : this.W * 0.5) +
      Math.sin(t * 0.42) * this.W * (wide ? 0.018 : 0.045);
    const hy =
      (wide ? this.H * 0.53 : this.H * 0.585) + Math.sin(t * 1.05) * 7;
    const unit = clamp(base, 0.62, 1.25);

    // Halo behind the craft.
    const aura = shipGlow(this.shipColor);
    radialGlow(ctx, hx, hy, R * 2.5, [
      [0, withAlpha(aura, 0.3)],
      [0.42, withAlpha(aura, 0.11)],
      [1, withAlpha(aura, 0)],
    ]);

    // Gotham moon and skyline silhouette behind the showcase.
    {
      const wideSky = this.W / this.H > 1.24;
      const moonX = wideSky ? this.W * 0.76 : this.W * 0.74;
      const moonY = wideSky ? this.H * 0.2 : this.H * 0.17;
      const moonR = clamp(this.H * 0.085, 34, 84);
      radialGlow(ctx, moonX, moonY, moonR * 3.4, [
        [0, "rgba(245,240,220,0.22)"],
        [0.5, "rgba(245,240,220,0.06)"],
        [1, "rgba(245,240,220,0)"],
      ]);
      ctx.save();
      ctx.beginPath();
      ctx.arc(moonX, moonY, moonR, 0, TAU);
      const mg = ctx.createRadialGradient(moonX - moonR * 0.4, moonY - moonR * 0.4, moonR * 0.1, moonX, moonY, moonR);
      mg.addColorStop(0, "#fdf6d8");
      mg.addColorStop(0.7, "#e8dfc0");
      mg.addColorStop(1, "#b3a888");
      ctx.fillStyle = mg;
      ctx.fill();
      ctx.fillStyle = "rgba(120,110,80,0.22)";
      for (const [cxn, cyn, cr] of [[-0.3, -0.2, 0.16], [0.24, 0.3, 0.12], [0.42, -0.36, 0.09]] as const) {
        ctx.beginPath();
        ctx.arc(moonX + cxn * moonR, moonY + cyn * moonR, cr * moonR, 0, TAU);
        ctx.fill();
      }
      ctx.restore();

      // Skyline: deterministic pseudo-random towers with a few lit windows.
      const fract = (v: number): number => v - Math.floor(v);
      ctx.save();
      const baseY = this.H + 60;
      let bx = -24;
      let bi = 0;
      while (bx < this.W + 40 && bi < 90) {
        const bw = 26 + fract(Math.sin(bi * 12.9898) * 43758.5453) * 56;
        const bh = this.H * (0.05 + fract(Math.sin(bi * 78.233) * 12543.217) * 0.12);
        ctx.fillStyle = "#04060d";
        ctx.fillRect(bx, baseY - bh, bw, bh + 60);
        const brick = hullMaterial("brick");
        if (brick) {
          ctx.save();
          ctx.globalAlpha = 0.34 + 0.2 * fract(Math.sin(bi * 5.17) * 731.3);
          ctx.fillStyle = brick;
          ctx.fillRect(bx, baseY - bh, bw, bh + 60);
          // Moonlit left edge, shadowed right side.
          ctx.globalAlpha = 1;
          ctx.fillStyle = "rgba(190,215,255,0.16)";
          ctx.fillRect(bx, baseY - bh, 1.2, bh + 60);
          ctx.fillStyle = "rgba(2,4,10,0.5)";
          ctx.fillRect(bx + bw * 0.66, baseY - bh, bw * 0.34, bh + 60);
          ctx.restore();
        }
        ctx.fillStyle = "rgba(255,196,90,0.55)";
        for (let wy = baseY - bh + 7; wy < baseY - 8; wy += 10) {
          for (let wx = bx + 4; wx < bx + bw - 4; wx += 8) {
            if (fract(Math.sin((bi + 3) * (wx * 0.7 + wy)) * 24634.63) > 0.86) {
              ctx.fillRect(wx, wy, 2, 3);
            }
          }
        }
        bx += bw + 4 + fract(Math.sin(bi * 3.7) * 9876.5) * 12;
        bi += 1;
      }
      ctx.restore();
    }

    const craft: ShipArt = {
      x: hx,
      y: hy,
      tilt: Math.sin(t * 0.42) * 0.14 + Math.sin(t * 0.9) * 0.02,
      scale: 2.05 * unit,
      time: t,
      thrust: 0.58 + 0.08 * Math.sin(t * 1.2),
      weapon: 3,
      jet: this.shipJet,
      color: this.shipColor,
    };

    // Mirror deck. Its layers are captured first, while the frame holds only sky.
    const deckY = hy + R * 0.9;
    const rx = R * 1.42;
    const ry = R * 0.5;
    const craftH = ry * 1.1 + 6;
    this.captureMirror(ctx, hx, deckY, rx, ry, craftH, (m) => {
      this.drawGyro(m, hx, hy, R);
      drawPlayerShip(m, craft);
    });

    this.drawGyro(ctx, hx, hy, R);

    ctx.save();
    ctx.translate(hx, deckY);
    const deck = ctx.createLinearGradient(0, -ry, 0, ry * 1.2);
    deck.addColorStop(0, "#26385a");
    deck.addColorStop(0.35, "#101a2f");
    deck.addColorStop(1, "#04070f");
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
    ctx.fillStyle = deck;
    ctx.fill();
    if (this.gpu?.ready) {
      ctx.save();
      ctx.translate(-hx, -deckY);
      this.gpu.drawMirror(ctx, { x: hx, y: deckY, rx, ry, sky: this.mirrorSky, craft: this.mirrorCraft, craftH });
      ctx.restore();
    } else {
      // 2D fallback: a plain flipped copy, clipped to the near half of the deck.
      ctx.save();
      ctx.clip();
      ctx.scale(1, -1);
      ctx.globalAlpha = 0.42;
      ctx.drawImage(this.mirrorCraft, -rx, -craftH, rx * 2, craftH);
      ctx.restore();
    }
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
    ctx.strokeStyle = "rgba(125,249,255,0.5)";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = "rgba(125,249,255,0.35)";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(0, 2, rx * 0.72, ry * 0.72, 0, 0, TAU);
    ctx.stroke();
    radialGlow(ctx, 0, -R * 0.02, R * 0.62, [
      [0, "rgba(255,180,90,0.16)"],
      [0.5, "rgba(255,140,60,0.06)"],
      [1, "rgba(255,120,40,0)"],
    ]);
    ctx.restore();
    ctx.restore();

    drawPlayerShip(ctx, craft);
  }

  /** Holographic rings turning around the showcase craft. */
  private drawGyro(ctx: CanvasRenderingContext2D, hx: number, hy: number, R: number): void {
    const t = this.time;
    ctx.save();
    ctx.translate(hx, hy);
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 3; i += 1) {
      const rx = R * (1.08 + i * 0.07);
      const ry = R * (0.34 + i * 0.12);
      ctx.save();
      ctx.rotate(-0.42 + i * 0.42 + Math.sin(t * 0.2 + i) * 0.06);
      const g = ctx.createLinearGradient(-rx, 0, rx, 0);
      g.addColorStop(0, "rgba(125,249,255,0.05)");
      g.addColorStop(0.35, i === 1 ? "rgba(214,255,92,0.6)" : "rgba(125,249,255,0.6)");
      g.addColorStop(0.65, "rgba(255,255,255,0.35)");
      g.addColorStop(1, "rgba(125,249,255,0.05)");
      ctx.strokeStyle = g;
      ctx.lineWidth = i === 1 ? 2.4 : 1.8;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    ctx.strokeStyle = "rgba(244,247,255,0.35)";
    ctx.lineWidth = 1.6;
    ctx.lineCap = "round";
    for (let i = 0; i < 3; i += 1) {
      const start = t * 0.5 + i * (TAU / 3);
      ctx.beginPath();
      ctx.arc(0, 0, R * 1.3, start, start + 0.5);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Fills the two layers the deck reflects: the sky already in the frame above
   * the far rim, and the craft drawn again on its own.
   */
  private captureMirror(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    rx: number,
    ry: number,
    craftH: number,
    drawCraft: (m: CanvasRenderingContext2D) => void,
  ): void {
    const m = ctx.getTransform();
    const fit = (c: HTMLCanvasElement, w: number, h: number): CanvasRenderingContext2D | null => {
      const cw = Math.max(2, Math.round(w));
      const ch = Math.max(2, Math.round(h));
      if (c.width !== cw || c.height !== ch) {
        c.width = cw;
        c.height = ch;
      }
      const g = c.getContext("2d");
      g?.setTransform(1, 0, 0, 1, 0, 0);
      g?.clearRect(0, 0, cw, ch);
      return g;
    };

    const craft = fit(this.mirrorCraft, rx * 2 * m.a, craftH * m.a);
    if (craft) {
      craft.setTransform(m.a, 0, 0, m.a, -(x - rx) * m.a, -(y - craftH) * m.a);
      drawCraft(craft);
    }
    if (!this.gpu?.ready) return;
    // Taller than the deck, so the planet and moon fall inside the mirrored view.
    const skyH = ry * 4;
    const sky = fit(this.mirrorSky, rx * m.a, skyH * 0.5 * m.a);
    if (!sky) return;
    sky.fillStyle = "#050a17";
    sky.fillRect(0, 0, sky.canvas.width, sky.canvas.height);
    sky.setTransform(0.5, 0, 0, 0.5, -((x - rx) * m.a + m.e) * 0.5, -((y - ry - skyH) * m.a + m.f) * 0.5);
    sky.drawImage(ctx.canvas, 0, 0);
  }

  private drawPickups(ctx: CanvasRenderingContext2D): void {
    for (const item of this.pickups) {
      drawPickupVector(ctx, item.x, item.y, item.type, this.time + item.seed);
    }
  }

  /** Every shot on screen, both sides, in a single draw call. */
  private drawBulletsInstanced(ctx: CanvasRenderingContext2D, gpu: InstancedLayer): void {
    for (const b of this.enemyBullets) {
      gpu.pushBullet(b.x, b.y, Math.cos(b.rot), Math.sin(b.rot), b.r, BULLET_KIND[b.kind]);
    }
    for (const b of this.bullets) {
      const speed = Math.hypot(b.vx, b.vy) || 1;
      gpu.pushBullet(b.x, b.y, b.vx / speed, b.vy / speed, b.r, BULLET_KIND[b.kind]);
    }
    gpu.drawBullets(ctx, shipGlow(this.shipColor));
  }

  private drawEnemyBullets(ctx: CanvasRenderingContext2D): void {
    if (this.enemyBullets.length === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const b of this.enemyBullets) {
      const aimed = b.kind === "aimed";
      const color = aimed ? COLORS.amber : "#a8ff5c";
      const r = b.r;
      softCircle(ctx, b.x, b.y, r * 3.4, color, 0.15);
      softCircle(ctx, b.x, b.y, r * 1.95, color, 0.4);
      if (aimed) {
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.rot);
        trace(ctx, [[0, -r * 1.75], [r * 0.92, 0], [0, r * 1.75], [-r * 0.92, 0]]);
        ctx.fillStyle = "rgba(255,241,207,0.95)";
        ctx.fill();
        softCircle(ctx, 0, 0, r * 0.6, "#ffffff", 0.95);
        ctx.restore();
      } else {
        softCircle(ctx, b.x, b.y, r * 1.25, "#f2ffd9", 0.9);
        softCircle(ctx, b.x, b.y, r * 0.56, "#ffffff", 0.95);
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.rot);
        ctx.strokeStyle = "rgba(190,255,150,0.65)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 1.7, r * 0.5, 0, 0, TAU);
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  private drawPBullets(ctx: CanvasRenderingContext2D): void {
    if (this.bullets.length === 0) return;
    const tint = shipGlow(this.shipColor);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";
    for (const b of this.bullets) {
      const speed = Math.hypot(b.vx, b.vy) || 1;
      const nx = b.vx / speed;
      const ny = b.vy / speed;
      if (b.kind === "wing") {
        // Small supporting-jet tracer.
        softCircle(ctx, b.x, b.y, 9, tint, 0.28);
        ctx.strokeStyle = withAlpha(tint, 0.55);
        ctx.lineWidth = 3.4;
        ctx.beginPath();
        ctx.moveTo(b.x - nx * 16, b.y - ny * 16);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        softCircle(ctx, b.x, b.y, 2.6, "#ffffff", 0.95);
        continue;
      }
      if (b.kind === "pellet") {
        softCircle(ctx, b.x, b.y, 11, "#ffb04a", 0.3);
        ctx.strokeStyle = "rgba(255,170,80,0.6)";
        ctx.lineWidth = 4.2;
        ctx.beginPath();
        ctx.moveTo(b.x - nx * 12, b.y - ny * 12);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        softCircle(ctx, b.x, b.y, 3.4, "#fff3d6", 0.95);
        continue;
      }
      const tailX = b.x - nx * 32;
      const tailY = b.y - ny * 32;
      softCircle(ctx, b.x, b.y, 17, tint, 0.24);
      softCircle(ctx, b.x, b.y, 8, "#ffffff", 0.55);
      ctx.strokeStyle = withAlpha(tint, 0.42);
      ctx.lineWidth = 6.4;
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,0.92)";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(tailX + nx * 13, tailY + ny * 13);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawEnemies(ctx: CanvasRenderingContext2D): void {
    for (const e of this.enemies) {
      drawEnemyVector(ctx, e.type as EnemyArtType, {
        x: e.x,
        y: e.y + Math.sin(this.time * 2 + e.seed) * 1.5,
        time: this.time,
        rot: e.rot,
        flash: e.flash,
      });

      if (e.maxHp > 1 && e.hp > 0 && e.hp < e.maxHp) {
        const w = e.type === "marauder" ? 64 : e.type === "turret" ? 50 : e.type === "wasp" ? 36 : 34;
        const barY = e.y - e.r - 15;
        const ratio = clamp(e.hp / e.maxHp, 0, 1);
        const x0 = e.x - w / 2;
        ctx.fillStyle = "rgba(6,10,20,0.72)";
        ctx.fillRect(x0 - 1.5, barY - 1.5, w + 3, 7);
        ctx.strokeStyle = "rgba(244,247,255,0.2)";
        ctx.lineWidth = 1;
        ctx.strokeRect(x0 - 1.5, barY - 1.5, w + 3, 7);
        const grad = ctx.createLinearGradient(x0, barY, x0 + w, barY);
        grad.addColorStop(0, ratio < 0.4 ? "#ff7a4a" : "#ffc24a");
        grad.addColorStop(1, "#fff6cf");
        ctx.fillStyle = grad;
        ctx.fillRect(x0, barY, w * ratio, 4);
      }
    }
  }

  /** The little supporting jet that shadows you. */
  private drawWingman(ctx: CanvasRenderingContext2D): void {
    const p = this.player;
    if (!p.alive || !this.wingmanOn) return;
    const w = this.wingman;
    const vx = clamp((w.x - p.x) * 0.01, -0.2, 0.2) + Math.sin(w.phase * 3.1) * 0.03;
    radialGlow(ctx, w.x, w.y + 26, 36, [
      [0, withAlpha(shipGlow(this.shipColor), 0.3)],
      [1, "rgba(0,0,0,0)"],
    ]);
    drawPlayerShip(ctx, {
      x: w.x,
      y: w.y,
      tilt: vx,
      scale: 0.5,
      time: this.time + 1.4,
      thrust: 0.85 + 0.1 * Math.sin(w.phase * 9),
      alpha: 0.96,
      weapon: 1,
      jet: this.shipJet,
      color: this.shipColor,
    });
  }

  /** Fading exhaust contrails behind you and the wingman. */
  private drawTrails(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";
    const tint = shipGlow(this.shipColor);
    const draw = (
      pts: Array<{ x: number; y: number; life: number; max: number }>,
      width: number,
      alpha: number,
    ): void => {
      if (pts.length < 2) return;
      for (let i = 1; i < pts.length; i += 1) {
        const a = pts[i - 1];
        const b = pts[i];
        const k = (b.life / b.max) * (i / pts.length);
        ctx.strokeStyle = withAlpha(tint, alpha * k);
        ctx.lineWidth = Math.max(0.6, width * (i / pts.length));
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    };
    draw(this.wingTrail, 3.4, 0.3);
    draw(this.trail, 5.2, 0.4);
    ctx.restore();
  }

  private drawPlayer(ctx: CanvasRenderingContext2D): void {
    const p = this.player;
    if (!p.alive) return;

    let alpha = 1;
    // Blink for the short post-hit window; the AEGIS shield keeps the hull solid.
    if (p.invuln > 0 && p.invuln < 2.3) {
      alpha = Math.floor(this.runTime * 16) % 2 === 0 ? 1 : 0.5;
    }
    if (this.ghostT > 0) alpha *= 0.55;

    // Crimson charge aura: the laser builds while fire is held.
    const c = this.charge;
    const ready = c >= 1;
    if (c > 0.015) {
      const pulse = 0.82 + 0.18 * Math.sin(this.runTime * 20);
      const auraR = (78 + c * 46) * (ready ? pulse : 1);
      radialGlow(ctx, p.x, p.y, auraR, [
        [0, withAlpha(ready ? "#fff0d8" : "#ff4a30", (0.12 + c * 0.3) * (ready ? pulse : 1))],
        [0.5, withAlpha("#ff2a1a", 0.06 + c * 0.12)],
        [1, "rgba(255,30,16,0)"],
      ]);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(this.runTime * (ready ? 2.6 : 1.4));
      ctx.strokeStyle = withAlpha(ready ? "#fff0d8" : "#ff5a3c", 0.35 + c * 0.4);
      ctx.lineWidth = 2.2;
      ctx.lineCap = "round";
      for (let i = 0; i < 3; i += 1) {
        const start = i * (TAU / 3);
        ctx.beginPath();
        ctx.arc(0, 0, 58 + c * 8, start, start + 0.34 + c * 0.55);
        ctx.stroke();
      }
      ctx.restore();

      // Energy streams spiral in from the wings and feed the cannon.
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.lineCap = "round";
      for (let i = 0; i < 3; i += 1) {
        const a0 = this.runTime * 2.8 + i * (TAU / 3);
        ctx.beginPath();
        for (let sIdx = 0; sIdx <= 10; sIdx += 1) {
          const kk = sIdx / 10;
          const ang = a0 + kk * 2.3;
          const rad = 56 * (1 - kk) + 7;
          const px = Math.cos(ang) * rad;
          const py = Math.sin(ang) * rad * 0.88 - kk * 12;
          if (sIdx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = withAlpha(ready ? "#fff0d8" : "#ff5a3c", 0.16 + c * 0.3);
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.restore();
    }

    // Muzzle flash light, a frame or two after each shot.
    if (this.time - this.lastShotAt < 0.05) {
      radialGlow(ctx, p.x, p.y - 42, 30, [
        [0, "rgba(255,240,210,0.75)"],
        [1, "rgba(255,180,90,0)"],
      ]);
    }

    const speedRatio = this.speedRatio;
    drawPlayerShip(ctx, {
      x: p.x,
      y: p.y,
      tilt: p.tilt,
      scale: 1,
      time: this.time,
      thrust: 0.34 + speedRatio * 0.66 + (ready ? 0.3 : 0) + c * 0.2,
      alpha,
      weapon: p.weapon,
      jet: this.shipJet,
      color: this.shipColor,
    });

    // Charge gauge orbiting the craft.
    if (c > 0.015 || this.charging) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.strokeStyle = "rgba(255,150,120,0.2)";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, 47, 0, TAU);
      ctx.stroke();
      if (c > 0.015) {
        ctx.globalCompositeOperation = "lighter";
        const start = -Math.PI / 2;
        const end = start + c * TAU;
        ctx.strokeStyle = withAlpha(ready ? "#fff0d8" : "#ff4a30", 0.3);
        ctx.lineWidth = 11;
        ctx.beginPath();
        ctx.arc(0, 0, 47, start, end);
        ctx.stroke();
        ctx.strokeStyle = ready ? "#fff0d8" : "#ff5a3c";
        ctx.lineWidth = 3.4;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(0, 0, 47, start, end);
        ctx.stroke();
        const tx = Math.cos(end) * 47;
        const ty = Math.sin(end) * 47;
        softCircle(ctx, tx, ty, 12, ready ? "#fff0d8" : "#ff4a30", 0.5);
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(tx, ty, 3, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    if (p.invuln > 0) {
      const ringColor =
        p.invuln > 2.3 ? "#c9a6ff" : p.hurt > 0 ? COLORS.coral : shipGlow(this.shipColor);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.globalCompositeOperation = "lighter";
      ctx.rotate(this.runTime * 2);
      ctx.strokeStyle = withAlpha(ringColor, 0.22);
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.arc(0, 0, 50, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = withAlpha(ringColor, 0.88);
      ctx.lineWidth = 2.6;
      ctx.lineCap = "round";
      for (let i = 0; i < 4; i += 1) {
        ctx.beginPath();
        ctx.arc(0, 0, 50, i * (TAU / 4) + 0.2, i * (TAU / 4) + 1.05);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawShockwaves(ctx: CanvasRenderingContext2D): void {
    if (this.shocks.length === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const s of this.shocks) {
      const k = clamp(s.life / s.maxLife, 0, 1);
      const a = Math.pow(k, 1.5);
      ctx.strokeStyle = withAlpha(s.color, a * 0.24);
      ctx.lineWidth = s.width * 3.2;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = withAlpha("#ffffff", a * 0.6);
      ctx.lineWidth = s.width;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawParticles(ctx: CanvasRenderingContext2D): void {
    if (this.particles.length === 0) return;

    // Soft volumetric smoke first (normal compositing).
    ctx.save();
    for (const p of this.particles) {
      if (p.kind !== "smoke") continue;
      const k = clamp(p.life / p.maxLife, 0, 1);
      const grow = 1 + (1 - k) * 1.1;
      softCircle(ctx, p.x, p.y, p.width * grow, "#8fa6c8", 0.24 * k);
      softCircle(ctx, p.x, p.y, p.width * grow * 0.6, "#c2d4ee", 0.14 * k);
    }
    ctx.restore();

    // Additive embers and spark streaks.
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";
    for (const p of this.particles) {
      if (p.kind === "smoke") continue;
      const k = clamp(p.life / p.maxLife, 0, 1);
      if (p.kind === "dot") {
        softCircle(ctx, p.x, p.y, p.width * 4.2, p.color, 0.2 * k);
        softCircle(ctx, p.x, p.y, p.width * 1.6, p.color, 0.65 * k);
        softCircle(ctx, p.x, p.y, p.width * 0.7, "#ffffff", 0.9 * k);
        continue;
      }
      if (p.kind === "fire") {
        const grow = 1 + (1 - k) * 0.9;
        softCircle(ctx, p.x, p.y, p.width * grow, "#ff7a30", 0.22 * k);
        softCircle(ctx, p.x, p.y, p.width * grow * 0.55, "#ffd9a0", 0.5 * k);
        continue;
      }
      const speed = Math.hypot(p.vx, p.vy);
      if (speed < 0.01) continue;
      const nx = p.vx / speed;
      const ny = p.vy / speed;
      const tx = p.x - nx * p.len;
      const ty = p.y - ny * p.len;
      ctx.strokeStyle = withAlpha(p.color, 0.22 * k);
      ctx.lineWidth = p.width * 3.2;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      ctx.strokeStyle = withAlpha(p.color, Math.min(1, k * 1.5));
      ctx.lineWidth = p.width;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      ctx.strokeStyle = withAlpha("#ffffff", 0.7 * k);
      ctx.lineWidth = p.width * 0.45;
      ctx.beginPath();
      ctx.moveTo(tx + nx * p.len * 0.3, ty + ny * p.len * 0.3);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawBursts(ctx: CanvasRenderingContext2D): void {
    if (this.bursts.length === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";
    for (const b of this.bursts) {
      const k = clamp(b.life / b.maxLife, 0, 1);
      const t = 1 - k;
      const radius = b.r0 + (b.r1 - b.r0) * (1 - (1 - t) * (1 - t));
      ctx.save();
      ctx.globalAlpha = Math.pow(k, 1.15);
      ctx.translate(b.x, b.y);
      ctx.rotate(b.rot);

      softCircle(ctx, 0, 0, radius * 1.05, b.color, 0.3);
      softCircle(ctx, 0, 0, radius * 0.5, b.color, 0.5);
      softCircle(ctx, 0, 0, radius * 0.24, "#ffffff", 0.9);

      ctx.strokeStyle = withAlpha(b.color, 0.85);
      for (let i = 0; i < b.spikes * 2; i += 1) {
        const a = (i * Math.PI) / b.spikes;
        const long = i % 2 === 0;
        const len = radius * (long ? 1.25 : 0.78);
        ctx.lineWidth = long ? 3.2 : 1.8;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * radius * 0.16, Math.sin(a) * radius * 0.16);
        ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  private drawMissiles(ctx: CanvasRenderingContext2D): void {
    for (const m of this.missiles) {
      drawMissile(ctx, m.x, m.y, m.angle, this.time, m.seed);
    }
  }

  /** Purified laser: clean sheath gradient, plasma knots, filaments, lens flare. */
  private drawBeam(ctx: CanvasRenderingContext2D): void {
    const b = this.beam;
    if (!b) return;
    const k = clamp(b.life / b.maxLife, 0, 1);
    const grow = 1 - Math.pow(k, 3);
    const flick = 0.92 + 0.08 * Math.sin(this.time * 130);
    const rays = this.laserRayGeometry(b.style, b.half);
    const hot = b.style === "prism";
    if (this.gpu?.ready) {
      // The laser lights the fog it burns through.
      const haze = rays.map((ray): LightBeam => ({
        x: b.x + ray.ox,
        y: b.y,
        angle: ray.angle - Math.PI / 2,
        length: (b.y + 260) / Math.max(0.5, Math.cos(ray.angle)),
        w0: ray.half * 2.6,
        w1: ray.half * 4.6,
        color: hot ? "#ff3c6e" : "#ff4a28",
        strength: 1.1 * k,
        shadows: false,
      }));
      this.gpu.drawBeams(ctx, haze, [], this.time * 6);
    }

    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    for (const ray of rays) {
      const half = ray.half * (0.55 + 0.45 * grow);
      const len = (b.y + 170) / Math.max(0.5, Math.cos(ray.angle));
      ctx.save();
      ctx.translate(b.x + ray.ox, b.y);
      ctx.rotate(ray.angle);

      // 1) Wide, faint outer glow — the only bloom; everything else stays crisp.
      const glowG = ctx.createLinearGradient(-half * 3.4, 0, half * 3.4, 0);
      glowG.addColorStop(0, "rgba(255,40,26,0)");
      glowG.addColorStop(0.5, hot ? "rgba(255,60,110,0.16)" : "rgba(255,60,36,0.16)");
      glowG.addColorStop(1, "rgba(255,40,26,0)");
      ctx.globalAlpha = k * 0.8;
      ctx.fillStyle = glowG;
      ctx.fillRect(-half * 3.4, -len, half * 6.8, len);

      // 2) Sheath: deep-red edges melting into a hot inner channel.
      const sheath = ctx.createLinearGradient(-half, 0, half, 0);
      sheath.addColorStop(0, "rgba(255,26,18,0)");
      sheath.addColorStop(0.1, hot ? "rgba(255,30,80,0.88)" : "rgba(255,34,20,0.88)");
      sheath.addColorStop(0.34, hot ? "rgba(255,92,128,0.92)" : "rgba(255,92,44,0.92)");
      sheath.addColorStop(0.5, "rgba(255,224,196,0.97)");
      sheath.addColorStop(0.66, hot ? "rgba(255,92,128,0.92)" : "rgba(255,92,44,0.92)");
      sheath.addColorStop(0.9, hot ? "rgba(255,30,80,0.88)" : "rgba(255,34,20,0.88)");
      sheath.addColorStop(1, "rgba(255,26,18,0)");
      ctx.globalAlpha = k * flick;
      ctx.fillStyle = sheath;
      ctx.fillRect(-half, -len, half * 2, len);

      // 3) Plasma filaments: two bright threads weaving inside the sheath.
      ctx.lineCap = "round";
      for (const phase of [0, 2.4]) {
        ctx.beginPath();
        const steps = 16;
        for (let i = 0; i <= steps; i += 1) {
          const yy = (-len * i) / steps;
          const xx = Math.sin(yy * 0.018 + this.time * 34 + phase) * half * 0.34;
          if (i === 0) ctx.moveTo(xx, yy);
          else ctx.lineTo(xx, yy);
        }
        ctx.strokeStyle = `rgba(255,236,220,${0.4 * k})`;
        ctx.lineWidth = 1.3;
        ctx.stroke();
      }

      // 4) Plasma knots: bright beads of energy racing up the beam.
      for (let i = 0; i < 3; i += 1) {
        const t = (this.time * 1.5 + i / 3 + ray.ox * 0.01) % 1;
        const yy = -len * t;
        const rr = half * (0.62 - t * 0.22);
        radialGlow(ctx, 0, yy, rr * 2.6, [
          [0, `rgba(255,255,252,${0.75 * k})`],
          [0.4, `rgba(255,190,160,${0.4 * k})`],
          [1, "rgba(255,80,40,0)"],
        ]);
        softCircle(ctx, 0, yy, rr * 0.5, "#ffffff", 0.85 * k);
      }

      // 5) The pure core: one unwavering white-hot line.
      ctx.globalAlpha = k;
      ctx.fillStyle = "rgba(255,253,248,0.98)";
      ctx.fillRect(-half * 0.2 * flick, -len, half * 0.4 * flick, len);

      ctx.restore();
    }

    // Muzzle lens flare + expanding focus rings at the cannon mouth.
    const span = Math.max(...rays.map((r) => r.half + Math.abs(r.ox)));
    radialGlow(ctx, b.x, b.y, span * 2.6, [
      [0, "rgba(255,246,230,0.95)"],
      [0.2, hot ? "rgba(255,110,150,0.55)" : "rgba(255,126,72,0.55)"],
      [0.55, hot ? "rgba(255,40,80,0.2)" : "rgba(255,52,28,0.2)"],
      [1, "rgba(255,30,16,0)"],
    ]);
    ctx.globalAlpha = k * 0.7;
    ctx.strokeStyle = hot ? "rgba(255,170,200,0.8)" : "rgba(255,180,120,0.8)";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(b.x - span * 2.6, b.y);
    ctx.lineTo(b.x + span * 2.6, b.y);
    ctx.stroke();
    ctx.strokeStyle = `rgba(255,220,190,${0.5 * k})`;
    ctx.lineWidth = 1.6;
    for (const rr of [26, 48]) {
      const rad = ((this.time * 190 + rr * 1.7) % 90) + 8;
      ctx.globalAlpha = k * clamp(1 - rad / 100, 0, 1) * 0.7;
      ctx.beginPath();
      ctx.arc(b.x, b.y, rad, 0, TAU);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawFlash(ctx: CanvasRenderingContext2D): void {
    if (this.flash <= 0.005) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = `rgba(255,72,44,${clamp(this.flash * 0.46, 0, 0.5)})`;
    ctx.fillRect(-400, -400, this.W + 800, this.H + 800);
    ctx.restore();
  }

  /** Jagged orbital lightning bolts from Thunderstrike. */
  private drawStrikes(ctx: CanvasRenderingContext2D): void {
    if (this.strikes.length === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    for (const z of this.strikes) {
      if (z.delay > 0) {
        // Blinking target marker while the strike is inbound.
        const a = 0.35 + 0.35 * Math.sin(this.time * 34 + z.seed);
        ctx.strokeStyle = withAlpha("#bfe9ff", a);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(z.x, z.y, z.radius * 0.55, 0, TAU);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(z.x - 9, z.y);
        ctx.lineTo(z.x + 9, z.y);
        ctx.moveTo(z.x, z.y - 9);
        ctx.lineTo(z.x, z.y + 9);
        ctx.stroke();
        continue;
      }
      const k = clamp(z.life / z.maxLife, 0, 1);
      const jag = (x: number, n: number) => (Math.sin(x * 0.07 + z.seed + Math.floor(this.time * 40) * 1.7 + n * 2.3) * 0.5) * 22;
      const pts: Pt[] = [[z.x, -30]];
      const steps = 9;
      for (let i = 1; i <= steps; i += 1) {
        const yy = -30 + ((z.y + 30) * i) / steps;
        const amp = (i / steps) * (i === steps ? 0 : 1);
        pts.push([z.x + Math.sin(i * 2.4 + z.seed) * amp * 18 + jag(yy, i) * amp, yy]);
      }
      trace(ctx, pts, false);
      ctx.strokeStyle = withAlpha("#3f8cff", 0.3 * k);
      ctx.lineWidth = 22;
      ctx.stroke();
      trace(ctx, pts, false);
      ctx.strokeStyle = withAlpha("#9fd8ff", 0.75 * k);
      ctx.lineWidth = 8;
      ctx.stroke();
      trace(ctx, pts, false);
      ctx.strokeStyle = withAlpha("#ffffff", 0.95 * k);
      ctx.lineWidth = 2.6;
      ctx.stroke();

      // Branching forks.
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        const y0 = z.y * 0.35 + dir * 18;
        ctx.moveTo(z.x, y0);
        ctx.lineTo(z.x + dir * 26, y0 + 26);
        ctx.lineTo(z.x + dir * 14, y0 + 46);
        ctx.strokeStyle = withAlpha("#bfe9ff", 0.55 * k);
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Ground-zero flare.
      radialGlow(ctx, z.x, z.y, z.radius * 1.9, [
        [0, withAlpha("#ffffff", 0.85 * k)],
        [0.25, withAlpha("#9fd8ff", 0.5 * k)],
        [0.6, withAlpha("#3f8cff", 0.18 * k)],
        [1, "rgba(40,90,255,0)"],
      ]);
      ctx.strokeStyle = withAlpha("#dff2ff", 0.7 * k);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(z.x, z.y, z.radius * (1.5 - 0.5 * k), z.radius * 0.34 * (1.5 - 0.5 * k), 0, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawBuoys(ctx: CanvasRenderingContext2D): void {
    for (const b of this.buoys) {
      const bob = b.y >= b.hoverY ? Math.sin(b.t * 1.7) * 3 : 0;
      drawBuoyVector(ctx, b.x, b.y + bob, b.kind, this.time, b.flash);
      if (b.hp > 0 && b.hp < b.maxHp) {
        const w = 42;
        const barY = b.y - 52;
        const ratio = clamp(b.hp / b.maxHp, 0, 1);
        ctx.fillStyle = "rgba(6,10,20,0.72)";
        ctx.fillRect(b.x - w / 2 - 1.5, barY - 1.5, w + 3, 7);
        ctx.fillStyle = b.kind === "relay" ? COLORS.amber : "#ff5a7a";
        ctx.fillRect(b.x - w / 2, barY, w * ratio, 4);
      }
    }
  }

  /** Act II salvage tanker crossing the corridor (pure atmosphere + supplies). */
  private drawTanker(ctx: CanvasRenderingContext2D): void {
    const t = this.tanker;
    if (!t.active) return;
    const y = t.y + Math.sin(this.time * 0.8) * 3;
    ctx.save();
    ctx.translate(t.x, y);
    radialGlow(ctx, 0, 26, 90, [
      [0, "rgba(90,160,255,0.14)"],
      [1, "rgba(90,160,255,0)"],
    ]);
    // Hull.
    trace(ctx, [[-88, 8], [-62, -8], [62, -8], [88, 8], [62, 20], [-62, 20]]);
    ctx.fillStyle = "#0a1322";
    ctx.fill();
    const wear = [hullMaterial("rust"), hullMaterial("scratch")];
    ctx.save();
    ctx.globalAlpha = 0.6;
    for (const m of wear) {
      if (!m) continue;
      ctx.fillStyle = m;
      ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = "rgba(140,180,230,0.4)";
    ctx.lineWidth = 1.4;
    ctx.stroke();
    // Containers + bridge.
    ctx.fillStyle = "#101c30";
    ctx.fillRect(-52, -20, 26, 12);
    ctx.fillRect(-16, -20, 26, 12);
    ctx.fillRect(22, -20, 22, 12);
    ctx.fillRect(52, -28, 13, 20);
    if (wear[0]) {
      ctx.save();
      ctx.globalAlpha = 0.6;
      ctx.fillStyle = wear[0];
      ctx.fillRect(-52, -20, 26, 12);
      ctx.fillRect(-16, -20, 26, 12);
      ctx.fillRect(22, -20, 22, 12);
      ctx.restore();
    }
    ctx.strokeStyle = "rgba(140,180,230,0.3)";
    ctx.strokeRect(52, -28, 13, 20);
    // Running lights.
    const blink = 0.5 + 0.5 * Math.sin(this.time * 3.4);
    softCircle(ctx, -70, 2, 7, COLORS.amber, 0.25 + blink * 0.3);
    softCircle(ctx, 58, -30, 6, "#ff5a7a", 0.3 + blink * 0.3);
    softCircle(ctx, 70, 2, 7, COLORS.mint, 0.25 + blink * 0.3);
    ctx.beginPath();
    ctx.arc(-70, 2, 1.8, 0, TAU);
    ctx.arc(58, -30, 1.6, 0, TAU);
    ctx.fillStyle = "#ffe9c4";
    ctx.fill();
    ctx.restore();
  }

  /** Light falling through the storm: slow sky shafts everywhere. */
  private skyShafts(strength: number): LightBeam[] {
    return [0, 1, 2].map((i) => ({
      x: ((i * 0.31 + 0.1 + this.time * 0.004) % 1) * this.W + 90,
      y: -170,
      angle: Math.PI / 2 + 0.12 + 0.03 * Math.sin(this.time * 0.13 + i * 2),
      length: this.H * 1.25,
      w0: 26 + i * 8,
      w1: 100 + i * 34,
      color: i === 1 ? "#ffd9a8" : "#8fdcff",
      strength,
      shadows: true,
    }));
  }

  /** Menu: the sky shafts plus two crossed spotlights on the showcase craft. */
  private menuBeams(): LightBeam[] {
    const beams = this.skyShafts(0.26);
    const wide = this.W / this.H > 1.24;
    const tx = this.W * (wide ? 0.685 : 0.5);
    const ty = this.H * (wide ? 0.7 : 0.74);
    for (const side of [-1, 1]) {
      const x = tx + side * Math.min(this.W * 0.24, 330);
      const y = -60;
      const angle = Math.atan2(ty - y, tx + Math.sin(this.time * 0.35 + side) * 34 - x);
      beams.push({
        x, y, angle, length: Math.hypot(tx - x, ty - y) * 1.18, w0: 10, w1: 120,
        color: side < 0 ? "#9fe4ff" : "#ffd08a", strength: 0.62, shadows: false,
      });
    }
    return beams;
  }

  /** Sky shafts and, during a boss fight, searchlights that ships really block. */
  private drawAirLight(ctx: CanvasRenderingContext2D, gpu: InstancedLayer): void {
    const beams = this.skyShafts(0.3);
    const blockers: Blocker[] = [];
    if (this.boss) {
      blockers.push({ x: this.boss.x, y: this.boss.y, r: 84 });
      for (const [x, phase] of [[-16, 0], [this.W + 16, 2.2]] as const) {
        const angle = Math.sin(this.time * 0.45 + phase) * 0.55 - Math.PI / 2;
        beams.push({
          x, y: this.H + 30, angle, length: this.H * 1.4, w0: 12, w1: this.H * 0.17,
          color: "#c4e2ff", strength: 1.15, shadows: true,
        });
      }
    }
    if (this.player.alive) blockers.push({ x: this.player.x, y: this.player.y, r: 26 });
    for (const e of this.enemies) blockers.push({ x: e.x, y: e.y, r: e.r });
    gpu.drawBeams(ctx, beams, blockers, this.time);
  }

  /** Searchlight cones for the 2D fallback. */
  private drawSearchlights(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const sources: ReadonlyArray<readonly [number, number]> = [
      [-16, 0],
      [this.W + 16, 2.2],
    ];
    for (const [cx, ph] of sources) {
      const ang = Math.sin(this.time * 0.45 + ph) * 0.55;
      const len = this.H * 1.3;
      ctx.save();
      ctx.translate(cx, this.H + 30);
      ctx.rotate(ang);
      const g = ctx.createLinearGradient(0, 0, 0, -len);
      g.addColorStop(0, "rgba(190,220,255,0.09)");
      g.addColorStop(1, "rgba(190,220,255,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-Math.tan(0.12) * len, -len);
      ctx.lineTo(Math.tan(0.12) * len, -len);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  /** Edge chevrons pointing at hostiles outside the current camera view. */
  private drawThreatArrows(ctx: CanvasRenderingContext2D, z: number): void {
    if (this.phase !== "playing") return;
    const hw = this.viewW / (this.scale * z) / 2;
    const hh = this.viewH / (this.scale * z) / 2;
    const L = this.cam.x - hw + 30;
    const R = this.cam.x + hw - 30;
    const T = this.cam.y - hh + 30;
    const B = this.cam.y + hh - 30;
    const items: Array<{ x: number; y: number; color: string; size: number }> = [];
    for (const e of this.enemies) {
      if (e.x < L || e.x > R || e.y < T || e.y > B) {
        items.push({ x: e.x, y: e.y, color: e.type === "dogfighter" ? "#ff9a5c" : "#ff5a3c", size: 9 });
      }
    }
    if (this.boss && (this.boss.x < L || this.boss.x > R || this.boss.y < T || this.boss.y > B)) {
      items.push({ x: this.boss.x, y: this.boss.y, color: "#ff2a5a", size: 13 });
    }
    for (const b of this.buoys) {
      if (b.x < L || b.x > R || b.y < T || b.y > B) {
        items.push({ x: b.x, y: b.y, color: "#ffb648", size: 8 });
      }
    }
    if (items.length === 0) return;
    ctx.save();
    for (const it of items.slice(0, 12)) {
      const ax = clamp(it.x, L, R);
      const ay = clamp(it.y, T, B);
      const ang = Math.atan2(it.y - ay, it.x - ax);
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(ang);
      ctx.globalAlpha = 0.7 + 0.3 * Math.sin(this.time * 6);
      ctx.fillStyle = it.color;
      ctx.beginPath();
      ctx.moveTo(it.size, 0);
      ctx.lineTo(-it.size * 0.7, it.size * 0.62);
      ctx.lineTo(-it.size * 0.35, 0);
      ctx.lineTo(-it.size * 0.7, -it.size * 0.62);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  /** Soft drop shadows ground every craft (cheap 3D depth). */
  private drawShadows(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.fillStyle = "rgba(2,4,10,0.32)";
    const blob = (x: number, y: number, rx: number, ry: number): void => {
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
      ctx.fill();
    };
    for (const e of this.enemies) blob(e.x + 7, e.y + e.r + 13, e.r * 0.95, e.r * 0.34);
    if (this.boss) blob(this.boss.x + 12, this.boss.y + 118, 118, 32);
    if (this.wingmanOn && this.player.alive) blob(this.wingman.x + 4, this.wingman.y + 24, 15, 5);
    if (this.mote.on && this.player.alive) blob(this.mote.x + 3, this.mote.y + 16, 12, 4);
    if (this.player.alive) blob(this.player.x + 6, this.player.y + 42, 30, 10);
    ctx.restore();
  }

  /** MOTE drone + its arc-zap bolts. */
  private drawMote(ctx: CanvasRenderingContext2D): void {
    if (this.zaps.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.lineCap = "round";
      for (const z of this.zaps) {
        const segs = 5;
        ctx.beginPath();
        for (let i = 0; i <= segs; i += 1) {
          const k = i / segs;
          const mx = z.x1 + (z.x2 - z.x1) * k + (i > 0 && i < segs ? rand(-7, 7) : 0);
          const my = z.y1 + (z.y2 - z.y1) * k + (i > 0 && i < segs ? rand(-7, 7) : 0);
          if (i === 0) ctx.moveTo(mx, my);
          else ctx.lineTo(mx, my);
        }
        ctx.strokeStyle = "rgba(140,220,255,0.35)";
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.strokeStyle = "rgba(240,252,255,0.95)";
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      ctx.restore();
    }
    if (!this.mote.on || !this.player.alive) return;
    drawSupportDrone(ctx, this.mote.x, this.mote.y, this.time, shipGlow(this.shipColor));
  }

  /** Proximity mines + the tentacle-slam telegraph column. */
  private drawMines(ctx: CanvasRenderingContext2D): void {
    const b = this.boss;
    if (b && (b.slamT ?? 0) > 0) {
      const sx = b.slamX ?? b.x;
      const a = 0.35 + 0.3 * Math.sin(this.time * 26);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const g = ctx.createLinearGradient(sx - 46, 0, sx + 46, 0);
      g.addColorStop(0, "rgba(255,60,40,0)");
      g.addColorStop(0.5, `rgba(255,60,40,${a * 0.4})`);
      g.addColorStop(1, "rgba(255,60,40,0)");
      ctx.fillStyle = g;
      ctx.fillRect(sx - 46, b.y, 92, this.H - b.y);
      ctx.strokeStyle = `rgba(255,120,90,${a})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(sx - 46, b.y);
      ctx.lineTo(sx - 46, this.H);
      ctx.moveTo(sx + 46, b.y);
      ctx.lineTo(sx + 46, this.H);
      ctx.stroke();
      ctx.restore();
    }
    for (const m of this.mines) {
      ctx.save();
      ctx.translate(m.x, m.y + Math.sin(m.t * 1.7) * 2);
      // spikes
      ctx.strokeStyle = "rgba(160,180,220,0.85)";
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * TAU + m.t * 0.6;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 6, Math.sin(a) * 6);
        ctx.lineTo(Math.cos(a) * 11, Math.sin(a) * 11);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, TAU);
      ctx.fillStyle = "#2a2438";
      ctx.fill();
      ctx.strokeStyle = "rgba(201,166,255,0.8)";
      ctx.stroke();
      const blink = 0.5 + 0.5 * Math.sin(m.t * (m.armT > 0.5 ? 10 : 4));
      ctx.beginPath();
      ctx.arc(0, 0, 2.6, 0, TAU);
      ctx.fillStyle = m.armT > 0.5 ? `rgba(255,60,80,${0.4 + blink * 0.6})` : "#ffb648";
      ctx.fill();
      ctx.restore();
    }
  }

  private drawFloats(ctx: CanvasRenderingContext2D): void {
    if (this.floats.length === 0) return;
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const f of this.floats) {
      const k = clamp(f.life / f.maxLife, 0, 1);
      ctx.globalAlpha = Math.min(1, k * 2.2);
      ctx.font = `800 ${f.size}px ${FONT_MONO}`;
      ctx.shadowColor = f.color;
      ctx.shadowBlur = 14;
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      ctx.shadowBlur = 6;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.restore();
  }

  private drawSpacedText(
    ctx: CanvasRenderingContext2D,
    text: string,
    cx: number,
    y: number,
    spacing: number,
  ): number {
    const characters = Array.from(text);
    const widths = characters.map((ch) => ctx.measureText(ch).width);
    const total =
      widths.reduce((sum, w) => sum + w, 0) + spacing * Math.max(0, characters.length - 1);
    let x = cx - total / 2;
    const previousAlign = ctx.textAlign;
    ctx.textAlign = "left";
    for (let i = 0; i < characters.length; i += 1) {
      ctx.fillText(characters[i], x, y);
      x += widths[i] + spacing;
    }
    ctx.textAlign = previousAlign;
    return total;
  }

  private drawBanner(ctx: CanvasRenderingContext2D): void {
    const b = this.banner;
    if (!b) return;
    const alphaIn = clamp(b.t / 0.22, 0, 1);
    const alphaOut = clamp((b.duration - b.t) / 0.32, 0, 1);
    const alpha = Math.min(alphaIn, alphaOut);
    if (alpha <= 0.01) return;

    const accent = b.tone === "enemy" ? COLORS.coral : COLORS.lime;
    const titleSize = clamp(this.W * 0.074, 28, 56);
    const subSize = clamp(this.W * 0.021, 10.5, 15);
    const y = this.H * 0.345;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textBaseline = "middle";

    ctx.font = `700 ${titleSize}px ${FONT_DISPLAY}`;
    const titleWidth = ctx.measureText(b.title).width + b.title.length * titleSize * 0.14;
    const half = Math.min(this.W * 0.43, titleWidth / 2 + 28);

    // Vector framing lines.
    ctx.strokeStyle = withAlpha(accent, 0.65);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(this.W / 2 - half, y - titleSize * 0.68);
    ctx.lineTo(this.W / 2 + half, y - titleSize * 0.68);
    ctx.moveTo(this.W / 2 - half * 0.78, y + titleSize * 0.86);
    ctx.lineTo(this.W / 2 + half * 0.78, y + titleSize * 0.86);
    ctx.stroke();

    ctx.strokeStyle = withAlpha(accent, 0.8);
    ctx.beginPath();
    ctx.moveTo(this.W / 2 - half, y - titleSize * 0.68 - 5);
    ctx.lineTo(this.W / 2 - half, y - titleSize * 0.68 + 5);
    ctx.moveTo(this.W / 2 + half, y - titleSize * 0.68 - 5);
    ctx.lineTo(this.W / 2 + half, y - titleSize * 0.68 + 5);
    ctx.stroke();

    ctx.fillStyle = COLORS.ink;
    this.drawSpacedText(ctx, b.title, this.W / 2, y, titleSize * 0.14);

    ctx.font = `700 ${subSize}px ${FONT_MONO}`;
    ctx.fillStyle = accent;
    this.drawSpacedText(ctx, b.sub.toUpperCase(), this.W / 2, y + titleSize * 0.44, subSize * 0.2);

    ctx.restore();
  }
}
