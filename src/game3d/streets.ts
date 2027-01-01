/**
 * The traffic of the ride. Every driver keeps a distance, changes lanes with the indicator on,
 * and watches the rider: they make room for someone coming up fast, sound the horn and swerve
 * when the bike is on their side, race off or pull over when shots fall, and clear the way for a
 * siren. A car that is hit loses its grip and slides, spins and strikes others until it stands.
 * Patrol cars drive by the same physics, but they hunt.
 */
import * as THREE from "three";
import { coachwork, models, PART, type Model } from "./cars";
import { detail } from "./detail";
import { shatter, type Shard } from "./fracture";
import type { Lights } from "./lights";
import type { Bump, Riding } from "./riding";
import { DECK, LANES, ROAD_Y, roadIndex, roadPlace, roadPoint, roadSlope, VERGE } from "./roads";

const V3 = THREE.Vector3;
type V3 = THREE.Vector3;
const MOST = detail.phone ? 13 : 26;
/** The kind of car the police drive, and how many of them there can be at once: those that hunt and those that block the road. */
export const PATROL = 4;
const FORCE = detail.phone ? 9 : 13;
const [BEHIND, AHEAD] = [-230, detail.phone ? 430 : 620];
const [INNER, MIDDLE, OUTER] = LANES;
const SHOULDER = DECK - 1.7;
/** Colours cars are really bought in. */
const PAINTS = ["#c9ccd0", "#e9e9e4", "#17191d", "#51565c", "#7d1b18", "#1d3a5e", "#8b8f94", "#2c4a3a", "#b98a2e", "#a8451c", "#23262c", "#dfe3e6"];

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const wrap = (v: number): number => Math.atan2(Math.sin(v), Math.cos(v));
const rand = (a: number, b: number): number => a + Math.random() * (b - a);

export interface Car {
  kind: number;
  mode: "drive" | "loose" | "rest" | "hunt";
  /** Along the road and across it, and the way it goes. */
  z: number;
  u: number;
  way: 1 | -1;
  v: number;
  want: number;
  lane: number;
  /** Where it is, its attitude, and how it moves. */
  at: V3;
  yaw: number;
  pitch: number;
  roll: number;
  vel: V3;
  spin: number;
  tip: number;
  paint: THREE.Color;
  brake: number;
  /** -1 left, 1 right, 2 both. */
  blink: number;
  hp: number;
  /** How bold the one at the wheel is, 0 to 1. */
  nerve: number;
  panic: number;
  aside: number;
  /** Seconds until it may do each of these again. */
  horn: number;
  pass: number;
  yielded: number;
  signal: number;
  waited: number;
  /** Burning: seconds until the tank goes up. */
  fuse: number;
  /** Side a hunter takes, and what it does when stuck. */
  bias: number;
  stuck: number;
  back: number;
  lost: number;
  hitT: number;
}

export interface StreetEvents {
  horn(c: Car, long: boolean): void;
  close(gap: number): void;
  crash(at: V3, hard: number): void;
  /** The tank has gone up: whoever listens throws the pieces. */
  wreck(c: Car): void;
}

const SHADE_V = `attribute vec4 aCar; varying vec2 vP; varying vec4 vC;
void main(){ vP = position.xz; vC = aCar; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0); }`;
/** The shade under a car, the two pools of its headlamps, and the red its brakes leave on the road. */
const SHADE_F = `varying vec2 vP; varying vec4 vC; uniform float uLamps;
void main(){
  vec2 q = abs(vP) - vC.xy * vec2(0.86, 0.92); float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
  float shade = (1.0 - smoothstep(-0.25, 0.75, d)) * 0.8;
  vec3 c = vec3(0.0); float f = -vP.y - vC.y;
  if (f > 0.0) for (int i = 0; i < 2; i++) { float x = vP.x - (i == 0 ? -0.55 : 0.55); float w = 0.35 + f * 0.13; c += vec3(1.0, 0.86, 0.62) * exp(-x * x / (w * w)) * smoothstep(0.0, 3.0, f) * exp(-f * 0.095) * 0.2; }
  float b = vP.y - vC.y; c += vec3(1.0, 0.05, 0.02) * smoothstep(-1.3, 0.9, b) * smoothstep(7.0 - vC.y, 2.0, b) * exp(-vP.x * vP.x * 0.5 - max(b, 0.0) * 0.8) * (0.05 + 0.5 * vC.z);
  gl_FragColor = vec4(c * uLamps * vC.w, shade * vC.w);
}`;

export class Streets {
  public readonly group = new THREE.Group();
  public readonly cars: Car[] = [];
  /** Paint of the cars, and the same again for what is left of them: one material for two kinds of drawing would change shaders all the time. */
  public readonly coat: THREE.Material;
  public readonly scrap: THREE.Material;
  private readonly kinds: Model[];
  private readonly rows: THREE.InstancedMesh[];
  private readonly shades: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler(0, 0, 0, "YXZ");
  private readonly one = new V3(1, 1, 1);
  private readonly p = new V3();
  private readonly d = new V3();
  private road = 2;
  private bikeU = 0;
  private bikeZ = 0;
  private bikeV = 0;
  /** How many drivers are out. */
  public much = 1;
  /** Riders wait on the grid: nobody comes from behind, and nobody is close. */
  public grid = false;
  /** How fast patrol cars get. */
  public top = 86;
  /** Whoever else throws a shade on the road: place, direction, half width and length, brake. */
  public readonly extras: Array<{ at: V3; yaw: number; w: number; l: number; brake: number }> = [];

