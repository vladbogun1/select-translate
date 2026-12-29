// node test/updater.mjs — update.ps1 на временных папках (Windows). Сначала npm run build.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const zip = fs.readFileSync(path.join(root, 'dist', 'select-translate.zip'));
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'extension', 'manifest.json'), 'utf8'));
const server = http.createServer((q, r) => {
  if (q.url === '/404') { r.statusCode = 404; r.end(); return; }
  r.end(q.url === '/broken' ? 'не архив' : zip);
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'st upd папка-'));
const leftovers = () => fs.readdirSync(os.tmpdir()).filter((n) => /^select-translate-[0-9a-f-]{36}$/.test(n)).length;
const before = leftovers();

async function scenario(name, { files, url = '/ok', code = 0 }, check) {
  const dir = path.join(temp, name);
  const extension = path.join(dir, 'extension');
  fs.mkdirSync(dir, { recursive: true });
  const script = fs.readFileSync(path.join(root, 'updater', 'update.ps1'), 'utf8');
  fs.writeFileSync(path.join(dir, 'update.ps1'), `\uFEFF${script}`);
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(extension, { recursive: true });
    fs.writeFileSync(path.join(extension, file), text);
  }
  const { exit, output } = await new Promise((resolve) => execFile('powershell',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(dir, 'update.ps1'), '-Url', `http://127.0.0.1:${server.address().port}${url}`],
    { encoding: 'utf8', windowsHide: true }, (error, stdout, stderr) => resolve({ exit: error?.code ?? 0, output: stdout + stderr })));
  assert.equal(exit, code, `${name}: ${output}`);
  check({ output, list: fs.existsSync(extension) ? fs.readdirSync(extension) : [], read: (f) => fs.readFileSync(path.join(extension, f), 'utf8') });
  console.log('ok  ', name);
}

const old = { 'manifest.json': '{"version":"1.0.0"}', 'old.js': 'x', 'main.js': 'старый' };
await Promise.all([
  scenario('первая установка', { files: {} }, ({ read, output }) => {
    assert.equal(JSON.parse(read('manifest.json')).version, version);
    assert.match(output, /Скачана версия/);
  }),
  scenario('обновление', { files: old }, ({ list, read, output }) => {
    assert.equal(JSON.parse(read('manifest.json')).version, version);
    assert.ok(!list.includes('old.js'), 'лишний файл остался');
    assert.notEqual(read('main.js'), 'старый');
    assert.match(output, /Обновлено: 1\.0\.0/);
  }),
  scenario('уже последняя', { files: { ...old, 'manifest.json': `{"version":"${version}"}` } }, ({ read, output }) => {
    assert.equal(read('main.js'), 'старый');
    assert.match(output, /Уже стоит последняя/);
  }),
  scenario('битый архив', { files: old, url: '/broken', code: 1 }, ({ read }) => assert.equal(read('main.js'), 'старый')),
  scenario('нет релиза', { files: old, url: '/404', code: 1 }, ({ read }) => assert.equal(read('main.js'), 'старый')),
  scenario('чужая папка', { files: { 'photo.txt': 'важное' }, code: 1 }, ({ read }) => assert.equal(read('photo.txt'), 'важное')),
]);
assert.equal(leftovers(), before, 'во временной папке остался мусор');
server.close();
fs.rmSync(temp, { recursive: true, force: true });
console.log('Всё прошло');
