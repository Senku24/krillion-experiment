/** The falling light: a solid logo, its glow, and the sparks it sheds. */
import type { Device } from '../gl/gl';
import { logoField, FIELD_SIZE } from '../gl/field';
import { glyph, motes, type Drawable } from '../gl/kit';
import { mat4, type Vec3 } from '../gl/math';
import { LOGO_PATHS, type LogoId } from './logos';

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
  avatar: LogoId = 'claude';
  private body = mat4.create();
  private solid: Drawable;
  private sparks: Drawable;

  constructor(device: Device, private fields: Fields) {
    this.solid = glyph(device, {
      name: 'hero', depth: 0.2, round: 0.05,
      skin: /* glsl */ `
void skin(inout vec3 light, inout float alpha, vec3 p, vec3 n, vec3 v, float inside) {
  // hot at the heart, coal at the rim: reads as something lit from within, not a lamp-shade
  float heart = exp(-dot(p.xy, p.xy) * 2.2);
  float face = sat(dot(n, v));
  float grain = fbm2(p * 7. + vec3(0., 0., uGo * .4));
  vec3 hot = uHeroTint.rgb * (1.1 + 2.6 * heart) * (.72 + .5 * grain);
  hot += vec3(1., .82, .6) * heart * heart * 2.2;
  hot *= mix(.35, 1., face);
  hot += uHeroTint.rgb * pow(1. - face, 3.) * 1.4;
  light = hot * uA.x;
}`,
      halo: /* glsl */ `
vec3 halo(float d, vec2 q) {
  float r2 = dot(q, q);
  float breathe = 1. + .12 * sin(uGo * 1.7);
  return uHeroTint.rgb * uA.x * breathe * (exp(-d * 9.) * .7 + exp(-d * 2.6) * .22 + .035 / (.12 + r2) - .0035);
}`,
    });
    this.sparks = motes(device, {
      name: 'hero.sparks', count: 220, world: true,
      place: /* glsl */ `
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
  tint = vec4(mix(vec3(1., .7, .42), uHeroTint.rgb, life) * glow * 2.6 * uA.x, .6);
  return p;
}`,
    });
  }

  draw(at: Vec3, spin: number, tilt: number, size: number, power: number, time: number): void {
    mat4.compose(this.body, at, Math.sin(spin) * 0.75, Math.sin(spin * 0.7 + 1) * 0.2, tilt, size);
    this.sparks.draw({ body: this.body, go: time, a: [power, 0, 0, 0] });
    this.solid.draw({ body: this.body, go: time, a: [power, 0, 0, 0], map: this.fields.get(this.avatar) });
  }
}