  constructor(
    private readonly bike: Riding,
    private readonly floor: (x: number, z: number) => number,
    private readonly wall: (x: number, z: number, y: number, r: number) => Bump | null,
    private readonly tell: StreetEvents,
    shared: Record<string, THREE.IUniform>,
  ) {
    this.kinds = models();
    this.coat = coachwork(shared.uNoise, shared.uTime, shared.uRain, shared.uLamps);
    this.scrap = coachwork(shared.uNoise, shared.uTime, shared.uRain, shared.uLamps);
    this.rows = this.kinds.map((k, i) => {
      const n = i === PATROL ? FORCE : MOST;
      const geo = k.geo.clone();
      geo.setAttribute("aPaint", new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute("aLive", new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage));
      const o = new THREE.InstancedMesh(geo, this.coat, n);
      o.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      o.count = 0;
      o.frustumCulled = false;
      // Under each car lies a soft shade anyway.
      o.castShadow = !detail.phone;
      o.receiveShadow = true;
      this.group.add(o);
      return o;
    });
    const quad = new THREE.PlaneGeometry(9, 40).rotateX(-Math.PI / 2).translate(0, 0, -13);
    quad.setAttribute("aCar", new THREE.InstancedBufferAttribute(new Float32Array((MOST + FORCE + 8) * 4), 4).setUsage(THREE.DynamicDrawUsage));
    this.shades = new THREE.InstancedMesh(quad, new THREE.ShaderMaterial({
      uniforms: { uLamps: shared.uLamps }, vertexShader: SHADE_V, fragmentShader: SHADE_F, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }), MOST + FORCE + 8);
    this.shades.count = 0;
    this.shades.frustumCulled = false;
    this.shades.renderOrder = 1;
    this.group.add(this.shades);
  }

  public get models(): number {
    return this.kinds.length;
  }

  /** One kind of car, cut to pieces once and for all. */
  public shards(i: number): Shard[] {
    const n = detail.phone ? [9, 9, 10, 12, 9] : [20, 20, 22, 26, 20];
    return shatter(this.kinds[i].geo, n[i], 41 + i * 7, PART.torn);
  }

  public size(c: Car): Model {
    return this.kinds[c.kind];
  }

  public matrix(c: Car): THREE.Matrix4 {
    return this.m.compose(c.at, this.q.setFromEuler(this.e.set(c.pitch, c.yaw, c.roll)), this.one);
  }

  public clear(): void {
    this.cars.length = this.extras.length = 0;
    this.grid = false;
    for (const o of this.rows) o.count = 0;
    this.shades.count = 0;
  }

  private make(kind: number, way: 1 | -1, z: number, u: number, v: number): Car {
    const c: Car = {
      kind, mode: "drive", z, u, way, v, want: v, lane: u, at: new V3(), yaw: 0, pitch: 0, roll: 0, vel: new V3(), spin: 0, tip: 0,
      paint: new THREE.Color(kind === PATROL ? "#0b0c0f" : PAINTS[Math.floor(Math.random() * PAINTS.length)]), brake: 0, blink: 0, hp: 26 + this.kinds[kind].mass * 9, nerve: Math.random(),
      panic: 0, aside: 0, horn: 0, pass: 0, yielded: 0, signal: 0, waited: 0, fuse: 0, bias: rand(-1, 1), stuck: 0, back: 0, lost: 0, hitT: 0,
    };
    this.settle(c, 0);
    return c;
  }

  /** From its place on the road to its place in the world. */
  private settle(c: Car, du: number): void {
    roadPoint(this.road, c.z, c.u, c.at);
    const s = roadSlope(this.road, c.z);
    const was = c.yaw;
    c.yaw = Math.atan(s) + (c.way > 0 ? Math.PI : 0) + c.way * Math.atan(du / Math.max(c.v, 4));
    c.spin = wrap(c.yaw - was);
    c.vel.set(-Math.sin(c.yaw) * c.v, 0, -Math.cos(c.yaw) * c.v);
  }

  private free(z: number, u: number, room: number): boolean {
    return this.cars.every((c) => Math.abs(c.u - u) > 2.6 || Math.abs(c.z - z) > room + this.kinds[c.kind].l);
  }

  /** Brings another driver onto the road, out of sight unless the road is still empty. */
  private join(first: boolean): void {
    const go = Math.cos(this.bike.yaw) > 0 ? -1 : 1;
    const n = Math.random();
    const kind = n < 0.42 ? 0 : n < 0.74 ? 1 : n < 0.9 ? 2 : 3;
    const way = (Math.random() < 0.5 ? 1 : -1) as 1 | -1;
    const slow = kind > 1 ? 0.8 : 1;
    const want = rand(17, 29) * slow;
    // Lorries keep to the right, those in a hurry to the left.
    const n2 = Math.random();
    const u = -way * (kind > 1 ? (n2 < 0.7 ? OUTER : MIDDLE) : n2 < 0.3 ? INNER : n2 < 0.66 ? MIDDLE : OUTER);
    // Whoever is slower than the bike is met ahead, whoever is faster comes from behind.
    if (this.grid && !first && way === go) return;
    const far = first ? rand(this.grid ? 170 : BEHIND, AHEAD) : way === go && want > this.bikeV + 2 ? BEHIND + rand(0, 30) : AHEAD - rand(0, 60);
    if (first && Math.abs(far) < 26) return;
    const z = this.bikeZ + far * go;
    if (!this.free(z, u, 16)) return;
    const c = this.make(kind, way, z, u, want * rand(0.85, 1));
    c.want = want * (Math.abs(u) > MIDDLE ? 0.92 : Math.abs(u) < MIDDLE ? 1.12 : 1);
    this.cars.push(c);
  }

