/** The pilots who fill empty places. They see, hear and know no more than a person would. */
import { ARMOUR, HEALTH, carried, type Crate, type Find, type Point, type Seat } from "./rules";
import { CENTRE, EDGE } from "./place";
import { LOCK, MUZZLE, meet } from "./shots";
import { glide, nose, type Wing } from "./wings";
import type { MissileId } from "../game/rack";
import type { Room } from "./room";

export const SKILLS = [
  { name: "Easy", wait: 2, miss: 0.11, nerve: 0.1, reach: 480, pause: 9, sure: 0.4 },
  { name: "Normal", wait: 1.1, miss: 0.066, nerve: 0.35, reach: 620, pause: 6, sure: 0.7 },
  { name: "Hard", wait: 0.6, miss: 0.036, nerve: 0.65, reach: 720, pause: 3.5, sure: 1 },
] as const;
export interface Pilot {
  /** Seconds until it reacts, error of its aim in radians, and how daring it is, 0 to 1. */
  wait: number;
  miss: number;
  nerve: number;
  /** From how far it fires the gun, in metres. */
  reach: number;
  /** Least seconds between two missiles, and how often one is locked before it leaves. */
  pause: number;
  sure: number;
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
  /** The crate it is after. */
  private crate: Crate | null = null;
  private phase: number;

  constructor(private readonly seat: Seat, private readonly wing: Wing, private readonly skill: Pilot, private readonly room: Room, private readonly random: () => number) {
    this.phase = random() * 6.28;
  }

  private some(n: number): number {
    return (this.random() * 2 - 1) * n;
  }

  /** Sits down in a new jet. */
  public newJet(): void {
    this.foe = -1;
    this.crate = null;
    this.seen = this.lost = this.dodgeT = this.burstT = this.charge = this.lockT = 0;
    this.missileT = 2 + this.random() * 3;
    this.flareT = -1;
  }

