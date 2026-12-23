/** Decides when to play, and mostly does not. */
import type { Desk } from './desk';
import { clamp, type Rng } from './maths';
import { Rank, type Pool } from './patch';
import { chooseForm, compose, hz, SETTINGS, type Form, type Key, type Note, type Setting } from './score';
import type { Mix } from './types';

const LOOKAHEAD = 0.35;
/** A new zone has to hold this long before the key moves. */
const SETTLE = 1.2;

const WETNESS = [0.5, 0.4, 0.5, 0.7, 0.5];

export class Music {
  /** Negative until the first update says where we are. */
  private zone = -1;
  private wanted = 0;
  private wantedSince = 0;
  private first = true;
  private last: Form | null = null;
  private pending: Note[] = [];
  /** When the pending phrase started, and when the next one may. */
  private origin = 0;
  private next = 1.2;
  /** Set by the big cues: the stage is theirs until then, whatever else happens. */
  private reserved = 0;
  /** What has been played, for tests: [zone, form, start]. */
  readonly log: { zone: number; form: Form; at: number }[] = [];

  constructor(private readonly desk: Desk, private readonly pool: Pool, private readonly rng: Rng) {}

  private get setting(): Setting {
    return SETTINGS[Math.max(0, this.zone)]!;
  }

  /** The key everything tuned should be in right now. */
  get key(): Key {
    return this.setting.key;
  }

  /** Clears the stage: unplayed notes are dropped and nothing new starts before `until`. */
  yield(until: number): void {
    this.pending = [];
    this.reserved = Math.max(this.reserved, until);
    this.next = Math.max(this.next, until);
  }

  update(now: number, mix: Mix): void {
    this.follow(now, mix);
    if (mix.light < 0.3 || mix.tension > 0.6) this.pending = [];

    // After a stall, slide the phrase along instead of playing the missed notes in one heap.
    const due = this.pending[0];
    if (due && this.origin + due.at < now - 0.05) this.origin = now + 0.05 - due.at;

    while (this.pending[0] && this.origin + this.pending[0].at < now + LOOKAHEAD) this.sound(this.pending.shift()!);

    if (!this.pending.length && now + LOOKAHEAD > this.next && mix.tension < 0.4 && mix.light >= 0.3) this.begin(now, mix);
  }

  private follow(now: number, mix: Mix): void {
    const z = Math.round(clamp(mix.zone, 0, SETTINGS.length - 1));
    if (z !== this.wanted) {
      this.wanted = z;
      this.wantedSince = now;
    }
    if (this.zone < 0) this.zone = z;
    if (z === this.zone || now - this.wantedSince < SETTLE) return;
    this.zone = z;
    this.first = true;
    this.pending = [];
    this.next = Math.max(this.reserved, Math.min(this.next, now + this.rng.range(1.5, 3)));
  }

  private begin(now: number, mix: Mix): void {
    const s = this.setting;
    const form = this.first ? 'theme' : chooseForm(this.rng, this.last, mix.tension > 0.12);
    const phrase = compose(s, form, this.rng, this.first);
    this.origin = Math.max(this.next, now + 0.05);
    this.pending = phrase.notes;
    this.next = this.origin + phrase.seconds + this.rng.range(...s.rest) * (form === 'breath' ? 0.6 : 1);
    this.first = false;
    this.last = form;
    this.log.push({ zone: this.zone, form, at: this.origin });
    if (this.log.length > 64) this.log.shift();
  }

  private sound(n: Note): void {
    const place = { bus: this.desk.music, at: this.origin + n.at, pan: n.pan, wet: WETNESS[this.zone]!, rank: Rank.Music };
    this.pool.play(place, (p) => n.play(p, n));
  }
}

/** Plays a line of the theme straight away, outside the schedule. Used by the cues that resolve it. */
export function quote(
  play: (delay: number, f: number, dur: number, index: number) => void,
  line: readonly (readonly [number, number])[], key: Key, beat: number, delay: number,
): void {
  let t = delay;
  line.forEach(([degree, beats], i) => {
    play(t, hz(key, degree), beats * beat, i);
    t += beats * beat;
  });
}
