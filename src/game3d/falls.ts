/** Jets that have been shot down: they tumble out of the sky on fire, and blow up where they come down. */
import * as THREE from "three";
import { PUFF, type Particles } from "./effects";

const V3 = THREE.Vector3;
type V3 = THREE.Vector3;
/** Metres a second, each second. More than in life: nobody wants to wait long for the end of it. */
const PULL = 80;

interface Wreck {
  root: THREE.Object3D;
  vel: V3;
  spin: V3;
  t: number;
  /** Blows up after this long, wherever it is. */
  most: number;
  puff: number;
  end: (at: V3) => void;
  gone?: () => void;
}

export class Falls {
  private readonly list: Wreck[] = [];
  private readonly q = new THREE.Quaternion();
  private readonly axis = new V3();

  /** `floor` is the height of land or sea. */
  constructor(private readonly fx: Particles, private readonly floor: (x: number, z: number) => number) {}

  public get count(): number {
    return this.list.length;
  }

  public has(root: THREE.Object3D): boolean {
    return this.list.some((w) => w.root === root);
  }

  /** `end` is told where it blew up. The jet itself is only hidden then; `gone` may clear it away. */
  public add(root: THREE.Object3D, vel: V3, most: number, end: (at: V3) => void, gone?: () => void): void {
    this.drop(root);
    root.visible = true;
    const side = Math.random() < 0.5 ? -1 : 1;
    this.list.push({ root, vel: vel.clone().multiplyScalar(0.8), spin: new V3(-0.7 - Math.random() * 0.5, (Math.random() - 0.5) * 1.2, side * (3.2 + Math.random() * 2.4)), t: 0, most, puff: 0, end, gone });
  }

  /** Forgets a wreck without a blast. */
  public drop(root: THREE.Object3D): void {
    const i = this.list.findIndex((w) => w.root === root);
    if (i >= 0) this.list.splice(i, 1);
  }

  public clear(): void {
    for (const w of this.list.splice(0)) {
      w.root.visible = false;
      w.gone?.();
    }
  }

  public update(dt: number): void {
    for (const w of [...this.list]) {
      const p = w.root.position;
      w.t += dt;
      w.vel.multiplyScalar(1 - Math.min(1, dt * 0.25));
      w.vel.y -= PULL * dt;
      p.addScaledVector(w.vel, dt);
      // It rolls over its own axis while the nose sinks.
      this.axis.copy(w.spin);
      const turn = this.axis.length();
      w.root.quaternion.multiply(this.q.setFromAxisAngle(this.axis.divideScalar(turn), turn * dt));
      for (w.puff += dt; w.puff > 0.03; w.puff -= 0.03) {
        const j = (): number => (Math.random() - 0.5) * 8;
        this.fx.add(PUFF.fire, p.x + j() * 0.3, p.y + j() * 0.3, p.z + j() * 0.3, w.vel.x * 0.5 + j(), w.vel.y * 0.5 + 8, w.vel.z * 0.5 + j(), 0.45, 5 + Math.random() * 3, "#ff8a2a");
        this.fx.add(PUFF.smoke, p.x, p.y, p.z, w.vel.x * 0.15 + j(), 6, w.vel.z * 0.15 + j(), 2.2, 5.5, "#1d1f25");
      }
      const y = this.floor(p.x, p.z);
      const down = p.y < y + 4;
      if (!down && w.t < w.most) continue;
      if (down) p.y = y + 4;
      this.drop(w.root);
      w.root.visible = false;
      w.end(p);
      w.gone?.();
    }
  }
}
