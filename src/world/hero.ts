/** The falling light: a solid logo, its glow, and the sparks it sheds. */
import type { Device } from '../gl/gl';
import { logoField, FIELD_SIZE } from '../gl/field';
import { glyph, motes, type Drawable } from '../gl/kit';
import { mat4, type Vec3 } from '../gl/math';
import { LIGHTS, LOGO_PATHS, type Light, type LogoId } from './logos';

/** uA: power, pattern. uB..uD: the light's three colours. */
const PALETTE = /* glsl */ `vec3 palette(float t) { return t < .5 ? mix(uB.rgb, uC.rgb, t * 2.) : mix(uC.rgb, uD.rgb, t * 2. - 1.); }`;

export class Fields {
  private made = new Map<LogoId, WebGLTexture>();
  constructor(private device: Device) {}
  get(id: LogoId): WebGLTexture {
    let t = this.made.get(id);
    if (!t) this.made.set(id, (t = this.device.dataTexture(FIELD_SIZE, FIELD_SIZE, logoField(LOGO_PATHS[id]), 1)));
    return t;
  }
}

export class Hero {
  light: Light = LIGHTS.claude;
  private body = mat4.create();
  private solid: Drawable;
  private sparks: Drawable;

  constructor(device: Device, private fields: Fields) {
    this.solid = glyph(device, {
      name: 'hero', depth: 0.2, round: 0.05,
      skin: /* glsl */ `
${PALETTE}
void skin(inout vec3 light, inout float alpha, vec3 p, vec3 n, vec3 v, float inside) {
  // hot at the heart, coal at the rim: reads as something lit from within, not a lamp-shade
  float heart = exp(-dot(p.xy, p.xy) * 2.2);
  float face = sat(dot(n, v));
  float grain = fbm2(p * 7. + vec3(0., 0., uGo * .4));
  float along = uA.y < .5 ? 1. - heart : uA.y < 1.5 ? sat(.5 + (p.x - p.y) * .42) : floor(sat(.5 - p.y * .56) * 4.99) / 4.;
  vec3 own = palette(uA.y > 2.5 ? 0. : along);
  vec3 hot = own * (.62 + .75 * heart) * (.72 + .5 * grain);
  hot += (own * .5 + .5) * heart * heart * (uA.y > 2.5 ? 0. : uA.y > .5 ? .2 : .5);
  hot *= mix(.35, 1., face);
  hot += uA.y > 2.5 ? uD.rgb * ((1. - smoothstep(.0, .03, inside)) * .55 + pow(1. - face, 3.) * .45) : own * pow(1. - face, 3.) * .5;
  light = hot * uA.x;
}`,
      halo: /* glsl */ `
vec3 halo(float d, vec2 q) {
  float r2 = dot(q, q);
  float breathe = 1. + .12 * sin(uGo * 1.7);
  return uHeroTint.rgb * uA.x * breathe * (exp(-d * 9.) * .3 + exp(-d * 2.6) * .13 + .022 / (.12 + r2) - .0025);
}`,
    });
    this.sparks = motes(device, {
      name: 'hero.sparks', count: 220, world: true,
      place: /* glsl */ `
${PALETTE}
vec3 place(float id, out vec4 tint, out float size) {
  vec3 h = hash3(id * 7.);
  float life = fract(hash(id + 40.) + uGo * (.16 + .2 * h.x));
  float a = h.y * TAU, r = .12 + .5 * h.z;
  // sparks hang in the water while the hero drops away from them
  vec3 p = uHero.xyz + vec3(cos(a) * r, 0., sin(a) * r) * (1. + life * 1.6);
  p.y += life * (.7 + uMood.y * 7. * h.x) - .2;
  p.x += sin(uGo * .9 + id) * .16 * life;
  size = .012 + .03 * h.x * h.x;
  float glow = pow(1. - life, 1.6) * smoothstep(0., .08, life);
  tint = vec4(mix(palette(uA.y > .5 ? hash(id + 9.) : 0.) * .6 + .4 * uHeroTint.rgb + .1, uHeroTint.rgb, life) * glow * 2.6 * uA.x, .6);
  return p;
}`,
    });
  }

  draw(at: Vec3, spin: number, tilt: number, size: number, power: number, time: number): void {
    mat4.compose(this.body, at, Math.sin(spin) * 0.75, Math.sin(spin * 0.7 + 1) * 0.2, tilt, size);
    const { skin: [b, c, d], pattern, logo } = this.light;
    const look = { body: this.body, go: time, a: [power, pattern, 0, 0], b: [...b, 0], c: [...c, 0], d: [...d, 0] };
    this.sparks.draw(look);
    this.solid.draw({ ...look, map: this.fields.get(logo) });
  }
}
