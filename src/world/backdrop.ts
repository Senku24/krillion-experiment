/** The far world, one fullscreen draw: eclipse, sea surface from above and below, murk, nebula, the glow of the core. */
import { FULLSCREEN } from '../gl/chunks';
import { Program, type Device } from '../gl/gl';

const FRAGMENT = /* glsl */ `
in vec2 vUV;
out vec4 frag;
uniform vec4 uB; // xy where the page has slid the picture
uniform vec4 uA; // x sea level, y distance fallen, z reveal darkness, w core glow

const vec3 SUN = normalize(vec3(.0, .3, -1.));

vec3 sky(vec3 d) {
  vec3 col = mix(vec3(.010, .021, .030), vec3(.0012, .0025, .005), smoothstep(-.02, .55, d.y));
  col += vec3(.02, .04, .05) * exp(-abs(d.y) * 14.);
  // stars, thinned near the light
  vec2 g = d.xy / max(.2, -d.z) * 58.;
  vec2 c = cells(g);
  float twinkle = .7 + .3 * sin(T * (1. + hash(c.y) * 2.) + c.y);
  col += vec3(.7, .85, 1.) * smoothstep(.07, .0, c.x) * step(.8, hash(c.y + 3.)) * twinkle * smoothstep(.02, .3, d.y) * .8;
  // the eclipse: a hole with light leaking round it
  vec3 u = normalize(cross(SUN, vec3(0., 1., 0.))), w = cross(u, SUN);
  vec2 q = vec2(dot(d, u), dot(d, w)) / .105;
  float r = length(q), a = atan(q.y, q.x);
  float streak = fbm2(vec3(cos(a) * 2.2, sin(a) * 2.2, T * .02 + 4.)) * .6 + noise(vec3(cos(a) * 9., sin(a) * 9., 1.7)) * .4;
  float corona = exp(-(r - 1.) * (2.1 - streak * 1.5)) * step(1., r);
  float front = step(0., dot(d, SUN));
  col += vec3(.62, .86, 1.) * corona * (.35 + streak) * .85 * front;
  col += vec3(1., .97, .9) * smoothstep(.055, .0, abs(r - 1.01)) * (.35 + 1.6 * pow(sat(cos(a - .9)), 14.) * 3.) * front;
  col *= mix(1., smoothstep(.96, 1.01, r), front);
  // cloud bars
  float bar = fbm(vec3(d.x * 2.6 + T * .004, d.y * 15., 2.));
  col *= 1. - .65 * smoothstep(.45, .75, bar) * smoothstep(.55, .04, d.y) * smoothstep(.0, .05, d.y);
  return col;
}

vec3 waveNormal(vec2 p, float d) {
  float amp = 1. / (1. + d * .05);
  vec2 e = vec2(.08 + d * .008, 0.);
  #define H(q) (noise(vec3(q * .55, T * .35)) * .5 + noise(vec3(q * 1.7 + 9., T * .6)) * .2 + noise(vec3(q * 4.6, T * .9)) * .06)
  float h = H(p);
  return normalize(vec3((h - H(p + e.xy)) / e.x * amp * .55, 1., (h - H(p + e.yx)) / e.x * amp * .55));
}

void main() {
  vec2 q = vUV * 2. - 1. - uB.xy;
  vec3 dir = normalize(vec3(q.x * uLook.z / uLook.w, q.y / uLook.w, -1.) * mat3(uView));
  float over = uCam.y - uA.x;           // camera above the sea?
  float hit = -over / (abs(dir.y) < 1e-4 ? 1e-4 : dir.y);
  vec3 col;
  if (over > 0. && dir.y >= 0.) col = sky(dir);
  else {
    float d = hit > 0. ? hit : 1e4;
    // the murk, with slow bodies of darker water rising past
    vec3 p = dir * 9. + vec3(0., -uA.y * .06, 0.);
    float body = fbm(p * .42 + vec3(T * .02, 0., T * .013));
    vec3 deep = murk(dir) * mix(1., .35 + 1.5 * body, sat(uFogLow.w * .62));
    float z = uMood.w;
    // Drift: a nebula and its stars
    float drift = smoothstep(2.2, 3., z) * smoothstep(3.9, 3.3, z);
    if (drift > .01) {
      float n = fbm(p * .55 + body * 1.6), m = ridge(p * .5 + 7.);
      deep += (vec3(.075, .03, .26) * pow(n, 5.) * 1.4 + vec3(.01, .09, .17) * pow(m, 9.) * .6) * drift;
      vec2 c = cells(dir.xy / max(.25, -dir.z) * 46. + vec2(0., -uA.y * .11));
      deep += vec3(.8, .85, 1.) * smoothstep(.09, .0, c.x) * pow(hash(c.y), 9.) * 1.8 * drift * (.7 + .3 * sin(T * 1.7 + c.y));
    }
    // Weights: the core is below, and it is hot
    float core = uA.w * exp(-(dir.y + 1.) * (dir.y + 1.) * 5.);
    deep += vec3(.17, .012, .004) * core * (.06 + pow(ridge(vec3(p.xz * .8, p.y * .35 - T * .05)), 3.) * 2.);
    if (over > 0.) {
      vec3 at = uCam.xyz + dir * d;
      vec3 n = waveNormal(at.xz, d);
      vec3 r = reflect(dir, n);
      r.y = abs(r.y);
      float f = .03 + .97 * pow(1. - sat(dot(n, -dir)), 5.);
      col = sky(r) * f * .95 + deep * .3 * (1. - f);
      // the hero's light lies on the water
      vec3 h = uHero.xyz - at;
      float s = pow(sat(dot(r, normalize(h))), 90.);
      col += uHeroTint.rgb * uHero.w * (s * 2.2 + .05 / (1. + dot(h, h) * .4)) * smoothstep(60., 5., d);
      col = mix(col, sky(vec3(dir.x, .012, dir.z)), smoothstep(40., 420., d));
    } else {
      // from below: a bright, broken ceiling that closes to a memory
      float fade = exp(-d * .055) * step(0., hit);
      if (fade > .002) {
        vec3 at = uCam.xyz + dir * d;
        vec3 n = waveNormal(at.xz, d * .3);
        float window = smoothstep(.55, .8, dir.y + (n.x + n.z) * .32);
        float lace = pow(ridge(vec3(at.xz * .5, T * .25)), 4.);
        deep += (vec3(.10, .34, .42) * (window * .9 + .12) + vec3(.35, .75, .85) * lace * .55) * fade;
      }
      // shafts from the eclipse, seen only near the surface
      float near = exp(over * .03) * smoothstep(1.6, .4, z);
      if (near > .01) {
        float a = dir.x / max(.18, 1. - dir.y * .75);
        float ray = pow(noise(vec3(a * 9., T * .05, 3.)), 2.) * .7 + pow(noise(vec3(a * 23. + 5., T * .08, 9.)), 3.) * .3;
        deep += vec3(.05, .16, .19) * ray * near * smoothstep(-.75, .5, dir.y);
      }
      col = deep;
    }
  }
  col *= 1. - uA.z * .82;
  col += airlight(dir, 90.) * (over > 0. ? .05 : 1.);
  frag = vec4(col, 1.);
}
`;

export class Backdrop {
  private program: Program;
  constructor(private device: Device) {
    this.program = new Program(device.gl, 'backdrop', FULLSCREEN, FRAGMENT);
  }

  draw(seaLevel: number, fallen: number, dark: number, core: number, shift: readonly [number, number]): void {
    const { device } = this;
    device.setBlend('none');
    device.setDepth(false, false);
    device.setCull('none');
    this.program.use({ uA: [seaLevel, fallen, dark, core], uB: [shift[0], shift[1], 0, 0] });
    device.fullscreen();
  }
}
