/**
 * RAZORFIN, the reef hunter: a shark-like monster made the same way as the speedboat. Eight boxes
 * in a row, with fins pulled out of their faces, are subdivided into one smooth body. The shader
 * makes it swim and bite, and mirrors the sky in its wet skin.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { detail } from "./detail";
import { MONSTERS, type Beast } from "./monsters";
import { Cage } from "./subdivide";
import { TRACE_FN, traceUniforms, WET } from "./varnish";

/** Tail to snout: z, half width, half height, height of the middle. */
const BODY = [[-16, 0.2, 0.45, 0.25], [-12.5, 0.55, 0.85, 0.2], [-7.5, 1.55, 1.8, 0], [-1.5, 2.6, 2.75, 0], [4, 2.85, 2.75, 0.1], [8.5, 2.35, 1.95, 0.45], [12.3, 1.75, 1.15, 0.95], [16.2, 0.75, 0.5, 1]] as const;
const JAW = [[6.6, 1.9, 0.95, -1.15], [9.8, 1.75, 0.6, -1.05], [12.8, 1.25, 0.42, -0.7], [15.2, 0.6, 0.28, -0.4]] as const;
/** Lower edge of the skin that is the roof of the mouth. */
const GUMS = 5;
const [SKIN, MOUTH] = [0, 1];
let shape: { skin: THREE.BufferGeometry; mouth: THREE.BufferGeometry; teeth: THREE.BufferGeometry; eyes: THREE.BufferGeometry } | null = null;

function build(): NonNullable<typeof shape> {
  if (shape) return shape;
  const c = new Cage();
  const ring = ([z, w, h, y]: readonly [number, number, number, number], weight: number): number[] =>
    [[0.4, -1], [0.92, -0.42], [0.86, 0.38], [0.3, 1], [-0.3, 1], [-0.86, 0.38], [-0.92, -0.42], [-0.4, -1]].map(([x, u]) => c.point([x * w, y + u * h, z], [x * w, y + u * h, z], weight));
  const strip = BODY.map((s) => ring(s, 0));
  const face: number[][] = [];
  strip.forEach((r, i) => {
    if (!i) return;
    face.push(Array.from({ length: 8 }, (_, k) => c.face(i > GUMS && (k === 0 || k >= 6) ? MOUTH : SKIN, strip[i - 1][k], strip[i - 1][(k + 1) % 8], r[(k + 1) % 8], r[k])));
  });
  c.face(SKIN, ...[...strip[0]].reverse());
  c.face(SKIN, ...strip[strip.length - 1]);
  for (const k of [1, 6]) c.crease(strip.slice(GUMS).map((r) => r[k]), 2);

  // Fins grow out of single faces: back, sides, and both halves of the tail.
  const pull = (f: number, steps: ReadonlyArray<readonly [x: number, y: number, z: number, thin: number, long: number]>): void => {
    for (const [x, y, z, thin, long] of steps) {
      const at = c.faces[f].map((k) => c.points[k]);
      const m = [0, 1, 2].map((k) => at.reduce((s, p) => s + p[k], 0) / at.length);
      const flat = Math.abs(x) > Math.abs(y) ? 1 : 0;
      c.extrude(f, (p) => {
        const d = [p[0] - m[0], p[1] - m[1], p[2] - m[2]];
        return [m[0] + x + d[0] * (flat ? 1 : thin), m[1] + y + d[1] * (flat ? thin : 1), m[2] + z + d[2] * long];
      });
    }
  };
  pull(face[3][3], [[0, 1.6, -0.6, 0.55, 0.85], [0, 2.4, -1.9, 0.3, 0.6], [0, 1.8, -1.9, 0.15, 0.25]]);
  pull(face[1][3], [[0, 0.9, -1.2, 0.4, 0.5], [0, 0.7, -0.9, 0.2, 0.3]]);
  for (const s of [1, -1]) pull(face[4][s > 0 ? 1 : 6], [[s * 1.5, -0.4, -0.7, 0.4, 0.75], [s * 3.2, -0.9, -2.2, 0.35, 0.6], [s * 2.2, -0.5, -2.2, 0.3, 0.25]]);
  pull(face[0][3], [[0, 1.6, -1.4, 0.5, 0.8], [0, 3, -2.4, 0.5, 0.7], [0, 1.5, -1.5, 0.3, 0.3]]);
  pull(face[0][7], [[0, -1.2, -1.2, 0.5, 0.8], [0, -1.9, -1.7, 0.5, 0.6], [0, -0.8, -1, 0.3, 0.3]]);

  const chin = JAW.map((s) => ring(s, 1));
  c.stack(chin, (_, k) => (k >= 2 && k <= 4 ? MOUTH : SKIN));
  c.face(SKIN, ...[...chin[0]].reverse());
  c.face(SKIN, ...chin[chin.length - 1]);
  for (const k of [2, 5]) c.crease(chin.map((r) => r[k]), 2);
  const [skin, mouth] = c.build(detail.phone ? 2 : 3, 2, 70);

  const list: THREE.BufferGeometry[] = [];
  const tooth = (x: number, y: number, z: number, down: number, size: number, weight: number): void => {
    const g = new THREE.ConeGeometry(size * 0.26, size, 5).translate(0, size * 0.42, 0);
    if (down) g.rotateX(Math.PI);
    g.rotateZ(-Math.sign(x) * (down ? -0.16 : 0.16)).translate(x, y, z);
    g.setAttribute("aWeight", new THREE.BufferAttribute(new Float32Array(g.getAttribute("position").count).fill(weight), 1));
    g.deleteAttribute("uv");
    list.push(g.toNonIndexed());
  };
  for (const s of [-1, 1]) {
    for (let i = 0; i < 10; i += 1) {
      const t = i / 9;
      tooth(s * (1.72 - 1.22 * t ** 1.6), 0.32 + t * 0.34, 9.2 + t * 6.3, 1, 0.75 + 0.45 * Math.sin(i * 2.1) ** 2, 0);
      if (i < 9) tooth(s * (1.42 - 1.0 * t ** 1.5), -0.62 + t * 0.4, 8.9 + t * 5.9, 0, 0.7 + 0.4 * Math.cos(i * 1.7) ** 2, 1);
    }
  }
  const eyes = mergeGeometries([-1, 1].map((s) => new THREE.SphereGeometry(0.42, 14, 10).scale(0.6, 0.8, 1.2).translate(s * 1.86, 1.5, 9.8)));
  eyes.setAttribute("aWeight", new THREE.BufferAttribute(new Float32Array(eyes.getAttribute("position").count), 1));
  shape = { skin, mouth, teeth: mergeGeometries(list), eyes };
  return shape;
}

