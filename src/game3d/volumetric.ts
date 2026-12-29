/**
 * Volumetric light. Lighthouse beams are marched through noisy mist against the
 * real scene depth, so hills and jets cut into them, and the sun throws shafts past
 * whatever blocks it.
 */
import * as THREE from "three";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass.js";
import { detail } from "./detail";

export const MAX_BEAMS = 6;
export const MAX_FIRES = detail.phone ? 4 : 8;

const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const RAY = `
varying vec2 vUv; uniform sampler2D tDepth; uniform mat4 uInvProj, uCam; uniform vec3 uSun;
vec4 ray(vec2 uv, out float z){
  z = texture2D(tDepth, uv).x;
  vec4 v = uInvProj * vec4(uv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0);
  vec3 p = v.xyz / v.w; float d = length(p);
  return vec4(normalize(mat3(uCam) * p), d);
}`;

/** Flames as a body of hot gas: marched through a rising field of noise, glowing by their heat, with soot above that hides what is behind. */
const FIRE = `
uniform vec4 uF[${MAX_FIRES}], uFk[${MAX_FIRES}]; uniform int uFn;
float gas(vec3 p){
  float i = floor(p.y), f = p.y - i; f = f * f * (3.0 - 2.0 * f);
  vec2 a = textureLod(uNoise, p.xz * 0.12 + i * vec2(0.373, 0.171), 0.0).ba, b = textureLod(uNoise, p.xz * 0.12 + (i + 1.0) * vec2(0.373, 0.171), 0.0).ba;
  return dot(mix(a, b, f), vec2(0.62, 0.38));
}
vec4 burn(vec3 ro, vec3 rd, float far, float jit){
  vec3 sum = vec3(0.0); float T = 1.0;
  for (int i = 0; i < ${MAX_FIRES}; i++) {
    if (i >= uFn) break;
    float s = uF[i].w, k = uFk[i].x; vec3 R = vec3(1.25, 2.15, 1.25) * s, o = (ro - uF[i].xyz - vec3(0.0, 1.75 * s, 0.0)) / R, d = rd / R;
    float a = dot(d, d), b = dot(o, d), c = dot(o, o) - 1.0, h = b * b - a * c; if (h <= 0.0) continue;
    h = sqrt(h); float t0 = max((-b - h) / a, 0.0), t1 = min((-b + h) / a, far); if (t1 <= t0) continue;
    float dt = (t1 - t0) / ${detail.phone ? "7.0" : "15.0"};
    for (int j = 0; j < ${detail.phone ? 7 : 15}; j++) {
      vec3 q = (ro + rd * (t0 + (float(j) + jit) * dt) - uF[i].xyz) / s; float y = q.y;
      vec2 mid = q.xz - uFk[i].zw * y * y * 0.16;
      float n = gas(vec3(mid.x * 2.1, y * 1.15 - uTime * 2.3 + uFk[i].y, mid.y * 2.1) + uFk[i].y) * 0.62 + gas(vec3(mid.x * 4.7, y * 2.5 - uTime * 4.6, mid.y * 4.7) + uFk[i].y * 1.7) * 0.38;
      float w = 0.72 * smoothstep(-0.2, 0.35, y) * (1.0 - 0.13 * y), r = length(mid) / max(w, 0.05);
      float body = (1.0 - r) * 1.25 + (n - 0.5) * 3.1;
      float hot = clamp(body - y * mix(1.1, 0.44, k), 0.0, 1.0) * smoothstep(-0.15, 0.05, y);
      float soot = clamp(body * 0.8 - 0.1, 0.0, 1.0) * smoothstep(0.7, 1.7, y) * smoothstep(3.8, 2.4, y);
      vec3 e = vec3(1.0, 0.2, 0.025) * hot * 2.6 + vec3(1.0, 0.56, 0.16) * hot * hot * 7.0 + vec3(1.0, 0.86, 0.6) * hot * hot * hot * hot * 9.0;
      e += (uLight * 0.035 + vec3(0.5, 0.12, 0.02) * smoothstep(2.4, 0.9, y) * 0.2) * soot;
      float thick = (hot * 2.7 + soot * 1.9) * k, step_ = 1.0 - exp(-thick * dt / s);
      sum += T * e / max(hot * 2.7 + soot * 1.9, 0.6) * 2.2 * step_; T *= 1.0 - step_;
      if (T < 0.02) break;
    }
  }
  return vec4(sum, T);
}`;

