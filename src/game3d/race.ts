/**
 * One race: who is on the road, how the others ride, what the police do about it, and who has won.
 * The player's own bike belongs to the ride (tour.ts) and the engine; here it is only followed.
 */
import * as THREE from "three";
import type { Sfx, SfxName } from "../game/audio";
import { SHIP_JETS } from "../game/vector";
import { enter, loadCareer, metres, RACERS, saveCareer, trackOf, type Medal, type Placed, type Race as Plan, type Racer, type RaceHud, type RaceResult, type Skill, type Split, type Track } from "../race/career";
import { CLOCK } from "../race/clock";
import type { Banner } from "./course";
import { stand } from "./cycle";
import { detail } from "./detail";
import { PUFF, type Particles } from "./effects";
import { vesselOf, type Vessel } from "./fleet";
import type { Craft, Hangar } from "./models";
import type { Bump } from "./riding";
import { LANES, roadBend, roadPlace, roadPoint, roadSlope, ROAD_Y } from "./roads";
import { PATROL, type Car } from "./streets";
import type { Tour } from "./tour";

const V3 = THREE.Vector3;
type V3 = THREE.Vector3;
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const rand = (a: number, b: number): number => a + Math.random() * (b - a);

/** Seconds before the lights, and until they are out. */
const SHOW = 2.1;
const COUNT = 3;
/** How much faster or slower rivals are on the three settings, and how much of every bend the bike takes by itself. */
const EASE = [-0.055, 0, 0.045] as const;
export const ASSIST = [1, 0.75, 0.5] as const;
/** Shares of the bike's own speed a time trial, or a flight from the police, has to be ridden at for each medal. */
const TIMES = { clock: [0.98, 0.9, 0.8], run: [0.95, 0.84, 0] } as const;
/** Checkpoint race: seconds on top of the first stretch, and the share of all the time given that is enough for each medal. */
const SPARE = 5;
const RUSH = [0.86, 0.93, 1] as const;
/** Metres between two checkpoints, about, and seconds a split is shown. */
const STRETCH = 1000;
const FRESH = 3;
/** Seconds lost by getting away from the line: a steady ride is behind by as much at every checkpoint. */
const GETAWAY = 2.5;
const COLORS = ["#ff6a4a", "#5ab4ff", "#8dffa6", "#ffd76a", "#e3b8ff"];

/** What the game does for a race. */
export interface RaceHost {
  scene: THREE.Scene;
  hangar: Hangar;
  tour: Tour;
  fx: Particles;
  sfx: Sfx;
  banner(title: string, sub: string, color: string, life: number): void;
  float(text: string, color: string, size: number, at?: V3): void;
  sound(name: SfxName, at: V3, pitch: number): void;
  shake(k: number): void;
  /** Nitro into the tank, 1 fills it. */
  fuel(n: number): void;
  /** A push forwards at the start. */
  kick(speed: number): void;
}

/** One of the others. They live in the road's own terms: how far along it, and how far beside its middle. */
interface Rival {
  who: Racer;
  craft: Craft;
  vessel: Vessel;
  color: string;
  z: number;
  u: number;
  v: number;
  du: number;
  /** Shoved aside, and dying away. */
  shove: number;
  lane: number;
  laneT: number;
  y: number;
  vy: number;
  yaw: number;
  roll: number;
  pitch: number;
  pos: V3;
  vel: V3;
  front: number;
  rear: number;
  brake: number;
  /** Each has better and worse days. */
  form: number;
  boost: number;
  boostT: number;
  /** Seconds of riding unsteadily, and of lying on the road. */
  shaken: number;
  down: number;
  lie: number;
  /** Was it behind the player in the last step? Somebody who passes is heard. */
  behind: boolean;
  time: number | null;
  out: boolean;
  gate: number;
  /** When it came past each checkpoint. */
  splits: number[];
}

const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, "YXZ");

export class Race {
  public readonly track: Track;
  public readonly way: 1 | -1;
  public readonly length: number;
  public stage: RaceHud["stage"] = "load";
  /** Seconds in this stage, and of the race. */
  public t = 0;
  public time = 0;
  public rivals: Rival[] = [];
  /** Slow motion: how much there is, and whether it runs. */
  public focus = 0.5;
  public focused = false;
  /** Turn of the camera round the bike, for the start and the end. */
  public view = Math.PI * 0.86;
  public result: RaceResult | null = null;
  public place = 1;
  /** Seconds the player has been riding the wrong way, and far from the road. */
  public lost = 0;
  public away = 0;
  public caught = 0;
  private gates: number[] = [];
  private passed = 0;
  /** The player at the checkpoints, the best ride so far, and how long ago the last one was. */
  private splits: Split[] = [];
  private readonly old: readonly number[];
  private readonly record: number;
  private to = "";
  private splitT = 99;
  /** Checkpoint race: seconds left, what the last one gave, and all there is to get. */
  private left = 0;
  private more = 0;
  private readonly purse: number;
  private style = 0;
  private near = 0;
  private jump = 0;
  private top = 0;
  private downs = 0;
  private policeT: number;
  private blockT = 9;
  private hint = "";
  private hintT = 0;
  private draftT = 0;
  private gasAt = -9;
  private gasOn = false;
  private cut = false;
  private readonly knots: Vessel["knots"];

