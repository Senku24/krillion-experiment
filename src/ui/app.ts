/**
 * The whole interface. Game state lives in one DiveState, saved on every change; the screens are drawn from it.
 * The picture and the sound are told what happened and never asked.
 */
import type { Sound, Voice } from '../audio';
import { facts, found, lines, logs, premise, ui, type FoundId } from '../content/story';
import { index, load } from '../content/bank';
import { dailyCode, dayNumber, deal, decode, msToNextDive, remember } from '../game/deal';
import * as dive from '../game/dive';
import type { DiveState } from '../game/dive';
import { keysOf } from '../game/match';
import { shareText } from '../game/share';
import type { Settings, Store } from '../game/store';
import { KM_PER_POINT, ROUNDS, TIERS, tier, type Mark, type Prompt, type TierId } from '../game/types';
import { LIGHTS, type LightId } from '../world/logos';
import type { ResidentId, StageEvents } from '../world/stage';
import type { World } from '../world/world';
import { $, fill, h, number } from './dom';
import { dateOf, openDaily, openHowto, openLogs, openSettings, rules, type SheetHost } from './sheets';

/** The picture starts just under the surface; the count starts at nought. */
const UNDER = 120;
const LINE_NAMES: readonly TierId[] = ['likely', 'uncommon', 'rare', 'strange', 'longtail'];

const pickLine = (id: TierId, seed: number): string => lines[id][seed % lines[id].length]!;

function finder(km: number): FoundId {
  if (km < 200) return 'nothing';
  if (km < 1200) return 'blossom';
  if (km < 2600) return 'whale';
  if (km < 3700) return 'twins';
  return km < 5000 ? 'ring' : 'longtail';
}

function residentAt(km: number, round: number): ResidentId {
  if (km < 1200) return 'blossom';
  if (km < 3000) return 'whale';
  if (km < 5000) return round % 2 ? 'twins' : 'ring';
  return 'longtail';
}

export function resolveMotion(s: Settings): boolean {
  return s.reducedMotion === 'on' || (s.reducedMotion === 'auto' && matchMedia('(prefers-reduced-motion: reduce)').matches);
}

export const avatarOf = (s: Settings): LightId => (Object.hasOwn(LIGHTS, s.avatar) ? (s.avatar as LightId) : 'claude');

/** `/?d=code` opens the dive a friend shared. */
function sharedCode(): string | null {
  const code = new URLSearchParams(location.search).get('d');
  return code && decode(index, code) ? code : null;
}

export class App implements SheetHost {
  private state!: DiveState;
  private prompts: Prompt[] = [];
  private screen: 'title' | 'intro' | 'round' | 'fall' | 'landing' | 'end' = 'title';
  private field: HTMLInputElement | null = null;
  private early = false;
  private lastSecond = -1;
  private timer = 0;
  private starting = false;
  private clockEls: { bar: HTMLElement; left: HTMLElement; status: HTMLElement } | null = null;
  private labels: HTMLElement[] = [];
  private counter = 0;
  private sent = sharedCode();
  /** The free dive that comes next, already on its way down the wire. */
  private ready: { code: string; prompts: Promise<Prompt[]> } | null = null;

  private main = $('#screen');
  private depth = $('#depth');
  private marks = $('#marks');
  private live = $('#live');
  private strata = $('#strata');
  private mute = $<HTMLButtonElement>('#mute');

