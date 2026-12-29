import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/saira/standard.css";
import "@fontsource/saira-stencil-one/latin.css";
import "./index.css";
import "./menu.css";
import App from "./App";
import { loading } from "./game/loading";
import { portal } from "./game/portal";
import { isHolder } from "./game/sideways";
import { breathe, paintAhead } from "./game3d/ahead";

function start(): void {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}

const WORDS: Partial<Record<string, string>> = { noise: "Painting rock and sand", waves: "Raising the sea", clouds: "Gathering the clouds", hull: "Painting the jets" };

/** The slow part in small steps, so that the loader on the cover keeps moving. */
async function build(): Promise<void> {
  if (!new URLSearchParams(window.location.search).has("classic")) {
    let word = "";
    await paintAhead((k, name) => loading.to("paint", k, (word = WORDS[name] ?? word)));
  }
  // The world is put together in one go: the missile glides on while the page is busy.
  loading.to("build", 1, "Lifting the mountains", 2400);
  await breathe(0);
}

// Building the 3D world keeps the page busy for a few seconds, so let the cover art appear first.
const art = document.querySelector<HTMLImageElement>("#cover img");
const wait = (ms: number): Promise<void> => new Promise((done) => window.setTimeout(done, ms));
const online = portal.open();
if (!isHolder()) loading.hold();
if (!isHolder()) void Promise.race([art?.decode().catch(() => undefined), wait(600)])
  .then(() => wait(60))
  .then(build)
  .then(() => online)
  .then(start);
