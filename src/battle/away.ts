/**
 * A match that runs on the server, as one player's game sees it. The player's own jet is flown here, and so are the
 * hits of its gun, because nobody likes to wait for an answer. All other jets are shown a tenth of a second late, so
 * that there is always a next place to fly to.
 */
import { Room, type Settings, type Stage3D } from "./room";
import { HURT, type Item, type Point, type Weapon } from "./rules";
import { FLAG, SAY, take, tell, type Hall, type Happening, type Row, type Snap } from "./wire";
import { nose, type Wing } from "./wings";
import type { Land } from "./place";
import type { Line } from "./line";
import type { MissileId } from "../game/rack";

/** The player at this screen always has the first seat here, whatever number the server knows him by. */
const ME = 0;
/** Milliseconds the other jets are shown late: at least, and at most on a bad line. */
const LATE = { least: 100, most: 340 };
/** Seconds a jet flies on when nothing more is heard. */
const BLIND = 0.3;

const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
const mixAngle = (a: number, b: number, k: number): number => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

export class Away extends Room {
  private readonly net: Line;
  /** Turns the server's seat into the one here, and back again. */
  private readonly seat: (i: number) => number;
  private past: Array<{ k: number; w: Row[] }> = [];
  /** The server's clock minus this one, and how unsteady the line is, in milliseconds. */
  private ahead = -Infinity;
  private shaky = 20;
  private late = 160;
  private sayT = 0;
  private aim: Point | null = null;
  private aimT = 0;
  private readonly claims = new Map<number, number>();
  /** Until when each of the others fires, and the time to its next bullet. */
  private readonly firing: Array<{ dir: Point | null; t: number }>;
  private resting = false;
  private taken = false;
  private hall: Hall | null = null;
  /** The server has sent the first picture of the match. */
  public begun = false;

  constructor(land: Land, settings: Settings, view: Stage3D, line: Line) {
    super(land, { ...settings, line, cast: swap(settings.cast ?? [], line.go!.me) }, view);
    this.net = line;
    const me = line.go!.me;
    this.seat = (i) => (i === me ? ME : i === ME ? me : i);
    this.firing = this.wings.map(() => ({ dir: null, t: 0 }));
    this.match.news.length = 0;
  }

  /** The line to the server is broken just now. */
  public get lost(): boolean {
    return this.net.state !== "on";
  }

  /** The player has opened the menu: a bot flies until it is closed. */
  public rest(on: boolean): void {
    if (this.resting === on) return;
    this.resting = on;
    if (on) this.net.say({ t: "rest" });
    this.led = on || this.taken;
  }

  /* ------------------------------- What the player does ------------------------------- */

  public override buy(id: number, item: Item): boolean {
    // Shown at once. What the server answers counts.
    const ok = super.buy(id, item);
    if (ok) this.net.say({ t: "buy", i: item });
    return ok;
  }

  public override undo(id: number): Item | null {
    const item = super.undo(id);
    if (item) this.net.say({ t: "undo" });
    return item;
  }

  public override ready(id: number): void {
    this.match.seats[id].ready = true;
    this.net.say({ t: "ok" });
  }

  public override crash(): void {
    this.net.say({ t: "ground" });
  }

  public override gun(by: number, dir: Point, from?: Point): void {
    super.gun(by, dir, from);
    if (by !== ME) return;
    const l = Math.hypot(dir.x, dir.y, dir.z);
    this.aim = { x: dir.x / l, y: dir.y / l, z: dir.z / l };
    this.aimT = 0.2;
  }

  public override launch(_by: number, kind: MissileId | "power", dir: Point, after: number): void {
    const r = (v: number): number => Math.round(v * 1000) / 1000;
    this.net.say({ t: "fire", k: kind, d: [r(dir.x), r(dir.y), r(dir.z)], a: after < 0 ? -1 : this.seat(after) });
  }

  public override flare(): void {
    this.net.say({ t: "flares" });
  }

  /** A bullet has hit a jet on this screen. Only those of the player count, and the server hears of them. */
  protected override struck(who: number, by: number, weapon: Weapon, _amount: number, at: Point): void {
    this.view.hit(who, by, at);
    if (by !== ME || weapon !== "gun" || this.match.stage !== "fight") return;
    this.claims.set(who, (this.claims.get(who) ?? 0) + 1);
    this.match.news.push({ what: "hit", who, by, weapon, amount: this.match.seats[ME].pack.gun ? HURT.strongGun : HURT.gun });
  }

  /* -------------------------------- What the server says ------------------------------- */

