/**
 * Team Battle as the player sees it: the other jets, the zone, the crates, bullets and missiles, and what is
 * painted over the picture. What counts is worked out by the room (src/battle), which knows nothing of pictures.
 */
import * as THREE from "three";
import { board, findName, report, type BattleHud, type Line } from "../battle/board";
import { CENTRE, EDGE, type Land } from "../battle/place";
import { Away } from "../battle/away";
import type { Line as Net } from "../battle/line";
import { Room, SWEEP, type Settings, type Stage3D } from "../battle/room";
import { FINDS, jetsFor, type News, type Point, type Role, type Side } from "../battle/rules";
import { GUN_LIFE, meet, MUZZLE, type Rocket } from "../battle/shots";
import type { Wing } from "../battle/wings";
import type { Sfx, SfxName } from "../game/audio";
import { RACK } from "../game/rack";
import { SHIP_COLORS } from "../game/vector";
import { Arena3D } from "./arena";
import { detail } from "./detail";
import { PUFF, type Particles, type Tracers } from "./effects";
import type { Falls } from "./falls";
import type { Craft, Hangar } from "./models";
import type { Beads } from "./rockets";

const V3 = THREE.Vector3;
type V3 = THREE.Vector3;

/** What the engine lends. */
export interface Host {
  scene: THREE.Scene;
  camera: THREE.Camera;
  hangar: Hangar;
  fx: Particles;
  sfx: Sfx;
  mine: Tracers;
  theirs: Tracers;
  rockets: THREE.InstancedMesh;
  carriers: THREE.InstancedMesh;
  beads: Beads;
  /** The player's jet, where the camera is, and its picture. */
  pos: V3;
  own(): THREE.Object3D;
  /** Jets on their way down. */
  falls: Falls;
  flames(c: Craft, power: number): void;
  boom(at: V3, size: number, color: string, drift?: V3): void;
  bolt(from: V3, to: V3, width: number, life: number): void;
  sound(name: SfxName, at: V3, pitch: number): void;
  shake(k: number): void;
  /** The red rim of a hit, 0 to 1. */
  hurt(k: number): void;
  flash(k: number): void;
  float(text: string, color: string, size: number): void;
  banner(title: string, sub: string, color: string, life: number): void;
  /** The player's place has changed at once: for a new jet, or to watch somebody else. */
  cut(far: boolean): void;
  /** The player's jet gets this paint. */
  wear(paint: number): void;
}

/** What the engine's paint over the picture is done with. */
export interface Brush {
  g: CanvasRenderingContext2D;
  W: number;
  H: number;
  small: boolean;
  /** The touch controls are on screen. */
  pad: boolean;
  time: number;
  project(at: V3, out: V3): boolean;
  /** An arrow at the edge of the sight for what is out of the picture. */
  edge(at: V3, color: string, label: string): void;
  text(s: string, x: number, y: number, color: string): void;
  mono(size: number, weight?: number): string;
}

/** The player is always the first to sit down. */
export const ME = 0;
export const TEAM: Record<Role, { name: string; color: string; paint: number }> = {
  ember: { name: "Ember", color: "#ff9a4a", paint: SHIP_COLORS.findIndex((c) => c.id === "ember") },
  frost: { name: "Frost", color: "#7cc8ff", paint: SHIP_COLORS.findIndex((c) => c.id === "frost") },
};

/** The parts of a jet that nobody can make out from afar, and those that are still seen from very far. */
const SMALL = new Set(["trim", "lip", "pilot", "marks", "glass", "metal"]);
const FAR = new Set(["", "hull", "stripe", "edge"]);
/** Seconds the picture stays dark when the player is put somewhere else. */
const DARK = 0.45;
/** Seconds a jet may fall: the next one is there after five. */
const FALL = 3.2;

export class Battle {
  public room: Room;
  /** True until the land stands and everything has been drawn once. */
  public loading = true;
  /** How much of the picture has come out of the dark, 0 to 1. */
  public shade = 0;
  /** Whom a player without a jet is watching, or -1. */
  public watching = -1;
  /** The player list is held open. */
  public listed = false;
  private readonly crafts: Array<Craft | null> = [];
  private readonly arena: Arena3D;
  private news: Line[] = [];
  private newsAt: number[] = [];
  private line = 0;
  /** Jets each team had at the start. */
  private all = 0;
  private warnT = 0;
  private smokeT = 0;
  private gunT = 0;
  private flybyT = 2;
  /** Seconds the mark of a hit stays, and hits taken: from where, and how long ago. */
  private hitT = 0;
  private downT = 0;
  private readonly blows: Array<{ from: V3; t: number }> = [];
  private readonly burning: number[] = [];
  private outT = 0;
  private dark = 0;
  private warmed = 0;
  /** The land stands here, and the others are waited for. */
  private ready = false;
  private readonly a = new V3();
  private readonly b = new V3();
  private readonly c = new V3();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler(0, 0, 0, "YXZ");
  private readonly m = new THREE.Matrix4();
  private readonly tint = new THREE.Color();

