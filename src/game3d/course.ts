/**
 * What a race puts on the road: arches over the start, the gates and the finish, a chequered line,
 * and arrow boards on the outside of the sharper bends. All of it is two drawings, built anew for
 * every race and seen by headlamps like everything else in the street.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { lit } from "./lights";
import { DECK, ROAD_Y, roadBend, roadPoint, roadSlope, tint } from "./roads";
import { groundHeight } from "./terrain";

/** One line of the picture: what stands on an arch. */
export type Banner = "start" | "finish" | "gate" | "check" | "garage";
const ROWS = ["start", "finish", "gate", "check", "garage", "checks", "arrow"] as const;
const WORDS: Record<Banner, [text: string, paper: string, ink: string]> = {
  start: ["START", "#12070c", "#fff6ea"],
  finish: ["FINISH", "#ffd52e", "#12070c"],
  gate: ["GATE", "#c8141b", "#fff6ea"],
  check: ["CHECKPOINT", "#0c62c4", "#ffffff"],
  garage: ["GARAGE", "#18c98a", "#06140d"],
};
const [WIDE, TALL] = [1024, 128];
/** Half the width of an arch, and its height. */
const HALF = DECK + 1.2;
const HIGH = 7.6;

function picture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = WIDE;
  c.height = TALL * ROWS.length;
  const g = c.getContext("2d")!;
  g.textAlign = "center";
  g.textBaseline = "middle";
  ROWS.forEach((row, i) => {
    const y = i * TALL;
    if (row === "checks") {
      for (let a = 0; a < 32; a += 1) for (let b = 0; b < 4; b += 1) {
        g.fillStyle = (a + b) % 2 ? "#f4f2ec" : "#0d0d10";
        g.fillRect(a * 32, y + b * 32, 32, 32);
      }
      return;
    }
    if (row === "arrow") {
      g.fillStyle = "#ffd52e";
      g.fillRect(0, y, WIDE, TALL);
      g.fillStyle = "#12070c";
      for (let a = 0; a < 8; a += 1) {
        const x = a * 128 + 22;
        g.beginPath();
        for (const [px, py] of [[0, 12], [38, 12], [84, 64], [38, 116], [0, 116], [46, 64]]) g.lineTo(x + px, y + py);
        g.fill();
      }
      return;
    }
    const [text, paper, ink] = WORDS[row];
    g.fillStyle = paper;
    g.fillRect(0, y, WIDE, TALL);
    for (let a = 0; a < 3; a += 1) for (let b = 0; b < 3; b += 1) for (const x of [12 + a * 38, WIDE - 126 + a * 38]) {
      g.fillStyle = (a + b) % 2 ? ink : paper;
      g.fillRect(x, y + 7 + b * 38, 38, 38);
    }
    g.fillStyle = ink;
    g.font = `900 96px "Saira Variable", "Arial Narrow", system-ui, sans-serif`;
    g.save();
    g.translate(WIDE / 2, y + TALL / 2 + 6);
    g.scale(1.25, 1);
    g.fillText(text, 0, 0);
    g.restore();
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** A four-cornered piece of the picture: lower left, lower right, upper left, upper right. */
function sheet(p: readonly THREE.Vector3[], row: (typeof ROWS)[number], from = 0, to = 1): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const r = ROWS.indexOf(row);
  // A hair inside its line, or the next one would shine through at the edge.
  const [low, high] = [1 - (r + 0.98) / ROWS.length, 1 - (r + 0.02) / ROWS.length];
  g.setAttribute("position", new THREE.Float32BufferAttribute([0, 1, 2, 1, 3, 2].flatMap((i) => p[i].toArray()), 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 1, 2, 1, 3, 2].flatMap((i) => [i % 2 ? to : from, i < 2 ? low : high]), 2));
  g.computeVertexNormals();
  return g;
}

export class Course {
  public readonly group = new THREE.Group();
  private readonly steel: THREE.InstancedMesh;
  private readonly cloth: THREE.InstancedMesh;
  private readonly art = picture();

