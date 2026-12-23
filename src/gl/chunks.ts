/** GLSL shared by every program. The Frame block mirrors `FrameData` in ./frame.ts; keep the two in step. */
export const COMMON = /* glsl */ `
#define PI 3.14159265
#define TAU 6.2831853
#define sat(x) clamp(x, 0., 1.)

layout(std140) uniform Frame {
  mat4 uViewProj;
  mat4 uView;
  vec4 uCam;      // xyz eye, w seconds
  vec4 uRes;      // target size, 1 / size
  vec4 uHero;     // xyz the falling light, w its power
  vec4 uHeroTint; // rgb, w radius
  vec4 uFogNear;  // rgb of the murk looking level, w density
  vec4 uFogLow;   // rgb of the murk looking down, w wisp contrast
  vec4 uAbsorb;   // rgb: how fast each colour dies with distance, w ambient
  vec4 uKey;      // xyz towards the key light, w strength
  vec4 uKeyTint;  // rgb, w wrap
  vec4 uRim;      // rgb, w strength
  vec4 uMood;     // x dread, y fall speed, z heartbeat, w depth in zones
  vec4 uLook;     // xy what eyes follow (ndc), z aspect, w focal length (1 / tan(fov / 2))
};
#define T uCam.w

uniform sampler2D uNoise;

mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }

// Integer hash: identical on every GPU, unlike fract(sin()).
uint pcg(uint v) { uint s = v * 747796405u + 2891336453u; uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
float sq(float x) { return x * x; }
float hash(float n) { return float(pcg(uint(int(floor(n)) + 65536))) * (1. / 4294967296.); }
vec3 hash3(float n) { return vec3(hash(n), hash(n + 101.7), hash(n + 317.3)); }

// 3D value noise from one bilinear fetch of a 256x256 table (channel G is R shifted by one z slice).
float noise(vec3 x) {
  vec3 p = floor(x), f = fract(x);
  f = f * f * (3. - 2. * f);
  vec2 uv = p.xy + vec2(37., 239.) * p.z + f.xy;
  vec2 rg = textureLod(uNoise, (uv + .5) / 256., 0.).xy;
  return mix(rg.x, rg.y, f.z);
}
float fbm(vec3 p) { float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 17.1; a *= .5; } return s; }
float fbm2(vec3 p) { return noise(p) * .667 + noise(p * 2.03 + 17.1) * .333; }
float ridge(vec3 p) { float a = .55, s = 0.; for (int i = 0; i < 3; i++) { s += a * (1. - abs(noise(p) * 2. - 1.)); p = p * 2.1 + 9.2; a *= .5; } return s; }

// Distance to the nearest of a jittered set of points, and that point's id.
vec2 cells(vec2 x) {
  vec2 n = floor(x), f = fract(x);
  float d = 8., id = 0.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(i, j);
    float h = dot(n + g, vec2(1., 57.));
    vec2 r = g + vec2(hash(h), hash(h + 911.)) - f;
    float e = dot(r, r);
    if (e < d) { d = e; id = h; }
  }
  return vec2(sqrt(d), id);
}

// Thin-film colour: a cosine palette walked by thickness.
vec3 film(float t) { return .5 + .5 * cos(TAU * (t + vec3(0., .33, .67))); }

float ign(vec2 px) { return fract(52.9829189 * fract(dot(px, vec2(.06711056, .00583715)))); }

vec3 murk(vec3 dir) { return mix(uFogNear.rgb, uFogLow.rgb, smoothstep(.45, -.75, dir.y)); }

// What light keeps of itself over a distance.
vec3 keeps(float d) { return exp(-uAbsorb.rgb * uFogNear.w * d); }

// Light the hero throws into the murk between the eye and distance d. Closed form of the single-scatter integral: no marching.
vec3 airlight(vec3 dir, float d) {
  vec3 q = uCam.xyz - uHero.xyz;
  float b = dot(dir, q);
  float h = sqrt(max(dot(q, q) - b * b, uHeroTint.w * uHeroTint.w));
  float l = (atan((d + b) / h) - atan(b / h)) / h;
  return uHeroTint.rgb * uHero.w * l * .0095 * keeps(min(d, length(q)) * .6) * smoothstep(.02, .5, l);
}

// Lit colour at p as the eye receives it, murk included.
vec4 veil(vec3 color, float alpha, vec3 p) {
  vec3 ray = p - uCam.xyz;
  float d = length(ray);
  vec3 dir = ray / d;
  vec3 t = keeps(d);
  return vec4(color * t + alpha * (murk(dir) * (1. - t) + airlight(dir, d)), alpha);
}
`;

/** Fullscreen triangle with uv in vUV. */
export const FULLSCREEN = /* glsl */ `
out vec2 vUV;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUV = p;
  gl_Position = vec4(p * 2. - 1., 1., 1.);
}
`;
