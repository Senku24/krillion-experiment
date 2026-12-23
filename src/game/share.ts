import { KM_PER_POINT, MAX_DEPTH, type Mark, type TierId } from './types';

/** A filling circle from shallow to deep; miss, overfit and longtail break the pattern. No emoji. */
export const GLYPHS: Record<TierId, string> = {
  miss: '×', obvious: '○', overfit: '◎', likely: '◔', uncommon: '◑', rare: '◕', strange: '●', longtail: '✦',
};

/** `name` says which dive it was: a number for a daily, nothing for a free one. `url` opens the same seven prompts. */
export function shareText(name: string, marks: readonly Mark[], url: string): string {
  const points = marks.reduce((sum, m) => sum + m.points, 0);
  const km = (points * KM_PER_POINT).toLocaleString('en-US');
  return `${['LONGTAIL', name].filter(Boolean).join(' ')}\n${points} / ${MAX_DEPTH / KM_PER_POINT} · ${km} km down\n${marks.map((m) => GLYPHS[m.tier]).join(' ')}\n${url}`;
}
