/**
 * Marks on the water. Hulls, fins and falling bodies stamp soft patches of foam into a map seen
 * from above; every patch drifts, spreads and dissolves on its own. The sea reads the map: white
 * where the water is churned, and tilted along the ridges of a bow wave.
 */
import * as THREE from "three";
import { detail } from "./detail";

const MAX = 700;
/** Side of the square of sea the map covers, in metres. */
const SPAN = 520;
const SIZE = detail.phone ? 384 : 768;

/** Foam in x, slope of the ridges in yz. */
export const WAKE_FN = `
uniform sampler2D uWake; uniform vec3 uWakeAt;
vec3 wakeAt(vec2 p){
  if (uWakeAt.z <= 0.0) return vec3(0.0);
  vec2 uv = (p - uWakeAt.xy) / ${SPAN.toFixed(1)} + 0.5; vec2 e = min(uv, 1.0 - uv);
  if (min(e.x, e.y) <= 0.0) return vec3(0.0);
  float rim = smoothstep(0.0, 0.08, min(e.x, e.y)); const float d = 1.6 / ${SIZE.toFixed(1)};
  vec4 m = texture2D(uWake, uv);
  float hx = texture2D(uWake, uv + vec2(d, 0.0)).g - texture2D(uWake, uv - vec2(d, 0.0)).g, hz = texture2D(uWake, uv + vec2(0.0, d)).g - texture2D(uWake, uv - vec2(0.0, d)).g;
  return vec3(min(m.r, 1.0) * rim, vec2(hx, hz) * 1.7 * rim);
}`;

export class Wake {
  private readonly target = new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.HalfFloatType, depthBuffer: false });
  public readonly uniforms = { uWake: { value: this.target.texture }, uWakeAt: { value: new THREE.Vector3() } };
  private readonly at = new Float32Array(MAX * 4);
  private readonly go = new Float32Array(MAX * 4);
  private readonly look = new Float32Array(MAX * 4);
  private readonly attrs: THREE.InstancedBufferAttribute[];
  private readonly scene = new THREE.Scene();
  private readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  private readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly time = { value: 0 };
  private readonly back = new THREE.Color();
  private head = 0;
  private fresh = false;
  /** When the last patch is gone. */
  private until = -1;

  constructor() {
    const quad = new THREE.PlaneGeometry(2, 2);
    const g = new THREE.InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute("position", quad.getAttribute("position"));
    this.at.fill(-1e5);
    this.attrs = [this.at, this.go, this.look].map((d) => new THREE.InstancedBufferAttribute(d, 4).setUsage(THREE.DynamicDrawUsage));
    ["aAt", "aGo", "aLook"].forEach((n, i) => g.setAttribute(n, this.attrs[i]));
    g.instanceCount = MAX;
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: { uTime: this.time, uWakeAt: this.uniforms.uWakeAt }, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
        // aAt: x, z, birth, life. aGo: drift x and z, size at birth, growth. aLook: foam, ridge, length, turn.
        vertexShader: `attribute vec4 aAt, aGo, aLook; uniform float uTime; uniform vec3 uWakeAt; varying vec2 vP, vK;
          void main(){
            float t = uTime - aAt.z, k = 1.0 - t / aAt.w;
            if (k <= 0.0 || t < 0.0) { gl_Position = vec4(3.0, 3.0, 0.0, 1.0); return; }
            float s = aGo.z + aGo.w * sqrt(t); vec2 q = position.xy * vec2(s, s * aLook.z);
            float c = cos(aLook.w), n = sin(aLook.w); q = vec2(q.x * c + q.y * n, -q.x * n + q.y * c);
            vec2 at = aAt.xy + aGo.xy * (1.0 - exp(-0.55 * t)) / 0.55 + q;
            vP = position.xy; vK = vec2(aLook.x * k * smoothstep(0.0, 0.08, t), aLook.y * k * k);
            gl_Position = vec4((at - uWakeAt.xy) / ${(SPAN / 2).toFixed(1)}, 0.0, 1.0);
          }`,
        fragmentShader: `varying vec2 vP, vK; void main(){ float r = dot(vP, vP); if (r > 1.0) discard; float s = (1.0 - r) * (1.0 - r); gl_FragColor = vec4(vK.x * s, vK.y * s, 0.0, 1.0); }`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  /** Leaves a patch of foam. `turn` is the heading its long side points to. */
  public stamp(x: number, z: number, time: number, life: number, size: number, foam: number, o: { vx?: number; vz?: number; grow?: number; ridge?: number; long?: number; turn?: number } = {}): void {
    const i = this.head * 4;
    this.head = (this.head + 1) % MAX;
    this.at.set([x, z, time, life], i);
    this.go.set([o.vx ?? 0, o.vz ?? 0, size, o.grow ?? size * 0.5], i);
    this.look.set([foam, o.ridge ?? 0, o.long ?? 1, o.turn ?? 0], i);
    this.until = Math.max(this.until, time + life);
    this.fresh = true;
  }

  /** A ring of foam racing outwards, where something heavy went in or came out. */
  public ring(x: number, z: number, time: number, size: number): void {
    this.stamp(x, z, time, 5, size * 0.5, 1, { grow: size * 0.5 });
    const n = 14;
    for (let i = 0; i < n; i += 1) {
      const w = (i / n) * Math.PI * 2;
      this.stamp(x + Math.cos(w) * size * 0.4, z + Math.sin(w) * size * 0.4, time, 4.2, size * 0.24, 0.55, { vx: Math.cos(w) * size * 0.7, vz: Math.sin(w) * size * 0.7, ridge: 0.7, grow: size * 0.12 });
    }
  }

  /** Redraws the map around a point. Costs nothing while the sea is unmarked. */
  public render(renderer: THREE.WebGLRenderer, time: number, x: number, z: number, force = false): void {
    const c = this.uniforms.uWakeAt.value;
    if (time > this.until && !force) {
      c.z = 0;
      return;
    }
    // The map moves in whole pixels, or the foam would shimmer.
    const px = SPAN / SIZE;
    c.set(Math.round(x / px) * px, Math.round(z / px) * px, 1);
    this.time.value = time;
    if (this.fresh) for (const a of this.attrs) a.needsUpdate = true;
    this.fresh = false;
    const old = renderer.getRenderTarget();
    const alpha = renderer.getClearAlpha();
    renderer.getClearColor(this.back);
    renderer.setClearColor("#000000", 0);
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(this.scene, this.cam);
    renderer.setRenderTarget(old);
    renderer.setClearColor(this.back, alpha);
  }

  /** Draws the empty map once, so that the first foam finds its shader ready. */
  public warm(renderer: THREE.WebGLRenderer): void {
    this.render(renderer, 0, 0, 0, true);
    this.uniforms.uWakeAt.value.z = 0;
  }

  public clear(): void {
    this.at.fill(-1e5);
    this.until = -1;
    this.fresh = true;
  }

  public dispose(): void {
    this.target.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
