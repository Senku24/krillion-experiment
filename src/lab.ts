/**
 * Development bench, not part of the build.
 * /lab.html?km=700&show=blossom&close=1&t=6&tension=.8&word=axolotl&tier=rare&at=2.4
 */
import { tier as tierOf, type TierId } from './game/types';
import type { LightId } from './world/logos';
import { Stage, type ResidentId } from './world/stage';

const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => Number(q.get(k) ?? d);
const stage = new Stage(document.querySelector('canvas')!, { quality: 'high', reduced: q.has('reduced'), bright: false, avatar: (q.get('light') ?? 'claude') as LightId }, { line() {}, twist() {}, land() {} });
stage.resize(innerWidth, innerHeight, num('dpr', devicePixelRatio));
stage.complete();
stage.hover(num('km', 0), true);
if (q.has('ax')) stage.aim(num('ax', 0.5), num('ay', 0.42));
stage.setTension(num('tension', 0));
if (q.has('fallen')) stage.fallen = num('fallen', 0);
const show = q.get('show') as ResidentId | null;
if (show) stage.invite(show, q.has('close'));
const until = num('t', 0);
if (until) {
  // Software rendering is slow, so only a few of the frames are drawn, each a long step.
  const run = (seconds: number, step: number) => { for (let i = 0; i < seconds / step; i++) stage.render(step); };
  run(until, until / 14);
  const word = q.get('word'), id = (q.get('tier') ?? 'rare') as TierId;
  if (word) { void stage.drop(word, id, tierOf(id).points, num('km', 0)); run(num('at', 2), 0.1); }
  document.title = 'ready';
} else stage.start();
