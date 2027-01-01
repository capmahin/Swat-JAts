/**
 * Team Battle: who wins, who pays, who is still flying. Nothing in here knows about pictures, keys or a
 * browser, so the same rules can run on a server later. They are written down for players in docs/team-battle.md.
 */
import type { MissileId } from "../game/rack";

export type Role = "ember" | "frost";
export type Side = 0 | 1;
export type Item = MissileId | "armour" | "flares" | "gun" | "kit";
export type Weapon = MissileId | "gun" | "power" | "ground";
export type Stage = "buy" | "fight" | "result" | "over";
export type Point = { x: number; y: number; z: number };

/** Seconds. */
export const TIME = { buy: 15, fight: 120, result: 5, set: 4, fuse: 40, stop: 7, stopWithKit: 4, ready: 3 };
export const CASH = { start: 800, win: 3000, loss: 1800, down: 300, bomb: 300, most: 10000 };
export const HEALTH = 100;
export const ARMOUR = 50;
export const FLARES = 2;
/** Missiles one jet can carry. */
export const RACK_MOST = 3;
/** Wings fly through a dropped bomb this close to pick it up. */
export const REACH = 60;

/**
 * A match is two halves of this many seconds, and the round that is still running when the time is over is
 * played to its end. So every match takes ten minutes and a little, and a server knows what it costs.
 */
export const HALF = 300;

/** What one hit takes away. Missiles have their own way of spreading it, see shots.ts. */
export const HURT = { gun: 4, strongGun: 16 / 3, power: 50, hunter: 45, swarm: 9, cluster: 40, shock: 45, inferno: 100, ground: 25 };

export interface Goods {
  id: Item;
  name: string;
  price: number;
  note: string;
  only?: Role;
}
export const SHOP: readonly Goods[] = [
  { id: "hunter", name: "Hunter", price: 300, note: "One fast missile" },
  { id: "swarm", name: "Swarm", price: 700, note: "Eight small missiles" },
  { id: "cluster", name: "Cluster", price: 900, note: "Bursts into many blasts" },
  { id: "shock", name: "Shock", price: 1200, note: "Lightning jumps to jets close by" },
  { id: "inferno", name: "Inferno", price: 2000, note: "Huge fireball, slow" },
  { id: "armour", name: "Armour", price: 650, note: "50 more health" },
  { id: "flares", name: "Flares", price: 400, note: "Two times: missiles lose you" },
  { id: "gun", name: "Strong gun", price: 1500, note: "Each hit does a third more damage" },
  { id: "kit", name: "Tool kit", price: 400, note: "Stops the bomb in 4 seconds", only: "frost" },
];

/** What a jet carries. */
export interface Pack {
  rack: Record<MissileId, number>;
  flares: number;
  gun: boolean;
  kit: boolean;
}
const empty = (): Pack => ({ rack: { hunter: 0, swarm: 0, cluster: 0, shock: 0, inferno: 0 }, flares: 0, gun: false, kit: false });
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
  health: number;
  armour: number;
  money: number;
  pack: Pack;
  /** Bought in this round's shop, and can still be given back: what, and how much of it was there before. */
  bought: Array<{ item: Item; had: number }>;
  ready: boolean;
  /** Enemies shot down, own jets lost, bombs set or stopped. */
  downs: number;
  lost: number;
  bombs: number;
  at: Point;
  /** Seconds spent setting or stopping the bomb without a break. */
  work: number;
}

export interface Bomb {
  /** Gone: blown up or stopped. */
  state: "carried" | "dropped" | "set" | "gone";
  by: number;
  at: Point;
  ring: number;
  left: number;
}

/** What has just happened, for the picture, the sound and the list of news. */
export type News =
  | { what: "stage"; stage: Stage }
  | { what: "hit"; who: number; by: number; weapon: Weapon; amount: number }
  | { what: "down"; who: number; by: number; weapon: Weapon }
  | { what: "drop" | "pickup" | "set" | "stopped"; who: number }
  | { what: "blast" }
  | { what: "round"; winner: Side; why: "blast" | "stopped" | "time" | "down" }
  | { what: "change" };

export interface Arena {
  rings: readonly [Point, Point];
  /** Size of the rings. */
  ring: number;
  /** Lowest height a dropped bomb may sink to at a place. */
  rest(x: number, z: number): number;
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
  public stage: Stage = "buy";
  public left = TIME.buy;
  /** Counts from 1. */
  public round = 1;
  public readonly score: [number, number] = [0, 0];
  /** The second half: the teams have changed jobs. */
  public changed = false;
  /** Seconds left in this half, shop and results included. At 0 the running round is the last one. */
  public half = HALF;
  /** Who won the last round, and the whole match once the stage is "over". */
  public winner: Side = 0;
  /** The match ended with nobody ahead. */
  public draw = false;
  public readonly bomb: Bomb = { state: "gone", by: -1, at: { x: 0, y: 0, z: 0 }, ring: -1, left: 0 };
  public news: News[] = [];

