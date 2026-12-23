/** Blossom: a jellyfish whose bell carries the OpenAI knot where a moon jelly carries its four rings. */
import type { Device } from '../../gl/gl';
import { motes, strands, surface, type Drawable } from '../../gl/kit';
import type { Creature, Pose } from './creature';

// One swim cycle: a quick squeeze, a long coast. Every part reads the same clock.
const SWIM = /* glsl */ `
float beat(float lag) {
  float t = fract(uGo * .23 - lag);
  return t < .24 ? smoothstep(0., .24, t) : 1. - smoothstep(.24, 1., t);
}
float squeeze(float v) { return 1. - (.2 + .16 * v) * beat(v * .09) * smoothstep(.1, 1., v); }
vec3 bell(float v, float a) {
  // v: 0 crown, 1 lip
  float th = v * 1.72;
  float r = sin(min(th, 1.5708)) * (1. - .07 * smoothstep(.85, 1., v));
  float y = cos(th) * .74 + .12 * beat(.03) * (1. - v * v);
  float scallop = cos(a * 12.) * .018 * smoothstep(.7, 1., v);
  r = (r + scallop) * squeeze(v);
  y -= .05 * sin(a * 6. + uGo * .8) * smoothstep(.75, 1., v);
  return vec3(cos(a) * r, y, sin(a) * r);
}`;

export function blossom(device: Device): Creature {
  const shell: Drawable = surface(device, {
    name: 'blossom.bell', nu: 56, nv: 108, mode: 'sheer', poles: true, epsilon: 0.003,
    shape: `${SWIM}\nvec3 shape(vec2 q, float id) { return bell(q.x, q.y * TAU); }`,
    skin: /* glsl */ `
void skin(inout Skin s, vec2 q, vec3 p, vec3 n, vec3 v, float id) {
  float a = q.y * TAU;
  vec2 disc = vec2(cos(a), sin(a)) * q.x * 1.24;
  float d = textureLod(uMap, disc * .5 / 1.25 + .5, 0.).r;
  float line = smoothstep(.045, -.02, d);                // the knot, painted on the crown
  float halo = exp(-max(d, 0.) * 9.);
  float nv = sat(dot(n, v));
  float milk = 1. - exp(-.05 / max(nv, .06));              // thin skin, dense at the edge
  float canals = smoothstep(.86, 1., cos(a * 24. + sin(q.x * 9.) * .4)) * smoothstep(.45, .95, q.x);
  float pulse = exp(-pow((q.x - fract(uGo * .23) * 1.7 + .15) * 5., 2.));
  s.base = vec3(.035, .06, .065);
  s.glow = uA.rgb * (line * (.16 + .85 * pulse) + halo * .025 * (1. + 2. * pulse) + canals * (.02 + .16 * pulse));
  s.glow += uA.rgb * smoothstep(.965, 1., q.x) * (.12 + pulse * .8);
  s.alpha = sat(milk * .7 + line * .3 + canals * .05);
  s.rim = .85; s.edge = 3.2; s.wet = .5; s.thin = 1.; s.film = .55;
}`,
  });
  const skirt: Drawable = strands(device, {
    name: 'blossom.threads', count: 72, segments: 52,
    path: `${SWIM}
vec3 path(float s, float id) {
  float a = (id + hash(id) * .7) / 72. * TAU;
  vec3 p = bell(.985, a);
  float len = 2.3 + 2.6 * hash(id + 9.);
  float lag = s * .34;
  float sway = s * s * (.5 + .5 * hash(id + 3.));
  p.xz *= 1. - .35 * s * squeeze(1.) + .16 * s * beat(lag);
  p.y -= s * len * (1. - .07 * beat(lag));
  p.x += (sin(uGo * .7 - s * 4.2 + a * 2.) * .32 + sin(uGo * .31 + id) * .2) * sway;
  p.z += (cos(uGo * .6 - s * 3.7 + a * 3.) * .32 + cos(uGo * .27 + id) * .2) * sway;
  p.y += uB.x * s * s * 1.6;
  return p;
}`,
    girth: 'float girth(float s, float id) { return mix(.0085, .0015, s); }',
    ink: /* glsl */ `
vec4 ink(float s, float id, vec3 p) {
  float run = exp(-pow((s - fract(uGo * .23 - hash(id) * .12) * 1.5 + .1) * 7., 2.));
  float bead = smoothstep(.7, 1., sin(s * 90. + id));
  vec3 c = uA.rgb * (.13 + run * .85 + bead * .12) * pow(1. - s, .7);
  return vec4(c * .8, .05);
}`,
  });
  const arms: Drawable = surface(device, {
    name: 'blossom.arms', nu: 64, nv: 6, count: 6, mode: 'sheer', epsilon: 0.004,
    shape: `${SWIM}
vec3 shape(vec2 q, float id) {
  float s = q.x, w = (q.y - .5) * .36 * (1. - s * .8) * smoothstep(0., .08, s);
  float a = id / 6. * TAU + .4, lag = s * .28;
  float curl = a + sin(s * 7. - uGo * .8 + id) * .5 * s;
  vec2 o = vec2(cos(a), sin(a)) * (.13 + .15 * s + .1 * beat(lag) * s);
  float frill = sin(s * 46. + q.y * 5. + uGo * 1.4 + id * 2.) * .05 * abs(q.y - .5) * 2. * (1. - s);
  vec3 p = vec3(o.x, .42 - s * 3.1 * (1. - .06 * beat(lag)), o.y);
  p.xz += vec2(-sin(curl), cos(curl)) * w + vec2(cos(curl), sin(curl)) * frill;
  p.x += sin(uGo * .5 - s * 3. + id) * .3 * s * s;
  p.z += cos(uGo * .43 - s * 3.3 + id) * .3 * s * s;
  p.y += uB.x * s * s * 1.1;
  return p;
}`,
    skin: /* glsl */ `
void skin(inout Skin s, vec2 q, vec3 p, vec3 n, vec3 v, float id) {
  float edge = pow(abs(q.y - .5) * 2., 3.);
  float run = exp(-pow((q.x - fract(uGo * .23) * 1.5 + .1) * 6., 2.));
  s.base = vec3(.09, .11, .12);
  s.glow = uA.rgb * (edge * .22 + run * .3) * (1. - q.x);
  s.alpha = (.12 + .45 * edge) * (1. - q.x * q.x);
  s.rim = .7; s.thin = 1.2; s.film = .4; s.wet = .3;
}`,
  });
  const breath: Drawable = motes(device, {
    name: 'blossom.breath', count: 90,
    place: /* glsl */ `
vec3 place(float id, out vec4 tint, out float size) {
  vec3 h = hash3(id);
  float a = h.x * TAU + uGo * .05, r = sqrt(h.y) * .7;
  size = .006 + .016 * h.z * h.z;
  float on = pow(.5 + .5 * sin(uGo * (.6 + h.z) + id * 3.), 6.);
  tint = vec4(uA.rgb * on * 1.6, .5);
  return vec3(cos(a) * r, .15 + .5 * h.z * (1. - r), sin(a) * r);
}`,
  });
  const tint = [0.42, 1, 0.86, 0];
  return {
    radius: 2.2,
    draw(pose: Pose) {
      const p = { body: pose.body, go: pose.time, fade: pose.fade, a: tint, b: [pose.drag, 0, 0, 0], map: pose.field('openai') };
      arms.draw(p);
      skirt.draw(p);
      breath.draw(p);
      shell.draw(p);
    },
    warm: () => [shell, skirt, arms, breath].forEach((d) => d.program.warm()),
  };
}
