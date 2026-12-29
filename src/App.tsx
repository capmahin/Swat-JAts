import { useEffect, useState } from "react";
import {
  CommsToast,
  EndingOverlay,
  GameOverOverlay,
  Hud,
  InputHint,
  LogoMark,
  MissileMenu,
  PauseIcon,
  PauseOverlay,
  Radar,
  ResumeIcon,
  SoundOffIcon,
  SoundOnIcon,
  StartOverlay,
  StoryIcon,
  StoryLog,
  ThrottleButtons,
  UpgradesOverlay,
  WeaponButtons,
} from "./components/ui";
import { CockpitPanels } from "./components/cockpit";
import { Rehearsal } from "./components/rehearsal";
import { goWide, TouchPad, TurnPhone, usePortrait, useRightDevice, useTouch } from "./components/touch";
import { HOSTED, page } from "./game/sideways";
import { CRAZY, TITLE } from "./game/edition";
import type { Phase } from "./game/types";
import { useGame } from "./game/useGame";
import { craftKind } from "./game/vector";

function headerStatus(phase: Phase): { label: string; dot: string } {
  switch (phase) {
    case "playing":
      return { label: "In flight", dot: "bg-cyber-lime" };
    case "paused":
      return { label: "Holding", dot: "bg-[#ffb648]" };
    case "gameover":
      return { label: "Signal lost", dot: "bg-signal-coral" };
    case "menu":
    default:
      return { label: "Standby", dot: "bg-white/35" };
  }
}

