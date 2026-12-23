/**
 * One dive as a pure state machine. State is plain JSON with absolute timestamps; `now` is always passed in.
 * A transition that does not apply returns the same object, so callers can save only on change.
 *
 *   idle -start-> preview -tick-> answering -submit/timeout-> falling -landed-> landed -next-> preview | done
 */
import { grade, type Grade } from './match';
import { KM_PER_POINT, ROUNDS, tier, type Mark, type Prompt, type TierId } from './types';

export const PREVIEW_MS = 2000;
export const ANSWER_MS = 25_000;
export const CALM_ANSWER_MS = 50_000;
export const PAUSE_MS = 1500;
export const MAX_PAUSES = 6;

export type Phase = 'idle' | 'preview' | 'answering' | 'falling' | 'landed' | 'done';
/** `free` is a random dive or one a friend sent; `daily` is the same for everyone; `archive` is an old daily. */
export type Mode = 'free' | 'daily' | 'archive';

export interface DiveState {
  /** The day it belongs to, or for a free dive the day it began. */
  day: number;
  /** Which prompts: see deal.ts. */
  code: string;
  mode: Mode;
  calm: boolean;
  /** 0-based. */
  round: number;
  phase: Phase;
  previewEndsAt: number;
  answerEndsAt: number;
  marks: Mark[];
  used: string[];
}

export const answerWindow = (calm: boolean): number => (calm ? CALM_ANSWER_MS : ANSWER_MS);

export function newDive(day: number, mode: Mode, code: string, calm: boolean): DiveState {
  return { day, mode, code, calm, round: 0, phase: 'idle', previewEndsAt: 0, answerEndsAt: 0, marks: [], used: [] };
}

function preview(state: DiveState, round: number, now: number): DiveState {
  const previewEndsAt = now + PREVIEW_MS;
  return { ...state, round, phase: 'preview', previewEndsAt, answerEndsAt: previewEndsAt + answerWindow(state.calm) };
}

export const start = (state: DiveState, now: number): DiveState => (state.phase === 'idle' ? preview(state, 0, now) : state);

function land(state: DiveState, prompt: Prompt, result: Grade): DiveState {
  const answer = result.kind === 'hit' ? result.answer : null;
  const id: TierId = answer?.tier ?? 'miss';
  const mark: Mark = { prompt: prompt.id, answer: answer?.text ?? null, tier: id, points: tier(id).points };
  return { ...state, phase: 'falling', marks: [...state.marks, mark], used: answer ? [...state.used, answer.text] : state.used };
}

/** Ends an expired round, submitting whatever was typed. */
export function timeout(state: DiveState, prompt: Prompt, draft: string, now: number): DiveState {
  if (state.phase !== 'answering' || now < state.answerEndsAt) return state;
  return land(state, prompt, grade(prompt, draft, state.used));
}

/** Applies elapsed time. On resume there is no draft, so a round that expired meanwhile is a miss. */
export function tick(state: DiveState, prompt: Prompt, now: number, draft = ''): DiveState {
  const next: DiveState = state.phase === 'preview' && now >= state.previewEndsAt ? { ...state, phase: 'answering' } : state;
  return timeout(next, prompt, draft, now);
}

/** `result` is null when nothing was graded: wrong phase, blank input, or the clock had already run out. */
export function submit(state: DiveState, prompt: Prompt, typed: string, now: number): { state: DiveState; result: Grade | null } {
  if (state.phase !== 'answering' || !typed.trim()) return { state, result: null };
  if (now >= state.answerEndsAt) return { state: timeout(state, prompt, typed, now), result: null };
  const result = grade(prompt, typed, state.used);
  if (result.kind === 'hit') return { state: land(state, prompt, result), result };
  // Pauses already granted are read off the deadline, so no counter can drift or be reset.
  const granted = (state.answerEndsAt - state.previewEndsAt - answerWindow(state.calm)) / PAUSE_MS;
  return { state: granted < MAX_PAUSES ? { ...state, answerEndsAt: state.answerEndsAt + PAUSE_MS } : state, result };
}

export const landed = (state: DiveState): DiveState => (state.phase === 'falling' ? { ...state, phase: 'landed' } : state);

export function next(state: DiveState, now: number): DiveState {
  if (state.phase !== 'landed') return state;
  return state.round + 1 >= ROUNDS ? { ...state, phase: 'done' } : preview(state, state.round + 1, now);
}

export const score = (state: DiveState): number => state.marks.reduce((sum, m) => sum + m.points, 0);
export const depthKm = (state: DiveState): number => score(state) * KM_PER_POINT;

/** 0..1 across the answer window, 0 in every other phase. */
export function tension(state: DiveState, now: number): number {
  if (state.phase !== 'answering') return 0;
  const t = (now - state.previewEndsAt) / (state.answerEndsAt - state.previewEndsAt);
  return Math.min(1, Math.max(0, t));
}
