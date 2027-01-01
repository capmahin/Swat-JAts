/**
 * The career of a street racer: where the races are, who rides in them, and what has been won so far.
 * Everything here is plain data, so the menu can show it before the road is built.
 */
import { store } from "../game/portal";
import { craftKind, SHIP_JETS } from "../game/vector";

/** sprint: first at the finish. knockout: the last one at every gate is out. clock: alone against the time. rush: every checkpoint gives a few seconds more, and they must never run out. run: away from the police. duel: one rival. */
export type Kind = "sprint" | "knockout" | "clock" | "rush" | "run" | "duel";
export type Skill = 0 | 1 | 2;
export type Medal = 1 | 2 | 3;

/** A stretch of one of the coast roads. It goes from one place along z to the other. */
export interface Track {
  id: string;
  name: string;
  /** What it looks like, in a few words. */
  land: string;
  road: number;
  from: number;
  to: number;
}

export const TRACKS: readonly Track[] = [
  { id: "center", name: "Lantern Street", land: "City, then hills", road: 2, from: 15080, to: 11200 },
  { id: "centerback", name: "Lantern Street, back", land: "Hills, then the city", road: 2, from: 11200, to: 15080 },
  { id: "ridge", name: "High Ridge", land: "Mountain villages", road: 12, from: 1400, to: 6500 },
  { id: "mile", name: "Foundry Mile", land: "Big city", road: -7, from: -18150, to: -13000 },
  { id: "twin", name: "Twin Towns", land: "City and coast hills", road: 9, from: 5700, to: 1300 },
  { id: "harbour", name: "Harbour Run", land: "Hills, bridge, harbour", road: 8, from: 17150, to: 22700 },
  { id: "storm", name: "Storm Bridge", land: "Mountains and a long bridge", road: 2, from: -7100, to: -2900 },
  { id: "pass", name: "Kestrel Pass", land: "Town, then a mountain pass", road: -2, from: -19500, to: -15300 },
  { id: "foundry", name: "Foundry Mile, back", land: "Big city", road: -7, from: -12900, to: -18100 },
  { id: "ridgeback", name: "High Ridge, back", land: "Mountain villages", road: 12, from: 6450, to: 1350 },
  { id: "long", name: "The Long Road", land: "Mountains, bridge, city", road: 10, from: -4150, to: 2700 },
  { id: "longback", name: "The Long Road, back", land: "City, bridge, mountains", road: 10, from: 2700, to: -4150 },
];
export const trackOf = (id: string): Track => TRACKS.find((t) => t.id === id) ?? TRACKS[0];
export const metres = (t: Track): number => Math.abs(t.to - t.from);

/** One of the riders of the city. `bike` is a place in SHIP_JETS, `paint` one in SHIP_COLORS. */
export interface Racer {
  name: string;
  bike: number;
  paint: number;
  /** How bold the gaps are they go for, 0 to 1. */
  nerve: number;
}
const BIKES = SHIP_JETS.flatMap((_, i) => (craftKind(i) === "bike" ? [i] : []));
const rider = (name: string, bike: number, paint: number, nerve: number): Racer => ({ name, bike: BIKES[bike] ?? BIKES[0], paint, nerve });
export const RACERS = {
  kite: rider("Kite", 2, 0, 0.6),
  marlow: rider("Marlow", 4, 0, 0.5),
  vex: rider("Vex", 9, 9, 0.95),
  juno: rider("Juno", 5, 0, 0.7),
  brick: rider("Brick", 7, 0, 0.35),
  suri: rider("Suri", 10, 0, 0.75),
  pike: rider("Pike", 6, 0, 0.45),
  hex: rider("Hex", 11, 4, 0.8),
  tango: rider("Tango", 8, 0, 0.55),
  nadia: rider("Nadia", 0, 3, 0.65),
  olu: rider("Olu", 1, 0, 0.5),
  farah: rider("Farah", 3, 0, 0.4),
} as const satisfies Record<string, Racer>;
export type RacerId = keyof typeof RACERS;

export interface Race {
  id: string;
  name: string;
  kind: Kind;
  track: string;
  /** One line for the list: what makes it special. */
  note: string;
  rivals: readonly RacerId[];
  /** How fast the rivals are, as a share of what the player's bike does without nitro. In a checkpoint race: how fast the clock wants it to be ridden. */
  pace: number;
  /** How many stars the police begin with, 0 for none. */
  police: number;
  /** How full the road is, 0 to 1. */
  traffic: number;
  /** Number of the weather in LOOKS. */
  sky: number;
  rep: number;
}

