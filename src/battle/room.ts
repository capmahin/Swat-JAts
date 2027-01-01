/**
 * One match with everybody in it: the rules, the jets, what they fire, and the bots. It runs on this computer
 * for practice. The same room can run on a server and hear of people's jets over the net.
 */
import { ALARM, Bot, SKILLS, type Skill } from "./bots";
import { CENTRE, GATES, PARADE, RING, RINGS, slotAt, type Land } from "./place";
import { HURT, Match, type Item, type Point, type Side, type Weapon } from "./rules";
import { Shots, type Ears, type Rocket } from "./shots";
import { newWing, nose, type Wing } from "./wings";
import type { MissileId } from "../game/rack";

/** What the picture, or a server, wants to hear of, besides the news of the match. */
export interface Stage3D extends Omit<Ears, "hit"> {
  gun(by: number, dir: Point): void;
  launched(by: number, r: Rocket): void;
  flares(by: number): void;
  /** A hit, whether it counts or not. */
  hit(who: number, by: number, at: Point): void;
}

/** Somebody who takes part: a person, or a bot of this skill. */
export interface Actor {
  name: string;
  side: Side;
  jet: number;
  phone: boolean;
  bot: boolean;
  skill: Skill;
}

export interface Settings {
  /** Jets on each side. */
  size: number;
  /** 0 attacks first, 1 defends first. */
  side: Side;
  name: string;
  jet: number;
  phone: boolean;
  skill: Skill;
  /** Which jets the bots may look like. */
  jets: readonly number[];
  /** Exactly these take part, in this order. */
  cast?: readonly Actor[];
  /** The line to the server (see line.ts), when friends take part. */
  line?: { up(): void };
  /** The weather everybody in an online match has, 0 to 3. */
  sky?: number;
}

const NAMES = ["Rook", "Sable", "Mako", "Finch", "Juno", "Tarn", "Vesna", "Bram", "Ozzy", "Kestra"];

/** Names for bots that nobody else has. */
export function botNames(taken: readonly string[], random: () => number): string[] {
  const used = new Set(taken.map((n) => n.toLowerCase()));
  return NAMES.filter((n) => !used.has(n.toLowerCase())).sort(() => random() - 0.5);
}

/** One person, and bots in all other places. */
function practice(s: Settings, alone: boolean, random: () => number): Actor[] {
  const names = botNames([s.name], random);
  const cast: Actor[] = [];
  for (const side of [s.side, (1 - s.side) as Side]) {
    for (let i = 0; i < s.size; i += 1) {
      const bot = alone || cast.length > 0;
      cast.push({
        side, bot, name: bot ? names.pop() ?? "Bot" : s.name, phone: !bot && s.phone, jet: bot ? s.jets[Math.floor(random() * s.jets.length)] ?? 0 : s.jet,
        // Somebody who starts on Easy gets help: the bots in the own team are one step better.
        skill: s.skill === 0 && side === s.side ? 1 : s.skill,
      });
    }
  }
  return cast;
}

export class Room {
  public readonly match: Match;
  public readonly wings: Wing[] = [];
  public readonly shots: Shots;
  public time = 0;
  /** The ring Ember wants this round, and the ring where Frost has seen somebody, or -1. */
  public plan = 0;
  public alarm = -1;
  private alarmT = 0;
  private readonly bots = new Map<number, Bot>();
  /** Who sees whom, row by row. */
  private readonly sight: Uint8Array;
  private pair = 0;
  protected gone = 0;
  /** A bot, or the server, flies the jet of the player at this screen. */
  public led = false;

  constructor(public readonly land: Land, public readonly settings: Settings, protected readonly view: Stage3D, private readonly random: () => number = Math.random, /** Tests let bots take every seat. */ alone = false) {
    this.match = new Match({ rings: RINGS, ring: RING, rest: (x, z) => land.at(x, z) + 70 }, random);
    for (const a of settings.cast ?? practice(settings, alone, random)) {
      const seat = this.match.join(a);
      this.wings.push(newWing(seat.id, a.side));
      // Online the bots fly on the server.
      if (a.bot && !settings.line) this.seatBot(seat.id, a.skill);
    }
    this.sight = new Uint8Array(this.wings.length ** 2);
    this.shots = new Shots(land, {
      ...view,
      hit: (who, by, weapon, amount, at) => this.struck(who, by, weapon, amount, at),
      blast: (r, cause) => view.blast(r, cause),
      pop: (at) => view.pop(at),
      arc: (a, b) => view.arc(a, b),
      dust: (at, wet) => view.dust(at, wet),
    }, random);
    this.match.begin();
    this.lineUp();
  }

  /** A bot takes this place. */
  public seatBot(id: number, skill: Skill): void {
    const bot = new Bot(this.match.seats[id], this.wings[id], SKILLS[skill], this, this.random);
    bot.newRound();
    this.bots.set(id, bot);
    this.match.seats[id].bot = true;
  }

  /** A person takes it back. */
  public seatPerson(id: number): void {
    this.bots.delete(id);
    this.match.seats[id].bot = false;
  }