  constructor(private readonly host: Host, private readonly land: Land, public readonly settings: Settings) {
    this.room = this.open();
    this.arena = new Arena3D(host.scene);
    this.dress();
  }

  private open(): Room {
    const { host } = this;
    const at = (p: Point): V3 => this.a.set(p.x, p.y, p.z).clone();
    const view: Stage3D = {
      gun: (by) => {
        if (by === ME) return;
        const w = this.room.wings[by];
        host.fx.add(PUFF.glow, w.at.x + w.way.x * 11, w.at.y + w.way.y * 11, w.at.z + w.way.z * 11, w.way.x * w.speed * 1.4, w.way.y * w.speed * 1.4, w.way.z * w.speed * 1.4, 0.05, 1.7, w.side === this.mySide ? "#9fdcff" : "#ffb070");
        const p = at(w.at);
        if (this.gunT > 0 || p.distanceTo(host.pos) > 1100) return;
        this.gunT = 0.07;
        host.sound("enemyShoot", p, 1);
      },
      launched: (by, r) => {
        const w = this.room.wings[by];
        host.fx.add(PUFF.glow, w.at.x, w.at.y, w.at.z, w.way.x * w.speed, w.way.y * w.speed, w.way.z * w.speed, 0.22, 15, "#ff7a3a");
        if (by === ME) host.sfx.play("missile", r.kind === "inferno" || r.kind === "power" ? 0.65 : 1);
        else host.sound("missile", at(w.at), 1);
      },
      flares: (by) => {
        this.burning[by] = 0.7;
        host.sound("burner", at(this.room.wings[by].at), 1.6);
      },
      hit: (who, by, p) => {
        const hit = at(p);
        host.fx.add(PUFF.glow, hit.x, hit.y, hit.z, 0, 0, 0, 0.1, 6, "#ffd9a0");
        for (let i = 0; i < 3; i += 1) host.fx.add(PUFF.spark, hit.x, hit.y, hit.z, (Math.random() - 0.5) * 60, (Math.random() - 0.5) * 60, (Math.random() - 0.5) * 60, 0.3, 0.3, "#ffc060");
        if (who !== ME && by !== ME) host.sound("hit", hit, 1);
      },
      blast: (r, cause) => this.blast(r, cause),
      pop: (p) => {
        const o = at(p);
        host.boom(o, 18, "#a8ff6a");
        host.fx.add(PUFF.glow, o.x, o.y, o.z, 0, 0, 0, 0.18, 30, "#d8ff9a");
        host.sound("explode", o, 0.8);
      },
      arc: (from, to) => host.bolt(at(from), at(to), 2.4, 0.6),
      dust: (p, wet) => {
        if (Math.hypot(p.x - host.pos.x, p.z - host.pos.z) > 1400) return;
        if (!wet) return host.fx.add(PUFF.smoke, p.x, p.y + 2, p.z, 0, 12, 0, 0.9, 5, "#8a7a62");
        for (let j = 0; j < 2; j += 1) host.fx.add(PUFF.spray, p.x, 0, p.z, (Math.random() - 0.5) * 6, 9 + Math.random() * 13, (Math.random() - 0.5) * 6, 0.9, 2, "#ffffff");
      },
    };
    const { line } = this.settings;
    const room = line ? new Away(this.land, this.settings, view, line as Net) : new Room(this.land, this.settings, view);
    this.all = jetsFor(room.match.minutes, [room.match.team(0).length, room.match.team(1).length]);
    return room;
  }

  /** The same players once more, from the beginning. */
  public again(): void {
    this.room = this.open();
    this.news = [];
    this.newsAt = [];
    this.watching = -1;
    this.dress();
    this.restart();
  }

  public get mySide(): Side {
    return this.room.match.seats[ME].side;
  }

  public get role(): Role {
    return this.room.match.role(this.mySide);
  }

  /** The player's own jet in the room. */
  public get mine(): Wing {
    return this.room.wings[ME];
  }

  /** The match runs on the server, and goes on whatever this player does. */
  public get online(): Away | null {
    return this.room instanceof Away ? this.room : null;
  }

  /** Free to fly. Before the fight the jet keeps its place in the formation. */
  public get free(): boolean {
    return !this.loading && !this.room.led && this.room.match.stage !== "ready";
  }

  public get fighting(): boolean {
    return !this.loading && this.room.match.stage === "fight";
  }

