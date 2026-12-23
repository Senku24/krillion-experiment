/** Everything made of noise: the raw noise loops and the two rooms. */
import { Rng } from './maths';

export interface NoiseSet {
  white: AudioBuffer;
  pink: AudioBuffer;
  brown: AudioBuffer;
}

type Colour = (white: number) => number;

const pinkFilter = (): Colour => {
  let a = 0, b = 0, c = 0;
  return (w) => {
    a = 0.99765 * a + w * 0.099;
    b = 0.963 * b + w * 0.2965;
    c = 0.57 * c + w * 1.0527;
    return (a + b + c + w * 0.1848) * 0.2;
  };
};

const brownFilter = (): Colour => {
  let y = 0;
  return (w) => (y = 0.985 * y + w * 0.1);
};

/** A loop whose end is cross-faded into its start, scaled to an RMS of 0.25. */
function noiseLoop(ctx: BaseAudioContext, rng: Rng, seconds: number, channels: number, colour: () => Colour): AudioBuffer {
  const n = Math.floor(seconds * ctx.sampleRate);
  const seam = Math.floor(0.1 * ctx.sampleRate);
  const buffer = ctx.createBuffer(channels, n, ctx.sampleRate);
  for (let c = 0; c < channels; c++) {
    const tint = colour();
    const raw = new Float32Array(n + seam);
    for (let i = -4000; i < raw.length; i++) {
      const v = tint(rng.next() * 2 - 1);
      if (i >= 0) raw[i] = v;
    }
    const out = buffer.getChannelData(c);
    let energy = 0;
    for (let i = 0; i < n; i++) {
      const t = i < seam ? (i / seam) * (Math.PI / 2) : Math.PI / 2;
      out[i] = raw[i]! * Math.sin(t) + (i < seam ? raw[n + i]! * Math.cos(t) : 0);
      energy += out[i]! ** 2;
    }
    const scale = 0.25 / Math.sqrt(energy / n);
    for (let i = 0; i < n; i++) out[i] = out[i]! * scale;
  }
  return buffer;
}

export function makeNoise(ctx: BaseAudioContext, rng: Rng): NoiseSet {
  return {
    white: noiseLoop(ctx, rng, 2, 1, () => (w) => w),
    pink: noiseLoop(ctx, rng, 5.3, 2, pinkFilter),
    brown: noiseLoop(ctx, rng, 6.7, 2, brownFilter),
  };
}

interface Room {
  /** Seconds to fall by 60 dB. */
  t60: number;
  /** Seconds until the reflections are at full strength. */
  onset: number;
  /** Lowpass at the start and at the end of the tail. */
  bright: number;
  dark: number;
}

// Convolution is the most expensive thing in the mix and its cost grows with length.
const HALL: Room = { t60: 2.1, onset: 0.012, bright: 4200, dark: 700 };
const DEEP: Room = { t60: 4.8, onset: 0.16, bright: 1900, dark: 260 };

/** Decaying stereo noise that darkens as it dies, without the lows that turn a mix to mud. */
function impulse(ctx: BaseAudioContext, rng: Rng, room: Room): AudioBuffer {
  const rate = ctx.sampleRate;
  const n = Math.floor(room.t60 * rate);
  const buffer = ctx.createBuffer(2, n, rate);
  const fall = Math.exp(-6.9 / n);
  const pole = (hz: number): number => 1 - Math.exp((-2 * Math.PI * hz) / rate);
  const lows = pole(130);
  for (let c = 0; c < 2; c++) {
    const out = buffer.getChannelData(c);
    let level = 1, a = 0, b = 0, low = 0, energy = 0, k = 0;
    for (let i = 0; i < n; i++) {
      if ((i & 255) === 0) k = pole(room.bright * (room.dark / room.bright) ** Math.min(1, (i / n) * 1.6));
      a += k * (rng.next() * 2 - 1 - a);
      b += k * (a - b);
      low += lows * (b - low);
      const v = (b - low) * level * Math.min(1, i / (room.onset * rate)) * Math.min(1, (n - i) / 2000);
      level *= fall;
      out[i] = v;
      energy += v * v;
    }
    const scale = 1 / Math.sqrt(energy);
    for (let i = 0; i < n; i++) out[i] = out[i]! * scale;
  }
  return buffer;
}

export function makeRooms(ctx: BaseAudioContext, rng: Rng): { hall: ConvolverNode; deep: ConvolverNode } {
  const room = (shape: Room): ConvolverNode => {
    const node = ctx.createConvolver();
    node.normalize = false;
    node.buffer = impulse(ctx, rng, shape);
    return node;
  };
  return { hall: room(HALL), deep: room(DEEP) };
}
