/**
 * Two original songs, played by code: "Night Claw", a fast rock theme for the menu, and "Redline" for the
 * street races. Each is rendered once into a loop: drums, bass, two rhythm guitars and a lead.
 * A file called menu-song.mp3 next to index.html is played in the menu instead, if there is one.
 */
import { CRAZY } from "./edition";

const BARS = 24;
const RATE = 44100;

const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

type Note = readonly [midi: number, steps: number];
/** Riff, tune and solo: eight bars each. */
interface Song {
  bpm: number;
  /** Root of each bar's power chord. */
  roots: readonly number[];
  /** One character per sixteenth, for each part. x: muted chug, X: ringing chord. */
  chugs: readonly string[];
  kicks: readonly string[];
  /** A synthesizer under everything: steps above the root, or null for a rest. */
  pulse?: readonly (number | null)[];
  tune: readonly Note[];
  solo: readonly Note[];
}
const NIGHT_CLAW: Song = {
  bpm: 168,
  roots: [40, 40, 43, 45, 40, 40, 36, 38, 40, 36, 43, 38, 40, 36, 45, 47, 40, 38, 36, 47, 40, 38, 36, 47],
  chugs: ["x.xxx.xxX...xxX.", "X.......x.xxX...", "x.xxX.xxx.xxX.X."],
  kicks: ["x.....x.x..x....", "x.....x.x..x....", "x...x...x...x..."],
  tune: [
    [71, 4], [76, 4], [74, 2], [76, 2], [79, 4], [76, 6], [74, 2], [72, 4], [71, 4], [74, 4], [79, 4], [78, 2], [79, 2], [81, 4], [78, 8], [74, 4], [78, 4],
    [79, 4], [76, 4], [83, 6], [81, 2], [79, 4], [81, 2], [79, 2], [76, 8], [72, 4], [76, 4], [81, 6], [79, 2], [78, 8], [75, 4], [78, 4],
  ],
  solo: [
    [76, 2], [71, 2], [76, 2], [79, 2], [78, 2], [76, 2], [83, 4], [81, 2], [78, 2], [74, 2], [78, 2], [81, 4], [78, 4],
    [79, 2], [76, 2], [72, 2], [76, 2], [79, 2], [81, 2], [79, 4], [78, 4], [75, 4], [71, 8],
    [83, 2], [79, 2], [76, 2], [79, 2], [83, 2], [84, 2], [86, 4], [86, 6], [84, 2], [83, 2], [81, 2], [78, 4],
    [79, 1], [81, 1], [79, 2], [76, 4], [84, 6], [83, 2], [83, 4], [78, 4], [75, 2], [78, 2], [83, 4],
  ],
};
const REDLINE: Song = {
  bpm: 142,
  roots: [40, 40, 40, 41, 40, 40, 43, 41, 36, 38, 40, 40, 36, 38, 43, 41, 40, 40, 43, 45, 36, 36, 41, 47],
  chugs: ["x..x..x.X.....x.", "X.....x.X.....x.", "xxx.xxx.X...xxX."],
  kicks: ["x..x..x...x.....", "x.....x.x.x.....", "x..x..x.x.x..x.."],
  pulse: [0, null, 12, 0, 0, 7, null, 12, 0, 0, 10, null, 12, 7, 3, 0],
  tune: [
    [71, 6], [67, 2], [69, 4], [71, 4], [74, 6], [72, 2], [71, 8], [67, 4], [69, 4], [71, 2], [74, 6], [76, 12], [74, 4],
    [79, 6], [78, 2], [76, 4], [74, 4], [76, 4], [74, 2], [71, 10], [74, 4], [71, 4], [67, 4], [71, 4], [69, 4], [65, 4], [64, 8],
  ],
  solo: [
    [64, 1], [67, 1], [71, 1], [76, 1], [64, 1], [67, 1], [71, 1], [76, 1], [79, 4], [78, 4], [76, 2], [74, 2], [71, 4], [74, 2], [76, 2], [71, 4],
    [79, 2], [83, 2], [81, 2], [79, 2], [78, 4], [74, 4], [81, 3], [79, 3], [76, 2], [78, 8],
    [84, 4], [83, 2], [79, 2], [76, 4], [72, 4], [79, 2], [78, 2], [76, 2], [72, 2], [76, 8],
    [77, 4], [76, 2], [77, 2], [81, 4], [77, 4], [83, 3], [81, 3], [78, 2], [75, 4], [71, 4],
  ],
};