  constructor(private world: World, private sound: Sound, readonly store: Store) {
    world.onFrame = (dt) => this.frame(dt);
    this.labels = LINE_NAMES.map((id) => {
      const el = h('li', { class: `t-${id}` }, tier(id).name);
      this.strata.append(el);
      return el;
    });
    this.mute.addEventListener('click', () => this.changed(store.saveSettings({ muted: !store.settings().muted })));
    $('#open-settings').addEventListener('click', () => { this.click(); openSettings(this); });
    $('#open-daily').addEventListener('click', () => { this.click(); openDaily(this); });
    $('#open-logs').addEventListener('click', () => { this.click(); openLogs(this); });
    $('#open-howto').addEventListener('click', () => { this.click(); openHowto(this); });
    $('#home').addEventListener('click', () => { this.click(); this.title(); });
    $('#dive').addEventListener('click', () => this.free());
    setInterval(() => this.clock(), 100);
    addEventListener('keydown', (e) => this.key(e));
    document.addEventListener('pointerdown', (e) => {
      if (this.screen === 'fall' && !(e.target as Element).closest('button, dialog')) this.world.skip();
    });
    this.changed(store.settings());
    this.title();
  }

  /** What the picture reports back during a fall. */
  static events(sound: Sound): StageEvents {
    return {
      // the last line jumps to the top note, which never resolves
      line: (step) => sound.cue('line', { step: step === LINE_NAMES.length - 1 ? 6 : step, tier: LINE_NAMES[step] }),
      twist: (id) => sound.cue(id === 'overfit' ? 'overfit' : 'longtail'),
      land: (id) => { if (id !== 'overfit' && id !== 'longtail') sound.cue(id === 'miss' ? 'miss' : 'land', { tier: id }); },
    };
  }

  // ---- shared --------------------------------------------------------------------------------------

  click(): void {
    this.sound.unlock();
    this.sound.cue('ui');
  }

  changed(s: Settings): void {
    this.sound.setMuted(s.muted);
    this.sound.setVolume(s.volume);
    this.mute.setAttribute('aria-pressed', String(!s.muted));
    this.mute.textContent = `${ui.settings.sound.label} ${(s.muted ? ui.settings.off : ui.settings.on).toLowerCase()}`;
    this.world.configure({ quality: s.quality, reduced: resolveMotion(s), bright: s.bright, avatar: avatarOf(s) });
    document.documentElement.classList.toggle('still', resolveMotion(s));
    document.documentElement.style.setProperty('--ember', LIGHTS[avatarOf(s)].accent);
  }

  openDay(day: number): void {
    this.sound.unlock();
    // a daily dive begun before midnight is still that day's dive
    const mode = day === this.today || this.store.loadRun('daily')?.day === day ? 'daily' : 'archive';
    void this.begin(mode, day, dailyCode(index, day));
  }

  /** Carries on with the dive in hand, or starts the one a friend sent, or a new one. */
  private free(): void {
    this.sound.unlock();
    const run = this.unfinished();
    void this.begin('free', run?.day ?? this.today, run?.code ?? this.prepare().code);
  }

  private get today(): number {
    return dayNumber(new Date());
  }

  private unfinished(): DiveState | null {
    const run = this.store.loadRun('free');
    return run && run.phase !== 'done' && (!this.sent || run.code === this.sent) && decode(index, run.code) ? run : null;
  }

  private prepare(): { code: string; prompts: Promise<Prompt[]> } {
    if (!this.ready) {
      const code = this.sent ?? deal(index, this.store.dealt()), prompts = load(code);
      prompts.catch(() => {}); // reported when somebody presses Dive
      this.ready = { code, prompts };
    }
    return this.ready;
  }

  private show(screen: App['screen'], ...nodes: Node[]): void {
    this.screen = screen;
    document.documentElement.dataset.screen = screen;
    clearTimeout(this.timer);
    if (screen !== 'round') { this.field = null; this.clockEls = null; this.world.setTension(0); }
    this.main.replaceChildren(...nodes);
    this.main.scrollTop = 0;
    this.layout();
    this.drawMarks();
  }

  private say(text: string): void {
    this.live.textContent = text;
  }

  private put(next: DiveState): void {
    if (next === this.state) return;
    this.state = next;
    this.store.saveRun(next);
  }

  private get prompt(): Prompt {
    return this.prompts[this.state.round]!;
  }

  /** Points banked before the round in play. */
  private get banked(): number {
    const { marks, phase } = this.state;
    return (phase === 'falling' ? marks.slice(0, -1) : marks).reduce((sum, m) => sum + m.points, 0);
  }

