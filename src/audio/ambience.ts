/** Where you are: five beds that cross-fade with depth, the rush of falling, and things that happen far off. */
import { cheap, Dial, type Desk } from './desk';
import { along, alongHz, clamp, lerp, smooth, type Rng } from './maths';
import { Rank, type Placement, type Pool } from './patch';
import { hz, near, type Key } from './score';
import type { NoiseSet } from './space';
import type { Mix } from './types';

interface Bed {
  level: Dial;
  tone: Dial;
}

/** Something that happens now and then, at random but never in a cluster. */
interface Happening {
  /** Mean seconds between two of them. */
  gap: number;
  /** How present it is in a zone, 0..1. */
  weight(zone: number): number;
  play(at: number, zone: number, key: Key): void;
  next: number;
}

export class Ambience {
  private readonly sources: AudioScheduledSourceNode[] = [];
  private readonly beds: Record<'swell' | 'spray' | 'pressure' | 'hull' | 'dust' | 'core' | 'rush', Bed>;
  private readonly happenings: Happening[];

  constructor(ctx: BaseAudioContext, private readonly desk: Desk, private readonly pool: Pool, private readonly rng: Rng, noise: NoiseSet) {
    const loop = (buffer: AudioBuffer): AudioNode => {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.start();
      this.sources.push(src);
      return src;
    };
    const saw = (f: number): AudioNode => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = f;
      osc.start();
      this.sources.push(osc);
      return osc;
    };
    const bed = (type: BiquadFilterType, f: number, q: number, ...from: AudioNode[]): Bed => {
      const filter = cheap(ctx.createBiquadFilter());
      filter.type = type;
      filter.Q.value = q;
      const amp = ctx.createGain();
      for (const s of from) s.connect(filter);
      filter.connect(amp);
      amp.connect(desk.ambience.dry);
      return { level: new Dial(ctx, amp.gain, 0.3, 0), tone: new Dial(ctx, filter.frequency, 0.3, f) };
    };
    const pink = loop(noise.pink);
    const brown = loop(noise.brown);
    this.beds = {
      swell: bed('bandpass', 420, 0.5, pink),
      spray: bed('highpass', 2600, 0.5, pink),
      pressure: bed('lowpass', 200, 0.5, brown),
      hull: bed('bandpass', 330, 1.1, brown),
      dust: bed('bandpass', 2400, 2.5, pink),
      // Two saws a third of a hertz apart: a sub that breathes, with overtones a phone can still play.
      core: bed('lowpass', 260, 0.8, saw(36.7), saw(37.03)),
      rush: bed('bandpass', 500, 0.6, pink),
    };
    this.happenings = [
      { gap: 5, weight: (z) => 1 - smooth(0.6, 1.8, z), play: (at) => this.bubbles(at), next: 2 },
      { gap: 15, weight: (z) => smooth(0.8, 2, z) * (1 - 0.6 * smooth(2.4, 3, z)), play: (at, z) => this.groan(at, z), next: 6 },
      { gap: 1.1, weight: (z) => smooth(2.4, 3, z) * (1 - smooth(3.3, 3.9, z)), play: (at, _z, key) => this.star(at, key), next: 1 },
      { gap: 11, weight: (z) => smooth(3.3, 4, z), play: (at) => this.iron(at), next: 3 },
    ];
  }

  update(now: number, mix: Mix, key: Key): void {
    const z = mix.zone;
    const calm = lerp(0.55, 1, clamp(mix.light)) * lerp(1, 0.7, clamp(mix.tension));
    // Slow waves that never line up.
    const wave = 0.5 + 0.3 * Math.sin(now * 0.61) + 0.2 * Math.sin(now * 0.37 + 1.3);
    const breath = 0.5 + 0.35 * Math.sin(now * 0.146) + 0.15 * Math.sin(now * 0.089 + 4);
    const { swell, spray, pressure, hull, dust, core, rush } = this.beds;

    swell.level.to(calm * along([0.3, 0.13, 0.02, 0, 0], z) * lerp(0.45, 1.2, wave) + 1e-6);
    swell.tone.to(lerp(300, 620, wave));
    spray.level.to(calm * along([0.07, 0.008, 0, 0, 0], z) * wave * wave + 1e-6);
    pressure.level.to(calm * along([0.05, 0.16, 0.26, 0.11, 0.16], z) * lerp(0.7, 1.2, breath) + 1e-6);
    pressure.tone.to(alongHz([240, 220, 170, 150, 130], z));
    hull.level.to(calm * along([0, 0.15, 0.3, 0.09, 0.3], z) * lerp(0.6, 1.3, breath) + 1e-6);
    hull.tone.to(lerp(250, 400, wave));
    dust.level.to(calm * along([0, 0, 0.004, 0.06, 0], z) * lerp(0.3, 1.2, breath) + 1e-6);
    core.level.to(calm * along([0, 0, 0, 0.012, 0.045], z) * lerp(0.6, 1.2, breath) + 1e-6);
    core.tone.to(lerp(170, 420, breath));
    const speed = clamp(mix.fall);
    rush.level.to(0.32 * speed * speed + 1e-6);
    rush.tone.to(lerp(260, 1100, speed) * along([1.2, 1.1, 0.9, 1, 0.6], z));

    for (const h of this.happenings) {
      const w = h.weight(z) * calm;
      if (now < h.next) continue;
      if (w > 0.15) h.play(now + 0.05, z, key);
      h.next = now + (h.gap * (0.35 + 1.3 * this.rng.next())) / Math.max(w, 0.3);
    }
  }

  dispose(): void {
    for (const s of this.sources) s.stop();
  }

  private place(at: number, wet: number, gain: number, bus = this.desk.ambience): Placement {
    return { bus, at, gain, wet, pan: this.rng.range(-0.8, 0.8), rank: Rank.Texture };
  }

  private bubbles(at: number): void {
    const { rng } = this;
    this.pool.play(this.place(at, 0.3, 0.6), (p) => {
      let delay = 0;
      const count = 2 + Math.floor(rng.next() * 4);
      for (let i = 0; i < count; i++) {
        const f = rng.range(380, 900);
        p.tone({ f: [[0, f], [0.07, f * rng.range(1.5, 2.1)]], delay, a: 0.008, d: 0.1, gain: rng.range(0.03, 0.08) });
        delay += rng.range(0.05, 0.22);
      }
    });
  }

  /** Something large takes the weight. A stick-slip creak through the resonances of a big hollow thing. */
  private groan(at: number, zone: number): void {
    const { rng } = this;
    const f = rng.range(46, 70);
    const length = rng.range(1.8, 3.6);
    this.pool.play(this.place(at, 0.9, lerp(0.25, 0.4, smooth(1, 2, zone))), (p) => {
      const throat = p.gain(1);
      for (const [hzs, q, g] of [[190, 9, 1], [410, 12, 0.8], [870, 14, 0.35]] as const) throat.connect(p.filter('bandpass', hzs * rng.range(0.9, 1.1), q, p.gain(g * 2.4, p.out)));
      p.tone({ f: [[0, f], [length * 0.4, f * rng.range(1.1, 1.5)], [length, f * 0.7]], type: 'sawtooth', a: length * 0.4, hold: length * 0.2, d: length * 0.6, gain: 0.3, into: throat });
      p.hiss({ f: 300, a: length * 0.4, d: length * 0.6, gain: 0.25, into: throat });
    });
  }

  /** One star: a high note from the current key. Goes through the music bus so that depth does not swallow it. */
  private star(at: number, key: Key): void {
    const { rng } = this;
    const f = hz(near(key, 1100), rng.pick([0, 1, 4, 4, 6, 7, 8, 11]));
    this.pool.play(this.place(at, 0.9, rng.range(0.25, 1), this.desk.music), (p) => {
      p.tone({ f, a: rng.range(0.004, 0.12), d: rng.range(0.7, 2.4), gain: 0.042 });
      p.tone({ f: f * 1.004, a: 0.05, d: 1.4, gain: 0.02 });
    });
  }

  /** A struck beam, several rooms away. */
  private iron(at: number): void {
    const { rng } = this;
    const f = rng.range(92, 150);
    this.pool.play(this.place(at, 1, rng.range(0.4, 0.9)), (p) => {
      for (const [ratio, g, d] of [[1, 1, 4], [2.32, 0.7, 3], [4.25, 0.5, 1.8], [6.63, 0.3, 1.1], [9.38, 0.16, 0.6]] as const) {
        p.tone({ f: f * ratio, a: 0.006, d: d * rng.range(0.8, 1.2), gain: 0.08 * g });
      }
      p.hiss({ f: 700, a: 0.003, d: 0.12, gain: 0.2 });
    });
  }
}
