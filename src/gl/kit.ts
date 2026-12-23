/**
 * The creature kit. Three primitives, each driven by one GLSL function:
 *   surface: vec3 shape(vec2 q, float id)              q in 0..1 squared, a bendable sheet, tube or bell
 *   strands: vec3 path(float s, float id)              s in 0..1, a hair, tentacle or cable with real pixel width
 *   motes:   vec3 place(float id, out vec4 tint)       a point of light
 * All animation happens inside those functions, on the GPU.
 * uA..uD are free parameters; uBody is the model matrix; uGo is the drawable's own clock.
 */
import { drawGrid, grid, Program, type Device } from './gl';
import type { Mat4 } from './math';

export interface Params {
  body: Mat4;
  /** Overall presence, 0 hidden to 1 fully there. */
  fade?: number;
  /** Local clock; lets a creature slow down or freeze independently of the world. */
  go?: number;
  a?: readonly number[];
  b?: readonly number[];
  c?: readonly number[];
  d?: readonly number[];
}

export interface Drawable {
  readonly program: Program;
  draw(p: Params): void;
  dispose(): void;
}

const PARAMS = /* glsl */ `
uniform mat4 uBody;
uniform vec4 uA, uB, uC, uD;
uniform float uGo, uFade;
`;

const ZERO = [0, 0, 0, 0] as const;

function bindParams(program: Program, p: Params): void {
  program.use({ uBody: p.body, uGo: p.go ?? 0, uFade: p.fade ?? 1, uA: p.a ?? ZERO, uB: p.b ?? ZERO, uC: p.c ?? ZERO, uD: p.d ?? ZERO });
}

export interface SurfaceSpec {
  name: string;
  /** Grid resolution along q.x and q.y. */
  nu: number;
  nv: number;
  count?: number;
  /** Must define `vec3 shape(vec2 q, float id)`. */
  shape: string;
  /** Must define `void skin(inout Skin s, vec2 q, vec3 p, vec3 n, vec3 v, float id)`. */
  skin: string;
  /**
   * solid: writes depth. sheer: see-through, back faces first, then front.
   * glow: light only, never hides what is behind.
   */
  mode?: 'solid' | 'sheer' | 'glow';
  /** Step for numeric normals, in q units. */
  epsilon?: number;
  /** Offsets q.x away from 0 and 1 so closed shapes have a normal at their poles. */
  poles?: boolean;
}

const SURFACE_VERTEX = (s: SurfaceSpec) => /* glsl */ `
layout(location = 0) in vec2 aGrid;
${PARAMS}
out vec3 vPos;
out vec3 vNormal;
out vec2 vUV;
out vec3 vLocal;
flat out float vId;
${s.shape}
void main() {
  vec2 q = aGrid;
  ${s.poles ? 'q.x = mix(.004, .996, q.x);' : ''}
  float id = float(gl_InstanceID);
  const float e = ${(s.epsilon ?? 0.004).toFixed(5)};
  vec3 p = shape(q, id);
  vec3 a = shape(q + vec2(e, 0.), id) - p;
  vec3 b = shape(q + vec2(0., e), id) - p;
  vec3 n = cross(b, a);
  float l = length(n);
  n = l > 1e-9 ? n / l : normalize(p + 1e-4);
  vec4 w = uBody * vec4(p, 1.);
  vPos = w.xyz;
  vNormal = normalize(mat3(uBody) * n);
  vLocal = p;
  vUV = q;
  vId = id;
  gl_Position = uViewProj * w;
}
`;