export const CAREER: readonly { name: string; races: readonly Race[] }[] = [
  {
    name: "New in town",
    races: [
      { id: "first", name: "First Light", kind: "sprint", track: "center", note: "Three riders, open roads", rivals: ["pike", "brick", "marlow"], pace: 0.9, police: 0, traffic: 0.5, sky: 8, rep: 200 },
      { id: "clock1", name: "Against Time", kind: "clock", track: "ridge", note: "You and the clock", rivals: [], pace: 0.9, police: 0, traffic: 0.5, sky: 6, rep: 250 },
      { id: "rush1", name: "Green Lights", kind: "rush", track: "centerback", note: "Every checkpoint gives you more time", rivals: [], pace: 0.88, police: 0, traffic: 0.5, sky: 3, rep: 250 },
      { id: "knock1", name: "Foundry Knockout", kind: "knockout", track: "mile", note: "The last one at each gate is out", rivals: ["pike", "tango", "brick", "marlow"], pace: 0.94, police: 0, traffic: 0.6, sky: 0, rep: 300 },
      { id: "kite", name: "Duel: Kite", kind: "duel", track: "twin", note: "Beat Kite to be known in town", rivals: ["kite"], pace: 0.98, police: 0, traffic: 0.65, sky: 8, rep: 400 },
    ],
  },
  {
    name: "Known by name",
    races: [
      { id: "heat", name: "Harbour Heat", kind: "sprint", track: "harbour", note: "The police have heard of it", rivals: ["juno", "tango", "suri", "marlow", "pike"], pace: 0.98, police: 1, traffic: 0.65, sky: 6, rep: 350 },
      { id: "run1", name: "Lose Them", kind: "run", track: "pass", note: "Get to the garage before they stop you", rivals: [], pace: 0.84, police: 2, traffic: 0.6, sky: 3, rep: 400 },
      { id: "rush2", name: "Shift Change", kind: "rush", track: "foundry", note: "Everybody drives home, and the clock runs", rivals: [], pace: 0.83, police: 0, traffic: 0.85, sky: 8, rep: 400 },
      { id: "storm", name: "Storm Bridge", kind: "sprint", track: "storm", note: "Rain, wind and no grip", rivals: ["hex", "nadia", "juno", "brick", "suri"], pace: 0.94, police: 0, traffic: 0.6, sky: 2, rep: 400 },
      { id: "marlow", name: "Duel: Juno", kind: "duel", track: "ridgeback", note: "Silent, electric and very quick", rivals: ["juno"], pace: 1, police: 1, traffic: 0.7, sky: 4, rep: 550 },
    ],
  },
  {
    name: "Most feared",
    races: [
      { id: "knock2", name: "Last One Rolling", kind: "knockout", track: "foundry", note: "Knockout with the police behind you", rivals: ["hex", "suri", "nadia", "juno", "kite"], pace: 1.03, police: 2, traffic: 0.75, sky: 0, rep: 500 },
      { id: "clock2", name: "Red Zone", kind: "clock", track: "harbour", note: "Full streets, hard times to beat", rivals: [], pace: 0.97, police: 0, traffic: 1, sky: 8, rep: 500 },
      { id: "rush3", name: "Last Seconds", kind: "rush", track: "long", note: "Short of time, with the police behind you", rivals: [], pace: 0.84, police: 2, traffic: 0.75, sky: 0, rep: 600 },
      { id: "run2", name: "Five Stars", kind: "run", track: "long", note: "Everybody with a siren is after you", rivals: [], pace: 0.86, police: 4, traffic: 0.7, sky: 3, rep: 700 },
      { id: "vex", name: "Duel: Vex", kind: "duel", track: "longback", note: "The fastest rider on the coast", rivals: ["vex"], pace: 1.08, police: 3, traffic: 0.75, sky: 8, rep: 1000 },
    ],
  },
];
export const RACES: readonly Race[] = CAREER.flatMap((t) => t.races);

export const KINDS: Record<Kind, { name: string; goal: string }> = {
  sprint: { name: "Sprint", goal: "Finish in the first three" },
  knockout: { name: "Knockout", goal: "Never be last at a gate" },
  clock: { name: "Time trial", goal: "Beat the clock" },
  rush: { name: "Checkpoints", goal: "Reach each checkpoint before time runs out" },
  run: { name: "Police run", goal: "Reach the garage, don't get caught" },
  duel: { name: "Duel", goal: "Win against one rider" },
};
export const MEDALS: Record<Medal, string> = { 1: "Gold", 2: "Silver", 3: "Bronze" };

/* -------------------------------- What was won ------------------------------- */

export interface Saved {
  skill: Skill;
  rep: number;
  won: Record<string, Medal>;
  /** Best times in seconds. */
  best: Record<string, number>;
  /** When each checkpoint was passed on that best ride. */
  splits: Record<string, number[]>;
}

const KEY = "swatjats.race.v1";

export function loadCareer(): Saved {
  const fresh: Saved = { skill: 0, rep: 0, won: {}, best: {}, splits: {} };
  try {
    const old = JSON.parse(store.getItem(KEY) ?? "null") as Partial<Saved> | null;
    if (!old) return fresh;
    const known = (of: unknown, good: (v: number) => boolean): Record<string, number> =>
      Object.fromEntries(Object.entries((of ?? {}) as Record<string, unknown>).filter(([, v]) => typeof v === "number" && good(v))) as Record<string, number>;
    return {
      skill: old.skill === 1 || old.skill === 2 ? old.skill : 0,
      rep: Math.max(0, Math.round(Number(old.rep) || 0)),
      won: known(old.won, (v) => v === 1 || v === 2 || v === 3) as Record<string, Medal>,
      best: known(old.best, (v) => v > 0 && Number.isFinite(v)),
      splits: Object.fromEntries(Object.entries((old.splits ?? {}) as Record<string, unknown>).filter((e): e is [string, number[]] => Array.isArray(e[1]) && e[1].every((v) => typeof v === "number" && v > 0))),
    };
  } catch {
    return fresh;
  }
}

