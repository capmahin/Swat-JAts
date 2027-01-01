/**
 * Team Battle: who is hit, who comes back, who wins. Nothing in here knows about pictures, keys or a browser, so
 * the same rules run on a server. They are written down for players in docs/team-battle.md.
 */
import type { MissileId } from "../game/rack";

/** The two teams: orange and blue. Side 0 is always Ember. */
export type Role = "ember" | "frost";
export type Side = 0 | 1;
export type Weapon = MissileId | "gun" | "power" | "ground" | "zone";
export type Stage = "ready" | "fight" | "over";
export type Point = { x: number; y: number; z: number };

export const HEALTH = 100;
export const ARMOUR = 50;
/** Armour of each jet in a team that is outnumbered: this much for every time it is smaller. */
const PLATES = 125;
/** That armour mends itself: seconds without a hit until it starts, and until all of it is back. */
const MEND = { after: 5, whole: 16 };
export const RACK_MOST = 5;
export const FLARES_MOST = 4;
/** Seconds: before the fight, from a lost jet to the next one, in which a new jet can't be hurt, and until a crate is there again. */
export const TIME = { ready: 5, back: 5, safe: 3, crate: 14 };

/** How many jets fly on each side: Ember, Frost. */
export const TEAMS: ReadonlyArray<readonly [number, number]> = [[1, 1], [1, 2], [1, 3], [2, 2], [2, 3], [3, 3], [4, 4]];
export type Minutes = 2 | 5 | 7 | 10;
export const MINUTES: readonly Minutes[] = [2, 5, 7, 10];
/** A longer match has more jets, or else it would be over long before its time. */
const LIVES: Record<Minutes, number> = { 2: 1, 5: 3, 7: 4, 10: 5 };
/** All jets a team can lose. Both teams have the same number, so a smaller team has more for each pilot. */
export const jetsFor = (minutes: Minutes, size: readonly [number, number]): number => LIVES[minutes] * Math.max(...size);

/** What one hit takes away. Missiles have their own way of spreading it, see shots.ts. */
export const HURT = { gun: 4, strongGun: 16 / 3, power: 50, hunter: 45, swarm: 9, cluster: 40, shock: 45, inferno: 100 };

/* ---------------------------------- Zone --------------------------------- */

/** The zone: how wide it is, from when until when it closes to that (in parts of the match), and what a second outside takes away. */
const RINGS = [
  { wide: 2700, from: 0, to: 0, burn: 4 },
  { wide: 1900, from: 0.16, to: 0.28, burn: 5 },
  { wide: 1350, from: 0.4, to: 0.5, burn: 7 },
  { wide: 950, from: 0.62, to: 0.71, burn: 9 },
  { wide: 650, from: 0.84, to: 0.92, burn: 12 },
];
export interface Zone {
  x: number;
  z: number;
  wide: number;
  burn: number;
  /** It is closing just now. */
  closing: boolean;
  /** Where it will stand next, and seconds until it starts to close. No seconds are left after the last time. */
  next: { x: number; z: number; wide: number };
  wait: number;
}

/** The zone at a moment: `gone` of `all` seconds are over, it starts round `from` and ends round `end`. */
function zoneAt(gone: number, all: number, from: { x: number; z: number }, end: { x: number; z: number }, out: Zone): void {
  const t = gone / all;
  const first = RINGS[0].wide;
  const last = RINGS[RINGS.length - 1].wide;
  // Each ring lies inside the one before.
  const at = (wide: number): { x: number; z: number; wide: number } => {
    const k = (first - wide) / (first - last);
    return { x: from.x + (end.x - from.x) * k, z: from.z + (end.z - from.z) * k, wide };
  };
  let i = RINGS.length - 1;
  while (i > 0 && t < RINGS[i].from) i -= 1;
  const here = RINGS[i];
  const k = here.to > here.from ? Math.min(1, (t - here.from) / (here.to - here.from)) : 1;
  const before = RINGS[Math.max(0, i - 1)].wide;
  const next = k < 1 ? here : RINGS[i + 1];
  Object.assign(out, at(before + (here.wide - before) * k), { burn: here.burn, closing: k < 1, next: at((next ?? here).wide), wait: k < 1 || !next ? 0 : (next.from - t) * all });
}

/* --------------------------------- Crates -------------------------------- */