const SURFACE_FRAGMENT = (s: SurfaceSpec) => /* glsl */ `
${PARAMS}
in vec3 vPos;
in vec3 vNormal;
in vec2 vUV;
in vec3 vLocal;
flat in float vId;
out vec4 frag;

struct Skin {
  vec3 base;   // what it reflects
  vec3 glow;   // what it makes
  float alpha; // coverage
  float rim;   // rim light gain
  float edge;  // rim tightness
  float wet;   // specular gain
  float thin;  // light leaking through from behind
  float film;  // iridescence at glancing angles
  float bump;  // height, bends the normal
};
${s.skin}

vec3 bumped(vec3 p, vec3 n, float h) {
  vec3 x = dFdx(p), y = dFdy(p);
  vec3 r1 = cross(y, n), r2 = cross(n, x);
  float det = dot(x, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * n - g + n * 1e-7);
}

void main() {
  vec3 v = normalize(uCam.xyz - vPos);
  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) n = -n;
  if (dot(n, v) < 0.) n = normalize(n - v * dot(n, v) * 1.02);
  Skin s = Skin(vec3(.02), vec3(0.), 1., 1., 3., .4, 0., 0., 0.);
  skin(s, vUV, vLocal, n, v, vId);
  if (s.alpha <= .002) discard;
  if (s.bump != 0.) n = bumped(vPos, n, s.bump);

  float nv = sat(dot(n, v));
  float rim = pow(1. - nv, s.edge);
  // the cold light of the zone
  float k = dot(n, uKey.xyz);
  float wrap = uKeyTint.w;
  vec3 lit = s.base * uKeyTint.rgb * uKey.w * sat((k + wrap) / (1. + wrap));
  lit += s.base * murk(n) * uAbsorb.w;
  // the one warm light in the world
  vec3 toHero = uHero.xyz - vPos;
  float d2 = dot(toHero, toHero);
  vec3 h = toHero / sqrt(d2);
  float hk = dot(n, h);
  float fall = uHero.w / (1. + d2 * .045);
  lit += s.base * uHeroTint.rgb * fall * sat((hk + .35) / 1.35) * 3.;
  lit += s.thin * (s.base + .08) * uHeroTint.rgb * fall * sat(-hk) * 2.;
  float spec = pow(sat(dot(n, normalize(h + v))), 60.) * fall * 5. + pow(sat(dot(n, normalize(uKey.xyz + v))), 34.) * uKey.w * .8;
  lit += s.wet * spec * mix(uHeroTint.rgb, uKeyTint.rgb, .35);
  // edges are how you read a thing in the dark
  vec3 edgeTint = mix(uRim.rgb, uRim.rgb * film(nv * 1.3 + vUV.x * .7 + .1) * 2., s.film);
  lit += edgeTint * uRim.w * rim * s.rim * (.55 + .45 * sat(k * .5 + .5));
  lit += s.glow;

  float alpha = sat(s.alpha) * uFade;
  frag = veil(lit * uFade${s.mode === 'solid' || !s.mode ? '' : ' * s.alpha'}, alpha, vPos);
  ${s.mode === 'glow' ? 'frag = vec4(lit * alpha * keeps(length(vPos - uCam.xyz)), 0.);' : ''}
}
`;

export function surface(device: Device, spec: SurfaceSpec): Drawable {
  const { gl } = device;
  const program = new Program(gl, spec.name, SURFACE_VERTEX(spec), SURFACE_FRAGMENT(spec));
  const mesh = grid(gl, spec.nu, spec.nv);
  const mode = spec.mode ?? 'solid';
  const count = spec.count ?? 1;
  return {
    program,
    draw(p) {
      if ((p.fade ?? 1) <= 0.003) return;
      bindParams(program, p);
      const opaque = mode === 'solid' && (p.fade ?? 1) > 0.995;
      device.setBlend(mode === 'glow' ? 'add' : opaque ? 'none' : 'alpha');
      device.setDepth(true, mode === 'solid');
      if (mode === 'sheer') {
        // Far walls first, near walls over them: a bell reads as hollow.
        device.setCull('front');
        drawGrid(gl, mesh, spec.nu, spec.nv, count);
        device.setCull('back');
        drawGrid(gl, mesh, spec.nu, spec.nv, count);
        device.setCull('none');
      } else {
        drawGrid(gl, mesh, spec.nu, spec.nv, count);
      }
    },
    dispose: () => program.dispose(),
  };
}

export interface StrandsSpec {
  name: string;
  count: number;
  segments: number;
  /** Must define `vec3 path(float s, float id)`. */
  path: string;
  /** Must define `vec4 ink(float s, float id, vec3 p)`: rgb light, a coverage (0 = pure light). */
  ink: string;
  /** Must define `float girth(float s, float id)`: half-width in world units. */
  girth?: string;
}

