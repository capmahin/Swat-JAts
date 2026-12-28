/** The missiles a pilot can pick in flight. The menu on screen and the 3D engine share this list. */
export type MissileId = "hunter" | "swarm" | "cluster" | "shock" | "inferno";

export interface MissileSpec {
  id: MissileId;
  name: string;
  note: string;
  color: string;
  /** Seconds until the next one is ready. */
  reload: number;
  /** Damage to a boss. One hit destroys any other jet, except from the small swarm missiles. */
  dmg: number;
  /** Everything this close to the blast is hurt too. */
  reach: number;
  speed: number;
}

export const RACK: readonly MissileSpec[] = [
  { id: "hunter", name: "Hunter", note: "Fastest, short reload", color: "#f2e63d", reload: 4, dmg: 45, reach: 70, speed: 900 },
  { id: "swarm", name: "Swarm", note: "Eight small missiles, many targets", color: "#e06bff", reload: 8, dmg: 8, reach: 60, speed: 600 },
  { id: "cluster", name: "Cluster", note: "Bursts into a string of bombs", color: "#5dff6a", reload: 10, dmg: 50, reach: 90, speed: 700 },
  { id: "shock", name: "Shock", note: "Lightning jumps to nearby jets", color: "#4cc4ff", reload: 12, dmg: 55, reach: 90, speed: 720 },
  { id: "inferno", name: "Inferno", note: "Giant fireball, slow reload", color: "#ff5a1f", reload: 18, dmg: 110, reach: 260, speed: 640 },
];

/** What the screen needs to draw the missile menu. */
export interface RackState {
  pick: number;
  /** 0..1 readiness, in the order of RACK. */
  ready: number[];
  /** The camera follows fired missiles. */
  view: boolean;
  /** A missile is being followed right now. */
  watching: boolean;
}
