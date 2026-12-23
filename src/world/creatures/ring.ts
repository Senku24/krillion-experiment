/** The Ring: Grok's slashed circle, read literally as a black hole with its disc seen edge-on. */
import type { Device } from '../../gl/gl';
import { motes, surface } from '../../gl/kit';
import type { Creature } from './creature';

export function ring(device: Device): Creature {
  const hole = surface(device, {
    name: 'ring.hole', nu: 32, nv: 48, poles: true,
    shape: 'vec3 shape(vec2 q, float id) { float t = q.x * PI, a = q.y * TAU; return vec3(sin(t) * cos(a), cos(t), sin(t) * sin(a)) * .97; }',
    skin: 'void skin(inout Skin s, vec2 q, vec3 p, vec3 n, vec3 v, float id) { s.base = vec3(0.); s.rim = 0.; s.wet = 0.; }',
  });
  // Light from behind the hole is bent over it, so the far side of the disc is also seen as a halo.
  const halo = motes(device, {
    name: 'ring.halo', count: 1,
    place: 'vec3 place(float id, out vec4 tint, out float size) { size = 2.6; tint = vec4(1.); return vec3(0.); }',
    look: /* glsl */ `
vec4 look(vec2 q, vec4 tint, float id) {
  float r = length(q) * 2.6, a = atan(q.y, q.x);
  float flow = fbm2(vec3(cos(a + uGo * .35) * 2.6, sin(a + uGo * .35) * 2.6, r * 5.));
  float line = exp(-abs(r - 1.045) * 46.) * 2.1;
  float lens = smoothstep(1., 1.06, r) * exp(-(r - 1.) * 7.5) * (.3 + 1.1 * flow);
  float haze = smoothstep(1., 1.4, r) * exp(-(r - 1.) * 2.1) * .07;
  float side = 1. + .55 * sin(a + .5);
  vec3 c = mix(vec3(1., .96, .9), vec3(.62, .72, 1.), smoothstep(1., 1.7, r));
  return vec4(c * (line + lens + haze) * side * vKeep * smoothstep(1., .8, length(q)), 0.);
}`,
  });
  const disc = surface(device, {
    name: 'ring.disc', nu: 24, nv: 160, mode: 'glow',
    shape: /* glsl */ `
vec3 shape(vec2 q, float id) {
  float r = mix(1.22, 2.75, q.x), a = q.y * TAU;
  // tilted almost edge-on: this is the slash
  vec3 p = vec3(cos(a) * r, sin(a * 3. + uGo * .4) * .012 * r, sin(a) * r);
  p.zy = rot(-.13) * p.zy;
  p.xy = rot(.72) * p.xy;
  return p;
}`,
    skin: /* glsl */ `
void skin(inout Skin s, vec2 q, vec3 p, vec3 n, vec3 v, float id) {
  float a = q.y * TAU + uGo * 1.1 / (.5 + q.x * 1.6);
  float streak = fbm(vec3(cos(a) * 3.4, sin(a) * 3.4, q.x * 15.));
  float body = pow(1. - q.x, 1.7) * smoothstep(0., .05, q.x) + .12 * (1. - q.x);
  float doppler = 1. + .75 * sin(q.y * TAU + .3);
  vec3 c = mix(vec3(1., .95, .88), vec3(.5, .62, 1.), q.x);
  s.base = vec3(0.); s.wet = 0.; s.rim = 0.;
  s.glow = c * body * streak * streak * 3.4 * doppler * uFade;
  s.alpha = 1.;
}`,
  });
  const infall = motes(device, {
    name: 'ring.infall', count: 420,
    place: /* glsl */ `
vec3 place(float id, out vec4 tint, out float size) {
  float life = fract(hash(id) + uGo * (.035 + .03 * hash(id + 2.)));
  float r = mix(4.4, 1.05, pow(life, .6));
  float a = hash(id + 9.) * TAU + 7. / r + uGo * .5 / r;
  vec3 p = vec3(cos(a) * r, (hash(id + 4.) - .5) * .4 * (r - 1.), sin(a) * r);
  p.zy = rot(-.13) * p.zy; p.xy = rot(.72) * p.xy;
  size = .006 + .014 * hash(id + 5.) * hash(id + 6.);
  tint = vec4(mix(vec3(.55, .65, 1.), vec3(1., .92, .8), life) * smoothstep(0., .15, life) * (.35 + life), .3);
  return p;
}`,
  });
  return {
    radius: 2.8,
    draw(p) {
      const o = { body: p.body, go: p.time, fade: p.fade };
      halo.draw(o); hole.draw(o); disc.draw(o); infall.draw(o);
    },
    warm: () => [hole, halo, disc, infall].forEach((d) => d.program.warm()),
  };
}
