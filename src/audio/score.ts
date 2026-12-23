/**
 * What is played: one theme, five settings and the ways to vary it. No audio in here.
 *
 * The theme is the game in six notes. It climbs the way anyone would (5 1 2), takes an unlikely leap up to the 7th,
 * then falls away in a long tail, each note longer and quieter than the last, and stops on a 2nd that wants to resolve.
 * It only reaches the tonic when something has been found: see RESOLVED.
 */
import { bowed, felt, glass, sub, type Instrument } from './instruments';
import type { Rng } from './maths';

export interface Key {
  /** MIDI note */
  root: number;
  scale: readonly number[];
}

/** [degree of the scale counted from 0, beats] */
type Line = readonly (readonly [number, number])[];

const HEAD: Line = [[-3, 0.5], [0, 0.5], [1, 1]];
const TAIL: Line = [[6, 2.5], [4, 1.5], [3, 2], [1, 4]];
const THEME: Line = [...HEAD, ...TAIL];
const ANSWER: Line = [...HEAD, [4, 2], [2, 1.5], [1, 2], [-1, 4.5]];
export const RESOLVED: Line = [[-3, 0.75], [0, 0.75], [1, 1.25], [6, 2.25], [7, 5]];

export const DORIAN = [0, 2, 3, 5, 7, 9, 10];
export const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const LYDIAN = [0, 2, 4, 6, 7, 9, 11];
const AEOLIAN = [0, 2, 3, 5, 7, 8, 10];
const MAJOR_FLAT_SIX = [0, 2, 4, 5, 7, 8, 10];
const PHRYGIAN = [0, 1, 3, 5, 7, 8, 10];

export function hz(key: Key, degree: number): number {
  const n = key.scale.length;
  const octave = Math.floor(degree / n);
  return 440 * 2 ** ((key.root + octave * 12 + key.scale[degree - octave * n]! - 69) / 12);
}

/** The same key with its tonic moved into the octave that starts at `floor` Hz. */
export function near(key: Key, floor: number): Key {
  let root = key.root;
  while (hz({ ...key, root }, 0) < floor) root += 12;
  while (hz({ ...key, root }, 0) >= floor * 2) root -= 12;
  return { ...key, root };
}

export interface Setting {
  key: Key;
  bpm: number;
  /** Seconds of nothing between statements. */
  rest: readonly [number, number];
  lead: Instrument;
  /** Octaves above the key's root. */
  leadOctave: number;
  answer: Instrument;
  answerOctave: number;
  pad: Instrument;
  padOctave: number;
  padLevel: number;
}

export const SETTINGS: readonly Setting[] = [
  // Title sea: one piano, far away.
  { key: { root: 50, scale: DORIAN }, bpm: 50, rest: [6, 13], lead: felt, leadOctave: 1, answer: glass, answerOctave: 2, pad: bowed, padOctave: 0, padLevel: 0.5 },
  // Small Talk: pleasant, bright, says nothing.
  { key: { root: 48, scale: LYDIAN }, bpm: 58, rest: [7, 14], lead: felt, leadOctave: 1, answer: felt, answerOctave: 2, pad: bowed, padOctave: 0, padLevel: 0.6 },
  // Corpus: strings in a flooded library.
  { key: { root: 45, scale: AEOLIAN }, bpm: 46, rest: [8, 17], lead: bowed, leadOctave: 1, answer: felt, answerOctave: 1, pad: bowed, padOctave: 0, padLevel: 0.7 },
  // Drift: glass, high and slow.
  { key: { root: 51, scale: MAJOR_FLAT_SIX }, bpm: 38, rest: [9, 19], lead: glass, leadOctave: 2, answer: glass, answerOctave: 1, pad: bowed, padOctave: 0, padLevel: 0.45 },
  // Weights: the same tune, almost too low to follow.
  { key: { root: 37, scale: PHRYGIAN }, bpm: 34, rest: [9, 20], lead: sub, leadOctave: 1, answer: felt, answerOctave: 2, pad: sub, padOctave: 0, padLevel: 0.8 },
];

export interface Note {
  /** Seconds from the start of the phrase. */
  at: number;
  play: Instrument;
  f: number;
  dur: number;
  vel: number;
  pan: number;
}

export interface Phrase {
  notes: Note[];
  seconds: number;
}

