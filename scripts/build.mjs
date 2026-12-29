// node scripts/build.mjs → dist/select-translate.zip: папка с расширением и обновлялкой
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const stage = path.join(dist, 'select-translate');
const zip = path.join(dist, 'select-translate.zip');

fs.rmSync(stage, { recursive: true, force: true });
fs.rmSync(zip, { force: true });
fs.cpSync(path.join(root, 'extension'), path.join(stage, 'extension'), { recursive: true });

const crlf = (name) => fs.readFileSync(path.join(root, 'updater', name), 'utf8').replace(/^\uFEFF/, '').replace(/\r?\n/g, '\r\n');
fs.writeFileSync(path.join(stage, 'update.bat'), crlf('update.bat'));
// Без BOM Windows PowerShell 5.1 прочитает кириллицу как кракозябры
fs.writeFileSync(path.join(stage, 'update.ps1'), `\uFEFF${crlf('update.ps1')}`);

if (process.platform === 'win32') {
  // Полный путь: в Git Bash первым находится GNU tar, а он не умеет zip
  const tar = path.join(process.env.SystemRoot, 'System32', 'tar.exe');
  execFileSync(tar, ['-a', '-cf', zip, '-C', dist, 'select-translate']);
} else {
  execFileSync('zip', ['-qr', zip, 'select-translate'], { cwd: dist });
}
fs.rmSync(stage, { recursive: true });
console.log(zip);
