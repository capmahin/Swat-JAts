import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { RACK } from "../game/rack";
import { HOSTED, page } from "../game/sideways";
import type { HudState } from "../game/types";
import type { GameActions } from "../game/useGame";
import type { CraftKind } from "../game/vector";
import { detail } from "../game3d/detail";
import { hold, tap } from "./cockpit";
import "../touch.css";

const coarse = (): boolean => window.matchMedia?.("(pointer: coarse)").matches ?? false;

/** True on phones and tablets, and on any other device from its first touch until its mouse moves. */
export function useTouch(): boolean {
  const [touch, setTouch] = useState(coarse);
  useEffect(() => {
    const see = (event: globalThis.PointerEvent): void => {
      if (event.pointerType === "touch") setTouch(true);
      else if (event.pointerType === "mouse" && !coarse()) setTouch(false);
    };
    window.addEventListener("pointerdown", see, true);
    window.addEventListener("pointermove", see, true);
    return () => {
      window.removeEventListener("pointerdown", see, true);
      window.removeEventListener("pointermove", see, true);
    };
  }, []);
  return touch;
}

export function usePortrait(): boolean {
  const [portrait, setPortrait] = useState(() => window.innerHeight > window.innerWidth);
  useEffect(() => {
    const see = (): void => setPortrait(window.innerHeight > window.innerWidth);
    window.addEventListener("resize", see);
    return () => window.removeEventListener("resize", see);
  }, []);
  return portrait;
}

/** Phones get a lighter picture, chosen when the page loads. Loads it again if a mouse turns into a finger or back, as in the phone view of a desktop browser. */
export function useRightDevice(idle: boolean): void {
  useEffect(() => {
    if (HOSTED || !idle) return;
    const see = (): void => {
      if (coarse() !== detail.phone) (page() ?? window).location.reload();
    };
    const finger = window.matchMedia?.("(pointer: coarse)");
    see();
    finger?.addEventListener("change", see);
    return () => finger?.removeEventListener("change", see);
  }, [idle]);
}

/** Fills the screen and turns it sideways, where the phone allows that. CrazyGames does both by itself, and some apps with a browser inside refuse. */
export function goWide(): void {
  // The whole page fills the screen, not the frame in it: a frame on its own would lose its turn.
  const top = page();
  if (HOSTED || !top) return;
  const turn = (): void => {
    const way = top.screen.orientation as (ScreenOrientation & { lock?: (to: string) => Promise<void> }) | undefined;
    way?.lock?.("landscape").catch(() => undefined);
  };
  try {
    if (top.document.fullscreenElement) turn();
    else void top.document.documentElement.requestFullscreen?.({ navigationUI: "hide" }).then(turn, () => undefined);
  } catch {
    /* Without it the game runs in the browser window. */
  }
}

/** A short tick under the thumb, on phones that can. */
const buzz = (ms: number): void => {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* some pages may not */
  }
};

