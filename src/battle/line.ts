/** The line from a player's game to the server of the rooms. It comes back by itself when the internet stumbles. */
import { ALIVE, SPEECH, newCode, type FromServer, type Go, type Hall, type Refusal, type Snap, type ToServer } from "./wire";

/** How long it tries to come back, in milliseconds. */
const PATIENCE = 60000;
const PAUSES = [300, 800, 1500, 2500, 4000];

export interface Me {
  secret: string;
  name: string;
  phone: boolean;
  jet: number;
}
/** `off` is a server that can't be reached at all, or that has used up the free hours of the day. */
export type LineState = "calling" | "on" | "lost" | "over";
export type End = Refusal | "off" | "left";

export class Line {
  public state: LineState = "calling";
  public hall: Hall | null = null;
  public why: End | null = null;
  /** What the running match has sent and nobody has read yet. */
  public snaps: Snap[] = [];
  public go: Go | null = null;
  private socket: WebSocket | null = null;
  private tries = 0;
  private lostAt = 0;
  private timer = 0;
  private known = false;
  private readonly pulse: number;

  constructor(private readonly server: string, public code: string, private make: boolean, private readonly me: Me, private readonly on: { change: () => void; go: (go: Go) => void }) {
    this.pulse = window.setInterval(() => this.say({ t: "alive" }), ALIVE * 1000);
    this.lostAt = performance.now();
    window.addEventListener("online", this.hurry);
    document.addEventListener("visibilitychange", this.hurry);
    this.call();
  }

  /** Back in the game: not another second of waiting. */
  private readonly hurry = (): void => {
    if (this.state !== "lost" || document.hidden) return;
    this.tries = 0;
    this.lostAt = performance.now();
    window.clearTimeout(this.timer);
    this.call();
  };

  private call(): void {
    if (this.state === "over") return;
    this.socket?.close();
    const s = new WebSocket(`${this.server}/room/${this.code}`);
    this.socket = s;
    // A phone without internet says nothing for a long time.
    const late = window.setTimeout(() => s.readyState === WebSocket.CONNECTING && s.close(), 8000);
    s.onopen = () => {
      window.clearTimeout(late);
      s.send(JSON.stringify({ t: "hi", v: SPEECH, me: this.me.secret, name: this.me.name, phone: this.me.phone, jet: this.me.jet, make: this.make && !this.known } satisfies ToServer));
    };
    s.onmessage = (e) => s === this.socket && this.hear(JSON.parse(String(e.data)) as FromServer);
    s.onclose = () => {
      window.clearTimeout(late);
      if (s === this.socket) this.broken();
    };
  }

  private broken(): void {
    if (this.state === "over") return;
    if (this.state === "on") this.lostAt = performance.now();
    if (performance.now() - this.lostAt > (this.known ? PATIENCE : 9000)) return this.end(this.known ? "gone" : "off");
    this.state = this.known ? "lost" : "calling";
    this.timer = window.setTimeout(() => this.call(), PAUSES[Math.min(this.tries, PAUSES.length - 1)]);
    this.tries += 1;
    this.on.change();
  }

  private hear(m: FromServer): void {
    if (m.t === "no") {
      // Somebody else has a room with these letters: other letters.
      if (m.why === "taken" && !this.known) {
        this.code = newCode();
        this.call();
        return;
      }
      // Away for so long that the own room was closed: it opens again, under the same letters the friends have.
      if (m.why === "gone" && this.make && this.known) {
        this.known = false;
        this.call();
        return;
      }
      return this.end(m.why);
    }
    if (m.t === "hall") {
      this.hall = m;
      this.known = true;
      this.tries = 0;
      this.state = "on";
      return this.on.change();
    }
    if (m.t === "go") {
      const same = this.go?.match === m.match;
      this.go = m;
      // The same match after a break in the line: the land stands already.
      if (same && this.landed) return this.say({ t: "up" });
      this.snaps = [];
      this.landed = false;
      return this.on.go(m);
    }
    this.snaps.push(m);
    // Nobody reads while the game is hidden. The last state is enough then, with the last few news.
    if (this.snaps.length > 240) {
      const old = this.snaps.splice(0, 200);
      const state = [...old].reverse().find((s) => s.m)?.m;
      const news = old.flatMap((s) => s.n ?? []).slice(-12);
      if (!this.snaps[0].m && state) this.snaps[0].m = state;
      this.snaps[0].n = [...news, ...(this.snaps[0].n ?? [])];
    }
  }

  private landed = false;
  /** The land of this player's arena stands. */
  public up(): void {
    this.landed = true;
    this.say({ t: "up" });
  }

  public say(m: ToServer): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(m));
  }

  private end(why: End): void {
    this.state = "over";
    this.why = why;
    this.close();
    this.on.change();
  }

  private close(): void {
    window.clearInterval(this.pulse);
    window.clearTimeout(this.timer);
    window.removeEventListener("online", this.hurry);
    document.removeEventListener("visibilitychange", this.hurry);
    const s = this.socket;
    this.socket = null;
    s?.close();
  }

  /** Out of the room, for good. */
  public leave(): void {
    if (this.state === "over") return;
    this.say({ t: "bye" });
    this.state = "over";
    this.why = "left";
    this.close();
  }
}