  /** Everybody gets a jet in the paint of the team. */
  private dress(): void {
    this.undress();
    this.host.wear(TEAM[this.role].paint);
    for (const s of this.room.match.seats) {
      if (s.id === ME) {
        this.crafts.push(null);
        continue;
      }
      const craft = this.host.hangar.player(s.jet, TEAM[this.room.match.role(s.side)].paint);
      craft.root.traverse((o) => (o.castShadow = false));
      this.host.scene.add(craft.root);
      this.crafts.push(craft);
    }
  }

  private undress(): void {
    for (const c of this.crafts.splice(0)) {
      if (!c) continue;
      this.host.falls.drop(c.root);
      c.root.removeFromParent();
      for (const f of c.flames) (f.material as THREE.Material).dispose();
    }
  }

  public craft(id: number): Craft | null {
    return this.crafts[id] ?? null;
  }

  public dispose(): void {
    this.undress();
    this.arena.dispose();
    this.host.rockets.count = this.host.carriers.count = this.host.beads.mesh.count = this.host.mine.mesh.count = this.host.theirs.mesh.count = 0;
  }

  /** While the land is being built: reads its heights, and shows everything once so that nothing has to be prepared in the fight. */
  public prepare(landed: boolean): void {
    const known = this.land.read(detail.phone ? 12 : 30);
    this.warmed += 1;
    for (const [i, c] of this.crafts.entries()) if (c) this.near(c.root, i);
    this.arena.update(this.warmed * 0.02, 0.02, this.room.match.zone, this.room.match.crates, this.host.camera.getWorldDirection(this.a).multiplyScalar(160).add(this.host.camera.position));
    if (!known || !landed || this.warmed < 8) return;
    const { online } = this;
    if (online) {
      if (!this.ready) this.settings.line!.up();
      this.ready = true;
      online.wait();
      // The slowest player's land has to stand too.
      if (!online.begun) return;
      online.match.news.length = 0;
    }
    this.loading = false;
    this.restart();
  }

  private near(o: THREE.Object3D, i: number): void {
    const d = this.host.camera.getWorldDirection(this.a);
    o.position.copy(this.host.camera.position).addScaledVector(d, 90 + i * 14);
  }

  private restart(): void {
    this.dark = DARK;
    this.shade = 0;
    this.outT = 0;
    this.blows.length = 0;
    this.watching = -1;
    this.room.shots.clear();
    this.host.cut(true);
  }

  /** The player has hit the ground or the sea. False when that does not count just now. */
  public crash(): boolean {
    if (!this.fighting) return false;
    this.room.crash(ME);
    return true;
  }

  /** Steers back before the edge of the arena is reached. */
  public fence(pos: V3, yaw: number, stick: number): number {
    const [x, z] = [pos.x - CENTRE.x, pos.z - CENTRE.z];
    const far = Math.hypot(x, z);
    if (far < EDGE - 250 || x * -Math.sin(yaw) + z * -Math.cos(yaw) < 0) return stick;
    const off = Math.atan2(x, z) - yaw;
    const turn = Math.max(-1, Math.min(1, -Math.atan2(Math.sin(off), Math.cos(off)) * 2));
    const k = Math.min(1, (far - EDGE + 250) / 250);
    this.outT = 0.8;
    return stick * (1 - k) + turn * k;
  }

  /** The player has no jet left, and not just for a moment. */
  public get out(): boolean {
    const me = this.room.match.seats[ME];
    return !me.alive && me.wait <= 0;
  }

  /** The next teammate who still flies, for somebody who has no jet left. */
  public next(): void {
    const { seats } = this.room.match;
    for (let i = 1; this.out && i <= seats.length; i += 1) {
      const s = seats[(Math.max(0, this.watching) + i) % seats.length];
      if (s.id === ME || !s.alive || s.side !== this.mySide) continue;
      if (s.id !== this.watching) this.host.cut(false);
      this.watching = s.id;
      return;
    }
    this.watching = -1;
  }

  /** Where the camera's jet is while the player has none: behind a teammate, or else where the own jet came down. Returns yaw, pitch, roll and speed. */
  public follow(time: number, pos: V3): [number, number, number, number] {
    const { match, wings } = this.room;
    if (this.watching < 0 || !match.seats[this.watching].alive) this.next();
    if (this.watching >= 0) {
      const w = wings[this.watching];
      pos.set(w.at.x, w.at.y, w.at.z);
      return [w.yaw, w.pitch, w.roll, w.speed];
    }
    const y = this.land.at(pos.x, pos.z) + 30;
    pos.y += (y - pos.y) * 0.03;
    return [time * 0.2, -0.22, 0, 60];
  }

