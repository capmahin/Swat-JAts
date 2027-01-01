/** Where the server of Team Battle with friends is. "npm run server:up" writes it here. Without it there are only bots to play against. */
const ADDRESS = "wss://team-battle.ghostukab-games.workers.dev";

/** On the developer's own computer: the server that "npm run server:try" starts. */
const HERE = "ws://localhost:8787";

export const SERVER: string = ADDRESS || (import.meta.env.DEV ? HERE : "");
