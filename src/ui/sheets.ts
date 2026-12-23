/** The dialogs: how to play, archive, logs, settings. */
import { howto, logs, ui } from '../content/story';
import { dayNumber } from '../game/daily';
import type { Settings, Store } from '../game/store';
import { KM_PER_POINT } from '../game/types';
import { AVATARS, type LogoId } from '../world/logos';
import { fill, h, number } from './dom';

export interface SheetHost {
  store: Store;
  openArchive(day: number): void;
  changed(settings: Settings): void;
  click(): void;
}

/** Days on offer before the first public dive, so the archive is never empty. */
const REHEARSALS = 14;
const DAY = 86_400_000;

export const dateOf = (day: number): string =>
  new Date(Date.now() + (day - dayNumber(new Date())) * DAY).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });

export function openSheet(title: string, host: SheetHost, body: (close: () => void) => Node[]): void {
  const back = document.activeElement as HTMLElement | null;
  const dialog = h('dialog', { class: 'sheet', 'aria-label': title });
  const close = () => dialog.close();
  dialog.append(
    h('header', {}, h('h2', {}, title), h('button', { type: 'button', class: 'text', onclick: () => { host.click(); close(); } }, ui.buttons.close)),
    h('div', { class: 'sheet-body' }, ...body(close)),
  );
  dialog.addEventListener('click', (e) => { if (e.target === dialog) close(); });
  dialog.addEventListener('close', () => { dialog.remove(); back?.focus({ preventScroll: true }); });
  document.body.append(dialog);
  dialog.showModal();
}

export const rules = (): HTMLElement => h('ul', { class: 'rules' }, ...howto.map((line) => h('li', {}, line)));

export function openHowto(host: SheetHost): void {
  openSheet(ui.buttons.howto, host, () => [rules(), h('p', { class: 'quiet' }, h('a', { href: '/faq/' }, ui.buttons.faq))]);
}

export function openArchive(host: SheetHost): void {
  const today = dayNumber(new Date()), history = host.store.history(), run = host.store.loadRun('archive');
  openSheet(ui.archive.heading, host, (close) => [
    h('p', { class: 'quiet' }, ui.archive.note),
    h('ul', { class: 'days' }, ...Array.from({ length: Math.min(60, today - 1 + REHEARSALS) }, (_, i) => {
      const day = today - 1 - i, past = history[day];
      const state = past ? fill(ui.archive.played, { km: number(past.score * KM_PER_POINT) })
        : run?.day === day && run.phase !== 'idle' ? ui.archive.inProgress : ui.archive.unplayed;
      return h('li', {}, h('button', { type: 'button', onclick: () => { close(); host.openArchive(day); } }, h('span', {}, dateOf(day)), h('span', { class: 'quiet' }, state)));
    })),
  ]);
}

export const unlockedLogs = (store: Store): number => Math.min(logs.length, Object.keys(store.history()).length);

export function openLogs(host: SheetHost): void {
  const open = unlockedLogs(host.store);
  openSheet(ui.logs.heading, host, () => [
    h('p', { class: 'quiet' }, open ? `${ui.logs.note} ${fill(ui.logs.progress, { n: open })}.` : ui.logs.empty),
    h('ol', { class: 'logs' }, ...logs.map((log) => (log.id <= open
      ? h('li', {}, h('h3', {}, log.title), h('p', {}, log.text))
      : h('li', { class: 'quiet' }, fill(ui.logs.locked, { n: log.id }))))),
  ]);
}

const slide = (label: string, value: number, change: (value: number) => void): HTMLElement => {
  const input = h('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(value) });
  input.addEventListener('input', () => change(Number(input.value)));
  return h('label', { class: 'setting' }, h('b', {}, label), input);
};

export function openSettings(host: SheetHost): void {
  const { store } = host, copy = ui.settings;
  openSheet(copy.heading, host, () => {
    const save = (patch: Partial<Settings>) => { host.changed(store.saveSettings(patch)); host.click(); };
    const toggle = (text: { label: string; help: string }, on: boolean, set: (on: boolean) => void) => {
      const box = h('input', { type: 'checkbox', role: 'switch', checked: on });
      box.addEventListener('change', () => set(box.checked));
      return h('label', { class: 'setting' }, h('span', {}, h('b', {}, text.label), h('small', {}, text.help)), box);
    };
    const pick = <T extends string>(text: { label: string; help: string }, value: T, options: readonly (readonly [T, string])[], set: (v: T) => void) => {
      const select = h('select', {}, ...options.map(([id, name]) => h('option', { value: id, selected: id === value }, name)));
      select.addEventListener('change', () => set(select.value as T));
      return h('label', { class: 'setting' }, h('span', {}, h('b', {}, text.label), h('small', {}, text.help)), select);
    };
    const s = store.settings();
    const still = s.reducedMotion === 'on' || (s.reducedMotion === 'auto' && matchMedia('(prefers-reduced-motion: reduce)').matches);
    const erase = h('button', { type: 'button', class: 'text' }, copy.reset.label);
    let armed = false;
    erase.addEventListener('click', () => {
      if (!armed) { armed = true; erase.textContent = copy.resetConfirm; return; }
      store.erase();
      location.reload();
    });
    return [
      toggle(copy.sound, !s.muted, (on) => save({ muted: !on })),
      slide(copy.volume.label, s.volume, (volume) => save({ volume })),
      toggle(copy.calmClock, s.calm, (calm) => save({ calm })),
      toggle(copy.reducedMotion, still, (on) => save({ reducedMotion: on ? 'on' : 'off' })),
      toggle(copy.light, s.bright, (bright) => save({ bright })),
      pick(copy.quality, s.quality, [['auto', copy.qualityOptions.auto], ['low', copy.qualityOptions.low], ['high', copy.qualityOptions.high]], (quality) => save({ quality })),
      pick<LogoId>(copy.avatar, s.avatar as LogoId, AVATARS, (avatar) => save({ avatar })),
      h('div', { class: 'setting' }, h('span', {}, erase, h('small', {}, copy.reset.help))),
    ];
  });
}