export function saveCareer(s: Saved): void {
  try {
    store.setItem(KEY, JSON.stringify(s));
  } catch {
    /* It is raced without being remembered. */
  }
}

/** Open are all races up to the last one won, and the one after it. A race that was added later shuts nothing. */
export const openRaces = (s: Saved): number => {
  const last = RACES.reduce((n, r, i) => (s.won[r.id] ? i + 1 : n), 0);
  return Math.min(RACES.length, last + 1);
};

/** Writes down a result. Returns the new record of everything, and how much of a name it made. */
export function enter(s: Saved, race: Race, medal: Medal | 0, time: number, style: number, splits: readonly number[]): { saved: Saved; rep: number; record: boolean; opens: Race | null } {
  const real = RACES.includes(race);
  const before = openRaces(s);
  const old = s.won[race.id];
  const extra = Math.min(300, Math.round(style / 10) * 10);
  // The same medal again is worth a little, a better one the difference.
  const worth = (m: Medal | 0 | undefined): number => (m ? race.rep * [0, 1, 0.7, 0.45][m] : 0);
  const rep = Math.round((medal ? Math.max(worth(medal) - worth(old), race.rep * 0.1) + extra : extra * 0.25) / 5) * 5;
  const record = medal > 0 && (!s.best[race.id] || time < s.best[race.id]);
  const saved: Saved = {
    ...s,
    rep: s.rep + rep,
    won: medal && real ? { ...s.won, [race.id]: Math.min(medal, old ?? 3) as Medal } : s.won,
    best: record ? { ...s.best, [race.id]: Math.round(time * 100) / 100 } : s.best,
    splits: record ? { ...s.splits, [race.id]: splits.map((t) => Math.round(t * 100) / 100) } : s.splits,
  };
  const now = openRaces(saved);
  return { saved, rep, record, opens: now > before ? (RACES[now - 1] ?? null) : null };
}

/** A race put together in the menu. */
export function quickRace(track: string, kind: Kind, police: boolean, skill: Skill): Race {
  const list = (Object.keys(RACERS) as RacerId[]).sort(() => Math.random() - 0.5);
  return {
    id: `quick-${track}-${kind}`, name: trackOf(track).name, kind, track, note: "", rivals: kind === "clock" || kind === "run" || kind === "rush" ? [] : list.slice(0, kind === "duel" ? 1 : 5),
    pace: kind === "rush" ? 0.83 : 0.96 + skill * 0.02, police: police || kind === "run" ? 2 : 0, traffic: 0.7, sky: [8, 6, 0, 3, 4, 2][Math.floor(Math.random() * 6)], rep: 100,
  };
}

/** One line of the result. */
export interface Placed {
  name: string;
  bike: string;
  me: boolean;
  time: number | null;
  out: boolean;
}

/** A checkpoint passed: when, and how many seconds later (+) or earlier (-) than what it is measured with. */
export interface Split {
  time: number;
  gap: number | null;
}

export interface RaceResult {
  won: boolean;
  medal: Medal | 0;
  place: number;
  of: number;
  time: number;
  splits: Split[];
  /** What the gaps are measured with: "your best", "gold", or the name of a rider. */
  to: string;
  /** Seconds that were left in a checkpoint race. */
  left: number;
  /** Why it ended early. */
  why: "" | "caught" | "out" | "time";
  list: Placed[];
  style: number;
  near: number;
  jump: number;
  top: number;
  downs: number;
  rep: number;
  record: boolean;
  opens: string | null;
}

/** What the instruments show of a race. */
export interface RaceHud {
  id: string;
  name: string;
  kind: Kind;
  stage: "load" | "count" | "go" | "over";
  /** 3, 2, 1, and 0 for a moment after the start. */
  count: number;
  place: number;
  of: number;
  time: number;
  /** Seconds left for the next worse medal in a time trial, and which one is still possible. */
  medal: Medal | 0;
  limit: number;
  /** How far along the road everybody is, 0 to 1; the player first. */
  along: number[];
  /** Everybody in the order they ride in, with metres to the player. */
  order: Array<{ name: string; me: boolean; gap: number; out: boolean }>;
  gates: number[];
  /** Checkpoint race: seconds left until the next one, and how many the last one gave. */
  left: number | null;
  more: number;
  /** All checkpoints so far; the last one is shown large for as long as `fresh` is set. */
  splits: Split[];
  to: string;
  fresh: boolean;
  /** The best time so far, 0 for none. */
  best: number;
  focus: number;
  focused: boolean;
  nitro: number;
  burning: boolean;
  jump: boolean;
  heat: number;
  caught: number;
  hint: string;
  result?: RaceResult;
}
