/** The last 25 seconds of a thought: a pulse that quickens, a sour interval that swells, then a heart. */
import { cheap, Dial, type Desk } from './desk';
import { clamp, lerp, smooth } from './maths';
import { Rank, type Pool } from './patch';
import { hz, near, type Key } from './score';

const LOOKAHEAD = 0.35;

export class Tension {
  private nextPulse = 0;
  private nextBeat = 0;
  private count = 0;
  private readonly drone: { osc: OscillatorNode; pitch: Dial }[];
  private readonly level: Dial;
  private readonly open: Dial;

  constructor(ctx: BaseAudioContext, private readonly desk: Desk, private readonly pool: Pool) {
    const amp = ctx.createGain();
    amp.connect(desk.music.dry);
    amp.connect(desk.music.wet);
    const lp = cheap(ctx.createBiquadFilter());
    lp.type = 'lowpass';
    lp.Q.value = 1.5;
    lp.connect(amp);
    this.level = new Dial(ctx, amp.gain, 0.5, 0);
    this.open = new Dial(ctx, lp.frequency, 0.5, 300);
    this.drone = [0, 1].map(() => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.connect(lp);
      osc.start();
      return { osc, pitch: new Dial(ctx, osc.frequency, 0.05, 220) };
    });
  }

  update(now: number, amount: number, key: Key): void {
    const t = clamp(amount);
    const tonic = hz(near(key, 150), 0);
    // A minor second that closes in on the tonic without ever arriving.
    this.drone[0]!.pitch.to(tonic);
    this.drone[1]!.pitch.to(tonic * 2 ** (lerp(1.5, 0.75, t) / 12));
    this.level.to(0.055 * smooth(0.2, 1, t) + 1e-5);
    this.open.to(lerp(260, 1500, t * t));

    if (t < 0.1) {
      this.nextPulse = this.nextBeat = 0;
      this.count = 0;
      return;
    }
    if (this.nextPulse < now) this.nextPulse = now + 0.05;
    while (this.nextPulse < now + LOOKAHEAD) {
      this.pulse(this.nextPulse, t, tonic);
      this.nextPulse += lerp(1.25, 0.42, t ** 1.3);
    }
    if (t < 0.7) return;
    if (this.nextBeat < now) this.nextBeat = now + 0.05;
    while (this.nextBeat < now + LOOKAHEAD) {
      this.heart(this.nextBeat, smooth(0.65, 0.95, t));
      this.nextBeat += lerp(0.95, 0.54, smooth(0.7, 1, t));
    }
  }

  dispose(): void {
    for (const { osc } of this.drone) osc.stop();
  }

  /** A muted string. Every fourth one leans on the flat second, more of them as time runs out. */
  private pulse(at: number, t: number, tonic: number): void {
    const n = this.count++;
    const sour = n % 4 === 3 || (t > 0.6 && n % 4 === 1);
    const f = tonic * (sour ? 2 ** (1 / 12) : 1) * (n % 8 === 4 ? 1.5 : 1);
    const vel = lerp(0.1, 0.26, t) * (n % 2 ? 0.7 : 1);
    this.pool.play({ bus: this.desk.music, at, pan: n % 2 ? 0.25 : -0.25, wet: 0.25, rank: Rank.Music }, (p) => {
      const lp = p.filter('lowpass', lerp(500, 1600, t), 1);
      p.tone({ f, type: 'triangle', a: 0.006, d: lerp(0.5, 0.28, t), gain: vel, into: lp });
      p.tone({ f: f / 2, a: 0.006, d: 0.4, gain: vel * 0.8, into: lp });
      p.hiss({ f: 1100, a: 0.002, d: 0.05, gain: vel * 0.5, into: lp });
    });
  }

  /** Two thumps. The knock at 170 Hz is the part a phone can play. */
  private heart(at: number, strength: number): void {
    this.pool.play({ bus: this.desk.fx, at, wet: 0.1, rank: Rank.Call }, (p) => {
      for (const [delay, g] of [[0, 1], [0.21, 0.65]] as const) {
        p.tone({ f: [[0, 74], [0.08, 46]], delay, a: 0.006, d: 0.3, gain: 0.34 * g * strength });
        p.tone({ f: [[0, 205], [0.06, 140]], delay, a: 0.005, d: 0.13, gain: 0.15 * g * strength });
        p.hiss({ f: 320, type: 'lowpass', delay, a: 0.004, d: 0.07, gain: 0.3 * g * strength });
      }
    });
  }
}
