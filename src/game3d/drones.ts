/**
 * The support drones: unmanned, slow-looking gliders with long thin wings, a V tail, a pusher propeller and one glowing
 * eye under the chin. All of them are drawn as instances of the same two shapes.
 */
import * as THREE from "three";
import { Kit, rocketPaint } from "./rockets";

export const MAX_DRONES = 3;
/** Wing tips in the drone's own space, where its vortices start. */
export const DRONE_TIPS = [new THREE.Vector3(-8.6, 0.95, 0.75), new THREE.Vector3(8.6, 0.95, 0.75)];

function body(): THREE.BufferGeometry {
  const k = new Kit();
  // Stations: z, half width, height above and below the middle. The bulge at the front hides the dish; there is no cockpit.
  const st = [[-4.5, 0.03, 0.05, 0.03], [-4.2, 0.32, 0.36, 0.2], [-3.5, 0.52, 0.72, 0.32], [-2.6, 0.56, 0.8, 0.38], [-1.5, 0.5, 0.58, 0.42], [0, 0.48, 0.46, 0.42], [1.8, 0.44, 0.42, 0.38], [3, 0.34, 0.34, 0.3], [3.5, 0.2, 0.2, 0.2]];
  const N = 22;
  const at = (s: number[], i: number): number[] => {
    const a = (i / N) * Math.PI * 2;
    const [c, d] = [Math.cos(a), Math.sin(a)];
    return [c * s[1], d * (d > 0 ? s[2] : s[3]), s[0]];
  };
  const pos: number[] = [];
  const idx: number[] = [];
  for (const s of st) for (let i = 0; i < N; i += 1) pos.push(...at(s, i));
  for (let j = 0; j + 1 < st.length; j += 1) for (let i = 0; i < N; i += 1) {
    const [a, b] = [j * N + i, j * N + ((i + 1) % N)];
    idx.push(a, b, b + N, a, b + N, a + N);
  }
  const hull = new THREE.BufferGeometry();
  hull.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  hull.setIndex(idx);
  hull.computeVertexNormals();
  k.add(hull, "#8d99a8", 0.06);
  const box = (w: number, h: number, l: number, x: number, y: number, z: number): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, l).translate(x, y, z);
  // A dark spine with the engine's air scoop, and two painted bands.
  k.add(new THREE.CylinderGeometry(0.3, 0.2, 2.2, 12).rotateX(Math.PI / 2).scale(1, 0.8, 1).translate(0, 0.42, 1.9), "#2a303a");
  k.add(new THREE.SphereGeometry(0.24, 12, 8).scale(1, 0.8, 0.5).translate(0, 0.42, 0.78), "#07090c");
  k.add(new THREE.CylinderGeometry(0.505, 0.51, 0.3, 22).rotateX(Math.PI / 2).translate(0, 0.02, -0.7), "#ffffff", 1);
  k.add(new THREE.CylinderGeometry(0.24, 0.12, 0.5, 14).rotateX(Math.PI / 2).translate(0, 0, 3.72), "#1b2027");
  for (const s of [-1, 1]) {
    const w = s * -(Math.PI / 2 - 0.07);
    // Long wings, a painted outer third, upright tips with lamps.
    k.blade([[0.3, -1.05], [8.2, 0], [8.2, 0.75], [0.3, 0.75]], 0.055, w, "#7d8998", 0.05, 0, 0.32);
    k.blade([[5.6, -0.36], [8.25, -0.02], [8.25, 0.42], [5.6, 0.3]], 0.062, w, "#ffffff", 1, 0, 0.32);
    k.blade([[0.4, 0.5], [7.8, 0.56], [7.8, 0.78], [0.4, 0.78]], 0.06, w, "#3b434f", 0, 0, 0.32);
    k.add(box(0.07, 0.75, 0.62, s * 8.2, 1.05, 0.5), "#ffffff", 1);
    k.add(new THREE.SphereGeometry(0.13, 8, 6).translate(s * 8.22, 1.45, 0.62), "#ffffff", 5);
    // V tail.
    k.blade([[0.2, 2.15], [2.7, 3.1], [2.7, 3.8], [0.2, 3.35]], 0.05, s * -0.78, "#7d8998", 0.05);
    k.blade([[1.9, 2.79], [2.74, 3.11], [2.74, 3.82], [1.9, 3.66]], 0.057, s * -0.78, "#ffffff", 1);
    // Two small missiles under each wing.
    for (const x of [2.2, 3.7]) {
      const y = 0.32 + x * 0.07 - 0.42;
      k.add(box(0.08, 0.3, 0.7, s * x, y + 0.22, 0), "#2a303a");
      k.add(new THREE.CylinderGeometry(0.13, 0.13, 1.9, 10).rotateX(Math.PI / 2).translate(s * x, y, -0.1), "#d3dae2", 0.1);
      k.add(new THREE.ConeGeometry(0.13, 0.4, 10).rotateX(-Math.PI / 2).translate(s * x, y, -1.25), "#ffffff", 1);
      for (const t of [Math.PI / 4, -Math.PI / 4]) k.add(box(0.03, 0.62, 0.3, 0, 0, 0).rotateZ(t).translate(s * x, y, 0.7), "#2a303a");
    }
  }
  // The eye: a turret under the chin with a lit lens, and a thin aerial on the back.
  k.add(new THREE.CylinderGeometry(0.3, 0.3, 0.24, 16).translate(0, -0.42, -3.1), "#2a303a");
  k.add(new THREE.SphereGeometry(0.36, 18, 12).translate(0, -0.66, -3.1), "#14181e");
  k.add(new THREE.CylinderGeometry(0.17, 0.17, 0.1, 16).rotateX(Math.PI / 2 + 0.35).translate(0, -0.77, -3.44), "#ffffff", 7);
  k.add(box(0.04, 0.5, 0.24, 0, 0.98, -1), "#2a303a");
  return k.done();
}

