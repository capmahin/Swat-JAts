/** Aircraft, monsters and props, all built from code. Aircraft point down -Z. */
import * as THREE from "three";
import { detail } from "./detail";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { craftKind, SHIP_COLORS, SHIP_JETS, skinFor } from "../game/vector";
import { buildJet, type JetParts } from "./airframes";
import { buildVessel, disposeBoats, type BoatRig } from "./boat";
import { buildCycle, disposeCycles, type CycleRig } from "./cycle";
import { numberTexture, type Surface } from "./textures";

type Ring = { z: number; w: number; h: number; y?: number; x?: number; e?: number };

/** Normalises attributes and lays the panel texture over the part. */
function finish(g: THREE.BufferGeometry, smooth = false): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  if (!smooth) out.computeVertexNormals();
  const p = out.getAttribute("position");
  const n = out.getAttribute("normal");
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i += 1) {
    const side = Math.abs(n.getX(i)) > 0.75;
    uv[i * 2] = (side ? p.getY(i) : p.getX(i)) / 9;
    uv[i * 2 + 1] = p.getZ(i) / 9;
  }
  out.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  for (const k of Object.keys(out.attributes)) if (!["position", "normal", "uv"].includes(k)) out.deleteAttribute(k);
  return out;
}

/** Skins a row of superellipse rings: fuselages, intakes, canopies. */
function loft(rings: readonly Ring[], seg = 22): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  for (const r of rings) {
    const k = 2 / (r.e ?? 2.4);
    for (let i = 0; i < seg; i += 1) {
      const a = (i / seg) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      pos.push((r.x ?? 0) + Math.sign(c) * Math.abs(c) ** k * r.w, (r.y ?? 0) + Math.sign(s) * Math.abs(s) ** k * r.h, r.z);
    }
  }
  for (let j = 0; j < rings.length - 1; j += 1) {
    for (let i = 0; i < seg; i += 1) {
      const a = j * seg + i;
      const b = j * seg + ((i + 1) % seg);
      idx.push(a, a + seg, b, b, a + seg, b + seg);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx.reverse());
  g.computeVertexNormals();
  return finish(g, true);
}

type Station = { p: readonly [number, number, number]; chord: number; t: number };

/** A flying surface between two stations with a sharp-edged aerofoil. `up` is its thickness axis. */
function blade(a: Station, b: Station, up: readonly [number, number, number]): THREE.BufferGeometry {
  const ring = (s: Station): number[][] =>
    [
      [0, 0],
      [0.38, 1],
      [0.75, 0.55],
      [1, 0],
      [0.75, -0.55],
      [0.38, -1],
    ].map(([c, t]) => [s.p[0] + up[0] * t * s.t, s.p[1] + up[1] * t * s.t, s.p[2] + c * s.chord + up[2] * t * s.t]);
  const A = ring(a);
  const B = ring(b);
  const pos: number[] = [];
  const tri = (...v: number[][]): void => v.forEach((q) => pos.push(q[0], q[1], q[2]));
  for (let i = 0; i < 6; i += 1) {
    const j = (i + 1) % 6;
    tri(A[i], B[i], A[j]);
    tri(A[j], B[i], B[j]);
  }
  for (let i = 1; i < 5; i += 1) tri(B[0], B[i + 1], B[i]);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  return finish(g);
}

function mirrored(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const m = g.clone();
  const p = m.getAttribute("position") as THREE.BufferAttribute;
  const n = m.getAttribute("normal") as THREE.BufferAttribute;
  for (const at of [p, n]) {
    for (let i = 0; i < at.count; i += 1) at.setX(i, -at.getX(i));
    // Swap two corners so faces still point outwards.
    for (let i = 0; i < at.count; i += 3) {
      const t = [at.getX(i), at.getY(i), at.getZ(i)];
      at.setXYZ(i, at.getX(i + 1), at.getY(i + 1), at.getZ(i + 1));
      at.setXYZ(i + 1, t[0], t[1], t[2]);
    }
  }
  return finish(m, true);
}

interface Spec {
  /** Root lead z, root chord, tip lead z, tip chord, half span, tip height. */
  wing: readonly [number, number, number, number, number, number];
  tail?: readonly [number, number, number, number, number];
  canard?: readonly [number, number, number, number, number];
  /** Count, outward cant, x, z, height, root chord. */
  fins: readonly [number, number, number, number, number, number];
  engines: 1 | 2;
  /** Fuselage half width, length of the nose cone. */
  body: number;
  nose: number;
  /** Notched trailing edge, for the bat wing. */
  bat?: boolean;
}