  private drawMarks(): void {
    const playing = this.screen !== 'title' && this.screen !== 'intro' && this.screen !== 'end';
    this.marks.replaceChildren(...(playing ? Array.from({ length: ROUNDS }, (_, i) => {
      const m = this.state.marks[i], hidden = this.state.phase === 'falling' && i === this.state.round;
      return h('li', { class: m && !hidden ? `mark m-${m.tier} t-${m.tier}` : i === this.state.round ? 'mark now' : 'mark blank' });
    }) : []));
    this.marks.setAttribute('aria-label', playing ? fill(ui.round.counter, { n: this.state.round + 1, total: ROUNDS }) : '');
  }

  // ---- title ---------------------------------------------------------------------------------------

  private title(): void {
    const back = this.screen !== 'title', streak = this.store.streak(this.today).current, { best } = this.store.totals();
    const run = this.unfinished();
    if (!run) this.prepare();
    $('#dive').textContent = run ? ui.buttons.resume : ui.buttons.dive;
    $('#today').textContent = this.sent ? ui.sent : [
      best ? fill(ui.streak.deepest, { km: number(best) }) : '',
      streak > 1 ? `${ui.streak.label} ${fill(ui.streak.many, { n: streak })}` : '',
    ].filter(Boolean).join(' · ');
    this.world.invite(null);
    this.world.hover(0);
    this.show('title');
    if (back) $('#dive').focus({ preventScroll: true });
  }

  private async begin(mode: dive.Mode, day: number, code: string): Promise<void> {
    if (this.starting) return;
    this.starting = true;
    $('#dive').setAttribute('aria-busy', 'true');
    const ready = this.ready?.code === code ? this.ready.prompts : load(code);
    try { this.prompts = await ready; } catch {
      if (mode === 'free') this.ready = null; // fetch it again next time
      $('#notice').textContent = ui.errors.offline;
      return;
    } finally {
      this.starting = false;
      $('#dive').removeAttribute('aria-busy');
    }
    $('#notice').textContent = '';
    if (mode === 'free') {
      this.ready = this.sent = null;
      if (location.search) history.replaceState(null, '', '/');
    }
    const saved = this.store.loadRun(mode);
    // a finished daily shows its result again; a finished free dive is over
    const keep = saved?.code === code && saved.day === day && (mode !== 'free' || saved.phase !== 'done');
    this.state = keep ? saved : dive.newDive(day, mode, code, this.store.settings().calm);
    this.store.saveDealt(remember(this.store.dealt(), this.prompts.map((p) => p.id)));
    if (this.state.phase === 'idle') {
      this.sound.cue('plunge');
      this.world.hover(UNDER);
      if (!this.store.seen('premise')) return this.intro();
    } else this.world.hover(UNDER + this.banked * KM_PER_POINT);
    this.enter();
  }

  /** The story, once, a line at a time, and then the rules. */
  private intro(): void {
    let i = -1;
    const line = h('p', { class: 'premise' });
    const next = h('button', { type: 'button', class: 'text', onclick: () => step() }, ui.buttons.skip);
    const learn = () => {
      this.store.markSeen('premise');
      const go = h('button', { type: 'button', class: 'main', onclick: () => { this.click(); this.enter(); } }, ui.buttons.dive);
      this.show('intro', h('section', { class: 'block' }, h('h2', {}, ui.buttons.howto), rules(), go));
      go.focus({ preventScroll: true });
    };
    const step = () => {
      clearTimeout(this.timer);
      if (++i >= premise.length) return learn();
      line.textContent = premise[i]!;
      line.classList.remove('rise');
      void line.offsetWidth; // restart the animation
      line.classList.add('rise');
      this.timer = window.setTimeout(step, 3000);
    };
    next.addEventListener('click', learn);
    this.show('intro', h('section', { class: 'block', onclick: (e) => { if (e.target !== next) step(); } }, line, next));
    next.focus({ preventScroll: true });
    step();
  }

