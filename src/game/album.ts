/**
 * Remembers the hangar pictures in this browser. Taking them needs shaders of their own, so a second visit
 * starts faster with the old ones. A new version of the game or another paint throws them away.
 */
const KEY = "swatjats.album.v1";

export const album = {
  /** All pictures in a paint, or null when even one is missing. */
  open(color: number, count: number): string[] | null {
    if (import.meta.env.DEV) return null;
    try {
      const [build, paint, ...list] = (localStorage.getItem(KEY) ?? "").split("\n");
      return build === __BUILD__ && Number(paint) === color && list.length === count && list.every((x) => x.startsWith("data:image/")) ? list : null;
    } catch {
      return null;
    }
  },
  keep(color: number, list: readonly string[]): void {
    if (import.meta.env.DEV || list.some((x) => !x)) return;
    try {
      localStorage.setItem(KEY, [__BUILD__, color, ...list].join("\n"));
    } catch {
      // No room: the pictures are simply taken again next time.
      try {
        localStorage.removeItem(KEY);
      } catch {
        /* storage unavailable */
      }
    }
  },
};
