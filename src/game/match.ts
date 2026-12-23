// Imported by scripts/build-content.mjs under Node's type stripping: keep imports type-only.
import type { Answer, Prompt } from './types';

export type Grade =
  | { kind: 'hit'; answer: Answer; corrected: boolean }
  | { kind: 'repeat'; answer: Answer }
  | { kind: 'unknown' };

/** Letters NFKD leaves whole. */
const FOLD: Record<string, string> = { ß: 'ss', ø: 'o', ł: 'l', đ: 'd', æ: 'ae', œ: 'oe', þ: 'th' };

/** Comparison key: no case, accents, punctuation, spacing or leading article. */
export function normalise(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[ßøłđæœþ]/g, (c) => FOLD[c]!)
    .replace(/['’‘`.]/g, '')
    .replace(/^[^\p{L}\p{N}]+/u, '')
    .replace(/^(?:the|an|a)\s+(?=[\p{L}\p{N}])/u, '')
    .replace(/&/g, 'and')
    .replace(/\+/g, 'plus') // C, C++ and C# must stay distinct
    .replace(/#/g, 'sharp')
    .replace(/[^\p{L}\p{N}]/gu, '');
}

const IRREGULAR: readonly (readonly [string, string])[] = [
  ['mice', 'mouse'], ['lice', 'louse'], ['geese', 'goose'], ['teeth', 'tooth'], ['feet', 'foot'],
  ['children', 'child'], ['people', 'person'], ['men', 'man'],
  ['octopi', 'octopus'], ['octopodes', 'octopus'], ['cacti', 'cactus'], ['fungi', 'fungus'],
];

/** Possible singulars of a key. Over-generates: only forms that name a known answer ever matter. */
function singulars(key: string): string[] {
  const out: string[] = [];
  const swap = (end: string, by: string) => {
    if (key.endsWith(end)) out.push(key.slice(0, -end.length) + by);
  };
  if (/[^s]s$/.test(key)) out.push(key.slice(0, -1));
  swap('ies', 'y');
  swap('ves', 'f');
  swap('ves', 'fe');
  if (/(?:s|x|z|ch|sh|o)es$/.test(key)) out.push(key.slice(0, -2));
  if (/(?:zz|ss)es$/.test(key)) out.push(key.slice(0, -3)); // quizzes, gasses
  for (const [plural, single] of IRREGULAR) swap(plural, single);
  return out.filter((s) => s.length >= 3);
}

/** Optimal string alignment distance (adjacent swaps cost 1); anything above `max` returns max + 1. */
function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      let d = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, before[j - 2]! + 1);
      row.push(d);
    }
    before = prev;
    prev = row;
  }
  return Math.min(prev[b.length]!, max + 1);
}

/** True when `typed` is `key` with one letter doubled. */
const isStutter = (typed: string, key: string): boolean =>
  [...typed].some((c, i) => c === typed[i + 1] && typed.slice(0, i) + typed.slice(i + 1) === key);

/** Edit distance from a typed form to a known key if it is a believable typo, else Infinity. */
function typoDistance(typed: string, key: string): number {
  const max = typed.length < 5 ? 0 : typed.length < 9 ? 1 : 2;
  if (!max) return Infinity;
  // Numbers are never typos of each other.
  if (typed.replace(/\D/g, '') !== key.replace(/\D/g, '')) return Infinity;
  // Short words are too close to other words ("beard" / "bear"): only a doubled letter passes.
  if (key.length <= 4 && !isStutter(typed, key)) return Infinity;
  // Mid-length words rarely lose their first letter to a typo ("mango" / "tango").
  if (typed.length < 9 && typed[0] !== key[0] && !(typed[0] === key[1] && typed[1] === key[0])) return Infinity;
  const d = distance(typed, key, max);
  return d <= max ? d : Infinity;
}

/** Words players wrap an answer in that the prompt itself does not contain, by a word that it does. */
const CATEGORY: Record<string, readonly string[]> = {
  mountain: ['mount', 'mt'],
  island: ['isle'],
  solar: ['planet', 'moon'],
  space: ['planet'],
  film: ['movie'],
  dance: ['dancing'],
};

/** The words of a prompt that name its category: river, lake, mount. */
function categoryOf(text: string): Set<string> {
  const generic = new Set(['of']);
  for (const word of text.split(/[^\p{L}]+/u).map(normalise)) {
    if (word.length > 2 && word !== 'name') [word, ...(CATEGORY[word] ?? [])].forEach((w) => generic.add(w));
  }
  return generic;
}

