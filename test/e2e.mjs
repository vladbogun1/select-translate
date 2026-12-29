// node test/e2e.mjs [chrome|opera|chromium] [часть названия проверки] — отдельный временный профиль, личный не трогается.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Окна не показываются; посмотреть глазами: SHOW_WINDOWS=1
// Копия: одна из проверок меняет файлы, как это делает update.bat
const extension = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'st-ext-')), 'extension');
fs.cpSync(path.join(root, process.env.EXTENSION || 'extension'), extension, { recursive: true });
const shots = path.join(root, '_shots');
const which = process.argv[2] || 'chrome';
const only = new RegExp(process.argv[3] || '.', 'i');
fs.mkdirSync(shots, { recursive: true });

function operaPath() {
  const base = path.join(process.env.LOCALAPPDATA, 'Programs', 'Opera GX');
  const version = fs.readdirSync(base).filter((n) => /^\d+\./.test(n)).sort().at(-1);
  return [path.join(base, 'opera.exe'), path.join(base, version, 'opera.exe')].find(fs.existsSync);
}
if (which === 'opera' && !operaPath()) throw new Error('Opera GX не установлена');
const target = { chrome: { channel: 'chrome' }, chromium: {}, opera: { executablePath: which === 'opera' ? operaPath() : '' } }[which];

const server = http.createServer((_q, r) => {
  r.setHeader('content-type', 'text/html; charset=utf-8');
  r.end(fs.readFileSync(path.join(root, 'test', 'page.html')));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const url = `http://127.0.0.1:${server.address().port}/`;

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'st-'));
const context = await chromium.launchPersistentContext(profile, {
  ...target, headless: !process.env.SHOW_WINDOWS, viewport: { width: 1000, height: 800 },
  ignoreDefaultArgs: ['--disable-extensions'],
  args: ['--enable-unsafe-extension-debugging'],
});
let failed = 0;
let page;
async function step(name, run) {
  if (!only.test(name)) return;
  try { await run(); console.log('ok  ', name); } catch (e) { failed++; console.log('     карточка:', await page.locator('select-translate .card').innerText({ timeout: 500 }).catch(() => 'нет')); console.log('FAIL', name, '\n    ', e.message.split('\n').slice(0, 6).join('\n     ')); }
}

