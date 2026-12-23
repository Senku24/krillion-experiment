/** Regenerates public/og.jpg and the PNG icons from the game itself. Needs `npm run dev` running. */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.addInitScript(() => localStorage.setItem('longtail:settings', JSON.stringify({ v: 1, data: { quality: 'high' } })));
await page.goto('http://localhost:5173/');
await page.waitForSelector('html.ready');
await page.evaluate(() => {
  for (const s of ['#bar', '#title nav', '#title .row', '#notice']) document.querySelector(s).style.display = 'none';
  document.querySelector('#title h1').style.fontSize = '230px';
});
await page.waitForTimeout(7000);
await page.screenshot({ path: 'public/og.jpg', type: 'jpeg', quality: 88 });
const icon = readFileSync('public/icon.svg', 'utf8');
for (const size of [180, 512]) {
  const p = await browser.newPage({ viewport: { width: size, height: size } });
  await p.setContent(`<body style="margin:0">${icon.replace('<svg ', `<svg width="${size}" height="${size}" `)}`);
  await p.screenshot({ path: `public/icon-${size}.png` });
}
await browser.close();
