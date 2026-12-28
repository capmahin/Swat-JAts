/**
 * Draws the game icon from the real 3D jet. Not part of the game itself; the cover is in cover-art.ts.
 * With `npm run dev` running, call from the browser console:
 *   const { makeIcon } = await import("/tools/cover.ts"); makeIcon(512)
 * It returns a PNG data URL.
 */
import * as THREE from "three";
import { claws } from "../src/game3d/logo";
import { Hangar } from "../src/game3d/models";
import { hullSurface } from "../src/game3d/textures";

function studio(w: number, h: number): { renderer: THREE.WebGLRenderer; scene: THREE.Scene; hangar: Hangar } {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(w, h, false);
  renderer.setClearColor("#000000", 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // Reflections of long blue and white hangar lamps.
  const room = new THREE.Scene();
  room.background = new THREE.Color("#02040a");
  const lamp = (color: string, power: number, x: number, y: number, z: number, sx: number, sy: number): void => {
    const o = new THREE.Mesh(new THREE.PlaneGeometry(sx, sy), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    o.position.set(x, y, z);
    o.lookAt(0, 0, 0);
    room.add(o);
  };
  lamp("#ffffff", 9, 6, 9, -7, 12, 1.4);
  lamp("#3f7dff", 9, -10, 5, 4, 3, 9);
  lamp("#3f7dff", 9, 10, 3, 8, 3, 9);
  lamp("#9fc4ff", 4, 0, 10, 6, 14, 1);
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(room, 0.02).texture;
  const key = new THREE.DirectionalLight("#fff4e4", 3);
  key.position.set(12, 14, -16);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, far: 60 });
  key.shadow.bias = -0.0008;
  key.shadow.normalBias = 0.03;
  const rims = [[-14, 6, 6], [10, 5, 16]].map(([x, y, z]) => {
    const l = new THREE.DirectionalLight("#3d7bff", 6);
    l.position.set(x, y, z);
    return l;
  });
  scene.add(key, ...rims);
  return { renderer, scene, hangar: new Hangar(hullSurface(false), hullSurface(false)) };
}

function jetOn(scene: THREE.Scene, hangar: Hangar): void {
  const craft = hangar.player(0, 0);
  for (const f of craft.flames) f.visible = false;
  scene.add(craft.root);
}

const layer = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
};

/** `full` fills the whole square, for phones that cut their own shape. */
export function makeIcon(size: number, full = false): string {
  const { renderer, scene, hangar } = studio(size, size);
  jetOn(scene, hangar);
  const cam = new THREE.PerspectiveCamera(22, 1, 1, 200);
  cam.position.set(0.62, 0.52, -0.9).normalize().multiplyScalar(full ? 50 : 39);
  cam.lookAt(0, 0.9, 0.2);
  renderer.render(scene, cam);
  const [out, g] = layer(size, size);
  const k = size / 512;
  g.beginPath();
  g.roundRect(0, 0, size, size, full ? 0 : 104 * k);
  g.clip();
  const f = g.createRadialGradient(size / 2, size * 0.46, 0, size / 2, size / 2, size * 0.72);
  f.addColorStop(0, "#2f7bff");
  f.addColorStop(0.45, "#0c35ad");
  f.addColorStop(1, "#020617");
  g.fillStyle = f;
  g.fillRect(0, 0, size, size);
  g.save();
  g.shadowColor = "#7fc0ff";
  g.shadowBlur = 26 * k;
  g.fillStyle = "#6db4ff";
  g.fill(claws(size * 1.2, size * -0.04, -size * 1.3, size * 0.2, 44 * k, 0.55));
  g.restore();
  g.save();
  g.shadowColor = "rgba(0,4,24,0.9)";
  g.shadowBlur = 22 * k;
  g.shadowOffsetY = 10 * k;
  g.drawImage(renderer.domElement, 0, 0);
  g.restore();
  if (!full) {
    g.strokeStyle = "rgba(150,205,255,0.75)";
    g.lineWidth = 7 * k;
    g.beginPath();
    g.roundRect(3.5 * k, 3.5 * k, size - 7 * k, size - 7 * k, 101 * k);
    g.stroke();
  }
  renderer.dispose();
  return out.toDataURL("image/png");
}
