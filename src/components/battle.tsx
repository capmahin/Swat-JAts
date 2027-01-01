import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import type { BattleHud, Line, Row } from "../battle/board";
import { SHOP, type Item, type Role, type Side } from "../battle/rules";
import { RACK } from "../game/rack";
import { store } from "../game/portal";
import { craftKind, SHIP_JETS } from "../game/vector";
import { tap } from "./cockpit";
import { FriendsDoor, FriendsRoom, standing, type Friends } from "./friends";
import "../battle.css";

/** What the player chose the last time. */
export interface BattleChoice {
  side: Side;
  size: number;
  skill: 0 | 1 | 2;
  jet: number;
}

const KEY = "swatjats.battle.v1";
const TEAM: Record<Role, string> = { ember: "Ember", frost: "Frost" };
const other = (role: Role): Role => (role === "ember" ? "frost" : "ember");
const JETS = SHIP_JETS.flatMap((_, i) => (craftKind(i) === "jet" ? [i] : []));
const sum = (n: number): string => `$${n.toLocaleString("en-US")}`;

function remembered(jet: number, most: number): BattleChoice {
  const flown = craftKind(jet) === "jet" ? jet : null;
  const first: BattleChoice = { side: 0, size: 2, skill: 0, jet: flown ?? JETS[0] };
  try {
    const old = JSON.parse(store.getItem(KEY) ?? "null") as Partial<BattleChoice> | null;
    if (!old) return first;
    return {
      side: old.side === 1 ? 1 : 0,
      size: Math.min(most, Math.max(1, Math.round(Number(old.size) || 2))),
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
          <button key={String(v)} type="button" aria-pressed={v === value} onClick={press(() => onPick(v))}>
            {label}
            {note ? <small>{note}</small> : null}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The jet somebody takes into a room before choosing one there. */
export const usualJet = (jet: number): number => remembered(jet, 1).jet;

/** Before a battle: which team, how many, how good, in which jet. With `friends` also a room for them. */
export function BattleLobby({ jet, touch, pictures, friends, withFriends, onStart, onClose }: { jet: number; touch: boolean; pictures: string[]; friends: Friends | null; withFriends: boolean; onStart: (c: BattleChoice) => void; onClose: () => void }): ReactNode {
  const most = touch ? 2 : 5;
  const [c, setC] = useState(() => remembered(jet, most));
  const [tab, setTab] = useState<"bots" | "friends">(friends && withFriends ? "friends" : "bots");
  const go = useRef<HTMLButtonElement>(null);
  const hall = friends?.hall ?? null;
  const inRoom = friends !== null && hall !== null;
  const owner = friends?.me?.owner === true;
  const open = hall ? (hall.guests.some((g) => g.phone) ? 2 : 5) : most;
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
                <Choice name="Teams" value={hall.size} options={Array.from({ length: open }, (_, i) => [i + 1, `${i + 1} v ${i + 1}`] as const)} onPick={(size) => friends.say({ t: "set", size })} />
                <Choice name="Bots" value={hall.skill} options={[[0, "Easy"], [1, "Normal"], [2, "Hard"]] as const} onPick={(skill) => friends.say({ t: "set", skill })} />
              </>
            ) : (
              <p className="bt-note">{hall.size} against {hall.size}. Bots: {["easy", "normal", "hard"][hall.skill]}.</p>
            )}
          </FriendsRoom>
        ) : tab === "friends" && friends ? (
          <FriendsDoor f={friends} jet={c.jet} />
        ) : (
        <div className="bt-cols">
          <div>
            <Choice name="Start as" value={c.side} options={[[0, "Ember", "Bring the bomb"], [1, "Frost", "Stop the bomb"]] as const} onPick={(side) => set({ side })} />
            <Choice name="Teams" value={c.size} options={Array.from({ length: most }, (_, i) => [i + 1, `${i + 1} v ${i + 1}`] as const)} onPick={(size) => set({ size })} />
            <Choice name="Bots" value={c.skill} options={[[0, "Easy"], [1, "Normal"], [2, "Hard"]] as const} onPick={(skill) => set({ skill })} />
          </div>
          <div className="bt-how">
            <ol>
              <li><b>Buy</b> missiles and armour. You have 15 seconds and one life.</li>
              <li><b className="is-ember">Ember</b> flies the bomb into ring A or B and stays there 4 seconds. It explodes 40 seconds later.</li>
              <li><b className="is-frost">Frost</b> shoots Ember down, or stays in the ring 7 seconds to stop the bomb.</li>
              <li><b>10 minutes:</b> after 5, the teams change jobs. Whoever wins more rounds wins the match.</li>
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

/** One small jet for everybody in a team; those shot down are only an outline. */
function Flying({ list, role }: { list: boolean[]; role: Role }): ReactNode {
  return (
    <span className={`bt-flying is-${role}`} role="img" aria-label={`${TEAM[role]}: ${list.filter(Boolean).length} of ${list.length} flying`}>
      {list.map((on, i) => (
        <svg key={i} viewBox="0 0 20 20" className={on ? "" : "is-down"} aria-hidden="true">
          <path d="M10 1.500 11.800 8 18.500 13v2.200L11.700 13.500l-.4 3.200 2 1.500v1.300L10 18.700l-3.300.8v-1.300l2-1.500-.4-3.200L1.500 15.200V13L8.200 8Z" />
        </svg>
      ))}
    </span>
  );
}

/** How long this half still goes. */
function rest(b: BattleHud): string {
  if (b.half > 0) return `${b.second ? "Match ends" : "Change of jobs"} in ${clock(b.half)}`;
  return b.second ? "Last round" : "Last round before the change of jobs";
}

/** What this player has to do now, in one line. */
function goal(b: BattleHud): string {
  if (b.stage === "buy") return b.role === "ember" ? "Next: bring the bomb to A or B" : "Next: keep the bomb out of A and B";
  if (b.stage === "result") return b.half > 0 ? rest(b) : b.second ? "" : "Now the teams change jobs";
  if (b.stage !== "fight") return "";
  if (b.bomb === "set") return b.role === "ember" ? "Protect the bomb" : "Stop the bomb: fly into the red ring";
  if (b.role === "frost") return "Keep the bomb out of A and B";
  return b.carrier ? "You have the bomb: fly into ring A or B" : b.bomb === "dropped" ? "Pick up the bomb" : "Help the bomb to A or B";
}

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

/** Clock, score, health, money and news, over the flying picture. */
export function BattleStatus({ b, touch, onList }: { b: BattleHud; touch: boolean; onList: (open: boolean) => void }): ReactNode {
  const theirs = other(b.role);
  const hot = b.stage === "fight" && b.bomb === "set";
  const line = goal(b);
  const top = (
    <>
      <Flying list={b.flying[0]} role={b.role} />
      <b className={`bt-score is-${b.role}`}>{b.score[0]}</b>
      <span className={`bt-clock ${hot ? "is-hot" : b.left <= 10 && b.stage !== "result" ? "is-late" : ""}`}>{clock(b.left)}</span>
      <b className={`bt-score is-${theirs}`}>{b.score[1]}</b>
      <Flying list={b.flying[1]} role={theirs} />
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
        {line && b.stage !== "buy" ? <p className={`bt-goal ${hot ? "is-hot" : ""}`}>{line}</p> : null}
      </div>

      <ul className="bt-news" aria-live="polite">
        {b.news.map((n) => <NewsLine key={n.id} n={n} />)}
      </ul>

      {b.alive ? (
        <div className="bt-body">
          <p className="bt-money">{sum(b.money)}</p>
          <div className={`bt-health ${b.health <= 30 ? "is-low" : ""}`} role="img" aria-label={`Health ${b.health}, armour ${b.armour}`}>
            <b>{b.health}</b>
            <span>
              <i style={{ transform: `scaleX(${b.health / 100})` }} />
              {b.armour > 0 ? <i className="is-armour" style={{ transform: `scaleX(${b.armour / 50})` }} /> : null}
            </span>
          </div>
          <p className="bt-gear">
            {b.carrier ? <em>Bomb</em> : null}
            {b.armour > 0 && !touch ? <span>Armour {b.armour}</span> : null}
            {b.flares > 0 && !touch ? <span>Flares {b.flares}</span> : null}
            {b.gun ? <span>Strong gun</span> : null}
            {b.kit ? <span>Tool kit</span> : null}
          </p>
        </div>
      ) : b.stage === "fight" || b.stage === "result" ? (
        <p className="bt-watch">
          {b.watching ? <>Watching <b>{b.watching}</b></> : "Your team is down"}
          {b.watching && !touch ? <kbd>Space</kbd> : null}
          {b.watching && !touch ? "next" : null}
        </p>
      ) : null}
    </div>
  );
}

/** Fifteen seconds to spend money. */
export function BattleShop({ b, touch, onBuy, onUndo, onReady }: { b: BattleHud; touch: boolean; onBuy: (item: Item) => void; onUndo: () => void; onReady: () => void }): ReactNode {
  if (!b.shop) return null;
  const any = b.shop.some((g) => g.bought > 0);
  return (
    <div className={`bt-shop is-${b.role}`} role="group" aria-label="Shop">
      <header>
        <h2>Shop</h2>
        <p>{sum(b.money)}</p>
        <span>{goal(b)}<small>{rest(b)}</small></span>
      </header>
      <div className="bt-goods">
        {b.shop.map((g, i) => {
          const goods = SHOP[i];
          if (goods.only && goods.only !== b.role) return null;
          const at = RACK.findIndex((r) => r.id === g.id);
          const have = at >= 0 ? b.rack[at] : 0;
          const owned = g.no === "You have it";
          return (
            <button
              key={g.id}
              type="button"
              className={`${g.no ? "is-off" : ""} ${owned || have ? "is-owned" : ""}`}
              style={{ "--c": at >= 0 ? RACK[at].color : "#fff6ea" } as CSSProperties}
              aria-disabled={Boolean(g.no)}
              aria-label={`${goods.name}, ${goods.price}. ${goods.note}. ${g.no ?? ""}`}
              onClick={press(() => onBuy(g.id))}
            >
              {touch ? null : <kbd>{i + 1}</kbd>}
              <b>{goods.name}{have > 1 ? ` ×${have}` : ""}</b>
              <em>{owned || (have && g.no) ? "Yours" : sum(goods.price)}</em>
              <small>{goods.note}</small>
            </button>
          );
        })}
      </div>
      <footer>
        <button type="button" className="bt-undo" disabled={!any} onClick={press(onUndo)}>
          Give back last{touch ? null : <kbd>Backspace</kbd>}
        </button>
        <button type="button" className="bt-go" disabled={b.ready} onClick={press(onReady)}>
          {b.ready ? "Ready" : "Ready, go"}{touch ? null : <kbd>Enter</kbd>}
        </button>
      </footer>
    </div>
  );
}

function Team({ rows, role, money, live }: { rows: Row[]; role: Role; money: boolean; live: boolean }): ReactNode {
  return (
    <table className={`is-${role}`}>
      <thead>
        <tr>
          <th scope="col">{TEAM[role]}</th>
          <th scope="col">Shot down</th>
          <th scope="col">Lost</th>
          <th scope="col">Bombs</th>
          {money ? <th scope="col">Money</th> : null}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} className={`${r.me ? "is-me" : ""} ${r.alive || !live ? "" : "is-down"}`}>
            <th scope="row">
              {r.name}
              {r.bomb && live ? <em>bomb</em> : null}
              {r.bot ? <small>bot</small> : r.phone ? <small>phone</small> : null}
            </th>
            <td>{r.downs}</td>
            <td>{r.lost}</td>
            <td>{r.bombs}</td>
            {money ? <td>{r.money === null ? "" : sum(r.money)}</td> : null}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Tables({ b, money = true }: { b: BattleHud; money?: boolean }): ReactNode {
  return (
    <div className="bt-tables">
      <Team rows={b.board[0]} role={b.role} money={money} live={b.stage !== "over"} />
      <Team rows={b.board[1]} role={other(b.role)} money={false} live={b.stage !== "over"} />
    </div>
  );
}

/** Everybody in the match, while Tab is held or after a tap on the score. */
export function BattleList({ b, touch, onClose }: { b: BattleHud; touch: boolean; onClose: () => void }): ReactNode {
  return (
    <div className={`bt-list ${touch ? "is-tap" : ""}`} role="group" aria-label="Players" {...(touch ? tap(onClose) : {})}>
      <p className="bt-rest">{rest(b)}</p>
      <Tables b={b} />
    </div>
  );
}

/** The land is being built. */
export function BattleLoading({ b }: { b: BattleHud }): ReactNode {
  return (
    <div className="bt-load" role="status">
      <h2>{b.waiting ? "Waiting for the others" : "Flying to the arena"}</h2>
      <p>{b.role === "ember" ? "You attack first: bring the bomb to A or B." : "You defend first: keep the bomb out of A and B."}</p>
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
        <p>{TEAM[b.role]} {b.score[0]} : {b.score[1]} {TEAM[other(b.role)]}. {rest(b)}.</p>
        {b.online ? <p>The battle goes on. A bot flies your jet until you are back.</p> : null}
        <div className="bt-buttons">
          <button type="button" className="btn btn-primary" onClick={press(onResume)}>Back to the battle</button>
          <button type="button" className="btn btn-outline" onClick={press(onLeave)}>Leave the battle</button>
        </div>
        {touch ? (
          <Tables b={b} money={false} />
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
        <p className="bt-final"><b className={`is-${b.role}`}>{b.score[0]}</b> : <b className={`is-${other(b.role)}`}>{b.score[1]}</b></p>
        <Tables b={b} money={false} />
        <div className="bt-buttons">
          {onAgain ? <button type="button" className="btn btn-primary" onClick={press(onAgain)}>Play again</button> : null}
          {onRoom ? <button type="button" className={`btn ${onAgain ? "btn-outline" : "btn-primary"}`} onClick={press(onRoom)}>Back to the room</button> : null}
          {onAgain && onRoom ? null : <button type="button" className="btn btn-outline" onClick={press(onLeave)}>{onRoom ? "Leave the room" : "Back to the menu"}</button>}
        </div>
      </div>
    </div>
  );
}
