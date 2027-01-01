/**
 * Keeps one room for friends: who is in it, the lobby, and the match. It runs on the server, but knows nothing of
 * Cloudflare, so that tests can run it anywhere. A person flies their own jet and says where it is. Everything else
 * happens here: clock, money, health, bomb, missiles and bots.
 */
import { botNames, Room, type Actor, type Stage3D } from "./room";
import { CENTRE, EDGE, type Land } from "./place";
import { CRUISE, nose, type Wing } from "./wings";
import { HURT, SHOP, type News, type Point, type Side } from "./rules";
import { ALIVE, cleanName, FLAG, MOST, row, SPEECH, stateOf, type FromServer, type Happening, type Refusal, type Row, type ToServer } from "./wire";
import type { Skill } from "./bots";
import type { MissileId } from "../game/rack";

/** Seconds. */
const WAIT = {
  /** In the lobby without anybody doing anything, and for somebody whose line is broken: a phone is asleep while its owner sends the link to friends. */
  idle: 600, lobby: 300,
  /** For the slowest to build the land. */
  land: 30,
  /** Without news of a jet, until a bot flies it. */
  silent: 2.5,
  /** With nobody left, until the match is given up. */
  empty: 45,
  /** No match can be longer. */
  match: 1080,
};
/** Steps a second, and pictures of the match sent in a second of fighting and of shopping. */
export const STEPS = 30;
const SEND = { fight: 15, shop: 3 };
/** A jet is turned down when it is suddenly this far from where it was. */
const JUMP = 600;
/** Bullets one jet can land in a second, and how many at once after a break in the line. */
const HITS = { rate: 8.5, most: 14, far: 1500 };
const POWER = 5.4;
const KINDS = new Set(["hunter", "swarm", "cluster", "shock", "inferno", "power"]);

/** One line to a player's game. */
export interface Wire {
  send(text: string): void;
  close(): void;
}

interface Guest {
  id: number;
  /** Only the player's own game knows it. It brings them back into their place. */
  secret: string;
  name: string;
  side: Side;
  jet: number;
  phone: boolean;
  wire: Wire | null;
  heard: number;
  /** In a match: the place, whether the land stands, and whether the whole state has to be sent. */
  seat: number;
  up: boolean;
  fresh: boolean;
  /** When the jet was last heard of, and how it turns. */
  moved: number;
  resting: boolean;
  turn: number;
  off: Point;
  gun: Point | null;
  hits: number;
  power: number;
}

const gap = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const whole = (v: unknown, a: number, b: number, other: number): number => (typeof v === "number" && Number.isFinite(v) ? clamp(Math.round(v), a, b) : other);
const numbers = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length >= n && v.every((x) => typeof x === "number" && Number.isFinite(x));

export class Keeper {
  private guests: Guest[] = [];
  private nextId = 1;
  private size = 1;
  private skill: Skill = 0;
  private stage: "lobby" | "load" | "play" = "lobby";
  private room: Room | null = null;
  private cast: Actor[] = [];
  private match = 0;
  private sky = 0;
  /** Seconds since the room was opened, and when things happened. */
  private time = 0;
  private touched = 0;
  private begun = 0;
  private alone = 0;
  private sendT = 0;
  private last = "";
  private news: News[] = [];
  private events: Happening[] = [];
  /** Where the bots' guns point since the last picture. */
  private readonly guns = new Map<number, Point>();

  private code = "";

  constructor(private readonly land: () => Land, private readonly random: () => number = Math.random) {}

  public get empty(): boolean {
    return this.guests.length === 0;
  }

  /** True while a match needs many steps a second. */
  public get busy(): boolean {
    return this.stage !== "lobby";
  }

  /* ------------------------------ Coming and going ------------------------------ */

  /** A new line. What it returns takes the texts that come in, and the end of the line. */
  public connect(code: string, wire: Wire): { hear: (text: string) => void; gone: () => void; silent: () => boolean } {
    this.code = code;
    let me: Guest | null = null;
    const refuse = (why: Refusal): void => {
      wire.send(JSON.stringify({ t: "no", why } satisfies FromServer));
      wire.close();
    };
    return {
      hear: (text) => {
        if (text.length > 2000) return wire.close();
        let m: ToServer;
        try {
          m = JSON.parse(text) as ToServer;
        } catch {
          return wire.close();
        }
        if (!m || typeof m !== "object") return;
        if (me) {
          // An older line of somebody who has come back on a new one.
          if (me.wire !== wire) return;
          me.heard = this.time;
          return this.hear(me, m);
        }
        if (m.t !== "hi") return;
        const in_ = this.enter(m, wire);
        if (typeof in_ === "string") refuse(in_);
        else me = in_;
      },
      silent: () => me === null,
      gone: () => {
        if (!me || me.wire !== wire) return;
        me.wire = null;
        me.heard = this.time;
        this.tellAll();
      },
    };
  }

