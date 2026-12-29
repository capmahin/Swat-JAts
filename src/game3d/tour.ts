/**
 * The ride: everything a motorbike brings with it. It joins the machine on its wheels with the
 * town, the traffic, the hunters, the lights that move, the pieces things break into and the fires
 * that are left, and it sets the rider small tasks on the way. The engine keeps score and draws.
 */
import * as THREE from "three";
import type { Sfx, SfxName } from "../game/audio";
import type { CycleRig, Loose } from "./cycle";
import { detail } from "./detail";
import { PUFF, type Particles } from "./effects";
import type { Vessel } from "./fleet";
import { Body, shatter, Wreckage, type Shard } from "./fracture";
import { Lights, lit } from "./lights";
import { Riding, type Bump, type Floor } from "./riding";
import { DECK, roadPlace, roadPoint, roadSlope } from "./roads";
import { Streets, type Car } from "./streets";
import { PROPS, urban, type Prop } from "./town";
import { MAX_FIRES, type VolumetricPass } from "./volumetric";
import type { World } from "./world";

const V3 = THREE.Vector3;
type V3 = THREE.Vector3;
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const wrap = (v: number): number => Math.atan2(Math.sin(v), Math.cos(v));
const rand = (a: number, b: number): number => a + Math.random() * (b - a);

/** What the game does for the ride. */
export interface Host {
  world: World;
  fx: Particles;
  sfx: Sfx;
  rays: VolumetricPass;
  boom(at: V3, size: number, color: string, drift?: V3): void;
  hurt(): void;
  shake(k: number): void;
  score(n: number): void;
  xp(n: number): void;
  fuel(): void;
  float(text: string, color: string, size: number, at?: V3): void;
  sound(name: SfxName, at: V3, pitch: number): void;
  /** The bike has run into a hunter. */
  ram(c: Car, hard: number): void;
  /** A new camera place: the bike was put somewhere else. */
  cut(): void;
}

export interface Drive {
  steer: number;
  want: number;
  push: number;
  brake: boolean;
  /** Nobody steers: it holds its lane. */
  free: boolean;
  /** The auto rider picks lane and speed. */
  auto: boolean;
  /** No gas given: it only rolls along and keeps its distance. */
  easy: boolean;
  burn: number;
}

/** What the instruments need to know of the rest of the game. */
export interface View {
  pad: boolean;
  small: boolean;
  nitro: number;
  burning: boolean;
  crazy: boolean;
  buoys: V3[];
  pickups: V3[];
  foes: ReadonlyArray<{ pos: V3; boss: boolean; car?: Car }>;
  time: number;
  project(at: V3, out: V3): boolean;
}

interface Fire {
  at: V3;
  size: number;
  age: number;
  life: number;
  seed: number;
  on: Car | null;
}

export interface Task {
  kind: "gates" | "jump" | "speed" | "shave" | "lose";
  title: string;
  /** What is done and what is asked for. */
  done: number;
  need: number;
  left: number;
  all: number;
  gates: V3[];
}

const WOOD = "#b98a55";
const pack = (c: THREE.Color): number => (Math.round(c.r * 255) << 16) | (Math.round(c.g * 255) << 8) | Math.round(c.b * 255);

