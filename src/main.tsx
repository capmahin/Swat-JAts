import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/saira/standard.css";
import "@fontsource/saira-stencil-one/latin.css";
import "./index.css";
import "./menu.css";
import App from "./App";
import { portal } from "./game/portal";
import { isHolder } from "./game/sideways";

function start(): void {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}

// Building the 3D world keeps the page busy for a few seconds, so let the cover art appear first.
const art = document.querySelector<HTMLImageElement>("#cover img");
const wait = (ms: number): Promise<void> => new Promise((done) => window.setTimeout(done, ms));
const online = portal.open();
if (!isHolder()) void Promise.race([art?.decode().catch(() => undefined), wait(600)])
  .then(() => wait(60))
  .then(() => online)
  .then(start);