  private enter(m: ToServer & { t: "hi" }, wire: Wire): Guest | Refusal {
    if (m.v !== SPEECH) return "old";
    const secret = String(m.me ?? "").slice(0, 40);
    if (secret.length < 8) return "old";
    const old = this.guests.find((g) => g.secret === secret);
    if (old) {
      // Two windows of the same player would throw each other out for ever. The older one gives up.
      old.wire?.send(JSON.stringify({ t: "no", why: "twice" } satisfies FromServer));
      old.wire?.close();
      Object.assign(old, { wire, heard: this.time, up: false, fresh: true });
      if (this.room) this.go(old);
      this.tellAll();
      return old;
    }
    if (m.make === this.guests.length > 0) return m.make ? "taken" : "gone";
    const phone = m.phone === true;
    const some = phone || this.guests.some((g) => g.phone);
    if (this.guests.length >= MOST.people || (this.guests.some((g) => g.phone) && this.guests.length >= MOST.withPhone.people)) return "full";
    if (some && this.guests.length >= MOST.withPhone.people) return "phones";
    const count = (side: Side): number => this.guests.filter((g) => g.side === side).length;
    const guest: Guest = {
      id: this.nextId++, secret, name: this.free(cleanName(m.name) || "Pilot"), side: count(0) <= count(1) ? 0 : 1, jet: whole(m.jet, 0, 7, 0), phone, wire, heard: this.time,
      seat: -1, up: false, fresh: true, moved: 0, resting: false, turn: 0, off: { x: 0, y: 0, z: 0 }, gun: null, hits: 0, power: 0,
    };
    this.guests.push(guest);
    this.touched = this.time;
    if (this.room) this.squeeze(guest);
    else this.fit();
    this.tellAll();
    return guest;
  }

  /** Somebody who comes while a match is running gets the jet of a bot. */
  private squeeze(g: Guest): void {
    // So many jets are too much for a phone: it waits for the next match.
    if (!this.room || (g.phone && this.cast.length > MOST.withPhone.size * 2)) return;
    const free = this.cast.flatMap((_, i) => (this.guests.some((x) => x.seat === i) ? [] : [i]));
    const seat = free.find((i) => this.cast[i].side === g.side) ?? free[0];
    if (seat === undefined) return;
    g.seat = seat;
    g.side = this.cast[seat].side;
    this.cast[seat] = { ...this.cast[seat], name: g.name, phone: g.phone, bot: false };
    Object.assign(this.room.match.seats[seat], { name: g.name, phone: g.phone });
    Object.assign(g, { moved: this.time, power: -99 });
    this.go(g);
  }

  /** The same name twice would be confusing. */
  private free(name: string, but?: Guest): string {
    for (let i = 1; ; i += 1) {
      const n = i === 1 ? name : `${name.slice(0, 10)} ${i}`;
      if (!this.guests.some((g) => g !== but && g.name.toLowerCase() === n.toLowerCase())) return n;
    }
  }

  /** Who starts the battles: whoever has been here longest and is connected. So the maker of the room gets it back after being away. */
  private get owner(): number {
    return (this.guests.find((g) => g.wire) ?? this.guests[0])?.id ?? -1;
  }

  private get most(): number {
    return this.guests.some((g) => g.phone) ? MOST.withPhone.size : MOST.size;
  }

  /** Teams are never smaller than the people in them, nor larger than the room allows. */
  private fit(): void {
    const { most } = this;
    for (const side of [0, 1] as const) {
      const team = this.guests.filter((g) => g.side === side);
      for (const g of team.slice(most)) g.side = (1 - side) as Side;
    }
    const need = Math.max(...[0, 1].map((side) => this.guests.filter((g) => g.side === side).length));
    this.size = clamp(this.size, Math.max(1, need), most);
  }

  private leave(g: Guest): void {
    this.guests = this.guests.filter((x) => x !== g);
    if (this.room && g.seat >= 0) this.giveToBot(g);
    g.wire?.close();
    g.wire = null;
    if (!this.room) this.fit();
    this.tellAll();
  }

  private say(g: Guest, m: FromServer): void {
    g.wire?.send(JSON.stringify(m));
  }