const CHOIR: Record<string, Spec> = {
  hornet: { wing: [-1, 5, 3.2, 1.2, 5, -0.4], fins: [2, -0.3, 1.2, 4.2, 2.2, 2.6], engines: 1, body: 1.1, nose: 8 },
  lance: { wing: [1.2, 5.2, 6, 0.7, 3.6, 0], canard: [-3.6, 1.6, -2.2, 0.5, 2.1], fins: [1, 0, 0, 4, 2.6, 3], engines: 1, body: 0.95, nose: 11 },
  widow: { wing: [-2.6, 7, -5, 1, 6.4, -0.8], fins: [2, 0.7, 1.7, 4, 2.6, 3], engines: 2, body: 1.5, nose: 7.4 },
  bastion: { wing: [-4, 9.4, 2.4, 2.6, 9.4, 0.3], tail: [5.6, 3.2, 7.6, 1.6, 4.8], fins: [2, 0.3, 3, 4, 3.4, 3.6], engines: 2, body: 2.3, nose: 8.6, bat: true },
};

export type ChoirType = "hornet" | "lance" | "widow" | "bastion";

export interface Craft {
  root: THREE.Group;
  flames: THREE.Mesh[];
  /** Wing tips and engine mouths, in local space. */
  tips: THREE.Vector3[];
  /** Nose to tail, in metres. */
  length: number;
  /** Set when it is not a jet: gun, crew and what they hold. */
  boat?: BoatRig;
  /** Set when it is a motorbike. */
  cycle?: CycleRig;
}

interface Parts {
  hull: THREE.BufferGeometry;
  dark: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  accent: THREE.BufferGeometry;
  tips: THREE.Vector3[];
  pipes: THREE.Vector3[];
}

