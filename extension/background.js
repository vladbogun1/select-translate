import { checkRelease, reloadIfFilesChanged } from './update.js';

// Перевод через бесплатные эндпоинты Google Translate (без ключа, неофициальные).
// Другой переводчик добавляется ещё одной функцией в PROVIDERS.
const TIMEOUT_MS = 8000;
const LANGS = new Set(['uk', 'ru', 'en']);

async function post(url, text) {
  const response = await fetch(url, {
    method: 'POST',
    body: new URLSearchParams({ q: text }),
    credentials: 'omit',
    redirect: 'error', // при ограничении Google уводит на капчу: сразу берём запасной адрес
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

const PROVIDERS = [
  async (text, to) => {
    const data = await post(
      `https://translate.googleapis.com/translate_a/single?client=gtx&dt=t&sl=auto&tl=${to}`, text);
    return data[0].map((part) => part[0] ?? '').join('');
  },
  async (text, to) => {
    const data = await post(
      `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=${to}`, text);
    return data[0][0];
  },
];

async function translate(text, to) {
  if (!LANGS.has(to)) throw new Error('unknown language');
  let lastError;
  for (const provider of PROVIDERS) {
    try {
      const result = await provider(text, to);
      if (typeof result !== 'string' || !result) throw new Error('empty answer');
      // Google добавляет пробел в начало каждой следующей строки
      return text.includes('\n ') ? result : result.replace(/ ?\n /g, '\n');
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  if (message?.type === 'check-updates') {
    reloadIfFilesChanged();
    checkRelease();
  }
  if (message?.type !== 'translate') return false;
  translate(message.text, message.to).then(
    (text) => reply({ ok: true, text }),
    (error) => reply({ ok: false, error: String(error?.message || error) }),
  );
  return true;
});

async function showBadge() {
  const { enabled = true, newVersion } = await chrome.storage.local.get(['enabled', 'newVersion']);
  await chrome.action.setBadgeBackgroundColor({ color: enabled ? '#5b3fd6' : '#6b7280' });
  await chrome.action.setBadgeText({ text: !enabled ? 'выкл' : newVersion ? '↑' : '' });
}

async function connectTab(tabId, js, css) {
  const frames = await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    func: () => Boolean(globalThis.stConnected),
  });
  const frameIds = frames.filter((frame) => !frame.result).map((frame) => frame.frameId);
  if (!frameIds.length) return;
  await chrome.scripting.insertCSS({ target: { tabId, frameIds }, files: css });
  await chrome.scripting.executeScript({ target: { tabId, frameIds }, files: js });
}

/** Подключает уже открытые вкладки, чтобы после установки и обновления не нажимать F5. */
async function connectOpenTabs() {
  const [{ js, css }] = chrome.runtime.getManifest().content_scripts;
  for (const tab of await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] })) {
    connectTab(tab.id, js, css).catch(() => {
      // Спящие и закрытые для расширений вкладки пропускаем: они подключатся при загрузке
    });
  }
}

chrome.storage.onChanged.addListener(showBadge);
chrome.runtime.onStartup.addListener(showBadge);
chrome.runtime.onInstalled.addListener(async () => {
  await chrome.storage.local.remove('newVersion');
  chrome.alarms.create('files', { periodInMinutes: 1 });
  chrome.alarms.create('release', { delayInMinutes: 1, periodInMinutes: 360 });
  showBadge();
  connectOpenTabs();
});
chrome.alarms.onAlarm.addListener(({ name }) => (name === 'files' ? reloadIfFilesChanged() : checkRelease()));
