/**
 * Narrative layer.
 *
 * The story is told diegetically: radio transmissions (comms toasts), sector
 * banner tags, and the mission log. No lore walls stop the flying.
 *
 * The Ash Shelf, a drowned industrial archipelago under a perpetual storm deck.
 * You are Vesper-4, a disgraced night-patrol pilot on solo cleanup duty.
 * Lantern guides you from Carrier Oakhaven. The Choir — automated black-wing
 * interceptors that mimic fallen pilots' voices — hunts anyone who strays off
 * the beacon corridors. One of those voices is Vesper-2. Your wingman.
 */

import { TITLE } from "./edition";

export interface StoryBeat {
  /** Short uppercase tag shown in the sector banner. */
  tag: string;
  /** Radio speaker for the comms toast. */
  speaker: string;
  /** Transmission body. */
  text: string;
}

export const STORY_TITLE = TITLE.toUpperCase();

export const STORY_PROLOGUE: readonly string[] = [
  "The Ash Shelf: a drowned industrial archipelago smothered by a storm deck that never lifts. Pilots navigate by lighthouse radio beacons and lightning flashes, or they don't come home.",
  "You are Vesper-4, night patrol — kept on solo cleanup duty after you refused to fire on a civilian distress flare three winters ago. Disgraced. Expendable. Still flying.",
  "Lantern, your handler at Carrier Oakhaven, is a calm, tired voice on the radio. The deeper you fly into the storm, the more her guidance lags — and the more it contradicts itself.",
  "The Choir are automated black-wing interceptors built to mimic fallen pilots' voices and engine signatures. They broadcast your missing wingman's callsign to lure the living off the safe corridors until the fuel runs dry. Six hidden jammer buoys keep their song alive. Silence them all, and the deck itself may burn away.",
];

const SECTOR_BEATS: readonly StoryBeat[] = [
  {
    tag: "FALSE DISTRESS",
    speaker: "LANTERN",
    text: "Deck lights out in ten, Vesper-4. Ceiling's down to four hundred meters, so trust the needle, not the glass. A rogue relay buoy is squawking your old wing's callsign — go shut it up before someone answers.",
  },
  {
    tag: "GHOST SIGNAL",
    speaker: "VESPER-2",
    text: "—if anybody's up there, don't climb into the white. It's listening to how you bank—",
  },
  {
    tag: "STATIC ON THE NEEDLE",
    speaker: "LANTERN",
    text: "Buoy's dead, and whatever wears Two's voice just got louder. Jammer buoys are spliced into this corridor, Four. Hunt the static spikes.",
  },
  {
    tag: "THE DEAD CORRIDOR",
    speaker: "LANTERN",
    text: "Salvage tanker coming through your corridor. Three lighthouses, all flickering wrong. Keep her lit and keep her moving.",
  },
  {
    tag: "EVERY LIGHT IS A MOUTH",
    speaker: "VESPER-2",
    text: "The towers lie, Four. Every light is a mouth, every beam a hand herding you into the kill box. Don't follow them down.",
  },
  {
    tag: "CORRIDOR OF TRAPS",
    speaker: "LANTERN",
    text: "Third lighthouse is dark and the tanker barely made it. They're not shooting at you anymore. They're steering you.",
  },
  {
    tag: "STATIC SPLIT",
    speaker: "LANTERN",
    text: "Central relay barge, dead ahead. Bomb it immediately, Vesper-4. That is an order. Do not acknowledge the ghost channel.",
  },
  {
    tag: "THE MANIFEST IS A LIE",
    speaker: "VESPER-2",
    text: "The manifest is a lie, Four. We're alive in the barge's belly — kept breathing so it can record our voices live. Don't shoot. Please don't shoot.",
  },
  {
    tag: "SIXTY SECONDS",
    speaker: "LANTERN",
    text: "Ignore the static. The barge burns in sixty seconds, with or without you. …Vesper-4? Why are you still reading me on a three-second delay?",
  },
  {
    tag: "EYE OF THE SHELF",
    speaker: "VESPER-2",
    text: "Above the ceiling, Four. Pale moonlight. Cantor-01 is awake — it flies like you because it learned from you. Break your own habits, or it will bury you in them.",
  },
  {
    tag: "AFTER THE EYE",
    speaker: "LANTERN",
    text: "Whatever you chose up there, the Shelf remembers. Fly the outer dark, Vesper-4. I'll keep a light on — if it's still me answering.",
  },
  {
    tag: "THE LONG PATROL",
    speaker: "VESPER-4",
    text: "This is Vesper-4, still on patrol. If anyone hears a familiar voice up here: check the needle before you answer it.",
  },
];

