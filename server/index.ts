/**
 * The server of Team Battle with friends, for Cloudflare. Every room is one Durable Object with its own clock.
 * What happens in a room is in src/battle/keeper.ts; here are only the door and the line.
 */
import { DurableObject } from "cloudflare:workers";
import { Keeper, STEPS } from "../src/battle/keeper";
import { Land } from "../src/battle/place";
import { CODE } from "../src/battle/wire";
import heights from "./land.bin";

interface Env {
  ROOMS: DurableObjectNamespace<BattleRoom>;
  /** Pages that may use this server, separated by spaces. */
  SITES: string;
}

const allowed = (origin: string | null, sites: string): boolean => {
  if (!origin) return false;
  if (sites.split(/\s+/).includes(origin)) return true;
  // The game on the developer's own computer.
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const code = /^\/room\/([A-Z]+)$/.exec(new URL(request.url).pathname)?.[1] ?? "";
    if (!CODE.test(code)) return new Response("Team Battle is ready.\n", { status: code ? 404 : 200 });
    if (request.headers.get("Upgrade") !== "websocket") return new Response("Only for the game.\n", { status: 426 });
    if (!allowed(request.headers.get("Origin"), env.SITES)) return new Response("Not from this page.\n", { status: 403 });
    return env.ROOMS.getByName(code).fetch(request);
  },
} satisfies ExportedHandler<Env>;

let land: Land | null = null;

export class BattleRoom extends DurableObject<Env> {
  private readonly keeper: Keeper;
  private timer: ReturnType<typeof setInterval> | null = null;
  private fast = false;
  private last = 0;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.keeper = new Keeper(() => (land ??= Land.unpack(heights)));
  }

  override async fetch(request: Request): Promise<Response> {
    const code = new URL(request.url).pathname.slice(-5);
    const { 0: theirs, 1: mine } = new WebSocketPair();
    // Not the sleeping kind of line: in a match the room has work to do thirty times a second. It closes itself when nobody is there.
    mine.accept();
    const line = this.keeper.connect(code, {
      send: (text) => {
        try {
          mine.send(text);
        } catch {
          /* The line is broken; its end is reported on its own. */
        }
      },
      close: () => {
        try {
          mine.close(1000, "bye");
        } catch {
          /* closed already */
        }
      },
    });
    mine.addEventListener("message", (e) => {
      if (typeof e.data !== "string") return;
      line.hear(e.data);
      this.pace();
    });
    mine.addEventListener("close", () => line.gone());
    mine.addEventListener("error", () => line.gone());
    // Somebody who never says a word is shown out.
    setTimeout(() => line.silent() && mine.close(1000, "silent"), 8000);
    return new Response(null, { status: 101, webSocket: theirs });
  }

  /** Many steps a second in a match, one in the lobby, and none at all when nobody is here: then the room costs nothing. */
  private pace(): void {
    const { busy, empty } = this.keeper;
    if (this.timer !== null && busy === this.fast && !empty) return;
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    if (empty) return;
    this.fast = busy;
    this.last = Date.now();
    this.timer = setInterval(() => this.step(), busy ? 1000 / STEPS : 1000);
  }

  private step(): void {
    const now = Date.now();
    const dt = Math.min(busy(this.fast), (now - this.last) / 1000);
    this.last = now;
    // Never more than a thirtieth of a second at once, so that nothing flies through anything.
    const n = this.fast ? Math.max(1, Math.round(dt * STEPS)) : 1;
    for (let i = 0; i < n; i += 1) if (!this.keeper.tick(dt / n)) break;
    this.pace();
  }
}

/** The longest gap that is made up for. */
const busy = (fast: boolean): number => (fast ? 0.5 : 5);
