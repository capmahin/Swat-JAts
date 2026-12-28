/** GLSL for the instanced renderer. See instancing.ts for how it is driven. */

/** Integer hash (PCG family): the same id always gives the same three numbers on every GPU. */
const HASH = `
uvec3 pcg3d(uvec3 v){
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
vec3 rnd(uint a, uint b, uint c){ return vec3(pcg3d(uvec3(a, b, c)) >> 8u) / 16777216.0; }
`;

/** Seamless value noise; `per` is the number of cells across the tile. */
const NOISE = `
float lattice(ivec2 p, int per, uint s){
  p = ((p % per) + per) % per;
  return rnd(uint(p.x), uint(p.y), s).x;
}
float noise(vec2 uv, int per, uint s){
  vec2 p = uv * float(per);
  ivec2 i = ivec2(floor(p));
  vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(lattice(i, per, s), lattice(i + ivec2(1, 0), per, s), f.x),
             mix(lattice(i + ivec2(0, 1), per, s), lattice(i + ivec2(1, 1), per, s), f.x), f.y);
}
float fbm(vec2 uv, int per, uint s){
  float v = 0.0, a = 0.5;
  for (int o = 0; o < 5; o++) { v += a * noise(uv, per, s + uint(o)); per *= 2; a *= 0.5; }
  return v / 0.97;
}
`;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
#define TAU 6.28318530718
`;

/** World -> clip using the exact matrix the 2D canvas has at that moment. */
const VERT = `${HEAD}
layout(location=0) in vec2 aCorner;
uniform vec4 uMat;
uniform vec2 uOff;
uniform vec2 uRes;
uniform float uPx;
vec4 project(vec2 w){
  vec2 d = vec2(uMat.x * w.x + uMat.z * w.y, uMat.y * w.x + uMat.w * w.y) + uOff;
  vec2 n = d / uRes * 2.0 - 1.0;
  return vec4(n.x, -n.y, 0.0, 1.0);
}
const vec4 HIDDEN = vec4(2.0, 2.0, 2.0, 1.0);
${HASH}`;

const FRAG = `${HEAD}
uniform float uPx;
out vec4 outColor;
float cover(float d){ return clamp(0.5 - d / uPx, 0.0, 1.0); }
float capsule(vec2 p, float tail, float r){
  p.x -= clamp(p.x, -tail, 0.0);
  return length(p) - r;
}
/* Additive passes still need a legal premultiplied alpha. */
vec4 additive(vec3 c){ c = min(c, 1.0); return vec4(c, max(c.r, max(c.g, c.b))); }
`;

/** Cook-Torrance GGX, shared by the debris and the hull decals. Y points down, like the canvas. */
const PBR = `
const vec3 SUN = vec3(-0.497, -0.625, 0.602);
vec3 shade(vec3 albedo, float metal, float rough, float ao, vec3 n){
  vec3 h = normalize(SUN + vec3(0.0, 0.0, 1.0));
  float nl = max(dot(n, SUN), 0.0), nv = max(n.z, 0.05), nh = max(dot(n, h), 0.0), vh = max(h.z, 0.0);
  float a = max(rough * rough, 0.02), a2 = a * a;
  float q = nh * nh * (a2 - 1.0) + 1.0;
  float D = a2 / (3.14159 * q * q);
  float k = (rough + 1.0) * (rough + 1.0) / 8.0;
  float G = (nl / (nl * (1.0 - k) + k)) * (nv / (nv * (1.0 - k) + k));
  vec3 F0 = mix(vec3(0.04), albedo, metal);
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - vh, 5.0);
  vec3 spec = D * G * F / max(4.0 * nl * nv, 0.001);
  vec3 diff = (1.0 - F) * (1.0 - metal) * albedo / 3.14159;
  /* Cool sky above, faint ember bounce from the storm below. */
  vec3 sky = mix(vec3(0.34, 0.14, 0.10), vec3(0.24, 0.36, 0.58), 0.5 - 0.5 * n.y);
  vec3 amb = sky * ao * mix(albedo, F0 * (1.0 - 0.5 * rough), metal);
  return (diff + spec) * nl * vec3(3.3, 3.15, 2.9) + amb * 0.55;
}
vec3 encode(vec3 c){ c = c / (1.0 + c * 0.35); return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)); }
`;

/* ----------------------------- Mirror deck ----------------------------- */

export const MIRROR_VERT = `${VERT}
uniform vec4 uDeck; /* centre, radii */
out vec2 vQ;
void main(){
  vec2 pad = uDeck.zw + 2.0 * uPx;
  vQ = aCorner * pad;
  gl_Position = project(uDeck.xy + vQ);
}`;

/**
 * Planar reflection in the landing deck. A point d below the line where the
 * craft stands sees whatever is d / cos(view) above it, so the craft is only
 * visible in the near half. The sky is distant and mirrors about the far rim.
 */
export const MIRROR_FRAG = `${FRAG}
precision highp sampler2DArray;
uniform sampler2D uSky;
uniform sampler2D uCraft; /* premultiplied, transparent around the craft */
uniform sampler2DArray uSurface;
uniform vec4 uDeck;
uniform float uCraftH;
in vec2 vQ;
void main(){
  vec2 e = vQ / uDeck.zw;
  float l = length(e);
  float mask = cover((l - 1.0) * uDeck.w * l / max(length(e * vec2(uDeck.w / uDeck.z, 1.0)), 1e-3));
  float tilt = uDeck.w / uDeck.z;                 /* sine of the view angle */
  float upright = sqrt(1.0 - tilt * tilt);

  /* Scratched-steel map laid flat on the deck, so it is foreshortened too. */
  vec4 su = texture(uSurface, vec3(vec2(vQ.x, vQ.y / tilt) / 150.0, 2.0));
  vec2 bump = (su.xy * 2.0 - 1.0) * vec2(7.0, 4.0);
  float scratch = 1.0 - su.w;

  vec2 q = vQ + bump;
  float u = q.x / uDeck.z * 0.5 + 0.5;
  vec3 sky = textureLod(uSky, vec2(u, 1.0 - (q.y / uDeck.w * 0.5 + 0.5)), 1.2 + scratch * 2.0).rgb;
  float rise = q.y / upright;
  vec4 craft = vec4(0.0);
  if (vQ.y > 0.0) {
    float lod = clamp(rise / 34.0, 0.0, 2.2) + scratch * 1.5;   /* sharp at contact, softer with height */
    craft = textureLod(uCraft, vec2(u, 1.0 - max(rise, 0.0) / uCraftH), lod);
  }
  vec3 seen = sky * (1.0 - craft.a) + craft.rgb;

  /* Schlick: the far side is seen at a shallower angle and mirrors more. */
  float cosv = clamp(tilt * (1.0 + 0.45 * e.y), 0.05, 1.0);
  float F = 0.42 + 0.58 * pow(1.0 - cosv, 5.0);
  F *= 1.0 - 0.45 * scratch;
  vec3 steel = mix(vec3(0.075, 0.12, 0.20), vec3(0.014, 0.024, 0.05), smoothstep(-1.0, 0.7, e.y));
  vec3 c = steel * (1.0 - F * 0.5) + seen * F + vec3(0.16, 0.22, 0.32) * scratch * 0.35;
  c *= 1.0 - 0.45 * smoothstep(0.72, 1.0, l);
  outColor = vec4(min(c, 1.0), 1.0) * mask;
}`;

/* ------------------------------- Star field ------------------------------- */

export const STAR_VERT = `${VERT}
layout(location=1) in uint aId;
uniform float uTime;
uniform vec2 uWorld;
uniform vec2 uShift;
uniform vec3 uPlanet; /* centre, radius */
out vec2 vP;
flat out vec4 vCol;
flat out vec2 vShape;
void main(){
  vec3 a = rnd(aId, 11u, 0u);
  vec3 b = rnd(aId, 11u, 1u);
  vec3 c = rnd(aId, 11u, 2u);
  float depth = pow(a.z, 2.1);
  vec2 m = uWorld * 0.24 + 20.0;
  vec2 span = uWorld + 2.0 * m;
  float y = mod(a.y * span.y + uTime * (12.0 + depth * depth * 150.0), span.y) - m.y;
  float x = a.x * span.x - m.x + uShift.x * depth + uShift.y * depth * 0.35;
  if (distance(vec2(x, y), uPlanet.xy) < uPlanet.z) { gl_Position = HIDDEN; return; }
  float size = 0.5 + depth * 1.5;
  bool sparkle = depth > 0.86 && b.x < 0.5;
  float alpha = (0.2 + depth * 0.62) * (0.68 + 0.32 * sin(uTime * (0.7 + b.y * 2.2) + b.z * TAU));
  /* Never shrink below a pixel: dim instead, so distant stars do not shimmer. */
  float r = max(size, 0.62 * uPx);
  alpha *= (size * size) / (r * r);
  vec3 col = c.x < 0.7 ? vec3(0.957, 0.969, 1.0) : c.x < 0.84 ? vec3(0.49, 0.976, 1.0)
           : c.x < 0.94 ? vec3(1.0, 0.76, 0.29) : vec3(1.0, 0.48, 0.60);
  float ext = (sparkle ? size * 5.5 : r) + uPx;
  vP = aCorner * ext;
  vCol = vec4(col, alpha);
  vShape = vec2(sparkle ? size : r, sparkle ? 1.0 : 0.0);
  gl_Position = project(vec2(x, y) + vP);
}`;

export const STAR_FRAG = `${FRAG}
in vec2 vP;
flat in vec4 vCol;
flat in vec2 vShape;
float ray(vec2 p, float r){
  p = abs(p);
  return cover((p.x / r + p.y / (r * 0.16) - 1.0) * r * 0.158);
}
void main(){
  float d = length(vP), s = vShape.x;
  vec3 c;
  if (vShape.y > 0.5) {
    float halo = max(0.0, 1.0 - d / (s * 5.5));
    c = vCol.rgb * (halo * halo * 0.42 + ray(vP, s * 3.6) + ray(vP.yx, s * 3.6) * 0.8) + cover(d - s * 0.9) * 0.9;
  } else {
    c = vCol.rgb * cover(d - s);
  }
  outColor = additive(c * vCol.a);
}`;

/* -------------------------------- Wreckage -------------------------------- */

export const DEBRIS_VERT = `${VERT}
layout(location=1) in uint aId;
uniform float uTime;
uniform vec2 uWorld;
uniform vec2 uShift;
out vec2 vP;
out vec2 vW;
flat out vec4 vA; /* size, sides, material, depth */
flat out vec4 vB; /* uv offset, squash, jitter phase */
flat out vec4 vC; /* cos, sin of spin, tumble tilt */
void main(){
  vec3 a = rnd(aId, 23u, 0u);
  float depth = a.z;
  float m = 80.0 + uWorld.y * 0.24;
  float span = uWorld.y + 2.0 * m;
  float travel = a.y * span + uTime * (14.0 + depth * depth * 62.0);
  /* A new seed each lap: a piece that leaves the bottom returns as a different one. */
  uint lap = uint(floor(travel / span));
  float y = mod(travel, span) - m;
  vec3 b = rnd(aId, 24u + lap, 1u);
  vec3 c = rnd(aId, 24u + lap, 2u);
  vec3 e = rnd(aId, 24u + lap, 3u);
  float mx = uWorld.x * 0.2 + 60.0;
  float x = c.z * (uWorld.x + 2.0 * mx) - mx + (uShift.x + uShift.y * 0.35) * depth;
  float size = mix(5.0, 40.0, depth * depth) * mix(0.7, 1.2, b.x);
  float ang = b.y * TAU + uTime * (b.z - 0.5) * 0.5;
  vA = vec4(size, 4.0 + floor(c.x * 3.0), floor(c.y * 2.9999), depth);
  vB = vec4(e.xy, mix(0.55, 1.0, e.z), b.x * TAU);
  vC = vec4(cos(ang), sin(ang), 0.34 * sin(uTime * (0.3 + e.x * 0.5) + e.y * TAU), 0.34 * cos(uTime * (0.25 + e.z * 0.5)));
  vP = aCorner * (size * 1.35 + uPx);
  vW = vec2(x, y) + vP;
  gl_Position = project(vW);
}`;

export const DEBRIS_FRAG = `${FRAG}
precision highp sampler2DArray;
uniform sampler2DArray uAlbedo;
uniform sampler2DArray uSurface;
uniform vec4 uLightPos[8]; /* xy, radius, strength */
uniform vec3 uLightCol[8];
uniform int uLights;
uniform float uTime;
in vec2 vP;
in vec2 vW;
flat in vec4 vA;
flat in vec4 vB;
flat in vec4 vC;
${PBR}
void main(){
  float size = vA.x, sides = vA.y;
  mat2 spin = mat2(vC.x, vC.y, -vC.y, vC.x);
  vec2 q = (vP * spin) / size;           /* world -> local */
  vec2 s = vec2(q.x, q.y / vB.z);
  float th = atan(s.y, s.x), seg = TAU / sides;
  float edge = cos(seg * 0.5) / cos(mod(th, seg) - seg * 0.5);
  edge *= 1.0 + 0.10 * sin(th * 3.0 + vB.w) + 0.05 * sin(th * 7.0 + vB.w * 2.3);
  float t = length(s) / edge;
  float mask = cover((t - 1.0) * size * edge * 0.8);
  /* One texture tile covers a fixed world size, so bricks keep a constant scale. */
  vec3 uv = vec3(vP * spin / 64.0 + vB.xy, vA.z);
  vec4 al = texture(uAlbedo, uv);
  vec4 su = texture(uSurface, uv);
  if (mask <= 0.0) { outColor = vec4(0.0); return; }
  vec2 tn = su.xy * 2.0 - 1.0;
  float bevel = smoothstep(0.62, 1.0, t);
  vec2 nl = tn * 1.1 + normalize(s + 1e-5) * bevel * 1.1;
  vec3 n = normalize(vec3(spin * nl + vC.zw, 1.0));
  vec3 lit = shade(al.rgb, al.a, su.z, su.w, n);
  /* Explosions are lights: nearby wreckage catches their colour. */
  for (int i = 0; i < uLights; i++) {
    vec3 l = vec3(uLightPos[i].xy - vW, 46.0);
    float d2 = dot(l, l), R = uLightPos[i].z;
    float fall = clamp(1.0 - d2 / (R * R), 0.0, 1.0);
    lit += mix(al.rgb, vec3(0.5) * al.rgb + 0.12, al.a) * uLightCol[i] * uLightPos[i].w * fall * fall * max(dot(n, l) / sqrt(d2), 0.0);
  }
  /* Emissive: seams of some rusted pieces still smoulder. */
  if (vA.z > 0.5 && vA.z < 1.5 && vB.x > 0.55) {
    float seam = 1.0 - smoothstep(0.0, 0.16, abs(al.a - 0.5));
    lit += vec3(1.0, 0.20, 0.03) * seam * (0.75 + 0.35 * sin(uTime * 1.7 + vB.w));
  }
  vec3 c = encode(lit);
  c *= 1.0 - 0.75 * smoothstep(0.90, 1.0, t);
  /* Distance haze keeps wreckage clearly behind the fight. */
  float near = vA.w * vA.w;
  c = mix(vec3(0.03, 0.055, 0.115), c, 0.30 + 0.45 * near);
  outColor = vec4(c, 1.0) * mask * (0.55 + 0.4 * near);
}`;

/* --------------------------------- Sparks --------------------------------- */

/**
 * Every particle of a blast is derived from (emitter record, local index).
 * Motion with linear drag k and gravity g has an exact solution, so nothing is
 * integrated or stored per particle: x(t) = x0 + (v0 - g/k)(1 - e^-kt)/k + g t/k.
 */
export const SPARK_VERT = `${VERT}
layout(location=1) in uint aRef;
uniform highp sampler2D uEmit;
uniform float uClock;
uniform float uPass;
out vec2 vP;
flat out vec4 vCol;
flat out vec4 vShape; /* tail, width, k, kind */
void main(){
  int row = int(aRef >> 8u);
  uint id = aRef & 255u;
  vec4 e0 = texelFetch(uEmit, ivec2(0, row), 0);
  vec4 e1 = texelFetch(uEmit, ivec2(1, row), 0);
  vec4 e2 = texelFetch(uEmit, ivec2(2, row), 0);
  vec4 e3 = texelFetch(uEmit, ivec2(3, row), 0);
  uint seed = uint(e0.w);
  vec3 a = rnd(seed, id, 0u);
  vec3 b = rnd(seed, id, 1u);
  float kind = e1.w;
  float life = e1.z * mix(0.72, 1.15, a.z);
  float t = uClock - e0.z;
  float k = 1.0 - t / life;
  bool smoke = kind > 1.5 && kind < 2.5;
  if (k <= 0.0 || smoke != (uPass < 0.5)) { gl_Position = HIDDEN; return; }
  float ang = e2.w + (a.x - 0.5) * e2.z;
  vec2 v0 = vec2(cos(ang), sin(ang)) * mix(e1.x, e1.y, a.y);
  float drag = max(e2.y, 0.001);
  float ex = exp(-drag * t);
  vec2 vt = vec2(0.0, e2.x / drag);
  vec2 pos = e0.xy + (v0 - vt) * (1.0 - ex) / drag + vt * t;
  vec2 vel = (v0 - vt) * ex + vt;
  float w = kind < 0.5 ? mix(1.2, 2.4, b.x) : kind < 1.5 ? mix(1.5, 2.8, b.x) : smoke ? mix(5.5, 11.0, b.x) : mix(9.0, 16.0, b.x);
  float tail = 0.0, ext;
  vec2 dir = vec2(1.0, 0.0);
  if (kind < 0.5) {
    tail = mix(7.0, 17.0, b.y);
    dir = normalize(vel + vec2(1e-5, 0.0));
    ext = w * 1.6;
  } else if (kind < 1.5) ext = w * 4.2;
  else { w *= 1.0 + (1.0 - k) * (smoke ? 1.1 : 0.9); ext = w; }
  ext += uPx;
  vP = vec2(aCorner.x > 0.0 ? ext : -tail - ext, aCorner.y * ext);
  vCol = vec4(e3.rgb, 1.0);
  vShape = vec4(tail, w, k, kind);
  gl_Position = project(pos + dir * vP.x + vec2(-dir.y, dir.x) * vP.y);
}`;

export const SPARK_FRAG = `${FRAG}
in vec2 vP;
flat in vec4 vCol;
flat in vec4 vShape;
void main(){
  float w = vShape.y, k = vShape.z, kind = vShape.w, d = length(vP);
  vec3 c = vCol.rgb;
  if (kind < 0.5) {
    float tail = vShape.x;
    outColor = additive(c * (0.22 * k * cover(capsule(vP, tail, w * 1.6)) + min(1.0, k * 1.5) * cover(capsule(vP, tail, w * 0.5)))
      + 0.7 * k * cover(capsule(vP, tail * 0.7, w * 0.225)));
  } else if (kind < 1.5) {
    outColor = additive(k * (c * (0.2 * cover(d - w * 4.2) + 0.65 * cover(d - w * 1.6)) + 0.9 * cover(d - w * 0.7)));
  } else if (kind < 2.5) {
    float a = 0.24 * k * cover(d - w), b = 0.14 * k * cover(d - w * 0.6);
    outColor = vec4(vec3(0.561, 0.651, 0.784) * a * (1.0 - b) + vec3(0.761, 0.831, 0.933) * b, a + b - a * b);
  } else {
    outColor = additive(k * (vec3(1.0, 0.478, 0.188) * 0.22 * cover(d - w) + vec3(1.0, 0.851, 0.627) * 0.5 * cover(d - w * 0.55)));
  }
}`;

/* --------------------------------- Bullets -------------------------------- */

export const BULLET_VERT = `${VERT}
layout(location=1) in vec4 aPosDir;
layout(location=2) in vec2 aShape; /* radius, kind */
uniform vec3 uTint;
out vec2 vP;
flat out vec2 vShape;
flat out vec3 vTint;
void main(){
  float r = aShape.x, kind = aShape.y;
  float back = kind < 0.5 ? 36.0 : kind < 1.5 ? 18.0 : kind < 2.5 ? 15.0 : r * 3.4;
  float ext = kind < 0.5 ? 17.0 : kind < 1.5 ? 9.0 : kind < 2.5 ? 11.0 : r * 3.4;
  vP = vec2(aCorner.x > 0.0 ? ext + uPx : -back - uPx, aCorner.y * (ext + uPx));
  vShape = aShape;
  vTint = uTint;
  vec2 d = aPosDir.zw;
  gl_Position = project(aPosDir.xy + d * vP.x + vec2(-d.y, d.x) * vP.y);
}`;

export const BULLET_FRAG = `${FRAG}
in vec2 vP;
flat in vec2 vShape;
flat in vec3 vTint;
void main(){
  float r = vShape.x, kind = vShape.y, d = length(vP);
  vec3 c;
  if (kind < 0.5) {
    c = vTint * (0.24 * cover(d - 17.0) + 0.42 * cover(capsule(vP, 32.0, 3.2)))
      + 0.55 * cover(d - 8.0) + 0.92 * cover(capsule(vP, 19.0, 0.9));
  } else if (kind < 1.5) {
    c = vTint * (0.28 * cover(d - 9.0) + 0.55 * cover(capsule(vP, 16.0, 1.7))) + 0.95 * cover(d - 2.6);
  } else if (kind < 2.5) {
    c = vec3(1.0, 0.69, 0.29) * 0.3 * cover(d - 11.0) + vec3(1.0, 0.667, 0.314) * 0.6 * cover(capsule(vP, 12.0, 2.1))
      + vec3(1.0, 0.953, 0.839) * 0.95 * cover(d - 3.4);
  } else if (kind < 3.5) {
    vec2 ab = vec2(1.7, 0.5) * r;
    float l = length(vP / ab);
    float ring = abs(l - 1.0) * l / max(length(vP / (ab * ab)), 1e-4) - 0.7;
    c = vec3(0.659, 1.0, 0.361) * (0.15 * cover(d - r * 3.4) + 0.4 * cover(d - r * 1.95))
      + vec3(0.949, 1.0, 0.851) * 0.9 * cover(d - r * 1.25) + 0.95 * cover(d - r * 0.56)
      + vec3(0.745, 1.0, 0.588) * 0.65 * cover(ring);
  } else {
    vec2 ab = vec2(0.92, 1.75) * r;
    float dia = (abs(vP.x) / ab.x + abs(vP.y) / ab.y - 1.0) * ab.x * ab.y / length(ab);
    c = vec3(1.0, 0.76, 0.29) * (0.15 * cover(d - r * 3.4) + 0.4 * cover(d - r * 1.95))
      + vec3(1.0, 0.945, 0.812) * 0.95 * cover(dia) + 0.95 * cover(d - r * 0.6);
  }
  outColor = additive(c);
}`;

/* ------------------------------ PBR materials ----------------------------- */

export const QUAD_VERT = `${HEAD}
layout(location=0) in vec2 aCorner;
out vec2 vUv;
void main(){ vUv = aCorner * 0.5 + 0.5; gl_Position = vec4(aCorner, 0.0, 1.0); }`;

/**
 * Bakes one seamless material layer into two targets:
 *   0: base colour, metallic      1: tangent normal xy, roughness, occlusion
 * 0 = brick, 1 = rusted steel, 2 = scratched steel.
 */
export const BAKE_FRAG = `${HEAD}
in vec2 vUv;
uniform int uLayer;
layout(location=0) out vec4 outAlbedo;
layout(location=1) out vec4 outSurface;
${HASH}
${NOISE}
/* Brick: x = height, y = brick mask, zw = brick id. Running bond, 4 x 8 per tile. */
vec4 brick(vec2 uv){
  uv += (vec2(fbm(uv, 8, 40u), fbm(uv, 8, 50u)) - 0.5) * 0.012;
  vec2 g = uv * vec2(4.0, 8.0);
  float row = mod(floor(g.y), 8.0);
  g.x += mod(row, 2.0) * 0.5;
  vec2 id = vec2(mod(floor(g.x), 4.0), row);
  vec2 f = min(fract(g), 1.0 - fract(g)) * vec2(0.25, 0.125);
  float d = min(f.x, f.y);
  float m = smoothstep(0.006, 0.014, d);
  float chip = smoothstep(0.62, 0.72, fbm(uv, 12, 60u));
  float h = m * (0.75 + 0.25 * rnd(uint(id.x), uint(id.y), 70u).x - 0.35 * chip) + 0.16 * fbm(uv, 32, 80u);
  return vec4(h, m, id);
}
float rust(vec2 uv){ return smoothstep(0.47, 0.60, fbm(uv, 4, 100u) * 0.72 + fbm(uv, 16, 110u) * 0.28); }
/* Straight gouges: seeded segments, measured with wrap-around so the tile repeats. */
float scratches(vec2 uv){
  float v = 0.0;
  for (uint i = 0u; i < 46u; i++) {
    vec3 a = rnd(i, 7u, 200u), b = rnd(i, 7u, 201u);
    float an = (a.z < 0.72 ? 0.62 : 2.1) + (b.x - 0.5) * 0.7;
    vec2 dir = vec2(cos(an), sin(an));
    vec2 p = uv - a.xy; p -= round(p);
    float half_ = mix(0.05, 0.32, b.y * b.y);
    float along = dot(p, dir);
    float w = mix(0.0016, 0.0046, b.z * b.z) * (1.0 - smoothstep(half_ * 0.3, half_, abs(along)));
    v = max(v, (1.0 - smoothstep(w * 0.4, w + 0.0022, abs(dot(p, vec2(-dir.y, dir.x))))) * step(abs(along), half_) * mix(0.45, 1.0, b.z));
  }
  return v;
}
float height(vec2 uv){
  if (uLayer == 0) return brick(uv).x * 0.030;
  if (uLayer == 1) { float r = rust(uv); return r * (0.004 + 0.022 * fbm(uv, 32, 120u)) + 0.0015 * fbm(uv, 64, 130u); }
  return -0.0060 * scratches(uv) + 0.0012 * fbm(uv * vec2(1.0, 1.0), 48, 140u);
}
void main(){
  vec2 uv = vUv;
  float e = 1.0 / 256.0;
  vec2 slope = vec2(height(uv + vec2(e, 0.0)) - height(uv - vec2(e, 0.0)), height(uv + vec2(0.0, e)) - height(uv - vec2(0.0, e))) / (2.0 * e);
  vec3 n = normalize(vec3(-slope, 1.0));
  vec3 col; float metal, rough, ao;
  float grime = fbm(uv, 6, 300u);
  if (uLayer == 0) {
    vec4 b = brick(uv);
    vec3 r = rnd(uint(b.z), uint(b.w), 310u);
    vec3 clay = mix(vec3(0.30, 0.075, 0.042), vec3(0.50, 0.17, 0.085), r.x);
    clay = mix(clay, vec3(0.16, 0.07, 0.06), step(0.82, r.y) * 0.8) * (0.7 + 0.6 * fbm(uv, 32, 320u));
    col = mix(vec3(0.34, 0.31, 0.28) * (0.7 + 0.5 * grime), clay, b.y) * mix(1.0, 0.55, smoothstep(0.5, 0.75, grime));
    metal = 0.0; rough = mix(0.96, 0.80, b.y); ao = mix(0.45, 1.0, b.y);
  } else if (uLayer == 1) {
    float r = rust(uv), f = fbm(uv, 24, 330u);
    vec3 oxide = mix(vec3(0.13, 0.035, 0.016), vec3(0.52, 0.17, 0.035), smoothstep(0.3, 0.7, f));
    col = mix(vec3(0.33, 0.36, 0.41) * (0.8 + 0.3 * grime), oxide, r);
    metal = 1.0 - r; rough = mix(0.42, 0.93, r); ao = mix(1.0, 0.65 + 0.35 * f, r);
  } else {
    float s = scratches(uv);
    col = mix(vec3(0.24, 0.28, 0.35) * (0.8 + 0.35 * grime), vec3(0.80, 0.83, 0.87), s);
    metal = 1.0; rough = mix(0.44 + 0.16 * grime, 0.24, s); ao = 1.0 - 0.7 * s;
  }
  outAlbedo = vec4(col, metal);
  outSurface = vec4(n.xy * 0.5 + 0.5, rough, ao);
}`;

/** Lights a material tile once so the 2D canvas can use it as a repeating pattern. */
export const DECAL_FRAG = `${HEAD}
precision highp sampler2DArray;
in vec2 vUv;
uniform int uLayer;
uniform sampler2DArray uAlbedo;
uniform sampler2DArray uSurface;
out vec4 outColor;
${PBR}
void main(){
  vec3 uv = vec3(vUv.x, 1.0 - vUv.y, float(uLayer));
  vec4 al = texture(uAlbedo, uv), su = texture(uSurface, uv);
  vec3 c = encode(shade(al.rgb, al.a, su.z, su.w, normalize(vec3((su.xy * 2.0 - 1.0) * 1.3, 1.0))));
  float a = uLayer == 0 ? 1.0 : uLayer == 1 ? (1.0 - al.a) * 0.82 : clamp((1.0 - su.w) * 1.15, 0.0, 0.75);
  outColor = vec4(c * a, a);
}`;

/* --------------------------- Volumetric light ---------------------------- */

/** One instance per beam: a cone from a source, drawn as an oriented quad. */
export const VOLUME_VERT = `${VERT}
layout(location=1) in vec4 aRay;   /* source, unit direction */
layout(location=2) in vec4 aCone;  /* length, half width at source and end, strength */
layout(location=3) in vec4 aTint;  /* rgb, 1 = blocked by ships */
out vec2 vL;
out vec2 vW;
flat out vec4 vRay;
flat out vec4 vCone;
flat out vec4 vTint;
void main(){
  float w = max(aCone.y, aCone.z);
  vL = vec2((aCorner.x * 0.5 + 0.5) * aCone.x, aCorner.y * w);
  vW = aRay.xy + aRay.zw * vL.x + vec2(-aRay.w, aRay.z) * vL.y;
  vRay = aRay; vCone = aCone; vTint = aTint;
  gl_Position = project(vW);
}`;

/**
 * Single scattering: each pixel looks through the round cone and adds up the
 * lit fog along that depth. Ships between the source and the pixel leave shafts
 * of shadow in the air behind them.
 */
export const VOLUME_FRAG = `${FRAG}
uniform sampler2D uFog;
uniform float uTime;
uniform vec3 uBlock[14]; /* centre, radius */
uniform int uBlocks;
in vec2 vL;
in vec2 vW;
flat in vec4 vRay;
flat in vec4 vCone;
flat in vec4 vTint;
const int STEPS = 8;
void main(){
  float along = vL.x / vCone.x;
  float w = mix(vCone.y, vCone.z, along);
  float t = vL.y / w;
  if (abs(t) >= 1.0) { outColor = vec4(0.0); return; }
  float chord = sqrt(1.0 - t * t);
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float sum = 0.0;
  for (int i = 0; i < STEPS; i++) {
    float z = ((float(i) + 0.3 + 0.4 * jitter) / float(STEPS) * 2.0 - 1.0) * chord;
    vec2 p = vW + vec2(0.31, 0.57) * z * w;      /* deeper slices read other fog */
    float fog = 0.6 * texture(uFog, p / 760.0 + uTime * vec2(0.011, -0.017), 1.0).r
              + 0.4 * texture(uFog, p / 290.0 + uTime * vec2(-0.023, 0.009) + 0.37, 1.0).r;
    sum += (0.34 + 0.95 * fog) * exp(-2.6 * (t * t + z * z));
  }
  sum *= chord / float(STEPS);
  float spread = (vCone.y + 24.0) / (w + 24.0);  /* the same light over a wider cone */
  float fade = smoothstep(1.0, 0.35, along) * smoothstep(0.0, 0.02, along);
  float lit = 1.0;
  if (vTint.a > 0.5) {
    vec2 ray = vW - vRay.xy;
    float far = length(ray);
    ray /= max(far, 1e-3);
    for (int i = 0; i < uBlocks; i++) {
      vec2 q = uBlock[i].xy - vRay.xy;
      float hit = dot(q, ray), r = uBlock[i].z, past = far - hit;
      if (hit <= 0.0 || past <= 0.0) continue;
      float gap = abs(q.x * ray.y - q.y * ray.x);
      float soft = r * 0.18 + past * 0.05;       /* penumbra grows behind the ship */
      float dark = 1.0 - smoothstep(r * 0.85 - soft, r * 0.85 + soft, gap);
      lit *= 1.0 - 0.85 * dark * smoothstep(0.0, r, past);
    }
  }
  outColor = additive(vTint.rgb * vCone.w * sum * sqrt(spread) * fade * lit);
}`;

/** Seamless fog density. */
export const FOG_FRAG = `${HEAD}
in vec2 vUv;
out vec4 outColor;
${HASH}
${NOISE}
void main(){ outColor = vec4(vec3(smoothstep(0.22, 0.80, fbm(vUv, 5, 400u))), 1.0); }`;

/* ---------------------------------- Bloom --------------------------------- */

/**
 * Keeps emissive light only. Flames, tracers and lamps are bright and coloured
 * or fully white-hot; painted hulls are mid-bright, so they stay under the knee.
 */
export const BLOOM_PICK_FRAG = `${HEAD}
in vec2 vUv;
uniform sampler2D uSrc;
uniform vec2 uTexel;
out vec4 outColor;
vec3 pick(vec2 o){
  vec3 c = textureLod(uSrc, vUv + o * uTexel, 2.0).rgb; /* quarter-size mip */
  float hi = max(c.r, max(c.g, c.b)), lo = min(c.r, min(c.g, c.b));
  float sat = (hi - lo) / max(hi, 1e-3);
  float drive = hi * (0.72 + 0.38 * sat);
  float k = smoothstep(0.68, 1.0, drive);
  c = c * c * k;
  return c / (1.0 + max(c.r, max(c.g, c.b)) * 0.4); /* tames single-pixel flicker */
}
void main(){
  outColor = vec4((pick(vec2(-0.5)) + pick(vec2(0.5, -0.5)) + pick(vec2(-0.5, 0.5)) + pick(vec2(0.5))) * 0.25, 1.0);
}`;

export const BLOOM_DOWN_FRAG = `${HEAD}
in vec2 vUv;
uniform sampler2D uSrc;
uniform vec2 uTexel;
out vec4 outColor;
void main(){
  vec3 c = texture(uSrc, vUv).rgb * 4.0;
  c += texture(uSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture(uSrc, vUv + uTexel * vec2(1.0, -1.0)).rgb
     + texture(uSrc, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture(uSrc, vUv + uTexel).rgb;
  outColor = vec4(c / 8.0, 1.0);
}`;

const TENT = `
vec3 tent(sampler2D s, vec2 uv, vec2 t){
  return (texture(s, uv + t * vec2(-1.0, 0.0)).rgb + texture(s, uv + t * vec2(1.0, 0.0)).rgb
     + texture(s, uv + t * vec2(0.0, -1.0)).rgb + texture(s, uv + t * vec2(0.0, 1.0)).rgb) / 12.0
     + (texture(s, uv + t * vec2(-0.5)).rgb + texture(s, uv + t * vec2(0.5, -0.5)).rgb
     + texture(s, uv + t * vec2(-0.5, 0.5)).rgb + texture(s, uv + t * vec2(0.5)).rgb) / 6.0;
}`;

export const BLOOM_UP_FRAG = `${HEAD}
${TENT}
in vec2 vUv;
uniform sampler2D uSrc;
uniform vec2 uTexel;
uniform float uGain;
out vec4 outColor;
void main(){ outColor = vec4(tent(uSrc, vUv, uTexel) * uGain, 1.0); }`;

/** Last pass over the scene: adds the bloom, then grades shadows, mids and highlights. */
export const GRADE_FRAG = `${HEAD}
in vec2 vUv;
uniform sampler2D uSrc;   /* bloom */
uniform sampler2D uFrame;
uniform vec2 uTexel;
uniform float uGain;
uniform vec3 uShadows, uMids, uHighlights;
uniform vec2 uTone; /* contrast, saturation */
out vec4 outColor;
${TENT}
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
void main(){
  vec3 c = textureLod(uFrame, vUv, 0.0).rgb + 1.0 - exp(-tent(uSrc, vUv, uTexel) * uGain);
  c = min(c, 1.0);
  /* Three smooth ranges that always add up to one. */
  float y = dot(c, LUMA);
  float lo = 1.0 - smoothstep(0.02, 0.40, y), hi = smoothstep(0.48, 0.92, y), mid = 1.0 - lo - hi;
  /* Fade the lift out at pure black so space keeps its depth. */
  c = max(c + uShadows * lo * smoothstep(0.0, 0.05, y), 0.0);
  c = pow(c, mix(vec3(1.0), 1.0 / uMids, mid + 0.2 * lo));
  c *= mix(vec3(1.0), uHighlights, hi);
  c = (c - 0.36) * mix(1.0, uTone.x, smoothstep(0.0, 0.3, y)) + 0.36;
  c = mix(vec3(dot(c, LUMA)), c, uTone.y);
  c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0; /* hides banding */
  outColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;