  /** Puts up whichever screen the saved state is on. */
  private enter(): void {
    const now = Date.now();
    this.put(dive.landed(dive.tick(dive.start(this.state, now), this.prompt, now)));
    if (this.state.phase === 'done') return this.end();
    if (this.state.phase === 'landed') return this.landing();
    this.round();
  }

  // ---- a round -------------------------------------------------------------------------------------

  private round(): void {
    const { prompt, state } = this;
    const km = this.banked * KM_PER_POINT;
    this.early = false;
    this.lastSecond = -1;
    const input = h('input', {
      type: 'text', id: 'answer', name: 'answer', placeholder: ui.round.placeholder, 'aria-label': ui.round.inputLabel, 'aria-describedby': 'prompt status',
      autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'go', maxlength: 60,
    });
    const submit = h('button', { type: 'submit', class: 'main' }, ui.buttons.submit);
    // keeps the phone keyboard up while the button is pressed
    submit.addEventListener('pointerdown', (e) => e.preventDefault());
    submit.addEventListener('mousedown', (e) => e.preventDefault());
    const bar = h('i'), left = h('span', { class: 'left', 'aria-hidden': 'true' }), status = h('p', { id: 'status', role: 'status' }, state.phase === 'preview' ? ui.round.preview : '');
    const form = h('form', { novalidate: true, onsubmit: (e) => { e.preventDefault(); this.submit(); } }, input, h('div', { class: 'time' }, bar), submit);
    input.addEventListener('input', () => { this.sound.cue('type'); this.gaze(); });
    this.field = input;
    this.clockEls = { bar, left, status };
    this.show('round', h('section', { class: 'block' }, h('h2', { class: 'prompt', id: 'prompt' }, prompt.text), form, h('div', { class: 'under' }, status, left)));
    this.field = input;
    this.clockEls = { bar, left, status };
    input.focus({ preventScroll: true });
    this.world.hover(UNDER + km);
    this.sound.cue('preview');
    setTimeout(() => keysOf(prompt), 400); // now, while nobody is typing, rather than on the first answer
    if (state.round > 0) {
      const id = residentAt(km, state.round);
      this.world.invite(id);
      this.sound.call(id as Voice, 0.5);
    }
    this.gaze();
    this.clock();
  }

  /** The eyes read along. */
  private gaze(): void {
    const f = this.field;
    if (!f) return;
    const box = f.getBoundingClientRect(), at = Math.min(box.width, f.value.length * parseFloat(getComputedStyle(f).fontSize) * 0.52);
    this.world.look[0] = ((box.left + at) / innerWidth) * 2 - 1;
    this.world.look[1] = 1 - (box.top / innerHeight) * 2;
  }

  private submit(): void {
    if (this.screen !== 'round' || !this.field || !this.clockEls) return;
    const typed = this.field.value, { status } = this.clockEls;
    if (!typed.trim()) { status.textContent = ui.round.empty; return; }
    if (this.state.phase === 'preview') { this.early = true; return; }
    const { state, result } = dive.submit(this.state, this.prompt, typed, Date.now());
    this.put(state);
    if (this.state.phase === 'falling') return this.fall(typed, result?.kind === 'hit' && result.corrected);
    if (!result || result.kind === 'hit') return;
    status.textContent = result.kind === 'repeat' ? ui.round.repeat : ui.round.unknown;
    status.classList.remove('nudge');
    void status.offsetWidth;
    status.classList.add('nudge');
    this.sound.cue(result.kind === 'repeat' ? 'repeat' : 'reject');
    this.world.flinch();
    this.field.select();
  }