export type Form = 'theme' | 'pair' | 'canon' | 'tail' | 'question' | 'breath';

const WEIGHTS: Record<Form, number> = { theme: 3, pair: 2, canon: 2, tail: 2, question: 2, breath: 1.5 };

export function chooseForm(rng: Rng, last: Form | null, quiet: boolean): Form {
  const forms = (Object.keys(WEIGHTS) as Form[]).filter((f) => f !== last && (!quiet || f === 'question' || f === 'breath' || f === 'tail'));
  let roll = rng.next() * forms.reduce((sum, f) => sum + WEIGHTS[f], 0);
  return forms.find((f) => (roll -= WEIGHTS[f]) < 0) ?? forms[0]!;
}

/** Writes one statement out as notes. The first statement in a zone is played straight so that it is recognised. */
export function compose(s: Setting, form: Form, rng: Rng, straight: boolean): Phrase {
  const beat = (60 / s.bpm) * (straight ? 1 : rng.range(0.92, 1.12));
  const notes: Note[] = [];

  const sing = (line: Line, from: number, o: { play: Instrument; octave: number; level: number; shift?: number; stretch?: number; pan: number }): number => {
    let t = from;
    line.forEach(([degree, beats], i) => {
      const dur = beats * beat * (o.stretch ?? 1);
      const dropped = !straight && i < 2 && rng.chance(0.15);
      // Loudest at the leap, then a decaying tail.
      const peak = line.findIndex(([d]) => d >= 4);
      const vel = o.level * (peak < 0 || i < peak ? 0.6 + 0.12 * i : 0.95 * 0.84 ** (i - peak)) * rng.range(0.92, 1.06);
      const f = hz(s.key, degree + (o.shift ?? 0) + 7 * o.octave);
      if (!dropped) notes.push({ at: Math.max(0, t + rng.range(-0.015, 0.015)), play: o.play, f, dur, vel, pan: o.pan });
      t += dur;
    });
    return t;
  };
  const pad = (degrees: readonly number[], from: number, dur: number): void => {
    degrees.forEach((d, i) => notes.push({
      at: from + i * rng.range(0.05, 0.3), play: s.pad, f: hz(s.key, d + 7 * s.padOctave), dur, vel: s.padLevel * (i ? 0.6 : 0.75), pan: (i - 1) * 0.45,
    }));
  };

  const lead = { play: s.lead, octave: s.leadOctave, level: 0.9, pan: rng.range(-0.2, 0.05) };
  const answer = { play: s.answer, octave: s.answerOctave, level: 0.5, pan: rng.range(0.3, 0.6) };
  const shift = straight ? 0 : rng.pick([0, 0, 0, 2, -2, 3]);
  const thickness = rng.chance(0.5) ? 3 : 2;
  const home = [0, 4, 9].slice(0, thickness);
  const away = [-3, 4, 8].slice(0, thickness);
  const under = [-4, 2, 7].slice(0, thickness);
  let end = 0;

  switch (form) {
    case 'theme':
      end = sing(THEME, 0, { ...lead, shift });
      pad(home, 2 * beat, 3.5 * beat);
      pad(away, 8.2 * beat, 3 * beat);
      break;
    case 'pair': {
      const half = sing(THEME, 0, { ...lead, shift }) + 1.5 * beat;
      end = sing(ANSWER, half, rng.chance(0.5) ? { ...answer, level: 0.65 } : lead);
      pad(home, 2 * beat, 4 * beat);
      pad(under, half + 2 * beat, 5 * beat);
      break;
    }
    case 'canon':
      sing(THEME, 0, lead);
      end = sing(rng.chance(0.5) ? THEME : ANSWER, rng.pick([2, 3, 4]) * beat, answer);
      pad(home, 2 * beat, 6 * beat);
      break;
    case 'tail':
      end = sing(TAIL, 0, { ...lead, shift, stretch: rng.range(1.2, 1.6), level: 0.75 });
      pad(away, 6 * beat, 4 * beat);
      break;
    case 'question':
      end = sing([...HEAD, [6, 5]], 0, { ...(rng.chance(0.6) ? lead : answer), shift, level: 0.7 });
      break;
    case 'breath':
      pad(rng.pick([home, under, away]), 0, rng.range(5, 8) * beat);
      end = 8 * beat;
      break;
  }
  notes.sort((a, b) => a.at - b.at);
  return { notes, seconds: end };
}
