/** What a player's game and the server say to each other. Both sides read this file, so they always speak the same language. */
import type { Skill } from "./bots";
import { FINDS, type Match, type Minutes, type News, type Point, type Seat, type Side, type Stage } from "./rules";
import type { MissileId } from "../game/rack";
import type { Actor } from "./room";
import type { Wing } from "./wings";

/** Goes up when an old game could not understand a new server. */
export const SPEECH = 2;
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
/** Most people in a room, and jets on one side. */
export const MOST = { people: 8, size: 4 };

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
  size: readonly [number, number];
  minutes: Minutes;
  skill: Skill;
  /** A match is running. */
  busy: boolean;
}
export type Refusal = "gone" | "full" | "taken" | "old" | "idle" | "twice";

/* ---------------------------------- Match --------------------------------- */

/** x y z yaw pitch roll speed flags, and where the gun points while it fires. 0 for a jet that is down. */
export type Row = number[] | 0;
export const FLAG = { burning: 1, led: 2, gun: 4 };

export type Happening =
  | ["launch", number, MissileId | "power", number, number, number, number, number]
  | ["blast", number, number, number, number, number]
  | ["pop", number, number, number]
  | ["arc", number, number, number, number, number, number]
  | ["flares", number];

type SeatState = [alive: 0 | 1, health: number, armour: number, rack: number[], flares: number, gear: number, downs: number, lost: number, crates: number];
export interface MatchState {
  stage: Stage;
  jets: [number, number];
  winner: Side;
  draw: boolean;
  why: "down" | "time";
  end: [number, number];
  seats: SeatState[];
  /** Kind, x y z, and whether it is there. */
  crates: Array<[number, number, number, number, 0 | 1]>;
}
export interface Snap {
  t: "s";
  /** Time of the server in milliseconds. */
  k: number;
  w: Row[];
  /** Clocks: seconds left, metres flown in formation, and for each jet the seconds until it is back, or less than 0 while it can't be hurt. */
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
  minutes: Minutes;
  cast: Actor[];
}
export type FromServer = Hall | Go | Snap | { t: "no"; why: Refusal };

export type ToServer =
  | { t: "hi"; v: number; me: string; name: string; phone: boolean; jet: number; make: boolean }
  | { t: "set"; name?: string; side?: Side; jet?: number; size?: readonly [number, number]; minutes?: Minutes; skill?: Skill }
  | { t: "start" | "up" | "flares" | "ground" | "rest" | "alive" | "bye" }
  /** A missile: which one, where to, after whom. */
  | { t: "fire"; k: MissileId | "power"; d: [number, number, number]; a: number }
  /** Where the jet is: x y z yaw pitch roll speed, the way it flies, flags. Where its gun points. Whom its bullets have hit, how often. */
  | { t: "m"; p: number[]; g?: number[]; h?: Array<[number, number]> };

const near = (v: number, k: number): number => Math.round(v * k) / k;
const RACKS: readonly MissileId[] = ["hunter", "swarm", "cluster", "shock", "inferno"];

export function row(w: Wing, s: Seat, led: boolean, gun: Point | null): Row {
  if (!s.alive) return 0;
  const flags = (w.burning ? FLAG.burning : 0) | (led ? FLAG.led : 0) | (gun ? FLAG.gun : 0);
  const out = [near(w.at.x, 10), near(w.at.y, 10), near(w.at.z, 10), near(w.yaw, 1000), near(w.pitch, 1000), near(w.roll, 100), near(w.speed, 1), flags];
  if (gun) out.push(near(gun.x, 1000), near(gun.y, 1000), near(gun.z, 1000));
  return out;
}

export function stateOf(m: Match): MatchState {
  return {
    stage: m.stage, jets: [...m.jets], winner: m.winner, draw: m.draw, why: m.why, end: [m.end.x, m.end.z],
    seats: m.seats.map((s) => [s.alive ? 1 : 0, near(s.health, 10), near(s.armour, 10), RACKS.map((k) => s.pack.rack[k]), s.pack.flares, (s.pack.gun ? 1 : 0) | (s.bot ? 2 : 0), s.downs, s.lost, s.crates]),
    crates: m.crates.map((c) => [FINDS.findIndex((f) => f.id === c.kind), c.at.x, c.at.y, c.at.z, c.wait > 0 ? 0 : 1]),
  };
}

/** Puts what the server says into the match at this screen. `seat` turns the server's numbers of the seats into those used here. */
export function take(m: Match, state: MatchState, seat: (i: number) => number): void {
  Object.assign(m, { stage: state.stage, winner: state.winner, draw: state.draw, why: state.why });
  [m.jets[0], m.jets[1]] = state.jets;
  [m.end.x, m.end.z] = state.end;
  state.seats.forEach(([alive, health, armour, rack, flares, gear, downs, lost, crates], i) => {
    const s = m.seats[seat(i)];
    Object.assign(s, { alive: alive === 1, health, armour, downs, lost, crates, bot: (gear & 2) > 0 });
    RACKS.forEach((k, j) => (s.pack.rack[k] = rack[j]));
    Object.assign(s.pack, { flares, gun: (gear & 1) > 0 });
  });
  m.crates.length = 0;
  for (const [kind, x, y, z, here] of state.crates) m.crates.push({ kind: FINDS[kind].id, at: { x, y, z }, wait: here ? 0 : 1 });
}

/** The clocks that run on between two words of the server. */
export const clocks = (m: Match, flown: number): number[] => [m.left, flown, ...m.seats.map((s) => (s.alive ? -s.safe : s.wait))].map((v) => near(v, 100));

/** The same piece of news with the numbers of the seats used at this screen. */
export function tell(n: News, seat: (i: number) => number): News {
  if (n.what === "hit" || n.what === "down") return { ...n, who: seat(n.who), by: seat(n.by) };
  return "who" in n ? { ...n, who: seat(n.who) } : n;
}
