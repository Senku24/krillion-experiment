import { describe, expect, test } from 'vitest';
import { grade, normalise } from '../src/game/match';
import type { Prompt } from '../src/game/types';

const prompt: Prompt = {
  id: 'p',
  text: 'Name a thing.',
  answers: ([
    'glass', 'bus', 'octopus', 'knife', 'berry', 'horse', 'wolf', 'tomato', 'mouse', 'grapes', 'cookie',
    'bear', 'kiwi', 'mango', 'raspberry', 'strawberry', 'pear', 'peach', 'Austria', 'Niger', 'C', 'C++',
    'apollo 11', 'planet', 'planes', 'crème brûlée', 'salt & pepper',
  ].map((text) => ({ text, tier: 'likely' as const, aliases: [] as string[] })))
    .concat([{ text: 'dragon fruit', tier: 'likely', aliases: ['pitaya'] }]),
};

const landsOn = (typed: string) => {
  const g = grade(prompt, typed, []);
  return g.kind === 'hit' ? `${g.answer.text}${g.corrected ? '~' : ''}` : g.kind;
};

describe('grade', () => {
  test.each([
    ['  The GLASS. ', 'glass'], ['a horse', 'horse'], ['Creme-Brulee', 'crème brûlée'], ['salt and pepper', 'salt & pepper'],
    ['dragonfruit', 'dragon fruit'], ['Pitaya', 'dragon fruit'], ['c++', 'C++'], ['c', 'C'],
  ])('normalises %j', (typed, answer) => expect(landsOn(typed)).toBe(answer));

  test.each([
    ['glasses', 'glass'], ['buses', 'bus'], ['octopuses', 'octopus'], ['octopi', 'octopus'], ['knives', 'knife'],
    ['berries', 'berry'], ['wolves', 'wolf'], ['tomatoes', 'tomato'], ['mice', 'mouse'], ['cookies', 'cookie'],
    ['horses', 'horse'], ['grape', 'grapes'],
  ])('plural %j is not a correction', (typed, answer) => expect(landsOn(typed)).toBe(answer));

  test.each([
    ['mnago', 'mango~'], ['rasberry', 'raspberry~'], ['rasberries', 'raspberry~'], ['strawbrry', 'strawberry~'],
    ['stawbery', 'unknown'], ['stawberry', 'strawberry~'], ['kiwii', 'kiwi~'],
  ])('typo %j', (typed, result) => expect(landsOn(typed)).toBe(result));

  test.each([
    'gla', 'bu', 'mose', // too short
    'beard', 'tango', 'Nigeria', // other real words
    'apollo 13', // another number
    'planez', // equally close to two answers
    '', '  the  ',
  ])('refuses %j', (typed) => expect(landsOn(typed)).toBe('unknown'));

  test('an exact answer is never corrected to a neighbour', () => {
    expect(landsOn('pear')).toBe('pear');
    expect(grade(prompt, 'planet', ['planet']).kind).toBe('repeat');
  });

  test('repeats are caught through any spelling', () => {
    for (const typed of ['pitayas', 'dragon frut']) expect(grade(prompt, typed, ['dragon fruit']).kind).toBe('repeat');
  });

  test('normalise keeps a lone article and A+', () => {
    expect(normalise('a')).toBe('a');
    expect(normalise('A+')).toBe('aplus');
  });
});
