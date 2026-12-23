/**
 * One recipe per cue. Two rules hold throughout:
 * falling pitch with a closing filter means down, rising pitch with an opening filter means up;
 * every low hit carries a layer between 150 and 400 Hz, because a phone cannot play the rest.
 */
import type { TierId } from '../game/types';
import type { Desk } from './desk';
import { choir, felt, glass, type NoteShape } from './instruments';
import { clamp, lerp } from './maths';
import { quote, type Music } from './music';
import { Rank, type Patch, type Placement, type Pool } from './patch';
import { hz, MAJOR, near, RESOLVED, type Key } from './score';
import type { Cue, CueOptions } from './types';

/** How hard each tier lands. */
const WEIGHT: Record<TierId, number> = { miss: 0, obvious: 0.12, overfit: 0.25, likely: 0.32, uncommon: 0.5, rare: 0.7, strange: 0.88, longtail: 1 };

/** Seconds of nothing before LONGTAIL pays out. */
const WITHHELD = 1;

export class Effects {
  private lastType = 0;
  private lastTypePitch = 0;

  constructor(private readonly desk: Desk, private readonly pool: Pool, private readonly music: Music) {}

  play(cue: Cue, at: number, o: CueOptions): void {
    switch (cue) {
      case 'type': return this.type(at);
      case 'release': return this.release(at);
      case 'reject': return this.reject(at);
      case 'repeat': return this.repeat(at);
      case 'line': return this.line(at, o.step ?? 0);
      case 'land': return this.land(at, o.tier ?? 'likely');
      case 'overfit': return this.overfit(at);
      case 'longtail': return this.longtail(at);
      case 'miss': return this.miss(at);
      case 'plunge': return this.plunge(at);
      case 'preview': return this.preview(at);
      case 'tick': return this.tick(at);
      case 'ui': return this.ui(at);
      case 'surface': return this.surface(at);
      case 'found': return this.found(at);
    }
  }

  private make(at: number, build: (p: Patch) => void, o: Partial<Placement> = {}): void {
    this.pool.play({ bus: this.desk.fx, at, rank: Rank.Cue, ...o }, build);
  }

  private get key(): Key {
    return this.music.key;
  }

  /** A pitched drop, its phone-sized double and a burst of closing noise. `w` 0..1 is how heavy it is. */
  private thud(p: Patch, w: number, delay = 0): void {
    const low = lerp(92, 38, w);
    p.tone({ f: [[0, low * 2.3], [0.09 + 0.05 * w, low]], delay, a: 0.004, d: lerp(0.28, 1.7, w), gain: lerp(0.2, 0.5, w) });
    p.tone({ f: [[0, 390], [0.16 + 0.1 * w, lerp(190, 152, w)]], type: 'triangle', delay, a: 0.004, d: lerp(0.16, 0.6, w), gain: lerp(0.14, 0.3, w) });
    p.hiss({ f: [[0, lerp(900, 3200, w)], [0.12 + 0.5 * w, 160]], type: 'lowpass', delay, a: 0.003, d: lerp(0.12, 0.9, w), gain: lerp(0.3, 0.75, w) });
  }

  /** A fingertip on glass under water. Never the same twice in a row. */
  private type(at: number): void {
    if (at - this.lastType < 0.025) return;
    this.lastType = at;
    const { rng } = this.pool;
    let f = 0;
    do f = rng.range(560, 1050);
    while (Math.abs(f - this.lastTypePitch) < 60);
    this.lastTypePitch = f;
    this.make(at, (p) => {
      p.tone({ f: [[0, f], [0.03, f * rng.range(1.15, 1.45)]], a: 0.003, d: rng.range(0.04, 0.08), gain: rng.range(0.13, 0.2) });
      p.hiss({ f: rng.range(1900, 3400), q: 2.5, a: 0.002, d: rng.range(0.02, 0.035), gain: 0.45 });
    }, { pan: rng.range(-0.15, 0.15), wet: 0.12, rank: Rank.Texture });
  }

  /** The word comes apart: a breath, then its letters sinking away. */
  private release(at: number): void {
    const k = near(this.key, 520);
    this.make(at, (p) => {
      p.hiss({ f: [[0, 3800], [1.1, 260]], type: 'lowpass', a: 0.05, d: 1.3, gain: 0.3 });
      p.tone({ f: [[0, 420], [1, 105]], a: 0.02, d: 1.1, gain: 0.16 });
      for (let i = 0; i < 9; i++) {
        const f = hz(k, 11 - i + p.rng.pick([0, 0, 2]));
        p.tone({ f: [[0, f], [0.3, f * 0.94]], delay: 0.04 + i * i * 0.012, a: 0.004, d: 0.35, gain: 0.07 * 0.88 ** i });
      }
    }, { wet: 0.4 });
  }

