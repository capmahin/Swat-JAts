/**
 * The CrazyGames SDK (v3, docs.crazygames.com). Every call is optional: without the SDK, or when it fails, the game
 * simply runs without it. The Swat Jats edition never loads it.
 */
import { CRAZY } from "./edition";

interface GameSettings {
  muteAudio?: boolean;
}

interface Sdk {
  init(): Promise<void>;
  readonly environment: string;
  game: {
    loadingStart(): void;
    loadingStop(): void;
    gameplayStart(): void;
    gameplayStop(): void;
    happytime(): void;
    settings: GameSettings;
    addSettingsChangeListener(fn: (settings: GameSettings) => void): void;
  };
  ad: {
    requestAd(type: "midgame", on: { adStarted: () => void; adFinished: () => void; adError: (error: unknown) => void }): void;
  };
  data: Pick<Storage, "getItem" | "setItem">;
}

declare global {
  interface Window {
    CrazyGames?: { SDK: Sdk };
  }
}

/** Outside their site the SDK answers slowly or never; the game doesn't wait longer than this. */
const PATIENCE = 4000;
/** An ad that hasn't started by then is skipped. */
const AD_PATIENCE = 5000;
/** Seconds of flying before the first ad, and between two of them. CrazyGames has its own limit on top. */
const AD_GAP = 90;

let sdk: Sdk | null = null;
let cloud: Pick<Storage, "getItem" | "setItem"> | null = null;
let flying = false;
let flownSince = 0;
let flown = 0;
let muted = false;
let inAd = false;
let onHush: (quiet: boolean) => void = () => undefined;

function call(run: (s: Sdk) => void): void {
  if (!sdk) return;
  try {
    run(sdk);
  } catch (error) {
    console.warn("CrazyGames SDK:", error);
  }
}

const hush = (): void => onHush(muted || inAd);

/** Keys, wheel and right click belong to the game, not to the page around it. */
function guardPage(): void {
  const scrolls = (e: Event): boolean => e.target instanceof Element && Boolean(e.target.closest(".overflow-y-auto, .mn-plan"));
  window.addEventListener("wheel", (e) => scrolls(e) || e.preventDefault(), { passive: false });
  window.addEventListener("contextmenu", (e) => e.preventDefault());
  window.addEventListener("keydown", (e) => {
    if (e.code !== "ArrowUp" && e.code !== "ArrowDown" && e.code !== "Space") return;
    if (e.code === "Space" && e.target instanceof HTMLButtonElement) return;
    if (!document.querySelector('[role="dialog"]')) e.preventDefault();
  });
}

export const portal = {
  /** Call once, before anything reads saved progress. */
  async open(): Promise<void> {
    if (!CRAZY) return;
    guardPage();
    const kit = window.CrazyGames?.SDK;
    if (!kit) return;
    try {
      const late = new Promise<never>((_, no) => window.setTimeout(() => no(new Error("no answer")), PATIENCE));
      await Promise.race([kit.init(), late]);
      if (kit.environment !== "local" && kit.environment !== "crazygames") return;
      sdk = kit;
    } catch (error) {
      console.warn("CrazyGames SDK is unavailable:", error);
      return;
    }
    call((s) => s.game.loadingStart());
    try {
      sdk.data.getItem("jetfang");
      cloud = sdk.data;
    } catch {
      /* "Progress Save" is off for this game: progress stays in the browser. */
    }
    call((s) => {
      muted = Boolean(s.game.settings.muteAudio);
      s.game.addSettingsChangeListener((settings) => {
        muted = Boolean(settings.muteAudio);
        hush();
      });
    });
  },

  /** The start screen can be used. */
  loaded: (): void => call((s) => s.game.loadingStop()),

  /** Tells whether the player is flying right now; menus, pauses and results are breaks. */
  play(on: boolean): void {
    if (!CRAZY || on === flying) return;
    flying = on;
    if (on) flownSince = performance.now();
    else flown += (performance.now() - flownSince) / 1000;
    call((s) => (on ? s.game.gameplayStart() : s.game.gameplayStop()));
  },

  /** A boss is down. */
  cheer: (): void => call((s) => s.game.happytime()),

  /** Reports when the game has to be silent: muted by CrazyGames, or an ad is on. */
  listen(fn: (quiet: boolean) => void): void {
    onHush = fn;
    hush();
  },

  /** A natural break after a lost flight: maybe an ad, then `next`. `late` runs if an ad comes up after `next`. */
  rest(next: () => void, late: () => void): void {
    if (!sdk || inAd || flown < AD_GAP) return next();
    let done = false;
    const go = (): void => {
      inAd = false;
      hush();
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      window.focus();
      next();
    };
    const timer = window.setTimeout(go, AD_PATIENCE);
    try {
      sdk.ad.requestAd("midgame", {
        adStarted: () => {
          window.clearTimeout(timer);
          flown = 0;
          inAd = true;
          hush();
          if (done) late();
        },
        adFinished: go,
        adError: go,
      });
    } catch {
      go();
    }
  },
};

/** Saved progress: in the player's CrazyGames account there, in the browser everywhere else. */
export const store: Pick<Storage, "getItem" | "setItem"> = {
  getItem: (key) => (cloud ?? window.localStorage).getItem(key),
  setItem: (key, value) => (cloud ?? window.localStorage).setItem(key, value),
};
