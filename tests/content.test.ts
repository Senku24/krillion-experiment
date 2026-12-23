/// <reference types="node" />
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import type { Index } from '../src/game/deal';

const fixture = readFileSync('tests/fixtures/slot.txt', 'utf8');
const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

/** Seven valid slot files, with slot 2 passed through `edit`. */
function build(edit: (text: string) => string = (t) => t, wide = '', ...flags: string[]) {
  const dir = mkdtempSync(join(tmpdir(), 'longtail-'));
  dirs.push(dir);
  for (const sub of ['prompts', 'data']) mkdirSync(join(dir, sub));
  writeFileSync(join(dir, 'data/list.txt'), wide);
  for (let i = 1; i <= 7; i++) {
    const text = fixture.replace('# fixture ', `# fixture-${i} `);
    writeFileSync(join(dir, `prompts/slot-${i}.txt`), i === 2 ? edit(text) : text);
  }
  const out = join(dir, 'bank');
  const run = spawnSync(process.execPath, ['scripts/build-content.mjs', '--src', dir, '--out', out, ...flags], { encoding: 'utf8' });
  const read = (file: string) => JSON.parse(readFileSync(join(out, file), 'utf8'));
  return { status: run.status, stderr: run.stderr, out, read };
}

test('writes an index and a file per prompt', () => {
  const { status, stderr, read } = build((t) => t.replace('obvious: ', 'obvious: dragon fruit|pitaya; R2-D2|R2D2|artoo; '));
  expect([status, stderr]).toEqual([0, '']);
  const index = read('index.json') as Index;
  expect(index.map((slot) => slot.map((p) => p.id))).toEqual([1, 2, 3, 4, 5, 6, 7].map((n) => [`fixture-${n}`]));
  // an alias that reads the same as its own answer is dropped
  expect(read('prompts/fixture-2.json').a.obvious).toMatch(/^dragon fruit\|pitaya;R2-D2\|artoo;/);
});

test('wide lists fill in behind the hand-written one, which wins', () => {
  const { status, stderr, read } = build((t) => t.replace('obvious: ', 'obvious: dragon fruit|pitaya; '),
    '# fixture-2\nrare: Dragonfruit|strawberry pear; medlar|open-arse\nstrange: medlar; loquat\n');
  expect([status, stderr]).toEqual([0, '']);
  const { a, w } = read('prompts/fixture-2.json');
  expect(a.obvious).toMatch(/^dragon fruit\|pitaya\|strawberry pear;/);
  expect(w).toEqual({ rare: 'medlar|open-arse', strange: 'loquat' });
});

test('--check writes nothing', () => {
  const { status, out } = build(undefined, '', '--check');
  expect(status).toBe(0);
  expect(existsSync(out)).toBe(false);
});

test.each([
  ['bad header', (t: string) => t.replace('Name a fixture.', 'Pick a fixture'), /slot-2\.txt:1: bad header/],
  ['duplicate id', (t: string) => t.replace('fixture-2', 'fixture-1'), /slot-2\.txt:1: duplicate prompt id/],
  ['unknown tier', (t: string) => `${t}epic: zebra\n`, /slot-2\.txt:9: unknown tier "epic"/],
  ['collision across spellings', (t: string) => t.replace('obvious: ', 'obvious: Ice-Cream; ').replace('rare: ', 'rare: the icecream; '), /slot-2\.txt:6: "the icecream" collides with "Ice-Cream" on line 2/],
  ['thin tier', (t: string) => t.replace(/longtail: .*/, ''), /slot-2\.txt:1: fixture-2: longtail has 0/],
  ['odd character', (t: string) => t.replace('obvious: ', 'obvious: zero\u200bwidth; '), /slot-2\.txt:2: odd character U\+200B/],
])('rejects %s and writes nothing', (_, edit, message) => {
  const { status, stderr, out } = build(edit);
  expect(status).toBe(1);
  expect(stderr).toMatch(message);
  expect(existsSync(out)).toBe(false);
});