/** A third above, inside E minor (with the D sharp the B chord needs). */
function third(midi: number): number {
  const scale = [0, 2, 4, 6, 7, 9, 11];
  const i = scale.indexOf(midi % 12);
  return i < 0 ? midi + 3 : midi + ((scale[(i + 2) % 7] - scale[i] + 12) % 12);
}

function drive(ctx: BaseAudioContext, amount: number): WaveShaperNode {
  const s = ctx.createWaveShaper();
  const curve = new Float32Array(1024);
  for (let i = 0; i < 1024; i += 1) {
    const x = i / 511.5 - 1;
    curve[i] = Math.tanh(amount * x + 0.12) - Math.tanh(0.12);
  }
  s.curve = curve;
  s.oversample = "2x";
  return s;
}

function filter(ctx: BaseAudioContext, type: BiquadFilterType, freq: number, q = 0.7, gain = 0): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  f.gain.value = gain;
  return f;
}

/** Long sums in small portions, so that no picture comes late because of them. */
async function slices(n: number, work: (from: number, to: number) => void): Promise<void> {
  for (let i = 0; i < n; i += 300000) {
    work(i, Math.min(n, i + 300000));
    await new Promise((r) => window.setTimeout(r, 0));
  }
}

/** Plays the whole song into a buffer. The tail wraps to the start, so the loop has no gap. */
async function compose({ bpm, roots, chugs, kicks, pulse, tune, solo }: Song): Promise<AudioBuffer> {
  const STEP = 60 / bpm / 4;
  const length = BARS * 16 * STEP;
  const tail = 1.5;
  const ctx = new OfflineAudioContext(2, Math.ceil((length + tail) * RATE), RATE);
  const out = ctx.createDynamicsCompressor();
  out.threshold.value = -14;
  out.ratio.value = 4;
  out.connect(ctx.destination);
  const noise = ctx.createBuffer(1, RATE, RATE);
  const nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i += 1) nd[i] = Math.random() * 2 - 1;

  const chain = (to: AudioNode, level: number, ...nodes: AudioNode[]): AudioNode => {
    const g = ctx.createGain();
    g.gain.value = level;
    const all = [...nodes, g, to];
    for (let i = 0; i < all.length - 1; i += 1) all[i].connect(all[i + 1]);
    return all[0];
  };
  const panned = (pan: number): StereoPannerNode => {
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    p.connect(out);
    return p;
  };
  const env = (to: AudioNode, t: number, dur: number, peak: number, release: number): GainNode => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.004);
    g.gain.setValueAtTime(peak, t + Math.max(0.005, dur));
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur + release);
    g.connect(to);
    return g;
  };
  // Notes are made one bar at a time, just before they sound: making all of them first is many times slower.
  const bars: (() => void)[][] = Array.from({ length: BARS }, () => []);
  const plan = (step: number, play: () => void): void => void bars[Math.floor(step / 16)].push(play);

  const osc = (to: AudioNode, type: OscillatorType, f: number, t: number, end: number, cents = 0): OscillatorNode => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.detune.value = cents;
    o.connect(to);
    o.start(t);
    o.stop(end);
    return o;
  };

  // Amplifiers: input gain, distortion, and a speaker cabinet of filters.
  const amp = (pan: number): AudioNode => chain(panned(pan), 0.27, filter(ctx, "highpass", 90), drive(ctx, 7), filter(ctx, "peaking", 750, 0.8, -4), filter(ctx, "peaking", 2300, 1, 5), filter(ctx, "lowpass", 4300, 0.6));
  const left = amp(-0.75);
  const right = amp(0.75);
  const bass = chain(out, 0.42, drive(ctx, 2.2), filter(ctx, "lowpass", 900));
  const synth = pulse ? chain(out, 0.17, filter(ctx, "lowpass", 1500, 5), drive(ctx, 2)) : null;
  const leadOut = ctx.createGain();
  leadOut.connect(out);
  const echo = ctx.createDelay(1);
  echo.delayTime.value = STEP * 6;
  const back = ctx.createGain();
  back.gain.value = 0.28;
  leadOut.connect(echo);
  echo.connect(back);
  back.connect(echo);
  back.connect(out);
  const lead = chain(leadOut, 0.3, filter(ctx, "highpass", 250), drive(ctx, 5), filter(ctx, "peaking", 1500, 0.9, 5), filter(ctx, "lowpass", 5200));

  const hit = (t: number, dur: number, peak: number, type: BiquadFilterType, freq: number): void => {
    const s = ctx.createBufferSource();
    s.buffer = noise;
    s.loop = true;
    const f = filter(ctx, type, freq);
    s.connect(f);
    const g = ctx.createGain();
    g.gain.setValueAtTime(peak, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    f.connect(g);
    g.connect(out);
    s.start(t, (t * 7.3) % 0.9);
    s.stop(t + dur);
  };
  const thump = (t: number, f0: number, f1: number, dur: number, peak: number): void => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(peak, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    g.connect(out);
    osc(g, "sine", f0, t, t + dur).frequency.exponentialRampToValueAtTime(f1, t + dur * 0.4);
  };

  const playBar = (bar: number): void => {
    const part = Math.floor(bar / 8);
    const at = (s: number): number => (bar * 16 + s) * STEP;
    const chug = chugs[part];
    const root = roots[bar];
    const fill = bar % 8 === 7;
    for (let s = 0; s < 16; s += 1) {
      const c = chug[s];
      if (c !== ".") {
        const open = c === "X";
        let len = 1;
        while (open && s + len < 16 && chug[s + len] === ".") len += 1;
        const dur = open ? len * STEP * 0.92 : 0.035;
        for (const [side, cents] of [[left, -6], [right, 7]] as const) {
          const g = env(side, at(s) + (side === right ? 0.007 : 0), dur, open ? 0.3 : 0.24, open ? 0.05 : 0.045);
          for (const k of [0, 7, 12]) osc(g, "sawtooth", hz(root + k), at(s), at(s) + dur + 0.12, cents);
        }
      }
      if (s % 2 === 0) {
        const g = env(bass, at(s), STEP * 1.5, 0.5, 0.05);
        osc(g, "sawtooth", hz(root - 12 + (s === 14 && !fill ? 12 : 0)), at(s), at(s) + STEP * 2.4);
      }
      const high = pulse?.[s];
      if (synth && high != null) {
        const g = env(synth, at(s), STEP * 0.6, s % 4 === 0 ? 0.5 : 0.34, 0.06);
        osc(g, "square", hz(root + high), at(s), at(s) + STEP * 1.6, 5);
        osc(g, "sawtooth", hz(root + 12 + high), at(s), at(s) + STEP * 1.6, -5);
      }
      // Drums: a driving beat, busier in the solo, with a roll into every new part.
      if (kicks[part][s] === "x" && !(fill && s >= 8)) {
        thump(at(s), 150, 46, 0.2, 0.95);
        hit(at(s), 0.012, 0.3, "highpass", 2500);
      }
      if (s === 4 || s === 12 || (fill && s >= 8)) {
        const soft = fill && s >= 8 && s !== 12 ? 0.45 + (s - 8) * 0.06 : 1;
        hit(at(s), 0.17, 0.55 * soft, "highpass", 1100);
        thump(at(s), 230, 170, 0.11, 0.5 * soft);
      }
      if (s % 2 === 0) hit(at(s), s % 4 === 0 ? 0.05 : 0.03, 0.15, "highpass", 8200);
    }
    if (bar % 4 === 0) hit(at(0), bar % 8 === 0 ? 1.4 : 0.8, bar % 8 === 0 ? 0.34 : 0.2, "highpass", 5200);
  };
  for (let bar = 0; bar < BARS; bar += 1) plan(bar * 16, () => playBar(bar));

  const sing = (notes: readonly Note[], from: number, shift: (m: number) => number, level: number): void => {
    let s = from * 16;
    let before = 0;
    for (const [m, len] of notes) {
      const t = s * STEP;
      const dur = len * STEP * 0.94;
      const f = hz(shift(m));
      const last = before;
      plan(s, () => {
        const g = env(lead, t, dur, level, 0.05);
        for (const cents of [-5, 5]) {
          const o = osc(g, "sawtooth", f, t, t + dur + 0.08, cents);
          // Slide in from the note before, and shake the long ones.
          if (last && len > 1) {
            o.frequency.setValueAtTime(last + (f - last) * 0.6, t);
            o.frequency.exponentialRampToValueAtTime(f, t + 0.03);
          }
          if (len >= 4) {
            const lfo = ctx.createOscillator();
            const amt = ctx.createGain();
            lfo.frequency.value = 5.8;
            amt.gain.setValueAtTime(0, t + 0.12);
            amt.gain.linearRampToValueAtTime(28, t + 0.3);
            lfo.connect(amt);
            amt.connect(o.detune);
            lfo.start(t);
            lfo.stop(t + dur + 0.08);
          }
        }
      });
      before = f;
      s += len;
    }
  };
  sing(tune, 8, (m) => m, 0.3);
  sing(solo, 16, (m) => m, 0.26);

  // The second guitar has its own amplifier: two notes through one would growl.
  const twin = chain(leadOut, 0.17, filter(ctx, "highpass", 250), drive(ctx, 5), filter(ctx, "lowpass", 4600));
  let s = 16 * 16;
  for (const [m, len] of solo) {
    const from = s;
    plan(from, () => osc(env(twin, from * STEP, len * STEP * 0.92, 0.26, 0.05), "sawtooth", hz(third(m)), from * STEP, (from + len) * STEP + 0.08, 4));
    s += len;
  }

  bars.forEach((notes, bar) => {
    const play = (): void => notes.forEach((note) => note());
    if (bar === 0 || !ctx.suspend) return play();
    void ctx.suspend((bar * 16 - 1) * STEP).then(() => {
      play();
      void ctx.resume();
    });
  });
  const raw = await ctx.startRendering();
  const n = Math.round(length * RATE);
  const loop = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: RATE });
  let peak = 0.01;
  for (let ch = 0; ch < 2; ch += 1) {
    const a = raw.getChannelData(ch);
    const b = loop.getChannelData(ch);
    b.set(a.subarray(0, n));
    for (let i = n; i < a.length; i += 1) b[i - n] += a[i];
    await slices(n, (from, to) => {
      for (let i = from; i < to; i += 1) peak = Math.max(peak, Math.abs(b[i]));
    });
  }
  for (let ch = 0; ch < 2; ch += 1) {
    const b = loop.getChannelData(ch);
    await slices(n, (from, to) => {
      for (let i = from; i < to; i += 1) b[i] *= 0.92 / peak;
    });
  }
  return loop;
}