/** `typed` without category words at either end ("river thames", "salsa dance"), fewest dropped first. */
function withoutCategory(generic: Set<string>, typed: string): string[] {
  const words = typed.trim().split(/\s+/);
  const isGeneric = (word = '') => [normalise(word), ...singulars(normalise(word))].some((w) => generic.has(w));
  if (normalise(words[0]!) === 'the') words.shift();
  let head = 0;
  let tail = 0;
  while (isGeneric(words[head])) head++;
  while (isGeneric(words[words.length - 1 - tail])) tail++;
  const out: string[] = [];
  for (let drop = 1; drop <= head + tail; drop++) {
    for (let h = Math.min(drop, head); h >= 0 && drop - h <= tail; h--) {
      const rest = normalise(words.slice(h, words.length - (drop - h)).join(' '));
      if (rest) out.push(rest);
    }
  }
  return out;
}

interface Keys {
  all: Map<string, Answer>;
  /** The ones a misspelling may land on. An ordinary word is rarely a slip for something obscure: "chair" is not char, nor "happy" Happa. */
  typos: [string, Answer][];
}
const known = new WeakMap<Prompt, Keys>();

/** Every accepted key of a prompt, best known first. Made once, and it takes a moment: the wide lists run to thousands. */
export function keysOf(prompt: Prompt): Keys {
  let keys = known.get(prompt);
  if (keys) return keys;
  const all = new Map<string, Answer>();
  for (const answer of prompt.answers) for (const name of [answer.text, ...answer.aliases]) all.set(normalise(name), answer);
  const typos = [...all];
  for (const answer of prompt.wide) {
    const famous = answer.tier === 'obvious' || answer.tier === 'likely';
    for (const name of [answer.text, ...answer.aliases]) {
      const key = normalise(name);
      if (all.has(key)) continue;
      // Synonyms in the wide lists come from data, so the player gets back the name they used.
      const own = { text: name, tier: answer.tier, aliases: [] };
      all.set(key, own);
      if (key.length >= (famous ? 6 : 9)) typos.push([key, own]);
    }
  }
  // "hindsight" is hindsight bias, and "elbrus" Mount Elbrus, unless they are answers in their own right
  const generic = categoryOf(prompt.text);
  for (const answer of new Set(all.values())) {
    if (!answer.text.includes(' ') || answer.text.includes(' of ')) continue;
    for (const short of withoutCategory(generic, answer.text)) if (short.length > 2 && !all.has(short)) all.set(short, answer);
  }
  known.set(prompt, (keys = { all, typos }));
  return keys;
}

/** The longest ending that is an answer: "big red wooden spoon" is a wooden spoon. Names do not work this way (New Mexico). */
function headOf(typed: string, keys: Map<string, Answer>): Answer | undefined {
  const words = typed.trim().split(/[\s-]+/);
  const tries = words.slice(1).map((_, i) => words.slice(i + 1));
  // "a bag of rice", "spoon made of wood"
  const cut = words.findIndex((w, i) => i > 0 && /^(?:of|with|for|in|on|from|made)$/i.test(w));
  if (cut > 0) tries.push(...words.slice(0, cut).map((_, i) => words.slice(i, cut)));
  for (const part of tries) {
    const key = normalise(part.join(' '));
    if (key.length < 3) continue;
    const answer = [key, ...singulars(key)].map((k) => keys.get(k)).find((a) => a !== undefined);
    if (answer && answer.text === answer.text.toLowerCase()) return answer;
  }
  return undefined;
}

/** `used` holds the canonical answers already landed in this dive. */
export function grade(prompt: Prompt, typed: string, used: readonly string[]): Grade {
  const input = normalise(typed);
  if (!input) return { kind: 'unknown' };
  const { all: keys, typos } = keysOf(prompt);

  const forms = [input, ...singulars(input)];
  let answer = forms.map((f) => keys.get(f)).find((a) => a !== undefined);
  // The reverse direction: the bank holds a plural and the singular was typed.
  if (input.length > 2) answer ??= ['s', 'es'].map((end) => keys.get(input + end)).find((a) => a !== undefined);

  let corrected = false;
  // Exact only, and ahead of typos: "mount elbrus" is Elbrus, not a misspelling of Mount Elbert.
  answer ??= withoutCategory(categoryOf(prompt.text), typed).map((f) => keys.get(f)).find((a) => a !== undefined);

  if (!answer) {
    let best = Infinity;
    // They run from best known to least, so of two equally close ones the first is the likelier.
    for (const [key, candidate] of typos) {
      const d = Math.min(...forms.map((f) => typoDistance(f, key)));
      if (d < best) [best, answer] = [d, candidate];
    }
    answer ??= headOf(typed, keys);
    corrected = answer !== undefined;
  }
  if (!answer) return { kind: 'unknown' };

  const landed = normalise(answer.text);
  if (used.some((u) => normalise(u) === landed)) return { kind: 'repeat', answer };
  return { kind: 'hit', answer, corrected };
}
