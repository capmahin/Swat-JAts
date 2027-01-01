/**
 * Team Battle as the player sees it: the other jets, the two rings of light, the bomb, bullets and missiles, and
 * what is painted over the picture. What counts is worked out by the room (src/battle), which knows nothing of pictures.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { board, report, type BattleHud, type Line } from "../battle/board";
import { CENTRE, EDGE, RINGS, type Land } from "../battle/place";
import { Away } from "../battle/away";
import type { Line as Net } from "../battle/line";
import { Room, type Settings, type Stage3D } from "../battle/room";
import { type News, type Point, type Role, type Side } from "../battle/rules";
import { GUN_LIFE, meet, MUZZLE, type Rocket } from "../battle/shots";
import type { Wing } from "../battle/wings";
import type { Sfx, SfxName } from "../game/audio";
import { RACK } from "../game/rack";
import { SHIP_COLORS } from "../game/vector";
import { detail } from "./detail";
import { PUFF, type Particles, type Tracers } from "./effects";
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
  /** The player's jet, where the camera is. */
  pos: V3;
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
  /** The player's place has changed at once: for a new round, or to watch somebody else. */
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

const REASON = {
  blast: ["The bomb has exploded", "The bomb has exploded"],
  stopped: ["The bomb was stopped", "The bomb was stopped"],
  time: ["Time is up", "Time is up"],
  down: ["All enemies are down", "Your whole team is down"],
} as const;
const GOLD = new THREE.Color("#ffb43a");
const RED = new THREE.Color("#ff2a1a");
/** The parts of a jet that nobody can make out from afar, and those that are still seen from very far. */
const SMALL = new Set(["trim", "lip", "pilot", "marks", "glass", "metal"]);
const FAR = new Set(["", "hull", "stripe", "edge"]);
/** Seconds the picture stays dark when everybody is put back to the start. */
const DARK = 0.45;

/** One target: three thin hoops of light that turn round each other, and a beam that shows it from afar. */
class Halo {
  public readonly root = new THREE.Group();
  private readonly hoops: THREE.Mesh[] = [];
  private readonly light: THREE.MeshBasicMaterial;
  private readonly beam: THREE.MeshBasicMaterial;
  private glow = 1;

  constructor(at: Point) {
    const soft = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false } as const;
    this.light = new THREE.MeshBasicMaterial(soft);
    this.beam = new THREE.MeshBasicMaterial({ ...soft, side: THREE.DoubleSide });
    for (const [r, tube] of [[150, 2.3], [141, 1.2], [132, 1.2]] as const) {
      const m = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 6, detail.phone ? 72 : 120), this.light);
      this.hoops.push(m);
      this.root.add(m);
    }
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.5, 1500, 10, 1, true).translate(0, 900, 0), this.beam);
    this.root.add(pole);
    for (const o of this.root.children) o.castShadow = o.receiveShadow = false;
    this.root.position.set(at.x, at.y, at.z);
  }

  /** `heat` 0 is a free target, 1 one with the bomb in it, `busy` somebody at work, `beat` the flash of the bomb. */
  public update(time: number, dt: number, heat: number, busy: boolean, beat: number): void {
    this.hoops[0].rotation.set(Math.PI / 2 + Math.sin(time * 0.3) * 0.08, 0, 0);
    this.hoops[1].rotation.set(time * 0.5, time * 0.23, 0);
    this.hoops[2].rotation.set(-time * 0.37, 0.8 + time * 0.31, 0);
    this.glow += ((busy ? 3.4 : 1.7 + heat * 0.6) + beat * 3 - this.glow) * Math.min(1, dt * 9);
    this.light.color.copy(GOLD).lerp(RED, heat).multiplyScalar(this.glow);
    this.beam.color.copy(GOLD).lerp(RED, heat).multiplyScalar(0.12 + this.glow * 0.07);
  }

  public dispose(): void {
    this.root.removeFromParent();
    for (const m of this.root.children) (m as THREE.Mesh).geometry.dispose();
    this.light.dispose();
    this.beam.dispose();
  }
}

