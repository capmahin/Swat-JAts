import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Flight3D } from "../game3d/engine";
import { VectorlineGame, type GameCallbacks } from "./engine";
import { INITIAL_HUD, type HudState, type Phase } from "./types";
import type { EndingId } from "./story";
import type { MetaState, PlanPerk, UpgradeKey } from "./types";
import type { Settings } from "../battle/room";
import type { Item } from "../battle/rules";
import type { Race, Skill } from "../race/career";
import { album } from "./album";
import { CRAZY } from "./edition";
import { loading } from "./loading";
import { TRIALS } from "../components/rehearsal";
import { menuMusic, raceMusic } from "./music";
import { portal, store } from "./portal";
import { breathe } from "../game3d/ahead";
import { detail } from "../game3d/detail";
import { craftKind, PAINTS, SHIP_COLORS, SHIP_JETS } from "./vector";

const SOUND_KEY = "vectorline.sound.v1";
const SHIP_KEY = CRAZY ? "jetfang.ship.v1" : "swatjats.ship.v1";
const STORY_KEY = "vectorline.story.v1";
const ENDINGS_KEY = "vectorline.endings.v1";
const CAM_KEY = "vectorline.cam.v1";
const META_KEY = "vectorline.meta.v1";
const PLAN_KEY = "vectorline.plan.v1";

const ZERO_META: MetaState = { salvage: 0, lv: { hull: 0, dmg: 0, charge: 0, msl: 0, xp: 0, relic: 0 } };

export interface ShipSelection {
  jet: number;
  color: number;
}

function clampIndex(value: number, length: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(length - 1, Math.max(0, Math.round(value)));
}

function readSoundPreference(): boolean {
  try {
    return store.getItem(SOUND_KEY) !== "off";
  } catch {
    return true;
  }
}

function writeSoundPreference(on: boolean): void {
  try {
    store.setItem(SOUND_KEY, on ? "on" : "off");
  } catch {
    /* ignore unavailable storage */
  }
}

