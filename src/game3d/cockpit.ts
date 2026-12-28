/**
 * The view from the pilot's seat: two canopy struts, a dark dashboard with
 * round dials and green screens, and the gunsight glass on top of it. All of
 * it is real geometry around the camera, so sun, lightning and blasts light it,
 * and rain runs over the canopy in front of it.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export interface CockpitData {
  speed: number;
  alt: number;
  heading: number;
  pitch: number;
  roll: number;
  /** Load on the wings, in g. */
  g: number;
  hull: number;
  maxHull: number;
  nitro: number;
  burning: boolean;
  missile: string;
  racks: ReadonlyArray<{ name: string; color: string; ready: number }>;
  target: string;
  range: string;
  /** Where the target lies on the round scope: right and up, -1 to 1. */
  aim: { x: number; y: number; locked: boolean } | null;
  warn: boolean;
  /** Water and snow on the glass, 0 to 1. */
  wet: number;
  frost: number;
  flash: number;
  time: number;
}

type Draw = (g: CanvasRenderingContext2D, w: number, h: number, d: CockpitData) => void;

const INK = "#8dffa6";
const DIM = "rgba(141,255,166,0.42)";
const RED = "#ff4a32";
/** The painted face of the dashboard, in metres, and its texture scale. */
const FACE = { x: 1.8, top: -0.5, low: -2.95, px: 480 };

const mono = (n: number, w = 600): string => `${w} ${n}px "JetBrains Mono", ui-monospace, Consolas, monospace`;

/** Numbers that repeat on every start, for wear and dirt. */
const dice = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};

export class Cockpit {
  public readonly root = new THREE.Group();
  private readonly box = new THREE.Group();
  private readonly screens: Array<{ g: CanvasRenderingContext2D; t: THREE.CanvasTexture; draw: Draw }> = [];
  private readonly glass: THREE.ShaderMaterial;
  private readonly lamp = new THREE.MeshBasicMaterial({ color: "#300", fog: false });
  private readonly junk: Array<{ dispose(): void }> = [];
  private wait = 0;
  private turn = 0;