  constructor(private readonly host: RaceHost, public readonly plan: Plan, private readonly skill: Skill, private readonly mine: Vessel) {
    this.knots = mine.knots;
    this.track = trackOf(plan.track);
    this.way = this.track.to > this.track.from ? 1 : -1;
    this.length = metres(this.track);
    const { tour } = host;
    const many = detail.phone ? Math.min(3, plan.rivals.length) : plan.rivals.length;
    const field = plan.rivals.slice(0, many).map((id) => RACERS[id]);
    const stretches = plan.kind === "knockout" ? field.length : clamp(Math.round(this.length / STRETCH), 3, 7);
    this.gates = Array.from({ length: stretches }, (_, i) => (i + 1) / stretches);
    const saved = loadCareer();
    this.record = saved.best[plan.id] ?? 0;
    this.old = this.record && saved.splits[plan.id]?.length === stretches ? saved.splits[plan.id] : [];
    this.left = this.stretch + SPARE;
    this.purse = this.stretch * stretches + SPARE;
    // The player starts from the last row, and everybody has somebody to overtake.
    const spot = (i: number): [z: number, u: number] => [this.track.from - this.way * (6 + Math.floor(i / 2) * 8 + (i % 2) * 3), -this.way * LANES[i % 2 ? 2 : 1]];
    field.forEach((who, i) => this.rivals.push(this.make(who, ...spot(i), i)));
    const [z, u] = spot(field.length);
    tour.begin(mine, this.track.road, z, this.way, u, 0, plan.traffic * (detail.phone ? 0.85 : 1));
    tour.streets.grid = true;
    tour.streets.top = mine.knots.full * (0.99 + plan.police * 0.015);
    tour.others = (x, zz, y, r) => this.touch(x, zz, y, r);
    const last: Banner = plan.kind === "run" ? "garage" : "finish";
    tour.course.lay(this.track.road, this.way, this.track.from, this.track.to, [
      [this.track.from, "start"],
      ...this.gates.slice(0, -1).map((g) => [this.track.from + this.way * g * this.length, plan.kind === "knockout" ? "gate" : "check"] as const),
      [this.track.to, last],
    ]);
    this.policeT = plan.kind === "run" ? 1.5 : 11;
    this.pose(0);
    this.ranks();
    this.tick();
  }

  /** Checkpoint race: the seconds every stretch is worth. */
  private get stretch(): number {
    return (this.length / this.gates.length) / (this.knots.full * (this.plan.pace + EASE[this.skill]));
  }

  /** What the clock on the screen reads, for every picture. */
  private tick(): void {
    CLOCK.time = this.time;
    CLOCK.left = this.plan.kind === "rush" ? Math.max(0, this.left) : null;
  }

  private make(who: Racer, z: number, u: number, i: number): Rival {
    const craft = this.host.hangar.player(who.bike, who.paint);
    this.host.scene.add(craft.root);
    for (const f of craft.flames) f.visible = false;
    const extras = craft.boat!.extras;
    extras.visible = true;
    extras.scale.setScalar(1);
    return {
      who, craft, vessel: vesselOf(SHIP_JETS[who.bike].id)!, color: COLORS[i % COLORS.length], z, u, v: 0, du: 0, shove: 0, lane: u, laneT: 0, y: ROAD_Y, vy: 0, yaw: 0, roll: 0, pitch: 0, pos: new V3(), vel: new V3(),
      front: 0, rear: 0, brake: 0, form: 1.02 - i * 0.012, boost: 0, boostT: rand(5, 12), shaken: 0, down: 0, lie: 0, behind: false, time: null, out: false, gate: 0, splits: [],
    };
  }

  /** Everything stands: lights on. */
  public ready(): void {
    if (this.stage !== "load") return;
    this.stage = "count";
    this.t = 0;
  }

  /** Metres from the start line along the road. */
  private far(z: number): number {
    return (z - this.track.from) * this.way;
  }
  public get done(): number {
    return this.far(this.host.tour.bike.pos.z);
  }

  public get riding(): boolean {
    return this.stage === "go";
  }
  /** The bike rides on by itself once the race is over. */
  public get free(): boolean {
    return this.stage === "over";
  }

  /** How fast time runs. */
  public get pace(): number {
    return this.focused ? 0.45 : 1;
  }

  public toggleFocus(on = !this.focused): void {
    if (on === this.focused || (on && (this.stage !== "go" || this.focus < 0.12))) return;
    this.focused = on;
    this.host.sfx.play(on ? "focusIn" : "focusOut");
  }

  /** The gas was opened or closed. */
  public gas(on: boolean): void {
    if (on && !this.gasOn) this.gasAt = this.t;
    this.gasOn = on;
  }

  /* ---------------------------------- One step --------------------------------- */

  public update(dt: number, alive: boolean): void {
    this.t += dt;
    const { host } = this;
    const { tour } = host;
    if (this.stage === "count") {
      const before = Math.ceil(SHOW + COUNT - (this.t - dt));
      const now = Math.ceil(SHOW + COUNT - this.t);
      if (now !== before && now >= 1 && now <= COUNT) host.sfx.play("beep", 1);
      const k = clamp(this.t / (SHOW + 0.9), 0, 1);
      this.view = Math.PI * 0.86 * (1 - k * k * (3 - 2 * k));
      if (this.t >= SHOW + COUNT) this.launch();
    }
    if (this.stage === "go") {
      this.time += dt;
      this.splitT += dt;
      this.count(dt);
      this.follow(dt, alive);
    }
    if (this.stage === "over") this.view += (0.5 * Math.sin(this.t * 0.16) - this.view) * Math.min(1, dt * 0.8);
    if (this.stage !== "load") for (const r of this.rivals) this.ride(r, dt);
    this.pose(dt);
    if (this.stage === "go") {
      this.ranks();
      this.police(dt, alive);
      this.pass(dt);
      this.judge();
    }
    this.tick();
    // Patrol cars that are out of it do not hold anybody.
    if (this.stage === "over") tour.heat = Math.max(0, tour.heat - dt * 0.5);
  }