try {
  const early = await context.newPage();
  await early.goto(url);
  const cdp = await context.browser().newBrowserCDPSession();
  // Без режима разработчика Chrome отключает распакованное расширение при перезапуске
  const settings = await context.newPage();
  await settings.goto('chrome://extensions');
  await settings.evaluate(() => new Promise((done) => chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }, done)));
  await settings.close();
  const { id } = await cdp.send('Extensions.loadUnpacked', { path: extension });
  console.log(which, context.browser().version(), 'extension', id);
  page = await context.newPage();
  const worker = context.serviceWorkers().find((w) => w.url().includes(id)) ?? await context.waitForEvent('serviceworker');
  const consent = (value) => worker.evaluate((v) => chrome.storage.local.set({ consent: v, enabled: true }), value);
  await consent(true); // сам вопрос проверяет «согласие»
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const card = page.locator('select-translate .card');
  const row = (lang) => page.locator(`select-translate .row.ready[data-lang=${lang}]`);
  const select = (sel, a, b) => page.locator(sel).evaluate((el, [x, y]) => { el.focus(); el.setSelectionRange(x, y); }, [a, b]);
  const selectRich = (sel) => page.locator(sel).evaluate((el) => { el.focus(); getSelection().selectAllChildren(el); });
  const fresh = async () => { await page.goto(url); await page.bringToFront(); };

  await step('мышью: вкладка, открытая до установки, работает без F5', async () => {
    await early.bringToFront();
    await early.locator('#line').evaluate((el) => { el.focus(); el.setSelectionRange(0, 28); });
    await early.locator('select-translate .row.ready[data-lang=en]').click({ timeout: 8000 });
    assert.match(await early.inputValue('#line'), /order/i);
  });
  await early.close();

  await step('разное: окошко на иконке выключает и включает', async () => {
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${id}/popup.html`);
    assert.equal(await popup.isChecked('#enabled'), true);
    await popup.click('#enabled');
    await popup.getByText('Выключено').waitFor();
    await popup.setViewportSize({ width: 260, height: 130 });
    await popup.screenshot({ path: path.join(shots, 'popup.png') });
    await fresh(); await select('#line', 0, 28); await page.waitForTimeout(3400);
    assert.equal(await card.count(), 0);
    await popup.click('#enabled');
    await popup.close();
    await select('#line', 0, 10); await card.waitFor({ timeout: 5000 });
  });

  await step('обновление: новые файлы подхватываются без F5', async () => {
    await fresh();
    const file = path.join(extension, 'manifest.json');
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/"version": "[^"]+"/, '"version": "99.0.0"'));
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${id}/popup.html`).catch(() => {});
    await page.waitForTimeout(3000);
    const again = await context.newPage();
    await again.goto(`chrome-extension://${id}/popup.html`);
    assert.match(await again.innerText('#version'), /99\.0\.0/);
    await again.close();
    await page.bringToFront(); await select('#line', 0, 28); await row('en').click({ timeout: 8000 });
    assert.match(await page.inputValue('#line'), /order/i);
    assert.equal(await page.locator('select-translate').count(), 1);
  });

  await step('согласие: до него ничего не отправляется, отказ выключает', async () => {
    const sent = [];
    const listen = (request) => { if (/google/.test(request.url())) sent.push(`${request.url()} ← ${request.postData()}`); };
    context.on('request', listen);
    await consent(false);
    await fresh(); await select('#line', 0, 28);
    const ask = page.locator('select-translate .consent');
    await ask.waitFor({ timeout: 5000 });
    await page.screenshot({ path: path.join(shots, 'consent.png') });
    assert.match(await ask.innerText(), /Google Translate/);
    const refused = await page.evaluate(() => 1) && await worker.evaluate(async () => (await chrome.storage.local.get('consent')).consent);
    assert.equal(refused, false);
    assert.deepEqual(sent, []);
    await page.getByRole('button', { name: 'Не разрешать' }).click();
    await page.getByText('Выключено, текст никуда не отправлен').waitFor();
    assert.equal((await worker.evaluate(() => chrome.storage.local.get('enabled'))).enabled, false);
    await consent(false);
    await fresh(); await select('#line', 0, 28);
    await page.getByRole('button', { name: 'Разрешить' }).click({ timeout: 5000 });
    await row('en').click({ timeout: 8000 });
    assert.match(await page.inputValue('#line'), /order/i);
    await fresh(); await select('#line', 0, 28); await row('en').waitFor({ timeout: 12000 });
    context.off('request', listen);
  });

  await step('согласие: выключили посреди перевода — запасной адрес уже не спрашиваем', async () => {
    const calls = await worker.evaluate(async () => {
      const real = globalThis.fetch;
      const seen = [];
      globalThis.fetch = async (url, options) => {
        if (!/translate/.test(url)) return real(url, options);
        seen.push(url);
        await chrome.storage.local.set({ enabled: false });
        throw new Error('нет ответа');
      };
      globalThis.stRestore = () => { globalThis.fetch = real; return seen.length; };
    }).then(async () => {
      await fresh(); await select('#line', 0, 28);
      await page.waitForTimeout(6000);
      return worker.evaluate(() => globalThis.stRestore());
    });
    await consent(true);
    assert.ok(calls >= 1 && calls <= 3, `запросов ${calls}`);
  });

  await step('знаки: ставятся до перевода, выключаются в окошке', async () => {
    const plain = 'привіт клавіатура ще є в наявності але відправимо тільки завтра';
    const marked = 'Привіт, клавіатура ще є в наявності, але відправимо тільки завтра';
    await fresh(); await page.fill('#area', plain); await page.locator('#area').selectText();
    await row('uk').waitFor({ timeout: 12000 });
    assert.equal(await row('uk').locator('.text').innerText(), marked);
    await row('en').waitFor();
    assert.match(await row('en').innerText(), /^\S+\s+\p{Lu}.*,/su);
    await page.screenshot({ path: path.join(shots, 'marks.png') });
    await row('uk').click(); await page.waitForTimeout(1500);
    assert.equal(await page.inputValue('#area'), marked);
    await page.keyboard.press('Control+z');
    assert.equal(await page.inputValue('#area'), plain);
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${id}/popup.html`);
    await popup.click('#punctuation');
    await popup.close();
    await fresh(); await page.fill('#area', plain); await page.locator('#area').selectText();
    await page.locator('select-translate .row.same[data-lang=uk]').waitFor({ timeout: 12000 });
  });

  await step('textarea: 3 секунды, три варианта, замена, Ctrl+Z', async () => {
    await fresh();
    const text = await page.inputValue('#area');
    const a = text.indexOf('Сегодня'); const b = text.indexOf(' Конец');
    const started = Date.now();
    await select('#area', a, b);
    await page.waitForTimeout(2500);
    assert.equal(await card.count(), 0, 'появилась раньше 3 секунд');
    await card.waitFor();
    const took = Date.now() - started;
    assert.ok(took >= 2900 && took < 4000, `появилась через ${took} мс`);
    await row('en').waitFor(); await row('uk').waitFor();
    assert.equal(await page.locator('.row').count(), 3);
    assert.match(await page.locator('.row.same').getAttribute('data-lang'), /ru/);
    await page.screenshot({ path: path.join(shots, `${which}-1-card.png`) });
    const english = await row('en').locator('.text').innerText();
    await row('en').click();
    for (const [i, ms] of [60, 90, 110, 140].entries()) {
      await page.waitForTimeout(ms);
      await page.screenshot({ path: path.join(shots, `${which}-2-morph${i}.png`), clip: { x: 130, y: 30, width: 740, height: 200 } });
    }
    await page.waitForTimeout(900);
    assert.equal(await page.inputValue('#area'), text.slice(0, a) + english + text.slice(b));
    assert.equal(await page.locator('#area').getAttribute('style'), null, 'стиль поля не вернулся');
    assert.equal(await page.locator('select-translate .stage').count(), 0);
    const log = await page.evaluate(() => window.log);
    assert.deepEqual(log, ['insertText'], 'страница увидела лишнее');
    await page.keyboard.press('Control+z');
    assert.equal(await page.inputValue('#area'), text);
  });

  await step('input: перевод на украинский', async () => {
    await fresh(); await select('#line', 0, 28);
    await row('uk').click();
    assert.match(await page.inputValue('#line'), /замовлення/i);
  });

  await step('contenteditable: замена и подсветка снята', async () => {
    await fresh(); await selectRich('#rich');
    await row('en').waitFor();
    await page.screenshot({ path: path.join(shots, `${which}-3-rich.png`) });
    await row('en').click();
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(shots, `${which}-4-rich-morph.png`) });
    await page.waitForTimeout(900);
    assert.match(await page.innerText('#rich'), /editor/i);
    assert.doesNotMatch(await page.innerText('#rich'), /[а-я]/i);
  });

  await step('contenteditable: абзацы и пустая строка сохраняются', async () => {
    await fresh();
    await page.locator('#rich').evaluate((el) => { el.innerHTML = '<p>Первый абзац.</p><p><br></p><p>Второй абзац.</p>'; });
    await selectRich('#rich');
    await row('en').click();
    await page.waitForTimeout(1000);
    const paragraphs = await page.locator('#rich').evaluate((el) => [...el.children].map((p) => p.tagName + ':' + p.innerText.trim()));
    assert.equal(paragraphs.length, 3, paragraphs.join(' | '));
    assert.match(paragraphs[0], /^P:.*first|^P:.*paragraph/i);
    assert.equal(paragraphs[1], 'P:');
  });

  await step('модальное окно: карточка кликабельна', async () => {
    await fresh(); await page.click('#open'); await select('#modal', 0, 28);
    await row('en').click();
    assert.match(await page.inputValue('#modal'), /modal|window/i);
  });

  await step('несколько строк и пробелы по краям', async () => {
    await fresh();
    await page.fill('#area', 'A Привет.\n\nКак дела? B');
    await select('#area', 1, 21);
    await row('en').click();
    const value = await page.inputValue('#area');
    assert.match(value, /^A \S.*\n\n\S.* B$/);
  });

  await step('Esc закрывает, снятие выделения и печать сбрасывают', async () => {
    await fresh(); await select('#line', 0, 28); await card.waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await card.count(), 0);
    await select('#area', 0, 7); await card.waitFor();
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(100);
    assert.equal(await card.count(), 0);
  });

  await step('мышью: карточка есть, даже если отпускание мыши съела панель Opera', async () => {
    await fresh();
    await page.evaluate(() => addEventListener('pointerup', () => log.push('up'), true));
    const box = await page.locator('#line').boundingBox();
    await page.mouse.move(box.x + 14, box.y + 25); await page.mouse.down();
    await page.mouse.move(box.x + 200, box.y + 25, { steps: 4 });
    await card.waitFor({ timeout: 5000 });
    assert.ok(!(await page.evaluate(() => log)).includes('up'));
    await page.mouse.up();
  });

  await step('пароль, readonly и обычный текст не трогаем', async () => {
    await fresh();
    for (const sel of ['#pw', '#ro']) {
      await select(sel, 0, 10); await page.waitForTimeout(3400);
      assert.equal(await card.count(), 0, sel);
    }
    await page.evaluate(() => { document.activeElement.blur(); getSelection().selectAllChildren(document.querySelector('#plain')); });
    await page.waitForTimeout(3400);
    assert.equal(await card.count(), 0, 'plain');
  });

  if (which !== 'opera') await step('выключатель на иконке', async () => {
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker', { timeout: 5000 });
    await fresh();
    await worker.evaluate(() => chrome.storage.local.set({ enabled: false }));
    await select('#line', 0, 28); await page.waitForTimeout(3500);
    assert.equal(await card.count(), 0);
    await worker.evaluate(() => chrome.storage.local.set({ enabled: true }));
  });

  // Настоящие редакторы, на которых сделаны чаты и почта
  for (const [name, link, sel] of [
    ['Lexical (Facebook, WhatsApp)', 'https://playground.lexical.dev/?emptyEditor=true', '[contenteditable=true]'],
    ['ProseMirror (ChatGPT и др.)', 'https://prosemirror.net/examples/basic/', '.ProseMirror'],
    ['Slate (Discord)', 'https://www.slatejs.org/examples/plaintext', '[data-slate-editor]'],
    ['Quill', 'https://quilljs.com/playground/snow', '.ql-editor'],
  ]) await step(name, async () => {
    await page.goto(link, { timeout: 30000 });
    const holder = name === 'Quill' ? page.frameLocator('iframe').first() : page;
    const editor = holder.locator(sel).first();
    await editor.click({ timeout: 20000 });
    await page.keyboard.press('Control+a'); await page.keyboard.press('Delete');
    await page.keyboard.type('Первая строка письма.'); await page.keyboard.press('Enter'); await page.keyboard.type('Вторая строка письма.');
    const original = await editor.innerText();
    await page.keyboard.press('Control+a');
    if (name.startsWith('Lexical')) await page.keyboard.press('Control+a'); // первое нажатие там берёт только абзац
    console.log('      выделено', JSON.stringify(await editor.evaluate(() => getSelection().toString())));
    const english = holder.locator('select-translate .row.ready[data-lang=en]');
    await english.click({ timeout: 15000 });
    await page.waitForTimeout(1200);
    const after = await editor.innerText();
    assert.match(after, /first line/i); assert.match(after, /second line/i);
    assert.doesNotMatch(after, /строка/i, after);
    assert.equal(after.trim().split('\n').length, original.trim().split('\n').length, 'число строк изменилось: ' + JSON.stringify([original, after]));
    await page.keyboard.type(' ok');
    assert.match(await editor.innerText(), /second line.*ok/is);
    console.log('     ', JSON.stringify(await editor.innerText()));
  });

  // Одна строка — обычное сообщение в чате: целиком, потом часть строки, потом отмена
  for (const [name, link, sel] of [
    ['строчка Lexical', 'https://playground.lexical.dev/?emptyEditor=true', '[contenteditable=true]'],
    ['строчка ProseMirror', 'https://prosemirror.net/examples/basic/', '.ProseMirror'],
    ['строчка Slate', 'https://www.slatejs.org/examples/plaintext', '[data-slate-editor]'],
    ['строчка Quill', 'https://quilljs.com/playground/snow', '.ql-editor'],
  ]) await step(name, async () => {
    await page.goto(link, { timeout: 30000 });
    const holder = name.endsWith('Quill') ? page.frameLocator('iframe').first() : page;
    const editor = holder.locator(sel).first();
    const english = holder.locator('select-translate .row.ready[data-lang=en]');
    const read = async () => (await editor.innerText()).trim();
    await editor.click({ timeout: 20000 });
    await page.keyboard.press('Control+a'); await page.keyboard.press('Delete');
    await page.keyboard.type('Привет, где мой заказ?');
    await page.keyboard.press('Control+a');
    await english.click({ timeout: 15000 });
    await page.waitForTimeout(1000);
    await page.keyboard.type(' ok');
    const whole = await read();
    assert.match(whole, /^[^а-я]*order\? ok$/i, 'целиком: ' + JSON.stringify(whole));

    await page.waitForTimeout(800); // чтобы история отмены начала новый шаг
    await page.keyboard.type(' красивый дом');
    await page.waitForTimeout(800);
    const before = await read();
    await page.keyboard.press('Shift+Control+ArrowLeft'); await page.keyboard.press('Shift+Control+ArrowLeft');
    await english.click({ timeout: 15000 });
    await page.waitForTimeout(1000);
    const part = await read();
    assert.match(part, /order\? ok (a )?beautiful (house|home)$/i, 'часть: ' + JSON.stringify(part));
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(200);
    assert.equal(await read(), before, 'Ctrl+Z');
  });

  await step('поле изменилось под карточкой: чужое не затираем', async () => {
    await fresh(); await select('#line', 0, 28); await row('en').waitFor();
    await page.evaluate(() => { const el = document.querySelector('#line'); el.value = 'Совсем другой текст, который подставил сайт'; el.setSelectionRange(0, 28); });
    if (await card.count()) await row('en').click({ timeout: 1000 }).catch(() => {});
    assert.equal(await page.inputValue('#line'), 'Совсем другой текст, который подставил сайт');
  });

  await step('защита: двойной клик не нажимает кнопку сайта', async () => {
    await fresh();
    await page.evaluate(() => { const b = document.createElement('button'); b.style.cssText = 'position:fixed;inset:0;top:330px;width:100%'; b.onclick = () => log.push('SENT'); document.body.append(b); });
    await select('#line', 0, 28); await row('en').dblclick(); await page.waitForTimeout(700);
    assert.match(await page.inputValue('#line'), /order/i);
    assert.ok(!(await page.evaluate(() => log)).includes('SENT'));
  });

  await step('защита: эмодзи-картинка остаётся символом, фото не трогаем', async () => {
    await fresh();
    const fill = (html) => page.locator('#rich').evaluate((el, h) => { el.innerHTML = h; }, html);
    await fill('Привет, друг <img alt="😀" src="data:,"> как дела?'); await selectRich('#rich');
    await row('en').click(); await page.waitForTimeout(300);
    assert.match(await page.innerText('#rich'), /😀/u);
    await fill('Привет <img src="data:,"> мир'); await selectRich('#rich'); await page.waitForTimeout(3400);
    assert.equal(await card.count(), 0);
  });

  await step('защита: maxlength', async () => {
    await fresh();
    await page.locator('#line').evaluate((el) => { el.maxLength = 28; el.value = 'Где заказ? Жду его уже давно'; });
    await select('#line', 0, 28); await row('en').click();
    await page.locator('select-translate .note').waitFor();
    assert.equal(await page.inputValue('#line'), 'Где заказ? Жду его уже давно');
  });

  await step('разное: Tab молчит, Ctrl+A после него работает', async () => {
    await fresh(); await page.focus('#area'); await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.selectionEnd), 28);
    await page.waitForTimeout(3400); assert.equal(await card.count(), 0);
    await page.keyboard.press('Control+a'); await card.waitFor({ timeout: 4000 });
  });

  await step('разное: после Esc клик по панели не открывает снова', async () => {
    await fresh();
    await page.evaluate(() => document.querySelector('#open').addEventListener('mousedown', (e) => e.preventDefault()));
    await page.evaluate(() => { document.querySelector('#open').onclick = null; });
    await select('#line', 0, 28); await card.waitFor(); await page.keyboard.press('Escape');
    await page.click('#open'); await page.waitForTimeout(3400);
    assert.equal(await card.count(), 0);
  });

  await step('разное: пароль, открытый глазом', async () => {
    await fresh(); await page.focus('#pw');
    await page.locator('#pw').evaluate((el) => { el.type = 'text'; el.id = 'x'; });
    await select('#x', 0, 10); await page.waitForTimeout(3400);
    assert.equal(await card.count(), 0);
  });

  await step('вложенное: список и переносы строк', async () => {
    await fresh();
    await page.locator('#rich').evaluate((el) => { el.innerHTML = '<ul><li>Красный дом</li><li>Синее море</li><li>Белый снег</li></ul>'; });
    await selectRich('#rich'); await row('en').click(); await page.waitForTimeout(400);
    assert.deepEqual((await page.locator('#rich li').allInnerTexts()).map((t) => t.trim().split(' ').length), [2, 2, 2]);
    await page.locator('#rich').evaluate((el) => { el.innerHTML = '<p>Красный дом<br><br>Синее море</p>'; });
    await selectRich('#rich'); await row('en').click(); await page.waitForTimeout(400);
    const html = await page.innerHTML('#rich');
    assert.equal((html.match(/<br/g) || []).length, 2, html); assert.equal((html.match(/<p/g) || []).length, 1, html);
  });

  await step('вложенное: shadow DOM внутри dialog', async () => {
    await fresh();
    await page.evaluate(() => { const h = document.createElement('div'); h.id = 'sh'; h.attachShadow({ mode: 'open' }).innerHTML = '<input id="deep" value="Добрый вечер">'; dlg.append(h); dlg.showModal(); });
    await select('#deep', 0, 12); await row('en').click();
    assert.match(await page.inputValue('#deep'), /good evening/i);
  });

  await step('вложенное: фрейм через document.write', async () => {
    await fresh();
    await page.evaluate(() => { const f = document.createElement('iframe'); f.id = 'fr'; f.style.cssText = 'width:600px;height:300px'; document.body.prepend(f);
      f.contentDocument.open(); f.contentDocument.write('<body contenteditable>Добрый вечер</body>'); f.contentDocument.close(); });
    const frame = page.frameLocator('#fr');
    await frame.locator('body').click(); await page.keyboard.press('Control+a');
    await frame.locator('select-translate .row.ready[data-lang=en]').click({ timeout: 8000 });
    await page.waitForTimeout(300);
    assert.match(await frame.locator('body').innerText(), /good evening/i);
  });

  console.log('ошибки страницы:', errors.length ? errors : 'нет');
} finally {
  await context.close(); server.close();
  fs.rmSync(path.dirname(extension), { recursive: true, force: true });
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
}
console.log(failed ? `Провалено: ${failed}` : 'Всё прошло');
process.exit(failed ? 1 : 0);
