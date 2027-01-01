/** What a player's game and the server say to each other. Both sides read this file, so they always speak the same language. */
import type { Skill } from "./bots";
import type { Bomb, Item, Match, News, Point, Seat, Side, Stage } from "./rules";
import type { MissileId } from "../game/rack";
import type { Actor } from "./room";
import type { Wing } from "./wings";

/** Goes up when an old game could not understand a new server. */
export const SPEECH = 1;
/** Letters of a room's name. None that look alike. */
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
export const CODE = /^[A-HJ-NP-Z]{5}$/;
export const newCode = (random: () => number = Math.random): string => Array.from({ length: 5 }, () => LETTERS[Math.floor(random() * LETTERS.length)]).join("");
/** What somebody typed or pasted, a code or a whole link, as a code. */
export const readCode = (text: string): string => (/[?&]room=([a-z]{5})/i.exec(text)?.[1] ?? text.replace(/[^a-z]/gi, "").slice(0, 5)).toUpperCase();
/** A name without anything odd in it. */
export const cleanName = (text: unknown): string => String(text ?? "").normalize("NFC").replace(/[^\p{L}\p{M}\p{N} ._-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 12).trim();

/** Players say ten times a second where they are. That, and not time, is what the free plan of the server counts first. */
export const SAY = 0.1;
/** Sign of life while there is nothing to say, in seconds. */
export const ALIVE = 6;
/** Most people in a room, and in one with a phone. */
export const MOST = { people: 10, size: 5, withPhone: { people: 4, size: 2 } };

/* ---------------------------------- Lobby --------------------------------- */

export interface Guest {
  id: number;
  name: string;
  side: Side;
  jet: number;
  phone: boolean;
  owner: boolean;
  /** Connected just now. */
  here: boolean;
  /** In the running match, or -1. */
  seat: number;
}
export interface Hall {
  t: "hall";
  code: string;
  me: number;
  guests: Guest[];
  size: number;
  skill: Skill;
  /** A match is running. */
  busy: boolean;
}
export type Refusal = "gone" | "full" | "taken" | "phones" | "old" | "idle" | "twice";

/* ---------------------------------- Match --------------------------------- */

/** x y z yaw pitch roll speed flags work, and where the gun points while it fires. 0 for a jet that is down. */
export type Row = number[] | 0;
export const FLAG = { burning: 1, left: 2, right: 4, led: 8, gun: 16 };

export type Happening =
  | ["launch", number, MissileId | "power", number, number, number, number, number]
  | ["blast", number, number, number, number, number]
  | ["pop", number, number, number]
  | ["arc", number, number, number, number, number, number]
  | ["flares", number];

type SeatState = [alive: 0 | 1, health: number, armour: number, money: number, rack: number[], flares: number, gear: number, downs: number, lost: number, bombs: number, bought: Array<[Item, number]>];
export interface MatchState {
  stage: Stage;
  round: number;
  score: [number, number];
  changed: boolean;
  winner: Side;
  draw: boolean;
  bomb: Pick<Bomb, "state" | "by" | "ring">;
  seats: SeatState[];
}
export interface Snap {
  t: "s";
  /** Time of the server in milliseconds. */
  k: number;
  w: Row[];
  /** Clocks: stage, half, bomb, metres flown in the shop, and where the bomb is. */
  c: number[];
  m?: MatchState;
  n?: News[];
  e?: Happening[];
}
export interface Go {
  t: "go";
  /** Number of the match, so that somebody who comes back knows whether it is still the same one. */
  match: number;
  me: number;
  sky: number;
  cast: Actor[];
}
export type FromServer = Hall | Go | Snap | { t: "no"; why: Refusal };

export type ToServer =
  | { t: "hi"; v: number; me: string; name: string; phone: boolean; jet: number; make: boolean }
  | { t: "set"; name?: string; side?: Side; jet?: number; size?: number; skill?: Skill }
  | { t: "start" | "up" | "undo" | "ok" | "flares" | "ground" | "rest" | "alive" | "bye" }
  | { t: "buy"; i: Item }
  /** A missile: which one, where to, after whom. */
  | { t: "fire"; k: MissileId | "power"; d: [number, number, number]; a: number }
  /** Where the jet is: x y z yaw pitch roll speed, the way it flies, flags. Where its gun points. Whom its bullets have hit, how often. */
  | { t: "m"; p: number[]; g?: number[]; h?: Array<[number, number]> };

const near = (v: number, k: number): number => Math.round(v * k) / k;
const RACKS: readonly MissileId[] = ["hunter", "swarm", "cluster", "shock", "inferno"];

export function row(w: Wing, s: Seat, led: boolean, gun: Point | null): Row {
  if (!s.alive) return 0;
  const flags = (w.burning ? FLAG.burning : 0) | (w.circling < 0 ? FLAG.left : w.circling > 0 ? FLAG.right : 0) | (led ? FLAG.led : 0) | (gun ? FLAG.gun : 0);
  const out = [near(w.at.x, 10), near(w.at.y, 10), near(w.at.z, 10), near(w.yaw, 1000), near(w.pitch, 1000), near(w.roll, 100), near(w.speed, 1), flags, near(s.work, 100)];
  if (gun) out.push(near(gun.x, 1000), near(gun.y, 1000), near(gun.z, 1000));
  return out;
}

export function stateOf(m: Match): MatchState {
  return {
    stage: m.stage, round: m.round, score: [...m.score], changed: m.changed, winner: m.winner, draw: m.draw,
    bomb: { state: m.bomb.state, by: m.bomb.by, ring: m.bomb.ring },
    seats: m.seats.map((s) => [
      s.alive ? 1 : 0, near(s.health, 10), near(s.armour, 10), s.money, RACKS.map((k) => s.pack.rack[k]), s.pack.flares,
      (s.pack.gun ? 1 : 0) | (s.pack.kit ? 2 : 0) | (s.ready ? 4 : 0) | (s.bot ? 8 : 0), s.downs, s.lost, s.bombs, m.stage === "buy" ? s.bought.map((b) => [b.item, b.had]) : [],
    ]),
  };
}

/** Puts what the server says into the match at this screen. `seat` turns the server's numbers of the seats into those used here. */
export function take(m: Match, state: MatchState, seat: (i: number) => number): void {
  const { seats, bomb, ...rest } = state;
  const { score, ...plain } = rest;
  Object.assign(m, plain);
  [m.score[0], m.score[1]] = score;
  Object.assign(m.bomb, bomb, { by: seat(bomb.by) });
  seats.forEach(([alive, health, armour, money, rack, flares, gear, downs, lost, bombs, bought], i) => {
    const s = m.seats[seat(i)];
    Object.assign(s, { alive: alive === 1, health, armour, money, downs, lost, bombs, ready: (gear & 4) > 0, bot: (gear & 8) > 0, bought: bought.map(([item, had]) => ({ item, had })) });
    RACKS.forEach((k, j) => (s.pack.rack[k] = rack[j]));
    Object.assign(s.pack, { flares, gun: (gear & 1) > 0, kit: (gear & 2) > 0 });
  });
}

/** The same piece of news with the numbers of the seats used at this screen. */
export function tell(n: News, seat: (i: number) => number): News {
  if (n.what === "hit" || n.what === "down") return { ...n, who: seat(n.who), by: seat(n.by) };
  return "who" in n ? { ...n, who: seat(n.who) } : n;
}