const BEND = `
  if (aWeight > 0.5) { float a = uMouth * 0.62; vec2 h = vec2(-0.5, 7.2), d = transformed.yz - h; transformed.yz = h + vec2(d.x * cos(a) - d.y * sin(a), d.x * sin(a) + d.y * cos(a)); }
  else if (transformed.z > 7.0) transformed.y += (transformed.z - 7.0) * uMouth * 0.16;
  transformed.x += sin(transformed.z * 0.24 + uBeat) * 1.9 * pow(clamp((5.0 - transformed.z) / 21.0, 0.0, 1.0), 1.5) + sin(transformed.z * 0.24 + uBeat) * 0.12;`;

export class Razorfin implements Beast {
  public readonly root = new THREE.Group();
  public readonly spec = MONSTERS.razorfin;
  public mouth = 0;
  public air = 0;
  private readonly u = { uMouth: { value: 0 }, uBeat: { value: 0 }, uStruck: { value: 0 }, uSkin: { value: new THREE.Color(this.spec.skin) }, uBelly: { value: new THREE.Color(this.spec.belly) }, uGlowC: { value: new THREE.Color(this.spec.glow) } };
  private readonly mats: THREE.Material[] = [];
  private readonly inner = new THREE.Group();
  private readonly seed = Math.random() * 9;