  private clock(): void {
    if (this.screen !== 'round' || !this.field || !this.clockEls) return;
    const now = Date.now(), before = this.state.phase, typed = this.field.value;
    this.put(dive.tick(this.state, this.prompt, now, typed));
    const { phase, answerEndsAt, previewEndsAt } = this.state;
    if (phase === 'falling') return this.fall(typed, false, true);
    if (phase !== 'answering') return;
    if (before === 'preview') {
      this.clockEls.status.textContent = '';
      if (this.early) { this.submit(); if (this.screen !== 'round') return; }
    }
    const tension = dive.tension(this.state, now), seconds = Math.ceil((answerEndsAt - now) / 1000);
    this.clockEls.bar.style.transform = `scaleX(${Math.max(0, (answerEndsAt - now) / (answerEndsAt - previewEndsAt))})`;
    this.clockEls.left.textContent = String(seconds);
    this.world.setTension(this.state.calm ? 0 : tension ** 1.4);
    if (seconds !== this.lastSecond) {
      if (seconds <= 5 && !this.state.calm) this.sound.cue('tick');
      if (seconds === 10 || seconds === 5) this.say(fill(ui.round.timeLeft, { seconds }));
      this.lastSecond = seconds;
    }
  }

  private fall(typed: string, corrected = false, late = false): void {
    const mark = this.state.marks.at(-1)!;
    const from = UNDER + this.banked * KM_PER_POINT;
    const note = late ? (mark.answer ? ui.round.timeoutWithText : typed.trim() ? ui.round.timeoutUnknown : ui.round.timeout)
      : corrected ? fill(ui.round.countedAs, { answer: mark.answer! }) : '';
    this.field?.blur();
    this.show('fall', h('p', { class: 'note' }, note));
    this.sound.cue('release');
    if (note) this.say(note);
    const { round, code } = this.state;
    void this.world.drop(mark.answer ?? (typed.trim() || '…'), mark.tier, mark.points, from).then(() => {
      if (this.screen !== 'fall' || this.state.round !== round || this.state.code !== code) return;
      this.put(dive.landed(this.state));
      this.landing();
    });
  }

  private landing(): void {
    const { state, prompt } = this, mark = state.marks.at(-1)!;
    const before = this.banked - mark.points, after = this.banked;
    this.world.hover(UNDER + after * KM_PER_POINT);
    const say = (heading: string, wanted: readonly TierId[], count: number) => {
      const options = wanted.flatMap((id) => prompt.answers.filter((a) => a.tier === id && a.text !== mark.answer).slice(0, id === 'longtail' ? 1 : count)).slice(0, count);
      return h('div', {}, h('h3', {}, heading), h('ul', {}, ...options.map((a) => h('li', {}, a.text, h('span', { class: `t-${a.tier}` }, tier(a.tier).name)))));
    };
    const fact = [...facts].reverse().find((f) => f.km <= after * KM_PER_POINT && f.km > before * KM_PER_POINT);
    const last = state.round + 1 >= ROUNDS;
    const next = h('button', { type: 'button', class: 'main', onclick: () => this.next() }, last ? ui.buttons.finish : ui.buttons.next);
    this.show('landing', h('section', { class: 'block' },
      h('p', { class: 'answer' }, mark.answer ?? ui.end.noAnswer),
      h('h2', { class: `tier t-${mark.tier}` }, tier(mark.tier).name, ' ', h('span', {}, fill(ui.reveal.points, { points: mark.points }))),
      h('p', { class: 'line' }, pickLine(mark.tier, (parseInt(state.code, 36) % 997) + state.round * 3)),
      h('div', { class: 'others' }, h('h3', { class: 'wide' }, ui.reveal.couldHaveSaid),
        say(ui.reveal.obviousPicks, ['obvious', 'overfit'], 2), say(ui.reveal.deepPicks, ['longtail', 'strange'], 2)),
      next,
      fact && h('p', { class: 'fact' }, fact.text, ' ', h('a', { href: fact.source, target: '_blank', rel: 'noopener noreferrer' }, ui.buttons.source)),
    ));
    next.focus({ preventScroll: true });
    this.say(`${mark.answer ?? ui.end.noAnswer}. ${tier(mark.tier).name}. ${fill(ui.reveal.points, { points: mark.points })}.`);
  }

