/** The Longtail. The tail is in the water at every depth; the face only at the bottom. */
import type { Device } from '../../gl/gl';
import { motes, strands, surface, type Drawable } from '../../gl/kit';
import type { Creature } from './creature';

/** One coil of the body, far out, sliding past as you fall. uA: x fallen, y coil radius, z thickness. */
export function tail(device: Device): Drawable {
  return surface(device, {
    name: 'longtail.tail', nu: 150, nv: 22, epsilon: 0.0025,
    shape: /* glsl */ `
vec3 along(float y) {
  float a = y * .085 + T * .02;
  float r = uA.y + sin(y * .19 + T * .11) * 2.2;
  return vec3(cos(a) * r, y + sin(y * .3 + T * .16) * .7, sin(a) * r - uA.y * .55);
}
vec3 shape(vec2 q, float id) {
  // y is fixed in the water, so the body scrolls with the fall
  float y = mix(-30., 30., q.x), w = y - uA.x;
  vec3 c = along(w) + vec3(0., uA.x, 0.);
  vec3 t = normalize(along(w + .05) - along(w - .05));
  vec3 s = normalize(cross(t, vec3(0., 1., .2))), u = cross(s, t);
  float a = q.y * TAU;
  float r = uA.z * (1. + .07 * sin(w * 2.7) + .05 * sin(w * .9 + T * .5));
  return c + (s * cos(a) + u * sin(a) * .85) * r;
}`,
    skin: /* glsl */ `
void skin(inout Skin s, vec2 q, vec3 p, vec3 n, vec3 v, float id) {
  float w = p.y - uA.x, a = q.y * TAU;
  float scale = sin(w * 8.) * sin(a * 7. + floor(w * 2.55) * 1.7);
  float rough = fbm2(vec3(w * 1.4, a * 2., 3.));
  s.base = vec3(.022, .021, .026) * (.6 + rough);
  s.bump = scale * .035 + rough * .05;
  // pale discs along one flank, like ports in a hull
  float port = smoothstep(.42, .3, length(vec2(fract(w * .42) - .5, (mod(a + 1.2, TAU) - 1.2) * .55)) * 1.6);
  s.glow = uRim.rgb * port * .05 * (.4 + .6 * sin(T * .7 + floor(w * .42) * 2.));
  s.rim = .75; s.edge = 3.6; s.wet = .5;
}`,
  });
}

