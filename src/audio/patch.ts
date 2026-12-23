/** One sound: a handful of nodes that are built together, stop together and are thrown away together. */
import { cheap, stereo, type Bus } from './desk';
import type { Rng } from './maths';
import type { NoiseSet } from './space';

/** [seconds from the start of the sound, value] pairs. The first one sets the starting value. */
export type Path = readonly (readonly [number, number])[];

/** `d` is the time to fall by 60 dB. */
export interface Envelope {
  delay?: number;
  a?: number;
  hold?: number;
  d: number;
  gain: number;
}

export interface Tone extends Envelope {
  f: number | Path;
  type?: OscillatorType;
  detune?: number;
  into?: AudioNode | AudioParam;
}

export interface Hiss extends Envelope {
  f: number | Path;
  q?: number;
  type?: BiquadFilterType;
  into?: AudioNode;
}

export interface Placement {
  bus: Bus;
  at: number;
  gain?: number;
  /** -1 left to 1 right. */
  pan?: number;
  /** Reverb send. */
  wet?: number;
  /** Lowpass over the whole sound, for distance. */
  muffle?: number;
  /** When the pool is full, lower ranks make room first. */
  rank: Rank;
}

export enum Rank { Texture, Music, Call, Cue }

export function follow(param: AudioParam, at: number, path: number | Path): void {
  if (typeof path === 'number') {
    param.setValueAtTime(path, at);
    return;
  }
  path.forEach(([t, v], i) => (i ? param.exponentialRampToValueAtTime(v, at + t) : param.setValueAtTime(v, at + t)));
}

export class Patch {
  private readonly nodes: AudioNode[] = [];
  private readonly sources: { node: AudioScheduledSourceNode; end: number }[] = [];
  readonly at: number;
  readonly rank: Rank;
  readonly out: GainNode;

  constructor(readonly ctx: BaseAudioContext, private readonly noise: NoiseSet, readonly rng: Rng, where: Placement) {
    this.at = where.at;
    this.rank = where.rank;
    this.out = this.gain(where.gain ?? 1);
    let last: AudioNode = this.out;
    if (where.muffle) {
      stereo(this.out);
      last = this.keep(ctx.createBiquadFilter());
      (last as BiquadFilterNode).frequency.value = where.muffle;
      (last as BiquadFilterNode).Q.value = 0.3;
      this.out.connect(last);
    }
    if (where.pan && typeof ctx.createStereoPanner === 'function') {
      const pan = this.keep(ctx.createStereoPanner());
      pan.pan.value = where.pan;
      last.connect(pan);
      last = pan;
    }
    last.connect(where.bus.dry);
    if (where.wet) last.connect(this.gain(where.wet, where.bus.wet));
  }

  get size(): number {
    return this.sources.length;
  }

  gain(value: number, into?: AudioNode | AudioParam): GainNode {
    const node = this.keep(this.ctx.createGain());
    node.gain.value = value;
    if (into instanceof AudioParam) node.connect(into);
    else if (into) node.connect(into);
    return node;
  }

  filter(type: BiquadFilterType, f: number | Path, q = 0.7, into: AudioNode = this.out): BiquadFilterNode {
    const node = this.keep(cheap(this.ctx.createBiquadFilter()));
    node.type = type;
    node.Q.value = q;
    node.frequency.value = typeof f === 'number' ? f : f[0]![1];
    if (typeof f !== 'number') follow(node.frequency, this.at, f);
    node.connect(into);
    return node;
  }

  /** An oscillator under its own envelope. */
  tone(o: Tone): OscillatorNode {
    const osc = this.ctx.createOscillator();
    osc.type = o.type ?? 'sine';
    if (o.detune) osc.detune.value = o.detune;
    follow(osc.frequency, this.at + (o.delay ?? 0), o.f);
    this.run(osc, this.shape(o, o.into), o);
    return osc;
  }

  /** Frequency modulation of `carrier`. `gain` is the deviation in Hz. */
  modulate(carrier: OscillatorNode, o: Tone): void {
    this.tone({ ...o, into: carrier.frequency });
  }

