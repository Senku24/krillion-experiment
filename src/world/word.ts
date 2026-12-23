/** The answer as matter: typed text sampled into points that fall with the spark and shatter when they land. */
import type { Device } from '../gl/gl';
import { motes, type Drawable } from '../gl/kit';
import { mat4, mulberry } from '../gl/math';

const COLUMNS = 96, ROWS = 80;

export class Word {
  private dust: Drawable;
  private points: WebGLTexture | null = null;
  private body = mat4.create();
  /** Half width in world units. */
  width = 1;

  constructor(private device: Device) {
    this.dust = motes(device, {
      name: 'word', count: COLUMNS * ROWS, world: true,
      // uA: xyz tint, w presence. uB: x stream (0..1 speed), y shatter, z gather, w height above the hero.
      place: /* glsl */ `
vec3 place(float id, out vec4 tint, out float size) {
  vec4 t = texelFetch(uMap, ivec2(int(id) % ${COLUMNS}, int(id) / ${COLUMNS}), 0);
  vec3 h = hash3(id + 31.);
  vec3 p = vec3(t.xy, (h.x - .5) * .1);
  vec3 swirl = vec3(noise(vec3(t.xy * 1.4, uGo * .7)), noise(vec3(t.yx * 1.4 + 9., uGo * .6)), h.y) - .5;
  // arriving: it blows in from the line you typed
  float g = 1. - uB.z;
  p += (swirl * 3. + vec3(0., -2.6 * h.z, 1.)) * g * g;
  // falling: the light parts trail, the heavy parts hold the letters
  float loose = pow(smoothstep(.62, 1., h.z), 2.);
  p.y += uB.x * loose * (2.6 + 3. * h.x);
  p.xz += swirl.xz * uB.x * loose * 1.3;
  p += swirl * .02;
  // landing
  vec3 out_ = normalize(vec3(t.x * .5 + (h.x - .5) * 2., (h.y - .3) * 1.6, h.z - .5));
  p += out_ * uB.y * (.6 + 3.6 * h.y) * (1. - .35 * uB.y) + vec3(0., -.7 * uB.y * uB.y, 0.);
  p += vec3(uHero.x, uHero.y + uB.w, uHero.z);
  size = .009 + .007 * h.y + .02 * loose;
  float spark = .55 + .9 * pow(.5 + .5 * sin(uGo * (2. + 4. * h.x) + id), 4.);
  tint = vec4(uA.rgb * spark * t.w * (1. - .55 * loose * uB.x) * uA.w * (1. - smoothstep(.35, 1., uB.y)), .35);
  return p;
}`,
    });
  }

  /** `room` is the widest the word may be, in world units. */
  set(text: string, room: number): void {
    const { gl } = this.device;
    const canvas = document.createElement('canvas');
    const c = canvas.getContext('2d', { willReadFrequently: true })!;
    const px = 96, font = `500 ${px}px "Familjen Grotesk", ui-sans-serif, system-ui, sans-serif`;
    c.font = font;
    const w = Math.ceil(c.measureText(text).width) + 16, h = Math.ceil(px * 1.5);
    canvas.width = w; canvas.height = h;
    c.font = font; c.textBaseline = 'middle'; c.fillStyle = '#fff';
    c.fillText(text, 8, h / 2);
    const data = c.getImageData(0, 0, w, h).data;
    const lit: number[] = [];
    for (let i = 3; i < data.length; i += 4) if (data[i]! > 110) lit.push((i - 3) / 4);
    const unit = Math.min(0.62 / px, room / w);
    this.width = (w * unit) / 2;
    const random = mulberry(w * 31 + text.length), out = new Float32Array(COLUMNS * ROWS * 4);
    for (let i = 0; i < COLUMNS * ROWS; i++) {
      const at = lit[Math.floor(random() * lit.length)];
      if (at === undefined) break;
      out[i * 4] = ((at % w) + random() - w / 2) * unit;
      out[i * 4 + 1] = (h / 2 - Math.floor(at / w) - random()) * unit;
      out[i * 4 + 3] = 1;
    }
    if (this.points) gl.deleteTexture(this.points);
    this.points = this.device.dataTexture(COLUMNS, ROWS, out, 4, 'nearest');
  }

  draw(o: { time: number; tint: readonly number[]; fade: number; stream: number; shatter: number; gather: number; height: number }): void {
    if (!this.points || o.fade <= 0) return;
    this.dust.draw({ body: this.body, go: o.time, map: this.points, a: [o.tint[0]!, o.tint[1]!, o.tint[2]!, o.fade], b: [o.stream, o.shatter, o.gather, o.height] });
  }
}