  /** A hunter turns up on the road, behind the rider or far ahead. */
  public hunter(): Car | null {
    const go = Math.cos(this.bike.yaw) > 0 ? -1 : 1;
    const from = Math.random() < 0.72 ? -rand(120, 190) : rand(330, 420);
    const z = this.bikeZ + from * go;
    const way = (from < 0 ? go : -go) as 1 | -1;
    const u = LANES[Math.floor(Math.random() * 3)] * -way;
    if (!this.free(z, u, 9)) return null;
    const c = this.make(PATROL, way, z, u, Math.max(24, this.bikeV * 0.9));
    c.mode = "hunt";
    c.hp = 1e9;
    this.cars.push(c);
    return c;
  }

  /** Patrol cars across the road, with two lanes left open. */
  public block(far: number): boolean {
    const go = Math.cos(this.bike.yaw) > 0 ? -1 : 1;
    const z = this.bikeZ + far * go;
    const row = [...LANES.map((l) => -l).reverse(), ...LANES];
    const gap = Math.floor(rand(0, 5));
    for (const [i, u] of row.entries()) {
      if (i === gap || i === gap + 1) continue;
      for (const c of [...this.cars]) if (c.mode !== "hunt" && Math.abs(c.u - u) < 3 && Math.abs(c.z - z) < 14) this.remove(c);
      const c = this.make(PATROL, go as 1 | -1, z + rand(-1.5, 1.5), u, 0);
      c.yaw += (Math.PI / 2 + rand(-0.25, 0.25)) * (i % 2 ? 1 : -1);
      c.mode = "rest";
      c.blink = 2;
      c.hp = 70;
      this.cars.push(c);
    }
    return true;
  }

  public remove(c: Car): void {
    const i = this.cars.indexOf(c);
    if (i >= 0) this.cars.splice(i, 1);
  }

  /** Moves everyone by one step. */
  public update(dt: number): void {
    const b = this.bike;
    const at = roadPlace(b.pos.x, b.pos.z);
    if (at.k !== this.road) {
      this.road = at.k;
      for (const c of [...this.cars]) if (c.mode !== "hunt") this.remove(c);
    }
    this.bikeU = at.u;
    this.bikeZ = b.pos.z;
    this.bikeV = b.speed;
    const go = Math.cos(b.yaw) > 0 ? -1 : 1;
    let n = 0;
    for (let i = this.cars.length - 1; i >= 0; i -= 1) {
      const c = this.cars[i];
      if (c.mode === "hunt") continue;
      const d = (c.z - this.bikeZ) * go;
      if (d < BEHIND - 40 || d > AHEAD + 60) this.cars.splice(i, 1);
      else n += 1;
    }
    const full = Math.round(MOST * this.much);
    if (n < full * 0.6 && this.cars.length < 3) for (let i = 0; i < full * 2 && this.cars.length < full; i += 1) this.join(true);
    else if (n < full && Math.random() < dt * 5) this.join(false);
    for (const c of [...this.cars]) {
      for (const k of ["horn", "pass", "yielded", "panic", "aside", "hitT"] as const) c[k] = Math.max(0, c[k] - dt);
      if (c.mode === "drive") this.drive(c, dt);
      else if (c.mode === "hunt") this.hunt(c, dt);
      else this.slide(c, dt);
      if (c.fuse > 0 && (c.fuse -= dt) <= 0) this.burst(c);
    }
  }

  /* -------------------------------- Drivers ------------------------------- */

  /** Room to whatever is ahead in a lane, and how fast that moves away along the road. */
  private leader(c: Car, lane: number): { gap: number; v: number } {
    let [gap, v] = [1e4, 0];
    const me = this.kinds[c.kind];
    for (const o of this.cars) {
      if (o === c) continue;
      const k = this.kinds[o.kind];
      const wide = o.mode === "drive" ? k.w : Math.max(k.w, k.l * 0.8);
      if (Math.abs(o.u - lane) > wide + me.w + 0.3) continue;
      const d = (o.z - c.z) * c.way - me.l - k.l;
      if (d < -me.l || d >= gap) continue;
      gap = d;
      v = o.mode === "drive" ? o.v * o.way * c.way : o.vel.z * c.way;
    }
    if (this.bike.lift < 1.6 && Math.abs(this.bikeU - lane) < me.w + 0.5) {
      const d = (this.bikeZ - c.z) * c.way - me.l - 1.2;
      if (d > -1 && d < gap) [gap, v] = [d, this.bike.vel.z * c.way];
    }
    return { gap, v };
  }