  constructor(noise: THREE.Texture, sun: THREE.IUniform, light: THREE.IUniform) {
    const keep = <T extends { dispose(): void }>(x: T): T => {
      this.junk.push(x);
      return x;
    };
    const metal = keep(new THREE.MeshStandardMaterial({ color: "#1b1f23", roughness: 0.42, metalness: 0.65, envMapIntensity: 0.9, bumpMap: noise, bumpScale: 0.4 }));
    const matte = keep(new THREE.MeshStandardMaterial({ color: "#090a0c", roughness: 0.82, metalness: 0.1, envMapIntensity: 0.5, bumpMap: noise, bumpScale: 0.6 }));
    const steel = keep(new THREE.MeshStandardMaterial({ color: "#7c838b", roughness: 0.34, metalness: 1, envMapIntensity: 0.9 }));
    const add = (parts: THREE.BufferGeometry[], m: THREE.Material): THREE.Mesh => {
      const flat = parts.map((p) => {
        const q = p.index ? p.toNonIndexed() : p;
        for (const k of Object.keys(q.attributes)) if (!["position", "normal", "uv"].includes(k)) q.deleteAttribute(k);
        return q;
      });
      const o = new THREE.Mesh(keep(mergeGeometries(flat)), m);
      o.frustumCulled = false;
      this.box.add(o);
      return o;
    };
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.BufferGeometry =>
      new THREE.BoxGeometry(w, h, d).applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));

    /** A beam with bevelled edges along a path: `wide` across the view, `deep` along it. */
    const beam = (path: Array<[number, number, number]>, wide: [number, number], deep: number): THREE.BufferGeometry => {
      const curve = new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p)));
      const N = 28;
      const at = (i: number): THREE.Vector3[] => {
        const t = i / N;
        const c = curve.getPoint(t);
        const d = curve.getTangent(t);
        const l = Math.hypot(d.x, d.y) || 1;
        const w = (wide[0] + (wide[1] - wide[0]) * t) / 2;
        const [nx, ny] = [-d.y / l, d.x / l];
        const cut = 0.045;
        return [[w - cut, 1], [w, 1 - cut * 5], [w, -1], [-w, -1], [-w, 1 - cut * 5], [-w + cut, 1]].map(([a, b]) => new THREE.Vector3(c.x + nx * a, c.y + ny * a, c.z + (b * deep) / 2));
      };
      const pos: number[] = [];
      for (let i = 0; i < N; i += 1) {
        const [p, q] = [at(i), at(i + 1)];
        for (let k = 0; k < 6; k += 1) {
          const n = (k + 1) % 6;
          pos.push(...p[k].toArray(), ...q[n].toArray(), ...q[k].toArray(), ...p[k].toArray(), ...p[n].toArray(), ...q[n].toArray());
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      const uv = new Float32Array((pos.length / 3) * 2);
      for (let i = 0; i < uv.length / 2; i += 1) uv.set([pos[i * 3] * 0.8, pos[i * 3 + 1] * 0.8], i * 2);
      g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      g.computeVertexNormals();
      return g;
    };
    metal.side = matte.side = THREE.DoubleSide;

    // The canopy: two heavy struts that spread from overhead down to the sills.
    const frame: THREE.BufferGeometry[] = [];
    const seal: THREE.BufferGeometry[] = [];
    const bolts: THREE.BufferGeometry[] = [];
    for (const s of [-1, 1]) {
      const strut: Array<[number, number, number]> = [[s * 0.72, 2.75, -2.5], [s * 1.12, 2.0, -2.85], [s * 1.62, 1.05, -3.05], [s * 2.12, 0.05, -3.15], [s * 2.72, -1.25, -3.15], [s * 3.1, -2.2, -3.1]];
      frame.push(beam(strut, [0.34, 0.2], 0.3));
      seal.push(beam(strut.map(([x, y, z]) => [x - s * 0.14, y - 0.075, z + 0.12]), [0.07, 0.05], 0.12));
      const line = new THREE.CatmullRomCurve3(strut.map((p) => new THREE.Vector3(...p)));
      for (let i = 1; i < 15; i += 1) {
        const p = line.getPoint(i / 17);
        bolts.push(new THREE.CylinderGeometry(0.018, 0.022, 0.03, 6).rotateX(Math.PI / 2).translate(p.x + s * 0.045, p.y + 0.025, p.z + 0.155));
      }
      // The sill, and the dark side wall under it.
      frame.push(beam([[s * 1.6, -1.12, -3.3], [s * 2.5, -1.42, -3.1], [s * 4.0, -1.8, -2.5], [s * 5.2, -2.0, -1.4]], [0.14, 0.2], 0.24));
      seal.push(box(3.9, 2.6, 0.1, s * 3.35, -2.86, -3.05, 0, -s * 0.28, -s * 0.21));
    }
    // The crossbar high up that ties them together, out of sight most of the time.
    frame.push(box(1.6, 0.16, 0.3, 0, 2.62, -2.55));
    add(frame, metal);
    add(seal, matte);
    add(bolts, steel);

    // The dashboard: a flat face with a padded hood that shades it.
    const edge: Array<[number, number]> = [[-1.78, -2.95], [-1.74, -1.12], [-1.62, -0.84], [-0.86, -0.7], [-0.68, -0.58], [0.68, -0.58], [0.86, -0.7], [1.62, -0.84], [1.74, -1.12], [1.78, -2.95]];
    const face = new THREE.ShapeGeometry(new THREE.Shape(edge.map(([x, y]) => new THREE.Vector2(x, y))));
    const fp = face.getAttribute("position");
    const fu = face.getAttribute("uv");
    for (let i = 0; i < fp.count; i += 1) fu.setXY(i, (fp.getX(i) + FACE.x) / (FACE.x * 2), (fp.getY(i) - FACE.low) / (FACE.top - FACE.low));
    const [paint, glow] = this.paintFace();
    for (const t of [paint, glow]) {
      keep(t).colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
    }
    add([face.translate(0, 0, -3.02)], keep(new THREE.MeshStandardMaterial({ map: paint, emissiveMap: glow, emissive: "#ffffff", emissiveIntensity: 1.5, roughness: 0.52, metalness: 0.35, envMapIntensity: 0.7 })));
    const rim = new THREE.Shape(edge.map(([x, y]) => new THREE.Vector2(x * 1.035, y < -2.5 ? -3.2 : y + 0.045)));
    rim.holes.push(new THREE.Path([...edge].reverse().map(([x, y]) => new THREE.Vector2(x * 0.985, y - 0.02))));
    add([new THREE.ExtrudeGeometry(rim, { depth: 0.24, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 3, curveSegments: 1 }).translate(0, 0, -3.04)], matte);
    // Top of the hood, running forward to the windscreen.
    add([box(1.5, 0.05, 1.3, 0, -0.62, -3.7, 0.08), box(1.1, 0.05, 1.2, -1.24, -0.8, -3.6, 0.08, 0, 0.17), box(1.1, 0.05, 1.2, 1.24, -0.8, -3.6, 0.08, 0, -0.17), box(0.62, 0.12, 0.4, 0, -0.55, -3.2)], matte);

    // Gunsight glass: a tilted plate in a thin frame on two posts.
    add([box(0.03, 0.86, 0.045, -0.47, -0.16, -3.16, -0.2), box(0.03, 0.86, 0.045, 0.47, -0.16, -3.16, -0.2), box(0.94, 0.024, 0.03, 0, 0.262, -3.245, -0.2), box(0.07, 0.2, 0.1, -0.47, -0.55, -3.1), box(0.07, 0.2, 0.1, 0.47, -0.55, -3.1)], metal);
    const sight = new THREE.Mesh(
      keep(new THREE.PlaneGeometry(0.92, 0.84)),
      keep(new THREE.ShaderMaterial({
        uniforms: { uLight: light }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: "varying vec2 vQ; void main(){ vQ = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: `uniform vec3 uLight; varying vec2 vQ; void main(){
          vec2 e = min(vQ, 1.0 - vQ); float rim = exp(-min(e.x, e.y) * 34.0), band = smoothstep(0.0, 0.5, vQ.y - vQ.x * 0.55) * (1.0 - smoothstep(0.5, 0.62, vQ.y - vQ.x * 0.55));
          float a = 0.0035 + rim * 0.05 + band * 0.006 + 0.03 * exp(-vQ.y * 7.0);
          gl_FragColor = vec4(vec3(0.3, 1.0, 0.5) * a + uLight * band * 0.0035, 1.0); }`,
      })),
    );
    sight.position.set(0, -0.16, -3.17);
    sight.rotation.x = -0.2;
    sight.renderOrder = 19;
    sight.frustumCulled = false;
    this.box.add(sight);

    // Screens and dials.
    const Z = -2.985;
    const knobs: THREE.BufferGeometry[] = [];
    const rings: THREE.BufferGeometry[] = [];
    const screen = (w: number, h: number, x: number, y: number, px: number, round: boolean, draw: Draw): void => {
      const c = document.createElement("canvas");
      c.width = px;
      c.height = Math.round((px * h) / w);
      const g = c.getContext("2d");
      if (!g) return;
      const t = keep(new THREE.CanvasTexture(c));
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      this.screens.push({ g, t, draw });
      const m = new THREE.Mesh(keep(round ? new THREE.CircleGeometry(w / 2, 48) : new THREE.PlaneGeometry(w, h)), keep(new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(1.3, 1.3, 1.3), fog: false })));
      m.position.set(x, y, Z);
      m.frustumCulled = false;
      this.box.add(m);
      if (round) rings.push(new THREE.TorusGeometry(w / 2 + 0.02, 0.03, 10, 56).translate(x, y, Z + 0.005));
      else for (const [a, b, u, v] of [[w + 0.1, 0.05, 0, h / 2 + 0.025], [w + 0.1, 0.05, 0, -h / 2 - 0.025], [0.05, h, w / 2 + 0.025, 0], [0.05, h, -w / 2 - 0.025, 0]]) rings.push(box(a, b, 0.05, x + u, y + v, Z + 0.01));
    };
    screen(0.86, 0.8, 0, -1.23, 400, false, (g, w, h, d) => this.attitude(g, w, h, d));
    screen(0.86, 0.2, 0, -1.93, 400, false, (g, w, h, d) => this.digits(g, w, h, d));
    screen(0.56, 0.56, -1.12, -1.2, 256, true, (g, w, h, d) => this.compass(g, w, h, d));
    screen(0.46, 0.46, -1.12, -1.84, 220, true, (g, w, h, d) => this.engine(g, w, h, d));
    screen(0.56, 0.56, 1.12, -1.2, 256, true, (g, w, h, d) => this.scope(g, w, h, d));
    screen(0.62, 0.44, 1.12, -1.84, 300, false, (g, w, h, d) => this.stores(g, w, h, d));
    add(rings, metal);

    // Bezel keys, toggle switches and knobs that stand out of the panel.
    const keys: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i += 1) {
      for (const s of [-1, 1]) keys.push(box(0.062, 0.062, 0.05, s * 0.535, -1.23 + (i - 2.5) * 0.128, Z + 0.02));
      if (i < 5) for (const y of [-0.765, -1.695]) keys.push(box(0.062, 0.05, 0.05, (i - 2) * 0.16, y, Z + 0.02));
    }
    add(keys, keep(new THREE.MeshStandardMaterial({ color: "#2b3035", roughness: 0.55, metalness: 0.3 })));
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i += 1) {
        const [x, y] = [s * 0.72, -1.0 - i * 0.24];
        knobs.push(new THREE.CylinderGeometry(0.022, 0.022, 0.02, 10).rotateX(Math.PI / 2).translate(x, y, Z), new THREE.CylinderGeometry(0.008, 0.012, 0.09, 8).rotateX(Math.PI / 2 - (i % 2 ? 0.5 : -0.5)).translate(x, y + (i % 2 ? 0.02 : -0.02), Z + 0.05));
      }
      for (let i = 0; i < 5; i += 1) knobs.push(new THREE.CylinderGeometry(0.05, 0.06, 0.07, 18).rotateX(Math.PI / 2).translate(s * (0.42 + i * 0.27), -2.42, Z + 0.03));
    }
    add(knobs, steel);

    // The master warning light, a red triangle beside the gunsight.
    const warn = new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(0, 0.055), new THREE.Vector2(0.062, -0.05), new THREE.Vector2(-0.062, -0.05)]));
    add([warn.clone().translate(-0.72, -0.81, Z + 0.012), warn.translate(0.72, -0.81, Z + 0.012)], this.lamp);

    // Scratches and dust the sun picks out, a sheen along the top, and water or frost in bad weather.
    this.glass = new THREE.ShaderMaterial({
      uniforms: { uNoise: { value: noise }, uSun: sun, uLight: light, uWet: { value: 0 }, uFrost: { value: 0 }, uFlash: { value: 0 }, uTime: { value: 0 } }, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: "varying vec2 vP; varying vec3 vW; void main(){ vP = position.xy; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * w; }",
      fragmentShader: `uniform sampler2D uNoise; uniform vec3 uSun, uLight; uniform float uWet, uFrost, uFlash, uTime; varying vec2 vP; varying vec3 vW;
        float hit(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float scratch(vec2 p, float size){
          vec2 c = floor(p * size), f = fract(p * size) - 0.5; float h = hit(c), a = h * 6.283; if (h < 0.55) return 0.0;
          vec2 q = vec2(cos(a) * f.x + sin(a) * f.y, -sin(a) * f.x + cos(a) * f.y);
          return (1.0 - smoothstep(0.004, 0.02, abs(q.y + q.x * q.x * (h - 0.7)))) * (1.0 - smoothstep(0.12, 0.42, abs(q.x)));
        }
        /* Drops blown back over the canopy: they start ahead of the nose and run outwards, faster near the rim. */
        float drops(float lanes, float rows, float speed, float seed){
          vec2 q = vP + vec2(0.0, 1.1); float r = length(q), a = atan(q.x, q.y) / 6.2832 + 0.5;
          float lane = floor(a * lanes), k = hit(vec2(lane, seed)); float run = log(max(r, 0.05)) * rows - uTime * speed * (0.6 + 0.8 * k) + k * 17.0;
          float cell = floor(run), f = fract(run), h = hit(vec2(lane + 0.37, cell + seed));
          float u = (fract(a * lanes) - 0.5 + 0.22 * sin(run * 3.0 + k * 9.0) * (1.0 - f)) * 6.2832 * r / lanes;
          float size = 0.012 + 0.02 * hit(vec2(cell, lane));
          float head = 1.0 - smoothstep(size * 0.1, size, length(vec2(u, (f - 0.86) * r / rows * 0.55)));
          float tail = (1.0 - smoothstep(size * 0.15, size * 0.55, abs(u))) * smoothstep(0.1, 0.85, f) * (1.0 - step(0.86, f)) * 0.45;
          return step(1.0 - 0.42 * uWet, h) * (head * 0.55 + tail) * smoothstep(0.75, 1.7, r);
        }
        void main(){
          float s = max(dot(normalize(vW), uSun), 0.0), r = length(vP * vec2(0.8, 1.0) + vec2(0.0, 0.2));
          float marks = scratch(vP + 3.1, 2.3) + scratch(vP * 1.3 + 9.7, 4.1) * 0.7 + scratch(vP + 5.5, 7.0) * 0.5;
          float grain = texture2D(uNoise, vP * 0.7).a, dust = smoothstep(0.62, 0.8, grain) * 0.35;
          float sheen = (1.0 - smoothstep(0.0, 0.35, abs(r - 2.05 - 0.075 * vP.x))) * smoothstep(0.2, 1.6, vP.y);
          vec3 lit = uLight + vec3(0.6, 0.75, 1.0) * uFlash * 3.0;
          vec3 c = lit * ((marks * 0.05 + dust * 0.02) * (0.12 + 1.6 * pow(s, 5.0)) * smoothstep(0.7, 2.0, r) + sheen * 0.012);
          if (uWet > 0.02) c += (lit * 0.17 + 0.03) * (drops(46.0, 2.6, 0.9, 3.0) + drops(84.0, 3.2, 1.35, 11.0) * 0.6) * uWet;
          if (uFrost > 0.02) {
            /* Ice creeps in from the frame. */
            float f = texture2D(uNoise, vP * 0.33 + 0.2).b * 0.6 + texture2D(uNoise, vP * 1.9).a * 0.4;
            c += (lit * 0.1 + 0.012) * smoothstep(0.42, 0.95, f + (r - 2.45) * 0.42) * uFrost;
          }
          gl_FragColor = vec4(min(c, vec3(2.0)), 1.0);
        }`,
    });
    const pane = new THREE.Mesh(keep(new THREE.PlaneGeometry(11, 7)), this.glass);
    pane.position.z = -3.4;
    pane.renderOrder = 18;
    pane.frustumCulled = false;
    this.box.add(pane);
    this.root.add(this.box);
    this.root.visible = false;
  }

  /** Paint, wear, seams, screws and lettering of the dashboard; the second picture holds only what glows. */
  private paintFace(): [THREE.CanvasTexture, THREE.CanvasTexture] {
    const make = (): [HTMLCanvasElement, CanvasRenderingContext2D] => {
      const c = document.createElement("canvas");
      c.width = Math.round(FACE.x * 2 * FACE.px);
      c.height = Math.round((FACE.top - FACE.low) * FACE.px);
      return [c, c.getContext("2d")!];
    };
    const [c, g] = make();
    const [e, l] = make();
    const X = (x: number): number => (x + FACE.x) * FACE.px;
    const Y = (y: number): number => (FACE.top - y) * FACE.px;
    const r = dice(7);
    g.fillStyle = "#2a2e31";
    g.fillRect(0, 0, c.width, c.height);
    for (let i = 0; i < 9000; i += 1) {
      g.fillStyle = `rgba(${r() < 0.5 ? "255,255,255" : "0,0,0"},${r() * 0.05})`;
      g.fillRect(r() * c.width, r() * c.height, 1 + r() * 3, 1 + r() * 2);
    }
    l.fillStyle = "#000";
    l.fillRect(0, 0, e.width, e.height);
    const plate = (x: number, y: number, w: number, h: number): void => {
      const [a, b, p, q] = [X(x - w / 2), Y(y + h / 2), w * FACE.px, h * FACE.px];
      g.fillStyle = "#373c40";
      g.fillRect(a, b, p, q);
      g.strokeStyle = "#050607";
      g.lineWidth = 5;
      g.strokeRect(a, b, p, q);
      g.strokeStyle = "rgba(205,220,230,0.34)";
      g.lineWidth = 1.5;
      g.strokeRect(a + 4, b + 4, p - 8, q - 8);
      for (const [u, v] of [[14, 14], [p - 14, 14], [14, q - 14], [p - 14, q - 14]]) {
        g.fillStyle = "#8a9299";
        g.beginPath();
        g.arc(a + u, b + v, 7, 0, 6.283);
        g.fill();
        g.strokeStyle = "#0a0b0c";
        g.lineWidth = 2;
        const t = r() * 3;
        g.beginPath();
        g.moveTo(a + u - Math.cos(t) * 6, b + v - Math.sin(t) * 6);
        g.lineTo(a + u + Math.cos(t) * 6, b + v + Math.sin(t) * 6);
        g.stroke();
      }
      // Bare metal where hands and tools have rubbed the edges.
      for (let i = 0; i < 26; i += 1) {
        const side = r() < 0.5;
        const [u, v] = side ? [r() * p, r() < 0.5 ? 0 : q] : [r() < 0.5 ? 0 : p, r() * q];
        g.fillStyle = `rgba(170,178,186,${0.1 + r() * 0.3})`;
        g.fillRect(a + u - 1, b + v - 1, side ? 3 + r() * 16 : 2, side ? 2 : 3 + r() * 14);
      }
    };
    plate(0, -1.32, 1.24, 1.42);
    for (const s of [-1, 1]) {
      plate(s * 1.17, -1.2, 0.92, 0.7);
      plate(s * 1.17, -1.86, 0.92, 0.58);
    }
    plate(0, -2.5, 3.3, 0.56);
    for (let i = 0; i < 60; i += 1) {
      const [x, y, t] = [r() * c.width, r() * c.height, r() * 6.283];
      g.strokeStyle = `rgba(200,208,214,${0.04 + r() * 0.12})`;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(t) * (20 + r() * 70), y + Math.sin(t) * (10 + r() * 30));
      g.stroke();
    }
    const label = (s: string, x: number, y: number, n = 17, color = "#5fd488"): void => {
      for (const k of [g, l]) {
        k.font = mono(n, 700);
        k.textAlign = "center";
        k.textBaseline = "middle";
        k.fillStyle = k === g ? "#a9b6ae" : color;
        k.fillText(s, X(x), Y(y));
      }
    };
    label("HDG", -1.5, -0.95, 15);
    label("TGT", 1.5, -0.95, 15);
    label("ENG", -1.5, -1.64, 15);
    
    ["OIL", "GEN", "HYD", "APU"].forEach((s, i) => label(s, -0.72, -1.095 - i * 0.24, 16));
    ["LGT", "PIT", "ARM", "JET"].forEach((s, i) => label(s, 0.72, -1.095 - i * 0.24, 16));
    ["RDR", "NAV", "ICE", "FUEL", "BATT"].forEach((s, i) => {
      label(s, -0.42 - i * 0.27, -2.54, 15);
      label(["COM", "VOL", "DIM", "OXY", "TEMP"][i], 0.42 + i * 0.27, -2.54, 15);
    });
    // Light that the screens throw on the panel around them.
    l.globalCompositeOperation = "lighter";
    for (const [x, y, w, a] of [[0, -1.23, 0.95, 0.16], [0, -1.93, 0.6, 0.1], [-1.12, -1.2, 0.6, 0.12], [-1.12, -1.84, 0.5, 0.1], [1.12, -1.2, 0.6, 0.12], [1.12, -1.84, 0.55, 0.1]]) {
      const k = l.createRadialGradient(X(x), Y(y), 20, X(x), Y(y), w * FACE.px);
      k.addColorStop(0, `rgba(70,220,120,${a})`);
      k.addColorStop(1, "rgba(70,220,120,0)");
      l.fillStyle = k;
      l.fillRect(0, 0, e.width, e.height);
    }
    return [new THREE.CanvasTexture(c), new THREE.CanvasTexture(e)];
  }

  /* ------------------------------- Screens ------------------------------ */

  private attitude(g: CanvasRenderingContext2D, w: number, h: number, d: CockpitData): void {
    const [cx, cy, rw, rh] = [w / 2, h * 0.52, w * 0.3, h * 0.36];
    g.save();
    g.beginPath();
    g.rect(cx - rw, cy - rh, rw * 2, rh * 2);
    g.clip();
    g.translate(cx, cy);
    g.rotate(d.roll);
    g.translate(0, d.pitch * 200);
    g.fillStyle = "rgba(141,255,166,0.16)";
    g.fillRect(-500, 0, 1000, 800);
    g.fillStyle = INK;
    g.font = mono(15);
    g.textAlign = "left";
    for (let k = -6; k <= 6; k += 1) {
      const y = -k * 34.9;
      g.fillRect(k ? -38 : -300, y - 1.5, k ? 76 : 600, 3);
      if (k) g.fillText(String(k * 10), 46, y);
    }
    g.restore();
    g.strokeRect(cx - rw, cy - rh, rw * 2, rh * 2);
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(cx - 52, cy);
    g.lineTo(cx - 16, cy);
    g.lineTo(cx, cy + 13);
    g.lineTo(cx + 16, cy);
    g.lineTo(cx + 52, cy);
    g.stroke();
    g.lineWidth = 2;
    // Moving tapes: speed on the left, height on the right.
    const tape = (x: number, s: number, v: number, step: number, dir: number): void => {
      g.save();
      g.beginPath();
      g.rect(x - s / 2, cy - rh, s, rh * 2);
      g.clip();
      g.font = mono(13);
      g.textAlign = "center";
      const base = Math.floor(v / step);
      for (let i = -4; i <= 5; i += 1) {
        const y = cy - ((base + i) * step - v) * (30 / step);
        g.fillStyle = DIM;
        g.fillRect(x + (dir * s) / 2 - (dir > 0 ? 8 : 0), y - 1, 8, 2);
        if ((base + i) % 2 === 0) g.fillText(String((base + i) * step), x - dir * 5, y);
      }
      g.restore();
      g.fillStyle = INK;
      g.fillRect(x - s / 2, cy - 15, s, 30);
      g.fillStyle = "#06120a";
      g.font = mono(20, 800);
      g.textAlign = "center";
      g.fillText(String(Math.round(v)), x, cy + 1);
      g.fillStyle = INK;
    };
    tape(w * 0.1, w * 0.17, d.speed, 50, 1);
    tape(w * 0.9, w * 0.17, d.alt, 100, -1);
    g.font = mono(17, 700);
    g.textAlign = "center";
    g.fillText(`HDG ${String(Math.round(d.heading) % 360).padStart(3, "0")}`, cx, 24);
    g.fillStyle = d.warn ? RED : INK;
    g.fillText(d.warn ? "PULL UP" : d.target ? `${d.target} ${d.range}` : "NO TARGET", cx, h - 16);
    g.font = mono(13);
    g.fillStyle = DIM;
    g.fillText("KM/H", w * 0.1, 24);
    g.fillText("ALT M", w * 0.9, 24);
  }

  private digits(g: CanvasRenderingContext2D, w: number, h: number, d: CockpitData): void {
    g.font = mono(52, 700);
    g.textAlign = "left";
    g.fillStyle = "rgba(141,255,166,0.1)";
    g.fillText("8888 88888", 18, h * 0.56);
    g.fillStyle = INK;
    g.fillText(`${String(Math.round(d.speed)).padStart(4, "0")} ${String(Math.max(0, Math.round(d.alt))).padStart(5, "0")}`, 18, h * 0.56);
    g.font = mono(15, 700);
    g.textAlign = "right";
    g.fillStyle = d.g > 6 ? RED : INK;
    g.fillText(`G ${d.g.toFixed(1)}`, w - 10, h * 0.3);
    g.fillStyle = INK;
    g.fillText(`M${(d.speed / 1225).toFixed(1)}`, w - 10, h * 0.72);
  }

  private compass(g: CanvasRenderingContext2D, w: number, _h: number, d: CockpitData): void {
    const c = w / 2;
    g.save();
    g.translate(c, c);
    g.rotate((-d.heading * Math.PI) / 180);
    for (let i = 0; i < 72; i += 1) {
      g.save();
      g.rotate((i / 72) * Math.PI * 2);
      const big = i % 6 === 0;
      g.fillStyle = big ? INK : DIM;
      g.fillRect(-1.5, -c + 8, 3, big ? 17 : 9);
      if (big) {
        g.font = mono(i % 18 ? 17 : 26, 800);
        g.textAlign = "center";
        g.fillStyle = i ? INK : RED;
        g.fillText(i % 18 ? String(i / 2) : "NESW"[i / 18], 0, -c + 42);
      }
      g.restore();
    }
    g.restore();
    g.fillStyle = INK;
    g.beginPath();
    for (const [x, y] of [[0, -34], [7, 4], [30, 16], [7, 14], [11, 32], [-11, 32], [-7, 14], [-30, 16], [-7, 4]]) g.lineTo(c + x, c + y);
    g.fill();
    g.fillStyle = RED;
    g.fillRect(c - 2, 2, 4, 24);
  }

  /** A dial with a needle: how much nitro is left. */
  private engine(g: CanvasRenderingContext2D, w: number, _h: number, d: CockpitData): void {
    const c = w / 2;
    const at = (v: number): number => Math.PI * (0.75 + 1.5 * v);
    g.lineWidth = 9;
    g.strokeStyle = "rgba(141,255,166,0.22)";
    g.beginPath();
    g.arc(c, c, c - 20, at(0), at(1));
    g.stroke();
    g.strokeStyle = RED;
    g.beginPath();
    g.arc(c, c, c - 20, at(0), at(0.15));
    g.stroke();
    g.fillStyle = INK;
    for (let i = 0; i <= 10; i += 1) {
      const a = at(i / 10);
      g.save();
      g.translate(c + Math.cos(a) * (c - 32), c + Math.sin(a) * (c - 32));
      g.rotate(a);
      g.fillRect(-7, -1.5, i % 5 ? 8 : 15, 3);
      g.restore();
    }
    const a = at(d.nitro);
    g.strokeStyle = d.burning ? "#ffb04a" : "#f2fff4";
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(c - Math.cos(a) * 14, c - Math.sin(a) * 14);
    g.lineTo(c + Math.cos(a) * (c - 34), c + Math.sin(a) * (c - 34));
    g.stroke();
    g.beginPath();
    g.arc(c, c, 8, 0, 6.283);
    g.fill();
    g.textAlign = "center";
    g.font = mono(28, 800);
    g.fillStyle = d.burning ? "#ffb04a" : INK;
    g.fillText(String(Math.round(d.nitro * 100)), c, c + 42);
    g.font = mono(15);
    g.fillText("NITRO", c, c + 68);
  }

  /** Where the target sits in front of the nose. */
  private scope(g: CanvasRenderingContext2D, w: number, _h: number, d: CockpitData): void {
    const c = w / 2;
    g.strokeStyle = DIM;
    g.beginPath();
    for (const r of [0.3, 0.6, 0.88]) {
      g.moveTo(c + c * r, c);
      g.arc(c, c, c * r, 0, 6.283);
    }
    g.moveTo(c, 12);
    g.lineTo(c, w - 12);
    g.moveTo(12, c);
    g.lineTo(w - 12, c);
    g.stroke();
    const sweep = d.time * 2.4;
    for (let i = 0; i < 16; i += 1) {
      g.strokeStyle = `rgba(141,255,166,${0.4 * (1 - i / 16)})`;
      g.beginPath();
      g.moveTo(c, c);
      g.lineTo(c + Math.cos(sweep - i * 0.05) * c * 0.88, c + Math.sin(sweep - i * 0.05) * c * 0.88);
      g.stroke();
    }
    g.textAlign = "center";
    if (d.aim) {
      const [x, y] = [c + d.aim.x * c * 0.75, c - d.aim.y * c * 0.75];
      g.strokeStyle = g.fillStyle = d.aim.locked ? RED : "#ffd76a";
      g.lineWidth = 4;
      g.strokeRect(x - 13, y - 13, 26, 26);
      g.fillRect(x - 3, y - 3, 6, 6);
      g.font = mono(17, 800);
      g.fillText(d.aim.locked ? "LOCK" : "TRACK", c, w - 42);
    } else {
      g.fillStyle = DIM;
      g.font = mono(16, 700);
      g.fillText("SEARCH", c, w - 42);
    }
  }

  private stores(g: CanvasRenderingContext2D, w: number, h: number, d: CockpitData): void {
    const c = w / 2;
    g.beginPath();
    [[0, 14], [11, 62], [96, 116], [96, 128], [14, 122], [17, 150], [34, 164], [0, 158]].forEach(([x, y], i) => (i ? g.lineTo(c + x, y) : g.moveTo(c + x, y)));
    [[-34, 164], [-17, 150], [-14, 122], [-96, 128], [-96, 116], [-11, 62], [0, 14]].forEach(([x, y]) => g.lineTo(c + x, y));
    g.stroke();
    d.racks.forEach((r, i) => {
      const x = c + (i - 2) * 38;
      const y = 104 + Math.abs(i - 2) * 9;
      g.fillStyle = "#04100a";
      g.fillRect(x - 6, y, 12, 40);
      g.fillStyle = r.ready >= 1 ? (r.name === d.missile ? r.color : INK) : RED;
      g.fillRect(x - 6, y + 40 * (1 - r.ready), 12, 40 * r.ready);
      g.strokeRect(x - 6, y, 12, 40);
    });
    for (let i = 0; i < d.maxHull; i += 1) {
      g.fillStyle = i < d.hull ? INK : "rgba(255,74,50,0.8)";
      g.fillRect(12, h - 16 - i * 13, 20, 9);
    }
    g.fillStyle = INK;
    g.textAlign = "center";
    g.font = mono(20, 800);
    g.fillText(d.missile.toUpperCase(), c + 6, h - 16);
  }

  /* -------------------------------- Frame ------------------------------- */

  /** Narrow screens see a narrower cockpit instead of a cut-off one. */
  public fit(aspect: number): void {
    const k = Math.min(1, aspect / 1.5);
    this.box.scale.set(Math.max(0.5, k), k < 1 ? 0.94 : 1, 1);
  }

  public update(dt: number, camera: THREE.Camera, d: CockpitData): void {
    this.root.position.copy(camera.position);
    this.root.quaternion.copy(camera.quaternion);
    this.lamp.color.set(d.warn && Math.floor(performance.now() / 180) % 2 ? "#ff3a20" : d.hull <= 1 ? "#c01c10" : "#4a0c07").multiplyScalar(d.warn ? 3 : 1);
    const u = this.glass.uniforms;
    u.uWet.value = d.wet;
    u.uFrost.value = d.frost;
    u.uFlash.value = d.flash;
    u.uTime.value = d.time;
    // One screen at a time: they stay lively and no frame has to redraw them all.
    if ((this.wait -= dt) > 0 || !this.screens.length) return;
    this.wait = 0.022;
    this.turn = (this.turn + 1) % this.screens.length;
    this.draw(this.screens[this.turn], d);
  }

  private draw(s: (typeof this.screens)[number], d: CockpitData): void {
    const { g, t } = s;
    const { width: w, height: h } = g.canvas;
    const bg = g.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w * 0.7);
    bg.addColorStop(0, "#0c2615");
    bg.addColorStop(1, "#040c07");
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.fillStyle = g.strokeStyle = INK;
    g.lineWidth = 2;
    g.textBaseline = "middle";
    s.draw(g, w, h, d);
    // Scan lines.
    g.fillStyle = "rgba(0,0,0,0.16)";
    for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1.5);
    t.needsUpdate = true;
  }

  public dispose(): void {
    for (const j of this.junk) j.dispose();
    this.lamp.dispose();
    this.glass.dispose();
  }
}
