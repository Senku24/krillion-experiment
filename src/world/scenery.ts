/** What each zone is furnished with. Everything repeats every 64 units of fall and is lost in the murk before the seam. */
import type { Device } from '../gl/gl';
import { blocks, motes, strands, type Drawable } from '../gl/kit';
import { clamp, mat4 } from '../gl/math';
import { tail } from './creatures/longtail';

const presence = (zone: number, at: number, reach = 0.75): number => {
  const t = clamp(1 - Math.abs(zone - at) / reach);
  return t * t * (3 - 2 * t);
};

export class Scenery {
  private body = mat4.create();
  private cables: Drawable;
  private stacks: Drawable;
  private nodes: Drawable;
  private links: Drawable;
  private threads: Drawable;
  private embers: Drawable;
  private tail: Drawable;

  constructor(device: Device) {
    // Small Talk: old lines still carrying somebody's conversation
    this.cables = strands(device, {
      name: 'cables', count: 34, segments: 60,
      path: /* glsl */ `
vec3 path(float s, float id) {
  vec3 h = hash3(id + 3.);
  float a = h.x * TAU, r = 7. + 17. * h.y, y = mix(-22., 22., s), w = y - uA.x;
  vec3 p = vec3(cos(a) * r, y, sin(a) * r - 9.);
  p.x += sin(w * TAU / 64. * (1. + floor(h.z * 3.)) + id) * 1.6 + sin(T * .2 + w * .1 + id) * .5;
  p.z += cos(w * TAU / 64. * 2. + id * 2.) * 1.1;
  return p;
}`,
      girth: 'float girth(float s, float id) { return .012 + .035 * pow(hash(id + 8.), 3.); }',
      ink: /* glsl */ `
vec4 ink(float s, float id, vec3 p) {
  float w = p.y - uA.x;
  float t = fract(w * .02 - T * (.05 + .09 * hash(id)) * sign(hash(id + 1.) - .5) + hash(id + 2.));
  float word = smoothstep(.06, 0., t) * step(.4, fract(w * 3.5)) * step(.35, hash(id + 5.));
  float ends = smoothstep(0., .12, s) * smoothstep(1., .88, s);
  return vec4((uRim.rgb * .02 + vec3(.4, 1., .95) * word * .9) * ends, .8 * ends);
}`,
    });
    // The Corpus: shelves the size of towers, nearly every window dark
    this.stacks = blocks(device, {
      name: 'stacks', count: 84,
      block: /* glsl */ `
void block(float id, out vec3 c, out vec3 h, out float turn) {
  vec3 r = hash3(id * 3. + 1.);
  h = vec3(1.1 + 1.7 * r.z, 5. + 11. * hash(id + 50.), .8 + 1.2 * r.x);
  float y = mod(hash(id + 9.) * 64. + uA.x, 64.) - 32.;
  // two flanks and a far wall, with the lane between them left open
  float side = mod(id, 2.) * 2. - 1.;
  c = id < 44. ? vec3(side * (12. + 12. * r.y), y, 2. - 26. * r.z) : vec3((r.y - .5) * 64., y, -27. - 16. * r.z);
  turn = floor(hash(id + 4.) * 4.) * .39;
}`,
      skin: /* glsl */ `
void skin(inout vec3 lit, vec2 f, vec3 p, vec3 n, float id, vec3 size) {
  vec2 cell = vec2(.17, .52);
  vec2 g = f / cell, i = floor(g), q = fract(g);
  float h = hash(dot(i, vec2(1., 131.)) + id * 977.);
  float side = step(abs(n.y), .5);
  // spines of different heights on each shelf, and the shelf itself
  float book = step(q.y, .55 + .35 * h) * step(.08, q.x) * side;
  float shelf = step(.93, q.y) * side;
  lit *= .12 + .8 * book * (.35 + h) + shelf * .7;
  vec2 b = floor(f / vec2(1.36, 1.56)), bq = fract(f / vec2(1.36, 1.56));
  float lamp = step(.972, hash(dot(b, vec2(7., 57.)) + id * 31.)) * side;
  float pane = smoothstep(.03, .08, min(min(bq.x, 1. - bq.x), min(bq.y, 1. - bq.y)));
  float flick = .55 + .45 * noise(vec3(T * .8, id, h));
  lit += vec3(.42, .62, .34) * lamp * pane * flick * .5 * (.4 + .6 * book);
  float edge = smoothstep(.06, .0, min(size.x + size.z - abs(f.x) - min(size.x, size.z), 9.));
  lit += uRim.rgb * uRim.w * pow(max(0., 1. - abs(dot(n, normalize(uCam.xyz - p)))), 5.) * .05;
  lit *= smoothstep(32., 24., abs(p.y));
}`,
    });
    // Drift: neighbouring meanings, joined up
    const NODE = /* glsl */ `
vec3 node(float k) {
  vec3 h = hash3(k * 3. + 7.);
  float a = h.x * TAU, r = 6.5 + 17. * h.y;
  return vec3(cos(a) * r, mod(h.z * 64. + uA.x, 64.) - 32., sin(a) * r - 10.);
}`;
    this.nodes = motes(device, {
      name: 'nodes', count: 260, world: true,
      place: `${NODE}
vec3 place(float id, out vec4 tint, out float size) {
  vec3 p = node(id);
  float h = hash(id + 40.);
  size = .05 + .1 * h * h * h;
  float beat = .55 + .45 * sin(T * (.4 + h) + id);
  tint = vec4(mix(vec3(.55, .5, 1.), vec3(.5, .9, 1.), hash(id + 1.)) * beat * (.6 + 2. * h * h) * smoothstep(32., 24., abs(p.y)), .8);
  return p;
}`,
    });
    this.links = strands(device, {
      name: 'links', count: 230, segments: 10,
      path: `${NODE}
vec3 path(float s, float id) {
  // join each node to its nearest of a few candidates; skip pairs split by the seam
  vec3 a = node(id), best = a; float d = 90.;
  for (int k = 1; k < 9; k++) { vec3 b = node(mod(id + float(k * k), 260.)); float e = distance(a, b); if (e < d && e > .5) { d = e; best = b; } }
  if (d > 13.) best = a;
  return mix(a, best, s);
}`,
      girth: 'float girth(float s, float id) { return .007; }',
      ink: /* glsl */ `
vec4 ink(float s, float id, vec3 p) {
  float run = exp(-sq((s - fract(T * .12 + hash(id)) * 1.6 + .3) * 6.)) * step(.6, hash(id + 6.));
  return vec4(vec3(.42, .4, 1.) * (.1 + run * 1.1) * smoothstep(32., 24., abs(p.y)), 0.);
}`,
    });
    // Weights: every thread is pulled tight towards the core
    this.threads = strands(device, {
      name: 'threads', count: 190, segments: 40,
      path: /* glsl */ `
vec3 path(float s, float id) {
  vec3 h = hash3(id + 21.);
  float layer = floor(h.x * 3.);
  float a = h.y * TAU, r = 6. + layer * 6.5 + 3. * h.z, y = mix(-24., 24., s), w = y - uA.x;
  // bundles pinch together and part again
  float pinch = sin(w * TAU / 32. + layer * 2.1) * .5 + .5;
  float b = floor(a / TAU * 9.) / 9. * TAU + .35;
  a = mix(a, b, pinch * .82);
  return vec3(cos(a) * r, y, sin(a) * r - 9.);
}`,
      girth: 'float girth(float s, float id) { return .012 + .05 * pow(hash(id + 8.), 5.); }',
      ink: /* glsl */ `
vec4 ink(float s, float id, vec3 p) {
  float w = p.y - uA.x, h = hash(id + 2.);
  float run = pow(.5 + .5 * sin(w * (.35 + .5 * h) + T * (1.2 + 2.2 * h) + id * 7.), 40.);
  float ends = smoothstep(0., .1, s) * smoothstep(1., .9, s);
  return vec4((vec3(.05, .006, .005) + vec3(1., .2, .07) * run * (.35 + h)) * ends, .75 * ends);
}`,
    });
    this.embers = motes(device, {
      name: 'embers', count: 500, world: true,
      place: /* glsl */ `
vec3 place(float id, out vec4 tint, out float size) {
  vec3 h = hash3(id + 71.);
  vec3 p = vec3((h.x - .5) * 34., mod(h.y * 32. + uA.x + T * (.5 + h.z), 32.) - 16., -18. * h.z + 4.);
  p.x += sin(T * .5 + id) * .6;
  size = .012 + .03 * pow(h.z, 4.);
  tint = vec4(vec3(1., .26, .08) * (.3 + .9 * pow(.5 + .5 * sin(T * 2. + id * 5.), 3.)) * smoothstep(16., 11., abs(p.y)), .5);
  return p;
}`,
    });
    this.tail = tail(device);
  }

