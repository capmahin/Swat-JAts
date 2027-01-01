/** What one player sees of a match in numbers and words: clock, score, money, shop, news, player list. */
import type { Room } from "./room";
import { HEALTH, SHOP, TIME, type Item, type News, type Role, type Stage } from "./rules";
import { RACK } from "../game/rack";

export interface Line {
  id: number;
  /** A jet shot down, or something that happened to the bomb. */
  kind: "down" | "bomb";
  text: string;
  /** Who did it and who was hit, each with the team, and with what. */
  by?: { name: string; role: Role };
  who?: { name: string; role: Role };
  with?: string;
  mine: boolean;
}

export interface Row {
  id: number;
  name: string;
  me: boolean;
  bot: boolean;
  phone: boolean;
  alive: boolean;
  downs: number;
  lost: number;
  bombs: number;
  /** Only known of the own team. */
  money: number | null;
  bomb: boolean;
}

export interface BattleHud {
  /** The land is still being built. */
  loading: boolean;
  /** With friends, on the server. Then the line to it may be broken, and the slowest player is waited for. */
  online: boolean;
  lost: boolean;
  waiting: boolean;
  stage: Stage;
  /** Whole seconds on the clock: of the stage, or of the bomb once it is set. */
  left: number;
  round: number;
  /** Whole seconds left in this half, and whether the teams have changed jobs. */
  half: number;
  second: boolean;
  role: Role;
  /** Mine, theirs. */
  score: [number, number];
  /** Flying, mine and theirs: true for each jet still in the air. */
  flying: [boolean[], boolean[]];
  money: number;
  health: number;
  armour: number;
  flares: number;
  gun: boolean;
  kit: boolean;
  /** How many of each missile, in the order of RACK. */
  rack: number[];
  alive: boolean;
  /** Whom a player without a jet is watching. */
  watching: string | null;
  bomb: "carried" | "dropped" | "set" | "gone";
  /** This player carries the bomb. */
  carrier: boolean;
  /** At work at the bomb: how far, 0 to 1. */
  work: number;
  shop: Array<{ id: Item; no: string | null; bought: number }> | null;
  ready: boolean;
  news: Line[];
  board: Row[][];
  /** The player list is open. */
  listed: boolean;
  /** The last round, or the whole match once the stage is "over". */
  won: boolean;
  /** Nobody won the match. */
  draw: boolean;
  why: "blast" | "stopped" | "time" | "down" | null;
}

const WORD: Record<string, string> = { gun: "gun", power: "power missile", ground: "the ground" };
const weapon = (id: string): string => WORD[id] ?? RACK.find((r) => r.id === id)?.name ?? id;

/** Puts a piece of news into words, or null when it is nothing for the list. */
export function report(room: Room, me: number, n: News, id: number): Line | null {
  const { match } = room;
  const tag = (i: number): { name: string; role: Role } => ({ name: match.seats[i].name, role: match.role(match.seats[i].side) });
  if (n.what === "down") return { id, kind: "down", text: n.by < 0 ? "hit the ground" : "", by: n.by < 0 ? undefined : tag(n.by), who: tag(n.who), with: weapon(n.weapon), mine: n.by === me || n.who === me };
  if (n.what === "set" || n.what === "stopped" || n.what === "drop" || n.what === "pickup") {
    // Who lost the bomb or has it now is nothing for the other team.
    if ((n.what === "drop" || n.what === "pickup") && match.seats[n.who].side !== match.seats[me].side) return null;
    return { id, kind: "bomb", who: tag(n.who), text: { set: "set the bomb", stopped: "stopped the bomb", drop: "lost the bomb", pickup: "picked up the bomb" }[n.what], mine: n.who === me };
  }
  return null;
}

export function board(room: Room, me: number, more: { loading: boolean; watching: number; listed: boolean; news: Line[]; why: BattleHud["why"]; online: boolean; lost: boolean; waiting: boolean }): BattleHud {
  const { match } = room;
  const s = match.seats[me];
  const other = s.side === 0 ? 1 : 0;
  const b = match.bomb;
  const sides = [s.side, other] as const;
  return {
    loading: more.loading, online: more.online, lost: more.lost, waiting: more.waiting, stage: match.stage, left: Math.max(0, Math.ceil(b.state === "set" && match.stage === "fight" ? b.left : match.left)), round: match.round, half: Math.ceil(match.half), second: match.changed, role: match.role(s.side),
    score: [match.score[s.side], match.score[other]],
    flying: [match.seats.filter((x) => x.side === s.side).map((x) => x.alive), match.seats.filter((x) => x.side === other).map((x) => x.alive)],
    money: s.money, health: Math.ceil((s.health / HEALTH) * 100), armour: Math.ceil(s.armour), flares: s.pack.flares, gun: s.pack.gun, kit: s.pack.kit, rack: RACK.map((r) => s.pack.rack[r.id]),
    alive: s.alive, watching: s.alive || more.watching < 0 ? null : match.seats[more.watching].name,
    bomb: b.state, carrier: b.state === "carried" && b.by === me, work: Math.round((s.work / match.workTime(s)) * 25) / 25,
    shop: match.stage === "buy" ? SHOP.map((g) => ({ id: g.id, no: match.refusal(s, g.id), bought: s.bought.filter((x) => x.item === g.id).length })) : null,
    ready: s.ready || match.left <= TIME.ready, news: more.news, listed: more.listed, won: !match.draw && match.winner === s.side, draw: match.draw, why: more.why,
    board: sides.map((side) =>
      match.seats.filter((x) => x.side === side).map((x) => ({ id: x.id, name: x.name, me: x.id === me, bot: x.bot, phone: x.phone, alive: x.alive, downs: x.downs, lost: x.lost, bombs: x.bombs, money: side === s.side ? x.money : null, bomb: side === s.side && b.state === "carried" && b.by === x.id })).sort((x, y) => y.downs - x.downs || x.lost - y.lost),
    ),
  };
}