/** The bomb: a dark drum in a yellow cage with a lamp at each end. */
function buildBomb(): { root: THREE.Group; lamp: THREE.MeshStandardMaterial; dispose: () => void } {
  const root = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: "#23262c", roughness: 0.4, metalness: 0.8 });
  const cage = new THREE.MeshStandardMaterial({ color: "#f0b41c", roughness: 0.5, metalness: 0.3 });
  const lamp = new THREE.MeshStandardMaterial({ color: "#ff2a1a", emissive: "#ff2a1a", emissiveIntensity: 1 });
  const parts = new Map<THREE.Material, THREE.BufferGeometry[]>([[steel, []], [cage, []], [lamp, []]]);
  const add = (g: THREE.BufferGeometry, m: THREE.Material): void => void parts.get(m)!.push(g);
  add(new THREE.CylinderGeometry(1.5, 1.5, 4.4, 20).rotateX(Math.PI / 2), steel);
  for (const z of [-1.7, 0, 1.7]) add(new THREE.TorusGeometry(1.62, 0.17, 8, 24).translate(0, 0, z), cage);
  for (let i = 0; i < 4; i += 1) add(new THREE.BoxGeometry(0.3, 0.3, 4.2).translate(Math.cos((i * Math.PI) / 2) * 1.62, Math.sin((i * Math.PI) / 2) * 1.62, 0), cage);
  for (const z of [-2.3, 2.3]) add(new THREE.SphereGeometry(0.75, 14, 10).translate(0, 0, z), lamp);
  for (const [m, list] of parts) {
    root.add(new THREE.Mesh(mergeGeometries(list), m));
    for (const g of list) g.dispose();
  }
  return {
    root, lamp,
    dispose: () => {
      root.removeFromParent();
      for (const o of root.children) (o as THREE.Mesh).geometry.dispose();
      for (const m of [steel, cage, lamp]) m.dispose();
    },
  };
}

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
  private readonly halos = RINGS.map((r) => new Halo(r));
  private readonly bomb = buildBomb();
  private news: Line[] = [];
  private newsAt: number[] = [];
  private line = 0;
  private why: BattleHud["why"] = null;
  private beepT = 0;
  private beat = 0;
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
  private safeT = 0;
  private changed = false;
  private readonly a = new V3();
  private readonly b = new V3();
  private readonly c = new V3();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler(0, 0, 0, "YXZ");
  private readonly m = new THREE.Matrix4();
  private readonly tint = new THREE.Color();

  constructor(private readonly host: Host, private readonly land: Land, public readonly settings: Settings) {
    this.room = this.open();
    host.scene.add(this.bomb.root, ...this.halos.map((h) => h.root));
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
    return line ? new Away(this.land, this.settings, view, line as Net) : new Room(this.land, this.settings, view);
  }

  /** The same players once more, from the beginning. */
  public again(): void {
    this.room = this.open();
    this.news = [];
    this.newsAt = [];
    this.why = null;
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

  /** Free to fly and fight. In the shop the jet keeps its place in the formation. */
  public get free(): boolean {
    const { stage } = this.room.match;
    return !this.loading && !this.room.led && (stage === "fight" || stage === "result");
  }

  public get fighting(): boolean {
    return !this.loading && this.room.match.stage === "fight";
  }

  /** The ring in which the player has work to do now, or -1. */
  public get job(): number {
    return this.loading ? -1 : this.room.match.jobFor(this.room.match.seats[ME]);
  }

  /** Everybody gets a jet in the paint of the team. Orange always attacks and blue always defends, so a team that changes jobs changes its paint too. */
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
      c.root.removeFromParent();
      for (const f of c.flames) (f.material as THREE.Material).dispose();
    }
  }

  public craft(id: number): Craft | null {
    return this.crafts[id] ?? null;
  }

  public dispose(): void {
    this.undress();
    for (const h of this.halos) h.dispose();
    this.bomb.dispose();
    this.host.rockets.count = this.host.carriers.count = this.host.beads.mesh.count = this.host.mine.mesh.count = this.host.theirs.mesh.count = 0;
  }

  /** While the land is being built: reads its heights, and shows everything once so that nothing has to be prepared in the fight. */
  public prepare(landed: boolean): void {
    const known = this.land.read(detail.phone ? 12 : 30);
    this.warmed += 1;
    for (const [i, c] of this.crafts.entries()) if (c) this.near(c.root, i);
    this.halos.forEach((h, i) => this.near(h.root, 12 + i));
    this.near(this.bomb.root, 9);
    this.bomb.root.visible = true;
    if (!known || !landed || this.warmed < 8) return;
    const { online } = this;
    if (online) {
      if (!this.ready) this.settings.line!.up();
      this.ready = true;
      online.wait();
      // The slowest player's land has to stand too.
      if (!online.begun) return;
      // The paint of the team, if it has changed jobs before this player came.
      if (online.match.changed) this.dress();
      online.match.news.length = 0;
    }
    this.halos.forEach((h, i) => h.root.position.set(RINGS[i].x, RINGS[i].y, RINGS[i].z));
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

  /** The player has touched the ground. */
  public crash(): boolean {
    if (this.safeT > 0) return false;
    this.safeT = 1.2;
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

  /** The next teammate who still flies. */
  public next(): void {
    const { seats } = this.room.match;
    for (let i = 1; i <= seats.length; i += 1) {
      const s = seats[(Math.max(0, this.watching) + i) % seats.length];
      if (s.id === ME || !s.alive || s.side !== this.mySide) continue;
      if (s.id !== this.watching) this.host.cut(false);
      this.watching = s.id;
      return;
    }
    if (this.watching >= 0) this.host.cut(false);
    this.watching = -1;
  }

  /** Where the camera's jet is while the player has none: behind a teammate, or else round the bomb. Returns yaw, pitch, roll and speed. */
  public follow(time: number, pos: V3): [number, number, number, number] {
    const { match, wings } = this.room;
    if (this.watching < 0 || !match.seats[this.watching].alive) this.next();
    if (this.watching >= 0) {
      const w = wings[this.watching];
      pos.set(w.at.x, w.at.y, w.at.z);
      return [w.yaw, w.pitch, w.circling ? 0 : w.roll, w.speed];
    }
    const at = match.bomb.state === "set" ? RINGS[match.bomb.ring] : null;
    if (at) pos.lerp(this.a.set(at.x, at.y + 10, at.z), 0.04);
    return [time * 0.14, -0.16, 0, 120];
  }

  /** One step of the match and of everything that is seen of it. */
  public update(dt: number, time: number): void {
    const { room, host } = this;
    this.safeT -= dt;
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
    this.target(dt, time);
    this.warn(dt);
    this.newsAt = this.newsAt.map((t) => t + dt);
    while (this.newsAt[0] > 6.5) {
      this.newsAt.shift();
      this.news.shift();
    }
    if (this.flybyT > 0) this.flybyT -= dt;
    else if (room.match.seats[ME].alive) {
      const close = room.wings.find((w) => w.id !== ME && w.alive && this.a.set(w.at.x, w.at.y, w.at.z).distanceTo(host.pos) < 90 && room.match.stage !== "buy");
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
    const seat = (i: number): string => (i === ME ? "You" : match.seats[i].name);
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
    if (n.what === "down") {
      const w = room.wings[n.who];
      const at = this.c.set(w.at.x, w.at.y, w.at.z).clone();
      host.boom(at, 32, "#ff8a4a", this.b.set(w.way.x, w.way.y, w.way.z).multiplyScalar(w.speed).clone());
      host.sound("bigExplode", at, 1);
      if (n.by === ME) {
        this.downT = 0.5;
        host.float(`${match.seats[n.who].name.toUpperCase()} IS DOWN  +300`, "#ffd76a", 17);
        host.sfx.play("powerup");
      }
      if (n.who === ME) {
        host.shake(1.4);
        host.float(n.by < 0 ? "YOU HIT THE GROUND" : `${match.seats[n.by].name.toUpperCase()} GOT YOU`, "#ff7a6c", 20);
      }
    }
    if (n.what === "set") {
      host.sfx.play("klaxon");
      this.beepT = 0;
      const good = match.role(match.seats[n.who].side) === this.role;
      host.banner("The bomb is set", this.role === "ember" ? "Protect it for 40 seconds" : `Fly into ring ${"AB"[match.bomb.ring]} and stop it`, good ? "#ffd76a" : "#ff8a6a", 2.6);
    }
    if (n.what === "stopped") host.sfx.play("gate");
    if (n.what === "drop" && match.seats[n.who].side === this.mySide) host.float(`${seat(n.who).toUpperCase()} LOST THE BOMB`, "#ffb648", 16);
    if (n.what === "pickup" && n.who === ME) host.float("YOU HAVE THE BOMB", "#ffd76a", 18);
    if (n.what === "blast") this.explode();
    if (n.what === "round") {
      this.why = n.why;
      const won = n.winner === this.mySide;
      host.banner(won ? "Round won" : "Round lost", REASON[n.why][won ? 0 : 1], won ? "#a6f7c1" : "#ff8a6a", 4.2);
      host.sfx.play(won ? "levelUp" : "sting");
    }
    if (n.what === "change") {
      this.dress();
      this.changed = true;
    }
    if (n.what !== "stage") return;
    if (n.stage === "buy") {
      this.restart();
      if (this.changed) host.banner("Change of jobs", this.role === "ember" ? "Now you bring the bomb" : "Now you guard A and B", TEAM[this.role].color, 4);
      this.changed = false;
    }
    if (n.stage === "fight") {
      host.sfx.play("start");
      host.banner(match.half > 0 ? `Round ${match.round}` : "Last round" + (match.changed ? "" : " of this half"), this.role === "frost" ? "Keep the bomb out of A and B" : match.bomb.by === ME ? "You have the bomb: fly into ring A or B" : "Bring the bomb to A or B", TEAM[this.role].color, 2.8);
    }
    if (n.stage === "over") host.sfx.play(!match.draw && match.winner === this.mySide ? "levelUp" : "gameOver");
  }

  private explode(): void {
    const { host } = this;
    const r = RINGS[this.room.match.bomb.ring];
    const at = new V3(r.x, r.y, r.z);
    host.boom(at, 120, "#ffb060");
    for (let i = 0; i < 9; i += 1) {
      const w = (i / 9) * Math.PI * 2;
      host.boom(this.b.set(at.x + Math.cos(w) * 110, at.y + Math.sin(w * 2) * 55, at.z + Math.sin(w) * 110).clone(), 46, "#ff7a1f");
    }
    for (let i = 0; i < 60; i += 1) {
      const w = (i / 60) * Math.PI * 2;
      const v = 260 + Math.random() * 190;
      host.fx.add(PUFF.fire, at.x, at.y, at.z, Math.cos(w) * v, Math.random() * 90 - 30, Math.sin(w) * v, 1 + Math.random() * 0.9, 34 + Math.random() * 30, "#ff8a2a");
    }
    host.fx.add(PUFF.glow, at.x, at.y, at.z, 0, 0, 0, 0.7, 420, "#ffd9a0");
    host.flash(1);
    host.shake(1.5);
    host.sound("bigExplode", at, 0.6);
    host.sfx.play("thunder");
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

  /** The way a jet lies in the air. In a ring it flies round while its pilot looks elsewhere. */
  public attitude(w: Wing, out: THREE.Quaternion): THREE.Quaternion {
    if (w.circling) this.e.set(Math.asin(Math.max(-1, Math.min(1, w.way.y))), Math.atan2(-w.way.x, -w.way.z), w.roll);
    else this.e.set(w.pitch, w.yaw, w.roll);
    return out.setFromEuler(this.e);
  }

  private pose(dt: number): void {
    const { host, room } = this;
    for (const w of room.wings) {
      if ((this.burning[w.id] ?? 0) > 0) this.flare(w, dt);
      const c = this.crafts[w.id];
      if (!c) continue;
      c.root.visible = w.alive;
      if (!w.alive) continue;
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

  /** The two rings, and the bomb wherever it is. */
  private target(dt: number, time: number): void {
    const { match, wings } = this.room;
    const b = match.bomb;
    this.beat = Math.max(0, this.beat - dt * 5);
    if (b.state === "set" && match.stage === "fight" && (this.beepT -= dt) <= 0) {
      // Faster and faster.
      this.beepT = Math.max(0.11, Math.min(1, b.left / 26));
      this.beat = 1;
      const r = RINGS[b.ring];
      this.a.set(r.x, r.y, r.z);
      // Heard all over the arena, louder close by.
      this.a.lerp(this.host.pos, 0.55);
      this.host.sound("ui", this.a, b.left < 10 ? 1.9 : 1.5);
    }
    this.halos.forEach((h, i) => {
      const busy = match.seats.some((s) => s.work > 0 && match.ringAt(s.at) === i);
      h.update(time, dt, b.state === "set" && b.ring === i ? 1 : 0, busy, b.ring === i ? this.beat : 0);
    });
    const { root, lamp } = this.bomb;
    const by = b.state === "carried" ? wings[b.by] : null;
    root.visible = b.state !== "gone" && !(by && by.id === ME && !match.seats[ME].alive);
    lamp.emissiveIntensity = 0.6 + this.beat * 7 + (b.state === "dropped" ? 2.5 + Math.sin(time * 9) * 2 : 0);
    if (by) {
      // Slung under the jet.
      this.attitude(by, root.quaternion);
      root.scale.setScalar(0.42);
      root.position.set(by.at.x, by.at.y, by.at.z).add(this.a.set(0, -2.1, 0.8).applyQuaternion(root.quaternion));
    } else {
      root.scale.setScalar(b.state === "set" ? 4.2 : 3);
      root.position.set(b.at.x, b.at.y + Math.sin(time * 1.4) * 2, b.at.z);
      root.rotation.set(0.3, time * 0.7, 0.15);
    }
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

  /** Names of friends, the targets, the bomb, warnings and hits, painted over the picture. */
  public paint(brush: Brush, pos: V3, fwd: V3, speed: number, lock: number): void {
    const { g, W, H, small, pad, time, project, edge, text, mono } = brush;
    const { match, wings } = this.room;
    const me = match.seats[ME];
    const p = new V3();
    const at = new V3();
    const km = (d: number): string => `${(d / 300).toFixed(1)} KM`;
    const inside = (): boolean => p.x > 16 && p.x < W - 16 && p.y > 16 && p.y < H - 16;
    const buy = match.stage === "buy";
    const b = match.bomb;
    const role = this.role;

    // Targets.
    if (!buy) for (const [i, r] of RINGS.entries()) {
      const hot = b.state === "set" && b.ring === i;
      if (b.state === "set" && !hot) continue;
      at.set(r.x, r.y, r.z);
      const d = at.distanceTo(pos);
      const color = hot ? "#ff5a44" : "#ffd76a";
      if (!project(at, p) || !inside()) {
        edge(at, color, `${"AB"[i]} ${km(d)}`);
        continue;
      }
      const s = small ? 11 : 13;
      const y = p.y - Math.min(H * 0.3, ((150 / Math.max(60, d)) * H) / 1.2) - s - 8;
      const top = Math.max(pad ? 74 : 120, y);
      g.fillStyle = "rgba(2,6,14,0.72)";
      g.beginPath();
      for (const [x, v] of [[0, -s * 1.35], [s * 1.35, 0], [0, s * 1.35], [-s * 1.35, 0]]) g.lineTo(p.x + x, top + v);
      g.closePath();
      g.fill();
      g.strokeStyle = color;
      g.lineWidth = 2;
      g.stroke();
      g.font = mono(small ? 12 : 14, 800);
      text("AB"[i], p.x, top + 1, color);
      g.font = mono(small ? 9 : 10, 700);
      text(km(d), p.x, top - s * 1.35 - 9, color);
    }

    // The bomb on its own in the air.
    const close = (q: Point): boolean => Math.hypot(q.x - pos.x, q.y - pos.y, q.z - pos.z) < 1000;
    if (b.state === "dropped" && (role === "ember" || close(b.at))) {
      at.set(b.at.x, b.at.y, b.at.z);
      const label = `BOMB ${km(at.distanceTo(pos))}`;
      if (!project(at, p) || !inside()) edge(at, "#ffb648", label);
      else {
        g.font = mono(11, 800);
        text(label, p.x, p.y - 24, "#ffb648");
        g.strokeStyle = "#ffb648";
        g.lineWidth = 2;
        g.beginPath();
        g.arc(p.x, p.y, 15 + Math.sin(time * 6) * 3, 0, 6.283);
        g.stroke();
      }
    }

    // Friends, through mountains too.
    for (const s of match.seats) {
      if (s.id === ME || !s.alive || s.side !== me.side || (s.id === this.watching && !me.alive)) continue;
      const w = wings[s.id];
      at.set(w.at.x, w.at.y + 9, w.at.z);
      if (!project(at, p) || p.x < 0 || p.x > W || p.y < 0 || p.y > H) continue;
      const d = at.distanceTo(pos);
      const carries = b.state === "carried" && b.by === s.id;
      g.font = mono(small ? 9 : 10.5, 700);
      g.globalAlpha = d > 1500 ? 0.65 : 1;
      text(carries ? `${s.name} · BOMB` : s.name, p.x, p.y - 15, carries ? "#ffd76a" : "#9fe8b4");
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
    }
    if (this.outT > 0 && me.alive) {
      g.font = mono(small ? 13 : 17, 800);
      text("EDGE OF THE BATTLE · TURNING BACK", W / 2, H * 0.3, "#ffd76a");
    }
  }

  /** What the pilot has to know at once: hits, missiles, the work at the bomb. */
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
    const ring = this.job;
    if (ring < 0) return;
    const ember = this.role === "ember";
    const y = H * (pad ? 0.66 : 0.7);
    const r = small ? 21 : 27;
    const k = Math.min(1, me.work / match.workTime(me));
    g.lineWidth = small ? 6 : 8;
    g.strokeStyle = "rgba(2,6,14,0.7)";
    g.beginPath();
    g.arc(W / 2, y, r, 0, 6.283);
    g.stroke();
    g.strokeStyle = ember ? "#ffb43a" : "#7cc8ff";
    g.beginPath();
    g.arc(W / 2, y, r, -1.571, -1.571 + 6.283 * k);
    g.stroke();
    g.font = mono(small ? 12 : 15, 800);
    text((match.workTime(me) - me.work).toFixed(1), W / 2, y + 1, "#ffffff");
    g.font = mono(small ? 11 : 13, 800);
    text(ember ? "SETTING THE BOMB · STAY IN THE RING" : "STOPPING THE BOMB · STAY IN THE RING", W / 2, y + r + (small ? 14 : 18), ember ? "#ffd76a" : "#bfe4ff");
  }

  /** Blips for the radar: enemies in view, friends, and what the match is about. */
  public blips(push: (p: V3, k: number) => void): void {
    const { match, wings } = this.room;
    const b = match.bomb;
    for (const r of RINGS) push(this.a.set(r.x, r.y, r.z), 2);
    if (b.state === "set" || (b.state === "dropped" && this.role === "ember")) push(this.a.set(b.at.x, b.at.y, b.at.z), 1);
    for (const w of wings) {
      if (w.id === ME || !w.alive || w.id === this.watching) continue;
      const friend = w.side === this.mySide;
      if (friend || this.seen(w.id)) push(this.a.set(w.at.x, w.at.y, w.at.z), friend ? 4 : 0);
    }
  }

  /** Whether the player, or whoever the player watches, has this enemy in view. */
  public seen(id: number): boolean {
    const eyes = this.room.match.seats[ME].alive ? ME : this.watching;
    return eyes >= 0 && this.room.sees(eyes, id);
  }

  public get hud(): BattleHud {
    return board(this.room, ME, { loading: this.loading, watching: this.watching, listed: this.listed, news: this.news, why: this.why, online: this.online !== null, lost: this.online?.lost ?? false, waiting: this.ready });
  }
}