  constructor(public readonly arena: Arena, private readonly random: () => number = Math.random) {}

  public join(who: Joining): Seat {
    const seat: Seat = {
      id: this.seats.length, name: who.name, side: who.side, bot: who.bot, phone: who.phone ?? false, jet: who.jet, alive: true, health: HEALTH, armour: 0, money: CASH.start, pack: empty(),
      bought: [], ready: false, downs: 0, lost: 0, bombs: 0, at: { x: 0, y: 0, z: 0 }, work: 0,
    };
    this.seats.push(seat);
    return seat;
  }

  /** Side 0 attacks first. */
  public role(side: Side): Role {
    return (side === 0) !== this.changed ? "ember" : "frost";
  }

  public team(role: Role): Seat[] {
    return this.seats.filter((s) => this.role(s.side) === role);
  }

  /** Hands out the bomb and opens the shop. */
  public begin(): void {
    for (const s of this.seats) {
      if (!s.alive) s.pack = empty();
      if (!s.alive) s.armour = 0;
      s.alive = true;
      s.health = HEALTH;
      s.work = 0;
      s.bought = [];
      s.ready = false;
    }
    const attack = this.team("ember");
    const by = attack[Math.floor(this.random() * attack.length)];
    Object.assign(this.bomb, { state: by ? "carried" : "gone", by: by?.id ?? -1, ring: -1, left: 0 });
    this.enter("buy", TIME.buy);
  }

  private enter(stage: Stage, left: number): void {
    this.stage = stage;
    this.left = left;
    this.news.push({ what: "stage", stage });
  }

  /* ---------------------------------- Shop --------------------------------- */

  /** Why this can't be bought now, or null when it can. */
  public refusal(s: Seat, item: Item): string | null {
    const goods = SHOP.find((g) => g.id === item)!;
    if (this.stage !== "buy") return "Shop closed";
    if (goods.only && goods.only !== this.role(s.side)) return "Only for Frost";
    if (item === "armour" ? s.armour >= ARMOUR : item === "flares" ? s.pack.flares >= FLARES : item === "gun" ? s.pack.gun : item === "kit" ? s.pack.kit : false) return "You have it";
    if (item in s.pack.rack && carried(s.pack) >= RACK_MOST) return "Three is the most";
    if (s.money < goods.price) return "Not enough money";
    return null;
  }

  public buy(id: number, item: Item): boolean {
    const s = this.seats[id];
    if (!s || this.refusal(s, item)) return false;
    s.money -= SHOP.find((g) => g.id === item)!.price;
    s.bought.push({ item, had: item === "armour" ? s.armour : s.pack.flares });
    if (item === "armour") s.armour = ARMOUR;
    else if (item === "flares") s.pack.flares = FLARES;
    else if (item === "gun" || item === "kit") s.pack[item] = true;
    else s.pack.rack[item] += 1;
    return true;
  }

  /** Gives back the last thing bought in this shop, for the full price. */
  public undo(id: number): Item | null {
    const s = this.seats[id];
    const last = this.stage === "buy" ? s?.bought.pop() : undefined;
    if (!last) return null;
    const { item, had } = last;
    s.money += SHOP.find((g) => g.id === item)!.price;
    if (item === "armour") s.armour = had;
    else if (item === "flares") s.pack.flares = had;
    else if (item === "gun" || item === "kit") s.pack[item] = false;
    else s.pack.rack[item] -= 1;
    return item;
  }

  /** Done with the shop. When every person is, the fight starts at once. */
  public ready(id: number): void {
    const s = this.seats[id];
    if (!s || this.stage !== "buy") return;
    s.ready = true;
    if (this.seats.every((x) => x.bot || x.ready)) this.left = Math.min(this.left, TIME.ready);
  }