  private launch(): void {
    const { host } = this;
    this.stage = "go";
    const early = this.t - this.gasAt;
    this.t = this.time = 0;
    this.view = 0;
    host.sfx.play("go");
    host.tour.streets.grid = false;
    host.tour.wanted = this.plan.police > 0;
    if (this.plan.kind === "run") host.tour.heat = this.plan.police;
    // Full throttle just before the lights go out.
    if (this.gasOn && early > 0.03 && early < 0.55) {
      host.kick(13);
      host.fuel(0.25);
      this.applaud("PERFECT START", 100);
    }
  }

  /** Checkpoint race: the time that is left runs out, and is heard doing so. */
  private count(dt: number): void {
    if (this.plan.kind !== "rush") return;
    const before = Math.ceil(this.left);
    this.left -= dt;
    const now = Math.ceil(this.left);
    if (now !== before && now >= 1 && now <= 6) this.host.sfx.play("beep", now <= 3 ? 1.5 : 1.2);
  }

  /** Has somebody come past a checkpoint? */
  private pass(dt: number): void {
    const many = this.gates.length;
    const line = (i: number): number => this.gates[i] * this.length;
    /** The moment itself, between the last picture and this one. */
    const when = (far: number, i: number, v: number): number => this.time - clamp((far - line(i)) / Math.max(v, 1), 0, dt);
    for (const r of this.rivals) while (!r.out && r.splits.length < many && this.far(r.z) >= line(r.splits.length)) r.splits.push(when(this.far(r.z), r.splits.length, r.v));
    const i = this.splits.length;
    if (i >= many || this.done < line(i)) return;
    const time = when(this.done, i, this.host.tour.bike.speed);
    const [gap, to] = this.compare(i, time);
    this.splits.push({ time, gap });
    this.to = to;
    if (i === many - 1) return;
    this.splitT = 0;
    this.more = 0;
    if (this.plan.kind === "rush") {
      this.more = this.stretch;
      this.left += this.stretch;
    }
    if (this.plan.kind !== "knockout") this.host.sfx.play("gate", gap !== null && gap > 0 ? 0.9 : 1.15);
  }

  /** Against others it is the best of them that counts; alone it is the best ride so far, and before there is one, gold. */
  private compare(i: number, time: number): [gap: number | null, to: string] {
    const on = this.rivals.filter((r) => !r.out);
    if (on.length) {
      const lead = on.filter((r) => r.splits.length > i).sort((p, q) => p.splits[i] - q.splits[i])[0];
      if (lead) return [time - lead.splits[i], lead.who.name];
      // Nobody has been here yet: how long the next one will still need.
      const next = on.reduce((p, q) => (this.far(q.z) > this.far(p.z) ? q : p));
      return [-(this.done - this.far(next.z)) / Math.max(next.v, 15), next.who.name];
    }
    if (this.old.length) return [time - this.old[i], "your best"];
    const gold = this.limit(1);
    return gold ? [time - (GETAWAY + (gold - GETAWAY) * this.gates[i]), "gold"] : [null, ""];
  }

  /** What the player does, and what it is worth. */
  private follow(dt: number, alive: boolean): void {
    const { tour } = this.host;
    const b = tour.bike;
    this.top = Math.max(this.top, b.speed);
    if (this.focused && (this.focus = Math.max(0, this.focus - (dt / this.pace) * 0.24)) <= 0) this.toggleFocus(false);
    const at = roadPlace(b.pos.x, b.pos.z);
    const back = Math.cos(b.yaw) * this.way > 0.25 && b.speed > 4;
    this.lost = alive && back ? this.lost + dt : 0;
    // Far away is lost at once. Beside the road there is a little longer to ride back, or to get out of a ditch.
    const wide = Math.abs(at.u);
    const off = wide > 60 || at.k !== this.track.road ? 1 : wide > 26 ? 0.5 : wide > 17 && b.speed < 6 ? 0.8 : 0;
    this.away = alive && off ? this.away + dt * off : 0;
    if (this.lost > 1.2) this.say("WRONG WAY");
    else if (this.away > 1) this.say("BACK TO THE ROAD");
    // Close behind somebody the air is thin.
    let draft = false;
    if (alive && b.speed > 30) for (const r of this.rivals) {
      const gap = this.far(r.z) - this.done;
      if (!r.out && r.down <= 0 && gap > 3.5 && gap < 24 && Math.abs(r.u - at.u) < 1.5) draft = true;
    }
    this.draftT = draft ? Math.min(1, this.draftT + dt * 2) : Math.max(0, this.draftT - dt * 3);
    if (this.draftT > 0.6) {
      this.host.fuel(dt * 0.13);
      this.say("SLIPSTREAM");
    }
    if ((this.hintT -= dt) <= 0) this.hint = "";
  }

  /** How much faster the slipstream makes the bike. */
  public get draft(): number {
    return 1 + this.draftT * 0.07;
  }

