/** Small studio pictures of the jets, rendered from the real 3D models. */
import * as THREE from "three";
import type { Craft } from "./models";

/** The lamps a craft is photographed under. */
function studio(craft: Craft, env: THREE.Texture | null): THREE.Scene {
  const scene = new THREE.Scene();
  scene.environment = env;
  scene.environmentIntensity = 1.5;
  const key = new THREE.DirectionalLight("#fff1dc", 3.4);
  key.position.set(-6, 10, -4);
  const rim = new THREE.DirectionalLight("#7fc4ff", 1.6);
  rim.position.set(8, 3, 7);
  scene.add(key, rim, craft.root);
  return scene;
}

/** Has the driver build the shaders of a picture next to the running game, so that taking it does not stop the game. */
export async function warmPortrait(renderer: THREE.WebGLRenderer, craft: Craft, env: THREE.Texture | null): Promise<void> {
  for (const f of craft.flames) f.removeFromParent();
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  renderer.setRenderTarget(target);
  const done = renderer.compileAsync(studio(craft, env), new THREE.OrthographicCamera());
  renderer.setRenderTarget(null);
  await Promise.race([done, new Promise((r) => window.setTimeout(r, 6000))]);
  target.dispose();
}

export function portrait(renderer: THREE.WebGLRenderer, craft: Craft, env: THREE.Texture | null, w: number, h: number, dir: THREE.Vector3, up: THREE.Vector3, span: number): string {
  const scene = studio(craft, env);
  for (const f of craft.flames) f.visible = false;
  const cam = new THREE.OrthographicCamera(-span / 2, span / 2, (span * h) / w / 2, (-span * h) / w / 2, 1, 100);
  cam.position.copy(dir).multiplyScalar(40);
  cam.up.copy(up);
  cam.lookAt(0, 0, 0);
  const target = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
  const color = renderer.getClearColor(new THREE.Color());
  const alpha = renderer.getClearAlpha();
  renderer.setClearColor("#000000", 0);
  renderer.setRenderTarget(target);
  renderer.clear();
  renderer.render(scene, cam);
  const raw = new Uint16Array(w * h * 4);
  renderer.readRenderTargetPixels(target, 0, 0, w, h, raw);
  renderer.setRenderTarget(null);
  renderer.setClearColor(color, alpha);
  target.dispose();
  scene.remove(craft.root);

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d");
  if (!g) return "";
  const img = g.createImageData(w, h);
  const half = THREE.DataUtils.fromHalfFloat;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = ((h - 1 - y) * w + x) * 4;
      const o = (y * w + x) * 4;
      const a = Math.min(1, half(raw[i + 3]));
      for (let k = 0; k < 3; k += 1) {
        const v = a > 0 ? Math.max(0, half(raw[i + k])) / a : 0;
        img.data[o + k] = 255 * Math.min(1, (v / (1 + v * 0.45)) ** (1 / 2.2));
      }
      img.data[o + 3] = a * 255;
    }
  }
  g.putImageData(img, 0, 0);
  return canvas.toDataURL("image/png");
}
