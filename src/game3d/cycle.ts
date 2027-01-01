/**
 * Puts a motorbike together: lacquered panels, one material for every machined part, and the
 * things that move on their own – bar, fork, swingarm, wheels, brake light, and the rider.
 */
import * as THREE from "three";
import type { ShipColorway } from "../game/vector";
import type { BoatRig } from "./boat";
import { detail } from "./detail";
import { cricket, imp, mesa } from "./dirtbikes";
import { baron, dune, nomad, rosso, vipera, volt, type Lamp, type Machine, merged } from "./motorbikes";
import { apex, margrave, marlin } from "./racebikes";
import { KINDS, type G, type Made, type P, type Welded } from "./plate";
import { Rider, wear, type Helm, type Motion } from "./rider";
import { castOf, DIALS, FORM, GAUGES, lacquer, LIVERY, type Shape } from "./shipyard";
import { traceUniforms } from "./varnish";

const V3 = THREE.Vector3;
/** Bikes are modelled large; this brings them next to the cars. */
export const BIKE_SCALE = 0.46;

/** What the road does to the machine. */
export interface Ride {
  /** Turn of both wheels in radians. */
  front: number;
  rear: number;
  /** Radians per second, for the blur of the spokes. */
  whirl: number;
  /** How far the springs are pressed, 0 to 1; below 0 the wheel hangs. */
  dive: number;
  squat: number;
  /** -1 to 1. */
  bar: number;
  brake: number;
}

/** A piece that can come off: triangles of a mesh, and where that mesh stands. */
export interface Loose {
  geo: G;
  start: number;
  count: number;
  material: THREE.Material;
  from: THREE.Object3D;
  box: THREE.Box3;
}

export interface CycleRig extends BoatRig {
  ride: Ride;
  /** Every part of the machine, for a crash. */
  pieces(): Loose[];
  /** Everyone and everything that is drawn; hidden once it lies in pieces. */
  whole: THREE.Group;
  /** The one who rides, apart from the machine. */
  pilot: THREE.Object3D;
  /** Headlights and brake light in the machine's own space. */
  beams: THREE.Vector3[];
  stop: THREE.Vector3;
}

const YARD: Record<string, () => Machine> = { mb1: rosso, mb2: dune, mb3: vipera, mb4: nomad, mb5: baron, mb6: volt, mb7: cricket, mb8: mesa, mb9: imp, mb10: apex, mb11: margrave, mb12: marlin };