export class VolumetricPass extends Pass {
  private readonly half = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
  private readonly march: THREE.ShaderMaterial;
  private readonly mix: THREE.ShaderMaterial;
  private readonly quad: FullScreenQuad;
  private readonly s = new THREE.Vector4();
  public readonly beamPos = Array.from({ length: MAX_BEAMS }, () => new THREE.Vector3());
  public readonly beamDir = Array.from({ length: MAX_BEAMS }, () => new THREE.Vector3(0, 0, -1));
  public beams = 0;
  /** Burning wrecks: foot and size, then strength, seed and which way the wind bends them. */
  public readonly firePos = Array.from({ length: MAX_FIRES }, () => new THREE.Vector4());
  public readonly fireHow = Array.from({ length: MAX_FIRES }, () => new THREE.Vector4());
  public fires = 0;
  /** This frame's clouds: they hide the sun from the shafts. */
  public clouds: THREE.Texture | null = null;
  private readonly blastAt = new THREE.Vector3();
  private blastK = 0;
  /** How far away everything in the last picture is. */
  public depth: THREE.Texture | null = null;

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    shared: Record<string, THREE.IUniform>,
  ) {
    super();
    // Phones add the light in the last pass of the frame, which saves a pass over the whole picture.
    this.needsSwap = !detail.phone;
    const common = {
      tDepth: { value: null }, uInvProj: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Matrix4() },
      uSun: shared.uSun, uGlow: shared.uGlow, uHorizon: shared.uHorizon, uNoise: shared.uNoise, uTime: shared.uTime, uLamps: shared.uLamps, uFog: shared.uFog, uLight: shared.uLight,
    };
    this.march = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, vertexShader: VERT,
      uniforms: { ...common, uP: { value: this.beamPos }, uD: { value: this.beamDir }, uN: { value: 0 }, uSunUv: { value: new THREE.Vector3() }, tCloud: { value: null }, uBlast: { value: new THREE.Vector4() }, uBlastC: { value: new THREE.Color() }, uAspect: { value: 1 }, uF: { value: this.firePos }, uFk: { value: this.fireHow }, uFn: { value: 0 } },
      fragmentShader: `${RAY}
        uniform sampler2D uNoise, tCloud; uniform vec4 uBlast; uniform vec3 uBlastC; uniform float uAspect; uniform float uTime, uLamps, uFog; uniform vec3 uP[${MAX_BEAMS}], uD[${MAX_BEAMS}], uSunUv, uGlow, uLight; uniform int uN; ${FIRE}
        void main(){
          float z; vec4 r = ray(vUv, z); vec3 ro = uCam[3].xyz, rd = r.xyz;
          float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          float sum = 0.0;
          for (int i = 0; i < ${MAX_BEAMS}; i++) {
            if (i >= uN) break;
            /* March only the stretch of the ray that passes near the beam's axis. */
            vec3 w = ro - uP[i], D = uD[i];
            float b = dot(rd, D), k = max(1.0 - b * b, 0.0004), d = dot(rd, w), e = dot(D, w);
            float tc = (b * e - d) / k, sc = clamp((e - b * d) / k, 0.0, 1500.0);
            float R = 3.0 + sc * 0.055;
            float gap = length(w + rd * tc - D * sc);
            if (gap > R * 7.0 + 60.0) continue;
            float span = min(1500.0, 3.2 * R / sqrt(k));
            float a0 = max(tc - span, 0.0), a1 = min(tc + span, r.w);
            if (a1 <= a0) continue;
            float dt = (a1 - a0) / ${detail.beamSteps}.0, acc = 0.0;
            for (int j = 0; j < ${detail.beamSteps}; j++) {
              vec3 q = w + rd * (a0 + (float(j) + jit) * dt);
              float s = dot(q, D); if (s < 0.0) continue;
              float rr = 2.6 + s * 0.05, rad = length(q - D * s) / rr;
              vec3 wp = q + uP[i];
              float mist = 0.35 + 1.3 * texture2D(uNoise, wp.xz / 330.0 + vec2(wp.y / 210.0, uTime * 0.012)).b * texture2D(uNoise, wp.zx / 97.0 + uTime * 0.02).b * 2.0;
              acc += exp(-rad * rad * 2.2) * mist * exp(-s / 520.0) / rr;
            }
            /* Mist scatters light forwards: a beam swinging at you flares. */
            float toward = max(-b, 0.0);
            sum += acc * dt * (0.13 + 0.5 * pow(toward, 10.0));
          }
          vec3 c = vec3(1.0, 0.8, 0.5) * min(sum * 0.62, 5.0) * uLamps;
          /* Sun shafts: walk towards the sun and count open sky. */
          if (uSunUv.z > 0.0) {
            vec2 st = (uSunUv.xy - vUv) / ${detail.shaftSteps}.0; vec2 p = vUv + st * jit; float open = 0.0, wgt = 1.0, tot = 0.0;
            for (int i = 0; i < ${detail.shaftSteps}; i++) {
              vec2 q = clamp(p, 0.001, 0.999);
              open += step(0.99999, texture2D(tDepth, q).x) * (1.0 - 0.94 * texture2D(tCloud, q).a) * wgt; tot += wgt; wgt *= 0.93; p += st;
            }
            open /= tot;
            float s = max(dot(rd, uSun), 0.0);
            c += (uGlow * 0.6 + uLight * 0.08) * open * (pow(s, 6.0) * 0.045 + pow(s, 22.0) * 0.1 + pow(s, 90.0) * 0.17) * uSunUv.z;
          }
          /* A blast lights the smoke and air around it: rays fan out past everything standing in front. */
          if (uBlast.w > 0.01) {
            vec2 to = uBlast.xy - vUv; vec2 st = to / ${detail.blastSteps}.0; vec2 p = vUv + st * jit; float open = 0.0;
            for (int i = 0; i < ${detail.blastSteps}; i++) { open += step(uBlast.z, texture2D(tDepth, clamp(p, 0.001, 0.999)).x); p += st; }
            to.x *= uAspect; float d = length(to), a = atan(to.y, to.x) / 6.28318;
            float fan = textureLod(uNoise, vec2(a * 3.0, uBlast.w * 0.05), 1.0).b * 0.6 + textureLod(uNoise, vec2(a * 9.0, 0.4), 1.0).a * 0.4;
            c += uBlastC * (open / ${detail.blastSteps}.0) * uBlast.w * (exp(-d * 9.0) * 0.5 + exp(-d * 3.6) * smoothstep(0.42, 0.72, fan) * 0.75);
          }
          float T = 1.0;
          if (uFn > 0) { vec4 f = burn(ro, rd, r.w, jit); c = c * f.a + f.rgb; T = f.a; }
          gl_FragColor = vec4(min(max(c, vec3(0.0)), vec3(30.0)), T);
        }`,
    });
    this.mix = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, vertexShader: VERT,
      uniforms: { ...common, tDiffuse: { value: null }, tVol: { value: this.half.texture }, uPx: { value: new THREE.Vector2() }, tDeck: { value: null }, uDeck: { value: new THREE.Vector4() }, uHeat: { value: new THREE.Vector4() }, uAspect: { value: 1 } },
      fragmentShader: `${RAY}
        uniform sampler2D tDiffuse, tVol, uNoise; uniform vec2 uPx; uniform vec3 uHorizon, uGlow; uniform float uFog, uTime; uniform sampler2D tDeck; uniform vec4 uDeck, uHeat; uniform float uAspect;
        void main(){
          vec2 at = vUv;
          /* Hot air bends the light: what stands behind and above a fire swims. */
          if (uHeat.w > 0.0) {
            vec2 h = (vUv - uHeat.xy) * vec2(uAspect, 1.0) / uHeat.z; float m = exp(-h.x * h.x * 2.2) * smoothstep(-0.5, 0.4, h.y) * smoothstep(3.2, 0.6, h.y) * uHeat.w;
            if (m > 0.01) at += (texture2D(uNoise, vec2(h.x * 0.17, h.y * 0.13 - uTime * 0.35)).ba - 0.5) * m * uHeat.z * 0.11;
          }
          vec3 c = texture2D(tDiffuse, at).rgb; float z;
          /* One broken pixel would spread through the bloom as a black box. */
          c = min(max(c, vec3(0.0)), vec3(400.0)); vec4 r = ray(vUv, z);
          vec4 v = vec4(0.0);
          for (int i = 0; i < 4; i++) v += texture2D(tVol, vUv + vec2(i < 2 ? -0.75 : 0.75, (i == 0 || i == 2) ? -0.75 : 0.75) * uPx);
          v *= 0.25; c = min(max(c * v.a + v.rgb, vec3(0.0)), vec3(400.0));
          /* The missile menu is laid over the air but under the bloom, so its flames glow like the real ones. */
          vec2 k = (vUv - uDeck.xy) / max(uDeck.zw, vec2(1e-4));
          if (uDeck.z > 0.0 && k.x > 0.0 && k.y > 0.0 && k.x < 1.0 && k.y < 1.0) { vec4 m = texture2D(tDeck, k); c = m.rgb + c * (1.0 - m.a); }
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.quad = new FullScreenQuad(this.march);
  }

  /** The light alone, as a small picture. */
  public get light(): THREE.Texture {
    return this.half.texture;
  }

  /** Shows the missile menu's picture. */
  public lay(u: { tDeck: THREE.IUniform; uDeck: THREE.IUniform }): void {
    Object.assign(this.mix.uniforms, u);
  }

  /** Lights up the air around an explosion for a moment. */
  public flash(at: THREE.Vector3, color: THREE.ColorRepresentation, power: number): void {
    if (power < this.blastK) return;
    this.blastAt.copy(at);
    this.blastK = power;
    (this.march.uniforms.uBlastC.value as THREE.Color).set(color);
  }

  public override setSize(w: number, h: number): void {
    this.half.setSize(Math.max(2, Math.round(w * detail.light)), Math.max(2, Math.round(h * detail.light)));
    (this.mix.uniforms.uPx.value as THREE.Vector2).set(1 / detail.light / w, 1 / detail.light / h);
  }

  public override render(renderer: THREE.WebGLRenderer, write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget, dt = 1 / 60): void {
    const cam = this.camera;
    this.depth = read.depthTexture;
    const sun = this.march.uniforms.uSun.value as THREE.Vector3;
    for (const m of detail.phone ? [this.march] : [this.march, this.mix]) {
      m.uniforms.tDepth.value = read.depthTexture;
      (m.uniforms.uInvProj.value as THREE.Matrix4).copy(cam.projectionMatrixInverse);
      (m.uniforms.uCam.value as THREE.Matrix4).copy(cam.matrixWorld);
    }
    this.march.uniforms.uN.value = this.beams;
    this.march.uniforms.uFn.value = this.fires;
    this.shimmer();
    this.s.set(sun.x, sun.y, sun.z, 0).applyMatrix4(cam.matrixWorldInverse).applyMatrix4(cam.projectionMatrix);
    (this.march.uniforms.uSunUv.value as THREE.Vector3).set(
      // Near the edge of view the sun's screen position runs off to infinity, so it is held and faded.
      Math.max(-3, Math.min(4, (this.s.x / Math.max(this.s.w, 0.02)) * 0.5 + 0.5)),
      Math.max(-3, Math.min(4, (this.s.y / Math.max(this.s.w, 0.02)) * 0.5 + 0.5)),
      Math.max(0, Math.min(1, this.s.w * 4 - 0.1)),
    );
    this.blastK = this.blastK > 0.01 ? this.blastK * Math.exp(-dt * 3.4) : 0;
    this.s.set(this.blastAt.x, this.blastAt.y, this.blastAt.z, 1).applyMatrix4(cam.matrixWorldInverse).applyMatrix4(cam.projectionMatrix);
    const w = this.s.w;
    const far = Math.max(w, 1);
    const [bx, by] = [(this.s.x / far) * 0.5 + 0.5, (this.s.y / far) * 0.5 + 0.5];
    const seen = w > 1 && Math.abs(bx - 0.5) < 1.2 && Math.abs(by - 0.5) < 1.2;
    // Smaller with distance, and the depth is taken a little in front so the wreck doesn't hide its own light.
    const near = Math.max(1, w - 30);
    const [n0, f0] = [cam.near, cam.far];
    (this.march.uniforms.uBlast.value as THREE.Vector4).set(bx, by, (f0 / (f0 - n0)) * (1 - n0 / near), seen ? this.blastK * Math.min(1, 420 / far) : 0);
    this.march.uniforms.uAspect.value = cam.aspect;
    this.march.uniforms.tCloud.value = this.clouds;
    this.quad.material = this.march;
    renderer.setRenderTarget(this.half);
    this.quad.render(renderer);
    if (detail.phone) return;
    this.quad.material = this.mix;
    this.mix.uniforms.tDiffuse.value = read.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : write);
    this.quad.render(renderer);
  }

  /** Hot air over the fire nearest to the eye. */
  private shimmer(): void {
    const heat = this.mix.uniforms.uHeat.value as THREE.Vector4;
    heat.w = 0;
    if (detail.phone || this.fires === 0) return;
    const f = this.firePos[0];
    this.s.set(f.x, f.y + f.w * 1.8, f.z, 1).applyMatrix4(this.camera.matrixWorldInverse).applyMatrix4(this.camera.projectionMatrix);
    if (this.s.w < 2 || this.s.w > 90) return;
    this.mix.uniforms.uAspect.value = this.camera.aspect;
    heat.set((this.s.x / this.s.w) * 0.5 + 0.5, (this.s.y / this.s.w) * 0.5 + 0.5, (f.w * this.camera.projectionMatrix.elements[5]) / this.s.w, this.fireHow[0].x * Math.min(1, 40 / this.s.w));
  }

  public override dispose(): void {
    this.half.dispose();
    this.march.dispose();
    this.mix.dispose();
    this.quad.dispose();
  }
}