  /** "I don't know that one": two dull knocks, the second lower. No punishment in it. */
  private reject(at: number): void {
    this.make(at, (p) => {
      [[0, 247], [0.13, 196]].forEach(([delay, f]) => {
        p.tone({ f: [[0, f! * 1.12], [0.05, f!]], type: 'triangle', delay: delay!, a: 0.005, d: 0.2, gain: 0.26 });
        p.tone({ f: f! / 2, delay: delay!, a: 0.005, d: 0.16, gain: 0.16 });
        p.hiss({ f: 700, type: 'lowpass', delay: delay!, a: 0.002, d: 0.05, gain: 0.3 });
      });
    }, { wet: 0.12 });
  }

  /** You said that already: the same note, and the same note again, smaller. */
  private repeat(at: number): void {
    const f = hz(near(this.key, 440), 4);
    this.make(at, (p) => {
      for (const [delay, g] of [[0, 1], [0.16, 0.8], [0.32, 0.32]] as const) {
        p.tone({ f, type: 'triangle', delay, a: 0.004, d: 0.16, gain: 0.3 * g });
        p.hiss({ f: 1600, delay, a: 0.002, d: 0.03, gain: 0.28 * g });
      }
    }, { wet: 0.15 });
  }

  /** A tier line goes by. Seven steps climb the scale; the last is the 7th, which leans on a tonic that never comes. */
  private line(at: number, step: number): void {
    const s = clamp(Math.round(step), 0, 6);
    const f = hz(near(this.key, 300), s);
    this.make(at, (p) => {
      const lp = p.filter('lowpass', lerp(1500, 6500, s / 6), 0.4);
      const last = s === 6;
      glass(p, { f, dur: last ? 2.2 : 0.2 + s * 0.08, vel: last ? 0.72 : lerp(0.62, 0.95, s / 6) });
      p.tone({ f, type: 'triangle', a: 0.004, d: last ? 1.6 : 0.4, gain: last ? 0.09 : 0.13, into: lp });
      if (last) p.tone({ f: f * 1.006, a: 0.2, d: 2.6, gain: 0.07 });
      p.hiss({ f: [[0, 500 + s * 260], [0.16, 260 + s * 120]], q: 1.2, a: 0.01, d: 0.2, gain: 0.16 });
    }, { wet: lerp(0.2, 0.5, s / 6) });
  }

  private land(at: number, tier: TierId): void {
    if (tier === 'longtail') return this.longtail(at);
    if (tier === 'overfit') return this.overfit(at);
    if (tier === 'miss') return this.miss(at);
    const w = WEIGHT[tier];
    this.desk.duck(at, lerp(0.6, 0.15, w), 0.15 + 0.6 * w, 0.4 + 0.7 * w);
    this.music.yield(at + 2 + 4 * w);
    this.make(at, (p) => this.thud(p, w), { wet: lerp(0.08, 0.5, w) });
    // The deeper it lands, the wider the chord opens.
    const chord = [0, 4, 8, 9, 13, 15].slice(0, 1 + Math.round(w * 5));
    const k = near(this.key, lerp(200, 130, w));
    this.make(at + 0.05, (p) => {
      chord.forEach((degree, i) => {
        const note: NoteShape = { f: hz(k, degree), dur: lerp(0.3, 3, w), vel: lerp(0.45, 0.72, w) * 0.93 ** i, delay: i * lerp(0.02, 0.085, w) };
        (i > 2 ? glass : felt)(p, note);
      });
    }, { wet: lerp(0.15, 0.6, w) });
  }

