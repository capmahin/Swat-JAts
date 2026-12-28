/** Things that move through air: vortices torn off the wingtips, and wreckage thrown out by a blast. */
import * as THREE from "three";
import { PUFF, type Particles } from "./effects";

const POINTS = 64;
/** Two for the jet, two for each support drone. */
const RIBBONS = 8;
const LIFE = 1.7;

/**
 * Wingtip vortices. Hard turns pull the air at each wingtip into a spinning
 * rope that turns to mist. Every tip leaves a path of points; the shader draws
 * a ribbon along it that always faces the camera, widens and frays with age.
 */
export class Vortices {
  public readonly mesh: THREE.Mesh;
  /** Per point: position and birth, then strength. */
  private readonly path = new Float32Array(RIBBONS * POINTS * 4);
  private readonly power = new Float32Array(RIBBONS * POINTS);
  private readonly count = new Int32Array(RIBBONS);
  private readonly pos = new Float32Array(RIBBONS * POINTS * 2 * 3);
  private readonly dir = new Float32Array(RIBBONS * POINTS * 2 * 3);
  private readonly info = new Float32Array(RIBBONS * POINTS * 2 * 4);
  private readonly run = new Float32Array(RIBBONS);

  constructor(shared: Record<string, THREE.IUniform>) {
    const g = new THREE.BufferGeometry();
    for (const [n, d, s] of [["position", this.pos, 3], ["aDir", this.dir, 3], ["aInfo", this.info, 4]] as const) g.setAttribute(n, new THREE.BufferAttribute(d, s).setUsage(THREE.DynamicDrawUsage));
    const idx: number[] = [];
    for (let r = 0; r < RIBBONS; r += 1) {
      for (let i = 0; i < POINTS - 1; i += 1) {
        const a = (r * POINTS + i) * 2;
        idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
      }
    }
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: { uNoise: shared.uNoise, uLight: shared.uLight, uHorizon: shared.uHorizon }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        vertexShader: `attribute vec3 aDir; attribute vec4 aInfo; varying vec3 vI; varying float vS;
          void main(){
            /* aInfo: age 0 to 1, side, strength, metres flown. */
            vec3 to = cameraPosition - position; vec3 s = cross(aDir, to); s /= max(length(s), 0.001);
            float w = 0.09 + 0.95 * sqrt(aInfo.x);
            vI = vec3(aInfo.w, aInfo.y, aInfo.x); vS = aInfo.z * smoothstep(3.0, 14.0, length(to));
            gl_Position = projectionMatrix * viewMatrix * vec4(position + s * aInfo.y * w, 1.0);
          }`,
        fragmentShader: `uniform sampler2D uNoise; uniform vec3 uLight, uHorizon; varying vec3 vI; varying float vS;
          void main(){
            float v = vI.y, age = clamp(vI.z, 0.0, 1.0);
            /* Mist winds around the core like thread on a screw. */
            float twist = 0.5 + 0.5 * sin(vI.x * 0.55 + asin(clamp(v, -1.0, 1.0)) * 2.0);
            float n = texture2D(uNoise, vec2(vI.x / 60.0, v * 0.12 + 0.3)).a;
            float core = exp(-v * v * 9.0), body = (1.0 - v * v);
            float a = (core * 0.6 + body * twist * 0.5) * mix(1.0, smoothstep(0.3, 0.7, n), age);
            a *= vS * (1.0 - age) * (1.0 - age) * smoothstep(0.0, 0.02, age); a = clamp(a, 0.0, 0.62);
            gl_FragColor = vec4((uHorizon * 0.75 + uLight * 0.2) * a, a);
          }`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
  }

