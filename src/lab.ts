/** Development bench: `/lab.html?km=700&show=blossom&t=6&speed=0`. Not part of the build. */
import { Stage } from './world/stage';

const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => Number(q.get(k) ?? d);
const stage = new Stage(document.querySelector('canvas')!);
stage.resize(innerWidth * num('dpr', devicePixelRatio), innerHeight * num('dpr', devicePixelRatio));
Object.assign(stage.view, { km: num('km', 0), speed: num('speed', 0.4), light: num('light', 1), tension: num('tension', 0) });
const show = q.get('show');
if (show) stage.resident = { id: show, fade: num('fade', 1), at: [num('x', 1.6), num('y', 1.2), num('z', -4)] };
const until = num('t', 0);
if (until) {
  // Software rendering is slow: draw only the last frames, but let the clocks run.
  const steps = 12;
  for (let i = 0; i < steps; i++) stage.render(until / steps);
  document.title = 'ready';
} else {
  let last = performance.now();
  const loop = (now: number) => { stage.render(Math.min(0.05, (now - last) / 1000)); last = now; requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
}