  constructor(world: Record<string, THREE.IUniform>) {
    const g = build();
    this.inner.scale.setScalar(this.spec.size);
    this.root.add(this.inner);
    const add = (geo: THREE.BufferGeometry, m: THREE.MeshStandardMaterial, key: string, body: string, coat: number): void => {
      m.customProgramCacheKey = () => `razorfin-${key}`;
      m.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, traceUniforms(world), this.u);
        s.vertexShader = s.vertexShader
          .replace("#include <common>", `#include <common>\nattribute float aWeight; uniform float uMouth, uBeat; varying vec3 vRaw; ${WET.pars}`)
          .replace("#include <begin_vertex>", `#include <begin_vertex>\nvRaw = position;${BEND}`)
          .replace("#include <project_vertex>", `#include <project_vertex>\n${WET.vertex}`);
        s.fragmentShader = s.fragmentShader
          .replace("#include <common>", `#include <common>\n${TRACE_FN}\nvarying vec3 vRaw; ${WET.pars} uniform vec3 uSkin, uBelly, uGlowC; uniform float uStruck, uBeat;`)
          .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n${body}\ntotalEmissiveRadiance += (vec3(0.9, 0.25, 0.1) + diffuseColor.rgb) * uStruck * 0.7;`)
          .replace("#include <opaque_fragment>", `${WET.fragment(coat)}\n#include <opaque_fragment>`);
      };
      const o = new THREE.Mesh(geo, m);
      o.frustumCulled = false;
      this.mats.push(m);
      this.inner.add(o);
    };
    add(g.skin, new THREE.MeshStandardMaterial({ roughness: 0.4 }), "skin", `{
      vec4 n1 = texture2D(uNoise, vRaw.zy * 0.05 + vRaw.x * 0.02), n2 = texture2D(uNoise, vec2(vRaw.z * 0.02, vRaw.y * 0.21 + vRaw.x * 0.13));
      float under = (1.0 - smoothstep(-0.75, 0.35, vRaw.y + (n1.b - 0.5) * 1.6 + smoothstep(6.0, 14.0, vRaw.z) * -0.6));
      /* Tiger stripes over the back, old scars, and gills that glow. */
      float bar = smoothstep(0.1, 0.45, sin(vRaw.z * 1.15 + n1.b * 5.0) + (n2.b - 0.55) * 2.0) * (1.0 - under);
      diffuseColor.rgb = mix(uSkin * (0.55 + 0.9 * n2.b), uBelly * (0.7 + 0.5 * n1.a), under); diffuseColor.rgb *= 1.0 - 0.62 * bar;
      diffuseColor.rgb = mix(diffuseColor.rgb, uBelly * 0.8, smoothstep(0.7, 0.76, texture2D(uNoise, vec2(vRaw.z * 0.31, vRaw.y * 0.035 + 0.4)).a) * 0.5 * (1.0 - under));
      float gill = smoothstep(0.32, 0.46, abs(fract(vRaw.z * 1.05) - 0.5)) * step(3.6, vRaw.z) * step(vRaw.z, 7.5) * (1.0 - smoothstep(0.8, 1.35, abs(vRaw.y - 0.1))) * step(1.4, abs(vRaw.x));
      float line = (1.0 - smoothstep(0.03, 0.1, abs(vRaw.y - 0.75 - 0.12 * sin(vRaw.z * 0.7)))) * smoothstep(-14.0, -6.0, vRaw.z) * step(vRaw.z, 3.4) * step(0.3, fract(vRaw.z * 0.55));
      totalEmissiveRadiance += uGlowC * (gill + line) * (1.9 + 1.2 * sin(uBeat * 0.7 + vRaw.z * 0.4)); }`, 1);
    add(g.mouth, new THREE.MeshStandardMaterial({ roughness: 0.35 }), "mouth", "diffuseColor.rgb = vec3(0.34, 0.03, 0.045) * (0.6 + 0.8 * texture2D(uNoise, vRaw.xz * 0.2).b);", 0.8);
    add(g.teeth, new THREE.MeshStandardMaterial({ color: this.spec.bone, roughness: 0.3 }), "teeth", "", 0.7);
    add(g.eyes, new THREE.MeshStandardMaterial({ color: "#080808", roughness: 0.1 }), "eyes", `totalEmissiveRadiance += ${"vec3(9.0, 3.6, 0.5)"} * (1.0 - smoothstep(0.3, 0.5, abs(vRaw.z - 9.95) * 2.2));`, 1);
  }

  public update(time: number, rage: number, flash: number): void {
    this.u.uBeat.value = (time + this.seed) * (5.5 + rage * 2);
    this.u.uMouth.value = this.mouth;
    this.u.uStruck.value = flash;
  }

  /** Its body is one piece: nothing follows behind the head. */
  public slither(): void {}

  public muzzle(out: THREE.Vector3): THREE.Vector3 {
    return this.inner.localToWorld(out.set(0, 0.2, 15));
  }

  public dispose(): void {
    for (const m of this.mats) m.dispose();
  }
}

export function disposeRazorfin(): void {
  if (!shape) return;
  for (const g of Object.values(shape)) g.dispose();
  shape = null;
}