  /** One step of the match and of everything that is seen of it. */
  public update(dt: number, time: number): void {
    const { room, host } = this;
    this.gunT -= dt;
    this.outT = Math.max(0, this.outT - dt);
    this.hitT = Math.max(0, this.hitT - dt);
    this.downT = Math.max(0, this.downT - dt);
    for (let i = this.blows.length - 1; i >= 0; i -= 1) if ((this.blows[i].t += dt) > 1.1) this.blows.splice(i, 1);
    if ((this.dark -= dt) <= 0) this.shade = Math.min(1, this.shade + dt * 2.6);
    // At few pictures a second in two steps, so that bullets and pilots stay exact.
    const n = dt > 0.021 ? 2 : 1;
    for (let i = 0; i < n; i += 1) room.tick(dt / n);
    for (const news of room.match.news.splice(0)) this.hear(news);
    this.smokeT += dt;
    this.pose(dt);
    this.draw();
    this.arena.update(time, dt, room.match.zone, room.match.crates);
    this.warn(dt);
    this.newsAt = this.newsAt.map((t) => t + dt);
    while (this.newsAt[0] > 6.5) {
      this.newsAt.shift();
      this.news.shift();
    }
    if (this.flybyT > 0) this.flybyT -= dt;
    else if (room.match.seats[ME].alive) {
      const close = room.wings.find((w) => w.id !== ME && w.alive && this.a.set(w.at.x, w.at.y, w.at.z).distanceTo(host.pos) < 90 && room.match.stage !== "ready");
      if (close) {
        host.sound("flyby", this.a, 1);
        this.flybyT = 1.6;
      }
    }
  }

  private hear(n: News): void {
    const { host, room } = this;
    const { match } = room;
    const line = report(room, ME, n, this.line);
    if (line) {
      this.line += 1;
      this.news = [...this.news, line].slice(-5);
      this.newsAt = [...this.newsAt, 0].slice(-5);
    }
    if (n.what === "hit") {
      if (n.by === ME) {
        this.hitT = 0.16;
        host.sfx.play("hit", n.weapon === "gun" ? 1.15 : 0.8);
      }
      if (n.who !== ME) return;
      host.hurt(Math.min(1, 0.25 + n.amount / 45));
      host.shake(Math.min(1.1, 0.25 + n.amount / 50));
      host.sfx.play("hurt", n.weapon === "gun" ? 1.3 : 0.9);
      const from = room.wings[n.by];
      if (from) this.blows.push({ from: new V3(from.at.x, from.at.y, from.at.z), t: 0 });
    }
    if (n.what === "down") this.down(n.who, n.by, n.weapon);
    if (n.what === "back" && n.who === ME) {
      this.restart();
      const { jets } = match;
      const left = jets[this.mySide];
      host.banner("New jet", left === 1 ? "The last one of your team" : `Your team has ${left} jets left`, TEAM[this.role].color, 2);
    }
    if (n.what === "out" && n.who === ME && match.jets[this.mySide] > 0) host.float("NO JET LEFT FOR YOU", "#ffb648", 18);
    if (n.what === "crate") {
      const { at, way, speed } = room.wings[n.who];
      const color = FINDS.find((f) => f.id === n.kind)!.color;
      host.fx.add(PUFF.glow, at.x, at.y, at.z, way.x * speed, way.y * speed, way.z * speed, 0.25, 26, color);
      if (n.who === ME) {
        host.float(findName(n.kind).toUpperCase(), color, 18);
        host.sfx.play("powerup");
      }
    }
    if (n.what === "zone") {
      host.float("THE ZONE IS CLOSING", "#ff7a9a", 18);
      host.sfx.play("klaxon", 1.2);
    }
    if (n.what !== "stage") return;
    if (n.stage === "fight") {
      const [mine, theirs] = [match.team(this.mySide).length, match.team((1 - this.mySide) as Side).length];
      host.sfx.play("start");
      host.banner("Shoot them all down", mine < theirs ? "You are fewer, so your jets have more armour" : `Each team has ${this.all} ${this.all === 1 ? "jet" : "jets"}`, TEAM[this.role].color, 3);
    }
    if (n.stage === "over") host.sfx.play(!match.draw && match.winner === this.mySide ? "levelUp" : "gameOver");
  }

