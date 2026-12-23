/** Loads the answer lists. Each prompt is its own file, so a dive fetches seven of them and no more. */
import { decode, type Index } from '../game/deal';
import { TIERS, type Answer, type Prompt, type TierId } from '../game/types';
import json from './bank/index.json';

type Packed = Partial<Record<TierId, string>>;
/** `a` is the hand-written list, `w` the wide one. Answers are split by `;` and their names by `|`. */
interface File { a: Packed; w: Packed }

export const index: Index = json;
const files = import.meta.glob<File>('./bank/prompts/*.json', { import: 'default' });

export const unpack = (packed: Packed): Answer[] => TIERS.flatMap(({ id }) => packed[id]?.split(';').map((entry) => {
  const [text, ...aliases] = entry.split('|');
  return { text: text!, tier: id, aliases };
}) ?? []);

export async function load(code: string): Promise<Prompt[]> {
  const picks = decode(index, code);
  if (!picks) throw new Error(`no such dive: ${code}`);
  return Promise.all(picks.map(async (p, slot) => {
    const { id, text } = index[slot]![p]!;
    const { a, w } = await files[`./bank/prompts/${id}.json`]!();
    return { id, text, answers: unpack(a), wide: unpack(w) };
  }));
}