  private say(text: string): void {
    this.hint = text;
    this.hintT = 0.35;
  }

  /** Points for style. They fill the tank and the slow motion as well. */
  public applaud(text: string, points: number, color = "#ffd76a"): void {
    if (this.stage !== "go") return;
    this.style += points;
    this.focus = Math.min(1, this.focus + points / 900);
    this.host.float(`${text}  +${points}`, color, 17);
  }

  public cheer(what: "near" | "jump" | "smash" | "wreck", much: number): void {
    if (this.stage !== "go") return;
    if (what === "near") {
      this.near += 1;
      this.host.fuel(0.09);
      this.applaud(much > 1 ? `NEAR MISS ×${much}` : "NEAR MISS", 20 * Math.min(6, much), "#8dffa6");
    } else if (what === "jump") {
      this.jump = Math.max(this.jump, much);
      this.host.fuel(Math.min(0.3, much / 110));
      this.applaud(`JUMP ${much} M`, Math.round(much / 2) * 5, "#7df9ff");
    } else if (what === "wreck") {
      this.host.fuel(0.35);
      this.applaud("POLICE CAR OUT", 200, "#ff9a5c");
    } else this.style += 2;
  }

  /** The player has come off the bike. */
  public fall(): void {
    this.downs += 1;
    this.toggleFocus(false);
  }

  /* ---------------------------------- The others --------------------------------- */

  /** Room in a lane ahead of a rider, and how fast what fills it moves along. */
  private room(r: Rival, lane: number): [gap: number, v: number] {
    const { tour } = this.host;
    let [gap, v] = [300, 300];
    for (const c of tour.streets.cars) {
      const k = tour.streets.size(c);
      const wide = c.mode === "rest" || c.mode === "loose" ? Math.max(k.w, k.l * 0.85) : k.w;
      if (Math.abs(c.u - lane) > wide + 0.9 && Math.abs(c.lane - lane) > wide + 0.9) continue;
      const d = (c.at.z - r.z) * this.way - k.l;
      if (d < -k.l * 2 - 2) continue;
      const run = c.vel.z * this.way;
      const free = run < -2 ? d * 0.4 : d;
      if (free < gap) [gap, v] = [free, Math.max(0, run)];
    }
    for (const o of this.rivals) {
      if (o === r || o.out || Math.abs(o.u - lane) > 1.1) continue;
      const d = (o.z - r.z) * this.way - 1.6;
      if (d > -2 && d < 26 && d < gap) [gap, v] = [d, o.v];
    }
    const b = tour.bike;
    const { u } = roadPlace(b.pos.x, b.pos.z);
    if (Math.abs(u - lane) < 1.1) {
      const d = (b.pos.z - r.z) * this.way - 1.6;
      if (d > -2 && d < 26 && d < gap) [gap, v] = [d, Math.max(0, b.vel.z * this.way)];
    }
    return [gap, v];
  }

  /** Is there anybody next to this rider, on that side of the road? */
  private beside(r: Rival, side: number): boolean {
    const there = (z: number, u: number): boolean => Math.abs(z - r.z) < 3.4 && (u - r.u) * side > 0 && Math.abs(u - r.u) < 1.9;
    const { pos } = this.host.tour.bike;
    return there(pos.z, roadPlace(pos.x, pos.z).u) || this.rivals.some((o) => o !== r && !o.out && there(o.z, o.u));
  }

