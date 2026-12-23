/// <reference types="node" />
import { afterAll, beforeAll, expect, test } from 'vitest';
import { dailyCode, dayNumber, deal, decode, msToNextDive, remember, type Index } from '../src/game/deal';

const slot = (n: number, name = 'p') => Array.from({ length: n }, (_, i) => ({ id: `${name}${i}`, text: 'Name it.' }));

const zone = process.env.TZ;
beforeAll(() => void (process.env.TZ = 'America/New_York'));
afterAll(() => void (zone === undefined ? delete process.env.TZ : (process.env.TZ = zone)));

test('counts local calendar days across DST', () => {
  expect(dayNumber(new Date(2026, 11, 23, 0, 0))).toBe(1);
  expect(dayNumber(new Date(2026, 11, 23, 23, 59))).toBe(1);
  // US clocks jump on 2027-03-14 and back on 2027-11-07.
  expect(dayNumber(new Date(2027, 2, 15, 0, 30)) - dayNumber(new Date(2027, 2, 13, 23, 30))).toBe(2);
  expect(dayNumber(new Date(2027, 10, 8, 0, 0)) - dayNumber(new Date(2027, 10, 7, 0, 0))).toBe(1);
  expect(msToNextDive(new Date(2027, 2, 14, 0, 0))).toBe(23 * 3_600_000);
  expect(msToNextDive(new Date(2027, 10, 7, 0, 0))).toBe(25 * 3_600_000);
});

test.each([1, 2, 3, 24])('a slot of %i is exhausted before a daily repeats, with no back-to-back', (n) => {
  // day 1 used a smaller pool
  const codes = Array.from({ length: n * 200 }, (_, i) => dailyCode([slot(n)], i + 2));
  for (let c = 0; c < 200; c++) expect(new Set(codes.slice(c * n, (c + 1) * n)).size).toBe(n);
  if (n > 1) expect(codes.some((code, i) => code === codes[i - 1])).toBe(false);
  if (n > 2) expect(codes.slice(0, n)).not.toEqual(codes.slice(n, 2 * n));
});

test('codes: only ones we could have made', () => {
  const index: Index = [slot(24), slot(24, 'q')];
  expect(decode(index, '0n')).toEqual([0, 23]);
  for (const bad of ['', '0', '000', '0o', '0N', '0-', '0\n']) expect(decode(index, bad)).toBeNull();
});

test('free dives use up every prompt, then avoid the recent half', () => {
  const index: Index = [slot(6), slot(6, 'q')];
  let dealt: string[] = [];
  const asked = Array.from({ length: 200 }, () => {
    const ids = decode(index, deal(index, dealt))!.map((p, i) => index[i]![p]!.id);
    dealt = remember(dealt, ids);
    return ids[0]!;
  });
  expect(new Set(asked.slice(0, 6)).size).toBe(6);
  for (let i = 6; i < 200; i++) expect(asked.slice(i - 3, i)).not.toContain(asked[i]);
  expect(dealt).toHaveLength(12);
});