  /** Adds the tip's place this frame. `strength` 0 leaves clean air. */
  public trace(r: number, p: THREE.Vector3, time: number, strength: number, gap: number): void {
    const o = r * POINTS;
    const n = this.count[r];
    const d = n > 1 ? Math.hypot(p.x - this.path[(o + 1) * 4], p.y - this.path[(o + 1) * 4 + 1], p.z - this.path[(o + 1) * 4 + 2]) : 1e9;
    if (n > 1 && d > 90) this.count[r] = 0;
    // The first point rides on the wingtip; once far enough from the second it stays behind.
    if (this.count[r] < 2 || d > gap) {
      this.path.copyWithin((o + 1) * 4, o * 4, (o + POINTS - 1) * 4);
      this.power.copyWithin(o + 1, o, o + POINTS - 1);
      this.count[r] = Math.min(POINTS, this.count[r] + 1);
      if (d < 90) this.run[r] = (this.run[r] + d) % 6000;
    }
    this.path.set([p.x, p.y, p.z, time], o * 4);
    this.power[o] = strength;
  }

  public update(time: number): void {
    let any = false;
    for (let r = 0; r < RIBBONS; r += 1) {
      const n = this.count[r];
      let along = this.run[r];
      for (let i = 0; i < POINTS; i += 1) {
        const c = (r * POINTS + Math.min(i, Math.max(0, n - 1))) * 4;
        const a = (r * POINTS + Math.max(0, Math.min(i, n - 1) - 1)) * 4;
        const b = (r * POINTS + Math.min(Math.max(0, n - 1), i + 1)) * 4;
        const dx = this.path[a] - this.path[b];
        const dy = this.path[a + 1] - this.path[b + 1];
        const dz = this.path[a + 2] - this.path[b + 2];
        const l = Math.hypot(dx, dy, dz) || 1;
        const age = Math.min(1, Math.max(0, (time - this.path[c + 3]) / LIFE));
        const s = i < n && n > 2 ? this.power[c / 4] : 0;
        if (s > 0.01 && age < 1) any = true;
        if (i > 0) along -= Math.hypot(this.path[c] - this.path[a], this.path[c + 1] - this.path[a + 1], this.path[c + 2] - this.path[a + 2]);
        for (let k = 0; k < 2; k += 1) {
          const v = (r * POINTS + i) * 2 + k;
          for (let q = 0; q < 3; q += 1) this.pos[v * 3 + q] = this.path[c + q];
          this.dir[v * 3] = dx / l;
          this.dir[v * 3 + 1] = dy / l;
          this.dir[v * 3 + 2] = dz / l;
          this.info[v * 4] = age;
          this.info[v * 4 + 1] = k * 2 - 1;
          this.info[v * 4 + 2] = s;
          this.info[v * 4 + 3] = along;
        }
      }
    }
    this.mesh.visible = any;
    if (any) for (const n of ["position", "aDir", "aInfo"]) this.mesh.geometry.getAttribute(n).needsUpdate = true;
  }

