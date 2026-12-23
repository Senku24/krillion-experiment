/**
 * Screenshots through a software GPU, tiled into one PNG:
 * node scripts/shot.mjs out.png WIDTHxHEIGHT "/lab.html?km=700&t=6" ["/lab.html?..." ...]
 * Tiles are drawn side by side, one browser each, never more than the machine has cores to spare.
 */
import { createRequire } from 'node:module';
import { availableParallelism } from 'node:os';
const { chromium } = createRequire(import.meta.url)('playwright');
const [out, size, ...paths] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
const shots = new Array(paths.length);
const args = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

async function shoot(index) {
  const path = paths[index], browser = await chromium.launch({ args });
  try {
    const page = await browser.newPage({ viewport: { width, height } });
    let failed = null;
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver/.test(m.text())) console.log(m.text().slice(0, 900)); });
    page.on('pageerror', (e) => { failed = String(e).slice(0, 1500); });
    await page.goto(`http://localhost:5173${path}`);
    for (let i = 0; i < 200 && !failed && (await page.title()) !== 'ready'; i++) await page.waitForTimeout(250);
    if (failed) { console.log(path, failed); process.exitCode = 1; }
    shots[index] = (await page.screenshot({ type: 'png' })).toString('base64');
  } finally { await browser.close(); }
}

let next = 0;
const worker = async () => { while (next < paths.length) await shoot(next++); };
await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 1) }, worker));

const browser = await chromium.launch();
const columns = Math.min(shots.length, width > height ? 2 : 4);
const sheet = await browser.newPage({ viewport: { width: columns * width, height: Math.ceil(shots.length / columns) * height } });
await sheet.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${columns},${width}px)">${shots.map((s) => `<img src="data:image/png;base64,${s}">`).join('')}`);
await sheet.screenshot({ path: out });
await browser.close();
