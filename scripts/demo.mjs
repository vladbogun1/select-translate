// node scripts/demo.mjs → docs/demo.gif, docs/card.png, docs/popup.png: снято с настоящего расширения в Chrome. Нужен ffmpeg.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docs = path.join(root, 'docs');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'st-demo-'));
const server = http.createServer((_q, r) => {
  r.setHeader('content-type', 'text/html; charset=utf-8');
  r.end(fs.readFileSync(path.join(root, 'scripts', 'demo.html')));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));

const context = await chromium.launchPersistentContext(path.join(temp, 'profile'), {
  channel: 'chrome', headless: !process.env.SHOW_WINDOWS, viewport: { width: 800, height: 450 }, colorScheme: 'dark',
  ignoreDefaultArgs: ['--disable-extensions'], args: ['--enable-unsafe-extension-debugging'],
});
try {
  const cdp = await context.browser().newBrowserCDPSession();
  const { id } = await cdp.send('Extensions.loadUnpacked', { path: path.join(root, 'extension') });
  const worker = context.serviceWorkers().find((w) => w.url().includes(id)) ?? await context.waitForEvent('serviceworker');
  await worker.evaluate(() => chrome.storage.local.set({ consent: true }));
  const page = await context.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.bringToFront();
  await page.focus('#reply');

  const frames = [];
  let recording = true;
  const recorder = (async () => {
    while (recording) {
      const file = path.join(temp, `${String(frames.length).padStart(4, '0')}.png`);
      const at = Date.now();
      await page.screenshot({ path: file, caret: 'initial' });
      frames.push({ file, at });
    }
  })();

  await page.waitForTimeout(500);
  await page.keyboard.type('Привіт! Так, клавіатура ще в наявності. Відправлю завтра, доставка до Берліна займе тиждень.', { delay: 14 });
  await page.waitForTimeout(400);
  await page.keyboard.press('Control+a');
  const english = page.locator('select-translate .row.ready[data-lang=en]');
  await english.waitFor({ timeout: 10000 });
  await page.waitForTimeout(600);
  await english.hover();
  await page.waitForTimeout(700);
  await english.click();
  await page.waitForTimeout(2600);
  recording = false;
  await recorder;

  const list = frames.map(({ file, at }, i) =>
    `file '${file.replaceAll('\\', '/')}'\nduration ${(((frames[i + 1]?.at ?? at + 100) - at) / 1000).toFixed(3)}`).join('\n');
  fs.writeFileSync(path.join(temp, 'list.txt'), list);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(temp, 'list.txt'),
    '-vf', 'fps=25,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle',
    path.join(docs, 'demo.gif')]);
  console.log('кадров', frames.length, 'размер', fs.statSync(path.join(docs, 'demo.gif')).size);

  const popup = await context.newPage();
  await popup.setViewportSize({ width: 260, height: 170 });
  await popup.goto(`chrome-extension://${id}/popup.html`);
  await popup.locator('#status').evaluate((el) => { el.textContent = 'Работает на этой вкладке. Выдели текст в поле ввода и подожди 3 секунды.'; });
  await popup.screenshot({ path: path.join(docs, 'popup.png') });
} finally {
  await context.close();
  server.close();
  fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5 });
}