  private clearTo(c: Car, lane: number): boolean {
    const me = this.kinds[c.kind];
    for (const o of this.cars) {
      if (o === c || Math.abs(o.u - lane) > 2.6) continue;
      const d = (o.z - c.z) * c.way;
      const k = this.kinds[o.kind];
      const closing = o.mode === "drive" && o.way === c.way ? o.v - c.v : 0;
      if (d > -(me.l + k.l + 3 + Math.max(0, closing) * 2) && d < me.l + k.l + 5 + Math.max(0, -closing) * 2) return false;
    }
    const d = (this.bikeZ - c.z) * c.way;
    return !(Math.abs(this.bikeU - lane) < 2 && d > -8 - Math.max(0, this.bike.vel.z * c.way - c.v) * 1.1 && d < 7);
  }

  private drive(c: Car, dt: number): void {
    const me = this.kinds[c.kind];
    const b = this.bike;
    let want = c.want * (c.panic > 0 ? 1.7 : 1) * (c.aside > 0 ? 0 : 1);
    let hard = 3.4;
    const [d, side] = [(this.bikeZ - c.z) * c.way, Math.abs(this.bikeU - c.u)];
    const along = b.vel.z * c.way;
    const at = Math.abs(c.lane);
    const other = -c.way * (at < (INNER + MIDDLE) / 2 || at > (MIDDLE + OUTER) / 2 ? MIDDLE : c.nerve > 0.5 ? INNER : OUTER);

    // Someone comes up fast from behind: make room.
    if (d < 0 && d > -(14 + (along - c.v) * 1.5) && along - c.v > 5 && side < 2.1 && c.yielded <= 0 && c.aside <= 0) {
      c.yielded = 4;
      if (c.nerve < 0.78 && this.clearTo(c, other)) c.lane = other;
      else if (c.nerve > 0.6 && c.horn <= 0) {
        c.horn = 5;
        this.tell.horn(c, false);
      }
    }
    // Someone comes at it on the wrong side: brake, horn, and away from them.
    if (d > 0 && d < 46 + (c.v - along) * 1.1 && along < -3 && side < 2.3 && b.lift < 2) {
      want = Math.min(want, 3);
      hard = 9;
      if (c.horn <= 0) {
        c.horn = 3.2;
        this.tell.horn(c, true);
        const away = Math.sign(c.u - this.bikeU) || -c.way;
        c.lane = clamp(c.u + away * 2.9, -SHOULDER, SHOULDER);
        if (c.lane * -c.way < 1.4) c.lane = -c.way * SHOULDER;
        c.yielded = 3;
      }
    }
    if (Math.abs(d) < me.l + 1.4 && side - me.w < 1.35 && side > me.w * 0.6 && Math.abs(along - c.v) > 13 && c.pass <= 0 && b.lift < 1) {
      c.pass = 4;
      this.tell.close(Math.max(0.1, side - me.w - 0.35));
      if (c.nerve > 0.35 && c.horn <= 0) {
        c.horn = 4;
        this.tell.horn(c, false);
      }
      // It gives a start.
      if (c.nerve < 0.5) c.brake = 1;
    }
    for (const o of this.cars) if (o.mode === "hunt" && c.aside <= 0) {
      const back = (o.z - c.z) * c.way;
      if (back < 0 && back > -75) {
        want *= 0.62;
        if (Math.abs(c.lane) < OUTER - 1 && c.yielded <= 0 && this.clearTo(c, -c.way * OUTER)) c.lane = -c.way * OUTER;
      }
    }
    if (c.aside > 0) {
      c.lane = -c.way * SHOULDER;
      if (Math.abs(c.u) < SHOULDER - 1.2) want = Math.min(c.want, 9);
    } else if (Math.abs(c.lane) > OUTER + 1 && c.yielded <= 0) c.lane = -c.way * OUTER;

    // The usual art of following: gap, speed, and how fast the gap closes.
    const lead = this.leader(c, c.u);
    if (Math.abs(c.lane - c.u) > 0.6) {
      const next = this.leader(c, c.lane);
      if (next.gap < lead.gap) Object.assign(lead, next);
    }
    const wish = 4 + Math.max(0, c.v * 1.25 + (c.v * (c.v - lead.v)) / (2 * Math.sqrt(2.6 * 4)));
    let a = 2.6 * (1 - (c.v / Math.max(1, want)) ** 4 - (lead.gap < 900 ? (wish / Math.max(0.6, lead.gap)) ** 2 : 0));
    if (want < 1) a = -4;
    a = clamp(a, c.v > want + 1 && hard > 4 ? -hard : -8.5, c.panic > 0 ? 6 : 3);
    c.v = Math.max(0, c.v + a * dt);
    c.brake += ((a < -1.1 || c.v < 0.4 ? 1 : 0) - c.brake) * Math.min(1, dt * 10);
    c.pitch += (clamp(-a * 0.006, -0.02, 0.045) * -1 - c.pitch) * Math.min(1, dt * 5);

    // Stuck behind someone slow: out with the indicator, and past them.
    if (lead.gap < 34 && lead.v < c.want * 0.78 && c.signal <= 0 && c.yielded <= 0 && Math.abs(c.lane - c.u) < 0.4 && c.aside <= 0) {
      if (this.clearTo(c, other) && this.leader(c, other).gap > lead.gap + 14) c.signal = 1.6;
      else if (c.v < 0.5) {
        c.waited += dt;
        if (c.waited > 2.4 && c.horn <= 0 && c.nerve > 0.3) {
          c.horn = rand(3, 7);
          this.tell.horn(c, false);
        }
        if (c.waited > 4 && this.clearTo(c, -c.way * SHOULDER)) {
          c.lane = -c.way * SHOULDER;
          c.yielded = 5;
          c.waited = 0;
        }
      }
    } else if (c.v > 2) c.waited = 0;
    if (c.signal > 0) {
      c.signal -= dt;
      if (c.signal <= 0.9 && c.lane !== other && c.signal + dt > 0.9 && this.clearTo(c, other)) c.lane = other;
    }
    // To the right of someone heading for -z is +u.
    const off = (c.lane - c.u) * -c.way;
    c.blink = c.aside > 0 && c.v < 6 ? 2 : c.signal > 0 && Math.abs(c.lane - c.u) < 0.4 ? Math.sign((other - c.u) * -c.way) : Math.abs(off) > 0.5 ? Math.sign(off) : 0;

    const quick = c.horn > 2 && hard > 4 ? 5.5 : 2.6;
    const du = clamp((c.lane - c.u) * 1.3, -quick, quick) * clamp(c.v / 7, 0, 1);
    c.u += du * dt;
    const s = roadSlope(this.road, c.z);
    c.z += (c.way * c.v * dt) / Math.hypot(1, s);
    c.roll += (clamp(du * c.way * 0.012, -0.04, 0.04) - c.roll) * Math.min(1, dt * 5);
    this.settle(c, du);
  }

