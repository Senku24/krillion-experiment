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
  wide: [{ text: 'fire engine', tier: 'rare', aliases: ['fire truck'] }, { text: 'mango', tier: 'strange', aliases: [] }, { text: 'New Zealand', tier: 'rare', aliases: [] }],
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
    ['stawbery', 'unknown'], ['planez', 'planet~'], ['stawberry', 'strawberry~'], ['kiwii', 'kiwi~'],
  ])('typo %j', (typed, result) => expect(landsOn(typed)).toBe(result));

  test.each([
    'gla', 'bu', 'mose', // too short
    'beard', 'tango', 'Nigeria', // other real words
    'apollo 13', // another number
    '', '  the  ',
  ])('refuses %j', (typed) => expect(landsOn(typed)).toBe('unknown'));

  test('the wide list gives back the name that was typed, and loses to the hand-written one', () => {
    expect(landsOn('fire trucks')).toBe('fire truck');
    expect(grade(prompt, 'mango', [])).toMatchObject({ answer: { tier: 'likely' } });
  });

  test.each([
    ['big red bus', 'bus~'], ['a glass of water', 'glass~'], ['horse made of wood', 'horse~'], ['rusty kitchen knives', 'knife~'],
    ['old zealand', 'unknown'], ['upper austria', 'unknown'], // names do not work this way
  ])('the head noun counts: %j', (typed, result) => expect(landsOn(typed)).toBe(result));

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

  test.each([
    ['Name a river.', 'Thames', 'River Thames'], ['Name a river.', 'Thames', 'the thames river'],
    ['Name a lake.', 'Victoria', 'lake victoria'], ['Name a mountain.', 'Elbrus', 'Mt. Elbrus'],
    ['Name an island.', 'Skye', 'isle of skye'], ['Name a vitamin.', 'C', 'vitamin c'],
    ['Name a planet, moon or other object in our solar system.', 'Mars', 'planet mars'],
    ['Name a science fiction film.', 'The Matrix', 'matrix movie'], ['Name an ice cream flavour.', 'vanilla', 'vanilla ice cream'],
  ])('%s: %s lands from %j', (text, answer, typed) => {
    const p: Prompt = { id: 'q', text, answers: [answer, 'Mount Elbert'].map((t) => ({ text: t, tier: 'rare', aliases: [] })), wide: [] };
    expect(grade(p, typed, [])).toMatchObject({ kind: 'hit', answer: { text: answer }, corrected: false });
  });

  test('a category word is dropped only at the ends, only for its own prompt, and only onto an exact answer', () => {
    const p: Prompt = { id: 'q', text: 'Name a river.', answers: ['Red River', 'Red', 'Thames'].map((t) => ({ text: t, tier: 'rare', aliases: [] })), wide: [] };
    expect(grade(p, 'red river', [])).toMatchObject({ answer: { text: 'Red River' } });
    for (const typed of ['river', 'river tems', 'lake thames', 'red river thames']) expect(grade(p, typed, []).kind).toBe('unknown');
  });
});