interface Paint {
  /** Colours it leaves the factory in, worn with the first skin. */
  trim: readonly [string, string, string, string];
  glow: string;
  /** Frame and wheels: in factory colours, and what they take from other skins (index into the trim). */
  frame: string;
  takes: 0 | 1 | 2 | 3;
  sweep: [number, number, number, number];
  line: [number, number];
  suit: string;
  /** Helmet takes the bright colour. */
  shell: 0 | 1;
}
const PAINT: Record<string, Paint> = {
  mb1: { trim: ["#c20d17", "#f3f1ea", "#17191d", "#f3f1ea"], glow: "#ff6a4a", frame: "#c20d17", takes: 1, sweep: [-1.0, 0.9, 0.42, 1.5], line: [0.62, 0.035], suit: "#1a1b1f", shell: 0 },
  mb2: { trim: ["#ffc814", "#16181c", "#f4f2ea", "#e8390f"], glow: "#ffd76a", frame: "#16181c", takes: 1, sweep: [-0.75, -0.9, 0.5, 2.2], line: [1.66, 0.03], suit: "#e9e6da", shell: 0 },
  mb3: { trim: ["#2b2e35", "#a4e61e", "#a4e61e", "#f2f4ee"], glow: "#c4ff5a", frame: "#8fd414", takes: 1, sweep: [-0.8, 0.8, 0.3, 2.2], line: [0.5, 0.03], suit: "#202329", shell: 1 },
  mb4: { trim: ["#ece9df", "#1b4fa6", "#d3141b", "#15181d"], glow: "#9fd4ff", frame: "#c8151b", takes: 1, sweep: [-1.3, 0.7, 0.5, 2.2], line: [2.02, 0.03], suit: "#5d6156", shell: 0 },
  mb5: { trim: ["#3c0c13", "#d9b25e", "#d9b25e", "#f3e3bd"], glow: "#ffcf8a", frame: "#0d0e11", takes: 0, sweep: [-0.62, 0.5, 0.05, 2.2], line: [2.08, 0.018], suit: "#241a16", shell: 0 },
  mb6: { trim: ["#dfe5ec", "#14171d", "#19d8f0", "#19d8f0"], glow: "#48e4ff", frame: "#16191f", takes: 1, sweep: [-0.5, -0.8, 0.46, 1.7], line: [0.5, 0.03], suit: "#171b22", shell: 0 },
  mb7: { trim: ["#12a58c", "#f4f2ea", "#14161a", "#ff7a1a"], glow: "#7dffe0", frame: "#eef0ec", takes: 1, sweep: [-0.7, -0.9, 0.5, 2.2], line: [1.7, 0.03], suit: "#eceae2", shell: 0 },
  mb8: { trim: ["#e7dfcc", "#0c5f73", "#ff5a1c", "#15181d"], glow: "#8fe6ff", frame: "#0c5f73", takes: 1, sweep: [-0.9, 0.9, 0.45, 2.1], line: [1.5, 0.035], suit: "#4b5560", shell: 0 },
  mb9: { trim: ["#8a1496", "#f4f2ea", "#ffd52e", "#16181c"], glow: "#ff9ae8", frame: "#ffd52e", takes: 2, sweep: [-0.6, -0.8, 0.48, 2.2], line: [2.3, 0.025], suit: "#1c1a26", shell: 0 },
  mb10: { trim: ["#0f57d0", "#f2f4f7", "#ff3b1f", "#f5d020"], glow: "#7db8ff", frame: "#1a1c22", takes: 1, sweep: [-1.0, 0.8, 0.45, 1.5], line: [1.1, 0.045], suit: "#102a66", shell: 0 },
  mb11: { trim: ["#0f3d2b", "#eadfc2", "#d9b25e", "#eadfc2"], glow: "#ffe0a0", frame: "#c9cdd2", takes: 1, sweep: [-0.3, 0.3, 0.3, 2.3], line: [2.34, 0.02], suit: "#2a1c14", shell: 1 },
  mb12: { trim: ["#c6ced6", "#10233c", "#ff7a1a", "#10233c"], glow: "#ffb070", frame: "#14171c", takes: 1, sweep: [-0.8, 0.6, 0.4, 1.9], line: [1.28, 0.03], suit: "#15181f", shell: 0 },
};

const machines = new Map<string, Machine>();
/** Lamps of one colour become one drawing job. */
const bundle = (list: readonly Lamp[]): Lamp[] => {
  const same = new Map<string, Lamp[]>();
  for (const l of list) same.set(`${l[1]} ${l[2]}`, [...(same.get(`${l[1]} ${l[2]}`) ?? []), l]);
  return [...same.values()].map((l): Lamp => (l.length > 1 ? [merged(l.map(([g]) => g)), l[0][1], l[0][2]] : l[0]));
};
const machineOf = (id: string): Machine => {
  let m = machines.get(id);
  if (!m) {
    const made = (YARD[id] ?? rosso)();
    machines.set(id, (m = { ...made, lamps: bundle(made.lamps), steerLamps: bundle(made.steerLamps) }));
  }
  return m;
};

/** In the menu the pieces fly in one after another and are bolted on. */
export const FLY = `float late = clamp(uForm * 2.1 - aTag.x * 0.05 - 0.06, 0.0, 1.0); late = 1.0 - late; vec3 transformed = position + aFly * late * late * (1.0 + late);`;

