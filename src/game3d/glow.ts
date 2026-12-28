/**
 * The light around bright things, for phones. It collects everything brighter than the screen can
 * show in a small picture, shrinks that three times and adds the sizes together again on the way
 * back up: seven tiny passes. The last pass of the frame lays it over the picture.
 */
import * as THREE from "three";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass.js";

const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
/** Each level is this many times smaller than the one before, starting at a quarter of the picture. */
const STEP = 3;
/** How much each level adds, sharp to wide. */
const SHARE = [0.42, 0.62, 0.75, 1.15];

export class GlowPass extends Pass {
  private readonly levels: THREE.WebGLRenderTarget[];
  private readonly pick: THREE.ShaderMaterial;
  private readonly down: THREE.ShaderMaterial;
  private readonly up: THREE.ShaderMaterial;
  private readonly quad: FullScreenQuad;

  constructor(type: THREE.TextureDataType, format: THREE.PixelFormat, light: THREE.IUniform, deck: { tDeck: THREE.IUniform; uDeck: THREE.IUniform }, threshold: number) {
    super();
    this.needsSwap = false;
    this.levels = SHARE.map(() => new THREE.WebGLRenderTarget(2, 2, { type, format, depthBuffer: false }));
    const make = (uniforms: Record<string, THREE.IUniform>, body: string, blend = false): THREE.ShaderMaterial =>
      new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, blending: blend ? THREE.CustomBlending : THREE.NoBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms, vertexShader: VERT, fragmentShader: `varying vec2 vUv; uniform sampler2D tFrom; uniform vec2 uPx; ${body}` });
    const from = (): Record<string, THREE.IUniform> => ({ tFrom: { value: null }, uPx: { value: new THREE.Vector2() }, uShare: { value: 1 } });
    this.pick = make({ ...from(), tVol: light, ...deck }, `
      uniform sampler2D tVol, tDeck; uniform vec4 uDeck;
      vec3 hot(vec3 c){ return c * smoothstep(${threshold.toFixed(2)}, ${(threshold + 0.01).toFixed(2)}, dot(c, vec3(0.299, 0.587, 0.114))); }
      void main(){
        vec3 add = texture2D(tVol, vUv).rgb, c = vec3(0.0);
        for (int i = 0; i < 4; i++) c += hot(min(texture2D(tFrom, vUv + uPx * vec2(i < 2 ? -1.0 : 1.0, (i == 0 || i == 2) ? -1.0 : 1.0)).rgb, vec3(60.0)) + add);
        c *= 0.25;
        vec2 k = (vUv - uDeck.xy) / max(uDeck.zw, vec2(1e-4));
        if (uDeck.z > 0.0 && k.x > 0.0 && k.y > 0.0 && k.x < 1.0 && k.y < 1.0) { vec4 m = texture2D(tDeck, k); c = hot(m.rgb) + c * (1.0 - m.a); }
        gl_FragColor = vec4(max(c, vec3(0.0)), 1.0);
      }`);
    this.down = make(from(), `void main(){
      vec3 c = texture2D(tFrom, vUv + uPx * vec2(-0.85, -0.85)).rgb + texture2D(tFrom, vUv + uPx * vec2(0.85, -0.85)).rgb + texture2D(tFrom, vUv + uPx * vec2(-0.85, 0.85)).rgb + texture2D(tFrom, vUv + uPx * vec2(0.85, 0.85)).rgb;
      gl_FragColor = vec4(c * 0.25, 1.0); }`);
    this.up = make(from(), `uniform float uShare; void main(){
      vec3 c = texture2D(tFrom, vUv).rgb * 4.0;
      c += (texture2D(tFrom, vUv + uPx * vec2(1.0, 0.0)).rgb + texture2D(tFrom, vUv - uPx * vec2(1.0, 0.0)).rgb + texture2D(tFrom, vUv + uPx * vec2(0.0, 1.0)).rgb + texture2D(tFrom, vUv - uPx * vec2(0.0, 1.0)).rgb) * 2.0;
      c += texture2D(tFrom, vUv + uPx).rgb + texture2D(tFrom, vUv - uPx).rgb + texture2D(tFrom, vUv + uPx * vec2(1.0, -1.0)).rgb + texture2D(tFrom, vUv + uPx * vec2(-1.0, 1.0)).rgb;
      gl_FragColor = vec4(c * uShare / 16.0, 1.0); }`, true);
    this.quad = new FullScreenQuad(this.pick);
  }

  public get texture(): THREE.Texture {
    return this.levels[0].texture;
  }

  public override setSize(w: number, h: number): void {
    this.levels.forEach((l, i) => l.setSize(Math.max(3, Math.round(w / 4 / STEP ** i)), Math.max(3, Math.round(h / 4 / STEP ** i))));
  }

  private draw(renderer: THREE.WebGLRenderer, m: THREE.ShaderMaterial, from: { texture: THREE.Texture; width: number; height: number }, to: THREE.WebGLRenderTarget, share = 1): void {
    m.uniforms.tFrom.value = from.texture;
    (m.uniforms.uPx.value as THREE.Vector2).set(1 / from.width, 1 / from.height);
    m.uniforms.uShare.value = share;
    this.quad.material = m;
    renderer.setRenderTarget(to);
    this.quad.render(renderer);
  }

  public override render(renderer: THREE.WebGLRenderer, _write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget): void {
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    const l = this.levels;
    this.draw(renderer, this.pick, read, l[0]);
    for (let i = 1; i < l.length; i += 1) this.draw(renderer, this.down, l[i - 1], l[i]);
    // Every level adds the wider ones below it, each in its own share of the first.
    for (let i = l.length - 1; i > 0; i -= 1) this.draw(renderer, this.up, l[i], l[i - 1], SHARE[i] / SHARE[i - 1]);
    renderer.autoClear = auto;
  }

  /** What the sharpest level counts for when the picture is put together. */
  public static readonly share = SHARE[0];

  public override dispose(): void {
    for (const l of this.levels) l.dispose();
    for (const m of [this.pick, this.down, this.up]) m.dispose();
    this.quad.dispose();
  }
}

/**
 * Colors with 11, 11 and 10 bits and no alpha take half the memory of the usual 16 bits each, and moving pixels
 * to and from memory is what a phone's graphics chip is slowest at. Not every phone can draw into them.
 */
export function smallColor(renderer: THREE.WebGLRenderer): { type: THREE.TextureDataType; format: THREE.PixelFormat } {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const wide = { type: THREE.HalfFloatType, format: THREE.RGBAFormat };
  if (!gl.getExtension("EXT_color_buffer_float")) return wide;
  const [tex, frame] = [gl.createTexture(), gl.createFramebuffer()];
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R11F_G11F_B10F, 4, 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const works = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);
  gl.deleteFramebuffer(frame);
  gl.deleteTexture(tex);
  renderer.resetState();
  return works ? { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat } : wide;
}