  /** Shots or a blast: some race away, some stop at the side with their hazard lights on. */
  public alarm(at: V3, reach: number): void {
    for (const c of this.cars) {
      if (c.mode !== "drive" || c.panic > 0 || c.aside > 0 || Math.hypot(c.at.x - at.x, c.at.z - at.z) > reach) continue;
      if (c.nerve > 0.42) c.panic = rand(5, 9);
      else c.aside = rand(9, 15);
    }
  }

  /* -------------------------------- Crashes ------------------------------- */

  /** The bike has run into a car: how hard, and out of the car towards the bike. */
  public hit(c: Car, nx: number, nz: number, hard: number, mass = 0.42): void {
    const me = this.kinds[c.kind];
    const push = (hard * mass) / me.mass;
    if (hard > 7) this.loosen(c);
    if (c.mode !== "drive") {
      c.vel.x -= nx * push;
      c.vel.z -= nz * push;
      // A blow beside the middle turns it.
      const [rx, rz] = [this.bike.pos.x - c.at.x, this.bike.pos.z - c.at.z];
      c.spin += clamp(((rz * -nx - rx * -nz) * push) / (me.l * 1.2), -3.2, 3.2);
    }
    c.hitT = 1;
    this.hurt(c, Math.max(0, hard - 9) * 1.5);
  }

  /** A patrol car has had enough: it slides to a halt and burns. */
  public finish(c: Car): void {
    if (c.mode !== "hunt") return;
    c.mode = "loose";
    c.hp = 0;
    c.fuse = rand(0.9, 2);
    c.spin = rand(-3, 3);
    c.vel.y = 2.5;
  }

  /** Damage. A car in a bad way burns first, then its tank goes up. */
  public hurt(c: Car, dmg: number): void {
    if (c.mode === "hunt") return;
    c.hp -= dmg;
    if (c.hp < -30) this.burst(c);
    else if (c.hp <= 0 && c.fuse <= 0) {
      c.fuse = rand(1.6, 3.4);
      this.loosen(c);
    }
  }

  private burst(c: Car): void {
    if (!this.cars.includes(c)) return;
    this.remove(c);
    this.tell.wreck(c);
  }

  private loosen(c: Car): void {
    if (c.mode === "hunt" || c.mode === "loose") return;
    c.mode = "loose";
    c.blink = 0;
    c.spin = 0;
  }

  /** A blast throws cars about. Returns how many it caught. */
  public blast(at: V3, reach: number, dmg: number): number {
    let n = 0;
    for (const c of [...this.cars]) {
      const d = this.d.subVectors(c.at, at);
      const far = d.length() - 1.6;
      if (far > reach) continue;
      n += 1;
      const k = 1 - Math.max(0, far) / reach;
      const push = (22 * k) / Math.sqrt(this.kinds[c.kind].mass);
      d.setY(0).normalize();
      if (c.mode !== "hunt") {
        this.loosen(c);
        c.vel.addScaledVector(d, push);
        c.vel.y += push * 0.5;
        c.spin += rand(-2.6, 2.6) * k;
        c.tip += rand(-1.6, 1.6) * k;
      }
      this.hurt(c, dmg * k);
    }
    return n;
  }

