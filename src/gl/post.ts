/** Everything between the lit scene and the glass: bloom, light shafts, tone curve, zone grade, grain, dither. */
import { FULLSCREEN } from './chunks';
import { Program, type Device, type Target } from './gl';

export interface Grade {
  exposure: number;
  bloom: number;
  /** Radial light shafts from the hero. */
  shafts: number;
  /** Colour pushed into the shadows and highlights, around neutral grey (0.5). */
  shadow: readonly [number, number, number];
  light: readonly [number, number, number];
  saturation: number;
  vignette: number;
  /** Lens fringing at the corners, in pixels at 1080p. */
  fringe: number;
  grain: number;
  /** 0..1, tears the picture into bands. Used by the Noise zone and by damage. */
  tear: number;
  /** 0..1, black. */
  shade: number;
}

const DOWN = /* glsl */ `
in vec2 vUV;
out vec4 frag;
uniform sampler2D uSource;
uniform vec2 uTexel;
uniform float uFirst;
// one bad pixel must not spread through the whole pyramid
vec3 tap(vec2 o) { vec3 c = textureLod(uSource, vUV + o * uTexel, 0.).rgb; return any(isnan(c)) ? vec3(0.) : min(c, vec3(24.)); }
float karis(vec3 c) { return 1. / (1. + max(c.r, max(c.g, c.b))); }
void main() {
  // 13 taps in five overlapping boxes; the first level is luma-weighted so single hot pixels do not flicker
  vec3 a = tap(vec2(-2., 2.)), b = tap(vec2(0., 2.)), c = tap(vec2(2., 2.));
  vec3 d = tap(vec2(-2., 0.)), e = tap(vec2(0.)), f = tap(vec2(2., 0.));
  vec3 g = tap(vec2(-2., -2.)), h = tap(vec2(0., -2.)), i = tap(vec2(2., -2.));
  vec3 j = tap(vec2(-1., 1.)), k = tap(vec2(1., 1.)), l = tap(vec2(-1., -1.)), m = tap(vec2(1., -1.));
  vec3 q0 = (j + k + l + m) * .25, q1 = (a + b + d + e) * .25, q2 = (b + c + e + f) * .25, q3 = (d + e + g + h) * .25, q4 = (e + f + h + i) * .25;
  if (uFirst > .5) {
    float w0 = karis(q0) * .5, w1 = karis(q1) * .125, w2 = karis(q2) * .125, w3 = karis(q3) * .125, w4 = karis(q4) * .125;
    frag = vec4((q0 * w0 + q1 * w1 + q2 * w2 + q3 * w3 + q4 * w4) / (w0 + w1 + w2 + w3 + w4), 1.);
  } else frag = vec4(q0 * .5 + (q1 + q2 + q3 + q4) * .125, 1.);
}
`;

const UP = /* glsl */ `
in vec2 vUV;
out vec4 frag;
uniform sampler2D uSource;
uniform vec2 uTexel;
uniform float uGain;
vec3 tap(float x, float y) { return textureLod(uSource, vUV + vec2(x, y) * uTexel, 0.).rgb; }
void main() {
  vec3 s = tap(0., 0.) * 4. + (tap(-1., 0.) + tap(1., 0.) + tap(0., -1.) + tap(0., 1.)) * 2. + tap(-1., -1.) + tap(1., -1.) + tap(-1., 1.) + tap(1., 1.);
  frag = vec4(s * uGain / 16., 1.);
}
`;

// Walks from each pixel towards the hero and adds up the brightness on the way. Whatever stands in between cuts a dark ray.
const SHAFTS = /* glsl */ `
in vec2 vUV;
out vec4 frag;
uniform sampler2D uSource;
uniform vec2 uLight;
void main() {
  vec2 step = (uLight - vUV) / 20.;
  float reach = length((uLight - vUV) * vec2(uLook.z, 1.));
  vec2 p = vUV + step * ign(gl_FragCoord.xy);
  vec3 s = vec3(0.);
  float w = 1.;
  for (int i = 0; i < 18; i++) {
    s += min(textureLod(uSource, p, 0.).rgb, vec3(3.)) * w;
    w *= .94;
    p += step;
  }
  frag = vec4(s / 11.2 * exp(-reach * 2.6), 1.);
}
`;