  private tellAll(): void {
    const guests = this.guests.map((g) => ({ id: g.id, name: g.name, side: g.side, jet: g.jet, phone: g.phone, owner: g.id === this.owner, here: g.wire !== null, seat: g.seat }));
    for (const g of this.guests) this.say(g, { t: "hall", code: this.code, me: g.id, guests, size: this.size, skill: this.skill, busy: this.stage !== "lobby" });
  }

  /* ---------------------------------- Hearing --------------------------------- */

  private hear(g: Guest, m: ToServer): void {
    const { room } = this;
    const seat = room?.match.seats[g.seat];
    switch (m.t) {
      case "bye":
        return this.leave(g);
      case "set": {
        this.touched = this.time;
        if (typeof m.name === "string") g.name = this.free(cleanName(m.name) || g.name, g);
        if (m.jet !== undefined) g.jet = whole(m.jet, 0, 7, g.jet);
        if (!this.room) {
          if ((m.side === 0 || m.side === 1) && m.side !== g.side && this.guests.filter((x) => x.side === m.side).length < this.most) g.side = m.side;
          if (g.id === this.owner) {
            if (m.size !== undefined) this.size = whole(m.size, 1, this.most, this.size);
            if (m.skill !== undefined) this.skill = whole(m.skill, 0, 2, this.skill) as Skill;
          }
          this.fit();
        }
        return this.tellAll();
      }
      case "start":
        if (g.id === this.owner && this.stage === "lobby") this.start();
        return;
      case "up":
        g.up = true;
        g.fresh = true;
        return;
      case "rest":
        g.resting = true;
        if (room && seat?.alive && room.match.stage === "fight") this.giveToBot(g);
        return;
    }
    if (!room || !seat) return;
    switch (m.t) {
      case "buy":
        if (SHOP.some((s) => s.id === m.i)) room.buy(g.seat, m.i);
        return;
      case "undo":
        room.undo(g.seat);
        return;
      case "ok":
        return room.ready(g.seat);
      case "flares":
        if (room.match.use(g.seat, "flares")) room.flare(g.seat);
        return;
      case "ground":
        if (!seat.bot) room.crash(g.seat);
        return;
      case "fire":
        return this.fire(g, m.k, m.d, whole(m.a, -1, room.wings.length - 1, -1));
      case "m":
        return this.move(g, m);
    }
  }

  private fire(g: Guest, kind: MissileId | "power", d: unknown, after: number): void {
    const room = this.room!;
    if (!KINDS.has(kind) || !numbers(d, 3) || room.match.stage !== "fight" || !room.match.seats[g.seat].alive) return;
    const l = Math.hypot(d[0], d[1], d[2]);
    if (l < 0.5) return;
    if (kind === "power") {
      if (this.time - g.power < POWER) return;
      g.power = this.time;
    } else if (!room.match.use(g.seat, kind)) return;
    const foe = room.wings[after];
    room.launch(g.seat, kind, { x: d[0] / l, y: d[1] / l, z: d[2] / l }, foe?.alive && foe.side !== room.wings[g.seat].side ? after : -1);
  }

  private move(g: Guest, m: ToServer & { t: "m" }): void {
    const room = this.room!;
    const { stage } = room.match;
    const w = room.wings[g.seat];
    const seat = room.match.seats[g.seat];
    if (!numbers(m.p, 11) || (stage !== "fight" && stage !== "result") || !seat.alive) return;
    const [x, y, z, yaw, pitch, roll, speed, wx, wy, wz, flags] = m.p;
    const at = { x, y, z };
    // Somebody who comes back gets the jet where the bot has flown it, and nobody can jump through the arena.
    if (gap(at, w.at) > JUMP || Math.hypot(x - CENTRE.x, z - CENTRE.z) > EDGE + 500 || y < -20 || y > 1400) return;
    g.resting = false;
    if (seat.bot) room.seatPerson(g.seat);
    const dt = Math.max(0.03, this.time - g.moved);
    const turned = Math.atan2(Math.sin(yaw - w.yaw), Math.cos(yaw - w.yaw));
    // What was guessed since the last word is put right within the next moments.
    g.turn = dt < 0.5 ? clamp(g.turn + turned / Math.max(0.1, dt), -1.6, 1.6) * 0.9 : 0;
    g.off = { x: x - w.at.x, y: y - w.at.y, z: z - w.at.z };
    g.moved = this.time;
    w.yaw = yaw;
    w.pitch = clamp(pitch, -1.5, 1.5);
    w.roll = roll;
    w.speed = clamp(speed, 0, 480);
    w.burning = (flags & FLAG.burning) > 0;
    w.circling = flags & FLAG.left ? -1 : flags & FLAG.right ? 1 : 0;
    w.turn = w.circling ? (w.circling * w.speed) / 75 : 0;
    w.stickX = clamp(-g.turn / 1.1, -1, 1);
    const l = Math.hypot(wx, wy, wz);
    if (l > 0.5) Object.assign(w.way, { x: wx / l, y: wy / l, z: wz / l });
    g.gun = numbers(m.g, 3) && stage === "fight" ? { x: m.g[0], y: m.g[1], z: m.g[2] } : null;
    if (stage !== "fight" || !Array.isArray(m.h)) return;
    for (const pair of m.h.slice(0, 5)) {
      if (!numbers(pair, 2)) continue;
      const foe = room.wings[pair[0]];
      const n = Math.min(Math.floor(pair[1]), Math.floor(g.hits));
      if (!foe || n < 1 || foe.side === w.side || gap(foe.at, w.at) > HITS.far) continue;
      g.hits -= n;
      for (let i = 0; i < n; i += 1) room.match.hurt(foe.id, g.seat, "gun", seat.pack.gun ? HURT.strongGun : HURT.gun);
    }
  }

