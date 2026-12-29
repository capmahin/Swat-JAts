/** Instanced effects: stateless GPU particles, tracers and point flashes. */
import * as THREE from "three";
import { detail } from "./detail";

const MAX = 7000;
/** Then the water around a boat: single flying drops, sheets peeling off the hull, and fine mist. Dust is what wheels throw up right in front of the eye. */
export const PUFF = { spark: 0, fire: 1, smoke: 2, glow: 3, blaze: 4, spray: 5, drop: 6, sheet: 7, mist: 8, dust: 9 } as const;

const r2 = (v: number): number => (Math.random() - 0.5) * 2 * v;

/**
 * Each particle is written once at birth. The vertex shader solves its flight
 * for the current time, so the CPU never touches it again.
 */
export class Particles {
  public readonly mesh: THREE.Mesh;
  private readonly a = new Float32Array(MAX * 4);
  private readonly v = new Float32Array(MAX * 4);
  private readonly c = new Float32Array(MAX * 4);
  private readonly attrs: THREE.InstancedBufferAttribute[];
  private head = 0;
  private from = -1;
  private wrapped = false;
  private readonly u = { uTime: { value: 0 }, uFogC: { value: new THREE.Color() }, uFog: { value: 0.0004 }, uNoise: { value: null as THREE.Texture | null }, uLit: { value: new THREE.Vector3(0.5, 0.5, 1) }, uSea: { value: 0 }, uRush: { value: new THREE.Vector3() } } as Record<string, THREE.IUniform>;
  private readonly col = new THREE.Color();

