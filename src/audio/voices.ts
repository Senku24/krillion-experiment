/** The residents. `far` runs from 0, beside you, to 1, out of sight. */
import type { Desk } from './desk';
import { lerp } from './maths';
import { choir } from './instruments';
import { Rank, type Path, type Pool, type Patch } from './patch';
import { hz, near, type Key } from './score';
import type { Voice } from './types';

type Call = (p: Patch, key: Key) => void;

/** A bell made of breath: many small glass strikes swirling around one chord. */
const blossom: Call = (p, key) => {
  const k = near(key, 420);
  const lp = p.filter('lowpass', [[0, 900], [0.9, 5200], [3.4, 900]], 0.4);
  [0, 4, 8, 6, 11, 7, 13].forEach((degree, i) => {
    const f = hz(k, degree) * p.rng.range(0.997, 1.003);
    const delay = i * 0.17 + p.rng.range(0, 0.07);
    p.tone({ f, delay, a: 0.09, d: 2.4, gain: 0.1, into: lp });
    p.tone({ f: f * 2.76, delay, a: 0.02, d: 0.8, gain: 0.022, into: lp });
    if (i < 4) p.hiss({ f, q: 14, delay, a: 0.35, d: 1.5, gain: 0.5, into: lp });
  });
};

/** Six seconds, one breath. The formants do the talking; they are also what a phone can play. */
const whale: Call = (p) => {
  const v = p.rng.range(0.92, 1.1);
  const song: Path = [[0, 98 * v], [1.3, 176 * v], [2.6, 150 * v], [3.6, 232 * v], [5.6, 82 * v]];
  const env = { a: 1, hold: 2.8, d: 2.6 };
  const throat = p.gain(1);
  const formants: [Path, number, number][] = [
    [[[0, 280], [2.4, 420], [5.6, 240]], 5, 1.5],
    [[[0, 620], [2, 980], [3.6, 1250], [5.6, 520]], 8, 1],
    [[[0, 1700], [3.6, 2300], [5.6, 1400]], 9, 0.3],
  ];
  for (const [f, q, g] of formants) throat.connect(p.filter('bandpass', f, q, p.gain(g, p.out)));
  const cords = p.tone({ ...env, f: song, type: 'sawtooth', gain: 0.4, into: throat });
  p.modulate(cords, { ...env, f: 5.1, a: 2.4, gain: 5 });
  p.tone({ ...env, f: song, gain: 0.2 });
  p.hiss({ ...env, f: 900, q: 1, gain: 0.12, into: throat });
};

/** One asks on the left, the other turns the question upside down on the right. */
const twins: Call = (p, key) => {
  const k = near(key, 520);
  const say = (pan: number, delay: number, from: number, to: number, gain: number): void => {
    let into: AudioNode = p.out;
    if (typeof p.ctx.createStereoPanner === 'function') {
      const side = p.keep(p.ctx.createStereoPanner());
      side.pan.value = pan;
      side.connect(p.out);
      into = side;
    }
    const a = hz(k, from);
    const b = hz(k, to);
    p.tone({ f: [[0, a], [0.05, a], [0.17, b]], delay, a: 0.012, hold: 0.1, d: 0.5, gain, into });
    p.tone({ f: [[0, a * 2], [0.05, a * 2], [0.17, b * 2]], delay, a: 0.012, hold: 0.06, d: 0.25, gain: gain * 0.2, into });
  };
  say(-0.75, 0, 0, 4, 0.2);
  say(0.75, 0.42, 4, 0, 0.19);
  say(-0.75, 1.05, 4, 8, 0.17);
  say(0.75, 1.42, 8, 4, 0.16);
  // For once they agree.
  say(-0.75, 2.2, 6, 7, 0.12);
  say(0.75, 2.22, 6, 7, 0.12);
};

/** Undertones of one note, all of them dragged down past something heavy and let go again. */
const ring: Call = (p, key) => {
  const f = hz(near(key, 600), 0);
  const bent = (x: number): Path => [[0, x], [1.4, x * 0.985], [3, x * 0.8], [4.4, x * 1.03], [6, x]];
  const lp = p.filter('lowpass', [[0, 500], [3, 2600], [6, 400]], 2);
  const orbit = p.gain(0.7, lp);
  p.modulateGain(orbit, { f: [[0, 2.2], [3, 9], [6, 1.6]], a: 1, hold: 3.6, d: 2, gain: 0.3 });
  for (const n of [2, 3, 4, 5, 7]) p.tone({ f: bent(f / n), type: 'sawtooth', detune: (n - 4) * 4, a: 1.2, hold: 2.6, d: 2.6, gain: 0.22 / Math.sqrt(n), into: orbit });
  p.tone({ f: bent(f), delay: 0.6, a: 2, hold: 0.6, d: 1.6, gain: 0.05 });
};

/** A choir that has learned smiling from pictures: the vowel spreads, the pitch rises a little too far. */
const longtail: Call = (p, key) => {
  const k = near(key, 200);
  const root = hz(k, 0);
  // A major triad whose fifth is a quarter-tone flat.
  const chord = [root, root * 2 ** (4 / 12), root * 2 ** (6.5 / 12), root * 2];
  choir(p, { notes: chord, from: 'oo', to: 'ee', a: 0.9, hold: 2.2, d: 1.6, gain: 0.9, slide: 2 ** (0.45 / 12) });
  p.hiss({ f: 2600, q: 2, a: 1.4, hold: 1.4, d: 1.4, gain: 0.05 });
};

const CALLS: Record<Voice, Call> = { blossom, whale, twins, ring, longtail };
const LEVEL: Record<Voice, number> = { blossom: 1, whale: 0.65, twins: 1.15, ring: 0.8, longtail: 0.5 };

export function call(voice: Voice, far: number, at: number, desk: Desk, pool: Pool, key: Key): void {
  const pan = voice === 'twins' ? 0 : pool.rng.range(-0.5, 0.5) * far;
  const place = { bus: desk.calls, at, pan, gain: LEVEL[voice] * lerp(1, 0.32, far), wet: lerp(0.4, 1.1, far), muffle: 9000 * (900 / 9000) ** far, rank: Rank.Call };
  pool.play(place, (p) => CALLS[voice](p, key));
}