export function longtail(device: Device): Creature {
  const mass = strands(device, {
    name: 'longtail.mass', count: 170, segments: 44,
    path: /* glsl */ `
vec3 path(float s, float id) {
  vec3 h = hash3(id);
  float a = h.x * TAU, r = .35 + h.y * 1.1;
  float len = 2.5 + 4.5 * h.z;
  vec3 d = normalize(vec3(cos(a), sin(a) * .9 - .15, -.75 - h.z));
  vec3 p = vec3(cos(a) * r * .75, sin(a) * r * .95, -.5) + d * s * len;
  float k = s * (1. + s);
  p += vec3(sin(uGo * .5 + s * 5. + id), cos(uGo * .43 + s * 4.3 + id * 1.7), sin(uGo * .37 + s * 6. + id)) * .3 * k;
  return p;
}`,
    girth: 'float girth(float s, float id) { return (.035 + .1 * hash(id + 3.)) * pow(1. - s, .8) + .003; }',
    ink: /* glsl */ `
vec4 ink(float s, float id, vec3 p) {
  vec3 c = vec3(.05, .008, .008) * (.4 + hash(id)) + vec3(1., .16, .08) * .12 * pow(sin(s * 24. - uGo * .8 + id) * .5 + .5, 14.) * (1. - s);
  return vec4(c, .93);
}`,
  });
  const eyes = motes(device, {
    name: 'longtail.eyes', count: 44,
    place: /* glsl */ `
vec3 place(float id, out vec4 tint, out float size) {
  vec3 h = hash3(id * 5. + 2.);
  float a = h.x * TAU, r = 1.3 + h.y * 2.1;
  float blink = smoothstep(.0, .04, abs(fract(uGo * .09 + h.z) - .5) - .012);
  size = .05 + .1 * h.z * h.z;
  tint = vec4(blink * smoothstep(0., 1., uA.x * 1.6 - h.y * .6), 0., 0., 1.);
  return vec3(cos(a) * r, sin(a) * r * .95, -.9 - h.y * 1.4);
}`,
    look: /* glsl */ `
vec4 look(vec2 q, vec4 tint, float id) {
  float open = tint.x * .55 + .02;
  float lid = smoothstep(.0, .12, open * (1. - q.x * q.x) - abs(q.y));
  float r = length(q);
  vec3 c = vec3(.95, .3, .14) * smoothstep(.62, .2, r) * (1. - smoothstep(.2, .14, length(q * vec2(2.2, 1.)))) ;
  return vec4(c * lid * vKeep * .9, lid * .9 * vKeep.r);
}`,
  });
  const mask = surface(device, {
    name: 'longtail.mask', nu: 48, nv: 72, poles: true, epsilon: 0.004,
    shape: /* glsl */ `
vec3 shape(vec2 q, float id) {
  float a = q.y * TAU, r = q.x;
  vec2 p = vec2(cos(a), sin(a)) * r;
  p.x *= .86 - .08 * p.y;
  p.y *= 1.04;
  float z = .52 * sqrt(max(1. - r * r * .97, 0.)) - .2;
  z += .1 * exp(-dot(p * vec2(5., 2.6), p * vec2(5., 2.6)));                 // nose
  z -= .07 * (exp(-dot((p - vec2(.31, .2)) * 4.6, (p - vec2(.31, .2)) * 4.6)) + exp(-dot((p - vec2(-.31, .2)) * 4.6, (p - vec2(-.31, .2)) * 4.6)));
  return vec3(p, z);
}`,
    skin: /* glsl */ `
float eyeHole(vec2 p) { p.x = abs(p.x) - .31; p.y -= .2 + uA.y * .02; p.y += p.x * p.x * 1.2 * uA.y; return length(p * vec2(1., 1.35)) - .105; }
float smile(vec2 p) {
  // one arc; uA.y pulls its corners up and out
  float w = .3 + .2 * uA.y, y = p.y + .33 + .03 * uA.y - p.x * p.x * (.75 + 1.35 * uA.y);
  return max(abs(y) - (.012 + .05 * uA.y) * sqrt(max(1. - p.x * p.x / (w * w), 0.)), abs(p.x) - w);
}
void skin(inout Skin s, vec2 q, vec3 p, vec3 n, vec3 v, float id) {
  float wear = fbm(p * 5. + 3.), fine = fbm2(p * 24.);
  float crack = smoothstep(.93, .985, ridge(p * 1.7 + 11.)) * smoothstep(.35, .6, wear);
  float hole = smoothstep(.012, -.012, min(eyeHole(p.xy), smile(p.xy)));
  float lipShade = exp(-max(min(eyeHole(p.xy), smile(p.xy)), 0.) * 16.);
  vec3 ivory = mix(vec3(.52, .46, .38), vec3(.74, .69, .6), wear) * (.82 + .25 * fine);
  s.base = ivory * (1. - .5 * lipShade) * (1. - crack * .8);
  s.base = mix(s.base, vec3(.0), hole);
  s.bump = (fine * .006 - crack * .02) * (1. - hole);
  // something looks out through the holes
  float d = length(vec2(abs(p.x) - .31, p.y - .2) - vec2(sign(p.x) * uLook.x, uLook.y) * .02);
  s.glow = vec3(1., .3, .1) * exp(-d * d * 900.) * 1.7 * uA.x * step(0., p.y);
  s.rim = .35 * (1. - hole); s.edge = 4.; s.wet = .12 * (1. - hole);
}`,
  });
  return {
    radius: 2.4,
    draw(p) {
      const o = { body: p.body, go: p.time, fade: p.fade, a: [1, p.mood, 0, 0] };
      mass.draw(o); eyes.draw(o); mask.draw(o);
    },
    warm: () => [mass, eyes, mask].forEach((d) => d.program.warm()),
  };
}
