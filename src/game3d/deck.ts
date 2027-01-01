/** The missile menu's 3D side: real missiles on dark glass behind the cards 1 to 5, instanced and lit by the sky. */
import * as THREE from "three";
import { RACK } from "../game/rack";
import { detail } from "./detail";
import { Beads, rocketPaint } from "./rockets";

/** Room around the cards for flames and glow, in pixels. */
const EDGE = 34;
const V3 = THREE.Vector3;

interface Slot {
  /** Left and bottom edge inside the picture, width and height. */
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Which way the missiles point: up to the right and a little toward the pilot. */
const AIM = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(new V3(), new V3(0.8, 0.44, 0.42), new V3(0, 1, 0)));

export class MissileDeck {
  /** The finished picture and where it goes: left, bottom, width, height as parts of the screen. Width 0 hides it. */
  public readonly uniforms = { tDeck: { value: null as THREE.Texture | null }, uDeck: { value: new THREE.Vector4() } };
  private readonly scene = new THREE.Scene();
  private readonly cam = new THREE.OrthographicCamera(0, 1, 1, 0, 1, 400);
  private readonly sheet = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  private readonly beads = new Beads(1);
  private readonly sets: { rockets: THREE.InstancedMesh; drones: THREE.InstancedMesh; mirror: boolean }[];
  private readonly glass: THREE.InstancedMesh;
  /** Floor line and depth of each card's reflection. */
  private readonly floors = new THREE.InstancedBufferAttribute(new Float32Array(RACK.length * 2), 2);
  private slots: Slot[] = [];
  private age = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly r = new THREE.Quaternion();
  private readonly p = new V3();
  private readonly s = new V3();
  private readonly c = new THREE.Color();
  private readonly axis = new V3(0, 0, 1);
  private readonly clear = new THREE.Color();