  public clear(): void {
    this.count.fill(0);
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

interface Chip {
  p: THREE.Vector3;
  v: THREE.Vector3;
  axis: THREE.Vector3;
  spin: number;
  turn: number;
  size: number;
  life: number;
  hot: number;
  smoke: number;
}

const CHIPS = 150;

/**
 * Wreckage as a real simulation: every piece has weight, air drag and spin,
 * trails fire while it burns, bounces off the ground and dies in the sea.
 */
export class Debris {
  public readonly mesh: THREE.InstancedMesh;
  private readonly chips: Chip[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly s = new THREE.Vector3();
  private readonly c = new THREE.Color();

  constructor() {
    const g = new THREE.TetrahedronGeometry(1, 0).scale(1, 0.28, 1.5);
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.8, flatShading: true }), CHIPS);
    this.mesh.setColorAt(0, this.c.set("#777"));
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  public burst(at: THREE.Vector3, size: number, drift?: THREE.Vector3): void {
    const n = Math.min(30, 5 + size * 0.42);
    for (let i = 0; i < n; i += 1) {
      if (this.chips.length >= CHIPS) this.chips.shift();
      const v = new THREE.Vector3().randomDirection().multiplyScalar((25 + Math.random() * 70) * (0.7 + size / 60));
      v.y = Math.abs(v.y) * 0.8 + 10;
      if (drift) v.addScaledVector(drift, 0.55);
      this.chips.push({ p: at.clone(), v, axis: new THREE.Vector3().randomDirection(), spin: 4 + Math.random() * 16, turn: Math.random() * 6, size: (0.35 + Math.random() ** 2 * 1.5) * (0.7 + size / 70), life: 3.5 + Math.random() * 3, hot: 1, smoke: 0 });
    }
  }

  /** Pieces shrink away before they can fill the view. `floor` gives the height of land, or of the water where there is no land. */
  public update(dt: number, eye: THREE.Vector3, fx: Particles, floor: (x: number, z: number) => { y: number; wet: boolean }): void {
    for (let i = this.chips.length - 1; i >= 0; i -= 1) {
      const c = this.chips[i];
      c.life -= dt;
      c.hot = Math.max(0, c.hot - dt * 0.85);
      // Light pieces are slowed by the air more than heavy ones.
      c.v.multiplyScalar(Math.exp((-dt * 0.42) / Math.max(0.5, c.size)));
      c.v.y -= 32 * dt;
      c.p.addScaledVector(c.v, dt);
      c.turn += c.spin * dt;
      c.smoke += dt * (c.size > 0.7 ? 60 : 24) * c.hot;
      for (; c.smoke >= 1; c.smoke -= 1) {
        // Spread along the way flown this frame, so trails stay whole at any frame rate.
        const k = Math.random() * dt;
        const [x, y, z] = [c.p.x - c.v.x * k, c.p.y - c.v.y * k, c.p.z - c.v.z * k];
        if (c.hot > 0.5 && Math.random() < 0.6) fx.add(PUFF.fire, x, y, z, c.v.x * 0.25, c.v.y * 0.25, c.v.z * 0.25, 0.3, 0.6 + c.size * 0.9, "#ff9a3c");
        else fx.add(PUFF.smoke, x, y, z, c.v.x * 0.1, c.v.y * 0.1, c.v.z * 0.1, 1.2, 0.8 + c.size * 1.3, "#4a4b50");
      }
      if (c.p.y < 700) {
        const f = floor(c.p.x, c.p.z);
        if (c.p.y < f.y) {
          if (f.wet) {
            for (let k = 0; k < 5; k += 1) fx.add(PUFF.smoke, c.p.x, f.y, c.p.z, (Math.random() - 0.5) * 12, k * 7 * Math.min(1.6, 0.5 + c.size), (Math.random() - 0.5) * 12, 0.55 + Math.random() * 0.4, 0.7 + c.size * (1.5 - k * 0.2), "#c3d3da");
            c.life = 0;
          } else {
            c.p.y = f.y;
            if (Math.abs(c.v.y) > 9) fx.add(PUFF.smoke, c.p.x, f.y + 0.5, c.p.z, 0, 5, 0, 0.9, 1.5 + c.size * 2, "#8f8067");
            c.v.set(c.v.x * 0.55, Math.abs(c.v.y) * 0.32, c.v.z * 0.55);
            c.spin *= 0.6;
          }
        }
      }
      if (c.life <= 0) this.chips.splice(i, 1);
    }
    this.chips.forEach((c, i) => {
      this.m.compose(c.p, this.q.setFromAxisAngle(c.axis, c.turn), this.s.setScalar(c.size * Math.min(1, c.life * 2, Math.max(0, c.p.distanceTo(eye) / 40 - 0.5))));
      this.mesh.setMatrixAt(i, this.m);
      this.mesh.setColorAt(i, this.c.setRGB(0.12 + c.hot * c.hot * 3.5, 0.12 + c.hot ** 3 * 1.1, 0.13 + c.hot ** 5 * 0.3));
    });
    this.mesh.count = this.chips.length;
    if (this.chips.length > 0) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }
  }

  public clear(): void {
    this.chips.length = 0;
    this.mesh.count = 0;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
