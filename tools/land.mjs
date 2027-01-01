// Writes server/land.bin: the heights of the arena of Team Battle, for the server, which can't build the land itself.
// Needed again only when the land or the arena changes: node tools/land.mjs
import { build } from "esbuild";
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const code = `
  import { groundHeight } from "./src/game3d/terrain";
  import { Land } from "./src/battle/place";
  const land = new Land(groundHeight);
  land.read();
  module.exports = land.pack();`;
// The land asks the page a few things that do not matter here.
const page = `var window = globalThis, self = globalThis, top = globalThis, location = { search: "", hostname: "", protocol: "http:" }, matchMedia = () => ({ matches: false, addEventListener() {} }); globalThis.location ??= location; globalThis.matchMedia ??= matchMedia; globalThis.window ??= globalThis;`;
const out = await build({ stdin: { contents: code, resolveDir: process.cwd(), loader: "ts" }, bundle: true, platform: "node", format: "cjs", write: false, banner: { js: page }, logLevel: "error", define: { "import.meta.env.MODE": '"production"' } });
const m = { exports: null };
new Function("module", "exports", "require", out.outputFiles[0].text)(m, {}, createRequire(import.meta.url));
writeFileSync("server/land.bin", Buffer.from(m.exports.buffer));
console.log("server/land.bin:", m.exports.length, "heights, highest", Math.max(...m.exports) / 20, "m");