  constructor(rocket: THREE.BufferGeometry, drone: THREE.BufferGeometry) {
    this.uniforms.tDeck.value = this.sheet.texture;
    const key = new THREE.DirectionalLight("#fff1dc", 2.6);
    key.position.set(-5, 9, 7);
    const rim = new THREE.DirectionalLight("#8fd0ff", 2);
    rim.position.set(8, -2, -3);
    this.scene.add(key, rim);
    this.cam.position.z = 200;

    this.sets = [false, true].map((mirror) => {
      const paint = rocketPaint(mirror ? 0.45 : 1);
      const make = (shape: THREE.BufferGeometry): THREE.InstancedMesh => {
        const g = mirror ? shape.clone().setAttribute("aFloor", this.floors) : shape;
        const o = new THREE.InstancedMesh(g, paint, RACK.length);
        o.setColorAt(0, this.c);
        o.frustumCulled = false;
        // The reflection is the same missile, turned upside down under the floor line.
        if (mirror) o.scale.y = -1;
        o.renderOrder = mirror ? 1 : 0;
        this.scene.add(o);
        return o;
      };
      return { rockets: make(rocket), drones: make(drone), mirror };
    });

    this.glass = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        vertexShader: "varying vec2 vUv; varying vec3 vC; void main(){ vUv = uv; vC = instanceColor; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }",
        fragmentShader: `varying vec2 vUv; varying vec3 vC; void main(){
          float y = vUv.y - 0.32; vec2 d = vUv - vec2(0.5, 0.6);
          vec3 c = mix(vec3(0.005, 0.007, 0.014), vec3(0.026, 0.034, 0.055), clamp(y * 1.4, 0.0, 1.0));
          /* A lamp in the missile's colour behind it, and its light on the polished floor. */
          c += vC * exp(-dot(d, d) * 8.0) * 0.055;
          c += vC * (y < 0.0 ? 0.07 * exp(y * 9.0) : 0.03 * exp(-y * 22.0));
          c += vec3(0.012, 0.015, 0.02) * smoothstep(0.0, 0.02, vUv.x * 0.6 + vUv.y - 1.05) * (1.0 - smoothstep(0.12, 0.14, vUv.x * 0.6 + vUv.y - 1.05));
          gl_FragColor = vec4(c, 0.86); }`,
      }),
      RACK.length,
    );
    this.glass.setColorAt(0, this.c);
    this.glass.frustumCulled = false;
    this.scene.add(this.glass, this.beads.mesh);
    this.beads.mesh.renderOrder = 2;
  }

  /** Finds the cards on the page. `box` is the game canvas. Small things need fine pixels, so they get extra. */
  private measure(box: DOMRect, ratio: number): void {
    const rects = [...document.querySelectorAll(".missile-card")].filter((e) => !e.closest(".is-away")).map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0);
    this.slots = [];
    this.uniforms.uDeck.value.set(0, 0, 0, 0);
    if (rects.length !== RACK.length) return;
    const l = Math.floor(Math.min(...rects.map((r) => r.left)) - box.left) - EDGE;
    const t = Math.floor(Math.min(...rects.map((r) => r.top)) - box.top) - EDGE;
    const w = Math.ceil(Math.max(...rects.map((r) => r.right)) - box.left) + EDGE - l;
    const h = Math.ceil(Math.max(...rects.map((r) => r.bottom)) - box.top) + EDGE - t;
    this.slots = rects.map((r) => ({ x: r.left - box.left - l, y: t + h - (r.bottom - box.top), w: r.width, h: r.height }));
    this.cam.right = w;
    this.cam.top = h;
    this.cam.updateProjectionMatrix();
    const [pw, ph] = [Math.round(w * ratio), Math.round(h * ratio)];
    if (this.sheet.width !== pw || this.sheet.height !== ph) this.sheet.setSize(pw, ph);
    this.uniforms.uDeck.value.set(l / box.width, 1 - (t + h) / box.height, w / box.width, h / box.height);
  }

  /** `ready` runs from 0 (just fired) to 1. With `rest` the last picture stays for another frame: the slow turn doesn't need more. */
  public render(renderer: THREE.WebGLRenderer, env: THREE.Texture | null, canvas: HTMLElement, show: boolean, pick: number, ready: readonly number[], time: number, dt: number, calm: boolean, rest: boolean): void {
    if (!show) {
      this.uniforms.uDeck.value.z = 0;
      this.slots = [];
      this.age = 0;
      return;
    }
    this.age -= dt;
    if (rest && this.slots.length) return;
    if (this.age <= 0 || !this.slots.length) {
      this.age = 0.4;
      this.measure(canvas.getBoundingClientRect(), renderer.getPixelRatio() * detail.deckRatio);
    }
    if (this.slots.length) this.draw(renderer, env, pick, ready, calm ? 0 : time);
  }

  /** Runs every shader once, so the first real frame doesn't wait for them. */
  public warm(renderer: THREE.WebGLRenderer, env: THREE.Texture | null): void {
    this.slots = RACK.map(() => ({ x: 0, y: 0, w: 1, h: 1 }));
    this.draw(renderer, env, 0, RACK.map(() => 1), 0);
    this.slots = [];
  }

  private draw(renderer: THREE.WebGLRenderer, env: THREE.Texture | null, pick: number, ready: readonly number[], time: number): void {
    this.beads.begin();
    this.slots.forEach((b, i) => {
      const load = ready[i] ?? 1;
      const on = i === pick;
      const color = RACK[i].color;
      this.glass.setMatrixAt(i, this.m.makeScale(b.w, b.h, 1).setPosition(b.x + b.w / 2, b.y + b.h / 2, -100));
      this.glass.setColorAt(i, this.c.set(color).multiplyScalar((on ? 2.6 : 0.9) * (0.25 + 0.75 * load)));
      const size = (Math.min(b.w * 0.92, b.h * 1.05) / 6.9) * (on ? 1.1 : 0.92);
      // A fired missile is gone; the next one slides up from below while it loads.
      const slide = load >= 1 ? 0 : (1 - load) ** 1.5 * -3.4;
      const floor = b.y + b.h * 0.32;
      this.floors.setXY(i, floor, b.h * 0.32);
      for (const set of this.sets) {
        const spin = on ? time * 1.5 : time * 0.35 + i * 1.3;
        const drone = RACK[i].id === "cluster";
        this.q.copy(AIM).multiply(this.r.setFromAxisAngle(this.axis, drone ? Math.sin(spin * 0.8) * 0.45 - 0.3 : spin));
        this.p.set(0, 0, -1).applyQuaternion(this.q).multiplyScalar(size * (slide + (on ? 0.45 : 0.1)));
        this.p.x += b.x + b.w * 0.5;
        this.p.y += b.y + b.h * 0.6;
        if (set.mirror) this.p.y -= 2 * floor;
        this.m.compose(this.p, this.q, this.s.setScalar(size));
        this.c.set(color).multiplyScalar(0.3 + 0.7 * load);
        set.drones.setMatrixAt(i, this.m);
        set.rockets.setMatrixAt(i, this.m);
        (drone ? set.rockets : set.drones).setMatrixAt(i, this.m.makeScale(0, 0, 0));
        set.drones.setColorAt(i, this.c);
        set.rockets.setColorAt(i, this.c);
        if (!on || load < 1 || set.mirror) continue;
        this.beads.push(this.p, this.q, size, color, 0.5, 0.7);
      }
    });
    this.beads.end();
    this.floors.needsUpdate = true;
    for (const o of [this.glass, ...this.sets.flatMap((s) => [s.rockets, s.drones])]) {
      o.instanceMatrix.needsUpdate = true;
      if (o.instanceColor) o.instanceColor.needsUpdate = true;
    }
    this.scene.environment = env;
    this.scene.environmentIntensity = 1.15;
    renderer.getClearColor(this.clear);
    const alpha = renderer.getClearAlpha();
    renderer.setClearColor("#000000", 0);
    renderer.setRenderTarget(this.sheet);
    renderer.clear();
    renderer.render(this.scene, this.cam);
    renderer.setRenderTarget(null);
    renderer.setClearColor(this.clear, alpha);
  }

  public dispose(): void {
    this.sheet.dispose();
    this.beads.dispose();
    this.glass.geometry.dispose();
    (this.glass.material as THREE.Material).dispose();
    this.glass.dispose();
    for (const s of this.sets) {
      (s.rockets.material as THREE.Material).dispose();
      if (s.mirror) for (const o of [s.rockets, s.drones]) o.geometry.dispose();
      s.rockets.dispose();
      s.drones.dispose();
    }
  }
}
