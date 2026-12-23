const WINDOW = 1.2, STEP = 0.14, FLOOR = 0.5, SLOW = 0.022, TRIES = 3, PATIENCE = 50;

/** Trades resolution for frame rate. Slow to act, slower to change its mind, and it notices when resolution is not the problem. */
export class Governor {
  scale = 1;
  private time = 0;
  private frames = 0;
  private good = 0;
  private limit = SLOW;
  /** Steps down that are still to prove themselves. */
  private trial: { pace: number; scale: number; tries: number } | null = null;

  reset(): void {
    Object.assign(this, { scale: 1, time: 0, frames: 0, good: 0, limit: SLOW, trial: null });
  }

  /** Feed it every frame's length in seconds. True when `scale` has changed. */
  frame(dt: number): boolean {
    this.time += dt;
    this.frames++;
    if (this.time < WINDOW) return false;
    const pace = this.time / this.frames, before = this.scale;
    this.time = this.frames = 0;
    if (this.trial && pace < this.trial.pace * 0.93) this.trial = null;
    if (pace <= this.limit) {
      this.trial = null;
      if (++this.good >= PATIENCE && this.scale < 1) { this.scale = Math.min(1, this.scale + STEP / 2); this.good = 0; }
    } else if (this.trial && (this.trial.tries >= TRIES || this.scale <= FLOOR)) {
      // Fewer pixels made no difference, so the display or the battery saver sets the pace. Give the pixels back.
      this.scale = this.trial.scale;
      this.limit = pace * 1.25;
      this.trial = null;
    } else if (this.scale > FLOOR) {
      this.good = 0;
      this.trial = this.trial ? { ...this.trial, tries: this.trial.tries + 1 } : { pace, scale: this.scale, tries: 1 };
      this.scale = Math.max(FLOOR, this.scale - STEP);
    }
    return this.scale !== before;
  }
}