  /** Clever for a quarter of a second. Then the air goes out, twice, the second time with a flutter. */
  private overfit(at: number): void {
    this.desk.duck(at, 0.2, 1.4, 0.6);
    this.music.yield(at + 3.5);
    this.make(at, (p) => {
      const sag = (delay: number, from: number, to: number, length: number, gain: number, flutter: number): void => {
        const lp = p.filter('lowpass', 900, 3);
        lp.frequency.setValueAtTime(700, p.at + delay);
        lp.frequency.exponentialRampToValueAtTime(2400, p.at + delay + 0.09);
        lp.frequency.exponentialRampToValueAtTime(330, p.at + delay + length);
        // A major third played a quarter-tone sour.
        for (const [ratio, detune] of [[1, 0], [1.26, -48]] as const) {
          const f = from * ratio;
          const drop = to * ratio;
          const osc = p.tone({
            f: [[0, f], [length * 0.3, f * 0.985], [length, drop]],
            type: 'sawtooth', detune, delay, a: 0.02, hold: length * 0.45, d: length * 0.7, gain, into: lp,
          });
          p.modulate(osc, { f: [[0, 5], [length, flutter]], delay, a: length * 0.4, hold: length * 0.4, d: 0.4, gain: f * 0.035 });
        }
      };
      glass(p, { f: 784, dur: 0.1, vel: 0.5 });
      sag(0, 392, 330, 0.36, 0.14, 7);
      sag(0.46, 311, 104, 1.15, 0.16, 15);
      p.hiss({ f: [[0, 1500], [1, 260]], q: 1.4, delay: 0.5, a: 0.08, d: 1.1, gain: 0.16 });
      this.thud(p, 0.15, 1.55);
    }, { wet: 0.16 });
  }

  /** Nothing, for a full second. Then all of it, and the theme finally goes home. */
  private longtail(at: number): void {
    const pay = at + WITHHELD;
    this.desk.hush(at, WITHHELD, 2.4);
    this.music.yield(pay + 9);
    const k = near(this.key, 260);
    this.make(pay, (p) => {
      this.thud(p, 1);
      p.tone({ f: [[0, 58], [2.4, 32]], delay: 0.02, a: 0.02, d: 3.2, gain: 0.3 });
    }, { wet: 0.7 });
    this.make(pay, (p) => {
      quote((delay, f, dur, i) => {
        glass(p, { f: f * 2, dur, vel: 0.62 + 0.05 * i, delay });
        felt(p, { f, dur, vel: 0.8, delay });
      }, RESOLVED, k, 0.36, 0.12);
    }, { wet: 0.6 });
    // Opens as the theme arrives, in the major whatever the zone was.
    const bright = { ...k, scale: MAJOR };
    this.make(pay + 1.7, (p) => {
      choir(p, { notes: [0, 4, 9, 11].map((d) => hz(bright, d - 7)), from: 'oo', to: 'ah', a: 0.7, hold: 1.6, d: 3, gain: 0.5 });
      [0, 4, 7, 9, 11, 14].forEach((d, i) => glass(p, { f: hz(bright, d + 7), dur: 1.5, vel: 0.34, delay: 0.25 + i * 0.11 }));
    }, { wet: 0.8 });
  }

  /** Nothing landed. It slides off the edge and is not heard to hit anything. */
  private miss(at: number): void {
    this.desk.duck(at, 0.12, 1.4, 1.2);
    this.music.yield(at + 5);
    this.make(at, (p) => {
      p.tone({ f: [[0, 330], [1.1, 82]], type: 'triangle', a: 0.012, hold: 0.1, d: 1.2, gain: 0.26 });
      p.tone({ f: [[0, 349], [1.1, 78]], a: 0.012, hold: 0.1, d: 1.2, gain: 0.2 });
      p.hiss({ f: [[0, 1200], [0.9, 150]], type: 'lowpass', a: 0.02, d: 1, gain: 0.28 });
    }, { wet: 0.7 });
  }

  /** Head first. */
  private plunge(at: number): void {
    this.desk.duck(at, 0.35, 0.9, 0.9);
    this.music.yield(at + 2.5);
    this.make(at, (p) => {
      p.hiss({ f: [[0, 7000], [0.25, 3600], [1.9, 170]], type: 'lowpass', a: 0.02, hold: 0.15, d: 2, gain: 0.55 });
      p.tone({ f: [[0, 300], [1.4, 44]], a: 0.02, d: 1.9, gain: 0.36 });
      p.tone({ f: [[0, 600], [1.6, 158]], type: 'triangle', a: 0.03, d: 1.7, gain: 0.16 });
      for (let i = 0; i < 7; i++) {
        const f = p.rng.range(500, 1100) * 0.93 ** i;
        p.tone({ f: [[0, f], [0.06, f * 1.7]], delay: 0.3 + i * 0.13 + p.rng.range(0, 0.08), a: 0.006, d: 0.09, gain: 0.06 });
      }
    }, { wet: 0.4 });
  }

