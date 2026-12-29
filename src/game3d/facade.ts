/**
 * The skin of the town. One material draws every wall: brick, plaster, glass, shop windows, roller
 * doors, neon. Behind each pane lies a real room, found by following the look into it, so lights,
 * back walls and blinds shift as you ride past.
 */
import * as THREE from "three";
import { detail } from "./detail";
import { lit } from "./lights";

/** What a wall is made of. */
export const WALL = { plain: 0, windows: 1, glass: 2, shop: 3, glow: 4, sheet: 5, sign: 6, roof: 7, paving: 8, ramp: 9, brick: 10 } as const;

export const SIGNS = ["MOTO WERKS", "OAKHAVEN DINER", "HOTEL ASH", "NOODLES 24H", "LANTERN BAR", "FUEL", "GARAGE", "RADIO SHELF", "PHARMACY", "CINEMA", "TATTOO", "OPEN", "PAWN", "ARCADE", "COFFEE", "TYRES"] as const;
const SIGN_TONES = ["#ff3b2a", "#ffb02e", "#ff5fae", "#27e0ff", "#ffd45a", "#ff4a2a", "#62ff8a", "#9a7bff", "#4dff9a", "#ffdf6e", "#ff4f7d", "#35ffd0", "#ffe14a", "#c65bff", "#ffc27a", "#5ab6ff"];
export const signTone = (i: number): string => SIGN_TONES[i % SIGN_TONES.length];

