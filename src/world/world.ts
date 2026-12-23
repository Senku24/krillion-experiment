/** What the interface needs from the picture. The WebGL stage and the plain fallback both provide it. */
import type { TierId } from '../game/types';
import type { ResidentId, StageEvents, StageOptions } from './stage';
import { THRESHOLDS } from './stage';
import { zoneAt } from './zones';

export interface World {
  readonly km: number;
  readonly zone: number;
  readonly tension: number;
  readonly fast: number;
  readonly light: number;
  readonly look: [number, number];
  onFrame: ((dt: number) => void) | null;
  aim(x: number, y: number): void;
  hover(km: number, snap?: boolean): void;
  setTension(v: number): void;
  invite(id: ResidentId | null, close?: boolean): void;
  flinch(): void;
  drop(text: string, tier: TierId, points: number, fromKm: number): Promise<void>;
  skip(): void;
  lineLabels(): ({ y: number; lit: boolean } | null)[];
  configure(patch: Partial<StageOptions>): void;
  resize(width: number, height: number, ratio: number): void;
  start(): void;
}

/** No WebGL: the sea is a flat colour, but the depth still counts and the lines still sound. */
export class FlatWorld implements World {
  km = 0;
  zone = 0;
  tension = 0;
  fast = 0;
  light = 1;
  look: [number, number] = [0, 0];
  onFrame: ((dt: number) => void) | null = null;
  private fall: { t: number; from: number; points: number; tier: TierId; crossed: number; done(): void } | null = null;
  private last = 0;

  constructor(private events: StageEvents) {}
  aim(): void {}
  invite(): void {}
  flinch(): void {}
  configure(): void {}
  resize(): void {}
  setTension(v: number): void { this.tension = v; }
  lineLabels(): null[] { return []; }
  hover(km: number): void { this.fall = null; this.km = km; }
  skip(): void { if (this.fall) this.fall.t = 9; }
  drop(_text: string, tier: TierId, points: number, from: number): Promise<void> {
    return new Promise((done) => { this.fall = { t: 0, from, points, tier, crossed: 0, done }; });
  }

  start(): void {
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      const f = this.fall;
      if (f) {
        f.t += dt;
        const x = Math.min(1, f.t / 1.8), points = f.points * (1 - (1 - x) ** 2);
        this.km = f.from + points * 10;
        while (f.crossed < THRESHOLDS.length && points >= THRESHOLDS[f.crossed]!) this.events.line(f.crossed++);
        if (x >= 1) { this.fall = null; if (f.tier === 'overfit' || f.tier === 'longtail') this.events.twist(f.tier); this.events.land(f.tier); f.done(); }
      }
      this.zone = zoneAt(this.km);
      document.documentElement.dataset.zone = String(Math.round(this.zone));
      this.onFrame?.(dt);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
}
