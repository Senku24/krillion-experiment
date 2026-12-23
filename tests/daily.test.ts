/// <reference types="node" />
import { afterAll, beforeAll, expect, test } from 'vitest';
import { dayNumber, msToNextDive, promptsFor, type Bank } from '../src/game/daily';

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

test.each([1, 2, 3, 12])('a slot of %i is exhausted before repeating, with no back-to-back', (n) => {
  const slot = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, text: 'Name it.', a: {} }));
  const bank: Bank = { slots: [slot] };
  const ids = Array.from({ length: n * 200 }, (_, i) => promptsFor(bank, i + 1)[0]!.id);
  for (let c = 0; c < 200; c++) expect(new Set(ids.slice(c * n, (c + 1) * n)).size).toBe(n);
  if (n > 1) expect(ids.some((id, i) => id === ids[i - 1])).toBe(false);
  if (n > 2) expect(ids.slice(0, n)).not.toEqual(ids.slice(n, 2 * n));
});