export type Find = MissileId | "armour" | "repair" | "flares" | "gun";
export interface Goods {
  id: Find;
  name: string;
  color: string;
  /** How often one of this kind is there, compared with the others. */
  often: number;
}
/** What floats in the arena. Whoever flies through a crate has it. */
export const FINDS: readonly Goods[] = [
  { id: "hunter", name: "2 Hunter", color: "#ffd76a", often: 5 },
  { id: "swarm", name: "Swarm", color: "#e06bff", often: 4 },
  { id: "cluster", name: "Cluster", color: "#a8ff6a", often: 3 },
  { id: "shock", name: "Shock", color: "#8fc4ff", often: 3 },
  { id: "inferno", name: "Inferno", color: "#ff7a1f", often: 1.5 },
  { id: "armour", name: "Armour", color: "#ffe9b0", often: 4 },
  { id: "repair", name: "Repair", color: "#7df0a0", often: 5 },
  { id: "flares", name: "Flares", color: "#fff0c0", often: 2 },
  { id: "gun", name: "Strong gun", color: "#ff6a5a", often: 2 },
];
/** A crate is taken from this far, in metres. */
export const REACH = 60;

export interface Crate {
  kind: Find;
  at: Point;
  /** Seconds until it is there again, or 0. */
  wait: number;
}

/* --------------------------------- Players ------------------------------- */

/** What a jet carries. */
export interface Pack {
  rack: Record<MissileId, number>;
  flares: number;
  gun: boolean;
}
const packed = (): Pack => ({ rack: { hunter: 2, swarm: 0, cluster: 0, shock: 0, inferno: 0 }, flares: 2, gun: false });
export const carried = (p: Pack): number => p.rack.hunter + p.rack.swarm + p.rack.cluster + p.rack.shock + p.rack.inferno;

/** One player, a person or a bot. */
export interface Seat {
  id: number;
  name: string;
  side: Side;
  bot: boolean;
  phone: boolean;
  /** Which jet it looks like. All fly the same. */
  jet: number;
  alive: boolean;
  /** Seconds until the next jet, or 0. Whoever is not alive and waits for nothing is out. */
  wait: number;
  /** Seconds in which nothing hurts a new jet. */
  safe: number;
  health: number;
  armour: number;
  pack: Pack;
  /** Enemies shot down, own jets lost, crates taken. */
  downs: number;
  lost: number;
  crates: number;
  at: Point;
  /** Seconds outside the zone that have not hurt yet. */
  out: number;
  /** Seconds since the last hit. */
  calm: number;
}

/** What has just happened, for the picture, the sound and the list of news. */
export type News =
  | { what: "stage"; stage: Stage }
  | { what: "hit"; who: number; by: number; weapon: Weapon; amount: number }
  | { what: "down"; who: number; by: number; weapon: Weapon }
  /** Somebody has a new jet, or there is none left for them. */
  | { what: "back" | "out"; who: number }
  | { what: "crate"; who: number; kind: Find }
  | { what: "zone" };

/** What the rules have to know of the place. */
export interface Arena {
  centre: { x: number; z: number };
  /** The height of the ground, or of the sea. */
  ground(x: number, z: number): number;
}

export interface Joining {
  name: string;
  side: Side;
  bot: boolean;
  phone?: boolean;
  jet: number;
}

const gap = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

export class Match {
  public readonly seats: Seat[] = [];
  public stage: Stage = "ready";
  /** Seconds left: of the countdown, and then of the match. */
  public left = TIME.ready;
  /** Jets each team still has: in the air, on the way, and in reserve. At 0 the team has lost. */
  public readonly jets: [number, number] = [0, 0];
  /** Where the zone ends. */
  public readonly end: { x: number; z: number };
  public readonly zone: Zone = { x: 0, z: 0, wide: 0, burn: 0, closing: false, next: { x: 0, z: 0, wide: 0 }, wait: 0 };
  public readonly crates: Crate[] = [];
  public winner: Side = 0;
  /** The match ended with nobody ahead. */
  public draw = false;
  public why: "down" | "time" = "down";
  public news: News[] = [];

  constructor(public readonly arena: Arena, public readonly minutes: Minutes, private readonly random: () => number = Math.random) {
    const w = random() * Math.PI * 2;
    const far = Math.sqrt(random()) * 1000;
    this.end = { x: Math.round(arena.centre.x + Math.sin(w) * far), z: Math.round(arena.centre.z + Math.cos(w) * far) };
    this.move();
  }

