/** The pilots who fill empty places. They see, hear and know no more than a person would. */
import { RACK_MOST, SHOP, carried, type Point, type Role, type Seat } from "./rules";
import { CENTRE, EDGE, RING, RINGS } from "./place";
import { LOCK, MUZZLE, meet } from "./shots";
import { circle, glide, nose, type Wing } from "./wings";
import type { MissileId } from "../game/rack";
import type { Room } from "./room";

export const SKILLS = [
  { name: "Easy", wait: 2, miss: 0.11, nerve: 0.1, reach: 480, pause: 9, sure: 0.4, most: 1 },
  { name: "Normal", wait: 1.1, miss: 0.066, nerve: 0.35, reach: 620, pause: 6, sure: 0.7, most: 2 },
  { name: "Hard", wait: 0.6, miss: 0.036, nerve: 0.65, reach: 720, pause: 3.5, sure: 1, most: 3 },
] as const;
export interface Pilot {
  /** Seconds until it reacts, error of its aim in radians, and how daring it is, 0 to 1. */
  wait: number;
  miss: number;
  nerve: number;
  /** From how far it fires the gun, in metres. */
  reach: number;
  /** Least seconds between two missiles, how often one is locked before it leaves, and how many it buys. */
  pause: number;
  sure: number;
  most: number;
}
export type Skill = 0 | 1 | 2;

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const turnBetween = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const gap = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

export class Bot {
  /** The enemy it fights, how long it has seen them, and how long ago it lost them. */
  private foe = -1;
  private seen = 0;
  private lost = 0;
  private thinkT = 0;
  private readonly goal: Point = { x: 0, y: 300, z: 0 };
  /** Close enough to the goal to fly round it. */
  private loose = 0;
  private hurry = false;
  /** Turning away from a fight or out of a line of fire: seconds left and the stick. */
  private dodgeT = 0;
  private dodgeX = 0;
  private dodgeY = 0;
  private restT = 0;
  private burstT = 0;
  private fireT = 0;
  private lockT = 0;
  private missileT = 3;
  private charge = 0;
  private errT = 0;
  private readonly err = { x: 0, y: 0, z: 0 };
  private flareT = -1;
  private readonly a: Point = { x: 0, y: 0, z: 0 };
  private readonly way: Point = { x: 0, y: 0, z: 0 };
  private buyT = 2;
  /** The ring this one guards, and when it looks at the other. */
  private post = 0;
  private postT = 0;
  /** Goes into the ring to work at the bomb, and does not only fly past. */
  private toWork = false;
  private phase: number;

  constructor(private readonly seat: Seat, private readonly wing: Wing, private readonly skill: Pilot, private readonly room: Room, private readonly random: () => number) {
    this.phase = random() * 6.28;
  }

  private some(n: number): number {
    return (this.random() * 2 - 1) * n;
  }

  public newRound(): void {
    this.foe = -1;
    this.seen = this.lost = this.dodgeT = this.burstT = this.charge = this.lockT = 0;
    this.missileT = 2 + this.random() * 3;
    this.flareT = -1;
    this.buyT = 0.6 + this.random() * 3;
    const mates = this.room.match.seats.filter((s) => s.side === this.seat.side);
    const n = mates.indexOf(this.seat);
    // One at each ring; a single defender picks one and changes now and then.
    this.post = (n + (mates.length === 1 && this.random() < 0.5 ? 1 : 0)) % 2;
    this.postT = 14 + this.random() * 12;
  }

  /** One thing at a time, the way a person taps through the shop. */
  public shop(dt: number): void {
    if ((this.buyT -= dt) > 0) return;
    this.buyT = 0.35 + this.random() * 0.5;
    const { match } = this.room;
    const s = this.seat;
    const role: Role = match.role(s.side);
    const wish: Array<[number, (typeof SHOP)[number]["id"]]> = [[0.9, "armour"], [s.money > 3200 ? 0.8 : 0, "gun"], [0.55 * this.skill.nerve + 0.2, "flares"], [role === "frost" ? 0.35 : 0, "kit"]];
    if (carried(s.pack) < Math.min(RACK_MOST, this.skill.most)) {
      const rich = s.money > 4000;
      const rack: MissileId[] = rich ? ["inferno", "shock", "cluster", "swarm"] : s.money > 1500 ? ["cluster", "swarm", "hunter", "shock"] : ["hunter", "swarm", "hunter"];
      wish.push([0.75, rack[Math.floor(this.random() * rack.length)]]);
    }
    for (const [chance, item] of wish) if (this.random() < chance && match.buy(s.id, item)) return;
  }

