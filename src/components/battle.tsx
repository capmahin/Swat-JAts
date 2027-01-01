import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import type { BattleHud, Life, Line, Row } from "../battle/board";
import { MINUTES, TEAMS, type Minutes, type Role } from "../battle/rules";
import { store } from "../game/portal";
import { craftKind, SHIP_JETS } from "../game/vector";
import { tap } from "./cockpit";
import { FriendsDoor, FriendsRoom, standing, type Friends } from "./friends";
import "../battle.css";

/** What the player chose the last time. */
export interface BattleChoice {
  /** The player's own team first. */
  size: readonly [number, number];
  minutes: Minutes;
  skill: 0 | 1 | 2;
  jet: number;
}

const KEY = "swatjats.battle.v2";
const TEAM: Record<Role, string> = { ember: "Ember", frost: "Frost" };
const other = (role: Role): Role => (role === "ember" ? "frost" : "ember");
const JETS = SHIP_JETS.flatMap((_, i) => (craftKind(i) === "jet" ? [i] : []));
const SIZES = TEAMS.map((t) => [t, `${t[0]} v ${t[1]}`] as const);
const TIMES = MINUTES.map((m) => [m, String(m)] as const);
const SKILLS = [[0, "Easy"], [1, "Normal"], [2, "Hard"]] as const;
const sized = (a: unknown, b: unknown): readonly [number, number] | undefined => TEAMS.find((t) => t[0] === a && t[1] === b);

function remembered(jet: number): BattleChoice {
  const flown = craftKind(jet) === "jet" ? jet : null;
  const first: BattleChoice = { size: sized(2, 2)!, minutes: 5, skill: 0, jet: flown ?? JETS[0] };
  try {
    const old = JSON.parse(store.getItem(KEY) ?? "null") as Partial<BattleChoice> | null;
    if (!old) return first;
    return {
      size: sized(old.size?.[0], old.size?.[1]) ?? first.size,
      minutes: MINUTES.find((m) => m === old.minutes) ?? first.minutes,
      skill: old.skill === 1 || old.skill === 2 ? old.skill : 0,
      jet: flown ?? (JETS.includes(old.jet ?? -1) ? old.jet! : JETS[0]),
    };
  } catch {
    return first;
  }
}

function press(action: () => void): (event: MouseEvent<HTMLButtonElement>) => void {
  return (event) => {
    event.currentTarget.blur();
    action();
  };
}

