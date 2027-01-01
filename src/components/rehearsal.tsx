import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { CraftKind } from "../game/vector";
import { INITIAL_HUD, type HudState } from "../game/types";
import { RaceStatus, raceSample } from "./race";
import { CommsToast, Hud, InputHint, MissileMenu, Radar, ThrottleButtons, WeaponButtons } from "./ui";

/** How often the flight's instruments are drawn behind the cover, each time in another state. */
export const TRIALS = 3;

const nothing = (): void => undefined;

/**
 * The instruments of a flight, drawn over the cover but too faint to see. A browser prepares its drawing tools
 * the first time it needs each of them, which can stop everything for a fifth of a second. This way that
 * happens while the missile is still loading and not in the first fight.
 */
export function Rehearsal({ step, kind, sketch }: { step: number; kind: CraftKind; /** Draws what the game itself paints over its picture. */ sketch: (canvas: HTMLCanvasElement, step: number) => void }): ReactNode {
  const paper = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (paper.current) sketch(paper.current, step);
  }, [sketch, step]);
  const hud: HudState = {
    ...INITIAL_HUD,
    charge: [0.03, 0.6, 1][step - 1] ?? 1,
    score: step * 100,
    xp: step * 0.3,
    kills: step * 2,
    hull: step === 3 ? 1 : 3,
    chain: step * 3,
    od: step === 2 ? 4 : 0,
    ghost: step === 2 ? 4 : 0,
    magnet: step === 2 ? 4 : 0,
    missile: step / 3,
    scatter: step / 3,
    nova: step / 3,
    barrage: step / 3,
    thunder: step / 3,
    wingman: step > 1,
    boss: step === 3 ? "Leviathan" : undefined,
    mode: step === 3 ? "boss" : "sector",
    progress: 0.5,
    blips: [0, 1, 2, 3, 4].map((k) => ({ x: k / 5 - 0.4, y: 0.4 - k / 6, k })),
    rack: { pick: step, ready: [1, 0.3, 0.6, 1, 0.9], view: true, watching: false },
  };
  return createPortal(
    <div className="arena-root pointer-events-none fixed inset-0 z-[101] overflow-hidden font-display text-ink antialiased opacity-[0.004]" aria-hidden="true" inert>
      <canvas ref={paper} className="absolute inset-0 h-full w-full" />
      {kind === "bike" ? <RaceStatus r={raceSample(step)} touch={false} /> : null}
      <Hud hud={hud} />
      {step === 3 ? <div className="danger-vignette" /> : null}
      <InputHint kind={kind} />
      <Radar hud={hud} />
      <WeaponButtons hud={hud} onScatter={nothing} onNova={nothing} onBarrage={nothing} onThunder={nothing} />
      <MissileMenu rack={hud.rack!} onPick={nothing} onFire={nothing} />
      <ThrottleButtons onThrottle={nothing} />
      <CommsToast comms="LANTERN — Ready for take-off." />
    </div>,
    document.body,
  );
}
