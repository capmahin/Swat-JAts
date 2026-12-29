/** Puts the craft of the water fleet together: shape, paint, varnish, gauges, gun and crew. */
import * as THREE from "three";
import type { ShipColorway } from "../game/vector";
import { detail } from "./detail";
import { hopper, mako, wasp } from "./jetskis";
import { Rider, wear, type Motion } from "./rider";
import { riptide } from "./riptide";
import { castOf, DIALS, FORM, GAUGES, LEATHER, lacquer, LIVERY, SIDES, SKIN, WOOD, type G, type P, type Shape } from "./shipyard";
import { bulwark, manta, stiletto } from "./speedboats";
import { traceUniforms } from "./varnish";

export { FORM, GAUGES } from "./shipyard";

export interface BoatRig {
  /** Turns with the aim. */
  gun: THREE.Object3D;
  extras: THREE.Object3D;
  /** Looks through the eyes of the one at the helm, whose body is hidden then but not the forearms, or from outside again. */
  inside(eyes: P | null): void;
  /** Moves the crew and turns the handlebar or wheel. */
  live(dt: number, m: Motion): void;
  dispose(): void;
}

const YARD: Record<string, () => Shape> = { sb1: riptide, sb2: stiletto, sb3: manta, sb4: bulwark, js1: wasp, js2: mako, js3: hopper };

/** Paint schemes of the newer craft. `sweep`: where the bright band starts, its slope, its width and the height it is measured from. `line`: height and half thickness of the line at the water. */
interface Look {
  sweep: [number, number, number, number];
  line: [number, number];
  /** 0 carbon, 1 foam. */
  deck: number;
  hide: string;
  /** 1: the helmet takes the bright colour. */
  shell?: number;
  suit?: string;
  skin?: string;
}
const LOOKS: Record<string, Look> = {
  sb2: { sweep: [-7.6, 1.5, 4.6, 1.2], line: [0.3, 0.05], deck: 0, hide: "#c9ccd2", suit: "#262b34" },
  sb3: { sweep: [-6.4, -1.4, 3.4, 1.1], line: [0.34, 0.06], deck: 0, hide: "#d7d2c6", suit: "#b9bec6", shell: 1 },
  sb4: { sweep: [-7.2, -0.7, 1.7, 1.6], line: [0.5, 0.09], deck: 1, hide: "#6e6a5e", suit: "#2f3630" },
  js1: { sweep: [-1.9, -1.3, 1.5, 0.5], line: [0.06, 0.03], deck: 1, hide: "#3a3f49", suit: "#1c222c", skin: "#a8694a" },
  js2: { sweep: [-2.6, 1.2, 2.3, 0.5], line: [0.08, 0.035], deck: 1, hide: "#4a4038", shell: 1, suit: "#1c222c" },
  js3: { sweep: [-1.2, -1.0, 1.1, 0.5], line: [0.06, 0.028], deck: 1, hide: "#3a3f49", suit: "#20262f", skin: "#7d4b34" },
};
/** Materials that read the shape they lie on. */
const OWN = /^boat(Side|Wood|Hide|Paint|Bottom|Rider)/;

/** Fairings and wings: the base colour with one bright stripe along the middle. */
const TRIM = `{
  float w = fwidth(vObj.x) + 0.002, x = abs(vObj.x), a = 0.055 * uCrate.x;
  vec3 c = mix(uPaint, uStripe, 1.0 - smoothstep(a - w, a + w, abs(x - a * 2.4)));
  c = mix(c, uStripe, smoothstep(0.93, 0.95, x / (uCrate.x * 1.38)));
  diffuseColor.rgb = c * (0.9 + 0.2 * texture2D(uNoise, vObj.xz * 0.11).b);
}`;

const shapes = new Map<string, Shape>();
const shapeOf = (id: string): Shape => {
  let s = shapes.get(id);
  if (!s) shapes.set(id, (s = (YARD[id] ?? riptide)()));
  return s;
};

