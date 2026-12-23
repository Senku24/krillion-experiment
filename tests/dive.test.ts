import { describe, expect, test } from 'vitest';
import { depthKm, landed, newDive, next, score, start, submit, tension, tick, timeout, type DiveState, type Mode } from '../src/game/dive';
import { shareText } from '../src/game/share';
import { createStore, type StorageLike } from '../src/game/store';
import type { Prompt, TierId } from '../src/game/types';

const answer = (text: string, tier: TierId) => ({ text, tier, aliases: [] });
const prompt: Prompt = { id: 'p', text: 'Name it.', answers: [answer('apple', 'obvious'), answer('quince', 'longtail')], wide: [] };
const CODE = '0123456';
const answering = (day = 1, calm = false) => tick(start(newDive(day, 'daily', CODE, calm), 0), prompt, 2000);

/** A finished dive: every round times out. */
function finished(day: number, mode: Mode = 'daily'): DiveState {
  let s = start(newDive(day, mode, CODE, false), 0);
  for (let now = 0; s.phase !== 'done'; now += 100_000) s = next(landed(tick(s, prompt, now + 50_000)), now + 100_000);
  return s;
}

function fakeStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}

describe('dive', () => {
  test('pauses are capped, and hits end the round', () => {
    let s = answering();
    for (let i = 0; i < 20; i++) s = submit(s, prompt, 'zzz', 3000).state;
    expect(s.answerEndsAt).toBe(27_000 + 6 * 1500);
    s = submit(s, prompt, 'quince', 3000).state;
    expect([s.phase, score(s), depthKm(s)]).toEqual(['falling', 100, 1000]);
    expect(submit(s, prompt, 'apple', 3000).state).toBe(s);
  });

  test('time up submits the draft; late input cannot buy a pause', () => {
    const s = answering();
    expect(timeout(s, prompt, 'apple', 26_999)).toBe(s);
    expect(timeout(s, prompt, 'apple', 27_000).marks[0]!.tier).toBe('obvious');
    const late = submit(s, prompt, 'zzz', 27_000).state;
    expect([late.phase, late.marks[0]!.tier]).toEqual(['falling', 'miss']);
  });

  test('a round that expired while away is a miss, even from preview', () => {
    const s = tick(start(newDive(1, 'daily', CODE, false), 0), prompt, 1_000_000);
    expect([s.phase, s.marks[0]!.tier]).toEqual(['falling', 'miss']);
  });

  test('seven rounds, then done', () => {
    const s = finished(1);
    expect([s.phase, s.round, s.marks.length]).toEqual(['done', 6, 7]);
    expect(shareText('', s.marks, 'https://x.test').split('\n')[0]).toBe('LONGTAIL');
    expect(shareText('#12', s.marks, 'https://x.test')).toBe('LONGTAIL #12\n0 / 700 · 0 km down\n× × × × × × ×\nhttps://x.test');
  });

  test('tension rises over the whole window, calm included', () => {
    expect(tension(answering(), 14_500)).toBe(0.5);
    expect(tension(answering(1, true), 27_000)).toBe(0.5);
    expect(tension(start(newDive(1, 'daily', CODE, false), 0), 1000)).toBe(0);
  });
});

describe('store', () => {
  test('a saved run resumes exactly; a doctored one is dropped', () => {
    const storage = fakeStorage();
    const s = submit(answering(), prompt, 'zzz', 3000).state;
    createStore(storage).saveRun(s);
    expect(createStore(storage).loadRun('daily')).toEqual(s);
    createStore(storage).saveRun({ ...s, answerEndsAt: 9e12 });
    expect(createStore(storage).loadRun('daily')).toBeNull();
    storage.data.set('longtail:settings', '{"v":1,"data":{"volume":99,"calm":true}}');
    expect(createStore(storage).settings()).toMatchObject({ volume: 0.8, calm: true });
    storage.data.set('longtail:history', 'not json');
    expect(createStore(storage).history()).toEqual({});
  });

  test('keeps working when storage refuses writes', () => {
    const store = createStore({ getItem: () => null, setItem: () => { throw new Error('full'); }, removeItem: () => {} });
    store.markSeen('intro');
    expect(store.seen('intro')).toBe(true);
  });

  test('streak forgives one missed day in seven; archive never counts', () => {
    const store = createStore(fakeStorage());
    const play = (...days: number[]) => days.forEach((d) => store.record(finished(d)));
    play(1, 2, 4); // day 3 forgiven
    expect(store.streak(5).current).toBe(3);
    store.record(finished(3, 'archive'));
    expect(store.streak(5).current).toBe(3);
    play(5, 6, 7, 8, 9, 11); // day 10 is 7 after day 3
    expect(store.streak(11)).toEqual({ current: 9, best: 9 });
    expect(store.streak(13).current).toBe(0); // day 12 too soon after day 10
    play(13);
    expect(store.streak(13)).toEqual({ current: 1, best: 9 });
  });

  test('free dives all count, and a day with one keeps the streak', () => {
    const store = createStore(fakeStorage());
    for (const day of [1, 1, 1, 2]) expect(store.record(finished(day, 'free'))).toBe(true);
    expect([store.totals().dives, store.streak(2).current]).toEqual([4, 2]);
    expect(store.record(finished(2))).toBe(true);
    expect(store.record(finished(2))).toBe(false); // the first result of a daily stands
    expect([store.totals().dives, store.streak(2).current, Object.keys(store.history())]).toEqual([5, 2, ['2']]);
  });
});
