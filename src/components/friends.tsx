import { useEffect, useMemo, useReducer, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from "react";
import { SERVER } from "../battle/address";
import { Line, type End } from "../battle/line";
import { cleanName, CODE, MOST, newCode, readCode, type Go, type Guest, type Hall, type ToServer } from "../battle/wire";
import type { Side } from "../battle/rules";
import { store } from "../game/portal";
import { page } from "../game/sideways";
import { SHIP_JETS } from "../game/vector";

const NAME = "swatjats.pilot.v1";
const SECRET = "swatjats.room.v1";

/** The page that is in the address bar: on a phone the game itself runs in a frame. */
const outer = (): Window => page() ?? window;
const invited = (): string => (/[?&]room=/i.test(outer().location.search) ? readCode(outer().location.search) : "");

function address(code: string | null): string {
  const url = new URL(outer().location.href);
  url.searchParams.delete("room");
  if (code) url.searchParams.set("room", code);
  return url.href;
}

/** The room stays in the address, so that a page that is loaded again comes back into it. */
function remember(code: string | null): void {
  try {
    outer().history.replaceState(outer().history.state, "", address(code));
  } catch {
    /* Only the way back is lost. */
  }
}

/** What friends open. Nothing else from this page's own address goes with it. */
const link = (code: string): string => `${outer().location.origin}${outer().location.pathname}?room=${code}`;

/** By this the server knows a player again after a break in the line. It stays in this window. */
function secret(): string {
  try {
    const old = sessionStorage.getItem(SECRET);
    if (old) return old;
  } catch {
    /* A new one each time then. */
  }
  const mine = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  try {
    sessionStorage.setItem(SECRET, mine);
  } catch {
    /* as above */
  }
  return mine;
}

function firstName(): string {
  try {
    const old = cleanName(store.getItem(NAME));
    if (old) return old;
  } catch {
    /* a new one */
  }
  return `Pilot ${100 + Math.floor(Math.random() * 900)}`;
}

/** The free hours of the server begin anew at midnight in Greenwich. */
function fresh(): string {
  const d = new Date();
  d.setUTCHours(24, 0, 0, 0);
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function reason(why: End): string {
  switch (why) {
    case "gone":
      return "This room is closed. Create a new one and send your friends the link.";
    case "full":
      return "This room is full.";
    case "phones":
      return `Someone in this room plays on a phone, so only ${MOST.withPhone.people} people fit in.`;
    case "old":
      return "Your game is older than the server. Load the page again.";
    case "idle":
      return "The room was closed because nothing happened for a long time.";
    case "twice":
      return "You have opened this room in another window.";
    case "off":
      return `The server can't be reached. Check your internet. If that is fine, the free hours of today are used up, and it opens again at ${fresh()}. You can always play against bots.`;
    default:
      return "";
  }
}

/** The room a player is in with friends, if any. */
export interface Friends {
  line: Line | null;
  hall: Hall | null;
  me: Guest | null;
  name: string;
  /** Why the last room was left, in words. */
  note: string;
  calling: boolean;
  rename: (name: string) => void;
  create: (jet: number) => void;
  join: (code: string, jet: number) => void;
  leave: () => void;
  say: (m: ToServer) => void;
}

/** `go` is called when a match begins, `out` when the room is lost without the player wanting it. */
export function useFriends({ on, touch, jet, go, out }: { on: boolean; touch: boolean; jet: number; go: (line: Line, go: Go) => void; out: () => void }): Friends | null {
  const line = useRef<Line | null>(null);
  const [, show] = useReducer((n: number) => n + 1, 0);
  const [name, setName] = useState(firstName);
  const [note, setNote] = useState("");
  const last = useRef({ go, out, touch, name });
  last.current = { go, out, touch, name };

  const acts = useMemo(() => {
    const open = (code: string, make: boolean, with_: number): void => {
      line.current?.leave();
      setNote("");
      const { name: me, touch: phone } = last.current;
      const l: Line = new Line(SERVER, code, make, { secret: secret(), name: me, phone, jet: with_ }, {
        change: () => {
          if (line.current !== l) return;
          if (l.state === "on") remember(l.code);
          if (l.state === "over") {
            line.current = null;
            remember(null);
            setNote(reason(l.why ?? "off"));
            last.current.out();
          }
          show();
        },
        go: (m) => line.current === l && last.current.go(l, m),
      });
      line.current = l;
      show();
    };
    return {
      create: (with_: number) => open(newCode(), true, with_),
      join: (code: string, with_: number) => open(code, false, with_),
      leave: () => {
        line.current?.leave();
        line.current = null;
        remember(null);
        show();
      },
      say: (m: ToServer) => line.current?.say(m),
      rename: (text: string) => {
        const clean = cleanName(text);
        if (!clean) return;
        setName(clean);
        try {
          store.setItem(NAME, clean);
        } catch {
          /* only for now */
        }
        line.current?.say({ t: "set", name: clean });
      },
    };
  }, []);

  // Somebody who has followed a friend's link goes straight into the room.
  const first = useRef(true);
  useEffect(() => {
    if (!on || !SERVER || !first.current) return;
    first.current = false;
    const code = invited();
    if (CODE.test(code)) acts.join(code, jet);
  }, [on, acts, jet]);

  if (!on || !SERVER) return null;
  const l = line.current;
  const hall = l?.hall ?? null;
  return { ...acts, line: l, hall, me: hall?.guests.find((g) => g.id === hall.me) ?? null, name, note, calling: l !== null && hall === null };
}

function press(action: () => void): (event: MouseEvent<HTMLButtonElement>) => void {
  return (event) => {
    event.currentTarget.blur();
    action();
  };
}

/** The name the others see. It counts when the field is left. */
function NameField({ f }: { f: Friends }): ReactNode {
  const shown = f.me?.name ?? f.name;
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);
  const done = (): void => {
    if (cleanName(text) && cleanName(text) !== shown) f.rename(text);
    else setText(shown);
  };
  return (
    <form className="bt-name" onSubmit={(e) => { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); }}>
      <label htmlFor="bt-name">Your name</label>
      <input id="bt-name" value={text} maxLength={12} autoComplete="off" spellCheck={false} enterKeyHint="done" onChange={(e) => setText(e.target.value)} onBlur={done} onFocus={(e) => e.target.select()} />
    </form>
  );
}

