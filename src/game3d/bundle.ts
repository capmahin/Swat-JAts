/**
 * Fewer, bigger drawing jobs for phones. Every separate thing on screen costs their processor the
 * same bit of work, large or small, so things that lie still are handed over together.
 */
import * as THREE from "three";

/** Makes a material fit for Sheets: the pieces already lie at their place, so nothing has to be moved while drawing. */
export function settled<T extends THREE.Material>(m: T): T {
  const before = m.onBeforeCompile;
  m.onBeforeCompile = (sh, renderer) => {
    before.call(m, sh, renderer);
    sh.vertexShader = sh.vertexShader.replace("#include <batching_pars_vertex>", "").replace("#include <batching_vertex>", "mat4 batchingMatrix = mat4(1.0);");
  };
  const key = m.customProgramCacheKey();
  m.customProgramCacheKey = () => `${key}|settled`;
  return m;
}

/** Many pieces of surface in world coordinates, drawn in one go. Pieces out of view are left out. */
export class Sheets {
  public readonly mesh: THREE.BatchedMesh;
  private readonly free: number[] = [];
  private made = 0;

  constructor(
    material: THREE.Material,
    private readonly slots: number,
    private readonly points: number,
    private readonly corners: number,
  ) {
    this.mesh = new THREE.BatchedMesh(slots, slots * points, slots * corners, material);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    // The renderer looks for this and, finding nothing at all, would prepare the material again for every picture.
    Object.assign(this.mesh, { colorTexture: null });
  }

  /** Returns the piece's number, or -1 when there is no room for it. */
  public add(g: THREE.BufferGeometry): number {
    if (g.getAttribute("position").count > this.points || (g.index?.count ?? 0) > this.corners) return -1;
    let id = this.free.pop() ?? -1;
    if (id >= 0) this.mesh.setGeometryAt(id, g);
    else if (this.made < this.slots) {
      id = this.mesh.addInstance(this.mesh.addGeometry(g, this.points, this.corners || -1));
      this.made += 1;
    } else return -1;
    this.mesh.setVisibleAt(id, true);
    return id;
  }

  public show(id: number, on: boolean): void {
    this.mesh.setVisibleAt(id, on);
  }

  public drop(id: number): void {
    if (id < 0) return;
    this.mesh.setVisibleAt(id, false);
    this.free.push(id);
  }

  public dispose(): void {
    this.mesh.dispose();
  }
}

/** All copies of one thing in the whole world as a single instanced mesh, put together again when land comes or goes. */
export class Pool {
  public readonly mesh: THREE.InstancedMesh;
  private readonly parts = new Map<string, { at: Float32Array; tint: Float32Array | null; x: number; z: number }>();
  private stale = false;

  constructor(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    private readonly tinted: boolean,
    /** Pieces of land farther away than this are left out. */
    private readonly reach: number,
  ) {
    this.mesh = new THREE.InstancedMesh(geometry, material, 1);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    if (tinted) this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
  }

  public add(key: string, list: readonly THREE.Matrix4[], x: number, z: number, size: number, tint: ((i: number) => THREE.Color) | null): void {
    if (list.length === 0) return;
    const at = new Float32Array(list.length * 16);
    const colors = tint ? new Float32Array(list.length * 3) : null;
    list.forEach((m, i) => {
      m.toArray(at, i * 16);
      at[i * 16 + 12] += x;
      at[i * 16 + 14] += z;
      if (tint && colors) tint(i).toArray(colors, i * 3);
    });
    this.parts.set(key, { at, tint: colors, x: x + size / 2, z: z + size / 2 });
    this.stale = true;
  }

  public drop(key: string): void {
    if (this.parts.delete(key)) this.stale = true;
  }

  /** `moved` says that the middle of the map lies somewhere else now. */
  public settle(x: number, z: number, moved: boolean): void {
    if (!this.stale && !moved) return;
    this.stale = false;
    const near = [...this.parts.values()].filter((p) => Math.max(Math.abs(p.x - x), Math.abs(p.z - z)) <= this.reach);
    const n = near.reduce((sum, p) => sum + p.at.length / 16, 0);
    const m = this.mesh;
    if (n > m.instanceMatrix.count) {
      const room = Math.ceil(n * 1.5);
      m.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(room * 16), 16);
      if (this.tinted) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(room * 3).fill(1), 3);
    }
    let i = 0;
    for (const p of near) {
      m.instanceMatrix.array.set(p.at, i * 16);
      if (p.tint) m.instanceColor?.array.set(p.tint, i * 3);
      i += p.at.length / 16;
    }
    m.count = n;
    m.visible = n > 0;
    for (const a of [m.instanceMatrix, m.instanceColor]) {
      if (!a) continue;
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * a.itemSize);
      a.needsUpdate = true;
    }
  }
}