function buildParts(s: Spec): Parts {
  const b = s.body;
  const hull: THREE.BufferGeometry[] = [];
  const dark: THREE.BufferGeometry[] = [];
  const accent: THREE.BufferGeometry[] = [];
  const twin = s.engines === 2;
  const ex = twin ? b * 0.62 : 0;
  hull.push(
    loft([
      { z: -s.nose, w: 0.03, h: 0.03, y: -0.12 },
      { z: -s.nose + 1.1, w: b * 0.24, h: 0.27, y: -0.1, e: 2 },
      { z: -s.nose + 3, w: b * 0.45, h: 0.58, y: 0, e: 2.2 },
      { z: -3.4, w: b * 0.62, h: 0.86, y: 0.06, e: 2.4 },
      { z: -1, w: b * 0.92, h: 0.96, y: 0, e: 2.9 },
      { z: 2, w: b * 1.06, h: 0.9, y: 0, e: 3.2 },
      { z: 5, w: b * 0.98, h: 0.74, y: 0, e: 3 },
      { z: 6.9, w: b * 0.62, h: 0.42, y: 0.05, e: 2.6 },
      { z: 7.5, w: b * 0.3, h: 0.16, y: 0.05 },
    ]),
  );
  // Dorsal spine behind the cockpit.
  hull.push(loft([{ z: -2.6, w: 0.42, h: 0.4, y: 0.95 }, { z: 0.6, w: 0.42, h: 0.42, y: 0.82 }, { z: 5.6, w: 0.16, h: 0.16, y: 0.62 }], 12));
  for (const side of [-1, 1]) {
    const x = side * b * 0.98;
    hull.push(
      loft([
        { z: -3.5, x, w: 0.46, h: 0.62, y: -0.2, e: 5 },
        { z: -1, x: x * 0.98, w: 0.5, h: 0.68, y: -0.2, e: 4.5 },
        { z: 3.4, x: x * 0.8, w: 0.44, h: 0.55, y: -0.1, e: 3 },
      ]),
    );
    dark.push(loft([{ z: -3.56, x, w: 0.01, h: 0.01, y: -0.2 }, { z: -3.53, x, w: 0.38, h: 0.53, y: -0.2, e: 5 }]));
  }
  const pipes: THREE.Vector3[] = [];
  for (const x of twin ? [-ex, ex] : [0]) {
    const r = twin ? 0.62 : 0.86;
    hull.push(loft([{ z: 3.2, x, w: r * 1.08, h: r * 1.05 }, { z: 6.6, x, w: r * 1.05, h: r * 1.02, e: 2 }]));
    dark.push(
      loft([
        { z: 6.5, x, w: r * 1.03, h: r, e: 2 },
        { z: 8.1, x, w: r * 0.82, h: r * 0.8, e: 2 },
        { z: 8.1, x, w: r * 0.68, h: r * 0.66, e: 2 },
        { z: 7, x, w: r * 0.5, h: r * 0.5, e: 2 },
        { z: 7, x, w: 0.01, h: 0.01, e: 2 },
      ]),
    );
    pipes.push(new THREE.Vector3(x, 0, 7.6));
  }

  const both = (list: THREE.BufferGeometry[], g: THREE.BufferGeometry): void => {
    list.push(g, mirrored(g));
  };
  const [rl, rc, tl, tc, span, th] = s.wing;
  const x0 = b * 0.7;
  if (s.bat) {
    // Three scalloped panels make the bat silhouette.
    const mid = x0 + (span - x0) * 0.5;
    both(hull, blade({ p: [x0, 0, rl], chord: rc, t: 0.24 }, { p: [mid, th * 0.4, (rl + tl) / 2], chord: rc * 0.44, t: 0.16 }, [0, 1, 0]));
    both(hull, blade({ p: [mid, th * 0.4, (rl + tl) / 2], chord: rc * 0.72, t: 0.16 }, { p: [span, th, tl], chord: tc, t: 0.05 }, [0, 1, 0]));
  } else {
    both(hull, blade({ p: [x0, 0, rl], chord: rc, t: 0.22 }, { p: [span, th, tl], chord: tc, t: 0.06 }, [0, 1, 0]));
  }
  both(accent, blade({ p: [span - 0.06, th, tl], chord: tc, t: 0.09 }, { p: [span + 0.2, th, tl + 0.1], chord: tc * 0.86, t: 0.05 }, [0, 1, 0]));
  if (s.tail) {
    const [a, c, d, e, w] = s.tail;
    both(hull, blade({ p: [b * 0.8, -0.05, a], chord: c, t: 0.12 }, { p: [w, -0.1, d], chord: e, t: 0.04 }, [0, 1, 0]));
  }
  if (s.canard) {
    const [a, c, d, e, w] = s.canard;
    both(hull, blade({ p: [b * 0.55, 0.35, a], chord: c, t: 0.1 }, { p: [w, 0.42, d], chord: e, t: 0.04 }, [0, 1, 0]));
  }
  const [count, cant, fx, fz, fh, fc] = s.fins;
  const topX = fx + Math.sin(cant) * fh;
  const up: [number, number, number] = [Math.cos(cant), -Math.sin(cant), 0];
  const fin = blade({ p: [fx, 0.5, fz], chord: fc, t: 0.13 }, { p: [topX, 0.5 + Math.cos(cant) * fh, fz + 2.1], chord: fc * 0.42, t: 0.05 }, up);
  const cap = blade(
    { p: [topX, 0.48 + Math.cos(cant) * fh, fz + 2.1], chord: fc * 0.43, t: 0.07 },
    { p: [topX + Math.sin(cant) * 0.3, 0.8 + Math.cos(cant) * fh, fz + 2.35], chord: fc * 0.34, t: 0.05 },
    up,
  );
  if (count === 2) {
    both(hull, fin);
    both(accent, cap);
  } else {
    hull.push(fin);
    accent.push(cap);
  }
  // Under-wing missiles.
  for (const f of [0.42, 0.68]) {
    const x = x0 + (span - x0) * f;
    const z = rl + (tl - rl) * f;
    for (const side of [-1, 1]) {
      dark.push(loft([{ z: z + 0.2, x: x * side, w: 0.01, h: 0.01, y: -0.5 }, { z: z + 0.7, x: x * side, w: 0.13, h: 0.13, y: -0.5, e: 2 }, { z: z + 3, x: x * side, w: 0.13, h: 0.13, y: -0.5, e: 2 }, { z: z + 3.05, x: x * side, w: 0.01, h: 0.01, y: -0.5 }], 8));
    }
  }
  const cz = -s.nose + 3.1;
  const glass = loft([
    { z: cz - 0.2, w: 0.05, h: 0.05, y: 0.5 },
    { z: cz + 0.7, w: 0.36, h: 0.42, y: 0.62, e: 2 },
    { z: cz + 1.9, w: 0.47, h: 0.62, y: 0.74, e: 2 },
    { z: cz + 3.2, w: 0.42, h: 0.5, y: 0.8, e: 2 },
    { z: cz + 4.2, w: 0.2, h: 0.18, y: 0.86, e: 2 },
  ]);
  return {
    hull: mergeGeometries(hull),
    dark: mergeGeometries(dark),
    accent: mergeGeometries(accent),
    glass,
    tips: [new THREE.Vector3(-span, th, tl + tc), new THREE.Vector3(span, th, tl + tc)],
    pipes,
  };
}

