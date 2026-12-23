/** The players. Each one builds a single note inside a Patch. */
import type { Patch } from './patch';

export interface NoteShape {
  /** Hz */
  f: number;
  /** Seconds the note is held before it is let go. */
  dur: number;
  /** 0..1 loudness, which also sets the brightness. */
  vel: number;
  delay?: number;
}

export type Instrument = (p: Patch, n: NoteShape) => void;

/** A piano with cloth on the strings: soft FM, a knock of the hammer, darker when quiet. */
export const felt: Instrument = (p, { f, dur, vel, delay = 0 }) => {
  const ring = Math.min(6, 2.2 + dur * 0.9 + 160 / f);
  const lp = p.filter('lowpass', Math.min(5200, f * (2 + 4 * vel) + 300), 0.3);
  const body = p.tone({ f, delay, a: 0.007, d: ring, gain: 0.3 * vel, into: lp });
  p.modulate(body, { f: f * 2, delay, a: 0.004, d: 0.7, gain: f * 0.9 * vel });
  p.tone({ f: f * 1.0015, type: 'triangle', delay, a: 0.012, d: ring * 0.7, gain: 0.12 * vel, into: lp });
  p.hiss({ f: Math.min(900, f * 1.5), q: 1.2, delay, a: 0.003, d: 0.09, gain: 0.22 * vel, into: lp });
};

/** Two slow bows, slightly apart. */
export const bowed: Instrument = (p, { f, dur, vel, delay = 0 }) => {
  const a = Math.min(1.6, 0.25 + dur * 0.3);
  const lp = p.filter('lowpass', Math.min(2600, 420 + f * (1.5 + 2.5 * vel)), 0.6);
  const env = { delay, a, hold: dur * 0.6, d: 1.6 + dur * 0.6, into: lp };
  const left = p.tone({ ...env, f, type: 'sawtooth', detune: -5, gain: 0.085 * vel });
  const right = p.tone({ ...env, f, type: 'sawtooth', detune: 6, gain: 0.085 * vel });
  p.tone({ ...env, f, gain: 0.12 * vel });
  const vibrato = { f: 4.7, delay, a: a + 0.5, hold: dur * 0.5, d: 2, gain: f * 0.004 };
  p.modulate(left, vibrato);
  p.modulate(right, vibrato);
};

/** Struck glass: a pure note and two partials that do not belong to it. */
export const glass: Instrument = (p, { f, dur, vel, delay = 0 }) => {
  const ring = Math.min(5, 1.6 + dur);
  p.tone({ f, delay, a: 0.004, d: ring, gain: 0.24 * vel });
  p.tone({ f: f * 1.003, delay, a: 0.03, d: ring * 1.2, gain: 0.1 * vel });
  p.tone({ f: f * 2.756, delay, a: 0.002, d: ring * 0.4, gain: 0.07 * vel });
  p.tone({ f: f * 5.404, delay, a: 0.002, d: ring * 0.14, gain: 0.035 * vel });
};

/** A low note pulled slightly apart. The triangles an octave and a twelfth up keep it alive on a phone. */
export const sub: Instrument = (p, { f, dur, vel, delay = 0 }) => {
  const env = { delay, a: 0.09, hold: dur * 0.5, d: 1.8 + dur * 0.6 };
  const lp = p.filter('lowpass', 900, 0.5);
  p.tone({ ...env, f, gain: 0.15 * vel, into: lp });
  p.tone({ ...env, f: f * 1.007, gain: 0.09 * vel, into: lp });
  p.tone({ ...env, f: f * 2, type: 'triangle', detune: -9, gain: 0.15 * vel, into: lp });
  p.tone({ ...env, f: f * 3, type: 'triangle', detune: 7, gain: 0.08 * vel, into: lp });
};

/** Mouth shapes: three resonances each. */
export const VOWELS = {
  oo: [330, 820, 2300],
  ah: [720, 1180, 2550],
  ee: [300, 2150, 2900],
} as const;

export interface Sung {
  notes: readonly number[];
  from: keyof typeof VOWELS;
  to: keyof typeof VOWELS;
  delay?: number;
  a: number;
  hold: number;
  d: number;
  gain: number;
  /** Every voice slides by this ratio over the note. */
  slide?: number;
}

/** People, or something that has listened to people. */
export function choir(p: Patch, o: Sung): void {
  const { delay = 0, a, hold, d, slide = 1 } = o;
  const length = a + hold;
  const mouth = VOWELS[o.from].map((f, i) => {
    const level = p.gain([1.6, 1.1, 0.5][i]!, p.out);
    return p.filter('bandpass', [[delay, f], [delay + length * 0.35, f], [delay + length, VOWELS[o.to][i]!]], [5, 8, 9][i]!, level);
  });
  const throat = p.gain(1);
  for (const m of mouth) throat.connect(m);
  o.notes.forEach((f, i) => {
    const late = delay + i * 0.06;
    for (const side of [-1, 1]) {
      const voice = p.tone({
        f: [[0, f], [length * 0.5, f], [length, f * slide]],
        type: 'sawtooth', detune: side * (5 + i * 2), delay: late, a, hold, d, gain: o.gain / o.notes.length, into: throat,
      });
      if (side > 0) p.modulate(voice, { f: 4.9 + i * 0.37, delay: late, a: a + 0.4, hold, d, gain: f * 0.006 });
    }
  });
}
