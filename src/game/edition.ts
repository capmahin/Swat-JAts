/**
 * One game, two editions. "npm run build" makes Swat Jats, the offline game. "npm run build:crazy" makes Jet Fang for
 * CrazyGames: its own name and paint, their SDK, on their site no fullscreen button, and no text under 11 pixels (see vite.config.ts).
 */
export const CRAZY = import.meta.env.MODE === "crazygames";

export const TITLE = CRAZY ? "Jet Fang" : "Swat Jats";