  private ride(r: Rival, dt: number): void {
    const { tour } = this.host;
    const { streets } = tour;
    const go = this.stage !== "count";
    const s = roadSlope(this.track.road, r.z);
    r.shaken = Math.max(0, r.shaken - dt);
    r.shove *= Math.exp(-dt * 4);
    if (r.down > 0) {
      // On the road: it slides, lies for a moment, and gets up.
      r.down -= dt;
      r.v = Math.max(0, r.v - 17 * dt);
      r.du *= Math.exp(-dt * 2);
      r.lie = clamp(r.down > 0.5 ? r.lie + dt * 5 : r.down * 2, 0, 1);
      if (r.v > 4 && Math.random() < dt * 40) this.sparks(r.pos, r.vel, 2);
    } else {
      r.lie = 0;
      let want = 0;
      let hard = false;
      if (go) {
        const full = this.knots.full * (this.plan.pace + EASE[this.skill]) * r.form;
        // Nobody rides away for good, and nobody is left behind for good.
        const gap = this.far(r.z) - this.done;
        const rubber = this.stage === "over" ? 1 : clamp(1 - (gap / 600) * 0.2, this.skill === 2 ? 0.9 : 0.84, this.skill === 0 ? 1.08 : 1.13);
        if ((r.boostT -= dt) <= 0) {
          r.boost = rand(1.4, 2.8);
          r.boostT = rand(7, 15);
        }
        r.boost = Math.max(0, r.boost - dt);
        want = full * rubber * (r.boost > 0 ? 1.16 : 1) * (r.shaken > 0 ? 0.72 : 1);
        if (r.time !== null || r.out) want = Math.min(want, r.out ? 16 : this.knots.cruise * 0.8);
        // The bends ahead, at the speed the tyres hold.
        let sharp = 0;
        for (const d of [0.25, 0.7, 1.2]) sharp = Math.max(sharp, Math.abs(roadBend(this.track.road, r.z + this.way * r.v * d, this.way)));
        want = Math.min(want, Math.sqrt(30 / Math.max(sharp, 1e-4)));
        if ((r.laneT -= dt) <= 0) {
          r.laneT = 0.22;
          let best = -1e9;
          for (const l of [...LANES, -LANES[0]]) {
            const lane = -this.way * l;
            const [room] = this.room(r, lane);
            const worth = Math.min(room, 190) - Math.abs(lane - r.u) * 3.2 - (l < 0 ? 100 - 70 * r.who.nerve : 0) - (lane === r.lane ? 0 : 7);
            if (worth > best) [best, r.lane] = [worth, lane];
          }
        }
        const half = Math.abs(r.lane - r.u) > 1.2 ? r.u + (r.lane - r.u) * 0.45 : r.u;
        const [room, v] = this.room(r, half);
        const safe = v + Math.sqrt(Math.max(0, room - 4) * 2 * (12 + 5 * r.who.nerve));
        hard = safe < r.v - 4;
        want = Math.min(want, safe);
      }
      const feel = r.vessel.wheels!;
      const top = this.knots.full;
      r.v = Math.max(0, r.v + clamp((want - r.v) * 1.6, hard ? -24 : -9, feel.pull[0] * 1.2 * clamp(1.15 - r.v / (top * 1.5), 0.22, 1) * (r.boost > 0 ? 1.4 : 1)) * dt);
      r.brake += ((hard || (want < r.v - 3) ? 1 : 0) - r.brake) * Math.min(1, dt * 12);
      const quick = (6.5 + 4.5 * r.who.nerve) * clamp(r.v / 16, 0, 1);
      let aim = clamp((r.lane - r.u) * 1.9, -quick, quick) + (r.shaken > 0 ? Math.sin(this.t * 11 + r.form * 90) * 1.6 : 0);
      // Never into somebody who rides beside.
      if (this.beside(r, Math.sign(aim))) aim = 0;
      r.du += (aim - r.du) * Math.min(1, dt * 7);
    }
    r.u = clamp(r.u + (r.du + r.shove) * dt, -13.2, 13.2);
    r.z += (this.way * r.v * dt) / Math.hypot(1, s);
    if (r.time === null && !r.out && this.stage === "go" && this.far(r.z) >= this.length && this.plan.kind !== "knockout") r.time = this.time;
    if (r.down > 0 || r.out) return;
    // Cars it did not get past.
    for (const c of streets.cars) {
      const k = streets.size(c);
      const [dx, dz] = [r.pos.x - c.at.x, r.pos.z - c.at.z];
      if (Math.abs(dz) > 7 || Math.abs(dx) > 7) continue;
      const [sy, cy] = [Math.sin(c.yaw), Math.cos(c.yaw)];
      const [along, side] = [-dx * sy - dz * cy, dx * cy - dz * sy];
      const [ia, is] = [k.l + 0.7 - Math.abs(along), k.w + 0.3 - Math.abs(side)];
      if (ia <= 0 || is <= 0) continue;
      const hard = Math.abs(r.v - c.vel.z * this.way);
      const out = Math.sign(r.u - c.u) || 1;
      r.u += out * Math.min(is, 1) * 0.6;
      r.shove = out * 4;
      if (r.shaken > 0.9) continue;
      r.shaken = 1.4;
      this.host.sound("crash", r.pos, 1.1);
      this.sparks(r.pos, r.vel, 10);
      if (is > 0.45 && hard > 26) this.drop(r, hard);
      else r.v = Math.max(8, r.v * 0.62);
    }
  }

  /** Somebody falls. */
  private drop(r: Rival, hard: number): void {
    r.down = 2.1;
    r.shaken = 3.2;
    r.v *= 0.72;
    this.host.sound("crash", r.pos, clamp(1.2 - hard / 70, 0.7, 1.1));
    this.sparks(r.pos, r.vel, 22);
  }

  private sparks(at: V3, vel: V3, n: number): void {
    for (let i = 0; i < n; i += 1) this.host.fx.add(PUFF.spark, at.x, at.y + 0.3, at.z, vel.x * 0.6 + rand(-5, 5), rand(1, 6), vel.z * 0.6 + rand(-5, 5), rand(0.25, 0.6), rand(0.05, 0.1), Math.random() < 0.5 ? "#ffd76a" : "#ff8a3a");
  }

