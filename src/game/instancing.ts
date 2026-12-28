/**
 * Instanced WebGL2 layer for everything the game draws in bulk.
 *
 * Three levels, from most to least procedural:
 *  - stars and wreckage: the GPU receives only an instance id and hashes it into
 *    position, depth, size, spin, silhouette and material.
 *  - sparks: the CPU stores one record per blast; the vertex shader derives each
 *    particle's launch and solves its flight for the current time.
 *  - bullets: collisions need them on the CPU, so their positions are uploaded.
 *
 * Each pass renders to a private canvas, which is copied into the 2D frame at
 * the right depth. The 2D renderer stays as the fallback when WebGL2 is missing,
 * software-emulated, or its context is lost.
 */
import {
  BAKE_FRAG, BLOOM_DOWN_FRAG, BLOOM_PICK_FRAG, BLOOM_UP_FRAG, BULLET_FRAG, BULLET_VERT, DEBRIS_FRAG, DEBRIS_VERT, DECAL_FRAG,
  FOG_FRAG, GRADE_FRAG, MIRROR_FRAG, MIRROR_VERT, QUAD_VERT, SPARK_FRAG, SPARK_VERT, STAR_FRAG, STAR_VERT, VOLUME_FRAG, VOLUME_VERT,
} from "./shaders";
import type { Grade } from "./grading";

const MAX_EMITTERS = 512;
const MAX_SPARKS = 6000;
const MAX_FIELD = 2048;
const TILE = 256;
const BULLET_FLOATS = 6;
const MAX_LIGHTS = 8;
const MAX_BLOCKERS = 14;
const MAX_BEAMS = 16;
const BEAM_FLOATS = 12;
const BLOOM_LEVELS = 5;

export type SparkKind = "streak" | "dot" | "smoke" | "fire";
const KIND_ID: Record<SparkKind, number> = { streak: 0, dot: 1, smoke: 2, fire: 3 };

export const BULLET_KIND = { cannon: 0, wing: 1, pellet: 2, orb: 3, aimed: 4 } as const;

export interface Emitter {
  x: number;
  y: number;
  color: string;
  count: number;
  speedMin: number;
  speedMax: number;
  life: number;
  kind: SparkKind;
  gravity: number;
  drag: number;
  spread: number;
  baseAngle: number;
}

interface LiveEmitter {
  slot: number;
  birth: number;
  end: number;
  count: number;
  smoke: boolean;
  speed: number;
  drag: number;
  gravity: number;
}

export interface FieldView {
  time: number;
  W: number;
  H: number;
  /** Parallax from the player and from the camera, in world units. */
  shiftPlayer: number;
  shiftCam: number;
  /** Stars behind this disc are hidden, so the field can be drawn after it. */
  planet: { x: number; y: number; r: number };
}

/** An explosion or similar, lighting the wreckage around it. */
export interface PointLight {
  x: number;
  y: number;
  radius: number;
  strength: number;
  color: string;
}

/** A cone of light through fog. */
export interface LightBeam {
  x: number;
  y: number;
  /** Direction in radians. */
  angle: number;
  length: number;
  /** Half width at the source and at the far end. */
  w0: number;
  w1: number;
  color: string;
  strength: number;
  /** Whether ships cast shadows in it. */
  shadows: boolean;
}

/** A round obstacle for LightBeam shadows. */
export interface Blocker {
  x: number;
  y: number;
  r: number;
}

/** A flat elliptical mirror and the two layers it reflects. */
export interface MirrorView {
  x: number;
  y: number;
  rx: number;
  ry: number;
  /** Background above the far rim, right way up. */
  sky: HTMLCanvasElement;
  /** The craft standing on the mirror's centre line, right way up, on transparency. */
  craft: HTMLCanvasElement;
  /** World height covered by the craft layer. */
  craftH: number;
}

/** Lit material tiles for the 2D renderer. */
export interface MaterialTiles {
  brick: HTMLCanvasElement;
  rust: HTMLCanvasElement;
  scratch: HTMLCanvasElement;
}