  private read(): void {
    if (this.hall !== this.net.hall) {
      // Somebody new may sit where a bot was.
      this.hall = this.net.hall;
      for (const g of this.hall?.guests ?? []) if (g.seat >= 0) Object.assign(this.match.seats[this.seat(g.seat)] ?? {}, { name: g.name, phone: g.phone });
    }
    for (const s of this.net.snaps.splice(0)) this.hear(s);
  }

  private hear(s: Snap): void {
    const { match } = this;
    const now = performance.now();
    const ahead = s.k - now;
    // The quickest word of late tells best how the clocks differ.
    if (this.ahead === -Infinity || Math.abs(ahead - this.ahead) > 3000) this.ahead = ahead;
    this.shaky = mix(this.shaky, Math.min(400, Math.abs(this.ahead - ahead)), 0.06);
    this.ahead = Math.max(this.ahead - 0.4, ahead);
    const was = { stage: match.stage, round: match.round, changed: match.changed };
    if (s.m) {
      take(match, s.m, this.seat);
      match.seats.forEach((x, i) => (this.wings[i].alive = x.alive));
    }
    const [left, half, bomb, flown, x, y, z] = s.c;
    match.left = left;
    match.half = half;
    match.bomb.left = bomb;
    if (match.bomb.state !== "carried") Object.assign(match.bomb.at, { x, y, z });
    if (match.stage === "buy") {
      if (Math.abs(this.gone - flown) > 30 || was.stage !== "buy") this.gone = flown;
      else this.gone = mix(this.gone, flown, 0.15);
    }
    if (s.w.length > 0) {
      this.past.push({ k: s.k, w: s.w });
      if (this.past.length > 24) this.past.shift();
      const mine = s.w[this.seat(ME)];
      this.taken = Array.isArray(mine) && (mine[7] & FLAG.led) > 0;
    } else {
      this.past.length = 0;
      this.taken = false;
    }
    for (const n of s.n ?? []) {
      const here = tell(n, this.seat);
      // The player has seen the own hits already.
      if (here.what === "hit" && here.by === ME && here.weapon === "gun") continue;
      match.news.push(here);
    }
    // Somebody who came late, or was away, still has to hear that a round has begun.
    if (s.m && (match.stage !== was.stage || match.round !== was.round) && !s.n?.some((n) => n.what === "stage")) {
      if (match.changed !== was.changed) match.news.push({ what: "change" });
      match.news.push({ what: "stage", stage: match.stage });
    }
    for (const e of s.e ?? []) this.happen(e);
    this.begun = true;
  }

  private happen(e: Happening): void {
    switch (e[0]) {
      case "launch": {
        const [, by, kind, id, x, y, z, after] = e;
        const seat = this.seat(by);
        const w = this.wings[seat];
        this.view.launched(seat, this.shots.launch(w, kind, { x, y, z }, after < 0 ? -1 : this.seat(after), this.wings, id));
        return;
      }
      case "blast": {
        const [, id, x, y, z, cause] = e;
        const r = this.shots.end(id);
        if (!r) return;
        const hit = cause < 0 ? -1 : this.seat(cause);
        // Where the jet is on this screen, or else the fire would stand beside it.
        r.p = hit >= 0 ? { ...this.wings[hit].at } : { x, y, z };
        return this.view.blast(r, hit);
      }
      case "pop":
        return this.view.pop({ x: e[1], y: e[2], z: e[3] });
      case "arc":
        return this.view.arc({ x: e[1], y: e[2], z: e[3] }, { x: e[4], y: e[5], z: e[6] });
      case "flares":
        return super.flare(this.seat(e[1]));
    }
  }

  /** In the same places as on the server, or else jets would jump when the round begins. */
  protected override order(id: number): number {
    return this.seat?.(id) ?? id;
  }

  /* ------------------------------------- Time ------------------------------------- */

  /** Waits for the first picture, while the land is being built. */
  public wait(): void {
    this.read();
  }

  public override tick(dt: number): void {
    this.time += dt;
    this.read();
    const { match } = this;
    this.led = this.resting || this.taken;
    match.half = Math.max(0, match.half - (match.stage === "over" ? 0 : dt));
    if (match.stage === "buy") this.parade(dt);
    else this.others(dt);
    if (match.stage === "fight" && match.bomb.state === "set") match.bomb.left = Math.max(0, match.bomb.left - dt);
    else if (match.stage !== "over") match.left = Math.max(0, match.left - dt);
    for (const w of this.wings) Object.assign(match.seats[w.id].at, w.at);
    if (match.bomb.state === "carried" && match.bomb.by >= 0) Object.assign(match.bomb.at, this.wings[match.bomb.by].at);
    this.watch();
    if (match.stage !== "buy") this.shots.tick(dt, this.wings);
    this.speak(dt);
  }

