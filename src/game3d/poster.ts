/**
 * The start screen: the title, the five missiles and the support drones around the chosen jet, all standing in the real
 * world of the game, so its mountains, trees, sea, clouds and light are the background. Also takes the menus' wallpaper.
 */
import * as THREE from "three";
import { TITLE } from "../game/edition";
import { RACK } from "../game/rack";
import { DRONE_TIPS, type Drones } from "./drones";
import { PUFF, type Particles } from "./effects";
import type { Vortices } from "./flow";
import { comicWord, type Quad } from "./logo";
import type { Craft } from "./models";
import type { Beads } from "./rockets";

/** Where the five missiles fly around the jet (x right, y up, z back, in jet lengths) and how far they turn outward. */
type Fan = ReadonlyArray<readonly [number, number, number, number]>;
const WIDE: Fan = [[0.5, -0.16, 0, -0.06], [-0.62, -0.1, -0.22, 0.1], [0.1, -0.26, -0.06, -0.02], [-1.02, 0, -0.3, 0.1], [-1, 0.12, 0.12, 0.18]];
/** On tall screens the words start right under the jet. */
const TALL: Fan = [[0.66, 0.02, 0.1, -0.06], [-0.5, -0.02, -0.12, 0.06], [0.1, -0.24, -0.24, -0.02], [0.72, 0.24, 0.24, -0.06], [-0.78, 0.14, 0.2, 0.12]];
/** Around the speedboat they fly above the water. */
const SEA: Fan = [[0.45, 0.5, 1.05, -0.06], [-0.72, 0.42, -0.4, 0.1], [-0.15, 0.68, 0.7, -0.02], [-1.2, 0.3, -0.6, 0.1], [-1.3, 0.62, 0.3, 0.18]];
/** Where the drones stay on the screen: across and up from -1 to 1, and how far away in jet lengths. They keep it when the jet is turned. */
const ESCORT_WIDE: ReadonlyArray<readonly [number, number, number]> = [[0.36, -0.4, 2.2], [0.78, -0.47, 3.6]];
const ESCORT_TALL: ReadonlyArray<readonly [number, number, number]> = [[0.62, 0.08, 4.4], [-0.66, 0.12, 5]];

/** Shapes the poster borrows from the game while the menu is open. */
export interface Cast {
  rockets: THREE.InstancedMesh;
  carriers: THREE.InstancedMesh;
  beads: Beads;
  drones: Drones;
  vortices: Vortices;
  fx: Particles;
}

export class Poster {
  /** The lettering stands on a plate behind the jet, fixed to the camera. */
  public readonly plate: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly canvas = document.createElement("canvas");
  private readonly page = new THREE.CanvasTexture(this.canvas);
  private readonly m = new THREE.Matrix4();
  private readonly p = new THREE.Vector3();
  private readonly o = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly r = new THREE.Quaternion();
  private readonly level = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly s = new THREE.Vector3();
  private readonly c = new THREE.Color();
  private readonly hazes = RACK.map((k) => `#${new THREE.Color(k.color).lerp(new THREE.Color("#d8d2c8"), 0.45).getHexString()}`);
  private size = "";
  private paper = "";
  private smoke = 0;
  private tall = false;
  /** Set while the wallpaper no longer fits the screen. */
  public stale = true;

