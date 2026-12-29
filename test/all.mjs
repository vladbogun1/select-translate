// Все проверки параллельно, по три браузера: node test/all.mjs [chrome|opera]
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const browser = process.argv[2] || 'chrome';
const groups = ['textarea|input|^contenteditable', 'модальное|несколько строк|Esc|мышью', 'пароль|выключатель|^Lexical', '^(ProseMirror|Slate|Quill)', 'строчка (Lexical|Prose)', 'строчка (Slate|Quill)|под карточкой', 'защита:', 'разное:', 'вложенное:', '^обновление', '^(знаки|согласие)'];
const script = fileURLToPath(new URL('./e2e.mjs', import.meta.url));
let failed = false;

const run = (group) => new Promise((resolve) => {
  const child = spawn(process.execPath, [script, browser, group], { windowsHide: true });
  let output = '';
  child.stdout.on('data', (d) => { output += d; });
  child.stderr.on('data', (d) => { output += d; });
  child.on('close', (code) => { failed ||= code !== 0; console.log(output); resolve(); });
});
await Promise.all([0, 1, 2].map(async () => { while (groups.length) await run(groups.shift()); }));
process.exit(failed ? 1 : 0);