  /* ----------------------------------- Match ---------------------------------- */

  private start(): void {
    const here = this.guests.filter((g) => g.wire);
    for (const g of this.guests) if (!g.wire) this.leave(g);
    this.fit();
    const names = botNames(here.map((g) => g.name), this.random);
    this.cast = [];
    for (const side of [0, 1] as const) {
      const team = here.filter((g) => g.side === side);
      for (const g of team) {
        g.seat = this.cast.length;
        this.cast.push({ name: g.name, side, jet: g.jet, phone: g.phone, bot: false, skill: 1 });
      }
      // Two sorts of jets are enough for the bots: a phone has to build each of them.
      for (let i = team.length; i < this.size; i += 1) this.cast.push({ name: names.pop() ?? `Bot ${i + 1}`, side, jet: here[this.cast.length % here.length].jet, phone: false, bot: true, skill: this.skill });
    }
    this.match += 1;
    this.sky = Math.floor(this.random() * 4);
    this.stage = "load";
    this.begun = this.time;
    this.last = "";
    this.news = [];
    this.events = [];
    this.room = new Room(this.land(), { size: this.size, side: 0, name: "", jet: 0, phone: false, skill: this.skill, jets: [0], cast: this.cast }, this.ears(), this.random);
    for (const g of here) {
      Object.assign(g, { up: false, fresh: true, resting: false, turn: 0, gun: null, hits: 0, power: -99, moved: this.time });
      this.go(g);
    }
    this.tellAll();
  }

  private go(g: Guest): void {
    if (g.seat >= 0) this.say(g, { t: "go", match: this.match, me: g.seat, sky: this.sky, cast: this.cast });
  }

  private ears(): Stage3D {
    const r = (v: number): number => Math.round(v);
    return {
      gun: (by, d) => void this.guns.set(by, d),
      launched: (by, k) => {
        const s = Math.hypot(k.v.x, k.v.y, k.v.z) || 1;
        this.events.push(["launch", by, k.kind, k.id, +(k.v.x / s).toFixed(3), +(k.v.y / s).toFixed(3), +(k.v.z / s).toFixed(3), k.after]);
      },
      blast: (k, cause) => void this.events.push(["blast", k.id, r(k.p.x), r(k.p.y), r(k.p.z), cause]),
      pop: (p) => void this.events.push(["pop", r(p.x), r(p.y), r(p.z)]),
      arc: (a, b) => void this.events.push(["arc", r(a.x), r(a.y), r(a.z), r(b.x), r(b.y), r(b.z)]),
      flares: (by) => void this.events.push(["flares", by]),
      hit: () => undefined,
      dust: () => undefined,
    };
  }

  private giveToBot(g: Guest): void {
    const room = this.room;
    if (!room || room.match.seats[g.seat].bot) return;
    const w = room.wings[g.seat];
    w.circling = w.turn = 0;
    w.speed = Math.max(w.speed, CRUISE * 0.6);
    g.gun = null;
    // Good enough to hold the place, not to win the match.
    room.seatBot(g.seat, 1);
  }

  /** People's jets fly on the way they were last heard of. */
  private coast(room: Room, g: Guest, dt: number): void {
    const w: Wing = room.wings[g.seat];
    if (!w.alive || room.match.seats[g.seat].bot) return;
    if (w.circling) {
      const a = w.turn * dt;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      Object.assign(w.way, { x: w.way.x * c - w.way.z * s, z: w.way.z * c + w.way.x * s });
    } else {
      w.yaw += g.turn * dt;
      nose(w, w.way);
    }
    const k = Math.min(1, dt * 9);
    w.at.x += w.way.x * w.speed * dt + g.off.x * k;
    w.at.y += w.way.y * w.speed * dt + g.off.y * k;
    w.at.z += w.way.z * w.speed * dt + g.off.z * k;
    w.at.y = Math.max(w.at.y, room.land.at(w.at.x, w.at.z) + 6);
    for (const q of ["x", "y", "z"] as const) g.off[q] *= 1 - k;
  }

