import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { roadX } from "../game3d/roads";
import { CLOCK } from "../race/clock";
import {
  CAREER, KINDS, loadCareer, MEDALS, metres, openRaces, quickRace, RACERS, RACES, saveCareer, TRACKS, trackOf,
  type Kind, type Medal, type Race, type RaceHud, type RaceResult, type Skill, type Split, type Track,
} from "../race/career";
import { SHIP_JETS } from "../game/vector";
import "../race.css";

function press(action: () => void): (event: MouseEvent<HTMLButtonElement>) => void {
  return (event) => {
    event.currentTarget.blur();
    action();
  };
}

/** Minutes, seconds and parts of a second, cut off and never rounded up to a minute of 60. */
const clock = (s: number, places: 1 | 2 = 2): string => {
  const n = Math.floor(s * 10 ** places + 1e-6) / 10 ** places;
  return `${Math.floor(n / 60)}:${(n % 60).toFixed(places).padStart(places + 3, "0")}`;
};
const ahead = (gap: number): string => `${gap > 0 ? "+" : "−"}${Math.abs(gap).toFixed(2)}`;
const nth = (n: number): string => (["st", "nd", "rd"][n - 1] ?? "th");
const SKILLS = [[0, "Easy"], [1, "Normal"], [2, "Hard"]] as const;

function Disc({ medal, size = 22 }: { medal: Medal | 0; size?: number }): ReactNode {
  return (
    <svg className={`rc-disc is-${medal}`} viewBox="0 0 24 24" width={size} height={size} role="img" aria-label={medal ? `${MEDALS[medal]} medal` : "No medal yet"}>
      <circle cx="12" cy="12" r="10" />
      {medal ? <text x="12" y="16.600" textAnchor="middle">{medal}</text> : null}
    </svg>
  );
}

/** The road from above, start on the left. Its bends are drawn stronger than they are, or nobody would see them. */
function Plan({ track }: { track: Track }): ReactNode {
  const d = useMemo(() => {
    const n = 70;
    const xs = Array.from({ length: n + 1 }, (_, i) => roadX(track.road, track.from + ((track.to - track.from) * i) / n));
    const [lo, hi] = [Math.min(...xs), Math.max(...xs)];
    const way = track.to > track.from ? 1 : -1;
    const mid = (lo + hi) / 2;
    const k = Math.min(0.14, 52 / Math.max(1, hi - lo));
    return xs.map((x, i) => `${i ? "L" : "M"}${(12 + (276 * i) / n).toFixed(1)} ${(40 + (x - mid) * k * way).toFixed(1)}`).join("");
  }, [track]);
  const at = (end: boolean): [string, string] => {
    const p = (end ? d.slice(d.lastIndexOf("L") + 1) : d.slice(1, d.indexOf("L"))).split(" ");
    return [p[0], p[1]];
  };
  const [[x0, y0], [x1, y1]] = [at(false), at(true)];
  return (
    <svg className="rc-plan" viewBox="0 0 300 80" aria-hidden="true">
      <path d={d} className="is-kerb" />
      <path d={d} className="is-road" />
      <path d={d} className="is-line" />
      <circle cx={x0} cy={y0} r="6" className="is-start" />
      <rect x={Number(x1) - 6} y={Number(y1) - 6} width="12" height="12" className="is-end" />
    </svg>
  );
}

function Stars({ n }: { n: number }): ReactNode {
  return <span className="rc-stars" role="img" aria-label={n ? `Police: ${n} of 5 stars` : "No police"}>{"★".repeat(n)}<i>{"★".repeat(5 - n)}</i></span>;
}

function Choice<T>({ name, value, options, onPick }: { name: string; value: T; options: ReadonlyArray<readonly [T, string]>; onPick: (v: T) => void }): ReactNode {
  return (
    <div className="rc-choice" role="group" aria-label={name}>
      <p>{name}</p>
      <div>
        {options.map(([v, label]) => (
          <button key={String(v)} type="button" aria-pressed={v === value} onClick={press(() => onPick(v))}>{label}</button>
        ))}
      </div>
    </div>
  );
}