  private next(): void {
    if (this.state.phase !== 'landed') return;
    this.sound.unlock();
    const after = dive.next(this.state, Date.now());
    this.put(after);
    if (after.phase !== 'done') return this.round();
    const first = this.store.record(this.state);
    this.sound.cue('found');
    this.end(true, first);
  }

  // ---- the end -------------------------------------------------------------------------------------

  private end(fresh = false, first = false): void {
    const { state } = this, points = dive.score(state), km = points * KM_PER_POINT, id = finder(km), who = found[id];
    this.world.hover(UNDER + km);
    if (id !== 'nothing') { this.world.invite(id, true); if (fresh) this.sound.call(id, 0.1); }
    const daily = state.mode === 'daily', free = state.mode === 'free', streak = this.store.streak(this.today), totals = this.store.totals();
    if (!this.unfinished()) this.prepare();
    const again = h('button', { type: 'button', class: 'main', onclick: () => this.free() }, free ? ui.buttons.again : ui.buttons.random);
    const share = h('button', { type: 'button', class: 'text', onclick: () => void this.share(share) }, ui.buttons.share);
    const log = first ? logs[totals.dives - 1] : undefined;
    const countdown = h('span', { class: 'countdown' });
    const heading = h('h2', { class: 'who', tabindex: '-1' }, who.title);
    this.show('end', h('section', { class: 'block result' },
      !free && h('p', { class: 'quiet' }, fill(ui.daily.banner, { date: dateOf(state.day) })),
      h('p', { class: 'quiet' }, ui.end.heading),
      heading,
      h('p', { class: 'line' }, who.text),
      h('p', { class: 'total' }, fill(ui.end.depth, { km: number(km) })),
      h('p', { class: 'row' }, h('span', { class: 'glyphs', 'aria-hidden': 'true' }, ...state.marks.map((m) => h('span', { class: `mark m-${m.tier} t-${m.tier}` }))), h('span', {}, fill(ui.end.score, { points }))),
      h('div', { class: 'row' }, again, share, h('button', { type: 'button', class: 'text', onclick: () => { this.click(); openDaily(this); } }, ui.buttons.daily),
        h('button', { type: 'button', class: 'text', onclick: () => { this.click(); this.title(); } }, ui.buttons.back)),
      h('p', { class: 'row quiet' },
        h('span', {}, `${ui.streak.label}: ${streak.current > 1 ? fill(ui.streak.many, { n: streak.current }) : streak.current ? ui.streak.one : ui.streak.none}`),
        h('span', {}, fill(ui.streak.deepest, { km: number(totals.best) })),
        daily && h('span', {}, `${ui.countdown.label} `, countdown)),
      log && h('article', { class: 'log' }, h('p', { class: 'quiet' }, ui.end.newLog), h('h3', {}, log.title), h('p', {}, log.text)),
      h('h3', {}, ui.buttons.answers),
      h('p', { class: 'quiet' }, ui.end.answerSheetNote),
      ...state.marks.map((m, i) => this.sheetRow(this.prompts[i]!, m)),
      h('p', { class: 'small' }, ui.footer.disclaimer),
    ));
    heading.focus({ preventScroll: true });
    this.counter = 0;
    if (daily) {
      const paint = () => {
        const s = Math.floor(msToNextDive(new Date()) / 1000), two = (n: number) => String(n).padStart(2, '0');
        countdown.textContent = `${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
        if (this.today !== state.day) countdown.parentElement!.textContent = ui.countdown.ready;
      };
      paint();
      const timer = setInterval(() => (countdown.isConnected ? paint() : clearInterval(timer)), 1000);
    }
    this.say(`${ui.end.heading}: ${who.title}. ${fill(ui.end.depth, { km: number(km) })}.`);
  }

  private sheetRow(prompt: Prompt, mark: Mark): HTMLElement {
    const row = h('details', { class: 'answers' }, h('summary', {}, h('span', {}, prompt.text), h('b', { class: `t-${mark.tier}` }, mark.answer ?? ui.end.noAnswer)));
    // the lists are long, so they are only written out when somebody looks
    row.addEventListener('toggle', () => {
      if (row.childElementCount > 1) return;
      row.append(h('dl', {}, ...[...TIERS].reverse().flatMap(({ id, name }) => {
        const said = prompt.answers.filter((a) => a.tier === id).map((a) => a.text);
        return said.length ? [h('dt', { class: `t-${id}` }, name), h('dd', {}, said.join(', '))] : [];
      })));
    });
    return row;
  }

  private async share(button: HTMLButtonElement): Promise<void> {
    this.click();
    const { mode, day, code, marks } = this.state;
    const text = shareText(mode === 'free' ? '' : day > 0 ? `#${day}` : ui.buttons.daily.toLowerCase(), marks, `${location.origin}/?d=${code}`);
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ text }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; }
    }
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = ui.share.copied;
    } catch {
      const area = h('textarea', { readonly: true, rows: 4, 'aria-label': ui.buttons.share });
      area.value = text;
      button.after(area);
      area.select();
      this.say(ui.share.failed);
      return;
    }
    this.say(ui.share.copied);
    setTimeout(() => { button.textContent = ui.buttons.share; }, 2500);
  }

  // ---- every frame ---------------------------------------------------------------------------------

  private frame(dt: number): void {
    const { world } = this;
    this.sound.update({ zone: world.zone, tension: world.tension, fall: world.fast, light: world.light }, dt);
    const shown = this.screen === 'title' || this.screen === 'intro' ? 0 : Math.max(0, world.km - UNDER);
    if (Math.round(shown) !== this.counter || !this.depth.textContent) {
      this.counter = Math.round(shown);
      this.depth.textContent = fill(ui.reveal.depth, { km: number(this.counter) });
    }
    const spots = world.lineLabels();
    this.labels.forEach((el, i) => {
      const at = spots[i], spot = at && this.screen === 'fall' && at.y * innerHeight > 64 ? at : null; // clear of the bar
      el.style.opacity = spot ? '1' : '0';
      if (spot) { el.style.transform = `translateY(${(spot.y * 100).toFixed(2)}lvh)`; el.classList.toggle('lit', spot.lit); }
    });
  }

  private key(e: KeyboardEvent): void {
    if (e.repeat && e.key === 'Enter') return e.preventDefault(); // a held key must not skip the fall, or the landing after it
    if (e.repeat || document.querySelector('dialog[open]') || (e.target as Element).closest?.('button, a')) return;
    if (this.screen === 'fall' && (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape')) { e.preventDefault(); this.world.skip(); }
  }

  /** Fits the page to what the keyboard leaves, and the light to what the page leaves. */
  layout(): void {
    const view = window.visualViewport, height = view?.height ?? innerHeight, top = view?.offsetTop ?? 0;
    const root = document.documentElement, full = $('#sea').clientHeight || innerHeight;
    root.style.setProperty('--vh', `${height}px`);
    root.style.setProperty('--top', `${top}px`);
    const wide = innerWidth >= 900;
    if (this.screen === 'end') this.world.aim(wide ? 0.72 : 0.5, wide ? 0.62 : 0.37);
    else if (this.screen === 'fall') this.world.aim(0.5, 0.5);
    else if (this.screen === 'landing') this.world.aim(wide ? 0.7 : 0.5, this.state.marks.at(-1)?.tier === 'longtail' ? (wide ? 0.62 : 0.36) : wide ? 0.45 : 0.2);
    else if (this.screen === 'title') this.world.aim(wide ? 0.74 : 0.5, 0.4);
    else if (this.screen === 'intro' && wide) this.world.aim(0.78, 0.45);
    else this.world.aim(0.5, (top + height * (height < 480 ? 0.24 : 0.4)) / full);
    this.gaze();
  }
}
