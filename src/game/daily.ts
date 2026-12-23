import { mulberry } from '../gl/math';
import { TIERS, type Answer, type Prompt, type TierId } from './types';

/** Shape of the generated src/content/bank.json. Each answer is [shown, ...aliases]. */
export interface Bank {
  slots: readonly (readonly BankPrompt[])[];
}
export interface BankPrompt {
  id: string;
  text: string;
  a: Partial<Record<TierId, string[][]>>;
}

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

function expand({ id, text, a }: BankPrompt): Prompt {
  const answers: Answer[] = TIERS.flatMap((t) => (a[t.id] ?? []).map(([shown, ...aliases]) => ({ text: shown!, tier: t.id, aliases })));
  return { id, text, answers };
}

/** One prompt per slot, in slot order. */
export function promptsFor(bank: Bank, day: number): Prompt[] {
  return bank.slots.map((slot, i) => expand(slot[pick(slot.length, i, day)]!));
}
