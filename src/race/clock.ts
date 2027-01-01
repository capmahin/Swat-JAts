/**
 * The race clock as it stands right now. The instruments hear of a race ten times a second, which is too slow
 * for hundredths: those who show them read this for every picture.
 */
export const CLOCK: { time: number; left: number | null } = { time: 0, left: null };
