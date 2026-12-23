import { Sound } from './audio';
import { ui } from './content/story';
import type { Bank } from './game/daily';
import { createStore } from './game/store';
import { App, avatarOf, resolveMotion } from './ui/app';
import { $ } from './ui/dom';
import './ui/style.css';
import { Stage } from './world/stage';
import { FlatWorld, type World } from './world/world';

const store = createStore(), sound = new Sound(), canvas = $<HTMLCanvasElement>('#sea');
const bank = import('./content/bank.json').then((m) => m.default as unknown as Bank);
bank.catch(() => {}); // reported when somebody presses Dive

function notice(text: string): void {
  $('#notice').textContent = text;
}

function flat(error: unknown): void {
  console.warn(error);
  document.documentElement.classList.add('flat');
  notice(ui.errors.noWebGL);
}

function makeWorld(): World {
  const s = store.settings(), events = App.events(sound);
  try {
    const stage = new Stage(canvas, { quality: s.quality, reduced: resolveMotion(s), bright: s.bright, avatar: avatarOf(s) }, events);
    stage.onFail = flat;
    return stage;
  } catch (error) {
    flat(error);
    return new FlatWorld(events);
  }
}

const world = makeWorld();
const app = new App(world, sound, bank, store);
if (store.volatile) notice(ui.errors.storageBlocked);

const fit = () => { world.resize(canvas.clientWidth, canvas.clientHeight, devicePixelRatio || 1); app.layout(); };
new ResizeObserver(fit).observe(canvas);
visualViewport?.addEventListener('resize', () => app.layout());
visualViewport?.addEventListener('scroll', () => app.layout());
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => app.changed(store.settings()));
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); notice(ui.errors.contextLost); });

fit();
world.start();
document.documentElement.classList.add('ready');