const LOOP_BEATS: readonly StoryBeat[] = [
  {
    tag: "THE LONG PATROL",
    speaker: "VESPER-4",
    text: "Still flying the Shelf. Still answering ghosts with gunfire. Somebody has to keep the beacons honest.",
  },
  {
    tag: "STATIC WEATHER",
    speaker: "LANTERN",
    text: "Storm's thickening and my charts are lying in new places. Trust the needle, Four. Trust nothing with my voice unless I say 'lantern down'.",
  },
  {
    tag: "THE CHOIR, AGAIN",
    speaker: "THE CHOIR",
    text: "VESPER-FOUR. WE KEPT YOUR WINGMAN'S LAST WORDS WARM FOR YOU. COME CLOSER AND HEAR THEM.",
  },
];

/** Number of scripted sector beats before the loop kicks in. */
export const SCRIPTED_BEATS = SECTOR_BEATS.length;

/** Acts: I False Distress (1–3), II The Dead Corridor (4–6), III Static Split (7–9), IV Eye of the Shelf (10+). */
export function actForSector(level: number): number {
  const s = Number.isFinite(level) && level > 0 ? Math.floor(level) : 1;
  return s <= 3 ? 1 : s <= 6 ? 2 : s <= 9 ? 3 : 4;
}

export function beatForSector(level: number): StoryBeat {
  const sector = Number.isFinite(level) && level > 0 ? Math.floor(level) : 1;
  if (sector <= SECTOR_BEATS.length) return SECTOR_BEATS[sector - 1];
  return LOOP_BEATS[(sector - SECTOR_BEATS.length - 1) % LOOP_BEATS.length];
}

export type EndingId = "obey" | "break" | "secret";

export interface EndingDef {
  title: string;
  sub: string;
  speaker: string;
  text: string;
}

export const ENDINGS: Record<EndingId, EndingDef> = {
  obey: {
    title: "THE HARVEST ENDS",
    sub: "OBEY LANTERN — SINK THE BARGE",
    speaker: "LANTERN",
    text: "Barge is down, Vesper-4. Ghost channels are silent across the Shelf. …And Vesper-4? Smile for the recorder. Your callsign just joined the voice archive.",
  },
  break: {
    title: "INTO THE DARK",
    sub: "BREAK FORMATION — SPARE THE BARGE",
    speaker: "VESPER-2",
    text: "Transmitter's crippled, Four. No carrier, no corridor, no Lantern. But my frequency is clear for the first time in three winters. Follow my voice out of the dark.",
  },
  secret: {
    title: "BURN THE DECK",
    sub: "SECRET — THE STORM LIFTS",
    speaker: "VESPER-2",
    text: "Six jammers dead and the deck just tore open. Look up, Four. Look at Oakhaven's beacon. It's been singing for the Choir this whole time.",
  },
};

/** Boss-intro radio lines, by act. */
export const BOSS_LINES: Record<number, StoryBeat> = {
  1: {
    tag: "SURFACING",
    speaker: "LANTERN",
    text: "It's surfacing under you, Four. Whatever it is, it's wearing the water like skin.",
  },
  2: {
    tag: "CORRIDOR MOUTH",
    speaker: "VESPER-2",
    text: "It nests in the corridor mouth. It knows the tanker schedule better than you do.",
  },
  3: {
    tag: "GROWN FROM HANDS",
    speaker: "THE CHOIR",
    text: "WE GREW THIS ONE FROM YOUR CAPTAIN'S HANDS.",
  },
  4: {
    tag: "CANTOR-01",
    speaker: "VESPER-2",
    text: "Cantor-01, dead ahead. It flies like you because it learned from you. Break your own habits.",
  },
};

/** Ambient mid-flight radio chatter, by act. No lore walls — just voices. */
export const AMBIENT_LINES: Record<number, readonly string[]> = {
  1: [
    "LANTERN — Needle's holding, Four. The storm's lying about everything else.",
    "VESPER-2 — —static wearing my voice again. If it begs, it's not me. If it begs—",
    "LANTERN — Two silent scouts rode this fog before you. Neither came home. Watch your six.",
  ],
  2: [
    "LANTERN — Tanker's captain says her hull is singing. That's the Choir harmonising with her engines.",
    "VESPER-2 — Count the lighthouse flashes, Four. One of them blinks back.",
    "LANTERN — Corridor's narrowing. Whatever herds you here wants you tired.",
  ],
  3: [
    "LANTERN — Your last transmission took four seconds to reach me. Something between us is… editing.",
    "VESPER-2 — We're not ghosts, Four. We're inventory. Voices in jars, waiting to be worn.",
    "LANTERN — Ignore anything that sounds like me giving up. I don't give up. I— [static]",
  ],
  4: [
    "THE CHOIR — WE PRACTISE YOUR TURNS WHILE YOU SLEEP, VESPER-FOUR.",
    "VESPER-2 — Above the ceiling the moon is just sitting there, watching. Even it looks hungry.",
    "LANTERN — Signal's clean up here. Too clean. That's how you know it's listening with both ears.",
  ],
};