  /** A jet is lost: on the ground at once, in the air it burns and falls. */
  private down(who: number, by: number, weapon: string): void {
    const { host, room } = this;
    const { seats } = room.match;
    const w = room.wings[who];
    const at = new V3(w.at.x, w.at.y, w.at.z);
    const drift = new V3(w.way.x, w.way.y, w.way.z).multiplyScalar(w.speed);
    const root = who === ME ? host.own() : this.crafts[who]!.root;
    const end = (p: V3): void => {
      host.boom(p.clone(), 34, "#ff8a4a");
      host.sound("bigExplode", p, 1);
      host.shake(Math.max(0, Math.min(1.2, 1.3 - p.distanceTo(host.pos) / 500)));
    };
    if (weapon === "ground") end(at);
    else {
      host.boom(at, 20, "#ff8a4a", drift);
      host.sound("explode", at, 0.8);
      host.falls.add(root, drift, FALL, end);
    }
    if (by === ME) {
      this.downT = 0.5;
      host.float(`${seats[who].name.toUpperCase()} IS DOWN`, "#ffd76a", 17);
      host.sfx.play("powerup");
    }
    if (who !== ME) return;
    host.shake(1.4);
    const sea = this.land.at(w.at.x, w.at.z) < 1;
    host.float(weapon === "ground" ? (sea ? "YOU HIT THE SEA" : "YOU HIT THE GROUND") : by < 0 ? "YOU STAYED OUTSIDE THE ZONE" : `${seats[by].name.toUpperCase()} GOT YOU`, "#ff7a6c", 20);
  }

  private blast(r: Rocket, cause: number): void {
    const { host } = this;
    const at = new V3(r.p.x, r.p.y, r.p.z);
    const glow = (size: number, color: string, life: number): void => host.fx.add(PUFF.glow, at.x, at.y, at.z, 0, 0, 0, life, size, color);
    if (r.kind === "swarm") {
      host.boom(at, 12, "#ffb04a");
      glow(24, "#e06bff", 0.2);
      return host.sound("explode", at, 1.4);
    }
    host.shake(Math.max(0.1, Math.min(1, 1.2 - at.distanceTo(host.pos) / 700)));
    host.sound("bigExplode", at, r.kind === "hunter" ? 1.2 : 1);
    if (r.kind === "cluster") {
      host.boom(at, 24, "#a8ff6a");
      glow(55, "#d8ff9a", 0.22);
    } else if (r.kind === "shock") {
      host.boom(at, 24, "#9fd0ff");
      glow(90, "#8fc4ff", 0.4);
      host.flash(cause === ME ? 0.8 : 0.35);
      host.sound("thunder", at, 1);
      for (let i = 0; i < 6; i += 1) host.bolt(at, this.b.copy(at).add(this.c.set((Math.random() - 0.5) * 280, (Math.random() - 0.4) * 240, (Math.random() - 0.5) * 280)).clone(), 1.6, 0.3 + Math.random() * 0.4);
    } else if (r.kind === "inferno") {
      host.boom(at, 62, "#ff7a1f");
      glow(150, "#ffb060", 0.4);
      for (let i = 0; i < 36; i += 1) {
        const w = (i / 36) * Math.PI * 2;
        const v = 190 + Math.random() * 140;
        host.fx.add(PUFF.fire, at.x, at.y, at.z, Math.cos(w) * v, Math.random() * 90 - 30, Math.sin(w) * v, 0.8 + Math.random() * 0.7, 24 + Math.random() * 20, "#ff8a2a");
      }
    } else {
      host.boom(at, 32, "#ff5a2a");
      glow(70, "#ffd76a", 0.25);
    }
  }

  private attitude(w: Wing, out: THREE.Quaternion): THREE.Quaternion {
    return out.setFromEuler(this.e.set(w.pitch, w.yaw, w.roll));
  }

  private pose(dt: number): void {
    const { host, room } = this;
    for (const w of room.wings) {
      if ((this.burning[w.id] ?? 0) > 0) this.flare(w, dt);
      const c = this.crafts[w.id];
      if (!c) continue;
      if (!w.alive) {
        if (!host.falls.has(c.root)) c.root.visible = false;
        continue;
      }
      host.falls.drop(c.root);
      c.root.visible = true;
      c.root.position.set(w.at.x, w.at.y, w.at.z);
      if (detail.phone) this.lighten(c, w);
      this.attitude(w, c.root.quaternion);
      const k = w.burning ? 4.4 : w.speed > 200 ? 2 : 1;
      host.flames(c, k);
      const { health } = room.match.seats[w.id];
      if (health < 40 && Math.random() < dt * (health < 20 ? 34 : 16)) host.fx.add(PUFF.smoke, w.at.x, w.at.y, w.at.z, 0, 5, 0, 1.5, 3.2, "#23262e");
    }
  }

  /** Phones draw only what can be seen of a jet: nothing behind a mountain, and far away without its small parts. */
  private lighten(c: Craft, w: Wing): void {
    const d = c.root.position.distanceTo(this.host.camera.position);
    if (d > 400 && w.side !== this.mySide && (this.room.match.seats[ME].alive || this.watching >= 0) && !this.seen(w.id)) {
      c.root.visible = false;
      return;
    }
    for (const o of c.root.children) o.visible = d < 260 || (d < 800 ? !SMALL.has(o.name) : FAR.has(o.name));
  }