  /** Without grip: it slides, spins and flies until friction has eaten it all up. */
  private slide(c: Car, dt: number): void {
    const v = c.vel;
    if (c.mode === "loose") {
      c.at.addScaledVector(v, dt);
      v.y -= 19 * dt;
      c.yaw += c.spin * dt;
      c.roll += c.tip * dt;
      const flat = Math.hypot(v.x, v.z);
      if (c.at.y <= ROAD_Y) {
        if (v.y < -4) this.tell.crash(c.at, -v.y);
        c.at.y = ROAD_Y;
        v.y = v.y < -3 ? -v.y * 0.22 : 0;
        c.tip *= Math.exp(-dt * 7);
        c.roll += (0 - c.roll) * Math.min(1, dt * 6);
        c.pitch += (0 - c.pitch) * Math.min(1, dt * 6);
        // Wheels roll forwards more easily than they are dragged sideways.
        const [fx, fz] = [-Math.sin(c.yaw), -Math.cos(c.yaw)];
        const ahead = v.x * fx + v.z * fz;
        const side = Math.sqrt(Math.max(0, flat * flat - ahead * ahead));
        const slow = Math.max(0, flat - (5 + 6 * (side / Math.max(0.1, flat))) * dt) / Math.max(0.001, flat);
        v.x *= slow;
        v.z *= slow;
        c.spin *= Math.exp(-dt * (0.9 + 1.6 / (1 + flat * 0.12)));
      }
      const { u, s } = roadPlace(c.at.x, c.at.z);
      const over = Math.abs(u) - (DECK - 1.3);
      if (over > 0) {
        const l = 1 / Math.hypot(1, s);
        const [nx, nz] = [-Math.sign(u) * l, Math.sign(u) * s * l];
        c.at.x += nx * over;
        c.at.z += nz * over;
        const into = v.x * nx + v.z * nz;
        if (into < 0) {
          v.x -= nx * into * 1.35;
          v.z -= nz * into * 1.35;
          c.spin *= -0.5;
          if (into < -4) this.tell.crash(this.p.copy(c.at).add(this.d.set(-nx * 1.2, 0.6, -nz * 1.2)), -into);
        }
      }
      if (flat < 0.5 && Math.abs(c.spin) < 0.25 && c.at.y <= ROAD_Y + 0.01) {
        c.mode = "rest";
        c.blink = 2;
        c.roll = c.pitch = 0;
        v.set(0, 0, 0);
      }
      for (const o of this.cars) if (o !== c) this.meet(c, o);
    }
    c.z = c.at.z;
    c.u = roadPlace(c.at.x, c.at.z).u;
    c.v = Math.hypot(v.x, v.z);
    c.brake += ((c.v > 1 ? 1 : 0) - c.brake) * Math.min(1, dt * 8);
  }

  /** Two cars touch: they part, and share what speed they had. */
  private meet(c: Car, o: Car): void {
    const [a, b] = [this.kinds[c.kind], this.kinds[o.kind]];
    const [dx, dz] = [o.at.x - c.at.x, o.at.z - c.at.z];
    const d = Math.hypot(dx, dz);
    if (d > a.l + b.l || d < 0.01) return;
    // How far each reaches in that direction.
    const reach = (x: Car, k: Model): number => {
      const t = Math.abs((dx * -Math.sin(x.yaw) + dz * -Math.cos(x.yaw)) / d);
      return Math.min(k.l / Math.max(0.05, t), k.w / Math.max(0.05, Math.sqrt(1 - t * t)));
    };
    const deep = reach(c, a) + reach(o, b) - d;
    if (deep <= 0) return;
    const [nx, nz] = [dx / d, dz / d];
    const share = b.mass / (a.mass + b.mass);
    c.at.x -= nx * deep * share;
    c.at.z -= nz * deep * share;
    const into = (c.vel.x - o.vel.x) * nx + (c.vel.z - o.vel.z) * nz;
    if (into <= 0.5) return;
    if (into > 4 && o.mode !== "hunt") this.loosen(o);
    const J = (into * 1.25) / (1 / a.mass + 1 / b.mass);
    c.vel.x -= (nx * J) / a.mass;
    c.vel.z -= (nz * J) / a.mass;
    if (o.mode === "loose") {
      o.vel.x += (nx * J) / b.mass;
      o.vel.z += (nz * J) / b.mass;
      o.spin += rand(-1, 1) * Math.min(2.4, into * 0.12);
      o.at.x += nx * deep * (1 - share);
      o.at.z += nz * deep * (1 - share);
    }
    c.spin += rand(-1, 1) * Math.min(2, into * 0.1);
    if (into > 5) {
      this.tell.crash(this.p.set((c.at.x + o.at.x) / 2, c.at.y + 0.6, (c.at.z + o.at.z) / 2), into);
      this.hurt(c, into * 0.7);
      this.hurt(o, into * 0.7);
    }
  }

  /* -------------------------------- Hunters ------------------------------- */