/** One row of the lobby: a question and its answers side by side. */
function Choice<T>({ name, value, options, onPick }: { name: string; value: T; options: ReadonlyArray<readonly [T, string, string?]>; onPick: (v: T) => void }): ReactNode {
  return (
    <div className="bt-choice" role="group" aria-label={name}>
      <p>{name}</p>
      <div>
        {options.map(([v, label, note]) => (
          <button key={label} type="button" aria-pressed={v === value} onClick={press(() => onPick(v))}>
            {label}
            {note ? <small>{note}</small> : null}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The jet somebody takes into a room before choosing one there. */
export const usualJet = (jet: number): number => remembered(jet).jet;

/** Before a battle: how many, how long, how good, in which jet. With `friends` also a room for them. */
export function BattleLobby({ jet, pictures, friends, withFriends, onStart, onClose }: { jet: number; pictures: string[]; friends: Friends | null; withFriends: boolean; onStart: (c: BattleChoice) => void; onClose: () => void }): ReactNode {
  const [c, setC] = useState(() => remembered(jet));
  const [tab, setTab] = useState<"bots" | "friends">(friends && withFriends ? "friends" : "bots");
  const go = useRef<HTMLButtonElement>(null);
  const hall = friends?.hall ?? null;
  const inRoom = friends !== null && hall !== null;
  const owner = friends?.me?.owner === true;
  const set = (part: Partial<BattleChoice>): void => setC((old) => ({ ...old, ...part }));
  const pick = (i: number): void => {
    set({ jet: i });
    if (inRoom) friends.say({ t: "set", jet: i });
  };
  const wears = friends?.me?.jet ?? c.jet;
  useEffect(() => go.current?.focus({ preventScroll: true }), []);
  const start = (): void => {
    try {
      store.setItem(KEY, JSON.stringify(c));
    } catch {
      /* It starts without being remembered. */
    }
    onStart(c);
  };
  return (
    <div className="story-overlay bt-pop overlay-scroll absolute inset-0 z-40 overflow-y-auto" role="dialog" aria-modal="true" aria-label="Team Battle">
      <div className="bt-lobby">
        <header>
          <h2>Team Battle</h2>
          {friends && !inRoom ? (
            <div className="bt-tabs" role="group" aria-label="Against whom">
              <button type="button" aria-pressed={tab === "bots"} onClick={press(() => setTab("bots"))}>Against bots</button>
              <button type="button" aria-pressed={tab === "friends"} onClick={press(() => setTab("friends"))}>With friends</button>
            </div>
          ) : null}
          {inRoom ? (
            <button type="button" className="bt-leave" onClick={press(friends.leave)}>Leave the room</button>
          ) : (
            <button type="button" className="story-close" aria-label="Close" onClick={press(onClose)}>
              <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
                <path d="m3 3 10 10M13 3 3 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </button>
          )}
        </header>
        {inRoom ? (
          <FriendsRoom f={friends} hall={hall} pictures={pictures}>
            {owner && !hall.busy ? (
              <>
                <Choice name="Teams" value={sized(...hall.size)} options={SIZES} onPick={(size) => size && friends.say({ t: "set", size: [size[0], size[1]] })} />
                <Choice name="Minutes" value={hall.minutes} options={TIMES} onPick={(minutes) => friends.say({ t: "set", minutes })} />
                <Choice name="Bots" value={hall.skill} options={SKILLS} onPick={(skill) => friends.say({ t: "set", skill })} />
              </>
            ) : (
              <p className="bt-note">{hall.size[0]} against {hall.size[1]}, {hall.minutes} minutes. Bots: {["easy", "normal", "hard"][hall.skill]}.</p>
            )}
          </FriendsRoom>
        ) : tab === "friends" && friends ? (
          <FriendsDoor f={friends} jet={c.jet} />
        ) : (
        <div className="bt-cols">
          <div>
            <Choice name="Teams" value={c.size} options={SIZES} onPick={(size) => set({ size })} />
            <Choice name="Minutes" value={c.minutes} options={TIMES} onPick={(minutes) => set({ minutes })} />
            <Choice name="Bots" value={c.skill} options={SKILLS} onPick={(skill) => set({ skill })} />
          </div>
          <div className="bt-how">
            <ol>
              <li><b>Shoot down all enemy jets.</b> The team that has none left loses. Longer matches have more jets.</li>
              <li><b>Stay in the zone.</b> The red wall closes in, and outside it you lose health.</li>
              <li><b>Fly through the crates</b> for missiles, armour and repairs.</li>
              <li><b>Do not touch the ground or the sea:</b> your jet explodes.</li>
            </ol>
          </div>
        </div>
        )}
        <div className="bt-jets" role="group" aria-label="Your jet">
          {JETS.map((i) => (
            <button key={i} type="button" aria-pressed={i === wears} aria-label={SHIP_JETS[i].name} onClick={press(() => pick(i))}>
              {pictures[i] ? <img src={pictures[i]} alt="" draggable={false} /> : null}
              <span>{SHIP_JETS[i].name.split(" ")[0]}</span>
            </button>
          ))}
        </div>
        <footer>
          <p role={inRoom ? "status" : undefined}>{inRoom ? standing(friends, hall) : "Team Battle is for jets only. All of them fly the same, so choose the one you like."}</p>
          {inRoom ? (
            owner ? <button type="button" className="btn btn-primary" disabled={hall.busy} onClick={press(() => friends.say({ t: "start" }))}>Start battle</button> : null
          ) : tab === "bots" || !friends ? (
            <button ref={go} type="button" className="btn btn-primary" onClick={press(start)}>
              Start battle
            </button>
          ) : null}
        </footer>
      </div>
    </div>
  );
}

const clock = (s: number): string => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

const LIFE: Record<Life, string> = { up: "", back: "is-back", out: "is-down" };

/** One small jet for everybody in a team: full while it flies, pale while the next one is on its way, an outline when there is none. */
function Flying({ list, role }: { list: Life[]; role: Role }): ReactNode {
  return (
    <span className={`bt-flying is-${role}`} role="img" aria-label={`${TEAM[role]}: ${list.filter((x) => x === "up").length} of ${list.length} flying`}>
      {list.map((life, i) => (
        <svg key={i} viewBox="0 0 20 20" className={LIFE[life]} aria-hidden="true">
          <path d="M10 1.500 11.800 8 18.500 13v2.200L11.700 13.500l-.4 3.200 2 1.500v1.300L10 18.700l-3.300.8v-1.300l2-1.500-.4-3.200L1.500 15.200V13L8.200 8Z" />
        </svg>
      ))}
    </span>
  );
}

/** What matters just now, in one line. */
function goal(b: BattleHud): string {
  if (b.stage === "ready") return "Shoot down all enemy jets";
  if (b.stage !== "fight") return "";
  if (b.closing) return "The zone is closing";
  return b.closes > 0 && b.closes <= 20 ? `The zone closes in ${b.closes}` : "";
}

const jets = (n: number): string => (n === 1 ? "1 jet" : `${n} jets`);

function NewsLine({ n }: { n: Line }): ReactNode {
  return (
    <li className={n.mine ? "is-mine" : ""}>
      {n.by ? <b className={`is-${n.by.role}`}>{n.by.name}</b> : null}
      {n.by ? <i>{n.with}</i> : null}
      {n.who ? <b className={`is-${n.who.role}`}>{n.who.name}</b> : null}
      {n.text ? <span>{n.text}</span> : null}
    </li>
  );
}

/** Clock, jets left, health and news, over the flying picture. */
export function BattleStatus({ b, touch, onList }: { b: BattleHud; touch: boolean; onList: (open: boolean) => void }): ReactNode {
  const theirs = other(b.role);
  const hot = b.stage === "fight" && b.closing;
  const line = goal(b);
  const top = (
    <>
      <Flying list={b.lives[0]} role={b.role} />
      <b className={`bt-score is-${b.role}`} aria-label={`${jets(b.jets[0])} left`}>{b.jets[0]}</b>
      <span className={`bt-clock ${b.stage === "ready" || b.left <= 20 ? "is-late" : ""}`}>{clock(b.left)}</span>
      <b className={`bt-score is-${theirs}`} aria-label={`${jets(b.jets[1])} left`}>{b.jets[1]}</b>
      <Flying list={b.lives[1]} role={theirs} />
    </>
  );
  return (
    <div className="bt-hud">
      <div className="bt-head">
        {touch ? (
          <button type="button" className="bt-top" aria-label="Show the player list" aria-expanded={b.listed} {...tap(() => onList(!b.listed))}>
            {top}
          </button>
        ) : (
          <div className="bt-top">{top}</div>
        )}
        {line ? <p className={`bt-goal ${hot ? "is-hot" : ""}`}>{line}</p> : null}
      </div>

      <ul className="bt-news" aria-live="polite">
        {b.news.map((n) => <NewsLine key={n.id} n={n} />)}
      </ul>

      {b.alive ? (
        <div className="bt-body">
          <div className={`bt-health ${b.health <= 30 ? "is-low" : ""}`} role="img" aria-label={`Health ${b.health}, armour ${b.armour}`}>
            <b>{b.health}</b>
            <span>
              <i style={{ transform: `scaleX(${b.health / 100})` }} />
              {b.armour > 0 ? <i className="is-armour" style={{ transform: `scaleX(${Math.min(1, b.armour / 125)})` }} /> : null}
            </span>
          </div>
          <p className="bt-gear">
            {b.safe ? <em>Protected</em> : null}
            {b.armour > 0 ? <span>Armour {b.armour}</span> : null}
            {b.flares > 0 && !touch ? <span>Flares {b.flares}</span> : null}
            {b.gun ? <span>Strong gun</span> : null}
          </p>
        </div>
      ) : b.back > 0 ? (
        <p className="bt-watch">Your next jet in <b>{b.back}</b></p>
      ) : (
        <p className="bt-watch">
          {b.watching ? <>Watching <b>{b.watching}</b></> : "No jet left"}
          {b.watching && !touch ? <kbd>Space</kbd> : null}
          {b.watching && !touch ? "next" : null}
        </p>
      )}
    </div>
  );
}

function Team({ rows, role, live }: { rows: Row[]; role: Role; live: boolean }): ReactNode {
  return (
    <table className={`is-${role}`}>
      <thead>
        <tr>
          <th scope="col">{TEAM[role]}</th>
          <th scope="col">Shot down</th>
          <th scope="col">Lost</th>
          <th scope="col">Crates</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} className={`${r.me ? "is-me" : ""} ${r.life === "out" && live ? "is-down" : ""}`}>
            <th scope="row">
              {r.name}
              {r.bot ? <small>bot</small> : r.phone ? <small>phone</small> : null}
            </th>
            <td>{r.downs}</td>
            <td>{r.lost}</td>
            <td>{r.crates}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Tables({ b }: { b: BattleHud }): ReactNode {
  return (
    <div className="bt-tables">
      <Team rows={b.board[0]} role={b.role} live={b.stage !== "over"} />
      <Team rows={b.board[1]} role={other(b.role)} live={b.stage !== "over"} />
    </div>
  );
}

/** How the match stands, in words. */
const stand = (b: BattleHud): string => `${TEAM[b.role]} has ${jets(b.jets[0])} left, ${TEAM[other(b.role)]} ${b.jets[1]}`;

/** Everybody in the match, while Tab is held or after a tap on the score. */
export function BattleList({ b, touch, onClose }: { b: BattleHud; touch: boolean; onClose: () => void }): ReactNode {
  return (
    <div className={`bt-list ${touch ? "is-tap" : ""}`} role="group" aria-label="Players" {...(touch ? tap(onClose) : {})}>
      <p className="bt-rest">{stand(b)}</p>
      <Tables b={b} />
    </div>
  );
}

/** The land is being built. */
export function BattleLoading({ b }: { b: BattleHud }): ReactNode {
  return (
    <div className="bt-load" role="status">
      <h2>{b.waiting ? "Waiting for the others" : "Flying to the arena"}</h2>
      <p>{b.all === 1 ? "Each team has one jet." : `Each team has ${b.all} jets.`} Shoot down all of theirs.</p>
      <i aria-hidden="true" />
    </div>
  );
}

const KEYS: ReadonlyArray<readonly [string, string]> = [
  ["Mouse", "fly and aim"],
  ["Left button", "fire; let go when full for the power missile"],
  ["Right button", "lock an enemy"],
  ["F", "missile"],
  ["1 to 5", "choose a missile"],
  ["E", "flares"],
  ["Shift", "nitro"],
  ["X", "brake"],
  ["Tab", "players"],
  ["C", "camera"],
];

export function BattlePause({ b, touch, onResume, onLeave }: { b: BattleHud; touch: boolean; onResume: () => void; onLeave: () => void }): ReactNode {
  return (
    <div className="comic-pop is-pause bt-pop absolute inset-0 z-30 overflow-y-auto" role="dialog" aria-modal="true" aria-label="Battle on hold">
      <div className="panel bt-panel">
        <h2>{b.online ? "Menu" : "On hold"}</h2>
        <p>{stand(b)}.</p>
        {b.online ? <p>The battle goes on. A bot flies your jet until you are back.</p> : null}
        <div className="bt-buttons">
          <button type="button" className="btn btn-primary" onClick={press(onResume)}>Back to the battle</button>
          <button type="button" className="btn btn-outline" onClick={press(onLeave)}>Leave the battle</button>
        </div>
        {touch ? (
          <Tables b={b} />
        ) : (
          <dl className="bt-keys">
            {KEYS.map(([k, what]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{what}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </div>
  );
}

/** The line to the server is broken. */
export function BattleLost(): ReactNode {
  return <p className="bt-lost" role="status">Connecting again…</p>;
}

/** `onRoom` is there after a match with friends; then `onAgain` only for the one who starts the battles. */
export function BattleOver({ b, onAgain, onRoom, onLeave }: { b: BattleHud; onAgain?: () => void; onRoom?: () => void; onLeave: () => void }): ReactNode {
  return (
    <div className="comic-pop is-pause bt-pop absolute inset-0 z-30 overflow-y-auto" role="dialog" aria-modal="true" aria-label="The battle is over">
      <div className="panel bt-panel is-wide">
        <h2>{b.draw ? "A draw" : b.won ? "You win" : "You lose"}</h2>
        <p>{b.why === "time" ? "Time is up. " : ""}{b.draw ? "Both teams are equal" : b.why === "down" ? (b.won ? "All enemy jets are shot down" : "Your team has no jet left") : stand(b)}.</p>
        <Tables b={b} />
        <div className="bt-buttons">
          {onAgain ? <button type="button" className="btn btn-primary" onClick={press(onAgain)}>Play again</button> : null}
          {onRoom ? <button type="button" className={`btn ${onAgain ? "btn-outline" : "btn-primary"}`} onClick={press(onRoom)}>Back to the room</button> : null}
          {onAgain && onRoom ? null : <button type="button" className="btn btn-outline" onClick={press(onLeave)}>{onRoom ? "Leave the room" : "Back to the menu"}</button>}
        </div>
      </div>
    </div>
  );
}