const FLAME_VERT = `varying float vT; varying vec3 vN; varying vec3 vV;
void main(){ vT = uv.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`;
const FLAME_FRAG = `uniform vec3 uColor; uniform float uPower; uniform float uTime; varying float vT; varying vec3 vN; varying vec3 vV;
void main(){
  float core = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);
  float along = clamp(vT, 0.0, 1.0); /* edge samples can fall outside, and pow() of a negative is NaN */                      /* 1 at the nozzle, 0 at the tip */
  float shock = 0.75 + 0.25 * sin(along * 26.0 - uTime * 40.0);
  vec3 c = mix(uColor, vec3(1.0), pow(along, 5.0) * 0.55) * shock;
  /* Nitro: the blue jet burns out into a long, ragged orange tail. */
  float fire = smoothstep(2.0, 3.2, uPower);
  float lick = 0.65 + 0.35 * sin(along * 17.0 + uTime * 61.0) * sin(along * 41.0 + uTime * 97.0);
  c = mix(c, mix(vec3(2.6, 0.7 + 0.8 * core * core, 0.08 + 0.3 * core * core) * lick, uColor * 1.2 + 0.5, smoothstep(0.62, 0.95, along)), fire);
  gl_FragColor = vec4(c * core * pow(along, mix(1.4, 0.8, fire)) * uPower * mix(1.9, 2.3, fire), 1.0);
}`;

/** Builds and caches aircraft geometry; each Craft gets its own flames. */
export class Hangar {
  private readonly cache = new Map<string, Parts>();
  private readonly jets = new Map<number, JetParts>();
  private readonly number = numberTexture("04");
  private readonly mats = new Map<string, THREE.Material>();
  private readonly flameGeo: THREE.BufferGeometry;
  public readonly flameTime = { value: 0 };

  constructor(
    private readonly clean: Surface,
    private readonly rusty: Surface,
    private readonly noise: THREE.Texture,
    private readonly world: Record<string, THREE.IUniform>,
  ) {
    this.flameGeo = new THREE.CylinderGeometry(0.42, 0.05, 1, 14, 1, true).rotateX(-Math.PI / 2).translate(0, 0, 0.5);
  }

  private parts(key: string, spec: Spec): Parts {
    let p = this.cache.get(key);
    if (!p) this.cache.set(key, (p = buildParts(spec)));
    return p;
  }

  private mat(key: string, make: () => THREE.Material): THREE.Material {
    let m = this.mats.get(key);
    if (!m) this.mats.set(key, (m = make()));
    return m;
  }

