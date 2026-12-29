import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/** CrazyGames: no text under 11 pixels in a window of 800 x 450. */
const MIN_TEXT = 11;
const readable = (size: string): string =>
  size.replace(/^(clamp\(\s*)?(\d*\.?\d+)(px|rem)/, (all, clamp: string | undefined, n: string, unit: string) => {
    const least = unit === "px" ? MIN_TEXT : MIN_TEXT / 16;
    return Number(n) < least ? `${clamp ?? ""}${least}${unit}` : all;
  });

/** Turns index.html into the page of the CrazyGames edition, Jet Fang (see src/game/edition.ts). */
const crazyPage: Plugin = {
  name: "crazy-page",
  transformIndexHtml: {
    order: "pre",
    handler: (html) => ({
      html: html
        .replace("<html ", '<html class="crazy" ')
        .replace(/ *<link [^>]*>\r?\n/g, "")
        .replace(/ *<span>Press any key[^\n]*\n/, "")
        .replace(/<title>[^<]*/, "<title>Jet Fang")
        .replace(/SWAT JATS|Swat Jats/g, "Jet Fang")
        .replace("three black and red jets", "three jets")
        .replace("</style>", "  html, body { height: 100%; overflow: hidden; overscroll-behavior: none; user-select: none; -webkit-user-select: none; }\n    </style>"),
      tags: [{ tag: "script", attrs: { src: "https://sdk.crazygames.com/crazygames-sdk-v3.js", defer: true }, injectTo: "head-prepend" }],
    }),
  },
};

/**
 * The finished page is one file of more than 2 MB, and a browser shows it from the top down. So the cover and its loader
 * come first and the game's code and styles last; the code carries its size, for the loader to count.
 */
const coverFirst: Plugin = {
  name: "cover-first",
  enforce: "post",
  generateBundle: {
    order: "post",
    handler: (_, bundle) => {
      const page = bundle["index.html"];
      if (page?.type !== "asset") return;
      let html = String(page.source);
      const cut = (from: string, to: string): string => {
        const a = html.indexOf(from);
        const b = html.indexOf(to, a);
        if (a < 0 || b < 0) throw new Error(`cover-first: ${from} is not in the page`);
        const part = html.slice(a, b + to.length);
        html = html.slice(0, a) + html.slice(b + to.length);
        return part;
      };
      const code = cut('<script type="module"', "</script>");
      const style = cut('<style rel="stylesheet"', "</style>");
      const size = code.length + style.length;
      const end = html.lastIndexOf("</body>");
      html = `${html.slice(0, end)}<script>window.__size=${size}</script>\n${style.replace("<style ", '<style id="game-style" ')}\n${code.replace("<script ", () => '<script id="game-code" ')}\n${html.slice(end)}`;
      page.source = html;
    },
  },
};

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const crazy = mode === "crazygames";
  return {
    plugins: [react(), tailwindcss(), viteSingleFile(), coverFirst, crazy && crazyPage],
    define: { __BUILD__: JSON.stringify(Date.now().toString(36)) },
    publicDir: crazy ? "crazygames/public" : "public",
    build: { outDir: crazy ? "dist-crazygames" : "dist" },
    css: crazy
      ? {
          postcss: {
            plugins: [
              {
                postcssPlugin: "readable-text",
                Declaration: {
                  "font-size": (d) => {
                    const v = readable(d.value);
                    if (v !== d.value) d.value = v;
                  },
                },
              },
            ],
          },
        }
      : undefined,
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "src"),
      },
    },
  };
});