  private hunt(c: Car, dt: number): void {
    const b = this.bike;
    const me = this.kinds[c.kind];
    const [dx, dz] = [b.pos.x - c.at.x, b.pos.z - c.at.z];
    const d = Math.hypot(dx, dz);
    const mine = roadPlace(c.at.x, c.at.z);
    const goal = this.p;
    const both = Math.abs(this.bikeU) < VERGE - 1 && Math.abs(mine.u) < VERGE && mine.k === this.road;
    const look = clamp(c.v * 0.6, 12, 36);
    const to = Math.sign(dz) || 1;
    if (both && Math.abs(dz) > look * 0.8) {
      let u = clamp(this.bikeU + c.bias * 3.2, -SHOULDER, SHOULDER);
      // Round whoever is in the way.
      for (const o of this.cars) {
        const far = (o.at.z - c.at.z) * to;
        if (o === c || far < 0 || far > look + 12 || Math.abs(o.u - u) > 2.5) continue;
        u = o.u + (u >= o.u ? 1 : -1) * 2.9;
        if (Math.abs(u) > SHOULDER + 0.4) u = o.u - Math.sign(u) * 2.9;
      }
      roadPoint(this.road, c.at.z + to * look, u, goal);
    } else goal.copy(b.pos).addScaledVector(b.vel, clamp(d / 60, 0.1, 0.8));
    let turn = wrap(Math.atan2(-(goal.x - c.at.x), -(goal.z - c.at.z)) - c.yaw);
    const facing = Math.cos(wrap(Math.atan2(-dx, -dz) - c.yaw));
    let want = clamp(b.speed + clamp((d - 9) * 0.42, -4, 24), 13, this.top);
    // Beside the bike it closes in and leans on it.
    if (d < 9 && c.v > 9) want = b.speed + (facing > 0 ? 3 : -5);
    want *= 1 - Math.min(0.72, Math.abs(turn) * 0.62);
    if (c.back > 0) {
      c.back -= dt;
      want = -7;
      turn = -turn;
    }
    const pull = want > c.v ? (c.v < 25 ? 15 : 10) : 17;
    c.v += clamp(want - c.v, -pull * dt, pull * dt);
    c.brake += ((want < c.v - 2 ? 1 : 0) - c.brake) * Math.min(1, dt * 9);
    const rate = clamp(Math.abs(c.v) / 7, 0, 1) * clamp(30 / Math.max(12, Math.abs(c.v)), 0.42, 1.7);
    const w = clamp(turn * 3, -rate, rate) * Math.sign(c.v || 1);
    c.yaw += w * dt;
    c.roll += (clamp(w * c.v * 0.0032, -0.07, 0.07) - c.roll) * Math.min(1, dt * 6);
    // It drifts a little wide in its turns.
    const [fx, fz] = [-Math.sin(c.yaw), -Math.cos(c.yaw)];
    const keep = Math.exp(-dt * 6);
    c.vel.x = fx * c.v + (c.vel.x - fx * c.v) * keep;
    c.vel.z = fz * c.v + (c.vel.z - fz * c.v) * keep;
    c.at.x += c.vel.x * dt;
    c.at.z += c.vel.z * dt;
    const f = this.floor(c.at.x + fx * 1.4, c.at.z + fz * 1.4);
    const r = this.floor(c.at.x - fx * 1.4, c.at.z - fz * 1.4);
    const y = (f + r) / 2;
    c.vel.y = c.at.y > y + 0.05 ? c.vel.y - 19 * dt : Math.max(-2, (y - c.at.y) / Math.max(dt, 0.001)) * 0.2;
    c.at.y = Math.max(y, c.at.y + c.vel.y * dt);
    c.pitch += (Math.atan2(f - r, 2.8) - c.pitch) * Math.min(1, dt * 9);
    const wall = this.wall(c.at.x, c.at.z, c.at.y, 1.0);
    if (wall) {
      c.at.x += wall.nx * wall.deep;
      c.at.z += wall.nz * wall.deep;
      const into = c.vel.x * wall.nx + c.vel.z * wall.nz;
      if (into < 0) {
        c.vel.x -= wall.nx * into * 1.2;
        c.vel.z -= wall.nz * into * 1.2;
        c.v = Math.max(0, c.v + into * 0.7);
        if (into < -6) this.tell.crash(c.at, -into);
      }
    }
    for (const o of this.cars) if (o !== c) {
      const was = c.vel.length();
      this.meet(c, o);
      if (c.vel.length() < was - 1) c.v *= clamp(c.vel.length() / Math.max(1, was), 0.55, 1);
      // Too much for it.
      if (was - c.vel.length() > 12) return this.finish(c);
    }
    c.stuck = Math.abs(c.v) < 3.5 && c.back <= 0 && d > 12 ? c.stuck + dt : 0;
    if (c.stuck > 1.6) {
      c.back = 1.3;
      c.stuck = 0;
      c.bias = -c.bias;
    }
    c.lost = d > 260 ? c.lost + dt : 0;
    c.z = c.at.z;
    c.u = mine.u;
    c.way = Math.cos(c.yaw) > 0 ? -1 : 1;
    void me;
  }

  /** Puts a hunter that fell far behind back on the road, just out of sight. */
  public rejoin(c: Car): void {
    const go = Math.cos(this.bike.yaw) > 0 ? -1 : 1;
    c.z = this.bikeZ - go * rand(130, 180);
    c.u = -go * LANES[Math.floor(Math.random() * 3)];
    c.way = go as 1 | -1;
    c.v = Math.max(20, this.bikeV);
    c.lost = c.stuck = c.back = 0;
    this.settle(c, 0);
    c.spin = 0;
  }

  /* ------------------------------ What it is hit by ------------------------------ */

