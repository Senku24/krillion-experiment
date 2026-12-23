/**
 * The sound of the game. Everything is synthesised; there are no files.
 * Every call is safe at any time: before the first gesture, without WebAudio, or while the tab is hidden it does nothing.
 *
 * 'longtail' and 'overfit' are complete landings, so send either of them or `land` with that tier, not both.
 */
import type { TierId } from '../game/types';
import { Engine } from './engine';
import { clamp } from './maths';
import type { Cue, Mix, Voice } from './types';

export type { Cue, Mix, Voice } from './types';

type CueArgs = { tier?: TierId; step?: number; delay?: number };

/** A cue that could not start within this many milliseconds is dropped. */
const TOO_LATE = 250;
/** A context that claims to run while its clock stands still for this long is broken. */
const FROZEN = 1500;
const GESTURES = ['pointerdown', 'pointerup', 'touchend', 'keydown'] as const;

function createContext(): AudioContext | null {
  const w = globalThis as typeof globalThis & { webkitAudioContext?: typeof AudioContext };
  const Ctor = w.AudioContext ?? w.webkitAudioContext;
  if (!Ctor) return null;
  try {
    return new Ctor({ latencyHint: 'interactive' });
  } catch {
    return null;
  }
}

const hidden = (): boolean => typeof document !== 'undefined' && document.hidden;

export class Sound {
  private ctx: AudioContext | null = null;
  private engine: Engine | null = null;
  private muted = false;
  private volume = 1;
  private disposed = false;
  private listening = false;
  private parking: ReturnType<typeof setTimeout> | undefined;
  /** Cues sent while the context was still waking up. */
  private waiting: { sent: number; play: (e: Engine) => void }[] = [];
  /** Watchdog: the last clock reading, when it last moved, and when a gesture first asked to resume. */
  private clock = -1;
  private movedAt = 0;
  private askedAt = 0;
  private rebuilds = 0;

  /** Call from a user gesture. Later gestures are picked up automatically. */
  unlock(): void {
    if (this.disposed) return;
    this.listen();
    this.wake(true);
  }

  setMuted(b: boolean): void {
    if (b === this.muted) return;
    this.muted = b;
    this.settle();
  }

  setVolume(v: number): void {
    this.volume = clamp(v);
    if (this.active) this.engine?.setLevel(this.volume ** 2);
  }

  /** `dt` is part of the interface but unused: the audio clock is the only clock in here. */
  update(mix: Mix, _dt: number): void {
    if (!this.active || !this.ctx || !this.engine) return;
    this.watch();
    if (this.ctx.state === 'running') this.engine.update(mix);
  }

  cue(c: Cue, o?: CueArgs): void {
    this.perform((e) => e.cue(c, o));
  }

  /** `distance` 0 beside you, 1 out of sight. */
  call(v: Voice, distance = 0.4): void {
    this.perform((e) => e.call(v, distance));
  }

  dispose(): void {
    this.disposed = true;
    clearTimeout(this.parking);
    if (this.listening) {
      for (const g of GESTURES) removeEventListener(g, this.onGesture, true);
      document.removeEventListener('visibilitychange', this.settle);
    }
    this.scrap();
  }

  private get active(): boolean {
    return !this.muted && !this.disposed && !hidden();
  }

  private perform(play: (e: Engine) => void): void {
    if (!this.active || !this.ctx || !this.engine) return;
    if (this.ctx.state === 'running') play(this.engine);
    else if (this.waiting.length < 8) this.waiting.push({ sent: performance.now(), play });
  }

  private listen(): void {
    if (this.listening || typeof document === 'undefined') return;
    this.listening = true;
    for (const g of GESTURES) addEventListener(g, this.onGesture, { capture: true, passive: true });
    document.addEventListener('visibilitychange', this.settle);
  }

  private readonly onGesture = (): void => {
    if (this.ctx?.state !== 'running') this.wake(true);
  };

  /** Starts or stops the context to match mute and visibility. Always fades first. */
  private readonly settle = (): void => {
    clearTimeout(this.parking);
    if (this.active) {
      if (this.listening) this.wake(false);
      return;
    }
    if (!this.engine) return;
    this.waiting = [];
    this.engine.setLevel(0, 0.02);
    this.engine.clear();
    this.parking = setTimeout(() => {
      if (!this.active) this.ctx?.suspend().catch(() => {});
    }, 150);
  };

  private wake(gesture: boolean): void {
    if (!this.active) return;
    const now = performance.now();
    const unanswered = this.askedAt > 0 && now - this.askedAt > 1000;
    if (this.ctx && (this.ctx.state === 'closed' || (gesture && unanswered && this.ctx.state !== 'running'))) this.scrap();
    if (!this.ctx) this.build();
    const ctx = this.ctx;
    if (!ctx) return;
    this.engine?.setLevel(this.volume ** 2, 0.08);
    if (ctx.state === 'running') return;
    if (gesture) this.askedAt ||= now;
    ctx.resume().catch(() => {});
  }

  private build(): void {
    const ctx = createContext();
    if (!ctx) return;
    try {
      this.engine = new Engine(ctx, Math.floor(Math.random() * 2 ** 32));
    } catch {
      // A partial WebAudio is treated as none.
      ctx.close().catch(() => {});
      return;
    }
    this.ctx = ctx;
    this.clock = -1;
    ctx.onstatechange = () => {
      if (ctx !== this.ctx) return;
      if (ctx.state !== 'running') return;
      this.askedAt = 0;
      this.flush();
    };
  }

  /** Plays what was asked for a moment ago and forgets the rest. */
  private flush(): void {
    const now = performance.now();
    const queue = this.waiting;
    this.waiting = [];
    this.movedAt = now;
    if (this.engine && this.active) for (const w of queue) if (now - w.sent < TOO_LATE) w.play(this.engine);
  }

  /** Replaces a context whose clock has stopped. Backs off, because a machine without a sound card never recovers. */
  private watch(): void {
    const now = performance.now();
    const ctx = this.ctx!;
    if (ctx.state !== 'running' || ctx.currentTime !== this.clock) {
      if (ctx.state === 'running' && this.clock > 5) this.rebuilds = 0;
      this.clock = ctx.currentTime;
      this.movedAt = now;
      return;
    }
    if (now - this.movedAt < FROZEN * 2 ** this.rebuilds || this.rebuilds >= 5) return;
    this.rebuilds++;
    this.scrap();
    this.wake(false);
    this.movedAt = now;
  }

  private scrap(): void {
    const { ctx, engine } = this;
    this.ctx = null;
    this.engine = null;
    this.waiting = [];
    this.askedAt = 0;
    if (!ctx) return;
    ctx.onstatechange = null;
    engine?.dispose();
    if (ctx.state !== 'closed') ctx.close().catch(() => {});
  }
}