function propeller(): THREE.BufferGeometry {
  const k = new Kit();
  k.add(new THREE.ConeGeometry(0.16, 0.45, 12).rotateX(Math.PI / 2).translate(0, 0, 0.16), "#2a303a");
  for (let i = 0; i < 4; i += 1) {
    k.add(new THREE.BoxGeometry(0.2, 1.35, 0.05).rotateY(0.5).translate(0, 0.76, 0).rotateZ((i * Math.PI) / 2), "#1b2027");
    k.add(new THREE.BoxGeometry(0.21, 0.2, 0.055).rotateY(0.5).translate(0, 1.4, 0).rotateZ((i * Math.PI) / 2), "#ffffff", 1);
  }
  return k.done();
}

export class Drones {
  public readonly root = new THREE.Group();
  private readonly frames: THREE.InstancedMesh;
  private readonly props: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private readonly t = new THREE.Matrix4();
  private readonly s = new THREE.Vector3();
  private readonly c = new THREE.Color();

  constructor() {
    const paint = rocketPaint();
    [this.frames, this.props] = [body(), propeller()].map((g) => {
      const o = new THREE.InstancedMesh(g, paint, MAX_DRONES);
      o.setColorAt(0, this.c);
      o.frustumCulled = false;
      o.castShadow = o.receiveShadow = true;
      this.root.add(o);
      return o;
    });
    this.show(0);
  }

  public show(n: number): void {
    this.frames.count = this.props.count = n;
    this.root.visible = n > 0;
  }

  public put(i: number, at: THREE.Vector3, turn: THREE.Quaternion, size: number, color: string, time: number): void {
    this.m.compose(at, turn, this.s.setScalar(size));
    this.frames.setMatrixAt(i, this.m);
    this.props.setMatrixAt(i, this.m.multiply(this.t.makeRotationZ(time * 34 + i).setPosition(0, 0, 3.95)));
    for (const o of [this.frames, this.props]) {
      o.setColorAt(i, this.c.set(color));
      o.instanceMatrix.needsUpdate = true;
      if (o.instanceColor) o.instanceColor.needsUpdate = true;
    }
  }

  public dispose(): void {
    (this.frames.material as THREE.Material).dispose();
    for (const o of [this.frames, this.props]) {
      o.geometry.dispose();
      o.dispose();
    }
  }
}
