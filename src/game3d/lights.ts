/**
 * Lights that move: headlamps, brake lights, sirens, muzzle flashes, blasts and flames. A short
 * list goes to every surface of the ride – land, road, walls, cars, bike – and each one adds them
 * to its own shading, so a passing car really throws its light on the wall beside it.
 */
import * as THREE from "three";
import { detail } from "./detail";

export const MAX_LIGHTS = detail.phone ? 6 : 16;

/** One list for the whole picture. `uGlows` is 0 for everything that flies or floats. */
const U = {
  /** xyz: place in the world. w: how far it reaches. */
  uGlowP: { value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Vector4()) },
  /** rgb: light. w: 1 also on the road, 0 for lamps the road works out itself. */
  uGlowC: { value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Vector4()) },
  /** xyz: way it shines. w: cosine of the cone's edge, -1 for all round. */
  uGlowD: { value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Vector4()) },
  uGlows: { value: 0 },
};

const PARS = `
uniform vec4 uGlowP[${MAX_LIGHTS}], uGlowC[${MAX_LIGHTS}], uGlowD[${MAX_LIGHTS}]; uniform int uGlows;
/* diffuse and glossy light at a point, everything in the world's own directions */
void glowAt(vec3 p, vec3 n, vec3 v, float rough, float road, out vec3 soft, out vec3 gloss){
  soft = gloss = vec3(0.0); float a = max(rough * rough, 0.012), a2 = a * a;
  for (int i = 0; i < ${MAX_LIGHTS}; i++) {
    if (i >= uGlows) break;
    vec3 l = uGlowP[i].xyz - p; float r = uGlowP[i].w, d2 = dot(l, l); if (d2 > r * r || road > uGlowC[i].w) continue;
    float d = sqrt(d2); l /= max(d, 0.05);
    float fade = 1.0 - d2 / (r * r); fade *= fade; fade /= 1.0 + d2 * 0.06;
    float cone = uGlowD[i].w; if (cone > -0.99) { fade *= d / (d + 9.0); float c = dot(-l, uGlowD[i].xyz); fade *= smoothstep(cone, mix(cone, 1.0, 0.45), c); if (fade <= 0.0) continue; }
    vec3 e = uGlowC[i].rgb * fade; float nl = max(dot(n, l), 0.0);
    soft += e * (nl * 0.92 + 0.08 * max(dot(n, l) * 0.5 + 0.5, 0.0));
    vec3 h = normalize(l + v); float nh = max(dot(n, h), 0.0), k = nh * nh * (a2 - 1.0) + 1.0;
    gloss += e * nl * min(a2 / (k * k) * 0.25 / max(0.1, dot(l, h) * dot(l, h) * (rough + 0.5)), cone > -0.99 ? 9.0 : 60.0);
  }
}`;

/** Lets the moving lights fall on a material. Works on top of whatever its shader does already. */
export function lit<T extends THREE.MeshStandardMaterial>(m: T, road = false): T {
  const before = m.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `${key()}+glow${road ? "r" : ""}`;
  m.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r);
    Object.assign(sh.uniforms, U);
    sh.fragmentShader = sh.fragmentShader
      .replace("void main() {", `${PARS}\nvoid main() {`)
      // After the shade of the clouds, which must not darken a headlamp.
      .replace("#include <aomap_fragment>", `
        if (uGlows > 0) {
          vec3 gp = -vViewPosition * mat3(viewMatrix) + cameraPosition;
          vec3 gn = inverseTransformDirection(normal, viewMatrix), gv = inverseTransformDirection(normalize(vViewPosition), viewMatrix), gs, gg;
          glowAt(gp, gn, gv, material.roughness, ${road ? "1.0" : "0.0"}, gs, gg);
          reflectedLight.directDiffuse += gs * material.diffuseColor * 0.3183; reflectedLight.directSpecular += gg * material.specularColor;
        }
        #include <aomap_fragment>`);
  };
  return m;
}

interface Lamp {
  x: number;
  y: number;
  z: number;
  reach: number;
  r: number;
  g: number;
  b: number;
  dx: number;
  dy: number;
  dz: number;
  cone: number;
  road: number;
  worth: number;
}

/** Collects every light of a frame and hands the ones that matter most to the shaders. */
export class Lights {
  private readonly list: Lamp[] = [];
  private n = 0;
  private readonly tone = new THREE.Color();
  private readonly blasts: Array<{ at: THREE.Vector3; color: string; power: number; reach: number; t: number; life: number }> = [];

  public clear(): void {
    this.blasts.length = 0;
    this.n = 0;
    U.uGlows.value = 0;
  }

  public begin(): void {
    this.n = 0;
  }

  /** `cone` is the cosine of the edge; without a direction it shines all round. */
  public add(at: { x: number; y: number; z: number }, color: THREE.ColorRepresentation, power: number, reach: number, eye: THREE.Vector3, dir?: THREE.Vector3, cone = -1, road = 1, extra = 1): void {
    if (power <= 0) return;
    const far = Math.hypot(at.x - eye.x, at.y - eye.y, at.z - eye.z);
    if (far > reach + 260) return;
    const l = (this.list[this.n] ??= {} as Lamp);
    this.n += 1;
    this.tone.set(color);
    Object.assign(l, { x: at.x, y: at.y, z: at.z, reach, r: this.tone.r * power, g: this.tone.g * power, b: this.tone.b * power, dx: dir?.x ?? 0, dy: dir?.y ?? -1, dz: dir?.z ?? 0, cone: dir ? cone : -1, road, worth: (extra * Math.sqrt(power) * reach) / (8 + Math.max(0, far - reach * 0.4)) });
  }

  /** A light that flares up and dies away by itself. */
  public blast(at: THREE.Vector3, color: string, power: number, reach: number, life: number): void {
    if (this.blasts.length > 9) this.blasts.shift();
    this.blasts.push({ at: at.clone(), color, power, reach, t: 0, life });
  }

  public end(dt: number, eye: THREE.Vector3): void {
    for (let i = this.blasts.length - 1; i >= 0; i -= 1) {
      const b = this.blasts[i];
      b.t += dt;
      const k = 1 - b.t / b.life;
      if (k <= 0) this.blasts.splice(i, 1);
      else this.add(b.at, b.color, b.power * k * k, b.reach, eye, undefined, -1, 1, 1.5);
    }
    const live = this.list.slice(0, this.n).sort((a, b) => b.worth - a.worth);
    const n = Math.min(MAX_LIGHTS, live.length);
    for (let i = 0; i < n; i += 1) {
      const l = live[i];
      // The last ones fade in and out, so nothing pops when the list is full.
      const k = live.length > MAX_LIGHTS && i > MAX_LIGHTS - 4 ? Math.min(1, (l.worth / live[MAX_LIGHTS].worth - 1) * 5) : 1;
      U.uGlowP.value[i].set(l.x, l.y, l.z, l.reach);
      U.uGlowC.value[i].set(l.r * k, l.g * k, l.b * k, l.road);
      U.uGlowD.value[i].set(l.dx, l.dy, l.dz, l.cone);
    }
    U.uGlows.value = n;
  }
}
