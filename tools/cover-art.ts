/**
 * The cover, photographed in the game itself: three jets, their missiles and two support drones come out of the sunset
 * between real mountains of the game, over its sea. Not part of the game. With `npm run dev` running and the window set
 * to the size of the picture (device pixel ratio 1), call from the console on the start screen:
 *   const { makeCover } = await import("/tools/cover-art.ts"); makeCover(1600, 1000)
 * It returns a PNG data URL. The tall picture is makeCover(800, 1730).
 */
import * as THREE from "three";
import { TITLE } from "../src/game/edition";
import { comicWord } from "../src/game3d/logo";
import { DRONE_TIPS } from "../src/game3d/drones";

const NAME = TITLE.toUpperCase();

/** Across and up on the screen (-1 to 1), distance in jet lengths, roll. */
type Spot = readonly [number, number, number, number];

/* eslint-disable @typescript-eslint/no-explicit-any */
export function makeCover(w: number, h: number): string {
  const g = (window as any).__vectorline;
  const tall = h > w;
  cancelAnimationFrame(g.raf);
  g.setShip(0, 0);
  g.scale = 1;
  g.resize();
  // One still picture can afford full-size clouds and reflections.
  g.world.vapour.setSize(w, h);
  g.world.mirror.setSize(w, h);
  // Softer sun shafts than in flight, so the jets stay dark against the light.
  const air = g.rays.march.uniforms;
  for (const k of ["uGlow", "uLight"]) air[k] = { value: air[k].value.clone().multiplyScalar(0.34) };
  g.arrive = 1;
  g.spin = -0.3;
  g.goHome();
  g.pos.addScaledVector(g.vel.clone().normalize(), tall ? 1060 : 1080);
  g.fx.clear();
  g.vortices.clear();
  g.poster.plate.material.visible = false;
  g.poster.stale = false;

  const mates = [5, 1].map((model) => {
    const craft = g.hangar.player(model, 0);
    g.scene.add(craft.root);
    return craft;
  });
  const wings: Spot[] = tall ? [[-0.46, 0.6, 4.6, -0.5], [0.46, 0.7, 5.2, -0.4]] : [[-0.62, 0.56, 2.7, -0.5], [0.6, 0.72, 3.5, -0.4]];
  const drones: Spot[] = tall ? [[0.6, 0.47, 4.8, -0.25], [-0.62, 0.3, 5.4, -0.3]] : [[0.74, 0.02, 2.3, -0.25], [-0.74, 0.06, 2.8, -0.3]];

  const cam: THREE.PerspectiveCamera = g.camera;
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const o = new THREE.Vector3();
  const e = new THREE.Euler(0, 0, 0, "YXZ");
  g.moveCamera = (): void => {
    const view = g.menuView + Math.PI + (tall ? 0.14 : 0.1);
    const lift = 0.1;
    const d = g.craft.length * (tall ? 3 : 1.62);
    cam.position.set(g.pos.x + Math.sin(view) * Math.cos(lift) * d, g.pos.y + Math.sin(lift) * d, g.pos.z + Math.cos(view) * Math.cos(lift) * d);
    cam.up.set(0.06, 1, 0);
    cam.lookAt(g.pos);
    cam.fov = tall ? 52 : 46;
    cam.setViewOffset(w, h, 0, h * (tall ? 0.075 : 0.115), w, h);
  };
  const place = (at: Spot): void => {
    p.set(at[0], at[1], 0.5).applyMatrix4(cam.projectionMatrixInverse);
    p.multiplyScalar((at[2] * g.craft.length) / -p.z).applyMatrix4(cam.matrixWorld);
    q.setFromEuler(e.set(0.02, g.yaw, at[3]));
  };
  const pose = g.poster.pose.bind(g.poster);
  g.poster.pose = (...args: unknown[]): void => {
    pose(...args);
    mates.forEach((m, i) => {
      place(wings[i]);
      m.root.position.copy(p);
      m.root.quaternion.copy(q);
      g.flames(m, 1.6);
    });
    drones.forEach((at, i) => {
      place(at);
      g.drones.put(i, p, q, 0.6, "#ff2a1c", g.time);
      DRONE_TIPS.forEach((t, j) => g.vortices.trace(2 + i * 2 + j, o.copy(t).multiplyScalar(0.6).applyQuaternion(q).add(p), g.time, 0.6, 1.4));
    });
  };
  // Two seconds of flight, so smoke, wingtip air and light settle.
  for (let i = 0; i < 120; i += 1) g.step(1 / 60);

  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  const c = out.getContext("2d")!;
  c.filter = "contrast(1.14) saturate(1.22) brightness(0.96)";
  c.drawImage(g.view, 0, 0, w, h);
  c.filter = "none";
  // The name stands on darker water, clear of the start button and of the edges that pages crop away.
  const shade = c.createLinearGradient(0, h * 0.55, 0, h);
  shade.addColorStop(0, "rgba(18,6,14,0)");
  shade.addColorStop(1, "rgba(18,6,14,0.72)");
  c.fillStyle = shade;
  c.fillRect(0, 0, w, h);
  const d = [w * 0.007 + 4, h * 0.012 + 4] as const;
  const [first, second] = NAME.split(" ");
  if (tall) {
    comicWord(c, first, [[w * 0.09, h * 0.575], [w * 0.9, h * 0.555], [w * 0.88, h * 0.685], [w * 0.08, h * 0.695]], d);
    comicWord(c, second, [[w * 0.12, h * 0.704], [w * 0.93, h * 0.697], [w * 0.9, h * 0.828], [w * 0.1, h * 0.818]], d);
  } else comicWord(c, NAME, [[w * 0.12, h * 0.615], [w * 0.88, h * 0.585], [w * 0.87, h * 0.822], [w * 0.11, h * 0.812]], d);
  return out.toDataURL("image/png");
}