interface Program {
  prog: WebGLProgram;
  loc: (name: string) => WebGLUniformLocation | null;
}

const rgbCache = new Map<string, readonly [number, number, number]>();
function rgb(hex: string): readonly [number, number, number] {
  let c = rgbCache.get(hex);
  if (!c) {
    const v = Number.parseInt(hex.slice(1), 16);
    c = [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
    rgbCache.set(hex, c);
  }
  return c;
}

export class InstancedLayer {
  /** Null until baked; survives a lost context because the tiles are 2D canvases. */
  public tiles: MaterialTiles | null = null;

  private readonly canvas = document.createElement("canvas");
  private readonly gl: WebGL2RenderingContext;
  private ok = false;

  private star!: Program;
  private debris!: Program;
  private spark!: Program;
  private bullet!: Program;
  private fieldVao!: WebGLVertexArrayObject;
  private sparkVao!: WebGLVertexArrayObject;
  private bulletVao!: WebGLVertexArrayObject;
  private sparkBuf!: WebGLBuffer;
  private bulletBuf!: WebGLBuffer;
  private emitTex!: WebGLTexture;
  private mirror!: Program;
  private volume!: Program;
  private grade!: Program;
  private volumeVao!: WebGLVertexArrayObject;
  private beamBuf!: WebGLBuffer;
  private readonly beamData = new Float32Array(MAX_BEAMS * BEAM_FLOATS);
  private readonly blockData = new Float32Array(MAX_BLOCKERS * 3);
  private skyTex!: WebGLTexture;
  private craftTex!: WebGLTexture;
  private pick!: Program;
  private down!: Program;
  private up!: Program;
  private frameTex: WebGLTexture | null = null;
  private bloomFormat = 0;
  private bloomLevels: Array<{ tex: WebGLTexture; fbo: WebGLFramebuffer; w: number; h: number }> = [];
  private frameW = 0;
  private frameH = 0;
  private readonly lightPos = new Float32Array(MAX_LIGHTS * 4);
  private readonly lightCol = new Float32Array(MAX_LIGHTS * 3);
  private albedo!: WebGLTexture;
  private surface!: WebGLTexture;

  private readonly emitData = new Float32Array(MAX_EMITTERS * 16);
  private readonly refs = new Uint32Array(MAX_SPARKS);
  private bulletData = new Float32Array(256 * BULLET_FLOATS);
  private bulletCount = 0;
  private emitDirty = false;
  private live: LiveEmitter[] = [];
  private nextSlot = 0;
  private clock = 0;

  /** Device-pixel rectangle being drawn by the current pass. */
  private box = { x: 0, y: 0, w: 0, h: 0 };

  public static create(): InstancedLayer | null {
    try {
      return new InstancedLayer();
    } catch (err) {
      console.warn("Instanced renderer unavailable, using the 2D renderer:", err);
      return null;
    }
  }

  private constructor() {
    const gl = this.canvas.getContext("webgl2", {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      // Software WebGL is slower than the 2D renderer it would replace.
      failIfMajorPerformanceCaveat: true,
      powerPreference: "high-performance",
    });
    if (!gl) throw new Error("no hardware WebGL2");
    this.gl = gl;
    this.canvas.addEventListener("webglcontextlost", this.onLost);
    this.canvas.addEventListener("webglcontextrestored", this.onRestored);
    this.build();
  }

  public get ready(): boolean {
    return this.ok;
  }

  public dispose(): void {
    this.ok = false;
    this.canvas.removeEventListener("webglcontextlost", this.onLost);
    this.canvas.removeEventListener("webglcontextrestored", this.onRestored);
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }

  private onLost = (e: Event): void => {
    e.preventDefault(); // Without this the browser never restores the context.
    this.ok = false;
    this.clearSparks();
  };

  private onRestored = (): void => {
    try {
      this.build();
    } catch (err) {
      console.warn("Instanced renderer could not be restored:", err);
    }
  };

  /* ------------------------------- Setup -------------------------------- */

  private build(): void {
    const gl = this.gl;
    this.star = this.program(STAR_VERT, STAR_FRAG);
    this.debris = this.program(DEBRIS_VERT, DEBRIS_FRAG);
    this.spark = this.program(SPARK_VERT, SPARK_FRAG);
    this.bullet = this.program(BULLET_VERT, BULLET_FRAG);

    const quad = this.buffer(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const ids = this.buffer(Uint32Array.from({ length: MAX_FIELD }, (_, i) => i), gl.STATIC_DRAW);
    this.sparkBuf = this.buffer(this.refs.byteLength, gl.DYNAMIC_DRAW);
    this.bulletBuf = this.buffer(this.bulletData.byteLength, gl.DYNAMIC_DRAW);

    // Ids come from a real attribute: gl_InstanceID has had driver bugs.
    this.fieldVao = this.vao(quad, () => this.idAttribute(ids));
    this.sparkVao = this.vao(quad, () => this.idAttribute(this.sparkBuf));
    this.bulletVao = this.vao(quad, () => {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bulletBuf);
      const stride = BULLET_FLOATS * 4;
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 0);
      gl.vertexAttribDivisor(1, 1);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 16);
      gl.vertexAttribDivisor(2, 1);
    });

    this.emitTex = this.need(gl.createTexture());
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.emitTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, 4, MAX_EMITTERS);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

    this.pick = this.program(QUAD_VERT, BLOOM_PICK_FRAG);
    this.down = this.program(QUAD_VERT, BLOOM_DOWN_FRAG);
    this.up = this.program(QUAD_VERT, BLOOM_UP_FRAG);
    this.frameTex = null; // After a restore, old handles belong to the lost context.
    this.bloomFormat = gl.getExtension("EXT_color_buffer_float") ? gl.RGBA16F : gl.RGBA8;
    this.bloomLevels = [];

    this.grade = this.program(QUAD_VERT, GRADE_FRAG);
    this.volume = this.program(VOLUME_VERT, VOLUME_FRAG);
    this.beamBuf = this.buffer(this.beamData.byteLength, gl.DYNAMIC_DRAW);
    this.volumeVao = this.vao(quad, () => {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.beamBuf);
      for (let i = 0; i < 3; i += 1) {
        gl.enableVertexAttribArray(i + 1);
        gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, BEAM_FLOATS * 4, i * 16);
        gl.vertexAttribDivisor(i + 1, 1);
      }
    });
    this.mirror = this.program(MIRROR_VERT, MIRROR_FRAG);
    const layer = (unit: number): WebGLTexture => {
      const t = this.need(gl.createTexture());
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      this.linearClamp();
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      return t;
    };
    this.skyTex = layer(4);
    this.craftTex = layer(5);

    this.bakeMaterials();
    gl.enable(gl.BLEND);
    this.ok = true;
  }

  private linearClamp(): void {
    const gl = this.gl;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  private need<T>(value: T | null): T {
    if (value === null) throw new Error("WebGL resource creation failed");
    return value;
  }

  private program(vert: string, frag: string): Program {
    const gl = this.gl;
    const prog = this.need(gl.createProgram());
    const shaders = ([[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]] as const).map(([type, src]) => {
      const s = this.need(gl.createShader(type));
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(prog, s);
      return s;
    });
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = [gl.getProgramInfoLog(prog), ...shaders.map((s) => gl.getShaderInfoLog(s))].filter(Boolean).join("\n");
      throw new Error(`shader failed: ${log}`);
    }
    for (const s of shaders) gl.deleteShader(s);
    const cache = new Map<string, WebGLUniformLocation | null>();
    return {
      prog,
      loc: (name) => {
        let l = cache.get(name);
        if (l === undefined) cache.set(name, (l = gl.getUniformLocation(prog, name)));
        return l;
      },
    };
  }

  private buffer(data: Float32Array<ArrayBuffer> | Uint32Array<ArrayBuffer> | number, usage: number): WebGLBuffer {
    const gl = this.gl;
    const b = this.need(gl.createBuffer());
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    if (typeof data === "number") gl.bufferData(gl.ARRAY_BUFFER, data, usage);
    else gl.bufferData(gl.ARRAY_BUFFER, data, usage);
    return b;
  }

  private vao(quad: WebGLBuffer, instanced: () => void): WebGLVertexArrayObject {
    const gl = this.gl;
    const v = this.need(gl.createVertexArray());
    gl.bindVertexArray(v);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    instanced();
    gl.bindVertexArray(null);
    return v;
  }

  private idAttribute(buf: WebGLBuffer): void {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribIPointer(1, 1, gl.UNSIGNED_INT, 0, 0);
    gl.vertexAttribDivisor(1, 1);
  }

  /** Renders the material maps once, with mipmaps, then lights a tile of each for 2D use. */
  private bakeMaterials(): void {
    const gl = this.gl;
    const array = (unit: number, format: number): WebGLTexture => {
      const t = this.need(gl.createTexture());
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 9, format, TILE, TILE, 3);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      return t;
    };
    this.albedo = array(1, gl.SRGB8_ALPHA8);
    this.surface = array(2, gl.RGBA8);

    const bake = this.program(QUAD_VERT, BAKE_FRAG);
    const decal = this.program(QUAD_VERT, DECAL_FRAG);
    const fbo = this.need(gl.createFramebuffer());
    gl.bindVertexArray(this.fieldVao);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    gl.useProgram(bake.prog);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, TILE, TILE);
    for (let layer = 0; layer < 3; layer += 1) {
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.albedo, 0, layer);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, this.surface, 0, layer);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
      gl.uniform1i(bake.loc("uLayer"), layer);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // Fog for the light beams stays bound to unit 6 for good.
    const fogProg = this.program(QUAD_VERT, FOG_FRAG);
    const fog = this.need(gl.createTexture());
    gl.activeTexture(gl.TEXTURE6);
    gl.bindTexture(gl.TEXTURE_2D, fog);
    gl.texStorage2D(gl.TEXTURE_2D, 9, gl.RGBA8, TILE, TILE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const fogFbo = this.need(gl.createFramebuffer());
    gl.bindFramebuffer(gl.FRAMEBUFFER, fogFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, fog, 0);
    gl.useProgram(fogProg.prog);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fogFbo);
    gl.deleteProgram(fogProg.prog);
    gl.generateMipmap(gl.TEXTURE_2D);

    gl.deleteFramebuffer(fbo);
    for (const unit of [1, 2]) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    }

    if (!this.tiles) {
      this.canvas.width = TILE;
      this.canvas.height = TILE;
      gl.viewport(0, 0, TILE, TILE);
      gl.useProgram(decal.prog);
      gl.uniform1i(decal.loc("uAlbedo"), 1);
      gl.uniform1i(decal.loc("uSurface"), 2);
      const light = (layer: number): HTMLCanvasElement => {
        gl.uniform1i(decal.loc("uLayer"), layer);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        const out = document.createElement("canvas");
        out.width = TILE;
        out.height = TILE;
        out.getContext("2d")?.drawImage(this.canvas, 0, 0);
        return out;
      };
      this.tiles = { brick: light(0), rust: light(1), scratch: light(2) };
    }
    gl.deleteProgram(bake.prog);
    gl.deleteProgram(decal.prog);
  }

  /* ------------------------------- Passes ------------------------------- */

  /**
   * Prepares a pass in the 2D context's current transform. World bounds, when
   * known, limit the clear, the shading and the copy to the part that changes.
   */
  private begin(ctx: CanvasRenderingContext2D, p: Program, bounds?: readonly [number, number, number, number]): boolean {
    const gl = this.gl;
    const cw = ctx.canvas.width;
    const ch = ctx.canvas.height;
    if (this.canvas.width !== cw || this.canvas.height !== ch) {
      this.canvas.width = cw;
      this.canvas.height = ch;
    }
    const m = ctx.getTransform();
    let x0 = 0;
    let y0 = 0;
    let x1 = cw;
    let y1 = ch;
    if (bounds) {
      const [l, t, r, b] = bounds;
      const xs = [m.a * l + m.c * t, m.a * r + m.c * t, m.a * l + m.c * b, m.a * r + m.c * b];
      const ys = [m.b * l + m.d * t, m.b * r + m.d * t, m.b * l + m.d * b, m.b * r + m.d * b];
      x0 = Math.max(0, Math.floor(Math.min(...xs) + m.e) - 2);
      y0 = Math.max(0, Math.floor(Math.min(...ys) + m.f) - 2);
      x1 = Math.min(cw, Math.ceil(Math.max(...xs) + m.e) + 2);
      y1 = Math.min(ch, Math.ceil(Math.max(...ys) + m.f) + 2);
      if (x1 <= x0 || y1 <= y0) return false;
    }
    this.box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    gl.viewport(0, 0, cw, ch);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(x0, ch - y1, x1 - x0, y1 - y0);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.setup(ctx, p);
    return true;
  }

  private setup(ctx: CanvasRenderingContext2D, p: Program): void {
    const gl = this.gl;
    const m = ctx.getTransform();
    gl.useProgram(p.prog);
    gl.uniform4f(p.loc("uMat"), m.a, m.b, m.c, m.d);
    gl.uniform2f(p.loc("uOff"), m.e, m.f);
    gl.uniform2f(p.loc("uRes"), ctx.canvas.width, ctx.canvas.height);
    gl.uniform1f(p.loc("uPx"), 1 / Math.max(1e-4, Math.hypot(m.a, m.b)));
  }

  private draw(vao: WebGLVertexArrayObject, count: number, add: boolean): void {
    const gl = this.gl;
    gl.blendFunc(gl.ONE, add ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
  }

  private composite(ctx: CanvasRenderingContext2D, add: boolean): void {
    const { x, y, w, h } = this.box;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = add ? "lighter" : "source-over";
    ctx.drawImage(this.canvas, x, y, w, h, x, y, w, h);
    ctx.restore();
  }

  private field(p: Program, v: FieldView): void {
    const gl = this.gl;
    gl.uniform1f(p.loc("uTime"), v.time);
    gl.uniform2f(p.loc("uWorld"), v.W, v.H);
    gl.uniform2f(p.loc("uShift"), v.shiftPlayer, v.shiftCam);
  }

  /** Stars and wreckage share one pass, so the frame is only copied once. */
  public drawField(ctx: CanvasRenderingContext2D, v: FieldView, lights: readonly PointLight[]): void {
    if (!this.begin(ctx, this.star)) return;
    const gl = this.gl;
    this.field(this.star, v);
    gl.uniform3f(this.star.loc("uPlanet"), v.planet.x, v.planet.y, v.planet.r);
    this.draw(this.fieldVao, Math.min(MAX_FIELD, Math.round((v.W * v.H) / 900)), true);
    this.setup(ctx, this.debris);
    this.field(this.debris, v);
    gl.uniform1i(this.debris.loc("uAlbedo"), 1);
    gl.uniform1i(this.debris.loc("uSurface"), 2);
    const n = Math.min(MAX_LIGHTS, lights.length);
    for (let i = 0; i < n; i += 1) {
      const l = lights[lights.length - 1 - i];
      this.lightPos.set([l.x, l.y, l.radius, l.strength], i * 4);
      this.lightCol.set(rgb(l.color), i * 3);
    }
    gl.uniform1i(this.debris.loc("uLights"), n);
    gl.uniform4fv(this.debris.loc("uLightPos"), this.lightPos);
    gl.uniform3fv(this.debris.loc("uLightCol"), this.lightCol);
    this.draw(this.fieldVao, Math.min(90, Math.round((v.W * v.H) / 20000)), false);
    this.composite(ctx, false);
  }

  /** Planar reflection: the mirrored layers, bent by the scratched-steel map. */
  public drawMirror(ctx: CanvasRenderingContext2D, v: MirrorView): void {
    const p = this.mirror;
    if (!this.begin(ctx, p, [v.x - v.rx, v.y - v.ry, v.x + v.rx, v.y + v.ry])) return;
    const gl = this.gl;
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    for (const [unit, tex, src] of [[4, this.skyTex, v.sky], [5, this.craftTex, v.craft]] as const) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.uniform1i(p.loc("uSky"), 4);
    gl.uniform1i(p.loc("uCraft"), 5);
    gl.uniform1i(p.loc("uSurface"), 2);
    gl.uniform4f(p.loc("uDeck"), v.x, v.y, v.rx, v.ry);
    gl.uniform1f(p.loc("uCraftH"), v.craftH);
    this.draw(this.fieldVao, 1, false);
    this.composite(ctx, false);
  }

  /* --------------------------- Volumetric light ------------------------- */

  /** Fog-filled beams, shaded at half resolution because they have no hard edges. */
  public drawBeams(ctx: CanvasRenderingContext2D, beams: readonly LightBeam[], blockers: readonly Blocker[], time: number): void {
    const n = Math.min(MAX_BEAMS, beams.length);
    if (n === 0 || !this.begin(ctx, this.volume)) return;
    const gl = this.gl;
    for (let i = 0; i < n; i += 1) {
      const b = beams[i];
      this.beamData.set(
        [b.x, b.y, Math.cos(b.angle), Math.sin(b.angle), b.length, b.w0, b.w1, b.strength, ...rgb(b.color), b.shadows ? 1 : 0],
        i * BEAM_FLOATS,
      );
    }
    const m = Math.min(MAX_BLOCKERS, blockers.length);
    for (let i = 0; i < m; i += 1) this.blockData.set([blockers[i].x, blockers[i].y, blockers[i].r], i * 3);
    const p = this.volume;
    gl.uniform1i(p.loc("uFog"), 6);
    gl.uniform1f(p.loc("uTime"), time);
    gl.uniform1i(p.loc("uBlocks"), m);
    gl.uniform3fv(p.loc("uBlock"), this.blockData);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.beamBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.beamData, gl.DYNAMIC_DRAW, 0, n * BEAM_FLOATS);
    const { width, height } = ctx.canvas;
    const w = width >> 1;
    const h = height >> 1;
    gl.viewport(0, 0, w, h);
    this.draw(this.volumeVao, n, true);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "lighter";
    ctx.drawImage(this.canvas, 0, height - h, w, h, 0, 0, width, height);
    ctx.restore();
  }

  /* --------------------------- Bloom and grading ------------------------ */

  /** Final pass over the scene: emissive bloom, then the color grade. */
  public drawPost(ctx: CanvasRenderingContext2D, gain: number, grade: Grade): void {
    const gl = this.gl;
    const src = ctx.canvas;
    const w = src.width;
    const h = src.height;
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    if (this.frameW !== w || this.frameH !== h || this.bloomLevels.length === 0) this.resizePost(w, h);

    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.frameTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);

    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.fieldVao);
    gl.activeTexture(gl.TEXTURE7);
    const pass = (p: Program, tex: WebGLTexture, tw: number, th: number, fbo: WebGLFramebuffer | null, vw: number, vh: number): void => {
      gl.useProgram(p.prog);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, vw, vh);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(p.loc("uSrc"), 7);
      gl.uniform2f(p.loc("uTexel"), 1 / tw, 1 / th);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    const lv = this.bloomLevels;
    pass(this.pick, this.need(this.frameTex), w / 4, h / 4, lv[0].fbo, lv[0].w, lv[0].h);
    for (let i = 1; i < lv.length; i += 1) pass(this.down, lv[i - 1].tex, lv[i - 1].w, lv[i - 1].h, lv[i].fbo, lv[i].w, lv[i].h);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(this.up.prog);
    gl.uniform1f(this.up.loc("uGain"), 0.85);
    for (let i = lv.length - 1; i > 0; i -= 1) pass(this.up, lv[i].tex, lv[i].w, lv[i].h, lv[i - 1].fbo, lv[i - 1].w, lv[i - 1].h);
    gl.disable(gl.BLEND);

    const g = this.grade;
    gl.useProgram(g.prog);
    gl.uniform1i(g.loc("uFrame"), 3);
    gl.uniform1f(g.loc("uGain"), gain);
    gl.uniform3f(g.loc("uShadows"), ...grade.shadows);
    gl.uniform3f(g.loc("uMids"), ...grade.mids);
    gl.uniform3f(g.loc("uHighlights"), ...grade.highlights);
    gl.uniform2f(g.loc("uTone"), grade.contrast, grade.saturation);
    pass(g, lv[0].tex, lv[0].w, lv[0].h, null, w, h);
    gl.enable(gl.BLEND);

    this.box = { x: 0, y: 0, w, h };
    this.composite(ctx, false);
  }

  private resizePost(w: number, h: number): void {
    const gl = this.gl;
    gl.deleteTexture(this.frameTex);
    for (const l of this.bloomLevels) {
      gl.deleteTexture(l.tex);
      gl.deleteFramebuffer(l.fbo);
    }
    this.frameW = w;
    this.frameH = h;
    gl.activeTexture(gl.TEXTURE3);
    this.frameTex = this.need(gl.createTexture());
    gl.bindTexture(gl.TEXTURE_2D, this.frameTex);
    gl.texStorage2D(gl.TEXTURE_2D, 4, gl.RGBA8, w, h);
    this.linearClamp();
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST);

    this.bloomLevels = [];
    gl.activeTexture(gl.TEXTURE7);
    for (let i = 0; i < BLOOM_LEVELS; i += 1) {
      const lw = Math.max(2, w >> (i + 3));
      const lh = Math.max(2, h >> (i + 3));
      const tex = this.need(gl.createTexture());
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, this.bloomFormat, lw, lh);
      this.linearClamp();
      const fbo = this.need(gl.createFramebuffer());
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      this.bloomLevels.push({ tex, fbo, w: lw, h: lh });
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /* ------------------------------- Sparks ------------------------------- */

  public emit(e: Emitter): void {
    if (this.live.length === 0) this.clock = 0; // Keeps 32-bit time precise in long sessions.
    const slot = this.nextSlot;
    this.nextSlot = (slot + 1) % MAX_EMITTERS;
    const clash = this.live.findIndex((l) => l.slot === slot);
    if (clash >= 0) this.live.splice(clash, 1);
    const count = Math.min(255, e.count);
    const [r, g, b] = rgb(e.color);
    this.emitData.set(
      [
        e.x, e.y, this.clock, Math.floor(Math.random() * 16_000_000),
        e.speedMin, e.speedMax, e.life, KIND_ID[e.kind],
        e.gravity, e.drag, e.spread, e.baseAngle,
        r, g, b, count,
      ],
      slot * 16,
    );
    this.emitDirty = true;
    this.live.push({
      slot,
      birth: this.clock,
      end: this.clock + e.life * 1.15,
      count,
      smoke: e.kind === "smoke",
      speed: Math.max(Math.abs(e.speedMin), Math.abs(e.speedMax)),
      drag: Math.max(e.drag, 0.001),
      gravity: Math.abs(e.gravity),
    });
  }

  public tick(dt: number): void {
    this.clock += dt;
    if (this.live.length > 0) this.live = this.live.filter((l) => l.end > this.clock);
  }

  public clearSparks(): void {
    this.live = [];
  }

  /** Keeps blasts in place when the window, and so the world, changes size. */
  public rescale(rx: number, ry: number): void {
    for (const l of this.live) {
      this.emitData[l.slot * 16] *= rx;
      this.emitData[l.slot * 16 + 1] *= ry;
    }
    this.emitDirty = true;
  }

  public drawSparks(ctx: CanvasRenderingContext2D): void {
    if (this.live.length === 0) return;
    this.sparkPass(ctx, true);
    this.sparkPass(ctx, false);
  }

  private sparkPass(ctx: CanvasRenderingContext2D, smoke: boolean): void {
    const gl = this.gl;
    let n = 0;
    let l = Infinity;
    let t = Infinity;
    let r = -Infinity;
    let b = -Infinity;
    // Newest first, so if the budget runs out it is old embers that go missing.
    for (let i = this.live.length - 1; i >= 0; i -= 1) {
      const e = this.live[i];
      if (e.smoke !== smoke) continue;
      if (n + e.count > MAX_SPARKS) break;
      for (let k = 0; k < e.count; k += 1) this.refs[n++] = ((e.slot << 8) | k) >>> 0;
      const age = this.clock - e.birth;
      const reach = (e.speed * (1 - Math.exp(-e.drag * age))) / e.drag + 0.5 * e.gravity * age * age + 34;
      const x = this.emitData[e.slot * 16];
      const y = this.emitData[e.slot * 16 + 1];
      l = Math.min(l, x - reach);
      t = Math.min(t, y - reach);
      r = Math.max(r, x + reach);
      b = Math.max(b, y + reach);
    }
    if (n === 0 || !this.begin(ctx, this.spark, [l, t, r, b])) return;
    gl.activeTexture(gl.TEXTURE0);
    if (this.emitDirty) {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 4, MAX_EMITTERS, gl.RGBA, gl.FLOAT, this.emitData);
      this.emitDirty = false;
    }
    gl.uniform1i(this.spark.loc("uEmit"), 0);
    gl.uniform1f(this.spark.loc("uClock"), this.clock);
    gl.uniform1f(this.spark.loc("uPass"), smoke ? 0 : 1);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.sparkBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.refs, gl.DYNAMIC_DRAW, 0, n);
    this.draw(this.sparkVao, n, !smoke);
    this.composite(ctx, !smoke);
  }

  /* ------------------------------- Bullets ------------------------------ */

  /** (dx, dy) is the unit heading; for enemy shots it carries their spin. */
  public pushBullet(x: number, y: number, dx: number, dy: number, r: number, kind: number): void {
    const at = this.bulletCount * BULLET_FLOATS;
    if (at + BULLET_FLOATS > this.bulletData.length) {
      const bigger = new Float32Array(this.bulletData.length * 2);
      bigger.set(this.bulletData);
      this.bulletData = bigger;
    }
    const d = this.bulletData;
    d[at] = x;
    d[at + 1] = y;
    d[at + 2] = dx;
    d[at + 3] = dy;
    d[at + 4] = r;
    d[at + 5] = kind;
    this.bulletCount += 1;
  }

  public drawBullets(ctx: CanvasRenderingContext2D, tint: string): void {
    const n = this.bulletCount;
    this.bulletCount = 0;
    if (n === 0) return;
    let l = Infinity;
    let t = Infinity;
    let r = -Infinity;
    let b = -Infinity;
    for (let i = 0; i < n; i += 1) {
      const x = this.bulletData[i * BULLET_FLOATS];
      const y = this.bulletData[i * BULLET_FLOATS + 1];
      const pad = Math.max(42, this.bulletData[i * BULLET_FLOATS + 4] * 5);
      l = Math.min(l, x - pad);
      t = Math.min(t, y - pad);
      r = Math.max(r, x + pad);
      b = Math.max(b, y + pad);
    }
    if (!this.begin(ctx, this.bullet, [l, t, r, b])) return;
    const gl = this.gl;
    gl.uniform3f(this.bullet.loc("uTint"), ...rgb(tint));
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bulletBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.bulletData, gl.DYNAMIC_DRAW, 0, n * BULLET_FLOATS);
    this.draw(this.bulletVao, n, true);
    this.composite(ctx, true);
  }
}
