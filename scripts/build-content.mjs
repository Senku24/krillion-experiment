// Compiles content/ into src/content/bank/: index.json plus one file per prompt. Format: content/README.md.
// Usage: build-content.mjs [--check] [--src <dir>] [--out <dir>]
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { normalise } from '../src/game/match.ts';

const SLOTS = 7;
const MINIMUM = { obvious: 3, overfit: 3, likely: 12, uncommon: 20, rare: 20, strange: 12, longtail: 1 };
const MINIMUM_TOTAL = 60;
/** Tiers a wide list may use. The trap and the gems are chosen by hand. */
const WIDE = ['obvious', 'likely', 'uncommon', 'rare', 'strange'];
// Latin letters, digits and plain punctuation. Curly quotes, dashes, tabs, non-breaking and zero-width characters all fail.
const ODD = /[^\p{Script=Latin}\p{M}0-9 '\-.,&!?+#/():"%°]/u;

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { values } = parseArgs({ options: { check: { type: 'boolean' }, src: { type: 'string' }, out: { type: 'string' } } });
const src = resolve(values.src ?? join(root, 'content'));
const out = resolve(values.out ?? join(root, 'src/content/bank'));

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
      const own = new Set(), names = [];
      for (const answer of entry.split('|').map((n) => n.trim())) {
        const key = normalise(answer);
        // An alias that reads the same as its own answer adds nothing and harms nothing.
        if (key && own.has(key)) continue;
        own.add(key);
        const other = prompt.keys.get(key);
        if (!key) errors.push(`${at}: empty answer or alias`);
        else if (other) errors.push(`${at}: "${answer}" collides with "${other.answer}" on line ${other.line}`);
        else prompt.keys.set(key, { answer, line: i + 1, names });
        names.push(answer);
      }
      return names;
    });
  });
  finish();
  if (!prompts.length) errors.push(`${name}:1: no prompts`);
  return prompts;
}

const slots = Array.from({ length: SLOTS }, (_, i) => parseSlot(join(src, 'prompts', `slot-${i + 1}.txt`)));
// a dive's code has one base-36 digit per slot
slots.forEach((slot, i) => { if (slot.length > 36) errors.push(`slot-${i + 1}.txt: ${slot.length} prompts, at most 36`); });
const prompts = new Map(slots.flat().map((p) => [p.id, p]));

/** Accepted but never shown. Anything the hand-written list, or an earlier file, already covers is dropped without a word. */
function widen(file) {
  const name = relative(process.cwd(), file);
  let prompt = null;
  readFileSync(file, 'utf8').split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim(), at = `${name}:${i + 1}`;
    if (!line) return;
    if (line.startsWith('#')) {
      prompt = prompts.get(line.slice(1).trim());
      if (!prompt) errors.push(`${at}: no prompt called "${line.slice(1).trim()}"`);
      return;
    }
    const [, tier, list] = /^([a-z]+):(.*)$/.exec(line) ?? [];
    if (!WIDE.includes(tier)) return void errors.push(`${at}: expected one of ${WIDE.join(', ')}`);
    const odd = ODD.exec(list.replace(/[|;]/g, ''));
    if (odd) errors.push(`${at}: odd character "${odd[0]}" near "${list.slice(Math.max(0, odd.index - 12), odd.index + 12)}"`);
    if (!prompt) return;
    const kept = ((prompt.w ??= {})[tier] ??= []);
    for (const entry of list.split(';')) {
      const names = entry.split('|').map((n) => n.trim()).filter((n) => normalise(n));
      // One known name means the thing is known: its other names join the entry that has it.
      const known = names.map((n) => prompt.keys.get(normalise(n))?.names).find(Boolean);
      const fresh = names.filter((n) => !prompt.keys.has(normalise(n)));
      if (!fresh.length) continue;
      const target = known ?? [];
      for (const n of fresh) {
        if (prompt.keys.has(normalise(n))) continue;
        prompt.keys.set(normalise(n), { answer: n, line: i + 1, names: target });
        target.push(n);
      }
      if (!known) kept.push(target);
    }
  });
}

// Hand-written extras first, so their tiers win over the ones worked out from data.
for (const folder of ['extra', 'data']) {
  const dir = join(src, folder);
  if (existsSync(dir)) readdirSync(dir).filter((f) => f.endsWith('.txt')).sort().forEach((f) => widen(join(dir, f)));
}

const pack = (tiers = {}) => Object.fromEntries(Object.entries(tiers).filter(([, list]) => list.length).map(([tier, list]) => [tier, list.map((names) => names.join('|')).join(';')]));
const size = (tiers = {}) => Object.values(tiers).reduce((n, list) => n + list.length, 0);

if (errors.length) {
  console.error(`${errors.join('\n')}\n${errors.length} content error(s)`);
  process.exitCode = 1;
} else {
  if (!values.check) {
    rmSync(out, { recursive: true, force: true });
    mkdirSync(join(out, 'prompts'), { recursive: true });
    writeFileSync(join(out, 'index.json'), JSON.stringify(slots.map((slot) => slot.map(({ id, text }) => ({ id, text })))));
    for (const { id, a, w } of prompts.values()) writeFileSync(join(out, 'prompts', `${id}.json`), JSON.stringify({ a: pack(a), w: pack(w) }));
  }
  const all = [...prompts.values()], total = all.reduce((n, p) => n + size(p.a) + size(p.w), 0);
  const thin = all.toSorted((x, y) => size(x.a) + size(x.w) - size(y.a) - size(y.w)).slice(0, 5).map((p) => `${p.id} ${size(p.a) + size(p.w)}`);
  console.log(`content ok: ${all.length} prompts, ${total} answers. Thinnest: ${thin.join(', ')}`);
}
