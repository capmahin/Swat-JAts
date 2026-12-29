/**
 * How sharp the picture may be on this computer. The graphics chip is timed while it works; when it can't
 * keep up, the picture gets just as many pixels as it can draw in time. That is remembered for each kind
 * of craft, so the next flight starts right and nothing has to change on the way.
 */
import { store } from "../game/portal";

const KEY = "swatjats.sharp.v1";
/** Milliseconds a picture may take on the graphics chip: a little less than a 60th of a second, for the busy moments. */
export const ROOM = 12.5;
/** Share of the work that stays the same however few pixels there are. */
const FIXED = 0.2;

/** Times the graphics chip, one picture in a few. `ms` stays 0 in browsers that don't tell. */
export class GpuClock {
  public ms = 0;
  private readonly ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private query: WebGLQuery | null = null;
  private open = false;
  /** Pictures asked for before the last change of size don't count. */
  private stale = false;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
  }

  public start(): void {
    if (!this.ext) return;
    const { gl, ext } = this;
    if (this.query) {
      if (!gl.getQueryParameter(this.query, gl.QUERY_RESULT_AVAILABLE)) return;
      const ms = gl.getQueryParameter(this.query, gl.QUERY_RESULT) / 1e6;
      if (!gl.getParameter(ext.GPU_DISJOINT_EXT) && !this.stale && ms > 0 && ms < 200) this.ms = this.ms ? this.ms + (ms - this.ms) * 0.2 : ms;
      this.stale = false;
      gl.deleteQuery(this.query);
      this.query = null;
    }
    this.query = gl.createQuery();
    if (!this.query) return;
    gl.beginQuery(ext.TIME_ELAPSED_EXT, this.query);
    this.open = true;
  }

  public stop(): void {
    if (!this.open) return;
    this.gl.endQuery(this.ext!.TIME_ELAPSED_EXT);
    this.open = false;
  }

  public reset(): void {
    this.ms = 0;
    this.stale = this.query !== null;
  }
}

/** The sharpness at which a picture that takes `ms` at `scale` would fit. */
export function fitting(scale: number, ms: number, least: number): number {
  const full = ms / (FIXED + (1 - FIXED) * scale * scale);
  const share = (ROOM / full - FIXED) / (1 - FIXED);
  return Math.min(1, Math.max(least, Math.floor(Math.sqrt(Math.max(0, share)) * 20) / 20));
}

/** What was right last time, kept as a number of pixels, because the window may have another size today. 0 = everything. */
export class Memory {
  private readonly kept: Record<string, number> = {};

  constructor() {
    try {
      const old: unknown = JSON.parse(store.getItem(KEY) ?? "{}");
      if (old && typeof old === "object") for (const [k, v] of Object.entries(old)) if (typeof v === "number" && v >= 0) this.kept[k] = v;
    } catch {
      /* storage unavailable or damaged */
    }
  }

  /** How finely edges are drawn on this computer, as far as that is known. */
  public get edges(): "light" | "full" | null {
    return this.kept.edges === undefined ? null : this.kept.edges ? "full" : "light";
  }

  public set edges(how: "light" | "full") {
    this.write("edges", how === "full" ? 1 : 0);
  }

  public get(kind: string, full: number, least: number): number | null {
    const v = this.kept[kind];
    if (v === undefined) return null;
    return v === 0 ? 1 : Math.min(1, Math.max(least, Math.round(Math.sqrt(v / full) * 20) / 20));
  }

  public set(kind: string, scale: number, full: number): void {
    this.write(kind, scale >= 1 ? 0 : Math.round(scale * scale * full));
  }

  private write(kind: string, v: number): void {
    if (this.kept[kind] === v) return;
    this.kept[kind] = v;
    try {
      store.setItem(KEY, JSON.stringify(this.kept));
    } catch {
      /* storage unavailable */
    }
  }
}