const FINISH = /* glsl */ `
in vec2 vUV;
out vec4 frag;
uniform sampler2D uScene, uBloom, uShafts;
uniform vec4 uGrade;   // exposure, bloom, shafts, saturation
uniform vec4 uLens;    // vignette, fringe, grain, tear
uniform vec3 uShadow, uLight;
uniform float uShade;

// Hable-style filmic curve would crush the deep blues, so this is a plain exponential shoulder over a soft toe.
vec3 film3(vec3 x) { x = max(x, 0.); vec3 t = x * x / (x + .075); return 1. - exp(-t * 1.3); }

void main() {
  vec2 uv = vUV;
  vec2 c = uv - .5;
  float r2 = dot(c * vec2(uLook.z / max(uLook.z, 1.), 1. / max(1., 1. / uLook.z)), c);
  if (uLens.w > .001) {
    float t = floor(T * 24.);
    float band = floor(uv.y * 46. + t * 7.);
    float pick = step(1. - uLens.w * .4, hash(band + t * 131.));
    uv.x += pick * (hash(band * 3.7 + t) - .5) * .16 * uLens.w;
    uv.y += (hash(t * 1.3) - .5) * .012 * uLens.w;
  }
  vec2 shift = c * r2 * uLens.y * uRes.zw * 9. * (uRes.y / 1080.);
  vec3 col;
  col.r = textureLod(uScene, uv + shift, 0.).r;
  col.g = textureLod(uScene, uv, 0.).g;
  col.b = textureLod(uScene, uv - shift, 0.).b;
  col += textureLod(uBloom, uv, 0.).rgb * uGrade.y;
  col += textureLod(uShafts, uv, 0.).rgb * uGrade.z;
  col = film3(col * uGrade.x);

  float y = dot(col, vec3(.2126, .7152, .0722));
  col = mix(vec3(y), col, uGrade.w);
  // split tone: tint the darks and lights apart without lifting black
  col *= mix(uShadow, uLight, smoothstep(.02, .7, y)) * 2.;
  col *= 1. - uLens.x * smoothstep(.05, .62, dot(c, c) * 1.25);
  col *= 1. - uShade;
  col = pow(sat(col), vec3(1. / 2.2));

  // grain lives in the mid-darks; triangular dither hides the 8-bit steps that near-black gradients would show
  float g1 = ign(gl_FragCoord.xy + 5.588238 * floor(mod(T * 24., 64.)));
  float g2 = ign(gl_FragCoord.yx + 9.1387 * floor(mod(T * 24., 64.)) + 71.);
  float tri = g1 + g2 - 1.;
  col += tri * uLens.z * (.25 + .75 * smoothstep(0., .18, y)) * smoothstep(1.1, .3, y);
  col += tri / 255.;
  frag = vec4(col, 1.);
}
`;

const LEVELS = 6;

export class Post {
  private down: Program;
  private up: Program;
  private shafts: Program;
  private finish: Program;
  private chain: Target[] = [];
  private shaftTarget: Target | null = null;

  constructor(private device: Device) {
    const { gl } = device;
    this.down = new Program(gl, 'post.down', FULLSCREEN, DOWN);
    this.up = new Program(gl, 'post.up', FULLSCREEN, UP);
    this.shafts = new Program(gl, 'post.shafts', FULLSCREEN, SHAFTS);
    this.finish = new Program(gl, 'post.finish', FULLSCREEN, FINISH);
  }

  resize(width: number, height: number): void {
    this.release();
    let w = width, h = height;
    for (let i = 0; i < LEVELS; i++) {
      w = Math.max(2, w >> 1); h = Math.max(2, h >> 1);
      this.chain.push(this.device.target(w, h));
    }
    this.shaftTarget = this.device.target(Math.max(2, width >> 2), Math.max(2, height >> 2));
  }

  private release(): void {
    for (const t of this.chain) t.dispose();
    this.chain = [];
    this.shaftTarget?.dispose();
    this.shaftTarget = null;
  }

  /** `light` is the hero on screen in uv space; null when it is behind the camera. */
  render(scene: Target, screen: { width: number; height: number }, grade: Grade, light: readonly [number, number] | null): void {
    const { device, chain } = this;
    if (!chain.length || !this.shaftTarget) return;
    device.setDepth(false, false);
    device.setCull('none');
    device.setBlend('none');
    let source = scene;
    chain.forEach((target, i) => {
      target.bind();
      this.down.use({ uSource: source.texture, uTexel: [1 / source.width, 1 / source.height], uFirst: i === 0 ? 1 : 0 });
      device.fullscreen();
      source = target;
    });

    const shaftGain = light ? grade.shafts : 0;
    if (shaftGain > 0.001) {
      this.shaftTarget.bind();
      this.shafts.use({ uSource: chain[1]!.texture, uLight: light! });
      device.fullscreen();
    }

    device.setBlend('add');
    for (let i = LEVELS - 1; i > 0; i--) {
      const from = chain[i]!, to = chain[i - 1]!;
      to.bind();
      this.up.use({ uSource: from.texture, uTexel: [1 / from.width, 1 / from.height], uGain: 0.82 });
      device.fullscreen();
    }
    device.setBlend('none');

    device.screen(screen.width, screen.height);
    this.finish.use({
      uScene: scene.texture, uBloom: chain[0]!.texture, uShafts: this.shaftTarget.texture,
      uGrade: [grade.exposure, grade.bloom, shaftGain, grade.saturation],
      uLens: [grade.vignette, grade.fringe, grade.grain, grade.tear],
      uShadow: grade.shadow, uLight: grade.light, uShade: grade.shade,
    });
    device.fullscreen();
  }

  dispose(): void {
    this.release();
    for (const p of [this.down, this.up, this.shafts, this.finish]) p.dispose();
  }
}