  /** One step, called `STEPS` times a second in a match and once a second in the lobby. False when the room can be closed. */
  public tick(dt: number): boolean {
    this.time += dt;
    const { time } = this;
    const { room } = this;
    for (const g of [...this.guests]) {
      if (g.wire && time - g.heard > ALIVE * 3.5) {
        // The line is dead, only nobody has said so.
        g.wire.close();
        g.wire = null;
        this.tellAll();
      }
      if (!g.wire && !room && time - g.heard > WAIT.lobby) this.leave(g);
    }
    if (this.guests.length === 0) return false;
    if (!room) {
      if (time - this.touched < WAIT.idle) return true;
      return this.dissolve("idle");
    }
    const people = this.guests.filter((g) => g.wire && g.seat >= 0);
    this.alone = people.length > 0 ? 0 : this.alone + dt;
    if (this.alone > WAIT.empty) return this.dissolve("idle");
    if (this.stage === "load") {
      if (!people.some((g) => g.up) || (!people.every((g) => g.up) && time - this.begun < WAIT.land)) {
        if (time - this.begun > WAIT.land * 3) return this.dissolve("idle");
        return true;
      }
      this.stage = "play";
      this.begun = time;
    }
    const { match } = room;
    for (const g of this.guests) {
      if (g.seat < 0) continue;
      g.hits = Math.min(HITS.most, g.hits + HITS.rate * dt);
      // In the shop there is nothing to hear from a jet.
      if (match.stage === "buy") {
        g.moved = time;
        g.gun = null;
        g.turn = 0;
        Object.assign(g.off, { x: 0, y: 0, z: 0 });
        if (g.wire && g.up && !g.resting && match.seats[g.seat].bot) room.seatPerson(g.seat);
        else if (!g.wire) this.giveToBot(g);
      } else if (match.stage === "fight" && time - g.moved > WAIT.silent) this.giveToBot(g);
      if (match.stage !== "buy") this.coast(room, g, dt);
    }
    room.tick(dt);
    this.news.push(...match.news.splice(0));
    this.sendT -= dt;
    const more = this.news.length > 0 || this.events.length > 0;
    if (this.sendT <= 0 || more) {
      const pause = 1 / (match.stage === "buy" ? SEND.shop : SEND.fight);
      this.sendT = this.sendT > 0 ? pause : Math.max(0, this.sendT + pause);
      this.picture(room);
    }
    if (match.stage !== "over" && time - this.begun < WAIT.match) return true;
    // Back to the lobby, everybody in their place, for another one.
    this.room = null;
    this.stage = "lobby";
    this.touched = time;
    for (const g of this.guests) g.seat = -1;
    this.tellAll();
    return true;
  }

  private dissolve(why: Refusal): false {
    for (const g of this.guests) {
      this.say(g, { t: "no", why });
      g.wire?.close();
    }
    this.guests = [];
    this.room = null;
    this.stage = "lobby";
    return false;
  }

  private picture(room: Room): void {
    const { match } = room;
    const guns = new Map(this.guns);
    for (const g of this.guests) if (g.seat >= 0 && g.gun && !match.seats[g.seat].bot) guns.set(g.seat, g.gun);
    this.guns.clear();
    const b = match.bomb;
    const w: Row[] = match.stage === "buy" ? [] : room.wings.map((x) => row(x, match.seats[x.id], match.seats[x.id].bot, guns.get(x.id) ?? null));
    const base: FromServer = {
      t: "s", k: Math.round(this.time * 1000), w,
      c: [match.left, match.half, b.left, room.flown, b.at.x, b.at.y, b.at.z].map((v) => Math.round(v * 100) / 100),
    };
    if (this.news.length) base.n = this.news;
    if (this.events.length) base.e = this.events;
    const state = stateOf(match);
    const now = JSON.stringify(state);
    const plain = JSON.stringify(now === this.last ? base : { ...base, m: state });
    const full = now === this.last ? JSON.stringify({ ...base, m: state }) : plain;
    this.last = now;
    this.news = [];
    this.events = [];
    for (const g of this.guests) {
      if (!g.up || g.seat < 0) continue;
      g.wire?.send(g.fresh ? full : plain);
      g.fresh = false;
    }
  }
}
