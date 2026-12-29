// node scripts/store-shots.mjs → docs/store/*.png: скриншоты 612×408 для магазина Opera, сняты с магазинной сборки dist/opera
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'docs', 'store');
fs.mkdirSync(out, { recursive: true });
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'st-shots-'));
const server = http.createServer((_q, r) => {
  r.setHeader('content-type', 'text/html; charset=utf-8');
  r.end(fs.readFileSync(path.join(root, 'scripts', 'demo.html')));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));

const context = await chromium.launchPersistentContext(path.join(temp, 'profile'), {
  channel: 'chrome', headless: !process.env.SHOW_WINDOWS, viewport: { width: 612, height: 408 }, colorScheme: 'light',
  ignoreDefaultArgs: ['--disable-extensions'], args: ['--enable-unsafe-extension-debugging'],
});
try {
  const cdp = await context.browser().newBrowserCDPSession();
  await cdp.send('Extensions.loadUnpacked', { path: path.join(root, 'dist', 'opera') });
  const page = await context.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.focus('#reply');
  const shot = (name) => page.screenshot({ path: path.join(out, name) });

  await page.keyboard.type('привіт клавіатура ще є в наявності але відправимо тільки завтра');
  await page.keyboard.press('Control+a');
  const allow = page.getByRole('button', { name: 'Разрешить' });
  await allow.waitFor({ timeout: 8000 });
  await page.waitForTimeout(400);
  await shot('2-permission.png');
  await allow.click();
  const english = page.locator('select-translate .row.ready[data-lang=en]');
  await english.waitFor({ timeout: 12000 });
  await page.waitForTimeout(600); // защита от второго клика длится 500 мс
  await english.hover();
  await page.waitForTimeout(300);
  await shot('1-card.png');
  await english.click();
  await page.waitForTimeout(2600);
  await shot('3-replaced.png');
} finally {
  await context.close();
  server.close();
  fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5 });
}
