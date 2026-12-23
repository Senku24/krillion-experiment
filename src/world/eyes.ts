/** Attention. They open while you hesitate, and they read what you type. */
import type { Device } from '../gl/gl';
import { motes, type Drawable } from '../gl/kit';
import { mat4 } from '../gl/math';

export class Eyes {
  private pairs: Drawable;
  private body = mat4.create();

  constructor(device: Device) {
    this.pairs = motes(device, {
      name: 'eyes', count: 60, world: true,
      place: /* glsl */ `
vec3 place(float id, out vec4 tint, out float size) {
  float pair = floor(id * .5), side = mod(id, 2.) * 2. - 1.;
  vec3 h = hash3(pair * 13. + 5.);
  float ang = h.x * TAU;
  // a ring around the frame, never over the words in the middle
  float wide = max(uLook.z, .62);
  vec3 p = vec3(cos(ang) * (4.4 + 4. * h.y) * wide, sin(ang) * (3.6 + 2. * h.y) + .3, -3.5 - 8. * h.z);
  float mine = .22 + .74 * hash(pair + 77.);
  float open = smoothstep(mine, mine + .1, uA.x);
  float blink = smoothstep(0., .03, abs(fract(uGo * (.07 + .05 * h.y) + h.z) - .5) - .01);
  size = .17 + .33 * h.y * h.y;
  p.x += side * size * 1.35;
  p.y += sin(uGo * .4 + pair) * .05;
  vec4 c = uViewProj * vec4(p, 1.);
  vec2 gaze = clamp((uLook.xy - c.xy / c.w) * .9, -1., 1.);
  tint = vec4(open * blink, gaze * .5 + .5, 1.);
  return p;
}`,
      look: /* glsl */ `
vec4 look(vec2 q, vec4 tint, float id) {
  float open = tint.x * .5;
  float shape = open * (1. - q.x * q.x) - abs(q.y);
  float lid = smoothstep(0., .07, shape);
  if (lid <= 0.) return vec4(0.);
  vec2 g = (tint.yz * 2. - 1.) * vec2(.34, .14);
  float r = length(q - g);
  float pupil = length((q - g) * vec2(2.4, 1.));
  vec3 c = uRim.rgb * (.35 + .65 * smoothstep(.5, .15, r)) * smoothstep(.55, .42, r) * .75;
  c *= smoothstep(.16, .24, pupil);
  c += uRim.rgb * .06 * lid;
  c += vec3(1.) * smoothstep(.09, .03, length(q - g - vec2(.12, .14))) * .8;
  return vec4(c * lid * vKeep * 1.5, lid * .85);
}`,
    });
  }

  draw(tension: number, time: number): void {
    if (tension > 0.2) this.pairs.draw({ body: this.body, go: time, a: [tension, 0, 0, 0] });
  }
}