/** Builds a craft in one livery. Materials are kept by the hangar's own cache. */
export function buildVessel(id: string, way: ShipColorway, color: number, world: Record<string, THREE.IUniform>, make: (key: string, make: () => THREE.Material) => THREE.Material): { root: THREE.Group; rig: BoatRig; pipes: P[]; pipe: number; tips: THREE.Vector3[]; length: number } {
  const s = shapeOf(id);
  const look = LOOKS[id];
  // Paint reads the shape it lies on, so every craft has its own; plain metal is shared.
  const mat = (key: string, f: () => THREE.Material): THREE.Material => make(OWN.test(key) ? `${id}${key}` : key, f);
  const root = new THREE.Group();
  const extras = new THREE.Group();
  const form = FORM;
  const u = traceUniforms(world);
  const [base, stripe, edge, lip] = way.trim.map((c) => new THREE.Color(c));
  const hide = new THREE.Color(look?.hide ?? "#d9c3a0");
  const cast = castOf(s, base, hide, stripe, lip);
  const below = look ? base.clone().multiplyScalar(0.55) : stripe;
  const extra = { uStripe: { value: stripe }, uEdge: { value: edge }, uLip: { value: lip }, uSweep: { value: new THREE.Vector4(...(look?.sweep ?? [0, 0, 1, 0])) }, uLine: { value: new THREE.Vector2(...(look?.line ?? [0, 0])) }, uDeck: { value: look?.deck ?? 0 } };
  const art = way.art;
  const add = (to: THREE.Group, g: G, m: THREE.Material, shadow = true): THREE.Mesh | null => {
    if (!g.getAttribute("position")) return null;
    const o = new THREE.Mesh(g, m);
    o.castShadow = o.receiveShadow = shadow;
    to.add(o);
    return o;
  };
  const std = (p: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ envMapIntensity: 0.7, ...p });
  const side = mat(`boatSide${color}`, () => lacquer(std({ metalness: 0.1 }), look ? "livery" : "side", { u, form, paint: base, hide, cast, coat: 0.95, body: look ? LIVERY : SIDES, art, extra }));
  const wood = mat(`boatWood${color}`, () => (look ? lacquer(std({}), look.deck ? "foam" : "carbon", { u, form, paint: base, hide, cast, coat: look.deck ? 0.35 : 0.95, body: SKIN, extra }) : lacquer(std({}), "wood", { u, form, paint: base, hide, cast, coat: 1, body: WOOD })));
  const leather = mat(`boatHide${color}`, () => lacquer(std({ side: THREE.DoubleSide }), "hide", { u, form, paint: base, hide, cast, coat: 0.18, body: LEATHER }));
  const paint = mat(`boatPaint${color}`, () => lacquer(std({ metalness: 0.1, roughness: 0.32 }), look ? "trim" : "paint", { u, form, paint: base, hide, cast, coat: 0.95, body: look ? TRIM : "{ diffuseColor.rgb = mix(uPaint, uStripe, smoothstep(0.5, 0.52, fract(vObj.x * 0.42 + 0.29)) * step(vObj.y, 3.2) * step(abs(vObj.x), 1.21) + step(3.55, vObj.y)); }", art, extra }));
  const bottom = mat(`boatBottom${color}`, () => lacquer(std({ color: below, roughness: 0.45 }), "bottom", { u, form, paint: below, hide, cast, coat: 0.6 }));
  const by = [side, bottom, wood, leather, paint];
  s.hull.forEach((g, i) => i < 5 && add(root, g, by[i]));
  s.fit.forEach((g, i) => i < 5 && add(extras, g, by[i]));
  // The gauges lie on the sloping face of the dashboard, towards the driver.
  add(extras, s.dials, mat("boatDials", () => new THREE.ShaderMaterial({ uniforms: { uRead: { value: GAUGES }, uLamp: { value: new THREE.Color("#ffb45e") } }, vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", fragmentShader: DIALS })), false);
  add(extras, s.chrome, mat("boatChrome", () => std({ color: "#dfe3e8", roughness: 0.09, metalness: 1, envMapIntensity: 1.25, side: THREE.DoubleSide })));
  add(extras, s.dark, mat("boatDark", () => std({ color: "#0e1116", roughness: 0.55, metalness: 0.4, side: THREE.DoubleSide })));
  const pilot = new THREE.Group();
  const cloth = mat(`boatRider${color}`, () => wear({ suit: look?.suit ?? "#c9cbc8", skin: look?.skin ?? "#b87c58", vest: stripe, shell: look?.shell === 1 ? lip : base, accent: look?.shell === 1 ? base : lip }, u.uNoise));
  const crew = s.crew.map((b, i) => new Rider(b, s.helm, cloth, i * 2.1));
  for (const r of crew) {
    // Whoever sits next to the player stays in sight.
    (r === crew[0] ? pilot : extras).add(r.body);
    extras.add(r.hands);
  }
  extras.add(pilot);
  // Handlebar or wheel turn around their column.
  const helm = new THREE.Group();
  helm.position.set(...s.helm.at);
  const held = new THREE.Group();
  held.position.set(...s.helm.at).negate();
  helm.add(held);
  extras.add(helm);
  add(held, s.helm.chrome, mat("boatChrome", () => std({})));
  add(held, s.helm.dark, mat("boatDark", () => std({})));
  const axis = new THREE.Vector3(...s.helm.axis);
  const live = (dt: number, m: Motion): void => {
    for (const r of crew) r.update(dt, m);
    helm.quaternion.setFromAxisAngle(axis, crew[0].turned);
  };
  if (s.rings) add(extras, s.rings, mat("boatRing", () => std({ color: "#e8480f", roughness: 0.6 })));
  add(extras, s.base, mat("boatDark", () => std({})));
  const gun = new THREE.Group();
  gun.position.set(...s.gunAt);
  gun.scale.setScalar(s.gunSize);
  add(gun, s.gun, mat("boatGun", () => std({ color: "#3b4149", roughness: 0.36, metalness: 0.85 })));
  extras.add(gun);
  const glass = s.glass && add(extras, s.glass, mat("boatGlass", () => new THREE.MeshPhysicalMaterial({ color: "#9cc6ea", roughness: 0.03, metalness: 0.2, transparent: true, opacity: 0.24, forceSinglePass: detail.phone, envMapIntensity: 2.2, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide })), false);
  if (glass) glass.renderOrder = 2;
  for (const [g, c, power = 7] of s.lamps) add(extras, g, mat(`boatLamp${c === "glow" ? way.glow : c}${power}`, () => new THREE.MeshBasicMaterial({ color: new THREE.Color(c === "glow" ? way.glow : c).multiplyScalar(power) })), false);
  root.add(extras);
  return { root, rig: { gun, extras, live, inside: (eyes) => {
    pilot.visible = !eyes;
    crew[0].eyes = eyes;
  }, dispose: () => crew.forEach((r) => r.dispose()) }, pipes: s.pipes, pipe: s.pipe, tips: s.tips.map((t) => new THREE.Vector3(...t)), length: s.length };
}

export function disposeBoats(): void {
  for (const s of shapes.values()) {
    const { glass, helm, rings } = s;
    for (const g of [...s.hull, ...s.fit, s.chrome, s.dark, s.dials, helm.chrome, helm.dark, ...s.crew.flatMap((b) => [b.skin, b.hands]), s.base, s.gun, ...s.lamps.map(([l]) => l), ...(glass ? [glass] : []), ...(rings ? [rings] : [])]) g.dispose();
  }
  shapes.clear();
}
