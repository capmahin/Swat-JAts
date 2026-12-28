/**
 * Color grades, one look per story act. Edit the numbers here to restyle the game.
 *
 *  shadows    added to the dark parts   [0, 0, 0] is neutral, stay within about +/-0.06
 *  mids       brightness of the middle  [1, 1, 1] is neutral, above 1 lifts a channel
 *  highlights scales the bright parts   [1, 1, 1] is neutral
 *  contrast, saturation                 1 is neutral
 */
export type Rgb = readonly [number, number, number];

export interface Grade {
  shadows: Rgb;
  mids: Rgb;
  highlights: Rgb;
  contrast: number;
  saturation: number;
}

/** Index 0 is the menu; 1 to 4 are the acts. */
export const GRADES: readonly Grade[] = [
  // Menu: deep navy shadows, warm showroom light.
  { shadows: [-0.004, 0.004, 0.02], mids: [1.05, 1.02, 1.03], highlights: [1.05, 1.0, 0.92], contrast: 1.05, saturation: 1.08 },
  // Act I: night patrol, teal shadows against amber fire.
  { shadows: [-0.008, 0.012, 0.024], mids: [1.0, 1.05, 1.08], highlights: [1.06, 1.0, 0.9], contrast: 1.06, saturation: 1.08 },
  // Act II: sickly storm, green-tinged middle.
  { shadows: [-0.006, 0.014, 0.012], mids: [0.98, 1.08, 1.02], highlights: [1.02, 1.03, 0.92], contrast: 1.08, saturation: 1.02 },
  // Act III: violet dread, ember highlights.
  { shadows: [0.014, -0.004, 0.028], mids: [1.06, 0.99, 1.08], highlights: [1.08, 0.98, 0.9], contrast: 1.1, saturation: 1.06 },
  // Act IV: above the storm, clean and golden.
  { shadows: [0.006, 0.004, 0.018], mids: [1.08, 1.05, 1.02], highlights: [1.07, 1.02, 0.9], contrast: 1.04, saturation: 1.14 },
];

const mix3 = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

export function mixGrade(a: Grade, b: Grade, t: number): Grade {
  return {
    shadows: mix3(a.shadows, b.shadows, t),
    mids: mix3(a.mids, b.mids, t),
    highlights: mix3(a.highlights, b.highlights, t),
    contrast: a.contrast + (b.contrast - a.contrast) * t,
    saturation: a.saturation + (b.saturation - a.saturation) * t,
  };
}