/** The stick waits in its corner and jumps under the thumb wherever that lands on the left side. */
function Stick({ onSteer, kind }: { onSteer: GameActions["steer"]; kind: CraftKind }): ReactNode {
  const zone = useRef<HTMLDivElement | null>(null);
  const base = useRef<HTMLDivElement | null>(null);
  const held = useRef<{ id: number; x: number; y: number; reach: number } | null>(null);
  useEffect(() => () => onSteer(null), [onSteer]);

  const show = (x: number, y: number): void => {
    base.current?.style.setProperty("--x", x.toFixed(3));
    base.current?.style.setProperty("--y", y.toFixed(3));
  };
  const down = (event: PointerEvent<HTMLDivElement>): void => {
    event.preventDefault();
    const el = base.current;
    if (held.current || !el || !zone.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const area = zone.current.getBoundingClientRect();
    const r = el.offsetWidth / 2;
    // Kept whole on the screen, so there is always room to pull every way.
    const x = Math.min(Math.max(event.clientX, area.left + r), area.right - r);
    const y = Math.min(Math.max(event.clientY, area.top + r), area.bottom - r);
    el.style.left = `${x - area.left - r}px`;
    el.style.top = `${y - area.top - r}px`;
    el.classList.add("is-held");
    held.current = { id: event.pointerId, x, y, reach: r * 0.72 };
    move(event);
  };
  const move = (event: PointerEvent<HTMLDivElement>): void => {
    const h = held.current;
    if (!h || h.id !== event.pointerId) return;
    let x = (event.clientX - h.x) / h.reach;
    let y = (h.y - event.clientY) / h.reach;
    const l = Math.hypot(x, y);
    if (l > 1) {
      x /= l;
      y /= l;
    }
    show(x, y);
    // A thumb is never perfectly still: the middle is quiet.
    const still = l < 0.08;
    onSteer(still ? 0 : x, still ? 0 : y);
  };
  const up = (event: PointerEvent<HTMLDivElement>): void => {
    if (held.current?.id !== event.pointerId) return;
    held.current = null;
    onSteer(null);
    show(0, 0);
    const el = base.current;
    if (!el) return;
    el.classList.remove("is-held");
    el.style.left = el.style.top = "";
  };
  return (
    <div ref={zone} className="pad-zone" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up} onContextMenu={(event) => event.preventDefault()} role="application" aria-label={kind === "jet" ? "Steering stick: drag to turn, climb and dive" : "Steering stick: drag left or right to turn"}>
      <div ref={base} className="pad-stick" aria-hidden="true">
        <i className="pad-horizon" />
        <b className="pad-knob">
          {/* The craft from behind; it banks with the stick. */}
          {kind === "ski" ? (
            <svg viewBox="0 0 48 48">
              <path d="M24 6a4.500 4.500 0 0 1 4.500 4.500A4.500 4.500 0 0 1 24 15a4.500 4.500 0 0 1-4.500-4.500A4.500 4.500 0 0 1 24 6ZM17.500 16h13l6 8-2.500 2-5-5 1 8h-12l1-8-5 5-2.500-2ZM12 31h24l-3 6-9 4-9-4Z" fill="currentColor" />
            </svg>
          ) : kind === "bike" ? (
            <svg viewBox="0 0 48 48">
              <path d="M24 4a5 5 0 0 1 5 5v2.500a5 5 0 0 1-10 0V9a5 5 0 0 1 5-5ZM17 17.500h14l3 6h7V26h-8.500l-3-3.500L29 31h-10l-1.500-8.500-3 3.500H6v-2.500h8ZM21 32.500h6V41a3 3 0 0 1-6 0Z" fill="currentColor" />
            </svg>
          ) : kind === "boat" ? (
            <svg viewBox="0 0 48 48">
              <path d="M6 23 42 23 37 32 24 38 11 32ZM15 21 18 14H30L33 21ZM8 11H40V13.500H36L35 21H33L33.5 13.500H14.500L15 21H13L12 13.500H8Z" fill="currentColor" />
            </svg>
          ) : (
            <svg viewBox="0 0 48 48">
              <path d="M24 10 26 21 44 28 44 30 28 29 27 33H21L20 29 4 30 4 28 22 21Z" fill="currentColor" />
              <path d="M18 27 14 14 16.5 14 21 24M30 27 34 14 31.5 14 27 24" fill="currentColor" />
            </svg>
          )}
        </b>
      </div>
    </div>
  );
}

const ART: Record<string, ReactNode> = {
  scatter: <path d="M12 21V10M12 21 6.5 11M12 21l5.5-10M12 6V3M4.8 7.8 3.3 5.200M19.2 7.800l1.5-2.6" />,
  nova: (
    <>
      <circle cx="12" cy="12" r="3.2" fill="currentColor" stroke="none" />
      <path d="M12 2.500v3M12 18.500v3M2.5 12h3M18.5 12h3M5.3 5.300l2.1 2.100M16.6 16.600l2.1 2.100M18.7 5.300l-2.1 2.100M7.4 16.600l-2.1 2.1" />
    </>
  ),
  barrage: <path d="M5 3v9m0 0-2.2-2.600M5 12l2.2-2.600M12 8v12m0 0-2.6-3M12 20l2.6-3M19 3v9m0 0-2.2-2.600M19 12l2.2-2.6" />,
  thunder: <path d="M13.5 2.5 5.5 13.500h5l-1.5 8 9-12h-5.500z" fill="currentColor" stroke="none" />,
  nitro: <path d="M5 12.500l7-7 7 7M5 19l7-7 7 7" />,
  jump: <path d="M12 14V3m0 0L7 8m5-5 5 5M3 20c2.2-2.4 4.200-2.400 6 0s3.800 2.400 6 0 4-2.400 6 0" />,
  brake: <path d="M5 5l7 7 7-7M5 11.500l7 7 7-7" />,
  flares: <path d="M12 2.500v6M9 11.500 5 20M15 11.500 19 20M7.800 9.500 3 13.500M16.200 9.500 21 13.500M12 12.500v8.500" />,
  focus: (
    <>
      <circle cx="12" cy="13" r="8" />
      <path d="M12 8.500V13l3 2M9.500 2.500h5" />
    </>
  ),
  next: <path d="M4 12h15m0 0-5.500-5.500M19 12l-5.500 5.500" />,
};

