/** Persistence. Everything read back is checked: stored data may be old, hand-edited or truncated. */
import { answerWindow, depthKm, MAX_PAUSES, PAUSE_MS, score, type DiveState, type Mode } from './dive';
import { KM_PER_POINT, ROUNDS, TIERS, tier, type Mark, type TierId } from './types';

const PREFIX = 'longtail:';
const VERSION = 1;

export interface Settings {
  muted: boolean;
  /** 0..1 */
  volume: number;
  calm: boolean;
  reducedMotion: 'auto' | 'on' | 'off';
  quality: 'auto' | 'low' | 'high';
  avatar: string;
  /** Lifts the picture for people who cannot see it. */
  bright: boolean;
}
export interface DayResult { score: number; tiers: TierId[] }
export interface Streak { current: number; best: number }
/** `dives` counts every finished one; `best` is the deepest, in km. */
export interface Totals { dives: number; best: number }
interface StreakRecord extends Streak { last: number | null; forgiven: number | null }

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const DEFAULTS: Settings = { muted: false, volume: 0.8, calm: false, reducedMotion: 'auto', quality: 'auto', avatar: 'claude', bright: false };

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const isInt = (x: unknown): x is number => Number.isInteger(x);
const isCount = (x: unknown): x is number => isInt(x) && x >= 0;
const isTier = (x: unknown): x is TierId => TIERS.some((t) => t.id === x);
const oneOf = <T>(x: unknown, options: readonly T[], fallback: T): T => (options.includes(x as T) ? (x as T) : fallback);

function readSettings(x: unknown): Settings {
  const s = isObj(x) ? x : {};
  return {
    muted: oneOf(s.muted, [true, false], DEFAULTS.muted),
    volume: typeof s.volume === 'number' && s.volume >= 0 && s.volume <= 1 ? s.volume : DEFAULTS.volume,
    calm: oneOf(s.calm, [true, false], DEFAULTS.calm),
    reducedMotion: oneOf(s.reducedMotion, ['auto', 'on', 'off'], DEFAULTS.reducedMotion),
    quality: oneOf(s.quality, ['auto', 'low', 'high'], DEFAULTS.quality),
    avatar: typeof s.avatar === 'string' && s.avatar.length > 0 && s.avatar.length <= 32 ? s.avatar : DEFAULTS.avatar,
    bright: oneOf(s.bright, [true, false], DEFAULTS.bright),
  };
}

const isMark = (m: unknown): m is Mark =>
  isObj(m) && typeof m.prompt === 'string' && (m.answer === null || typeof m.answer === 'string') && isTier(m.tier) && m.points === tier(m.tier).points;

function isRun(x: unknown): x is DiveState {
  if (!isObj(x)) return false;
  const { day, mode, code, calm, round, phase, previewEndsAt, answerEndsAt, marks, used } = x;
  if (!isInt(day) || (mode !== 'free' && mode !== 'daily' && mode !== 'archive') || typeof code !== 'string' || typeof calm !== 'boolean') return false;
  if (!isCount(round) || round >= ROUNDS || !Number.isFinite(previewEndsAt) || !Number.isFinite(answerEndsAt)) return false;
  if (!Array.isArray(marks) || !marks.every(isMark) || !Array.isArray(used) || !used.every((u) => typeof u === 'string')) return false;
  if (phase === 'idle') return round === 0 && marks.length === 0;
  const extra = (answerEndsAt as number) - (previewEndsAt as number) - answerWindow(calm);
  if (extra < 0 || extra > MAX_PAUSES * PAUSE_MS) return false;
  if (phase === 'preview' || phase === 'answering') return marks.length === round;
  return (phase === 'falling' || phase === 'landed' || (phase === 'done' && round === ROUNDS - 1)) && marks.length === round + 1;
}

function readHistory(x: unknown): Record<number, DayResult> {
  const out: Record<number, DayResult> = {};
  for (const [day, r] of Object.entries(isObj(x) ? x : {})) {
    if (isInt(Number(day)) && isObj(r) && isCount(r.score) && Array.isArray(r.tiers) && r.tiers.length === ROUNDS && r.tiers.every(isTier)) {
      out[Number(day)] = { score: r.score, tiers: r.tiers };
    }
  }
  return out;
}

function readStreak(x: unknown): StreakRecord {
  if (!isObj(x) || !isCount(x.current) || !isCount(x.best) || !isInt(x.last)) return { current: 0, best: 0, last: null, forgiven: null };
  return { current: x.current, best: x.best, last: x.last, forgiven: isInt(x.forgiven) ? x.forgiven : null };
}

