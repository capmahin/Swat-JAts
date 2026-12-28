import { useEffect, useRef, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { RACK } from "../game/rack";
import type { HudState } from "../game/types";
import type { GameActions } from "../game/useGame";
import { padScore, romanNumeral } from "./ui";
import "../cockpit.css";

/** Presses act at once on touch; Enter and Space still work for the keyboard. */
export const tap = (run: () => void) => ({
  onPointerDown: (event: PointerEvent) => {
    event.preventDefault();
    run();
  },
  onClick: (event: React.MouseEvent) => {
    if (event.detail === 0) run();
  },
});

/** For controls that work for as long as they are held. */
export const hold = (run: (on: boolean) => void) => ({
  onPointerDown: (event: PointerEvent<HTMLElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    run(true);
  },
  onLostPointerCapture: () => run(false),
  onContextMenu: (event: React.MouseEvent) => event.preventDefault(),
});

const BLIPS = ["#ff5a44", "#ff2a3c", "#ffc06a", "#e8ffe9", "#7df9ff"];

/** The big square radar: your jet in the middle, the nose pointing up. */
function RadarScreen({ hud }: { hud: HudState }): ReactNode {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const live = useRef(hud);
  live.current = hud;
  useEffect(() => {
    const canvas = ref.current;
    const g = canvas?.getContext("2d");
    if (!canvas || !g) return;
    const S = 300;
    canvas.width = canvas.height = S;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let drawn = 0;
    const slow = window.matchMedia("(pointer: coarse)").matches;
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (slow && now - drawn < 48) return;
      drawn = now;
      const c = S / 2;
      g.fillStyle = "#04200e";
      g.fillRect(0, 0, S, S);
      g.lineWidth = 1.5;
      g.strokeStyle = "rgba(120,255,155,0.2)";
      g.beginPath();
      for (let i = 1; i < 6; i += 1) {
        g.moveTo((i * S) / 6, 0);
        g.lineTo((i * S) / 6, S);
        g.moveTo(0, (i * S) / 6);
        g.lineTo(S, (i * S) / 6);
      }
      g.stroke();
      g.strokeStyle = "rgba(120,255,155,0.5)";
      g.beginPath();
      for (const r of [0.32, 0.64, 0.94]) {
        g.moveTo(c + c * r, c);
        g.arc(c, c, c * r, 0, 6.2832);
      }
      g.stroke();
      // The sweep leaves an afterglow behind it.
      const a = still ? -1.57 : now / 900;
      const beam = g.createConicGradient(a, c, c);
      beam.addColorStop(0, "rgba(120,255,155,0)");
      beam.addColorStop(0.78, "rgba(120,255,155,0)");
      beam.addColorStop(1, "rgba(120,255,155,0.55)");
      g.fillStyle = beam;
      g.beginPath();
      g.arc(c, c, c * 0.94, 0, 6.2832);
      g.fill();
      for (const b of live.current.blips) {
        const [x, y] = [c + b.x * c * 0.9, c + b.y * c * 0.9];
        g.fillStyle = g.strokeStyle = BLIPS[b.k] ?? BLIPS[0];
        g.lineWidth = 3;
        if (b.k === 1) {
          g.strokeRect(x - 11, y - 11, 22, 22);
          g.fillRect(x - 5, y - 5, 10, 10);
        } else {
          g.beginPath();
          g.arc(x, y, b.k === 0 ? 7 : 5, 0, 6.2832);
          g.fill();
        }
      }
      g.fillStyle = "#e8ffe9";
      g.beginPath();
      for (const [x, y] of [[0, -13], [4, -2], [13, 6], [4, 5], [4, 12], [-4, 12], [-4, 5], [-13, 6], [-4, -2]]) g.lineTo(c + x, c + y);
      g.fill();
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} className="pit-radar" aria-hidden="true" />;
}

function Switch({ name, keyName, on, state, onPress }: { name: string; keyName: string; on: boolean; state: string; onPress: () => void }): ReactNode {
  return (
    <button type="button" className={`pit-key ${on ? "is-on" : ""}`} aria-pressed={on} title={`${name} (${keyName})`} aria-label={`${name}: ${state} (${keyName})`} {...tap(onPress)}>
      <span>{name}</span>
      <b>{state}</b>
    </button>
  );
}

const ORDERS = ["Form", "Hunt", "Guard"];

/** The panels on both sides of the cockpit view. Every button on them works. */
export function CockpitPanels({ hud, actions, pad = false }: { hud: HudState; actions: GameActions; /** The touch controls take over engine, specials and triggers. */ pad?: boolean }): ReactNode {
  const { pit, rack } = hud;
  if (!pit || !rack) return null;
  const pct = (v: number): string => `${Math.round(Math.min(1, Math.max(0, v)) * 100)}%`;
  const loaded = rack.ready.filter((v) => v >= 1).length;
  const boss = hud.mode === "boss" && hud.boss;
  const drones = hud.drones ?? 0;
  // Phones leave out what the gunsight already shows.
  const facts: Array<[string, string, boolean?]> = [
    ["Score", padScore(hud.score)],
    ["Kills", `${Math.min(hud.kills, hud.target)}/${hud.target}`],
    ["Altitude", `${pit.alt} m`],
    ["Speed", `${pit.kmh} km/h`],
    ["G-force", pit.g.toFixed(1), pit.g >= 7],
    ["Missiles", `${loaded}/${RACK.length}`],
    ["Guns", `Mk ${romanNumeral(hud.weapon)}`],
  ];
  if (hud.chain > 1) facts.push(["Chain", `x${hud.chain}`]);
  if (hud.od > 0) facts.push(["Overdrive", `${hud.od} s`]);
  if (hud.ghost > 0) facts.push(["Ghost", `${hud.ghost} s`]);
  if (hud.magnet > 0) facts.push(["Magnet", `${hud.magnet} s`]);
  const specials: Array<[string, string, number, () => void]> = [
    ["M", "Scatter", hud.scatter, actions.scatter],
    ["N", "Nova", hud.nova, actions.nova],
    ["B", "Barrage", hud.barrage, actions.barrage],
    ["V", "Thunder", hud.thunder, actions.thunder],
  ];
  const ready = (rack.ready[rack.pick] ?? 0) >= 1;
  return (
    <div className={`pit ${pad ? "has-pad" : ""}`}>
      <div className={`pit-goal ${boss ? "is-boss" : ""}`} role="status">
        <span>{boss ? hud.boss : `Sector ${hud.sector}`}</span>
        <i style={{ "--v": pct(hud.progress) } as CSSProperties} />
      </div>

      <div className="pit-side pit-left">
        <RadarScreen hud={hud} />
        <dl className="pit-facts">
          {facts.map(([k, v, hot]) => (
            <div key={k} className={`${hot ? "is-hot" : ""} ${["Altitude", "Speed", "G-force"].includes(k) ? "is-double" : ""}`}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <div className="pit-keys" role="group" aria-label="Flight systems">
          <Switch name="Auto pilot" keyName="T" on={pit.autoFly} state={pit.autoFly ? "On" : "Off"} onPress={() => actions.autoPilot()} />
          <Switch name="Auto shot" keyName="Y" on={pit.autoShot} state={pit.autoShot ? "On" : "Off"} onPress={() => actions.autoShot()} />
          <Switch name="Night vision" keyName="H" on={pit.night} state={pit.night ? "On" : "Off"} onPress={() => actions.nightVision()} />
          {drones > 0 ? <Switch name={`Drones ${drones}`} keyName="Q" on={hud.pipMode > 0} state={ORDERS[hud.pipMode] ?? "Form"} onPress={() => actions.droneOrder()} /> : null}
        </div>
      </div>

      {pad ? null : <div className="pit-engine" role="group" aria-label="Engine">
        <button type="button" className="pit-key" aria-label="Hold for nitro (Shift)" title="Nitro (Shift)" {...hold((on) => actions.throttle(on ? 1 : 0))}>
          Nitro
        </button>
        <div className={`pit-lever ${pit.burning ? "is-burning" : ""}`} style={{ "--v": pct(pit.nitro) } as CSSProperties} aria-hidden="true">
          <span>{pct(pit.nitro)}</span>
        </div>
        <button type="button" className="pit-key" aria-label="Hold to brake (X)" title="Brake (X)" {...hold((on) => actions.throttle(on ? -1 : 0))}>
          Brake
        </button>
      </div>}

      <div className="pit-side pit-right">
        <div className={`pit-health ${hud.hull <= 1 ? "is-low" : ""}`} role="img" aria-label={`Health ${hud.hull} of ${hud.maxHull}`}>
          <span>Health</span>
          <div>
            {Array.from({ length: hud.maxHull }, (_, i) => (
              <i key={i} className={i < hud.hull ? "is-full" : ""} />
            ))}
          </div>
        </div>
        {pad ? null : <div className="pit-specials" role="group" aria-label="Special weapons">
          {specials.map(([key, name, v, run]) => (
            <button key={key} type="button" className={v >= 0.995 ? "is-ready" : ""} style={{ "--v": pct(v) } as CSSProperties} aria-label={`${name} (${key})`} title={`${name} (${key})`} {...tap(run)}>
              <b>{key}</b>
              <span>{name}</span>
            </button>
          ))}
        </div>}
        <div className="pit-rack" role="group" aria-label="Missile menu">
          {RACK.map((m, i) => (
            <button
              key={m.id}
              type="button"
              className={`${i === rack.pick ? "is-picked" : ""} ${rack.ready[i] >= 1 ? "is-ready" : ""}`}
              style={{ "--c": m.color, "--v": pct(rack.ready[i] ?? 0) } as CSSProperties}
              aria-pressed={i === rack.pick}
              aria-label={`${m.name} missile (${i + 1}). ${m.note}`}
              title={`${m.name}: ${m.note}`}
              {...tap(() => actions.pickMissile(i))}
            >
              <svg viewBox="0 0 64 16" aria-hidden="true">
                <path d="M2 8 L14 4.5 H46 L60 8 L46 11.5 H14 Z M14 4.5 L6 0 H12 L22 4.5 M14 11.5 L6 16 H12 L22 11.5 M36 4.5 L31 1 H36 L42 4.5 M36 11.5 L31 15 H36 L42 11.5" fill="currentColor" />
              </svg>
              <span>{m.name}</span>
            </button>
          ))}
        </div>
        {pad ? null : <div className="pit-fire">
          <button type="button" className={`pit-gun ${hud.charge >= 1 ? "is-full" : ""}`} style={{ "--v": pct(hud.charge) } as CSSProperties} aria-label="Hold to fire the guns and charge a power missile (Space)" title="Guns (hold)" {...hold((on) => actions.gun(on))}>
            Gun
          </button>
          <button type="button" className={`pit-msl ${ready || rack.watching ? "is-ready" : ""} ${pit.locked ? "is-locked" : ""}`} aria-label={rack.watching ? "Back to the jet (F)" : "Fire the chosen missile (F)"} title="Missile (F)" {...tap(actions.fireMissile)}>
            {rack.watching ? "Back" : "Missile"}
          </button>
        </div>}
      </div>
    </div>
  );
}
