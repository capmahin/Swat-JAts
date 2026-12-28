/** Everything that flies on its own motor: a slim air-to-air missile, a small carrier drone, and their stuttering flames. */
import * as THREE from "three";
import { detail } from "./detail";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** Collects painted parts. `tint` is how much of the machine's own colour a part takes on; above 1 it is a lamp. */
export class Kit {
  private readonly list: THREE.BufferGeometry[] = [];

  public add(g: THREE.BufferGeometry, color: string, tint = 0): void {
    const flat = g.index ? g.toNonIndexed() : g;
    const c = new THREE.Color(color);
    const n = flat.getAttribute("position").count;
    flat.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => [c.r, c.g, c.b][i % 3]), 3));
    flat.setAttribute("aTint", new THREE.BufferAttribute(new Float32Array(n).fill(tint), 1));
    if (!flat.getAttribute("uv")) flat.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    this.list.push(flat);
  }

  /** A flat blade through four [y, z] corners, standing on the axis and turned around it. */
  public blade(q: ReadonlyArray<readonly [number, number]>, thick: number, turn: number, color: string, tint = 0, x = 0, y = 0): void {
    const at = (i: number, s: number): number[] => [s * thick, q[i][0], q[i][1]];
    const pos: number[] = [];
    const quad = (a: number[], b: number[], c: number[], d: number[]): void => void pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    quad(at(0, 1), at(1, 1), at(2, 1), at(3, 1));
    quad(at(3, -1), at(2, -1), at(1, -1), at(0, -1));
    for (let i = 0; i < 4; i += 1) quad(at(i, 1), at(i, -1), at((i + 1) % 4, -1), at((i + 1) % 4, 1));
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    this.add(g.rotateZ(turn).translate(x, y, 0), color, tint);
  }

  public done(): THREE.BufferGeometry {
    return mergeGeometries(this.list);
  }
}

/** A long needle with four big mid wings and four tail fins, nose toward -Z, nozzle at z = 2.45. */
export function rocketGeometry(): THREE.BufferGeometry {
  const k = new Kit();
  const tube = (front: number, back: number, len: number, z: number): THREE.BufferGeometry => new THREE.CylinderGeometry(back, front, len, 18).rotateX(Math.PI / 2).translate(0, 0, z);
  const R = 0.3;
  k.add(tube(R, R, 5, -0.15), "#8b9db2", 0.16);
  // A pointed nose, rounded in four steps.
  const nose = [[R, 0], [0.265, 0.5], [0.2, 0.95], [0.11, 1.35], [0.015, 1.62]];
  for (let i = 0; i < 4; i += 1) k.add(tube(nose[i + 1][0], nose[i][0], nose[i + 1][1] - nose[i][1], -2.65 - (nose[i][1] + nose[i + 1][1]) / 2), i < 2 ? "#aebccb" : "#c9d3dd", i < 2 ? 0.25 : 1);
  k.add(tube(0.306, 0.306, 0.09, -2.62), "#1a1f27");
  k.add(tube(0.308, 0.308, 0.26, -1.75), "#ffffff", 1);
  k.add(tube(0.306, 0.306, 0.07, -0.95), "#1a1f27");
  k.add(tube(0.308, 0.308, 0.2, 1.1), "#ffffff", 1);
  k.add(tube(0.306, 0.306, 0.12, 1.42), "#1a1f27");
  k.add(tube(0.3, 0.23, 0.18, 2.4), "#20242b");
  for (let i = 0; i < 4; i += 1) {
    const w = (i * Math.PI) / 2 + Math.PI / 4;
    k.blade([[0.26, -0.75], [1.3, 0.12], [1.3, 0.34], [0.26, 0.42]], 0.028, w, "#4c6079", 0.1);
    k.blade([[1.14, -0.01], [1.31, 0.13], [1.31, 0.35], [1.14, 0.355]], 0.034, w, "#ffffff", 1);
    k.blade([[0.26, 1.5], [1.02, 2.12], [1.02, 2.55], [0.26, 2.3]], 0.028, w, "#4c6079", 0.1);
    k.blade([[0.88, 2], [1.03, 2.13], [1.03, 2.56], [0.88, 2.51]], 0.034, w, "#ffffff", 1);
  }
  return k.done();
}

