/** The Twins: two of Gemini's four-point stars, never quite in step, tied together by what they say to each other. */
import type { Device } from '../../gl/gl';
import { glyph, motes, strands } from '../../gl/kit';
import { mat4 } from '../../gl/math';
import type { Creature } from './creature';

const ORBIT = /* glsl */ `
vec3 twin(float k, float t) {
  float a = t * .42 + k * PI;
  return vec3(cos(a) * 1.45, sin(t * .37 + k * 2.4) * .5, sin(a) * 1.1);
}`;
const orbit = (k: number, t: number): [number, number, number] => {
  const a = t * 0.42 + k * Math.PI;
  return [Math.cos(a) * 1.45, Math.sin(t * 0.37 + k * 2.4) * 0.5, Math.sin(a) * 1.1];
};

export function twins(device: Device): Creature {
  const star = glyph(device, {
    name: 'twins.star', depth: 0.26, round: 0.09,
    skin: /* glsl */ `
vec3 hue(vec2 p) { return mix(mix(vec3(.10, .32, 1.), vec3(.52, .36, 1.), sat(p.x * .6 + .5)), vec3(1., .42, .62), smoothstep(-.1, 1.1, p.y - p.x * .3)); }
void skin(inout vec3 light, inout float alpha, vec3 p, vec3 n, vec3 v, float inside) {
  float face = sat(dot(n, v));
  vec3 c = hue(p.xy);
  float heart = exp(-dot(p.xy, p.xy) * 5.);
  // cut glass: dark faces, burning edges
  light = c * (.10 + .55 * pow(1. - face, 2.) + 1.5 * heart * uA.x) + vec3(1.) * heart * heart * uA.x;
  light += film(dot(n, vec3(.6, .8, .2)) * .9 + uGo * .02) * pow(1. - face, 4.) * .5;
  light += c * pow(sat(dot(reflect(-v, n), normalize(vec3(.4, .8, .5)))), 24.) * 1.6;
}`,
    halo: /* glsl */ `
vec3 halo(float d, vec2 q) {
  vec3 c = mix(vec3(.2, .36, 1.), vec3(.8, .42, .9), sat(q.x * .4 + .5));
  float spike = exp(-abs(q.x) * 14.) * exp(-abs(q.y) * 1.5) + exp(-abs(q.y) * 14.) * exp(-abs(q.x) * 1.5);
  return c * (exp(-d * 6.) * .32 + exp(-d * 1.9) * .06 + spike * .16) * (.35 + uA.x);
}`,
  });
  const ties = strands(device, {
    name: 'twins.ties', count: 26, segments: 60,
    path: `${ORBIT}
vec3 path(float s, float id) {
  vec3 a = twin(0., uGo), b = twin(1., uGo);
  vec3 m = mix(a, b, s);
  float w = sin(s * PI);
  float k = hash(id) * TAU;
  m += (vec3(0., cos(k), sin(k)) * (.2 + .75 * hash(id + 5.)) + vec3(0., .12 * sin(uGo + s * 9. + id), 0.)) * w;
  return m;
}`,
    girth: 'float girth(float s, float id) { return .004; }',
    ink: /* glsl */ `
vec4 ink(float s, float id, vec3 p) {
  float dir = mod(id, 2.);
  float t = fract(uGo * (.13 + .16 * hash(id + 2.)) + hash(id));
  float d = mix(s, 1. - s, dir) - t * 1.3 + .15;
  float word = smoothstep(0., .02, -d) * exp(d * 13.) * (.4 + .6 * step(.45, fract(s * 46.)));
  vec3 c = mix(vec3(.2, .42, 1.), vec3(1., .46, .72), dir);
  return vec4(c * (.035 + word * 1.5), 0.);
}`,
  });
  const dust = motes(device, {
    name: 'twins.dust', count: 260,
    place: `${ORBIT}
vec3 place(float id, out vec4 tint, out float size) {
  float k = mod(id, 2.), life = fract(hash(id) + uGo * .11);
  vec3 h = hash3(id + 60.) - .5;
  vec3 p = twin(k, uGo - life * 3.2) + h * (.12 + life * .8);
  size = .008 + .02 * pow(hash(id + 7.), 4.);
  tint = vec4(mix(vec3(.3, .48, 1.), vec3(1., .5, .75), k) * pow(1. - life, 2.) * 1.1, .4);
  return p;
}`,
  });
  const local = mat4.create(), world = mat4.create();
  return {
    radius: 2.4,
    draw(p) {
      const o = { body: p.body, go: p.time, fade: p.fade };
      dust.draw(o);
      ties.draw(o);
      const order = orbit(0, p.time)[2] < 0 ? [0, 1] : [1, 0];
      for (const k of order) {
        const talk = 0.35 + 0.65 * Math.max(0, Math.sin(p.time * 1.1 + k * Math.PI)) ** 3;
        mat4.compose(local, orbit(k, p.time), Math.sin(p.time * 0.5 + k * 2) * 0.8, Math.sin(p.time * 0.4 + k) * 0.3, Math.sin(p.time * 0.23 + k * 3) * 0.3, k ? 0.42 : 0.52);
        mat4.multiply(world, p.body, local);
        star.draw({ ...o, body: world, a: [talk, 0, 0, 0], map: p.field('gemini') });
      }
    },
    warm: () => [star, ties, dust].forEach((d) => d.program.warm()),
  };
}
