// The server of Team Battle with friends, on Cloudflare's free plan.
//   npm run server:login   once: opens the browser, where you allow it for your account
//   npm run server:up      puts the server online and writes its address into src/battle/address.ts
//   npm run server:try     runs it on this computer only, for "npm run dev"
// If the address could not be read: npm run server:up -- https://team-battle.YOUR-NAME.workers.dev
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const FILE = join(root, "src/battle/address.ts");
const [job, given] = process.argv.slice(2);

function wrangler(args, env = {}) {
  const r = spawnSync(`npx --yes wrangler@4.177.0 ${args}`, { cwd: join(root, "server"), stdio: "inherit", shell: true, env: { ...process.env, WRANGLER_SEND_METRICS: "false", ...env } });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

function write(url) {
  const m = /^https:\/\/([a-z0-9.-]+)\/?$/i.exec(url);
  if (!m) throw new Error(`Not an address: ${url}`);
  const old = readFileSync(FILE, "utf8");
  const now = old.replace(/const ADDRESS = "[^"]*";/, `const ADDRESS = "wss://${m[1]}";`);
  if (!now.includes(`"wss://${m[1]}"`)) throw new Error(`${FILE} has no line with ADDRESS`);
  writeFileSync(FILE, now);
  console.log(`\nThe server is at https://${m[1]}\nThe game knows it now (src/battle/address.ts). Commit and push, and "With friends" appears on your page.\n`);
}

if (job === "login") wrangler("login");
else if (job === "try") wrangler("dev --port 8787");
else if (job === "up" && given) write(given);
else if (job === "up") {
  // The land the server knows is always the land of the game as it is now.
  if (spawnSync(process.execPath, ["tools/land.mjs"], { cwd: root, stdio: "inherit" }).status !== 0) process.exit(1);
  const dir = mkdtempSync(join(tmpdir(), "team-battle-"));
  const out = join(dir, "out.ndjson");
  let url;
  try {
    wrangler("deploy", { WRANGLER_OUTPUT_FILE_PATH: out });
    const lines = existsSync(out) ? readFileSync(out, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
    url = lines.filter((l) => l.type === "deploy").flatMap((l) => l.targets ?? []).find((t) => /workers\.dev/.test(t));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  if (url) write(url.startsWith("http") ? url : `https://${url}`);
  else {
    console.log("\nThe server is online, but its address could not be read. Copy the address that ends in workers.dev from above and run:\n  npm run server:up -- https://team-battle.YOUR-NAME.workers.dev\n");
    process.exit(1);
  }
} else {
  console.log("npm run server:login, server:up or server:try");
  process.exit(1);
}
