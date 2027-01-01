import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { PLAN_PERKS, type HudState, type MetaState, type PlanPerk, type UpgradeKey } from "../game/types";
import { CRAZY, TITLE } from "../game/edition";
import { RACK, type RackState } from "../game/rack";
import { UPGRADE_DEFS } from "../game/useGame";
import { ENDINGS, SCRIPTED_BEATS, STORY_PROLOGUE, STORY_TITLE, beatForSector, type EndingId } from "../game/story";
import { vesselOf } from "../game3d/fleet";
import { GUIDE, GuideIcon, SPECIALS } from "./dossier";
import { craftKind, JET_STYLES, SHIP_COLORS, SHIP_JETS, skinFor, type CraftKind } from "../game/vector";

/* -------------------------------------------------------------------------- */
/*                                  Helpers                                   */
/* -------------------------------------------------------------------------- */

const ROMAN_NUMERALS = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

/** Roman numeral for ranks and marks (falls back to digits past XII). */
export function romanNumeral(value: number): string {
  const n = Math.max(0, Math.round(Number.isFinite(value) ? value : 0));
  return ROMAN_NUMERALS[n] ?? String(n);
}

export function padScore(value: number): string {
  const digits = String(Math.max(0, Math.floor(value))).padStart(6, "0");
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

function press(action: () => void): (event: MouseEvent<HTMLButtonElement>) => void {
  return (event) => {
    event.currentTarget.blur();
    action();
  };
}

function Dot({ className = "" }: { className?: string }): ReactNode {
  return <span className={`inline-block h-1 w-1 ${className}`} aria-hidden="true" />;
}

/* -------------------------------------------------------------------------- */
/*                                   Glyphs                                   */
/* -------------------------------------------------------------------------- */

export function LogoMark({ className = "h-7 w-7" }: { className?: string }): ReactNode {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className}>
      <path d="M16 2.6 28.6 27.2H3.4L16 2.6Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" opacity=".5" />
      <path
        d="M16 6.4 19 15.2 26.6 22.6l-4.4-.6-2.4 3.4-1.6 3.4h-4.4L12.2 25.4 9.8 22 5.4 22.6 13 15.2 16 6.4Z"
        fill="currentColor"
        fillOpacity=".2"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path d="M16 11.6 18.2 19.4 16 24.4 13.8 19.4 16 11.6Z" fill="currentColor" />
    </svg>
  );
}

export function PlayGlyph({ className = "h-3 w-3" }: { className?: string }): ReactNode {
  return (
    <svg viewBox="0 0 12 12" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M2.2 10.8V1.2L10.8 6 2.2 10.8Z" />
    </svg>
  );
}