  public fly(dt: number): void {
    const { room, seat, wing: w } = this;
    const { match, land } = room;
    this.look(dt);
    if ((this.thinkT -= dt) <= 0) {
      this.thinkT = 0.2 + this.random() * 0.1;
      this.think();
    }
    const foe = this.foe >= 0 ? room.wings[this.foe] : null;
    const ring = match.jobFor(seat);
    if (ring >= 0 && this.toWork) {
      // Busy at the bomb: the jet circles by itself and the pilot shoots.
      circle(w, RINGS[ring], dt);
      if (foe) {
        this.face(meet(w.at, foe, MUZZLE + w.speed, this.a), dt);
        this.shoot(foe, dt, 0.4);
      }
      return;
    }
    const d = foe ? gap(w.at, foe.at) : Infinity;
    const busy = match.bomb.state === "carried" && match.bomb.by === seat.id;
    const fight = foe && this.seen > this.skill.wait && (busy ? d < 700 : !this.hurry || d < 450);
    let to: Point = this.goal;
    if (fight) to = meet(w.at, foe, MUZZLE + w.speed, this.a);
    const [dx, dz] = [to.x - w.at.x, to.z - w.at.z];
    const flat = Math.hypot(dx, dz);
    let off = turnBetween(Math.atan2(-dx, -dz) - w.yaw);
    let climb = clamp(Math.atan2(to.y - w.at.y, Math.max(1, flat)), -0.7, 0.8);
    let gas = 0;
    let hot = false;
    if (!fight && flat < this.loose) {
      // Round the goal, not through it.
      off = turnBetween(Math.atan2(-dx, -dz) - w.yaw + 1.45);
      climb = clamp((to.y - w.at.y) / 250, -0.4, 0.4);
    } else if (!fight) gas = this.hurry || flat > 1500 ? 1 : 0;
    if (fight) {
      // Two jets that turn round each other never meet. One has to fly out of the circle and come back.
      const calm = match.jobFor(match.seats[foe.id]) >= 0;
      if (this.dodgeT <= 0 && (d < 150 || (!calm && d < 420 && Math.abs(off) > 1.5 && this.random() < dt * 0.9))) this.dodge(1 + this.random() * 1.2, Math.sign(off || 1) * (d < 150 ? 0.9 : 0.15), 0.1 + this.some(0.4));
      gas = d > 750 && Math.abs(off) < 0.5 ? 1 : d < 300 && Math.abs(off) > 0.6 ? -1 : 0;
      hot = d > 1000 && Math.abs(off) < 0.4;
    }
    let x = clamp(-off * 2.2, -1, 1);
    let y = clamp((climb - w.pitch) * 2.6, -1, 1);
    if (this.dodgeT > 0) {
      this.dodgeT -= dt;
      [x, y] = [this.dodgeX, clamp((this.dodgeY - w.pitch) * 2.5, -1, 1)];
      gas = 1;
      hot = this.skill.nerve > 0.5;
    }
    // Not out of the arena.
    const [ox, oz] = [w.at.x - CENTRE.x, w.at.z - CENTRE.z];
    if (Math.hypot(ox, oz) > EDGE - 180 && ox * w.way.x + oz * w.way.z > 0) x = clamp(-turnBetween(Math.atan2(ox, oz) - w.yaw) * 2, -1, 1);
    // And not into a mountain: the nose goes up as early as the climb needs.
    let need = -1;
    for (const t of [0.5, 1.1, 1.8, 2.6]) {
      const ahead = w.speed * t;
      const top = land.at(w.at.x + w.way.x * ahead, w.at.z + w.way.z * ahead) + 50;
      need = Math.max(need, Math.atan2(top - w.at.y, ahead));
    }
    if (w.pitch < need) {
      y = clamp((need + 0.15 - w.pitch) * 4, -1, 1);
      if (need > 0.7) gas = -1;
    }
    glide(w, x, y, gas, hot, dt, land);
    if (fight && this.dodgeT <= 0) this.shoot(foe, dt, 0.16);
    else this.fireT = Math.max(0, this.fireT - dt);
  }

  private dodge(t: number, x: number, y: number): void {
    this.dodgeT = t;
    this.dodgeX = x;
    this.dodgeY = y;
  }

  /** Turns the eyes, not the jet: for work in a ring. */
  private face(to: Point, dt: number): void {
    const w = this.wing;
    const [x, y, z] = [to.x - w.at.x, to.y - w.at.y, to.z - w.at.z];
    w.yaw += clamp(turnBetween(Math.atan2(-x, -z) - w.yaw), -1.6 * dt, 1.6 * dt);
    w.pitch += clamp(clamp(Math.atan2(y, Math.hypot(x, z)), -1, 1) - w.pitch, -1.4 * dt, 1.4 * dt);
  }

