import { expect, test } from 'vitest';
import { Governor } from '../src/world/governor';

/** Runs `seconds` of frames whose length depends on the scale, as a display with vsync would show them. */
function run(g: Governor, seconds: number, cost: (scale: number) => number): void {
  for (let t = 0; t < seconds;) {
    const dt = Math.ceil((cost(g.scale) * 60) - 1e-6) / 60;
    g.frame(dt);
    t += dt;
  }
}

test('a slow GPU gets fewer pixels until it keeps up', () => {
  const g = new Governor();
  run(g, 30, (s) => 0.028 * s * s);
  expect(g.scale).toBeLessThan(0.8);
  expect(0.028 * g.scale ** 2).toBeLessThan(1 / 60);
});

test('a display capped at 30 fps keeps its resolution', () => {
  const g = new Governor();
  run(g, 60, () => 1 / 30);
  expect(g.scale).toBe(1);
});
