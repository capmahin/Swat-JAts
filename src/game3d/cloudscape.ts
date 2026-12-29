/**
 * Volumetric clouds: a real layer of vapour that every ray of the view is
 * marched through. You can climb into it, fly through it and look down on it.
 * It is drawn small, with new sample points every frame that build on the
 * frames before, then laid into the scene at its true distance.
 */
import * as THREE from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { made } from "./ahead";
import { AIR, AIR_FN } from "./atmosphere";
import { detail } from "./detail";
import { hash2 } from "./textures";

const N = 64;

/** R: billowing cloud shape. G: fine curls that fray the edges. Seamless in all directions. */
export function vapour(): THREE.Data3DTexture {
  /** 1 at the points of a jittered grid, falling to 0 between them. */
  const billows = (f: number, seed: number): Float32Array => {
    const p = new Float32Array(f * f * f * 3).map((_, i) => hash2(i, f, seed));
    const out = new Float32Array(N * N * N);
    for (let z = 0; z < N; z += 1) {
      for (let y = 0; y < N; y += 1) {
        for (let x = 0; x < N; x += 1) {
          const [u, v, w] = [(x / N) * f, (y / N) * f, (z / N) * f];
          const [cx, cy, cz] = [Math.floor(u), Math.floor(v), Math.floor(w)];
          let best = 9;
          for (let k = cz - 1; k <= cz + 1; k += 1) {
            const kk = ((k + f) % f) * f;
            for (let j = cy - 1; j <= cy + 1; j += 1) {
              const jj = (kk + ((j + f) % f)) * f;
              for (let i = cx - 1; i <= cx + 1; i += 1) {
                const q = (jj + ((i + f) % f)) * 3;
                const dx = i + p[q] - u;
                const dy = j + p[q + 1] - v;
                const dz = k + p[q + 2] - w;
                const d = dx * dx + dy * dy + dz * dz;
                if (d < best) best = d;
              }
            }
          }
          out[(z * N + y) * N + x] = Math.max(0, 1 - Math.sqrt(best));
        }
      }
    }
    return out;
  };
  const [a, b, c, d] = [billows(4, 501), billows(8, 502), billows(15, 503), billows(25, 504)];
  const data = new Uint8Array(N * N * N * 2);
  for (let i = 0; i < a.length; i += 1) {
    data[i * 2] = Math.min(255, (a[i] * 0.58 + b[i] * 0.28 + c[i] * 0.14) * 300);
    data[i * 2 + 1] = Math.min(255, (c[i] * 0.6 + d[i] * 0.4) * 300);
  }
  const t = new THREE.Data3DTexture(data, N, N, N);
  t.format = THREE.RGFormat;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

/** How cloudy it is over a point of the map, 0 to 1. Also used for the shadows on land and sea. */
export const COVER_FN = `
float coverAt(vec2 p){
  float n = textureLod(uNoise, (p + uTime * vec2(9.0, 4.0)) / 9500.0, 0.0).b * 0.72 + textureLod(uNoise, p.yx / 2900.0, 0.0).b * 0.28;
  float lo = mix(0.7, 0.24, uCover);
  return smoothstep(lo, lo + 0.2, n);
}`;

/** Sunlight left under the clouds, at a point near the ground. */
export const SHADE_FN = `
uniform float uCover, uCloudY;
${COVER_FN}
float cloudShade(vec3 p){
  return 1.0 - 0.72 * coverAt(p.xz + uSun.xz / max(uSun.y, 0.12) * (uCloudY + 150.0 - p.y)) * (1.0 - smoothstep(0.85, 1.0, uCover) * 0.7);
}`;

const MARCH = `
precision highp float; precision highp sampler3D;
in vec2 vUv; layout(location = 0) out vec4 oColor; layout(location = 1) out vec4 oDist;
uniform sampler3D tVol; uniform sampler2D uNoise, tOld, tOldDist; uniform mat4 uInvP, uCam, uPrev;
uniform vec3 uSun, uLight, uZenith, uHorizon; uniform float uTime, uCover, uCloudY, uKeep, uFrame, uFlash;
#define THICK 460.0
/* A full-screen pass has its own camera; the real one is handed in. */
#define cameraPosition uCam[3].xyz
${AIR_FN}
${COVER_FN}
float density(vec3 p, float fine){
  float h = (p.y - uCloudY) / THICK;
  if (h <= 0.0 || h >= 1.0) return 0.0;
  float c = coverAt(p.xz);
  if (c <= 0.01) return 0.0;
  /* Flat, soft underside; the denser the cloud, the higher it towers. */
  float prof = smoothstep(0.0, 0.09, h) * (1.0 - smoothstep(0.25 + 0.5 * c, 0.4 + 0.6 * c, h));
  vec3 q = p + vec3(uTime * 9.0, 0.0, uTime * 4.0);
  float s = textureLod(tVol, q / vec3(1150.0, 800.0, 1150.0), 0.0).r;
  float d = s * prof - (1.0 - c * 0.72);
  if (d <= 0.0) return 0.0;
  if (fine > 0.0) d -= (1.0 - textureLod(tVol, q / 260.0 + vec3(0.0, uTime * -0.006, 0.0), 0.0).g) * 0.24 * fine * (1.0 - min(d * 1.6, 0.8));
  return clamp(d * 3.2, 0.0, 1.0);
}
/* Empty air is crossed faster, but only nearby: far away uneven steps would show as stripes. */
float stride(float t){ return 1.5 - 0.5 * smoothstep(800.0, 2500.0, t); }
float lobe(float c, float g){ return (1.0 - g * g) / pow(max(1.0 + g * g - 2.0 * g * c, 0.001), 1.5); }
void main(){
  vec4 v = uInvP * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
  vec3 ro = uCam[3].xyz, rd = normalize(mat3(uCam) * (v.xyz / v.w));
  float inv = 1.0 / (abs(rd.y) < 0.0004 ? 0.0004 : rd.y);
  float a = (uCloudY - ro.y) * inv, b = (uCloudY + THICK - ro.y) * inv;
  float t = max(min(a, b), 0.0), t1 = min(max(a, b), 11000.0);
  vec3 sum = vec3(0.0); float see = 1.0, far = 0.0, wgt = 0.0;
  if (t < t1) {
    float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uFrame * 0.61803399);
    float c = dot(rd, uSun);
    float phase = mix(lobe(c, 0.72), lobe(c, -0.12), 0.62);
    vec3 sunC = uLight * min(phase, 4.0) * 0.62;
    float ds = 14.0 + t * 0.03; t += ds * jit * stride(t);
    for (int i = 0; i < STEPS; i++) {
      if (t > t1 || see < 0.02) break;
      vec3 p = ro + rd * t;
      ds = 14.0 + t * 0.034;
      float d = density(p, 1.0 - smoothstep(2500.0, 5000.0, t));
      if (d > 0.002) {
        float od = (density(p + uSun * 22.0, 1.0) * 40.0 + density(p + uSun * 70.0, 0.0) * 65.0 + density(p + uSun * 160.0, 0.0) * 120.0 + density(p + uSun * 330.0, 0.0) * 170.0) * 0.026;
        /* Direct sun, plus light that wandered through the cloud and lost its direction. */
        vec3 l = sunC * (exp(-od) + 0.3 * exp(-od * 0.28)) * (1.0 - 0.55 * exp(-d * 7.0));
        float h = (p.y - uCloudY) / THICK;
        l += mix(uHorizon * 0.55, uZenith * 0.9 + uHorizon * 0.35, h) * (0.45 + 0.55 * h) + uFlash * vec3(0.5, 0.6, 0.8) * 0.7;
        float k = see * (1.0 - exp(-d * ds * 0.026));
        sum += l * k; far += t * k; wgt += k; see -= k;
      } else ds *= stride(t);
      t += ds;
    }
  }
  float al = 1.0 - see; far = wgt > 0.0001 ? far / wgt : 6000.0;
  al *= 1.0 - smoothstep(7500.0, 10500.0, far);
  sum *= al / max(1.0 - see, 0.0001);
  if (al > 0.001) { vec3 w = rd * far; vec3 T = exp(-airDepth(w) * vec3(0.8, 1.0, 1.25)); sum = sum * T + airColor(rd) * (1.0 - T) * al; }
  vec4 now = vec4(clamp(sum, 0.0, 60.0), al); float dist = far;
  /* Look up where this bit of cloud was a moment ago and build on it. */
  vec4 q = uPrev * vec4(ro + rd * far, 1.0); vec2 uv = q.xy / max(q.w, 0.001) * 0.5 + 0.5;
  if (uKeep > 0.0 && q.w > 0.0 && all(greaterThan(uv, vec2(0.0))) && all(lessThan(uv, vec2(1.0)))) {
    vec4 old = texture(tOld, uv);
    float keep = uKeep * (1.0 - 0.5 * smoothstep(0.25, 0.8, abs(old.a - al)));
    now = mix(now, old, keep); dist = mix(dist, texture(tOldDist, uv).r, keep);
  }
  oColor = now; oDist = vec4(dist, 0.0, 0.0, 1.0);
}`;

export class Cloudscape {
  /** Lays the finished clouds into the scene, hidden correctly by hills and jets in front of them. */
  public readonly layer: THREE.Mesh;
  private readonly sheets = [0, 1].map(() => new THREE.WebGLRenderTarget(4, 4, { count: 2, type: THREE.HalfFloatType, depthBuffer: false }));
  private readonly vol = made("clouds");
  private readonly march: THREE.ShaderMaterial;
  private readonly quad: FullScreenQuad;
  private readonly prev = new THREE.Matrix4();
  private readonly eye = new THREE.Vector3();
  private frame = 0;
  private fresh = true;

  constructor(shared: Record<string, THREE.IUniform>, steps: number) {
    this.march = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, defines: { STEPS: steps },
      uniforms: { ...shared, ...AIR, tVol: { value: this.vol }, tOld: { value: null }, tOldDist: { value: null }, uInvP: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Matrix4() }, uPrev: { value: this.prev }, uKeep: { value: 0 }, uFrame: { value: 0 } },
      vertexShader: "out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: MARCH,
    });
    this.quad = new FullScreenQuad(this.march);
    this.layer = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: { tColor: { value: null }, tDist: { value: null }, uBack: { value: new THREE.Matrix4() } }, transparent: true, depthWrite: false,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        vertexShader: "varying vec2 vUv; varying vec4 vP; void main(){ vUv = uv; vP = vec4(projectionMatrix[0][0], projectionMatrix[1][1], projectionMatrix[2][2], projectionMatrix[3][2]); gl_Position = vec4(position.xy, 0.0, 1.0); }",
        fragmentShader: detail.phone ? `varying vec2 vUv; varying vec4 vP; uniform sampler2D tColor, tDist; uniform mat4 uBack;
          void main(){
            /* The clouds are drawn every second frame. In between, each bit is looked up where it was in that picture. */
            vec2 ndc = vUv * 2.0 - 1.0, q = ndc / vP.xy;
            float z = -max(texture2D(tDist, vUv).r, 90.0) / sqrt(1.0 + dot(q, q)), deep = (vP.z * z + vP.w) / -z;
            vec4 was = uBack * vec4(ndc, deep, 1.0); vec2 uv = clamp(was.xy / was.w * 0.5 + 0.5, 0.0, 1.0), px = 0.6 / vec2(textureSize(tColor, 0));
            vec4 c = (texture2D(tColor, uv + px * vec2(1.0, 0.5)) + texture2D(tColor, uv - px * vec2(1.0, 0.5))) * 0.5; if (c.a < 0.004) discard;
            gl_FragDepth = clamp(deep * 0.5 + 0.5, 0.0, 1.0);
            gl_FragColor = c;
          }` : `varying vec2 vUv; varying vec4 vP; uniform sampler2D tColor, tDist;
          void main(){
            /* Four soft samples hide the steps of the march and the small size of this sheet. */
            vec2 px = 0.75 / vec2(textureSize(tColor, 0));
            vec4 c = (texture2D(tColor, vUv + px * vec2(1.0, 0.35)) + texture2D(tColor, vUv + px * vec2(-0.35, 1.0)) + texture2D(tColor, vUv - px * vec2(1.0, 0.35)) + texture2D(tColor, vUv + px * vec2(0.35, -1.0))) * 0.25; if (c.a < 0.004) discard;
            /* The jet itself always stays in front of the mist. */
            float d = max(texture2D(tDist, vUv).r, 90.0);
            vec2 q = (vUv * 2.0 - 1.0) / vP.xy; float z = -d / sqrt(1.0 + dot(q, q));
            gl_FragDepth = clamp((vP.z * z + vP.w) / -z * 0.5 + 0.5, 0.0, 1.0);
            gl_FragColor = c;
          }`,
      }),
    );
    this.layer.frustumCulled = false;
    this.layer.renderOrder = 4;
  }

  public setSize(w: number, h: number): void {
    for (const s of this.sheets) s.setSize(Math.max(4, Math.round(w)), Math.max(4, Math.round(h)));
    this.fresh = true;
  }

  /** With `rest` the last picture stays for another frame and only follows the camera. */
  public render(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, rest = false): void {
    const u = this.march.uniforms;
    const back = (this.layer.material as THREE.ShaderMaterial).uniforms.uBack.value as THREE.Matrix4;
    if (rest && !this.fresh && this.eye.distanceTo(camera.position) < 60) {
      back.multiplyMatrices(this.prev, camera.matrixWorld).multiply(camera.projectionMatrixInverse);
      return;
    }
    back.identity();
    const [now, old] = this.frame % 2 ? this.sheets : [this.sheets[1], this.sheets[0]];
    this.frame += 1;
    // After a cut the last picture is worthless.
    if (this.eye.distanceTo(camera.position) > 60) this.fresh = true;
    this.eye.copy(camera.position);
    u.tOld.value = old.textures[0];
    u.tOldDist.value = old.textures[1];
    u.uKeep.value = this.fresh ? 0 : detail.phone ? 0.8 : 0.88;
    u.uFrame.value = this.frame % 64;
    (u.uInvP.value as THREE.Matrix4).copy(camera.projectionMatrixInverse);
    (u.uCam.value as THREE.Matrix4).copy(camera.matrixWorld);
    const target = renderer.getRenderTarget();
    renderer.setRenderTarget(now);
    this.quad.render(renderer);
    renderer.setRenderTarget(target);
    this.prev.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.fresh = false;
    const m = (this.layer.material as THREE.ShaderMaterial).uniforms;
    m.tColor.value = now.textures[0];
    m.tDist.value = now.textures[1];
  }

  /** The clouds of this frame, for light that has to pass them. */
  public get picture(): THREE.Texture {
    return (this.layer.material as THREE.ShaderMaterial).uniforms.tColor.value;
  }

  public dispose(): void {
    for (const s of this.sheets) s.dispose();
    this.vol.dispose();
    this.march.dispose();
    this.quad.dispose();
    this.layer.geometry.dispose();
    (this.layer.material as THREE.Material).dispose();
  }
}
