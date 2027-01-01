export type SfxName =
  | "shoot"
  | "hit"
  | "explode"
  | "bigExplode"
  | "hurt"
  | "powerup"
  | "levelUp"
  | "gameOver"
  | "enemyShoot"
  | "charge"
  | "chargeReady"
  | "beam"
  | "missile"
  | "burner"
  | "scatter"
  | "nova"
  | "barrage"
  | "thunder"
  | "lockon"
  | "flyby"
  | "klaxon"
  | "roar"
  | "shield"
  | "radio"
  | "alarm"
  | "sting"
  | "static"
  | "ghost"
  | "storm"
  | "splash"
  | "horn"
  | "hornLong"
  | "crash"
  | "shift"
  | "gate"
  | "start"
  | "beep"
  | "go"
  | "focusIn"
  | "focusOut"
  | "ui";

type AudioCtor = typeof AudioContext;
type FilterKind = "lowpass" | "bandpass" | "highpass";

const THROTTLE: Partial<Record<SfxName, number>> = {
  shoot: 42,
  hit: 30,
  explode: 48,
  bigExplode: 140,
  enemyShoot: 70,
  hurt: 250,
  powerup: 90,
  levelUp: 120,
  start: 100,
  gameOver: 200,
  charge: 118,
  chargeReady: 240,
  beam: 120,
  missile: 95,
  burner: 300,
  scatter: 130,
  nova: 220,
  barrage: 120,
  thunder: 420,
  lockon: 500,
  flyby: 300,
  klaxon: 900,
  roar: 900,
  shield: 160,
  radio: 400,
  alarm: 700,
  sting: 160,
  static: 240,
  ghost: 500,
  storm: 900,
  splash: 160,
};

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** The sounds that run all the time: both engines, the wind, the rain, and a missile being followed. */
interface Amb {
  bus: GainNode;
  sources: AudioScheduledSourceNode[];
  rumble: GainNode;
  roar: GainNode;
  roarTone: BiquadFilterNode;
  crackle: GainNode;
  wind: GainNode;
  windTone: BiquadFilterNode;
  whine: GainNode;
  fans: OscillatorNode[];
  rain: GainNode;
  motor: GainNode;
  pipe: GainNode;
  pipeTone: BiquadFilterNode;
  beat: Array<{ o: OscillatorNode; k: number }>;
  breath: GainNode;
  squeal: GainNode;
  siren: GainNode;
}

/** One layer of recorded-style noise, shaped over time. */
interface Layer {
  buf: AudioBuffer | null;
  dur: number;
  gain: number;
  /** Filter sweep, in Hz. */
  f: readonly [number, number];
  kind?: FilterKind;
  q?: number;
  /** Playback speed from start to end: a falling pitch. */
  rate?: readonly [number, number];
  attack?: number;
  when?: number;
  pan?: number;
  panTo?: number;
  wet?: number;
}

