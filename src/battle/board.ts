/** What one player sees of a match in numbers and words: clock, jets left, health, news, player list. */
import type { Room } from "./room";
import { FINDS, HEALTH, type Minutes, type News, type Role, type Stage } from "./rules";
import { RACK } from "../game/rack";

export interface Line {
  id: number;
  text: string;
  /** Who did it and who was hit, each with the team, and with what. */
  by?: { name: string; role: Role };
  who?: { name: string; role: Role };
  with?: string;
  mine: boolean;
}

/** How somebody is: flying, waiting for the next jet, or without one for the rest of the match. */
export type Life = "up" | "back" | "out";

export interface Row {
  id: number;
  name: string;
  me: boolean;
  bot: boolean;
  phone: boolean;
  life: Life;
  downs: number;
  lost: number;
  crates: number;
}

export interface BattleHud {
  /** The land is still being built. */
  loading: boolean;
  /** With friends, on the server. Then the line to it may be broken, and the slowest player is waited for. */
  online: boolean;
  lost: boolean;
  waiting: boolean;
  stage: Stage;
  minutes: Minutes;
  /** Whole seconds on the clock: until the fight, or until the match ends. */
  left: number;
  role: Role;
  /** Jets each team can still lose, mine and theirs, and how many that were at the start. */
  jets: [number, number];
  all: number;
  /** Everybody in the team, mine and theirs. */
  lives: [Life[], Life[]];
  health: number;
  armour: number;
  flares: number;
  gun: boolean;
  /** How many of each missile, in the order of RACK. */
  rack: number[];
  alive: boolean;
  /** Without a jet: seconds until the next one, or 0 when there is none. */
  back: number;
  /** Nothing hurts the new jet yet. */
  safe: boolean;
  /** Whom a player without a jet is watching. */
  watching: string | null;
  /** The zone: outside it, closing just now, and seconds until it closes again (0: never). */
  outside: boolean;
  closing: boolean;
  closes: number;
  news: Line[];
  board: Row[][];
  /** The player list is open. */
  listed: boolean;
  won: boolean;
  /** Nobody won the match. */
  draw: boolean;
  why: "down" | "time";
}

const WORD: Record<string, string> = { gun: "gun", power: "power missile" };
const weapon = (id: string): string => WORD[id] ?? RACK.find((r) => r.id === id)?.name ?? id;

/** Puts a piece of news into words, or null when it is nothing for the list. */
export function report(room: Room, me: number, n: News, id: number): Line | null {
  const { match } = room;
  const tag = (i: number): { name: string; role: Role } => ({ name: match.seats[i].name, role: match.role(match.seats[i].side) });
  if (n.what !== "down") return null;
  const mine = n.by === me || n.who === me;
  if (n.by >= 0) return { id, text: "", by: tag(n.by), who: tag(n.who), with: weapon(n.weapon), mine };
  return { id, text: n.weapon === "zone" ? "stayed outside the zone" : "crashed", who: tag(n.who), mine };
}

/** The name of a crate, as it is shown when somebody has taken it. */
export const findName = (kind: string): string => FINDS.find((f) => f.id === kind)?.name ?? kind;

export function board(room: Room, me: number, more: { loading: boolean; watching: number; listed: boolean; news: Line[]; online: boolean; lost: boolean; waiting: boolean; all: number }): BattleHud {
  const { match } = room;
  const s = match.seats[me];
  const other = s.side === 0 ? 1 : 0;
  const { zone } = match;
  const life = (x: (typeof match.seats)[number]): Life => (x.alive ? "up" : x.wait > 0 ? "back" : "out");
  const sides = [s.side, other] as const;
  return {
    loading: more.loading, online: more.online, lost: more.lost, waiting: more.waiting, stage: match.stage, minutes: match.minutes, left: Math.ceil(match.left), role: match.role(s.side),
    jets: [match.jets[s.side], match.jets[other]], all: more.all, lives: [match.team(s.side).map(life), match.team(other).map(life)],
    health: Math.ceil((s.health / HEALTH) * 100), armour: Math.ceil(s.armour), flares: s.pack.flares, gun: s.pack.gun, rack: RACK.map((r) => s.pack.rack[r.id]),
    alive: s.alive, back: Math.ceil(s.wait), safe: s.alive && s.safe > 0, watching: s.alive || more.watching < 0 ? null : match.seats[more.watching].name,
    outside: match.stage === "fight" && s.alive && match.inside(s.at) < 0, closing: zone.closing, closes: Math.ceil(zone.wait),
    news: more.news, listed: more.listed, won: !match.draw && match.winner === s.side, draw: match.draw, why: match.why,
    board: sides.map((side) =>
      match.team(side).map((x) => ({ id: x.id, name: x.name, me: x.id === me, bot: x.bot, phone: x.phone, life: life(x), downs: x.downs, lost: x.lost, crates: x.crates })).sort((x, y) => y.downs - x.downs || x.lost - y.lost),
    ),
  };
}