  draw(zone: number, fallen: number, calm: boolean): void {
    const a = [fallen, 0, 0, 0], body = this.body;
    this.stacks.draw({ body, a, fade: presence(zone, 2) });
    // the tail keeps its distance until the Weights
    const near = clamp(zone - 2.6);
    const seen = clamp((zone - 0.75) * 2);
    this.tail.draw({ body, a: [fallen % (Math.PI * 2 / 0.085 * 3), 19.5 - 3.5 * near, 1.1 + 0.6 * near, 0], fade: seen });
    this.cables.draw({ body, a, fade: presence(zone, 0.95, 0.8) });
    const drift = presence(zone, 3);
    if (!calm || drift > 0) { this.links.draw({ body, a, fade: drift }); this.nodes.draw({ body, a, fade: drift }); }
    const deep = clamp((zone - 3.25) * 1.6);
    this.threads.draw({ body, a, fade: deep });
    this.embers.draw({ body, a, fade: deep });
  }
}

/** Tier thresholds: thin rings that rise past during a reveal. */
export class Lines {
  private rings: Drawable;
  private body = mat4.create();
  constructor(device: Device) {
    this.rings = strands(device, {
      name: 'lines', count: 5, segments: 160,
      // uA + uB.x: height of each ring. uC: how lit each of the first four is; uD.x the fifth, uD.y overall presence.
      path: /* glsl */ `
float level(int i) { return i < 4 ? uA[i] : uB.x; }
vec3 path(float s, float id) { float a = s * TAU; float r = 3.1; return vec3(cos(a) * r, level(int(id)), sin(a) * r); }`,
      girth: 'float girth(float s, float id) { return .009; }',
      ink: /* glsl */ `
vec3 tone(float i) {
  return i < .5 ? vec3(.36, .72, .8) : i < 1.5 ? vec3(.36, .9, .62) : i < 2.5 ? vec3(.62, .5, 1.) : i < 3.5 ? vec3(1., .34, .46) : vec3(1., .78, .4);
}
vec4 ink(float s, float id, vec3 p) {
  float lit = id < 3.5 ? uC[int(id)] : uD.x;
  float dash = mix(step(.5, fract(s * 90.)), 1., lit);
  float gone = smoothstep(4.6, 2.6, p.y) * smoothstep(-9., -3., p.y);
  return vec4(tone(id) * (.22 + lit * 2.4) * dash * gone * uD.y, 0.);
}`,
    });
  }
  draw(heights: readonly number[], lit: readonly number[], fade: number): void {
    if (fade <= 0) return;
    this.rings.draw({ body: this.body, a: heights.slice(0, 4), b: [heights[4] ?? 0, 0, 0, 0], c: lit.slice(0, 4), d: [lit[4] ?? 0, fade, 0, 0] });
  }
}
