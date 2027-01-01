/** What stands in the air of Team Battle: the wall of light round the zone, and the crates. */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { FINDS, type Crate, type Zone } from "../battle/rules";
import { detail } from "./detail";

/** How high the wall stands over the sea. Jets can't fly over it. */
const HIGH = 1500;

/** One open cylinder round the zone. Hatched lines run up it, and it is brightest at its foot. */
class Wall {
  public readonly mesh: THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial>;
  private heat = 0;

  constructor() {
    this.mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 1, detail.phone ? 72 : 128, 1, true).translate(0, 0.5, 0),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: { uTime: { value: 0 }, uWide: { value: 1 }, uHeat: { value: 0 } },
        vertexShader: /* glsl */ `
          varying vec3 vAt;
          varying float vArc;
          void main() {
            vec4 w = modelMatrix * vec4(position, 1.0);
            vAt = w.xyz;
            vArc = uv.x;
            gl_Position = projectionMatrix * viewMatrix * w;
          }`,
        fragmentShader: /* glsl */ `
          uniform float uTime, uWide, uHeat;
          varying vec3 vAt;
          varying float vArc;
          void main() {
            float d = distance(vAt, cameraPosition);
            // A whole number of lines fits round the wall, or else there would be a seam.
            float n = floor(uWide * 6.2832 / 70.0);
            float v = fract(vArc * n + vAt.y / 70.0 - uTime * 0.25);
            float line = smoothstep(0.84, 0.94, v) * (1.0 - smoothstep(0.96, 1.0, v));
            // From afar the lines run together.
            line = mix(line, 0.1, smoothstep(500.0, 1700.0, d));
            float band = smoothstep(0.97, 1.0, fract(vAt.y / 260.0 - uTime * 0.05));
            float up = 1.0 - smoothstep(150.0, ${HIGH}.0, vAt.y);
            float foot = exp(-max(0.0, vAt.y) / 45.0);
            float a = (0.035 + line * 0.30 + band * 0.18) * up + foot * 0.22;
            a *= smoothstep(6.0, 110.0, d) * (1.0 + uHeat * 1.1);
            gl_FragColor = vec4(mix(vec3(1.0, 0.16, 0.42), vec3(1.0, 0.32, 0.2), uHeat) * a, 1.0);
          }`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
  }

  public update(time: number, dt: number, z: Zone): void {
    const u = this.mesh.material.uniforms;
    this.heat += ((z.closing ? 0.7 + Math.sin(time * 5) * 0.3 : 0) - this.heat) * Math.min(1, dt * 5);
    u.uTime.value = time;
    u.uWide.value = z.wide;
    u.uHeat.value = this.heat;
    this.mesh.position.set(z.x, 0, z.z);
    this.mesh.scale.set(z.wide, HIGH, z.wide);
  }
}

const MOST = 12;

/** A dark case with glowing bands in a ring that turns round it, and a thin beam that shows it from afar. */
class Crates {
  private readonly body: THREE.InstancedMesh;
  private readonly light: THREE.InstancedMesh;
  private readonly beam: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly paint = FINDS.map((f) => new THREE.Color(f.color));

  constructor() {
    const box = (x: number, y: number, z: number, at: [number, number, number] = [0, 0, 0]): THREE.BufferGeometry => new THREE.BoxGeometry(x, y, z).translate(...at);
    const join = (list: THREE.BufferGeometry[]): THREE.BufferGeometry => {
      const g = mergeGeometries(list);
      for (const one of list) one.dispose();
      return g;
    };
    const case_ = [box(11, 8, 8)];
    for (const x of [-4.7, 4.7]) for (const y of [-3.3, 3.3]) for (const z of [-3.3, 3.3]) case_.push(box(3, 2.4, 2.4, [x, y, z]));
    const bands = [box(0.9, 8.5, 8.5, [-2, 0, 0]), box(0.9, 8.5, 8.5, [2, 0, 0]), new THREE.TorusGeometry(13, 0.45, 6, 40).rotateX(Math.PI / 2)];
    this.body = new THREE.InstancedMesh(join(case_), new THREE.MeshStandardMaterial({ color: "#2b3038", roughness: 0.5, metalness: 0.6 }), MOST);
    this.light = new THREE.InstancedMesh(join(bands), new THREE.MeshBasicMaterial({ fog: false }), MOST);
    this.beam = new THREE.InstancedMesh(new THREE.CylinderGeometry(1.3, 1.3, 520, 8, 1, true), new THREE.MeshBasicMaterial({ fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), MOST);
    for (const m of this.all) {
      m.frustumCulled = false;
      m.count = 0;
      m.setColorAt(0, this.paint[0]);
    }
  }

  public get all(): THREE.InstancedMesh[] {
    return [this.body, this.light, this.beam];
  }

  public update(time: number, crates: readonly Crate[], near?: THREE.Vector3): void {
    let n = 0;
    const tint = this.tint;
    for (const c of crates) {
      if (c.wait > 0 || n >= MOST) continue;
      const k = FINDS.findIndex((f) => f.id === c.kind);
      this.p.set(c.at.x, c.at.y + Math.sin(time * 1.3 + n * 2) * 2.5, c.at.z);
      if (near) this.p.copy(near);
      this.m.compose(this.p, this.q.setFromEuler(this.e.set(Math.sin(time * 0.7 + n) * 0.2, time * 0.8 + n, 0.16)), this.s.setScalar(1.7));
      this.body.setMatrixAt(n, this.m);
      this.light.setMatrixAt(n, this.m);
      this.beam.setMatrixAt(n, this.m.makeTranslation(this.p.x, this.p.y, this.p.z));
      this.body.setColorAt(n, tint.set("#ffffff"));
      this.light.setColorAt(n, tint.copy(this.paint[k]).multiplyScalar(2.1));
      this.beam.setColorAt(n, tint.copy(this.paint[k]).multiplyScalar(0.16));
      n += 1;
    }
    for (const m of this.all) {
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
  private readonly tint = new THREE.Color();
}

export class Arena3D {
  private readonly wall = new Wall();
  private readonly crates = new Crates();

  constructor(scene: THREE.Scene) {
    scene.add(this.wall.mesh, ...this.crates.all);
  }

  /** `near` puts all crates there, so that they are drawn once before the fight. */
  public update(time: number, dt: number, zone: Zone, crates: readonly Crate[], near?: THREE.Vector3): void {
    this.wall.update(time, dt, zone);
    this.crates.update(time, crates, near);
  }

  public dispose(): void {
    for (const m of [this.wall.mesh, ...this.crates.all]) {
      m.removeFromParent();
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
      if (m instanceof THREE.InstancedMesh) m.dispose();
    }
  }
}
