/** The Whale: DeepSeek's mark grown to its proper size. Mostly a shape that blocks the light, and one eye. */
import type { Device } from '../../gl/gl';
import { surface } from '../../gl/kit';
import type { Creature } from './creature';

const SPINE = /* glsl */ `
float girthAt(float s) {
  float head = sqrt(sat(s * 5.4)) * (1. - .1 * smoothstep(.0, .2, s));
  float tail = pow(1. - smoothstep(.26, 1., s), 1.15);
  return .92 * head * (tail * .95 + .045);
}
vec3 spine(float s) {
  // the stroke travels backwards and grows towards the flukes
  float w = uGo * .55 - s * 2.6;
  return vec3((s - .38) * 7.6, sin(w) * .62 * s * s + .1 * sin(uGo * .21), cos(uGo * .17 - s * 1.4) * .4 * s);
}`;

export function whale(device: Device): Creature {
  const body = surface(device, {
    name: 'whale.body', nu: 120, nv: 48, poles: true, epsilon: 0.004,
    shape: `${SPINE}
vec3 shape(vec2 q, float id) {
  float s = q.x, a = q.y * TAU, r = girthAt(s);
  vec3 c = spine(s);
  float jaw = smoothstep(.34, .05, s) * smoothstep(.1, -.9, sin(a));
  vec2 o = vec2(cos(a) * .92, sin(a) * mix(1., .74, smoothstep(.0, .3, s))) * r;
  o.y -= jaw * .16;
  o.y += exp(-pow((s - .7) * 26., 2.)) * .13 * smoothstep(.7, 1., sin(a));   // the small dorsal bump
  return c + vec3(0., o.y, o.x);
}`,
    skin: /* glsl */ `
void skin(inout Skin s, vec2 q, vec3 p, vec3 n, vec3 v, float id) {
  float a = q.y * TAU, up = sin(a), side = abs(cos(a));
  float belly = smoothstep(-.15, -.75, up);
  float pleat = belly * smoothstep(.52, .3, q.x) * smoothstep(.2, .9, sin(a * 46.));
  float mottle = fbm(vec3(q.x * 15., cos(a) * 3., sin(a) * 3.));
  s.base = mix(vec3(.018, .03, .065), vec3(.09, .12, .19), belly * .7) * (.5 + mottle) * (1. - .75 * pleat);
  s.bump = mottle * .03;
  // lamps along the flank, lit in a slow wave from head to tail
  vec2 g = vec2(q.x * 64., (up + .22) * 13.);
  vec2 cell = floor(g), f = fract(g) - .5;
  float h = hash(dot(cell, vec2(1., 71.)) + step(0., cos(a)) * 991.);
  float band = exp(-pow((up + .14 + sin(q.x * 7.) * .1) * 5.2, 2.)) * smoothstep(.04, .14, q.x) * smoothstep(.97, .6, q.x);
  float dotty = smoothstep(.23, .05, length(f + (vec2(hash(h * 991.), hash(h * 577.)) - .5) * .4)) * step(.52, h);
  float wave = .22 + 1.5 * exp(-pow((q.x - fract(uGo * .09) * 1.4 + .2) * 6., 2.));
  s.glow = vec3(.16, .36, 1.) * dotty * band * wave * (.6 + 1.2 * h);
  // an eye the size of a door
  vec2 e = vec2((q.x - .152) * 7.6, up + .23) * vec2(1., .78);
  float r = length(e);
  float lid = smoothstep(.02, .035, .055 - abs(e.y) * 1.1 - abs(e.x) * .28);
  s.base *= mix(1., .15, smoothstep(.12, .05, r));
  s.glow += (vec3(.75, .88, 1.) * smoothstep(.045, .034, r) * smoothstep(.013, .02, r) * 1.3 + vec3(1.) * smoothstep(.009, .003, length(e - vec2(-.014, .014)))) * lid * step(.0, 1.);
  s.rim = .8 + .3 * mottle; s.edge = 3.4; s.wet = .35; s.alpha = 1.;
}`,
  });
  const fins = surface(device, {
    name: 'whale.fins', nu: 30, nv: 14, count: 4, epsilon: 0.01,
    shape: `${SPINE}
vec3 shape(vec2 q, float id) {
  float sgn = mod(id, 2.) * 2. - 1.;
  float s = q.x, c = q.y - .5;
  if (id < 2.) {
    // pectoral fins, sculling
    float chord = .62 * sqrt(sat(1. - s * s * .92)) * smoothstep(-.12, .16, s);
    vec3 root = spine(.3) + vec3(0., -.42, sgn * .62);
    float beat = sin(uGo * .5 + s * -1.4) * .34 * s;
    return root + vec3(s * 1.05 + c * chord, -s * .75 + beat - .1 * s * s, sgn * s * 1.75);
  }
  // flukes
  float chord = .85 * (1. - s) * (.35 + .65 * s) * 2. + .05;
  vec3 root = spine(.985);
  float w = uGo * .55 - 2.6;
  return root + vec3(s * .75 - .1 + c * chord - .16 * (1. - s), sin(w - s * .7 - c) * .34 * (.35 + s) , sgn * s * 1.45);
}`,
    skin: /* glsl */ `
void skin(inout Skin s, vec2 q, vec3 p, vec3 n, vec3 v, float id) {
  float mottle = fbm2(vec3(q * 9., id));
  s.base = vec3(.02, .032, .068) * (.5 + mottle);
  s.glow = vec3(.12, .3, .9) * pow(abs(q.y - .5) * 2., 10.) * .1;
  s.rim = .9; s.edge = 2.6; s.thin = .7; s.bump = mottle * .01;
}`,
  });
  return {
    radius: 5,
    draw(p) { const o = { body: p.body, go: p.time, fade: p.fade }; body.draw(o); fins.draw(o); },
    warm: () => { body.program.warm(); fins.program.warm(); },
  };
}