/** The cluster missile is a stealthy drone with its bomb bay hanging open. Same length and nozzle as the missile. */
export function carrierGeometry(): THREE.BufferGeometry {
  const k = new Kit();
  // Stations: z, half width, height above and below the middle.
  const st = [[-3.7, 0.02, 0.02, 0.02], [-3.3, 0.24, 0.12, 0.13], [-2.6, 0.46, 0.27, 0.22], [-1.7, 0.6, 0.42, 0.26], [-0.4, 0.62, 0.5, 0.26], [1.1, 0.58, 0.5, 0.26], [2, 0.5, 0.42, 0.26], [2.4, 0.42, 0.34, 0.24]];
  const N = 20;
  const pos: number[] = [];
  const at = (s: number[], i: number): number[] => {
    const a = (i / N) * Math.PI * 2;
    const [c, d] = [Math.cos(a), Math.sin(a)];
    return [Math.sign(c) * Math.abs(c) ** 0.7 * s[1], Math.sign(d) * Math.abs(d) ** 0.85 * (d > 0 ? s[2] : s[3]), s[0]];
  };
  for (let j = 0; j + 1 < st.length; j += 1) for (let i = 0; i < N; i += 1) {
    const [a, b, c, d] = [at(st[j], i), at(st[j], i + 1), at(st[j + 1], i + 1), at(st[j + 1], i)];
    pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  const body = new THREE.BufferGeometry();
  body.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  body.computeVertexNormals();
  k.add(body, "#343a44", 0.08);
  const box = (w: number, h: number, l: number, x: number, y: number, z: number, turn = 0): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, l).rotateZ(turn).translate(x, y, z);
  k.add(box(0.78, 0.6, 0.06, 0, 0.06, 2.4), "#0c0e12");
  // Air intake on the back, two painted stripes, wings folded along the sides.
  k.add(new THREE.ConeGeometry(0.24, 1.1, 12).rotateX(-Math.PI / 2).scale(1, 0.75, 1).translate(0, 0.47, 0.75), "#1b1f26");
  for (const s of [-1, 1]) {
    k.add(box(0.05, 0.34, 0.24, s * 0.6, 0.16, 0.9), "#ffffff", 1);
    k.add(box(0.05, 0.34, 0.12, s * 0.62, 0.16, -1), "#ffffff", 1);
    k.add(box(0.66, 0.05, 2.7, s * 0.86, -0.12, 0.2, s * -0.12), "#4a525e", 0.08);
    k.add(box(0.05, 0.07, 2.7, s * 1.19, -0.16, 0.2), "#ffffff", 1);
    // Bay doors, lit from inside.
    k.add(box(0.04, 0.72, 2.3, s * 0.5, -0.56, -0.5, s * 0.22), "#b7b68c", 0.4);
    k.blade([[0.36, -2.2], [1.05, -1.5], [1.05, -1.3], [0.36, -1.4]], 0.03, s * -0.62, "#2a2f38");
    for (const up of [1, -1]) k.blade([[0.36, 1.35], [1.65, 2.55], [1.65, 2.85], [0.36, 2.2]], 0.035, s * (up > 0 ? -0.95 : -2.2), "#4a525e", 0.35);
  }
  // Two rounds still wait in the bay.
  for (const x of [-0.2, 0.2]) k.add(new THREE.CylinderGeometry(0.1, 0.1, 2, 10).rotateX(Math.PI / 2).translate(x, -0.38, -0.5), "#ffffff", 0.8);
  return k.done();
}

/** Paint for both shapes: each missile's instance colour goes only where the parts ask for it. Below 1, `share` makes a faint reflection
 * that fades out under a floor line (`aFloor`: its height, and how deep the picture goes). */
export function rocketPaint(share = 1): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.27, metalness: 0.62, side: THREE.DoubleSide });
  if (share < 1) Object.assign(m, { transparent: true, forceSinglePass: detail.phone, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  const dim = share < 1;
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float aTint; varying float vTint;").replace("#include <color_vertex>", "vColor = color; vTint = aTint;\n#ifdef USE_INSTANCING_COLOR\nvColor = mix(color, instanceColor * (0.3 + 0.7 * instanceColor), min(aTint, 1.0));\n#endif");
    // Painted bands glow a little, so the colour reads against a bright sky and at night.
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vTint;").replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor * vTint * vTint * 0.3;").replace("#include <dithering_fragment>", `#include <dithering_fragment>${dim ? `\ngl_FragColor *= ${share.toFixed(2)} * clamp(vSink, 0.0, 1.0);` : ""}`);
    if (dim) {
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 aFloor; varying float vSink;").replace("#include <project_vertex>", "#include <project_vertex>\nvSink = 1.0 - (aFloor.x - (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).y) / aFloor.y;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vSink;");
    }
  };
  m.customProgramCacheKey = () => `rocket${share}`;
  return m;
}