  /** Tremolo: `gain` is how far the level of `amp` swings either way. */
  modulateGain(amp: GainNode, o: Tone): void {
    this.tone({ ...o, into: amp.gain });
  }

  /** Filtered noise under its own envelope. */
  hiss(o: Hiss): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise.white;
    src.loop = true;
    const filter = this.keep(cheap(this.ctx.createBiquadFilter()));
    filter.type = o.type ?? 'bandpass';
    filter.Q.value = o.q ?? 0.8;
    follow(filter.frequency, this.at + (o.delay ?? 0), o.f);
    filter.connect(this.shape(o, o.into));
    this.run(src, filter, o);
  }

  /** Stops everything early with a short fade. */
  cut(): void {
    const now = this.ctx.currentTime;
    this.out.gain.setTargetAtTime(0, now, 0.012);
    for (const s of this.sources) if (s.end > now + 0.09) s.node.stop(now + 0.09);
  }

  /** Calls back once the last source has ended, after disconnecting every node. */
  whenDone(done: () => void): void {
    let left = this.sources.length;
    const finish = (): void => {
      for (const n of this.nodes) n.disconnect();
      done();
    };
    if (!left) return finish();
    for (const { node } of this.sources) {
      node.onended = () => {
        if (--left === 0) finish();
      };
    }
  }

  /** Adopts a node, so that it is disconnected with the rest. */
  keep<T extends AudioNode>(node: T): T {
    this.nodes.push(node);
    return node;
  }

  private shape(o: Envelope, into: AudioNode | AudioParam = this.out): GainNode {
    const amp = this.gain(0, into);
    const t0 = this.at + (o.delay ?? 0);
    const t1 = t0 + (o.a ?? 0.005);
    const t2 = t1 + (o.hold ?? 0);
    const g = amp.gain;
    g.setValueAtTime(0, t0);
    g.linearRampToValueAtTime(o.gain, t1);
    if (o.hold) g.setValueAtTime(o.gain, t2);
    g.exponentialRampToValueAtTime(o.gain * 1e-3, t2 + o.d);
    g.linearRampToValueAtTime(0, t2 + o.d + 0.01);
    return amp;
  }

  private run(node: AudioScheduledSourceNode, into: AudioNode, o: Envelope): void {
    this.keep(node);
    node.connect(into);
    const start = this.at + (o.delay ?? 0);
    const end = start + (o.a ?? 0.005) + (o.hold ?? 0) + o.d + 0.03;
    if (node instanceof AudioBufferSourceNode) node.start(start, this.rng.next() * 1.9);
    else node.start(start);
    node.stop(end);
    this.sources.push({ node, end });
  }
}

/** Counts what is playing and keeps it within a phone's budget. */
export class Pool {
  private readonly live = new Set<Patch>();

  constructor(private readonly ctx: BaseAudioContext, private readonly noise: NoiseSet, readonly rng: Rng, private readonly maxSources = 90) {}

  get sources(): number {
    let n = 0;
    for (const p of this.live) n += p.size;
    return n;
  }

  /** Builds one sound, unless the pool is full of more important ones. */
  play(where: Placement, build: (p: Patch) => void): void {
    while (this.sources >= this.maxSources) {
      const victim = this.weakest();
      if (!victim || victim.rank > where.rank) return;
      victim.cut();
      this.live.delete(victim);
    }
    const patch = new Patch(this.ctx, this.noise, this.rng, { ...where, at: Math.max(where.at, this.ctx.currentTime) });
    build(patch);
    this.live.add(patch);
    patch.whenDone(() => this.live.delete(patch));
  }

  clear(): void {
    for (const p of this.live) p.cut();
    this.live.clear();
  }

  /** Sets keep insertion order, so ties go to the oldest. */
  private weakest(): Patch | undefined {
    let found: Patch | undefined;
    for (const p of this.live) if (!found || p.rank < found.rank) found = p;
    return found;
  }
}