function Art({ name }: { name: string }): ReactNode {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ART[name]}
    </svg>
  );
}

const turn = (v: number): CSSProperties => ({ "--v": Math.min(1, Math.max(0, v)).toFixed(2) }) as CSSProperties;

/** Everything two thumbs need: the stick on the left, weapons and speed on the right. */
export function TouchPad({ hud, actions, kind = "jet" }: { hud: HudState; actions: GameActions; kind?: CraftKind }): ReactNode {
  const [latched, setLatched] = useState(false);
  const since = useRef(0);
  const { rack, pad, battle, race } = hud;
  if (!rack || !pad) return null;
  // Without a jet there is nothing to steer, only somebody to watch.
  if (battle && !battle.alive) {
    return battle.watching ? (
      <div className="pad">
        <div className="pad-right">
          <button type="button" className="pad-btn pad-next is-ready" aria-label="Watch the next teammate" {...tap(actions.battleNext)}>
            <Art name="next" />
            <span>Next</span>
          </button>
        </div>
      </div>
    ) : null;
  }
  const missile = RACK[rack.pick] ?? RACK[0];
  const load = rack.ready[rack.pick] ?? 0;
  const full = hud.charge >= 0.995;
  const specials: Array<[string, string, number, () => void]> = [
    ["scatter", "Scatter", hud.scatter, actions.scatter],
    ["nova", "Nova", hud.nova, actions.nova],
    ["barrage", "Barrage", hud.barrage, actions.barrage],
    ["thunder", "Thunder", hud.thunder, actions.thunder],
  ];
  // The right thumb has to shoot as well, so a tap keeps the nitro burning until the next tap.
  const nitro = (on: boolean): void => {
    if (on) {
      since.current = performance.now();
      actions.throttle(latched ? 0 : 1);
      buzz(10);
    } else if (latched) setLatched(false);
    else if (performance.now() - since.current < 280) setLatched(true);
    else actions.throttle(0);
  };
  // On a motorbike nobody shoots: one thumb steers, the other brakes and burns. The gas is always open.
  if (race) {
    if (race.stage === "over") return null;
    return (
      <div className="pad">
        <Stick onSteer={actions.steer} kind={kind} />
        <div className="pad-right is-race" role="group" aria-label="Speed">
          <button type="button" className={`pad-btn pad-race-focus ${race.focused ? "is-on" : ""} ${race.focus >= 0.12 ? "is-ready" : ""}`} style={turn(race.focus)} aria-label="Focus: slow motion" aria-pressed={race.focused} {...tap(() => {
            buzz(14);
            actions.raceFocus();
          })}>
            <Art name="focus" />
            <span>Focus</span>
          </button>
          <button type="button" className={`pad-btn pad-race-jump ${race.jump ? "is-ready" : ""}`} aria-label="Jump" {...tap(() => {
            buzz(16);
            actions.jump();
          })}>
            <Art name="jump" />
            <span>Jump</span>
          </button>
          <button type="button" className="pad-btn pad-race-brake is-ready" aria-label="Hold to brake" {...hold((on) => {
            setLatched(false);
            actions.throttle(on ? -1 : 0);
          })}>
            <Art name="brake" />
            <span>Brake</span>
          </button>
          <button type="button" className={`pad-btn pad-race-nitro ${latched || race.burning ? "is-on" : ""} ${race.nitro > 0.15 ? "is-ready" : ""}`} style={turn(race.nitro)} aria-label="Nitro: hold it, or tap to keep it on" aria-pressed={latched} {...hold(nitro)}>
            <Art name="nitro" />
            <span>Nitro</span>
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className={`pad ${hud.pit ? "is-pit" : ""}`}>
      <Stick onSteer={actions.steer} kind={kind} />

      {hud.pit || battle ? null : (
        <div className="pad-autos" role="group" aria-label="Autopilot">
          {([[kind === "jet" ? "Auto fly" : "Auto drive", pad.autoFly, actions.autoPilot], ["Auto shot", pad.autoShot, actions.autoShot]] as const).map(([name, on, run]) => (
            <button key={name} type="button" className={on ? "is-on" : ""} aria-pressed={on} {...tap(run)}>
              {name}
            </button>
          ))}
        </div>
      )}

      <div className="pad-right" role="group" aria-label="Weapons and speed">
        {battle ? (
          <button type="button" className={`pad-btn pad-flares ${battle.flares > 0 ? "is-ready" : ""}`} aria-label={`Flares, ${battle.flares} left`} {...tap(() => {
            buzz(18);
            actions.battleFlares();
          })}>
            <Art name="flares" />
            <span>Flares</span>
            {battle.flares > 0 ? <b>{battle.flares}</b> : null}
          </button>
        ) : specials.map(([id, name, v, run]) => (
          <button key={id} type="button" className={`pad-btn pad-special is-${id} ${v >= 0.995 ? "is-ready" : ""}`} style={turn(v)} aria-label={name} {...tap(() => {
            buzz(14);
            run();
          })}>
            <Art name={id} />
            <span>{name}</span>
          </button>
        ))}
        <button type="button" className={`pad-btn pad-nitro ${latched || pad.burning ? "is-on" : ""} ${pad.nitro > 0.15 ? "is-ready" : ""}`} style={turn(pad.nitro)} aria-label="Nitro: hold it, or tap to keep it on" aria-pressed={latched} {...hold(nitro)}>
          <Art name="nitro" />
          <span>Nitro</span>
        </button>
        {pad.jump === undefined ? null : (
          <button type="button" className={`pad-btn pad-jump ${pad.jump ? "is-ready" : ""}`} aria-label="Jump" {...tap(() => {
            buzz(16);
            actions.jump();
          })}>
            <Art name="jump" />
            <span>Jump</span>
          </button>
        )}
        <button type="button" className="pad-btn pad-brake is-ready" aria-label="Hold to brake" {...hold((on) => {
          setLatched(false);
          actions.throttle(on ? -1 : 0);
        })}>
          <Art name="brake" />
          <span>Brake</span>
        </button>
        <button
          type="button"
          className={`pad-btn pad-missile ${load >= 1 || rack.watching ? "is-ready" : ""} ${pad.locked ? "is-locked" : ""}`}
          style={{ ...turn(rack.watching ? 1 : load), "--c": missile.color } as CSSProperties}
          aria-label={rack.watching ? `Back to the ${kind === "ski" ? "jet ski" : kind}` : `Fire the ${missile.name} missile`}
          {...tap(() => {
            buzz(22);
            actions.fireMissile();
          })}
        >
          <svg viewBox="0 0 64 16" aria-hidden="true">
            <path d="M2 8 L14 4.5 H46 L60 8 L46 11.5 H14 Z M14 4.5 L6 0 H12 L22 4.5 M14 11.5 L6 16 H12 L22 11.5 M36 4.5 L31 1 H36 L42 4.5 M36 11.5 L31 15 H36 L42 11.5" fill="currentColor" />
          </svg>
          <span>{rack.watching ? "Back" : "Missile"}</span>
        </button>
        <button type="button" className={`pad-fire ${full ? "is-full" : ""}`} style={turn(hud.charge)} aria-label="Hold to fire and charge, let go when full for the power missile" {...hold((on) => {
          buzz(on ? 12 : full ? 40 : 0);
          actions.gun(on);
        })}>
          <span>{full ? "Let go!" : "Fire"}</span>
        </button>
      </div>
    </div>
  );
}

/** Asks to turn an upright phone. Turning it goes on with the flight, and nobody has to. */
export function TurnPhone({ onUpright }: { onUpright: () => void }): ReactNode {
  return (
    <div className="turn" role="dialog" aria-modal="true" aria-label="Turn your phone sideways">
      <div className="turn-phone" aria-hidden="true">
        <svg viewBox="0 0 48 48">
          <path d="M24 6 26 19 45 27 45 30 28 29 27 35H21L20 29 3 30 3 27 22 19Z" fill="currentColor" />
        </svg>
      </div>
      <h2>Turn your phone sideways</h2>
      <p>Your flight is on hold and goes on as soon as you turn. If the picture stays upright, switch off the rotation lock of your phone.</p>
      <button type="button" onClick={onUpright}>
        Play upright
      </button>
    </div>
  );
}
