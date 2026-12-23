/** The mood of every depth: one vector per zone, always interpolated, never switched. */
import { clamp, lerp } from '../gl/math';
import type { FrameData } from '../gl/frame';
import type { Grade } from '../gl/post';

type RGB = readonly [number, number, number];

interface Mood {
  fogNear: RGB; density: number;
  fogLow: RGB; wisp: number;
  absorb: RGB; ambient: number;
  key: RGB; keyPower: number; keyWrap: number;
  rim: RGB; rimPower: number;
  exposure: number; bloom: number; shafts: number;
  shadow: RGB; light: RGB; saturation: number;
}

/** 0 title sea, 1 Small Talk, 2 The Corpus, 3 Drift, 4 Weights. */
const MOODS: readonly Mood[] = [
  { fogNear: [0.0066, 0.0143, 0.0198], density: 0.7, fogLow: [0.0017, 0.005, 0.0077], wisp: 0.5, absorb: [0.055, 0.034, 0.03], ambient: 1.2,
    key: [0.55, 0.85, 1], keyPower: 0.55, keyWrap: 0.4, rim: [0.45, 0.85, 1], rimPower: 0.55,
    exposure: 1.25, bloom: 0.1, shafts: 0.5, shadow: [0.44, 0.52, 0.56], light: [0.53, 0.5, 0.48], saturation: 1 },
  { fogNear: [0.0044, 0.0187, 0.0231], density: 0.85, fogLow: [0.0008, 0.0039, 0.006], wisp: 0.9, absorb: [0.075, 0.036, 0.034], ambient: 1.3,
    key: [0.4, 0.95, 1], keyPower: 0.5, keyWrap: 0.5, rim: [0.35, 0.95, 1], rimPower: 0.7,
    exposure: 1.3, bloom: 0.11, shafts: 0.6, shadow: [0.42, 0.53, 0.57], light: [0.54, 0.5, 0.47], saturation: 1.05 },
  { fogNear: [0.011, 0.0171, 0.0121], density: 0.8, fogLow: [0.0028, 0.0044, 0.0033], wisp: 1.1, absorb: [0.05, 0.04, 0.052], ambient: 1.1,
    key: [0.8, 1, 0.75], keyPower: 0.4, keyWrap: 0.3, rim: [0.65, 0.95, 0.75], rimPower: 0.5,
    exposure: 1.25, bloom: 0.1, shafts: 0.65, shadow: [0.48, 0.53, 0.46], light: [0.54, 0.51, 0.44], saturation: 0.82 },
  { fogNear: [0.0088, 0.0066, 0.0242], density: 0.42, fogLow: [0.0028, 0.0017, 0.0099], wisp: 1.4, absorb: [0.05, 0.055, 0.034], ambient: 1.2,
    key: [0.65, 0.6, 1], keyPower: 0.5, keyWrap: 0.5, rim: [0.7, 0.6, 1], rimPower: 0.75,
    exposure: 1.3, bloom: 0.14, shafts: 0.5, shadow: [0.49, 0.45, 0.6], light: [0.53, 0.49, 0.5], saturation: 1.12 },
  { fogNear: [0.0187, 0.0028, 0.0033], density: 0.85, fogLow: [0.0413, 0.005, 0.0022], wisp: 1.5, absorb: [0.03, 0.062, 0.066], ambient: 1,
    key: [1, 0.32, 0.22], keyPower: 0.55, keyWrap: 0.2, rim: [1, 0.28, 0.2], rimPower: 0.8,
    exposure: 1.2, bloom: 0.13, shafts: 0.7, shadow: [0.58, 0.43, 0.42], light: [0.55, 0.48, 0.44], saturation: 1.05 },
];

/** Where each zone is fully itself, in km. */
const STOPS = [0, 700, 2100, 4000, 6000] as const;

/** Kilometres to a fractional zone, 0..4. */
export function zoneAt(km: number): number {
  for (let i = 1; i < STOPS.length; i++) {
    if (km <= STOPS[i]!) return i - 1 + clamp((km - STOPS[i - 1]!) / (STOPS[i]! - STOPS[i - 1]!));
  }
  return 4;
}

const mix3 = (out: Float32Array, a: RGB, b: RGB, t: number) => { for (let i = 0; i < 3; i++) out[i] = lerp(a[i]!, b[i]!, t); };
const pair = (a: RGB, b: RGB, t: number): [number, number, number] => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** Writes the mood into the frame block and returns the matching grade. `light` 0..1 dims the world but never the hero. */
export function applyMood(frame: FrameData, zone: number, light: number, dread: number): Grade {
  const i = Math.min(3, Math.floor(zone)), t = clamp(zone - i);
  const a = MOODS[i]!, b = MOODS[i + 1]!;
  const dim = 0.18 + 0.82 * light;
  mix3(frame.fogNear, a.fogNear, b.fogNear, t);
  mix3(frame.fogLow, a.fogLow, b.fogLow, t);
  for (let k = 0; k < 3; k++) { frame.fogNear[k]! *= dim * (1 - 0.45 * dread); frame.fogLow[k]! *= dim * (1 - 0.3 * dread); }
  frame.fogNear[3] = lerp(a.density, b.density, t);
  frame.fogLow[3] = lerp(a.wisp, b.wisp, t);
  mix3(frame.absorb, a.absorb, b.absorb, t);
  frame.absorb[3] = lerp(a.ambient, b.ambient, t);
  frame.key[0] = 0.28; frame.key[1] = 0.9; frame.key[2] = 0.33;
  frame.key[3] = lerp(a.keyPower, b.keyPower, t) * dim * (1 - 0.5 * dread);
  mix3(frame.keyTint, a.key, b.key, t);
  frame.keyTint[3] = lerp(a.keyWrap, b.keyWrap, t);
  mix3(frame.rim, a.rim, b.rim, t);
  frame.rim[3] = lerp(a.rimPower, b.rimPower, t) * dim * (1 - 0.35 * dread);
  return {
    exposure: lerp(a.exposure, b.exposure, t), bloom: lerp(a.bloom, b.bloom, t), shafts: lerp(a.shafts, b.shafts, t),
    shadow: pair(a.shadow, b.shadow, t), light: pair(a.light, b.light, t), saturation: lerp(a.saturation, b.saturation, t),
    vignette: 0.5 + 0.4 * dread, fringe: 1 + 1.5 * dread, grain: 0.026, tear: 0, shade: 0,
  };
}
