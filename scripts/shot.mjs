/**
 * Screenshots through a software GPU, tiled into one PNG:
 * node scripts/shot.mjs out.png WIDTHxHEIGHT "/lab.html?km=700&t=6" ["/lab.html?..." ...]
 */
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [out, size, ...paths] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const shots = [];
for (const path of paths) {
  const page = await browser.newPage({ viewport: { width, height } });
  let failed = null;
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver/.test(m.text())) console.log(m.text().slice(0, 900)); });
  page.on('pageerror', (e) => { failed = String(e).slice(0, 1500); });
  await page.goto(`http://localhost:5173${path}`);
  for (let i = 0; i < 160 && !failed && (await page.title()) !== 'ready'; i++) await page.waitForTimeout(250);
  if (failed) { console.log(path, failed); process.exitCode = 1; }
  shots.push((await page.screenshot({ type: 'png' })).toString('base64'));
  await page.close();
}
const columns = Math.min(shots.length, width > height ? 2 : 4);
const sheet = await browser.newPage({ viewport: { width: columns * width, height: Math.ceil(shots.length / columns) * height } });
await sheet.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${columns},${width}px)">${shots.map((s) => `<img src="data:image/png;base64,${s}">`).join('')}`);
await sheet.screenshot({ path: out });
await browser.close();
