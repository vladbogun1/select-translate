// node scripts/build.mjs → dist/select-translate.zip: папка с расширением и обновлялкой,
//                          dist/select-translate-opera.zip: для магазина Opera, без самообновления
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const source = path.join(root, 'extension');

function pack(folder, entries, name) {
  const zip = path.join(dist, name);
  fs.rmSync(zip, { force: true });
  if (process.platform === 'win32') {
    // Полный путь: в Git Bash первым находится GNU tar, а он не умеет zip
    const tar = path.join(process.env.SystemRoot, 'System32', 'tar.exe');
    execFileSync(tar, ['-a', '-cf', zip, '-C', folder, ...entries]);
  } else {
    execFileSync('zip', ['-qr', zip, ...entries], { cwd: folder });
  }
  console.log(zip);
}

const crlf = (name) => fs.readFileSync(path.join(root, 'updater', name), 'utf8').replace(/^\uFEFF/, '').replace(/\r?\n/g, '\r\n');

function buildGitHub() {
  const stage = path.join(dist, 'select-translate');
  fs.rmSync(stage, { recursive: true, force: true });
  fs.cpSync(source, path.join(stage, 'extension'), { recursive: true });
  fs.writeFileSync(path.join(stage, 'update.bat'), crlf('update.bat'));
  // Без BOM Windows PowerShell 5.1 прочитает кириллицу как кракозябры
  fs.writeFileSync(path.join(stage, 'update.ps1'), `\uFEFF${crlf('update.ps1')}`);
  pack(dist, ['select-translate'], 'select-translate.zip');
  fs.rmSync(stage, { recursive: true });
}

/** Магазин обновляет расширение сам: убираем папку update, строки, которые её подключают, и её разрешение. */
function buildStore() {
  const stage = path.join(dist, 'opera');
  fs.rmSync(stage, { recursive: true, force: true });
  fs.cpSync(source, stage, { recursive: true });
  fs.rmSync(path.join(stage, 'update'), { recursive: true });
  for (const name of ['background.js', 'popup.html']) {
    const file = path.join(stage, name);
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    const kept = lines.filter((line) => !line.includes('update/'));
    if (kept.length !== lines.length - 1) throw new Error(`${name}: ждали одну строку с update/`);
    fs.writeFileSync(file, kept.join('\n'));
  }
  const file = path.join(stage, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
  // Магазин не принимает манифест с более длинными полями
  for (const [field, limit] of [['short_name', 12], ['name', 45], ['description', 132]]) {
    if (manifest[field].length > limit) throw new Error(`${field} длиннее ${limit} символов`);
  }
  manifest.permissions = manifest.permissions.filter((name) => name !== 'alarms');
  fs.writeFileSync(file, JSON.stringify(manifest, null, 2));
  pack(stage, fs.readdirSync(stage), 'select-translate-opera.zip');
}

fs.mkdirSync(dist, { recursive: true });
buildGitHub();
buildStore();