  /** From their places on the road to the picture. */
  private pose(dt: number): void {
    const { tour } = this.host;
    const eye = tour.bike.pos;
    tour.streets.extras.length = 0;
    for (const r of this.rivals) {
      const s = roadSlope(this.track.road, r.z);
      roadPoint(this.track.road, r.z, r.u, r.pos);
      const floor = tour.floor(r.pos.x, r.pos.z);
      // Up a ramp at once, down again only as fast as things fall.
      if (floor >= r.y - 0.03 + Math.min(0, r.vy * dt)) {
        r.vy = dt > 0 ? clamp((floor - r.y) / dt, 0, 14) : 0;
        r.y = floor;
      } else {
        r.vy -= 19 * dt;
        r.y = Math.max(floor, r.y + r.vy * dt);
      }
      r.pos.y = r.y;
      r.yaw = Math.atan(s) + (this.way > 0 ? Math.PI : 0) + this.way * Math.atan((r.du + r.shove * 0.3) / Math.max(r.v, 7));
      r.vel.set(-Math.sin(r.yaw) * r.v, r.vy, -Math.cos(r.yaw) * r.v);
      const bend = roadBend(this.track.road, r.z, this.way);
      // To the right of a rider is -u · way, and a lean to the right is below 0.
      const pull = bend * r.v * r.v + clamp((r.lane - r.u) * 0.9 - r.du * 0.35, -4, 4) * this.way * clamp(r.v / 20, 0, 1) * 1.6;
      const lean = clamp(Math.atan(pull / 24), -0.95, 0.95);
      r.roll += ((r.lie > 0 ? 1.42 * r.lie * (Math.sign(r.shove || 1) * -this.way || 1) : lean) - r.roll) * Math.min(1, dt * (r.lie > 0 ? 12 : 7));
      r.pitch += (clamp(r.vy * 0.03, -0.3, 0.3) - r.pitch) * Math.min(1, dt * 8);
      const { wheel } = r.vessel.wheels!;
      r.front = (r.front + (r.v / wheel) * dt) % (Math.PI * 200);
      r.rear = (r.rear + (r.v / wheel) * dt) % (Math.PI * 200);
      const { root, cycle } = r.craft;
      const d = r.pos.distanceTo(eye);
      root.visible = d < (detail.phone ? 240 : 420) && !(r.out && r.v < 1);
      if (!root.visible) continue;
      root.quaternion.setFromEuler(_e.set(r.pitch, r.yaw, r.roll));
      root.position.copy(r.pos);
      if (r.lie > 0.5) root.position.y += 0.16;
      else root.position.y += stand(r.vessel.id, r.pos, _q.copy(root.quaternion), tour.floor, r.y > floor + 0.05);
      tour.streets.extras.push({ at: r.pos, yaw: r.yaw, w: 0.34, l: 1.05, brake: r.brake });
      if (!cycle || (d > 130 && dt > 0)) continue;
      const press = 0.22 + Math.abs(r.roll) * 0.12;
      Object.assign(cycle.ride, { front: r.front, rear: r.rear, whirl: r.v / wheel, dive: press + r.brake * 0.3, squat: press + 0.03 - r.brake * 0.15, bar: clamp(-r.roll * 0.12, -0.3, 0.3), brake: r.brake });
      cycle.live(dt, { steer: clamp(-r.roll * 1.1, -1, 1), speed: clamp(r.v / r.vessel.knots.nitro, 0, 1), burn: r.boost > 0 ? 1 : 0, air: 0, slam: 0, vy: r.vy, pitch: r.pitch, roll: r.roll, time: this.t + r.form * 40 });
    }
    // Somebody comes past: that is heard.
    for (const r of this.rivals) {
      const behind = this.far(r.z) < this.done;
      if (behind !== r.behind && this.stage === "go" && this.t > 3 && r.pos.distanceTo(eye) < 30) this.host.sound("flyby", r.pos, 1.5 + r.form * 0.2);
      r.behind = behind;
    }
  }

  /** For the wheels of the player's bike: is somebody there? */
  private touch(x: number, z: number, y: number, r: number): Bump | null {
    for (const o of this.rivals) {
      if (o.out) continue;
      const [dx, dz] = [x - o.pos.x, z - o.pos.z];
      if (Math.abs(dx) > 3 || Math.abs(dz) > 3 || Math.abs(y - o.pos.y) > 1.3) continue;
      const [sy, cy] = [Math.sin(o.yaw), Math.cos(o.yaw)];
      const [along, side] = [-dx * sy - dz * cy, dx * cy - dz * sy];
      const [ia, is] = [1.5 + r - Math.abs(along), 0.26 + r - Math.abs(side)];
      if (ia <= 0 || is <= 0) continue;
      const k = is < ia ? Math.sign(side) || 1 : Math.sign(along) || 1;
      const [nx, nz] = is < ia ? [cy * k, -sy * k] : [-sy * k, -cy * k];
      return { nx, nz, deep: Math.min(is, ia), kind: "bike", vx: o.vel.x, vz: o.vel.z, what: o };
    }
    return null;
  }

  /** The player has touched somebody, out of them towards the player. */
  public rub(what: unknown, nx: number, hard: number): void {
    const r = what as Rival;
    if (r.down > 0) return;
    // What turns in slowly is heavy, and wins such an argument.
    const heft = clamp(5 / this.mine.wheels!.flick, 0.85, 1.4);
    r.shove = clamp(r.shove - Math.sign(nx) * Math.min(7, 1.5 + hard * 0.55) * heft, -9, 9);
    if (hard > 2.5 && r.shaken <= 0) {
      r.shaken = clamp(hard / 9, 0.3, 1.4);
      this.host.sfx.play("hit", 1.1);
      this.sparks(r.pos, r.vel, 6);
    }
    if (hard * heft > 10.5) {
      this.drop(r, hard);
      this.host.fuel(0.3);
      this.applaud(`${r.who.name.toUpperCase()} IS DOWN`, 150, "#ff9a5c");
    }
  }

  /* ----------------------------------- Police ---------------------------------- */