class Music {
  /** `named` is a file that may hold a song of the player's own, played instead. */
  constructor(private readonly of: Song, private readonly level: number, private readonly named: string | null) {}

  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;
  private song: AudioBufferSourceNode | null = null;
  private file: HTMLAudioElement | null = null;
  private wanted = false;
  private rate = 1;

  /** Starts making the song in the background. Resolves to false when the browser waits for a click or a key first. */
  public async ready(): Promise<boolean> {
    try {
      if (!this.ctx) {
        this.ctx = new AudioContext();
        this.make(this.ctx).catch(() => undefined);
      }
      void this.ctx.resume().catch(() => undefined);
      for (let i = 0; i < 6 && this.ctx.state !== "running"; i += 1) await new Promise((r) => window.setTimeout(r, 40));
      return this.ctx.state === "running";
    } catch {
      return true; // No sound on this device; never hold up the game for it.
    }
  }

  private async make(ctx: AudioContext): Promise<void> {
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    this.gain.connect(ctx.destination);
    this.file = await this.own();
    if (!this.file) {
      const buffer = await compose(this.of);
      this.song = ctx.createBufferSource();
      this.song.buffer = buffer;
      this.song.loop = true;
      this.song.playbackRate.value = this.rate;
      this.song.connect(this.gain);
      this.song.start();
    }
    this.set(this.wanted);
  }