  public join(who: Joining): Seat {
    const seat: Seat = {
      id: this.seats.length, name: who.name, side: who.side, bot: who.bot, phone: who.phone ?? false, jet: who.jet, alive: true, wait: 0, safe: 0, health: HEALTH, armour: 0, pack: packed(),
      downs: 0, lost: 0, crates: 0, at: { x: 0, y: 0, z: 0 }, out: 0, calm: 0,
    };
    this.seats.push(seat);
    return seat;
  }

  /** Everybody has sat down. */
  public begin(): void {
    const size: [number, number] = [this.team(0).length, this.team(1).length];
    this.jets[0] = this.jets[1] = jetsFor(this.minutes, size);
    for (const s of this.seats) s.armour = this.plates(s.side);
    for (let i = 0; i < 5 + Math.max(...size); i += 1) {
      const c: Crate = { kind: "hunter", at: { x: 0, y: 0, z: 0 }, wait: 0 };
      this.place(c);
      this.crates.push(c);
    }
    this.enter("ready", TIME.ready);
  }

  public role(side: Side): Role {
    return side === 0 ? "ember" : "frost";
  }

  public team(side: Side): Seat[] {
    return this.seats.filter((s) => s.side === side);
  }

  /** Armour every new jet of a team has: only a team that is outnumbered gets some. */
  private plates(side: Side): number {
    const [mine, theirs] = [this.team(side).length, this.team((1 - side) as Side).length];
    return mine < theirs ? Math.round(PLATES * (theirs / mine - 1)) : 0;
  }

  /** Seconds since the fight began. */
  public get gone(): number {
    return this.stage === "ready" ? 0 : this.minutes * 60 - this.left;
  }

  private enter(stage: Stage, left: number): void {
    this.stage = stage;
    this.left = left;
    this.news.push({ what: "stage", stage });
  }

  /** Puts the zone where it is at this moment. */
  public move(): void {
    zoneAt(this.gone, this.minutes * 60, this.arena.centre, this.end, this.zone);
  }

  /** Metres a place lies inside the zone, or outside if less than 0. */
  public inside(p: { x: number; z: number }): number {
    return this.zone.wide - Math.hypot(p.x - this.zone.x, p.z - this.zone.z);
  }

  /* --------------------------------- Crates -------------------------------- */

  /** A new crate, in a place that will be in the zone for a while. */
  private place(c: Crate): void {
    const { next } = this.zone;
    let pick = this.random() * FINDS.reduce((n, f) => n + f.often, 0);
    c.kind = FINDS.find((f) => (pick -= f.often) <= 0)?.id ?? "hunter";
    for (let i = 0; i < 8; i += 1) {
      const w = this.random() * Math.PI * 2;
      const far = Math.sqrt(this.random()) * next.wide * 0.85;
      c.at = { x: Math.round(next.x + Math.sin(w) * far), y: 0, z: Math.round(next.z + Math.cos(w) * far) };
      // Not two in one place.
      if (this.crates.every((o) => o === c || Math.hypot(o.at.x - c.at.x, o.at.z - c.at.z) > 420)) break;
    }
    c.at.y = Math.round(Math.max(150, this.arena.ground(c.at.x, c.at.z) + 110) + this.random() * 120);
    c.wait = 0;
  }

  /** Whether this player has room for it. */
  public wants(s: Seat, kind: Find): boolean {
    if (kind === "armour") return s.armour < ARMOUR;
    if (kind === "repair") return s.health < HEALTH;
    if (kind === "flares") return s.pack.flares < FLARES_MOST;
    if (kind === "gun") return !s.pack.gun;
    return carried(s.pack) < RACK_MOST;
  }

  private give(s: Seat, kind: Find): void {
    if (kind === "armour") s.armour = Math.max(s.armour, ARMOUR);
    else if (kind === "repair") s.health = HEALTH;
    else if (kind === "flares") s.pack.flares = Math.min(FLARES_MOST, s.pack.flares + 2);
    else if (kind === "gun") s.pack.gun = true;
    else s.pack.rack[kind] += Math.min(kind === "hunter" ? 2 : 1, RACK_MOST - carried(s.pack));
    s.crates += 1;
    this.news.push({ what: "crate", who: s.id, kind });
  }

  /* ---------------------------------- Fight -------------------------------- */