/** Colour, roughness and metalness of every kind of part, and a little life on each. */
function hardware(frame: THREE.Color, noise: THREE.IUniform): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ envMapIntensity: 0.95 });
  // black, alu, chrome, titan, rubber, frame, gold, carbon, disc, red, seat, dull
  const tone = ["#101216", "#a9adb3", "#e6e9ed", "#a48b74", "#0d0d0e", "#ffffff", "#b5842c", "#0c0d10", "#8f949b", "#b01219", "#121316", "#3f434a"].map((c) => new THREE.Color(c));
  tone[5] = frame;
  const feel = [[0.42, 0.35], [0.3, 1], [0.07, 1], [0.28, 1], [0.86, 0], [0.3, 0.35], [0.3, 0.95], [0.24, 0.2], [0.24, 1], [0.34, 0.15], [0.7, 0], [0.5, 0.75]].map(([r, k]) => new THREE.Vector2(r, k));
  m.customProgramCacheKey = () => "bike-metal";
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uKind: { value: tone }, uFeel: { value: feel }, uNoise: noise, uForm: FORM });
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 aFly; attribute vec2 aTag; uniform float uForm; varying vec3 vPart; varying float vKind;")
      .replace("#include <begin_vertex>", `${FLY} vPart = position; vKind = aTag.y;`);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vPart; varying float vKind; uniform vec3 uKind[${KINDS}]; uniform vec2 uFeel[${KINDS}]; uniform sampler2D uNoise;`)
      .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>
        {
          int kind = int(vKind + 0.5); vec3 c = uKind[kind]; vec2 feel = uFeel[kind];
          float big = texture2D(uNoise, vPart.zy * 0.31 + vPart.x * 0.2).b, small = texture2D(uNoise, vPart.zy * 2.3 + vPart.x * 1.7).a;
          if (kind == 3) {
            /* Heat tints the steel: straw near the engine, then purple and blue, pale again further back. */
            float t = clamp((vPart.z + 1.0) * 0.55 + (big - 0.5) * 0.5, 0.0, 1.0);
            c = mix(vec3(0.42, 0.24, 0.1), vec3(0.32, 0.16, 0.34), smoothstep(0.0, 0.28, t)); c = mix(c, vec3(0.16, 0.22, 0.46), smoothstep(0.24, 0.46, t)); c = mix(c, uKind[3], smoothstep(0.42, 0.78, t));
            feel.x += (small - 0.5) * 0.14;
          } else if (kind == 4) { c *= 0.8 + 0.5 * small; c += vec3(0.05, 0.042, 0.03) * smoothstep(0.52, 0.72, big); }
          else if (kind == 7) {
            vec2 g = vec2(vPart.z + vPart.x, vPart.y + vPart.z * 0.3) * 15.0, id = floor(g), e = fract(g) - 0.5; float over = step(mod(id.x + id.y, 4.0), 1.5), far = clamp(1.3 - max(fwidth(g.x), fwidth(g.y)) * 1.7, 0.0, 1.0);
            c *= mix(1.6, over > 0.5 ? 0.8 + 1.4 * (1.0 - 4.0 * e.x * e.x) : 0.9 + 3.2 * (1.0 - 4.0 * e.y * e.y), far);
          } else if (kind == 8) { feel.x += 0.16 * (small - 0.5); c *= 0.8 + 0.4 * texture2D(uNoise, vec2(length(vPart.yz) * 6.0, 0.2)).a; }
          else if (kind == 10) {
            /* Quilted cover with a coloured thread. */
            float q = abs(fract((vPart.z + abs(vPart.x) * 0.9) * 5.0) - 0.5), f = fwidth(vPart.z) * 5.0; c = mix(c, uKind[5] * 0.6 + 0.02, 1.0 - smoothstep(0.03, 0.03 + f + 0.01, q)); c *= 0.8 + 0.4 * small;
          } else { c *= 0.9 + 0.2 * small; feel.x += (big - 0.5) * 0.12; }
          diffuseColor.rgb = c; roughnessFactor = clamp(feel.x, 0.04, 1.0); metalnessFactor = feel.y;
        }`);
  };
  return m;
}

/** Spokes at speed: a grey veil with streaks round the hub. */
const veil = (): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ color: "#1c1f24", transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });

export function buildCycle(id: string, way: ShipColorway, color: number, world: Record<string, THREE.IUniform>, make: (key: string, make: () => THREE.Material) => THREE.Material): { root: THREE.Group; rig: CycleRig; pipes: P[]; pipe: number; tips: THREE.Vector3[]; length: number; glow: string } {
  const s = machineOf(id);
  const look = PAINT[id] ?? PAINT.mb1;
  const own = color === 0;
  const trim = own ? look.trim : way.trim;
  const glow = own ? look.glow : way.glow;
  const u = traceUniforms(world);
  const [base, stripe, edge, lip] = trim.map((c) => new THREE.Color(c));
  const frameTone = new THREE.Color(own ? look.frame : trim[look.takes]);
  const hide = new THREE.Color("#1a1b1f");
  const extra = { uStripe: { value: stripe }, uEdge: { value: edge }, uLip: { value: lip }, uSweep: { value: new THREE.Vector4(...look.sweep) }, uLine: { value: new THREE.Vector2(...look.line) }, uDeck: { value: 0 } };
  const paint = make(`bikePaint${id}${color}`, () => lacquer(new THREE.MeshStandardMaterial({ metalness: 0.18, roughness: 0.3, envMapIntensity: 0.75 }), "bike", { u, form: FORM, paint: base, hide, cast: castOf(s as unknown as Shape, base, hide, stripe, lip), coat: 0.95, body: LIVERY, art: way.art, extra, kit: FLY }));
  const metal = make(`bikeMetal${id}${color}`, () => hardware(frameTone, u.uNoise));
  const cloth = make(`bikeRider${id}${color}`, () => wear({ suit: look.suit, skin: "#8a5a3e", vest: base, shell: look.shell ? stripe : base, accent: look.shell ? base : stripe }, u.uNoise));

  const root = new THREE.Group();
  const whole = new THREE.Group();
  whole.scale.setScalar(BIKE_SCALE);
  root.add(whole);
  /** Everything the springs carry. */
  const sprung = new THREE.Group();
  whole.add(sprung);
  const loose: Loose[] = [];
  const lay = (to: THREE.Object3D, m: Made): void => {
    const put = (w: Welded | null, mat: THREE.Material): void => {
      if (!w) return;
      const o = new THREE.Mesh(w.geo, mat);
      o.receiveShadow = true;
      // On a phone small parts keep their shadow to themselves.
      if (!w.geo.boundingSphere) w.geo.computeBoundingSphere();
      o.castShadow = !detail.phone || w.geo.boundingSphere!.radius > 0.75;
      to.add(o);
      for (const [piece, [start, count]] of w.ranges) loose.push({ geo: w.geo, start, count, material: mat, from: o, box: m.boxes[piece] });
    };
    put(m.metal, metal);
    put(m.skin, paint);
  };
  const shine = (to: THREE.Object3D, list: readonly Lamp[]): void => {
    for (const [g, c, power] of list) to.add(new THREE.Mesh(g, make(`bikeLamp${c === "glow" ? glow : c}${power}`, () => new THREE.MeshBasicMaterial({ color: new THREE.Color(c === "glow" ? glow : c).multiplyScalar(power) }))));
  };
  /** A group that turns about a point while its contents keep the coordinates of the machine. */
  const hinge = (to: THREE.Object3D, at: P): [THREE.Group, THREE.Group] => {
    const [out, held] = [new THREE.Group(), new THREE.Group()];
    out.position.set(...at);
    held.position.set(...at).negate();
    out.add(held);
    to.add(out);
    return [out, held];
  };
  lay(sprung, s.frame);
  shine(sprung, s.lamps);
  const [helm, held] = hinge(sprung, s.helm.at);
  lay(held, s.steer);
  shine(held, s.steerLamps);
  const lower = new THREE.Group();
  held.add(lower);
  lay(lower, s.fork);
  const [fy, fz, fr] = s.axles[0];
  const [ry, rz, rr] = s.axles[1];
  const wheelAt = (to: THREE.Object3D, at: P, m: Made, rim?: G): THREE.Group => {
    const w = new THREE.Group();
    w.position.set(...at);
    to.add(w);
    lay(w, m);
    if (rim) shine(w, [[rim, "glow", 3.4]]);
    return w;
  };
  const front = wheelAt(lower, [0, fy, fz], s.front, s.rims[0]);
  const [swing, armHeld] = hinge(sprung, [0, s.pivot[0], s.pivot[1]]);
  lay(armHeld, s.arm);
  const rear = wheelAt(armHeld, [0, ry, rz], s.rear, s.rims[1]);
  const mist = veil();
  const disc = new THREE.RingGeometry(0.2, 1, detail.phone ? 24 : 40).rotateY(Math.PI / 2);
  if (s.rims.length === 0) for (const [w, r] of [[front, fr], [rear, rr]] as const) for (const x of detail.phone ? [0] : [-0.05, 0.05]) {
    const o = new THREE.Mesh(disc, mist);
    o.scale.setScalar(r - 0.27);
    o.position.x = x;
    w.add(o);
  }
  const face = new THREE.Mesh(s.dials, make("boatDials", () => new THREE.ShaderMaterial({ uniforms: { uRead: { value: GAUGES }, uLamp: { value: new THREE.Color("#ffb45e") } }, vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", fragmentShader: DIALS })));
  (s.loose ? held : sprung).add(face);
  if (s.glass) {
    const pane = new THREE.Mesh(s.glass, make("bikeGlass", () => new THREE.MeshPhysicalMaterial({ color: "#5a6a78", roughness: 0.04, metalness: 0.2, transparent: true, opacity: 0.34, forceSinglePass: detail.phone, envMapIntensity: 1.8, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide })));
    pane.renderOrder = 2;
    sprung.add(pane);
  }
  const stopMat = new THREE.MeshBasicMaterial({ color: "#ff2a14" });
  const stopLamp = new THREE.Mesh(s.stop, stopMat);
  sprung.add(stopLamp);
  s.stop.computeBoundingBox();
  // Extras is what a boat hides while it is still boxes; a bike keeps everything in it.
  const extras = new THREE.Group();
  sprung.add(extras);
  const gun = new THREE.Group();
  gun.position.set(...s.gunAt);
  extras.add(gun);
  const pilot = new THREE.Group();
  const grip = { at: s.helm.at, axis: s.helm.axis, swing: s.helm.swing } as Helm;
  const rider = new Rider(s.crew, grip, cloth);
  pilot.add(rider.body);
  extras.add(pilot, rider.hands);
  const axis = new V3(...s.helm.axis);
  const ride: Ride = { front: 0, rear: 0, whirl: 0, dive: 0, squat: 0, bar: 0, brake: 0 };
  const arm = rz - s.pivot[1];
  const base2 = rz - fz;

  const live = (dt: number, m: Motion): void => {
    const [d, q] = [ride.dive * s.travel[0], ride.squat * s.travel[1]];
    // The springs give way: body down and wheels up by as much.
    sprung.position.y = -(d + q) / 2;
    sprung.rotation.x = (q - d) / base2;
    lower.position.copy(axis).multiplyScalar(d / axis.y);
    swing.rotation.x = -q / arm;
    rider.update(dt, { ...m, bar: ride.bar });
    helm.quaternion.setFromAxisAngle(axis, rider.turned);
    front.rotation.x = -ride.front;
    rear.rotation.x = -ride.rear;
    mist.opacity = Math.min(0.62, Math.max(0, ride.whirl - 14) * 0.02);
    const k = 1.6 + 9 * ride.brake;
    stopMat.color.setRGB(k, k * 0.09, k * 0.04);
  };
  live(0, { steer: 0, speed: 0, burn: 0, air: 0, slam: 0, vy: 0, pitch: 0, roll: 0, time: 0 });
  const k = BIKE_SCALE;
  const small = ([x, y, z]: P): P => [x * k, y * k, z * k];
  return {
    root, pipes: s.pipes.map(small), pipe: s.pipe * k, tips: s.tips.map((t) => new V3(...small(t))), length: 5.4 * k, glow,
    rig: {
      gun, extras, live, ride, whole, pilot, pieces: () => loose,
      beams: s.beams.map((b) => new V3(...small(b))), stop: s.stop.boundingBox!.getCenter(new V3()).multiplyScalar(k),
      inside: (eyes) => {
        pilot.visible = !eyes;
        rider.eyes = eyes;
      },
      dispose: () => {
        rider.dispose();
        mist.dispose();
        disc.dispose();
        stopMat.dispose();
      },
    },
  };
}

export function disposeCycles(): void {
  for (const s of machines.values()) {
    for (const m of [s.frame, s.steer, s.fork, s.front, s.arm, s.rear]) for (const w of [m.metal, m.skin]) w?.geo.dispose();
    for (const g of [s.dials, s.stop, s.crew.skin, s.crew.hands, ...s.rims, ...[...s.lamps, ...s.steerLamps].map(([l]) => l), ...(s.glass ? [s.glass] : [])]) g.dispose();
  }
  machines.clear();
}

/** A wheel in the finished machine: axle height and place along it, and the outline of its tyre as [radius, half width]. */
interface Foot {
  y: number;
  z: number;
  rim: ReadonlyArray<readonly [number, number]>;
}
const standing = new Map<string, readonly [Foot, Foot]>();
/** The points of a tyre that can touch the road, one for every way it may lean. */
const outline = (m: Made): Array<readonly [number, number]> => {
  const p = m.metal!.geo.getAttribute("position");
  const out = new Map<number, readonly [number, number]>();
  for (let i = 0; i < 14; i += 1) {
    const [c, s] = [Math.cos(i * 0.1), Math.sin(i * 0.1)];
    let [best, at] = [-1, 0];
    for (let j = 0; j < p.count; j += 1) {
      const far = Math.hypot(p.getY(j), p.getZ(j)) * c + Math.abs(p.getX(j)) * s;
      if (far > best) [best, at] = [far, j];
    }
    out.set(at, [Math.hypot(p.getY(at), p.getZ(at)) * BIKE_SCALE, Math.abs(p.getX(at)) * BIKE_SCALE]);
  }
  return [...out.values()];
};
const feetOf = (id: string): readonly [Foot, Foot] => {
  let f = standing.get(id);
  if (!f) {
    const s = machineOf(id);
    const foot = (i: 0 | 1, m: Made): Foot => ({ y: s.axles[i][0] * BIKE_SCALE, z: s.axles[i][1] * BIKE_SCALE, rim: outline(m) });
    standing.set(id, (f = [foot(0, s.front), foot(1, s.rear)]));
  }
  return f;
};

/**
 * How far a machine has to be lifted so that its lower tyre just touches what is under it. Front wheel up or
 * nose down it turns about its middle, which would push the other wheel into the road.
 */
export function stand(id: string, at: THREE.Vector3, turn: THREE.Quaternion, floor: (x: number, z: number) => number, flying: boolean): number {
  AXLE.set(1, 0, 0).applyQuaternion(turn);
  // A wheel that lies over reaches less far down, and stands on the round shoulder of its tyre.
  const side = Math.abs(AXLE.y);
  const flat = Math.sqrt(Math.max(0, 1 - side * side));
  let up = -Infinity;
  for (const f of feetOf(id)) {
    HUB.set(0, f.y, f.z).applyQuaternion(turn);
    let down = 0;
    for (const [r, w] of f.rim) down = Math.max(down, r * flat + w * side);
    up = Math.max(up, floor(at.x + HUB.x, at.z + HUB.z) - (at.y + HUB.y - down));
  }
  return flying ? Math.max(0, up) : Math.max(-0.06, up);
}
const AXLE = new V3();
const HUB = new V3();

/** Eyes of the rider in the finished size. */
export const cycleEye = (id: string): P => {
  const [x, y, z] = machineOf(id).eye;
  return [x, y, z];
};