/** Neon lettering, two columns of eight. */
function signSheet(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 1024;
  const g = c.getContext("2d")!;
  g.fillStyle = "#000";
  g.fillRect(0, 0, 1024, 1024);
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineJoin = g.lineCap = "round";
  SIGNS.forEach((s, i) => {
    const [x, y] = [(i % 2) * 512 + 256, Math.floor(i / 2) * 128 + 64];
    let size = 78;
    do g.font = `${i % 3 === 1 ? "italic " : ""}800 ${(size -= 4)}px "Space Grotesk", "Trebuchet MS", system-ui, sans-serif`;
    while (g.measureText(s).width > 440);
    // A tube: a wide dim halo, the coloured glass, and the white-hot gas in its middle.
    g.strokeStyle = SIGN_TONES[i];
    for (const [w, a] of [[22, 0.08], [13, 0.18], [6, 1]] as const) {
      g.globalAlpha = a;
      g.lineWidth = w;
      g.strokeText(s, x, y);
    }
    g.globalAlpha = 1;
    g.strokeStyle = "#fff";
    g.lineWidth = 1.8;
    g.strokeText(s, x, y);
    if (i % 4 === 2) {
      g.strokeStyle = SIGN_TONES[(i + 3) % 16];
      g.lineWidth = 5;
      g.strokeRect(x - 240, y - 52, 480, 104);
    }
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const FRAG = `
varying vec4 vWall; varying vec3 vWp2, vWn2; uniform sampler2D uNoise, tSigns, tBrick; uniform float uLamps, uTime, uRain, uSnow;
vec3 fGlow; float fRough, fMetal; vec2 fTilt;
float h1(vec2 p){ p = fract(p * vec2(0.1031, 0.1131)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
/* The room behind a pane. p: place on the glass, d: look, x right, y up, z into the house. */
vec3 room(vec2 p, vec3 d, vec2 size, float deep, vec2 id, float on, float shop){
  float a = h1(id), b = h1(id + 17.3);
  vec3 paint = mix(vec3(0.62, 0.5, 0.38), vec3(0.42, 0.5, 0.56), a); paint = mix(paint, vec3(0.7, 0.66, 0.58), b);
  vec3 lamp = mix(vec3(1.0, 0.66, 0.34), vec3(0.72, 0.9, 1.0), step(0.72, b)) * on;
  vec3 inv = 1.0 / vec3(abs(d.x) < 1e-3 ? 1e-3 : d.x, abs(d.y) < 1e-3 ? 1e-3 : d.y, max(d.z, 0.02));
  vec2 t2 = (step(vec2(0.0), d.xy) * size - p) * inv.xy; float tz = deep * inv.z, t = min(min(t2.x, t2.y), tz);
  vec3 h = vec3(p, 0.0) + d * t; vec3 c = paint;
  if (t == tz) {
    c *= 0.9;
    /* Something stands at the back: shelves in a shop, a cupboard, a door or a picture elsewhere. */
    vec2 q = h.xy / size; float k = shop > 0.5 ? step(0.12, fract(q.y * 5.0)) * step(0.05, fract(q.x * 3.0)) : step(abs(q.x - 0.2 - 0.6 * a), 0.16) * step(q.y, 0.35 + 0.4 * b);
    c = mix(c, shop > 0.5 ? vec3(h1(floor(vec2(q.x * 24.0, q.y * 5.0)) + id), h1(floor(vec2(q.x * 24.0, q.y * 5.0)) + id + 3.0), 0.35) * 0.9 : vec3(0.2, 0.14, 0.1), k * (shop > 0.5 ? 0.8 : 0.85));
  } else if (t == t2.y) c = d.y > 0.0 ? vec3(0.75) : vec3(0.24, 0.17, 0.12) * (0.8 + 0.4 * step(0.5, fract(h.x * 1.5)));
  /* One lamp under the ceiling, and dark corners. */
  vec3 l = vec3(size.x * 0.5, size.y * 0.92, deep * 0.5) - h; float fall = 1.0 / (0.35 + dot(l, l) * 0.16);
  return c * (lamp * fall * 1.5 + 0.012);
}
void facade(vec3 n, vec3 v, inout vec3 c){
  int kind = int(vWall.z + 0.5); vec2 p = vWall.xy; float seed = floor(vWall.w), tone = fract(vWall.w);
  fGlow = vec3(0.0); fRough = 0.86; fMetal = 0.0; fTilt = vec2(0.0);
  float big = texture2D(uNoise, p / 23.0 + seed * 0.13).b, fine = texture2D(uNoise, p / 3.1 + seed * 0.37).a;
  vec3 T = vec3(n.z, 0.0, -n.x); T = length(T) > 0.1 ? normalize(T) : vec3(1.0, 0.0, 0.0);
  vec3 d = vec3(dot(-v, T), -v.y, dot(v, n)); /* into the wall */
  float far = length(vWp2 - cameraPosition);
  bool brick = kind == 10 || (kind == 1 && tone > 0.5);
  if (brick) {
    vec3 b = texture2D(tBrick, p / 5.2).rgb; c *= mix(vec3(0.62), b * 2.1, 1.0 - smoothstep(140.0, 420.0, far)) * (0.75 + 0.5 * big);
  } else if (kind == 0 || kind == 1) c *= (0.72 + 0.42 * big) * (0.9 + 0.2 * fine) * (1.0 - 0.3 * smoothstep(0.52, 0.75, texture2D(uNoise, vec2(p.x / 1.9, p.y / 31.0) + seed).b)); /* streaks of rain down the plaster */
  if (kind == 1 || kind == 2 || kind == 3) {
    vec2 cell = kind == 1 ? vec2(3.0, 3.4) : kind == 2 ? vec2(1.7, 3.6) : vec2(4.2, 4.4);
    vec2 id = floor(p / cell), q = p - id * cell; id += seed * 7.0;
    vec4 pane = kind == 1 ? vec4(0.72, 0.95, 2.28, 2.85) : kind == 2 ? vec4(0.06, 0.16, 1.64, 3.5) : vec4(0.14, 0.55, 4.06, 3.35);
    vec2 aa = fwidth(p) * 0.8 + 0.004;
    vec2 in0 = smoothstep(pane.xy - aa, pane.xy + aa, q) * (1.0 - smoothstep(pane.zw - aa, pane.zw + aa, q)); float open = in0.x * in0.y;
    /* The glass sits a hand's breadth inside the wall. */
    vec2 g = q; if (kind == 1) g += d.xy / max(d.z, 0.2) * 0.2;
    vec2 in1 = step(pane.xy, g) * step(g, pane.zw); float sunk = kind == 1 ? in1.x * in1.y : 1.0;
    if (open > 0.0) {
      float who = h1(id), on = step(who, kind == 3 ? 0.8 : kind == 2 ? 0.34 + 0.2 * h1(vec2(id.y, seed)) : 0.42) * uLamps;
      /* Glass offices light whole floors. */
      if (kind == 2 && h1(vec2(id.y, seed + 5.0)) > 0.8) on = uLamps;
      vec2 bars = kind == 1 ? abs(g - vec2((pane.x + pane.z) * 0.5, pane.y + 1.15)) : vec2(1.0); float frame = 1.0 - (1.0 - smoothstep(0.035, 0.035 + aa.x, bars.x)) ; frame *= smoothstep(0.035, 0.035 + aa.y, bars.y);
      vec3 in2;
      ${detail.phone
        ? "in2 = mix(vec3(0.62, 0.42, 0.24), vec3(0.4, 0.5, 0.56), step(0.72, h1(id + 17.3))) * on * (0.5 + 0.7 * (g.y - pane.y) / (pane.w - pane.y));"
        : "in2 = room(g - (kind == 3 ? vec2(0.0) : vec2(0.0)), normalize(d), cell, kind == 3 ? 6.0 : 4.2, id, on, kind == 3 ? 1.0 : 0.0);"}
      if (kind != 3) {
        float blind = h1(id + 5.7), down = blind > 0.6 ? pane.w - (blind - 0.6) * 2.2 * (pane.w - pane.y) : 99.0;
        if (g.y > down) in2 = vec3(0.6, 0.52, 0.42) * (0.02 + on * 0.55) * (0.85 + 0.15 * step(0.4, fract(g.y * 9.0)));
      }
      vec3 glass = kind == 2 ? vec3(0.012, 0.02, 0.026) + 0.03 * c : vec3(0.012, 0.015, 0.018);
      vec3 wood = kind == 1 ? c * 0.55 + 0.03 : vec3(0.05);
      c = mix(c, mix(mix(c * 0.45, wood, sunk), glass, sunk * frame), open);
      float seen = open * sunk * frame, f = 0.06 + 0.94 * pow(1.0 - clamp(d.z, 0.0, 1.0), 5.0);
      fGlow += in2 * seen * (1.0 - f) * (kind == 3 ? 1.7 : 1.15);
      fRough = mix(fRough, kind == 2 ? 0.05 : 0.09, seen); if (kind == 2) { fTilt = (vec2(h1(id + 1.0), h1(id + 2.0)) - 0.5) * 0.018 * seen; fMetal = 0.35 * seen; }
    }
    if (kind == 2) { float rib = 1.0 - open; c = mix(c, vec3(0.16, 0.17, 0.18) * (0.6 + tone), rib); fRough = mix(fRough, 0.34, rib); fMetal = mix(fMetal, 0.85, rib); }
  } else if (kind == 4) { fGlow = c * (0.06 + uLamps); c *= 0.1; fRough = 0.4; }
  else if (kind == 5) {
    /* Corrugated or slatted steel. */
    float w = tone > 0.5 ? p.y * 5.0 : p.x * 3.2, r = fract(w) - 0.5, soft = clamp(1.0 - fwidth(w) * 1.4, 0.0, 1.0); fTilt = tone > 0.5 ? vec2(0.0, r * soft * 0.9) : vec2(r * soft * 0.9, 0.0);
    c *= (0.7 + 0.5 * big) * (1.0 - 0.35 * soft * abs(r) * 2.0); fRough = 0.42 + 0.3 * fine; fMetal = 0.55; c = mix(c, vec3(0.2, 0.08, 0.035), smoothstep(0.55, 0.72, big * 0.6 + fine * 0.42) * 0.8);
  } else if (kind == 6) {
    vec3 s = texture2D(tSigns, p).rgb; float hum = 0.93 + 0.07 * sin(uTime * 47.0 + seed); if (h1(vec2(seed, 3.0)) > 0.86) hum *= step(0.12, fract(sin(floor(uTime * 9.0) + seed) * 91.7));
    fGlow = s * s * 7.0 * (0.12 + uLamps) * hum; c = vec3(0.018); fRough = 0.3;
  } else if (kind == 7) { c *= 0.5 + 0.7 * big * fine; fRough = 0.95; }
  else if (kind == 8) {
    /* Slabs, with a pale kerb along the edge. */
    vec2 s = p / vec2(1.5, 1.5), e = abs(fract(s) - 0.5), w = fwidth(s); float gap = max(smoothstep(0.482 - w.x, 0.49, e.x), smoothstep(0.482 - w.y, 0.49, e.y)) * clamp(1.0 - max(w.x, w.y) * 2.0, 0.0, 1.0);
    c *= (0.62 + 0.5 * big + 0.25 * (h1(floor(s)) - 0.5)) * (1.0 - gap * 0.55); float pud = smoothstep(0.5, 0.62, big + 0.12 * uRain); fRough = mix(0.8, 0.07, pud * (0.25 + 0.75 * uRain)); c *= 1.0 - 0.5 * pud * uRain;
  } else if (kind == 9) {
    float plank = fract(p.y * 1.4); c *= (0.65 + 0.6 * texture2D(uNoise, vec2(p.x / 7.0, p.y / 1.3)).b) * (0.6 + 0.4 * smoothstep(0.0, 0.05, plank)); fRough = 0.75;
    /* Warning stripes on both edges. */
    if (tone > 0.5) c = mix(vec3(0.9, 0.5, 0.02), vec3(0.02), step(0.5, fract((p.x + p.y) * 1.1)));
  }
  float wetness = uRain * (0.5 + 0.5 * n.y); fRough *= 1.0 - 0.45 * wetness; c *= 1.0 - 0.28 * wetness * step(0.5, fRough);
  c = mix(c, vec3(0.6, 0.68, 0.78), smoothstep(0.6, 0.95, n.y) * smoothstep(0.25, 0.8, uSnow + fine * 0.25 - 0.12) * 0.85);
}`;

export function facade(shared: Record<string, THREE.IUniform>, brick: THREE.Texture): { material: THREE.MeshStandardMaterial; dispose(): void } {
  const signs = signSheet();
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, envMapIntensity: 0.8 });
  m.customProgramCacheKey = () => "facade";
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uNoise: shared.uNoise, uLamps: shared.uLamps, uTime: shared.uTime, uRain: shared.uRain, uSnow: shared.uSnow, tSigns: { value: signs }, tBrick: { value: brick } });
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 aWall; varying vec4 vWall; varying vec3 vWp2, vWn2;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n vWall = aWall; vWp2 = (modelMatrix * vec4(transformed, 1.0)).xyz; vWn2 = objectNormal;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAG}`)
      .replace("#include <color_fragment>", "#include <color_fragment>\n vec3 fN = normalize(vWn2); facade(fN, normalize(cameraPosition - vWp2), diffuseColor.rgb);")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = clamp(fRough, 0.04, 1.0);")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = fMetal;")
      .replace("#include <normal_fragment_maps>", "if (fTilt != vec2(0.0)) { vec3 fT = normalize(vec3(fN.z, 0.0, -fN.x) + 1e-4); normal = normalize((viewMatrix * vec4(normalize(fN + fT * fTilt.x + vec3(0.0, fTilt.y, 0.0)), 0.0)).xyz); }")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n totalEmissiveRadiance += fGlow;");
  };
  lit(m);
  return {
    material: m,
    dispose: () => {
      m.dispose();
      signs.dispose();
    },
  };
}