  private police(dt: number, alive: boolean): void {
    const { tour } = this.host;
    if (this.plan.police <= 0) return;
    const { streets, bike } = tour;
    if ((this.policeT -= dt) <= 0) {
      this.policeT = 2.2;
      if (tour.heat <= 0.01) {
        tour.heat = this.plan.police;
        this.host.banner("POLICE", "Don't let them stop you", "#7db4ff", 2.2);
        this.host.sfx.play("alarm");
      }
      const out = streets.cars.filter((c) => c.mode === "hunt").length;
      if (out < Math.min(detail.phone ? 2 : 4, Math.ceil(tour.heat))) streets.hunter();
    }
    if (tour.heat > 0) tour.heat = clamp(tour.heat + dt * 0.008, 0, 5);
    streets.top = this.knots.full * (0.97 + 0.03 * tour.heat);
    for (const c of streets.cars) if (c.mode === "hunt" && c.lost > 1.6) streets.rejoin(c);
    if (tour.heat >= 2.6 && (this.blockT -= dt) <= 0) {
      this.blockT = rand(21, 30);
      const left = this.length - this.done;
      if (left > 750 && streets.block(detail.phone ? 380 : 470)) {
        this.host.banner("ROAD BLOCK", "Find the gap", "#ff7a5a", 2.2);
        this.host.sfx.play("klaxon");
      }
    }
    // Standing still with a patrol car beside is the end of it.
    const close = streets.cars.some((c) => c.mode === "hunt" && c.at.distanceTo(bike.pos) < 11);
    this.caught = clamp(this.caught + (alive && close && bike.speed < 7 && this.time > 5 ? dt / (3.2 - this.skill * 0.4) : -dt * 0.6), 0, 1);
    if (this.caught >= 1) this.finish("caught");
  }

  /** The player has run into a patrol car. */
  public ram(c: Car, hard: number): void {
    const { tour } = this.host;
    if (c.kind !== PATROL) return;
    tour.warm(0.1);
    if (hard > 15) tour.streets.finish(c);
  }

  /* ---------------------------------- Who wins --------------------------------- */

  private ranks(): void {
    this.place = 1 + this.rivals.filter((r) => !r.out && (r.time !== null || this.far(r.z) > this.done)).length;
  }

  private judge(): void {
    const { kind } = this.plan;
    if (kind === "knockout") {
      const gate = this.gates[this.passed];
      const line = gate * this.length;
      const on = this.rivals.filter((r) => !r.out);
      const behind = on.filter((r) => this.far(r.z) < line);
      const late = this.done < line;
      if (behind.length + (late ? 1 : 0) > 1) return;
      this.passed += 1;
      if (late) return this.finish("out");
      const last = behind[0];
      if (last) {
        last.out = true;
        last.gate = this.passed;
        this.host.sfx.play("gate");
        if (on.length > 1) this.host.banner(`${last.who.name.toUpperCase()} IS OUT`, `${on.length} riders left`, "#ffd52e", 2);
      }
      if (on.length <= 1) this.finish("");
      return;
    }
    if (this.done >= this.length) return this.finish("");
    if (kind === "rush" && this.left <= 0) return this.finish("time");
    if (kind === "clock" && this.time > this.limit(3) + 20) return this.finish("time");
    const first = Math.min(...this.rivals.map((r) => r.time ?? Infinity));
    if (this.time > first + 45) this.finish("time");
  }

  /** The time for a medal. */
  private limit(m: Medal): number {
    if (this.plan.kind === "rush") return this.purse * RUSH[m - 1];
    const share = TIMES[this.plan.kind === "run" ? "run" : "clock"][m - 1];
    return share ? this.length / (this.knots.full * (share + EASE[this.skill])) : 0;
  }

  private finish(why: RaceResult["why"]): void {
    const { host, plan } = this;
    const { kind } = plan;
    this.toggleFocus(false);
    this.cut = why !== "";
    const time = this.time;
    const won = why === "";
    const place = why === "out" ? 1 + this.rivals.filter((r) => !r.out).length : this.place;
    let medal: Medal | 0 = 0;
    if (kind === "clock" || kind === "run" || kind === "rush") {
      if (won) medal = time <= this.limit(1) ? 1 : time <= this.limit(2) ? 2 : kind !== "clock" || time <= this.limit(3) ? 3 : 0;
    } else if (kind === "duel") medal = won && place === 1 ? 1 : 0;
    else if (why !== "time" && place <= 3) medal = place as Medal;
    // A short field has no third prize for the last one.
    if (medal && (kind === "sprint" || kind === "knockout") && place > this.rivals.length) medal = 0;
    // Those still on the road come in as fast as they have been so far.
    const list: Placed[] = this.rivals.map((r) => ({ name: r.who.name, bike: SHIP_JETS[r.who.bike].name, me: false, out: r.out, time: r.out ? null : (r.time ?? time + Math.max(0.1, (this.length - this.far(r.z)) / Math.max(20, this.far(r.z) / Math.max(1, time)))) }));
    list.push({ name: "You", bike: SHIP_JETS.find((j) => j.id === this.mine.id)?.name ?? "", me: true, out: why !== "", time: why ? null : time });
    list.sort((p, q) => (p.out ? 1e6 : p.time!) - (q.out ? 1e6 : q.time!));
    if (kind === "knockout") {
      // Those still riding, then the ones knocked out, last one first, with the player in between.
      const order = [...this.rivals].sort((p, q) => Number(p.out) - Number(q.out) || (p.out ? q.gate - p.gate : this.far(q.z) - this.far(p.z))).map((r) => r.who.name);
      order.splice(place - 1, 0, "You");
      list.sort((p, q) => order.indexOf(p.name) - order.indexOf(q.name));
      for (const p of list) if (!p.me) p.time = null;
    }
    const saved = enter(loadCareer(), plan, medal, time, this.style, this.splits.map((s) => s.time));
    saveCareer(saved.saved);
    this.result = {
      won: medal > 0, medal, place, of: this.rivals.length + 1, time, splits: this.splits, to: this.to, left: Math.max(0, this.left), why, list, style: this.style, near: this.near, jump: Math.round(this.jump), top: Math.round(this.top * 3.6), downs: this.downs,
      rep: saved.rep, record: saved.record, opens: saved.opens?.name ?? null,
    };
    this.stage = "over";
    this.t = 0;
    host.tour.wanted = false;
    host.tour.streets.cars.filter((c) => c.mode === "hunt").forEach((c) => host.tour.streets.remove(c));
    host.sfx.play(medal ? "levelUp" : "gameOver");
  }

