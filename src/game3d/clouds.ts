/**
 * Cumulus clouds. A few real cloud volumes are ray-marched once into a picture
 * atlas that keeps the light from the right, the left and above apart. In
 * flight each cloud is one textured card, lit from wherever the sun stands.
 */
import * as THREE from "three";
import { hash2 } from "./textures";

const COLS = 2;
const ROWS = 4;
const KINDS = COLS * ROWS;
const COUNT = 64;
/** Clouds repeat in a square this wide, centred on the camera. */
const SPAN = 13000;

/** Small block of random values; the shader stacks it into cloud detail. */
function noiseBlock(): THREE.Data3DTexture {
  const n = 32;
  const d = new Uint8Array(n * n * n);
  for (let i = 0; i < d.length; i += 1) d[i] = hash2(i, i >> 9, 401) * 255;
  const t = new THREE.Data3DTexture(d, n, n, n);
  t.format = THREE.RedFormat;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

const BAKE = `
precision highp sampler3D;
varying vec2 vUv; uniform sampler3D tN; uniform vec4 uBall[9]; uniform float uSeed;
float noise(vec3 p){ return texture(tN, p / 32.0).r; }
float bumps(vec3 p){
  /* Folded noise gives the cauliflower heads; plain noise frays the edge. */
  p += uSeed * 7.3;
  float a = 1.0 - abs(noise(p * 4.3) * 2.0 - 1.0), b = 1.0 - abs(noise(p * 10.0 + 5.0) * 2.0 - 1.0), c = noise(p * 24.0 + 9.0), d = noise(p * 55.0 + 3.0);
  return a * 0.4 + b * 0.28 + c * 0.19 + d * 0.13;
}
float density(vec3 p){
  float s = 0.0;
  for (int i = 0; i < 9; i++) { vec3 q = (p - uBall[i].xyz) / uBall[i].w; s += exp(-dot(q, q) * 1.9); }
  float shape = s - 0.42;
  if (shape < -0.25) return 0.0;
  float floorY = smoothstep(0.03, 0.2, p.y + (noise(p * 12.0 + uSeed) - 0.5) * 0.12) * smoothstep(1.0, 0.86, abs(p.x));
  return clamp((shape * 0.8 + (bumps(p) - 0.66) * 2.1) * 2.6, 0.0, 1.0) * floorY;
}
float light(vec3 p, vec3 d){
  float s = 0.0, t = 0.02;
  for (int i = 0; i < 6; i++) { s += density(p + d * t) * (0.02 + t * 0.4); t += 0.018 + t * 0.42; }
  /* Light bounces many times inside a cloud, so the dark side never turns black. */
  return exp(-s * 20.0) * 0.8 + exp(-s * 4.5) * 0.2;
}
void main(){
  vec3 p = vec3(vUv.x * 2.0 - 1.0, vUv.y, 0.62);
  float see = 1.0; vec3 lit = vec3(0.0);
  for (int i = 0; i < 56; i++) {
    float d = density(p);
    if (d > 0.01) {
      float a = 1.0 - exp(-d * 0.42);
      vec3 l = vec3(light(p, normalize(vec3(1.0, 0.25, 0.35))), light(p, normalize(vec3(-1.0, 0.25, 0.35))), light(p, normalize(vec3(0.0, 1.0, 0.25))));
      lit += l * a * see; see *= 1.0 - a;
      if (see < 0.01) break;
    }
    p.z -= 0.022;
  }
  float a = 1.0 - see;
  gl_FragColor = vec4(lit / max(a, 0.001), a * a * (3.0 - 2.0 * a) * 0.5 + a * 0.5);
}`;

export class Clouds {
  public readonly mesh: THREE.Mesh;
  private readonly atlas = new THREE.WebGLRenderTarget(512, 512, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false });
  private readonly place = new Float32Array(COUNT * 4);
  private readonly kind = new Float32Array(COUNT * 2);
  private readonly aPlace: THREE.InstancedBufferAttribute;
  private readonly aKind: THREE.InstancedBufferAttribute;
  private readonly list = Array.from({ length: COUNT }, (_, i) => ({
    x: hash2(i, 0, 9) * SPAN, z: hash2(i, 2, 9) * SPAN, y: 640 + hash2(i, 1, 9) * 420, size: 560 + hash2(i, 3, 9) ** 2 * 1500, kind: i % KINDS, flip: hash2(i, 5, 9) < 0.5 ? -1 : 1, rank: hash2(i, 6, 9), wx: 0, wz: 0, d: 0,
  }));

  constructor(shared: Record<string, THREE.IUniform>, fog: string) {
    const quad = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    const g = new THREE.InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute("position", quad.getAttribute("position"));
    g.setAttribute("uv", quad.getAttribute("uv"));
    g.setAttribute("aPlace", (this.aPlace = new THREE.InstancedBufferAttribute(this.place, 4).setUsage(THREE.DynamicDrawUsage)));
    g.setAttribute("aKind", (this.aKind = new THREE.InstancedBufferAttribute(this.kind, 2).setUsage(THREE.DynamicDrawUsage)));
    g.instanceCount = 0;
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: { ...shared, uAtlas: { value: this.atlas.texture } }, transparent: true, depthWrite: false,
        vertexShader: `attribute vec4 aPlace; attribute vec2 aKind; uniform vec3 uSun; varying vec2 vUv; varying vec3 vSun; varying float vDist, vFade;
          void main(){
            vec3 to = cameraPosition - aPlace.xyz; float d = length(to); vec3 f = to / max(d, 1.0);
            vec3 right = normalize(vec3(f.z, 0.0, -f.x) + vec3(0.0001, 0.0, 0.0));
            vec3 up = normalize(mix(vec3(0.0, 1.0, 0.0), cross(f, right), 0.45));
            vec3 w = aPlace.xyz + right * position.x * aPlace.w * 1.3 + up * position.y * aPlace.w * 0.65;
            float side = sign(aKind.y);
            vec2 q = vec2(side > 0.0 ? uv.x : 1.0 - uv.x, uv.y);
            vUv = (vec2(mod(aKind.x, ${COLS}.0), floor(aKind.x / ${COLS}.0)) + q) / vec2(${COLS}.0, ${ROWS}.0);
            vSun = vec3(dot(uSun, right) * side, uSun.y, dot(uSun, f));
            vDist = d;
            /* Straight overhead a card would look flat, and up close it would fill the screen: both melt away. */
            vFade = smoothstep(0.35, 0.95, d / aPlace.w) * (1.0 - smoothstep(0.5, 0.86, abs(f.y))) * (1.0 - smoothstep(${(SPAN * 0.38).toFixed(1)}, ${(SPAN * 0.49).toFixed(1)}, d)) * abs(aKind.y);
            gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
          }`,
        fragmentShader: `uniform sampler2D uAtlas; uniform vec3 uCloud, uShade, uHorizon, uGlow; uniform float uFlash; varying vec2 vUv; varying vec3 vSun; varying float vDist, vFade; ${fog}
          void main(){
            vec4 t = texture2D(uAtlas, vUv);
            /* Thin parts go first, so a cloud dissolves instead of turning to glass. */
            float a = clamp((t.a - (1.0 - vFade)) / max(vFade, 0.05), 0.0, 1.0) * min(1.0, vFade * 3.0);
            if (a < 0.004) discard;
            vec3 s = vSun * vSun;
            float mean = (t.r + t.g + t.b) / 3.0;
            /* Sun behind the cloud: only the thin rim lets it through. */
            float rim = pow(max(1.0 - t.a, 0.0), 0.8) * 1.7 + mean * 0.22;
            float lit = (vSun.x > 0.0 ? t.r : t.g) * s.x + t.b * s.y + (vSun.z > 0.0 ? mean * 1.05 : rim) * s.z;
            vec3 c = uShade * (0.5 + 0.9 * t.b) + uCloud * lit * 1.45 + uFlash * vec3(0.5, 0.6, 0.8);
            float f = fogAmount(vDist * 0.55);
            gl_FragColor = vec4(mix(c, uHorizon, f), a);
          }`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
  }

  /** Marches the cloud volumes into the atlas. Needed once, and again after the graphics card was reset. */
  public bake(renderer: THREE.WebGLRenderer): void {
    const noise = noiseBlock();
    const balls = Array.from({ length: 9 }, () => new THREE.Vector4());
    const mat = new THREE.ShaderMaterial({
      uniforms: { tN: { value: noise }, uBall: { value: balls }, uSeed: { value: 0 } }, depthTest: false, depthWrite: false,
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }", fragmentShader: BAKE,
    });
    const scene = new THREE.Scene();
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    quad.frustumCulled = false;
    scene.add(quad);
    const cam = new THREE.Camera();
    const old = renderer.getRenderTarget();
    const [w, h] = [this.atlas.width / COLS, this.atlas.height / ROWS];
    const texture = this.atlas.texture;
    for (let k = 0; k < KINDS; k += 1) {
      const r = (i: number): number => hash2(k, i, 77);
      // A wide foot, with one or two towers on it.
      balls.forEach((b, i) => {
        if (i < 6) b.set(-0.56 + (i / 5) * 1.12 + (r(i) - 0.5) * 0.1, 0.13 + r(i + 20) * 0.07, (r(i + 40) - 0.5) * 0.28, 0.19 + r(i + 60) * 0.08);
        else b.set((r(i) - 0.5) * 0.62, 0.3 + (i - 6) * 0.1 * (0.5 + r(9)), (r(i + 40) - 0.5) * 0.2, 0.15 + r(i + 60) * 0.1);
      });
      mat.uniforms.uSeed.value = k + 1;
      this.atlas.viewport.set((k % COLS) * w, Math.floor(k / COLS) * h, w, h);
      texture.generateMipmaps = k === KINDS - 1;
      renderer.setRenderTarget(this.atlas);
      const auto = renderer.autoClear;
      renderer.autoClear = k === 0;
      renderer.render(scene, cam);
      renderer.autoClear = auto;
    }
    renderer.setRenderTarget(old);
    this.atlas.viewport.set(0, 0, this.atlas.width, this.atlas.height);
    quad.geometry.dispose();
    mat.dispose();
    noise.dispose();
  }

  /** Moves the clouds with the wind, keeps them around the camera and sorts them far to near. */
  public update(time: number, eye: THREE.Vector3, cover: number): void {
    const half = SPAN / 2;
    const wrap = (v: number): number => ((v % SPAN) + SPAN) % SPAN;
    for (const c of this.list) {
      c.wx = wrap(c.x + time * 5 - eye.x + half) - half + eye.x;
      c.wz = wrap(c.z - eye.z + half) - half + eye.z;
      c.d = (c.wx - eye.x) ** 2 + (c.wz - eye.z) ** 2;
    }
    this.list.sort((a, b) => b.d - a.d);
    let n = 0;
    for (const c of this.list) {
      const show = Math.max(0, Math.min(1, (cover - c.rank) * 8));
      if (show <= 0) continue;
      this.place.set([c.wx, c.y, c.wz, c.size], n * 4);
      this.kind.set([c.kind, c.flip * show], n * 2);
      n += 1;
    }
    (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = n;
    this.aPlace.needsUpdate = this.aKind.needsUpdate = true;
  }

  public dispose(): void {
    this.atlas.dispose();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