export function strands(device: Device, spec: StrandsSpec): Drawable {
  const { gl } = device;
  const program = new Program(gl, spec.name, /* glsl */ `
layout(location = 0) in vec2 aGrid;
${PARAMS}
out float vS;
out float vSide;
out float vHalf;
out float vDim;
out vec3 vPos;
flat out float vId;
${spec.path}
${spec.girth ?? 'float girth(float s, float id) { return .02; }'}
void main() {
  float id = float(gl_InstanceID);
  float s = aGrid.x;
  const float e = ${(0.5 / spec.segments).toFixed(6)};
  vec4 a = uViewProj * uBody * vec4(path(max(s - e, 0.), id), 1.);
  vec4 b = uViewProj * uBody * vec4(path(min(s + e, 1.), id), 1.);
  vec4 w = uBody * vec4(path(s, id), 1.);
  vec4 c = uViewProj * w;
  vec2 dir = (b.xy / max(b.w, .01) - a.xy / max(a.w, .01)) * uRes.xy;
  float l = length(dir);
  dir = l > 1e-4 ? dir / l : vec2(1., 0.);
  // half-width in pixels; never thinner than a pixel, it dims instead of crawling
  float px = girth(s, id) * length(uBody[0].xyz) * uLook.w * uRes.y * .5 / max(c.w, .05);
  vHalf = max(px, .55);
  vDim = min(px / .55, 1.);
  float reach = vHalf + 1.;
  vSide = (aGrid.y * 2. - 1.) * reach;
  c.xy += vec2(-dir.y, dir.x) * vSide * 2. * uRes.zw * c.w;
  vS = s;
  vId = id;
  vPos = w.xyz;
  gl_Position = c;
}
`, /* glsl */ `
${PARAMS}
in float vS;
in float vSide;
in float vHalf;
in float vDim;
in vec3 vPos;
flat in float vId;
out vec4 frag;
${spec.ink}
void main() {
  float a = sat(vHalf + .5 - abs(vSide)) * vDim * uFade;
  if (a <= .002) discard;
  vec4 k = ink(vS, vId, vPos);
  frag = veil(k.rgb, k.a, vPos) * a;
}
`);
  const mesh = grid(gl, spec.segments, 1);
  return {
    program,
    draw(p) {
      if ((p.fade ?? 1) <= 0.003) return;
      bindParams(program, p);
      device.setBlend('alpha');
      device.setDepth(true, false);
      device.setCull('none');
      drawGrid(gl, mesh, spec.segments, 1, spec.count);
    },
    dispose: () => program.dispose(),
  };
}

export interface MotesSpec {
  name: string;
  count: number;
  /** Must define `vec3 place(float id, out vec4 tint, out float size)`: size in world units, tint.a = softness 0..1. */
  place: string;
  /** Local space unless true, in which case `place` returns world space. */
  world?: boolean;
}

export function motes(device: Device, spec: MotesSpec): Drawable {
  const { gl } = device;
  const program = new Program(gl, spec.name, /* glsl */ `
${PARAMS}
out vec2 vQ;
out vec4 vTint;
${spec.place}
void main() {
  float id = float(gl_InstanceID);
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
  vec4 tint = vec4(1.);
  float size = .05;
  vec3 p = place(id, tint, size);
  vec4 w = ${spec.world ? 'vec4(p, 1.)' : 'uBody * vec4(p, 1.)'};
  vec4 c = uViewProj * w;
  float scale = ${spec.world ? '1.' : 'length(uBody[0].xyz)'};
  float px = size * scale * uLook.w * uRes.y * .5 / max(c.w, .05);
  float dim = min(px * px / 1.2, 1.);
  px = clamp(px, 1.1, uRes.y * .35);
  float d = length(w.xyz - uCam.xyz);
  vTint = vec4(tint.rgb * keeps(d) * dim * uFade * smoothstep(.15, .8, c.w), tint.a);
  vQ = q;
  c.xy += q * px * 2. * uRes.zw * c.w;
  gl_Position = dot(vTint.rgb, vec3(1.)) < .0008 ? vec4(2., 2., 2., 1.) : c;
}
`, /* glsl */ `
in vec2 vQ;
in vec4 vTint;
out vec4 frag;
void main() {
  float r = length(vQ);
  if (r > 1.) discard;
  float soft = exp(-r * r * 4.5) - .011;
  float disc = smoothstep(1., .72, r);
  frag = vec4(vTint.rgb * mix(disc, soft, vTint.a), 0.);
}
`);
  return {
    program,
    draw(p) {
      if ((p.fade ?? 1) <= 0.003) return;
      bindParams(program, p);
      device.setBlend('add');
      device.setDepth(true, false);
      device.setCull('none');
      device.drawBare(gl.TRIANGLE_STRIP, 4, spec.count);
    },
    dispose: () => program.dispose(),
  };
}