/** Not in a room yet: make one, or go to a friend's. */
export function FriendsDoor({ f, jet }: { f: Friends; jet: number }): ReactNode {
  const [code, setCode] = useState("");
  const ok = CODE.test(code);
  const join = (e: FormEvent): void => {
    e.preventDefault();
    if (ok) f.join(code, jet);
  };
  return (
    <div className="bt-door">
      <div>
        <NameField f={f} />
        <button type="button" className="btn btn-primary" disabled={f.calling} onClick={press(() => f.create(jet))}>
          {f.calling ? "One moment" : "Create a room"}
        </button>
        <form className="bt-code" onSubmit={join}>
          <label htmlFor="bt-code">Code from a friend</label>
          <input id="bt-code" value={code} placeholder="ABCDE" autoCapitalize="characters" autoComplete="off" spellCheck={false} enterKeyHint="go" onChange={(e) => setCode(readCode(e.target.value))} />
          <button type="submit" disabled={!ok || f.calling}>Join</button>
        </form>
        <p className={f.note ? "bt-note is-bad" : "bt-note"} role="status">{f.note}</p>
      </div>
      <ol>
        <li><b>Create a room</b> and send your friends the link. They open it and are in, on a phone or a computer.</li>
        <li>Choose your teams. <b>Bots fill the empty places.</b></li>
        <li>With a phone in the room, 2 to 4 people can play. With computers only, up to 10.</li>
      </ol>
    </div>
  );
}