/**
 * Procedural sound design. No audio files: every effect is synthesized, but
 * layered like real foley — ignition pops, roars, Doppler whooshes, debris
 * crackle and sub-bass booms, all run through a compressor and a small
 * generated-impulse reverb so the sky feels like a place.
 */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private verb: ConvolverNode | null = null;
  private shaper: WaveShaperNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  /** Deep rolling noise, broad jet roar, and the tearing crackle of a rocket or afterburner. */
  private rumbleBuf: AudioBuffer | null = null;
  private roarBuf: AudioBuffer | null = null;
  private crackleBuf: AudioBuffer | null = null;
  private amb: Amb | null = null;
  private ambDuck = 1;
  private thrust = 0.3;
  private pitch = 1;
  private burn = 0;
  private motorOn = 0;
  private engine: { turns: number; pull: number; slide: number } | null = null;
  private piped = false;
  private sirenOn = 0;
  private wet = 0;
  /** Distance of the sound being played, in metres. Far sounds are quieter, duller and later. */
  private away = 0;
  private enabled: boolean;
  private lastPlayed: Partial<Record<SfxName, number>> = {};
  private masterLevel = 0.32;

  constructor(enabled: boolean) {
    this.enabled = enabled;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (this.ctx && this.master) {
      const t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(enabled ? this.masterLevel : 0, t, 0.025);
    }
  }

  public get isEnabled(): boolean {
    return this.enabled;
  }

  /** Must be called from a user gesture once to satisfy autoplay policies. */
  public unlock(): void {
    if (!this.enabled) return;
    const ctx = this.ensure();
    if (ctx && ctx.state === "suspended") void ctx.resume().catch(() => undefined);
  }

  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (typeof window === "undefined") return null;
    const Ctor: AudioCtor | undefined =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      const ctx = new Ctor();

      // Master chain: gain -> gentle compressor -> out.
      const master = ctx.createGain();
      master.gain.value = this.enabled ? this.masterLevel : 0;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 22;
      comp.ratio.value = 8;
      comp.attack.value = 0.004;
      comp.release.value = 0.24;
      master.connect(comp);
      comp.connect(ctx.destination);
      this.ctx = ctx;
      this.master = master;

      // Small generated-impulse reverb (decaying noise) for spatial depth.
      const verb = ctx.createConvolver();
      const irLen = Math.floor(ctx.sampleRate * 1.6);
      const ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch += 1) {
        const d = ir.getChannelData(ch);
        for (let i = 0; i < irLen; i += 1) {
          d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / irLen, 2.6);
        }
      }
      verb.buffer = ir;
      verb.connect(master);
      this.verb = verb;

      // Shared tanh distortion for roars and explosion bodies.
      const shaper = ctx.createWaveShaper();
      const curve = new Float32Array(256);
      for (let i = 0; i < 256; i += 1) {
        const x = (i / 127.5) - 1;
        curve[i] = Math.tanh(2.4 * x);
      }
      shaper.curve = curve;
      shaper.connect(master);
      this.shaper = shaper;

      this.noiseBuf = this.loop(ctx, 1.5, () => () => Math.random() * 2 - 1, 0);
      this.rumbleBuf = this.loop(ctx, 4.3, () => {
        let a = 0;
        let b = 0;
        return () => {
          a += (Math.random() * 2 - 1 - a) * 0.022;
          b += (a - b) * 0.05;
          return a * 0.4 + b;
        };
      }, 0.24);
      const pink = (): (() => number) => {
        const p = [0, 0, 0];
        return () => {
          const w = Math.random() * 2 - 1;
          p[0] = 0.99765 * p[0] + w * 0.099046;
          p[1] = 0.963 * p[1] + w * 0.2965164;
          p[2] = 0.57 * p[2] + w * 1.0526913;
          return p[0] + p[1] + p[2] + w * 0.1848;
        };
      };
      this.roarBuf = this.loop(ctx, 3.1, pink, 0.2);
      // Loud exhausts crackle: the pressure jumps up in tiny shocks, then sinks back slowly.
      const rate = ctx.sampleRate;
      this.crackleBuf = this.loop(ctx, 3.7, () => {
        const bed = pink();
        let v = 0;
        let fall = 0.99;
        let swell = 0;
        return () => {
          swell += (Math.random() * 2 - 1 - swell) * 0.0006;
          if (Math.random() < 260 / rate) {
            v += (0.35 + Math.random() ** 4 * 3.6) * (1 + swell * 9);
            fall = Math.exp(-1 / (rate * (0.0006 + Math.random() * 0.0026)));
          }
          v *= fall;
          return v * 2.2 + bed() * 0.32;
        };
      }, 0.2);
      return ctx;
    } catch {
      return null;
    }
  }

  /** Makes noise that repeats without a click, at an even loudness (0 leaves it as it is). */
  private loop(ctx: AudioContext, seconds: number, make: () => () => number, loud: number): AudioBuffer {
    const n = Math.floor(ctx.sampleRate * seconds);
    const fade = Math.floor(ctx.sampleRate * 0.12);
    const next = make();
    const raw = new Float32Array(n + fade);
    for (let i = 0; i < raw.length; i += 1) raw[i] = next();
    const buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let mean = 0;
    for (let i = 0; i < n; i += 1) {
      const t = i / fade;
      d[i] = t < 1 ? raw[i] * Math.sqrt(t) + raw[n + i] * Math.sqrt(1 - t) : raw[i];
      mean += d[i] / n;
    }
    if (loud <= 0) return buf;
    let sum = 0;
    for (let i = 0; i < n; i += 1) sum += (d[i] - mean) ** 2;
    const k = loud / Math.sqrt(sum / n || 1);
    for (let i = 0; i < n; i += 1) d[i] = Math.max(-1, Math.min(1, (d[i] - mean) * k));
    return buf;
  }

  /** Per-sound output: dry stereo path + reverb send. Returns the input node. */
  private out(pan = 0, wet = 0.2, panTo = pan, over = 0, when = 0): AudioNode | null {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return null;
    const g = ctx.createGain();
    // Air takes the edge off distant sounds first, then the rest.
    g.gain.value = 1 / (1 + this.away / 420);
    let tail: AudioNode = g;
    if (this.away > 60) {
      const air = ctx.createBiquadFilter();
      air.type = "lowpass";
      air.Q.value = 0.3;
      air.frequency.value = Math.max(320, 16000 * Math.exp(-this.away / 520));
      g.connect(air);
      tail = air;
    }
    const heard = tail;
    if (typeof ctx.createStereoPanner === "function") {
      const p = ctx.createStereoPanner();
      const side = (v: number): number => Math.max(-0.85, Math.min(0.85, v));
      p.pan.value = side(pan);
      if (panTo !== pan) {
        const t = ctx.currentTime + when;
        p.pan.setValueAtTime(side(pan), t);
        p.pan.linearRampToValueAtTime(side(panTo), t + over);
      }
      tail.connect(p);
      tail = p;
    }
    tail.connect(master);
    if (this.verb && wet > 0) {
      const send = ctx.createGain();
      // From far away you hear more of the echo than of the bang.
      send.gain.value = Math.min(0.9, wet * (1 + this.away / 700));
      heard.connect(send);
      send.connect(this.verb);
    }
    return g;
  }

  private tone(
    type: OscillatorType,
    f0: number,
    f1: number,
    duration: number,
    gain: number,
    when = 0,
    pan = 0,
    dist = false,
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const dest = this.out(pan, dist ? 0.28 : 0.16);
    if (!dest) return;
    const t = ctx.currentTime + when + this.late;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, f0), t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + duration);
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + Math.min(0.014, duration * 0.2));
    amp.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(amp);
    if (dist && this.shaper) {
      // Enveloped distortion for roars and explosion bodies, plus the dry path.
      amp.connect(this.shaper);
    }
    amp.connect(dest);
    osc.start(t);
    osc.stop(t + duration + 0.03);
  }

  private burst(
    duration: number,
    gain: number,
    f0: number,
    f1: number,
    when = 0,
    pan = 0,
    kind: FilterKind = "lowpass",
    q = 0.7,
    wet = 0.2,
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuf) return;
    const dest = this.out(pan, wet);
    if (!dest) return;
    const t = ctx.currentTime + when + this.late;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.playbackRate.value = 0.9 + Math.random() * 0.2;
    const filter = ctx.createBiquadFilter();
    filter.type = kind;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(40, f0), t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + duration);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + Math.min(0.016, duration * 0.16));
    amp.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(filter);
    filter.connect(amp);
    amp.connect(dest);
    src.start(t);
    src.stop(t + duration + 0.03);
  }

  /** Sound needs time to arrive. Kept short, so hits still feel connected. */
  private get late(): number {
    return Math.min(0.4, this.away / 1700);
  }

  private layer(l: Layer): void {
    const ctx = this.ctx;
    if (!ctx || !l.buf) return;
    const { dur, when = 0, pan = 0, attack = 0.006 } = l;
    const dest = this.out(pan, l.wet ?? 0.2, l.panTo ?? pan, dur, when);
    if (!dest) return;
    const t = ctx.currentTime + when + this.late;
    const src = ctx.createBufferSource();
    src.buffer = l.buf;
    src.loop = true;
    const [r0, r1] = l.rate ?? [1, 1];
    const vary = 0.94 + Math.random() * 0.12;
    src.playbackRate.setValueAtTime(r0 * vary, t);
    src.playbackRate.exponentialRampToValueAtTime(r1 * vary, t + dur);
    const filter = ctx.createBiquadFilter();
    filter.type = l.kind ?? "lowpass";
    filter.Q.value = l.q ?? 0.5;
    filter.frequency.setValueAtTime(Math.max(30, l.f[0]), t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(30, l.f[1]), t + dur);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(l.gain, t + attack);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.0001, l.gain * 0.012), t + dur);
    amp.gain.linearRampToValueAtTime(0, t + dur + 0.12);
    src.connect(filter);
    filter.connect(amp);
    amp.connect(dest);
    src.start(t, Math.random() * (l.buf.duration - 0.1));
    src.stop(t + dur + 0.14);
  }

  /** A missile leaving the rail: the bang of the motor lighting, then a tearing roar that dulls as it flies off. */
  private missileLaunch(pitch: number, pan: number, size = 1): void {
    const p = Math.max(0.6, Math.min(1.5, pitch));
    const heavy = 1 / p;
    this.layer({ buf: this.noiseBuf, dur: 0.06, gain: 0.5 * size, f: [7000, 1500], attack: 0.002, pan, wet: 0.1 });
    this.tone("sine", 120 * p, 38, 0.24 * heavy, 0.5 * size, 0, pan);
    this.layer({ buf: this.crackleBuf, dur: 1.7 * heavy, gain: 0.95 * size, f: [6500 * p, 420], rate: [1.25 * p, 0.72 * p], attack: 0.03, pan, panTo: pan * 0.3, wet: 0.24 });
    this.layer({ buf: this.noiseBuf, dur: 1.1 * heavy, gain: 0.16 * size, f: [5200, 900], kind: "bandpass", q: 0.5, attack: 0.05, pan, wet: 0.2 });
    this.layer({ buf: this.rumbleBuf, dur: 2.1 * heavy, gain: 0.7 * size, f: [420, 90], attack: 0.05, pan, wet: 0.3 });
  }

  /** An explosion: sharp crack, pressure thump, burning roar, falling debris and the echo rolling away. */
  private explosion(pan: number, scale: number, when = 0): void {
    const long = 0.6 + scale * 0.7;
    this.layer({ buf: this.noiseBuf, dur: 0.05 + scale * 0.02, gain: 0.75 * scale, f: [9000, 2200], attack: 0.0015, when, pan, wet: 0.14 });
    this.tone("sine", 92, 25, 0.6 * long, 0.62 * scale, when, pan);
    this.layer({ buf: this.crackleBuf, dur: 0.85 * long, gain: 0.85 * scale, f: [2600, 130], rate: [0.85, 0.42], attack: 0.004, when, pan, wet: 0.3 });
    this.layer({ buf: this.rumbleBuf, dur: 1.9 * long, gain: 1.25 * scale, f: [700, 60], rate: [1.1, 0.7], attack: 0.012, when, pan, wet: 0.4 });
    this.layer({ buf: this.rumbleBuf, dur: 1.6 * long, gain: 0.42 * scale, f: [260, 70], attack: 0.35, when: when + 0.5 * long, pan: -pan * 0.6, wet: 0.7 });
    for (let i = 0; i < 4 + scale * 4; i += 1) {
      const f = 700 + Math.random() * 2600;
      this.burst(0.03 + Math.random() * 0.06, 0.07 * scale * Math.random(), f, f * 0.6, when + 0.12 + Math.random() * 0.9 * long, pan + (Math.random() - 0.5) * 0.8, "bandpass", 3, 0.25);
    }
  }

  /** Afterburner lighting: a thump you feel, then the flame catches. */
  private burnerLight(pan: number): void {
    this.tone("sine", 74, 30, 0.5, 0.6, 0, pan);
    this.layer({ buf: this.noiseBuf, dur: 0.09, gain: 0.3, f: [3800, 700], attack: 0.003, pan, wet: 0.15 });
    this.layer({ buf: this.crackleBuf, dur: 1.3, gain: 0.8, f: [3400, 500], rate: [0.6, 1], attack: 0.09, pan, wet: 0.2 });
    this.layer({ buf: this.rumbleBuf, dur: 1.5, gain: 1, f: [500, 110], attack: 0.04, pan, wet: 0.25 });
  }

  /** A jet tears past: a hiss from ahead, the peak, then the deep roar behind it with the pitch dropping. */
  private jetPass(pitch: number, pan: number): void {
    const from = pan || (Math.random() < 0.5 ? -0.8 : 0.8);
    this.layer({ buf: this.noiseBuf, dur: 0.85, gain: 0.13, f: [1300 * pitch, 5200 * pitch], kind: "bandpass", q: 0.6, rate: [1.1, 0.95], attack: 0.42, pan: from, panTo: -from * 0.4, wet: 0.12 });
    this.tone("triangle", 3100 * pitch, 1750 * pitch, 0.95, 0.018, 0, from);
    this.layer({ buf: this.roarBuf, dur: 1.5, gain: 0.7, f: [4200 * pitch, 380], rate: [1.3 * pitch, 0.7 * pitch], attack: 0.4, pan: from, panTo: -from, wet: 0.2 });
    this.layer({ buf: this.crackleBuf, dur: 1.9, gain: 0.6, f: [2600, 180], rate: [1.05 * pitch, 0.62 * pitch], attack: 0.12, when: 0.38, pan: from * 0.2, panTo: -from, wet: 0.35 });
  }

  public play(name: SfxName, pitch = 1, pan = 0, away = 0): void {
    if (!this.enabled) return;
    this.away = Math.max(0, away);
    const ctx = this.ensure();
    if (!ctx || ctx.state === "closed") return;
    if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);

    const now = performance.now();
    const throttle = THROTTLE[name] ?? 0;
    if (throttle > 0 && now - (this.lastPlayed[name] ?? 0) < throttle) return;
    this.lastPlayed[name] = now;
    const p = Math.max(0.5, Math.min(2, pitch));

    switch (name) {
      case "shoot":
        // Autocannon: a sharp muzzle crack over a short, heavy thud.
        this.layer({ buf: this.noiseBuf, dur: 0.05, gain: 0.55, f: [6800 * p, 1500], attack: 0.0015, pan, wet: 0.08 });
        this.layer({ buf: this.crackleBuf, dur: 0.14, gain: 0.85, f: [1700, 220], attack: 0.002, pan, wet: 0.12 });
        this.tone("sine", 165 * p, 55, 0.1, 0.5, 0, pan);
        break;
      case "hit":
        // Rounds punching metal.
        this.layer({ buf: this.noiseBuf, dur: 0.06, gain: 0.4, f: [4200 * p, 900], attack: 0.0015, pan, wet: 0.1 });
        this.tone("triangle", (900 + Math.random() * 500) * p, 420, 0.07, 0.035, 0, pan);
        this.tone("sine", 190, 80, 0.07, 0.24, 0, pan);
        break;
      case "explode":
        this.explosion(pan, 1.05 / Math.sqrt(p));
        break;
      case "bigExplode":
        this.explosion(pan, 1.25 / Math.sqrt(p));
        this.explosion(pan * 0.5, 0.6, 0.17);
        this.tone("sine", 48, 21, 1.5, 0.5, 0.02, pan);
        break;
      case "hurt":
        // Metal tearing right next to you.
        this.layer({ buf: this.noiseBuf, dur: 0.12, gain: 0.7, f: [5200, 700], attack: 0.0015, pan, wet: 0.15 });
        this.layer({ buf: this.crackleBuf, dur: 0.6, gain: 0.9, f: [1900, 160], rate: [0.7, 0.4], attack: 0.003, pan, wet: 0.2 });
        this.tone("triangle", 410, 180, 0.4, 0.07, 0.01, pan);
        this.tone("sine", 70, 34, 0.4, 0.5, 0, pan);
        break;
      case "powerup": {
        const base = 620 * p;
        this.tone("sine", base, base * 1.06, 0.11, 0.06, 0, pan);
        this.tone("sine", base * 1.34, base * 1.42, 0.11, 0.055, 0.07, pan);
        this.tone("sine", base * 2, base * 2.12, 0.16, 0.05, 0.14, pan);
        break;
      }
      case "shield":
        this.tone("sine", 720, 760, 0.12, 0.05, 0, pan);
        this.tone("sine", 1080, 1140, 0.14, 0.045, 0.07, pan);
        this.tone("sine", 1440, 1520, 0.22, 0.04, 0.14, pan);
        this.burst(0.3, 0.03, 3600, 5200, 0.02, pan, "highpass", 0.7, 0.2);
        break;
      case "levelUp":
        this.tone("triangle", 440, 450, 0.2, 0.05, 0, pan);
        this.tone("triangle", 554, 560, 0.2, 0.045, 0.09, pan);
        this.tone("triangle", 660, 670, 0.2, 0.045, 0.18, pan);
        this.tone("triangle", 880, 890, 0.32, 0.05, 0.27, pan);
        break;
      case "sting":
        this.tone("triangle", 660 * p, 660 * p, 0.09, 0.045, 0, pan);
        this.tone("triangle", 990 * p, 990 * p, 0.16, 0.045, 0.07, pan);
        break;
      case "gameOver":
        this.explosion(0, 1.5);
        this.tone("sawtooth", 320, 46, 1.25, 0.11, 0.08, 0, true);
        this.tone("sine", 130, 30, 1.3, 0.16, 0.1, 0);
        this.burst(1.1, 0.08, 700, 80, 0.15, 0, "lowpass", 0.7, 0.35);
        break;
      case "enemyShoot":
        this.tone("square", 330 * p, 150, 0.09, 0.028, 0, pan);
        this.burst(0.03, 0.02, 1500, 900, 0, pan, "bandpass", 2, 0.05);
        break;
      case "charge":
        this.tone("sine", 520 * p, 1080 * p, 0.12, 0.028, 0, pan);
        this.tone("triangle", 260 * p, 540 * p, 0.1, 0.015, 0, pan);
        break;
      case "chargeReady":
        this.tone("triangle", 660, 990, 0.16, 0.05, 0, pan);
        this.tone("sine", 1320, 1760, 0.3, 0.045, 0.07, pan);
        this.tone("sine", 1980, 2640, 0.3, 0.028, 0.13, pan);
        break;
      case "beam":
        this.tone("sawtooth", 1800, 150, 0.5, 0.14, 0, pan, true);
        this.tone("square", 260, 58, 0.52, 0.08, 0, pan);
        this.tone("sine", 86, 34, 0.62, 0.2, 0.02, pan);
        this.burst(0.62, 0.2, 5600, 280, 0, pan, "lowpass", 0.7, 0.3);
        for (let i = 0; i < 7; i += 1) {
          this.burst(0.025, 0.03, 2600 + Math.random() * 1800, 1800, 0.05 + Math.random() * 0.36, pan, "highpass", 0.7, 0.06);
        }
        break;
      case "missile":
        this.missileLaunch(p, pan);
        break;
      case "burner":
        this.burnerLight(pan);
        break;
      case "lockon":
        this.tone("sine", 1320, 1320, 0.045, 0.032, 0, pan);
        this.tone("sine", 1320, 1320, 0.045, 0.032, 0.075, pan);
        this.tone("sine", 1760, 1760, 0.07, 0.036, 0.15, pan);
        break;
      case "flyby":
        this.jetPass(p, pan);
        break;
      case "klaxon":
        for (let i = 0; i < 3; i += 1) {
          this.tone("square", 659, 659, 0.1, 0.042, i * 0.24, 0);
          this.tone("square", 466, 466, 0.1, 0.042, i * 0.24 + 0.12, 0);
        }
        break;
      case "roar": {
        // Alien Leviathan screech: detuned saws with vibrato through a sweeping band.
        const t0 = ctx.currentTime;
        const dest = this.out(0, 0.3);
        if (dest) {
          const bp = ctx.createBiquadFilter();
          bp.type = "bandpass";
          bp.Q.value = 2.4;
          bp.frequency.setValueAtTime(420, t0);
          bp.frequency.exponentialRampToValueAtTime(2300, t0 + 0.4);
          bp.frequency.exponentialRampToValueAtTime(500, t0 + 1.05);
          bp.connect(dest);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.exponentialRampToValueAtTime(0.16, t0 + 0.09);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.1);
          g.connect(bp);
          for (const det of [1, 1.007, 0.5]) {
            const o = ctx.createOscillator();
            o.type = "sawtooth";
            o.frequency.setValueAtTime(310 * p * det, t0);
            o.frequency.exponentialRampToValueAtTime(95 * p * det, t0 + 1.05);
            const lfo = ctx.createOscillator();
            lfo.frequency.value = 26;
            const lfoG = ctx.createGain();
            lfoG.gain.value = 14;
            lfo.connect(lfoG);
            lfoG.connect(o.frequency);
            o.connect(g);
            o.start(t0);
            o.stop(t0 + 1.15);
            lfo.start(t0);
            lfo.stop(t0 + 1.15);
          }
        }
        this.burst(1.0, 0.08, 900, 2400, 0, 0, "bandpass", 1.4, 0.25);
        break;
      }
      case "radio":
        this.burst(0.03, 0.035, 3000, 1800, 0, 0, "highpass", 0.7, 0.04);
        this.tone("square", 1180, 1180, 0.05, 0.035, 0.04, 0);
        this.tone("square", 1560, 1560, 0.07, 0.038, 0.13, 0);
        break;
      case "alarm":
        for (let i = 0; i < 3; i += 1) {
          this.tone("square", 920, 920, 0.07, 0.045, i * 0.14, 0);
        }
        break;
      case "scatter":
        this.burst(0.2, 0.15, 2200, 380, 0, pan, "lowpass", 0.7, 0.12);
        this.tone("square", 520, 130, 0.14, 0.055, 0, pan);
        this.tone("sine", 190, 70, 0.2, 0.075, 0, pan);
        this.burst(0.05, 0.05, 2600, 900, 0.01, pan, "highpass", 0.7, 0.05);
        break;
      case "nova":
        this.tone("sine", 300, 900, 0.16, 0.05, 0, pan);
        this.tone("sine", 96, 30, 0.72, 0.24, 0.1, pan);
        this.tone("triangle", 640, 90, 0.52, 0.085, 0.1, pan);
        this.burst(0.55, 0.19, 4200, 200, 0.1, pan, "lowpass", 0.7, 0.3);
        break;
      case "barrage":
        for (let i = 0; i < 3; i += 1) {
          this.layer({ buf: this.crackleBuf, dur: 0.9, gain: 0.4, f: [5200, 500], rate: [1.4 * p, 0.9 * p], attack: 0.02, when: i * 0.09, pan: pan + (i - 1) * 0.4, wet: 0.2 });
        }
        this.tone("sine", 110, 40, 0.3, 0.3, 0, pan);
        break;
      case "thunder":
        // The tear of a close strike, then the rumble rolling around the sky.
        this.layer({ buf: this.noiseBuf, dur: 0.12, gain: 0.7, f: [9000, 2500], attack: 0.0015, pan, wet: 0.2 });
        this.layer({ buf: this.crackleBuf, dur: 0.7, gain: 0.9, f: [6000, 300], rate: [1.5, 0.6], attack: 0.004, pan, wet: 0.4 });
        this.tone("sine", 70, 24, 1.4, 0.4, 0.02, pan);
        for (let i = 0; i < 4; i += 1) this.layer({ buf: this.rumbleBuf, dur: 1.6, gain: 1 - i * 0.2, f: [420 - i * 70, 70], attack: 0.1 + i * 0.12, when: i * 0.5 + Math.random() * 0.2, pan: pan + (Math.random() - 0.5), wet: 0.6 });
        break;
      case "static":
        // Radio squelch: band-passed static burst and a key-up beep.
        this.burst(0.16, 0.06, 1500, 700, 0, 0, "bandpass", 1.2, 0.06);
        this.tone("square", 990, 990, 0.035, 0.02, 0.1, 0);
        break;
      case "ghost": {
        // The mimic on the ghost channel: detuned, slow, wrong.
        this.tone("sine", 610, 172, 0.55, 0.035, 0, 0);
        this.tone("sine", 618, 178, 0.55, 0.028, 0.03, 0);
        this.tone("triangle", 1220, 610, 0.4, 0.016, 0.06, 0);
        this.burst(0.5, 0.028, 950, 500, 0, 0, "bandpass", 1.6, 0.12);
        break;
      }
      case "storm":
        // Thunder from miles off: no crack, only the roll.
        for (let i = 0; i < 4; i += 1) this.layer({ buf: this.rumbleBuf, dur: 1.9, gain: 0.55 - i * 0.09, f: [230 - i * 30, 60], attack: 0.3 + Math.random() * 0.2, when: 0.3 + i * 0.6 + Math.random() * 0.3, pan: (Math.random() - 0.5) * 1.4, wet: 0.7 });
        break;
      case "splash":
        // A heavy slap on the water, then the spray raining down.
        this.tone("sine", 96 * p, 36, 0.22, 0.45, 0, pan);
        this.layer({ buf: this.noiseBuf, dur: 0.9, gain: 0.5, f: [2600 * p, 420], attack: 0.006, pan, wet: 0.2 });
        this.layer({ buf: this.noiseBuf, dur: 1.3, gain: 0.16, f: [6200, 2400], kind: "highpass", attack: 0.16, when: 0.08, pan, wet: 0.25 });
        break;
      case "horn":
      case "hornLong": {
        // Two notes a third apart, as every car horn has them.
        const d = name === "horn" ? 0.26 : 0.85;
        for (const f of [415, 523]) this.tone("sawtooth", f * p, f * p * 0.985, d, 0.055, 0, pan, true);
        this.tone("square", 415 * p, 412 * p, d, 0.018, 0, pan, true);
        break;
      }
      case "crash":
        // Sheet metal, then glass raining on the road.
        this.layer({ buf: this.noiseBuf, dur: 0.1, gain: 0.8, f: [4600 * p, 500], attack: 0.0015, pan, wet: 0.15 });
        this.layer({ buf: this.crackleBuf, dur: 0.5, gain: 0.95, f: [2300 * p, 190], rate: [0.8, 0.45], attack: 0.002, pan, wet: 0.22 });
        this.tone("sine", 92 * p, 38, 0.26, 0.5, 0, pan);
        for (let i = 0; i < 6; i += 1) this.tone("triangle", 2300 + Math.random() * 3400, 1900 + Math.random() * 2400, 0.06 + Math.random() * 0.08, 0.012, 0.05 + Math.random() * 0.4, pan);
        break;
      case "shift":
        this.tone("sine", 150 * p, 70, 0.06, 0.16, 0, pan);
        this.layer({ buf: this.crackleBuf, dur: 0.07, gain: 0.3, f: [2400, 500], attack: 0.002, pan });
        break;
      case "gate":
        this.tone("sine", 780 * p, 790 * p, 0.12, 0.05, 0, pan);
        this.tone("sine", 1170 * p, 1180 * p, 0.24, 0.05, 0.08, pan);
        break;
      case "start":
        this.tone("triangle", 330, 440, 0.12, 0.05, 0, pan);
        this.tone("triangle", 440, 660, 0.14, 0.05, 0.1, pan);
        this.tone("triangle", 660, 990, 0.24, 0.05, 0.22, pan);
        break;
      case "beep":
        // The lights of the grid.
        this.tone("square", 392, 392, 0.16, 0.05, 0, pan);
        this.tone("sine", 196, 192, 0.2, 0.12, 0, pan);
        break;
      case "go":
        this.tone("square", 784, 784, 0.5, 0.05, 0, pan);
        this.tone("sawtooth", 392, 392, 0.45, 0.04, 0, pan, true);
        this.tone("sine", 98, 60, 0.5, 0.25, 0, pan);
        break;
      case "focusIn":
        // Time is pulled down like a slowing record.
        this.tone("sine", 620, 90, 0.5, 0.11, 0, pan);
        this.layer({ buf: this.noiseBuf, dur: 0.5, gain: 0.22, f: [3800, 180], attack: 0.01, pan, wet: 0.3 });
        break;
      case "focusOut":
        this.tone("sine", 110, 560, 0.3, 0.09, 0, pan);
        this.layer({ buf: this.noiseBuf, dur: 0.3, gain: 0.16, f: [260, 3600], attack: 0.08, pan, wet: 0.2 });
        break;
      case "ui":
        this.tone("triangle", 900, 700, 0.05, 0.028, 0, pan);
        break;
      default:
        break;
    }
  }

  /* ------------------------- Ambience (engine/wind) ------------------------ */

  public startAmbience(): void {
    if (!this.enabled) return;
    const ctx = this.ensure();
    if (!ctx || !this.master || this.amb) return;
    if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
    const master = this.master;
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0.0001, ctx.currentTime);
    bus.gain.setTargetAtTime(this.ambDuck, ctx.currentTime, 0.5);
    bus.connect(master);
    const sources: AudioScheduledSourceNode[] = [];
    const gain = (to: AudioNode = bus): GainNode => {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(to);
      return g;
    };
    const filter = (kind: FilterKind, f: number, q: number, to: AudioNode): BiquadFilterNode => {
      const b = ctx.createBiquadFilter();
      b.type = kind;
      b.frequency.value = f;
      b.Q.value = q;
      b.connect(to);
      return b;
    };
    /** Two copies out of step, one per ear, so the noise surrounds you. */
    const noise = (buf: AudioBuffer | null, rate: number, to: AudioNode): void => {
      if (!buf) return;
      for (const side of [-1, 1]) {
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        src.playbackRate.value = rate * (1 + side * 0.013);
        if (typeof ctx.createStereoPanner === "function") {
          const p = ctx.createStereoPanner();
          p.pan.value = side * 0.55;
          src.connect(p);
          p.connect(to);
        } else src.connect(to);
        src.start(ctx.currentTime, side > 0 ? buf.duration * 0.43 : 0);
        sources.push(src);
      }
    };
    const rumble = gain();
    noise(this.rumbleBuf, 1, filter("lowpass", 190, 0.4, rumble));
    const roar = gain();
    const roarTone = filter("lowpass", 700, 0.3, roar);
    noise(this.roarBuf, 0.8, roarTone);
    const crackle = gain();
    noise(this.crackleBuf, 0.75, filter("lowpass", 2600, 0.3, crackle));
    const wind = gain();
    const windTone = filter("bandpass", 900, 0.5, wind);
    noise(this.roarBuf, 1.2, windTone);
    const rain = gain();
    noise(this.noiseBuf, 1, filter("bandpass", 3800, 0.4, rain));
    const motor = gain(master);
    noise(this.crackleBuf, 1.15, filter("lowpass", 4200, 0.3, motor));
    // The thin whistle of the compressor blades: two tones that beat against each other.
    const whine = gain();
    const fans = [1, 1.006, 1.52].map((k) => {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = 2300 * k;
      o.connect(whine);
      o.start();
      sources.push(o);
      return o;
    });
    // The engine of a motorbike: the beat of its cylinders with everything above it, through one exhaust.
    const pipe = gain();
    const pipeTone = filter("lowpass", 900, 1.6, pipe);
    const beat = ([["sawtooth", 1, 0.5], ["sawtooth", 0.5, 0.42], ["square", 0.25, 0.2], ["sawtooth", 2.01, 0.13]] as const).map(([type, k, amount]) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.value = 60 * k;
      g.gain.value = amount;
      o.connect(g);
      g.connect(pipeTone);
      o.start();
      sources.push(o);
      return { o, k };
    });
    const breath = gain();
    noise(this.crackleBuf, 0.9, filter("bandpass", 1500, 0.7, breath));
    // Rubber dragged over asphalt sings.
    const squeal = gain();
    noise(this.noiseBuf, 0.8, filter("bandpass", 1050, 9, squeal));
    noise(this.noiseBuf, 1, filter("bandpass", 1580, 12, squeal));
    const siren = gain();
    const wail = ctx.createOscillator();
    wail.type = "sawtooth";
    wail.frequency.value = 900;
    wail.connect(filter("lowpass", 2100, 0.7, siren));
    const sway = ctx.createOscillator();
    sway.frequency.value = 0.55;
    const deep = ctx.createGain();
    deep.gain.value = 330;
    sway.connect(deep);
    deep.connect(wail.frequency);
    wail.start();
    sway.start();
    sources.push(wail, sway);
    // Turbulence: the wind and the roar are never quite steady.
    for (const [f, amount, to] of [[0.13, 260, windTone.frequency], [0.31, 140, roarTone.frequency]] as const) {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = f;
      const depth = ctx.createGain();
      depth.gain.value = amount;
      lfo.connect(depth);
      depth.connect(to);
      lfo.start();
      sources.push(lfo);
    }
    this.amb = { bus, sources, rumble, roar, roarTone, crackle, wind, windTone, whine, fans, rain, motor, pipe, pipeTone, beat, breath, squeal, siren };
    this.mixAmbience();
  }

  /** Engine sound: how hard it pushes (0 to 1), and how much of the nitro burns (0 to 1). */
  /** How high the engine sings: 1 for a jet, more for small craft. */
  public setTone(v: number): void {
    if (v === this.pitch) return;
    this.pitch = v;
    this.mixAmbience();
  }

  public setThrust(v: number, burn = 0): void {
    this.thrust = clamp01(v);
    this.burn = clamp01(burn);
    this.mixAmbience();
  }

  /** The motor of a missile the camera follows, 0 to 1. The jet's own engine fades behind it. */
  public setMotor(v: number): void {
    if (v === this.motorOn) return;
    this.motorOn = clamp01(v);
    this.mixAmbience();
  }

  /** The engine of a motorbike: turns 0 to 1, how hard it pulls, how much the tyres slide. Null for every other craft. */
  public setEngine(v: { turns: number; pull: number; slide: number } | null): void {
    this.engine = v;
    this.mixAmbience();
  }

  /** The nearest siren, 0 to 1. */
  public setSiren(v: number): void {
    this.sirenOn = clamp01(v);
  }

  public setRain(v: number): void {
    this.wet = clamp01(v);
  }

  private mixAmbience(): void {
    const amb = this.amb;
    const ctx = this.ctx;
    if (!amb || !ctx) return;
    const t = ctx.currentTime;
    const k = this.thrust;
    const b = this.burn;
    const e = this.engine;
    const jet = (1 - this.motorOn * 0.8) * (e ? 0.16 + b * 0.5 : 1);
    const to = (p: AudioParam, v: number, slow = 0.12): void => void p.setTargetAtTime(v, t, slow);
    to(amb.rumble.gain, (0.34 + 0.3 * k + 0.3 * b) * jet);
    to(amb.roar.gain, (0.11 + 0.24 * k + 0.12 * b) * jet);
    to(amb.roarTone.frequency, (420 + 900 * k + 1500 * b) * this.pitch);
    to(amb.crackle.gain, (0.05 * k + 0.52 * b) * jet, 0.07);
    to(amb.wind.gain, (0.04 + 0.2 * k * k + 0.12 * b) * jet);
    to(amb.windTone.frequency, 700 + 900 * k + 900 * b);
    to(amb.whine.gain, (0.0035 + 0.003 * k) * jet * (this.pitch > 1.2 ? 1.7 : 1));
    amb.fans.forEach((o, i) => to(o.frequency, ((1900 + 1500 * k + 500 * b) * [1, 1.006, 1.52][i]) / (this.pitch > 1.2 ? this.pitch * 1.6 : 1), 0.35));
    if (e || this.piped) {
      this.piped = e !== null;
      const [turns, pull, slide] = e ? [e.turns, e.pull, e.slide] : [0, 0, 0];
      const near = 1 - this.motorOn * 0.85;
      // An electric motor sings higher and has no exhaust.
      const volt = this.pitch > 2;
      const f = volt ? 160 + 900 * turns : (36 + 250 * turns) * this.pitch;
      for (const { o, k: x } of amb.beat) to(o.frequency, f * x, 0.045);
      to(amb.pipeTone.frequency, (volt ? 900 : 420) + 2100 * turns * (0.45 + 0.55 * pull) + 900 * pull, 0.06);
      to(amb.pipe.gain, e ? (volt ? 0.035 : 0.1 + 0.07 * pull) * near : 0, 0.06);
      to(amb.breath.gain, e && !volt ? (0.05 + 0.2 * pull * turns) * near : 0, 0.08);
      to(amb.squeal.gain, slide * 0.55 * near, 0.05);
      to(amb.whine.gain, e && volt ? 0.02 * turns : 0);
    }
    to(amb.siren.gain, this.sirenOn * 0.05, 0.2);
    to(amb.rain.gain, this.wet * 0.075, 0.5);
    to(amb.motor.gain, this.motorOn * 0.6 * (this.ambDuck < 1 ? 0 : 1), 0.06);
    to(amb.bus.gain, this.ambDuck, 0.15);
  }

  public duckAmbience(ducked: boolean): void {
    this.ambDuck = ducked ? 0.2 : 1;
    this.mixAmbience();
  }

  public stopAmbience(): void {
    const amb = this.amb;
    const ctx = this.ctx;
    this.amb = null;
    this.burn = this.motorOn = this.sirenOn = 0;
    this.ambDuck = 1;
    if (!amb || !ctx) return;
    const t = ctx.currentTime;
    for (const g of [amb.bus, amb.motor]) {
      g.gain.cancelScheduledValues(t);
      g.gain.setTargetAtTime(0, t, 0.12);
    }
    window.setTimeout(() => {
      for (const s of amb.sources) {
        try {
          s.stop();
        } catch {
          /* already stopped */
        }
      }
      amb.bus.disconnect();
      amb.motor.disconnect();
    }, 700);
  }

  public dispose(): void {
    this.stopAmbience();
    const ctx = this.ctx;
    this.ctx = null;
    this.master = null;
    this.verb = null;
    this.shaper = null;
    this.noiseBuf = this.rumbleBuf = this.roarBuf = this.crackleBuf = null;
    if (ctx) void ctx.close().catch(() => undefined);
  }
}