  /** Keeps an eye on the enemy, on missiles, and on whoever sits behind. */
  private look(dt: number): void {
    const { room, wing: w } = this;
    const foe = this.foe >= 0 ? room.wings[this.foe] : null;
    if (foe && !foe.alive) this.foe = -1;
    else if (foe && room.sees(w.id, foe.id)) {
      this.seen += dt;
      this.lost = 0;
    } else if (foe && (this.lost += dt) > 1.2) this.foe = -1;
    const danger = room.shots.danger(w.id, w.at);
    if (danger < 700) {
      if (this.flareT < 0) this.flareT = this.skill.wait * (0.7 + this.random() * 0.8);
      else if ((this.flareT -= dt) <= 0) {
        this.flareT = 1.5;
        if (this.random() < 0.35 + this.skill.nerve * 0.6 && room.match.use(w.id, "flares")) room.flare(w.id);
        else if (this.dodgeT <= 0) this.dodge(1.4, this.random() < 0.5 ? 1 : -1, this.some(0.5));
      }
    } else this.flareT = -1;
    if (this.dodgeT > 0 || this.random() > dt * 2 * this.skill.nerve) return;
    // With somebody at the bomb there is no time to get out of the way.
    if (foe && room.match.jobFor(room.match.seats[foe.id]) >= 0) return;
    for (const m of room.wings) {
      if (!m.alive || m.side === w.side) continue;
      const [x, y, z] = [w.at.x - m.at.x, w.at.y - m.at.y, w.at.z - m.at.z];
      const d = Math.hypot(x, y, z);
      if (d > 600 || (x * m.way.x + y * m.way.y + z * m.way.z) / d < 0.97 || x * w.way.x + y * w.way.y + z * w.way.z < 0) continue;
      this.dodge(1.2 + this.random(), (this.random() < 0.5 ? 1 : -1) * (0.7 + this.random() * 0.3), this.some(0.5));
      return;
    }
  }

  /** Picks an enemy and a place to go, a few times a second. */
  private think(): void {
    const { room, seat, wing: w } = this;
    const { match } = room;
    let best = this.foe >= 0 ? 0.75 : 1;
    let pick = this.foe;
    const score = (m: Wing): number => {
      const [x, y, z] = [m.at.x - w.at.x, m.at.y - w.at.y, m.at.z - w.at.z];
      const d = Math.hypot(x, y, z);
      // Whoever works at the bomb comes first.
      return (d / 1300) * (1.5 - (0.5 * (x * w.way.x + y * w.way.y + z * w.way.z)) / d) * (match.jobFor(match.seats[m.id]) >= 0 ? 0.35 : 1);
    };
    const now = this.foe >= 0 && this.lost === 0 ? score(room.wings[this.foe]) * 0.75 : Infinity;
    best = Math.min(best * 1.35, now);
    for (const m of room.wings) {
      if (!m.alive || m.side === w.side || m.id === this.foe || !room.sees(w.id, m.id)) continue;
      const v = score(m);
      if (v < best) [best, pick] = [v, m.id];
    }
    if (pick !== this.foe) {
      this.foe = pick;
      this.seen = this.lost = this.lockT = 0;
    }
    this.plan(match.role(seat.side));
  }

  private go(at: Point, loose: number, hurry: boolean, up = 0): void {
    const t = this.phase + this.room.time * 0.25;
    // Everybody a little to the side, so that friends do not fly through each other.
    const wide = loose > 0 ? 70 : 0;
    this.goal.x = at.x + Math.cos(t) * wide;
    this.goal.y = at.y + up;
    this.goal.z = at.z + Math.sin(t) * wide;
    this.loose = loose;
    this.hurry = hurry;
  }

