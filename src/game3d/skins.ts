/**
 * Artwork for boats and jet skis. Each pattern is worked out by the shader on the shape itself, so
 * it runs over edges, fins and wings without a seam and stays sharp however close the camera is.
 * The colours come from the skin: ground, main, second and fine line.
 */
const BASE = `
float ink(float v, float at){ float f = fwidth(v) + 0.001; return smoothstep(at - f, at + f, v); }
float art21(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
/* Returns the colour; r is the roughness, m how much of a metal it is, g what it gives off by itself. */
vec3 artwork(vec3 p, vec3 a, vec3 b, vec3 c, vec3 d, inout float r, inout float m, inout vec3 g){
  vec3 q = p / (uCrate.w * 1.9); float z = q.z, w = q.y + abs(q.x) * 0.75;
  float big = texture2D(uNoise, vec2(z, w) * 0.19 + 0.31).b, mid = texture2D(uNoise, vec2(z, w) * 0.63).b;`;

const PATTERNS = [
  `  /* Flames lick back from the bow: long tongues that curl and end in a point, one colour inside the other. */
  float t = z + 2.05, lane = w * 2.3 + 0.2 * sin(t * 2.7 + 0.6) * smoothstep(0.1, 1.2, t) + 0.5;
  float id = floor(lane), s = abs(fract(lane) - 0.5) * 2.0, h = art21(vec2(id, 3.0));
  /* Width of a tongue at this place, from full at the root to nothing at its tip. */
  float tip = 1.6 + 1.7 * h, body = 1.0 - s, need = pow(clamp(t / tip, 0.0, 1.0), 1.5);
  float e = (body - need) * (0.45 + 0.55 * smoothstep(0.0, 0.5, t)) + 0.35 * smoothstep(0.45, 0.0, t); vec3 k = a;
  k = mix(k, d, ink(e, -0.07)); k = mix(k, b, ink(e, 0.0)); k = mix(k, mix(b, c, 0.7), ink(e, 0.16)); k = mix(k, d, ink(e, 0.34)); k = mix(k, vec3(1.0, 0.9, 0.6), ink(e, 0.55));
  return k;`,
  `  /* Tiger: stripes that come down from the back and up from the belly in turn, each ending in a point. */
  float v = z * 3.1 + 0.42 * sin(w * 4.2 + z * 2.3) + 0.35 * sin(z * 1.7 - w * 2.6), h = smoothstep(-0.12, 0.72, w);
  float wide = mix(0.36 * pow(h, 0.7), 0.3 * pow(1.0 - h, 0.7), step(0.5, fract(v * 0.5))) * (0.8 + 0.4 * art21(vec2(floor(v), 5.0)));
  vec3 k = mix(d, b, smoothstep(-0.05, 0.42, w + (mid - 0.5) * 0.3)); k = mix(k, c, smoothstep(0.6, 1.3, w) * 0.5);
  return mix(k, a, (1.0 - ink(abs(fract(v) - 0.5), wide)) * step(0.02, wide));`,
  `  /* Koi: glossy pearl with red patches, and black ones that overlap them. */
  float one = texture2D(uNoise, vec2(z, w) * 0.27 + 0.13).b + (mid - 0.5) * 0.22, two = texture2D(uNoise, vec2(z, w) * 0.41 + 0.57).b + (mid - 0.5) * 0.3;
  vec3 k = a * (0.94 + 0.12 * mid);
  k = mix(k, mix(b, c, smoothstep(0.54, 0.7, one)), ink(one, 0.53)); k = mix(k, d, ink(two, 0.63));
  r = 0.2; return k;`,
  `  /* Rows of round waves, the way they are printed on cloth; they fade out towards the stern. */
  vec2 o = vec2(z * 3.6, w * 7.2); float best = 9.0; float id = 0.0;
  for (int i = 0; i < 3; i++) { float row = floor(o.y) - float(i); float shift = mod(row, 2.0) * 0.5; float cx = floor(o.x + shift) + 0.5 - shift; float l = length(vec2(o.x - cx, (o.y - row) * 0.5)); if (l < 0.62 && best > 8.0) { best = l; id = art21(vec2(cx, row)); } }
  float ring = best > 8.0 ? 0.0 : ink(abs(fract(best * 6.4) - 0.5), 0.23), high = smoothstep(1.5, -1.6, z + (big - 0.5) * 2.0);
  vec3 k = mix(a, mix(b, c, id), 0.75); k = mix(k, d, ring * (0.35 + 0.65 * high));
  return mix(a, k, 0.25 + 0.75 * high);`,
  `  /* Night grid: thin lines that glow, with a pulse that runs along them. */
  vec2 o = vec2(z * 3.0 + abs(w) * 1.4, w * 5.0), e = abs(fract(o) - 0.5), f = fwidth(o) + 0.002; float far = clamp(1.3 - max(f.x, f.y) * 2.5, 0.0, 1.0);
  vec2 l = (1.0 - smoothstep(vec2(0.018), vec2(0.018) + f, 0.5 - e)) * far;
  float run = pow(0.5 + 0.5 * sin(z * 2.2 - uTime * 2.4), 6.0), on = 0.35 + 0.65 * step(0.45, art21(vec2(floor(o.y + 0.5), 2.0)));
  float edge = 1.0 - ink(abs(z * 0.9 + w * 0.8 + 0.4), 0.05);
  g += b * l.y * on * (0.9 + 2.4 * run) + c * l.x * 0.5 + c * edge * 2.2;
  r = 0.22; return a * (0.8 + 0.5 * mid) + b * 0.02;`,
  `  /* Rally: a chequered flag between a coloured bow and a plain stern. */
  float t = z + w * 0.55; vec2 o = vec2(t, w) * 5.5; float k0 = mod(floor(o.x) + floor(o.y), 2.0);
  vec2 f = fwidth(o); float flat0 = clamp(max(f.x, f.y) * 1.2 - 0.3, 0.0, 1.0);
  vec3 flag = mix(mix(d, a, k0), mix(d, a, 0.5), flat0);
  vec3 k = mix(b, flag, ink(t, -0.73)); k = mix(k, a, ink(t, 0.73));
  k = mix(k, c, ink(t, 0.86) * (1.0 - ink(t, 1.0))); return mix(k, c, ink(t, 1.06) * (1.0 - ink(t, 1.12)));`,
  `  /* Dazzle: the painted zigzags that hid ships in the First World War. */
  float cell = z * 0.95 + (w - 0.4) * (0.9 + 0.5 * sin(floor(z * 0.95) * 2.1)), id = floor(cell), h = art21(vec2(id, 7.0));
  float lean = (h - 0.5) * 5.0, v = (z * 1.6 + w * lean) * 3.0; float bar = ink(abs(fract(v) - 0.5), 0.24);
  vec3 k = mix(a, d, bar); k = mix(k, h > 0.5 ? b : c, step(0.62, fract(h * 7.3)) * ink(fract(cell), 0.42));
  r = 0.4; return k;`,
  `  /* Liquid gold: metal flakes under the varnish, a dark sweep and a fine line beside it. */
  float flake = texture2D(uNoise, p.xz * 2.7 + p.y * 1.9).a, flow = z * 0.7 + w * 0.8 + 0.22 * sin(z * 2.6 + w * 3.4) + 0.12 * sin(w * 7.0 - z * 1.3);
  float dark = ink(sin(flow * 3.0), 0.55), line = 1.0 - ink(abs(sin(flow * 3.0) - 0.42), 0.035);
  vec3 k = mix(b, c, smoothstep(0.2, 0.9, big)) * (0.75 + 0.6 * flake);
  m = mix(0.92, 0.2, dark); r = mix(0.24 + 0.14 * flake, 0.3, dark); return mix(mix(k, a, dark), d, line * 0.9);`,
];

/** The shader text of one pattern, 1 to 8. Only the one a craft wears is compiled, which keeps the first start short. */
export const artwork = (id: number): string => (PATTERNS[id - 1] ? `${BASE}\n${PATTERNS[id - 1]}\n}` : "");

/** The line that puts the artwork over a craft's own paint. */
export const WEAR_ART = "{ vec3 glow = vec3(0.0); diffuseColor.rgb = artwork(vObj, uPaint, uStripe, uEdge, uLip, roughnessFactor, metalnessFactor, glow); totalEmissiveRadiance += glow; }";