  /* ----------------------------------- Picture ---------------------------------- */

  public get hud(): RaceHud {
    const all = [{ name: "You", me: true, d: this.done, time: null as number | null, out: this.cut }, ...this.rivals.map((r) => ({ name: r.who.name, me: false, d: this.far(r.z), time: r.time, out: r.out }))];
    all.sort((p, q) => Number(p.out) - Number(q.out) || (p.time ?? 1e6) - (q.time ?? 1e6) || q.d - p.d);
    const { kind } = this.plan;
    const timed = kind === "clock" || kind === "run" || kind === "rush";
    let medal: Medal | 0 = 0;
    let limit = 0;
    if (timed) for (const m of [1, 2, 3] as const) if (!medal && this.limit(m) > this.time) [medal, limit] = [m, this.limit(m)];
    if (kind !== "clock" && timed && !medal) medal = 3;
    const on = all.filter((p) => !p.out).length;
    const left = this.stage === "count" ? Math.ceil(SHOW + COUNT - this.t) : this.stage === "load" ? 9 : 0;
    return {
      id: this.plan.id, name: this.plan.name, kind, stage: this.stage, count: left,
      place: this.place, of: on, time: Math.round(this.time * 10) / 10, medal, limit: Math.max(0, Math.round((limit - this.time) * 10) / 10),
      along: all.filter((p) => !p.out).sort((p, q) => Number(q.me) - Number(p.me)).map((p) => Math.round(clamp(p.d / this.length, 0, 1) * 400) / 400),
      order: all.map((p) => ({ name: p.name, me: p.me, out: p.out, gap: Math.round((p.d - this.done) / 5) * 5 })),
      gates: this.gates.slice(0, -1), left: kind === "rush" ? Math.max(0, Math.round(this.left * 10) / 10) : null, more: this.more, splits: this.splits, to: this.to, fresh: this.stage === "go" && this.splitT < FRESH, best: this.record,
      focus: Math.round(this.focus * 25) / 25, focused: this.focused,
      nitro: 0, burning: false, jump: false, heat: Math.ceil(this.host.tour.heat - 0.02), caught: Math.round(this.caught * 25) / 25, hint: this.stage === "go" ? this.hint : "", result: this.result ?? undefined,
    };
  }

  /** Where the next line is, for the map. */
  public gate(out: V3): V3 | null {
    if (this.stage !== "go") return null;
    const next = this.gates.find((g) => g * this.length > this.done) ?? 1;
    return roadPoint(this.track.road, this.track.from + this.way * next * this.length, 0, out);
  }

  /** The others, for the map. */
  public get marks(): Array<{ pos: V3; color: string }> {
    return this.rivals.filter((r) => !r.out);
  }

  /** Names over the others, smaller the further away they are. */
  public paint(g: CanvasRenderingContext2D, W: number, project: (at: V3, out: V3) => boolean, font: (size: number, weight?: number) => string): void {
    if (this.stage === "over") return;
    const at = new V3();
    const p = new V3();
    for (const r of this.rivals) {
      const d = r.pos.distanceTo(this.host.tour.bike.pos);
      if (r.out || d > 260 || d < 3.5 || !r.craft.root.visible || !project(at.copy(r.pos).setY(r.pos.y + 2.1), p) || p.x < 0 || p.x > W) continue;
      const k = clamp(1.15 - d / 300, 0.35, 1);
      const size = Math.round(9 + 4 * k);
      g.globalAlpha = k;
      g.font = font(size, 800);
      g.textAlign = "center";
      g.textBaseline = "middle";
      const text = r.who.name.toUpperCase();
      const wide = g.measureText(text).width + 12;
      g.fillStyle = "rgba(18,7,12,0.72)";
      g.fillRect(p.x - wide / 2, p.y - size * 1.5, wide, size + 7);
      g.fillStyle = r.color;
      g.fillRect(p.x - wide / 2, p.y - size * 1.5 + size + 5, wide, 2);
      g.fillStyle = "#ffffff";
      g.fillText(text, p.x, p.y - size * 1.5 + size / 2 + 3);
    }
    g.globalAlpha = 1;
  }

  /** The colours the others wear, for shaders that should be ready before the lights go out. */
  public get crowd(): THREE.Object3D[] {
    return this.rivals.map((r) => r.craft.root);
  }

  public dispose(): void {
    const { tour, scene } = this.host;
    tour.others = null;
    tour.streets.extras.length = 0;
    for (const { craft } of this.rivals) {
      scene.remove(craft.root);
      for (const f of craft.flames) (f.material as THREE.Material).dispose();
      craft.boat?.dispose();
    }
    this.rivals = [];
  }
}
