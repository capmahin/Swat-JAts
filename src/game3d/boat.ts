/** Puts the craft of the water fleet together: shape, paint, varnish, gauges, gun and crew. */
import * as THREE from "three";
import { detail } from "./detail";
import { hopper, mako, wasp } from "./jetskis";
import { riptide } from "./riptide";
import { castOf, DIALS, FORM, GAUGES, LEATHER, lacquer, LIVERY, SIDES, SKIN, WOOD, type G, type P, type Shape } from "./shipyard";
import { bulwark, manta, stiletto } from "./speedboats";
import { traceUniforms } from "./varnish";

export { FORM, GAUGES } from "./shipyard";

export interface BoatRig {
  /** Turns with the aim. */
  gun: THREE.Object3D;
  extras: THREE.Object3D;
  /** Hidden while the player looks through their eyes. Riders of jet skis lean with it. */
  pilot: THREE.Object3D;
}

const YARD: Record<string, () => Shape> = { sb1: riptide, sb2: stiletto, sb3: manta, sb4: bulwark, js1: wasp, js2: mako, js3: hopper };

/** Paint schemes of the newer craft. `sweep`: where the bright band starts, its slope, its width and the height it is measured from. `line`: height and half thickness of the line at the water. */
interface Look {
  sweep: [number, number, number, number];
  line: [number, number];
  /** 0 carbon, 1 foam. */
  deck: number;
  hide: string;
  shell?: number;
}
const LOOKS: Record<string, Look> = {
  sb2: { sweep: [-7.6, 1.5, 4.6, 1.2], line: [0.3, 0.05], deck: 0, hide: "#c9ccd2" },
  sb3: { sweep: [-6.4, -1.4, 3.4, 1.1], line: [0.34, 0.06], deck: 0, hide: "#d7d2c6" },
  sb4: { sweep: [-7.2, -0.7, 1.7, 1.6], line: [0.5, 0.09], deck: 1, hide: "#6e6a5e" },
  js1: { sweep: [-1.9, -1.3, 1.5, 0.5], line: [0.06, 0.03], deck: 1, hide: "#3a3f49" },
  js2: { sweep: [-2.6, 1.2, 2.3, 0.5], line: [0.08, 0.035], deck: 1, hide: "#4a4038", shell: 1 },
  js3: { sweep: [-1.2, -1.0, 1.1, 0.5], line: [0.06, 0.028], deck: 1, hide: "#3a3f49" },
};
/** Materials that read the shape they lie on. */
const OWN = /^boat(Side|Wood|Hide|Paint|Bottom)/;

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
export function buildVessel(id: string, trim: readonly [string, string, string, string], color: number, world: Record<string, THREE.IUniform>, make: (key: string, make: () => THREE.Material) => THREE.Material): { root: THREE.Group; rig: BoatRig; pipes: P[]; pipe: number; tips: THREE.Vector3[]; length: number } {
  const s = shapeOf(id);
  const look = LOOKS[id];
  // Paint reads the shape it lies on, so every craft has its own; plain metal is shared.
  const mat = (key: string, f: () => THREE.Material): THREE.Material => make(OWN.test(key) ? `${id}${key}` : key, f);
  const root = new THREE.Group();
  const extras = new THREE.Group();
  const form = FORM;
  const u = traceUniforms(world);
  const [base, stripe, edge, lip] = trim.map((c) => new THREE.Color(c));
  const hide = new THREE.Color(look?.hide ?? "#d9c3a0");
  const cast = castOf(s, base, hide);
  const below = look ? base.clone().multiplyScalar(0.55) : stripe;
  const extra = { uStripe: { value: stripe }, uEdge: { value: edge }, uLip: { value: lip }, uSweep: { value: new THREE.Vector4(...(look?.sweep ?? [0, 0, 1, 0])) }, uLine: { value: new THREE.Vector2(...(look?.line ?? [0, 0])) }, uDeck: { value: look?.deck ?? 0 } };
  const add = (to: THREE.Group, g: G, m: THREE.Material, shadow = true): THREE.Mesh | null => {
    if (!g.getAttribute("position")) return null;
    const o = new THREE.Mesh(g, m);
    o.castShadow = o.receiveShadow = shadow;
    to.add(o);
    return o;
  };
  const std = (p: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ envMapIntensity: 0.7, ...p });
  const side = mat(`boatSide${color}`, () => lacquer(std({ metalness: 0.1 }), look ? "livery" : "side", { u, form, paint: base, hide, cast, coat: 0.95, body: look ? LIVERY : SIDES, extra }));
  const wood = mat(`boatWood${color}`, () => (look ? lacquer(std({}), look.deck ? "foam" : "carbon", { u, form, paint: base, hide, cast, coat: look.deck ? 0.35 : 0.95, body: SKIN, extra }) : lacquer(std({}), "wood", { u, form, paint: base, hide, cast, coat: 1, body: WOOD })));
  const leather = mat(`boatHide${color}`, () => lacquer(std({ side: THREE.DoubleSide }), "hide", { u, form, paint: base, hide, cast, coat: 0.18, body: LEATHER }));
  const paint = mat(`boatPaint${color}`, () => lacquer(std({ metalness: 0.1, roughness: 0.32 }), look ? "trim" : "paint", { u, form, paint: base, hide, cast, coat: 0.95, body: look ? TRIM : "{ diffuseColor.rgb = mix(uPaint, uStripe, smoothstep(0.5, 0.52, fract(vObj.x * 0.42 + 0.29)) * step(vObj.y, 3.2) * step(abs(vObj.x), 1.21) + step(3.55, vObj.y)); }", extra }));
  const bottom = mat(`boatBottom${color}`, () => lacquer(std({ color: below, roughness: 0.45 }), "bottom", { u, form, paint: below, hide, cast, coat: 0.6 }));
  const by = [side, bottom, wood, leather, paint];
  s.hull.forEach((g, i) => i < 5 && add(root, g, by[i]));
  s.fit.forEach((g, i) => i < 5 && add(extras, g, by[i]));
  // The gauges lie on the sloping face of the dashboard, towards the driver.
  add(extras, s.dials, mat("boatDials", () => new THREE.ShaderMaterial({ uniforms: { uRead: { value: GAUGES }, uLamp: { value: new THREE.Color("#ffb45e") } }, vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", fragmentShader: DIALS })), false);
  add(extras, s.chrome, mat("boatChrome", () => std({ color: "#dfe3e8", roughness: 0.09, metalness: 1, envMapIntensity: 1.25, side: THREE.DoubleSide })));
  add(extras, s.dark, mat("boatDark", () => std({ color: "#0e1116", roughness: 0.55, metalness: 0.4, side: THREE.DoubleSide })));
  const pilot = new THREE.Group();
  const crew = s.rider ? new THREE.Group() : pilot;
  if (s.rider) {
    // A rider leans around the seat, so the body hangs on a point there.
    const [x, y, z] = s.rider.at;
    pilot.position.set(x, y, z);
    crew.position.set(-x, -y, -z);
    pilot.add(crew);
    const gloss = (key: string, c: THREE.Color, roughness: number): THREE.Material => mat(`${key}${color}_${look?.shell ?? 0}`, () => std({ color: c, roughness, envMapIntensity: 1 }));
    add(crew, s.rider.vest, gloss("skiVest", stripe, 0.6));
    add(crew, s.rider.shell, gloss("skiShell", look?.shell === 1 ? lip : base, 0.16));
    add(crew, s.rider.visor, mat("skiVisor", () => std({ color: "#11151c", roughness: 0.05, metalness: 1, envMapIntensity: 1.6 })));
  }
  extras.add(pilot);
  if (s.arms) add(extras, s.arms, mat("boatArms", () => std({ color: "#1c222c", roughness: 0.38, side: THREE.DoubleSide })));
  add(crew, s.pilot, mat("boatPilot", () => std({ color: "#1c222c", roughness: 0.38 })));
  add(extras, s.base, mat("boatDark", () => std({})));
  const gun = new THREE.Group();
  gun.position.set(...s.gunAt);
  gun.scale.setScalar(s.gunSize);
  add(gun, s.gun, mat("boatGun", () => std({ color: "#3b4149", roughness: 0.36, metalness: 0.85 })));
  extras.add(gun);
  const glass = s.glass && add(extras, s.glass, mat("boatGlass", () => new THREE.MeshPhysicalMaterial({ color: "#9cc6ea", roughness: 0.03, metalness: 0.2, transparent: true, opacity: 0.24, forceSinglePass: detail.phone, envMapIntensity: 2.2, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide })), false);
  if (glass) glass.renderOrder = 2;
  for (const [g, c] of s.lamps) add(extras, g, mat(`boatLamp${c}`, () => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(7) })), false);
  root.add(extras);
  return { root, rig: { gun, extras, pilot }, pipes: s.pipes, pipe: s.pipe, tips: s.tips.map((t) => new THREE.Vector3(...t)), length: s.length };
}

export function disposeBoats(): void {
  for (const s of shapes.values()) {
    const { rider, glass, arms } = s;
    for (const g of [...s.hull, ...s.fit, s.chrome, s.dark, s.dials, s.pilot, s.base, s.gun, ...s.lamps.map(([l]) => l), ...(rider ? [rider.vest, rider.shell, rider.visor] : []), ...(glass ? [glass] : []), ...(arms ? [arms] : [])]) g.dispose();
  }
  shapes.clear();
}