  /** Puts everybody where the server saw them a moment ago. */
  private others(dt: number): void {
    const { past } = this;
    if (past.length === 0) return;
    const want = Math.min(LATE.most, LATE.least + this.shaky * 2.2);
    this.late += Math.max(-dt * 40, Math.min(dt * 120, want - this.late));
    const t = performance.now() + this.ahead - this.late;
    let i = past.length - 1;
    while (i > 0 && past[i].k > t) i -= 1;
    const a = past[i];
    const b = past[i + 1] ?? null;
    for (const w of this.wings) {
      const from = a.w[this.seat(w.id)];
      const s = this.match.seats[w.id];
      if (!from) continue;
      const fire = this.firing[w.id];
      if (w.id === ME) {
        // Work at the bomb is counted on the server.
        const last = past[past.length - 1].w[this.seat(ME)];
        if (last) s.work = this.match.jobFor(s) < 0 ? 0 : Math.max(last[8], Math.min(last[8] + 0.35, s.work + dt));
        if (!this.led) continue;
      } else s.work = from[8];
      const to = (b && b.w[this.seat(w.id)]) || null;
      const k = b && to ? Math.max(0, Math.min(1, (t - a.k) / Math.max(1, b.k - a.k))) : 0;
      this.place(w, from, to, k, to ? 0 : Math.max(0, Math.min(BLIND, (t - a.k) / 1000)));
      fire.dir = from[7] & FLAG.gun ? { x: from[9], y: from[10], z: from[11] } : null;
      if (!fire.dir || !w.alive || this.match.stage !== "fight") {
        fire.t = 0;
        continue;
      }
      if (w.id === ME) continue;
      for (fire.t -= dt; fire.t <= 0; fire.t += 0.125) super.gun(w.id, fire.dir);
    }
  }

  private place(w: Wing, a: number[], b: number[] | null, k: number, on: number): void {
    const flags = a[7];
    w.burning = (flags & FLAG.burning) > 0;
    w.circling = flags & FLAG.left ? -1 : flags & FLAG.right ? 1 : 0;
    w.yaw = b ? mixAngle(a[3], b[3], k) : a[3];
    w.pitch = b ? mix(a[4], b[4], k) : a[4];
    w.roll = b ? mixAngle(a[5], b[5], k) : a[5];
    w.speed = b ? mix(a[6], b[6], k) : a[6];
    w.turn = w.circling ? (w.circling * w.speed) / 75 : 0;
    if (b) {
      const d = { x: b[0] - a[0], y: b[1] - a[1], z: b[2] - a[2] };
      const l = Math.hypot(d.x, d.y, d.z);
      if (w.circling && l > 1) Object.assign(w.way, { x: d.x / l, y: d.y / l, z: d.z / l });
    }
    if (!w.circling) nose(w, w.way);
    w.at.x = (b ? mix(a[0], b[0], k) : a[0]) + w.way.x * w.speed * on;
    w.at.y = (b ? mix(a[1], b[1], k) : a[1]) + w.way.y * w.speed * on;
    w.at.z = (b ? mix(a[2], b[2], k) : a[2]) + w.way.z * w.speed * on;
  }

  /** Tells the server where the jet is, ten times a second and only while it flies. */
  private speak(dt: number): void {
    this.aimT -= dt;
    this.sayT -= dt;
    const { stage, seats } = this.match;
    if (this.resting || this.sayT > 0 || (stage !== "fight" && stage !== "result") || !seats[ME].alive) return;
    this.sayT = Math.max(0, this.sayT + SAY);
    const w = this.wings[ME];
    const r = (v: number, k: number): number => Math.round(v * k) / k;
    const flags = (w.burning ? FLAG.burning : 0) | (w.circling < 0 ? FLAG.left : w.circling > 0 ? FLAG.right : 0);
    const p = [r(w.at.x, 10), r(w.at.y, 10), r(w.at.z, 10), r(w.yaw, 1000), r(w.pitch, 1000), r(w.roll, 100), r(w.speed, 1), r(w.way.x, 1000), r(w.way.y, 1000), r(w.way.z, 1000), flags];
    const g = this.aim && this.aimT > 0 ? [r(this.aim.x, 1000), r(this.aim.y, 1000), r(this.aim.z, 1000)] : undefined;
    const h = this.claims.size ? [...this.claims].map(([who, n]): [number, number] => [this.seat(who), n]) : undefined;
    this.claims.clear();
    this.net.say({ t: "m", p, g, h });
  }
}

function swap<T>(list: readonly T[], me: number): T[] {
  const out = [...list];
  [out[0], out[me]] = [out[me], out[0]];
  return out;
}