  private paint(color: string, skin: Surface, metalness: number, shine = 1.1): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
      color, map: skin.map, roughnessMap: skin.orm, metalnessMap: skin.orm, normalMap: skin.normal, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 1, metalness, envMapIntensity: shine,
    });
  }

  /**
   * A hard-flown aircraft: paint worn through to bare metal on every leading
   * edge, long scratches along the airflow, primer showing around each worn
   * patch, and metal stained by heat near the exhausts.
   */
  private worn<T extends THREE.MeshStandardMaterial>(m: T, much: number): T {
    m.onBeforeCompile = (s) => {
      s.uniforms.uNoise = { value: this.noise };
      s.uniforms.uWorn = { value: much };
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vObj, vObjN;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvObj = position; vObjN = normal;");
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vObj, vObjN; uniform sampler2D uNoise; uniform float uWorn;")
        .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>
          {
            vec3 on = normalize(vObjN); vec2 sp = vec2(vObj.x + vObj.y * 0.83, vObj.z);
            float big = texture2D(uNoise, sp / 11.0).b, mid = texture2D(uNoise, sp / 3.1 + 0.37).b, fine = texture2D(uNoise, sp / 0.9).a;
            /* Air, sand and rain strike whatever faces forwards. */
            float edge = smoothstep(0.22, 0.8, -on.z);
            float k = edge * 0.5 + (big - 0.5) * 0.7 + (mid - 0.5) * 0.75 + (fine - 0.5) * 0.3 + (uWorn - 1.0) * 0.15 + 0.06;
            float bare = smoothstep(0.32, 0.4, k), primer = smoothstep(0.26, 0.31, k) * (1.0 - bare);
            float line = texture2D(uNoise, vec2(sp.x * 1.7, sp.y * 0.021 + 0.2)).a;
            float scratch = smoothstep(0.7, 0.78, line) * smoothstep(0.42, 0.62, texture2D(uNoise, sp / 5.3 + 0.61).b) * 0.75 * uWorn;
            float metal = max(bare, scratch), hot = smoothstep(3.5, 8.0, vObj.z + (mid - 0.5) * 3.0);
            vec3 steel = vec3(0.5, 0.49, 0.47) * (0.72 + 0.5 * fine);
            /* Heated steel turns straw, then bronze, then blue. */
            steel *= mix(vec3(1.0), mix(vec3(1.0, 0.74, 0.46), vec3(0.6, 0.68, 0.95), smoothstep(0.45, 0.6, big)), hot * 0.8);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.19, 0.13), primer * 0.75);
            diffuseColor.rgb = mix(diffuseColor.rgb, steel, metal);
            /* Soot and old oil trail backwards. */
            diffuseColor.rgb *= 1.0 - 0.35 * hot * smoothstep(0.4, 0.7, texture2D(uNoise, vec2(sp.x / 2.3, sp.y / 16.0)).b) * (1.0 - metal);
            roughnessFactor = mix(roughnessFactor, 0.27 + 0.26 * fine, metal);
            metalnessFactor = mix(metalnessFactor, 1.0, metal);
          }`);
    };
    return m;
  }

  private assemble(p: Parts, hull: THREE.Material, accent: THREE.Material, glass: THREE.Material, flame: string): Craft {
    const root = new THREE.Group();
    const dark = this.mat("dark", () => new THREE.MeshStandardMaterial({ color: "#1b2029", roughness: 0.42, metalness: 0.85, side: THREE.DoubleSide }));
    for (const [g, m] of [[p.hull, hull], [p.dark, dark], [p.accent, accent], [p.glass, glass]] as const) {
      const mesh = new THREE.Mesh(g, m);
      mesh.castShadow = mesh.receiveShadow = true;
      root.add(mesh);
    }
    const flames = p.pipes.map((pipe) => this.flame(root, pipe, 0.42, 0.42, flame));
    return { root, flames, tips: p.tips, length: 17 };
  }

  /** One exhaust plume, shaped to its nozzle. */
  private flame(root: THREE.Group, at: THREE.Vector3, rx: number, ry: number, flame: string): THREE.Mesh {
      const m = new THREE.Mesh(
        this.flameGeo,
        new THREE.ShaderMaterial({
          uniforms: { uColor: { value: new THREE.Color(flame) }, uPower: { value: 1 }, uTime: this.flameTime },
          vertexShader: FLAME_VERT, fragmentShader: FLAME_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        }),
      );
      const mount = new THREE.Group();
      mount.position.copy(at);
      mount.scale.set(rx / 0.42, ry / 0.42, 1);
      mount.add(m);
      root.add(mount);
      return m;
  }

  public player(jet: number, color: number): Craft {
    color = skinFor(jet, color);
    const way = SHIP_COLORS[color];
    if (craftKind(jet) === "bike") {
      const b = buildCycle(SHIP_JETS[jet].id, way, color, this.world, (key, make) => this.mat(key, make));
      return { root: b.root, flames: b.pipes.map((at) => this.flame(b.root, new THREE.Vector3(...at), b.pipe, b.pipe, "#5aa8ff")), tips: b.tips, length: b.length, boat: b.rig, cycle: b.rig };
    }
    if (craftKind(jet) !== "jet") {
      const b = buildVessel(SHIP_JETS[jet].id, way, color, this.world, (key, make) => this.mat(key, make));
      return { root: b.root, flames: b.pipes.map((at) => this.flame(b.root, new THREE.Vector3(...at), b.pipe, b.pipe, "#5aa8ff")), tips: b.tips, length: b.length, boat: b.rig };
    }
    let p = this.jets.get(jet);
    if (!p) this.jets.set(jet, (p = buildJet(jet)));
    const [base, stripe, edge, lip] = way.trim;
    const root = new THREE.Group();
    const add = (name: string, g: THREE.BufferGeometry, m: THREE.Material, shadow = true): void => {
      if (!g.getAttribute("position")) return;
      const o = new THREE.Mesh(g, m);
      o.name = name;
      o.castShadow = o.receiveShadow = shadow;
      root.add(o);
    };
    const std = (key: string, o: THREE.MeshStandardMaterialParameters): THREE.Material => this.mat(key, () => new THREE.MeshStandardMaterial(o));
    add("hull", p.hull, this.mat(`hull${color}`, () => this.worn(this.paint(base, this.clean, 0.2, 0.8), 1)));
    add("trim", p.trim, this.mat(`trim${color}`, () => this.worn(new THREE.MeshStandardMaterial({ color: new THREE.Color(base).multiplyScalar(0.6), roughness: 0.5, metalness: 0.2 }), 1.2)));
    add("metal", p.metal, std("metal", { color: "#6d6a68", roughness: 0.34, metalness: 1, side: THREE.DoubleSide }));
    add("dark", p.dark, std("void", { color: "#0b0e13", roughness: 0.75, metalness: 0.2, side: THREE.DoubleSide }));
    for (const [g, name, color3] of [[p.red, "stripe", stripe], [p.blue, "edge", edge], [p.yellow, "lip", lip]] as const) {
      add(name, g, this.mat(`${name}${color}`, () => this.worn(new THREE.MeshPhysicalMaterial({ color: color3, emissive: color3, emissiveIntensity: 0.05, roughness: 0.36, metalness: 0.05, clearcoat: 0.6, clearcoatRoughness: 0.2, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1.5, polygonOffsetUnits: -2 }), 0.75)));
    }
    add("stores", p.stores, std("stores", { color: "#d5d9de", roughness: 0.45, metalness: 0.25 }));
    add("pilot", p.pilot, std("pilot", { color: "#cf8d3e", roughness: 0.8 }), false);
    add("marks", p.marks, this.mat("marks", () => new THREE.MeshStandardMaterial({ map: this.number, transparent: true, forceSinglePass: detail.phone, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, roughness: 0.6, side: THREE.DoubleSide })), false);
    add("glass", p.glass, this.mat("canopy", () => new THREE.MeshPhysicalMaterial({ color: "#8fc2f2", roughness: 0.03, metalness: 0.2, transparent: true, opacity: 0.26, envMapIntensity: 2.4, clearcoat: 1, depthWrite: false })), false);
    const flames = p.pipes.map((n) => this.flame(root, n.at, n.rx, n.ry, "#5aa8ff"));
    return { root, flames, tips: p.tips, length: p.length };
  }

  public choir(type: ChoirType): Craft {
    const craft = this.assemble(
      this.parts(type, CHOIR[type]),
      this.mat("choir", () => this.paint("#5a5058", this.rusty, 0.7)),
      this.mat("choirAcc", () => new THREE.MeshStandardMaterial({ color: "#ff3b1e", emissive: "#ff3b1e", emissiveIntensity: 2.4 })),
      this.mat("choirEye", () => new THREE.MeshStandardMaterial({ color: "#ff5a2a", emissive: "#ff4a1a", emissiveIntensity: 1.8, roughness: 0.2 })),
      "#ff7a3c",
    );
    craft.root.scale.setScalar(type === "bastion" ? 2 : 1.7);
    return craft;
  }

  public dispose(): void {
    for (const p of this.cache.values()) for (const g of [p.hull, p.dark, p.accent, p.glass]) g.dispose();
    for (const p of this.jets.values()) for (const g of [p.hull, p.trim, p.metal, p.dark, p.red, p.blue, p.yellow, p.stores, p.glass, p.pilot, p.marks]) g.dispose();
    this.number.dispose();
    for (const m of this.mats.values()) m.dispose();
    this.flameGeo.dispose();
    disposeBoats();
    disposeCycles();
  }
}