function readPlan(): PlanPerk[] {
  try {
    const raw = store.getItem(PLAN_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    if (!Array.isArray(list)) return [];
    const valid: PlanPerk[] = ["ironhull", "hotguns", "fastcap", "deepracks", "scavenger", "uplink"];
    return list.filter((x): x is PlanPerk => typeof x === "string" && valid.includes(x as PlanPerk)).slice(0, 2);
  } catch {
    return [];
  }
}

function readMeta(): MetaState {
  try {
    const raw = store.getItem(META_KEY);
    if (!raw) return ZERO_META;
    const parsed = JSON.parse(raw) as Partial<MetaState>;
    return {
      salvage: Math.max(0, Math.floor(parsed.salvage ?? 0) || 0),
      lv: { ...ZERO_META.lv, ...(parsed.lv ?? {}) },
    };
  } catch {
    return ZERO_META;
  }
}

function writeMeta(meta: MetaState): void {
  try {
    store.setItem(META_KEY, JSON.stringify(meta));
  } catch {
    /* ignore unavailable storage */
  }
}

export const UPGRADE_DEFS: ReadonlyArray<{
  key: UpgradeKey;
  name: string;
  desc: string;
  max: number;
  costs: readonly number[];
}> = [
  { key: "hull", name: "Reinforced Hull", desc: "+1 starting hull per level", max: 3, costs: [400, 900, 1800] },
  { key: "dmg", name: "Overcharged Guns", desc: "+6% all damage per level", max: 3, costs: [500, 1100, 2200] },
  { key: "charge", name: "Fast Capacitors", desc: "Power missile charges 8% faster per level", max: 2, costs: [600, 1400] },
  { key: "msl", name: "Rapid Racks", desc: "Missiles reload 8% faster per level", max: 2, costs: [600, 1400] },
  { key: "xp", name: "Combat Uplink", desc: "+15% pilot XP per level", max: 2, costs: [500, 1200] },
  { key: "relic", name: "Relic Tuner", desc: "Relics last 25% longer per level", max: 2, costs: [500, 1200] },
];

function readCamMode(): number {
  try {
    const v = Number.parseInt(store.getItem(CAM_KEY) ?? "0", 10);
    return Number.isFinite(v) ? Math.min(3, Math.max(0, v)) : 0;
  } catch {
    return 0;
  }
}

function readEndings(): string[] {
  try {
    const raw = store.getItem(ENDINGS_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function writeEndings(list: string[]): void {
  try {
    store.setItem(ENDINGS_KEY, JSON.stringify(list));
  } catch {
    /* ignore unavailable storage */
  }
}

function readStoryProgress(): number {
  try {
    const value = Number.parseInt(store.getItem(STORY_KEY) ?? "0", 10);
    return Number.isFinite(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

function writeStoryProgress(sector: number): void {
  try {
    store.setItem(STORY_KEY, String(sector));
  } catch {
    /* ignore unavailable storage */
  }
}

/** Waits until pictures follow each other evenly, but not for long. */
async function calm(): Promise<void> {
  const until = performance.now() + 1500;
  let last = performance.now();
  for (let even = 0; even < 5 && performance.now() < until && !document.hidden; ) {
    await new Promise((done) => {
      requestAnimationFrame(done);
      window.setTimeout(done, 200);
    });
    const now = performance.now();
    even = now - last < 45 ? even + 1 : 0;
    last = now;
  }
}

let lifting = false;
/** Everything is ready: start the music and lift the cover art. */
async function liftCover(): Promise<void> {
  const cover = document.getElementById("cover");
  if (!cover || lifting) return;
  lifting = true;
  // Browsers skip what a solid cover hides. A cover that lets a trace through has the menu drawn before anyone sees it.
  cover.style.opacity = "0.996";
  await calm();
  cover.style.opacity = "";
  await loading.full();
  if (CRAZY) {
    // Players there want to be flying after one click, so the music waits for that one.
    const wake = (): void => {
      for (const kind of ["pointerup", "keydown"]) window.removeEventListener(kind, wake);
      menuMusic.wake();
    };
    for (const kind of ["pointerup", "keydown"]) window.addEventListener(kind, wake);
    void menuMusic.ready();
  } else if (readSoundPreference() && !(await menuMusic.ready())) {
    // Browsers keep music silent until the first click or key, so the cover asks for one.
    cover.classList.add("ready");
    await new Promise<void>((done) => {
      const go = (event: Event): void => {
        event.preventDefault();
        event.stopImmediatePropagation();
        window.removeEventListener("keydown", go, true);
        window.removeEventListener("pointerup", go, true);
        menuMusic.wake();
        done();
      };
      window.addEventListener("keydown", go, true);
      window.addEventListener("pointerup", go, true);
    });
  }
  loading.release();
  menuMusic.wake();
  portal.loaded();
  cover.classList.add("gone");
  window.setTimeout(() => cover.remove(), 600);
}

function readShipPreference(): ShipSelection {
  try {
    const raw = store.getItem(SHIP_KEY);
    // New pilots start in the SJ-1 Night Claw with the squadron paint.
    if (!raw) return { jet: 0, color: 0 };
    const [jet, color] = raw.split(":").map((part) => Number.parseInt(part, 10));
    return {
      jet: clampIndex(jet, SHIP_JETS.length),
      color: clampIndex(color, PAINTS),
    };
  } catch {
    return { jet: 0, color: 0 };
  }
}

function writeShipPreference(ship: ShipSelection): void {
  try {
    store.setItem(SHIP_KEY, `${ship.jet}:${ship.color}`);
  } catch {
    /* ignore unavailable storage */
  }
}

type GameEngine = Flight3D | VectorlineGame;

/** The 3D game, or the classic 2D one where 3D can't run or `?classic` is in the address. */
function createGame(canvas: HTMLCanvasElement, callbacks: GameCallbacks, sound: boolean): GameEngine {
  if (!new URLSearchParams(window.location.search).has("classic")) {
    try {
      return new Flight3D(canvas, callbacks, sound);
    } catch (error) {
      console.warn("3D is unavailable, starting the classic game instead.", error);
    }
  }
  return new VectorlineGame(canvas, callbacks, sound);
}

export interface GameActions {
  /** Turns the menu jet by a drag distance in pixels. */
  turnJet: (dx: number, dy: number) => void;
  /** 1 boosts, -1 brakes, 0 returns to cruise speed. */
  throttle: (v: number) => void;
  /** Missile menu: choose one by its place in RACK, and launch the chosen one. */
  pickMissile: (i: number) => void;
  fireMissile: () => void;
  start: () => void;
  pause: () => void;
  resume: () => void;
  toMenu: () => void;
  scatter: () => void;
  nova: () => void;
  barrage: () => void;
  thunder: () => void;
  chooseEnding: (choice: EndingId) => void;
  /** Brings in the next weather. */
  weather: () => void;
  /** Cockpit switches, and the round gun button that works while it is held. */
  autoPilot: () => void;
  autoShot: () => void;
  nightVision: () => void;
  droneOrder: () => void;
  gun: (on: boolean) => void;
  /** Touch controls: whether they are on screen, and the thumb stick, -1 to 1 each way or null when let go. */
  pad: (on: boolean) => void;
  steer: (x: number | null, y?: number) => void;
  /** Boats and jet skis jump. */
  jump: () => void;
  /** Team Battle. */
  battleStart: (settings: Settings) => void;
  battleAgain: () => void;
  battleBuy: (item: Item) => void;
  battleUndo: () => void;
  battleReady: () => void;
  battleFlares: () => void;
  battleNext: () => void;
  battleList: (open: boolean) => void;
  /** Motorbikes race. Once the lights are out, `raceRide` begins another one, and `raceAgain` the same. */
  raceStart: (race: Race, skill: Skill) => void;
  raceRide: (race: Race) => void;
  raceAgain: () => void;
  raceFocus: () => void;
}

export interface GameController {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  hud: HudState;
  phase: Phase;
  soundOn: boolean;
  /** Silenced by CrazyGames, whatever the sound button says. */
  quiet: boolean;
  /** A break before the next flight, maybe with an ad. */
  resting: boolean;
  /** Flies again after a lost flight. */
  retry: () => void;
  ship: ShipSelection;
  /** Which drawing of the flight's instruments is being tried behind the cover, 0 for none, and the game's own part in it. */
  trial: number;
  sketch: (canvas: HTMLCanvasElement, step: number) => void;
  /** Top-view pictures of every jet; empty in the classic game. */
  pictures: string[];
  /** Highest sector reached across runs (unlocks the story log entries). */
  storyMax: number;
  /** Ending choice currently on offer (Cantor-01 defeated), if any. */
  endingInfo: { buoys: number; secret: boolean } | null;
  /** Ending ids the player has witnessed across runs. */
  endings: string[];
  /** Camera view: 0 cinematic · 1 wide · 2 chase. */
  camMode: number;
  cycleCam: () => void;
  /** Persistent salvage + hangar upgrade levels. */
  meta: MetaState;
  buyUpgrade: (key: UpgradeKey) => void;
  /** Active sortie-plan perks (max two) + toggler. */
  plan: PlanPerk[];
  togglePlan: (perk: PlanPerk) => void;
  actions: GameActions;
  /** The list of races is open. */
  races: boolean;
  setRaces: (open: boolean) => void;
  toggleSound: () => void;
  setJet: (jet: number) => void;
  setColor: (color: number) => void;
}

export function useGame(): GameController {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  /** Settles when the engine's shaders are ready and its pictures run. */
  const openRef = useRef<Promise<void>>(Promise.resolve());
  const [hud, setHud] = useState<HudState>(INITIAL_HUD);
  const [phase, setPhase] = useState<Phase>("menu");
  const [pictures, setPictures] = useState<string[]>([]);
  /** Behind the cover: which drawing of the flight's instruments is being tried, 0 for none. */
  const [trial, setTrial] = useState(0);
  const [soundOn, setSoundOn] = useState<boolean>(readSoundPreference);
  const [ship, setShip] = useState<ShipSelection>(readShipPreference);
  const [storyMax, setStoryMax] = useState<number>(readStoryProgress);
  const [endingInfo, setEndingInfo] = useState<{ buoys: number; secret: boolean } | null>(null);
  const [camMode, setCamModeState] = useState<number>(readCamMode);
  const camRef = useRef(camMode);
  const [meta, setMeta] = useState<MetaState>(readMeta);
  const metaRef = useRef(meta);
  const [plan, setPlan] = useState<PlanPerk[]>(readPlan);
  const planRef = useRef(plan);
  const [endings, setEndings] = useState<string[]>(readEndings);
  /** Silenced from outside: by CrazyGames, or while an ad plays. */
  const [quiet, setQuiet] = useState(false);
  /** Waiting for an ad before the next flight. */
  const [resting, setResting] = useState(false);
  const audible = soundOn && !quiet;
  const soundRef = useRef(soundOn);
  const shipRef = useRef(ship);
  const storyRef = useRef(storyMax);

  /** After a lost flight comes a break, where CrazyGames may show an ad. */
  const retry = useCallback(() => {
    setResting(true);
    portal.rest(
      () => {
        setResting(false);
        engineRef.current?.start();
      },
      () => engineRef.current?.pause(),
    );
  }, []);
  const retryRef = useRef(retry);

  const [races, setRaces] = useState(false);
  const raced = useRef<readonly [Race, Skill] | null>(null);
  const race = useCallback((plan: Race, skill: Skill, rest: boolean) => {
    const go = (): void => {
      raced.current = [plan, skill];
      setRaces(false);
      if (engineRef.current instanceof Flight3D) engineRef.current.startRace(plan, skill);
    };
    if (!rest) return go();
    setResting(true);
    portal.rest(
      () => {
        setResting(false);
        go();
      },
      () => engineRef.current?.pause(),
    );
  }, []);

  const won = Boolean(hud.race?.result?.won);
  useEffect(() => {
    if (won) portal.cheer();
  }, [won]);

  useEffect(() => portal.listen(setQuiet), []);
  useEffect(() => portal.play(phase === "playing"), [phase]);
  const bosses = useRef(0);
  useEffect(() => {
    if (hud.bossKills > bosses.current) portal.cheer();
    bosses.current = hud.bossKills;
  }, [hud.bossKills]);

  const handleStory = useCallback((sector: number) => {
    if (!Number.isFinite(sector) || sector <= storyRef.current) return;
    storyRef.current = sector;
    writeStoryProgress(sector);
    setStoryMax(sector);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const game = createGame(
      canvas,
      {
        onHud: setHud,
        onPhase: setPhase,
        onStory: handleStory,
        onRetry: CRAZY ? () => retryRef.current() : undefined,
        onEnding: (info) => setEndingInfo(info),
        onRace: (again) => {
          if (again && raced.current) race(...raced.current, false);
          else setRaces(true);
        },
        onCam: (mode) => {
          camRef.current = mode;
          setCamModeState(mode);
          try {
            store.setItem(CAM_KEY, String(mode));
          } catch {
            /* ignore unavailable storage */
          }
        },
        onSalvage: (amount) => {
          if (amount <= 0) return;
          setMeta((prev) => {
            const next = { ...prev, salvage: prev.salvage + amount };
            metaRef.current = next;
            writeMeta(next);
            return next;
          });
        },
        onEndingChoice: (id) => {
          setEndings((prev) => {
            if (prev.includes(id)) return prev;
            const next = [...prev, id];
            writeEndings(next);
            return next;
          });
          setEndingInfo(null);
        },
      },
      soundRef.current,
    );
    game.setShip(shipRef.current.jet, shipRef.current.color);
    game.setCamMode(camRef.current);
    game.setMeta(metaRef.current);
    game.setPlan(planRef.current);
    engineRef.current = game;
    if (game instanceof Flight3D) openRef.current = game.open((k) => loading.to("arm", k, k < 0.6 ? "Arming the missiles" : "Checking the engines"), !album.open(shipRef.current.color, SHIP_JETS.length)).catch((error) => console.warn("Getting ready took a wrong turn.", error));
    return () => {
      engineRef.current = null;
      game.destroy();
    };
  }, [handleStory, race]);

  useEffect(() => {
    engineRef.current?.setSoundEnabled(audible);
  }, [audible]);

  // The theme plays on the start screen only, and rests while the window is hidden.
  useEffect(() => {
    const update = (): void => {
      const on = audible && phase === "menu" && !document.hidden;
      menuMusic.set(on);
      if (on && !document.getElementById("cover")) void menuMusic.ready().then(() => menuMusic.wake());
    };
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, [audible, phase]);

  // Races have a song of their own. It is written while the player still looks at the list.
  const racing = Boolean(hud.race) && phase === "playing";
  const slow = Boolean(hud.race?.focused);
  useEffect(() => {
    if (races && audible) void raceMusic.ready();
  }, [races, audible]);
  useEffect(() => {
    const update = (): void => {
      const on = audible && racing && !document.hidden;
      if (on) void raceMusic.ready();
      raceMusic.set(on);
    };
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, [audible, racing]);
  useEffect(() => raceMusic.pace(slow ? 0.72 : 1), [slow]);

  // Push hangar changes to the running game and remember the pick.
  useEffect(() => {
    shipRef.current = ship;
    engineRef.current?.setShip(ship.jet, ship.color);
    writeShipPreference(ship);
  }, [ship]);

  // Hangar pictures come from the real 3D models, in the chosen paint.
  useEffect(() => {
    let gone = false;
    const covered = !!document.getElementById("cover");
    let id = window.setTimeout(async () => {
      const game = engineRef.current;
      if (!(game instanceof Flight3D)) return void liftCover();
      if (covered) await openRef.current;
      if (gone) return;
      const kept = covered ? album.open(ship.color, SHIP_JETS.length) : null;
      // Last of all on computers: the instruments, drawn once unseen, so the first flight starts without a stop.
      const lift = async (): Promise<void> => {
        for (let k = 1; !detail.phone && covered && k <= TRIALS && !gone; k += 1) {
          setTrial(k);
          for (let i = 0; i < 3; i += 1) await breathe(0);
        }
        setTrial(0);
        if (!gone) await liftCover();
      };
      if (kept) {
        setPictures(kept);
        return void lift();
      }
      // The shelf that is open first. The rest follows one by one, between two pictures of the running menu.
      const open = craftKind(shipRef.current.jet);
      const shelf = SHIP_JETS.map((_, i) => i).sort((a, b) => Number(craftKind(b) === open) - Number(craftKind(a) === open));
      // A new pattern needs new shaders: then every picture waits until the driver has built them.
      const hurry = covered || !SHIP_COLORS[ship.color].art;
      const first: Array<readonly [number, string]> = [];
      const wanted = shelf.filter((i) => hurry && craftKind(i) === open);
      // Behind the cover computers take the pictures of all shelves, so that the menu runs without a stop afterwards.
      const list = covered && !detail.phone ? shelf : wanted;
      let kind = "";
      for (const i of list) {
        // The shaders of a kind are built side by side first.
        if (craftKind(i) !== kind) await game.focus(i, ship.color).catch(() => undefined);
        kind = craftKind(i);
        if (gone) return;
        first.push([i, game.picture(i, ship.color)]);
        if (covered) loading.to("hangar", first.length / list.length, "Opening the hangar");
        // One picture of the menu between two of these.
        await breathe(covered ? undefined : 0);
        if (gone) return;
      }
      const made = new Map<number, string>();
      const keep = (list: ReadonlyArray<readonly [number, string]>): void => {
        for (const [i, url] of list) made.set(i, url);
        if (made.size === SHIP_JETS.length) album.keep(ship.color, SHIP_JETS.map((_, i) => made.get(i)!));
        setPictures((old) => SHIP_JETS.map((_, i) => list.find(([k]) => k === i)?.[1] ?? old[i] ?? ""));
      };
      keep(first);
      void lift();
      const rest = shelf.slice(first.length);
      const next = (): void => {
        if (rest.length === 0) return;
        // Not during a flight.
        if (engineRef.current === game && game.resting) {
          // The shelf the player looks at comes before the others.
          const now = craftKind(shipRef.current.jet);
          const at = rest.findIndex((r) => craftKind(r) === now);
          // On a phone the others wait until their shelf is opened, so the menu runs without a hitch.
          if (at >= 0 || !detail.phone) {
            const [i] = rest.splice(Math.max(0, at), 1);
            void game.focus(i, ship.color).then(() => {
              if (gone || engineRef.current !== game) return;
              if (game.resting) keep([[i, game.picture(i, ship.color)]]);
              else rest.unshift(i);
              id = window.setTimeout(next, 160);
            });
            return;
          }
        }
        id = window.setTimeout(next, 160);
      };
      id = window.setTimeout(next, hurry ? 900 : 30);
    }, 60);
    return () => {
      gone = true;
      window.clearTimeout(id);
    };
  }, [ship.color]);

  const actions = useMemo<GameActions>(() => {
    const flight = (run: (game: Flight3D) => void): void => {
      if (engineRef.current instanceof Flight3D) run(engineRef.current);
    };
    return {
      weather: () => flight((game) => game.nextWeather()),
      autoPilot: () => flight((game) => game.toggleAuto("fly")),
      autoShot: () => flight((game) => game.toggleAuto("shot")),
      nightVision: () => flight((game) => game.toggleNight()),
      droneOrder: () => flight((game) => game.nextDroneOrder()),
      gun: (on: boolean) => flight((game) => game.holdGun(on)),
      pad: (on: boolean) => flight((game) => game.setPad(on)),
      steer: (x: number | null, y = 0) => flight((game) => game.thumb(x, y)),
      jump: () => flight((game) => game.jump()),
      battleStart: (settings: Settings) => flight((game) => game.startBattle(settings)),
      battleAgain: () => flight((game) => game.battleAgain()),
      battleBuy: (item: Item) => flight((game) => game.battleBuy(item)),
      battleUndo: () => flight((game) => game.battleUndo()),
      battleReady: () => flight((game) => game.battleReady()),
      battleFlares: () => flight((game) => game.battleFlares()),
      battleNext: () => flight((game) => game.battleNext()),
      battleList: (open: boolean) => flight((game) => game.battleList(open)),
      raceStart: (plan: Race, skill: Skill) => race(plan, skill, false),
      raceRide: (plan: Race) => race(plan, raced.current?.[1] ?? 0, CRAZY),
      raceAgain: () => raced.current && race(...raced.current, CRAZY),
      raceFocus: () => flight((game) => game.raceFocus()),
      turnJet: (dx: number, dy: number) => flight((game) => game.turnShowcase(dx, dy)),
      throttle: (v: number) => flight((game) => game.setThrottle(v)),
      pickMissile: (i: number) => flight((game) => game.pickMissile(i)),
      fireMissile: () => flight((game) => game.fireMissile()),
      start: () => engineRef.current?.start(),
      pause: () => engineRef.current?.pause(),
      resume: () => engineRef.current?.resume(),
      toMenu: () => engineRef.current?.toMenu(),
      scatter: () => engineRef.current?.triggerScatter(),
      nova: () => engineRef.current?.triggerNova(),
      barrage: () => engineRef.current?.triggerBarrage(),
      thunder: () => engineRef.current?.triggerThunder(),
      chooseEnding: (choice: EndingId) => engineRef.current?.chooseEnding(choice),
    };
  }, [race]);

  const toggleSound = useCallback(() => {
    const next = !soundOn;
    setSoundOn(next);
    writeSoundPreference(next);
    soundRef.current = next;
    engineRef.current?.setSoundEnabled(next && !quiet);
    if (next) engineRef.current?.unlockAudio();
  }, [soundOn, quiet]);

  const cycleCam = useCallback(() => {
    setCamModeState((prev) => {
      const next = (prev + 1) % 4;
      camRef.current = next;
      engineRef.current?.setCamMode(next);
      try {
        store.setItem(CAM_KEY, String(next));
      } catch {
        /* ignore unavailable storage */
      }
      return next;
    });
  }, []);

  const buyUpgrade = useCallback((key: UpgradeKey) => {
    setMeta((prev) => {
      const def = UPGRADE_DEFS.find((d) => d.key === key);
      if (!def) return prev;
      const level = prev.lv[key] ?? 0;
      if (level >= def.max) return prev;
      const cost = def.costs[level] ?? 0;
      if (prev.salvage < cost) return prev;
      const next: MetaState = {
        salvage: prev.salvage - cost,
        lv: { ...prev.lv, [key]: level + 1 },
      };
      metaRef.current = next;
      writeMeta(next);
      engineRef.current?.setMeta(next);
      return next;
    });
  }, []);

  const togglePlan = useCallback((perk: PlanPerk) => {
    setPlan((prev) => {
      const next = prev.includes(perk) ? prev.filter((x) => x !== perk) : prev.length >= 2 ? prev : [...prev, perk];
      planRef.current = next;
      engineRef.current?.setPlan(next);
      try {
        store.setItem(PLAN_KEY, JSON.stringify(next));
      } catch {
        /* ignore unavailable storage */
      }
      return next;
    });
  }, []);

  const sketch = useCallback((canvas: HTMLCanvasElement, step: number) => {
    const game = engineRef.current;
    if (game instanceof Flight3D) game.sketch(canvas, step);
  }, []);

  const setJet = useCallback((jet: number) => {
    setShip((prev) => ({ ...prev, jet: clampIndex(jet, SHIP_JETS.length) }));
  }, []);

  const setColor = useCallback((color: number) => {
    setShip((prev) => ({ ...prev, color: clampIndex(color, PAINTS) }));
  }, []);

  return { canvasRef, trial, sketch, pictures, hud, phase, soundOn, quiet, resting, retry, ship, storyMax, endingInfo, endings, camMode, cycleCam, meta, buyUpgrade, plan, togglePlan, actions, races, setRaces, toggleSound, setJet, setColor };
}