  private plan(role: Role): void {
    const { room, seat, wing: w } = this;
    const { match } = room;
    const b = match.bomb;
    const mates = match.seats.filter((s) => s.alive && s.side === seat.side);
    this.toWork = role === "ember";
    const nearest = (p: Point): boolean => mates.every((s) => s === seat || gap(room.wings[s.id].at, p) > gap(w.at, p) || (!s.bot && gap(room.wings[s.id].at, p) > 500));
    if (role === "ember") {
      if (b.state === "set") return this.go(RINGS[b.ring], 380, gap(w.at, RINGS[b.ring]) > 800, 60);
      if (b.state === "dropped") return nearest(b.at) ? this.go(b.at, 0, true) : this.go(b.at, 300, false, 90);
      const site = RINGS[room.plan];
      if (b.by === seat.id) return this.go(site, 0, gap(w.at, site) > 700);
      // With a person who carries the bomb, the others go along; with a bot they fly ahead of it.
      const c = room.wings[b.by];
      if (!c) return this.go(site, 400, false);
      const to = match.seats[b.by].bot ? site : { x: c.at.x + c.way.x * 380, y: c.at.y, z: c.at.z + c.way.z * 380 };
      return this.go(to, match.seats[b.by].bot ? 330 : 160, gap(w.at, to) > 700, 50 + 30 * (seat.id % 3));
    }
    if (b.state === "set") {
      const ring = RINGS[b.ring];
      // The one with the tool kit, or the nearest, stops the bomb. The others keep the sky clear.
      const kit = mates.find((s) => s.pack.kit && s.bot);
      if (kit ? kit === seat : nearest(ring)) {
        // While there is time, first the enemies who watch the bomb.
        const late = match.workTime(seat) + gap(w.at, ring) / 200 + 9 + 9 * (1 - this.skill.nerve);
        this.toWork = b.left < late || !room.wings.some((m) => m.alive && m.side !== w.side && gap(m.at, ring) < ALARM * 1.4);
        return this.go(ring, this.toWork ? 0 : 380, this.toWork || gap(w.at, ring) > 900, this.toWork ? 0 : 70);
      }
      return this.go(ring, 380, gap(w.at, ring) > 900, 70);
    }
    if ((this.postT -= 0.25) <= 0) {
      this.postT = 14 + this.random() * 12;
      if (mates.length === 1) this.post = 1 - this.post;
    }
    // Whoever has been seen near a ring draws the others there.
    const alarm = room.alarm;
    if (alarm >= 0 && (mates.length < 3 || seat.id % 3 !== 0)) this.post = alarm;
    this.go(RINGS[this.post], 460, gap(w.at, RINGS[this.post]) > 1200, 70);
  }

  private shoot(foe: Wing, dt: number, cone: number): void {
    const { room, wing: w, skill } = this;
    const to = meet(w.at, foe, MUZZLE + w.speed, this.a);
    const d = gap(w.at, foe.at);
    const look = nose(w, this.way);
    const [x, y, z] = [to.x - w.at.x, to.y - w.at.y, to.z - w.at.z];
    const l = Math.hypot(x, y, z) || 1;
    const off = Math.acos(clamp((x * look.x + y * look.y + z * look.z) / l, -1, 1));
    const clear = room.sees(w.id, foe.id);
    this.lockT = clear && off < 0.42 && d < LOCK ? this.lockT + dt : 0;
    if ((this.missileT -= dt) <= 0 && this.lockT > 0.7 + skill.wait && d > 220 && d < 1150) {
      const ids = (Object.keys(this.seat.pack.rack) as MissileId[]).filter((k) => this.seat.pack.rack[k] > 0);
      const id = ids[Math.floor(this.random() * ids.length)];
      this.missileT = skill.pause + this.random() * 4;
      if (id && room.match.use(w.id, id)) room.launch(w.id, id, look, this.random() < skill.sure ? foe.id : -1);
      else if (this.charge > 7) {
        this.charge = 0;
        room.launch(w.id, "power", look, foe.id);
      }
    }
    if ((this.errT -= dt) <= 0) {
      this.errT = 0.25 + this.random() * 0.35;
      // A target that turns hard is harder to follow.
      const m = skill.miss * (1 + Math.abs(foe.stickX) * 0.9 + (foe.burning ? 0.6 : 0));
      this.err.x = this.some(m) + this.some(m);
      this.err.y = this.some(m);
      this.err.z = this.some(m) + this.some(m);
    }
    if (this.restT > 0) {
      this.restT -= dt;
      return;
    }
    this.fireT -= dt;
    if (!clear || off > cone || d > skill.reach || this.seen < skill.wait) return;
    this.burstT += dt;
    this.charge += dt;
    if (this.burstT > 0.7 + skill.nerve * 0.8) {
      this.burstT = 0;
      this.restT = 0.9 - skill.nerve * 0.6 + this.random() * 0.4;
    }
    for (; this.fireT <= 0; this.fireT += 0.125) room.gun(w.id, { x: x / l + this.err.x + this.some(0.006), y: y / l + this.err.y + this.some(0.006), z: z / l + this.err.z + this.some(0.006) });
  }
}

/** How close to a ring an enemy must be seen to call the others. */
export const ALARM = RING * 5;