  private pay(s: Seat, sum: number): void {
    s.money = Math.min(CASH.most, s.money + sum);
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

  /** `by` is -1 for the ground. Friends are never hurt. */
  public hurt(who: number, by: number, weapon: Weapon, amount: number): void {
    const s = this.seats[who];
    const from = this.seats[by];
    if (this.stage !== "fight" || !s?.alive || amount <= 0 || (from && from.side === s.side)) return;
    const shield = Math.min(s.armour, amount);
    s.armour -= shield;
    s.health -= amount - shield;
    this.news.push({ what: "hit", who, by, weapon, amount });
    if (s.health > 0.01) return;
    s.health = 0;
    s.alive = false;
    s.lost += 1;
    s.work = 0;
    if (from) {
      from.downs += 1;
      this.pay(from, CASH.down);
    }
    this.news.push({ what: "down", who, by, weapon });
    if (this.bomb.state === "carried" && this.bomb.by === who) {
      Object.assign(this.bomb, { state: "dropped", by: -1, at: { ...s.at } });
      this.news.push({ what: "drop", who });
    }
  }

  /** The ring a point lies in, or -1. */
  public ringAt(p: Point): number {
    return this.arena.rings.findIndex((r) => gap(r, p) < this.arena.ring);
  }

  /** The ring in which this player has work to do: to set the bomb, or to stop it. -1 when there is none. */
  public jobFor(s: Seat): number {
    if (this.stage !== "fight" || !s.alive) return -1;
    const b = this.bomb;
    if (b.state === "carried" && b.by === s.id) return this.ringAt(s.at);
    if (b.state === "set" && this.role(s.side) === "frost") return this.ringAt(s.at) === b.ring ? b.ring : -1;
    return -1;
  }

  /** How long this player's work at the bomb takes. */
  public workTime(s: Seat): number {
    return this.role(s.side) === "ember" ? TIME.set : s.pack.kit ? TIME.stopWithKit : TIME.stop;
  }

  private endRound(winner: Side, why: "blast" | "stopped" | "time" | "down"): void {
    this.score[winner] += 1;
    this.winner = winner;
    for (const s of this.seats) {
      s.work = 0;
      this.pay(s, s.side === winner ? CASH.win : CASH.loss);
    }
    this.news.push({ what: "round", winner, why });
    this.enter("result", TIME.result);
  }

  private next(): void {
    if (this.half <= 0) {
      if (this.changed) return this.finish();
      this.changed = true;
      this.half = HALF;
      for (const s of this.seats) Object.assign(s, { money: CASH.start, pack: empty(), armour: 0 });
      this.news.push({ what: "change" });
    }
    this.round += 1;
    this.begin();
  }

  /** More rounds win. With the same number, more enemies shot down. With the same again, nobody. */
  private finish(): void {
    const downs = (side: Side): number => this.seats.reduce((n, s) => n + (s.side === side ? s.downs : 0), 0);
    const ahead = this.score[0] - this.score[1] || downs(0) - downs(1);
    this.draw = ahead === 0;
    this.winner = ahead < 0 ? 1 : 0;
    this.enter("over", 0);
  }

  public tick(dt: number): void {
    if (this.stage === "over") return;
    this.half = Math.max(0, this.half - dt);
    if (this.stage !== "fight") {
      this.left -= dt;
      if (this.left > 0) return;
      if (this.stage === "buy") this.enter("fight", TIME.fight);
      else this.next();
      return;
    }
    const b = this.bomb;
    const [attack, defend] = [this.team("ember"), this.team("frost")];
    const flying = (list: Seat[]): boolean => list.some((s) => s.alive);
    if (b.state === "carried") Object.assign(b.at, this.seats[b.by].at);
    if (b.state === "dropped") {
      b.at.y = Math.max(this.arena.rest(b.at.x, b.at.z), b.at.y - 45 * dt);
      const near = attack.find((s) => s.alive && gap(s.at, b.at) < REACH);
      if (near) {
        Object.assign(b, { state: "carried", by: near.id });
        this.news.push({ what: "pickup", who: near.id });
      }
    }
    for (const s of this.seats) {
      const ring = this.jobFor(s);
      s.work = ring < 0 ? 0 : s.work + dt;
      if (ring < 0 || s.work < this.workTime(s)) continue;
      s.work = 0;
      s.bombs += 1;
      this.pay(s, CASH.bomb);
      if (b.state === "set") {
        b.state = "gone";
        this.news.push({ what: "stopped", who: s.id });
        return this.endRound(s.side, "stopped");
      }
      Object.assign(b, { state: "set", by: -1, ring, left: TIME.fuse, at: { ...this.arena.rings[ring] } });
      this.news.push({ what: "set", who: s.id });
      break;
    }
    const ember: Side = this.changed ? 1 : 0;
    const frost: Side = this.changed ? 0 : 1;
    if (b.state === "set") {
      b.left -= dt;
      if (b.left <= 0) {
        b.state = "gone";
        this.news.push({ what: "blast" });
        return this.endRound(ember, "blast");
      }
      if (!flying(defend)) this.endRound(ember, "down");
      return;
    }
    if (!flying(attack)) return this.endRound(frost, "down");
    if (!flying(defend)) return this.endRound(ember, "down");
    this.left -= dt;
    if (this.left <= 0) this.endRound(frost, "time");
  }
}
