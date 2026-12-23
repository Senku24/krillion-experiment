// Compiles content/prompts/slot-N.txt into src/content/bank.json. Format: content/README.md.
// Usage: build-content.mjs [--check] [--src <dir>] [--out <file>]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { normalise } from '../src/game/match.ts';

const SLOTS = 7;
const MINIMUM = { obvious: 3, overfit: 3, likely: 12, uncommon: 20, rare: 20, strange: 12, longtail: 1 };
const MINIMUM_TOTAL = 60;
// Latin letters, digits and plain punctuation. Curly quotes, dashes, tabs, non-breaking and zero-width characters all fail.
const ODD = /[^\p{Script=Latin}\p{M}0-9 '\-.,&!?+#/():"%°]/u;

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { values } = parseArgs({ options: { check: { type: 'boolean' }, src: { type: 'string' }, out: { type: 'string' } } });
const src = resolve(values.src ?? join(root, 'content/prompts'));
const out = resolve(values.out ?? join(root, 'src/content/bank.json'));

const errors = [];
const ids = new Map(); // id -> where it was first seen

function parseSlot(file) {
  const name = relative(process.cwd(), file);
  if (!existsSync(file)) {
    errors.push(`${name}:1: missing slot file`);
    return [];
  }
  const prompts = [];
  let prompt = null;

  const finish = () => {
    if (!prompt) return;
    const { id, line, a } = prompt;
    let total = 0;
    for (const [tier, minimum] of Object.entries(MINIMUM)) {
      const count = a[tier]?.length ?? 0;
      total += count;
      if (count < minimum) errors.push(`${name}:${line}: ${id}: ${tier} has ${count} answers, needs ${minimum}`);
    }
    if (total < MINIMUM_TOTAL) errors.push(`${name}:${line}: ${id}: ${total} answers in total, needs ${MINIMUM_TOTAL}`);
  };

  readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trimEnd();
    const at = `${name}:${i + 1}`;
    if (!line) return;
    const odd = ODD.exec(line.replace(/[|;]/g, ''));
    if (odd) errors.push(`${at}: odd character U+${odd[0].codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`);

    if (line.startsWith('#')) {
      finish();
      const header = /^# ([a-z0-9]+(?:-[a-z0-9]+)*) \| (Name\b.*\.)$/.exec(line);
      // A bad header still opens a prompt, so its tier lines do not cascade into more errors.
      const [id, text] = header ? [header[1], header[2]] : [`line-${i + 1}`, ''];
      if (!header) errors.push(`${at}: bad header, expected "# kebab-id | Name something."`);
      else if (ids.has(id)) errors.push(`${at}: duplicate prompt id "${id}", first at ${ids.get(id)}`);
      else ids.set(id, at);
      prompt = { id, text, line: i + 1, a: {}, keys: new Map() };
      prompts.push(prompt);
      return;
    }

    const row = /^([a-z]+):(.*)$/.exec(line);
    if (!row) return void errors.push(`${at}: expected "tier: answer; answer"`);
    const [, tier, list] = row;
    if (!prompt) return void errors.push(`${at}: answers before the first header`);
    if (!Object.hasOwn(MINIMUM, tier)) return void errors.push(`${at}: unknown tier "${tier}"`);
    if (prompt.a[tier]) return void errors.push(`${at}: ${tier} listed twice for ${prompt.id}`);
    prompt.a[tier] = list.split(';').map((entry) => {
      const own = new Set();
      return entry.split('|').map((n) => n.trim()).filter((answer) => {
        const key = normalise(answer);
        // An alias that reads the same as its own answer adds nothing and harms nothing.
        if (key && own.has(key)) return false;
        own.add(key);
        const other = prompt.keys.get(key);
        if (!key) errors.push(`${at}: empty answer or alias`);
        else if (other) errors.push(`${at}: "${answer}" collides with "${other.answer}" on line ${other.line}`);
        else prompt.keys.set(key, { answer, line: i + 1 });
        return true;
      });
    });
  });
  finish();
  if (!prompts.length) errors.push(`${name}:1: no prompts`);
  return prompts.map(({ id, text, a }) => ({ id, text, a }));
}

const slots = Array.from({ length: SLOTS }, (_, i) => parseSlot(join(src, `slot-${i + 1}.txt`)));

if (errors.length) {
  console.error(`${errors.join('\n')}\n${errors.length} content error(s)`);
  process.exitCode = 1;
} else {
  if (!values.check) {
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, JSON.stringify({ slots }));
  }
  console.log(`content ok: ${slots.flat().length} prompts`);
}
