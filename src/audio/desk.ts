/**
 * The mixing desk.
 *
 *   ambience, calls -> world lowpass (closes with depth) --+
 *   music ----------> music lowpass ------------------------+-> highpass -> compressor -> limiter -> soft clip -> level
 *   effects -----------------------------------------------+
 *   every bus also has a wet input -> hall + deep hall ----+
 */
import { along, alongHz, clamp, lerp, type Rng } from './maths';
import { makeRooms } from './space';
import type { Mix } from './types';

export interface Bus {
  dry: GainNode;
  wet: GainNode;
}

/** Lets a filter recompute its coefficients once per block instead of once per sample. Firefox has no such switch. */
export function cheap(filter: BiquadFilterNode): BiquadFilterNode {
  if (filter.frequency.automationRate) filter.frequency.automationRate = 'k-rate';
  return filter;
}

/**
 * Pins a node to stereo. Without this the filters and reverbs behind it switch between one and two channels
 * as sounds come and go, and each switch resets them with a click.
 */
export function stereo<T extends AudioNode>(node: T): T {
  node.channelCount = 2;
  node.channelCountMode = 'explicit';
  return node;
}

/** An AudioParam that follows a slow target and ignores changes too small to hear. */
export class Dial {
  private last = NaN;
  constructor(private readonly ctx: BaseAudioContext, private readonly param: AudioParam, private readonly tau = 0.25, start?: number) {
    if (start !== undefined) param.value = start;
  }
  to(value: number): void {
    if (Math.abs(value - this.last) <= Math.abs(this.last) * 0.01) return;
    this.last = value;
    this.param.setTargetAtTime(value, this.ctx.currentTime, this.tau);
  }
}

const SOFT_CLIP_SPAN = 2;
/** Low enough that a landing is always the loudest thing in the room. */
const MUSIC_LEVEL = 0.55;

/** Straight up to 0.7, then bends and never passes 0.92. */
function softClip(): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(4097);
  for (let i = 0; i < curve.length; i++) {
    const x = ((i / (curve.length - 1)) * 2 - 1) * SOFT_CLIP_SPAN;
    const over = Math.abs(x) - 0.7;
    curve[i] = over <= 0 ? x : Math.sign(x) * (0.7 + 0.22 * Math.tanh(over / 0.22));
  }
  return curve;
}

export class Desk {
  readonly music: Bus;
  readonly ambience: Bus;
  readonly calls: Bus;
  readonly fx: Bus;
  private readonly wetReturn: GainNode;
  private readonly level: GainNode;
  private readonly dials: Record<'world' | 'music' | 'musicGain' | 'hall' | 'deep' | 'tail', Dial>;

  constructor(private readonly ctx: BaseAudioContext, rng: Rng) {
    const gain = (value: number, ...to: AudioNode[]): GainNode => {
      const node = ctx.createGain();
      node.gain.value = value;
      for (const t of to) node.connect(t);
      return node;
    };
    const lowpass = (hz: number, to: AudioNode): BiquadFilterNode => {
      const node = cheap(ctx.createBiquadFilter());
      node.type = 'lowpass';
      node.frequency.value = hz;
      node.Q.value = 0.5;
      node.connect(to);
      return node;
    };

    // Master chain, last to first.
    this.level = gain(0, ctx.destination);
    const clip = ctx.createWaveShaper();
    clip.curve = softClip();
    clip.connect(this.level);
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -5;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.14;
    limiter.connect(gain(0.8 / SOFT_CLIP_SPAN, clip)); // undoes the limiter's built-in make-up gain
    const glue = ctx.createDynamicsCompressor();
    glue.threshold.value = -20;
    glue.knee.value = 14;
    glue.ratio.value = 1.8;
    glue.attack.value = 0.025;
    glue.release.value = 0.4;
    glue.connect(limiter);
    const rumble = ctx.createBiquadFilter();
    rumble.type = 'highpass';
    rumble.frequency.value = 26;
    rumble.connect(gain(0.45, glue));

    const rooms = makeRooms(ctx, rng);
    this.wetReturn = gain(1, rumble);
    const tail = lowpass(6000, this.wetReturn);
    const hall = gain(0.5, tail);
    const deep = gain(0, tail);
    rooms.hall.connect(hall);
    rooms.deep.connect(deep);

    const world = lowpass(9000, rumble);
    const musicGain = gain(MUSIC_LEVEL, rumble);
    const musicLp = lowpass(9000, musicGain);
    const bus = (dry: AudioNode): Bus => ({ dry: stereo(gain(1, dry)), wet: stereo(gain(1, rooms.hall, rooms.deep)) });
    this.ambience = bus(world);
    this.calls = bus(world);
    this.music = { dry: stereo(gain(1, musicLp)), wet: stereo(gain(1, gain(MUSIC_LEVEL, rooms.hall, rooms.deep))) };
    this.fx = bus(rumble);

    this.dials = {
      world: new Dial(ctx, world.frequency, 0.4),
      music: new Dial(ctx, musicLp.frequency, 0.4),
      musicGain: new Dial(ctx, musicGain.gain, 0.5),
      hall: new Dial(ctx, hall.gain, 0.6),
      deep: new Dial(ctx, deep.gain, 0.6),
      tail: new Dial(ctx, tail.frequency, 0.6),
    };
  }

  update(mix: Mix): void {
    const lit = lerp(0.45, 1, clamp(mix.light));
    this.dials.world.to(alongHz([11000, 6500, 3400, 3000, 1500], mix.zone) * lit);
    this.dials.music.to(alongHz([9000, 7500, 4600, 6500, 2600], mix.zone) * lit);
    this.dials.musicGain.to(MUSIC_LEVEL * lerp(0.5, 1, clamp(mix.light)));
    this.dials.hall.to(along([0.5, 0.5, 0.42, 0.25, 0.22], mix.zone));
    this.dials.deep.to(along([0.12, 0.16, 0.34, 0.55, 0.6], mix.zone));
    this.dials.tail.to(alongHz([6500, 5500, 3600, 4200, 2200], mix.zone));
  }

  /** Output level. The ramp keeps mute, pause and volume free of clicks. */
  setLevel(value: number, tau = 0.03): void {
    const t = this.ctx.currentTime;
    this.level.gain.cancelScheduledValues(t);
    this.level.gain.setTargetAtTime(value, t, tau);
  }

  /** Pulls the music down under an impact, the world a little less. */
  duck(at: number, depth: number, hold: number, release: number): void {
    for (const p of [this.music.dry.gain, this.music.wet.gain]) dip(p, at, depth, 0.02, hold, release);
    for (const p of [this.ambience.dry.gain, this.calls.dry.gain]) dip(p, at, lerp(depth, 1, 0.5), 0.03, hold, release);
  }

  /** Takes everything away, reverb tails included, then lets it back. */
  hush(at: number, seconds: number, release: number): void {
    const { music, ambience, calls, fx } = this;
    for (const b of [music, ambience, calls]) for (const n of [b.dry, b.wet]) dip(n.gain, at, 0, 0.05, seconds, release);
    dip(fx.dry.gain, at, 0, 0.05, seconds - 0.05, 0.02);
    dip(this.wetReturn.gain, at, 0, 0.07, seconds - 0.05, 0.03);
  }
}

function dip(p: AudioParam, at: number, to: number, attack: number, hold: number, release: number): void {
  p.cancelScheduledValues(at);
  p.setTargetAtTime(to, at, attack);
  p.setTargetAtTime(1, at + hold, release);
}
