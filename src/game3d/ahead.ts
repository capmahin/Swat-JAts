/**
 * The slow paintings of the world, made one at a time before the game itself is put together. In
 * between the page can breathe, so the loader on the cover moves. Whoever needs one asks `made`
 * for it, and paints it on the spot when it was not prepared.
 */
import { vapour } from "./cloudscape";
import { asphalt, brick, grass, rock, rust, sand, treeAtlas } from "./surfaces";
import { hullSurface, noiseTile, waveTile } from "./textures";

/** What to paint, and about how long each takes compared with the others. */
const PAINTINGS = {
  noise: [noiseTile, 1],
  rock: [rock, 5],
  grass: [grass, 1],
  sand: [sand, 1],
  asphalt: [asphalt, 1],
  rust: [rust, 1],
  brick: [brick, 1],
  trees: [treeAtlas, 1],
  waves: [waveTile, 3],
  clouds: [vapour, 4],
  hull: [() => hullSurface(false), 1.5],
  rustyHull: [() => hullSurface(true), 1.5],
} as const;

type Name = keyof typeof PAINTINGS;
type Made<K extends Name> = ReturnType<(typeof PAINTINGS)[K][0]>;

const shelf = new Map<Name, unknown>();

/** Hands over a painting. Each is given away once: its owner also throws it away. */
export function made<K extends Name>(name: K): Made<K> {
  const ready = shelf.get(name) as Made<K> | undefined;
  shelf.delete(name);
  return ready ?? (PAINTINGS[name][0]() as Made<K>);
}

let rested = 0;

/**
 * Lets the page draw itself and answer, when the last time is more than `after` milliseconds ago.
 * Works in a hidden tab too, where no pictures are asked for.
 */
export async function breathe(after = 45): Promise<void> {
  if (performance.now() - rested < after) return;
  await new Promise<void>((done) => {
    const late = window.setTimeout(done, 60);
    requestAnimationFrame(() => {
      window.clearTimeout(late);
      window.setTimeout(done);
    });
  });
  rested = performance.now();
}

/** Paints everything; `tell` hears the share that is done. */
export async function paintAhead(tell: (share: number, name: Name) => void): Promise<void> {
  const list = Object.entries(PAINTINGS) as Array<[Name, readonly [() => unknown, number]]>;
  const all = list.reduce((t, [, [, much]]) => t + much, 0);
  let done = 0;
  for (const [name, [paint, much]] of list) {
    tell(done / all, name);
    await breathe();
    shelf.set(name, paint());
    done += much;
  }
  tell(1, "hull");
}