  constructor() {
    this.page.colorSpace = THREE.SRGBColorSpace;
    this.page.anisotropy = 4;
    this.plate = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.page, alphaTest: 0.5, alphaToCoverage: true, fog: false, side: THREE.DoubleSide }));
    this.plate.frustumCulled = false;
    this.plate.visible = false;
  }

  /** Paints the title for this screen size. */
  public resize(w: number, h: number): void {
    const k = Math.min(2, window.devicePixelRatio || 1) * (w < 700 ? 1.5 : 1.25);
    const size = `${w}x${h}x${k}`;
    if (size === this.size) return;
    this.size = size;
    this.stale = true;
    this.tall = w < h;
    this.page.dispose();
    this.canvas.width = Math.round(w * k);
    this.canvas.height = Math.round(h * k);
    const g = this.canvas.getContext("2d");
    if (!g) return;
    g.scale(k, k);
    if (this.tall) {
      const [first, second] = TITLE.toUpperCase().split(" ");
      const u = Math.min(w, h * 0.62);
      const x = (w - u) / 2;
      const y = 58;
      comicWord(g, first, [[x + u * 0.06, y + u * 0.1], [x + u * 0.84, y], [x + u * 0.8, y + u * 0.27], [x + u * 0.04, y + u * 0.29]], [u * 0.022, u * 0.02]);
      comicWord(g, second, [[x + u * 0.14, y + u * 0.34], [x + u * 0.94, y + u * 0.32], [x + u * 0.89, y + u * 0.63], [x + u * 0.12, y + u * 0.55]], [u * 0.022, u * 0.02]);
    } else {
      const q: Quad = [[w * 0.045, h * 0.2], [w * 0.735, h * (h < 560 ? 0.12 : 0.085)], [w * 0.7, h * 0.485], [w * 0.032, h * 0.405]];
      comicWord(g, TITLE.toUpperCase(), q, [w * 0.011, h * 0.024]);
    }
    this.page.needsUpdate = true;
  }

  /** Puts everything in its place around the jet. `late` is 1 while a new jet rushes in, 0 once it has arrived. */
  public pose(cast: Cast, craft: Craft, camera: THREE.PerspectiveCamera, vel: THREE.Vector3, time: number, dt: number, late: number, tint: string, yaw: number): void {
    const jet = craft.root;
    // The boat rolls and pitches; what flies beside it does not.
    const hold = craft.boat ? this.level.setFromEuler(this.e.set(0, yaw, 0)) : jet.quaternion;
    const length = craft.length;
    // The plate fills the whole picture at a distance just behind the jet, whatever the view is shifted by.
    const far = camera.position.distanceTo(jet.position) + length * 1.15;
    for (const [i, x, y] of [[0, -1, -1], [1, 1, 1]] as const) (i ? this.o : this.p).set(x, y, 0.5).applyMatrix4(camera.projectionMatrixInverse);
    const [x0, y0] = [(this.p.x / -this.p.z) * far, (this.p.y / -this.p.z) * far];
    const [x1, y1] = [(this.o.x / -this.o.z) * far, (this.o.y / -this.o.z) * far];
    this.plate.scale.set(x1 - x0, y1 - y0, 1);
    this.plate.position.set((x0 + x1) / 2, (y0 + y1) / 2, -far).applyMatrix4(camera.matrixWorld);
    this.plate.quaternion.copy(camera.quaternion);

    const unit = length * 0.6;
    const size = length * 0.045;
    cast.beads.begin();
    this.smoke += dt * 34;
    const puffs = Math.min(3, Math.floor(this.smoke));
    this.smoke -= Math.floor(this.smoke);
    let n = 0;
    RACK.forEach((k, i) => {
      const [x, y, z, out] = (craft.boat ? SEA : this.tall ? TALL : WIDE)[i];
      const sway = time * 0.7 + i * 1.7;
      this.p.set(x * unit + Math.sin(sway) * 0.25 * (craft.cycle ? 0.3 : 1), y * unit + Math.sin(sway * 1.3) * 0.2 * (craft.cycle ? 0.3 : 1), z * unit - late * length * 0.8 + Math.sin(sway * 0.6) * 0.5 * (craft.cycle ? 0.3 : 1)).applyQuaternion(hold).add(jet.position);
      this.q.copy(hold).multiply(this.r.setFromEuler(this.e.set(0, out, 0)));
      cast.beads.push(this.p, this.q, size, k.color, 0.8, 0.8);
      cast.beads.streak(this.p, this.q, size, k.color, 9, 0.5);
      // Coloured smoke stays behind in the air.
      this.o.set(0, 0, length * 0.62).applyQuaternion(this.q).add(this.p);
      for (let j = 0; j < puffs; j += 1) cast.fx.add(PUFF.smoke, this.o.x, this.o.y, this.o.z, vel.x * 0.1 + Math.random() - 0.5, Math.random() - 0.3, vel.z * 0.1 + Math.random() - 0.5, 1.6, 0.42, this.hazes[i]);
      if (k.id !== "cluster") this.q.multiply(this.r.setFromEuler(this.e.set(0, 0, time * 0.9 + i)));
      this.m.compose(this.p, this.q, this.s.setScalar(size));
      const mesh = k.id === "cluster" ? cast.carriers : cast.rockets;
      const at = k.id === "cluster" ? 0 : n++;
      mesh.setMatrixAt(at, this.m);
      mesh.setColorAt(at, this.c.set(k.color));
    });
    cast.beads.end();
    cast.rockets.count = n;
    cast.carriers.count = 1;
    for (const o of [cast.rockets, cast.carriers]) {
      o.instanceMatrix.needsUpdate = true;
      if (o.instanceColor) o.instanceColor.needsUpdate = true;
    }

    // Air spins off every wingtip: ribbons 0 and 1 belong to the jet, the rest to the drones.
    jet.updateMatrixWorld();
    if (!craft.boat) craft.tips.slice(0, 2).forEach((t, i) => cast.vortices.trace(i, this.p.copy(t).applyMatrix4(jet.matrixWorld), time, 0.95, 1.4));
    // Beside a small bike they are toys, or one wing would fill the picture.
    const little = craft.cycle ? 0.17 : 1;
    const places = this.tall ? ESCORT_TALL : ESCORT_WIDE;
    cast.drones.show(places.length);
    places.forEach(([x, y, z], i) => {
      const sway = time * 0.5 + i * 2.4;
      this.p.set(x, y, 0.5).applyMatrix4(camera.projectionMatrixInverse);
      this.p.multiplyScalar((z * length) / -this.p.z);
      this.p.x += Math.sin(sway) * 0.5 * little + late * length;
      this.p.y += Math.sin(sway * 1.4) * 0.4 * little;
      this.p.applyMatrix4(camera.matrixWorld);
      this.q.setFromEuler(this.e.set(0, yaw, -0.22 + Math.sin(sway * 0.9) * 0.1));
      cast.drones.put(i, this.p, this.q, 0.6 * little, tint, time);
      DRONE_TIPS.forEach((t, j) => cast.vortices.trace(2 + i * 2 + j, this.o.copy(t).multiplyScalar(0.6 * little).applyQuaternion(this.q).add(this.p), time, 0.6, 1.4));
    });
  }

  /** The other menus use the same world as their wallpaper. `view` holds a frame without the jet and the title. */
  public share(view: HTMLCanvasElement): void {
    this.stale = false;
    const c = document.createElement("canvas");
    const k = Math.min(1, 1280 / Math.max(view.width, view.height));
    c.width = Math.round(view.width * k);
    c.height = Math.round(view.height * k);
    c.getContext("2d")?.drawImage(view, 0, 0, c.width, c.height);
    c.toBlob((b) => {
      if (!b) return;
      if (this.paper) URL.revokeObjectURL(this.paper);
      this.paper = URL.createObjectURL(b);
      document.documentElement.style.setProperty("--comic", `url("${this.paper}")`);
    }, "image/jpeg", 0.84);
  }

  public dispose(): void {
    this.page.dispose();
    this.plate.geometry.dispose();
    this.plate.material.dispose();
  }
}
