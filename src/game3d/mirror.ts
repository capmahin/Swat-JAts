/**
 * True planar reflection: the world is drawn a second time by a camera mirrored
 * below sea level, and the water and wet roads read that picture.
 */
import * as THREE from "three";
import { detail } from "./detail";

export class Mirror {
  public readonly texture: THREE.IUniform<THREE.Texture>;
  /** World position to mirror picture coordinates. */
  public readonly matrix = { value: new THREE.Matrix4() };
  private readonly target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
  private readonly cam = new THREE.PerspectiveCamera();
  private readonly eye = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly plane = new THREE.Plane();
  private readonly clip = new THREE.Vector4();
  private readonly q = new THREE.Vector4();
  /** Height of the shiny surface: 0 for the sea, the road for everything on wheels. */
  public level = 0;

  constructor() {
    this.texture = { value: this.target.texture };
  }

  public setSize(w: number, h: number): void {
    this.target.setSize(Math.max(4, Math.round(w)), Math.max(4, Math.round(h)));
  }

  public render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    camera.updateMatrixWorld();
    const cam = this.cam;
    const e = camera.matrixWorld.elements;
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    if (this.eye.y < this.level + 0.5) return;
    this.look.set(-e[8], e[9], -e[10]).add(this.eye.setY(this.level * 2 - this.eye.y));
    cam.position.copy(this.eye);
    cam.up.set(e[4], -e[5], e[6]);
    cam.lookAt(this.look);
    cam.updateMatrixWorld();
    const p = cam.projectionMatrix.copy(camera.projectionMatrix).elements;
    // The mirrored picture is flipped left to right, so an off-centre view shifts the other way.
    p[8] = -p[8];
    // prettier-ignore
    this.matrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);

    // Bend the near plane onto the water, so nothing below the surface shows up.
    this.plane.set(new THREE.Vector3(0, 1, 0), this.level > 0 ? 0.02 - this.level : 0.3).applyMatrix4(cam.matrixWorldInverse);
    const c = this.clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant);
    this.q.set((Math.sign(c.x) + p[8]) / p[0], (Math.sign(c.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
    c.multiplyScalar(2 / c.dot(this.q));
    p[2] = c.x;
    p[6] = c.y;
    p[10] = c.z + 1;
    p[14] = c.w;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();

    const shadows = renderer.shadowMap.autoUpdate;
    const old = renderer.getRenderTarget();
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.target);
    renderer.clear();
    // Phones trust the places everything had in the last picture instead of working them out twice.
    scene.matrixWorldAutoUpdate = !detail.phone;
    renderer.render(scene, cam);
    scene.matrixWorldAutoUpdate = true;
    renderer.setRenderTarget(old);
    renderer.shadowMap.autoUpdate = shadows;
  }

  public dispose(): void {
    this.target.dispose();
  }
}
