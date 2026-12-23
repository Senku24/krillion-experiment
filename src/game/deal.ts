/** Which seven prompts a dive asks. A dive is known by its code: one base-36 digit per slot, the prompt's place in that slot. */
import { mulberry } from '../gl/math';

/** The prompts of every slot, in file order. Prompts are only ever added at the end, so a code never changes meaning. */
export type Index = readonly (readonly { id: string; text: string }[])[];

const DAY_MS = 86_400_000;
const FIRST_DIVE = Date.UTC(2026, 11, 23);

/** Local calendar days since launch; 2026-12-23 is dive 1. Comparing UTC midnights ignores DST. */
export function dayNumber(date: Date): number {
  return (Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - FIRST_DIVE) / DAY_MS + 1;
}

export function msToNextDive(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime() - date.getTime();
}

function shuffled(n: number, slot: number, cycle: number): number[] {
  const random = mulberry(Math.imul(cycle, 0x9e3779b1) ^ Math.imul(slot + 1, 0x85ebca6b));
  const order = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return order;
}

/**
 * How many prompts per slot are in rotation, from which day. Prompts are only ever added at the end of a slot.
 * To bring new ones in, add a line with a future day, so days already played keep their prompts.
 */
const ROTATION = [{ from: 1, size: 12 }, { from: 2, size: 24 }];

/** Index of the prompt a slot of `n` shows on `day`. */
function pick(n: number, slot: number, day: number): number {
  const cycle = Math.floor((day - 1) / n);
  const position = day - 1 - cycle * n;
  // Two prompts can only alternate.
  if (n <= 2) return shuffled(n, slot, 0)[position]!;
  const order = shuffled(n, slot, cycle);
  // Swapping the first two never moves a cycle's last entry, so the previous cycle needs no fix-up.
  if (order[0] === shuffled(n, slot, cycle - 1)[n - 1]) [order[0], order[1]] = [order[1]!, order[0]!];
  return order[position]!;
}

const encode = (picks: readonly number[]): string => picks.map((p) => p.toString(36)).join('');

/** The prompt picked in each slot, or null if this is not a code we could have made. */
export function decode(index: Index, code: string): number[] | null {
  if (!/^[0-9a-z]+$/.test(code) || code.length !== index.length) return null;
  const picks = [...code].map((c) => parseInt(c, 36));
  return picks.every((p, slot) => p < index[slot]!.length) ? picks : null;
}

/** The dive everyone gets on `day`. */
export function dailyCode(index: Index, day: number): string {
  const { from, size } = ROTATION.findLast((r) => day >= r.from) ?? ROTATION[0]!;
  return encode(index.map((slot, i) => pick(Math.min(size, slot.length), i, day - from + 1)));
}

/** A random dive. `dealt` is every prompt asked before, oldest first: new ones come up first, and once a slot has none, its older half. */
export function deal(index: Index, dealt: readonly string[], random: () => number = Math.random): string {
  return encode(index.map((slot) => {
    const ids = slot.map((p) => p.id), fresh = ids.filter((id) => !dealt.includes(id));
    const pool = fresh.length ? fresh : dealt.filter((id) => ids.includes(id)).slice(0, Math.ceil(ids.length / 2));
    return ids.indexOf(pool[Math.floor(random() * pool.length)]!);
  }));
}

/** `dealt` with this dive's prompts moved to the end. */
export function remember(dealt: readonly string[], asked: readonly string[]): string[] {
  return [...dealt.filter((id) => !asked.includes(id)), ...asked];
}
