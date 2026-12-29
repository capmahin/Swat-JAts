/**
 * The loader on the cover. It is drawn by the small script in index.html, which runs long before
 * the game does; this is the game's side of it. The number is real: it follows the download, the
 * paintings, the shaders the graphics driver has finished, and the pictures of the hangar.
 */
declare global {
  interface Window {
    /** Moves the loader to a share from 0 to 1. `glide`: milliseconds the missile takes to get there. */
    __load?: (share: number, word?: string, glide?: number) => void;
  }
}

/** Where each part of the work begins and ends. */
export const PART = { paint: [0.3, 0.48], build: [0.48, 0.58], arm: [0.58, 0.88], hangar: [0.88, 1] } as const;

const block = (event: Event): void => event.stopPropagation();

export const loading = {
  /** Reports `k`, 0 to 1, of one part. */
  to(part: keyof typeof PART, k: number, word: string, glide?: number): void {
    const [a, b] = PART[part];
    window.__load?.(a + (b - a) * k, word, glide);
  },
  /** Nothing behind the cover may react yet. */
  hold: (): void => window.addEventListener("keydown", block, true),
  release: (): void => window.removeEventListener("keydown", block, true),
  /** Shows the full number for a moment. */
  async full(): Promise<void> {
    window.__load?.(1, "Ready for take-off");
    await new Promise((done) => window.setTimeout(done, 170));
  },
};
