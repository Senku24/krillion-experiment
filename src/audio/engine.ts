/** The whole soundtrack on any BaseAudioContext, live or offline. */
import { Ambience } from './ambience';
import { Desk } from './desk';
import { Effects } from './effects';
import { clamp, Rng } from './maths';
import { Music } from './music';
import { Pool } from './patch';
import { makeNoise } from './space';
import { Tension } from './tension';
import type { Cue, CueOptions, Mix, Voice } from './types';
import { call } from './voices';

/** Slow controls move this often. Notes are looked at on every update. */
const CONTROL_PERIOD = 0.08;

export class Engine {
  readonly music: Music;
  readonly pool: Pool;
  private readonly desk: Desk;
  private readonly ambience: Ambience;
  private readonly tension: Tension;
  private readonly effects: Effects;
  private lastControl = -1;
  private readonly lastCue = new Map<Cue, number>();

  constructor(private readonly ctx: BaseAudioContext, seed: number) {
    const rng = new Rng(seed);
    const noise = makeNoise(ctx, rng);
    this.desk = new Desk(ctx, rng);
    this.pool = new Pool(ctx, noise, rng);
    this.music = new Music(this.desk, this.pool, rng);
    this.ambience = new Ambience(ctx, this.desk, this.pool, rng, noise);
    this.tension = new Tension(ctx, this.desk, this.pool);
    this.effects = new Effects(this.desk, this.pool, this.music);
  }

  update(mix: Mix): void {
    const now = this.ctx.currentTime;
    const safe: Mix = { zone: clamp(mix.zone, 0, 4), tension: clamp(mix.tension), fall: clamp(mix.fall), light: clamp(mix.light) };
    this.music.update(now, safe);
    this.tension.update(now, safe.tension, this.music.key);
    if (now - this.lastControl < CONTROL_PERIOD) return;
    this.lastControl = now;
    this.desk.update(safe);
    this.ambience.update(now, safe, this.music.key);
  }

  cue(cue: Cue, o: CueOptions = {}): void {
    const at = this.ctx.currentTime + 0.005 + Math.max(0, o.delay || 0);
    // A cue sent twice for one event would only be louder, not better.
    const again = cue === 'type' || cue === 'line' || cue === 'tick' ? 0 : 0.12;
    if (Math.abs(at - (this.lastCue.get(cue) ?? -1)) < again) return;
    this.lastCue.set(cue, at);
    this.effects.play(cue, at, o);
  }

  /** `far` 0 beside you, 1 out of sight. */
  call(voice: Voice, far: number): void {
    call(voice, clamp(far), this.ctx.currentTime + 0.005, this.desk, this.pool, this.music.key);
  }

  setLevel(value: number, tau?: number): void {
    this.desk.setLevel(value, tau);
  }

  /** Fades out everything that is playing or queued. The beds carry on. */
  clear(): void {
    this.pool.clear();
  }

  dispose(): void {
    this.clear();
    this.ambience.dispose();
    this.tension.dispose();
  }
}