  /** The player's own song file, when there is one. */
  private own(): Promise<HTMLAudioElement | null> {
    const { named } = this;
    if (CRAZY || !named) return Promise.resolve(null);
    return new Promise((done) => {
      const a = new Audio();
      a.loop = true;
      a.volume = 0.5;
      a.oncanplay = () => done(a);
      a.onerror = () => done(null);
      window.setTimeout(() => done(null), 1500);
      a.src = named;
    });
  }

  /** Call from a click or key press when `ready()` said false. */
  public wake(): void {
    void this.ctx?.resume().catch(() => undefined);
    this.set(this.wanted);
  }

  /** Runs the song slower, like a record held with a finger. */
  public pace(rate: number): void {
    this.rate = rate;
    if (this.song && this.ctx) this.song.playbackRate.setTargetAtTime(rate, this.ctx.currentTime, 0.09);
  }

  public set(on: boolean): void {
    this.wanted = on;
    if (this.file) {
      if (on) void this.file.play().catch(() => undefined);
      else this.file.pause();
      return;
    }
    if (!this.ctx || !this.gain) return;
    if (on) void this.ctx.resume().catch(() => undefined);
    const t = this.ctx.currentTime;
    this.gain.gain.cancelScheduledValues(t);
    this.gain.gain.setTargetAtTime(on ? this.level : 0, t, on ? 0.08 : 0.25);
    // Rest once faded out, so it costs nothing during a mission.
    if (!on) window.setTimeout(() => !this.wanted && void this.ctx?.suspend().catch(() => undefined), 1500);
  }
}

export const menuMusic = new Music(NIGHT_CLAW, 0.34, "./menu-song.mp3");
/** Quieter: the engines belong to it. */
export const raceMusic = new Music(REDLINE, 0.2, null);