  /** One step. True when it has flown into the ground. */
  public fly(dt: number): boolean {
    const { room, wing: w } = this;
    const { match, land } = room;
    this.look(dt);
    if ((this.thinkT -= dt) <= 0) {
      this.thinkT = 0.2 + this.random() * 0.1;
      this.think();
    }
    const foe = this.foe >= 0 ? room.wings[this.foe] : null;
    const d = foe ? gap(w.at, foe.at) : Infinity;
    const fight = foe && this.seen > this.skill.wait && (!this.hurry || d < 450);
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
      if (this.dodgeT <= 0 && (d < 150 || (d < 420 && Math.abs(off) > 1.5 && this.random() < dt * 0.9))) this.dodge(1 + this.random() * 1.2, Math.sign(off || 1) * (d < 150 ? 0.9 : 0.15), 0.1 + this.some(0.4));
      gas = d > 750 && Math.abs(off) < 0.5 ? 1 : d < 300 && Math.abs(off) > 0.6 ? -1 : 0;
      hot = d > 1000 && Math.abs(off) < 0.4;
    }
    let x = clamp(-off * 2.2, -1, 1);
    let y = clamp((climb - w.pitch) * 2.6, -1, 1);
    // Flown past a crate: some distance first, or it would only go round it.
    if (!fight && this.loose === 0 && flat < 330 && Math.abs(off) > 0.9) x *= 0.15;
    if (this.dodgeT > 0) {
      this.dodgeT -= dt;
      [x, y] = [this.dodgeX, clamp((this.dodgeY - w.pitch) * 2.5, -1, 1)];
      gas = 1;
      hot = this.skill.nerve > 0.5;
    }
    // Not out of the arena.
    const [ox, oz] = [w.at.x - CENTRE.x, w.at.z - CENTRE.z];
    if (Math.hypot(ox, oz) > EDGE - 180 && ox * w.way.x + oz * w.way.z > 0) x = clamp(-turnBetween(Math.atan2(ox, oz) - w.yaw) * 2, -1, 1);
    // Nor out of the zone.
    const { zone } = match;
    const [zx, zz] = [w.at.x - zone.x, w.at.z - zone.z];
    if (match.inside(w.at) < 130 && zx * w.way.x + zz * w.way.z > 0) x = clamp(-turnBetween(Math.atan2(zx, zz) - w.yaw) * 2, -1, 1);
    // And not into a mountain: the nose goes up as early as the climb needs, and where a wall is too steep the jet turns along it.
    const need = this.rise(w.yaw - x * 0.25, 1);
    if (need > 0.62) {
      const [left, right] = [this.rise(w.yaw + 0.7, 1.3), this.rise(w.yaw - 0.7, 1.3)];
      x = left < right ? -1 : 1;
      gas = -1;
    }
    if (w.pitch < need + 0.1) y = clamp((need + 0.22 - w.pitch) * 5, -1, 1);
    const hit = glide(w, x, y, gas, hot, dt, land);
    if (fight && this.dodgeT <= 0) this.shoot(foe, dt, 0.16);
    else this.fireT = Math.max(0, this.fireT - dt);
    return hit;
  }

  /** How steeply the jet has to climb to get over what lies that way. */
  private rise(yaw: number, far: number): number {
    const { at, speed } = this.wing;
    const { land } = this.room;
    const [dx, dz] = [-Math.sin(yaw), -Math.cos(yaw)];
    let need = -1;
    for (const t of [0.35, 0.8, 1.4, 2.1, 3]) {
      const ahead = Math.max(speed, 150) * t * far;
      need = Math.max(need, Math.atan2(land.at(at.x + dx * ahead, at.z + dz * ahead) + 45 - at.y, ahead));
    }
    return need;
  }

  private dodge(t: number, x: number, y: number): void {
    this.dodgeT = t;
    this.dodgeX = x;
    this.dodgeY = y;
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
    const { room, wing: w } = this;
    let best = this.foe >= 0 ? 0.75 : 1;
    let pick = this.foe;
    const score = (m: Wing): number => {
      const [x, y, z] = [m.at.x - w.at.x, m.at.y - w.at.y, m.at.z - w.at.z];
      const d = Math.hypot(x, y, z);
      // A new jet can't be hurt yet.
      return (d / 1300) * (1.5 - (0.5 * (x * w.way.x + y * w.way.y + z * w.way.z)) / d) * (room.match.seats[m.id].safe > 0 ? 3 : 1);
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
    this.plan();
  }

  private go(at: Point, loose: number, hurry: boolean): void {
    const t = this.phase + this.room.time * 0.25;
    // Everybody a little to the side, so that friends do not fly through each other.
    const wide = loose > 0 ? 70 : 0;
    this.goal.x = at.x + Math.cos(t) * wide;
    this.goal.y = at.y;
    this.goal.z = at.z + Math.sin(t) * wide;
    this.loose = loose;
    this.hurry = hurry;
  }

  /** What a crate is worth to this pilot now: the metres it would fly for it. */
  private worth(kind: Find): number {
    const { health, armour, pack } = this.seat;
    if (!this.room.match.wants(this.seat, kind)) return 0;
    if (kind === "repair") return (HEALTH - health) * 22;
    if (kind === "armour") return (ARMOUR - armour) * 16;
    if (kind === "gun") return 900;
    if (kind === "flares") return pack.flares < 1 ? 700 : 250;
    return carried(pack) < 1 ? 1100 : carried(pack) < 3 ? 600 : 250;
  }

  /** Where to go while there is nobody to fight: into the zone, to a crate, or to the last place an enemy was seen. */
  private plan(): void {
    const { room, seat, wing: w } = this;
    const { match } = room;
    const { zone } = match;
    const middle = { x: zone.next.x, y: Math.max(260, room.land.at(zone.next.x, zone.next.z) + 130), z: zone.next.z };
    const late = zone.closing || zone.wait < 14;
    const safe = late ? zone.next.wide - Math.hypot(w.at.x - zone.next.x, w.at.z - zone.next.z) : match.inside(w.at);
    if (safe < 90) return this.go(middle, 0, match.inside(w.at) < 90);
    let crate: Crate | null = null;
    let best = 0;
    for (const c of match.crates) {
      if (c.wait > 0 || match.inside(c.at) < 0) continue;
      // It does not change its mind half way.
      const v = this.worth(c.kind) * (0.7 + this.skill.nerve) + (c === this.crate ? 200 : 0) - gap(w.at, c.at);
      if (v > best) [best, crate] = [v, c];
    }
    this.crate = crate;
    if (crate) return this.go(crate.at, 0, false);
    let near = Infinity;
    let prey: Point | null = null;
    for (const m of room.wings) {
      const at = m.side === w.side ? null : room.marks[m.id];
      // Friends spread: each has a liking for another enemy.
      if (at && m.alive && gap(at, w.at) * (1 + ((m.id + seat.id) % 3) * 0.25) < near) [near, prey] = [gap(at, w.at) * (1 + ((m.id + seat.id) % 3) * 0.25), at];
    }
    if (!prey) return this.go(middle, 420, false);
    this.go({ x: prey.x, y: Math.max(prey.y, room.land.at(prey.x, prey.z) + 90), z: prey.z }, 220, gap(prey, w.at) > 1500 - this.skill.nerve * 700);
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