  /** Takes a missile or a flare out of the pack. */
  public use(id: number, what: MissileId | "flares"): boolean {
    const s = this.seats[id];
    if (!s?.alive || this.stage !== "fight") return false;
    if (what === "flares") {
      if (s.pack.flares < 1) return false;
      s.pack.flares -= 1;
      return true;
    }
    if (s.pack.rack[what] < 1) return false;
    s.pack.rack[what] -= 1;
    return true;
  }

  /** `by` is -1 for the zone. Friends are never hurt, nor a jet that has only just come back. */
  public hurt(who: number, by: number, weapon: Weapon, amount: number): void {
    const s = this.seats[who];
    const from = this.seats[by];
    if (this.stage !== "fight" || !s?.alive || amount <= 0 || (from && (from.side === s.side || s.safe > 0))) return;
    const shield = Math.min(s.armour, amount);
    s.armour -= shield;
    s.health -= amount - shield;
    s.calm = 0;
    this.news.push({ what: "hit", who, by, weapon, amount });
    if (s.health <= 0.01) this.lose(s, by, weapon);
  }

  /** A jet that touches the ground or the sea is gone, whatever it had left. */
  public crash(who: number): void {
    const s = this.seats[who];
    if (this.stage === "fight" && s?.alive) this.lose(s, -1, "ground");
  }

  private lose(s: Seat, by: number, weapon: Weapon): void {
    s.health = s.armour = s.safe = s.out = 0;
    s.alive = false;
    s.lost += 1;
    if (this.seats[by]) this.seats[by].downs += 1;
    this.news.push({ what: "down", who: s.id, by, weapon });
    this.jets[s.side] -= 1;
    // One more than those who fly or wait need: that is the next jet of this player.
    if (this.jets[s.side] > this.team(s.side).filter((x) => x.alive || x.wait > 0).length) s.wait = TIME.back;
    else this.news.push({ what: "out", who: s.id });
  }

  private back(s: Seat): void {
    Object.assign(s, { alive: true, wait: 0, safe: TIME.safe, health: HEALTH, armour: this.plates(s.side), pack: packed(), out: 0 });
    this.news.push({ what: "back", who: s.id });
  }

  /** All enemy jets gone wins. When the time is up: more jets left, then more health in the air, or else nobody. */
  private finish(why: "down" | "time"): void {
    const health = (side: Side): number => this.team(side).reduce((n, s) => n + s.health + s.armour, 0);
    const ahead = this.jets[0] - this.jets[1] || (why === "time" ? Math.round(health(0) - health(1)) : 0);
    this.why = why;
    this.draw = ahead === 0;
    this.winner = ahead < 0 ? 1 : 0;
    this.enter("over", 0);
  }

  public tick(dt: number): void {
    if (this.stage === "over") return;
    this.left = Math.max(0, this.left - dt);
    if (this.stage === "ready") {
      if (this.left <= 0) this.enter("fight", this.minutes * 60);
      return;
    }
    const was = this.zone.closing;
    this.move();
    if (this.zone.closing && !was) this.news.push({ what: "zone" });
    for (const s of this.seats) {
      if (!s.alive) {
        if (s.wait > 0 && (s.wait = Math.max(0, s.wait - dt)) <= 0) this.back(s);
        continue;
      }
      s.safe = Math.max(0, s.safe - dt);
      if ((s.calm += dt) > MEND.after) s.armour = Math.max(s.armour, Math.min(this.plates(s.side), s.armour + (this.plates(s.side) / MEND.whole) * dt));
      s.out = this.inside(s.at) < 0 ? s.out + dt : 0;
      if (s.out < 1) continue;
      s.out -= 1;
      this.hurt(s.id, -1, "zone", this.zone.burn);
    }
    for (const c of this.crates) {
      if (c.wait > 0) {
        if ((c.wait -= dt) <= 0) this.place(c);
        continue;
      }
      // One that the zone has left behind goes somewhere else.
      if (this.inside(c.at) < -60) {
        c.wait = 3;
        continue;
      }
      const near = this.seats.find((s) => s.alive && gap(s.at, c.at) < REACH && this.wants(s, c.kind));
      if (!near) continue;
      this.give(near, c.kind);
      c.wait = TIME.crate;
    }
    if (this.jets[0] <= 0 || this.jets[1] <= 0) this.finish("down");
    else if (this.left <= 0) this.finish("time");
  }
}