function Invite({ code }: { code: string }): ReactNode {
  const [done, setDone] = useState("");
  const say = (text: string): void => {
    setDone(text);
    window.setTimeout(() => setDone(""), 2200);
  };
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(link(code));
      say("Link copied");
    } catch {
      // Old browsers, and pages without permission.
      const t = Object.assign(document.createElement("textarea"), { value: link(code) });
      document.body.append(t);
      t.select();
      const ok = document.execCommand("copy");
      t.remove();
      say(ok ? "Link copied" : `Tell them the code ${code}`);
    }
  };
  const send = (): void => {
    if (!matchMedia("(pointer: coarse)").matches || !navigator.share) return void copy();
    navigator.share({ title: "Team Battle", text: `Fly with me. Room ${code}`, url: link(code) }).catch((e: Error) => (e.name === "AbortError" ? undefined : copy()));
  };
  return (
    <button type="button" className="bt-invite" onClick={press(send)}>
      {done || "Send the link"}
    </button>
  );
}

function Team({ hall, side, pictures, onMove }: { hall: Hall; side: Side; pictures: string[]; onMove?: () => void }): ReactNode {
  const here = hall.guests.filter((g) => g.side === side);
  const bots = Math.max(0, hall.size - here.length);
  return (
    <section className={`bt-side is-${side === 0 ? "ember" : "frost"}`}>
      <h3>{side === 0 ? "Ember" : "Frost"}<small>{side === 0 ? "brings the bomb first" : "stops the bomb first"}</small></h3>
      <ul>
        {here.map((g) => (
          <li key={g.id} className={`${g.id === hall.me ? "is-me" : ""} ${g.here ? "" : "is-off"}`}>
            {pictures[g.jet] ? <img src={pictures[g.jet]} alt={SHIP_JETS[g.jet]?.name ?? ""} draggable={false} /> : null}
            <b>{g.name}</b>
            <small>{!g.here ? "away" : g.owner ? "starts the battle" : g.phone ? "phone" : ""}</small>
          </li>
        ))}
        {Array.from({ length: bots }, (_, i) => <li key={`bot${i}`} className="is-bot">Bot</li>)}
      </ul>
      {onMove ? <button type="button" onClick={press(onMove)}>Change to {side === 0 ? "Ember" : "Frost"}</button> : null}
    </section>
  );
}

/** In a room: who is there, and on which side. `children` are the questions the owner answers. */
export function FriendsRoom({ f, hall, pictures, children }: { f: Friends; hall: Hall; pictures: string[]; children: ReactNode }): ReactNode {
  const most = hall.guests.some((g) => g.phone) ? MOST.withPhone.size : MOST.size;
  const move = (side: Side): (() => void) | undefined =>
    !hall.busy && f.me && f.me.side !== side && hall.guests.filter((g) => g.side === side).length < most ? () => f.say({ t: "set", side }) : undefined;
  return (
    <div className="bt-room">
      <div className="bt-sides">
        <Team hall={hall} side={0} pictures={pictures} onMove={move(0)} />
        <Team hall={hall} side={1} pictures={pictures} onMove={move(1)} />
      </div>
      <div className="bt-set">
        <div className="bt-link">
          <p>Room <b>{hall.code}</b></p>
          <Invite code={hall.code} />
        </div>
        <NameField f={f} />
        {children}
      </div>
    </div>
  );
}

/** What everybody in the room waits for. */
export function standing(f: Friends, hall: Hall): string {
  if (f.line?.state === "lost") return "Connecting again…";
  if (hall.busy) return f.me && f.me.seat >= 0 ? "The battle is running." : "A battle is running. You fly in the next one.";
  const owner = hall.guests.find((g) => g.owner);
  if (owner && owner.id !== hall.me) return `${owner.name} starts the battle.`;
  return hall.guests.length > 1 ? "Is everybody here? Then start." : "Send your friends the link. You can also start now: they can come in later.";
}