  constructor() {
    const frame = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.55 }));
    const print = lit(new THREE.MeshStandardMaterial({ map: this.art, emissiveMap: this.art, emissive: "#ffffff", emissiveIntensity: 0.42, roughness: 0.62, side: THREE.DoubleSide }));
    const one = (m: THREE.Material): THREE.InstancedMesh => {
      const o = new THREE.InstancedMesh(new THREE.BoxGeometry(0.01, 0.01, 0.01), m, 1);
      o.setMatrixAt(0, new THREE.Matrix4());
      o.frustumCulled = false;
      o.receiveShadow = true;
      o.visible = false;
      this.group.add(o);
      return o;
    };
    tintless(this.steel = one(frame));
    this.cloth = one(print);
  }

  public clear(): void {
    this.steel.visible = this.cloth.visible = false;
  }

  /** Puts everything up along a road, for riders who go this way. */
  public lay(road: number, way: 1 | -1, from: number, to: number, arches: ReadonlyArray<readonly [z: number, what: Banner]>): void {
    // Near its own middle the numbers stay small, which keeps the edges still.
    const o = roadPoint(road, from, 0, new THREE.Vector3());
    const [steel, cloth]: [THREE.BufferGeometry[], THREE.BufferGeometry[]] = [[], []];
    // Right of a rider is +u when they go towards -z.
    const at = (z: number, side: number, up: number): THREE.Vector3 => roadPoint(road, z, -way * side, new THREE.Vector3()).sub(o).setY(ROAD_Y + up - o.y);
    const turn = (z: number): number => Math.atan(roadSlope(road, z));
    for (const [z, what] of arches) {
      const yaw = turn(z);
      for (const s of [-1, 1]) {
        const foot = at(z, s * HALF, 0);
        for (const d of [-0.55, 0.55]) steel.push(tint(new THREE.BoxGeometry(0.24, HIGH + 7, 0.24).translate(0, (HIGH - 7) / 2, d).rotateY(yaw).translate(foot.x, foot.y, foot.z), "#2b2e34"));
        for (let y = 0.6; y < HIGH; y += 1.3) steel.push(tint(new THREE.BoxGeometry(0.12, 0.12, 1.1).translate(0, y, 0).rotateY(yaw).translate(foot.x, foot.y, foot.z), "#4a4e56"));
      }
      const mid = at(z, 0, 0);
      for (const y of [HIGH - 2.1, HIGH - 0.1]) for (const d of [-0.55, 0.55]) steel.push(tint(new THREE.BoxGeometry(HALF * 2, 0.16, 0.16).translate(0, y, d).rotateY(yaw).translate(mid.x, mid.y, mid.z), "#2b2e34"));
      // Cloth in front for those who come, and behind for the look back.
      for (const face of [-1, 1]) {
        const k = face * 0.66;
        cloth.push(sheet([[-1, HIGH - 1.95], [1, HIGH - 1.95], [-1, HIGH - 0.2], [1, HIGH - 0.2]].map(([x, y]) => at(z + way * k, x * (HALF - 0.4) * -face, y)), what));
      }
      if (what !== "gate" && what !== "check") cloth.push(sheet([[-1, -1.3], [1, -1.3], [-1, 1.3], [1, 1.3]].map(([x, d]) => at(z + way * d, x * (DECK - 1.6), 0.045)), "checks"));
    }
    // The sharpest point of every bend that is worth a warning.
    const len = Math.abs(to - from);
    const sharp = (d: number): number => roadBend(road, from + way * d, way, 20);
    for (let d = 60; d < len - 40; d += 10) {
      const b = Math.abs(sharp(d));
      if (b < 0.00285 || b < Math.abs(sharp(d - 10)) || b <= Math.abs(sharp(d + 10))) continue;
      const out = sharp(d) > 0 ? 1 : -1;
      for (let i = -1; i <= 1; i += 1) {
        const z = from + way * (d + i * 15);
        const p = roadPoint(road, z, -way * out * (DECK + 1.9), new THREE.Vector3());
        // Over open water there is nothing to stand on.
        if (groundHeight(p.x, p.z) < ROAD_Y - 3) continue;
        const a = (w: number, y: number): THREE.Vector3 => at(z + way * w * 0.35, out * (DECK + 1.9) + w, y);
        const l = -1.5;
        // The arrow points into the bend.
        cloth.push(sheet([a(l, 0.9), a(-l, 0.9), a(l, 2), a(-l, 2)], "arrow", out > 0 ? 0.28125 : 0, out > 0 ? 0 : 0.28125));
        for (const w of [-1.1, 1.1]) {
          const f = a(w, 0);
          steel.push(tint(new THREE.BoxGeometry(0.1, 3.2, 0.1).translate(f.x + way * 0.02, f.y + 0.35, f.z + way * 0.08), "#4a4e56"));
        }
      }
    }
    for (const [mesh, parts] of [[this.steel, steel], [this.cloth, cloth]] as const) {
      for (const g of parts) if (mesh === this.steel) g.deleteAttribute("uv");
      mesh.geometry.dispose();
      mesh.geometry = mergeGeometries(parts);
      for (const g of parts) g.dispose();
      mesh.setMatrixAt(0, new THREE.Matrix4().makeTranslation(o.x, o.y, o.z));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.visible = true;
    }
  }

  public dispose(): void {
    for (const o of [this.steel, this.cloth]) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
      o.dispose();
    }
    this.art.dispose();
  }
}

/** The first shape of the steel needs colours too, as its shader reads them. */
function tintless(o: THREE.InstancedMesh): void {
  const g = o.geometry;
  o.geometry = tint(g, "#2b2e34");
  g.dispose();
}