/** Loose things of the pavement, cut up. Their colours travel through the cutting as one number for each corner. */
function crumbs(i: number): Shard[] {
  const inner = ["#ff7a3a", "#4a6452", WOOD, "#ff8a4a", "#8d8f92"];
  const g = PROPS[i]();
  const c = g.getAttribute("color");
  const part = new Float32Array(c.count);
  const tone = new THREE.Color();
  for (let j = 0; j < c.count; j += 1) part[j] = pack(tone.setRGB(c.getX(j), c.getY(j), c.getZ(j)));
  g.setAttribute("aPart", new THREE.BufferAttribute(part, 1));
  const out = shatter(g, detail.phone ? 6 : 11, 7 + i * 13, pack(tone.set(inner[i])));
  g.dispose();
  for (const s of out) {
    const p = s.geo.getAttribute("aPart");
    const col = new Float32Array(p.count * 3);
    for (let j = 0; j < p.count; j += 1) {
      const v = p.getX(j);
      col.set([((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255], j * 3);
    }
    s.geo.deleteAttribute("aPart");
    s.geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  }
  return out;
}

const GATES = 6;
const GEARS = [0.14, 0.27, 0.41, 0.57, 0.76, 1.01];

export class Tour {
  public readonly group = new THREE.Group();
  public readonly bike: Riding;
  public readonly streets: Streets;
  public readonly lights = new Lights();
  private readonly wrecks: Wreckage;
  private readonly bits: Wreckage;
  private readonly fires: Fire[] = [];
  private readonly spouts: Array<{ at: V3; t: number }> = [];
  private readonly columns: THREE.InstancedMesh;
  /** The bike in pieces: what is drawn, and how it flies. */
  private readonly parts: Array<{ mesh: THREE.Mesh; body: Body; mid: V3; size: number }> = [];
  private readonly cuts = new Map<Loose, THREE.BufferGeometry>();
  private thrown: Body | null = null;
  private hidden: THREE.Object3D[] = [];

  /** 0 to 5: how badly the Choir wants the rider. */
  public heat = 0;
  private cool = 0;
  public task: Task | null = null;
  private taskT = 9;
  private taskN = 0;
  /** Metres of the running leap, and the longest of this ride. */
  public leap = 0;
  private from = new V3();
  public best = 0;
  /** Near misses in a row. */
  public shaves = 0;
  private shaveT = 0;
  public gear = 1;
  public turns = 0;
  private stuck = 0;
  private out = 0;
  /** Where it last got stuck, and how often in a row. */
  private readonly jam = new V3();
  private jams = 0;
  /** Seconds for which it still helps itself back to the road. */
  private help = 0;
  private lane: number | null = null;
  private laneT = 0;
  private dust = 0;
  private knockT = 0;
  private boomT = 0;

  private readonly f: Floor = { y: 0, kind: "road" };
  private readonly a = new V3();
  private readonly b = new V3();
  private readonly c = new V3();
  private readonly d = new V3();
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly one = new V3(1, 1, 1);

  constructor(private readonly host: Host) {
    const { world } = host;
    this.bike = new Riding({
      over: (x, z) => world.town?.over(x, z) ?? null,
      touch: (x, z, y, r) => this.bikeTouch(x, z, y, r),
    });
    this.streets = new Streets(this.bike, this.floor, (x, z, y, r) => world.touch(x, z, y, r), {
      horn: (c, long) => host.sound(long ? "hornLong" : "horn", c.at, c.kind > 1 ? 0.62 : 0.9 + c.nerve * 0.3),
      close: (gap) => this.shave(gap),
      crash: (at, hard) => this.dent(at, hard),
      wreck: (c) => this.wreck(c),
    }, world.shared);
    this.wrecks = new Wreckage(this.streets.scrap, this.streets.models, (i) => this.streets.shards(i));
    this.bits = new Wreckage(lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.05 })), PROPS.length, crumbs);
    this.columns = new THREE.InstancedMesh(new THREE.CylinderGeometry(4.6, 4.6, 46, 36, 1, true).translate(0, 22, 0), new THREE.ShaderMaterial({
      uniforms: { uTime: world.shared.uTime }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: "varying vec2 vP; varying float vNow; void main(){ vP = vec2(uv.x, position.y); vNow = float(gl_InstanceID == 0); gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0); }",
      fragmentShader: `uniform float uTime; varying vec2 vP; varying float vNow;
void main(){ float up = exp(-max(vP.y, 0.0) * 0.11); float ring = smoothstep(0.9, 1.0, sin(vP.y * 1.6 - uTime * 5.0)) * exp(-max(vP.y, 0.0) * 0.16);
  vec3 c = mix(vec3(0.15, 0.5, 0.75), vec3(1.6, 1.05, 0.25), vNow); gl_FragColor = vec4(c * (up * 0.42 + ring * 0.7 + 1.6 * exp(-abs(vP.y) * 2.4)) * mix(0.35, 1.0, vNow), 1.0); }`,
    }), GATES);
    this.columns.count = 0;
    this.columns.frustumCulled = false;
    this.group.add(this.streets.group, this.wrecks.mesh, this.bits.mesh, this.columns);
  }

  /** Height of whatever is under a point. */
  public readonly floor = (x: number, z: number): number => this.bike.floor(x, z, this.f).y;

  private bikeTouch(x: number, z: number, y: number, r: number): Bump | null {
    return this.host.world.touch(x, z, y, r) ?? this.streets.touch(x, z, y, r);
  }

  /* --------------------------------- Start -------------------------------- */

  /** Puts the bike on its road and empties the world of what was left from the last ride. */
  public begin(vessel: Vessel, z: number, way: 1 | -1, u: number, speed: number, menu: boolean): void {
    this.clear();
    this.bike.feel = vessel.wheels!;
    this.bike.place(2, z, way, u, speed);
    this.streets.start(this.bike.pos.x);
    this.streets.much = menu ? 0.6 : 1;
    this.heat = menu ? 0 : 0.001;
    this.taskT = 9;
    this.taskN = Math.floor(Math.random() * 4);
    this.best = 0;
  }

  public clear(): void {
    this.help = 0;
    this.streets.clear();
    this.wrecks.clear();
    this.bits.clear();
    this.fires.length = this.spouts.length = 0;
    this.host.rays.fires = 0;
    this.lights.clear();
    this.columns.count = 0;
    this.task = null;
    this.heat = this.cool = this.leap = this.shaves = this.shaveT = this.stuck = this.out = this.jams = 0;
    this.lane = null;
    this.mend();
  }

  /* --------------------------------- Riding -------------------------------- */

  /** One step of everything on the ground. */
  public update(dt: number, r: Drive, alive: boolean, nitro: number): void {
    const b = this.bike;
    if (alive) {
      // After a wall the bike finds its own way back to the road, unless the player steers.
      this.help = r.free ? Math.max(0, this.help - dt) : 0;
      const reins = r.auto || this.help > 0 ? this.steady(r, dt) : { ...r, lane: null };
      if (!r.auto && r.easy && r.free && b.surface === "road") {
        const at = roadPlace(b.pos.x, b.pos.z);
        const safe = this.safe(at.u, at.u);
        reins.want = Math.min(reins.want, safe);
        reins.brake ||= b.speed > safe + 5;
      }
      // Nose against a wall: it backs out by itself.
      this.stuck = !r.brake && Math.abs(b.ahead) < 1.6 && b.air <= 0 ? this.stuck + dt : 0;
      if (this.stuck > 1.2 && this.out <= 0) {
        [this.out, this.stuck, this.help] = [2.3, 0, 7];
        this.jams = b.pos.distanceTo(this.jam) < 9 ? this.jams + 1 : 1;
        this.jam.copy(b.pos);
        // Wedged in an alley: once more, then it is simply set back on its lane.
        if (this.jams > 1) this.upright();
      }
      if (this.out > 0) {
        this.out -= dt;
        reins.brake = true;
        reins.free = false;
        reins.steer = -reins.steer;
      }
      const flying = b.air > 0.05;
      b.update(dt, { ...reins, wet: this.wet });
      this.gears(dt, r, nitro);
      if (b.air > 0.05) {
        if (!flying) this.from.copy(b.pos);
        this.leap = Math.hypot(b.pos.x - this.from.x, b.pos.z - this.from.z);
      }
      this.landing();
      this.crash();
      this.sweep();
      if (b.drowned) this.drown();
      this.wheels(dt, r);
    }
    this.streets.update(dt);
    this.settle(dt);
    this.cooling(dt);
    if (alive) this.tasks(dt);
  }

  private get wet(): number {
    return this.host.world.shared.uRain.value as number;
  }

  /** The auto rider: the free lane, and never faster than there is room. */
  private steady(r: Drive, dt: number): Drive & { lane: number | null } {
    const b = this.bike;
    const at = roadPlace(b.pos.x, b.pos.z);
    const way = Math.cos(b.yaw) > 0 ? -1 : 1;
    if (Math.abs(at.u) > 11 || Math.abs(wrap(b.yaw - (way < 0 ? 0 : Math.PI) - Math.atan(at.s))) > 0.75) {
      // Back to the road first.
      roadPoint(at.k, b.pos.z + way * (24 + Math.abs(at.u) * 0.5), -way * 6.2, this.a);
      const turn = wrap(Math.atan2(-(this.a.x - b.pos.x), -(this.a.z - b.pos.z)) - b.yaw);
      return { ...r, steer: clamp(-turn * 1.9, -1, 1), want: Math.min(r.want, Math.abs(turn) > 0.5 ? 13 : 24), free: false, lane: null };
    }
    this.laneT -= dt;
    if (this.laneT <= 0 || this.lane === null) {
      this.laneT = 0.3;
      let best = -1e9;
      for (const l of [2.35, 4.3, 6.2, -2.35]) {
        const lane = -way * l;
        const [gap] = this.room(lane);
        const worth = Math.min(gap, 170) - Math.abs(lane - at.u) * 4 - (l < 0 ? 60 : 0) - (lane === this.lane ? 0 : 6);
        if (worth > best) [best, this.lane] = [worth, lane];
      }
    }
    const safe = this.safe(at.u, this.lane ?? at.u);
    return { ...r, steer: 0, free: true, lane: this.lane, want: Math.min(r.want, safe), brake: r.brake || b.speed > safe + 6 };
  }

  /** How fast it may go in a lane without running into anyone. */
  private safe(u: number, next: number): number {
    // While it changes lanes, only what is right in front still counts in the old one.
    const [gap, v] = this.room(Math.abs(next - u) > 1.2 ? u + (next - u) * 0.45 : u);
    return v + Math.sqrt(Math.max(0, gap - 7) * 2 * 11);
  }

  /** Metres to the next car in a lane, and its speed. */
  private room(lane: number): [number, number] {
    const b = this.bike;
    const way = Math.cos(b.yaw) > 0 ? -1 : 1;
    let [gap, v] = [400, 400];
    for (const c of this.streets.cars) {
      const k = this.streets.size(c);
      if (Math.abs(c.u - lane) > k.w + 1.1 && Math.abs(c.lane - lane) > k.w + 1.1) continue;
      const d = (c.at.z - b.pos.z) * way - k.l;
      if (d < -k.l * 2 - 3 || d > gap) continue;
      // Those that come towards it eat up the room much faster.
      const run = c.vel.z * way;
      const free = run < -2 ? d * 0.35 : d;
      if (free < gap) [gap, v] = [free, Math.max(0, run)];
    }
    return [gap, v];
  }

  private gears(dt: number, r: Drive, nitro: number): void {
    const k = clamp(this.bike.speed / nitro, 0, 1);
    let g = 0;
    while (g < GEARS.length - 1 && k > GEARS[g]) g += 1;
    const low = g ? GEARS[g - 1] : 0;
    const turns = clamp(0.34 + 0.62 * ((k - low * 0.55) / Math.max(0.05, GEARS[g] - low * 0.55)), 0.14, 1) * (k < 0.02 ? 0.45 : 1);
    if (g + 1 !== this.gear && this.bike.air <= 0) {
      if (g + 1 > this.gear) {
        this.host.sfx.play("shift", 1);
        this.turns *= 0.8;
      }
      this.gear = g + 1;
    }
    // In the air nothing holds the engine back.
    this.turns += (Math.min(1, turns + (this.bike.air > 0.1 && !r.brake ? 0.2 : 0)) - this.turns) * Math.min(1, dt * 11);
    const slide = clamp((Math.abs(this.bike.slip) - 2.4) / 6, 0, 1) * (this.bike.surface === "road" && this.bike.air <= 0 ? 1 - this.wet * 0.5 : 0);
    this.host.sfx.setEngine({ turns: this.turns, pull: r.brake ? 0 : clamp((r.want - this.bike.speed) / 12, 0.12, 1), slide });
  }

  private landing(): void {
    const b = this.bike;
    if (b.slam <= 0) return;
    const { host } = this;
    const hard = b.slam;
    b.slam = 0;
    if (hard > 4) {
      host.shake(clamp(hard / 34, 0.12, 0.6));
      host.sfx.play("hit", clamp(0.7 - hard / 60, 0.35, 0.7));
      const dry = b.surface === "dirt" || b.surface === "sand";
      for (let i = 0; i < Math.min(18, hard * 0.8); i += 1) this.puff(b.pos.x + rand(-0.6, 0.6), b.pos.y + 0.1, b.pos.z + rand(-0.6, 0.6), rand(-4, 4), rand(0.4, 2), rand(-4, 4), rand(0.5, 1.1), rand(0.5, 1), dry ? this.soil() : "#a9adb2");
    }
    if (this.leap > 14) {
      const m = Math.round(this.leap);
      const gain = m * 10;
      this.best = Math.max(this.best, m);
      host.score(gain);
      host.float(`JUMP ${m} M  +${gain}`, "#7df9ff", 18);
      if (this.task?.kind === "jump") this.task.done = Math.max(this.task.done, m);
    }
    this.leap = 0;
  }

  private soil(): string {
    return this.bike.surface === "sand" ? "#b9a27c" : this.host.world.look.snow > 0.6 ? "#d5dbe2" : "#8a7659";
  }

  /** What the bike ran into, and what that costs. */
  private crash(): void {
    const b = this.bike;
    const hard = b.blow;
    this.knockT -= 1 / 60;
    if (b.bump && hard > 0) {
      const { bump: hit } = b;
      const c = hit.what as Car | undefined;
      if (c) {
        this.streets.hit(c, hit.nx, hit.nz, hard);
        if (c.mode === "hunt") this.host.ram(c, hard);
        else if (hard > 6) this.warm(hard > 16 ? 0.6 : 0.3);
      }
      if (hard > 4 && this.knockT <= 0) {
        this.knockT = 0.25;
        this.host.shake(clamp(hard / 26, 0.2, 1));
        this.host.sfx.play("crash", clamp(1.3 - hard / 45, 0.75, 1.2));
        this.a.copy(b.pos).setY(b.pos.y + 0.6);
        this.sparks(this.a.x - hit.nx * 0.4, this.a.y, this.a.z - hit.nz * 0.4, hit.nx * 6 + b.vel.x * 0.4, hit.nz * 6 + b.vel.z * 0.4, Math.min(26, 6 + hard));
      }
      if (hard > 14) this.host.hurt();
    }
    b.blow = 0;
    b.bump = null;
  }

  /** Cones, bins and crates fly apart. */
  private sweep(): void {
    const b = this.bike;
    this.host.world.town?.smash(b.pos, 0.55, (p) => this.crumble(p, b.pos, Math.min(9, 2 + b.speed * 0.12), b.vel));
  }

  private crumble(p: Prop, blow: V3, power: number, vel?: V3): void {
    const at = this.m.compose(this.a.set(p.x, p.y, p.z), this.q.setFromAxisAngle(this.b.set(0, 1, 0), p.yaw), this.one);
    this.bits.break(p.kind, at, "#ffffff", vel ? this.c.copy(vel).multiplyScalar(0.55) : this.c.set(0, 0, 0), this.d.copy(blow), power, 9);
    this.host.sound(p.kind === 0 ? "hit" : "crash", this.a.set(p.x, p.y, p.z), p.kind === 2 ? 0.7 : 1.5);
    this.host.score(20);
    if (p.kind === 4 && this.spouts.length < 3) this.spouts.push({ at: new V3(p.x, p.y, p.z), t: 9 });
  }

  /** Into deep water: fished out and put back on the road. */
  private drown(): void {
    const b = this.bike;
    for (let i = 0; i < 24; i += 1) this.puff(b.pos.x + rand(-1, 1), 0.3, b.pos.z + rand(-1, 1), rand(-5, 5), rand(3, 11), rand(-5, 5), rand(0.6, 1.2), rand(0.7, 1.6), "#dfeaf0");
    this.host.sfx.play("splash", 1.1);
    this.host.hurt();
    this.upright();
  }

  /** Back on its wheels in the right lane, already rolling. */
  private upright(): void {
    const b = this.bike;
    const at = roadPlace(b.pos.x, b.pos.z);
    const way = Math.cos(b.yaw) > 0 ? -1 : 1;
    b.place(at.k, b.pos.z, way, -way * 6.2, 18);
    this.leap = this.out = this.stuck = this.help = this.jams = 0;
    this.host.cut();
  }

  private shave(gap: number): void {
    this.shaves = this.shaveT > 0 ? this.shaves + 1 : 1;
    this.shaveT = 5;
    const gain = 50 * Math.min(8, this.shaves);
    this.host.score(gain);
    this.host.float(`NEAR MISS${this.shaves > 1 ? ` ×${this.shaves}` : ""}  +${gain}`, gap < 0.5 ? "#ffd76a" : "#c8f8ff", 15 + Math.min(4, this.shaves));
    this.host.sfx.play("flyby", 1.9);
    if (this.task?.kind === "shave") this.task.done += 1;
  }

  /** The Choir hears of it. */
  public warm(n: number): void {
    const was = Math.ceil(this.heat);
    this.heat = clamp(this.heat + n, 0, 5);
    this.cool = 18;
    if (Math.ceil(this.heat) > was && this.heat > 0.01) this.host.float(`HEAT ${"★".repeat(Math.ceil(this.heat))}`, "#ff7a5a", 18);
  }

  private cooling(dt: number): void {
    this.shaveT = Math.max(0, this.shaveT - dt);
    this.boomT = Math.max(0, this.boomT - dt);
    if ((this.cool -= dt) < 0) this.heat = Math.max(0, this.heat - dt * 0.09);
  }

  /* -------------------------------- Breaking -------------------------------- */

  private dent(at: V3, hard: number): void {
    if (this.knockT > 0 && hard < 9) return;
    this.knockT = 0.08;
    this.host.sound("crash", at, clamp(1.25 - hard / 50, 0.7, 1.2));
    this.sparks(at.x, at.y + 0.4, at.z, 0, 0, Math.min(18, hard));
  }

  private sparks(x: number, y: number, z: number, vx: number, vz: number, n: number): void {
    for (let i = 0; i < n; i += 1) this.host.fx.add(PUFF.spark, x, y, z, vx + rand(-7, 7), rand(1, 8), vz + rand(-7, 7), rand(0.25, 0.7), rand(0.05, 0.1), Math.random() < 0.5 ? "#ffd76a" : "#ff8a3a");
  }

  /** The tank goes up: the car flies apart, and what lies there burns. */
  public wreck(c: Car, vel: V3 = c.vel): void {
    const { host } = this;
    const at = c.at.clone();
    const size = this.streets.size(c);
    this.a.copy(at).add(this.b.set(rand(-0.6, 0.6), 0.1, rand(-0.6, 0.6)));
    this.wrecks.break(c.kind, this.streets.matrix(c), c.paint, this.c.copy(vel).multiplyScalar(0.7), this.a, 13 + size.mass, detail.phone ? 9 : 18, (b) => {
      if (Math.random() < 0.3) b.hot = rand(0.4, 1.2);
    });
    const mid = at.clone().setY(at.y + 1);
    host.boom(mid, 5 + size.mass, "#ff8a3a", vel);
    host.sound("explode", at, 0.85);
    this.lights.blast(mid, "#ff9a4a", 420, 70, 0.7);
    this.burnAt(at.setY(this.floor(at.x, at.z)), 1.1 + size.mass * 0.16, rand(13, 19));
    const d = this.bike.pos.distanceTo(at);
    host.shake(clamp(1.1 - d / 60, 0, 0.9));
    if (c.mode !== "hunt") this.warm(0.7);
    this.streets.alarm(at, 95);
    // One wreck may set off the next, but not a whole street in one moment.
    if (this.boomT <= 0) {
      this.boomT = 0.25;
      this.streets.blast(at, 8.5, 34);
    }
    this.jolt(at, 9);
    if (d < 5.5) host.hurt();
  }

  /** Something blew up here. Loose things and cars feel it. */
  public blast(at: V3, reach: number, dmg: number): void {
    const near = Math.min(26, reach);
    this.lights.blast(at, "#ffa050", 700, 60 + near * 2, 0.8);
    const y = this.floor(at.x, at.z);
    if (at.y - y > near) return;
    if (this.streets.blast(at, near, dmg) > 0) this.warm(0.2);
    this.streets.alarm(at, 130);
    this.jolt(at, near);
    if (at.y - y < 5 && near > 9) this.burnAt(this.d.set(at.x, y, at.z).clone(), 1.5, 7);
  }

  private jolt(at: V3, reach: number): void {
    this.host.world.town?.smash(at, reach, (p) => this.crumble(p, at, 9));
  }

  private burnAt(at: V3, size: number, life: number, on: Car | null = null): void {
    if (this.fires.length > 11) this.fires.splice(this.fires.findIndex((f) => !f.on), 1);
    this.fires.push({ at, size, age: 0, life, seed: Math.random() * 50, on });
  }

  /** The machine itself: every panel flies its own way, and the one on it another. */
  public shatterBike(root: THREE.Object3D, rig: CycleRig): void {
    if (this.thrown) return;
    root.updateMatrixWorld(true);
    const vel = this.bike.vel;
    const list = [...rig.pieces()].sort((p, q) => q.box.getSize(this.a).lengthSq() - p.box.getSize(this.b).lengthSq()).slice(0, detail.phone ? 22 : 64);
    const blow = this.d.copy(this.bike.pos).addScaledVector(vel, 0.02);
    for (const l of list) {
      let geo = this.cuts.get(l);
      if (!geo) {
        // Shares its corners with the whole bike, so it must never be thrown away by itself.
        geo = new THREE.BufferGeometry();
        for (const [k, at] of Object.entries(l.geo.attributes)) geo.setAttribute(k, at);
        if (l.geo.index) geo.setIndex(l.geo.index);
        geo.setDrawRange(l.start, l.count);
        this.cuts.set(l, geo);
      }
      const mesh = new THREE.Mesh(geo, l.material);
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.castShadow = mesh.receiveShadow = true;
      const mid = l.box.getCenter(new V3());
      const body = new Body();
      const size = new V3();
      l.from.matrixWorld.decompose(body.p, body.q, size);
      body.p.copy(mid).applyMatrix4(l.from.matrixWorld);
      l.box.getSize(body.half).multiplyScalar(size.x * 0.5).clampScalar(0.03, 1);
      body.v.subVectors(body.p, blow).normalize().multiplyScalar(rand(2, 7)).addScaledVector(vel, rand(0.45, 0.8));
      body.v.y += rand(1.5, 6);
      body.w.set(rand(-9, 9), rand(-9, 9), rand(-9, 9));
      this.group.add(mesh);
      this.parts.push({ mesh, body, mid, size: size.x });
    }
    // Only the rider is left of what was one picture.
    rig.whole.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh || !o.visible) return;
      for (let up: THREE.Object3D | null = o; up; up = up.parent) if (up === rig.pilot) return;
      o.visible = false;
      this.hidden.push(o);
    });
    const fly = (this.thrown = new Body());
    fly.p.copy(this.bike.pos).setY(this.bike.pos.y + 0.9);
    fly.q.copy(root.quaternion);
    fly.half.set(0.28, 0.3, 0.5);
    fly.v.copy(vel).multiplyScalar(0.75).add(this.a.set(rand(-1, 1), 5.5, rand(-1, 1)));
    fly.w.set(rand(-5, -2.5), rand(-2, 2), rand(-2, 2)).applyQuaternion(root.quaternion);
    this.burnAt(this.bike.pos.clone(), 1, 9);
  }

  /** Where the rider was thrown, for the picture. */
  public pose(root: THREE.Object3D): V3 | null {
    const t = this.thrown;
    if (!t) return null;
    root.quaternion.copy(t.q);
    root.position.copy(this.a.set(0, -0.8, 0).applyQuaternion(t.q)).add(t.p);
    return t.p;
  }

  private mend(): void {
    for (const p of this.parts) this.group.remove(p.mesh);
    this.parts.length = 0;
    for (const o of this.hidden) o.visible = true;
    this.hidden = [];
    this.thrown = null;
  }

  private readonly glow = (b: Body, dt: number): void => {
    if (b.knock > 3.5 && b.half.lengthSq() > 0.09 && this.knockT <= 0) {
      this.knockT = 0.09;
      this.host.sound("hit", b.p, clamp(1.1 - b.half.length() * 0.4, 0.45, 1.1));
    }
    b.knock = 0;
    if (b.hot <= 0) return;
    b.hot -= dt * 0.22;
    if (Math.random() < dt * 26 && b.still < 0.4) this.puff(b.p.x, b.p.y, b.p.z, b.v.x * 0.2, 1, b.v.z * 0.2, rand(0.6, 1.2), rand(0.4, 0.8), "#26272b");
  };

  /** Pieces, flames and burst pipes. */
  private settle(dt: number): void {
    this.wrecks.update(dt, this.floor, this.glow);
    this.bits.update(dt, this.floor, this.glow);
    for (const { mesh, body, mid, size } of this.parts) {
      body.move(dt, this.floor);
      this.glow(body, dt);
      mesh.matrix.compose(body.p, body.q, this.a.setScalar(size)).multiply(this.m.makeTranslation(-mid.x, -mid.y, -mid.z));
      mesh.matrixWorldNeedsUpdate = true;
    }
    this.thrown?.move(dt, this.floor);
    for (const c of this.streets.cars) if (c.fuse > 0 && !this.fires.some((f) => f.on === c)) this.burnAt(c.at.clone(), 0.8, 30, c);
    for (let i = this.fires.length - 1; i >= 0; i -= 1) {
      const f = this.fires[i];
      f.age += dt;
      if (f.on) {
        const l = this.streets.size(f.on).l;
        f.at.set(f.on.at.x - Math.sin(f.on.yaw) * l * 0.6, f.on.at.y + 0.6, f.on.at.z - Math.cos(f.on.yaw) * l * 0.6);
        if (!this.streets.cars.includes(f.on)) f.age = 1e9;
      }
      if (f.age > f.life) this.fires.splice(i, 1);
    }
    for (let i = this.spouts.length - 1; i >= 0; i -= 1) {
      const s = this.spouts[i];
      if ((s.t -= dt) <= 0) this.spouts.splice(i, 1);
      else if (Math.random() < dt * 60) for (let j = 0; j < 2; j += 1) this.puff(s.at.x + rand(-0.1, 0.1), s.at.y + 0.3, s.at.z + rand(-0.1, 0.1), rand(-1.4, 1.4), rand(8, 13) * Math.min(1, s.t / 2), rand(-1.4, 1.4), rand(0.7, 1.1), rand(0.4, 0.8), "#dce9f0");
    }
  }

  /* --------------------------------- Wheels --------------------------------- */

  private puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, color: string): void {
    this.host.fx.add(PUFF.dust, x, y, z, vx, vy, vz, life, size, color);
  }

  /** What the tyres throw up: dust, smoke, water, or sparks along a rail. */
  private wheels(dt: number, r: Drive): void {
    const b = this.bike;
    const [sy, cy] = [Math.sin(b.yaw), Math.cos(b.yaw)];
    const v = b.speed;
    if (b.scrape !== 0 && Math.random() < dt * 50) this.sparks(b.pos.x + cy * b.scrape * -Math.sign(cy) * 0.4, b.pos.y + 0.5, b.pos.z, b.vel.x * 0.5, b.vel.z * 0.5, 4);
    if (b.air > 0) return;
    const [x, y, z] = [b.pos.x + sy * 0.75, b.pos.y + 0.08, b.pos.z + cy * 0.75];
    const slide = Math.abs(b.slip);
    const loose = b.surface === "dirt" || b.surface === "sand";
    const wet = this.wet;
    const skid = clamp((slide - 2.2) / 5, 0, 1) + (r.brake && v > 16 ? 0.35 : 0) + (r.burn > 0.4 && v < 34 ? 0.5 : 0);
    let rate = loose ? clamp(v / 16, 0, 2.4) + slide * 0.3 : wet > 0.1 ? wet * clamp((v - 9) / 18, 0, 2.4) : skid > 0.2 ? skid * 2.4 : 0;
    if (b.surface === "water") rate = clamp(v / 8, 0, 2.5);
    this.dust += rate * dt * (detail.phone ? 16 : 34);
    for (; this.dust >= 1; this.dust -= 1) {
      const back = rand(0.1, 0.35);
      const k = Math.random() * dt;
      const [px, pz] = [x + rand(-0.12, 0.12) - b.vel.x * k, z + rand(-0.12, 0.12) - b.vel.z * k];
      if (loose) this.puff(px, y, pz, b.vel.x * back + rand(-1.6, 1.6), rand(0.6, 3), b.vel.z * back + rand(-1.6, 1.6), rand(0.7, 1.5), rand(0.5, 1), this.soil());
      else if (b.surface === "water" || wet > 0.1) this.puff(px, y, pz, b.vel.x * (0.4 + back) + rand(-1, 1), rand(1.4, 4.2), b.vel.z * (0.4 + back) + rand(-1, 1), rand(0.35, 0.75), rand(0.3, 0.6), "#c3ced6");
      else this.puff(px, y, pz, b.vel.x * back + rand(-1, 1), rand(0.3, 1.4), b.vel.z * back + rand(-1, 1), rand(0.8, 1.7), rand(0.5, 1), "#c5c8cc");
    }
  }

  /* ---------------------------------- Tasks --------------------------------- */

  private tasks(dt: number): void {
    const { host } = this;
    const t = this.task;
    if (!t) {
      if ((this.taskT -= dt) <= 0) this.give();
      return;
    }
    t.left -= dt;
    if (t.kind === "speed") t.done = Math.max(t.done, Math.round(this.bike.speed * 3.6));
    if (t.kind === "gates" && t.gates[0] && Math.hypot(t.gates[0].x - this.bike.pos.x, t.gates[0].z - this.bike.pos.z) < 6.4) {
      t.gates.shift();
      t.done += 1;
      t.left += 2;
      host.sfx.play("gate", 1 + t.done * 0.07);
      host.float(`GATE ${t.done} / ${t.need}`, "#ffd76a", 17);
    }
    if (t.done >= t.need) {
      const gain = 1000 + 250 * this.taskN;
      host.score(gain);
      host.xp(70);
      host.fuel();
      host.sfx.play("levelUp");
      host.float(`${t.title} DONE  +${gain}`, "#8dffa6", 22);
    } else if (t.left <= 0) host.float(`${t.title}: TIME IS UP`, "#ffb09a", 17);
    else return;
    this.task = null;
    this.columns.count = 0;
    this.taskT = 13;
  }

  private give(): void {
    const top = (this.nitro * 0.86 * 3.6) / 10;
    const make = (kind: Task["kind"], title: string, need: number, left: number, gates: V3[] = []): void => {
      this.task = { kind, title, done: 0, need, left, all: left, gates };
    };
    const hunted = this.streets.cars.filter((c) => c.mode === "hunt").length;
    const n = this.taskN++ % 4;
    if (hunted > 1 && this.heat > 1) make("lose", "SHAKE THEM OFF", hunted, 60);
    else if (n === 0) {
      const gates = this.trail();
      if (gates.length < 4) return void (this.taskT = 3);
      make("gates", "HILL RUN", gates.length, 14 + gates.length * 8, gates);
    } else if (n === 1) make("speed", "TOP SPEED", Math.round(top) * 10, 45);
    else if (n === 2) make("jump", "LONG JUMP", 25, 60);
    else make("shave", "CLOSE SHAVES", 5, 45);
    this.host.sfx.play("static");
  }

  /** Top speed of the bike in use, for the tasks. */
  public nitro = 90;

  /** A hunter is off the rider's back. */
  public shaken(): void {
    if (this.task?.kind === "lose") this.task.done += 1;
  }

  /** Six gates: along the road first, then off into the hills where the ground allows. */
  private trail(): V3[] {
    const b = this.bike;
    const at = roadPlace(b.pos.x, b.pos.z);
    const way = Math.cos(b.yaw) > 0 ? -1 : 1;
    const side = Math.random() < 0.5 ? 1 : -1;
    const out: V3[] = [];
    let last = b.pos.clone();
    let [along, off] = [150, 0];
    for (let i = 0; i < GATES; i += 1) {
      let [best, low] = [null as V3 | null, 1e9];
      for (let j = 0; j < 14; j += 1) {
        const z = b.pos.z + way * (along + rand(-12, 40));
        const u = i === 0 ? 0 : clamp(off + side * rand(-10, 46), -150, 150);
        if (Math.abs(u) > 9 && urban(at.k, z) > 0.1) continue;
        const p = roadPoint(at.k, z, u, new V3());
        p.y = this.floor(p.x, p.z);
        if (p.y < 4) continue;
        const steep = this.climb(last, p);
        // A little up and down is what it is for, a wall is not.
        const cost = steep > 0.62 ? 1e3 + steep * 100 : Math.abs(steep - 0.3) * 20 + (Math.abs(u) < 14 && i > 1 ? 14 : 0) + (this.host.world.touch(p.x, p.z, p.y, 5) ? 60 : 0);
        if (cost < low) [best, low] = [p, cost];
      }
      if (!best || low > 900) break;
      out.push(best);
      last = best;
      along = Math.abs(best.z - b.pos.z) + 95;
      off = roadPlace(best.x, best.z).u;
    }
    return out;
  }

  /** Steepest part between two places. */
  private climb(p: V3, q: V3): number {
    const n = 8;
    const step = Math.hypot(q.x - p.x, q.z - p.z) / n;
    let [top, y] = [0, this.floor(p.x, p.z)];
    for (let i = 1; i <= n; i += 1) {
      const h = this.floor(p.x + ((q.x - p.x) * i) / n, p.z + ((q.z - p.z) * i) / n);
      top = Math.max(top, Math.abs(h - y) / Math.max(1, step));
      y = h;
    }
    return top;
  }

  /* --------------------------------- Picture -------------------------------- */

  /** Lights, flames and cars as they stand in this frame. */
  public draw(dt: number, time: number, eye: V3, rig: CycleRig, root: THREE.Object3D, burn: number, alive: boolean): void {
    const { world, rays } = this.host;
    const { lights } = this;
    const lamps = world.shared.uLamps.value as number;
    const b = this.bike;
    world.town?.update(b.pos.x, b.pos.z, 1);
    this.streets.draw();
    lights.begin();
    if (alive) {
      root.updateMatrixWorld();
      const beam = this.a.copy(rig.beams[0] ?? this.b.set(0, 0.9, -0.9)).applyMatrix4(root.matrixWorld);
      this.c.set(0, -0.09, -1).normalize().applyQuaternion(root.quaternion);
      lights.add(beam, "#fff0d6", 36 + 118 * lamps, 78, eye, this.c, 0.84, 1, 3);
      const stop = this.b.copy(rig.stop).applyMatrix4(root.matrixWorld);
      lights.add(stop, "#ff2a14", (1.2 + 9 * b.braking) * (0.25 + lamps), 13, eye, undefined, -1, 1, 1.6);
      if (burn > 0.04) lights.add(this.b.set(0, 0.5, 1.8).applyMatrix4(root.matrixWorld), "#5aa8ff", 34 * burn * rand(0.85, 1.1), 20, eye, undefined, -1, 1, 2);
    }
    // The road works its own lamps out; everything that passes under them gets them here.
    if (lamps > 0.05) {
      world.lampsNear(b.pos.x, b.pos.z, (at) => lights.add(at, "#ffb469", 46 * lamps, 26, eye, DOWN, 0.3, 0, 1.2));
      world.town?.shine(eye, (at, color, power, reach) => lights.add(at, color, power * lamps, reach, eye));
    }
    this.streets.shine(lights, eye, lamps, time);
    this.fires.sort((p, q) => p.at.distanceToSquared(eye) - q.at.distanceToSquared(eye));
    let n = 0;
    for (const f of this.fires) {
      const k = Math.min(1, f.age * 2.2) * clamp((f.life - f.age) / 4, 0, 1);
      if (k <= 0) continue;
      lights.add(this.b.copy(f.at).setY(f.at.y + f.size * 1.1), "#ff8230", 60 * k * f.size * (0.82 + 0.18 * Math.sin(time * 17 + f.seed) + 0.12 * Math.sin(time * 41 + f.seed * 3)), 22 + f.size * 11, eye, undefined, -1, 1, 1.3);
      if (n >= MAX_FIRES || f.at.distanceTo(eye) > 420) continue;
      rays.firePos[n].set(f.at.x, f.at.y, f.at.z, f.size);
      // Whatever burns on the move leans its flames back.
      rays.fireHow[n].set(k, f.seed, 0.5 - clamp((f.on?.vel.x ?? 0) * 0.12, -2.4, 2.4), 0.25 - clamp((f.on?.vel.z ?? 0) * 0.12, -2.4, 2.4));
      n += 1;
    }
    rays.fires = n;
    lights.end(dt, eye);
    const gates = this.task?.gates ?? [];
    this.columns.count = Math.min(GATES, gates.length);
    gates.forEach((g, i) => i < GATES && this.columns.setMatrixAt(i, this.m.makeTranslation(g.x, g.y, g.z)));
    this.columns.instanceMatrix.needsUpdate = true;
    const near = this.streets.cars.reduce((d, c) => (c.mode === "hunt" ? Math.min(d, c.at.distanceTo(eye)) : d), 1e4);
    this.host.sfx.setSiren(alive ? clamp(1 - near / 240, 0, 1) : 0);
  }

  /* ----------------------------------- HUD ---------------------------------- */

  /** Speed, gears, map, heat and the running task, drawn like instruments behind one pane of glass. */
  public paint(g: CanvasRenderingContext2D, W: number, H: number, v: View): void {
    const mono = (size: number, weight = 700): string => `${weight} ${v.crazy ? Math.max(11, size) : size}px "JetBrains Mono", ui-monospace, Consolas, monospace`;
    const low = H < 520;
    g.save();
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineCap = "butt";
    this.dial(g, W, H, v, low, mono);
    this.chart(g, W, H, v, low, mono);
    this.orders(g, W, H, v, low, mono);
    g.restore();
  }

  private glass(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
    const s = g.createRadialGradient(x, y - r * 0.3, r * 0.1, x, y, r);
    s.addColorStop(0, "rgba(14,22,34,0.62)");
    s.addColorStop(0.85, "rgba(4,8,15,0.74)");
    s.addColorStop(1, "rgba(4,8,15,0.5)");
    g.fillStyle = s;
    g.beginPath();
    g.arc(x, y, r, 0, 6.2832);
    g.fill();
  }

  private dial(g: CanvasRenderingContext2D, W: number, H: number, v: View, low: boolean, mono: (size: number, weight?: number) => string): void {
    const tall = W < H;
    const r = v.pad ? (low ? 36 : 48) : v.small ? 46 : 68;
    // The corner belongs to the weapon keys, so the dial stands above them. On phones it sits between the stick and the road.
    const [x, y] = v.pad ? (tall ? [W - r - 14, 232] : [Math.min(228, W * 0.29), H * 0.57]) : [W - r - 28, H - (v.small ? 250 : 292)];
    const from = 2.36;
    const span = 4.71;
    const top = this.nitro * 3.6;
    const kmh = Math.round(this.bike.speed * 3.6);
    this.glass(g, x, y, r + 7);
    const arc = (rad: number, a: number, b: number, w: number, c: string): void => {
      g.strokeStyle = c;
      g.lineWidth = w;
      g.beginPath();
      g.arc(x, y, rad, from + span * a, from + span * b);
      g.stroke();
    };
    // Revs outside, with the red end; speed is the number; nitro runs below.
    arc(r - 2, 0, 1, 5, "rgba(255,255,255,0.13)");
    arc(r - 2, 0.86, 1, 5, "rgba(255,70,50,0.5)");
    const t = clamp(this.turns, 0, 1);
    arc(r - 2, 0, t, 5, t > 0.86 ? "#ff4632" : "#f4f8fb");
    g.strokeStyle = "rgba(255,255,255,0.5)";
    g.lineWidth = 1.2;
    g.beginPath();
    for (let i = 0; i <= 10; i += 1) {
      const a = from + (span * i) / 10;
      g.moveTo(x + Math.cos(a) * (r - 8), y + Math.sin(a) * (r - 8));
      g.lineTo(x + Math.cos(a) * (r - (i % 5 ? 12 : 16)), y + Math.sin(a) * (r - (i % 5 ? 12 : 16)));
    }
    g.stroke();
    const a = from + span * clamp(kmh / top, 0, 1);
    g.strokeStyle = "#ff5a3a";
    g.lineWidth = 2.4;
    g.beginPath();
    g.moveTo(x + Math.cos(a) * r * 0.62, y + Math.sin(a) * r * 0.62);
    g.lineTo(x + Math.cos(a) * (r - 7), y + Math.sin(a) * (r - 7));
    g.stroke();
    g.fillStyle = "#ffffff";
    g.font = mono(r * 0.46, 800);
    g.fillText(String(kmh), x, y - r * 0.04);
    g.font = mono(low || v.small ? 8 : 9.5);
    g.fillStyle = "rgba(255,255,255,0.72)";
    g.fillText("KM/H", x, y + r * 0.3);
    g.font = mono(r * 0.25, 800);
    g.fillStyle = "#ffd76a";
    g.fillText(this.bike.ahead < -0.5 ? "R" : kmh < 3 ? "N" : String(this.gear), x, y - r * 0.48);
    const wide = r * 0.86;
    g.fillStyle = "rgba(255,255,255,0.14)";
    g.fillRect(x - wide / 2, y + r * 0.62, wide, 5);
    g.fillStyle = v.burning ? "#ff8a2a" : v.nitro > 0.15 ? "#4ab4ff" : "#7a8794";
    g.fillRect(x - wide / 2, y + r * 0.62, wide * v.nitro, 5);
    if (this.leap > 4 && this.bike.air > 0.1) {
      g.font = mono(15, 800);
      g.fillStyle = "#7df9ff";
      g.fillText(`AIR ${Math.round(this.leap)} M`, x, y - r - 20);
    }
  }

  /** The map: heading up, with the road, everyone on it, hunters, gates and ramps. */
  private chart(g: CanvasRenderingContext2D, W: number, H: number, v: View, low: boolean, mono: (size: number, weight?: number) => string): void {
    const tall = W < H;
    // Kept narrow enough to stand beside the key hints and the missiles.
    const r = v.pad ? (low ? 36 : 48) : v.small ? 48 : W < 1380 ? 58 : 76;
    const [x, y] = v.pad ? [r + 14, low ? 146 : tall ? 200 : 170] : [r + (W < 1380 ? 14 : 26), H - r - 34];
    const reach = 230;
    const k = r / reach;
    const b = this.bike;
    const [s, c] = [Math.sin(b.yaw), Math.cos(b.yaw)];
    const at = (px: number, pz: number): [number, number] => {
      const [dx, dz] = [(px - b.pos.x) * k, (pz - b.pos.z) * k];
      return [x + dx * c - dz * s, y + dx * s + dz * c];
    };
    this.glass(g, x, y, r + 5);
    g.save();
    g.beginPath();
    g.arc(x, y, r, 0, 6.2832);
    g.clip();
    // The road as a ribbon, darker land beside it.
    g.lineJoin = "round";
    for (const [w, color] of [[DECK * 2 * k + 3, "rgba(255,255,255,0.2)"], [DECK * 2 * k, "#59636f"]] as const) {
      g.strokeStyle = color;
      g.lineWidth = w;
      g.beginPath();
      for (let i = -13; i <= 13; i += 1) {
        const p = this.road(this.a, b.pos.z + i * 20);
        g.lineTo(...at(p.x, p.z));
      }
      g.stroke();
    }
    const dot = (px: number, pz: number, rad: number, color: string, hold = false): void => {
      let [u, w] = at(px, pz);
      const d = Math.hypot(u - x, w - y);
      if (d > r - rad) {
        if (!hold) return;
        [u, w] = [x + ((u - x) / d) * (r - rad - 1), y + ((w - y) / d) * (r - rad - 1)];
      }
      g.fillStyle = color;
      g.beginPath();
      g.arc(u, w, rad, 0, 6.2832);
      g.fill();
    };
    for (const q of this.streets.cars) if (q.mode !== "hunt") dot(q.at.x, q.at.z, 1.8, q.fuse > 0 ? "#ff8a3a" : "#c7d2dc");
    for (const p of v.pickups) dot(p.x, p.z, 2.6, "#8dffa6", true);
    for (const p of v.buoys) dot(p.x, p.z, 3, "#ffc266", true);
    this.task?.gates.forEach((p, i) => dot(p.x, p.z, i ? 2.4 : 4, i ? "rgba(125,249,255,0.75)" : "#ffd76a", i === 0));
    const flash = (v.time * 4) % 1 < 0.5;
    for (const f of v.foes) dot(f.pos.x, f.pos.z, f.boss ? 5 : f.car ? 3.4 : 2.6, f.car ? (flash ? "#ff3a2c" : "#4a7dff") : "#ff5a4a", true);
    g.restore();
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.moveTo(x, y - 7);
    g.lineTo(x + 5, y + 5);
    g.lineTo(x, y + 2);
    g.lineTo(x - 5, y + 5);
    g.closePath();
    g.fill();
    g.strokeStyle = this.heat > 0.05 ? "rgba(255,110,80,0.85)" : "rgba(255,255,255,0.35)";
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(x, y, r + 2, 0, 6.2832);
    g.stroke();
    // Heat, right above the map.
    const stars = Math.ceil(this.heat - 0.02);
    const size = low || v.small ? 11 : W < 1380 ? 14 : 16;
    g.font = `800 ${size}px system-ui, sans-serif`;
    for (let i = 0; i < 5; i += 1) {
      g.fillStyle = i < stars ? (this.cool > 0 || flash ? "#ff5a3a" : "rgba(255,90,58,0.45)") : "rgba(255,255,255,0.22)";
      g.fillText("★", x + (i - 2) * size * 1.05, y - r - size * 0.9);
    }
    if (!low && !v.small) {
      g.font = mono(9);
      g.fillStyle = "rgba(255,255,255,0.6)";
      g.fillText("HEAT", x, y - r - size * 2.1);
    }
  }

  /** The task that is running, with its clock, and a sign at the next gate. */
  private orders(g: CanvasRenderingContext2D, W: number, H: number, v: View, low: boolean, mono: (size: number, weight?: number) => string): void {
    const t = this.task;
    if (!t) return;
    const gate = t.gates[0];
    if (gate) {
      const front = v.project(this.b.copy(gate).setY(gate.y + 4), this.c);
      const d = Math.round(this.bike.pos.distanceTo(gate));
      const x = front ? clamp(this.c.x, 40, W - 40) : this.c.x < W / 2 ? W - 40 : 40;
      const y = front ? clamp(this.c.y, H * 0.26, H * 0.62) : H * 0.45;
      g.strokeStyle = "rgba(2,6,14,0.8)";
      g.lineWidth = 3;
      g.font = mono(low ? 11 : 13, 800);
      const label = front && x > 40 && x < W - 40 ? `${d} M` : x < W / 2 ? `◀ ${d} M` : `${d} M ▶`;
      g.textAlign = x <= 40 ? "left" : x >= W - 40 ? "right" : "center";
      g.strokeText(label, x, y);
      g.fillStyle = "#ffd76a";
      g.fillText(label, x, y);
      g.textAlign = "center";
    }
    const tall = W < H;
    const hurry = t.left < 8 && (v.time * 3) % 1 < 0.5;
    const unit = { gates: "GATES", jump: "M", speed: "KM/H", shave: "TIMES", lose: "HUNTERS" }[t.kind];
    const clock = `${Math.floor(t.left / 60)}:${String(Math.floor(t.left % 60)).padStart(2, "0")}`;
    if (low) {
      // One quiet line above the horizon: every corner has a thumb or a number in it.
      g.font = mono(11, 800);
      const text = `${t.title}  ${t.done}/${t.need} ${unit}  `;
      const [a, b] = [g.measureText(text).width, g.measureText(clock).width];
      const x = (W - a - b) / 2;
      const y = 128;
      g.fillStyle = "rgba(4,8,15,0.6)";
      g.beginPath();
      g.roundRect(x - 10, y - 11, a + b + 20, 22, 5);
      g.fill();
      g.textAlign = "left";
      g.fillStyle = "#ffd76a";
      g.fillText(text, x, y);
      g.fillStyle = hurry ? "#ff5a4a" : "#ffffff";
      g.fillText(clock, x + a, y);
      g.fillStyle = "#ffd76a";
      g.fillRect(x - 10, y + 9, (a + b + 20) * clamp(t.done / t.need, 0, 1), 2);
      g.textAlign = "center";
      return;
    }
    const wide = v.small ? 178 : 236;
    const high = 54;
    const x = v.pad ? (tall ? 14 : W - wide - 14) : 26;
    const y = v.pad ? (tall ? 262 : 92) : 150;
    g.fillStyle = "rgba(4,8,15,0.66)";
    g.beginPath();
    g.roundRect(x, y, wide, high, 6);
    g.fill();
    g.textAlign = "left";
    g.font = mono(v.small ? 11 : 13, 800);
    g.fillStyle = "#ffd76a";
    g.fillText(t.title, x + 12, y + high * 0.32);
    g.textAlign = "right";
    g.fillStyle = hurry ? "#ff5a4a" : "#ffffff";
    g.fillText(clock, x + wide - 12, y + high * 0.32);
    g.font = mono(v.small ? 9 : 10.5);
    g.textAlign = "left";
    g.fillStyle = "rgba(255,255,255,0.85)";
    g.fillText(`${t.done} / ${t.need} ${unit}`, x + 12, y + high * 0.66);
    g.fillStyle = "rgba(255,255,255,0.16)";
    g.fillRect(x + 12, y + high - 8, wide - 24, 3);
    g.fillStyle = "#ffd76a";
    g.fillRect(x + 12, y + high - 8, (wide - 24) * clamp(t.done / t.need, 0, 1), 3);
    g.textAlign = "center";
  }

  /** Shots light up the street too. */
  public muzzle(at: V3): void {
    this.lights.blast(at, "#ffd08a", 26, 16, 0.06);
  }

  /** Nothing of the ride may be left when the player takes off again. */
  /** Work that can wait for a quiet moment. False when nothing is left. */
  public learn(): boolean {
    return this.wrecks.learn() || this.bits.learn();
  }

  /** One of everything the street is drawn with, so that its shaders can be made ready ahead of time. */
  public kit(): THREE.Group {
    const out = new THREE.Group();
    this.wrecks.pose(true);
    this.bits.pose(true);
    const town = this.host.world.town;
    const all = [this.columns, this.wrecks.mesh, this.bits.mesh, ...this.streets.group.children, ...(town?.group.children ?? [])] as THREE.Mesh[];
    const seen = new Set<THREE.Material>();
    for (const o of all) {
      const m = o.material as THREE.Material;
      if (!m || seen.has(m)) continue;
      const one = (o as THREE.InstancedMesh).isInstancedMesh ? new THREE.InstancedMesh(o.geometry, m, 1) : (o as THREE.Object3D as THREE.BatchedMesh).isBatchedMesh ? o : null;
      if (!one) continue;
      if (one !== o) seen.add(m);
      one.frustumCulled = false;
      one.visible = true;
      one.castShadow = o.castShadow;
      one.receiveShadow = o.receiveShadow;
      out.add(one);
    }
    if (town) out.add(town.sample());
    return out;
  }

  /** The pieces go back to where they belong once the kit has been drawn. */
  public unpack(): void {
    this.group.add(this.wrecks.mesh, this.bits.mesh);
    this.wrecks.pose(false);
    this.bits.pose(false);
  }

  /** On to another stretch of the road, in the same lane, with everybody around. Returns how far that was. */
  public shift(z: number): V3 {
    const b = this.bike;
    const from = b.pos.clone();
    const [vel, roll] = [b.speed, b.roll];
    const { k, u } = roadPlace(from.x, from.z);
    this.streets.shift(z - from.z);
    b.place(k, z, Math.cos(b.yaw) > 0 ? -1 : 1, clamp(u, -DECK + 2, DECK - 2), vel);
    b.roll = roll;
    this.wrecks.clear();
    this.bits.clear();
    this.fires.length = this.spouts.length = 0;
    this.lights.clear();
    this.columns.count = 0;
    if (this.task?.kind === "gates") this.task = null;
    this.leap = 0;
    this.host.cut();
    return b.pos.clone().sub(from);
  }
  public leave(): void {
    this.clear();
    this.host.sfx.setEngine(null);
    this.host.sfx.setSiren(0);
    this.group.visible = false;
  }

  /** Middle of the road ahead, for the map. */
  public road(out: V3, z: number, u = 0): V3 {
    return roadPoint(this.streets.on, z, u, out);
  }

  /** A stretch of the road ahead for buoys and the like. */
  public ahead(far: number, u: number): V3 {
    const b = this.bike;
    const at = roadPlace(b.pos.x, b.pos.z);
    const way = Math.cos(b.yaw) > 0 ? -1 : 1;
    const p = roadPoint(at.k, b.pos.z + way * far, u, new V3());
    p.y = this.floor(p.x, p.z);
    return p;
  }

  /** Heading of the road where the bike is, the way it goes. */
  public get course(): number {
    const at = roadPlace(this.bike.pos.x, this.bike.pos.z);
    return Math.atan(roadSlope(at.k, this.bike.pos.z)) + (Math.cos(this.bike.yaw) > 0 ? 0 : Math.PI);
  }

  public dispose(): void {
    this.clear();
    this.streets.dispose();
    this.wrecks.dispose();
    this.bits.dispose();
    (this.bits.mesh.material as THREE.Material).dispose();
    this.columns.geometry.dispose();
    (this.columns.material as THREE.Material).dispose();
    this.columns.dispose();
  }
}
const DOWN = new V3(0, -1, 0);