function ScreenIcon({ full }: { full: boolean }): React.ReactNode {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="h-[18px] w-[18px]">
      {full ? (
        <path
          d="M9.5 4.5v5h-5M14.5 4.5v5h5M9.5 19.5v-5h-5M14.5 19.5v-5h5"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <path
          d="M4.5 9.5h5v-5M19.5 9.5h-5v-5M4.5 14.5h5v5M19.5 14.5h-5v5"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

export default function App() {
  const { canvasRef, trial, sketch, pictures, hud, phase, soundOn, ship, storyMax, endingInfo, endings, camMode, cycleCam, meta, buyUpgrade, plan, togglePlan, actions, quiet, resting, retry, toggleSound, setJet, setColor } = useGame();
  const [storyOpen, setStoryOpen] = useState(false);
  const [upgradesOpen, setUpgradesOpen] = useState(false);
  const [isFull, setIsFull] = useState(false);
  const inRun = phase === "playing" || phase === "paused";
  const paused = phase === "paused";
  const status = headerStatus(phase);
  const touch = useTouch();
  const portrait = usePortrait();
  useRightDevice(phase === "menu");
  const pad = touch && phase === "playing" && Boolean(hud.rack);
  /** Only where the page can't turn itself (sideways.ts): phones held upright are asked to turn once; whoever wants to play upright may. */
  const [uprightOk, setUprightOk] = useState(false);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    const top = (page() ?? window).document;
    const sync = () => setIsFull(Boolean(top.fullscreenElement));
    top.addEventListener("fullscreenchange", sync);
    sync();
    return () => top.removeEventListener("fullscreenchange", sync);
  }, []);

  const { pad: setPad, pause, resume } = actions;
  useEffect(() => setPad(touch), [touch, setPad]);
  const mustTurn = touch && portrait && !uprightOk && phase === "playing";
  useEffect(() => {
    if (!mustTurn) return;
    // Phones that can turn by themselves get a moment to do so.
    const id = window.setTimeout(() => {
      pause();
      setAsking(true);
    }, 700);
    return () => window.clearTimeout(id);
  }, [mustTurn, pause]);
  useEffect(() => {
    if (!asking || portrait) return;
    setAsking(false);
    resume();
  }, [asking, portrait, resume]);

  // On a phone the very first tap already fills the screen.
  useEffect(() => {
    if (!touch) return;
    const first = (): void => goWide();
    window.addEventListener("click", first, { capture: true, once: true });
    return () => window.removeEventListener("click", first, true);
  }, [touch]);

  const toggleFullscreen = () => {
    try {
      const top = (page() ?? window).document;
      if (top.fullscreenElement) {
        void top.exitFullscreen?.().catch(() => undefined);
      } else {
        void top.documentElement.requestFullscreen?.().catch(() => undefined);
      }
    } catch {
      /* fullscreen may be unavailable (e.g. sandboxed iframes) */
    }
  };

  // While a pop-up is open the keyboard belongs to it: Escape closes it, and
  // nothing reaches the game underneath.
  useEffect(() => {
    if (!storyOpen && !upgradesOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Tab") return;
      if ((event.key === "Enter" || event.key === " ") && document.activeElement instanceof HTMLButtonElement) return;
      event.stopImmediatePropagation();
      if (event.key !== "Escape") return;
      event.preventDefault();
      setStoryOpen(false);
      setUpgradesOpen(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [storyOpen, upgradesOpen]);

  const closeStory = () => setStoryOpen(false);
  const startRun = () => {
    setStoryOpen(false);
    actions.start();
    if (touch) goWide();
  };
  const resumeRun = () => {
    actions.resume();
    if (touch) goWide();
  };

  return (
    <div className={`arena-root ${touch ? "is-touch" : ""} ${pad ? "is-pad" : ""} relative h-[100dvh] w-full overflow-hidden bg-void font-display text-ink antialiased`}>
      <section className="arena absolute inset-0" aria-label={`${TITLE} game`}>
        <canvas
          ref={canvasRef}
          className="absolute inset-0 h-full w-full touch-none select-none"
          role="application"
          aria-label="3D flight playfield. Move the mouse to fly and aim, hold the left button to fire and charge, release to launch a power missile, right-click an enemy to lock it, and use the wheel for speed. Keys 1 to 5 choose a missile, F or the middle button fires it. Or use WASD or the arrow keys to bank and climb, Shift for nitro, X to brake, Z to jump with a boat, a jet ski or a motorbike, C for the cockpit view, J for the next weather, T for the auto pilot, Y for auto shot, H for night vision in the cockpit, hold Space to fire and charge, release to launch it, M N B V for specials, and press P or Escape to pause. On a touch screen, the left thumb steers with the stick and the right thumb holds Fire; let go of a full Fire button for the power missile."
        />

        <div className="screen-fx" aria-hidden="true" />

        {/* Floating top bar: branding, flight status and controls. */}
        <header className={`pointer-events-none absolute inset-x-0 top-0 z-40 ${phase === "menu" ? "" : "is-flying"}`}>
          <div className="topbar mx-auto flex h-11 w-full max-w-[1760px] items-center justify-between gap-3 px-3 sm:h-12 sm:px-5 lg:px-7">
            <div className={`pad-off flex min-w-0 items-center gap-2.5 ${phase === "menu" ? "invisible" : ""}`}>
              <LogoMark className="h-6 w-6 shrink-0 text-cyber-lime sm:h-7 sm:w-7" />
              <span className="font-display text-[13px] leading-none font-bold tracking-[0.18em] text-ink uppercase sm:text-[15px]">
                {TITLE}
              </span>
              <span className="hidden items-center border border-white/10 px-1.5 py-1 font-mono text-[8px] leading-none tracking-[0.18em] text-white/35 uppercase lg:inline-flex">
                Arcade
              </span>
            </div>

            <div
              className="pad-off pointer-events-none absolute top-1/2 left-1/2 hidden -translate-x-1/2 -translate-y-1/2 items-center gap-2 font-mono text-[9.5px] tracking-[0.22em] text-white/45 uppercase md:in-[.is-flying]:flex"
              aria-live="polite"
            >
              <span className={`inline-block h-1 w-1 ${status.dot}`} aria-hidden="true" />
              <span>{status.label}</span>
              <span className="text-white/20">/</span>
              <span className="text-white/60">Sector {String(hud.sector).padStart(2, "0")}</span>
            </div>

            <div className="pointer-events-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                className="icon-btn"
                aria-label={`Camera view: ${["Cinematic", "Wide", "Chase", { jet: "Cockpit", boat: "Helm", ski: "Helm", bike: "Rider" }[craftKind(ship.jet)]][camMode] ?? "Cinematic"} (tap to change)`}
                title={`Camera: ${["Cinematic", "Wide", "Chase", { jet: "Cockpit", boat: "Helm", ski: "Helm", bike: "Rider" }[craftKind(ship.jet)]][camMode] ?? "Cinematic"}`}
                onClick={cycleCam}
              >
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="h-[18px] w-[18px]">
                  <rect x="3" y="7" width="12" height="10" stroke="currentColor" strokeWidth="1.5" />
                  <path d="M15 10.4 21 7v10l-6-3.6" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
                  <circle cx="9" cy="12" r="2.4" stroke="currentColor" strokeWidth="1.4" />
                  <circle cx="9" cy="12" r="0.8" fill="currentColor" />
                </svg>
              </button>
              {phase === "playing" && hud.weather ? (
                <button type="button" className="icon-btn" aria-label={`Weather: ${hud.weather}. Press for the next one (J)`} title={`Weather: ${hud.weather} (J)`} onClick={(event) => {
                  event.currentTarget.blur();
                  actions.weather();
                }}>
                  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="h-[18px] w-[18px]">
                    <path d="M7 15.5a3.7 3.7 0 0 1 .3-7.4 5 5 0 0 1 9.5 1.2 3.2 3.2 0 0 1-.3 6.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                    <path d="m12.8 11.5-2.6 4.4h3.4l-2.4 4.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              ) : null}
              {HOSTED ? null : <button
                type="button"
                className={`pad-off icon-btn ${isFull ? "is-on" : ""}`}
                aria-label={isFull ? "Exit fullscreen" : "Enter fullscreen"}
                aria-pressed={isFull}
                title={isFull ? "Exit fullscreen" : "Fullscreen"}
                onClick={(event) => {
                  event.currentTarget.blur();
                  toggleFullscreen();
                }}
              >
                <ScreenIcon full={isFull} />
              </button>}
              <button
                type="button"
                className="pad-off icon-btn"
                aria-label="Mission log"
                title="Mission log"
                onClick={(event) => {
                  event.currentTarget.blur();
                  if (phase === "playing") actions.pause();
                  setStoryOpen((open) => !open);
                }}
              >
                <StoryIcon />
              </button>
              {inRun ? (
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={paused ? "Resume game" : "Pause game"}
                  title={paused ? "Resume (P)" : "Pause (P)"}
                  onClick={(event) => {
                    event.currentTarget.blur();
                    if (phase === "playing") actions.pause();
                    else resumeRun();
                  }}
                >
                  {paused ? <ResumeIcon /> : <PauseIcon />}
                </button>
              ) : null}
              <button
                type="button"
                className={`icon-btn ${soundOn && !quiet ? "" : "text-white/35"}`}
                aria-label={soundOn ? "Mute sound" : "Enable sound"}
                title={quiet ? "Muted by CrazyGames" : soundOn ? "Mute sound" : "Enable sound"}
                onClick={(event) => {
                  event.currentTarget.blur();
                  toggleSound();
                }}
              >
                {soundOn && !quiet ? <SoundOnIcon /> : <SoundOffIcon />}
              </button>
            </div>
          </div>
        </header>

        {inRun && !hud.pit ? <Hud hud={hud} /> : null}
        {phase === "playing" && hud.hull <= 1 ? <div className="danger-vignette" aria-hidden="true" /> : null}
        {phase === "playing" && !hud.hasFired && !hud.pit ? <InputHint pad={pad} kind={craftKind(ship.jet)} /> : null}
        {phase === "playing" && hud.pit ? <CockpitPanels hud={hud} actions={actions} pad={pad} /> : null}
        {pad ? <TouchPad hud={hud} actions={actions} kind={craftKind(ship.jet)} /> : null}
        {phase === "playing" && !hud.pit ? (
          <>
            {craftKind(ship.jet) === "bike" ? null : <Radar hud={hud} />}
            {pad ? null : <WeaponButtons hud={hud} onScatter={actions.scatter} onNova={actions.nova} onBarrage={actions.barrage} onThunder={actions.thunder} />}
            {hud.rack ? <MissileMenu rack={hud.rack} onPick={actions.pickMissile} onFire={pad ? undefined : actions.fireMissile} /> : null}
            {pad ? null : <ThrottleButtons onThrottle={actions.throttle} />}
          </>
        ) : null}
        {phase === "playing" && hud.comms && !hud.rack?.watching ? <CommsToast comms={hud.comms} inside={Boolean(hud.pit)} /> : null}

        {phase === "menu" ? (
          <StartOverlay
            best={hud.best}
            onStart={startRun}
            jet={ship.jet}
            color={ship.color}
            onJet={setJet}
            onColor={setColor}
            onOpenStory={() => setStoryOpen(true)}
            salvage={meta.salvage}
            onOpenUpgrades={() => setUpgradesOpen(true)}
            plan={plan}
            onTogglePlan={togglePlan}
            pictures={pictures}
            onTurn={actions.turnJet}
          />
        ) : null}
        {asking && phase === "paused" ? (
          <TurnPhone
            onUpright={() => {
              setUprightOk(true);
              setAsking(false);
              actions.resume();
            }}
          />
        ) : phase === "paused" ? (
          <PauseOverlay
            onResume={resumeRun}
            onRestart={startRun}
            onMenu={actions.toMenu}
            onStory={() => setStoryOpen(true)}
            plan={plan}
          />
        ) : null}
        {phase === "gameover" ? (
          <GameOverOverlay hud={hud} onStart={CRAZY ? retry : startRun} onMenu={actions.toMenu} />
        ) : null}
        {storyOpen ? <StoryLog maxSector={storyMax} endings={endings} onClose={closeStory} /> : null}
        {phase === "ending" && endingInfo ? (
          <EndingOverlay buoys={endingInfo.buoys} secret={endingInfo.secret} onChoose={actions.chooseEnding} />
        ) : null}
        {upgradesOpen ? (
          <UpgradesOverlay meta={meta} onBuy={buyUpgrade} onClose={() => setUpgradesOpen(false)} />
        ) : null}

        {trial > 0 ? <Rehearsal step={trial} kind={craftKind(ship.jet)} sketch={sketch} /> : null}

        {/* While an ad loads or plays, nothing underneath can be pressed. */}
        {resting ? <div className="absolute inset-0 z-50 flex items-center justify-center bg-void/80 text-[19px] font-bold" role="status">Next flight in a moment</div> : null}

        <span className="corner-tick tl" aria-hidden="true" />
        <span className="corner-tick tr" aria-hidden="true" />
        <span className="corner-tick bl" aria-hidden="true" />
        <span className="corner-tick br" aria-hidden="true" />
      </section>
    </div>
  );
}