/** Before a race: those of the career, or one of your own. */
export function RaceLobby({ bike, picture, touch, onStart, onClose }: { bike: number; picture?: string; touch: boolean; onStart: (race: Race, skill: Skill) => void; onClose: () => void }): ReactNode {
  const [saved, setSaved] = useState(loadCareer);
  const open = openRaces(saved);
  const [tab, setTab] = useState<"career" | "quick">("career");
  const [pick, setPick] = useState(() => RACES[Math.min(open, RACES.length) - 1].id);
  const [kind, setKind] = useState<Kind>("sprint");
  const [where, setWhere] = useState(TRACKS[0].id);
  const [police, setPolice] = useState(true);
  const race = RACES.find((r) => r.id === pick) ?? RACES[0];
  const quick = tab === "quick";
  const track = trackOf(quick ? where : race.track);
  const won = saved.won[race.id] ?? 0;
  const skill = (v: Skill): void => {
    const next = { ...saved, skill: v };
    setSaved(next);
    saveCareer(next);
  };
  const many = (n: number): number => (touch ? Math.min(3, n) : n);
  const start = (): void => onStart(quick ? quickRace(where, kind, police, saved.skill) : race, saved.skill);
  return (
    <div className="story-overlay rc-pop overlay-scroll absolute inset-0 z-40 overflow-y-auto" role="dialog" aria-modal="true" aria-label="Street races">
      <div className="rc-lobby">
        <header>
          <h2>Street races</h2>
          <div className="rc-tabs" role="group" aria-label="Which races">
            <button type="button" aria-pressed={!quick} onClick={press(() => setTab("career"))}>Career</button>
            <button type="button" aria-pressed={quick} onClick={press(() => setTab("quick"))}>Quick race</button>
          </div>
          <p className="rc-name">Respect <b>{saved.rep.toLocaleString("en-US")}</b></p>
          <button type="button" className="story-close" aria-label="Close" onClick={press(onClose)}>
            <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
              <path d="m3 3 10 10M13 3 3 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </header>
        <div className="rc-cols">
          {quick ? (
            <div className="rc-own">
              <Choice name="Race" value={kind} options={(Object.keys(KINDS) as Kind[]).map((k) => [k, KINDS[k].name] as const)} onPick={setKind} />
              <Choice name="Police" value={kind === "run" || police} options={kind === "run" ? [[true, "On"]] as const : [[true, "On"], [false, "Off"]] as const} onPick={setPolice} />
              <div className="rc-choice is-roads" role="group" aria-label="Road">
                <p>Road</p>
                <div>
                  {TRACKS.map((t) => (
                    <button key={t.id} type="button" aria-pressed={t.id === where} onClick={press(() => setWhere(t.id))}>{t.name}</button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="rc-tiers">
              {CAREER.map((tier) => (
                <section key={tier.name} aria-label={tier.name}>
                  <h3>{tier.name}</h3>
                  <div>
                    {tier.races.map((r) => {
                      const shut = RACES.indexOf(r) >= open;
                      return (
                        <button key={r.id} type="button" className={`rc-tile ${shut ? "is-shut" : ""}`} aria-pressed={r.id === race.id} disabled={shut} aria-label={shut ? `${r.name}, not open yet` : undefined} onClick={press(() => setPick(r.id))}>
                          <b>{r.name}</b>
                          <small>{KINDS[r.kind].name}</small>
                          {shut ? (
                            <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M4.500 7V5a3.500 3.500 0 0 1 7 0v2M3 7h10v7H3Z" fill="currentColor" fillRule="evenodd" stroke="currentColor" strokeWidth="1.400" fillOpacity="0.35" /></svg>
                          ) : <Disc medal={saved.won[r.id] ?? 0} />}
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
          <div className="rc-card" aria-live="polite">
            <h3>{quick ? track.name : race.name}</h3>
            <p className="rc-goal">{KINDS[quick ? kind : race.kind].goal}</p>
            <Plan track={track} />
            <dl>
              <div><dt>Road</dt><dd>{quick ? track.land : `${track.name.replace(", back", "")}, ${(metres(track) / 1000).toFixed(1)} km`}</dd></div>
              {quick ? <div><dt>Length</dt><dd>{(metres(track) / 1000).toFixed(1)} km</dd></div> : null}
              {(quick ? kind : race.kind) === "rush" ? <div><dt>Time</dt><dd>Each checkpoint adds seconds</dd></div> : null}
              {quick ? null : <div><dt>Police</dt><dd><Stars n={race.police} /></dd></div>}
              {quick || race.rivals.length === 0 ? null : <div><dt>Against</dt><dd>{race.rivals.slice(0, many(5)).map((id) => RACERS[id].name).join(", ")}</dd></div>}
              {!quick && won ? <div><dt>Your best</dt><dd>{saved.best[race.id] ? clock(saved.best[race.id]) : ""} <Disc medal={won} size={18} /></dd></div> : null}
            </dl>
            {quick ? null : <p className="rc-note">{race.note}.</p>}
          </div>
        </div>
        <footer>
          <p className="rc-bike">
            {picture ? <img src={picture} alt="" draggable={false} /> : null}
            <span>{SHIP_JETS[bike]?.name}</span>
          </p>
          <Choice name="Riders" value={saved.skill} options={SKILLS} onPick={skill} />
          <button type="button" className="btn btn-primary" onClick={press(start)}>Start race</button>
        </footer>
      </div>
    </div>
  );
}

/** The street is being built. */
export function RaceLoading({ r }: { r: RaceHud }): ReactNode {
  return (
    <div className="rc-load" role="status">
      <h2>{r.name}</h2>
      <p>{KINDS[r.kind].goal}</p>
      <i aria-hidden="true" />
    </div>
  );
}

const KEYS: ReadonlyArray<readonly [string, string]> = [
  ["A D", "steer"],
  ["W", "gas"],
  ["S", "brake"],
  ["Shift", "nitro"],
  ["Space", "focus: slow motion"],
  ["Z", "jump"],
  ["R", "back on the road"],
  ["C", "camera"],
];

/** The running clock. It writes its own digits for every picture, so that the rest of the screen can stay as it is. */
function Clock({ left, places }: { left?: boolean; places: 1 | 2 }): ReactNode {
  const ref = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    let id = 0;
    let shown = "";
    const tick = (): void => {
      id = requestAnimationFrame(tick);
      const text = left ? (CLOCK.left ?? 0).toFixed(places) : clock(CLOCK.time, places);
      if (text !== shown && ref.current) ref.current.textContent = shown = text;
    };
    tick();
    return () => cancelAnimationFrame(id);
  }, [left, places]);
  return <span ref={ref} className={left ? "is-left" : ""} />;
}

/** What the last checkpoint was worth: seconds to the best of the others, to the own record, or to gold. */
function Gap({ s, to }: { s: Split; to: string }): ReactNode {
  return s.gap === null ? null : <b className={s.gap > 0 ? "is-late" : "is-early"}>{ahead(s.gap)}<small>{to === "gold" ? "to gold" : to === "your best" ? "to your best" : to}</small></b>;
}

/** Who is where, over the picture of the race. */
export function RaceStatus({ r, touch }: { r: RaceHud; touch: boolean }): ReactNode {
  const field = r.along.length > 1 || r.kind === "sprint" || r.kind === "duel" || r.kind === "knockout";
  const timed = r.kind === "clock" || r.kind === "run" || r.kind === "rush";
  const rush = r.left !== null;
  const low = rush && r.stage === "go" && r.left! <= 6;
  const split = r.splits[r.splits.length - 1];
  const last = r.kind === "knockout" && r.stage === "go" && r.place === r.of && r.of > 1;
  const starting = r.stage === "count" && r.count <= 3;
  return (
    <div className={`rc-hud ${r.focused ? "is-slow" : ""}`}>
      {field ? (
        <div className={`rc-place ${last ? "is-last" : ""}`}>
          <p role="img" aria-label={`Place ${r.place} of ${r.of}`}><b>{r.place}</b><sup>{nth(r.place)}</sup><small>of {r.of}</small></p>
          {touch ? null : (
            <ol>
              {r.order.map((p) => (
                <li key={p.name} className={`${p.me ? "is-me" : ""} ${p.out ? "is-out" : ""}`}>
                  <span>{p.name}</span>
                  <i>{p.me ? "" : p.out ? "out" : p.gap === 0 ? "beside" : `${p.gap > 0 ? "+" : "−"}${Math.abs(p.gap)} m`}</i>
                </li>
              ))}
            </ol>
          )}
        </div>
      ) : null}

      {field || touch ? null : (
        <ol className="rc-splits" aria-label="Checkpoints">
          {[...r.gates, 1].map((g, i) => {
            const s = r.splits[i];
            return (
              <li key={g} className={s ? "" : i === r.splits.length ? "is-next" : "is-open"}>
                <span>{g === 1 ? "Finish" : i + 1}</span>
                <i>{s ? clock(s.time) : ""}</i>
                {s && s.gap !== null ? <b className={s.gap > 0 ? "is-late" : "is-early"}>{ahead(s.gap)}</b> : <b />}
              </li>
            );
          })}
        </ol>
      )}

      <div className="rc-top">
        <div className={`rc-time ${rush ? "is-rush" : ""} ${low ? "is-low" : ""}`}>
          {rush ? <><Clock left places={touch ? 1 : 2} /><small><Clock places={1} /></small></> : <Clock places={touch ? 1 : 2} />}
        </div>
        <div className="rc-way" role="img" aria-label={`${Math.round((r.along[0] ?? 0) * 100)} percent of the way`}>
          <i style={{ transform: `scaleX(${r.along[0] ?? 0})` }} />
          {r.gates.map((g) => <em key={g} className={g < (r.along[0] ?? 0) ? "is-past" : ""} style={{ left: `${g * 100}%` }} />)}
          {r.along.map((a, i) => <b key={i} className={i ? "" : "is-me"} style={{ left: `${a * 100}%` }} />)}
        </div>
        {last ? (
          <p className="rc-goal is-last">You are last: pass somebody before the gate</p>
        ) : r.fresh && split && r.kind !== "knockout" ? (
          <p key={r.splits.length} className="rc-split" role="status">
            <span>{r.splits.length} of {r.gates.length + 1}</span>
            {rush ? <em>+{r.more.toFixed(1)} s</em> : <i>{clock(split.time)}</i>}
            <Gap s={split} to={r.to} />
          </p>
        ) : timed && r.medal ? (
          <p className="rc-goal"><Disc medal={r.medal} size={17} /> {r.medal === 3 && r.kind !== "clock" ? (rush ? "Reach the finish" : "Reach the garage") : <>{MEDALS[r.medal]} for {r.limit.toFixed(1)} s</>}</p>
        ) : r.best > 0 && !timed ? (
          <p className="rc-goal">Your best {clock(r.best)}</p>
        ) : null}
      </div>

      {starting ? <p key={r.count} className="rc-count" role="status">{r.count}</p> : null}
      {r.stage === "go" && r.time < 1.1 ? <p className="rc-count is-go">GO</p> : null}
      {r.hint ? <p className={`rc-hint ${r.hint === "SLIPSTREAM" ? "is-good" : ""}`}>{{ "WRONG WAY": "Wrong way", "BACK TO THE ROAD": "Back to the road", SLIPSTREAM: "Slipstream: nitro fills" }[r.hint] ?? r.hint}</p> : null}
      {r.caught > 0.02 && r.stage === "go" ? (
        <div className="rc-caught" role="alert">
          <p>They have you: ride off!</p>
          <span><i style={{ transform: `scaleX(${r.caught})` }} /></span>
        </div>
      ) : null}

      {touch ? null : (
        <div className={`rc-focus ${r.focus >= 0.12 ? "is-ready" : ""} ${r.focused ? "is-on" : ""}`}>
          <p>Focus <kbd>Space</kbd></p>
          <span role="img" aria-label={`Focus ${Math.round(r.focus * 100)} percent`}><i style={{ transform: `scaleX(${r.focus})` }} /></span>
        </div>
      )}
      {r.stage !== "count" ? null : touch ? (
        <p className="rc-keys is-touch-keys">The gas is always on. Left thumb steers, right thumb brakes and burns nitro.</p>
      ) : (
        <p className="rc-keys">{KEYS.slice(0, 6).map(([k, what]) => <span key={k}><kbd>{k}</kbd>{what}</span>)}</p>
      )}
    </div>
  );
}

export function RacePause({ r, touch, onResume, onAgain, onLeave }: { r: RaceHud; touch: boolean; onResume: () => void; onAgain: () => void; onLeave: () => void }): ReactNode {
  return (
    <div className="comic-pop is-pause rc-pop absolute inset-0 z-30 overflow-y-auto" role="dialog" aria-modal="true" aria-label="Race on hold">
      <div className="panel rc-panel">
        <h2>On hold</h2>
        <p>{r.name}. {KINDS[r.kind].goal}.</p>
        <div className="rc-buttons">
          <button type="button" className="btn btn-primary" onClick={press(onResume)}>Ride on</button>
          <button type="button" className="btn btn-outline" onClick={press(onAgain)}>Start again</button>
          <button type="button" className="btn btn-outline" onClick={press(onLeave)}>Leave</button>
        </div>
        {touch ? (
          <p className="rc-tip">Ride close past cars and behind other riders: both fill your nitro. Focus slows time for tight gaps.</p>
        ) : (
          <dl className="rc-help">
            {KEYS.map(([k, what]) => (
              <div key={k}><dt>{k}</dt><dd>{what}</dd></div>
            ))}
          </dl>
        )}
      </div>
    </div>
  );
}

function verdict(r: RaceResult, kind: Kind): string {
  if (r.why === "caught") return "Caught";
  if (r.why === "out") return "Knocked out";
  if (r.why === "time") return kind === "rush" ? "Time is up" : "Too slow";
  if (kind === "run") return "You got away";
  if (kind === "rush") return r.medal ? "In time" : "Time is up";
  if (kind === "clock") return r.medal ? `${MEDALS[r.medal]} time` : "Not fast enough";
  return r.place === 1 ? "You win" : `${r.place}${nth(r.place)} place`;
}

/** The result. Next is there once a new race has opened or this one was won. */
export function RaceOver({ r, touch, onNext, onAgain, onList }: { r: RaceHud; touch: boolean; onNext?: () => void; onAgain: () => void; onList: () => void }): ReactNode {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    // First the finish itself, then the numbers.
    const id = window.setTimeout(() => setShown(true), 1700);
    return () => window.clearTimeout(id);
  }, []);
  useEffect(() => {
    if (!shown || touch) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.repeat || (document.activeElement instanceof HTMLButtonElement && document.activeElement !== document.body)) return;
      if (event.code === "Enter") (onNext ?? onAgain)();
      else if (event.code === "KeyR") onAgain();
      else return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [shown, touch, onNext, onAgain]);
  const s = r.result;
  if (!s) return null;
  const title = verdict(s, r.kind);
  if (!shown) return <p className="rc-finish" role="status">{title}</p>;
  const facts: Array<[string, string]> = [
    ["Time", s.why ? "–" : clock(s.time)],
    ...(r.kind === "rush" ? [["Time left", `${s.left.toFixed(1)} s`] as [string, string]] : []),
    ["Top speed", `${s.top} km/h`],
    ["Near misses", String(s.near)],
    ["Longest jump", s.jump ? `${s.jump} m` : "–"],
    ["Falls", String(s.downs)],
  ];
  return (
    <div className="comic-pop is-pause rc-pop is-result absolute inset-0 z-30 overflow-y-auto" role="dialog" aria-modal="true" aria-label="The race is over">
      <div className="panel rc-panel is-wide">
        <div className="rc-verdict">
          {s.medal ? <Disc medal={s.medal} size={touch ? 44 : 64} /> : null}
          <div>
            <h2>{title}</h2>
            <p>{r.name}{s.record ? ". A new best time" : ""}</p>
          </div>
          <p className="rc-rep"><b>+{s.rep}</b> respect</p>
        </div>
        <div className={`rc-result ${s.list.length > 1 ? "" : s.splits.length ? "is-timed" : "is-alone"}`}>
          {s.list.length > 1 ? (
            <table>
              <thead className="sr-only"><tr><th scope="col">Place</th><th scope="col">Rider</th><th scope="col">Bike</th><th scope="col">Time</th></tr></thead>
              <tbody>
                {s.list.map((p, i) => (
                  <tr key={p.name} className={p.me ? "is-me" : ""}>
                    <td>{i + 1}</td>
                    <th scope="row">{p.name}</th>
                    <td>{p.bike}</td>
                    <td>{p.time === null ? (p.out ? "out" : "") : clock(p.time)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : s.splits.length ? (
            <table>
              <thead className="sr-only"><tr><th scope="col">Checkpoint</th><th scope="col">Time</th><th scope="col">Difference {s.to}</th></tr></thead>
              <tbody>
                {s.splits.map((p, i) => (
                  <tr key={i}>
                    <td>{i + 1}</td>
                    <th scope="row">{clock(p.time)}</th>
                    <td className={p.gap === null ? "" : p.gap > 0 ? "is-late" : "is-early"}>{p.gap === null ? "" : `${ahead(p.gap)} to ${s.to}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
          <dl>
            {facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
          </dl>
        </div>
        {s.opens ? <p className="rc-opens">New race open: <b>{s.opens}</b></p> : null}
        <div className="rc-buttons">
          {onNext ? <button type="button" className="btn btn-primary" onClick={press(onNext)}>Next race{touch ? null : <kbd>Enter</kbd>}</button> : null}
          <button type="button" className={`btn ${onNext ? "btn-outline" : "btn-primary"}`} onClick={press(onAgain)}>Race again{touch ? null : <kbd>{onNext ? "R" : "Enter"}</kbd>}</button>
          <button type="button" className="btn btn-outline" onClick={press(onList)}>All races</button>
        </div>
      </div>
    </div>
  );
}

/** The race after this one, if the player may ride it already. */
export function raceAfter(id: string): Race | null {
  const i = RACES.findIndex((r) => r.id === id);
  return i >= 0 && i + 1 < openRaces(loadCareer()) ? (RACES[i + 1] ?? null) : null;
}

/** A moment of a race for the rehearsal behind the cover. */
export function raceSample(step: number): RaceHud {
  return {
    id: "", name: "Ready", kind: step === 2 ? "rush" : step === 3 ? "sprint" : "knockout", stage: step === 1 ? "count" : "go", count: 2, place: step, of: 4, time: step === 2 ? 0.5 : 40, medal: step === 2 ? 1 : 0, limit: 9, along: [0.4, 0.3, 0.6, 0.8],
    order: ["Ada", "You", "Ben", "Cleo"].map((name, i) => ({ name, me: i === 1, gap: 20 - i * 20, out: i === 3 })), gates: [0.33, 0.66], left: step === 2 ? 4 : null, more: 12, splits: step > 1 ? [{ time: 21.4, gap: -0.6 }] : [], to: "gold", fresh: step > 1, best: 0, focus: step / 3, focused: step === 3, nitro: step / 3, burning: step === 2, jump: true, heat: 2, caught: step === 3 ? 0.5 : 0, hint: step === 3 ? "WRONG WAY" : "",
  };
}