  constructor(noise: THREE.Texture) {
    this.u.uNoise.value = noise;
    const quad = new THREE.PlaneGeometry(2, 2);
    const g = new THREE.InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute("position", quad.getAttribute("position"));
    this.a.fill(-1e4);
    this.attrs = [this.a, this.v, this.c].map((d) => new THREE.InstancedBufferAttribute(d, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aPos", this.attrs[0]); /* xyz, birth */
    g.setAttribute("aVel", this.attrs[1]); /* xyz, life */
    g.setAttribute("aCol", this.attrs[2]); /* rgb, size + kind * 1000 */
    g.instanceCount = MAX;
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: this.u, transparent: true, depthWrite: false,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        vertexShader: `attribute vec4 aPos, aVel, aCol; uniform float uTime; uniform sampler2D uNoise; varying vec2 vP; varying vec4 vC; varying float vK, vKind, vD; varying vec2 vN, vL; varying float vThin, vBack, vLow; uniform vec3 uLit, uRush;
          void main(){
            float t = uTime - aPos.w; float k = 1.0 - t / aVel.w;
            if (k <= 0.0 || t < 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
            float kind = floor(aCol.w / 1000.0), size = aCol.w - kind * 1000.0;
            float drag = kind < 0.5 ? 1.3 : kind < 4.5 ? 2.2 : kind < 5.5 ? 0.75 : kind < 6.5 ? 0.3 : kind < 7.5 ? 0.5 : 1.5;
            vec3 p = aPos.xyz + aVel.xyz * (1.0 - exp(-drag * t)) / drag;
            p.y += kind < 0.5 ? -18.0 * t * t : (kind > 1.5 && kind < 2.5 ? 2.0 * t : 0.0);
            if (kind < 0.5) { /* Sparks skip off the water. */ if (p.y < 0.5) p.y = 0.5 + (0.5 - p.y) * 0.22; }
            else if (kind > 8.5) p.y += 0.5 * t; else if (kind > 7.5) p.y -= 3.0 * t * t; /* Mist hangs in the air. */
            else if (kind > 4.5) p.y -= 9.5 * t * t; /* Thrown water falls back. */
            else {
              /* Fire and smoke are carried by swirling air, which gets hold of them as they slow down. */
              vec4 w1 = textureLod(uNoise, p.xz / 95.0 + p.y / 140.0, 2.0), w2 = textureLod(uNoise, p.zy / 80.0 + 0.4, 2.0);
              p += (vec3(w1.b, w2.b, w1.a) - 0.5) * vec3(2.0, 1.4, 2.0) * min(t * 9.0, 16.0) * min(size * 0.12, 1.0);
            }
            vec4 mv = viewMatrix * vec4(p, 1.0); vThin = 1.0;
            vec2 q = position.xy;
            if (kind < 0.5) {
              /* Streaks stretch along their screen motion. */
              vec3 vel = (viewMatrix * vec4(aVel.xyz * exp(-drag * t), 0.0)).xyz;
              vec2 d = length(vel.xy) > 0.01 ? normalize(vel.xy) : vec2(1.0, 0.0);
              mv.xy += d * q.x * (size + length(vel.xy) * 0.035) + vec2(-d.y, d.x) * q.y * size * 0.4;
            } else if (kind > 5.5 && kind < 6.5) {
              /* A drop is drawn as the eye sees it: a short streak along the way it moves past the camera. */
              vec3 vel = (viewMatrix * vec4(aVel.xyz * exp(-drag * t) - vec3(0.0, 19.0 * t, 0.0) - uRush, 0.0)).xyz; float go = length(vel.xy);
              vec2 d = go > 0.01 ? vel.xy / go : vec2(1.0, 0.0);
              /* Never thinner than a pixel or so, or it would flicker; what it gains in width it loses in strength. */
              /* Nor so big near the eye that it covers the view. */
              size = min(size, -mv.z * 0.0045);
              float thin = max(size, -mv.z * 0.0011); vThin = size / thin;
              mv.xy += d * q.x * (thin + min(go * 0.012, size * 11.0)) + vec2(-d.y, d.x) * q.y * thin;
            } else if (kind > 6.5 && kind < 7.5) {
              /* A sheet hangs between the hull, along aCol, and the way the water is thrown. */
              vec3 along = aCol.xyz, thrown = aVel.xyz - along * dot(aVel.xyz, along) / max(dot(along, along), 0.001); thrown.y -= 11.0 * t;
              float age = 1.0 - k; p += along * q.x * (1.0 + 0.5 * age) + normalize(thrown + vec3(0.0, 0.001, 0.0)) * q.y * size * (0.3 + 1.5 * sqrt(age));
              mv = viewMatrix * vec4(p, 1.0);
            } else if (kind > 4.5) mv.xy += q * size * (0.45 + 1.25 * sqrt(1.0 - k));
            else {
              float grow = kind < 1.5 ? 0.5 + (1.0 - k) * 1.1 : kind < 2.5 ? 0.5 + (1.0 - k) * 2.4 : kind < 3.5 ? 1.0 : 0.35 + 0.95 * pow(1.0 - k, 0.35);
              mv.xy += q * size * grow;
            }
            /* Every puff gets its own piece of noise, its own turn, and the sun's side in its own frame. */
            float h = fract(aPos.w * 7.31 + aVel.x * 0.173 + aPos.x * 0.0371 + aPos.y * 0.0713), w = h * 6.283 + (1.0 - k) * (h - 0.5) * 1.6;
            vec2 rot = vec2(cos(w), sin(w));
            vN = vec2(q.x * rot.x - q.y * rot.y, q.x * rot.y + q.y * rot.x) * 0.11 + vec2(h * 13.7, h * 5.1) + (1.0 - k) * 0.03;
            if (kind > 6.5 && kind < 7.5) vN = vec2(q.x * length(aCol.xyz) * 0.16 + h * 13.7, q.y * 0.045 * size - (1.0 - k) * 0.05 + h * 5.1);
            /* Water thrown up between the eye and the horizon thins out, so it never hides what comes. */
            vLow = 1.0 - 0.8 * smoothstep(-2.5, 1.5, p.y - cameraPosition.y) * (1.0 - smoothstep(45.0, 110.0, length(mv.xyz)));
            vL = normalize((viewMatrix * vec4(uLit, 0.0)).xy + 0.0001);
            vBack = max(dot(normalize(p - cameraPosition), uLit), 0.0);
            vP = q; vC = vec4(aCol.rgb, 1.0); vK = k; vKind = kind; vD = length(mv.xyz);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: `uniform vec3 uFogC, uLight, uShade; varying float vBack, vLow, vThin; uniform float uFog, uSea; uniform sampler2D uNoise; varying vec2 vP, vN, vL; varying vec4 vC; varying float vK, vKind, vD;
          /* Water in the air: cool light from the sky, warm light of the sun, and a glow when the sun stands behind it. */
          vec3 wet(float side, float glow){
            float sl = dot(uLight, vec3(0.3, 0.55, 0.15)), dl = dot(uShade, vec3(0.3, 0.55, 0.15));
            return mix(uShade, vec3(0.9, 1.0, 1.08) * dl, 0.7) * 1.5 + mix(uLight, vec3(sl), 0.3) * (0.13 + 0.09 * side + (0.2 * pow(vBack, 4.0) + 0.55 * pow(vBack, 30.0)) * glow);
          }
          void main(){
            float r = length(vP); if (r > 1.0 && (vKind < 6.5 || vKind > 7.5)) discard;
            float f = 1.0 - exp(-(vD * uFog) * (vD * uFog));
            float soft = (1.0 - r) * (1.0 - r * 0.5);
            if (vKind < 0.5) gl_FragColor = vec4(mix(vC.rgb, vec3(1.0), soft * 0.6) * soft * vK * 3.5 * (1.0 - f), 0.0);
            else if (vKind < 1.5) {
              /* Fire: white-hot heart, orange body, and torn dark-red edges that turn to soot. */
              vec4 n = texture2D(uNoise, vN); float e = n.b * 0.7 + n.a * 0.3;
              float heat = soft * 1.25 + (e - 0.5) * 1.5 - (1.0 - vK) * 0.75;
              float a = smoothstep(0.02, 0.3, heat);
              vec3 c = mix(vec3(0.05, 0.02, 0.015), vC.rgb * vec3(1.5, 0.75, 0.45), smoothstep(0.08, 0.42, heat));
              c = mix(c, vC.rgb * vec3(3.4, 2.7, 2.2), smoothstep(0.4, 0.95, heat));
              a *= smoothstep(0.0, 0.18, vK);
              gl_FragColor = vec4(mix(c, uFogC, f * 0.7) * a, a * 0.82);
            }
            else if (vKind < 2.5) {
              vec4 n = texture2D(uNoise, vN * 1.3); float e = n.b * 0.65 + n.a * 0.35;
              float a = smoothstep(0.05, 0.75, soft * 1.35 + (e - 0.55) * 1.3) * vK * 0.62 * smoothstep(6.0, 40.0, vD);
              float lit = 0.62 + 0.5 * dot(vP, vL) + (e - 0.5) * 1.1;
              gl_FragColor = vec4(mix(vC.rgb * clamp(lit, 0.25, 1.5), uFogC, f) * a, a);
            }
            else if (vKind > 5.5 && vKind < 6.5) {
              /* A drop: clear at the rim, with the sun caught in it. */
              float a = smoothstep(1.0, 0.35, r) * smoothstep(0.0, 0.25, vK) * vThin * smoothstep(3.0, 9.0, vD) * vLow;
              gl_FragColor = vec4(mix(wet(0.6 + 0.4 * vP.y, 1.6) * 1.25, uFogC, f) * a, a * 0.85);
            }
            else if (vKind > 6.5 && vKind < 7.5) {
              /* A sheet of water: whole at the hull, then torn into strands and holes towards its edge. */
              float n = texture2D(uNoise, vN).b * 0.6 + texture2D(uNoise, vN * vec2(3.7, 2.1) + 0.3).a * 0.4, age = 1.0 - vK, up = vP.y * 0.5 + 0.5;
              float hold = n + 0.36 - up * 0.42 - age * 0.62, film = smoothstep(0.24, 0.42, hold), rim = film * (1.0 - smoothstep(0.42, 0.62, hold));
              float a = (film * 0.4 + rim * 0.5) * (1.0 - vP.x * vP.x) * (1.0 - vP.x * vP.x) * smoothstep(1.0, 0.6, abs(vP.y)) * smoothstep(0.0, 0.2, age * 3.0 + 0.1) * smoothstep(0.0, 0.2, vK) * smoothstep(5.0, 16.0, vD) * vLow;
              gl_FragColor = vec4(mix(wet(n, 1.3) * (0.75 + 0.6 * rim), uFogC, f) * a, a * 0.9);
            }
            else if (vKind > 8.5) {
              /* Dust and tyre smoke: lit by the sky and the sun, and thin enough to look through. */
              float n = texture2D(uNoise, vN * 1.6).b * 0.6 + texture2D(uNoise, vN * 4.4 + 0.2).a * 0.4;
              float a = smoothstep(0.08, 0.95, soft * 1.3 + (n - 0.55) * 1.5) * vK * vK * 0.5 * smoothstep(0.0, 0.12, 1.0 - vK) * smoothstep(1.2, 5.0, vD);
              gl_FragColor = vec4(mix(vC.rgb * (uShade * 1.5 + uLight * (0.16 + 0.1 * dot(vP, vL) + 0.12 * pow(vBack, 6.0))), uFogC, f) * a, a);
            }
            else if (vKind > 7.5 || (vKind > 4.5 && uSea > 0.0)) {
              /* Mist: soft wisps, so thin that the sea shows through. */
              float n = texture2D(uNoise, vN * 1.3).b * 0.65 + texture2D(uNoise, vN * 3.9 + 0.2).a * 0.35;
              float a = smoothstep(0.12, 1.0, soft * 1.35 + (n - 0.55) * 1.5) * (vKind > 7.5 ? 0.24 : 0.34) * smoothstep(0.0, 0.6, vK) * smoothstep(4.0, 22.0, vD) * vLow;
              gl_FragColor = vec4(mix(wet(0.5 + 0.5 * dot(vP, vL), 1.0), uFogC, f) * a, a * 0.9);
            }
            else if (vKind > 4.5) {
              /* Spray: a veil of mist full of single drops. It glows when the sun stands behind it. */
              vec4 n = texture2D(uNoise, vN * 1.5); float bead = texture2D(uNoise, vN * 14.0).a, fine = texture2D(uNoise, vN * 31.0 + 0.3).a;
              float veil = smoothstep(0.1, 0.95, soft * 1.4 + (n.b - 0.55) * 1.7 - (1.0 - vK) * 0.6);
              float drops = max(smoothstep(0.6, 0.7, bead), smoothstep(0.62, 0.74, fine) * 0.8) * smoothstep(0.0, 0.55, soft);
              float a = clamp(veil * 0.3 + drops * 0.7, 0.0, 1.0) * smoothstep(0.0, 0.35, vK) * smoothstep(3.0, 15.0, vD);
              /* Foam is white: it keeps only part of the colour of the light. */
              vec3 sunny = mix(uLight, vec3(dot(uLight, vec3(0.3, 0.55, 0.15))), 0.45), shady = mix(uShade, vec3(dot(uShade, vec3(0.3, 0.55, 0.15))), 0.4);
              vec3 c = shady * 0.9 + sunny * (0.1 + 0.09 * max(dot(vP, vL), 0.0) + 0.16 * pow(vBack, 5.0) + 0.5 * pow(vBack, 40.0));
              gl_FragColor = vec4(mix(c, uFogC, f) * a, a * 0.92);
            }
            else if (vKind < 3.5) gl_FragColor = vec4(vC.rgb * soft * soft * vK * 3.6 * (1.0 - f), 0.0);
            else {
              /* A blaze: a boiling ball with a torn outline, white-hot along its cracks and almost black between them. */
              float age = 1.0 - vK; vec2 out1 = vP / max(r, 0.001);
              vec4 a1 = texture2D(uNoise, vN * 1.7 - out1 * age * 0.05), a2 = texture2D(uNoise, vN * 4.3 - out1 * age * 0.12 + 0.37);
              float n = a1.b * 0.62 + a2.b * 0.38, lick = a2.b * 0.6 + a2.a * 0.4;
              float edge = 0.72 + (n - 0.5) * 0.75 + (lick - 0.5) * 0.4 - r;
              float gone = smoothstep(0.35, 1.0, age);
              float a = smoothstep(0.0, 0.035, edge - gone * (0.15 + n * 0.9));
              if (a < 0.01) discard;
              float crack = 1.0 - smoothstep(0.0, 0.13, abs(n - 0.5 - 0.06 * sin(age * 5.0)));
              float rim = 1.0 - smoothstep(0.0, 0.16, edge - gone * (0.15 + n * 0.9));
              float heat = clamp(max(rim * 0.95, crack * 0.85) + smoothstep(0.52, 0.72, lick) * 0.4 - age * 0.45 + 0.1, 0.0, 1.0);
              vec3 c = mix(vec3(0.055, 0.008, 0.004), vec3(0.95, 0.09, 0.015), smoothstep(0.08, 0.42, heat));
              c = mix(c, vC.rgb * vec3(3.2, 1.7, 0.7), smoothstep(0.38, 0.68, heat)); c = mix(c, vec3(5.0, 4.2, 2.6), smoothstep(0.72, 1.0, heat));
              gl_FragColor = vec4(mix(c, uFogC, f * 0.6) * a, a);
            }
          }`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
  }

  /** Takes the sunlight and the light of the shade from the world, for spray. */
  public lightFrom(world: Record<string, THREE.IUniform>): void {
    this.u.uLight = world.uLight;
    this.u.uShade = world.uShade;
    this.u.uSea = world.uChop;
    this.u.uRush = world.uRush;
  }

  public add(kind: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, color: THREE.ColorRepresentation): void {
    const i = this.head;
    if (this.from < 0) this.from = i;
    this.head += 1;
    if (this.head >= MAX) {
      this.head = 0;
      this.wrapped = true;
    }
    this.col.set(color);
    this.a.set([x, y, z, this.u.uTime.value], i * 4);
    this.v.set([vx, vy, vz, life], i * 4);
    this.c.set([this.col.r, this.col.g, this.col.b, kind * 1000 + Math.min(999, size)], i * 4);
    // Seen from a boat, thrown water is mist with real drops flying through it.
    if (kind === PUFF.spray && this.u.uSea.value > 0) for (let n = detail.phone ? 1 : 3; n > 0; n -= 1) this.add(PUFF.drop, x, y, z, vx + r2(3), vy * (0.8 + Math.random() * 0.6), vz + r2(3), life * 0.9, Math.min(0.42, 0.02 + size * 0.05 * Math.random() ** 3), color);
  }

  /** A sheet of water. `along` is half its length on the hull; it is thrown the way it flies. */
  public sheet(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, ax: number, az: number): void {
    const i = this.head;
    this.add(PUFF.sheet, x, y, z, vx, vy, vz, life, size, "#ffffff");
    this.c.set([ax, 0, az], i * 4);
  }

  public explode(p: THREE.Vector3, size: number, color: THREE.ColorRepresentation, drift?: THREE.Vector3): void {
    const r = (): number => (Math.random() - 0.5) * 2;
    const dx = (drift?.x ?? 0) * 0.5;
    const dy = (drift?.y ?? 0) * 0.5;
    const dz = (drift?.z ?? 0) * 0.5;
    this.add(PUFF.glow, p.x, p.y, p.z, dx, dy, dz, 0.26, size * 1.7, "#ffe2b0");
    for (let i = 0; i < 34 + size * 1.6; i += 1) {
      const s = size * (3 + Math.random() * 9);
      this.add(PUFF.spark, p.x, p.y, p.z, dx + r() * s, dy + r() * s, dz + r() * s, 0.5 + Math.random() * 0.8, 0.5 + size * 0.03, Math.random() < 0.5 ? color : "#ffd76a");
    }
    // The ball of fire itself, with loose flames around it.
    const balls = size > 11 ? 6 : 2;
    for (let i = 0; i < balls; i += 1) {
      const o = i ? size * 0.55 : 0;
      this.add(PUFF.blaze, p.x + r() * o, p.y + r() * o, p.z + r() * o, dx + r() * size * 0.5, dy + r() * size * 0.5 + size * 0.2, dz + r() * size * 0.5, 0.75 + Math.random() * 0.45, size * (i ? 0.7 + Math.random() * 0.45 : 1.35), "#ffa23c");
    }
    for (let i = 0; i < 9; i += 1) {
      this.add(PUFF.fire, p.x + r() * size * 0.3, p.y + r() * size * 0.3, p.z + r() * size * 0.3, dx + r() * size * 1.6, dy + r() * size * 1.6, dz + r() * size * 1.6, 0.55 + Math.random() * 0.75, size * (0.4 + Math.random() * 0.55), "#ff9a3c");
    }
    for (let i = 0; i < 16; i += 1) {
      this.add(PUFF.smoke, p.x, p.y, p.z, dx + r() * size * 1.5, dy + r() * size * 1.5, dz + r() * size * 1.5, 2 + Math.random() * 2.2, size * (0.5 + Math.random() * 0.6), "#34363c");
    }
  }

  public update(time: number, fog: THREE.Color, density: number, sun: THREE.Vector3): void {
    (this.u.uLit.value as THREE.Vector3).copy(sun);
    if (this.from >= 0) {
      for (const at of this.attrs) {
        at.clearUpdateRanges();
        if (this.wrapped) {
          at.addUpdateRange(this.from * 4, (MAX - this.from) * 4);
          if (this.head > 0) at.addUpdateRange(0, this.head * 4);
        } else at.addUpdateRange(this.from * 4, (this.head - this.from) * 4);
        at.needsUpdate = true;
      }
      this.from = -1;
      this.wrapped = false;
    }
    this.u.uTime.value = time;
    (this.u.uFogC.value as THREE.Color).copy(fog);
    this.u.uFog.value = density;
  }

  public clear(): void {
    this.a.fill(-1e4);
    this.from = 0;
    this.head = 0;
    this.wrapped = true;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

/** All tracers of one side in a single instanced draw. */
export class Tracers {
  public readonly mesh: THREE.InstancedMesh;
  private n = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly s = new THREE.Vector3();
  private readonly d = new THREE.Vector3();
  private static readonly FWD = new THREE.Vector3(0, 0, -1);

  constructor(max: number, color: THREE.Color) {
    this.mesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, 8, 6),
      new THREE.MeshBasicMaterial({ color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }),
      max,
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
    // Nothing to draw until the first shot.
    this.mesh.count = 0;
  }

  public begin(): void {
    this.n = 0;
  }

  public push(p: THREE.Vector3, v: THREE.Vector3, width: number, length: number): void {
    if (this.n >= this.mesh.instanceMatrix.count) return;
    this.q.setFromUnitVectors(Tracers.FWD, this.d.copy(v).normalize());
    this.m.compose(p, this.q, this.s.set(width, width, length));
    this.mesh.setMatrixAt(this.n, this.m);
    this.n += 1;
  }

  public end(): void {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