  /** The prompt appears: a small open question. */
  private preview(at: number): void {
    const k = near(this.key, 260);
    this.make(at, (p) => {
      felt(p, { f: hz(k, 0), dur: 0.5, vel: 0.62 });
      felt(p, { f: hz(k, 4), dur: 1, vel: 0.66, delay: 0.2 });
      glass(p, { f: hz(k, 8), dur: 1.2, vel: 0.4, delay: 0.42 });
    }, { wet: 0.45 });
  }

  private tick(at: number): void {
    const f = hz(near(this.key, 700), 0);
    this.make(at, (p) => {
      p.tone({ f: [[0, f * 1.3], [0.015, f]], type: 'triangle', a: 0.002, d: 0.08, gain: 0.32 });
      p.hiss({ f: 2400, q: 1.5, a: 0.002, d: 0.025, gain: 0.5 });
    }, { wet: 0.12 });
  }

  private ui(at: number): void {
    const f = hz(near(this.key, 520), 4);
    this.make(at, (p) => {
      p.tone({ f: [[0, f * 0.94], [0.04, f]], a: 0.005, d: 0.16, gain: 0.22 });
      p.hiss({ f: 1800, q: 1.5, a: 0.002, d: 0.03, gain: 0.22 });
    }, { wet: 0.15 });
  }

  /** Up, faster and faster, through the skin of the water and into D major. */
  private surface(at: number): void {
    this.desk.duck(at, 0.2, 5, 2);
    this.music.yield(at + 11);
    const air: Key = { root: 62, scale: MAJOR };
    this.make(at, (p) => {
      p.hiss({ f: [[0, 260], [1.5, 6500]], type: 'lowpass', a: 1.4, d: 0.5, gain: 0.42 });
      p.tone({ f: [[0, 110], [1.5, 740]], a: 1.1, hold: 0.35, d: 0.3, gain: 0.15 });
      p.tone({ f: [[0, 165], [1.5, 1110]], type: 'triangle', a: 1.2, hold: 0.25, d: 0.3, gain: 0.07 });
      // The skin breaks, then drips.
      p.hiss({ f: 1500, type: 'highpass', delay: 1.5, a: 0.006, d: 1.3, gain: 0.34 });
      p.hiss({ f: [[0, 1400], [0.8, 420]], q: 0.7, delay: 1.5, a: 0.01, d: 1, gain: 0.45 });
      for (let i = 0; i < 5; i++) {
        const f = p.rng.range(900, 1900);
        p.tone({ f: [[0, f], [0.03, f * 1.3]], delay: 2.1 + i * p.rng.range(0.2, 0.34), a: 0.003, d: 0.08, gain: 0.05 });
      }
    }, { wet: 0.35 });
    this.make(at + 1.9, (p) => {
      quote((delay, f, dur, i) => {
        felt(p, { f, dur, vel: 0.7 + 0.04 * i, delay });
        if (i > 2) glass(p, { f: f * 2, dur, vel: 0.22, delay });
      }, RESOLVED, air, 0.62, 0);
      [-14, -10, -5].forEach((d, i) => felt(p, { f: hz(air, d), dur: 4, vel: 0.5, delay: 1.55 + i * 0.1 }));
    }, { wet: 0.55 });
  }

  /** Something has found you. Slow, close, and in no hurry: the theme resolves, but in the minor of the place. */
  private found(at: number): void {
    this.desk.duck(at, 0.1, 6.5, 2);
    this.music.yield(at + 12);
    const k = near(this.key, 180);
    this.make(at, (p) => {
      p.tone({ f: hz(k, -7), a: 2.4, hold: 2, d: 4, gain: 0.12 });
      p.tone({ f: hz(k, 0), type: 'triangle', a: 2.8, hold: 1.6, d: 4, gain: 0.08 });
      p.tone({ f: hz(k, 0) * 1.008, type: 'triangle', a: 3.2, hold: 1.2, d: 4, gain: 0.07 });
      p.hiss({ f: [[0, 220], [3, 900], [7, 200]], q: 1, a: 2.8, hold: 0.6, d: 4, gain: 0.3 });
    }, { wet: 0.6 });
    this.make(at + 1.6, (p) => quote((delay, f, dur, i) => {
      felt(p, { f, dur, vel: 0.6 + 0.05 * i, delay });
      if (i === 4) glass(p, { f: f * 2, dur, vel: 0.35, delay: delay + 0.1 });
    }, RESOLVED, k, 0.86, 0), { wet: 0.7 });
  }
}
