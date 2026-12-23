/// <reference types="node" />
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { promptsFor, type Bank } from '../src/game/daily';

const fixture = readFileSync('tests/fixtures/slot.txt', 'utf8');
const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

/** Seven valid slot files, with slot 2 passed through `edit`. */
function build(edit: (text: string) => string = (t) => t, ...flags: string[]) {
  const dir = mkdtempSync(join(tmpdir(), 'longtail-'));
  dirs.push(dir);
  for (let i = 1; i <= 7; i++) {
    const text = fixture.replace('# fixture ', `# fixture-${i} `);
    writeFileSync(join(dir, `slot-${i}.txt`), i === 2 ? edit(text) : text);
  }
  const out = join(dir, 'bank.json');
  const run = spawnSync(process.execPath, ['scripts/build-content.mjs', '--src', dir, '--out', out, ...flags], { encoding: 'utf8' });
  return { status: run.status, stderr: run.stderr, out };
}

test('writes a bank the game can read', () => {
  const { status, stderr, out } = build((t) => t.replace('obvious: ', 'obvious: dragon fruit|pitaya; '));
  expect(stderr).toBe('');
  expect(status).toBe(0);
  const bank = JSON.parse(readFileSync(out, 'utf8')) as Bank;
  const prompts = promptsFor(bank, 1);
  expect(prompts).toHaveLength(7);
  expect(prompts[1]!.answers[0]).toEqual({ text: 'dragon fruit', tier: 'obvious', aliases: ['pitaya'] });
});

test('drops an alias that reads the same as its own answer', () => {
  const { status, stderr, out } = build((t) => t.replace('obvious: ', "obvious: R2-D2|R2D2|artoo; "));
  expect(stderr).toBe('');
  expect(status).toBe(0);
  const bank = JSON.parse(readFileSync(out, 'utf8')) as Bank;
  expect(promptsFor(bank, 1)[1]!.answers[0]).toEqual({ text: 'R2-D2', tier: 'obvious', aliases: ['artoo'] });
});

test('--check writes nothing', () => {
  const { status, out } = build(undefined, '--check');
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
