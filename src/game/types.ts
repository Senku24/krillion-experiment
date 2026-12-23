/** Shared vocabulary of the game. Imported by logic, world, audio and UI. */
export type TierId = 'miss' | 'obvious' | 'overfit' | 'likely' | 'uncommon' | 'rare' | 'strange' | 'longtail';

export interface Tier {
  id: TierId;
  name: string;
  points: number;
}

/** Shallow to deep. Points are flat on purpose: finer numbers would claim precision we do not have. */
export const TIERS: readonly Tier[] = [
  { id: 'miss', name: 'Nothing', points: 0 },
  { id: 'obvious', name: 'Obvious', points: 10 },
  { id: 'overfit', name: 'Overfit', points: 15 },
  { id: 'likely', name: 'Likely', points: 30 },
  { id: 'uncommon', name: 'Uncommon', points: 50 },
  { id: 'rare', name: 'Rare', points: 70 },
  { id: 'strange', name: 'Strange', points: 85 },
  { id: 'longtail', name: 'Longtail', points: 100 },
];

export const tier = (id: TierId): Tier => TIERS.find((t) => t.id === id)!;

export const ROUNDS = 7;
export const KM_PER_POINT = 10;
export const MAX_DEPTH = ROUNDS * 100 * KM_PER_POINT;

export interface Answer {
  /** What the player sees. */
  text: string;
  tier: TierId;
  aliases: readonly string[];
}

export interface Prompt {
  id: string;
  text: string;
  /** Written by hand. Shown as examples and on the answer sheet. */
  answers: readonly Answer[];
  /** Accepted, never shown. */
  wide: readonly Answer[];
}

/** One finished round. */
export interface Mark {
  prompt: string;
  /** Canonical answer, or null when nothing landed. */
  answer: string | null;
  tier: TierId;
  points: number;
}