/** One missed day is forgiven if the previous forgiven day is at least 7 days older. */
function survives(s: StreakRecord, day: number): boolean {
  const gap = day - (s.last ?? -Infinity);
  return gap <= 1 || (gap === 2 && (s.forgiven === null || day - 1 - s.forgiven >= 7));
}

function localStorageOrNull(): StorageLike | null {
  try {
    return globalThis.localStorage ?? null; // the getter itself throws when storage is blocked
  } catch {
    return null;
  }
}

export function createStore(storage: StorageLike | null = localStorageOrNull()) {
  /** Holds only what could not be written through. */
  const memory = new Map<string, string>();

  const read = (name: string): unknown => {
    try {
      const raw = memory.get(name) ?? storage?.getItem(PREFIX + name);
      const box: unknown = raw ? JSON.parse(raw) : null;
      return isObj(box) && box.v === VERSION ? box.data : null;
    } catch {
      return null;
    }
  };
  const write = (name: string, data: unknown): void => {
    const raw = JSON.stringify({ v: VERSION, data });
    try {
      if (!storage) throw new Error('no storage');
      storage.setItem(PREFIX + name, raw);
      memory.delete(name);
    } catch {
      memory.set(name, raw);
    }
  };

  const history = () => readHistory(read('history'));
  const seenFlags = (): string[] => {
    const x = read('seen');
    return Array.isArray(x) ? x.filter((f): f is string => typeof f === 'string') : [];
  };

  return {
    settings: (): Settings => readSettings(read('settings')),
    saveSettings(patch: Partial<Settings>): Settings {
      const next = readSettings({ ...readSettings(read('settings')), ...patch });
      write('settings', next);
      return next;
    },

    /** One run is kept per mode, so starting one kind of dive cannot discard another. */
    loadRun(mode: Mode): DiveState | null {
      const run = read(`run:${mode}`);
      return isRun(run) && run.mode === mode ? run : null;
    },
    saveRun(state: DiveState): void {
      write(`run:${state.mode}`, state);
    },

    history,
    totals(): Totals {
      const x = read('totals');
      if (isObj(x) && isCount(x.dives) && isCount(x.best)) return { dives: x.dives, best: x.best };
      const days = Object.values(history());
      return { dives: days.length, best: Math.max(0, ...days.map((d) => d.score * KM_PER_POINT)) };
    },
    /** Call once with a finished dive. True unless that day's dive already had a result, which stands. Old dailies do not move the streak. */
    record(state: DiveState): boolean {
      if (state.phase !== 'done') return false;
      const { dives, best } = this.totals();
      if (state.mode !== 'free') {
        const all = history();
        if (all[state.day]) return false;
        all[state.day] = { score: score(state), tiers: state.marks.map((m) => m.tier) };
        write('history', all);
      }
      write('totals', { dives: dives + 1, best: Math.max(best, depthKm(state)) });
      if (state.mode === 'archive') return true;
      const s = readStreak(read('streak'));
      if (s.last !== null && state.day <= s.last) return true;
      const kept = s.last !== null && survives(s, state.day);
      const current = kept ? s.current + 1 : 1;
      const forgiven = kept && state.day - s.last! === 2 ? state.day - 1 : s.forgiven;
      write('streak', { current, best: Math.max(s.best, current), last: state.day, forgiven });
      return true;
    },
    /** Prompts already asked in free dives, oldest first. */
    dealt(): string[] {
      const x = read('dealt');
      return Array.isArray(x) ? x.filter((id): id is string => typeof id === 'string') : [];
    },
    saveDealt(ids: readonly string[]): void {
      write('dealt', ids);
    },
    /** As of `today`: a streak that can no longer be continued reads as 0. */
    streak(today: number): Streak {
      const s = readStreak(read('streak'));
      return { current: survives(s, today) ? s.current : 0, best: s.best };
    },

    /** True when nothing outlives this tab. */
    volatile: storage === null,
    erase(): void {
      memory.clear();
      for (const name of ['settings', 'run:free', 'run:daily', 'run:archive', 'history', 'totals', 'streak', 'dealt', 'seen']) storage?.removeItem(PREFIX + name);
    },

    seen: (flag: string): boolean => seenFlags().includes(flag),
    markSeen(flag: string): void {
      const flags = seenFlags();
      if (!flags.includes(flag)) write('seen', [...flags, flag]);
    },
  };
}

export type Store = ReturnType<typeof createStore>;
