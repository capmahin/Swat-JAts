/** Where the server of Team Battle with friends is. "npm run server:up" writes it here. Without it there are only bots to play against. */
const ADDRESS = "wss://team-battle.ghostukab-games.workers.dev";

/** With "npm run dev" the game always asks the server that "npm run server:try" starts, so that new rules can be tried before they go online. */
const HERE = "ws://localhost:8787";

export const SERVER: string = import.meta.env.DEV ? HERE : ADDRESS;