  /** For the wheels of the bike: is there a car, and which way out? */
  public touch(x: number, z: number, y: number, r: number): Bump | null {
    for (const c of this.cars) {
      const [dx, dz] = [x - c.at.x, z - c.at.z];
      if (Math.abs(dx) > 8 || Math.abs(dz) > 8) continue;
      const k = this.kinds[c.kind];
      if (y > c.at.y + k.h * 0.74 || y < c.at.y - 2) continue;
      const [sy, cy] = [Math.sin(c.yaw), Math.cos(c.yaw)];
      const [along, side] = [-dx * sy - dz * cy, dx * cy - dz * sy];
      const [ia, is] = [k.l + r * 1.9 - Math.abs(along), k.w + r - Math.abs(side)];
      if (ia <= 0 || is <= 0) continue;
      const s = is < ia ? Math.sign(side) || 1 : Math.sign(along) || 1;
      const [nx, nz] = is < ia ? [cy * s, -sy * s] : [-sy * s, -cy * s];
      return { nx, nz, deep: Math.min(is, ia), kind: "car", vx: c.vel.x, vz: c.vel.z, what: c };
    }
    return null;
  }

  /* --------------------------------- Picture -------------------------------- */

  public draw(): void {
    const n = this.rows.map(() => 0);
    let shades = 0;
    const car = this.shades.geometry.getAttribute("aCar") as THREE.InstancedBufferAttribute;
    for (const c of this.cars) {
      const row = this.rows[c.kind];
      const i = n[c.kind]++;
      if (i >= row.instanceMatrix.count) continue;
      row.setMatrixAt(i, this.matrix(c));
      (row.geometry.getAttribute("aPaint") as THREE.InstancedBufferAttribute).setXYZ(i, c.paint.r, c.paint.g, c.paint.b);
      (row.geometry.getAttribute("aLive") as THREE.InstancedBufferAttribute).setXYZW(i, c.brake, c.blink === -1 || c.blink === 2 ? 1 : 0, c.blink > 0 ? 1 : 0, c.kind === PATROL ? 1 : 0);
      if (Math.abs(c.at.y - ROAD_Y) > 1.2 || Math.abs(c.u) > DECK || shades >= this.shades.instanceMatrix.count) continue;
      const k = this.kinds[c.kind];
      this.shades.setMatrixAt(shades, this.m.compose(this.p.set(c.at.x, ROAD_Y + 0.03, c.at.z), this.q.setFromEuler(this.e.set(0, c.yaw, 0)), this.one));
      car.setXYZW(shades++, k.w, k.l, c.brake, 1 - clamp((c.at.y - ROAD_Y) / 1.2, 0, 1));
    }
    this.rows.forEach((o, i) => {
      o.count = Math.min(n[i], o.instanceMatrix.count);
      o.instanceMatrix.needsUpdate = true;
      for (const a of ["aPaint", "aLive"]) o.geometry.getAttribute(a).needsUpdate = true;
    });
    for (const x of this.extras) {
      if (shades >= this.shades.instanceMatrix.count) break;
      const up = x.at.y - ROAD_Y;
      if (up > 1.2 || up < -0.5) continue;
      this.shades.setMatrixAt(shades, this.m.compose(this.p.set(x.at.x, ROAD_Y + 0.03, x.at.z), this.q.setFromEuler(this.e.set(0, x.yaw, 0)), this.one));
      car.setXYZW(shades++, x.w, x.l, x.brake, 1 - clamp(up / 1.2, 0, 1));
    }
    this.shades.count = shades;
    this.shades.instanceMatrix.needsUpdate = car.needsUpdate = true;
  }

  /** Headlamps, brake lights and sirens near the eye go to the moving lights. */
  public shine(to: Lights, eye: V3, lamps: number, time: number): void {
    for (const c of this.cars) {
      const far = c.at.distanceTo(eye);
      if (far > (c.kind === PATROL ? 220 : 130)) continue;
      const k = this.kinds[c.kind];
      const [fx, fz] = [-Math.sin(c.yaw), -Math.cos(c.yaw)];
      const put = (x: number, y: number, z: number): V3 => this.p.set(c.at.x + Math.cos(c.yaw) * x + fx * -z, c.at.y + y, c.at.z - Math.sin(c.yaw) * x + fz * -z);
      if (c.kind === PATROL) {
        const red = (time * 2.6) % 1 < 0.5;
        to.add(put(red ? -0.3 : 0.3, 1.9, 0.35), red ? "#ff1a12" : "#1c4dff", (time * 15) % 1 > 0.3 ? 26 : 4, 34, eye, undefined, -1, 1, 1.4);
      }
      if (lamps > 0.05) {
        to.add(put(0, k.head[1], k.head[2]), "#ffe6bd", 62 * lamps, 48, eye, this.d.set(fx, -0.07, fz).normalize(), 0.87, 1, 0.8);
        if (c.brake > 0.3 && far < 70) to.add(put(0, k.tail[1], k.tail[2] + 0.2), "#ff2412", 7 * lamps * c.brake, 12, eye, undefined, -1, 1, 0.7);
      }
    }
  }

  /** The road the traffic runs on. */
  public get on(): number {
    return this.road;
  }

  public start(x: number): void {
    this.clear();
    this.road = roadIndex(x);
  }

  public dispose(): void {
    for (const o of [...this.rows, this.shades]) {
      o.geometry.dispose();
      o.dispose();
    }
    (this.shades.material as THREE.Material).dispose();
    this.coat.dispose();
    this.scrap.dispose();
  }
}