export function ArrowUpRight({ className = "h-4 w-4" }: { className?: string }): ReactNode {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
      <path d="M5 15 15 5M7.2 5H15v7.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function StoryIcon({ className = "h-[18px] w-[18px]" }: { className?: string }): ReactNode {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path d="M5 5.4c2.4-.9 4.8-.66 7 .86 2.2-1.52 4.6-1.76 7-.86v12.2c-2.4-.9-4.8-.66-7 .86-2.2-1.52-4.6-1.76-7-.86V5.4Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M12 6.3v12.2M8 9.2h1.8M14.2 9.2H16M8 12h1.8M14.2 12H16" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

export function SoundOnIcon({ className = "h-[18px] w-[18px]" }: { className?: string }): ReactNode {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path d="M4 9.5v5h3.3l4.2 3.6V5.9L7.3 9.5H4Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M15 9.2a4 4 0 0 1 0 5.6M17.7 6.5a7.8 7.8 0 0 1 0 11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function SoundOffIcon({ className = "h-[18px] w-[18px]" }: { className?: string }): ReactNode {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path d="M4 9.5v5h3.3l4.2 3.6V5.9L7.3 9.5H4Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="m15.3 9.5 4.6 5M19.9 9.5l-4.6 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function PauseIcon({ className = "h-[18px] w-[18px]" }: { className?: string }): ReactNode {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path d="M8.5 5.5v13M15.5 5.5v13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function ResumeIcon({ className = "h-[18px] w-[18px]" }: { className?: string }): ReactNode {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M7 4.4v15.2L19.5 12 7 4.4Z" />
    </svg>
  );
}

export function DragGlyph({ className = "h-5 w-5 text-neon-cyan" }: { className?: string }): ReactNode {
  return (
    <svg viewBox="0 0 28 28" fill="none" aria-hidden="true" className={className}>
      <circle cx="14" cy="14" r="10.5" stroke="currentColor" strokeWidth="1.2" strokeDasharray="2.5 3.5" opacity=".65" />
      <path d="M14 8v12M8 14h12" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M11.2 10.4 14 7.6l2.8 2.8M11.2 17.6 14 20.4l2.8-2.8M10.4 11.2 7.6 14l2.8 2.8M17.6 11.2 20.4 14l-2.8 2.8" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="14" cy="14" r="2" fill="currentColor" />
    </svg>
  );
}

export function Keycap({ children, wide = false }: { children: ReactNode; wide?: boolean }): ReactNode {
  return <kbd className={wide ? "keycap keycap--wide" : "keycap"}>{children}</kbd>;
}

/* -------------------------------------------------------------------------- */
/*                                    HUD                                     */
/* -------------------------------------------------------------------------- */

export function Hud({ hud }: { hud: HudState }): ReactNode {
  const isBoss = hud.mode === "boss";
  const progress = clamp01(hud.progress);
  const percent = Math.round(progress * 100);
  const kills = Math.min(hud.kills, hud.target);
  const barWidth = progress > 0 ? `${Math.max(2, progress * 100)}%` : "0%";
  const charge = clamp01(hud.charge);
  const chargePct = Math.round(charge * 100);
  const chargeReady = charge >= 0.995;

  return (
    <div className="hud-bar pointer-events-none absolute inset-x-0 top-0 z-20">
      <div className="mx-auto flex w-full max-w-[1280px] items-start gap-2 sm:gap-4">
        <div className="min-w-0 shrink-0">
          <div className="hud-label">Score</div>
          <div className="hud-score mt-1 font-mono text-[19px] leading-none font-semibold tracking-[-0.045em] text-ink tabular-nums sm:text-[23px]">
            <span key={hud.score} className="score-pop">
              {padScore(hud.score)}
            </span>
          </div>
          <div className="mt-1.5 flex max-w-[124px] flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[9px] leading-none font-semibold tracking-[0.14em] uppercase sm:max-w-none sm:flex-nowrap sm:text-[10px]">
            <span
              className={`${hud.chain > 1 ? "flex" : "pad-off hidden sm:flex"} items-center gap-1.5 text-cyber-lime transition-opacity duration-200 ${
                hud.chain > 1 ? "opacity-100" : "opacity-0"
              }`}
              aria-hidden={hud.chain <= 1}
            >
              <span className="chain-pip" />
              Chain ×{hud.chain}
            </span>
            <span className="flex items-center gap-1 text-[#ffe08a]" aria-label={`Pilot rank ${romanNumeral(hud.rank)}`}>
              <span className="inline-block h-[0.3rem] w-[0.3rem] rotate-45 bg-[#ffe08a]" aria-hidden="true" />
              Rank {romanNumeral(hud.rank)}
            </span>
            {hud.wingman ? (
              <span className="flex items-center gap-1 text-neon-cyan" aria-label={hud.drones ? `${hud.drones} support drones` : "Wingman linked"}>
                <span className="inline-block h-[0.3rem] w-[0.3rem] rotate-45 bg-neon-cyan" aria-hidden="true" />
                <span>{hud.drones ? `Drones ×${hud.drones}` : "PIP"} <span className="pad-off">· {["Form", "Hunt", "Guard"][hud.pipMode] ?? "Form"}</span></span>
              </span>
            ) : null}
            {hud.act <= 3 ? (
              <span
                className={`pad-off flex items-center gap-1 ${hud.buoys > 0 ? "text-[#ff8aa5]" : "text-white/35"}`}
                aria-label={`Jammer buoys silenced ${hud.buoys} of 6`}
              >
                <span className="inline-block h-[0.3rem] w-[0.3rem] rotate-45 bg-current" aria-hidden="true" />
                Jammers {hud.buoys}/6
              </span>
            ) : null}
            {hud.od > 0 ? (
              <span className="flex items-center gap-1 text-[#ff9a5c]" aria-label={`Overdrive ${hud.od} seconds`}>
                <span className="inline-block h-[0.3rem] w-[0.3rem] rotate-45 bg-current" aria-hidden="true" />
                OVR {hud.od}s
              </span>
            ) : null}
            {hud.ghost > 0 ? (
              <span className="flex items-center gap-1 text-[#e3b8ff]" aria-label={`Ghost ${hud.ghost} seconds`}>
                <span className="inline-block h-[0.3rem] w-[0.3rem] rotate-45 bg-current" aria-hidden="true" />
                Ghost {hud.ghost}s
              </span>
            ) : null}
            {hud.magnet > 0 ? (
              <span className="flex items-center gap-1 text-[#5cff9d]" aria-label={`Magnet ${hud.magnet} seconds`}>
                <span className="inline-block h-[0.3rem] w-[0.3rem] rotate-45 bg-current" aria-hidden="true" />
                Mag {hud.magnet}s
              </span>
            ) : null}
          </div>
          <div className="mt-1.5 flex items-center gap-1.5" aria-label={`Pilot level ${hud.pilotLv}`}>
            <span className="font-mono text-[8px] leading-none font-semibold tracking-[0.14em] text-[#ffd76a] uppercase">
              Pilot Lv {hud.pilotLv}
            </span>
            <span className="h-[3px] w-14 overflow-hidden rounded-full bg-white/[0.09]">
              <span
                className="block h-full rounded-full bg-gradient-to-r from-[#c47f12] to-[#ffd76a]"
                style={{ width: `${Math.round(Math.min(1, Math.max(0, hud.xp)) * 100)}%` }}
              />
            </span>
            {hud.mote ? (
              <span className="font-mono text-[8px] leading-none font-semibold tracking-[0.14em] text-neon-cyan uppercase">
                Mote
              </span>
            ) : null}
          </div>
          {hud.plan.length > 0 ? (
            <div className="pad-off mt-1 truncate font-mono text-[8px] leading-none tracking-[0.1em] text-white/40 uppercase">
              {hud.plan.map((id) => PLAN_PERKS.find((x) => x.id === id)?.name ?? id).join(" · ")}
            </div>
          ) : null}
          </div>

        <div className="hud-goal flex min-w-0 flex-1 flex-col items-center pt-0.5">
          <div className="flex w-[104px] items-center justify-between gap-2 min-[380px]:w-[132px] sm:w-[168px]">
            <span className="hud-label whitespace-nowrap">Sector {String(hud.sector).padStart(2, "0")}</span>
            <span
              className={`font-mono text-[9.5px] leading-none font-semibold tracking-[0.06em] tabular-nums sm:text-[10.5px] ${
                isBoss ? "text-signal-coral" : "text-white/55"
              }`}
            >
              {isBoss ? `${percent}%` : `${String(kills).padStart(2, "0")}/${String(hud.target).padStart(2, "0")}`}
            </span>
          </div>
          <div
            className={`relative mt-2 h-[5px] w-[104px] overflow-hidden rounded-[1px] min-[380px]:w-[132px] sm:w-[168px] ${
              isBoss ? "bg-signal-coral/15" : "bg-white/[0.09]"
            }`}
          >
            <div
              className={`absolute inset-y-0 left-0 rounded-[1px] transition-[width] duration-150 ease-out ${
                isBoss ? "bg-signal-coral" : "bg-cyber-lime"
              }`}
              style={{ width: barWidth }}
            />
            <div className="pointer-events-none absolute inset-0 flex justify-between" aria-hidden="true">
              {Array.from({ length: isBoss ? 7 : 4 }).map((_, index) => (
                <span key={index} className="h-full w-px bg-void/80" />
              ))}
            </div>
          </div>
          <div className="hud-kind mt-1.5 flex items-center gap-1.5 font-mono text-[8.5px] leading-none tracking-[0.2em] text-white/35 uppercase sm:text-[9px]">
            <span aria-hidden="true">—</span>
            {isBoss ? (hud.boss ?? (hud.sector === 10 ? "Cantor-01" : "Leviathan eye")) : "Hostiles"}
            <span aria-hidden="true">—</span>
          </div>
          <div
            className="hud-charge mt-2 flex w-[104px] items-center gap-2 min-[380px]:w-[132px] sm:w-[168px]"
            aria-hidden={charge <= 0.001}
          >
            <span
              className={`font-mono text-[8px] leading-none tracking-[0.2em] uppercase ${
                chargeReady ? "text-[#ff9a7a]" : "text-white/35"
              }`}
            >
              Charge
            </span>
            <div className="relative h-[4px] flex-1 overflow-hidden rounded-full bg-white/[0.08]">
              <div
                className={"charge-fill absolute inset-y-0 left-0 rounded-full" + (chargeReady ? " is-ready" : "")}
                style={{ width: chargePct > 0 ? `${Math.max(3, chargePct)}%` : "0%" }}
              />
            </div>
            <span
              className={`w-[42px] text-right font-mono text-[8px] leading-none font-semibold tracking-[0.08em] uppercase tabular-nums ${
                chargeReady ? "text-[#ffb199]" : "text-white/45"
              }`}
            >
              {chargeReady ? "READY" : `${chargePct}%`}
            </span>
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-end">
          <div className="hud-label">Hull</div>
          <div
            className="mt-1.5 flex items-center gap-[5px]"
            role="img"
            aria-label={`Hull integrity ${hud.hull} of ${hud.maxHull}`}
          >
            {Array.from({ length: hud.maxHull }).map((_, index) => (
              <span key={index} className={`hull-pip ${index < hud.hull ? "is-on" : ""}`} />
            ))}
          </div>
          <div
            className="mt-2 flex items-center gap-1.5 font-mono text-[9px] leading-none tracking-[0.12em] text-white/40 uppercase"
            aria-label={`Cannon mark ${hud.weapon}`}
          >
            <span className="flex gap-[2px]" aria-hidden="true">
              {[0, 1, 2, 3, 4, 5, 6].map((index) => (
                <span
                  key={index}
                  className={`h-[9px] w-[3.5px] -skew-x-12 ${index < hud.weapon ? "bg-neon-cyan" : "bg-white/[0.13]"}`}
                />
              ))}
            </span>
            <span className="hidden min-[380px]:inline">MK {romanNumeral(hud.weapon)}</span>
          </div>
          <div
            className="mt-1.5 flex items-center gap-1.5 font-mono text-[9px] leading-none tracking-[0.12em] text-white/40 uppercase"
            aria-label={`Missile tier ${romanNumeral(hud.missileTier)}`}
          >
            <span className="flex gap-[2px]" aria-hidden="true">
              {[0, 1, 2, 3, 4, 5, 6].map((index) => (
                <span
                  key={index}
                  className={`h-[9px] w-[3.5px] -skew-x-12 ${index < hud.missileTier ? "bg-[#ffb04a]" : "bg-white/[0.13]"}`}
                />
              ))}
            </span>
            <span className="hidden min-[380px]:inline">MSL {romanNumeral(hud.missileTier)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function InputHint({ pad = false, kind = "jet" }: { pad?: boolean; kind?: CraftKind }): ReactNode {
  const boat = kind !== "jet";
  if (pad) {
    return (
      <p className="pad-hint" role="status">
        <span>Left thumb steers</span>
        <span>{boat ? "Tap Jump to leap" : "Hold Fire, let go when full"}</span>
      </p>
    );
  }
  return (
    <div className="input-hint pointer-events-none absolute inset-x-0 bottom-[70px] z-20 flex justify-center px-4 sm:bottom-[104px]">
      <div className="input-desktop items-center gap-2.5 border border-white/10 bg-void/70 px-3 py-2 font-mono text-[10px] tracking-[0.16em] text-white/60 uppercase backdrop-blur-sm">
        <Keycap wide>Mouse</Keycap>
        <span>{boat ? "Steer + aim" : "Fly + aim"}</span>
        <Keycap wide>Left</Keycap>
        <span>Hold = fire + charge, release = power missile</span>
        <Keycap wide>Right</Keycap>
        <span>Lock enemy</span>
        <Keycap wide>Shift</Keycap>
        <span>Nitro</span>
        <Keycap>F</Keycap>
        <span>Missile</span>
        {boat ? (
          <>
            <Keycap>Z</Keycap>
            <span>Jump</span>
          </>
        ) : null}
      </div>
      <div className="input-touch items-center gap-2.5 border border-white/10 bg-void/70 px-3 py-2 font-mono text-[10px] tracking-[0.16em] text-white/60 uppercase backdrop-blur-sm">
        <DragGlyph className="h-4 w-4 text-neon-cyan" />
        <span>Drag to {boat ? "steer" : "fly"} + fire · release = power missile</span>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                                  Overlays                                  */
/* -------------------------------------------------------------------------- */

function JetGlyph({ jet, className = "h-7 w-7" }: { jet: number; className?: string }): ReactNode {
  const hull = {
    fill: "currentColor",
    fillOpacity: 0.16,
    stroke: "currentColor",
    strokeWidth: 1.5,
    strokeLinejoin: "round" as const,
  };
  return (
    <svg viewBox="0 0 44 44" fill="none" aria-hidden="true" className={className}>
      {jet === 6 ? (
        <>
          <path d="M22 4 24.6 14 27 15 38 26 37 33 27 31 24.6 27 24 36 24 41 20 41 20 36 19.4 27 17 31 7 33 6 26 17 15 19.4 14Z" {...hull} />
          <path d="M22 10 23.6 17 22 29 20.4 17Z" fill="currentColor" />
          <circle cx="22" cy="8.6" r="1.7" fill="currentColor" />
        </>
      ) : jet === 7 ? (
        <>
          <path d="M22 4 25 15 39 28 37 33 26 32 25 38 19 38 18 32 7 33 5 28 19 15Z" {...hull} />
          <path d="M17.4 14.6 11 18.4 11.8 20.6 17.8 17.8Z" {...hull} />
          <path d="M26.6 14.6 33 18.4 32.2 20.6 26.2 17.8Z" {...hull} />
          <path d="M22 11 24 19 22 31 20 19Z" fill="currentColor" />
        </>
      ) : jet === 5 ? (
        <>
          <path d="M22 4 25 13 34 18 43 21 41 24 34 23 31 27 26 24 24 30 22 32 20 30 18 24 13 27 10 23 3 24 1 21 10 18 19 13Z" {...hull} />
          <path d="M18 14 15.6 7.4 19 9 20 13Z" {...hull} />
          <path d="M26 14 28.4 7.4 25 9 24 13Z" {...hull} />
          <path d="M22 10 23.4 17 22 27 20.6 17Z" fill="currentColor" />
        </>
      ) : jet === 3 ? (
        <>
          <path d="M22 4 25 15 35 24 34 30 26 31 25 38 19 38 18 31 10 30 9 24 19 15Z" {...hull} />
          <path d="M22 7 23.4 15 22 27 20.6 15Z" fill="currentColor" />
          <path d="M21.4 33 22 41.6 22.6 33Z" fill="currentColor" />
        </>
      ) : jet === 4 ? (
        <>
          <path d="M22 5 25 15 39 28 37 33 26 32 25 38 19 38 18 32 7 33 5 28 19 15Z" {...hull} />
          <path d="M18 15 11 19 12 21.4 18 19Z" {...hull} />
          <path d="M26 15 33 19 32 21.4 26 19Z" {...hull} />
          <path d="M22 11 24 19 22 31 20 19Z" fill="currentColor" />
        </>
      ) : jet === 1 ? (
        <>
          <path d="M22 5 25 17 39 22 36 28 26 27 25 36 25 39 19 39 19 36 18 27 8 28 5 22 19 17Z" {...hull} />
          <path d="M22 12 24 20 22 30 20 20Z" fill="currentColor" />
        </>
      ) : jet === 2 ? (
        <>
          <path d="M22 5 25 16 41 27 38 32 29 31 26 27 25 38 19 38 18 27 15 31 6 32 3 27 19 16Z" {...hull} />
          <path d="M22 13 24.4 21 22 31 19.6 21Z" fill="currentColor" />
        </>
      ) : (
        <>
          <path d="M22 5 25 15 28 24 38 32 30 34 26 31 25 38 19 38 18 31 14 34 6 32 16 24 19 15Z" {...hull} />
          <path d="M22 11 24 19 22 29 20 19Z" fill="currentColor" />
        </>
      )}
    </svg>
  );
}

function jetStatRows(style: (typeof JET_STYLES)[number]): ReadonlyArray<readonly [string, number]> {
  const pct = (v: number): number => Math.round(Math.min(1, Math.max(0.06, v)) * 100);
  return [
    ["SPD", pct((style.speedMul - 0.85) / 0.4)],
    ["GUNS", pct((style.cannonDmgMul / style.cannonRateMul - 0.78) / 0.72)],
    ["HULL", pct(style.hullStart / 5)],
    ["POWER", pct((style.laserDmgMul * style.laserWidthMul - 0.82) / 0.5)],
  ];
}

/** Bikes only race: what counts is how they ride. */
function bikeRows(id: string): ReadonlyArray<readonly [string, number]> {
  const v = vesselOf(id);
  if (!v?.wheels) return [];
  const pct = (x: number, lo: number, hi: number): number => Math.round(Math.min(1, Math.max(0.08, 0.12 + (0.88 * (x - lo)) / (hi - lo))) * 100);
  const { grip, pull, brake, flick } = v.wheels;
  return [["Speed", pct(v.knots.full, 50, 83)], ["Pull", pct(pull[0], 11, 19)], ["Grip", pct(grip[0], 9, 16.5)], ["Brakes", pct(brake, 16, 29)], ["Turning", pct(flick, 2.8, 7)]];
}

/** The shelves of the hangar. */
const SHELVES: ReadonlyArray<{ kind: CraftKind; name: string; items: number[] }> = (
  [["jet", "Jets"], ["boat", "Speedboats"], ["ski", "Jet skis"], ["bike", "Motorbikes"]] as const
).map(([kind, name]) => ({ kind, name, items: SHIP_JETS.flatMap((_, i) => (craftKind(i) === kind ? [i] : [])) }));

export function StartOverlay({
  best,
  onStart,
  jet,
  color,
  onJet,
  onColor,
  onOpenStory,
  salvage,
  onOpenUpgrades,
  plan,
  onTogglePlan,
  pictures,
  onTurn,
  onBattle,
}: {
  best: number;
  onStart: () => void;
  jet: number;
  color: number;
  onJet: (jet: number) => void;
  onColor: (color: number) => void;
  onOpenStory: () => void;
  salvage: number;
  onOpenUpgrades: () => void;
  plan: PlanPerk[];
  onTogglePlan: (perk: PlanPerk) => void;
  pictures: string[];
  onTurn: (dx: number, dy: number) => void;
  /** Left out where there is no Team Battle. */
  onBattle?: () => void;
}): ReactNode {
  const [planOpen, setPlanOpen] = useState(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const strip = useRef<HTMLDivElement | null>(null);
  const ship = SHIP_JETS[jet] ?? SHIP_JETS[0];
  const style = JET_STYLES[jet] ?? JET_STYLES[0];
  const kind = craftKind(jet);
  const word = { jet: "jet", boat: "boat", ski: "jet ski", bike: "motorbike" }[kind];
  // The chosen paint is remembered for the water while a jet wears its own.
  const skin = skinFor(jet, color);
  const shelf = SHELVES.find((s) => s.kind === kind) ?? SHELVES[0];
  // Coming back to a shelf finds the craft that was picked there last.
  const picked = useRef<Partial<Record<CraftKind, number>>>({});
  picked.current[kind] = jet;

  // Left and right arrows flick through the hangar.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      if (document.querySelector('[role="dialog"]')) return;
      event.preventDefault();
      onJet((jet + (event.key === "ArrowRight" ? 1 : SHIP_JETS.length - 1)) % SHIP_JETS.length);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [jet, onJet]);

  useEffect(() => {
    const row = strip.current;
    const card = row?.children[shelf.items.indexOf(jet)];
    if (row && card instanceof HTMLElement) row.scrollTo({ left: card.offsetLeft - (row.clientWidth - card.offsetWidth) / 2, behavior: "smooth" });
  }, [jet, shelf]);

  return (
    <div className="mn absolute inset-0 z-30">
      <div
        className="mn-stage"
        title={`Drag to turn the ${word}`}
        onPointerDown={(event) => {
          last.current = { x: event.clientX, y: event.clientY };
          event.currentTarget.setPointerCapture(event.pointerId);
          setPlanOpen(false);
        }}
        onPointerMove={(event) => {
          if (!last.current) return;
          onTurn(event.clientX - last.current.x, event.clientY - last.current.y);
          last.current = { x: event.clientX, y: event.clientY };
        }}
        onLostPointerCapture={() => {
          last.current = null;
        }}
      />

      <div className="mn-lead">
        {/* The lettering itself is part of the poster behind the jet. */}
        <h1 className="sr-only">{TITLE}</h1>
        <button type="button" className="mn-launch" onClick={press(onStart)}>
          <PlayGlyph />
          {kind === "bike" ? "Race" : "Launch mission"}
          <kbd className="only-desktop">Enter</kbd>
        </button>
        <nav className="mn-links" aria-label="Before you fly">
          {onBattle ? (
            <button type="button" className="mn-battle" onClick={press(onBattle)}>
              Team Battle <b>Jets only</b>
            </button>
          ) : null}
          {kind === "bike" ? null : (
            <>
              <button type="button" onClick={press(onOpenUpgrades)}>
                Upgrades <b>{salvage} salvage</b>
              </button>
              <button type="button" aria-expanded={planOpen} onClick={press(() => setPlanOpen((open) => !open))}>
                Sortie plan <b>{plan.length} of 2</b>
              </button>
            </>
          )}
          <button type="button" onClick={press(onOpenStory)}>
            Mission log <b>Story and controls</b>
          </button>
        </nav>
        {planOpen && kind !== "bike" ? (
          <div className="mn-plan" role="group" aria-label="Pick up to two perks for the next run">
            <p>Pick up to two perks for the next run.</p>
            {PLAN_PERKS.map((perk) => {
              const on = plan.includes(perk.id);
              return (
                <button key={perk.id} type="button" aria-pressed={on} disabled={!on && plan.length >= 2} onClick={press(() => onTogglePlan(perk.id))}>
                  <span>{perk.name}</span>
                  <span>{perk.desc}</span>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      <section className="mn-spec" aria-label={`Selected ${word}`}>
        <h2 key={jet} className="mn-name">
          {ship.name}
        </h2>
        <p className="mn-role">{ship.role}</p>
        <p className="mn-ability">{style.ability.split(" · ").join(", ")}</p>
        <dl className="mn-bars">
          {(kind === "bike" ? bikeRows(ship.id) : jetStatRows(style)).map(([label, value]) => (
            <div key={label}>
              <dt>{{ SPD: "Speed", GUNS: "Guns", HULL: "Hull", POWER: "Missile" }[label] ?? label}</dt>
              <dd aria-label={`${value} percent`}>
                <span style={{ transform: `scaleX(${value / 100})` }} />
              </dd>
            </div>
          ))}
        </dl>
        <div className="mn-paint" role="group" aria-label="Paint">
          {SHIP_COLORS.map((item, index) => ((kind === "jet" && item.art) || item.team ? null : (
            <button
              key={item.id}
              type="button"
              aria-pressed={index === skin}
              aria-label={`${item.name} paint`}
              title={item.name}
              style={{ background: item.art ? `conic-gradient(from 210deg, ${item.trim[1]} 34%, ${item.trim[2]} 34% 60%, ${item.trim[0]} 60% 82%, ${item.trim[3]} 82%)` : `linear-gradient(135deg, ${item.trim[0]} 38%, ${item.trim[1]} 39% 68%, ${item.trim[2]} 69%)` }}
              onClick={press(() => onColor(index))}
            />
          )))}
          <span>{SHIP_COLORS[skin]?.name}</span>
        </div>
      </section>

      <div className="mn-hangar">
        <div className="mn-kinds" role="group" aria-label="What to drive">
          {SHELVES.map((s) => (
            <button key={s.kind} type="button" aria-pressed={s.kind === kind} onClick={press(() => s.kind !== kind && onJet(picked.current[s.kind] ?? s.items[0]))}>
              {s.name}
            </button>
          ))}
        </div>
        <div key={kind} className="mn-strip" ref={strip} role="group" aria-label={`Choose your ${word}`}>
          {shelf.items.map((index) => {
            const item = SHIP_JETS[index];
            return (
              <button key={item.id} type="button" aria-pressed={index === jet} aria-label={`${item.name}, ${item.role}`} onClick={press(() => onJet(index))}>
                {pictures[index] ? <img src={pictures[index]} alt="" draggable={false} /> : kind === "jet" || pictures.length === 0 ? <JetGlyph jet={index} className="h-14 w-14" /> : <i className="mn-blank" />}
                <span>{item.name.split(" ")[0]}</span>
              </button>
            );
          })}
        </div>
      </div>
      {best > 0 && kind !== "bike" ? <p className="mn-best">Best score {best.toLocaleString("en-US")}</p> : null}
    </div>
  );
}

export function PauseOverlay({
  onResume,
  onRestart,
  onMenu,
  onStory,
  plan = [],
}: {
  onResume: () => void;
  onRestart: () => void;
  onMenu: () => void;
  onStory?: () => void;
  plan?: PlanPerk[];
}): ReactNode {
  return (
    <div className="comic-pop is-pause absolute inset-0 z-30 flex items-center justify-center overflow-y-auto p-5">
      <div className="panel w-full max-w-[330px] p-6 sm:p-7">
        <div className="flex items-center gap-2">
          <Dot className="bg-neon-cyan" />
          <p className="font-mono text-[9.5px] tracking-[0.24em] text-neon-cyan uppercase">Flight suspended</p>
        </div>
        <h2 className="mt-3 font-display text-[2.65rem] leading-none font-bold tracking-[-0.04em] text-ink uppercase">
          Paused
        </h2>
        <p className="mt-3 text-[13px] leading-relaxed text-white/50">
          Take a breath. The monsters wait for you.
        </p>
        {plan.length > 0 ? (
          <p className="mt-2 font-mono text-[9px] tracking-[0.14em] text-[#ffd76a] uppercase">
            Plan · {plan.map((id) => PLAN_PERKS.find((x) => x.id === id)?.name ?? id).join(" · ")}
          </p>
        ) : null}
        <div className="mt-6 flex flex-col gap-2">
          <button type="button" className="btn btn-primary" onClick={press(onResume)}>
            <ResumeIcon className="h-3.5 w-3.5" />
            Resume flight
          </button>
          <button type="button" className="btn btn-outline" onClick={press(onRestart)}>
            Restart run
          </button>
          {onStory ? (
            <button type="button" className="btn btn-ghost" onClick={press(onStory)}>
              <StoryIcon className="h-3.5 w-3.5" />
              Mission log
            </button>
          ) : null}
          <button type="button" className="btn btn-ghost" onClick={press(onMenu)}>
            Abort to deck
          </button>
        </div>
        <p className="key-tip mt-4 text-center font-mono text-[9.5px] tracking-[0.18em] text-white/30 uppercase">
          {CRAZY ? "P to resume" : "P / Esc to resume"}
        </p>
      </div>
    </div>
  );
}

export function GameOverOverlay({
  hud,
  onStart,
  onMenu,
}: {
  hud: HudState;
  onStart: () => void;
  onMenu: () => void;
}): ReactNode {
  return (
    <div className="overlay-scroll absolute inset-0 z-30 flex flex-col items-center justify-center overflow-y-auto comic-pop is-over px-5 py-6 text-center sm:px-7">
      <div className="panel my-auto w-full max-w-[400px] p-5 sm:p-7">
        <div className="flex items-center gap-3 font-mono text-[9.5px] tracking-[0.24em] text-signal-coral uppercase">
          <span className="h-px flex-1 bg-signal-coral/40" aria-hidden="true" />
          Mission terminated
          <span className="h-px flex-1 bg-signal-coral/40" aria-hidden="true" />
        </div>

        <h2 className="result-title mt-4 text-ink uppercase">
          <span className="block text-ink">Signal</span>
          <span className="text-outline-coral block">Lost</span>
        </h2>

        {hud.newBest ? (
          <div className="mt-4 inline-flex items-center gap-2 border border-cyber-lime/40 bg-cyber-lime/10 px-3 py-1.5 font-mono text-[9.5px] tracking-[0.2em] text-cyber-lime uppercase">
            <Dot className="bg-cyber-lime" />
            New personal best
          </div>
        ) : (
          <p className="mt-4 font-mono text-[9.5px] tracking-[0.2em] text-white/35 uppercase">
            The line broke here
          </p>
        )}

        <div className="mt-5 border-y border-white/10">
          <div className="border-b border-white/10 py-4">
            <div className="font-mono text-[9.5px] tracking-[0.22em] text-white/40 uppercase">Final score</div>
            <div className="mt-1.5 font-mono text-[32px] leading-none font-semibold tracking-[-0.05em] text-cyber-lime tabular-nums sm:text-[36px]">
              {padScore(hud.score)}
            </div>
          </div>
          <div className="grid grid-cols-3 divide-x divide-white/10">
            <div className="px-2 py-3">
              <div className="font-mono text-[8.5px] tracking-[0.18em] text-white/35 uppercase">Best</div>
              <div className="mt-1.5 font-mono text-[13px] leading-none font-semibold text-ink tabular-nums">
                {padScore(hud.best)}
              </div>
            </div>
            <div className="px-2 py-3">
              <div className="font-mono text-[8.5px] tracking-[0.18em] text-white/35 uppercase">Sector</div>
              <div className="mt-1.5 font-mono text-[13px] leading-none font-semibold text-ink tabular-nums">
                {String(hud.sector).padStart(2, "0")}
              </div>
            </div>
            <div className="px-2 py-3">
              <div className="font-mono text-[8.5px] tracking-[0.18em] text-white/35 uppercase">Kills</div>
              <div className="mt-1.5 font-mono text-[13px] leading-none font-semibold text-ink tabular-nums">
                {String(hud.totalKills).padStart(2, "0")}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-3 divide-x divide-white/10 border-t border-white/10">
            <div className="px-2 py-3">
              <div className="font-mono text-[8.5px] tracking-[0.18em] text-white/35 uppercase">Accuracy</div>
              <div className="mt-1.5 font-mono text-[13px] leading-none font-semibold text-ink tabular-nums">{hud.acc}%</div>
            </div>
            <div className="px-2 py-3">
              <div className="font-mono text-[8.5px] tracking-[0.18em] text-white/35 uppercase">Time</div>
              <div className="mt-1.5 font-mono text-[13px] leading-none font-semibold text-ink tabular-nums">
                {String(Math.floor(hud.time / 60)).padStart(2, "0")}:{String(hud.time % 60).padStart(2, "0")}
              </div>
            </div>
            <div className="px-2 py-3">
              <div className="font-mono text-[8.5px] tracking-[0.18em] text-white/35 uppercase">Rank</div>
              <div className="mt-1.5 font-mono text-[13px] leading-none font-semibold text-[#ffe08a] tabular-nums">
                {romanNumeral(hud.rank)}
              </div>
            </div>
          </div>
        </div>

        <button type="button" className="btn btn-primary mt-5 h-[52px]" onClick={press(onStart)}>
          <PlayGlyph />
          Redeploy
        </button>
        <p className="mt-2.5 font-mono text-[9.5px] tracking-[0.18em] text-white/35 uppercase">
          <span className="only-desktop">Press enter to retry</span>
          <span className="only-touch">Tap to retry</span>
        </p>
        <button type="button" className="btn btn-ghost mt-1" onClick={press(onMenu)}>
          Back to menu
        </button>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                              Special weapons dock                          */
/* -------------------------------------------------------------------------- */

export function WeaponButtons({
  hud,
  onScatter,
  onNova,
  onBarrage,
  onThunder,
}: {
  hud: HudState;
  onScatter: () => void;
  onNova: () => void;
  onBarrage: () => void;
  onThunder: () => void;
}): ReactNode {
  const items = [
    { keyName: "M", name: "Scatter", ready: hud.scatter, action: onScatter, label: "Scatter cannon" },
    { keyName: "N", name: "Nova", ready: hud.nova, action: onNova, label: "Nova pulse" },
    { keyName: "B", name: "Barrage", ready: hud.barrage, action: onBarrage, label: "Rocket barrage" },
    { keyName: "V", name: "Thunder", ready: hud.thunder, action: onThunder, label: "Thunderstrike" },
  ];
  return (
    <div
      className="pointer-events-auto absolute right-3 bottom-3 z-20 flex gap-1.5 sm:right-4 sm:bottom-4"
      role="group"
      aria-label="Special weapons"
    >
      {items.map((item) => {
        const value = Math.min(1, Math.max(0, item.ready));
        const isReady = value >= 0.995;
        return (
          <button
            key={item.keyName}
            type="button"
            className={`weapon-btn ${isReady ? "is-ready" : ""}`}
            aria-label={`${item.label} (${item.keyName})`}
            title={`${item.label} (${item.keyName})`}
            onPointerDown={(event) => {
              event.preventDefault();
              item.action();
            }}
            onClick={(event) => {
              if (event.detail === 0) {
                event.preventDefault();
                item.action();
              }
            }}
          >
            <span className="weapon-key">{item.keyName}</span>
            <span className="weapon-name">{item.name}</span>
            <span className="weapon-bar" aria-hidden="true">
              <span style={{ width: `${Math.round(value * 100)}%` }} />
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** The missile rack: pick one, then fire it. The missiles themselves are drawn in 3D behind the cards (game3d/deck.ts). */
export function MissileMenu({ rack, onPick, onFire, count }: { rack: RackState; onPick: (i: number) => void; /** Left out where another button fires. */ onFire?: () => void; /** How many there are of each, where they have to be bought. */ count?: number[] }): ReactNode {
  const act = (run: () => void) => ({
    onPointerDown: (event: React.PointerEvent) => {
      event.preventDefault();
      run();
    },
    onClick: (event: React.MouseEvent) => {
      if (event.detail === 0) run();
    },
  });
  const loaded = (rack.ready[rack.pick] ?? 0) >= 1;
  return (
    <div className="missile-menu" role="group" aria-label="Missile menu">
      {RACK.map((m, i) => (
        <button
          key={m.id}
          type="button"
          className={`missile-card ${i === rack.pick ? "is-picked" : ""} ${rack.ready[i] >= 1 ? "is-ready" : ""}`}
          style={{ "--missile": m.color, "--load": `${Math.round((rack.ready[i] ?? 0) * 100)}%` } as React.CSSProperties}
          aria-pressed={i === rack.pick}
          aria-label={`${m.name} missile (${i + 1}). ${m.note}`}
          title={`${m.name}: ${m.note}`}
          {...act(() => onPick(i))}
        >
          <span className="missile-key">{i + 1}</span>
          <span className="missile-name">{m.name}</span>
          {count ? <span className="missile-count">{count[i] || ""}</span> : null}
        </button>
      ))}
      {onFire ? <button type="button" className={`missile-fire ${loaded || rack.watching ? "is-ready" : ""}`} aria-label={rack.watching ? "Back from the missile camera (F)" : "Fire the chosen missile (F)"} style={{ "--missile": RACK[rack.pick]?.color } as React.CSSProperties} {...act(onFire)}>
        <span>{rack.watching ? "Back" : "Fire"}</span>
        <kbd>F</kbd>
      </button> : null}
    </div>
  );
}

/** Hold-to-boost and hold-to-brake chevrons. */
export function ThrottleButtons({ onThrottle }: { onThrottle: (v: number) => void }): ReactNode {
  return (
    <div className="pointer-events-auto absolute right-3 bottom-[82px] z-20 flex flex-col gap-1.5 sm:right-4 sm:bottom-[92px]" role="group" aria-label="Speed">
      {[1, -1].map((dir) => (
        <button
          key={dir}
          type="button"
          className="weapon-btn !flex !h-12 !w-14 touch-none items-center justify-center"
          aria-label={dir > 0 ? "Hold for nitro (Shift)" : "Hold to brake (X)"}
          title={dir > 0 ? "Nitro (Shift)" : "Brake (X)"}
          onPointerDown={(event) => {
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            onThrottle(dir);
          }}
          onLostPointerCapture={() => onThrottle(0)}
          onContextMenu={(event) => event.preventDefault()}
        >
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={`h-7 w-7 ${dir > 0 ? "text-neon-cyan" : "rotate-180 text-signal-coral"}`}>
            <path d="M5 13l7-7 7 7M5 19l7-7 7 7" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                          Story: comms + mission log                        */
/* -------------------------------------------------------------------------- */

export function CommsToast({ comms, inside = false }: { comms: string; inside?: boolean }): ReactNode {
  return (
    <div className={`${inside ? "is-inside" : ""} comms-toast pointer-events-none absolute inset-x-0 top-[152px] z-20 flex justify-center px-4 sm:top-[166px]`}>
      <div
        key={comms}
        className="flex max-w-[min(94%,720px)] items-start gap-2 border border-white/10 border-l-2 border-l-[#ff8a5c] bg-void/75 px-3 py-2 font-mono text-[9px] leading-relaxed tracking-[0.08em] text-white/70 uppercase backdrop-blur-sm sm:text-[10px]"
      >
        <span className="mt-[1px] shrink-0 text-[#ff9a7a]">Comms</span>
        <span className="min-w-0">{comms}</span>
      </div>
    </div>
  );
}

export function StoryLog({
  maxSector,
  endings = [],
  onClose,
}: {
  maxSector: number;
  endings?: string[];
  onClose: () => void;
}): ReactNode {
  const unlocked = Math.max(0, Math.min(999, Math.floor(maxSector)));
  const entries = Array.from({ length: unlocked }, (_, index) => ({
    n: index + 1,
    beat: beatForSector(index + 1),
  }));
  const nextSector = unlocked + 1;
  const controls: ReadonlyArray<readonly [string, string]> = [
    ["Mouse", "Move it to fly: the jet turns toward the cursor and the guns aim there"],
    ["Keyboard", "WASD / arrow keys. W climbs, S dives. Move the mouse to take over again"],
    ["Boats and jet skis", "Pick one in the hangar. A and D steer, W is full throttle, S slows down. The turret follows the mouse, or finds its own target. Big leaps off the waves give points"],
    ["Motorbikes", "Bikes race. A and D lean into the turn, W is gas, S or X brakes, Shift is nitro, Z jumps, R brings you back to the road. Fifteen races in the career, and quick races on any road. The clock on top shows your time at every checkpoint; in a checkpoint race each one gives you more seconds"],
    ["Races", "Sprint, knockout, duel, time trial and police run. Close passes, jumps and riding right behind somebody fill your nitro. Space is Focus: time runs slower while the bar lasts"],
    ["Police in a race", "Patrol cars push you and block the road; every block has a gap. Stand still beside one and you are caught"],
    ["Jump", "Z on a boat, a jet ski or a motorbike (E works too). A jump off a wave or a ramp, or with nitro, goes higher and gives points"],
    ["Nitro", "Hold Shift, or push the mouse wheel up. The tank lasts about 4 seconds and refills by itself. X brakes"],
    ["Cockpit", "C sits you in the pilot's seat, C again goes back outside. All buttons on the side panels work"],
    ["Cockpit systems", "T auto pilot · Y auto shot · H night vision. Steering yourself takes over from the auto pilot"],
    ["Weather", "It changes by itself during the flight. J or the cloud button brings the next one"],
    ["Missile menu", "1 – 5 choose a missile, F or the middle mouse button fires it"],
    ["Missile camera", "Follows your missile to the blast while the jet flies itself, safe from hits. F or a click goes back; G turns it off or on"],
    ["Homing missiles", "Keep a target near the sight until LOCK. They launch by themselves"],
    ["Pick a target", "Right-click an enemy to lock it at once. Right-click empty sky to let go"],
    ["Fire + charge", "Hold the left mouse button or Space"],
    ["Power missile", "Release when the ring is full. One hit destroys any jet; bosses lose a big piece"],
    ["Specials", "M scatter · N nova · B barrage · V thunderstrike"],
    ["Pause / retry", `${CRAZY ? "P" : "P or Esc"} · Enter starts or retries`],
    ["Support drones", "Each level up brings one more, up to three. They fly with you and shoot. Q switches formation, hunt and guard"],
    ["Touch", "Left thumb steers. Hold Fire and let go when it is full. Hold Nitro, or tap it to keep it on. Every weapon has its own button"],
  ];

  return (
    <div
      className="story-overlay overlay-scroll absolute inset-0 z-30 overflow-y-auto px-5 pt-[62px] pb-8 sm:px-8 sm:pt-[74px]"
      role="dialog"
      aria-modal="true"
      aria-label="Mission log"
    >
      <div className="mx-auto w-full max-w-[820px]">
        <div className="flex items-center justify-between gap-3">
          <p className="font-mono text-[9.5px] tracking-[0.24em] text-[#ff9a7a] uppercase">Mission log</p>
          <button
            type="button"
            className="story-close"
            aria-label="Close mission log"
            onClick={press(onClose)}
          >
            <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
              <path d="m3 3 10 10M13 3 3 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <h2 className="mt-2 font-display text-[1.9rem] leading-[0.92] font-bold tracking-[-0.04em] text-ink uppercase">
          {STORY_TITLE}
        </h2>
        <div className="mt-3 space-y-2 text-[12px] leading-relaxed text-white/60">
          {STORY_PROLOGUE.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>

        <div className="mt-5 flex items-center gap-3 font-mono text-[9px] tracking-[0.22em] text-white/35 uppercase">
          <span className="h-px flex-1 bg-white/10" aria-hidden="true" />
          Transmissions
          <span className="h-px flex-1 bg-white/10" aria-hidden="true" />
        </div>

        {unlocked === 0 ? (
          <p className="mt-3 text-[11.5px] leading-relaxed text-white/45">
            No transmissions intercepted yet. Launch from Deck 01 to open the story.
          </p>
        ) : null}

        <ol className="mt-3 space-y-2.5">
          {entries.map(({ n, beat }) => (
            <li key={n} className="story-entry">
              <div className="flex items-baseline justify-between gap-3 font-mono text-[9px] tracking-[0.16em] uppercase">
                <span className="text-[#ffb199]">Sector {String(n).padStart(2, "0")}</span>
                <span className="text-white/35">{beat.tag}</span>
              </div>
              <p className="mt-1 text-[11.5px] leading-relaxed text-white/65">
                <span className="text-white/40">{beat.speaker}:</span> {beat.text}
              </p>
            </li>
          ))}
          {unlocked < SCRIPTED_BEATS ? (
            <li className="story-entry is-locked">
              <div className="flex items-baseline justify-between gap-3 font-mono text-[9px] tracking-[0.16em] uppercase">
                <span className="text-white/35">Sector {String(nextSector).padStart(2, "0")}</span>
                <span className="text-white/20">Locked</span>
              </div>
              <p className="mt-1 text-[11.5px] leading-relaxed text-white/30">
                Signal not yet intercepted. Reach this sector to decode the transmission.
              </p>
            </li>
          ) : null}
        </ol>

        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <section className="log-card" aria-label="Field guide">
            <p className="eyebrow text-[#8d9bb9]">Field guide</p>
            <ul className="mt-2.5 space-y-1">
              {GUIDE.map((entry) => (
                <li key={entry.kind} className="flex items-center gap-2">
                  <GuideIcon kind={entry.kind} />
                  <span
                    className={`font-mono text-[9.5px] font-semibold tracking-[0.12em] uppercase ${
                      entry.alien ? "text-[#c4a8ff]" : "text-white/75"
                    }`}
                  >
                    {entry.name}
                  </span>
                  <span className="ml-auto font-mono text-[9px] text-white/35 tabular-nums">{entry.points}</span>
                </li>
              ))}
            </ul>
          </section>

          <div className="flex flex-col gap-3">
            <section className="log-card" aria-label="Special weapons">
              <p className="eyebrow text-[#ff9a7a]">Special weapons</p>
              <ul className="mt-2.5 space-y-2">
                {SPECIALS.map((item) => (
                  <li key={item.key} className="flex items-start gap-2.5">
                    <Keycap>{item.key}</Keycap>
                    <span className="min-w-0">
                      <span className="block font-mono text-[9px] font-semibold tracking-[0.1em] text-white/75 uppercase">
                        {item.name}
                      </span>
                      <span className="mt-0.5 block text-[10.5px] leading-snug text-white/45">{item.desc}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-2.5 font-mono text-[8.5px] tracking-[0.12em] text-[#ffb04a]/80 uppercase">
                Auto homing missiles · upgrade with MSL capsules
              </p>
            </section>

            <section className="log-card" aria-label="Flight controls">
              <p className="eyebrow text-[#8d9bb9]">Flight controls</p>
              <dl className="mt-2.5 space-y-1.5 font-mono text-[9.5px] tracking-[0.06em] uppercase">
                {controls.map(([label, value]) => (
                  <div key={label} className="flex items-baseline justify-between gap-3">
                    <dt className="shrink-0 text-white/40">{label}</dt>
                    <dd className="text-right text-white/70">{value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>
        </div>

        <div className="mt-6">
          <div className="flex items-center gap-3 font-mono text-[9px] tracking-[0.22em] text-white/35 uppercase">
            <span className="h-px flex-1 bg-white/10" aria-hidden="true" />
            Endings witnessed
            <span className="h-px flex-1 bg-white/10" aria-hidden="true" />
          </div>
          <ul className="mt-3 space-y-2">
            {(Object.keys(ENDINGS) as EndingId[]).map((id) => {
              const seen = endings.includes(id);
              const def = ENDINGS[id];
              return (
                <li key={id} className={`story-entry ${seen ? "" : "is-locked"}`}>
                  <div className="flex items-baseline justify-between gap-3 font-mono text-[9px] tracking-[0.16em] uppercase">
                    <span className={seen ? "text-[#ffb199]" : "text-white/35"}>{def.title}</span>
                    <span className="text-white/25">{seen ? def.sub : id === "secret" ? "Secret — locked" : "Locked"}</span>
                  </div>
                  <p className="mt-1 text-[11.5px] leading-relaxed text-white/55">
                    {seen ? def.text : id === "secret" ? "Silence all six jammer buoys across Acts I–III, then face Cantor-01." : "Reach Cantor-01 at Sector 10 to choose how the patrol ends."}
                  </p>
                </li>
              );
            })}
          </ul>
        </div>

        <button type="button" className="btn btn-primary mt-5" onClick={press(onClose)}>
          Close log
        </button>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                            Ending choice (Act IV)                          */
/* -------------------------------------------------------------------------- */

export function EndingOverlay({
  buoys,
  secret,
  onChoose,
}: {
  buoys: number;
  secret: boolean;
  onChoose: (choice: EndingId) => void;
}): ReactNode {
  const choices: ReadonlyArray<{
    id: EndingId;
    title: string;
    desc: string;
    locked?: boolean;
  }> = [
    {
      id: "obey",
      title: "Obey Lantern",
      desc: "Sink the relay barge. Silence every ghost channel on the Shelf — and don't think about whose voice Lantern archives next.",
    },
    {
      id: "break",
      title: "Break Formation",
      desc: "Spare the barge and its living cargo. Lose carrier guidance forever, and fly blind toward the outer coast on a rescued frequency.",
    },
    {
      id: "secret",
      title: "Burn the Deck",
      desc: secret
        ? "All six jammers are dead. The storm deck tears open — and Oakhaven's own beacon has been relaying the Choir's signal all along."
        : `Secret ending locked — silence all six jammer buoys across Acts I–III. (${buoys}/6)`,
      locked: !secret,
    },
  ];

  return (
    <div className="ending-overlay comic-pop overlay-scroll absolute inset-0 z-30 flex items-center justify-center overflow-y-auto px-5 py-8 sm:px-8">
      <div className="panel my-auto w-full max-w-[600px] p-5 text-center sm:p-7">
        <div className="flex items-center gap-3 font-mono text-[9.5px] tracking-[0.24em] text-signal-coral uppercase">
          <span className="h-px flex-1 bg-signal-coral/40" aria-hidden="true" />
          Cantor-01 is down
          <span className="h-px flex-1 bg-signal-coral/40" aria-hidden="true" />
        </div>
        <h2 className="result-title mt-4 uppercase">
          <span className="block text-ink">The barge</span>
          <span className="text-outline-coral block">watches</span>
        </h2>
        <p className="mx-auto mt-4 max-w-[44ch] text-[13px] leading-relaxed text-white/60">
          Below you, the central relay barge drifts with its cargo of living voices. Lantern is already
          counting down. The ghost channel is holding its breath. Choose, Vesper-4.
        </p>

        <div className="mt-6 flex flex-col gap-2 text-left">
          {choices.map((choice) => (
            <button
              key={choice.id}
              type="button"
              disabled={choice.locked}
              className={`ending-choice ${choice.id === "secret" ? "is-secret" : ""}`}
              onClick={press(() => onChoose(choice.id))}
            >
              <span className="ending-choice-title">{choice.title}</span>
              <span className="ending-choice-desc">{choice.desc}</span>
            </button>
          ))}
        </div>
        <p className="mt-4 font-mono text-[9px] tracking-[0.18em] text-white/30 uppercase">
          The patrol continues into the endless dark either way
        </p>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                              Radar scope (diegetic)                        */
/* -------------------------------------------------------------------------- */

const BLIP_COLORS: readonly string[] = ["#ff5a3c", "#ff2a5a", "#ffb648", "#7dff9d", "#7df9ff", "#a8483a"];

export function Radar({ hud }: { hud: HudState }): ReactNode {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const hudRef = useRef(hud);
  hudRef.current = hud;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    let drawn = 0;
    const slow = window.matchMedia?.("(pointer: coarse)").matches;
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      // Phones save their time for the picture behind it.
      if (slow && now - drawn < 48) return;
      drawn = now;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const size = 74;
      if (canvas.width !== Math.round(size * dpr)) {
        canvas.width = Math.round(size * dpr);
        canvas.height = Math.round(size * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      const c = size / 2;
      const r = c - 3;

      // Scope face + range rings.
      ctx.beginPath();
      ctx.arc(c, c, r, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(6,14,26,0.72)";
      ctx.fill();
      ctx.strokeStyle = "rgba(125,249,255,0.4)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.strokeStyle = "rgba(125,249,255,0.16)";
      for (const rr of [r * 0.66, r * 0.33]) {
        ctx.beginPath();
        ctx.arc(c, c, rr, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(c - r, c);
      ctx.lineTo(c + r, c);
      ctx.moveTo(c, c - r);
      ctx.lineTo(c, c + r);
      ctx.stroke();

      // Rotating sweep with a fading trail.
      const ang = (now / 1000) * 1.9;
      for (let i = 0; i < 14; i += 1) {
        const a = ang - i * 0.055;
        ctx.beginPath();
        ctx.moveTo(c, c);
        ctx.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r);
        ctx.strokeStyle = `rgba(125,249,255,${0.35 * (1 - i / 14)})`;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }

      // The zone of Team Battle: where it stands, and dashed where it will stand next.
      const { rings } = hudRef.current;
      if (rings) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(c, c, r, 0, Math.PI * 2);
        ctx.clip();
        rings.forEach((z, i) => {
          ctx.beginPath();
          ctx.arc(c + z.x * (r - 4), c + z.y * (r - 4), z.r * (r - 4), 0, Math.PI * 2);
          ctx.setLineDash(i ? [3, 3] : []);
          ctx.strokeStyle = i ? "rgba(255,255,255,0.55)" : "#ff4a78";
          ctx.lineWidth = i ? 1 : 1.8;
          ctx.stroke();
        });
        ctx.restore();
      }

      // Contacts.
      for (const b of hudRef.current.blips) {
        const bx = c + b.x * (r - 4);
        const by = c + b.y * (r - 4);
        ctx.beginPath();
        ctx.arc(bx, by, b.k === 1 ? 3 : 1.9, 0, Math.PI * 2);
        ctx.fillStyle = BLIP_COLORS[b.k] ?? "#ff5a3c";
        ctx.fill();
      }

      // Own ship.
      ctx.beginPath();
      ctx.moveTo(c, c - 4);
      ctx.lineTo(c + 3, c + 3);
      ctx.lineTo(c - 3, c + 3);
      ctx.closePath();
      ctx.fillStyle = "#ffffff";
      ctx.fill();
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div className="radar pointer-events-none absolute bottom-3 left-3 z-20 sm:bottom-4 sm:left-4" aria-hidden="true">
      <canvas ref={ref} style={{ width: 74, height: 74 }} />
      <p className="mt-0.5 text-center font-mono text-[7.5px] tracking-[0.22em] text-white/35 uppercase">Scope</p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                            Hangar upgrades (salvage)                       */
/* -------------------------------------------------------------------------- */

export function UpgradesOverlay({
  meta,
  onBuy,
  onClose,
}: {
  meta: MetaState;
  onBuy: (key: UpgradeKey) => void;
  onClose: () => void;
}): ReactNode {
  return (
    <div
      className="story-overlay overlay-scroll absolute inset-0 z-40 overflow-y-auto px-5 pt-[62px] pb-8 sm:px-8 sm:pt-[74px]"
      role="dialog"
      aria-modal="true"
      aria-label="Hangar upgrades"
    >
      <div className="mx-auto w-full max-w-[560px]">
        <div className="flex items-center justify-between gap-3">
          <p className="font-mono text-[9.5px] tracking-[0.24em] text-[#ffd76a] uppercase">Hangar upgrades</p>
          <button type="button" className="story-close" aria-label="Close upgrades" onClick={press(onClose)}>
            <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
              <path d="m3 3 10 10M13 3 3 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="mt-3 flex items-baseline justify-between gap-3 border-b border-white/10 pb-3">
          <h2 className="font-display text-[1.7rem] leading-none font-bold tracking-[-0.03em] text-ink uppercase">
            Salvage bay
          </h2>
          <p className="font-mono text-[12px] font-semibold text-[#ffd76a] tabular-nums">
            {meta.salvage} <span className="text-[9px] tracking-[0.18em] text-white/40 uppercase">salvage</span>
          </p>
        </div>
        <p className="mt-2.5 text-[11.5px] leading-relaxed text-white/50">
          Every run that ends in fire pays out salvage (score ÷ 250, +15 per boss). Spend it here —
          upgrades are permanent and apply to every jet.
        </p>

        <ul className="mt-4 space-y-2">
          {UPGRADE_DEFS.map((def) => {
            const level = meta.lv[def.key] ?? 0;
            const maxed = level >= def.max;
            const cost = maxed ? 0 : def.costs[level] ?? 0;
            const afford = meta.salvage >= cost;
            return (
              <li key={def.key} className="upgrade-row">
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-mono text-[10px] font-semibold tracking-[0.12em] text-white/80 uppercase">
                      {def.name}
                    </span>
                    <span className="flex gap-[3px]" aria-hidden="true">
                      {Array.from({ length: def.max }).map((_, i) => (
                        <span
                          key={i}
                          className={`h-[8px] w-[14px] -skew-x-12 ${i < level ? "bg-[#ffd76a]" : "bg-white/[0.12]"}`}
                        />
                      ))}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-snug text-white/45">{def.desc}</p>
                </div>
                <button
                  type="button"
                  className="upgrade-buy"
                  disabled={maxed || !afford}
                  onClick={press(() => onBuy(def.key))}
                >
                  {maxed ? "Full" : `Buy for ${cost}`}
                </button>
              </li>
            );
          })}
        </ul>

        <button type="button" className="btn btn-primary mt-5" onClick={press(onClose)}>
          Back to menu
        </button>
      </div>
    </div>
  );
}