const BEADS = 7;
const PARTS = BEADS + 2;

/** The flames: a thin plume with a row of bright beads, where the exhaust squeezes and swells. */
export class Beads {
  public readonly mesh: THREE.InstancedMesh;
  private n = 0;
  private readonly m = new THREE.Matrix4();
  private readonly s = new THREE.Vector3();
  private readonly p = new THREE.Vector3();
  private readonly back = new THREE.Vector3();
  private readonly tint = new THREE.Color();
  private readonly c = new THREE.Color();

  constructor(missiles: number) {
    this.mesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, detail.phone ? 10 : 14, detail.phone ? 7 : 10),
      // Balls of light: brightest where the eye looks through the most gas, gone at the rim.
      new THREE.ShaderMaterial({
        // Pure light: it adds to the picture and never covers it, so the alpha stays 0.
        transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthWrite: false,
        vertexShader: `varying vec3 vC, vN, vE; void main(){
          vC = instanceColor; mat4 m = modelViewMatrix * instanceMatrix; vec4 p = m * vec4(position, 1.0);
          /* Stretched balls need their normals squeezed back. */
          vec3 s = vec3(dot(m[0].xyz, m[0].xyz), dot(m[1].xyz, m[1].xyz), dot(m[2].xyz, m[2].xyz));
          vN = mat3(m) * (normal / max(s, vec3(1e-6))); vE = -p.xyz; gl_Position = projectionMatrix * p; }`,
        fragmentShader: `varying vec3 vC, vN, vE; void main(){
          float d = max(0.0, dot(normalize(vN), isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vE)));
          gl_FragColor = vec4(vC * d * d * (0.35 + 0.65 * d * d), 0.0); }`,
      }),
      missiles * PARTS,
    );
    this.mesh.setColorAt(0, this.c);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  public begin(): void {
    this.n = 0;
  }

  /** `at` is the missile's middle, `turn` its heading, `size` its scale. `long` shortens the flame, `power` dims it. */
  public push(at: THREE.Vector3, turn: THREE.Quaternion, size: number, color: string, long = 1, power = 1): void {
    if (this.n + PARTS > this.mesh.instanceMatrix.count) return;
    this.tint.set(color);
    this.back.set(0, 0, 1).applyQuaternion(turn);
    const put = (z: number, r: number, l: number, c: THREE.Color): void => {
      this.m.compose(this.p.copy(at).addScaledVector(this.back, (2.45 + (z - 2.45) * long) * size), turn, this.s.set(r * size, r * size, l * long * size));
      c.multiplyScalar(power);
      this.mesh.setMatrixAt(this.n, this.m);
      this.mesh.setColorAt(this.n, c);
      this.n += 1;
    };
    const flick = 0.9 + Math.random() * 0.2;
    put(3.6, 0.95, 2.1, this.c.copy(this.tint).multiplyScalar(0.34));
    put(5.4, 0.3, 3.6 * flick, this.c.copy(this.tint).multiplyScalar(1.5));
    for (let i = 0; i < BEADS; i += 1) {
      const k = 1 - i / (BEADS + 1.5);
      // The first ones are almost white, the last ones take the full colour.
      this.c.setRGB(1, 1, 1).lerp(this.tint, 0.5 + i * 0.07).multiplyScalar(1.2 + 4.6 * k);
      put(2.8 + i * 0.86 * flick, (0.2 + 0.2 * k) * (0.88 + Math.random() * 0.24), 0.26 + 0.2 * k, this.c);
    }
  }

  /** One long thin streak of light behind a missile. */
  public streak(at: THREE.Vector3, turn: THREE.Quaternion, size: number, color: string, length: number, power: number): void {
    if (this.n >= this.mesh.instanceMatrix.count) return;
    this.back.set(0, 0, 1).applyQuaternion(turn);
    this.m.compose(this.p.copy(at).addScaledVector(this.back, (2.6 + length * 0.86) * size), turn, this.s.set(0.36 * size, 0.36 * size, length * size));
    this.mesh.setMatrixAt(this.n, this.m);
    this.mesh.setColorAt(this.n, this.c.set(color).multiplyScalar(power));
    this.n += 1;
  }

  public end(): void {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