  protected struck(who: number, by: number, weapon: Weapon, amount: number, at: Point): void {
    this.view.hit(who, by, at);
    this.match.hurt(who, by, weapon, amount);
  }

  /** Everybody into formation for a new round. */
  protected lineUp(): void {
    this.gone = 0;
    this.shots.clear();
    this.sight.fill(0);
    this.plan = this.random() < 0.5 ? 0 : 1;
    this.alarm = -1;
    for (const w of this.wings) Object.assign(w, { alive: true, nitro: 1, burning: false, stickX: 0, stickY: 0, circling: 0, turn: 0, pitch: 0, roll: 0, speed: PARADE });
    for (const b of this.bots.values()) b.newRound();
    this.parade(0);
  }

  /** Who flies beside whom in the shop. */
  protected order(id: number): number {
    return id;
  }

  protected parade(dt: number): void {
    this.gone += PARADE * dt;
    for (const side of [0, 1] as const) {
      const role = this.match.role(side);
      const team = this.wings.filter((w) => w.side === side).sort((a, b) => this.order(a.id) - this.order(b.id));
      team.forEach((w, i) => {
        slotAt(role, i, this.gone, w.at);
        w.yaw = GATES[role].yaw;
        w.pitch = 0;
        w.roll = Math.sin(this.time * 0.7 + w.id * 1.7) * 0.05;
        nose(w, w.way);
      });
    }
  }

  /** Metres the teams have flown since the shop opened. */
  public get flown(): number {
    return this.gone;
  }

  /** True when `a` has `b` in view: near enough and with no mountain between them. */
  public sees(a: number, b: number): boolean {
    return this.sight[a * this.wings.length + b] === 1;
  }

  public gun(by: number, dir: Point, from: Point = this.wings[by].at): void {
    if (this.match.stage !== "fight" || !this.wings[by].alive) return;
    const l = Math.hypot(dir.x, dir.y, dir.z);
    const d = { x: dir.x / l, y: dir.y / l, z: dir.z / l };
    this.shots.gun(this.wings[by], { x: from.x + d.x * 11, y: from.y + d.y * 11, z: from.z + d.z * 11 }, d, this.match.seats[by].pack.gun);
    this.view.gun(by, d);
  }

  public launch(by: number, kind: MissileId | "power", dir: Point, after: number): void {
    this.view.launched(by, this.shots.launch(this.wings[by], kind, { ...dir }, after, this.wings));
  }

  public flare(by: number): void {
    this.shots.flares(this.wings[by]);
    this.view.flares(by);
  }

  /* What the player at this screen does. A room on a server sends it there as well. */

  public buy(id: number, item: Item): boolean {
    return this.match.buy(id, item);
  }

  public undo(id: number): Item | null {
    return this.match.undo(id);
  }

  public ready(id: number): void {
    this.match.ready(id);
  }

  public crash(id: number): void {
    this.match.hurt(id, -1, "ground", HURT.ground);
  }

  public tick(dt: number): void {
    this.time += dt;
    const { match } = this;
    const stage = match.stage;
    const round = match.round;
    if (stage === "buy") {
      this.parade(dt);
      for (const b of this.bots.values()) b.shop(dt);
    } else {
      for (const [id, b] of this.bots) if (match.seats[id].alive) b.fly(dt);
    }
    for (const w of this.wings) Object.assign(match.seats[w.id].at, w.at);
    this.watch();
    if (stage !== "buy") this.shots.tick(dt, this.wings);
    match.tick(dt);
    for (const s of match.seats) this.wings[s.id].alive = s.alive;
    if (match.round !== round) this.lineUp();
  }

  /** A few pairs each time. Looking through mountains for all of them at once would take too long. */
  protected watch(): void {
    const n = this.wings.length;
    for (let k = 0; k < 6; k += 1) {
      this.pair = (this.pair + 1) % (n * n);
      const [a, b] = [this.wings[Math.floor(this.pair / n)], this.wings[this.pair % n]];
      if (a.id >= b.id || a.side === b.side) continue;
      const far = Math.hypot(a.at.x - b.at.x, a.at.y - b.at.y, a.at.z - b.at.z);
      const clear = a.alive && b.alive && far < 1700 && this.land.clear(a.at, b.at) ? 1 : 0;
      this.sight[a.id * n + b.id] = this.sight[b.id * n + a.id] = clear;
      const ember = this.match.role(a.side as Side) === "ember" ? a : b;
      const ring = clear ? RINGS.findIndex((r) => Math.hypot(r.x - ember.at.x, r.z - ember.at.z) < ALARM) : -1;
      if (ring >= 0) [this.alarm, this.alarmT] = [ring, this.time];
    }
    if (this.time - this.alarmT > 9) this.alarm = -1;
  }

  /** How far outside the middle of the arena a place is. */
  public static far(p: Point): number {
    return Math.hypot(p.x - CENTRE.x, p.z - CENTRE.z);
  }
}
