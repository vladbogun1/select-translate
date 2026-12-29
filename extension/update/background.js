// Обновления без магазина (scripts/build.mjs не кладёт эту папку в архив для Opera). Файлы меняет update.bat, здесь два дела: перезапуститься, когда он закончил,
// и узнать, не вышел ли новый релиз.
const RELEASE_API = 'https://api.github.com/repos/vladbogun1/select-translate/releases/latest';
const current = chrome.runtime.getManifest().version;

const isNewer = (a, b) => a.localeCompare(b, 'en', { numeric: true }) > 0;

/** У распакованного расширения manifest.json читается прямо с диска, а getManifest() помнит загруженный. */
async function reloadIfFilesChanged() {
  try {
    const response = await fetch(chrome.runtime.getURL('manifest.json'), { cache: 'no-store' });
    const { version } = await response.json();
    if (version !== current) chrome.runtime.reload();
  } catch { /* файлы как раз переписываются: проверим через минуту */ }
}

/** Запоминает номер нового релиза или null. Без сети остаётся прежнее значение. */
async function checkRelease() {
  try {
    const response = await fetch(RELEASE_API, { credentials: 'omit', signal: AbortSignal.timeout(8000) });
    if (!response.ok) return;
    const latest = String((await response.json()).tag_name).replace(/^v/, '');
    await chrome.storage.local.set({ newVersion: isNewer(latest, current) ? latest : null });
  } catch { /* нет сети: не страшно */ }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.remove('newVersion');
  chrome.alarms.create('files', { periodInMinutes: 1 });
  chrome.alarms.create('release', { delayInMinutes: 1, periodInMinutes: 360 });
});
chrome.alarms.onAlarm.addListener(({ name }) => (name === 'files' ? reloadIfFilesChanged() : checkRelease()));
chrome.runtime.onMessage.addListener((message) => {
  if (message?.type !== 'check-updates') return;
  reloadIfFilesChanged();
  checkRelease();
});