  /** Burning magnesium thrown down and back. */
  private flare(w: Wing, dt: number): void {
    const was = this.burning[w.id];
    this.burning[w.id] = was - dt;
    // One pair every tenth of a second.
    if (Math.floor(was * 10) === Math.floor((was - dt) * 10)) return;
    for (const s of [-1, 1]) {
      const [x, z] = [-w.way.z * s * 38, w.way.x * s * 38];
      const v = w.speed * 0.35;
      for (const [kind, life, size, color] of [[PUFF.glow, 1.5, 9, "#fff0c0"], [PUFF.spark, 1.6, 1.6, "#ffe9a0"], [PUFF.smoke, 2.2, 3.4, "#d8d8d8"]] as const) this.host.fx.add(kind, w.at.x - w.way.x * 9, w.at.y - 2, w.at.z - w.way.z * 9, w.way.x * v + x, -34, w.way.z * v + z, life, size, color);
    }
  }

  /** Bullets and missiles. */
  private draw(): void {
    const { host, room } = this;
    const { mine, theirs, fx } = host;
    mine.begin();
    theirs.begin();
    for (const b of room.shots.bullets) {
      const v = this.b.set(b.v.x, b.v.y, b.v.z);
      // Two guns side by side whose streams meet.
      const wide = 2.6 * Math.max(0, 1 - (GUN_LIFE - b.life) * 2.4);
      const l = Math.hypot(v.x, v.z) || 1;
      const pen = b.side === this.mySide ? mine : theirs;
      for (const s of wide > 0.3 ? [-1, 1] : [0]) pen.push(this.a.set(b.p.x - (v.z / l) * wide * s, b.p.y, b.p.z + (v.x / l) * wide * s), v, 0.44, 9);
    }
    mine.end();
    theirs.end();
    let n = 0;
    let big = 0;
    const puff = this.smokeT >= 0.016;
    if (puff) this.smokeT = 0;
    host.beads.begin();
    for (const r of room.shots.rockets) {
      const heavy = r.kind !== "swarm";
      const color = RACK.find((x) => x.id === r.kind)?.color ?? "#ff3b2a";
      const p = this.a.set(r.p.x, r.p.y, r.p.z);
      const dir = this.b.set(r.v.x, r.v.y, r.v.z).normalize();
      const size = heavy ? 2.4 : 1;
      if (puff) {
        const k = heavy ? 2.3 : 1;
        const turn = r.life * 21;
        const l = Math.hypot(dir.x, dir.z) || 1;
        fx.add(PUFF.smoke, p.x, p.y, p.z, (-dir.z / l) * Math.cos(turn) * 5 * k, Math.sin(turn) * 5 * k, (dir.x / l) * Math.cos(turn) * 5 * k, heavy ? 1.8 : 1.1, 1.9 * k, this.haze(color));
        if (heavy) fx.add(PUFF.spark, p.x - dir.x * 20, p.y - dir.y * 20, p.z - dir.z * 20, r.v.x * 0.12 + (Math.random() - 0.5) * 44, r.v.y * 0.12 + (Math.random() - 0.5) * 44, r.v.z * 0.12 + (Math.random() - 0.5) * 44, 0.4, 0.4, color);
      }
      this.q.setFromUnitVectors(this.c.set(0, 0, -1), dir);
      host.beads.push(p, this.q, size, color);
      this.m.compose(p, this.q, this.c.setScalar(size));
      this.tint.set(color);
      const [mesh, at] = r.kind === "cluster" && big < 8 ? [host.carriers, big++] : n < 64 ? [host.rockets, n++] : [null, 0];
      mesh?.setMatrixAt(at, this.m);
      mesh?.setColorAt(at, this.tint);
    }
    host.beads.end();
    host.rockets.count = n;
    host.carriers.count = big;
    for (const m of [host.rockets, host.carriers]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }

  private readonly hazes = new Map<string, string>();
  private haze(color: string): string {
    let h = this.hazes.get(color);
    if (!h) this.hazes.set(color, (h = `#${new THREE.Color("#efe6cc").lerp(new THREE.Color(color), 0.5).getHexString()}`));
    return h;
  }

  /** Beeps faster the nearer a missile is. */
  private warn(dt: number): void {
    const d = this.danger;
    if (d > 1100) {
      this.warnT = 0;
      return;
    }
    if ((this.warnT -= dt) > 0) return;
    this.warnT = Math.max(0.08, Math.min(0.5, d / 1600));
    this.host.sfx.play("chargeReady", 1.7);
  }

  /** How near the next missile is that follows the player. */
  public get danger(): number {
    return this.fighting && this.room.match.seats[ME].alive ? this.room.shots.danger(ME, this.mine.at) : Infinity;
  }

  /** Where a bullet fired now would meet this jet. */
  public meeting(w: Wing, from: V3, speed: number, out: V3): V3 {
    const p = meet(from, w, MUZZLE + speed, this.spotted);
    return out.set(p.x, p.y, p.z);
  }
  private readonly spotted: Point = { x: 0, y: 0, z: 0 };

  /** Names of friends, crates, where enemies were last, warnings and hits, painted over the picture. */
  public paint(brush: Brush, pos: V3, fwd: V3, speed: number, lock: number): void {
    const { g, W, H, small, pad, time, project, edge, text, mono } = brush;
    const { match, wings } = this.room;
    const me = match.seats[ME];
    const p = new V3();
    const at = new V3();
    const km = (d: number): string => `${(d / 300).toFixed(1)} KM`;
    const inside = (): boolean => p.x > 16 && p.x < W - 16 && p.y > 16 && p.y < H - 16;
    const fight = match.stage === "fight";

    // The nearest crates this player has room for.
    if (fight && me.alive) {
      const near = match.crates.filter((c) => c.wait <= 0 && match.wants(me, c.kind)).map((c) => ({ c, d: Math.hypot(c.at.x - pos.x, c.at.y - pos.y, c.at.z - pos.z) })).filter((x) => x.d < 1900).sort((x, y) => x.d - y.d);
      for (const { c, d } of near.slice(0, small ? 2 : 4)) {
        if (!project(at.set(c.at.x, c.at.y, c.at.z), p) || !inside()) continue;
        const goods = FINDS.find((f) => f.id === c.kind)!;
        const y = p.y + Math.min(60, ((20 / Math.max(30, d)) * H) / 1.2) + 14;
        g.globalAlpha = d > 1100 ? 0.7 : 1;
        g.font = mono(small ? 9 : 10.5, 800);
        text(goods.name.toUpperCase(), p.x, y, goods.color);
        g.font = mono(small ? 8 : 9, 700);
        text(km(d), p.x, y + 12, "#ffffff");
      }
      g.globalAlpha = 1;
    }

    // Where the big radar has found those who are out of sight.
    if (fight) {
      const k = Math.max(0.3, 1 - (this.room.swept / SWEEP) * 0.7);
      let nearest = Infinity;
      let away: { at: V3; d: number } | null = null;
      for (const s of match.seats) {
        const m = this.room.marks[s.id];
        if (!m || !s.alive || s.side === me.side) continue;
        if (this.seen(s.id)) {
          nearest = 0;
          continue;
        }
        at.set(m.x, m.y, m.z);
        const d = at.distanceTo(pos);
        if (!project(at, p) || !inside()) {
          if (d < nearest) [nearest, away] = [d, { at: at.clone(), d }];
          continue;
        }
        nearest = 0;
        g.globalAlpha = k;
        g.strokeStyle = "#ff6a5a";
        g.lineWidth = 1.6;
        g.beginPath();
        for (const [x, y] of [[0, -8], [8, 0], [0, 8], [-8, 0]]) g.lineTo(p.x + x, p.y + y);
        g.closePath();
        g.stroke();
        g.font = mono(small ? 8 : 9, 700);
        text(km(d), p.x, p.y - 15, "#ff9a8c");
        g.globalAlpha = 1;
      }
      // An arrow only when no enemy is in the picture.
      if (away && nearest > 0 && me.alive) edge(away.at, "#ff9a8c", km(away.d));
    }

    // Friends, through mountains too.
    for (const s of match.seats) {
      if (s.id === ME || !s.alive || s.side !== me.side || (s.id === this.watching && !me.alive)) continue;
      const w = wings[s.id];
      at.set(w.at.x, w.at.y + 9, w.at.z);
      if (!project(at, p) || p.x < 0 || p.x > W || p.y < 0 || p.y > H) continue;
      const d = at.distanceTo(pos);
      g.font = mono(small ? 9 : 10.5, 700);
      g.globalAlpha = d > 1500 ? 0.65 : 1;
      text(s.name, p.x, p.y - 15, "#9fe8b4");
      g.fillStyle = "#9fe8b4";
      g.beginPath();
      g.moveTo(p.x - 5, p.y - 7);
      g.lineTo(p.x + 5, p.y - 7);
      g.lineTo(p.x, p.y - 1);
      g.fill();
      g.globalAlpha = 1;
    }

    if (me.alive && this.free) {
      // Where to shoot: a small ring that runs ahead of the enemy in the sights.
      const foe = wings[lock];
      if (foe?.alive && this.room.sees(ME, lock)) {
        const d = Math.hypot(foe.at.x - pos.x, foe.at.y - pos.y, foe.at.z - pos.z);
        if (d < 1000 && project(this.meeting(foe, pos, speed, at), p) && inside()) {
          const near = d < 750;
          g.strokeStyle = near ? "#ffe04a" : "rgba(255,224,74,0.5)";
          g.lineWidth = 2;
          g.beginPath();
          g.arc(p.x, p.y, small ? 9 : 11, 0, 6.283);
          g.stroke();
          g.fillStyle = g.strokeStyle;
          g.beginPath();
          g.arc(p.x, p.y, 2.2, 0, 6.283);
          g.fill();
        }
      }
      this.signs(brush, fwd);
      const off = match.inside(pos);
      if (fight && off < 0) {
        const { zone } = match;
        edge(at.set(zone.x, pos.y, zone.z), "#ff7a9a", km(-off));
        const y = H * (pad ? 0.22 : 0.2);
        g.font = mono(small ? 14 : 18, 800);
        if (Math.sin(time * 9) > -0.5) text("OUTSIDE THE ZONE", W / 2, y, "#ff5a7e");
        g.font = mono(small ? 10 : 12, 700);
        text(`FLY BACK · ${Math.ceil(-off)} M`, W / 2, y + (small ? 16 : 21), "#ffffff");
      }
    }
    if (this.outT > 0 && me.alive && match.inside(pos) >= 0) {
      g.font = mono(small ? 13 : 17, 800);
      text("EDGE OF THE BATTLE · TURNING BACK", W / 2, H * 0.3, "#ffd76a");
    }
  }

  /** What the pilot has to know at once: hits and missiles. */
  private signs({ g, W, H, small, pad, time, text, mono }: Brush, fwd: V3): void {
    const { match } = this.room;
    const me = match.seats[ME];
    const unit = Math.min(W, H);
    if (this.hitT > 0 || this.downT > 0) {
      const s = this.downT > 0 ? 17 : 11;
      g.strokeStyle = this.downT > 0 ? "#ff5a44" : "#ffffff";
      g.lineWidth = this.downT > 0 ? 3.5 : 2.4;
      g.beginPath();
      for (const [x, y] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        g.moveTo(W / 2 + x * s * 0.45, H / 2 + y * s * 0.45);
        g.lineTo(W / 2 + x * s, H / 2 + y * s);
      }
      g.stroke();
    }
    // From which side a hit came: up is ahead.
    const look = Math.atan2(fwd.x, -fwd.z);
    for (const blow of this.blows) {
      const w = Math.atan2(blow.from.x - this.host.pos.x, -(blow.from.z - this.host.pos.z)) - look - Math.PI / 2;
      g.globalAlpha = Math.max(0, 1 - blow.t / 1.1);
      g.strokeStyle = "#ff3a2a";
      g.lineWidth = small ? 5 : 7;
      g.beginPath();
      g.arc(W / 2, H / 2, unit * 0.23, w - 0.3, w + 0.3);
      g.stroke();
    }
    g.globalAlpha = 1;
    const d = this.danger;
    if (d < 1100 && Math.sin(time * 18) > -0.35) {
      g.font = mono(small ? 15 : 20, 800);
      const y = H * (pad ? 0.27 : 0.3);
      text("MISSILE BEHIND YOU", W / 2, y, "#ff5a44");
      g.font = mono(small ? 11 : 13, 700);
      text(me.pack.flares > 0 ? (pad ? "TAP FLARES" : "PRESS E FOR FLARES") : "TURN HARD", W / 2, y + (small ? 18 : 24), "#ffffff");
    }
  }

  /** Blips for the radar: enemies in view or where they were last, friends, and crates nearby. */
  public blips(push: (p: V3, k: number) => void): void {
    const { match, wings, marks } = this.room;
    const { pos } = this.host;
    for (const c of match.crates) if (c.wait <= 0 && Math.hypot(c.at.x - pos.x, c.at.z - pos.z) < 1600) push(this.a.set(c.at.x, c.at.y, c.at.z), 2);
    for (const w of wings) {
      if (w.id === ME || !w.alive || w.id === this.watching) continue;
      const friend = w.side === this.mySide;
      if (friend || this.seen(w.id)) push(this.a.set(w.at.x, w.at.y, w.at.z), friend ? 4 : 0);
      else {
        const m = marks[w.id];
        if (m) push(this.a.set(m.x, m.y, m.z), 5);
      }
    }
  }

  /** Whether the player, or whoever the player watches, has this enemy in view. */
  public seen(id: number): boolean {
    const eyes = this.room.match.seats[ME].alive ? ME : this.watching;
    return eyes >= 0 && this.room.sees(eyes, id);
  }

  public get hud(): BattleHud {
    return board(this.room, ME, { loading: this.loading, watching: this.watching, listed: this.listed, news: this.news, all: this.all, online: this.online !== null, lost: this.online?.lost ?? false, waiting: this.ready });
  }
}
