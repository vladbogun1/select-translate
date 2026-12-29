// node test/release.mjs — путь пользователя на настоящем релизе: старая версия в Chrome → update.bat → новая сама (Windows).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'st-rel-'));
const zip = path.join(temp, 'r.zip');
const response = await fetch('https://github.com/vladbogun1/select-translate/releases/latest/download/select-translate.zip');
assert.equal(response.status, 200);
fs.writeFileSync(zip, Buffer.from(await response.arrayBuffer()));
execFileSync(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-xf', zip, '-C', temp]);
const folder = path.join(temp, 'select-translate');
const manifest = path.join(folder, 'extension', 'manifest.json');
const { version } = JSON.parse(fs.readFileSync(manifest, 'utf8'));
fs.writeFileSync(manifest, fs.readFileSync(manifest, 'utf8').replace(`"version": "${version}"`, '"version": "0.0.1"'));

const context = await chromium.launchPersistentContext(path.join(temp, 'profile'), {
  channel: 'chrome', headless: !process.env.SHOW_WINDOWS,
  ignoreDefaultArgs: ['--disable-extensions'], args: ['--enable-unsafe-extension-debugging'],
});
try {
  const settings = await context.newPage();
  await settings.goto('chrome://extensions');
  await settings.evaluate(() => new Promise((done) => chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }, done)));
  const cdp = await context.browser().newBrowserCDPSession();
  await cdp.send('Extensions.loadUnpacked', { path: path.join(folder, 'extension') });
  const loaded = () => settings.evaluate(() => new Promise((done) => chrome.developerPrivate.getExtensionsInfo({}, (list) => done(list.map((e) => `${e.version} ${e.state}`).join()))));
  console.log('загружена', await loaded());
  console.log(execFileSync('cmd', ['/c', path.join(folder, 'update.bat')], { input: '\r\n', encoding: 'utf8', windowsHide: true }).trim());
  const started = Date.now();
  while (!(await loaded()).startsWith(version) && Date.now() - started < 80000) await new Promise((r) => setTimeout(r, 1000));
  console.log('через', Math.round((Date.now() - started) / 1000), 'с:', await loaded());
  assert.equal(await loaded(), `${version} ENABLED`);
} finally {
  await context.close();
  fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5 });
}
